import sys
import json
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from upstream_review import stage, advance, live_upstream
from notify_upstream_review import resend_error
import sync
from sync import build_feed


def feed(games, events=()):
    return {"games": games, "events": list(events), "honkaiNews": [], "sources": []}


BASE = {"id": "aa", "name": "甲", "version": "1", "bannerUrl": "https://example.com/old.jpg"}
OLD = {"id": "old", "gameId": "aa", "title": "活动", "startAt": "2026-12-01T00:00:00Z",
       "endAt": "2026-12-07T00:00:00Z", "sourceType": "community"}
NEW = {**OLD, "id": "new", "startAt": "2026-12-02T00:00:00Z"}
NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


class ReviewTests(unittest.TestCase):
    def test_timeout_only_changes_runtime_and_next_cycle_reopens_the_same_differences(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            public, review, manual = (root / name for name in ("events.json", "SRA.json", "manual.json"))
            initial = build_feed(feed([BASE], [OLD]), {"games": [], "events": []}, NOW.isoformat())
            original_text = json.dumps(initial)
            public.write_text(original_text, encoding="utf-8")
            review.write_text(json.dumps({"schemaVersion": 1, "approved": None, "pending": None, "rejected": {}}), encoding="utf-8")
            manual.write_text('{"games":[],"events":[]}', encoding="utf-8")
            candidate = feed([{**BASE, "version": "2"}], [NEW])
            with patch.multiple(sync, OUT=public, REVIEW=review, MANUAL=manual), patch.object(sync, "fetch_candidate", return_value=candidate) as fetch:
                with patch.object(sys, "argv", ["sync.py"]):
                    sync.main()
                self.assertEqual(public.read_text(encoding="utf-8"), original_text)
                batch = json.loads(review.read_text(encoding="utf-8"))
                self.assertEqual(len(batch["pending"]["changes"]), 2)
                batch["pending"]["deadlineAt"] = "2000-01-01T00:00:00+00:00"
                review.write_text(json.dumps(batch), encoding="utf-8")
                with patch.object(sys, "argv", ["sync.py", "--publish-only"]):
                    sync.main()
                self.assertEqual(fetch.call_count, 1)
                self.assertEqual(public.read_text(encoding="utf-8"), original_text)
                staged = json.loads(review.read_text(encoding="utf-8"))
                self.assertIsNone(staged["pending"])
                self.assertEqual(staged["runtime"]["changes"]["games"]["aa"]["version"], "2")
                self.assertEqual(staged["runtime"]["changes"]["events"]["old"]["startAt"], NEW["startAt"])
                with patch.object(sys, "argv", ["sync.py"]):
                    sync.main()
                staged = json.loads(review.read_text(encoding="utf-8"))
                self.assertNotEqual(staged["pending"]["id"], batch["pending"]["id"])
                self.assertEqual([item["id"] for item in staged["pending"]["changes"]], ["games:aa:version", "events:old"])
                staged["pending"]["decisions"]["games:aa:version"] = "sync"
                review.write_text(json.dumps(staged), encoding="utf-8")
                with patch.object(sys, "argv", ["sync.py", "--publish-only"]):
                    sync.main()
            github = json.loads(public.read_text(encoding="utf-8"))
            self.assertEqual(github["games"][0]["version"], "2")
            self.assertEqual(github["events"][0]["startAt"], OLD["startAt"])
            self.assertEqual(json.loads(review.read_text(encoding="utf-8"))["pending"]["applied"], {"games:aa:version": "sync"})

    def test_partial_review_preserves_rejection_at_deadline(self):
        approved = feed([BASE], [OLD])
        state = {"approved": deepcopy(approved), "pending": None, "rejected": {}}
        candidate = feed([{**BASE, "version": "2", "bannerUrl": "https://example.com/new.jpg"},
                          {"id": "bb", "name": "乙"}], [NEW])
        stage(state, candidate, {}, NOW)
        self.assertEqual(state["approved"], approved)
        items = state["pending"]["changes"]
        self.assertEqual({item["id"] for item in items}, {"games:aa:version", "games:aa:bannerUrl", "games:bb", "events:old"})
        state["pending"]["decisions"] = {"games:aa:bannerUrl": "skip", "events:old": "hide"}
        self.assertFalse(advance(state, NOW + timedelta(hours=8, seconds=-1)))
        self.assertFalse(advance(state, NOW + timedelta(hours=8)))
        self.assertEqual(state["approved"], approved)
        self.assertEqual(live_upstream(state)["games"], [{**BASE, "version": "2"}, {"id": "bb", "name": "乙"}])
        self.assertEqual(live_upstream(state)["events"], [])
        stage(state, candidate, {}, NOW + timedelta(hours=9))
        self.assertEqual({item["id"] for item in state["pending"]["changes"]}, {"games:aa:version", "games:bb"})

    def test_all_decisions_can_publish_early_with_manual_overrides(self):
        state = {"approved": feed([BASE], [OLD]), "pending": None, "rejected": {}}
        game = {**BASE, "name": "人工名称", "syncWithSra": True}
        manual = {"games": [game], "events": [{**OLD, "hidden": True}]}
        stage(state, feed([{**BASE, "version": "2", "name": "上游名称"}], [NEW]), manual, NOW)
        self.assertEqual([item["id"] for item in state["pending"]["changes"]], ["games:aa:version"])
        state["pending"]["decisions"] = {"games:aa:version": "sync"}
        self.assertTrue(advance(state, NOW))
        live = build_feed(state["approved"], manual, NOW.isoformat())
        self.assertEqual(live["games"][0]["version"], "2")
        self.assertEqual(live["games"][0]["name"], "人工名称")
        self.assertEqual(live["events"], [])


class ReviewEmailTests(unittest.TestCase):
    def test_resend_reports_known_403_without_exposing_response_text(self):
        cases = [
            ({"name": "validation_error", "message": "The private.example domain is not verified."},
             "未验证的发件域"),
            ({"name": "validation_error", "message": "You can only send testing emails to private@example.com."},
             "测试收件限制"),
            ({"code": "invalid_permission", "message": "Missing scope for private@example.com."},
             "invalid_permission"),
            ({"name": "suspended_api_key"}, "suspended_api_key"),
        ]
        for payload, hint in cases:
            with self.subTest(hint=hint):
                error = HTTPError("https://api.resend.com/emails", 403, "Forbidden", {},
                                  BytesIO(json.dumps(payload).encode()))
                diagnostic = resend_error(error)
                self.assertIn(hint, diagnostic)
                self.assertNotIn("private", diagnostic)

    def test_unrecognized_resend_403_points_to_provider_logs(self):
        for body in (b'{"name":"private@example.com"}', b'<html>private@example.com</html>'):
            with self.subTest(body=body):
                error = HTTPError("https://api.resend.com/emails", 403, "Forbidden", {}, BytesIO(body))
                diagnostic = resend_error(error)
                self.assertIn("HTTP 403", diagnostic)
                self.assertIn("Resend Logs", diagnostic)
                self.assertNotIn("private@example.com", diagnostic)


if __name__ == "__main__":
    unittest.main()
