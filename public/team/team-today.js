/**
 * @file team-today.js — หน้า "วันนี้" ของแอปทีม: เปิดแอปมาเห็นงานของวันนี้ทันที
 *
 * คิดจากข้อมูลตารางกะชุดเดียวกับหน้าตารางกะ / สมุดกะ (wms:team:roster ในเครื่อง ซิงก์กับแอปทีมแล้ว)
 * ไม่มีข้อมูลของตัวเอง ไม่บันทึกอะไร — กฎช่อง (วันหยุด ลา กลุ่ม A/B) ใช้ roster-calc.js ตัวเดียวกับหน้าตารางกะ
 *
 * build(data, now) → {
 *   date, dateText, greet, holiday,
 *   notes: {today:[{kind, name, from, to}], tomorrow:[…]}   โปร / กิจกรรม / วันสำคัญ / ท้ายคาบ (RosterCalc.periodNotes)
 *          วันนี้ไม่มีวันหยุด (ขึ้นที่ holiday อยู่แล้ว) · พรุ่งนี้ไม่ซ้ำกับที่วันนี้มีอยู่ (โปรหลายวันขึ้นครั้งเดียว)
 *   shifts: [{id, name, time, now, ended, art, staff, os, extra, extraReq, total,
 *             people:[{name, nick, os}], off:[{name, nick, os}], done:{time, by}|null}],   เรียงตามเวลาเข้า · off = หยุดวันนี้ (ไม่นับลา / ขาด)
 *   leave: [{name, nick, label, shift}]      ลา / ขาด วันนี้ (ทุกกะ)
 *   late:  [{name, nick, min, shift}]        มาสายวันนี้
 *   open:  {n, old, oldest}                  งานค้างในสมุดกะ (old = ค้างข้ามวัน)
 *   orders: {today:{orders, pieces, by}|null, yDone:{time, name}|null}  ออเดอร์วันนี้ · เมื่อวานกะสุดท้ายเสร็จกี่โมง
 * }
 * วันที่ไม่อยู่ในคาบไหนเลย (ยังไม่ได้ตั้งคาบ) → shifts มีกะแต่ไม่มีคน (staff 0) และ noPeriod = true
 *
 * ต้องโหลด wms-shifts.js roster-people.js roster-calc.js ก่อน · เปิดเป็น window.TeamToday
 */
(function (G) {
  'use strict';

  var DAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(t) { return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  function mins(s) { var p = String(s).split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

  /** "ศุกร์ 5 ธ.ค. 2569" */
  function dateText(t) { return DAY[t.getDay()] + ' ' + t.getDate() + ' ' + MON[t.getMonth()] + ' ' + (t.getFullYear() + 543); }

  /** คำทักตามเวลา — ก่อนตี 5 ยังเป็นกะดึก */
  function greet(t) {
    var h = t.getHours();
    return h < 5 ? 'ดึกแล้ว ทำงานกะดึกอยู่' : h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  }

  /** รูปประจำกะจากเวลาเข้า: เข้าก่อน 11 โมง = เช้า · ก่อน 5 โมงเย็น = บ่าย · ดึกกว่านั้น = กลางคืน */
  function art(start) { var m = mins(start); return m < 660 ? 'morning' : m < 1020 ? 'evening' : 'night'; }

  /**
   * ฉากหน้าเข้าสู่ระบบตามเวลาตอนนี้ (art/login-<ฉาก>.webp) — ให้ตรงกับรูปการ์ดกะ:
   * ตี 5 – บ่าย 3 โมงกว่า = เช้า (ช่วงกะเช้า) · 4 โมงเย็น – 1 ทุ่มกว่า = เย็น · 1 ทุ่ม – ตี 4 กว่า = กลางคืน
   */
  function scene(t) { var h = t.getHours(); return h >= 5 && h < 16 ? 'morning' : h >= 16 && h < 19 ? 'evening' : 'night'; }

  /**
   * งานค้างในสมุดกะ — แบบเดียวกับเลขบนเมนู (team-shell.js openCount) และแยกที่ค้างข้ามวัน
   * ack / done / orders ไม่ใช่งาน (ไม่มี open) จึงไม่ถูกนับอยู่แล้ว
   */
  function openOf(log, today) {
    var n = 0, old = 0, oldest = '';
    for (var id in log) {
      var e = log[id];
      if (!e || typeof e !== 'object' || !e.open || e.kind === 'ack') continue;
      n++;
      var d = typeof e.date === 'string' ? e.date : '';
      if (d && d < today) old++;
      if (d && (!oldest || d < oldest)) oldest = d;
    }
    return { n: n, old: old, oldest: oldest };
  }

  /** งานเสร็จของกะ — done-<วัน>-<กะ> ที่สมุดกะบันทึก (shiftlog.js) */
  function doneOf(log, date, id) {
    var e = log['done-' + date + '-' + id];
    return e && e.kind === 'done' && /^\d\d:\d\d$/.test(e.time) ? { time: e.time, by: e.by || '' } : null;
  }
  /** ออเดอร์ของวัน — orders-<วัน> กะเช้ากรอก */
  function ordersOf(log, date) {
    var e = log['orders-' + date];
    return e && e.kind === 'orders' && typeof e.orders === 'number'
      ? { orders: e.orders, pieces: typeof e.pieces === 'number' ? e.pieces : null, by: e.by || '' } : null;
  }

  function build(data, now) {
    var SH = G.WmsShifts, RC = G.RosterCalc;
    data = asObj(data);
    now = now || new Date();
    var today = ymd(now), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), yday = ymd(y);
    var defs = data.shiftDefs, def = SH.at(defs, today), cur = SH.now(defs, now), log = asObj(data.shiftLog);
    var pa = RC.perAt(data, today), order = def.order;
    var curIdx = cur && cur.date === today ? order.indexOf(cur.shift) : -1;
    var leave = [], late = [];

    var shifts = order.map(function (id, i) {
      var s = def.shifts[id];
      var row = { id: id, name: s.name, time: SH.timeText(s), now: i === curIdx, ended: false, art: art(s.start),
        staff: 0, os: 0, extra: 0, extraReq: false, total: 0, people: [], off: [], done: doneOf(log, today, id) };
      // กะเลยเวลาออกของตัวเองแล้ว — ไว้เตือนว่ายังไม่ได้กด 🏁 งานเสร็จ · ดูเวลาของกะนั้น ไม่ดูว่ากะถัดไปเข้าหรือยัง (กะทับเวลากันได้ เช่น 07–16 กับ 10–19)
      var startM = mins(s.start), endM = mins(s.end), nowM = now.getHours() * 60 + now.getMinutes();
      if (curIdx >= i) {
        row.ended = endM > startM && nowM >= endM;
        if (!row.ended) row.now = true;   // กะก่อนยังไม่เลิก กะถัดไปเข้าแล้ว = กำลังทำงานทั้งคู่
      }
      if (!pa) return row;
      var g = RC.groupOf(pa.p, id);
      [[data.employees, false], [data.outsource, true]].forEach(function (L) {
        (Array.isArray(L[0]) ? L[0] : []).forEach(function (x) {
          if (!x || typeof x.name !== 'string') return;
          var c = RC.cell(data, x, today, id, pa.endS, pa.def, g, L[1]);
          if (c.out) return;
          var who = { name: x.name, nick: x.nick || '', os: L[1] };
          if (c.work) {
            row.people.push(who);
            if (c.late > 0) late.push({ name: x.name, nick: who.nick, min: c.late, shift: id });
          } else if (c.leave) leave.push({ name: x.name, nick: who.nick, label: c.text, shift: id });
          else row.off.push(who);
        });
      });
      var hc = RC.headcount(data, today, id);
      if (hc) { row.staff = hc.staff; row.os = hc.os; row.extra = hc.extra; row.extraReq = hc.extraReq; row.total = hc.total; }
      return row;
    });

    // เมื่อวาน: กะสุดท้ายที่กดงานเสร็จ (ดูว่าเมื่อวานงานจบกี่โมง)
    var yDef = SH.at(defs, yday), yDone = null;
    yDef.order.forEach(function (id) { var d = doneOf(log, yday, id); if (d) yDone = { time: d.time, name: yDef.shifts[id].name }; });

    // ส่งผิด / หยิบผิดของเดือนนี้ — มีสมุดกะ (shiftlog.js) โหลดอยู่ถึงคิด · กะที่ต้องตอบ = กะที่มีคนทำงาน
    var SL = G.ShiftLog, err = null;
    if (SL && SL.errMonth) {
      var em = SL.errMonth(log, (cur ? cur.date : today).slice(0, 7), Array.isArray(defs) ? defs : [], {
        today: cur ? cur.date : today,
        worked: function (d, id) { var h = RC.headcount(data, d, id); return h ? h.total > 0 : !!doneOf(log, d, id); },
      });
      err = { accuracy: em.accuracy, oneIn: em.oneIn, escaped: em.escaped, caught: em.caught, unanswered: em.unanswered.length, partial: em.partial };
    }

    // วันนี้ / พรุ่งนี้มีอะไร — โปรบริษัท วันโปรฯ กิจกรรม วันสำคัญ วันสุดท้ายคาบ เริ่มคาบใหม่ (สลับกะ)
    var tmr = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), notes = { today: [], tomorrow: [] };
    if (RC.periodNotes) {
      notes.today = RC.periodNotes(data, today, today).filter(function (n) { return n.kind !== 'hol'; });
      var has = function (n) { return notes.today.some(function (x) { return x.kind === n.kind && x.name === n.name && x.from === n.from; }); };
      notes.tomorrow = RC.periodNotes(data, tmr, tmr).filter(function (n) { return !has(n); });
    }

    return {
      date: today, dateText: dateText(now), greet: greet(now),
      holiday: RC.holName(data.holidays, today) || '', notes: notes,
      noPeriod: !pa, shifts: shifts, leave: leave, late: late,
      open: openOf(log, today),
      orders: { today: ordersOf(log, today), yDone: yDone }, err: err,
    };
  }

  /** ชื่อที่โชว์ในการ์ด — ชื่อเล่นก่อน ไม่มีใช้ชื่อแรก (ตัดคำนำหน้า นาย / นาง / นางสาว) · OS ประจำใช้ชื่อเต็ม (มักตั้งเป็น "OS ...") */
  function short(p) {
    if (p.nick) return p.nick;
    if (p.os) return p.name;
    var n = String(p.name).replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/, '').trim();
    return n.split(/\s+/)[0] || p.name;
  }

  G.TeamToday = { build: build, short: short, dateText: dateText, greet: greet, art: art, scene: scene };
})(typeof window !== 'undefined' ? window : globalThis);
