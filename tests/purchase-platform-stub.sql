-- LOCAL DISPOSABLE DATABASE ONLY: mock the Supabase-managed Auth and Storage schemas.
create role service_role nologin bypassrls;
alter table auth.users add column raw_app_meta_data jsonb default '{}'::jsonb;
alter table auth.users add column raw_user_meta_data jsonb default '{}'::jsonb;
alter table auth.users add column email text;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated,anon;
grant select,insert,delete on storage.objects to authenticated;
