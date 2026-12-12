// Keeps the app's screens on the phone so it opens without signal.
// Records always come from the server; they are never cached here.
const CACHE = 'til-shell-v78';
const SHELL = ['/', '/index.html', '/calc.js', '/app.js', '/app.css', '/logo.jpg', '/logo-round.jpg', '/logo-soft.png', '/manifest.webmanifest', '/apple-touch-icon.png',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'til-open').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api')) return;
  const isShell = url.origin === location.origin && ['/', '/index.html', '/calc.js', '/app.js', '/app.css'].includes(url.pathname);
  if (isShell) {
    // Newest version when online, saved copy when offline.
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
  } else {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      if (res.ok && (url.origin === location.origin || url.hostname === 'cdnjs.cloudflare.com' || url.hostname.endsWith('gstatic.com') || url.hostname.endsWith('googleapis.com'))) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    })));
  }
});

// Phone notifications sent by the daily alerts.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'TIL Ops', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'TIL Ops', { body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/', msg: d.msg || '', open: d.open || '' }, tag: d.tag || d.kind || 'til', renotify: true }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {}, url = d.url || '/', msg = d.msg || '', open = d.open || '';
  e.waitUntil((async () => {
    // remembered so the app can go straight there even if it has to start from scratch
    try { const c = await caches.open('til-open'); await c.put('/__open', new Response(JSON.stringify({ url, msg, open, at: Date.now() }))); } catch (err) {}
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      try { c.postMessage({ type: 'open', url, msg, open }); } catch (err) {}
      if ('focus' in c) { try { await c.focus(); } catch (err) {} return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
