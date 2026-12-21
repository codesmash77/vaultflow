// Remove only the obsolete HTTP response cache; IndexedDB and all ledger data are untouched.
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete('vaultflow-api-cache'));
});
