import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rankListings} from '../lib/matching.ts'
import {seedListings} from '../lib/domain.ts'

const cities = JSON.parse(readFileSync(new URL('../public/route-cities.json',import.meta.url))).places
const need = {category:'Organic', material:'', city:'Pune', budget:2500, tonnes:0.5}
const lot = seedListings[0]
const rank = (list=seedListings, overrides={}, active=[]) =>
  rankListings(list,{...need,...overrides},'demo-user',cities,new Set(active))

test('ranking responds to requirements, price, stock and distance',()=>{
  const results = rank()
  assert.deepEqual(results.map(m=>m.listing.name), ['Pine sawdust','Rice husk'])
  assert.equal(results[0].percent,100)
  assert.equal(results[1].percent,71)
  assert.ok(results[1].km > 160 && results[1].km < 170)
  const changed = rank(seedListings,{city:'Nashik',tonnes:25,budget:3500})
  assert.equal(changed[0].listing.name,'Rice husk')
  assert.equal(changed[0].percent,100)
  assert.equal(changed[0].orderTonnes,25)
})
test('material words can span the name and condition but different categories never qualify',()=>{
  assert.equal(rank(seedListings,{material:'DRY, Sawdust'})[0].listing.id,lot.id)
  assert.equal(rank(seedListings,{material:'dry steel'}).length,0)
  assert.equal(rank(seedListings,{material:'treated'}).length,0)
  assert.equal(rank(seedListings,{category:'Metal',material:'sawdust'}).length,0)
})
test('exclude own, unavailable, already requested and exhausted stock',()=>{
  const offers=[{...lot,owner_id:'demo-user'},{...lot,status:'reserved'},{...lot,status:'exchanged'},
    {...lot,available_quantity:0},{...lot,id:'pending'}]
  assert.equal(rank(offers,{},['pending']).length,0)
})
test('partial stock caps order quantity and near misses never get 100%',()=>{
  const [m]=rank([{...lot,quantity:100,available_quantity:0.25}])
  assert.equal(m.orderTonnes,0.25)
  assert.equal(m.percent,83)
  assert.equal(rank([{...lot,price:2500.01}])[0].percent,99)
  assert.equal(rank([lot],{tonnes:0.17})[0].orderTonnes,0.17)
})
test('location handles aliases and does not assume proximity for unknown places',()=>{
  assert.equal(rank([{...lot,city:'Bangalore'}],{city:'Bengaluru, Karnataka'})[0].percent,100)
  assert.equal(rank([lot],{city:'Unknown place'})[0].km,null)
  assert.equal(rank([lot],{city:'Unknown place'})[0].percent,70)
})
test('zero budgets, free stock and invalid inputs',()=>{
  assert.equal(rank([{...lot,price:0}],{budget:0})[0].percent,100)
  assert.equal(rank([lot],{budget:0})[0].percent,65)
  for(const input of [{tonnes:0},{tonnes:NaN},{budget:-1},{city:'  '},{material:'*'}]){
    assert.deepEqual(rank([lot],input),[])
  }
})
