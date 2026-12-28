export type RoadDistance = {km:number; source:'OSRM'|'Google Maps'; matched?:string};
type Point={lon:number;lat:number;label:string};
type Feature={geometry?:{coordinates?:number[]};properties?:{countrycode?:string;name?:string;city?:string;state?:string;type?:string}};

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

export function matchPoint(place:string,features:Feature[]):Point{
 const matches=features.filter(f=>f.properties?.countrycode?.toUpperCase()==='IN'&&f.geometry?.coordinates?.length===2);
 const hit=matches.find(f=>f.properties?.type==='city'&&f.properties.name?.toLowerCase()===place.toLowerCase())??matches[0];
 const [lon,lat]=hit?.geometry?.coordinates??[];
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
  throw new RouteError('Could not locate “'+place+'”. Add a city or state in India.');
 const info=hit.properties;
 const label=[...new Set([info?.name,info?.city,info?.state].filter(Boolean))].join(', ');
 return {lon,lat,label:label||place};
}

const points=new Map<string,Point>();
let lastRoute=0;
async function locate(place:string,signal:AbortSignal){
 const key=place.toLowerCase();
 const cached=points.get(key);
 if(cached)return cached;
 const params=new URLSearchParams({q:place,lang:'en',countrycode:'IN',limit:'4'});
 const response=await fetch('https://photon.komoot.io/api/?'+params,{signal,credentials:'omit'});
 if(!response.ok)throw new Error('Lookup unavailable');
 const data=await response.json() as {features:Feature[]};
 if(!Array.isArray(data?.features))throw new Error('Lookup unavailable');
 const result=matchPoint(place,data.features);
 if(points.size>=40)points.clear();
 points.set(key,result);
 return result;
}

// Designed for occasional, interactive lookups in the public demo.
export async function openRoadDistance(start:string,end:string,signal:AbortSignal):Promise<RoadDistance>{
 const a=await locate(start,signal);
 const b=await locate(end,signal);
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
