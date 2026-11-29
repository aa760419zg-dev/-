-- 先執行 setup.sql 與 activity.sql，再執行本檔。可重跑，不改家庭文件與操作紀錄。
begin;
create table if not exists public.family_telegram_outbox (
 home_id uuid not null references public.family_homes(id) on delete cascade,
 job_key text not null,
 kind text not null check(kind in ('operation','daily')),
 payload jsonb not null,
 state text not null default 'pending' check(state in ('pending','sending','sent','uncertain','failed')),
 claim_token uuid,
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(home_id,job_key)
);
create index if not exists family_telegram_pending_idx on public.family_telegram_outbox(home_id,state,next_attempt_at,created_at);
alter table public.family_telegram_outbox enable row level security;
revoke all on public.family_telegram_outbox from public,anon,authenticated;
grant select,insert,update,delete on public.family_telegram_outbox to service_role;
grant select on public.family_homes to service_role;

create or replace function public.family_telegram_enqueue_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 -- 同一次 mutate 只通知 root；連動的帳本／寵物資料不另外洗版，歷史資料不回填。
 if coalesce(new.entry->>'systemMigration','false')='true' then return new; end if;
 if new.entry ? 'rootId' and new.entry->>'rootId'<>new.id then return new; end if;
 insert into public.family_telegram_outbox(home_id,job_key,kind,payload)
 values(new.home_id,'operation:'||coalesce(new.entry->>'groupId',new.id),'operation',
 jsonb_build_object('id',new.id,'name',new.entry->>'name','userId',new.entry->>'userId','summary',new.entry->>'summary','action',new.action,'area',new.area,'at',new.at))
 on conflict(home_id,job_key) do nothing;
 return new;
end $$;
revoke all on function public.family_telegram_enqueue_activity() from public,anon,authenticated;
drop trigger if exists family_telegram_activity on public.family_activity;
create trigger family_telegram_activity after insert on public.family_activity for each row execute function public.family_telegram_enqueue_activity();

create or replace function public.family_telegram_claim(target_home uuid, target_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.family_telegram_outbox%rowtype;
begin
 -- sending 超過兩分鐘代表工作程序可能已中止；送達不明時不自動重送。
 update public.family_telegram_outbox set state='uncertain',updated_at=now()
 where home_id=target_home and state='sending' and updated_at<now()-interval '2 minutes';
 select * into job from public.family_telegram_outbox
 where home_id=target_home and state='pending' and next_attempt_at<=now()
 and (target_key is null or job_key=target_key)
 order by created_at,job_key limit 1 for update skip locked;
 if not found then return null; end if;
 update public.family_telegram_outbox set state='sending',claim_token=gen_random_uuid(),attempts=attempts+1,updated_at=now()
 where home_id=job.home_id and job_key=job.job_key returning * into job;
 return to_jsonb(job);
end $$;
revoke all on function public.family_telegram_claim(uuid,text) from public,anon,authenticated;
grant execute on function public.family_telegram_claim(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
