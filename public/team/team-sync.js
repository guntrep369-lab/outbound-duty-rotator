/**
 * @file team-sync.js — ตารางกะ + สมุดกะ เก็บบน Supabase ของแอปทีม (แทนการส่งผ่านชีตของ roster-sync.js)
 *
 * ข้อมูลชุดเดิม (wms:roster) แบ่งเป็นก้อนในตาราง team_kv แต่ละก้อนมีเลขฉบับของตัวเอง
 *   roster/employees roster/outsource roster/periods roster/holidays roster/extraPro roster/shiftDefs  (รายการทั้งก้อน)
 *   roster/<ส่วน>/<ปี-เดือน>  ช่องของเดือนนั้น เช่น roster/overrides/2026-12 roster/shiftLog/2026-12
 *   roster/<ส่วน>/_           ช่องที่ไม่มีเดือน เช่น kpiData (ตามชื่อคน) minStaff (ตามกะ)
 *   roster/meta               ยกข้อมูลเดิมมาเมื่อไร จากไหน (ไม่ใช่ข้อมูลตารางกะ)
 * บันทึกส่งเฉพาะก้อนที่แก้ เครื่องอื่นดึงเฉพาะก้อนที่เปลี่ยน — ข้อมูลทั้งปีไม่ต้องวิ่งไปมาทุกครั้งที่แก้ช่องเดียว
 *
 * สองเครื่องแก้พร้อมกัน: kv_save ไม่รับก้อนที่มีคนบันทึกไปก่อน เครื่องนี้รวมสองฝั่งด้วย RosterSync.merge3
 * กติกาเดียวกับตอนใช้ชีต (ช่องแก้คนละช่องรวมเอง · รายการทั้งก้อนแก้ทั้งสองฝั่ง = ถามคน) แล้วส่งใหม่
 * ทุกเครื่องยังเก็บข้อมูลไว้ในเบราว์เซอร์ก่อนเสมอ เน็ตหลุดก็ใช้ได้ ส่งขึ้นทีหลัง
 *
 * ต้องโหลด roster-sync.js ก่อน · เปิดเป็น window.TeamSync
 */
(function (G) {
  'use strict';

  var PREFIX = 'roster/';
  var META = PREFIX + 'meta';
  // headTasks / headDone = งานหัวหน้า (team-tasks.js): รายการงาน · ติ๊กแล้วของแต่ละรอบ ("2026-12|ship" → ก้อนเดือน 2026-12)
  var LISTS = ['employees', 'outsource', 'periods', 'holidays', 'extraPro', 'events', 'hrWhy', 'shiftDefs', 'headTasks'];
  var MAPS = ['overrides', 'kpiData', 'minStaff', 'osExtra', 'shiftLog', 'late', 'ot', 'headDone'];
  var MONTH = /^(\d{4}-\d\d)(?:-\d\d)?(?:\||$)/;
  var CHUNK = 50;            // kv_save รับทีละไม่เกิน 50 ก้อน
  var LOCAL = 'wms:team:roster';   // ตารางกะของแอปทีมในเครื่องนี้ (แยกจาก wms:roster ของ WMS เดิม)
  var STATE = 'wms:team:sync';     // ซิงก์กับแอปทีมถึงฉบับไหน
  var OLD = 'wms:roster';          // ที่เก็บเดิม: ขั้น 2 รุ่นแรก (d4a44e8) แอปทีมเก็บใต้คีย์นี้ร่วมกับ WMS
  var BACKUP = 'outbound-team-backup';   // ไฟล์สำรอง — team_backup ใน SQL (สคริปต์ Drive) กับปุ่ม ⬇ ดาวน์โหลด ทำรูปเดียวกัน

  function RS() { return G.RosterSync; }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function json(v) { return JSON.stringify(v === undefined ? null : v); }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function fail(msg) { var e = new Error(msg); e.team = true; return e; }

  /** ช่องนี้อยู่ก้อนเดือนไหน — สมุดกะดูวันที่ของรายการ ส่วนอื่นดูวันที่ขึ้นต้น key ("2026-12-05|ชื่อ") */
  function partOf(name, key, val) {
    var src = name === 'shiftLog' ? (val && typeof val.date === 'string' ? val.date : '') : key;
    var m = MONTH.exec(src);
    return m ? m[1] : '_';
  }

  /** ชนิดของก้อน: list (รายการทั้งก้อน) · map (ช่องของส่วนหนึ่ง) · meta · null = ไม่ใช่ของตารางกะ */
  function kind(k) {
    if (typeof k !== 'string' || k.indexOf(PREFIX) !== 0) return null;
    if (k === META) return 'meta';
    var rest = k.slice(PREFIX.length).split('/');
    if (rest.length === 1 && LISTS.indexOf(rest[0]) >= 0) return 'list';
    if (rest.length === 2 && MAPS.indexOf(rest[0]) >= 0 && rest[1]) return 'map';
    return null;
  }
  function nameOf(k) { return k.slice(PREFIX.length).split('/')[0]; }

  /** ก้อนเดือนที่ไม่เหลือช่องเลย ({}) = ไม่มีก้อน — พนักงานส่ง null ไม่ได้ (ฐานรับแต่ก้อนที่เป็นช่อง) จึงส่ง {} แทน */
  function noEmpty(r) {
    return kind(r.k) === 'map' && r.v && typeof r.v === 'object' && !Array.isArray(r.v) && !Object.keys(r.v).length ? Object.assign({}, r, { v: null }) : r;
  }

  /** ข้อมูลทั้งชุด → ก้อน {k: ค่า} · ส่วนที่เป็นช่องไม่มีช่องเลยในเดือนนั้น = ไม่มีก้อน */
  function split(d) {
    d = asObj(d);
    var out = {};
    LISTS.forEach(function (n) { if (d[n] !== undefined) out[PREFIX + n] = clone(d[n]); });
    MAPS.forEach(function (n) {
      var m = asObj(d[n]);
      for (var key in m) {
        var bk = PREFIX + n + '/' + partOf(n, key, m[key]);
        (out[bk] = out[bk] || {})[key] = clone(m[key]);
      }
    });
    return out;
  }

  /**
   * ก้อน → ข้อมูลทั้งชุด · รายการสมุดกะที่ย้ายเดือน (แก้วันที่) อาจค้างอยู่สองก้อนชั่วคราว
   * เอาตัวที่อยู่ก้อนถูกเดือนก่อน — บันทึกครั้งถัดไปก้อนเก่าจะถูกเขียนใหม่ไม่มีรายการนั้นเอง
   */
  function join(buckets) {
    var d = {}, late = [];
    MAPS.forEach(function (n) { d[n] = {}; });
    Object.keys(buckets || {}).sort().forEach(function (k) {
      var t = kind(k), v = buckets[k];
      if (v === null || v === undefined) return;
      if (t === 'list') d[nameOf(k)] = clone(v);
      else if (t === 'map') {
        var n = nameOf(k), part = k.slice(k.lastIndexOf('/') + 1), m = asObj(v);
        for (var key in m) {
          if (partOf(n, key, m[key]) === part) d[n][key] = clone(m[key]);
          else late.push([n, key, m[key]]);
        }
      }
    });
    late.forEach(function (x) { if (d[x[0]][x[1]] === undefined) d[x[0]][x[1]] = clone(x[2]); });
    return d;
  }

  /** รวมก้อนเดียวสามฝั่งด้วยกติกาเดียวกับตอนใช้ชีต @returns {{v, clash:boolean}} v null = ไม่มีก้อนนี้แล้ว */
  function mergeBucket(k, base, mine, theirs) {
    var n = nameOf(k), b = {}, m = {}, t = {};
    if (base !== null && base !== undefined) b[n] = base;
    if (mine !== null && mine !== undefined) m[n] = mine;
    if (theirs !== null && theirs !== undefined) t[n] = theirs;
    var r = RS().merge3(b, m, t), v = r.data[n];
    if (kind(k) === 'map' && (!v || !Object.keys(v).length)) v = null;
    return { v: v === undefined ? null : v, clash: r.clash.indexOf(n) >= 0 };
  }

  /** สรุปสั้น ๆ ให้คนอ่านก่อนยกข้อมูล */
  function describe(d) {
    d = asObj(d);
    var emp = Array.isArray(d.employees) ? d.employees.length : 0, os = Array.isArray(d.outsource) ? d.outsource.length : 0;
    var log = Object.keys(asObj(d.shiftLog)).length, cells = Object.keys(asObj(d.overrides)).length;
    var s = 'พนักงาน ' + emp + ' คน · OS ประจำ ' + os + ' คน · ช่องที่แก้ ' + cells + ' ช่อง · สมุดกะ ' + log + ' รายการ';
    if (d.savedAt) s += ' · บันทึกล่าสุด ' + new Date(d.savedAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    return s;
  }

  /**
   * ไฟล์สำรองของแอปทีม จากก้อนที่อ่านมา (db.kvSince(0)) — รูปเดียวกับที่สคริปต์ Drive ได้จาก team_backup
   * @param {Array<{k, v, rev, at, by}>} rows · from 'browser' (ปุ่ม ⬇) | 'drive' (team-backup.gs)
   */
  function backupFile(rows, from, made) {
    return { kind: BACKUP, v: 1, made: made || new Date().toISOString(), from: from || 'browser',
      rows: (Array.isArray(rows) ? rows : []).map(function (r) { return { k: r.k, v: clone(r.v), rev: r.rev, at: r.at, by: r.by }; })
        .sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : 0; }) };
  }

  /** ไฟล์สำรอง → ข้อมูลทั้งชุด · ก้อนที่ไม่ใช่ของตารางกะ / meta / ค่าว่าง ไม่เอา · savedAt = บันทึกล่าสุดในไฟล์ */
  function fromBackup(f) {
    if (!Array.isArray(f.rows)) return { error: 'ไฟล์สำรองนี้เสีย — ไม่มีรายการก้อนข้อมูล' };
    var b = {}, last = 0;
    f.rows.forEach(function (r) {
      var t = r && kind(r.k);
      if (!t || t === 'meta' || r.v === null || r.v === undefined) return;
      b[r.k] = r.v;
      var at = Date.parse(r.at);
      if (at > last) last = at;
    });
    var d = join(b);
    d.savedAt = last || Date.parse(f.made) || null;
    return { data: d, backup: { made: f.made || null, from: f.from || '', rows: f.rows.length } };
  }

  /**
   * ไฟล์ที่หัวหน้าเลือกยกขึ้นแอปทีม — รับแบบเดียวกับปุ่มนำเข้าไฟล์ของหน้าตารางกะ และไฟล์สำรองของแอปทีม
   * ไฟล์ส่งออกจากหน้าตารางกะ · ไฟล์สำรองจากหน้าตั้งค่า WMS · shift-program.html ที่บันทึกจากโปรแกรมเดิม
   * · ไฟล์สำรองแอปทีม (Drive ทุกคืน / ปุ่ม ⬇) = กู้คืน ได้ backup: {made, from, rows} มาด้วย
   * @returns {{data:object, backup?:object}|{error:string}}
   */
  function readFile(text) {
    var t = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim(), f, d = null, bk = null;
    if (t.charAt(0) === '<') {
      var m = t.match(/^var SAVED_DATA = (.*);$/m);
      if (!m) return { error: 'ไม่พบข้อมูลตารางกะในไฟล์ HTML นี้' };
      if (m[1] === 'null') return { error: 'ไฟล์นี้เป็นโปรแกรมเปล่าที่ยังไม่เคยกดบันทึก จึงไม่มีข้อมูลข้างใน' };
      try { d = JSON.parse(m[1]); } catch (e) { return { error: 'อ่านข้อมูลในไฟล์ไม่ได้' }; }
    } else {
      try { f = JSON.parse(t); } catch (e) { return { error: 'ไฟล์นี้ไม่ใช่ไฟล์ตารางกะ' }; }
      if (f && f.kind === BACKUP) {
        var r = fromBackup(f);
        if (r.error) return r;
        d = r.data; bk = r.backup;
        if (!Array.isArray(d.employees)) return { error: 'ไฟล์สำรองนี้ไม่มีรายชื่อพนักงาน — แอปทีมตอนสำรองยังไม่มีข้อมูล' };
      } else if (f && f.kind === 'roster' && f.data) d = f.data;
      else if (f && f.kind === 'settings-backup') {
        if (!f.data || !f.data['wms:roster']) return { error: 'ไฟล์สำรองนี้ไม่มีข้อมูลตารางกะ' };
        try { d = JSON.parse(f.data['wms:roster']); } catch (e) { return { error: 'อ่านข้อมูลตารางกะในไฟล์สำรองไม่ได้' }; }
      } else if (f && Array.isArray(f.employees)) d = f;
      else return { error: 'ไฟล์นี้ไม่ใช่ไฟล์ตารางกะ' };
    }
    if (!d || !Array.isArray(d.employees)) return { error: 'ไฟล์นี้ไม่มีรายชื่อพนักงาน' };
    return bk ? { data: d, backup: bk } : { data: d };
  }

  /**
   * @param {object} o
   *   ready: Promise<{db, role}>   db = TeamDB ที่ล็อกอินแล้ว · role ของคนนี้ (head lead staff viewer)
   *     staff (พนักงาน) ส่งได้แค่ก้อนสมุดกะ / OT / OS ที่มาจริง (TeamDB.staffKey) — ก้อนอื่นที่แก้ในเครื่องคืนเป็นของแอปทีม
   *   project()                    Supabase ไหน (เปลี่ยนโปรเจกต์ = เริ่มนับใหม่)
   *   store, key                   ที่เก็บสถานะการซิงก์ของเครื่องนี้
   *   get() put(data) → {migrated} me()   เหมือน RosterSync
   *   ask(msg) canApply() status(state, info) later(fn, ms)
   * status: pending saving saved synced pulled empty readonly offline error login
   */
  function create(o) {
    var later = o.later || function (fn, ms) { return setTimeout(fn, ms); };
    var st = load(), busy = false, again = false, edits = 0, timer = null, db = null, role = null;

    function blank() { return { project: o.project(), rev: 0, base: {}, dirty: false, synced: false, last: null }; }
    function load() {
      try {
        var s = JSON.parse(o.store.getItem(o.key) || 'null');
        if (s && typeof s === 'object' && s.base && typeof s.base === 'object') {
          return { project: s.project || '', rev: Number(s.rev) || 0, base: s.base, dirty: !!s.dirty, synced: !!s.synced, last: s.last || null };
        }
      } catch (e) {}
      return blank();
    }
    function keep() { try { o.store.setItem(o.key, JSON.stringify(st)); } catch (e) {} }
    function say(state, info) { if (o.status) o.status(state, info || {}); }
    function baseBuckets() { var b = {}; for (var k in st.base) if (st.base[k].v !== null) b[k] = st.base[k].v; return b; }
    function canWrite() { return role === 'head' || role === 'lead' || role === 'staff'; }
    /** ก้อนนี้คนนี้ส่งได้ไหม — พนักงานได้แค่ก้อนของสมุดกะ (กฎเดียวกับ kv_save) */
    function mayWrite(k) {
      if (role !== 'staff') return true;
      var T = G.TeamDB;
      return T && T.staffKey ? T.staffKey(k) : /^roster\/(shiftLog|ot|osExtra)\/[0-9]{4}-[0-9]{2}$/.test(k);
    }
    /** พนักงานแก้ก้อนที่ส่งไม่ได้ (เช่น ตารางกะ) — คืนก้อนนั้นเป็นฉบับของแอปทีม เหลือแต่ที่ส่งได้ @returns true = มีที่คืน */
    function keepAllowed() {
      if (role !== 'staff') return false;
      var mine = mineOf(), back = false, keys = {};
      Object.keys(mine).concat(Object.keys(st.base)).forEach(function (k) { if (kind(k) === 'list' || kind(k) === 'map') keys[k] = 1; });
      Object.keys(keys).forEach(function (k) {
        if (mayWrite(k)) return;
        var b = st.base[k] ? st.base[k].v : null;
        if (json(mine[k] === undefined ? null : mine[k]) === json(b)) return;
        if (b === null) delete mine[k]; else mine[k] = clone(b);
        back = true;
      });
      if (back) o.put(join(mine));
      return back;
    }
    /**
     * ก้อนของเครื่องนี้ — ส่วนที่ไม่มีในข้อมูลเครื่องเลย (ไม่ใช่ว่าง) ถือว่าไม่ได้แก้ ใช้ฉบับล่าสุดที่รู้จัก
     * หน้ารุ่นก่อนที่เปิดค้างอีกแท็บไม่รู้จักส่วนใหม่ (เช่น headDone) บันทึกทีไรส่วนนั้นหลุดจากเครื่อง
     * ถ้านับว่า "ลบ" จะส่งไปลบของทั้งทีม · ลบจริงหน้าเก็บเป็นรายการ / ช่องว่าง ไม่ใช่ไม่มีส่วนนั้น
     */
    function mineOf() {
      var raw = asObj(o.get()), mine = split(raw);
      for (var k in st.base) {
        var t = kind(k);
        if ((t === 'list' || t === 'map') && raw[nameOf(k)] === undefined && st.base[k].v !== null && mine[k] === undefined) mine[k] = st.base[k].v;
      }
      return mine;
    }
    /** มีส่วนที่หลุดจากเครื่อง (ดู mineOf) — เติมกลับจากฉบับล่าสุด หน้าในเครื่องนี้จะได้เห็นครบ */
    function lost() {
      var raw = asObj(o.get());
      for (var k in st.base) {
        var t = kind(k);
        if ((t === 'list' || t === 'map') && raw[nameOf(k)] === undefined && st.base[k].v !== null) return true;
      }
      return false;
    }
    /**
     * ของในเครื่องต่างจากฉบับล่าสุดที่รู้จักไหม — ไม่เชื่อแค่ธง dirty เพราะสองหน้า (ตารางกะ / สมุดกะ)
     * ใช้ข้อมูลในเครื่องชุดเดียวกัน อีกหน้าอาจแก้ไว้แล้วยังไม่ได้ส่ง ทับด้วยของแอปทีมเฉย ๆ จะหาย
     */
    function differs() {
      var mine = mineOf(), keys = {};
      Object.keys(mine).concat(Object.keys(st.base)).forEach(function (k) { if (kind(k) === 'list' || kind(k) === 'map') keys[k] = 1; });
      for (var k in keys) {
        var b = st.base[k];
        if (json(mine[k] === undefined ? null : mine[k]) !== json(b ? b.v : null)) return true;
      }
      return false;
    }
    function seen(r) { st.last = { at: r.at ? Date.parse(r.at) || null : null, by: r.by || '' }; }

    async function boot() {
      if (db) return;
      var r = await o.ready;
      db = r.db; role = r.role;
    }

    /** รวมก้อนที่เครื่องอื่นบันทึก (rows) เข้ากับของเครื่องนี้ที่ยังไม่ได้ส่ง */
    function mergeRows(rows) {
      var mine = mineOf();
      rows.forEach(function (r) {
        if (kind(r.k) === 'meta') { st.base[r.k] = { rev: r.rev, v: r.v }; return; }
        var b = st.base[r.k] ? st.base[r.k].v : null, m = mergeBucket(r.k, b, mine[r.k], r.v);
        if (m.clash) {
          var label = (RS().LABEL || {})[nameOf(r.k)] || nameOf(r.k);
          if (!o.ask(label + ' ถูกแก้ทั้งในเครื่องนี้และเครื่องอื่น' + (r.by ? ' โดย ' + r.by : '') + '\n\nกด OK = ใช้ของเครื่องนี้\nกด ยกเลิก = ใช้ของเครื่องอื่น')) m.v = r.v;
        }
        if (m.v === null) delete mine[r.k]; else mine[r.k] = m.v;
        st.base[r.k] = { rev: r.rev, v: r.v };
        seen(r);
      });
      keep();
      o.put(join(mine));
    }

    /** @returns {Promise<'wait'|'empty'|boolean>} true = ได้ของใหม่มา */
    async function pull() {
      var rows = (await db.kvSince(st.rev)).filter(function (r) { return kind(r.k); }).map(noEmpty);
      if (!st.synced && !rows.some(function (r) { return kind(r.k) !== 'meta' && r.v !== null; })) return 'empty';
      var top = st.rev;
      rows.forEach(function (r) { if (r.rev > top) top = r.rev; });
      var fresh = rows.filter(function (r) { return !(st.base[r.k] && st.base[r.k].rev >= r.rev); });
      if (!fresh.length) { if (top !== st.rev) { st.rev = top; keep(); } return false; }
      if (!o.canApply()) return 'wait';
      if (!st.synced || !(st.dirty || differs())) {
        // ยังไม่เคยซิงก์ = ใช้ของแอปทีมทั้งชุด (ของในเครื่องเป็นของจากชีตเดิม ยกขึ้นไปแล้ว)
        fresh.forEach(function (r) { st.base[r.k] = { rev: r.rev, v: r.v }; seen(r); });
        var first = !st.synced;
        st.rev = top; st.synced = true; st.dirty = false; keep();
        var res = o.put(join(baseBuckets())) || {};
        if (res.migrated) { st.dirty = true; keep(); }
        say('pulled', { at: st.last && st.last.at, by: st.last && st.last.by, first: first });
        return true;
      }
      mergeRows(fresh);
      st.rev = top; keep();
      say('pulled', { at: st.last && st.last.at, by: st.last && st.last.by });
      return true;
    }

    /** ส่งก้อนที่ต่างจากฉบับล่าสุดที่รู้จัก @returns {Promise<'clean'|'saved'|'again'|'wait'>} */
    async function push() {
      var mine = mineOf(), items = [], keys = {};
      Object.keys(mine).concat(Object.keys(st.base)).forEach(function (k) { if (kind(k) === 'list' || kind(k) === 'map') keys[k] = 1; });
      Object.keys(keys).sort().forEach(function (k) {
        if (!mayWrite(k)) return;      // พนักงาน: ก้อนอื่นไม่ส่ง (หน้าอาจเติมค่าตั้งต้นกลับมาหลังคืนก้อน)
        var cur = mine[k] === undefined ? null : mine[k], b = st.base[k];
        if (json(cur) !== json(b ? b.v : null)) items.push({ k: k, v: cur, base: b ? b.rev : 0 });
      });
      if (!items.length) { st.dirty = false; keep(); return 'clean'; }
      var n = edits;
      say('saving');
      for (var i = 0; i < items.length; i += CHUNK) {
        var part = items.slice(i, i + CHUNK);
        var r = await db.kvSave(role !== 'staff' ? part : part.map(function (it) { return it.v === null ? { k: it.k, v: {}, base: it.base } : it; }), o.me());
        if (r && r.conflict) {
          if (!o.canApply()) return 'wait';
          // rev 0 = ที่เก็บไม่มีก้อนนี้ (ฉบับที่เครื่องนี้จำไว้ไม่มีแล้ว) — ลืมฉบับเก่า รอบหน้าส่งเป็นก้อนใหม่
          r.conflict.forEach(function (x) { if (!(x.rev > 0)) delete st.base[x.k]; });
          mergeRows(r.conflict.filter(function (x) { return x.rev > 0; }).map(noEmpty));
          return 'again';
        }
        part.forEach(function (it) { st.base[it.k] = { rev: r.revs[it.k], v: it.v }; });
        st.last = { at: Date.now(), by: o.me() };
        keep();
      }
      st.dirty = edits !== n;      // แก้เพิ่มระหว่างส่ง = ต้องส่งอีกรอบ
      keep();
      return 'saved';
    }

    async function run() {
      if (st.project !== o.project()) { st = blank(); keep(); }
      await boot();
      for (var round = 0; round < 4; round++) {
        var p = await pull();
        if (p === 'wait') return;
        if (p === 'empty') { say('empty', { head: role === 'head' }); return; }
        if (!st.dirty && differs()) { st.dirty = true; keep(); }
        if (st.synced && lost() && o.canApply()) o.put(join(mineOf()));
        if (!st.dirty) { if (!p) say('synced', st.last || {}); return; }
        if (!canWrite()) {
          // ดูอย่างเดียว — แก้ในเครื่องแล้วไม่มีทางส่งขึ้น คืนเป็นของแอปทีมทันที
          st.dirty = false; keep();
          o.put(join(baseBuckets()));
          say('readonly');
          return;
        }
        var back = keepAllowed();
        var s = await push();
        if (back && s === 'clean') { say('readonly', { staff: true }); return; }
        if (s === 'wait') return;
        if (s === 'again') continue;
        if (!st.dirty) { say('saved', st.last || {}); return; }
      }
      if (st.dirty) say('error', { error: 'เครื่องอื่นกำลังบันทึกถี่มาก ยังส่งไม่สำเร็จ จะลองใหม่' });
    }

    async function sync() {
      if (busy) { again = true; return; }
      busy = true;
      try { await run(); }
      catch (err) {
        var m = (err && err.message) || String(err);
        if (/ล็อกอิน/.test(m)) say('login', { error: m });
        else if (/ต่อเน็ตไม่ได้|fetch|network/i.test(m)) say('offline', { error: m });
        else say('error', { error: m });
      } finally {
        busy = false;
        if (again) { again = false; kick(300); }
      }
    }

    function kick(ms) {
      if (timer) return;
      timer = later(function () { timer = null; sync(); }, ms);
    }

    /**
     * ยกข้อมูลเดิมขึ้นแอปทีม (หัวหน้า) — แทนของที่มีอยู่ทั้งหมดด้วยชุดนี้
     * info: {from: 'sheet'|'file'|'device', rev?} เก็บไว้ใน roster/meta
     */
    async function importData(data, info) {
      await boot();
      if (role !== 'head') throw fail('เฉพาะหัวหน้ายกข้อมูลได้');
      if (!data || !Array.isArray(data.employees)) throw fail('ข้อมูลนี้ไม่ใช่ตารางกะ');
      var cur = {};
      (await db.kvSince(0)).forEach(function (r) { if (kind(r.k)) cur[r.k] = r; });
      var buckets = split(data);
      // first = ยกครั้งแรกเมื่อไร (ยกซ้ำ / กู้จากไฟล์สำรอง ไม่เริ่มนับวันใช้คู่ชีตเดิมใหม่)
      var was = cur[META] && cur[META].v, at = Date.now();
      buckets[META] = { at: at, first: (was && (was.first || was.at)) || at, by: o.me(), from: (info && info.from) || 'file',
        rev: (info && info.rev) || null, savedAt: data.savedAt || null };
      var items = [];
      Object.keys(buckets).concat(Object.keys(cur)).forEach(function (k) {
        if (items.some(function (x) { return x.k === k; })) return;
        var v = buckets[k] === undefined ? null : buckets[k];
        if (v === null && (!cur[k] || cur[k].v === null)) return;
        items.push({ k: k, v: v, base: cur[k] ? cur[k].rev : 0 });
      });
      var revs = {};
      for (var i = 0; i < items.length; i += CHUNK) {
        var r = await db.kvSave(items.slice(i, i + CHUNK), o.me());
        if (r && r.conflict) throw fail('มีเครื่องอื่นบันทึกระหว่างยกข้อมูล — กดยกใหม่อีกครั้ง');
        for (var k in r.revs) revs[k] = r.revs[k];
      }
      st = blank();
      items.forEach(function (it) { st.base[it.k] = { rev: revs[it.k], v: it.v }; });
      st.synced = true; st.last = { at: Date.now(), by: o.me() };
      keep();
      o.put(join(buckets));
      say('saved', st.last);
      return { buckets: items.length };
    }

    return {
      on: function () { return true; },
      start: function () { kick(0); },
      changed: function () { edits++; st.dirty = true; keep(); say('pending'); kick(1500); },
      poll: function () { kick(0); },
      retry: function () { kick(0); },
      sync: sync,
      importData: importData,
      /** ของในแอปทีมตอนนี้ (meta) — หน้าแอปใช้บอกว่ายกข้อมูลแล้วหรือยัง */
      meta: function () { return st.base[META] ? st.base[META].v : null; },
      state: function () { return { rev: st.rev, dirty: st.dirty, synced: st.synced, role: role }; },
    };
  }

  function hasRoster(text) { try { var d = JSON.parse(text); return !!(d && Array.isArray(d.employees)); } catch (e) { return false; } }

  /**
   * เตรียมที่เก็บในเครื่องก่อนหน้าแอปทีมอ่านข้อมูล — เรียกก่อน getItem(LOCAL) ทุกหน้า
   *
   * จำว่าซิงก์แล้ว (STATE) แต่ไม่มีข้อมูลในเครื่อง (LOCAL) = ถ้าปล่อยไว้ ตัวซิงก์จะเห็นว่า "ในเครื่องลบไปหมด"
   * หรือหน้าเติมตัวอย่างให้ แล้วส่งของนั้นขึ้นไปทับข้อมูลทั้งทีม จึง:
   *   ที่เก็บเดิม (OLD) มีตารางกะ → ย้ายมา (เครื่องที่ใช้แอปทีมก่อนแยกคีย์ งานที่ยังไม่ได้ส่งไม่หาย)
   *   ไม่มี → ลืมสถานะซิงก์ เครื่องนี้ดึงของแอปทีมลงมาทั้งชุดเหมือนเครื่องใหม่ ไม่ส่งอะไรขึ้นไป
   * @returns {'moved'|'reset'|false}
   */
  function adopt(store) {
    try {
      if (store.getItem(LOCAL) != null || store.getItem(STATE) == null) return false;
      var old = store.getItem(OLD);
      if (old != null && hasRoster(old)) { store.setItem(LOCAL, old); return 'moved'; }
      store.removeItem(STATE);
      return 'reset';
    } catch (e) { return false; }
  }

  G.TeamSync = { create: create, split: split, join: join, kind: kind, partOf: partOf, mergeBucket: mergeBucket,
    describe: describe, readFile: readFile, backupFile: backupFile, adopt: adopt,
    PREFIX: PREFIX, META: META, LISTS: LISTS, MAPS: MAPS, LOCAL: LOCAL, STATE: STATE, OLD: OLD, BACKUP: BACKUP };
})(typeof window !== 'undefined' ? window : globalThis);
