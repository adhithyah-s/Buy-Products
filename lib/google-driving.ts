/// <reference types="google.maps" />
import {importLibrary,setOptions} from '@googlemaps/js-api-loader';
import {inIndia} from './maps';
import {fromMetres,type RoadDistance} from './driving';

let configured=false;
export async function googleRoadDistance(start:string,end:string,key:string,signal:AbortSignal):Promise<RoadDistance>{
 if(!configured){
  setOptions({key,v:'weekly',region:'IN'});
  configured=true;
 }
 const {Route}=await importLibrary('routes');
 signal.throwIfAborted();
 const {routes}=await Route.computeRoutes({
  origin:inIndia(start),destination:inIndia(end),travelMode:'DRIVING',fields:['distanceMeters']
 });
 return {km:fromMetres(routes?.[0]?.distanceMeters),source:'Google Maps'};
}
