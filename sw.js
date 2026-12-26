/* 手すり見積アプリをオフラインでも開けるようにする仕組み。
   電波の悪い現場を想定し、通信を少しだけ待って、ダメなら端末内の控えを出す。 */

const CACHE = "tesuri-v10";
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
      .then(keys => Promise.all(keys.filter(k => /^tesuri-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const WAIT_MS = 2500;   // 通信を待つ上限

const resources = new Set(ASSETS.map(asset => new URL(asset,self.registration.scope).href));
self.addEventListener("fetch", e => {
  if(e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  url.search = "";
  url.hash = "";
  // 同じドメインの別のページや、利用者が選んだファイルは控えに入れない。
  if(!resources.has(url.href)) return;

  const network = fetch(e.request).catch(() => null);
  // 表示に控えを使った後も新しい応答が届くまで待つ。返す前に複製する。
  e.waitUntil(network.then(res => {
    if(!res || !res.ok) return;
    const copy = res.clone();
    return caches.open(CACHE).then(cache => cache.put(url.href,copy));
  }).catch(() => {}));

  e.respondWith((async () => {
    const readCopy = () => caches.open(CACHE).then(cache => cache.match(url.href)).catch(() => null);
    // HTMLを待った後にアイコンとホーム画面の設定をさらに2.5秒待たせない。
    if(url.pathname.endsWith(".png") || url.pathname.endsWith(".webmanifest")){
      const copy = await readCopy();
      if(copy) return copy;
    }
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), WAIT_MS); });
    const first = await Promise.race([network,timeout]);
    clearTimeout(timer);
    if(first?.ok) return first;
    const saved = await readCopy();
    return saved || first || await network || Response.error();
  })());
});
