'use client';
import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,ArrowUpDown,Truck,Navigation,RotateCcw} from 'lucide-react';
import {cleanCity} from '../lib/maps';
import {coordinates,localPoint,loadCities,type City,routeBetween,routeValidation,RouteError,type RoadDistance,type RoutePoint} from '../lib/driving';
import {RouteField,type Endpoint} from './route-field';
import {simulate} from '../lib/domain';
import {GoogleMap} from './maps';

const browserKey=process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY?.trim();
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const kilometres=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
type Lookup={id:string;distance?:RoadDistance;error?:string};

function useDistance(start:string,end:string,a:RoutePoint|undefined,b:RoutePoint|undefined,issue:string){
 const [attempt,setAttempt]=useState(0);
 const [lookup,setLookup]=useState<Lookup>();
 const id=JSON.stringify([start,end,a,b,attempt]);
 useEffect(()=>{
  if(issue)return;
  const controller=new AbortController();
  const {signal}=controller;
  let timeout:ReturnType<typeof setTimeout>;
  const delay=setTimeout(async()=>{
   setLookup({id});
   timeout=setTimeout(()=>{
    controller.abort();
    setLookup({id,error:'The route lookup timed out. Try again.'});
   },16000);
   try{
    const distance=browserKey
     ?await (await import('../lib/google-driving')).googleRoadDistance(start,end,browserKey,signal)
     :await routeBetween(a!,b!,signal);
    if(!signal.aborted)setLookup({id,distance});
   }catch(error){
    if(!signal.aborted)setLookup({id,error:error instanceof RouteError?error.message:'Could not calculate the route. Check both places and try again.'});
   }finally{
    clearTimeout(timeout);
   }
  },850);
  return ()=>{clearTimeout(delay);clearTimeout(timeout);controller.abort()};
 },[start,end,a,b,id,issue]);
 const active=!issue&&lookup?.id===id?lookup:undefined;
 return {issue,error:active?.error,distance:active?.distance,showMap:!!active,retry:()=>setAttempt(n=>n+1)};
}

export function LogisticsLab({notify}:{notify:(message:string)=>void}){
 const [cities,setCities]=useState<City[]>([]);
 useEffect(()=>{
  void loadCities().then(setCities).catch(()=>{ /* Pins and address lookup still work offline from the city directory. */ });
 },[]);
 const [origin,setOrigin]=useState<Endpoint>({text:'Pune'});
 const [destination,setDestination]=useState<Endpoint>({text:'Mumbai'});
 const [swap,setSwap]=useState(false);
 const [load,setLoad]=useState(24);
 const [capacity,setCapacity]=useState(12);
 const [electric,setElectric]=useState(true);
 const [estimatedRoute,setEstimatedRoute]=useState<RoadDistance>();
 const from=cleanCity(origin.text),to=cleanCity(destination.text);
 const a=useMemo(()=>origin.selected||localPoint(from,cities),[origin,from,cities]);
 const b=useMemo(()=>destination.selected||localPoint(to,cities),[destination,to,cities]);
 const start=a?coordinates(a):from,end=b?coordinates(b):to;
 const validation=routeValidation(start,end)||(!browserKey&&(!a||!b)?'Find the address or set a pin for '+(!a?'the origin':'the destination')+'.':'');
 const {issue,error,distance,showMap,retry}=useDistance(start,end,a,b,validation);
 const result=distance&&estimatedRoute===distance?simulate(load,distance.km,capacity,electric):null;
 const status=issue||error||'Calculating driving distance…';
 return <>
  <div className="logistics-layout">
   <section className="panel transport-controls">
    <h2>Plan your route</h2>
    <p>Enter an Indian address, city or coordinates. Pin the vehicle entrance for a closer estimate.</p>
    <div className="route-inputs">
     <RouteField key={'from'+swap} title="Origin" value={origin} point={a} cities={cities} google={!!browserKey}
      onChange={value=>{setOrigin(value);setEstimatedRoute(undefined)}}/>
     <button className="route-swap" aria-label="Swap origin and destination" title="Swap locations" onClick={()=>{setOrigin(destination);setDestination(origin);setSwap(!swap);setEstimatedRoute(undefined)}}><ArrowUpDown size={16}/></button>
     <RouteField key={'to'+swap} title="Destination" value={destination} point={b} cities={cities} google={!!browserKey}
      onChange={value=>{setDestination(value);setEstimatedRoute(undefined)}}/>
    </div>
    <div className="road-distance">
     <div role="status" aria-live="polite">
      <span><Navigation size={14}/>Driving distance</span>
      {distance?<><strong>{distance.km<0.01?'Under 0.01':kilometres.format(distance.km)} <small>km</small></strong>
       {distance.matched&&<details className="route-matches"><summary>View route points</summary>
        <p><strong>Origin</strong>{a?.label}</p><p><strong>Destination</strong>{b?.label}</p>
       </details>}</>:<p>{status}</p>}
     </div>
     {error&&<button className="under-link" onClick={retry}><RotateCcw size={13}/>Retry</button>}
     <small>{browserKey?'Google Maps':<>Cities by <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a><br/>Via <a href="https://project-osrm.org/" target="_blank" rel="noreferrer">OSRM</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></>}</small>
    </div>
    <label>Material load <strong>{load} tonnes</strong><input type="range" min="1" max="200" value={load} onChange={e=>{setLoad(+e.target.value);setEstimatedRoute(undefined)}}/></label>
    <label>Vehicle capacity<select value={capacity} onChange={e=>{setCapacity(+e.target.value);setEstimatedRoute(undefined)}}>
     <option value="6">6 tonnes · Light truck</option>
     <option value="12">12 tonnes · Medium truck</option>
     <option value="24">24 tonnes · Heavy truck</option>
    </select></label>
    <div className="segmented">
     <button className={electric?'active':''} aria-pressed={electric} onClick={()=>{setElectric(true);setEstimatedRoute(undefined)}}>Electric fleet</button>
     <button className={!electric?'active':''} aria-pressed={!electric} onClick={()=>{setElectric(false);setEstimatedRoute(undefined)}}>Diesel fleet</button>
    </div>
    <button className="button dark full" disabled={!distance} onClick={()=>{setEstimatedRoute(distance);notify('Estimation complete. Results updated.')}}>Run estimation <ArrowUpRight size={17}/></button>
   </section>
   <div className="route-preview">
    {showMap?<GoogleMap origin={start} city={end} caption={(a?.kind==='pin'?'Pickup pin':from.split(',')[0])+' → '+(b?.kind==='pin'?'Delivery pin':to.split(',')[0])}/>:<div className="route-placeholder"><Navigation size={24}/>{issue||'Updating route…'}</div>}
    {!browserKey&&<p className="route-source">OSRM estimates driving distance between the selected points. Google Maps may choose a different road.</p>}
    {result?<><div className="simulation-results" aria-live="polite">
     <div><span>Required trips</span><strong>{result.trips}</strong></div>
     <div><span>Estimated transport cost</span><strong>{currency.format(result.cost)}</strong></div>
     <div><span>Transport emissions</span><strong>{result.emissions.toFixed(2)} <small>tCO₂e</small></strong></div>
     <div><span>Avoided vs. diesel</span><strong>{result.avoided.toFixed(2)} <small>tCO₂e</small></strong></div>
    </div>
    <p className="fine-print">Illustrative one-way estimates per vehicle trip. {electric?'Electric vehicles use 0.18 kg CO₂e/km and ₹1.20/km.':'Diesel vehicles use 0.85 kg CO₂e/km and ₹1.65/km.'} Return trips and charging are excluded.</p></>:<p className="connection-note">Run estimation to see trips, transport costs and emissions.</p>}
   </div>
  </div>
  <section className="panel section-gap">
   <div className="panel-heading"><h2>Fleet scenario</h2><span className="badge">Simulated availability</span></div>
   {['Buy-Products-E01','Buy-Products-E02','Buy-Products-D03'].map((t,i)=>{
    const allocated=result&&i===(electric?0:2);
    return <div className="activity" key={t}><Truck size={22}/><div><strong>{t} · {i===2?'Diesel':'Electric'}</strong>
     <small>{allocated?capacity:i===2?'24':'12'} tonne capacity</small></div>
     <span className="badge">{allocated?'Allocated to scenario':'Available in scenario'}</span></div>
   })}
  </section>
 </>;
}
