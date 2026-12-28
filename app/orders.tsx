'use client';
import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Check,Circle,X,Search,Download,ArrowUpRight} from 'lucide-react';
import type {Exchange,Listing,OrderReviewer} from '../lib/domain';
import {downloadQualityPdf} from '../lib/quality-reports';
import {Empty,Modal} from './components';
const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
type Props={orders:Exchange[];listings:Listing[];reviewers:OrderReviewer[];userId:string;demo:boolean;role:string;review:boolean;client:SupabaseClient|null;busy:boolean;transition:(e:Exchange,action:string,reason?:string)=>Promise<boolean>;refresh:()=>Promise<void>;notify:(s:string)=>void;go:(s:string)=>void;addDemoReviewer:(r:OrderReviewer)=>void};
export function Orders(p:Props){
 const [query,setQuery]=useState(''),[creating,setCreating]=useState<Exchange|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [decline,setDecline]=useState<{order:Exchange; action:'rejected'|'fail'}|null>(null);
 const matches=p.orders.filter(o=>[o.material,o.id,p.listings.find(l=>l.id===o.listing_id)?.company||''].some(s=>s.toLowerCase().includes(query.toLowerCase())));
 async function createReviewer(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!creating)return;setSaving(true);setError('');
  const form=new FormData(event.currentTarget),name=String(form.get('name')),password=String(form.get('password'));
  try{
   if(p.demo){p.addDemoReviewer({order_id:creating.id,buyer_id:creating.buyer_id,reviewer_id:'demo-reviewer',reviewer_name:name,login_email:'Demo only — no sign-in account created',expires_at:null,deleted_at:null})}
   else if(p.client){
    const {data,error:invokeError}=await p.client.functions.invoke('order-reviewer',{body:{orderId:creating.id,name,password}});
    if(invokeError){const context=(invokeError as {context?:Response}).context;const body=await context?.json().catch(()=>null) as {error?:string}|null;throw new Error(body?.error||invokeError.message)}
    if(data?.error)throw new Error(data.error);
    await p.refresh();
   }
   setCreating(null);p.notify(p.demo?'Reviewer assigned. Switch to Reviewer to inspect this order.':'Reviewer account created. Its login ID is shown on the order. Share it and the password securely.');
  }catch(e){setError(e instanceof Error?e.message:'Unable to create reviewer.')}finally{setSaving(false)}
 }
 return <><div className="filter-bar"><label className="search-field"><Search size={18}/><input aria-label="Search orders" placeholder="Search material, supplier or order ID" value={query} onChange={e=>setQuery(e.target.value)}/></label><span className="badge">{p.review?'Buyer-company quality review':p.role==='admin'?'All demo orders · Read only':'Your purchase orders'}</span></div>
 {p.demo&&p.role==='buyer'&&<p className="demo-tip">For the farm bedding demo, request pine sawdust from the marketplace. Switch to Supplier to accept the request, then return as Buyer to assign a reviewer.</p>}
 <div className="transaction-list">{matches.map(o=>{const reviewer=p.reviewers.find(r=>r.order_id===o.id),supplier=(!p.demo||p.role==='supplier')&&o.seller_id===p.userId||(p.demo&&p.role==='supplier'&&o.buyer_id==='demo-user'),buyer=(!p.demo||p.role==='buyer')&&o.buyer_id===p.userId;
 const listing=p.listings.find(l=>l.id===o.listing_id);
 const rejected=o.status==='rejected',failed=o.inspection==='failed',done=o.status==='completed';
 const steps=rejected?['Requested','Declined']:failed?['Requested','Accepted','Inspection failed']:['Requested','Accepted','Inspected',...(done&&!o.received_at?[]:['Received']),'Completed'];
 const progress=done?steps.length:rejected?1:o.received_at?4:o.inspection==='passed'?3:o.status==='accepted'?2:1;
 const canReview=(!p.demo||p.role==='reviewer')&&reviewer&&!reviewer.deleted_at&&(!reviewer.expires_at||new Date(reviewer.expires_at).getTime()>Date.now())&&reviewer.reviewer_id===p.userId;
 return <section className="panel transaction" key={o.id}><div className="transaction-heading"><div><span className="section-kicker">ORDER {o.id.slice(0,8)}</span><h2>{o.material}</h2><p>{o.quantity} tonnes · {money(o.unit_price??p.listings.find(l=>l.id===o.listing_id)?.price??0)} / tonne · Total {money(o.quantity*(o.unit_price??p.listings.find(l=>l.id===o.listing_id)?.price??0))}</p></div><span className={`badge status-${o.status}`}>{failed?'Inspection failed':rejected?'Declined':o.status}</span></div>
 <div className="transaction-progress" aria-label="Order progress">{steps.map((s,i)=>{
 const stopped=(failed||rejected)&&i===steps.length-1;
 const Icon=stopped?X:i<progress?Check:Circle;
 return <span key={s} className={stopped?'stopped':i<progress?'done':''} aria-current={i===progress-1&&!stopped&&!rejected&&!failed?'step':undefined}><Icon size={14}/>{s}</span>
 })}</div>
 {(rejected||failed)&&<p className="order-reason"><strong>{failed?'Inspection failed':'Request declined'}</strong> · {o.rejection_reason||'No reason recorded for this earlier order.'}</p>}
 {listing?.address&&['accepted','completed'].includes(o.status)&&<p className="pickup-address">Pickup at {listing.address}</p>}
 <div className="transaction-actions"><span>{rejected?'Request closed':<>Quality inspection: <strong>{o.inspection}</strong></>}</span>{!p.demo&&o.quality_report_path&&<button className="button outline small" onClick={()=>downloadQualityPdf(p.demo?null:p.client,o.quality_report_path).catch(e=>p.notify(e.message))}><Download size={15}/>Quality PDF</button>}
 {o.status==='pending'&&supplier&&<><button disabled={p.busy} className="button outline small" onClick={()=>{setError('');setDecline({order:o,action:'rejected'})}}>Decline</button><button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'accepted')}>Accept purchase</button></>}
 {o.status==='accepted'&&o.inspection==='pending'&&buyer&&!reviewer&&<button className="button dark small" onClick={()=>{setError('');setCreating(o)}}>Create reviewer account<ArrowUpRight size={15}/></button>}
 {o.status==='accepted'&&o.inspection==='pending'&&canReview&&<><button disabled={p.busy} className="button outline small" onClick={()=>{setError('');setDecline({order:o,action:'fail'})}}>Fail inspection</button><button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'pass')}>Pass inspection</button></>}
 {o.status==='accepted'&&o.inspection==='passed'&&!o.received_at&&(buyer?<button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'received')}>Confirm receipt</button>:<p>Waiting for the buyer to confirm receipt.</p>)}
 {o.status==='accepted'&&o.inspection==='passed'&&o.received_at&&supplier&&<button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'completed')}>Complete purchase</button>}
 {o.inspection==='failed'&&<p className="error">Inspection failed. Purchase completion is blocked.</p>}</div>
 {reviewer&&<div className="reviewer-summary"><strong>Buyer-company reviewer: {reviewer.reviewer_name}</strong><p>Login ID: <span className="reviewer-login">{reviewer.login_email}</span></p><p>{reviewer.deleted_at?'Temporary account deleted. Inspection history is retained.':reviewer.expires_at?`Account expires ${new Date(reviewer.expires_at).toLocaleString()} and is scheduled for deletion.`:'This account will expire 7 days after purchase completion.'}</p></div>}
 {o.status==='accepted'&&o.inspection==='pending'&&!reviewer&&buyer&&<p className="fine-print">The buyer company creates one dedicated reviewer account for this order.</p>}
 </section>})}{!matches.length&&(query?<Empty text="No matching orders." label="Clear search" action={()=>setQuery('')}/>:p.role==='reviewer'?<p role="status" className="panel">No active assignments. The buyer can assign a reviewer after the supplier accepts an order.</p>:<Empty text="No purchase orders yet." label="Explore materials" action={()=>p.go('materials')}/>)}</div>
 <p className="fine-print">{p.demo?'Switch demo roles above to continue the order. Admin is read-only.':'Reviewers can access only their assigned order. The buyer company manages reviewer creation.'}</p>
 {decline&&<Modal title={decline.action==='fail'?'Fail inspection':'Decline purchase'} onClose={()=>setDecline(null)}>
 <form onSubmit={async e=>{
   e.preventDefault();
   const reason=String(new FormData(e.currentTarget).get('reason')).trim();
   if(reason.length<3){setError('Enter at least three characters.');return}
   if(await p.transition(decline.order,decline.action,reason))setDecline(null);
   else setError('Unable to save the decision. Refresh the order and try again.');
 }}>
 <label>Reason shared with both businesses<input name="reason" required minLength={3} maxLength={300} autoFocus/></label>
 {error&&<p className="error" role="alert">{error}</p>}
 <button disabled={p.busy} className="button dark full">Confirm decision</button></form></Modal>}
 {creating&&<Modal title="Create your company’s reviewer." onClose={()=>{if(!saving)setCreating(null)}}><p>One reviewer account for {creating.material}. This account can inspect only this order and expires 7 days after completion.</p><form onSubmit={createReviewer}><label>Reviewer name<input name="name" required minLength={2} maxLength={120} autoComplete="off"/></label>{!p.demo&&<><label>Reviewer password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label><p className="fine-print">A dedicated login ID will be generated. Share it and this password securely with your company’s reviewer. No email is sent.</p></>}{error&&<p className="error" role="alert">{error}</p>}<button disabled={saving} className="button dark full">{saving?'Creating…':'Create reviewer account'}</button></form></Modal>}</>;
}

