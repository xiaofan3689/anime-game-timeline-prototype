import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeBeian} from '../lib/beian.js';

const empty = {text: '', url: ''};

test('备案设置支持 ICP 与公安联网备案独立配置', () => {
  const result = normalizeBeian({
    icp: {text: ' 京ICP备XXXXXXXX号 ', url: 'https://beian.miit.gov.cn'},
    police: {text: ' 京公网安备 XXXXXXXXXXXXXX号 ', url: 'https://www.beian.gov.cn'}
  });
  assert.equal(result.icp.text, '京ICP备XXXXXXXX号');
  assert.equal(result.icp.url, 'https://beian.miit.gov.cn/');
  assert.equal(result.police.text, '京公网安备 XXXXXXXXXXXXXX号');
  assert.equal(result.police.url, 'https://www.beian.gov.cn/');
});

test('两项备案均可独立留空，旧单条结构兼容为 ICP', () => {
  assert.deepEqual(normalizeBeian({icp: empty, police: {text: '公安备案', url: 'https://example.com/police'}}).icp, empty);
  assert.deepEqual(normalizeBeian({text: '旧备案号', url: 'https://example.com/filing'}), {
    icp: {text: '旧备案号', url: 'https://example.com/filing'},
    police: empty
  });
});

test('备案设置拒绝缺少配对字段、危险协议和含凭据链接', () => {
  assert.throws(() => normalizeBeian({icp: {text: '只有文字', url: ''}, police: empty}), /ICP备案/);
  assert.throws(() => normalizeBeian({icp: empty, police: {text: '公安备案', url: 'javascript:alert(1)'}}), /公安联网备案/);
  assert.throws(() => normalizeBeian({icp: {text: 'ICP备案', url: 'https://user:pass@example.com'}, police: empty}), /ICP备案/);
});

test('公安联网备案链接使用指定图标，ICP备案保持纯文字', () => {
  const source = readFileSync(new URL('../lib/beian.js', import.meta.url), 'utf8');
  assert.match(source, /type === 'police'/);
  assert.match(source, /icon\.src = '\/assets\/beian\/police\.png'/);
  assert.match(source, /icon\.alt = ''/);
  assert.match(source, /site-beian-link-\$\{type\}/);
});
