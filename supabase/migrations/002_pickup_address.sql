begin;
alter table public.listings add column if not exists address text;
alter table public.listings drop constraint if exists listings_address_length;
alter table public.listings add constraint listings_address_length check (address is null or length(btrim(address)) between 10 and 500);
drop policy if exists require_pickup_address on public.listings;
create policy require_pickup_address on public.listings as restrictive for insert to authenticated with check (address is not null and length(btrim(address)) between 10 and 500);
notify pgrst, 'reload schema';
commit;
