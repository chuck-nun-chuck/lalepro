-- Admit OAuth sessions from the operator-managed client list.
-- Rollback in one transaction (BEGIN ... COMMIT):
-- Restore pilot_access() from v044f3_schema.sql and change_learning_settings()
-- from v050_settings_candidate.sql. Execute only those two definitions with
-- CREATE OR REPLACE FUNCTION in place of CREATE FUNCTION, preserving grants.
-- Then run DROP TABLE lalepro_private.agent_clients before COMMIT.
begin;

create table lalepro_private.agent_clients (
 client_id uuid primary key,
 label text not null,
 enabled boolean not null default false
);
alter table lalepro_private.agent_clients enable row level security;
revoke all on lalepro_private.agent_clients from public,anon,authenticated;

create or replace function lalepro_private.pilot_access()
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(
 auth.uid() is not null
 and auth.jwt()->>'role'='authenticated'
 and auth.jwt()->>'aud'='authenticated'
 and auth.jwt()->>'iss'='https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1'
 and auth.jwt()->>'is_anonymous'='false'
 and exists (
 select 1 from lalepro_private.pilot_members m
 join auth.users u on u.id=m.owner_id
 join auth.sessions a on a.user_id=u.id
 where m.owner_id=auth.uid() and m.enabled
 and u.email_confirmed_at is not null and not u.is_anonymous
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and a.id::text=auth.jwt()->>'session_id'
 and (a.not_after is null or a.not_after>now())
 and (
  (not (auth.jwt() ? 'client_id') and a.oauth_client_id is null)
  or (auth.jwt()->>'client_id'=a.oauth_client_id::text and exists (
   select 1 from lalepro_private.agent_clients c
   where c.client_id=a.oauth_client_id and c.enabled
  ))
 )
 ),false)
$$;
revoke all on function lalepro_private.pilot_access() from public,anon,authenticated;
grant execute on function lalepro_private.pilot_access() to authenticated;

create or replace function lalepro_private.change_learning_settings(p_base_revision bigint,p_settings_revision integer,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.lp_learning%rowtype; c jsonb; next_settings jsonb; u uuid:=auth.uid();
begin
 if auth.jwt() ? 'client_id' then raise exception 'AGENT_SETTINGS_DENIED' using errcode='42501'; end if;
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

commit;
