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
