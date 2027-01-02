/**
 * @file ord-jump.js — ยิงแล้วเด้งไปหา: เปิดหน้าออเดอร์ค้างไว้ ยิงใบปะหน้าได้เลย ไม่ต้องคลิกช่องค้นหาก่อน · ดูอย่างเดียว ไม่นับเป็นการยิงตรวจ
 *
 * OrdJump.at(db, ออเดอร์, เลขที่ยิง) → {o: เจอออเดอร์เดียว} | {q: ให้ช่องค้นหาแสดง, t} | {t: บอกว่าเป็นเลขอะไร}
 *   เลขเดียวมีหลายออเดอร์ (ส่งซ้ำ) = เอาใบที่ยังต้องส่งก่อน เหลือมากกว่าหนึ่งใบค่อยให้เลือกเอง · บาร์โค้ดสินค้า = ออเดอร์ที่มีของชิ้นนั้น
 * OrdJump.listen({live(), on(เลข)}) เครื่องยิงที่ต่อคอม ใช้ตัวอ่านเดียวกับจอยิงตรวจ (scan-key.js: แป้นภาษาไทย ไม่มี Enter ก็อ่านได้)
 *   คนพิมพ์เองไม่นับ · กำลังพิมพ์ในช่องไหนอยู่ไม่ยุ่ง · จอสัมผัสไม่เปิด เพราะต้องแย่งช่องรับ (PDA ใช้หน้ายิงตรวจ)
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, SLOW = 80;

  function at(db, list, raw) {
    const c = C.up(raw); if (c.length < 4) return {}; const r = C.resolve(db, c), one = (l) => { const v = l.length > 1 ? l.filter((o) => o.live) : l; return (v.length === 1 && v[0]) || (l.length === 1 && l[0]) || null; };
    const l = list.filter((o) => C.up(o.so) === c || o.L.some((u) => (r.list || []).includes(u) || C.up(u.code) === c || C.up(u.id) === c)); if (l.length) { const o = one(l); return o ? { o } : { q: c, t: 'เลขนี้มี ' + l.length + ' ออเดอร์' }; }
    if (r.type === 'item') { const s = C.plain(r.key), p = db.P[s], n = p ? p.n : s; return list.some((o) => o.items.some((i) => C.plain(i.s) === s)) ? { q: s, t: 'ออเดอร์ที่มี ' + n } : { t: n + ' ไม่มีออเดอร์ไหนใช้' }; }
    if (r.type === 'sheet') return { t: 'เลขใบหยิบ เปิดดูที่หน้าหยิบของ' }; if (['cmd', 'slot', 'carton'].includes(r.type)) return { t: 'บาร์โค้ดนี้ใช้ที่หน้ายิงตรวจ' };
    if (r.type === 'double') return { t: 'ยิงติดกันสองเลข ยิงใหม่ทีละใบ' }; if (r.type === 'half') return { t: 'อ่านเลขไม่ครบ ยิงใหม่อีกครั้ง' }; return { q: c, t: '' };
  }

  function listen(o) {
    try { if (G.matchMedia('(pointer:coarse)').matches) return null; } catch (e) { /* เบราว์เซอร์เก่า = คอม */ }
    return G.ScanKey.listen({ trap: G.document.createElement('input'), live: o.live, grab: () => false, on: (code, i) => { if (code.length >= 4 && i.ms / code.length <= SLOW) o.on(code); } });
  }

  G.OrdJump = { at, listen, SLOW };
})(typeof window !== 'undefined' ? window : globalThis);
