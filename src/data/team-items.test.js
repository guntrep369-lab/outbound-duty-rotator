/**
 * หน้าสินค้า + กันรหัสนอกรายการ: อ่านไฟล์ ERP · ด่านรหัสตอนอ่านไฟล์งาน · กดเพิ่มแล้วออเดอร์ที่รอเริ่มงานได้ · ยังไม่เปิดกัน = เหมือนเดิมทุกอย่าง
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8'); globalThis.window = globalThis;
['../wms-phone.js', '../wms-truck.js', '../wms-pick.js', 'scan/scan-core.js', 'scan/scan-read.js', 'scan/scan-file.js', 'scan/scan-db.js', 'scan/scan-pick.js', 'logis/bi-read.js', 'truck/truck-read.js', 'orders/ord-core.js', 'orders/ord-edit.js', 'files/ord-read.js', 'items/item-read.js', 'items/item-demo.js', 'orders/ord-item.js'].forEach((f) => (0, eval)(read(f)));
const G = globalThis, C = G.ScanCore, R = G.ScanRead, I = G.ItemRead, T = '2026-12-27';
const OI = G.OrdItem, kindOf = G.ScanPick.kindOf, one = (mx) => { const o = I.open([mx]); return { o, s: o.sheets[0], r: o.sheets[0] ? I.rows(o.sheets[0].mx, o.sheets[0].at, o.sheets[0].col) : null }; };
const H = ['วันที่ส่ง', 'ขนส่ง', 'เลขออเดอร์', 'Tracking', 'รหัสสินค้า', 'จำนวน', 'ชื่อสินค้า', 'สถานะ', 'หมายเหตุ'], row = (so, s, q, n, x) => [T, 'KEX', so, 'KEXT' + so, s, q, n, (x || {}).st || '', (x || {}).note || ''];
const LIST = { BED0001: 'ที่นอน A 6 ฟุต', BED0002: 'ที่นอน A 5 ฟุต', PIL0001: 'หมอน B' }, ok = (l) => Object.fromEntries(Object.keys(l).map((s) => [s, 1]));

describe('อ่านไฟล์รายชื่อสินค้าจาก ERP', () => {
  it('หัวตารางไทย อังกฤษ จีน หรือไม่มีหัว · มีบรรทัดชื่อรายงานอยู่บนหัว · คอลัมน์ราคา สต๊อก ไม่ถูกหยิบมาเป็นอะไร', () => {
    expect(one([['รายงาน'], ['ลำดับ', 'รหัสสินค้า', 'ชื่อสินค้า', 'ราคาขาย', 'บาร์โค้ด', 'กลุ่มสินค้า', 'คงเหลือ'], [1, 'bed0001', 'ที่นอน A', 990, 8850000000019, 'ที่นอน', 5]]).r.items).toEqual([{ s: 'BED0001', n: 'ที่นอน A', k: 'big', b: ['8850000000019'] }]);
    expect(one([['SKU', 'Product Name', 'Color & Spec', 'Price', 'Barcode'], ['A-001', 'Pillow', 'White', 10, '69001'], ['A-002', 'Pillow Blue', 'blue', 10, '']]).r.items.map((x) => x.n)).toEqual(['Pillow White', 'Pillow Blue']);
    expect(one([['商品编码', '商品名称', '颜色及规格', '国标码'], ['A-001', 'Pillow', 'White', '6900000000011']]).r.items[0]).toMatchObject({ s: 'A-001', n: 'Pillow White', b: ['6900000000011'] });
    const bare = one([['BED0001', 'ที่นอน A'], ['BED0002', 'ที่นอน B'], ['PIL0001', 'หมอน']]); expect([bare.s.at, bare.s.col.code, bare.s.col.name, bare.r.items.length]).toEqual([-1, 0, 1, 3]);
    expect(one([['ชื่อสินค้า', 'ราคา', 'รหัส'], ['หมอน', 5, 'PIL0001']]).r.items[0]).toMatchObject({ s: 'PIL0001', n: 'หมอน' });
  });
  it('แถวที่ใช้ไม่ได้ข้ามและบอกเหตุ · รหัสยาวที่ Excel ตัดเลขท้ายไม่เอา · รหัสซ้ำรวมเป็นตัวเดียว · บาร์โค้ดซ้ำสองสินค้าไม่เอา', () => {
    const { r } = one([['รหัสสินค้า', 'ชื่อสินค้า', 'บาร์โค้ด'], ['BED0001', 'ที่นอน A', '1111, 2222'], ['', 'ไม่มีรหัส', ''], ['รวม', '', 5], ['NOSKU-A', 'x', ''], [12345678901234567890, 'เลขยาว', ''], ['BED0001', 'ที่นอน A ใหม่', '3333'], ['PIL0001', 'หมอน', '2222'], ['PIL0002', 'หมอน 2', 'BED0001']]);
    expect(r.items).toEqual([{ s: 'BED0001', n: 'ที่นอน A ใหม่', k: '', b: ['1111', '3333'] }, { s: 'PIL0001', n: 'หมอน', k: '', b: [] }, { s: 'PIL0002', n: 'หมอน 2', k: '', b: [] }]); expect(r.twice).toEqual(['BED0001']); expect(r.clash).toContain('2222'); expect(r.skip.map((x) => x.line)).toEqual([3, 4, 5, 6]);
  });
  it('ไฟล์ออเดอร์ที่วางผิดหน้า รู้ว่าไม่ใช่รายชื่อสินค้า · หลายชีต เอาชีตที่สินค้าเยอะสุดขึ้นก่อน', () => {
    expect(I.open([[H, row('S1', 'BED0001', 1, 'x')]])).toEqual({ sheets: [], order: true }); expect(I.open([[['สวัสดี', 'โลก']]])).toEqual({ sheets: [], order: false });
    const a = [['SKU', 'Name'], ['A-001', 'x']], b = [['SKU', 'Name'], ['B-001', 'x'], ['B-002', 'y']]; expect(I.open([a, b]).sheets.map((s) => s.n)).toEqual([2, 1]);
  });
  it('ไฟล์จริงสามแบบ: ขนาดที่มีแค่ ใหญ่ / เล็ก = ชนิด ไม่ต่อท้ายชื่อ · รหัสสั้นกับรหัสเต็มอยู่ไฟล์เดียวกัน เอาแบบที่ระบบรู้จัก · รหัสชุดไม่เอา เว้นแต่ติ๊ก', () => {
    const a = one([['SKU', 'ชื่อ', 'ขนาด'], ['AAA0000000001', 'เตียง A 5FT', 'ใหญ่'], ['AAA0000000002', 'ผ้าหุ้มที่นอน A 5FT', 'เล็ก'], ['AAA0000000001', 'เตียง A 5FT', 'ใหญ่']]).r;
    expect(a.items).toEqual([{ s: 'AAA0000000001', n: 'เตียง A 5FT', k: 'big', b: [] }, { s: 'AAA0000000002', n: 'ผ้าหุ้มที่นอน A 5FT', k: 'small', b: [] }]); expect(I.diff(a.items, {}, () => '', kindOf).add).toEqual([{ s: 'AAA0000000001', n: 'เตียง A 5FT' }, { s: 'AAA0000000002', n: 'ผ้าหุ้มที่นอน A 5FT', k: 'small' }]);
    expect(one([['SKU', 'ชื่อ', 'ขนาด'], ['AAA0000000001', 'เสื้อ', 'XL'], ['AAA0000000002', 'เสื้อ', 'เล็ก']]).r.items.map((x) => x.n)).toEqual(['เสื้อ XL', 'เสื้อ เล็ก']);
    const two = [['SKU', 'Product ID', 'Product name', 'กลุ่มสินค้า'], ['AAA001', 'AAA0000000001', 'ผ้าหุ้มที่นอน', 'Mattress cover'], ['AAA002', 'AAA0000000002', 'ที่นอน', 'Mattress']], pick = (mx, P) => { const s = I.open([mx], P).sheets[0]; return I.rows(s.mx, s.at, s.col).items.map((x) => x.s + ' ' + x.k); };
    expect(pick(two)).toEqual(['AAA0000000001 small', 'AAA0000000002 big']); expect(pick(two, { AAA001: { n: 'x' } })[0]).toBe('AAA001 small');
    expect(pick([['Product ID', 'SKU', 'ชื่อสินค้า'], ['22345678901234', 'BED-01', 'x'], ['22345678901235', 'BED-02', 'y']])).toEqual(['BED-01 ', 'BED-02 ']);
    const mx = [['รหัสสินค้า', 'ชื่อสินค้า'], ['S1-001', 'Set - ที่นอน A x หมอน B'], ['S1-002', 'ที่นอน A-1ชิ้น / หมอน B-2ชิ้น'], ['S1-003', 'หมอน B - 2 ใบ'], ['S1-004', 'ที่นอน A x เตียง C'], ['P1-001', 'โต๊ะ 120 x 60 CM'], ['P1-002', 'ชุดเครื่องนอน 5FT (5 pcs)'], ['P1-003', 'หมอน B 2 ใบ']], s = I.open([mx]).sheets[0];
    const r = I.rows(s.mx, s.at, s.col); expect([r.items.map((x) => x.s), r.sets.map((x) => x.s)]).toEqual([['P1-001', 'P1-002', 'P1-003'], ['S1-001', 'S1-002', 'S1-003', 'S1-004']]); const w = I.rows(s.mx, s.at, s.col, true); expect([w.items.length, w.sets.length]).toEqual([7, 4]);
  });
  it('เทียบกับของเดิม: ใหม่ ชื่อเปลี่ยน ไม่ทับชื่อที่แก้เอง เหมือนเดิม เคยเอาออก ไม่มีในไฟล์ · ส่งขึ้นเฉพาะที่เปลี่ยน', () => {
    const P = { BED0001: { n: 'ที่นอน A', t: 'ok' }, BED0002: { n: 'ชื่อแก้เอง', t: 'ok', h: true }, BED0003: { n: 'เหมือนเดิม', t: 'ok' }, BED0004: { n: 'เคยเอาออก', t: 'off' }, BED0005: { n: 'หายจากไฟล์', t: 'ok' }, NEW0001: { n: 'จากไฟล์งาน' }, 'NOSKU-A': { n: 'พิเศษ' } };
    const items = [['BED0001', 'ที่นอน A 6 ฟุต'], ['BED0002', 'ชื่อ ERP'], ['BED0003', 'เหมือนเดิม'], ['BED0004', 'x'], ['NEW0001', ''], ['NEW0002', 'ใหม่จริง']].map(([s, n]) => ({ s, n, k: '', b: s === 'BED0003' ? ['7777'] : [] }));
    const d = I.diff(items, P, (c) => (c === '7777' ? 'BED0003' : ''), kindOf); expect([d.add, d.chg.map((x) => x.s), d.hand.map((x) => x.s), d.bars, d.same, d.off, d.gone]).toEqual([[{ s: 'NEW0001', n: 'จากไฟล์งาน' }, { s: 'NEW0002', n: 'ใหม่จริง' }], ['BED0001'], ['BED0002'], [], 1, ['BED0004'], ['BED0005']]);
    expect(I.pack(d).map((x) => x.s)).toEqual(['NEW0001', 'NEW0002', 'BED0001']); expect(I.pack(d, true).find((x) => x.s === 'BED0002')).toEqual({ s: 'BED0002', n: 'ชื่อ ERP' });
    expect(I.diff([{ s: 'A-1', n: 'กล่องปริศนา', k: 'small', b: [] }, { s: 'A-2', n: 'ที่นอน X', k: 'big', b: [] }], {}, () => '', kindOf).add).toEqual([{ s: 'A-1', n: 'กล่องปริศนา', k: 'small' }, { s: 'A-2', n: 'ที่นอน X' }]);
  });
  it('ไฟล์ตัวอย่างของโหมดซ้อมอ่านได้ และขาดหนึ่งรหัสไว้ลอง · ไฟล์ที่ดาวน์โหลดจากหน้านี้วางกลับได้เหมือนเดิม', () => {
    const db = C.create(); C.addProduct(db, 'BED9990000008', { n: 'ที่นอน ตัวอย่าง A 3.5 ฟุต' }); C.addProduct(db, G.ItemDemo.MISS, { n: 'ผ้านวม' }); const { s, r } = one(G.ItemDemo.sheet(db)); expect(s.at).toBe(1); expect(r.items.length).toBe(16); expect(r.items.some((x) => x.s === G.ItemDemo.MISS)).toBe(false);
    expect(one([['รหัสสินค้า', 'ชื่อสินค้า', 'ประเภท', 'บาร์โค้ด'], ['BED0001', 'ที่นอน A', 'ที่นอน', '1111, 2222'], ['PIL0001', 'หมอน', 'ของชิ้นเล็ก', '']]).r.items).toEqual([{ s: 'BED0001', n: 'ที่นอน A', k: 'big', b: ['1111', '2222'] }, { s: 'PIL0001', n: 'หมอน', k: 'small', b: [] }]);
  });
});

const world = (P, conf) => { const db = C.create(), ords = new Map(), calls = []; let rev = 1; Object.keys(P).forEach((s) => C.addProduct(db, s, Object.assign({ k: '', t: 'ok' }, typeof P[s] === 'string' ? { n: P[s] } : P[s])));
  const A = { db, ords, own: true, lead: true, conf: () => conf, today: () => T, y: { st: () => ({ rev }) }, stale() {}, toast(t) { A.said = t; }, calls, run: async (f) => f({ item: async (p) => { calls.push(p); rev++; p.l.forEach((x) => C.addProduct(db, x.s, { n: x.n || x.s, t: 'ok', k: '' })); return { sum: {} }; }, oload: async (p) => { calls.push(p); rev++; p.labels.forEach((l) => { const o = ords.get(l.car + '|' + l.so); if (o) o.hold = null; }); return { sum: {} }; } }, 0) };
  return A; };
const take = (A, rows) => { const S = OI.reader(A); S.add('a.xlsx', [[H].concat(rows)]); return S; }, hold = (A, z) => z.ords.forEach((o) => { if (o.hold) A.ords.set(o.k || o.car + '|' + o.so, Object.assign({ k: o.car + '|' + o.so }, o)); });

describe('กันรหัสนอกรายการตอนวางไฟล์งาน', () => {
  it('ยังไม่เปิดกัน หรือรายการว่าง = เหมือนเดิม รหัสแปลกที่หน้าตาปกติเข้าได้', () => {
    for (const A of [world({}, { guard: true }), world(LIST, {}), world(LIST, { guard: false })]) { expect(OI.of(A).list).toBe(null); const z = take(A, [row('S1', 'BED0001', 1, 'ที่นอน A 6 ฟุต'), row('S2', 'ZZZ9999', 1, 'ของแปลก')]).out(); expect([z.n, z.wait, z.issues.length]).toEqual([2, 0, 0]); }
  });
  it('เปิดกันแล้ว: ออเดอร์ที่มีรหัสนอกรายการรอ ออเดอร์อื่นเข้าได้ · บอกรหัส · รหัสในรายการที่หน้าตาไม่เหมือนรหัสก็ผ่าน', () => {
    const A = world(Object.assign({ 'หมอน-1': 'หมอนพิเศษ', 77: 'เลขสั้น' }, LIST), { guard: true }), z = take(A, [row('S1', 'BED0001', 1, 'ที่นอน A 6 ฟุต'), row('S2', 'ZZZ9999', 1, 'ของแปลก'), row('S3', 'BED0002', 1, 'ที่นอน A 5 ฟุต'), row('S3', 'ZZZ9999', 2, 'ของแปลก'), row('S4', '77', 1, 'เลขสั้น')]).out();
    expect(z.labels.map((l) => l.so)).toEqual(['S1', 'S4']); expect([z.n, z.wait]).toEqual([2, 2]); expect(z.issues).toHaveLength(1); expect(z.issues[0]).toMatchObject({ nw: 'ZZZ9999', why: R.NOLIST, so: ['S2', 'S3'] }); expect(z.add).toEqual([]);
  });
  it('กดเพิ่มครั้งเดียวผ่านทุกออเดอร์ · กดออกได้ · ของที่ไม่ได้อยู่ในไฟล์แล้วไม่ส่งขึ้น', () => {
    const A = world(LIST, { guard: true }), S = take(A, [row('S2', 'ZZZ9999', 1, 'ของแปลก'), row('S3', 'ZZZ9999', 2, 'ของแปลก')]); S.item('zzz9999', true); let z = S.out(); expect([z.n, z.wait]).toEqual([2, 0]); expect(z.add).toEqual([{ s: 'ZZZ9999', n: 'ของแปลก' }]);
    S.item('ZZZ9999', false); z = S.out(); expect([z.n, z.wait, z.add]).toEqual([0, 2, []]); S.item('OTHER01', true); expect(S.out().add).toEqual([]);
  });
  it('พิมพ์รหัสที่ถูกแทนได้ ต้องอยู่ในรายการ · ของพิเศษไม่มีรหัสใช้ทางเดิม · รหัสมั่ว (ชื่อขนาด) ไม่มีปุ่มเพิ่ม', () => {
    const A = world(LIST, { guard: true }), S = take(A, [row('S2', 'ZZZ9999', 1, 'หมอน B')]); let i = S.out().issues[0]; expect(i.hints[0]).toMatchObject({ s: 'PIL0001', n: 'หมอน B' }); S.fix(i.ids, { s: 'QQQ1111' }); i = S.out().issues[0]; expect([i.ok, i.no, i.nw]).toEqual([false, R.NOLIST, 'QQQ1111']); S.fix(i.ids, { s: 'PIL0001' }); expect([S.out().n, S.out().wait]).toEqual([1, 0]);
    const B = take(A, [row('S5', 'ZZZ9999', 1, 'ถุงลมพิเศษ')]); B.fix(B.out().issues[0].ids, { sp: true, s: '' }); expect(B.out().labels[0].items[0].s).toMatch(/^NOSKU-/); expect(take(A, [row('S6', '6FT', 1, 'x')]).out().issues[0].nw).toBe('');
  });
  it('ชื่อในรายการชนะชื่อในไฟล์ · ออเดอร์ที่ยกเลิกไม่ต้องรอรหัส', () => {
    const A = world(LIST, { guard: true }), z = take(A, [row('S1', 'BED0001', 1, 'แถม - ที่นอนชื่อมั่ว'), row('S2', 'ZZZ9999', 1, 'x', { st: 'ยกเลิก' })]).out(); expect(z.names.BED0001).toBe('ที่นอน A 6 ฟุต'); expect(z.wait).toBe(0); expect(z.labels.find((l) => l.so === 'S2').st).toBe('cancel');
  });
  it('ไฟล์จากลิงก์ 3PL ที่อ่านผ่านมาแล้ว ก็ถูกกันเหมือนกัน และแก้ต่อได้ ใบออกมาเหมือนเดิม', () => {
    const src = OI.reader(world({}, {})); src.add('b', [[H, row('S1', 'BED0001', 1, 'ที่นอน A 6 ฟุต'), row('S2', 'BED0002', 1, 'ที่นอน A 5 ฟุต', { note: 'ระวังแตก' }), row('S2', 'ZZZ9999', 2, 'ของแปลก')]]); const was = src.out();
    const A = world(LIST, { guard: true }), S = OI.reader(A); S.box({ id: 'b1', name: 'b.xlsx', labels: was.labels, names: was.names }); let z = S.out(); expect([z.labels.map((l) => l.so), z.wait]).toEqual([['S1'], 1]); expect(z.issues[0]).toMatchObject({ nw: 'ZZZ9999', so: ['S2'] });
    S.item('ZZZ9999', true); z = S.out(); const pick = (l) => [l.id, l.so, l.car, l.day, l.items, l.note || '']; expect(z.labels.map(pick).sort()).toEqual(was.labels.map(pick).sort()); expect(z.wait).toBe(0);
  });
  it('รหัสที่รออยู่รวมเป็นรายการเดียว · เพิ่มแล้วออเดอร์ที่ครบเริ่มงานเอง ที่ยังขาดอย่างอื่นรอต่อ', async () => {
    const A = world(LIST, { guard: true }); hold(A, take(A, [row('S2', 'ZZZ9999', 1, 'ของแปลก'), row('S3', 'ZZZ9999', 2, 'ของแปลก'), row('S4', 'ZZZ9999', '', 'ของแปลก'), row('S5', 'YYY8888', 1, 'อีกตัว')]).out()); expect(A.ords.size).toBe(4);
    expect(OI.waits(A).map((w) => [w.s, w.n, w.so.length])).toEqual([['ZZZ9999', 'ของแปลก', 3], ['YYY8888', 'อีกตัว', 1]]); expect(await OI.settle(A)).toBe(0); expect(A.calls).toEqual([]);
    expect(await OI.add(A, [{ s: 'ZZZ9999', n: 'ของแปลก' }])).toEqual({ n: 2 }); expect(A.calls[1]).toMatchObject({ edit: true }); expect(A.calls[1].labels.map((l) => l.so)).toEqual(['S2', 'S3']); expect(A.said).toContain('เริ่มงานได้ 2 ออเดอร์'); expect(OI.waits(A).map((w) => w.s)).toEqual(['YYY8888']);
  });
  it('หน้าออเดอร์: ติดแค่รหัส = คลังกดเพิ่มได้ในแถว · ขาดจำนวนด้วย = ยังต้องเปิดใส่ · รหัสครบแล้ว = กดเริ่มงาน', () => {
    const A = world(LIST, { guard: true }), see = () => { const v = G.OrdCore.build({ db: A.db, ords: A.ords, prints: new Map(), pdfs: [], notes: [], today: T, own: true, cust: true, list: OI.of(A).list }); return Object.fromEntries(v.list.map((o) => [o.so, o.need.find((n) => n.k === 'data')])); };
    hold(A, take(A, [row('S2', 'ZZZ9999', 1, 'ของแปลก'), row('S4', 'ZZZ9999', '', 'ของแปลก')]).out()); let n = see(); expect(n.S2).toMatchObject({ w: 'คลัง', nw: [{ s: 'ZZZ9999', n: 'ของแปลก' }] }); expect(n.S4.nw).toBe(undefined); expect(n.S4.w).toBe('โลจิส');
    A.items = null; C.addProduct(A.db, 'ZZZ9999', { n: 'ของแปลก', t: 'ok' }); n = see(); expect(n.S2).toMatchObject({ w: 'คลัง', full: true }); expect(n.S4.full).toBeFalsy();
  });
});

describe('หน้าสินค้า', () => {
  const html = read('items/index.html'), js = read('items/items-app.js'), all = js + read('items/item-read.js') + read('orders/ord-item.js');
  it('ไฟล์ที่โหลดมีจริง ผ่านประตูล็อกอินของหน้าตัวเอง · ปุ่มทุกปุ่มมีตัวรับ · id มีจริง', () => {
    const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); list.forEach((f) => expect(fs.existsSync(path.join(team, 'items', f)), f).toBe(true)); expect(new Set(list).size).toBe(list.length); expect(list[list.length - 1]).toBe('items-app.js'); expect(html).toContain('<script src="../team-gate.js" data-page="items"></script>');
    const acts = new Set([...(html + js).matchAll(/data-a="([a-z0-9]+)"|\bbtn\('([a-z0-9]+)'/g)].map((m) => m[1] || m[2])); expect(acts.size).toBeGreaterThan(18); expect([...acts].filter((a) => !new RegExp('\\b' + a + ': |[{,] ' + a + ',').test(js.slice(js.indexOf('const ACT'))))).toEqual([]);
    const ids = new Set([...(html + js).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]).concat([...js.matchAll(/field\('[^']+', '([\w-]+)'/g)].map((m) => m[1]))); expect([...js.matchAll(/\$\('([\w-]+)'\)|A\.put\('([\w-]+)'/g)].map((m) => m[1] || m[2]).filter((x) => !ids.has(x))).toEqual([]);
  });
  it('หัวหน้าและหัวหน้ากะเท่านั้น ทั้งหน้าและเมนู · โลจิสไม่มีเมนูนี้ · หน้าออเดอร์กับวางไฟล์ใช้กฎเดียวกัน', () => {
    expect(js).toContain("if (x.role !== 'head' && x.role !== 'lead')"); const shell = read('team-shell.js'); expect(shell).toMatch(/id: 'items'.*noStaff: true, noView: true/); expect(shell.match(/id: 'items'/g)).toHaveLength(1); expect(read('team-gate.js')).not.toMatch(/items: \[/);
    ['orders/ord-app.js', 'files/files-app.js'].forEach((f) => expect(read(f), f).toContain('G.OrdItem.reader(A')); ['orders', 'files', 'items'].forEach((p) => expect(read(p + '/index.html'), p).toContain('ord-item.js"></script>')); expect(read('files/files-app.js')).toContain('add: dry || !A.lead ? [] : z.add');
  });
  it('ไม่มีกล่องเด้งของเบราว์เซอร์ ไม่ใช้คำสั่งที่เครื่องเก่าไม่รู้จัก ไม่จดลงเครื่อง ไม่ส่งไปที่อื่น', () => { expect(all).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(all.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/); expect(all).not.toMatch(/localStorage|sessionStorage|fetch\(|XMLHttp|sendBeacon/); });
});
