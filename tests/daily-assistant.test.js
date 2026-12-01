import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const module = { exports: {} };
vm.runInNewContext(await readFile(new URL('../lib/daily-assistant.js', import.meta.url), 'utf8'), { module });
const daily = module.exports;

const makeEvent = (id, gameId, startAt, endAt) => ({ id, gameId, startAt, endAt });

test('urgent activities come first, then activities follow the user game order', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const start = '2026-11-29T12:00:00Z';
  const events = [
    makeEvent('late-first-game', 'b', start, '2026-12-04T12:00:00Z'),
    makeEvent('late-second-game', 'a', start, '2026-12-03T12:00:00Z'),
    makeEvent('urgent-edge', 'b', start, '2026-12-01T12:00:00Z'),
    makeEvent('urgent-first', 'a', start, '2026-11-30T13:00:00Z')
  ];
  const result = daily.prioritizeEvents(events, id => ['b', 'a'].indexOf(id), now);
  assert.deepEqual(Array.from(result, event => event.id), ['urgent-first', 'urgent-edge', 'late-first-game', 'late-second-game']);
});

test('active event list drops invalid, ended, future and unselected events and deduplicates IDs', () => {
  const now = Date.parse('2026-11-30T12:00:00+08:00');
  const events = [
    makeEvent('live', 'a', '2026-11-30T10:00:00+08:00', '2026-12-01T10:00:00+08:00'),
    makeEvent('live', 'a', '2026-11-30T10:00:00+08:00', '2026-12-02T10:00:00+08:00'),
    makeEvent('ended', 'a', '2026-11-29T10:00:00+08:00', '2026-11-30T11:00:00+08:00'),
    makeEvent('future', 'a', '2026-11-30T13:00:00+08:00', '2026-12-01T10:00:00+08:00'),
    makeEvent('invalid', 'a', 'bad', 'bad'),
    makeEvent('other-game', 'b', '2026-11-30T10:00:00+08:00', '2026-12-01T10:00:00+08:00')
  ];
  assert.deepEqual(Array.from(daily.activeEvents(events, new Set(['a']), now), event => event.id), ['live']);
});

test('check-in streak and current week count distinct dates using the existing China date convention', () => {
  const summary = daily.checkinSummary([
    '2026-11-27', '2026-11-28', '2026-11-28', '2026-11-29'
  ], new Date('2026-11-29T00:30:00-08:00'));
  assert.equal(summary.streak, 3);
  assert.equal(summary.weekCount, 3);
  assert.equal(summary.weekGoal, 7);
});

test('check-in streak can continue through yesterday and reports no invented history', () => {
  assert.equal(daily.checkinSummary(['2026-11-28', '2026-11-29'], new Date('2026-11-30T12:00:00+08:00')).streak, 2);
  assert.deepEqual({ ...daily.checkinSummary([], new Date('2026-11-30T12:00:00+08:00')) }, { streak: 0, weekCount: 0, weekGoal: 7, recordedDays: 0 });
});
