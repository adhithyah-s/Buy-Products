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

export function matchPoint(place:string,cities:City[]){
 const [raw,state]=place.toLowerCase().replace(/,?\s+india$/,'').split(',').map(part=>part.trim());
 const match=aliases.get(raw)||raw;
 const hit=cities.find(([city,region])=>city.toLowerCase()===match&&(!state||state===region.toLowerCase()));
 if(!hit)throw new RouteError('Could not locate “'+place+'”. Choose a city from the suggestions.');
 const [,,lon,lat]=hit;
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
  throw new RouteError('Invalid city coordinates. Choose a different city.');
 return {lon,lat,label:cityLabel(hit)};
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

let lastRoute=0;
// Designed for occasional, interactive lookups in the public demo.
export async function openRoadDistance(start:string,end:string,signal:AbortSignal):Promise<RoadDistance>{
 const cities=await loadCities();
 const a=matchPoint(start,cities);
 const b=matchPoint(end,cities);
 if(a.lat===b.lat&&a.lon===b.lon)throw new RouteError('Both locations match the same place. Try more specific addresses.');
 while(Date.now()-lastRoute<1100){
  await new Promise(resolve=>setTimeout(resolve,1100-(Date.now()-lastRoute)));
  signal.throwIfAborted();
 }
 signal.throwIfAborted();
 lastRoute=Date.now();
 const pair=a.lon+','+a.lat+';'+b.lon+','+b.lat;
 const response=await fetch('https://routing.openstreetmap.de/routed-car/route/v1/driving/'+pair+'?overview=false&steps=false&radiuses=5000;5000',{signal,credentials:'omit'});
 if(!response.ok&&response.status!==400)throw new Error('Routing unavailable');
 const result=await response.json() as {code:string;routes?:{distance:number}[]};
 if(result.code==='NoSegment'||result.code==='NoRoute')throw new RouteError('No connecting road found. Try nearby towns.');
 if(result.code!=='Ok')throw new Error('Routing unavailable');
 return {km:fromMetres(result.routes?.[0]?.distance),source:'OSRM',matched:a.label+' → '+b.label};
}
