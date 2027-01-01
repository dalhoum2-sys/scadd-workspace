/* SCADD Workspace has no service worker of its own.
   The old scheduler installed one on staff devices at system.scadd.jo, at this same path.
   Once the Workspace is served from that address, browsers fetch this file as the update:
   it deletes the old saved pages, removes itself (and the old notifications), and reloads
   any page the old worker was still controlling. Keep this file at the site root. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('autism-center-')).map((k) => caches.delete(k)));
    await self.clients.claim();
    const pages = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    await Promise.all(pages.map((p) => p.navigate(p.url).catch(() => {})));
  })());
});
