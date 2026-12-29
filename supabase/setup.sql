-- Run this entire file once in the WIN project's Supabase SQL Editor.
DO $setup$
BEGIN
IF to_regclass('public.listings') IS NULL THEN
-- WIN: apply in a Supabase project, using the SQL editor or Supabase CLI.
-- Public discovery is restricted to authenticated business accounts.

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


END IF;
END $setup$;
begin;
alter table public.listings add column if not exists address text;
alter table public.listings drop constraint if exists listings_address_length;
alter table public.listings add constraint listings_address_length check (address is null or length(btrim(address)) between 10 and 500);
drop policy if exists require_pickup_address on public.listings;
create policy require_pickup_address on public.listings as restrictive for insert to authenticated with check (address is not null and length(btrim(address)) between 10 and 500);
notify pgrst, 'reload schema';
commit;

-- Upgrade the purchase schema once; rerunning setup preserves stock and orders.
DO $purchase_setup$ BEGIN
IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='listings' AND column_name='available_quantity') THEN
EXECUTE $purchase_migration$-- Apply after 001 and 002. Internal exchange table names are retained for data compatibility.

alter table public.listings add column available_quantity numeric(12,2);
update public.listings set available_quantity=case when status='available' then quantity else 0 end;
alter table public.listings alter column available_quantity set not null;
alter table public.listings add constraint stock_bounds check(available_quantity between 0 and quantity);
alter table public.listings add column quality_report_path text;
alter table public.exchanges add column unit_price numeric(12,2);
alter table public.exchanges add column quality_report_path text;
alter table public.exchanges add column completed_at timestamptz;
update public.exchanges e set unit_price=l.price,completed_at=case when e.status='completed' then e.created_at end from public.listings l where l.id=e.listing_id;
alter table public.exchanges alter column unit_price set not null;
alter table public.exchanges add constraint valid_order_price check(unit_price between 0 and 10000000);
drop index public.one_accepted_exchange;

-- Audit entries survive deletion of temporary reviewer accounts.
alter table public.exchange_events alter column actor_id drop not null;
alter table public.exchange_events drop constraint exchange_events_actor_id_fkey;
alter table public.exchange_events add foreign key(actor_id) references auth.users(id) on delete set null;
create table public.order_reviewers(
 order_id uuid primary key references public.exchanges(id),
 buyer_id uuid not null references auth.users(id),
 reviewer_id uuid unique references auth.users(id) on delete set null,
 reviewer_name text not null check(length(btrim(reviewer_name)) between 2 and 120),
 login_email text not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz,
 deleted_at timestamptz
);
create index order_reviewers_buyer_idx on public.order_reviewers(buyer_id);
create index order_reviewers_expiry_idx on public.order_reviewers(expires_at) where reviewer_id is not null;
alter table public.order_reviewers enable row level security;
revoke all on public.order_reviewers from public,anon,authenticated;
grant select on public.order_reviewers to authenticated;

-- Read identity from trusted Auth app metadata, never editable user metadata.
create function public.is_business_account() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=(select auth.uid()) and coalesce(raw_app_meta_data->>'account_type','business')<>'order_reviewer')
$$;
create function public.can_review_order(target_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.order_reviewers where order_id=target_order and reviewer_id=(select auth.uid()) and (expires_at is null or expires_at>now()))
$$;
revoke all on function public.is_business_account(),public.can_review_order(uuid) from public,anon;
grant execute on function public.is_business_account(),public.can_review_order(uuid) to authenticated;
create policy reviewer_assignment_read on public.order_reviewers for select to authenticated using(
 (buyer_id=(select auth.uid()) and (select public.is_business_account())) or public.can_review_order(order_id)
);
drop policy party_or_staff_read on public.exchanges;
create policy order_participant_read on public.exchanges for select to authenticated using(
 ((buyer_id=(select auth.uid()) or seller_id=(select auth.uid())) and (select public.is_business_account())) or public.can_review_order(id)
);
drop policy marketplace_read on public.listings;
create policy marketplace_read on public.listings for select to authenticated using(
 (select public.is_business_account()) or exists(select 1 from public.exchanges e where e.listing_id=public.listings.id and public.can_review_order(e.id))
);
revoke insert on public.listings from authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('quality-reports','quality-reports',false,10485760,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf'];
create policy quality_upload on storage.objects for insert to authenticated with check(
 bucket_id='quality-reports' and (select public.is_business_account()) and split_part(name,'/',1)=(select auth.uid())::text and name ~ '^[0-9a-f-]+/[0-9a-f-]+\.pdf$'
);
create policy quality_read on storage.objects for select to authenticated using(
 bucket_id='quality-reports' and (
 ((select public.is_business_account()) and (split_part(name,'/',1)=(select auth.uid())::text or exists(select 1 from public.listings l where l.quality_report_path=name)))
 or exists(select 1 from public.exchanges e where e.quality_report_path=name and public.can_review_order(e.id))
 )
);
-- Only unattached uploads may be removed. Attached reports cannot be overwritten.
create policy quality_remove_unused on storage.objects for delete to authenticated using(
 bucket_id='quality-reports' and (select public.is_business_account()) and split_part(name,'/',1)=(select auth.uid())::text
 and not exists(select 1 from public.listings l where l.quality_report_path=name)
 and not exists(select 1 from public.exchanges e where e.quality_report_path=name)
);
create function public.valid_quality_report(path text) returns boolean language sql stable security definer set search_path='' as $$
 select path is not null and split_part(path,'/',1)=(select auth.uid())::text and exists(
 select 1 from storage.objects where bucket_id='quality-reports' and name=path and metadata->>'mimetype'='application/pdf' and (metadata->>'size')::bigint between 5 and 10485760)
$$;
revoke all on function public.valid_quality_report(text) from public,anon,authenticated;
create function public.publish_listing(material_name text,material_category text,tonnes numeric,price_per_tonne numeric,pickup_city text,pickup_address text,business_name text,report_path text) returns public.listings
language plpgsql security definer set search_path='' as $$
declare result public.listings;
begin
 if not public.is_business_account() then raise exception 'A business account is required'; end if;
 if not public.valid_quality_report(report_path) then raise exception 'Upload a quality report PDF (up to 10 MB) first'; end if;
 if pickup_address is null or length(btrim(pickup_address)) not between 10 and 500 then raise exception 'Full pickup address is required'; end if;
 if tonnes<>round(tonnes,2) or price_per_tonne<>round(price_per_tonne,2) then raise exception 'Use at most two decimal places'; end if;
 insert into public.listings(owner_id,company,name,category,quantity,available_quantity,price,city,address,quality_report_path)
 values(auth.uid(),business_name,material_name,material_category,tonnes,tonnes,price_per_tonne,pickup_city,pickup_address,report_path) returning * into result;
 return result;
end $$;
create function public.attach_quality_report(target_listing uuid,report_path text) returns void language plpgsql security definer set search_path='' as $$
declare l public.listings;
begin
 select * into l from public.listings where id=target_listing for update;
 if not public.is_business_account() or l.owner_id is distinct from auth.uid() then raise exception 'Only the listing owner can upload its report'; end if;
 if l.quality_report_path is not null then raise exception 'The published quality report cannot be replaced'; end if;
 if not public.valid_quality_report(report_path) then raise exception 'Upload a valid quality PDF first'; end if;
 update public.listings set quality_report_path=report_path where id=l.id;
 update public.exchanges set quality_report_path=report_path where listing_id=l.id and quality_report_path is null;
end $$;
drop function public.request_exchange(uuid);
create function public.request_purchase(target_listing uuid,requested_quantity numeric) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.listings; result uuid;
begin
 if not public.is_business_account() then raise exception 'A business account is required'; end if;
 if requested_quantity is null or requested_quantity<0.01 or requested_quantity>1000000 or requested_quantity<>round(requested_quantity,2) then raise exception 'Enter tonnes to two decimal places, at least 0.01'; end if;
 select * into l from public.listings where id=target_listing for update;
 if not found or l.status<>'available' or requested_quantity>l.available_quantity then raise exception 'Requested quantity exceeds available stock'; end if;
 if l.owner_id=auth.uid() then raise exception 'You cannot buy your own material'; end if;
 if l.quality_report_path is null then raise exception 'The supplier must attach a quality PDF before purchases'; end if;
 insert into public.exchanges(listing_id,buyer_id,seller_id,material,quantity,unit_price,quality_report_path)
 values(l.id,auth.uid(),l.owner_id,l.name,requested_quantity,l.price,l.quality_report_path) returning id into result;
 insert into public.exchange_events(exchange_id,actor_id,action) values(result,auth.uid(),'purchase requested');
 return result;
end $$;
create or replace function public.transition_exchange(exchange_id uuid,action text) returns void language plpgsql security definer set search_path='' as $$
declare e public.exchanges; l public.listings; lid uuid; actor uuid:=auth.uid(); remaining numeric;
begin
 if actor is null then raise exception 'Authentication required'; end if;
 select listing_id into lid from public.exchanges where id=exchange_id;
 if not found then raise exception 'Order unavailable'; end if;
 select * into l from public.listings where id=lid for update;
 select * into e from public.exchanges where id=exchange_id for update;
 if action in ('accepted','rejected') then
   if not public.is_business_account() or actor<>e.seller_id or e.status<>'pending' then raise exception 'Only the supplier can resolve a pending purchase'; end if;
   if action='accepted' then
     if e.quality_report_path is null then raise exception 'Attach a quality PDF before accepting purchases'; end if;
     if e.quantity>l.available_quantity then raise exception 'Insufficient available stock'; end if;
     remaining:=l.available_quantity-e.quantity;
     update public.listings set available_quantity=remaining,status=case when remaining>0 then 'available' else 'reserved' end where id=l.id;
   end if;
   update public.exchanges set status=action where id=e.id;
 elsif action in ('pass','fail') then
   if not public.can_review_order(e.id) or actor in(e.buyer_id,e.seller_id) or e.status<>'accepted' or e.inspection<>'pending' then raise exception 'Only this order''s buyer-company reviewer can inspect it'; end if;
   if e.quality_report_path is null then raise exception 'A quality report is required before inspection'; end if;
   update public.exchanges set inspection=case when action='pass' then 'passed' else 'failed' end where id=e.id;
 elsif action='completed' then
   if not public.is_business_account() or actor<>e.seller_id or e.status<>'accepted' or e.inspection<>'passed' then raise exception 'Only the supplier can complete an accepted purchase after inspection passes'; end if;
   update public.exchanges set status='completed',completed_at=now() where id=e.id;
   update public.order_reviewers set expires_at=now()+interval '7 days' where order_id=e.id;
   update public.listings set status=case when available_quantity>0 then 'available' when exists(select 1 from public.exchanges where listing_id=l.id and status='accepted') then 'reserved' else 'exchanged' end where id=l.id;
 else raise exception 'Unsupported action'; end if;
 insert into public.exchange_events(exchange_id,actor_id,action) values(e.id,actor,action);
end $$;

-- Runs in the Auth creation transaction: concurrent attempts cannot create two accounts.
create function public.assign_order_reviewer() returns trigger language plpgsql security definer set search_path='' as $$
declare e public.exchanges; buyer uuid;
begin
 if new.raw_app_meta_data->>'account_type'='order_reviewer' then
   buyer:=(new.raw_app_meta_data->>'buyer_id')::uuid;
   select * into e from public.exchanges where id=(new.raw_app_meta_data->>'order_id')::uuid for update;
   if not found or e.status<>'accepted' or e.inspection<>'pending' or e.buyer_id<>buyer then raise exception 'Reviewer creation requires an accepted purchase from this buyer'; end if;
   if new.id in(e.buyer_id,e.seller_id) then raise exception 'Use a dedicated reviewer account'; end if;
   insert into public.order_reviewers(order_id,buyer_id,reviewer_id,reviewer_name,login_email)
   values(e.id,buyer,new.id,new.raw_user_meta_data->>'reviewer_name',new.email);
   insert into public.exchange_events(exchange_id,actor_id,action) values(e.id,buyer,'buyer-company reviewer created');
 end if;
 return new;
end $$;
revoke all on function public.assign_order_reviewer() from public,anon,authenticated;
create trigger assign_order_reviewer after insert on auth.users for each row execute function public.assign_order_reviewer();
create function public.reviewer_deleted() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.reviewer_id is not null and new.reviewer_id is null then new.deleted_at:=now(); end if;
 return new;
end $$;
revoke all on function public.reviewer_deleted() from public,anon,authenticated;
create trigger reviewer_deleted before update on public.order_reviewers for each row execute function public.reviewer_deleted();
revoke all on function public.publish_listing(text,text,numeric,numeric,text,text,text,text),public.attach_quality_report(uuid,text),public.request_purchase(uuid,numeric),public.transition_exchange(uuid,text) from public,anon;
grant execute on function public.publish_listing(text,text,numeric,numeric,text,text,text,text),public.attach_quality_report(uuid,text),public.request_purchase(uuid,numeric),public.transition_exchange(uuid,text) to authenticated;
grant all on public.order_reviewers to service_role;
notify pgrst,'reload schema';
$purchase_migration$;
END IF;
END $purchase_setup$;

-- Run after 003. No changes to historical quantities, orders or reviewer assignments.
begin;
alter table public.listings add column if not exists condition text check (length(btrim(condition)) between 2 and 160);
alter table public.listings add column if not exists photo_path text;
alter table public.exchanges add column if not exists rejection_reason text;
alter table public.exchanges add column if not exists received_at timestamptz;

-- Only published, purchasable stock belongs in the shared catalogue.
alter policy marketplace_read on public.listings using (
 ((select public.is_business_account()) and
  (owner_id=(select auth.uid()) or (status='available' and quality_report_path is not null)))
 or exists (select 1 from public.exchanges e where e.listing_id=listings.id and
   ((e.buyer_id=(select auth.uid()) and e.status in ('accepted','completed')) or public.can_review_order(e.id)))
);
revoke select on public.listings from public,anon,authenticated;
grant select(id,owner_id,company,name,category,quantity,available_quantity,price,city,status,created_at,quality_report_path,condition,photo_path)
 on public.listings to authenticated;

create or replace function public.pickup_for(target uuid) returns text
language sql stable security definer set search_path='' as $$
 select l.address from public.listings l where l.id=target and
 (l.owner_id=(select auth.uid()) or exists(
   select 1 from public.exchanges e where e.listing_id=l.id and e.status in ('accepted','completed')
   and (e.buyer_id=(select auth.uid()) or public.can_review_order(e.id))))
$$;
revoke all on function public.pickup_for(uuid) from public,anon;
grant execute on function public.pickup_for(uuid) to authenticated;
create or replace view public.marketplace with (security_invoker=true) as
 select id,owner_id,company,name,category,quantity,available_quantity,price,city,status,created_at,
 quality_report_path,condition,photo_path,public.pickup_for(id) as address from public.listings;
revoke all on public.marketplace from public,anon,authenticated;
grant select on public.marketplace to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('material-photos','material-photos',false,3145728,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists photo_upload on storage.objects;
create policy photo_upload on storage.objects for insert to authenticated with check (
 bucket_id='material-photos' and (select public.is_business_account()) and split_part(name,'/',1)=(select auth.uid())::text
 and name ~ '^[0-9a-f-]+/[0-9a-f-]+\.(jpg|png|webp)$'
);
-- Qualify the outer column. listings.name is the material, not the object path.
alter policy quality_read on storage.objects using (
 (bucket_id='quality-reports' and (
  ((select public.is_business_account()) and split_part(name,'/',1)=(select auth.uid())::text)
  or exists(select 1 from public.listings l where l.quality_report_path=storage.objects.name)
  or exists(select 1 from public.exchanges e where e.quality_report_path=storage.objects.name and public.can_review_order(e.id))))
 or (bucket_id='material-photos' and (split_part(name,'/',1)=(select auth.uid())::text
  or exists(select 1 from public.listings l where l.photo_path=storage.objects.name)))
);
alter policy quality_remove_unused on storage.objects using (
 (select public.is_business_account()) and split_part(name,'/',1)=(select auth.uid())::text and (
 (bucket_id='quality-reports' and not exists(select 1 from public.listings l where l.quality_report_path=storage.objects.name)
  and not exists(select 1 from public.exchanges e where e.quality_report_path=storage.objects.name))
 or (bucket_id='material-photos' and not exists(select 1 from public.listings l where l.photo_path=storage.objects.name)))
);

-- Keep existing validation and locking in owner-only helpers.
do $$ begin
 if to_regprocedure('public.publish_listing_base(text,text,numeric,numeric,text,text,text,text)') is null then
   alter function public.publish_listing(text,text,numeric,numeric,text,text,text,text) rename to publish_listing_base;
   alter function public.transition_exchange(uuid,text) rename to transition_exchange_base;
 end if;
end $$;
revoke all on function public.publish_listing_base(text,text,numeric,numeric,text,text,text,text),public.transition_exchange_base(uuid,text) from public,authenticated,anon;
create or replace function public.publish_listing(material_name text,material_category text,tonnes numeric,price_per_tonne numeric,pickup_city text,pickup_address text,business_name text,report_path text,material_condition text,photo text default null)
returns public.listings language plpgsql security definer set search_path='' as $$
declare result public.listings;
begin
 if material_condition is null or length(btrim(material_condition)) not between 2 and 160 then raise exception 'Describe the material condition'; end if;
 if photo is not null and not exists(select 1 from storage.objects s where s.bucket_id='material-photos' and s.name=photo
   and split_part(photo,'/',1)=auth.uid()::text and s.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
   and (s.metadata->>'size')::bigint between 1 and 3145728) then raise exception 'Invalid material photo'; end if;
 result:=public.publish_listing_base(material_name,material_category,tonnes,price_per_tonne,pickup_city,pickup_address,business_name,report_path);
 update public.listings set condition=btrim(material_condition),photo_path=photo where id=result.id returning * into result;
 return result;
end $$;
create or replace function public.transition_exchange(exchange_id uuid,action text,reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare e public.exchanges;
begin
 if action in ('rejected','fail') and (reason is null or length(btrim(reason)) not between 3 and 300 or reason !~ '[^[:space:]]') then
   raise exception 'Provide a reason between 3 and 300 characters';
 end if;
 if action='received' then
   update public.exchanges set received_at=now() where id=$1 and buyer_id=auth.uid() and public.is_business_account()
    and status='accepted' and inspection='passed' and received_at is null returning * into e;
   if not found then raise exception 'Only the buyer can confirm receipt after inspection'; end if;
   insert into public.exchange_events(exchange_id,actor_id,action) values(e.id,auth.uid(),'received');
   return;
 end if;
 if action='completed' and not exists(select 1 from public.exchanges where id=$1 and seller_id=auth.uid() and received_at is not null) then
   raise exception 'Buyer receipt confirmation required';
 end if;
 perform public.transition_exchange_base($1,$2);
 if action in ('rejected','fail') then
   update public.exchanges set rejection_reason=btrim(reason) where id=$1;
 end if;
end $$;
revoke all on function public.publish_listing(text,text,numeric,numeric,text,text,text,text,text,text),public.transition_exchange(uuid,text,text) from public,anon;
grant execute on function public.publish_listing(text,text,numeric,numeric,text,text,text,text,text,text),public.transition_exchange(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;

-- Keep the trading names and city with the order, even after a listing sells out.
begin;
alter table public.exchanges
 add column if not exists seller_company text,
 add column if not exists buyer_company text,
 add column if not exists pickup_city text;

-- Historical orders only have today's listing and business profile to draw from.
update public.exchanges e
 set seller_company=l.company, pickup_city=l.city,
     buyer_company=case when jsonb_typeof(u.raw_user_meta_data->'company')='string'
                        then nullif(left(btrim(u.raw_user_meta_data->>'company'),120),'') end
 from public.listings l, auth.users u
 where e.listing_id=l.id and e.seller_id=l.owner_id and e.buyer_id=u.id
   and e.seller_company is null;

-- request_purchase already runs with access to the listing and Auth.
-- Never copy a login email or a street address into these display fields.
create or replace function public.capture_order_details() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 select l.company, l.city into strict new.seller_company, new.pickup_city
 from public.listings l where l.id=new.listing_id and l.owner_id=new.seller_id;
 select nullif(left(btrim(u.raw_user_meta_data->>'company'),120),'') into new.buyer_company
 from auth.users u where u.id=new.buyer_id and jsonb_typeof(u.raw_user_meta_data->'company')='string';
 return new;
end $$;
revoke all on function public.capture_order_details() from public,anon,authenticated;
create or replace trigger capture_order_details before insert on public.exchanges
 for each row execute function public.capture_order_details();
notify pgrst,'reload schema';
commit;

-- Auth may set trusted app metadata in an UPDATE after inserting the user.
-- Reuse the INSERT trigger's order lock, buyer checks, unique key and audit event.
-- Ordinary sign-ins and user-editable profile changes must not grant access.
begin;
set local lock_timeout = '5s';
create or replace trigger assign_order_reviewer_on_metadata
after update of raw_app_meta_data on auth.users
for each row when (
  new.raw_app_meta_data->>'account_type' = 'order_reviewer'
  and (old.raw_app_meta_data->>'account_type') is distinct from 'order_reviewer'
)
execute function public.assign_order_reviewer();
commit;

-- Private, self-reported issuance records. No ownership or verification claim.
begin;
set local lock_timeout = '5s';
create table if not exists public.credit_reports (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_hash text not null check (document_hash ~ '^[a-f0-9]{64}$'),
  issuer text not null check (length(btrim(issuer)) between 2 and 120),
  reference text not null check (length(btrim(reference)) between 2 and 120),
  issued_on date not null check (issued_on between date '0001-01-01' and (now() at time zone 'Pacific/Kiritimati')::date),
  quantity integer not null check (quantity between 1 and 999999999),
  primary key(owner_id, document_hash)
);
create unique index if not exists credit_reports_issuance on public.credit_reports (
  owner_id, lower(regexp_replace(issuer, '\s', '', 'g')), lower(regexp_replace(reference, '\s', '', 'g'))
);
alter table public.credit_reports enable row level security;
revoke all on public.credit_reports from public, anon, authenticated;
grant select, insert, delete on public.credit_reports to authenticated;
drop policy if exists own_credit_reports on public.credit_reports;
create policy own_credit_reports on public.credit_reports for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_business_account()))
  with check (owner_id = (select auth.uid()) and (select public.is_business_account()));
commit;
