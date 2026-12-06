/* 오프라인에서도 화면이 열리도록 앱 파일을 저장해 둬요. 가계부 기록(Supabase)은 저장하지 않아요. */
const V = "gagyebu-v3";
const SHELL = ["./", "index.html", "config.js", "supa-shim.js", "vendor/supabase.js", "fonts/PretendardVariable.woff2", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;     // Supabase 등 외부 요청은 그대로
  const isPage = e.request.mode === "navigate" || /\/(index\.html)?$/.test(u.pathname) || /\.js$/.test(u.pathname);
  if (isPage){   // 화면·코드: 인터넷 되면 최신, 안 되면 저장본
    e.respondWith(fetch(e.request, {cache:"no-store"}).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
  } else {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
  }
});
