import test from 'node:test';
import assert from 'node:assert/strict';
import {cityNearAddress,coordinatePin,coordinates,localPoint,routeBetween} from '../lib/driving.ts';
import {googleMaps} from '../lib/maps.ts';
import handle,{addressResults} from '../server/address-search.mjs';

const sample=[['Pune','Maharashtra',73.85,18.52]];
const building={lat:'18.52',lon:'73.87',display_name:'Office, Pune',place_rank:30};
test('street input never silently resolves to the city centre',()=>{
 assert.equal(localPoint('12 Example Street, Pune',sample),undefined);
 assert.equal(localPoint('Pune, Maharashtra, 411001',sample),undefined);
 assert.equal(localPoint('Pune',sample).kind,'city');
 assert.equal(cityNearAddress('Gate 3, Pune 411001',sample).label,'Pune, Maharashtra');
 const matches=addressResults([building,{...building,place_rank:26},{...building,place_rank:16},{...building,lat:null}]);
 assert.deepEqual(matches.map(p=>p.kind),['address','street']);
});

test('pins use latitude first on Google and longitude first on OSRM',async t=>{
 const a=coordinatePin('18.52127, 73.8542');
 const b=coordinatePin('18.52171, 73.8579');
 assert.equal(coordinatePin('73.85,18.52'),undefined);
 const {src,href}=googleMaps(coordinates(b),coordinates(a),false);
 assert.equal(new URL(src).searchParams.get('saddr'),coordinates(a));
 assert.equal(new URL(href).searchParams.get('destination'),coordinates(b));
 await assert.rejects(routeBetween(a,a,new AbortController().signal),/same place/);
 t.mock.method(globalThis,'fetch',async url=>{
  assert.match(url,/73.8542,18.52127;73.8579,18.52171/);
  assert.match(url,/radiuses=250;250/);
  return Response.json({code:'Ok',routes:[{distance:870}]});
 });
 assert.equal((await routeBetween(a,b,new AbortController().signal)).km,0.87);
});

test('address service caches repeated requests and limits new ones across users',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url.searchParams.get('countrycodes'),'in');
  calls++;
  return Response.json([building]);
 });
 const request=async (address,host='localhost:4183')=>{
  const res={setHeader(){},end(){}};
  await handle({method:'POST',body:{address},headers:{host,'content-type':'application/json'}},res);
  return res.statusCode;
 };
 assert.equal(await request('abc'),400);
 assert.equal(await request('Office Pune','example.com'),403);
 assert.equal(await request('Office Pune'),200);
 assert.equal(await request(' OFFICE pune '),200);
 assert.equal(await request('Another place'),429);
 assert.equal(calls,1);
});

test('production clock uses one private timestamp and rejects a stale writer',async()=>{
 const {reserveSearch}=await import('../server/search-clock.mjs');
 const {BlobPreconditionFailedError}=await import('@vercel/blob');
 let value;
 const read=async (path,options)=>{
  assert.equal(options.useCache,false);
  return value?{stream:new Response(value).body,blob:{etag:value}}:null;
 };
 const write=async (path,data,options)=>{
  assert.equal(path,'search-clock.txt');
  assert.equal(options.access,'private');
  assert.equal(options.allowOverwrite,!!value);
  if(value!==options.ifMatch)throw new BlobPreconditionFailedError();
  value=data;
 };
 const reserve=time=>reserveSearch(read,write,()=>time);
 assert.equal(await reserve(2000),true);
 assert.equal(value,'2000');
 assert.equal(await reserve(3100),false);
 const results=await Promise.all([reserve(4000),reserve(4001)]);
 assert.equal(results.filter(Boolean).length,1);
 await assert.rejects(reserveSearch(async()=>{throw new Error('offline')},write),/offline/);
});

test('production search rejects unrelated origins and fails closed without a slot',async t=>{
 const previous=process.env.VERCEL_ENV;
 t.after(()=>{if(previous===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=previous});
 process.env.VERCEL_ENV='production';
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json([])});
 const request=async origin=>{
  const res={setHeader(){},end(){}};
  await handle({method:'POST',headers:{host:'example.com',origin,'content-type':'application/json'},body:{address:'Museum Pune'}},res,async()=>false);
  return res.statusCode;
 };
 assert.equal(await request('https://other.example'),403);
 assert.equal(await request('https://example.com'),429);
 assert.equal(calls,0);
});
