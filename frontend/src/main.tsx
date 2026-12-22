import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

let updateWaiting = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const getUpdateWaiting = () => updateWaiting;
const showUpdateWaiting = () => {
  updateWaiting = true;
  listeners.forEach((listener) => listener());
};

// Never request skipWaiting here: old pages keep their static asset cohort
// until every tab and installed window is closed.
registerSW({
  immediate: false,
  onNeedRefresh: showUpdateWaiting,
  onRegisteredSW: (_url, registration) => {
    if (registration?.waiting && navigator.serviceWorker.controller) showUpdateWaiting();
  },
});

function VaultFlowRoot() {
  const waiting = React.useSyncExternalStore(subscribe, getUpdateWaiting);
  return <App updateWaiting={waiting} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <VaultFlowRoot />
  </React.StrictMode>
);
