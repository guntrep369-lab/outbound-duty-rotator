/**
 * ยิงตรวจสินค้า: โหมดซ้อม (scan-db.js mem) กับฐานจริง (scan_* ใน supabase/team.sql บน PGlite) ต้องให้ผลเหมือนกันทุกช่อง
 * เดินเรื่องเดียวกันสองทางแล้วเทียบ + สุ่มเหตุการณ์จากหลายเครื่อง (รวมของที่ผิดกติกา) เทียบทุกก้าว
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-read.js';
import '../../public/team/scan/scan-db.js';

const C = globalThis.ScanCore, D = globalThis.ScanDB;
const HEAD = '00000000-0000-4000-8000-000000000001', LEAD = '00000000-0000-4000-8000-000000000002', STAFF = '00000000-0000-4000-8000-000000000003', VIEW = '00000000-0000-4000-8000-000000000004', OUT = '00000000-0000-4000-8000-000000000005';
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [LEAD]: ['lead', 'กะเช้า ข'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] };

let pg, real, demo, uid = HEAD, now = 0;
beforeAll(async () => {
  pg = await teamPg([[HEAD, 'h@x.co'], [LEAD, 'l@x.co'], [STAFF, 's@x.co'], [VIEW, 'v@x.co'], [OUT, 'o@x.co']]);
  await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; }
    catch (e) { const x = new Error(e.message); x.code = e.code; throw x; }
  } });
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null }) }, null, { now: () => now || Date.now() });
}, 60000);

/** ตัดของที่ต่างกันได้โดยธรรมชาติ: เวลาของเซิร์ฟเวอร์ · รหัสเหตุการณ์ที่ฐานสร้างเอง */
const clean = (v) => JSON.parse(JSON.stringify(v, (k, x) => (['now', 'up_at'].includes(k) ? undefined : ['at', 't', 'used', 'took'].includes(k) && typeof x === 'string' ? 'T' : x)));
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
async function both(f, note) {
  const run = async (api) => { try { return { ok: await f(api) }; } catch (e) { return { err: e.message, code: e.code }; } };
  const a = await run(real), b = await run(demo);
  const strip = (r) => { const o = sortKeys(clean(r)); if (o.ok && o.ok.res) o.ok.res.forEach((x) => { delete x.err; }); return o; };
  expect(strip(b), note).toEqual(strip(a));
  return a.err ? a : a.ok;
}
const L = (id, items, o) => ({ id, code: id, so: 'SO-' + id.slice(-3), car: 'KEX', items: Object.entries(items).map(([s, q]) => ({ s, q })), ...o });
const load = (labels, o) => { const id = C.uid(); return both((api) => api.load({ id, name: 'ไฟล์.xlsx', labels, names: { BED5: 'ที่นอน A 5 ฟุต', BED6: 'ที่นอน A 6 ฟุต', PIL: 'หมอน B' }, ...o }, 0)); };
const ev = (k, l, o) => ({ id: C.uid(), k, l, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o });
const sync = (list, rev = 0) => both((api) => api.sync(rev, list));
const lab = (r, id) => r.labels.find((x) => x.id === id);

describe('เรื่องเดียวกันสองทาง', () => {
  it('ดูก่อนลงจริง ไม่เปลี่ยนอะไร · ลงแล้วได้ตามที่ดู · กดซ้ำ (เน็ตหลุดตอนรอ) ได้ผลเดิม', async () => {
    const f = [L('K001', { bed5: 1, PIL: 2 }), L('K002', { BED6: 1 }), L('K003', { PIL: 1 }, { st: 'cancel' }), L('K004', { PIL: 1 }, { st: 'post', to: '2026-12-27' }), L('K005', { PIL: 0 }), L('K001', { PIL: 1 })];
    const dry = await load(f, { dry: true }); expect(dry.sum).toMatchObject({ add: ['K001', 'K002'], can: ['K003'], post: ['K004'], bad: ['K005', 'K001'] });
    expect((await sync([])).labels).toEqual([]);
    const id = C.uid(), p = { id, name: 'a', labels: f, names: { PIL: 'หมอน B' } };
    const r = await both((api) => api.load(p, 0)); expect(r.sum).toEqual(dry.sum); expect(r.labels).toHaveLength(4);
    expect((await both((api) => api.load(p, 0))).sum).toEqual(dry.sum); expect(lab(r, 'K001').items).toEqual([{ s: 'BED5', q: 1 }, { s: 'PIL', q: 2 }]);
  });
  it('ยิงครบใบ · ส่งซ้ำไม่นับเบิ้ล · ตัวที่เสียไม่ขวางตัวถัดไป', async () => {
    const e = [ev('open', 'K001'), ev('ok', 'K001', { s: 'BED5' }), { id: 'พัง', k: 'ok' }, ev('ok', 'K001', { s: 'BED5' }), ev('อะไร', 'K001'), ev('hand', 'K001', { s: 'PIL', n: 2 }), ev('done', 'K001'), ev('open', 'ไม่มีใบนี้'), ev('carton', 'K001', { x: { c: 'M' } })];
    const r = await sync(e); expect(r.res.map((x) => x.no || '')).toEqual(['', '', 'bad', 'over', 'bad', '', '', 'nolabel', '']);
    expect(lab(r, 'K001')).toMatchObject({ st: 'done', sn: 'โต๊ะ 1', got: { BED5: 1, PIL: 2 }, carton: 'M' });
    const again = await sync(e); expect(again.res).toEqual(r.res.map((x) => { const o = { ...x }; delete o.err; return o; }).map((x) => expect.objectContaining(x))); expect(lab(again, 'K001').got).toEqual({ BED5: 1, PIL: 2 });
  });
  it('สองเครื่องแย่งใบเดียวกัน — คนแรกได้ คนที่สองรู้ทันที · เอามาทำต่อได้', async () => {
    const B = { st: 'b', sn: 'PDA 2' };
    const r = await sync([ev('open', 'K002'), ev('open', 'K002', B), ev('ok', 'K002', { s: 'BED6', ...B })]); expect(r.res.map((x) => x.no || '')).toEqual(['', 'held', 'held']); expect(lab(r, 'K002').open_by).toBe('โต๊ะ 1');
    const q = await sync([ev('take', 'K002', B), ev('ok', 'K002', { s: 'BED6' }), ev('ok', 'K002', { s: 'BED6', ...B }), ev('done', 'K002', B)]); expect(q.res.map((x) => x.no || '')).toEqual(['', 'held', '', '']); expect(lab(q, 'K002').sn).toBe('PDA 2');
  });
  it('ไฟล์รอบสอง: เพิ่ม ยกเลิก เลื่อน กลับมาส่ง ของเปลี่ยน ไม่มีในไฟล์ — ใบที่ตรวจแล้วไม่ถูกล้าง', async () => {
    await load([L('K010', { PIL: 1 }), L('K011', { PIL: 1 }), L('K012', { PIL: 1 }), L('K013', { PIL: 3 })]);
    await sync([ev('open', 'K010'), ev('ok', 'K010', { s: 'PIL' }), ev('done', 'K010'), ev('open', 'K013'), ev('ok', 'K013', { s: 'PIL' })]);
    const f = [L('K001', { BED5: 2 }), L('K002', { BED6: 1 }, { st: 'cancel' }), L('K003', { PIL: 1 }), L('K010', { PIL: 1 }, { st: 'post', to: '2026-12-30' }), L('K011', { PIL: 2 }), L('K013', { PIL: 2 }), L('K020', { PIL: 1 })];
    const r = await load(f);
    expect(r.sum).toMatchObject({ add: ['K020'], can: ['K002'], post: ['K010'], back: ['K003'], chg: ['K011', 'K013'], late: ['K001'], pull: ['K002', 'K010'], gone: ['K012'], same: 0 });
    expect(lab(r, 'K001')).toMatchObject({ st: 'done', got: { BED5: 1, PIL: 2 }, chg: [{ s: 'BED5', q: 2 }] }); expect(lab(r, 'K013')).toMatchObject({ got: {}, open: 'a', items: [{ s: 'PIL', q: 2 }] });
    const again = await load(f); expect(again.sum).toMatchObject({ add: [], can: [], post: [], back: [], chg: [], late: [], pull: [], same: 7 });
    // ใช้ของเดิม → โหลดไฟล์เดิมอีกไม่ถามซ้ำ · ของเปลี่ยนอีกแบบถึงถาม
    const k = await sync([ev('keep', 'K001')]); expect(lab(k, 'K001').chg).toBeUndefined(); expect((await load(f)).sum.late).toEqual([]);
    expect((await load([L('K001', { BED5: 3 })])).sum.late).toEqual(['K001']);
    const z = await sync([ev('reset', 'K001')]); expect(lab(z, 'K001')).toMatchObject({ st: 'wait', got: {}, items: [{ s: 'BED5', q: 3 }] });
  });
  it('เรายกเลิกเอง ไฟล์คืนให้ไม่ได้ · ไฟล์ยกเลิก ไฟล์คืนได้ · คืนก่อนดึงกล่อง = ยังตรวจแล้ว', async () => {
    await sync([ev('set-cancel', 'K011'), ev('set-post', 'K012', { x: { to: '2026-12-29' } })]);
    const r = await load([L('K011', { PIL: 2 }), L('K012', { PIL: 1 }), L('K002', { BED6: 1 })]); expect(r.sum).toMatchObject({ hand: ['K011', 'K012'], back: ['K002'] }); expect(lab(r, 'K002')).toMatchObject({ st: 'done', pull: false }); expect(lab(r, 'K012')).toMatchObject({ st: 'post', to_day: '2026-12-29' });
    await sync([ev('set-cancel', 'K002')]); const q = await sync([ev('pulled', 'K002'), ev('restore', 'K002')]); expect(lab(q, 'K002')).toMatchObject({ st: 'wait', got: {}, sn: '' });
  });
  it('เน็ตหลุดแล้วส่งทีหลัง ใบถูกยกเลิกไปก่อน = ไม่นับ แต่ขึ้นให้ดึงกล่อง · ของในใบเปลี่ยน = พักไว้ให้ตรวจใหม่', async () => {
    await load([L('K030', { PIL: 1 }), L('K031', { PIL: 1 })]); await load([L('K030', { PIL: 1 }, { st: 'cancel' })]);
    const r = await sync([ev('open', 'K030'), ev('ok', 'K030', { s: 'PIL' }), ev('done', 'K030')]); expect(r.res.map((x) => x.no)).toEqual(['cancel', 'cancel', 'cancel']); expect(lab(r, 'K030').pull).toBe(true);
    const o = [ev('open', 'K031'), ev('ok', 'K031', { s: 'PIL' })]; await sync(o); await load([L('K031', { PIL: 2 })]);
    const q = await sync([ev('done', 'K031')]); expect(q.res[0].no).toBe('short'); expect(lab(q, 'K031')).toMatchObject({ st: 'hold', why: 'ของในใบเปลี่ยน ตรวจใหม่' });
  });
  it('บาร์โค้ดที่ไม่รู้จัก: รวมเป็นเลขเดียว นับครั้ง · หัวหน้าจับคู่ครั้งเดียว ทุกเครื่องได้', async () => {
    await sync([ev('unknown', null, { s: '8850001' }), ev('unknown', 'K020', { s: '8850001' }), ev('nolabel', null, { s: 'K099' }), ev('unknown', null, { s: '777777' })]);
    const r = await sync([]); expect(r.bars.map((b) => [b.code, b.kind, b.n, b.label])).toEqual([['777777', 'item', 1, ''], ['8850001', 'item', 2, 'K020'], ['K099', 'label', 1, '']]);
    uid = STAFF; expect((await both((a) => a.match('8850001', 'PIL', 0))).err).toMatch(/เฉพาะหัวหน้า/); uid = LEAD;
    expect((await both((a) => a.match('8850001', 'ไม่มี', 0))).err).toMatch(/ไม่พบสินค้า/); expect((await both((a) => a.match('PIL', 'BED5', 0))).err).toMatch(/รหัสสินค้าอยู่แล้ว/); expect((await both((a) => a.match('K020', 'BED5', 0))).err).toMatch(/ใบปะหน้า/);
    const m = await both((a) => a.match('8850001', 'PIL', 0)); expect(m.bars.find((b) => b.code === '8850001').sku).toBe('PIL');
    expect((await both((a) => a.match('777777', '', 0))).bars.some((b) => b.code === '777777')).toBe(false);
    uid = HEAD; const l = await load([L('K099', { PIL: 1 })]); expect(l.bars.some((b) => b.code === 'K099')).toBe(false);       // ใบมาแล้ว เรื่องจบ
  });
  it('สิทธิ์: พนักงานยิงได้ ยกเลิกใบไม่ได้ · คนดูอย่างเดียวอ่านได้ ยิงไม่ได้ · คนนอกไม่ได้อะไรเลย', async () => {
    uid = STAFF; const r = await sync([ev('open', 'K020'), ev('set-cancel', 'K020'), ev('ok', 'K020', { s: 'PIL' }), ev('done', 'K020')]); expect(r.res.map((x) => x.no || '')).toEqual(['', 'role', '', '']);
    expect((await both((a) => a.conf({ keep: 60 }, 0))).code).toBe('42501');
    uid = VIEW; expect((await sync([])).labels.length).toBeGreaterThan(5); expect((await sync([ev('open', 'K012')])).code).toBe('42501'); expect((await load([L('K777', { PIL: 1 })])).code).toBe('42501');
    uid = OUT; expect((await sync([])).code).toBe('42501'); uid = HEAD;
  });
  it('Business Idea สองกล่องเลขเดียวกัน + เวลารถทุกเจ้า: ฐานรับได้โดยไม่ต้องแก้อะไร · ของแต่ละกล่องแยกกัน', async () => {
    const B = (id, items, o) => L(id, items, { code: 'XX-1', so: 'XX-1', car: 'Business Idea', lab: 'กล่อง ' + (id.split('#')[1] || 1) + '/2', ...o });
    await load([B('XX-1', { BED5: 1 }), B('XX-1#2', { PIL: 1 }), L('99000000000001', { PIL: 1 }, { car: 'Best', so: 'XX-9' })]);
    const r = await sync([ev('open', 'XX-1#2'), ev('ok', 'XX-1#2', { s: 'PIL' }), ev('done', 'XX-1#2')]); expect([lab(r, 'XX-1').st, lab(r, 'XX-1#2').st, lab(r, 'XX-1#2').lab]).toEqual(['wait', 'done', 'กล่อง 2/2']);
    expect((await load([B('XX-1', { BED5: 1 })])).sum).toMatchObject({ same: 1, gone: [] }); expect((await load([B('XX-1#2', { PIL: 1 })])).sum.gone).toEqual(['XX-1']);     // Best ไม่โดนนับว่าหาย เพราะไฟล์นี้ไม่มี Best
    expect((await both((a) => a.find('xx-1'))).map((l) => l.id).sort()).toEqual(['XX-1', 'XX-1#2']);
    expect((await both((a) => a.conf({ trucks: { KEX: '16:00', Best: '14:00', 'Business Idea': '17:30' } }, 0))).conf.trucks['Business Idea']).toBe('17:30');
  });
  it('รถบริษัท: ที่นอนชิ้นละใบ ของแถมแบ่งกล่อง ชื่อรถ · ยิงลงช่อง · ไฟล์รอบสองเอาชิ้นหนึ่งออก = ยกเลิกเฉพาะใบนั้น — ฐานรับได้โดยไม่ต้องแก้อะไร', async () => {
    const F = globalThis.ScanRead, H = F.HEAD, row = (o) => H.map((h) => (o[h] === undefined ? '' : o[h])), T = (s, q) => row({ ขนส่ง: 'รถบริษัท', เลขออเดอร์: 'XX-6', ชื่อรถ: 'รถ 1', รหัสสินค้า: s, จำนวน: q, ชื่อสินค้า: s }), file = (rows, old) => F.fit(F.read([H, ...rows], { today: C.dayOf(Date.now()), cars: F.CARS }).labels, old);
    const a = await load(file([T('BED6', 2), T('FRE1', 3)], [])); expect(a.sum.add).toEqual(['XX-6#T1', 'XX-6#T2', 'XX-6#TG']); expect(lab(a, 'XX-6#TG')).toMatchObject({ code: 'XX-6', truck: 'รถ 1', lab: 'ของแถม', multi: true });
    const g = (k, o) => ev(k, 'XX-6#TG', o), r = await sync([g('open', { x: { slot: 3 } }), g('ok', { s: 'FRE1', x: { slot: 3 } }), g('slotbad', { s: 'FRE1' }), g('newbox', { n: 2 }), g('ok', { s: 'FRE1', n: 2 }), g('done'), ev('newbox', 'XX-6#T1')]);
    expect(r.res.map((x) => x.no || '')).toEqual(['', '', '', '', '', '', 'held']); expect(lab(r, 'XX-6#TG')).toMatchObject({ st: 'done', boxes: [{ FRE1: 1 }, { FRE1: 2 }] });
    const old = r.labels.map(C.mk), b = await load(file([T('BED6', 1), T('FRE1', 3)], old)); expect(b.sum).toMatchObject({ add: [], can: ['XX-6#T2'], chg: [], late: [], same: 2 }); expect(lab(b, 'XX-6#T2').st).toBe('cancel');
    expect((await load(file([T('BED6', 2), T('FRE1', 3)], b.labels.map(C.mk)))).sum).toMatchObject({ add: [], back: ['XX-6#T2'], late: [] }); expect((await both((x) => x.conf({ trucks: { รถบริษัท: '09:30' } }, 0))).conf.trucks.รถบริษัท).toBe('09:30');
  });
  it('ยอดรายวันให้สมุดกะ: นับเป็นออเดอร์ ไม่นับยกเลิก / เลื่อน · ตรวจช้ากว่าวันส่งนับวันที่ตรวจ · หลังเที่ยงคืนถึงตี 5 ยังเป็นวันก่อน · ผิดซ้ำใบเดิมรวมแถวเดียว', async () => {
    const d = C.dayOf(Date.now()), day = (n) => C.dayOf(Date.now() + n * 864e5), at = (n, hm) => new Date(day(n) + 'T' + hm + ':00+07:00').toISOString();
    await load([L('D01', { BED5: 1 }, { so: 'SO-D1', day: day(-3) }), L('D02', { PIL: 2 }, { so: 'SO-D1', day: day(-3) }), L('D03', { PIL: 1 }, { so: 'SO-D2', day: day(-3) }), L('D04', { PIL: 1 }, { so: 'SO-D3', day: day(-3), st: 'cancel' }), L('D05', { BED6: 1 }, { so: 'SO-D4', day: day(-3) }), L('D06', { PIL: 3 }, { so: '', day: day(-2) })]);
    const run = (id, its, n, hm) => sync([ev('open', id, { t: at(n, hm) }), ...its.map(([s, q]) => ev('hand', id, { s, n: q, t: at(n, hm) })), ev('done', id, { t: at(n, hm) })]);
    await run('D01', [['BED5', 1]], -3, '14:00'); await run('D02', [['PIL', 2]], -2, '00:40'); await run('D05', [['BED6', 1]], -2, '09:00');
    await sync([ev('size', 'D01', { s: 'BED6', x: { want: 'BED5' }, t: at(-3, '13:58') }), ev('size', 'D01', { s: 'BED6', x: { want: 'BED5' }, t: at(-3, '13:59') }), ev('over', 'D02', { s: 'PIL', t: at(-2, '00:39') }), ev('item', null, { s: 'PIL', t: at(-2, '10:00') }), ev('item', 'ไม่มีใบ', { s: 'PIL', t: at(-2, '10:00') })]);
    const r = await both((a) => a.day(day(-3), day(-3))), of = (x, n) => x.days.find((y) => y.d === day(n));
    expect(of(r, -3)).toEqual({ d: day(-3), so: 2, done: 1, qty: 4 }); expect(r.names).toEqual({ BED5: 'ที่นอน A 5 ฟุต', BED6: 'ที่นอน A 6 ฟุต', PIL: 'หมอน B' });
    expect(r.bad.map((b) => [b.k, b.l, b.so, b.s, b.w, b.n])).toEqual([['size', 'D01', 'SO-D1', 'BED6', 'BED5', 2], ['over', 'D02', 'SO-D1', 'PIL', undefined, 1]]);
    const q = await both((a) => a.day(day(-2), day(-2))); expect(of(q, -2)).toEqual({ d: day(-2), so: 2, done: 1, qty: 4 }); expect(q.bad.map((b) => [b.k, b.l])).toEqual([['over', 'D02'], ['item', undefined]]);
    for (const [a, b] of [[d, day(-1)], [day(-70), d], [null, d]]) expect((await both((x) => x.day(a, b))).code).toBe('P0001');
    uid = OUT; try { const o = await real.day(day(-3), d); expect(o).toEqual({ days: [], bad: [], names: {} }); expect((await demo.day(day(-3), d).catch((e) => e)).code).toBe('42501'); } finally { uid = HEAD; }
  });
  it('ตั้งค่า ประวัติ ค้นหา', async () => {
    expect((await both((a) => a.conf({ trucks: { KEX: '13:00' }, cartons: ['S', 'M', 'L'], keep: 60 }, 0))).conf).toEqual({ trucks: { KEX: '13:00' }, cartons: ['S', 'M', 'L'], keep: 60 });
    for (const bad of [{ trucks: { KEX: '25:00' } }, { cartons: ['ใหญ่'] }, { keep: 5 }, { trucks: { KEX: '' } }]) expect((await both((a) => a.conf(bad, 0))).code).toBe('P0001');
    const s = await both(async (a) => { const o = await a.story('K001'); o.ev.forEach((e) => { if (e.x && e.x.src === 'file') delete e.id; }); return o; }); expect(s.ev.map((e) => e.k)).toContain('late'); expect(s.label.who).toBe('');
    expect((await both((a) => a.find('k00'))).length).toBe(0); expect((await both((a) => a.find('so-001'))).map((l) => l.id)).toEqual(['K001']);
  });
});

it('สุ่ม 120 รอบ รอบละ 25 เหตุการณ์ จาก 3 เครื่อง + โหลดไฟล์แทรก — ผลเท่ากันทุกก้าว', async () => {
  let s = 99; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), pick = (a) => a[R(a.length)];
  const ids = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z5#2'], sku = ['BED5', 'BED6', 'PIL'], K = C.KINDS.concat('ok ok ok ok ok ok open open open done done done take take hand hand restore restore reset'.split(' ')), ST = [['a', 'โต๊ะ 1'], ['b', 'PDA 2'], ['c', 'PDA 3']];
  const file = () => ids.filter(() => R(5)).map((id) => L(id, { [pick(sku)]: 1 + R(2), [pick(sku)]: 1 + R(2) }, { code: id.split('#')[0], so: id.startsWith('Z5') ? 'Z5' : 'SO-' + id, car: id.startsWith('Z5') ? 'Business Idea' : id === 'Z4' ? 'Best' : 'KEX', lab: id.startsWith('Z5') ? 'กล่อง ' + (id.split('#')[1] || 1) + '/2' : '', multi: id === 'Z6', st: pick(['wait', 'wait', 'wait', 'cancel', 'post']), to: pick(['', '2026-12-01', '2027-01-15']), note: pick(['', 'ก']) }));
  await load(file()); const seen = {};
  for (let i = 0; i < 120; i++) {
    uid = pick([HEAD, HEAD, LEAD, STAFF]);
    if (R(6) === 0) await load(file().concat(L('Z9', { PIL: 1 })));
    const list = Array.from({ length: 25 }, () => { const [st, sn] = pick(ST), k = pick(K); return ev(k, k === 'unknown' && R(2) ? null : pick(ids), { st, sn, s: pick(sku), n: ['ok', 'hand', 'newbox'].includes(k) ? 1 + R(2) : undefined, x: k === 'carton' ? { c: 'M' } : k === 'set-post' ? { to: '2026-12-01' } : k === 'hold' ? { why: 'ของหมด' } : undefined }); });
    const r = await sync(list); r.res.forEach((x) => { seen[x.no || 'นับ'] = (seen[x.no || 'นับ'] || 0) + 1; });
    for (const id of ids) { const l = lab(r, id); if (!l) continue; expect(l.items.every((x) => (l.got[x.s] || 0) <= x.q)).toBe(true); if (l.st === 'done') expect(C.left(l)).toBe(0); }
    if (i % 8 === 0) await both((a) => a.day(C.dayOf(Date.now() - 5 * 864e5), C.dayOf(Date.now() + 864e5)));
  }
  uid = HEAD; for (const id of ids) await both(async (a) => { const o = await a.story(id); o.ev = o.ev.filter((e) => !(e.x && e.x.src === 'file')).map((e) => [e.k, e.no, e.s, e.n, e.sn]); return o; });
  expect(Object.keys(seen).sort(), JSON.stringify(seen)).toEqual(['bad', 'cancel', 'done', 'held', 'live', 'nolabel', 'over', 'post', 'role', 'short', 'นับ']);
}, 60000);

describe('ลิงก์ให้ 3PL ส่งไฟล์ (โหมดซ้อมเหมือนฐานจริง)', () => {
  const K = 'z'.repeat(30), send = (p, k = K) => both((api) => (api === real ? (async () => { await pg.as('anon'); try { return (await pg.q('select public.scan_send($1, $2) r', [k, p ? JSON.stringify(p) : null]))[0].r; } catch (e) { const x = new Error(e.message); x.code = e.code; throw x; } })() : api.send(k, p)));
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } };
  const strip = (r) => (r.sent || []).map((x) => [x.id, x.n, !!x.took]);
  it('เปิดลิงก์ → ส่ง → เห็นในกล่อง → เปิดดู → รับ / ลบ → ปิดลิงก์', async () => {
    expect((await send()).err).toMatch(/ปิดแล้ว/); expect(await as(LEAD, () => both((api) => api.link(K)))).toMatchObject({ code: '42501' }); expect((await both((api) => api.link('สั้น'))).err).toMatch(/สั้นไป/);
    await both((api) => api.link(K)); expect((await send(null, 'ผิด')).err).toMatch(/ไม่ถูกต้อง/); expect((await send()).sent).toEqual([]);
    const a = { id: C.uid(), who: ' ก ', name: 'tem.xlsx', labels: [L('v101', { bed5: 1, PIL: 2 }, { note: 'x', phone: '08', day: 'มั่ว' }), L('V102', { PIL: 1 }, { car: 'Best' })], names: { pil: ' หมอน B ' }, warn: ['ก', 'ข'] };
    const b = { ...a, id: C.uid(), labels: [L('V103', { PIL: 1 })] };
    expect(strip(await send(a))).toEqual([[a.id, 2, false]]); await new Promise((r) => setTimeout(r, 5)); await send(a); await send(b);
    expect((await sync([])).inbox.map((x) => [x.id, x.old])).toEqual([[a.id, false], [b.id, false]]);
    const g = await both((api) => api.inbox(b.id)); expect(g.labels).toHaveLength(1); expect((await both((api) => api.inbox(a.id))).labels[0]).not.toHaveProperty('phone');
    await both((api) => api.load({ id: b.id, name: b.name, labels: g.labels, names: g.names }, 0)); expect((await sync([])).inbox.map((x) => [x.id, x.old])).toEqual([[a.id, true]]);
    expect(await as(STAFF, () => both((api) => api.inbox(a.id, true)))).toMatchObject({ code: '42501' }); await as(LEAD, () => both((api) => api.inbox(a.id, true))); expect((await sync([])).inbox).toEqual([]); expect((await both((api) => api.inbox(a.id))).err).toMatch(/ถูกลบ/);
    for (const p of [{ ...a, id: 'x' }, { ...a, id: C.uid(), labels: [] }, { ...a, id: C.uid(), labels: [L('V1', { PIL: 0 })] }, { ...a, id: C.uid(), labels: [L('V1', { PIL: 1 }, { car: '' })] }]) expect((await send(p)).err).toBeTruthy();
    expect(Object.keys(await both((api) => api.link()))).toEqual(expect.arrayContaining(['at', 'by', 'used'])); expect(await both((api) => api.link(''))).toEqual({}); expect((await send()).err).toMatch(/ปิดแล้ว/);
  });
});
