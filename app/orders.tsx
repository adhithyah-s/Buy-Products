'use client';
import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Check,ChevronDown,Circle,X,Search,Download,ArrowUpRight} from 'lucide-react';
import {reviewerEmail,reviewerLoginId,suggestUsername,usernameHint} from '../supabase/functions/_shared/reviewer-login';
import {demoRoles} from '../lib/domain';
import type {Exchange,Listing,OrderReviewer} from '../lib/domain';
import {downloadQualityPdf} from '../lib/quality-reports';
import {Empty,Modal} from './components';
const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
const dateTime=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short'});
function orderDate(value:string){
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'Date unavailable':dateTime.format(date);
}

function ReviewerUsername({email}:{email:string}){
 const id=reviewerLoginId(email);
 const [status,setStatus]=useState('');
 async function copyId(){
  try{await navigator.clipboard.writeText(id);setStatus('Username copied.')}
  catch{setStatus('Select the username above and copy it manually.')}
 }
 return <>
  <p>Reviewer username: <strong className="reviewer-login">{id}</strong></p>
  <button type="button" className="under-link" onClick={copyId}>Copy username</button>
  <span role="status"> {status}</span>
 </>;
}

function orderGuidance(o:Exchange,buyer:boolean,reviewer?:OrderReviewer){
 if(o.status==='completed')return 'This purchase is complete. No further action is needed.';
 if(o.status==='rejected')return 'The supplier declined this request. This order is closed.';
 if(o.inspection==='failed')return 'The material failed inspection. This purchase cannot be completed.';
 if(o.status==='pending')return 'The supplier must accept the request before the buyer can assign a reviewer.';
 if(o.inspection==='pending'){
  if(buyer&&!reviewer)return 'Create a reviewer account for this order so your company can inspect the material.';
  return 'The buyer’s reviewer must inspect and approve the material before the buyer can confirm receipt.';
 }
 if(!o.received_at)return 'The buyer must confirm receipt after receiving the material. The supplier can then complete the purchase.';
 return 'The buyer confirmed receipt. The supplier must select “Complete purchase” to finish this order.';
}

function OrderDetails({order:o,listing,reviewer,buyer,sellerName,buyerName,price}:{
 order:Exchange;listing?:Listing;reviewer?:OrderReviewer;buyer:boolean;sellerName:string;buyerName:string;price?:number;
}){
 const closed=o.status==='completed'||o.status==='rejected'||o.inspection==='failed';
 const address=(o.status==='accepted'||o.status==='completed')&&listing?.address;
 const city=o.pickup_city||listing?.city;
 return <details className="order-details">
  <summary><span>View details</span><span>Hide details</span><ChevronDown size={15} aria-hidden="true"/></summary>
  <div className="order-sheet">
   <div className="order-guidance">
    <strong>{closed?'Outcome':'Next step'}</strong>
    <p>{orderGuidance(o,buyer,reviewer)}</p>
   </div>
   <dl>
    <div><dt>Supplier</dt><dd>{sellerName||'Name unavailable'}</dd></div>
    <div><dt>Buyer</dt><dd>{buyerName||'Name unavailable'}</dd></div>
    <div><dt>Material</dt><dd>{o.material}</dd></div>
    <div><dt>Quantity</dt><dd>{o.quantity.toLocaleString('en-IN')} {o.quantity===1?'tonne':'tonnes'}</dd></div>
    <div><dt>Price per tonne</dt><dd>{price==null?'Unavailable':money(price)}</dd></div>
    <div><dt>Order total</dt><dd className="order-value">{price==null?'Unavailable':money(o.quantity*price)}</dd></div>
    <div><dt>Requested</dt><dd>{orderDate(o.created_at)}</dd></div>
    <div><dt>Quality inspection</dt><dd>{o.status==='rejected'?'Not required':o.inspection==='passed'?'Passed':o.inspection==='failed'?'Failed':'Pending'}</dd></div>
    {o.received_at&&<div><dt>Received</dt><dd>{orderDate(o.received_at)}</dd></div>}
    {o.status==='completed'&&<div><dt>Completed</dt><dd>{o.completed_at?orderDate(o.completed_at):'Date not recorded'}</dd></div>}
    <div className="order-wide"><dt>{address?'Pickup address':'Pickup city'}</dt><dd>{address||city||'Unavailable'}</dd></div>
    <div className="order-wide"><dt>Order ID</dt><dd className="order-id">{o.id}</dd></div>
   </dl>
  </div>
 </details>;
}
type Props={company:string;orders:Exchange[];listings:Listing[];reviewers:OrderReviewer[];userId:string;demo:boolean;role:string;review:boolean;client:SupabaseClient|null;busy:boolean;transition:(e:Exchange,action:string,reason?:string)=>Promise<boolean>;refresh:()=>Promise<void>;notify:(s:string)=>void;go:(s:string)=>void;addDemoReviewer:(r:OrderReviewer)=>void};
export function Orders(p:Props){
 const [query,setQuery]=useState(''),[creating,setCreating]=useState<Exchange|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [username,setUsername]=useState<string|null>(null);
 const [suggestion,setSuggestion]=useState('');
 const [createdLogin,setCreatedLogin]=useState('');
 const [decline,setDecline]=useState<{order:Exchange; action:'rejected'|'fail'}|null>(null);
 const listings=new Map(p.listings.map(l=>[l.id,l]));
 function companyName(id:string){
  if(id===p.userId)return p.company;
  if(!p.demo)return '';
  return Object.values(demoRoles).find(role=>role.id===id)?.name||p.listings.find(l=>l.owner_id===id)?.company||'';
 }
 const matches=p.orders.map(o=>{
  const listing=listings.get(o.listing_id);
  const sellerName=o.seller_company||listing?.company||companyName(o.seller_id);
  const buyerName=o.buyer_company||companyName(o.buyer_id);
  return {o,listing,sellerName,buyerName};
 }).filter(({o,sellerName,buyerName})=>[o.material,o.id,sellerName,buyerName].some(s=>s.toLowerCase().includes(query.trim().toLowerCase())));
 async function createReviewer(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!creating)return;setSaving(true);setError('');
  const form=new FormData(event.currentTarget),name=String(form.get('name')),password=String(form.get('password'));
  try{
   if(p.demo){p.addDemoReviewer({order_id:creating.id,buyer_id:creating.buyer_id,reviewer_id:'demo-reviewer',reviewer_name:name,login_email:'Demo only — no sign-in account created',expires_at:null,deleted_at:null})}
   else if(p.client){
    const username=String(form.get('username')).trim().toLowerCase();
    if(!reviewerEmail(username))throw new Error(usernameHint);
    const {data,error:invokeError}=await p.client.functions.invoke('order-reviewer',{body:{orderId:creating.id,name,username,password}});
    if(invokeError){const context=(invokeError as {context?:Response}).context;const body=await context?.json().catch(()=>null) as {error?:string}|null;throw new Error(body?.error||invokeError.message)}
    if(data?.error)throw new Error(data.error);
    // Use the server response even if an older deployment assigned an order ID.
    if(data?.email)setCreatedLogin(data.email);
    await p.refresh();
   }
   setCreating(null);
   if(p.demo)p.notify('Reviewer assigned. Switch to Reviewer to inspect this order.');
  }catch(e){setError(e instanceof Error?e.message:'Unable to create reviewer.')}finally{setSaving(false)}
 }
 return <><div className="filter-bar"><label className="search-field"><Search size={18}/><input aria-label="Search orders" placeholder="Search material, company or order ID" value={query} onChange={e=>setQuery(e.target.value)}/></label><span className="badge">{p.review?'Buyer-company quality review':p.role==='admin'?'All demo orders · Read only':'Your purchase orders'}</span></div>
 {p.demo&&p.role==='buyer'&&<p className="demo-tip">For the farm bedding demo, request pine sawdust from the marketplace. Switch to Supplier to accept the request, then return as Buyer to assign a reviewer.</p>}
 <div className="transaction-list">{matches.map(({o,listing,sellerName,buyerName})=>{const reviewer=p.reviewers.find(r=>r.order_id===o.id),supplier=(!p.demo||p.role==='supplier')&&o.seller_id===p.userId||(p.demo&&p.role==='supplier'&&o.buyer_id==='demo-user'),buyer=(!p.demo||p.role==='buyer')&&o.buyer_id===p.userId;
 const price=o.unit_price??listing?.price;
 const rejected=o.status==='rejected',failed=o.inspection==='failed',done=o.status==='completed';
 const steps=rejected?['Requested','Declined']:failed?['Requested','Accepted','Inspection failed']:['Requested','Accepted','Inspected',...(done&&!o.received_at?[]:['Received']),'Completed'];
 const progress=done?steps.length:rejected?1:o.received_at?4:o.inspection==='passed'?3:o.status==='accepted'?2:1;
 const canReview=(!p.demo||p.role==='reviewer')&&reviewer&&!reviewer.deleted_at&&(!reviewer.expires_at||new Date(reviewer.expires_at).getTime()>Date.now())&&reviewer.reviewer_id===p.userId;
 return <section className="panel transaction" key={o.id}><div className="transaction-heading"><div><span className="section-kicker">ORDER {o.id.slice(0,8)}</span><h2>{o.material}</h2><p>{o.quantity} {o.quantity===1?'tonne':'tonnes'}{price!=null&&<> · {money(price)} / tonne · Total {money(o.quantity*price)}</>}</p></div><span className={`badge status-${o.status}`}>{failed?'Inspection failed':rejected?'Declined':o.status}</span></div>
 <OrderDetails order={o} listing={listing} reviewer={reviewer} buyer={buyer} sellerName={sellerName} buyerName={buyerName} price={price}/>
 <div className="transaction-progress" aria-label="Order progress">{steps.map((s,i)=>{
 const stopped=(failed||rejected)&&i===steps.length-1;
 const Icon=stopped?X:i<progress?Check:Circle;
 return <span key={s} className={stopped?'stopped':i<progress?'done':''} aria-current={i===progress-1&&!stopped&&!rejected&&!failed?'step':undefined}><Icon size={14}/>{s}</span>
 })}</div>
 {(rejected||failed)&&<p className="order-reason"><strong>{failed?'Inspection failed':'Request declined'}</strong> · {o.rejection_reason||'No reason recorded for this earlier order.'}</p>}
 {listing?.address&&['accepted','completed'].includes(o.status)&&<p className="pickup-address">Pickup at {listing.address}</p>}
 <div className="transaction-actions"><span>{rejected?'Request closed':<>Quality inspection: <strong>{o.inspection}</strong></>}</span>{!p.demo&&o.quality_report_path&&<button className="button outline small" onClick={()=>downloadQualityPdf(p.demo?null:p.client,o.quality_report_path).catch(e=>p.notify(e.message))}><Download size={15}/>Quality PDF</button>}
 {o.status==='pending'&&supplier&&<><button disabled={p.busy} className="button outline small" onClick={()=>{setError('');setDecline({order:o,action:'rejected'})}}>Decline</button><button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'accepted')}>Accept purchase</button></>}
 {o.status==='accepted'&&o.inspection==='pending'&&buyer&&!reviewer&&<button className="button dark small" onClick={()=>{setError('');setUsername(null);setSuggestion('');setCreating(o)}}>Create reviewer account<ArrowUpRight size={15}/></button>}
 {o.status==='accepted'&&o.inspection==='pending'&&canReview&&<><button disabled={p.busy} className="button outline small" onClick={()=>{setError('');setDecline({order:o,action:'fail'})}}>Fail inspection</button><button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'pass')}>Pass inspection</button></>}
 {o.status==='accepted'&&o.inspection==='passed'&&!o.received_at&&(buyer?<button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'received')}>Confirm receipt</button>:<p>Waiting for the buyer to confirm receipt.</p>)}
 {o.status==='accepted'&&o.inspection==='passed'&&o.received_at&&supplier&&<button disabled={p.busy} className="button dark small" onClick={()=>p.transition(o,'completed')}>Complete purchase</button>}
 {o.inspection==='failed'&&<p className="error">Inspection failed. Purchase completion is blocked.</p>}</div>
 {reviewer&&<div className="reviewer-summary"><strong>Buyer-company reviewer: {reviewer.reviewer_name}</strong>
 {!p.demo&&!reviewer.deleted_at&&<ReviewerUsername email={reviewer.login_email}/>}
 <p>{reviewer.deleted_at?'Temporary account deleted. Inspection history is retained.':reviewer.expires_at?`Account expires ${new Date(reviewer.expires_at).toLocaleString()} and is scheduled for deletion.`:'This account will expire 7 days after purchase completion.'}</p></div>}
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
 {creating&&<Modal title="Create your company’s reviewer." onClose={()=>{if(!saving)setCreating(null)}}>
  <p>One reviewer account for {creating.material}. This account can inspect only this order and expires 7 days after completion.</p>
  <form onSubmit={createReviewer}>
   <label>Reviewer name<input name="name" required minLength={2} maxLength={120} autoComplete="off" onChange={e=>setSuggestion(suggestUsername(e.target.value))}/></label>
   {!p.demo&&<>
    <label>Reviewer username<input name="username" value={username??suggestion} onChange={e=>setUsername(e.target.value.toLowerCase())} required minLength={2} maxLength={32} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="username-help"/></label>
    <p className="fine-print" id="username-help">The reviewer signs in with this username and password. {usernameHint}</p>
    <label>Reviewer password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" placeholder="At least 12 characters"/></label>
   </>}
   {error&&<p className="error" role="alert">{error}</p>}
   <button disabled={saving} className="button dark full">{saving?'Creating…':'Create reviewer account'}</button>
  </form>
 </Modal>}
 {createdLogin&&!creating&&<Modal title="Reviewer account created." onClose={()=>setCreatedLogin('')}>
  <p>Share the username below and the password you just set securely with your reviewer. No email is sent.</p>
  <div className="reviewer-summary"><ReviewerUsername email={createdLogin}/></div>
  <button className="button dark full" onClick={()=>setCreatedLogin('')}>Done</button>
 </Modal>}</>;
}
