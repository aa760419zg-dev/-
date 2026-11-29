import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const sql=name=>readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8');
async function auth(db,user){await db.exec('reset role');await db.query("select set_config('test.user',$1,false)",[user]);await db.exec('set role authenticated');}
const read=async db=>(await db.query('select public.family_read() as home')).rows[0].home;
const save=async(db,home,entries)=>(await db.query('select public.family_save($1,$2,$3) as revision',[home.revision,home.document,entries])).rows[0].revision;
const entry=(id,extra={})=>({id,at:new Date().toISOString(),userId:a,name:'虛構成員甲',action:'新增',area:'帳本',summary:'新增帳本：假商品',groupId:'group-1',rootId:'root',...extra});
test('Telegram SQL: audited save queues one root only; rollback, dedup, tenant isolation, atomic claims, privileged access and rerun',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${a}'),('${b}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('email',auth.uid()::text||'@example.com')$$;grant usage on schema auth to authenticated;`);
 await db.exec(await sql('setup'));await db.exec(await sql('activity'));await auth(db,a);let home=(await db.query('select public.family_create() as home')).rows[0].home;
 // Old entries deliberately exist before migration; enabling notifications never spams history.
 home.revision=await save(db,home,[entry('old',{rootId:'old',groupId:'old'})]);
 await db.exec('reset role');await db.exec(await sql('telegram'));await db.exec(await sql('telegram'));assert.equal((await db.query('select count(*)::int as n from public.family_telegram_outbox')).rows[0].n,0);
 await auth(db,a);home.revision=await save(db,home,[entry('child'),entry('root')]);await db.exec('reset role');let rows=(await db.query('select * from public.family_telegram_outbox')).rows;assert.equal(rows.length,1);assert.equal(rows[0].job_key,'operation:group-1');assert.equal(rows[0].payload.summary,'新增帳本：假商品');assert.equal(rows[0].payload.before,undefined);
 await auth(db,a);home.revision=await save(db,home,[entry('root')]);home.revision=await save(db,home,[]);home.revision=await save(db,home,[entry('migration',{groupId:'migration',rootId:'migration',systemMigration:true})]);
 const stale={...home,revision:home.revision-1};await assert.rejects(save(db,stale,[entry('bad',{rootId:'bad',groupId:'bad'})]),/資料已更新/);
 await assert.rejects(save(db,home,[entry('rollback',{rootId:'rollback',groupId:'rollback'}),{id:'invalid',at:'bad-date'}]),/日期無效/);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int as n from public.family_telegram_outbox')).rows[0].n,1);
 await auth(db,b);const other=(await db.query('select public.family_create() as home')).rows[0].home;await save(db,other,[entry('other-root',{rootId:'other-root',groupId:'other',userId:b})]);
 await assert.rejects(db.query('select * from public.family_telegram_outbox'),/permission denied/);await assert.rejects(db.query('select public.family_telegram_claim($1,null)',[home.id]),/permission denied/);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select public.family_telegram_claim($1,null)',[home.id]),/permission denied/);
 await db.exec('reset role;set role service_role');const results=await Promise.all([db.query('select public.family_telegram_claim($1,null) as job',[home.id]),db.query('select public.family_telegram_claim($1,null) as job',[home.id])]);const claimed=results.map(r=>r.rows[0].job).filter(Boolean);assert.equal(claimed.length,1);assert.equal(claimed[0].home_id,home.id);assert.equal(claimed[0].attempts,1);assert.ok(claimed[0].claim_token);
 // A worker dying after claim cannot safely retry the send: stale claims become uncertain.
 await db.query("update public.family_telegram_outbox set updated_at=now()-interval '3 minutes' where home_id=$1",[home.id]);assert.equal((await db.query('select public.family_telegram_claim($1,null) as job',[home.id])).rows[0].job,null);assert.equal((await db.query('select state from public.family_telegram_outbox where home_id=$1',[home.id])).rows[0].state,'uncertain');
 assert.equal((await db.query('select public.family_telegram_claim($1,null) as job',[other.id])).rows[0].job.home_id,other.id);
 // Daily idempotency persists across application/server restarts.
 await db.query("insert into public.family_telegram_outbox(home_id,job_key,kind,payload) values($1,'daily:2026-11-30','daily','{}') on conflict do nothing",[home.id]);await db.query("insert into public.family_telegram_outbox(home_id,job_key,kind,payload) values($1,'daily:2026-11-30','daily','{}') on conflict do nothing",[home.id]);const daily=(await db.query('select public.family_telegram_claim($1,$2) as job',[home.id,'daily:2026-11-30'])).rows[0].job;assert.equal(daily.kind,'daily');assert.equal((await db.query('select public.family_telegram_claim($1,$2) as job',[home.id,'daily:2026-11-30'])).rows[0].job,null);
 }finally{await db.close();}
});
