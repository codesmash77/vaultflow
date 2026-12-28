// One immutable static generation per cache. Ledger and HTTP/API data are never cached.
const FAMILY='vaultflow-shell-';
const COHORT_STALE_GUARDS=true;
const BUILD='BUILD_ID';
const SCHEMA=1,BRIDGE_ID=__VF_BRIDGE_ID__,BRIDGE_SCOPE='/vf-handoff/v1/';
const CACHE=FAMILY+BUILD;
const SHELL=__SHELL_ASSETS__;
const INTEGRITY=__SHELL_INTEGRITY__;
const allowed=new Set(SHELL);
const COHORT_BASE=__COHORT_BASE__, PRIOR=COHORT_BASE.build?FAMILY+COHORT_BASE.build:null;
const MAX_COHORTS=12, lineage=COHORT_BASE.build?[COHORT_BASE,...(COHORT_BASE.ancestors||[])]:[], known=new Map(lineage.map((m,i)=>[FAMILY+m.build,{...m,parent:lineage[i+1]?FAMILY+lineage[i+1].build:null}])), priorAllowed=new Set(lineage.flatMap(m=>m.shell));
const COHORT_STATE='/__vf-cohort-v1__/state',cohortClient=id=>'/__vf-cohort-v1__/client/'+encodeURIComponent(id);let preparing=false,markQueue=Promise.resolve();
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
// Read each old marker afresh, including legacy V1 markers written just
// before activation. A previously classified client belongs to its exact
// verified cache, while all unknown/racing client IDs resolve to the oldest
// retained verified shell. Never guess a build or delete during force.
async function readCohortOf(name){
 if(!await caches.has(name))throw Error('A verified app package is missing.');
 const cache=await caches.open(name),response=await cache.match(COHORT_STATE);if(!response)return null;
 const raw=await response.text();if(raw.length>2048)throw Error('Invalid transition marker');const v=JSON.parse(raw),parent=name===CACHE?PRIOR:known.get(name)?.parent;
 if(v?.phase!=='prepared'||v.previous!==parent||v.build!==name.slice(FAMILY.length)||!/^([a-f0-9]{32})$/.test(v.token||'')||!known.has(v.previous))throw Error('Invalid transition marker');
 return v;
}
const readCohort=()=>readCohortOf(CACHE);
async function legacyChain(first,deep=false){
 const result=[],seen=new Set();let name=first;
 while(name){
  if(seen.has(name)||seen.size>=MAX_COHORTS||!known.has(name)||!await caches.has(name))throw Error('An older verified package is incomplete or its retention capacity was reached. Finish current work; no saved ledger is changed.');
  seen.add(name);const manifest=known.get(name),cache=await caches.open(name),marker=await readCohortOf(name);
  const index=await cache.match('/index.html');if(!index||await fingerprint(index)!==manifest.integrity['/index.html'])throw Error('The previous verified package is incomplete or changed.');
  if(deep)for(const p of manifest.shell)if(await fingerprint(await cache.match(p))!==manifest.integrity[p])throw Error('A retained verified package is incomplete or changed.');
  result.push(name);name=marker?.previous??null;
 }
 for(const name of known.keys())if(await caches.has(name)&&!seen.has(name))throw Error('A retained verified cache has no corresponding active transition marker. Reopen safely after saving.');
 return result;
}
async function resolveLegacy(name,id,seen=new Set()){
 if(!name||seen.has(name)||seen.size>=MAX_COHORTS||!known.has(name)||!await caches.has(name))throw Error('Unverified older window');
 seen.add(name);const cache=await caches.open(name),marker=await readCohortOf(name);
 if(!marker){const parent=known.get(name)?.parent;if(parent&&await caches.has(parent))throw Error('Missing retained transition marker');return name;}
 if(await isNew(cache,id))return name;
 return resolveLegacy(marker.previous,id,seen);
}
async function activeBuild(){
 const active=self.registration?.active;if(!active)return null;
 return new Promise(resolve=>{const ch=new MessageChannel();let finished=false;const end=v=>{if(finished)return;finished=true;clearTimeout(timer);ch.port1.close();resolve(validBuild(v)?v:null);};const timer=setTimeout(()=>end(null),3500);ch.port1.onmessage=e=>end(e.data?.build);try{active.postMessage({type:'VF_BUILD_VERSION_V1'},[ch.port2]);}catch{end(null);}});
}
async function forceCapability(current,source){
 if(!PRIOR||COHORT_BASE.staleGuards!==true||!validBuild(current))return {ok:false,reason:'The installed version does not yet support verified force updates. Saved work remains protected.'};
 if(current!==COHORT_BASE.build||current===BUILD||await activeBuild()!==current)return {ok:false,reason:'This update is not based on the exact active build. Finish current work and reopen safely.'};
 const keys=(await caches.keys()).filter(k=>k.startsWith(FAMILY));
 if(!keys.includes(PRIOR)||!keys.includes(CACHE)||keys.length>MAX_COHORTS+1)return {ok:false,reason:'Verified older app windows still retain their packages. A later clean reopening can finish the update; saved data remains untouched.'};
 try{await legacyChain(PRIOR);if(source&&await resolveLegacy(PRIOR,source.id)!==PRIOR)return {ok:false,reason:'This window belongs to a previous verified build. Finish your work before reloading it.'};}
 catch(error){return {ok:false,reason:String(error.message).slice(0,220)};}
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
  const capability=await forceCapability(input.currentBuild,source);if(!capability.ok)throw Error(capability.reason);
  const current=await caches.open(CACHE);
  await legacyChain(PRIOR,true);
  for(const p of SHELL)if(await fingerprint(await current.match(p))!==INTEGRITY[p]){await current.delete(p);throw Error('The new verified package is incomplete or changed. Reconnect and use normal installation to repair the exact asset.');}
  const last=await self.clients.matchAll({type:'window',includeUncontrolled:true});if(!last.some(c=>c.id===source.id)||await activeBuild()!==input.currentBuild||await resolveLegacy(PRIOR,source.id)!==PRIOR)throw Error('The verified initiating window or build changed. Try again safely.');
  const marker={phase:'prepared',previous:PRIOR,build:BUILD,token:input.token};
  await current.put(COHORT_STATE,new Response(JSON.stringify(marker),{headers:{'Content-Type':'application/json'}}));
  if((await readCohort()).token!==input.token)throw Error('Cannot verify transition marker.');
  await self.skipWaiting();port.postMessage({ok:true,build:BUILD,token:input.token});
 }catch(e){port.postMessage({ok:false,reason:String(e?.message||'Could not prepare forced update.').slice(0,220)});}
 finally{preparing=false;}
}
async function naturalWindows(src,controlledRequired=true){
 const root=c=>c.type==='window'&&new URL(c.url).origin===self.location.origin&&!new URL(c.url).pathname.startsWith(BRIDGE_SCOPE);
 const all=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(root),controlled=(await self.clients.matchAll({type:'window',includeUncontrolled:false})).filter(root);
 return src?.type==='window'&&src.visibilityState==='visible'&&all.length===1&&all[0].id===src.id&&all[0].visibilityState==='visible'&&(!controlledRequired||controlled.length===1&&controlled[0].id===src.id);
}
async function verifiedCurrent(){try{const c=await caches.open(CACHE);for(const p of SHELL)if(await fingerprint(await c.match(p))!==INTEGRITY[p])return false;return true}catch{return false}}
self.addEventListener('message',e=>{
 const port=e.ports?.[0];if(!port)return;
 if(e.data?.type==='VF_BUILD_VERSION_V1'){port.postMessage({build:BUILD,schema:SCHEMA,previous:COHORT_BASE.build});return;}
 if(e.data?.type==='VF_ACTIVE_COHORT_V1')e.waitUntil((async()=>{
  try{
   const own=c=>c.type==='window'&&new URL(c.url).origin===self.location.origin;
   const all=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(own);
   const controlled=(await self.clients.matchAll({type:'window',includeUncontrolled:false})).filter(own);
   port.postMessage({build:BUILD,all:all.length,controlled:controlled.length,own:controlled.some(c=>c.id===e.source?.id)});
  }catch{port.postMessage({build:BUILD,all:null,controlled:null,own:false});}
 })());

 if(e.data?.type==='VF_FORCE_CAPABILITY_V1')e.waitUntil((async()=>{try{port.postMessage(await forceCapability(e.data.currentBuild,e.source));}catch{port.postMessage({ok:false,reason:'Cannot verify the old package.'});}})());
 // Automatic callers never force. Legacy V1 cannot establish explicit consent;
 // require close/reopen once, while preserving the manual V2 exact-cohort path.
 if(e.data?.type==='VF_FORCE_UPDATE_V1'){port.postMessage({ok:false,reason:'Close all VaultFlow windows and reopen to install this safe updater once.'});return;}
 if(e.data?.type==='VF_FORCE_UPDATE_EXPLICIT_V2')e.waitUntil(prepareForce(e));
 if(e.data?.type==='VF_NATURAL_CLIENTS_V2')e.waitUntil((async()=>{try{port.postMessage({build:BUILD,own:await naturalWindows(e.source)})}catch{port.postMessage({own:false})}})());
 if(e.data?.type==='VF_NATURAL_PREFLIGHT_V2')e.waitUntil((async()=>{try{const d=e.data,cap=await forceCapability(d.current,e.source),ok=d.target===BUILD&&d.current===COHORT_BASE.build&&d.schema===SCHEMA&&await naturalWindows(e.source,false)&&cap.ok&&await verifiedCurrent()&&await naturalWindows(e.source,false);port.postMessage({ok,build:BUILD,schema:SCHEMA,bridge:BRIDGE_ID,scope:BRIDGE_SCOPE})}catch{port.postMessage({ok:false})}})());
 if(e.data?.type==='VF_NATURAL_ACTIVE_V2')e.waitUntil((async()=>{try{port.postMessage({ok:e.data.target===BUILD&&!await readCohort()&&self.registration.active?.state==='activated'&&await verifiedCurrent(),build:BUILD,schema:SCHEMA})}catch{port.postMessage({ok:false})}})());
 if(e.data?.type==='APP_COUNT_WINDOWS_FOR_UPDATE_V1')e.waitUntil((async()=>{try{const windows=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>new URL(c.url).origin===self.location.origin);port.postMessage({count:windows.some(c=>c.id===e.source?.id)?windows.length:null});}catch{port.postMessage({count:null});}})());
});
const unavailable=(status=503)=>new Response('This verified app package is not available. Finish any work and reopen online; saved ledger data has not been cleared.',{status,headers:{'Content-Type':'text/plain; charset=utf-8'}});
const recoveryFallback=()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VaultFlow recovery</title><main><h1>VaultFlow temporarily unavailable</h1><p>Your saved ledger has not been cleared. Keep any editing tab open, then reconnect and reopen the ledger.</p><a href="/">Open ledger</a></main></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
async function recoveryDocument(e,name,status=200){
 const path='/recovery-doc/'+name+'.txt',r=await shellResponse(e,path,true);
 if(!r?.ok||await fingerprint(r)!==INTEGRITY[path])return recoveryFallback();
 const h=new Headers(r.headers);h.set('Content-Type','text/html; charset=utf-8');h.set('Cache-Control','no-store');
 for(const k of ['Content-Encoding','Content-Length','ETag','Content-Disposition'])h.delete(k);
 return new Response(await r.arrayBuffer(),{status,headers:h});
}
const missingDocument=e=>recoveryDocument(e,'404',404);

async function markNew(cache,id){
 if(!validId(id))throw Error('No durable resulting client ID');const k=cohortClient(id);
 const task=markQueue.then(async()=>{if(await isNew(cache,id))return;const count=(await cache.keys()).filter(r=>new URL(r.url).pathname.startsWith('/__vf-cohort-v1__/client/')).length;if(count>=1024)throw Error('Too many retained window identities');await cache.put(k,new Response('new'));if(await(await cache.match(k)).text()!=='new')throw Error('Client identity could not be written');});
 markQueue=task.catch(()=>{});return task;
}
async function isNew(cache,id){if(!validId(id))return false;const r=await cache.match(cohortClient(id));return !!r&&await r.text()==='new';}
async function shellResponse(e,path,navigation){
 const current=await caches.open(CACHE);let transition;try{transition=await readCohort();}catch{return unavailable();}
 if(!transition){
  for(const older of known.keys())if(await caches.has(older))return unavailable();
  if(!allowed.has(path))return unavailable(404);
  const found=await current.match(path);if(found)return found;
  try{const repaired=await verified(path);await current.put(path,repaired.clone());return repaired;}catch{return unavailable();}
 }
 let selectedName=CACHE;
 try{
  if(navigation&&validId(e.resultingClientId)){if(!allowed.has(path))return unavailable(404);await markNew(current,e.resultingClientId);}
  else{if(!await isNew(current,e.clientId))selectedName=await resolveLegacy(transition.previous,e.clientId);if(['worker','sharedworker'].includes(e.request.destination)&&validId(e.resultingClientId)){const selected=selectedName===CACHE?current:await caches.open(selectedName);if(selectedName===CACHE||await readCohortOf(selectedName))await markNew(selected,e.resultingClientId);}}
 }catch{return unavailable();}
 const paths=selectedName===CACHE?allowed:new Set(known.get(selectedName)?.shell??[]);if(!paths.has(path))return unavailable(404);
 const selected=selectedName===CACHE?current:await caches.open(selectedName);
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
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||/^\/(?:api|\.netlify)(?:\/|$)/.test(u.pathname)||u.pathname.startsWith(BRIDGE_SCOPE)||u.pathname==='/release.json'||u.pathname==='/sw.js')return;
 const document=r.mode==='navigate';
 // Only the exact recovery and legal routes are aliases; unknown addresses
 // must still produce a real 404. Direct error-page visits are informational.
 const recovery=document&&u.pathname.match(/^\/(403|404|500|502|503|504|maintenance|offline)(?:\.html)?\/?$/);
 if(recovery){e.respondWith(recoveryDocument(e,recovery[1]));return;}
 const legal=document&&u.pathname.match(/^\/(privacy|terms)\/?$/);
 const path=document&&u.pathname==='/'?'/index.html':legal?'/'+legal[1]+'.html':u.pathname;
 const navigation=document&&['/index.html','/privacy.html','/terms.html'].includes(path);
 if(document&&!navigation&&!allowed.has(path)&&!priorAllowed.has(path)){e.respondWith(missingDocument(e));return}
 if(allowed.has(path)||priorAllowed.has(path))e.respondWith(shellResponse(e,path,navigation).then(response=>document&&response.status===503?recoveryFallback():response));
 else if(['script','worker','sharedworker','style','font'].includes(r.destination))e.respondWith((async()=>{try{return await readCohort()?unavailable(404):fetch(r)}catch{return unavailable();}})());
});
