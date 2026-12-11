import test from 'node:test';
import assert from 'node:assert/strict';
import {applyDecisions,reviewNotice} from '../functions/api/admin/upstream-review.js';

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

test('admin may select only a source listed for a conflicting new activity', () => {
  const conflict = {
    id:'events:new', section:'events', sourceChoices:[
      {sourceName:'SRA 社区整理',event:{id:'events:new',sourceName:'SRA 社区整理'}},
      {sourceName:'game-schedule',event:{id:'events:new',sourceName:'game-schedule'}}
    ]
  };
  const state={pending:{...pending,changes:[conflict]}};
  const result=applyDecisions(state,{id:'batch',decisions:[{id:conflict.id,decision:'source:game-schedule'}]},Date.parse('2026-12-01T19:00:00Z'));
  assert.equal(result.pending.decisions[conflict.id],'source:game-schedule');
  assert.throws(()=>applyDecisions(state,{id:'batch',decisions:[{id:conflict.id,decision:'source:unknown'}]},Date.parse('2026-12-01T19:00:00Z')));
});

test('upstream review notice reports active deadline and overdue next review time', () => {
  const active=reviewNotice({pending:{...pending,startedAt:'2026-12-01T12:00:00Z'}},Date.parse('2026-12-01T19:00:00Z'));
  assert.equal(active.status,'pending');
  assert.equal(active.changeCount,2);
  assert.equal(active.deadlineAt,Date.parse(pending.deadlineAt));

  const expired=reviewNotice({pending:{...pending,startedAt:'2026-12-01T12:00:00Z'}},Date.parse('2026-12-01T20:01:00Z'));
  assert.equal(expired.status,'expired');
  assert.equal(expired.nextReviewAt,Date.parse('2026-12-01T20:30:00Z'));
});

test('timed out review keeps an in-site estimate until the next batch exists', () => {
  const state={
    pending:null,
    lastFetchAt:'2026-12-01T16:00:00Z',
    lastReview:{id:'old',timedOut:true,resolvedAt:'2026-12-01T20:00:00Z'}
  };
  assert.equal(reviewNotice(state,Date.parse('2026-12-01T21:00:00Z')).nextReviewAt,Date.parse('2026-12-02T04:30:00Z'));
  assert.equal(reviewNotice({...state,lastReview:{...state.lastReview,timedOut:false}},Date.now()),null);
});
