/** public/team/scan/scan-pick.js — กติกาใบหยิบของ · ชื่อสินค้าเลียนแบบที่เจอใน tem จริง รหัสแต่งขึ้นทั้งหมด */
import { describe, it, expect } from 'vitest';
globalThis.window = globalThis;
await import('../../public/wms-pick.js'); await import('../../public/team/scan/scan-core.js'); await import('../../public/team/scan/scan-pick.js');

const C = globalThis.ScanCore, P = globalThis.ScanPick, T = '2026-12-25';
const NAMES = { BED6: 'ที่นอน ตัวอย่าง 6 ฟุต', BED5: 'ตัวอย่าง Bliss Mattress 5 ฟุต', BED: 'ตัวอย่าง Lite Mattress', TOP: 'ท็อปเปอร์ ตัวอย่าง 5 ฟุต', GEN: 'ตัวอย่าง Gen 4', FRE1: 'แถม - หมอน ตัวอย่าง', FRE2: 'Polyester B', LNO1: 'หมอนข้าง ตัวอย่าง Pillow', LNO2: 'ผ้ารองกันเปื้อนที่นอน ตัวอย่าง Mattress Protector 6 ฟุต', LEG1: 'เก้าอี้ ตัวอย่าง', LEG2: 'ล้อสำหรับโต๊ะปรับระดับ ตัวอย่าง', SOF: 'โซฟาเบด ตัวอย่าง Sofa Bed 3 ฟุต' };
const L = (id, items, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: T, items: Object.entries(items).map(([s, q]) => ({ s, q })), ...o });
const make = (labels) => C.create({ products: Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, { n }])), labels });
const all = { day: T, today: T };

describe('ที่นอน หรือ ของชิ้นเล็ก', () => {
  it('ดูจากชื่อและรหัส FRE · ผ้ารองที่นอนไม่ใช่ที่นอน ล้อโต๊ะไม่ใช่โต๊ะ · ชื่อไม่บอก = ใบที่นอนไว้ก่อนแล้วถาม', () => {
    const k = (s) => { const r = P.kindOf(s, NAMES[s]); return r.k + (r.sure ? '' : '?'); };
    expect(Object.fromEntries(Object.keys(NAMES).map((s) => [s, k(s)]))).toEqual({ BED6: 'big', BED5: 'big', BED: 'big', TOP: 'big', GEN: 'big?', FRE1: 'small', FRE2: 'small', LNO1: 'small', LNO2: 'small', LEG1: 'big', LEG2: 'small', SOF: 'big' });
    expect(P.kindOf('ABC', '')).toEqual({ k: 'big', sure: false });
  });
  it('ของพิเศษไม่มีรหัส อยู่ใบของชิ้นเล็กเสมอ ไม่ต้องถาม', () => { expect(P.kindOf('NOSKU-ABC', 'ส่งเครื่องรูดบัตร')).toEqual({ k: 'small', sure: true }); });
  it('หัวหน้าเลือกเองชนะทุกกฎ', () => { expect(P.kindOf('GEN', NAMES.GEN, 'small')).toEqual({ k: 'small', sure: true }); expect(P.kindOf('FRE1', NAMES.FRE1, 'big')).toEqual({ k: 'big', sure: true }); });
});

describe('ยังต้องหยิบอะไร', () => {
  const one = (o) => C.mk(L('A', { BED6: 1, FRE1: 3 }, o)), f = (u) => P.open(u).map((i) => i.s + i.q).join(' '), z = (u) => P.spare(u).map((i) => i.s + i.q).join(' ');
  it('ออกใบแล้วไม่ขึ้นซ้ำ · ยิงลงกล่องแล้วไม่ต้องหยิบ · ตรวจจบ / ยกเลิก / เลื่อนไม่ต้องหยิบ', () => {
    expect(f(one())).toBe('BED61 FRE13'); expect(f(one({ pk: { FRE1: 3 } }))).toBe('BED61'); expect(f(one({ pk: { FRE1: 1 }, got: { BED6: 1, FRE1: 1 } }))).toBe('FRE12'); expect(f(one({ got: { FRE1: 2 } }))).toBe('BED61 FRE11');
    ['done', 'cancel', 'post'].forEach((st) => expect(f(one({ st }))).toBe('')); expect(f(one({ st: 'hold' }))).toBe('BED61 FRE13');
  });
  it('ของเปลี่ยนหลังออกใบ = หยิบเพิ่มเฉพาะที่ขาด คืนเฉพาะที่เกิน · ยกเลิก = คืนทั้งใบ · ตรวจจบแล้วไม่ถามคืน', () => {
    const pk = { BED6: 1, FRE1: 1, LNO1: 2 }; expect(f(one({ pk }))).toBe('FRE12'); expect(z(one({ pk }))).toBe('LNO12'); expect(z(one({ pk, st: 'cancel' }))).toBe('BED61 FRE11 LNO12'); expect(z(one({ pk, st: 'done' }))).toBe(''); expect(z(one())).toBe('');
  });
  it('ของเกินรวมตามสินค้า บอกว่ามาจากใบไหน พร้อมก้อนที่ส่งไปจดว่าคืนแล้ว', () => {
    const db = make([L('A', { FRE1: 2 }, { st: 'cancel', pk: { FRE1: 2 } }), L('B', { FRE1: 1 }, { pk: { FRE1: 2 } }), L('C', { FRE1: 1 }, { pk: { FRE1: 1 } })]);
    expect(P.spares(db)).toEqual([{ s: 'FRE1', q: 3, why: [{ id: 'A', st: 'cancel', q: 2 }, { id: 'B', st: 'chg', q: 1 }], labs: { A: { FRE1: 2 }, B: { FRE1: 1 } } }]);
  });
});

describe('เลือกงานและแบ่งใบ', () => {
  const db = make([L('K1', { BED6: 1, FRE1: 2 }), L('K2', { FRE1: 1, LNO1: 1 }, { day: '2026-12-24' }), L('B1', { FRE1: 4 }, { car: 'Best' }), L('N1', { BED5: 1 }, { day: '2026-12-26' }), L('D1', { FRE1: 5 }, { st: 'done', at: T + 'T03:00:00Z' }),
    L('V1', { BED6: 1 }, { car: 'รถบริษัท', truck: 'คัน 10' }), L('V2', { BED5: 2, FRE2: 1 }, { car: 'รถบริษัท', truck: 'คัน 2' }), L('X1', { BED6: 9 }, { st: 'cancel' })]);
  const cars = ['Best', 'KEX', 'รถบริษัท'], ids = (l) => l.map((x) => x.u.id).join(' ');
  it('วันนี้รวมของค้าง วันถัดไปแยก · เลือกขนส่ง เลือกคัน เว้นออเดอร์ · ทั้งวัน = รวมที่ตรวจแล้ว', () => {
    expect(P.days(db, T)).toEqual([T, '2026-12-26']); expect(ids(P.scope(db, all))).toBe('K1 K2 B1 V1 V2'); expect(ids(P.scope(db, { ...all, day: '2026-12-26' }))).toBe('N1');
    expect(ids(P.scope(db, { ...all, cars: ['KEX', 'Best'] }))).toBe('K1 K2 B1'); expect(ids(P.scope(db, { ...all, trucks: ['คัน 2'] }))).toBe('K1 K2 B1 V2'); expect(ids(P.scope(db, { ...all, skip: new Set(['SO-K1']) }))).toBe('K2 B1 V1 V2');
    expect(ids(P.scope(db, { ...all, all: true }))).toBe('K1 K2 B1 D1 V1 V2');
  });
  it('รวมใบเดียวบอกยอดแยกขนส่ง · แยกขนส่งเรียงตามรถที่มาก่อน · แยกทีละคัน คัน 2 มาก่อนคัน 10', () => {
    const l = P.scope(db, all), t = P.tally(db, l, 'small'); expect(t).toMatchObject({ q: 9, n: 4, by: { KEX: 4, Best: 4, รถบริษัท: 1 } }); expect(t.rows.find((r) => r.s === 'FRE1')).toEqual({ s: 'FRE1', q: 7, by: { KEX: 3, Best: 4 } });
    const s = (k, m) => P.split(db, l, k, m, cars, T);
    expect(s('small', 'one')).toEqual([{ kind: 'small', x: { cars, trucks: ['คัน 2'], day: T }, labs: { K1: { FRE1: 2 }, K2: { FRE1: 1, LNO1: 1 }, B1: { FRE1: 4 }, V2: { FRE2: 1 } } }]);
    expect(s('big', 'car').map((x) => [x.x.cars, Object.keys(x.labs)])).toEqual([[['KEX'], ['K1']], [['รถบริษัท'], ['V1', 'V2']]]);
    expect(s('big', 'van').map((x) => [x.x.cars[0], x.x.trucks, Object.keys(x.labs)])).toEqual([['KEX', [], ['K1']], ['รถบริษัท', ['คัน 2'], ['V2']], ['รถบริษัท', ['คัน 10'], ['V1']]]);
  });
  it('แบ่งแบบไหน ยอดรวมทุกใบเท่ากันเสมอ ไม่มีชิ้นไหนหายหรือซ้ำ · สองชุดรวมกัน = ของทั้งหมด', () => {
    let z = 7; const R = (n) => Math.floor((z = (z * 1103515245 + 12345) % 2147483648) / 2147483648 * n), S = Object.keys(NAMES);
    for (let t = 0; t < 150; t++) {
      const d = make(Array.from({ length: 1 + R(30) }, (_, i) => { const it = {}; for (let j = 0; j <= R(4); j++) it[S[R(S.length)]] = 1 + R(4); const pk = {}; Object.keys(it).forEach((s) => { if (!R(3)) pk[s] = 1 + R(it[s]); }); return L('U' + i, it, { car: cars[R(3)], truck: R(2) ? 'คัน ' + R(12) : '', pk: Object.keys(pk).length ? pk : null, st: ['wait', 'wait', 'wait', 'hold', 'done', 'cancel'][R(6)] }); }));
      const l = P.scope(d, all), want = l.reduce((a, x) => a + x.items.reduce((b, i) => b + i.q, 0), 0), sum = (sh) => sh.reduce((a, x) => a + P.sumOf(P.rowsOf(d, x)), 0);
      ['one', 'car', 'van'].forEach((m) => expect(sum(P.split(d, l, 'big', m, cars, T)) + sum(P.split(d, l, 'small', m, cars, T))).toBe(want));
      ['big', 'small'].forEach((k) => { const y = P.tally(d, l, k), lay = P.layout(d, y.rows, k); expect(lay.reduce((a, q) => a + q.q, 0)).toBe(y.q); expect(lay.flatMap((q) => q.cats.flatMap((c) => c.sizes.flatMap((g) => g.rows))).length).toBe(y.rows.length); });
    }
  });
});

describe('ลำดับบนใบ', () => {
  const db = make([]), row = (s, q) => ({ s, q, by: { KEX: q } }), show = (k, l) => P.layout(db, l.map((x) => row(...x)), k).map((z) => [z.zone, ...z.cats.map((c) => c.t + ': ' + c.sizes.map((g) => (g.t ? g.t + ' ' : '') + g.rows.map((r) => r.s).join(',')).join(' | '))]);
  it('ที่นอนซอยตามไซซ์ใหญ่ไปเล็ก ไม่รู้ไซซ์อยู่ท้าย · ท็อปเปอร์แยกหมวด · ไม่มีอีโมจิบนใบ', () => {
    expect(show('big', [['BED5', 1], ['BED6', 2], ['BED', 1], ['TOP', 1], ['LEG1', 1], ['GEN', 4], ['SOF', 1]])).toEqual([['', 'ท๊อปเปอร์: 5 ฟุต TOP', 'ที่นอน: 6 ฟุต BED6 | 5 ฟุต BED5 | ไม่ระบุไซซ์ GEN,BED', 'เก้าอี้: LEG1', 'โซฟา: SOF']]);
  });
  it('ของชิ้นเล็กแยกโซน FRE · มีโซนเดียวไม่ต้องขึ้นหัวโซน', () => {
    expect(show('small', [['FRE1', 1], ['FRE2', 9], ['LNO1', 2], ['LNO2', 1]])).toEqual([['โซน FRE', 'หมอน: FRE1', 'อื่น ๆ: FRE2'], ['นอกโซน FRE', 'ผ้ารองกันเปื้อน: LNO2', 'หมอน: LNO1']]);
    expect(show('small', [['LNO1', 2]])).toEqual([['', 'หมอน: LNO1']]);
  });
});
