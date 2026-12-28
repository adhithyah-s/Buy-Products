-- WIN: apply in a Supabase project, using the SQL editor or Supabase CLI.
-- Public discovery is restricted to authenticated business accounts.
begin;
create table public.staff_roles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('admin','mediator'))
);
alter table public.staff_roles enable row level security;
create policy own_role on public.staff_roles for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.staff_roles from anon, authenticated;
grant select on public.staff_roles to authenticated;

create table public.listings (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
 company text not null check (length(btrim(company)) between 2 and 120),
 name text not null check (length(btrim(name)) between 2 and 120),
 category text not null check (category in ('Metal','Plastic','Mineral','Organic','Textile')),
 quantity numeric(12,2) not null check (quantity between 0.01 and 1000000),
 price numeric(12,2) not null check (price between 0 and 10000000),
 city text not null check (length(btrim(city)) between 2 and 120),
 status text not null default 'available' check (status in ('available','reserved','exchanged')),
 created_at timestamptz not null default now()
);
create index listings_owner_idx on public.listings(owner_id,created_at desc);
create index listings_available_category_idx on public.listings(category,created_at desc) where status='available';
alter table public.listings enable row level security;
create policy marketplace_read on public.listings for select to authenticated using (true);
create policy create_own_listing on public.listings for insert to authenticated
 with check (owner_id=(select auth.uid()) and status='available');
revoke all on public.listings from anon,authenticated;
grant select,insert on public.listings to authenticated;

create table public.exchanges (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.listings(id) on delete restrict,
 buyer_id uuid not null references auth.users(id) on delete restrict,
 seller_id uuid not null references auth.users(id) on delete restrict,
 material text not null,
 quantity numeric(12,2) not null check(quantity between 0.01 and 1000000),
 status text not null default 'pending' check(status in ('pending','accepted','rejected','completed')),
 inspection text not null default 'pending' check(inspection in ('pending','passed','failed')),
 created_at timestamptz not null default now(),
 check(buyer_id<>seller_id),
 check(status<>'completed' or inspection='passed')
);
create index exchanges_listing_idx on public.exchanges(listing_id);
create index exchanges_buyer_idx on public.exchanges(buyer_id,created_at desc);
create index exchanges_seller_idx on public.exchanges(seller_id,created_at desc);
create unique index one_active_buyer_request on public.exchanges(listing_id,buyer_id) where status in ('pending','accepted');
create unique index one_accepted_exchange on public.exchanges(listing_id) where status in ('accepted','completed');
alter table public.exchanges enable row level security;
create policy party_or_staff_read on public.exchanges for select to authenticated using (
 buyer_id=(select auth.uid()) or seller_id=(select auth.uid()) or
 exists(select 1 from public.staff_roles where user_id=(select auth.uid()))
);
revoke all on public.exchanges from anon,authenticated;
grant select on public.exchanges to authenticated;

create table public.exchange_events (
 id bigint generated always as identity primary key,
 exchange_id uuid not null references public.exchanges(id),
 actor_id uuid not null references auth.users(id),
 action text not null,
 created_at timestamptz not null default now()
);
create index exchange_events_exchange_idx on public.exchange_events(exchange_id,created_at);
create index exchange_events_actor_idx on public.exchange_events(actor_id);
alter table public.exchange_events enable row level security;
create policy event_party_read on public.exchange_events for select to authenticated using (
 exists(select 1 from public.exchanges e where e.id=exchange_id)
);
revoke all on public.exchange_events from anon,authenticated;
grant select on public.exchange_events to authenticated;

-- Writes only occur through these narrow, authenticated state transitions.
create function public.request_exchange(target_listing uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare l public.listings; actor uuid:=auth.uid(); result uuid;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 select * into l from public.listings where id=target_listing for update;
 if not found or l.status<>'available' then raise exception 'Material unavailable'; end if;
 if l.owner_id=actor then raise exception 'You cannot request your own material'; end if;
 insert into public.exchanges(listing_id,buyer_id,seller_id,material,quantity)
 values(l.id,actor,l.owner_id,l.name,l.quantity) returning id into result;
 insert into public.exchange_events(exchange_id,actor_id,action) values(result,actor,'requested');
 return result;
end $$;
revoke all on function public.request_exchange(uuid) from public,anon;
grant execute on function public.request_exchange(uuid) to authenticated;

create function public.transition_exchange(exchange_id uuid,action text) returns void
language plpgsql security definer set search_path='' as $$
declare e public.exchanges; l public.listings; lid uuid; actor uuid:=auth.uid(); reviewer boolean;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 select listing_id into lid from public.exchanges where id=exchange_id;
 if not found then raise exception 'Request unavailable'; end if;
 -- All mutation paths lock listing first, preventing competing accept operations.
 select * into l from public.listings where id=lid for update;
 select * into e from public.exchanges where id=exchange_id for update;
 select exists(select 1 from public.staff_roles where user_id=actor and role in ('admin','mediator')) into reviewer;
 if action in ('accepted','rejected') then
   if actor<>e.seller_id or e.status<>'pending' then raise exception 'Only the supplier can resolve a pending request'; end if;
   if action='accepted' then
     if l.status<>'available' then raise exception 'Material unavailable'; end if;
     update public.listings set status='reserved' where id=l.id;
     insert into public.exchange_events(exchange_id,actor_id,action)
       select id,actor,'rejected: another request accepted' from public.exchanges where listing_id=l.id and id<>e.id and status='pending';
     update public.exchanges set status='rejected' where listing_id=l.id and id<>e.id and status='pending';
   end if;
   update public.exchanges set status=action where id=e.id;
 elsif action in ('pass','fail') then
   if not reviewer or actor in (e.buyer_id,e.seller_id) or e.status<>'accepted' or e.inspection<>'pending' then
     raise exception 'An independent assigned reviewer must inspect an accepted request';
   end if;
   update public.exchanges set inspection=case when action='pass' then 'passed' else 'failed' end where id=e.id;
 elsif action='completed' then
   if actor<>e.seller_id or e.status<>'accepted' or e.inspection<>'passed' then raise exception 'Only an inspected, accepted exchange can be completed by its supplier'; end if;
   update public.exchanges set status='completed' where id=e.id;
   update public.listings set status='exchanged' where id=l.id;
 else
   raise exception 'Unsupported action';
 end if;
 insert into public.exchange_events(exchange_id,actor_id,action) values(e.id,actor,action);
end $$;
revoke all on function public.transition_exchange(uuid,text) from public,anon;
grant execute on function public.transition_exchange(uuid,text) to authenticated;
commit;
