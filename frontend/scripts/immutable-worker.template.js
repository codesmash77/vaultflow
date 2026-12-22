// One immutable static generation per cache. Ledger and HTTP/API data are never cached.
const FAMILY='vaultflow-shell-';
const COHORT_STALE_GUARDS=true;
const BUILD='BUILD_ID';
const CACHE=FAMILY+BUILD;
const SHELL=__SHELL_ASSETS__;
const INTEGRITY=__SHELL_INTEGRITY__;
const allowed=new Set(SHELL);
const COHORT_BASE=__COHORT_BASE__, PRIOR=COHORT_BASE.build?FAMILY+COHORT_BASE.build:null, priorAllowed=new Set(COHORT_BASE.shell);
const COHORT_STATE='/__vf-cohort-v1__/state',cohortClient=id=>'/__vf-cohort-v1__/client/'+encodeURIComponent(id);let preparing=false;
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=160;
const validBuild=id=>typeof id==='string'&&/^[a-f0-9]{12}$/.test(id);
async function digest(bytes){const out=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));return 'sha256-'+btoa(String.fromCharCode(...out));}
async function fingerprint(response){if(!response||!response.ok)return null;const bytes=await response.clone().arrayBuffer();if(bytes.byteLength>32*1024*1024)return null;return digest(bytes);}
// Netlify currently inserts a single, exact hosting-attribution comment in
// delivered HTML. This is the only allowed transformation: remove that literal
// shape once, then require the original build SHA. All other bytes and all
// non-HTML SRI checks remain exact. No generalized comment stripping.
const HOST_ATTRIBUTION=/^<!-- This site is hosted on Netlify\. Anyone can build and deploy a site\n     like this one for free: https:\/\/netlify\.new\/\?utm_campaign=loops&utm_source=ai-legible&utm_medium=owned&utm_content=comment&utm_id=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\n     Netlify hosting facts for this site: static\/SSR served via Netlify Edge\. -->\n/m;
async function verified(path){
 const html=path.endsWith('.html');
 const response=await fetch(new Request(path,{cache:'reload',credentials:'omit',redirect:'error',...(html?{}:{integrity:INTEGRITY[path]})}));
 if(await fingerprint(response)===INTEGRITY[path])return response;
 if(html&&response.ok){
  const bytes=await response.clone().arrayBuffer();if(bytes.byteLength>1024*1024)throw Error('Static HTML exceeds integrity budget');
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),normalized=text.replace(HOST_ATTRIBUTION,'');
  if(normalized!==text){const verifiedBytes=new TextEncoder().encode(normalized);
   if(await digest(verifiedBytes)===INTEGRITY[path]){const headers=new Headers(response.headers);for(const key of ['content-length','content-encoding','etag','last-modified'])headers.delete(key);return new Response(verifiedBytes,{status:response.status,statusText:response.statusText,headers});}
  }
 }
 throw Error('Static asset integrity mismatch: '+path);
}
async function readCohort(){
 const cache=await caches.open(CACHE),response=await cache.match(COHORT_STATE);if(!response)return null;
 const v=await response.json();
 if(v?.phase!=='prepared'||v.previous!==PRIOR||v.build!==BUILD||!/^([a-f0-9]{32})$/.test(v.token||''))throw Error('Invalid transition marker');
 return v;
}
async function forceCapability(current){
 if(!PRIOR||COHORT_BASE.staleGuards!==true||!validBuild(current))return {ok:false,reason:'The installed version does not yet support verified force updates. Close and reopen every app window once; your ledger is preserved.'};
 if(current!==COHORT_BASE.build||current===BUILD)return {ok:false,reason:'This update is not based on the exact installed build. Close and reopen safely.'};
 const keys=(await caches.keys()).filter(k=>k.startsWith(FAMILY));
 if(!keys.includes(PRIOR)||!keys.includes(CACHE)||keys.some(k=>k!==PRIOR&&k!==CACHE))return {ok:false,reason:'An older app session is unresolved or its verified package is missing. Close every VaultFlow window and reopen.'};
 const old=await caches.open(PRIOR);
 if(await old.match(COHORT_STATE))return {ok:false,reason:'A previous forced update still retains an older session. Finish with a normal close and reopen.'};
 if(await readCohort())return {ok:false,reason:'A transition has already been prepared.'};
 return {ok:true,build:BUILD,previous:COHORT_BASE.build};
}
async function prepareForce(e){
 const port=e.ports[0],source=e.source,input=e.data;
 if(preparing){port.postMessage({ok:false,reason:'An update is already being verified.'});return;}
 preparing=true;
 try{
  if(input.targetBuild!==BUILD||!/^([a-f0-9]{32})$/.test(input.token||'')||source?.type!=='window')throw Error('Invalid update request.');
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(!windows.some(c=>c.id===source.id&&new URL(c.url).origin===self.location.origin))throw Error('The consenting window is no longer open.');
  const capability=await forceCapability(input.currentBuild);if(!capability.ok)throw Error(capability.reason);
  const prior=await caches.open(PRIOR),current=await caches.open(CACHE);
  for(const p of COHORT_BASE.shell)if(await fingerprint(await prior.match(p))!==COHORT_BASE.integrity[p])throw Error('The previous verified package is incomplete or changed. Use normal installation.');
  for(const p of SHELL)if(await fingerprint(await current.match(p))!==INTEGRITY[p]){await current.delete(p);throw Error('The new verified package is incomplete or changed. Reconnect and use normal installation to repair the exact asset.');}
  const marker={phase:'prepared',previous:PRIOR,build:BUILD,token:input.token};
  await current.put(COHORT_STATE,new Response(JSON.stringify(marker),{headers:{'Content-Type':'application/json'}}));
  if((await readCohort()).token!==input.token)throw Error('Cannot verify transition marker.');
  await self.skipWaiting();port.postMessage({ok:true,build:BUILD,token:input.token});
 }catch(e){port.postMessage({ok:false,reason:String(e?.message||'Could not prepare forced update.').slice(0,220)});}
 finally{preparing=false;}
}
self.addEventListener('message',e=>{
 const port=e.ports?.[0];if(!port)return;
 if(e.data?.type==='VF_BUILD_VERSION_V1'){port.postMessage({build:BUILD});return;}
 if(e.data?.type==='VF_ACTIVE_COHORT_V1')e.waitUntil((async()=>{
  try{
   const own=c=>c.type==='window'&&new URL(c.url).origin===self.location.origin;
   const all=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(own);
   const controlled=(await self.clients.matchAll({type:'window',includeUncontrolled:false})).filter(own);
   port.postMessage({build:BUILD,all:all.length,controlled:controlled.length,own:controlled.some(c=>c.id===e.source?.id)});
  }catch{port.postMessage({build:BUILD,all:null,controlled:null,own:false});}
 })());

 if(e.data?.type==='VF_FORCE_CAPABILITY_V1')e.waitUntil((async()=>{try{port.postMessage(await forceCapability(e.data.currentBuild));}catch{port.postMessage({ok:false,reason:'Cannot verify the old package.'});}})());
 if(e.data?.type==='VF_FORCE_UPDATE_V1')e.waitUntil(prepareForce(e));
 if(e.data?.type==='APP_COUNT_WINDOWS_FOR_UPDATE_V1')e.waitUntil((async()=>{try{const windows=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>new URL(c.url).origin===self.location.origin);port.postMessage({count:windows.some(c=>c.id===e.source?.id)?windows.length:null});}catch{port.postMessage({count:null});}})());
});
const unavailable=(status=503)=>new Response('This verified app package is not available. Close all VaultFlow windows and reopen online; saved ledger data has not been cleared.',{status,headers:{'Content-Type':'text/plain; charset=utf-8'}});
async function markNew(cache,id){if(!validId(id))throw Error('No durable resulting client ID');const k=cohortClient(id);await cache.put(k,new Response('new'));if(await(await cache.match(k)).text()!=='new')throw Error('Client identity could not be written');}
async function isNew(cache,id){if(!validId(id))return false;const r=await cache.match(cohortClient(id));return !!r&&await r.text()==='new';}
async function shellResponse(e,path,navigation){
 const current=await caches.open(CACHE);let transition;try{transition=await readCohort();}catch{return unavailable();}
 if(!transition){
  if(!allowed.has(path))return unavailable(404);
  const found=await current.match(path);if(found)return found;
  try{const repaired=await verified(path);await current.put(path,repaired.clone());return repaired;}catch{return unavailable();}
 }
 let newClient=false;
 try{
  if(navigation&&validId(e.resultingClientId)){if(!allowed.has(path))return unavailable(404);await markNew(current,e.resultingClientId);newClient=true;}
  else{newClient=await isNew(current,e.clientId);if(newClient&&['worker','sharedworker'].includes(e.request.destination)&&validId(e.resultingClientId))await markNew(current,e.resultingClientId);}
 }catch{return unavailable();}
 const known=newClient?allowed:priorAllowed;if(!known.has(path))return unavailable(404);
 const selected=newClient?current:await caches.open(PRIOR);
 return await selected.match(path)||unavailable();
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{for(const p of SHELL)await c.put(p,await verified(p));}
 catch(err){await caches.delete(CACHE);throw err;}
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 // Force preserves all prior verified bytes. Natural activation only removes
 // this app's immutable shell generations, never IndexedDB or ledger storage.
 try{if(await readCohort())return;}catch{return;}
 const keys=await caches.keys(),previous=keys.filter(k=>k.startsWith(FAMILY)&&k!==CACHE);
 for(const key of previous)await caches.delete(key);
 // Do not claim even initially: an uncontrolled legacy document might
 // still be using older bundle URLs after a browser cache eviction. The
 // next normal navigation will be controlled by this verified generation.
})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||/^\/api(?:\/|$)/.test(u.pathname))return;
 const navigation=r.mode==='navigate'&&['/','/index.html','/privacy.html','/terms.html'].includes(u.pathname);
 const path=navigation&&u.pathname==='/'?'/index.html':u.pathname;
 if(allowed.has(path)||priorAllowed.has(path))e.respondWith(shellResponse(e,path,navigation));
 else if(['script','worker','sharedworker','style','font'].includes(r.destination))e.respondWith((async()=>{try{return await readCohort()?unavailable(404):fetch(r)}catch{return unavailable();}})());
});
