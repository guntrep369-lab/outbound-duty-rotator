/**
 * @file team-db.js — ที่เก็บข้อมูลของแอป Outbound Team
 *
 * ของจริงอยู่บน Supabase (supabase/team.sql) — ล็อกอินด้วยอีเมล + รหัสผ่าน แล้วต้องอยู่ในรายชื่อทีมถึงอ่านได้
 * โหมดซ้อม (ยังไม่ได้ตั้ง Supabase หรือ ?team=demo) เก็บในเครื่องนี้ ทำตามกฎชุดเดียวกับ SQL ทุกข้อ
 * — tests เทียบสองแบบด้วยลำดับเหตุการณ์เดียวกัน (src/data/team-db.test.js)
 *
 * ทุกคำสั่งเป็น async · ผิดกฎ / ล็อกอินไม่ได้ = throw Error ข้อความภาษาไทยพร้อมแสดงให้คนอ่าน
 *   signUp(email, pw) signIn(email, pw) signOut() session() → {uid, email} | null
 *   me() → {empty, member, request, logis} · claimHead(name) · request(name)
 *   members() requests() · approve(uid, role, emp?) reject(uid) setMember(uid, role, active, name, emp?)
 *     emp = เป็นใครในตารางกะ (name ใน roster/employees) — พนักงาน (staff) ต้องมี ชื่อในทีม = ชื่อเล่นของคนนั้น
 *     setMember emp: undefined/null = ไม่เปลี่ยน · '' = ไม่ผูก
 *   resetPw(uid) → รหัสชั่วคราว 6 ตัว (หัวหน้า · ไม่ใช่ตัวเอง / หัวหน้า) · setPassword(pw) ตั้งรหัสใหม่ของตัวเอง · pwDone()
 *   บัญชีโลจิส (คนละรายชื่อกับทีม เห็นเฉพาะเมนูที่ติ๊กให้): logisList() → [{user_id, email, name, menus, active, pw_temp, at, by}]
 *     logisSet(uid, name, menus, active) รับคำขอ / แก้ · logisDrop(uid) เอาออก · resetPw / pwDone ใช้ร่วมกับคนในทีม · me().logis = {name, menus, active, pw_temp}
 *   staff = พนักงาน: เห็นแถวสมาชิกของตัวเอง · ไม่เห็น KPI / งานหัวหน้า (hidden) · บันทึกได้แค่สมุดกะ OT OS ที่มาจริง (staffKey)
 *     ชื่อคนบันทึกเป็นชื่อบัญชีเสมอ · ลบรายการสมุดกะได้เฉพาะที่ตัวเองบันทึก
 *   kvGet([k…]) → [{k, v, rev, at, by}] เฉพาะก้อนที่ขอ · kvSince(rev) → [{k, v, rev, at, by}] ใหม่กว่า rev · kvSave([{k, v, base}], by) → {revs, rev} | {conflict:[…]}
 *   onChange(fn(row)) → หยุดฟัง
 *     ก้อน skill/… (พาสปอร์ตทักษะ public/team/skill/) และ kpi/… (KPI ทีม public/team/kpi/ · พนักงานไม่เห็น) กับ daily/… (ผู้รับอีเมลสรุป public/team/daily/) บันทึกได้เฉพาะหัวหน้า
 *   shareSet(kind, token) หัวหน้าตั้งรหัสหน้า HR / Logis / สคริปต์สำรอง / ลิงก์น้อง ('hr' | 'logis' | 'backup' | 'skill', ว่าง = ปิด)
 *   shareState() → {hr, logis, backup, skill} ใคร ตั้งเมื่อไร ใช้ล่าสุดเมื่อไร (used) · backup มี n = ก้อนของครั้งล่าสุด
 *   shareCheck(kind, token) → true | throw — รหัสนี้เปิดหน้านั้นได้ไหม (ปุ่ม 🔗 เช็คก่อนคัดลอกลิงก์ · ไม่นับเป็นการเปิดลิงก์)
 *   backup(token) → {kind:'outbound-team-backup', v, made, rows:[{k, v, rev, at, by}]} ทุกก้อน — ที่สคริปต์สำรองเรียก (team-backup.gs)
 *   skillShare(token) → {app:'skill', at, people, cfg, log} — หน้าน้อง (skill/view.html) แบบ team_share_skill ไม่ต้องล็อกอิน
 *   ของจริงเท่านั้น: rpc(ชื่อฟังก์ชัน, args) · onTables([ตาราง…], fn) — ใช้โดยคลังของใช้ (store/store-db.js มีโหมดซ้อมของตัวเอง)
 *   ของจริงเท่านั้น: storage = ที่เก็บไฟล์ของ Supabase (ส่งมอบด่วน pickup/pickup-db.js · bucket 'pickup' · โหมดซ้อมเก็บในเครื่องเอง)
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamDB
 */
(function (G) {
  'use strict';

  var ROLES = ['head', 'lead', 'staff', 'viewer'];
  var ROLE_LABEL = { head: 'หัวหน้า', lead: 'หัวหน้ากะ', staff: 'พนักงาน', viewer: 'ดูอย่างเดียว' };
  /** เมนูของบัญชีโลจิส ตามลำดับที่ขึ้น (check ใน team_logis) */
  var LOGIS = [{ ids: ['stat'], label: 'ดูออเดอร์' }, { ids: ['send'], label: 'วางไฟล์' }, { ids: ['tag', 'truck'], label: 'พิมพ์ใบ' }, { ids: ['tell'], label: 'เลื่อน / ยกเลิก' }, { ids: ['clip'], label: 'ขอคลิป' }, { ids: ['pick'], label: 'ออกใบหยิบ' }];      // ช่องติ๊กของหัวหน้า → สิทธิ์ที่เก็บในฐาน
  var LOGIS_IDS = ['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick'];
  /** ก้อนที่พนักงานบันทึกได้ / ไม่เห็น — ตรงกับ team_staff_key / team_staff_hidden ใน SQL */
  function staffKey(k) { return /^roster\/(shiftLog|ot|osExtra)\/[0-9]{4}-[0-9]{2}$/.test(String(k)); }
  function hidden(k) { k = String(k); return k.indexOf('kpi/') === 0 || k.indexOf('roster/kpiData/') === 0 || k === 'roster/headTasks' || k.indexOf('roster/headDone/') === 0; }
  var KEY_RE = /^[a-z][a-z0-9_-]*(\/[A-Za-z0-9_.:-]+)*$/;
  var DEMO_KEY = 'wms:team:demo';

  function fail(msg) { var e = new Error(msg); e.team = true; return e; }
  /**
   * team_private.kv_stamp — ก้อน roster/shiftLog/…: รายการใหม่ที่ส่ง acc มา = ชื่อในตารางกะของบัญชีนี้ + sat เวลาเซิร์ฟเวอร์
   * รายการเดิมเก็บ acc / sat เดิมเสมอ · หัวหน้าส่งอะไรมาเก็บตามนั้น (แต้มลงข้อมูล skill/pts.js) · nv = ค่าใหม่ทั้งก้อน · ov = ค่าเดิม
   */
  function stamp(nv, ov, role, emp, ms) {
    if (!nv || typeof nv !== 'object' || Array.isArray(nv)) return nv;
    var old = ov && typeof ov === 'object' && !Array.isArray(ov) ? ov : {}, isO = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); };
    Object.keys(nv).forEach(function (id) {
      var e = nv[id], o = old[id];
      if (!isO(e)) return;
      if (isO(o)) {
        if (JSON.stringify(e.acc) === JSON.stringify(o.acc) && JSON.stringify(e.sat) === JSON.stringify(o.sat)) return;
        e = Object.assign({}, e); delete e.acc; delete e.sat;
        if (o.acc != null) e.acc = o.acc;
        if (o.sat != null) e.sat = o.sat;
        nv[id] = e;
      } else if (role !== 'head' && ('acc' in e || 'sat' in e)) {
        var a = typeof e.acc === 'string' ? e.acc : e.acc == null ? '' : String(e.acc);
        e = Object.assign({}, e); delete e.acc; delete e.sat;
        if (a && emp) { e.acc = emp; e.sat = ms; }
        nv[id] = e;
      }
    });
    return nv;
  }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function now() { return new Date().toISOString(); }
  function trim60(s) { return String(s == null ? '' : s).trim().slice(0, 60); }
  var SHARE_OFF = { hr: 'ยังไม่ได้เปิดหน้า HR — หัวหน้าตั้งรหัส HR ในแอปทีม', logis: 'ยังไม่ได้เปิดหน้าดูของ Logis — หัวหน้าตั้งรหัส Logis ในแอปทีม',
    skill: 'ยังไม่ได้เปิดลิงก์พาสปอร์ตทักษะ — หัวหน้าตั้งรหัสในแอปทีม' };
  var SHARE_BAD = { hr: 'รหัส HR ไม่ถูกต้อง', logis: 'รหัสดูไม่ถูกต้อง', skill: 'รหัสไม่ถูกต้อง' };
  var SHARE_KINDS = ['hr', 'logis', 'backup', 'skill'];
  var SKILL_FIELDS = ['d', 'at', 'p', 't', 's', 'lv', 'pts', 'm', 'ref', 'why'];
  var BACKUP_OFF = 'ยังไม่ได้เปิดการสำรอง — หัวหน้ากด "สร้างรหัส" ในแอปทีม (ตั้งค่า)';
  var BACKUP_BAD = 'รหัสสำรองไม่ถูกต้อง — สร้างรหัสใหม่ในแอปทีมแล้ววางในสคริปต์';
  var BACKUP_KIND = 'outbound-team-backup';
  /** sha256 เป็นเลขฐาน 16 — แบบเดียวกับ team_hash ใน SQL */
  async function sha(s) {
    var c = G.crypto && G.crypto.subtle;
    if (!c) throw fail('เบราว์เซอร์นี้ทำรหัสไม่ได้ — เปิดหน้านี้ผ่าน https');
    var b = new Uint8Array(await c.digest('SHA-256', new TextEncoder().encode(s)));
    return Array.prototype.map.call(b, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  }

  /** ข้อความจาก Supabase (อังกฤษ) → ภาษาไทยที่คนในทีมอ่านแล้วรู้ว่าต้องทำอะไร */
  function thai(e) {
    var m = String((e && (e.message || e.error_description || e.msg)) || e || '');
    if (/[฀-๿]/.test(m)) return m;                       // ข้อความจาก SQL เป็นไทยอยู่แล้ว
    if (/invalid login credentials/i.test(m)) return 'อีเมลหรือรหัสผ่านไม่ถูก';
    if (/already registered|already been registered|user already exists/i.test(m)) return 'อีเมลนี้สมัครแล้ว — กด "เข้าสู่ระบบ" แทน';
    if (/password.*(at least|should be|characters)/i.test(m)) return 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัว';
    if (/email.*(invalid|valid)|invalid.*email/i.test(m)) return 'รูปแบบอีเมลไม่ถูก';
    if (/email not confirmed/i.test(m)) return 'อีเมลนี้ยังไม่ได้ยืนยัน — หัวหน้าต้องปิด "Confirm email" ใน Supabase (คู่มือข้อ 4)';
    if (/check constraint|team_kv_k_check/i.test(m)) return 'ชื่อก้อนข้อมูลไม่ถูกต้อง';
    if (/different from the old password/i.test(m)) return 'รหัสใหม่ต้องไม่ซ้ำกับรหัสเดิม';
    if (/rate limit|too many/i.test(m)) return 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่';
    if (/failed to fetch|network|load failed|fetch/i.test(m)) return 'ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง';
    if (/jwt|not authenticated|auth session missing/i.test(m)) return 'หมดเวลาล็อกอิน — ล็อกอินใหม่';
    return m || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง';
  }

  /** รหัสรูปประจำตัวที่ใช้ได้ — อย่างอื่น = '' (ค่าในบัญชีเจ้าตัวแก้เองได้ ไม่เอาไปต่อเป็นที่อยู่รูปตรง ๆ) */
  function avatarId(v) { return typeof v === 'string' && /^av-(0[1-9]|1[0-6])$/.test(v) ? v : ''; }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ supabase/team.sql ══ */
  function mem(store, key) {
    key = key || DEMO_KEY;
    var S = load(), me = null, subs = [];
    function load() {
      try { var s = JSON.parse((store && store.getItem(key)) || 'null'); if (s && s.users) { s.logis = s.logis || {}; return s; } } catch (e) {}
      return { users: {}, members: {}, requests: {}, logis: {}, kv: {}, log: [], rev: 0, session: null, share: {} };
    }
    function keep() { try { if (store) store.setItem(key, JSON.stringify(S)); } catch (e) {} }
    me = S.session;
    function uid() { if (!me) throw fail('ยังไม่ได้ล็อกอิน'); return me.uid; }
    function role() { var m = me && S.members[me.uid]; return m && m.active ? m.role : null; }
    function needHead() {
      var m = me && S.members[me.uid];
      if (!m || !m.active || m.role !== 'head') throw fail('เฉพาะหัวหน้า');
      return m.name || 'หัวหน้า';
    }
    function keepHead(next) {
      var any = Object.keys(next).length, head = Object.keys(next).some(function (k) { return next[k].role === 'head' && next[k].active; });
      if (any && !head) throw fail('ต้องเหลือหัวหน้าที่ใช้งานอยู่อย่างน้อย 1 คน');
    }
    function checkRole(r) { if (ROLES.indexOf(r) < 0) throw fail('สิทธิ์ไม่ถูกต้อง'); }
    /** team_emp_label — ชื่อเล่นของคนนั้นในตารางกะ (ไม่มี = ชื่อ) · ไม่พบ = null */
    function label(emp) {
      var l = S.kv['roster/employees'], p = (l && Array.isArray(l.v) ? l.v : []).filter(function (x) { return x && x.name === emp; })[0];
      return p ? String(p.nick || p.name).slice(0, 60) : null;
    }
    function empTaken(e, u) { return Object.keys(S.members).some(function (k) { var m = S.members[k]; return k !== u && m.active && m.emp === e; }); }
    function visible(k) { return role() !== 'staff' || !hidden(k); }
    var api = {
      mode: 'demo',
      signUp: async function (email, pw) {
        email = String(email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('รูปแบบอีเมลไม่ถูก');
        if (String(pw || '').length < 6) throw fail('รหัสผ่านต้องยาวอย่างน้อย 6 ตัว');
        if (S.users[email]) throw fail('อีเมลนี้สมัครแล้ว — กด "เข้าสู่ระบบ" แทน');
        var id = 'demo-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        S.users[email] = { uid: id, pw: String(pw) };
        me = S.session = { uid: id, email: email }; keep();
        return clone(me);
      },
      signIn: async function (email, pw) {
        email = String(email || '').trim().toLowerCase();
        var u = S.users[email];
        if (!u || u.pw !== String(pw || '')) throw fail('อีเมลหรือรหัสผ่านไม่ถูก');
        me = S.session = { uid: u.uid, email: email }; if (avatarId(u.avatar)) me.avatar = u.avatar; keep();
        return clone(me);
      },
      signOut: async function () { me = S.session = null; keep(); },
      setAvatar: async function (id) {
        uid(); id = avatarId(id);
        if (id) me.avatar = id; else delete me.avatar;
        var u = S.users[me.email]; if (u) { if (id) u.avatar = id; else delete u.avatar; }
        S.session = me; keep(); return id;
      },
      session: async function () { return clone(me); },
      token: async function () { return 'demo'; },
      me: async function () {
        if (!me) throw fail('ยังไม่ได้ล็อกอิน');
        var g = S.logis[me.uid];
        return { empty: !Object.keys(S.members).length, member: clone(S.members[me.uid]) || null, request: clone(S.requests[me.uid]) || null,
          logis: g ? { name: g.name, menus: g.menus.slice(), active: g.active, pw_temp: g.pw_temp } : null };
      },
      claimHead: async function (name) {
        var id = uid();
        if (Object.keys(S.members).length) throw fail('ทีมนี้มีหัวหน้าแล้ว — ขอเข้าทีมแทน');
        S.members[id] = { user_id: id, email: me.email, name: trim60(name), role: 'head', active: true, at: now(), by: 'คนแรก', emp: null, pw_temp: false };
        delete S.requests[id]; keep();
      },
      request: async function (name) {
        var id = uid();
        if (S.members[id]) throw fail('บัญชีนี้อยู่ในทีมแล้ว');
        if (S.logis[id]) throw fail('บัญชีนี้เป็นบัญชีโลจิส');
        if (!trim60(name)) throw fail('ใส่ชื่อก่อน');
        S.requests[id] = { user_id: id, email: me.email, name: trim60(name), at: now() }; keep();
      },
      members: async function () {
        uid();
        if (!role()) return [];
        return Object.keys(S.members).filter(function (k) { return role() !== 'staff' || k === me.uid; }).map(function (k) { return clone(S.members[k]); });
      },
      requests: async function () {
        var id = uid(), head = role() === 'head';
        return Object.keys(S.requests).filter(function (k) { return head || k === id; }).map(function (k) { return clone(S.requests[k]); });
      },
      approve: async function (u, r, emp) {
        var who = needHead(); checkRole(r);
        var q = S.requests[u], e = String(emp == null ? '' : emp).trim() || null, nm;
        if (!q) throw fail('ไม่พบคำขอนี้');
        if (r === 'staff' && !e) throw fail('พนักงานต้องเลือกว่าเป็นใครในตารางกะ');
        nm = q.name;
        if (e) {
          nm = label(e);
          if (nm === null) throw fail('ไม่พบชื่อนี้ในตารางกะ');
          if (empTaken(e, u)) throw fail('คนนี้มีบัญชีในทีมแล้ว — ปิดบัญชีเดิมก่อน');
        }
        S.members[u] = { user_id: u, email: q.email, name: nm, role: r, active: true, at: now(), by: who, emp: e, pw_temp: false };
        delete S.requests[u]; keep();
      },
      reject: async function (u) { needHead(); delete S.requests[u]; keep(); },
      setMember: async function (u, r, active, name, emp) {
        var who = needHead(); checkRole(r);
        if (!S.members[u]) throw fail('ไม่พบคนนี้ในทีม');
        var next = clone(S.members), m = next[u];
        var e = emp == null ? (m.emp || null) : (String(emp).trim() || null);
        if (r === 'staff' && !e) throw fail('พนักงานต้องเลือกว่าเป็นใครในตารางกะ');
        var nm = trim60(name) || m.name;
        if (e) {
          nm = label(e); if (nm === null && e === m.emp) nm = m.name;
          if (nm === null) throw fail('ไม่พบชื่อนี้ในตารางกะ');
          if (active && empTaken(e, u)) throw fail('คนนี้มีบัญชีในทีมแล้ว — ปิดบัญชีเดิมก่อน');
        }
        m.role = r; m.active = !!active; m.name = nm; m.emp = e; m.at = now(); m.by = who;
        keepHead(next);
        S.members = next; keep();
      },
      resetPw: async function (u) {
        var who = needHead(), m = S.members[u] || S.logis[u];
        if (!m) throw fail('ไม่พบคนนี้ในทีม');
        if (u === me.uid) throw fail('รีเซ็ตรหัสของตัวเองไม่ได้');
        if (m.role === 'head') throw fail('รีเซ็ตรหัสหัวหน้าไม่ได้');
        var code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
        Object.keys(S.users).forEach(function (em) { if (S.users[em].uid === u) S.users[em].pw = code; });
        m.pw_temp = true; m.at = now(); m.by = who; keep();
        return code;
      },
      setPassword: async function (pw) {
        uid();
        if (String(pw || '').length < 6) throw fail('รหัสผ่านต้องยาวอย่างน้อย 6 ตัว');
        S.users[me.email].pw = String(pw); keep();
      },
      pwDone: async function () { var m = S.members[uid()] || S.logis[uid()]; if (m) { m.pw_temp = false; keep(); } },
      logisList: async function () {
        needHead();
        return Object.keys(S.logis).map(function (k) { return clone(S.logis[k]); }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : a.email < b.email ? -1 : 1; });
      },
      logisSet: async function (u, name, menus, active) {
        var who = needHead(), nm = String(name == null ? '' : name).trim().slice(0, 40), ids = LOGIS_IDS;
        if (S.members[u]) throw fail('บัญชีนี้อยู่ในทีมแล้ว');
        if ((menus || []).some(function (x) { return ids.indexOf(x) < 0; })) throw fail('เมนูไม่ถูกต้อง');
        var g = S.logis[u], q = S.requests[u], m = ids.filter(function (x) { return (menus || []).indexOf(x) >= 0; });
        if (g) { g.name = nm || g.name; g.menus = m; if (active != null) g.active = !!active; g.at = now(); g.by = who; keep(); return; }
        if (!q) throw fail('ไม่พบคำขอนี้');
        S.logis[u] = { user_id: u, email: q.email, name: nm || q.name.slice(0, 40), menus: m, active: active == null ? true : !!active, pw_temp: false, at: now(), by: who };
        delete S.requests[u]; keep();
      },
      logisDrop: async function (u) { needHead(); delete S.logis[u]; keep(); },
      kvGet: async function (keys) {
        uid();
        if (!role()) return [];
        return (Array.isArray(keys) ? keys : []).filter(function (k) { return S.kv[k] && visible(k); }).sort().map(function (k) { return clone(S.kv[k]); });
      },
      kvSince: async function (rev) {
        uid();
        if (!role()) return [];
        return Object.keys(S.kv).map(function (k) { return S.kv[k]; }).filter(function (x) { return x.rev > (rev || 0) && visible(x.k); })
          .sort(function (a, b) { return a.rev - b.rev; }).map(clone);
      },
      kvSave: async function (items, by) {
        uid();
        var r = role();
        if (!r || (r !== 'head' && r !== 'lead' && r !== 'staff')) throw fail('ไม่มีสิทธิ์บันทึก');
        if (!Array.isArray(items) || !items.length) throw fail('ไม่มีอะไรให้บันทึก');
        if (items.length > 50) throw fail('ส่งทีละไม่เกิน 50 ก้อน');
        if (r === 'staff') {
          if (items.some(function (it) { var v = it && it.v; return !staffKey(it && it.k) || !v || typeof v !== 'object' || Array.isArray(v); })) throw fail('พนักงานบันทึกได้เฉพาะสมุดกะ (ออเดอร์ติดปัญหา ปิดกะ OT)');
          by = S.members[me.uid].name || '';
        }
        if (r !== 'head' && items.some(function (it) { return /^skill\//.test(String(it && it.k)); })) throw fail('เฉพาะหัวหน้าบันทึกพาสปอร์ตทักษะได้');
        if (r !== 'head' && items.some(function (it) { return /^kpi\//.test(String(it && it.k)); })) throw fail('เฉพาะหัวหน้าบันทึกหน้า KPI ทีมได้');
        if (r !== 'head' && items.some(function (it) { return /^daily\//.test(String(it && it.k)); })) throw fail('เฉพาะหัวหน้าตั้งค่าอีเมลสรุปได้');
        items.forEach(function (it) { if (typeof it.k !== 'string' || it.k.length > 120 || !KEY_RE.test(it.k)) throw fail('ชื่อก้อนข้อมูลไม่ถูกต้อง'); });
        var bad = items.filter(function (it) { var c = S.kv[it.k]; return c ? c.rev !== (it.base || 0) : (it.base || 0) !== 0; })
          .map(function (it) { return clone(S.kv[it.k]) || { k: it.k, v: null, rev: 0 }; });
        if (bad.length) return { conflict: bad };
        if (r === 'staff') {
          var mine = S.members[me.uid].name || '';
          items.forEach(function (it) {
            var c = S.kv[it.k];
            if (!/^roster\/shiftLog\//.test(it.k) || !c || !c.v || typeof c.v !== 'object' || Array.isArray(c.v)) return;
            Object.keys(c.v).forEach(function (id) {
              if (!Object.prototype.hasOwnProperty.call(it.v, id) && String((c.v[id] && c.v[id].by) || '') !== mine) throw fail('ลบได้เฉพาะรายการที่คุณบันทึกเอง — ให้หัวหน้าลบให้');
            });
          });
        }
        var who = trim60(by) || (S.members[me.uid].name || ''), revs = {}, rows = [], mm = S.members[me.uid];
        items.forEach(function (it) {
          var row = { k: it.k, v: it.v === undefined ? null : clone(it.v), rev: ++S.rev, at: now(), by: who };
          if (/^roster\/shiftLog\//.test(it.k)) row.v = stamp(row.v, S.kv[it.k] && S.kv[it.k].v, r, mm.emp || '', Date.now());
          S.kv[it.k] = row; revs[it.k] = row.rev; rows.push(row);
          S.log.push({ k: it.k, rev: row.rev, uid: me.uid, by: who, at: row.at });
        });
        if (S.log.length > 5000) S.log = S.log.slice(-5000);
        keep();
        rows.forEach(function (row) { subs.forEach(function (fn) { try { fn(clone(row)); } catch (e) {} }); });
        return { revs: revs, rev: S.rev };
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      shareSet: async function (kind, token) {
        var who = needHead();
        if (SHARE_KINDS.indexOf(kind) < 0) throw fail('ไม่รู้จักหน้านี้');
        var tok = String(token == null ? '' : token).trim(), sh = S.share = S.share || {};
        if (!tok) { delete sh[kind]; keep(); return; }
        if (kind === 'backup' && tok.length < 24) throw fail('รหัสสำรองต้องยาวอย่างน้อย 24 ตัว — กดสร้างรหัสในแอปทีม');
        if (tok.length < 8) throw fail('รหัสต้องยาวอย่างน้อย 8 ตัว');
        var h = await sha(tok);
        var other = SHARE_KINDS.filter(function (k) { return k !== kind && sh[k] && sh[k].hash === h; })[0];
        if (other) throw fail(kind === 'backup' || other === 'backup' ? 'รหัสสำรองต้องไม่ซ้ำกับรหัสหน้า HR / Logis'
          : kind === 'skill' || other === 'skill' ? 'รหัสลิงก์น้องต้องไม่ซ้ำกับรหัสหน้าอื่น' : 'รหัส HR กับรหัส Logis ต้องไม่ซ้ำกัน');
        sh[kind] = { hash: h, at: now(), by: who }; keep();      // รหัสใหม่ = ยังไม่มีใครใช้
      },
      shareState: async function () {
        needHead();
        var sh = S.share || {};
        function o(x) { return x ? { at: x.at, by: x.by, used: x.used || null } : null; }
        var b = o(sh.backup);
        if (b) b.n = sh.backup.n == null ? null : sh.backup.n;
        return { hr: o(sh.hr), logis: o(sh.logis), backup: b, skill: o(sh.skill) };
      },
      backup: async function (token) {
        var x = (S.share || {}).backup;
        if (!x) throw fail(BACKUP_OFF);
        if ((await sha(String(token == null ? '' : token).trim())) !== x.hash) throw fail(BACKUP_BAD);
        var rows = Object.keys(S.kv).sort().map(function (k) { var r = S.kv[k]; return { k: r.k, v: clone(r.v), rev: r.rev, at: r.at, by: r.by }; });
        x.used = now(); x.n = rows.length; keep();
        return { kind: BACKUP_KIND, v: 1, made: x.used, rows: rows };
      },
      /** team_share_skill — ชื่อ + ชื่อเล่นพนักงาน · ตั้งค่า · สมุดแต้มที่ไม่ถูกยกเลิก (ไม่มี by) */
      skillShare: async function (token) {
        var x = (S.share || {}).skill;
        if (!x) throw fail(SHARE_OFF.skill);
        if ((await sha(String(token == null ? '' : token).trim())) !== x.hash) throw fail(SHARE_BAD.skill);
        x.used = now(); keep();
        var emp = S.kv['roster/employees'], at = 0, log = {};
        Object.keys(S.kv).forEach(function (k) {
          if (!/^skill\//.test(k)) return;
          var t = Date.parse(S.kv[k].at); if (t > at) at = t;
          var v = S.kv[k].v;
          if (!/^skill\/log\//.test(k) || !v || typeof v !== 'object' || Array.isArray(v)) return;
          Object.keys(v).forEach(function (id) {
            var e = v[id];
            if (!e || typeof e !== 'object' || Array.isArray(e) || Object.prototype.hasOwnProperty.call(e, 'void')) return;
            var o = {};
            SKILL_FIELDS.forEach(function (f) { if (Object.prototype.hasOwnProperty.call(e, f)) o[f] = clone(e[f]); });
            log[id] = o;
          });
        });
        return {
          app: 'skill', at: at,
          people: (emp && Array.isArray(emp.v) ? emp.v : []).filter(function (p) { return p && typeof p === 'object' && !Array.isArray(p); })
            .map(function (p) { var o = {}; ['name', 'nick'].forEach(function (f) { if (Object.prototype.hasOwnProperty.call(p, f)) o[f] = clone(p[f]); }); return o; }),
          cfg: S.kv['skill/cfg'] ? clone(S.kv['skill/cfg'].v) : null,
          log: log,
        };
      },
      shareCheck: async function (kind, token) {
        var x = (S.share || {})[kind];
        if (!SHARE_OFF[kind]) throw fail('ไม่รู้จักหน้านี้');
        if (!x) throw fail(SHARE_OFF[kind]);
        if ((await sha(String(token == null ? '' : token).trim())) !== x.hash) throw fail(SHARE_BAD[kind]);
        return true;
      },
      /** เทสต์ / โหมดซ้อม: ล้างทั้งหมด */
      reset: function () { S = { users: {}, members: {}, requests: {}, logis: {}, kv: {}, log: [], rev: 0, session: null, share: {} }; me = null; keep(); },
    };
    return api;
  }

  /* ══ ของจริง — Supabase (supabase-js โหลดจาก CDN เป็น window.supabase) ══ */
  function supa(c) {
    async function rpc(name, args) {
      var r = await c.rpc(name, args || {});
      // code = รหัสที่ฐานข้อมูลตอบ (P0001 …) · ว่าง = เน็ตหลุด ไม่รู้ว่าลงแล้วหรือยัง — คลังของใช้ใช้กันเบิกซ้ำ
      if (r.error) { var e = fail(thai(r.error)); e.code = String(r.error.code || ''); throw e; }
      return r.data;
    }
    async function rows(q) { var r = await q; if (r.error) throw fail(thai(r.error)); return r.data || []; }
    function sess(s) {
      if (!s || !s.user) return null;
      var o = { uid: s.user.id, email: s.user.email || '' }, a = avatarId((s.user.user_metadata || {}).avatar);
      if (a) o.avatar = a;
      return o;
    }
    return {
      mode: 'live',
      signUp: async function (email, pw) {
        var r = await c.auth.signUp({ email: String(email || '').trim(), password: String(pw || '') });
        if (r.error) throw fail(thai(r.error));
        if (!r.data.session) throw fail('สมัครแล้ว แต่ Supabase ยังเปิด "Confirm email" อยู่ — หัวหน้าต้องปิดก่อน (คู่มือข้อ 4) แล้วกดเข้าสู่ระบบ');
        return sess(r.data.session);
      },
      signIn: async function (email, pw) {
        var r = await c.auth.signInWithPassword({ email: String(email || '').trim(), password: String(pw || '') });
        if (r.error) throw fail(thai(r.error));
        return sess(r.data.session);
      },
      signOut: async function () { await c.auth.signOut(); },
      /** รูปประจำตัว (av-01 … av-16 · '' = น้องกล่องเดิม) — เก็บกับบัญชีของคนนั้น เปลี่ยนเครื่องก็ตามไป · คนอื่นไม่เห็น */
      setAvatar: async function (id) {
        id = avatarId(id);
        var r = await c.auth.updateUser({ data: { avatar: id || null } });
        if (r.error) throw fail(thai(r.error));
        return id;
      },
      /** strict: ต่ออายุล็อกอินไม่ได้เพราะเน็ตหลุด = โยนว่าเน็ตหลุด ไม่ใช่ตอบว่ายังไม่ล็อกอิน (team-gate.js) */
      session: async function (strict) {
        var r = await c.auth.getSession(), s = sess(r.data && r.data.session);
        if (!s && strict && r.error && r.error.name === 'AuthRetryableFetchError') throw fail('ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง');
        return s;
      },
      /** บัตรผ่านของคนที่ล็อกอินอยู่ (อายุไม่เกิน 1 ชม.) — ส่งให้สคริปต์ส่งเมลเอาไปถามฐานว่าเป็นคนในทีมจริงไหม (daily/daily-send.js) */
      token: async function () {
        var r = await c.auth.getSession(), s = r.data && r.data.session;
        if (!s || !s.access_token) throw fail('ล็อกอินหมดอายุ รีเฟรชหน้านี้แล้วลองใหม่');
        return s.access_token;
      },
      me: function () { return rpc('team_me'); },
      claimHead: function (name) { return rpc('team_claim_first_head', { p_name: name }); },
      request: function (name) { return rpc('team_request', { p_name: name }); },
      members: function () { return rows(c.from('team_members').select('*').order('at')); },
      requests: function () { return rows(c.from('team_requests').select('*').order('at')); },
      approve: function (u, r, e) { return rpc('team_approve', { p_user: u, p_role: r, p_emp: e == null ? null : String(e) }); },
      reject: function (u) { return rpc('team_reject', { p_user: u }); },
      setMember: function (u, r, a, n, e) { return rpc('team_set_member', { p_user: u, p_role: r, p_active: !!a, p_name: n || '', p_emp: e == null ? null : String(e) }); },
      resetPw: function (u) { return rpc('team_reset_pw', { p_user: u }); },
      setPassword: async function (pw) {
        if (String(pw || '').length < 6) throw fail('รหัสผ่านต้องยาวอย่างน้อย 6 ตัว');
        var r = await c.auth.updateUser({ password: String(pw) });
        if (r.error) throw fail(thai(r.error));
      },
      pwDone: function () { return rpc('team_pw_done'); },
      logisList: function () { return rpc('team_logis_list'); },
      logisSet: function (u, n, m, a) { return rpc('team_logis_set', { p_user: u, p_name: n || '', p_menus: m || [], p_active: a == null ? null : !!a }); },
      logisDrop: function (u) { return rpc('team_logis_drop', { p_user: u }); },
      kvGet: function (keys) { return rows(c.from('team_kv').select('*').in('k', Array.isArray(keys) ? keys : []).order('k')); },
      kvSince: function (rev) { return rows(c.from('team_kv').select('*').gt('rev', rev || 0).order('rev')); },
      kvSave: function (items, by) { return rpc('kv_save', { p_items: items, p_by: by || '' }); },
      onChange: function (fn) {
        var ch = c.channel('team-kv').on('postgres_changes', { event: '*', schema: 'public', table: 'team_kv' },
          function (p) { if (p && p.new && p.new.k) fn(p.new); }).subscribe();
        return function () { c.removeChannel(ch); };
      },
      shareSet: function (kind, token) { return rpc('team_set_share', { p_kind: kind, p_token: token == null ? '' : String(token) }); },
      shareState: function () { return rpc('team_share_state'); },
      shareCheck: async function (kind, token) {
        if (!SHARE_OFF[kind]) throw fail('ไม่รู้จักหน้านี้');
        await rpc('team_share_' + kind, { p_token: token == null ? '' : String(token) });
        return true;
      },
      skillShare: function (token) { return rpc('team_share_skill', { p_token: token == null ? '' : String(token) }); },
      backup: function (token) { return rpc('team_backup', { p_token: token == null ? '' : String(token) }); },
      /** ค่าตั้งของยิงตรวจอย่างเดียว {conf, rev} ไม่ดึงใบงานทั้งคลัง (หน้าตั้งค่า setup/) */
      scanState: function () { return rows(c.from('scan_state').select('conf,rev')).then(function (r) { return r[0] || { conf: {}, rev: 0 }; }); },
      /** เรียกฟังก์ชันใน SQL ตรง ๆ (คลังของใช้ — public/team/store/store-db.js) */
      rpc: rpc,
      /** ที่เก็บไฟล์ (รูปส่งมอบด่วน — public/team/pickup/pickup-db.js) · ใช้บัญชีที่ล็อกอินอยู่ สิทธิ์ตาม RLS ของ storage.objects */
      storage: c.storage,
      /** ฟังตารางอื่นของทีม (เช่น store_*) มีแถวเปลี่ยน = fn(ชื่อตาราง) · คืนตัวหยุดฟัง */
      onTables: function (tables, fn) {
        var ch = c.channel('team-' + tables.join('-'));
        tables.forEach(function (t) { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, function () { fn(t); }); });
        ch.subscribe();
        return function () { c.removeChannel(ch); };
      },
    };
  }

  var SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  var _sdk = null;
  function sdk() {
    if (G.supabase && G.supabase.createClient) return Promise.resolve(G.supabase);
    if (!_sdk) _sdk = new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = SDK; s.crossOrigin = 'anonymous';
      s.onload = function () { G.supabase ? ok(G.supabase) : bad(fail('โหลดตัวเชื่อม Supabase ไม่ได้')); };
      s.onerror = function () { _sdk = null; bad(fail('โหลดตัวเชื่อม Supabase ไม่ได้ — เช็คเน็ตแล้วลองใหม่')); };
      document.head.appendChild(s);
    });
    return _sdk;
  }

  /** ตั้งค่าครบไหม — URL ของ Supabase กับ anon key (ค่าที่ใส่ในหน้าเว็บได้ ไม่ใช่ความลับ) */
  function configured(cfg) {
    return !!(cfg && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url || '') && /^eyJ|^sb_publishable_/.test(cfg.anonKey || ''));
  }
  /** โหมดของหน้านี้: ?team=demo บังคับซ้อม · ตั้งค่าครบ = live · ยังไม่ตั้ง = demo */
  function pickMode(cfg, search) {
    if (/[?&]team=demo\b/.test(search || '')) return 'demo';
    return configured(cfg) ? 'live' : 'demo';
  }
  async function open(cfg, opt) {
    opt = opt || {};
    var mode = pickMode(cfg, opt.search !== undefined ? opt.search : (G.location && G.location.search));
    if (mode === 'demo') return mem(opt.store !== undefined ? opt.store : G.localStorage);
    var S = await sdk();
    return supa(S.createClient(cfg.url.replace(/\/$/, ''), cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'wms:team:auth' } }));
  }

  G.TeamDB = { open: open, mem: mem, supa: supa, thai: thai, configured: configured, pickMode: pickMode,
    ROLES: ROLES, ROLE_LABEL: ROLE_LABEL, LOGIS: LOGIS, LOGIS_IDS: LOGIS_IDS, KEY_RE: KEY_RE, SDK: SDK, BACKUP_KIND: BACKUP_KIND, staffKey: staffKey, hidden: hidden, stamp: stamp };
})(typeof window !== 'undefined' ? window : globalThis);
