// Workspace pages use the network and the current session. Keep private
// responses out of service worker storage.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let notice = {};
  try { notice = event.data?.json() ?? {}; } catch {}
  event.waitUntil(self.registration.showNotification("O R-K WORK", {
    body: notice.body || "Tienes un aviso nuevo en O R-K.",
    icon: "/assets/brand/ork-app-192.png",
    tag: notice.tag,
    data: { href: notice.href },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data?.href;
  const target = typeof href === "string" && /^\/work\/[a-zA-Z0-9/_-]*$/.test(href)
    ? href : "/work/home";
  event.waitUntil(self.clients.openWindow(target));
});
