// Minimal service worker: caches the app shell so the screen opens without network.
// API calls always go to the network.
const CACHE = "medicine-reminder-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["/", "/index.html", "/icon.svg", "/icon-192.png", "/manifest.webmanifest"])));
  self.skipWaiting();
});

// Drop caches from older versions.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api")) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then((r) => r || caches.match("/index.html"))),
  );
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() ?? {};
  event.waitUntil(self.registration.showNotification(data.title ?? "Medicine reminder", { body: data.body, icon: "/icon-192.png", data: { url: data.url ?? "/" } }));
});

// Tapping a reminder notification opens the elder screen.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window" }).then((windows) =>
      windows.length ? windows[0].focus() : clients.openWindow(event.notification.data?.url ?? "/"),
    ),
  );
});
