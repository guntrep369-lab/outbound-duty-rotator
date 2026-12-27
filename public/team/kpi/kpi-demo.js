/**
 * @file kpi-demo.js — ข้อมูลสมมติของหน้า KPI ทีม (โหมดซ้อม ?team=demo เท่านั้น ไม่บันทึกลงที่ไหน)
 *
 * make(วันนี้) → {data ตารางกะ + สมุดกะแบบเดียวกับของจริง, old แบบเดียวกับ kpi/old}
 *   ไฟล์เดิม 4 เดือน แล้วแอปรับช่วงต่อ · ลดคนกลางเดือนก่อน · มีวันพีค วันหยุด วันลืมกรอกยอด ให้เห็นครบทุกแบบ
 *   เลขสุ่มแบบได้ชุดเดิมทุกครั้ง · จำนวนคนใส่เป็น OS เสริมที่มาจริง ไม่มีชื่อใคร
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamKpiDemo
 */
(function (G) {
  'use strict';

  function make(today) {
    var K = G.TeamKpi, A = K.addDays, seed = 7;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var back = function (m, n) { for (; n > 0; n--) m = A(m + '-01', -1).slice(0, 7); return m; };
    var m0 = today.slice(0, 7), app = back(m0, 1) + '-01', start = back(m0, 5) + '-01', cut = A(app, 14);
    var days = {}, log = {}, ox = {}, periods = [], holidays = [];
    var ids = G.WmsShifts.order([], app), last = ids[ids.length - 1], S = G.ShiftLog, sh = G.WmsShifts.shift([], app, last);
    var end = (+sh.end.slice(0, 2)) * 60 + +sh.end.slice(3), hm = function (m) { m = (m + 1440) % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); };
    var put = function (id, e) { log[id] = Object.assign({ by: 'ตัวอย่าง', at: Date.parse(e.date + 'T16:00:00Z') }, e); };
    for (var p = start; p <= A(today, 40); p = A(p, 28)) periods.push({ id: 'k' + p, name: 'คาบตัวอย่าง', start: p, groupA: 'morning' });
    var offs = {}; [A(start, 26), A(start, 58), A(start, 90), A(app, 5), A(today, 9)].forEach(function (d) { offs[d] = 1; holidays.push({ date: d, name: 'วันหยุดตัวอย่าง' }); });
    var prev = false, n = 0;
    for (var d = start; d <= A(today, 40); d = A(d, 1), n++) {
      var dom = +d.slice(8), mon = +d.slice(5, 7), camp = dom === mon || dom === mon + 1, off = !!offs[d];
      var s = off ? 0 : Math.round(900 + rnd() * 420 + (dom >= 25 ? 260 : 0) + (camp ? 1500 : 0) + (prev ? 620 : 0));
      var want = s / 92, crew = off ? 0 : Math.round(d < cut ? Math.max(12, want * (0.94 + rnd() * 0.3)) : Math.max(9, Math.min(11, s / 104)));
      prev = off;
      if (d < app) { days[d] = [s, crew, s]; continue; }
      var a = Math.ceil(crew / 2);
      ids.forEach(function (id, i) { ox[d + '|' + id] = { got: off ? 0 : i === 0 ? a : i === 1 ? crew - a : 0 }; });
      if (d > A(today, -1) || off) continue;
      if (!(d > cut && n % 13 === 4)) put('orders-' + d, { kind: 'orders', date: d, shift: ids[0], orders: s });
      var over = Math.round((s / crew - 104) * 2.4 / 5) * 5;
      if (n % 9 !== 2) put(S.doneId(d, last), { kind: 'done', date: d, shift: last, time: hm(end + Math.max(-60, Math.min(200, over))) });
      if (over > 30) ox[d + '|' + last].ot = [{ name: 'ตัวอย่าง', n: 1, h: Math.min(6, Math.round(over / 20)) }];
      if (d >= A(today, -20) && n % 4 === 0) put(S.missId(d), { kind: 'miss', date: d, n: over > 90 ? Math.round(over / 8) : 0 });
    }
    return { data: { employees: [], outsource: [], periods: periods, holidays: holidays, shiftDefs: [], ot: {}, osExtra: ox, shiftLog: log }, old: { v: 1, file: 'ตัวอย่าง.xlsx', days: days } };
  }

  G.TeamKpiDemo = { make: make };
})(typeof window !== 'undefined' ? window : globalThis);
