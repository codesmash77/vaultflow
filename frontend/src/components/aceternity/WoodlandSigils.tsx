import { useEffect, useRef, useState } from 'react';
import '@/spell-background.css';

const orbitGlyphs = [
  'M65 43l5 9 5-9m-5 3v-8',
  'M173 43l6 9m0-9l-6 9m3-11v13',
  'M202 100h12m-6-5v10m-3-7l6 4',
  'M192 167l5-8 5 8m-9-1h8',
  'M111 201l9-4 8 4-8 4z',
  'M52 165v10m-4-6l4-4 4 4',
  'M37 111l5 5-5 5-5-5z',
];

function Sigil({variant}:{variant:'gold'|'mint'}) {
  return <div className={`vf-sigil vf-sigil--${variant}`}>
    <svg viewBox="0 0 240 240" fill="none" focusable="false">
      <g className="vf-sigil-outline" stroke="currentColor">
        <circle cx="120" cy="120" r="108" strokeWidth=".65" strokeDasharray="1 4"/>
        <path d="M120 8v9m0 206v9M8 120h9m206 0h9" strokeWidth=".9"/>
      </g>
      <g className="vf-sigil-ring vf-sigil-ring--outer" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round">
        <path d="M47 186A99 99 0 0 1 81 29m73-2a99 99 0 0 1 63 74m-1 42a99 99 0 0 1-130 70"/>
        <path d="M63 53a89 89 0 0 1 125 9m15 21a89 89 0 0 1-28 105m-9 6a89 89 0 0 1-119-24" strokeWidth=".6" opacity=".65"/>
        {orbitGlyphs.map(p=><path key={p} d={p} strokeWidth="1.3"/>)}
      </g>
      <g className="vf-sigil-ring vf-sigil-ring--inner" stroke="currentColor" strokeWidth=".8" strokeLinecap="round">
        <path d="M120 50l53 26 15 51-34 48-65 1-37-49 16-51z" opacity=".58"/>
        <circle cx="120" cy="120" r="62" strokeDasharray="35 12 93 12" opacity=".84"/>
        <path d="M99 61l49 115m31-72L63 146m-1-48l116 45" opacity=".29"/>
        <circle cx="120" cy="58" r="2" fill="currentColor"/><circle cx="59" cy="132" r="1.6" fill="currentColor"/><circle cx="168" cy="158" r="2.4" fill="currentColor"/>
      </g>
      <path className="vf-sigil-core" d="M120 98l5 15 14 7-14 5-5 15-6-15-14-5 14-7z" stroke="currentColor" strokeWidth=".9"/>
    </svg>
  </div>;
}

export function WoodlandSigils() {
  const node=useRef<HTMLDivElement>(null);
  const [rest,setRest]=useState(true);
  useEffect(()=>{
    const root=node.current;
    if(!root)return;
    let visible=true;
    const sync=()=>setRest(!visible||document.hidden);
    const observer=typeof IntersectionObserver==='function' ? new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}) : null;
    observer?.observe(root);
    document.addEventListener('visibilitychange',sync);
    sync();
    return ()=>{observer?.disconnect();document.removeEventListener('visibilitychange',sync);};
  },[]);
  return <div className="vf-sigil-sky" ref={node} data-rest={rest} aria-hidden="true">
    <div className="vf-sigil-wisp"/>
    <Sigil variant="gold"/><Sigil variant="mint"/>
    <svg className="vf-sigil-stars" viewBox="0 0 1000 620" preserveAspectRatio="none" focusable="false" fill="none">
      <path d="m35 137 46 51-36 67 51 54M917 310l43-55-33-53 26-81" stroke="currentColor" strokeWidth=".65" strokeDasharray="2 6" opacity=".6"/>
      {[ [35,137], [81,188], [45,255], [96,309], [917,310], [960,255], [927,202], [953,121] ].map(([x,y],i)=><g key={x} className="vf-sigil-star" style={{animationDelay:`${-1.6*i}s`}}>
        <circle cx={x} cy={y} r="1.3" fill="currentColor"/>
        {i%3===0 && <path d={`M${x-4} ${y}h8m-4 -4v8`} stroke="currentColor" strokeWidth=".55"/>}
      </g>)}
    </svg>
  </div>;
}
