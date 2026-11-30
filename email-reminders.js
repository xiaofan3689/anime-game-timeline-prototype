(()=>{
 const checkinPrefix='daily-checkin:';
 const reminderKey='timeline-reminder-preferences-v1',timelineKey='timeline-filter-view-v1',timelineSyncKey='timeline-sync-enabled-v144';
 let reminderPreferences={};try{reminderPreferences=JSON.parse(localStorage.getItem(reminderKey))||{}}catch{}
 const credentialKey='timeline-email-token-v1';let token='',active=false,timer,sending=false,dirty=false,revision=null,refreshRequired=false,verifying=false;
 const button=document.createElement('button');button.type='button';button.textContent='个人中心';document.querySelector('.top-actions').prepend(button);
 button.id='site-email-reminders';
 const dialog=document.createElement('dialog');dialog.className='email-dialog';
 dialog.innerHTML=`<form><h2>个人中心</h2><p>所选游戏、关注活动、完成记录和每日签到会保存到账号，可在其他设备恢复。每项活动最多发送一次提醒。</p><p id="email-current"></p><label>邮箱账号<input name="email" type="email" maxlength="254" required autocomplete="email"></label><button type="button" id="email-code">发送验证码</button><label>邮箱验证码<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label><section class="email-profile"><h3>按游戏设置邮件提醒</h3><p>关闭某款游戏或调整提前小时数，只影响该游戏。</p><div id="email-game-rules"></div></section><label class="email-timeline-sync"><input id="email-sync-timeline" type="checkbox"> 同步时间线筛选和显示偏好</label><p>其他设备验证同一邮箱后即可恢复账号数据；邮箱验证也用于切换账号。提醒按最近一次成功同步的设置运行。</p><p id="email-status" role="status" aria-live="polite"></p><div class="email-actions"><button type="button" id="email-stop">停止提醒</button><button type="button" id="email-close">关闭</button><button type="submit">验证并进入账号</button></div></form>`;
 document.body.append(dialog);const form=dialog.querySelector('form'),message=dialog.querySelector('#email-status'),current=dialog.querySelector('#email-current');
 function status(text){message.textContent=text;button.title=text}
 function credential(){if(token)return token;token=localStorage.getItem(credentialKey)||'';if(!/^[a-f0-9]{64}$/.test(token)){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem(credentialKey,token)}return token}
 async function api(action,extra={}){const r=await fetch('/api/email-reminders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:credential(),action,...extra})});const b=await r.json();if(b.conflict){restore(b,true);throw Error(b.error)}if(!r.ok)throw Error(b.error||'请求失败');return b}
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
  localStorage.setItem('anime-timeline-games-v1',JSON.stringify(b.games));
  localStorage.setItem('timeline-progress-v1',JSON.stringify(next));
  // Restore the shared game selection exactly; a browser-local CN filter cannot remove imported games.
  if(S.feed&&b.games.some(id=>window.timelineIsForeignGame?.(S.feed.games.find(g=>g.id===id)||{id}))){localStorage.setItem('timeline-cn-only-v1','false')}
  dialog.classList.add('email-refresh-only');
  current.textContent=`原邮箱：${b.email||form.elements.email.value}（${b.active?'提醒已开启':'提醒已停止'}）`;
  revision=b.revision;active=b.active;refreshRequired=true;dirty=false;clearTimeout(timer);
  status('已恢复个人中心数据，请刷新页面使所有区域同步。');
  let refresh=dialog.querySelector('#email-refresh');if(!refresh){refresh=document.createElement('button');refresh.id='email-refresh';refresh.type='button';refresh.textContent='刷新页面同步数据';refresh.onclick=()=>location.reload();form.append(refresh)}
  if(!dialog.open)dialog.showModal();
  requestAnimationFrame(()=>refresh.focus());
 }
 function renderProfile(){const root=dialog.querySelector('#email-game-rules');root.replaceChildren();for(const game of (S.feed?.games||[])){const row=document.createElement('div');row.className='email-game-rule';const label=document.createElement('label'),enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=reminderPreferences[game.id]?.enabled!==false;enabled.setAttribute('aria-label',`${game.name}邮件提醒`);label.append(enabled,document.createTextNode(game.name));const select=document.createElement('select');select.setAttribute('aria-label',`${game.name}提前提醒时间`);for(const hours of [6,12,24,48,72,168])select.add(new Option(hours<24?`${hours} 小时前`:`${hours/24} 天前`,String(hours)));select.value=String(reminderPreferences[game.id]?.hours||48);enabled.onchange=()=>{reminderPreferences={...reminderPreferences,[game.id]:{enabled:enabled.checked,hours:Number(select.value)}};saveReminderPreferences()};select.onchange=()=>{reminderPreferences={...reminderPreferences,[game.id]:{enabled:enabled.checked,hours:Number(select.value)}};saveReminderPreferences()};row.append(label,select);root.append(row)}dialog.querySelector('#email-sync-timeline').checked=localStorage.getItem(timelineSyncKey)==='true'}
 function saveReminderPreferences(){try{localStorage.setItem(reminderKey,JSON.stringify(reminderPreferences))}catch{}window.dispatchEvent(new Event('timeline-preferences-changed'))}
 async function load(){const b=await api('get');active=b.active;form.elements.email.value=b.email||b.pendingEmail||'';current.textContent=b.email?`账号：${b.email}（${active?'提醒已开启':'提醒已停止'}）`:'尚未设置账号';dialog.querySelector('#email-stop').disabled=!active;renderProfile();return b}
 button.onclick=async()=>{dialog.showModal();status('正在读取…');try{const b=await load();if(revision!==null&&b.revision!==revision)restore(b,true);if(!refreshRequired)status('可修改邮箱并验证，或关闭此窗口。')}catch(e){status(e.message)}};
 dialog.querySelector('#email-close').onclick=()=>dialog.close();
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
  const sameList=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  if(!sameList(local.games,remote.games)||!sameList(local.completed,remote.completed)||!sameList(local.followed,remote.followed||[])||JSON.stringify(local.reminderPreferences)!==JSON.stringify(remote.reminderPreferences||{})||JSON.stringify(local.timelinePreferences)!==JSON.stringify(remote.timelinePreferences||{})||
     JSON.stringify(allDates)!==JSON.stringify(local.checkins)){
   restore(remote,true);
   return;
  }
  if(JSON.stringify(allDates)!==JSON.stringify(serverDates))await sync();
 }
 initialize().catch(e=>status(e.message));
})();
