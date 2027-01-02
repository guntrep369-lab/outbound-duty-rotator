/**
 * @file roster-week.js — รูปตารางกะทีละสัปดาห์ ไว้ส่ง HR ใน LINE
 *
 * model() คิดว่ารูปมีอะไร (ใช้กฎช่องจาก roster-calc.js ชุดเดียวกับหน้าจอ) — เทสต์ได้โดยไม่ต้องมีเบราว์เซอร์
 * draw()  วาด model ลง canvas พื้นขาวเสมอ ไม่ตามโหมดมืด
 * open()  หน้าต่างเลือกสัปดาห์ + คัดลอก / แชร์ / โหลดรูป — หน้าตารางกะกับหน้า HR เรียกตัวเดียวกัน
 *
 * แถว "ขอ OS เสริม" เป็นสีเหลืองเด่นกว่าแถวอื่น เพราะ HR ใช้ตัวเลขนี้ไปเรียกคนเสริม
 * ช่วงวันต้องอยู่ในคาบเดียว — ข้ามคาบแล้วกลุ่มสลับกะ ตารางจะอ่านยาก จึงตัดให้อยู่ในคาบที่วันแรกอยู่
 * รูปไม่แสดงมาสาย / OT เพราะ HR ใช้ดูว่าใครเข้ากะไหน หยุดวันไหน ลาวันไหน
 * ใต้ตารางมีกล่อง "สัปดาห์นี้มีอะไร" (RosterCalc.periodNotes: วันหยุด · โปรบริษัท · วันโปรฯ · กิจกรรม · วันสำคัญ)
 * หัววันที่: วันโปรฯ ตัวเลขสีส้ม · โปรบริษัทขีดชมพูใต้วันที่ — ทีมเห็นว่าวันไหนงานหนัก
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
    var def = SH.base(data.shiftDefs, p.start), hols = data.holidays || [], lastT = RC.lastOf(def);
    var days = dates.map(function (d) {
      return { d: d, dow: RC.pd(d).getDay(), date: RC.pd(d).getDate(), mon: RC.pd(d).getMonth(),
        hol: RC.isHol(hols, d), holName: RC.holName(hols, d), last: !!lastT && d === endS,
        pro: RC.isPro(d) || RC.isXP(data.extraPro, d), promo: false };
    });
    // สัปดาห์นี้มีอะไร — ไม่เอาวันสุดท้ายคาบ (ช่องในตารางบอกอยู่แล้ว) / เริ่มคาบ (รูปอยู่ในคาบเดียว)
    var notes = RC.periodNotes(data, from, to).filter(function (n) { return n.kind !== 'last' && n.kind !== 'per'; });
    notes.forEach(function (n) { if (n.kind === 'promo') days.forEach(function (x) { if (n.from <= x.d && x.d <= n.to) x.promo = true; }); });
    var sections = SH.IDS.map(function (id) {
      var g = RC.groupOf(p, id), sh = def.shifts[id];
      var rowsOf = function (list, isOS) {
        return (list || []).filter(function (x) { return dates.some(function (d) { return RP.on(x, d) && RP.at(x, d).group === g; }); })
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
      var has = ox.some(function (v) { return v !== null; });
      return {
        id: id, name: sh.name, time: SH.timeText(sh), group: g, rows: rows,
        ox: has ? ox : null, oxSum: ox.reduce(function (a, v) { return a + (v || 0); }, 0),
        work: dates.map(function (d, j) { return rows.filter(function (r) { return !r.cells[j].out && r.cells[j].work; }).length; }),
      };
    });
    return { from: from, to: to, range: rangeText(from, to), period: i + 1, perStart: p.start, perEnd: endS,
      perText: rangeText(p.start, endS), lastT: lastT, days: days, sections: sections, notes: notes,
      oxTotal: sections.reduce(function (a, s) { return a + s.oxSum; }, 0) };
  }

  /* สีช่อง [พื้น, ตัวอักษร, กรอบ] — ตรงกับ roster-table.css · วันโปรฯ วาดเป็นช่องทำงานธรรมดา */
  var COL = {
    cW: ['#FFFFFF', '#374151'], cP: ['#FFFFFF', '#374151'], cH: ['#FEF2F2', '#DC2626'], cL: ['#F5F3FF', '#6D28D9'],
    cOH: ['#FEE2E2', '#991B1B', '#F87171'], cOW: ['#F0FDF4', '#166534', '#4ADE80'],
    cSL: ['#FFEDD5', '#C2410C', '#FB923C'], cPL: ['#DBEAFE', '#1D4ED8', '#60A5FA'],
    cVL: ['#CCFBF1', '#0F766E', '#2DD4BF'], cAB: ['#FCE7F3', '#BE185D', '#EC4899'],
  };
  var INK = { text: '#0F172A', muted: '#64748B', faint: '#94A3B8', line: '#E2E8F0', head: '#F8FAFC', os: '#065F46', osBg: '#F0FDF9' };
  /* แถวขอ OS เสริม — สีเดียวกับ .osx-req ใน roster-table.css */
  var REQ = { bar: '#F59E0B', bg: '#FEF3C7', cell: '#FBBF24', ink: '#451A03', soft: '#92400E', none: '#D6A64A' };
  var BAR = { morning: '#92400E', evening: '#4C1D95' };
  /* ป้ายในกล่องสัปดาห์นี้มีอะไร [พื้น, ตัวอักษร, กรอบ, ข้อความ] — สีเดียวกับกล่องใต้ตารางกะ (.k-*) */
  var NOTE = {
    hol: ['#FEF2F2', '#DC2626', '#FCA5A5', 'วันหยุด'], promo: ['#FDF2F8', '#BE185D', '#EC4899', 'โปรบริษัท'],
    pro: ['#FFF7ED', '#C2410C', '#FED7AA', 'วันโปรฯ'], event: ['#F0F9FF', '#0369A1', '#7DD3FC', 'กิจกรรม'],
    day: ['#F8FAFC', '#475569', '#E2E8F0', 'วันสำคัญ'], time: ['#F5F3FF', '#6D28D9', '#C4B5FD', 'เวลากะ'],
  };
  /** "ศ 25 ธ.ค." · ช่วง "26–31 ธ.ค." · ข้ามเดือน "30 ธ.ค.–2 ม.ค." */
  function noteDate(a, b) {
    var RC = G.RosterCalc, x = RC.pd(a);
    if (a === b) return DOW[x.getDay()] + ' ' + x.getDate() + ' ' + MON[x.getMonth()];
    var z = RC.pd(b);
    return x.getDate() + (x.getMonth() === z.getMonth() ? '' : ' ' + MON[x.getMonth()]) + '–' + z.getDate() + ' ' + MON[z.getMonth()];
  }

  /** วาด model ลง canvas — opt.at = ข้อความเวลาที่ทำรูป · opt.scale (ตั้งต้น 2 ให้คมบนมือถือ)
   *  opt.art = รูปแถบหัว (art/line-week.webp โหลดแล้ว) — มีก็วาดแถบน้องกล่อง + ชื่อสีขาว ไม่มีก็หัวตัวหนังสือแบบเดิม */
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

    var y = P + 12, titleW, BH = 0, TX = X0;
    if (opt.art && G.TeamArt) {   // แถบหัวน้องกล่อง — น้องอยู่ซ้าย ชื่อตารางอยู่บนพื้นม่วง
      BH = 104;
      TX = Math.round(G.TeamArt.band(c, opt.art, 0, 0, W, BH) * 0.34);
      titleW = txt('ตารางกะ · ' + m.range, TX, BH / 2 - 11, 22, 700, '#FFFFFF');
      txt('คาบที่ ' + m.period + ' · ' + m.perText, TX, BH / 2 + 16, 12, 500, 'rgba(255,255,255,0.88)');
      y = BH + 14;
    } else {
      titleW = txt('ตารางกะ · ' + m.range, X0, y, 22, 700);
      y += 26;
      txt('คาบที่ ' + m.period + ' · ' + m.perText, X0, y, 12, 400, INK.muted);
      y += 22;
    }
    if (m.oxTotal) {   // ป้ายสรุป — ขอ OS เสริมรวมกี่คน แยกกะ · มุมขวาบน ที่ไม่พอวางใต้ชื่อ
      var tag = 'ขอ OS เสริม รวม ' + m.oxTotal + ' คน', sub = m.sections.filter(function (s) { return s.oxSum; })
        .map(function (s) { return s.name + ' ' + s.oxSum; }).join(' · ');
      c.font = font(14, 800);
      var tw = c.measureText(tag).width;
      c.font = font(11, 600);
      tw = Math.max(tw, c.measureText(sub).width) + 24;
      var tx = W - P - tw, ty = BH ? (BH - 46) / 2 : P - 2;
      if (tx < TX + titleW + 16) { tx = X0; ty = y - 6; y += 52; }
      rect(tx, ty, tw, 46, REQ.bar);
      txt(tag, tx + 12, ty + 16, 14, 800, '#FFFFFF');
      txt(sub, tx + 12, ty + 34, 11, 600, '#FFFFFF');
    }

    // หัววัน — ใช้ร่วมกันทุกกะ
    var HH = 40;
    rect(X0, y, W - P * 2, HH, INK.head);
    txt('ชื่อ', X0 + 10, y + HH / 2, 12, 600, INK.muted);
    txt('หยุด', X0 + NW + OW / 2, y + HH / 2, 12, 600, INK.muted, 'center');
    m.days.forEach(function (d, j) {
      var x = XD + j * DW, cx = x + DW / 2, we = d.dow === 0 || d.dow === 6;
      if (d.hol) rect(x, y, DW, HH, '#FEF2F2');
      else if (d.pro) rect(x, y, DW, HH, NOTE.pro[0]);
      txt(DOW[d.dow], cx, y + 12, 11, 600, d.hol ? '#DC2626' : we ? '#DC2626' : INK.muted, 'center');
      txt(d.date + ' ' + MON[d.mon], cx, y + 28, 12, 700, d.hol ? '#DC2626' : d.pro ? NOTE.pro[1] : INK.text, 'center');
      if (d.promo) rect(x + 1, y + HH - 4, DW - 1, 4, NOTE.promo[2]);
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
      if (s.ox) {   // แถวขอ OS เสริม — เหลืองเด่น HR เห็นทันทีว่าต้องเรียกคนเสริมวันไหนกี่คน
        var RQH = 36;
        rect(X0, y, W - P * 2, RQH, REQ.bg);
        rect(X0, y, NW + OW, RQH, REQ.bar);
        txt('ขอ OS เสริม (คน)', X0 + 10, y + RQH / 2, 13, 700, '#FFFFFF');
        txt('รวม ' + s.oxSum, X0 + NW + OW - 8, y + RQH / 2, 12, 700, '#FFFFFF', 'right');
        s.ox.forEach(function (v, j) {
          var x = XD + j * DW;
          if (v) rect(x + 1, y + 1, DW - 1, RQH - 1, REQ.cell);
          txt(v === null ? '·' : v, x + DW / 2, y + RQH / 2, v === null ? 13 : 16, v === null ? 400 : 800, v === null ? REQ.none : v ? REQ.ink : REQ.soft, 'center');
        });
        grid(y, RQH);
        c.fillStyle = REQ.bar; c.fillRect(X0, y, W - P * 2, 2); c.fillRect(X0, y + RQH - 2, W - P * 2, 2);
        y += RQH;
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
    if (m.notes && m.notes.length) {   // สัปดาห์นี้มีอะไร — แถวละเรื่อง: วันที่ · ป้ายสี · ชื่อ
      var NR = 24, DX = 104, KW = 76;
      txt('สัปดาห์นี้มีอะไร', X0, y, 13, 700, INK.text);
      if (m.notes.some(function (n) { return n.kind === 'promo'; })) {
        rect(W - P - 150, y - 2, 22, 4, NOTE.promo[2]);
        txt('ขีดชมพูใต้วันที่ = โปรบริษัท', W - P, y, 11, 400, INK.muted, 'right');
      }
      y += 16;
      m.notes.forEach(function (n) {
        var k = NOTE[n.kind] || NOTE.day;
        rect(X0, y, W - P * 2, NR, '#FFFFFF');
        c.fillStyle = INK.line; c.fillRect(X0, y + NR - 1, W - P * 2, 1);
        txt(noteDate(n.from, n.to), X0 + 4, y + NR / 2, 12, 600, INK.muted);
        rect(X0 + DX, y + 4, KW, NR - 8, k[0]);
        c.strokeStyle = k[2]; c.lineWidth = 1; c.strokeRect(X0 + DX + 0.5, y + 4.5, KW - 1, NR - 9);
        txt(k[3], X0 + DX + KW / 2, y + NR / 2, 11, 700, k[1], 'center');
        txt(fit(n.name, W - P * 2 - DX - KW - 16, 12, 500), X0 + DX + KW + 10, y + NR / 2, 12, 500, INK.text);
        y += NR;
      });
      y += 12;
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

  /* ── หน้าต่างทำรูป — หน้าตารางกะกับหน้า HR ใช้ตัวเดียวกัน สร้าง DOM เองตอนเปิดครั้งแรก ──
     สีใช้ตัวแปร --wms-* ของ wms-theme.css ที่ทั้งสองหน้าโหลด · ไม่มีปุ่มกด inline ไม่พึ่งตัวแปรของหน้า */
  var CSS = '.rw-ov{display:none;position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:600;justify-content:center;align-items:center;padding:12px}' +
    '.rw-ov.open{display:flex}' +
    '.rw-box{background:var(--wms-surface,#fff);color:var(--wms-text,#0f172a);border-radius:var(--wms-radius,12px);padding:20px 22px;width:820px;max-width:100%;max-height:calc(100vh - 24px);overflow:auto;box-shadow:0 25px 60px rgba(0,0,0,.25);font-family:inherit}' +
    '.rw-title{font-size:17px;font-weight:700;margin-bottom:14px}' +
    '.rw-pick,.rw-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.rw-pick{margin-bottom:8px}' +
    '.rw-chip{border:1px solid var(--wms-border2,#cbd5e1);background:var(--wms-surface,#fff);color:var(--wms-muted,#475569);border-radius:20px;padding:5px 11px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}' +
    '.rw-chip.on{background:var(--wms-primary,#4f46e5);border-color:var(--wms-primary,#4f46e5);color:#fff}' +
    '.rw-range{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--wms-muted,#475569);margin-left:auto}' +
    '.rw-range input{padding:5px 6px;font-size:13px;border:1px solid var(--wms-border2,#cbd5e1);border-radius:var(--wms-radius-sm,8px);font-family:inherit;background:var(--wms-surface,#fff);color:var(--wms-text,#0f172a)}' +
    '.rw-msg{font-size:12px;color:var(--wms-muted,#475569);margin-bottom:8px;min-height:16px}' +
    '.rw-msg.ok{color:var(--wms-success,#16a34a);font-weight:600}.rw-msg.err{color:var(--wms-danger,#dc2626);font-weight:600}' +
    '.rw-prev{max-height:60vh;overflow:auto;border:1px solid var(--wms-border,#e2e8f0);border-radius:var(--wms-radius-sm,8px);background:#f8fafc}' +
    '.rw-prev img{display:block;width:100%;height:auto}' +
    '.rw-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid var(--wms-border,#e2e8f0)}' +
    '.rw-btn{background:var(--wms-surface,#fff);border:1px solid var(--wms-border2,#cbd5e1);color:var(--wms-muted,#475569);border-radius:var(--wms-radius-sm,8px);padding:9px 16px;font-size:14px;cursor:pointer;min-height:40px;font-family:inherit}' +
    '.rw-btn:hover{border-color:var(--wms-primary,#4f46e5);color:var(--wms-primary,#4f46e5)}' +
    '.rw-btn.ok{margin-left:auto;background:var(--wms-primary,#4f46e5);border-color:var(--wms-primary,#4f46e5);color:#fff;font-weight:700}' +
    '.rw-btn[hidden]{display:none}';
  var HTML = '<div class="rw-box" role="dialog" aria-modal="true" aria-labelledby="rw-title">' +
    '<div class="rw-title" id="rw-title">📷 รูปตารางกะรายสัปดาห์</div>' +
    '<div class="rw-pick"><div class="rw-chips"></div><div class="rw-range">' +
    '<input type="date" class="rw-from" aria-label="ตั้งแต่วันที่">–<input type="date" class="rw-to" aria-label="ถึงวันที่"></div></div>' +
    '<div class="rw-msg"></div><div class="rw-prev"><img alt="รูปตารางกะรายสัปดาห์"></div>' +
    '<div class="rw-btns"><button type="button" class="rw-btn" data-a="close">ปิด</button>' +
    '<button type="button" class="rw-btn" data-a="save">⬇️ โหลดรูป</button>' +
    '<button type="button" class="rw-btn" data-a="share" hidden>📤 แชร์</button>' +
    '<button type="button" class="rw-btn ok" data-a="copy">📋 คัดลอกรูป</button></div></div>';
  var ui = null, st = { data: null, weeks: [], seq: 0, cur: null };

  function q(sel) { return ui.querySelector(sel); }
  function msg(t, cls) { var m = q('.rw-msg'); m.textContent = t; m.className = 'rw-msg' + (cls ? ' ' + cls : ''); }
  function build() {
    var s = document.createElement('style');
    s.textContent = CSS;
    document.head.appendChild(s);
    ui = document.createElement('div');
    ui.className = 'rw-ov';
    ui.innerHTML = HTML;
    document.body.appendChild(ui);
    ui.addEventListener('click', function (e) {
      if (e.target === ui) return close();
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.w) return pick(+b.dataset.w);
      var a = b.dataset.a;
      if (a === 'close') close(); else if (a === 'save') save(); else if (a === 'share') share(); else if (a === 'copy') copy();
    });
    q('.rw-from').addEventListener('change', render);
    q('.rw-to').addEventListener('change', render);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.classList.contains('open')) close(); });
  }

  /**
   * เปิดหน้าต่างทำรูป — opt = {data: ข้อมูลตารางกะทั้งชุด, period: คาบที่ดูอยู่, periods: คาบเรียงแล้ว, today: 'YYYY-MM-DD'}
   * เริ่มที่สัปดาห์ที่มีวันนี้ ถ้าวันนี้ไม่อยู่ในคาบนั้นเริ่มสัปดาห์แรก
   */
  function open(opt) {
    var RC = G.RosterCalc, p = opt.period, sp = opt.periods;
    if (!ui) build();
    st.data = opt.data;
    st.weeks = weeks(p, sp);
    var e = RC.perEnd(p, sp), t = opt.today, i = st.weeks.findIndex(function (w) { return w.from <= t && t <= w.to; });
    ['.rw-from', '.rw-to'].forEach(function (s) { var x = q(s); x.min = p.start; x.max = e; });
    q('.rw-chips').innerHTML = st.weeks.map(function (w, j) {
      return '<button type="button" class="rw-chip" data-w="' + j + '" data-from="' + w.from + '" data-to="' + w.to + '">' + rangeText(w.from, w.to).replace(/ \d{4}$/, '') + '</button>';
    }).join('');
    ui.classList.add('open');
    pick(i < 0 ? 0 : i);
  }
  function pick(i) { var w = st.weeks[i]; if (!w) return; q('.rw-from').value = w.from; q('.rw-to').value = w.to; render(); }

  /* วาดใหม่ทุกครั้งที่เปลี่ยนช่วง — กดเร็ว ๆ รูปที่วาดช้ากว่าจะไม่ทับรูปล่าสุด */
  async function render() {
    var fi = q('.rw-from'), ti = q('.rw-to'), f = fi.value, t = ti.value, seq = ++st.seq;
    if (!f || !t) return;
    if (f > t) { var x = f; f = t; t = x; fi.value = f; ti.value = t; }
    ui.querySelectorAll('.rw-chip').forEach(function (b) { b.classList.toggle('on', b.dataset.from === f && b.dataset.to === t); });
    var m = model(st.data, f, t);
    if (!m) { msg('ช่วงนี้ไม่อยู่ในคาบไหน', 'err'); return; }
    if (m.to !== t) ti.value = m.to;
    msg('⏳ กำลังทำรูป…');
    try { await Promise.all([400, 500, 600, 700].map(function (w) { return document.fonts.load(w + ' 16px ' + FONT, 'กขค ABC 123'); })); } catch (e) { /* ไม่มีฟอนต์ก็วาดด้วยฟอนต์เครื่อง */ }
    var art = G.TeamArt ? await G.TeamArt.load(G.TeamArt.url('line-week')) : null;   // แถบหัวน้องกล่อง · ไม่ขึ้นก็หัวเดิม
    if (seq !== st.seq) return;
    var blob = await new Promise(function (ok) { draw(m, { art: art, at: new Date().toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) }).toBlob(ok, 'image/png'); });
    if (seq !== st.seq) return;
    if (!blob) { msg('ทำรูปไม่ได้ ลองใหม่อีกครั้ง', 'err'); return; }
    if (st.cur) URL.revokeObjectURL(st.cur.url);
    var name = 'ตารางกะ ' + m.from + ' ถึง ' + m.to + '.png', file = new File([blob], name, { type: 'image/png' }), can = false;
    try { can = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { can = false; }
    st.cur = { blob: blob, file: file, name: name, url: URL.createObjectURL(blob) };
    q('.rw-prev img').src = st.cur.url;
    q('[data-a="share"]').hidden = !can;
    var phone = can && matchMedia('(pointer:coarse)').matches;
    msg((m.to < t ? 'ตัดเหลือถึงวันสุดท้ายของคาบ · ' : '') + (phone ? 'กด 📤 แชร์ แล้วเลือก LINE' : 'กด 📋 คัดลอกรูป แล้วไปกด Ctrl+V ในแชท LINE ของ HR'));
  }
  async function copy() {
    if (!st.cur) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': st.cur.blob })]); msg('✓ คัดลอกรูปแล้ว ไปกด Ctrl+V ในแชท LINE ได้เลย', 'ok'); }
    catch (e) { msg('เบราว์เซอร์นี้คัดลอกรูปไม่ได้ กด ⬇️ โหลดรูป หรือ 📤 แชร์ แทน', 'err'); }
  }
  async function share() {
    if (!st.cur) return;
    try { await navigator.share({ files: [st.cur.file], title: st.cur.name }); msg('✓ แชร์แล้ว', 'ok'); }
    catch (e) { if (e.name !== 'AbortError') msg('แชร์ไม่ได้ กด ⬇️ โหลดรูป แทน', 'err'); }
  }
  function save() {
    if (!st.cur) return;
    var a = document.createElement('a');
    a.href = st.cur.url; a.download = st.cur.name;
    document.body.appendChild(a); a.click(); a.remove();
    msg('✓ โหลดรูปแล้ว', 'ok');
  }
  function close() {
    if (!ui) return;
    ui.classList.remove('open');
    if (st.cur) URL.revokeObjectURL(st.cur.url);
    st.cur = null; st.seq++;
    q('.rw-prev img').removeAttribute('src');
  }

  G.RosterWeek = { FONT: FONT, weeks: weeks, rangeText: rangeText, noteDate: noteDate, model: model, draw: draw, open: open, close: close };
})();
