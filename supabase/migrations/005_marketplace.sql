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
