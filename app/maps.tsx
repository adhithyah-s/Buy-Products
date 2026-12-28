'use client';
import {useState} from 'react';
import {ArrowUpRight,MapPin} from 'lucide-react';
import {cityGroups,googleMaps} from '../lib/maps';
import type {Listing} from '../lib/domain';

export function GoogleMap({city,origin,caption}:{city:string;origin?:string;caption?:string}){
 const [satellite,setSatellite]=useState(false);
 const {src,href}=googleMaps(city,origin,satellite,process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY?.trim());
 const title=caption||(origin?origin+' → '+city:city);
 return <section className="geo-map" aria-label={origin?'Driving route':'Resource location'}>
  <div className="geo-header">
   <strong><MapPin size={17} aria-hidden="true"/>{title}</strong>
   <div className="geo-switch" role="group" aria-label="Map style">
    <button aria-pressed={!satellite} onClick={()=>setSatellite(false)}>Map</button>
    <button aria-pressed={satellite} onClick={()=>setSatellite(true)}>Satellite</button>
   </div>
  </div>
  <iframe key={src} title={'Google Maps · '+title} src={src} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
  <div className="geo-footer">
   <span>{origin?'Google Maps · Driving directions':'City view · Pickup addresses are private'}</span>
   <a href={href} target="_blank" rel="noopener noreferrer">Open in Google Maps <ArrowUpRight size={15}/></a>
  </div>
 </section>;
}

export function ResourceDirectory({listings,onExplore}:{listings:Listing[];onExplore:(city:string)=>void}){
 const [selected,setSelected]=useState('');
 const groups=cityGroups(listings);
 const current=groups.find(group=>group.city===selected)??groups[0];
 if(!current)return <section className="panel"><h2>No locations yet</h2><p>Listing cities will appear here once materials are added.</p></section>;
 const count=current.listings.length;
 const categories=[...new Set(current.listings.map(l=>l.category))];
 return <div className="resource-layout">
  <GoogleMap city={current.city}/>
  <section className="panel city-directory">
   <div className="panel-heading"><h2>Resource directory</h2><span className="badge">{groups.length} {groups.length===1?'city':'cities'}</span></div>
   <p>Choose a city to see its location and materials.</p>
   <div className="city-list" role="group" aria-label="Listing cities">
    {groups.map(({city,listings:lots})=><button key={city} aria-pressed={city===current.city} onClick={()=>setSelected(city)}>
     <MapPin size={16}/><strong>{city}</strong><span>{lots.length} {lots.length===1?'listing':'listings'}</span>
    </button>)}
   </div>
   <div className="city-insight" aria-live="polite">
    <h3>{current.city}</h3>
    <p>{categories.join(' · ')}</p>
    <p>Compare nearby suppliers first to reduce transport distance. Confirm material quality before pickup.</p>
    <button className="button dark" onClick={()=>onExplore(current.city)}>Explore {count} {count===1?'listing':'listings'} <ArrowUpRight size={16}/></button>
   </div>
  </section>
 </div>;
}
