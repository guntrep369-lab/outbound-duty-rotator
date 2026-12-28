/**
 * หัวหน้าให้ออเดอร์ผ่านโดยไม่ยิง + ไฟล์ส่ง Inventory ไปตัดสต๊อก (team_v38_order_inv): แพ็กครบแล้วเข้าไฟล์ครั้งเดียว ของที่เปลี่ยนทีหลังเป็นแถวแก้
 * ทุกเรื่องวิ่งบนฐานจริง (PGlite) กับโหมดซ้อมพร้อมกัน ผลต้องเหมือนกัน · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

globalThis.window = globalThis;
for (const f of ['scan/scan-core.js', 'scan/scan-read.js', 'scan/scan-view.js', 'scan/scan-db.js', 'orders/ord-core.js', 'orders/ord-inv.js', 'team-scan.js']) await import('../../public/team/' + f);
delete globalThis.window;                                                         // มี window แล้ว PGlite เข้าใจว่าอยู่ในเบราว์เซอร์
const G = globalThis, C = G.ScanCore, D = G.ScanDB, V = G.OrdInv, H = 36e5, DAY = 864e5, work = C.dayOf(Date.now() - 5 * H), plus = (n) => C.dayOf(Date.parse(work + 'T12:00:00+07:00') + n * DAY);
const id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), LEAD = id(2), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6);
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [LEAD]: ['lead', 'กะ ข'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] }, LG = { [LOG]: { name: 'โลจิส นิด', menus: ['stat', 'send', 'tag', 'truck', 'tell'], active: true, pw_temp: false } };
let pg, real, demo, uid = HEAD, box = {};
beforeAll(async () => {
  pg = await teamPg([1, 2, 3, 4, 5, 6].map((n) => [id(n), n + '@x.co'])); await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [LOG, '6@x.co', LG[LOG].name, LG[LOG].menus]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { code: e.code }); }
  } });
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: LG[uid] || null }) }, { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = v; }, removeItem: (k) => { delete box[k]; } }, {});
}, 60000);

const T = (k, x) => (['now', 'at', 'in_at', 'up_at', 'in'].includes(k) && typeof x === 'string' ? 'T' : x);
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v), clean = (v) => sorted(JSON.parse(JSON.stringify(v, (k, x) => T(k, x))));
async function both(f, note) {
  const run = async (api) => { try { return { ok: await f(api) }; } catch (e) { return { err: e.message, code: e.code }; } }, a = await run(real), b = await run(demo);
  expect(clean(b), note).toEqual(clean(a)); return a.err ? a : a.ok;
}
const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } }, inv = (p) => both((a) => a.inv(p)), see = () => inv({ op: 'see' }), make = (i) => inv({ op: 'make', id: i || C.uid() });
/** เริ่มฐานใหม่ทั้งสองข้าง */
const wipe = async () => { await pg.as('owner'); await pg.db.exec('delete from public.scan_label; delete from public.scan_inv; delete from public.scan_item; delete from public.scan_file; delete from public.scan_ord; update public.scan_state set rev = 0'); box = {}; };
/** ย้อนเวลา: ใบกับไฟล์ที่ทำไว้ เก่าลง n วัน */
const age = async (n) => {
  await pg.as('owner'); await pg.db.exec(`update public.scan_label set day = day - ${n}, at = at - interval '${n} days'; update public.scan_inv set day = day - ${n}, at = at - interval '${n} days'; update public.scan_inv_label set day = day - ${n}, at = at - interval '${n} days'; update public.scan_ev set at = at - interval '${n} days', t = t - interval '${n} days'`);
  const S = JSON.parse(box[D.KEY]), d = (x) => C.dayOf(Date.parse(x + 'T12:00:00+07:00') - n * DAY), t = (x) => (x ? new Date(Date.parse(x) - n * DAY).toISOString() : x); Object.values(S.L).concat(Object.values(S.IL || {}), S.IV || []).forEach((l) => { l.day = d(l.day); l.at = t(l.at); }); S.ev.forEach((e) => { e.at = t(e.at); e.t = t(e.t); }); box[D.KEY] = JSON.stringify(S);
};
const NM = { BED: 'ที่นอน ตัวอย่าง 6 ฟุต', PIL: 'หมอน ตัวอย่าง', DUV: 'ผ้านวม ตัวอย่าง', 'NOSKU-1': 'ถุงคลุม' };
const L = (i, its, o) => ({ id: i, code: i.split('#')[0], so: i.split('#')[0], car: 'KEX', lab: '', truck: '', day: work, items: Object.keys(its).map((s) => ({ s, q: its[s] })), multi: false, st: 'wait', to: '', note: '', con: '', ...o });
const load = (labels) => { const p = { id: C.uid(), name: 'a.xlsx', labels, names: NM, ords: [], n: {} }; return both((a) => a.oload(p, 0)); };
const ev = (k, l, o) => ({ id: C.uid(), k, l, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o }), send = async (list) => { const r = await both((a) => a.osync(0, list)); return r.res.map((x) => x.no || ''); };
const lab = async (i) => (await both((a) => a.osync(0))).labels.find((l) => l.id === i);
const pack = async (...ids) => { for (const i of ids) { const u = await lab(i); expect(await send([ev('open', i), ...u.items.map((x) => ev('ok', i, { s: x.s, n: x.q })), ev('done', i)])).not.toContain('short'); expect((await lab(i)).st).toBe('done'); } };
const rows = (l) => l.map((r) => [r.o, r.s, 'w' in r ? r.w + '>' + r.q : r.q].join(' ')), pass = (i, w) => ev('pass', i, { x: { why: w || C.PASS[1] } });

describe('หัวหน้าให้ผ่านโดยไม่ยิง', () => {
  it('หัวหน้าเท่านั้น · ยอดที่ยิงจริงคงไว้ เหตุผลติดใบ · ย้อนแล้วกลับไปรอยิง · ใบยกเลิก เลื่อน แพ็กแล้ว ผ่านซ้ำไม่ได้', async () => {
    await load([L('P1', { BED: 1, PIL: 2 }), L('P2', { PIL: 1 }), L('P3', { PIL: 1 }, { st: 'cancel' }), L('P4', { PIL: 1 }, { st: 'post', to: plus(3) })]);
    for (const u of [LEAD, STAFF]) expect(await as(u, () => send([pass('P1')]))).toEqual(['role']); await send([ev('open', 'P1'), ev('ok', 'P1', { s: 'PIL' })]);
    expect(await send(['P1', 'P3', 'P4'].map((i) => pass(i, C.PASS[0])))).toEqual(['', 'cancel', 'post']); expect(await send([pass('P1')])).toEqual(['done']);
    let u = await lab('P1'); expect(u).toMatchObject({ st: 'done', why: 'ทดลองระบบ', got: { PIL: 1 } }); expect(u.open).toBeUndefined(); expect(C.passed(C.mk(u))).toBe(true);
    expect(await send([ev('ok', 'P1', { s: 'PIL' })])).toEqual(['done']); await send([ev('reset', 'P1')]); u = await lab('P1'); expect([u.st, u.why, u.got]).toEqual(['wait', '', {}]);
    await pack('P2'); expect(C.passed(C.mk(await lab('P2')))).toBe(false); expect(await as(HEAD, () => send([pass('P2')]))).toEqual(['done']);
  });
  it('เครื่องที่ถือใบอยู่บอกว่าหัวหน้าให้ผ่านแล้ว · ไม่นับเป็นความเร็วของทีม · ไม่ใช่หลักฐานว่ายิงครบ · โลจิสเห็นเป็นแพ็กแล้ว', async () => {
    const db = C.create({ products: { PIL: { n: 'หมอน' } }, labels: [L('S1', { PIL: 2 }), L('S2', { PIL: 1 })] }), s = C.station('a', 'โต๊ะ 1'), now = Date.now(); C.scan(db, s, 'S1', now); expect(s.cur).toBe('S1');
    C.apply(C.byId(db, 'S1'), { ...pass('S1'), st: 'h', sn: 'หน้าออเดอร์' }); expect(C.settle(db, s, now).view.t).toBe('หัวหน้าให้ผ่านใบนี้แล้ว'); expect(s.cur).toBe(null); expect(C.scan(db, s, 'S1', now).view.t).toBe('หัวหน้าให้ผ่านใบนี้แล้ว');
    expect(G.ScanView.status(C.byId(db, 'S1'))).toEqual(['ok', 'หัวหน้าให้ผ่าน']); expect(C.pace(Array.from({ length: 9 }, (_, i) => ({ ...C.byId(db, 'S1'), id: 'x' + i })), now + 1000)).toMatchObject({ n: 0, hour: 0 });
    const p = G.TeamScan.proof([C.byId(db, 'S1')], [[]]); expect(p.s).toBe('pass'); expect(G.TeamScan.say(G.TeamScan.keep(p))).toEqual(['bad', 'หัวหน้าให้ผ่าน ไม่ได้ยิงครบ']);
    await send([pass('P1', C.PASS[2])]); const l = (await as(LOG, () => both((a) => a.osync(0)))).labels.find((x) => x.id === 'P1'); expect(l.st).toBe('done'); expect(l.why).toBeUndefined(); expect(C.passed(C.mk(l))).toBe(false); expect((await as(LOG, () => both((a) => a.osync(0, [pass('P1')])))).code).toBe('42501');
    const o = G.OrdCore.build({ db: C.create({ products: {}, labels: [await lab('P1')] }), ords: new Map(), prints: new Map(), pdfs: [], notes: [], today: work, own: true, cust: true, list: null }).list[0]; expect([o.st, o.pass, o.pwhy, o.left]).toEqual(['done', true, 'เครื่องยิงเสีย', false]);
  });
});

describe('ไฟล์ส่ง Inventory', () => {
  it('ใครทำได้: คนในทีม · ดูอย่างเดียว โลจิส คนนอก ทำไม่ได้ · ข้ามของวันก่อนได้เฉพาะหัวหน้ากับหัวหน้ากะ', async () => {
    await wipe(); for (const u of [VIEW, OUT, LOG]) for (const p of [{ op: 'see' }, { op: 'make', id: C.uid() }, { op: 'get', id: C.uid() }, { op: 'skip' }]) expect((await as(u, () => inv(p))).code).toBe('42501');
    expect((await as(STAFF, () => inv({ op: 'skip' }))).code).toBe('42501'); for (const p of [{}, { op: 'x' }, { op: 'make' }, { op: 'get', id: 'x' }]) expect((await inv(p)).err).toBe('ข้อมูลไม่ครบ'); expect((await inv({ op: 'get', id: C.uid() })).err).toMatch(/ถูกลบ/);
    for (const t of ['scan_inv', 'scan_inv_label']) { await pg.as(HEAD); expect(await pg.err('select * from public.' + t)).toMatch(/permission denied/); } expect(await as(STAFF, see)).toMatchObject({ day: work, no: 1, list: [], fix: [], files: [], n: { new: 0, part: 0 } }); expect((await as(STAFF, () => make())).err).toBe('ยังไม่มีของใหม่ให้ส่ง');
  });
  it('แพ็กครบทุกกล่องเท่านั้น รวมของซ้ำในออเดอร์ · กดซ้ำด้วยรหัสเดิมได้ไฟล์เดิม · ไฟล์ที่สองมีเฉพาะของใหม่ · โหลดไฟล์เก่าได้', async () => {
    await load([L('A1', { BED: 1, PIL: 2, 'NOSKU-1': 1 }), L('A2', { PIL: 1 }, { car: 'Best' }), L('A3', { BED: 1 }, { car: 'รถบริษัท' }), L('A3#T2', { BED: 1 }, { car: 'รถบริษัท' }), L('A3#TG', { PIL: 4 }, { car: 'รถบริษัท' }), L('A4', { PIL: 1 })]);
    await pack('A1', 'A3', 'A3#T2'); let r = await as(STAFF, see); expect(rows(r.list)).toEqual(['A1 BED 1', 'A1 NOSKU-1 1', 'A1 PIL 2']); expect(r.n).toEqual({ new: 1, next: 0, chg: 0, test: 0, part: 1 });
    const i = C.uid(), f = await as(STAFF, () => make(i)); expect(f).toMatchObject({ day: work, no: 1, by: 'น้อง ค', n: 1, q: 4, fix: [] }); expect(f.list).toEqual(r.list); expect(f.list[0]).toEqual({ d: work, c: 'KEX', o: 'A1', s: 'BED', n: NM.BED, q: 1 }); expect(await make(i)).toEqual({ ...f, at: expect.anything() });
    expect((await make()).err).toBe('ยังไม่มีของใหม่ให้ส่ง'); await pack('A3#TG', 'A2'); const g = await make(); expect([g.no, g.n, rows(g.list)]).toEqual([2, 2, ['A2 PIL 1', 'A3 BED 2', 'A3 PIL 4']]);
    r = await see(); expect(r).toMatchObject({ no: 3, list: [], fix: [] }); expect(r.files.map((x) => [x.no, x.n, x.q, x.f])).toEqual([[2, 2, 7, 0], [1, 1, 4, 0]]); expect((await inv({ op: 'get', id: i })).list).toEqual(f.list);
  });
  it('หัวหน้าให้ผ่าน: ทดลองระบบไม่เข้าไฟล์ เหตุผลอื่นเข้าไฟล์ · ให้ตรวจใหม่แล้วยิงจริงถึงเข้า', async () => {
    await load([L('B1', { PIL: 1 }), L('B2', { PIL: 1 })]); await send([pass('B1', C.PASS[0]), pass('B2', C.PASS[1])]); let r = await see(); expect([rows(r.list), r.n.test]).toEqual([['B2 PIL 1'], 1]); await make();
    await send([ev('set-cancel', 'B1'), ev('restore', 'B1')]); expect(await lab('B1')).toMatchObject({ st: 'done', why: C.PASS[0] }); await load([L('B1', { PIL: 1 }, { st: 'cancel' })]); await load([L('B1', { PIL: 1 })]); expect((await see()).n).toMatchObject({ new: 0, test: 1 });      // ยกเลิกแล้วกลับมาทันที ยังเป็นของทดลอง
    await send([ev('set-cancel', 'B1'), ev('pulled', 'B1'), ev('restore', 'B1')]); expect(await lab('B1')).toMatchObject({ st: 'wait', why: '' }); await pack('B1'); r = await see(); expect([rows(r.list), r.n.test]).toEqual([['B1 PIL 1'], 0]); await make();
  });
  it('แจ้งแล้วยกเลิก: รอดึงกล่องออกก่อนถึงแจ้งคืน · กลับมาส่งแพ็กใหม่ = ของใหม่อีกรอบ · ยกเลิกแล้วกลับมาทันโดยไม่ดึงกล่อง = ไม่มีอะไรเปลี่ยน', async () => {
    await send([ev('set-cancel', 'A1')]); expect((await see()).fix).toEqual([]); await send([ev('restore', 'A1')]); expect(await see()).toMatchObject({ list: [], fix: [] });
    await send([ev('set-cancel', 'A1'), ev('pulled', 'A1')]); const r = await see(); expect(r.list).toEqual([]); expect(rows(r.fix)).toEqual(['A1 BED 1>0', 'A1 NOSKU-1 1>0', 'A1 PIL 2>0']); const f = await make(); expect([f.n, f.q, f.list, f.fix.length]).toEqual([0, 0, [], 3]); expect(await see()).toMatchObject({ list: [], fix: [] });
    await send([ev('restore', 'A1')]); await pack('A1'); expect(rows((await see()).list)).toEqual(['A1 BED 1', 'A1 NOSKU-1 1', 'A1 PIL 2']); await make(); expect((await see()).list).toEqual([]);
  });
  it('แจ้งแล้วแก้ของ: รอหัวหน้าเลือกก่อน · ตรวจใหม่แล้วแพ็กจบ = แจ้งยอดที่ถูก · ใช้กล่องเดิม = ไม่แจ้ง · ที่นอนหลายใบรวมเป็นยอดของออเดอร์', async () => {
    await load([L('A2', { PIL: 3, DUV: 1 }, { car: 'Best' }), L('A4', { PIL: 1 })]); let r = await see(); expect([r.list, r.fix]).toEqual([[], []]); await send([ev('reset', 'A2')]); expect((await see()).fix).toEqual([]); await pack('A2'); r = await see(); expect(rows(r.fix)).toEqual(['A2 DUV 0>1', 'A2 PIL 1>3']); await make();
    await load([L('A2', { PIL: 9 }, { car: 'Best' })]); await send([ev('keep', 'A2')]); expect((await see()).fix).toEqual([]);
    await send([ev('set-cancel', 'A3#T2'), ev('pulled', 'A3#T2')]); r = await see(); expect(rows(r.fix)).toEqual(['A3 BED 2>1']); expect((await make()).fix[0]).toMatchObject({ c: 'รถบริษัท', w: 2, q: 1 });
    await load([L('C1', { PIL: 1 })]); await pack('C1'); await load([L('C1', { PIL: 2 })]); r = await see(); expect([r.list, r.n.chg]).toEqual([[], 1]); await send([ev('keep', 'C1')]); expect(rows((await see()).list)).toEqual(['C1 PIL 1']); await make();
  });
  it('แพ็กล่วงหน้ารอวันส่ง · ของวันก่อนที่ยังไม่เคยส่งรวมให้ และหัวหน้ากะบอกได้ว่าแจ้งทางอื่นแล้ว', async () => {
    await load([L('D1', { PIL: 1 }, { day: plus(2) }), L('D2', { PIL: 1 }), L('D3', { PIL: 1 })]); await pack('D1', 'D2'); let r = await see(); expect([rows(r.list), r.n.next]).toEqual([['D2 PIL 1'], 1]);
    await age(2); await pack('D3'); r = await see(); expect(r.list.map((x) => [x.o, x.d])).toEqual([['D2', plus(-2)], ['D1', work], ['D3', work]]); expect(r.no).toBe(1);
    r = await as(LEAD, () => inv({ op: 'skip' })); expect(rows(r.list)).toEqual(['D1 PIL 1', 'D3 PIL 1']); expect(await make()).toMatchObject({ no: 1, n: 2 }); expect(await see()).toMatchObject({ list: [], fix: [] });
  });
  it('เลขเดิมส่งอีกรอบวันหลัง = ของชุดใหม่ · ตรวจซ้ำวันหลังโดยวันส่งไม่เปลี่ยน / เลื่อนไปแล้วค่อยแพ็ก = ตัดครั้งเดียว', async () => {
    await age(3); const Z = (i) => L(i, { PIL: 1 }); await load([Z('D3')]); expect((await see()).list).toEqual([]); await send([ev('reset', 'D3'), ev('reset', 'D1')]); expect((await see()).fix).toEqual([]); await pack('D3', 'D1');
    let r = await see(); expect(r.fix).toEqual([]); expect(r.list.map((x) => [x.o, x.d])).toEqual([['D3', work]]); await make(); expect((await see()).list).toEqual([]);
    await load([Z('E1')]); await pack('E1'); await make(); await age(1); await send([ev('set-post', 'E1', { x: { to: plus(1) } }), ev('pulled', 'E1'), ev('restore', 'E1')]); await load([Z('E1')]); await pack('E1'); r = await see(); expect([r.list, r.fix]).toEqual([[], []]);
  });
  it('ของที่เบิกจาก QA / Return แยกแถวจากของใหม่รหัสเดียวกัน บอกช่องเบิกจาก · เปลี่ยนที่เบิกหลังแจ้ง = แถวแก้สองแถว', async () => {
    await wipe(); await load([L('Q1', { PIL: 1, 'PIL#QA': 2, 'PIL#RT': 1 })]); await pack('Q1'); const l = (await see()).list; expect(l.map((r) => [r.s, r.a || '', r.n, r.q])).toEqual([['PIL', '', NM.PIL, 1], ['PIL', 'QA', NM.PIL, 2], ['PIL', 'Return', NM.PIL, 1]]); await make();
    await load([L('Q1', { PIL: 3 })]); await send([ev('reset', 'Q1')]); await pack('Q1'); expect((await see()).fix.map((r) => [r.s, r.a || '', r.w, r.q])).toEqual([['PIL', '', 1, 3], ['PIL', 'QA', 2, 0], ['PIL', 'Return', 1, 0]]);
  });
  it('เริ่มใช้วันแรก: ของก่อนวันนั้นไม่ทะลักเข้าไฟล์แรก · ไฟล์เกิน 60 วันลบเอง', async () => {
    await wipe(); await load([L('F1', { PIL: 1 })]); await pack('F1'); await age(1); await load([L('F2', { PIL: 1 })]); await pack('F2'); expect(rows((await see()).list)).toEqual(['F2 PIL 1']); await make(); expect((await see()).list).toEqual([]);
    await age(61); await load([L('F3', { PIL: 1 })]); expect((await see()).files).toEqual([]); await pack('F3'); expect(rows((await see()).list)).toEqual(['F3 PIL 1']);
  });
  it('สุ่มเดินเรื่อง 60 รอบ: ฐานจริงเท่าโหมดซ้อม และยอดรวมทุกไฟล์ = ของที่แจ้งไว้จริงทีละออเดอร์', async () => {
    await wipe(); let s = 7; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), pick = (a) => a[R(a.length)], ids = ['R1', 'R2', 'R2#2', 'R3', 'R4', 'R5#T1', 'R5#T2', 'R5#TG'], sku = ['BED', 'PIL', 'PIL#QA', 'PIL#RT', 'DUV'], net = {}, nk = (r) => r.o + r.s + (r.a ? '#' + { QA: 'QA', Return: 'RT' }[r.a] : ''); let made = 0, fixed = 0;
    const file = () => ids.filter(() => R(4)).map((i) => L(i, { [pick(sku)]: 1 + R(2), [pick(sku)]: 1 + R(2) }, { car: i[1] === '5' ? 'รถบริษัท' : i[1] === '2' ? 'Best' : 'KEX', st: pick(['wait', 'wait', 'wait', 'wait', 'cancel', 'post']), to: pick(['', plus(2)]) })); await load(file());
    for (let i = 0; i < 60; i++) {
      if (!R(5)) await load(file()); const list = [];
      for (let j = 0; j < 7; j++) { const l = pick(ids), u = await lab(l), k = pick(['go', 'go', 'go', 'pass', 'set-cancel', 'set-post', 'pulled', 'pulled', 'restore', 'restore', 'reset', 'reset', 'keep']); if (!u) continue; if (k === 'go') list.push(ev('take', l), ev('redo', l), ...u.items.map((x) => ev('ok', l, { s: x.s, n: x.q })), ev('done', l)); else list.push(ev(k, l, k === 'pass' ? { x: { why: pick(C.PASS) } } : k === 'set-post' ? { x: { to: plus(1) } } : {})); } await send(list);
      await see(); if (R(3)) continue; const f = await make(); if (f.err) continue; made++; fixed += f.fix.length; f.list.forEach((r) => { net[nk(r)] = (net[nk(r)] || 0) + r.q; }); f.fix.forEach((r) => { net[nk(r)] = (net[nk(r)] || 0) + r.q - r.w; }); expect(await see()).toMatchObject({ list: [], fix: [] });
      await pg.as('owner'); const was = await pg.q("select coalesce(nullif(l.so, ''), l.code) || (i ->> 's') k, sum((i ->> 'q')::int)::int q from public.scan_inv_label t join public.scan_label l on l.id = t.label cross join lateral jsonb_array_elements(t.items) i group by 1"); expect(Object.fromEntries(Object.entries(net).filter((x) => x[1]).sort()), 'รอบ ' + i).toEqual(Object.fromEntries(was.map((x) => [x.k, x.q]).sort()));
    }
    expect(made).toBeGreaterThan(8); expect(fixed).toBeGreaterThan(5);
  }, 60000);
});

describe('หน้าตาไฟล์ Excel', () => {
  const r = (o, s, q, x) => ({ d: '2026-12-28', c: 'KEX', o, s, n: NM[s] || '', q, ...x }), f = { day: '2026-12-28', no: 1, list: [r('00012', 'PIL', 2), r('B-1', 'BED', 1, { c: 'รถบริษัท' }), r('A-1', 'NOSKU-1', 1, { c: 'Best' })], fix: [] };
  it('6 ช่องตามที่ขอ + เบิกจาก เรียงตามขนส่ง · วันที่เป็นวันที่จริง เลขออเดอร์กับ SKU เป็นข้อความ · ของไม่มีรหัส ช่อง SKU ว่าง · ชีตแก้มีเมื่อมีของเปลี่ยน', () => {
    const s = V.sheets(f); expect(s.map((x) => x.name)).toEqual(['ตัดสต๊อก']); expect(s[0].rows[0]).toEqual(['วันที่', 'ขนส่ง', 'ออเดอร์', 'SKU', 'ชื่อสินค้า', 'จำนวน', 'เบิกจาก']); expect(s[0].rows.slice(1).map((x) => x.map((c) => (c && c.t ? c.v : c)))).toEqual([[46384, 'KEX', '00012', 'PIL', NM.PIL, 2, ''], [46384, 'Best', 'A-1', '', NM['NOSKU-1'], 1, ''], [46384, 'รถบริษัท', 'B-1', 'BED', NM.BED, 1, '']]);
    expect(s[0].rows[1][0]).toEqual({ t: 'n', v: 46384, z: 'dd/mm/yyyy' }); expect(s[0].rows[1][2].t).toBe('s'); const z = V.sheets({ ...f, list: [], fix: [r('A', 'PIL', 0, { w: 2 })] }); expect(z).toHaveLength(1); expect([z[0].name, z[0].rows[0].slice(5), z[0].rows[1].slice(5).map((c) => (c && c.t ? c.v : c))]).toEqual(['แก้ไฟล์ก่อนหน้า', ['เคยแจ้ง', 'ที่ถูก', 'ต่าง', 'เบิกจาก'], [2, 0, -2, '']]);
    expect([V.name(f), V.name({ ...f, no: 2 })]).toEqual(['Outbound ตัดสต๊อก 2026-12-28.xlsx', 'Outbound ตัดสต๊อก 2026-12-28 ครั้งที่ 2.xlsx']); expect(V.sum(f.list)).toMatchObject({ n: 3, q: 4, bare: 1, cars: [{ c: 'KEX', n: 1, q: 2 }, { c: 'Best', n: 1, q: 1 }, { c: 'รถบริษัท', n: 1, q: 1 }] });
  });
});
