/**
 * @file kpi-demo.js — ข้อมูลสมมติของหน้า KPI ทีม (โหมดซ้อม ?team=demo เท่านั้น ไม่บันทึกลงที่ไหน)
 *
 * make(วันนี้) → {data ตารางกะ + สมุดกะแบบเดียวกับของจริง, old แบบเดียวกับ kpi/old}
 *   ไฟล์เดิม 4 เดือน แล้วแอปรับช่วงต่อ · ลดคนกลางเดือนก่อน · มีวันพีค วันหยุด วันลืมกรอกยอด ให้เห็นครบทุกแบบ
 *   เลขสุ่มแบบได้ชุดเดิมทุกครั้ง · จำนวนคนใส่เป็น OS เสริมที่มาจริง ไม่มีชื่อใคร
 *
 * proof(วันนี้, แบบ) → ตัวเลขสมมติของแท็บผลของแอป รูปเดียวกับ scan_proof · แบบ: month ครบเดือน · week สัปดาห์แรก · low กดผ่านเยอะ · none ก่อนเริ่มใช้
 *   {today, from, fix, was, errs, r: {days, trucks, names}} — ใช้เดือนก่อนของวันนี้ ให้เห็นครบทั้งเดือน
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

  function proof(today, kind) {
    var A = G.TeamKpi.addDays, last = A(today.slice(0, 7) + '-01', -1), m = last.slice(0, 7), dd = function (n) { return m + '-' + ('0' + n).slice(-2); }, low = kind === 'low', week = kind === 'week', seed = low ? 77 : week ? 5 : 21;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, from = dd(4), prev = A(m + '-01', -1).slice(0, 7), nm = { A5: 'ที่นอน เอ 5 ฟุต', A6: 'ที่นอน เอ 6 ฟุต', P1: 'หมอน นุ่ม', P2: 'หมอน แน่น', C5: 'ผ้าปู ซี 5 ฟุต', C6: 'ผ้าปู ซี 6 ฟุต', B1: 'เก้าอี้ บี สีดำ', B2: 'เก้าอี้ บี สีเทา', T3: 'ท็อปเปอร์ ดี 3.5 ฟุต', T5: 'ท็อปเปอร์ ดี 5 ฟุต' };
    var PAIR = [['A5', 'A6', 'size'], ['P1', 'P2', 'item'], ['C5', 'C6', 'size'], ['B1', 'B2', 'item'], ['T3', 'T5', 'size']], CAR = [['KEX', 0.34, 0.004], ['Best', 0.3, 0.007], ['Business Idea', 0.2, 0.003], ['รถบริษัท', 0.16, 0.015]], HW = { 9: 6, 10: 9, 11: 10, 12: 5, 13: 9, 14: 13, 15: 13, 16: 11, 17: 8, 18: 6, 19: 5, 20: 3, 21: 2 }, HP = { 11: 5, 14: 10, 15: 22, 16: 33, 17: 20, 18: 10 }, HB = { 9: 2, 10: 3, 11: 3, 13: 3, 14: 5, 15: 5, 16: 6, 17: 9, 18: 10, 19: 8, 20: 5, 21: 3 };
    var deal = function (n, w) { var ks = Object.keys(w), t = ks.reduce(function (s, k) { return s + w[k]; }, 0), a = 0, o = {}; ks.forEach(function (k) { var b = a + w[k]; o[k] = Math.round(n * b / t) - Math.round(n * a / t); a = b; }); return o; }, hour = function () { var t = 0, k; for (k in HB) t += HB[k]; t *= rnd(); for (k in HB) { t -= HB[k]; if (t <= 0) return +k; } return 15; };
    var out = { today: kind === 'none' ? dd(2) : week ? dd(8) : last, from: from, fix: kind === 'month' ? { 'P1|P2': { w: 'ติดป้ายเตือน', d: dd(14), n: [nm.P1, nm.P2] } } : {}, was: { m: prev, n: 2 }, errs: low ? [{ d: dd(9), n: 2, s: 'pass' }, { d: dd(17), n: 1, s: 'no' }] : kind === 'month' ? [{ d: dd(19), n: 1, s: 'pass' }] : [], r: { trucks: { KEX: '15:00', Best: '15:30', 'Business Idea': '16:00', 'รถบริษัท': '08:00' }, names: nm, days: [] } }, D = out.r.days;
    var day = function (d, scan, pass, left) { var x = { d: d, scan: scan, pass: pass, hand: Math.round(scan * 0.02), left: left, h: {}, car: {}, bad: [], over: rnd() < 0.3 ? 1 : 0, loose: 0 }, s = deal(scan, HW), p = deal(pass, HP); Object.keys(HW).forEach(function (h) { if (s[h] || p[h]) x.h[h] = [s[h] || 0, p[h] || 0]; }); CAR.forEach(function (c) { var n = Math.round(scan * c[1]); if (n) x.car[c[0]] = [n, rnd() < 0.3 ? Math.round(n * c[2] * 4 * (low ? 2 : 1)) : 0]; }); D.push(x); };
    day(dd(2), 8, 320, 0); if (kind === 'none') return out;
    for (var d = from; d <= out.today; d = A(d, 1)) { var n = +d.slice(8), big = [11, 15, 16, 25, 26].indexOf(n) >= 0, all = Math.round((big ? 128 : 88) + rnd() * 22), no = Math.round(all * (low ? (0.34 + rnd() * 0.2) * (n % 7 < 3 ? 1.15 : 0.85) : big ? 0.09 + rnd() * 0.06 : 0.02 + rnd() * 0.04)), left = low ? Math.round(no * 0.15) : 0; day(d, all - no, no - left, left); }
    (week ? [[0, 2], [1, 2], [2, 1], ['cancel', 1]] : low ? [[0, 3], [1, 2], [2, 1], ['cancel', 2]] : [[0, 6], [1, 5], [2, 3], [3, 2], [4, 2], ['slotbad', 2], ['cancel', 2], ['post', 1]]).forEach(function (q) { for (var i = 0; i < q[1]; i++) {
      var p = PAIR[q[0]], x, h = hour(), sw = rnd() < 0.5; do { x = D[1 + Math.floor(rnd() * (D.length - 1))]; } while (x.bad.length > 3 || (kind === 'month' && q[0] === 1 && (i < 4 ? x.d >= dd(14) : x.d < dd(18))));
      x.bad.push(Object.assign({ t: new Date(Date.parse(x.d + 'T00:00:00Z') + (h - 7) * 36e5 + Math.floor(rnd() * 60) * 6e4).toISOString(), k: p ? p[2] : q[0], o: 'A' + (20000 + Math.floor(rnd() * 9000)), n: 1 }, p ? { s: p[sw ? 0 : 1], w: p[sw ? 1 : 0] } : q[0] === 'slotbad' ? { s: 'P1' } : {}));
    } });
    return out;
  }

  G.TeamKpiDemo = { make: make, proof: proof };
})(typeof window !== 'undefined' ? window : globalThis);
