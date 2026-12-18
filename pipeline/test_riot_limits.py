"""Deterministic tests of a shared regional budget. No network or real sleep."""
from datetime import datetime, timezone
from email.utils import format_datetime
import unittest
from unittest.mock import Mock, patch

import requests

from riot_client import BudgetExhausted, RateLimiter, RiotTFTClient


def response(status, headers=None):
    return Mock(status_code=status, headers=headers or {}, json=lambda: {"ok": True})


class RegionalBudgetTests(unittest.TestCase):
    def setUp(self):
        self.now = 0.0
        self.enterContext(patch("riot_client.time.monotonic", side_effect=lambda: self.now))
        self.enterContext(patch("riot_client.time.sleep", side_effect=self.advance))
        self.enterContext(patch("riot_client.requests.Session", side_effect=Mock))
        self.limiter = RateLimiter()

    def advance(self, seconds):
        self.assertGreater(seconds, 0)
        self.now += seconds

    def client(self, *responses, attempts=5):
        client = RiotTFTClient("fake", self.limiter, attempts)
        client.session.get.side_effect = responses
        return client

    def test_caller_and_higher_headers_cannot_exceed_either_window(self):
        limiter = RateLimiter([(500, 1), (10000, 120)])
        limiter.observe("match", {"X-App-Rate-Limit": "500:10,30000:600"})
        times = []
        for i in range(226):
            limiter.acquire("match" if i % 2 else "match_ids")
            times.append(self.now)
        for count, seconds in [(20, 1), (100, 120)]:
            for first, following in zip(times, times[count:]):
                self.assertGreaterEqual(following - first, seconds)
        self.assertEqual(limiter.requests, 226)
        self.assertLess(self.now, 245)

    def test_lower_method_limit_survives_other_hosts_and_spares_other_methods(self):
        headers = {"X-Method-Rate-Limit": "invalid,1:15,0:1", "X-App-Rate-Limit": "3:30"}
        a = self.client(response(200, headers), response(200))
        b = self.client(response(200), response(200))
        a.match("sg2", "match-a")
        b.match_ids("vn2", "player")
        self.assertEqual(self.now, 0)
        b.match("vn2", "match-b")
        self.assertAlmostEqual(self.now, 15.01)
        a.apex_league("sg2", "master")
        self.assertAlmostEqual(self.now, 30.01)
        self.assertEqual(self.limiter.requests, 4)

    def test_429_survives_failed_last_retry_and_isolated_clusters_do_not_pause(self):
        a = self.client(response(429, {"Retry-After": "17"}), attempts=1)
        b = self.client(response(200))
        with self.assertLogs("riot", "WARNING"), self.assertRaises(RuntimeError) as error:
            a.match_ids("na1", "private-id")
        self.assertNotIn("private-id", str(error.exception))
        RateLimiter().acquire()
        self.assertEqual(self.now, 0)
        b.match("br1", "match")
        self.assertGreaterEqual(self.now, 17)
        self.assertEqual((self.limiter.requests, self.limiter.throttles), (2, 1))

    def test_deadline_prevents_wait_and_any_further_attempt(self):
        self.limiter = RateLimiter(deadline=3)
        client = self.client(response(429, {"Retry-After": "30"}), attempts=1)
        with self.assertLogs("riot", "WARNING"), self.assertRaises(BudgetExhausted):
            client.match("kr", "match")
        client.session.get.assert_called_once()
        self.assertEqual(client.session.get.call_args.kwargs["timeout"], 3)
        self.assertEqual(self.now, 0)
        with self.assertRaises(BudgetExhausted):
            self.limiter.acquire()
        limiter = RateLimiter([(1, 4)], deadline=3)
        limiter.acquire()
        with self.assertRaises(BudgetExhausted):
            limiter.acquire()
        self.assertEqual(self.now, 0)
        self.assertEqual(limiter.requests, 1)

    def test_unavailable_service_backoff_and_deadline(self):
        self.limiter = RateLimiter(deadline=8)
        client = self.client(response(503, {"Retry-After": "7"}), requests.Timeout())
        with self.assertLogs("riot", "WARNING"), self.assertRaises(BudgetExhausted):
            client.match("sg2", "match")
        self.assertEqual(self.now, 7)
        self.assertEqual(client.session.get.call_args.kwargs["timeout"], 1)
        self.assertEqual(self.limiter.requests, 2)

    def test_retry_after_dates_and_malformed_headers(self):
        date = format_datetime(datetime.fromtimestamp(1600, timezone.utc), usegmt=True)
        for value, minimum in [(date, 100), ("bad", 5), ("NaN", 5), ("-1", 5)]:
            start = self.now
            client = self.client(response(429, {"Retry-After": value}), response(200))
            with self.assertLogs("riot", "WARNING"), patch("riot_client.time.time", return_value=1500):
                self.assertTrue(client.match("euw1", "match")["ok"])
            self.assertGreaterEqual(self.now - start, minimum)

    def test_backoff_charges_retries_and_does_not_expose_ids(self):
        client = self.client(requests.Timeout("url/private-id"), response(502), response(404))
        with self.assertLogs("riot", "WARNING") as logs:
            self.assertIsNone(client.match_ids("kr", "private-id"))
        self.assertNotIn("private-id", str(logs.output))
        self.assertEqual(self.now, 3)
        self.assertEqual(self.limiter.requests, 3)
        with self.assertRaises(RuntimeError) as error:
            self.client(response(400)).match_ids("jp1", "private-id")
        self.assertNotIn("private-id", str(error.exception))
