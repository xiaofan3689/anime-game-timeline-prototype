(()=>{
const $=id=>document.getElementById(id);let state=null,revision=null,current='',catalog=[],history=[],dirty=false,busy=false,stale=false,oldNotice='';
const fields=[['游戏名称','name'],['图标 URL','iconUrl'],['跟随 SRA 同步版本号、版本名和 Banner','syncWithSra','checkbox'],['版本号','version'],['版本名称','versionName'],['版本 Banner','bannerUrl'],['版本回顾长图','previewRecapUrl'],['前瞻 Banner','previewBannerUrl'],['Bilibili 直播间 URL','previewUrl'],['前瞻时间','previewAt','datetime-local'],['兑换码（旧版单组兼容）','previewCodes','textarea'],['兑换码截止时间（旧版兼容）','codesExpireAt','datetime-local'],['官网 URL','officialUrl'],['上版本更新时间','previousVersionAt','datetime-local'],['预下载时间','preDownloadAt','datetime-local'],['版本公告时间','versionNoticeAt','datetime-local'],['下版本时间','nextVersionAt','datetime-local'],['下版本为推算时间','nextVersionEstimated','checkbox']];
const local=v=>v&&Number.isFinite(Date.parse(v))?new Date(Date.parse(v)+8*3600000).toISOString().slice(0,16):'';
const message=s=>{$('status').textContent=s};
async function api(path,method='GET',data){const r=await fetch('/api/'+path,{method,cache:'no-store',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});let b;try{b=await r.json()}catch{throw Error('接口未返回 JSON，请检查 Access 登录和部署路径')}if(!r.ok)throw Error(b.error||'请求失败');return b}
function field(label,name,type='text',value=''){const l=document.createElement('label'),i=document.createElement(type==='textarea'?'textarea':'input');l.append(document.createTextNode(label));i.name=name;if(type==='textarea')i.rows=4;else i.type=type;if(type==='checkbox')i.checked=!!value;else i.value=type==='datetime-local'?local(value):Array.isArray(value)?value.join('\n'):value||'';i.addEventListener('input',()=>{dirty=true});l.append(i);return l}
function values(root,obj){for(const i of root.querySelectorAll('input,textarea')){if(!i.name)continue;obj[i.name]=i.type==='checkbox'?i.checked:i.type==='datetime-local'?(i.value?i.value+':00+08:00':null):i.name==='previewCodes'?i.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):i.value}const groups=[...root.querySelectorAll('[data-code-groups] .code-group')].map(box=>({codes:box.querySelector('[data-code-field="codes"]').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),expiresAt:box.querySelector('[data-code-field="expiresAt"]').value?box.querySelector('[data-code-field="expiresAt"]').value+':00+08:00':null})).filter(group=>group.codes.length);if(groups.length)obj.codeGroups=groups}
function renderCodeGroups(game){const root=document.createElement('fieldset');root.className='code-groups';root.dataset.codeGroups='1';const legend=document.createElement('legend');legend.textContent='通用兑换码组';const add=document.createElement('button');add.type='button';add.textContent='添加兑换码组';add.onclick=()=>addCodeGroup(root);root.append(legend,add);const groups=Array.isArray(game?.codeGroups)?game.codeGroups:[];groups.forEach(group=>addCodeGroup(root,group));$('game-fields').append(root)}
function addCodeGroup(root,group={codes:[],expiresAt:null}){if(root.querySelectorAll('.code-group').length>=20)return;const box=document.createElement('fieldset');box.className='code-group';const legend=document.createElement('legend');legend.textContent='兑换码组 '+(root.querySelectorAll('.code-group').length+1);const codes=document.createElement('textarea');codes.dataset.codeField='codes';codes.rows=3;codes.placeholder='每行一个兑换码';codes.value=(group.codes||[]).join('\n');const expires=document.createElement('input');expires.type='datetime-local';expires.dataset.codeField='expiresAt';expires.value=local(group.expiresAt);const remove=document.createElement('button');remove.type='button';remove.textContent='删除本组';remove.onclick=()=>box.remove();box.append(legend,codes,expires,remove);root.append(box)}
function collect(){if(!state)return;const g=state.games.find(g=>g.id===current);if(g){const oldNext=g.nextVersionAt;values($('game-fields'),g);if(!$('version-info-only').checked&&local(oldNotice)!==local(g.versionNoticeAt)){g.updateReferenceAt=oldNext||null;g.previousVersionAt=oldNotice||null}oldNotice=g.versionNoticeAt||''}for(const box of $('event-list').querySelectorAll('[data-event-id]')){const e=state.events.find(e=>e.id===box.dataset.eventId);if(e)values(box,e)}}
function renderGame(){const g=state.games.find(x=>x.id===current);$('game-fields').replaceChildren();if(!g)return;oldNotice=g.versionNoticeAt||'';$('version-info-only').checked=false;for(const [label,name,type] of fields)$('game-fields').append(field(label,name,type,g[name]));renderCodeGroups(g);renderEvents();renderSources()}
function renderEvents(){const root=$('event-list');root.replaceChildren();const archived=document.createElement('details'),summary=document.createElement('summary');summary.textContent='已结束存档';archived.append(summary);let ended=0;
for(const e of state.events.filter(e=>e.gameId===current&&!e.disabled)){const box=document.createElement('article');box.className='collab-event';box.dataset.eventId=e.id;for(const [label,name,type] of [['隐藏活动（首页和邮件均排除）','hidden','checkbox'],['循环活动（仅日签达标可完成）','recurring','checkbox'],['日签活动','dailyCheckin','checkbox'],['所需签到次数','checkinTarget','number'],['活动网址','activityUrl'],['活动名称','title'],['分类','category'],['精华活动','featured','checkbox'],['开始时间','startAt','datetime-local'],['结束时间','endAt','datetime-local'],['Banner URL','imageUrl'],['官方公告 URL','sourceUrl']])box.append(field(label,name,type,e[name]));const remove=document.createElement('button');remove.type='button';remove.textContent='删除此人工活动 / 覆盖';remove.onclick=()=>{collect();e.disabled=true;dirty=true;renderEvents();renderSources()};box.append(remove);if(Date.parse(e.endAt)<=Date.now()){archived.append(box);ended++}else root.append(box)}if(ended)root.append(archived)}
function renderSources(){const root=$('source-events');root.replaceChildren();for(const e of catalog.filter(e=>e.gameId===current)){const b=document.createElement('button');b.type='button';b.textContent=e.title+' · '+local(e.endAt);b.disabled=state.events.some(x=>x.id===e.id&&!x.disabled);b.onclick=()=>{collect();state.events=state.events.filter(x=>x.id!==e.id);state.events.push(Object.fromEntries(['id','gameId','title','category','featured','hidden','recurring','dailyCheckin','checkinTarget','activityUrl','startAt','endAt','imageUrl','sourceUrl'].filter(k=>e[k]!==undefined).map(k=>[k,e[k]])));dirty=true;renderEvents();renderSources()};root.append(b)}}
function drawHistory(){const root=$('history');root.replaceChildren();const groups=[['pending','待审核'],['preparing','创建中'],['merging','合并中'],['failed','创建失败'],['returned','已退回'],['rejected','已拒绝'],['merged','已通过']];for(const [status,title] of groups){const rows=history.filter(x=>x.status===status);if(!rows.length)continue;const details=document.createElement('details');details.open=status==='pending';const summary=document.createElement('summary');summary.textContent=title+'（'+rows.length+'）';details.append(summary);for(const p of rows){const row=document.createElement('article');row.className='feedback-record';row.append(Object.assign(document.createElement('p'),{textContent:p.id+' · '+(p.note||'')}));if(p.pr_url){const a=document.createElement('a');a.href=p.pr_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='查看 GitHub PR';row.append(a)}if(status==='pending'){const withdraw=document.createElement('button');withdraw.textContent='撤回并修改';withdraw.onclick=()=>run(async()=>{if(!confirm('撤回将关闭当前PR并载入草稿，是否继续？'))return;await api('collaborator/data','POST',{action:'withdraw',id:p.id});await load();message('已撤回，请修改后保存、预览并重新提交；沿用原编号')});row.append(withdraw)}if(status==='returned'){const b=document.createElement('button');b.textContent='重新修改';b.onclick=()=>run(async()=>{await api('collaborator/data','POST',{action:'restore',id:p.id});await load();message('已载入退回前数据，请修改后重新保存并提交')});row.append(b)}if(['returned','rejected'].includes(status)){const b=document.createElement('button');b.textContent='删除提案记录';b.onclick=()=>run(async()=>{await api('collaborator/data','POST',{action:'delete',id:p.id});await load()});row.append(b)}details.append(row)}root.append(details)}}
async function load(){
 const select=$('game-select');
 const addEvent=$('add-event');
 select.disabled=addEvent.disabled=true;
 let b;
 try{
  b=await api('collaborator/data');
 }catch(error){
  state=null;
  $('save').disabled=$('submit').disabled=$('estimate').disabled=true;
  select.replaceChildren(new Option('游戏列表加载失败，请重新加载',''));
  for(const id of ['game-fields','event-list','source-events'])$(id).replaceChildren();
  throw error;
 }
 state=b.data;
 revision=b.revision;
 catalog=b.sourceEvents;
 history=b.items;
 dirty=false;
 stale=!!b.stale;
 $('identity').textContent=b.email+' · 分配游戏：'+b.games.join('、');
 select.replaceChildren(...state.games.map(game=>new Option(game.name,game.id)));
 if(!state.games.length)select.add(new Option('尚未分配可维护的游戏',''));
 if(state.games.some(game=>game.id===current))select.value=current;
 current=select.value;
 select.disabled=addEvent.disabled=$('estimate').disabled=!current;
 renderGame();
 drawHistory();
 $('save').disabled=$('submit').disabled=!current||stale;
 if(!current)message('请联系管理员分配要维护的游戏。');
 else if(stale)message('当前草稿基于旧版本，主仓库已有更新。请点击“放弃草稿并加载最新数据”更新数据。');
 await connection();
}
async function connection(){ $('fork-form').hidden=true;$('app-install').hidden=true;$('github-form').elements.forkRepo.required=false;$('github-form').elements.forkRepo.closest('label').hidden=true;const b=await api('collaborator/github');$('oauth-start').disabled=false;$('oauth-start').textContent=b.appConfigured?'使用 GitHub App 授权':'配置未完成，点击查看原因';$('app-connect').closest('.collab-card').hidden=!b.useGithub;$('submit-mode').value=b.useGithub?'personal':'robot';$('submit-mode').disabled=true;$('app-install').hidden=true;if(b.installUrl)$('app-install').href=b.installUrl;$('connection').textContent=b.connection?'已授权：'+b.connection.login+' · '+(b.connection.fork_repo||'尚未验证 Fork'):'尚未绑定 GitHub'}
async function save(){collect();const b=await api('collaborator/data','PUT',{data:state,revision});revision=b.revision;dirty=false;message('草稿已保存，请预览验证后提交');if(confirm('是否进入草稿主页预览？'))await window.launchContentPreview({})}
async function run(fn){if(busy)return;busy=true;$('save').disabled=true;$('submit').disabled=true;try{await fn()}catch(e){message(e.message)}finally{busy=false;$('save').disabled=!state||!current||stale;$('submit').disabled=!state||!current||stale}}
$('game-select').onchange=()=>{collect();current=$('game-select').value;renderGame()};
$('add-event').onclick=()=>{if(!state||!current)return;collect();state.events.push({id:crypto.randomUUID(),gameId:current,title:'',category:'活动',startAt:'',endAt:'',imageUrl:'',sourceUrl:'',featured:false});dirty=true;renderEvents()};
$('save').onclick=()=>run(save);$('submit').onclick=()=>run(async()=>{if(dirty)await save();message($('submit-mode').value==='robot'?'正在创建管理员代提交 PR…':'正在创建本人署名 Commit 与 App PR…');const b=await api('collaborator/submit','POST',{revision,mode:$('submit-mode').value});await load();message('提案已提交：'+b.id+'。PR已创建，等待管理员审批。')});
$('reload').onclick=()=>run(async()=>{if(!confirm('放弃当前草稿，重新读取主仓库最新数据？已提交提案不会删除。'))return;await api('collaborator/data','DELETE');await load();if(current&&!stale)message('已加载最新数据')});
$('history-refresh').onclick=()=>run(async()=>{const b=await api('collaborator/data');history=b.items;drawHistory();message('处理结果已更新')});
$('estimate').onclick = () => {
  const root = $('game-fields');
  const notice = root.querySelector('[name=versionNoticeAt]').value;
  if (!notice) {
    message('请先填写版本公告时间');
    return;
  }
  const time = Date.parse(notice + ':00+08:00');
  root.querySelector('[name=nextVersionAt]').value = local(new Date(time + 42 * 86400000).toISOString());
  root.querySelector('[name=nextVersionEstimated]').checked = true;
  root.querySelector('[name=previewAt]').value = '';
  root.querySelector('[name=codesExpireAt]').value = '';
  root.querySelector('[name=preDownloadAt]').value = '';
  root.querySelector('[name=previewRecapUrl]').value = '';
  dirty = true;
};
$('github-form').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;run(async()=>{try{const b=await api('collaborator/github','POST',{forkRepo:form.elements.forkRepo.value.trim(),token:form.elements.token.value.trim()});message('GitHub 本人身份已验证：'+b.login);await connection()}finally{form.elements.token.value=''}})};
$('disconnect').onclick=()=>run(async()=>{await api('collaborator/github','DELETE');await connection();message('本站已删除保存的令牌；如需彻底撤销，请同时在 GitHub 删除该 PAT')});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});initialize().catch(e=>message(e.message));
async function initialize(){for(const card of document.querySelectorAll('.collab-card'))card.hidden=true;const a=await api('collaborator/activation');$('identity').textContent=a.email;if(!a.active){$('activation-panel').hidden=!a.pending;$('activation-copy').textContent=a.pending?'管理员已批准你维护：'+a.games.join('、')+'。确认后开通。':'';message(a.pending?'请确认激活后开始维护。':'当前邮箱尚未获批、邀请已到期或账号已停用，请联系管理员。');return}for(const card of document.querySelectorAll('.collab-card'))card.hidden=false;$('activation-panel').hidden=true;await load();const result=new URL(location.href).searchParams.get('github');if(result==='authorized')message('GitHub 授权成功，已验证本人身份，无需 Fork。');if(result==='failed')message('GitHub 授权未完成，请重试；如反复失败，核对回调地址、Access 应用和 Client Secret。');if(result)window.history.replaceState(null,'','/collaborator/')}
$('activate').onclick=()=>run(async()=>{await api('collaborator/activation','POST',{});await initialize();message('维护权限已激活')});
$('oauth-start').onclick=()=>run(async()=>{const b=await api('collaborator/oauth/start','POST',{});location.assign(b.url)});
$('fork-form').onsubmit=e=>{e.preventDefault();const f=e.currentTarget;run(async()=>{const b=await api('collaborator/github','POST',{forkRepo:f.elements.forkRepo.value.trim()});await connection();message('本人 Fork 验证通过：'+b.forkRepo)})};})();





;(()=>{if(document.querySelector('script[data-repository-images]'))return;const css=document.createElement('link');css.rel='stylesheet';css.href='/repository-images.css?v=84';document.head.append(css);const script=document.createElement('script');script.src='/repository-images.js?v=games-1';script.dataset.repositoryImages='1';document.body.append(script)})();


;(()=>{if(document.querySelector('script[data-backend-updates]'))return;const script=document.createElement('script');script.src='/backend-updates.js?v=103';script.dataset.backendUpdates='1';document.body.append(script)})();


;(()=>{const s=document.createElement('script');s.src='/content-preview.js?v=101';document.body.append(s)})();
