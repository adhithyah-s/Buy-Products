export type Material = 'Metal' | 'Plastic' | 'Mineral' | 'Organic' | 'Textile';
export type Listing = {id:string; owner_id:string; company:string; name:string; category:Material; quantity:number; available_quantity?:number; quality_report_path?:string; price:number; city:string; address?:string; condition?:string; photo_path?:string; photo_url?:string; status:'available'|'reserved'|'exchanged'; created_at:string};
export type Exchange = {
 id:string; listing_id:string; buyer_id:string; seller_id:string;
 seller_company?:string|null; buyer_company?:string|null; pickup_city?:string|null;
 material:string; quantity:number; unit_price?:number; quality_report_path?:string;
 completed_at?:string; received_at?:string; rejection_reason?:string;
 status:'pending'|'accepted'|'rejected'|'completed'; inspection:'pending'|'passed'|'failed'; created_at:string;
};
export type OrderReviewer = {order_id:string;buyer_id:string;reviewer_id:string|null;reviewer_name:string;login_email:string;expires_at:string|null;deleted_at:string|null};
export const availableStock=(l:Listing)=>l.available_quantity??(l.status==='available'?l.quantity:0);
export function validatePurchase(quantity:number, available:number):string|null {
 if(!Number.isFinite(quantity)||quantity<0.01||quantity>available||Math.abs(quantity*100-Math.round(quantity*100))>1e-7) return 'Enter a quantity from 0.01 tonnes up to the available stock, using at most two decimal places.';
 return null;
}
export const categories:Material[] = ['Metal','Plastic','Mineral','Organic','Textile'];
export const factors:Record<Material,number> = {Metal:1.8,Plastic:1.5,Mineral:0.25,Organic:0.4,Textile:2.1};
export const uses:Record<Material,string[]> = {Metal:['Secondary metal manufacturing','Precision casting','Construction components'],Plastic:['Recycled packaging','Polymer composite boards','Industrial moulding'],Mineral:['Low-carbon cement','Road base aggregate','Precast construction'],Organic:['Anaerobic digestion','Industrial composting','Biomass fuel'],Textile:['Acoustic insulation','Recycled yarn','Industrial wiping cloth']};
export function validateListing(value: {name:string;company:string;city:string;quantity:number;price:number;category:string;address?:string;condition?:string}): string | null {
  if (![value.name,value.company,value.city].every(v=>v.trim().length>=2 && v.trim().length<=120)) return 'Enter a material, company and city between 2 and 120 characters.';
  if (value.condition!==undefined && (value.condition.trim().length<2||value.condition.trim().length>160)) return 'Describe the material condition in 2 to 160 characters.';
  if (value.address!==undefined && (value.address.trim().length<10||value.address.trim().length>500)) return 'Enter a full pickup address between 10 and 500 characters.';
  if (!categories.includes(value.category as Material)) return 'Choose a supported material category.';
  if (!Number.isFinite(value.quantity) || value.quantity<0.01 || value.quantity>1000000) return 'Quantity must be between 0.01 and 1,000,000 tonnes.';
  if (!Number.isFinite(value.price) || value.price<0 || value.price>10000000) return 'Enter a valid price between 0 and 10,000,000 per tonne.';
  if ([value.quantity,value.price].some(n=>Number(n.toFixed(2))!==n)) return 'Use at most two decimal places for quantity and price.';
  return null;
}
export function simulate(quantity:number,distance:number,capacity:number,electric:boolean) {
  if (![quantity,distance,capacity].every(Number.isFinite) || quantity<=0 || distance<=0 || capacity<=0) throw new Error('Simulation inputs must be positive numbers.');
  const trips=Math.ceil(quantity/capacity);
  const emissions=trips*distance*(electric?0.18:0.85)/1000;
  return {trips,emissions,cost:Math.round(trips*distance*(electric?1.2:1.65)),hours:distance/45 + trips*0.5, avoided:trips*distance*0.85/1000-emissions};
}
export const demoRoles = {
 buyer: {id:'demo-user',name:'Valley Dairy Farm'},
 supplier: {id:'supplier-wood',name:'Sahyadri Timber Works'},
 reviewer: {id:'demo-reviewer',name:'Valley Dairy · Inspector'},
 admin: {id:'demo-admin',name:'Demo administrator'}
};
export type DemoRole = keyof typeof demoRoles;
export const seedListings:Listing[] = [
 {id:'demo-sawdust',owner_id:'supplier-wood',company:'Sahyadri Timber Works',name:'Pine sawdust',condition:'Dry, screened, untreated pine. Farm bedding candidate subject to inspection.',category:'Organic',quantity:0.5,price:2200,city:'Pune',address:'Unit 12, Demo Timber Yard, Bhosari, Pune 411026',status:'available',created_at:'2026-11-08T10:00:00Z'},
 {id:'demo-1',condition:'Clean, sorted offcuts',owner_id:'supplier-1',company:'Deccan Precision Works',name:'Aluminium offcuts',category:'Metal',quantity:24,price:145000,city:'Pune',status:'available',created_at:'2026-11-02T10:00:00Z'},
 {id:'demo-2',condition:'Washed and dried flakes',owner_id:'supplier-2',company:'ReForm Polymers',name:'HDPE regrind',category:'Plastic',quantity:18,price:48000,city:'Mumbai',status:'available',created_at:'2026-11-03T10:00:00Z'},
 {id:'demo-3',condition:'Dry, stored in sealed silos',owner_id:'demo-user',company:'Your business',name:'Fly ash',category:'Mineral',quantity:120,price:600,city:'Pune',status:'available',created_at:'2026-11-04T10:00:00Z'},
 {id:'demo-4',condition:'Sorted, undyed fabric',owner_id:'supplier-4',company:'Weave Again Mills',name:'Cotton cuttings',category:'Textile',quantity:8.5,price:18000,city:'Ahmedabad',status:'available',created_at:'2026-11-05T10:00:00Z'},
 {id:'demo-5',condition:'Dry, screened husk',owner_id:'supplier-5',company:'Greenfield Processing',name:'Rice husk',category:'Organic',quantity:65,price:3500,city:'Nashik',status:'available',created_at:'2026-11-06T10:00:00Z'},
 {id:'demo-6',condition:'Separated machining scrap',owner_id:'demo-user',company:'Your business',name:'Steel turnings',category:'Metal',quantity:32,price:26000,city:'Pune',status:'exchanged',created_at:'2026-10-15T10:00:00Z'}
];
export const seedExchanges:Exchange[]=[
 {id:'timber-demo',listing_id:'demo-sawdust',buyer_id:'supplier-5',seller_id:'supplier-wood',seller_company:demoRoles.supplier.name,buyer_company:'Greenfield Processing',pickup_city:'Pune',material:'Pine sawdust',quantity:0.4,unit_price:2200,status:'pending',inspection:'pending',created_at:'2026-11-09T10:00:00Z'},{id:'exchange-demo',listing_id:'demo-6',buyer_id:'supplier-1',seller_id:'demo-user',seller_company:demoRoles.buyer.name,buyer_company:'Deccan Precision Works',pickup_city:'Pune',material:'Steel turnings',quantity:32,unit_price:26000,status:'completed',inspection:'passed',created_at:'2026-10-24T10:00:00Z'}];

