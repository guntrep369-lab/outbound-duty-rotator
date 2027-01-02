/**
 * public/team/scan/scan-sync.js — คิวออฟไลน์ + รวมของหลายเครื่อง · เดินกับโหมดซ้อม (กติกาเดียวกับฐาน — พิสูจน์ใน team-scan-db.test.js)
 */
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-db.js';
import '../../public/team/scan/scan-sync.js';

const C = globalThis.ScanCore, D = globalThis.ScanDB, Y = globalThis.ScanSync, B = globalThis.ScanBox;
const L = (id, items, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', items: Object.entries(items).map(([s, q]) => ({ s, q })), ...o });
const net = (code) => Object.assign(new Error('Failed to fetch'), { code: code || '' });

/** ฐานกลางหนึ่งตัว หลายเครื่องต่อเข้ามา · dev.off = เน็ตหลุด · dev.trap(ev) = ทำให้ก้อนพัง */
async function world(labels) {
  const team = { mode: 'demo', me: async () => ({ member: { role: 'head', name: 'ก', active: true } }) }, server = D.mem(team, null);
  await server.load({ id: C.uid(), labels, names: { A: 'ของ A', B: 'ของ B' } }, 0);
  const dev = async (id, name, box) => {
    const d = { box: box || B.mem(), off: false, calls: 0, said: [], st: C.station(id, name), sent: [] };
    const api = { ...server, onChange: null, sync: async (rev, ev) => { d.calls++; if (d.off) throw net(); if (d.trap) { const e = d.trap(ev); if (e) throw e; } d.sent.push(ev.length); return JSON.parse(JSON.stringify(await server.sync(rev, JSON.parse(JSON.stringify(ev))))); } };
    d.y = await Y.open({ api, box: d.box, poll: 0, timer: () => 0, change: () => { d.last = C.settle(d.y ? d.y.db : { id: new Map() }, d.st, Date.now()) || d.last; }, refuse: (x) => d.said.push(...x) });
    d.scan = (...c) => { let r; c.forEach((k) => { r = C.scan(d.y.db, d.st, k, Date.now()); }); return r; };
    d.lab = (k) => C.byId(d.y.db, k);
    await d.y.flush();
    return d;
  };
  return { server, dev, all: async () => (await server.sync(0, [])).labels };
}

it('กลยุทธ์หยิบของ: เครื่องอื่นได้ตอนที่เปลี่ยน จอวาดใหม่ เปิดเครื่องใหม่ยังอยู่ · เครื่องที่จำไว้ตั้งแต่ก่อนมีกลยุทธ์ รับใหม่ทั้งชุดครั้งเดียว', async () => {
  const w = await world([L('T0001', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), jobs = [], box = B.mem(), G = { id: 'g1', n: 'ที่นอน', src: [], cats: ['mat'], z: [], add: [], cut: [], cars: [], one: '', mix: true, max: 8 }; expect(a.y.st().strat).toBe(null);
  const open = (b) => Y.open({ api: { ...w.server, onChange: null, sync: async (rev, e) => { revs.push(rev); return JSON.parse(JSON.stringify(await w.server.sync(rev, e))); } }, box: b, poll: 0, timer: (f, ms) => { if (ms === 1200) jobs.push(f); return 1; }, change: (x) => { said.push(x); } }); let revs = [], said = [];
  let y = await open(box); await y.flush(); said = []; await a.y.run((api, rev) => api.pick({ op: 'strat', l: [G], was: null }, rev)); expect(a.y.st().strat.l).toEqual([G]); await y.flush(); expect(y.st().strat.l).toEqual([G]); expect(said).toContain('data'); await y.flush(); expect(y.st().strat.l).toEqual([G]);
  jobs.forEach((f) => f()); y.stop(); y = await open(box); expect(y.st().strat.l).toEqual([G]); revs = []; await y.flush(); expect(revs[0]).toBeGreaterThan(0); y.stop();
  const old = B.mem(), snap = { ...(await box.get('snap')) }; delete snap.strat; await old.set('snap', snap); revs = []; y = await open(old); expect(y.db.L).toHaveLength(1); await y.flush(); expect(revs[0]).toBe(0); expect(y.st().strat.l).toEqual([G]); revs = []; await y.flush(); expect(revs[0]).toBeGreaterThan(0); y.stop();
});

it('ใบที่ตรวจไว้นานแล้วแต่ไฟล์วันนี้มีอีก (Business Idea ใช้เลขออเดอร์) ไม่หลุดจากที่จำไว้ในเครื่อง · ใบเก่าทั่วไปตัดทิ้งเหมือนเดิม', async () => {
  const w = await world([L('T0001', { A: 1 })]), box = B.mem(), jobs = [], old = new Date(Date.now() - 9 * 864e5).toISOString(), D = (id, day) => ({ ...L(id, { A: 1 }), st: 'done', at: old, day, rev: 1 });
  const y = await Y.open({ api: { ...w.server, onChange: null, sync: async () => ({ rev: 5, full: true, conf: {}, labels: [D('XX-1', C.dayOf(Date.now())), D('XX-2', C.dayOf(old))], items: [], bars: [], files: [], inbox: [], res: [] }) }, box, poll: 0, timer: (f, ms) => { if (ms === 1200) jobs.push(f); return 1; }, change: () => {} });
  await y.flush(); jobs.forEach((f) => f()); y.stop(); expect((await box.get('snap')).labels.map((l) => l.id)).toEqual(['XX-1']);
});

describe('เน็ตปกติ', () => {
  it('ยิงแล้วขึ้นฐาน อีกเครื่องเห็น', async () => {
    const w = await world([L('T0001', { A: 1, B: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), b = await w.dev('b', 'PDA 2');
    a.scan('T0001', 'A'); expect(a.y.st().wait).toBe(2); await a.y.flush(); expect(a.y.st().wait).toBe(0);
    await b.y.flush(); expect(b.lab('T0001').open_by).toBe('โต๊ะ 1'); expect(b.scan('T0001').view.t).toMatch(/โต๊ะ 1 ถือ/);
    expect(a.scan('B').sound).toBe('done'); await a.y.flush(); await b.y.flush(); expect(b.scan('T0001').view.t).toBe('ใบนี้ตรวจแล้ว');
  });
  it('กดเปิดใบเดียวกันพร้อมกัน — คนมาทีหลังรู้ทันทีหลังส่ง', async () => {
    const w = await world([L('T0001', { A: 2 })]), a = await w.dev('a', 'โต๊ะ 1'), b = await w.dev('b', 'PDA 2');
    a.scan('T0001', 'A'); b.scan('T0001', 'A'); await a.y.flush(); await b.y.flush();
    expect(b.last.view.t).toBe('โต๊ะ 1 เอาใบนี้ไปทำต่อแล้ว'); expect(b.st.cur).toBe(null); expect(b.lab('T0001').got).toEqual({ A: 1 });
  });
});

describe('เน็ตหลุด', () => {
  it('ยิงต่อได้ ขึ้นค้างส่ง · เน็ตกลับส่งเอง ยอดตรง', async () => {
    const w = await world([L('T0001', { A: 1 }), L('T0002', { B: 2 })]), a = await w.dev('a', 'โต๊ะ 1');
    a.off = true; expect(a.scan('T0001', 'A').sound).toBe('done'); await a.y.flush(); expect(a.y.st()).toMatchObject({ net: 'off', wait: 3 });
    a.scan('T0002', 'B', 'B'); await a.y.flush(); expect(a.y.st().wait).toBe(7); a.off = false; await a.y.flush();
    expect(a.y.st()).toMatchObject({ net: 'on', wait: 0 }); expect((await w.all()).map((l) => l.st)).toEqual(['done', 'done']); expect(a.said).toEqual([]);
  });
  it('คำตอบหายกลางทาง (ลงแล้วแต่เราไม่รู้) ส่งซ้ำ ไม่นับเบิ้ล', async () => {
    const w = await world([L('T0001', { A: 3 })]), a = await w.dev('a', 'โต๊ะ 1');
    a.scan('T0001', 'A'); const ev = await a.box.all(); await w.server.sync(0, JSON.parse(JSON.stringify(ev)));          // ลงฐานแล้ว แต่เครื่องยังคิดว่าค้าง
    await a.y.flush(); expect(a.y.st().wait).toBe(0); expect((await w.all())[0].got).toEqual({ A: 1 }); expect(a.lab('T0001').got).toEqual({ A: 1 }); expect(a.st.cur).toBe('T0001');
  });
  it('ปิดเครื่องทั้งที่ค้างส่ง เปิดใหม่คิวยังอยู่ ใบที่ถือค้างกลับมา', async () => {
    const w = await world([L('T0001', { A: 2 })]), box = B.mem(), a = await w.dev('a', 'โต๊ะ 1', box); await new Promise((r) => setTimeout(r));
    a.off = true; a.scan('T0001', 'A'); await a.y.flush(); a.y.stop(); await box.set('snap', { rev: 1, full: true, conf: {}, labels: (await w.all()), items: [{ s: 'A', n: 'ของ A' }], bars: [] });
    const a2 = await w.dev('a', 'โต๊ะ 1', box); C.adopt(a2.y.db, a2.st); expect(a2.st.cur).toBe('T0001'); expect(a2.st.view.t).toBe('อีก 1 ชิ้น');
    expect(a2.scan('A').sound).toBe('done'); await a2.y.flush(); expect((await w.all())[0].st).toBe('done');
  });
  it('สองเครื่องหลุดคนละใบ แล้วกลับมาพร้อมกัน รวมกันครบ', async () => {
    const w = await world([L('T0001', { A: 1 }), L('T0002', { A: 1 }), L('T0003', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), b = await w.dev('b', 'PDA 2');
    a.off = b.off = true; a.scan('T0001', 'A'); b.scan('T0002', 'A'); a.off = b.off = false; await Promise.all([a.y.flush(), b.y.flush()]); await a.y.flush(); await b.y.flush();
    for (const d of [a, b]) expect(['T0001', 'T0002', 'T0003'].map((k) => d.lab(k).st)).toEqual(['done', 'done', 'wait']);
  });
  it('ตรวจจบตอนไม่มีเน็ต แต่ใบถูกยกเลิกไปแล้ว — บอกให้ดึงกล่อง และขึ้นในเรื่องต้องจัดการ', async () => {
    const w = await world([L('T0001', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), h = await w.dev('h', 'หัวหน้า');
    a.off = true; a.scan('T0001', 'A'); C.change(h.y.db, h.st, ['T0001'], 'cancel', '', Date.now()); await h.y.flush();
    a.off = false; await a.y.flush(); expect(a.said).toEqual([{ id: 'T0001', t: 'ยกเลิกไปแล้ว', s: 'ดึงกล่องออกมา', bad: true }]); expect(C.chores(a.y.db).pull.map((u) => u.id)).toEqual(['T0001']);
  });
  it('ยกเลิกระหว่างที่เครื่องถืออยู่ — จอเครื่องนั้นแดงเอง', async () => {
    const w = await world([L('T0001', { A: 2 })]), a = await w.dev('a', 'โต๊ะ 1'), h = await w.dev('h', 'หัวหน้า');
    a.scan('T0001', 'A'); await a.y.flush(); await h.y.flush(); C.change(h.y.db, h.st, ['T0001'], 'cancel', '', Date.now()); await h.y.flush(); await a.y.flush();
    expect(a.last).toMatchObject({ sound: 'bad', loop: true }); expect(a.st.lock).toBeTruthy(); a.scan('CMD-GO'); await a.y.flush(); expect((await w.all())[0]).toMatchObject({ st: 'cancel', pull: false });
  });
});

describe('ตัวเสียไม่ขวางคิว', () => {
  it('ก้อนโดนปฏิเสธทั้งก้อน → ส่งทีละตัว แยกเฉพาะตัวเสียไว้ ตัวอื่นลงครบ', async () => {
    const w = await world([L('T0001', { A: 1 }), L('T0002', { B: 1 })]), a = await w.dev('a', 'โต๊ะ 1'); a.off = true; a.scan('T0001', 'A', 'XXXXX', 'T0002', 'B');
    a.trap = (ev) => (ev.some((e) => e.k === 'unknown') ? net('22P02') : null); a.off = false; await a.y.flush();
    expect(a.y.st()).toMatchObject({ net: 'on', wait: 0, bad: 1 }); expect((await a.box.bads())[0]).toMatchObject({ k: 'unknown', s: 'XXXXX' }); expect((await w.all()).map((l) => l.st)).toEqual(['done', 'done']);
  });
  it('หลุดล็อกอิน / ฐานช้า = เก็บคิวไว้ ไม่ทิ้งสักตัว', async () => {
    const w = await world([L('T0001', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1');
    for (const c of ['42501', 'PGRST301', 'PGRST202', '57014', '']) { a.trap = () => net(c); a.scan('CMD-GO'); if (!a.lab('T0001').open) a.scan('T0001'); await a.y.flush(); expect(a.y.st().wait, c).toBe(1); expect(a.y.st().net).toBe(/42501|PGRST3/.test(c) ? 'auth' : 'off'); }
    a.trap = null; await a.y.flush(); expect(a.y.st()).toMatchObject({ net: 'on', wait: 0, bad: 0 });
  });
});

it('จับคู่บาร์โค้ด / ตั้งค่า ถึงทุกเครื่อง และมีผลทันที', async () => {
  const w = await world([L('T0001', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), h = await w.dev('h', 'หัวหน้า');
  expect(a.scan('T0001', '8850001').sound).toBe('warn'); await a.y.flush(); await h.y.flush(); expect(h.y.st().bars.filter((b) => !b.sku).map((b) => b.code)).toEqual(['8850001']);
  await h.y.run((api, rev) => api.match('8850001', 'A', rev)); await h.y.run((api, rev) => api.conf({ cartons: ['XL'] }, rev)); await a.y.flush();
  expect(a.scan('8850001').sound).toBe('done'); a.scan('BOX-XL'); expect(a.lab('T0001').carton).toBe('XL');
  await h.y.run((api, rev) => api.match('8850001', '', rev)); await a.y.flush(); expect(C.resolve(a.y.db, '8850001').type).toBe('unknown');
});

it('สุ่ม 3 เครื่อง เน็ตติด ๆ ดับ ๆ สุดท้ายทุกเครื่องเห็นเท่าฐาน ไม่มีใบเกิน', async () => {
  let s = 5; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n);
  const ids = Array.from({ length: 12 }, (_, i) => 'T00' + (10 + i)), w = await world(ids.map((id, i) => L(id, { A: 1 + i % 2, B: 1 + i % 3 })));
  const devs = [await w.dev('a', 'โต๊ะ 1'), await w.dev('b', 'PDA 2'), await w.dev('c', 'PDA 3')], codes = [...ids, 'A', 'A', 'A', 'B', 'B', 'B', 'CMD-GO', 'CMD-HOLD'];
  for (let i = 0; i < 1500; i++) {
    const d = devs[R(3)]; if (R(12) === 0) d.off = !d.off; d.scan(codes[R(codes.length)]);
    if (d.st.view && d.st.view.take && R(4) === 0) C.take(d.y.db, d.st, d.st.view.take, Date.now());
    if (R(3) === 0) await d.y.flush();
    if (R(150) === 0) { const h = devs[0]; C.change(h.y.db, h.st, [ids[R(12)]], 'cancel', '', Date.now()); }
  }
  for (let k = 0; k < 2; k++) for (const d of devs) { d.off = false; await d.y.flush(); }
  const real = await w.all(); expect(real.filter((l) => l.st === 'done').length).toBeGreaterThan(3);
  for (const d of devs) for (const l of real) { const u = d.lab(l.id); expect([u.st, u.got, u.open || null, u.pull]).toEqual([l.st, l.got, l.open || null, l.pull]); }
  for (const l of real) { expect(l.items.every((i) => (l.got[i.s] || 0) <= i.q)).toBe(true); if (l.st === 'done') expect(C.left(l)).toBe(0); }
});

describe('ดักไฟล์โลจิส', () => {
  it('กดว่าเช็กแล้วที่เครื่องเดียว ทุกเครื่องเลิกเตือน · ปิดแล้วเปิดใหม่ยังจำ · ออเดอร์ซ้ำที่หัวหน้าเลือกแล้วทุกเครื่องยิงได้', async () => {
    const w = await world([L('T0001', { A: 1 }, { con: 'KEX2512690001' })]), box = B.mem(), a = await w.dev('a', 'โต๊ะ 1', box), b = await w.dev('b', 'PDA 2'); expect(a.y.st().acks).toEqual({}); expect(b.lab('T0001').con).toBe('KEX2512690001');
    await a.y.run((api, rev) => api.ok('con:KEX251269', '0004', rev)); await b.y.flush(); expect(b.y.st().acks).toEqual({ 'con:KEX251269': '0004' }); await b.y.run((api, rev) => api.ok('cut:Best:2026-12-25', '', rev)); await a.y.flush(); expect(a.y.st().acks).toEqual({ 'con:KEX251269': '0004', 'cut:Best:2026-12-25': '' });
    a.scan('T0001', 'A'); await a.y.flush(); await w.server.load({ id: C.uid(), labels: [L('T0002', { A: 1 }, { so: 'SO-T0001' })], names: {} }, 0); await b.y.flush(); expect(b.lab('T0002').re).toMatchObject({ l: 'T0001', st: 'done' }); expect(b.scan('T0002').view.t).toMatch(/รอหัวหน้า/); b.scan('T0002');
    await a.y.flush(); C.emit(a.y.db, a.st, Date.now(), 'restore', 'T0002'); await a.y.flush(); await b.y.flush(); expect(b.lab('T0002')).toMatchObject({ st: 'wait', re: null }); expect(b.scan('T0002', 'A').sound).toBe('done');
    a.y.stop(); const c = await w.dev('a', 'โต๊ะ 1', box); expect(c.y.st().acks).toEqual({ 'con:KEX251269': '0004', 'cut:Best:2026-12-25': '' });
  });
  it('ฐานที่ยังไม่มีส่วนนี้: ไม่เตือน ไม่พัง', async () => { const w = await world([L('T0001', { A: 1 })]), was = w.server.sync; w.server.sync = async (...x) => { const r = await was(...x); delete r.acks; return r; }; const a = await w.dev('a', 'โต๊ะ 1'); expect(a.y.st().acks).toBeNull(); a.scan('T0001', 'A'); await a.y.flush(); expect(a.lab('T0001').st).toBe('done'); });
});

describe('ใบหยิบของ', () => {
  const go = (d, labs, kind) => d.y.run((api, rev) => api.pick({ op: 'new', sn: d.st.name, sheets: [{ id: C.uid(), kind: kind || 'small', x: { cars: ['KEX'], day: C.dayOf(Date.now()) }, labs }] }, rev));
  it('ออกใบเครื่องหนึ่ง อีกเครื่องเห็นใบและรู้ว่าหยิบไปแล้ว · ออกซ้อนไม่ได้ · ปิดเปิดหน้าใหม่ยังจำ · ยกเลิกแล้วกลับมารอ', async () => {
    const w = await world([L('T0001', { A: 1, B: 2 })]), a = await w.dev('a', 'โต๊ะ 1'), box = B.mem(), b = await w.dev('b', 'PDA 2', box); expect(a.y.st().picks).toEqual([]);
    await go(a, { T0001: { B: 2 } }); await b.y.flush(); expect(b.y.st().picks).toMatchObject([{ no: 1, kind: 'small', sn: 'โต๊ะ 1', labs: { T0001: { B: 2 } } }]); expect(b.lab('T0001').pk).toEqual({ B: 2 });
    await expect(go(b, { T0001: { B: 1 } })).rejects.toThrow(/ยอดเพิ่งเปลี่ยน/);
    await new Promise((r) => setTimeout(r, 0)); const id = a.y.st().picks[0].id; await a.y.run((api, rev) => api.pick({ op: 'off', id }, rev)); await b.y.flush(); expect(b.y.st().picks).toMatchObject([{ id, off: true }]); expect(b.lab('T0001').pk).toBe(null);
    a.scan('T0001', 'A'); await a.y.flush(); expect(a.lab('T0001').got).toEqual({ A: 1 });
  });
  it('เลือกว่าสินค้าอยู่ใบไหน ถึงทุกเครื่อง', async () => {
    const w = await world([L('T0001', { A: 1 })]), a = await w.dev('a', 'โต๊ะ 1'), b = await w.dev('b', 'PDA 2'); await a.y.run((api, rev) => api.pick({ op: 'kind', s: 'A', k: 'small' }, rev)); await b.y.flush(); expect([a.y.db.P.A.k, b.y.db.P.A.k, b.y.db.P.A.n]).toEqual(['small', 'small', 'ของ A']);
  });
  it('ฐานที่ยังไม่มีส่วนนี้: picks = null หน้าใช้ดูกับพิมพ์อย่างเดียว ไม่พัง', async () => {
    const w = await world([L('T0001', { A: 1 })]), y = await Y.open({ api: { ...w.server, onChange: null, sync: async (rev, ev) => { const r = await w.server.sync(rev, ev); delete r.picks; return r; } }, box: B.mem(), poll: 0, timer: () => 0, change: () => {}, refuse: () => {} }); await y.flush(); expect(y.st().picks).toBe(null); y.stop();
  });
});

describe('โลจิสแจ้งผ่านลิงก์', () => {
  const K = 'x'.repeat(30), tell = (w, act, codes, o) => w.server.tell(K, { id: C.uid(), who: 'นิด', act, codes, ...o });
  it('เครื่องที่ถือใบนั้นอยู่ร้องและหยุดเอง · ทุกเครื่องเห็นว่าใครแจ้ง · ปิดแล้วเปิดใหม่ยังอยู่', async () => {
    const w = await world([L('T0001', { A: 2 }), L('T0002', { A: 1 })]); await w.server.tellLink(K); const box = B.mem(), a = await w.dev('a', 'โต๊ะ 1', box), b = await w.dev('b', 'PDA 2');
    a.scan('T0001', 'A'); await a.y.flush(); expect(a.y.st().notes).toEqual([]);
    await tell(w, 'cancel', ['SO-T0001', 'T0009']); a.last = null; await a.y.flush(); await b.y.flush(); expect(a.last).toBeTruthy(); expect(a.st.cur).toBeFalsy(); expect(a.lab('T0001')).toMatchObject({ st: 'cancel', pull: true }); expect(b.scan('T0001').view.t).toMatch(/ยกเลิก/);
    const see = (d) => d.y.st().notes.map((n) => [n.c, n.who, C.noteNow(n, d.lab)]).sort(); expect(see(b)).toEqual([['SO-T0001', 'นิด', 'pull'], ['T0009', 'นิด', 'wait']]);
    C.emit(b.y.db, b.st, Date.now(), 'pulled', 'T0001'); expect(see(b)[0][2]).toBe('out'); await b.y.flush(); await a.y.flush(); expect(see(a)[0][2]).toBe('out');
    await tell(w, 'back', ['SO-T0001']); await b.y.flush(); const n = b.y.st().notes.find((x) => x.st === 'ask'); await b.y.run((api, rev) => api.note({ op: 'take', b: n.b, c: n.c }, rev)); expect(see(b)).toEqual([['SO-T0001', 'นิด', 'took'], ['SO-T0001', 'นิด', 'undo'], ['T0009', 'นิด', 'wait']]); expect(b.lab('T0001').st).toBe('wait');
    a.y.stop(); const c = await w.dev('a', 'โต๊ะ 1', box); expect(see(c)).toEqual(see(b));
  });
  it('แจ้งยกเลิกตอนโต๊ะเน็ตหลุดและแพ็กจนครบไปแล้ว: เน็ตกลับมาแล้วรู้ว่าต้องดึงกล่อง', async () => {
    const w = await world([L('T0001', { A: 1 })]); await w.server.tellLink(K); const a = await w.dev('a', 'โต๊ะ 1'); a.off = true; a.scan('T0001', 'A'); await a.y.flush();
    await tell(w, 'cancel', ['T0001']); a.off = false; await a.y.flush(); expect(a.lab('T0001').st).toBe('cancel'); expect(a.said.length).toBeGreaterThan(0);
  });
  it('ฐานที่ยังไม่มีส่วนนี้: ไม่มีอะไรพัง และไม่เสนอให้จำเลข', async () => {
    const w = await world([L('T0001', { A: 1 })]), was = w.server.sync; w.server.sync = async (...x) => { const r = await was(...x); delete r.notes; return r; }; const a = await w.dev('a', 'โต๊ะ 1'); expect(a.y.st().notes).toBeNull(); a.scan('T0001', 'A'); await a.y.flush(); expect(a.lab('T0001').st).toBe('done');
  });
});
