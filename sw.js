// BAKE LOG Service Worker(tools/build-sw.mjs が public/sw.js を生成する。直接編集しない)
const VERSION = '90d43a0f594f';
const FILES = ["./","./assets/fonts/noto-sans-jp.woff2","./assets/fonts/ysabeau.woff2","./assets/sample/bagel.webp","./assets/sample/campagne.webp","./assets/sample/cheese.webp","./assets/sample/dough.webp","./assets/sample/epi.webp","./assets/sample/epi2.webp","./assets/sample/potato.webp","./assets/sample/section.webp","./assets/sample/section2.webp","./assets/sample/shokupan.webp","./css/base.css","./css/screens.css","./css/tokens.css","./icons/apple-touch-icon.png","./icons/badge-96.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./index.html","./js/core/calc.js","./js/core/plan.js","./js/core/session.js","./js/core/stats.js","./js/core/timer.js","./js/core/versions.js","./js/data/alarms.js","./js/data/backup.js","./js/data/db.js","./js/data/photos.js","./js/data/research.js","./js/data/seed-research.js","./js/data/seed.js","./js/data/sync.js","./js/main.js","./js/screens/baking.js","./js/screens/calc.js","./js/screens/freezer.js","./js/screens/gallery.js","./js/screens/home.js","./js/screens/lab.js","./js/screens/more.js","./js/screens/recipe-edit.js","./js/screens/recipes.js","./js/screens/records.js","./js/screens/schedule.js","./js/screens/stock.js","./js/ui/app.js","./js/ui/device.js","./js/ui/html.js","./js/ui/icons.js","./js/ui/parts.js","./manifest.webmanifest"];
const CACHE = `bakelog-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('bakelog-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

// アプリの部品はキャッシュから返す(オフラインでも起動する)。同期 API は必ずネットワークへ。
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('./index.html', { cacheName: CACHE }).then((r) => r ?? fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true }).then((r) => r ?? fetch(e.request)));
});

// 通知を押したら、その製パンの画面を開く
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const to = e.notification.data?.url || '#/bake';
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = list[0];
    if (c) { await c.focus(); c.postMessage({ go: to }); return; }
    await self.clients.openWindow(`./${to}`);
  })());
});
