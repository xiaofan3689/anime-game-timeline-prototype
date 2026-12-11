import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';

async function setup({offline = false} = {}) {
  const source = readFileSync(new URL('../admin/app.js', import.meta.url), 'utf8');
  const elements = new Map();
  function node() {
    let value = '';
    return {
      options: [],
      get value() { return value; },
      set value(next) { value = this.options.some(option => option.value === next) ? next : ''; },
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
  elements.set('event-form', {
    elements: Object.assign([gameId], {gameId}),
    reset() { gameId.value = gameId.options[0]?.value ?? ''; }
  });
  const data = {
    games: [{id: 'manual', name: '人工游戏'}],
    events: [
      {id: 'existing', gameId: 'archived-game', title: '历史活动'},
      {id: 'planet-event', gameId: 'planet', title: '星布谷地活动'}
    ]
  };
  const context = createContext({
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, node());
        return elements.get(id);
      },
      createElement: node
    },
    window: {addEventListener() {}},
    location: {hash: ''},
    Option: function (label, value) { Object.assign(this, {label, value}); },
    fetch: async path => path === '/api/admin/manual'
      ? Response.json({sha: 'test', data})
      : offline
        ? new Response('temporarily unavailable', {status: 503})
        : Response.json({
          games: [{id: 'planet', name: '星布谷地'}, {id: 'ananta', name: '无限大'}],
          events: []
        })
  });
  const evaluate = script => runInContext(script, context);
  evaluate(source.slice(0, source.indexOf(';(()=>')).replace('\nload();', ''));
  // Both scripts run as classic scripts in the same page, in this order.
  const picker = readFileSync(new URL('../admin/game-picker-order.js', import.meta.url), 'utf8');
  evaluate(picker);
  assert.equal(typeof elements.get('load-picker-order').onclick, 'function');
  await evaluate('load()');
  return {gameId, elements, evaluate};
}

test('admin activity editor uses manual games during a feed failure and preserves historical game IDs', async () => {
  const {gameId, evaluate} = await setup({offline: true});
  evaluate('edit("event", -1)');
  assert.equal(gameId.value, 'manual');
  evaluate('edit("event", 0)');
  assert.equal(gameId.value, 'archived-game');
  assert.deepEqual(gameId.options.map(option => option.value), ['manual', 'archived-game']);
});

test('both new-activity buttons use the currently selected catalog game even with no events', async () => {
  const {gameId, elements, evaluate} = await setup();
  evaluate('$("manage-events").onclick()');
  const filter = elements.get('manage-game-filter');
  assert.equal(filter.value, 'planet');
  filter.value = 'ananta';
  filter.onchange();
  assert.match(elements.get('managed-events').textContent, /暂无活动/);
  elements.get('add-selected-event').onclick();
  assert.equal(gameId.value, 'ananta');
  elements.get('new-event').onclick();
  assert.equal(gameId.value, 'ananta');
  assert.equal(gameId.options.find(option => option.value === 'ananta')?.label, '无限大（ananta）');
  evaluate('edit("event", 1)');
  assert.equal(gameId.value, 'planet');
  assert.equal(gameId.options.find(option => option.value === 'planet')?.label, '星布谷地（planet）');
});

test('admin game editor keeps the general code-group add button after rendering', async () => {
  const source = readFileSync(new URL('../admin/app.js', import.meta.url), 'utf8');
  assert.ok(source.includes('hasAttribute("data-add-code-group")'));
  assert.ok(source.includes('add.textContent="添加兑换码组"'));
});
