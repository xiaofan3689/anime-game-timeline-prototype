import test from 'node:test';
import assert from 'node:assert/strict';
import {applyDecisions} from '../functions/api/admin/upstream-review.js';

const pending = {
  id:'batch', deadlineAt:'2026-12-01T20:00:00Z', decisions:{},
  changes:[{id:'games:a:bannerUrl',section:'games'},{id:'events:e',section:'events'}]
};
test('admin can save individual choices while rejecting non-event hides, wrong batches and late submissions', () => {
  const state={pending};
  const now=Date.parse('2026-12-01T19:59:59Z');
  const input={id:'batch',decisions:[{id:'events:e',decision:'hide'}]};
  const reviewed=applyDecisions(state,input,now);
  assert.deepEqual(reviewed.pending.decisions,{'events:e':'hide'});
  assert.deepEqual(state.pending.decisions,{});
  assert.throws(()=>applyDecisions(state,{...input,id:'old'},now));
  assert.throws(()=>applyDecisions(state,input,now+1000));
  assert.throws(()=>applyDecisions(state,{...input,decisions:[{id:'games:a:bannerUrl',decision:'hide'}]},now));
});
