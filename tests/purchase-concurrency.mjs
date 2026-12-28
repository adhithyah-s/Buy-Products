import {execFileSync,spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const psql='C:/Program Files/PostgreSQL/18/bin/psql.exe';
const args=['-h','127.0.0.1','-p',process.env.PURCHASE_TEST_PORT||'55440','-U','purchase_test','-d',process.env.PURCHASE_TEST_DB||'purchase_race','-v','ON_ERROR_STOP=1','-At'];
const sql=q=>execFileSync(psql,[...args,'-c',q],{encoding:'utf8'}).trim();
sql(`insert into auth.users(id) values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into public.listings(id,owner_id,company,name,category,quantity,available_quantity,price,city,address,quality_report_path) values('10000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000001','Test supplier','Test steel','Metal',100,100,100,'Pune','Test industrial area Pune','test.pdf');
insert into public.exchanges(id,listing_id,buyer_id,seller_id,material,quantity,unit_price,quality_report_path) values
('10000000-0000-0000-0000-000000000020','10000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Test steel',80,100,'test.pdf'),
('10000000-0000-0000-0000-000000000021','10000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','Test steel',80,100,'test.pdf');`);
const accept=id=>new Promise(resolve=>{const p=spawn(psql,[...args,'-c',`begin;set local role authenticated;select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);select public.transition_exchange('${id}','accepted');select pg_sleep(0.2);commit;`]);let err='';p.stdout.resume();p.stderr.on('data',d=>err+=d);p.on('close',code=>resolve({code,err}));});
const result=await Promise.all([accept('10000000-0000-0000-0000-000000000020'),accept('10000000-0000-0000-0000-000000000021')]);
assert.equal(result.filter(r=>r.code===0).length,1);assert.match(result.find(r=>r.code!==0).err,/Insufficient available stock/);
assert.equal(sql('select available_quantity from public.listings'),'20.00');
console.log('Concurrent acceptances: PASS — exactly one 80-tonne order accepted, 20 tonnes remain.');
