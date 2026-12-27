import {accountKey,stateOf} from '../../lib/email-session.js';
import {hash} from '../../lib/email-reminders.js';
import {requireMailConfig,sendMail} from '../../lib/resend-mail.js';
import {isVisitorFormOrigin} from '../../lib/public-form-origin.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const list=(x,max)=>Array.isArray(x)&&x.length<=max&&x.every(v=>typeof v==='string'&&v.length>0&&v.length<=160);
export async function onRequest({request,env}){
 if(request.method!=='POST')return json({error:'方法不支持'},405);
 if(!isVisitorFormOrigin(request,env))return json({error:'来源无效'},403);
 if(!env.APPLICATION_DB)return json({error:'邮件提醒数据库尚未配置'},503);
 try{
 const raw=await request.text();if(raw.length>100000)return json({error:'请求过大'},413);const b=JSON.parse(raw);
 if(!/^[a-f0-9]{64}$/.test(b.token||''))return json({error:'订阅凭证无效'},400);
 const db=env.APPLICATION_DB,rawKey=await hash(b.token),key=await accountKey(db,rawKey),now=Date.now();
 const verifyKey='verify:'+rawKey;
 let row=await db.prepare('SELECT * FROM email_subscriptions WHERE token_hash=?').bind(['request-code','confirm'].includes(b.action)?verifyKey:key).first();
 if(row && (row.email || b.action==='confirm') && !Object.hasOwn(row,'checkins')){
  return json({error:'当前邮件数据库缺少签到字段，请在 Pages 绑定的 D1 上执行 email-checkins-v120.sql'},503);
 }
 if(row && (row.email || b.action==='confirm') && !Object.hasOwn(row,'followed'))return json({error:'个人中心数据表尚未升级，请执行 scripts/personal-center-v144.sql'},503);
 if(b.action==='get')return json({email:row?.email||'',pendingEmail:row?.pending_email||'',active:!!row?.active,...(row?.email?stateOf(row):{})});
 if(b.action==='request-code'){
  try{requireMailConfig(env)}catch{return json({error:'提醒邮件服务尚未配置'},503);}
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
  if(email.length>254||!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email))return json({error:'请输入有效邮箱'},400);
  if(row&&now-row.code_sent<60000)return json({error:'请60秒后再试'},429);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  for(const [bucket,limit] of [[`ip:${await hash(ip)}:${Math.floor(now/3600000)}`,10],[`mail:${await hash(email)}:${Math.floor(now/3600000)}`,5],[`day:${Math.floor(now/86400000)}`,100]]){
   const r=await db.prepare('INSERT INTO email_rate_limits(bucket,count) VALUES (?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(bucket).first();if(r.count>limit)return json({error:'验证邮件发送频率已达上限，请稍后再试'},429);
  }
  const numbers=new Uint32Array(1);crypto.getRandomValues(numbers);const code=String(numbers[0]%1000000).padStart(6,'0');
  await db.prepare(`INSERT INTO email_subscriptions(token_hash,pending_email,code_hash,code_expires,code_sent,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET pending_email=excluded.pending_email,code_hash=excluded.code_hash,code_expires=excluded.code_expires,code_sent=excluded.code_sent,attempts=0`).bind(verifyKey,email,await hash(verifyKey+email+code),now+600000,now,now).run();
  try{await sendMail(env,`你的次元时刻邮件提醒验证码是：${code}\n10分钟内有效。只有在网站确认后才会注册或切换邮箱账号，原账号数据保留。若非本人操作，请忽略。`,email,'次元时刻：验证提醒邮箱')}catch{return json({error:'验证码未确认发送成功，请稍后重试'},502)}
  return json({ok:true});
 }
 if(!row)return json({error:'请先验证邮箱'},400);
 if(b.action==='stop'){await db.prepare('UPDATE email_subscriptions SET active=0,revision=revision+1,updated_at=? WHERE token_hash=?').bind(now,key).run();return json({ok:true})}
 if(!['confirm','sync'].includes(b.action))return json({error:'操作无效'},400);
 if(b.action==='sync'&&(!b.checkins||typeof b.checkins!=='object'||Array.isArray(b.checkins)||Object.keys(b.checkins).length>2000||Object.entries(b.checkins).some(([id,days])=>id.length>200||!Array.isArray(days)||days.length>366||days.some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)))))return json({error:'签到数据无效，请更新页面'},400);
 if(!list(b.games,100)||!list(b.completed,2000)||!list(b.followed||[],2000))return json({error:'游戏、关注或完成状态无效'},400);
 const validPrefs=x=>x&&typeof x==='object'&&!Array.isArray(x)&&JSON.stringify(x).length<=20000;
 if(['sync','confirm'].includes(b.action)&&(!validPrefs(b.timelinePreferences||{})||!validPrefs(b.reminderPreferences||{})))return json({error:'个人中心偏好设置无效'},400);
 if(['sync','confirm'].includes(b.action))for(const [gameId,pref] of Object.entries(b.reminderPreferences||{}))if(gameId.length>100||!pref||typeof pref!=='object'||typeof pref.enabled!=='boolean'||![6,12,24,48,72,168].includes(Number(pref.hours))||pref.channels&&(!['email','browser'].every(k=>pref.channels[k]===undefined||typeof pref.channels[k]==='boolean'))||pref.types&&(!['start','end','codes','stream','update'].every(k=>pref.types[k]===undefined||typeof pref.types[k]==='boolean')))return json({error:'游戏提醒规则无效，请更新页面'},400);
 if(b.action==='confirm'){
  if(!row.pending_email||row.code_expires<now||row.attempts>=5)return json({error:'验证码过期或次数已用完，请重新获取'},400);
  const attempt=await db.prepare('UPDATE email_subscriptions SET attempts=attempts+1 WHERE token_hash=? AND attempts<5 AND code_expires>=? RETURNING attempts').bind(verifyKey,now).first();
  if(!attempt||await hash(verifyKey+row.pending_email+String(b.code))!==row.code_hash)return json({error:'验证码错误'},400);
  // Claim OTP once, before linking this browser to an already verified account.
  const claimed=await db.prepare('UPDATE email_subscriptions SET code_hash=NULL WHERE token_hash=? AND code_hash=? AND code_expires>=?').bind(verifyKey,row.code_hash,now).run();
  if(!claimed.meta.changes)return json({error:'验证码已使用，请重新获取'},409);
  const existing=await db.prepare('SELECT * FROM email_subscriptions WHERE email=?').bind(row.pending_email).first();
  if(existing){
   await db.prepare('INSERT INTO email_sessions(token_hash,account_hash) VALUES (?,?) ON CONFLICT(token_hash) DO UPDATE SET account_hash=excluded.account_hash').bind(rawKey,existing.token_hash).run();
   await db.prepare('UPDATE email_subscriptions SET revision=revision+CASE WHEN active=1 THEN 0 ELSE 1 END,active=1,pending_email=NULL WHERE token_hash=?').bind(existing.token_hash).run();
   const restored=await db.prepare('SELECT * FROM email_subscriptions WHERE token_hash=?').bind(existing.token_hash).first();
   return json({ok:true,restored:true,...stateOf(restored)});
  }
  // A new email is a new account. Never mutate the previously signed-in account.
  const account=crypto.randomUUID();
  const games=[...new Set(b.games)],completed=[...new Set(b.completed)],followed=[...new Set(b.followed||[])],checkins=b.checkins||{},timelinePreferences=b.timelinePreferences||{},reminderPreferences=b.reminderPreferences||{};
  await db.batch([db.prepare('INSERT INTO email_subscriptions(token_hash,email,games,completed,followed,checkins,timeline_preferences,reminder_preferences,active,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?)').bind(account,row.pending_email,JSON.stringify(games),JSON.stringify(completed),JSON.stringify(followed),JSON.stringify(checkins),JSON.stringify(timelinePreferences),JSON.stringify(reminderPreferences),now),db.prepare('INSERT INTO email_sessions(token_hash,account_hash) VALUES (?,?) ON CONFLICT(token_hash) DO UPDATE SET account_hash=excluded.account_hash').bind(rawKey,account)]);
  return json({ok:true,newAccount:true,restored:false,games,completed,followed,checkins,timelinePreferences,reminderPreferences,active:true,revision:0});
 }else{
  if(!row.active)return json({error:'提醒已停止，请验证邮箱重新启用'},409);
  if(!Number.isInteger(b.revision))return json({error:'请刷新页面加载最新同步版本'},409);
  const dates=new Map(Object.entries(stateOf(row).checkins));
  for(const [id,days] of Object.entries(b.checkins)){
   dates.set(id,[...new Set([...(dates.get(id)||[]),...days])].sort().slice(-366));
  }
  const result=await db.prepare('UPDATE email_subscriptions SET games=?,completed=?,followed=?,checkins=?,timeline_preferences=?,reminder_preferences=?,revision=revision+1,updated_at=? WHERE token_hash=? AND active=1 AND revision=?').bind(JSON.stringify([...new Set(b.games)]),JSON.stringify([...new Set(b.completed)]),JSON.stringify([...new Set(b.followed||[])]),JSON.stringify(Object.fromEntries(dates)),JSON.stringify(b.timelinePreferences||{}),JSON.stringify(b.reminderPreferences||{}),now,key,b.revision).run();
  if(!result.meta.changes){const latest=await db.prepare('SELECT * FROM email_subscriptions WHERE token_hash=?').bind(key).first();return json({error:'其他浏览器已更新，已恢复最新状态，请刷新页面',conflict:true,...stateOf(latest)},409)}
  return json({ok:true,revision:b.revision+1});
 }
 return json({ok:true});
 }catch{return json({error:'邮件提醒处理失败，请稍后再试'},500)}
}
