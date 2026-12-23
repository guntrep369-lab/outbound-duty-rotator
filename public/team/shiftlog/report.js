/**
 * @file report.js — รายงานประจำเดือนของทีม Outbound (แท็บ 📄 รายงาน ในสมุดกะ)
 *
 * ไม่มีข้อมูลใหม่ให้น้องกรอก: ทุกตัวเลขคิดจากของที่ทีมกรอกอยู่แล้ว
 *   doneMonth (เวลาเลิกงาน คนทำงาน OT ออเดอร์ของวัน) · errMonth (ส่งผิด) · month (ออเดอร์ติดปัญหา)
 *   overrides / late ของตารางกะ (ลา ขาด สาย)
 * ที่หัวหน้าพิมพ์เพิ่มมีสองแบบ อยู่ใน shiftLog ชุดเดียวกับสมุดกะ (ไปกับแอปทีม รวมข้ามเครื่องทีละรายการ):
 *   โน้ตของวัน  { kind: 'rnote', date, text, by, at }                    รหัส rnote-<วันที่>  — ธงบนกราฟ
 *   สามช่องของเดือน { kind: 'mrep', date: 'YYYY-MM-01', good, issue, plan, by, at } รหัส mrep-<ปี-เดือน>
 *
 * ทุกฟังก์ชันคิดได้ทั้งเดือน หรือเฉพาะช่วงวันที่ลากเลือกบนกราฟ (from..to) — ตัวเลขทั้งหน้าคิดใหม่ตามช่วง
 * เทียบกับ "ช่วงเดียวกันของเดือนก่อน" (วันที่ 1–31 ตรงกัน) เดือนที่ยังไม่จบก็เทียบได้แฟร์
 *
 * โหลดต่อจาก shiftlog.js (+ roster-people.js ถ้าจะนับวันลา) เปิดเป็น window.ShiftReport
 */
(function (G) {
  'use strict';

  function L() { return G.ShiftLog; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function avg(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  function inRange(d, from, to) { return (!from || d >= from) && (!to || d <= to); }

  function noteId(date) { return 'rnote-' + date; }
  function repId(ym) { return 'mrep-' + ym; }
  function noteOf(log, date) { var n = log && log[noteId(date)]; return n && n.kind === 'rnote' && n.text ? n : null; }
  function repOf(log, ym) { var r = log && log[repId(ym)]; return r && r.kind === 'mrep' ? r : null; }
  /** โน้ตของวันในเดือน ym — {วันที่: text} */
  function notes(log, ym) {
    var out = {};
    for (var id in log || {}) {
      var n = log[id];
      if (n && n.kind === 'rnote' && typeof n.date === 'string' && n.date.slice(0, 7) === ym && n.text) out[n.date] = n.text;
    }
    return out;
  }

  /** ตัวเลขที่เลือกดูบนกราฟหลักได้ — key, ชื่อ, หน่วย, ทศนิยม */
  var METRICS = [
    { id: 'orders', label: 'ออเดอร์', unit: 'ออเดอร์', dp: 0 },
    { id: 'perHour', label: 'ออเดอร์/คน/ชม.', unit: 'ออเดอร์/คน/ชม.', dp: 1 },
    { id: 'people', label: 'คนทำงาน', unit: 'คน', dp: 0 },
    { id: 'ot', label: 'OT', unit: 'ชม.', dp: 1 },
  ];
  function metric(id) { for (var i = 0; i < METRICS.length; i++) if (METRICS[i].id === id) return METRICS[i]; return METRICS[0]; }

  /**
   * แถวของ doneMonth (วันละหลายกะ) → วันละหนึ่งจุด
   * [{date, day, orders, pieces, people, manHours, perHour, perHead, ot, otOs, late, done, shifts:[{id, name, end, time, over, people, ot, rec}]}]
   */
  function series(dm) {
    var out = [], by = {};
    (dm && dm.rows || []).forEach(function (r) {
      var d = by[r.date];
      if (!d) {
        d = by[r.date] = { date: r.date, day: +r.date.slice(8, 10), orders: r.orders, pieces: r.pieces, people: r.dayPeople,
          manHours: r.manHours, perHour: r.perHour, perHead: r.perHead, ot: 0, otOs: 0, late: !!r.dayLate, done: !!r.dayDone, shifts: [] };
        out.push(d);
      }
      d.ot = r1(d.ot + (r.ot || 0));
      d.otOs = r1(d.otOs + (r.otOs || 0));
      d.shifts.push({ id: r.shift, name: r.name, end: r.end, time: r.time, over: r.over, people: r.people, ot: r.ot, rec: !!r.rec });
    });
    return out;
  }
  /** ค่าของจุดตามตัวเลขที่เลือก — ไม่มีข้อมูล = null */
  function val(d, id) {
    if (!d) return null;
    if (id === 'ot') return d.ot || 0;
    var v = d[id];
    return v === undefined || v === null ? null : v;
  }

  /**
   * สรุปช่วง from..to ('' = ทั้งเดือน) — ตัวเลขทุกช่องของหน้า
   * ctx: { errs: errMonth().list, em: errMonth (กะไหนยังไม่ตอบ / วันไหนไม่กรอกออเดอร์),
   *        probs: month().list (ออเดอร์ติดปัญหา), overrides, late (ตารางกะ) }
   */
  function stats(ser, ctx, from, to) {
    ctx = ctx || {};
    var days = ser.filter(function (d) { return inRange(d.date, from, to); });
    var od = days.filter(function (d) { return d.orders !== null && d.orders !== undefined; });
    var hasOrders = {};
    od.forEach(function (d) { hasOrders[d.date] = 1; });
    var orders = od.reduce(function (a, d) { return a + d.orders; }, 0);
    var ph = days.filter(function (d) { return d.perHour !== null && d.perHour !== undefined; }).map(function (d) { return d.perHour; });
    var pp = days.filter(function (d) { return d.people; }).map(function (d) { return d.people; });
    var rows = [];
    days.forEach(function (d) { d.shifts.forEach(function (s) { rows.push({ date: d.date, s: s }); }); });
    var done = rows.filter(function (x) { return x.s.rec; }), late = done.filter(function (x) { return x.s.over > 0; });
    var shifts = [];
    rows.forEach(function (x) {
      var k = x.s.id + '|' + x.s.name, o = null;
      for (var i = 0; i < shifts.length; i++) if (shifts[i].key === k) o = shifts[i];
      if (!o) { o = { key: k, id: x.s.id, name: x.s.name, rows: 0, done: 0, late: 0, overSum: 0, lateDates: [] }; shifts.push(o); }
      o.rows++;
      if (x.s.rec) { o.done++; if (x.s.over > 0) { o.late++; o.overSum += x.s.over; o.lateDates.push(x.date); } }
    });
    shifts.forEach(function (o) { o.overAvg = o.late ? Math.round(o.overSum / o.late) : 0; o.onTimePct = o.done ? Math.round((o.done - o.late) / o.done * 100) : null; delete o.overSum; });

    // ส่งผิด — หลุดถึงลูกค้าในวันที่ไม่มีออเดอร์ไม่เอามาหาร (ตัวหารขาดวันนั้น) เหมือน errMonth
    var esc = 0, caught = 0, uncounted = 0, causes = {};
    (ctx.errs || []).forEach(function (e) {
      if (!inRange(e.date, from, to)) return;
      var n = L().errN(e);
      if (L().errFound(e) === 'after') { esc += n; if (!hasOrders[e.date]) uncounted += n; } else caught += n;
      var c = L().errLabel(L().ERR_CAUSES, e.cause) ? e.cause : 'unknown';
      causes[c] = (causes[c] || 0) + n;
    });
    var counted = esc - uncounted, em = ctx.em || {};
    var unanswered = (em.unanswered || []).filter(function (u) { return inRange(u.date, from, to); });
    var noOrders = (em.noOrders || []).filter(function (d) { return inRange(d, from, to); });
    var errTotal = esc + caught;
    var errTop = Object.keys(causes).map(function (k) { return { id: k, label: L().errLabel(L().ERR_CAUSES, k), n: causes[k], pct: Math.round(causes[k] / errTotal * 100) }; })
      .sort(function (a, b) { return b.n - a.n || (a.label < b.label ? -1 : 1); });

    // ออเดอร์ติดปัญหา — นับตามสาเหตุ (ใช้หมวดเดียวกับสรุปเดือน)
    var pr = (ctx.probs || []).filter(function (e) { return inRange(e.date, from, to); }), byR = {};
    pr.forEach(function (e) { var r = L().reasonOf(e.reason); byR[r.id] = (byR[r.id] || 0) + 1; });
    var probTop = Object.keys(byR).map(function (k) { return { id: k, label: L().reasonLabel(k), n: byR[k], pct: Math.round(byR[k] / pr.length * 100) }; })
      .sort(function (a, b) { return b.n - a.n || (a.label < b.label ? -1 : 1); });

    // ลา / ขาด / สาย — จากช่องของตารางกะ
    var a = days.length ? days[0].date : '', b = days.length ? days[days.length - 1].date : '';
    var lv = { SL: 0, PL: 0, VL: 0, AB: 0, lateTimes: 0, lateMins: 0, people: [] };
    var RP = G.RosterPeople;
    if (RP && (from || a)) {
      var f = from || a.slice(0, 8) + '01', t = to || b;
      var tl = RP.tally(ctx.overrides || {}, f, t), ls = RP.sum(ctx.late || {}, f, t), names = {};
      Object.keys(tl).forEach(function (n) { names[n] = 1; ['SL', 'PL', 'VL', 'AB'].forEach(function (k) { lv[k] += tl[n][k]; }); });
      Object.keys(ls).forEach(function (n) { names[n] = 1; lv.lateTimes += ls[n].days; lv.lateMins += ls[n].total; });
      lv.people = Object.keys(names).map(function (n) {
        var x = tl[n] || { SL: 0, PL: 0, VL: 0, AB: 0 }, y = ls[n] || { days: 0, total: 0 };
        return { name: n, SL: x.SL, PL: x.PL, VL: x.VL, AB: x.AB, late: y.days, lateMins: y.total };
      }).sort(function (p, q) { return (q.AB * 3 + q.SL + q.PL + q.late) - (p.AB * 3 + p.SL + p.PL + p.late) || (p.name < q.name ? -1 : 1); });
    }

    return {
      from: from || a, to: to || b, days: days.length, orderDays: od.length,
      orders: orders, ordersDay: od.length ? Math.round(orders / od.length) : null,
      perHour: ph.length ? r1(avg(ph)) : null, peopleDay: pp.length ? r1(avg(pp)) : null,
      ot: r1(days.reduce(function (s, d) { return s + (d.ot || 0); }, 0)), otOs: r1(days.reduce(function (s, d) { return s + (d.otOs || 0); }, 0)),
      done: done.length, missing: rows.length - done.length, late: late.length,
      onTimePct: done.length ? Math.round((done.length - late.length) / done.length * 100) : null,
      overAvg: late.length ? Math.round(late.reduce(function (s, x) { return s + x.s.over; }, 0) / late.length) : 0,
      shifts: shifts,
      escaped: esc, caught: caught, uncounted: uncounted,
      accuracy: orders ? Math.round(Math.max(0, orders - counted) / orders * 10000) / 100 : null,
      oneIn: orders && counted ? Math.round(orders / counted) : null,
      catchRate: errTotal ? Math.round(caught / errTotal * 100) : null,
      partial: unanswered.length > 0 || noOrders.length > 0 || uncounted > 0,
      unanswered: unanswered, noOrders: noOrders, errTop: errTop,
      probs: pr.length, probOpen: pr.filter(function (e) { return e.open; }).length, probTop: probTop,
      probPostponed: pr.filter(function (e) { return !e.open && e.result === 'postponed'; }).length,
      probCancelled: pr.filter(function (e) { return !e.open && e.result === 'cancelled'; }).length,
      leave: lv,
    };
  }

  /**
   * แสตมป์ความสำเร็จของทีมในเดือน ym — คิดจากของที่ทีมกรอกอยู่แล้ว ไม่มีช่องให้กรอกเพิ่ม
   * o: { ym, today (วันทำงานตอนนี้), log (ทั้งหมด), ser (series ของเดือนนั้น) }
   *   ส่งถูก 7 / 30 / 100 วัน = ไม่มีออเดอร์หลุดถึงลูกค้าติดกันกี่วัน ถึงสิ้นเดือนนั้น (TeamHome.streak ตัวเดียวกับหน้าวันนี้)
   *   วันออเดอร์สูงสุด = วันที่ออเดอร์มากที่สุดเท่าที่เคยมีอยู่ในเดือนนี้ (ต้องมีเดือนก่อนให้เทียบ · เท่ากันนับของเดิม)
   *   ปิดกะครบ · เลิกตรงเวลา (ACH_ONTIME % ขึ้นไป และปิดกะอย่างน้อย 9 ใน 10) · ไม่มีงานค้าง = ได้เมื่อจบเดือนแล้วเท่านั้น
   * คืน [{id (ชื่อรูป art/), label, got, text, tip}] — text = ได้เท่าไร / เหลืออีกเท่าไร
   */
  var ACH_ONTIME = 95;
  function stamps(o) {
    var ym = o.ym, today = o.today, log = o.log || {}, ser = o.ser || [], ended = today.slice(0, 7) > ym, out = [];
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), nm = m === 12 ? (y + 1) + '-01' : y + '-' + (m < 9 ? '0' : '') + (m + 1);
    var until = ended ? nm + '-01' : today, past = {}, best = null, before = false, open = 0;   // until = ไม่รวมวันนั้น
    for (var id in log) {
      var e = log[id];
      if (!e || typeof e !== 'object' || typeof e.date !== 'string') continue;
      if (e.date < until) past[id] = e;
      if (e.kind === 'orders' && e.orders > 0 && e.date.slice(0, 7) <= ym) {
        if (e.date.slice(0, 7) < ym) before = true;
        if (!best || e.orders > best.orders || (e.orders === best.orders && e.date < best.date)) best = e;
      }
    }
    L().openItems(log).forEach(function (e) { if (e.date < until) open++; });
    var any = ser.length > 0 && today.slice(0, 7) >= ym;
    var n = any && G.TeamHome ? G.TeamHome.streak(past, until) : 0;
    [7, 30, 100].forEach(function (k) {
      out.push({ id: 'ach-acc' + k, label: 'ส่งถูก ' + k + ' วัน', got: n >= k, text: n >= k ? 'ติดกัน ' + n + ' วัน' : any ? 'อีก ' + (k - n) + ' วัน' : '—',
        tip: 'ไม่มีออเดอร์หลุดถึงลูกค้าติดกัน ' + k + ' วัน' });
    });
    var all = 0, done = 0, ok = 0;
    ser.forEach(function (d) { d.shifts.forEach(function (s) {
      if (!s.rec && d.date >= today) return;      // กะของวันนี้ที่ยังไม่ปิด ยังไม่นับว่าขาด
      all++; if (s.rec) { done++; if (!(s.over > 0)) ok++; }
    }); });
    var pct = done ? Math.round(ok / done * 100) : null;   // ปัดแบบเดียวกับช่อง "เลิกตรงเวลา"
    out.push({ id: 'ach-closeall', label: 'ปิดกะครบ', got: ended && all > 0 && done === all, text: !all ? '—' : done === all ? 'ครบ ' + all + ' กะ' + (ended ? '' : ' ถึงตอนนี้') : 'ขาด ' + (all - done) + ' กะ',
      tip: 'กดปิดกะทุกกะที่มีคนทำงาน ทั้งเดือน' });
    out.push({ id: 'ach-ontime', label: 'เลิกตรงเวลา', got: ended && pct !== null && pct >= ACH_ONTIME && done >= all * 0.9, text: pct === null ? '—' : pct + '%' + (ended ? '' : ' ถึงตอนนี้'),
      tip: 'ไม่เลิกเกินเวลา ' + ACH_ONTIME + '% ของกะที่ปิดขึ้นไป (ปิดกะอย่างน้อย 9 ใน 10)' });
    out.push({ id: 'ach-clear', label: 'ไม่มีงานค้าง', got: ended && any && !open, text: open ? 'ค้าง ' + open + ' งาน' : any ? 'ค้าง 0' + (ended ? '' : ' ตอนนี้') : '—',
      tip: 'งานที่ลงไว้ถึงสิ้นเดือนนี้ปิดหมดแล้ว' });
    var rec = !!best && before && best.date.slice(0, 7) === ym;
    out.push({ id: 'ach-record', label: 'วันออเดอร์สูงสุด', got: rec, text: !best ? '—' : Math.round(best.orders).toLocaleString('en-US') + ' · ' + dText(best.date),
      tip: 'วันที่ออเดอร์มากที่สุดเท่าที่เคยมี อยู่ในเดือนนี้ (ต้องมีเดือนก่อนให้เทียบ)' });
    return out;
  }

  /**
   * ช่องตัวเลขเทียบช่วงก่อน — {key, label, cur, prev, diff, pct, tone, unit}
   * tone ตามความหมาย: ออเดอร์/คน/ชม. ขึ้น = ดี · OT / เลิกเกิน / ขาดลา ขึ้น = แย่ · ออเดอร์ / คน ไม่ตัดสิน
   */
  function compare(c, p) {
    p = p || {};
    var out = [];
    function row(key, label, unit, a, b, up) {
      a = a === undefined ? null : a; b = b === undefined ? null : b;
      var d = a !== null && b !== null ? (key === 'accuracy' ? Math.round((b - a) * 100) / 100 : r1(b - a)) : null;
      out.push({ key: key, label: label, unit: unit, prev: a, cur: b, diff: d,
        pct: d !== null && a ? Math.round(d / a * 100) : null,
        tone: !up || !d ? '' : (d > 0) === (up === 'good') ? 'good' : 'bad' });
    }
    row('ordersDay', 'ออเดอร์ต่อวัน', '', p.ordersDay, c.ordersDay);
    row('peopleDay', 'คนทำงานต่อวัน', '', p.peopleDay, c.peopleDay);
    row('perHour', 'ออเดอร์/คน/ชม.', '', p.perHour, c.perHour, 'good');
    row('onTimePct', 'เลิกตรงเวลา', '%', p.onTimePct, c.onTimePct, 'good');
    row('ot', 'OT รวม', 'ชม.', p.ot, c.ot, 'bad');
    row('accuracy', 'ส่งถูก', '%', p.accuracy, c.accuracy, 'good');
    row('probs', 'ออเดอร์ติดปัญหา', '', p.probs, c.probs, 'bad');
    row('absent', 'ขาดงาน (วัน)', '', p.leave ? p.leave.AB : null, c.leave ? c.leave.AB : null, 'bad');
    return out;
  }

  /**
   * วันผิดปกติของตัวเลขหนึ่ง — ห่างจากค่ากลางเกิน k เท่าของการกระจาย (median / MAD ไม่โดนวันแปลก ๆ ดึง)
   * ต้องมีอย่างน้อย 7 วัน · คืน [{date, v, mid, dir: 'high'|'low'}]
   */
  function anomalies(ser, id, k) {
    var pts = ser.map(function (d) { return { date: d.date, v: val(d, id) }; }).filter(function (p) { return p.v !== null && (id !== 'orders' || p.v > 0); });
    if (pts.length < 7) return [];
    var vs = pts.map(function (p) { return p.v; }), mid = median(vs);
    var mad = median(vs.map(function (v) { return Math.abs(v - mid); }));
    var spread = mad * 1.4826 || avg(vs.map(function (v) { return Math.abs(v - mid); })) || 0;
    if (!spread) return [];
    return pts.filter(function (p) { return Math.abs(p.v - mid) / spread > (k || 2.5); })
      .map(function (p) { return { date: p.date, v: p.v, mid: r1(mid), dir: p.v > mid ? 'high' : 'low' }; });
  }

  /**
   * ออเดอร์เยอะแล้วเลิกช้าไหม — แบ่งวันที่ทุกกะกดแล้วด้วยค่ากลางของออเดอร์
   * คืน {cut, hi:{days, late, dates}, lo:{days, late}} · วันไม่ถึง 6 หรือไม่มีวันเลิกช้า = null
   */
  function loadSplit(ser) {
    var ds = ser.filter(function (d) { return d.done && d.orders > 0; });
    if (ds.length < 6 || !ds.some(function (d) { return d.late; })) return null;
    var cut = median(ds.map(function (d) { return d.orders; }));
    var hi = ds.filter(function (d) { return d.orders > cut; }), lo = ds.filter(function (d) { return d.orders <= cut; });
    if (!hi.length || !lo.length) return null;
    return { cut: Math.round(cut),
      hi: { days: hi.length, late: hi.filter(function (d) { return d.late; }).length, dates: hi.map(function (d) { return d.date; }) },
      lo: { days: lo.length, late: lo.filter(function (d) { return d.late; }).length } };
  }

  /** เดือนที่ยังไม่จบ — ถ้าเป็นแบบนี้ต่อ ทั้งเดือนจะได้ออเดอร์ราวเท่าไร (null = เดือนจบแล้ว / ข้อมูลน้อยไป) */
  function project(st, ym, today) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), last = new Date(y, m, 0).getDate();
    if (!today || today.slice(0, 7) !== ym || st.orderDays < 5) return null;
    var gone = +today.slice(8, 10);
    if (gone >= last) return null;
    // วันทำงานต่อวันปฏิทินที่ผ่านมา × วันที่เหลือ — เดือนนี้หยุดกี่วันก็คิดตามนั้น
    var rate = st.orderDays / gone;
    return Math.round(st.orders + st.ordersDay * rate * (last - gone));
  }

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function dText(d) { return +d.slice(8, 10) + ' ' + MON[+d.slice(5, 7) - 1]; }
  function n0(v) { return Math.round(v).toLocaleString('en-US'); }

  /**
   * ข้อสังเกตอัตโนมัติ (คิดตามกฎ ไม่ได้เดา) — สำคัญสุดก่อน ไม่เกิน max ข้อ
   * [{id, tone: 'good'|'bad'|'info', text, date?, hl?: [วันที่] (ไฮไลต์บนกราฟ), metric?}]
   * กดข้อไหน หน้าเลือกวัน / ไฮไลต์วัน / เปลี่ยนตัวเลขของกราฟให้
   */
  function insights(ser, st, prev, ctx, max) {
    ctx = ctx || {};
    var out = [];
    var ls = loadSplit(ser.filter(function (d) { return inRange(d.date, st.from, st.to); }));
    if (ls) {
      var hp = ls.hi.late / ls.hi.days, lp = ls.lo.late / ls.lo.days;
      if (hp - lp >= 0.3) out.push({ id: 'load', tone: 'bad', w: 90, metric: 'orders', hl: ls.hi.dates,
        text: 'วันที่ออเดอร์เกิน ' + n0(ls.cut) + ' เลิกช้า ' + ls.hi.late + ' ใน ' + ls.hi.days + ' วัน · วันที่น้อยกว่าเลิกช้า ' + ls.lo.late + ' ใน ' + ls.lo.days + ' วัน — วันงานหนักคนไม่พอ' });
    }
    var cur = ser.filter(function (d) { return inRange(d.date, st.from, st.to); });
    anomalies(cur, 'perHour').filter(function (a) { return a.dir === 'low'; }).slice(0, 2).forEach(function (a) {
      out.push({ id: 'anom-' + a.date, tone: 'bad', w: 80, date: a.date, metric: 'perHour',
        text: dText(a.date) + ' ออเดอร์/คน/ชม. ต่ำผิดปกติ ' + a.v + ' (ปกติราว ' + a.mid + ') — ' + (ctx.notes && ctx.notes[a.date] ? '📌 ' + ctx.notes[a.date] : 'กดดูว่าวันนั้นเกิดอะไร') });
    });
    var worst = st.shifts.filter(function (s) { return s.late >= 2; }).sort(function (a, b) { return b.late / b.done - a.late / a.done; })[0];
    if (worst) out.push({ id: 'shift', tone: 'bad', w: 70, hl: worst.lateDates, metric: 'orders',
      text: worst.name + ' เลิกเกินเวลา ' + worst.late + ' ใน ' + worst.done + ' วัน เฉลี่ยเกิน ' + worst.overAvg + ' นาที' });
    if (prev && prev.perHour && st.perHour) {
      var pc = Math.round((st.perHour - prev.perHour) / prev.perHour * 100);
      if (Math.abs(pc) >= 5) out.push({ id: 'perHour', tone: pc > 0 ? 'good' : 'bad', w: 60, metric: 'perHour',
        text: 'ออเดอร์/คน/ชม. ' + (pc > 0 ? 'ดีขึ้น ' : 'ลดลง ') + Math.abs(pc) + '% จากช่วงเดียวกันเดือนก่อน (' + prev.perHour + ' → ' + st.perHour + ')' });
    }
    if (st.accuracy !== null && (st.escaped || st.caught)) {
      var top = st.errTop[0];
      out.push({ id: 'acc', tone: st.accuracy >= 99.5 ? 'good' : 'bad', w: 55,
        text: 'ส่งถูก ' + st.accuracy + '%' + (st.partial ? '*' : '') + ' · หลุดถึงลูกค้า ' + st.escaped + ' · จับได้ก่อนส่ง ' + st.caught +
          (top && top.id !== 'unknown' ? ' · ผิดส่วนใหญ่เพราะ ' + top.label + ' (' + top.pct + '%)' : '') });
    }
    var hi = cur.filter(function (d) { return d.orders > 0; }).sort(function (a, b) { return b.orders - a.orders; })[0];
    if (hi && st.ordersDay) {
      var up = Math.round((hi.orders - st.ordersDay) / st.ordersDay * 100);
      if (up >= 15) out.push({ id: 'peak', tone: 'info', w: 50, date: hi.date, metric: 'orders',
        text: 'วันออเดอร์มากสุด ' + dText(hi.date) + ' · ' + n0(hi.orders) + ' (+' + up + '% จากเฉลี่ย)' + (hi.late ? ' · เลิกเกินเวลา' : ' · ยังเลิกทัน') });
    }
    var ot = ctx.ot;
    if (ot && ot.over && ot.over.length) out.push({ id: 'ot36', tone: 'bad', w: 85, metric: 'ot',
      text: 'OT เกิน ' + L().OT_WEEK_MAX + ' ชม./สัปดาห์ (กฎหมายแรงงาน): ' + ot.over.join(', ') });
    else if (ot && ot.top3 >= 50) out.push({ id: 'ot3', tone: 'info', w: 40, metric: 'ot',
      text: 'OT กระจุก — 3 คนแรกทำ ' + ot.top3 + '% ของ OT รายคนทั้งหมด' });
    if (st.probs && st.probTop.length) out.push({ id: 'prob', tone: st.probOpen ? 'bad' : 'info', w: 45,
      text: 'ออเดอร์ติดปัญหา ' + st.probs + ' · ส่วนใหญ่เพราะ ' + st.probTop[0].label + ' (' + st.probTop[0].pct + '%)' + (st.probOpen ? ' · ยังค้าง ' + st.probOpen : '') +
        (st.probPostponed ? ' · เลื่อนส่ง ' + st.probPostponed : '') + (st.probCancelled ? ' · ยกเลิก ' + st.probCancelled : '') });
    return out.sort(function (a, b) { return b.w - a.w; }).slice(0, max || 6);
  }

  /** ช่องที่ข้อมูลยังไม่ครบในช่วง — [{key, text, date?}] กดแล้วพาไปเติม */
  function gaps(st, ser) {
    var out = [];
    if (st.noOrders.length) out.push({ key: 'orders', date: st.noOrders[0], text: st.noOrders.length + ' วันไม่ได้กรอกออเดอร์ (' + st.noOrders.slice(0, 3).map(dText).join(', ') + (st.noOrders.length > 3 ? '…' : '') + ')' });
    var miss = [];
    ser.forEach(function (d) { if (inRange(d.date, st.from, st.to)) d.shifts.forEach(function (s) { if (!s.rec) miss.push({ date: d.date, name: s.name }); }); });
    if (miss.length) out.push({ key: 'done', date: miss[0].date, text: miss.length + ' กะไม่ได้กด งานเสร็จ (' + miss.slice(0, 3).map(function (x) { return dText(x.date) + ' ' + x.name; }).join(', ') + (miss.length > 3 ? '…' : '') + ')' });
    if (st.unanswered.length) out.push({ key: 'errq', date: st.unanswered[0].date, text: st.unanswered.length + ' กะยังไม่ตอบ "จับได้ว่าหยิบผิดไหม"' });
    if (st.uncounted) out.push({ key: 'uncounted', text: 'หลุดถึงลูกค้า ' + st.uncounted + ' ออเดอร์อยู่ในวันที่ไม่มียอดออเดอร์ — ยังไม่นับในส่งถูก' });
    return out;
  }

  G.ShiftReport = {
    METRICS: METRICS, metric: metric, noteId: noteId, repId: repId, noteOf: noteOf, repOf: repOf, notes: notes,
    series: series, val: val, stats: stats, stamps: stamps, ACH_ONTIME: ACH_ONTIME, compare: compare, anomalies: anomalies, loadSplit: loadSplit,
    project: project, insights: insights, gaps: gaps, median: median, dText: dText,
  };
})(typeof window !== 'undefined' ? window : globalThis);
