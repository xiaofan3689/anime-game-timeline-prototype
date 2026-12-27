function officialLinkVisible(highlight,now){return highlight&&new Date(now+8*3600000).getUTCHours()>=6}
function versionMilestoneTiming(g,now){
 const parse=value=>typeof value==="string"&&value.trim()?Date.parse(value):NaN;
 const cnDay=t=>Number.isFinite(t)?new Date(t+8*3600000).toISOString().slice(0,10):"";
 // A new preview can arrive before the previous cycle's deadline and recap are cleared.
 const at=parse(g.previewAt),deadline=parse(g.codesExpireAt);
 const hasPreview=Number.isFinite(at),staleDeadline=deadline<at;
 const anchor=hasPreview?at:deadline;
 const dates=[g.updateReferenceAt,g.versionNoticeAt,g.nextVersionAt].map(parse).filter(Number.isFinite).sort((a,b)=>a-b);
 const relevant=Number.isFinite(anchor)?dates.filter(t=>cnDay(t)>=cnDay(anchor)):dates;
 const update=relevant[0]??NaN;
 const updateDay=Number.isFinite(update)?Date.parse(cnDay(update)+"T00:00:00+08:00"):NaN;
 const highlight=now>=updateDay&&now<updateDay+86400000;
 const hidden=now>=updateDay+86400000;
 const recap=!hidden&&!staleDeadline&&(!hasPreview||now>=at)?url(g.previewRecapUrl):null;
 const liveEnd=hasPreview?Date.parse(cnDay(at)+"T22:00:00+08:00"):NaN;
 const showLive=hasPreview&&!hidden&&!highlight&&!recap&&(now<at||now<liveEnd);
 return {at,expiry:staleDeadline?NaN:deadline,update,highlight,hidden,recap,showLive};
}
function featuredMilestoneVisible(e){return e.featured&&S.selected.has(e.gameId)&&status(e)!=="ended"&&!window.activityDone(e.id,e)}
function milestoneImage(src,label){
 const img=document.createElement("img");
 img.alt=label;
 img.onerror=()=>{
  // site-navigation may have added a zoom button while the image was loading.
  const inspect=img.nextElementSibling;
  if(inspect?.classList.contains("image-inspect"))inspect.remove();
  img.replaceWith(n("div","image-fallback",label+" · 图片暂不可用"));
 };
 img.src=src;
 return img;
}
const milestones=document.createElement("section");milestones.id="version-events";milestones.className="smart-panel milestones";const smartPanel=document.getElementById("smart-panel");const dashboard=document.createElement("div");dashboard.className="event-dashboard";smartPanel.before(dashboard);dashboard.append(milestones,smartPanel);
function milestoneRender(){
 if(!S.feed)return;milestones.replaceChildren(n("h2","","版本大事件"));const now=Date.now();let count=0;
 for(const g of S.feed.games.filter(g=>S.selected.has(g.id))){
 const {at,expiry,update,highlight,hidden,recap,showLive}=versionMilestoneTiming(g,now);
 const genericGroups=(Array.isArray(g.codeGroups)?g.codeGroups:[]).map(group=>({codes:Array.isArray(group?.codes)?group.codes.filter(code=>typeof code==='string'&&code.trim()):[],expiresAt:Date.parse(group?.expiresAt)})).filter(group=>group.codes.length&&Number.isFinite(group.expiresAt));
 const activeGenericGroups=genericGroups.filter(group=>group.expiresAt>now);
 const codes=now>=at&&now<expiry&&Array.isArray(g.previewCodes)?g.previewCodes.filter(c=>typeof c==='string'&&c.trim()):[];
 const showUpdate=!hidden&&!codes.length&&!activeGenericGroups.length&&now>=expiry&&Number.isFinite(update);
 if(!highlight&&!showLive&&!recap&&!codes.length&&!activeGenericGroups.length&&!showUpdate)continue;
 const card=n("article","milestone-card");card.append(n("h3","",g.name));
 if(highlight){card.classList.add("update-today");card.append(n("strong","","今日版本更新"));const banner=url(g.previewBannerUrl),official=url(g.officialUrl);if(banner)card.append(milestoneImage(banner,g.name+"版本更新"))}
 if(showLive){const imgUrl=url(g.previewBannerUrl);if(imgUrl)card.append(milestoneImage(imgUrl,g.name+"版本前瞻"));card.append(n("p","",`前瞻直播：${fmt.format(new Date(at))}`));const live=url(g.previewUrl);if(live&&new URL(live).hostname==="live.bilibili.com"){const a=n("a","","前往 Bilibili 直播间 ↗");a.href=live;a.target="_blank";a.rel="noopener";card.append(a)}}
 if(recap){const link=n("a","official-game-link","观看版本前瞻回顾长图");link.href=recap;link.target="_blank";link.rel="noopener noreferrer";card.append(link)}
 if(codes.length){for(const code of codes){const row=n("div","code-row"),copy=n("button","","复制");copy.onclick=async()=>{try{await navigator.clipboard.writeText(code);copy.textContent="已复制"}catch{copy.textContent="请长按选择复制"}};const text=n("code","",code);row.append(text,copy);card.append(row)}card.append(n("p","",`兑换截止：${fmt.format(new Date(expiry))}`))}
 for(const [index,group] of activeGenericGroups.entries()){card.append(n("strong","",`通用兑换码组 ${index+1}`));for(const code of group.codes){const row=n("div","code-row"),copy=n("button","","复制");copy.onclick=async()=>{try{await navigator.clipboard.writeText(code);copy.textContent="已复制"}catch{copy.textContent="请长按选择复制"}};row.append(n("code","",code),copy);card.append(row)}card.append(n("p","",`兑换截止：${fmt.format(new Date(group.expiresAt))}`))}
 if(showUpdate){card.append(n("p","",`版本更新：${fmt.format(new Date(update))}${g.nextVersionEstimated&&!highlight?"（预计）":""}${Number.isFinite(Date.parse(g.preDownloadAt))&&now>=Date.parse(g.preDownloadAt)&&now<update?"（已开启预下载）":""}`));}
 if(highlight){const official=url(g.officialUrl);if(officialLinkVisible(highlight,now)&&official&&official.startsWith("https://")){const link=n("a","official-game-link","前往游戏官网");link.href=official;link.target="_blank";link.rel="noopener noreferrer";card.append(link)}}
 milestones.append(card);count++;
 }
 for(const e of S.feed.events.filter(featuredMilestoneVisible)){const card=n("article","milestone-card featured-event");card.append(n("h3","",e.title));const banner=url(e.imageUrl);if(banner)card.append(milestoneImage(banner,e.title+"活动 Banner"));card.append(n("p","",S.feed.games.find(g=>g.id===e.gameId)?.name||e.gameId));const star=n("button","",progress[e.id]?.star?"取消关注":"关注"),done=n("button","",progress[e.id]?.done?"恢复未完成":"标记完成"),detail=n("button","","查看详情");star.className="featured-follow";star.onclick=()=>smartUpdate(e.id,"star",!progress[e.id]?.star);done.onclick=()=>smartUpdate(e.id,"done",!progress[e.id]?.done);detail.onclick=()=>openActivity(e);const actions=n("div","featured-card-actions");actions.append(star,detail);if(e.dailyCheckin)actions.append(checkinButton(e));else if(!e.recurring)actions.append(done);const home=activityHome(e);if(home)actions.append(home);card.append(actions);milestones.append(card);count++}
 milestones.classList.toggle("milestones-empty",!count);if(!count)milestones.append(n("p","","暂无版本大事件"));
}
const beforeMilestoneRender=render;render=function(){beforeMilestoneRender();milestoneRender()};milestoneRender();
// v92: all milestone data comes from the authoritative feed handled by app.js.
