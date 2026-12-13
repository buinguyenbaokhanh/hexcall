"""Synthetic table fixtures keep future patch dates out of the test suite."""
import unittest
from unittest.mock import patch

import requests

from patch_schedule import URL, update_schedule


def table(*rows):
    return "<table><tbody>" + "".join(
        f"<tr><td>{label}</td><td>{when}</td></tr>" for label, when in rows
    ) + "</tbody></table>"


def page(text):
    response = requests.Response()
    response.status_code = 200
    response.encoding = "utf-8"
    response._content = text.encode()
    return response


@patch("patch_schedule.requests.get")
class ScheduleTests(unittest.TestCase):
    def setUp(self):
        self.bundled = {"18.7": "2026-11-17"}
        self.saved = {"19.1": "2026-12-01"}

    def test_explicit_dates_only(self, get):
        get.return_value = page(
            "<p>TFT 19.3 January 1, 2027</p>"
            "<tr><td>TFT 19.3</td><td>January 1, 2027</td></tr>" +
            table(("TFT 18.7", "November 17, 2026"),
                  ("<strong>TFT&nbsp;19.1</strong>", "December 1, 2026 (Tuesday)"),
                  ("TFT 19.2", "December 15, 2026"),
                  ("LoL 19.3", "December 20, 2026"),
                  ("TFT 19.3", "Jan 1, 2027"),
                  ("TFT 19.3", "January 1"))
        )
        self.assertEqual(update_schedule(self.bundled, {}),
                         {"19.1": "2026-12-01", "19.2": "2026-12-15"})
        get.assert_called_once_with(URL, timeout=8, allow_redirects=False)

    def test_new_table_can_continue_cached_schedule(self, get):
        get.return_value = page(table(("TFT 19.2", "December 15, 2026")))
        self.assertEqual(update_schedule(self.bundled, self.saved),
                         {"19.1": "2026-12-01", "19.2": "2026-12-15"})
        self.assertEqual(self.saved, {"19.1": "2026-12-01"})
        self.assertEqual(update_schedule(self.bundled | self.saved, self.saved),
                         {"19.2": "2026-12-15"})

    def test_invalid_updates_keep_the_last_verified_schedule(self, get):
        good = ("TFT 19.2", "December 15, 2026")
        for rows in [
            [], [("TFT 18.7", "November 15, 2026"), good],
            [("TFT 19.1", "December 2, 2026"), good],
            [("TFT 19.3", "December 30, 2026"), good],
            [("TFT 21.1", "December 30, 2026")],
            [("TFT 19.2", "November 30, 2026")],
            [good, ("TFT 19.2", "December 16, 2026")],
            [good, ("TFT 19.1", "December 1, 2026")],
            [good, ("TFT 19.3", "January 1, 2028")],
            [good, ("TFT 19.3", "February 30, 2027")],
        ]:
            with self.subTest(rows=rows), self.assertLogs("patch_schedule", level="WARNING"):
                get.return_value = page(table(*rows))
                self.assertEqual(update_schedule(self.bundled, self.saved), self.saved)

    def test_outage_reuses_valid_cache_only(self, get):
        get.side_effect = requests.Timeout()
        with self.assertLogs("patch_schedule", level="WARNING"):
            self.assertEqual(update_schedule(self.bundled, self.saved), self.saved)
            self.assertEqual(update_schedule(self.bundled, {"19.2": "2026-12-15"}), {})
            self.assertEqual(update_schedule(self.bundled, {"19.1": "bad"}), {})
