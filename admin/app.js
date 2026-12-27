const $=id=>document.getElementById(id);
const state={sha:null,data:null,kind:null,index:-1,dirty:false};
function notice(message){if(message.includes("Resource not accessible"))message="GitHub 令牌权限不足：请为正确仓库启用 Contents（内容）读取和写入权限。";if(message.includes("Bad credentials"))message="GitHub 令牌无效或已过期，请更新 Cloudflare 生产环境的 GH_TOKEN 并重新部署。";$("state").textContent=message}
function markDirty(){state.dirty=true;$("publish").disabled=false;$("summary").textContent=`草稿：${state.data.games.length} 个自定义游戏、${state.data.events.length} 条人工活动。尚未提交。`}
function local(value){const t=Date.parse(value);return Number.isFinite(t)?new Date(t+8*3600000).toISOString().slice(0,16):""}
function renderCodeGroups(game){
 let root=$("code-groups");
 const previewLabel=$("game-form").elements.previewCodes?.closest("label");if(previewLabel)previewLabel.firstChild.textContent="前瞻兑换码（原窗口）";
 const expiryLabel=$("game-form").elements.codesExpireAt?.closest("label");if(expiryLabel)expiryLabel.firstChild.textContent="前瞻兑换码截止时间（原窗口）";
 if(!root){root=document.createElement("fieldset");root.id="code-groups";root.className="code-groups";const legend=document.createElement("legend");legend.textContent="通用兑换码组";const help=document.createElement("p");help.textContent="每组可填写多个兑换码，并设置独立截止时间。前瞻兑换码仍使用原窗口。";const add=document.createElement("button");add.type="button";add.dataset.addCodeGroup="";add.textContent="添加兑换码组";add.onclick=()=>addCodeGroup(root);root.append(legend,help,add);$("game-form").prepend(root)}
 root.replaceChildren(...[...root.children].filter(child=>child.tagName==="LEGEND"||child.tagName==="P"||child.hasAttribute("data-add-code-group")));
 const groups=Array.isArray(game?.codeGroups)?game.codeGroups:[];
 groups.forEach(group=>addCodeGroup(root,group));
}
function addCodeGroup(root,group={codes:[],expiresAt:null}){
 if(root.querySelectorAll(".code-group").length>=20)return;
 const box=document.createElement("fieldset");box.className="code-group";
 const legend=document.createElement("legend");legend.textContent="兑换码组 "+(root.querySelectorAll(".code-group").length+1);
 const codes=document.createElement("textarea");codes.dataset.codeField="codes";codes.rows=3;codes.placeholder="每行一个兑换码";codes.value=(group.codes||[]).join("\n");
 const expires=document.createElement("input");expires.type="datetime-local";expires.dataset.codeField="expiresAt";expires.value=local(group.expiresAt);
 const label=document.createElement("label");label.append("兑换码",codes);
 const expiryLabel=document.createElement("label");expiryLabel.append("本组截止时间",expires);
 const remove=document.createElement("button");remove.type="button";remove.className="danger";remove.textContent="删除本组";remove.onclick=()=>{box.remove();renderCodeGroupState(root)};
 box.append(legend,label,expiryLabel,remove);root.append(box);renderCodeGroupState(root);
}
function renderCodeGroupState(root){
 const add=root.querySelector("[data-add-code-group]");if(add)add.disabled=root.querySelectorAll(".code-group").length>=20;
 [...root.querySelectorAll(".code-group")].forEach((box,index)=>box.querySelector("legend").textContent="兑换码组 "+(index+1));
}
function activityEnded(e,now=Date.now()){const end=Date.parse(e.endAt);return Number.isFinite(end)&&end<=now}
function gameCatalog() {
 const games=new Map();
 for(const game of [...(window.catalog||[]), ...state.data.games])games.set(game.id,game);
 return games;
}
function fillGameSelect(select,games,preferredId,{historicalId,activeOnly=false}={}) {
 const options=[...games.values()].filter(game=>!activeOnly||!game.disabled);
 if(historicalId&&!games.has(historicalId))options.push({id:historicalId});
 select.replaceChildren();
 for(const {id,name} of options)select.add(new Option(name&&name!==id?`${name}（${id}）`:id,id));
 if(options.some(game=>game.id===preferredId))select.value=preferredId;
 else if(options.length)select.value=options[0].id;
 else select.add(new Option("暂无可选游戏",""));
}
function render(preferredGameId){if(!state.data)return;const games=$("game-list"),events=$("event-list"),select=$("event-form").elements.gameId;games.replaceChildren();events.replaceChildren();const originalId=state.kind==="event"?state.data.events[state.index]?.gameId:undefined;fillGameSelect(select,gameCatalog(),preferredGameId||select.value||originalId,{historicalId:originalId});state.data.games.forEach((g,i)=>{const b=document.createElement("button");b.className="entry"+(state.kind==="game"&&state.index===i?" active":"");b.textContent=g.name+(g.disabled?"（已停用，保存可恢复）":"");b.onclick=()=>edit("game",i);games.append(b)});const endedArchive=document.createElement("details");endedArchive.className="managed-event-archive";const endedSummary=document.createElement("summary");endedSummary.textContent="已结束存档（点击展开）";endedArchive.append(endedSummary);const endedList=document.createElement("div");endedArchive.append(endedList);state.data.events.forEach((e,i)=>{if(e.disabled)return;const b=document.createElement("button");b.className="entry"+(state.kind==="event"&&state.index===i?" active":"");b.textContent=e.title+(e.hidden?"（已隐藏）":"");const small=document.createElement("small");small.textContent=e.gameId+" · "+e.endAt;b.append(small);b.onclick=()=>edit("event",i);(activityEnded(e)?endedList:events).append(b)});if(endedList.childElementCount)events.append(endedArchive);if(!state.data.games.length)games.textContent="点击管理查看现有游戏，或新增游戏。";if(!state.data.events.length)events.textContent="暂无人工修改，点击管理查看已同步活动。"}
function edit(kind,index,selectedGameId){if(!state.data){notice("请先完成后台连接配置，再新增或编辑。");return;}state.kind=kind;state.index=index;$("game-form").hidden=kind!=="game";$("event-form").hidden=kind!=="event";const form=$(kind+"-form"),item=(index>=0?state.data[kind==="game"?"games":"events"][index]:{})||{};form.reset();render(kind==="event"?item.gameId||selectedGameId:undefined);for(const field of form.elements){if(!field.name)continue;if(kind==="event"&&field.name==="gameId")continue;if(field.type==="checkbox"){field.checked=item[field.name]===true;continue}if(field.name==="previewCodes"){field.value=(item.previewCodes||[]).join("\n");continue}field.value=["startAt","endAt","versionNoticeAt","nextVersionAt","previewAt","codesExpireAt","previousVersionAt","preDownloadAt"].includes(field.name)?local(item[field.name]):item[field.name]||""}if(kind==="game")renderCodeGroups(item);$("editor-title").textContent=(index<0?"新增":"编辑")+(kind==="game"?"游戏":"活动");$("editor-title").scrollIntoView({block:"start"})}
async function load(){
 try{
  const response=await fetch("/api/admin/manual",{cache:"no-store"});
  const body=await response.json();
  if(!response.ok)throw Error(body.error||`HTTP ${response.status}`);
  state.sha=body.sha;
  state.data=body.data;
  if(location.hash==='#withdrawn'){
   const raw=sessionStorage.getItem('admin-withdrawn-proposal');
   if(raw){
    state.data=JSON.parse(raw).data;
    state.dirty=true;
    sessionStorage.removeItem('admin-withdrawn-proposal');
    $("publish").disabled=false;
   }
  }
  await normalizeEventIds();
  let feedError=false;
  try{
   const catalogResponse=await fetch("/data/events.json",{cache:"no-store"});
   if(!catalogResponse.ok)throw Error(`HTTP ${catalogResponse.status}`);
   const feed=await catalogResponse.json();
   if(!Array.isArray(feed.games)||!feed.games.length||!Array.isArray(feed.events))throw Error("活动目录无效");
   window.catalog=feed.games;
   window.sourceEvents=feed.events;
  }catch{
   feedError=true;
  }
  render();
  notice(feedError?"同步游戏目录加载失败，当前仍可使用已载入的游戏。可在后台工具中重新连接。":"已登录 · 数据已加载");
  $("summary").textContent=`${state.data.games.length} 个自定义游戏、${state.data.events.length} 条人工活动`;
  if(location.hash==="#manage")manage();
 }catch(error){
  notice("无法加载："+error.message);
  if(!$("manager").hidden)$("managed-events").textContent="管理数据加载失败："+error.message;
 }
}
function saveForm(kind,event){event.preventDefault();const form=event.currentTarget,values=Object.fromEntries(new FormData(form));if(kind==="event"){values.hidden=form.elements.hidden.checked;values.recurring=form.elements.recurring.checked;values.dailyCheckin=form.elements.dailyCheckin.checked;values.checkinTarget=Number(form.elements.checkinTarget.value)||1;values.featured=form.elements.featured.checked;values.disabled=false;values.startAt=values.startAt+":00+08:00";values.endAt=values.endAt+":00+08:00";if(Date.parse(values.endAt)<=Date.parse(values.startAt)){notice("结束时间必须晚于开始时间");return}values.id=state.index>=0?state.data.events[state.index].id:crypto.randomUUID()}if(kind==="game"){values.disabled=false;const saved=state.index>=0?state.data.games[state.index]:null;const old={...(window.catalog||[]).find(g=>g.id===values.id),...saved};values.updateReferenceAt=old.updateReferenceAt||null;if(!$("version-info-only").checked&&local(old.versionNoticeAt)!==values.versionNoticeAt){values.updateReferenceAt=old.nextVersionAt||null;if(old.versionNoticeAt){values.previousVersionAt=local(old.versionNoticeAt);form.elements.previousVersionAt.value=values.previousVersionAt;}}values.syncWithSra=form.elements.syncWithSra.checked;values.nextVersionEstimated=form.elements.nextVersionEstimated.checked;values.previewCodes=values.previewCodes.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const groupRoot=$("code-groups");values.codeGroups=groupRoot?[...groupRoot.querySelectorAll(".code-group")].map(box=>({codes:box.querySelector('[data-code-field="codes"]').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),expiresAt:box.querySelector('[data-code-field="expiresAt"]').value?box.querySelector('[data-code-field="expiresAt"]').value+":00+08:00":null})).filter(group=>group.codes.length):[];for(const key of ["versionNoticeAt","nextVersionAt","previewAt","codesExpireAt","previousVersionAt","preDownloadAt"])if(values[key])values[key]+=":00+08:00";}const items=state.data[kind==="game"?"games":"events"];if(kind==="game"&&items.some((g,i)=>g.id===values.id&&i!==state.index)){notice("游戏 ID 已存在");return}if(state.index>=0)items[state.index]=values;else{items.push(values);state.index=items.length-1}markDirty();notice("草稿已保存，可直接提交；预览为可选操作");render();}
$("new-game").onclick=()=>edit("game",-1);$("new-event").onclick=()=>edit("event",-1,$("manager").hidden?undefined:$("manage-game-filter").value);$("game-form").onsubmit=e=>saveForm("game",e);$("event-form").onsubmit=e=>saveForm("event",e);
$("delete-game").onclick=()=>{if(state.kind!=="game")return;let game=state.index>=0?state.data.games[state.index]:(window.catalog||[]).find(g=>g.id===$("game-form").elements.id.value);if(!game){notice("请先选择要删除的游戏");return}if(state.index<0){state.data.games.push({...game});state.index=state.data.games.length-1}if(!confirm(`删除/停用「${game.name}」并移除其人工活动？来源游戏将持续停用，可编辑后保存恢复。`))return;state.data.events=state.data.events.filter(e=>e.gameId!==game.id);state.data.games[state.index]={...game,disabled:true};state.kind=null;$("game-form").hidden=true;markDirty();render();if(!$("manager").hidden)manage();notice("已在草稿中停用游戏，请提交到 GitHub 并等待同步。")};
$("delete-event").onclick=()=>{if(state.index<0)return;const item=state.data.events[state.index];if(!confirm(`删除活动「${item.title}」？`))return;state.data.events[state.index]={...item,disabled:true};state.index=-1;state.kind=null;$("event-form").hidden=true;markDirty();render();if(!$("manager").hidden)manage();notice("已在草稿中删除，请提交并等待活动同步与部署生效。")};
$("publish").onclick=async()=>{if(!state.dirty)return;$("publish").disabled=true;notice("正在提交…");try{const response=await fetch("/api/admin/manual",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({sha:state.sha,data:state.data})});const body=await response.json();if(!response.ok)throw Error(body.error||`HTTP ${response.status}`);state.sha=body.sha;state.dirty=false;notice(body.warning||"已提交 GitHub，等待自动同步与 Cloudflare 部署");$("summary").textContent=`提交成功：${body.commitUrl}`}catch(error){notice("提交失败："+error.message);$("publish").disabled=false}};
load();

window.addEventListener("beforeunload",e=>{if(state.dirty){e.preventDefault();e.returnValue=""}});
$("retry").onclick=()=>{if(!state.dirty||confirm("重新加载将丢弃尚未提交的草稿，继续？")){state.dirty=false;$("publish").disabled=true;load()}};
$("backup").onclick=()=>{if(!state.data){notice("数据尚未加载，无法导出");return}const link=document.createElement("a"),u=URL.createObjectURL(new Blob([JSON.stringify(state.data,null,2)],{type:"application/json"}));link.href=u;link.download="manual-backup.json";link.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};

$("estimate-version").onclick = () => {
  const fields = $("game-form").elements;
  const start = fields.versionNoticeAt.value;
  if (!start) {
    notice("请先填写版本公告时间");
    return;
  }
  const time = Date.parse(start + ":00+08:00");
  fields.nextVersionAt.value = new Date(time + 42 * 86400000 + 8 * 3600000).toISOString().slice(0, 16);
  fields.nextVersionEstimated.checked = true;
  fields.previewAt.value = "";
  fields.codesExpireAt.value = "";
  fields.preDownloadAt.value = "";
  fields.previewRecapUrl.value = "";
  notice("已按公告时间加 42 天推算，请核对官方排期后保存");
};

function manage(selected){
 $("manager").hidden=false;location.hash="manage";
 if(!state.data){$("managed-events").textContent="正在连接管理数据，请稍候。如果加载失败，请查看页面顶部提示并点击重新连接。";$("manager").scrollIntoView();load().then(()=>{if(state.data)manage(selected)});return}
 const select=$("manage-game-filter"),old=selected||select.value;
 const games=gameCatalog();
 fillGameSelect(select,games,old,{activeOnly:true});
 const gameId=select.value,root=$("managed-events");root.replaceChildren();
 const events=new Map((window.sourceEvents||[]).filter(e=>e.gameId===gameId).map(e=>[e.id,e]));
 state.data.events.filter(e=>e.gameId===gameId).forEach((e,i)=>events.set(e.id||"manual-"+i,e));
 const active=document.createElement("div"),archive=document.createElement("details");active.className="managed-event-list";archive.className="managed-event-archive";const summary=document.createElement("summary");summary.textContent="已结束存档（点击展开）";archive.append(summary);const archived=document.createElement("div");archive.append(archived);
 for(const e of events.values()){
  if(e.disabled)continue;
  const button=document.createElement("button");button.className="entry";button.textContent=e.title+(e.hidden?"（已隐藏）":"")+" · "+(e.sourceType==="community"?"同步活动（可人工覆盖）":"人工活动");
  button.onclick=()=>{let index=state.data.events.indexOf(e);if(index<0&&e.id)index=state.data.events.findIndex(x=>x.id===e.id);if(index<0){state.data.events.push({id:e.id,gameId:e.gameId,title:e.title,startAt:e.startAt,endAt:e.endAt,category:e.category,imageUrl:e.imageUrl||"",sourceUrl:e.sourceUrl||"",featured:e.featured===true,hidden:e.hidden===true,recurring:e.recurring===true,dailyCheckin:e.dailyCheckin===true,checkinTarget:e.checkinTarget||1,activityUrl:e.activityUrl||""});index=state.data.events.length-1;markDirty()}edit("event",index);notice("编辑后保存草稿并提交；同 ID 的人工活动将覆盖同步活动")};
  const ended=activityEnded(e);(ended?archived:active).append(button)
 }
 if(events.size){root.append(active);if(archived.childElementCount)root.append(archive)}else root.textContent="此游戏暂无活动，可以点击上方按钮新增。";
 $("edit-selected-game").onclick=()=>{let index=state.data.games.findIndex(g=>g.id===gameId);if(index<0){const g=games.get(gameId);if(!g)return;state.data.games.push({...g});index=state.data.games.length-1}edit("game",index)};
 $("add-selected-event").disabled=!gameId;
 $("add-selected-event").onclick=()=>{
  if(select.value)edit("event",-1,select.value);
 };
 $("manager").scrollIntoView({behavior:"smooth",block:"start"});
}
$("manage-games").onclick=()=>manage();$("manage-events").onclick=()=>manage();$("manage-game-filter").onchange=()=>manage();

async function normalizeEventIds(){for(const e of state.data.events){if(e.id)continue;let start=e.startAt.trim().replace(/Z$/,'+00:00');if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?:[+-]\d{2}:\d{2})$/.test(start))start=start.slice(0,16)+':00'+start.slice(16);const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${e.gameId}|${e.title}|${start}`)));e.id=[...hash].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,20)}}

;(()=>{if(document.querySelector('script[data-repository-images]'))return;const css=document.createElement('link');css.rel='stylesheet';css.href='/repository-images.css?v=84';document.head.append(css);const script=document.createElement('script');script.src='/repository-images.js?v=games-1';script.dataset.repositoryImages='1';document.body.append(script)})();


;(()=>{if(document.querySelector('script[data-backend-updates]'))return;const script=document.createElement('script');script.src='/backend-updates.js?v=103';script.dataset.backendUpdates='1';document.body.append(script)})();


;(()=>{const s=document.createElement('script');s.src='/content-preview.js?v=101';document.body.append(s)})();
