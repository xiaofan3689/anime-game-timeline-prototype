import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eligible } from '../lib/email-reminders.js';
import { stateOf } from '../lib/email-session.js';

const now = Date.parse('2026-11-30T12:00:00+08:00');
const feed = { games: [], events: [
  { id: 'soon-a', gameId: 'a', endAt: new Date(now + 10 * 3600000).toISOString() },
  { id: 'later-a', gameId: 'a', endAt: new Date(now + 36 * 3600000).toISOString() },
  { id: 'soon-b', gameId: 'b', endAt: new Date(now + 10 * 3600000).toISOString() }
] };

test('reminder window and enable switch are applied independently per game', () => {
  const result = eligible(feed, ['a', 'b'], [], now, {}, {
    a: { enabled: false, hours: 48 },
    b: { enabled: true, hours: 12 }
  });
  assert.deepEqual(result.map(event => event.id), ['soon-b']);
});

test('legacy reminder accounts retain the 48 hour default', () => {
  assert.deepEqual(eligible(feed, ['a'], [], now).map(event => event.id), ['soon-a', 'later-a']);
});

test('start and end reminders follow independent per-game selections and timing', () => {
  const timed = { games: [], events: [
    { id: 'starting', gameId: 'a', startAt: new Date(now + 30 * 60000).toISOString(), endAt: new Date(now + 48 * 3600000).toISOString() },
    { id: 'ending', gameId: 'a', startAt: new Date(now - 2 * 3600000).toISOString(), endAt: new Date(now + 18 * 3600000).toISOString() }
  ] };
  const result = eligible(timed, ['a'], [], now, {}, { a: { enabled: true, hours: 24, types: { start: true, end: true } } });
  assert.deepEqual(result.map(item => item.reminderType), ['start', 'end']);
  assert.equal(eligible(timed, ['a'], [], now, {}, { a: { enabled: true, hours: 24, types: { start: false, end: false } } }).length, 0);
});

test('game milestone reminders use published preview, code expiry, and update dates', () => {
  const timed = { events: [], games: [{ id: 'a', codesExpireAt: new Date(now + 12 * 3600000).toISOString(), previewAt: new Date(now + 30 * 60000).toISOString(), nextVersionAt: new Date(now + 20 * 3600000).toISOString(), previewCodes: ['ABC'] }] };
  const result = eligible(timed, ['a'], [], now, {}, { a: { enabled: true, hours: 48, types: { codes: true, stream: true, update: true } } });
  assert.deepEqual(result.map(item => item.reminderType), ['stream', 'codes', 'update']);
  assert.equal(eligible(timed, ['a'], [], now, {}, { a: { enabled: true, hours: 48, channels: { email: false }, types: { codes: true, stream: true, update: true } } }).length, 0);
});

test('account state defaults new personal center fields for pre-migration rows', () => {
  const result = stateOf({ games: '["a"]', completed: '["done"]', checkins: '{}', revision: 3, active: 1 });
  assert.deepEqual({ ...result }, {
    games: ['a'], completed: ['done'], followed: [], checkins: {}, timelinePreferences: {}, reminderPreferences: {}, revision: 3, active: true
  });
});
