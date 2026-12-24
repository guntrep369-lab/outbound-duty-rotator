/**
 * @file pickup.js — ส่งมอบด่วน: ตัวคิดที่ไม่แตะหน้าจอ (เทสต์ได้ใน node)
 *
 * ออเดอร์ด่วนออกจากคลังสองทาง: ไรเดอร์แอปขนส่งมารับ หรือลูกค้ามารับเอง — รถ 1 คัน = 1 รายการ
 * ข้อมูลอยู่ในตาราง pickup_rec + Storage bucket 'pickup' (supabase/team.sql team_v15_pickup)
 *
 * window.TeamPickup
 *   APPS SLOTS EXTRA_MAX FILES_REQ          ชิปแอป · ช่องรูปบังคับ 3 ช่อง · รูปเพิ่มได้กี่ใบ · ไฟล์บังคับ
 *   orderIds(text) → ['CR-1234', …]        เลขออเดอร์ทุกตัวในข้อความที่วางจาก LINE (รูปเดียวกับ ShiftLog.errOrderId)
 *   addOrders(list, text, paste) → {list, added, dup, bad, none}   พิมพ์ / สแกน / วาง
 *   seenBefore(orders, recs, self) → [{o, id, at, type, by}]   เลขที่เคยส่งมอบไปแล้ว (ครั้งล่าสุด) — เตือนส่งซ้ำ / ส่งผิดคัน
 *   normOrder(s) validOrder(s)
 *   fitSize(w, h, max) → {w, h}            ย่อรูปให้ด้านยาวไม่เกิน max
 *   nextQuality(bytes, q) → q | null       ไฟล์ใหญ่เกินเป้า ลดคุณภาพลงอีกขั้น
 *   stampLines(orders, at, name) → [บรรทัด 1, บรรทัด 2]   ตัวหนังสือที่พิมพ์ลงรูป
 *   check(draft) → {ok, miss:[…]}         ให้ผู้รับเซ็นได้หรือยัง (ขาดอะไร)
 *   files(draft) → ['car.jpg', …, 'sign.png']   payload(draft, receiver, devAt) → p ของ pickup_save
 *   clean(p, now) → แถวที่ผ่านกฎ          กฎชุดเดียวกับ pickup_save ใน SQL (โหมดซ้อมใช้) · ผิด = throw ข้อความไทย
 *   statement(d) typeText(r) whenText(d) dayKey(d) match(r, q) chipOf(r, chip, now)
 *   syncOne(item, api, box) syncAll(items, api, box) purge(api)   ส่งของที่ค้างในเครื่อง · ลบรูปอายุครบ 1 ปี
 *   canFix(r, role, now) · fixDiff(r, p) → {set, old, new} · fixPayload(r, ฟอร์ม, เหตุผล) · fixLines(ครั้งที่แก้) → ['กล่อง: 3 → 4']   ✏️ แก้หลังบันทึก
 *   origOf(r) → ค่าตอนส่งมอบ (ก่อนแก้ครั้งแรก) ใช้กับข้อความที่ผู้รับเซ็น
 *   monthKey(d) monthText(ym, full) addMonth(ym, k) monthRange(ym) daysIn(ym)   เดือนตามเวลาของเครื่อง ('2026-12')
 *   monthSum(recs, ym) → {n, orders, boxes, bad, wait, types, hours, days, peak, people, …}   📊 สรุปเดือน (หัวหน้า)
 *   monthSheets(s, p) → {list, sum}         ตาราง Excel: ทุกคันของเดือน + สรุป (p = เดือนก่อน เทียบ · ไม่มีก็ได้)
 */
(function (G) {
  'use strict';

  var APPS = ['Lalamove', 'Grab', 'LINE MAN', 'อื่นๆ'];
  var SLOTS = [
    { k: 'car', file: 'car.jpg', label: 'รถ + ทะเบียน', short: 'รูปรถ', hint: 'ให้เห็นป้ายทะเบียน' },
    { k: 'boxes', file: 'boxes.jpg', label: 'กล่องทั้งหมด', short: 'รูปกล่องทั้งหมด', hint: 'วางรวมกันให้นับได้' },
    { k: 'load', file: 'load.jpg', label: 'กล่องบนรถ', short: 'รูปกล่องบนรถ', hint: 'ตอนขึ้นรถแล้ว' },
  ];
  var EXTRA_MAX = 6;
  var ORDER_MAX = 30;
  var FILES_REQ = ['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png'];
  var FILE_RE = /^((car|boxes|load|x[1-6])\.jpg|sign\.png)$/;
  var ORDER_RE = /^[A-Z0-9][A-Z0-9_./#-]{2,39}$/;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var KEEP_MS = 365 * 86400000;      // รูปเก็บ 1 ปี
  var MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function str(v) { return v == null ? '' : String(v); }
  function squash(s) { return str(s).replace(/\s+/g, ' ').trim(); }
  function len(s) { return Array.from(s).length; }

  /* ── เลขออเดอร์ ── */
  function normOrder(s) { return str(s).replace(/\s+/g, '').toUpperCase(); }
  function validOrder(s) { return ORDER_RE.test(s); }
  /** เลขออเดอร์ทุกตัวในข้อความ LINE — รูปเดียวกับ ShiftLog.errOrderId (ตัวแรกตรงกันเสมอ) แต่เก็บทุกตัว ไม่ซ้ำ */
  function orderIds(text) {
    var re = /(^|[^A-Za-z0-9])([A-Za-z]{2,4}-\d{4,})(?![0-9])/g, out = [], m, t = str(text);
    while ((m = re.exec(t))) {
      var id = m[2].toUpperCase();
      if (out.indexOf(id) < 0) out.push(id);
      if (m[0] === '') re.lastIndex++;
    }
    return out;
  }
  /**
   * เติมเลขออเดอร์ — paste = วางข้อความแชท: หยิบเฉพาะเลขในข้อความ (ไม่เจอ = none)
   * ไม่ใช่ paste = พิมพ์ / สแกน: คั่นด้วยเว้นวรรค จุลภาค ขึ้นบรรทัด · ตัวที่รูปแบบผิดอยู่ใน bad
   */
  function addOrders(list, text, paste) {
    var cur = (list || []).slice(), added = [], dup = [], bad = [];
    var got = paste ? orderIds(text) : str(text).split(/[\s,;]+/).map(normOrder).filter(Boolean);
    got.forEach(function (o) {
      if (!validOrder(o)) { bad.push(o); return; }
      if (cur.indexOf(o) >= 0) { if (dup.indexOf(o) < 0) dup.push(o); return; }
      if (cur.length >= ORDER_MAX) { bad.push(o); return; }
      cur.push(o); added.push(o);
    });
    return { list: cur, added: added, dup: dup, bad: bad, none: !!paste && !got.length };
  }
  /**
   * เลขออเดอร์ในฟอร์มที่เคยส่งมอบไปแล้ว — เทียบกับรายการที่โหลดไว้ (บนฐาน + ที่ค้างในเครื่อง)
   * self = id ของฟอร์มนี้ (ไม่นับตัวเอง) · คืนครั้งล่าสุดของแต่ละเลข ตามลำดับในฟอร์ม
   */
  function seenBefore(orders, recs, self) {
    var last = {};
    (recs || []).forEach(function (r) {
      if (!r || !r.id || r.id === self) return;
      var t = Date.parse(r.at || r.dev_at) || 0;
      (r.orders || []).forEach(function (o) {
        var k = normOrder(o);
        if (!last[k] || t > last[k].t) last[k] = { t: t, r: r };
      });
    });
    var out = [];
    (orders || []).forEach(function (o) {
      var k = normOrder(o), x = last[k];
      if (!x || out.some(function (y) { return y.o === k; })) return;
      out.push({ o: k, id: x.r.id, at: x.r.at || x.r.dev_at || null, type: typeText(x.r), by: str(x.r.by) });
    });
    return out;
  }

  /* ── รูป ── */
  function fitSize(w, h, max) {
    max = max || 1280; w = Math.max(1, Math.round(w || 1)); h = Math.max(1, Math.round(h || 1));
    var k = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }
  /** เป้า ~150 KB ต่อรูป — ใหญ่เกิน 260 KB ลดคุณภาพทีละขั้น 0.7 → 0.6 → 0.5 (ไม่ต่ำกว่านั้น) */
  var Q_STEPS = [0.7, 0.6, 0.5], Q_MAX_BYTES = 260 * 1024;
  function nextQuality(bytes, q) {
    if (bytes <= Q_MAX_BYTES) return null;
    var i = Q_STEPS.indexOf(q);
    return i >= 0 && i < Q_STEPS.length - 1 ? Q_STEPS[i + 1] : null;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /** 22 ธ.ค. 69 14:05 (ปี พ.ศ. 2 หลัก · เวลาของเครื่อง) */
  function whenText(d) {
    d = d instanceof Date ? d : new Date(d);
    if (isNaN(d)) return '';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + pad((d.getFullYear() + 543) % 100) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function dayKey(d) { d = d instanceof Date ? d : new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  /** ตัวหนังสือบนรูป: เลขออเดอร์ (เกิน 3 เลขย่อ +n) · วันเวลา · ชื่อคนถ่าย */
  function stampLines(orders, at, name) {
    var o = (orders || []).slice(0, 3).join(' ') + ((orders || []).length > 3 ? ' +' + (orders.length - 3) : '');
    return [o || 'ยังไม่ใส่เลขออเดอร์', whenText(at) + (name ? ' · ' + name : '')];
  }

  /* ── ฟอร์ม ── */
  /** draft = {kind, app, appOther, orders[], boxes, plate, receiver, bad, badNote, shots:{car, boxes, load}, extra:[…]}
   *  ไม่มีช่องลิงก์ติดตามแล้ว — คนกดเรียกรถไม่ใช่ Outbound จึงไม่มีลิงก์ (ร่างเก่าที่มี link = ไม่ส่ง) */
  function linkOk(s) { s = str(s).trim(); return !s || (/^https?:\/\/\S+$/i.test(s) && s.length <= 500); }
  function appName(d) { return d.app === 'อื่นๆ' ? (squash(d.appOther) || 'อื่นๆ') : str(d.app); }
  function check(d) {
    d = d || {}; var miss = [], sh = d.shots || {};
    if (d.kind !== 'app' && d.kind !== 'self') miss.push('ประเภท');
    else if (d.kind === 'app' && !d.app) miss.push('แอปขนส่ง');
    if (!(d.orders || []).length) miss.push('เลขออเดอร์');
    var b = Number(d.boxes);
    if (!(Number.isInteger(b) && b >= 1 && b <= 999)) miss.push('จำนวนกล่อง');
    SLOTS.forEach(function (s) { if (!sh[s.k]) miss.push(s.short); });
    return { ok: !miss.length, miss: miss };
  }
  function files(d) {
    var f = SLOTS.map(function (s) { return s.file; });
    ((d && d.extra) || []).slice(0, EXTRA_MAX).forEach(function (x, i) { f.push('x' + (i + 1) + '.jpg'); });
    f.push('sign.png');
    return f;
  }
  /** ชื่อผู้รับ: ใส่ไว้ = ตามนั้น · ไม่ใส่ = ไรเดอร์ <แอป> / ลูกค้ารับเอง — ไม่ต้องให้ไรเดอร์หรือลูกค้าพิมพ์ชื่อ เซ็นอย่างเดียว */
  function receiverOf(d, name) {
    d = d || {};
    var n = squash(name == null ? d.receiver : name);
    if (n) return n.slice(0, 60);
    return d.kind === 'self' ? 'ลูกค้ารับเอง' : ('ไรเดอร์ ' + appName(d)).trim();
  }
  function payload(d, receiver, devAt) {
    return {
      id: d.id, kind: d.kind, app: d.kind === 'app' ? appName(d) : '', orders: (d.orders || []).slice(), boxes: Number(d.boxes),
      plate: squash(d.plate), link: '', plate_ok: null, bad: !!d.bad, bad_note: d.bad ? str(d.badNote).trim() : '',
      receiver: receiverOf(d, receiver), files: files(d), dev_at: devAt ? new Date(devAt).toISOString() : new Date().toISOString(),
    };
  }
  /** ข้อความที่ผู้รับเซ็นรับรอง */
  function statement(d) {
    var n = Number(d.boxes) || 0, o = (d.orders || []).join(', ');
    return 'รับสินค้า ' + n + ' กล่อง ออเดอร์ ' + (o || '—') +
      (d.bad ? ' ครบตามจำนวน · รับทราบว่ากล่องมีปัญหา' + (str(d.badNote || d.bad_note).trim() ? ': ' + str(d.badNote || d.bad_note).trim() : '')
        : ' สภาพเรียบร้อย ครบตามจำนวน');
  }
  function typeText(r) { return r.kind === 'self' ? 'ลูกค้ารับเอง' : (r.app || 'แอปขนส่ง'); }

  /* ── ✏️ แก้รายการหลังบันทึก — กฎชุดเดียวกับ pickup_fix (supabase/team.sql) ──
   * คนบันทึกแก้ของตัวเองได้ภายใน 24 ชม. · หัวหน้า / หัวหน้ากะแก้ได้ทุกคัน · ต้องมีเหตุผล · ไม่เกิน 20 ครั้งต่อคัน */
  var FIX_HOURS = 24, FIX_MAX = 20, WHY_MAX = 100;
  var FIX_WHY = ['พิมพ์เลขออเดอร์ผิด', 'ลืมใส่เลขออเดอร์', 'นับกล่องผิด', 'เลือกแอปผิด', 'พิมพ์ทะเบียนผิด'];
  function has(p, k) { return Object.prototype.hasOwnProperty.call(p, k) && p[k] !== undefined; }
  /** ปุ่ม ✏️ โชว์ไหม (ฐานตรวจซ้ำเอง) · ยังไม่ส่งขึ้น = ยังแก้ไม่ได้ */
  function canFix(r, role, now) {
    if (!r || r.local || !r.id) return false;
    if ((r.fixes || []).length >= FIX_MAX) return false;
    if (role === 'head' || role === 'lead') return true;
    if (role !== 'staff' || !r.mine) return false;
    return Date.parse(r.at) >= (now instanceof Date ? +now : (now || Date.now())) - FIX_HOURS * 3600000;
  }
  /**
   * ค่าใหม่ของรายการ r ตาม p (ช่องที่ไม่ส่ง = คงเดิม) → {set: ค่าใหม่ทุกช่อง, old, new: เฉพาะช่องที่เปลี่ยน}
   * ผิดกฎ / ไม่มีอะไรเปลี่ยน = throw (ลำดับข้อความเดียวกับฐาน)
   */
  function fixDiff(r, p) {
    var kind = has(p, 'kind') && p.kind !== null ? str(p.kind) : r.kind;
    if (kind !== 'app' && kind !== 'self') throw fail('เลือกประเภท: แอปขนส่ง หรือ ลูกค้ารับเอง');
    var app = kind === 'app' ? squash(has(p, 'app') && p.app !== null ? p.app : r.app) : '';
    if (kind === 'app' && !app) throw fail('เลือกแอปขนส่ง');
    if (len(app) > 40) throw fail('ชื่อแอปยาวเกิน 40 ตัว');
    var orders = has(p, 'orders') ? cleanOrders(p.orders) : r.orders.slice();
    if (has(p, 'boxes') && !boxesOk(p.boxes)) throw fail('จำนวนกล่องต้องเป็น 1–999');
    var boxes = has(p, 'boxes') ? p.boxes : r.boxes;
    var plate = has(p, 'plate') ? squash(p.plate) : r.plate;
    if (len(plate) > 20) throw fail('ทะเบียนยาวเกิน 20 ตัว');
    var bad = has(p, 'bad') ? p.bad === true : !!r.bad;
    var note = !bad ? '' : has(p, 'bad_note') ? str(p.bad_note).trim() : r.bad_note;
    if (len(note) > 200) throw fail('หมายเหตุกล่องยาวเกิน 200 ตัว');
    var rcv = has(p, 'receiver') ? squash(p.receiver) : r.receiver;
    if (!rcv) throw fail('ใส่ชื่อผู้รับ');
    if (len(rcv) > 60) throw fail('ชื่อผู้รับยาวเกิน 60 ตัว');
    var set = { kind: kind, app: app, orders: orders, boxes: boxes, plate: plate, bad: bad, bad_note: note, receiver: rcv }, o = {}, n = {};
    Object.keys(set).forEach(function (k) {
      if (JSON.stringify(set[k]) !== JSON.stringify(r[k])) { o[k] = r[k]; n[k] = set[k]; }
    });
    if (!Object.keys(n).length) throw fail('ไม่มีอะไรเปลี่ยน');
    return { set: set, old: o, new: n };
  }
  /** ค่าในฟอร์มแก้ไข (แบบเดียวกับฟอร์มส่งมอบ: app / appOther / badNote) → p ส่งให้ pickup_fix */
  function fixPayload(r, d, why) {
    var kind = d.kind === 'self' ? 'self' : 'app', x = { kind: kind, app: d.app, appOther: d.appOther };
    var rv = squash(d.receiver);
    if (rv && rv === receiverOf(r, '')) rv = '';           // ชื่อที่แอปเติมให้ (ไรเดอร์ Grab) — เปลี่ยนประเภทแล้วเปลี่ยนตาม
    return {
      id: r.id, base: (r.fixes || []).length, why: squash(why), kind: kind, app: kind === 'app' ? appName(x) : '',
      orders: (d.orders || []).slice(), boxes: Number(d.boxes), plate: squash(d.plate), bad: !!d.bad, bad_note: d.bad ? str(d.badNote).trim() : '',
      receiver: receiverOf(x, rv),
    };
  }
  /** ค่าตอนส่งมอบ (ก่อนแก้ครั้งแรก) — ข้อความที่ผู้รับเซ็นจริง · ไม่เคยแก้ = r เดิม */
  function origOf(r) {
    var o = Object.assign({}, r);
    (r.fixes || []).slice().reverse().forEach(function (f) { Object.assign(o, (f && f.old) || {}); });
    return o;
  }
  /** ประวัติการแก้ 1 ครั้ง → บรรทัดภาษาคน เช่น 'เลขออเดอร์: CR-1 → CR-2' */
  function fixLines(f) {
    var o = (f && f.old) || {}, n = (f && f.new) || {}, out = [];
    var ty = function (x, k) { return k === 'self' ? 'ลูกค้ารับเอง' : (x || 'แอปขนส่ง'); };
    // เปลี่ยนประเภท = app เปลี่ยนด้วยเสมอ (ลูกค้ารับเอง app ว่าง) · เปลี่ยนแค่ app = เป็นแอปขนส่งทั้งก่อนและหลัง
    if ('kind' in n || 'app' in n) out.push('ประเภท: ' + ty(o.app, 'kind' in o ? o.kind : 'app') + ' → ' + ty(n.app, 'kind' in n ? n.kind : 'app'));
    if ('orders' in n) out.push('เลขออเดอร์: ' + (o.orders || []).join(', ') + ' → ' + (n.orders || []).join(', '));
    if ('boxes' in n) out.push('กล่อง: ' + o.boxes + ' → ' + n.boxes);
    if ('plate' in n) out.push('ทะเบียน: ' + (o.plate || '—') + ' → ' + (n.plate || '—'));
    if ('receiver' in n) out.push('ผู้รับ: ' + o.receiver + ' → ' + n.receiver);
    if ('bad' in n) out.push(n.bad ? 'กล่องมีปัญหา: ไม่มี → มี' : 'กล่องมีปัญหา: มี → ไม่มี');
    if ('bad_note' in n && n.bad_note) out.push('หมายเหตุกล่อง: ' + (o.bad_note || '—') + ' → ' + n.bad_note);
    return out;
  }

  /* ── กฎชุดเดียวกับ pickup_save (supabase/team.sql) — โหมดซ้อมใช้ ── */
  function cleanOrders(list) {
    var ord = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var o = normOrder(x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : x);
      if (!o || ord.indexOf(o) >= 0) return;
      if (!validOrder(o)) throw fail('เลขออเดอร์ "' + Array.from(o).slice(0, 40).join('') + '" ไม่ถูกต้อง');
      ord.push(o);
    });
    if (!ord.length) throw fail('ใส่เลขออเดอร์อย่างน้อย 1 เลข');
    if (ord.length > ORDER_MAX) throw fail('ใส่เลขออเดอร์ได้ไม่เกิน 30 เลขต่อคัน');
    return ord;
  }
  function boxesOk(n) { return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 999; }
  function clean(p, now) {
    now = now instanceof Date ? now : new Date(now || Date.now());
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
    if (!UUID_RE.test(str(p.id))) throw fail('รหัสรายการไม่ถูกต้อง');
    var kind = p.kind;
    if (kind !== 'app' && kind !== 'self') throw fail('เลือกประเภท: แอปขนส่ง หรือ ลูกค้ารับเอง');
    var app = kind === 'app' ? squash(p.app) : '';
    if (kind === 'app' && !app) throw fail('เลือกแอปขนส่ง');
    if (len(app) > 40) throw fail('ชื่อแอปยาวเกิน 40 ตัว');
    var ord = cleanOrders(p.orders);
    if (!boxesOk(p.boxes)) throw fail('จำนวนกล่องต้องเป็น 1–999');
    var plate = squash(p.plate);
    if (len(plate) > 20) throw fail('ทะเบียนยาวเกิน 20 ตัว');
    var link = str(p.link).trim();
    if (link && !(/^https?:\/\/\S+$/i.test(link) && len(link) <= 500)) throw fail('ลิงก์ติดตามต้องขึ้นต้นด้วย https://');
    var bad = p.bad === true, note = bad ? str(p.bad_note).trim() : '';
    if (len(note) > 200) throw fail('หมายเหตุกล่องยาวเกิน 200 ตัว');
    var rcv = squash(p.receiver);
    if (!rcv) throw fail('ใส่ชื่อผู้รับ');
    if (len(rcv) > 60) throw fail('ชื่อผู้รับยาวเกิน 60 ตัว');
    var f = (Array.isArray(p.files) ? p.files : []).map(str);
    var fok = FILES_REQ.every(function (x) { return f.indexOf(x) >= 0; }) && f.length <= 10 &&
      f.every(function (x, i) { return FILE_RE.test(x) && f.indexOf(x) === i; });
    if (!fok) throw fail('รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ');
    var dev = p.dev_at ? new Date(p.dev_at) : null;
    if (!dev || isNaN(dev) || dev - now > 600000 || now - dev > 30 * 86400000) dev = null;
    return { id: p.id, kind: kind, app: app, orders: ord, boxes: p.boxes, plate: plate, link: link, plate_ok: link ? p.plate_ok === true : null,
      bad: bad, bad_note: note, receiver: rcv, files: f, dev_at: dev ? dev.toISOString() : null };
  }

  /* ── รายการ ── */
  function match(r, q) {
    q = str(q).trim().toLowerCase();
    if (!q) return true;
    var hay = [(r.orders || []).join(' '), r.plate, str(r.plate).replace(/\s+/g, ''), r.receiver, r.by, r.app, r.kind === 'self' ? 'ลูกค้ารับเอง' : ''].join(' ').toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0 || hay.replace(/[\s-]+/g, '').indexOf(w.replace(/[\s-]+/g, '')) >= 0; });
  }
  /** ชิปกรองรายการ: all · today · week · bad กล่องมีปัญหา · wait ยังไม่ส่งขึ้น / รูปยังไม่ครบ */
  function chipOf(r, chip, now) {
    now = now instanceof Date ? now : new Date(now || Date.now());
    var at = new Date(r.at || r.dev_at || now);
    if (chip === 'today') return dayKey(at) === dayKey(now);
    if (chip === 'week') return now - at <= 7 * 86400000;
    if (chip === 'bad') return !!r.bad;
    if (chip === 'wait') return !!r.local || (!r.up_ok && !r.gone_at);
    return true;
  }
  function expired(r, now) { return Date.parse(r.at) < (now || Date.now()) - KEEP_MS; }

  /* ── 📊 สรุปเดือน — เดือนตามเวลาของเครื่อง (ไทย) · นับเฉพาะรายการที่ขึ้นระบบแล้ว ── */
  var MONTHS_F = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  function ymParts(ym) { var p = str(ym).split('-'); return [+p[0], +p[1]]; }
  function monthKey(d) { d = d instanceof Date ? d : new Date(d); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  /** 'ธ.ค. 2569' · full = 'ธันวาคม 2569' */
  function monthText(ym, full) { var p = ymParts(ym); return p[1] >= 1 && p[1] <= 12 ? (full ? MONTHS_F : MONTHS)[p[1] - 1] + ' ' + (p[0] + 543) : str(ym); }
  function addMonth(ym, k) { var p = ymParts(ym); return monthKey(new Date(p[0], p[1] - 1 + k, 1)); }
  /** [ms ต้นเดือน, ms ต้นเดือนถัดไป) */
  function monthRange(ym) { var p = ymParts(ym); return [new Date(p[0], p[1] - 1, 1).getTime(), new Date(p[0], p[1], 1).getTime()]; }
  function daysIn(ym) { var p = ymParts(ym); return new Date(p[0], p[1], 0).getDate(); }
  function atOf(r) { return Date.parse(r.at || r.dev_at); }
  function topOf(arr) { var t = { i: -1, n: 0 }; arr.forEach(function (v, i) { if (v > t.n) t = { i: i, n: v }; }); return t; }
  /**
   * สรุปทั้งเดือน — ออเดอร์นับไม่ซ้ำ (lines = นับทุกบรรทัด · dup = เลขที่ส่งมอบซ้ำ) · types มากสุดก่อน
   * hours[0..23] · days[0..วันสุดท้าย-1] = คัน · span = ชั่วโมงที่ควรโชว์ในกราฟ (อย่างน้อย 8–20)
   * peak = ชั่วโมงที่รถมามากสุด {h, n} · dpeak = วันที่ {d, n} · people = คนบันทึก มากสุดก่อน
   */
  function monthSum(recs, ym) {
    var rows = (recs || []).filter(function (r) { return r && r.id && isFinite(atOf(r)) && monthKey(new Date(atOf(r))) === ym; })
      .sort(function (a, b) { return atOf(a) - atOf(b); });
    var ord = {}, lines = 0, boxes = 0, bad = [], wait = 0, ty = {}, hours = [], days = [], who = {}, i;
    for (i = 0; i < 24; i++) hours.push(0);
    for (i = 0; i < daysIn(ym); i++) days.push(0);
    rows.forEach(function (r) {
      var t = new Date(atOf(r)), k = typeText(r), os = r.orders || [], b = Number(r.boxes) || 0;
      os.forEach(function (o) { lines++; ord[normOrder(o)] = 1; });
      boxes += b;
      if (r.bad) bad.push(r);
      if (!r.up_ok && !r.gone_at) wait++;
      var x = ty[k] || (ty[k] = { label: k, self: r.kind === 'self', n: 0, orders: 0, boxes: 0, pct: 0 });
      x.n++; x.orders += os.length; x.boxes += b;
      hours[t.getHours()]++; days[t.getDate() - 1]++;
      var w = squash(r.by) || '—'; who[w] = (who[w] || 0) + 1;
    });
    var n = rows.length, uniq = Object.keys(ord).length;
    var types = Object.keys(ty).map(function (k) { return ty[k]; })
      .sort(function (a, b) { return b.n - a.n || (a.self ? 1 : 0) - (b.self ? 1 : 0) || (a.label < b.label ? -1 : 1); });
    types.forEach(function (t) { t.pct = n ? Math.round(t.n / n * 100) : 0; });
    var self = types.filter(function (t) { return t.self; }).reduce(function (a, t) { return a + t.n; }, 0);
    var used = hours.map(function (v, h) { return v ? h : -1; }).filter(function (h) { return h >= 0; });
    var ph = topOf(hours), pd = topOf(days), active = days.filter(function (v) { return v > 0; }).length;
    return {
      ym: ym, n: n, orders: uniq, lines: lines, dup: lines - uniq, boxes: boxes, perCar: n ? Math.round(boxes / n * 10) / 10 : 0,
      bad: bad.length, badRows: bad, wait: wait, types: types, app: n - self, self: self,
      hours: hours, span: [Math.min(8, used.length ? used[0] : 8), Math.max(20, used.length ? used[used.length - 1] : 20)],
      days: days, peak: { h: ph.i, n: ph.n }, dpeak: { d: pd.i + 1, n: pd.n }, active: active, perDay: active ? Math.round(n / active * 10) / 10 : 0,
      people: Object.keys(who).map(function (k) { return { name: k, n: who[k] }; }).sort(function (a, b) { return b.n - a.n || (a.name < b.name ? -1 : 1); }),
      rows: rows,
    };
  }
  /** '2 ครั้ง · ล่าสุด: พิมพ์เลขออเดอร์ผิด (เลขออเดอร์: CR-1 → CR-2)' · ไม่เคยแก้ = '' */
  function fixText(r) {
    var f = r.fixes || [], l = f[f.length - 1];
    return l ? f.length + ' ครั้ง · ล่าสุด: ' + str(l.why) + (fixLines(l).length ? ' (' + fixLines(l).join(' · ') + ')' : '') : '';
  }
  function hourText(h) { return pad(h) + ':00–' + pad(h) + ':59'; }
  function hm(r) { var t = new Date(atOf(r)); return pad(t.getHours()) + ':' + pad(t.getMinutes()); }
  /** ตาราง Excel — list = ทุกคันของเดือน (เก่าก่อน) · sum = ตัวเลขสรุป + แยกประเภท / ชั่วโมง / วัน / คนบันทึก · p = เดือนก่อน (ไม่มีก็ได้) */
  function monthSheets(s, p) {
    var list = [['วันที่', 'เวลา', 'ออเดอร์', 'จำนวนออเดอร์', 'ประเภท', 'แอป', 'กล่อง', 'ทะเบียน', 'ผู้รับ', 'ผู้ส่งมอบ', 'กล่องมีปัญหา', 'หมายเหตุ', 'รูป + ลายเซ็น', 'แก้ไขหลังบันทึก']]
      .concat(s.rows.map(function (r) {
        return [dayKey(new Date(atOf(r))), hm(r), (r.orders || []).join(', '), (r.orders || []).length, r.kind === 'self' ? 'ลูกค้ารับเอง' : 'แอปขนส่ง', r.kind === 'self' ? '' : str(r.app),
          Number(r.boxes) || 0, str(r.plate), str(r.receiver), str(r.by), r.bad ? 'มีปัญหา' : '', r.bad ? str(r.bad_note) : '',
          r.gone_at ? 'ลบรูปแล้ว (ครบ 1 ปี)' : r.up_ok ? 'ครบ' : 'ยังไม่ครบ', fixText(r)];
      }));
    var kpi = [['รถ (คัน)', 'n'], ['ออเดอร์ (ไม่นับซ้ำ)', 'orders'], ['กล่อง', 'boxes'], ['กล่องมีปัญหา (คัน)', 'bad'], ['รูปยังไม่ครบ (คัน)', 'wait'],
      ['ไรเดอร์แอปขนส่ง (คัน)', 'app'], ['ลูกค้ารับเอง (คัน)', 'self'], ['วันที่มีรถมา', 'active'], ['เฉลี่ยต่อวันที่มีรถมา (คัน)', 'perDay'], ['เฉลี่ยกล่องต่อคัน', 'perCar']];
    var sum = [['ส่งมอบด่วน · สรุป' + monthText(s.ym, true)], [], p ? ['', monthText(s.ym), monthText(p.ym)] : ['', monthText(s.ym)]]
      .concat(kpi.map(function (k) { return p ? [k[0], s[k[1]], p[k[1]]] : [k[0], s[k[1]]]; }));
    if (s.dup) sum.push(['เลขออเดอร์ที่ส่งมอบซ้ำ', s.dup]);
    sum.push([], ['ใครมารับ', 'คัน', '%', 'ออเดอร์', 'กล่อง']);
    s.types.forEach(function (t) { sum.push([t.label, t.n, t.pct, t.orders, t.boxes]); });
    sum.push([], ['ช่วงเวลา', 'คัน']);
    for (var h = s.span[0]; h <= s.span[1]; h++) sum.push([hourText(h), s.hours[h]]);
    sum.push([], ['วันที่', 'คัน']);
    s.days.forEach(function (v, i) { sum.push([s.ym + '-' + pad(i + 1), v]); });
    sum.push([], ['ผู้ส่งมอบ', 'คัน']);
    s.people.forEach(function (x) { sum.push([x.name, x.n]); });
    return { list: list, sum: sum };
  }

  /* ── ส่งของที่ค้างในเครื่องขึ้น (เน็ตอ่อน) ──
   * item = {id, uid, mode, p, blobs:{ไฟล์: Blob}, done:[ไฟล์ที่ขึ้นแล้ว], saved, rec, err, tries}
   * api = PickupDB (save upload upDone) · box = ที่เก็บในเครื่อง (outPut outDel)
   * ทำทีละขั้น จำทุกขั้น — หลุดตรงไหนก็ต่อจากตรงนั้น · ส่งซ้ำได้ (id เดิม / ไฟล์มีแล้ว = ผ่าน)
   */
  async function syncOne(item, api, box) {
    item.done = item.done || [];
    if (!item.saved) { item.rec = await api.save(item.p); item.saved = true; await box.outPut(item); }
    var names = (item.p && item.p.files) || [];
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      if (item.done.indexOf(n) >= 0) continue;
      var b = item.blobs && item.blobs[n];
      if (!b) throw fail('ไม่พบรูป ' + n + ' ในเครื่องนี้');
      await api.upload(item.id, n, b);
      item.done.push(n);
      await box.outPut(item);
    }
    var r = await api.upDone(item.id);
    if (r && r.ok) { await box.outDel(item.id); return item.rec; }
    var miss = (r && r.missing) || [];
    item.done = item.done.filter(function (x) { return miss.indexOf(x) < 0; });
    await box.outPut(item);
    throw fail('รูปยังขึ้นไม่ครบ (' + miss.join(', ') + ') — จะส่งใหม่');
  }
  /** ส่งทุกรายการที่ค้าง (ของบัญชีนี้ในโหมดนี้) · คืน {sent:[rec], left, err} — ไม่ throw */
  async function syncAll(items, api, box) {
    var sent = [], left = 0, err = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      try { sent.push(await syncOne(it, api, box)); }
      catch (e) {
        left++; err = err || str(e && e.message || e);
        it.err = str(e && e.message || e); it.tries = (it.tries || 0) + 1; it.tried = Date.now();
        try { await box.outPut(it); } catch (x) {}
      }
    }
    return { sent: sent, left: left, err: err };
  }
  /** รายการอายุครบ 1 ปี: ลบไฟล์ผ่าน Storage API แล้วบอกฐานว่าลบแล้ว (ตัวหนังสือเก็บต่อ) · คืนจำนวนรายการ */
  async function purge(api) {
    var due = await api.due(), n = 0;
    for (var i = 0; i < due.length; i++) {
      var d = due[i];
      await api.remove((d.files || []).map(function (f) { return d.id + '/' + f; }));
      await api.gone(d.id);
      n++;
    }
    return n;
  }

  G.TeamPickup = {
    APPS: APPS, SLOTS: SLOTS, EXTRA_MAX: EXTRA_MAX, ORDER_MAX: ORDER_MAX, FILES_REQ: FILES_REQ, KEEP_MS: KEEP_MS, Q_STEPS: Q_STEPS, Q_MAX_BYTES: Q_MAX_BYTES,
    orderIds: orderIds, addOrders: addOrders, seenBefore: seenBefore, normOrder: normOrder, validOrder: validOrder,
    fitSize: fitSize, nextQuality: nextQuality, stampLines: stampLines, whenText: whenText, dayKey: dayKey,
    linkOk: linkOk, appName: appName, receiverOf: receiverOf, check: check, files: files, payload: payload, statement: statement, typeText: typeText, clean: clean,
    match: match, chipOf: chipOf, expired: expired, syncOne: syncOne, syncAll: syncAll, purge: purge, fail: fail,
    FIX_HOURS: FIX_HOURS, FIX_MAX: FIX_MAX, WHY_MAX: WHY_MAX, FIX_WHY: FIX_WHY, canFix: canFix, fixDiff: fixDiff, fixPayload: fixPayload, fixLines: fixLines, origOf: origOf,
    monthKey: monthKey, monthText: monthText, addMonth: addMonth, monthRange: monthRange, daysIn: daysIn, monthSum: monthSum, monthSheets: monthSheets, hourText: hourText,
  };
})(typeof window !== 'undefined' ? window : globalThis);
