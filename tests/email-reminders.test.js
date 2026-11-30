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

test('account state defaults new personal center fields for pre-migration rows', () => {
  const result = stateOf({ games: '["a"]', completed: '["done"]', checkins: '{}', revision: 3, active: 1 });
  assert.deepEqual({ ...result }, {
    games: ['a'], completed: ['done'], followed: [], checkins: {}, timelinePreferences: {}, reminderPreferences: {}, revision: 3, active: true
  });
});
