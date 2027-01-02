/**
 * @file pick-app.js — หน้าหยิบของ: เปิดหน้า สลับแท็บ รับเครื่องยิง ส่งปุ่มให้ pick-sheet.js (ใบหยิบ) กับ pick-desk.js (จุดพิมพ์)
 *
 * คลังกับโลจิส (เมนู ออกใบหยิบ) ออกใบได้ทั้งคู่ ใครออกก็ได้ ไม่ต้องรอกัน · จุดพิมพ์เป็นของคลังเท่านั้น · #print เปิดจุดพิมพ์เลย
 */
(function (G) {
  'use strict';

  const D = G.document, $ = (id) => D.getElementById(id), TABS = ['sheet', 'print'];
  let A = null, Sh = null, Dk = null, key = null, tab = 'sheet', soon = 0;

  const core = () => ({ db: A.db, view: A.view(), prints: A.prints, picks: A.y.st().picks || [], cust: A.can.see, today: A.today() });
  function paint() {
    if (!Sh) return; $('pk-load').hidden = A.ready(); $('pk-main').hidden = !A.ready(); A.state(); if (!A.ready()) { $('pk-load').textContent = A.missing() ? 'ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า' : A.y.st().net === 'on' ? 'กำลังโหลด…' : 'ต่อฐานข้อมูลไม่ได้ เน็ตกลับมาแล้วจะโหลดให้เอง'; return; }
    TABS.forEach((t) => { $('v-' + t).hidden = t !== tab; }); D.querySelectorAll('#pk-tabs .mod-tab').forEach((b) => { const on = b.dataset.page === tab; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (tab === 'print') Dk.paint(); else Sh.paint();
  }
  function go(t) { tab = A.own && t === 'print' ? 'print' : 'sheet'; try { G.history.replaceState(null, '', G.location.pathname + G.location.search + (tab === 'print' ? '#print' : '')); } catch (e) { /* เปลี่ยนที่อยู่ไม่ได้ก็ใช้ต่อได้ */ } paint(); if (tab === 'print') { Dk.warm(); if (key) key.focus(); } }
  /** ของเข้ามาถี่ ๆ รวบวาดทีเดียว */
  function change(w) { if (w === 'net') { if (A && A.y) A.state(); return; } clearTimeout(soon); soon = setTimeout(() => { paint(); if (Dk) { Dk.flush(); if (tab === 'print') Dk.warm(); } }, 60); }

  async function boot(x) {
    A = await G.OrdBase.open(x, { change }); const print = { day: A.today() };
    Sh = G.PickSheet.create(A, { core }); if (A.own) Dk = G.PickDesk.create(A, { core, print, focus: () => { if (key) key.focus(); }, docs: G.OrdDocs.create(A, { day: () => print.day, list: () => { const t = A.today(); return A.view().list.filter((o) => G.OrdCore.on(o, print.day, t)); }, done: () => {} }) });
    $('pk-tabs').hidden = !A.own; const act = Object.assign({ dx: A.shut, undo: A.undo, tab: (d) => go(d.k) }, Sh.act, Dk ? Dk.act : {});
    D.addEventListener('click', (e) => { G.ScanSnd.wake(); const b = e.target.closest && e.target.closest('[data-a]'); if (b && act[b.dataset.a]) act[b.dataset.a](b.dataset, b); });
    $('pk-tabs').addEventListener('click', (e) => { const b = e.target.closest('.mod-tab[data-page]'); if (b) go(b.dataset.page); });
    D.addEventListener('change', (e) => Sh.change(e.target)); D.addEventListener('input', (e) => Sh.input(e.target)); $('dlg').addEventListener('close', () => { if ($('dlg').open) return; Sh.closed(); if (key) key.focus(); });
    $('pk-f').addEventListener('submit', (e) => { e.preventDefault(); const i = $('pk-in'), v = G.ScanKey.fixTh(i.value).trim(); if (!v) return; i.value = ''; i.blur(); Dk.scan(v); });
    if (A.own) key = G.ScanKey.listen({ trap: $('pk-trap'), on: (code) => { if (!A.ready()) return; if (tab === 'print' && !$('dlg').open) Dk.scan(code); else Sh.look(code); }, live: () => true, grab: () => tab === 'print' });
    G.addEventListener('hashchange', () => go(G.location.hash === '#print' ? 'print' : 'sheet')); go(G.location.hash === '#print' ? 'print' : 'sheet');
    await A.y.pull(); paint(); if (tab === 'print') Dk.warm(); setInterval(paint, 60000);
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('pk-load').hidden = false; $('pk-load').textContent = 'เปิดหน้านี้ไม่สำเร็จ โหลดใหม่อีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
