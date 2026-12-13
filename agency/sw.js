/* رحلتي (تطبيق العملاء) — يخزّن ملفات الواجهة ليفتح التطبيق بسرعة. بيانات Supabase لا تُخزَّن. */
const VERSION = 'rihlaty-agency-v1';
const SHELL = ['./', './index.html', './app.js', './supabase.min.js', './manifest.webmanifest', '../logo.png', '../icon-192.png', '../icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('rihlaty-agency-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !fonts) return;
  // الشبكة أولاً (لتصل التحديثات فوراً)، والذاكرة عند انقطاع الإنترنت
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (_) {
      const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' }) || (req.mode === 'navigate' && await cache.match('./index.html'));
      return hit || new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
