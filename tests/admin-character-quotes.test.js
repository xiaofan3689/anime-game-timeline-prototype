import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {updateCatalog} from '../functions/api/admin/character-quotes.js';

test('administrator can add, edit and delete a sourced quote without mutating the original',async()=>{
  const data=JSON.parse(await readFile(new URL('../data/character-quotes.json',import.meta.url)));
  const games=[{id:'ys'}], day='2026-12-01';
  const row={...data.characters.find(c=>c.gameId==='ys'),id:'test-character'};
  const save=(catalog,input)=>updateCatalog(catalog,{action:'save',row,...input},games,day);
  const added=save(data,{});
  assert.equal(added.characters.length,data.characters.length+1);
  assert.throws(()=>save(added,{}));
  assert.throws(()=>save(data,{row:{...row,sourceUrl:'http://example.com'}}));
  assert.throws(()=>save(data,{row:{...row,gameId:'unknown'}}));
  const edited=save(added,{original:row,row:{...row,sourceName:'更新的来源'}});
  assert.equal(edited.characters.at(-1).sourceName,'更新的来源');
  const removed=updateCatalog(edited,{action:'delete',original:row},games,day);
  assert.deepEqual(removed.characters,data.characters);
});
