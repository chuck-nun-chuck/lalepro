-- v0.4.4b3: DEV only. No real data, OAuth clients or consent seeded.
-- Existing authenticated tokens without client_id keep the browser path.
create function lalepro_private.reader_first_party()
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_typeof(auth.jwt())='object' and not (auth.jwt() ? 'client_id') and auth.uid() is not null,false)
$$;
revoke all on function lalepro_private.reader_first_party() from public,anon,authenticated;
grant execute on function lalepro_private.reader_first_party() to authenticated;

-- Restrictive policies AND existing permissive policies. Includes old probe INSERT.
create policy lp_reader_first_party on public.lp_collections as restrictive for all to authenticated
 using (lalepro_private.reader_first_party()) with check (lalepro_private.reader_first_party());
create policy lp_reader_first_party on public.lp_learning as restrictive for all to authenticated
 using (lalepro_private.reader_first_party()) with check (lalepro_private.reader_first_party());
create policy lp_reader_first_party on public.lp_sessions as restrictive for all to authenticated
 using (lalepro_private.reader_first_party()) with check (lalepro_private.reader_first_party());
create policy lp_reader_first_party on public.lp_review_events as restrictive for all to authenticated
 using (lalepro_private.reader_first_party()) with check (lalepro_private.reader_first_party());
create policy lp_reader_first_party on public.lalepro_connectivity_probe as restrictive for all to authenticated
 using (lalepro_private.reader_first_party()) with check (lalepro_private.reader_first_party());

-- Preserve original implementation, but make it unreachable by client roles.
alter function lalepro_private.commit_session(text,integer,integer,jsonb,integer) rename to commit_session_v041;
revoke all on function lalepro_private.commit_session_v041(text,integer,integer,jsonb,integer) from public,anon,authenticated;
create function lalepro_private.commit_session(p_collection text,p_catalog_version integer,p_settings_revision integer,p_session jsonb,p_cap integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not lalepro_private.reader_first_party() then raise exception 'DELEGATED_WRITE_DENIED' using errcode='42501'; end if;
 return lalepro_private.commit_session_v041(p_collection,p_catalog_version,p_settings_revision,p_session,p_cap);
end $$;
revoke all on function lalepro_private.commit_session(text,integer,integer,jsonb,integer) from public,anon,authenticated;
grant execute on function lalepro_private.commit_session(text,integer,integer,jsonb,integer) to authenticated;
create or replace function public.lp_commit_session(p_collection text,p_catalog_version integer,p_settings_revision integer,p_session jsonb,p_cap integer default null)
returns jsonb language sql security invoker set search_path='' as $$
 select lalepro_private.commit_session(p_collection,p_catalog_version,p_settings_revision,p_session,p_cap)
$$;

create table lalepro_private.reader_clients (
 client_id uuid primary key, enabled boolean not null default false
);
create table lalepro_private.reader_grants (
 owner_id uuid not null references auth.users(id) on delete cascade,
 client_id uuid not null references lalepro_private.reader_clients(client_id) on delete cascade,
 expires_at timestamptz not null,
 primary key(owner_id,client_id)
);
alter table lalepro_private.reader_clients enable row level security;
alter table lalepro_private.reader_grants enable row level security;
revoke all on lalepro_private.reader_clients,lalepro_private.reader_grants from public,anon,authenticated;

-- Expose only counters, never full progress, owner ID, sessions or events.
create table public.lp_reader_summary (
 owner_id uuid not null,
 collection_id text not null check(collection_id='DEV-041'),
 revision bigint not null check(revision>=0),
 sessions int not null check(sessions>=0),
 ratings int not null check(ratings>=0),
 primary key(owner_id,collection_id),
 foreign key(owner_id,collection_id) references public.lp_learning(owner_id,collection_id) on delete cascade
);
alter table public.lp_reader_summary enable row level security;
revoke all on public.lp_reader_summary from public,anon,authenticated;
grant select(collection_id,revision,sessions,ratings) on public.lp_reader_summary to authenticated;

create function lalepro_private.reader_allowed(p_owner uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_owner=auth.uid() and (auth.jwt()->>'role')='authenticated'
 and exists(select 1 from auth.users u where u.id=auth.uid() and not u.is_anonymous and u.email_confirmed_at is not null)
 and exists(select 1 from lalepro_private.reader_grants g join lalepro_private.reader_clients c using(client_id)
 where g.owner_id=auth.uid() and c.enabled and c.client_id::text=auth.jwt()->>'client_id' and g.expires_at>now()),false)
$$;
revoke all on function lalepro_private.reader_allowed(uuid) from public,anon,authenticated;
grant execute on function lalepro_private.reader_allowed(uuid) to authenticated;
create policy lp_reader_own on public.lp_reader_summary for select to authenticated
 using (collection_id='DEV-041' and lalepro_private.reader_allowed(owner_id));

-- Only first-party signed-in owner can grant/revoke. No caller-supplied owner.
create function lalepro_private.reader_consent(p_client_id uuid,p_allow boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not lalepro_private.reader_first_party() or p_allow is null
 or not exists(select 1 from auth.users u where u.id=auth.uid() and not u.is_anonymous and u.email_confirmed_at is not null)
 or not exists(select 1 from public.lp_learning l where l.owner_id=auth.uid() and l.collection_id='DEV-041')
 then raise exception 'CONSENT_DENIED' using errcode='42501'; end if;
 if p_allow then
  if not exists(select 1 from lalepro_private.reader_clients c where c.client_id=p_client_id and c.enabled)
  then raise exception 'CLIENT_NOT_ALLOWED' using errcode='42501'; end if;
  insert into lalepro_private.reader_grants(owner_id,client_id,expires_at) values(auth.uid(),p_client_id,now()+interval '30 days')
  on conflict(owner_id,client_id) do update set expires_at=excluded.expires_at;
 else
  delete from lalepro_private.reader_grants where owner_id=auth.uid() and client_id=p_client_id;
 end if;
 return p_allow;
end $$;
revoke all on function lalepro_private.reader_consent(uuid,boolean) from public,anon,authenticated;
grant execute on function lalepro_private.reader_consent(uuid,boolean) to authenticated;
create function public.lp_reader_consent(p_client_id uuid,p_allow boolean)
returns boolean language sql security invoker set search_path='' as $$
 select lalepro_private.reader_consent(p_client_id,p_allow)
$$;
revoke all on function public.lp_reader_consent(uuid,boolean) from public,anon,authenticated;
grant execute on function public.lp_reader_consent(uuid,boolean) to authenticated;

-- Keep the summary transactionally current for browser commits. Only DEV-041.
create function lalepro_private.reader_sync_summary()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.collection_id='DEV-041' then
 insert into public.lp_reader_summary(owner_id,collection_id,revision,sessions,ratings)
 values(new.owner_id,new.collection_id,new.revision,jsonb_array_length(new.progress->'sessions'),jsonb_array_length(new.progress->'review_log'))
 on conflict(owner_id,collection_id) do update set revision=excluded.revision,sessions=excluded.sessions,ratings=excluded.ratings;
 end if;
 return new;
end $$;
revoke all on function lalepro_private.reader_sync_summary() from public,anon,authenticated;
create trigger lp_reader_sync_summary after insert or update of progress,revision on public.lp_learning
 for each row execute function lalepro_private.reader_sync_summary();
insert into public.lp_reader_summary(owner_id,collection_id,revision,sessions,ratings)
 select owner_id,collection_id,revision,jsonb_array_length(progress->'sessions'),jsonb_array_length(progress->'review_log')
 from public.lp_learning where collection_id='DEV-041';
