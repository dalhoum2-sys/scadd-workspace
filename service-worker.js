/* SCADD Workspace: shows the 08:00 morning message and opens its page. It stores no pages and no data.
   The old scheduler installed its own worker at this same path at system.scadd.jo. On those devices this file replaces it:
   it deletes the old saved pages, ends the old notifications and reloads any page the old worker was controlling.
   Keep this file at the site root. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const old = (await caches.keys()).filter((k) => k.startsWith('autism-center-'));
    if (!old.length) return;
    await Promise.all(old.map((k) => caches.delete(k)));
    const sub = await self.registration.pushManager.getSubscription().catch(() => null);
    if (sub) await sub.unsubscribe().catch(() => {});
    const pages = await self.clients.matchAll({ type: 'window' });
    await Promise.all(pages.map((p) => p.navigate(p.url).catch(() => {})));
  })());
});

self.addEventListener('push', (event) => {
  let n = {};
  try { n = event.data.json().notification || {}; } catch (_) { /* shown with the plain title below */ }
  event.waitUntil(self.registration.showNotification(n.title || 'SCADD', {
    body: n.body || '', lang: n.lang || 'ar', dir: n.dir || 'rtl', tag: 'morning', icon: 'icon-192.png', data: { url: '#/morning' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL('./#/morning', self.registration.scope).href;
  event.waitUntil((async () => {
    const page = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => !c.url.includes('actas=1'));
    if (page) { await page.focus().catch(() => {}); if (await page.navigate(url).catch(() => null)) return; }
    await self.clients.openWindow(url);
  })());
});
