"""Regression checks for the two daily Actions checks and one-shot scheduler."""
import io
from contextlib import redirect_stdout
from datetime import datetime, timezone
import json
import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import daily
import scheduler
from publish import calendar_patch


def sample(last, boards=100):
    return {"slices": [{"id": "global-all", "last_match_at": last, "sample_size": boards}]}


class DailyTests(unittest.TestCase):
    midnight = 20000 * 86400

    def test_both_checks_use_the_newest_game_and_skip_after_success(self):
        now = self.midnight + 25000
        yesterday = {**sample(self.midnight - 1), "generated_at": now}
        with patch("daily.urlopen") as request:
            for data in [{}, yesterday, sample(now, 0), sample(now + 1)]:
                self.assertEqual(daily.plan(data, now, "test"), "crawl")
            request.assert_not_called()
            fresh = sample(self.midnight)
            request.return_value = io.BytesIO(json.dumps(fresh).encode())
            self.assertEqual(daily.plan(fresh, now, "test"), "skip")
            self.assertEqual(daily.plan(fresh, now + 86400, "test"), "crawl")
            request.assert_called_once()

    def test_failed_deployment_does_not_spend_another_riot_quota(self):
        now = self.midnight + 25000
        with patch("daily.urlopen") as request:
            request.return_value = io.BytesIO(json.dumps(sample(now - 1)).encode())
            self.assertEqual(daily.plan(sample(now), now, "test"), "deploy")
            deployed = sample(now)
            deployed["slices"][0]["etag"] = "previous"
            request.return_value = io.BytesIO(json.dumps(deployed).encode())
            self.assertEqual(daily.plan(sample(now), now, "test"), "deploy")
            request.side_effect = TimeoutError()
            with patch("sys.stderr", new_callable=io.StringIO):
                self.assertEqual(daily.plan(sample(now), now, "test"), "deploy")

    def test_invalid_or_older_rankings_cannot_replace_the_site(self):
        current = sample(100)
        for bad in [{}, sample(99), sample(110, 0), {**sample(110), "is_synthetic": True}]:
            with self.assertRaises(ValueError):
                daily.validate(current, bad)
        self.assertEqual(daily.validate(current, sample(100)), "hold")
        self.assertEqual(daily.validate(current, sample(100, 50)), "hold")
        self.assertEqual(daily.validate(current, sample(100, 101)), "publish")
        self.assertEqual(daily.validate(current, sample(101, 80)), "publish")
        self.assertEqual(daily.validate({}, current), "publish")

    def test_manual_refresh_keeps_a_larger_sample_with_the_same_newest_game(self):
        with TemporaryDirectory() as temp:
            current, candidate = Path(temp) / "current.json", Path(temp) / "manifest.json"
            current.write_text(json.dumps(sample(100)))
            candidate.write_text(json.dumps(sample(100, 50)))
            with patch("daily.MANIFEST", current), patch.dict("os.environ", {"GITHUB_EVENT_NAME": "workflow_dispatch"}), \
                    patch.object(sys, "argv", ["daily.py", "--candidate", str(candidate)]), \
                    redirect_stdout(io.StringIO()) as output:
                daily.main()
            self.assertEqual(output.getvalue().strip(), "hold")

    @unittest.skipUnless(shutil.which("bash"), "Pages staging uses Bash")
    def test_manual_staging_preserves_last_good_build_and_stages_only_valid_json(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            current, new = root / "data", root / "pipeline/public/current"
            current.mkdir()
            new.mkdir(parents=True)
            (root / "scripts").mkdir()
            script = root / "scripts/stage-data.sh"
            shutil.copyfile(daily.ROOT / "scripts/stage-data.sh", script)
            shutil.copyfile(daily.ROOT / "pipeline/daily.py", root / "pipeline/daily.py")
            shutil.copyfile(daily.ROOT / "pipeline/guide_archive.py", root / "pipeline/guide_archive.py")
            (current / "manifest.json").write_text(json.dumps(sample(100)))
            (current / "keep.json").write_text("{}")
            (new / "ranked.json.gz").write_bytes(b"gzip")
            (new / "ranked.json").write_text("{}")

            def run(data):
                (new / "manifest.json").write_text(json.dumps(data))
                return subprocess.run(["bash", str(script)], cwd=root, capture_output=True, text=True,
                                      env={**os.environ, "GITHUB_EVENT_NAME": "workflow_dispatch"})

            self.assertIn("Keeping", run(sample(100, 50)).stdout)
            self.assertNotEqual(run(sample(95)).returncode, 0)
            self.assertNotEqual(run({**sample(101), "tft_set": 19}).returncode, 0)
            self.assertTrue((current / "keep.json").is_file())
            self.assertFalse((current / "ranked.json").exists())
            result = run(sample(101))
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual({p.name for p in current.iterdir()}, {"manifest.json", "ranked.json"})
            self.assertEqual(json.loads((current / "manifest.json").read_text()), sample(101))
            self.assertFalse(list(root.glob(".stage-data.*")))

    def test_set19_publication_requires_working_catalogues_and_matching_guides(self):
        manifest = json.loads(daily.MANIFEST.read_bytes())
        if str(manifest["tft_set"]) != "19":
            self.skipTest("Set 19 snapshot unavailable")
        with TemporaryDirectory() as temp:
            directory = shutil.copytree(daily.MANIFEST.parent, Path(temp) / "data")
            # Exercise the current publisher on snapshots predating the Set 19 recipe fix.
            from static_data import _complete_set19_emblem_recipes
            items_path = directory / "item-meta.json"
            items = json.loads(items_path.read_bytes())
            _complete_set19_emblem_recipes(items)
            complete = json.dumps(items)
            items_path.write_text(complete)
            daily.validate_files(directory, manifest)
            roster_path = directory / "champion-meta.json"
            roster = json.loads(roster_path.read_bytes())
            for entry in roster.values():
                entry.pop("attack_range", None)
                entry["stats"] = {}
            roster_path.write_text(json.dumps(roster))
            daily.validate_files(directory, manifest)
            roster_path.write_text("{}")
            with self.assertRaisesRegex(ValueError, "champion-meta"):
                daily.validate_files(directory, manifest)
            roster_path.write_text(json.dumps(roster))

            items["DA_KDA19_Emblem"]["recipe"] = []
            items_path.write_text(json.dumps(items))
            with self.assertRaisesRegex(ValueError, "item recipes"):
                daily.validate_files(directory, manifest)
            items_path.write_text(complete)

            guide = next((directory / "comps/global-all").glob("*.json"))
            guide.write_text(json.dumps({"sig": "wrong comp"}))
            with self.assertRaisesRegex(ValueError, "mismatched guide"):
                daily.validate_files(directory, manifest)
            guide.unlink()
            with self.assertRaisesRegex(ValueError, "comps/global-all"):
                daily.validate_files(directory, manifest)
            with (directory / "global-all.json").open("ab") as f:
                f.write(b" ")
            with self.assertRaisesRegex(ValueError, "manifest"):
                daily.validate_files(directory, manifest)

    def test_new_tuesday_patch_keeps_the_two_day_rollout_window(self):
        calendar = {"99.1": "2040-01-03"}
        def on_day(day):
            when = datetime(2040, 1, day, tzinfo=timezone.utc)
            return calendar_patch(int(when.timestamp() * 1000), calendar)

        self.assertIsNone(on_day(3))
        self.assertIsNone(on_day(4))
        self.assertEqual(on_day(5), "99.1")

    @patch("scheduler.Lock")
    @patch("scheduler.load_state", return_value={})
    @patch("scheduler.crawl")
    @patch("scheduler.save_state")
    @patch("scheduler.publish", side_effect=RuntimeError("empty sample"))
    def test_one_shot_reports_publish_failure(self, publish, save, crawl, *_):
        with patch.object(sys, "argv", ["scheduler.py", "--once"]), self.assertRaisesRegex(RuntimeError, "empty sample"):
            scheduler.main()
        crawl.assert_called_once()
        publish.assert_called_once()
        save.assert_not_called()

    @patch("scheduler.load_state", return_value={"calendar": {"99.1": "2040-01-03"}})
    @patch("scheduler.crawl")
    @patch("scheduler.save_state")
    @patch("scheduler.publish", return_value=Path("build"))
    def test_automatic_calendar_reaches_publisher_and_is_cached(self, publish, save, *_):
        extra = {"99.1": "2040-01-03", "99.2": "2040-01-17"}
        with patch("patch_schedule.update_schedule", return_value=extra) as update:
            scheduler.cycle(["na1"], ["challenger"], 1, 1, 1, "test", None, None, refresh_calendar=True)
        update.assert_called_once_with(scheduler.PATCH_CALENDAR, {"99.1": "2040-01-03"})
        self.assertEqual(publish.call_args.kwargs["calendar"], {**scheduler.PATCH_CALENDAR, **extra})
        self.assertEqual(save.call_args.args[0]["calendar"], extra)
