/**
 * @file scan-core.js — กติกาการยิงตรวจสินค้า (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต) ใช้ชุดเดียวกันทั้งคอมและ PDA
 *
 * ทุกอย่างที่เกิดขึ้น = เหตุการณ์ 1 ก้อน (emit) · สถานะของใบเปลี่ยนได้ทางเดียวคือ apply(ใบ, เหตุการณ์)
 *   apply ตัวนี้คือกติกาเดียวกับ scan_sync ใน supabase/team.sql — เทสต์สุ่มยิงเทียบสองทางใน src/data/team-scan-db.test.js
 *   แก้ที่นี่ต้องแก้ใน SQL ด้วย
 *
 * ใบ    = {id, code, so, car, lab, truck, day, items:[{s: รหัส, q: จำนวน}], got:{รหัส: ยิงแล้ว}, multi, boxes, st, open, open_by, at, sn, why, to_day, note, carton, src, pull, chg}
 *   st  = wait รอตรวจ · hold พักไว้ · done ตรวจแล้ว · cancel ยกเลิก · post เลื่อนส่ง
 * เหตุการณ์ = {id, k, l: ใบ, s: รหัส, n: ชิ้น, st: เครื่อง, sn: ชื่อเครื่อง, t: เวลา ISO, x: {…}, no: ไม่นับเพราะ}
 * เครื่อง = station(id, ชื่อ) — โหมด check ถือทีละใบ (cur) · โหมด wall ถือทีละผนัง 12 ช่อง (wall = ใบในแต่ละช่อง) ใบในช่องยังเป็นของเครื่องนี้แม้สลับไปโหมด check
 * scan(db, เครื่อง, เลขที่ยิงได้, เวลา ms) · answer(db, เครื่อง, 'QA' | 'RT' | false, เวลา) ตอบว่าชิ้นนี้มาจากไหน → {sound: ok|open|done|bad|warn|slot|'', say, view, loop, stop, again, step}
 *
 * KEX: 1 ออเดอร์ Tracking เดียว หลายกล่อง (multi) — ยิงใบเดิมซ้ำตอนกล่องนี้มีของแล้ว = ขึ้นกล่องถัดไป
 * ของพิเศษไม่มีบาร์โค้ด (bare: รหัสแทน NOSKU-… จาก scan-read.js): ยิงไม่ได้ คนกด ใส่แล้ว (tick) จดเป็น hand · ยังไม่กด ใบไม่ครบ
 * เลขใบ: KEX / Best = Tracking · Business Idea / รถบริษัท = เลขออเดอร์ (หลายใบใช้เลขเดียวกัน เลือกใบจากของชิ้นแรกที่ยิง — via = เลขที่ยิงมา)
 * ของที่ต้องเบิกจากทีม QA หรือกอง Return: รหัสและบาร์โค้ดเดียวกับของใหม่ → เก็บเป็นรหัสเดิมต่อท้าย #QA / #RT (src บอกว่ามาจากไหน · tag ต่อท้าย · plain ตัดออก) ทุกที่ที่เทียบของนับของจึงแยกกองกันเอง
 *   ใบ / ช่องไหนยังขาดตัวที่มาจาก QA หรือ Return ยิงแล้วต้องถามคนก่อน (st.ask → answer)
 * เลขที่ยิงต้องตรงทั้งตัวเท่านั้น ไม่เดา · ไม่รู้จัก = ไม่นับ ส่งให้หัวหน้าจับคู่
 * ยิงไม่ติด: พิมพ์ 4 ตัวท้ายจากป้าย (tailItem / tailLabel) ได้ตัวเลือกมาก่อน แล้วส่งรหัสเต็มเข้า scan เหมือนยิงจริง · st.typed = พิมพ์แทนการยิง จดใน x.typed
 */
(function (G) {
  'use strict';

  const up = (s) => String(s === null || s === undefined ? '' : s).trim().toUpperCase();
  const two = (n) => String(n).padStart(2, '0');
  const ms = (t) => (typeof t === 'number' ? t : t ? Date.parse(t) : NaN);
  /** เวลา (ms / ISO) → 'HH:MM' ตามเวลาของเครื่อง */
  const hm = (t) => { const d = new Date(ms(t)); return isNaN(d) ? '' : two(d.getHours()) + ':' + two(d.getMinutes()); };
  /** เวลา → 'YYYY-MM-DD' ตามเวลาไทย (เหมือน team_private.bkk ในฐาน) */
  const dayOf = (t) => new Date(ms(t) + 7 * 3600000).toISOString().slice(0, 10);
  const dm = (day) => (day ? day.slice(8, 10) + '/' + day.slice(5, 7) : '');
  const uid = () => {
    if (G.crypto && G.crypto.randomUUID) return G.crypto.randomUUID();
    const b = G.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };

  /* ของที่ไม่ได้มาจากกองปกติ {ท้ายรหัส: ชื่อที่คนอ่าน} · ฐานใช้คำเดียวกัน (#QA / #RT ใน supabase/team.sql) */
  const SRC = { QA: 'QA', RT: 'Return' }, src = (s) => { s = String(s); const k = s.slice(-2); return s.charAt(s.length - 3) === '#' && SRC[k] ? k : ''; }, srcn = (s) => SRC[src(s)] || '', plain = (s) => (src(s) ? String(s).slice(0, -3) : s), tag = (s, k) => plain(s) + (k ? '#' + k : '');

  const CMD = { 'CMD-GO': 'go', 'CMD-QA': 'QA', 'CMD-RT': 'RT', 'CMD-BOX': 'box', 'CMD-HOLD': 'hold', 'CMD-REDO': 'redo', 'CMD-TICK': 'tick' };
  const BAD = ['size', 'item', 'over', 'cancel', 'post', 'slotbad'];        // จับได้ก่อนส่งผิด
  const LEAD = ['set-cancel', 'set-post', 'restore', 'reset', 'keep'];      // เฉพาะหัวหน้า / หัวหน้ากะ
  const HEAD = ['pass'];                                                    // เฉพาะหัวหน้า: ให้ผ่านโดยไม่ยิง
  const PASS = ['ทดลองระบบ', 'ตรวจด้วยตาแล้ว', 'เครื่องยิงเสีย'];              // เหตุผลที่ให้ผ่าน (เก็บใน why) · ตัวแรกไม่เข้าไฟล์ส่ง Inventory (team_private.inv_list)
  const KINDS = ['open', 'resume', 'take', 'close', 'ok', 'hand', 'done', 'hold', 'redo', 'carton', 'newbox', 'due', 'pulled'].concat(LEAD, HEAD,
    BAD, ['changed', 'unlock', 'unknown', 'nolabel', 'clip']);

  /** 'ผ้านวม C 6 ฟุต' / 'ผ้าปู 6x6.5 ฟุต' → {base:'ผ้านวม C', size:6, unit:'ฟุต'} (ความกว้าง) — ใช้เทียบว่าหยิบผิดไซซ์หรือผิดชิ้น
   *  ชื่อจาก ERP ใส่ไซซ์ไว้กลางชื่อ: 'ที่นอน 6FT รุ่น A' → base 'ที่นอน รุ่น A' */
  const FT = /(^|[^\d.a-z])(\d+(?:\.\d+)?)(?:\s*[x×*]\s*\d+(?:\.\d+)?)?\s*(?:ฟุต|ft\.?)(?![a-z])/i;
  function parts(name) {
    const f = FT.exec(name || ''), rest = f ? name.slice(f.index + f[0].length) : '';
    if (f && !FT.test(rest)) return { base: (name.slice(0, f.index + f[1].length) + ' ' + rest).replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim(), size: +f[2], unit: 'ฟุต' };
    const m = /^(.*?)\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*\d+(?:\.\d+)?)?\s*(ฟุต|ft\.?|นิ้ว|ซม\.?)\s*$/i.exec(name || '');
    return m ? { base: m[1], size: +m[2], unit: m[3] } : { base: name || '', size: null, unit: '' };
  }

  /* ══ ข้อมูลในเครื่อง ══ */
  function create(o) {
    o = o || {};
    const db = { L: [], P: {}, N: new Map(), bar: new Map(), ev: [], cartons: {}, on: o.on || null };
    Object.keys(o.products || {}).forEach((k) => addProduct(db, k, o.products[k]));
    (o.cartons || []).forEach((c) => { db.cartons['BOX-' + up(c)] = up(c); });
    db.L = (o.labels || []).map(mk); index(db);
    return db;
  }
  /** แถวจากฐาน / ไฟล์ → ใบเต็มรูป (ฐานตัดช่องว่างออกเพื่อประหยัดเน็ต) */
  function mk(u) {
    const o = Object.assign({ id: u.code, code: u.id, so: '', car: '', lab: '', truck: '', day: '', items: [], got: {}, multi: false, boxes: null, st: 'wait', open: null, open_by: '',
      at: null, sn: '', why: '', to_day: null, note: '', carton: '', src: '', pull: false, chg: null, con: '', in_at: null, late_min: null, re: null, pk: null }, u);
    if (o.multi && !o.boxes) o.boxes = [{}];
    return o;
  }
  /** สำเนาที่แก้ได้โดยไม่กระทบของเดิม */
  const copy = (u) => Object.assign({}, u, { got: Object.assign({}, u.got), boxes: u.boxes && u.boxes.map((b) => Object.assign({}, b)) });
  function addProduct(db, sku, p) {
    sku = plain(up(sku));
    const q = db.P[sku] = Object.assign({ n: sku, bars: [] }, db.P[sku], p);
    if (!q.n) q.n = sku;
    if (q.at !== q.n) { const N = db.N, old = N.get(q.at); if (old) old.delete(sku); if (!N.has(q.n)) N.set(q.n, new Set()); N.get(q.n).add(sku); q.at = q.n; }
    Object.assign(q, parts(q.n));
    q.bars.forEach((b) => db.bar.set(up(b), sku));
    db.bar.set(sku, sku);
  }
  const skel = (c) => c.replace(/\d/g, '9');
  function index(db) {
    db.code = new Map(); db.id = new Map(); db.skel = new Set();
    const put = (k, u) => { k = up(k); if (!k) return; const a = db.code.get(k); if (!a) db.code.set(k, [u]); else if (!a.includes(u)) a.push(u); };
    db.L.forEach((u) => { db.id.set(u.id, u); put(u.code, u); db.skel.add(skel(up(u.code))); });
    db.L.forEach((u) => put(u.so, u));
  }
  const need = (u) => u.items.reduce((a, i) => a + i.q, 0);
  const have = (u) => u.items.reduce((a, i) => a + (u.got[i.s] || 0), 0);
  const left = (u) => need(u) - have(u);
  /** หัวหน้าให้ผ่าน ไม่ได้ยิงครบ · โลจิสไม่ได้ยอดที่ยิงกับชื่อเครื่อง จึงไม่รู้ (เห็นเป็นแพ็กแล้วเฉย ๆ) */
  const passed = (u) => u.st === 'done' && !!u.sn && left(u) > 0;
  const rem = (u, sku) => { const i = u.items.find((x) => x.s === sku); return i ? i.q - (u.got[sku] || 0) : 0; };
  const bare = (s) => String(s).indexOf('NOSKU-') === 0;
  /** both = ยังขาดกี่ชิ้น นับทุกกองที่ใช้บาร์โค้ดเดียวกัน · asks = ใบพวกนี้ยังรอของจากกองไหนบ้างนอกจากของใหม่ → ['QA', 'RT'] */
  const FROM = Object.keys(SRC), both = (u, s) => rem(u, s) + FROM.reduce((n, k) => n + rem(u, tag(s, k)), 0), asks = (L, s) => FROM.filter((k) => L.some((u) => rem(u, tag(s, k)) > 0));
  /** ที่ยิงได้ยิงครบแล้ว เหลือแต่ของไม่มีบาร์โค้ด → [ของที่ต้องกด] · ยังมีของให้ยิง = [] */
  const tail = (u) => { const l = u.items.filter((i) => rem(u, i.s) > 0); return l.every((i) => bare(i.s)) ? l : []; };
  /** ใบที่แบ่งหลายกล่องโดยใช้เลขเดียวกันทุกกล่อง (KEX) · ใบของแถมรถบริษัทใช้เลขร่วมกับใบที่นอน ยิงซ้ำไม่ได้แปลว่ากล่องใหม่ */
  const again = (u) => u.multi && u.id === u.code && need(u) > 1;
  const sig = (items) => (items || []).map((i) => i.s + '×' + i.q).join('|');
  const byId = (db, id) => (id && db.id.get(id)) || null;
  const cur = (db, st) => byId(db, st.cur);
  const sibs = (db, u) => (u.so ? (db.code.get(up(u.so)) || []).filter((x) => x.so === u.so && x !== u) : []);
  const prod = (db, sku) => { const k = plain(sku); return db.P[k] || (addProduct(db, k, {}), db.P[k]); };
  /** ชื่อเดียวกันแต่คนละรหัส (ไฟล์ไม่บอกไซซ์) → เลขท้ายที่แยกกันได้ เช่น '084' · ชื่อไม่ซ้ำใคร = '' */
  function twin(db, sku) {
    sku = plain(sku); const N0 = db.N.get(prod(db, sku).n); if (!N0 || N0.size < 2 || bare(sku)) return '';
    const N = new Set(Array.from(N0).filter((x) => !bare(x))); if (N.size < 2) return '';
    for (let k = 3; k < sku.length; k++) { const z = sku.slice(-k); if (Array.from(N).every((x) => x === sku || !x.endsWith(z))) return z; }
    return sku;
  }
  /** ขนาดกล่องของคลัง เล็กไปใหญ่ · ใช้เมื่อหัวหน้ายังไม่ได้ตั้งเอง */
  const CARTONS = ['XS', 'S', 'M', 'L', 'L1', 'L2', 'L3', 'XL', 'XL1'];
  /** ขนาดกล่องที่ไฟล์บังคับ (ของแถม Business Idea) · ไม่บังคับ = '' */
  const wants = (u) => { const m = /ใส่กล่อง ([^/]+?)(?= \/ |$)/.exec((u && u.note) || ''); return m ? up(m[1]) : ''; };
  const dead = (u) => u.st === 'cancel' || u.st === 'post';
  const todo = (u) => u.st === 'wait' || u.st === 'hold';
  const free = (u, st) => todo(u) && (!u.open || u.open === st.id) && !st.wall.includes(u.id);
  const SLOTS = 12;
  const station = (id, name) => ({ id, name, cur: null, last: null, via: '', hand: [], lock: null, view: null, mode: 'check', pend: null, ask: null, wall: Array(SLOTS).fill(null), sigs: {}, sig: '' });
  /** เลขใบในระบบ → คำที่คนอ่านรู้เรื่อง: 'XX-1#TG' → 'XX-1 ของแถม' */
  const say = (id) => String(id).replace(/#TG$/, ' ของแถม').replace(/#T(\d+)$/, ' ใบที่ $1').replace(/#(\d+)$/, ' กล่อง $1');

  /* ══ กติกาสถานะของใบ — ชุดเดียวกับ scan_sync ในฐาน ══
   * คืน '' = นับ · อย่างอื่น = ไม่นับเพราะ: cancel / post / done (ใบจบไปแล้ว) · held (ไม่ได้ถืออยู่) · over (เกิน) · short (ยังไม่ครบ) · live · bad */
  function wipe(u) { u.got = {}; u.at = null; u.sn = ''; u.why = ''; u.carton = ''; u.boxes = u.multi ? [{}] : null; }
  function letGo(u) { u.open = null; u.open_by = ''; }
  function apply(u, e) {
    const x = e.x || {}, mine = u.open === e.st;
    switch (e.k) {
      case 'open': case 'resume': case 'take':
        if (dead(u) || u.st === 'done') return u.st;
        if (u.open && !mine && e.k !== 'take') return 'held';
        u.st = 'wait'; u.why = ''; u.open = e.st; u.open_by = e.sn; return '';
      case 'close':
        if (!mine) return 'held';
        letGo(u); return '';
      case 'ok': case 'hand': case 'redo': case 'newbox': case 'hold': {
        if (dead(u)) { if (e.k === 'hold') u.pull = true; return u.st; }
        if (u.st === 'done') return 'done';
        if (!mine) return 'held';
        if (e.k === 'redo') { u.got = {}; u.boxes = u.multi ? [{}] : null; return ''; }
        if (e.k === 'newbox') { if (!u.multi) return 'bad'; u.boxes.push({}); return ''; }
        if (e.k === 'hold') { u.st = 'hold'; u.why = x.why || ''; letGo(u); return ''; }
        const n = e.n || 1;
        if (n > rem(u, e.s)) return 'over';
        u.got[e.s] = (u.got[e.s] || 0) + n;
        if (u.multi) { const b = u.boxes[u.boxes.length - 1]; b[e.s] = (b[e.s] || 0) + n; }
        return '';
      }
      case 'done':
        if (dead(u)) { u.pull = true; return u.st; }
        if (u.st === 'done') return 'done';
        if (!mine) return 'held';
        if (left(u)) { u.st = 'hold'; u.why = 'ของในใบเปลี่ยน ตรวจใหม่'; letGo(u); return 'short'; }
        u.st = 'done'; u.at = e.t; u.sn = e.sn; letGo(u); return '';
      case 'pass':
        if (dead(u)) return u.st;
        if (u.st === 'done') return 'done';
        u.st = 'done'; u.at = e.t; u.sn = e.sn; u.why = x.why || ''; letGo(u); return '';
      case 'carton':
        if (dead(u)) return u.st;
        if (!mine && u.st !== 'done') return 'held';
        u.carton = x.c || ''; return '';
      case 'due':
        if (u.st === 'post' && u.to_day && u.to_day <= dayOf(e.t)) { wipe(u); u.st = 'wait'; u.to_day = null; u.src = ''; u.pull = false; return ''; }
        return dead(u) ? u.st : '';
      case 'pulled':
        if (u.pull) { u.pull = false; if (dead(u)) wipe(u); }
        return '';
      case 'set-cancel': case 'set-post':
        u.pull = u.pull || u.st === 'done' || have(u) > 0;
        u.st = e.k.slice(4); u.src = 'hand'; if (!u.pull || !u.at) u.why = ''; u.re = null; letGo(u);        // กล่องที่ปิดแล้วยังอยู่ = กลับมาส่งได้เลย เหตุผลที่ให้ผ่านต้องอยู่ด้วย
        u.to_day = (e.k === 'set-post' && x.to) || null; return '';
      case 'restore':
        if (!dead(u)) return 'live';
        if (u.pull && u.at) u.st = 'done'; else { u.st = 'wait'; wipe(u); }      // กล่องยังไม่ถูกดึง = ใช้ได้เลย
        u.pull = false; u.to_day = null; u.src = ''; u.re = null; return '';
      case 'reset':
        if (dead(u)) return u.st;
        if (u.at && dayOf(u.at) < dayOf(e.t)) u.pk = null;                         // ส่งไปวันก่อนแล้ว ของต้องหยิบใหม่
        if (u.chg) u.items = u.chg;
        u.chg = null; u.st = 'wait'; u.why = ''; u.pull = false; letGo(u); wipe(u); return '';
      case 'keep':
        u.chg = null; return '';
      default: return '';
    }
  }
  /** จดเหตุการณ์ + เปลี่ยนสถานะใบในเครื่องทันที (ส่งขึ้นฐานทีหลังโดย ScanSync ผ่าน db.on) */
  function emit(db, st, t, k, l, o) {
    o = o || {};
    const e = { id: uid(), k, st: st ? st.id : '', sn: st ? st.name : '', t: new Date(t).toISOString() };
    if (l) e.l = l;
    ['s', 'n', 'x'].forEach((f) => { if (o[f] !== undefined && o[f] !== '') e[f] = o[f]; });
    if (st && st.typed && ['open', 'resume', 'take', 'ok'].includes(k)) e.x = Object.assign({}, e.x, { typed: 1 });
    const u = byId(db, l), no = u ? apply(u, e) : '';
    if (no) e.no = no;
    db.ev.push(e);
    if (db.on) db.on(e);
    return e;
  }

  function out(st, sound, view, say, x) { st.view = view; return Object.assign({ sound, say: say || '', view }, x); }

  /** เลขใบหยิบ PK + วันเดือน + ลำดับของวัน (scan-pick.js num) */
  const SHEET = /^PK(\d\d)(\d\d)-?(\d{2,3})$/;

  /* ══ เลขที่ยิงมาคืออะไร — ต้องตรงทั้งตัวเท่านั้น ไม่เดา ══ */
  function resolve(db, raw) {
    const c = up(raw);
    if (CMD[c]) return { type: 'cmd', key: CMD[c] };
    const s = /^SLOT-?(\d+)$/.exec(c); if (s) return { type: 'slot', key: +s[1] };
    if (db.cartons[c]) return { type: 'carton', key: c };
    if (db.code.has(c)) return { type: 'label', key: c, list: db.code.get(c) };
    if (db.bar.has(c)) return { type: 'item', key: db.bar.get(c) };
    /* QR ต่อกล่องของ Business Idea (เลขออเดอร์-B2) = กล่องนั้นตรงตัว ไม่ต้องเลือกจากของ · ในระบบยังไม่ได้แยกกล่อง = เหมือนยิงเลขออเดอร์ */
    const m = /^(.+)-B(\d{1,2})$/.exec(c), l = m && (db.code.get(m[1]) || []).filter((u) => u.car === 'Business Idea' && up(u.code) === m[1]);
    if (l && l.length) { const u = l.find((x) => up(x.id) === m[1] + (+m[2] > 1 ? '#' + +m[2] : '')); return { type: 'label', key: m[1], list: u && l.length > 1 ? [u] : db.code.get(m[1]) }; }
    if (m && !db.code.has(m[1]) && m[1].length >= 5 && db.skel.has(skel(m[1]))) return { type: 'nolabel', key: m[1] };
    if (SHEET.test(c)) return { type: 'sheet', key: c };
    const is = (k) => db.code.has(k) || db.bar.has(k), known = Array.from(db.code.keys()).concat(Array.from(db.bar.keys()));
    if (known.some((k) => c.length > k.length && c.startsWith(k) && is(c.slice(k.length)))) return { type: 'double', key: c };
    if (c.length >= 5 && known.some((k) => k.length > c.length && (k.startsWith(c) || k.endsWith(c)))) return { type: 'half', key: c };
    return { type: c.length >= 8 && db.skel.has(skel(c)) ? 'nolabel' : 'unknown', key: c };
  }

  const idle = (st, s) => ({ k: 'idle', t: st.mode === 'wall' ? 'ยิงใบเข้าช่อง หรือยิงของ' : 'ยิงใบปะหน้า', s: s || (st.mode === 'wall' ? 'ยิงใบก่อน 1 ใบได้ 1 ช่อง แล้วยิงของทีละชิ้น' : 'หรือยิงของก่อนก็ได้') });
  const openView = (u, sku) => tail(u).length ? { k: 'open', t: 'เหลือของไม่มีบาร์โค้ด', s: 'ใส่กล่องแล้วกดปุ่ม ใส่แล้ว', last: sku || '' } : ({ k: 'open', t: have(u) ? 'อีก ' + left(u) + ' ชิ้น' : 'ยิงของ ' + left(u) + ' ชิ้น', s: '', last: sku || '' });
  /* เลขเดียวหลายใบและยังไม่ได้ยิงของ = ยังไม่รู้ว่าในมือคือใบไหน → [ใบที่เป็นไปได้] */
  const twins = (db, st, u) => sibs(db, u).filter((x) => up(u.code) !== st.via || up(x.code) === st.via);
  function maybe(db, st, u) {
    if (!st.via || have(u)) return [];
    const a = [u].concat(twins(db, st, u).filter((x) => free(x, st)));
    return a.some((x) => sig(x.items) !== sig(u.items)) ? a : [];
  }
  function curView(db, st, u) {
    const a = maybe(db, st, u); if (!a.length) return openView(u);
    return { k: 'open', t: 'ยิงของชิ้นแรก', s: 'เลขนี้มี ' + a.length + ' ใบ จอเลือกใบให้เอง', last: '', pick: a.map((x) => x.id) };
  }
  function base(db, st) {
    if (st.ask) return st.ask.view;
    if (st.mode === 'wall') return st.pend ? st.pend.view : idle(st);
    const u = cur(db, st);
    return u ? curView(db, st, u) : st.hand.length ? handView(db, st) : idle(st);
  }
  function handView(db, st) { return { k: 'hand', t: 'ยิงใบปะหน้า', s: 'มี ' + fits(db, st).length + ' ใบที่รอของชุดนี้' }; }
  function fits(db, st, extra) {
    const w = {}; st.hand.concat(extra || []).forEach((k) => { w[k] = (w[k] || 0) + 1; });
    const ks = Object.keys(w);
    return db.L.filter((u) => free(u, st) && ks.every((k) => both(u, k) >= w[k]));
  }
  function setLock(db, st, t, k, r, view, say, o) {
    emit(db, st, t, k, o && o.l, o); st.lock = { rtype: r.type, key: r.key, view, kind: k, label: view.label || '' };
    return out(st, 'bad', view, say, { loop: true });
  }
  const sizeSay = (p) => (p.size ? p.size + ' ' + (p.unit || 'ฟุต') : p.base);
  const keep = (db, st, v) => Object.assign({ k: 'warn', back: base(db, st) }, v);

  /** ชื่อรุ่นคล้ายกันแค่ไหน 0–1 (คำแรกคือชนิดของ ต้องเหมือนกัน) · ใช้เลือกตัวมาเทียบบนจอแดงเท่านั้น ไม่มีผลกับถูกผิด */
  const words = (p) => String(p.base || p.n).toLowerCase().replace(/^แถม\s*-?\s*/, '').split(/\s+/).filter((w) => w && !['-', 'mattress', 'pillow', 'topper'].includes(w));
  function alike(a, b) { const x = words(a), y = words(b), n = x.filter((w) => y.includes(w)).length; return x[0] === y[0] && n > 1 ? n / Math.max(x.length, y.length) : 0; }

  /* ของที่ยิงไม่ใช่ของที่ต้องใช้: ต้องเบิกจาก QA / Return แต่หยิบของใหม่ / เกิน / ผิดไซซ์ / ผิดชิ้น → ล็อกจอจนเอาออก */
  function wrong(db, st, u, r, t, ks) {
    const p = prod(db, r.key), o = { l: u ? u.id : null, s: r.key }, mine = u ? u.items.filter((i) => plain(i.s) === r.key).reduce((n, i) => n + i.q, 0) : 0;
    if (ks && ks.length) { const w = 'เอาออก ไปเบิกที่ ' + ks.map((k) => SRC[k]).join(' หรือ '), z = tag(r.key, ks[0]); return setLock(db, st, t, 'item', r, { k: 'bad', t: w, s: '', got: r.key, want: z }, w, Object.assign(o, { x: { want: z } })); }
    if (mine) return setLock(db, st, t, 'over', r, { k: 'bad', t: 'เกินจำนวน', s: 'ครบ ' + mine + ' ชิ้นแล้ว เอาชิ้นนี้ออก', got: r.key }, 'เกินจำนวน', o);
    const wall = () => st.wall.filter(Boolean).reduce((a, id) => { const w = byId(db, id); return a.concat(w ? w.items.filter((i) => rem(w, i.s) > 0) : []); }, []);
    const pool = u ? u.items.slice().sort((a, b) => (rem(u, b.s) > 0) - (rem(u, a.s) > 0)) : wall();
    const w = p.size ? pool.find((i) => { const q = prod(db, i.s); return q.base === p.base && q.size && q.size !== p.size; }) : null;
    if (w) return setLock(db, st, t, 'size', r, { k: 'bad', t: 'ผิดไซซ์', s: '', got: r.key, want: w.s }, 'ผิดไซซ์ ต้อง ' + sizeSay(prod(db, w.s)), Object.assign(o, { x: { want: w.s } }));
    const z = twin(db, r.key) && pool.find((i) => prod(db, i.s).n === p.n);
    if (z) return setLock(db, st, t, 'item', r, { k: 'bad', t: 'คนละรหัส', s: 'ชื่อเหมือนกัน ดูเลขท้ายรหัส', got: r.key, want: z.s }, 'คนละรหัส เอาออก', Object.assign(o, { x: { want: z.s } }));
    const m = u && u.items.find((i) => rem(u, i.s) > 0), like = pool.filter((i) => !u || rem(u, i.s) > 0).map((i) => ({ s: i.s, v: alike(p, prod(db, i.s)) })).sort((a, b) => b.v - a.v)[0], y = like && like.v >= 0.6 ? like.s : '';
    return setLock(db, st, t, 'item', r, { k: 'bad', t: u ? 'ไม่ใช่ของใบนี้' : 'ไม่มีช่องไหนต้องใช้ตัวนี้', s: y ? 'ชื่อคล้ายกัน ดูคำที่ขีดสี' : 'เอาชิ้นนี้ออก', got: r.key, want: y || undefined }, 'ผิด เอาออก', Object.assign(o, y || m ? { x: { want: y || m.s } } : {}));
  }

  function scan(db, st, raw, t) {
    const r = resolve(db, raw);
    if (!up(raw)) return out(st, '', st.view || base(db, st), '');
    if (r.type === 'cmd') return command(db, st, r.key, t);
    if (st.lock) {
      const lp = st.lock.pend;
      if (lp && r.type === 'slot' && r.key === lp.slot) { unlock(db, st, t); st.pend = null; return drop(db, st, lp, t, true); }
      if (st.lock.rtype === r.type && String(st.lock.key) === String(r.key)) return unlock(db, st, t);
      return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    }
    if (st.ask) return again1(st);                                           // ยิงซ้ำไม่ใช่คำตอบ ต้องกดเอง
    if (r.type === 'half') return out(st, 'warn', keep(db, st, { t: 'อ่านไม่ครบ ยิงใหม่', s: r.key, miss: 1 }), 'ยิงใหม่');
    if (r.type === 'double') return out(st, 'warn', keep(db, st, { t: 'อ่านติดกัน 2 ตัว', s: 'ยิงใหม่ทีละชิ้น', miss: 1 }), 'ยิงใหม่');
    if (r.type === 'sheet') return out(st, 'warn', keep(db, st, { t: 'นี่คือเลขใบหยิบ', s: 'ยิงที่คอมจุดพิมพ์ ใบปะหน้าจะออกเอง' }), 'เลขใบหยิบ');
    if (r.type === 'nolabel') { emit(db, st, t, 'nolabel', null, { s: r.key }); return out(st, 'warn', keep(db, st, { t: 'ใบนี้ไม่อยู่ในไฟล์', s: r.key + ' แยกใบไว้ก่อน แจ้งหัวหน้าแล้ว', nolabel: r.key }), 'ไม่มีในไฟล์'); }
    if (r.type === 'unknown') { emit(db, st, t, 'unknown', st.cur, { s: r.key }); return out(st, 'warn', keep(db, st, { t: 'ไม่รู้จักบาร์โค้ดนี้', s: 'ยังไม่นับ ส่งให้หัวหน้าจับคู่แล้ว', code: r.key, miss: 1 }), 'ไม่รู้จัก ยังไม่นับ'); }
    if (r.type === 'carton') return carton(db, st, r.key, t);
    if (st.mode === 'wall') return wallScan(db, st, r, t);
    if (r.type === 'slot') return out(st, 'warn', keep(db, st, { t: 'นี่คือป้ายช่อง', s: 'ใช้ตอนกดแยกช่องอยู่' }), '');
    if (r.type === 'label') return openLabel(db, st, r, t);
    return item(db, st, r, t);
  }

  /* ใบที่ห้ามแพ็ก / ตรวจแล้ว / เครื่องอื่นถืออยู่ */
  function blocked(db, st, u, r, t) {
    if (u.re && u.st === 'cancel') return setLock(db, st, t, 'cancel', r, { k: 'bad', t: 'ใบนี้รอหัวหน้าเช็ก', s: u.re.st === 'done' ? 'ออเดอร์นี้เคยส่งแล้ว' + (u.re.at ? ' ' + dm(dayOf(u.re.at)) : '') + ' อย่าเพิ่งแพ็ก' : 'ออเดอร์นี้มีใบเดิมอยู่แล้ว อย่าเพิ่งแพ็ก', label: u.id }, 'ใบนี้รอหัวหน้า', { l: u.id });
    if (u.st === 'cancel') return setLock(db, st, t, 'cancel', r, { k: 'bad', t: 'ใบนี้ยกเลิก', s: u.pull ? 'ตรวจไปแล้ว ดึงกล่องออกมา' : 'อย่าแพ็ก แยกใบออก', label: u.id }, 'ใบนี้ยกเลิก', { l: u.id });
    if (u.st === 'post') return setLock(db, st, t, 'post', r, { k: 'bad', t: 'เลื่อนส่ง ' + (dm(u.to_day) || 'รอวันใหม่'), s: u.pull ? 'ตรวจไปแล้ว ดึงกล่องออกมา' : 'ยังไม่ต้องแพ็ก แยกใบไว้', label: u.id }, 'ใบนี้เลื่อนส่ง', { l: u.id });
    if (u.st === 'done') return out(st, 'warn', keep(db, st, { t: passed(u) ? 'หัวหน้าให้ผ่านใบนี้แล้ว' : 'ใบนี้ตรวจแล้ว', s: (dayOf(u.at) === dayOf(t) ? '' : 'วันที่ ' + dm(dayOf(u.at)) + ' ') + hm(u.at) + ' ' + u.sn, label: u.id }), 'ตรวจแล้ว');
    if (u.open && u.open !== st.id) return out(st, 'warn', keep(db, st, { t: u.open_by + ' ถือใบนี้อยู่', s: 'ยิงใบอื่นก่อน หรือเอามาทำต่อที่นี่', label: u.id, take: u.id }), 'เครื่องอื่นตรวจอยู่');
    return null;
  }
  function choose(db, st, r) {
    const a = r.list, own = a.filter((u) => up(u.code) === r.key), pool = own.length ? own : a, hand = st.hand.length && pool.length > 1 ? fits(db, st) : [];
    return pool.find((u) => u.id === st.cur) || pool.find((u) => hand.includes(u)) || pool.find((u) => free(u, st)) || pool.find((u) => u.st === 'wait') || pool.find(dead) || pool[0];
  }
  /** เลขออเดอร์ที่มีหลาย Tracking: บอกไม่ได้ว่าใบไหน ต้องยิงเลขบนใบ */
  function vague(db, st, r) {
    const wait = r.list.some((x) => up(x.code) === r.key) ? [] : r.list.filter(todo);
    return wait.length > 1 && wait.some((x) => up(x.code).indexOf(up(x.so)) !== 0) ? out(st, 'warn', keep(db, st, { t: 'ออเดอร์นี้มี ' + wait.length + ' ใบ', s: 'ยิงเลข Tracking บนใบที่จะติดกล่องนี้' }), 'ยิงเลขบนใบ') : null;
  }
  function openLabel(db, st, r, t) {
    const c = cur(db, st), u = choose(db, st, r);
    if (c && c === u && again(c) && up(c.code) === r.key && Object.keys(c.boxes[c.boxes.length - 1]).length) return command(db, st, 'box', t);
    if (c && c === u) return out(st, 'warn', curView(db, st, c), left(c) + ' ชิ้น');
    if (c && have(c) > 0) return out(st, 'warn', keep(db, st, { t: 'ใบเดิมยังไม่ครบ', s: 'เหลือ ' + left(c) + ' ชิ้น ยิงต่อ หรือกดพักไว้' }), 'ใบเดิมยังไม่ครบ');
    if (u.st === 'post' && u.to_day && u.to_day <= dayOf(t)) emit(db, st, t, 'due', u.id);      // เลื่อนมาถึงวันนี้แล้ว = ตรวจได้
    const own = r.list.filter((x) => up(x.code) === r.key), g = vague(db, st, r); if (g) return g;
    if (st.wall.includes(u.id) && todo(u)) return out(st, 'warn', keep(db, st, { t: 'ใบนี้อยู่ช่อง ' + (st.wall.indexOf(u.id) + 1), s: 'กดแยกช่องเพื่อทำต่อ' }), 'อยู่ในช่อง');
    const b = blocked(db, st, u, r, t); if (b) return b;
    return begin(db, st, u, t, u.st === 'hold' ? 'resume' : 'open', (own.length || r.list.length) > 1 ? r.key : '');
  }
  /** many = เลขที่ยิงมามีหลายกล่อง (สลับกล่องตามของชิ้นแรกได้) */
  function begin(db, st, u, t, k, many) {
    const c = cur(db, st); if (c) emit(db, st, t, 'close', c.id);
    emit(db, st, t, k, u.id);
    st.cur = u.id; st.last = null; st.sig = sig(u.items); st.via = many || '';
    const hand = st.hand; st.hand = [];
    const res = replay(db, st, hand, null, t); if (res) return res;
    const v = curView(db, st, u); return out(st, 'open', v, v.pick ? v.t : left(u) + ' ชิ้น');
  }
  /** ของที่ยิงไว้ก่อนมีใบ ลงใบทีละชิ้น · เจอตัวที่ต้องถามว่ามาจากไหน = หยุดถาม ตอบแล้วทำที่เหลือต่อ */
  function replay(db, st, hand, res, t) {
    const l = hand.slice(), ty = (hand.ty || []).slice(), was = st.typed;     // ชิ้นไหนพิมพ์ ชิ้นไหนยิง จดตามจริงทีละชิ้น
    while (l.length && cur(db, st)) {
      const sku = l.shift(), i = ty.indexOf(sku); if (i >= 0) ty.splice(i, 1); st.typed = i >= 0; res = item(db, st, { type: 'item', key: sku }, t); st.typed = was;
      if (st.ask) { l.ty = ty; st.ask.rest = l; } if (st.lock || st.ask) return res;
    }
    return res;
  }

  /* ══ ของที่ต้องเบิกจาก QA / Return ══ */
  /** mix = มีใบที่ใช้ของใหม่รหัสนี้ด้วย ตอบ ไม่ใช่ แล้วนับเป็นของใหม่ · src = กองที่เป็นไปได้ กองเดียวถามใช่ไม่ใช่ สองกองให้เลือก */
  const askView = (key, ks, mix) => ({ k: 'ask', mix: !!mix, src: ks, t: ks.length > 1 ? 'ชิ้นนี้มาจากไหน' : 'ชิ้นนี้ของ ' + SRC[ks[0]] + ' ใช่ไหม', s: 'บาร์โค้ดเหมือนของใหม่ ดูที่ตัวของ', got: ks.length > 1 ? key : tag(key, ks[0]) });
  const again1 = (st) => out(st, 'warn', st.ask.view, st.ask.view.src.length > 1 ? 'มาจากไหน' : 'ของ ' + SRC[st.ask.view.src[0]] + ' ใช่ไหม');
  function ask(db, st, r, mix, ks) { st.ask = { key: r.key, typed: !!st.typed, view: askView(r.key, ks, mix) }; return again1(st); }
  /** ใบในช่องเปลี่ยนระหว่างที่ถามค้างอยู่: ไม่มีใครรอของจากกองนั้นแล้ว = เลิกถาม */
  function still(st, L) { const ks = asks(L, st.ask.key); if (!ks.length) st.ask = null; else if (ks.join() !== st.ask.view.src.join()) st.ask.view = askView(st.ask.key, ks, st.ask.view.mix); }
  /** yes = 'QA' / 'RT' (true = กองเดียวที่ถามอยู่) · false = เป็นของใหม่ (ใบนี้ใช้ของใหม่ด้วยก็นับให้ ไม่ใช้ = เอาออก) */
  function answer(db, st, yes, t) {
    if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    const a = st.ask; if (!a) return out(st, '', st.view || base(db, st), '');
    const k = yes === true && a.view.src.length === 1 ? a.view.src[0] : yes; if (k && !a.view.src.includes(k)) return again1(st);
    const r = { type: 'item', key: a.key, as: tag(a.key, k) }, was = st.typed; st.ask = null; st.typed = a.typed;
    const res = st.mode === 'wall' ? wallScan(db, st, r, t) : item(db, st, r, t); st.typed = was;
    return a.rest && !st.lock ? replay(db, st, a.rest, res, t) : res;
  }
  /** เอาใบที่เครื่องอื่นถืออยู่มาทำต่อที่นี่ (เครื่องนั้นแบตหมด / คนไปพัก) — อีกเครื่องจะขึ้นบอกเอง */
  function take(db, st, id, t) {
    const u = byId(db, id), c = cur(db, st);
    if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    if (!u || !todo(u) || st.wall.includes(id) || st.pend || st.ask) return out(st, 'warn', base(db, st), '');
    if (st.mode === 'wall') return place(db, st, u, t, 'take');
    if (c && have(c) > 0) return out(st, 'warn', keep(db, st, { t: 'ใบเดิมยังไม่ครบ', s: 'เหลือ ' + left(c) + ' ชิ้น ยิงต่อ หรือกดพักไว้' }), 'ใบเดิมยังไม่ครบ');
    return begin(db, st, u, t, 'take', '');
  }
  /** สลับไปใบอื่นที่ใช้เลขเดียวกัน (ยังไม่ได้ยิงของ) */
  function swap(db, st, u, s, t) { emit(db, st, t, 'close', u.id); emit(db, st, t, 'open', s.id); st.cur = s.id; st.sig = sig(s.items); return s; }
  /** แตะเลือกใบเองจากรายชื่อ (ของชิ้นแรกยิงไม่ได้ / จะพักใบนั้น) */
  function pick(db, st, id, t) {
    const u = cur(db, st), s = byId(db, id); if (st.lock || st.ask || !u || !maybe(db, st, u).includes(s)) return out(st, '', st.view || base(db, st), '');
    if (s !== u) swap(db, st, u, s, t); st.via = '';
    return out(st, 'open', openView(s), left(s) + ' ชิ้น');
  }
  function item(db, st, r, t) {
    let u = cur(db, st);
    if (!u) {
      const w = db.L.filter((x) => todo(x) && both(x, r.key) > 0), n = w.length && w.every((x) => st.wall.includes(x.id)) ? st.wall.indexOf(w[0].id) + 1 : 0;
      if (!w.length || n) return out(st, 'warn', keep(db, st, { t: n ? 'ของช่อง ' + n : 'ไม่มีใบที่รอตัวนี้', s: n ? 'กดแยกช่องเพื่อทำต่อ' : prod(db, r.key).n, got: r.key }), n ? 'อยู่ในช่อง' : 'ไม่มีใบที่รอ');
      if (st.hand.length && !fits(db, st, [r.key]).length) return setLock(db, st, t, 'item', r, { k: 'bad', t: 'ไม่มีใบที่ใช้ของชุดนี้ด้วยกัน', s: 'เอาชิ้นล่าสุดออก', got: r.key }, 'ผิด เอาออก', { s: r.key });
      st.hand.push(r.key); if (st.typed) (st.hand.ty = st.hand.ty || []).push(r.key); st.last = null; return out(st, 'ok', handView(db, st), 'ยิงใบ', { step: st.hand.length - 1 });
    }
    const k = r.as || r.key, mate = st.via && have(u) === 0 ? twins(db, st, u).filter(todo) : [], ks = asks([u].concat(mate), r.key);
    if (ks.length && !r.as) return ask(db, st, r, [u].concat(mate).some((x) => rem(x, r.key) > 0), ks);
    if (rem(u, k) <= 0) {                                                   // เลขเดียวหลายใบ: เลือกใบจากของที่หยิบ (เฉพาะใบที่ใช้เลขเดียวกัน)
      const a = mate.filter((x) => rem(x, k) > 0), s = a.find((x) => free(x, st)), h = a.find((x) => x.open && x.open !== st.id);
      if (s) u = swap(db, st, u, s, t);
      else if (h) return out(st, 'warn', keep(db, st, { t: h.open_by + ' ถือใบของชิ้นนี้อยู่', s: 'ทำใบอื่นก่อน หรือเอามาทำต่อที่นี่', label: h.id, take: h.id }), 'เครื่องอื่นตรวจอยู่');
    }
    if (rem(u, k) <= 0) return wrong(db, st, u, r, t, k === r.key ? ks : null);
    return add(db, st, u, k, 1, t);
  }
  function add(db, st, u, sku, n, t, k) {
    n = Math.min(n, rem(u, sku)); if (n <= 0) return out(st, 'warn', openView(u), '');
    emit(db, st, t, k || 'ok', u.id, { s: sku, n });
    if (left(u) === 0) return finish(db, st, u, t);
    if (tail(u).length) return out(st, 'ok', openView(u, sku), 'เหลือของพิเศษ', { step: have(u) - 1 });
    return out(st, 'ok', openView(u, sku), String(left(u)), { step: have(u) - 1 });          // พูดแค่เลขที่เหลือ ตรงกับเลขใหญ่บนจอ — ยาวกว่านี้โดนชิ้นถัดไปตัดก่อนถึงตัวเลข
  }
  /* กล่องที่ปิดแล้วต้องไปกองไหน — บอกทุกใบ */
  const boxes = (u) => (u.multi && u.boxes && u.boxes.length > 1 ? u.boxes.length : 1);
  const pileOf = (u) => need(u) + ' ชิ้น' + (boxes(u) > 1 ? ' ' + boxes(u) + ' กล่อง' + (again(u) ? '' : ' เขียนเลขกล่องด้วย') : '') + (u.car ? ' วางกอง ' + (u.truck || u.car) : '');
  function finish(db, st, u, t) {
    emit(db, st, t, 'done', u.id); if (st.cur === u.id) st.cur = null; st.last = u.id; st.via = '';
    const w = sibs(db, u).filter(todo).length;
    return out(st, 'done', { k: 'done', t: 'ครบ ปิดกล่องได้', s: pileOf(u) + (w ? ' · ออเดอร์นี้ยังเหลืออีก ' + w + ' ใบ' : ''), label: u.id }, 'ครบ');
  }
  function unlock(db, st, t) {
    if (!st.lock) return out(st, '', st.view || base(db, st), '');
    const k = st.lock, u = byId(db, k.label), p = st.pend;                    // ชิ้นที่รอยืนยันช่องยังอยู่ในมือ
    emit(db, st, t, 'unlock', st.cur || (u && u.id), { x: { kind: k.kind } });
    if (u && u.pull && dead(u)) emit(db, st, t, 'pulled', u.id);           // กล่อง / ของอยู่ในมือแล้ว = ดึงออกแล้ว
    st.lock = null;
    return out(st, 'warn', p ? p.view : base(db, st), '', { stop: true });
  }
  function command(db, st, c, t) {
    if (SRC[c] && !st.lock) return st.ask ? answer(db, st, c, t) : out(st, 'warn', base(db, st), '');
    if (st.ask && !st.lock && c !== 'go') return again1(st);
    if (c === 'go' && !st.lock) {                                             // เอาชิ้นที่ถืออยู่ออก
      st.pend = null; if (st.ask && !st.ask.view.mix) { answer(db, st, false, t); return unlock(db, st, t); } st.ask = null;
    }
    if (c === 'go') return st.lock ? unlock(db, st, t) : out(st, '', base(db, st), '', { stop: true });
    if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    if (c === 'tick') { const v = st.view || {}, u = byId(db, st.mode === 'wall' ? v.tick : st.cur); return u ? tick(db, st, u.id, '', t) : out(st, 'warn', base(db, st), ''); }
    if (st.mode === 'wall') return out(st, 'warn', st.pend ? st.pend.view : idle(st, 'พักใบไหน แตะที่ช่องนั้น'), '');
    const u = cur(db, st);
    if (c === 'box') {
      if (!u) return out(st, 'warn', base(db, st), 'ยิงใบก่อน');
      if (!u.multi || need(u) < 2) return out(st, 'warn', keep(db, st, { t: 'ใบนี้มีกล่องเดียว', s: '' }), '');
      if (!Object.keys(u.boxes[u.boxes.length - 1]).length) return out(st, 'warn', curView(db, st, u), 'กล่องนี้ยังว่าง');
      emit(db, st, t, 'newbox', u.id, { n: u.boxes.length + 1 });
      const v = openView(u); return out(st, 'open', Object.assign({}, v, { t: 'กล่องที่ ' + u.boxes.length, s: v.s || v.t }), 'กล่องที่ ' + u.boxes.length);
    }
    if (!u) { st.hand = []; return out(st, 'warn', base(db, st), ''); }
    if (c === 'redo') { emit(db, st, t, 'redo', u.id); return out(st, 'open', openView(u), 'เริ่มใหม่'); }
    return hold(db, st, 'รอถาม', t);
  }
  /** ของไม่มีบาร์โค้ด คนกดว่าใส่แล้ว · sku ว่าง = ทุกอย่างที่เหลือ (ใบในช่อง: ใส่แล้วปิดกล่องเลย) */
  function tick(db, st, id, sku, t) {
    const u = byId(db, id), n = st.wall.indexOf(id) + 1; if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    if (st.pend || st.ask) return out(st, 'warn', base(db, st), '');
    if (!u || u.open !== st.id || (!n && (st.cur !== id || maybe(db, st, u).length))) return out(st, 'warn', base(db, st), '');
    const l = u.items.filter((i) => bare(i.s) && (!sku || i.s === sku) && rem(u, i.s) > 0); if (!l.length) return out(st, 'warn', n ? base(db, st) : openView(u), '');
    if (!n) return l.map((i) => add(db, st, u, i.s, rem(u, i.s), t, 'hand')).pop();
    l.forEach((i) => emit(db, st, t, 'hand', id, { s: i.s, n: rem(u, i.s), x: { slot: n } }));
    if (left(u)) return out(st, 'ok', { k: 'put', t: 'ช่อง ' + n + ' ใส่แล้ว', s: 'ขาดอีก ' + left(u) + ' ชิ้น', slot: n }, '');
    if (sku) return out(st, 'done', { k: 'full', t: 'ช่อง ' + n + ' ครบ', s: 'ยิงใบในช่องเพื่อปิดกล่อง', slot: n }, 'ช่อง ' + n + ' ครบ');
    st.wall[n - 1] = null; delete st.sigs[id]; return finish(db, st, u, t);
  }
  function hold(db, st, why, t) {
    const u = cur(db, st); if (!u) return out(st, 'warn', base(db, st), '');
    emit(db, st, t, 'hold', u.id, { x: { why } }); st.cur = null; st.ask = null;
    return out(st, 'warn', idle(st, 'พักใบเดิมไว้แล้ว ทำต่อเครื่องไหนก็ได้'), 'พักไว้');
  }
  function carton(db, st, code, t) {
    const u = cur(db, st) || byId(db, st.last); if (!u) return out(st, 'warn', keep(db, st, { t: 'ยิงใบก่อน แล้วค่อยยิงกล่อง', s: '' }), '');
    const w = wants(u); if (w && w !== up(db.cartons[code])) return out(st, 'warn', st.view && st.view.k === 'done' ? st.view : keep(db, st, { t: 'ใบนี้ต้องใช้กล่อง ' + w, s: 'ไม่ใช่กล่อง ' + db.cartons[code] }), 'ต้องใช้กล่อง ' + w);
    emit(db, st, t, 'carton', u.id, { x: { c: db.cartons[code] } });
    const v = u.st !== 'done' ? openView(u) : st.view && st.view.k === 'done' ? Object.assign({}, st.view) : { k: 'done', t: 'ครบ ปิดกล่องได้', s: pileOf(u), label: u.id };
    return out(st, 'ok', v, 'กล่อง ' + u.carton, { step: 4 });
  }

  /* ══ ข้อมูลกลางเปลี่ยน — ใบที่เครื่องนี้ถืออยู่ยังเป็นของเราไหม ══
   * เรียกหลังรวมของที่ลงมาจากฐานทุกครั้ง · คืน null = ไม่กระทบ */
  function settle(db, st, t) {
    for (const id of (st.cur ? [st.cur] : []).concat(st.wall.filter(Boolean))) {
      const u = byId(db, id), ok = u && u.st === 'wait' && u.open === st.id, n = st.wall.indexOf(id) + 1, at = n ? 'ช่อง ' + n + ' ' : '';
      if (ok && sig(u.items) === (n ? st.sigs[id] : st.sig)) continue;
      if (st.pend && st.pend.id === id) { st.pend = null; if (st.lock) st.lock.pend = null; }
      if (st.ask && !n) st.ask = null; else if (st.ask) still(st, st.wall.filter((x) => x && x !== id).map((x) => byId(db, x)).concat(ok ? [u] : []).filter(Boolean));
      if (ok) {
        if (n) st.sigs[id] = sig(u.items); else st.sig = sig(u.items);
        const v = { k: 'bad', t: 'ของในใบเพิ่งเปลี่ยน', s: (n ? 'เอาของออกจากช่อง ' + n : 'เอาของออก') + ' แล้วยิงใหม่ทั้งใบ', label: id, slot: n };
        return setLock(db, st, t, 'changed', { type: 'label', key: up(u.code) }, v, 'ของในใบเปลี่ยน', { l: id });
      }
      if (n) { st.wall[n - 1] = null; delete st.sigs[id]; } else { st.cur = null; st.hand = []; }
      if (st.lock && !n) st.lock = null;
      if (u && dead(u)) {
        const v = { k: 'bad', t: at + (u.st === 'cancel' ? 'ใบนี้เพิ่งยกเลิก' : 'ใบนี้เพิ่งเลื่อนส่ง'), s: n ? 'เอาใบกับของออกจากช่อง' : 'หยุดก่อน แยกของออก', label: id, slot: n };
        st.lock = { rtype: 'label', key: up(u.code), view: v, kind: u.st, label: id };
        return out(st, 'bad', v, v.t, { loop: true });
      }
      if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
      const v = !u ? { t: 'ใบนี้ไม่อยู่ในระบบแล้ว', s: '' } : u.st === 'done' ? (passed(u) ? { t: 'หัวหน้าให้ผ่านใบนี้แล้ว', s: 'ยิงใบถัดไปได้เลย' } : { t: 'ใบนี้ตรวจจบแล้วที่ ' + u.sn, s: hm(u.at) }) : u.st === 'hold' ? { t: 'ใบนี้ถูกพักไว้', s: u.why }
        : u.open ? { t: u.open_by + ' เอาใบนี้ไปทำต่อแล้ว', s: 'ยิงใบถัดไปได้เลย' } : { t: 'ใบนี้ต้องยิงใหม่', s: 'ยิงใบอีกครั้งเพื่อเริ่ม' };
      return out(st, 'warn', Object.assign({ k: 'warn', back: base(db, st), label: id }, v, n ? { t: at + v.t, slot: n } : {}), '', { stop: true });
    }
    return null;
  }
  /** เปิดหน้าใหม่ / ไฟดับ: ใบที่เครื่องนี้ถือค้างไว้กลับมาต่อได้เลย
   * w = ผนังช่องที่จำไว้ในเครื่อง (shelf) [{id, sig} หรือ null] — ฐานไม่รู้ว่าใบไหนอยู่ช่องไหน · ใบที่ไม่รู้ช่อง ยิงใบอีกครั้งก็ลงช่องใหม่ได้ */
  function adopt(db, st, w) {
    const mine = db.L.filter((x) => x.open === st.id && x.st === 'wait');
    (w || []).slice(0, st.wall.length).forEach((x, i) => { if (x && !st.wall[i] && !st.wall.includes(x.id) && mine.some((u) => u.id === x.id)) { st.wall[i] = x.id; st.sigs[x.id] = x.sig; } });
    const u = st.mode === 'wall' ? null : mine.find((x) => !st.wall.includes(x.id));
    st.cur = u ? u.id : null; st.sig = u ? sig(u.items) : ''; st.via = u && !have(u) && sibs(db, u).some((x) => up(x.code) === up(u.code)) ? up(u.code) : ''; st.view = base(db, st);
    return u || null;
  }
  const shelf = (st) => st.wall.map((id) => (id ? { id, sig: st.sigs[id] || '' } : null));
  /** สลับ ตรวจ / แยกช่อง · ใบที่ยิงค้างในโหมดตรวจพักไว้ให้ ใบที่ยังไม่ได้ยิงปล่อยคืน · ใบในช่องอยู่ที่เดิม */
  function mode(db, st, m, t) {
    if (st.lock) return out(st, 'bad', st.lock.view, '', { loop: true, again: true });
    if (st.mode === m) return out(st, '', st.view || base(db, st), '');
    const u = cur(db, st), h = u && have(u) > 0; if (u) emit(db, st, t, h ? 'hold' : 'close', u.id, h ? { x: { why: 'สลับไปแยกช่อง' } } : {});
    st.mode = m; st.cur = null; st.via = ''; st.last = null; st.hand = []; st.pend = null; st.ask = null;
    return out(st, '', idle(st, h ? 'พักใบเดิมไว้แล้ว' : ''), '');
  }

  /* ══ แยกช่อง ══ หยิบรวมมาแล้ว: ยิงใบ = ได้ช่อง · ยิงของ = จอบอกช่อง ยืนยันด้วยป้ายช่อง · ครบแล้วยิงใบในช่อง = ปิดกล่อง */
  /** เลขเดียวหลายใบ: ช่องที่ครบแล้วก่อน → ใบที่ยังไม่ลงช่อง → ช่องที่ยังไม่ครบ */
  function chooseWall(db, st, r) {
    const own = r.list.filter((u) => up(u.code) === r.key), a = own.length ? own : r.list, W = a.filter((u) => st.wall.includes(u.id)), F = a.filter((u) => free(u, st));
    return W.find((u) => !dead(u) && !left(u)) || F.find((u) => need(u) > 1) || W[0] || F[0] || a.find((u) => u.st === 'wait') || a.find(dead) || a[0];
  }
  function place(db, st, u, t, k) {
    if (need(u) === 1) return out(st, 'warn', { k: 'warn', t: 'ใบชิ้นเดียว ไม่ต้องลงช่อง', s: 'ตรวจใบนี้ได้เลย', label: u.id, one: u.id }, 'ใบชิ้นเดียว');
    const f = st.wall.indexOf(null); if (f < 0) return out(st, 'warn', { k: 'warn', t: 'ช่องเต็ม', s: 'ปิดกล่องช่องที่ครบก่อน' }, 'ช่องเต็ม');
    st.wall[f] = u.id; st.sigs[u.id] = sig(u.items); emit(db, st, t, k, u.id, { x: { slot: f + 1 } });
    return out(st, 'open', { k: 'put', t: 'วางใบลงช่อง ' + (f + 1), s: left(u) + ' ชิ้น', slot: f + 1 }, 'ช่อง ' + (f + 1));
  }
  /** เอาใบออกจากช่อง: ยังไม่มีของ = คืนใบ · มีของแล้ว = พักไว้ */
  function lift(db, st, n, why, t) {
    const u = byId(db, st.wall[n - 1]); if (!u || st.lock) return out(st, 'warn', st.lock ? st.lock.view : base(db, st), '');
    const h = have(u) > 0; if (st.pend && st.pend.id === u.id) st.pend = null;
    st.wall[n - 1] = null; delete st.sigs[u.id]; if (st.ask) still(st, st.wall.map((id) => byId(db, id)).filter(Boolean)); emit(db, st, t, h ? 'hold' : 'close', u.id, h ? { x: { why } } : {});
    return out(st, 'warn', st.pend || st.ask ? base(db, st) : idle(st, 'ช่อง ' + n + ' ว่างแล้ว' + (h ? ' พักใบไว้ให้ เก็บของไว้กับใบ' : '')), h ? 'พักไว้' : '');
  }
  function wallScan(db, st, r, t) {
    const W = st.wall;
    if (r.type === 'label') {
      const g = vague(db, st, r), u = chooseWall(db, st, r); if (g && !st.pend) return g;
      if (st.pend) return out(st, 'warn', Object.assign({}, st.pend.view, { s: 'วางของลงช่อง ' + st.pend.slot + ' ก่อน' }), 'ช่อง ' + st.pend.slot);
      const n = W.indexOf(u.id) + 1;
      if (n && !dead(u)) {
        const z = tail(u); if (z.length) return out(st, 'warn', { k: 'warn', t: 'ใส่ของพิเศษก่อนปิดกล่อง', s: z.map((i) => prod(db, i.s).n + (i.q > 1 ? ' ' + rem(u, i.s) : '')).join(', '), slot: n, tick: u.id }, 'ใส่ของพิเศษ');
        if (left(u)) return out(st, 'warn', { k: 'warn', t: 'ช่อง ' + n + ' ยังไม่ครบ', s: 'ขาด ' + u.items.filter((i) => rem(u, i.s)).map((i) => prod(db, i.s).n + ' ' + rem(u, i.s)).join(', '), slot: n }, 'ช่อง ' + n + ' ยังไม่ครบ');
        W[n - 1] = null; delete st.sigs[u.id]; return finish(db, st, u, t);
      }
      if (n) { W[n - 1] = null; delete st.sigs[u.id]; }
      if (u.st === 'post' && u.to_day && u.to_day <= dayOf(t)) emit(db, st, t, 'due', u.id);
      const b = blocked(db, st, u, r, t); if (b) return b;
      return place(db, st, u, t, u.st === 'hold' ? 'resume' : 'open');
    }
    if (r.type === 'item') {
      if (st.pend) return out(st, 'warn', Object.assign({}, st.pend.view, { s: 'ชิ้นก่อนยังไม่ได้ยืนยัน ยิงป้ายช่อง ' + st.pend.slot }), 'ช่อง ' + st.pend.slot);
      const on = W.map((id) => byId(db, id)).filter(Boolean), ks = asks(on, r.key), k = r.as || r.key; if (ks.length && !r.as) return ask(db, st, r, on.some((x) => rem(x, r.key) > 0), ks);
      const c = W.map((id, i) => ({ u: byId(db, id), n: i + 1 })).filter((x) => x.u && rem(x.u, k) > 0).sort((a, b) => left(a.u) - left(b.u) || a.n - b.n)[0];
      if (!c) return W.some(Boolean) ? wrong(db, st, null, r, t, k === r.key ? ks : null) : out(st, 'warn', idle(st, 'ยังไม่มีใบในช่อง ยิงใบก่อน'), 'ยิงใบก่อน');
      const v = { k: 'slot', t: 'ช่อง ' + c.n, s: 'วางแล้วยิงป้ายช่อง', slot: c.n, got: k };
      st.pend = { sku: k, slot: c.n, id: c.u.id, view: v, typed: !!st.typed }; return out(st, 'slot', v, 'ช่อง ' + c.n);
    }
    if (r.type === 'slot') {
      const p = st.pend;
      if (!p) { const u = byId(db, W[r.key - 1]); return out(st, 'warn', { k: 'warn', t: 'ช่อง ' + r.key, s: u ? (left(u) ? 'ขาดอีก ' + left(u) + ' ชิ้น' : 'ครบแล้ว ยิงใบเพื่อปิดกล่อง') : 'ว่าง', slot: r.key }, ''); }
      if (r.key !== p.slot) { const o = setLock(db, st, t, 'slotbad', r, { k: 'bad', t: 'ผิดช่อง', s: 'ต้องช่อง ' + p.slot + ' ไม่ใช่ช่อง ' + r.key, slot: p.slot, slotGot: r.key }, 'ผิดช่อง ต้องช่อง ' + p.slot, { l: p.id, s: p.sku }); st.lock.pend = p; return o; }
      st.pend = null; return drop(db, st, p, t);
    }
    return out(st, 'warn', idle(st), '');
  }
  function drop(db, st, p, t, stop) {
    const u = byId(db, p.id), n = p.slot; emit(db, st, t, 'ok', u.id, { s: p.sku, n: 1, x: p.typed ? { slot: n, typed: 1 } : { slot: n } });
    if (!left(u)) return out(st, 'done', { k: 'full', t: 'ช่อง ' + n + ' ครบ', s: 'ยิงใบในช่องเพื่อปิดกล่อง', slot: n }, 'ช่อง ' + n + ' ครบ', { stop });
    if (tail(u).length) return out(st, 'ok', { k: 'put', t: 'ช่อง ' + n + ' เหลือของพิเศษ', s: 'ยิงใบในช่อง แล้วกดใส่แล้ว', slot: n }, 'ช่อง ' + n + ' เหลือของพิเศษ', { stop });
    return out(st, 'ok', { k: 'put', t: 'ช่อง ' + n + ' ถูกต้อง', s: 'ขาดอีก ' + left(u) + ' ชิ้น', slot: n }, '', { step: have(u) - 1, stop });
  }

  /* ══ ยิงไม่ติด ══ พิมพ์ 4 ตัวท้ายจากป้าย แทนการยิง · ที่นี่แค่หาว่าเป็นตัวไหนได้บ้าง ยังไม่นับ */
  const tail4 = (c, d) => { const z = String(c).replace(/\D/g, ''); return z.length >= 4 && z.slice(-4) === d; };
  /** ของที่ตอนนี้เกี่ยวข้อง: ใบที่เปิดอยู่ / ทุกช่อง / ทุกใบที่รอ (ยิงของก่อน) */
  function around(db, st) {
    const u = cur(db, st), l = u ? [u] : st.mode === 'wall' ? st.wall.map((id) => byId(db, id)).filter(Boolean) : db.L.filter((x) => free(x, st));
    return new Set(l.reduce((a, x) => a.concat(x.items.map((i) => plain(i.s))), []));
  }
  const ASK = 5;
  /** 4 ตัวท้ายซ้ำกันข้ามแบรนด์เยอะ (LNO…0001 กับ NOZ…0001) เจอตัวเดียวในใบจึงยังไม่พอ ต้องเทียบตัวหน้าด้วย
   * → {k: none ไม่มีสินค้านี้เลย | bad มีแต่ไม่ใช่ของที่ต้องใช้ | one ใช่ตัวเดียวแน่ (sku) | ask ให้เลือกตัวหน้าที่เห็นบนป้าย (list: [{sku, t: คำบนปุ่ม}])} */
  function tailItem(db, st, d) {
    const W = around(db, st), hit = new Map(), etc = new Map();
    db.bar.forEach((sku, code) => { if (bare(sku) || !tail4(code, d)) return; const m = W.has(sku) ? hit : etc; if (!m.has(sku) || code === sku) m.set(sku, code); });
    if (!hit.size) return { k: etc.size ? 'bad' : 'none' };
    if (hit.size === 1 && !etc.size) return { k: 'one', sku: Array.from(hit.keys())[0] };
    const use = new Set(db.L.filter(todo).reduce((a, x) => a.concat(x.items.map((i) => plain(i.s))), [])), az = (a, b) => (a[1] < b[1] ? -1 : 1);
    const more = Array.from(etc).sort((a, b) => use.has(b[0]) - use.has(a[0]) || az(a, b)), all = Array.from(hit).concat(more.slice(0, Math.max(ASK - hit.size, 1))).sort(az);      // เรียงตามตัวอักษร ตำแหน่งปุ่มไม่ใบ้คำตอบ
    const head = (c) => { const m = /^([A-Z]+)\d+$/.exec(c); return m ? m[1] : c; }, n = {}; all.forEach((x) => { const h = head(x[1]); n[h] = (n[h] || 0) + 1; });
    return { k: 'ask', list: all.map((x) => ({ sku: x[0], t: n[head(x[1])] > 1 ? x[1] : head(x[1]) })) };
  }
  /** → [{code, u: ใบแรกของเลขนี้, n: กี่ใบ}] ใบที่ใช้ได้ตอนนี้ขึ้นก่อน · เทียบทั้งเลขบนใบและเลขออเดอร์ */
  function tailLabel(db, st, d) {
    const m = new Map(), H = st.hand.length ? fits(db, st) : [], rank = (u) => (H.includes(u) || (st.wall.includes(u.id) && !left(u)) ? 0 : todo(u) ? 1 : 2);
    db.L.forEach((u) => { if (tail4(u.code, d) || tail4(u.so, d)) { const x = m.get(u.code); if (!x) m.set(u.code, { code: u.code, u, n: 1 }); else { x.n++; if (rank(u) < rank(x.u)) x.u = u; } } });
    return Array.from(m.values()).sort((a, b) => rank(a.u) - rank(b.u) || (a.u.day < b.u.day ? 1 : a.u.day > b.u.day ? -1 : a.code < b.code ? -1 : 1));
  }

  /* ══ หัวหน้า ══ */
  /** เลขจากแชทโลจิส (Tracking / เลขออเดอร์) → {hit: [ใบ], miss: [เลขที่ไม่พบ]} */
  function findAll(db, list) {
    const w = Array.from(new Set(list.map(up).filter(Boolean))), hit = [];
    const miss = w.filter((x) => { const a = db.code.get(x) || (db.id.get(x) ? [db.id.get(x)] : []); a.forEach((u) => { if (!hit.includes(u)) hit.push(u); }); return !a.length; });
    return { hit, miss };
  }
  /** ข้อความจากแชททั้งก้อน → เลขที่น่าจะเป็นใบ / ออเดอร์ */
  const codesIn = (text) => up(text).split(/[^A-Z0-9\-\/_.#]+/).map((x) => x.replace(/^[-\/_.#]+|[-\/_.#]+$/g, '')).filter((x) => /\d{3}/.test(x));
  function change(db, st, list, kind, to, t) {
    const r = findAll(db, list);
    r.hit = r.hit.filter((u) => u.st !== kind || u.re || (kind === 'post' && u.to_day !== (to || null)));
    r.pull = r.hit.filter((u) => u.st === 'done' || have(u) > 0);
    r.hit.forEach((u) => emit(db, st, t, 'set-' + kind, u.id, to ? { x: { to } } : {}));
    return r;
  }

  /** เรื่องที่โลจิสแจ้ง 1 เลข ตอนนี้เป็นอย่างไร (กติกาเดียวกับ scan_tell ในฐาน) · get(เลขใบ) → ใบ
   * wait รอไฟล์ · stop หยุดทัน · pull ต้องดึงกล่อง · out ดึงออกแล้ว · undo กลับมาส่งแล้ว · sent ส่งไปก่อนแล้ว · ask ขอกลับมาส่ง รอรับ · took รับแล้ว · no ไม่รับ · live / none ไม่มีอะไรให้คืน */
  function noteNow(n, get) {
    if (n.act === 'back') return n.st === 'ask' ? 'ask' : n.fin || n.r;
    if (n.st === 'off') return n.fin || n.r;
    const a = n.ids.map(get).filter(Boolean); if (!n.ids.length) return 'wait';
    if (a.some((u) => u.pull && dead(u))) return 'pull';
    return a.length && !a.some(dead) ? 'undo' : n.r === 'pull' ? 'out' : 'stop';
  }

  /** ยอดของวันนั้นแยกตามขนส่ง · ค้างจากวันก่อน / ของวันหน้าแยกไว้ ไม่ปนยอดวันนี้ */
  function lanes(db, cars, today) {
    return cars.map((car) => {
      const all = db.L.filter((u) => u.car === car), day = all.filter((u) => u.day === today || (u.st === 'done' && dayOf(u.at) === today) || (u.st === 'post' && u.to_day === today)), n = (st) => day.filter((u) => u.st === st).length;
      const live = day.filter((u) => u.st !== 'cancel' && !(u.st === 'post' && u.to_day !== today));
      return { car, all: day, total: live.length, done: n('done'), hold: n('hold'), left: live.filter((u) => u.st !== 'done').length, off: day.length - live.length, slow: live.filter((u) => u.late_min).length,
        old: all.filter((u) => todo(u) && u.day < today).length, next: all.filter((u) => todo(u) && u.day > today).length, pull: all.filter((u) => u.pull).length };
    });
  }
  /** เรียงตามรถที่มาก่อน · ยังไม่ตั้งเวลา = ท้ายแถว ตามลำดับเดิม */
  const mins = (hhmm) => { const m = /^(\d\d):(\d\d)$/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const nextDay = (day) => dayOf(Date.parse(day + 'T12:00:00+07:00') + 864e5);
  /** รถออกเช้า (ก่อนเที่ยง) แต่รับไฟล์ถึงบ่าย = ไฟล์ที่รับเย็นนี้ไปกับรถพรุ่งนี้เช้า เช่นรถบริษัท รับไฟล์ถึง 17:00 รถออก 08:00 */
  const eve = (cut, truck) => { const a = mins(cut), b = mins(truck); return a !== null && b !== null && b < 720 && b < a; };
  /** ไฟล์ที่ไม่ได้ลงวันที่ รับตอนนี้ได้ไปวันไหน: ก่อนตัดรอบ = วันนี้ ตั้งแต่ตัดรอบ = พรุ่งนี้ · รถออกเช้า ดูเวลารถแทน · ไม่ตั้งเวลา = วันนี้ */
  function shipDay(car, now, cuts, trucks) { const d = dayOf(now), c = (cuts || {})[car], t = (trucks || {})[car], m = mins(eve(c, t) ? t : c); return m !== null && mins(hm(now)) >= m ? nextDay(d) : d; }
  const byTruck = (ls, trucks) => { const c = (l) => { const m = mins((trucks || {})[l.car]); return m === null ? 9999 : m; }; return ls.map((l, i) => ({ l, i })).sort((a, b) => c(a.l) - c(b.l) || a.i - b.i).map((x) => x.l); };
  /** เรื่องที่ติดอยู่: ดึงกล่องออก · ของเปลี่ยนหลังตรวจ · พักไว้
   * re = ออเดอร์เดิมมาในเลขใบใหม่ (ฐานหยุดไว้ให้) รอเลือกว่าส่งซ้ำจริงไหม · again = เจ้าที่ใช้เลขออเดอร์เป็นเลขใบ: ตรวจไว้หลายวันแล้ว แต่ออเดอร์เดิมกลับมาอยู่ในงานวันนี้ (ส่งซ้ำ / เคลม) ต้องมีคนตัดสิน */
  const chores = (db, today) => ({ again: !today ? [] : db.L.filter((u) => u.st === 'done' && !u.chg && u.code === u.so && u.day >= today && Date.parse(u.day) - Date.parse(dayOf(u.at)) >= 2 * 864e5), re: db.L.filter((u) => u.re && u.st === 'cancel'), pull: db.L.filter((u) => u.pull), chg: db.L.filter((u) => u.chg && !dead(u)), hold: db.L.filter((u) => u.st === 'hold') });
  /** ใกล้ตัดรอบ (30 นาที) หรือเลยแล้ว แต่วันนี้ยังไม่มีไฟล์ของขนส่งนั้น → [{car, cut, m: เหลือกี่นาที ติดลบ = เลยแล้ว}]
   * eve = รถออกเช้า ต้องมีไฟล์ของพรุ่งนี้ ไม่ใช่ของวันนี้ (day = ไฟล์ของวันไหน)
   * มีไฟล์จากลิงก์รอรับอยู่ = ยังไม่เตือน (ไม่รู้ว่าข้างในเป็นเจ้าไหน ให้ไปรับก่อน) · acks['cut:ขนส่ง:วันที่'] = บอกแล้วว่าวันนั้นไม่มี */
  function noFile(db, cars, cuts, now, acks, inbox, trucks) {
    const d = dayOf(now), at = mins(hm(now)); if (inbox || !cuts) return [];
    return cars.map((car) => { const e = eve(cuts[car], (trucks || {})[car]); return { car, cut: cuts[car], m: mins(cuts[car]) === null ? 999 : mins(cuts[car]) - at, eve: e, day: e ? nextDay(d) : d }; })
      .filter((x) => x.m <= 30 && !(('cut:' + x.car + ':' + x.day) in (acks || {})) && !db.L.some((u) => u.car === x.car && (u.day >= x.day || (!x.eve && u.in_at && dayOf(u.in_at) === d))));
  }
  const caught = (ev) => ev.filter((e) => BAD.includes(e.k)).length;

  /* ══ จะทันรถไหม ══ */
  /** ทั้งทีมตรวจได้ชั่วโมงละกี่ใบ จาก 60 นาทีล่าสุด (เพิ่งเริ่มงาน = นับจากใบแรก อย่างน้อย 15 นาที) · ไม่ถึง 5 ใบ = ยังบอกไม่ได้ (hour 0)
   * st = กี่เครื่องที่ยิงอยู่ · each = ต่อเครื่อง ใช้คิดว่าต้องมีกี่เครื่องเท่านั้น ไม่เอาไปโชว์ */
  function pace(L, now) {
    const a = L.filter((u) => u.st === 'done' && !passed(u) && ms(u.at) > now - 36e5 && ms(u.at) <= now).map((u) => ({ t: ms(u.at), sn: u.sn })), st = new Set(a.map((x) => x.sn)).size;
    if (a.length < 5) return { n: a.length, st, hour: 0, each: 0 };
    const hour = a.length / Math.max(0.25, Math.min(1, (now - Math.min.apply(null, a.map((x) => x.t))) / 36e5)); return { n: a.length, st, hour, each: hour / st };
  }
  /** ทุกเครื่องทำเจ้าที่รถมาก่อนให้หมด แล้วค่อยขยับ — เวลาเป็นนาทีของวัน · ls ต้องมีเวลารถทุกแถว */
  function queue(ls, each, n, now, cut) {
    let sum = 0, min = 0, never = false;
    const rows = ls.filter((l) => l.left).sort((a, b) => cut[a.car] - cut[b.car]).map((l) => {
      sum += l.left; const h = (cut[l.car] - now) / 60, at = each && n ? now + sum / (each * n) * 60 : null;
      if (h <= 0) never = true; else if (each) min = Math.max(min, Math.ceil(sum / (each * h) - 1e-9));
      const short = Math.min(l.left, Math.max(0, sum - Math.floor(each * n * Math.max(0, h) + 1e-9)));
      return { car: l.car, left: l.left, at, short, ok: at !== null && at <= cut[l.car] + 1e-9, spare: at === null ? null : cut[l.car] - at };
    });
    return { rows, need: min, never, first: rows.length ? rows[0].car : '' };
  }
  /** รถบริษัทแยกตามชื่อรถ: คันไหนครบแล้วออกได้เลย → [{truck, total, left}] ของวันนี้ */
  function trucks(l) {
    const m = new Map(); l.all.forEach((u) => { if (!u.truck || dead(u)) return; const x = m.get(u.truck) || { truck: u.truck, total: 0, left: 0 }; x.total++; if (u.st !== 'done') x.left++; m.set(u.truck, x); });
    return Array.from(m.values()).sort((a, b) => a.truck.localeCompare(b.truck, 'th', { numeric: true }));
  }
  /* ══ คู่ที่หยิบสลับ / กองของ (รอบถัดไป — ยังไม่เปิดในหน้าจอ) ══ */
  function mixups(db, ev) {
    const m = {};
    ev.forEach((e) => {
      const want = e.x && e.x.want; if ((e.k !== 'size' && e.k !== 'item') || !want) return;
      const k = [e.s, want].sort((a, b) => (prod(db, a).size || 0) - (prod(db, b).size || 0) || (a < b ? -1 : 1)).join('|');
      m[k] = m[k] || { a: k.split('|')[0], b: k.split('|')[1], n: 0 }; m[k].n++;
    });
    return Object.values(m).sort((a, b) => b.n - a.n);
  }
  function pile(db) {
    const m = {}, g = (k) => (m[k] = m[k] || { sku: k, need: 0, got: 0, back: 0 });
    db.L.forEach((u) => u.items.forEach((i) => { if (dead(u)) g(i.s).back += i.q; else { g(i.s).need += i.q; g(i.s).got += u.got[i.s] || 0; } }));
    return Object.values(m).sort((a, b) => prod(db, a.sku).base.localeCompare(prod(db, b.sku).base, 'th') || (prod(db, a.sku).size || 0) - (prod(db, b.sku).size || 0));
  }

  G.ScanCore = { SHEET, SRC, src, srcn, plain, tag, CARTONS, up, hm, ms, dm, dayOf, nextDay, eve, shipDay, uid, parts, create, mk, copy, index, addProduct, prod, twin, station, resolve, apply, emit, scan, answer, take, add, hold, command, unlock, tick, bare, tail, settle, adopt, shelf, mode, lift, pick, maybe, boxes, wants, say, trucks, SLOTS, base, idle, fits, tailItem, tailLabel,
    findAll, codesIn, change, noteNow, lanes, byTruck, mins, chores, noFile, caught, pace, queue, mixups, pile, need, have, left, passed, rem, sig, byId, cur, sibs, dead, todo, BAD, LEAD, HEAD, PASS, KINDS, CMD };
})(typeof window !== 'undefined' ? window : globalThis);
