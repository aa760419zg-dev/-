import {createClient} from '@supabase/supabase-js';
import {supabaseUrl} from '../public/config.js';
import {operationMessage,dailyTodoMessage} from '../public/telegram-model.js';
import {taipeiDate} from '../public/dates.js';
export const automaticVariables=['SUPABASE_SERVICE_ROLE_KEY','CRON_SECRET'];
export function automaticMissing(env){return automaticVariables.filter(key=>!env[key]?.trim());}
export function deliveryClient(env){if(!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('config');return createClient(supabaseUrl,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(5000)})}});}
export async function enqueueDaily(client,homeId,now=new Date()){
 const result=await client.from('family_homes').select('document').eq('id',homeId).single();if(result.error||!result.data)throw Error('family');
 const date=taipeiDate(now),job_key='daily:'+date,payload={text:dailyTodoMessage(result.data.document,now),date};
 const added=await client.from('family_telegram_outbox').upsert({home_id:homeId,job_key,kind:'daily',payload},{onConflict:'home_id,job_key',ignoreDuplicates:true});if(added.error)throw Error('queue');return job_key;
}
export async function flushTelegram({client,env,fetchImpl=globalThis.fetch,maxJobs=5,targetKey=null,deadlineMs=Infinity,now=()=>new Date()}){
 let sent=0,uncertain=0,failed=0;
 for(let i=0;i<maxJobs;i++){
 if(Date.now()>deadlineMs-18000)break;
 const claimed=await client.rpc('family_telegram_claim',{target_home:env.TELEGRAM_HOME_ID,target_key:targetKey});if(claimed.error)throw Error('queue');const job=claimed.data;if(!job)break;
 let state='uncertain',retryAt=now().toISOString();
 try{
 const text=job.kind==='daily'?job.payload.text:operationMessage(job.payload);
 const response=await fetchImpl('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN.trim()+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID.trim(),text,disable_web_page_preview:true})});
 const result=await response.json();if(response.ok&&result.ok===true)state='sent';else if(result.ok===false){const retryable=response.status===429||response.status>=500;state=retryable&&job.attempts<3?'pending':'failed';const delay=Math.max(300,Math.min(86400,Number(result.parameters?.retry_after)||300));retryAt=new Date(now().getTime()+delay*1000).toISOString();}
 }catch{/* Unknown delivery: never blindly resend after a timeout/network interruption. */}
 const updated=await client.from('family_telegram_outbox').update({state,next_attempt_at:retryAt,updated_at:now().toISOString()}).eq('home_id',env.TELEGRAM_HOME_ID).eq('job_key',job.job_key).eq('claim_token',job.claim_token).eq('state','sending').select('job_key');
 if(updated.error||updated.data?.length!==1)throw Error('delivery_state');
 if(state==='sent')sent++;else if(state==='uncertain')uncertain++;else failed++;
 }
 return {sent,uncertain,failed};
}
export async function automaticStatus(client,homeId,now=new Date()){const result=await client.from('family_telegram_outbox').select('state,updated_at').eq('home_id',homeId).in('state',['pending','sending','uncertain','failed']);if(result.error)throw Error('queue');const stale=r=>r.state==='sending'&&Date.parse(r.updated_at)<now.getTime()-120000;return {pending:result.data.filter(r=>r.state==='pending'||r.state==='sending'&&!stale(r)).length,uncertain:result.data.filter(r=>r.state==='uncertain'||stale(r)).length,failed:result.data.filter(r=>r.state==='failed').length};}
