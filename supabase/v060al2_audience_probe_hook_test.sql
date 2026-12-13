begin;
-- Simulated hook inputs under migration owner; auth admin execution needs a live token.
do $$
declare p record; c jsonb; e jsonb; expected jsonb; actual jsonb; n int:=0;
begin
 for p in select * from lalepro_private.al2_audience_probe loop
 n:=n+1;
 c:=jsonb_build_object('aud','authenticated','role','authenticated','is_anonymous',false,'client_id',p.client_id,'sub',p.subject_id,'exp',2000000000,'iat',1999999900,'session_id','00000000-0000-4000-8000-000000000001','user_metadata',jsonb_build_object('arbitrary','preserved'));
 e:=jsonb_build_object('claims',c,'user_id',p.subject_id,'authentication_method','oauth_provider/authorization_code');
 expected:=jsonb_set(c,'{aud}',to_jsonb(p.resource));
 actual:=public.lp_al2_audience_probe_hook(e)->'claims';
 if actual is distinct from expected then raise exception 'AUDIENCE_MAPPING'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{authentication_method}','"token_refresh"'))->'claims' is distinct from expected then raise exception 'REFRESH_MAPPING'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{authentication_method}','"password"'))->'claims' is distinct from c then raise exception 'PASSWORD_CHANGED'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{claims}',c-'client_id'))->'claims' is distinct from c-'client_id' then raise exception 'FIRST_PARTY_CHANGED'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{claims,client_id}','"00000000-0000-4000-8000-000000000099"'))->'claims' is distinct from jsonb_set(c,'{client_id}','"00000000-0000-4000-8000-000000000099"') then raise exception 'WRONG_CLIENT'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{user_id}','"00000000-0000-4000-8000-000000000099"'))->'claims' is distinct from c then raise exception 'WRONG_SUBJECT'; end if;
 if public.lp_al2_audience_probe_hook(jsonb_set(e,'{claims,is_anonymous}','true'))->'claims' is distinct from jsonb_set(c,'{is_anonymous}','true') then raise exception 'ANONYMOUS'; end if;
 end loop;
 if n<>2 then raise exception 'EXPECTED_TWO'; end if;
 if has_function_privilege('authenticated','public.lp_al2_audience_probe_hook(jsonb)','EXECUTE') or has_function_privilege('anon','public.lp_al2_audience_probe_hook(jsonb)','EXECUTE') then raise exception 'PUBLIC_EXEC'; end if;
 if has_table_privilege('authenticated','lalepro_private.al2_audience_probe','SELECT') or has_table_privilege('anon','lalepro_private.al2_audience_probe','SELECT') then raise exception 'PUBLIC_SELECT'; end if;
 if not has_function_privilege('supabase_auth_admin','public.lp_al2_audience_probe_hook(jsonb)','EXECUTE') or not has_table_privilege('supabase_auth_admin','lalepro_private.al2_audience_probe','SELECT') or not has_schema_privilege('supabase_auth_admin','lalepro_private','USAGE') then raise exception 'AUTH_ADMIN_PRIVILEGES'; end if;
 if exists(select 1 from lalepro_private.reader_clients) or exists(select 1 from lalepro_private.reader_grants) then raise exception 'DATA_ACCESS_ENABLED'; end if;
end $$;
select 'PASS: two synthetic subjects, initial and refresh mapping, browser unchanged, wrong client/user/anonymous unchanged, no public exec/select, no reader grants, auth admin privileges' as result;

rollback;
