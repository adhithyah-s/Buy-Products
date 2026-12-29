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
