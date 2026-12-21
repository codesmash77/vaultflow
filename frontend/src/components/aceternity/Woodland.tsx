import type { CSSProperties } from 'react';
import { WoodlandSigils } from './WoodlandSigils';
const lights = [[7,28,2,17],[13,65,3,19],[22,43,2,15],[34,83,2,21],[42,30,2,24],[54,61,3,19],[63,80,2,17],[69,40,2,21],[77,68,3,23],[85,31,2,19],[91,56,3,16],[95,75,2,24]];
export function WoodlandBackdrop() {
  return <div className="vf-landscape" aria-hidden="true">
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="vf-sky" x2="0" y2="1"><stop stopColor="var(--vf-sky-top,#142321)"/><stop offset=".62" stopColor="var(--vf-sky-mid,#344842)"/><stop offset="1" stopColor="var(--vf-sky-edge,#74674c)"/></linearGradient>
        <radialGradient id="vf-dawn"><stop stopColor="var(--vf-dawn-core,#f2d392)" stopOpacity=".35"/><stop offset="1" stopColor="var(--vf-dawn-edge,#cfac6d)" stopOpacity="0"/></radialGradient>
        <linearGradient id="vf-ridge" x2="0" y2="1"><stop stopColor="var(--vf-ridge-top,#52675a)"/><stop offset="1" stopColor="var(--vf-ridge-end,#2c4439)"/></linearGradient>
        <linearGradient id="vf-meadow" x2="0" y2="1"><stop stopColor="var(--vf-meadow-top,#344f3d)"/><stop offset="1" stopColor="var(--vf-meadow-end,#0d201c)"/></linearGradient>
      </defs>
      <path fill="url(#vf-sky)" d="M0 0h1440v900H0z"/>
      <ellipse className="vf-sun-haze" cx="1120" cy="214" rx="350" ry="263" fill="url(#vf-dawn)"/>
      <circle cx="1120" cy="217" r="54" fill="var(--vf-sun,#f2d49c)" opacity=".31"/>
      <g className="vf-cloud" fill="var(--vf-cloud-tint,#e6d9b2)" opacity=".19">
        <path d="M-120 272Q80 245 251 250Q369 229 452 246Q506 255 620 250Q500 273 360 269Q144 294-120 290Z"/>
        <path d="M847 359Q1038 324 1167 333Q1253 313 1354 329L1580 341V362Q1352 351 1224 365Q1083 373 847 373Z"/>
      </g>
      <path fill="var(--vf-distant,#627467)" opacity=".54" d="M0 514Q148 479 306 343Q373 287 441 329Q535 364 650 490Q771 526 937 389Q1003 337 1056 365Q1155 422 1210 441Q1335 331 1440 392V900H0Z"/>
      <path fill="url(#vf-ridge)" d="M0 544Q144 457 279 445Q370 457 539 542Q681 607 824 553Q986 438 1111 482Q1242 578 1440 521V900H0Z"/>
      <path stroke="var(--vf-ridge-line,#a3a084)" strokeOpacity=".19" strokeWidth="2" fill="none" d="M0 545Q180 448 279 445Q370 457 539 542M824 553Q986 438 1111 482"/>
      <path fill="var(--vf-far-meadow,#30493d)" d="M0 628Q193 522 346 594Q534 695 692 663Q880 631 1027 550Q1152 497 1286 570L1440 643V900H0Z"/>
      <path fill="url(#vf-meadow)" d="M0 630Q107 621 255 690Q421 764 650 735Q869 707 1034 719Q1255 720 1440 627V900H0Z"/>
      <path fill="var(--vf-near-meadow,#102822)" d="M0 701Q132 651 246 758Q434 853 730 900H0ZM1440 682Q1279 695 1164 798Q1011 871 911 900H1440Z"/>
      <g fill="var(--vf-pines,#19362b)" opacity=".78"><path d="M63 758l50-155 51 155-42-21v54h-16v-55zM142 764l33-109 35 109-28-13v42h-12v-42z"/><path d="M1226 769l46-148 49 148-40-16v51h-16v-50zM1302 745l65-192 66 192-54-20v66h-19v-65z"/></g>
    </svg>
    <WoodlandSigils />
    {lights.map(([x,y,size,duration],i) => <i key={x} className="vf-mote" style={{ left: x+'%', top: y+'%', width:size, height:size, '--vf-duration':duration+'s', '--vf-delay':'-'+(i*2.6)+'s' } as CSSProperties}/>)}
  </div>;
}
const foreground = [[3,19,7.8,1.6],[43,10.3,10.9,2.7],[91,28,9.3,3.8],[2,52,12.4,4.3],[94,56,11,1.8],[75,13,13,5.7]];

export function WoodlandGlimmers() {
  return <div className="vf-drift-layer" aria-hidden="true">
    {foreground.map(([x,y,duration,offset]) => (
      <i key={x} className="vf-near-mote" style={{
        left:x+'%', top:y+'%', '--vf-duration':duration+'s', '--vf-delay':'-'+offset+'s'
      } as CSSProperties} />
    ))}
  </div>;
}

export function WoodlandMark() {
  return <svg className="vf-mark" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="3" y="3" width="58" height="58" rx="19" fill="#1a3029" stroke="#536e5a"/>
    <path d="M13 26c8-2 14 0 19 5c5-5 11-7 19-5v19c-8-2-14 0-19 5c-5-5-11-7-19-5Z" fill="#293f33" stroke="#d3e4c6" strokeWidth="2.4" strokeLinejoin="round"/>
    <path d="M32 32v17M18 33c3 0 6 .6 9 2.4m-9 3c3 0 6 .6 9 2.4m10-5.4c3-1.8 6-2.4 9-2.4m-9 7.8c3-1.8 6-2.4 9-2.4" stroke="#91b19a" strokeWidth="1.5" strokeLinecap="round"/>
    <ellipse className="vf-mark-glow" cx="32" cy="17" rx="13" ry="10" fill="#ffcb61" />
    <g className="vf-mark-flame"><path d="M32 11c2.1 4.1 5.7 6.3 5.7 10a5.7 5.7 0 1 1-11.4 0c0-3.7 3.6-5.9 5.7-10Z" fill="#f1c778"/><path d="M32 18c.7 1.8 2.6 3.1 2.6 4.5a2.6 2.6 0 1 1-5.2 0c0-1.4 1.9-2.7 2.6-4.5Z" fill="#fff1c6"/></g>
    <circle className="vf-mark-spark" cx="44" cy="16" r="1.6" fill="#efdca5"/>
  </svg>;
}
