import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const module = { exports: {} };
vm.runInNewContext(await readFile(new URL('../lib/today-dynamics.js', import.meta.url), 'utf8'), { module, Intl, Date, Map, Set, Object, Number, String });
const today = module.exports;

const feed = {
  generatedAt: '2026-11-30T03:00:00Z',
  games: [
    { id: 'a', name: '甲', version: '2.0', versionName: '新章', versionNoticeAt: '2026-11-30T00:30:00Z', nextVersionAt: '2026-11-30T10:00:00Z', previewAt: '2026-11-30T12:00:00Z', previewUrl: 'https://example.com/live', codesExpireAt: '2026-12-07T15:59:59Z', previewCodes: ['REAL-CODE'] },
    { id: 'b', name: '乙', versionNoticeAt: 'bad', nextVersionAt: null, previewAt: '2026-11-30T01:00:00Z', codesExpireAt: '2026-11-30T13:00:00Z', previewCodes: [] }
  ],
  events: [
    { id: 'start', gameId: 'a', title: '今日开始', startAt: '2026-11-30T01:00:00Z', endAt: '2026-12-01T01:00:00Z' },
    { id: 'end', gameId: 'a', title: '今日结束', startAt: '2026-11-29T01:00:00Z', endAt: '2026-11-30T15:00:00Z' },
    { id: 'other-zone', gameId: 'a', title: '设备时区日期不同', startAt: '2026-11-30T23:30:00Z', endAt: '2026-12-01T00:00:00Z' },
    { id: 'unselected', gameId: 'b', title: '未选择', startAt: '2026-11-30T01:00:00Z', endAt: '2026-11-30T02:00:00Z' }
  ]
};

test('today grouping follows the selected device timezone and distinguishes start from end dates', () => {
  const result = today.collect(feed, new Set(['a']), { now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai' });
  assert.equal(result.today, '2026-11-30');
  assert.deepEqual(Array.from(result.starts, event => event.id), ['start']);
  assert.deepEqual(Array.from(result.ends, event => event.id), ['end']);
  assert.equal(result.starts.some(event => event.id === 'other-zone'), false);
});

test('version announcement and update, livestream, and expiring code require real dated fields', () => {
  const result = today.collect(feed, ['a', 'b'], { now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai' });
  assert.deepEqual(Array.from(result.versions, game => game.id), ['a']);
  assert.deepEqual(Array.from(result.updates, game => game.id), ['a']);
  assert.deepEqual(Array.from(result.previews, game => game.id), ['b', 'a']);
  assert.deepEqual(Array.from(result.codes, item => item.game.id), ['a']);
  assert.deepEqual(Array.from(result.codes[0].codes), ['REAL-CODE']);
});

test('unfinished list contains only followed, incomplete, not ended activities', () => {
  const result = today.collect(feed, ['a'], {
    now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai',
    isFollowed: id => ['start', 'end'].includes(id), isDone: id => id === 'start'
  });
  assert.deepEqual(Array.from(result.unfinished, event => event.id), ['end']);
});

test('today tracks pre-downloads and archives events at their end instant', () => {
  const input = structuredClone(feed);
  input.games[0].preDownloadAt = '2026-11-30T09:00:00Z';
  input.games[1].preDownloadAt = '2026-11-30T16:00:00Z';
  const result = today.collect(input, ['a', 'b'], { now: '2026-11-30T15:00:00Z', timeZone: 'Asia/Shanghai' });
  assert.deepEqual(Array.from(result.preDownloads, game => game.id), ['a']);
  assert.deepEqual(Array.from(result.ended, event => event.id), ['unselected', 'end']);
  assert.deepEqual(Array.from(result.updates, game => game.id), ['a']);
});

test('invalid or missing dates and empty feeds yield empty categories without fabricated items', () => {
  const result = today.collect({ games: [{ id: 'x', previewCodes: ['X'], codesExpireAt: 'invalid', previewAt: null, versionNoticeAt: undefined }], events: [{ id: 'x', gameId: 'x', startAt: 'bad', endAt: null }] }, ['x'], { now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai' });
  for (const key of ['starts', 'ends', 'versions', 'updates', 'codes', 'previews', 'unfinished']) assert.equal(result[key].length, 0, key);
  assert.equal(JSON.stringify(today.collect(null, [], { now: '2026-11-30T12:00:00Z', timeZone: 'UTC' })), JSON.stringify({ today: '2026-11-30', timeZone: 'UTC', starts: [], ends: [], ended: [], versions: [], updates: [], preDownloads: [], codes: [], previews: [], unfinished: [] }));
});

test('homepage loads the today panel and renderer exposes category filtering and timestamps', async () => {
  const [html, app] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../app.js', import.meta.url), 'utf8')
  ]);
  assert.match(html, /id="today-dynamics"/);
  assert.match(html, /today-dynamics\.js/);
  assert.match(app, /todayDynamicsFilter/);
  assert.match(app, /数据更新时间：/);
  assert.match(app, /版本更新/);
  assert.doesNotMatch(app, /版本公告|我的待完成/);
});
