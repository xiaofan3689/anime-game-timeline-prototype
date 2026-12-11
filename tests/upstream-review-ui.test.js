import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import test from 'node:test';

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.options = this.tagName === 'SELECT' ? this.children : undefined;
  }

  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children.splice(0, this.children.length, ...children); }
  setAttribute(name, value) { this.attributes[name] = value; }
  scrollIntoView() {}
}

test('upstream review shows all conflicting sources and submits the chosen source', async () => {
  const root = new Element('section');
  const pending = {
    id: 'batch',
    deadlineAt: '2099-12-01T20:00:00Z',
    startedAt: '2099-12-01T12:00:00Z',
    decisions: {},
    changes: [{
      id: 'events:event-1',
      section: 'events',
      label: '测试活动',
      before: null,
      after: {id: 'event-1', title: '测试活动', sourceName: 'SRA 社区整理'},
      sourceChoices: [
        {sourceName: 'SRA 社区整理', event: {title: 'SRA 活动内容'}},
        {sourceName: 'game-schedule', event: {title: '日程活动内容'}}
      ]
    }]
  };
  let submitted;
  const context = createContext({
    document: {getElementById: () => root, createElement: tag => new Element(tag)},
    fetch: async (_url, options) => {
      if (options?.method === 'PUT') {
        submitted = JSON.parse(options.body);
        pending.decisions = Object.fromEntries(submitted.decisions.map(item => [item.id, item.decision]));
      }
      return Response.json({sha: 'test-sha', pending, lastReview: null});
    },
    Date,
    Map,
    Object,
    JSON,
    Math,
    Intl,
    Option: function Option(label, value) {
      this.textContent = label;
      this.value = value;
      this.disabled = false;
    }
  });
  const source = readFileSync(new URL('../admin/upstream-review.js', import.meta.url), 'utf8')
    .replace(/\nload\(\);\s*$/, '\nglobalThis.loadTask = load();');
  runInContext(source, context);
  await context.loadTask;

  const descendants = element => [element, ...(element.children || []).flatMap(descendants)];
  const select = descendants(root).find(element => element.tagName === 'SELECT');
  assert.deepEqual(select.options.map(option => option.value), ['', 'source:SRA 社区整理', 'source:game-schedule', 'skip', 'hide']);
  assert.ok(descendants(root).some(element => element.textContent === '查看各来源活动内容'));
  assert.ok(descendants(root).some(element => element.textContent.includes('SRA 活动内容')));
  assert.ok(descendants(root).some(element => element.textContent.includes('日程活动内容')));

  select.value = 'source:game-schedule';
  select.onchange();
  const save = descendants(root).find(element => element.textContent === '保存选择');
  await save.onclick();
  assert.equal(JSON.stringify(submitted.decisions), JSON.stringify([
    {id: 'events:event-1', decision: 'source:game-schedule'}
  ]));
});
