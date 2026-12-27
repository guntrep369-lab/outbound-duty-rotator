/** public/team/scan/scan-read.js — ไฟล์ออเดอร์ → ใบ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import '../../public/team/scan/scan-read.js';
import '../../public/team/scan/scan-file.js';

const R = globalThis.ScanRead, O = { today: '2026-12-25', cars: ['KEX'] };
const H = R.HEAD;
const row = (o) => H.map((h) => (o[h] === undefined ? '' : o[h]));
const K = (trk, sku, qty, o) => row({ วันที่ส่ง: 46381, ขนส่ง: 'KEX', เลขออเดอร์: 'SO-9001', Tracking: trk, รหัสสินค้า: sku, จำนวน: qty, ชื่อสินค้า: 'ของ ' + sku, ...o });
const read = (rows, o) => R.read([H, ...rows], { ...O, ...o });

describe('แบบฟอร์มของเรา', () => {
  it('ใบเดียวหลายแถว = รวมเป็นใบเดียว เรียงตามรหัส รวมรหัสซ้ำ', () => {
    const r = read([K('TEST0001', 'FRE2', 2), K('test0001 ', 'BED1', 1), K('TEST0001', 'FRE2', '1'), K('TEST0002', 'BED1', 1, { เลขออเดอร์: 'so-9002' })]);
    expect(r.labels).toEqual([{ id: 'TEST0001', code: 'TEST0001', so: 'SO-9001', car: 'KEX', lab: '', truck: '', day: '2026-12-25', items: [{ s: 'BED1', q: 1 }, { s: 'FRE2', q: 3 }], multi: true, st: 'wait', to: '', note: '', con: '' },
      expect.objectContaining({ id: 'TEST0002', so: 'SO-9002' })]);
    expect([r.rows, r.bad, r.days, r.names]).toEqual([4, [], { '2026-12-25': 2 }, { BED1: 'ของ BED1', FRE2: 'ของ FRE2' }]);
  });
  it('ยกเลิก / เลื่อน / วันที่หลายแบบ', () => {
    const r = read([K('T1', 'A111', 1, { สถานะ: 'ยกเลิก' }), K('T2', 'A111', 1, { สถานะ: 'เลื่อนส่ง', เลื่อนไปวันที่: 46383 }), K('T3', 'A111', 1, { สถานะ: 'เลื่อน', เลื่อนไปวันที่: '28/12/2569' }), K('T4', 'A111', 1, { วันที่ส่ง: '' })]);
    expect(r.labels.map((l) => [l.st, l.to, l.day])).toEqual([['cancel', '', '2026-12-25'], ['post', '2026-12-27', '2026-12-25'], ['post', '2026-12-28', '2026-12-25'], ['wait', '', '2026-12-25']]);
    expect(R.dayOf('27/12', '2026-12-25')).toBe('2026-12-27'); expect(R.dayOf('1/2/26', '2026-12-25')).toBe('2026-02-01'); expect(R.dayOf('31/2/2026', '2026-12-25')).toBe(''); expect(R.dayOf('2026-12-31 00:00', '')).toBe('2026-12-31');
  });
  it('แถวเสียแม้แถวเดียว ใบนั้นไม่เอาเข้าทั้งใบ — ไม่งั้นของขาดแล้วจอบอกว่าครบ', () => {
    const r = read([K('T1', 'A111', 1), K('T1', '', 1), K('T2', 'A111', 0), K('', 'A111', 1), K('T3', 'A111', 1), K('T4', 'A111', 1), K('T4', 'B111', 1, { เลขออเดอร์: 'SO-อื่น' })]);
    expect(r.labels.map((l) => l.id)).toEqual(['T3']); expect(r.bad).toEqual(['แถว 3 ขาดรหัสสินค้า ใบ T1', 'แถว 4 จำนวนไม่ถูกต้อง ใบ T2', 'แถว 5 ขาด Tracking ออเดอร์ SO-9001', 'แถว 8 Tracking ซ้ำกับออเดอร์ SO-9001 ใบ T4']);
  });
  it('Tracking ที่ Excel ตัดเลขท้าย จับได้', () => { expect(read([K(1234567890123456789, 'A111', 1), K('1.23457E+18', 'A111', 1)]).bad.every((b) => /เพี้ยน/.test(b))).toBe(true); expect(read([K(660012345678, 'A111', 1)]).labels[0].id).toBe('660012345678'); });
  it('บอกยกเลิกไม่ครบทุกแถว = ถือว่าทั้งใบ แต่เตือนให้เช็ก', () => { const r = read([K('T1', 'A111', 1, { สถานะ: 'ยกเลิก' }), K('T1', 'B111', 1)]); expect(r.labels[0].st).toBe('cancel'); expect(r.warn).toHaveLength(1); });
  it('ขนส่งอื่นยังไม่เปิดใช้ นับให้ดู ไม่เก็บ', () => { const r = read([K('T1', 'A111', 1), K('T2', 'A111', 1, { ขนส่ง: 'Best' }), K('T3', 'A111', 1, { ขนส่ง: 'รถ 6 ล้อ' }), K('T4', 'A111', 1, { ขนส่ง: 'Kerry Express' })]); expect(r.other).toEqual({ Best: 1, รถบริษัท: 1 }); expect(r.labels.map((l) => l.id)).toEqual(['T1', 'T4']); });
});

describe('ตารางที่โลจิสใช้อยู่', () => {
  const LG = ['Date', 'Sup ขนส่ง', 'Order ID', 'ชื่อลูกค้า', 'เบอร์โทร', 'ที่อยู่จัดส่ง', 'แบรนด์', 'ขนาด', 'SUM of จำนวน', 'Tracking No.', 'หมายเหตุ'];
  const r = R.read([['สรุปงานวันนี้'], [], LG,
    [46381, 'KEX', 'SO-1', 'สมมติ ใจดี', '0812345678', '1 ถนนสมมติ', 'ที่นอน A [BED9990000015]', '5', 1, 'KEX000001', 'โทร 081-234-5678 ก่อนส่ง'],
    [46381, 'KEX', 'SO-1', 'สมมติ ใจดี', '0812345678', '1 ถนนสมมติ', 'ผ้านวม C (FRE9990000046) 6 ฟุต', '6 ฟุต', 1, 'KEX000001', ''],
    [46381, 'KEX', 'SO-2', 'สมมติ', '', '', 'หมอน B [FRE9990000039]', '', 2, 'KEX000002', '+66812345678']], O);
  it('รหัสจากวงเล็บ · เติมขนาดท้ายชื่อเมื่อชื่อยังไม่มี', () => {
    expect(r.labels.map((l) => l.items)).toEqual([[{ s: 'BED9990000015', q: 1 }, { s: 'FRE9990000046', q: 1 }], [{ s: 'FRE9990000039', q: 2 }]]);
    expect(r.names).toEqual({ BED9990000015: 'ที่นอน A 5 ฟุต', FRE9990000046: 'ผ้านวม C 6 ฟุต', FRE9990000039: 'หมอน B' });
  });
  it('ชื่อ เบอร์ ที่อยู่ลูกค้า ไม่หลุดไปในผลลัพธ์ · เบอร์ในหมายเหตุถูกลบ · บอกว่าไม่เอาคอลัมน์ไหน', () => {
    const all = JSON.stringify([r.labels, r.names, r.bad, r.warn]);
    for (const x of ['สมมติ', '0812345678', '081-234', '66812', 'ถนน']) expect(all).not.toContain(x);
    expect(r.labels[0].note).toBe('โทร ก่อนส่ง'); expect(r.drop).toEqual(['ชื่อลูกค้า', 'เบอร์โทร', 'ที่อยู่จัดส่ง']);
  });
  it('ไม่มีคอลัมน์ขนส่ง = ถือว่าเป็น KEX ทั้งไฟล์ · คอลัมน์ Supplier ไม่ใช่ขนส่ง', () => {
    const x = R.read([['Order ID', 'Tracking', 'SKU', 'Qty', 'Supplier'], ['S1', 'K1', 'A111', 1, 'โรงงาน']], O); expect(x.labels[0]).toMatchObject({ id: 'K1', car: 'KEX' }); expect(x.drop).toEqual(['Supplier']);
  });
});

describe('tem เดิมของ 3PL', () => {
  const T = ['Date', 'Sup', 'Order ID', 'Consign', 'Name', 'Item', 'Qty', null, 'Tracking'];
  const t = (o) => { const r = { sup: 'KEX HRZ', so: 'XX-1', con: 'KEX9900000001', item: 'หมอน B (FRE9990000039)', qty: '1', trk: 'KEX9900000001', ...o }; return ['25 Dec 2026', r.sup, r.so, r.con, 'ลูกค้า สมมติ', r.item, r.qty, null, r.trk]; };
  const go = (rows, o) => R.read([T, ...rows], { ...O, ...o });
  const why = (r) => r.issues.filter((u) => !u.ok).map((u) => [u.key, u.why]);

  it('รหัสท้ายชื่อ · หลายอย่างในช่องเดียวจับคู่ทีละบรรทัด · แถวคั่นว่าง · วันที่แบบ 25 Dec 2026 · ชื่อลูกค้า (Name) ไม่หลุด', () => {
    const r = go([t({ item: 'ผ้าห่ม 5FT A Blanket (LNO9990000337)\nแถม - ชุดเครื่องนอน 3.5FT (2 pcs) B (FRE9990000191)\r\nหมอนข้าง C (X-Abc) (LNO9990000128)', qty: '1\n2\n1' }), [], [null, null], t({ so: 'XX-1', item: 'Mattress D (EMS9990000134)' }), t({ sup: 'Best Express Bulky', trk: '99000000000001' })]);
    expect(r.issues).toEqual([]); expect(r.labels).toHaveLength(1);
    expect(r.labels[0]).toMatchObject({ id: 'KEX9900000001', so: 'XX-1', day: '2026-12-25', items: [{ s: 'EMS9990000134', q: 1 }, { s: 'FRE9990000191', q: 2 }, { s: 'LNO9990000128', q: 1 }, { s: 'LNO9990000337', q: 1 }] });
    expect(r.names).toMatchObject({ LNO9990000337: 'ผ้าห่ม A Blanket 5 ฟุต', FRE9990000191: 'แถม - ชุดเครื่องนอน (2 pcs) B 3.5 ฟุต', LNO9990000128: 'หมอนข้าง C (X-Abc)' });
    expect(r.sum).toEqual({ KEX: { l: 1, q: 5, w: 0 }, Best: { l: 1, q: 1, w: 0 } }); expect(r.drop).toEqual(['Name']); expect(JSON.stringify(r)).not.toContain('สมมติ');
  });
  it('ไม่มีรหัส · จำนวน 0 / ว่าง / ไม่ครบทุกบรรทัด = ติดด่าน ใบนั้นไม่เข้า ไม่เดาให้', () => {
    const r = go([t({ trk: 'K1', item: 'ถุงคลุม Queen' }), t({ trk: 'K2', qty: '0' }), t({ trk: 'K3', qty: '' }), t({ trk: 'K4', item: 'หมอน B (FRE9990000039)\nหมอน C (FRE9990000040)\nหมอน D', qty: '1\n2' }), t({ trk: 'K5' }), t({ trk: 'K6', qty: '1\n2' })]);
    expect(r.labels.map((l) => l.id)).toEqual(['K5']);
    expect(why(r)).toEqual([['2.0', 'ขาดรหัสสินค้า'], ['3.0', 'จำนวนไม่ถูกต้อง'], ['4.0', 'ไม่มีจำนวน'], ['5.0', 'ของ 3 อย่าง แต่มีจำนวน 2 ตัว'], ['5.1', 'ของ 3 อย่าง แต่มีจำนวน 2 ตัว'], ['5.2', 'ขาดรหัสสินค้า · ของ 3 อย่าง แต่มีจำนวน 2 ตัว'], ['7.0', 'ของ 1 อย่าง แต่มีจำนวน 2 ตัว']]);
    expect(r.sum.KEX).toEqual({ l: 1, q: 1, w: 5 }); expect(r.issues[3].raw).toBe('1 / 2');
  });
  it('รหัสเดียวทั้งขายทั้งแถมในไฟล์เดียว ใช้ชื่อที่ไม่มีคำว่าแถม', () => { expect(go([t({ item: 'แถม - หมอน B (FRE9990000039)' }), t({ trk: 'K2' })]).names).toEqual({ FRE9990000039: 'หมอน B' }); });
  it('บรรทัดกลางไม่มีจำนวนแต่เว้นไว้ = รู้ว่าบรรทัดไหนขาด', () => { expect(why(go([t({ item: 'หมอน B (FRE9990000039)\nหมอน C (FRE9990000040)\nหมอน D (FRE9990000041)', qty: '1\n\n2' })]))).toEqual([['2.1', 'จำนวนไม่ถูกต้อง']]); });
  it('แก้แล้วเข้า: ใส่รหัส ใส่จำนวน ตัดบรรทัดออก · ใส่ค่ามั่วไม่ผ่าน', () => {
    const rows = [t({ trk: 'K1', item: 'ถุงคลุม Queen' }), t({ trk: 'K2', qty: '0' }), t({ trk: 'K3', item: 'หมอน B (FRE9990000039)\nของที่ไม่มีจริง', qty: '1\n1' })];
    const r = go(rows, { fix: { '2.0': { s: 'fre9990000099' }, '3.0': { q: '3' }, '4.1': { off: true } } });
    expect(r.labels.map((l) => [l.id, l.items])).toEqual([['K1', [{ s: 'FRE9990000099', q: 1 }]], ['K2', [{ s: 'FRE9990000039', q: 3 }]], ['K3', [{ s: 'FRE9990000039', q: 1 }]]]);
    expect(r.issues.every((u) => u.ok)).toBe(true); expect(r.names.FRE9990000099).toBe('ถุงคลุม Queen');
    expect(go(rows, { fix: { '2.0': { s: 'ก' }, '3.0': { q: '0' }, '4.1': { s: '', q: 1 } } }).labels).toEqual([]);
    expect(go([t({ trk: 'K9' })], { fix: { '2.0': { off: true } } }).labels).toHaveLength(1);                             // แถวที่ไม่ติดอะไร ตัดไม่ได้
  });
  it('ขาด Tracking / ขนส่ง · Tracking ซ้ำข้ามออเดอร์ — ใส่เองได้ · ใส่เลขที่ซ้ำอีกก็ยังไม่ผ่าน', () => {
    const rows = [t({ trk: '' }), t({ trk: 'K002', sup: '' }), t({ trk: 'K003' }), t({ trk: 'K003', so: 'XX-9' })];
    expect(why(go(rows))).toEqual([['2.t', 'ขาด Tracking'], ['3.c', 'ขาดขนส่ง'], ['5.t', 'Tracking ซ้ำกับออเดอร์ XX-1']]); expect(go(rows).labels).toEqual([]);
    expect(go(rows, { fix: { '2.t': { t: ' k001 ' }, '3.c': { c: 'KEX' }, '5.t': { t: 'K004' } } }).labels.map((l) => l.id)).toEqual(['K001', 'K002', 'K003', 'K004']);
    expect(go(rows, { fix: { '5.t': { t: 'K003' } } }).labels).toEqual([]);
  });
  it('รหัสพิมพ์ตกหรือเกิน 1 ตัว: หน้าตาไม่เหมือนทั้งไฟล์ = ให้ยืนยันก่อน · รหัสที่ระบบรู้จักแล้วไม่ถาม', () => {
    const rows = [1, 2, 3, 4, 5].map((i) => t({ trk: 'K' + i, so: 'XX-' + i })).concat([t({ trk: 'K6', item: 'หมอน B (FRE999000003)' })]);
    expect(why(go(rows))).toEqual([['7.0', 'รหัสไม่เหมือนตัวอื่น อาจพิมพ์ตก']]);
    expect(go(rows, { fix: { '7.0': { s: 'FRE999000003' } } }).issues[0]).toMatchObject({ ok: false, y: true }); expect(go(rows, { fix: { '7.0': { s: 'FRE999000003', y: 'FRE999000003' } } }).labels).toHaveLength(6); expect(go(rows, { known: { FRE999000003: 'หมอน' } }).issues).toEqual([]);
  });
  it('เลขงานวิ่งข้าม = อาจตกไปทั้งงาน · ไฟล์เสริมที่เริ่มกลางทางไม่เตือนมั่ว ถ้ายังไม่รู้ว่าเคยส่งอะไร', () => {
    const c = (...n) => R.gaps(go(n.map((i) => t({ con: ' bi  251269000' + i, trk: 'K' + i, so: 'XX-' + i }))).cons.map((x) => x.c)).filter((g) => g.miss.length).map((g) => R.spell(g.k, g.miss));
    expect(c(1, 2, 4, 5)).toEqual(['BI 2512690003']); expect(c(2, 3, 4)).toEqual(['BI 2512690001']); expect(c(7, 8, 9)).toEqual([]); expect(c(1, 9)).toEqual([]); expect(c(1, 2, 3)).toEqual([]);
  });
  it('เลขงานเทียบกับที่เคยส่งมาแล้ว: ไฟล์เสริมต่อกันพอดีไม่เตือน · ขาดหัว / ขาดกลาง / ไฟล์แรกหายทั้งไฟล์ บอกครบ · เช็กแล้วไม่ทวงซ้ำ', () => {
    const k = 'KEX251269', n = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => k + String(a + i).padStart(4, '0')), m = (l, known, seen) => R.gaps(l, known, seen).map((g) => [g.lo, g.hi, g.gone, R.spell(g.k, g.miss)]);
    expect(m(n(7, 9), { [k]: [1, 2, 3, 4, 5, 6] })).toEqual([[1, 9, 0, k]]); expect(m(n(8, 9), { [k]: [1, 2, 3, 5, 6] })).toEqual([[1, 9, 2, k + '0004, 0007']]);
    expect(m(n(41, 60), {})).toEqual([[1, 60, 40, k + '0001–0040']]); expect(m(n(41, 60), {}, { [k]: '0040' })).toEqual([[1, 60, 40, k]]); expect(m(n(41, 60).concat(k + '0062'), {}, { [k]: '0040' })[0][3]).toBe(k + '0061');
    expect(m([k + '0009'], {})).toEqual([[1, 9, 8, k + '0001–0008']]); expect(m([k + '0009'])).toEqual([]);                          // ไฟล์เดียวเลขเดียว ไม่รู้ว่าเคยส่งอะไร ไม่เดา
    expect(m([k + '0001', k + '9000'], {})).toEqual([]);                                                                            // พิมพ์เลขผิด ไม่ใช่ตกไป 8,998 งาน
    expect(m(['ZZ-0001', 'ZZ-0009'], {})).toEqual([]); expect(m(['KEX999969' + '0005'], {})).toEqual([]); expect(m(['', 'KEX', '12'], {})).toEqual([]);   // คำนำหน้าไม่มีวันที่ ไม่เดาว่าต้องเริ่มที่ 1
    expect(m(n(1, 2).concat('BEST HRZ 2512690002'), {})).toEqual([['BEST HRZ 251269'].map(() => 1).concat([2, 1, 'BEST HRZ 2512690001']), [1, 2, 0, k]]);
    expect(R.runs(['kex2512690001', 'KEX2512690003', 'x'])).toEqual({ [k]: [1, 3] }); expect(R.spell('A', Array.from({ length: 30 }, (_, i) => i * 2 + 1))).toMatch(/0023 …$/);
  });
  it('จำเลขงานไว้กับใบ · แถวที่ยังไม่ผ่านก็นับว่าส่งมาแล้ว · แถวที่ซ่อนใน Excel ต้องบอก', () => {
    const r = go([t({ con: 'KEX2512690001', trk: 'K1' }), t({ con: 'KEX2512690002', trk: '' }), t({ con: 'KEX2512690003', trk: 'K3' })]);
    expect(r.labels.map((u) => u.con)).toEqual(['KEX2512690001', 'KEX2512690003']); expect(r.cons.map((x) => x.c)).toEqual(['KEX2512690001', 'KEX2512690002', 'KEX2512690003']); expect([r.fresh, r.hid]).toEqual([3, 0]);
    const at = go([t({})]).issues; expect(at).toEqual([]); const h = R.read.length; expect(h).toBeGreaterThan(0);
  });
  it('ของซ้ำในใบเดียว / จำนวนเยอะผิดปกติ / อ่านวันที่ไม่ออก = เตือน แต่ไม่ขวาง', () => {
    const r = go([t({ sup: 'Best' }), t({ sup: 'Best' }), t({ trk: 'K2', qty: 30 })], { cars: ['KEX', 'Best'] }); expect(r.labels[0].items).toEqual([{ s: 'FRE9990000039', q: 2 }]); expect(r.warn).toEqual(['ใบ KEX9900000001 มี หมอน B ซ้ำ นับรวมเป็น 2', 'ใบ K2 มี หมอน B ถึง 30 ชิ้น เช็กว่าถูกไหม']);
    const x = t({}); x[0] = 'พรุ่งนี้'; expect(go([x]).warn).toEqual(['อ่านวันที่ไม่ออก 1 แถว ถือเป็นวันนี้']);
  });
  it('รหัสในชื่อ: ในวงเล็บ นอกวงเล็บ วงเล็บไม่ปิด ติดตัวไทย มีเว้นวรรค · ขนาดกับจำนวนในวงเล็บไม่ใช่รหัส', () => {
    const c = (n) => R.codes(n).map((x) => x.c);
    expect([c('A (LNO9990000001)'), c('A LNO9990000001'), c('A (lno9990000001'), c('หมอนLNO9990000001'), c('A (LNO 9990000001)'), c('A [ABC1]')]).toEqual([...Array(5).fill(['LNO9990000001']), ['ABC1']]);
    expect(['A (3 pcs)', 'A (180x200)', 'A (180X200CM)', 'A (X-Abc)', 'A NM001', 'A (2026)', 'A (6FT)'].map(c)).toEqual(Array(7).fill([])); expect(c('A (LNO9990000001) + B (LNO9990000002)')).toHaveLength(2);
    expect(why(go([t({ item: 'A (LNO9990000001) + B (LNO9990000002)' })]))[0][1]).toBe('มี 2 รหัสในบรรทัดเดียว');
    expect(R.tidy('หมอนLNO9990000001 (', ['LNO9990000001'])).toBe('หมอน'); expect(R.tidy('ที่นอน A 6FT')).toBe('ที่นอน A 6 ฟุต'); expect(R.tidy('ผ้าปู 6x6.5 ฟุต')).toBe('ผ้าปู 6x6.5 ฟุต');
    expect(go([t({ item: 'Abc 4\n(LNO9990000215)' })]).labels[0].items).toEqual([{ s: 'LNO9990000215', q: 1 }]);   // รหัสตกไปอีกบรรทัด
  });
  it('วันที่เดือนเป็นตัวหนังสือ', () => { expect(['25 Dec 2026', '25-Dec-26', '5 ม.ค. 2570', '5 มีนาคม 70', '1 พ.ย.', '32 Dec 2026', '5 xyz 2026'].map((d) => R.dayOf(d, '2026-12-25'))).toEqual(['2026-12-25', '2026-12-25', '2027-01-05', '2027-03-05', '2026-11-01', '', '']); });
});

describe('Business Idea / รถบริษัท: ใช้เลขออเดอร์เป็นเลขใบ', () => {
  const A = { cars: ['KEX', 'Best', 'Business Idea'] }, B = (so, sku, o) => K('', sku, 1, { ขนส่ง: 'Business Idea', เลขออเดอร์: so, ...o }), go = (rows, o) => read(rows, { ...A, ...o });
  const ids = (r) => r.labels.map((l) => [l.id, l.code, l.lab, l.items.map((x) => x.s).join('+')]), why = (r) => r.issues.filter((u) => !u.ok).map((u) => [u.key, u.why]);
  it('ไม่มี Tracking ก็ผ่าน · tem เดิมที่ใส่เลขออเดอร์ในช่อง Tracking ได้ผลเดียวกัน · KEX กับ Best ยังต้องมี', () => {
    const r = go([B('xx-1', 'A111'), B('XX-1', 'B111'), B('XX-2', 'A111', { Tracking: 'XX-2' }), K('', 'A111', 1, { ขนส่ง: 'Best' })]);
    expect(ids(r)).toEqual([['XX-1', 'XX-1', '', 'A111+B111'], ['XX-2', 'XX-2', '', 'A111']]); expect(why(r)).toEqual([['5.t', 'ขาด Tracking']]);
  });
  it('หลายกล่อง: กล่อง 1 ใช้เลขออเดอร์ กล่องต่อไปมี # · เขียน 1/2 หรือ กล่อง 2 ก็ได้ · เลขบนใบเหมือนกันทุกกล่อง', () => {
    const r = go([B('XX-1', 'A111', { กล่องที่: 1 }), B('XX-1', 'B111', { กล่องที่: 'กล่อง 2' }), B('XX-1', 'C111', { กล่องที่: '2/2' }), B('XX-2', 'A111', { กล่องที่: 1 })]);
    expect(ids(r)).toEqual([['XX-1', 'XX-1', 'กล่อง 1/2', 'A111'], ['XX-1#2', 'XX-1', 'กล่อง 2/2', 'B111+C111'], ['XX-2', 'XX-2', '', 'A111']]); expect(r.warn).toEqual([]);
    expect(['2', 2, '๒', 'กล่องที่ 2', 'Box 2', '#2', '2 / 3'].map(R.boxOf)).toEqual(Array(7).fill(2)); expect(['', 0, 'ใหญ่', 46024, '2.5'].map(R.boxOf)).toEqual(Array(5).fill(0));
  });
  it('บางแถวไม่บอกกล่อง / เลขกล่องเพี้ยน = ทั้งออเดอร์ยังไม่ผ่าน เพราะไม่รู้ว่ากล่องไหนขาดของ · แก้แล้วเข้า', () => {
    const rows = [B('XX-1', 'A111', { กล่องที่: 1 }), B('XX-1', 'B111', { กล่องที่: 2 }), B('XX-1', 'C111'), B('XX-2', 'A111', { กล่องที่: 46024 }), B('XX-3', 'A111')], r = go(rows);
    expect(ids(r).map((x) => x[0])).toEqual(['XX-3']); expect(why(r)).toEqual([['4.b', 'ออเดอร์นี้มีหลายกล่อง แถวนี้ไม่บอกว่ากล่องไหน'], ['5.b', 'เลขกล่องอ่านไม่ออก']]); expect(r.sum['Business Idea']).toEqual({ l: 1, q: 1, w: 3 });
    const ok = go(rows, { fix: { '4.b': { b: '2' }, '5.b': { b: '1' } } }); expect(ids(ok).map((x) => [x[0], x[3]])).toEqual([['XX-1', 'A111'], ['XX-1#2', 'B111+C111'], ['XX-2', 'A111'], ['XX-3', 'A111']]);
    expect(why(go(rows, { fix: { '4.b': { b: 'x' }, '5.b': { off: true } } }))).toHaveLength(1);
  });
  it('เลขกล่องข้าม = เตือนว่าอาจตก · ไม่มีทั้งเลขออเดอร์และ Tracking = ให้ใส่', () => {
    expect(go([B('XX-1', 'A111', { กล่องที่: 1 }), B('XX-1', 'B111', { กล่องที่: 3 })]).warn).toEqual(['ออเดอร์ XX-1 มีกล่อง 1, 3 เช็กว่ากล่องอื่นตกไปไหม']);
    expect(why(go([B('', 'A111')]))).toEqual([['2.t', 'ขาดเลขออเดอร์']]); expect(go([B('', 'A111')], { fix: { '2.t': { t: 'xx-7' } } }).labels[0]).toMatchObject({ id: 'XX-7', so: 'XX-7' });
  });
  it('ออเดอร์เดียวแบ่งส่ง Business Idea + รถบริษัท + KEX ใบไม่ปนกัน · Tracking เดียวกันคนละขนส่งไม่รวมให้', () => {
    const r = read([B('XX-1', 'A111'), B('XX-1', 'B111', { ขนส่ง: 'รถบริษัท' }), K('KEX1', 'C111', 1, { เลขออเดอร์: 'XX-1' })], { cars: R.CARS }); expect(ids(r).map((x) => [x[0], x[3]])).toEqual([['XX-1', 'A111'], ['XX-1#T1', 'B111'], ['KEX1', 'C111']]); expect(why(r)).toEqual([]);
    const z = go([K('T1', 'A111', 1), K('T1', 'B111', 1, { ขนส่ง: 'Best' })]); expect(z.labels).toEqual([]); expect(why(z)).toEqual([['3.t', 'Tracking เดียวกันแต่คนละขนส่ง (KEX)']]);
  });
  it('ไฟล์แรกไม่แยกกล่อง ไฟล์หลังแยก: กล่อง 1 คือใบเดิม ไม่เหลือใบค้าง', () => { expect(go([B('XX-1', 'A111')]).labels[0].id).toBe(go([B('XX-1', 'A111', { กล่องที่: 1 }), B('XX-1', 'B111', { กล่องที่: 2 })]).labels[0].id); });
});

describe('Business Idea ที่แยกกล่องแล้ว กับไฟล์รอบใหม่', () => {
  const H2 = ['เลขออเดอร์', 'รหัสสินค้า', 'ชื่อสินค้า', 'จำนวน', 'ขนาดกล่อง', 'กล่องที่'], go = (...r) => R.read([H2, ...r], { ...O, cars: ['KEX', 'Business Idea'] }), had = () => go(['XX-1', 'BED9', 'ที่นอน', 1, '', 1], ['XX-1', 'PIL9', 'หมอน', 2, 'ไซส์ m', 2]).labels, show = (l) => l.map((u) => [u.id, u.st, u.note, u.items.map((x) => x.s + '×' + x.q).join('+')]);
  it('มีช่องขนาดกล่อง ไม่มีช่องขนส่ง = Business Idea ทั้งไฟล์ · ขนาดกล่องอยู่ในหมายเหตุ', () => { expect(had().map((u) => [u.car, u.id, u.note])).toEqual([['Business Idea', 'XX-1', ''], ['Business Idea', 'XX-1#2', 'ใส่กล่อง M']]); expect(['กล่อง l', 'ใส่กล่อง XL', ' m ', 'เบอร์ 5'].map(R.cartonOf)).toEqual(['L', 'XL', 'M', 'เบอร์ 5']); });
  it('tem รอบบ่ายไม่บอกกล่อง ของเท่าเดิม = คงกล่องและขนาดเดิม · ของเปลี่ยน = ใช้ของใหม่ ใบที่เกินยกเลิก', () => {
    const same = go(['XX-1', 'BED9', 'ที่นอน', 1, '', ''], ['XX-1', 'PIL9', 'หมอน', 2, '', '']).labels; expect(same).toHaveLength(1); expect(show(R.fit(same, had()))).toEqual([['XX-1', 'wait', '', 'BED9×1'], ['XX-1#2', 'wait', 'ใส่กล่อง M', 'PIL9×2']]);
    const more = go(['XX-1', 'BED9', 'ที่นอน', 1, '', ''], ['XX-1', 'PIL9', 'หมอน', 3, '', '']).labels; expect(show(R.fit(more, had()))).toEqual([['XX-1', 'wait', '', 'BED9×1+PIL9×3'], ['XX-1#2', 'cancel', 'ใส่กล่อง M', 'PIL9×2']]);
  });
  it('ส่งแบบแยกกล่องซ้ำ = เท่าเดิม · ออเดอร์อื่นและใบที่ยกเลิกไปแล้วไม่ยุ่ง', () => { expect(show(R.fit(had(), had()))).toEqual(show(had())); expect(show(R.fit(had(), []))).toEqual(show(had())); const x = go(['XX-2', 'BED9', 'ที่นอน', 1, '', '']).labels; expect(show(R.fit(x, had()))).toEqual(show(x)); });
});

describe('รถบริษัท: ที่นอนชิ้นละใบ ของแถมทั้งออเดอร์ใบเดียว', () => {
  const T = (so, sku, q, o) => K('', sku, q, { ขนส่ง: 'รถบริษัท', เลขออเดอร์: so, ชื่อรถ: 'รถ 1', ...o }), go = (rows, o) => read(rows, { cars: R.CARS, ...o }), show = (r) => r.labels.map((l) => [l.id, l.lab, l.items.map((x) => x.s + '×' + x.q).join('+'), l.multi]), why = (r) => r.issues.filter((u) => !u.ok).map((u) => [u.key, u.why]);
  it('แบบฟอร์มของเรา: รหัส FRE / ชื่อขึ้นต้นแถม = ของแถม · คอลัมน์ประเภทบอกอย่างไรเชื่อตามนั้น · เลขบนใบ = เลขออเดอร์ทุกใบ', () => {
    const r = go([T('XX-4', 'BED6', 2), T('XX-4', 'FRE1', 4, { ชื่อสินค้า: 'หมอน B' }), T('XX-4', 'PIL9', 1, { ชื่อสินค้า: 'แถม - หมอน' }), T('XX-5', 'FRE1', 1, { ประเภท: 'สินค้า', ชื่อสินค้า: 'หมอน B' }), T('XX-5', 'BED6', 1, { ประเภท: 'ของแถม' })]);
    expect(show(r)).toEqual([['XX-4#T1', 'ที่นอน', 'BED6×1', false], ['XX-4#T2', 'ที่นอน', 'BED6×1', false], ['XX-4#TG', 'ของแถม', 'FRE1×4+PIL9×1', true], ['XX-5#T1', 'สินค้า', 'FRE1×1', false], ['XX-5#TG', 'ของแถม', 'BED6×1', true]]);
    expect(r.labels.every((l) => l.code === l.so && l.truck === 'รถ 1' && l.car === 'รถบริษัท')).toBe(true); expect([r.sum.รถบริษัท, r.days]).toEqual([{ l: 5, q: 9, w: 0 }, { '2026-12-25': 5 }]); expect(r.warn).toEqual([]);
    expect(Object.keys(r.labels[0].items[0])).toEqual(['s', 'q']);
  });
  it('รหัสเดียวกันทั้งขายทั้งแถม ไม่รวมกัน · คอลัมน์กล่องที่ไม่ใช้กับรถบริษัท · ไม่มีชื่อรถเตือนแต่ผ่าน', () => {
    const r = go([T('XX-1', 'PIL1', 1, { กล่องที่: 2, ประเภท: 'สินค้า', ชื่อรถ: '' }), T('XX-1', 'PIL1', 2, { ประเภท: 'ของแถม', ชื่อรถ: '' })]);
    expect(show(r).map((x) => x[2])).toEqual(['PIL1×1', 'PIL1×2']); expect(why(r)).toEqual([]); expect(r.warn).toEqual(['ยังไม่บอกชื่อรถ 1 ออเดอร์: XX-1']);
  });
  it('ชื่อรถในช่องขนส่งหรือช่องชื่อรถ = รถบริษัท · ขนส่งที่ไม่รู้จักไม่เดา บอกว่าไม่โหลด · ที่นอนเยอะผิดปกติไม่แตกใบ', () => {
    expect(['รถ 6 ล้อ', 'รถบริษัท', 'Truck 2', 'Kerry', 'Flash Express', ''].map(R.carOf)).toEqual(['รถบริษัท', 'รถบริษัท', 'รถบริษัท', 'KEX', 'Flash Express', '']);
    const r = go([K('F1', 'A111', 1, { ขนส่ง: 'Flash' }), T('XX-9', 'BED6', 41)]); expect(r.labels).toEqual([]); expect(r.warn).toEqual(['ไม่ใช่ขนส่งที่ตรวจที่หน้านี้ ไม่โหลด: Flash 1 แถว']); expect(why(r)).toEqual([['3.x', 'ของเยอะผิดปกติ']]);
  });

  const LH = ['ชื่อรถ', 'Date', 'Sup', 'Order ID', 'แบรนด์', 'ขนาด', 'จำนวน 1', 'ของแถม', 'จำนวน', 'ชื่อลูกค้า', 'Phone 1', 'Phone 2', 'ที่อยู่', 'เวลานัด', 'การเงิน', 'หมายเหตุ', 'Platform_Order'];
  const lr = (o) => { const x = { car: 'คัน 9', so: 'AA-1', sup: 'Brand X', bed: 'Brand X Gen 4 (BED9990000022)', size: 'King', q: 1, gift: '-', gq: '', ...o }; return [x.car, 'Fri, Dec 25', x.sup, x.so, x.bed, x.size, x.q, x.gift, x.gq, 'สมมติ ใจดี', '081-2345678', '', '1 ถนนสมมติ', '13.00น', 'โอนปลายทาง', 'ฝากคนรถ', '99,']; };
  const ls = (...rows) => R.read([LH, ...rows], { ...O, cars: R.CARS });
  it('ชีตรถบริษัทของโลจิส: จำนวนสองช่องไม่สลับกัน ของแถมหลายบรรทัด · Sup เป็นยี่ห้อ ไม่ใช่ขนส่ง · ชื่อ เบอร์ ที่อยู่ เรื่องเงิน หมายเหตุคนรถไม่หลุดเข้ามา', () => {
    const r = ls(lr({ q: 2, gift: 'แถม - หมอน (FRE9990000039)\nแถม - ผ้านวม (FRE9990000046)', gq: '4\n1' }), lr({ so: 'AA-2', bed: '', size: '', q: '', gift: 'แถม - หมอน (FRE9990000039)', gq: 1 }), lr({ so: 'AA-3', car: 'คัน 10' }));
    expect(show(r)).toEqual([['AA-1#T1', 'ที่นอน', 'BED9990000022×1', false], ['AA-1#T2', 'ที่นอน', 'BED9990000022×1', false], ['AA-1#TG', 'ของแถม', 'FRE9990000039×4+FRE9990000046×1', true], ['AA-2#TG', 'ของแถม', 'FRE9990000039×1', true], ['AA-3#T1', 'ที่นอน', 'BED9990000022×1', false]]);
    expect(r.labels.map((l) => l.truck)).toEqual(['คัน 9', 'คัน 9', 'คัน 9', 'คัน 9', 'คัน 10']); expect(r.labels[0].day).toBe('2026-12-25'); expect(r.names.BED9990000022).toBe('Brand X Gen 4 6 ฟุต');
    const all = JSON.stringify([r.labels, r.names, r.warn, r.issues]); for (const x of ['สมมติ', '081', 'โอน', 'ฝากคนรถ', '99,']) expect(all).not.toContain(x);
  });
  it('ชีตที่ไม่มีรหัสในชื่อ บอกทุกจุด ไม่ปล่อยผ่านเงียบ ๆ · รับเองที่คลัง (JST) ไม่ใช่รถบริษัท · แถวไม่มีของข้ามแต่บอก', () => {
    const r = ls(lr({ bed: 'Brand X Gen 4' }), lr({ so: 'AA-2', gift: 'หมอน', gq: 1 }), lr({ so: 'AA-3', sup: 'JST' }), lr({ so: 'AA-4', bed: '-', q: '' }));
    expect(why(r).map((x) => x[1])).toEqual(['ขาดรหัสสินค้า', 'ขาดรหัสสินค้า']); expect(r.labels).toEqual([]); expect(r.warn.join()).toContain('JST 1 แถว'); expect(r.warn.join()).toContain('ไม่มีของในแถว 5');
  });
  it('วันที่แบบ Fri, Dec 25 ไม่บอกปี = ปีที่ใกล้วันนี้', () => { expect(['Fri, Dec 25', 'Mon, Jan 4', 'Fri, Dec 25 2026', '3/1', 'Foo, Bar 9'].map((d) => R.dayOf(d, '2026-12-28'))).toEqual(['2026-12-25', '2027-01-04', '2026-12-25', '2027-01-03', '']); });

  describe('โหลดไฟล์รอบสอง (fit)', () => {
    const old = (rows) => go(rows).labels.map((l) => ({ ...l, st: 'wait', got: {} })), ids = (l) => l.map((x) => [x.id, x.st, x.items.map((y) => y.s + '×' + y.q).join('+')]);
    it('สลับแถว / เพิ่มชิ้น: ชิ้นเดิมได้เลขใบเดิม ชิ้นใหม่ได้เลขใหม่', () => {
      const a = old([T('XX-1', 'BED5', 1), T('XX-1', 'BED6', 1)]);
      const f = R.fit(go([T('XX-1', 'BED6', 2), T('XX-1', 'BED5', 1)]).labels, a), by = Object.fromEntries(f.map((x) => [x.id, x.items[0].s])); expect(by).toEqual({ 'XX-1#T1': 'BED5', 'XX-1#T2': 'BED6', 'XX-1#T3': 'BED6' });
    });
    it('ชิ้นที่หายจากออเดอร์ = ยกเลิกใบนั้น · ออเดอร์ที่ไม่อยู่ในไฟล์ไม่แตะ · เปลี่ยนรุ่นใช้เลขใบเดิม (ฐานจะบอกว่าของเปลี่ยน)', () => {
      const a = old([T('XX-1', 'BED5', 2), T('XX-1', 'FRE1', 1), T('XX-2', 'BED5', 1)]);
      expect(ids(R.fit(go([T('XX-1', 'BED5', 1)]).labels, a))).toEqual([['XX-1#T1', 'wait', 'BED5×1'], ['XX-1#T2', 'cancel', 'BED5×1'], ['XX-1#TG', 'cancel', 'FRE1×1']]);
      expect(ids(R.fit(go([T('XX-2', 'BED6', 1)]).labels, a))).toEqual([['XX-2#T1', 'wait', 'BED6×1']]);
    });
    it('ใบเหมือนกันสองใบ ลดเหลือใบเดียว = เก็บใบที่ตรวจแล้ว ยกเลิกใบที่ยังไม่ตรวจ · ใบที่ยกเลิกไปแล้วไม่ยกเลิกซ้ำ', () => {
      const a = old([T('XX-1', 'BED5', 2)]); a[1].st = 'done'; const f = R.fit(go([T('XX-1', 'BED5', 1)]).labels, a); expect(ids(f)).toEqual([['XX-1#T2', 'wait', 'BED5×1'], ['XX-1#T1', 'cancel', 'BED5×1']]);
      a[0].st = 'cancel'; expect(ids(R.fit(go([T('XX-1', 'BED5', 1)]).labels, a))).toEqual([['XX-1#T2', 'wait', 'BED5×1']]);
    });
    it('ไฟล์จากลิงก์ 3PL (ฐานไม่เก็บช่องแบ่งกล่องไว้) ใบของแถมกับ KEX ยังแบ่งกล่องได้ · ขนส่งอื่นไม่ถูกแตะ', () => {
      const l = go([T('XX-1', 'FRE1', 1), K('K1', 'A111', 1), K('B1', 'A111', 1, { ขนส่ง: 'Best' })], { cars: R.CARS }).labels.map((x) => { const y = { ...x }; delete y.multi; return y; }), f = R.fit(l, []); expect(f.find((x) => x.id === 'XX-1#TG').multi).toBe(true); expect(f.find((x) => x.id === 'K1').multi).toBe(true); expect(f.find((x) => x.id === 'B1')).not.toHaveProperty('multi');
    });
  });
});

describe('KEX: 1 ออเดอร์ 1 Tracking หลายกล่อง', () => {
  it('ของตัวเดียวกันหลายแถว = รวมเป็นใบเดียว ไม่เตือน · Best ยังเตือน เพราะ 1 ใบ = 1 กล่อง', () => {
    const r = read([K('K1', 'BED1', 1), K('K1', 'BED1', 1), K('K1', 'BED1', 1), K('B1', 'BED1', 1, { ขนส่ง: 'Best' }), K('B1', 'BED1', 1, { ขนส่ง: 'Best' })], { cars: ['KEX', 'Best'] });
    expect(r.labels.map((l) => [l.id, l.multi, l.items[0].q])).toEqual([['K1', true, 3], ['B1', false, 2]]); expect(r.warn).toEqual(['ใบ B1 มี ของ BED1 ซ้ำ นับรวมเป็น 2']);
  });
});

describe('ของพิเศษไม่มีรหัส + กันเลขมั่ว', () => {
  const N = (trk, name, o) => K(trk, '', 1, { ชื่อสินค้า: name, ...o }), BAG = 'ถุงพลาสติกคลุมที่นอน Single', c = R.bareCode(BAG), KN = { LNO9990000001: 'ที่นอน A 5 ฟุต', FRE9990000039: 'หมอน B' };
  const S = (s, name) => K('T1', s, 1, { ชื่อสินค้า: name }), typed = (s, o, name) => read([N('T1', name || BAG)], { known: KN, fix: { '2.0': { s, ...o } }, ...(o && o.boss ? { boss: true } : {}) });
  it('กดของพิเศษ = ได้รหัสแทนจากชื่อ ชื่อเดิมได้รหัสเดิมทุกวัน · ชื่อเดียวกันแถวอื่นในไฟล์ผ่านไปด้วย', () => {
    expect(c).toMatch(/^NOSKU-[0-9A-Z]{14}$/); expect(R.bareCode('แถม - ถุงพลาสติก คลุมที่นอน  SINGLE')).toBe(c); expect(R.bareCode('ถุงพลาสติกคลุมที่นอน Queen')).not.toBe(c); expect(R.bareCode(' ')).toBe('');
    const rows = [N('T1', BAG), N('T2', BAG), N('T3', 'ใบเบิก')]; expect(read(rows).labels).toEqual([]);
    const r = read(rows, { fix: { '2.0': { sp: true } } }); expect(r.labels.map((l) => [l.id, l.items])).toEqual([['T1', [{ s: c, q: 1 }]], ['T2', [{ s: c, q: 1 }]]]); expect(r.names[c]).toBe(BAG); expect(r.issues.map((u) => [u.line, u.ok, u.sp])).toEqual([[2, true, true], [4, false, false]]);
  });
  it('เคยรับแล้ววันหลังผ่านเอง · สั่งให้ถามใหม่ได้ · ชื่อนี้มีรหัสจริงแล้ว ไม่ผ่านเอง · ยังต้องมีจำนวน', () => {
    expect(read([N('T1', BAG)], { known: { [c]: BAG } })).toMatchObject({ issues: [], labels: [{ items: [{ s: c, q: 1 }] }] }); expect(read([K('T1', 'ไม่มี', 1, { ชื่อสินค้า: BAG })], { known: { [c]: BAG } }).issues).toEqual([]);
    expect(read([N('T1', BAG)], { known: { [c]: BAG }, ask: { [c]: 1 } }).issues[0]).toMatchObject({ why: 'ขาดรหัสสินค้า', ok: false, can: true }); expect(read([N('T1', BAG)], { known: { [c]: BAG, FRE9990000500: BAG } }).issues[0].ok).toBe(false);
    expect(read([N('T1', BAG, { จำนวน: 0 })], { known: { [c]: BAG } }).issues[0]).toMatchObject({ why: 'จำนวนไม่ถูกต้อง', need: { q: 1 } });
  });
  it('ที่นอน / ท็อปเปอร์ใช้ทางนี้ไม่ได้ ยกเว้นหัวหน้า · ถุงหรือผ้าคลุมที่นอนใช้ได้ · ไม่มีชื่อใช้ไม่ได้ · เบอร์โทรในชื่อไม่เก็บ', () => {
    const can = (n, boss) => read([N('T1', n)], { boss, fix: { '2.0': { sp: true } } }).labels.length;
    expect(['ที่นอน A 5 ฟุต', 'NOOZ 5 ZONE TOPPER ท็อปเปอร์', 'แถม - ที่นอน A', 'A Mattress 6 ฟุต', ''].map((n) => can(n))).toEqual([0, 0, 0, 0, 0]); expect([BAG, 'ผ้าคลุมที่นอน', 'Mattress Bag', 'ส่งเครื่องรูดบัตร 2 เครื่อง'].map((n) => can(n))).toEqual([1, 1, 1, 1]); expect([can('ที่นอน A 5 ฟุต', true), can('', true)]).toEqual([1, 0]);
    expect(JSON.stringify(read([N('T1', 'ส่งของ 081-234-5678')], { fix: { '2.0': { sp: true } } }).names)).not.toMatch(/081|5678/);
  });
  it('ชื่อที่มีรหัสอยู่แล้ว (ในระบบหรือในไฟล์) กดของพิเศษข้ามไม่ได้ · หัวหน้ากดได้ · คลังเคยรับเป็นของพิเศษแล้วกดได้', () => {
    const go2 = (o, more) => read([N('T1', 'แถม - หมอน B')].concat(more || []), { fix: { '2.0': { sp: true } }, ...o }), z = R.bareCode('หมอน B');
    expect(go2({ known: KN }).issues[0]).toMatchObject({ can: false, had: true, ok: false, sp: false }); expect(go2({}, [K('T2', 'FRE9990000039', 1, { ชื่อสินค้า: 'หมอน B' })]).labels.map((l) => l.id)).toEqual(['T2']);
    expect(go2({ known: KN, boss: true }).labels).toHaveLength(1); expect(go2({ known: { ...KN, [z]: 'หมอน B' } }).labels[0].items).toEqual([{ s: z, q: 1 }]); expect(go2({}).labels).toHaveLength(1);
  });
  it('พิมพ์เลขมั่ว ไม่รับ และไม่มีปุ่มให้ยืนยัน', () => {
    ['1', '123', '0000000000000', '1234567', '-', 'ไม่มี', 'TEST', 'XXXX', 'A1234', '8850000000001', c].forEach((s) => expect(typed(s).issues[0], s).toMatchObject({ ok: false, y: false, no: expect.stringContaining('ไม่ใช่รหัสสินค้า') }));
    expect(typed('1', { y: '1' }).labels).toEqual([]); expect(typed('A1234', { y: 'A1234' }).labels).toEqual([]);
  });
  it('พิมพ์รหัสของสินค้าอื่น: บอกว่ารหัสนั้นคืออะไร ต้องกดยืนยัน และคลังเห็น · ไซซ์ไม่ตรงก็ถาม · ชื่อไปทางเดียวกันผ่านเลย', () => {
    expect(typed('LNO9990000001').issues[0]).toMatchObject({ ok: false, y: true, no: 'รหัสนี้คือ ที่นอน A 5 ฟุต ไม่ตรงกับของในแถว' });
    const r = typed('LNO9990000001', { y: 'LNO9990000001' }); expect(r.labels).toHaveLength(1); expect(r.warn).toEqual(['แถว 2 ' + BAG + ' ใส่รหัส LNO9990000001 ซึ่งในระบบคือ ที่นอน A 5 ฟุต']);
    expect(typed('LNO9990000001', {}, 'ที่นอน A 6 ฟุต').issues[0].y).toBe(true); expect(typed('LNO9990000001', {}, 'ที่นอน A').issues[0].ok).toBe(true); expect(typed('FRE9990000039', { y: 'LNO9990000001' }).issues[0].ok).toBe(false);
  });
  it('รหัสใหม่หน้าตาถูก รับ แต่บอกคลังให้เช็ก · หน้าตาแปลก หัวหน้าเท่านั้นที่ยืนยันได้', () => {
    const r = typed('fre 9990000777'); expect(r.labels[0].items).toEqual([{ s: 'FRE9990000777', q: 1 }]); expect(r.warn).toEqual(['แถว 2 พิมพ์รหัสเอง FRE9990000777 ' + BAG + ' ยังไม่เคยมีในระบบ เช็กว่าพิมพ์ถูก']);
    expect(typed('A1234', { boss: true }).issues[0]).toMatchObject({ ok: false, y: true }); expect(typed('A1234', { boss: true, y: 'A1234' }).labels).toHaveLength(1); expect(typed('12', { boss: true, y: '12' }).labels).toEqual([]);
  });
  it('เลขมั่วในไฟล์เองก็จับ · รหัสเดิมแต่ชื่อคนละเรื่อง เตือนครั้งเดียว ไม่ขวาง', () => {
    expect(read([S('123', BAG)]).issues[0]).toMatchObject({ why: '“123” ไม่ใช่รหัสสินค้า', can: true, ok: false }); expect(read([S('123', BAG)], { fix: { '2.0': { sp: true } } }).labels[0].items).toEqual([{ s: c, q: 1 }]);
    const r = read([S('LNO9990000001', BAG), S('LNO9990000001', BAG)], { known: KN }); expect(r.issues).toEqual([]); expect(r.warn).toEqual(['รหัส LNO9990000001 ในไฟล์เขียน ' + BAG + ' แต่ในระบบคือ ที่นอน A 5 ฟุต เช็กว่าใส่รหัสถูก']);
  });
  it('รถบริษัท: ของพิเศษที่ไม่ใช่ของแถม ได้ใบ สินค้า ของตัวเอง', () => {
    const r = read([N('', 'ขึ้นสินค้าตามใบเบิก', { ขนส่ง: 'รถบริษัท', เลขออเดอร์: 'XX-1', ชื่อรถ: 'รถ 1' })], { cars: R.CARS, fix: { '2.0': { sp: true } } }); expect(r.labels.map((l) => [l.id, l.lab, l.items.length])).toEqual([['XX-1#T1', 'สินค้า', 1]]);
  });
});

it('ไฟล์ผิด / ว่าง บอกเป็นไทย', () => {
  expect(R.read([['ก', 'ข']], O).err).toMatch(/หัวตาราง/); expect(R.read([], O).err).toMatch(/หัวตาราง/); expect(R.read([H], O).err).toMatch(/ว่าง/);
});
it('วางจาก Excel: ช่องที่มีขึ้นบรรทัดใหม่ / เครื่องหมายคำพูด', () => {
  expect(R.paste('a\tb\r\n"x\ny"\t"พูดว่า ""ฮัลโหล"""\r\n\r\n')).toEqual([['a', 'b'], ['x\ny', 'พูดว่า "ฮัลโหล"']]);
});

describe('ด่านไฟล์: หลายชีต แถวซ่อน เลขงานขาด', () => {
  const con = (n) => 'KEX251269' + String(n).padStart(4, '0'), HC = ['วันที่', 'Consign'].concat(H.filter((h) => h !== 'วันที่ส่ง'));
  const T = (name, rows, hide) => { const g = [H.concat('Consign')].concat(rows.map((x) => K('TEST' + x.n, 'FRE1', 1, { เลขออเดอร์: 'SO-' + x.n, วันที่ส่ง: x.d || 46381 }).concat(con(x.n)))); g.sheet = name; g.hide = hide || []; return g; };
  const el = () => ({ innerHTML: '', addEventListener() {}, querySelectorAll: () => [], contains: () => false });
  const gate = (o) => globalThis.ScanFile.create({ el: el(), cars: ['KEX'], today: () => '2026-12-25', known: () => ({ FRE1: 'ของ FRE1' }), esc: (s) => String(s), code: (s) => s, change() {}, ...o });
  const four = [1, 2, 3, 5].map((n) => ({ n }));
  it('บอกเลขงานที่ขาดเอง ไม่ต้องมีใครพิมพ์จำนวน · เลขที่เคยส่งแล้วไม่ทวง', async () => {
    expect(HC.length).toBeGreaterThan(5); let runs = null; const g = gate({ runs: () => runs }); await g.take(async () => [T('วันนี้', four)], 'a.xlsx');
    expect(g.doubts()).toEqual(['เลขงานขาด 1 งาน KEX2512690004']); expect(g.message()).toContain('KEX2512690004'); runs = { known: { KEX251269: [4] }, seen: {} }; expect(g.doubts()).toEqual([]); runs = { known: {}, seen: { KEX251269: '0004' } }; expect(g.doubts()).toEqual([]);
    expect(globalThis.ScanFile.claim([{ k: 'KEX251269', miss: [4] }, { k: 'B', miss: [] }])).toBe('เลขงาน KEX2512690004 รวม 1 งาน\nคลังยังไม่ได้รับ ช่วยเช็กว่ามีออเดอร์ตกไหม ถ้ามีส่งไฟล์เพิ่มมาได้เลย');
  });
  it('อีกชีตมีออเดอร์ของวันนี้ = บอก · ชีตของวันก่อน / ชีตที่ไม่ใช่ตารางออเดอร์ ไม่ต้องบอก', async () => {
    const note = [['โน้ต'], ['โทรหาคลัง']]; note.sheet = 'โน้ต'; const g = gate();
    await g.take(async () => [note, T('เช้า', four.slice(0, 3)), T('เมื่อวาน', [{ n: 90, d: 46380 }])], 'a.xlsx'); expect(g.r().labels).toHaveLength(3); expect(g.doubts().concat(g.rest())).toEqual([]);
    await g.take(async () => [T('เช้า', four.slice(0, 3)), T('บ่าย', [{ n: 4 }, { n: 5 }])], 'a.xlsx'); expect(g.r().labels).toHaveLength(3); expect(g.rest()).toEqual(['ชีต บ่าย มีออเดอร์อีก 2 แถว']); expect(g.name()).toBe('a.xlsx ชีต เช้า'); expect(g.heads()).toEqual(['KEX251269']);
    expect(g.next()).toBe('บ่าย'); expect(g.r().labels.map((u) => u.id)).toEqual(['TEST4', 'TEST5']); expect(g.rest()).toEqual([]); expect(g.next()).toBe('');                       // เสร็จชีตนี้ไปชีตถัดไปเอง
    let runs = null; const h = gate({ runs: () => runs }), two = async () => [T('เช้า', [{ n: 1 }, { n: 2 }, { n: 3 }, { n: 6 }]), T('บ่าย', [{ n: 5 }])]; await h.take(two, 'a.xlsx'); expect(h.doubts()).toEqual(['เลขงานขาด 1 งาน KEX2512690004']);   // 5 อยู่ในอีกชีต ไม่ใช่เลขที่หาย
    runs = { known: { KEX251269: [5] }, seen: {} }; expect(h.rest()).toEqual([]); expect(h.next()).toBe('');                                                                 // ชีตบ่ายส่งไปแล้วรอบก่อน
    await expect(g.take(async () => [note], 'b.xlsx')).rejects.toThrow(); expect(g.r()).toBe(null);
  });
  it('แถวที่ถูกกรอง / ซ่อนไว้ อ่านเข้ามาด้วยและบอก', async () => { const g = gate(); await g.take(async () => [T('วันนี้', four.slice(0, 3), [2, 9])], 'a.xlsx'); expect(g.r().hid).toBe(1); expect(g.r().warn[0]).toBe('มีแถวที่ซ่อนอยู่ใน Excel 1 แถว อ่านเข้ามาด้วย เช็กว่าตั้งใจส่ง'); });
  it('ไฟล์ที่ 3PL ส่งผ่านลิงก์ เปิดดูแล้วยังรู้เลขงานที่ขาด', () => { const g = gate({ runs: () => ({ known: {}, seen: {} }) }); g.show({ name: 'a', names: {}, labels: [1, 2, 4].map((n) => ({ id: 'T' + n, car: 'KEX', items: [{ s: 'FRE1', q: 1 }], con: con(n) })) }); expect(g.doubts()).toEqual(['เลขงานขาด 1 งาน KEX2512690003']); });
});
describe('ด่านไฟล์: ปุ่มของพิเศษ / ยืนยันรหัส', () => {
  const BAG = 'ถุงพลาสติกคลุมที่นอน', c = R.bareCode(BAG), BED = 'BED9990000015';
  const open = async (names, o) => {
    const on = {}, box = { innerHTML: '', addEventListener: (k, f) => { on[k] = f; }, querySelectorAll: () => [], contains: () => false }, known = o && o.known ? o.known : { [BED]: 'ที่นอน A 5 ฟุต' }, g = globalThis.ScanFile.create({ el: box, cars: ['KEX'], today: () => '2026-12-25', known: () => known, esc: (s) => String(s), code: (s) => s.toUpperCase(), change() {}, ...o, known: () => known });
    await g.take(async () => [[H, ...names.map((n, i) => K('T' + i, '', 1, { ชื่อสินค้า: n }))]], 'a.xlsx');
    return { g, html: () => box.innerHTML, click: (dataset) => on.click({ target: { closest: () => ({ dataset }) } }), type: (fx, value) => { on.keydown({ key: 'Enter', preventDefault() {}, target: { dataset: { fx, f: 's' }, value } }); } };
  };
  beforeAll(async () => { globalThis.document = { activeElement: null }; await import('../../public/team/scan/scan-file.js?doc'); }); afterAll(() => { delete globalThis.document; });
  it('พิมพ์ 1 ไม่ผ่าน บอกเหตุผล ไม่มีปุ่มใช้ตามนี้ · กดของพิเศษผ่าน · เปลี่ยนใจกลับไปใส่รหัสได้', async () => {
    const x = await open([BAG, BAG]); expect(x.html()).toContain('ของพิเศษ ไม่มีรหัส</button>'); expect(x.g.left()).toHaveLength(2);
    x.type('2.0', '1'); expect(x.g.left()).toHaveLength(2); expect(x.html()).toContain('“1” ไม่ใช่รหัสสินค้า'); expect(x.html()).not.toContain('data-fs="1"');
    x.click({ sp: '2.0' }); expect(x.g.left()).toEqual([]); expect(x.g.r().labels).toHaveLength(2); expect(x.html()).toContain('ของพิเศษ ไม่มีรหัส 1 อย่าง'); expect(x.html()).toContain(BAG + ' ×2'); expect(x.g.names()[c]).toBe(BAG);
    x.click({ sp: '2.0' }); expect(x.g.left()).toHaveLength(2);
  });
  it('ของพิเศษที่จำไว้ผ่านเอง · กดที่ชื่อ = กลับมาถามรหัส · กดของพิเศษซ้ำได้', async () => {
    const x = await open([BAG], { known: { [c]: BAG } }); expect(x.g.left()).toEqual([]); x.click({ back: c }); expect(x.g.left()).toHaveLength(1); x.click({ sp: '2.0' }); expect(x.g.left()).toEqual([]);
  });
  it('รหัสของสินค้าอื่นต้องกดยืนยัน · ที่นอนไม่มีปุ่มของพิเศษ แต่หัวหน้ามี · รหัสแทนไม่ถูกเอาไปแนะนำ', async () => {
    const x = await open([BAG]); x.type('2.0', BED.toLowerCase()); expect(x.g.left()).toHaveLength(1); expect(x.html()).toContain('ยืนยันว่าใช่ตัวนี้'); x.click({ fs: BED, k: '2.0' }); expect(x.g.left()).toEqual([]);
    expect((await open(['ที่นอน Z'])).html()).toContain('ที่นอน / ท็อปเปอร์ต้องมีรหัส'); expect((await open(['ที่นอน A 5 ฟุต'])).html()).toContain('ตัวนี้มีรหัสแล้ว'); expect((await open(['ที่นอน Z'], { boss: true })).html()).toContain('data-sp="2.0"'); expect(globalThis.ScanFile.near(BAG, { [c]: BAG, X1: BAG })).toEqual(['X1']);
  });
  it('ก้อนจากลิงก์: คลังเห็นว่ามีของพิเศษอะไรก่อนกดรับ', async () => { const x = await open([BAG]); x.g.show({ name: 'a', names: { [c]: BAG }, labels: [{ id: 'T1', car: 'KEX', items: [{ s: c, q: 2 }] }] }); expect(x.html()).toContain(BAG + ' ×2'); expect(x.html()).not.toContain('data-back'); });
});
describe('ด่านไฟล์: ชื่อคล้าย + ชื่อที่จำไว้', () => {
  const F = globalThis.ScanFile, D = { A1: 'หมอนสุขภาพ Aaa Bbb Pillow', A2: 'แถม - หมอนสุขภาพ Aaa Bbb Pillow', B5: 'ผ้าห่ม Ccc Ddd 5 ฟุต', B6: 'ผ้าห่ม Ccc Ddd 6 ฟุต', C1: 'ท็อปเปอร์ Eee-Fff Ggg Topper' };
  it('แนะนำเฉพาะที่คล้ายจริง · ไซซ์คนละขนาดไม่แนะนำ · ไม่รู้ไซซ์ แนะนำทุกไซซ์ให้คนเลือก', () => {
    expect(F.near('หมอนสุขภาพ AAA Bbb Pillow', D)).toEqual(['A1', 'A2']); expect(F.near('ผ้าห่ม Ccc Ddd 6 ฟุต', D)).toEqual(['B6']); expect(F.near('ผ้าห่ม Ccc Ddd', D)).toEqual(['B5', 'B6']);
    expect(F.near('EEE THE 5 HHH III TOPPER ท็อปเปอร์', D)).toEqual([]); expect(F.near('', D)).toEqual([]);
  });
  it('ไซซ์ที่หัวหน้าเคยใส่ ไม่ถูกชื่อสั้นในไฟล์วันถัดไปทับ · ชื่อใหม่จริง ๆ ใช้ของไฟล์', () => {
    expect(F.better('ที่นอน E', 'ที่นอน E 6 ฟุต', '')).toBe('ที่นอน E 6 ฟุต'); expect(F.better('ที่นอน E รุ่นใหม่', 'ที่นอน E 6 ฟุต', '')).toBe('ที่นอน E รุ่นใหม่'); expect(F.better('ที่นอน E', 'ที่นอน E 6 ฟุต', 'ที่นอน E 5 ฟุต')).toBe('ที่นอน E 5 ฟุต'); expect(F.better('', 'ก', '')).toBe('ก');
    expect(F.better('แถม - หมอน B', 'หมอน B 5 ฟุต', '')).toBe('หมอน B 5 ฟุต'); expect(F.better('หมอน B', 'แถม - หมอน B', '')).toBe('หมอน B'); expect(F.better('แถม - หมอน C', 'หมอน B', '')).toBe('แถม - หมอน C');
  });
});

describe('ออเดอร์ที่ข้อมูลไม่ครบ พักไว้แก้ทีหลัง (หน้าวางไฟล์)', () => {
  const go = (rows, o) => read(rows, { hold: true, cars: R.CARS, ...o }), left = (r) => r.issues.filter((u) => !u.ok).map((u) => u.why);
  const B = (so, sku, qty, o) => row({ วันที่ส่ง: 46381, ขนส่ง: 'Business Idea', เลขออเดอร์: so, รหัสสินค้า: sku, จำนวน: qty, ชื่อสินค้า: 'ของ ' + sku, ...o });
  it('ติดแถวเดียว พักทั้งออเดอร์ ออเดอร์อื่นเข้าได้ · อ่านต่อได้จุดเดิม · แก้แล้วได้ใบครบ', () => {
    const r = go([K('T1', 'FRE9990000001', 1), K('T1', '', 2, { ชื่อสินค้า: 'หมอน ก' }), K('T2', 'FRE9990000001', 1, { เลขออเดอร์: 'SO-2' })]);
    expect(r.labels.map((l) => l.id)).toEqual(['T2']); expect(r.held).toHaveLength(1); expect(r.held[0]).toMatchObject({ car: 'KEX', so: 'SO-9001', day: '2026-12-25' });
    const a = R.again(r.held[0].hold, O); expect(a.labels).toEqual([]); expect(left(a)).toEqual(['ขาดรหัสสินค้า']); expect(a.issues[0].name).toBe('หมอน ก');
    const b = R.again(r.held[0].hold, { ...O, fix: { [a.issues[0].key]: { s: 'FRE9990000009' } } }); expect(left(b)).toEqual([]); expect(b.labels).toMatchObject([{ id: 'T1', so: 'SO-9001', multi: true, items: [{ s: 'FRE9990000001', q: 1 }, { s: 'FRE9990000009', q: 2 }] }]);
    expect(b.names).toEqual({ FRE9990000001: 'ของ FRE9990000001', FRE9990000009: 'หมอน ก' });
  });
  it('หลายกล่อง กล่องเดียวติด = พักทุกกล่อง ไม่งั้นน้องส่งไปไม่ครบ', () => {
    const r = go([B('SO-1', 'FRE9990000001', 1, { กล่องที่: 1 }), B('SO-1', 'FRE9990000002', '', { กล่องที่: 2 })]); expect(r.labels).toEqual([]);
    const a = R.again(r.held[0].hold, O), b = R.again(r.held[0].hold, { ...O, fix: { [a.issues[0].key]: { q: '3' } } }); expect(b.labels.map((l) => [l.id, l.lab, l.items])).toEqual([['SO-1', 'กล่อง 1/2', [{ s: 'FRE9990000001', q: 1 }]], ['SO-1#2', 'กล่อง 2/2', [{ s: 'FRE9990000002', q: 3 }]]]);
  });
  it('ที่แก้ไปแล้วบางจุดไม่ต้องแก้ซ้ำ · จุดที่เหลือยังถามอยู่ · บรรทัดที่ตัดออกไม่กลับมา', () => {
    const rows = [K('T1', '', '', { ชื่อสินค้า: 'หมอน ก' }), K('T1', '', 1, { ชื่อสินค้า: 'ถุงคลุมที่นอน' }), K('T1', 'FRE9990000001', 1), K('T1', '', 1, { ชื่อสินค้า: 'ไม่เอา' })];
    const r = go(rows, { fix: { '2.0': { s: 'FRE9990000005' }, '3.0': { sp: true }, '5.0': { off: true } } }), h = r.held[0].hold; expect(h.mx).toHaveLength(4);
    const a = R.again(h, O), w = a.issues.filter((u) => !u.ok); expect(w.map((u) => [u.need.q, u.s])).toEqual([[1, 'FRE9990000005']]);
    const b = R.again(h, { ...O, fix: { [w[0].key]: { q: '2' } } }); expect(left(b)).toEqual([]); expect(b.labels[0].items).toEqual([{ s: 'FRE9990000001', q: 1 }, { s: 'FRE9990000005', q: 2 }, { s: R.bareCode('ถุงคลุมที่นอน'), q: 1 }]);
  });
  it('รหัสพิมพ์ตก: ทั้งไฟล์เทียบได้ ออเดอร์เดียวเทียบเองไม่ได้ ต้องยังถามอยู่ · กดยืนยันแล้วผ่าน', () => {
    const r = go(Array.from({ length: 9 }, (_, i) => K('T' + i, 'FRE999000000' + i, 1, { เลขออเดอร์: 'SO-' + i })).concat([K('T9', 'FRE99900009', 1, { เลขออเดอร์: 'SO-9' })])); expect(r.held.map((h) => [h.so, h.hold.odd])).toEqual([['SO-9', ['FRE99900009']]]);
    const a = R.again(r.held[0].hold, O); expect(left(a)).toEqual(['รหัสไม่เหมือนตัวอื่น อาจพิมพ์ตก']); expect(R.again(r.held[0].hold, { ...O, fix: { [a.issues[0].key]: { s: 'FRE99900009', y: 'FRE99900009' } } }).labels[0].items).toEqual([{ s: 'FRE99900009', q: 1 }]);
  });
  it('หลายรหัสในบรรทัดเดียว ยังมีให้เลือกเหมือนเดิม · จำนวนอ่านไม่ออก บอกของเดิมในไฟล์', () => {
    const r = go([K('T1', '', 1, { ชื่อสินค้า: 'หมอน (FRE9990000001) (FRE9990000002)' }), K('T1', 'FRE9990000003', '2 โหล')]), a = R.again(r.held[0].hold, O);
    expect(a.issues[0].two).toEqual(['FRE9990000001', 'FRE9990000002']); expect(a.issues[0].name).toBe('หมอน'); expect(a.issues[1].raw).toBe('2 โหล');
  });
  it('Tracking ซ้ำสองออเดอร์ = ถามใหม่ทั้งคู่ · ขาด Tracking มีแค่เลขออเดอร์ก็พักได้ · ไม่มีทั้งสองเลข เข้าไม่ได้', () => {
    const r = go([K('T1', 'FRE9990000001', 1, { เลขออเดอร์: 'SO-1' }), K('T1', 'FRE9990000001', 1, { เลขออเดอร์: 'SO-2' }), K('', 'FRE9990000001', 1, { เลขออเดอร์: 'SO-3' }), K('', 'FRE9990000001', 1, { เลขออเดอร์: '' })]);
    expect(r.labels).toEqual([]); expect(r.held.map((h) => h.so)).toEqual(['SO-1', 'SO-2', 'SO-3']); r.held.forEach((h) => expect(left(R.again(h.hold, O))).toEqual(['ขาด Tracking']));
    expect(r.issues.filter((u) => !u.ok && !u.so && !u.t)).toHaveLength(1);
  });
  it('ยกเลิก / เลื่อน / เลขงาน / รถ / ของแถม ติดไปด้วย · ปิดโหมดพัก = เหมือนเดิมทุกอย่าง', () => {
    const v = row({ วันที่ส่ง: 46381, ขนส่ง: 'รถบริษัท', เลขออเดอร์: 'SO-7', รหัสสินค้า: 'LNO9990000001', จำนวน: 1, ชื่อสินค้า: 'ที่นอน ก 6 ฟุต', ชื่อรถ: 'คัน 1', สถานะ: 'เลื่อนส่ง', เลื่อนไปวันที่: 46383 }), g = row({ วันที่ส่ง: 46381, ขนส่ง: 'รถบริษัท', เลขออเดอร์: 'SO-7', จำนวน: 1, ชื่อสินค้า: 'หมอน', ประเภท: 'ของแถม', ชื่อรถ: 'คัน 1' });
    const r = go([v, g]); expect(r.held[0]).toMatchObject({ car: 'รถบริษัท', st: 'post', to: '2026-12-27', truck: 'คัน 1' }); const a = R.again(r.held[0].hold, O), b = R.again(r.held[0].hold, { ...O, fix: { [a.issues[0].key]: { s: 'FRE9990000001' } } });
    expect(b.labels.map((l) => [l.id, l.truck, l.st])).toEqual([['SO-7#T1', 'คัน 1', 'post'], ['SO-7#TG', 'คัน 1', 'post']]); expect(read([v, g], { cars: R.CARS }).held).toEqual([]);
  });
});
