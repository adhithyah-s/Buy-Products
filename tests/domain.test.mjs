import test from 'node:test';
import assert from 'node:assert/strict';
import {validateListing,simulate,seedListings,factors} from '../lib/domain.ts';
test('rejects invalid and unbounded quantities, prices and categories',()=>{
 const base={...seedListings[0]};
 for(const quantity of [0,-1,NaN,Infinity,1000001]) assert.ok(validateListing({...base,quantity}));
 for(const price of [-1,NaN,Infinity,10000001]) assert.ok(validateListing({...base,price}));
 assert.ok(validateListing({...base,category:'Unknown'}));
 assert.ok(validateListing({...base,name:' '}));
 assert.equal(validateListing({...base,price:0,quantity:.01}),null);
});
test('transport rounds capacity to whole trips and computes correct comparisons',()=>{
 const e=simulate(25,100,12,true),d=simulate(25,100,12,false);
 assert.equal(e.trips,3);assert.equal(e.cost,360);assert.equal(d.cost,495);
 assert.equal(e.emissions,.054);assert.equal(d.emissions,.255);
 assert.ok(Math.abs(e.avoided-.201)<1e-10);assert.equal(d.avoided,0);
 for(const input of [[0,100,12],[10,-1,12],[10,100,0],[NaN,100,12]])assert.throws(()=>simulate(...input,true));
});
test('sample data validates and impact only counts exchanged material',()=>{
 seedListings.forEach(l=>assert.equal(validateListing(l),null));
 const done=seedListings.filter(l=>l.owner_id==='demo-user'&&l.status==='exchanged');
 assert.equal(done.reduce((n,l)=>n+l.quantity,0),32);
 assert.equal(done.reduce((n,l)=>n+l.quantity*factors[l.category],0),57.6);
});
