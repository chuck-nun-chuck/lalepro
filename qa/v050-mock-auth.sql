-- Disposable CI PostgreSQL only. No Supabase connection or real credentials.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean not null default false,deleted_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),oauth_client_id uuid,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to authenticated,anon;
insert into auth.users(id,email,email_confirmed_at) values
('00000000-0000-4000-8000-000000000001','pilot-qa-a@lalepro.example',now()),
('00000000-0000-4000-8000-000000000002','pilot-qa-b@lalepro.example',now()),
('00000000-0000-4000-8000-000000000003','pilot-qa-c@lalepro.example',now());
insert into auth.sessions(id,user_id) select id,id from auth.users;
