import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/data/_middleware.js';

test('the live Cloudflare route serves temporary changes and falls back on a mismatched deployment', async () => {
  const url = 'https://example.com/data/events.json';
  const feed = {
    generatedAt:'2026-12-01T00:00:00Z', games:[{id:'a',version:'1'}],
    events:[{id:'old',gameId:'a'}], sources:[]
  };
  const runtime = {
    baseGeneratedAt:feed.generatedAt, at:'2026-12-01T08:00:00Z',
    changes:{games:{a:{id:'a',version:'2'}},events:{old:null,new:{id:'new',gameId:'a'}}}
  };
  const request = state => onRequest({
    request:new Request(url),
    next:async()=>Response.json(feed),
    env:{ASSETS:{fetch:async input=>{
      assert.equal(new URL(input.url).pathname,'/data/SRA.json');
      return Response.json({runtime:state});
    }}}
  });
  const response = await request(runtime);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  const effective = await response.json();
  assert.equal(effective.games[0].version,'2');
  assert.deepEqual(effective.events,[{id:'new',gameId:'a'}]);
  assert.equal(feed.games[0].version,'1');
  assert.deepEqual(await (await request({...runtime,baseGeneratedAt:'other'})).json(),feed);
});
