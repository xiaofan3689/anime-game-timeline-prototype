import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';

test('admin activity editor selects a game for new activities and preserves the game on existing activities', async () => {
  const source = readFileSync(new URL('../admin/app.js', import.meta.url), 'utf8');
  const elements = new Map();
  function node() {
    return {
      options: [],
      value: '',
      replaceChildren() { this.options = []; this.value = ''; },
      add(option) {
        this.options.push(option);
        if (this.options.length === 1) this.value = option.value;
      },
      append() {},
      scrollIntoView() {}
    };
  }
  const gameId = Object.assign(node(), {name: 'gameId', type: 'select-one'});
  elements.set('event-form', {elements: Object.assign([gameId], {gameId}), reset() {}});
  const data = {
    games: [{id: 'manual', name: '人工游戏'}],
    events: [{id: 'existing', gameId: 'archived-game', title: '历史活动'}]
  };
  const context = createContext({
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, node());
        return elements.get(id);
      },
      createElement: node
    },
    window: {},
    location: {hash: ''},
    Option: function (label, value) { Object.assign(this, {label, value}); },
    fetch: async path => path === '/api/admin/manual'
      ? Response.json({sha: 'test', data})
      : new Response('temporarily unavailable', {status: 503})
  });
  // Exercise the real load, render, and edit functions without the unrelated page integrations.
  runInContext(source.slice(0, source.indexOf('function saveForm(')) + '\n' +
    source.slice(source.indexOf('async function normalizeEventIds('), source.indexOf(';(()=>')), context);
  await runInContext('load()', context);
  runInContext('edit("event", -1)', context);
  assert.equal(gameId.value, 'manual');
  runInContext('edit("event", 0)', context);
  assert.equal(gameId.value, 'archived-game');
  assert.deepEqual(gameId.options.map(option => option.value), ['manual', 'archived-game']);
});
