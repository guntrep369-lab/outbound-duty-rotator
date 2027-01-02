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

describe('หมวดสินค้าจากชื่อ', () => {
  const k = (l) => l.map((n) => P.catOf(n).k);
  it('คำแรกของชื่อบอกชนิด แม้ชื่อมีคำของหมวดอื่นปนอยู่', () => {
    expect(k(['ที่นอน ตัวอย่าง พร้อมหมอน 6FT', 'ที่นอนสัตว์ ตัวอย่าง M', 'ที่นอนสุนัข ตัวอย่าง', 'ท็อปเปอร์ ตัวอย่าง วางบนที่นอน 5FT', 'ท๊อปเปอร์ ตัวอย่าง 3.5FT', 'เตียงปรับระดับไฟฟ้า ตัวอย่าง พร้อมที่นอน', 'หัวเตียง ตัวอย่าง 6FT', 'โต๊ะปรับระดับ ตัวอย่าง 120x60CM', 'ท็อปโต๊ะ ตัวอย่าง', 'ขาโต๊ะ ตัวอย่าง', 'เก้าอี้ ตัวอย่าง พร้อมหมอนรองคอ', 'โซฟา ตัวอย่าง'])).toEqual(['mat', 'pet', 'pet', 'top', 'top', 'bed', 'bed', 'desk', 'desk', 'desk', 'chair', 'chair']);
    expect(k(['หมอนสุขภาพ ตัวอย่าง', 'หมอนยางพาราเพื่อสุขภาพ ตัวอย่าง', 'หมอนเทคโนโลยี ตัวอย่าง', 'หมอนหนุน ตัวอย่าง', 'หมอนข้าง ตัวอย่าง', 'หมอนเด็ก ตัวอย่าง', 'หมอน ตัวอย่าง B', 'เบาะรองนั่ง ตัวอย่าง', 'หมอนรองหลัง ตัวอย่าง', 'หมอนพิงหลัง ตัวอย่าง', 'หมอนรองเท้า ตัวอย่าง'])).toEqual(['care', 'care', 'care', 'pil', 'pil', 'pil', 'pil', 'seat', 'seat', 'seat', 'seat']);
  });
  it('ผ้าหุ้มที่นอน ปลอกหมอน ล้อโต๊ะ เครื่องนวด ไม่ใช่ที่นอน หมอน หรือโต๊ะ', () => {
    expect(k(['ผ้าหุ้มที่นอน ตัวอย่าง 6FT', 'ผ้าปูที่นอน ตัวอย่าง', 'ถุงพลาสติกคลุมที่นอน ตัวอย่าง', 'ผ้ารองกันเปื้อนที่นอน ตัวอย่าง 5FT', 'ปลอกหมอน ตัวอย่าง', 'ปลอกหมอนข้าง ตัวอย่าง', 'ปลอกผ้านวม ตัวอย่าง', 'ผ้าห่ม ตัวอย่าง', 'ชุดเครื่องนอน ผ้าปู ปลอกหมอน ตัวอย่าง'])).toEqual(['cov', 'cov', 'cov', 'pro', 'case', 'case', 'duv', 'duv', 'set']);
    expect(k(['เบาะนวดไฟฟ้า ตัวอย่าง', 'หมอนนวด ตัวอย่าง', 'ปืนนวด ตัวอย่าง', 'รองเท้าบูทนวด ตัวอย่าง', 'แขนจับจอ ตัวอย่าง หนีบโต๊ะ', 'ที่วางโน้ตบุ๊ก ตัวอย่าง', 'ที่วางโน้ตบุ๊ค ตัวอย่าง', 'ล้อสำหรับโต๊ะปรับระดับ', 'แผ่นกันรอยโต๊ะ ตัวอย่าง', 'แผงตั้งโต๊ะ ตัวอย่าง', 'กล่องของขวัญ ตัวอย่าง', ''])).toEqual(['mas', 'mas', 'mas', 'mas', 'arm', 'arm', 'arm', 'etc', 'etc', 'etc', 'etc', 'etc']);
  });
  it('คำนำหน้า แถม / Reward / co-promotion / set พร้อมหมอน ไม่นับเป็นชนิดของ · ชื่ออังกฤษล้วนก็อ่านได้', () => {
    expect(k(['แถม - หมอนหนุน ตัวอย่าง', 'แถม-ผ้ารองกันเปื้อน ตัวอย่าง', 'Reward - เก้าอี้ ตัวอย่าง', 'co-promotion ร้านสมมติ - แถม-ปลอกหมอน ตัวอย่าง', 'set พร้อมหมอน - ที่นอน ตัวอย่าง 5FT'])).toEqual(['pil', 'pro', 'chair', 'case', 'mat']);
    expect(k(['Sample Mattress 5FT', 'Sample Topper 6FT', 'Sample Guard Protector', 'Sample Massage Boots', 'Sample Massage Chair', 'Sample Seat Cushion', 'Sample Monitor Arm', 'Sample Pillow Case', 'Sample Desk'])).toEqual(['mat', 'top', 'pro', 'mas', 'chair', 'seat', 'arm', 'case', 'desk']);
  });
  it('ไซซ์นับเฉพาะที่นอนกับท็อปเปอร์ · รหัสหมวดเดิมต้องอยู่ครบ เพราะเก็บไว้ในกลยุทธ์แล้ว', () => {
    expect(['ที่นอน ตัวอย่าง 3.5FT', 'ที่นอน ตัวอย่าง 6 ฟุต', 'ที่นอน ตัวอย่าง', 'ผ้าปูที่นอน ตัวอย่าง 6FT'].map((n) => P.catOf(n).z)).toEqual([3.5, 6, null, null]);
    expect(P.CATS.map((c) => c[0])).toEqual(['mat', 'top', 'pet', 'bed', 'desk', 'chair', 'care', 'seat', 'pil', 'set', 'case', 'duv', 'pro', 'cov', 'mas', 'arm', 'etc']);
  });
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

describe('เลือกงาน', () => {
  const db = make([L('K1', { BED6: 1, FRE1: 2 }), L('K2', { FRE1: 1, LNO1: 1 }, { day: '2026-12-24' }), L('B1', { FRE1: 4 }, { car: 'Best' }), L('N1', { BED5: 1 }, { day: '2026-12-26' }), L('D1', { FRE1: 5 }, { st: 'done', at: T + 'T03:00:00Z' }),
    L('V1', { BED6: 1 }, { car: 'รถบริษัท', truck: 'คัน 10' }), L('V2', { BED5: 2, FRE2: 1 }, { car: 'รถบริษัท', truck: 'คัน 2' }), L('X1', { BED6: 9 }, { st: 'cancel' })]);
  const ids = (l) => l.map((x) => x.u.id).join(' ');
  it('วันนี้รวมของค้าง วันถัดไปแยก · เลือกขนส่ง เลือกคัน · ทั้งวัน = รวมที่ตรวจแล้ว', () => {
    expect(P.days(db, T)).toEqual([T, '2026-12-26']); expect(ids(P.scope(db, all))).toBe('K1 K2 B1 V1 V2'); expect(ids(P.scope(db, { ...all, day: '2026-12-26' }))).toBe('N1');
    expect(ids(P.scope(db, { ...all, cars: ['KEX', 'Best'] }))).toBe('K1 K2 B1'); expect(ids(P.scope(db, { ...all, trucks: ['คัน 2'] }))).toBe('K1 K2 B1 V2');
    expect(ids(P.scope(db, { ...all, all: true }))).toBe('K1 K2 B1 D1 V1 V2');
  });
  it('ยอดรวมทั้งวันบอกแยกขนส่ง · ของเล็กหรือของใหญ่อย่างเดียวก็ได้ (ใบแบบเดิม)', () => {
    const l = P.scope(db, all), t = P.tally(db, l, 'mix'); expect(t).toMatchObject({ q: 13, n: 5, by: { KEX: 5, Best: 4, รถบริษัท: 4 } }); expect(t.rows.find((r) => r.s === 'FRE1')).toEqual({ s: 'FRE1', q: 7, by: { KEX: 3, Best: 4 } });
    expect([P.tally(db, l, 'small').q, P.tally(db, l, 'big').q]).toEqual([9, 4]);
  });
});

describe('เลขใบหยิบ', () => {
  it('เลขใบหยิบอ่านกลับได้ตรงใบ · ไม่มีใบนี้ = null · ไม่ใช่เลขใบหยิบ = undefined', () => {
    const l = [{ id: 'x', day: '2027-01-04', no: 2 }, { id: 'y', day: '2027-01-03', no: 2 }, { id: 'z', day: '2027-01-04', no: 104 }], id = (c) => { const p = P.seek(l, c); return p ? p.id : p; };
    expect(l.map(P.num)).toEqual(['PK0401-02', 'PK0301-02', 'PK0401-104']); expect(l.map((p) => id(P.num(p)))).toEqual(['x', 'y', 'z']); expect(id('pk040102')).toBe('x'); expect(id('PK0401-03')).toBe(null); expect(id('SO-12345')).toBe(undefined); expect(P.num({ no: 0, day: T })).toBe('');
  });
  it('ยิงเลขใบหยิบที่โต๊ะตรวจ บอกว่าไปจุดพิมพ์ ไม่จดว่าเป็นของไม่รู้จัก', () => {
    const d = make([L('A', { FRE1: 1 })]), st = C.station('s1', 'โต๊ะ 1'), r = C.scan(d, st, 'PK0401-02', Date.now()); expect(r.view).toMatchObject({ t: 'นี่คือเลขใบหยิบ' }); expect(r.sound).toBe('warn'); expect(d.ev).toEqual([]);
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
  it('ใบแบบใหม่ (mix): หมวดเรียงของใหญ่ก่อน ที่นอนซอยไซซ์ · โซน FRE อยู่ท้าย · ของเบิกจาก QA / Return อยู่บนสุด', () => {
    expect(show('mix', [['LNO1', 1], ['BED5', 1], ['BED6', 2], ['TOP', 1], ['LEG2', 1], ['LNO2', 3]])).toEqual([['', 'ที่นอน: 6 ฟุต BED6 | 5 ฟุต BED5', 'ท็อปเปอร์: 5 ฟุต TOP', 'หมอนหนุน หมอนข้าง: LNO1', 'ผ้ารองกันเปื้อน: LNO2', 'อื่น ๆ: LEG2']]);
    expect(show('mix', [['FRE1', 1], ['BED6', 1], ['BED5#QA', 1]])).toEqual([['เบิกจาก QA', 'ที่นอน: 5 ฟุต BED5#QA'], ['ของปกติ', 'ที่นอน: 6 ฟุต BED6'], ['โซน FRE', 'หมอนหนุน หมอนข้าง: FRE1']]);
  });
});
