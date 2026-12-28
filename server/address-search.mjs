// The local server shares this clock across tabs. Vercel also reserves a shared slot.
const service='https://nominatim.openstreetmap.org/search';
const cache=new Map();
let nextSearch=0;
let busy=false;

export function addressResults(json){
 if(!Array.isArray(json))throw new Error('Unexpected result');
 return json.flatMap(row=>{
  const lat=Number(row?.lat),lon=Number(row?.lon);
  if(!(lat>=6&&lat<=38&&lon>=68&&lon<=98)||typeof row.display_name!=='string')return [];
  if(!Number.isFinite(Number(row.place_rank))||Number(row.place_rank)<26)return [];
  const kind=Number(row.place_rank)>=30?'address':'street';
  return [{lat,lon,label:row.display_name.slice(0,380),kind}];
 }).slice(0,5);
}

export default async function addressSearch(req,res,reserve){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, no-store');
 function send(status,content){res.statusCode=status;res.end(JSON.stringify(content))}
 const host=req.headers.host||'';
 if(reserve){
  if(process.env.VERCEL_ENV!=='production'||req.headers.origin!=='https://'+host)
   return send(403,{error:'Use the production Logistics Lab to search addresses.'});
 }else if(process.env.VERCEL||!['localhost','127.0.0.1','[::1]'].includes(host.replace(/:\d+$/,''))){
  return send(403,{error:'Use the local Logistics Lab to search addresses.'});
 }
 if(req.method!=='POST')return send(405,{error:'Use POST.'});
 if(!/^application\/json(\s*;|$)/i.test(req.headers['content-type']||''))return send(415,{error:'Expected JSON.'});
 if(req.headers['sec-fetch-site']==='cross-site')return send(403,{error:'Use the Logistics Lab.'});
 let input;
 try{
  input=req.body;
  if(input===undefined){
   let raw='';
   for await(const chunk of req){
    raw+=chunk;
    if(raw.length>1600)return send(413,{error:'Address too long.'});
   }
   input=raw;
  }
  if(typeof input==='string')input=JSON.parse(input);
 }catch{return send(400,{error:'Invalid request.'})}
 const query=typeof input?.address==='string'?input.address.trim().replace(/\s+/g,' '):'';
 if(query.length<4||query.length>240||query.includes('@')||/https?:\/\//i.test(query))
  return send(400,{error:'Enter a public business address and city in India.'});
 const key=query.toLowerCase();
 const hit=cache.get(key);
 if(hit&&hit.expires>Date.now())return send(200,{results:hit.results});
 function limited(){
   res.setHeader('Retry-After','3');
   return send(429,{error:'Address search is busy. Try again in a few seconds.'});
 }
 if(busy||Date.now()<nextSearch)return limited();
 try{
  busy=true;
  if(reserve&&!await reserve())return limited();
  nextSearch=Date.now()+1200;
  const url=new URL(process.env.ADDRESS_SEARCH_URL||service);
  if(url.protocol!=='https:')throw new Error('Invalid provider');
  url.search=new URLSearchParams({q:query,countrycodes:'in',format:'jsonv2',limit:'5','accept-language':'en'}).toString();
  const reply=await fetch(url,{
   headers:{'User-Agent':'BuyProducts-Logistics/1.0 (+https://buy-product-tau.vercel.app/)','Accept':'application/json'},
   signal:AbortSignal.timeout(8500),redirect:'error'
  });
  if(!reply.ok)throw new Error('Provider unavailable');
  const results=addressResults(await reply.json());
  if(cache.size>=100)cache.delete(cache.keys().next().value);
  cache.set(key,{results,expires:Date.now()+3600000});
  send(200,{results});
 }catch{
  send(503,{error:'Address search is unavailable. Set a pin or paste coordinates instead.'});
 }finally{busy=false}
}
