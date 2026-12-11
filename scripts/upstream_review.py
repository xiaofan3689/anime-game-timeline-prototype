"""Deterministic staging and publication for upstream review batches."""
from copy import deepcopy
from datetime import datetime, timedelta
import hashlib
import json
import re
from uuid import uuid4


SECTIONS = ("games", "events", "honkaiNews")
SRA_VERSION_FIELDS = ("version", "versionName", "bannerUrl")
OPTIONAL_VERSION_FIELDS = (
    "versionNoticeAt", "nextVersionAt", "previousVersionAt", "updateReferenceAt",
    "preDownloadAt", "previewAt", "codesExpireAt", "officialUrl", "previewUrl",
    "previewBannerUrl", "previewRecapUrl", "previewCodes", "previewCodeGroups", "nextVersionEstimated",
)
SOURCE_PRIORITY = {"SRA 社区整理": 0, "game-schedule": 1}


def event_identity(row):
    title = re.sub(r"[\W_]+", "", row.get("title", "")).casefold()
    return row.get("gameId"), title


def resolve_source_conflicts(approved, candidate):
    """Choose the existing source for tracked events and stage new collisions for review."""
    existing = {}
    for event in approved.get("events", []):
        existing.setdefault(event_identity(event), event)
    source_status = candidate.get("sources", [])

    def source_is_stale(event):
        source_name = event.get("sourceName", "")
        matches = [
            source for source in source_status
            if source.get("gameId") == event.get("gameId")
            and (source.get("sourceName", "") == source_name)
        ]
        if source_name == "SRA 社区整理":
            matches = [
                source for source in source_status
                if source.get("gameId") == event.get("gameId")
                and not source.get("sourceName")
                and "/api/v1/activity/" in source.get("url", "")
            ]
        return bool(matches) and all(source.get("status") == "stale" for source in matches)

    groups = {}
    for event in candidate.get("events", []):
        groups.setdefault(event_identity(event), []).append(event)

    resolved = []
    handled = set()
    for event in candidate.get("events", []):
        identity = event_identity(event)
        if identity in handled:
            continue
        handled.add(identity)
        group = groups[identity]
        by_source = {}
        for option in group:
            by_source.setdefault(option.get("sourceName", ""), option)
        previous = existing.get(identity)
        if previous:
            previous_source = previous.get("sourceName", "")
            selected = [option for option in group if option.get("sourceName", "") == previous_source]
            if not selected and not previous_source and by_source:
                preferred_source = min(
                    by_source,
                    key=lambda source: (SOURCE_PRIORITY.get(source, 100), source),
                )
                selected = [option for option in group if option.get("sourceName", "") == preferred_source]
            if selected:
                resolved.extend(selected)
            elif source_is_stale(previous):
                resolved.append(previous)
            elif not previous_source and len(by_source) == 1:
                resolved.extend(group)
            # A healthy selected source no longer reports this event. Keep it
            # absent from the candidate so the removal itself goes through review.
            continue
        if len(by_source) < 2:
            resolved.extend(group)
            continue

        choices = sorted(
            ({"sourceName": source, "event": option} for source, option in by_source.items()),
            key=lambda choice: (SOURCE_PRIORITY.get(choice["sourceName"], 100), choice["sourceName"]),
        )
        preferred = dict(choices[0]["event"])
        preferred["_sourceChoices"] = choices
        resolved.append(preferred)

    return {**candidate, "events": resolved}


def upstream_game_field(manual, field):
    return field in SRA_VERSION_FIELDS or field in OPTIONAL_VERSION_FIELDS and manual.get(field) is None


def rows(feed, section):
    return {str(row["id"]): row for row in feed[section]}


def digest(value):
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def bootstrap(public, manual, configured_games):
    manual_ids = {game["id"] for game in manual.get("games", [])}
    sourced_ids = {source.get("gameId") for source in public["sources"]} | set(configured_games)
    games = []
    for game in public["games"]:
        if game["id"] in sourced_ids or game["id"] not in manual_ids:
            games.append({k: v for k, v in game.items() if k != "dataMaintenance"})
    return {
        "games": games,
        "events": [row for row in public["events"] if row.get("sourceType") != "manual"],
        "honkaiNews": public.get("honkaiNews", []),
        "sources": public["sources"],
    }


def reconcile_event_ids(current, incoming):
    """Keep IDs stable for unique title matches from the same source."""
    missing = {}
    added = {}
    for old, new, index in ((current, incoming, missing), (incoming, current, added)):
        for key, row in old.items():
            if key not in new:
                index.setdefault(event_identity(row), []).append(key)
    for title in missing.keys() & added.keys():
        if len(missing[title]) == len(added[title]) == 1:
            old_id, new_id = missing[title][0], added[title][0]
            previous, updated = current[old_id], incoming[new_id]
            previous_source = previous.get("sourceName")
            updated_source = updated.get("sourceName")
            if previous_source or updated_source:
                if previous_source != updated_source:
                    continue
                same_source = True
            else:
                same_source = False
            start = max(datetime.fromisoformat(row["startAt"]) for row in (previous, updated))
            end = min(datetime.fromisoformat(row["endAt"]) for row in (previous, updated))
            if same_source or start < end:
                incoming[old_id] = {**incoming.pop(new_id), "id": old_id, "_upstreamId": new_id}
    return incoming


def differences(approved, candidate, manual):
    manual_games = {row["id"]: row for row in manual.get("games", [])}
    manual_events = {row["id"] for row in manual.get("events", []) if row.get("id")}
    manual_titles = {(row["gameId"], row["title"].strip()) for row in manual.get("events", []) if not row.get("id")}
    for section in SECTIONS:
        current, incoming = rows(approved, section), rows(candidate, section)
        if section == "events":
            incoming = reconcile_event_ids(current, incoming)
        for key in dict.fromkeys((*current, *incoming)):
            before, after = current.get(key), incoming.get(key)
            upstream_id = None
            source_choices = None
            if section == "events" and after is not None and "_sourceChoices" in after:
                after = dict(after)
                source_choices = after.pop("_sourceChoices")
            if section == "events" and after is not None and "_upstreamId" in after:
                after = dict(after)
                upstream_id = after.pop("_upstreamId")
            row = after or before
            if section == "events":
                if (key in manual_events or (row["gameId"], row["title"]) in manual_titles
                        or manual_games.get(row["gameId"], {}).get("disabled")):
                    continue
            if section == "games":
                manual_game = manual_games.get(key)
                if manual_game and (manual_game.get("disabled") or not manual_game.get("syncWithSra")):
                    continue
                # Per-source failures and disappearing activity lists do not retire a catalog game.
                if after is None:
                    continue
                if before is not None:
                    for field, value in after.items():
                        if field == "id" or (manual_game and not upstream_game_field(manual_game, field)):
                            continue
                        if before.get(field) != value:
                            yield change(section, key, field, row.get("name"), before.get(field), value)
                    continue
                if manual_game:
                    baseline = {**after, **manual_game}
                    for field in after:
                        if not upstream_game_field(manual_game, field):
                            continue
                        if baseline.get(field) != after.get(field):
                            yield change(section, key, field, row.get("name"), baseline.get(field), after.get(field), seed=baseline)
                    continue
            if before != after:
                title = row.get("name") or row.get("title") or key
                extra = {"upstreamId": upstream_id} if upstream_id else {}
                if source_choices:
                    extra["sourceChoices"] = source_choices
                yield change(section, key, None, title, before, after, **extra)


def change(section, key, field, label, before, after, **extra):
    return {"id": f"{section}:{key}" + (f":{field}" if field else ""), "section": section,
            "key": key, "field": field, "label": label, "before": before, "after": after, **extra}


def stage(state, candidate, manual, started):
    if state["pending"]:
        raise ValueError("Previous review is still pending")
    # Keep source health and fetch timestamps outside the moderation diff.
    approved = state["approved"]
    candidate = resolve_source_conflicts(approved, candidate)
    rejected = state["rejected"]
    changes = [
        item for item in differences(approved, candidate, manual)
        if rejected.get(item["id"]) != digest(item["after"])
    ]
    # If upstream reverted to the GitHub value, stop serving the old temporary value.
    current_ids = {item["id"] for item in changes}
    state["temporary"] = {
        key: value for key, value in state.get("temporary", {}).items() if key in current_ids
    }
    if not changes:
        state["sourceStatus"] = {"at": started.isoformat(timespec="seconds"), "sources": candidate["sources"]}
        return
    state["pending"] = {
        "id": str(uuid4()),
        "startedAt": started.isoformat(timespec="seconds"),
        "deadlineAt": (started + timedelta(hours=8)).isoformat(timespec="seconds"),
        "changes": changes,
        "decisions": {},
        "applied": {},
        "sources": candidate["sources"],
    }


def apply_change(indexed, item, value_override=None):
    target = indexed[item["section"]]
    key, field = item["key"], item["field"]
    value = item["after"] if value_override is None else value_override
    if field:
        target.setdefault(key, deepcopy(item.get("seed") or {"id": key}))[field] = value
    elif value is None:
        target.pop(key, None)
    else:
        target[key] = value


def live_upstream(state):
    approved = state["approved"]
    indexed = {section: deepcopy(rows(approved, section)) for section in SECTIONS}
    for item in state.get("temporary", {}).values():
        apply_change(indexed, item)
    for event_id in state.get("hiddenEvents", []):
        indexed["events"].pop(event_id, None)
    return {**approved, **{section: list(index.values()) for section, index in indexed.items()},
            "sources": state.get("sourceStatus", {}).get("sources", approved["sources"])}


def advance(state, now, manual=None):
    """Apply submitted decisions once. At the deadline, accept undecided default candidates."""
    batch = state["pending"]
    if not batch:
        return False
    decisions = batch["decisions"]
    expired = now >= datetime.fromisoformat(batch["deadlineAt"])
    approved = deepcopy(state["approved"])
    indexed = {section: rows(approved, section) for section in SECTIONS}
    applied = batch.setdefault("applied", {})
    temporary = state.setdefault("temporary", {})
    hidden = set(state.get("hiddenEvents", []))
    canonical_changed = False
    accepted_scope = {
        item["id"]: item for item in differences(approved, snapshot_candidate(approved, batch), manual)
    } if manual is not None else None
    for item in batch["changes"]:
        key = item["id"]
        if key in applied or (key not in decisions and not expired):
            continue
        decision = decisions.get(key, "sync" if expired else "temporary")
        temporary.pop(key, None)
        if accepted_scope is not None and (
            key not in accepted_scope or accepted_scope[key]["before"] != item["before"]
        ):
            applied[key] = "superseded"
            continue
        applied[key] = decision
        if decision == "sync" or decision.startswith("source:"):
            state["rejected"].pop(key, None)
            if item["section"] == "events":
                hidden.discard(item["key"])
            selected_event = None
            if decision.startswith("source:"):
                source_name = decision.removeprefix("source:")
                selected_event = next(
                    (choice["event"] for choice in item.get("sourceChoices", [])
                     if choice.get("sourceName") == source_name),
                    None,
                )
                if selected_event is None:
                    raise ValueError("Selected upstream source is no longer available")
            if selected_event is not None:
                selected_event = {**selected_event, "id": item["key"]}
            apply_change(indexed, item, selected_event)
            canonical_changed = True
        elif decision == "temporary":
            temporary[key] = item
        else:
            state["rejected"][key] = digest(item["after"])
            if item.get("upstreamId"):
                upstream_id = item["upstreamId"]
                state["rejected"][f"events:{upstream_id}"] = digest({**item["after"], "id": upstream_id})
            if decision == "hide":
                hidden.add(item["key"])
    state["hiddenEvents"] = sorted(hidden)
    for section, index in indexed.items():
        approved[section] = list(index.values())
    state["approved"] = approved
    if len(applied) != len(batch["changes"]):
        return canonical_changed
    state["sourceStatus"] = {"at": now.isoformat(timespec="seconds"), "sources": batch["sources"]}
    state["lastReview"] = {"id": batch["id"], "resolvedAt": now.isoformat(timespec="seconds"),
                           "timedOut": expired, "synced": sum(
                               value == "sync" or value.startswith("source:")
                               for value in applied.values()
                           ),
                           "skipped": list(applied.values()).count("skip"),
                           "hidden": list(applied.values()).count("hide"),
                           "temporary": list(applied.values()).count("temporary")}
    state["pending"] = None
    return canonical_changed


def snapshot_candidate(approved, batch):
    indexed = {section: deepcopy(rows(approved, section)) for section in SECTIONS}
    for item in batch["changes"]:
        apply_change(indexed, item)
    return {section: list(index.values()) for section, index in indexed.items()}
