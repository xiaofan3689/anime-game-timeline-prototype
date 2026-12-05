import {admin, audit, body, endpoint, fail, json} from '../../../lib/collaborator-auth.js';
import {file, mainRepo} from '../../../lib/collaborator-github.js';
import {createDataPR} from '../../../lib/github-data-pr.js';

const path = 'data/game-picker-order.json';

export const onRequest = endpoint(async ({request, env}) => {
  const actor = await admin(request, env);
  const branch = env.GH_BRANCH || 'main';
  const repo = mainRepo(env);
  if (request.method === 'GET') {
    return json(await file(env.GH_TOKEN, repo, branch, path));
  }
  if (request.method !== 'PUT') return json({error:'方法不支持'},405);

  const input = await body(request);
  if (!/^[a-f0-9]{40}$/.test(input?.sha || '')) throw fail('请重新加载游戏顺序',409);
  const order = input.order;
  if (!Array.isArray(order) || order.length > 500 || new Set(order).size !== order.length ||
      order.some(id => typeof id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(id))) {
    throw fail('游戏顺序无效，请重新加载游戏');
  }
  const result = await createDataPR(env, {
    path, data:{order}, expectedFileSha:input.sha, title:'Update game picker order', branchPrefix:'admin-data'
  });
  await audit(env,actor,null,'game-picker-order',result.prUrl || 'unchanged');
  return json({sha:result.unchanged ? result.sha : result.fileSha,
    unchanged:!!result.unchanged});
});
