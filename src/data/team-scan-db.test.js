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
const HEAD = '00000000-0000-4000-8000-000000000001', LEAD = '00000000-0000-4000-8000-000000000002', STAFF = '00000000-0000-4000-8000-000000000003', VIEW = '00000000-0000-4000-8000-000000000004', OUT = '00000000-0000-4000-8000-000000000005', LOG = '00000000-0000-4000-8000-000000000006';
const logi = { name: 'โลจิส นิด', menus: ['send', 'tag', 'truck', 'tell', 'stat'], active: true, pw_temp: false };                 // บัญชีโลจิส ไม่ได้อยู่ในทีม
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [LEAD]: ['lead', 'กะเช้า ข'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] };

let pg, real, demo, uid = HEAD, now = 0;
beforeAll(async () => {
  pg = await teamPg([[HEAD, 'h@x.co'], [LEAD, 'l@x.co'], [STAFF, 's@x.co'], [VIEW, 'v@x.co'], [OUT, 'o@x.co'], [LOG, 'g@x.co']]);
  await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [LOG, 'g@x.co', logi.name, logi.menus]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; }
    catch (e) { const x = new Error(e.message); x.code = e.code; throw x; }
  } });
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: uid === LOG ? logi : null }) }, null, { now: () => now || Date.now() });
}, 60000);

/** ตัดของที่ต่างกันได้โดยธรรมชาติ: เวลาของเซิร์ฟเวอร์ · รหัสเหตุการณ์ที่ฐานสร้างเอง */
const clean = (v) => JSON.parse(JSON.stringify(v, (k, x) => (['now', 'up_at'].includes(k) ? undefined : ['at', 't', 'used', 'took', 'in_at', 'in'].includes(k) && typeof x === 'string' ? 'T' : k === 'late_min' && x ? 'L' : x)));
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
    expect((await both((a) => a.conf({ cartons: C.CARTONS }, 0))).conf.cartons).toEqual(['XS', 'S', 'M', 'L', 'L1', 'L2', 'L3', 'XL', 'XL1']);
    for (const bad of [{ trucks: { KEX: '25:00' } }, { cartons: ['ใหญ่'] }, { cartons: Array.from({ length: 13 }, (_, i) => 'B' + i) }, { keep: 5 }, { trucks: { KEX: '' } }]) expect((await both((a) => a.conf(bad, 0))).code).toBe('P0001');
    const s = await both(async (a) => { const o = await a.story('K001'); o.ev.forEach((e) => { if (e.x && e.x.src === 'file') delete e.id; }); return o; }); expect(s.ev.map((e) => e.k)).toContain('late'); expect(s.label.who).toBe('');
    expect((await both((a) => a.find('k00'))).length).toBe(0); expect((await both((a) => a.find('so-001'))).map((l) => l.id)).toEqual(['K001']);
  });
});

it('สุ่ม 120 รอบ รอบละ 25 เหตุการณ์ จาก 3 เครื่อง + โหลดไฟล์แทรก — ผลเท่ากันทุกก้าว', async () => {
  let s = 99; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), pick = (a) => a[R(a.length)];
  const ids = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z5#2'], sku = ['BED5', 'BED6', 'PIL', 'PIL#QA', 'PIL#RT'], K = C.KINDS.concat('ok ok ok ok ok ok open open open done done done take take hand hand restore restore reset'.split(' ')), ST = [['a', 'โต๊ะ 1'], ['b', 'PDA 2'], ['c', 'PDA 3']];
  const file = () => ids.filter(() => R(5)).map((id) => L(id, { [pick(sku)]: 1 + R(2), [pick(sku)]: 1 + R(2) }, { code: id.split('#')[0], so: id.startsWith('Z5') ? 'Z5' : 'SO-' + id, car: id.startsWith('Z5') ? 'Business Idea' : id === 'Z4' ? 'Best' : 'KEX', lab: id.startsWith('Z5') ? 'กล่อง ' + (id.split('#')[1] || 1) + '/2' : '', multi: id === 'Z6', st: pick(['wait', 'wait', 'wait', 'cancel', 'post']), to: pick(['', '2026-12-01', '2027-01-15']), note: pick(['', 'ก']) }));
  await load(file()); const seen = {}; let lets = 0;
  for (let i = 0; i < 120; i++) {
    uid = pick([HEAD, HEAD, LEAD, STAFF]);
    if (R(6) === 0) await load(file().concat(L('Z9', { PIL: 1 })));
    const list = Array.from({ length: 25 }, () => { const [st, sn] = pick(ST), k = pick(K); return ev(k, k === 'unknown' && R(2) ? null : pick(ids), { st, sn, s: pick(sku), n: ['ok', 'hand', 'newbox'].includes(k) ? 1 + R(2) : undefined, x: k === 'carton' ? { c: 'M' } : k === 'set-post' ? { to: '2026-12-01' } : k === 'hold' ? { why: 'ของหมด' } : k === 'pass' ? { why: C.PASS[1] } : undefined }); });
    const r = await sync(list); r.res.forEach((x) => { seen[x.no || 'นับ'] = (seen[x.no || 'นับ'] || 0) + 1; });
    for (const id of ids) { const l = lab(r, id); if (!l) continue; expect(l.items.every((x) => (l.got[x.s] || 0) <= x.q)).toBe(true); if (l.st === 'done') { if (l.why) lets++; else expect(C.left(l)).toBe(0); } }
    if (i % 8 === 0) await both((a) => a.day(C.dayOf(Date.now() - 5 * 864e5), C.dayOf(Date.now() + 864e5)));
  }
  uid = HEAD; for (const id of ids) await both(async (a) => { const o = await a.story(id); o.ev = o.ev.filter((e) => !(e.x && e.x.src === 'file')).map((e) => [e.k, e.no, e.s, e.n, e.sn]); return o; });
  expect(lets).toBeGreaterThan(20); expect(Object.keys(seen).sort(), JSON.stringify(seen)).toEqual(['bad', 'cancel', 'done', 'held', 'live', 'nolabel', 'over', 'post', 'role', 'short', 'นับ']);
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
  it('KEX หลายกล่อง + ของพิเศษไม่มีรหัส: ส่งทางลิงก์แล้วคลังรับ ยิงแบ่งกล่อง กดใส่แล้ว จบใบ — ฐานรับได้โดยไม่ต้องแก้อะไร', async () => {
    const F = globalThis.ScanRead, H = F.HEAD, BAG = 'ถุงพลาสติกคลุมที่นอน', z = F.bareCode(BAG), row = (s, n) => H.map((h) => ({ ขนส่ง: 'KEX', เลขออเดอร์: 'XX-7', Tracking: 'KX77', รหัสสินค้า: s, จำนวน: 1, ชื่อสินค้า: n })[h] || '');
    const f = F.read([H, row('BED6', 'ที่นอน A 6 ฟุต'), row('BED6', 'ที่นอน A 6 ฟุต'), row('', BAG)], { today: C.dayOf(Date.now()), cars: F.CARS, fix: { '4.0': { sp: true } } }); expect(f.warn).toEqual([]);
    const K = 'q'.repeat(30), pack = { id: C.uid(), who: 'ก', name: 'tem.xlsx', labels: f.labels, names: f.names, warn: [] };
    await both((api) => api.link(K)); await both((api) => (api === real ? (async () => { await pg.as('anon'); return (await pg.q('select public.scan_send($1, $2) r', [K, JSON.stringify(pack)]))[0].r; })() : api.send(K, pack)));
    const g = await both((api) => api.inbox(pack.id)); expect(g.names[z]).toBe(BAG); const a = await both((api) => api.load({ id: pack.id, name: 'tem.xlsx', labels: F.fit(g.labels, []), names: g.names }, 0)); await both((api) => api.link(''));
    expect(lab(a, 'KX77')).toMatchObject({ multi: true, items: [{ s: 'BED6', q: 2 }, { s: z, q: 1 }] }); expect(a.items.find((x) => x.sku === z || x.s === z)).toBeTruthy();
    const r = await sync([ev('open', 'KX77'), ev('ok', 'KX77', { s: 'BED6' }), ev('newbox', 'KX77', { n: 2 }), ev('ok', 'KX77', { s: 'BED6' }), ev('done', 'KX77')]); expect(r.res.map((x) => x.no || '')).toEqual(['', '', '', '', 'short']);
    const e = await sync([ev('resume', 'KX77'), ev('hand', 'KX77', { s: z, n: 1 }), ev('done', 'KX77')]); expect(lab(e, 'KX77')).toMatchObject({ st: 'done', boxes: [{ BED6: 1 }, { BED6: 1, [z]: 1 }] });
  });
});

describe('ดักไฟล์โลจิส (team_v29_scan_guard)', () => {
  const K = 'w'.repeat(30), send = (p) => both((api) => (api === real ? (async () => { await pg.as('anon'); try { return (await pg.q('select public.scan_send($1, $2) r', [K, p ? JSON.stringify(p) : null]))[0].r; } catch (e) { const x = new Error(e.message); x.code = e.code; throw x; } })() : api.send(K, p)));
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, day = (n) => C.dayOf(Date.now() + n * 864e5);
  const make = (id, its) => [ev('open', id), ...its.map(([s, n]) => ev('hand', id, { s, n })), ev('done', id)], story = (id) => both(async (a) => { const o = await a.story(id); o.ev = o.ev.map((e) => [e.k, e.x]); return o; });
  it('ออเดอร์ที่ตรวจส่งแล้วกลับมาในเลขใบใหม่ = หยุดไว้รอหัวหน้า · ของคนละอย่าง / ใบเดิมอยู่ในไฟล์ด้วย / ไม่มีเลขออเดอร์ = เข้าปกติ', async () => {
    await load([L('G001', { BED5: 1, PIL: 1 }, { so: 'SO-G1' }), L('G002', { PIL: 1 }, { so: 'SO-G2' }), L('G003', { PIL: 1 }, { so: 'SO-G3' }), L('G004', { PIL: 1 }, { so: '' })]);
    await sync([...make('G001', [['BED5', 1], ['PIL', 1]]), ...make('G002', [['PIL', 1]]), ...make('G004', [['PIL', 1]])]);
    const f = [L('G101', { PIL: 1 }, { so: 'so-g1' }), L('G102', { BED6: 1 }, { so: 'SO-G2' }), L('G103', { PIL: 1 }, { so: 'SO-G3' }), L('G104', { PIL: 1 }, { so: '' })];
    expect((await load(f, { dry: true })).sum).toMatchObject({ re: ['G101', 'G103'], add: ['G102', 'G104'] });
    const r = await load(f); expect(r.sum).toMatchObject({ re: ['G101', 'G103'], add: ['G102', 'G104'], can: [], told: [] });
    expect(lab(r, 'G101')).toMatchObject({ st: 'cancel', src: 'hand', re: { l: 'G001', c: 'G001', st: 'done', same: false } }); expect(lab(r, 'G103').re).toEqual({ l: 'G003', c: 'G003', st: 'wait', same: true });
    expect((await story('G101')).ev).toEqual([['again', { src: 'file', l: 'G001' }]]); expect((await sync([ev('open', 'G101')])).res[0].no).toBe('cancel');
    const two = await load(f); expect(two.sum).toMatchObject({ re: ['G101', 'G103'], add: [], hand: [], same: 2 }); expect(lab(two, 'G101').re.l).toBe('G001');                 // ยังไม่มีใครเลือก โหลดซ้ำก็ยังหยุด
    expect((await load([L('G001', { BED5: 1, PIL: 1 }, { so: 'SO-G1' }), L('G201', { BED5: 1 }, { so: 'SO-G1' })])).sum).toMatchObject({ re: [], add: ['G201'], same: 1 });      // แยกกล่องในไฟล์เดียวกัน = ปกติ
  });
  it('หัวหน้าเลือกแล้วเลิกถาม: ส่งอีกครั้ง / ไม่ส่ง · พนักงานเลือกไม่ได้ · ไฟล์บอกยกเลิกเอง หรือโลจิสแจ้งยกเลิก ก็เลิกถาม', async () => {
    expect((await as(STAFF, () => sync([ev('restore', 'G101'), ev('set-cancel', 'G101')]))).res.map((x) => x.no)).toEqual(['role', 'role']);
    const r = await as(LEAD, () => sync([ev('restore', 'G101'), ev('set-cancel', 'G103')])); expect(r.res.map((x) => x.no || '')).toEqual(['', '']);
    expect(lab(r, 'G101')).toMatchObject({ st: 'wait', src: '' }); expect(lab(r, 'G103')).toMatchObject({ st: 'cancel', src: 'hand' }); expect([lab(r, 'G101').re, lab(r, 'G103').re]).toEqual([undefined, undefined]);
    expect((await load([L('G101', { PIL: 1 }, { so: 'SO-G1' }), L('G103', { PIL: 1 }, { so: 'SO-G3' })])).sum).toMatchObject({ re: [], hand: ['G103'], same: 1 });
    const g = (id, o) => L(id, { PIL: 1 }, { so: 'SO-G2', ...o }); expect((await load([g('G301'), g('G302'), g('G303')])).sum.re).toEqual(['G301', 'G302', 'G303']);
    const b = await load([g('G301', { st: 'cancel' }), g('G302', { st: 'post', to: day(2) }), g('G303')]); expect(['G301', 'G302', 'G303'].map((x) => [lab(b, x).st, lab(b, x).src, !!lab(b, x).re])).toEqual([['cancel', 'file', false], ['post', 'file', false], ['cancel', 'hand', true]]);
    await both((api) => api.tellLink('v'.repeat(30))); const p = { id: C.uid(), who: 'นิด', act: 'cancel', codes: ['SO-G2'] };
    await both((api) => (api === real ? (async () => { await pg.as('anon'); return (await pg.q('select public.scan_tell($1, $2) r', ['v'.repeat(30), JSON.stringify(p)]))[0].r.res; })() : api.tell('v'.repeat(30), p).then((x) => x.res)));
    const g3 = lab(await sync([]), 'G303'); expect([g3.st, g3.re]).toEqual(['cancel', undefined]); await both((api) => api.tellLink(''));
  });
  it('มาหลังตัดรอบ: ติดเวลาให้เฉพาะของวันนี้หรือค้าง · ไม่ตั้งเวลา / ของวันหลัง / ใบที่หยุดอยู่ ไม่เตือน · ไฟล์จากลิงก์ใช้เวลาที่เขาส่ง', async () => {
    for (const cuts of [{ KEX: '9.00' }, { KEX: '24:00' }, [], 'x', { ['ก'.repeat(41)]: '09:00' }]) expect((await both((a) => a.conf({ cuts }, 0))).code).toBe('P0001');
    expect((await both((a) => a.conf({ cuts: { KEX: '00:01', Best: '23:59' } }, 0))).conf).toMatchObject({ cuts: { KEX: '00:01', Best: '23:59' }, trucks: { KEX: '13:00' } });
    const f = [L('L001', { PIL: 1 }), L('L002', { PIL: 1 }, { day: day(1) }), L('L003', { PIL: 1 }, { car: 'Best' }), L('L004', { PIL: 1 }, { car: 'รถบริษัท' }), L('L005', { PIL: 1 }, { st: 'cancel' }), L('L006', { PIL: 1 }, { day: day(-1) })];
    const r = await load(f); expect(r.sum.slow).toEqual(['L001', 'L006']); expect(['L001', 'L002', 'L003', 'L004', 'L006'].map((x) => !!lab(r, x).late_min)).toEqual([true, false, false, false, true]);
    expect((await load(f)).sum.slow).toEqual([]); expect((await both((a) => a.conf({ trucks: {} }, 0))).conf.cuts).toEqual({ KEX: '00:01', Best: '23:59' });
    await both((api) => api.link(K)); const s = await send(); expect(s.cuts).toEqual({ KEX: '00:01', Best: '23:59' });
    const a = { id: C.uid(), who: 'ก', name: 'tem.xlsx', labels: [L('L010', { PIL: 1 }, { con: ' kex  2512690003 ' })], names: {}, warn: [] }; await send(a); await new Promise((x) => setTimeout(x, 30));
    const g = await both((api) => api.inbox(a.id)); expect(g.labels[0].con).toBe('KEX 2512690003'); const z = await both((api) => api.load({ id: a.id, name: a.name, labels: g.labels, names: {} }, 0));
    await pg.as('owner'); expect((await pg.q("select (select in_at from public.scan_label where id = 'L010') = (select at from public.scan_inbox where id = $1) r", [a.id]))[0].r).toBe(true); expect(lab(z, 'L010').con).toBe('KEX 2512690003');
  });
  it('เลขงาน: 3PL ถามได้ว่าชุดนี้เคยส่งเลขไหน (ในระบบ + ที่รอรับ) · ไม่บอกอย่างอื่น · กดว่าเช็กแล้ว จำเลขสูงสุด ทุกเครื่องได้พร้อมกัน', async () => {
    await load([L('L020', { PIL: 1 }, { con: 'KEX 2512690001' }), L('L021', { PIL: 1 }, { con: 'KEX 2512690001' }), L('L022', { PIL: 1 }, { con: 'BI 9' })]); await send({ id: C.uid(), who: 'ก', name: 'b', labels: [L('L023', { PIL: 1 }, { con: 'kex 2512690005' })], names: {}, warn: [] });
    expect(await send({ look: ['KEX 251269', 'BI ', 'ไม่มี', ''] })).toEqual({ runs: { 'KEX 251269': [1, 3, 5] }, seen: {} }); expect(await send({ look: [] })).toEqual({ runs: {}, seen: {} });
    for (const u of [STAFF, VIEW, OUT]) expect(await as(u, () => both((a) => a.ok('con:KEX 251269', '0003'))), u).toMatchObject({ code: '42501' });
    for (const [k, v] of [['con:', '0003'], ['con:KEX', 'x'], ['con:KEX', '3'], ['cut:KEX', ''], ['cut:KEX:วันนี้', ''], ['x:KEX', '0001'], [null, null]]) expect((await both((a) => a.ok(k, v))).code, k + v).toBe('P0001');
    const rev = (await sync([])).rev, a = await as(LEAD, () => both((x) => x.ok('con:KEX 251269', '0003', rev))); expect(a.acks).toEqual({ 'con:KEX 251269': '0003' }); expect(a.rev).toBe(rev + 1);
    expect((await both((x) => x.ok('con:KEX 251269', '0002', a.rev))).acks).toEqual({ 'con:KEX 251269': '0003' }); await both((x) => x.ok('cut:Best:' + day(0), 'ไม่เก็บ')); expect((await sync([])).acks).toEqual({ 'con:KEX 251269': '0003', ['cut:Best:' + day(0)]: '' });
    expect((await send({ look: ['KEX 251269'] })).seen).toEqual({ 'KEX 251269': '0003' }); await both((api) => api.link('')); expect((await send({ look: ['KEX 251269'] })).err).toMatch(/ปิดแล้ว/);
  });
  it('สุ่ม 60 ไฟล์ ออเดอร์เดิมวนมาในเลขใบใหม่ สลับกับตรวจ / ยกเลิก / คืนใบ — ผลเท่ากันทุกก้าว', async () => {
    let s = 7, n = 0; const R = (k) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * k), sku = ['BED5', 'PIL'], all = [], hit = { done: 0, wait: 0, hold: 0 };
    for (let i = 0; i < 60; i++) {
      const f = Array.from({ length: 1 + R(3) }, () => { if (all.length && !R(3)) return all[R(all.length)]; const l = L('R' + String(++n).padStart(3, '0'), { [sku[R(2)]]: 1 }, { so: 'SO-R' + R(6), con: 'BI HRZ ' + R(9999), st: R(8) ? 'wait' : 'cancel' }); all.push(l); return l; });
      const r = await load(f); r.sum.re.forEach((id) => { hit[lab(r, id).re.st]++; });
      const x = all[R(all.length)], k = R(5); await sync(k < 2 ? make(x.id, x.items.map((y) => [y.s, y.q])) : k === 2 ? [ev('open', x.id), ev('ok', x.id, { s: x.items[0].s }), ev('hold', x.id)] : [ev(k === 3 ? 'restore' : 'set-cancel', x.id)]);
    }
    expect(hit.done, JSON.stringify(hit)).toBeGreaterThan(3); expect(hit.wait).toBeGreaterThan(3);
  }, 60000);
});

describe('ใบหยิบของ (team_v30_scan_pick)', () => {
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, day = (n) => C.dayOf(Date.now() + n * 864e5);
  const sh = (kind, labs, o) => ({ id: C.uid(), kind, x: { cars: ['KEX'], trucks: [], day: day(0) }, labs, ...o }), go = (...sheets) => both((a) => a.pick({ op: 'new', sn: 'โต๊ะ 1', sheets }, 0)), pk = (r, id) => lab(r, id).pk;
  it('ออกใบ: จำที่ใบว่าหยิบอะไรไปแล้ว เลขใบวิ่งต่อวัน · กดซ้ำเพราะเน็ตหลุดไม่ออกซ้อน · พนักงานออกได้ คนดู / คนนอกไม่ได้', async () => {
    await load([L('P001', { BED5: 1, PIL: 2 }), L('P002', { PIL: 3 }), L('P003', { BED6: 1 })]);
    const a = sh('small', { P001: { PIL: 2 }, P002: { PIL: 1 } }), b = sh('big', { P001: { BED5: 1 }, P003: { BED6: 1 } });
    const r = await as(STAFF, () => go(a, b)); expect([pk(r, 'P001'), pk(r, 'P002'), pk(r, 'P003')]).toEqual([{ BED5: 1, PIL: 2 }, { PIL: 1 }, { BED6: 1 }]);
    expect(r.picks.map((p) => [p.id, p.no, p.kind, p.by, p.sn, p.x.cars, p.off])).toEqual([[a.id, 1, 'small', 'น้อง ค', 'โต๊ะ 1', ['KEX'], undefined], [b.id, 2, 'big', 'น้อง ค', 'โต๊ะ 1', ['KEX'], undefined]]); expect(r.picks[0].labs).toEqual(a.labs);
    const again = await go(a, b); expect(again.picks).toHaveLength(2); expect(pk(again, 'P002')).toEqual({ PIL: 1 });
    const c = await go(sh('small', { P002: { PIL: 2 } })); expect(c.picks.map((p) => p.no)).toEqual([1, 2, 3]); expect(pk(c, 'P002')).toEqual({ PIL: 3 });
    for (const u of [VIEW, OUT]) expect(await as(u, () => go(sh('small', { P002: { PIL: 1 } }))), u).toMatchObject({ code: '42501' });
  });
  it('ส่วนต่าง: เครื่องอื่นรับเฉพาะใบหยิบกับใบที่เปลี่ยน', async () => {
    const was = await sync([]), r = await go(sh('big', { P009: { BED5: 1 } })); expect(r.code).toBe('P0001'); expect((await sync([])).rev).toBe(was.rev);
    await load([L('P004', { BED5: 2 })]); const v = (await sync([])).rev; await go(sh('big', { P004: { BED5: 1 } })); const d = await sync([], v); expect([d.labels.map((l) => l.id), d.picks.length, d.items]).toEqual([['P004'], 1, []]);
  });
  it('ขอเกินที่ขาดอยู่ / ใบที่ตรวจจบ ยกเลิก เลื่อน = ไม่ออกเลยสักใบ แม้ใบแรกถูกต้อง', async () => {
    await load([L('P005', { PIL: 2 }), L('P006', { PIL: 1 }, { st: 'cancel' }), L('P007', { PIL: 1 }, { st: 'post', to: day(2) }), L('P008', { PIL: 1 })]); await sync([ev('open', 'P008'), ev('ok', 'P008', { s: 'PIL' }), ev('done', 'P008')]);
    for (const l of [{ P005: { PIL: 3 } }, { P005: { BED5: 1 } }, { P006: { PIL: 1 } }, { P007: { PIL: 1 } }, { P008: { PIL: 1 } }]) { const r = await go(sh('small', { P005: { PIL: 1 } }), sh('small', l)); expect(r.err, JSON.stringify(l)).toMatch(/ยอดเพิ่งเปลี่ยน/); }
    const s = await sync([]); expect(pk(s, 'P005')).toBeUndefined(); expect(s.picks.filter((p) => p.labs && p.labs.P005)).toEqual([]);
  });
  it('ยกเลิกใบหยิบ: ของกลับไปรอออกใบ กดซ้ำไม่ลบซ้อน', async () => {
    const a = sh('small', { P005: { PIL: 2 } }); await go(a); const r = await both((x) => x.pick({ op: 'off', id: a.id }, 0)); expect(pk(r, 'P005')).toBeUndefined(); expect(r.picks.find((p) => p.id === a.id)).toMatchObject({ off: true }); expect(r.picks.find((p) => p.id === a.id).labs).toBeUndefined();
    expect(pk(await both((x) => x.pick({ op: 'off', id: a.id }, 0)), 'P005')).toBeUndefined(); expect((await both((x) => x.pick({ op: 'off', id: C.uid() }, 0))).err).toMatch(/ไม่พบใบหยิบ/); expect(pk(await go(sh('small', { P005: { PIL: 2 } })), 'P005')).toEqual({ PIL: 2 });
  });
  it('คืนของ: ใบที่ยกเลิกแล้วคืนได้ เท่าที่ออกไปเท่านั้น · กลับมาส่งใหม่ต้องหยิบใหม่ · ยกเลิกการคืนได้', async () => {
    await sync([ev('set-cancel', 'P005')]); expect((await go(sh('back', { P005: { PIL: 3 } }, { x: {} }))).err).toMatch(/ยอดเพิ่งเปลี่ยน/);
    const b = sh('back', { P005: { PIL: 2 } }, { x: {} }), r = await go(b); expect(pk(r, 'P005')).toBeUndefined(); expect(r.picks.find((p) => p.id === b.id)).toMatchObject({ no: 0, kind: 'back' });
    expect(pk(await both((x) => x.pick({ op: 'off', id: b.id }, 0)), 'P005')).toEqual({ PIL: 2 });
  });
  it('ตรวจใหม่: ส่งไปวันก่อน = ของต้องหยิบใหม่ · วันเดียวกัน = ของอยู่กับกล่อง', async () => {
    await load([L('P010', { PIL: 1 }, { so: 'SO-P10' }), L('P011', { PIL: 1 }, { so: 'SO-P11' })]); await go(sh('small', { P010: { PIL: 1 }, P011: { PIL: 1 } })); const old = new Date(Date.now() - 2 * 864e5).toISOString(), mk = (id, o) => [ev('open', id, o), ev('ok', id, { s: 'PIL', ...o }), ev('done', id, o)];
    await sync([...mk('P010', { t: old }), ...mk('P011')]); const r = await sync([ev('reset', 'P010'), ev('reset', 'P011')]); expect([pk(r, 'P010'), pk(r, 'P011'), lab(r, 'P010').st]).toEqual([undefined, { PIL: 1 }, 'wait']);
  });
  it('หัวหน้า / หัวหน้ากะ เลือกว่าสินค้าอยู่ใบไหน จำไว้แม้โหลดไฟล์ใหม่ · พนักงานเลือกไม่ได้', async () => {
    const kind = (s, k) => both((a) => a.pick({ op: 'kind', s, k }, 0)), of = (r, s) => r.items.find((i) => i.s === s).k; expect(await as(STAFF, () => kind('PIL', 'big'))).toMatchObject({ code: '42501' });
    expect(of(await as(LEAD, () => kind(' pil ', 'big')), 'PIL')).toBe('big'); await load([L('P012', { PIL: 1 })]); expect(of(await sync([]), 'PIL')).toBe('big'); expect(of(await kind('PIL', ''), 'PIL')).toBeUndefined();
    expect((await kind('PIL', 'x')).code).toBe('P0001'); expect((await kind('ไม่มี', 'big')).err).toMatch(/ไม่พบสินค้า/);
  });
  it('ข้อมูลเพี้ยนไม่รับ ไม่กินเลขรุ่น', async () => {
    const v = (await sync([])).rev, ok = sh('small', { P012: { PIL: 1 } });
    for (const s of [{ ...ok, id: 'x' }, { ...ok, kind: 'อื่น' }, { ...ok, labs: {} }, { ...ok, labs: [] }, { ...ok, labs: { P012: {} } }, { ...ok, labs: { P012: { PIL: 0 } } }, { ...ok, labs: { P012: { PIL: 1.5 } } }, { ...ok, labs: { P012: { PIL: -1 } } }, { ...ok, labs: { P012: 3 } }, { ...ok, x: [] }, { ...ok, x: { a: 'ก'.repeat(4000) } }]) expect((await go(s)).code, JSON.stringify(s).slice(0, 80)).toBe('P0001');
    for (const p of [{}, { op: 'new' }, { op: 'new', sheets: [] }, { op: 'new', sheets: Array.from({ length: 101 }, () => ok) }, { op: 'off' }, { op: 'kind', s: 'PIL' }]) expect((await both((a) => a.pick(p, 0))).code, JSON.stringify(p).slice(0, 60)).toBe('P0001');
    expect((await sync([])).rev).toBe(v);
  });
  it('สุ่ม 80 ก้าว: ออกใบ ยกเลิกใบ คืนของ สลับกับตรวจ ยกเลิก โหลดไฟล์ — ผลเท่ากันทุกก้าว และยอดที่ออกไม่เกินของในใบ', async () => {
    let s = 5; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), ids = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], sku = ['BED5', 'PIL', 'PIL#QA', 'PIL#RT'], hit = {}, mine = [];
    for (let i = 0; i < 80; i++) {
      uid = [HEAD, LEAD, STAFF][R(3)]; const k = R(6), id = ids[R(5)]; let r;
      if (!i || k === 0) r = await load(ids.map((x) => L(x, { [sku[R(3)]]: 1 + R(3), [sku[R(3)]]: 1 + R(3) }, { st: R(6) ? 'wait' : 'cancel' })));
      else if (k < 3) { const cur = await sync([]), l = lab(cur, id), it = l.items[R(l.items.length)], b = !!l.pk && !R(3), q = 1 + R(2), x = sh(b ? 'back' : 'small', { [id]: { [b ? Object.keys(l.pk)[0] : it.s]: q } }); mine.push(x.id); r = await go(x); }
      else if (k === 3 && mine.length) { const z = mine[R(mine.length)]; r = await both((a) => a.pick({ op: 'off', id: z }, 0)); }
      else r = await sync([ev(['open', 'take', 'ok', 'done', 'set-cancel', 'restore', 'reset'][R(7)], id, { s: sku[R(3)] }), ev('ok', id, { s: sku[R(3)] })]);
      hit[r.err ? 'no' : 'ok'] = (hit[r.err ? 'no' : 'ok'] || 0) + 1; ids.forEach((x) => { const l = r.labels && lab(r, x); if (l && l.pk) expect(Object.values(l.pk).every((n) => n > 0)).toBe(true); });
    }
    uid = HEAD; expect(hit.ok, JSON.stringify(hit)).toBeGreaterThan(40); expect(hit.no).toBeGreaterThan(3);
  }, 60000);
});

describe('กลยุทธ์หยิบของ (team_v47_strat)', () => {
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, G = (id, o) => ({ id, n: 'กลยุทธ์ ' + id, src: [], cats: ['mat'], z: [6, 3.5], add: ['PIL'], cut: [], cars: ['KEX'], one: '', mix: true, max: 8, ...o });
  const put = (l, was) => both((a) => a.pick({ op: 'strat', l, was }, 0));
  it('ใบหยิบแบบทั้งกล่อง (mix) ออกได้ ยกเลิกได้ · ใบชนิดอื่นที่ไม่รู้จักไม่รับ', async () => {
    await load([L('MX01', { BED5: 1, PIL: 2 })]); const s = { id: C.uid(), kind: 'mix', x: { cars: ['KEX'], trucks: [], day: '2026-12-25', g: 'ที่นอน', by: 'st' }, labs: { MX01: { BED5: 1, PIL: 2 } } }, go = (x) => both((a) => a.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: [x] }, 0));
    const r = await go(s); expect(r.picks.find((p) => p.id === s.id)).toMatchObject({ kind: 'mix', x: { g: 'ที่นอน', by: 'st' } }); expect(lab(r, 'MX01').pk).toEqual({ BED5: 1, PIL: 2 }); expect((await go({ ...s, id: C.uid(), kind: 'all' })).code).toBe('P0001'); expect(lab(await both((a) => a.pick({ op: 'off', id: s.id }, 0)), 'MX01').pk).toBeUndefined();
  });
  it('ยังไม่ตั้ง = ไม่ส่งอะไร · หัวหน้ากับหัวหน้ากะตั้งได้ พนักงานไม่ได้ · ส่งให้เครื่องอื่นครั้งเดียวตอนที่เปลี่ยน ไม่ติดไปกับค่าที่ตั้งไว้', async () => {
    expect((await sync([])).strat).toBeUndefined(); expect(await as(STAFF, () => put([G('a')], null))).toMatchObject({ code: '42501' }); expect(await as(OUT, () => put([G('a')], null))).toMatchObject({ code: '42501' });
    const r = await put([G('b'), G('a', { n: '  ชื่อ  ', junk: 1 })], null); expect(r.strat).toMatchObject({ rev: r.rev }); expect(r.strat.l).toEqual([G('b'), G('a', { n: 'ชื่อ' })]); expect(r.conf.strat).toBeUndefined();
    expect((await sync([], r.rev)).strat).toBeUndefined(); expect((await sync([], r.rev - 1)).strat.l).toHaveLength(2); const k = await both((a) => a.conf({ keep: 90 }, r.rev)); expect([k.strat, k.conf.strat]).toEqual([undefined, undefined]); expect((await sync([])).strat.l).toHaveLength(2);
    const two = await as(LEAD, () => put([G('a')], r.strat.l)); expect(two.strat.l).toEqual([G('a')]); expect((await put([], two.strat.l)).strat.l).toEqual([]); expect((await put([G('c')], [])).strat.l).toHaveLength(1);
  });
  it('มีคนแก้ไปก่อน ไม่ทับ · ข้อมูลเพี้ยนไม่รับ ไม่กินเลขรุ่น', async () => {
    const now = (await sync([])).strat.l, v = (await sync([])).rev; for (const was of [null, undefined, [], [G('a')], 'x', { a: 1 }]) expect(await put([G('z')], was), JSON.stringify(was)).toMatchObject({ code: 'P0409' });
    for (const g of [null, 3, {}, G(''), G('ก'), G('a', { n: ' ' }), G('a', { n: 'ก'.repeat(41) }), G('a', { one: '3' }), G('a', { one: undefined }), G('a', { mix: 'true' }), G('a', { max: -1 }), G('a', { max: 1.5 }), G('a', { max: 1000 }), G('a', { src: ['XX'] }), G('a', { src: 'QA' }), G('a', { cats: ['MAT'] }), G('a', { cats: [null] }), G('a', { z: ['หก'] }), G('a', { add: undefined }), G('a', { add: [''] }), G('a', { cut: Array.from({ length: 501 }, (_, i) => 'A' + i) }), G('a', { cars: [' '.repeat(41)] })]) expect((await put([g], now)).code, JSON.stringify(g).slice(0, 120)).toBe('P0001');
    for (const l of [undefined, {}, 'x', [G('a'), G('a')], Array.from({ length: 61 }, (_, i) => G('a' + i))]) expect((await put(l, now)).code).toBe('P0001'); expect((await sync([])).rev).toBe(v);
  });
  it('โลจิสที่มีเมนูออกใบหยิบ เห็นกลยุทธ์แต่แก้ไม่ได้ · ไม่มีเมนูนี้ไม่เห็น', async () => {
    const mine = (f) => as(LOG, () => both(f)), set = async (m) => { logi.menus = m; await pg.as('owner'); await pg.q('update public.team_logis set menus = $1, active = true where user_id = $2', [m, LOG]); }, was = logi.menus;
    await set(['send']); expect((await mine((a) => a.osync(0))).strat).toBeUndefined(); await set(['pick']); const r = await mine((a) => a.osync(0)); expect(r.strat.l).toHaveLength(1); expect((await mine((a) => a.osync(r.rev))).strat).toBeUndefined(); expect(r.conf.strat).toBeUndefined();
    expect(await mine((a) => a.pick({ op: 'strat', l: [], was: r.strat.l }, 0))).toMatchObject({ code: '42501' }); await set(was);
  });
});

describe('โลจิสแจ้งยกเลิก / เลื่อนเอง (โหมดซ้อมเหมือนฐานจริง)', () => {
  const K = 'y'.repeat(30), tell = (p, k = K) => both((api) => (api === real ? (async () => { await pg.as('anon'); try { return (await pg.q('select public.scan_tell($1, $2) r', [k, p ? JSON.stringify(p) : null]))[0].r; } catch (e) { const x = new Error(e.message); x.code = e.code; throw x; } })() : api.tell(k, p)));
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, tick = () => new Promise((r) => setTimeout(r, 5));
  const say = async (act, codes, o) => { await tick(); return tell({ id: C.uid(), who: 'นิด', act, codes, ...o }); }, res = (r) => r.res.map((x) => x.c + ' ' + x.r), day = (n) => C.dayOf(Date.now() + n * 864e5);
  const live = (r, c) => r.list.find((x) => x.c === c).s, note = async (c, act) => { const n = (await sync([])).notes.find((x) => x.c === c && (!act || x.act === act)); return n; };
  const make = (id, its) => [ev('open', id), ...its.map(([s, n]) => ev('hand', id, { s, n })), ev('done', id)];
  beforeAll(async () => { await both((api) => api.tellLink(K)); });

  it('เปิด / ปิดลิงก์ได้เฉพาะหัวหน้า · รหัสผิดเข้าไม่ได้ · เปิดหน้าเปล่าได้รายการว่าง', async () => {
    for (const u of [LEAD, STAFF, VIEW, OUT]) expect(await as(u, () => both((api) => api.tellLink(K))), u).toMatchObject({ code: '42501' });
    expect((await both((api) => api.tellLink('สั้น'))).err).toMatch(/สั้นไป/); expect((await tell(null, 'ผิด')).err).toMatch(/ไม่ถูกต้อง/); expect((await tell()).list.map((x) => x.c)).toEqual(['SO-G2']);      // ของชุดก่อนหน้า
    expect(await both((api) => api.tellLink())).toMatchObject({ by: 'หัวหน้า ก', used: null });
  });
  it('แจ้งแล้วมีผลทันที: ยังไม่แพ็ก หยุดทัน · หยิบหรือแพ็กแล้ว ต้องดึง · ส่งไปวันก่อนไม่แตะ · ทั้งออเดอร์ทุกกล่อง', async () => {
    await load([L('T001', { BED5: 1 }, { so: 'SO-T1' }), L('T002', { PIL: 1 }, { so: 'SO-T1' }), L('T003', { PIL: 2 }, { so: 'SO-T3' }), L('T004', { PIL: 1 }, { so: 'SO-T4' }), L('T005', { PIL: 1 }, { so: 'SO-T5', day: day(-3) })]);
    const old = new Date(Date.now() - 3 * 864e5).toISOString();
    await sync([...make('T004', [['PIL', 1]]), ev('open', 'T003'), ev('ok', 'T003', { s: 'PIL' }), ...make('T005', [['PIL', 1]]).map((e) => ({ ...e, t: old }))]);
    const before = await sync([]), look = await tell({ dry: true, act: 'cancel', codes: ['so-t1', 'T003', 'SO-T4', 'T005', 'SO-NEW'] });
    expect(res(look)).toEqual(['SO-T1 stop', 'T003 pull', 'SO-T4 pull', 'T005 sent', 'SO-NEW wait']); expect(look.list).toBeUndefined(); expect((await sync([])).labels).toEqual(before.labels);
    const r = await say('cancel', ['SO-T1', ' t003 ', 'SO-T4', 'T005', 'SO-T1']); expect(res(r)).toEqual(['SO-T1 stop', 'T003 pull', 'SO-T4 pull', 'T005 sent']); expect(r.res[0].n).toBe(2);
    const d = await sync([], before.rev); expect(d.labels.map((l) => [l.id, l.st, l.src, l.pull])).toEqual([['T001', 'cancel', 'hand', false], ['T002', 'cancel', 'hand', false], ['T003', 'cancel', 'hand', true], ['T004', 'cancel', 'hand', true]]);
    expect(d.notes.map((n) => [n.c, n.who, n.act, n.r, n.st])).toEqual([['SO-T1', 'นิด', 'cancel', 'stop', 'on'], ['SO-T4', 'นิด', 'cancel', 'pull', 'on'], ['T003', 'นิด', 'cancel', 'pull', 'on'], ['T005', 'นิด', 'cancel', 'sent', 'off']]);
    expect(await sync([], d.rev)).toMatchObject({ notes: [], labels: [] });
    expect((await sync([ev('ok', 'T003', { s: 'PIL' })])).res[0].no).toBe('cancel');                              // คนที่ยิงค้างอยู่ ยิงต่อไม่ได้
    const st = await both(async (a) => { const o = await a.story('T001'); o.ev = o.ev.map((e) => [e.k, e.sn, e.x]); return o; }); expect(st.ev).toEqual([['set-cancel', 'โลจิส นิด', { src: 'tell' }]]);
    await sync([ev('pulled', 'T004')]); const l = await tell(); expect([live(l, 'SO-T1'), live(l, 'T003'), live(l, 'SO-T4'), live(l, 'T005')]).toEqual(['stop', 'pull', 'out', 'sent']);
    expect(res(await say('cancel', ['SO-T1']))).toEqual(['SO-T1 same']); expect((await tell({ dry: true, act: 'cancel', codes: ['SO-T1'] })).res).toEqual([{ c: 'SO-T1', r: 'same', n: 2, st: 'cancel' }]);
  });
  it('ไฟล์โหลดซ้ำไม่คืนใบที่โลจิสยกเลิก · กล่องที่เพิ่มเข้ามาทีหลังของออเดอร์นั้นก็หยุดด้วย', async () => {
    const r = await load([L('T001', { BED5: 1 }, { so: 'SO-T1' }), L('T006', { PIL: 1 }, { so: 'SO-T1' }), L('T007', { PIL: 1 }, { so: 'SO-T7' })]);
    expect(r.sum).toMatchObject({ hand: ['T001'], told: ['T006'], add: ['T007'] }); expect(lab(r, 'T006')).toMatchObject({ st: 'cancel', src: 'hand' }); expect((await note('SO-T1')).ids).toEqual(['T001', 'T002', 'T006']);
  });
  it('แจ้งก่อนไฟล์เข้า: จำไว้ หยุดให้เองตอนโหลด (ดูก่อนโหลดก็บอก) · เลื่อนไว้ก็เข้าเป็นใบเลื่อน', async () => {
    expect(res(await say('cancel', ['SO-W1']))).toEqual(['SO-W1 wait']); expect(res(await say('post', ['W0002'], { to: day(3) }))).toEqual(['W0002 wait']); expect(live(await tell(), 'SO-W1')).toBe('wait');
    expect((await tell({ dry: true, act: 'cancel', codes: ['W0002'] })).res).toEqual([{ c: 'W0002', r: 'wait', n: 0, st: 'post', to: day(3) }]);
    const f = [L('W0001', { PIL: 1 }, { so: 'SO-W1' }), L('W0011', { PIL: 1 }, { so: 'SO-W1' }), L('W0002', { PIL: 1 }, { so: 'SO-W2' }), L('W0003', { PIL: 1 }, { so: 'SO-W3' })];
    expect((await load(f, { dry: true })).sum).toMatchObject({ told: ['W0001', 'W0011', 'W0002'], add: ['W0003'] });
    const r = await load(f); expect(r.sum.told).toEqual(['W0001', 'W0011', 'W0002']); expect(lab(r, 'W0002')).toMatchObject({ st: 'post', to_day: day(3), src: 'hand' }); expect(lab(r, 'W0011').st).toBe('cancel');
    expect((await note('SO-W1')).ids).toEqual(['W0001', 'W0011']); expect(live(await tell(), 'SO-W1')).toBe('stop');
    expect((await both(async (a) => { const o = await a.story('W0002'); o.ev = o.ev.map((e) => [e.k, e.sn, e.x]); return o; })).ev).toEqual([['set-post', 'โลจิส นิด', { src: 'tell', to: day(3) }]]);
  });
  it('ขอกลับมาส่ง: รอเรารับก่อน · รับแล้วใบกลับมา เรื่องเดิมจบ · ไม่รับ ใบยังหยุดอยู่ · พนักงานกดไม่ได้', async () => {
    expect(res(await say('back', ['SO-W1', 'W0003', 'SO-ไม่มี'.replace(/[ก-๙]/g, 'X')]))).toEqual(['SO-W1 ask', 'W0003 live', 'SO-XXXXX none']); expect(lab(await sync([]), 'W0001').st).toBe('cancel');
    const n = await note('SO-W1', 'back'); expect(n.st).toBe('ask'); expect(await as(STAFF, () => both((a) => a.note({ op: 'take', b: n.b, c: n.c }, 0)))).toMatchObject({ code: '42501' });
    const r = await as(LEAD, () => both((a) => a.note({ op: 'take', b: n.b, c: n.c, st: 'a', sn: 'โต๊ะ 1' }, 0))); expect([lab(r, 'W0001').st, lab(r, 'W0011').st]).toEqual(['wait', 'wait']);
    expect(r.notes.filter((x) => x.c === 'SO-W1').map((x) => [x.act, x.st, x.fin, x.by])).toEqual([['back', 'off', 'took', 'กะเช้า ข'], ['cancel', 'off', 'undo', 'กะเช้า ข']]);
    expect((await load([L('W0012', { PIL: 3 }, { so: 'SO-W1' })])).sum.add).toEqual(['W0012']);                      // รับกลับแล้ว กล่องใหม่ไม่โดนหยุด
    await both((a) => a.note({ op: 'take', b: n.b, c: n.c }, 0));                                                  // กดซ้ำ ไม่มีผลเพิ่ม
    await say('back', ['SO-W2']); const m = await note('SO-W2', 'back'), z = await both((a) => a.note({ op: 'drop', b: m.b, c: m.c }, 0)); expect(lab(z, 'W0002').st).toBe('post'); expect(live(await tell(), 'SO-W2')).toBe('no');
    await say('cancel', ['SO-W9']); await say('back', ['SO-W9']); const w = await note('SO-W9', 'back'); await both((a) => a.note({ op: 'take', b: w.b, c: w.c }, 0)); expect((await load([L('W0009', { PIL: 1 }, { so: 'SO-W9' })])).sum.add).toEqual(['W0009']);
  });
  it('คืนที่แจ้งผิด · แพ็กแล้วยังไม่ถูกดึง คืนแล้วใช้ต่อได้เลย · คืนจากประวัติใบก็นับว่าคืนแล้ว', async () => {
    await sync(make('W0003', [['PIL', 1]])); await say('cancel', ['W0003', 'T007']); const n = await note('W0003', 'cancel');
    const r = await both((a) => a.note({ op: 'undo', b: n.b, c: n.c, st: 'a', sn: 'โต๊ะ 1' }, 0)); expect(lab(r, 'W0003')).toMatchObject({ st: 'done', pull: false }); expect(live(await tell(), 'W0003')).toBe('undo');
    await sync([ev('restore', 'T007')]); expect(live(await tell(), 'T007')).toBe('undo'); expect((await load([L('T017', { PIL: 3 }, { so: 'SO-T7' })])).sum.add).toEqual(['T017']);
    expect((await both((a) => a.note({ op: 'take', b: n.b, c: n.c }, 0))).err).toMatch(/ไม่ครบ/); expect((await both((a) => a.note({ op: 'undo', b: C.uid(), c: 'W0003' }, 0))).err).toMatch(/ไม่พบ/); expect((await both((a) => a.note({ op: 'มั่ว' }, 0))).err).toMatch(/ไม่ครบ/);
  });
  it('ทีมเราจดเลขจากแชทที่ยังไม่มีในระบบ · โลจิสเห็นแค่คำว่า คลัง', async () => {
    const p = { op: 'add', id: C.uid(), act: 'cancel', codes: ['SO-C1'] }; expect((await as(STAFF, () => both((a) => a.note(p, 0)))).code).toBe('42501'); await tick();
    const r = await as(LEAD, () => both((a) => a.note(p, 0))); expect(r.res).toEqual([{ c: 'SO-C1', r: 'wait', n: 0 }]); expect((await tell()).list[0]).toMatchObject({ c: 'SO-C1', who: 'คลัง', s: 'wait' });
    expect((await load([L('C0001', { PIL: 1 }, { so: 'SO-C1' })])).sum.told).toEqual(['C0001']); expect((await both((a) => a.note({ ...p, act: 'back', id: C.uid() }, 0))).err).toMatch(/ไม่ครบ/);
  });
  it('ส่งซ้ำได้คำตอบเดิม · ข้อมูลไม่ครบไม่รับ · แจ้งใหม่แทนของเก่า', async () => {
    await tick(); const p = { id: C.uid(), who: ' นิด ', act: 'post', to: day(2), codes: ['SO-T7'] }, a = await tell(p), rev = (await sync([])).rev; expect(await tell(p)).toEqual(a); expect((await sync([], rev)).labels).toEqual([]);
    for (const [q, m] of [[{ codes: [] }, /1–100/], [{ codes: Array(101).fill(0).map((x, i) => 'SO-' + (1000 + i)) }, /1–100/], [{ codes: ["x'; drop"] }, /1–100/], [{ codes: ['ABC'] }, /1–100/], [{ act: 'ลบ' }, /ไม่ครบ/], [{ id: 'x' }, /ไม่ครบ/], [{ who: '  ' }, /ชื่อคนแจ้ง/], [{ to: day(0) }, /พรุ่งนี้/], [{ to: day(95) }, /90 วัน/]]) expect((await tell({ ...p, id: C.uid(), ...q })).err, JSON.stringify(q)).toMatch(m);
    await say('post', ['SO-T7'], { to: day(5) }); expect((await sync([])).notes.filter((n) => n.c === 'SO-T7').map((n) => [n.act, n.to, n.st, n.fin])).toEqual([['post', day(5), 'on', ''], ['post', day(2), 'off', 'new']]); expect((await tell()).list.filter((x) => x.c === 'SO-T7')).toHaveLength(1);
    await say('post', ['SO-T7']); expect(lab(await sync([]), 'T007').to_day).toBeUndefined();                       // เลื่อนไม่รู้วัน
  });
  it('สุ่มแจ้ง คืน โหลด ยิง สลับกัน สองทางตรงกันทุกก้าว', async () => {
    let seed = 11; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; }, one = (a) => a[rnd(a.length)], seen = {};
    const so = ['SO-R1', 'SO-R2', 'SO-R3', 'SO-R4'], id = (i) => 'R' + String(1000 + i);
    for (let i = 0; i < 120; i++) {
      const k = rnd(10); await tick();
      if (k < 4) { const r = await say(one(['cancel', 'post', 'back']), [one(so), rnd(2) ? id(rnd(8)) : one(so)], { to: rnd(2) ? day(1 + rnd(3)) : undefined }); r.res.forEach((x) => { seen[x.r] = 1; }); }
      else if (k < 6) await load([0, 1, 2].map(() => rnd(8)).filter((x, j, a) => a.indexOf(x) === j).map((x) => L(id(x), { PIL: 1 }, { so: so[x % 4], ...(rnd(6) ? {} : { st: 'cancel' }) })));
      else if (k < 8) { const n = (await sync([])).notes, t = n.length ? one(n) : null, op = one(['take', 'drop', 'undo']); if (t) await both((a) => a.note({ op, b: t.b, c: t.c, st: 'a', sn: 'โต๊ะ 1' }, 0)); }
      else await sync([...make(id(rnd(8)), [['PIL', 1]]), ev(one(['pulled', 'restore', 'reset', 'due']), id(rnd(8)))]);
      if (i % 12 === 11) await sync([0, 1, 2, 3, 4, 5, 6, 7].map((x) => ev('restore', id(x))));                       // คืนยกชุด ให้มีออเดอร์ที่ส่งปกติปนอยู่
      if (i % 3 === 0) await tell();
    }
    expect(Object.keys(seen).sort()).toEqual(expect.arrayContaining(['ask', 'live', 'none', 'pull', 'same', 'stop', 'wait']));
  }, 60000);
  it('ปิดลิงก์แล้วแจ้งไม่ได้ทันที', async () => { expect(await both((api) => api.tellLink(''))).toEqual({}); expect((await tell()).err).toMatch(/ปิดแล้ว/); });
});

describe('บัญชีโลจิส (ล็อกอินแทนการใช้ลิงก์ · หน้างานโลจิส)', () => {
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, mine = (f) => as(LOG, () => both(f));
  const menus = async (m, on = true) => { logi.menus = m; logi.active = on; await pg.as('owner'); await pg.q('update public.team_logis set menus = $1, active = $2 where user_id = $3', [m, on, LOG]); };
  const file = (labels, o) => ({ id: C.uid(), who: 'ปลอมชื่อ', name: 'tem.xlsx', labels, names: { PIL: 'หมอน B' }, warn: [], ...o });
  it('ส่งไฟล์กับแจ้งยกเลิกได้โดยลิงก์ปิดอยู่ · ชื่อคนส่งเป็นชื่อบัญชีเสมอ · ไม่มีเมนูหรือถูกปิด = ทำไม่ได้ · คนในทีมใช้ช่องนี้ไม่ได้', async () => {
    await both((a) => a.link('')); await both((a) => a.tellLink(''));
    const f = file([L('Q901', { PIL: 1 }), L('Q902', { PIL: 2 }, { car: 'Best' })]), r = await mine((a) => a.account().send(f)); expect(r.sent.find((x) => x.id === f.id)).toMatchObject({ who: 'โลจิส นิด', n: 2, took: null });
    expect((await mine((a) => a.account().send({ look: [] })))).toEqual({ runs: {}, seen: {} }); expect((await sync([])).inbox.find((x) => x.id === f.id).who).toBe('โลจิส นิด');
    await load([L('Q910', { PIL: 1 })]); const t = await mine((a) => a.account().tell({ id: '10000000-0000-4000-8000-000000000001', who: 'ปลอมชื่อ', act: 'cancel', codes: ['Q910'] })); expect(t.res).toEqual([{ c: 'Q910', r: 'stop', n: 1 }]); expect(t.list.find((x) => x.c === 'Q910').who).toBe('โลจิส นิด');
    for (const [m, on] of [[['tag', 'stat'], true], [['send', 'tell'], false]]) { await menus(m, on); expect(await mine((a) => a.account().send())).toMatchObject({ code: '42501' }); expect(await mine((a) => a.account().tell())).toMatchObject({ code: '42501' }); }
    await menus(['send', 'tag', 'truck', 'tell', 'stat']); for (const u of [HEAD, STAFF, VIEW, OUT]) { expect(await as(u, () => both((a) => a.account().send())), u).toMatchObject({ code: '42501' }); expect(await as(u, () => both((a) => a.account().tell())), u).toMatchObject({ code: '42501' }); }
  });
  it('สถานะออเดอร์: เห็นไฟล์ที่ยังไม่รับด้วย · เอาเฉพาะที่เปลี่ยน · ของในใบมีแค่ Best · ไม่มีชื่อคน เครื่อง หรือเหตุผลภายใน', async () => {
    await load([L('Q920', { PIL: 1 }, { car: 'Best' }), L('Q921', { PIL: 1 }), L('Q922', { PIL: 1 }), L('Q923', { PIL: 1 }, { st: 'post', to: '2030-01-02' })]); await sync([ev('open', 'Q921'), ev('ok', 'Q921', { s: 'PIL' }), ev('done', 'Q921'), ev('open', 'Q922'), ev('hold', 'Q922', { x: { why: 'รอหัวหน้า' } })]);
    const a = await mine((x) => x.logis(0, [])), of = (r, id) => r.labels.find((x) => x.id === id); expect(a.full).toBe(true); expect(of(a, 'Q920')).toMatchObject({ car: 'Best', items: [{ s: 'PIL', q: 1 }] }); expect(of(a, 'Q921')).toMatchObject({ st: 'done', at: expect.any(String) }); expect(of(a, 'Q921').items).toBeUndefined();
    expect(of(a, 'Q922')).toMatchObject({ st: 'hold' }); expect(of(a, 'Q922').why).toBeUndefined(); expect(of(a, 'Q923')).toMatchObject({ st: 'post', to_day: '2030-01-02' }); expect(JSON.stringify(a.labels)).not.toMatch(/โต๊ะ|"sn"|"by"|"note"|"open|"who"/);
    const q = a.inbox.find((x) => x.labels.some((l) => l.id === 'Q901')); expect(q.labels.find((l) => l.id === 'Q902').items).toEqual([{ s: 'PIL', q: 2 }]); expect(q.labels.find((l) => l.id === 'Q901').items).toBeUndefined(); expect(q.names.PIL).toBe('หมอน B');
    await sync([ev('resume', 'Q922'), ev('hold', 'Q922', { x: { why: 'ของหมด' } })]); const b = await mine((x) => x.logis(a.rev, a.inbox.map((i) => i.id))); expect(b.full).toBe(false); expect(b.labels.map((x) => [x.id, x.why])).toEqual([['Q922', 'ของหมด']]); expect(b.inbox.map((i) => i.labels)).toEqual(a.inbox.map(() => undefined));
    expect((await mine((x) => x.logis(a.rev + 999, []))).full).toBe(true);
  });
  it('เห็นตามเมนู: ใบปะหน้าอย่างเดียวได้แค่ Best · สถานะอย่างเดียวไม่ได้ของในใบ · ไม่มีเมนู / ถูกปิด / คนนอก = ถูกปฏิเสธ · คนในทีมเห็นครบ', async () => {
    await menus(['tag']); let r = await mine((x) => x.logis(0, [])); expect(new Set(r.labels.map((x) => x.car))).toEqual(new Set(['Best'])); expect(r.inbox.every((i) => i.labels.every((l) => l.car === 'Best'))).toBe(true); expect(r.items.length).toBeGreaterThan(0);
    await menus(['stat']); r = await mine((x) => x.logis(0, [])); expect(r.labels.some((x) => x.car === 'KEX')).toBe(true); expect(JSON.stringify(r)).not.toContain('"q"'); expect(r.items).toEqual([]); expect(r.inbox.every((i) => !Object.keys(i.names).length)).toBe(true);
    for (const [m, on] of [[['send', 'tell'], true], [['tag', 'stat'], false], [[], true]]) { await menus(m, on); expect(await mine((x) => x.logis(0, []))).toMatchObject({ code: '42501' }); }
    await menus(['send', 'tag', 'truck', 'tell', 'stat']); expect(await as(OUT, () => both((x) => x.logis(0, [])))).toMatchObject({ code: '42501' }); for (const u of [HEAD, VIEW]) expect((await as(u, () => both((x) => x.logis(0, [])))).labels.length).toBeGreaterThan(3);
  });
  it('บัญชีโลจิสเรียกอย่างอื่นของยิงตรวจไม่ได้เลย', async () => {
    const no = [(a) => a.sync(0, []), (a) => a.sync(0, [ev('open', 'Q901')]), (a) => a.load({ id: C.uid(), name: 'x', labels: [L('Q999', { PIL: 1 })] }, 0), (a) => a.inbox(C.uid()), (a) => a.link(), (a) => a.tellLink(), (a) => a.note({ op: 'undo', b: 'x', c: 'x' }, 0), (a) => a.pick({ op: 'new', sheets: [] }, 0)];
    for (const f of no) expect(await mine(f), String(f)).toMatchObject({ code: '42501' });
  });
});

describe('โลจิสออกใบหยิบเอง (team_v43_pick)', () => {
  const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, mine = (f) => as(LOG, () => both(f)), sh = (kind, labs) => ({ id: C.uid(), kind, x: { cars: ['KEX'], trucks: [], day: '2026-12-27', g: 'ใบทดสอบ' }, labs });
  const menus = async (m) => { logi.menus = m; logi.active = true; await pg.as('owner'); await pg.q('update public.team_logis set menus = $1, active = true where user_id = $2', [m, LOG]); };
  it('ติ๊กเมนู ออกใบหยิบ แล้วออกได้ เห็นยอดที่ออกไปแล้ว · ไม่ติ๊ก = ออกไม่ได้และไม่เห็นใบหยิบ · เลขใบเรียงต่อกับของคลัง · ไม่มีชื่อคนในทีม', async () => {
    await load([L('R501', { PIL: 2 }), L('R502', { BED5: 1 })]); await as(LEAD, () => both((a) => a.pick({ op: 'kind', s: 'PIL', k: 'small' }, 0)));
    await menus(['stat', 'send']); let r = await mine((a) => a.osync(0)); expect(r.picks).toBeUndefined(); expect(JSON.stringify(r)).not.toMatch(/"pk"|"k":"small"/); expect(await mine((a) => a.pick({ op: 'new', sheets: [sh('small', { R501: { PIL: 1 } })] }, 0))).toMatchObject({ code: '42501' });
    await menus(['pick']); const a = sh('big', { R502: { BED5: 1 } }), b = sh('small', { R501: { PIL: 1 } }); await as(STAFF, () => both((x) => x.pick({ op: 'new', sn: 'โต๊ะ 9', sheets: [a] }, 0))); r = await mine((x) => x.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: [b] }, 0));
    const of = (id) => r.picks.find((p) => p.id === id); expect(of(b.id)).toMatchObject({ by: 'โลจิส นิด', x: { g: 'ใบทดสอบ' } }); expect(of(a.id).by).toBe('คลัง'); expect(of(b.id).no).toBe(of(a.id).no + 1); expect(JSON.stringify(r)).not.toMatch(/"sn"|น้อง ค|โต๊ะ 9/); expect(lab(r, 'R501').pk).toEqual({ PIL: 1 }); expect(r.items.find((i) => i.s === 'PIL').k).toBe('small');
    expect((await mine((x) => x.osync(r.rev - 1))).picks.map((p) => p.id)).toEqual([b.id]); expect((await sync([])).picks.find((p) => p.id === b.id).by).toBe('โลจิส นิด'); expect((await mine((x) => x.pick({ op: 'new', sheets: [b] }, 0))).picks.filter((p) => p.id === b.id)).toHaveLength(1);
  });
  it('ยกเลิกได้เฉพาะใบที่โลจิสออก · คืนของกับเลือกชนิดสินค้าเป็นเรื่องของคลัง · หัวหน้าติ๊กเมนูนี้ได้ รหัสมั่วไม่ได้', async () => {
    const all = (await mine((x) => x.osync(0))).picks, own = all.find((p) => p.by === 'โลจิส นิด' && !p.off), wh = all.find((p) => p.by === 'คลัง' && !p.off); expect((await mine((x) => x.pick({ op: 'off', id: wh.id }, 0))).err).toMatch(/คลังเป็นคนออก/); expect((await sync([])).picks.find((p) => p.id === wh.id).off).toBeUndefined();
    expect((await mine((x) => x.pick({ op: 'new', sheets: [sh('back', own.labs)] }, 0))).err).toBe('ข้อมูลไม่ครบ'); expect(await mine((x) => x.pick({ op: 'kind', s: 'PIL', k: 'big' }, 0))).toMatchObject({ code: '42501' });
    const r = await mine((x) => x.pick({ op: 'off', id: own.id }, 0)); expect(r.picks.find((p) => p.id === own.id)).toMatchObject({ off: true }); expect(lab(r, 'R501').pk).toBeUndefined();
    for (const u of [VIEW, OUT]) expect(await as(u, () => both((x) => x.pick({ op: 'new', sheets: [sh('small', { R501: { PIL: 1 } })] }, 0))), u).toMatchObject({ code: '42501' });
    await pg.as(HEAD); await pg.q('select public.team_logis_set($1, $2, $3, $4)', [LOG, '', ['pick', 'stat'], true]); await pg.as('owner'); expect((await pg.q('select menus from public.team_logis where user_id = $1', [LOG]))[0].menus).toEqual(['stat', 'pick']); await pg.as(HEAD); await expect(pg.q('select public.team_logis_set($1, $2, $3, $4)', [LOG, '', ['pack'], true])).rejects.toThrow(/เมนูไม่ถูกต้อง/);
    await menus(['send', 'tag', 'truck', 'tell', 'stat']);
  });
});

describe('หน้าออเดอร์ + วางไฟล์ (team_v32_orders)', () => {
  const as = async (u, f) => { uid = u; try { return await f(); } finally { uid = HEAD; } }, get = (rev = 0) => both((api) => api.osync(rev)), BI = 'Business Idea';
  const oload = (o) => { const id = C.uid(); return both((api) => api.oload({ id, name: 'a.xlsx', labels: [], ords: [], names: { PIL: 'หมอน B' }, n: { cars: { [BI]: 1 }, ords: 1 }, ...o }, 0)); };
  const bi = (so, items, o) => L(so, items, { so, car: BI, ...o }), ord = (so, o) => ({ car: BI, so, day: '2026-12-27', ...o }), who = { cust: 'คุณ ก', phones: ['081-111-1111'], addr: '1/2 ม.3', cod: 900, notes: [], two: null };
  const find = (r, so) => r.ords.find((x) => x.so === so);
  it('เข้าทั้งใบที่ครบและที่ยังขาด · แก้ครบแล้วหายจากที่ค้างเอง · ประวัติไฟล์บอกจำนวน', async () => {
    const hold = { mx: [['เลขออเดอร์', null], ['ZB2', '']], fix: {} }, d1 = await oload({ dry: true, labels: [bi('ZB1', { PIL: 1 })] }); expect(d1.sum.add).toEqual(['ZB1']);
    let r = await oload({ labels: [bi('ZB1', { PIL: 1 }, { note: 'ใส่กล่อง M' })], ords: [ord('ZB1', { d: who }), ord('zb2', { d: who, hold }), { car: 'KEX', so: 'ZK1', hold }] });
    expect(r.sum).toMatchObject({ add: ['ZB1'], hold: 2, ords: 1 }); expect(find(r, 'ZB1').d).toMatchObject({ cust: 'คุณ ก', cod: 900 }); expect(find(r, 'ZB2').hold.mx[0]).toEqual(['เลขออเดอร์', null]); expect(r.hist[0]).toMatchObject({ name: 'a.xlsx', n: { add: 1, hold: 2, cars: { [BI]: 1 } } });
    r = await oload({ edit: true, labels: [bi('ZB2', { PIL: 2 })] }); expect(find(r, 'ZB2').hold).toBeUndefined(); expect(find(r, 'ZB2').d.addr).toBe('1/2 ม.3'); expect(r.hist[0].n.add).toBe(1);
    r = await oload({ edit: true, ords: [{ car: 'KEX', so: 'ZK1', hold: null }] }); expect(find(r, 'ZK1')).toBeUndefined(); expect((await get(r.rev - 1)).ords.map((x) => x.k)).toEqual(['KEX|ZK1']);
    await oload({ ords: [ord('ZB2', { d: { ...who, addr: 'ใหม่' } })] }); expect(find(await get(), 'ZB2').d.addr).toBe('ใหม่');
    const id = C.uid(), p = { id, name: 'b', labels: [bi('ZB3', { PIL: 1 })], ords: [], n: {} }; r = await both((api) => api.oload(p, 0)); expect((await both((api) => api.oload(p, 0))).sum).toEqual(r.sum);
    for (const x of [{}, { ords: [ord('')] }, { ords: [ord('ZB9', { d: [1] })] }, { labels: 'x' }, { id: 'x', ords: [ord('ZB9', { d: {} })] }]) expect((await oload(x)).err || (await oload(x)).code).toBeTruthy();
    expect(find(await get(), 'ZB9')).toBeUndefined();
  });
  it('ไฟล์ที่ค้างอยู่ในลิงก์: รับผ่านหน้าใหม่ เวลาเข้าเป็นเวลาที่เขาส่ง · ใบที่ฐานไม่รับ ไม่ลบที่ค้างไว้', async () => {
    const r = await oload({ labels: [{ ...bi('ZB4', { PIL: 1 }), items: [] }], ords: [ord('ZB4', { hold: { mx: [] } })] }); expect(r.sum).toMatchObject({ bad: ['ZB4'], hold: 1 }); expect(find(await get(), 'ZB4').hold).toEqual({ mx: [] });
    await oload({ edit: true, labels: [{ ...bi('ZB4', { PIL: 1 }), items: [] }] }); expect(find(await get(), 'ZB4').hold).toEqual({ mx: [] });
  });
  it('จดว่าพิมพ์แล้ว · PDF ของ Best เก็บ เปิด เอาออก', async () => {
    let r = await both((api) => api.omark([{ k: 'lab:ZB1', s: 'a1' }, { k: 'job:2026-12-27:24|กข', s: '' }], 0)); expect(r.prints.map((x) => x.k)).toEqual(['job:2026-12-27:24|กข', 'lab:ZB1']); r = await both((api) => api.omark([{ k: 'lab:ZB1', s: 'a2' }], r.rev)); expect(r.prints).toEqual([expect.objectContaining({ k: 'lab:ZB1', s: 'a2' })]);
    for (const m of [[], [{ k: 'x:1' }], [{ k: 'lab:' }], 'x']) await both((api) => api.omark(m, 0));
    const id = C.uid(), put = { op: 'put', id, name: 'User Center.pdf', pages: [{ n: 1, c: '69000000000001', s: ['PIL'] }], b: Buffer.from('%PDF-1.4 x').toString('base64') };
    r = await both((api) => api.opdf(put, 0)); expect(r.pdfs[0]).toMatchObject({ id, name: 'User Center.pdf', pages: put.pages }); await both((api) => api.opdf(put, 0)); expect(await both((api) => api.opdf({ op: 'get', id }))).toEqual({ id, name: 'User Center.pdf', b: put.b });
    for (const x of [{ b: 'AAAA' }, { pages: [] }, { op: 'อะไร' }, { id: 'x' }]) await both((api) => api.opdf({ ...put, id: C.uid(), ...x }, 0));
    r = await both((api) => api.opdf({ op: 'drop', id }, r.rev)); expect(r.pdfs).toEqual([{ id, gone: true }]); expect((await get()).pdfs).toEqual([]); expect((await both((api) => api.opdf({ op: 'get', id }))).err).toMatch(/ถูกลบ/);
  });
  it('บัญชีโลจิสได้เหมือนกันทุกช่องทั้งสองทาง · คนนอกไม่ได้ · ยิงผ่านหน้านี้ได้เฉพาะคนในทีม', async () => {
    const r = await as(LOG, () => get()); expect(r.labels.length).toBeGreaterThan(2); expect(find(r, 'ZB1').d.cust).toBe('คุณ ก'); expect(JSON.stringify(r)).not.toMatch(/น้อง ค|กะเช้า|โต๊ะ 1/); await as(LOG, () => get(r.rev - 3));
    await as(LOG, () => oload({ labels: [bi('ZB5', { PIL: 1, NEW9: 1 })], names: { PIL: 'ทับชื่อ', NEW9: 'ของใหม่' }, ords: [ord('ZB5', { d: who })] })); expect((await get()).items).toEqual(expect.arrayContaining([expect.objectContaining({ s: 'PIL', n: 'หมอน B' }), expect.objectContaining({ s: 'NEW9', n: 'ของใหม่' })]));
    await as(LOG, () => both((api) => api.omark([{ k: 'lab:ZB5', s: 'q' }], 0))); expect((await get()).prints.find((x) => x.k === 'lab:ZB5').by).toBe('โลจิส นิด');
    for (const u of [OUT, VIEW, STAFF]) { await as(u, () => get()); await as(u, () => oload({ labels: [bi('ZB6', { PIL: 1 })] })); const e = ev('open', 'ZB5'); await as(u, () => both((api) => api.osync(0, [e]))); }
    expect((await as(LOG, () => both((api) => api.osync(0, [ev('open', 'ZB5')])))).code).toBe('42501');
  });
});

describe('ของที่ต้องเบิกจากทีม QA / กอง Return (team_v39_qa, team_v40_return)', () => {
  it('ของที่เบิกจาก QA (รหัส#QA): นับแยกจากของใหม่ · ชื่อสินค้าอยู่ที่รหัสเดิม ไม่เกิดสินค้าใหม่ · ออเดอร์เดิมกลับมาในเลขใบใหม่ยังจับได้', async () => {
    let r = await load([L('KQA1', { PIL: 1, 'pil#qa': 2 }, { so: 'SO-QA' })], { names: { PIL: 'หมอน B', 'BED6#QA': 'ชื่อผิดที่' } }); expect(lab(r, 'KQA1').items).toEqual([{ s: 'PIL', q: 1 }, { s: 'PIL#QA', q: 2 }]); expect(r.items.filter((x) => /#/.test(x.sku))).toEqual([]);
    r = await sync([ev('open', 'KQA1'), ev('ok', 'KQA1', { s: 'PIL#QA', n: 2 }), ev('ok', 'KQA1', { s: 'PIL#QA' }), ev('ok', 'KQA1', { s: 'PIL' }), ev('done', 'KQA1')]); expect(r.res.map((x) => x.no || '')).toEqual(['', '', 'over', '', '']); expect(lab(r, 'KQA1').got).toEqual({ PIL: 1, 'PIL#QA': 2 });
    await load([L('KQA2', { PIL: 3 }, { so: 'SO-QA' })]); expect(lab(await sync([]), 'KQA2').re).toMatchObject({ st: 'done' });
  });
  it('ของที่เบิกจาก Return (รหัส#RT): กติกาเดียวกัน · รหัสเดียวกันสามกองในใบเดียวไม่ปนกัน · หยิบของใหม่มาแทนลงบันทึกแล้วรู้ชื่อ', async () => {
    let r = await load([L('KRT1', { PIL: 1, 'pil#rt': 2, 'PIL#QA': 1 }, { so: 'SO-RT' })], { names: { 'BED6#RT': 'ชื่อผิดที่' } }); expect(lab(r, 'KRT1').items).toEqual([{ s: 'PIL', q: 1 }, { s: 'PIL#QA', q: 1 }, { s: 'PIL#RT', q: 2 }]); expect(r.items.filter((x) => /#/.test(x.sku))).toEqual([]);
    r = await sync([ev('open', 'KRT1'), ev('item', 'KRT1', { s: 'PIL', x: { want: 'PIL#RT' } }), ev('ok', 'KRT1', { s: 'PIL#RT', n: 2 }), ev('ok', 'KRT1', { s: 'PIL#RT' }), ev('ok', 'KRT1', { s: 'PIL#QA' }), ev('ok', 'KRT1', { s: 'PIL' }), ev('done', 'KRT1')]); expect(r.res.map((x) => x.no || '')).toEqual(['', '', '', 'over', '', '', '']); expect(lab(r, 'KRT1').got).toEqual({ PIL: 1, 'PIL#QA': 1, 'PIL#RT': 2 });
    await load([L('KRT2', { PIL: 4 }, { so: 'SO-RT' })]); expect(lab(await sync([]), 'KRT2').re).toMatchObject({ st: 'done' });
  });
});

describe('ผลของแอป (team_v46_proof)', () => {
  it('ผลของแอป: ยิงครบ / ให้ผ่าน / ไม่มีใครยิง แยกกัน · ผิดกี่ครั้งก็นับออเดอร์เดียว · หลังรถออกดูเวลารถของเจ้านั้น · เสร็จช้ากว่า 7 วันไม่ย้ายยอดเก่า', async () => {
    const day = (n) => C.dayOf(Date.now() + n * 864e5), at = (n, hm) => new Date(day(n) + 'T' + hm + ':00+07:00').toISOString(), X = -5;
    await both((a) => a.conf({ trucks: { KEX: '15:00', รถบริษัท: '08:00' } }, 0)); const old = ((await both((a) => a.proof(day(X), day(X)))).days[0] || { left: 0 }).left;      // ใบของเทสต์อื่นที่ค้างอยู่วันเดียวกัน
    await load([L('E01', { BED5: 1 }, { so: 'SO-E1', day: day(X) }), L('E02', { PIL: 1 }, { so: 'SO-E1', day: day(X) }), L('E03', { PIL: 2 }, { so: 'SO-E2', day: day(X) }), L('E04', { PIL: 1 }, { so: 'SO-E3', day: day(X) }), L('E05', { PIL: 1 }, { so: 'SO-E4', day: day(X), st: 'cancel' }),
      L('E06', { PIL: 1 }, { so: 'SO-E5', day: day(X + 1), car: 'รถบริษัท' }), L('E07', { PIL: 1 }, { so: 'SO-E6', day: day(X), car: 'Best' }), L('E08', { PIL: 1 }, { so: 'SO-E7', day: day(-9) })]);
    const go = (id, s, q, n, hm, k = 'ok') => sync([ev('open', id, { t: at(n, hm) }), ev(k, id, { s, n: q, t: at(n, hm) }), ev('done', id, { t: at(n, hm) })]);
    await sync([ev('size', 'E01', { s: 'BED6', x: { want: 'BED5' }, t: at(X, '14:00') }), ev('size', 'E01', { s: 'BED6', x: { want: 'BED5' }, t: at(X, '14:01') }), ev('item', 'E02', { s: 'BED6', x: { want: 'PIL' }, t: at(X, '14:02') }), ev('over', 'E01', { s: 'BED5', t: at(X, '14:03') }), ev('item', null, { s: 'PIL', t: at(X, '14:04') }), ev('cancel', 'E05', { t: at(X + 1, '01:00') })]);
    await go('E01', 'BED5', 1, X, '14:10', 'hand'); await go('E02', 'PIL', 1, X, '15:20'); await sync([ev('open', 'E03', { t: at(X, '16:30') }), ev('ok', 'E03', { s: 'PIL', n: 1, t: at(X, '16:30') }), ev('pass', 'E03', { s: 'ตรวจด้วยตาแล้ว', t: at(X, '16:31') })]);
    await go('E06', 'PIL', 1, X, '19:00'); await go('E07', 'PIL', 1, X, '23:50'); await go('E08', 'PIL', 1, -1, '10:00');
    const r = await both((a) => a.proof(day(-9), day(-1))), of = (n) => r.days.find((y) => y.d === day(n));
    expect(of(X)).toEqual({ d: day(X), scan: 3, pass: 1, hand: 1, left: old + 1, h: { 15: [1, 0], 16: [0, 1], 19: [1, 0], 23: [1, 0] }, car: { KEX: [1, 1], Best: [1, null] }, over: 1, loose: 1,
      bad: [{ t: expect.any(String), k: 'size', o: 'SO-E1', s: 'BED6', w: 'BED5', n: 2 }, { t: expect.any(String), k: 'item', o: 'SO-E1', s: 'BED6', w: 'PIL', n: 1 }, { t: expect.any(String), k: 'cancel', o: 'SO-E4', n: 1 }] });
    expect(of(X + 1)).toEqual({ d: day(X + 1), scan: 0, pass: 0, hand: 0, left: 0, h: {}, car: { รถบริษัท: [1, 0] }, over: 0, loose: 0, bad: [] }); expect(of(-9)).toMatchObject({ scan: 0, left: 1, car: {} }); expect((of(-1) || { scan: 0 }).scan).toBe(0);       // เสร็จช้า 8 วัน ยังเป็น left ของวันส่ง ไม่นับซ้ำ
    expect(r.names).toEqual({ BED5: 'ที่นอน A 5 ฟุต', BED6: 'ที่นอน A 6 ฟุต', PIL: 'หมอน B' }); expect(r.trucks).toEqual({ KEX: '15:00', รถบริษัท: '08:00' });
    for (const [a, b] of [[day(0), day(-1)], [day(-101), day(0)], [null, day(0)]]) expect((await both((x) => x.proof(a, b))).code).toBe('P0001');
    uid = STAFF; expect((await both((x) => x.proof(day(X), day(X)))).code).toBe('42501'); uid = OUT; for (const x of [real, demo]) expect((await x.proof(day(X), day(X)).catch((e) => e)).code).toBe('42501'); uid = VIEW; expect((await both((x) => x.proof(day(X), day(X)))).days.length).toBe(1); uid = HEAD;
  });
});
