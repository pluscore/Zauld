// Zauld service worker: keeps the game loadable without internet.
// - The page itself: network first (so updates arrive), saved copy when offline.
// - three.js, Firebase code, fonts and the chat-filter lists: saved copy first, refreshed in the background.
// - Live data (Firestore, Realtime Database, sign-in) is never cached.
const CACHE = 'zauld-v3.1';
const PAGE = './index.html';
const PRECACHE = ['./', PAGE];
const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
const LIVE = /firestore\.googleapis\.com|firebaseio\.com|firebasedatabase\.app|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations|cloudfunctions\.net|google-analytics/;
const STATIC = /cdnjs\.cloudflare\.com|www\.gstatic\.com\/firebasejs|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com/;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(PRECACHE).catch(() => { });
    await Promise.all(LIBS.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && c.put(u, r)).catch(() => { })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('zauld-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (LIVE.test(url.host)) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(PAGE, copy)); }
        return res;
      } catch (err) {
        return (await caches.match(PAGE)) || (await caches.match('./')) ||
          new Response('<h1>You are offline</h1><p>Connect to the internet and reload Zauld.</p>', { headers: { 'Content-Type': 'text/html' } });
      }
    })());
    return;
  }

  if (url.origin === location.origin || STATIC.test(url.host + url.pathname)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })());
  }
});

// Notifications: tapping one opens (or focuses) Zauld and tells the game what was tapped.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  const action = new URL(url).searchParams.get('notif');
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if (c.url.startsWith(self.registration.scope)) { await c.focus(); c.postMessage({ notif: action }); return; }
    await self.clients.openWindow(url);
  })());
});
// Pushes sent from Firebase Cloud Messaging (or any web push) show as normal notifications.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { notification: { title: 'Zauld', body: e.data ? e.data.text() : '' } }; }
  const n = d.notification || d.data || d;
  e.waitUntil(self.registration.showNotification(n.title || 'Zauld', { body: n.body || '', icon: './icon-192.png', badge: './icon-192.png', tag: n.tag, data: { url: n.click_action || (d.fcmOptions && d.fcmOptions.link) || n.url || './' } }));
});
