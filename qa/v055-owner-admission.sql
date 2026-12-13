-- Operator-only transaction body; set lalepro.owner_uuid via SET LOCAL in the caller.
-- Run only after exact published personal build verification and explicit authorization.
-- Never create or reset Auth users here. No real email/password/UUID in source.
lock table public.lp_learning, public.lp_collections, public.lp_sessions, public.lp_review_events, public.lp_settings_history, lalepro_private.pilot_members in share row exclusive mode;
do $admit$
declare u uuid:=current_setting('lalepro.owner_uuid')::uuid; s jsonb;
begin
 if (select count(*) from auth.users)<>4 or (select count(*) from auth.sessions)<>0 or (select count(*) from auth.refresh_tokens where not revoked)<>0 or (select count(*) from auth.oauth_clients)<>0 then raise exception 'UNEXPECTED_AUTH_BASELINE'; end if;
 if not exists(select 1 from auth.users where id=u and email_confirmed_at is not null and not is_anonymous and email is not null and lower(email) not like '%@lalepro.example' and deleted_at is null and (banned_until is null or banned_until<=now())) then raise exception 'UNCONFIRMED_OWNER'; end if;
 if (select count(*) from lalepro_private.pilot_members where enabled)<>2 or exists(select 1 from lalepro_private.pilot_members where owner_id=u) or exists(select 1 from public.lp_learning where owner_id=u or progress->>'note'='Personal learning') then raise exception 'DO_NOT_RESET_OR_ADMIT_SECOND_OWNER'; end if;
 if (select count(*) from public.lp_learning)<>4 or (select count(*) from public.lp_collections)<>2 or (select count(*) from public.lp_learning where collection_id='ES-CAFE-A1' and progress->>'note'='Synthetic learning QA only')<>2 then raise exception 'UNEXPECTED_LEARNING_BASELINE'; end if;
 if (select jsonb_array_length(document->'cards') from public.lp_collections where collection_id='ES-CAFE-A1' and version=2) is distinct from 600 then raise exception 'CATALOG_NOT_READY'; end if;
 select h.document into strict s from public.lp_settings_history h join auth.users a on a.id=h.owner_id where a.email='pilot-qa-a@lalepro.example' and h.collection_id='ES-CAFE-A1' and h.settings_revision=0;
 if s->'revision' is distinct from '0'::jsonb then raise exception 'INITIAL_SETTINGS_INVALID'; end if;
 insert into lalepro_private.pilot_members(owner_id,enabled) values(u,true);
 insert into public.lp_learning(owner_id,collection_id,catalog_version,settings,progress) values(u,'ES-CAFE-A1',2,s,'{"schema_version":1,"revision":0,"collection_id":"ES-CAFE-A1","states":{},"review_log":[],"sessions":[],"note":"Personal learning"}'::jsonb);
 if not exists(select 1 from public.lp_settings_history where owner_id=u and collection_id='ES-CAFE-A1' and settings_revision=0 and document=s) then raise exception 'HISTORY_NOT_CAPTURED'; end if;
end $admit$;
