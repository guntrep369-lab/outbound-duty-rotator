/**
 * แก้ออเดอร์ที่หน้าออเดอร์ (team_v37_order_edit): แตกใบใหม่ตามแบบของแต่ละขนส่ง · วางไฟล์เดิมซ้ำไม่ทับของที่แก้ ไฟล์ที่มีข้อมูลใหม่จริงชนะ · แก้ชนกันต้องรู้
 * ทุกเรื่องวิ่งบนฐานจริง (PGlite) กับโหมดซ้อมพร้อมกัน ผลต้องเหมือนกัน · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

globalThis.window = globalThis;
for (const f of ['wms-phone.js', 'wms-truck.js', 'team/scan/scan-core.js', 'team/scan/scan-read.js', 'team/scan/scan-file.js', 'team/scan/scan-view.js', 'team/scan/scan-db.js', 'team/logis/bi-read.js', 'team/logis/bi-demo.js', 'team/truck/truck-read.js', 'team/truck/truck-demo.js', 'team/orders/ord-core.js', 'team/orders/ord-edit.js', 'team/files/ord-read.js']) await import('../../public/' + f);
delete globalThis.window;                                                         // มี window แล้ว PGlite เข้าใจว่าอยู่ในเบราว์เซอร์
const G = globalThis, C = G.ScanCore, D = G.ScanDB, O = G.OrdCore, E = G.OrdEdit, R = G.ScanRead, day = C.dayOf(Date.now()), next = C.dayOf(Date.now() + 864e5);
const id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6), STAT = id(7);
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] }, LG = { [LOG]: { name: 'โลจิส นิด', menus: ['stat', 'send', 'tag', 'truck'], active: true, pw_temp: false }, [STAT]: { name: 'โลจิส ดู', menus: ['stat', 'tell'], active: true, pw_temp: false } };
let pg, real, demo, uid = HEAD;
beforeAll(async () => {
  pg = await teamPg([1, 3, 4, 5, 6, 7].map((n) => [id(n), n + '@x.co'])); await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  for (const [u, g] of Object.entries(LG)) await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [u, u.slice(-1) + '@x.co', g.name, g.menus]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { code: e.code }); }
  } });
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: LG[uid] || null }) }, null, {});
}, 60000);

const T = (k, x) => (['now', 'at', 'in_at', 'up_at', 'in'].includes(k) && typeof x === 'string' ? 'T' : x);
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v), clean = (v) => sorted(JSON.parse(JSON.stringify(v, (k, x) => T(k, x))));
async function both(f, note) {
  const run = async (api) => { try { return { ok: await f(api) }; } catch (e) { return { err: e.message, code: e.code }; } }, a = await run(real), b = await run(demo);
  expect(clean(b), note).toEqual(clean(a)); return a.err ? a : a.ok;
}
const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } };

/* ══ หน้าจอจำลอง: ของล่าสุดจากฐาน → ออเดอร์ ══ */
const S = { rev: 0, L: new Map(), O: new Map(), P: {} };
function take(r) { if (r.full) { S.L.clear(); S.O.clear(); } (r.items || []).forEach((i) => { S.P[i.s] = { n: i.n || i.s }; }); (r.labels || []).forEach((l) => S.L.set(l.id, l)); (r.ords || []).forEach((o) => S.O.set(o.k, o)); S.rev = r.rev; return r; }
const pull = async () => take(await both((api) => api.osync(0))), db = () => C.create({ products: S.P, labels: Array.from(S.L.values()) });
const view = (o) => O.build({ db: db(), ords: S.O, prints: new Map(), pdfs: [], notes: [], today: day, own: true, cust: true, list: null, ...o }), get = (so) => view().list.find((x) => x.so === so);
const H = { name: (s) => (S.P[s] || { n: s }).n, dOf: (o) => ({ p: [{ n: G.TruckRead.carsOf(o.truck), i: 0, s: { cust: '', addr: '', phones: [], times: [], pays: [], cards: [], notes: [] }, u: { so: o.so, sup: '', jst: false, plat: '', beds: [], gifts: [] } }] }) };
const oload = async (p, rev) => { const i = C.uid(), r = await both((api) => api.oload({ id: i, name: 'a.xlsx', labels: [], names: {}, ords: [], n: {}, ...p }, rev === undefined ? S.rev : rev)); if (!r.err) await pull(); return r; };
/** แก้ในหน้าออเดอร์: f(ช่อง) เปลี่ยนค่า แล้วบันทึก */
const plan = (so, f) => { const o = get(so), F = E.form(o, H); f(F, o); return E.plan(o, F, H); };
const save = async (so, f) => { const p = plan(so, f); expect(p.bad).toBe(''); expect(p.say.length).toBeGreaterThan(0); const r = await oload({ edit: true, labels: p.labels, ords: [p.ord] }); expect(r.err).toBeUndefined(); return p; };
/** วางไฟล์ */
const read = (...g) => { const s = G.OrdRead.create({ today: () => day, known: () => ({}), labels: () => db().L, ords: () => S.O, boss: true }); g.forEach((mx, i) => s.add('f' + i + '.xlsx', [mx])); return s.out(); };
const drop = async (...g) => { const z = read(...g), r = await oload({ labels: z.labels, names: z.names, ords: z.ords }); expect(r.err).toBeUndefined(); return { z, s: r.sum }; };

const BED = 'BED9990000022', PIL = 'FRE9990000039', DUV = 'FRE9990000046', N = { [BED]: 'ที่นอน ตัวอย่าง A 6 ฟุต', [PIL]: 'หมอน ตัวอย่าง B', [DUV]: 'ผ้านวม ตัวอย่าง C 6 ฟุต' }, HD = R.HEAD, tem = (...l) => [HD, ...l.map((o) => HD.map((h) => (o[h] === undefined ? '' : o[h])))];
const K = (so, s, q, o) => ({ วันที่ส่ง: day, ขนส่ง: 'KEX', เลขออเดอร์: so, Tracking: 'TRK' + so, รหัสสินค้า: s, ชื่อสินค้า: N[s], จำนวน: q, ...o });
const BH = G.BiDemo.sheet(day)[0], bi = (so, s, q, z, o) => { const v = { วันที่ส่ง: day, เลขออเดอร์: so, เลขงาน: 'BI HRZ 2712260099', ชื่อผู้รับ: 'ลูกค้าตัวอย่าง 1', เบอร์โทร: '0800000001', ที่อยู่: '88/1 ถ.สมมติ', รหัสสินค้า: s, ชื่อสินค้า: N[s], จำนวน: q, ขนาดกล่อง: z || '', ...o }; return BH.map((h) => (v[h] === undefined ? '' : v[h])); };
const VH = G.TruckDemo.HEAD, van = (so, car, bed, q, gift, gq, o) => { const v = { ชื่อรถ: car, Date: day, Sup: 'Lunio', เลขOrder: so, แบรนด์: bed ? N[bed] + ' (' + bed + ')' : '', ของแถม: gift ? 'แถม - ' + N[gift] + ' (' + gift + ')' : '', ชื่อลูกค้า: 'ลูกค้าตัวอย่าง 2', 'Phone 1': '0800000002', ที่อยู่: '99/2 ถ.สมมติ', เวลานัด: '11.00น', ...o }; let n = 0; return VH.map((h) => (h === 'จำนวน' ? (n++ ? gq || '' : q || '') : v[h] === undefined ? '' : v[h])); };
const its = (so) => get(so).items.map((x) => [x.s, x.q]).sort(), use = (so) => get(so).use.map((u) => [u.id, u.items.map((i) => i.s.slice(0, 3) + i.q).join('+'), C.wants(u), u.lab]), row = (F, s) => F.L.find((x) => x.s === s);
const emit = async (id1, k, o) => { const e = { id: C.uid(), l: id1, k, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o }; const r = await both((api) => api.osync(0, [e])); await pull(); return r; };
/** ยิงครบแล้วแพ็กทั้งใบ */
const pack = async (i) => { const u = S.L.get(i); await emit(i, 'open'); for (const x of u.items) await emit(i, 'ok', { s: x.s, n: x.q }); await emit(i, 'done'); expect(S.L.get(i).st, i).toBe('done'); };

describe('KEX: 1 ใบ แก้ของได้ ที่อยู่แก้ที่นี่ไม่ได้', () => {
  it('จำนวน เพิ่ม เอาออก · บอกก่อนบันทึก · วางไฟล์เดิมซ้ำคงที่แก้ · มีประวัติ', async () => {
    const F0 = tem(K('E1', BED, 1), K('E1', PIL, 2), K('E2', PIL, 1)); await drop(tem(K('E0', DUV, 1))); await drop(F0); expect(E.can(get('E1'))).toMatchObject({ items: true, who: false, truck: false }); expect(E.tagged(get('E1'))).toBe(false);
    const p = await save('E1', (F, o) => { row(F, PIL).q = 3; E.add(o, F, { s: DUV, n: N[DUV] }); row(F, BED).q = 0; });
    expect(p.say).toEqual(['เอา ' + N[BED] + ' ออก', N[PIL] + ' ×2 เป็น ×3', 'เพิ่ม ' + N[DUV] + ' ×1']); expect(p.labels.map((l) => l.id)).toEqual(['TRKE1']); expect(its('E1')).toEqual([[PIL, 3], [DUV, 1]].sort());
    const o = get('E1'); expect(o.mod).toBe(true); expect(E.tagged(o)).toBe(true); expect(o.ed.log).toMatchObject([{ by: 'หัวหน้า ก', own: true, t: p.say.join(' · ') }]);
    const { z, s } = await drop(F0); expect([z.kept, z.fresh]).toEqual([['E1'], []]); expect([s.chg, s.same]).toEqual([[], 2]); expect(its('E1')).toEqual([[PIL, 3], [DUV, 1]].sort()); expect(get('E1').ed.log).toHaveLength(1);
  });
  it('ไฟล์มีของใหม่จริง = ใช้ตามไฟล์ บอกในประวัติ · ไฟล์ตรงกับที่แก้แล้ว = จบ ไม่ต้องจำต่อ', async () => {
    let r = await drop(tem(K('E1', BED, 1), K('E1', PIL, 5))); expect([r.z.kept, r.z.fresh]).toEqual([[], ['E1']]); expect(its('E1')).toEqual([[BED, 1], [PIL, 5]]); let o = get('E1'); expect([o.mod, o.ed.x]).toEqual([false, []]); expect(o.ed.log[1].t).toBe('ไฟล์มีข้อมูลใหม่ ใช้ ของ ตามไฟล์');
    await save('E1', (F) => { row(F, PIL).q = 6; }); r = await drop(tem(K('E1', BED, 1), K('E1', PIL, 6))); expect([r.z.kept, r.z.fresh]).toEqual([[], []]); o = get('E1'); expect([o.mod, o.ed.log.length]).toEqual([false, 3]);
  });
  it('แก้กลับเป็นเหมือนไฟล์ = ไม่ต้องจำ · ไฟล์สั่งยกเลิก เลื่อน ยังมีผลกับออเดอร์ที่เคยแก้', async () => {
    await save('E2', (F) => { row(F, PIL).q = 4; }); await save('E2', (F) => { row(F, PIL).q = 1; }); expect([get('E2').mod, get('E2').ed.log.length]).toEqual([false, 2]);
    await save('E2', (F) => { row(F, PIL).q = 4; }); let r = await drop(tem(K('E2', PIL, 1, { สถานะ: 'เลื่อน', วันที่ส่ง: next }))); expect(get('E2').st).toBe('post'); expect(S.L.get('TRKE2').items).toEqual([{ s: PIL, q: 4 }]);
    r = await drop(tem(K('E2', PIL, 1))); expect([r.s.back, get('E2').st, its('E2')]).toEqual([['TRKE2'], 'wait', [[PIL, 4]]]); r = await drop(tem(K('E2', PIL, 1, { สถานะ: 'ยกเลิก' }))); expect([r.s.can, get('E2').st]).toEqual([['TRKE2'], 'cancel']); expect(E.can(get('E2'))).toMatchObject({ items: false, truck: false });
  });
  it('แพ็กแล้วแก้ของ = รอหัวหน้าเลือก · เริ่มยิงแล้วแก้ = ยิงใหม่ทั้งใบ · พักไว้เพราะของหมด แก้ของแล้วกลับมาแพ็กได้', async () => {
    await drop(tem(K('E3', PIL, 2), K('E4', PIL, 2), K('E5', PIL, 2))); await pack('TRKE3'); await save('E3', (F, o) => { E.add(o, F, { s: DUV, n: N[DUV] }); }); let o = get('E3'); expect(o.need.map((n) => n.k)).toEqual(['chg']); expect(o.need[0].d).toBe('แก้เป็น ' + N[PIL] + ' ×2 · ' + N[DUV] + ' ×1'); expect([o.st, its('E3')]).toEqual(['done', [[PIL, 2]]]);
    expect(E.form(o, H).L.map((x) => x.q)).toEqual([2, 1]);                               // เปิดแก้อีกรอบเห็นของใหม่ ไม่ใช่ของเก่าในกล่อง
    await emit('TRKE3', 'reset'); expect([get('E3').st, its('E3')]).toEqual(['wait', [[PIL, 2], [DUV, 1]].sort()]);
    { const f = tem(K('E3', PIL, 2)); await save('E3', (F) => { row(F, PIL).q = 7; }); await pack('TRKE3'); await save('E3', (F) => { row(F, PIL).q = 8; }); await emit('TRKE3', 'keep'); expect([get('E3').need, its('E3')]).toEqual([[], [[PIL, 7], [DUV, 1]].sort()]); const r = await drop(f); expect([r.z.kept, get('E3').need, S.L.get('TRKE3').st]).toEqual([['E3'], [], 'done']); }      // ใช้กล่องเดิม แล้ววางไฟล์เดิมซ้ำ = ไม่ถามอีก
    await emit('TRKE4', 'open'); await emit('TRKE4', 'ok', { s: PIL, n: 1 }); expect(C.have(S.L.get('TRKE4'))).toBe(1); await save('E4', (F) => { row(F, PIL).q = 3; }); expect(C.have(S.L.get('TRKE4'))).toBe(0);
    await emit('TRKE5', 'open'); await emit('TRKE5', 'hold', { x: { why: 'ของหมด' } }); expect(get('E5').st).toBe('hold'); await save('E5', (F, x) => { row(F, PIL).q = 0; E.add(x, F, { s: DUV, n: N[DUV] }); }); expect(get('E5').st).toBe('wait');
  });
  it('เอาออกหมด = ไม่ให้บันทึก · ไม่ได้แก้อะไร = ว่าง', () => { const p = plan('E4', (F) => { F.L.forEach((x) => { x.q = 0; }); }); expect(p.bad).toBe('ต้องเหลือของอย่างน้อย 1 อย่าง ถ้าไม่ส่งแล้วให้กด ยกเลิก ทั้งออเดอร์'); expect(plan('E4', () => {})).toMatchObject({ say: [], bad: '', labels: [], ord: null }); });
});

describe('Best: กล่องละใบ', () => {
  it('ย้ายของข้ามใบ · ใบที่ว่างถูกยกเลิก วางไฟล์เดิมซ้ำไม่กลับมา · เอากลับมาใช้ได้', async () => {
    const B = (s, q, t) => K('F1', s, q, { ขนส่ง: 'Best', Tracking: t }), F0 = tem(B(BED, 1, 'BT1'), B(PIL, 2, 'BT2')); await drop(F0); expect(use('F1')).toHaveLength(2);
    let p = await save('F1', (F) => { row(F, PIL).b = 1; }); expect(p.say).toEqual(['ย้ายของข้ามกล่อง']); expect(p.labels.map((l) => [l.id, l.st])).toEqual([['BT1', 'wait'], ['BT2', 'cancel']]); expect([use('F1').length, its('F1')]).toEqual([1, [[BED, 1], [PIL, 2]]]);
    const r = await drop(F0); expect(r.z.kept).toEqual(['F1']); expect([S.L.get('BT2').st, use('F1').length]).toEqual(['cancel', 1]); expect(E.slots(get('F1')).map((u) => u.id)).toEqual(['BT1', 'BT2']);
    p = await save('F1', (F) => { row(F, PIL).b = 2; }); expect(get('F1').mod).toBe(false); expect(use('F1').map((x) => x.slice(0, 2))).toEqual([['BT1', 'BED1'], ['BT2', 'FRE2']]);
  });
  it('แก้ของแล้วไฟล์มาเป็น Tracking ใหม่: ของตามที่แก้ และหยุดให้เลือกว่าใช้ใบไหน', async () => {
    const B = (t) => tem(K('F2', PIL, 2, { ขนส่ง: 'Best', Tracking: t })); await drop(B('BT3')); await save('F2', (F) => { row(F, PIL).q = 3; }); const r = await drop(B('BT4')); expect(r.s.re).toEqual(['BT4']); expect(S.L.get('BT4').items).toEqual([{ s: PIL, q: 3 }]); const o = get('F2'); expect(o.need.map((n) => n.k)).toEqual(['two']); expect(o.need[0].d).toContain('ของเหมือนกัน');
  });
});

describe('Business Idea: เพิ่มกล่อง เลือกขนาด แก้ผู้รับ', () => {
  const F0 = [BH, bi('G1', BED, 1), bi('G1', PIL, 2, 'M')];
  it('เพิ่มของ แยกกล่อง เลือกขนาด · เลขกล่องเดิมคงเดิม ใบบอก 1/3 ครบ', async () => {
    await drop(F0); expect(use('G1')).toEqual([['G1', 'BED1', '', 'กล่อง 1/2'], ['G1#2', 'FRE2', 'M', 'กล่อง 2/2']]);
    const p = await save('G1', (F, o) => { const y = E.add(o, F, { s: DUV, n: N[DUV] }); expect(y.b).toBe(2); y.b = 3; F.z[2] = 'L'; }); expect(p.say).toEqual(['เพิ่ม ' + N[DUV] + ' ×1', 'กล่อง 3 ใช้กล่อง L']); expect(use('G1')).toEqual([['G1', 'BED1', '', 'กล่อง 1/3'], ['G1#2', 'FRE2', 'M', 'กล่อง 2/3'], ['G1#3', 'FRE1', 'L', 'กล่อง 3/3']]);
    const r = await drop(F0); expect(r.z.kept).toEqual(['G1']); expect(use('G1')).toHaveLength(3); expect(r.z.issues).toEqual([]);
    await drop([BH, bi('G4', PIL, 2, 'M')]); await save('G4', (F) => { F.L[0].q = 1; F.L.push({ ...F.L[0], b: 2 }); F.z[1] = 'S'; }); expect([use('G4').length, E.tagged(get('G4')), get('G4').ed.f.i.length < 41]).toEqual([2, true, true]);      // แยกกล่องอย่างเดียวก็นับว่าแก้
  });
  it('เอากล่องกลางออก: กล่องที่เหลือไม่เปลี่ยนเลข (ใบที่แพ็กแล้วใช้ต่อได้) ของที่เพิ่มหลังแพ็กขึ้นกล่องใหม่', async () => {
    await pack('G1#3'); const p = await save('G1', (F) => { row(F, PIL).q = 0; }); expect(p.labels.map((l) => [l.id, l.st])).toEqual([['G1', 'wait'], ['G1#3', 'wait'], ['G1#2', 'cancel']]); expect(use('G1')).toEqual([['G1', 'BED1', '', 'กล่อง 1/2'], ['G1#3', 'FRE1', 'L', 'กล่อง 2/2']]); expect(S.L.get('G1#3').st).toBe('done');
    const F = E.form(get('G1'), H); expect(E.add(get('G1'), F, { s: PIL, n: N[PIL] }).b).toBe(3); const r = await drop(F0); expect(r.z.kept).toEqual(['G1']); expect(use('G1').map((x) => x[0])).toEqual(['G1', 'G1#3']); expect(S.L.get('G1#3').st).toBe('done');
  });
  it('เลือกขนาดกล่องที่ไฟล์ไม่บอก: วางไฟล์เดิมซ้ำไม่ถามอีก ขนาดไม่หาย · แค่เติมที่ขาด ไม่ติดป้าย แก้แล้ว', async () => {
    const f = [BH, bi('G2', PIL, 2)]; await drop(f); expect(get('G2').need.map((n) => n.k)).toEqual(['size']); const p = await save('G2', (F) => { F.z[0] = 'S'; }); expect(p.say).toEqual(['ใช้กล่อง S']); expect([get('G2').need, E.tagged(get('G2'))]).toEqual([[], false]);
    const r = await drop(f); expect([r.z.issues, use('G2')[0][2]]).toEqual([[], 'S']);
  });
  it('ผู้รับ: แก้ทีละช่อง ไฟล์เดิมไม่ทับ · ไฟล์แก้ช่องอื่นมา ช่องนั้นตามไฟล์ ช่องที่เราแก้คงไว้ · ประวัติไม่มีข้อมูลลูกค้า', async () => {
    const f = (o) => [BH, bi('G3', PIL, 1, 'M', o)]; await drop(f()); const p = await save('G3', (F) => { F.S[0].addr = '1/1 ถ.ใหม่สมมติ'; F.S[0].cod = '1,500'; }); expect([p.say, p.labels]).toEqual([['แก้ที่อยู่', 'แก้ยอดเก็บเงิน'], []]); expect(JSON.stringify(get('G3').ed)).not.toMatch(/สมมติ|ลูกค้า|1500/); expect(get('G3').d).toMatchObject({ addr: '1/1 ถ.ใหม่สมมติ', cod: 1500, cust: 'ลูกค้าตัวอย่าง 1' });
    let r = await drop(f({ เบอร์โทร: '0800000077' })); expect([r.z.kept, r.z.fresh]).toEqual([['G3'], []]); expect(get('G3').d).toMatchObject({ addr: '1/1 ถ.ใหม่สมมติ', cod: 1500, phones: ['080-0000077'] });
    r = await drop(f({ ที่อยู่: '7/7 ถ.ล่าสุดสมมติ' })); expect([r.z.kept, r.z.fresh]).toEqual([['G3'], ['G3']]); expect(get('G3').d).toMatchObject({ addr: '7/7 ถ.ล่าสุดสมมติ', cod: 1500 }); expect(get('G3').ed.log[1].t).toBe('ไฟล์มีข้อมูลใหม่ ใช้ ที่อยู่ ตามไฟล์');
    expect(plan('G3', (F) => { F.S[0].addr = ' '; F.S[0].cust = 'ก'; })).toMatchObject({ bad: 'ใส่ที่อยู่ก่อน', at: 'addr' });
  });
});

describe('รถบริษัท: ที่นอนใบละชิ้น ของแถมใบเดียว ย้ายรถได้', () => {
  const F0 = [VH, van('V1', 'คัน5 .สมชาย', BED, 2, PIL, 2), van('V2', 'คัน5 .สมชาย', BED, 1), van('V3', 'คัน24 .ก-ข', BED, 1), van('J1', 'คัน5 .สมชาย', BED, 1, '', '', { Sup: 'JST' })];
  it('เพิ่มที่นอน = ใบใหม่เลขต่อ · ลด = เอาใบที่ยังไม่แพ็กออก · เปลี่ยนรุ่น = ใบเดิม', async () => {
    await drop(F0); expect(use('V1').map((x) => x.slice(0, 2))).toEqual([['V1#T1', 'BED1'], ['V1#T2', 'BED1'], ['V1#TG', 'FRE2']]);
    let p = await save('V1', (F, o) => { E.add(o, F, { s: BED, n: N[BED] }); E.add(o, F, { s: DUV, n: N[DUV] }); }); expect(use('V1').map((x) => x.slice(0, 2))).toEqual([['V1#T1', 'BED1'], ['V1#T2', 'BED1'], ['V1#T3', 'BED1'], ['V1#TG', 'FRE2+FRE1']]); expect(S.L.get('V1#T3')).toMatchObject({ lab: 'ที่นอน', truck: 'คัน5 .สมชาย' });
    await pack('V1#T2'); p = await save('V1', (F) => { row(F, BED).q = 1; row(F, PIL).q = 0; row(F, DUV).q = 0; }); expect(use('V1').map((x) => x[0])).toEqual(['V1#T2']); expect(p.labels.map((l) => [l.id, l.st])).toEqual([['V1#T2', 'wait'], ['V1#T1', 'cancel'], ['V1#T3', 'cancel'], ['V1#TG', 'cancel']]); expect(S.L.get('V1#T2').st).toBe('done');
    const r = await drop(F0); expect(r.z.kept).toEqual(['V1']); expect(use('V1').map((x) => x[0])).toEqual(['V1#T2']);
    await save('V1', (F, o) => { E.add(o, F, { s: PIL, n: N[PIL] }); }); expect(use('V1').map((x) => x[0])).toEqual(['V1#T2', 'V1#TG']);      // ของแถมใบเดิมกลับมาใช้ได้
  });
  it('ย้ายรถ: ทั้งใบที่ยิงและใบงานคนรถเปลี่ยนตาม รวม JST · วางไฟล์เดิมไม่ย้ายกลับ · ไฟล์ย้ายคันใหม่ ตามไฟล์', async () => {
    const all = E.cars(view().list, day); expect(all.map((c) => [c.say, c.who, c.n])).toEqual([['คัน 5', 'สมชาย', 3], ['คัน 24', 'ก-ข', 1]]); expect(E.typed('24', all)[0].key).toBe(all[1].key); expect(E.typed(' 7 นายใหม่', all)[0]).toMatchObject({ no: 7, who: 'นายใหม่' });
    const L = ['V1', 'V2', 'J1'].map((so) => E.move(get(so), E.aim(get(so), E.typed('24', all)), H)); expect(L[1].say).toEqual(['รถ คัน 5 สมชาย เป็น คัน 24 ก-ข']); expect(L[2].labels).toEqual([]);
    const r0 = await oload({ edit: true, labels: L.reduce((a, x) => a.concat(x.labels), []), ords: L.map((x) => x.ord) }); expect(r0.err).toBeUndefined(); expect(E.cars(view().list, day).map((c) => [c.say, c.n])).toEqual([['คัน 24', 4]]); expect([S.L.get('V2#T1').truck, S.L.get('V1#T2').st, get('J1').truck]).toEqual(['คัน24 .ก-ข', 'done', 'คัน 24 ก-ข']); expect(E.move(get('V2'), E.aim(get('V2'), E.typed('24', all)), H)).toBe(null);
    let r = await drop(F0); expect(r.z.kept.sort()).toEqual(['J1', 'V1', 'V2']); expect(O.vans(view().list.filter((o) => o.car === O.VAN)).map((g) => [g.say, g.list.length])).toEqual([['คัน 24 ก-ข', 4]]); expect(S.L.get('V2#T1').truck).toBe('คัน24 .ก-ข');
    r = await drop([VH, van('V2', 'คัน9 .นายเก้า', BED, 1)]); expect(r.z.fresh).toEqual(['V2']); expect([get('V2').d.p[0].n[0].say, S.L.get('V2#T1').truck, get('V2').mod]).toEqual(['คัน 9', 'คัน9 .นายเก้า', false]);
  });
  it('รู้คันเดิม = เปลี่ยนเฉพาะจุดที่อยู่คันนั้น · หลายคันแต่ไม่รู้คันเดิม = ย้ายรวดเดียวไม่ได้', () => {
    const n = G.TruckRead.carsOf('คัน9 .ก'), o = { d: { p: [{ n: G.TruckRead.carsOf('คัน1 .ข/คัน2 .ค') }, { n: G.TruckRead.carsOf('คัน2 .ค') }] } }, k = o.d.p[1].n[0].key; expect(E.aim(o, n)).toBe(null); expect(E.aim(o, n, k).map(E.show)).toEqual(['คัน 1 ข / คัน 9 ก', 'คัน 9 ก']);
  });
  it('เวลานัด ที่อยู่ ชื่อ ของ JST แก้ได้ ของในออเดอร์แก้ที่ระบบบริษัท', async () => { expect(E.can(get('J1'))).toMatchObject({ items: false, who: true, truck: true, why: 'ของในออเดอร์ JST แก้ที่ระบบบริษัท' }); const p = await save('J1', (F) => { F.S[0].times = '15.00'; }); expect([p.say, p.labels]).toEqual([['แก้เวลานัด'], []]); await drop(F0); expect(get('J1').appt).toBe('15.00'); });
});

describe('ข้อมูลที่ขาด เติมที่หน้าออเดอร์แล้ว', () => {
  it('วางไฟล์เดิมซ้ำ ไม่กลับไปรอข้อมูลอีก · ไฟล์ที่ครบแล้วมาแทน ใช้ตามไฟล์', async () => {
    const f = tem(K('M1', '', 2, { ชื่อสินค้า: 'หมอน ตัวอย่าง B' })); await drop(f); let o = get('M1'); expect([o.st, !!o.hold]).toEqual(['data', true]);
    const s = G.OrdRead.create({ today: () => day, known: () => ({}), labels: () => db().L, ords: () => S.O, boss: true }); s.hold(o.hold); s.fix(s.out().issues[0].ids, { s: PIL }); const z = s.out(); expect(z.labels).toHaveLength(1); const e = E.filled(o); await oload({ edit: true, labels: z.labels, names: z.names, ords: [{ car: o.car, so: o.so, day, ed: e }] });
    o = get('M1'); expect([o.st, o.hold, its('M1'), E.tagged(o)]).toEqual(['wait', null, [[PIL, 2]], false]); const r = await drop(f); expect([r.z.wait, r.z.issues.length, r.z.kept]).toEqual([0, 0, ['M1']]); expect([get('M1').st, get('M1').hold]).toEqual(['wait', null]);
    await drop(tem(K('M1', BED, 1))); expect([its('M1'), get('M1').mod]).toEqual([[[BED, 1]], false]);
  });
});

describe('แก้ชนกัน และใครแก้ได้', () => {
  it('ของในออเดอร์เปลี่ยนไปแล้วระหว่างเปิดแก้ = ฐานไม่รับ ไม่มีใครทับใครโดยไม่รู้ · คนละช่องรวมกันได้', async () => {
    await drop([BH, bi('N1', PIL, 2, 'M')]); const rev = S.rev, F0 = E.form(get('N1'), H), F = JSON.parse(JSON.stringify(F0)); F.L[0].q = 5; const p = E.plan(get('N1'), F, H); await save('N1', (x) => { x.S[0].cust = 'ลูกค้าตัวอย่าง 8'; });
    const r = await oload({ edit: true, labels: p.labels, ords: [p.ord] }, rev); expect(r.code).toBe('P0409'); expect(its('N1')).toEqual([[PIL, 2]]);
    const m = E.merge(F0, E.form(get('N1'), H), F); expect([m.hit, m.F.L[0].q, m.F.S[0].cust]).toEqual([true, 5, 'ลูกค้าตัวอย่าง 8']); expect(E.plan(get('N1'), m.F, H).say).toEqual([N[PIL] + ' ×2 เป็น ×5']);
    const z = read([BH, bi('N1', PIL, 9, 'M')]), old = S.rev; await save('N1', (x) => { x.L[0].q = 5; }); expect((await oload({ labels: z.labels, ords: z.ords }, old)).code).toBe('P0409'); expect(its('N1')).toEqual([[PIL, 5]]);
  });
  it('จำนวนกล่องเปลี่ยนไปแล้ว เลขกล่องที่เลือกไว้ใช้ไม่ได้ เริ่มจากของใหม่', () => { const a = { L: [{ s: PIL, n: 'x', q: 1, b: 1 }], z: ['M'], S: [], T: [] }, b = { L: [{ s: PIL, n: 'x', q: 1, b: 1 }, { s: DUV, n: 'y', q: 1, b: 2 }], z: ['M', 'L'], S: [], T: [] }, c = JSON.parse(JSON.stringify(a)); c.L[0].q = 4; expect(E.merge(a, b, c).F.L).toEqual(b.L); expect(E.merge(a, a, c)).toMatchObject({ hit: false }); });
  it('โลจิสที่มีเมนูวางไฟล์หรือพิมพ์แก้ได้ ดูอย่างเดียวแก้ไม่ได้ · ประวัติฝั่งโลจิสไม่เห็นชื่อคนในคลัง', async () => {
    const p = plan('N1', (F) => { F.L[0].q = 6; }), i = C.uid(), go = (api) => api.oload({ id: i, name: 'แก้', edit: true, labels: p.labels, names: {}, ords: [p.ord] }, S.rev);
    for (const u of [STAT, VIEW, OUT]) expect((await as(u, () => both(go))).err, u).toBeTruthy(); await pull(); expect(its('N1')).toEqual([[PIL, 5]]); expect((await as(LOG, () => both(go))).err).toBeUndefined(); await pull(); expect([its('N1'), get('N1').ed.log[2]]).toMatchObject([[[PIL, 6]], { by: 'โลจิส นิด', own: false }]);
    const r = await as(LOG, () => both((api) => api.osync(0))); expect(r.ords.find((x) => x.so === 'N1').ed.log.map((x) => x.by)).toEqual(['คลัง', 'คลัง', 'โลจิส นิด']); expect(JSON.stringify(r)).not.toContain('หัวหน้า ก');
  });
  it('ข้อมูลแก้มือผิดรูป ฐานไม่รับทั้งก้อน', async () => { for (const ed of [{ f: { bad: 'x' }, x: [] }, { f: { i: 'x'.repeat(41) }, x: [] }, { f: {}, x: [1] }, 'x', { f: [], x: [] }]) expect((await oload({ edit: true, ords: [{ car: 'KEX', so: 'E4', day, ed }] })).err, JSON.stringify(ed)).toBeTruthy(); });
});

describe('เบิกจาก QA / Return: เลือกที่หน้าออเดอร์ (โลจิสไม่ได้พิมพ์มาในไฟล์)', () => {
  const Q = '#QA', RT = '#RT', at = (F, s) => F.L.findIndex((x) => x.s === s), H2 = { ...H, name: (s) => H.name(C.plain(s)) + (C.src(s) ? ' (ของ ' + C.srcn(s) + ')' : '') };
  const tap = (s, one, k = 'QA') => (F) => { E.from(F, at(F, s), H2, C.src(s) === k ? '' : k); if (one) E.only(F, at(F, C.tag(s, k)), H2); };
  it('KEX: ทั้งแถวหรือแค่ 1 ชิ้น บอกก่อนบันทึก · วางไฟล์เดิมซ้ำคงที่กด · ไฟล์พิมพ์ QA มาเองตรงกัน = ไม่ต้องจำต่อ · กดเอาออกได้', async () => {
    const F0 = tem(K('Q1', BED, 1), K('Q1', PIL, 3)); await drop(F0); let p = await save('Q1', (F) => { tap(BED)(F); tap(PIL, true)(F); }); expect(p.say).toEqual([N[BED] + ' เบิกจาก QA', N[PIL] + ' เบิกจาก QA 1 ชิ้น']); expect(its('Q1')).toEqual([[BED + Q, 1], [PIL + Q, 1], [PIL, 2]]);
    expect(Object.keys(S.P).filter((k) => /#/.test(k))).toEqual([]); let r = await drop(F0); expect([r.z.kept, r.s.chg]).toEqual([['Q1'], []]); expect(its('Q1')).toEqual([[BED + Q, 1], [PIL + Q, 1], [PIL, 2]]);
    r = await drop(tem(K('Q1', BED, 1, { หมายเหตุ: 'เบิก QA' }), K('Q1', PIL, 2), K('Q1', PIL, 1, { หมายเหตุ: 'QA' }))); expect([r.z.kept, r.z.fresh, get('Q1').mod]).toEqual([[], [], false]); p = await save('Q1', tap(PIL + Q)); expect(p.say).toEqual([N[PIL] + ' ใช้ของใหม่ ไม่ต้องเบิกจาก QA']); expect(its('Q1')).toEqual([[BED + Q, 1], [PIL, 3]]);
  });
  it('Return ใช้ได้เหมือน QA · ย้ายจาก QA ไป Return · รหัสเดียวกันเบิกทั้งสองกอง · ไฟล์เดิมซ้ำคงที่เลือก', async () => {
    const F0 = tem(K('Q5', BED, 1, { หมายเหตุ: 'เบิก QA' }), K('Q5', PIL, 3)); await drop(F0); let p = await save('Q5', tap(BED + Q, false, 'RT')); expect(p.say).toEqual([N[BED] + ' เบิกจาก Return']); expect(its('Q5')).toEqual([[BED + RT, 1], [PIL, 3]]);
    p = await save('Q5', (F) => { tap(PIL, true)(F); tap(PIL, true, 'RT')(F); }); expect(p.say).toEqual([N[PIL] + ' เบิกจาก QA 1 ชิ้น และ Return 1 ชิ้น']); expect(its('Q5')).toEqual([[BED + RT, 1], [PIL + Q, 1], [PIL + RT, 1], [PIL, 1]]); expect((await drop(F0)).z.kept).toEqual(['Q5']); expect(its('Q5')).toHaveLength(4);
  });
  it('เปลี่ยนที่เบิกพร้อมแก้จำนวน = บอกเป็นเพิ่มกับลด · แพ็กแล้วกด = รอหัวหน้าเลือก', async () => {
    await drop(tem(K('Q2', PIL, 2))); expect(plan('Q2', (F) => { tap(PIL, true)(F); F.L[at(F, PIL)].q = 4; }).say).toEqual([N[PIL] + ' ×2 เป็น ×4', 'เพิ่ม ' + N[PIL] + ' (ของ QA) ×1']); await pack('TRKQ2'); await save('Q2', tap(PIL)); expect(get('Q2').need.map((n) => n.k)).toEqual(['chg']); expect(its('Q2')).toEqual([[PIL, 2]]);
  });
  it('Business Idea อยู่กล่องเดิม ขนาดกล่องเดิม · รถบริษัทเปลี่ยนเฉพาะใบของชิ้นนั้น · วางไฟล์เดิมซ้ำคงที่กด', async () => {
    const b = [BH, bi('Q3', BED, 1), bi('Q3', PIL, 2, 'M')]; await drop(b); await save('Q3', tap(PIL, true)); expect(use('Q3').map((x) => [x[0], S.L.get(x[0]).items.map((i) => i.s + i.q).join('+'), x[2]])).toEqual([['Q3', BED + '1', ''], ['Q3#2', PIL + '1+' + PIL + Q + '1', 'M']]); expect((await drop(b)).z.kept).toEqual(['Q3']); expect(S.L.get('Q3#2').items).toHaveLength(2);
    const v = [VH, van('Q4', 'คัน5 .สมชาย', BED, 2, PIL, 2)]; await drop(v); await save('Q4', tap(BED, true)); const w = () => use('Q4').map((x) => S.L.get(x[0]).items.map((i) => i.s + i.q).join('+')).sort(); expect(w()).toEqual([BED + Q + '1', BED + '1', PIL + '2']); expect((await drop(v)).z.kept).toEqual(['Q4']); expect(w()).toEqual([BED + Q + '1', BED + '1', PIL + '2']);
  });
});
