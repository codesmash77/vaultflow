import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

let updateWaiting = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const getUpdateWaiting = () => updateWaiting;
const publishWaiting = (next: boolean) => {
  if(updateWaiting===next)return;
  updateWaiting=next;
  listeners.forEach(listener=>listener());
};

// Direct registration is intentional. The Workbox-window prompt helper adds
// an automatic controlling-event reload after a waiting event; that would
// also reload older tabs after a compatible forced transition. Only the
// explicit Update Center may reload the consenting tab.
async function registerLedgerWorker(){
  if(!isSecureContext||!('serviceWorker' in navigator))return;
  try{
    const reg=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
    let installing:ServiceWorker|null=null;
    const notice=()=>publishWaiting(Boolean(reg.waiting&&navigator.serviceWorker.controller));
    const observe=()=>{installing?.removeEventListener('statechange',notice);installing=reg.installing;installing?.addEventListener('statechange',notice);notice();};
    reg.addEventListener('updatefound',observe);
    navigator.serviceWorker.addEventListener('controllerchange',notice);
    observe();
  }catch{ /* Site remains usable online; Update Center explains registration status. */ }
}
if(document.readyState==='complete')void registerLedgerWorker();
else window.addEventListener('load',()=>void registerLedgerWorker(),{once:true});

// A unique navigation token ensures a fresh controlled document during force;
// once the document loads, return the address bar to the clean public URL.
try{
  const clean=new URL(location.href),token=clean.searchParams.get('vf-refresh');
  if(token&&/^[a-f0-9]{32}$/.test(token)){clean.searchParams.delete('vf-refresh');history.replaceState(history.state,'',clean.href);}
}catch{/* A URL cleanup cannot affect the ledger or update safety. */}


function VaultFlowRoot() {
  const waiting = React.useSyncExternalStore(subscribe, getUpdateWaiting);
  return <App updateWaiting={waiting} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <VaultFlowRoot />
  </React.StrictMode>
);
