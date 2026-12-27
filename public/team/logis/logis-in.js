/**
 * @file logis-in.js — ลิงก์ของคนนอก (../scan/send.html · ../scan/tell.html) เปิดมาโดยไม่มีรหัส
 *   มีรหัสในลิงก์ (#k=) = ใช้ได้เลยไม่ต้องล็อกอิน ไม่แตะไฟล์นี้
 *   ไม่มีรหัส แต่เครื่องนี้ล็อกอินไว้ = ไปหน้าจริงของแอปทีม (วางไฟล์ · ออเดอร์) ที่ทำได้มากกว่า · ไม่เคยล็อกอิน = บอกให้ขอลิงก์หรือเข้าสู่ระบบ
 * LogisIn.go('send' | 'tell') → true เมื่อพาไปแล้ว · LogisIn.lost(หน้า) → ข้อความ
 */
(function (G) {
  'use strict';
  const D = G.document, TEAM = new URL('../', D.currentScript.src).href, DEMO = /[?&]team=demo\b/.test(G.location.search), Q = DEMO ? '?team=demo' : '', TO = { send: 'files/', tell: 'orders/' };

  function known() { try { const c = JSON.parse(G.localStorage.getItem('wms:team:me') || 'null'); return !!c && !!c.uid && c.mode === (DEMO ? 'demo' : 'live'); } catch (e) { return false; } }
  function go(page) { if (!known()) return false; G.location.replace(TEAM + TO[page] + Q); return true; }
  const lost = (page) => '<div class="sc-strip bad"><span>ลิงก์ไม่ครบ ขอลิงก์ใหม่จากทีม Outbound</span><a class="btn sm" href="' + TEAM + Q + (Q ? '&' : '?') + 'next=' + page + '">มีรหัสแล้ว เข้าสู่ระบบ</a></div>';

  G.LogisIn = { go, lost };
})(window);
