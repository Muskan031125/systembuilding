const C = "habits-v5", F = ["./", "index.html", "cloud.js", "firebase-config.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
// remove copies saved by older versions, so they are never shown again
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("habits-") && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// newest copy when online, saved copy when offline or slow
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.open(C).then(c => c.match(e.request));
  const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise(done => setTimeout(done, 2500)).then(saved);
  e.respondWith(Promise.race([net, slow.then(hit => hit || net)]).catch(() => saved()));
});
