-- Disposable PostgreSQL only. Apply auth-stub, purchase-platform-stub and setup.sql first.
begin;
create function pg_temp.expect_failure(statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when unique_violation or insufficient_privilege or check_violation then return; end;
  raise exception 'Unexpected success for %',statement;
end $$;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000111'),('00000000-0000-0000-0000-000000000112');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000111';
insert into public.credit_reports(document_hash, issuer, reference, issued_on, quantity)
  values (repeat('a',64),'Registry','AB-01',current_date,35);
select pg_temp.expect_failure($sql$insert into public.credit_reports(document_hash, issuer, reference, issued_on, quantity)
  values (repeat('b',64),'REGISTRY','ab- 01',current_date,35)$sql$);
select pg_temp.expect_failure($sql$insert into public.credit_reports(document_hash, issuer, reference, issued_on, quantity)
  values (repeat('a',64),'Registry','AB-02',current_date,35)$sql$);
select pg_temp.expect_failure($sql$insert into public.credit_reports(document_hash, issuer, reference, issued_on, quantity)
  values (repeat('c',64),'Registry','AB-02',current_date,-1)$sql$);
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000112';
do $$begin if exists(select from public.credit_reports) then raise exception 'Cross-account read'; end if; end$$;
delete from public.credit_reports;
select pg_temp.expect_failure($sql$insert into public.credit_reports(owner_id, document_hash, issuer, reference, issued_on, quantity)
  values ('00000000-0000-0000-0000-000000000111',repeat('d',64),'Registry','AB-03',current_date,1)$sql$);
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000111';
do $$begin if (select count(*) from public.credit_reports) <> 1 then raise exception 'Record missing'; end if; end$$;
delete from public.credit_reports;
do $$begin if exists(select from public.credit_reports) then raise exception 'Delete failed'; end if; end$$;
rollback;
