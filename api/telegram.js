import {automaticMissing,deliveryClient,flushTelegram,automaticStatus} from '../server/telegram-delivery.js';
import {createClient} from '@supabase/supabase-js';
import {supabaseUrl,supabaseKey} from '../public/config.js';
// Read the family with the caller's own token: no service-role key or client-supplied destination.
async function authenticate(token){
 const client=createClient(supabaseUrl,supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:'Bearer '+token},fetch:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(5000)})}});
 const {data,error}=await client.auth.getUser(token);if(error||!data.user)return null;
 const result=await client.rpc('family_read');if(result.error)throw Error('family');
 return {userId:data.user.id,home:result.data};
}
async function readBody(req){if(req.body!==undefined){const text=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(Buffer.byteLength(text)>1024)throw Error('body');return JSON.parse(text);}let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>1024)throw Error('body');}return JSON.parse(text);}
export function createTelegramHandler({env=process.env,fetchImpl=globalThis.fetch,authenticateToken=authenticate,now=Date.now,cooldownMs=60000,makeClient=deliveryClient,flush=flushTelegram,queueStatus=automaticStatus}={}){
 // Test sends have a per-instance cooldown. Audited operations use the durable outbox.
 const lastSent=new Map();
 return async(req,res)=>{
 const reply=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
 if(req.method!=='POST'){res.setHeader('Allow','POST');return reply(405,{error:'請使用 POST'});}
 const match=/^Bearer\s+(\S+)$/i.exec(req.headers?.authorization||'');if(!match)return reply(401,{error:'請先登入家庭 App'});
 let identity;try{identity=await authenticateToken(match[1]);}catch{return reply(503,{error:'暫時無法確認家庭，請稍後再試'});}if(!identity)return reply(401,{error:'登入已過期，請重新登入'});
 if(!identity.home?.id||!identity.home.document?.members?.some(m=>m.userId===identity.userId))return reply(403,{error:'請先加入家庭'});
 let body;try{body=await readBody(req);if(!body||!['status','test','operations'].includes(body.action)||Object.keys(body).some(k=>k!=='action'))throw Error();}catch{return reply(400,{error:'通知請求格式不正確'});}
 const missing=['TELEGRAM_BOT_TOKEN','TELEGRAM_CHAT_ID','TELEGRAM_HOME_ID'].filter(key=>!env[key]?.trim());
 if(missing.length)return reply(200,{configured:false,missing});
 if(env.TELEGRAM_HOME_ID.trim()!==identity.home.id)return reply(403,{error:'這個通知群尚未開放給目前家庭，請確認 TELEGRAM_HOME_ID'});
 if(!/^-\d+$/.test(env.TELEGRAM_CHAT_ID.trim())||!/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN.trim()))return reply(503,{error:'通知設定格式不正確，請確認 Vercel 的機器人密碼與群組編號'});
 if(body.action==='status'||body.action==='operations'){
 const missingAutomatic=automaticMissing(env);if(missingAutomatic.length||env.CRON_SECRET?.length<32)return reply(200,{configured:true,automatic:false,missingAutomatic:missingAutomatic.length?missingAutomatic:['CRON_SECRET']});
 try{const client=makeClient(env);if(body.action==='operations')return reply(200,{configured:true,automatic:true,...await flush({client,env,maxJobs:2})});return reply(200,{configured:true,automatic:true,schedule:'Asia/Taipei 00:00',...await queueStatus(client,identity.home.id)});}catch{return reply(503,{error:'測試連線可用，但自動通知尚未就緒；請確認已執行 telegram.sql 與伺服器設定'});}
 }
 const homeId=identity.home.id,time=now();if(lastSent.has(homeId)&&time-lastSent.get(homeId)<cooldownMs){res.setHeader('Retry-After',String(Math.ceil((cooldownMs-(time-lastSent.get(homeId)))/1000)));return reply(429,{error:'剛剛已送出測試，請等一分鐘再試'});}
 lastSent.set(homeId,time);if(lastSent.size>1000)for(const [key,at]of lastSent)if(time-at>=cooldownMs)lastSent.delete(key);
 try{const response=await fetchImpl('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN.trim()+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID.trim(),text:'🏠 我們家的通知連線成功！\n這是一則測試訊息。之後會在這個群組接收家庭 App 的提醒。\n自動提醒是否已啟用，請在 App 的「檢查連線設定」確認。',disable_web_page_preview:true})});const result=await response.json();if(!response.ok||result.ok!==true)return reply(502,{error:'Telegram 沒有接受訊息，請確認機器人已加入群組、可傳訊息，且 Token 與群組編號正確'});return reply(200,{sent:true});}catch{return reply(502,{error:'通知暫時送不出去，請稍後再試；請先查看群組，避免重複發送'});}
 };
}
export default createTelegramHandler();
