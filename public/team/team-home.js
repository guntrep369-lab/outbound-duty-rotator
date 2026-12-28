/**
 * @file team-home.js — หน้า "วันนี้" ของพนักงาน (บัญชีพนักงาน): สั้น ๆ เห็นแค่ที่ต้องทำ / ที่เปลี่ยนวันของตัวเอง
 *
 * ทุกฟังก์ชันคิดอย่างเดียว ไม่บันทึกอะไร — ข้อมูลตารางกะชุดเดียวกับหน้าตารางกะ / สมุดกะ (wms:team:roster)
 *   myDay(R, emp, now)  วันของฉัน: กะไหน กับใคร ลาไหม · กะอื่นวันนี้ (บรรทัดเดียว) · ออเดอร์วันนี้
 *   todo(o)             รายการ "ต้องทำวันนี้" — ปิดกะ · ลง OT (+ OT เมื่อวานที่ลืมตอบ) · ลงยอดออเดอร์ · เติมน้ำมัน · เปิดรับเตือน (+แต้มถ้าเปิดร้าน)
 *   next(R, emp, day, now)  พรุ่งนี้ (หรือวันนี้ ถ้าตอนนี้ยังเป็นกะของเมื่อวาน) เข้ากะไหน กับใคร
 *   week(R, emp, day)   สัปดาห์ของฉัน จ.–อา. — ชื่อกะสั้น / หยุด / ลา · วันโปร / วันหยุด / กิจกรรม
 *   streak(log, today) · milestone(n)  ข่าวดี "ทีมส่งถูกติดกัน N วัน" เฉพาะวันที่ครบ 7 / 14 / 30 / 60 …
 *
 * วันทำงาน: หลังเที่ยงคืนก่อนกะแรกเข้ายังเป็นกะสุดท้ายของเมื่อวาน (WmsShifts.now) — แต่ถ้าเมื่อวานฉันไม่ได้เข้ากะ
 * ใช้วันนี้เลย (คนกะเช้าเปิดแอปตอน 6 โมงเห็นกะเช้าของวันนี้)
 *
 * ต้องโหลด wms-shifts.js roster-people.js roster-calc.js team-today.js ก่อน · แต้มใช้ skill/pts.js (ไม่มีก็ไม่โชว์แต้ม)
 * เปิดเป็น window.TeamHome
 */
(function (G) {
  'use strict';

  var DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var MILES = [7, 14, 30, 60, 100, 180, 365];
  var NEAR = 60 * 60000;          // ใกล้เลิกกะ (ชั่วโมงสุดท้าย) = รายการปิดกะขึ้นสีเหลือง

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(t) { return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  function pd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addD(s, n) { var d = pd(s); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); }
  function mins(t) { var p = String(t).split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function noon(s) { var d = pd(s); d.setHours(12); return d; }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function hhmm(ms) { var t = new Date(ms); return p2(t.getHours()) + ':' + p2(t.getMinutes()); }
  function WS() { return G.WmsShifts; }
  function TD() { return G.TeamToday; }
  function RC() { return G.RosterCalc; }

  /** "อ. 23 ธ.ค." */
  function dayShort(s) { var d = pd(s); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
  /** เวลาที่เหลือ — "2 ชม. 30 นาที" · "45 นาที" · "ไม่ถึงนาที" */
  function leftText(ms) {
    var m = Math.max(0, Math.floor(ms / 60000)), h = Math.floor(m / 60);
    m = m % 60;
    return h || m ? ((h ? h + ' ชม.' : '') + (h && m ? ' ' : '') + (m ? m + ' นาที' : '')) : 'ไม่ถึงนาที';
  }
  /** "กะเช้า" → "เช้า" */
  function shortName(n) { return String(n).replace(/^กะ\s*/, '') || String(n); }
  function nickOf(p) { return TD() && TD().short ? TD().short(p) : p.nick || p.name; }

  /** เวลาเข้า / เลิกกะ (ms) — เลิกไม่เกินเวลาเข้า = ข้ามเที่ยงคืน */
  function span(defs, d, id) {
    var s = WS().shift(defs, d, id), st = mins(s.start), en = mins(s.end), base = pd(d).getTime();
    if (en <= st) en += 1440;
    return { start: base + st * 60000, end: base + en * 60000 };
  }

  /** กะของฉันวัน d จาก TeamToday.build — [{id, name, time, start, end, people}] · ลา {label} · ไม่มีคาบ */
  function dayOf(R, emp, d) {
    var t = TD().build(R, noon(d)), mine = [], lv = null;
    t.shifts.forEach(function (s) { if (s.people.some(function (p) { return p.name === emp; })) mine.push(s); });
    t.leave.forEach(function (x) { if (x.name === emp && !lv) lv = { label: x.label, shift: x.shift }; });
    return { t: t, mine: mine, leave: lv };
  }

  /**
   * วันของฉัน — {day, cal, shifts:[{id, name, time, end:'HH:MM', startMs, endMs, now, ended, with:[ชื่อเล่น], n}],
   *   leave:{label}|null, off, others:[{id, name, time, n}], orders:{orders, pieces, by}|null, first: รหัสกะแรกของวัน, noPeriod}
   * with = คนอื่นในกะเดียวกัน (พนักงานก่อน แล้ว OS) · n = คนมาทั้งกะ (นับแบบตารางกะ)
   */
  function myDay(R, emp, now) {
    R = asObj(R); now = now || new Date();
    var defs = R.shiftDefs, cal = ymd(now), c = WS().now(defs, now), day = c && c.date ? c.date : cal;
    var x = dayOf(R, emp, day);
    // หลังเที่ยงคืน: เมื่อวานฉันไม่ได้เข้ากะ (หรือลา) → ดูวันนี้เลย
    if (day < cal && !x.mine.length) { day = cal; x = dayOf(R, emp, day); }
    var t = x.t, ms = now.getTime(), def = WS().at(defs, day);
    var shifts = x.mine.map(function (s) {
      var sp = span(defs, day, s.id), ppl = s.people.filter(function (p) { return p.name !== emp; });
      ppl.sort(function (a, b) { return (a.os ? 1 : 0) - (b.os ? 1 : 0); });
      return { id: s.id, name: s.name, time: s.time, end: WS().shift(defs, day, s.id).end, startMs: sp.start, endMs: sp.end,
        now: ms >= sp.start && ms < sp.end, ended: ms >= sp.end, with: ppl.map(nickOf), n: s.total || s.people.length };
    });
    var others = t.shifts.filter(function (s) { return !x.mine.some(function (m) { return m.id === s.id; }); })
      .map(function (s) { return { id: s.id, name: s.name, time: s.time, n: s.total || s.people.length, people: s.people.map(nickOf) }; });
    return { day: day, cal: cal, shifts: shifts, leave: shifts.length ? null : x.leave, off: !shifts.length && !x.leave,
      others: others, orders: t.orders.today, first: def.order[0], noPeriod: t.noPeriod, t: t };
  }

  /** แต้มของช่องนี้ — ได้แล้ว (pts ของฉัน) / ยังได้ (ค่าตั้ง) / 0 · day = วันของช่อง (ไม่ส่ง = วันทำงาน) */
  function slotPts(o, id, k, due, day) {
    var A = o.A, P = G.TeamPts;
    if (!A || !P) return { got: 0, can: 0 };
    var ev = (o.evs || []).filter(function (s) { return s.id === id && s.p === o.emp; })[0];
    if (ev) return { got: ev.pts > 0 ? ev.pts : 0, can: 0, late: ev.why === 'late' };
    day = day || o.my.day;
    var ok = A.on && A.start && day >= A.start && !o.full && o.now.getTime() <= due;
    return { got: 0, can: ok ? A[k] || 0 : 0 };
  }

  /**
   * รายการต้องทำวันนี้ — {rows, left, earned, allDone}
   * @param o {R, emp, now, my: myDay(…), A: cfg.auto ถ้าเข้าร่วมร้านแลกแต้ม (ไม่งั้น null = ไม่โชว์แต้ม),
   *           evs: แต้มลงข้อมูลของฉัน (TeamPts.events กรองแล้ว), full: เต็มเพดานเดือนนี้,
   *           fuel: {done, hint}|null (เป็นเวรเติมน้ำมันวันนี้), rm: ชวนเปิดรับเตือนปิดกะ,
   *           pick: {n}|null (🚚 ส่งมอบด่วนที่รูปยังค้างในมือถือเครื่องนี้ — ขึ้นบนสุดจนส่งครบ)}
   * rows: [{k, ic, label, hint, pts (ยังได้), got (ได้แล้ว), late, done, due, href}] — ยังไม่เสร็จก่อน เสร็จแล้วจมลงล่าง
   *   แถว OT มี day (วันของ OT) · y = OT เมื่อวาน · sh = กะที่ OT นับ · none = โชว์ปุ่ม "ไม่มี" ในแถว (กดทีเดียวจบ)
   *   OT เมื่อวาน: เมื่อวานเข้ากะ ยังไม่ตอบ → ขึ้นบนสุด จนตอบ / เลยเวลาได้แต้ม (TeamPts.otDue · ร้านปิดขึ้นทั้งวัน)
   *   ปุ่ม "ไม่มี" ของวันนี้ขึ้นชั่วโมงสุดท้ายของกะ (ก่อนนั้นยังไม่รู้ว่าจะมี OT ไหม)
   * left = ยังไม่เสร็จ (ไม่นับชวนเปิดเตือน) · earned = แต้มลงข้อมูลที่ได้วันนี้
   * allDone = งานของวันเสร็จหมด (ชวนเปิดเตือนไม่นับ — เครื่องที่เปิดไม่ได้จะได้ไม่ค้างตลอด)
   */
  function todo(o) {
    var R = asObj(o.R), my = o.my, d = my.day, log = asObj(R.shiftLog), ms = o.now.getTime(), defs = R.shiftDefs;
    var A = o.A, P = G.TeamPts, rows = [], emp = o.emp;
    var po0 = { A: A, evs: o.evs, emp: emp, my: my, now: o.now, full: o.full };
    function otOf(day) {
      var a = log['otans-' + day + '-' + emp], h = Number(asObj(R.ot)[day + '|' + emp]) || 0;
      return { done: !!(a && a.kind === 'otans') || h > 0, h: a && typeof a.h === 'number' ? a.h : h };
    }
    // 🚚 ส่งมอบด่วนที่รูปยังอยู่ในเครื่องนี้ — ส่งขึ้นครบถึงได้แต้ม และหลักฐานไม่หายถ้ามือถือหาย · เปิดหน้าส่งมอบแล้วแอปส่งเอง
    if (o.pick && o.pick.n > 0) rows.push({ k: 'pick', ic: '📷', label: 'ส่งรูปส่งมอบด่วน ' + o.pick.n + ' คัน', hint: 'รูปยังอยู่ในมือถือนี้ · กดแล้วแอปส่งเอง',
      pts: A && A.on && A.pick > 0 && !o.full ? A.pick * o.pick.n : 0, got: 0, late: false, done: false, due: true, href: 'pickup/' });
    // OT เมื่อวานที่ยังไม่ตอบ — ลืมกดวันเดียวยังตามกดได้แต้ม
    var y = addD(d, -1), ym = dayOf(R, emp, y).mine, yo = ym.length ? otOf(y) : null;
    if (yo && !yo.done) {
      var ydue = P && A ? P.otDue(A, defs, y) : Infinity, py = slotPts(po0, 'ot|' + y + '|' + emp, 'ot', ydue, y);
      if (ms <= ydue) rows.push({ k: 'ot', y: true, day: y, sh: ym[ym.length - 1].id, ic: '⏱', label: 'ลง OT เมื่อวาน', hint: dayShort(y) + ' · ยังไม่ได้ตอบ',
        pts: py.can, got: 0, late: false, done: false, due: true, none: true, href: 'shiftlog/#ot' });
    }
    my.shifts.forEach(function (s) {
      var e = log['done-' + d + '-' + s.id], done = !!(e && e.kind === 'done'), due = P && A ? P.closeDue(A, defs, d, s.id) : s.endMs;
      var pt = slotPts({ A: A, evs: o.evs, emp: emp, my: my, now: o.now, full: o.full }, 'close|' + d + '|' + s.id, 'close', due);
      var mine = done && (e.acc === emp || (!e.acc && pt.got));
      var hint = done ? (mine ? 'ปิดแล้ว ' + (e.time || '') : (e.by || 'มีคน') + ' ปิดแล้ว ' + (e.time || ''))
        : ms >= s.endMs ? 'เลยเวลาเลิกแล้ว' + (pt.can ? ' · ได้แต้มถึง ' + hhmm(due) : '')
        : 'หลัง ' + s.end + ' · อีก ' + leftText(s.endMs - ms);
      rows.push({ k: 'close', sh: s.id, ic: '🏁', label: 'ปิด' + s.name, hint: hint.trim(), pts: done ? 0 : pt.can, got: pt.got, late: pt.late,
        done: done, due: !done && ms >= s.endMs - NEAR, href: 'shiftlog/' });
    });
    if (my.shifts.length) {
      var dd = P && A ? P.dayDue(A, defs, d) : 0, last = my.shifts[my.shifts.length - 1];
      var ot = otOf(d), otDone = ot.done, h = ot.h;
      var po = slotPts(po0, 'ot|' + d + '|' + emp, 'ot', P && A ? P.otDue(A, defs, d) : 0);
      rows.push({ k: 'ot', day: d, sh: last.id, ic: '⏱', label: 'ลง OT วันนี้', hint: otDone ? 'ตอบแล้ว · ' + (h > 0 ? h + ' ชม.' : 'ไม่มี OT') : 'ไม่มีก็กด ไม่มี',
        pts: otDone ? 0 : po.can, got: po.got, late: po.late, done: otDone, due: !otDone && ms >= last.endMs, none: !otDone && ms >= last.endMs - NEAR, href: 'shiftlog/#ot' });
      // ยอดออเดอร์ — กะแรกของวันกรอก (หลังรอบ cutoff สุดท้าย) · คนอื่นลงแล้ว = เสร็จ ไม่มีแต้ม
      var fs = my.shifts.filter(function (s) { return s.id === my.first; })[0];
      if (fs) {
        var oe = log['orders-' + d], od = !!(oe && oe.kind === 'orders' && typeof oe.orders === 'number');
        var pr = slotPts({ A: A, evs: o.evs, emp: emp, my: my, now: o.now, full: o.full }, 'orders|' + d, 'orders', dd);
        var me = od && (oe.acc === emp || (!oe.acc && pr.got)), n = od ? Number(oe.orders).toLocaleString('th-TH') + ' ออเดอร์' : '';
        rows.push({ k: 'orders', ic: '📦', label: 'ลงยอดออเดอร์', hint: od ? (me ? 'ลงแล้ว · ' + n : (oe.by || 'มีคน') + ' ลงแล้ว · ' + n) : 'กรอกหลังจัดงานรอบ cutoff สุดท้าย',
          pts: od ? 0 : pr.can, got: me ? pr.got : 0, late: me && pr.late, done: od, due: !od && ms >= fs.endMs - NEAR, href: 'shiftlog/' });
        // วางไฟล์ ERP ในหน้าสรุปรายวันแล้ว แต่อีเมลยังไม่ออก
        var de = log['daily-' + d], ds = de && de.kind === 'daily' && de.erp ? (de.sent || []).length : -1;
        if (ds >= 0) rows.push({ k: 'daily', ic: '✉️', label: 'ส่งอีเมลสรุป', hint: ds ? 'ส่งแล้ว' : 'นับออเดอร์แล้ว เหลือตรวจกับกดส่ง', pts: 0, got: 0, done: ds > 0, due: !ds, href: 'daily/' });
      }
    }
    if (o.fuel) rows.push({ k: 'fuel', ic: '⛽', label: 'เติมน้ำมันรถบริษัท', hint: o.fuel.hint || '', pts: 0, got: 0, done: !!o.fuel.done, due: false, href: '#td-fuel' });
    if (o.rm) rows.push({ k: 'rm', ic: '🔔', label: 'เปิดรับเตือนปิดกะ', hint: 'ครั้งเดียวต่อเครื่อง · ถาม OT ให้ด้วย', pts: 0, got: 0, done: false, due: false, href: 'remind/' });
    var open = rows.filter(function (r) { return !r.done; }), fin = rows.filter(function (r) { return r.done; });
    var earned = 0;
    (o.evs || []).forEach(function (s) { if (s.p === emp && s.d === d) earned += s.pts; });
    var left = open.filter(function (r) { return r.k !== 'rm'; }).length;
    return { rows: open.concat(fin), left: left, earned: earned, allDone: !left && fin.length > 0 };
  }

  /**
   * วันถัดจากวันทำงาน — {date, label: 'พรุ่งนี้' | 'วันนี้', text: 'อ. 23 ธ.ค.', shift:{name, time, start, with}|null, leave, off, noPeriod}
   * label วันนี้ = ตอนนี้ยังเป็นกะของเมื่อวาน (หลังเที่ยงคืน) วันถัดไปจึงเป็นวันนี้ตามปฏิทิน
   */
  function next(R, emp, day, now) {
    R = asObj(R);
    var d = addD(day, 1), x = dayOf(R, emp, d), s = x.mine[0] || null;
    return { date: d, label: d <= ymd(now || new Date()) ? 'วันนี้' : 'พรุ่งนี้', text: dayShort(d),
      shift: s ? { name: s.name, time: s.time, start: WS().shift(R.shiftDefs, d, s.id).start,
        with: s.people.filter(function (p) { return p.name !== emp; }).sort(function (a, b) { return (a.os ? 1 : 0) - (b.os ? 1 : 0); }).map(nickOf) } : null,
      leave: s ? null : x.leave, off: !s && !x.leave, noPeriod: x.t.noPeriod };
  }

  var MARK = ['hol', 'promo', 'pro', 'event'];
  /**
   * สัปดาห์ของฉัน จันทร์–อาทิตย์ ของสัปดาห์ที่มี day — [{date, dow, dnum, label, kind: work|off|leave|none,
   *   today, past, mark: hol|promo|pro|event|'', title}] · ช่องตามกติกาเดียวกับหน้าตารางกะ (RosterCalc.cell)
   */
  function week(R, emp, day) {
    R = asObj(R);
    var rc = RC(), x = (Array.isArray(R.employees) ? R.employees : []).filter(function (p) { return p && p.name === emp; })[0];
    var dw = pd(day).getDay(), mon = addD(day, -((dw + 6) % 7)), out = [];
    for (var i = 0; i < 7; i++) {
      var d = addD(mon, i), cell = { date: d, dow: DOW[pd(d).getDay()], dnum: pd(d).getDate(), label: '–', kind: 'none',
        today: d === day, past: d < day, mark: '', title: '' };
      var pa = x ? rc.perAt(R, d) : null;
      if (pa) {
        cell.label = 'หยุด'; cell.kind = 'off';
        pa.def.order.forEach(function (id) {
          var c = rc.cell(R, x, d, id, pa.endS, pa.def, rc.groupOf(pa.p, id), false);
          if (c.out) return;
          if (c.work) { cell.label = shortName(pa.def.shifts[id].name); cell.kind = 'work'; }
          else if (c.leave && cell.kind !== 'work') { cell.label = c.label; cell.kind = 'leave'; cell.title = c.text; }
        });
      }
      var notes = rc.periodNotes ? rc.periodNotes(R, d, d).filter(function (n) { return MARK.indexOf(n.kind) >= 0; }) : [];
      if (notes.length) {
        cell.mark = MARK.filter(function (k) { return notes.some(function (n) { return n.kind === k; }); })[0];
        cell.title = (cell.title ? cell.title + ' · ' : '') + notes.map(function (n) { return n.name; }).join(' · ');
      }
      out.push(cell);
    }
    return out;
  }

  /**
   * ทีมส่งถูกติดกันกี่วัน (ถึงเมื่อวาน) — นับตั้งแต่วันถัดจากรายการหลุดถึงลูกค้าล่าสุด
   * หรือวันแรกที่เริ่มลงออเดอร์ / ตอบคำถามส่งผิด (ก่อนหน้านั้นไม่รู้ ไม่นับ) · ยังไม่เริ่ม = 0
   */
  function streak(log, today) {
    log = asObj(log);
    var start = '', esc = '';
    for (var id in log) {
      var e = log[id];
      if (!e || typeof e !== 'object' || typeof e.date !== 'string') continue;
      if ((e.kind === 'orders' || e.kind === 'errq') && (!start || e.date < start)) start = e.date;
      if (e.kind === 'err' && e.found === 'after' && e.date > esc) esc = e.date;
    }
    if (!start) return 0;
    var from = esc && addD(esc, 1) > start ? addD(esc, 1) : start;
    var n = Math.round((pd(today).getTime() - pd(from).getTime()) / 864e5);
    return n > 0 ? n : 0;
  }
  /** ครบหลักไหน — โชว์ 3 วันนับจากวันที่ครบ (7, 14, 30, 60, 100, 180, 365) · ไม่ใช่ = 0 */
  function milestone(n) {
    for (var i = MILES.length - 1; i >= 0; i--) if (n >= MILES[i] && n - MILES[i] < 3) return MILES[i];
    return 0;
  }

  /** OT ของฉันเดือน ym (ชม.) — ช่อง ot ของตารางกะ 'วัน|ชื่อ' */
  function otMonth(R, emp, ym) {
    var ots = asObj(asObj(R).ot), h = 0;
    Object.keys(ots).forEach(function (k) { var i = k.indexOf('|'); if (k.slice(0, 7) === ym && k.slice(i + 1) === emp) h += Number(ots[k]) || 0; });
    return Math.round(h * 10) / 10;
  }

  G.TeamHome = { myDay: myDay, todo: todo, next: next, week: week, streak: streak, milestone: milestone, otMonth: otMonth,
    dayShort: dayShort, leftText: leftText, shortName: shortName, MILES: MILES };
})(typeof window !== 'undefined' ? window : globalThis);
