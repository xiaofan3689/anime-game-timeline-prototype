(()=>{
 const checkinPrefix='daily-checkin:';
 const reminderKey='timeline-reminder-preferences-v1',timelineKey='timeline-filter-view-v1',timelineSyncKey='timeline-sync-enabled-v144';
 let reminderPreferences={};try{reminderPreferences=JSON.parse(localStorage.getItem(reminderKey))||{}}catch{}
 const credentialKey='timeline-email-token-v1';let token='',active=false,timer,sending=false,dirty=false,revision=null,refreshRequired=false,verifying=false;
 const button=document.createElement('button');button.type='button';button.textContent='个人中心';document.querySelector('.top-actions').prepend(button);
 button.id='site-email-reminders';
 const centerButton=document.createElement('button');centerButton.type='button';centerButton.textContent='提醒中心';centerButton.id='site-reminder-center';document.querySelector('.top-actions').prepend(centerButton);
 const center=document.createElement('dialog');
 center.className='email-dialog reminder-center';
 center.setAttribute('aria-labelledby','reminder-center-title');
 center.innerHTML=`
  <div class="reminder-center-content">
   <h2 id="reminder-center-title">个人提醒中心</h2>
   <p>按当前已选游戏列出近期事项。浏览器通知只在此页面打开时检查，不代表后台推送。</p>
   <button type="button" id="reminder-enable-browser">启用浏览器通知</button>
   <p id="reminder-center-status" role="status" aria-live="polite"></p>
   <button type="button" id="reminder-center-versions">查看版本与兑换码</button>
   <div id="reminder-items" tabindex="0" role="region" aria-label="近期提醒，可上下滚动"></div>
  </div>
  <div class="reminder-center-footer"><button type="button" id="reminder-center-close">关闭</button></div>`;
 document.body.append(center);
 center.querySelector('#reminder-center-versions').onclick=()=>{
  center.close();
  document.getElementById('version-events')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
 };
 const dialog=document.createElement('dialog');dialog.className='email-dialog email-account-dialog';
 dialog.setAttribute('aria-labelledby','email-account-title');
 dialog.innerHTML=`<form><div class="email-account-content"><h2 id="email-account-title">个人中心</h2><p>所选游戏、关注活动、完成记录和每日签到会保存到账号，可在其他设备恢复。</p><p id="email-current"></p><label>邮箱账号<input name="email" type="email" maxlength="254" required autocomplete="email"></label><button type="button" id="email-code">发送验证码</button><label>邮箱验证码<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label><section class="email-profile"><h3>游戏提醒设置</h3><label class="email-timeline-sync"><input id="email-unified-rules" type="checkbox"> 统一设置所有游戏</label><p id="email-rule-hint"></p><div id="email-game-rules"></div></section></div><div class="email-account-footer"><label class="email-timeline-sync"><input id="email-sync-timeline" type="checkbox"> 同步时间线筛选和显示偏好</label><p>其他设备验证同一邮箱后即可恢复账号数据；邮箱验证也用于切换账号。提醒按最近一次成功同步的设置运行。</p><p id="email-status" role="status" role="status" aria-live="polite"></p><div class="email-actions"><button type="button" id="email-stop">停止提醒</button><button type="button" id="email-close">关闭</button><button type="submit">验证并进入账号</button><button type="button" id="email-refresh" hidden>刷新页面同步数据</button></div></div></form>`;
 document.body.append(dialog);const form=dialog.querySelector('form'),message=dialog.querySelector('#email-status'),current=dialog.querySelector('#email-current');
 function status(text){message.textContent=text;button.title=text}
 function credential(){if(token)return token;token=localStorage.getItem(credentialKey)||'';if(!/^[a-f0-9]{64}$/.test(token)){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem(credentialKey,token)}return token}
 async function api(action,extra={}){const r=await fetch('/api/email-reminders',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:credential(),action,...extra})});const b=await r.json();if(b.conflict){restore(b,true);throw Error(b.error)}if(!r.ok)throw Error(b.error||'请求失败');return b}
 function newAccount(){sessionStorage.setItem('timeline-new-account','1');location.reload()}
 function checkins(){
  const result=Object.create(null);
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith(checkinPrefix))continue;
   try{const days=JSON.parse(localStorage.getItem(key));if(Array.isArray(days))result[key.slice(checkinPrefix.length)]=days}catch{}
  }
  return mergeCheckins(result);
 }
 function mergeCheckins(...sources){
  const dates=new Map();
  for(const source of sources){
   for(const [id,days] of Object.entries(source||{})){
    if(!id||id.length>200||!Array.isArray(days))continue;
    const set=dates.get(id)||new Set();
    for(const day of days)if(typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day))set.add(day);
    if(set.size)dates.set(id,set);
   }
  }
  return Object.fromEntries([...dates].sort(([a],[b])=>a.localeCompare(b)).map(([id,days])=>[id,[...days].sort().slice(-366)]));
 }
 function clearCheckins(){for(const k of Object.keys(localStorage))if(k.startsWith(checkinPrefix))localStorage.removeItem(k)}
 function snapshot(){if(!S.feed)throw Error('活动数据尚未加载，请稍后再试');let timelinePreferences={};try{if(localStorage.getItem(timelineSyncKey)==='true')timelinePreferences={enabled:true,...JSON.parse(localStorage.getItem(timelineKey)||'{}')}}catch{}return {checkins:checkins(),games:[...S.selected],completed:Object.keys(progress).filter(id=>window.activityDone(id)),followed:Object.keys(progress).filter(id=>progress[id]?.star),timelinePreferences,reminderPreferences}}
 function restore(b,keepLocalCheckins=false){
  if(!Array.isArray(b.games)||!Array.isArray(b.completed))return;
  const dates=mergeCheckins(b.checkins,keepLocalCheckins?checkins():null);
  clearCheckins();for(const [id,days] of Object.entries(dates))localStorage.setItem(checkinPrefix+id,JSON.stringify(days));
  const next=JSON.parse(localStorage.getItem('timeline-progress-v1')||'{}');
  for(const value of Object.values(next))if(value&&typeof value==='object')value.done=false;
  for(const id of b.completed)next[id]={...next[id],done:true};
  for(const value of Object.values(next))if(value&&typeof value==='object')value.star=false;
  for(const id of b.followed||[])next[id]={...next[id],star:true};
  reminderPreferences=b.reminderPreferences||{};localStorage.setItem(reminderKey,JSON.stringify(reminderPreferences));
  if(b.timelinePreferences?.enabled){const prefs={...b.timelinePreferences};delete prefs.enabled;localStorage.setItem(timelineKey,JSON.stringify(prefs));localStorage.setItem(timelineSyncKey,'true')}
  else localStorage.removeItem(timelineSyncKey);
  localStorage.setItem('anime-timeline-games-v1',JSON.stringify(b.games));
  localStorage.setItem('timeline-progress-v1',JSON.stringify(next));renderProfile();renderCenter();
  // Restore the shared game selection exactly; a browser-local CN filter cannot remove imported games.
  if(S.feed&&b.games.some(id=>window.timelineIsForeignGame?.(S.feed.games.find(g=>g.id===id)||{id}))){localStorage.setItem('timeline-cn-only-v1','false')}
  dialog.classList.add('email-refresh-only');
  current.textContent=`原邮箱：${b.email||form.elements.email.value}（${b.active?'提醒已开启':'提醒已停止'}）`;
  revision=b.revision;active=b.active;refreshRequired=true;dirty=false;clearTimeout(timer);
  status('已恢复个人中心数据，请刷新页面使所有区域同步。');
  const refresh=dialog.querySelector('#email-refresh');
  refresh.hidden=false;
  if(!dialog.open)dialog.showModal();
  requestAnimationFrame(()=>refresh.focus());
 }
 function sameIds(a,b){
  const left=new Set(a),right=new Set(b);
  return left.size===right.size&&[...left].every(id=>right.has(id));
 }
 function samePreferences(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&samePreferences(a[key],b[key]));
 }
 function needsRestore(local,remote){
  // The game picker drops retired IDs. Compare the server selection as this page can display it.
  const catalog=new Set(S.feed.games.map(game=>game.id));
  const availableGames=remote.games.filter(id=>catalog.has(id));
  // A recurring activity can have a stored completion flag while still needing check-ins.
  const completed=Object.keys(progress).filter(id=>progress[id]?.done);
  const remoteTimeline=remote.timelinePreferences?.enabled?remote.timelinePreferences:{};
  return !sameIds(local.games,availableGames)||!sameIds(completed,remote.completed)
   ||!sameIds(local.followed,remote.followed||[])
   ||!samePreferences(local.reminderPreferences,remote.reminderPreferences||{})
   ||!samePreferences(local.timelinePreferences,remoteTimeline);
 }
 const unifiedKey='timeline-unified-reminder-ui-v1';
 const unified=dialog.querySelector('#email-unified-rules');
 unified.checked=localStorage.getItem(unifiedKey)==='true';
 unified.onchange=()=>{
  localStorage.setItem(unifiedKey,String(unified.checked));
  renderProfile();
 };
 const reminderTypes=[
  ['start','活动开始前 1 小时'],['end','活动结束前'],['codes','兑换码过期前 24 小时'],
  ['stream','版本直播前 1 小时'],['update','新版本更新时间前 24 小时']
 ];
 function renderProfile(){
  const root=dialog.querySelector('#email-game-rules');
  const games=S.feed?.games||[];
  const expanded=new Set([...root.querySelectorAll('details[open]')].map(details=>details.dataset.gameId));
  root.replaceChildren();
  dialog.querySelector('#email-sync-timeline').checked=localStorage.getItem(timelineSyncKey)==='true';
  dialog.querySelector('#email-rule-hint').textContent=unified.checked
   ? '每项修改会应用到全部游戏。不同的现有设置会标为混合。'
   : '展开游戏以修改提醒。浏览器通知仅在此页面打开时检查。';
  if(!games.length){
   root.append(n('p','','正在等待游戏目录加载…'));
   return;
  }
  if(unified.checked){
   root.append(reminderRule(games,'全部游戏'));
   return;
  }
  for(const game of games){
   const details=n('details','email-rule-details');
   details.dataset.gameId=game.id;
   details.open=expanded.has(game.id);
   details.append(n('summary','',game.name),reminderRule([game],game.name));
   root.append(details);
  }
 }
 function reminderRule(games,title){
  const row=n('fieldset','email-game-rule');
  row.append(n('legend',unified.checked?'':'sr-only',title));
  const prefs=games.map(game=>reminderPreferences[game.id]||{});
  function savePreference(group,key,value){
   const next={...reminderPreferences};
   for(const [index,game] of games.entries()){
    const latest=next[game.id]||prefs[index];
    const pref={enabled:true,hours:48,...latest};
    if(group)pref[group]={...pref[group],[key]:value};
    else pref[key]=value;
    next[game.id]=pref;
   }
   reminderPreferences=next;
   saveReminderPreferences();
  }
  function checkbox(label,group,key,fallback){
   const states=prefs.map(pref=>(group?pref[group]?.[key]:pref[key])??fallback);
   const wrapper=n('label'),input=n('input');
   input.type='checkbox';
   input.indeterminate=states.some(value=>value!==states[0]);
   input.checked=!input.indeterminate&&states[0];
   input.onchange=()=>savePreference(group,key,input.checked);
   wrapper.append(input,document.createTextNode(label));
   return wrapper;
  }
  row.append(checkbox('启用提醒',null,'enabled',true));
  const channels=n('div','reminder-channels');
  channels.append(checkbox('邮件','channels','email',true),checkbox('浏览器通知','channels','browser',false));
  row.append(channels);
  for(const [key,label] of reminderTypes)row.append(checkbox(label,'types',key,key==='end'));
  const select=n('select');
  select.setAttribute('aria-label',title+'活动结束提前提醒时间');
  const hoursList=[6,12,24,48,72,168];
  const hours=prefs.map(pref=>hoursList.includes(Number(pref.hours))?Number(pref.hours):48);
  if(hours.some(value=>value!==hours[0])){
   const mixed=new Option('混合设置','');mixed.disabled=true;select.add(mixed);
  }
  for(const value of hoursList)select.add(new Option(value<24?value+' 小时前':value/24+' 天前',String(value)));
  select.value=select.options[0].value===''?'':String(hours[0]);
  select.onchange=()=>savePreference(null,'hours',Number(select.value));
  row.append(document.createTextNode('活动结束提醒提前时间'),select);
  return row;
 }
 function saveReminderPreferences(){try{localStorage.setItem(reminderKey,JSON.stringify(reminderPreferences))}catch{}window.dispatchEvent(new Event('timeline-preferences-changed'))}

 const centerStatus=center.querySelector('#reminder-center-status'),items=center.querySelector('#reminder-items');
 const reminderViewport=new ResizeObserver(()=>{
  const first=items.firstElementChild,last=items.children[2];
  if(first&&last&&center.open){
   const height=Math.ceil(last.getBoundingClientRect().bottom-first.getBoundingClientRect().top);
   items.style.setProperty('--reminder-list-height',`${height}px`);
  }
 });
 center.addEventListener('close',()=>reminderViewport.disconnect());
 function dueItems(){const now=Date.now(),out=[],selected=S.selected||new Set();for(const game of (S.feed?.games||[])){if(!selected.has(game.id))continue;for(const [type,field,title,lead] of [['codes','codesExpireAt','兑换码过期',7*86400000],['stream','previewAt','版本直播',7*86400000],['update','nextVersionAt','新版本更新时间',30*86400000]]){const at=Date.parse(game[field]);if(type==='codes'&&!(Array.isArray(game.previewCodes)&&game.previewCodes.some(code=>typeof code==='string'&&code.trim())))continue;if(Number.isFinite(at)&&at>now&&at<=now+lead)out.push({game,title,at,key:`${type}:${game.id}`})}}for(const event of (S.feed?.events||[])){if(!selected.has(event.gameId)||event.hidden||event.disabled)continue;const game=S.feed.games.find(g=>g.id===event.gameId);for(const [field,title] of [['startAt','活动开始'],['endAt','活动结束']]){const at=Date.parse(event[field]);if(Number.isFinite(at)&&at>now&&at<=now+7*86400000)out.push({game,title:`${title} · ${event.title}`,at,key:`${field}:${event.id}`,event})}}return out.sort((a,b)=>a.at-b.at)}
 function renderCenter(){items.replaceChildren();const list=dueItems();for(const item of list){const row=document.createElement('article');row.className='reminder-item';const strong=document.createElement('strong');strong.textContent=item.title;const p=document.createElement('p');p.textContent=`${item.game?.name||item.game?.id||''} · ${new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(item.at)}`;row.append(strong,p);if(item.event){const open=document.createElement('button');open.type='button';open.textContent='查看活动';open.onclick=()=>{center.close();window.openActivity?.(item.event)};row.append(open)}items.append(row)}if(!list.length)items.textContent='所选游戏未来 7 天内没有活动或数据源提供的提醒事项。'}
 centerButton.onclick=()=>{
  renderCenter();
  items.style.removeProperty('--reminder-list-height');
  center.showModal();
  items.scrollTop=0;
  if(items.children.length>3)for(const row of [...items.children].slice(0,3))reminderViewport.observe(row);
 };
 center.querySelector('#reminder-center-close').onclick=()=>center.close();center.querySelector('#reminder-enable-browser').onclick=async()=>{if(!('Notification'in window)){centerStatus.textContent='此浏览器不支持通知。';return}try{const permission=await Notification.requestPermission();centerStatus.textContent=permission==='granted'?'浏览器通知已获准。请在个人中心按游戏启用通知类型。':`浏览器通知权限：${permission}` }catch{centerStatus.textContent='无法请求浏览器通知权限。'}};
 function checkBrowserReminders(){if(document.hidden||!('Notification'in window)||Notification.permission!=='granted')return;const now=Date.now(),sentKey='timeline-browser-reminders-v1';let sent={};try{sent=JSON.parse(localStorage.getItem(sentKey))||{}}catch{}let changed=false;for(const game of S.feed?.games||[]){if(!S.selected.has(game.id))continue;const pref=reminderPreferences[game.id]||{};if(pref.enabled===false||pref.channels?.browser===false)continue;for(const [type,field,lead] of [['update','nextVersionAt',24],['codes','codesExpireAt',24],['stream','previewAt',1]]){const at=Date.parse(game[field]),key=`${type}:${game.id}:${at}`;if(pref.types?.[type]!==true||!Number.isFinite(at)||at<=now||at>now+lead*3600000||sent[key])continue;new Notification(`${game.name} · ${type==='codes'?'兑换码即将过期':type==='stream'?'版本直播即将开始':'新版本即将更新'}`,{body:new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(at)});sent[key]=now;changed=true}}for(const event of S.feed?.events||[]){if(!S.selected.has(event.gameId)||event.hidden||event.disabled||window.activityDone?.(event.id,event))continue;const game=S.feed.games.find(g=>g.id===event.gameId),pref=reminderPreferences[event.gameId]||{};if(pref.enabled===false||pref.channels?.browser===false)continue;for(const [type,field,lead,label] of [['start','startAt',1,'即将开始'],['end','endAt',Number(pref.hours)||48,'即将结束']]){const at=Date.parse(event[field]),key=`${type}:${event.id}:${at}`;if(pref.types?.[type]!==true||!Number.isFinite(at)||at<=now||at>now+lead*3600000||sent[key])continue;new Notification(`${game?.name||event.gameId} · ${event.title}`,{body:`活动${label}：${new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(at)}`});sent[key]=now;changed=true}}if(changed){try{localStorage.setItem(sentKey,JSON.stringify(sent))}catch{}}}
 setInterval(checkBrowserReminders,60000);
 window.addEventListener('timeline-feed-updated',()=>{
  renderCenter();
  if(dialog.open&&!dialog.querySelector('.email-game-rule'))renderProfile();
 });
 window.addEventListener('timeline-preferences-changed',renderCenter);
 async function load(){const b=await api('get');active=b.active;form.elements.email.value=b.email||b.pendingEmail||'';current.textContent=b.email?`账号：${b.email}（${active?'提醒已开启':'提醒已停止'}）`:'尚未设置账号';dialog.querySelector('#email-stop').disabled=!active;renderProfile();return b}
 button.onclick=async()=>{dialog.showModal();status('正在读取…');try{const b=await load();if(revision!==null&&b.revision!==revision)restore(b,true);if(!refreshRequired)status('可修改邮箱并验证，或关闭此窗口。')}catch(e){status(e.message)}};
 dialog.querySelector('#email-close').onclick=()=>dialog.close();
 dialog.querySelector('#email-refresh').onclick=()=>location.reload();
 dialog.addEventListener('close',()=>{
  for(const details of dialog.querySelectorAll('.email-rule-details[open]'))details.open=false;
 });
 dialog.querySelector('#email-sync-timeline').onchange=()=>{try{localStorage.setItem(timelineSyncKey,String(dialog.querySelector('#email-sync-timeline').checked))}catch{}window.dispatchEvent(new Event('timeline-preferences-changed'))};
 dialog.querySelector('#email-code').onclick=async e=>{if(!form.elements.email.reportValidity())return;const b=e.currentTarget;b.disabled=true;try{await api('request-code',{email:form.elements.email.value});status('验证码已交给邮件服务器，请查收，10分钟内有效。')}catch(e){status(e.message)}finally{b.disabled=false}};
 form.onsubmit=async e=>{e.preventDefault();if(refreshRequired){status('请先刷新页面再操作');return}const submit=form.querySelector('[type=submit]');submit.disabled=true;verifying=true;clearTimeout(timer);try{while(sending)await new Promise(r=>setTimeout(r,50));const b=await api('confirm',{code:form.elements.code.value,...snapshot()});active=true;revision=b.revision;form.elements.code.value='';if(b.newAccount){newAccount();return}else if(b.restored){restore(b)}else{await load();status('邮箱已保存，提醒已开启。游戏与完成状态已同步。')}}catch(e){status(e.message)}finally{verifying=false;submit.disabled=false}};
 dialog.querySelector('#email-stop').onclick=async()=>{try{await api('stop');active=false;await load();status('已停止提醒。已保存的邮箱可查看；重新启用需验证。')}catch(e){status(e.message)}};
 async function sync(){if(!active||!Number.isInteger(revision)||refreshRequired||verifying)return;dirty=true;if(sending)return;sending=true;try{while(dirty&&active){dirty=false;const result=await api('sync',{...snapshot(),revision});revision=result.revision;status('游戏选择、完成状态和签到记录已同步')}}catch(e){dirty=!refreshRequired;status('状态同步失败：'+e.message+'；服务器暂按上次状态提醒。');clearTimeout(timer);if(!refreshRequired)timer=setTimeout(sync,30000)}finally{sending=false}}
 window.addEventListener('timeline-preferences-changed',()=>{clearTimeout(timer);timer=setTimeout(sync,300)});
 async function pull(){if(refreshRequired||verifying||sending||dirty||!active)return;try{const b=await load();if(b.revision!==revision)restore(b,true)}catch(e){status(e.message)}}
 window.addEventListener('online',pull);window.addEventListener('focus',pull);setInterval(pull,30000);
 window.addEventListener('storage',e=>{if(['anime-timeline-games-v1','timeline-progress-v1'].includes(e.key))location.reload()});
 // Keep unsent check-ins when the same signed-in browser refreshes or reconnects.
 async function initialize(){
  if(!localStorage.getItem(credentialKey))return;
  const remote=await load();
  revision=remote.revision;
  if(!remote.active||!Array.isArray(remote.games)||!Array.isArray(remote.completed))return;
  for(let attempt=0;!S.feed&&attempt<120;attempt++)await new Promise(resolve=>setTimeout(resolve,500));
  if(!S.feed||refreshRequired||verifying||sending||revision!==remote.revision)return;
  if(sessionStorage.getItem('timeline-new-account')){
   sessionStorage.removeItem('timeline-new-account');
   status('新邮箱账号已建立，已将此设备现有的游戏选择、关注和进度迁入账号。');
   return;
  }
  const local=snapshot();
  const serverDates=mergeCheckins(remote.checkins);
  const allDates=mergeCheckins(local.checkins,serverDates);
  if(needsRestore(local,remote)||JSON.stringify(allDates)!==JSON.stringify(local.checkins)){
   restore(remote,true);
   return;
  }
  if(JSON.stringify(allDates)!==JSON.stringify(serverDates))await sync();
 }
 initialize().catch(e=>status(e.message));
})();
