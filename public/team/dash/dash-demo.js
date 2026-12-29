/**
 * @file dash-demo.js — ของโหมดซ้อม (?team=demo) เฉพาะส่วนที่โหมดซ้อมของหน้าอื่นไม่มี: ยอดย้อนหลัง JST ตารางกะ ปิดกะ ส่งผิด · แต่งขึ้นทั้งหมด
 *
 * fill(roster ในเครื่อง, วันนี้, ตอนนี้ ms) → ก้อนเดียวกับ wms:team:roster · เติมเฉพาะช่องที่ว่าง ไม่บันทึกกลับ
 */
(function (G) {
  'use strict';
  const ORD = [1830, 2240, 1610, 1475, 0, 1590, 1720, 1685, 2410, 1930, 1540, 0, 1760, 1880], MISS = [0, 12, 0, 0, null, 0, 3, 0, 21, 0, 0, null, null, 0];
  const CAR = { 'Flash Express Thailand': [520, 140, 0, 21], 'SPX Express': [160, 90, 0, 9], 'J&T Express': [0, 180, 0, 3], 'Best Express': [0, 150, 0, 4], 'Flash Express Bulky': [88, 30, 0, 2], 'Kerry Express': [0, 40, 0, 1] };
  const erp = (k, t) => { const car = {}; let n = 0; Object.keys(CAR).forEach((c) => { car[c] = CAR[c].map((v) => Math.round(v * k)); n += car[c].reduce((a, v) => a + v, 0); }); return { car, n, t, ch: {}, pcs: 0, both: [] }; };

  function log(today, now) {
    const P = G.DashCore.plus, L = {}, by = 'โหมดซ้อม';
    ORD.forEach((n, i) => { const d = P(today, i - 14); if (n) L['orders-' + d] = { kind: 'orders', date: d, shift: 'morning', orders: n, by, at: now }; if (MISS[i] !== null) L['miss-' + d] = { kind: 'miss', date: d, shift: 'evening', n: MISS[i], by, at: now }; });
    [[-1, 1], [0, .82]].forEach((x) => { const d = P(today, x[0]); L['daily-' + d] = { kind: 'daily', date: d, by, at: now, erp: erp(x[1], now + x[0] * 864e5 - 70 * 6e4) }; });
    const y = P(today, -1); L['done-' + y + '-morning'] = { kind: 'done', date: y, shift: 'morning', time: '16:05', by, at: now }; L['done-' + y + '-evening'] = { kind: 'done', date: y, shift: 'evening', time: '22:40', by, at: now };
    [-3, -6, -9].forEach((n, i) => { const d = P(today, n); L['demo-err-' + i] = { kind: 'err', date: d, shift: 'morning', found: 'after', n: 1, by, at: now }; }); return L;
  }
  function fill(r, today, now) {
    const o = Object.assign({}, r), some = Object.keys(o.shiftLog || {}).some((k) => /^(orders|daily|done|miss)-/.test(k)), P = G.DashCore.plus;
    if (!some) o.shiftLog = Object.assign(log(today, now), o.shiftLog);
    if (!(o.employees || []).length) {
      const who = (a, n, g) => Array.from({ length: n }, (x, i) => ({ id: a + g + i, name: 'คนสมมติ ' + a + g + (i + 1), group: g, dayOff: (i + (g === 'A' ? 1 : 4)) % 7 }));
      o.employees = who('พ', 9, 'A').concat(who('พ', 8, 'B')); o.outsource = who('อ', 2, 'A').concat(who('อ', 1, 'B')); o.periods = [{ id: 'demo', start: P(today, -10), groupA: 'morning' }]; o.minStaff = { morning: 7, evening: 6 }; o.shiftDefs = o.shiftDefs || [];
    }
    return o;
  }
  G.DashDemo = { fill, log };
})(typeof window !== 'undefined' ? window : globalThis);
