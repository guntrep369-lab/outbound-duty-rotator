/**
 * @file team-checkin.js — เช็คอินเข้ากะ + เตือนบนมือถือ ของแอปทีม (หน้า team/checkin/ และการ์ดในหน้าวันนี้)
 *
 * ของจริง = ฟังก์ชัน team_ci_* / team_checkin_* / team_plan_set / team_push_* ใน supabase/team.sql เรียกผ่าน TeamDB.rpc
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกัน เก็บในเครื่องนี้ (wms:team:demo:ci) — เตือนบนมือถือไม่ส่งจริง
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกัน (src/data/team-checkin.test.js)
 *
 * ที่เก็บ open(teamDB) → ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความภาษาไทยพร้อมแสดง
 *   load(from, to) → {today, now, cfg|null, rows:[{day, shift, emp, at, dist_m, acc_m, why, note, by}]}   ทุกคนในทีม
 *   checkin({day, shift, lat?, lng?, acc?, why?, note?}) → row    เช็คอินของตัวเอง (บัญชีต้องผูกชื่อในตารางกะ)
 *     เวลา = ของฐานข้อมูล · ระยะห่างคลังฐานคิดเอง ไม่เก็บพิกัด · ซ้ำ = แก้เหตุผล / หมายเหตุ เวลาเดิม
 *   del(day, shift, emp)  cfgSet({lat, lng, radius_m, late_min, before_end, lead_after, nock_min, offsite})   หัวหน้า
 *   planSet([{day, shift, name, start_at, end_at, emps}]) → จำนวนแถว   หัวหน้า / หัวหน้ากะ (แอปส่งให้เอง — syncPlan)
 *   pushKey() pushSave({endpoint, p256dh, auth, label}) pushDelete(endpoint) pushStatus() → {ready, devices}
 *   pushTest() → true = เข้าคิวแล้ว · pushWho() → {user_id: จำนวนเครื่อง} (หัวหน้า)   onChange(fn) → หยุดฟัง
 *
 * ตัวคิด (ไม่แตะฐานข้อมูล) — ใช้ข้อมูลตารางกะชุดเดียวกับหน้าตารางกะ (wms:team:roster) + roster-calc.js
 *   people(data, day, shift) → {work:[{name, nick}], leave:[{name, nick, label}]}   พนักงาน (ไม่นับ OS)
 *   span(data, day, shift) → {name, start, end, start_at, end_at}   เวลาเข้า-ออกเป็นเวลาไทย (+07:00)
 *   plan(data, from, days) → แถวแผนกะ · mine(data, day, emp) → {shift, leave, shifts}
 *   judge(row, span, cfg) → {late, early, out, offsite, noLoc}   board(data, day, shift, rows, cfg, members) → แถวหน้า "ใครมาแล้ว"
 *   lateWrites(board, data) → [{k:'วัน|ชื่อ', min}] ที่ยังไม่ได้ลงตารางกะ · dist(a, b) เมตร · distText(m) · WHY
 *
 * โหลดเป็น classic script (ต่อจาก wms-shifts.js roster-people.js roster-calc.js) เปิดเป็น window.TeamCheckin
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:ci', PLAN_KEY = 'wms:team:planSent';
  var SHIFTS = ['morning', 'evening'], WHYS = ['fuel', 'deliver', 'errand', 'other'];
  /** เหตุผลที่อยู่นอกคลัง — [รหัส, คำ, ไอคอน] */
  var WHY = [['fuel', 'เติมน้ำมัน', '⛽'], ['deliver', 'ส่ง / รับของ', '🚚'], ['errand', 'ธุระบริษัท', '📄'], ['other', 'อื่น ๆ', '✏️']];
  var DEF = { radius_m: 300, late_min: 5, before_end: 15, lead_after: 15, nock_min: 10 };

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function asObj(v) { return isObj(v) ? v : {}; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  /** วันนี้ตามเวลาไทย 'YYYY-MM-DD' — แบบเดียวกับ team_private.bkk(now()) */
  function today() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function okDay(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }
  function mins(t) { var p = String(t).split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  /** 'HH:MM' ของวัน day เป็นเวลาไทย · 24:00 = เที่ยงคืนต่อวันถัดไป */
  function iso(day, hm) { return hm === '24:00' ? addDays(day, 1) + 'T00:00:00+07:00' : day + 'T' + hm + ':00+07:00'; }
  /** เวลาไทยของ ISO → 'HH:MM' */
  function hm(s) { var d = new Date(Date.parse(s) + 7 * 3600e3); return isNaN(d) ? '' : p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); }
  /** ตัดช่องว่างหัวท้าย (เฉพาะเว้นวรรค แบบ trim ของ SQL) · ยาวไม่เกิน n ตัว */
  function cut(s, n) { return Array.from(String(s).replace(/^ +| +$/g, '')).slice(0, n).join(''); }
  /** ปัดแบบ round(numeric) ของ SQL — .5 ปัดออกจากศูนย์ */
  function roundAway(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }

  /** ระยะห่าง (เมตร) สองจุด — สูตร haversine เดียวกับ team_private.dist_m */
  function dist(a, b) {
    function r(d) { return d * Math.PI / 180; }
    var s1 = Math.sin(r(b.lat - a.lat) / 2), s2 = Math.sin(r(b.lng - a.lng) / 2);
    var h = s1 * s1 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * s2 * s2;
    return Math.round(2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))));
  }
  function distText(m) { return m == null ? '' : m < 1000 ? Math.round(m) + ' ม.' : (m / 1000).toFixed(1) + ' กม.'; }
  function whyOf(code) { for (var i = 0; i < WHY.length; i++) if (WHY[i][0] === code) return WHY[i]; return null; }

  /* ══ ตัวคิดจากตารางกะ ══ */
  /** คนในกะ (พนักงาน ไม่นับ OS) — ช่องที่เป็นวันทำงาน / ลา แบบเดียวกับหน้าวันนี้ (team-today.js) */
  function people(data, day, id) {
    var RC = G.RosterCalc, out = { work: [], leave: [] };
    data = asObj(data);
    var pa = RC && RC.perAt(data, day);
    if (!pa) return out;
    var g = RC.groupOf(pa.p, id);
    (Array.isArray(data.employees) ? data.employees : []).forEach(function (x) {
      if (!x || typeof x.name !== 'string') return;
      var c = RC.cell(data, x, day, id, pa.endS, pa.def, g, false);
      if (c.out) return;
      if (c.work) out.work.push({ name: x.name, nick: x.nick || '' });
      else if (c.leave) out.leave.push({ name: x.name, nick: x.nick || '', label: c.text });
    });
    return out;
  }
  /** เวลาเข้า-ออกของกะ id วัน day — กะที่ออกก่อนเวลาเข้า (ข้ามเที่ยงคืน) ออกวันถัดไป */
  function span(data, day, id) {
    var SH = G.WmsShifts, s = SH.shift(asObj(data).shiftDefs, day, id);
    var endDay = mins(s.end) <= mins(s.start) ? addDays(day, 1) : day;
    return { id: id, name: s.name, start: s.start, end: s.end, start_at: iso(day, s.start), end_at: iso(endDay, s.end) };
  }
  /** แผนกะ days วันตั้งแต่ from — ส่งขึ้นฐานให้ตัวเตือนรู้ว่าใครอยู่กะไหน */
  function plan(data, from, days) {
    var SH = G.WmsShifts, rows = [];
    for (var i = 0; i < days; i++) {
      var day = addDays(from, i);
      SH.order(asObj(data).shiftDefs, day).forEach(function (id) {
        var sp = span(data, day, id);
        rows.push({ day: day, shift: id, name: sp.name, start_at: sp.start_at, end_at: sp.end_at,
          emps: people(data, day, id).work.map(function (p) { return p.name; }) });
      });
    }
    return rows;
  }
  /** กะของฉันวันนั้น: shift = กะที่มีชื่อ (null = ไม่มีในตาราง) · leave = ลาวันนี้ · shifts = ทุกกะของวัน (ให้เลือกเองตอนไม่มีในตาราง) */
  function mine(data, day, emp) {
    var SH = G.WmsShifts, o = { shift: null, leave: null, shifts: [] };
    SH.order(asObj(data).shiftDefs, day).forEach(function (id) {
      var sp = span(data, day, id), pp = people(data, day, id);
      o.shifts.push(sp);
      if (!o.shift && pp.work.some(function (p) { return p.name === emp; })) o.shift = sp;
      pp.leave.forEach(function (p) { if (p.name === emp && !o.leave) o.leave = { label: p.label, shift: sp }; });
    });
    return o;
  }

  /** ตัดสินแถวเช็คอิน: late = สายกี่นาที (เกินเกณฑ์ถึงนับ) · out = อยู่นอกคลัง · noLoc = ตั้งคลังแล้วแต่ไม่มีตำแหน่ง */
  function judge(row, sp, cfg, emp) {
    cfg = asObj(cfg);
    var d = Math.floor((Date.parse(row.at) - Date.parse(sp.start_at)) / 60000);
    var lim = num(cfg.late_min) ? cfg.late_min : DEF.late_min;
    var wh = cfg.lat != null && cfg.lng != null;
    var off = Array.isArray(cfg.offsite) && cfg.offsite.indexOf(emp || row.emp) >= 0;
    return {
      late: d > lim ? d : 0, early: d < 0 ? -d : 0,
      out: wh && row.dist_m != null && row.dist_m > (num(cfg.radius_m) ? cfg.radius_m : DEF.radius_m),
      offsite: off, noLoc: wh && row.dist_m == null,
    };
  }

  /**
   * แถวหน้า "ใครมาแล้ว" ของกะ id วัน day — คนที่ต้องมาในตาราง (+ ลา) + คนที่เช็คอินกะนี้ทั้งที่ไม่มีในตาราง (แลกกะ / มาช่วย)
   * members = สมาชิกทีม (มี emp) ไว้บอกว่าคนนี้มีบัญชีไหม · คืน {span, list:[{name, nick, row, st, leave, extra, account}], n:{in, late, miss, leave, total}}
   * เรียง: ยังไม่มาก่อน (ให้ตามได้ทันที) แล้วคนที่มาแล้วตามเวลา แล้วคนลา
   */
  function board(data, day, id, rows, cfg, members, nowMs) {
    var sp = span(data, day, id), pp = people(data, day, id), by = {}, acc = {}, list = [];
    (rows || []).forEach(function (r) { if (r.day === day && r.shift === id) by[r.emp] = r; });
    (members || []).forEach(function (m) { if (m && m.active && m.emp) acc[m.emp] = m; });
    var nick = {};
    (Array.isArray(asObj(data).employees) ? data.employees : []).forEach(function (x) { if (x && x.name) nick[x.name] = x.nick || ''; });
    pp.work.forEach(function (p) { list.push({ name: p.name, nick: p.nick, row: by[p.name] || null, leave: null, extra: false }); delete by[p.name]; });
    Object.keys(by).forEach(function (k) { list.push({ name: k, nick: nick[k] || '', row: by[k], leave: null, extra: true }); });
    pp.leave.forEach(function (p) { if (!list.some(function (x) { return x.name === p.name; })) list.push({ name: p.name, nick: p.nick, row: null, leave: p.label, extra: false }); });
    var started = (nowMs == null ? Date.now() : nowMs) >= Date.parse(sp.start_at), n = { in: 0, late: 0, miss: 0, leave: 0, total: 0 };
    list.forEach(function (x) {
      x.account = !!acc[x.name];
      x.st = x.row ? judge(x.row, sp, cfg, x.name) : null;
      if (x.leave) n.leave++;
      else { n.total++; if (x.row) { n.in++; if (x.st.late) n.late++; } else if (started) n.miss++; }
    });
    function rank(x) { return x.leave ? 2 : x.row ? 1 : 0; }
    list.sort(function (a, b) {
      return rank(a) - rank(b) || (a.row && b.row ? Date.parse(a.row.at) - Date.parse(b.row.at) : 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    return { span: sp, day: day, list: list, n: n, started: started };
  }
  /** มาสายที่ยังไม่ได้ลงตารางกะ (late ของตารางกะ: 'วัน|ชื่อ' → นาที) */
  function lateWrites(b, data) {
    var late = asObj(asObj(data).late), out = [];
    b.list.forEach(function (x) {
      if (!x.st || !x.st.late || x.extra) return;
      var k = b.day + '|' + x.name;
      if (Number(late[k]) !== x.st.late) out.push({ k: k, name: x.name, nick: x.nick, min: x.st.late });
    });
    return out;
  }

  /** หัวหน้า / หัวหน้ากะ: ส่งแผนกะ (เมื่อวาน..อีก 14 วัน) ขึ้นฐานเมื่อตารางกะเปลี่ยน หรือส่งครั้งล่าสุดนานเกิน 6 ชม. */
  async function syncPlan(api, data, role, store) {
    if (role !== 'head' && role !== 'lead') return false;
    var rows = plan(data, addDays(today(), -1), 16), h = (api.mode || '') + JSON.stringify(rows), prev = null;   // โหมดซ้อม / ของจริงไม่ปนกัน
    try { prev = JSON.parse(store.getItem(PLAN_KEY) || 'null'); } catch (e) {}
    if (prev && prev.h === h && Date.now() - prev.at < 6 * 3600e3) return false;
    await api.planSet(rows);
    try { store.setItem(PLAN_KEY, JSON.stringify({ h: h, at: Date.now() })); } catch (e) {}
    return true;
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ supabase/team.sql ══ */
  function mem(team, store) {
    var S = load(), subs = [];
    function load() {
      try { var s = JSON.parse((store && store.getItem(KEY)) || 'null'); if (s && Array.isArray(s.rows)) return s; } catch (e) {}
      return { cfg: null, rows: [], plan: [], subs: {}, tests: [] };
    }
    function keep() { try { if (store) store.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
    function tell() { subs.forEach(function (fn) { try { fn('team_checkin'); } catch (e) {} }); }
    async function member() {
      var r = null;
      try { r = await team.me(); } catch (e) { r = null; }
      var m = r && r.member;
      return m && m.active ? m : null;
    }
    async function need() { var m = await member(); if (!m) throw fail('ไม่ได้อยู่ในทีม'); return m; }
    async function head() { var m = await member(); if (!m || m.role !== 'head') throw fail('เฉพาะหัวหน้า'); return m.name || 'หัวหน้า'; }
    function strip(r) { var o = clone(r); delete o.user_id; return o; }
    function cfgInt(p, k, cur, lo, hi, what) {
      if (!has(p, k)) return cur;
      if (!num(p[k])) throw fail(what + ' ต้องเป็นตัวเลข');
      var n = roundAway(p[k]);
      if (n < lo || n > hi) throw fail(what + ' ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi);
      return n;
    }
    return {
      mode: 'demo',
      load: async function (from, to) {
        await need();
        if (!okDay(from) || !okDay(to) || to < from || (Date.parse(to) - Date.parse(from)) / 864e5 > 62) throw fail('ช่วงวันไม่ถูกต้อง');
        var rows = S.rows.filter(function (r) { return r.day >= from && r.day <= to; }).sort(function (a, b) {
          return a.day < b.day ? -1 : a.day > b.day ? 1 : Date.parse(a.at) - Date.parse(b.at) || (a.emp < b.emp ? -1 : a.emp > b.emp ? 1 : 0);
        });
        return { today: today(), now: new Date().toISOString(), cfg: clone(S.cfg), rows: rows.map(strip) };
      },
      checkin: async function (p) {
        var m = await need(), t = today();
        if (!m.emp) throw fail('บัญชีนี้ยังไม่ได้ผูกกับชื่อในตารางกะ — บอกหัวหน้า');
        if (!isObj(p) || !okDay(p.day) || p.day < addDays(t, -1) || p.day > t) throw fail('เช็คอินได้เฉพาะกะของวันนี้');
        if (SHIFTS.indexOf(p.shift) < 0) throw fail('กะไม่ถูกต้อง');
        var dm = null, ac = null;
        if (num(p.lat) && num(p.lng)) {
          if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) throw fail('ตำแหน่งไม่ถูกต้อง');
          var c = S.cfg;
          if (c && c.lat != null && c.lng != null) {
            dm = dist({ lat: c.lat, lng: c.lng }, { lat: p.lat, lng: p.lng });
            if (num(p.acc)) ac = Math.min(Math.max(Math.round(p.acc), 0), 100000);
          }
        }
        var why = typeof p.why === 'string' && WHYS.indexOf(p.why) >= 0 ? p.why : '';
        var note = typeof p.note === 'string' ? cut(p.note, 120) : '';
        var r = S.rows.filter(function (x) { return x.day === p.day && x.shift === p.shift && x.emp === m.emp; })[0];
        if (!r) {
          r = { day: p.day, shift: p.shift, emp: m.emp, user_id: m.user_id, at: new Date().toISOString(), dist_m: dm, acc_m: dm == null ? null : ac,
            why: why, note: note, by: cut(m.name || '', 60) };
          S.rows.push(r);
        } else {
          if (why) r.why = why;
          if (note) r.note = note;
          if (r.dist_m == null) { r.acc_m = dm == null ? null : ac; r.dist_m = dm; }
        }
        keep(); tell();
        return strip(r);
      },
      del: async function (day, shift, emp) {
        await head();
        S.rows = S.rows.filter(function (x) { return !(x.day === day && x.shift === shift && x.emp === emp); });
        keep(); tell();
      },
      cfgSet: async function (p) {
        var who = await head();
        if (!isObj(p)) throw fail('ตั้งค่าไม่ถูกต้อง');
        var c = clone(S.cfg) || { id: 1, lat: null, lng: null, radius_m: DEF.radius_m, late_min: DEF.late_min, before_end: DEF.before_end,
          lead_after: DEF.lead_after, nock_min: DEF.nock_min, offsite: [], at: '', by: '' };
        if (has(p, 'lat') || has(p, 'lng')) {
          if (num(p.lat) && num(p.lng) && p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180) { c.lat = p.lat; c.lng = p.lng; }
          else if (has(p, 'lat') && p.lat === null && has(p, 'lng') && p.lng === null) { c.lat = null; c.lng = null; }
          else throw fail('ตำแหน่งคลังไม่ถูกต้อง');
        }
        c.radius_m = cfgInt(p, 'radius_m', c.radius_m, 50, 5000, 'ระยะที่นับว่าอยู่ในคลัง');
        c.late_min = cfgInt(p, 'late_min', c.late_min, 0, 120, 'นาทีที่นับว่าสาย');
        c.before_end = cfgInt(p, 'before_end', c.before_end, 0, 120, 'นาทีเตือนก่อนเลิกกะ');
        c.lead_after = cfgInt(p, 'lead_after', c.lead_after, 0, 240, 'นาทีเตือนหัวหน้ากะ');
        c.nock_min = cfgInt(p, 'nock_min', c.nock_min, 0, 240, 'นาทีเตือนคนที่ยังไม่เช็คอิน');
        if (has(p, 'offsite')) {
          if (!Array.isArray(p.offsite) || p.offsite.length > 200 || p.offsite.some(function (x) { return typeof x !== 'string' || Array.from(x).length > 120; })) {
            throw fail('รายชื่องานนอกคลังไม่ถูกต้อง');
          }
          var seen = {};
          c.offsite = p.offsite.map(function (x) { return x.replace(/^ +| +$/g, ''); })
            .filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }).sort();
        }
        c.at = new Date().toISOString(); c.by = who;
        S.cfg = c; keep(); tell();
        return clone(c);
      },
      planSet: async function (rows) {
        var m = await member();
        if (!m || (m.role !== 'head' && m.role !== 'lead')) throw fail('เฉพาะหัวหน้า / หัวหน้ากะ');
        var t = today(), bad = function () { return fail('แผนกะไม่ถูกต้อง'); };
        if (!Array.isArray(rows) || rows.length > 120) throw bad();
        var out = [], key = {};
        rows.forEach(function (e) {
          if (!isObj(e) || typeof e.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.day) || SHIFTS.indexOf(e.shift) < 0 || (has(e, 'emps') && !Array.isArray(e.emps))) throw bad();
        });
        rows.forEach(function (e) {
          if (!okDay(e.day) || e.day < addDays(t, -2) || e.day > addDays(t, 40)) throw bad();
          var a = Date.parse(e.start_at), b = Date.parse(e.end_at);
          if (typeof e.start_at !== 'string' || typeof e.end_at !== 'string' || isNaN(a) || isNaN(b) || b <= a || b - a > 864e5) throw bad();
          if (key[e.day + '|' + e.shift]) return;
          key[e.day + '|' + e.shift] = 1;
          var seen = {}, emps = (e.emps || []).map(function (x) { return Array.from(String(x)).slice(0, 120).join(''); })
            .filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }).sort();
          out.push({ day: e.day, shift: e.shift, name: Array.from(String(e.name == null ? '' : e.name)).slice(0, 40).join(''),
            start_at: new Date(a).toISOString(), end_at: new Date(b).toISOString(), emps: emps });
        });
        var days = {};
        rows.forEach(function (e) { days[e.day] = 1; });
        S.plan = S.plan.filter(function (x) { return !days[x.day]; }).concat(out);
        keep();
        return out.length;
      },
      pushKey: async function () { return (await member()) ? 'demo' : null; },
      pushSave: async function () { var m = await need(); S.subs[m.user_id] = 1; keep(); },
      pushDelete: async function () { var m = await member(); if (m) { delete S.subs[m.user_id]; keep(); } },
      pushStatus: async function () { var m = await member(); return m ? { ready: true, devices: S.subs[m.user_id] || 0 } : null; },
      pushTest: async function () {
        var m = await need(), now = Date.now();
        S.tests = (S.tests || []).filter(function (x) { return now - x.at < 600000; });
        if (S.tests.filter(function (x) { return x.uid === m.user_id; }).length >= 3) throw fail('ทดสอบบ่อยไป รอสัก 10 นาที');
        if (!S.subs[m.user_id]) return false;
        S.tests.push({ uid: m.user_id, at: now }); keep();
        return true;
      },
      pushWho: async function () { await head(); return clone(S.subs || {}); },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      /** เทสต์ / ล้างข้อมูลซ้อม */
      reset: function () { S = { cfg: null, rows: [], plan: [], subs: {}, tests: [] }; keep(); },
      _plan: function () { return clone(S.plan); },
    };
  }

  /* ══ ของจริง — ฟังก์ชันใน supabase/team.sql ══ */
  function supa(team) {
    function rpc(n, a) { return team.rpc(n, a || {}); }
    function none() {}   // ฟังก์ชัน SQL ที่คืน void ส่งมาเป็น '' — ให้เหมือนโหมดซ้อม (undefined)
    return {
      mode: 'live',
      load: function (from, to) { return rpc('team_ci_load', { p_from: from, p_to: to }); },
      checkin: function (p) { return rpc('team_checkin_do', { p: p }); },
      del: function (day, shift, emp) { return rpc('team_checkin_del', { p_day: day, p_shift: shift, p_emp: emp }).then(none); },
      cfgSet: function (p) { return rpc('team_ci_cfg_set', { p: p }); },
      planSet: function (rows) { return rpc('team_plan_set', { p_rows: rows }); },
      pushKey: function () { return rpc('team_push_key'); },
      pushSave: function (p) { return rpc('team_push_save', { p: p }).then(none); },
      pushDelete: function (ep) { return rpc('team_push_delete', { p_endpoint: String(ep || '') }).then(none); },
      pushStatus: function () { return rpc('team_push_status'); },
      pushTest: function () { return rpc('team_push_test'); },
      pushWho: function () { return rpc('team_push_who'); },
      onChange: function (fn) { return team.onTables ? team.onTables(['team_checkin'], fn) : function () {}; },
    };
  }

  /** เปิดคู่กับ TeamDB ที่ล็อกอินแล้ว: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage);
    return supa(team);
  }

  G.TeamCheckin = {
    open: open, mem: mem, supa: supa, today: today, addDays: addDays, iso: iso, hm: hm,
    people: people, span: span, plan: plan, mine: mine, judge: judge, board: board, lateWrites: lateWrites, syncPlan: syncPlan,
    dist: dist, distText: distText, whyOf: whyOf, WHY: WHY, DEF: DEF, KEY: KEY, PLAN_KEY: PLAN_KEY,
  };
})(typeof window !== 'undefined' ? window : globalThis);
