'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,Trash2} from 'lucide-react';
import {categories,type Material} from '../lib/domain';
import {validateMaterialPhoto} from '../lib/material-photo';
import {MaterialArt} from './components';

export function ListingFields({busy}:{busy:boolean}){
 const [category,setCategory]=useState<Material>('Metal');
 const [photo,setPhoto]=useState('');
 const [issue,setIssue]=useState('');
 const [checking,setChecking]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const revision=useRef(0);
 useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo)},[photo]);

 async function choose(file?:File){
  const id=++revision.current;
  const field=input.current!;
  field.setCustomValidity(file?'Wait for the photo to finish loading.':'');
  setIssue('');
  setPhoto('');
  setChecking(!!file);
  if(!file){field.value='';return}
  try{
   await validateMaterialPhoto(file);
   if(revision.current!==id||!field.isConnected)return;
   setPhoto(URL.createObjectURL(file));
   field.setCustomValidity('');
  }catch(error){
   if(revision.current!==id)return;
   const message=error instanceof Error?error.message:'Try another photo.';
   field.setCustomValidity(message);
   setIssue(message);
  }finally{if(revision.current===id)setChecking(false)}
 }

 return <>
  <div className="form-grid listing-identity">
   <label>Material name<input autoFocus name="name" required minLength={2} maxLength={120} placeholder="e.g. Aluminium offcuts"/></label>
   <label>Material category<select name="category" value={category} onChange={e=>setCategory(e.target.value as Material)}>
    {categories.map(c=><option key={c}>{c}</option>)}
   </select></label>
  </div>
  <div className="listing-photo">
   <MaterialArt category={category} photo={photo} preview/>
   <div className="photo-actions">
    <label className="photo-choose">
     <Camera size={16} aria-hidden="true"/>{checking?'Checking…':photo?'Replace photo':issue?'Try another':'Upload photo'}
     <input type="file" name="photo" aria-label="Material photo" aria-describedby="photo-help" accept="image/jpeg,image/png,image/webp"
      disabled={busy} ref={input} onChange={e=>void choose(e.target.files?.[0])}/>
    </label>
    {(photo||issue||checking)&&<button disabled={busy} type="button" aria-label="Remove photo" title="Remove photo" onClick={()=>void choose()}><Trash2 size={16}/></button>}
   </div>
  </div>
  <p className="photo-help" id="photo-help" aria-live="polite">{photo?'Your photo will appear on the listing.':'Optional. Upload a photo of the actual material or keep the category image.'} JPEG, PNG or WebP up to 3 MB.</p>
  {issue&&<p role="alert" className="error">{issue}</p>}
  <label>Material condition<input required name="condition" minLength={2} maxLength={160} placeholder="e.g. Dry, sorted and free of paint"/></label>
  <div className="form-grid">
   <label>Quantity (tonnes)<input name="quantity" type="number" min="0.01" max="1000000" step="0.01" required placeholder="24"/></label>
   <label>Price (₹ / tonne)<input name="price" type="number" min="0" max="10000000" step="0.01" required placeholder="420"/></label>
  </div>
  <label>City<input name="city" defaultValue="Pune" required minLength={2} maxLength={120}/></label>
  <label>Pickup address<input name="address" required minLength={10} maxLength={500} autoComplete="street-address" placeholder="Plot / building, street, area, state and PIN code"/></label>
  <label>Quality report (PDF, up to 10 MB)<input name="report" type="file" accept="application/pdf,.pdf" required/></label>
 </>;
}
