import sys
import json
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from upstream_review import stage, advance, live_upstream
import sync
from sync import build_feed
from auxiliary import collect


def feed(games, events=()):
    return {"games": games, "events": list(events), "honkaiNews": [], "sources": []}


BASE = {"id": "aa", "name": "甲", "version": "1", "bannerUrl": "https://example.com/old.jpg"}
OLD = {"id": "old", "gameId": "aa", "title": "活动", "startAt": "2026-12-01T00:00:00Z",
       "endAt": "2026-12-07T00:00:00Z", "sourceType": "community"}
NEW = {**OLD, "id": "new", "startAt": "2026-12-02T00:00:00Z"}
NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


class ReviewTests(unittest.TestCase):
    def test_timeout_automatically_syncs_undecided_differences_to_github(self):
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
                batch = json.loads(review.read_text(encoding="utf-8"))
                self.assertEqual(len(batch["pending"]["changes"]), 2)
                batch["pending"]["deadlineAt"] = "2000-01-01T00:00:00+00:00"
                review.write_text(json.dumps(batch), encoding="utf-8")
                with patch.object(sys, "argv", ["sync.py", "--publish-only"]):
                    sync.main()
                self.assertEqual(fetch.call_count, 1)
                staged = json.loads(review.read_text(encoding="utf-8"))
                self.assertIsNone(staged["pending"])
                published = json.loads(public.read_text(encoding="utf-8"))
                self.assertEqual(published["games"][0]["version"], "2")
                self.assertEqual(published["events"][0]["startAt"], NEW["startAt"])
                self.assertTrue(staged["lastReview"]["timedOut"])
                self.assertEqual(staged["lastReview"]["synced"], 2)
                with patch.object(sys, "argv", ["sync.py"]):
                    sync.main()
                staged = json.loads(review.read_text(encoding="utf-8"))
                self.assertIsNone(staged["pending"])
            github = json.loads(public.read_text(encoding="utf-8"))
            self.assertEqual(github["games"][0]["version"], "2")
            self.assertEqual(github["events"][0]["startAt"], NEW["startAt"])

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
        self.assertTrue(advance(state, NOW + timedelta(hours=8)))
        self.assertEqual(state["approved"]["games"][0]["version"], "2")
        self.assertEqual(live_upstream(state)["games"], [{**BASE, "version": "2"}, {"id": "bb", "name": "乙"}])
        self.assertEqual(live_upstream(state)["events"], [])
        self.assertEqual(state["lastReview"]["hidden"], 1)
        self.assertEqual(state["lastReview"]["skipped"], 1)
        self.assertEqual(state["lastReview"]["synced"], 2)

    def test_new_activity_source_collision_defaults_to_sra_and_can_keep_game_schedule(self):
        from upstream_review import resolve_source_conflicts
        sra_event = {**NEW, "id": "sra-id", "sourceName": "SRA 社区整理", "sourceUrl": "https://sra.example/event"}
        schedule_event = {**NEW, "id": "schedule-id", "startAt": "2026-12-02T01:00:00Z",
                          "endAt": "2026-12-04T00:00:00Z", "sourceName": "game-schedule",
                          "sourceUrl": "https://schedule.example/event"}
        approved = feed([BASE])
        candidate = feed([BASE], [schedule_event, sra_event])
        resolved = resolve_source_conflicts(approved, candidate)
        self.assertEqual(len(resolved["events"]), 1)
        self.assertEqual(resolved["events"][0]["sourceName"], "SRA 社区整理")

        state = {"approved": deepcopy(approved), "pending": None, "rejected": {}}
        stage(state, candidate, {}, NOW)
        change = state["pending"]["changes"][0]
        self.assertEqual([choice["sourceName"] for choice in change["sourceChoices"]],
                         ["SRA 社区整理", "game-schedule"])
        state["pending"]["decisions"][change["id"]] = "source:game-schedule"
        self.assertTrue(advance(state, NOW))
        selected = state["approved"]["events"][0]
        self.assertEqual(selected["sourceName"], "game-schedule")
        self.assertEqual(selected["startAt"], schedule_event["startAt"])

        staged = {"approved": deepcopy(state["approved"]), "pending": None, "rejected": {}}
        stage(staged, candidate, {}, NOW + timedelta(hours=8))
        self.assertIsNone(staged["pending"])
        defaulted = {"approved": deepcopy(approved), "pending": None, "rejected": {}}
        stage(defaulted, candidate, {}, NOW)
        self.assertTrue(advance(defaulted, NOW + timedelta(hours=8)))
        self.assertEqual(defaulted["approved"]["events"][0]["sourceName"], "SRA 社区整理")
        self.assertTrue(defaulted["lastReview"]["timedOut"])

    def test_existing_source_selection_survives_other_source_and_stale_fetches(self):
        from upstream_review import resolve_source_conflicts
        selected = {**OLD, "sourceName": "game-schedule"}
        fallback = {**NEW, "sourceName": "SRA 社区整理"}
        approved = feed([BASE], [selected])
        healthy_fallback = feed([BASE], [fallback])
        candidate = resolve_source_conflicts(approved, healthy_fallback)
        self.assertEqual(candidate["events"], [])

        schedule_update = {**selected, "id": "schedule-new", "startAt": "2026-12-03T00:00:00Z",
                           "endAt": "2026-12-09T00:00:00Z"}
        both_sources = resolve_source_conflicts(
            approved, feed([BASE], [fallback, schedule_update])
        )
        self.assertEqual(len(both_sources["events"]), 1)
        self.assertEqual(both_sources["events"][0]["sourceName"], "game-schedule")
        self.assertEqual(both_sources["events"][0]["startAt"], schedule_update["startAt"])
        schedule_copy = {**schedule_update, "id": "schedule-copy", "startAt": "2026-12-04T00:00:00Z"}
        selected_group = resolve_source_conflicts(
            approved, feed([BASE], [fallback, schedule_update, schedule_copy])
        )
        self.assertEqual([event["sourceName"] for event in selected_group["events"]],
                         ["game-schedule", "game-schedule"])

        stale_candidate = feed([BASE], [fallback])
        stale_candidate["sources"] = [{"gameId": "aa", "sourceName": "game-schedule", "status": "stale"}]
        self.assertEqual(resolve_source_conflicts(approved, stale_candidate)["events"], [selected])

        removed = resolve_source_conflicts(approved, feed([BASE], [fallback]))
        self.assertEqual(removed["events"], [])

    def test_schedule_collector_preserves_matching_titles_for_source_review(self):
        now = "2026-12-01T00:00:00+00:00"
        sra = {**OLD, "gameId": "pcr", "sourceName": "SRA 社区整理"}
        events = [sra]
        game = {"pcr": "公主连结（国服）"}
        sources = []
        def get_json(url):
            if url.endswith("/pcr"):
                return {"data": [{"title": OLD["title"], "start_time": OLD["startAt"],
                                  "end_time": OLD["endAt"], "linkUrl": "https://schedule.example"}]}
            if "ennead.cc" in url:
                return []
            return {"data": []}
        collect(get_json, sync.iso, sync.event_id, sync.valid_event, game, events,
                sources, {"events": [], "sources": []}, now)
        self.assertEqual([event["sourceName"] for event in events],
                         ["SRA 社区整理", "game-schedule"])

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


if __name__ == "__main__":
    unittest.main()
