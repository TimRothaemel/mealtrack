// Service Worker für die PWA: App-Shell offline verfügbar, Daten immer live.
// Supabase-Anfragen (Auth, REST, Storage, Functions) werden nie gecacht.

const VERSION = "mealtrack-v1";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/themes.css",
  "./css/style.css",
  "./css/components.css",
  "./js/app.js",
  "./js/config.js",
  "./js/utils.js",
  "./js/icons.js",
  "./js/store.js",
  "./js/supabase.js",
  "./js/native.js",
  "./js/navigation.js",
  "./js/dashboard.js",
  "./js/food.js",
  "./js/weight.js",
  "./js/profile.js",
  "./js/auth.js",
  "./js/charts.js",
  "./js/components/bottom-sheet.js",
  "./js/components/toast.js",
  "./js/components/ui.js",
  "./js/components/add-sheet.js",
  "./js/components/food-modal.js",
  "./js/components/weight-modal.js",
  "./icons/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Backend nie cachen
  if (url.hostname.endsWith("supabase.co") || url.pathname.includes("/functions/v1/")) return;

  // CDN-Bibliotheken: Cache zuerst (versionierte URLs)
  if (url.hostname === "cdn.jsdelivr.net") {
    event.respondWith(
      caches.match(req).then((hit) => hit ?? fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
        return res;
      })),
    );
    return;
  }

  // Eigene Dateien: Netzwerk zuerst, sonst Cache (so kommen Updates sofort an)
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
        return res;
      }).catch(() => caches.match(req).then((hit) => hit ?? caches.match("./index.html"))),
    );
  }
});
