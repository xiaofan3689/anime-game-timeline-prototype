import { admin, audit, body, endpoint, fail, json } from '../../../lib/collaborator-auth.js';
import { file, mainRepo } from '../../../lib/collaborator-github.js';
import { createDataPR } from '../../../lib/github-data-pr.js';

const path = 'data/character-quotes.json';
const limits = {id:80, gameId:40, name:80, quote:280, quoteType:80, sourceName:200, sourceUrl:1500};

export function updateCatalog(data, input, games, today) {
  const rows = [...data.characters];
  const index = rows.findIndex(row => row.gameId === input.original?.gameId && row.id === input.original?.id);
  if (input.original && index < 0) throw fail('原条目已变化，请重新加载', 409);
  if (input.action === 'delete' && index >= 0) rows.splice(index, 1);
  else if (input.action === 'save') {
    const row = {};
    for (const [field, max] of Object.entries(limits)) {
      const value = input.row?.[field];
      if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw fail('字段缺失或超长：' + field);
      row[field] = value.trim();
    }
    if (!games.some(game => game.id === row.gameId) || !/^[a-zA-Z0-9_-]+$/.test(row.id)) throw fail('游戏或角色 ID 无效');
    if (input.original && (row.id !== input.original.id || row.gameId !== input.original.gameId)) throw fail('编辑时需保留游戏和角色 ID');
    if (!URL.canParse(row.sourceUrl) || new URL(row.sourceUrl).protocol !== 'https:') throw fail('请填写有效的 HTTPS 来源');
    if (rows.some((other, i) => i !== index && other.id === row.id && other.gameId === row.gameId)) throw fail('这个游戏中已有该角色 ID');
    for (const field of ['rank','imageUrl','artSource']) {
      row[field] = input.row[field] ?? rows[index]?.[field] ?? (field === 'rank' ? 'C' : '');
    }
    if (!['S','A','B','C'].includes(row.rank)) throw fail('收藏等级无效');
    const https = value => typeof value === 'string' && value.length <= 1500 && URL.canParse(value) && new URL(value).protocol === 'https:';
    if (row.imageUrl && !/^\/assets\/character-calls\/[\w-]+\.webp$/.test(row.imageUrl) && !https(row.imageUrl)) throw fail('立绘地址无效');
    if ((row.artSource || row.imageUrl) && !https(row.artSource)) throw fail('请填写 HTTPS 立绘出处');
    row.verifiedAt = today;
    if (index < 0) rows.push(row);
    else rows[index] = row;
  } else throw fail('操作或条目无效');
  return {...data, updatedAt: today, characters: rows};
}

export const onRequest = endpoint(async ({request, env}) => {
  const actor = await admin(request, env);
  if (!['GET','PUT'].includes(request.method)) return json({error:'方法不支持'},405);
  const read = name => file(env.GH_TOKEN, mainRepo(env), env.GH_BRANCH || 'main', name);
  const current = await read(path);
  if (request.method === 'GET') return json(current);
  const input = await body(request);
  if (input.sha !== current.sha) throw fail('台词库已变化，请重新加载后再编辑',409);
  const catalog = await read('data/events.json');
  const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const data = updateCatalog(current.data,input,catalog.data.games,today);
  const result = await createDataPR(env,{path,data,expectedFileSha:current.sha,title:'Update character call catalog',branchPrefix:'admin-data'});
  await audit(env,actor,null,'character-quotes',result.prUrl || 'unchanged');
  return json({ok:true,unchanged:!!result.unchanged});
});
