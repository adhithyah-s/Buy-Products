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
