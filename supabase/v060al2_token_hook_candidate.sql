-- DEV only; do not activate the hook before registering an approved OAuth client.
-- Candidate fixed-resource hook; this does NOT prove RFC8707 resource-request validation.
create function public.lp_al2_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c jsonb := event->'claims';
begin
 if jsonb_typeof(c) is distinct from 'object' then raise exception 'INVALID_CLAIMS'; end if;
 if exists(select 1 from lalepro_private.reader_clients r
   where r.enabled and r.client_id::text=c->>'client_id') then
   c:=jsonb_set(c,'{aud}',to_jsonb('https://mbciqpgsyxgamdxxlwtw.supabase.co/functions/v1/lalepro-al2-auth'::text));
 end if;
 return jsonb_build_object('claims',c);
end $$;
revoke all on function public.lp_al2_access_token_hook(jsonb) from public,anon,authenticated;
grant execute on function public.lp_al2_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema lalepro_private to supabase_auth_admin;
grant select(client_id,enabled) on lalepro_private.reader_clients to supabase_auth_admin;
create policy lp_al2_hook_read on lalepro_private.reader_clients for select to supabase_auth_admin using (true);
