import test from 'node:test';
import assert from 'node:assert/strict';
import {fromMetres,matchPoint,openRoadDistance,routeValidation} from '../lib/driving.ts';
import {simulate} from '../lib/domain.ts';

test('incomplete, identical or unrouteable locations cannot produce estimates',()=>{
 assert.ok(routeValidation('Pune',''));
 assert.ok(routeValidation('Pune','PUNE'));
 assert.equal(routeValidation('Pune','Mumbai'),'');
 for(const v of [0,-1,Infinity,NaN,null,undefined,'101'])assert.throws(()=>fromMetres(v));
 assert.throws(()=>matchPoint('Unknown',[]),/locate/);
 assert.throws(()=>matchPoint('Invalid',[{geometry:{coordinates:[200,200]},properties:{countrycode:'IN'}}]));
});

test('prefer the matching Indian city over a namesake or administrative boundary',()=>{
 const features=[
  {properties:{countrycode:'US',name:'Pune'},geometry:{coordinates:[1,1]}},
  {properties:{countrycode:'IN',type:'county',name:'Pune'},geometry:{coordinates:[2,2]}},
  {properties:{countrycode:'IN',name:'Pune',state:'Maharashtra',type:'city'},geometry:{coordinates:[73.85,18.52]}}
 ];
 assert.deepEqual(matchPoint('pune',features),{lon:73.85,lat:18.52,label:'Pune, Maharashtra'});
});

test('road distance in metres drives the one-way estimate without manual adjustment',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(calls.length===3)return Response.json({code:'Ok',routes:[{distance:146802.2}]});
  const name=new URL(url).searchParams.get('q');
  return Response.json({features:[{properties:{countrycode:'IN',name},geometry:{coordinates:name==='Pune'?[73,18]:[72,19]}}]});
 });
 const result=await openRoadDistance('Pune','Mumbai',new AbortController().signal);
 assert.match(calls[2],/73,18;72,19/);
 assert.equal(result.source,'OSRM');
 assert.equal(result.matched,'Pune → Mumbai');
 assert.equal(result.km,146.8022);
 assert.equal(simulate(24,result.km,12,true).cost,352);
});
