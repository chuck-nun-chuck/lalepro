-- DEV only. Rehearse exact source requests on empty synthetic B, always ROLLBACK.
begin;
do $guard$
declare a uuid; b uuid; p jsonb; rs jsonb;
begin
 if (select count(*) from public.lp_learning)<>2 or exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants) then raise exception 'Unexpected DEV baseline'; end if;
 select owner_id,progress into strict a,p from public.lp_learning where collection_id='DEV-041' and revision=7 and md5(progress::text)='978c44f4fe037e2cb70145a034d8dc24' and catalog_version=1 and settings->>'revision'='0' and md5(settings::text)='5821c9f9c33de2eefbf783d6027cb5ce';
 select owner_id into strict b from public.lp_learning where collection_id='DEV-041' and revision=0 and md5(progress::text)='c107365746ed8f49520c8afbf64e1012' and catalog_version=1 and settings->>'revision'='0' and md5(settings::text)='5821c9f9c33de2eefbf783d6027cb5ce';
 if a=b or not exists(select 1 from public.lp_collections where collection_id='DEV-041' and version=1 and md5(document::text)='621f140baedd18b9df10d741ba479564') then raise exception 'Wrong fixture'; end if;
 select jsonb_agg(jsonb_build_object('revision',revision,'request',request,'summary',summary,'committed_at',committed_at) order by revision) into rs from public.lp_sessions where owner_id=a and collection_id='DEV-041';
 if jsonb_array_length(rs)<>7 or md5(rs::text)<>'9522dedf7a5ffe3302e559dd4a111284' then raise exception 'Wrong receipt history'; end if;
 perform set_config('lp.e2.b',b::text,true);
 perform set_config('lp.e2.source',p::text,true);
 perform set_config('lp.e2.receipts',rs::text,true);
end $guard$;
set local role authenticated;
do $rehearse$
declare rs jsonb:=current_setting('lp.e2.receipts')::jsonb; p jsonb:=current_setting('lp.e2.source')::jsonb;
 a jsonb; q jsonb; r jsonb; actual jsonb; failed boolean:=false;
begin
 perform set_config('request.jwt.claim.sub',current_setting('lp.e2.b'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('lp.e2.b'),'role','authenticated')::text,true);
 if (select count(*) from public.lp_learning)<>1 or (select revision from public.lp_learning where collection_id='DEV-041')<>0 then raise exception 'Wrong target'; end if;
 q:=rs->0->'request';
 begin
  r:=public.lp_commit_session('DEV-041',(q->>'catalog_version')::int,(q->>'settings_revision')::int,q->'session',(q->>'temporary_attempt_cap')::int);
  if r->>'status' is distinct from 'applied' then raise exception 'First commit failed'; end if;
  raise exception 'REHEARSAL_INTERRUPT' using errcode='P0002';
 exception when no_data_found then
  if sqlerrm<>'REHEARSAL_INTERRUPT' then raise; end if; failed:=true;
 end;
 if not failed or (select revision from public.lp_learning where collection_id='DEV-041')<>0 or exists(select 1 from public.lp_sessions) or exists(select 1 from public.lp_review_events) then raise exception 'Interrupted migration not rolled back'; end if;
 for a in select value from jsonb_array_elements(rs) loop
  q:=a->'request';
  r:=public.lp_commit_session('DEV-041',(q->>'catalog_version')::int,(q->>'settings_revision')::int,q->'session',(q->>'temporary_attempt_cap')::int);
  if r->>'status' is distinct from 'applied' or r->'progress'->'revision' is distinct from a->'revision' or r->'progress'->'sessions'->((a->>'revision')::int-1) is distinct from a->'summary' then raise exception 'Replay divergence'; end if;
 end loop;
 select progress into strict actual from public.lp_learning where collection_id='DEV-041';
 if actual is distinct from p or (select count(*) from public.lp_sessions)<>7 or (select count(*) from public.lp_review_events)<>34 then raise exception 'Rehearsal mismatch'; end if;
 if (select jsonb_agg(jsonb_build_object('revision',revision,'request',request,'summary',summary) order by revision) from public.lp_sessions) is distinct from (select jsonb_agg(value-'committed_at' order by ordinality) from jsonb_array_elements(rs) with ordinality) then raise exception 'Receipt mismatch'; end if;
 q:=rs->0->'request';
 r:=public.lp_commit_session('DEV-041',(q->>'catalog_version')::int,(q->>'settings_revision')::int,q->'session',(q->>'temporary_attempt_cap')::int);
 if r->>'status' is distinct from 'already_applied' or r->'progress' is distinct from p then raise exception 'Retry mismatch'; end if;
end $rehearse$;
reset role;
select 'PASS: interrupted replay rolled back; exact seven original requests, 34 ratings, identical progress and receipt content; late retry; final rollback' as result;
rollback;
