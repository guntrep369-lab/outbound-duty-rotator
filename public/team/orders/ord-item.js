/**
 * @file ord-item.js — รายชื่อสินค้ากลาง ที่หน้าออเดอร์ หน้าวางไฟล์ และหน้าสินค้าใช้ร่วมกัน (ฐาน: scan_item · team_v34_items)
 *
 * เปิดกันรหัสแล้ว (conf.guard) รหัสนอกรายการทำให้ออเดอร์นั้นรออยู่ที่ ติดอยู่ ออเดอร์อื่นในไฟล์เข้าตามปกติ
 * OrdItem.of(A) → {list: {รหัส: 1} | null ยังไม่เปิดกัน, known: {รหัส: ชื่อ}, n: กี่สินค้า, seen: [รหัสที่เข้ามาแล้วยังไม่มีใครยืนยัน]}
 * OrdItem.reader(A, {runs}) → OrdRead ที่รู้จักรายการนี้ · waits(A) → [{s, n, so: [เลขออเดอร์ที่รอ]}] รหัสใหม่ในออเดอร์ที่พักไว้
 * OrdItem.settle(A) → ปล่อยออเดอร์ที่พักไว้และตอนนี้ข้อมูลครบแล้ว (กี่ออเดอร์) · add(A, [{s, n}]) เพิ่มเป็นสินค้าแล้วปล่อยออเดอร์ที่รอ
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = G.ScanRead;

  function of(A) {
    const rev = A.y.st().rev, P = A.db.P, all = Object.keys(P); if (A.items && A.items.rev === rev && A.items.all === all.length) return A.items;
    const ok = all.filter((s) => P[s].t === 'ok'), on = A.conf().guard === true && ok.length > 0, list = on ? {} : null, known = {}; if (on) ok.forEach((s) => { list[s] = 1; });
    all.forEach((s) => { const p = P[s]; if (p.n && p.n !== s && p.t !== 'off' && (!on || list[s] || R.bare(s))) known[s] = p.n; });
    return (A.items = { rev, all: all.length, list, known, n: ok.length, on, seen: all.filter((s) => !P[s].t && !R.bare(s)) });
  }
  const reader = (A, x) => G.OrdRead.create(Object.assign({ today: A.today, ship: (car) => C.shipDay(car, A.now(), A.conf().cuts, A.conf().trucks), known: () => of(A).known, list: () => of(A).list, lock: (s) => (A.db.P[s] || {}).t === 'ok', labels: () => A.db.L, ords: () => A.ords, runs: () => null, boss: A.own }, x));
  const held = (A) => Array.from(A.ords.values()).filter((o) => o.hold);

  function waits(A) {
    const it = of(A), M = new Map(); if (!it.list) return [];
    held(A).forEach((o) => { const r = R.again(o.hold, { today: A.today(), list: it.list, known: it.known }); if (r.err) return; r.issues.forEach((u) => { if (u.ok || !u.nw) return; const x = M.get(u.nw) || { s: u.nw, n: '', so: [] }; if (!x.n || (/^แถม/.test(x.n) && !/^แถม/.test(u.name))) x.n = u.name || x.n; if (!x.so.includes(o.so)) x.so.push(o.so); M.set(u.nw, x); }); });
    return Array.from(M.values()).sort((a, b) => b.so.length - a.so.length || (a.s < b.s ? -1 : 1));
  }

  async function settle(A) {
    const labels = [], names = {}, ords = []; let n = 0;
    held(A).forEach((o) => { const S = reader(A); S.hold(o.hold); const z = S.out(); if (!z.labels.length || z.wait || z.issues.some((i) => !i.ok && !i.off)) return; n++; labels.push.apply(labels, z.labels); Object.assign(names, z.names); ords.push.apply(ords, z.ords.filter((x) => x.ed).map((x) => ({ car: x.car, so: x.so, day: x.day, ed: x.ed }))); });
    if (!n) return 0;
    const r = await A.run((api, rev) => api.oload({ edit: true, id: C.uid(), name: 'รหัสครบแล้ว', labels, names, ords }, rev)); A.stale(); return r ? n : 0;
  }
  async function add(A, l) {
    const r = await A.run((api, rev) => api.item({ op: 'put', l: l.map((x) => ({ s: x.s, n: x.n || '' })) }, rev)); if (!r) return null; const n = await settle(A);
    A.toast('เพิ่ม ' + (l.length > 1 ? l.length + ' สินค้า' : l[0].n || l[0].s) + ' แล้ว' + (n ? ' เริ่มงานได้ ' + n + ' ออเดอร์' : '')); return { n };
  }

  G.OrdItem = { of, reader, waits, settle, add };
})(window);
