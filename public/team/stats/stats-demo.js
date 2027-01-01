/**
 * @file stats-demo.js — ข้อมูลสมมติของหน้าสถิติยอดส่ง (โหมดซ้อม ?team=demo เท่านั้น)
 *
 * make(วันนี้) → {sets แบบเดียวกับ kpi/promo, old แบบเดียวกับ kpi/old}
 *   ปั้นยอดรายวันห้าปี ให้ตัวคิดเลขของจริงรวมเป็นเดือนกับโปร แล้วเก็บเป็น "ไฟล์เดิม" ถึงเดือนก่อนที่แล้ว เดือนที่แล้วกับเดือนนี้แอปรวมเอง
 *   ใส่ช่องว่าง เลขซ้ำ และเดือนที่ไม่ตรงยอดรายวัน ไว้ให้ลองเช็ก · เลขสุ่มแบบได้ชุดเดิมทุกครั้ง ไม่ได้มาจากยอดจริง
 *
 * โหลดเป็น classic script เปิดเป็น window.StatsDemo
 */
(function (G) {
  'use strict';

  function make(today) {
    var C = G.StatsCore, seed = 11, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var y1 = +today.slice(0, 4), y0 = y1 - (+today.slice(5, 7) < 4 ? 5 : 4), level = [420, 510, 640, 700, 930, 980], year = [1, .92, 1.05, .98, 1.1, 1.06, .97, 1.02, 1, 1.08, 1.2, 1.12];
    var n = {}, off = {}, hot = 0, d, prev = today.slice(0, 7) + '-01', cut = C.add(C.add(prev, -1).slice(0, 7) + '-01', -1).slice(0, 7);
    for (d = y0 + '-01-01'; d < today; d = C.add(d, 1)) {
      var day = +d.slice(8), m = +d.slice(5, 7);
      if ((m === 1 && day === 1) || (m === 4 && day > 12 && day < 16) || (day === 12 && m === 8) || (day === 5 && m === 12)) { off[d] = 1; continue; }
      if (day === m) hot = 4; else if (day === 25) hot = 2;
      var up = hot ? (day >= 25 ? 1.35 : 1.5 + hot * .22) : day > 27 ? 1.2 : 1; if (hot) hot--;
      n[d] = Math.round((level[+d.slice(0, 4) - y0] || 980) * year[m - 1] * up * (.9 + rnd() * .2));
    }
    var V = C.fill({}, { n: n, today: today, off: function () { return true; } }).V, sets = {};
    C.SETS.forEach(function (s) { C.years(V, s.k).forEach(function (y) {
      if (s.k === 'end' && y < y1 + 541) return;
      var a = V[s.k][y].map(function (c, i) { return c && !c.upto && (y - 543) + '-' + ('0' + (i + 1)).slice(-2) <= cut ? c.v : null; }); if (C.got(a).length) (sets[s.k] = sets[s.k] || {})[y] = a;
    }); });
    var b = y0 + 544; sets.mid[b][3] = null; sets.mid[b][6] = sets.mid[b][2]; sets.pay[b + 1][10] = Math.round(sets.pay[b + 1][10] * 3.1);
    var cy = +cut.slice(0, 4) + 543, ci = +cut.slice(5, 7) - 1; sets.m[cy][ci] = Math.round(sets.m[cy][ci] * .91);
    var days = {}, from = C.add(today, -200); Object.keys(n).forEach(function (q) { if (q >= from) days[q] = [n[q], 10, n[q]]; }); Object.keys(off).forEach(function (q) { if (q >= from) days[q] = [0, 0, 0]; });
    return { sets: sets, old: { v: 1, file: 'ตัวอย่าง', days: days } };
  }

  G.StatsDemo = { make: make };
})(typeof window !== 'undefined' ? window : globalThis);
