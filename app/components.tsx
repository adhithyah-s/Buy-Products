'use client';
import {useRef,useEffect,useState,type PointerEvent,type ReactNode} from 'react';
import {ArrowUpRight,ArrowDown,Layers3,Network,ChartNoAxesCombined,SlidersHorizontal,X} from 'lucide-react';
import {availableStock,type Material,type Listing} from '../lib/domain';
export function Echo({children}:{children:string}){return <span className="echo"><span className="echo-back" aria-hidden="true">{[4,3,2,1].map(n=><span key={n} style={{transform:`translate(${-n*.035}em, ${-n*.035}em)`,color:['','#bfbfbf','#c9c9c9','#d1d1d1','#d9d9d9'][n]}}>{children.split(' ').map((word,index)=><span className="hero-word" key={index}>{word}</span>)}</span>)}</span><span className="echo-front">{children.split(' ').map((word,index)=><span className="hero-word" key={index}>{word}</span>)}</span></span>}
const photos:Record<Material,string>={
 Metal:'/images/metal-offcuts.webp',
 Plastic:'/images/plastic.webp',
 Organic:'/images/organic.webp',
 Mineral:'/images/mineral.webp',
 Textile:'/images/textile.webp'
};

export function MaterialArt({category,photo,timber,preview}:{category:Material;photo?:string;timber?:boolean;preview?:boolean}){
 const [failed,setFailed]=useState('');
 const custom=photo&&photo!==failed;
 const source=custom?photo:timber&&failed!=='/images/timber-yard.jpg'?'/images/timber-yard.jpg':photos[category];
 const label=custom?(preview?'Your photo':'Supplier photo'):'Illustrative image';
 return <div className={'material-art '+category.toLowerCase()} data-supplier={!!custom}>
  <img className="resource-photo" key={source} src={source} alt="" loading={preview?'eager':'lazy'} decoding="async"
   width={1536} height={1024} onError={()=>{if(source!==photos[category])setFailed(source)}}/>
  <span className="art-label">{category} / {label}</span>
 </div>;
}
function onBackdrop(event:PointerEvent<HTMLDialogElement>){
 if(event.target!==event.currentTarget)return false;
 const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect();
 return event.clientX<left||event.clientX>=right||event.clientY<top||event.clientY>=bottom;
}

export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const backdropPress=useRef<number|null>(null);
 useEffect(()=>{
  const d=ref.current;
  d?.showModal();
  const previous=document.body.style.overflow;
  document.body.style.overflow='hidden';
  return()=>{document.body.style.overflow=previous;d?.close()};
 },[]);
 // A drag from the map onto the backdrop can produce a click targeting the dialog.
 return <dialog ref={ref} className="modal" aria-label={title} onCancel={onClose}
  onPointerDownCapture={e=>{backdropPress.current=onBackdrop(e)?e.pointerId:null}}
  onPointerUpCapture={e=>{
   if(backdropPress.current!==e.pointerId||!onBackdrop(e))backdropPress.current=null;
  }}
  onPointerCancelCapture={()=>{backdropPress.current=null}}
  onClick={e=>{
   const dismiss=backdropPress.current!==null&&e.target===e.currentTarget;
   backdropPress.current=null;
   if(dismiss)onClose();
  }}>
  <div className="modal-top"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>
  {children}
 </dialog>;
}
export function MaterialCard({listing:l,onClick}:{listing:Listing;onClick:()=>void}){return <button className="listing-card" onClick={onClick}><MaterialArt category={l.category} photo={l.photo_url} timber={l.id==='demo-sawdust'}/><div className="listing-content"><div className="listing-category"><span>{l.category}</span><span className={`badge status-${l.status}`}>{l.status==='exchanged'?'sold':l.status}</span></div><h3>{l.name}</h3><p>{l.company} · {l.city}</p><p className="lot-condition">{l.condition||'Condition unspecified'}</p><div className="listing-bottom"><strong>{availableStock(l)} <small>tonnes</small></strong><span>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(l.price)}<small> / t</small></span><ArrowUpRight size={20}/></div></div></button>}
export function Empty({text,label,action}:{text:string;label:string;action:()=>void}){return <div className="empty"><Layers3 size={35} strokeWidth={1}/><h3>{text}</h3><button className="button outline" onClick={action}>{label}<ArrowUpRight size={16}/></button></div>}
export function Landing({go,signup,settings}:{go:(view:string)=>void;signup:()=>void;settings:()=>void}){return <><main>
<section className="hero"><div className="hero-meta"><span>Industrial symbiosis. Real possibilities.</span><span>A new cycle starts here <span className="tiny-circle">↗</span></span></div><div className="hero-copy"><h1 className="offshoot-headline" aria-label="Transforming residuals into resources"><span>Transforming</span>{' '}<Echo>residuals into</Echo>{' '}<span>resources</span></h1></div><div className="hero-bottom"><div className="hero-index"><span className="orbit-symbol">✳</span><span>Less waste.<br/>More possibility.</span></div><div className="hero-description"><p>One industry’s leftover.<br/>Another industry’s next big thing.</p><button className="button dark" onClick={()=>go('overview')}>Find your next opportunity <ArrowUpRight size={19}/></button></div><a className="scroll-hint" href="#platform"><span>Discover the circular advantage</span><ArrowDown size={22}/></a></div><div className="hero-rule"><span>RECOVER. RECONNECT. REIMAGINE.</span><span>BUILT FOR A WORLD THAT KEEPS GOING.</span></div></section>
<section className="philosophy section" id="platform"><div className="section-kicker"><span className="small-cross">+</span>A different way forward</div><div className="philosophy-grid"><h2>Nothing wasted.<br/>Everything <em>possible.</em></h2><div><p className="large-copy">Resources don’t reach a dead end.<br/>They find a new direction.</p><p>Buy-Products connects businesses that have surplus materials with those who can put them to work. Turning industrial waste into shared value, one purchase at a time.</p><button className="under-link" onClick={()=>go('materials')}>Meet your material’s next chapter <ArrowUpRight size={18}/></button></div></div><div className="showcase"><div className="showcase-main"><div className="loop-art"><i/><i/><i/></div><div className="showcase-caption"><span>THE CIRCULAR ADVANTAGE</span><h3>What goes around.<br/>Grows around.</h3></div><span className="showcase-plus">+</span></div><div className="showcase-pill"><div className="pillar-art">{Array.from({length:10},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}/>)}</div><div className="pill-caption">A second life.<br/>A better first choice.<ArrowUpRight size={28}/></div></div></div></section>
<section className="section process" id="process"><div className="section-heading"><div><div className="section-kicker">From surplus to possibility</div><h2>Close the loop.<br/>Open new doors.</h2></div><p>A practical path to a circular business.<br/>Built around the way your industry works.</p></div><div className="process-grid">{[{n:'01',title:'Put waste on the map.',text:'List your material, quantity and location. See what it could become.',icon:Layers3,view:'materials'},{n:'02',title:'Find the right connection.',text:'Discover compatible materials and businesses with a shared opportunity.',icon:Network,view:'matches'},{n:'03',title:'Make your impact count.',text:'Plan the journey. Track every purchase. Understand the value you create.',icon:ChartNoAxesCombined,view:'impact'}].map(p=><button className="process-card" key={p.n} onClick={()=>go(p.view)}><div className="process-top"><span>{p.n}</span><p.icon size={30} strokeWidth={1}/></div><h3>{p.title}</h3><p>{p.text}</p><ArrowUpRight size={24}/></button>)}</div></section>
<section className="platform-section section"><div className="section-heading"><h2>Big-picture thinking.<br/>On-the-ground tools.</h2><button className="button outline" onClick={()=>go('overview')}>Explore the workspace <ArrowUpRight size={18}/></button></div><div className="platform-grid"><button className="platform-card material-feature" onClick={()=>go('materials')}><div className="mini-material"><MaterialArt category="Metal"/></div><div className="feature-copy"><span>Material marketplace</span><h3>Someone needs<br/>what you don’t.</h3><ArrowUpRight size={25}/></div></button><button className="platform-card network-feature" onClick={()=>go('grid')}><div className="network-art"><i/><i/><i/><i/><i/><i/><span aria-label="Buy-Products">BP</span></div><div className="feature-copy"><span>Urban resource grid</span><h3>Local connections.<br/>Collective potential.</h3><ArrowUpRight size={25}/></div></button></div></section>
<section className="impact-manifesto section" id="impact-section"><span className="section-kicker">Progress has a new measure</span><h2>A lighter footprint.<br/>A stronger <em>future.</em></h2><p>Less in landfill. More in circulation.<br/>See the environmental and economic value of every material that finds its way back.</p><button className="button dark" onClick={()=>go('impact')}>Explore impact analytics <ArrowUpRight size={18}/></button><div className="impact-labels"><span>Waste diverted</span><span>Emissions estimated</span><span>Value recovered</span></div></section>
<section className="closing section"><p>The next chapter of industry starts with you.</p><button onClick={signup}>LET’S BEGIN.<ArrowUpRight/></button><span>Join the circular economy. Build something that lasts.</span></section></main>
<footer><div className="footer-brand">Buy-Products<span>↗</span><p>Waste into new.<br/>Possibility into progress.</p></div><div><h4>Explore</h4><button onClick={()=>go('materials')}>Material marketplace</button><button onClick={()=>go('matches')}>Smart matching</button><button onClick={()=>go('logistics')}>Logistics lab</button></div><div><h4>Make an impact</h4><button onClick={()=>go('impact')}>Impact analytics</button><button onClick={()=>go('grid')}>Resource grid</button><button onClick={signup}>Join the network</button></div><div><h4>A world of possibility</h4><p>Built for industrial businesses.<br/>Designed for a circular world.</p><button onClick={settings}>Customize your experience <SlidersHorizontal size={14}/></button></div><div className="footer-bottom"><span>© {new Date().getFullYear()} Buy-Products. Waste into new.</span><span>Every ending is a beginning. ↗</span></div></footer></>}
