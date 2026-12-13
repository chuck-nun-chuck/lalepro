-- Synthetic CI only. Actual PostgreSQL role permissions, simulated auth claims.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated","iss":"https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1","is_anonymous":"false","session_id":"00000000-0000-4000-8000-000000000001"}',true);
do $test$
declare patch jsonb:='{"level":"A2","topic_ids":["work_communication"],"cards_per_session":5,"new_cards_percent":100,"direction":"reverse","show_examples":false,"adaptive_load":false}'; result jsonb; s jsonb; c jsonb; p jsonb; pair jsonb; t jsonb; original jsonb; old_session jsonb;
begin
 select settings,progress into s,p from public.lp_learning where collection_id='ES-CAFE-A1';
 original:=s;
 if (select count(*) from public.lp_learning where collection_id='ES-CAFE-A1')<>1 or p->>'revision'<>'0' then raise exception 'isolation failed'; end if;
 begin
  update public.lp_learning set revision=8 where collection_id='ES-CAFE-A1'; raise exception 'direct write unexpectedly allowed';
 exception when insufficient_privilege then null; end;
 result:=public.lp_commit_session('ES-CAFE-A1',2,0,'{"session_id":"first","date":"2026-12-09","base_revision":0,"events":[{"card_id":"ES-CAFE-001","direction":"es-ru","pass":1,"rating":"known"}]}',null);
 if result->>'status'<>'applied' then raise exception 'commit failed'; end if;
 old_session:='{"session_id":"first","date":"2026-12-09","base_revision":0,"events":[{"card_id":"ES-CAFE-001","direction":"es-ru","pass":1,"rating":"known"}]}';
 result:=public.lp_change_learning_settings(1,0,patch);
 if result->>'status'<>'applied' or result->'settings'->>'revision'<>'1' then raise exception 'settings failed'; end if;
 if (select count(*) from public.lp_settings_history where collection_id='ES-CAFE-A1')<>2 or (select document from public.lp_settings_history where collection_id='ES-CAFE-A1' and settings_revision=0)<>original then raise exception 'settings history failed'; end if;
 result:=public.lp_change_learning_settings(1,0,patch);
 if result->>'status'<>'unchanged' then raise exception 'settings retry failed'; end if;
 begin
  perform public.lp_change_learning_settings(1,0,patch||'{"level":"A1"}');raise exception 'stale settings accepted';
 exception when serialization_failure then null; end;
 begin
  perform public.lp_change_learning_settings(0,1,patch);raise exception 'stale progress accepted';
 exception when serialization_failure then null; end;
 begin
  perform public.lp_change_learning_settings(1,1,patch||'{"interval_days":[9]}');raise exception 'immutable setting accepted';
 exception when raise_exception then if sqlerrm<>'INVALID_SETTINGS' then raise; end if; end;
 begin
  perform public.lp_change_learning_settings(1,1,patch||'{"topic_ids":["work_communication","work_communication"]}');raise exception 'duplicate topic accepted';
 exception when raise_exception then if sqlerrm<>'INVALID_SETTINGS_TOPICS' then raise; end if; end;
 result:=public.lp_commit_session('ES-CAFE-A1',2,0,old_session,null);
 if result->>'status'<>'already_applied' or result->'progress'->>'revision'<>'1' then raise exception 'historical retry failed'; end if;
 begin
  perform public.lp_commit_session('ES-CAFE-A1',2,0,old_session||'{"session_id":"stale","base_revision":1}',null);raise exception 'old settings accepted';
 exception when serialization_failure then null; end;
 select settings,progress into s,p from public.lp_learning where collection_id='ES-CAFE-A1';
 select document into c from public.lp_collections where collection_id='ES-CAFE-A1' and version=2;
 -- Pick the first reverse card for this configured level/topic, then commit with current settings.
 select jsonb_build_object('card_id',x->>'id','direction','ru-es','rating','hard','pass',1) into pair from jsonb_array_elements(c->'cards') x where x->>'level'='A2' and (x->'topics') ? 'work_communication' order by x->>'id' collate "C" limit 1;
 t:=jsonb_build_object('session_id','second','date','2026-12-09','base_revision',1,'events',jsonb_build_array(pair));
 result:=public.lp_commit_session('ES-CAFE-A1',2,1,t,null);
 if result->>'status'<>'applied' or result->'progress'->>'revision'<>'2' or (select count(*) from public.lp_sessions where collection_id='ES-CAFE-A1')<>2 then raise exception 'second commit failed'; end if;
 if (select count(*) from public.lp_review_events where collection_id='ES-CAFE-A1')<>2 then raise exception 'event parity failed'; end if;
end $test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","aud":"authenticated","iss":"https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1","is_anonymous":"false","session_id":"00000000-0000-4000-8000-000000000002"}',true);
do $$ begin
 if (select revision from public.lp_learning where collection_id='ES-CAFE-A1')<>0 or exists(select 1 from public.lp_sessions where collection_id='ES-CAFE-A1') then raise exception 'cross-account leak'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated","aud":"authenticated","iss":"https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1","is_anonymous":"false","session_id":"00000000-0000-4000-8000-000000000003"}',true);
do $$ begin
 if exists(select 1 from public.lp_learning) or exists(select 1 from public.lp_collections) then raise exception 'nonmember reads'; end if;
 begin perform public.lp_change_learning_settings(0,0,'{}');raise exception 'nonmember settings allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.lp_change_learning_settings(0,0,'{}');raise exception 'anon settings allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS PostgreSQL QA catalog, settings history, exact retry, stale checks, direct-write refusal and A/B/C/anon isolation';
