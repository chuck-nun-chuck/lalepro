-- Simulated claims and reversible consent tests, no real OAuth tokens.
begin;
do $$
declare a uuid;b uuid;
begin
 if exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants) then raise exception 'TEST_REQUIRES_EMPTY_GRANTS'; end if;
 select owner_id into strict a from public.lp_reader_summary where collection_id='DEV-041' order by revision desc,owner_id limit 1;
 select owner_id into strict b from public.lp_reader_summary where collection_id='DEV-041' and owner_id<>a order by revision,owner_id limit 1;
 perform set_config('lp.al2.a',a::text,true);
 perform set_config('lp.al2.b',b::text,true);
 insert into lalepro_private.reader_clients(client_id,enabled) values('00000000-0000-4000-8000-000000000062',true);
end $$;
set local role authenticated;
do $$
declare a uuid:=current_setting('lp.al2.a')::uuid;b uuid:=current_setting('lp.al2.b')::uuid;c uuid:='00000000-0000-4000-8000-000000000062'; j jsonb;
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 j:=jsonb_build_object('sub',a,'role','authenticated','client_id',c);
 perform set_config('request.jwt.claims',j::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'UNCONSENTED'; end if;
 if (select count(*) from public.lp_learning)<>0 or (select count(*) from public.lp_sessions)<>0 or (select count(*) from public.lp_settings_history)<>0 or (select count(*) from public.lp_review_events)<>0 or (select count(*) from public.lp_collections)<>0 then raise exception 'RAW_READ_BYPASS'; end if;
 begin perform public.lp_reader_consent(c,true); raise exception 'SELF_CONSENT'; exception when insufficient_privilege then null; end;
 begin perform public.lp_commit_session('DEV-041',1,0,'{}'::jsonb,null); raise exception 'RPC_WRITE'; exception when insufficient_privilege then null; end;
 begin update public.lp_reader_summary set revision=0; raise exception 'SUMMARY_WRITE'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',(j-'client_id')::text,true);
 perform public.lp_reader_consent(c,true);
 perform set_config('request.jwt.claims',j::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>1 then raise exception 'A_ISOLATION'; end if;
 perform set_config('request.jwt.claims',jsonb_set(j,'{client_id}','"00000000-0000-4000-8000-000000000099"')::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'WRONG_CLIENT'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 j:=jsonb_build_object('sub',b,'role','authenticated','client_id',c);
 perform set_config('request.jwt.claims',j::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'B_UNCONSENTED'; end if;
 perform set_config('request.jwt.claims',(j-'client_id')::text,true);
 perform public.lp_reader_consent(c,true);
 perform set_config('request.jwt.claims',j::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>1 then raise exception 'B_ISOLATION'; end if;
 perform set_config('request.jwt.claims',(j-'client_id')::text,true);
 perform public.lp_reader_consent(c,false);
 perform set_config('request.jwt.claims',j::text,true);
 if (select count(collection_id) from public.lp_reader_summary)<>0 then raise exception 'REVOKE'; end if;
end $$;
reset role;
select 'PASS: simulated consent, two owners, no raw read, no write, wrong client, revoke' as result;
rollback;
