// 회원 전용 화면과 API는 디스크에 캐시하지 않습니다. 이전 공개 버전 캐시도 지웁니다.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(name => name.startsWith("gene-platform-")).map(name => caches.delete(name)));
  await self.clients.claim();
})()));
