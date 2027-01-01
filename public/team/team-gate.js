/**
 * @file team-gate.js — หน้าในแอปทีม (ตารางกะ สมุดกะ) เปิดได้เฉพาะสมาชิกทีมที่ใช้งานอยู่
 *
 * หน้าอยู่ในโฟลเดอร์ของแอปทีม (team/roster/ team/shiftlog/) โหลดใน <head> ต่อจาก team-shell.js + team-config.js + team-db.js:
 *   <script src="../team-gate.js" data-page="roster"></script>
 * ลิงก์ทุกตัว (หน้าแรกแอปทีม เมนู โลโก้) คิดจากที่อยู่ของไฟล์นี้เอง หน้าอยู่ลึกแค่ไหนก็ถูก
 * ปิดเนื้อหาไว้จนรู้ว่าเป็นใคร · เมนูข้างแบบ WMS (team-shell.js ลงใน <div data-team-bar>) ขึ้นก่อนเลย
 * ด้วยชื่อที่จำไว้ในเครื่อง เปลี่ยนหน้าแล้วเมนูไม่หาย แล้ววาดใหม่เมื่อเช็คบัญชีเสร็จ
 *   ยังไม่ล็อกอิน / ยังไม่อยู่ในทีม / ถูกปิดใช้งาน / ต้องตั้งรหัสใหม่ (pw_temp) → ไปหน้าแอปทีม (team/?next=roster) แล้วกลับมาเอง
 *   ใส่ data-quick บนแท็กสคริปต์ = หน้าที่ต้องเปิดได้ตอนไม่มีเน็ต (ยิงตรวจ): รอเช็คบัญชีไม่เกิน 3 วิ แล้วเปิดด้วยสิทธิ์ที่จำไว้ เช็คต่อทีหลัง
 *   เน็ตหลุด แต่เครื่องนี้เคยเข้าด้วยบัญชีนี้ → เปิดได้ด้วยสิทธิ์ที่จำไว้ แก้แล้วเก็บในเครื่อง ส่งขึ้นทีหลัง
 * บัญชีโลจิส (อยู่นอกทีม · หัวหน้าติ๊กเมนูให้): เปิดได้แค่หน้าใน LOGIS_PAGES ตามสิทธิ์ที่ได้ หน้าอื่นพากลับไปหน้าแรกของเขา
 * การกันจริงอยู่ที่ฐานข้อมูล (RLS ใน supabase/team.sql) — ตัวนี้แค่ไม่เปิดหน้าให้คนที่ยังไม่ได้ล็อกอิน
 *
 * window.TeamGate
 *   ready   Promise<{db, role, member, logis}> — ได้เมื่อต่อฐานได้ (TeamSync รอตัวนี้) · logis = {name, menus} เมื่อ role เป็น 'logis'
 *   name()  ชื่อในทีมของคนนี้ (ใช้เป็น "บันทึกโดย" · พนักงาน = ชื่อเล่นในตารางกะ)   role()  head | lead | staff | viewer | logis
 *   menus() สิทธิ์ที่เปิดให้ (โลจิส: stat | send | tag | truck | tell | clip | pick)
 *   emp()   พนักงาน: ชื่อเต็มในตารางกะ (name ใน roster/employees) · คนที่ไม่ได้ผูก = ''
 *   demo()  โหมดซ้อม   q()  '?team=demo' ในโหมดซ้อมบังคับ ไว้ต่อท้ายลิงก์   signOut()
 */
(function (G) {
  'use strict';

  var CACHE = 'wms:team:me';
  var LOGIS_PAGES = { orders: ['stat', 'send', 'tag', 'truck', 'tell', 'clip'], files: ['send', 'tag'], pick: ['pick'] };   // หน้า → สิทธิ์ที่เปิดหน้านี้ได้ (มีข้อใดข้อหนึ่ง)
  var doc = G.document, html = doc.documentElement;
  var script = doc.currentScript;
  var page = (script && script.getAttribute('data-page')) || '', quick = !!(script && script.hasAttribute && script.hasAttribute('data-quick'));
  // โฟลเดอร์แอปทีม (…/team/) จากที่อยู่ของไฟล์นี้ — ไม่ผูกกับว่าหน้าอยู่ชั้นไหน
  var TEAM = script && script.src ? new URL('./', script.src).href : '../';
  var LOGO = new URL('../wms-logo.png', new URL(TEAM, G.location.href)).href;
  // รูปน้องกล่องตอนเช็คบัญชี (วิ่งถือกล่อง) / ต่อไม่ได้ (ถือสายหลุด) — art/st-*.webp ไม่ขึ้นก็ใช้โลโก้
  var ART = new URL('art/', new URL(TEAM, G.location.href)).href;
  var Q = /[?&]team=demo\b/.test(G.location.search) ? '?team=demo' : '';
  var T = G.TeamDB;
  var mode = T ? T.pickMode(G.TEAM_CONFIG, G.location.search) : 'demo';
  var who = read(), db = null, done = false, net = true, ok, retry = 0, reqN = 0;
  var ready = new Promise(function (res) { ok = res; });

  html.classList.add('tg-lock');
  var css = doc.createElement('style');
  css.textContent =
    // เมนูข้างเห็นตั้งแต่แรก ปิดแค่เนื้อหาของหน้า
    'html.tg-lock body>*:not(.tg-cover):not(.wms-shell),html.tg-lock .wms-main{visibility:hidden}' +
    '.tg-cover{position:fixed;inset:0;z-index:9999;background:var(--wms-bg,#F1F5F9);display:flex;align-items:center;justify-content:center;font-family:var(--wms-font,sans-serif);padding:16px}' +
    '@media (min-width:1024px){.tg-cover.side{left:240px;z-index:30}}' +
    '.tg-card{background:var(--wms-surface,#fff);border:1px solid var(--wms-border,#E2E8F0);border-radius:12px;padding:18px 20px;max-width:360px;text-align:center;box-shadow:var(--wms-shadow,none)}' +
    '.tg-card img{width:44px;height:44px;display:block;margin:0 auto 8px}' +
    '.tg-card img.tg-art{width:104px;height:104px;object-fit:contain}' +
    '.tg-card p{font-size:13px;color:var(--wms-muted,#64748B);line-height:1.6;margin:0 0 10px}' +
    '.tg-card .tg-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}' +
    '.tg-card button,.tg-card a{font:inherit;font-size:13px;border:1px solid var(--wms-border2,#CBD5E1);background:#fff;color:var(--wms-text,#0F172A);border-radius:8px;padding:6px 12px;cursor:pointer;text-decoration:none}' +
    '@media print{.tg-cover{display:none!important}}';
  (doc.head || html).appendChild(css);

  function read() { try { var c = JSON.parse(G.localStorage.getItem(CACHE) || 'null'); return c && c.uid && c.role ? c : null; } catch (e) { return null; } }
  function remember(c) { who = c; try { G.localStorage.setItem(CACHE, JSON.stringify(c)); } catch (e) {} }
  function forget() { who = null; try { G.localStorage.removeItem(CACHE); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function errText(e) { return e && e.team ? e.message : T.thai(e); }
  function onReady(fn) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn); else fn(); }

  /** ไปหน้าแอปทีม — ล็อกอิน / ขอเข้าทีม / รออนุมัติอยู่ที่นั่น แล้วพากลับมาหน้านี้ */
  function toTeam() {
    // at = ส่วนหลัง # ของหน้าที่มา (เช่นป้าย QR ของใช้ #move/out/…) — ล็อกอินแล้วกลับไปตรงที่ส่อง
    var at = String(G.location.hash || '').slice(1);
    G.location.replace(TEAM + (Q ? Q + '&' : '?') + 'next=' + encodeURIComponent(page) + (at && at.length <= 200 ? '&at=' + encodeURIComponent(at) : ''));
  }

  /** บัญชีโลจิสเปิดหน้านี้ได้ไหม */
  function may(menus) { return (LOGIS_PAGES[page] || []).some(function (m) { return (menus || []).indexOf(m) >= 0; }); }
  function toHome() { G.location.replace(TEAM + Q); }

  function cover(msg, again) {
    onReady(function () {
      if (!html.classList.contains('tg-lock')) return;
      var c = doc.querySelector('.tg-cover');
      if (!c) { c = doc.createElement('div'); c.className = 'tg-cover' + (doc.querySelector('[data-team-bar]') ? ' side' : ''); doc.body.appendChild(c); }
      c.innerHTML = '<div class="tg-card"><img class="tg-art" src="' + ART + (!again ? 'st-sync' : (G.navigator || {}).onLine === false || /เน็ต|ตัวเชื่อม/.test(msg.split(' — ')[0]) ? 'mood-offline' : 'mood-error') + '.webp" alt="" onerror="this.onerror=null;this.className=&quot;&quot;;this.src=&quot;' + LOGO + '&quot;"><p>' + esc(msg) + '</p>' +
        (again ? '<div class="tg-row"><button type="button" data-tg="again">ลองใหม่</button><a href="' + TEAM + Q + '">ไปหน้าแอปทีม</a></div>' : '') + '</div>';
      var b = c.querySelector('[data-tg=again]');
      if (b) b.onclick = function () { cover('กำลังเช็คบัญชีทีม…'); check(); };
    });
  }

  function open() {
    onReady(function () {
      html.classList.remove('tg-lock');
      var c = doc.querySelector('.tg-cover'); if (c) c.remove();
      bar();
    });
  }

  /** เมนูข้าง (team-shell.js) — ชื่อที่จำไว้ใช้ได้เฉพาะบัญชีของโหมดเดียวกัน (ซ้อม / ออนไลน์) */
  function bar() {
    if (!G.TeamShell) return;
    var w = who && who.mode === mode ? who : null, role = w && w.role;
    G.TeamShell.mount({
      base: TEAM, q: Q, active: page, logo: LOGO, menus: w && w.menus,
      name: w ? w.name : '', role: role, roleLabel: role === 'logis' ? 'โลจิส' : role && T ? T.ROLE_LABEL[role] : '',
      head: role === 'head', demo: mode === 'demo', offline: !net, requests: reqN,
      onSignOut: w ? signOut : null,
      avatar: w ? w.avatar || '' : '', onAvatar: w && role !== 'logis' && net && db && db.setAvatar ? setAvatar : null,
    });
  }

  /** เลือกรูปประจำตัว (หน้าต่างใน team-shell.js) — จำไว้กับบัญชี + ในเครื่องนี้ */
  async function setAvatar(id) {
    try { id = await db.setAvatar(id); } catch (e) { throw new Error(errText(e)); }
    if (who) { who.avatar = id; remember(who); }
  }

  function pass(role, member, logis) {
    if (!done && db) { done = true; ok({ db: db, role: role, member: member, logis: logis || null }); }
    open();
    // หัวหน้า: มีคนขอเข้าทีมรออยู่ไหม — ตัวเลขบนเมนูสมาชิกทีม
    if (role === 'head' && net && db && db.requests) {
      db.requests().then(function (l) { reqN = (l || []).length; onReady(bar); }, function () {});
    }
  }

  /** เน็ตหลุด — เคยเข้าด้วยบัญชีนี้ในโหมดนี้แล้วก็เปิดให้ใช้ไปก่อน แล้วเช็คใหม่เป็นระยะ */
  function offline(e, sess) {
    var c = who;
    if (c && c.mode === mode && (!sess || sess.uid === c.uid) && (c.role !== 'logis' || may(c.menus))) {
      net = false;
      pass(c.role, null, c.role === 'logis' ? { name: c.name, menus: c.menus } : null);
      clearTimeout(retry); retry = setTimeout(check, 30000);
      return;
    }
    cover(errText(e) + ' — ต้องต่อเน็ตครั้งแรกเพื่อเช็คบัญชีทีม', true);
  }

  /** หน้าที่ต้องเปิดได้ตอนไม่มีเน็ต: คนที่เครื่องนี้จำไว้ไม่ต้องรอเน็ตนาน (ตัวล็อกอินลองต่อเองนานเกือบครึ่งนาที) */
  function soon(p) {
    if (!quick || done || !who || who.mode !== mode) return p;
    return Promise.race([p, new Promise(function (y, no) { setTimeout(function () { no(new Error('ต่อเน็ตไม่ได้')); }, (G.navigator || {}).onLine === false ? 400 : 3000); })]);
  }

  async function check() {
    clearTimeout(retry);
    if (!T) return cover('โหลดตัวเชื่อมแอปทีมไม่ได้ — รีเฟรชหน้านี้', true);
    try { if (!db) db = await T.open(G.TEAM_CONFIG); }
    catch (e) { return offline(e, null); }
    var sess = null, me;
    try { sess = await soon(db.session(true)); } catch (e) { return offline(e, null); }
    if (!sess) { forget(); return toTeam(); }
    try { me = await soon(db.me()); }
    catch (e) {
      if (/ล็อกอิน/.test(errText(e))) { forget(); return toTeam(); }
      return offline(e, sess);
    }
    var m = me && me.member, g = me && me.logis;
    if ((!m || !m.active) && g && g.active) {
      if (g.pw_temp) return toTeam();
      net = true;
      remember({ uid: sess.uid, email: sess.email, name: g.name || sess.email, role: 'logis', menus: g.menus || [], mode: mode });
      return may(g.menus) ? pass('logis', null, g) : toHome();
    }
    if (!m || !m.active) { forget(); return toTeam(); }
    if (m.pw_temp) return toTeam();      // หัวหน้ารีเซ็ตรหัสให้ — ตั้งรหัสใหม่ที่หน้าแอปทีมก่อน
    net = true;
    remember({ uid: sess.uid, email: sess.email, name: m.name || sess.email, role: m.role, emp: m.emp || '', avatar: sess.avatar || '', mode: mode });
    pass(m.role, m);
  }

  async function signOut() {
    try { if (db) await db.signOut(); } catch (e) {}
    forget();
    toTeam();
  }

  // ⓘ ข้างชื่อหน้า เปิด/ปิดใน team-shell.js
  G.addEventListener('online', function () { if (!net) check(); });

  G.TeamGate = {
    ready: ready,
    name: function () { return who ? who.name || '' : ''; },
    role: function () { return who ? who.role : null; },
    emp: function () { return who ? who.emp || '' : ''; },
    menus: function () { return (who && who.menus) || []; },
    demo: function () { return mode === 'demo'; },
    q: function () { return Q; },
    signOut: signOut,
  };

  onReady(bar);
  cover('กำลังเช็คบัญชีทีม…');
  check();
})(window);
