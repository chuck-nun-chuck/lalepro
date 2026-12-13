-- DEV ONLY. Fixed audience diagnostic, NOT proof of RFC 8707 request binding.
-- No reader_clients or reader_grants; no access to progress.
create table lalepro_private.al2_audience_probe (
 client_id uuid not null, subject_id uuid not null,
 resource text not null check(resource='https://mbciqpgsyxgamdxxlwtw.supabase.co/functions/v1/lalepro-al2-auth'),
 primary key(client_id,subject_id)
);
alter table lalepro_private.al2_audience_probe enable row level security;
revoke all on lalepro_private.al2_audience_probe from public,anon,authenticated;
grant usage on schema lalepro_private to supabase_auth_admin;
grant select on lalepro_private.al2_audience_probe to supabase_auth_admin;
create policy al2_probe_auth_admin_select on lalepro_private.al2_audience_probe for select to supabase_auth_admin using(true);
create function public.lp_al2_audience_probe_hook(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c jsonb := event->'claims'; target text;
begin
 if jsonb_typeof(c) is distinct from 'object' then raise exception 'INVALID_CLAIMS'; end if;
 if event->>'authentication_method' in ('oauth_provider/authorization_code','token_refresh')
 and c->>'role'='authenticated' and c->'is_anonymous'='false'::jsonb
 and event->>'user_id'=c->>'sub' then
 select p.resource into target from lalepro_private.al2_audience_probe p
 where p.client_id::text=c->>'client_id' and p.subject_id::text=c->>'sub';
 if target is not null then c:=jsonb_set(c,'{aud}',to_jsonb(target)); end if;
 end if;
 return jsonb_build_object('claims',c);
end $$;
revoke all on function public.lp_al2_audience_probe_hook(jsonb) from public,anon,authenticated;
grant execute on function public.lp_al2_audience_probe_hook(jsonb) to supabase_auth_admin;
do $$
declare cid uuid;
begin
 if exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants) then raise exception 'READER_ACCESS_MUST_REMAIN_DISABLED'; end if;
 select id into strict cid from auth.oauth_clients
 where deleted_at is null and client_name='ChatGPT' and client_type::text='public'
 and token_endpoint_auth_method='none'
 and redirect_uris ~ '^https://chatgpt[.]com/connector/oauth/[A-Za-z0-9_-]+$';
 insert into lalepro_private.al2_audience_probe(client_id,subject_id,resource)
 select cid,u.id,'https://mbciqpgsyxgamdxxlwtw.supabase.co/functions/v1/lalepro-al2-auth'
 from auth.users u join public.lp_reader_summary s on s.owner_id=u.id and s.collection_id='DEV-041'
 where u.email in ('qa-primary@lalepro.example','qa-sync@lalepro.example')
 and u.email_confirmed_at is not null and not u.is_anonymous;
 if (select count(*) from lalepro_private.al2_audience_probe)<>2 then raise exception 'EXPECTED_TWO_SYNTHETIC_PROFILES'; end if;
end $$;
