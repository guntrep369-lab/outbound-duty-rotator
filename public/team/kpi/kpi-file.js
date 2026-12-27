/**
 * @file kpi-file.js — อ่านไฟล์ KPI_Tracker เดิม (Outbound + 3PL) เอาเฉพาะของ Outbound ที่เชื่อได้ — tests: src/data/team-kpi.test.js
 *
 * ที่เอา: ยอดส่งออกต่อวัน (ช่อง "ออเดอร์ถูกต้อง") · คนต่อวันทั้งสองกะ (แผ่น Worker ช่อง Total) · ยอดเข้าต่อวันเก็บไว้เฉย ๆ
 * ที่ไม่เอา: ช่องที่เลขเดียวกันทุกวัน / ไม่เคยกรอก / เกิน 100% — บอกเหตุผลจากที่เจอในไฟล์จริง ๆ ไม่ใช่เดา
 * หาช่องจากชื่อหัวตาราง ไม่ผูกกับตำแหน่ง · แถวตัวอย่างที่อยู่โดด ๆ ห่างจากข้อมูลจริงเกินเดือน ตัดทิ้ง · วันที่ยังไม่ถึงตัดทิ้ง
 *
 * read(sheets, today, has(วัน)) → {days: {วัน: [ส่งออก, คน, ยอดเข้า]}, from, to, n: {s, p, all}, gap ยอดเข้า − ส่งออก, off วันหยุด,
 *                                  overlap วันที่แอปมีอยู่แล้ว, solo [แถวตัวอย่าง], skip: [{t, why}]}
 *   sheets = [{name, rows: [[…]]}] · อ่านไม่ได้ = throw ข้อความไทย
 * load(File) → sheets (โหลดตัวอ่าน Excel เมื่อใช้) · xlsx() → ตัวอ่าน / เขียน Excel
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamKpiFile
 */
(function (G) {
  'use strict';

  var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', lib = null;
  function fail(m) { var e = new Error(m); e.team = true; return e; }

  function xlsx() {
    return lib || (lib = new Promise(function (yes, no) {
      if (G.XLSX) { yes(G.XLSX); return; }
      var s = G.document.createElement('script');
      s.src = XLSX_URL; s.crossOrigin = 'anonymous'; s.onload = function () { yes(G.XLSX); };
      s.onerror = function () { lib = null; no(fail('โหลดตัวอ่าน Excel ไม่ได้ เช็กเน็ตแล้วลองใหม่')); };
      G.document.head.appendChild(s);
    }));
  }
  async function load(f) {
    var X = await xlsx(), w;
    try { w = X.read(await f.arrayBuffer(), { type: 'array' }); } catch (e) { throw fail('เปิดไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ Excel (.xlsx)'); }
    return w.SheetNames.map(function (n) { return { name: n, rows: X.utils.sheet_to_json(w.Sheets[n], { header: 1, raw: true, defval: '' }) }; });
  }

  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  /** วันที่จาก Excel (เลขลำดับวัน) / Date / ข้อความ 2026-07-01 หรือ 1/7/2026 → 'YYYY-MM-DD' · ไม่ใช่วันที่ = '' */
  function day(v) {
    if (v instanceof Date) return isNaN(v) ? '' : v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
    if (typeof v === 'number') return v > 40000 && v < 60000 ? new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10) : '';
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(clean(v)); if (m) return m[0];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(clean(v));
    if (!m) return '';
    var y = +m[3] > 2400 ? +m[3] - 543 : +m[3], s = y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    return G.TeamKpi.isDate(s) ? s : '';
  }
  function num(v) { if (typeof v === 'number') return isFinite(v) ? v : null; var t = clean(v).replace(/,/g, ''); return t !== '' && isFinite(+t) ? +t : null; }

  /** แถวหัวตารางใน 10 แถวแรกที่มีครบทุกคำ → {at, head: [ข้อความ]} | null */
  function headOf(rows, words) {
    for (var i = 0; i < Math.min(10, rows.length); i++) {
      var h = (rows[i] || []).map(clean);
      if (words.every(function (w) { return h.some(function (c) { return w.test(c); }); })) return { at: i, head: h };
    }
    return null;
  }
  function col(h, re) { for (var i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; }

  function read(sheets, today, has) {
    var A = G.TeamKpi.addDays, D = null, W = null;
    (sheets || []).forEach(function (s) {
      if (!D) { var h = headOf(s.rows, [/วันที่/, /ออเดอร์ถูกต้อง/, /ออเดอร์ทั้งหมด/]); if (h) D = { h: h.head, rows: s.rows.slice(h.at + 1) }; }
      if (!W) { var w = headOf(s.rows, [/วันที่/, /^pick$/i, /^total$/i]); if (w) W = { h: w.head, rows: s.rows.slice(w.at + 1) }; }
    });
    if (!D) throw fail('ไม่เจอแผ่น Outbound_Daily (ช่องวันที่ กับ ออเดอร์ถูกต้อง) ใช้ไฟล์ KPI_Tracker เดิมทั้งไฟล์');
    if (!W) throw fail('ไม่เจอแผ่น Worker (ช่อง Pick กับ Total) ที่บอกจำนวนคนต่อวัน');
    var cD = col(D.h, /วันที่/), cS = col(D.h, /ออเดอร์ถูกต้อง/), cA = col(D.h, /ออเดอร์ทั้งหมด/), wD = col(W.h, /วันที่/);
    var tot = []; W.h.forEach(function (x, i) { if (/^total$/i.test(x)) tot.push(i); });

    // ยอดต่อวัน · แถวที่กรอกจริงเท่านั้น
    var rec = {}, list = [];
    D.rows.forEach(function (r) { var d = day(r[cD]), s = num(r[cS]); if (d && d <= today && s !== null && s >= 0) { if (!rec[d]) list.push(d); rec[d] = { r: r, s: s, a: num(r[cA]) }; } });
    list.sort();
    // แถวตัวอย่างของคนทำไฟล์: กลุ่มวันที่ห่างจากกลุ่มอื่นเกิน 31 วัน เอาเฉพาะกลุ่มที่ใหญ่สุด
    var grp = [];
    list.forEach(function (d) { var g = grp[grp.length - 1]; if (g && d <= A(g[g.length - 1], 31)) g.push(d); else grp.push([d]); });
    var main = grp.slice().sort(function (x, y) { return y.length - x.length; })[0] || [], solo = [];
    grp.forEach(function (g) { if (g !== main) solo = solo.concat(g); });

    var ppl = {};
    W.rows.forEach(function (r) {
      var d = day(r[wD]); if (!d || d > today) return;
      var v = tot.map(function (c) { return num(r[c]); }).filter(function (x) { return x !== null; });
      if (v.length) ppl[d] = v.reduce(function (a, x) { return a + x; }, 0);
    });

    var days = {}, n = { s: 0, p: 0, all: 0 }, gap = 0, off = 0, overlap = 0;
    main.forEach(function (d) {
      var x = rec[d], p = ppl[d];
      if (p === undefined || p < 0 || p > 999) return;             // ไม่รู้ว่ามีกี่คน เอามาเทียบไม่ได้
      days[d] = [Math.round(x.s), Math.round(p), x.a === null ? 0 : Math.round(x.a)];
      if (p > 0) n.p++; else off++;
      n.s++; if (x.a !== null) { n.all++; gap += Math.round(x.a) - Math.round(x.s); }
      if (has && has(d)) overlap++;
    });
    var ds = Object.keys(days).sort();
    if (!ds.length) throw fail('ไม่มีวันไหนที่มีทั้งยอดส่งออกและจำนวนคน');

    // ช่องที่ไม่เอา + เหตุผลจากไฟล์นี้
    var skip = [], val = function (c) { return main.map(function (d) { return num(rec[d].r[c]); }); };
    var why = function (c) {
      var v = val(c).filter(function (x) { return x !== null; });
      if (!v.length || v.every(function (x) { return x === 0; })) return 'ไม่เคยกรอก';
      return v.length >= 7 && v.every(function (x) { return x === v[0]; }) ? 'เลขเดียวกันทุกวัน' : 'แอปมีที่เก็บของจริงแล้ว';
    };
    var cJ = col(D.h, /แพ็คทัน|แพ็กทัน/), cE = col(D.h, /ทำเสร็จ.*ปกติ/), cG = col(D.h, /ทำเสร็จ.*ใหญ่/);
    if (cJ >= 0) {
      var same = 0, over = 0, of = 0;
      main.forEach(function (d) {
        var r = rec[d].r, j = num(r[cJ]), f = (num(r[cE]) || 0) + (num(r[cG]) || 0);
        if (j !== null) { of++; if (j === rec[d].s) same++; }
        if (f > 0 && rec[d].s > f) over++;
      });
      skip.push({ t: 'ความถูกต้อง และทันปล่อยรถ', why: (of && same === of ? 'สองช่องเป็นเลขเดียวกันทุกวัน' : of ? 'สองช่องเป็นเลขเดียวกัน ' + same + ' จาก ' + of + ' วัน' : 'ไม่เคยกรอก') + (over ? ' และเกิน 100% อยู่ ' + over + ' วัน' : '') });
    }
    [[/OT.*จริง/i, 'ชั่วโมง OT'], [/safety|ปลอดภัย/i, 'ความปลอดภัย'], [/ต้นทุนแพ็[คก]เกจจิ้ง.*จริง/, 'ต้นทุนแพ็กเกจจิ้ง']].forEach(function (x) {
      var c = col(D.h, x[0]); if (c >= 0) skip.push({ t: x[1], why: why(c) });
    });
    if (sheets.some(function (s) { return /3PL/i.test(s.name); })) skip.push({ t: 'แผ่นของ 3PL', why: 'ไม่ใช่งานของ Outbound' });
    return { days: days, from: ds[0], to: ds[ds.length - 1], n: n, gap: gap, off: off, overlap: overlap, solo: solo, skip: skip };
  }

  G.TeamKpiFile = { read: read, load: load, xlsx: xlsx, day: day };
})(typeof window !== 'undefined' ? window : globalThis);
