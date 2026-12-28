// Directory maps use cities only. The logistics planner accepts manually entered places.
export function cleanCity(city:string){
 return city.trim().replace(/\s+/g,' ');
}

export function cityGroups<T extends {city:string}>(listings:T[]){
 const groups=new Map<string,{city:string;listings:T[]}>();
 for(const listing of listings){
  const city=cleanCity(listing.city);
  if(!city)continue;
  const key=city.toLowerCase();
  const group=groups.get(key)??{city,listings:[]};
  group.listings.push(listing);
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>b.listings.length-a.listings.length||a.city.localeCompare(b.city,'en-IN'));
}

export function inIndia(city:string){
 return /\bIndia$/i.test(city)||/^[+-]?\d+\.\d+,\s*[+-]?\d+\.\d+$/.test(city)?city:city+', India';
}

export function googleMaps(city:string,origin:string|undefined,satellite:boolean,embedKey=''){
 const target=inIndia(city);
 const start=origin?inIndia(origin):'';
 const link=new URL('https://www.google.com/maps/'+(start?'dir/':'search/'));
 link.searchParams.set('api','1');
 const frame=new URL('https://www.google.com/maps');
 if(start){
  link.searchParams.set('origin',start);
  link.searchParams.set('destination',target);
  link.searchParams.set('travelmode','driving');
 }else link.searchParams.set('query',target);
 if(embedKey){
  frame.pathname+='/embed/v1/'+(start?'directions':'place');
  frame.searchParams.set('key',embedKey);
  frame.searchParams.set('maptype',satellite?'satellite':'roadmap');
  if(start){
   frame.searchParams.set('origin',start);
   frame.searchParams.set('destination',target);
   frame.searchParams.set('mode','driving');
  }else frame.searchParams.set('q',target);
 }else{
  // Standard Google Maps web embeds for installations without a developer key.
  frame.searchParams.set('output','embed');
  frame.searchParams.set('t',satellite?'k':'m');
  if(start){
   frame.searchParams.set('saddr',start);
   frame.searchParams.set('daddr',target);
   frame.searchParams.set('dirflg','d');
  }else frame.searchParams.set('q',target);
 }
 if(!start)frame.searchParams.set(embedKey?'zoom':'z','11');
 return {src:frame.href,href:link.href};
}
