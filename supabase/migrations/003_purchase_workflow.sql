-- Apply after 001 and 002. Internal exchange table names are retained for data compatibility.
begin;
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
commit;
