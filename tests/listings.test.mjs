import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateListing,categories} from '../lib/domain.ts';
import {validateMaterialPhoto} from '../lib/material-photo.ts';

const listing={company:'Test works',name:'Cotton offcuts',condition:'Clean and dry',address:'Unit 5, Grade Road, Pune 411001',city:'Pune',quantity:25,price:420,category:'Textile'};

test('all material categories accept fractional loads, free stock and boundary values',()=>{
 for(const category of categories){
  for(const [quantity,price] of [[0.01,0],[1.21,9.99],[1000000,10000000],[999999.99,9999999.99]]){
   assert.equal(validateListing({...listing,category,quantity,price}),null);
  }
 }
 assert.equal(validateListing({...listing,name:'ಕಾಟನ್ / Cotton',city:'ಬೆಂಗಳೂರು'}),null);
});
test('reject incomplete or oversize fields and more than two decimal places',()=>{
 for(const [key,limit] of Object.entries({company:120,name:120,city:120,condition:160,address:500})){
  for(const value of ['  ',' a ','x'.repeat(limit+1)])assert.ok(validateListing({...listing,[key]:value}),key);
  assert.equal(validateListing({...listing,[key]:'x'.repeat(limit)}),null);
 }
 for(const key of ['quantity','price'])for(const v of [1.001,1.009,1200.256,Infinity,NaN,-1])assert.ok(validateListing({...listing,[key]:v}));
});
test('photo validation rejects empty, oversized, mislabeled and unreadable files',async t=>{
 const original=globalThis.createImageBitmap;
 t.after(()=>{if(original)globalThis.createImageBitmap=original;else delete globalThis.createImageBitmap});
 let attempts=0;
 globalThis.createImageBitmap=async()=>{attempts++;throw new Error('invalid')};
 const webp=await readFile(new URL('../public/images/plastic.webp',import.meta.url));
 for(const [data,type] of [[webp,'image/png'],[webp,'image/jpeg'],[webp,'image/gif'],['','image/jpeg'],[new Uint8Array(3145729),'image/png'],['<svg/>','image/webp']]){
  await assert.rejects(validateMaterialPhoto(new File([data],'input',{type})));
 }
 assert.equal(attempts,0);
 await assert.rejects(validateMaterialPhoto(new File([webp.slice(0,12)],'bad.webp',{type:'image/webp'})),/could not be read/);
 assert.equal(attempts,1);
});
