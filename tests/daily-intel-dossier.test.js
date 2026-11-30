import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const module = { exports: {} };
vm.runInNewContext(await readFile(new URL('../lib/daily-intel-dossier.js', import.meta.url), 'utf8'), { module, Intl, Date, Map, Set, Object, Number, String, Math });
const dossier = module.exports;

const feed = {
  generatedAt: '2026-11-30T02:00:00Z',
  sources: [{ gameId: 'a', upstreamUpdatedAt: '2026-11-30T01:00:00Z' }],
  games: [
    { id: 'a', name: '甲', version: '2.0', versionName: '新章', nextVersionAt: '2026-12-02T10:00:00Z', codesExpireAt: '2026-11-30T15:00:00Z', previewCodes: ['TODAY', 'TODAY'] },
    { id: 'b', name: '乙', version: '1.0', codesExpireAt: '2026-12-03T15:00:00Z', previewCodes: ['THREE'] },
    { id: 'c', name: '丙', codesExpireAt: '2026-12-07T15:00:00Z', previewCodes: ['SEVEN'] }
  ],
  events: [
    { id: 'new', gameId: 'a', title: '新活动', startAt: '2026-11-30T13:00:00Z', endAt: '2026-12-02T13:00:00Z' },
    { id: 'old', gameId: 'a', title: '过旧活动', startAt: '2026-11-20T13:00:00Z', endAt: '2026-12-02T13:00:00Z' },
    { id: 'other', gameId: 'z', title: '其他游戏', startAt: '2026-11-30T13:00:00Z', endAt: '2026-12-02T13:00:00Z' }
  ]
};

const quotes = { characters: [
  { id: 'hero', gameId: 'a', name: '角色甲', quote: '已核实的短台词。', quoteType: '入场句', sourceName: '官方资料', sourceUrl: 'https://example.com/a' },
  { id: 'invalid', gameId: 'a', name: '无来源角色', quote: '不能展示', quoteType: '名言', sourceName: '资料', sourceUrl: 'http://example.com/not-https' },
  { id: 'other', gameId: 'z', name: '其他角色', quote: '不应展示', quoteType: '名言', sourceName: '资料', sourceUrl: 'https://example.com/z' }
] };

test('dossier groups selected-game code expiry into today, 3-day, and 7-day windows', () => {
  const result = dossier.collect(feed, new Set(['a', 'b', 'c']), quotes, { now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai' });
  assert.deepEqual(Array.from(result.codes.today, item => item.game.id), ['a']);
  assert.deepEqual(Array.from(result.codes.threeDays, item => item.game.id), ['b']);
  assert.deepEqual(Array.from(result.codes.sevenDays, item => item.game.id), ['c']);
  assert.deepEqual(Array.from(result.codes.today[0].codes), ['TODAY']);
});

test('dossier excludes stale and unrelated activities and only accepts source-backed character quotes', () => {
  const result = dossier.collect(feed, ['a'], quotes, { now: '2026-11-30T12:00:00Z', timeZone: 'Asia/Shanghai' });
  assert.deepEqual(Array.from(result.activities, event => event.id), ['new']);
  assert.equal(result.character.name, '角色甲');
  assert.equal(result.characterCount, 1);
});

test('daily character choice is stable for the same date and can rotate by attempt', () => {
  const choices = [
    { id: 'one', gameId: 'a', name: '一', quote: '甲', quoteType: '台词', sourceName: '官方', sourceUrl: 'https://example.com/1' },
    { id: 'two', gameId: 'a', name: '二', quote: '乙', quoteType: '台词', sourceName: '官方', sourceUrl: 'https://example.com/2' }
  ];
  const first = dossier.chooseCharacter(choices, '2026-11-30:a', 0);
  assert.equal(dossier.chooseCharacter(choices, '2026-11-30:a', 0).id, first.id);
  assert.notEqual(dossier.chooseCharacter(choices, '2026-11-30:a', 1).id, first.id);
});

test('homepage includes the dossier and loadable quote data without inventing quote content', async () => {
  const [html, client, data] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../daily-intel-dossier.js', import.meta.url), 'utf8'),
    readFile(new URL('../data/character-quotes.json', import.meta.url), 'utf8')
  ]);
  assert.match(html, /id="daily-intel-dossier"/);
  assert.match(html, /daily-intel-dossier\.js/);
  assert.match(client, /character-quotes\.json/);
  assert.ok(dossier.verifiedCharacters(JSON.parse(data), ['ak']).length >= 2);
  const scripts = [...html.matchAll(/<script src="([^"]+)/g)].map(match => match[1].split('?')[0]);
  assert.ok(scripts.includes('/lib/daily-intel-dossier.js'));
  assert.ok(scripts.indexOf('/lib/daily-intel-dossier.js') < scripts.indexOf('/daily-intel-dossier.js'));
});
test('homepage scripts restore the dossier, copy a live code and redraw only the character', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const paths = [...html.matchAll(/src="\/(.*?)\?[^"]*"/g)].map(m => m[1]).filter(p => /^(lib\/)?daily-intel-dossier\.js$/.test(p));
  class Element {
    children = [];
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    get firstChild() { return this.children[0]; }
    all() { return [this, ...this.children.flatMap(node => node.all())]; }
    querySelector(tag) { return this.all().find(node => node.tag === tag); }
  }
  const root = new Element(), values = new Map(), events = {};
  const now = Date.now(), expiry = new Date(now + 600000).toISOString();
  const game = {id:'ak', name:'明日方舟', version:'原始版本', codesExpireAt:expiry, previewCodes:['LIVE']};
  const catalog = JSON.parse(await readFile(new URL('../data/character-quotes.json', import.meta.url)));
  let copied;
  const context = vm.createContext({Date, Intl, Set, document:{
    getElementById: () => root, createElement: tag => Object.assign(new Element(), {tag})
  }, S:{feed:{games:[game],events:[]},selected:new Set(['ak'])},
  localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
  navigator:{clipboard:{writeText: async value => { copied=value; }}},
  fetch:async()=>({ok:true,json:async()=>catalog}), setInterval(){},setTimeout(){},
  addEventListener:(key,fn)=>{events[key]=fn;}});
  context.window=context;
  for (const path of paths) vm.runInContext(await readFile(new URL('../'+path, import.meta.url),'utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  const button = label => root.all().find(node=>node.textContent===label);
  button('复制兑换码').onclick();
  assert.equal(copied,'LIVE');
  const quote = root.querySelector('blockquote').textContent;
  game.version='修改后的版本';
  button('换一位角色').onclick();
  assert.notEqual(root.querySelector('blockquote').textContent,quote);
  assert.ok(button('原始版本'));
  assert.equal(button('修改后的版本'),undefined);
  button('收藏').onclick();
  assert.ok(button('已收藏'));
});
