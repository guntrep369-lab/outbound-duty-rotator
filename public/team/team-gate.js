/**
 * @file team-gate.js — หน้าในแอปทีม (ตารางกะ สมุดกะ) เปิดได้เฉพาะสมาชิกทีมที่ใช้งานอยู่
 *
 * หน้าอยู่ในโฟลเดอร์ของแอปทีม (team/roster/ team/shiftlog/) โหลดใน <head> ต่อจาก team-config.js + team-db.js:
 *   <script src="../team-gate.js" data-page="roster"></script>
 * ลิงก์ทุกตัว (หน้าแรกแอปทีม แท็บ โลโก้) คิดจากที่อยู่ของไฟล์นี้เอง หน้าอยู่ลึกแค่ไหนก็ถูก
 * ปิดหน้าไว้จนรู้ว่าเป็นใคร แล้ววาดแถบบนของทีมลงใน <div data-team-bar>
 *   ยังไม่ล็อกอิน / ยังไม่อยู่ในทีม / ถูกปิดใช้งาน → ไปหน้าแอปทีม (team/?next=roster) ล็อกอินแล้วกลับมาเอง
 *   เน็ตหลุด แต่เครื่องนี้เคยเข้าด้วยบัญชีนี้ → เปิดได้ด้วยสิทธิ์ที่จำไว้ แก้แล้วเก็บในเครื่อง ส่งขึ้นทีหลัง
 * การกันจริงอยู่ที่ฐานข้อมูล (RLS ใน supabase/team.sql) — ตัวนี้แค่ไม่เปิดหน้าให้คนที่ยังไม่ได้ล็อกอิน
 *
 * window.TeamGate
 *   ready   Promise<{db, role, member}> — ได้เมื่อต่อฐานได้ (TeamSync รอตัวนี้)
 *   name()  ชื่อในทีมของคนนี้ (ใช้เป็น "บันทึกโดย")   role()  head | lead | viewer
 *   demo()  โหมดซ้อม   q()  '?team=demo' ในโหมดซ้อมบังคับ ไว้ต่อท้ายลิงก์   signOut()
 */
(function (G) {
  'use strict';

  var CACHE = 'wms:team:me';
  var doc = G.document, html = doc.documentElement;
  var script = doc.currentScript;
  var page = (script && script.getAttribute('data-page')) || '';
  // โฟลเดอร์แอปทีม (…/team/) จากที่อยู่ของไฟล์นี้ — ไม่ผูกกับว่าหน้าอยู่ชั้นไหน
  var TEAM = script && script.src ? new URL('./', script.src).href : '../';
  var LOGO = new URL('../wms-logo.png', new URL(TEAM, G.location.href)).href;
  var Q = /[?&]team=demo\b/.test(G.location.search) ? '?team=demo' : '';
  var PAGES = [['roster', 'ตารางกะ'], ['shiftlog', 'สมุดกะ']];
  var T = G.TeamDB;
  var mode = T ? T.pickMode(G.TEAM_CONFIG, G.location.search) : 'demo';
  var who = read(), db = null, done = false, net = true, ok, retry = 0;
  var ready = new Promise(function (res) { ok = res; });

  html.classList.add('tg-lock');
  var css = doc.createElement('style');
  css.textContent =
    'html.tg-lock body>*:not(.tg-cover){visibility:hidden}' +
    '.tg-cover{position:fixed;inset:0;z-index:9999;background:var(--wms-bg,#F1F5F9);display:flex;align-items:center;justify-content:center;font-family:var(--wms-font,sans-serif);padding:16px}' +
    '.tg-card{background:var(--wms-surface,#fff);border:1px solid var(--wms-border,#E2E8F0);border-radius:12px;padding:18px 20px;max-width:360px;text-align:center;box-shadow:var(--wms-shadow,none)}' +
    '.tg-card img{width:44px;height:44px;display:block;margin:0 auto 8px}' +
    '.tg-card p{font-size:13px;color:var(--wms-muted,#64748B);line-height:1.6;margin:0 0 10px}' +
    '.tg-card .tg-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}' +
    '.tg-card button,.tg-card a{font:inherit;font-size:13px;border:1px solid var(--wms-border2,#CBD5E1);background:#fff;color:var(--wms-text,#0F172A);border-radius:8px;padding:6px 12px;cursor:pointer;text-decoration:none}' +
    '.tg-bar{background:#0F172A;color:#E2E8F0;display:flex;align-items:center;gap:4px 14px;padding:6px 16px;flex-wrap:wrap;font-family:var(--wms-font,sans-serif);font-size:13px}' +
    '.tg-brand{display:flex;align-items:center;gap:8px;color:#fff;text-decoration:none;font-weight:600}' +
    '.tg-brand img{width:24px;height:24px;display:block}' +
    '.tg-nav{display:flex;gap:2px;flex:1;min-width:0}' +
    '.tg-nav a{color:#CBD5E1;text-decoration:none;padding:5px 10px;border-radius:7px;white-space:nowrap}' +
    '.tg-nav a:hover{color:#fff;background:#1E293B}' +
    '.tg-nav a.on{color:#fff;background:#1E293B;box-shadow:inset 0 -2px 0 #818CF8}' +
    '.tg-who{display:flex;align-items:center;gap:8px;color:#CBD5E1;font-size:12px;flex-wrap:wrap}' +
    '.tg-chip{border-radius:999px;padding:1px 8px;font-size:11px;font-weight:600;background:#FEF3C7;color:#92400E}' +
    '.tg-chip.off{background:#7F1D1D;color:#FEE2E2}' +
    '.tg-chip.ro{background:#334155;color:#E2E8F0}' +
    '.tg-who button{background:transparent;border:1px solid #475569;color:#E2E8F0;border-radius:7px;padding:3px 9px;font:inherit;font-size:12px;cursor:pointer}' +
    '.tg-who button:hover{border-color:#A5B4FC;color:#fff}' +
    '@media print{.tg-bar,.tg-cover{display:none!important}}';
  (doc.head || html).appendChild(css);

  function read() { try { var c = JSON.parse(G.localStorage.getItem(CACHE) || 'null'); return c && c.uid && c.role ? c : null; } catch (e) { return null; } }
  function remember(c) { who = c; try { G.localStorage.setItem(CACHE, JSON.stringify(c)); } catch (e) {} }
  function forget() { who = null; try { G.localStorage.removeItem(CACHE); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function errText(e) { return e && e.team ? e.message : T.thai(e); }
  function onReady(fn) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn); else fn(); }

  /** ไปหน้าแอปทีม — ล็อกอิน / ขอเข้าทีม / รออนุมัติอยู่ที่นั่น แล้วพากลับมาหน้านี้ */
  function toTeam() {
    G.location.replace(TEAM + (Q ? Q + '&' : '?') + 'next=' + encodeURIComponent(page));
  }

  function cover(msg, again) {
    onReady(function () {
      if (!html.classList.contains('tg-lock')) return;
      var c = doc.querySelector('.tg-cover');
      if (!c) { c = doc.createElement('div'); c.className = 'tg-cover'; doc.body.appendChild(c); }
      c.innerHTML = '<div class="tg-card"><img src="' + LOGO + '" alt=""><p>' + esc(msg) + '</p>' +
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

  function bar() {
    [].forEach.call(doc.querySelectorAll('[data-team-bar]'), function (slot) {
      slot.className = 'tg-bar no-print';
      var role = who && who.role, label = role && T ? T.ROLE_LABEL[role] : '';
      slot.innerHTML =
        '<a class="tg-brand" href="' + TEAM + Q + '"><img src="' + LOGO + '" alt="">Outbound Team</a>' +
        '<nav class="tg-nav">' + PAGES.map(function (p) {
          return '<a href="' + TEAM + p[0] + '/' + Q + '"' + (p[0] === page ? ' class="on" aria-current="page"' : '') + '>' + p[1] + '</a>';
        }).join('') + '</nav>' +
        '<span class="tg-who">' +
          (mode === 'demo' ? '<span class="tg-chip" title="ข้อมูลอยู่ในเครื่องนี้เท่านั้น">โหมดซ้อม</span>' : '') +
          (!net ? '<span class="tg-chip off" title="ใช้สิทธิ์ที่จำไว้ในเครื่องนี้ แก้แล้วเก็บในเครื่อง ต่อเน็ตได้แล้วส่งขึ้นเอง">ออฟไลน์</span>' : '') +
          (role === 'viewer' ? '<span class="tg-chip ro">ดูอย่างเดียว</span>' : '') +
          '<span>' + esc(who ? who.name : '') + (label ? ' · ' + esc(label) : '') + '</span>' +
          '<button type="button" data-tg="out">ออกจากระบบ</button>' +
        '</span>';
      slot.querySelector('[data-tg=out]').onclick = signOut;
    });
  }

  function pass(role, member) {
    if (!done && db) { done = true; ok({ db: db, role: role, member: member }); }
    open();
  }

  /** เน็ตหลุด — เคยเข้าด้วยบัญชีนี้ในโหมดนี้แล้วก็เปิดให้ใช้ไปก่อน แล้วเช็คใหม่เป็นระยะ */
  function offline(e, sess) {
    var c = who;
    if (c && c.mode === mode && (!sess || sess.uid === c.uid)) {
      net = false;
      pass(c.role, null);
      clearTimeout(retry); retry = setTimeout(check, 30000);
      return;
    }
    cover(errText(e) + ' — ต้องต่อเน็ตครั้งแรกเพื่อเช็คบัญชีทีม', true);
  }

  async function check() {
    clearTimeout(retry);
    if (!T) return cover('โหลดตัวเชื่อมแอปทีมไม่ได้ — รีเฟรชหน้านี้', true);
    try { if (!db) db = await T.open(G.TEAM_CONFIG); }
    catch (e) { return offline(e, null); }
    var sess = null, me;
    try { sess = await db.session(); } catch (e) { return offline(e, null); }
    if (!sess) { forget(); return toTeam(); }
    try { me = await db.me(); }
    catch (e) {
      if (/ล็อกอิน/.test(errText(e))) { forget(); return toTeam(); }
      return offline(e, sess);
    }
    var m = me && me.member;
    if (!m || !m.active) { forget(); return toTeam(); }
    net = true;
    remember({ uid: sess.uid, email: sess.email, name: m.name || sess.email, role: m.role, mode: mode });
    pass(m.role, m);
  }

  async function signOut() {
    try { if (db) await db.signOut(); } catch (e) {}
    forget();
    toTeam();
  }

  // ⓘ ข้างชื่อหน้า (wms-theme.css) — เดิม wms-shell.js เป็นคนเปิด/ปิด หน้าในแอปทีมไม่ได้โหลดเมนู WMS
  doc.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.mod-info');
    var head = btn && btn.closest('.mod-title');
    if (!head) return;
    btn.setAttribute('aria-expanded', String(head.classList.toggle('info-open')));
  });
  G.addEventListener('online', function () { if (!net) check(); });

  G.TeamGate = {
    ready: ready,
    name: function () { return who ? who.name || '' : ''; },
    role: function () { return who ? who.role : null; },
    demo: function () { return mode === 'demo'; },
    q: function () { return Q; },
    signOut: signOut,
  };

  cover('กำลังเช็คบัญชีทีม…');
  check();
})(window);
