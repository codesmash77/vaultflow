import React,{useEffect,useRef,useState} from 'react';
import './UpdateCenter.css';
import {recentVerifiedReload} from '@/lib/reload-attempt';
const EVENT='APP_COUNT_WINDOWS_FOR_UPDATE_V1';
const VERSION='VF_BUILD_VERSION_V1',ACTIVE='VF_ACTIVE_COHORT_V1',CAPABILITY='VF_FORCE_CAPABILITY_V1',FORCE='VF_FORCE_UPDATE_V1';
const release=typeof __PERSONAL_RELEASE__==='string'?__PERSONAL_RELEASE__:'development';
const marker='app.update-request.v1',autoMarker='vaultflow-auto-update-v2';
const initialText='Updates are checked automatically. Saved ledger data stays local; active forms are never interrupted.';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
async function settle(worker){
 if(!worker)return;
 for(let i=0;i<150&&worker.state==='installing';i++)await sleep(100);
}
async function checkWorker(reg){
 if(reg.waiting&&navigator.serviceWorker.controller)return reg.waiting;
 if(navigator.onLine===false)throw Error('You’re offline. Connect to check for a new version.');
 await reg.update();
 await settle(reg.installing);
 if(reg.waiting&&navigator.serviceWorker.controller)return reg.waiting;
 if(reg.installing)throw Error('The update is still downloading. Check again shortly.');
 if(!navigator.serviceWorker.controller)throw Error('Offline app setup is finishing. Reload once while online, then check again.');
 return null;
}
function workerAsk(worker,input,timeout=5000){
 if(!worker)return Promise.resolve(null);
 return new Promise(resolve=>{
  const ch=new MessageChannel();let done=false;
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);ch.port1.close();resolve(value??null);};
  const timer=setTimeout(()=>finish(null),timeout);
  ch.port1.onmessage=e=>finish(e.data);
  try{worker.postMessage(input,[ch.port2]);}catch{finish(null);}
 });
}
async function workerBuild(w){const id=(await workerAsk(w,{type:VERSION}))?.build;return typeof id==='string'&&/^[a-f0-9]{12}$/.test(id)?id:null;}
async function forceProof(reg){
 const current=await workerBuild(navigator.serviceWorker.controller),active=await workerBuild(reg.active);
 if(!current||current!==active||current!==release)return {ok:false,reason:'This window does not have the exact active build. Use a normal safe update.'};
 const ownership=await workerAsk(reg.active,{type:ACTIVE});
 if(ownership?.build!==current||ownership.own!==true||!Number.isInteger(ownership.all)||ownership.all!==ownership.controlled)return {ok:false,reason:'An open window is not controlled by this verified app version. Close all VaultFlow windows once before forcing future updates.'};

 const waiting=reg.waiting;if(!waiting)return {ok:false,reason:'No waiting update.'};
 const target=await workerBuild(waiting),proof=await workerAsk(waiting,{type:CAPABILITY,currentBuild:current});
 return proof?.ok&&target&&proof.build===target&&proof.previous===current&&reg.waiting===waiting?{ok:true,current,target,waiting}:{ok:false,reason:proof?.reason||'This waiting update cannot prove both app packages. Close all windows and reopen.'};
}
function countWindows(worker){
 return new Promise(resolve=>{
  const channel=new MessageChannel();
  const done=value=>{clearTimeout(timer);channel.port1.close();resolve(Number.isInteger(value)&&value>0?value:null);};
  const timer=setTimeout(()=>done(null),1000);
  channel.port1.onmessage=e=>done(e.data?.count);
  try{worker.postMessage({type:EVENT},[channel.port2]);}catch{done(null);}
 });
}
function requestedRelease(){try{return localStorage.getItem(marker);}catch{return null;}}
function noteRequest(){try{localStorage.setItem(marker,release);}catch{/* Update still installs naturally. */}}
function clearRequest(){try{localStorage.removeItem(marker);}catch{/* No saved app data changed. */}}
export function UpdateCenter({beforeReload,beforeAutoReload=beforeReload,getReloadContext,availableHint=false,triggerClass=''}) {
 const dialog=useRef(null),trigger=useRef(null),busyRef=useRef(false),autoGuard=useRef(beforeAutoReload),lastAutoCheck=useRef(0),autoWake=useRef(()=>{}),reloadContext=useRef(getReloadContext);autoGuard.current=beforeAutoReload;reloadContext.current=getReloadContext;
 const [waiting,setWaiting]=useState(false),[phase,setPhase]=useState('idle'),[message,setMessage]=useState(initialText),[forceReady,setForceReady]=useState(false),[autoDeferred,setAutoDeferred]=useState(false);const forceRef=useRef(null);
 const staged=useRef(false),priorController=useRef(null);
 const status=(next,text)=>{setPhase(next);setMessage(text);};
 useEffect(()=>{
  if(!('serviceWorker' in navigator))return;
  let stopped=false,registration,observed;
  const update=()=>{
   if(stopped||!registration)return;
   const hasWaiting=Boolean(registration.waiting&&navigator.serviceWorker.controller);setWaiting(hasWaiting);if(!hasWaiting){setForceReady(false);forceRef.current=null;}
   if(staged.current&&priorController.current&&navigator.serviceWorker.controller&&navigator.serviceWorker.controller!==priorController.current){
    status('reload','A newer worker became active. Reload to use its version. Saved data remains untouched.');
   }else if(!staged.current&&requestedRelease()&&requestedRelease()!==release&&registration.active?.state==='activated'&&navigator.serviceWorker.controller){
    void workerBuild(navigator.serviceWorker.controller).then(id=>{if(id===release&&!stopped){clearRequest();status('updated','Update installed. You’re using the new build. Your saved data stays in this browser.');}});
   }
  };
  const observe=()=>{observed?.removeEventListener('statechange',update);observed=registration?.installing;observed?.addEventListener('statechange',update);update();};
  navigator.serviceWorker.getRegistration().then(reg=>{if(stopped||!reg)return;registration=reg;reg.addEventListener('updatefound',observe);observe();}).catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',update);
  return()=>{stopped=true;registration?.removeEventListener('updatefound',observe);observed?.removeEventListener('statechange',update);navigator.serviceWorker.removeEventListener('controllerchange',update);};
 },[]);
 useEffect(()=>{if(availableHint&&!staged.current){setWaiting(true);autoWake.current();}},[availableHint]);
 // Quiet automatic updates are explicitly enabled for this personal app.
 // Installing a verified package never reloads a dirty or unfocused window;
 // every automatic navigation gets a per-window loop guard and scroll marker.
 useEffect(()=>{
  if(!('serviceWorker' in navigator))return;
  let stopped=false,timer=0;
  const visible=()=>!stopped&&document.visibilityState==='visible'&&navigator.onLine!==false&&!dialog.current?.open&&!staged.current;
  const defer=text=>{if(!stopped){setAutoDeferred(true);setWaiting(true);status('waiting',text);}};
  const safe=async()=>{
   if(!visible())throw Error('Finish current work before the verified update reloads this window.');
   await autoGuard.current?.();
   if(!visible())throw Error('Finish current work before the verified update reloads this window.');
  };
  const navigate=async(target,nonce)=>{
   await safe();
   const reg=await navigator.serviceWorker.getRegistration(),active=await workerBuild(reg?.active),controller=await workerBuild(navigator.serviceWorker.controller);
   if(active!==target||(controller!==target&&!(controller===null&&target===release)))throw Error('The exact new package is not active in this tab yet.');
   await safe();
   try{
    const previous=JSON.parse(sessionStorage.getItem(autoMarker)||'null');
    if(recentVerifiedReload(previous,target,release))throw Error('A verified reload was attempted recently. This window will retry automatically when safe. Saved ledger remains untouched.');
    sessionStorage.setItem(autoMarker,JSON.stringify({target,from:release,attemptedAt:Date.now(),scroll:Math.max(0,window.scrollY),context:reloadContext.current?.()}));
   }catch(error){throw Error(error?.message||'Could not record a safe one-time reload.');}
   const next=new URL(location.href);next.searchParams.set('vf-refresh',nonce);location.replace(next.href);
  };
  const run=async(urgent=false)=>{
   if(!visible()||busyRef.current)return;
   if(!urgent&&Date.now()-lastAutoCheck.current<18000)return;
   lastAutoCheck.current=Date.now();busyRef.current=true;
   let candidate=false;
   try{
    let reg=await navigator.serviceWorker.getRegistration();if(!reg)return;
    const active=await workerBuild(reg.active),controller=await workerBuild(navigator.serviceWorker.controller);
    if(active&&active===controller&&active!==release){candidate=true;await navigate(active,token());return;}
    if(active===release&&!navigator.serviceWorker.controller){candidate=true;await navigate(release,token());return;}
    if(!active||active!==controller||active!==release)return;
    let worker=reg.waiting;
    if(!worker){await reg.update();await settle(reg.installing);worker=reg.waiting;}
    if(!worker){if(!stopped)setAutoDeferred(false);return;}
    candidate=true;await safe();
    const proof=await forceProof(reg);if(!proof.ok)throw Error(proof.reason||'This waiting release cannot verify all retained windows.');
    // Recheck immediately before reservation. User may start a finance form
    // during download; activation itself retains its entire old cohort.
    await safe();const confirmed=await forceProof(reg);
    if(!confirmed.ok||confirmed.waiting!==proof.waiting||confirmed.current!==proof.current||confirmed.target!==proof.target)throw Error('The waiting verified package changed. It will be checked again.');
    await safe();if(stopped)return;
    const nonce=token(),result=await workerAsk(confirmed.waiting,{type:FORCE,currentBuild:confirmed.current,targetBuild:confirmed.target,token:nonce},60000);
    if(result?.ok===false)throw Error(result.reason);
    const end=Date.now()+60000;while(!stopped&&Date.now()<end){
     const nowActive=await workerBuild(reg.active),nowController=await workerBuild(navigator.serviceWorker.controller);
     if(nowActive===confirmed.target&&nowController===confirmed.target){await navigate(confirmed.target,nonce);return;}
     await sleep(500);
    }
    if(!stopped)throw Error('A newer verified package is waiting; the active tab has not changed yet.');
   }catch(error){if(candidate&&!stopped)defer(error?.message||'Verified update is deferred until this window is safe.');}
   finally{busyRef.current=false;}
  };
  const schedule=(urgent=false)=>{clearTimeout(timer);timer=setTimeout(()=>void run(urgent),600);};
  const routine=()=>schedule(false),urgent=()=>schedule(true);autoWake.current=urgent;
  const periodic=setInterval(()=>void run(),45000);
  window.addEventListener('focus',routine);window.addEventListener('online',urgent);
  document.addEventListener('visibilitychange',routine);document.addEventListener('focusout',routine);
  navigator.serviceWorker.addEventListener('controllerchange',urgent);
  timer=setTimeout(()=>void run(true),1800);
  return()=>{stopped=true;autoWake.current=()=>{};clearInterval(periodic);clearTimeout(timer);window.removeEventListener('focus',routine);window.removeEventListener('online',urgent);document.removeEventListener('visibilitychange',routine);document.removeEventListener('focusout',routine);navigator.serviceWorker.removeEventListener('controllerchange',urgent);};
 },[]);

 const open=async()=>{
  if(dialog.current?.open)return;dialog.current?.showModal();
  if(staged.current||phase==='updated')return;
  setForceReady(false);forceRef.current=null;
  if('serviceWorker' in navigator){
   try{const reg=await navigator.serviceWorker.getRegistration();const available=Boolean(reg?.waiting&&navigator.serviceWorker.controller);setWaiting(available);if(available)status('waiting','A newer version has downloaded. Finish or save active work, then choose Install update.');}
   catch{status('idle','Could not read the offline app registration. Try Check for updates.');}
  }else status('idle','This browser does not support offline app updates. Reload while online to fetch the website.');
 };
 const check=async()=>{
  if(busyRef.current)return;busyRef.current=true;setForceReady(false);forceRef.current=null;status('checking','Checking for a new version…');
  try{
   const reg=await navigator.serviceWorker?.getRegistration();if(!reg)throw Error('Offline app registration is not ready. Reload once online.');
   const worker=await checkWorker(reg);setWaiting(Boolean(worker));
   if(worker){const proof=await forceProof(reg);if(proof.ok){forceRef.current=proof;setForceReady(true);}status('waiting',proof.ok?'A verified newer package is waiting. Install normally, or force-update only this tab after your saved ledger is checked.':'A new package is waiting. '+proof.reason);}else{const active=await workerBuild(reg.active),controller=await workerBuild(navigator.serviceWorker.controller);if(active&&active===controller&&active!==release)status('newer-active','A newer verified app package is active. Reload only this tab after your work is saved.');else status('checked','No waiting update found. You can reload the current app if needed.');}
  }catch(error){status('idle',error?.message||'Could not check for an update. Try again online.');}
  finally{busyRef.current=false;}
 };
 const install=async()=>{
  if(busyRef.current||staged.current)return;busyRef.current=true;status('checking','Verifying saved work and checking open app windows…');
  try{
   await beforeReload?.();
   const reg=await navigator.serviceWorker?.getRegistration();
   if(!reg?.waiting||!navigator.serviceWorker.controller)throw Error('No waiting update is available. Check for updates first.');
   priorController.current=navigator.serviceWorker.controller;
   const count=await countWindows(reg.waiting);noteRequest();staged.current=true;
   status('staged',(count&&count>1?'There are '+count+' app windows open. ':'')+'The update is downloaded and ready to install. Close every app tab and installed window, including this one, then reopen. The new version activates only after the old windows close.');
  }catch(error){status('waiting',error?.message||'Could not prepare the update. Finish current work and try again.');}
  finally{busyRef.current=false;}
 };
 const force=async()=>{
  if(busyRef.current||!forceRef.current||!forceReady||staged.current)return;
  busyRef.current=true;setForceReady(false);status('checking','Checking your saved ledger and both app packages…');
  try{
   await beforeReload?.();
   const reg=await navigator.serviceWorker.getRegistration(),proof=reg?await forceProof(reg):null;
   if(!proof?.ok)throw Error(proof?.reason||'The waiting update could not be verified.');
   if(!window.confirm('Force update only this VaultFlow tab? Saved ledger records stay intact. Other open windows keep their verified app package and may need to reload before saving again.')){forceRef.current=proof;setForceReady(true);status('waiting','Force update cancelled; your ledger and open windows are unchanged.');return;}
   // A native modal keeps this tab inert outside the dialog during the
   // transition. Recheck the local ledger after confirmation, not just before.
   await beforeReload?.();
   const confirmed=await forceProof(reg);
   if(!confirmed.ok||confirmed.waiting!==proof.waiting||confirmed.current!==proof.current||confirmed.target!==proof.target)throw Error(confirmed.reason||'The verified waiting package changed. Check again.');
   const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   noteRequest();
   const result=await workerAsk(proof.waiting,{type:FORCE,currentBuild:proof.current,targetBuild:proof.target,token},60000);
   if(result?.ok===false)throw Error(result.reason);
   status('checking','Verifying the new active package. Other windows are not reloaded.');
   const end=Date.now()+60000;
   while(Date.now()<end){
    const active=await workerBuild(reg.active),controller=await workerBuild(navigator.serviceWorker.controller);
    if(active===proof.target&&controller===proof.target){
     const next=new URL(location.href);next.searchParams.set('vf-refresh',token);location.replace(next.href);return;
    }
    await sleep(500);
   }
   throw Error('Could not confirm the new active package. Use normal close and reopen; your saved ledger is unchanged.');
  }catch(error){clearRequest();forceRef.current=null;setForceReady(false);status('waiting',error?.message||'Force could not be verified. Check again or install normally.');}
  finally{busyRef.current=false;}
 };
 const reload=async()=>{
  if(busyRef.current)return;busyRef.current=true;
  try{if(!staged.current)await beforeReload?.();location.reload();}
  catch(error){status(waiting?'waiting':'idle',error?.message||'Save current work before reloading.');busyRef.current=false;}
 };
 const cancelStage=()=>{staged.current=false;clearRequest();status('waiting','Installation is not forced. The downloaded update remains waiting until all app windows close.');};
 const locked=phase==='checking'||phase==='staged'||phase==='reload';
 const close=()=>{if(!locked)dialog.current?.close();};
 return <>
  <button type="button" className={triggerClass} ref={trigger} onClick={open} aria-haspopup="dialog">{waiting&&autoDeferred?'Updates available':'Updates'}</button>
  <dialog className="safe-update-dialog" ref={dialog} aria-label="App updates" onCancel={e=>{if(locked)e.preventDefault();}} onClose={()=>trigger.current?.focus({preventScroll:true})}>
   <header><h2>App updates</h2>{!locked&&<button type="button" onClick={close}>Close</button>}</header>
   <p className="safe-update-version">Build {release}</p>
   <p className="safe-update-status" role="status" aria-live="polite">{message}</p>
   <div className="safe-update-actions">
    {!staged.current&&<button type="button" onClick={check} disabled={locked}>Check for updates</button>}
    {!staged.current&&waiting&&<button type="button" onClick={install} disabled={locked}>Install update</button>}
    {!staged.current&&waiting&&forceReady&&<button type="button" onClick={force} disabled={locked}>Force update this tab</button>}
    {phase==='staged'&&<button type="button" onClick={cancelStage}>Cancel installation guidance</button>}
    {(phase==='reload'||(!staged.current&&!waiting&&!locked))&&<button type="button" onClick={reload}>{phase==='newer-active'?'Reload latest version':phase==='reload'||phase==='updated'?'Reload':'Reload current app'}</button>}
   </div>
   <p className="safe-update-note">Updates install automatically when this window has no unsaved ledger work and every retained app package can be verified. Older or dirty windows keep their verified version until safe. Saved browser data is never erased; a stale ledger tab still cannot overwrite a newer save.</p>
  </dialog>
 </>;
}
