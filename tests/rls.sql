-- Run after auth-stub.sql + migration in a disposable database.
\set ON_ERROR_STOP on
insert into auth.users values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004');
insert into public.staff_roles values('00000000-0000-0000-0000-000000000003','mediator');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
insert into public.listings(id,company,name,category,quantity,price,city) values('10000000-0000-0000-0000-000000000001','Test Supplier','Steel','Metal',20,100,'Pune');
do $$begin
 begin
  insert into public.listings(owner_id,company,name,category,quantity,price,city) values('00000000-0000-0000-0000-000000000002','Other Business','Steel','Metal',20,100,'Pune');
  raise exception 'FAIL: forged owner allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.listings(company,name,category,quantity,price,city,status) values('Test Supplier','Steel','Metal',20,100,'Pune','exchanged');
  raise exception 'FAIL: forged completed listing allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.staff_roles values('00000000-0000-0000-0000-000000000001','admin');
  raise exception 'FAIL: role escalation allowed';
 exception when insufficient_privilege then null; end;
 begin
  update public.listings set status='exchanged';
  raise exception 'FAIL: direct status mutation allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.request_exchange('10000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: self purchase allowed';
 exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select public.request_exchange('10000000-0000-0000-0000-000000000001') as eid \gset
select set_config('test.exchange_id',:'eid',false);
do $$begin
 begin
  perform public.request_exchange('10000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: duplicate request allowed';
 exception when unique_violation then null; end;
 begin
  perform public.transition_exchange(current_setting('test.exchange_id')::uuid,'accepted');
  raise exception 'FAIL: buyer accepted own request';
 exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
do $$begin
 if exists(select 1 from public.exchanges) then raise exception 'FAIL: unrelated tenant sees private exchanges'; end if;
 if exists(select 1 from public.exchange_events) then raise exception 'FAIL: unrelated tenant sees audit trail'; end if;
end $$;
select public.request_exchange('10000000-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.transition_exchange(:'eid','accepted');
do $$begin
 if (select count(*) from public.exchanges where status='accepted')<>1 then raise exception 'FAIL: acceptance count'; end if;
 if (select count(*) from public.exchanges where status='rejected')<>1 then raise exception 'FAIL: competing requests not rejected'; end if;
 begin
  perform public.transition_exchange(current_setting('test.exchange_id')::uuid,'completed');
  raise exception 'FAIL: uninspected completion allowed';
 exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
 begin
  perform public.transition_exchange(current_setting('test.exchange_id')::uuid,'pass');
  raise exception 'FAIL: supplier inspected own material';
 exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select public.transition_exchange(:'eid','pass');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.transition_exchange(:'eid','completed');
do $$begin
 if not exists(select 1 from public.listings where status='exchanged') then raise exception 'FAIL: listing not recirculated'; end if;
 if not exists(select 1 from public.exchanges where status='completed' and inspection='passed') then raise exception 'FAIL: exchange not complete'; end if;
 if (select count(*) from public.exchange_events where exchange_id=current_setting('test.exchange_id')::uuid)<>4 then raise exception 'FAIL: audit trail incomplete'; end if;
end $$;
reset role;
set role anon;
do $$begin
 begin
  perform * from public.listings;
  raise exception 'FAIL: anonymous marketplace access';
 exception when insufficient_privilege then null; end;
 begin
  perform public.request_exchange('10000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: anonymous exchange creation';
 exception when insufficient_privilege then null; end;
end $$;
select 'PASS: tenant isolation, role escalation, state transitions, duplicate requests, audit history and anonymous access checks' as result;
