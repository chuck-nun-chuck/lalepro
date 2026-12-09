-- REVIEW CANDIDATE ONLY. lalepro-dev / DEV-041. Run inside one transaction.
-- No deployment to shared DEV until approved. Caller must verify project identity.
lock table public.lp_learning, public.lp_sessions, public.lp_collections in share row exclusive mode;
do $guard$
begin
 if (select count(*) from public.lp_learning)<>2
 or not exists(select 1 from public.lp_learning where collection_id='DEV-041' and revision=0 and md5(progress::text)='c107365746ed8f49520c8afbf64e1012' and catalog_version=1 and md5(settings::text)='5821c9f9c33de2eefbf783d6027cb5ce')
 or not exists(select 1 from public.lp_learning where collection_id='DEV-041' and revision=7 and md5(progress::text)='978c44f4fe037e2cb70145a034d8dc24' and catalog_version=1 and md5(settings::text)='5821c9f9c33de2eefbf783d6027cb5ce')
 or (select md5(jsonb_agg(jsonb_build_object('revision',revision,'request',request,'summary',summary,'committed_at',committed_at) order by revision)::text) from public.lp_sessions) is distinct from '9522dedf7a5ffe3302e559dd4a111284'
 or exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants)
 or not exists(select 1 from public.lp_collections where collection_id='DEV-041' and version=1 and md5(document::text)='621f140baedd18b9df10d741ba479564')
 then raise exception 'Unexpected synthetic DEV baseline'; end if;
 if exists(select 1 from public.lp_sessions s join public.lp_learning l using(owner_id,collection_id)
 where s.request->'settings_revision' is distinct from l.settings->'revision' or s.request->'catalog_version' is distinct from to_jsonb(l.catalog_version))
 then raise exception 'Missing historical documents: do not infer them'; end if;
end $guard$;
create table public.lp_settings_history (
 owner_id uuid not null,
 collection_id text not null check(collection_id='DEV-041'),
 settings_revision integer not null check(settings_revision>=0),
 document jsonb not null check(jsonb_typeof(document)='object' and document->'revision'=to_jsonb(settings_revision)),
 primary key(owner_id,collection_id,settings_revision),
 foreign key(owner_id,collection_id) references public.lp_learning(owner_id,collection_id) on delete cascade
);
alter table public.lp_settings_history enable row level security;
revoke all on public.lp_settings_history from public,anon,authenticated;
grant select on public.lp_settings_history to authenticated;
create policy lp_history_own on public.lp_settings_history for select to authenticated
 using (owner_id=(select auth.uid()) and lalepro_private.reader_first_party());
insert into public.lp_settings_history(owner_id,collection_id,settings_revision,document)
 select owner_id,collection_id,(settings->>'revision')::int,settings from public.lp_learning;
create table public.lp_stage_members (
 owner_id uuid not null,
 collection_id text not null check(collection_id='DEV-041'),
 primary key(owner_id,collection_id),
 foreign key(owner_id,collection_id) references public.lp_learning(owner_id,collection_id) on delete cascade
);
alter table public.lp_stage_members enable row level security;
revoke all on public.lp_stage_members from public,anon,authenticated;
grant select on public.lp_stage_members to authenticated;
create policy lp_stage_own on public.lp_stage_members for select to authenticated
 using (owner_id=(select auth.uid()) and lalepro_private.reader_first_party());
-- Empty, confirmed, non-anonymous synthetic profiles only. Enrollment is admin-only.
create function lalepro_private.stage_admit() returns trigger
 language plpgsql security invoker set search_path='' as $f$
begin
 if not exists(select 1 from auth.users u where u.id=new.owner_id and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false))
 or not exists(select 1 from public.lp_learning l where l.owner_id=new.owner_id and l.collection_id=new.collection_id and l.revision=0 and md5(l.progress::text)='c107365746ed8f49520c8afbf64e1012' and l.catalog_version=1 and md5(l.settings::text)='5821c9f9c33de2eefbf783d6027cb5ce')
 then raise exception 'STAGE_EMPTY_CONFIRMED_PROFILE_REQUIRED'; end if;
 return new;
end $f$;
revoke all on function lalepro_private.stage_admit() from public,anon,authenticated;
create trigger lp_stage_admit before insert or update on public.lp_stage_members for each row execute function lalepro_private.stage_admit();
-- No user settings write RPC in this version. Operator change is transactional.
-- Intervals and catalog content are fixed until version-aware live engine acceptance.
create function lalepro_private.capture_settings_history() returns trigger
 language plpgsql security invoker set search_path='' as $f$
declare s jsonb:=new.settings; v integer; k text; lo int; hi int;
 editable text[]:=array['revision','cards_per_session','new_cards_percent','direction','adaptive_load','remedial_reserve_percent','show_examples'];
begin
 if new.collection_id<>'DEV-041' or new.catalog_version<>1 or jsonb_typeof(s) is distinct from 'object'
 or jsonb_typeof(s->'revision') is distinct from 'number' or not coalesce(s->>'revision'~'^[0-9]{1,9}$',false)
 then raise exception 'INVALID_SETTINGS_VERSION'; end if;
 v:=(s->>'revision')::int;
 if v>127 then raise exception 'SETTINGS_HISTORY_LIMIT'; end if;
 if tg_op='INSERT' then
  if new.revision<>0 or md5(new.progress::text)<>'c107365746ed8f49520c8afbf64e1012' or v<>0 or md5(s::text)<>'5821c9f9c33de2eefbf783d6027cb5ce'
  then raise exception 'NEW_PROFILE_MUST_BE_SYNTHETIC_EMPTY'; end if;
 else
  if new.catalog_version is distinct from old.catalog_version or new.owner_id is distinct from old.owner_id or new.collection_id is distinct from old.collection_id then raise exception 'FIXED_PROFILE_CATALOG'; end if;
  if s=old.settings then return new; end if;
  if not exists(select 1 from public.lp_stage_members m where m.owner_id=new.owner_id and m.collection_id=new.collection_id) then raise exception 'STAGE_SETTINGS_ONLY'; end if;
  if v<>(old.settings->>'revision')::int+1 or (s-editable) is distinct from (old.settings-editable)
  or not(s ?& editable) then raise exception 'IMMUTABLE_OR_NONMONOTONIC_SETTINGS'; end if;
 end if;
 for k,lo,hi in select * from (values ('cards_per_session',5,100),('new_cards_percent',0,100),('remedial_reserve_percent',0,100)) a loop
  if jsonb_typeof(s->k) is distinct from 'number' or not coalesce(s->>k~'^[0-9]{1,3}$',false)
  then raise exception 'INVALID_SETTINGS_FIELD'; end if;
  if (s->>k)::int not between lo and hi then raise exception 'INVALID_SETTINGS_FIELD'; end if;
 end loop;
 if jsonb_typeof(s->'direction') is distinct from 'string' or not coalesce(s->>'direction' in ('mixed','forward','reverse'),false)
 or jsonb_typeof(s->'adaptive_load') is distinct from 'boolean' or jsonb_typeof(s->'show_examples') is distinct from 'boolean'
 then raise exception 'INVALID_SETTINGS_FIELD'; end if;
 insert into public.lp_settings_history(owner_id,collection_id,settings_revision,document) values(new.owner_id,new.collection_id,v,s);
 return new;
end $f$;
revoke all on function lalepro_private.capture_settings_history() from public,anon,authenticated;
create trigger lp_capture_settings after insert or update of settings,catalog_version,owner_id,collection_id on public.lp_learning for each row execute function lalepro_private.capture_settings_history();
create function lalepro_private.protect_settings_history() returns trigger language plpgsql security invoker set search_path='' as $f$
begin
 if tg_op='UPDATE' then raise exception 'IMMUTABLE_SETTINGS_HISTORY'; end if;
 -- Parent deletion may cascade; standalone history deletion is forbidden.
 if exists(select 1 from public.lp_learning where owner_id=old.owner_id and collection_id=old.collection_id) then raise exception 'IMMUTABLE_SETTINGS_HISTORY'; end if;
 return old;
end $f$;
revoke all on function lalepro_private.protect_settings_history() from public,anon,authenticated;
create trigger lp_protect_history before update or delete on public.lp_settings_history for each row execute function lalepro_private.protect_settings_history();
create function lalepro_private.protect_catalog_version() returns trigger language plpgsql security invoker set search_path='' as $f$
begin
 if new is distinct from old then raise exception 'IMMUTABLE_CATALOG_VERSION'; end if;
 return new;
end $f$;
revoke all on function lalepro_private.protect_catalog_version() from public,anon,authenticated;
create trigger lp_protect_catalog before update on public.lp_collections for each row execute function lalepro_private.protect_catalog_version();
create function lalepro_private.check_receipt_version() returns trigger language plpgsql security invoker set search_path='' as $f$
begin
 if not exists(select 1 from public.lp_settings_history h where h.owner_id=new.owner_id and h.collection_id=new.collection_id and to_jsonb(h.settings_revision)=new.request->'settings_revision')
 or not exists(select 1 from public.lp_collections c where c.collection_id=new.collection_id and to_jsonb(c.version)=new.request->'catalog_version')
 then raise exception 'MISSING_RECEIPT_VERSION'; end if;
 return new;
end $f$;
revoke all on function lalepro_private.check_receipt_version() from public,anon,authenticated;
create trigger lp_check_receipt_version before insert on public.lp_sessions for each row execute function lalepro_private.check_receipt_version();
-- Additional first-party admission check at the staging write endpoint.
-- Existing DEV endpoint is deliberately unchanged; the origin is NOT an API authorization boundary.
create function public.lp_stage_commit_session(p_collection text,p_catalog_version integer,p_settings_revision integer,p_session jsonb,p_cap integer default null)
 returns jsonb language plpgsql security invoker set search_path='' as $f$
begin
 if p_collection is distinct from 'DEV-041' or not lalepro_private.reader_first_party()
 or not exists(select 1 from public.lp_stage_members m where m.owner_id=auth.uid() and m.collection_id=p_collection)
 then raise exception 'STAGE_ACCESS_DENIED' using errcode='42501'; end if;
 return public.lp_commit_session(p_collection,p_catalog_version,p_settings_revision,p_session,p_cap);
end $f$;
revoke all on function public.lp_stage_commit_session(text,integer,integer,jsonb,integer) from public,anon,authenticated;
grant execute on function public.lp_stage_commit_session(text,integer,integer,jsonb,integer) to authenticated;
