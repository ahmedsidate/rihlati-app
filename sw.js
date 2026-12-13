/* رحلتي — Service Worker: يخزّن الصفحة وملفاتها ليعمل التطبيق دون إنترنت.
   طلبات Supabase لا تُخزَّن هنا (تتولاها طبقة المزامنة داخل التطبيق). */
const VERSION = 'rehlati-v27';
const SHELL = ['./', './index.html', './shim.js', './guide.html', './logo.png', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('.supabase.co')) return;
  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin && url.pathname.includes('/agency/')) return; // تطبيق العملاء له Service Worker خاص به
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !fonts) return;

  // الصفحة: من الذاكرة فوراً مع تحديثها في الخلفية (تظهر النسخة الجديدة عند الفتح التالي)
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const isShell = req.mode === 'navigate' && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'));
    const key = isShell ? './index.html' : req;
    const hit = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const fetched = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(key, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(fetched); return hit; }
    const res = await fetched;
    if (res) return res;
    if (isShell) { const idx = await cache.match('./index.html'); if (idx) return idx; }
    return new Response('', { status: 504, statusText: 'offline' });
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'وكالة رحلتي', {
    body: d.body || '', tag: d.tag || 'rh', renotify: true, icon: './icon-192.png', badge: './icon-192.png', dir: 'rtl', lang: 'ar'
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./');
  }));
});
