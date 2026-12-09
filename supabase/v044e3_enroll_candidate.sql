-- REVIEW CANDIDATE. Execute ONLY after approved e3 schema deployment on verified lalepro-dev.
-- Operator first creates two NEW confirmed synthetic Auth accounts in the dashboard.
-- Run in one transaction with explicit SET LOCAL lp.stage.a / lp.stage.b UUIDs.
-- Never use existing learners; no password/token supplied here. No COMMIT in this file.
do $enroll$
declare a uuid; b uuid; template public.lp_learning%rowtype;
begin
 a:=nullif(current_setting('lp.stage.a',true),'')::uuid;
 b:=nullif(current_setting('lp.stage.b',true),'')::uuid;
 if a is null or b is null or a=b then raise exception 'TWO_DISTINCT_NEW_STAGE_ACCOUNTS_REQUIRED'; end if;
 if exists(select 1 from public.lp_learning where owner_id in (a,b))
 or exists(select 1 from public.lp_stage_members where owner_id in (a,b))
 then raise exception 'STAGE_ACCOUNT_ALREADY_HAS_PROFILE'; end if;
 if (select count(*) from auth.users where id in (a,b) and email_confirmed_at is not null and not coalesce(is_anonymous,false))<>2
 then raise exception 'CONFIRMED_SYNTHETIC_ACCOUNTS_REQUIRED'; end if;
 select * into strict template from public.lp_learning where collection_id='DEV-041' and revision=0
 and catalog_version=1 and md5(progress::text)='c107365746ed8f49520c8afbf64e1012' and md5(settings::text)='5821c9f9c33de2eefbf783d6027cb5ce';
 if not exists(select 1 from public.lp_collections where collection_id='DEV-041' and version=1 and md5(document::text)='621f140baedd18b9df10d741ba479564') then raise exception 'WRONG_SYNTHETIC_CATALOG'; end if;
 insert into public.lp_learning(owner_id,collection_id,catalog_version,settings,progress,revision)
 select uid,'DEV-041',1,template.settings,template.progress,0 from unnest(array[a,b]) as u(uid);
 insert into public.lp_stage_members(owner_id,collection_id) values(a,'DEV-041'),(b,'DEV-041');
 if (select count(*) from public.lp_settings_history where owner_id in (a,b) and settings_revision=0)<>2
 or (select count(*) from public.lp_reader_summary where owner_id in (a,b) and revision=0 and sessions=0 and ratings=0)<>2
 or (select count(*) from public.lp_stage_members where owner_id in (a,b))<>2
 then raise exception 'STAGE_ENROLLMENT_MISMATCH'; end if;
end $enroll$;
select 'Two fresh synthetic stage profiles prepared; verify before explicit commit' as result;
