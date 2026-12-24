/**
 * @file team-remind.js — เตือนปิดกะบนมือถือ ของแอปทีม (หน้า team/remind/ และการ์ดชวนเปิดในหน้าวันนี้)
 *
 * ของจริง = ฟังก์ชัน team_remind_* / team_plan_set / team_push_* ใน supabase/team.sql เรียกผ่าน TeamDB.rpc
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกัน เก็บในเครื่องนี้ (wms:team:demo:remind) — ไม่ส่งเตือนจริง
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกัน (src/data/team-remind.test.js)
 * ไม่มีเช็คอิน — เข้างานใช้แอปของบริษัท · ตัวเตือนรู้ว่าใครอยู่กะไหนจากแผนกะที่เครื่องหัวหน้า / หัวหน้ากะส่งขึ้นไป
 *
 * ที่เก็บ open(teamDB) → ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความภาษาไทยพร้อมแสดง
 *   get() → {before_end, lead_after, ot_after, at, by} | null (หัวหน้ายังไม่บันทึก = ยังไม่เตือน)   set({before_end, lead_after, ot_after}) หัวหน้า
 *   ot_after = หลังเลิกกะกี่นาที ถามทุกคนในกะที่ยังไม่ตอบว่า "วันนี้มี OT ไหม" (team_v20_ot_ask · 0 = ไม่ถาม)
 *   planSet([{day, shift, name, start_at, end_at, emps}]) → จำนวนแถว   หัวหน้า / หัวหน้ากะ (แอปส่งให้เอง — syncPlan)
 *   pushKey() pushSave({endpoint, p256dh, auth, label}) pushDelete(endpoint) pushStatus() → {ready, devices}
 *   pushTest() → true = เข้าคิวแล้ว · pushWho() → {user_id: จำนวนเครื่อง} (หัวหน้า)
 *   งานหัวหน้า (หัวหน้าเท่านั้น · team_task_* — แท็บงานหัวหน้าในหน้าวันนี้):
 *   taskGet() → {rm_at: 'HH:MM' | '' = ไม่เตือน, plan_at, at, by} · taskSet({rm_at}) · taskPlanSet([{key, due, title}]) → จำนวนรอบ (แอปส่งให้เอง — syncTasks)
 *
 * ตัวคิด (ไม่แตะฐานข้อมูล) — ใช้ข้อมูลตารางกะชุดเดียวกับหน้าตารางกะ (wms:team:roster) + roster-calc.js
 *   people(data, day, shift) → [{name, nick}] พนักงานที่มาทำงาน (ไม่นับ OS · คนลา / หยุดไม่อยู่)
 *   span(data, day, shift) → {id, name, start, end, start_at, end_at}   เวลาเป็นเวลาไทย (+07:00)
 *   plan(data, from, days) → แถวแผนกะ · syncPlan(api, data, role, store) ส่งแผนกะเมื่อเปลี่ยน
 *   when(span, cfg) → {end, late, ot} เวลา 'HH:MM' ที่จะเตือน (null = ปิดเรื่องนั้น)
 *
 * โหลดเป็น classic script (ต่อจาก wms-shifts.js roster-people.js roster-calc.js) เปิดเป็น window.TeamRemind
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:remind', PLAN_KEY = 'wms:team:planSent', TASK_KEY = 'wms:team:taskSent';
  var SHIFTS = ['morning', 'evening'];
  var DEF = { before_end: 15, lead_after: 15, ot_after: 5 };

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
  /** ปัดแบบ round(numeric) ของ SQL — .5 ปัดออกจากศูนย์ */
  function roundAway(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }

  /* ══ ตัวคิดจากตารางกะ ══ */
  /** พนักงานที่มาทำงานกะ id วัน day (ไม่นับ OS) — ช่องที่เป็นวันทำงาน แบบเดียวกับหน้าวันนี้ (team-today.js) */
  function people(data, day, id) {
    var RC = G.RosterCalc, out = [];
    data = asObj(data);
    var pa = RC && RC.perAt(data, day);
    if (!pa) return out;
    var g = RC.groupOf(pa.p, id);
    (Array.isArray(data.employees) ? data.employees : []).forEach(function (x) {
      if (!x || typeof x.name !== 'string') return;
      var c = RC.cell(data, x, day, id, pa.endS, pa.def, g, false);
      if (!c.out && c.work) out.push({ name: x.name, nick: x.nick || '' });
    });
    return out;
  }
  /** เวลาเข้า-ออกของกะ id วัน day — กะที่ออกก่อนเวลาเข้า (ข้ามเที่ยงคืน) ออกวันถัดไป */
  function span(data, day, id) {
    var s = G.WmsShifts.shift(asObj(data).shiftDefs, day, id);
    var endDay = mins(s.end) <= mins(s.start) ? addDays(day, 1) : day;
    return { id: id, name: s.name, start: s.start, end: s.end, start_at: iso(day, s.start), end_at: iso(endDay, s.end) };
  }
  /** แผนกะ days วันตั้งแต่ from — ส่งขึ้นฐานให้ตัวเตือนรู้ว่าใครอยู่กะไหน */
  function plan(data, from, days) {
    var rows = [];
    for (var i = 0; i < days; i++) {
      var day = addDays(from, i);
      G.WmsShifts.order(asObj(data).shiftDefs, day).forEach(function (id) {
        var sp = span(data, day, id);
        rows.push({ day: day, shift: id, name: sp.name, start_at: sp.start_at, end_at: sp.end_at,
          emps: people(data, day, id).map(function (p) { return p.name; }) });
      });
    }
    return rows;
  }
  /** เวลาที่จะเตือนของกะนี้ — end = เตือนคนในกะ · late = เตือนหัวหน้ากะ · ot = ถามว่ามี OT ไหม ('HH:MM' | null ถ้าตั้ง 0) */
  function when(sp, cfg) {
    cfg = asObj(cfg);
    var e = Date.parse(sp.end_at), be = num(cfg.before_end) ? cfg.before_end : DEF.before_end, la = num(cfg.lead_after) ? cfg.lead_after : DEF.lead_after,
      oa = num(cfg.ot_after) ? cfg.ot_after : DEF.ot_after;
    return { end: be > 0 ? hm(new Date(e - be * 60000).toISOString()) : null, late: la > 0 ? hm(new Date(e + la * 60000).toISOString()) : null,
      ot: oa > 0 ? hm(new Date(e + oa * 60000).toISOString()) : null };
  }

  /** หัวหน้า / หัวหน้ากะ: ส่งแผนกะ (เมื่อวาน..อีก 14 วัน) ขึ้นฐานเมื่อตารางกะเปลี่ยน หรือส่งครั้งล่าสุดนานเกิน 6 ชม. */
  async function syncPlan(api, data, role, store) {
    if (role !== 'head' && role !== 'lead') return false;
    return sendNew(api, plan(data, addDays(today(), -1), 16), store, PLAN_KEY, api.planSet);
  }
  /** หัวหน้า: ส่งกำหนดงานหัวหน้าที่ยังไม่ติ๊ก (TeamTasks.plan) ขึ้นฐานเมื่อรายการ / ติ๊ก / วันเปลี่ยน หรือส่งครั้งล่าสุดนานเกิน 6 ชม. */
  async function syncTasks(api, data, role, store) {
    if (role !== 'head' || !G.TeamTasks) return false;
    return sendNew(api, G.TeamTasks.plan(data, new Date()), store, TASK_KEY, api.taskPlanSet);
  }
  async function sendNew(api, rows, store, key, send) {
    var h = (api.mode || '') + JSON.stringify(rows), prev = null;   // โหมดซ้อม / ของจริงไม่ปนกัน
    try { prev = JSON.parse(store.getItem(key) || 'null'); } catch (e) {}
    if (prev && prev.h === h && Date.now() - prev.at < 6 * 3600e3) return false;
    await send(rows);
    try { store.setItem(key, JSON.stringify({ h: h, at: Date.now() })); } catch (e) {}
    return true;
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ supabase/team.sql ══ */
  function mem(team, store) {
    var S = load();
    function load() {
      try { var s = JSON.parse((store && store.getItem(KEY)) || 'null'); if (s && Array.isArray(s.plan)) return s; } catch (e) {}
      return { cfg: null, plan: [], subs: {}, tests: [] };
    }
    function taskCfg() { return isObj(S.task) ? S.task : { id: 1, rm_at: '09:00', plan_at: null, at: new Date().toISOString(), by: '' }; }
    function keep() { try { if (store) store.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
    async function member() {
      var r = null;
      try { r = await team.me(); } catch (e) { r = null; }
      var m = r && r.member;
      return m && m.active ? m : null;
    }
    async function need() { var m = await member(); if (!m) throw fail('ไม่ได้อยู่ในทีม'); return m; }
    async function head() { var m = await member(); if (!m || m.role !== 'head') throw fail('เฉพาะหัวหน้า'); return m.name || 'หัวหน้า'; }
    function cfgInt(p, k, cur, lo, hi, what) {
      if (!has(p, k)) return cur;
      if (!num(p[k])) throw fail(what + ' ต้องเป็นตัวเลข');
      var n = roundAway(p[k]);
      if (n < lo || n > hi) throw fail(what + ' ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi);
      return n;
    }
    return {
      mode: 'demo',
      get: async function () {
        await need();
        var c = clone(S.cfg) || null;
        if (c && !num(c.ot_after)) c.ot_after = DEF.ot_after;
        return c;
      },
      set: async function (p) {
        var who = await head();
        if (!isObj(p)) throw fail('ตั้งค่าไม่ถูกต้อง');
        var c = clone(S.cfg) || { id: 1, before_end: DEF.before_end, lead_after: DEF.lead_after, at: '', by: '', ot_after: DEF.ot_after };
        if (!num(c.ot_after)) c.ot_after = DEF.ot_after;     // ตั้งค่าซ้อมที่บันทึกไว้ก่อนมีช่องนี้
        c.before_end = cfgInt(p, 'before_end', c.before_end, 0, 120, 'นาทีเตือนก่อนเลิกกะ');
        c.lead_after = cfgInt(p, 'lead_after', c.lead_after, 0, 240, 'นาทีเตือนหัวหน้ากะ');
        c.ot_after = cfgInt(p, 'ot_after', c.ot_after, 0, 240, 'นาทีถาม OT หลังเลิกกะ');
        c.at = new Date().toISOString(); c.by = who;
        S.cfg = c; keep();
        return clone(c);
      },
      planSet: async function (rows) {
        var m = await member();
        if (!m || (m.role !== 'head' && m.role !== 'lead')) throw fail('เฉพาะหัวหน้า / หัวหน้ากะ');
        var t = today(), bad = function () { return fail('แผนกะไม่ถูกต้อง'); };
        if (!Array.isArray(rows) || rows.length > 120) throw bad();
        rows.forEach(function (e) {
          if (!isObj(e) || typeof e.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.day) || SHIFTS.indexOf(e.shift) < 0 || (has(e, 'emps') && !Array.isArray(e.emps))) throw bad();
        });
        var out = [], key = {}, days = {};
        rows.forEach(function (e) {
          if (!okDay(e.day) || e.day < addDays(t, -2) || e.day > addDays(t, 40)) throw bad();
          var a = Date.parse(e.start_at), b = Date.parse(e.end_at);
          if (typeof e.start_at !== 'string' || typeof e.end_at !== 'string' || isNaN(a) || isNaN(b) || b <= a || b - a > 864e5) throw bad();
          days[e.day] = 1;
          if (key[e.day + '|' + e.shift]) return;
          key[e.day + '|' + e.shift] = 1;
          var seen = {}, emps = (e.emps || []).map(function (x) { return Array.from(String(x)).slice(0, 120).join(''); })
            .filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }).sort();
          out.push({ day: e.day, shift: e.shift, name: Array.from(String(e.name == null ? '' : e.name)).slice(0, 40).join(''),
            start_at: new Date(a).toISOString(), end_at: new Date(b).toISOString(), emps: emps });
        });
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
      taskGet: async function () { await head(); return clone(taskCfg()); },
      taskSet: async function (p) {
        var who = await head();
        if (!isObj(p) || typeof p.rm_at !== 'string' || !/^(([01]\d|2[0-3]):[0-5]\d)?$/.test(p.rm_at)) throw fail('เวลาเตือนต้องเป็นแบบ 09:00 หรือเว้นว่าง (ไม่เตือน)');
        var c = clone(taskCfg());
        c.rm_at = p.rm_at; c.at = new Date().toISOString(); c.by = who;
        S.task = c; keep();
        return clone(c);
      },
      taskPlanSet: async function (rows) {
        await head();
        var t = today(), bad = function () { return fail('กำหนดงานไม่ถูกต้อง'); };
        if (!Array.isArray(rows) || rows.length > 500) throw bad();
        var seen = {}, out = [];
        rows.forEach(function (e) {
          if (!isObj(e) || !/^\d{4}-\d{2}(-\d{2})?\|./.test(String(e.key)) || Array.from(String(e.key)).length > 80 ||
            !okDay(e.due) || e.due < addDays(t, -100) || e.due > addDays(t, 200) || !String(e.title == null ? '' : e.title).trim()) throw bad();
          if (seen[e.key]) return;
          seen[e.key] = 1;
          out.push({ key: e.key, due: e.due, title: Array.from(String(e.title).trim()).slice(0, 120).join('') });
        });
        S.due = out; var c = clone(taskCfg()); c.plan_at = new Date().toISOString(); S.task = c; keep();
        return out.length;
      },
      /** เทสต์ / ล้างข้อมูลซ้อม */
      reset: function () { S = { cfg: null, plan: [], subs: {}, tests: [] }; keep(); },
      _plan: function () { return clone(S.plan); },
    };
  }

  /* ══ ของจริง — ฟังก์ชันใน supabase/team.sql ══ */
  function supa(team) {
    function rpc(n, a) { return team.rpc(n, a || {}); }
    function none() {}   // ฟังก์ชัน SQL ที่คืน void ส่งมาเป็น '' — ให้เหมือนโหมดซ้อม (undefined)
    return {
      mode: 'live',
      get: function () { return rpc('team_remind_get'); },
      set: function (p) { return rpc('team_remind_set', { p: p }); },
      planSet: function (rows) { return rpc('team_plan_set', { p_rows: rows }); },
      pushKey: function () { return rpc('team_push_key'); },
      pushSave: function (p) { return rpc('team_push_save', { p: p }).then(none); },
      pushDelete: function (ep) { return rpc('team_push_delete', { p_endpoint: String(ep || '') }).then(none); },
      pushStatus: function () { return rpc('team_push_status'); },
      pushTest: function () { return rpc('team_push_test'); },
      pushWho: function () { return rpc('team_push_who'); },
      taskGet: function () { return rpc('team_task_get'); },
      taskSet: function (p) { return rpc('team_task_set', { p: p }); },
      taskPlanSet: function (rows) { return rpc('team_task_plan_set', { p_rows: rows }); },
    };
  }

  /** เปิดคู่กับ TeamDB ที่ล็อกอินแล้ว: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage);
    return supa(team);
  }

  /* ══ เครื่องนี้รับเตือนไหม (Web Push) — ใช้ทั้งหน้าเตือนและการ์ดชวนในหน้าวันนี้ ══ */
  var DEMO_PUSH = 'wms:team:demo:push';
  function isIOS() { var n = G.navigator || {}; return /iPhone|iPad|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1); }
  function standalone() { try { return G.matchMedia('(display-mode: standalone)').matches || G.navigator.standalone === true; } catch (e) { return false; } }
  /** 'ok' | 'ios-install' (iPhone ต้องติดตั้งลงหน้าจอโฮมก่อน) | 'denied' | 'none' */
  function support(demo) {
    if (demo) return 'ok';
    var n = G.navigator || {};
    if (!('serviceWorker' in n) || !('PushManager' in G) || !('Notification' in G)) return isIOS() && !standalone() ? 'ios-install' : 'none';
    if (G.Notification.permission === 'denied') return 'denied';
    return 'ok';
  }
  /** สมัครรับของเครื่องนี้ (PushSubscription / true ในโหมดซ้อม / null) · scope = โฟลเดอร์แอปทีม */
  async function device(demo, scope) {
    if (demo) { try { return G.localStorage.getItem(DEMO_PUSH) === '1' || null; } catch (e) { return null; } }
    if (support(false) !== 'ok') return null;
    var reg = await G.navigator.serviceWorker.getRegistration(scope);
    return reg ? reg.pushManager.getSubscription() : null;
  }

  G.TeamRemind = {
    open: open, mem: mem, supa: supa, today: today, addDays: addDays, iso: iso, hm: hm,
    people: people, span: span, plan: plan, when: when, syncPlan: syncPlan, syncTasks: syncTasks,
    support: support, device: device, DEF: DEF, KEY: KEY, PLAN_KEY: PLAN_KEY, TASK_KEY: TASK_KEY, DEMO_PUSH: DEMO_PUSH,
  };
})(typeof window !== 'undefined' ? window : globalThis);
