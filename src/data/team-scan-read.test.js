/** public/team/scan/scan-read.js — ไฟล์ออเดอร์ → ใบ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-read.js';

const R = globalThis.ScanRead, O = { today: '2026-12-25', cars: ['KEX'] };
const H = R.HEAD;
const row = (o) => H.map((h) => (o[h] === undefined ? '' : o[h]));
const K = (trk, sku, qty, o) => row({ วันที่ส่ง: 46381, ขนส่ง: 'KEX', เลขออเดอร์: 'SO-9001', Tracking: trk, รหัสสินค้า: sku, จำนวน: qty, ชื่อสินค้า: 'ของ ' + sku, ...o });
const read = (rows, o) => R.read([H, ...rows], { ...O, ...o });

describe('แบบฟอร์มของเรา', () => {
  it('ใบเดียวหลายแถว = รวมเป็นใบเดียว เรียงตามรหัส รวมรหัสซ้ำ', () => {
    const r = read([K('TEST0001', 'FRE2', 2), K('test0001 ', 'BED1', 1), K('TEST0001', 'FRE2', '1'), K('TEST0002', 'BED1', 1, { เลขออเดอร์: 'so-9002' })]);
    expect(r.labels).toEqual([{ id: 'TEST0001', code: 'TEST0001', so: 'SO-9001', car: 'KEX', lab: '', truck: '', day: '2026-12-25', items: [{ s: 'BED1', q: 1 }, { s: 'FRE2', q: 3 }], multi: false, st: 'wait', to: '', note: '' },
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

it('ไฟล์ผิด / ว่าง บอกเป็นไทย', () => {
  expect(R.read([['ก', 'ข']], O).err).toMatch(/หัวตาราง/); expect(R.read([], O).err).toMatch(/หัวตาราง/); expect(R.read([H], O).err).toMatch(/ว่าง/);
});
it('วางจาก Excel: ช่องที่มีขึ้นบรรทัดใหม่ / เครื่องหมายคำพูด', () => {
  expect(R.paste('a\tb\r\n"x\ny"\t"พูดว่า ""ฮัลโหล"""\r\n\r\n')).toEqual([['a', 'b'], ['x\ny', 'พูดว่า "ฮัลโหล"']]);
});
