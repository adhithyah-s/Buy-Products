'use client';
import {useEffect,useRef,useState} from 'react';
import {MapPin} from 'lucide-react';
import {Modal} from './components';
import {coordinatePin,coordinates,type RoutePoint} from '../lib/driving';
import 'leaflet/dist/leaflet.css';

type Props={
 title:string;
 initial?:RoutePoint;
 onClose:()=>void;
 onConfirm:(point:RoutePoint)=>void;
};

export function RoutePin({title,initial,onClose,onConfirm}:Props){
 const host=useRef<HTMLDivElement>(null);
 const [pin,setPin]=useState<RoutePoint>();
 const [message,setMessage]=useState('Loading map…');
 const [initialPoint]=useState(initial);
 useEffect(()=>{
  let disposed=false;
  let map:import('leaflet').Map|undefined;
  void import('leaflet').then(L=>{
   if(!host.current||disposed)return;
   const zoom=initialPoint?initialPoint.kind==='city'?13:17:5;
   const start:[number,number]=initialPoint?[initialPoint.lat,initialPoint.lon]:[21.2,78.9];
   const view=L.map(host.current,{zoomControl:true,maxZoom:19,minZoom:4,zoomAnimation:false,inertia:false}).setView(start,zoom);
   map=view;
   view.attributionControl.setPrefix(false);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>'
   }).on('tileerror',()=>setMessage('Map tiles unavailable. You can also paste coordinates in the route field.')).addTo(view);
   const update=()=>{
    const centre=view.getCenter();
    const point=coordinatePin(centre.lat.toFixed(6)+','+centre.lng.toFixed(6));
    const warning=!point?'Move the pin to a location in India.':view.getZoom()<15?'Zoom in to street level to confirm the pin.':'';
    setPin(warning?undefined:point);
    setMessage(warning);
   };
   view.on('movestart zoomstart',()=>{setPin(undefined);setMessage('Positioning pin…')});
   view.on('moveend zoomend',update);
   view.on('click',e=>view.setView(e.latlng,Math.min(19,view.getZoom()<15?view.getZoom()+2:view.getZoom()),{animate:false}));
   view.invalidateSize();
   update();
  }).catch(()=>setMessage('Map unavailable. Paste latitude and longitude in the route field instead.'));
  return ()=>{disposed=true;map?.remove()};
 },[initialPoint]);
 return <Modal title={'Pin '+title.toLowerCase()} onClose={onClose}>
  <p>Drag the map or tap a spot to place the pin on the vehicle entrance. Use the arrow keys to fine-tune it.</p>
  <div className="pin-picker">
   <div ref={host} aria-label="Move the map to select a route point"/>
   <MapPin className="pin-centre" size={36} fill="#111" stroke="#fff" aria-hidden="true"/>
  </div>
  <p role="status">{message||(pin&&coordinates(pin))}</p>
  <button type="button" className="button dark full" disabled={!pin} onClick={()=>{if(pin)onConfirm(pin)}}>Use this pin</button>
 </Modal>;
}
