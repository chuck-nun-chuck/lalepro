-- t5 acceptance. Disposable PostgreSQL only; synthetic identities.
-- Chain: qa/v050-mock-auth.sql, v044f3_schema.sql, v044f31_seed.sql, v050_settings_candidate.sql,
-- v080_agent_access.sql, then this file.
\set ON_ERROR_STOP on
begin;

-- AC-1: table shape, no rows shipped by the migration, no client privileges.
do $test$
declare t regclass:=to_regclass('lalepro_private.agent_clients'); r text; p text;
begin
 if t is null then raise exception 'AC-1: lalepro_private.agent_clients does not exist'; end if;
 if (select count(*) from pg_attribute a where a.attrelid=t and not a.attisdropped
     and (a.attname::text,a.atttypid::regtype::text,a.attnotnull) in (('client_id','uuid',true),('label','text',true),('enabled','boolean',true)))<>3
 then raise exception 'AC-1: expected client_id uuid, label text not null, enabled boolean not null'; end if;
 if (select array_agg(a.attname::text) from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey)
     where i.indrelid=t and i.indisprimary) is distinct from array['client_id'] then raise exception 'AC-1: primary key must be client_id'; end if;
 if (select count(*) from lalepro_private.agent_clients)<>0 then raise exception 'AC-1: migration must not insert rows'; end if;
 foreach r in array array['anon','authenticated'] loop
  foreach p in array array['select','insert','update','delete'] loop
   if has_table_privilege(r,t,p) then raise exception 'AC-1: % has % on agent_clients',r,p; end if;
  end loop;
 end loop;
end $test$;

-- AC-13: signatures, security definer, empty search_path, grants.
do $test$
declare f record; p pg_proc%rowtype;
begin
 for f in select * from (values ('lalepro_private.pilot_access()','boolean'),
   ('lalepro_private.change_learning_settings(bigint,integer,jsonb)','jsonb')) v(sig,ret) loop
  select * into strict p from pg_proc where oid=f.sig::regprocedure;
  if p.prorettype::regtype::text<>f.ret then raise exception 'AC-13: % must return %',f.sig,f.ret; end if;
  if not p.prosecdef then raise exception 'AC-13: % must be security definer',f.sig; end if;
  if not coalesce('search_path=""'=any(p.proconfig),false) then raise exception 'AC-13: % must set search_path to empty',f.sig; end if;
  if not has_function_privilege('authenticated',p.oid,'execute') then raise exception 'AC-13: authenticated cannot execute %',f.sig; end if;
  if has_function_privilege('anon',p.oid,'execute') then raise exception 'AC-13: anon can execute %',f.sig; end if;
 end loop;
end $test$;

-- C1, C2 enabled; C3 disabled (by default value); C4 is absent from the list.
insert into lalepro_private.agent_clients(client_id,label,enabled) values
('c1c1c1c1-0000-4000-8000-000000000001','synthetic C1',true),
('c2c2c2c2-0000-4000-8000-000000000002','synthetic C2',true);
insert into lalepro_private.agent_clients(client_id,label) values
('c3c3c3c3-0000-4000-8000-000000000003','synthetic C3');
do $test$ begin
 if (select enabled from lalepro_private.agent_clients where client_id='c3c3c3c3-0000-4000-8000-000000000003') is distinct from false
 then raise exception 'AC-1: enabled must default to false'; end if;
end $test$;

-- OAuth sessions. App sessions (id = user id, no client) come from mock-auth.
insert into auth.sessions(id,user_id,oauth_client_id) values
('a1a1a1a1-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001'),
('a1a1a1a1-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','c3c3c3c3-0000-4000-8000-000000000003'),
('a1a1a1a1-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','c4c4c4c4-0000-4000-8000-000000000004'),
('a1a1a1a1-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001'),
('a3a3a3a3-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','c1c1c1c1-0000-4000-8000-000000000001');

-- Synthetic profile for the settings RPC: it only accepts ES-CAFE-A1 version 2.
insert into public.lp_collections values ('ES-CAFE-A1',2,'{"schema_version":1,"collection_id":"ES-CAFE-A1","title":"synthetic","topics":[{"id":"syn","title":"Synthetic","parent":"dev"}],"cards":[{"id":"SYN-001","language":"es","level":"A1","topics":["syn"]}]}'::jsonb);
insert into public.lp_learning(owner_id,collection_id,catalog_version,settings,progress) values
('00000000-0000-4000-8000-000000000001','ES-CAFE-A1',2,
 '{"schema_version":1,"language":"es","translation_language":"ru","region":"ES","timezone":"Europe/Madrid","level":"A1","topic_ids":["syn"],"cards_per_session":20,"new_cards_percent":30,"direction":"mixed","show_examples":true,"adaptive_load":true,"ratings":["unknown","hard","known"],"interval_days":[1,3,7,14,30,60,120],"remedial_reserve_percent":20,"max_remedial_per_card":1,"enabled_modules":["flashcards"],"schedule_enabled":false,"revision":0}'::jsonb,
 '{"schema_version":1,"revision":0,"collection_id":"ES-CAFE-A1","states":{},"review_log":[],"sessions":[]}'::jsonb);

-- Claims of a correct token; p_client adds client_id, p_over replaces single claims.
create function pg_temp.login(p_sub text,p_session text,p_client text default null,p_over jsonb default '{}')
returns void language plpgsql as $f$
begin
 perform set_config('request.jwt.claims',(
  jsonb_build_object('sub',p_sub,'session_id',p_session,'role','authenticated','aud','authenticated',
   'iss','https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1','is_anonymous',false)
  || case when p_client is null then '{}'::jsonb else jsonb_build_object('client_id',p_client) end
  || p_over)::text,true);
end $f$;

create function pg_temp.assert_denied(p_case text) returns void language plpgsql as $f$
declare allowed boolean; n bigint; msg text:='no error'; code text;
begin
 allowed:=lalepro_private.pilot_access();
 if allowed is distinct from false then raise exception '%: pilot_access() = %, expected false',p_case,allowed; end if;
 select count(*) into n from public.lp_learning;
 if n<>0 then raise exception '%: lp_learning returned % rows',p_case,n; end if;
 begin
  perform public.lp_commit_session('DEV-041',1,0,'{"session_id":"t5-denied","date":"2026-12-09","base_revision":0,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"}]}'::jsonb,null);
 exception when others then msg:=sqlerrm; code:=sqlstate;
 end;
 if msg<>'PILOT_ACCESS_DENIED' or code is distinct from '42501' then raise exception '%: commit gave % (%), expected PILOT_ACCESS_DENIED (42501)',p_case,msg,code; end if;
end $f$;

-- Read access, then one valid first-pass commit of p_card on the current revision.
create function pg_temp.assert_reads_and_commits(p_case text,p_sid text,p_card text) returns void language plpgsql as $f$
declare rev bigint; r jsonb; u uuid:='00000000-0000-4000-8000-000000000001';
begin
 if lalepro_private.pilot_access() is distinct from true then raise exception '%: pilot_access() is not true',p_case; end if;
 if (select count(*) from public.lp_learning)<1 or exists(select 1 from public.lp_learning where owner_id<>u)
 then raise exception '%: lp_learning must return only rows of U1, at least one',p_case; end if;
 select revision into strict rev from public.lp_learning where collection_id='DEV-041';
 r:=public.lp_commit_session('DEV-041',1,0,jsonb_build_object('session_id',p_sid,'date','2026-12-09','base_revision',rev,
   'events',jsonb_build_array(jsonb_build_object('card_id',p_card,'direction','es-ru','pass',1,'rating','known'))),null);
 if r->>'status' is distinct from 'applied' then raise exception '%: commit status %',p_case,r->>'status'; end if;
 if (select revision from public.lp_learning where collection_id='DEV-041') is distinct from rev+1
 then raise exception '%: DEV-041 revision did not grow by 1',p_case; end if;
 if (select count(*) from public.lp_sessions where owner_id=u and session_id=p_sid)<>1
 then raise exception '%: no lp_sessions row for %',p_case,p_sid; end if;
end $f$;

set local role authenticated;

-- AC-2 and AC-3: application session of U1.
select pg_temp.login('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001');
do $test$ begin
 begin
  perform * from lalepro_private.agent_clients;
  raise exception 'AC-2: authenticated can select from agent_clients';
 exception when insufficient_privilege then null;
 end;
end $test$;
select pg_temp.assert_reads_and_commits('AC-3','t5-app','DEV-001');

-- AC-4: agent session U1/C1. DEV-002 es-ru is in the plan after the DEV-001 commit.
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001');
select pg_temp.assert_reads_and_commits('AC-4','t5-agent','DEV-002');

-- AC-5: the patch is a real change here (show_examples true -> false), so only the denial can stop it.
do $test$
declare msg text:='no error'; code text;
begin
 begin
  perform public.lp_change_learning_settings(0,0,'{"level":"A1","topic_ids":["syn"],"cards_per_session":20,"new_cards_percent":30,"direction":"mixed","show_examples":false,"adaptive_load":true}'::jsonb);
 exception when others then msg:=sqlerrm; code:=sqlstate;
 end;
 if msg<>'AGENT_SETTINGS_DENIED' or code is distinct from '42501' then raise exception 'AC-5: got % (%), expected AGENT_SETTINGS_DENIED (42501)',msg,code; end if;
 if (select settings->>'revision' from public.lp_learning where collection_id='ES-CAFE-A1') is distinct from '0'
 then raise exception 'AC-5: agent changed the settings revision'; end if;
end $test$;

-- AC-3: the application session applies the same patch.
select pg_temp.login('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001');
do $test$
declare r jsonb;
begin
 r:=public.lp_change_learning_settings(0,0,'{"level":"A1","topic_ids":["syn"],"cards_per_session":20,"new_cards_percent":30,"direction":"mixed","show_examples":false,"adaptive_load":true}'::jsonb);
 if r->>'status' is distinct from 'applied' or r->'settings'->>'revision' is distinct from '1'
 then raise exception 'AC-3: settings change returned %',r; end if;
end $test$;

-- AC-6a: client absent from the list, token and session agree on it.
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000004','c4c4c4c4-0000-4000-8000-000000000004');
select pg_temp.assert_denied('AC-6a unlisted client');
-- AC-6b: non-UUID client_id must be a plain denial, not a cast error.
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','delegated-test');
select pg_temp.assert_denied('AC-6b non-uuid client_id');
-- AC-7
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000003','c3c3c3c3-0000-4000-8000-000000000003');
select pg_temp.assert_denied('AC-7 disabled client');
-- AC-8
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','c2c2c2c2-0000-4000-8000-000000000002');
select pg_temp.assert_denied('AC-8 token client differs from session client');
-- AC-9
select pg_temp.login('00000000-0000-4000-8000-000000000003','a3a3a3a3-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001');
select pg_temp.assert_denied('AC-9 user outside pilot_members');
-- AC-11
select pg_temp.login('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001');
select pg_temp.assert_denied('AC-11a client_id in token only');
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001');
select pg_temp.assert_denied('AC-11b client in session only');
-- AC-12
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001',
 '{"iss":"https://mbciqpgsyxgamdxxlwtw.supabase.co/auth/v1"}');
select pg_temp.assert_denied('AC-12a wrong issuer');
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001','{"aud":"anon"}');
select pg_temp.assert_denied('AC-12b wrong audience');
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','c1c1c1c1-0000-4000-8000-000000000001','{"is_anonymous":true}');
select pg_temp.assert_denied('AC-12c anonymous claim');

-- AC-10: the session works, then its row is removed.
select pg_temp.login('00000000-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000010','c1c1c1c1-0000-4000-8000-000000000001');
do $test$ begin
 if lalepro_private.pilot_access() is distinct from true then raise exception 'AC-10: session must work before removal'; end if;
end $test$;
reset role;
delete from auth.sessions where id='a1a1a1a1-0000-4000-8000-000000000010';
set local role authenticated;
select pg_temp.assert_denied('AC-10 removed session');

reset role;
rollback;

-- AC-14: nothing is left behind.
do $test$ begin
 if (select count(*) from lalepro_private.agent_clients)<>0 then raise exception 'AC-14: agent_clients is not empty after rollback'; end if;
 if (select count(*) from public.lp_sessions)<>0 then raise exception 'AC-14: lp_sessions is not empty after rollback'; end if;
end $test$;
\echo 'PASS: t5 agent access AC-1..AC-14'
