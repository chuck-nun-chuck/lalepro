begin;
select set_config('lp.a',(select owner_id::text from public.lp_learning where collection_id='DEV-041' order by owner_id limit 1),true);
select set_config('lp.b',(select owner_id::text from public.lp_learning where collection_id='DEV-041' order by owner_id offset 1 limit 1),true);
select set_config('request.jwt.claim.sub',current_setting('lp.a'),true),set_config('request.jwt.claims',json_build_object('sub',current_setting('lp.a'),'role','authenticated')::text,true);
set local role authenticated;
do $test$
declare a jsonb:=$json${"session_id":"dev041-01","date":"2026-12-08","base_revision":0,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-003","direction":"es-ru","pass":1,"rating":"unknown"},{"card_id":"DEV-004","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-005","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-006","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":2,"rating":"known"},{"card_id":"DEV-003","direction":"es-ru","pass":2,"rating":"unknown"}]}$json$; b jsonb:=$json${"session_id":"dev041-02","date":"2026-12-09","base_revision":1,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-003","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-004","direction":"es-ru","pass":1,"rating":"unknown"},{"card_id":"DEV-005","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-006","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-004","direction":"es-ru","pass":2,"rating":"known"},{"card_id":"DEV-005","direction":"es-ru","pass":2,"rating":"unknown"},{"card_id":"DEV-007","direction":"es-ru","pass":1,"rating":"known"}]}$json$; x jsonb; bad jsonb; 
begin
 if auth.uid() is distinct from current_setting('lp.a')::uuid then raise exception 'AUTH_CONTEXT'; end if;
 if (select count(*) from public.lp_learning where collection_id='DEV-041')<>1 then raise exception 'RLS_READ'; end if;
 x:=public.lp_commit_session('DEV-041',1,0,a);
 if x->>'status'<>'applied' or md5((x->'progress')::text)<>'01b085967c8fdef9b643691879307ca7' then raise exception 'PARITY_1 actual %',md5((x->'progress')::text); end if;
 x:=public.lp_commit_session('DEV-041',1,0,a);
 if x->>'status'<>'already_applied' or md5((x->'progress')::text)<>'01b085967c8fdef9b643691879307ca7' then raise exception 'RETRY'; end if;
 begin perform public.lp_commit_session('DEV-041',1,0,jsonb_set(a,'{events,0,rating}','"hard"')); raise exception 'conflicting retry accepted';
 exception when unique_violation then if sqlerrm<>'SESSION_ID_CONFLICT' then raise; end if; end;
 begin perform public.lp_commit_session('DEV-041',1,0,jsonb_set(a,'{session_id}','"stale"')); raise exception 'stale accepted';
 exception when serialization_failure then if sqlerrm<>'STALE_REVISION' then raise; end if; end;
 begin perform public.lp_commit_session('DEV-041',2,0,b); raise exception 'wrong catalog accepted';
 exception when serialization_failure then if sqlerrm<>'SNAPSHOT_CONFLICT' then raise; end if; end;
 begin perform public.lp_commit_session('DEV-041',1,99,b); raise exception 'wrong settings accepted';
 exception when serialization_failure then if sqlerrm<>'SNAPSHOT_CONFLICT' then raise; end if; end;
 bad:=jsonb_set(b,'{events,1,card_id}','"NOT-A-CARD"');
 begin perform public.lp_commit_session('DEV-041',1,0,bad); raise exception 'invalid accepted';
 exception when raise_exception then if sqlerrm<>'INVALID_EVENT' then raise; end if; end;
 if (select revision from public.lp_learning where collection_id='DEV-041')<>1 or (select count(*) from public.lp_sessions where collection_id='DEV-041')<>1 or (select count(*) from public.lp_review_events where collection_id='DEV-041')<>8 then raise exception 'ATOMICITY'; end if;
 x:=public.lp_commit_session('DEV-041',1,0,b);
 if x->>'status'<>'applied' or md5((x->'progress')::text)<>'1395597a3fc2e513b504bb466658817e' then raise exception 'PARITY_2 actual %',md5((x->'progress')::text); end if;
 x:=public.lp_commit_session('DEV-041',1,0,a);
 if x->>'status'<>'already_applied' or md5((x->'progress')::text)<>'1395597a3fc2e513b504bb466658817e' then raise exception 'LATE_RETRY'; end if;
 if (select count(*) from public.lp_sessions where collection_id='DEV-041')<>2 or (select count(*) from public.lp_review_events where collection_id='DEV-041')<>17 then raise exception 'AUDIT_COUNTS'; end if;
 begin update public.lp_learning set revision=0 where collection_id='DEV-041'; raise exception 'direct update allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.lp_sessions(owner_id,collection_id,session_id,revision,request,summary) values(auth.uid(),'DEV-041','direct',3,'{}','{}'); raise exception 'direct insert allowed'; exception when insufficient_privilege then null; end;
end $test$;
reset role;
select set_config('request.jwt.claim.sub',current_setting('lp.b'),true),set_config('request.jwt.claims',json_build_object('sub',current_setting('lp.b'),'role','authenticated')::text,true);
set local role authenticated;
do $test$
declare x jsonb;
begin
 if auth.uid() is distinct from current_setting('lp.b')::uuid then raise exception 'AUTH_CONTEXT_B'; end if;
 if (select count(*) from public.lp_learning where collection_id='DEV-041')<>1 or (select revision from public.lp_learning where collection_id='DEV-041')<>0 or exists(select 1 from public.lp_sessions where collection_id='DEV-041') or exists(select 1 from public.lp_review_events where collection_id='DEV-041') then raise exception 'RLS_B'; end if;
 x:=public.lp_commit_session('DEV-041',1,0,$json${"session_id":"dev041-01","date":"2026-12-08","base_revision":0,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-003","direction":"es-ru","pass":1,"rating":"unknown"},{"card_id":"DEV-004","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-005","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-006","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":2,"rating":"known"},{"card_id":"DEV-003","direction":"es-ru","pass":2,"rating":"unknown"}]}$json$);
 if x->>'status'<>'applied' or md5((x->'progress')::text)<>'01b085967c8fdef9b643691879307ca7' then raise exception 'B_INDEPENDENT'; end if;
end $test$;
reset role;
set local role anon;
do $test$ begin
 begin perform public.lp_commit_session('DEV-041',1,0,'{}'); raise exception 'anon RPC allowed'; exception when insufficient_privilege then null; end;
 begin perform revision from public.lp_learning; raise exception 'anon read allowed'; exception when insufficient_privilege then null; end;
end $test$;
reset role;
select 'PASS' as result, count(*) as learners, sum(revision) as committed_revisions,(select count(*) from public.lp_sessions) as sessions,(select count(*) from public.lp_review_events) as events from public.lp_learning where collection_id='DEV-041';
rollback;
