const byId = id => document.getElementById(id);
const form = byId('quote-form'), entry = byId('entry'), controls = byId('controls');
const fields = ['gameId','id','name','quote','quoteType','sourceUrl','sourceName','rank','imageUrl','artSource'];
const api = '/api/admin/character-quotes';
let sha, rows = [], games = [], dirty = false, selected = '';
const notice = message => { byId('status').textContent = message; };
const discard = () => !dirty || confirm('放弃尚未发布的修改？');
function edit() {
  selected = entry.value;
  const row = selected === '' ? null : rows[Number(selected)];
  form.reset();
  if (row) for (const field of fields) form.elements[field].value = row[field] ?? (field === 'rank' ? 'C' : '');
  form.elements.gameId.disabled = !!row;
  form.elements.id.readOnly = !!row;
  byId('remove').disabled = !row;
  dirty = false;
}
async function request(url, options) {
  const response = await fetch(url,{cache:'no-store',...options});
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '读取失败 ' + response.status);
  return result;
}
async function load(message) {
  controls.disabled = true;
  byId('reload').disabled = true;
  try {
    const [catalog, feed] = await Promise.all([request(api),request('/data/events.json')]);
    sha = catalog.sha; rows = catalog.data.characters; games = feed.games;
    const names = new Map(games.map(g => [g.id,g.name]));
    form.elements.gameId.replaceChildren(...games.map(g => new Option(g.name,g.id)));
    entry.replaceChildren(new Option('新增角色台词',''),...rows.map((r,i) => new Option((names.get(r.gameId)||r.gameId)+' · '+r.name,String(i))));
    edit(); controls.disabled = false;
    notice(message || ('已载入 '+rows.length+' 条台词'));
  } catch(error) { notice((message ? message+'；' : '')+'加载失败：'+error.message); }
  finally { byId('reload').disabled = false; }
}
async function publish(action) {
  const original = selected === '' ? null : rows[Number(selected)];
  if (action === 'delete' && !confirm('从角色来电中删除「'+original.name+'」？')) return;
  const row = Object.fromEntries(fields.map(field => [field,form.elements[field].value]));
  controls.disabled = true; byId('reload').disabled = true; notice('正在提交…');
  try {
    const result = await request(api,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({sha,action,original:original && {gameId:original.gameId,id:original.id},row})});
    dirty = false;
    await load(result.unchanged ? '资料没有变化' : '修改已合并，首页将在部署后更新');
  } catch(error) { notice('提交失败：'+error.message); controls.disabled=false; byId('reload').disabled=false; }
}
form.oninput = () => { dirty=true; };
form.onsubmit = event => { event.preventDefault(); publish('save'); };
entry.onchange = () => { if (discard()) edit(); else entry.value=selected; };
byId('remove').onclick = () => publish('delete');
byId('reload').onclick = () => { if (discard()) load(); };
load();
