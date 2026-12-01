
function checkinButton(e){const dates=readCheckinDates(e.id),today=DailyAssistant.localDateKey(new Date()),target=Number(e.checkinTarget)||1,b=n('button','smart-checkin-button','标记签到 '+dates.length+'/'+target);b.disabled=dates.includes(today)||Date.now()<Date.parse(e.startAt)||Date.now()>=Date.parse(e.endAt);b.onclick=()=>{const next=[...new Set([...dates,today])];try{localStorage.setItem('daily-checkin:'+e.id,JSON.stringify(next))}catch{alert('签到保存失败');return}window.dispatchEvent(new Event('timeline-preferences-changed'));if(next.length>=target)smartUpdate(e.id,'done',true,'checkin');else{smartRender();milestoneRender();window.updateActivityDialog?.()}};return b}
function activityHome(e){const href=url(e.activityUrl);if(!href)return null;const a=n('a','official-game-link','前往活动主页');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a}
/* Local activity assistant: no account or external AI service required. */
const SMART_KEY="timeline-progress-v1";
let progress={};
try{progress=JSON.parse(localStorage.getItem(SMART_KEY))||{}}catch{}
function readCheckinDates(id) {
 try {
  const dates=JSON.parse(localStorage.getItem('daily-checkin:'+id)||'[]');
  return Array.isArray(dates)?[...new Set(dates)]:[];
 } catch { return []; }
}
function hasRequiredCheckins(event) {
 return event.dailyCheckin && readCheckinDates(event.id).length >= (Number(event.checkinTarget)||1);
}
window.activityDone=(id,event=S.feed?.events.find(item=>item.id===id))=>
 !!progress[id]?.done && (!event?.recurring || hasRequiredCheckins(event));
window.activityFollowed=id=>!!progress[id]?.star;
const completionNotice = n("div", "completion-notice");
completionNotice.hidden = true;
document.body.append(completionNotice);
let completedAction = null;

function showCompletionNotice(root, activity) {
 const announcement = n("span","completion-title","已完成：" + activity.title);
 announcement.setAttribute("role","status");
 const undo = n("button","","撤销");
 const dismiss = n("button","","关闭提示");
 undo.type = dismiss.type = "button";
 undo.onclick = () => {
  completedAction = null;
  completionNotice.hidden = true;
  smartUpdate(activity.id,"done",false);
  const detail = activityDialog.open ? activityDialog.querySelector(".activity-actions button") :
   [...document.querySelectorAll(".smart-row")].find(row=>row.dataset.activityId===activity.id)?.querySelector("button");
  (detail || document.querySelector("#smart-panel .smart-reset"))?.focus({preventScroll:true});
 };
 dismiss.onclick = () => {
  completedAction = null;
  if (root === completionNotice) {
   root.hidden = true;
   (document.querySelector("#smart-panel .smart-row button") ||
    document.querySelector("#smart-panel .smart-reset"))?.focus({preventScroll:true});
  } else {
   root.remove();
   activityDialog.querySelector(".activity-actions button")?.focus({preventScroll:true});
  }
 };
 root.replaceChildren(announcement,undo,dismiss);
 root.hidden = false;
 return undo;
}
let sortingHelpOpen = false;
let smartListObserver;
function smartRender(){
 const root=document.getElementById("smart-panel");if(!root||!S.feed)return;const previousTop=root.querySelector(".smart-pages")?.scrollTop||0;
 root.replaceChildren();
 const title=n("h2","","今天先做什么");root.append(title);
 const now=Date.now(),games=Object.fromEntries(S.feed.games.map(g=>[g.id,g.name]));
 const events=DailyAssistant.activeEvents(S.feed.events,S.selected,now);
 const pending=DailyAssistant.prioritizeEvents(events.filter(e=>!window.activityDone(e.id,e)),gameOrderRank,now);
 const urgent=pending.filter(e=>Date.parse(e.endAt)-now<=DAY);
 const followed=pending.filter(e=>window.activityFollowed(e.id));
 const summary = n("dl","smart-summary");
 for (const [label, count, unit, className] of [
  ["未完成", pending.length, "项", ""],
  ["24 小时内结束", urgent.length, "项", "summary-urgent"],
  ["已关注", followed.length, "项", ""]
 ]) {
  const item = n("div",className);
  const value = n("dd");
  value.append(n("span","summary-value",String(count)),n("span","summary-unit",unit));
  item.append(n("dt","",label),value);
  summary.append(item);
 }
 const sortingHelp=n("details","smart-sorting-help");
 sortingHelp.open=sortingHelpOpen;
 sortingHelp.append(n("summary","","排序说明"),n("p","smart-hint","显示所选游戏中正在进行的未完成活动。优先显示 24 小时内结束的活动，其余按你的游戏排序排列。"));
 sortingHelp.ontoggle=()=>{sortingHelpOpen=sortingHelp.open};
 const overview = document.getElementById("activity-overview");
 if (overview) {
  const heading = n("h2","overview-title","我的活动");
  const scope = n("p","overview-scope","已选 " + S.selected.size + " 款游戏");
  overview.replaceChildren(heading,scope,summary);
 }
 if (!overview) root.append(summary);
 root.append(sortingHelp);
 const list=n("div","smart-list");
 list.classList.add("smart-pages");list.tabIndex=0;list.setAttribute("aria-label","进行中的未完成活动，可上下滚动");
 const indicator=n("p","smart-page-indicator",`共 ${pending.length} 项`);
 for(const e of pending){

  const row = n("article","smart-row");
  row.dataset.activityId = e.id;
  const isDone=window.activityDone(e.id,e);
  row.classList.toggle("ending-soon", Date.parse(e.endAt)-now <= DAY);
  const copy = n("div","smart-card-copy");
  const countdown = n("p","smart-countdown","剩余 " + remain(e.endAt));
  countdown.dataset.countdownEnd = e.endAt;
  countdown.dataset.countdownPrefix = "剩余 ";
  copy.append(n("strong","",e.title),n("p","smart-game-name",games[e.gameId]||e.gameId),countdown);

  const actions = n("div","smart-card-actions");
  const detail = n("button","smart-detail","查看详情");
  const follow = n("button","smart-follow",progress[e.id]?.star?"已关注":"关注");
  const done = n("button",`smart-task-done${e.dailyCheckin?" smart-daily-done":""}`,isDone?"撤销完成":"标记完成");
  detail.type = follow.type = done.type = "button";
  follow.setAttribute("aria-pressed",String(!!progress[e.id]?.star));
  detail.onclick = () => window.openActivity?.(e);
  follow.onclick = () => {
   smartUpdate(e.id,"star",!progress[e.id]?.star);
   [...root.querySelectorAll(".smart-row")].find(card=>card.dataset.activityId===e.id)
    ?.querySelector(".smart-follow")?.focus({preventScroll:true});
  };
  done.setAttribute("aria-pressed",String(isDone));
  done.onclick = () => smartUpdate(e.id,"done",!window.activityDone(e.id,e));
  actions.append(detail);
  if(!e.dailyCheckin||isDone)actions.append(done);
  actions.append(follow);
  if (e.dailyCheckin) actions.append(checkinButton(e));
  row.append(copy,actions);
  list.append(row);
 }
 if(!pending.length)list.append(n("p","",events.length?"当前进行中的活动均已标记完成。":"所选游戏暂无进行中的活动。"));
 root.append(list,indicator);
 const firstRows=[...list.children].slice(0,3);
 const updateViewport=()=>{
  if(!list.isConnected)return;
  const first=firstRows[0],last=firstRows.at(-1);
  if(first&&last){
   const height=Math.ceil(last.getBoundingClientRect().bottom-first.getBoundingClientRect().top);
   list.style.setProperty("--smart-list-height",`${height}px`);
  }
  indicator.textContent=`共 ${pending.length} 项${list.scrollHeight>list.clientHeight+1?" · 上下滚动查看":""}`;
 };
 smartListObserver?.disconnect();
 smartListObserver=new ResizeObserver(updateViewport);
 for(const row of firstRows)smartListObserver.observe(row);
 smartListObserver.observe(list);
 requestAnimationFrame(()=>{updateViewport();list.scrollTop=previousTop});

 const reset=n("button","smart-reset","恢复已完成活动");reset.onclick=openCompletedActivities;root.append(reset);
 const generated=Date.parse(S.feed.generatedAt),staleSources=S.feed.sources.filter(source=>source.status!=='ok'||!Number.isFinite(Date.parse(source.fetchedAt))||Date.now()-Date.parse(source.fetchedAt)>12*3600000);
 if (!Number.isFinite(generated)||Date.now()-generated>12*3600000) root.append(n("p","smart-warning","网站数据快照超过 12 小时未重新生成，请刷新后核对官方公告。"));
 if (staleSources.length) root.append(n("p","smart-warning",`${staleSources.length} 个活动来源超过 12 小时未成功抓取或没有成功记录；网站重新生成数据不代表这些来源已更新。`));
}
function smartPersist(){try{localStorage.setItem(SMART_KEY,JSON.stringify(progress))}catch{document.getElementById("smart-panel").append(n("p","smart-warning","浏览器禁止保存，当前标记将在刷新后丢失。"))}window.dispatchEvent(new Event("timeline-preferences-changed"));}
function smartUpdate(id,key,value,source){
 const event=S.feed?.events.find(item=>item.id===id);
 if(key==="done"&&value&&event?.recurring&&event.dailyCheckin&&(source!=="checkin"||!hasRequiredCheckins(event)))return;
 // Rebuilding cards removes the focused button. Restore document position after layout.
 const top=window.scrollY,left=window.scrollX;
 const wasDone = source==="checkin" && event?.recurring ? false : window.activityDone(id,event);
 const newlyDone = key === "done" && value && !wasDone;
 if (newlyDone) completedAction = S.feed?.events.find(event=>event.id===id) || null;
 if (key === "done" && !value && completedAction?.id === id) {
  completedAction = null;
  completionNotice.hidden = true;
 }
 const inDetails = activityDialog.open;
 progress[id]={...progress[id],[key]:value};render();smartPersist();window.updateActivityDialog?.();
 if(key==="done"&&!value)document.querySelector(`.smart-row[data-activity-id="${CSS.escape(id)}"] .smart-task-done`)?.focus({preventScroll:true});
 if (newlyDone && completedAction) {
  if (inDetails) {
   completionNotice.hidden = true;
   activityDialog.querySelector(".completion-notice button")?.focus({preventScroll:true});
  } else {
   showCompletionNotice(completionNotice,completedAction).focus({preventScroll:true});
  }
 }
 window.scrollTo({top,left,behavior:"instant"});
 requestAnimationFrame(()=>window.scrollTo({top,left,behavior:"instant"}));
}
const timelineRender=render;
render=function(){timelineRender();smartRender()};
smartRender();

const activityDialog=document.createElement("dialog");activityDialog.className="activity-dialog";document.body.append(activityDialog);let activeActivity=null;
window.updateActivityDialog=()=>{
 if(!activeActivity)return;const e=activeActivity;activityDialog.replaceChildren();
 const close=n("button","activity-close","关闭"),title=n("h2","",e.title),game=S.feed?.games.find(g=>g.id===e.gameId),actions=n("div","activity-actions");close.type="button";close.onclick=()=>activityDialog.close();
 activityDialog.append(close,title,n("p","",game?.name||e.gameId),n("p","",`${fmt.format(new Date(e.startAt))} — ${fmt.format(new Date(e.endAt))}`));
 const banner=url(e.imageUrl||game?.bannerUrl);if(banner){const img=document.createElement("img");img.src=banner;img.alt=e.title;img.onerror=()=>{const fallback=n("div","image-fallback",`${e.title} · 图片暂不可用`);img.replaceWith(fallback)};activityDialog.append(img)}
 const star=n("button","",progress[e.id]?.star?"★ 取消关注":"☆ 关注"),done=n("button","",window.activityDone(e.id,e)?"恢复未完成":"标记完成");star.type=done.type="button";star.onclick=()=>smartUpdate(e.id,"star",!progress[e.id]?.star);done.onclick=()=>smartUpdate(e.id,"done",!window.activityDone(e.id,e));actions.append(star);if(!e.recurring||window.activityDone(e.id,e))actions.append(done);if(e.recurring)activityDialog.append(n("p","",e.dailyCheckin?"循环活动 · 签到达标后自动完成":"循环活动"));if(e.dailyCheckin)actions.append(checkinButton(e));const home=activityHome(e);if(home)actions.append(home);activityDialog.append(actions);
 if (completedAction?.id === e.id && progress[e.id]?.done) {
  const notice = n("div","completion-notice completion-notice-inline");
  activityDialog.append(notice);
  showCompletionNotice(notice,completedAction);
 }
};
window.openActivity=e=>{activeActivity=e;window.updateActivityDialog();if(!activityDialog.open)activityDialog.showModal()};
activityDialog.addEventListener("close",()=>{activeActivity=null});

// Keep a separate dialog so normal page re-rendering never closes the completed list.
const completedDialog=document.createElement('dialog');completedDialog.className='completed-dialog';completedDialog.setAttribute('aria-label','已完成活动');document.body.append(completedDialog);
function drawCompletedActivities(){
 const oldScroll=completedDialog.querySelector('.completed-list')?.scrollTop||0;
 completedDialog.replaceChildren();const title=n('h2','','已完成活动'),close=n('button','','关闭');close.type='button';close.onclick=()=>completedDialog.close();completedDialog.append(title,n('p','','可上下滚动查看，点击取消完成恢复单项活动。'));
 const list=n('div','completed-list');list.tabIndex=0;list.setAttribute('aria-label','已完成活动列表');
 const catalog=new Map((S.feed?.events||[]).map(e=>[e.id,e]));
 const now=Date.now();
 const ids=Object.keys(progress).filter(id=>{const event=catalog.get(id),end=Date.parse(event?.endAt);return event&&window.activityDone(id,event)&&Number.isFinite(end)&&end>now});
 for(const id of ids){const event=catalog.get(id),row=n('article','completed-row'),copy=n('div'),game=S.feed?.games.find(g=>g.id===event?.gameId);copy.append(n('strong','',event?.title||'已不在当前数据中的活动'),n('p','',event?`${game?.name||event.gameId} · ${fmt.format(new Date(event.endAt))}结束`:`活动记录：${id}`));const undo=n('button','','取消完成');undo.type='button';undo.onclick=()=>{smartUpdate(id,'done',false);drawCompletedActivities()};row.append(copy,undo);list.append(row)}
 if(!ids.length)list.append(n('p','','暂无尚未结束的已完成活动。'));completedDialog.append(list,close);list.scrollTop=oldScroll;
}
function openCompletedActivities(){drawCompletedActivities();if(!completedDialog.open)completedDialog.showModal()}

// Remove items that expire while this dialog stays open.
setInterval(()=>{if(completedDialog.open)drawCompletedActivities()},1000);
