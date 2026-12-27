import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = new vm.Script(readFileSync(new URL('../milestones.js', import.meta.url), 'utf8'));
const game = {
  id: 'zzz', name: '绝区零', previewAt: '2026-12-30T19:31:00+08:00',
  previewUrl: 'https://live.bilibili.com/32805602', previewRecapUrl: 'https://example.org/recap',
  codesExpireAt: '2026-11-22T23:59:00+08:00', previewCodes: ['CODE'],
  versionNoticeAt: '2026-12-02T11:00:00+08:00', nextVersionAt: '2027-01-13T11:00:00+08:00'
};

function renderAt(time, overrides = {}) {
  function element(tag, cls, text) {
    return {
      text, children: [], before() {}, classList: {add() {}, toggle() {}},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; }
    };
  }
  const section = element();
  script.runInNewContext({
    S: {feed: {games: [{...game, ...overrides}], events: []}, selected: new Set([game.id])},
    Date: class extends Date { static now() { return Date.parse(time); } },
    n: element, document: {createElement: tag => tag === 'section' ? section : element(), getElementById: element},
    render() {}, url: value => value, URL, fmt: {format: date => date.toISOString()}
  });
  function content(node) {
    return [node.href || node.text, ...node.children.map(content)].filter(Boolean).join(' ');
  }
  return content(section);
}

test('新前瞻优先于上期截止时间、版本日期与残留回顾图', () => {
  for (const fields of [{}, {codesExpireAt: null}, {previewRecapUrl: null}]) {
    const result = renderAt('2026-12-28T10:00:00+08:00', fields);
    assert.match(result, /前瞻直播：2026-12-30T11:31/);
    assert.ok(result.includes(game.previewUrl));
    assert.doesNotMatch(result, /recap|CODE|版本更新|预下载/);
  }
  assert.ok(renderAt(game.previewAt).includes(game.previewUrl));
  assert.match(renderAt('2026-12-30T22:00:00+08:00'), /暂无版本大事件/);
});

test('终末地旧截止日不遮挡带 h5 路径的直播间', () => {
  const result = renderAt('2026-12-29T19:29:00+08:00', {
    name: '明日方舟：终末地', previewAt: '2026-12-29T19:30:00+08:00',
    previewUrl: 'https://live.bilibili.com/h5/1921300321', codesExpireAt: '2026-11-24T23:50:00+08:00',
    versionNoticeAt: '2026-11-26T11:00:00+08:00', updateReferenceAt: '2027-01-06T11:00:00+08:00',
    nextVersionAt: '2027-01-07T11:00:00+08:00'
  });
  assert.match(result, /前瞻直播：2026-12-29T11:30/);
  assert.ok(result.includes('https://live.bilibili.com/h5/1921300321'));
});

test('本期回顾和兑换码在开播后可见，截止后保留版更和预下载提示', () => {
  const current = {codesExpireAt: '2027-01-01T00:00:00+08:00', preDownloadAt: '2027-01-11T10:00:00+08:00'};
  const start = renderAt(game.previewAt, current);
  assert.match(start, /recap CODE 复制 兑换截止/);
  assert.doesNotMatch(start, /前瞻直播/);
  const expired = renderAt(current.codesExpireAt, current);
  assert.doesNotMatch(expired, /CODE|预下载/);
  assert.match(expired, /版本更新：/);
  assert.match(renderAt(current.preDownloadAt, current), /已开启预下载/);
  assert.match(renderAt('2027-01-13T00:00:00+08:00', current), /今日版本更新/);
  assert.match(renderAt('2027-01-14T00:00:00+08:00', current), /暂无版本大事件/);
});

test('版本归档后仍可显示未到期的独立兑换码，不带出过期回顾', () => {
  const result = renderAt('2027-01-14T00:00:00+08:00', {
    codesExpireAt: '2027-01-01T00:00:00+08:00',
    codeGroups: [{codes: ['GENERIC'], expiresAt: '2027-01-16T00:00:00+08:00'}]
  });
  assert.match(result, /GENERIC 复制/);
  assert.doesNotMatch(result, /recap|前瞻直播|版本更新/);
});
