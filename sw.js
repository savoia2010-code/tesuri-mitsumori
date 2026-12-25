/* 手すり見積アプリをオフラインでも開けるようにする仕組み。
   電波の悪い現場を想定し、通信を少しだけ待って、ダメなら端末内の控えを出す。 */

const CACHE = "tesuri-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png"
];

/* 初回に一式を端末へ控える */
self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

/* 古い控えを片づけて、すぐ新しい版に切り替える */
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const WAIT_MS = 2500;   // 通信を待つ上限

self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET") return;
  if(new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(new Promise(resolve => {
    let answered = false;

    const store = res => {
      if(res && res.ok) caches.open(CACHE).then(c => c.put(req, res.clone())).catch(() => {});
    };

    /* 通信が遅い・切れている場合は控えを出す */
    const useCache = () => {
      if(answered) return;
      answered = true;
      caches.match(req, { ignoreSearch:true })
        .then(hit => resolve(hit || fetch(req)))
        .catch(() => resolve(fetch(req)));
    };

    const timer = setTimeout(useCache, WAIT_MS);

    fetch(req).then(res => {
      clearTimeout(timer);
      store(res);                    // 間に合わなかったときも控えは新しくしておく
      if(answered) return;
      answered = true;
      resolve(res);
    }).catch(() => {
      clearTimeout(timer);
      useCache();
    });
  }));
});
