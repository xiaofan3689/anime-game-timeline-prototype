function activityBucket(e){if(status(e)==="ended")return 2;return window.activityDone?.(e.id,e)?1:0}
function gameOrderRank(id){const i=gameOrder.indexOf(id);return i<0?100000:i}
const PERSONAL_GAME_ORDER_KEY="timeline-personal-game-order-v1";
let gameOrder=[],personalGameOrder=readGameOrder(PERSONAL_GAME_ORDER_KEY);
let legacyGameOrder=personalGameOrder===null?readGameOrder("timeline-game-order-v1"):null;

function readGameOrder(key){
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved))return [...new Set(saved.filter(id=>typeof id==="string"))];
 }catch{}
 return null;
}
function compareTimeline(a,b){if(S.sortMode==="time")return Date.parse(a.startAt)-Date.parse(b.startAt)||a.gameId.localeCompare(b.gameId)||a.title.localeCompare(b.title);const bucket=e=>status(e)==="ended"?2:(window.activityDone?.(e.id,e)?1:0);const section=bucket(a)-bucket(b);if(section)return section;const ended=activityBucket(a)-activityBucket(b);if(ended)return ended;if(status(a)==="ended")return Date.parse(b.endAt)-Date.parse(a.endAt);return gameOrderRank(a.gameId)-gameOrderRank(b.gameId)||a.gameId.localeCompare(b.gameId)||({live:0,upcoming:1}[status(a)]-{live:0,upcoming:1}[status(b)])||Date.parse(a.startAt)-Date.parse(b.startAt)}
const TIMELINE_PREFS_KEY="timeline-filter-view-v1";let timelinePrefs={};try{timelinePrefs=JSON.parse(localStorage.getItem(TIMELINE_PREFS_KEY))||{}}catch{}
const S={feed:null,status:["all","live","upcoming","ended"].includes(timelinePrefs.status)?timelinePrefs.status:"all",game:typeof timelinePrefs.game==="string"?timelinePrefs.game:"all",query:typeof timelinePrefs.query==="string"?timelinePrefs.query:"",progressFilter:["all","uncompleted","followed"].includes(timelinePrefs.progressFilter)?timelinePrefs.progressFilter:"all",selected:new Set(),scroll:null,followedOnly:timelinePrefs.followedOnly===true,endingSoon:timelinePrefs.endingSoon===true,horizonDays:[7,30].includes(Number(timelinePrefs.horizonDays))?Number(timelinePrefs.horizonDays):0,region:["cn","jp","global","unknown"].includes(timelinePrefs.region)?timelinePrefs.region:"all",sortMode:timelinePrefs.sortMode==="time"?"time":"game",view:timelinePrefs.view==="calendar"?"calendar":"timeline"};
const $=id=>document.getElementById(id),DW=64,DAY=86400000,KEY="anime-timeline-games-v1";
const CN_ONLY_KEY="timeline-cn-only-v1";
let cnOnly=false;try{cnOnly=localStorage.getItem(CN_ONLY_KEY)==="true"}catch{}
const allowedGames=()=>S.feed.games.filter(g=>!cnOnly||!window.timelineIsForeignGame(g));
function persistRegionSelection(){try{localStorage.setItem(KEY,JSON.stringify([...S.selected]))}catch{}window.dispatchEvent(new Event("timeline-preferences-changed"))}
function enforceRegionSelection(){if(!cnOnly||!S.feed)return false;const ids=new Set(allowedGames().map(g=>g.id));const before=S.selected.size;S.selected=new Set([...S.selected].filter(id=>ids.has(id)));if(before!==S.selected.size){persistRegionSelection();return true}return false}
const domesticOnly=document.getElementById("cn-only-games");domesticOnly.checked=cnOnly;
domesticOnly.onchange=()=>{const draft=new Set([...document.querySelectorAll("#game-options input:checked")].map(x=>x.value));cnOnly=domesticOnly.checked;try{localStorage.setItem(CN_ONLY_KEY,String(cnOnly))}catch{}enforceRegionSelection();picker();for(const input of document.querySelectorAll("#game-options input"))input.checked=draft.has(input.value);normalizeGameOrder();render();if(orderDialog.open)openGameOrder()};
const colors=["#ded4ae","#a9bee0","#aaa5e1","#92d1ee","#f1b36f","#df77ce"];
const fmt=new Intl.DateTimeFormat("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
function n(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el}
let todayDynamicsFilter="all";
let todayEndedOpenOn="";
const collapsedTodayGroups=new Set();
function renderTodayDynamics(){
 const root=$("today-dynamics");if(!root)return;root.replaceChildren();
 if(!S.feed){root.append(n("p","today-empty","正在读取今日动态…"));return}
 const result=window.TodayDynamics.collect(S.feed,S.selected,{now:new Date()});
 const updates=new Map();
 for(const [games,field,label] of [[result.updates,"nextVersionAt",game=>game.nextVersionEstimated?"预计更新时间":"更新时间"],[result.preDownloads,"preDownloadAt",()=>"预下载开启"]]){
  for(const game of games){
   if(!updates.has(game.id))updates.set(game.id,{game,times:[]});
   updates.get(game.id).times.push({at:game[field],label:label(game)});
  }
 }
 const updateRows=[...updates.values()];
 for(const row of updateRows)row.times.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 updateRows.sort((a,b)=>Date.parse(a.times[0].at)-Date.parse(b.times[0].at));
 const ended=new Set(result.ended.map(event=>event.id));
 const games=new Map(S.feed.games.map(game=>[game.id,game])),groups=[
  ["starts","今日开启",result.starts],["ends","今日结束",result.ends.filter(event=>!ended.has(event.id))],
  ["updates","版本更新",updateRows],
  ["codes","即将失效兑换码",result.codes],["previews","直播与前瞻",result.previews]
 ];
 const header=n("div","today-heading"),heading=n("div","today-heading-copy");heading.append(n("p","today-eyebrow","全游戏今日动态"),n("h2","","今天 · "+result.today));
 const tz=result.timeZone;heading.append(n("p","today-zone","日期按设备时区 "+tz+" 计算。"));
 const filter=n("select","today-filter");filter.setAttribute("aria-label","筛选今日动态类别");filter.add(new Option("全部类别","all"));for(const [value,label] of groups)filter.add(new Option(label,value));filter.value=todayDynamicsFilter;filter.onchange=()=>{todayDynamicsFilter=filter.value;renderTodayDynamics()};header.append(heading,filter);root.append(header);
 const meta=n("p","today-data-time");const generated=S.feed.generatedAt?new Date(S.feed.generatedAt):null;const sourceTimes=S.feed.sources.filter(source=>S.selected.has(source.gameId)).map(source=>Date.parse(source.upstreamUpdatedAt)).filter(Number.isFinite);const latestSource=sourceTimes.length?new Date(Math.max(...sourceTimes)):null;const timeFormat=new Intl.DateTimeFormat("zh-CN",{dateStyle:"short",timeStyle:"short",timeZone:tz});meta.textContent="数据更新时间："+(generated&&Number.isFinite(generated.getTime())?timeFormat.format(generated):"未知")+" · 来源更新时间："+(latestSource?timeFormat.format(latestSource):"未知 / 未提供");root.append(meta);
 const grid=n("div","today-groups");
 const formatAt=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("zh-CN",{hour:"2-digit",minute:"2-digit",timeZone:tz}).format(new Date(value)):"时间未知";
 const item=(group,entry)=>{const event=group==="starts"||group==="ends"?entry:null;const game=event?games.get(event.gameId):entry.game||entry;const card=n("article","today-item");const copy=n("div","today-item-copy");const name=game?.name||"未知游戏";
  copy.append(n("strong","today-item-title",event?event.title:group==="updates"?[name,game.version,game.versionName].filter(Boolean).join(" · "):name));if(event)copy.append(n("span","today-game",name));
  if(group==="codes")copy.append(n("code","today-codes",entry.codes.join(" · ")));
  const times=entry.times||[{
   at:group==="starts"?event.startAt:group==="ends"?event.endAt:group==="codes"?entry.at:game.previewAt,
   label:group==="starts"?"活动开始":group==="ends"?"活动结束":group==="codes"?"失效时间":"直播时间"
  }];
  for(const {at,label} of times)copy.append(n("span","today-item-date",`${label} · ${formatAt(at)}`));
  card.append(copy);
  if(event){const open=n("button","today-open","查看活动");open.type="button";open.onclick=()=>window.openActivity?.(event);card.append(open)}else{const href=group==="previews"?game.previewUrl:game.officialUrl;if(href&&/^https:\/\//i.test(href)){const link=n("a","today-open","官方来源 ↗");link.href=href;link.target="_blank";link.rel="noopener noreferrer";card.append(link)}else if(group==="updates"||group==="codes"){const link=n("a","today-open","查看版本与兑换码");link.href="#version-events";card.append(link)}}return card};
 for(const [key,label,items] of groups){
  if(todayDynamicsFilter!=="all"&&todayDynamicsFilter!==key)continue;
  const collapsible=key==="starts"||key==="ends";
  const section=n(collapsible?"details":"section","today-group");
  const title=n(collapsible?"summary":"h3","",label),list=n("div","today-list");
  if(collapsible){
   section.open=!collapsedTodayGroups.has(key);
   section.ontoggle=()=>{
    if(!section.isConnected)return;
    if(section.open)collapsedTodayGroups.delete(key);
    else collapsedTodayGroups.add(key);
   };
  }
  title.append(n("span","today-count",String(items.length)));
  section.append(title,list);
  if(items.length)for(const entry of items)list.append(item(key,entry));
  else list.append(n("p","today-empty",emptyTodayMessage(key)));
  if(key==="ends"&&result.ended.length){
   const archive=n("details","today-ended"),archiveList=n("div","today-list");
   archive.open=todayEndedOpenOn===result.today;
   archive.ontoggle=()=>{if(archive.isConnected)todayEndedOpenOn=archive.open?result.today:""};
   for(const event of result.ended)archiveList.append(item(key,event));
   archive.append(n("summary","",`今天已结束（${result.ended.length}）`),archiveList);
   section.append(archive);
  }
  grid.append(section);
 }
 root.append(grid);
}
window.addEventListener("timeline-preferences-changed",renderTodayDynamics);
function emptyTodayMessage(key){return ({starts:"今天没有已记录的活动开始时间。",ends:"今天暂无即将结束的活动。",updates:"今天没有已记录的版本更新或预下载安排。",codes:"所选游戏没有将在未来 7 天内失效且带有兑换码的数据。",previews:"今天没有已记录的直播或前瞻时间。"})[key]}
function saveTimelinePrefs(){try{localStorage.setItem(TIMELINE_PREFS_KEY,JSON.stringify({status:S.status,game:S.game,query:S.query,progressFilter:S.progressFilter,followedOnly:S.followedOnly,endingSoon:S.endingSoon,horizonDays:S.horizonDays,region:S.region,sortMode:S.sortMode,view:S.view}))}catch{}}
function status(e){const now=Date.now();return now<Date.parse(e.startAt)?"upcoming":now<=Date.parse(e.endAt)?"live":"ended"}
function day(d){const x=new Date(d);x.setHours(0,0,0,0);return x}
function dayIndex(d,origin){return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(origin.getFullYear(),origin.getMonth(),origin.getDate()))/DAY)}
function position(value,origin){const d=new Date(value),begin=day(d),next=new Date(begin);next.setDate(next.getDate()+1);return(dayIndex(d,origin)+(d-begin)/(next-begin))*DW}
function url(value){if(typeof value==="string"&&value.startsWith("/assets/")&&!value.includes("..")){try{return new URL(value,window.__PREVIEW_ORIGIN__||location.origin).href}catch{return null}};try{const u=new URL(value);return /^https?:$/.test(u.protocol)?u.href:null}catch{return null}}
function remain(end,now=Date.now()){
 const ms=Date.parse(end)-now;if(!Number.isFinite(ms))return "时间待确认";if(ms<=0)return "已结束";
 const seconds=Math.ceil(ms/1000),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;
 if(ms>=7*DAY)return `${days}天`;
 if(ms>=DAY)return `${days}天 ${hours}小时`;
 if(ms>=3600000)return `${Math.floor(seconds/3600)}小时 ${minutes}分钟`;
 return `${Math.floor(seconds/60)}分钟 ${secs}秒`;
}
function load(ids){$("choose-games").disabled=!ids.length;if(!ids.length)return true;try{const saved=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(saved)){S.selected=new Set(saved.filter(id=>ids.includes(id)));enforceRegionSelection();return true}}catch{}return false}
function save(){const ids=[...document.querySelectorAll("#game-options input:checked")].map(x=>x.value);if(!ids.length){$("picker-message").textContent="请至少选择一个游戏";return}S.selected=new Set(ids);window.dispatchEvent(new Event("timeline-preferences-changed"));try{localStorage.setItem(KEY,JSON.stringify(ids))}catch{}$("game-modal").hidden=true;normalizeGameOrder();render();openGameOrder()}
function icon(g){const box=n("span","game-art"),src=url(g.iconUrl);if(src){const img=n("img");img.src=src;img.alt="";img.onload=()=>box.classList.add("has-image");img.onerror=()=>img.remove();box.append(img)}return box}
let pickerOrder=[],pickerOrderRequest,pickerOrderLoading=false;
function fetchPickerOrder({reload=false}={}){
 if(pickerOrderRequest&&(!reload||pickerOrderLoading))return;
 pickerOrderLoading=true;
 pickerOrderRequest=fetch("/data/game-picker-order.json",{cache:"no-store",signal:AbortSignal.timeout(5000)})
  .then(response=>{
   if(!response.ok)throw Error("选择游戏排序不可用");
   return response.json();
  })
  .then(data=>{
   if(!Array.isArray(data.order))throw Error("选择游戏排序格式无效");
   pickerOrder=data.order;
   if(S.feed&&normalizeGameOrder())render();
   if($("game-modal").hidden)return;
   const root=$("game-options"),focus=document.activeElement,scroll=$("game-modal").querySelector(".game-picker");
   const scrollTop=scroll?.scrollTop;
   const labels=[...root.children].map(label=>({id:label.querySelector("input").value,label}));
   const sorted=window.orderGamePickerRows(labels,pickerOrder);
   if(sorted.every((item,index)=>item===labels[index]))return;
   root.append(...sorted.map(item=>item.label));
   if(root.contains(focus))focus.focus({preventScroll:true});
   if(scroll)scroll.scrollTop=scrollTop;
  })
  .catch(()=>{pickerOrderRequest=undefined})
  .finally(()=>{pickerOrderLoading=false});
}
function picker(){
 if(!S.feed?.games?.length)return;
 const root=$("game-options");
 root.replaceChildren();
 $("picker-message").textContent="";
 for(const game of window.orderGamePickerRows(allowedGames(),pickerOrder)){
  const label=n("label","game-choice"),input=n("input"),copy=n("span","game-choice-copy");
  input.type="checkbox";
  input.value=game.id;
  input.checked=S.selected.has(game.id);
  copy.append(n("strong","",game.name),n("small","",game.version?`${game.version} · ${game.versionName||"当前版本"}`:"活动数据"));
  label.append(input,icon(game),copy);
  root.append(label);
 }
 $("game-modal").hidden=false;
 fetchPickerOrder();
}
function attachDrag(scroll){
 let drag=null,suppressClickUntil=0;
 scroll.addEventListener("pointerdown",e=>{
  suppressClickUntil=0;
  if(e.pointerType!=="mouse"||e.button!==0||e.target.closest("button"))return;
  drag={x:e.clientX,left:scroll.scrollLeft,id:e.pointerId,active:false};
 });
 scroll.addEventListener("pointermove",e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const delta=e.clientX-drag.x;
  if(!drag.active&&Math.abs(delta)>6){drag.active=true;scroll.setPointerCapture(e.pointerId);scroll.classList.add("dragging")}
  if(drag.active){e.preventDefault();scroll.scrollLeft=drag.left-delta}
 });
 const stop=e=>{if(!drag)return;if(drag.active)suppressClickUntil=Date.now()+350;drag=null;scroll.classList.remove("dragging")};
 scroll.addEventListener("pointerup",stop);scroll.addEventListener("pointercancel",stop);
 scroll.addEventListener("pointerleave",()=>{if(drag&&!drag.active)drag=null});
 scroll.addEventListener("lostpointercapture",stop);
 scroll.addEventListener("dragstart",e=>e.preventDefault());
 scroll.addEventListener("click",e=>{if(Date.now()<suppressClickUntil){e.preventDefault();e.stopPropagation();suppressClickUntil=0}},true);
 scroll.addEventListener("wheel",e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.ctrlKey){scroll.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});
}
function updateTitles(scroll){const left=scroll.scrollLeft;for(const bar of scroll.querySelectorAll(".event-bar")){const title=bar.querySelector("strong"),x=parseFloat(bar.style.left),width=parseFloat(bar.style.width),max=Math.max(0,width-title.offsetWidth-24);title.style.transform=`translateX(${Math.max(0,Math.min(left-x+20,max))}px)`}}
// Shared positioning state: sessionStorage retains a manually chosen date on reload.
let timelineManualDate=null;
try{const saved=Number(sessionStorage.getItem('timeline-view-date-v78'));if(saved>0&&Number.isFinite(saved))timelineManualDate=saved}catch{}
function timelineDateAt(left,origin){const days=left/DW,whole=Math.floor(days),a=new Date(origin),b=new Date(origin);a.setDate(a.getDate()+whole);b.setDate(b.getDate()+whole+1);return +a+(+b-+a)*(days-whole)}
const timelineRoot = $("timeline");
const timelineTools = n("div", "timeline-date-tools");
const todayButton = n("button", "", "回到今天");
const dateForm = n("form");
const dateLabel = n("label", "", "跳转日期");
const dateInput = n("input");
dateInput.type = "date";
dateInput.required = true;
dateInput.setAttribute("aria-label", "跳转日期");
todayButton.type = "button";
const dateSubmit = n("button", "", "跳转");
dateSubmit.type = "submit";
const dateFeedback = n("span", "timeline-date-feedback");
dateFeedback.setAttribute("role", "status");
dateLabel.append(dateInput);
dateForm.append(dateLabel, dateSubmit);
timelineTools.append(todayButton, dateForm, dateFeedback);
timelineTools.hidden = true;
const feedNotice = n("div", "timeline-feed-notice");
feedNotice.hidden = true;
timelineRoot.before(feedNotice, timelineTools);
const feedNoticeText = n("p");
feedNoticeText.setAttribute("role", "status");
const feedRetry = n("button", "", "重试");
feedRetry.type = "button";
feedRetry.onclick = () => refresh();
feedNotice.append(feedNoticeText, feedRetry);
function localDateValue(date) {
 return [date.getFullYear(), date.getMonth()+1, date.getDate()].map((part,i)=>String(part).padStart(i===0?4:2,"0")).join("-");
}
function showFeedNotice(message, retry = false) {
 feedNoticeText.textContent = message;
 feedNotice.hidden = !message;
 feedRetry.hidden = !retry;
}
function setStatusFilter(status) {
 S.status = status;
 for (const button of document.querySelectorAll("[data-status]")) {
  const active = button.dataset.status === status;
  button.classList.toggle("active", active);
  button.setAttribute("aria-pressed", String(active));
 }
}
function showTimelineEmpty(root, feed) {
 const empty = n("div","empty");
 if (!S.feed) {
  empty.append(n("strong","","活动数据尚未加载"));
 } else if (S.query || S.game !== "all" || S.status !== "all" || S.progressFilter !== "all" || S.followedOnly || S.endingSoon || S.horizonDays || S.region !== "all") {
  empty.append(n("strong","","没有符合筛选条件的活动"));
  const clear = n("button","","清除筛选");
  clear.type = "button";
  clear.onclick = () => {
   S.query = $("search").value = "";
   S.game = "all";
   S.progressFilter = $("progress-filter").value = "all";
   S.followedOnly = $("followed-only").checked = false;
   S.endingSoon = $("ending-soon").checked = false;
   S.horizonDays = 0; $("horizon-filter").value = "all";
   S.region = $("region-filter").value = "all";
   saveTimelinePrefs();
   setStatusFilter("all");
   render();
   $("search").focus({preventScroll:true});
  };
  empty.append(clear);
 } else if (!feed.events.length) {
  empty.append(n("strong","","暂无已同步活动"));
  const retry = n("button","","重试");
  retry.type = "button";
  retry.onclick = () => { retry.disabled=true; refresh().finally(()=>{retry.disabled=false}); };
  empty.append(retry);
 } else {
  empty.append(n("strong","",S.selected.size?"已选游戏暂无活动":"请先选择游戏"));
  const choose = n("button","","选择游戏");
  choose.type = "button";
  choose.onclick = () => picker();
  empty.append(choose);
 }
 root.append(empty);
}
function bindTimelinePosition(scroll,start,days){
 let interacting=false,down=null,last=scroll.scrollLeft;
 const mark=()=>{interacting=true};
 scroll.addEventListener('wheel',mark,{passive:true});
 scroll.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key))mark()});
 scroll.addEventListener('pointerdown',e=>{down=e.clientX;interacting=false});
 scroll.addEventListener('pointermove',e=>{if(down!==null&&Math.abs(e.clientX-down)>6)mark()},{passive:true});
 scroll.addEventListener('pointerup',()=>{down=null});
 scroll.addEventListener('pointercancel',()=>{down=null});
 scroll.addEventListener('touchstart',e=>{down=e.touches[0]?.clientX;interacting=false},{passive:true});
 scroll.addEventListener('touchmove',e=>{if(down!=null&&Math.abs(e.touches[0].clientX-down)>6)mark()},{passive:true});
 scroll.addEventListener('scroll',()=>{if(interacting&&Math.abs(scroll.scrollLeft-last)>.5){timelineManualDate=timelineDateAt(scroll.scrollLeft,start);try{sessionStorage.setItem('timeline-view-date-v78',String(timelineManualDate))}catch{}}last=scroll.scrollLeft;updateTitles(scroll)},{passive:true});
 scroll.tabIndex=0;scroll.setAttribute('aria-label','横向活动时间线，可用左右方向键移动日期');
 let placed=false;
 function place(){if(S.scroll!==scroll||!scroll.isConnected||!scroll.clientWidth||interacting)return;scroll.scrollLeft=timelineManualDate===null?Math.max(0,position(new Date(),start)-scroll.clientWidth*.3):Math.max(0,position(timelineManualDate,start));last=scroll.scrollLeft;placed=true;updateTitles(scroll)}
 const lastDate = new Date(start);
 lastDate.setDate(lastDate.getDate()+days-1);
 dateInput.min = localDateValue(start);
 dateInput.max = localDateValue(lastDate);
 if (!dateInput.value || dateInput.value < dateInput.min || dateInput.value > dateInput.max) {
  dateInput.value = localDateValue(new Date());
 }
 function jump(date, today) {
  interacting = true;
  timelineManualDate = today ? null : +date;
  try {
   if (today) sessionStorage.removeItem("timeline-view-date-v78");
   else sessionStorage.setItem("timeline-view-date-v78",String(timelineManualDate));
  } catch {}
  scroll.scrollLeft = Math.max(0, position(date,start) - (today ? scroll.clientWidth*.3 : 0));
  last = scroll.scrollLeft;
  updateTitles(scroll);
  dateInput.value = localDateValue(date);
  dateFeedback.textContent = today ? "已回到今天" : "已跳转到 " + dateInput.value;
 }
 todayButton.onclick = () => jump(new Date(),true);
 dateForm.onsubmit = event => {
  event.preventDefault();
  if (!dateInput.reportValidity()) return;
  const [year,month,date] = dateInput.value.split("-").map(Number);
  const target = new Date(0);
  target.setFullYear(year, month-1, date);
  target.setHours(0,0,0,0);
  jump(target,false);
 };
 requestAnimationFrame(()=>{place();requestAnimationFrame(place)});
 for(const ms of [100,400])setTimeout(place,ms);
 if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(()=>{if(!placed)place()});observer.observe(scroll);setTimeout(()=>observer.disconnect(),2000)}
}

let endedArchiveOpen=false;
let calendarArchiveOpen=false;
function renderCalendar(events,games,root){
 const groups=new Map(),archived=new Map(),now=Date.now();
 let archivedCount=0;
 for(const event of events){
  const start=Date.parse(event.startAt),end=Date.parse(event.endAt),ended=end<=now;
  const target=ended?archived:groups;
  const key=localDateValue(new Date(ended?end:Math.max(start,now)));
  if(!target.has(key))target.set(key,[]);
  target.get(key).push(event);
  if(ended)archivedCount++;
 }
 const list=n("div","calendar-list");list.setAttribute("aria-label","按日期排列的活动");
 function appendDays(days,target){
 for(const key of [...days.keys()].sort()){
  const section=n("section","calendar-day"),[y,m,d]=key.split("-").map(Number),date=new Date(0);date.setFullYear(y,m-1,d);date.setHours(0,0,0,0);
  section.dataset.date=key;
  const heading=n("h3","calendar-date",new Intl.DateTimeFormat("zh-CN",{month:"long",day:"numeric",weekday:"long"}).format(date)),rows=n("div","calendar-events");
  for(const event of days.get(key)){
   const card=n("article","calendar-event"),copy=n("div","calendar-event-copy"),name=games[event.gameId]?.name||event.gameId,title=n("button","calendar-event-title",event.title);
   title.type="button";title.onclick=()=>window.openActivity?.(event);copy.append(title,n("p","",`${name} · ${fmt.format(new Date(event.startAt))} 至 ${fmt.format(new Date(event.endAt))}`));
   const state=status(event);card.append(copy,n("span",`calendar-state ${state}`,{live:"进行中",upcoming:"即将开始",ended:"已结束"}[state]));
   if(window.activityFollowed?.(event.id))card.classList.add("is-followed");if(window.activityDone?.(event.id,event))card.classList.add("is-done");rows.append(card);
  }
  section.append(heading,rows);target.append(section);
 }
 }
 appendDays(groups,list);
 if(archivedCount){
  const archive=n("details","calendar-archive");
  archive.open=calendarArchiveOpen||S.status==="ended";
  archive.append(n("summary","",`已结束活动（${archivedCount}）`));
  const days=n("div","calendar-archive-days");
  appendDays(archived,days);
  archive.append(days);
  archive.ontoggle=()=>{if(archive.isConnected&&S.status!=="ended")calendarArchiveOpen=archive.open};
  list.append(archive);
 }
 root.append(list);
 const today=localDateValue(new Date(now));
 dateInput.removeAttribute("min");
 dateInput.removeAttribute("max");
 dateInput.value ||= today;
 const jumpToDay=key=>{
  const target=list.querySelector(`.calendar-day[data-date="${key}"]`);
  if(!target){dateFeedback.textContent="该日期暂无符合筛选条件的活动。";return}
  const archive=target.closest(".calendar-archive");
  if(archive)archive.open=true;
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"start"});
  dateFeedback.textContent="已跳转到 "+key;
 };
 todayButton.onclick=()=>{dateInput.value=today;jumpToDay(today)};
 dateForm.onsubmit=event=>{
  event.preventDefault();
  if(dateInput.value&&dateInput.reportValidity())jumpToDay(dateInput.value);
 };
}
function createEndedArchive(count){
 const section=n("section","ended-archive");
 const button=n("button","ended-heading ended-archive-toggle");
 const rows=n("div","ended-archive-rows");
 rows.id="ended-archive-rows";
 button.type="button";
 button.setAttribute("aria-controls",rows.id);
 const update=()=>{
  rows.hidden=!endedArchiveOpen;
  button.setAttribute("aria-expanded",String(endedArchiveOpen));
  button.textContent=`${endedArchiveOpen?"收起":"展开"}已结束活动（${count}）`;
 };
 button.onclick=()=>{
  endedArchiveOpen=!endedArchiveOpen;
  update();
  updateTitles(section.closest(".timeline-scroll"));
 };
 update();
 section.append(button,rows);
 return {section,rows};
}
function render(){renderTodayDynamics();const f=S.feed||{games:[],events:[],sources:[]},gm=Object.fromEntries(f.games.map(g=>[g.id,g])),select=$("game-filter"),old=S.game;select.replaceChildren(new Option("我的全部游戏","all"));f.games.filter(g=>S.selected.has(g.id)&&f.events.some(e=>e.gameId===g.id)).forEach(g=>select.add(new Option(g.name,g.id)));select.value=[...select.options].some(o=>o.value===old)?old:"all";S.game=select.value;const baseEvents=f.events.filter(e=>S.selected.has(e.gameId)&&Number.isFinite(Date.parse(e.startAt))&&Number.isFinite(Date.parse(e.endAt))&&Date.parse(e.endAt)>Date.parse(e.startAt)).filter(e=>(S.status==="all"||status(e)===S.status)&&(S.game==="all"||e.gameId===S.game)&&(!S.query||(e.title+" "+(gm[e.gameId]?.name||"")).toLowerCase().includes(S.query))&&(S.progressFilter==="all"||(S.progressFilter==="followed"?window.activityFollowed?.(e.id):!window.activityDone?.(e.id,e))));const events=window.TimelineFilters.filterEvents(baseEvents,{now:Date.now(),games:gm,followedOnly:S.followedOnly,isFollowed:id=>window.activityFollowed?.(id),endingSoon:S.endingSoon,horizonDays:S.horizonDays,region:S.region}).sort(compareTimeline);$("event-count").textContent=events.length;const root=$("timeline"),oldScroll=S.scroll,oldLeft=oldScroll?.scrollLeft,hadBoard=!!oldScroll?.querySelector(".timeline-board");root.replaceChildren();timelineTools.hidden=!events.length;if(!events.length){showTimelineEmpty(root,f);S.scroll=null;return}if(S.view==="calendar"){renderCalendar(events,gm,root);S.scroll=null;return}const now=new Date(),start=day(new Date(Math.min(Date.now(),...events.map(e=>Date.parse(e.startAt)))));start.setDate(start.getDate()-2);const end=day(new Date(Math.max(Date.now(),...events.map(e=>Date.parse(e.endAt)))));end.setDate(end.getDate()+4);const days=Math.max(16,dayIndex(end,start)),scroll=n("div","timeline-scroll"),board=n("div","timeline-board"),head=n("div","date-head"),grid=n("div","grid"),lanes=n("div","lanes");board.style.width=days*DW+"px";for(let i=0;i<days;i++){const date=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i),cell=n("div","date-cell"+(date.toDateString()===now.toDateString()?" today":""));if(i===0||date.getDate()===1)cell.append(n("b","month-name",new Intl.DateTimeFormat("zh-CN",{month:"long"}).format(date)));cell.append(n("small","",new Intl.DateTimeFormat("zh-CN",{weekday:"short"}).format(date)),n("strong","",date.getDate()));head.append(cell);const line=n("i","grid-line");line.style.left=i*DW+"px";grid.append(line)}const marker=n("div","now-marker");marker.style.left=position(now,start)+"px";marker.append(n("span","","现在"));grid.append(marker);let previousGame=null,endedArchive=null,doneHeading=false,pendingGuide=null;for(const event of events){if(status(event)==="ended"){if(!endedArchive){endedArchive=createEndedArchive(events.filter(e=>status(e)==="ended").length);lanes.append(endedArchive.section)}}else if(window.activityDone?.(event.id,event)){if(!doneHeading){lanes.append(n("div","ended-heading","已完成活动"));doneHeading=true}}else if(activityBucket(event)===1){if(!doneHeading){lanes.append(n("div","ended-heading","已完成活动"));doneHeading=true}}const targetRows=status(event)==="ended"?endedArchive.rows:lanes;if(previousGame!==event.gameId){const guide=n("button","game-guide",(gm[event.gameId]?.name||event.gameId)+" ↓");guide.type="button";guide.title="定位到此游戏的第一项活动";pendingGuide=guide;targetRows.append(guide);previousGame=event.gameId}const lane=n("div","lane"),bar=n("a","event-bar "+status(event));lane.dataset.gameAnchor=event.gameId;if(pendingGuide){const target=lane;pendingGuide.onclick=()=>{const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:"start",inline:"nearest",behavior:reduced?"instant":"smooth"})};pendingGuide=null;}const x=position(event.startAt,start),last=position(event.endAt,start),width=Math.max(2,last-x);bar.style.left=x+"px";bar.style.width=width+"px";bar.style.setProperty("--c",colors[[...event.gameId].reduce((sum,ch)=>sum+ch.charCodeAt(0),0)%colors.length]);const banner=url(event.imageUrl);if(banner)bar.style.setProperty("--banner",`url("${banner.replaceAll(String.fromCharCode(34),"")}")`);bar.href="#activity";bar.onclick=e=>{e.preventDefault();window.openActivity?.(event)};bar.title=`${event.title} · ${fmt.format(new Date(event.startAt))} 至 ${fmt.format(new Date(event.endAt))}`;bar.append(n("strong","",event.title+" · "+(gm[event.gameId]?.name||event.gameId)));lane.append(bar);if(status(event)==="live"){const badge=n("span","remaining-badge",remain(event.endAt));badge.dataset.countdownEnd=event.endAt;badge.style.left=last+8+"px";lane.append(badge)}targetRows.append(lane)}board.append(head,grid,lanes);scroll.append(board);root.append(scroll);S.scroll=scroll;attachDrag(scroll);bindTimelinePosition(scroll,start,days);}
let feedRefreshing=false,feedAppliedAt=0;
function validHotFeed(feed){
 if(!feed||!Array.isArray(feed.games)||!Array.isArray(feed.events))throw Error('活动数据格式无效');
 feed.sources=Array.isArray(feed.sources)?feed.sources:[];
 feed.generatedAt=Number.isFinite(Date.parse(feed.generatedAt))?feed.generatedAt:null;
 if(feed.games.some(g=>!g||typeof g.id!=='string'||typeof g.name!=='string')||new Set(feed.games.map(g=>g.id)).size!==feed.games.length)throw Error('游戏数据无效');
 if(feed.events.some(e=>!e||typeof e.id!=='string'||!e.id||typeof e.gameId!=='string'||typeof e.title!=='string'||!Number.isFinite(Date.parse(e.startAt))||!Number.isFinite(Date.parse(e.endAt))||Date.parse(e.endAt)<=Date.parse(e.startAt))||new Set(feed.events.map(e=>e.id)).size!==feed.events.length)throw Error('活动数据无效');
 return feed;
}
function hotFeedKey(feed){return JSON.stringify([feed.games,feed.events,feed.honkaiNews||null])}
function homeHotBusy(){return !!document.querySelector('dialog[open],#game-modal:not([hidden]),.timeline-scroll.dragging')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)}
async function refresh(options={}){
 const background=options.background===true;if(feedRefreshing||(background&&(document.hidden||homeHotBusy())))return;
 feedRefreshing=true;$('refresh').disabled=true;feedRetry.disabled=true;
 if(!S.feed)showFeedNotice('正在加载活动数据…');
 fetchPickerOrder({reload:!background});
 try{
  const response=await fetch('/data/events.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('HTTP '+response.status);
  const incoming=validHotFeed(await response.json());
  incoming.events=incoming.events.filter(event=>!event.hidden&&!event.disabled);
  if(S.feed&&Number.isFinite(Date.parse(incoming.generatedAt))&&Number.isFinite(Date.parse(S.feed.generatedAt))&&Date.parse(incoming.generatedAt)<Date.parse(S.feed.generatedAt))return;
  if(background&&homeHotBusy())return;
  const first=!S.feed,changed=first||hotFeedKey(incoming)!==hotFeedKey(S.feed);
  // Replace the authoritative snapshot, never union deleted activities back into it.
  S.feed=incoming;
  if(first){const ids=incoming.games.map(g=>g.id),saved=load(ids);if(ids.length&&!saved){S.selected=new Set();picker()}}
  normalizeGameOrder();
  const stale=incoming.sources.filter(x=>x?.status!=='ok'),time=Number.isFinite(Date.parse(incoming.generatedAt))?fmt.format(new Date(incoming.generatedAt)):'未知';
  const fetched=incoming.sources.map(x=>Date.parse(x?.fetchedAt)).filter(Number.isFinite),latestFetch=fetched.length?Math.max(...fetched):NaN;
  $('updated-at').textContent='数据生成于 '+time;$('side-updated').textContent=time;
  $('source-updated').textContent=Number.isFinite(latestFetch)?fmt.format(new Date(latestFetch)):'暂无成功抓取记录';
  $('source-summary').textContent=!incoming.sources.length?'来源健康信息不可用':stale.length?`${stale.length} 个来源暂用缓存数据`:'全部来源抓取成功';
  showFeedNotice(stale.length ? `已连接共享活动数据，最近生成于 ${time}。` : "");
  $('sync-status').textContent=stale.length?'已连接共享活动数据，下方入口点击即可跳转，跳转后点击右下角顶部即可返回该页面':'已连接共享活动数据，下方入口点击即可跳转，跳转后点击右下角顶部即可返回该页面';
  if(changed){const x=window.scrollX,y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo(x,y));window.dispatchEvent(new CustomEvent('timeline-feed-updated',{detail:{generatedAt:incoming.generatedAt}}))}
  feedAppliedAt=Date.now();
 }catch(error){
  $('sync-status').textContent=S.feed?'更新暂不可用，已保留上次数据':'活动数据读取失败';
  showFeedNotice(S.feed ? '更新失败。当前显示的数据生成于 '+(Number.isFinite(Date.parse(S.feed.generatedAt))?fmt.format(new Date(S.feed.generatedAt)):'未知')+'。' : '读取活动失败，请检查网络后重试。',true);
  if(!S.feed)render();
 }
 finally{feedRefreshing=false;$('refresh').disabled=false;feedRetry.disabled=false}
}

setStatusFilter(S.status);
document.querySelectorAll("[data-status]").forEach(button=>button.onclick=()=>{setStatusFilter(button.dataset.status);saveTimelinePrefs();S.scroll=null;render()});$("game-filter").onchange=e=>{S.game=e.target.value;saveTimelinePrefs();S.scroll=null;render()};$("progress-filter").onchange=e=>{S.progressFilter=e.target.value;saveTimelinePrefs();S.scroll=null;render()};$("search").value=S.query;let searchTimer;$("search").oninput=e=>{S.query=e.target.value.trim().toLowerCase();clearTimeout(searchTimer);searchTimer=setTimeout(saveTimelinePrefs,250);render()};const followedControl=$("followed-only"),endingControl=$("ending-soon"),horizonControl=$("horizon-filter"),regionControl=$("region-filter"),sortControl=$("sort-mode");followedControl.checked=S.followedOnly;endingControl.checked=S.endingSoon;horizonControl.value=S.horizonDays?String(S.horizonDays):"all";regionControl.value=S.region;sortControl.value=S.sortMode;document.querySelectorAll("[data-view]").forEach(button=>{const active=button.dataset.view===S.view;button.setAttribute("aria-pressed",String(active));button.onclick=()=>{S.view=button.dataset.view;document.querySelectorAll("[data-view]").forEach(item=>item.setAttribute("aria-pressed",String(item===button)));saveTimelinePrefs();S.scroll=null;render()}});followedControl.onchange=()=>{S.followedOnly=followedControl.checked;saveTimelinePrefs();render()};endingControl.onchange=()=>{S.endingSoon=endingControl.checked;saveTimelinePrefs();render()};horizonControl.onchange=()=>{S.horizonDays=Number(horizonControl.value)||0;saveTimelinePrefs();render()};regionControl.onchange=()=>{S.region=regionControl.value;saveTimelinePrefs();render()};sortControl.onchange=()=>{S.sortMode=sortControl.value;saveTimelinePrefs();render()};$("refresh").onclick=refresh;$("choose-games").onclick=()=>picker();$("save-games").onclick=save;$("select-all").onclick=()=>document.querySelectorAll("#game-options input").forEach(x=>x.checked=true);refresh();setInterval(()=>refresh({background:true}),60000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh({background:true})});window.addEventListener("online",()=>refresh({background:true}));setInterval(()=>{if(Date.now()-feedAppliedAt>60000)refresh({background:true})},10000);setInterval(()=>S.feed&&render(),60000);
document.getElementById("admin-entry").addEventListener("dblclick",()=>location.assign(window.timelineSite?.opsPath("/admin/") || "/admin/"));

const orderButton=n("button","","游戏排序");orderButton.type="button";document.querySelector(".top-actions").append(orderButton);
const orderDialog=document.createElement("dialog");
orderDialog.className="theme-dialog order-dialog";
document.body.append(orderDialog);
let orderDraft=[],orderAtOpen=[];

function sameGameOrder(a,b){return a.length===b.length&&a.every((id,i)=>id===b[i])}

function normalizeGameOrder(){
 const games=S.feed.games;
 if(legacyGameOrder&&games.length){
  // V1 also persisted automatic ordering. Migrate only a different order
  // among games present in both the saved order and the current selection.
  const catalogIds=new Set(games.map(game=>game.id));
  const previous=legacyGameOrder.filter(id=>S.selected.has(id)&&catalogIds.has(id));
  const previousIds=new Set(previous);
  const catalogOrder=games.map(game=>game.id).filter(id=>previousIds.has(id));
  personalGameOrder=sameGameOrder(previous,catalogOrder)?[]:legacyGameOrder;
  legacyGameOrder=null;
  try{localStorage.setItem(PERSONAL_GAME_ORDER_KEY,JSON.stringify(personalGameOrder))}catch{}
 }
 const order=personalGameOrder?.length?personalGameOrder:pickerOrder;
 const next=window.orderGamePickerRows(games,order).map(game=>game.id);
 const changed=!sameGameOrder(gameOrder,next);
 gameOrder=next;
 return changed;
}

function saveGameOrder(){
 if(!sameGameOrder(orderDraft,orderAtOpen)){
  const editedIds=new Set(orderDraft);
  let index=0;
  personalGameOrder=gameOrder.map(id=>editedIds.has(id)?orderDraft[index++]:id);
  try{localStorage.setItem(PERSONAL_GAME_ORDER_KEY,JSON.stringify(personalGameOrder))}
  catch{alert("浏览器禁止保存，排序仅在本次访问有效")}
  normalizeGameOrder();
  render();
 }
 orderDialog.close();
}

function drawOrder(){
 orderDialog.replaceChildren();
 orderDialog.append(n("h2","","游戏分组排序"),n("p","","仅显示已选游戏。调整并保存后，将使用你的个人顺序。"));
 const list=n("div","order-list");
 orderDialog.append(list);
 if(!orderDraft.length)list.append(n("p","","暂无已选游戏，请先在“选择游戏”中勾选。"));
 for(const [i,id] of orderDraft.entries()){
  const row=n("div","order-row"),name=n("span","",S.feed.games.find(g=>g.id===id)?.name||id);
  row.append(name);
  for(const [label,delta] of [["上移",-1],["下移",1]]){
   const button=n("button","",label);
   button.type="button";
   button.disabled=i+delta<0||i+delta>=orderDraft.length;
   button.setAttribute("aria-label",name.textContent+label);
   button.onclick=()=>{
    [orderDraft[i],orderDraft[i+delta]]=[orderDraft[i+delta],orderDraft[i]];
    drawOrder();
   };
   row.append(button);
  }
  list.append(row);
 }
 const save=n("button","","保存排序"),cancel=n("button","","取消");
 save.onclick=saveGameOrder;
 cancel.onclick=()=>orderDialog.close();
 const actions=n("div","order-actions");
 actions.append(save,cancel);
 orderDialog.append(actions);
}

function openGameOrder(){
 if(!S.feed)return;
 const selectedIds=new Set(allowedGames().filter(g=>S.selected.has(g.id)).map(g=>g.id));
 orderAtOpen=gameOrder.filter(id=>selectedIds.has(id));
 orderDraft=[...orderAtOpen];
 drawOrder();
 if(!orderDialog.open)orderDialog.showModal();
}
orderButton.onclick=openGameOrder;

// Update text only; do not rebuild cards or move the timeline every second.
setInterval(()=>{if(document.hidden)return;document.querySelectorAll('[data-countdown-end]').forEach(el=>{el.textContent=(el.dataset.countdownPrefix||'')+remain(el.dataset.countdownEnd)})},1000);



// Game catalog acknowledgement is independent from the user's selected games.
(()=>{
 const seenKey='timeline-known-games-v115';let dialog=null,shown=[],readyAt=0,newVisitor=false;
 const releaseBaseline=["ys","nte","sr","zzz","ww","ak","end","ba-cn","ba-jp","ba-global","xtlr","infinitynikki","gf2","pgr","czn","bd2","nikke","hyrz","fgo","snowbreak","ap","sliver"];
 const read=()=>{try{const v=JSON.parse(localStorage.getItem(seenKey));return Array.isArray(v)?v:null}catch{return null}};
 const write=ids=>localStorage.setItem(seenKey,JSON.stringify([...new Set(ids)]));
 function check(){
  if(!S.feed||window.__PREVIEW_ORIGIN__)return;
  if(!readyAt){readyAt=Date.now()+1000;newVisitor=!$('game-modal').hidden;setTimeout(check,1000);return}
  if(Date.now()<readyAt)return;
  if(!$('game-modal').hidden)newVisitor=true;
  const ids=S.feed.games.map(g=>g.id);let prior=read();
  let existing=false;try{existing=Array.isArray(JSON.parse(localStorage.getItem(KEY)))}catch{}
  // The server release baseline preserves additions for returning browsers that were offline.
  if(newVisitor){try{write(ids)}catch{}return}
  if(!prior)prior=releaseBaseline;
  if(dialog?.open)return;
  const additions=S.feed.games.filter(g=>!prior.includes(g.id));if(!additions.length)return;
  if(!$('game-modal').hidden||document.querySelector('dialog[open]'))return;
  shown=additions.map(g=>g.id);dialog=document.createElement('dialog');dialog.className='game-picker game-update-dialog';
  dialog.append(n('h2','','游戏更新提醒'),n('p','','本网站新增以下游戏，如有需求可进行勾选，若无需求请点击关闭按钮'));
  const list=n('div','game-options');
  for(const g of additions){const label=n('label','game-choice'),input=n('input'),copy=n('span','game-choice-copy');input.type='checkbox';input.value=g.id;input.disabled=cnOnly&&window.timelineIsForeignGame(g);copy.append(n('strong','',g.name),n('small','',g.version?[g.version,g.versionName].filter(Boolean).join(' · '):'版本信息待更新'));label.append(input,icon(g),copy);list.append(label)}
  const message=n('p','picker-message'),actions=n('div','picker-actions'),saveButton=n('button','primary','保存并排序'),close=n('button','','关闭');saveButton.type=close.type='button';
  function finish(save){const picked=[...list.querySelectorAll('input:checked:not(:disabled)')].map(i=>i.value);if(save&&!picked.length){message.textContent='请勾选游戏，或点击关闭表示不选择。';return}
   const previous=new Set(S.selected);if(save)for(const id of picked)S.selected.add(id);
   try{if(save)localStorage.setItem(KEY,JSON.stringify([...S.selected]));write([...(read()||[]),...shown])}catch{S.selected=previous;message.textContent='浏览器无法保存，请允许本站存储后重试。';return}
   dialog.close();dialog.remove();dialog=null;if(save){enforceRegionSelection();normalizeGameOrder();render();window.dispatchEvent(new Event('timeline-preferences-changed'));openGameOrder()}
  }
  saveButton.onclick=()=>finish(true);close.onclick=()=>finish(false);dialog.addEventListener('cancel',e=>e.preventDefault());actions.append(saveButton,close);dialog.append(list,message,actions);document.body.append(dialog);dialog.showModal();
 }
 window.addEventListener('timeline-feed-updated',check);setInterval(check,2000);check();
})();
