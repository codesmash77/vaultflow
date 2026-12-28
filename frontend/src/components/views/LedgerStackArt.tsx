import { useEffect,useRef } from 'react';
export function LedgerStackArt(){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{const node=ref.current;if(!node)return;let visible=true;const sync=()=>{node.dataset.still=String(document.hidden||!visible)};const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()},{threshold:.05}):null;observer?.observe(node);document.addEventListener('visibilitychange',sync);sync();return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',sync)}},[]);
 return <div className="vf-precision-art" ref={ref} aria-hidden="true"><svg viewBox="0 0 270 180" fill="none" focusable="false">
 <defs>
 <linearGradient id="ledger-page" x1="34" y1="18" x2="240" y2="148" gradientUnits="userSpaceOnUse"><stop stopColor="#f2e9d3"/><stop offset=".45" stopColor="#b9cbcb"/><stop offset="1" stopColor="#667f91"/></linearGradient>
 <linearGradient id="ledger-leaf" x1="100" y1="20" x2="230" y2="134" gradientUnits="userSpaceOnUse"><stop stopColor="#e9e4d4"/><stop offset=".57" stopColor="#8da6ad"/><stop offset="1" stopColor="#405969"/></linearGradient>
 <linearGradient id="ledger-metal" x1="45" y1="23" x2="220" y2="166" gradientUnits="userSpaceOnUse"><stop stopColor="#fae7b4"/><stop offset=".45" stopColor="#ad8c4b"/><stop offset="1" stopColor="#5c8191"/></linearGradient>
 <linearGradient id="ledger-board" x1="20" y1="65" x2="238" y2="157" gradientUnits="userSpaceOnUse"><stop stopColor="#4d6878"/><stop offset=".5" stopColor="#162e3e"/><stop offset="1" stopColor="#0a2131"/></linearGradient>
 <filter id="ledger-depth" width="150%" height="150%" x="-25%" y="-25%"><feDropShadow dx="4" dy="9" stdDeviation="4" floodColor="#071321" floodOpacity=".5"/></filter>
 </defs>
 <g stroke="#92a7b0" strokeWidth=".8" opacity=".45"><ellipse cx="135" cy="101" rx="123" ry="67" strokeDasharray="2 4" transform="rotate(-8 135 101)"/><path d="M13 99h12m-6-6v12m225-46h12m-6-6v12M29 153h12m-6-6v12"/><path d="M15 139 104 171M232 19l24 9" strokeDasharray="3 3"/></g>
 <g className="vf-precision-stack" filter="url(#ledger-depth)">
 <path d="M17 71 114 29 139 42 222 18 258 99 153 158 110 148 27 151Z" fill="url(#ledger-board)" stroke="url(#ledger-metal)" strokeWidth="1.4"/>
 <path d="M25 79 114 40 140 54 218 29 248 96 151 151 110 141 32 144Z" fill="#9aaeb5" stroke="#dfd6b9" strokeWidth=".9"/>
 <path d="M25 70Q76 30 113 33Q129 34 139 46Q177 18 222 18L246 98Q194 119 150 145Q133 132 111 133Q70 117 32 138Z" fill="url(#ledger-page)" stroke="#e5e4d3" strokeWidth="1"/>
 <path d="M139 46Q176 18 222 18L246 98Q195 119 150 145Q148 91 139 46Z" fill="url(#ledger-leaf)" stroke="#b4c6c4" strokeWidth="1"/>
 <path d="M139 46Q144 86 150 145" stroke="url(#ledger-metal)" strokeWidth="2.5" strokeLinecap="round"/>
 <g stroke="#304e60" strokeWidth=".85" opacity=".65"><path d="M43 72q42-24 69-22m-67 33q42-24 70-22M48 95q43-23 70-23M51 107q44-22 69-23M54 118q42-22 68-23"/>
 <path d="M156 49q25-15 57-19m-55 30q25-16 57-19m-55 30q25-16 59-21m-57 32q25-16 59-21m-57 32q25-16 60-21m-58 34q25-16 61-22"/>
 <path d="m83 53 10 48m19-64 15 83m54-78 14 61m17-73 16 57" strokeDasharray="2 3"/></g>
 <path d="M47 71q39-24 65-22m47 11q25-16 57-19" stroke="#f9e0a5" strokeWidth="1.8" strokeLinecap="round"/>
 <path d="m41 129 67-1 40 18 93-44" stroke="#f4d69c" strokeWidth="1.4" strokeOpacity=".9"/>
 </g>
 <g className="vf-precision-seal"><path d="M197 116 219 102 245 110 251 136 228 153 203 145Z" fill="url(#ledger-board)" stroke="url(#ledger-metal)" strokeWidth="1.8"/><path d="M204 119 220 109 239 115 244 134 227 145 209 139Z" stroke="#e5c98e" strokeWidth="1"/><path d="m215 128 8 5 11-13" stroke="#ffdfaa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></g>
 </svg></div>
}
