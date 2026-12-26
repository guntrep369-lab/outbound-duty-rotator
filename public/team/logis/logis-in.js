/**
 * @file logis-in.js — หน้าที่เปิดได้สองทาง (../scan/send.html · ../scan/tell.html)
 *   มีรหัสในลิงก์ (#k=) = ใช้ได้เลยไม่ต้องล็อกอิน ไม่แตะไฟล์นี้ · ไม่มีรหัส = บัญชีโลจิสที่ล็อกอินไว้ หน้าจะมีเมนูข้าง / เมนูล่าง
 * LogisIn.open('send' | 'tell') → {api: {send, tell} หน้าตาเดียวกับ ScanDB.outside, name, menus} · null = เครื่องนี้ไม่เคยล็อกอิน
 *   โหลดตัวล็อกอินกับเมนูของทีมเฉพาะตอนนี้ คนที่เปิดจากลิงก์จึงไม่ได้โหลดอะไรของทีมเลย
 */
(function (G) {
  'use strict';
  const D = G.document, TEAM = new URL('../', D.currentScript.src).href, DEMO = /[?&]team=demo\b/.test(G.location.search), Q = DEMO ? '?team=demo' : '';

  const PIC = { send: 'rs-box', tell: 'rs-carrier' };
  const load = (src, page) => new Promise((ok, no) => {
    const s = D.createElement('script'); s.src = TEAM + src; if (page) s.setAttribute('data-page', page);
    s.onload = () => ok(); s.onerror = () => no(new Error('โหลดหน้าไม่ครบ รีเฟรชอีกครั้ง')); D.head.append(s);
  });
  function known() { try { const c = JSON.parse(G.localStorage.getItem('wms:team:me') || 'null'); return !!c && !!c.uid && c.mode === (DEMO ? 'demo' : 'live'); } catch (e) { return false; } }

  /** หัวแบบหน้าลิงก์ → โครงเดียวกับทุกหน้าของแอปทีม (ปุ่ม i เปิด / ปิดใน team-shell.js) */
  function frame(page) {
    const h = D.querySelector('header.sc-out'), m = D.querySelector('main'), el = (c) => { const e = D.createElement('div'); e.className = c; return e; }, shell = el('wms-shell'), bar = el(''), body = el('wms-main'), dark = D.createElement('link');
    dark.rel = 'stylesheet'; dark.href = TEAM + 'team-dark.css'; D.head.append(dark);
    bar.setAttribute('data-team-bar', ''); h.before(shell); shell.append(bar, body); body.append(h, m); m.setAttribute('data-main', '');
    h.className = 'mod-head'; h.innerHTML = '<div class="mod-title"><div class="ic"><img src="' + TEAM + 'art/' + PIC[page] + '.webp" alt="" width="38" height="38"></div><div><h2>' + h.querySelector('h1').innerHTML +
      '</h2><button type="button" class="mod-info" aria-expanded="false" aria-label="คำอธิบายหน้านี้">i</button><p>' + h.querySelector('p').innerHTML + '</p></div></div>';
  }

  async function open(page) {
    if (!known()) return null;
    frame(page); await load('team-shell.js'); await load('team-db.js'); await load('team-gate.js', page);
    const x = await G.TeamGate.ready;
    if (x.role !== 'logis') { G.location.replace(TEAM + 'scan/' + Q + (page === 'send' ? '#file' : '#all')); return new Promise(() => {}); }      // คนในทีมมีหน้าของตัวเองที่ทำได้มากกว่า
    return { api: G.ScanDB.open(x.db, undefined, DEMO ? { seed: () => G.ScanDemo.seed() } : {}).account(), name: G.TeamGate.name(), menus: G.TeamGate.menus() };
  }
  /** ยังไม่ได้ล็อกอินและลิงก์ไม่มีรหัส */
  const lost = (page) => '<div class="sc-strip bad"><span>ลิงก์ไม่ครบ ขอลิงก์ใหม่จากทีม Outbound</span><a class="btn sm" href="' + TEAM + Q + (Q ? '&' : '?') + 'next=' + page + '">มีรหัสแล้ว เข้าสู่ระบบ</a></div>';

  G.LogisIn = { open, lost };
})(window);
