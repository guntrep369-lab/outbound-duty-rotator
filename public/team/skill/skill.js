/**
 * @file skill.js — พาสปอร์ตทักษะ: น้องเรียนงานใหม่ → หัวหน้าทดสอบผ่าน → ได้แสตมป์ + แต้ม → แลกน้ำ / ขนม / ข้าว
 *
 * ข้อมูลอยู่ใน team_kv ของแอปทีม (ไม่ปนกับตารางกะ — team-sync.js ไม่แตะก้อน skill/)
 *   skill/cfg              ตั้งค่า: ทักษะ + เช็กลิสต์ · แต้มต่อระดับ · ของรางวัล · แต้มพิเศษ · เป้าทีม · คนที่ไม่เข้าร่วม
 *                          (ยังไม่มี = DEFAULTS ที่หัวหน้าตกลงไว้)
 *   skill/log/<ปี-เดือน>    สมุดแต้มของเดือนนั้น {id: รายการ} — เพิ่มอย่างเดียว ลงผิด = ยกเลิก (void) ไม่ลบ
 * บันทึกได้เฉพาะหัวหน้า (kv_save ใน supabase/team.sql เช็คเอง) · หัวหน้ากะ / คนดู เห็นอย่างเดียว
 * น้องดูผ่านลิงก์ไม่ต้องล็อกอิน (skill/view.html → team_share_skill) เห็นทุกคนในทีม แต่ไม่เห็นว่าใครกดให้
 *
 * รายการในสมุดแต้ม {id, d, at, p, t, s?, lv?, pts, m?, ref?, why?, by, void?}
 *   d วันที่ 'YYYY-MM-DD' · at เวลาบันทึก (ms) · p ชื่อพนักงาน (ตามรายชื่อในตารางกะ) · by หัวหน้าที่กด
 *   t = base    ตั้งระดับเริ่มต้น (คนเก่าที่ทำเป็นอยู่แล้ว) — ไม่ได้แต้ม ไม่นับเป้าทีม
 *       stamp   ทดสอบผ่านขึ้นระดับ lv ของทักษะ s ได้ pts ตามระดับ · m = พี่เลี้ยงที่สอน
 *       teach   แต้มของพี่เลี้ยง (p = พี่เลี้ยง) ref = id ของ stamp ที่สอนจนผ่าน
 *       bonus   แต้มพิเศษ why = เพราะอะไร (แจ้งเกือบเกิดเหตุ / ไอเดีย …)
 *       redeem  แลกของ pts ติดลบ why = ชื่อของรางวัล · baht = ราคาตอนแลก (งบเดือน) · rq = เลขคำขอจากร้านแลกแต้ม (team_redeem)
 *       nopt    หัวหน้ายกเลิกแต้มลงข้อมูลอัตโนมัติ 1 ช่อง (pts 0) · ref = รหัสช่อง เช่น close|2026-12-22|morning (pts.js)
 *               ยกเลิก nopt (void) = แต้มช่องนั้นกลับมา
 *   void = {by, at, why} ยกเลิกแล้ว ไม่นับ
 *
 * กระเป๋าเดียว (ร้านแลกแต้ม 22 ธ.ค. 2569): แต้มที่มี = สมุดแต้มนี้ + แต้มลงข้อมูลที่คิดจากสมุดกะ (pts.js) − ที่แลกไป
 *   คำขอแลกที่รอหัวหน้า "จอง" แต้มไว้ — ใช้ได้ = แต้มที่มี − ที่จอง · build(…, extra {auto, hold}) รวมให้
 *   cfg.auto = ตั้งค่าแต้มลงข้อมูล (autoOf) · ของรางวัลมี baht (ราคา) + lim (แลกได้กี่ครั้งต่อคนต่อเดือน · 0 = ไม่จำกัด)
 * ระดับ: 0 ยังไม่เคย · 1 ดูงาน · 2 ทำได้มีคนดู · 3 ทำเองได้ถูก · 4 สอนคนอื่นได้
 *
 * เปิดเป็น window.TeamSkill
 *   DEFAULTS LEVELS START · cfgOf(raw) · build(cfg, list, people) · coverage(st, days) · check*(…) · store(db, me)
 */
(function (G) {
  'use strict';

  var IMG_RE = /^[A-Za-z][A-Za-z0-9]{0,11}\/[a-z0-9]{6,16}\.jpg$/;   // รูปสินค้า = ชื่อไฟล์ใน bucket 'shop' (supabase/team.sql shop_add)
  var START = '2026-12';          // เดือนแรกของสมุดแต้ม — โหลดก้อนตั้งแต่เดือนนี้
  var CFG = 'skill/cfg';
  var LOG = 'skill/log/';
  var MAX = 4;                    // ระดับสูงสุด
  var GOOD = 3;                   // ระดับนี้ขึ้นไป = ทำเองได้ (นับว่ากะนี้มีคนทำเป็น)
  var LEVELS = ['ยังไม่เคย', 'ดูงาน', 'ทำได้มีคนดู', 'ทำเองได้ถูก', 'สอนคนอื่นได้'];
  var TYPES = { base: 'ตั้งต้น', stamp: 'ผ่านทักษะ', teach: 'สอนจนผ่าน', bonus: 'แต้มพิเศษ', redeem: 'แลกของ', nopt: 'ยกเลิกแต้มลงข้อมูล' };

  /** ค่าที่หัวหน้าตกลงไว้ (12 ธ.ค. 2569) — id ทักษะ / ของรางวัล ห้ามเปลี่ยน สมุดแต้มผูกกับ id */
  var DEFAULTS = {
    skills: [
      { id: 'pick', name: 'หยิบ', checks: ['อ่านใบหยิบ / โลเคชั่นถูก', 'หยิบครบ ตรง SKU ไม่ข้ามบรรทัด', 'ของไม่พอ / หาไม่เจอ แจ้งทันที'] },
      { id: 'packL', name: 'แพ็คชิ้นใหญ่', checks: ['เลือกกล่อง / วิธีห่อถูกขนาด', 'กันกระแทกครบ ปิดเทปแน่น', 'ติดใบปะหน้าถูกออเดอร์'] },
      { id: 'packS', name: 'แพ็คชิ้นเล็ก', checks: ['เลือกซอง / กล่องถูกขนาด', 'ใส่ของครบตามออเดอร์', 'ติดใบปะหน้าถูกออเดอร์'] },
      { id: 'qcS', name: 'สแกน QC ชิ้นเล็ก', checks: ['สแกนครบทุกชิ้น', 'ของไม่ตรงออเดอร์ แยกออกได้', 'อ่านจอเตือนเข้าใจ'] },
      { id: 'qcL', name: 'สแกน QC ชิ้นใหญ่', checks: ['เช็คสภาพกล่อง / ป้ายก่อนสแกน', 'สแกนครบทุกชิ้น', 'ของไม่ตรงออเดอร์ แยกออกได้'] },
      { id: 'key', name: 'คีย์ระบบ', checks: ['คีย์ยอดส่งประจำวันถูก', 'ค้นออเดอร์ / สถานะในระบบได้', 'แก้คีย์ผิดได้'] },
      { id: 'check', name: 'เช็คงานระบบ', checks: ['ดูงานค้างในระบบได้', 'เทียบยอด หยิบ–แพ็ค–ส่ง ตรงกัน', 'เจอผิดแจ้งหัวหน้าได้'] },
      { id: 'print', name: 'ปริ้นใบหยิบ', checks: ['ดึงออเดอร์ / รอบที่ต้องปริ้นถูก', 'ปริ้นครบ ไม่ซ้ำ', 'แจกใบให้ทีมถูกโซน'] },
    ],
    pts: { lv: [0, 5, 10, 20, 30], teach: 15 },
    rewards: [
      { id: 'water', name: 'น้ำ 1 ขวด', cost: 10, baht: 10, lim: 0 },
      { id: 'snack', name: 'ขนม 1 ห่อ', cost: 15, baht: 20, lim: 0 },
      { id: 'meal', name: 'เลี้ยงข้าว 1 มื้อ', cost: 60, baht: 60, lim: 1 },
    ],
    bonus: [
      { name: 'แจ้งเกือบเกิดเหตุ', pts: 5 },
      { name: 'ไอเดียปรับปรุงงาน (ได้ใช้จริง)', pts: 20 },
      { name: 'มาครบเดือน ไม่สาย', pts: 10 },
    ],
    goal: { n: 30, prize: 'เลี้ยงข้าวทั้งทีม 1 มื้อ' },
    hide: [],
    /**
     * แต้มลงข้อมูล + ร้านแลกแต้ม (หัวหน้าตกลง 22 ธ.ค. 2569) — ปิดไว้จนหัวหน้ากดเปิด · start = วันแรกที่นับ (ตั้งตอนเปิด)
     * close ปิดกะตรงเวลา · orders ลงออเดอร์ของวัน · ot ตอบ OT ของตัวเอง (ไม่มีก็ได้แต้ม) · cap เพดานต่อคนต่อเดือน
     * closeH = ปิดกะได้ถึงกี่ชั่วโมงหลังเลิกกะ (ออเดอร์ = วันเดียวกัน · OT = ถึงสิ้นวันถัดไป) · budget บาทต่อเดือน
     * pick = 🚚 ส่งมอบด่วนคันละกี่แต้ม (รูป + ลายเซ็นขึ้นครบ · 0 = ไม่นับ · หัวหน้าตกลง 23 ธ.ค. 2569 = 5)
     * team = โบนัสทีมรายสัปดาห์ (ยังไม่ใช้ — ปิดไว้): สัปดาห์ที่ปิดกะตรงเวลา + ลงออเดอร์ครบ ≥ pct% ทุกคนที่ได้แต้มลงข้อมูลสัปดาห์นั้นได้ +pts
     */
    auto: { on: false, start: '', close: 2, orders: 1, ot: 1, pick: 5, cap: 30, closeH: 2, budget: 1000, team: { on: false, pts: 5, pct: 100 } },
  };

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function txt(v, n) { return typeof v === 'string' ? Array.from(v.trim()).slice(0, n).join('') : ''; }
  function int(v, lo, hi, def) { return typeof v === 'number' && isFinite(v) && v === Math.floor(v) && v >= lo && v <= hi ? v : def; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(t) { return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  /** เดือนจาก a ถึง b ('YYYY-MM') รวมหัวท้าย */
  function months(a, b) {
    var out = [], y = +a.slice(0, 4), m = +a.slice(5, 7);
    for (var i = 0; i < 240; i++) {
      var k = y + '-' + p2(m);
      if (k > b) break;
      out.push(k);
      if (++m > 12) { m = 1; y++; }
    }
    return out;
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function bool(v, def) { return typeof v === 'boolean' ? v : def; }
  /** ตั้งค่าแต้มลงข้อมูล — ช่องเสีย = ค่าเริ่มต้นของช่องนั้น */
  function autoOf(raw) {
    var r = isObj(raw) ? raw : {}, d = DEFAULTS.auto, t = isObj(r.team) ? r.team : {};
    return {
      on: bool(r.on, d.on), start: typeof r.start === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.start) ? r.start : '',
      close: int(r.close, 0, 20, d.close), orders: int(r.orders, 0, 20, d.orders), ot: int(r.ot, 0, 20, d.ot), pick: int(r.pick, 0, 50, d.pick),
      cap: int(r.cap, 0, 999, d.cap), closeH: int(r.closeH, 0, 12, d.closeH), budget: int(r.budget, 0, 999999, d.budget),
      team: { on: bool(t.on, d.team.on), pts: int(t.pts, 0, 50, d.team.pts), pct: int(t.pct, 50, 100, d.team.pct) },
    };
  }

  /**
   * ตั้งค่าที่ใช้ได้จริงจากก้อน skill/cfg — ช่องไหนเสีย / ไม่มี ใช้ค่าเริ่มต้นของช่องนั้น
   * ทักษะ: id ห้ามซ้ำ · on:false = ซ่อน (ประวัติยังอยู่) · เช็กลิสต์ว่างไม่ได้
   */
  function cfgOf(raw) {
    var r = isObj(raw) ? raw : {}, d = DEFAULTS, out = {};
    var seen = {};
    out.skills = (Array.isArray(r.skills) ? r.skills : d.skills).filter(function (s) {
      if (!isObj(s) || !/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(s.id || '') || seen[s.id] || !txt(s.name, 30)) return false;
      return (seen[s.id] = true);
    }).map(function (s) {
      var ch = (Array.isArray(s.checks) ? s.checks : []).map(function (c) { return txt(c, 80); }).filter(Boolean).slice(0, 8);
      return { id: s.id, name: txt(s.name, 30), checks: ch.length ? ch : ['ทำให้ดูได้ถูกต้อง'], on: s.on !== false };
    });
    if (!out.skills.length) out.skills = clone(d.skills).map(function (s) { s.on = true; return s; });
    var pl = isObj(r.pts) && Array.isArray(r.pts.lv) ? r.pts.lv : d.pts.lv;
    out.pts = {
      lv: [0, 1, 2, 3, 4].map(function (i) { return i === 0 ? 0 : int(pl[i], 0, 500, d.pts.lv[i]); }),
      teach: int(isObj(r.pts) ? r.pts.teach : null, 0, 500, d.pts.teach),
    };
    var rs = {};
    out.rewards = (Array.isArray(r.rewards) ? r.rewards : d.rewards).filter(function (x) {
      if (!isObj(x) || !/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(x.id || '') || rs[x.id] || !txt(x.name, 40) || int(x.cost, 1, 9999, 0) === 0) return false;
      return (rs[x.id] = true);
    }).map(function (x) {
      var dd = d.rewards.filter(function (y) { return y.id === x.id; })[0] || {};
      var o = { id: x.id, name: txt(x.name, 40), cost: x.cost, on: x.on !== false,
        baht: int(x.baht, 0, 99999, typeof dd.baht === 'number' ? dd.baht : 0), lim: int(x.lim, 0, 99, typeof dd.lim === 'number' ? dd.lim : 0) };
      // ร้านแบบช้อปปี้ (team_v21_shop): รูป (ที่เก็บ 'shop') · รายละเอียด · จำนวนของ stock ณ เวลา sat (ไม่มี = ไม่นับ)
      if (typeof x.img === 'string' && IMG_RE.test(x.img) && x.img.split('/')[0] === x.id) o.img = x.img;
      if (txt(x.desc, 200)) o.desc = txt(x.desc, 200);
      var sk = int(x.stock, 0, 9999, null);
      if (sk !== null) { o.stock = sk; o.sat = int(x.sat, 0, 4102444800000, 0); }
      return o;
    });
    out.bonus = (Array.isArray(r.bonus) ? r.bonus : d.bonus).filter(function (x) { return isObj(x) && txt(x.name, 40) && int(x.pts, 1, 200, 0); })
      .map(function (x) { return { name: txt(x.name, 40), pts: x.pts }; }).slice(0, 12);
    var g = isObj(r.goal) ? r.goal : d.goal;
    out.goal = { n: int(g.n, 0, 999, d.goal.n), prize: txt(g.prize, 60) || (g.n === 0 ? '' : d.goal.prize) };
    out.hide = (Array.isArray(r.hide) ? r.hide : []).map(function (x) { return txt(x, 80); }).filter(Boolean);
    out.auto = autoOf(r.auto);
    return out;
  }

  /** ทักษะที่ใช้อยู่ (ไม่ซ่อน) */
  function onSkills(cfg) { return cfg.skills.filter(function (s) { return s.on; }); }
  function skillOf(cfg, id) { return cfg.skills.filter(function (s) { return s.id === id; })[0] || null; }

  /** ก้อนสมุดแต้มทุกเดือน → รายการเรียงตามเวลาบันทึก (รายการเสียข้าม) */
  function listOf(chunks) {
    var out = [];
    Object.keys(chunks || {}).forEach(function (k) {
      var v = chunks[k];
      if (!isObj(v)) return;
      Object.keys(v).forEach(function (id) {
        var e = v[id];
        if (!isObj(e) || !TYPES[e.t] || typeof e.p !== 'string' || typeof e.pts !== 'number' || !/^\d{4}-\d\d-\d\d$/.test(e.d || '')) return;
        var x = clone(e); x.id = id;
        out.push(x);
      });
    });
    return out.sort(function (a, b) { return (a.at || 0) - (b.at || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  }

  /**
   * สถานะทั้งทีมจากสมุดแต้ม
   * @param people [{name, nick?}] พนักงาน (ไม่รวม OS) ตามรายชื่อในตารางกะ — คนที่ซ่อนใน cfg.hide ไม่ขึ้นตาราง
   * @param extra {auto:{ชื่อ: แต้มลงข้อมูล}, hold:{ชื่อ: แต้มที่คำขอรอหัวหน้าจองไว้}} (pts.js) — ไม่ส่ง = สมุดแต้มอย่างเดียว
   * @returns {people:[{name, nick, short, lv:{s:n}, pts, earned, stamps, month, auto, hold, use}], lv(p,s), pts(p), use(p),
   *           goal:{n, got, prize, month}, list (รายการที่ไม่ถูกยกเลิก), all (ทั้งหมดรวมที่ยกเลิก)}
   *   pts = แต้มที่มี (สมุดแต้ม + แต้มลงข้อมูล) · use = ใช้ได้ (pts − ที่จอง)
   */
  function build(cfg, list, people, today, extra) {
    today = today || ymd(new Date());
    var mon = today.slice(0, 7), L = {}, P = {}, E = {}, ST = {}, MS = {}, live = [];
    var AU = (extra && isObj(extra.auto)) ? extra.auto : {}, HO = (extra && isObj(extra.hold)) ? extra.hold : {};
    function lvOf(p, s) { return (L[p] && L[p][s]) || 0; }
    (list || []).forEach(function (e) {
      if (e.void) return;
      live.push(e);
      var p = e.p;
      if ((e.t === 'base' || e.t === 'stamp') && typeof e.s === 'string') {
        (L[p] = L[p] || {})[e.s] = int(e.lv, 0, MAX, 0);
      }
      P[p] = (P[p] || 0) + e.pts;
      if (e.pts > 0) E[p] = (E[p] || 0) + e.pts;
      if (e.t === 'stamp') {
        ST[p] = (ST[p] || 0) + 1;
        if (e.d.slice(0, 7) === mon) MS[p] = (MS[p] || 0) + 1;
      }
    });
    Object.keys(AU).forEach(function (p) { var v = +AU[p] || 0; if (v) { P[p] = (P[p] || 0) + v; if (v > 0) E[p] = (E[p] || 0) + v; } });
    function hold(p) { return Math.max(0, +HO[p] || 0); }
    var hide = {};
    cfg.hide.forEach(function (n) { hide[n] = true; });
    var rows = (people || []).filter(function (x) { return x && typeof x.name === 'string' && x.name && !hide[x.name]; }).map(function (x) {
      var lv = {};
      cfg.skills.forEach(function (s) { lv[s.id] = lvOf(x.name, s.id); });
      return { name: x.name, nick: x.nick || '', short: short(x), lv: lv, pts: P[x.name] || 0, earned: E[x.name] || 0,
        stamps: ST[x.name] || 0, month: MS[x.name] || 0, auto: +AU[x.name] || 0, hold: hold(x.name), use: (P[x.name] || 0) - hold(x.name) };
    });
    var got = live.filter(function (e) { return e.t === 'stamp' && e.d.slice(0, 7) === mon; }).length;
    return {
      today: today, people: rows, list: live, all: list || [],
      lv: lvOf, pts: function (p) { return P[p] || 0; }, use: function (p) { return (P[p] || 0) - hold(p); },
      goal: { n: cfg.goal.n, got: got, prize: cfg.goal.prize, month: mon, done: cfg.goal.n > 0 && got >= cfg.goal.n },
    };
  }

  /** ชื่อที่โชว์ — ชื่อเล่นก่อน ไม่มีใช้ชื่อแรก (ตัดคำนำหน้า) แบบเดียวกับหน้าวันนี้ */
  function short(p) {
    if (p.nick) return p.nick;
    var n = String(p.name).replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/, '').trim();
    return n.split(/\s+/)[0] || p.name;
  }

  /* ── กติกาก่อนบันทึก (หน้าเว็บเรียกก่อน · store เรียกซ้ำกับข้อมูลล่าสุด) ── */
  function person(st, p) {
    var x = st.people.filter(function (r) { return r.name === p; })[0];
    if (!x) throw fail('ไม่พบ ' + p + ' ในรายชื่อพนักงาน');
    return x;
  }
  /** ทดสอบผ่าน → [stamp, teach?] · ticks = ติ๊กครบทุกข้อของเช็กลิสต์ไหม */
  function checkStamp(cfg, st, p, s, o) {
    o = o || {};
    var sk = skillOf(cfg, s);
    if (!sk || !sk.on) throw fail('ไม่พบทักษะนี้');
    person(st, p);
    var cur = st.lv(p, s);
    if (cur >= MAX) throw fail(p + ' ได้ระดับ ' + MAX + ' ' + sk.name + ' แล้ว');
    if (!o.ticks) throw fail('ติ๊กเช็กลิสต์ให้ครบทุกข้อก่อน');
    var lv = cur + 1, out = [{ t: 'stamp', p: p, s: s, lv: lv, pts: cfg.pts.lv[lv] }];
    if (o.m) {
      if (o.m === p) throw fail('พี่เลี้ยงต้องเป็นคนอื่น');
      person(st, o.m);
      if (st.lv(o.m, s) < GOOD) throw fail(o.m + ' ยังไม่ถึงระดับ ' + GOOD + ' ' + sk.name + ' — เป็นพี่เลี้ยงไม่ได้');
      out[0].m = o.m;
      if (cfg.pts.teach > 0) out.push({ t: 'teach', p: o.m, s: s, lv: lv, pts: cfg.pts.teach });
    }
    return out;
  }
  /** ตั้งระดับเริ่มต้น (ไม่ได้แต้ม) */
  function checkBase(cfg, st, p, s, lv) {
    var sk = skillOf(cfg, s);
    if (!sk) throw fail('ไม่พบทักษะนี้');
    person(st, p);
    if (int(lv, 0, MAX, -1) < 0) throw fail('ระดับต้องเป็น 0–' + MAX);
    if (st.lv(p, s) === lv) throw fail(p + ' อยู่ระดับ ' + lv + ' อยู่แล้ว');
    return [{ t: 'base', p: p, s: s, lv: lv, pts: 0 }];
  }
  function checkBonus(cfg, st, p, why, pts) {
    person(st, p);
    var w = txt(why, 80);
    if (!w) throw fail('บอกว่าให้แต้มเพราะอะไร');
    if (int(pts, 1, 200, 0) === 0) throw fail('แต้มพิเศษต้องเป็น 1–200');
    return [{ t: 'bonus', p: p, why: w, pts: pts }];
  }
  /** แลกของนี้ไปแล้วกี่ครั้งเดือนนี้ (สมุดแต้ม ไม่นับที่ยกเลิก) + คำขอที่ยังรอหัวหน้า (waits = จำนวนรอของ p ชิ้นนี้) */
  /** แลกเดือน mon ไปกี่ชิ้น (n = จำนวนชิ้น ไม่มี = 1) + waits = ชิ้นในคำขอที่รออยู่ */
  function usedOf(st, p, rid, mon, waits) {
    return st.list.reduce(function (n, e) { return e.t === 'redeem' && e.p === p && e.s === rid && e.d.slice(0, 7) === mon ? n + nOf(e) : n; }, 0) + (waits || 0);
  }
  /** จำนวนชิ้นของรายการแลก (team_private.shop_n) */
  function nOf(e) { return int(e && e.n, 1, 5, 1); }
  /** หัวหน้ากดแลกให้ตรง ๆ — ใช้ได้ (ไม่นับที่จองไว้) ต้องพอ · ของที่จำกัดต่อเดือนต้องยังไม่ครบ · waits = คำขอของชิ้นนี้ที่รออยู่ */
  function checkRedeem(cfg, st, p, rid, waits) {
    var x = person(st, p), r = cfg.rewards.filter(function (y) { return y.id === rid && y.on; })[0];
    if (!r) throw fail('ไม่พบของรางวัลนี้');
    var use = typeof x.use === 'number' ? x.use : x.pts;
    if (r.lim && usedOf(st, p, rid, st.today.slice(0, 7), waits) >= r.lim) throw fail(x.short + ' แลก' + r.name + 'ครบ ' + r.lim + ' ครั้งของเดือนนี้แล้ว');
    if (use < r.cost) throw fail(x.short + ' มี ' + use + ' แต้ม' + (x.hold ? ' (จองไว้ ' + x.hold + ')' : '') + ' — ยังขาดอีก ' + (r.cost - use) + ' แต้ม');
    var e = { t: 'redeem', p: p, s: rid, why: r.name, pts: -r.cost };
    if (r.baht) e.baht = r.baht;
    return [e];
  }
  /** หัวหน้ายกเลิกแต้มลงข้อมูล 1 ช่อง (pts.js events) — บอกเหตุผล · ช่องที่ยกเลิกอยู่แล้วซ้ำไม่ได้ */
  function checkNopt(cfg, st, ev, why) {
    if (!ev || typeof ev.id !== 'string' || !ev.p) throw fail('ไม่พบแต้มนี้');
    if (st.list.some(function (e) { return e.t === 'nopt' && e.ref === ev.id; })) throw fail('แต้มนี้ยกเลิกไปแล้ว');
    var w = txt(why, 80);
    if (!w) throw fail('บอกเหตุผลที่ยกเลิก');
    if (ev.pts > 0 && st.pts(ev.p) - ev.pts < 0) throw fail('ยกเลิกไม่ได้ — แต้มของ ' + ev.p + ' จะติดลบ (แลกของไปแล้ว)');
    return [{ t: 'nopt', p: ev.p, ref: ev.id, why: w, pts: 0 }];
  }
  /**
   * ยกเลิกรายการ → id ที่ต้องยกเลิกพร้อมกัน (stamp พาแต้มพี่เลี้ยงไปด้วย)
   * ยกเลิกระดับที่มีระดับสูงกว่าตามมาแล้วไม่ได้ · ยกเลิกแล้วแต้มติดลบ (แลกของไปแล้ว) ไม่ได้
   */
  function checkVoid(cfg, st, id) {
    var e = st.all.filter(function (x) { return x.id === id; })[0];
    if (!e) throw fail('ไม่พบรายการนี้');
    if (e.void) throw fail('รายการนี้ยกเลิกไปแล้ว');
    var ids = [id];
    if (e.t === 'teach' && e.ref) throw fail('แต้มพี่เลี้ยงผูกกับแสตมป์ — ยกเลิกที่แสตมป์ของน้อง');
    if (e.t === 'redeem' && e.rq) throw fail('ของที่แลกจากร้านแลกแต้ม — ให้ไปแล้ว ยกเลิกในสมุดไม่ได้');
    if (e.t === 'stamp' || e.t === 'base') {
      var later = st.list.filter(function (x) { return x !== e && x.p === e.p && x.s === e.s && (x.t === 'stamp' || x.t === 'base') && (x.at || 0) >= (e.at || 0); })[0];
      if (later) throw fail('มี' + TYPES[later.t] + 'ระดับ ' + later.lv + ' ตามมาแล้ว — ยกเลิกอันล่าสุดก่อน');
      st.list.forEach(function (x) { if (x.t === 'teach' && x.ref === id) ids.push(x.id); });
    }
    var take = {};
    st.list.forEach(function (x) { if (ids.indexOf(x.id) >= 0) take[x.p] = (take[x.p] || 0) + x.pts; });
    Object.keys(take).forEach(function (p) {
      if (st.pts(p) - take[p] < 0) throw fail('ยกเลิกไม่ได้ — แต้มของ ' + p + ' จะติดลบ (แลกของไปแล้ว) · ยกเลิกการแลกของก่อน');
    });
    return ids;
  }

  /**
   * 7 วันข้างหน้า: แต่ละกะมีคนทำเป็น (ระดับ 3 ขึ้นไป) ที่มาทำงานกี่คน — คิดจากตารางกะจริง (ลา / หยุด ไม่นับ)
   * @param days [{date, shifts:[{id, name, people:[ชื่อ]}]}]  จาก TeamToday.build ทีละวัน (ตัด OS ออกแล้ว)
   * @returns [{date, id, name, n:{s: จำนวน}, who:{s:[ชื่อ]}, staff}] · n = 0 ไม่มีคนทำเป็น · 1 = ถ้าคนนี้ลา ไม่มีคนแทน
   */
  function coverage(cfg, st, days) {
    var out = [];
    (days || []).forEach(function (d) {
      (d.shifts || []).forEach(function (sh) {
        var n = {}, who = {}, ppl = (sh.people || []).filter(function (nm) { return st.people.some(function (r) { return r.name === nm; }); });
        onSkills(cfg).forEach(function (s) {
          who[s.id] = ppl.filter(function (nm) { return st.lv(nm, s.id) >= GOOD; });
          n[s.id] = who[s.id].length;
        });
        out.push({ date: d.date, id: sh.id, name: sh.name, n: n, who: who, staff: ppl.length });
      });
    });
    return out;
  }

  /**
   * ทักษะที่ควรเรียนต่อ + พี่เลี้ยงที่สอนได้ (ระดับ 4)
   * เรียนค้างอยู่ (ระดับ 1–2) ต่อให้จบก่อน — ค้างหลายอันเอาอันที่ใกล้ 3 ที่สุด · ไม่มีค้าง = ทักษะแรกที่ยังไม่เคย (ตามลำดับในตาราง)
   */
  function nextOf(cfg, st, p) {
    var best = null;
    onSkills(cfg).forEach(function (s) {
      var v = st.lv(p, s.id);
      if (v >= GOOD) return;
      if (!best || (v > 0 && v > best.lv)) best = { s: s, lv: v };
    });
    if (!best) return null;
    var men = st.people.filter(function (r) { return r.name !== p && r.lv[best.s.id] >= MAX; }).map(function (r) { return r.short; });
    return { skill: best.s, lv: best.lv, next: best.lv + 1, pts: cfg.pts.lv[best.lv + 1], mentors: men };
  }
  /** ของรางวัลชิ้นถัดไปที่ยังแลกไม่ได้ */
  function nextReward(cfg, pts) {
    return cfg.rewards.filter(function (r) { return r.on && r.cost > pts; }).sort(function (a, b) { return a.cost - b.cost; })[0] || null;
  }

  /**
   * ที่เก็บ — ใช้ TeamDB ที่ล็อกอินแล้ว (โหมดซ้อม / ของจริง เหมือนกัน: kvGet · kvSave)
   * load() → {cfg, cfgRaw, cfgRev, chunks:{k: v}, list}
   * add(st, rows, me) · voidIt(id, why) · saveCfg(cfg, base)
   */
  function store(db, me) {
    function who() { return typeof me === 'function' ? me() : me || ''; }
    async function load(now) {
      var mon = ymd(now || new Date()).slice(0, 7), keys = [CFG].concat(months(START, mon < START ? START : mon).map(function (m) { return LOG + m; }));
      var rows = await db.kvGet(keys), cfgRow = null, chunks = {};
      rows.forEach(function (r) {
        if (r.k === CFG) cfgRow = r;
        else if (r.k.indexOf(LOG) === 0 && isObj(r.v)) chunks[r.k] = r.v;
      });
      return { cfg: cfgOf(cfgRow && cfgRow.v), cfgRaw: cfgRow ? cfgRow.v : null, cfgRev: cfgRow ? cfgRow.rev : 0, chunks: chunks, list: listOf(chunks) };
    }
    /** อ่าน-แก้-ส่ง ก้อนเดียว · มีคนบันทึกก้อนเดียวกันพร้อมกัน = อ่านใหม่แล้วรวมอีกรอบ (รายการคนละ id ไม่ชนกัน) */
    async function put(k, fn) {
      for (var i = 0; i < 4; i++) {
        var r = (await db.kvGet([k]))[0], v = fn(clone(r && isObj(r.v) ? r.v : {}));
        var res = await db.kvSave([{ k: k, v: v, base: r ? r.rev : 0 }], who());
        if (res && !res.conflict) return res;
      }
      throw fail('มีคนบันทึกพร้อมกันหลายครั้ง — ลองใหม่อีกครั้ง');
    }
    return {
      load: load,
      /** rows จาก check*() — ลงวันนี้ ทั้งชุดอยู่ก้อนเดือนเดียวกัน · teach ผูก ref กับ stamp ตัวแรก */
      add: async function (rows, now) {
        now = now || new Date();
        var d = ymd(now), at = now.getTime(), by = who(), first = null;
        var out = rows.map(function (r) {
          var e = clone(r);
          e.id = newId();
          e.d = d; e.at = at; e.by = by;
          if (!first) first = e.id;
          else if (e.t === 'teach') e.ref = first;
          return e;
        });
        await put(LOG + d.slice(0, 7), function (v) { out.forEach(function (e) { var x = clone(e); delete x.id; v[e.id] = x; }); return v; });
        return out;
      },
      /** ยกเลิก — ids จาก checkVoid · หาก้อนจากวันที่ของรายการ */
      voidIt: async function (st, ids, why) {
        var w = txt(why, 120);
        if (!w) throw fail('บอกเหตุผลที่ยกเลิก');
        var by = who(), at = Date.now(), byK = {};
        ids.forEach(function (id) {
          var e = st.all.filter(function (x) { return x.id === id; })[0];
          if (!e) throw fail('ไม่พบรายการนี้');
          (byK[LOG + e.d.slice(0, 7)] = byK[LOG + e.d.slice(0, 7)] || []).push(id);
        });
        for (var k in byK) {
          await put(k, function (v) {
            byK[k].forEach(function (id) { if (isObj(v[id]) && !v[id].void) v[id].void = { by: by, at: at, why: w }; });
            return v;
          });
        }
      },
      /** ตั้งค่าทั้งก้อน · base = rev ที่โหลดมา — มีคนแก้ไปก่อน = ไม่บันทึก */
      saveCfg: async function (cfg, base) {
        var res = await db.kvSave([{ k: CFG, v: cfg, base: base || 0 }], who());
        if (res && res.conflict) throw fail('มีคนแก้ตั้งค่าไปก่อนแล้ว — กดโหลดใหม่แล้วแก้อีกครั้ง');
        return res.revs[CFG];
      },
    };
  }
  G.TeamSkill = {
    START: START, CFG: CFG, LOG: LOG, MAX: MAX, GOOD: GOOD, LEVELS: LEVELS, TYPES: TYPES, DEFAULTS: DEFAULTS,
    cfgOf: cfgOf, autoOf: autoOf, usedOf: usedOf, nOf: nOf, IMG_RE: IMG_RE, checkNopt: checkNopt, onSkills: onSkills, skillOf: skillOf, listOf: listOf, build: build, short: short, months: months, ymd: ymd,
    checkStamp: checkStamp, checkBase: checkBase, checkBonus: checkBonus, checkRedeem: checkRedeem, checkVoid: checkVoid,
    coverage: coverage, nextOf: nextOf, nextReward: nextReward, store: store,
  };
})(typeof window !== 'undefined' ? window : globalThis);
