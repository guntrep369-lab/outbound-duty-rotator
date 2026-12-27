/* sw.js — ของแอป Outbound Team (scope = team/): รับเตือนบนมือถือ + เปิดหน้ายิงตรวจได้แม้ไม่มีเน็ต
 * หน้ายิงตรวจ (scan/) เท่านั้น: เอาจากเน็ตก่อนเสมอ ต่อไม่ได้ค่อยใช้ชุดที่หน้านั้นเก็บไว้ในเครื่อง (scan/scan-dev.js) จึงไม่มีวันค้างรุ่นเก่า
 *   หน้าอื่นไม่เก็บ ไม่ยุ่ง เปิดได้เมื่อมีเน็ตเหมือนเดิม · ข้อมูลจากฐาน (Supabase) ไม่ผ่านตัวนี้
 * ข้อความเข้ารหัสมาจากตัวส่ง (supabase/functions/team-notify) · มีแค่หัวข้อสั้น ๆ ไม่มีชื่อคน (คนอื่นเห็นจอล็อกได้)
 *   ใกล้เลิกกะ / เลยเวลาเลิกแล้วยังไม่ปิดกะ → แตะแล้วไปสมุดกะ · งานหัวหน้าใกล้ถึง / เลยกำหนด → แตะแล้วไปแท็บงานหัวหน้า
 *   ประกาศใหม่จากหัวหน้า → แตะแล้วไปการ์ดประกาศในหน้าวันนี้ (#ann)
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

/* ── หน้ายิงตรวจตอนไม่มีเน็ต ── */
var BOX = 'wms-scan', GUN = 'scan/gun', SDK = 'https://cdn.jsdelivr.net/npm/@supabase/', FONT = 'https://fonts.googleapis.com/css2';
var down = 0;      // ถึงเวลานี้ถือว่าเน็ตล่ม: ไฟล์ที่เหลือหยิบจากเครื่องเลย ไม่ต้องรอทีละตัว
function kept(key) { return self.caches.open(BOX).then(function (c) { return c.match(key); }).catch(function () {}); }
/** เอาจากเน็ต · ต่อไม่ได้ หรือเงียบเกิน ms ใช้ของสำรองในเครื่อง */
function net(r, spare, ms) {
  if (Date.now() < down) return Promise.resolve(spare);
  return new Promise(function (ok) {
    var t = setTimeout(lost, ms);
    function lost() { clearTimeout(t); down = Date.now() + 20000; ok(spare); }
    fetch(r).then(function (n) { clearTimeout(t); ok(n.status >= 500 ? spare : n); }, lost);
  });
}
/** เปิดหน้า: ไม่มีของสำรอง = รอเน็ตตามปกติ ต่อไม่ได้ก็บอกว่าไม่มีเน็ต */
function open(r, spare) { return spare ? net(r, spare, 3000) : fetch(r).catch(noNet); }
function noNet() {
  return new Response('<!DOCTYPE html><html lang="th"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ไม่มีเน็ต</title><body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0F172A;color:#fff;font:18px/1.5 sans-serif;text-align:center"><b style="font-size:24px">ไม่มีเน็ต</b>ต่อเน็ตแล้วลองใหม่<button onclick="location.reload()" style="font:inherit;font-weight:700;padding:12px 28px;border:0;border-radius:12px;background:#4F46E5;color:#fff">ลองใหม่</button></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
self.addEventListener('fetch', function (e) {
  var r = e.request, home = self.registration.scope, u = r.url.split(/[?#]/)[0];
  if (r.method !== 'GET') return;
  if (r.mode === 'navigate') {
    if (u === home + 'scan/') e.respondWith(kept(u).then(function (k) { return open(r, k); }));
    // ไอคอนแอปบนเครื่องที่ใช้ยิงอย่างเดียว → ไปหน้ายิง · เครื่องอื่นบอกว่าไม่มีเน็ต
    else if (u === home) e.respondWith(kept(home + GUN).then(function (g) { return open(r, g && Response.redirect(home + 'scan/', 302)); }));
    return;
  }
  if (r.cache === 'no-cache' || r.cache === 'reload') return;
  // ตัวล็อกอิน (เลขรุ่นอยู่ในที่อยู่) กับฟอนต์: ของที่เก็บไว้ใช้ได้เลย
  if (u.indexOf(SDK) === 0 || u.indexOf(FONT) === 0) return e.respondWith(kept(r.url).then(function (k) { return k || fetch(r); }));
  if ((r.referrer || '').split(/[?#]/)[0] !== home + 'scan/' || u.indexOf(new URL(home).origin + '/') !== 0) return;
  e.respondWith(kept(u).then(function (k) { return k ? net(r, k, 15000) : fetch(r); }));
});

/* ── เตือน ── */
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
