/**
 * @file store.js — ตัวคิดของคลังของใช้ทีม (ไม่แตะหน้าจอ ไม่แตะฐาน) — tests: src/data/team-store.test.js
 *
 * ทุกตัวรับข้อมูลรูปเดียวกับ StoreDB.load() คืน (items / open / moves / po / equip)
 *   live(moves)                       แถวที่ยังนับ — ตัดคู่ "กลับรายการ" ออก (แถวเดิม + แถวกลับ ลงวันเดียวกันจึงหักล้างกันพอดี)
 *   onOrder(po)                       {id: ค้างรับ} จากใบสั่งที่ยังเปิด
 *   plan(items, moves, po, o)         ควรสั่งอะไร เท่าไร ภายในวันไหน · o = {today, from, days, cover}
 *   needsOrder(row)                   แถวของ plan ที่ต้องสั่งจริง (ของที่สั่งไว้แล้วพอ ไม่นับ)
 *   month(items, open, moves, o)      สรุปเดือน: ยกมา รับ เบิก คืน ปรับ คงเหลือ มูลค่า รายวัน ใครเบิก · o = {from (วันแรกที่โหลด), start, end}
 *   running(open, moves)              {moveId: คงเหลือหลังแถวนั้น} เรียงตามวันแล้วตามเลข
 *   parseTSV(text) · parseNum(s) · matchItem(items, q) · csv(rows) · fmt(n) · thDay(s)
 *   eqLate(e, today) · eqCheckDue(e, today, days)
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamStore
 */
(function (G) {
  'use strict';

  var KIND = { in: 'รับเข้า', out: 'เบิก', ret: 'คืน', adj: 'นับ / ปรับ', undo: 'กลับรายการ' };
  var EQ_ST = { ok: 'พร้อมใช้', use: 'ยืมอยู่', wait: 'รอซ่อม', fix: 'ส่งซ่อม', bad: 'เสีย', lost: 'หาย', off: 'ปลดระวาง' };
  var EQ_KIND = { add: 'เพิ่มเข้า', edit: 'แก้ข้อมูล', borrow: 'ยืม', return: 'คืน', repair: 'แจ้งซ่อม', fix: 'ซ่อม', check: 'ตรวจ', status: 'เปลี่ยนสถานะ' };
  // ประเภทที่เสนอให้เลือก (พิมพ์ประเภทอื่นได้ อักษรอังกฤษ 2–5 ตัว)
  var EQ_TYPES = [['PDA', 'เครื่องสแกนมือถือ'], ['SCN', 'เครื่องสแกน'], ['PRT', 'เครื่องพิมพ์'], ['COM', 'คอมพิวเตอร์'], ['MON', 'จอ'],
    ['TAB', 'แท็บเล็ต'], ['RAD', 'วิทยุสื่อสาร'], ['CRT', 'รถเข็น / แฮนด์ลิฟต์'], ['CAM', 'กล้อง'], ['ETC', 'อื่น ๆ']];
  var TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var TH_MONTH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  function r2(x) { var v = Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; return v === 0 ? 0 : v; }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayDiff(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function byDay(a, b) { return cmp(a.day, b.day) || a.id - b.id; }

  /** แถวที่ยังนับ (ตัดแถวที่ถูกกลับรายการ + แถวกลับรายการ) · undone = เลขแถวที่ถูกกลับแล้ว */
  function live(moves) {
    var undone = {};
    (moves || []).forEach(function (m) { if (m.kind === 'undo' && m.undo != null) undone[m.undo] = m.id; });
    return { list: (moves || []).filter(function (m) { return m.kind !== 'undo' && !undone[m.id]; }), undone: undone };
  }

  /** ค้างรับต่อของ จากใบสั่งที่ยังเปิด / รับบางส่วน */
  function onOrder(po) {
    var o = {};
    (po || []).forEach(function (p) {
      if (p.status !== 'open' && p.status !== 'part') return;
      (p.lines || []).forEach(function (l) { var left = r2(l.qty - l.got); if (left > 0) o[l.item] = r2((o[l.item] || 0) + left); });
    });
    return o;
  }

  /** ใช้ไปเท่าไรต่อของในช่วงวัน (เบิก − คืน) */
  function used(moves, start, end) {
    var u = {};
    live(moves).list.forEach(function (m) {
      if (m.day < start || m.day > end) return;
      if (m.kind === 'out') u[m.item] = r2((u[m.item] || 0) - m.qty);
      else if (m.kind === 'ret') u[m.item] = r2((u[m.item] || 0) - m.qty);
    });
    return u;
  }

  /**
   * ควรสั่ง: ใช้ต่อวันจาก o.days วันล่าสุด (ไม่ก่อนวันแรกที่มีข้อมูล · อย่างน้อย 7 วันกันวันเดียวเบิกเยอะแล้วตกใจ)
   * พอใช้อีกกี่วัน · สั่งภายในวันไหน (ก่อนของจะต่ำกว่าจุดสั่ง − วันรอของ) · แนะนำสั่ง = ใช้ต่อวัน × (วันรอของ + เผื่อ) + จุดสั่ง − คงเหลือ − ค้างรับ
   * status: out หมด · low ต่ำกว่าจุดสั่ง · order ถึงเวลาสั่ง · ok
   */
  function plan(items, moves, po, o) {
    o = o || {};
    var today = o.today, days = o.days || 30, cover = o.cover == null ? 30 : o.cover;
    var first = (moves || []).reduce(function (m, x) { return !m || x.day < m ? x.day : m; }, null);
    var start = addDays(today, -(days - 1));
    if (o.from && o.from > start) start = o.from;
    if (first && first > start) start = first;
    var span = Math.max(7, dayDiff(start, today) + 1);
    var u = used(moves, start, today), oo = onOrder(po);
    return (items || []).filter(function (i) { return i.active; }).map(function (i) {
      var per = r2(Math.max(0, u[i.id] || 0) / span), on = oo[i.id] || 0, min = i.min_qty || 0, lead = i.lead_days || 0;
      var left = per > 0 ? i.qty / per : null;
      var toMin = per > 0 ? (i.qty + on - min) / per : null;
      var by = toMin == null ? null : addDays(today, Math.floor(toMin - lead));
      var target = per > 0 ? per * (lead + cover) + min : (min > 0 ? min * 2 : 0);
      var sug = Math.max(0, Math.ceil(r2(target - i.qty - on)));
      var st = i.qty <= 0 ? 'out' : min > 0 && i.qty <= min ? 'low' : (by && by <= today && sug > 0) ? 'order' : 'ok';
      if ((st === 'low' || st === 'out') && i.qty + on > min && on > 0) st = st === 'out' ? 'out' : 'wait';   // ของกำลังมา
      return { id: i.id, item: i, qty: i.qty, per: per, left: left == null ? null : Math.floor(left), onOrder: on, by: by, suggest: sug, status: st, span: span };
    });
  }

  /** แถวจาก plan() ที่ต้องสั่งจริง: หมด / ใกล้หมด / ถึงเวลาสั่ง — ยกเว้นที่ของในใบสั่งที่ค้างรับพอแล้ว (แนะนำสั่ง 0) */
  function needsOrder(r) { return (r.status === 'out' || r.status === 'low' || r.status === 'order') && (r.suggest > 0 || !r.onOrder); }

  /** คงเหลือตอนเริ่มวัน day ของทุกของ จากยอดยกมา ณ from */
  function openAt(open, moves, from, day) {
    var b = {};
    Object.keys(open || {}).forEach(function (k) { b[k] = open[k]; });
    (moves || []).forEach(function (m) { if (m.day >= from && m.day < day) b[m.item] = r2((b[m.item] || 0) + m.qty); });
    return b;
  }

  /** สรุปเดือน · o = {from: วันแรกของข้อมูลที่โหลด, start, end} */
  function month(items, open, moves, o) {
    var ob = openAt(open, moves, o.from, o.start), L = live((moves || []).filter(function (m) { return m.day >= o.start && m.day <= o.end; })).list;
    var price = {}, rows = {}, daily = {}, who = {}, nOut = 0;
    (items || []).forEach(function (i) {
      price[i.id] = i.price || 0;
      rows[i.id] = { id: i.id, item: i, open: ob[i.id] || 0, in: 0, out: 0, ret: 0, adj: 0, close: 0, outValue: 0, inValue: 0 };
    });
    var batches = {};
    L.forEach(function (m) {
      var r = rows[m.item]; if (!r) return;
      var d = daily[m.day] = daily[m.day] || { day: m.day, out: 0, in: 0 };
      if (m.kind === 'in') { r.in = r2(r.in + m.qty); r.inValue = r2(r.inValue + m.qty * price[m.item]); d.in = r2(d.in + m.qty * price[m.item]); }
      else if (m.kind === 'out') {
        r.out = r2(r.out - m.qty); r.outValue = r2(r.outValue - m.qty * price[m.item]); d.out = r2(d.out - m.qty * price[m.item]);
        var w = m.who || '—'; who[w] = who[w] || { who: w, value: 0, n: 0 }; who[w].value = r2(who[w].value - m.qty * price[m.item]);
        if (!batches[m.batch]) { batches[m.batch] = 1; nOut++; who[w].n++; }
      } else if (m.kind === 'ret') r.ret = r2(r.ret + m.qty);
      else if (m.kind === 'adj') r.adj = r2(r.adj + m.qty);
    });
    var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.close = r2(r.open + r.in - r.out + r.ret + r.adj); return r; })
      .filter(function (r) { return r.item.active || r.open || r.in || r.out || r.ret || r.adj; });
    var days = [];
    for (var d = o.start; d <= o.end; d = addDays(d, 1)) days.push(daily[d] || { day: d, out: 0, in: 0 });
    var tot = list.reduce(function (a, r) { a.out = r2(a.out + r.outValue); a.in = r2(a.in + r.inValue); return a; }, { out: 0, in: 0 });
    return {
      rows: list, days: days, outValue: tot.out, inValue: tot.in, outCount: nOut,
      top: list.filter(function (r) { return r.outValue > 0 || r.out > 0; }).sort(function (a, b) { return b.outValue - a.outValue || b.out - a.out; }).slice(0, 5),
      who: Object.keys(who).map(function (k) { return who[k]; }).sort(function (a, b) { return b.value - a.value || b.n - a.n; }),
    };
  }

  /** คงเหลือหลังแต่ละแถว เรียงวัน → เลข · เริ่มจากยอดยกมา ณ วันแรกที่โหลด */
  function running(open, moves) {
    var b = {}, out = {};
    Object.keys(open || {}).forEach(function (k) { b[k] = open[k]; });
    (moves || []).slice().sort(byDay).forEach(function (m) { b[m.item] = r2((b[m.item] || 0) + m.qty); out[m.id] = b[m.item]; });
    return out;
  }

  /** ข้อความที่คัดลอกจาก Excel / Google Sheets (แท็บคั่น · ช่องที่มีขึ้นบรรทัดอยู่ในเครื่องหมายคำพูด) → แถว × ช่อง */
  function parseTSV(text) {
    var s = String(text == null ? '' : text).replace(/\r\n?/g, '\n'), rows = [], row = [], cell = '', q = false;
    if (s.indexOf('\t') < 0 && s.indexOf('\n') < 0) return s.trim() ? [[s.trim()]] : [];
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) {
        if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(function (r) { return r.map(function (x) { return x.trim(); }); }).filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }

  /** "1,200" "12.50 บาท" "฿35" → ตัวเลข · ว่าง / อ่านไม่ได้ = null */
  function parseNum(s) {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    var t = String(s == null ? '' : s).replace(/[,\s฿]|บาท/g, '');
    if (!t || !/^-?\d*\.?\d+$/.test(t)) return null;
    return Number(t);
  }

  /** หาของจากคำที่พิมพ์ / สแกน: บาร์โค้ด → รหัส → ชื่อตรง → ชื่อมีคำนี้ (ต้องเจออันเดียว) · เลิกใช้แล้วไม่นับ */
  function matchItem(items, q) {
    var t = String(q == null ? '' : q).trim(), lt = t.toLowerCase();
    if (!t) return null;
    var a = (items || []).filter(function (i) { return i.active; });
    return a.filter(function (i) { return i.barcode && i.barcode === t; })[0] ||
      a.filter(function (i) { return i.id === t.toUpperCase(); })[0] ||
      a.filter(function (i) { return i.name.toLowerCase() === lt; })[0] ||
      (function () { var m = a.filter(function (i) { return i.name.toLowerCase().indexOf(lt) >= 0; }); return m.length === 1 ? m[0] : null; })();
  }

  /** CSV ที่ Excel เปิดภาษาไทยได้ (มี BOM) */
  function csv(rows) {
    return '﻿' + rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  function fmt(n, dec) {
    if (n == null || !isFinite(n)) return '';
    return Number(n).toLocaleString('en-US', { maximumFractionDigits: dec == null ? 2 : dec, minimumFractionDigits: 0 });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  /** '2026-12-11' → '11 ธ.ค.' (ปีอื่น → '11 ธ.ค. 68') */
  function thDay(s, thisYear) {
    if (!s) return '';
    var p = String(s).slice(0, 10).split('-');
    var y = +p[0] + 543, cur = thisYear ? +String(thisYear).slice(0, 4) + 543 : y;
    return +p[2] + ' ' + TH_MON[+p[1] - 1] + (y !== cur ? ' ' + String(y).slice(2) : '');
  }
  function thMonth(ym) { var p = String(ym).split('-'); return TH_MONTH[+p[1] - 1] + ' ' + (+p[0] + 543); }

  function eqLate(e, today) { return e.status === 'use' && !!e.due && e.due < today; }
  function eqCheckDue(e, today, days) { return e.status !== 'off' && e.status !== 'lost' && (!e.checked || dayDiff(e.checked, today) > (days || 30)); }

  G.TeamStore = {
    KIND: KIND, EQ_ST: EQ_ST, EQ_KIND: EQ_KIND, EQ_TYPES: EQ_TYPES,
    r2: r2, addDays: addDays, dayDiff: dayDiff, live: live, onOrder: onOrder, used: used, plan: plan, needsOrder: needsOrder, openAt: openAt, month: month, running: running,
    parseTSV: parseTSV, parseNum: parseNum, matchItem: matchItem, csv: csv, fmt: fmt, money: money, thDay: thDay, thMonth: thMonth,
    eqLate: eqLate, eqCheckDue: eqCheckDue,
  };
})(typeof window !== 'undefined' ? window : globalThis);
