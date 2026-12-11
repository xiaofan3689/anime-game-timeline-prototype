import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {validate} from '../lib/collaborator-data.js';
const todayModule={exports:{}};
vm.runInNewContext(readFileSync(new URL('../lib/today-dynamics.js',import.meta.url),'utf8'),{module:todayModule,Intl,Date,console});
const {collect}=todayModule.exports;

const base = {id:'aa',name:'甲',iconUrl:'',previewCodeGroups:[
  {codes:['A','B'],expiresAt:'2026-12-02T00:00:00+08:00'},
  {codes:['C'],expiresAt:'2026-12-08T00:00:00+08:00'}
]};

test('游戏支持多个兑换码组并保留每组截止时间', () => {
  const game=validate({games:[base],events:[]}).games[0];
  assert.deepEqual(game.previewCodeGroups,base.previewCodeGroups);
});

test('旧版兑换码字段自动兼容为单个兑换码组', () => {
  const game=validate({games:[{id:'aa',name:'甲',iconUrl:'',previewCodes:['OLD'],codesExpireAt:'2026-12-02T00:00:00+08:00'}],events:[]}).games[0];
  assert.deepEqual(game.previewCodeGroups,[{codes:['OLD'],expiresAt:'2026-12-02T00:00:00+08:00'}]);
});

test('今日兑换码提醒按组分别返回截止时间', () => {
  const result=collect({games:[base],events:[]},['aa'],{now:'2026-12-01T12:00:00+08:00',timeZone:'Asia/Shanghai'});
  assert.equal(JSON.stringify(result.codes.map(item=>[item.codes,item.at])),JSON.stringify([
    [['A','B'],'2026-12-02T00:00:00+08:00'],
    [['C'],'2026-12-08T00:00:00+08:00']
  ]));
});
