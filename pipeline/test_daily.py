"""Regression checks for the two daily Actions checks and one-shot scheduler."""
import io
from datetime import datetime, timezone
import json
import sys
import unittest
from pathlib import Path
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
        self.assertEqual(daily.validate(current, sample(100, 101)), "publish")
        self.assertEqual(daily.validate(current, sample(101, 80)), "publish")
        self.assertEqual(daily.validate({}, current), "publish")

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
