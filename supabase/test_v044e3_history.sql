-- Execute immediately after candidate DDL in the same transaction. No persistent changes.
do $setup$
declare a uuid; b uuid;
begin
 select owner_id into strict a from public.lp_learning where collection_id='DEV-041' and revision=7;
 select owner_id into strict b from public.lp_learning where collection_id='DEV-041' and revision=0;
 perform set_config('lp.e3.a',a::text,true); perform set_config('lp.e3.b',b::text,true);
 begin insert into public.lp_stage_members values(a,'DEV-041'); raise exception 'unexpected admit'; exception when raise_exception then if sqlerrm<>'STAGE_EMPTY_CONFIRMED_PROFILE_REQUIRED' then raise; end if; end;
 insert into public.lp_stage_members values(b,'DEV-041');
end $setup$;
set local role authenticated;
do $access$
declare a uuid:=current_setting('lp.e3.a')::uuid; b uuid:=current_setting('lp.e3.b')::uuid;
 t jsonb:=jsonb_build_object('session_id','e3-rollback-first','date','2026-12-09','base_revision',0,'events',jsonb_build_array(jsonb_build_object('card_id','DEV-001','direction','es-ru','pass',1,'rating','known')));
 r jsonb;
begin
 perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if (select count(*) from public.lp_settings_history)<>1 or exists(select 1 from public.lp_settings_history where owner_id=b) or exists(select 1 from public.lp_stage_members) then raise exception 'A isolation'; end if;
 begin perform public.lp_stage_commit_session('DEV-041',1,0,t,null); raise exception 'nonmember write'; exception when insufficient_privilege then if sqlerrm<>'STAGE_ACCESS_DENIED' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 if (select count(*) from public.lp_settings_history)<>1 or exists(select 1 from public.lp_settings_history where owner_id=a) or (select count(*) from public.lp_stage_members)<>1 then raise exception 'B isolation'; end if;
 begin update public.lp_settings_history set document='{}'; raise exception 'direct history update allowed'; exception when insufficient_privilege then null; end;
 begin delete from public.lp_settings_history; raise exception 'direct history delete allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.lp_settings_history values(b,'DEV-041',99,'{"revision":99}'); raise exception 'direct history insert allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.lp_stage_members values(a,'DEV-041'); raise exception 'self enrollment allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','client_id','00000000-0000-4000-8000-000000000043')::text,true);
 if exists(select 1 from public.lp_settings_history) or exists(select 1 from public.lp_stage_members) then raise exception 'delegated read'; end if;
 begin perform public.lp_stage_commit_session('DEV-041',1,0,t,null); raise exception 'delegated write'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 r:=public.lp_stage_commit_session('DEV-041',1,0,t,5);
 if r->>'status'<>'applied' then raise exception 'first commit'; end if;
 perform set_config('lp.e3.first',t::text,true);
end $access$;
reset role;
do $change$
declare b uuid:=current_setting('lp.e3.b')::uuid; s jsonb; p jsonb;
begin
 select settings,progress into strict s,p from public.lp_learning where owner_id=b and collection_id='DEV-041';
 begin update public.lp_learning set settings=settings||'{"revision":0,"cards_per_session":10}' where owner_id=b; raise exception 'bad revision accepted'; exception when raise_exception then if sqlerrm<>'IMMUTABLE_OR_NONMONOTONIC_SETTINGS' then raise; end if; end;
 begin update public.lp_learning set settings=settings||'{"revision":1,"interval_days":[2,4,8]}' where owner_id=b; raise exception 'interval change accepted'; exception when raise_exception then if sqlerrm<>'IMMUTABLE_OR_NONMONOTONIC_SETTINGS' then raise; end if; end;
 begin update public.lp_learning set settings=settings||'{"revision":1,"cards_per_session":true}' where owner_id=b; raise exception 'boolean cap accepted'; exception when raise_exception then if sqlerrm<>'INVALID_SETTINGS_FIELD' then raise; end if; end;
 update public.lp_learning set settings=settings||'{"revision":1,"cards_per_session":10}' where owner_id=b;
 if (select count(*) from public.lp_settings_history where owner_id=b)<>2 or not exists(select 1 from public.lp_settings_history where owner_id=b and settings_revision=0 and document=s) or not exists(select 1 from public.lp_learning where owner_id=b and progress=p) then raise exception 'history capture mismatch'; end if;
 begin update public.lp_settings_history set document=document where owner_id=b; raise exception 'history mutable'; exception when raise_exception then if sqlerrm<>'IMMUTABLE_SETTINGS_HISTORY' then raise; end if; end;
 begin delete from public.lp_settings_history where owner_id=b and settings_revision=0; raise exception 'history deleted'; exception when raise_exception then if sqlerrm<>'IMMUTABLE_SETTINGS_HISTORY' then raise; end if; end;
 begin update public.lp_collections set document=document||'{"note":"synthetic changed"}' where collection_id='DEV-041'; raise exception 'catalog mutable'; exception when raise_exception then if sqlerrm<>'IMMUTABLE_CATALOG_VERSION' then raise; end if; end;
end $change$;
set local role authenticated;
do $replay$
declare t jsonb:=current_setting('lp.e3.first')::jsonb; r jsonb; q jsonb;
begin
 r:=public.lp_stage_commit_session('DEV-041',1,0,t,5);
 if r->>'status'<>'already_applied' then raise exception 'historical exact retry'; end if;
 q:=jsonb_build_object('session_id','e3-rollback-second','date','2026-12-10','base_revision',1,'events',jsonb_build_array(jsonb_build_object('card_id','DEV-001','direction','es-ru','pass',1,'rating','hard')));
 begin perform public.lp_stage_commit_session('DEV-041',1,0,q,null); raise exception 'stale version accepted'; exception when serialization_failure then if sqlerrm<>'SNAPSHOT_CONFLICT' then raise; end if; end;
 r:=public.lp_stage_commit_session('DEV-041',1,1,q,null);
 if r->>'status'<>'applied' or (select count(*) from public.lp_sessions)<>2
 or not exists(select 1 from public.lp_sessions where revision=1 and request->'temporary_attempt_cap'='5'::jsonb and request->'settings_revision'='0'::jsonb)
 or not exists(select 1 from public.lp_sessions where revision=2 and request->'settings_revision'='1'::jsonb)
 then raise exception 'versioned commit mismatch'; end if;
end $replay$;
reset role;
set local role anon;
do $anon$
begin
 begin perform * from public.lp_settings_history; raise exception 'anon history'; exception when insufficient_privilege then null; end;
 begin perform * from public.lp_stage_members; raise exception 'anon stage'; exception when insufficient_privilege then null; end;
end $anon$;
reset role;
select 'PASS: stage RPC admission, history backfill, admission, A/B RLS, delegated/anon denial, direct DML denied, monotonic immutable settings/catalog, historical retry and versioned commit' as result;
