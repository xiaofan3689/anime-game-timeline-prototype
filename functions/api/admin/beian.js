import {admin, audit, body, endpoint, fail, json} from '../../../lib/collaborator-auth.js';
import {file, mainRepo} from '../../../lib/collaborator-github.js';
import {createDataPR} from '../../../lib/github-data-pr.js';
import {normalizeBeian} from '../../../lib/beian.js';

const path = 'data/beian.json';

export const onRequest = endpoint(async ({request, env}) => {
  const actor = await admin(request, env);
  if (!['GET', 'PUT'].includes(request.method)) return json({error: '方法不支持'}, 405);
  const current = await file(env.GH_TOKEN, mainRepo(env), env.GH_BRANCH || 'main', path);
  if (request.method === 'GET') return json(current);

  const input = await body(request);
  if (input?.sha !== current.sha) throw fail('已有其他修改，请重新载入设置后再保存。', 409);
  let data;
  try { data = normalizeBeian(input); }
  catch (error) { throw fail(error.message); }
  const result = await createDataPR(env, {
    path, data, expectedFileSha: current.sha,
    title: 'Update site filing links', branchPrefix: 'admin-data'
  });
  await audit(env, actor, null, 'beian', result.prUrl || 'unchanged');
  return json({ok: true, unchanged: !!result.unchanged});
});
