import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const module = { exports: {} };
vm.runInNewContext(await readFile(new URL('../lib/timeline-filters.js', import.meta.url), 'utf8'), { module });
const filters = module.exports;

const now = Date.parse('2026-11-30T12:00:00+08:00');
const games = {
  cn: { id: 'cn', name: '测试游戏', region: 'CN' },
  jp: { id: 'jp', name: '测试游戏（日服）' },
  global: { id: 'global', name: '测试游戏（国际服）' },
  unknown: { id: 'unknown', name: '未注明区域的游戏' }
};
const event = (id, startAt, endAt, gameId = 'cn') => ({ id, gameId, startAt, endAt });

test('7-day and 30-day windows include overlaps and exclude exact end boundaries', () => {
  const events = [
    event('live', '2026-11-29T00:00:00+08:00', '2026-12-01T00:00:00+08:00'),
    event('edge-7', '2026-12-07T12:00:00+08:00', '2026-12-08T12:00:00+08:00'),
    event('inside-30', '2026-12-29T11:59:59+08:00', '2026-12-30T11:59:59+08:00'),
    event('edge-30', '2026-12-30T12:00:00+08:00', '2026-12-31T12:00:00+08:00'),
    event('ended', '2026-11-28T00:00:00+08:00', '2026-11-30T12:00:00+08:00')
  ];
  assert.deepEqual(filters.filterEvents(events, { now, horizonDays: 7 }).map(item => item.id), ['live']);
  assert.deepEqual(filters.filterEvents(events, { now, horizonDays: 30 }).map(item => item.id), ['live', 'edge-7', 'inside-30']);
});

test('ending soon uses real end instants, includes 48-hour edge and excludes invalid or ended events', () => {
  const events = [
    event('soon', '2026-11-29T10:00:00+08:00', '2026-12-02T11:59:59+08:00'),
    event('edge', '2026-11-30T11:00:00+08:00', '2026-12-02T12:00:00+08:00'),
    event('later', '2026-11-29T10:00:00+08:00', '2026-12-02T12:00:01+08:00'),
    event('ended', '2026-11-29T10:00:00+08:00', '2026-11-30T11:59:59+08:00'),
    event('missing-end', '2026-11-29T10:00:00+08:00', null),
    event('invalid', 'not-a-date', '2026-12-01T10:00:00+08:00')
  ];
  assert.deepEqual(filters.filterEvents(events, { now, endingSoon: true }).map(item => item.id), ['soon', 'edge']);
});

test('combined follow, region, and date filters preserve unknown classifications', () => {
  assert.equal(filters.regionOf(games.cn), 'cn');
  assert.equal(filters.regionOf(games.jp), 'jp');
  assert.equal(filters.regionOf(games.global), 'global');
  assert.equal(filters.regionOf(games.unknown), 'unknown');
  assert.equal(filters.regionOf({ id: 'ba-jp', name: 'Blue Archive' }), 'unknown');
  const events = [
    event('follow-cn', '2026-11-30T11:00:00+08:00', '2026-12-01T11:00:00+08:00', 'cn'),
    event('unfollow-cn', '2026-11-30T11:00:00+08:00', '2026-12-01T11:00:00+08:00', 'cn'),
    event('follow-unknown', '2026-11-30T11:00:00+08:00', '2026-12-01T11:00:00+08:00', 'unknown')
  ];
  const options = { now, games, horizonDays: 7, followedOnly: true, isFollowed: id => id !== 'unfollow-cn' };
  assert.deepEqual(filters.filterEvents(events, options).map(item => item.id), ['follow-cn', 'follow-unknown']);
  assert.deepEqual(filters.filterEvents(events, { ...options, region: 'cn' }).map(item => item.id), ['follow-cn']);
  assert.deepEqual(filters.filterEvents(events, { ...options, region: 'unknown' }).map(item => item.id), ['follow-unknown']);
});

test('both view controls and render paths remain wired to the same filtered events', async () => {
  const [html, app] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../app.js', import.meta.url), 'utf8')
  ]);
  assert.match(html, /data-view="timeline"/);
  assert.match(html, /data-view="calendar"/);
  assert.match(app, /if\(S\.view==="calendar"\)\{renderCalendar\(events,gm,root\)/);
  assert.match(app, /bindTimelinePosition\(scroll,start,days\)/);
  assert.match(app, /renderCalendar\(events,games,root\)/);
});
