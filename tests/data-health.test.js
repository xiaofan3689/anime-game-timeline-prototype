import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../lib/data-health.js';

const now = Date.parse('2026-11-30T00:00:00Z');
const game = { id: 'ys', name: '原神' };
const event = { gameId: 'ys', sourceType: 'community' };
const source = extra => ({ gameId: 'ys', url: 'https://example.test/feed.json', status: 'ok', fetchedAt: '2026-11-30T00:00:00Z', upstreamUpdatedAt: '2026-11-29T12:00:00Z', ...extra });
const health = (sources, events = [event], extraGame = game, extra = {}) => globalThis.resolveGameHealth({ game: extraGame, events, sources, now, ...extra });

test('recent verifiable upstream metadata reports healthy', () => {
  assert.equal(health([source()]).status, 'healthy');
});

test('an old upstream update reports review even when this sync just fetched it', () => {
  const old = source({ fetchedAt: '2026-11-30T00:00:00Z', upstreamUpdatedAt: '2026-11-26T00:00:00Z' });
  assert.equal(health([old]).status, 'review');
});

test('a real stale source record reports sync failure', () => {
  assert.equal(health([source({ status: 'stale' })]).status, 'sync-error');
});

test('an explicit manual event marker reports manually maintained', () => {
  assert.equal(health([source()], [{ gameId: 'ys', sourceType: 'manual' }]).status, 'manual');
});

test('missing upstream update metadata stays unknown and requires review', () => {
  assert.equal(health([source({ upstreamUpdatedAt: undefined })]).status, 'review');
});

test('a fresh website generation cannot refresh the upstream timestamp', () => {
  const old = source({ fetchedAt: '2026-11-30T00:00:00Z', upstreamUpdatedAt: '2026-11-26T00:00:00Z' });
  assert.equal(health([old], [event], game, { generatedAt: '2026-11-30T00:00:00Z' }).upstreamUpdatedAt, '2026-11-26T00:00:00.000Z');
  assert.equal(health([old], [event], game, { generatedAt: '2026-11-30T00:00:00Z' }).status, 'review');
});
