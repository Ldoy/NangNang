/* 냥냥 서비스 워커: 웹 푸시 표시 + 클릭 시 해당 결정 열기 (계약 v0 payload {title, body, url}) */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const ko = (self.navigator.language || "ko").toLowerCase().startsWith("ko");
  const title = data.title || (ko ? "🐱 냥냥이 보고합니다." : "🐱 NangNang has a decision for you");
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icon.svg",
      badge: "/icon.svg",
      data: { url: data.url || "/" },
    }),
  );
});

// 열린 냥냥 창이 있으면 그 창으로: 개인 링크(/s/…) 창은 공간을 잃지 않게 포커스만(창이 다시 불러옴),
// 루트 창은 payload url(결정 ?id=)로 옮긴 뒤 포커스. 열린 창이 없으면 payload url을 새로 연다
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const ours = wins.filter((w) => new URL(w.url).origin === self.location.origin && "focus" in w);
      const space = ours.find((w) => new URL(w.url).pathname.startsWith("/s/"));
      if (space) return space.focus();
      const root = ours[0];
      if (root) {
        if ("navigate" in root) root.navigate(url).catch(() => {});
        return root.focus(); // 기다리지 않고 바로 포커스(알림 클릭 허용 시간 안에)
      }
      return self.clients.openWindow(url);
    }),
  );
});
