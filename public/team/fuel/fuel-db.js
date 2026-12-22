/**
 * @file fuel-db.js — ที่เก็บข้อมูลของหน้าเติมน้ำมัน
 *
 * ของจริง = ฟังก์ชัน fuel_* ใน supabase/team.sql เรียกผ่าน TeamDB.rpc
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกันทุกข้อ เก็บในเครื่องนี้ (wms:team:demo:fuel)
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกันทุกขั้น (src/data/team-fuel-db.test.js)
 *
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความภาษาไทยพร้อมแสดง
 *   load(from, to) → {now, me:{role, name, emp, boss, fuel}, cfg, people, boss, holidays, recs}
 *   arrive(lat, lng, acc, sub, why) → {rec} | {need:'sub'} | {need:'why', after}      น้องในรายชื่อ กดถึงปั๊ม
 *   back(lat, lng, acc, why)        → {rec} | {need:'why', after}                      กดกลับถึงคลัง
 *   save({day, emp, arr, ret, sub, add}, why) → {rec}       คนตรวจ แก้ / เพิ่มแทน
 *   count(day, emp, counted, why) → {rec}                    คนตรวจ นับ / ไม่นับวัน
 *   review([{day, emp}]) → {n}                               คนตรวจ ตรวจแล้ว
 *   spot(day, emp, 'ok'|'diff'|'') → {rec}                   คนตรวจ เทียบสลิป
 *   cfgSave({…}) → cfg · peopleSave([{emp, kind, fname, code, pos, active}]) → people · bossSave([user_id]) → [user_id]   หัวหน้า
 *   importRows([{day, emp, sub, arr, ret, flags, arr_why, ret_why, review, counted, nc_why}]) → {added, skipped}          หัวหน้า
 *   logList(from, to) → [{id, at, by, day, emp, act, field, old, new, why}]   คนตรวจ
 *   shareHr(token, from, to) → {now, cfg, people, holidays, recs}              หน้า HR (รหัส HR เดิม ไม่ต้องล็อกอิน)
 *   exportRows() → [{k, v, rev, at, by}] · restore(rows) → {people, recs, log}  หัวหน้า
 *   onChange(fn) → หยุดฟัง
 * โหมดซ้อมรับ opts.now() = นาฬิกา (เทสต์ตั้งเวลาเองได้ แบบ fuel.now ใน SQL)
 *
 * โหลดเป็น classic script เปิดเป็น window.FuelDB
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:fuel';
  var TABLES = ['fuel_rec'];
  var CFG_KEYS = ['station', 'st_lat', 'st_lng', 'wh_lat', 'wh_lng', 'radius', 'open_at', 'late_at', 'back_at',
    'end_day', 'due_day', 'due_at', 'due_shift', 'rate', 'company', 'head_ob', 'head_tp', 'rm_arr', 'rm_ret', 'rm_none', 'rm_hr'];
  var RM_KEYS = ['rm_arr', 'rm_ret', 'rm_none', 'rm_hr'];   // เวลาเตือนบนมือถือ · '' = ไม่เตือน
  var RM_DEF = { rm_arr: '07:30', rm_ret: '09:30', rm_none: '08:00', rm_hr: '09:00' };
  var NUM_KEYS = ['st_lat', 'st_lng', 'wh_lat', 'wh_lng', 'radius', 'end_day', 'due_day', 'rate'];
  var FLAGS = ['late_arr', 'late_ret', 'out_st', 'out_wh', 'nogps_st', 'nogps_wh', 'holiday', 'edited', 'boss'];
  var HR_FLAGS = ['late_arr', 'late_ret', 'holiday', 'edited', 'boss'];
  var HM = /^([01]\d|2[0-3]):[0-5]\d$/;
  var HM_OR_NONE = /^(([01]\d|2[0-3]):[0-5]\d)?$/;
  var ROLE_NAME = { head: 'หัวหน้า', lead: 'หัวหน้ากะ', staff: 'พนักงาน' };
  var BAD_CFG = 'ค่าตั้งค่าไม่ถูกต้อง — ดูช่วงที่ใส่ได้ใต้แต่ละช่อง';

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function cut(s, n) { return Array.from(s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')).slice(0, n).join(''); }
  function txt(v, n) { return typeof v === 'string' ? cut(v, n) : ''; }                     // store_txt
  function str(v, n) { return cut(v == null ? '' : String(v), n); }                        // store_str
  function jtext(v) { return v == null ? null : typeof v === 'string' ? v : JSON.stringify(v); }   // x #>> '{}'
  function truthy(v) { return v != null && v !== false && v !== 0 && v !== ''; }           // team_truthy
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  /** store_date: 'YYYY-MM-DD' (ปี 20xx) · ว่าง = null · ผิดรูป = แจ้ง */
  function date(s) {
    if (s == null || s === '') return null;
    var ok = /^20\d\d-\d\d-\d\d$/.test(s), d = ok ? new Date(s + 'T00:00:00Z') : null;
    if (!ok || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw fail('วันที่ไม่ถูกต้อง: ' + s);
    return s;
  }
  function dayN(s) { return Date.parse(s + 'T00:00:00Z') / 86400000; }
  /** fuel_hm: 'H:MM' 'HH.MM' 'HHMM' → 'HH:MM' · ว่าง = null */
  function hm(p, what) {
    var t = String(p == null ? '' : p).replace(/\./g, ':').replace(/ /g, '');
    if (t === '') return null;
    if (/^\d{3,4}$/.test(t)) { t = t.length === 3 ? '0' + t : t; t = t.slice(0, 2) + ':' + t.slice(2); }
    var m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!m || +m[1] > 23 || +m[2] > 59) throw fail('เวลา' + what + 'ไม่ถูกต้อง — ใส่แบบ 06:45');
    return (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2];
  }
  /** round(double) ของ Postgres — ครึ่งปัดหาเลขคู่ */
  function rint(x) { var r = Math.round(x); return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : r; }
  /** round(numeric, n) — ครึ่งปัดออกจากศูนย์ · dbl = ค่ามาจาก double (::numeric ของ Postgres ใช้ 15 หลัก) */
  function rnum(x, n, dbl) {
    var a = Math.abs(x), s = String(dbl ? Number(a.toPrecision(15)) : a);
    var v = /e/i.test(s) ? Math.round(a * Math.pow(10, n)) / Math.pow(10, n) : Number(Math.round(Number(s + 'e' + n)) + 'e-' + n);
    return x < 0 && v ? -v : v;
  }
  var RAD = 0.0174532925199432957692;   // radians() ของ Postgres
  function dist(aLat, aLng, bLat, bLng) {
    var s1 = Math.sin((bLat - aLat) * RAD / 2), s2 = Math.sin((bLng - aLng) * RAD / 2);
    return rint(2 * 6371000 * Math.asin(Math.sqrt(Math.pow(s1, 2) + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.pow(s2, 2))));
  }
  function gpsOk(lat, lng) { return lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180; }
  function reviewOf(fl) { return fl.some(function (f) { return f !== 'edited' && f !== 'boss'; }) ? 'wait' : 'none'; }
  function bkkOf(ms) { var s = new Date(ms + 7 * 3600e3).toISOString(); return { day: s.slice(0, 10), hm: s.slice(11, 16), full: s.slice(0, 10) + ' ' + s.slice(11, 19) }; }
  function bkkDay(at) { return bkkOf(Date.parse(at)).day; }
  function byDayEmp(a, b) { return cmp(a.day, b.day) || cmp(a.emp, b.emp); }
  function bySort(a, b) { return a.sort - b.sort || cmp(a.emp, b.emp); }
  function recOut(r) { var o = clone(r); delete o.uid; return o; }
  function cfgOut(c) { var o = clone(c); delete o.id; return o; }
  /** ค่าตั้งค่าเป็นข้อความในประวัติ (o ->> k) — ค่าเบิกเก็บทศนิยม 2 ตำแหน่ง */
  function cfgText(k, v) { return v == null ? '' : k === 'rate' ? Number(v).toFixed(2) : typeof v === 'string' ? v : String(v); }
  function blankCfg(at) {
    return { station: '', st_lat: null, st_lng: null, wh_lat: null, wh_lng: null, radius: 300, open_at: '06:00', late_at: '08:00', back_at: '10:00',
      end_day: 20, due_day: 22, due_at: '12:00', due_shift: 'next', rate: null, company: '', head_ob: '', head_tp: '',
      rm_arr: RM_DEF.rm_arr, rm_ret: RM_DEF.rm_ret, rm_none: RM_DEF.rm_none, rm_hr: RM_DEF.rm_hr, at: at, by: '' };
  }

  /* ── แปลงค่าตั้งค่าแบบ jsonb_populate_record (ผิด = BAD_CFG) ── */
  function asText(v) { return v == null ? null : typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v); }
  function asNum(v) {
    if (v == null) return null;
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) return Number(v);
    throw fail(BAD_CFG);
  }
  function asInt(v) {
    if (v == null) return null;
    var n = typeof v === 'string' && /^\s*[+-]?\d+\s*$/.test(v) ? Number(v) : typeof v === 'number' ? v : NaN;
    if (!Number.isInteger(n) || Math.abs(n) > 2147483647) throw fail(BAD_CFG);
    return n;
  }
  function need(ok) { if (!ok) throw fail(BAD_CFG); }
  function populate(n) {
    var x = {};
    x.station = asText(n.station); need(x.station !== null && Array.from(x.station).length <= 80);
    ['st_lat', 'wh_lat'].forEach(function (k) { x[k] = asNum(n[k]); need(x[k] === null || (x[k] >= -90 && x[k] <= 90)); });
    ['st_lng', 'wh_lng'].forEach(function (k) { x[k] = asNum(n[k]); need(x[k] === null || (x[k] >= -180 && x[k] <= 180)); });
    x.radius = asInt(n.radius); need(x.radius !== null && x.radius >= 10 && x.radius <= 5000);
    ['open_at', 'late_at', 'back_at', 'due_at'].forEach(function (k) { x[k] = asText(n[k]); need(x[k] !== null && HM.test(x[k])); });
    ['end_day', 'due_day'].forEach(function (k) { x[k] = asInt(n[k]); need(x[k] !== null && x[k] >= 1 && x[k] <= 28); });
    x.due_shift = asText(n.due_shift); need(x.due_shift === 'next' || x.due_shift === 'prev');
    var r = asNum(n.rate);
    if (r !== null) { r = rnum(r, 2); need(Math.abs(r) < 1e8 && r >= 0 && r <= 100000); }
    x.rate = r;
    x.company = asText(n.company); need(x.company !== null && Array.from(x.company).length <= 120);
    ['head_ob', 'head_tp'].forEach(function (k) { x[k] = asText(n[k]); need(x[k] !== null && Array.from(x[k]).length <= 80); });
    RM_KEYS.forEach(function (k) { x[k] = asText(n[k]); need(x[k] !== null && HM_OR_NONE.test(x[k])); });
    return pickAll(x, CFG_KEYS);
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ fuel_* ใน supabase/team.sql ══ */
  function mem(team, store, opts) {
    opts = opts || {};
    var key = opts.key || KEY, clock = opts.now || function () { return new Date(); };
    var S = load(), subs = [];
    function stamp() { return new Date().toISOString(); }
    function blank() { return { cfg: blankCfg(stamp()), people: [], boss: [], rec: [], log: [] }; }
    function load() {
      try {
        var s = JSON.parse((store && store.getItem(key)) || 'null');
        // ข้อมูลซ้อมรุ่นก่อนไม่มีเวลาเตือน = ค่าเริ่ม (แบบ add column ... default ของ SQL)
        if (s && Array.isArray(s.rec) && isObj(s.cfg)) { RM_KEYS.forEach(function (k) { if (!has(s.cfg, k)) s.cfg[k] = RM_DEF[k]; }); return s; }
      } catch (e) {}
      return blank();
    }
    function keep() { try { if (store) store.setItem(key, JSON.stringify(S)); } catch (e) {} }
    function commit(D) { S = D; keep(); subs.slice().forEach(function (fn) { try { fn('fuel'); } catch (e) {} }); }
    function nowB() { return bkkOf(+clock()); }
    async function member() { try { var m = (await team.me()).member; return m && m.active ? m : null; } catch (e) { return null; } }
    async function kvList(name) {
      try { var r = (await team.kvGet(['roster/' + name]))[0]; return r && Array.isArray(r.v) ? r.v : []; } catch (e) { return []; }
    }
    async function holidays() { return (await kvList('holidays')).filter(isObj); }
    async function isHol(d) { return (await holidays()).some(function (h) { return jtext(h.date) === d; }); }
    function pick(list, keys) { return list.map(function (x) { var o = {}; keys.forEach(function (k) { if (has(x, k)) o[k] = clone(x[k]); }); return o; }); }
    function bossOk(m) { return !!m && (m.role === 'head' || ((m.role === 'lead' || m.role === 'viewer') && S.boss.indexOf(m.user_id) >= 0)); }
    /** fuel_who */
    async function who(needs) {
      var m = await member();
      if (!m) throw fail('ไม่มีสิทธิ์บันทึก');
      if (needs === 'head' && m.role !== 'head') throw fail('เฉพาะหัวหน้า');
      if (needs === 'boss' && !bossOk(m)) throw fail('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
      return m.name || ROLE_NAME[m.role] || 'สมาชิก';
    }
    function person(D, e) { return D.people.filter(function (p) { return p.emp === e; })[0] || null; }
    function find(D, d, e) { return D.rec.filter(function (r) { return r.day === d && r.emp === e; })[0] || null; }
    function note(D, d, e, act, field, old, nw, why, by) {
      var id = D.log.reduce(function (m, l) { return Math.max(m, l.id); }, 0) + 1;
      D.log.push({ id: id, at: stamp(), by: by, day: d, emp: e, act: act, field: field || '', old: old == null ? '' : old, new: nw == null ? '' : nw, why: why || '' });
    }
    /** fuel_sub */
    function sub(D, p, s0) {
      var v = str(s0, 80) || null;
      if (v === null) { if (p.kind === 'spare') throw fail('คนสำรองต้องระบุว่าไปแทนใคร'); return null; }
      if (p.kind !== 'spare') throw fail('ระบุ "ไปแทน" ได้เฉพาะคนสำรอง');
      if (v === p.emp || !D.people.some(function (x) { return x.emp === v && x.kind === 'main'; })) throw fail('เลือกน้องประจำที่ไปแทน');
      return v;
    }
    async function mine() {
      var m = await member(), me = m ? m.emp : null, p = me ? S.people.filter(function (x) { return x.emp === me && x.active; })[0] : null;
      if (!me || !p) throw fail('บัญชีนี้ไม่ได้อยู่ในรายชื่อคนเติมน้ำมัน — แจ้งหัวหน้า');
      return p;
    }

    var api = {
      mode: 'demo',
      load: async function (f0, t0) {
        var f = date(f0 == null ? null : String(f0)), t = date(t0 == null ? null : String(t0)), m = await member();
        if (!m) throw fail('ไม่มีสิทธิ์ดูข้อมูล');
        if (f === null || t === null || t < f) throw fail('ช่วงวันที่ไม่ถูกต้อง');
        if (dayN(t) - dayN(f) > 400) throw fail('เลือกช่วงไม่เกิน 400 วัน');
        var staff = m.role === 'staff', emp = m.emp == null ? null : m.emp, my = S.people.filter(function (p) { return p.emp === emp; })[0];
        var boss = [];
        if (!staff && S.boss.length) {
          var ms = []; try { ms = await team.members(); } catch (e) {}
          boss = ms.filter(function (x) { return x.active && S.boss.indexOf(x.user_id) >= 0; })
            .sort(function (a, b) { return cmp(a.name, b.name) || cmp(a.user_id, b.user_id); })
            .map(function (x) { return { user_id: x.user_id, name: x.name, role: x.role }; });
        }
        return {
          now: nowB().full,
          me: { role: m.role, name: m.name, emp: emp, boss: bossOk(m), fuel: my ? clone(my) : null },
          cfg: cfgOut(S.cfg),
          people: S.people.slice().sort(bySort).map(function (p) { return staff ? { emp: p.emp, kind: p.kind, active: p.active, sort: p.sort } : clone(p); }),
          boss: boss,
          holidays: pick(await holidays(), ['date', 'name']),
          recs: S.rec.filter(function (r) { return r.day >= f && r.day <= t && (!staff || r.emp === emp || r.sub === emp); }).sort(byDayEmp).map(recOut),
        };
      },
      arrive: async function (lat, lng, acc, s0, why) {
        lat = num(lat); lng = num(lng); acc = num(acc);
        var p = await mine(), by = await who('any'), c = S.cfg, t = nowB(), d = t.day, h = t.hm, fl = [], vsub = null, vwhy = str(why, 200), ds = null;
        if (h < c.open_at) throw fail('ยังไม่ถึงเวลา เปิดให้กดเวลา ' + c.open_at + ' น.');
        var old = find(S, d, p.emp);
        if (old) throw fail('วันนี้บันทึกถึงปั๊มไปแล้ว เวลา ' + old.arr_at + ' น.');
        if (p.kind === 'spare') {
          vsub = str(s0, 80) || null;
          if (vsub === null || vsub === p.emp || !S.people.some(function (x) { return x.emp === vsub && x.kind === 'main' && x.active; })) return { need: 'sub' };
        }
        if (h > c.late_at) {
          if (vwhy === '') return { need: 'why', after: c.late_at };
          fl.push('late_arr');
        } else vwhy = '';
        var ok = gpsOk(lat, lng);
        if (!ok) fl.push('nogps_st');
        else if (c.st_lat !== null && c.st_lng !== null) { ds = dist(c.st_lat, c.st_lng, lat, lng); if (ds > c.radius) fl.push('out_st'); }
        if (await isHol(d)) fl.push('holiday');
        var D = clone(S), r = {
          day: d, emp: p.emp, sub: vsub, arr_at: h, ret_at: null,
          arr_lat: ok ? rnum(lat, 6, true) : null, arr_lng: ok ? rnum(lng, 6, true) : null, arr_acc: ok && acc !== null && acc >= 0 && acc <= 100000 ? rint(acc) : null, arr_dist: ds,
          ret_lat: null, ret_lng: null, ret_acc: null, ret_dist: null, flags: fl, arr_why: vwhy, ret_why: '', review: reviewOf(fl),
          counted: true, nc_why: '', spot: null, src: 'app', by: by, at: stamp(), ed_by: '', ed_at: null,
        };
        D.rec.push(r);
        commit(D);
        return { rec: recOut(r) };
      },
      back: async function (lat, lng, acc, why) {
        lat = num(lat); lng = num(lng); acc = num(acc);
        var p = await mine();
        await who('any');
        var c = S.cfg, t = nowB(), d = t.day, h = t.hm, vwhy = str(why, 200), ds = null, fresh = false;
        var D = clone(S), r = find(D, d, p.emp);
        if (!r) throw fail('วันนี้ยังไม่ได้กด "ถึงปั๊มแล้ว" — กดถึงปั๊มก่อน');
        if (r.ret_at !== null) throw fail('วันนี้บันทึกกลับถึงคลังไปแล้ว เวลา ' + r.ret_at + ' น.');
        var fl = r.flags.slice();
        if (h > c.back_at) {
          if (vwhy === '') return { need: 'why', after: c.back_at };
          fl.push('late_ret'); fresh = true;
        } else vwhy = '';
        var ok = gpsOk(lat, lng);
        if (!ok) { fl.push('nogps_wh'); fresh = true; }
        else if (c.wh_lat !== null && c.wh_lng !== null) { ds = dist(c.wh_lat, c.wh_lng, lat, lng); if (ds > c.radius) { fl.push('out_wh'); fresh = true; } }
        r.ret_at = h > r.arr_at ? h : r.arr_at;
        r.ret_lat = ok ? rnum(lat, 6, true) : null; r.ret_lng = ok ? rnum(lng, 6, true) : null;
        r.ret_acc = ok && acc !== null && acc >= 0 && acc <= 100000 ? rint(acc) : null; r.ret_dist = ds;
        r.review = r.review === 'done' && !fresh ? 'done' : reviewOf(fl);
        r.flags = fl; r.ret_why = vwhy;
        commit(D);
        return { rec: recOut(r) };
      },
      save: async function (p, why) {
        var by = await who('boss'), vwhy = str(why, 200);
        if (vwhy === '') throw fail('ต้องใส่เหตุผล');
        p = clone(p == null ? {} : p);
        if (!isObj(p)) throw fail('ข้อมูลไม่ถูกต้อง');
        var d = date(txt(p.day, 10));
        if (d === null) throw fail('เลือกวันที่');
        var e = txt(p.emp, 80), D = clone(S), pp = person(D, e);
        if (!pp) throw fail('เลือกคนที่ไปเติมน้ำมัน');
        var a = hm(txt(p.arr, 10), 'ถึงปั๊ม'), b = hm(txt(p.ret, 10), 'กลับถึงคลัง');
        if (a === null) throw fail('ต้องใส่เวลาถึงปั๊ม');
        if (b !== null && b <= a) throw fail('เวลากลับถึงคลังต้องหลังเวลาถึงปั๊ม');
        var s = sub(D, pp, txt(p.sub, 80)), r = find(D, d, e);
        if (truthy(p.add)) {
          if (r) throw fail('วันนั้นคนนี้มีรายการอยู่แล้ว ให้กดแก้ไขรายการเดิมแทน');
          if (d > nowB().day) throw fail('บันทึกล่วงหน้าไม่ได้');
          var fl = ['boss'].concat(await isHol(d) ? ['holiday'] : []), at = stamp();
          r = { day: d, emp: e, sub: s, arr_at: a, ret_at: b, arr_lat: null, arr_lng: null, arr_acc: null, arr_dist: null,
            ret_lat: null, ret_lng: null, ret_acc: null, ret_dist: null, flags: fl, arr_why: '', ret_why: '', review: 'done',
            counted: true, nc_why: '', spot: null, src: 'boss', by: by, at: at, ed_by: by, ed_at: at };
          D.rec.push(r);
          note(D, d, e, 'add', '', '', a + (b === null ? '' : '–' + b), vwhy, by);
        } else {
          if (!r) throw fail('ไม่พบรายการนี้ ให้กดโหลดใหม่');
          var n = 0;
          if (a !== r.arr_at) { note(D, d, e, 'edit', 'arr', r.arr_at, a, vwhy, by); n++; }
          if (b !== r.ret_at) { note(D, d, e, 'edit', 'ret', r.ret_at, b, vwhy, by); n++; }
          if (s !== r.sub) { note(D, d, e, 'edit', 'sub', r.sub, s, vwhy, by); n++; }
          if (!n) throw fail('ไม่มีอะไรเปลี่ยน');
          if (r.flags.indexOf('edited') < 0 && r.flags.indexOf('boss') < 0) r.flags.push('edited');
          r.arr_at = a; r.ret_at = b; r.sub = s; r.review = 'done'; r.ed_by = by; r.ed_at = stamp();
        }
        commit(D);
        return { rec: recOut(r) };
      },
      count: async function (day, emp, counted, why) {
        var by = await who('boss'), vwhy = str(why, 200), v = counted == null ? true : !!counted;
        if (vwhy === '') throw fail('ต้องใส่เหตุผล');
        var d = date(day == null ? null : String(day)), D = clone(S), r = find(D, d, str(emp, 80));
        if (!r) throw fail('ไม่พบรายการนี้ ให้กดโหลดใหม่');
        if (r.counted === v) throw fail(v ? 'รายการนี้นับวันอยู่แล้ว' : 'รายการนี้ไม่นับอยู่แล้ว');
        r.counted = v; r.nc_why = v ? '' : vwhy; r.review = 'done'; r.ed_by = by; r.ed_at = stamp();
        note(D, r.day, r.emp, v ? 'count' : 'nocount', 'counted', v ? 'ไม่นับ' : 'นับ', v ? 'นับ' : 'ไม่นับ', vwhy, by);
        commit(D);
        return { rec: recOut(r) };
      },
      review: async function (keys) {
        var by = await who('boss');
        keys = clone(keys);
        if (!Array.isArray(keys) || !keys.length) throw fail('ไม่ได้เลือกรายการ');
        if (keys.length > 500) throw fail('เลือกทีละไม่เกิน 500 รายการ');
        var D = clone(S), n = 0;
        keys.forEach(function (k) {
          if (!isObj(k)) throw fail('ข้อมูลไม่ถูกต้อง');
          var r = find(D, date(txt(k.day, 10)), txt(k.emp, 80));
          if (r && r.review === 'wait') { r.review = 'done'; n++; note(D, r.day, r.emp, 'review', 'review', 'รอตรวจ', 'ตรวจแล้ว', '', by); }
        });
        commit(D);
        return { n: n };
      },
      spot: async function (day, emp, res) {
        var by = await who('boss'), v = str(res, 10) || null;
        if (v !== null && v !== 'ok' && v !== 'diff') throw fail('ผลเทียบสลิปไม่ถูกต้อง');
        var D = clone(S), r = find(D, date(day == null ? null : String(day)), str(emp, 80));
        if (!r) throw fail('ไม่พบรายการนี้ ให้กดโหลดใหม่');
        if (r.spot === v) return { rec: recOut(r) };
        var o = r.spot, T = { ok: 'ตรงสลิป', diff: 'ไม่ตรงสลิป' };
        r.spot = v;
        note(D, r.day, r.emp, 'spot', 'spot', o ? T[o] : '', v ? T[v] : '', '', by);
        commit(D);
        return { rec: recOut(r) };
      },
      cfgSave: async function (p) {
        var by = await who('head');
        p = clone(p);
        if (!isObj(p)) throw fail('ข้อมูลไม่ถูกต้อง');
        var o = cfgOut(S.cfg), n = clone(o);
        CFG_KEYS.forEach(function (k) { if (has(p, k)) n[k] = typeof p[k] === 'string' && NUM_KEYS.indexOf(k) < 0 ? p[k].replace(/^ +| +$/g, '') : p[k]; });
        ['open_at', 'late_at', 'back_at', 'due_at'].forEach(function (k) { if (!HM.test(asText(n[k]) || '')) throw fail('เวลาต้องเป็นแบบ 06:00'); });
        RM_KEYS.forEach(function (k) { if (!HM_OR_NONE.test(asText(n[k]) || '')) throw fail('เวลาเตือนต้องเป็นแบบ 07:30 (ว่าง = ไม่เตือน)'); });
        if ((n.st_lat === null) !== (n.st_lng === null) || (n.wh_lat === null) !== (n.wh_lng === null)) throw fail('พิกัดต้องมีทั้งละติจูดและลองจิจูด');
        var x = populate(n);
        if (x.late_at < x.open_at) throw fail('เวลาเกินกำหนดต้องไม่ก่อนเวลาเริ่มกด');
        x.at = stamp(); x.by = by;
        var D = clone(S);
        D.cfg = x;
        CFG_KEYS.forEach(function (k) { if (o[k] !== x[k]) note(D, null, null, 'cfg', k, cfgText(k, o[k]), cfgText(k, x[k]), '', by); });
        commit(D);
        return cfgOut(x);
      },
      peopleSave: async function (list) {
        var by = await who('head');
        list = clone(list);
        if (!Array.isArray(list)) throw fail('ข้อมูลไม่ถูกต้อง');
        if (list.length > 40) throw fail('รายชื่อไม่เกิน 40 คน');
        var emps = (await kvList('employees')).filter(isObj), seen = [];
        list.forEach(function (x) {
          if (!isObj(x)) throw fail('ข้อมูลไม่ถูกต้อง');
          var e = txt(x.emp, 80);
          if (e === '') throw fail('เลือกชื่อจากตารางกะ');
          if (!emps.some(function (p) { return jtext(p.name) === e; })) throw fail('ไม่พบชื่อ ' + e + ' ในตารางกะ');
          if (seen.indexOf(e) >= 0) throw fail(e + ' ซ้ำในรายชื่อ');
          seen.push(e);
          var k = txt(x.kind, 10);
          if (k !== 'main' && k !== 'spare') throw fail('เลือกว่า ' + e + ' เป็นคนประจำหรือคนสำรอง');
        });
        var gone = S.people.slice().sort(bySort).filter(function (f) {
          return seen.indexOf(f.emp) < 0 && S.rec.some(function (r) { return r.emp === f.emp || r.sub === f.emp; });
        })[0];
        if (gone) throw fail('มีรายการเติมน้ำมันของ ' + gone.emp + ' แล้ว — ปิดใช้งานแทนการลบ');
        var D = clone(S), at = stamp();
        D.people = list.map(function (x, i) {
          return { emp: txt(x.emp, 80), kind: txt(x.kind, 10), fname: txt(x.fname, 80), code: txt(x.code, 20), pos: txt(x.pos, 60),
            active: has(x, 'active') ? truthy(x.active) : true, sort: i + 1, at: at, by: by };
        });
        var nm = D.people.filter(function (p) { return p.kind === 'main' && p.active; }).length, ns = D.people.filter(function (p) { return p.kind === 'spare' && p.active; }).length;
        note(D, null, null, 'people', '', '', 'ประจำ ' + nm + ' · สำรอง ' + ns, '', by);
        commit(D);
        return clone(D.people);
      },
      bossSave: async function (users) {
        var by = await who('head');
        users = clone(users);
        if (!Array.isArray(users)) throw fail('ข้อมูลไม่ถูกต้อง');
        if (users.length > 10) throw fail('คนตรวจไม่เกิน 10 คน');
        var ms = await team.members(), ids = [], names = '';
        users.forEach(function (u) {
          var id = jtext(u), m = ms.filter(function (x) { return x.user_id === id && x.active; })[0];
          if (!m) throw fail('ไม่พบสมาชิกคนนี้');
          if (m.role !== 'lead' && m.role !== 'viewer') throw fail(m.role === 'head' ? m.name + ' เป็นหัวหน้า ตรวจได้อยู่แล้ว' : 'พนักงานเป็นคนตรวจไม่ได้');
          if (ids.indexOf(m.user_id) < 0) { ids.push(m.user_id); names += (names ? ', ' : '') + m.name; }
        });
        var D = clone(S);
        D.boss = ids.slice();
        note(D, null, null, 'boss', '', '', names, '', by);
        commit(D);
        return ids;
      },
      importRows: async function (rows) {
        var by = await who('head');
        rows = clone(rows);
        if (!Array.isArray(rows) || !rows.length) throw fail('ไม่มีรายการ');
        if (rows.length > 3000) throw fail('ยกทีละไม่เกิน 3000 แถว');
        var today = nowB().day, D = clone(S);
        rows.forEach(function (x, i0) {
          var i = i0 + 1;
          if (!isObj(x)) throw fail('แถว ' + i + ' ข้อมูลไม่ถูกต้อง');
          var d = date(txt(x.day, 10));
          if (d === null || d > today) throw fail('แถว ' + i + ' วันที่ไม่ถูกต้อง');
          var e = txt(x.emp, 80), pp = person(D, e);
          if (!pp) throw fail('แถว ' + i + ' ไม่พบ ' + e + ' ในรายชื่อคนเติมน้ำมัน');
          var a = hm(txt(x.arr, 10), 'ถึงปั๊มในแถว ' + i + ' '), b = hm(txt(x.ret, 10), 'กลับถึงคลังในแถว ' + i + ' ');
          if (a === null) throw fail('แถว ' + i + ' ไม่มีเวลาถึงปั๊ม');
          if (b !== null && b < a) throw fail('แถว ' + i + ' เวลากลับคลังก่อนเวลาถึงปั๊ม');
          sub(D, pp, txt(x.sub, 80));
        });
        var added = 0, skipped = 0;
        rows.forEach(function (x) {
          var d = date(txt(x.day, 10)), e = txt(x.emp, 80);
          if (find(D, d, e)) { skipped++; return; }
          var pp = person(D, e), fl = [];
          (Array.isArray(x.flags) ? x.flags : []).forEach(function (f) { if (typeof f === 'string' && FLAGS.indexOf(f) >= 0 && fl.indexOf(f) < 0) fl.push(f); });
          var rv = txt(x.review, 10);
          D.rec.push({ day: d, emp: e, sub: sub(D, pp, txt(x.sub, 80)), arr_at: hm(txt(x.arr, 10), 'ถึงปั๊ม'), ret_at: hm(txt(x.ret, 10), 'กลับถึงคลัง'),
            arr_lat: null, arr_lng: null, arr_acc: null, arr_dist: null, ret_lat: null, ret_lng: null, ret_acc: null, ret_dist: null,
            flags: fl, arr_why: txt(x.arr_why, 200), ret_why: txt(x.ret_why, 200), review: rv === 'wait' || rv === 'done' || rv === 'none' ? rv : 'done',
            counted: has(x, 'counted') ? truthy(x.counted) : true, nc_why: txt(x.nc_why, 200), spot: null, src: 'import', by: by, at: stamp(), ed_by: '', ed_at: null });
          added++;
        });
        note(D, null, null, 'import', '', '', 'ยก ' + added + ' · ข้าม ' + skipped, '', by);
        commit(D);
        return { added: added, skipped: skipped };
      },
      logList: async function (f0, t0) {
        var f = date(f0 == null ? null : String(f0)), t = date(t0 == null ? null : String(t0));
        if (!bossOk(await member())) throw fail('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
        if (f === null || t === null || t < f) throw fail('ช่วงวันที่ไม่ถูกต้อง');
        return S.log.filter(function (l) { var d = bkkDay(l.at); return d >= f && d <= t; })
          .sort(function (a, b) { return b.id - a.id; }).slice(0, 1000).map(clone);
      },
      shareHr: async function (token, f0, t0) {
        var f = date(f0 == null ? null : String(f0)), t = date(t0 == null ? null : String(t0)), c = S.cfg;
        await team.shareCheck('hr', token);
        if (f === null || t === null || t < f || dayN(t) - dayN(f) > 400) throw fail('ช่วงวันที่ไม่ถูกต้อง');
        return {
          now: nowB().full,
          cfg: { station: c.station, company: c.company, head_ob: c.head_ob, head_tp: c.head_tp, rate: c.rate, end_day: c.end_day, due_day: c.due_day,
            due_at: c.due_at, due_shift: c.due_shift, late_at: c.late_at, back_at: c.back_at },
          people: S.people.slice().sort(bySort).map(function (p) { return { emp: p.emp, kind: p.kind, fname: p.fname, code: p.code, pos: p.pos, active: p.active }; }),
          holidays: pick(await holidays(), ['date', 'name']),
          recs: S.rec.filter(function (r) { return r.day >= f && r.day <= t && r.counted; }).sort(byDayEmp).map(function (r) {
            return { day: r.day, emp: r.emp, sub: r.sub, arr_at: r.arr_at, ret_at: r.ret_at,
              flags: r.flags.filter(function (x) { return HR_FLAGS.indexOf(x) >= 0; }), arr_why: r.arr_why, ret_why: r.ret_why };
          }),
        };
      },
      exportRows: async function () { await who('head'); return rowsOf(S); },
      restore: async function (rows) {
        var by = await who('head');
        rows = clone(rows);
        if (!Array.isArray(rows)) throw fail('ไฟล์นี้ไม่มีข้อมูลเติมน้ำมัน');
        var cfg = null, pp = [], rec = [], log = [];
        rows.forEach(function (r) {
          if (!isObj(r)) return;
          var k = String(r.k);
          if (k === 'fuel/cfg' && isObj(r.v)) cfg = r.v;
          else if (k === 'fuel/people' && Array.isArray(r.v)) pp = r.v;
          else if (/^fuel\/rec\/\d{4}-\d\d$/.test(k) && Array.isArray(r.v)) rec = rec.concat(r.v);
          else if (/^fuel\/log\/\d{4}-\d\d$/.test(k) && Array.isArray(r.v)) log = log.concat(r.v);
        });
        if (!pp.length) throw fail('ไฟล์นี้ไม่มีข้อมูลเติมน้ำมัน');
        function full(list, keys) { return list.every(function (x) { return isObj(x) && keys.every(function (k) { return x[k] != null; }); }); }
        if (!full(pp, ['emp', 'kind', 'fname', 'code', 'pos', 'active', 'sort', 'at', 'by']) ||
          !full(rec, ['day', 'emp', 'arr_at', 'flags', 'arr_why', 'ret_why', 'review', 'counted', 'nc_why', 'src', 'by', 'at', 'ed_by']) ||
          !full(log, ['id', 'at', 'by', 'act', 'field', 'old', 'new', 'why']) || (cfg && !full([cfg], ['radius', 'open_at', 'late_at', 'back_at', 'end_day', 'due_day', 'due_at', 'due_shift']))) {
          throw fail('ไฟล์เติมน้ำมันเสีย กู้ไม่ได้');
        }
        // ไฟล์สำรองรุ่นก่อนไม่มีเวลาเตือน = ใช้ที่ตั้งอยู่ตอนนี้ (แบบ fuel_restore)
        if (cfg) cfg = Object.assign(pickAll(S.cfg, RM_KEYS), cfg);
        var D = { cfg: cfg ? populateAll(cfg) : clone(S.cfg), boss: S.boss.slice(),
          people: pp.map(function (x) { return pickAll(x, ['emp', 'kind', 'fname', 'code', 'pos', 'active', 'sort', 'at', 'by']); }),
          rec: rec.map(function (x) { return pickAll(x, REC_KEYS); }),
          log: log.map(function (x) { return pickAll(x, ['id', 'at', 'by', 'day', 'emp', 'act', 'field', 'old', 'new', 'why']); }) };
        note(D, null, null, 'restore', '', '', rec.length + ' รายการ', '', by);
        commit(D);
        return { people: pp.length, recs: rec.length, log: log.length };
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      /** เทสต์ / ปุ่มล้างโหมดซ้อม */
      reset: function () { S = blank(); keep(); },
    };
    return api;
  }
  var REC_KEYS = ['day', 'emp', 'sub', 'arr_at', 'ret_at', 'arr_lat', 'arr_lng', 'arr_acc', 'arr_dist', 'ret_lat', 'ret_lng', 'ret_acc', 'ret_dist',
    'flags', 'arr_why', 'ret_why', 'review', 'counted', 'nc_why', 'spot', 'src', 'by', 'at', 'ed_by', 'ed_at'];
  /** jsonb_populate_record: ช่องที่ไม่มี = null · ช่องอื่นทิ้ง */
  function pickAll(x, keys) { var o = {}; keys.forEach(function (k) { o[k] = has(x, k) ? clone(x[k]) : null; }); return o; }
  function populateAll(c) { return pickAll(c, CFG_KEYS.concat(['at', 'by'])); }

  /** fuel_rows: ก้อนของเติมน้ำมันในไฟล์สำรอง เรียงตามชื่อก้อน · ไม่มีรายชื่อ = ไม่มีก้อนตั้งค่า */
  function rowsOf(S) {
    var out = [];
    function maxAt(l) { return l.reduce(function (m, x) { return x.at > m ? x.at : m; }, ''); }
    function group(prefix, l, monthOf, sort, map) {
      var g = {};
      l.forEach(function (x) { var k = monthOf(x); (g[k] = g[k] || []).push(x); });
      Object.keys(g).forEach(function (m) { var v = g[m].slice().sort(sort); out.push({ k: prefix + m, v: v.map(map), rev: 0, at: maxAt(v), by: '' }); });
    }
    if (S.people.length) {
      out.push({ k: 'fuel/cfg', v: cfgOut(S.cfg), rev: 0, at: S.cfg.at, by: S.cfg.by });
      var pp = S.people.slice().sort(bySort);
      out.push({ k: 'fuel/people', v: clone(pp), rev: 0, at: maxAt(pp), by: '' });
    }
    group('fuel/rec/', S.rec, function (r) { return r.day.slice(0, 7); }, byDayEmp, recOut);
    group('fuel/log/', S.log, function (l) { return bkkDay(l.at).slice(0, 7); }, function (a, b) { return a.id - b.id; }, clone);
    return out.sort(function (a, b) { return cmp(a.k, b.k); });
  }

  /* ══ ของจริง — ฟังก์ชัน fuel_* บน Supabase ผ่าน TeamDB (live) ══ */
  function supa(team) {
    function rpc(name, args) { return team.rpc(name, args); }
    function s(v) { return v == null ? '' : String(v); }
    return {
      mode: 'live',
      load: function (f, t) { return rpc('fuel_load', { p_from: s(f), p_to: s(t) }); },
      arrive: function (lat, lng, acc, sub, why) { return rpc('fuel_arrive', { p_lat: num(lat), p_lng: num(lng), p_acc: num(acc), p_sub: s(sub), p_why: s(why) }); },
      back: function (lat, lng, acc, why) { return rpc('fuel_return', { p_lat: num(lat), p_lng: num(lng), p_acc: num(acc), p_why: s(why) }); },
      save: function (p, why) { return rpc('fuel_save', { p: p == null ? {} : p, p_why: s(why) }); },
      count: function (d, e, c, why) { return rpc('fuel_count', { p_day: s(d), p_emp: s(e), p_counted: c == null ? null : !!c, p_why: s(why) }); },
      review: function (keys) { return rpc('fuel_review', { p_keys: keys == null ? [] : keys }); },
      spot: function (d, e, r) { return rpc('fuel_spot', { p_day: s(d), p_emp: s(e), p_res: s(r) }); },
      cfgSave: function (p) { return rpc('fuel_cfg_save', { p: p == null ? {} : p }); },
      peopleSave: function (l) { return rpc('fuel_people_save', { p_list: l == null ? [] : l }); },
      bossSave: function (u) { return rpc('fuel_boss_save', { p_users: u == null ? [] : u }); },
      importRows: function (r) { return rpc('fuel_import', { p_rows: r == null ? [] : r }); },
      logList: function (f, t) { return rpc('fuel_log_list', { p_from: s(f), p_to: s(t) }); },
      shareHr: function (tok, f, t) { return rpc('fuel_share_hr', { p_token: s(tok), p_from: s(f), p_to: s(t) }); },
      exportRows: function () { return rpc('fuel_export', {}); },
      restore: function (rows) { return rpc('fuel_restore', { p_rows: rows == null ? [] : rows }); },
      onChange: function (fn) { return team.onTables ? team.onTables(TABLES, fn) : function () {}; },
    };
  }

  /** เปิดคู่กับ TeamDB: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage);
    return supa(team);
  }

  G.FuelDB = { open: open, mem: mem, supa: supa, TABLES: TABLES, KEY: KEY, FLAGS: FLAGS };
})(typeof window !== 'undefined' ? window : globalThis);
