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
  const plan = (d, l, k, by, o) => P.plan(d, l, k, { by, cars, day: T, ...o });
  it('รวมใบเดียวบอกยอดแยกขนส่ง · แยกขนส่งเรียงตามรถที่มาก่อน · แยกทีละคัน คัน 2 มาก่อนคัน 10', () => {
    const l = P.scope(db, all), t = P.tally(db, l, 'small'); expect(t).toMatchObject({ q: 9, n: 4, by: { KEX: 4, Best: 4, รถบริษัท: 1 } }); expect(t.rows.find((r) => r.s === 'FRE1')).toEqual({ s: 'FRE1', q: 7, by: { KEX: 3, Best: 4 } });
    const s = (k, m) => plan(db, l, k, m);
    expect(s('small', 'one')).toEqual([{ kind: 'small', x: { cars, trucks: ['คัน 2'], day: T, g: 'ของชิ้นเล็ก' }, labs: { K1: { FRE1: 2 }, K2: { FRE1: 1, LNO1: 1 }, B1: { FRE1: 4 }, V2: { FRE2: 1 } } }]);
    expect(s('big', 'car').map((x) => [x.x.cars, Object.keys(x.labs)])).toEqual([[['KEX'], ['K1']], [['รถบริษัท'], ['V1', 'V2']]]);
    expect(s('big', 'van').map((x) => [x.x.cars[0], x.x.trucks, Object.keys(x.labs)])).toEqual([['KEX', [], ['K1']], ['รถบริษัท', ['คัน 2'], ['V2']], ['รถบริษัท', ['คัน 10'], ['V1']]]);
  });
  it.each([7, 1234, 98765])('แบ่งแบบไหน ยอดรวมทุกใบเท่ากันเสมอ ไม่มีชิ้นไหนหายหรือซ้ำ · สองชุดรวมกัน = ของทั้งหมด (สุ่มชุด %i)', (seed) => {
    let z = seed; const R = (n) => Math.floor((z = (z * 1103515245 + 12345) % 2147483648) / 2147483648 * n), S = Object.keys(NAMES), wrong = [], ok = (v, why) => { if (!v) wrong.push(why); };      /* รวมที่ผิดไว้แล้วค่อย expect ทีเดียว เรียก expect เป็นแสนครั้งช้า */
    for (let t = 0; t < 50; t++) {
      const d = make(Array.from({ length: 1 + R(30) }, (_, i) => { const it = {}; for (let j = 0; j <= R(4); j++) it[S[R(S.length)]] = 1 + R(4); const pk = {}; Object.keys(it).forEach((s) => { if (!R(3)) pk[s] = 1 + R(it[s]); }); return L('U' + i, it, { car: cars[R(3)], truck: R(2) ? 'คัน ' + R(12) : '', pk: Object.keys(pk).length ? pk : null, st: ['wait', 'wait', 'wait', 'hold', 'done', 'cancel'][R(6)] }); }));
      const l = P.scope(d, all), want = l.reduce((a, x) => a + x.items.reduce((b, i) => b + i.q, 0), 0), sum = (sh) => sh.reduce((a, x) => a + P.sumOf(P.rowsOf(d, x)), 0);
      ['one', 'car', 'van'].forEach((m) => [0, 1, 4, 12].forEach((max) => [true, false].forEach((part) => {
        const big = plan(d, l, 'big', m, { part, max }), small = plan(d, l, 'small', m, { part, max }); ok(sum(big) + sum(small) === want, [t, m, max, part, 'ยอดรวม']);
        [big, small].forEach((sh, i) => { const ids = sh.flatMap((x) => Object.keys(x.labs)); ok(new Set(ids).size === ids.length, [t, m, max, part, 'ใบซ้ำ']); if (max) sh.forEach((x) => { const n = Object.keys(x.labs).length; ok(n === 1 || (i ? n : P.sumOf(P.rowsOf(d, x))) <= max, [t, m, max, part, 'เกินที่ตั้ง']); }); if (m !== 'one') sh.forEach((x) => ok(x.x.cars.length === 1, [t, m, 'ปนขนส่ง'])); });
      })));
      ['big', 'small'].forEach((k) => { const y = P.tally(d, l, k), lay = P.layout(d, y.rows, k); ok(lay.reduce((a, q) => a + q.q, 0) === y.q && lay.flatMap((q) => q.cats.flatMap((c) => c.sizes.flatMap((g) => g.rows))).length === y.rows.length, [t, k, 'จัดหน้า']); });
    }
    expect(wrong).toEqual([]);
  });
});

describe('ใบหยิบย่อย', () => {
  const cars = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'], N = { ...NAMES, BED6B: 'ที่นอน อีกรุ่น 6 ฟุต', B35: 'ที่นอน ตัวอย่าง 3.5 ฟุต' };
  const mk = (l) => C.create({ products: Object.fromEntries(Object.entries(N).map(([k, n]) => [k, { n }])), labels: l }), go = (d, k, o) => P.plan(d, P.scope(d, { ...all, cars: o.only }), k, { by: 'one', part: true, max: 0, cars, day: T, ...o }).map((s) => [s.x.g, s.x.cars.join('+'), Object.keys(s.labs).join(' ')]);
  it('ที่นอนแยกไซซ์ใหญ่ไปเล็ก ของไม่มีไซซ์อยู่ท้าย · ใบปะหน้าที่มีหลายไซซ์อยู่ใบหยิบของตัวเอง ไม่ถูกผ่า', () => {
    const d = mk([L('A', { B35: 1 }), L('B', { BED6: 1 }), L('C', { BED5: 1, BED6: 1 }), L('D', { LEG1: 2 }), L('E', { BED: 1 }), L('F', { TOP: 1 }), L('G', { BED6B: 1, FRE1: 2 })]);
    expect(go(d, 'big', {})).toEqual([['ที่นอน 6 ฟุต', 'KEX', 'B G'], ['ที่นอน 5 ฟุต', 'KEX', 'F'], ['ที่นอน 3.5 ฟุต', 'KEX', 'A'], ['ที่นอน ไม่ระบุไซซ์', 'KEX', 'E'], ['โต๊ะ เก้าอี้ ของใหญ่', 'KEX', 'D'], ['ที่นอน หลายไซซ์ในใบเดียว', 'KEX', 'C']]);
    expect(go(d, 'big', { part: false })).toHaveLength(1);
  });
  it('ของชิ้นเล็กแยกกล่องละชิ้นกับหลายชิ้น · ของแถมที่ไปกับที่นอนนับเป็นหลายชิ้น', () => {
    const d = mk([L('A', { FRE1: 1 }), L('B', { FRE1: 2 }), L('C', { LNO1: 1 }), L('D', { BED6: 1, FRE1: 1 })]);
    expect(go(d, 'small', {})).toEqual([['ของชิ้นเล็ก กล่องละชิ้น', 'KEX', 'A C'], ['ของชิ้นเล็ก หลายชิ้นต่อกล่อง', 'KEX', 'B D']]);
  });
  it('เลือกขนส่งเองได้หลายเจ้า ได้เฉพาะที่เลือก · รวมใบเดียวกัน หรือแยกใบตามขนส่ง', () => {
    const d = mk([L('A', { BED6: 1 }), L('B', { BED6: 1 }, { car: 'Best' }), L('C', { BED6: 1 }, { car: 'รถบริษัท', truck: 'คัน 1' })]);
    expect(go(d, 'big', { only: ['KEX', 'Best'] })).toEqual([['ที่นอน 6 ฟุต', 'KEX+Best', 'A B']]); expect(go(d, 'big', { only: ['Best', 'รถบริษัท'], by: 'car' })).toEqual([['ที่นอน 6 ฟุต', 'Best', 'B'], ['ที่นอน 6 ฟุต', 'รถบริษัท', 'C']]);
  });
  it('ใบละไม่เกินที่กำหนด: รุ่นเดียวกันอยู่ใบเดียวกันก่อน · ที่นอนนับชิ้น ของเล็กนับกล่อง', () => {
    const d = mk([L('A', { BED6: 1 }), L('B', { BED6B: 1 }), L('C', { BED6: 1 }, { car: 'Best' }), L('D', { BED6B: 1 }), L('E', { BED6: 1 }), L('F', { BED6: 5 }, { car: 'รถบริษัท' })]);
    expect(go(d, 'big', { max: 3 }).map((x) => x[2])).toEqual(['A E C', 'F', 'B D']);
    const s = mk(['A', 'B', 'C'].map((i) => L(i, { FRE1: 9 }))); expect(go(s, 'small', { max: 2 }).map((x) => x[2])).toEqual(['A B', 'C']);
  });
  it('เลขใบหยิบอ่านกลับได้ตรงใบ · ไม่มีใบนี้ = null · ไม่ใช่เลขใบหยิบ = undefined', () => {
    const l = [{ id: 'x', day: '2027-01-04', no: 2 }, { id: 'y', day: '2027-01-03', no: 2 }, { id: 'z', day: '2027-01-04', no: 104 }], id = (c) => { const p = P.seek(l, c); return p ? p.id : p; };
    expect(l.map(P.num)).toEqual(['PK0401-02', 'PK0301-02', 'PK0401-104']); expect(l.map((p) => id(P.num(p)))).toEqual(['x', 'y', 'z']); expect(id('pk040102')).toBe('x'); expect(id('PK0401-03')).toBe(null); expect(id('SO-12345')).toBe(undefined); expect(P.num({ no: 0, day: T })).toBe('');
  });
  it('ยิงเลขใบหยิบที่โต๊ะตรวจ บอกว่าไปจุดพิมพ์ ไม่จดว่าเป็นของไม่รู้จัก', () => {
    const d = mk([L('A', { FRE1: 1 })]), st = C.station('s1', 'โต๊ะ 1'), r = C.scan(d, st, 'PK0401-02', Date.now()); expect(r.view).toMatchObject({ t: 'นี่คือเลขใบหยิบ' }); expect(r.sound).toBe('warn'); expect(d.ev).toEqual([]);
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
