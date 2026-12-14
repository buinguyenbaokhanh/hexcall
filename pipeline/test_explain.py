"""The model can select Advisor facts, never replace their contents."""
import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import explain
import server

FACTS = [
    {"id": "gear_1", "text": "The carry can use this item."},
    {"id": "fallback", "text": "A second lineup can keep both items."},
]
REQUEST = {"topic": "pivot", "facts": FACTS}


class ExplainTests(unittest.TestCase):
    def setUp(self):
        self.client = server.app.test_client()
        self.enterContext(patch.dict(server._review_hits, clear=True))
        self.enterContext(patch.dict(os.environ, {"HEXCALL_LLM": "ollama"}, clear=True))

    def post(self, body=REQUEST):
        return self.client.post("/api/explain", json=body)

    @patch("requests.post")
    def test_one_ollama_request_and_only_selected_ids_returned(self, post):
        os.environ.update(OLLAMA_HOST="http://local-model/", HEXCALL_OLLAMA_MODEL="small")
        answer = {"ids": ["fallback", "gear_1"]}
        post.return_value.json.return_value = {"message": {"content": json.dumps(answer)}}
        response = self.post()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, answer)
        self.assertTrue(response.cache_control.no_store)
        post.assert_called_once()
        self.assertEqual(post.call_args.args[0], "http://local-model/api/chat")
        args = post.call_args.kwargs
        self.assertEqual(args["timeout"], explain.TIMEOUT)
        payload = args["json"]
        self.assertEqual(payload["model"], "small")
        self.assertEqual(payload["options"]["num_predict"], explain.MAX_TOKENS)
        self.assertNotIn("tools", payload)
        self.assertEqual(json.loads(payload["messages"][-1]["content"]),
                         {"question": explain.TOPICS["pivot"], "facts": FACTS})

    def test_claude_without_retries_or_tools(self):
        os.environ.update(HEXCALL_LLM="claude", ANTHROPIC_API_KEY="example")
        sdk = MagicMock()
        create = sdk.Anthropic.return_value.__enter__.return_value.messages.create
        create.return_value.content = [SimpleNamespace(type="text", text='{"ids":["gear_1"]}')]
        with patch.dict(sys.modules, {"anthropic": sdk}):
            self.assertEqual(self.post({**REQUEST, "topic": "fit"}).json, {"ids": ["gear_1"]})
        sdk.Anthropic.assert_called_once_with(max_retries=0, timeout=explain.TIMEOUT)
        create.assert_called_once()
        self.assertEqual(create.call_args.kwargs["max_tokens"], explain.MAX_TOKENS)
        self.assertNotIn("tools", create.call_args.kwargs)

    @patch("explain.select_ids")
    def test_invalid_requests_skip_model_and_throttle(self, select):
        for body in [[], {}, {**REQUEST, "provider": "claude"}, {**REQUEST, "topic": []},
                     {**REQUEST, "topic": "bad"}]:
            self.assertEqual(self.post(body).status_code, 400)
        for facts in [[], "bad", [None], FACTS * 2, [{"id": "a", "text": "   "}],
                      [{"id": "A", "text": "text"}], [{"id": "a" * 33, "text": "text"}],
                      [{"id": "a", "text": "a" * 421}], [{"id": "a", "text": []}],
                      [{"id": f"a{i}", "text": "text"} for i in range(17)]]:
            with self.subTest(facts=facts):
                self.assertEqual(self.post({**REQUEST, "facts": facts}).status_code, 400)
        self.assertEqual(self.post({"huge": "a" * 50000}).status_code, 413)
        select.assert_not_called()
        self.assertFalse(server._review_hits)

    @patch("explain._ollama")
    def test_ungrounded_or_malformed_selection_falls_back(self, generate):
        for raw in ['{"ids":[]}', '{"ids":["unknown"]}', '{"ids":["fallback","fallback"]}',
                    '{"ids":["fallback"],"text":"fabricated"}', "fabricated"]:
            with self.subTest(raw=raw):
                generate.return_value = raw
                response = self.post()
                self.assertEqual(response.status_code, 502)
                self.assertEqual(set(response.json), {"error"})
                self.assertNotIn("fabricated", response.text)

    def test_unavailable_provider_and_failed_request_are_generic(self):
        os.environ["HEXCALL_LLM"] = "claude"
        with patch("explain.claude_configured", return_value=False):
            self.assertEqual(self.post().status_code, 503)
        os.environ["ANTHROPIC_API_KEY"] = "example"
        with patch.dict(sys.modules, {"anthropic": None}):
            self.assertEqual(self.post().status_code, 503)
        with patch("explain._claude", side_effect=TimeoutError("private")):
            response = self.post()
            self.assertEqual(response.status_code, 502)
            self.assertNotIn("private", response.text)

    @patch("explain.select_ids")
    def test_shares_review_and_chat_bucket(self, select):
        for _ in range(server.REVIEW_RATE_LIMIT):
            server._rate_limited("127.0.0.1")
        response = self.post({**REQUEST, "topic": "risk"})
        self.assertEqual(response.status_code, 429)
        self.assertGreater(int(response.headers["Retry-After"]), 0)
        select.assert_not_called()


class ChatApiTests(unittest.TestCase):
    def setUp(self):
        self.client = server.app.test_client()
        self.enterContext(patch.dict(server._review_hits, clear=True))
        self.stub = SimpleNamespace(answer=MagicMock(), NoKey=RuntimeError)
        self.enterContext(patch.dict(sys.modules, {"chat": self.stub}))

    def test_invalid_payloads_do_not_consume_a_model_call(self):
        for body in [[], {"question": 42}, {"question": " "}, {"question": "x" * 501},
                     {"history": [None]}, {"history": [{"role": "user", "content": 42}]},
                     {"history": [{"role": "system", "content": "text"}]}, {"slice": []},
                     {"provider": {}}, {"viewing": None}, {"viewing": {"focus": []}}]:
            with self.subTest(body=body):
                payload = {"question": "Help", **body} if isinstance(body, dict) else body
                self.assertEqual(self.client.post("/api/chat", json=payload).status_code, 400)
        self.stub.answer.assert_not_called()
        self.assertFalse(server._review_hits)

    def test_provider_details_never_reach_the_user(self):
        for error, status in [(RuntimeError, 503), (TimeoutError, 502)]:
            self.stub.answer.side_effect = error("private host or credential")
            response = self.client.post("/api/chat", json={"question": "Help"})
            self.assertEqual(response.status_code, status)
            self.assertNotIn("private", response.text)
        with patch.dict(sys.modules, {"chat": None}):
            self.assertEqual(self.client.post("/api/chat", json={"question": "Help"}).status_code, 503)

    def test_valid_chat_preserves_history_and_optional_focus(self):
        self.stub.answer.return_value = {"answer": "An answer", "references": []}
        history = [{"role": "user", "content": "My last question"}]
        viewing = {"tab": "Build Advisor", "focus": None}
        response = self.client.post("/api/chat", json={
            "question": " Help ", "history": history, "viewing": viewing, "slice": "sg2-all",
        })
        self.stub.answer.assert_called_once_with("Help", history=history, slice_id="sg2-all",
                                                 viewing=viewing, provider=None)
        self.assertEqual(response.json, self.stub.answer.return_value)
