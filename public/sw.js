// 오프라인: 마지막으로 본 페이지·목록·찜 화면을 캐시에서 연다.
// 캐시가 끝없이 커지지 않게 페이지는 최근 MAX_PAGES 개만 남긴다.
const VERSION = 'v2';
const STATIC = `jm-static-${VERSION}`;
const PAGES = `jm-pages-${VERSION}`;
const MAX_PAGES = 80;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('.ics') || url.pathname.endsWith('sw.js')) return; // 캘린더는 늘 최신으로

  // 해시가 붙은 정적 파일은 내용이 안 바뀌므로 캐시 우선
  if (url.pathname.includes('/_astro/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => put(STATIC, req, res))));
    return;
  }
  // 페이지·데이터는 네트워크 우선, 실패하면 캐시 (search.json 은 커서 캐시하지 않는다)
  if (url.pathname.endsWith('/search.json')) return;
  e.respondWith(
    fetch(req)
      .then((res) => put(PAGES, req, res, true))
      .catch(() =>
        caches
          .match(req, { ignoreSearch: true })
          .then((hit) => hit || (req.mode === 'navigate' ? caches.match(new URL('./saved/', self.registration.scope).href) : undefined))
          .then((hit) => hit || new Response('오프라인이에요.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })),
      ),
  );
});

function put(name, req, res, trim) {
  if (res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(name).then(async (c) => {
      await c.put(req, copy);
      if (trim) {
        const keys = await c.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await c.delete(k);
      }
    });
  }
  return res;
}
