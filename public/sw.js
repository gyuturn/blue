// 앱 설치(PWA/스토어 패키징) 요건을 맞추기 위한 최소 서비스 워커 (#122)
// 페이지·API 응답은 캐시하지 않고 네트워크로 그대로 보내므로 배포 후 옛 화면이 남는 문제가 없다.
// 예외: 오프라인 안내 화면(/offline.html) 한 장만 미리 저장해 두고,
// 페이지 이동 요청이 네트워크 오류로 실패했을 때만 이 화면을 보여 준다 (#194).
// offline.html을 바꾸면 CACHE_NAME 버전을 올릴 것. activate에서 이전 버전 캐시를 지운다.
const CACHE_PREFIX = 'blue-offline-';
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      // 서비스 워커 기동 시간만큼 페이지 이동이 늦어지지 않게 한다
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  // 페이지 이동(HTML 문서 요청)만 다룬다. API·정적 파일·인증 요청은 브라우저 기본 동작 그대로.
  if (event.request.mode !== 'navigate') return;

  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(event.request);
      } catch {
        // 네트워크 오류일 때만 여기로 온다(서버가 4xx·5xx를 돌려주면 그 응답을 그대로 보여 준다)
        const cached = await caches.match(OFFLINE_URL);
        return cached || Response.error();
      }
    })(),
  );
});
