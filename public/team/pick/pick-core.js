/**
 * @file pick-core.js — กติกาจุดพิมพ์ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต): ยิงเลขใบหยิบแล้วใบปะหน้าใบไหนต้องออก ใบไหนไม่ออกเพราะอะไร
 *
 * S = {db, view: OrdCore.build, prints: Map, picks: [ใบหยิบ], cust: เห็นข้อมูลลูกค้าไหม, me: เลขของเครื่องนี้ (ใบที่เครื่องอื่นถืออยู่ไม่แย่ง)}
 * PickCore.read(S, p, {poor: พิมพ์ใบที่ข้อมูลไม่ครบด้วย}) → {rows, n: {go, same, pdf, poor, off, with, done}, all: ใบที่ใบหยิบนี้ต้องพิมพ์ทั้งหมด, out: ออกแล้วกี่ใบ, more: [{s, q}] ต้องหยิบเพิ่ม, back: [{s, q, why}] ต้องคืน}
 *   rows = [{id, u, o, b, i, k, t: เพราะ, old: ของเปลี่ยนหลังพิมพ์, items: ของในใบหยิบนี้}] เรียงตามลำดับที่ออกจากเครื่องพิมพ์
 *   k = go พิมพ์ได้ · same พิมพ์แล้ว · pdf รอไฟล์จากขนส่ง · poor ข้อมูลไม่ครบ · off ยกเลิก / เลื่อน / หยุดไว้ · with ออกกับใบหยิบใบอื่น · done ตรวจไปแล้วไม่ต้องพิมพ์
 * ใบปะหน้าหนึ่งใบพิมพ์ที่ใบหยิบใบเดียว · ใบแบบเก่าที่แยกของชิ้นเล็กไว้ต่างหาก รอออกกับใบที่ถือของใหญ่ของกล่องนั้น
 * PickCore.one(S, r) ใบนี้ยิงของชิ้นเดียวแล้วถือว่าตรวจเลยได้ไหม · next(S, rows, รหัส, Set ที่จองไว้) → ใบที่จะออกให้ชิ้นนี้
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, P = G.ScanPick, SEQ = [O.BI, O.VAN, 'KEX', 'Best'], memo = new WeakMap();
  /** ใบปะหน้า → ออเดอร์ของมัน (เฉพาะใบที่ต้องแพ็กรอบนี้) */
  function where(view) { let m = memo.get(view); if (!m) { m = new Map(); view.list.forEach((o) => o.bx.forEach((b, i) => m.set(b.u.id, { o, b, i }))); memo.set(view, m); } return m; }
  /** ใบหยิบอื่นที่ถือกล่องเดียวกับใบหยิบของชิ้นเล็ก (ใบแบบเก่า) ใบนี้ */
  const mate = (picks, p, id) => (p.kind === 'small' && (picks || []).find((k) => k.kind !== 'small' && !k.off && k.labs && k.labs[id])) || null;
  const addr = (o) => { const d = o.d; return !d ? '' : o.car === O.BI ? d.addr : ((d.p || [])[0] || { s: {} }).s.addr; };

  function state(S, p, id, poor) {
    const u = C.byId(S.db, id), f = u && where(S.view).get(id), r = Object.assign({ id, u, o: null, b: null, i: 0, k: 'off', t: 'ไม่มีในระบบแล้ว' }, f); if (!u) return r;
    if (C.dead(u)) { r.t = u.st === 'cancel' ? 'ยกเลิก' : 'เลื่อนส่ง ' + (C.dm(u.to_day) || 'รอวันใหม่'); return r; }
    if (!f) { if (u.st === 'done') { r.k = 'done'; r.t = 'ตรวจแล้ว'; } else r.t = 'ไม่อยู่ในงานรอบนี้'; return r; }
    if (f.o.st === 'stop') { r.t = 'หยุดไว้ รอหัวหน้าเลือก'; return r; }
    const m = mate(S.picks, p, id); if (m) { r.k = 'with'; r.t = 'ออกกับ ' + P.num(m); r.m = m; return r; }
    const was = O.one(f.o, f.b, f.i, S.prints, S.cust); if (was === 'ok') { r.k = 'same'; r.t = 'พิมพ์แล้ว ' + C.hm(S.prints.get('lab:' + id).at); return r; }
    if (u.st === 'done') { r.k = 'done'; r.t = 'ตรวจแล้ว'; return r; } r.old = was === 'old'; r.t = r.old ? 'ของเปลี่ยน พิมพ์ใหม่' : '';
    if (f.o.car === 'KEX' || f.o.car === 'Best') { if (O.sheets(S.view.page.get(C.up(u.code)))) { r.k = 'go'; return r; } r.k = 'pdf'; r.t = 'รอ PDF จาก ' + f.o.car; return r; }
    const lack = f.o.car === O.BI && f.b.soft && !f.b.z ? 'ยังไม่มีขนาดกล่อง' : S.cust && !addr(f.o) ? 'ไม่มีที่อยู่ลูกค้า' : ''; if (lack && !poor) { r.k = 'poor'; r.t = lack; return r; } r.k = 'go'; return r;
  }

  function read(S, p, o) {
    const labs = p.labs || {}, seat = {}, n = { go: 0, same: 0, pdf: 0, poor: 0, off: 0, with: 0, done: 0 }, more = {}, back = {}; let z = 0;
    P.layout(S.db, P.rowsOf(S.db, p), p.kind).forEach((a) => a.cats.forEach((c) => c.sizes.forEach((s) => s.rows.forEach((r) => { seat[r.s] = z++; }))));
    const pos = (r) => Math.min.apply(null, r.items.map((i) => (seat[i.s] === undefined ? 999 : seat[i.s]))), car = (r) => { const i = r.u ? SEQ.indexOf(r.u.car) : -1; return i < 0 ? 9 : i; };
    const rows = Object.keys(labs).map((id) => Object.assign(state(S, p, id, o && o.poor), { items: Object.keys(labs[id]).map((s) => ({ s, q: labs[id][s] })) }));
    rows.sort((a, b) => car(a) - car(b) || pos(a) - pos(b) || P.vanSort(a.id, b.id)); rows.forEach((r) => {
      n[r.k]++; if (!r.u) return;
      P.open(r.u).forEach((i) => { if (p.kind === 'mix' || P.kind(S.db, i.s).k === p.kind) more[i.s] = (more[i.s] || 0) + i.q; });
      P.spare(r.u).forEach((i) => { const q = Math.min(i.q, labs[r.id][i.s] || 0); if (!q) return; const b = back[i.s] || (back[i.s] = { s: i.s, q: 0, why: [] }); b.q += q; b.why.push(r.u.so || r.u.code); });
    });
    return { rows, n, all: rows.length - n.off - n.with, out: n.same + n.done, more: Object.keys(more).map((s) => ({ s, q: more[s] })), back: Object.keys(back).map((s) => back[s]) };
  }

  /** ชิ้นเดียวทั้งใบ มีบาร์โค้ด และเป็นของใหม่ (ของเบิกจาก QA / Return บาร์โค้ดเหมือนของใหม่ ยิงแล้วแยกไม่ออก) */
  const one = (S, r) => !!r.u && C.need(r.u) === 1 && !C.bare(C.plain(r.u.items[0].s)) && !C.src(r.u.items[0].s);
  const next = (S, rows, sku, held) => rows.find((r) => r.k === 'go' && one(S, r) && r.u.items[0].s === sku && (!r.u.open || r.u.open === S.me) && !(held && held.has(r.id))) || null;

  G.PickCore = { SEQ, where, mate, read, one, next };
})(typeof window !== 'undefined' ? window : globalThis);
