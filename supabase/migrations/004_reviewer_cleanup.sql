-- Hosted Supabase only. Deploy order-reviewer Edge Function before applying.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='buy_products_reviewer_cleanup') then
   perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'buy_products_reviewer_cleanup','Order reviewer cleanup authorization');
 end if;
end $$;
create or replace function public.expired_order_reviewers(cleanup_token text)
returns table(order_id uuid,reviewer_id uuid) language plpgsql security definer set search_path='' as $$
begin
 if cleanup_token is null or not exists(select 1 from vault.decrypted_secrets where name='buy_products_reviewer_cleanup' and decrypted_secret=cleanup_token) then
   raise exception 'Invalid cleanup authorization';
 end if;
 return query select r.order_id,r.reviewer_id from public.order_reviewers r
 where r.reviewer_id is not null and r.expires_at<=now() order by r.expires_at limit 100;
end $$;
revoke all on function public.expired_order_reviewers(text) from public,anon,authenticated;
grant execute on function public.expired_order_reviewers(text) to service_role;
-- RLS revokes access at the exact expiry; physical Auth deletion is retried every minute.
select cron.schedule('buy-products-delete-expired-reviewers','* * * * *',$job$
 select net.http_post(
   url:='https://rcplseboztiuuxjovizi.supabase.co/functions/v1/order-reviewer',
   headers:=jsonb_build_object('Content-Type','application/json','x-cleanup-token',(select decrypted_secret from vault.decrypted_secrets where name='buy_products_reviewer_cleanup')),
   body:='{}'::jsonb
 );
$job$);
commit;
