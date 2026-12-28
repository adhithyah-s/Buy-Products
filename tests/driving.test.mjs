import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {citySuggestions,fromMetres,matchPoint,openRoadDistance,routeValidation} from '../lib/driving.ts';
import {simulate} from '../lib/domain.ts';

const cities=JSON.parse(readFileSync(new URL('../public/route-cities.json',import.meta.url))).places;

test('incomplete, identical or unrouteable locations cannot produce estimates',()=>{
 assert.ok(routeValidation('Pune',''));
 assert.ok(routeValidation('Pune','PUNE'));
 assert.equal(routeValidation('Pune','Mumbai'),'');
 for(const v of [0,-1,Infinity,NaN,null,undefined,'101'])assert.throws(()=>fromMetres(v));
 assert.throws(()=>matchPoint('Unknown',[]),/locate/);
 assert.throws(()=>matchPoint('Invalid',[['Invalid','Karnataka',200,200]]));
});

test('the local directory supports common city aliases and state qualifiers',()=>{
 assert.equal(matchPoint('Bangalore',cities).label,'Bengaluru, Karnataka');
 assert.equal(matchPoint('Mysore, Karnataka',cities).label,'Mysuru, Karnataka');
 assert.ok(citySuggestions('Pune',cities).includes('Pune, Maharashtra'));
 assert.throws(()=>matchPoint('Mumbai, Karnataka',cities),/locate/);
});

test('road distance in metres drives the one-way estimate without manual adjustment',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(url==='/route-cities.json')return Response.json({places:[['Pune','Maharashtra',73,18],['Mumbai','Maharashtra',72,19]]});
  return Response.json({code:'Ok',routes:[{distance:146802.2}]});
 });
 const result=await openRoadDistance('Pune','Mumbai',new AbortController().signal);
 assert.match(calls[1],/73,18;72,19/);
 assert.equal(result.source,'OSRM');
 assert.equal(result.matched,'Pune, Maharashtra → Mumbai, Maharashtra');
 assert.equal(result.km,146.8022);
 assert.equal(simulate(24,result.km,12,true).cost,352);
});
