-- DEV-041 only: run as a whole in a privileged test connection.
-- Simulated JWT claims, NOT an OAuth/HTTP test. No persisted test mutations.
begin;
do $$
declare a uuid; b uuid;
begin
 if (select count(*) from public.lp_learning where collection_id='DEV-041')<>2 then raise exception 'Expected two DEV profiles'; end if;
 select owner_id into strict a from public.lp_learning where collection_id='DEV-041' and revision=3;
 select owner_id into strict b from public.lp_learning where collection_id='DEV-041' and revision=0;
 if exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants) then raise exception 'Only run before enrollment'; end if;
 perform set_config('lp.b3.a',a::text,true);
 perform set_config('lp.b3.b',b::text,true);
 perform set_config('lp.b3.client','00000000-0000-4000-8000-000000000043',true);
 insert into lalepro_private.reader_clients(client_id,enabled) values(current_setting('lp.b3.client')::uuid,true);
end $$;
set local role authenticated;
do $$
declare a uuid:=current_setting('lp.b3.a')::uuid; b uuid:=current_setting('lp.b3.b')::uuid;
 c uuid:=current_setting('lp.b3.client')::uuid; claims jsonb; r jsonb; old_request jsonb;
 session_doc jsonb:=jsonb_build_object('session_id','b3-rollback-test','date','2026-12-08','base_revision',0,'events',jsonb_build_array(jsonb_build_object('card_id','DEV-001','direction','es-ru','pass',1,'rating','known')));
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 claims:=jsonb_build_object('sub',a,'role','authenticated','client_id',c);
 perform set_config('request.jwt.claims',claims::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'UNCONSENTED_READ'; end if;
 if (select count(*) from public.lp_learning)<>0 or (select count(*) from public.lp_collections)<>0 or (select count(*) from public.lp_sessions)<>0 or (select count(*) from public.lp_review_events)<>0 or (select count(*) from public.lalepro_connectivity_probe)<>0 then raise exception 'RAW_READ_BYPASS'; end if;
 begin perform public.lp_reader_consent(c,true); raise exception 'SELF_CONSENT'; exception when insufficient_privilege then null; end;
 begin perform public.lp_commit_session('DEV-041',1,0,session_doc,null); raise exception 'DELEGATED_RPC_WRITE'; exception when insufficient_privilege then null; end;
 begin perform lalepro_private.commit_session('DEV-041',1,0,session_doc,null); raise exception 'PRIVATE_WRAPPER_WRITE'; exception when insufficient_privilege then null; end;
 begin perform lalepro_private.commit_session_v041('DEV-041',1,0,session_doc,null); raise exception 'OLD_FUNCTION_WRITE'; exception when insufficient_privilege then null; end;
 begin insert into public.lalepro_connectivity_probe(id,owner_id,marker) values('00000000-0000-4000-8000-000000000043',a,'lalepro-v040-test'); raise exception 'PROBE_WRITE'; exception when insufficient_privilege then null; end;
 begin update public.lp_learning set revision=revision where collection_id='DEV-041'; raise exception 'RAW_UPDATE'; exception when insufficient_privilege then null; end;
 begin delete from public.lp_learning where collection_id='DEV-041'; raise exception 'RAW_DELETE'; exception when insufficient_privilege then null; end;
 begin insert into public.lp_reader_summary(owner_id,collection_id,revision,sessions,ratings) values(a,'DEV-041',0,0,0); raise exception 'SUMMARY_INSERT'; exception when insufficient_privilege then null; end;
 begin update public.lp_reader_summary set revision=9; raise exception 'SUMMARY_UPDATE'; exception when insufficient_privilege then null; end;
 begin delete from public.lp_reader_summary; raise exception 'SUMMARY_DELETE'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',(claims-'client_id')::text,true);
 if (select count(*) from public.lp_learning)<>1 then raise exception 'BROWSER_READ'; end if;
 perform public.lp_reader_consent(c,true);
 select request into strict old_request from public.lp_sessions where collection_id='DEV-041' and revision=3;
 r:=public.lp_commit_session('DEV-041',(old_request->>'catalog_version')::int,(old_request->>'settings_revision')::int,old_request->'session',(old_request->>'temporary_attempt_cap')::int);
 if r->>'status' is distinct from 'already_applied' then raise exception 'BROWSER_RETRY'; end if;
 perform set_config('request.jwt.claims',claims::text,true);
 if (select count(collection_id) from public.lp_reader_summary where revision=3 and sessions=3 and ratings=17)<>1 or (select count(collection_id) from public.lp_reader_summary)<>1 then raise exception 'A_SUMMARY'; end if;
 begin perform public.lp_commit_session('DEV-041',1,0,old_request->'session',10); raise exception 'DELEGATED_RETRY'; exception when insufficient_privilege then null; end;
 begin perform owner_id from public.lp_reader_summary; raise exception 'OWNER_DISCLOSURE'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_set(claims,'{client_id}','"00000000-0000-4000-8000-000000000099"')::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'WRONG_CLIENT'; end if;
 perform set_config('request.jwt.claims',jsonb_set(claims,'{client_id}','null'::jsonb)::text,true);
 if (select count(*) from public.lp_learning)<>0 then raise exception 'NULL_CLIENT_BYPASS'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 claims:=jsonb_build_object('sub',b,'role','authenticated','client_id',c);
 perform set_config('request.jwt.claims',claims::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'B_UNCONSENTED'; end if;
 perform set_config('request.jwt.claims',(claims-'client_id')::text,true);
 perform public.lp_reader_consent(c,true);
 r:=public.lp_commit_session('DEV-041',1,0,session_doc,null);
 if r->>'status' is distinct from 'applied' then raise exception 'BROWSER_COMMIT'; end if;
 perform set_config('request.jwt.claims',claims::text,true);
 if (select count(collection_id) from public.lp_reader_summary where revision=1 and sessions=1 and ratings=1)<>1 or (select count(collection_id) from public.lp_reader_summary)<>1 then raise exception 'B_SUMMARY_SYNC'; end if;
 perform set_config('request.jwt.claims',(claims-'client_id')::text,true);
 perform public.lp_reader_consent(c,false);
 perform set_config('request.jwt.claims',claims::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'REVOKE_FAILED'; end if;
end $$;
reset role;
update lalepro_private.reader_grants set expires_at=now()-interval '1 second' where owner_id=current_setting('lp.b3.a')::uuid;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub',current_setting('lp.b3.a'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('lp.b3.a'),'role','authenticated','client_id',current_setting('lp.b3.client'))::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'EXPIRED_GRANT'; end if;
end $$;
reset role;
update lalepro_private.reader_grants set expires_at=now()+interval '1 day';
update lalepro_private.reader_clients set enabled=false where client_id=current_setting('lp.b3.client')::uuid;
set local role authenticated;
do $$
begin
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'DISABLED_CLIENT'; end if;
end $$;
reset role;
set local role anon;
do $$
begin
 begin perform collection_id from public.lp_reader_summary; raise exception 'ANON_READ'; exception when insufficient_privilege then null; end;
 begin perform public.lp_reader_consent('00000000-0000-4000-8000-000000000043',true); raise exception 'ANON_CONSENT'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS: no grant, raw read denial, all tested writes denied, A/B isolation, browser retry and commit, summary sync, revoke, expiry, disabled client, anon denial' as result;
rollback;
