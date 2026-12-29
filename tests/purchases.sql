-- Run after 001, 002, 003, 005, 006 and 007 in the disposable Auth + Storage stub database only.
\set ON_ERROR_STOP on
begin;
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'ASSERTION FAILED: %',message;end if;end$$;
create function pg_temp.denied(statement text) returns void language plpgsql as $$begin
 begin execute statement; exception when others then return; end;
 raise exception 'Expected rejection: %',statement;
end$$;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','seller@test.invalid'),
 ('00000000-0000-0000-0000-000000000002','buyer@test.invalid'),
 ('00000000-0000-0000-0000-000000000003','other@test.invalid');
update auth.users set raw_user_meta_data='{"company":"First buyer"}' where email='buyer@test.invalid';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into storage.objects(bucket_id,name,metadata) values('quality-reports','00000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf','{"mimetype":"application/pdf","size":100}');
select pg_temp.denied($s$select public.publish_listing('Steel','Metal',100,1500,'Pune','Industrial area Pune 411001','Test supplier',null,'Clean')$s$);
select (public.publish_listing('Steel','Metal',100,1500,'Pune','Industrial area Pune 411001','Test supplier','00000000-0000-0000-0000-000000000001/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf','Sorted')).id as listing \gset
delete from storage.objects where bucket_id='quality-reports';
select pg_temp.assert((select count(*)=1 from storage.objects),'attached PDF is protected');
select pg_temp.assert((select address is not null from public.marketplace where id=:'listing'),'supplier sees own address');
select pg_temp.denied(format('select public.request_purchase(%L,10)',:'listing'));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select pg_temp.denied(format('select public.request_purchase(%L,101)',:'listing'));
select pg_temp.denied(format('select public.request_purchase(%L,0.001)',:'listing'));
select public.request_purchase(:'listing',30.25) as first_order \gset
select pg_temp.assert((select unit_price=1500 and quantity=30.25 from public.exchanges where id=:'first_order'),'price and selected quantity snapshotted');
select pg_temp.denied(format('select public.transition_exchange(%L,''accepted'')',:'first_order'));
reset role;
update auth.users set raw_user_meta_data='{"company":"New trading name"}' where email='buyer@test.invalid';
select pg_temp.denied(format($s$insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values('00000000-0000-0000-0000-000000000004','review@test.invalid',%L,'{"reviewer_name":"Company reviewer"}')$s$,jsonb_build_object('account_type','order_reviewer','buyer_id','00000000-0000-0000-0000-000000000002','order_id',:'first_order')));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select pg_temp.assert((select count(*)=0 from public.exchanges),'second supplier cannot read first order');
select pg_temp.assert((select count(*)=0 from public.exchange_events),'second supplier cannot see order history');
select pg_temp.denied('select address from public.listings');
select pg_temp.assert((select address is null from public.marketplace where id=:'listing'),'market shows only city');
select pg_temp.assert((select count(*)=1 from storage.objects),'published PDF is readable');
select pg_temp.denied('insert into public.staff_roles values(auth.uid(),''admin'')');
select pg_temp.denied('update public.listings set price=1');
select pg_temp.denied('update public.exchanges set status=''completed''');
select pg_temp.denied(format('select public.transition_exchange_base(%L,''accepted'')',:'first_order'));
select pg_temp.denied(format('select public.transition_exchange(%L,''accepted'')',:'first_order'));
insert into storage.objects(bucket_id,name,metadata) values
 ('quality-reports',auth.uid()::text||'/bbbb.pdf','{"mimetype":"application/pdf","size":100}'),
 ('material-photos',auth.uid()::text||'/bbbb.jpg','{"mimetype":"image/jpeg","size":100}');
select (public.publish_listing('Sawdust','Organic',0.50,1200,'Pune','Second supplier address','Second supplier',auth.uid()::text||'/bbbb.pdf','Dry',auth.uid()::text||'/bbbb.jpg')).id as private_lot \gset
select public.request_purchase(:'listing',80) as second_order \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select pg_temp.assert((select seller_company='Test supplier' and buyer_company='First buyer' and pickup_city='Pune' from public.exchanges where id=:'first_order'),'supplier sees order-time companies and city');
select pg_temp.assert((select buyer_company is null from public.exchanges where id=:'second_order'),'no login email fallback');
select public.transition_exchange(:'first_order','accepted');
select pg_temp.denied(format('select public.transition_exchange(%L,''pass'')',:'first_order'));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select pg_temp.assert((select address is not null from public.marketplace where id=:'listing'),'accepted buyer sees pickup');
select pg_temp.denied(format('select public.transition_exchange(%L,''pass'')',:'first_order'));
select public.request_purchase(:'private_lot',0.50) as private_order \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select public.transition_exchange(:'private_order','accepted');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select pg_temp.assert(not exists(select 1 from public.listings where id=:'private_lot'),'unrelated supplier cannot read reserved listing');
select pg_temp.assert((select count(*)=1 from storage.objects),'reserved listing files private');
select pg_temp.assert(not exists(select 1 from public.exchanges where id=:'private_order'),'unrelated supplier cannot read private order');
select pg_temp.assert((select available_quantity=69.75 and status='available' from public.listings where id=:'listing'),'partial purchase leaves available stock');
select pg_temp.denied(format('select public.transition_exchange(%L,''accepted'')',:'second_order'));
select pg_temp.denied(format('select public.transition_exchange(%L,''completed'')',:'first_order'));
select pg_temp.denied(format('select public.transition_exchange(%L,''rejected'')',:'second_order'));
select public.transition_exchange(:'second_order','rejected','Only 69.75 tonnes remain');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select pg_temp.assert((select rejection_reason='Only 69.75 tonnes remain' from public.exchanges where id=:'second_order'),'buyer can see decline reason');
select public.request_purchase(:'listing',20) as third_order \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.transition_exchange(:'third_order','accepted');
select pg_temp.assert((select available_quantity=49.75 from public.listings where id=:'listing'),'multiple accepted orders reserve only their own quantities');
reset role;
-- Simulate Auth creating the user before it applies trusted app metadata.
savepoint late_metadata;
insert into auth.users(id,email,raw_user_meta_data)
 values('00000000-0000-0000-0000-000000000006','late@test.invalid',
 '{"reviewer_name":"Late reviewer","account_type":"order_reviewer"}');
select pg_temp.assert(not exists(select 1 from public.order_reviewers where order_id=:'first_order'),'profile alone cannot assign');
select jsonb_build_object('account_type','order_reviewer','buyer_id','00000000-0000-0000-0000-000000000002','order_id',:'first_order') as trusted_meta \gset
select pg_temp.denied(format($s$update auth.users set raw_app_meta_data=%L where email='late@test.invalid'$s$,jsonb_set(:'trusted_meta'::jsonb,'{buyer_id}','"00000000-0000-0000-0000-000000000003"')));
update auth.users set raw_app_meta_data=:'trusted_meta' where email='late@test.invalid';
update auth.users set raw_app_meta_data=raw_app_meta_data||'{"provider":"email"}' where email='late@test.invalid';
select pg_temp.assert(exists(select 1 from public.order_reviewers where order_id=:'first_order' and reviewer_id='00000000-0000-0000-0000-000000000006'),'trusted metadata links the intended account');
select pg_temp.assert((select count(*)=1 from public.exchange_events where exchange_id=:'first_order' and action='buyer-company reviewer created'),'metadata refresh has no duplicate event');
insert into auth.users(id,email,raw_user_meta_data) values('00000000-0000-0000-0000-000000000007','otherreviewer@test.invalid','{"reviewer_name":"Duplicate"}');
select pg_temp.denied(format($s$update auth.users set raw_app_meta_data=%L where email='otherreviewer@test.invalid'$s$,:'trusted_meta'));
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
select pg_temp.assert((select count(*)=1 and bool_and(id=:'first_order') from public.exchanges),'late metadata reviewer sees exactly the assigned order');
rollback to late_metadata;
insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values('00000000-0000-0000-0000-000000000004','review@test.invalid',jsonb_build_object('account_type','order_reviewer','buyer_id','00000000-0000-0000-0000-000000000002','order_id',:'first_order'),'{"reviewer_name":"Company reviewer"}');
select pg_temp.denied(format($s$insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values('00000000-0000-0000-0000-000000000005','duplicate@test.invalid',%L,'{"reviewer_name":"Duplicate"}')$s$,jsonb_build_object('account_type','order_reviewer','buyer_id','00000000-0000-0000-0000-000000000002','order_id',:'first_order')));
insert into public.staff_roles values('00000000-0000-0000-0000-000000000003','mediator');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select pg_temp.denied(format('select public.transition_exchange(%L,''pass'')',:'first_order'));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select pg_temp.assert(not public.is_business_account(),'reviewer is not a business');
select pg_temp.assert((select count(*)=1 from public.exchanges),'reviewer sees exactly one assigned order');
select pg_temp.assert((select count(*)=1 from public.listings),'reviewer sees only assigned listing');
select pg_temp.assert((select count(*)=1 from storage.objects),'reviewer can download assigned PDF');
select pg_temp.denied(format('select public.request_purchase(%L,1)',:'listing'));
select pg_temp.denied(format('select public.transition_exchange(%L,''pass'')',:'third_order'));
select public.transition_exchange(:'first_order','pass');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select pg_temp.denied(format('select public.transition_exchange(%L,''completed'')',:'first_order'));
select pg_temp.denied(format('select public.transition_exchange(%L,''received'')',:'first_order'));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select public.transition_exchange(:'first_order','received');
select pg_temp.denied(format('select public.transition_exchange(%L,''completed'')',:'first_order'));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.transition_exchange(:'first_order','completed');
reset role;
select pg_temp.assert((select r.expires_at=e.completed_at+interval '7 days' from public.order_reviewers r join public.exchanges e on e.id=r.order_id where e.id=:'first_order'),'expiry is exactly seven days after completion');
select pg_temp.assert((select available_quantity=49.75 from public.listings where id=:'listing'),'completion does not double deduct stock');
update public.order_reviewers set expires_at=now()-interval '1 second' where order_id=:'first_order';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select pg_temp.assert((select count(*)=0 from public.exchanges),'expired reviewer cannot read order');
select pg_temp.assert((select count(*)=0 from public.listings),'expired reviewer cannot read listing');
select pg_temp.assert((select count(*)=0 from storage.objects),'expired reviewer cannot read PDFs');
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000004';
select pg_temp.assert((select reviewer_id is null and deleted_at is not null from public.order_reviewers where order_id=:'first_order'),'reviewer deletion retains assignment history');
select pg_temp.assert((select count(*)=1 from public.exchange_events where exchange_id=:'first_order' and action='pass' and actor_id is null),'inspection audit survives account deletion');
rollback;
\echo 'Purchase authorization, quantities, reports, reviewer lifecycle: PASS'
