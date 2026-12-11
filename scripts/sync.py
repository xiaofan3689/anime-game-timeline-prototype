"""Collect upstream data for review and build the public feed from approved data."""
from auxiliary import collect
from upstream_review import advance, bootstrap, digest, live_upstream, rows, SECTIONS, stage, upstream_game_field
import argparse
from copy import deepcopy
import json
import hashlib
import os
import tempfile
import time
import signal
import sys
import threading
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/events.json"
MANUAL = ROOT / "data/manual.json"
REVIEW = ROOT / "data/SRA.json"
GAMES = {
    "ys": "原神", "nte": "异环", "sr": "崩坏：星穹铁道",
    "zzz": "绝区零", "ww": "鸣潮", "ak": "明日方舟",
    "end": "明日方舟：终末地", "ba-cn": "蔚蓝档案（国服）",
    "ba-jp": "蔚蓝档案（日服）", "ba-global": "蔚蓝档案（国际服）",
    "xtlr": "星塔旅人", "infinitynikki": "无限暖暖",
    "gf2": "少女前线2：追放", "pgr": "战双帕弥什",
    "czn": "卡厄斯梦境（国际服）", "bd2": "棕色尘埃2",
    "nikke": "NIKKE（国际服）", "hyrz": "火影忍者",
}
GAME_ICONS = {
    "ys": "https://ys.mihoyo.com/favicon.ico",
    "nte": "https://nte.perfectworld.com/favicon.ico",
    "sr": "https://sr.mihoyo.com/favicon.ico",
    "zzz": "https://zzz.mihoyo.com/favicon.ico",
    "ww": "https://mc.kurogames.com/favicon.ico",
    "ak": "https://ak.hypergryph.com/favicon.ico",
    "end": "https://endfield.hypergryph.com/favicon.ico",
    "ba-cn": "https://bluearchive-cn.com/favicon.ico",
    "ba-jp": "https://bluearchive.jp/favicon.ico",
    "ba-global": "https://bluearchive.nexon.com/favicon.ico",
    "xtlr": "https://stella-sora.com/favicon.ico",
    "infinitynikki": "https://infinitynikki.infoldgames.com/favicon.ico",
    "gf2": "https://gf2.sunborngame.com/favicon.ico",
    "pgr": "https://pns.kurogames.com/favicon.ico",
    "czn": "https://chaoszeronightmare.com/favicon.ico",
    "bd2": "https://www.browndust2.com/favicon.ico",
    "nikke": "https://nikke-en.com/favicon.ico",
    "hyrz": "https://hyrz.qq.com/favicon.ico",
}
BASE = "https://starrailassistant.top/api/v1/activity/"
CN_OFFSET = "+08:00"


def iso(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("缺少时间")
    value = value.strip().replace("Z", "+00:00")
    if len(value) == 10:
        raise ValueError("时间需精确到分钟并带时区")
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        # SRA's Chinese feeds use local server times without a numeric offset.
        value += CN_OFFSET
        parsed = datetime.fromisoformat(value)
    return parsed.isoformat(timespec="seconds")


def event_id(game_id, name, start):
    key = f"{game_id}|{name}|{start}".encode("utf-8")
    return hashlib.sha256(key).hexdigest()[:20]


def valid_event(item):
    start = datetime.fromisoformat(item["startAt"])
    end = datetime.fromisoformat(item["endAt"])
    if end <= start:
        raise ValueError("结束时间必须晚于开始时间")
    return item


def get_json(url, with_metadata=False):
    started = time.monotonic()
    print(f"FETCH START {url}", flush=True)
    def deadline(signum, frame):
        raise TimeoutError("request exceeded 30 second total deadline")
    bounded = hasattr(signal, "SIGALRM") and threading.current_thread() is threading.main_thread()
    old_handler = signal.signal(signal.SIGALRM, deadline) if bounded else None
    if bounded:
        signal.alarm(30)
    req = Request(url, headers={"User-Agent": "AnimeEventsPrototype/0.1 (+https://github.com/)", "Accept": "application/json"})
    try:
        with urlopen(req, timeout=18) as response:
            body = json.load(response)
            if not with_metadata:
                return body
            last_modified = response.headers.get("Last-Modified")
            try:
                parsed = parsedate_to_datetime(last_modified) if last_modified else None
                upstream_updated_at = parsed.astimezone(timezone.utc).isoformat(timespec="seconds") if parsed and parsed.tzinfo else None
            except (TypeError, ValueError):
                upstream_updated_at = None
            return body, upstream_updated_at
    finally:
        if bounded:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, old_handler)


def get_json_with_metadata(url):
    return get_json(url, with_metadata=True)


def load_previous():
    if not OUT.exists():
        return {}
    try:
        previous = json.loads(OUT.read_text(encoding="utf-8-sig"))
        if not isinstance(previous, dict):
            raise ValueError("缓存根节点必须是对象")
        return previous
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        print(f"WARN 忽略损坏的旧活动缓存 {OUT}: {exc}")
        return {}


def write_json(path, result, *, compact=False):
    encoded = json.dumps(result, ensure_ascii=False, indent=None if compact else 2, allow_nan=False) + "\n"
    json.loads(encoded)
    path.parent.mkdir(parents=True, exist_ok=True)
    name = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n", dir=path.parent, prefix=path.stem + ".", suffix=".tmp", delete=False) as handle:
            name = handle.name
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        json.loads(Path(name).read_text(encoding="utf-8"))
        os.replace(name, path)
    finally:
        if name and Path(name).exists():
            Path(name).unlink()


def fetch_candidate(previous, now):
    games = {k: {"id": k, "name": v, "iconUrl": GAME_ICONS.get(k), "version": None, "versionName": None, "bannerUrl": None} for k, v in GAMES.items()}
    events = []
    sources = []
    previous_events = previous.get("events", [])
    previous_sources = {s.get("gameId"): s for s in previous.get("sources", [])}
    previous_games = {game["id"]: game for game in previous.get("games", [])}
    for game_id, name in GAMES.items():
        url = BASE + game_id + ".json"
        try:
            feed, upstream_updated_at = get_json(url, with_metadata=True)
            if not isinstance(feed.get("activities"), list):
                raise ValueError("上游数据缺少 activities 列表")
            games[game_id].update({"version": feed.get("version"), "versionName": feed.get("versionName"), "bannerUrl": feed.get("cover") or None})
            for field in ("versionNoticeAt", "nextVersionAt", "previousVersionAt", "updateReferenceAt", "preDownloadAt", "previewAt", "codesExpireAt"):
                if isinstance(feed.get(field), str):
                    try:
                        games[game_id][field] = iso(feed[field])
                    except ValueError:
                        print(f"SKIP {game_id}: invalid {field}")
            for field in ("officialUrl", "previewUrl", "previewBannerUrl", "previewRecapUrl"):
                if isinstance(feed.get(field), str) and feed[field].startswith("https://"):
                    games[game_id][field] = feed[field]
            if isinstance(feed.get("previewCodes"), list):
                games[game_id]["previewCodes"] = [value for value in feed["previewCodes"] if isinstance(value, str) and value.strip()]
            if isinstance(feed.get("previewCodeGroups"), list):
                games[game_id]["previewCodeGroups"] = feed["previewCodeGroups"]
            if isinstance(feed.get("nextVersionEstimated"), bool):
                games[game_id]["nextVersionEstimated"] = feed["nextVersionEstimated"]
            count = 0
            for activity in feed["activities"]:
                try:
                    start, end = iso(activity["startTime"]), iso(activity["endTime"])
                    title = str(activity["name"]).strip()
                    if not title:
                        raise ValueError("活动名称为空")
                    events.append(valid_event({
                        "id": event_id(game_id, title, start), "gameId": game_id,
                        "title": title, "startAt": start, "endAt": end,
                        "category": activity.get("kind") or "活动",
                        "sourceType": "community", "sourceName": "SRA 社区整理",
                        "sourceUrl": url, "imageUrl": activity.get("cover"),
                    }))
                    count += 1
                except (KeyError, TypeError, ValueError) as exc:
                    print(f"SKIP {game_id}: {exc}")
            sources.append({"gameId": game_id, "url": url, "fetchedAt": now, "upstreamUpdatedAt": upstream_updated_at, "status": "ok", "eventCount": count})
            print(f"OK {name}: {count} events")
        except Exception as exc:
            if game_id in previous_games:
                games[game_id] = dict(previous_games[game_id])
            else:
                games.pop(game_id, None)
            kept = [e for e in previous_events if e.get("gameId") == game_id and e.get("sourceType") == "community"]
            events.extend(kept)
            old = previous_sources.get(game_id, {})
            sources.append({"gameId": game_id, "url": url, "fetchedAt": old.get("fetchedAt"), "upstreamUpdatedAt": old.get("upstreamUpdatedAt"), "status": "stale", "eventCount": len(kept), "error": str(exc)})
            print(f"STALE {name}: {exc}")
    honkai_news = collect(get_json, iso, event_id, valid_event, games, events, sources, previous, now, get_json_with_metadata)
    return {"honkaiNews": honkai_news, "games": list(games.values()), "events": events, "sources": sources}


def build_feed(approved, manual, now):
    games = {game["id"]: dict(game) for game in approved["games"]}
    events = list(approved["events"])
    upstream_games = set(games)
    for game in manual.get("games", []):
        if not all(isinstance(game.get(k), str) and game[k].strip() for k in ("id", "name")):
            raise ValueError("人工游戏需要非空 id、name")
        manual_game = {k: game.get(k) for k in ("id", "name", "iconUrl", "version", "versionName", "bannerUrl", "versionNoticeAt", "nextVersionAt", "nextVersionEstimated", "previewBannerUrl", "previewUrl", "previewAt", "codesExpireAt", "previewCodes", "previewCodeGroups", "previousVersionAt", "updateReferenceAt", "preDownloadAt", "officialUrl", "previewRecapUrl", "syncWithSra")}
        if game["id"] not in upstream_games:
            manual_game["dataMaintenance"] = "manual"
        if game.get("syncWithSra") is True and game["id"] in games:
            approved_game = games[game["id"]]
            manual_game.update({k: v for k, v in approved_game.items() if upstream_game_field(game, k)})
        games[game["id"]] = manual_game
    for item in manual.get("events", []):
        if item.get("disabled") is True:
            continue
        game_id, title = item["gameId"], item["title"].strip()
        if game_id not in games or not title:
            raise ValueError("人工活动需要已定义的游戏及非空名称")
        start, end = iso(item["startAt"]), iso(item["endAt"])
        # Manual entries require an explicit timezone, avoiding ambiguous region times.
        if not any(mark in item["startAt"][10:] for mark in ("+", "-", "Z")) or not any(mark in item["endAt"][10:] for mark in ("+", "-", "Z")):
            raise ValueError("人工活动时间必须带时区偏移，例如 +08:00")
        events.append(valid_event({
            "recurring": item.get("recurring") is True, "dailyCheckin": item.get("dailyCheckin") is True, "checkinTarget": int(item.get("checkinTarget") or 1), "activityUrl": item.get("activityUrl") or "", "featured": item.get("featured") is True, "id": item.get("id") or event_id(game_id, title, start),
            "gameId": game_id, "title": title, "startAt": start, "endAt": end,
            "category": item.get("category") or "活动",
            "sourceType": "manual", "sourceName": "人工录入",
            "sourceUrl": item.get("sourceUrl"), "imageUrl": item.get("imageUrl"),
        }))
    suppressed = {e.get("id") or event_id(e["gameId"], e["title"].strip(), iso(e["startAt"])) for e in manual.get("events", []) if e.get("disabled") is True or e.get("hidden") is True}
    disabled = {g["id"] for g in manual.get("games", []) if g.get("disabled") is True}
    games = {k: v for k, v in games.items() if k not in disabled}
    events = [e for e in events if e["gameId"] in games and e["id"] not in suppressed]
    events = list({e["id"]: e for e in events}.values())
    events.sort(key=lambda e: (e["startAt"], e["gameId"], e["title"]))
    return {"honkaiNews": approved["honkaiNews"], "schemaVersion": 1, "generatedAt": now, "games": list(games.values()), "events": events, "sources": approved["sources"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish-only", action="store_true", help="Apply review decisions and manual edits without fetching")
    parser.add_argument("--scheduled", action="store_true", help="Collect at most once every eight hours")
    args = parser.parse_args()
    public = load_previous()
    if not all(isinstance(public.get(key), list) for key in ("games", "events", "sources")):
        raise ValueError("正式活动数据不可读取，停止同步")
    manual = json.loads(MANUAL.read_text(encoding="utf-8-sig"))
    original = json.loads(REVIEW.read_text(encoding="utf-8-sig"))
    if original.get("schemaVersion") != 1:
        raise ValueError("上游审批文件版本无效")
    state = deepcopy(original)
    # Read the actual GitHub file on every run. A runtime publication cannot become the next baseline.
    state["approved"] = bootstrap(public, manual, GAMES)
    now = datetime.now(timezone.utc)
    now_text = now.isoformat(timespec="seconds")
    explicit_sync = advance(state, now, manual)
    manual_digest = digest(manual)
    manual_changed = state.get("manualDigest", manual_digest) != manual_digest
    state["manualDigest"] = manual_digest
    canonical = build_feed(state["approved"], manual, now_text)
    if (explicit_sync or manual_changed) and any(public.get(key) != canonical[key] for key in SECTIONS):
        write_json(OUT, canonical)
        public = canonical
        print(f"PUBLISHED {len(public['events'])} GitHub events")
    previous_start = state.get("lastFetchAt")
    due = not previous_start or now >= datetime.fromisoformat(previous_start) + timedelta(hours=8)
    if not args.publish_only and state["pending"] is None and (not args.scheduled or due):
        state["lastFetchAt"] = now_text
        candidate = fetch_candidate(live_upstream(state), now_text)
        stage(state, candidate, manual, now)
    live = build_feed(live_upstream(state), manual, now_text)
    runtime = {}
    for section in SECTIONS:
        before, after = rows(canonical, section), rows(live, section)
        runtime[section] = {
            key: after.get(key) for key in dict.fromkeys((*before, *after))
            if before.get(key) != after.get(key)
        }
    state["runtime"] = {"baseGeneratedAt": public.get("generatedAt"), "changes": runtime,
                        **state.get("sourceStatus", {})}
    state.pop("approved", None)
    if state != original:
        write_json(REVIEW, state, compact=True)
    if state["pending"]:
        print(f"PENDING {state['pending']['id']} ({len(state['pending']['changes'])} changes)")


if __name__ == "__main__":
    main()
