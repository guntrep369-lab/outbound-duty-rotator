/**
 * @file ord-link.js — ลิงก์ให้เซล / แอดมินเช็กสถานะเอง (หน้าออเดอร์ · ปุ่ม ลิงก์ให้เซลเช็ก) โลจิสไม่ต้องคอยตอบแทน
 *
 * คนที่มีลิงก์เปิดหน้า check.html วางเลขแล้วเห็นสถานะกับ Tracking ของเลขนั้น ไม่มีข้อมูลลูกค้า (ฐาน: scan_see_set / scan_see ใน supabase/team.sql team_v42_see)
 * เปิด เปลี่ยน ปิดลิงก์ = หัวหน้าเท่านั้น · คนในทีมกับโลจิสที่มีเมนูติดตามออเดอร์คัดลอกไปส่งต่อได้
 * OrdLink.url(รหัส, หน้าที่เปิดอยู่) → ที่อยู่หน้าเช็กสถานะ · create(A) → {act, can: เห็นปุ่มไหม}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore;
  const secret = () => Array.from(G.crypto.getRandomValues(new Uint8Array(32)), (x) => (x % 36).toString(36)).join('');
  const url = (k, here) => { const u = new URL('check.html', here); if (/[?&]team=demo\b/.test(new URL(here).search)) u.search = '?team=demo'; u.hash = 'k=' + k; return u.href; };
  const note = (u) => 'เช็กสถานะออเดอร์เองได้ที่ลิงก์นี้ วางเลขออเดอร์หรือ Tracking ได้ทีละหลายเลข\n' + u;

  function create(A) {
    const btn = A.btn, TITLE = 'ลิงก์ให้เซลเช็กสถานะ', none = (e) => /^(PGRST20|42883)/.test((e && e.code) || ''); let v = null, busy = false;
    function draw() {
      const intro = '<p>เซลวางเลขออเดอร์แล้วเห็นเองว่าแพ็กหรือยัง พร้อม Tracking ไม่ต้องถามในแชท</p><p class="mu">ไม่เห็นชื่อ เบอร์ ที่อยู่ลูกค้า และของในออเดอร์ · ไม่ต้องล็อกอิน</p>';
      if (!v.tok) { A.dlg(TITLE, intro + (A.head ? '<div class="row" style="margin-top:14px">' + btn('lkgo', 'เปิดลิงก์', '', 'pri') + '</div>' : '<p style="margin-top:12px"><b>หัวหน้ายังไม่ได้เปิดลิงก์นี้</b></p>')); return; }
      const u = url(v.tok, G.location.href), day = v.used ? C.dayOf(v.used) : '', when = v.used ? (day === A.today() ? '' : C.dm(day) + ' ') + C.hm(v.used) + ' น.' : '';
      A.dlg(TITLE, intro + '<input class="inp" id="lk-u" readonly value="' + A.esc(u) + '" aria-label="ลิงก์" style="width:100%;margin-top:12px"><div class="row" style="margin-top:10px">' + btn('lkcp', 'คัดลอกลิงก์', '', 'pri') + '<a class="btn" href="' + A.esc(u) + '" target="_blank" rel="noopener">เปิดดู</a></div>' +
        '<p class="mu" style="margin-top:12px">' + (v.n ? 'วันนี้เช็กไป ' + v.n + ' ครั้ง · ' : '') + (when ? 'ล่าสุด ' + when : 'ยังไม่มีคนใช้') + '</p>' +
        (A.head ? '<div class="row" style="margin-top:14px;border-top:1px solid var(--wms-border);padding-top:12px">' + btn('lknew', 'เปลี่ยนลิงก์ใหม่', '', 'sm') + btn('lkoff', 'ปิดลิงก์', '', 'sm') + '<span class="mu">กดแล้วลิงก์เดิมใช้ไม่ได้ทันที</span></div>' : ''));
    }
    const go = async (f, ok) => { if (busy) return; busy = true; try { v = await f(); draw(); if (ok) A.toast(ok); } catch (e) { if (!v) A.shut(); A.toast(none(e) ? 'ฐานข้อมูลยังไม่ได้เปิดใช้ส่วนนี้ แจ้งหัวหน้า' : A.fail(e), null, true); } finally { busy = false; } };
    const act = {
      lk: () => { v = null; A.dlg(TITLE, '<p class="mu">กำลังเปิด…</p>'); go(() => A.api.seeLink()); },
      lkgo: () => go(() => A.api.seeLink(secret()), 'เปิดลิงก์แล้ว คัดลอกส่งในกลุ่มได้เลย'),
      lkcp: () => A.copy(note(url(v.tok, G.location.href)), 'คัดลอกแล้ว วางในกลุ่มเซลได้เลย'),
      lknew: (d, b) => A.sure(b, () => go(() => A.api.seeLink(secret()), 'เปลี่ยนแล้ว ส่งลิงก์ใหม่ให้เซลด้วย')),
      lkoff: (d, b) => A.sure(b, () => go(() => A.api.seeLink(''), 'ปิดลิงก์แล้ว')),
    };
    return { act, can: A.can.link };
  }

  G.OrdLink = { url, note, create };
})(typeof window !== 'undefined' ? window : globalThis);
