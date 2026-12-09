-- Candidate only. Test in disposable PostgreSQL first. Do not apply to a hosted project implicitly.
-- Preserve old pilot collection, fixed intervals, progress revision and receipts.
begin;
create or replace function lalepro_private.capture_initial_settings() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.owner_id is distinct from old.owner_id or new.collection_id is distinct from old.collection_id or new.catalog_version is distinct from old.catalog_version then raise exception 'PILOT_IMMUTABLE_PROFILE'; end if;
  if new.settings is distinct from old.settings then
   if old.collection_id<>'ES-CAFE-A1' or old.catalog_version<>2 or new.progress is distinct from old.progress or new.revision<>old.revision
    or (new.settings - array['revision','level','topic_ids','cards_per_session','new_cards_percent','direction','show_examples','adaptive_load']) is distinct from (old.settings - array['revision','level','topic_ids','cards_per_session','new_cards_percent','direction','show_examples','adaptive_load'])
    or new.settings->'revision' is distinct from to_jsonb((old.settings->>'revision')::int+1) then raise exception 'INVALID_SETTINGS_TRANSITION'; end if;
   insert into public.lp_settings_history values(new.owner_id,new.collection_id,(new.settings->>'revision')::int,new.settings);
  end if;
  return new;
 end if;
 if new.revision<>0 or new.settings->'revision' is distinct from '0'::jsonb or new.progress->'states' is distinct from '{}'::jsonb or new.progress->'sessions' is distinct from '[]'::jsonb or new.progress->'review_log' is distinct from '[]'::jsonb then raise exception 'PILOT_EMPTY_PROFILE_REQUIRED'; end if;
 insert into public.lp_settings_history values(new.owner_id,new.collection_id,0,new.settings);
 return new;
end $$;

create function lalepro_private.change_learning_settings(p_base_revision bigint,p_settings_revision integer,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.lp_learning%rowtype; c jsonb; next_settings jsonb; u uuid:=auth.uid();
begin
 if not lalepro_private.pilot_access() then raise exception 'PILOT_ACCESS_DENIED' using errcode='42501'; end if;
 if jsonb_typeof(p_patch) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_patch))<>7 or not (p_patch ?& array['level','topic_ids','cards_per_session','new_cards_percent','direction','show_examples','adaptive_load']) then raise exception 'INVALID_SETTINGS'; end if;
 if jsonb_typeof(p_patch->'level') is distinct from 'string' or not coalesce(p_patch->>'level' in ('A1','A2'),false)
 or jsonb_typeof(p_patch->'direction') is distinct from 'string' or not coalesce(p_patch->>'direction' in ('forward','reverse','mixed'),false)
 or jsonb_typeof(p_patch->'cards_per_session') is distinct from 'number' or not coalesce(p_patch->>'cards_per_session'~'^[0-9]{1,3}$',false)
 or jsonb_typeof(p_patch->'new_cards_percent') is distinct from 'number' or not coalesce(p_patch->>'new_cards_percent'~'^[0-9]{1,3}$',false)
 or jsonb_typeof(p_patch->'show_examples') is distinct from 'boolean' or jsonb_typeof(p_patch->'adaptive_load') is distinct from 'boolean'
 or jsonb_typeof(p_patch->'topic_ids') is distinct from 'array' then raise exception 'INVALID_SETTINGS'; end if;
 if (p_patch->>'cards_per_session')::int not between 5 and 100 or (p_patch->>'new_cards_percent')::int not between 0 and 100 or jsonb_array_length(p_patch->'topic_ids') not between 1 and 12 then raise exception 'INVALID_SETTINGS'; end if;
 select * into l from public.lp_learning where owner_id=u and collection_id='ES-CAFE-A1' and catalog_version=2 for update;
 if not found then raise exception 'LEARNING_NOT_FOUND' using errcode='42501'; end if;
 select document into strict c from public.lp_collections where collection_id=l.collection_id and version=l.catalog_version;
 if exists(select 1 from jsonb_array_elements(p_patch->'topic_ids') t where jsonb_typeof(t)<>'string' or not exists(select 1 from jsonb_array_elements(c->'topics') x where x->'id'=t))
 or (select count(distinct t) from jsonb_array_elements(p_patch->'topic_ids') t)<>jsonb_array_length(p_patch->'topic_ids')
 or not exists(select 1 from jsonb_array_elements(c->'cards') x where x->>'level'=p_patch->>'level' and exists(select 1 from jsonb_array_elements_text(x->'topics') t where (p_patch->'topic_ids') ? t)) then raise exception 'INVALID_SETTINGS_TOPICS'; end if;
 if l.revision is distinct from p_base_revision then raise exception 'STALE_REVISION' using errcode='40001'; end if;
 next_settings:=l.settings||p_patch;
 if next_settings=l.settings then return jsonb_build_object('status','unchanged','settings',l.settings); end if;
 if (l.settings->>'revision')::int is distinct from p_settings_revision then raise exception 'SNAPSHOT_CONFLICT' using errcode='40001'; end if;
 next_settings:=jsonb_set(next_settings,'{revision}',to_jsonb(p_settings_revision+1));
 update public.lp_learning set settings=next_settings where owner_id=u and collection_id=l.collection_id;
 return jsonb_build_object('status','applied','settings',next_settings);
end $$;
revoke all on function lalepro_private.change_learning_settings(bigint,integer,jsonb) from public,anon,authenticated;
grant execute on function lalepro_private.change_learning_settings(bigint,integer,jsonb) to authenticated;
create function public.lp_change_learning_settings(p_base_revision bigint,p_settings_revision integer,p_patch jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select lalepro_private.change_learning_settings(p_base_revision,p_settings_revision,p_patch)
$$;
revoke all on function public.lp_change_learning_settings(bigint,integer,jsonb) from public,anon,authenticated;
grant execute on function public.lp_change_learning_settings(bigint,integer,jsonb) to authenticated;
commit;
