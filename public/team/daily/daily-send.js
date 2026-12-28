/**
 * @file daily-send.js — ส่งอีเมลผ่านสคริปต์ในกล่องเมล Outbound (apps-script/daily-mail.gs)
 *
 * DailySend.call(url, {op, …}, {demo}) → คำตอบของสคริปต์ · ผิดพลาด = โยนข้อความไทย (e.maybe = ไม่รู้ว่าถึงหรือยัง กดซ้ำได้ สคริปต์ไม่ส่งซ้ำ)
 * ส่งบัตรผ่านของคนที่ล็อกอิน (อายุไม่เกิน 1 ชม.) ไปด้วย เลยรับเฉพาะลิงก์ script.google.com ที่หัวหน้าบันทึกไว้ (DailyCore.isUrl)
 * ส่งเป็น text/plain: Apps Script ตอบคำถามสิทธิ์ล่วงหน้าของเบราว์เซอร์ (OPTIONS) ไม่ได้
 */
(function (G) {
  'use strict';

  const fail = (t, maybe) => { const e = new Error(t); e.team = true; if (maybe) e.maybe = true; return e; };
  async function call(url, q, o) {
    o = o || {}; if (o.demo) { await new Promise((r) => setTimeout(r, 500)); return { ok: true, at: Date.now(), to: 2, from: 'outbound@example.com', left: 98, demo: true }; }
    if (!G.DailyCore.isUrl(url)) throw fail('ลิงก์สคริปต์ไม่ถูกต้อง ให้หัวหน้าเช็กในตั้งค่าอีเมล');
    const c = new AbortController(), t = setTimeout(() => c.abort(), o.ms || 60000); let r = null;
    try {
      const x = await G.fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(q), signal: c.signal }), s = await x.text();
      try { r = JSON.parse(s); } catch (e) { r = null; }
      if (!x.ok || !r) throw fail('สคริปต์ไม่ตอบ เช็กว่าตั้งผู้มีสิทธิ์เข้าถึงเป็น "ทุกคน" แล้ว');
    } catch (e) { if (e.team) throw e; throw fail(G.navigator && G.navigator.onLine === false ? 'เน็ตหลุด ต่อเน็ตแล้วกดส่งอีกครั้ง' : 'ต่อสคริปต์ไม่ได้ หรือตอบช้าเกินไป กดส่งอีกครั้งได้ ระบบไม่ส่งซ้ำ', true); } finally { clearTimeout(t); }
    if (!r.ok) throw fail(r.error || 'ส่งไม่สำเร็จ'); return r;
  }
  const b64 = async (u) => { const b = new Uint8Array(await (await G.fetch(u)).arrayBuffer()); let s = ''; b.forEach((x) => { s += String.fromCharCode(x); }); return G.btoa(s); };
  G.DailySend = { call, b64 };
})(typeof window !== 'undefined' ? window : globalThis);
