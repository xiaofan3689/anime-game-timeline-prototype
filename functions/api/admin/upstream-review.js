import {admin, audit, body, endpoint, fail, json} from '../../../lib/collaborator-auth.js';
import {file, mainRepo} from '../../../lib/collaborator-github.js';
import {createDataPR} from '../../../lib/github-data-pr.js';

const path = 'data/SRA.json';
const FETCH_INTERVAL = 8 * 60 * 60 * 1000;
// 04:30 China Standard Time is 20:30 UTC on the preceding day.
const SCHEDULE_OFFSET = (20 * 60 + 30) * 60 * 1000;

function nextScheduledRun(now) {
  return Math.floor((now - SCHEDULE_OFFSET) / FETCH_INTERVAL) * FETCH_INTERVAL + FETCH_INTERVAL + SCHEDULE_OFFSET;
}

export function reviewNotice(state, now = Date.now()) {
  const pending = state.pending;
  if (pending) {
    const deadlineAt = Date.parse(pending.deadlineAt);
    if (now < deadlineAt) {
      return {
        status:'pending',
        batchId:pending.id,
        changeCount:pending.changes.length,
        startedAt:Date.parse(pending.startedAt),
        deadlineAt
      };
    }
    return {
      status:'expired',
      batchId:pending.id,
      changeCount:pending.changes.length,
      deadlineAt,
      nextReviewAt:nextScheduledRun(now)
    };
  }
  if (!state.lastReview?.timedOut) return null;
  const lastFetchAt = Date.parse(state.lastFetchAt);
  const dueAt = Number.isFinite(lastFetchAt) ? lastFetchAt + FETCH_INTERVAL : now;
  return {
    status:'expired',
    batchId:state.lastReview.id,
    deadlineAt:Date.parse(state.lastReview.resolvedAt),
    nextReviewAt:nextScheduledRun(Math.max(now, dueAt - 1))
  };
}

export function applyDecisions(state, input, now) {
  const pending = state.pending;
  if (!pending || pending.id !== input.id) throw fail('审批批次已变化，请重新加载', 409);
  if (now >= Date.parse(pending.deadlineAt)) throw fail('该批次已到期，等待自动处理', 409);
  if (!Array.isArray(input.decisions) || !input.decisions.length || input.decisions.length > pending.changes.length) throw fail('请选择至少一项差异');
  const changes = new Map(pending.changes.map(item => [item.id, item]));
  const decisions = {...pending.decisions};
  const seen = new Set();
  for (const item of input.decisions) {
    const change = changes.get(item?.id);
    const sourceName = typeof item?.decision === 'string' && item.decision.startsWith('source:')
      ? item.decision.slice('source:'.length) : null;
    const validSource = !!change && !!sourceName
      && change.section === 'events'
      && change.sourceChoices?.some(choice => choice.sourceName === sourceName);
    if (!change || seen.has(item.id) || !(
      item.decision === 'sync' || item.decision === 'skip'
      || (item.decision === 'hide' && change.section === 'events') || validSource
    )) throw fail('差异或选项无效');
    if (Object.hasOwn(pending.applied || {}, item.id)) throw fail('该项决定已生效，请重新加载', 409);
    seen.add(item.id);
    decisions[item.id] = item.decision;
  }
  const newGames = new Map(pending.changes.filter(item =>
    item.section === 'games' && !item.field && item.before === null
  ).map(item => [item.key, item.id]));
  for (const change of pending.changes) {
    if (change.section !== 'events' || !(
      decisions[change.id] === 'sync' || decisions[change.id]?.startsWith('source:')
    )) continue;
    const game = newGames.get(change.after?.gameId);
    if (game && decisions[game] !== 'sync') throw fail('请先同步该活动所属的新游戏，或与该活动一起提交');
  }
  return {...state, pending: {...pending, decisions}};
}

export const onRequest = endpoint(async ({request, env}) => {
  const actor = await admin(request, env);
  if (!['GET','PUT'].includes(request.method)) return json({error:'方法不支持'},405);
  const current = await file(env.GH_TOKEN, mainRepo(env), env.GH_BRANCH || 'main', path);
  const state = current.data;
  if (request.method === 'GET') return json({
    sha:current.sha,
    pending:state.pending,
    lastReview:state.lastReview,
    reviewNotice:reviewNotice(state)
  });
  const input = await body(request);
  if (input.sha !== current.sha) throw fail('审批已更新，请重新加载后提交',409);
  const data = applyDecisions(state,input,Date.now());
  const result = await createDataPR(env,{path,data,expectedFileSha:current.sha,title:'Review upstream game data',branchPrefix:'admin-data'});
  await audit(env,actor,null,'upstream-review',input.id+' '+(result.prUrl || 'unchanged'));
  return json({ok:true, unchanged:!!result.unchanged});
});
