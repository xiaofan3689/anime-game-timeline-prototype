import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {validate} from '../lib/collaborator-data.js';
const todayModule={exports:{}};
vm.runInNewContext(readFileSync(new URL('../lib/today-dynamics.js',import.meta.url),'utf8'),{module:todayModule,Intl,Date,console});
const {collect}=todayModule.exports;

const base = {id:'aa',name:'甲',iconUrl:'',codeGroups:[
  {codes:['A','B'],expiresAt:'2026-12-02T00:00:00+08:00'},
  {codes:['C'],expiresAt:'2026-12-08T00:00:00+08:00'}
]};

test('游戏支持多个兑换码组并保留每组截止时间', () => {
  const game=validate({games:[base],events:[]}).games[0];
  assert.deepEqual(game.codeGroups,base.codeGroups);
});

test('前瞻兑换码字段保持旧结构，通用兑换码组不读取前瞻字段', () => {
  const game=validate({games:[{id:'aa',name:'甲',iconUrl:'',previewCodes:['OLD'],codesExpireAt:'2026-12-02T00:00:00+08:00'}],events:[]}).games[0];
  assert.deepEqual(game.previewCodes,['OLD']);
  assert.equal(game.codeGroups.length,0);
});

test('协作者兼容旧版 previewCodeGroups 字段并归一化为 codeGroups', () => {
  const game=validate({games:[{id:'aa',name:'甲',iconUrl:'',previewCodeGroups:[
    {codes:['OLD-GROUP'],expiresAt:'2026-12-03T00:00:00+08:00'}
  ]}],events:[]}).games[0];
  assert.deepEqual(game.codeGroups,[{codes:['OLD-GROUP'],expiresAt:'2026-12-03T00:00:00+08:00'}]);
});

test('协作者收集动态兑换码组时跳过无 name 的控件', () => {
  const source = readFileSync(new URL('../collaborator-page.js', import.meta.url), 'utf8');
  assert.ok(source.includes('if(!i.name)continue'));
});

test('版本大事件过滤已过期通用兑换码并显示每组截止时间', () => {
  const source = readFileSync(new URL('../milestones.js', import.meta.url), 'utf8');
  assert.ok(source.includes('activeGenericGroups=genericGroups.filter(group=>group.expiresAt>now)'));
  assert.ok(source.includes('通用兑换码组 ${index+1}'));
  assert.ok(source.includes('兑换截止：${fmt.format(new Date(group.expiresAt))}'));
});

test('今日兑换码提醒按组分别返回截止时间', () => {
  const result=collect({games:[base],events:[]},['aa'],{now:'2026-12-01T12:00:00+08:00',timeZone:'Asia/Shanghai'});
  assert.equal(JSON.stringify(result.codes.map(item=>[item.codes,item.at])),JSON.stringify([
    [['A','B'],'2026-12-02T00:00:00+08:00'],
    [['C'],'2026-12-08T00:00:00+08:00']
  ]));
});
