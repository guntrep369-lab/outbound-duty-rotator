/**
 * @file roster-week.js — รูปตารางกะทีละสัปดาห์ ไว้ส่ง HR ใน LINE
 *
 * model() คิดว่ารูปมีอะไร (ใช้กฎช่องจาก roster-calc.js ชุดเดียวกับหน้าจอ) — เทสต์ได้โดยไม่ต้องมีเบราว์เซอร์
 * draw()  วาด model ลง canvas พื้นขาวเสมอ ไม่ตามโหมดมืด
 *
 * ช่วงวันต้องอยู่ในคาบเดียว — ข้ามคาบแล้วกลุ่มสลับกะ ตารางจะอ่านยาก จึงตัดให้อยู่ในคาบที่วันแรกอยู่
 * รูปไม่แสดงวันโปรฯ กับมาสาย / OT เพราะ HR ใช้ดูว่าใครเข้ากะไหน หยุดวันไหน ลาวันไหน
 *
 * ต้องโหลด wms-shifts.js, roster-people.js, roster-calc.js ก่อน · เปิดเป็น window.RosterWeek
 */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;
  var DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var FONT = "'Inter','Noto Sans Thai',sans-serif";

  /** สัปดาห์ของคาบ — ก้อนละ 7 วันนับจากวันเริ่มคาบ ก้อนสุดท้ายจบที่วันสุดท้ายของคาบ */
  function weeks(p, sp) {
    var RC = G.RosterCalc, e = RC.perEnd(p, sp), out = [];
    for (var s = p.start; s <= e; s = RC.addD(s, 7)) { var t = RC.addD(s, 6); out.push({ from: s, to: t > e ? e : t }); }
    return out;
  }

  /** "6–12 ธ.ค. 2569" · เดือนต่างกัน "29 พ.ย. – 5 ธ.ค. 2569" */
  function rangeText(from, to) {
    var RC = G.RosterCalc, a = RC.pd(from), b = RC.pd(to), y = ' ' + (b.getFullYear() + 543);
    if (from === to) return a.getDate() + ' ' + MON[a.getMonth()] + y;
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return a.getDate() + '–' + b.getDate() + ' ' + MON[b.getMonth()] + y;
    return a.getDate() + ' ' + MON[a.getMonth()] + ' – ' + b.getDate() + ' ' + MON[b.getMonth()] + y;
  }

  /**
   * ข้อมูลของรูป from..to — data = ข้อมูลตารางกะทั้งชุด (employees, outsource, periods, holidays,
   * extraPro, overrides, late, ot, osExtra, shiftDefs) · คืน null ถ้าวันแรกไม่อยู่ในคาบไหน
   */
  function model(data, from, to) {
    var RC = G.RosterCalc, RP = G.RosterPeople, SH = G.WmsShifts;
    if (to < from) { var x = from; from = to; to = x; }
    var sp = RC.sorted(data.periods), i = -1;
    for (var k = 0; k < sp.length; k++) if (sp[k].start <= from && from <= RC.perEnd(sp[k], sp)) i = k;
    if (i < 0) return null;
    var p = sp[i], endS = RC.perEnd(p, sp);
    if (to > endS) to = endS;
    var dates = [];
    for (var c = from; c <= to; c = RC.addD(c, 1)) dates.push(c);
    var def = SH.at(data.shiftDefs, p.start), hols = data.holidays || [], lastT = RC.lastOf(def);
    var days = dates.map(function (d) {
      return { d: d, dow: RC.pd(d).getDay(), date: RC.pd(d).getDate(), mon: RC.pd(d).getMonth(),
        hol: RC.isHol(hols, d), holName: RC.holName(hols, d), last: !!lastT && d === endS };
    });
    var sections = SH.IDS.map(function (id) {
      var g = RC.groupOf(p, id), sh = def.shifts[id];
      var rowsOf = function (list, isOS) {
        return (list || []).filter(function (x) { return dates.some(function (d) { return RP.at(x, d).group === g; }); })
          .map(function (x) {
            var offs = [], cells = dates.map(function (d) {
              var cl = RC.cell(data, x, d, id, endS, def, g, isOS);
              if (!cl.out && offs.indexOf(cl.dayOff) < 0) offs.push(cl.dayOff);
              return cl;
            });
            return { name: x.name, nick: x.nick || '', os: isOS, off: offs.map(function (o) { return o >= 0 ? DOW[o] : '-'; }).join('→'), cells: cells };
          });
      };
      var rows = rowsOf(data.employees, false).concat(rowsOf(data.outsource, true));
      var ox = dates.map(function (d) { var e = (data.osExtra || {})[d + '|' + id]; return e && typeof e.req === 'number' ? e.req : null; });
      return {
        id: id, name: sh.name, time: SH.timeText(sh), group: g, rows: rows,
        ox: ox.some(function (v) { return v !== null; }) ? ox : null,
        work: dates.map(function (d, j) { return rows.filter(function (r) { return !r.cells[j].out && r.cells[j].work; }).length; }),
      };
    });
    return { from: from, to: to, range: rangeText(from, to), period: i + 1, perStart: p.start, perEnd: endS,
      perText: rangeText(p.start, endS), lastT: lastT, days: days, sections: sections };
  }

  /* สีช่อง [พื้น, ตัวอักษร, กรอบ] — ตรงกับ roster-table.css · วันโปรฯ วาดเป็นช่องทำงานธรรมดา */
  var COL = {
    cW: ['#FFFFFF', '#374151'], cP: ['#FFFFFF', '#374151'], cH: ['#FEF2F2', '#DC2626'], cL: ['#F5F3FF', '#6D28D9'],
    cOH: ['#FEE2E2', '#991B1B', '#F87171'], cOW: ['#F0FDF4', '#166534', '#4ADE80'],
    cSL: ['#FFEDD5', '#C2410C', '#FB923C'], cPL: ['#DBEAFE', '#1D4ED8', '#60A5FA'],
    cVL: ['#CCFBF1', '#0F766E', '#2DD4BF'], cAB: ['#FCE7F3', '#BE185D', '#EC4899'],
  };
  var INK = { text: '#0F172A', muted: '#64748B', faint: '#94A3B8', line: '#E2E8F0', head: '#F8FAFC', os: '#065F46', osBg: '#F0FDF9' };
  var BAR = { morning: '#92400E', evening: '#4C1D95' };

  /** วาด model ลง canvas — opt.at = ข้อความเวลาที่ทำรูป · opt.scale (ตั้งต้น 2 ให้คมบนมือถือ) */
  function draw(m, opt) {
    opt = opt || {};
    var S = opt.scale || 2, P = 20, NW = 196, OW = 48, DW = 64, RH = 30, n = m.days.length;
    var W = Math.max(560, P * 2 + NW + OW + n * DW), X0 = P, XD = P + NW + OW, H0 = 4000;
    var big = document.createElement('canvas');
    big.width = W * S; big.height = H0 * S;
    var c = big.getContext('2d');
    c.scale(S, S);
    c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, W, H0);
    c.textBaseline = 'middle';
    var font = function (px, w) { return (w || 400) + ' ' + px + 'px ' + FONT; };
    var txt = function (s, x, y, px, w, color, align) {
      c.font = font(px, w); c.fillStyle = color || INK.text; c.textAlign = align || 'left'; c.fillText(String(s), x, y);
      return c.measureText(String(s)).width;
    };
    var fit = function (s, max, px, w) {
      c.font = font(px, w);
      var t = String(s || '');
      if (c.measureText(t).width <= max) return t;
      while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1);
      return t + '…';
    };
    var rect = function (x, y, w, h, fill) { c.fillStyle = fill; c.fillRect(x, y, w, h); };
    var grid = function (y, h) {   // เส้นตารางของแถวหนึ่ง
      c.strokeStyle = INK.line; c.lineWidth = 1;
      c.strokeRect(X0 + 0.5, y + 0.5, W - P * 2 - 1, h);
      for (var j = 0; j <= n; j++) { var x = XD + j * DW + 0.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h); c.stroke(); }
      c.beginPath(); c.moveTo(X0 + NW + 0.5, y); c.lineTo(X0 + NW + 0.5, y + h); c.stroke();
    };
    var hatch = function (x, y, w, h) {
      rect(x, y, w, h, '#F1F5F9');
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      c.strokeStyle = '#E2E8F0'; c.lineWidth = 2;
      for (var k = -h; k < w; k += 7) { c.beginPath(); c.moveTo(x + k, y + h); c.lineTo(x + k + h, y); c.stroke(); }
      c.restore();
    };

    var y = P + 12;
    txt('ตารางกะ · ' + m.range, X0, y, 22, 700);
    y += 26;
    txt('คาบที่ ' + m.period + ' · ' + m.perText, X0, y, 12, 400, INK.muted);
    y += 22;

    // หัววัน — ใช้ร่วมกันทุกกะ
    var HH = 40;
    rect(X0, y, W - P * 2, HH, INK.head);
    txt('ชื่อ', X0 + 10, y + HH / 2, 12, 600, INK.muted);
    txt('หยุด', X0 + NW + OW / 2, y + HH / 2, 12, 600, INK.muted, 'center');
    m.days.forEach(function (d, j) {
      var x = XD + j * DW, cx = x + DW / 2, we = d.dow === 0 || d.dow === 6;
      if (d.hol) rect(x, y, DW, HH, '#FEF2F2');
      txt(DOW[d.dow], cx, y + 12, 11, 600, d.hol ? '#DC2626' : we ? '#DC2626' : INK.muted, 'center');
      txt(d.date + ' ' + MON[d.mon], cx, y + 28, 12, 700, d.hol ? '#DC2626' : INK.text, 'center');
    });
    grid(y, HH);
    y += HH + 8;

    var seen = {};
    m.sections.forEach(function (s) {
      var BHH = 30;
      rect(X0, y, W - P * 2, BHH, BAR[s.id] || '#334155');
      txt(fit(s.name + ' ' + s.time + ' · กลุ่ม ' + s.group + ' · ' + s.rows.length + ' คน', W - P * 2 - 20, 13, 700), X0 + 10, y + BHH / 2, 13, 700, '#FFFFFF');
      y += BHH;
      if (!s.rows.length) {
        grid(y, RH); txt('ไม่มีคน', X0 + 10, y + RH / 2, 12, 400, INK.faint); y += RH;
      }
      s.rows.forEach(function (r) {
        if (r.os) rect(X0, y, NW + OW, RH, INK.osBg);
        var nx = X0 + 10;
        if (r.os) { txt('OS', nx, y + RH / 2, 10, 700, INK.os); nx += 22; }
        var nick = r.nick ? ' (' + r.nick + ')' : '';
        var nm = fit(r.name, NW - (nx - X0) - 10 - (nick ? Math.min(70, nick.length * 7) : 0), 13, 500);
        var w1 = txt(nm, nx, y + RH / 2, 13, 500, INK.text);
        if (nick) txt(fit(nick, NW - (nx - X0) - w1 - 12, 11, 400), nx + w1 + 2, y + RH / 2, 11, 400, INK.muted);
        txt(r.off, X0 + NW + OW / 2, y + RH / 2, 12, 400, INK.muted, 'center');
        r.cells.forEach(function (cl, j) {
          var x = XD + j * DW;
          if (cl.out) { hatch(x + 1, y + 1, DW - 1, RH - 1); seen.out = true; return; }
          var col = COL[cl.cls] || COL.cW;
          seen[cl.cls === 'cP' ? 'cW' : cl.cls] = true;
          rect(x + 1, y + 1, DW - 1, RH - 1, col[0]);
          if (col[2]) { c.strokeStyle = col[2]; c.lineWidth = 2; c.strokeRect(x + 3, y + 3, DW - 5, RH - 5); }
          var bold = cl.cls !== 'cW' && cl.cls !== 'cP';
          txt(cl.label, x + DW / 2, y + RH / 2, cl.label.length > 3 ? 11 : 13, bold ? 700 : 400, col[1], 'center');
        });
        grid(y, RH);
        y += RH;
      });
      if (s.ox) {
        rect(X0, y, W - P * 2, RH, '#F7FFFE');
        txt('OS เสริม (ขอ คน)', X0 + 10, y + RH / 2, 12, 600, INK.os);
        s.ox.forEach(function (v, j) { txt(v === null ? '·' : v, XD + j * DW + DW / 2, y + RH / 2, 13, v === null ? 400 : 700, v === null ? INK.faint : INK.os, 'center'); });
        grid(y, RH);
        y += RH;
      }
      y += 12;
    });

    // คำอธิบาย — เฉพาะแบบที่มีในรูป
    var LEG = [['cW', 'W', 'ทำงาน'], ['cH', 'H', 'หยุด'], ['cL', m.lastT || '10-19', 'วันสุดท้ายคาบ'],
      ['cOW', 'W', 'เปลี่ยนเป็นทำงาน'], ['cOH', 'H', 'เปลี่ยนเป็นหยุด'],
      ['cSL', 'ลป', 'ลาป่วย'], ['cPL', 'ลก', 'ลากิจ'], ['cVL', 'ลพ', 'พักร้อน'], ['cAB', 'ขาด', 'ขาดงาน'], ['out', '', 'อยู่อีกกลุ่ม']];
    var lx = X0;
    y += 4;
    LEG.filter(function (l) { return seen[l[0]]; }).forEach(function (l) {
      c.font = font(11, 400);
      var w = 30 + 6 + c.measureText(l[2]).width + 16;
      if (lx + w > W - P) { lx = X0; y += 24; }
      if (l[0] === 'out') hatch(lx, y - 9, 30, 18);
      else {
        var col = COL[l[0]];
        rect(lx, y - 9, 30, 18, col[0]);
        c.strokeStyle = col[2] || INK.line; c.lineWidth = col[2] ? 2 : 1; c.strokeRect(lx + 0.5, y - 8.5, 29, 17);
        txt(l[1], lx + 15, y, l[1].length > 3 ? 9 : 10, 700, col[1], 'center');
      }
      txt(l[2], lx + 36, y, 11, 400, INK.muted);
      lx += w;
    });
    y += 22;
    var hl = m.days.filter(function (d) { return d.hol; });
    if (hl.length) {
      txt(fit('วันหยุดพิเศษ: ' + hl.map(function (d) { return d.date + ' ' + MON[d.mon] + ' ' + d.holName; }).join(' · '), W - P * 2, 11, 600), X0, y, 11, 600, '#DC2626');
      y += 20;
    }
    c.fillStyle = INK.line; c.fillRect(X0, y, W - P * 2, 1);
    y += 14;
    txt('WMS · ตารางกะ', X0, y, 11, 400, INK.faint);
    if (opt.at) txt('ทำรูปเมื่อ ' + opt.at, W - P, y, 11, 400, INK.faint, 'right');
    y += 18;

    var out = document.createElement('canvas');
    out.width = W * S; out.height = Math.ceil(y * S);
    out.getContext('2d').drawImage(big, 0, 0);
    return out;
  }

  G.RosterWeek = { FONT: FONT, weeks: weeks, rangeText: rangeText, model: model, draw: draw };
})();
