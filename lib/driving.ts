export type RoutePoint={lat:number;lon:number;label:string;kind:'city'|'address'|'street'|'pin'};
export type RoadDistance = {km:number; source:'OSRM'|'Google Maps'; matched?:string};
export type City=[name:string,state:string,lon:number,lat:number];
const aliases=new Map(Object.entries({
 bangalore:'bengaluru',mysore:'mysuru',tumakuru:'tumkur',mangalore:'mangaluru',
 hubli:'hubballi',belgaum:'belagavi',shimoga:'shivamogga',bombay:'mumbai',
 gurgaon:'gurugram',madras:'chennai',calcutta:'kolkata',cochin:'kochi',nasik:'nashik'
}));

export const cityLabel=([name,state]:City)=>name+', '+state;

export function citySuggestions(text:string,cities:City[]){
 const prefix=text.toLowerCase();
 if(!prefix)return [];
 const name=aliases.get(prefix)||prefix;
 const choices=new Set<string>();
 for(const city of cities){
  if(cityLabel(city).toLowerCase().startsWith(name))choices.add(cityLabel(city));
  if(choices.size>=8)break;
 }
 return [...choices];
}

export class RouteError extends Error {}

export function routeValidation(start:string,end:string){
 if(start.length<2||end.length<2)return 'Enter both locations to calculate the distance.';
 if(start.toLowerCase()===end.toLowerCase())return 'Choose two different locations.';
 return '';
}

export function fromMetres(value:unknown){
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)
  throw new RouteError('No driving route found. Try more specific locations.');
 return value/1000;
}

export function matchPoint(place:string,cities:City[]):RoutePoint{
 if(place.replace(/,?\s+india$/i,'').split(',').length>2)throw new RouteError('Choose a specific address or pin.');
 const [raw,state]=place.toLowerCase().replace(/,?\s+india$/,'').split(',').map(part=>part.trim());
 const match=aliases.get(raw)||raw;
 const hit=cities.find(([city,region])=>city.toLowerCase()===match&&(!state||state===region.toLowerCase()));
 if(!hit)throw new RouteError('Could not locate “'+place+'”. Choose a city from the suggestions.');
 const [,,lon,lat]=hit;
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
  throw new RouteError('Invalid city coordinates. Choose a different city.');
 return {lon,lat,label:cityLabel(hit),kind:'city'};
}

let directory:Promise<City[]>|undefined;
export function loadCities(){
 if(!directory)directory=fetch('/route-cities.json').then(async response=>{
  if(!response.ok)throw new Error('Directory unavailable');
  const data=await response.json() as {places:City[]};
  if(!Array.isArray(data.places)||!data.places.length)throw new Error('Directory unavailable');
  return data.places;
 }).catch(error=>{directory=undefined;throw error});
 return directory;
}

export function coordinates(point:RoutePoint){
 return point.lat.toFixed(6)+','+point.lon.toFixed(6);
}

export function coordinatePin(place:string):RoutePoint|undefined{
 const pair=place.trim().match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
 if(!pair)return;
 const lat=Number(pair[1]),lon=Number(pair[2]);
 if(lat<6||lat>38||lon<68||lon>98)return;
 return {lat,lon,label:lat.toFixed(6)+', '+lon.toFixed(6),kind:'pin'};
}

export function localPoint(place:string,cities:City[]){
 const pin=coordinatePin(place);
 if(pin)return pin;
 try{return matchPoint(place,cities)}catch{return undefined}
}

export function cityNearAddress(value:string,cities:City[]){
 for(const part of value.split(',').reverse()){
  const name=part.replace(/\b\d{6}\b/g,'').trim();
  if(name.length<2)continue;
  const found=localPoint(name,cities);
  if(found)return found;
 }
}

let lastRoute=0;
export async function openRoadDistance(start:string,end:string,signal:AbortSignal):Promise<RoadDistance>{
 const cities=await loadCities();
 return routeBetween(matchPoint(start,cities),matchPoint(end,cities),signal);
}

// Use a much smaller snapping radius for buildings than for city centroids.
export async function routeBetween(a:RoutePoint,b:RoutePoint,signal:AbortSignal):Promise<RoadDistance>{
 if(coordinates(a)===coordinates(b))throw new RouteError('Both locations match the same place. Select different points.');
 while(Date.now()-lastRoute<1100){
  await new Promise(resolve=>setTimeout(resolve,1100-(Date.now()-lastRoute)));
  signal.throwIfAborted();
 }
 signal.throwIfAborted();
 lastRoute=Date.now();
 const pair=a.lon+','+a.lat+';'+b.lon+','+b.lat;
 const radiuses=[a,b].map(p=>p.kind==='city'?5000:250).join(';');
 const response=await fetch('https://routing.openstreetmap.de/routed-car/route/v1/driving/'+pair+'?overview=false&steps=false&radiuses='+radiuses,{signal,credentials:'omit'});
 if(!response.ok&&response.status!==400)throw new Error('Routing unavailable');
 const result=await response.json() as {code:string;routes?:{distance:number}[]};
 if(result.code==='NoSegment'||result.code==='NoRoute')throw new RouteError('No road found near these points. Move the pin to a vehicle entrance.');
 if(result.code!=='Ok')throw new Error('Routing unavailable');
 return {km:fromMetres(result.routes?.[0]?.distance),source:'OSRM',matched:a.label+' → '+b.label};
}
