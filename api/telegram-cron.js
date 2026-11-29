import {timingSafeEqual} from 'node:crypto';
import {automaticMissing,deliveryClient,enqueueDaily,flushTelegram} from '../server/telegram-delivery.js';
export function cronAuthorized(header,secret){if(typeof secret!=='string'||secret.length<32)return false;const actual=Buffer.from(header||''),expected=Buffer.from('Bearer '+secret);return actual.length===expected.length&&timingSafeEqual(actual,expected);}
export function createTelegramCronHandler({env=process.env,makeClient=deliveryClient,enqueue=enqueueDaily,flush=flushTelegram,now=()=>new Date()}={}){return async(req,res)=>{
 const reply=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
 if(req.method!=='GET'){res.setHeader('Allow','GET');return reply(405,{error:'請使用 GET'});}
 if(!cronAuthorized(req.headers?.authorization,env.CRON_SECRET))return reply(401,{error:'排程驗證失敗'});
 if(automaticMissing(env).length||!env.TELEGRAM_HOME_ID||!/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN?.trim()||'')||! /^-\d+$/.test(env.TELEGRAM_CHAT_ID?.trim()||''))return reply(503,{error:'通知排程設定尚未完成'});
 try{const deadlineMs=Date.now()+50000,client=makeClient(env),key=await enqueue(client,env.TELEGRAM_HOME_ID,now());const daily=await flush({client,env,targetKey:key,maxJobs:1,deadlineMs});const operations=await flush({client,env,maxJobs:5,deadlineMs});return reply(200,{ok:true,daily,operations});}catch{return reply(503,{error:'通知佇列暫時無法使用，請確認已執行 telegram.sql 並稍後重試'});}
 };}
export default createTelegramCronHandler();
