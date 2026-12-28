import test from 'node:test';
import assert from 'node:assert/strict';
import {cityGroups,googleMaps} from '../lib/maps.ts';

test('directory uses listing cities and groups case and spacing variants',()=>{
 const groups=cityGroups([{city:' Pune '},{city:'New  Delhi'},{city:'new delhi'},{city:'  '}]);
 assert.deepEqual(groups.map(g=>[g.city,g.listings.length]),[['New Delhi',2],['Pune',1]]);
 assert.deepEqual(cityGroups([]),[]);
});

test('route and direct Google Maps link follow the selected city and map type',()=>{
 const {src,href}=googleMaps('Nashik','Pune',true);
 const frame=new URL(src),link=new URL(href);
 assert.equal(frame.origin,'https://www.google.com');
 assert.equal(frame.searchParams.get('saddr'),'Pune, India');
 assert.equal(frame.searchParams.get('daddr'),'Nashik, India');
 assert.equal(frame.searchParams.get('t'),'k');
 assert.equal(link.searchParams.get('destination'),'Nashik, India');
 assert.equal(link.searchParams.get('travelmode'),'driving');
});

test('city names stay in a single location parameter across map modes',()=>{
 for(const key of ['','test-key']){
  const {src,href}=googleMaps('A & B#1',undefined,false,key);
  const frame=new URL(src),link=new URL(href);
  assert.equal(frame.searchParams.get('q'),'A & B#1, India');
  assert.equal(link.searchParams.get('query'),'A & B#1, India');
  assert.equal(link.searchParams.has('key'),false);
  assert.equal(frame.searchParams.get(key?'zoom':'z'),'11');
 }
});
