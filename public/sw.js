const CACHE_NAME = "iunlock-service-v5";
const OFFLINE_ASSETS = [
  "/",
  "/index.html",
  "/css/app.css",
  "/js/i18n.js",
  "/js/identifier.js",
  "/js/report-parser.js",
  "/js/api-client.js",
  "/js/scanner.js",
  "/js/biometric.js",
  "/js/effects.js",
  "/js/app.js",
  "/vendor/zxing.min.js",
  "/vendor/tesseract.min.js",
  "/vendor/worker.min.js",
  "/vendor/tesseract-core-lstm.wasm.js",
  "/vendor/eng.traineddata.gz",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(OFFLINE_ASSETS).catch(() => null))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") {
    event.respondWith(fetch(req));
    return;
  }
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(req));
    return;
  }
  if (url.pathname.startsWith("/vendor/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => null);
            }
            return res;
          }),
      ),
    );
    return;
  }
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
