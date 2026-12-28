'use client';
import {useEffect,useRef,useState} from 'react';
import {MapPin,Search} from 'lucide-react';
import {cityNearAddress,citySuggestions,coordinatePin,coordinates,type City,type RoutePoint} from '../lib/driving';
import {RoutePin} from './route-pin';

export type Endpoint={text:string;selected?:RoutePoint};
type Props={
 title:string;
 value:Endpoint;
 point?:RoutePoint;
 cities:City[];
 google:boolean;
 onChange:(next:Endpoint)=>void;
};

export function RouteField({title,value,point,cities,google,onChange}:Props){
 const [pending,setPending]=useState(false);
 const [matches,setMatches]=useState<RoutePoint[]>([]);
 const [error,setError]=useState('');
 const [pin,setPin]=useState<{initial?:RoutePoint}>();
 const active=useRef<AbortController|null>(null);
 const text=value.text.trim();
 const list=title+'-cities';
 useEffect(()=>()=>active.current?.abort(),[]);

 function update(next:Endpoint){
  active.current?.abort();
  setPending(false);setError('');setMatches([]);setPin(undefined);
  onChange(next);
 }
 async function find(){
  if(pending||text.length<4)return;
  const request=new AbortController();
  active.current=request;
  setMatches([]);setError('');setPending(true);
  const timeout=setTimeout(()=>request.abort('timeout'),14000);
  try{
   const reply=await fetch('/api/address-search',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({address:text}),signal:request.signal
   });
   const data=await reply.json() as {results?:RoutePoint[];error?:string};
   if(request.signal.aborted)return;
   if(!reply.ok||!Array.isArray(data.results)){
    setError(data.error||'Search unavailable. Drop a pin instead.');
   }else if(!data.results.length){
    setError('No building or street found. Try a nearby landmark and city, or set a pin.');
   }else setMatches(data.results);
  }catch{
   if(!request.signal.aborted||request.signal.reason==='timeout')setError('Search unavailable. Set a pin or paste coordinates.');
  }finally{
   clearTimeout(timeout);
   if(active.current===request)setPending(false);
  }
 }
 const canSearch=!google&&!point&&text.length>=4;
 const summary=point?.kind==='city'?'City centre':point?.kind==='pin'?'Pinned entrance':point?.kind==='address'?'Selected address':'';
 return <div className="route-field">
  <datalist id={list}>{citySuggestions(text,cities).map(city=><option key={city} value={city}/>)}</datalist>
  <label>{title}<input list={list} value={value.text} placeholder="Street, landmark or city" maxLength={240} autoComplete="off"
   onChange={e=>update({text:e.target.value})}
   onKeyDown={e=>{if(e.key==='Enter'&&canSearch&&!e.nativeEvent.isComposing){e.preventDefault();void find()}}}/></label>
  <div className="route-field-tools">
   {canSearch?<button disabled={pending} onClick={find} aria-label={'Find '+title.toLowerCase()+' address'}><Search size={14}/>{pending?'Finding…':'Find address'}</button>:<span>{summary}</span>}
   <button aria-label={'Set '+title.toLowerCase()+' pin'} onClick={()=>setPin({initial:point||cityNearAddress(text,cities)})}><MapPin size={14}/>{point?.kind==='pin'?'Adjust pin':'Set pin'}</button>
  </div>
  {canSearch&&<p className="address-hint">Search sends public business addresses to OpenStreetMap. Don’t enter personal or confidential details.</p>}
  {point?.kind==='pin'&&<p className="address-hint">{coordinates(point)}</p>}
  {error&&<p role="alert" className="address-hint">{error}</p>}
  {!!matches.length&&<div className="address-options" role="group" aria-label={title+' matches'}>
   <strong>Choose a match</strong>
   {matches.map(p=><button key={coordinates(p)+p.label} onClick={()=>{
    if(p.kind==='street')setPin({initial:p});
    else update({text:p.label,selected:p});
   }}><span>{p.label}</span><small>{p.kind==='street'?'Street only · Set entrance pin':'Use this address'}</small></button>)}
  </div>}
  {pin&&<RoutePin title={title} initial={pin.initial} onClose={()=>setPin(undefined)}
   onConfirm={selected=>update({text:!text||point?.kind==='city'||coordinatePin(text)?selected.label:text,selected})}/>}
 </div>;
}
