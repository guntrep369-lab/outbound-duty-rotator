/**
 * @file team-scan.js — เอาข้อมูลจาก 📦 ยิงตรวจสินค้า (scan/) มาให้สมุดกะ / แท็บส่งผิด / หน้าวันนี้ของพนักงาน อ่านอย่างเดียว
 *
 * ไม่มีข้อมูล · เน็ตหลุด · ฐานยังไม่มี scan_day = หน้าที่เรียกไม่ขึ้นอะไรเลย ทุกอย่างกรอกเองได้เหมือนเดิม
 * ตัวเลขจากยิงตรวจเป็น "ตัวช่วย" คนกดเองทุกครั้ง ไม่ลงยอดแทนคน และไม่เอาไปรวมในความแม่นยำ · ไม่มีชื่อคน
 *
 *   open(db) → {day(จากวัน, ถึงวัน), sum(จากวัน, ถึงวัน), look(เลขออเดอร์)} หรือ null
 *     day   = ผลของ scan_day (จำไว้ 1 นาที)  {days: [{d, so, done, qty}], bad: [{t, k, l, so, s, w, n}], names}
 *     sum   = ยอดรายวันของแท็บผลของแอปในหน้า KPI ทีม (scan_proof · หัวหน้า หัวหน้ากะ ดูอย่างเดียว) จำไว้ 1 นาที ไม่เกิน 100 วัน
 *     look  = หลักฐานของออเดอร์ (proof) หรือ null = ไม่มีในยิงตรวจ
 *   of(r, d)          ยอดของวัน → {so, done, left, qty} หรือ null
 *   hits(r, d)        ที่เครื่องยิงจับได้ในวัน d (ไม่ส่ง = ทั้งช่วง) → {n: กล่องที่หยิบผิด, type, text, over, dead} หรือ null
 *   pairs(r)          คู่ที่หยิบสลับบ่อย → [{a, b, n}] ชื่อสินค้า มากสุดก่อน
 *   proof(ใบ, ประวัติ) → {s: 'all' | 'pass' หัวหน้าให้ผ่าน ไม่ได้ยิงครบ | 'part' | 'no' | 'off', n, d, at, day, bad, hand, rows}
 *   keep(proof)       ก้อนเล็กที่เก็บติดรายการส่งผิด (ยิงตรวจเก็บแค่ 90 วัน) · say(ก้อน) = คำสั้น ๆ [สี, คำ]
 */
(function (G) {
  'use strict';

  var BASE = (function () { try { return G.document.currentScript.src.replace(/[^/]*$/, ''); } catch (e) { return ''; } })();
  var WRONG = ['size', 'item', 'slotbad'];                                       // หยิบผิดจริง · ยิงเกินอาจแค่ยิงซ้ำ ไม่นับรวม
  var WORD = { size: 'ผิดไซซ์', item: 'ผิดชิ้น', slotbad: 'ผิดช่อง' };
  var BAD = WRONG.concat(['over', 'cancel', 'post']);
  var KEY = 'wms:team:demo:scan', FILES = ['scan/scan-core.js', 'scan/scan-db.js'], MANY = 6;

  function up(s) { return String(s === undefined || s === null ? '' : s).trim().toUpperCase(); }
  function ms(t) { return typeof t === 'number' ? t : Date.parse(t) || 0; }

  /* ── ต่อฐาน ── */
  function script(src) {
    return new Promise(function (ok, no) { var s = G.document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = no; G.document.head.appendChild(s); });
  }
  /** โหมดซ้อม: ใช้กฎในหน้ายิงตรวจ โหลดเมื่อใช้จริง · ยังไม่เคยเปิดหน้ายิงตรวจ = ไม่มีข้อมูล (ไม่สร้างให้ เดี๋ยวหน้านั้นไม่ได้ข้อมูลตัวอย่าง) */
  async function demo(db) {
    if (!G.localStorage || !G.localStorage.getItem(KEY)) return null;
    if (!G.ScanDB) for (var i = 0; i < FILES.length; i++) await script(FILES[i]);
    return G.ScanDB.open(db);
  }
  function open(db) {
    if (!db || (db.mode !== 'demo' && typeof db.rpc !== 'function')) return null;
    var got = {}, api = null;
    async function call(name, args) {
      if (db.mode !== 'demo') return db.rpc('scan_' + name, name === 'day' || name === 'proof' ? { p_from: args[0], p_to: args[1] } : name === 'find' ? { p_q: args[0] } : { p_id: args[0] });
      api = api || await demo(db);
      return api ? api[name].apply(api, args) : null;
    }
    /** จำผลไว้ 1 นาที · พลาด = ครั้งหน้าถามใหม่ */
    function keep1(name, a, b, none) {
      var k = name + '|' + a + '|' + b, c = got[k];
      if (c && Date.now() - c.t < 60000) return c.p;
      c = got[k] = { t: Date.now(), p: call(name, [a, b]).then(function (r) { return r || none; }) };
      c.p.catch(function () { if (got[k] === c) delete got[k]; });
      return c.p;
    }
    return {
      day: function (a, b) { return keep1('day', a, b, { days: [], bad: [], names: {} }); },
      sum: function (a, b) { return keep1('proof', a, b, { days: [], trucks: {}, names: {} }); },
      look: async function (q) {
        q = up(q); if (q.length < 4) return null;
        var L = pick(await call('find', [q]) || [], q);
        if (!L.length) return null;
        var ev = await Promise.all(L.slice(0, MANY).map(function (l) { return call('story', [l.id]).then(function (r) { return (r && r.ev) || []; }, function () { return []; }); }));
        return proof(L, ev);
      },
    };
  }
  /** ใบของออเดอร์นี้ — ตรงทั้งเลขก่อน · พิมพ์มาบางส่วน ใช้เมื่อเหลือออเดอร์เดียว */
  function pick(L, q) {
    var same = L.filter(function (l) { return up(l.so) === q || up(l.code) === q; });
    if (same.length) return same;
    var so = L.map(function (l) { return l.so || l.code; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    return so.length === 1 ? L : [];
  }

  /* ── ยอดของวัน / ที่จับได้ ── */
  function of(r, d) {
    var x = r && (r.days || []).filter(function (y) { return y.d === d; })[0];
    return x && x.so ? { so: x.so, done: x.done, left: x.so - x.done, qty: +x.qty || 0 } : null;
  }
  /** วันทำงานของเวลา t (เวลาไทย) — ถึงตี 5 ยังเป็นของวันก่อน กติกาเดียวกับ scan_day */
  function dayAt(t) { return new Date(ms(t) + 2 * 36e5).toISOString().slice(0, 10); }
  function hits(r, d) {
    var box = {}, by = {}, over = {}, dead = {}, n = function (o) { return Object.keys(o).length; };
    ((r && r.bad) || []).filter(function (b) { return !d || dayAt(b.t) === d; }).forEach(function (b, i) {
      var k = b.l || 'x' + i;                                                   // แยกช่อง: ของที่ไม่มีใบไหนใช้ = ไม่มีใบ
      if (WRONG.indexOf(b.k) >= 0) { box[k] = 1; (by[b.k] = by[b.k] || {})[k] = 1; } else (b.k === 'over' ? over : dead)[k] = 1;
    });
    if (!n(box) && !n(over) && !n(dead)) return null;
    var ks = WRONG.filter(function (k) { return by[k]; }).sort(function (a, b) { return n(by[b]) - n(by[a]); });
    return { n: n(box), type: ks.length ? (ks[0] === 'size' ? 'size' : 'item') : '', over: n(over), dead: n(dead),
      text: ks.map(function (k) { return WORD[k] + ' ' + n(by[k]); }).join(' · ') };
  }
  function pairs(r) {
    /* ของที่ต้องเบิกจาก QA / Return = รหัส#QA / รหัส#RT ชื่อเดียวกับของใหม่ ต้องบอกว่าคนละที่ */
    var m = {}, nm = (r && r.names) || {}, bs = function (s) { return s.replace(/#(QA|RT)$/, ''); };
    var say1 = function (s, o) { return (nm[bs(s)] || bs(s)) + (bs(s) !== bs(o) ? '' : bs(s) === s ? ' ของใหม่' : s.slice(-2) === 'QA' ? ' ของ QA' : ' ของ Return'); };
    ((r && r.bad) || []).forEach(function (b) {
      if (WRONG.indexOf(b.k) < 0 || !b.s || !b.w || b.s === b.w) return;
      var p = [b.s, b.w].sort(), k = p.join('|');
      (m[k] = m[k] || { a: say1(p[0], p[1]), b: say1(p[1], p[0]), n: 0 }).n++;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n || (a.a < b.a ? -1 : 1); });
  }

  /* ── หลักฐานของออเดอร์ ── */
  /** L = ใบของออเดอร์ · E = ประวัติของแต่ละใบ (ลำดับเดียวกัน) · off = ยกเลิก / เลื่อนทุกใบ */
  function proof(L, E) {
    var rows = L.map(function (l, i) {
      var ev = (E && E[i]) || [], clip = ev.filter(function (e) { return e.k === 'clip' && e.x && e.x.f; }).pop();
      return { id: l.id, code: l.code, lab: l.lab || '', car: l.car, truck: l.truck || '', day: l.day, st: l.st, at: l.at ? ms(l.at) : 0, sn: l.sn || '', items: l.items || [],
        bad: ev.filter(function (e) { return BAD.indexOf(e.k) >= 0 && !e.no; }).length,
        pass: l.st === 'done' && !!l.got && (l.items || []).some(function (i) { return (l.got[i.s] || 0) < i.q; }),
        hand: ev.reduce(function (s, e) { return s + (e.k === 'hand' && !e.no ? e.n || 1 : 0); }, 0), clip: clip ? { d: clip.x.d || '', f: clip.x.f, sn: clip.sn || '' } : null };
    });
    var on = rows.filter(function (x) { return x.st !== 'cancel' && x.st !== 'post'; }), d = on.filter(function (x) { return x.st === 'done'; });
    var sum = function (k) { return rows.reduce(function (s, x) { return s + x[k]; }, 0); };
    return { s: !on.length ? 'off' : d.length === on.length ? (d.some(function (x) { return x.pass; }) ? 'pass' : 'all') : d.length ? 'part' : 'no', n: on.length, d: d.length,
      at: d.reduce(function (s, x) { return Math.max(s, x.at); }, 0), day: (on[0] || rows[0]).day, bad: sum('bad'), hand: sum('hand'), rows: rows };
  }
  function keep(p) {
    var o = { s: p.s, n: p.n, d: p.d };
    ['at', 'bad', 'hand'].forEach(function (k) { if (p[k]) o[k] = p[k]; });
    return o;
  }
  function say(o) {
    if (!o || !o.s) return ['', ''];
    if (o.s === 'off') return ['bad', 'ใบยกเลิก / เลื่อน'];
    if (o.s === 'no') return ['bad', 'ยังไม่ได้ยิงตรวจ'];
    if (o.s === 'pass') return ['bad', 'หัวหน้าให้ผ่าน ไม่ได้ยิงครบ'];
    if (o.s === 'part') return ['bad', 'ยิงแล้ว ' + o.d + '/' + o.n + ' กล่อง'];
    return ['ok', 'ยิงครบทุกชิ้น' + (o.n > 1 ? ' ' + o.n + ' กล่อง' : '')];
  }

  G.TeamScan = { open: open, of: of, hits: hits, pairs: pairs, proof: proof, keep: keep, say: say, pick: pick };
})(typeof window !== 'undefined' ? window : globalThis);
