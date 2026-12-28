/**
 * @file daily-core.js — ยอดของวัน = ERP (JST) + ออเดอร์ในระบบเรา (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * นับทุกออเดอร์ของวัน รวมใบที่ยกเลิก (หัวหน้ายืนยัน 2026-12-28 ให้ตรงกับยอดในอีเมล)
 *
 * เก็บในสมุดกะ ไม่ต้องเพิ่มตาราง พนักงานบันทึกได้: รหัส daily-<วัน> วันละหนึ่งรายการ
 *   {kind: 'daily', date, by, at, acc?, erp: {ผลของ DailyRead.count, t: เวลาไฟล์ ms, by}, own: {KEX: [h, w, p, x, ชิ้น], …} ณ ตอนบันทึก, pick: คันส่งมอบด่วน, none: [ขนส่งที่วันนี้ไม่มี],
 *    got: [ขนส่งที่รถรับไปแล้ว], note, n: ยอดรวม, sent: [{at, by, n, how: mail | hand}], editedBy?, editedAt?}
 * แล้วลงยอดรวมให้ orders-<วัน> ช่องเดิมที่เคยพิมพ์เอง — หน้าอื่น (KPI รายงาน ภาระงาน แต้ม) อ่านช่องนั้นเหมือนเดิม
 */
(function (G) {
  'use strict';

  /** ขนส่งในระบบเรา · as = ชื่อในอีเมล (ชื่อเดียวกับที่ ERP ใช้ จะได้รวมเป็นแถวเดียว) */
  const SRC = [{ id: 'KEX', as: 'Kerry Express' }, { id: 'Best', as: 'Best Express Bulky' }, { id: 'Business Idea', as: 'Business Idea' }, { id: 'รถบริษัท', as: 'Lunio' }], PICK = '@pick';
  const K = 'hwpx', isO = (x) => !!x && typeof x === 'object' && !Array.isArray(x), add5 = (a, b) => a.map((v, i) => v + (b[i] || 0)), sum4 = (a) => a[0] + a[1] + a[2] + a[3];
  const id = (d) => 'daily-' + d, up = (s) => String(s || '').trim().toUpperCase(), shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const of = (log, d) => { const e = log && log[id(d)]; return e && e.kind === 'daily' ? e : null; };
  const typed = (log, d) => { const e = log && log['orders-' + d]; return e && e.kind === 'orders' && typeof e.orders === 'number' ? e : null; };

  /** ออเดอร์นี้เป็นงานของวันไหน · เลื่อนมา = วันที่เลื่อนไป */
  const dayOf = (o) => (o.use || []).reduce((a, u) => { const d = u.to_day && u.to_day > u.day ? u.to_day : u.day; return d > a ? d : a; }, '') || o.day;
  /**
   * ยอดของระบบเราในวันนั้น · list = OrdCore.build().list · picks = [{at, orders}] ของส่งมอบด่วน · both = เลขที่มีในไฟล์ ERP แล้ว (ไม่นับซ้ำ)
   * → {car: {KEX: [h, w, p, x, ชิ้น]}, pick} · JST (erp) อยู่ในไฟล์ ERP แล้ว · ที่แจ้งไว้ก่อนไฟล์เข้า (ghost) ยังไม่ใช่ออเดอร์
   */
  function own(list, picks, d, both) {
    const skip = new Set((both || []).map(up)), car = {}, seen = new Set();
    (list || []).forEach((o) => {
      if (o.st === 'erp' || o.ghost || !SRC.some((s) => s.id === o.car)) return; seen.add(up(o.so)); (o.trk || []).forEach((t) => seen.add(up(t)));
      if (dayOf(o) !== d || skip.has(up(o.so)) || (o.trk || []).some((t) => skip.has(up(t)))) return;
      const k = o.st === 'cancel' ? 3 : o.st === 'done' ? 1 : o.st === 'post' ? -1 : 2; if (k < 0) return;
      const c = car[o.car] = car[o.car] || [0, 0, 0, 0, 0]; c[k]++; if (k < 3) c[4] += (o.items || []).reduce((a, x) => a + (+x.q || 0), 0);
    });
    const P = new Set(); (picks || []).forEach((r) => (r.orders || []).forEach((x) => { const u = up(x); if (!skip.has(u) && !seen.has(u)) P.add(u); })); return { car, pick: P.size };
  }
  /** ยอดที่ใช้: แถวที่รถรับแล้ว ย้ายจากรอรับไปรับแล้ว */
  function lines(e, o) {
    const got = (e && e.got) || [], L = SRC.map((s) => { const v = (o.car[s.id] || [0, 0, 0, 0, 0]).slice(); if (got.includes(s.id)) { v[0] += v[1]; v[1] = 0; } return { id: s.id, as: s.as, v, n: sum4(v) }; });
    return L.concat({ id: PICK, as: PICK, v: [o.pick || 0, 0, 0, 0, 0], n: o.pick || 0 });
  }
  const total = (e, o) => (e && e.erp ? e.erp.n : 0) + lines(e, o).reduce((a, l) => a + l.n, 0);
  /** ขนส่งที่ยังไม่มีออเดอร์และยังไม่มีใครบอกว่าวันนี้ไม่มี */
  const wait = (e, o) => lines(e, o).filter((l) => l.id !== PICK && !l.n && !((e && e.none) || []).includes(l.id));
  /** ยอด 7 วันก่อนหน้า (เฉพาะวันที่มียอด) */
  function hist(log, d) { const out = []; for (let i = 7; i; i--) { const x = shift(d, -i), e = typed(log, x); if (e && e.orders > 0) out.push([x, e.orders]); } return out; }

  /** ข้อมูลของอีเมล (daily-mail.js) · part = ส่งทั้งที่ไฟล์ยังไม่ครบ */
  function mail(e, o, log, d, x) {
    const M = new Map(), put = (n, v) => { M.set(n, add5(M.get(n) || [0, 0, 0, 0], v)); }, L = lines(e, o).filter((l) => l.n), mine = L.reduce((a, l) => a + l.n, 0); x = x || {};
    Object.keys(e.erp.car).forEach((n) => put(n || '@none', e.erp.car[n])); L.forEach((l) => put(l.as, l.v));
    return { date: d, t: e.erp.t || x.now, car: Array.from(M, ([n, v]) => ({ n, h: v[0], w: v[1], p: v[2], x: v[3] })), ch: e.erp.ch || {}, pcs: e.erp.pcs ? e.erp.pcs + L.reduce((a, l) => a + (l.id === PICK ? 0 : l.v[4]), 0) : 0,
      hist: x.hist || hist(log, d), note: e.note || '', rev: !!x.rev, miss: wait(e, o).map((l) => l.as), src: [['JST (ERP)', e.erp.n, e.erp.t]].concat(mine ? [['Outbound Team app', mine, x.now]] : []) };
  }

  /** บันทึกของวัน + ลงยอดรวมช่องเดิม · c = {date, shift: กะแรกของวัน, who, emp, now} · own = ยอดระบบเราตอนนี้ */
  function save(log, c, patch, o) {
    const k = id(c.date), was = of(log, c.date), acc = c.emp ? { acc: c.emp } : {}, e = Object.assign({ kind: 'daily', date: c.date, by: c.who, at: c.now }, was ? {} : acc, was, patch, was ? { editedBy: c.who, editedAt: c.now } : {});
    e.own = o.car; e.pick = o.pick; e.n = total(e, o); log[k] = e; if (!e.erp) return e;
    const t = typed(log, c.date), pcs = e.erp.pcs ? e.erp.pcs + lines(e, o).reduce((a, l) => a + (l.id === PICK ? 0 : l.v[4]), 0) : 0;
    if (!t) log['orders-' + c.date] = Object.assign({ kind: 'orders', date: c.date, shift: c.shift, orders: e.n, by: c.who, at: c.now }, pcs ? { pieces: pcs } : {}, acc);
    else if (t.orders !== e.n || (pcs && t.pieces !== pcs)) { const y = Object.assign({}, t, { orders: e.n, editedBy: c.who, editedAt: c.now }); if (pcs) y.pieces = pcs; else delete y.pieces; log['orders-' + c.date] = y; }
    return e;
  }
  const isMail = (s) => /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z]{2,}$/i.test(s), mails = (t) => Array.from(new Set(String(t || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)));
  const isUrl = (u) => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec$/.test(String(u || ''));

  G.DailyCore = { SRC, PICK, K, id, of, typed, own, lines, total, wait, hist, mail, save, shift, isMail, mails, isUrl, isO };
})(typeof window !== 'undefined' ? window : globalThis);
