-- Disposable CI PostgreSQL only. No hosted writes.
begin;
create table auth.refresh_tokens(revoked boolean not null default false);
create table auth.oauth_clients(id uuid primary key);
delete from auth.sessions;
insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000004','mock-owner@example.invalid',now());
set local lalepro.owner_uuid='00000000-0000-4000-8000-000000000004';
\ir v055-owner-admission.sql
do $$ begin
 if (select count(*) from public.lp_learning)<>5 or (select count(*) from lalepro_private.pilot_members where enabled)<>3 or exists(select 1 from public.lp_sessions) or exists(select 1 from public.lp_review_events) then raise exception 'ADMISSION_BASELINE'; end if;
 if not exists(select 1 from public.lp_learning where owner_id='00000000-0000-4000-8000-000000000004' and collection_id='ES-CAFE-A1' and revision=0 and progress->>'note'='Personal learning') then raise exception 'OWNER_NOT_EMPTY'; end if;
end $$;
insert into auth.sessions(id,user_id) values('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000004');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated","aud":"authenticated","iss":"https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1","is_anonymous":"false","session_id":"00000000-0000-4000-8000-000000000004"}',true);
do $$ begin
 if (select count(*) from public.lp_learning)<>1 or (select progress->>'note' from public.lp_learning)<>'Personal learning' or (select count(*) from public.lp_settings_history)<>1 or exists(select 1 from public.lp_sessions) then raise exception 'OWNER_RLS'; end if;
 begin update public.lp_learning set revision=1;raise exception 'DIRECT_WRITE';exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into auth.sessions(id,user_id) values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated","iss":"https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1","is_anonymous":"false","session_id":"00000000-0000-4000-8000-000000000001"}',true);
do $$ begin if (select count(*) from public.lp_learning)<>2 or exists(select 1 from public.lp_learning where progress->>'note'='Personal learning') then raise exception 'QA_CAN_READ_OWNER'; end if;end $$;
reset role;
rollback;
select 'PASS personal owner-only empty profile, RLS, direct-write refusal';
