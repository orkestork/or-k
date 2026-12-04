// Workspace pages use the network and the current session. Keep private
// responses out of service worker storage.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/work/home"));
});
