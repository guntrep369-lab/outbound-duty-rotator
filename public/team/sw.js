/* sw.js — รับเตือนบนมือถือของแอป Outbound Team (scope = team/)
 * ไม่เก็บไฟล์แอปไว้ในเครื่อง (ไม่มี fetch — เปิดแอปได้เมื่อมีเน็ตเหมือนเดิม) มีไว้รับเตือนอย่างเดียว
 * ข้อความเข้ารหัสมาจากตัวส่ง (supabase/functions/team-notify) · มีแค่หัวข้อสั้น ๆ ไม่มีชื่อคน (คนอื่นเห็นจอล็อกได้)
 *   ใกล้เลิกกะ / เลยเวลาเลิกแล้วยังไม่ปิดกะ → แตะแล้วไปสมุดกะ · งานหัวหน้าใกล้ถึง / เลยกำหนด → แตะแล้วไปแท็บงานหัวหน้า
 *   ประกาศใหม่จากหัวหน้า → แตะแล้วไปการ์ดประกาศในหน้าวันนี้ (#ann)
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var url = new URL(d.url || './', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || 'Outbound', {
    body: d.body || 'มีเรื่องใหม่ในทีม',
    // งานหัวหน้าเตือนได้ทุกวัน — ของวันใหม่แทนของเมื่อวาน ไม่ซ้อนกันบนจอ
    // ประกาศจากหัวหน้า เตือนซ้ำแทนอันเดิมของเรื่องเดียวกัน (tag = ann|<ประกาศ>|<ครั้งที่>)
    tag: d.kind === 'task' ? 'task' : d.kind === 'ann' ? String(d.tag).split('|').slice(0, 2).join('|') : d.tag || undefined,
    renotify: !!d.tag,
    icon: 'app-icon-192.png',
    badge: 'app-icon-192.png',
    lang: 'th',
    // เลยเวลาเลิกแล้วยังไม่ปิดกะ (ถึงหัวหน้ากะ) — ค้างบนจอจนกว่าจะแตะ
    requireInteraction: d.kind === 'late',
    vibrate: d.kind === 'test' ? undefined : [250, 100, 250],
    data: { url: url },
  }));
});

// แตะเตือน → เปิดหน้านั้น (แอปเปิดอยู่แล้ว = ใช้หน้าต่างเดิม)
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'navigate' in c && 'focus' in c) {
        return c.focus().then(function (w) { return (w || c).navigate(url); }).catch(function () { return self.clients.openWindow(url); });
      }
    }
    return self.clients.openWindow(url);
  }));
});
