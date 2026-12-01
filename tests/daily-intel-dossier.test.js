import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const module = { exports: {} };
vm.runInNewContext(await readFile(new URL('../lib/daily-intel-dossier.js', import.meta.url), 'utf8'), { module, Intl, Date, Map, Set, Object, Number, String, Math });
const dossier = module.exports;

test('weighted draw skips empty ranks and respects boundaries', () => {
  const cards = ['S','A','B','C'].map(rank=>({rank}));
  for (const [roll,rank] of [[0,'S'],[.05,'A'],[.2,'B'],[.5,'C']])
    assert.equal(dossier.chooseCharacter(cards,()=>roll).rank,rank);
  assert.equal(dossier.chooseCharacter([cards[0]],()=>.99).rank,'S');
  assert.equal(dossier.chooseCharacter([]),null);
});

test('one character can draw any verified line and legacy cards still draw', () => {
  const first={quote:'甲',quoteType:'入场',sourceName:'官网',sourceUrl:'https://example.com/a'};
  const second={...first,quote:'乙'};
  const card={id:'hero',gameId:'a',name:'测试角色',quotes:[first,{...first,sourceUrl:'invalid'},second]};
  assert.equal(dossier.verifiedCharacters({characters:[card]},['a']).length,1);
  assert.equal(dossier.chooseQuote(card,()=>0),first);
  assert.equal(dossier.chooseQuote(card,()=>0.99),second);
  assert.equal(dossier.chooseQuote(first,()=>0),first);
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
test('homepage scripts show only character calls for selected games', async () => {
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

  const context = vm.createContext({Date, Intl, Set, document:{
    getElementById: () => root, createElement: tag => Object.assign(new Element(), {tag})
  }, S:{feed:{games:[game],events:[]},selected:new Set(['ak'])},
  localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
  fetch:async()=>({ok:true,json:async()=>catalog}), setInterval(){},setTimeout(){},
  addEventListener:(key,fn)=>{events[key]=fn;}});
  context.window=context;
  for (const path of paths) vm.runInContext(await readFile(new URL('../'+path, import.meta.url),'utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  const button = label => root.all().find(node=>node.textContent===label);
  for (const removed of ['版本更新情报','新活动发现','即将失效兑换码','复制兑换码']) assert.equal(button(removed),undefined);
  assert.ok(button('角色来电'));
  button('抽取角色').onclick();
  assert.ok(root.querySelector('img').src);
  const quote = root.querySelector('blockquote').textContent;
  game.version='修改后的版本';
  button('再抽一次').onclick();
  assert.ok(root.querySelector('blockquote').textContent);
  assert.equal(button('原始版本'),undefined);
  assert.equal(button('修改后的版本'),undefined);
  button('收藏').onclick();
  assert.ok(button('已收藏'));
  for (const id of ['ys','ba-cn']) {
    context.S.selected = new Set([id]);
    events['timeline-preferences-changed']();
    button('抽取角色').onclick();
    assert.ok(catalog.characters.some(c => c.gameId === id && root.querySelector('blockquote').textContent.includes(c.quote)));
  }
});
