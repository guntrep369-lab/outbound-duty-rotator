/**
 * @file request.js — 📣 ใบขอคน (แท็บในสมุดกะ) ให้หัวหน้าเอาไปคุยกับเจ้านายเรื่อง OS เสริม
 *
 * ย้อนหลังคิดจากของที่ทีมกรอกอยู่แล้ว (doneMonth: ออเดอร์ของวัน เวลาเลิก คนทำงาน OT)
 * วันที่จะถึง: คนที่มี = พนักงาน + OS ประจำ จากตารางกะ · OS เสริมที่ขอไว้ = osExtra.req ของตารางกะ
 *   ยอดออเดอร์ที่คาด หัวหน้าใส่เอง { kind: 'fcast', date, orders, by, at } รหัส fcast-<วันที่>
 *   (ใน shiftLog ชุดเดียวกับสมุดกะ ไปกับแอปทีม)
 *   ใส่ยอดคาด + มีวันที่เลิกทันพอให้คิดอัตรา (donePlan) → คิดคนที่ต้องใช้เอง · ไม่ใส่ → ใช้จำนวนที่ขอไว้ในตารางกะ
 * ทางเลือกให้เจ้านายเลือก: ให้ OS ครบ / ไม่ให้ OS ใช้ OT แทน / ให้บางส่วน
 *   แต่ละทางบอก OT ต่อคน ออเดอร์ที่ส่งไม่ทัน ค่าใช้จ่าย — เจ้านายเห็นผลของแต่ละทางเอง
 * ค่าแรง (บาท/คน/วัน ของ OS · บาท/ชม. ของ OT) หน้าเก็บในเครื่องนี้ ไม่ส่งขึ้นแอปทีม
 *
 * ไฟล์นี้คิดอย่างเดียว ไม่แตะหน้า · เปิดเป็น window.ShiftRequest
 */
(function (G) {
  'use strict';

  var OT_DAY = 4;     // OT ต่อคนต่อวันที่ยังพอไหว หลังทำครบกะแล้ว
  var OT_WEEK = 36;   // กฎหมายแรงงาน: OT + OT วันหยุด รวมไม่เกินสัปดาห์ละ 36 ชม.

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function sum(a) { return a.reduce(function (s, v) { return s + v; }, 0); }
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  /** 'YYYY-MM-DD' + n วัน */
  function addDays(d, n) {
    var p = d.split('-'), x = new Date(+p[0], +p[1] - 1, +p[2] + n);
    return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
  }
  function dates(from, n) { var out = []; for (var i = 0; i < n; i++) out.push(addDays(from, i)); return out; }

  function fcastId(date) { return 'fcast-' + date; }
  /** ยอดออเดอร์ที่คาดของวัน — ไม่มี / ไม่ใช่เลขบวก = null */
  function fcastOf(log, date) {
    var e = log && log[fcastId(date)];
    return e && e.kind === 'fcast' && typeof e.orders === 'number' && e.orders > 0 ? e : null;
  }

  /**
   * ย้อนหลัง — แถวของ doneMonth (หลายเดือนต่อกันได้) เฉพาะ from..to รวมเป็นวันละแถว
   * people / extra (OS เสริม) / ot รวมทุกกะ · late = มีกะเลิกเกินเวลา
   * คืน [{date, orders, people, extra, ot, late, shifts:[{id, name, time, over, people}]}] เรียงตามวัน
   */
  function past(rows, from, to) {
    var by = {}, out = [];
    (rows || []).forEach(function (r) {
      if (r.date < from || r.date > to) return;
      var d = by[r.date];
      if (!d) { d = by[r.date] = { date: r.date, orders: r.orders === undefined ? null : r.orders, people: 0, extra: 0, ot: 0, late: false, shifts: [] }; out.push(d); }
      d.people += r.people || 0;
      d.extra += r.head && r.head.extra ? r.head.extra : 0;
      d.ot += r.ot || 0;
      if (r.over > 0) d.late = true;
      d.shifts.push({ id: r.shift, name: r.name, time: r.time || '', over: r.over === undefined ? null : r.over, people: r.people });
    });
    out.forEach(function (d) { d.ot = r1(d.ot); });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  /** ยอดที่น่าจะพิมพ์ผิด — ต่ำกว่า 1 ใน 5 ของค่ากลาง (เช่นใส่ 1 แทน 2,100) หรือเกิน 5 เท่า (พิมพ์เลขเกินหนึ่งตัว) · ต้องมีอย่างน้อย 3 วันให้เทียบ */
  function oddDates(days) {
    var w = days.filter(function (d) { return d.orders > 0; }), med = median(w.map(function (d) { return d.orders; }));
    return w.length >= 3 ? w.filter(function (d) { return d.orders < med / 5 || d.orders > med * 5; }).map(function (d) { return d.date; }) : [];
  }

  /**
   * ตัวเลขหัวใบ — late = วันที่มีกะเลิกเกินเวลา · worst = กะที่เลิกช้าสุด {date, id, name, over, time}
   * ออเดอร์เฉลี่ย / สูงสุด ไม่นับวันที่ยอดน่าจะพิมพ์ผิด (odd) · missing = วันที่มีคนทำงานแต่ไม่ได้กรอกออเดอร์
   */
  function pastSum(days) {
    var odd = oddDates(days);
    var good = days.filter(function (d) { return d.orders > 0 && odd.indexOf(d.date) < 0; });
    var worst = null, top = null;
    days.forEach(function (d) {
      d.shifts.forEach(function (s) { if (s.over > 0 && (!worst || s.over > worst.over)) worst = { date: d.date, id: s.id, name: s.name, over: s.over, time: s.time }; });
    });
    good.forEach(function (d) { if (!top || d.orders > top.orders) top = d; });
    var worked = days.filter(function (d) { return d.people > 0; });
    return {
      days: days.length, late: days.filter(function (d) { return d.late; }).length, worst: worst,
      ot: r1(sum(days.map(function (d) { return d.ot; }))), otDays: days.filter(function (d) { return d.ot > 0; }).length,
      ordersAvg: good.length ? Math.round(sum(good.map(function (d) { return d.orders; })) / good.length) : null,
      ordersMax: top ? top.orders : null, maxDate: top ? top.date : null,
      peopleAvg: worked.length ? r1(sum(worked.map(function (d) { return d.people; })) / worked.length) : null,
      extraAvg: worked.length ? r1(sum(worked.map(function (d) { return d.extra; })) / worked.length) : null,
      missing: days.filter(function (d) { return d.orders === null && d.people > 0; }).map(function (d) { return d.date; }),
      odd: odd,
    };
  }

  /**
   * วันที่จะถึง — opt: {dates, ids (รหัสกะ), fcast(d) → ออเดอร์ | null, have(d, id) → คนที่มี | null,
   *   req(d, id) → OS เสริมที่ขอไว้, plan (donePlan), need(plan, n) → {ok, min} | null (planNeed)}
   * gap = คนที่ขาดทั้งวัน: ใส่ยอดคาดและคิดได้ → ต้องใช้ (แบบเลิกทันสบาย ๆ) − มีอยู่ · basis 'fcast'
   *       ไม่งั้น = OS เสริมที่ขอไว้ในตารางกะ · basis 'req'
   * คืน [{date, fcast, have:{id:n}, haveT, req:{id:n}, reqT, need, gap, gapMin, basis}]
   */
  function ahead(opt) {
    return opt.dates.map(function (d) {
      var have = {}, req = {}, haveT = 0, known = true, reqT = 0;
      opt.ids.forEach(function (id) {
        var h = opt.have(d, id);
        have[id] = h === undefined ? null : h;
        if (h === null || h === undefined) known = false; else haveT += h;
        var q = Math.max(0, +opt.req(d, id) || 0);
        req[id] = q; reqT += q;
      });
      var f = opt.fcast(d), need = f && known && opt.need ? opt.need(opt.plan, f) : null;
      var r = { date: d, fcast: f || null, have: have, haveT: known ? haveT : null, req: req, reqT: reqT, need: need || null, gap: reqT, gapMin: reqT, basis: 'req' };
      if (need) { r.gap = Math.max(0, need.ok - haveT); r.gapMin = Math.max(0, need.min - haveT); r.basis = 'fcast'; }
      return r;
    });
  }

  /**
   * ผลของทางเลือกหนึ่งทาง ถ้าเจ้านายเลือกทางนี้
   * opt: {cap = OS เสริมที่ได้ต่อวัน (ไม่ใส่ = ครบตามที่ขาด) · ot = ให้ทำ OT แทนส่วนที่ขาด · hours = ชั่วโมงกะต่อคน
   *       rate = ออเดอร์ต่อชั่วโมงคน (0 = ไม่รู้) · otDay = OT ต่อคนต่อวันสูงสุด · osRate / otRate = บาท (0 = ไม่ใส่)}
   * ต่อวัน: ได้ OS = min(ขาด, cap) · ส่วนที่ยังขาด × ชั่วโมงกะ = ชั่วโมงงานที่ไม่มีคนทำ
   *   ot: ให้คนที่มีทำ OT แทน ได้ไม่เกินคนละ otDay · ที่ยังเหลือ × rate = ออเดอร์ที่ส่งไม่ทันวันนั้น
   * คืน {os (คน-วัน), otH, otPP (OT ต่อคนต่อวัน สูงสุด), want (OT ต่อคนต่อวันที่ต้องใช้จริงถ้าไม่จำกัด สูงสุด),
   *       otWeek (OT ต่อคนรวมใน 7 วันติดกัน สูงสุด), leftH, backlog (ออเดอร์ | null), osCost, otCost, cost (บาท | null),
   *       perDay:[{date, os, otH, otPP, want, leftH, backlog}]}
   */
  function scenario(days, opt) {
    opt = opt || {};
    var cap = opt.cap === undefined || opt.cap === null ? Infinity : Math.max(0, opt.cap);
    var H = opt.hours > 0 ? opt.hours : 8, otDay = opt.otDay > 0 ? opt.otDay : OT_DAY, rate = opt.rate > 0 ? opt.rate : 0;
    var per = days.map(function (d) {
      var gap = d.gap || 0, os = Math.min(gap, cap), leftH = (gap - os) * H, ppl = d.haveT || 0, otH = 0, want = 0;
      if (opt.ot && leftH > 0 && ppl > 0) { want = leftH / ppl; otH = Math.min(leftH, ppl * otDay); leftH -= otH; }
      return { date: d.date, os: os, otH: r1(otH), otPP: ppl ? r1(otH / ppl) : 0, want: r1(want), leftH: r1(leftH), backlog: rate ? Math.round(leftH * rate) : null };
    });
    var wk = 0;
    for (var i = 0; i < per.length; i++) wk = Math.max(wk, sum(per.slice(Math.max(0, i - 6), i + 1).map(function (x) { return x.otPP; })));
    var os = sum(per.map(function (x) { return x.os; })), otH = r1(sum(per.map(function (x) { return x.otH; })));
    var osCost = opt.osRate > 0 ? os * opt.osRate : os ? null : 0, otCost = opt.otRate > 0 ? Math.round(otH * opt.otRate) : otH ? null : 0;
    return {
      os: os, otH: otH,
      otPP: per.length ? Math.max.apply(null, per.map(function (x) { return x.otPP; })) : 0,
      want: per.length ? Math.max.apply(null, per.map(function (x) { return x.want; })) : 0,
      otWeek: r1(wk), leftH: r1(sum(per.map(function (x) { return x.leftH; }))),
      backlog: rate ? sum(per.map(function (x) { return x.backlog; })) : null,
      osCost: osCost, otCost: otCost, cost: osCost === null || otCost === null ? null : osCost + otCost,
      perDay: per,
    };
  }

  /** สามทางที่ยื่นให้เจ้านาย + ไม่เพิ่มอะไรเลย (ไว้บอกท้ายใบ) — part = OS ที่ได้ต่อวันของทาง ค */
  function options(days, base, part) {
    var o = function (x) { var c = {}; for (var k in base) c[k] = base[k]; for (var j in x) c[j] = x[j]; return scenario(days, c); };
    return { full: o({ cap: Infinity, ot: false }), ot: o({ cap: 0, ot: true }), part: o({ cap: part, ot: true }), none: o({ cap: 0, ot: false }) };
  }
  /** ค่าเริ่มของทาง ค — ครึ่งหนึ่งของวันที่ขาดมากสุด (ปัดขึ้น) */
  function partDefault(days) {
    var m = days.length ? Math.max.apply(null, days.map(function (d) { return d.gap || 0; })) : 0;
    return Math.ceil(m / 2);
  }

  G.ShiftRequest = {
    OT_DAY: OT_DAY, OT_WEEK: OT_WEEK, addDays: addDays, dates: dates, median: median,
    fcastId: fcastId, fcastOf: fcastOf, past: past, oddDates: oddDates, pastSum: pastSum,
    ahead: ahead, scenario: scenario, options: options, partDefault: partDefault,
  };
})(typeof window !== 'undefined' ? window : this);
