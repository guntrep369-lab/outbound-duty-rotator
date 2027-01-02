/**
 * สำรองและกู้ออเดอร์กับประวัติยิงตรวจ (team_v45_scan_backup): สำรองจากฐานจริง (PGlite) → ล้างฐาน → กู้ผ่านตัวเชื่อมของหน้าตั้งค่า → ต้องได้ของเดิมทุกตาราง
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

globalThis.window = globalThis;
for (const f of ['scan/scan-core.js', 'scan/scan-read.js', 'scan/scan-db.js', 'setup/setup-io.js']) await import('../../public/team/' + f);
delete globalThis.window;                                                         // มี window แล้ว PGlite เข้าใจว่าอยู่ในเบราว์เซอร์
const G = globalThis, C = G.ScanCore, today = C.dayOf(Date.now()), month = today.slice(0, 7), later = C.dayOf(Date.now() + 40 * 864e5), id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), LEAD = id(2), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6);
const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789', CUST = 'ลูกค้า สมมติ', TEL = '0800000000', ADDR = '99 ถนนสมมติ', TABS = ['scan_label', 'scan_ev', 'scan_ord', 'scan_item', 'scan_bar', 'scan_note', 'scan_pick', 'scan_print', 'scan_file', 'scan_inv', 'scan_inv_label'];
let pg, uid = HEAD, db, io;
beforeAll(async () => {
  pg = await teamPg([1, 2, 3, 4, 5, 6].map((n) => [id(n), n + '@x.co'])); await pg.as('owner');
  for (const [u, r] of [[HEAD, 'head'], [LEAD, 'lead'], [STAFF, 'staff'], [VIEW, 'viewer']]) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', 'คน ' + r, r]);
  await pg.q("insert into public.team_logis (user_id, email, name, menus) values ($1, '6@x.co', 'โลจิส นิด', '{stat,send}')", [LOG]);
  const rpc = async (name, args) => {
    await pg.as(uid); const k = Object.keys(args || {});
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { team: true, code: e.code }); }
  };
  const team = { mode: 'live', rpc }; db = G.ScanDB.supa(team); io = G.SetupIo.create({ db: team, today, roster: () => ({}), changed() {}, store: { getItem: () => null, setItem() {}, removeItem() {} } });
  await rpc('team_set_share', { p_kind: 'backup', p_token: CODE });
}, 60000);

const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, no = async (f) => { try { await f(); } catch (e) { return e.message; } return ''; };
const nightly = async () => { await pg.as('anon'); return JSON.parse(JSON.stringify((await pg.q('select public.team_backup($1) r', [CODE]))[0].r)); };
/** ทั้งตารางเรียงแล้ว · ไม่เทียบเลขรอบ ลำดับในฐาน เครื่องที่ถือใบอยู่ และข้อมูลลูกค้าที่ตั้งใจไม่สำรอง */
const dump = async () => { await pg.as('owner'); const o = {}; for (const t of TABS) o[t] = (await pg.q(`select to_jsonb(rw) - '{rev,seq,open,open_by,d}'::text[] r from public.${t} rw${t === 'scan_ord' ? ' where hold is not null or ed is not null' : ''} order by 1`)).map((x) => x.r); o.conf = (await pg.q("select conf #- '{strat,rev}' conf from public.scan_state"))[0].conf; return o; };
const wipe = async () => { await pg.as('owner'); await pg.db.exec(TABS.slice().reverse().map((t) => `delete from public.${t};`).join('') + "update public.scan_state set rev = 0, conf = '{}'"); };
const L = (i, its, o) => ({ id: i, code: i.split('#')[0], so: i.split('#')[0], car: 'KEX', lab: '', truck: '', day: today, items: Object.keys(its).map((s) => ({ s, q: its[s] })), multi: false, st: 'wait', to: '', note: '', con: '', ...o });
const ev = (k, l, o) => ({ id: C.uid(), k, l, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o });

describe('สำรองแล้วกู้กลับ', () => {
  let file, before;
  it('ไฟล์ทุกคืนมีออเดอร์ครบ แต่ไม่มีชื่อ เบอร์ ที่อยู่ลูกค้า', async () => {
    const d = { cust: CUST, phones: [TEL], addr: ADDR, cod: 0, notes: [] };
    await db.oload({ id: C.uid(), name: 'งาน.xlsx', names: { BED: 'ที่นอน ตัวอย่าง', PIL: 'หมอน ตัวอย่าง' }, n: {}, labels: [L('K0001', { BED: 1, PIL: 2 }), L('K0002', { PIL: 1 }), L('B0001', { PIL: 1 }, { car: 'Business Idea' }), L('K0003', { BED: 1 }, { day: later })],
      ords: [{ car: 'Business Idea', so: 'B0001', day: today, d }, { car: 'KEX', so: 'K0009', day: today, hold: { mx: [['รหัส'], ['?']], fix: {}, odd: [], raw: {} } }] }, 0);
    await db.oload({ id: C.uid(), name: '', edit: true, names: {}, n: {}, labels: [], ords: [{ car: 'Business Idea', so: 'B0001', day: today, d, ed: { f: { i: 'aa', phones: 'bb', addr: 'cc' }, x: ['B0001'], t: 'แก้เบอร์โทร' } }] }, 9e9);
    await db.osync(0, [ev('open', 'K0001'), ev('item', 'K0001', { s: 'BED' }), ev('ok', 'K0001', { s: 'PIL', n: 2 }), ev('ok', 'K0001', { s: 'BED', n: 1 }), ev('done', 'K0001'), ev('unknown', null, { s: '8850000000017' }), ev('open', 'K0002')]);
    await db.match('8850000000017', 'PIL'); await db.note({ op: 'add', id: C.uid(), act: 'post', to: later, codes: ['B0001'] }); await db.omark([{ k: 'lab:B0001', s: 'x1' }]);
    await db.pick({ op: 'new', sn: 'คอม', sheets: [{ id: C.uid(), kind: 'small', x: { cars: ['KEX'], day: today }, labs: { K0002: { PIL: 1 } } }] }); await db.conf({ keep: 120 }); await db.inv({ op: 'make', id: C.uid() }); await db.pick({ op: 'strat', was: null, l: [{ id: 'a', n: 'ที่นอน', src: [], cats: ['mat'], z: [], add: [], cut: [], cars: [], one: '', mix: true, max: 8 }] });
    before = await dump(); for (const t of TABS) expect(before[t].length, t).toBeGreaterThan(0);
    file = await nightly(); const mine = file.rows.filter((r) => /^scan\//.test(r.k)), txt = JSON.stringify(file); expect(mine.map((r) => r.k)).toEqual(['scan/bar', 'scan/conf', 'scan/ev/' + month, 'scan/file', 'scan/inv', 'scan/invl', 'scan/item', 'scan/label/' + later.slice(0, 7), 'scan/label/' + month, 'scan/note', 'scan/ord', 'scan/pick', 'scan/print'].sort());
    for (const s of [CUST, TEL, ADDR]) expect(txt).not.toContain(s); expect(mine.find((r) => r.k === 'scan/ord').v.find((o) => o.so === 'B0001').ed).toMatchObject({ f: { i: 'aa' }, x: ['B0001'] }); expect(txt).not.toContain('"phones"');
    const plain = (l) => l.map((x) => ({ k: x.k, v: x.v })); expect(plain(await db.exportRows())).toEqual(plain(mine));
  });
  it('ฐานหายทั้งหมด: กู้แล้วได้ของเดิมทุกตาราง ตั้งค่าเดิม · กดซ้ำไม่เพิ่ม', async () => {
    await wipe(); const f = io.orders(JSON.stringify(file)); expect([f.n, f.rows[0].k]).toEqual([4, 'scan/item']);
    expect(await io.refill(f, true)).toMatchObject({ label: 4, item: 2 }); await pg.as('owner'); expect((await pg.q('select count(*)::int n from public.scan_label'))[0].n).toBe(0); expect((await pg.q('select rev::int r from public.scan_state'))[0].r).toBe(0);
    const n = await io.refill(f, false); expect([n.label, n.item, n.ord, n.ev]).toEqual([4, 2, 2, before.scan_ev.length]);
    const want = { ...before, scan_ord: before.scan_ord.map((o) => (o.so === 'B0001' ? { ...o, ed: { ...o.ed, f: { i: 'aa' } } } : o)) }; expect(await dump()).toEqual(want);
    expect(Object.values(await io.refill(f, false)).reduce((a, x) => a + x, 0)).toBe(0); expect(await dump()).toEqual(want);
    const st = await db.osync(0); expect(st.strat.l.map((x) => x.n)).toEqual(['ที่นอน']); expect(st.strat.rev).toBe(st.rev);      // กลยุทธ์ที่กู้มานับเป็นของใหม่ เครื่องอื่นถึงจะรับ
    const s = await db.story('K0001'); expect(s.ev.map((e) => e.k).join(' ')).toContain('item ok ok done'); await db.osync(0, [ev('open', 'K0002'), ev('ok', 'K0002', { s: 'PIL', n: 1 }), ev('done', 'K0002')]); expect((await db.osync(0)).labels.find((l) => l.id === 'K0002').st).toBe('done');      // ยิงต่อได้
  });
  it('หายไปบางใบ: เติมเฉพาะใบนั้น ใบที่ทำต่อไปแล้วไม่ถอยกลับ · เครื่องที่เปิดอยู่ได้ใบคืนเอง', async () => {
    const rev = (await db.osync(0)).rev; await pg.as('owner'); await pg.db.exec("delete from public.scan_label where id = 'K0001'"); const f = io.orders(JSON.stringify(file)), n = await io.refill(f, false);
    expect([n.label, n.item, n.ord]).toEqual([1, 0, 0]); expect(n.ev).toBe(before.scan_ev.filter((e) => e.label === 'K0001').length); const r = await db.osync(rev); expect(r.full).toBe(false); expect(r.labels.map((l) => [l.id, l.st])).toEqual([['K0001', 'done']]);
    expect((await db.osync(0)).labels.find((l) => l.id === 'K0002').st).toBe('done'); await db.conf({ keep: 60 }); await io.refill(f, false); expect((await db.osync(0)).conf.keep).toBe(60);
  });
  it('ไฟล์เก่ากว่าโครงสร้างตาราง ใช้ค่าตั้งต้น · รูปที่ไม่มีแล้วตัดออก · ไฟล์เสียไม่ลงครึ่ง ๆ', async () => {
    await wipe(); const row = { ...file.rows.find((r) => r.k === 'scan/label/' + month).v[0] }; delete row.carton; delete row.note; const ok = await db.restore([{ k: 'scan/item', v: [{ sku: 'X1', name: 'ก', pic: 'a'.repeat(20) }] }, { k: 'scan/label/' + month, v: [row] }]);
    expect(ok).toMatchObject({ item: 1, label: 1 }); await pg.as('owner'); expect((await pg.q('select carton, note from public.scan_label'))[0]).toEqual({ carton: '', note: '' }); expect((await pg.q('select pic from public.scan_item'))[0].pic).toBe(null);
    expect(await no(() => db.restore([{ k: 'scan/item', v: [{ sku: 'X2', name: 'ข' }] }, { k: 'scan/label/' + month, v: [{ id: 'Z', day: 'x' }] }]))).toMatch(/^ไฟล์นี้เสีย กู้ไม่ได้/); await pg.as('owner'); expect((await pg.q("select 1 from public.scan_item where sku = 'X2'")).length).toBe(0);
    expect(await no(() => db.restore([{ k: 'store/items', v: [] }]))).toBe('ไฟล์นี้ไม่มีออเดอร์'); expect(await no(() => db.restore({}))).toBe('ไฟล์นี้ไม่มีออเดอร์');
  });
  it('เฉพาะหัวหน้า · คนนอกเรียกไม่ได้ · ฟังก์ชันข้างในเรียกตรงไม่ได้', async () => {
    for (const u of [LEAD, STAFF, VIEW, OUT, LOG]) { expect(await as(u, () => no(() => db.exportRows()))).toBe('เฉพาะหัวหน้า'); expect(await as(u, () => no(() => db.restore([{ k: 'scan/item', v: [] }])))).toBe('เฉพาะหัวหน้า'); }
    await pg.as('anon'); expect(await pg.err('select public.scan_backup()')).toMatch(/permission denied/); expect(await pg.err("select public.scan_restore('[]')")).toMatch(/permission denied/);
    await pg.as(HEAD); expect(await pg.err('select team_private.scan_rows()')).toMatch(/permission denied/); expect(await pg.err("select team_private.scan_put('scan_item', '[]', 1, 'true')")).toMatch(/permission denied/);
  });
  it('ไฟล์ผิดชนิดบอกตรง ๆ · ฐานว่างไม่มีก้อนเกิน', async () => {
    expect(await no(async () => io.orders('x'))).toBe('ไฟล์นี้ไม่ใช่ไฟล์สำรอง'); expect(await no(async () => io.orders(JSON.stringify({ kind: 'outbound-team-backup', rows: [{ k: 'kpi/cfg', v: {} }] })))).toBe('ไฟล์นี้ยังไม่มีออเดอร์ เลือกไฟล์ที่ใหม่กว่านี้');
    expect(await no(async () => io.orders(JSON.stringify({ kind: 'outbound-team-backup', rows: [{ k: 'scan/demo', v: [{}] }] })))).toBe('ไฟล์นี้มาจากโหมดซ้อม ใช้กับของจริงไม่ได้'); await wipe(); expect(await db.exportRows()).toEqual([]);
  });
});

describe('โหมดซ้อม', () => {
  it('สำรองแล้วกู้เฉพาะใบที่หายไป · ลองดูก่อนไม่เปลี่ยนอะไร · ไฟล์จริงใช้ไม่ได้', async () => {
    const box = {}, team = { mode: 'demo', me: async () => ({ member: { user_id: HEAD, role: 'head', name: 'เอ', active: true }, logis: null }) }, d = G.ScanDB.mem(team, { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = v; }, removeItem: (k) => { delete box[k]; } });
    await d.oload({ id: C.uid(), name: 'งาน.xlsx', names: { PIL: 'หมอน' }, n: {}, labels: [L('K0001', { PIL: 1 }), L('B0001', { PIL: 1 }, { car: 'Business Idea' })], ords: [{ car: 'Business Idea', so: 'B0001', day: today, d: { cust: CUST, phones: [TEL], addr: ADDR, cod: 0, notes: [] } }] }, 0);
    await d.osync(0, [ev('open', 'K0001'), ev('ok', 'K0001', { s: 'PIL', n: 1 }), ev('done', 'K0001')]); const rows = await d.exportRows(); expect(JSON.stringify(rows)).not.toContain(CUST);
    const S = JSON.parse(box[G.ScanDB.KEY]); delete S.L.K0001; S.ev = []; box[G.ScanDB.KEY] = JSON.stringify(S); const was = box[G.ScanDB.KEY];
    expect(await d.restore(rows, true)).toMatchObject({ label: 1, ev: 3, item: 0 }); expect(box[G.ScanDB.KEY]).toBe(was); expect(await d.restore(rows)).toMatchObject({ label: 1, ev: 3 });
    expect((await d.osync(0)).labels.find((l) => l.id === 'K0001').st).toBe('done'); expect(await no(() => d.restore([{ k: 'scan/label/' + month, v: [] }]))).toBe('ไฟล์นี้เป็นของจริง โหมดซ้อมกู้ไม่ได้');
  });
});
