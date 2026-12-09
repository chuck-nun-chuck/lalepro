-- v044f3 Personal pilot foundation. Synthetic only, isolated project. No bootstrap of real profiles.
create schema lalepro_private;
revoke all on schema lalepro_private from public, anon, authenticated;
grant usage on schema lalepro_private to authenticated;

create table public.lp_collections (
 collection_id text not null,
 version integer not null check(version>0),
 document jsonb not null check(jsonb_typeof(document)='object' and document->>'schema_version'='1' and jsonb_typeof(document->'cards')='array'),
 primary key(collection_id,version),
 check(document->>'collection_id'=collection_id)
);
create table public.lp_learning (
 owner_id uuid not null references auth.users(id),
 collection_id text not null,
 catalog_version integer not null,
 settings jsonb not null check(jsonb_typeof(settings)='object' and settings->>'schema_version'='1'),
 progress jsonb not null check(jsonb_typeof(progress)='object' and progress->>'schema_version'='1'),
 revision bigint not null default 0 check(revision>=0),
 primary key(owner_id,collection_id),
 foreign key(collection_id,catalog_version) references public.lp_collections(collection_id,version),
 check(progress->>'collection_id'=collection_id),
 check((progress->>'revision')::bigint=revision),
 check(jsonb_typeof(progress->'states')='object' and jsonb_typeof(progress->'sessions')='array' and jsonb_typeof(progress->'review_log')='array'),
 check(jsonb_array_length(progress->'sessions')=revision)
);
create table public.lp_sessions (
 owner_id uuid not null,
 collection_id text not null,
 session_id text not null check(length(session_id) between 1 and 128),
 revision bigint not null check(revision>0),
 request jsonb not null,
 summary jsonb not null,
 committed_at timestamptz not null default now(),
 primary key(owner_id,collection_id,session_id),
 unique(owner_id,collection_id,revision),
 foreign key(owner_id,collection_id) references public.lp_learning(owner_id,collection_id)
);
create table public.lp_review_events (
 owner_id uuid not null,
 collection_id text not null,
 session_id text not null,
 ordinal integer not null check(ordinal between 1 and 100),
 card_id text not null,
 direction text not null check(direction in ('es-ru','ru-es')),
 pass integer not null check(pass in (1,2)),
 rating text not null check(rating in ('known','hard','unknown')),
 review_date date not null,
 primary key(owner_id,collection_id,session_id,ordinal),
 unique(owner_id,collection_id,session_id,card_id,direction,pass),
 foreign key(owner_id,collection_id,session_id) references public.lp_sessions(owner_id,collection_id,session_id)
);
alter table public.lp_collections enable row level security;
alter table public.lp_learning enable row level security;
alter table public.lp_sessions enable row level security;
alter table public.lp_review_events enable row level security;
revoke all on public.lp_collections,public.lp_learning,public.lp_sessions,public.lp_review_events from public,anon,authenticated;
grant select on public.lp_collections,public.lp_learning,public.lp_sessions,public.lp_review_events to authenticated;
create policy lp_catalog_read on public.lp_collections for select to authenticated using (true);
create policy lp_learning_own on public.lp_learning for select to authenticated using ((select auth.uid())=owner_id);
create policy lp_sessions_own on public.lp_sessions for select to authenticated using ((select auth.uid())=owner_id);
create policy lp_events_own on public.lp_review_events for select to authenticated using ((select auth.uid())=owner_id);

-- Operator-controlled admission, no self-service membership.
create table lalepro_private.pilot_members (
 owner_id uuid primary key references auth.users(id),
 enabled boolean not null default false
);
alter table lalepro_private.pilot_members enable row level security;
revoke all on lalepro_private.pilot_members from public,anon,authenticated;
create function lalepro_private.pilot_access()
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(
 auth.uid() is not null
 and auth.jwt()->>'role'='authenticated'
 and auth.jwt()->>'aud'='authenticated'
 and auth.jwt()->>'iss'='https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1'
 and not (auth.jwt() ? 'client_id')
 and auth.jwt()->>'is_anonymous'='false'
 and exists (
 select 1 from lalepro_private.pilot_members m
 join auth.users u on u.id=m.owner_id
 join auth.sessions a on a.user_id=u.id
 where m.owner_id=auth.uid() and m.enabled
 and u.email_confirmed_at is not null and not u.is_anonymous
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and a.id::text=auth.jwt()->>'session_id'
 and a.oauth_client_id is null and (a.not_after is null or a.not_after>now())
 ),false)
$$;
revoke all on function lalepro_private.pilot_access() from public,anon,authenticated;
grant execute on function lalepro_private.pilot_access() to authenticated;
create table public.lp_settings_history (
 owner_id uuid not null, collection_id text not null,
 settings_revision integer not null check(settings_revision>=0),
 document jsonb not null,
 primary key(owner_id,collection_id,settings_revision),
 foreign key(owner_id,collection_id) references public.lp_learning(owner_id,collection_id)
);
alter table public.lp_settings_history enable row level security;
revoke all on public.lp_settings_history from public,anon,authenticated;
grant select on public.lp_settings_history to authenticated;
create policy lp_history_own on public.lp_settings_history for select to authenticated using ((select auth.uid())=owner_id);
create policy pilot_catalog_gate on public.lp_collections as restrictive for select to authenticated using ((select lalepro_private.pilot_access()));
create policy pilot_learning_gate on public.lp_learning as restrictive for select to authenticated using ((select lalepro_private.pilot_access()));
create policy pilot_sessions_gate on public.lp_sessions as restrictive for select to authenticated using ((select lalepro_private.pilot_access()));
create policy pilot_events_gate on public.lp_review_events as restrictive for select to authenticated using ((select lalepro_private.pilot_access()));
create policy pilot_history_gate on public.lp_settings_history as restrictive for select to authenticated using ((select lalepro_private.pilot_access()));
-- Initial version only; settings mutation is deliberately unavailable in f3.
create function lalepro_private.capture_initial_settings() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.settings is distinct from old.settings or new.catalog_version is distinct from old.catalog_version or new.owner_id is distinct from old.owner_id or new.collection_id is distinct from old.collection_id then raise exception 'PILOT_IMMUTABLE_PROFILE'; end if;
  return new;
 end if;
 if new.revision<>0 or new.settings->'revision' is distinct from '0'::jsonb or new.progress->'states' is distinct from '{}'::jsonb or new.progress->'sessions' is distinct from '[]'::jsonb or new.progress->'review_log' is distinct from '[]'::jsonb then raise exception 'PILOT_EMPTY_PROFILE_REQUIRED'; end if;
 insert into public.lp_settings_history values(new.owner_id,new.collection_id,0,new.settings);
 return new;
end $$;
revoke all on function lalepro_private.capture_initial_settings() from public,anon,authenticated;
create trigger pilot_settings_capture after insert or update on public.lp_learning for each row execute function lalepro_private.capture_initial_settings();

-- Exact first-pass pair selection for engine.py schema 1 (Spanish/Russian).
create function lalepro_private.plan_pairs(c jsonb,s jsonb,p jsonb,d date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare cap int := (s->>'cards_per_session')::int; pct int := (s->>'new_cards_percent')::int;
 base int; nc int; n int; known int; result jsonb;
begin
 select count(*), count(*) filter(where e->>'rating'='known') into n,known
 from jsonb_array_elements(p->'review_log') e
 where e->>'pass'='1' and e->>'session_id' in
 (select x->>'session_id' from jsonb_array_elements(p->'sessions') with ordinality a(x,i) order by i desc limit 3);
 if (s->>'adaptive_load')::boolean and n>=10 then
   if known::numeric/n<0.5 then pct:=least(pct,10);
   elsif known::numeric/n<0.7 then pct:=least(pct,20); end if;
 end if;
 base:=cap-least(cap-1,ceil(cap*(s->>'remedial_reserve_percent')::numeric/100)::int);
 nc:=least(base,ceil(cap*pct::numeric/100)::int);
 with candidates as (
 select x->>'id' cid, dir, p->'states'->((x->>'id')||':'||dir) st,
 p->'states'->((x->>'id')||':es-ru') forward_state
 from jsonb_array_elements(c->'cards') x cross join (values('es-ru'),('ru-es')) v(dir)
 where x->>'language'=s->>'language' and x->>'level'=s->>'level'
 and exists(select 1 from jsonb_array_elements_text(x->'topics') t where (s->'topic_ids') ? t)
 and (s->>'direction'='mixed' or (s->>'direction'='forward' and dir='es-ru') or (s->>'direction'='reverse' and dir='ru-es'))
 ), due_unique as (
 select distinct on(cid) cid,dir,st from candidates where st is not null and (st->>'due')::date<=d
 order by cid, (st->>'due')::date,(st->>'stage')::int,dir collate "C"
 ), due as (
 select * from due_unique order by (st->>'due')::date,(st->>'stage')::int,cid collate "C",dir collate "C" limit base
 ), fresh_unique as (
 select distinct on(cid) cid,dir from candidates where st is null
 and (dir='es-ru' or s->>'direction'='reverse' or (forward_state->>'stage')::int>=1)
 and cid not in(select due.cid from due) order by cid,dir collate "C"
 ), fresh as (
 select * from fresh_unique order by (dir='ru-es'),cid collate "C",dir collate "C"
 limit (select least(nc,base-count(*)::int) from due)
 ), chosen as (
 select cid,dir from due union all select cid,dir from fresh
 )
 select coalesce(jsonb_agg(jsonb_build_object('card_id',cid,'direction',dir)),'[]'::jsonb) into result from chosen;
 return result;
end $$;

-- The privileged writer lives in a non-exposed schema; it authenticates and
-- binds every operation to auth.uid(). No caller-supplied owner or state.
create function lalepro_private.commit_session(p_collection text,p_catalog_version integer,p_settings_revision integer,p_session jsonb,p_cap integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); l public.lp_learning%rowtype; c jsonb; s jsonb; p jsonb;
 request_doc jsonb; previous jsonb; sid text; day date; events jsonb; allowed jsonb;
 e jsonb; i bigint; cid text; dir text; r text; attempt int; k text;
 firsts jsonb:='{}'; repeats jsonb:='{}'; counts jsonb:='{}'; logs jsonb:='[]'; old jsonb; ns jsonb;
 stage int; interval int; stages jsonb; sess jsonb; rev bigint;
begin
 if not lalepro_private.pilot_access() then raise exception 'PILOT_ACCESS_DENIED' using errcode='42501'; end if;
 if jsonb_typeof(p_session) is distinct from 'object' or not (p_session ?& array['session_id','date','base_revision','events']) or (select count(*) from jsonb_object_keys(p_session))<>4 then raise exception 'INVALID_SESSION'; end if;
 sid:=p_session->>'session_id';
 if jsonb_typeof(p_session->'session_id') is distinct from 'string' or sid is null or length(sid) not between 1 and 128 or sid~':' then raise exception 'INVALID_SESSION_ID'; end if;
 if jsonb_typeof(p_session->'date') is distinct from 'string' or not coalesce(p_session->>'date'~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false) then raise exception 'INVALID_DATE'; end if;
 day:=(p_session->>'date')::date;
 if jsonb_typeof(p_session->'base_revision') is distinct from 'number' or not coalesce(p_session->>'base_revision'~'^[0-9]+$',false) then raise exception 'INVALID_REVISION'; end if;
 events:=p_session->'events';
 if jsonb_typeof(events) is distinct from 'array' or jsonb_array_length(events) not between 1 and 100 then raise exception 'INVALID_EVENTS'; end if;
 if p_cap is not null and p_cap not between 5 and 100 then raise exception 'INVALID_CAP'; end if;
 select * into l from public.lp_learning where owner_id=u and collection_id=p_collection for update;
 if not found then raise exception 'LEARNING_NOT_FOUND' using errcode='42501'; end if;
 request_doc:=jsonb_build_object('session',p_session,'catalog_version',p_catalog_version,'settings_revision',p_settings_revision,'temporary_attempt_cap',p_cap);
 select request into previous from public.lp_sessions where owner_id=u and collection_id=p_collection and session_id=sid;
 if found then
   if previous is distinct from request_doc then raise exception 'SESSION_ID_CONFLICT' using errcode='23505'; end if;
   return jsonb_build_object('status','already_applied','progress',l.progress);
 end if;
 if p_catalog_version is distinct from l.catalog_version or p_settings_revision is distinct from (l.settings->>'revision')::int then raise exception 'SNAPSHOT_CONFLICT' using errcode='40001'; end if;
 if (p_session->>'base_revision')::bigint<>l.revision then raise exception 'STALE_REVISION' using errcode='40001'; end if;
 select document into strict c from public.lp_collections where collection_id=p_collection and version=l.catalog_version for share;
 s:=l.settings; p:=l.progress;
 if day>(now() at time zone (s->>'timezone'))::date then raise exception 'FUTURE_REVIEW_DATE'; end if;
 if p_cap is not null then s:=jsonb_set(s,'{cards_per_session}',to_jsonb(p_cap)); end if;
 if jsonb_array_length(events)>(s->>'cards_per_session')::int then raise exception 'LOAD_EXCEEDED'; end if;
 allowed:=lalepro_private.plan_pairs(c,s,p,day); stages:=s->'interval_days';
 for e,i in select value,ordinality from jsonb_array_elements(events) with ordinality loop
   if jsonb_typeof(e) is distinct from 'object' or not(e ?& array['card_id','direction','rating','pass']) or (select count(*) from jsonb_object_keys(e))<>4 then raise exception 'INVALID_EVENT'; end if;
   cid:=e->>'card_id'; dir:=e->>'direction'; r:=e->>'rating';
   if jsonb_typeof(e->'card_id') is distinct from 'string' or jsonb_typeof(e->'direction') is distinct from 'string' or jsonb_typeof(e->'rating') is distinct from 'string'
   or jsonb_typeof(e->'pass') is distinct from 'number' or not coalesce(e->>'pass' in ('1','2'),false)
   or not coalesce(r in ('known','hard','unknown'),false) or not (allowed @> jsonb_build_array(jsonb_build_object('card_id',cid,'direction',dir))) then raise exception 'INVALID_EVENT'; end if;
   attempt:=(e->>'pass')::int; k:=cid||':'||dir;
   if attempt=1 then
     if firsts ? k then raise exception 'DUPLICATE_FIRST_PASS'; end if;
     firsts:=jsonb_set(firsts,array[k],to_jsonb(r));
     counts:=jsonb_set(counts,array[r],to_jsonb(coalesce((counts->>r)::int,0)+1));
     old:=coalesce(p->'states'->k,'{"stage":0,"reviews":0,"lapses":0}'::jsonb);
     if (old->>'last_review')::date>day then raise exception 'OUT_OF_ORDER_REVIEW'; end if;
     stage:=(old->>'stage')::int;
     if r='known' then stage:=least(stage+1,jsonb_array_length(stages)); interval:=(stages->>(stage-1))::int;
     elsif r='unknown' then stage:=0; interval:=1;
     else stage:=greatest(0,stage-1); interval:=least(3,greatest(1,(stages->>greatest(0,stage-1))::int)); end if;
     ns:=jsonb_build_object('stage',stage,'due',day+interval,'last_review',day,'last_rating',r,'reviews',(old->>'reviews')::int+1,'lapses',(old->>'lapses')::int+case when r='unknown' then 1 else 0 end);
     p:=jsonb_set(p,array['states',k],ns);
   else
     if not(firsts ? k) or firsts->>k='known' or repeats ? k then raise exception 'INVALID_REMEDIAL'; end if;
     repeats:=jsonb_set(repeats,array[k],'true');
     if r='unknown' then p:=jsonb_set(p,array['states',k],(p->'states'->k)||jsonb_build_object('stage',0,'due',day+1)); end if;
   end if;
   logs:=logs||jsonb_build_array(e||jsonb_build_object('event_id',sid||':'||i,'session_id',sid,'date',day));
 end loop;
 rev:=l.revision+1; sess:=jsonb_build_object('session_id',sid,'date',day,'events',events,'first_pass_counts',counts);
 p:=jsonb_set(jsonb_set(jsonb_set(p,'{revision}',to_jsonb(rev)),'{sessions}',(p->'sessions')||jsonb_build_array(sess)),'{review_log}',(p->'review_log')||logs);
 insert into public.lp_sessions(owner_id,collection_id,session_id,revision,request,summary) values(u,p_collection,sid,rev,request_doc,sess);
 insert into public.lp_review_events(owner_id,collection_id,session_id,ordinal,card_id,direction,pass,rating,review_date)
 select u,p_collection,sid,ordinality::int,value->>'card_id',value->>'direction',(value->>'pass')::int,value->>'rating',day from jsonb_array_elements(events) with ordinality;
 update public.lp_learning set progress=p,revision=rev where owner_id=u and collection_id=p_collection;
 return jsonb_build_object('status','applied','progress',p);
end $$;
revoke all on function lalepro_private.plan_pairs(jsonb,jsonb,jsonb,date) from public,anon,authenticated;
revoke all on function lalepro_private.commit_session(text,integer,integer,jsonb,integer) from public,anon,authenticated;
grant execute on function lalepro_private.commit_session(text,integer,integer,jsonb,integer) to authenticated;
create function public.lp_commit_session(p_collection text,p_catalog_version integer,p_settings_revision integer,p_session jsonb,p_cap integer default null)
returns jsonb language sql security invoker set search_path='' as $$
 select lalepro_private.commit_session(p_collection,p_catalog_version,p_settings_revision,p_session,p_cap)
$$;
revoke all on function public.lp_commit_session(text,integer,integer,jsonb,integer) from public,anon,authenticated;
grant execute on function public.lp_commit_session(text,integer,integer,jsonb,integer) to authenticated;
