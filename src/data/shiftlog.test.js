/**
 * public/team/shiftlog/shiftlog.js — สมุดกะ
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const win = {};
new Function('window', read('wms-pick.js'))(win);
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/shiftlog/shiftlog.js'))(win);
const L = win.ShiftLog;

// คาบที่เริ่ม 13 ธ.ค. กะที่ 2 เปลี่ยนจากกะบ่ายเป็นกะสาย 10:00-19:00 (ทำงานทับกับกะเช้า 10:00–16:00)
const LATE = [{
  from: '2026-12-13',
  shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } },
}];

describe('กะของเวลาที่บันทึก', () => {
  const at = (h, m = 0) => L.shiftAt(new Date(2026, 9, 24, h, m));

  it('07:00–15:59 เป็นกะเช้า 16:00 ขึ้นไปเป็นกะบ่าย', () => {
    expect(at(7)).toEqual({ date: '2026-10-24', shift: 'morning' });
    expect(at(15, 59)).toEqual({ date: '2026-10-24', shift: 'morning' });
    expect(at(16)).toEqual({ date: '2026-10-24', shift: 'evening' });
    expect(at(23, 59)).toEqual({ date: '2026-10-24', shift: 'evening' });
  });

  it('หลังเที่ยงคืนก่อน 7 โมง ยังเป็นกะบ่ายของเมื่อวาน — ข้ามเดือนก็ถูก', () => {
    expect(at(0, 30)).toEqual({ date: '2026-10-23', shift: 'evening' });
    expect(L.shiftAt(new Date(2026, 10, 1, 1))).toEqual({ date: '2026-10-31', shift: 'evening' });
  });

  it('วันที่แบบไทย', () => {
    expect(L.dayText('2026-10-24')).toBe('ส. 24 ต.ค. 2569');
  });

  it('ค้างมากี่วัน — ข้ามเดือนก็นับถูก', () => {
    expect(L.age({ date: '2026-10-24' }, '2026-10-24')).toBe(0);
    expect(L.age({ date: '2026-10-30' }, '2026-11-02')).toBe(3);
  });
});

describe('รหัสรายการ', () => {
  it('เวลาเดียวกันแต่เลขสุ่มต่างกัน ได้รหัสต่างกัน', () => {
    const t = new Date(2026, 9, 24, 8);
    expect(L.newId(t, 0.1)).not.toBe(L.newId(t, 0.2));
  });
});

describe('สาเหตุ', () => {
  it('ทุกตัวมีหมวด และเรื่องที่ต้องแจ้ง Logis อยู่หมวด Logis', () => {
    const groups = L.GROUPS.map((g) => g.id);
    L.REASONS.forEach((r) => expect(groups).toContain(r.group));
    expect(L.REASONS.filter((r) => r.logis).every((r) => r.group === 'logis')).toBe(true);
    expect(L.reasonOf('split')).toMatchObject({ label: 'แจ้งแตกล็อต', logis: true });
  });

  it('รหัสที่ไม่รู้จัก (รุ่นเก่า หรือพิมพ์ผิด) นับเป็นอื่น ๆ', () => {
    expect(L.reasonLabel('ไม่รู้ๆ')).toBe('อื่น ๆ');
    expect(L.reasonOf(undefined).id).toBe('other');
  });
});

describe('สินค้าที่ติดของรายการ', () => {
  it('ติ๊กได้หลายตัว — ตัวที่ว่างทุกช่องไม่นับ', () => {
    const e = { items: [{ product: 'หมอน', qty: 2 }, {}, { sku: 'LEG0000000032' }, { product: '' }] };
    expect(L.itemsOf(e)).toEqual([{ product: 'หมอน', qty: 2 }, { sku: 'LEG0000000032' }]);
  });

  it('รายการรุ่นแรกที่เก็บสินค้าตัวเดียวไว้ที่ตัวรายการ ได้เป็นรายการเดียว', () => {
    expect(L.itemsOf({ product: 'ผ้าหุ้ม', size: '', qty: 1, sku: 'LEG0000000032', order: 'CR-1' }))
      .toEqual([{ product: 'ผ้าหุ้ม', qty: 1, sku: 'LEG0000000032' }]);
  });

  it('ไม่ระบุสินค้า (ติดทั้งออเดอร์) ได้รายการว่าง', () => {
    expect(L.itemsOf({ order: 'CR-1', reason: 'nolabel' })).toEqual([]);
    expect(L.itemsOf({ items: [] })).toEqual([]);
    expect(L.itemsOf(null)).toEqual([]);
  });
});

const LOG = {
  a: { date: '2026-10-23', shift: 'evening', kind: 'order', order: 'CR-1', sup: 'KEX HRZ', sku: 'LEG0000000032', product: 'ผ้าหุ้ม', reason: 'out', open: true, at: 3 },
  b: { date: '2026-10-24', shift: 'morning', kind: 'order', order: 'AA-2', sup: 'KEX HRZ', items: [{ sku: 'LEG0000000032' }, { sku: 'LEG0000000032', size: 'King' }, { product: 'ผ้าห่ม' }], reason: 'at_in', open: false, result: 'shipped', at: 5, closedAt: new Date(2026, 9, 26, 10).getTime() },
  c: { date: '2026-10-24', shift: 'morning', kind: 'handover', text: 'รถ Kerry ยังไม่มารับ', open: true, at: 2 },
  d: { date: '2026-10-24', shift: 'evening', kind: 'order', order: 'TP-3', sup: 'Flash', items: [{ product: 'หมอน' }], reason: 'split', logis: true, open: true, at: 9 },
  e: { date: '2026-10-10', shift: 'evening', kind: 'order', order: 'CR-4', sup: 'KEX HRZ', product: 'หมอน', reason: 'carrier', open: false, result: 'cancelled', at: 1, closedAt: new Date(2026, 9, 10, 20).getTime() },
  f: { date: '2026-09-30', shift: 'morning', kind: 'order', order: 'CR-5', reason: 'damaged', open: false, at: 1 },
};

describe('เรื่องที่ค้าง', () => {
  it('ทุกวันที่ยังเปิดอยู่ เก่าสุดขึ้นก่อน — กะเช้าก่อนกะบ่ายในวันเดียวกัน', () => {
    expect(L.openItems(LOG).map((e) => e.id)).toEqual(['a', 'c', 'd']);
  });

  it('ปิดแล้วหายจากรายการค้าง', () => {
    expect(L.openItems({ ...LOG, a: { ...LOG.a, open: false } }).map((e) => e.id)).toEqual(['c', 'd']);
  });
});

describe('รายการของวันหนึ่ง', () => {
  it('แยกกะ เรียงตามเวลาที่บันทึก', () => {
    const d = L.day(LOG, '2026-10-24');
    expect(d.morning.map((e) => e.id)).toEqual(['c', 'b']);
    expect(d.evening.map((e) => e.id)).toEqual(['d']);
    expect(L.day(LOG, '2026-10-25')).toEqual({ morning: [], evening: [] });
  });
});

describe('สรุปเดือน', () => {
  it('นับออเดอร์แยกสาเหตุ หมวด ขนส่ง และผลลัพธ์ — เรื่องอื่นนับแยก', () => {
    const s = L.month(LOG, '2026-10');
    expect(s).toMatchObject({ orders: 4, handovers: 1, open: 2, openOther: 1, shipped: 1, cancelled: 1 });
    expect(s.byReason).toEqual({ out: 1, at_in: 1, split: 1, carrier: 1 });
    expect(s.byGroup).toEqual({ stock: 1, fetch: 1, logis: 2 });
    expect(s.bySup).toEqual({ 'KEX HRZ': 3, Flash: 1 });
    expect(s.byShift).toEqual({ morning: 1, evening: 3 });
    expect(s.list.map((e) => e.id)).toEqual(['e', 'a', 'b', 'd']);
  });

  it('สินค้าที่ติดบ่อยขึ้นก่อน — SKU เดียวกันรวมกัน ชื่อมาจากแถวที่มีชื่อ', () => {
    const s = L.month(LOG, '2026-10');
    // ออเดอร์ AA-2 ติ๊ก LEG สองแถว (คนละขนาด) นับเป็นหนึ่งออเดอร์
    expect(s.products[0]).toEqual({ key: 'LEG0000000032', sku: 'LEG0000000032', product: 'ผ้าหุ้ม', n: 2 });
    expect(s.products.find((p) => p.key === 'หมอน').n).toBe(2);
    expect(s.products.find((p) => p.key === 'ผ้าห่ม').n).toBe(1);
  });

  it('เวลาจนปิดงาน — ปิดวันเดียวกันนับ 0 วัน', () => {
    expect(L.month(LOG, '2026-10').closeDays).toEqual({ n: 2, avg: 1 });
  });

  it('เดือนอื่นไม่ปน', () => {
    const s = L.month(LOG, '2026-09');
    expect(s.orders).toBe(1);
    expect(s.byReason).toEqual({ damaged: 1 });
    expect(s.closeDays).toEqual({ n: 0, avg: 0 });
  });
});

describe('เติมข้อมูลจากเลขออเดอร์', () => {
  const rows = [
    { orderID: 'CR-94576', sup: 'KEX HRZ', consign: 'KEX2210690014', brand: 'ผ้าหุ้ม Lunio Gen 4 ขนาด 6FT (LEG0000000032)', size: 'King', qty1: 1 },
    { orderID: 'CR-94576', sup: 'KEX HRZ', consign: 'KEX2210690014', brand: 'หมอน (FRE0000000216)', size: '', qty1: '2' },
    { orderID: 'CR-94576', sup: 'KEX HRZ', consign: 'KEX2210690014', brand: 'หมอน (FRE0000000216)', size: '', qty1: '2' },
    { orderID: 'AA-1', sup: 'Flash', brand: 'ที่นอน', qty1: 1 },
  ];

  it('ได้ทุกสินค้าของออเดอร์ แถวซ้ำ (รอบเช้ากับ CRM) เหลือแถวเดียว และแยก SKU จากชื่อ', () => {
    expect(L.orderLines(rows, ' cr-94576 ')).toEqual([
      { sup: 'KEX HRZ', consign: 'KEX2210690014', product: 'ผ้าหุ้ม Lunio Gen 4 ขนาด 6FT (LEG0000000032)', size: 'King', qty: 1, sku: 'LEG0000000032' },
      { sup: 'KEX HRZ', consign: 'KEX2210690014', product: 'หมอน (FRE0000000216)', size: '', qty: 2, sku: 'FRE0000000216' },
    ]);
  });

  it('ชื่อที่ไม่มีรหัสในวงเล็บ SKU ว่าง · ไม่เจอออเดอร์ได้รายการว่าง', () => {
    expect(L.orderLines(rows, 'AA-1')[0]).toMatchObject({ sup: 'Flash', product: 'ที่นอน', sku: '', consign: '' });
    expect(L.orderLines(rows, 'XX-9')).toEqual([]);
    expect(L.orderLines(null, 'AA-1')).toEqual([]);
    expect(L.orderLines(rows, '')).toEqual([]);
  });
});

describe('รับทราบงานต่อ', () => {
  // กะเช้า 28 ต.ค. 08:00 — งานจากกะบ่ายเมื่อวานกับก่อนหน้า ส่งต่อมาถึงกะนี้
  const now = new Date(2026, 9, 28, 8);
  const T = (d, h) => new Date(2026, 9, d, h).getTime();
  const base = () => ({
    a: { kind: 'order', date: '2026-10-27', shift: 'evening', open: true, at: T(27, 17) },
    b: { kind: 'handover', date: '2026-10-26', shift: 'morning', open: true, at: T(26, 9) },
    c: { kind: 'order', date: '2026-10-27', shift: 'morning', open: false, at: T(27, 9) },
    d: { kind: 'order', date: '2026-10-28', shift: 'morning', open: true, at: T(28, 7) },
  });
  const ack = (at, by = 'สมชาย') => ({ kind: 'ack', date: '2026-10-28', shift: 'morning', by, at });

  it('งานค้างจากกะก่อน ๆ คืองานส่งต่อ — งานที่กะนี้เพิ่งบันทึกเองกับงานที่ปิดแล้วไม่นับ', () => {
    const s = L.handover(base(), now);
    expect(s).toMatchObject({ date: '2026-10-28', shift: 'morning', ack: null, needs: true });
    expect(s.items.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('กดรับทราบแล้ว — ไม่ต้องเตือน · ใครกด กดเมื่อไหร่ เก็บไว้ที่กะนั้น', () => {
    const log = base();
    log[L.ackId('2026-10-28', 'morning')] = ack(T(28, 7));
    const s = L.handover(log, now);
    expect(s.needs).toBe(false);
    expect(s.ack.by).toBe('สมชาย');
    expect(L.ackOf(log, '2026-10-28', 'evening')).toBe(null);
  });

  it('มีงานของกะก่อนเข้ามาหลังกดรับทราบ (อีกเครื่องเพิ่งส่งขึ้นชีต) — ต้องรับทราบใหม่', () => {
    const log = base();
    log[L.ackId('2026-10-28', 'morning')] = ack(T(27, 16));
    expect(L.handover(log, now).needs).toBe(true);
  });

  it('ไม่มีงานส่งต่อมา — ไม่ต้องกดอะไร', () => {
    const log = { d: base().d };
    expect(L.handover(log, now)).toMatchObject({ items: [], needs: false });
  });

  it('กะบ่ายรับงานของกะเช้าวันเดียวกันด้วย — และหลังเที่ยงคืนยังเป็นกะบ่าย', () => {
    const s = L.handover(base(), new Date(2026, 9, 28, 16, 5));
    expect(s.shift).toBe('evening');
    expect(s.items.map((e) => e.id)).toEqual(['b', 'a', 'd']);
    expect(L.handover(base(), new Date(2026, 9, 29, 1)).date).toBe('2026-10-28');
  });

  it('รายการรับทราบไม่ใช่งาน — ไม่ขึ้นในงานค้าง รายวัน หรือสรุปเดือน', () => {
    const log = base();
    log[L.ackId('2026-10-28', 'morning')] = ack(T(28, 7));
    expect(L.openItems(log).map((e) => e.id)).toEqual(['b', 'a', 'd']);
    expect(L.day(log, '2026-10-28').morning.map((e) => e.id)).toEqual(['d']);
    expect(L.month(log, '2026-10')).toMatchObject({ orders: 3, handovers: 1 });
  });

  it('เลขบนเมนูใช้กฎเดียวกับหน้าสมุดกะ', async () => {
    const { needsAck } = await import('../../public/wms-badges.js');
    const late = base(); late[L.ackId('2026-10-28', 'morning')] = ack(T(27, 16));
    const done = base(); done[L.ackId('2026-10-28', 'morning')] = ack(T(28, 7));
    const cases = [base(), late, done, { d: base().d }, {}];
    const times = [now, new Date(2026, 9, 28, 16, 5), new Date(2026, 9, 29, 1), new Date(2026, 9, 28, 6, 59)];
    for (const log of cases) for (const t of times) {
      expect(needsAck(log, t)).toBe(L.handover(log, t).needs);
    }
  });
});

describe('เปลี่ยนกะที่ 2 เป็นกะสาย 10:00-19:00 (ค่าตั้งกะ)', () => {
  const D = (d, h, m = 0) => new Date(2026, 11, d, h, m);
  const T = (d, h, m = 0) => D(d, h, m).getTime();
  // 12 ธ.ค. ยังเป็นคาบเก่า (กะบ่าย) · 13 ธ.ค. เป็นต้นไปกะสาย
  const log = () => ({
    old: { kind: 'order', date: '2026-12-12', shift: 'evening', open: true, at: T(12, 20) },
    m14: { kind: 'order', date: '2026-12-14', shift: 'morning', open: true, at: T(14, 8) },
    l14: { kind: 'order', date: '2026-12-14', shift: 'evening', open: true, at: T(14, 18) },
  });

  it('ชื่อกะของรายการคือชื่อที่ใช้ ณ วันนั้น — รายการก่อนเปลี่ยนยังเป็นกะบ่าย', () => {
    const l = log();
    expect(L.shiftName(l.old, LATE)).toBe('กะบ่าย');
    expect(L.shiftName(l.l14, LATE)).toBe('กะสาย');
    expect(L.shiftName(l.m14, LATE)).toBe('กะเช้า');
    expect(L.shiftName(l.l14, [])).toBe('กะบ่าย');
    expect(L.shiftsOn('2026-12-14', LATE).map((s) => s.name + ' ' + s.start)).toEqual(['กะเช้า 07:00', 'กะสาย 10:00']);
    expect(L.shiftsOn('2026-12-12', LATE).map((s) => s.name + ' ' + s.start)).toEqual(['กะเช้า 07:00', 'กะบ่าย 16:00']);
  });

  it('รายการใหม่ลงกะที่เข้างานล่าสุด — 10:00 เป็นต้นไปเป็นกะสาย', () => {
    expect(L.shiftAt(D(14, 9, 59), LATE)).toEqual({ date: '2026-12-14', shift: 'morning' });
    expect(L.shiftAt(D(14, 10), LATE)).toEqual({ date: '2026-12-14', shift: 'evening' });
    expect(L.shiftAt(D(15, 3), LATE)).toEqual({ date: '2026-12-14', shift: 'evening' });
  });

  it('กะสายไม่ต้องรับทราบงานต่อ — ทั้งวันเป็นกะเช้าที่ต้องกด และรับเฉพาะงานของวันก่อน ๆ', () => {
    // 11:00 กะสายเข้ามาแล้ว แต่คนที่ต้องรับยังเป็นกะเช้าของวันนี้
    const s = L.handover(log(), D(14, 11), LATE);
    expect(s).toMatchObject({ date: '2026-12-14', shift: 'morning', ack: null, needs: true });
    // งานที่บันทึกวันนี้ทั้งสองกะยังไม่ใช่งานส่งต่อ — สองกะทำงานอยู่ด้วยกัน
    expect(s.items.map((e) => e.id)).toEqual(['old']);
  });

  it('กะเช้ากดแล้วเงียบทั้งวัน — เช้าวันรุ่งขึ้นงานที่กะสายฝากไว้ตอน 19:00 ถึงมาให้รับ', () => {
    const l = log();
    l[L.ackId('2026-12-14', 'morning')] = { kind: 'ack', date: '2026-12-14', shift: 'morning', by: 'สมชาย', at: T(14, 7, 5) };
    expect(L.handover(l, D(14, 11), LATE).needs).toBe(false);
    expect(L.handover(l, D(14, 20), LATE).needs).toBe(false);
    expect(L.handover(l, D(15, 6), LATE)).toMatchObject({ date: '2026-12-14', needs: false });
    const next = L.handover(l, D(15, 7), LATE);
    expect(next).toMatchObject({ date: '2026-12-15', shift: 'morning', ack: null, needs: true });
    expect(next.items.map((e) => e.id)).toEqual(['old', 'm14', 'l14']);
  });

  it('ยังไม่ตั้งค่ากะ — เหมือนเดิม กะบ่ายยังต้องรับงานของกะเช้า', () => {
    const s = L.handover(log(), D(14, 16, 5), []);
    expect(s).toMatchObject({ date: '2026-12-14', shift: 'evening', needs: true });
    expect(s.items.map((e) => e.id)).toEqual(['old', 'm14']);
  });

  it('ตั้งไว้ว่าไม่มีกะไหนต้องรับ — ไม่มีอะไรให้กด', () => {
    const none = [{ from: '2026-12-13', shifts: { morning: { ...LATE[0].shifts.morning, ack: false }, evening: LATE[0].shifts.evening } }];
    expect(L.handover(log(), D(14, 11), none)).toMatchObject({ date: '2026-12-14', shift: 'evening', items: [], needs: false });
  });

  it('สรุปเดือนที่เปลี่ยนกะกลางเดือน — นับแยกตามชื่อกะ กะบ่ายกับกะสายไม่ปนกัน', () => {
    const s = L.month(log(), '2026-12', LATE);
    expect(s.byName).toEqual([{ name: 'กะเช้า', n: 1 }, { name: 'กะบ่าย', n: 1 }, { name: 'กะสาย', n: 1 }]);
    expect(s.byShift).toEqual({ morning: 1, evening: 2 });
    expect(L.month(log(), '2027-01', LATE).byName).toEqual([{ name: 'กะเช้า', n: 0 }, { name: 'กะสาย', n: 0 }]);
    expect(L.month(LOG, '2026-10').byName).toEqual([{ name: 'กะเช้า', n: 1 }, { name: 'กะบ่าย', n: 3 }]);
  });

  it('เลขบนเมนูใช้กฎเดียวกับหน้าสมุดกะ ทั้งก่อนและหลังเปลี่ยนกะ', async () => {
    const { needsAck } = await import('../../public/wms-badges.js');
    const acked = log();
    acked[L.ackId('2026-12-14', 'morning')] = { kind: 'ack', date: '2026-12-14', shift: 'morning', at: T(14, 7, 5) };
    const times = [D(13, 3), D(14, 6, 59), D(14, 8), D(14, 11), D(14, 20), D(15, 6), D(15, 7)];
    for (const l of [log(), acked, {}]) for (const t of times) for (const defs of [LATE, []]) {
      expect(needsAck(l, t, defs)).toBe(L.handover(l, t, defs).needs);
    }
  });
});

describe('OS เสริมมาจริง — กะที่หัวหน้ากะต้องกรอก', () => {
  const OX = {
    '2026-12-04|morning': { req: 3 },
    '2026-12-03|evening': { req: 2 },                 // ลืมกรอก
    '2026-12-03|morning': { req: 1, got: 1 },         // กรอกแล้ว — ย้อนหลังไม่ต้องแสดง
    '2026-12-02|evening': { req: 0 },                 // ขอ 0 = ไม่ได้ขอ
    '2026-12-01|evening': { req: 5 },                 // เกิน 2 วันย้อนหลัง
  };
  const slot = (s) => [s.date, s.shift, s.req, s.got, s.cur, s.missing];

  it('กะเช้าวันนี้ — เห็นกะตัวเอง กับกะที่ลืมกรอกเมื่อวาน (เก่าสุดขึ้นก่อน) · กะบ่ายยังไม่เข้างาน', () => {
    const s = L.oxSlots(OX, new Date(2026, 11, 4, 9));
    expect(s.map(slot)).toEqual([
      ['2026-12-03', 'evening', 2, null, false, true],
      ['2026-12-04', 'morning', 3, null, true, true],
    ]);
  });

  it('กะบ่ายวันนี้ — กะเช้าที่กรอกแล้วยังเห็น (ชื่อคนกรอก) · กะตัวเองแสดงแม้ไม่ได้ขอ', () => {
    const ox = { ...OX, '2026-12-04|morning': { req: 3, got: 2, gotBy: 'ชาย', gotAt: 5 } };
    const s = L.oxSlots(ox, new Date(2026, 11, 4, 17));
    expect(s.map(slot)).toEqual([
      ['2026-12-03', 'evening', 2, null, false, true],
      ['2026-12-04', 'morning', 3, 2, false, false],
      ['2026-12-04', 'evening', null, null, true, false],
    ]);
    expect(s[1]).toMatchObject({ by: 'ชาย', at: 5, today: true });
  });

  it('หลังเที่ยงคืน ยังเป็นกะบ่ายของเมื่อวาน', () => {
    const s = L.oxSlots({}, new Date(2026, 11, 5, 1));
    expect(s.map(slot)).toEqual([['2026-12-04', 'evening', null, null, true, false]]);
  });

  it('กะสายทับกะเช้า — 11 โมงเข้างานแล้วทั้งสองกะ กะเช้าที่ขอไว้ยังเห็น', () => {
    const s = L.oxSlots({ '2026-12-14|morning': { req: 2 } }, new Date(2026, 11, 14, 11), LATE);
    expect(s.map(slot)).toEqual([
      ['2026-12-14', 'morning', 2, null, false, true],
      ['2026-12-14', 'evening', null, null, true, false],
    ]);
    // 8 โมงกะสายยังไม่เข้า
    expect(L.oxSlots({}, new Date(2026, 11, 14, 8), LATE).map((x) => x.shift)).toEqual(['morning']);
  });

  it('ข้อมูลเสียหรือไม่มี osExtra ไม่พัง', () => {
    expect(L.oxSlots(null, new Date(2026, 11, 4, 9)).length).toBe(1);
    expect(L.oxSlots({ '2026-12-04|morning': { req: '3' } }, new Date(2026, 11, 4, 9))[0].req).toBe(null);
  });
});

describe('หน้าสมุดกะ — แถบ OS เสริมมาจริง', () => {
  const html = read('team/shiftlog/index.html');
  it('มีที่วางแถบ และบันทึกลง osExtra ของข้อมูลตารางกะ (รูปแบบเดียวกับหน้าตารางกะ)', () => {
    expect(html).toContain('<div id="ox-bar" class="ox-bar no-print"></div>');
    expect(html).toContain('L.oxSlots(data.osExtra,new Date(),defs())');
    expect(html).toContain('if(oxEmpty(e))delete m[k];else m[k]=e;');   // ช่องที่ยังมี OT ไม่ถูกลบ
  });
});

describe('🏁 งานเสร็จ — ทุกกะกดว่าเสร็จกี่โมง', () => {
  const EVE = { name: 'กะบ่าย', start: '16:00', end: '24:00' };
  const LATE_EVE = { name: 'กะสาย', start: '10:00', end: '19:00' };

  it('เกินเวลากี่นาที — หลังเที่ยงคืนนับเป็นคืนเดียวกัน · เวลาเฉลี่ยข้ามคืนมี (+1)', () => {
    expect(L.overMin('23:30', EVE)).toBe(-30);
    expect(L.overMin('00:40', EVE)).toBe(40);
    expect(L.overMin('19:25', LATE_EVE)).toBe(25);
    expect(L.overMin('18:00', LATE_EVE)).toBe(-60);
    expect(L.clock(1470)).toBe('00:30 (+1)');
    expect(L.clock(1390)).toBe('23:10');
  });

  it('รายการงานเสร็จไม่ใช่งานค้าง — ไม่ขึ้นในรายการค้างหรือรายวัน', () => {
    const log = { [L.doneId('2026-12-04', 'evening')]: { kind: 'done', date: '2026-12-04', shift: 'evening', time: '23:10', by: 'นี', at: 1 } };
    expect(L.openItems(log)).toEqual([]);
    expect(L.day(log, '2026-12-04').evening).toEqual([]);
    expect(L.doneOf(log, '2026-12-04', 'evening').time).toBe('23:10');
    expect(L.doneOf({ 'done-2026-12-04-evening': { kind: 'done', time: '' } }, '2026-12-04', 'evening')).toBe(null);
  });

  it('แถบในต่องาน — ทุกกะที่เข้างานแล้ววันนี้ / หลังเที่ยงคืนยังเป็นของเมื่อวาน / เช้าวันถัดไปถามหาที่ลืมกด', () => {
    const slot = (s) => [s.date, s.shift, s.cur, s.missing, !!s.rec];
    expect(L.doneSlots({}, new Date(2026, 11, 4, 9), [], 0).map(slot)).toEqual([['2026-12-04', 'morning', true, false, false]]);
    expect(L.doneSlots({}, new Date(2026, 11, 4, 20), [], 0).map(slot)).toEqual([
      ['2026-12-04', 'morning', true, false, false], ['2026-12-04', 'evening', true, false, false]]);
    const m = { 'done-2026-12-04-morning': { kind: 'done', time: '16:20' } };
    expect(L.doneSlots(m, new Date(2026, 11, 5, 0, 30), [], 0).map(slot)).toEqual([
      ['2026-12-04', 'morning', true, false, true], ['2026-12-04', 'evening', true, false, false]]);
    const done = { 'done-2026-12-03-evening': { kind: 'done', time: '23:50' }, 'done-2026-12-04-morning': { kind: 'done', time: '16:00' } };
    // เช้า 5 ธ.ค.: กะบ่าย 4 ธ.ค. ไม่ได้กด · กะเช้า 3 ธ.ค. ไม่ได้กด · 2 ธ.ค. วันหยุดไม่มีคนทำงาน · กะบ่าย 3 ธ.ค. ไม่มีคน
    const s = L.doneSlots(done, new Date(2026, 11, 5, 8), [], 3, (d, sh) => d !== '2026-12-02' && !(d === '2026-12-03' && sh === 'evening'));
    expect(s.map(slot)).toEqual([
      ['2026-12-03', 'morning', false, true, false], ['2026-12-04', 'evening', false, true, false], ['2026-12-05', 'morning', true, false, false]]);
  });

  it('กะสาย 10–19 — 11 โมงกดได้ทั้งกะเช้ากับกะสาย (เข้างานแล้วทั้งคู่)', () => {
    expect(L.doneSlots({}, new Date(2026, 11, 14, 11), LATE, 0).map((s) => s.shift)).toEqual(['morning', 'evening']);
  });

  it('ตารางของเดือน — วันละแถวต่อกะ · ไม่ได้กดแสดง ไม่มีคนข้าม · ออเดอร์ของวันหารคนทุกกะ', () => {
    const log = {
      'done-2026-12-01-morning': { kind: 'done', date: '2026-12-01', shift: 'morning', time: '16:30', by: 'แดง', at: 1 },
      'done-2026-12-01-evening': { kind: 'done', date: '2026-12-01', shift: 'evening', time: '23:30', by: 'นี', at: 1 },
      // ออเดอร์ในรายการงานเสร็จไม่ใช้ — กะเช้าเป็นคนกรอก
      'done-2026-12-02-evening': { kind: 'done', date: '2026-12-02', shift: 'evening', time: '00:40', orders: 999, reason: 'orders', by: 'นะ', at: 2 },
      'orders-2026-12-01': { kind: 'orders', date: '2026-12-01', shift: 'morning', orders: 200, pieces: 260, by: 'มด', at: 1 },
      'orders-2026-12-02': { kind: 'orders', date: '2026-12-02', shift: 'morning', orders: 160, by: 'มด', at: 2 },
    };
    const heads = { '2026-12-01|morning': 10, '2026-12-01|evening': 10, '2026-12-02|morning': 0, '2026-12-02|evening': 8, '2026-12-03|morning': 9 };
    const dm = L.doneMonth(log, '2026-12', [], { today: '2026-12-03', head: (d, sh) => (d + '|' + sh in heads ? { total: heads[d + '|' + sh] } : null) });
    expect(dm.rows.map((r) => [r.date, r.shift, r.time, r.over, r.people, r.orders, r.perHead, r.first, r.span, r.reason])).toEqual([
      ['2026-12-01', 'morning', '16:30', 30, 10, 200, 10, true, 2, ''],
      ['2026-12-01', 'evening', '23:30', -30, 10, 200, 10, false, 2, ''],
      ['2026-12-02', 'evening', '00:40', 40, 8, 160, 20, true, 1, 'ออเดอร์เยอะ'],   // กะเช้าไม่มีคน — ไม่มีแถว
      ['2026-12-03', 'morning', '', null, 9, null, null, true, 1, ''],
    ]);
    expect([dm.rows[0].pieces, dm.rows[0].ordersBy, dm.rows[0].dayPeople]).toEqual([260, 'มด', 20]);
    expect(dm.sum).toMatchObject({ days: 3, done: 3, missing: 1, perHeadAvg: 15, otHours: 0 });
    expect(dm.sum.shifts).toEqual([
      { id: 'morning', names: ['กะเช้า'], rows: 2, done: 1, missing: 1, over: 1, overAvg: 30, finishAvg: 990, otHours: 0, otDays: 0 },
      { id: 'evening', names: ['กะบ่าย'], rows: 2, done: 2, missing: 0, over: 1, overAvg: 40, finishAvg: 1445, otHours: 0, otDays: 0 },
    ]);
    expect(L.clock(dm.sum.shifts[1].finishAvg)).toBe('00:05 (+1)');
  });

  it('เลือกกะเดียว (รูป / Excel แยกกะ) — วันละแถว สรุปเหลือกะนั้น ออเดอร์ต่อคนยังเป็นของทั้งวัน', () => {
    const log = {
      'done-2026-12-01-morning': { kind: 'done', date: '2026-12-01', shift: 'morning', time: '16:30', by: 'แดง', at: 1 },
      'done-2026-12-01-evening': { kind: 'done', date: '2026-12-01', shift: 'evening', time: '23:30', by: 'นี', at: 1 },
      'orders-2026-12-01': { kind: 'orders', date: '2026-12-01', shift: 'morning', orders: 200, by: 'มด', at: 1 },
    };
    const head = (d, sh) => ({ total: sh === 'morning' ? 10 : 10 });
    const ots = { '2026-12-01|evening': { total: 3, staffH: 3, os: { hours: 0 } }, '2026-12-02|evening': { total: 1, staffH: 1, os: { hours: 0 } } };
    const dm = L.doneMonth(log, '2026-12', [], { today: '2026-12-02', head, ot: (d, sh) => ots[d + '|' + sh] || { total: 0, staffH: 0, os: { hours: 0 } } });
    expect(L.doneFilter(dm, '')).toBe(dm);
    const eve = L.doneFilter(dm, 'evening');
    expect(eve.rows.map((r) => [r.date, r.shift, r.time, r.perHead, r.first, r.span])).toEqual([
      ['2026-12-01', 'evening', '23:30', 10, true, 1], ['2026-12-02', 'evening', '', null, true, 1]]);
    expect(eve.sum).toMatchObject({ days: 2, done: 1, missing: 1, perHeadAvg: 10, otHours: 4 });
    expect(eve.sum.shifts.map((x) => x.id)).toEqual(['evening']);
    expect(dm.rows[1].first).toBe(false);   // ตัวเดิมไม่ถูกแก้
  });

  describe('ออเดอร์ต่อคนต่อชั่วโมง + ออเดอร์เท่านี้ใช้คนเท่าไร', () => {
    const log = {};
    const put = (d, sh, t) => { log['done-2026-12-' + d + '-' + sh] = { kind: 'done', time: t, by: 'x', at: 1 }; };
    [['01', 170], ['02', 204], ['03', 255], ['04', 221], ['05', 340], ['06', 300]].forEach(([d, n]) => {
      log['orders-2026-12-' + d] = { kind: 'orders', shift: 'morning', orders: n, by: 'x', at: 1 }; });
    ['01', '02', '03', '04'].forEach((d) => { put(d, 'morning', '15:50'); put(d, 'evening', '23:40'); });   // เลิกทัน
    put('05', 'morning', '16:00'); put('05', 'evening', '00:30');   // เลิกช้า + OT 2 ชม.
    put('06', 'morning', '15:30');   // กะบ่ายไม่ได้กด — ไม่นับ
    put('07', 'morning', '15:30'); put('07', 'evening', '23:30');   // ไม่มีออเดอร์ — ไม่นับ
    const none = { total: 0, staffH: 0, os: { hours: 0 } };
    const dm = L.doneMonth(log, '2026-12', [], { today: '2026-12-07', head: (d, sh) => ({ total: sh === 'morning' ? 3 : 2 }),
      ot: (d, sh) => (d === '2026-12-05' && sh === 'evening' ? { total: 2, staffH: 2, os: { hours: 0 } } : none) });

    it('ชั่วโมงคน = คน × ชั่วโมงกะ + OT · ออเดอร์ ÷ ชั่วโมงคน · วันเลิกทัน / เลิกช้า', () => {
      expect(dm.rows.slice(0, 2).map((r) => [r.shift, r.hours])).toEqual([['morning', 9], ['evening', 8]]);
      expect(dm.rows.filter((r) => r.first).map((r) => [r.date.slice(8), r.manHours, r.perHour, r.dayDone, r.dayLate])).toEqual([
        ['01', 43, 4, true, false], ['02', 43, 4.7, true, false], ['03', 43, 5.9, true, false], ['04', 43, 5.1, true, false],
        ['05', 45, 7.6, true, true], ['06', 43, 7, false, false], ['07', 43, null, true, false]]);
      expect(dm.rows[1].perHour).toBe(4);   // ทุกแถวของวันมีค่าของวัน
      expect(dm.sum.perHourAvg).toBe(5.7);
      expect(L.doneFilter(dm, 'evening').sum.perHourAvg).toBe(5.7);
    });

    it('อัตราจากวันที่เลิกทัน (ค่ากลาง / หนักสุด) · คนต้องใช้ ขั้นต่ำ–สบาย แบ่งกะตามสัดส่วนคน', () => {
      const p = L.donePlan(dm);
      expect(p).toMatchObject({ ready: true, okDays: 4, lateDays: 1, mid: 4.9, max: 5.9, maxDate: '2026-12-03', late: 7.6,
        hours: 8.6, people: 5, lo: 170, hi: 340 });
      expect(p.shifts.map((x) => [x.id, x.share])).toEqual([['morning', 0.6], ['evening', 0.4]]);
      // 300 ÷ (4.94 × 8.6) = 7.06 → 8 คน · 300 ÷ (5.93 × 8.6) = 5.88 → 6 คน
      expect(L.planNeed(p, 300)).toEqual({ min: 6, ok: 8, shifts: [
        { id: 'morning', names: ['กะเช้า'], min: 4, ok: 5 }, { id: 'evening', names: ['กะบ่าย'], min: 2, ok: 3 }] });
      expect(L.planNeed(p, 0)).toBe(null);
      expect(L.planLevels(p)).toEqual([150, 200, 250, 300, 350]);
      expect(L.planLevels({ ready: true, lo: 20, hi: 2900 })).toEqual([400, 800, 1200, 1600, 2000, 2400, 2800, 3200]);   // ไม่เกิน 8 แถว
    });

    it('วันที่เลิกทันไม่ถึง 3 วัน — ยังไม่บอก', () => {
      const few = L.doneMonth(log, '2026-12', [], { today: '2026-12-02', head: () => ({ total: 4 }) });
      const p = L.donePlan(few);
      expect([p.ready, p.okDays, p.min]).toEqual([false, 2, 3]);
      expect(L.planNeed(p, 300)).toBe(null);
      expect(L.planLevels(p)).toEqual([]);
      expect(L.donePlan(L.doneMonth(log, '2026-12', [], { today: '2026-12-07' })).ready).toBe(false);   // ไม่มีคนทำงาน
    });
  });

  describe('เทียบเดือนก่อน', () => {
    const log = {};
    const put = (ym, d, sh, t) => { log['done-' + ym + '-' + d + '-' + sh] = { kind: 'done', time: t, by: 'x', at: 1 }; };
    const ord = (ym, d, n) => { log['orders-' + ym + '-' + d] = { kind: 'orders', shift: 'morning', orders: n, by: 'x', at: 1 }; };
    ord('2026-11', '02', 200); ord('2026-11', '03', 220);
    put('2026-11', '02', 'morning', '15:40'); put('2026-11', '02', 'evening', '23:50');
    put('2026-11', '03', 'morning', '16:20'); put('2026-11', '03', 'evening', '00:10');
    ord('2026-12', '01', 260); ord('2026-12', '02', 240);
    put('2026-12', '01', 'morning', '16:10'); put('2026-12', '01', 'evening', '00:30');
    put('2026-12', '02', 'morning', '16:00');   // กะบ่าย 2 ธ.ค. ไม่ได้กด
    const on = { '2026-11-02': 1, '2026-11-03': 1, '2026-12-01': 1, '2026-12-02': 1 };
    const head = (d, sh) => (on[d] ? { total: sh === 'morning' ? 3 : 2 } : null);
    const none = { total: 0, staffH: 0, os: { hours: 0 } };
    const ot = (d, sh) => (d === '2026-12-01' && sh === 'evening' ? { total: 3, staffH: 3, os: { hours: 0 } } : none);
    const nov = L.doneMonth(log, '2026-11', [], { head, ot }), dec = L.doneMonth(log, '2026-12', [], { today: '2026-12-02', head, ot });

    it('ตัวเลขต่อวัน — เดือนที่ยังไม่จบก็เทียบได้ · เลิกเทียบเวลากะเป็นนาที (ติดลบ = ก่อนเวลา)', () => {
      expect(L.doneStats(nov)).toMatchObject({ days: 2, ordersDay: 210, peopleDay: 5, perHead: 42, perHour: 4.9, otDay: 0 });
      expect(L.doneStats(dec).shifts).toEqual([
        { id: 'morning', names: ['กะเช้า'], done: 2, over: 1, overPct: 50, overMean: 5 },
        { id: 'evening', names: ['กะบ่าย'], done: 1, over: 1, overPct: 100, overMean: 30 }]);
      expect(L.doneStats(L.doneFilter(dec, 'evening'))).toMatchObject({ peopleDay: 2, ordersDay: 250, otDay: 1.5 });   // คนของกะนั้น
      expect(L.doneStats(L.doneFilter(dec, 'night'))).toBe(null);
    });

    it('แถวเทียบ — แดง / เขียวเฉพาะตัวที่มากขึ้นแปลว่าแย่ · ตัวเลขออเดอร์ไม่ตัดสิน', () => {
      const c = L.doneCompare(L.doneStats(dec), L.doneStats(nov));
      expect(c.map((r) => [r.key, r.prev, r.cur, r.diff, r.pct, r.tone])).toEqual([
        ['ordersDay', 210, 250, 40, 19, ''], ['peopleDay', 5, 5, 0, 0, ''], ['perHead', 42, 50, 8, 19, ''], ['perHour', 4.9, 5.7, 0.8, 16, ''],
        ['otDay', 0, 1.5, 1.5, null, 'bad'],
        ['overPct:morning', 50, 50, 0, null, ''], ['overMean:morning', 0, 5, 5, null, 'bad'],
        ['overPct:evening', 50, 100, 50, null, 'bad'], ['overMean:evening', 0, 30, 30, null, 'bad']]);
      expect(c[6].label).toBe('กะเช้า เลิกเทียบเวลากะ');
      expect(L.doneCompare(L.doneStats(nov), L.doneStats(dec))[4].tone).toBe('good');   // OT ลดลง
      expect(L.doneCompare(L.doneStats(dec), null).every((r) => r.diff === null)).toBe(true);
      expect([L.prevMonth('2026-01'), L.prevMonth('2026-12')]).toEqual(['2025-12', '2026-11']);
    });
  });

  it('OT รายคน — มากสุดก่อน · ติดกันกี่วัน · สัปดาห์หนักสุด (จันทร์–อาทิตย์) · % ของรายคน · OS เสริมแยก', () => {
    const P = (name, h, os) => ({ name, nick: 'น' + name.length, os: !!os, h });
    const o = L.otMonth([
      { date: '2026-12-01', shift: 'evening', name: 'กะบ่าย', people: [P('มานะ', 3), P('มานี', 2)], osH: 4, osN: 2, osNames: [{ name: 'แดง', h: 3 }] },
      { date: '2026-12-02', shift: 'evening', name: 'กะบ่าย', people: [P('มานะ', 3)], osH: 0, osN: 0 },
      { date: '2026-12-03', shift: 'morning', name: 'กะเช้า', people: [P('มานะ', 4), P('สมชาย', 1)], osH: 2, osN: 1, osNames: [{ name: 'แดง', h: 1 }, { name: 'ดำ', h: 0 }] },
      { date: '2026-12-05', shift: 'evening', name: 'กะบ่าย', people: [P('มานะ', 2), P('โอหนึ่ง', 2, 1)] },
      { date: '2026-12-07', shift: 'evening', name: 'กะบ่าย', people: [P('มานี', 1), P('สมชาย', 0)] },
    ]);
    expect(o.people.map((p) => [p.name, p.hours, p.days, p.streak, p.week, p.weekStart, p.share, p.shifts.join('/'), p.os])).toEqual([
      ['มานะ', 12, 4, 3, 12, '2026-11-30', 67, 'กะบ่าย/กะเช้า', false],
      ['มานี', 3, 2, 1, 2, '2026-11-30', 17, 'กะบ่าย', false],   // 1 ธ.ค. 2 ชม. สัปดาห์แรก · 7 ธ.ค. 1 ชม. สัปดาห์ถัดไป
      ['โอหนึ่ง', 2, 1, 1, 2, '2026-11-30', 11, 'กะบ่าย', true],
      ['สมชาย', 1, 1, 1, 1, '2026-11-30', 6, 'กะเช้า', false]]);
    // OS เสริมที่ใส่ชื่อ — รวมอยู่ใน OS เสริมแล้ว แยกรายชื่อไว้ดู (ไม่เข้าอันดับ / % ของพนักงาน)
    expect([o.staffH, o.os, o.total, o.top3, o.over]).toEqual([18, { hours: 6, days: 2, people: 3, names: [{ name: 'แดง', hours: 4, days: 2 }] }, 24, 94, []]);
    // สัปดาห์เดียวเกิน 36 ชม. — ขึ้นเตือน
    const heavy = L.otMonth(['07', '08', '09', '10', '11', '12'].map((d) => ({ date: '2026-12-' + d, shift: 'morning', name: 'กะเช้า', people: [P('มานะ', 6.5)] })));
    expect([heavy.people[0].week, heavy.people[0].weekStart, heavy.people[0].streak, heavy.over, heavy.top3]).toEqual([39, '2026-12-07', 6, ['มานะ'], null]);
    expect(L.otMonth([])).toMatchObject({ people: [], total: 0, top3: null });
  });

  it('ชื่อกะกับเวลาเลิกตามค่าตั้งกะของวันนั้น — หลังเปลี่ยนเป็นกะสายเทียบกับ 19:00', () => {
    const log = { 'done-2026-12-14-evening': { kind: 'done', date: '2026-12-14', shift: 'evening', time: '19:20', by: 'x', at: 1 } };
    const r = L.doneMonth(log, '2026-12', LATE, { today: '2026-12-14' }).rows;
    expect(r.map((x) => [x.date, x.name, x.end, x.over])).toEqual([['2026-12-14', 'กะสาย', '19:00', 20]]);
  });
});

describe('หน้าสมุดกะ — 🏁 ทุกกะ', () => {
  const html = read('team/shiftlog/index.html');
  it('ไม่ผูกกะที่ 2 · กะที่เลยเวลาเลิกใส่เวลาจริงได้ · ตารางเดือนรวมช่องวันที่ / ยอดของวัน', () => {
    expect(html).not.toContain('DONE_SHIFT');
    expect(html).toContain('worked=function(d,sh){var h=headOf(d,sh);return !h||h.total>0;}');
    expect(html).toContain('หรือเสร็จตอน <input type="time" data-f="time"');
    expect(html).toContain("return q?q.value.trim():'';");   // แถวที่ไม่มีช่องเพราะก็บันทึกได้
    expect(html).toContain("sp=r.span>1?' rowspan=\"'+r.span+'\"':''");
    // ปุ่มเลือกกะ — ตาราง Excel รูป ใช้ตัวที่กรองแล้วชุดเดียวกัน
    expect(html).toContain('<div class="dn-chips no-print" id="dn-chips"');
    expect(html).toContain("var v=L.doneFilter(dm,_dnShift);");
    expect(html.match(/doneView\(ym\)/g).length).toBe(3);   // ตัวฟังก์ชัน + renderDoneMonth + doneTable (Excel / รูป)
  });
  it('ออเดอร์ต่อคนต่อชม. ในตาราง / Excel / รูป · ช่องวางแผนคนคิดจากทั้งเดือนไม่ขึ้นกับปุ่มเลือกกะ', () => {
    expect(html).toContain('<th title="ออเดอร์ ÷ (คน × ชั่วโมงกะ + OT)">ออเดอร์ / คน / ชม.</th>');
    expect(html).toContain(`colspan="13" class="empty">'+artEmpty('empty-month','<b>เดือนนี้ยังไม่มีข้อมูล</b>`);
    expect(html).toContain("v(r,r.perHead),v(r,r.perHour),r.reason,r.by]");
    expect(html).toContain('DAY=[0,7,8,9,10]');
    expect(html).toContain("var p=_dnPlan=L.donePlan(dm.all);");
    expect(html).toContain("X.utils.book_append_sheet(wb,ws2,'วางแผนคน');");
    expect(html).toContain("el('dn-ask').addEventListener('input',planAsk);");   // พิมพ์ยอดแล้วไม่วาดทั้งการ์ดใหม่
    expect(html).toContain('<input id="dn-ask" type="number"');
    expect(html).toContain('.dn-two[hidden],.dn-plan-ask[hidden]{display:none}');   // display:flex ทับ hidden
  });
  it('เทียบเดือนก่อน — ตามปุ่มเลือกกะ ทั้งหน้า Excel รูป', () => {
    expect(html).toContain("ps=L.doneStats(L.doneFilter(doneData(pm),_dnShift))");
    expect(html).toMatch(/<div class="dn-cmp" id="dn-cmp"[^>]*>/);
    expect(html.match(/cmpData\(ym,/g).length).toBe(4);   // ตัวฟังก์ชัน + หน้า + Excel + รูป
  });
  it('OT รายคน — ตามปุ่มเลือกกะ ทั้งหน้า Excel รูป · คนจาก RosterCalc.otOf', () => {
    expect(html).toMatch(/<div class="dn-ot" id="dn-ot"[^>]*>/);
    expect(html).toContain("var o=otOfDay(r.date,r.shift)||{people:[],os:{hours:0,people:0}};");
    expect(html.match(/L\.otMonth\(otList\((dm|t\.dm)\)\)/g).length).toBe(3);   // หน้า + Excel + รูป
    expect(html).toContain("X.utils.book_append_sheet(wb,ws3,'OT รายคน');");
  });
  it('ชื่อฟังก์ชันในหน้าไม่ซ้ำกัน — ตัวหลังทับตัวแรกเงียบ ๆ (เคยเกือบทับแถบ ⏱ OT ของต่องาน)', () => {
    const names = [...html.matchAll(/^(?:async )?function (\w+)\(/gm)].map((m) => m[1]);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(names).toContain('renderOt');
    expect(names).toContain('renderOtMonth');
  });
});

describe('📦 ออเดอร์ของวัน — กะเช้ากรอก (จัดงานรอบ cutoff สุดท้าย)', () => {
  const rec = (d, n) => ({ kind: 'orders', date: d, shift: 'morning', orders: n, by: 'มด', at: 1 });

  it('ยอดออเดอร์ไม่ใช่งานค้าง — ไม่ขึ้นในรายการค้างหรือรายวัน · ไม่มีตัวเลขไม่นับ', () => {
    const log = { [L.ordersId('2026-12-04')]: rec('2026-12-04', 120) };
    expect(L.openItems(log)).toEqual([]);
    expect(L.day(log, '2026-12-04').morning).toEqual([]);
    expect(L.ordersOf(log, '2026-12-04').orders).toBe(120);
    expect(L.ordersOf({ 'orders-2026-12-04': { kind: 'orders', orders: '120' } }, '2026-12-04')).toBe(null);
  });

  it('แถบในต่องาน — ทั้งวันทำงาน (ถึงก่อนกะเช้าพรุ่งนี้) เป็นของวันนั้น · กะของแถบคือกะเช้า', () => {
    const slot = (s) => [s.date, s.shift, s.today, s.missing, !!s.rec];
    expect(L.ordersSlots({}, new Date(2026, 11, 4, 9), [], 0).map(slot)).toEqual([['2026-12-04', 'morning', true, false, false]]);
    expect(L.ordersSlots({}, new Date(2026, 11, 4, 20), [], 0).map(slot)).toEqual([['2026-12-04', 'morning', true, false, false]]);
    // ตี 6 กะเช้ายังไม่เข้า — ยังเป็นวันทำงานของเมื่อวาน
    expect(L.ordersSlots({}, new Date(2026, 11, 5, 6), [], 0).map(slot)).toEqual([['2026-12-04', 'morning', true, false, false]]);
    expect(L.ordersSlots({ 'orders-2026-12-04': rec('2026-12-04', 80) }, new Date(2026, 11, 4, 13), [], 0)[0].rec.orders).toBe(80);
  });

  it('ถามหาวันที่ลืมกรอก — กรอกแล้ว / วันหยุดไม่มีคนไม่ถาม', () => {
    const log = { 'orders-2026-12-03': rec('2026-12-03', 95) };
    const s = L.ordersSlots(log, new Date(2026, 11, 5, 8), [], 3, (d) => d !== '2026-12-02');
    expect(s.map((x) => [x.date, x.today, x.missing])).toEqual([['2026-12-04', false, true], ['2026-12-05', true, false]]);
  });

  it('กะสายทับกะเช้า — 11 โมงแถบยังเป็นของกะเช้า', () => {
    expect(L.ordersSlots({}, new Date(2026, 11, 14, 11), LATE, 0).map((s) => s.shift)).toEqual(['morning']);
  });
});

describe('หน้าสมุดกะ — ออเดอร์กะเช้ากรอก แถบงานเสร็จไม่มีช่องออเดอร์', () => {
  const html = read('team/shiftlog/index.html');
  it('มีแถบออเดอร์ก่อนแถบงานเสร็จ · บันทึกเป็นรายการ orders-<วันที่>', () => {
    expect(html).toContain('<div id="ord-bar" class="ox-bar no-print"></div>\n      <div id="ot-bar" class="ox-bar no-print"></div>\n      <div id="done-bar"');
    expect(html).toContain("e=withAcc({kind:'orders',date:d,shift:i.dataset.s,orders:+t,by:who,at:Date.now()},who);");
    const done = html.slice(html.indexOf('function renderDone(){'), html.indexOf('function doneUndo('));
    expect(done).not.toContain('data-f="orders"');
    expect(done).not.toContain('dayOrders(');
    expect(done).toContain('ordText(s.date)');
  });
});

describe('⏱ OT — แถบในสมุดกะกับตารางเลิกงาน', () => {
  it('วันที่กรอกได้ — วันนี้เฉพาะกะที่เข้างานแล้ว · เมื่อวานทุกกะ · หลังเที่ยงคืนยังเป็นวันเดิม', () => {
    expect(L.otDays(new Date(2026, 11, 4, 9), [])).toEqual({
      today: { date: '2026-12-04', shifts: ['morning'] }, yday: { date: '2026-12-03', shifts: ['morning', 'evening'] } });
    expect(L.otDays(new Date(2026, 11, 4, 20), []).today.shifts).toEqual(['morning', 'evening']);
    expect(L.otDays(new Date(2026, 11, 5, 1), []).today).toEqual({ date: '2026-12-04', shifts: ['morning', 'evening'] });
    expect(L.otDays(new Date(2026, 11, 14, 11), LATE).today.shifts).toEqual(['morning', 'evening']);   // กะสายเข้า 10:00
  });

  it('ตารางเลิกงานมี OT ของแต่ละกะ — รวมทั้งเดือนกับจำนวนวันที่มี OT แยกกะ', () => {
    const log = { 'done-2026-12-01-evening': { kind: 'done', date: '2026-12-01', shift: 'evening', time: '00:30', by: 'นี', at: 1 } };
    const none = { total: 0, staffH: 0, os: { hours: 0 } };
    const ots = { '2026-12-01|evening': { total: 9, staffH: 3, os: { hours: 6 } }, '2026-12-02|evening': { total: 1.5, staffH: 1.5, os: { hours: 0 } },
      '2026-12-02|morning': { total: 2, staffH: 2, os: { hours: 0 } } };
    const dm = L.doneMonth(log, '2026-12', [], { today: '2026-12-03', head: () => null, ot: (d, sh) => ots[d + '|' + sh] || none });
    expect(dm.rows.map((r) => [r.date, r.shift, r.ot, r.otStaff, r.otOs])).toEqual([
      ['2026-12-01', 'evening', 9, 3, 6], ['2026-12-02', 'morning', 2, 2, 0], ['2026-12-02', 'evening', 1.5, 1.5, 0]]);
    expect(dm.sum.otHours).toBe(12.5);
    expect(dm.sum.shifts.map((x) => [x.id, x.otHours, x.otDays])).toEqual([['morning', 2, 1], ['evening', 10.5, 2]]);
  });
});

describe('หน้าสมุดกะ — แผ่น ⏱ OT', () => {
  const html = read('team/shiftlog/index.html').replace(/\r\n/g, '\n'), home = read('team/index.html');
  const fn = (name) => { const i = html.indexOf('function ' + name + '('); return html.slice(i, html.indexOf('\n}\n', i) + 2); };
  it('OT รายคนลงช่องเดียวกับหน้าตารางกะ · คนเดียววันเดียวเป็นของกะที่กรอกล่าสุด', () => {
    const set = fn('otSetH');
    expect(set).toContain('if(v===null)delete data.ot[ok];else data.ot[ok]=v;');
    expect(set).toContain('delete x.otWho[name];');
    expect(set).toContain('if(v!==null){var e=otEntry(k,true);e.otWho=e.otWho||{};e.otWho[name]=who;}');
    expect(html).toContain("doneData(ym){return L.doneMonth(log(),ym,defs(),{head:headOf,ot:otOfDay,");
  });
  it('ฉันลง OT ตัวเองได้ — บัญชีพนักงาน = คนที่ผูกไว้ · บัญชีที่ใช้ร่วมกัน = ชื่อที่เลือกในเครื่อง · กดตัวเลขเดียวจบ', () => {
    expect(fn('otMe')).toContain('return isStaff()?by(e):(by(devWho())||by(e)||by(acctName()));');
    expect(html).toContain("if(b.dataset.me!==undefined){var me=otMe(),v=+b.dataset.me;if(me)otSetH(me.name,v>0?v:null);return;}");
    expect(html).toContain('<button type="button" class="who-ot');            // ปุ่ม ⏱ OT ของฉัน บนแถบชื่อ
    expect(home).toContain("'<a class=\"td-me-rm\" href=\"shiftlog/' + Q + '#ot\">⏱ ลง OT</a>'");
    expect(html).toContain("if(location.hash==='#ot'){history.replaceState(null,'',location.pathname+location.search);otOpen();}");
  });
  it('บัญชีพนักงานกรอกได้แค่ของตัวเอง + OS ประจำ + OS เสริม — พนักงานคนอื่นลงเอง', () => {
    expect(fn('otFill')).toContain('var may=function(p){return !(me&&p.name===me.name)&&(!staff||p.os);};');
  });
  it('OS เสริมใส่ชื่อทีละคน {name, n: 1, h} — ชื่อซ้ำในกะ = แก้ชั่วโมงคนเดิม · ที่อ่านแบบเก่ายังนับ 1 คน × ชม.', () => {
    const add = fn('otxAdd');
    expect(add).toContain('if(i>=0)rows[i]={name:n,n:1,h:h};else rows.push({name:n,n:1,h:h});');
    expect(add).toContain('e.ot=rows;e.otBy=who;e.otAt=Date.now();');
    expect(fn('otxSet')).toContain('if(oxEmpty(e))delete oxMap()[k];');
    expect(html).toContain('<input type="text" id="otx-n" list="otx-names"');   // ชื่อที่เคยใส่ขึ้นให้เลือก
  });
  it('แผ่นแยกจากแถบรายกะ — Esc ปิด · ช่องที่พิมพ์ค้างบันทึกก่อนปิด', () => {
    expect(html).toContain('<div class="sheet-bg no-print" id="ot-sheet" hidden>');
    expect(html).toContain("else if(!el('ot-sheet').hidden)otClose();");
    expect(fn('otClose')).toContain("if(a&&a.blur&&el('ot-sheet').contains(a))a.blur();");
  });
});

describe('หน้าตารางกะ / HR — แถว OT OS เสริม', () => {
  const roster = read('team/roster/index.html').replace(/\r\n/g, '\n'), hr = read('team/roster/hr.html');
  it('แถวขึ้นเฉพาะเมื่อมี OT · แก้ OT ในหน้าตารางกะแล้วคนกรอกเปลี่ยนตาม · บันทึกแผนไม่ลบชื่อคนกรอกมาจริง', () => {
    expect(roster).toContain("if(anyOt)h+='<tr class=\"osx-row osx-ot\">");
    expect(roster).toContain("if(f==='ot')oxOtEdited(_cDate,_cName,v);");
    expect(roster).toContain("if(f==='got'&&old!==v){delete e.gotBy;delete e.gotAt;}");
    expect(roster).toContain('if(RC.oxEmpty(e))delete s[k];else s[k]=e;');
    expect(hr).toContain("if(anyOt)h+='<tr class=\"osx-row osx-ot\">");
    expect(hr).toContain('<tr class="ox-ot-row"><th>⏱ OT (ชม.)</th>');
  });
});

describe('คนมาทำงาน (RosterCalc.headcount) — นับแบบแถวมาทำงานในตารางกะ', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const D = {
    employees: [{ name: 'ก', group: 'B', dayOff: 1 }, { name: 'ข', group: 'B', dayOff: 2 }, { name: 'ค', group: 'A', dayOff: 3 }],
    outsource: [{ name: 'โอ', group: 'B', dayOff: 0 }],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
    holidays: [{ date: '2026-12-10', name: 'หยุด' }], overrides: { '2026-12-04|ข': 'SL' },
    osExtra: { '2026-12-04|evening': { req: 3, got: 2 }, '2026-12-05|evening': { req: 4 } }, shiftDefs: [],
  };
  it('กะบ่าย (กลุ่ม B) ศ. 4 ธ.ค. — ลาป่วยไม่นับ · OS เสริมใช้มาจริง', () => {
    expect(w.RosterCalc.headcount(D, '2026-12-04', 'evening')).toEqual({ staff: 1, os: 1, extra: 2, extraReq: false, total: 4 });
  });
  it('ยังไม่กรอกมาจริงใช้ที่ขอ · วันหยุดพิเศษเหลือแต่ OS เสริม · นอกคาบได้ null', () => {
    expect(w.RosterCalc.headcount(D, '2026-12-05', 'evening')).toMatchObject({ staff: 2, os: 1, extra: 4, extraReq: true, total: 7 });
    expect(w.RosterCalc.headcount(D, '2026-12-10', 'evening').total).toBe(0);
    expect(w.RosterCalc.headcount(D, '2026-11-01', 'evening')).toBe(null);
  });

  it('คนของกะ — กลุ่มของกะวันนั้น ทำงานไหม (ลา = ไม่ทำงาน) พนักงานก่อน OS', () => {
    expect(w.RosterCalc.shiftPeople(D, '2026-12-04', 'evening')).toEqual([
      { name: 'ก', nick: '', os: false, work: true }, { name: 'ข', nick: '', os: false, work: false }, { name: 'โอ', nick: '', os: true, work: true }]);
    expect(w.RosterCalc.shiftPeople(D, '2026-12-04', 'morning').map((p) => p.name)).toEqual(['ค']);
  });

  it('OT ของกะ — รายคนตามกลุ่ม · หัวหน้าอีกกะกรอกให้ = ของกะนั้น · OS เสริมเป็นกลุ่ม', () => {
    const X = { ...D,
      ot: { '2026-12-04|ก': 2, '2026-12-04|ค': 1.5, '2026-12-04|โอ': 1, '2026-12-03|ก': 9 },
      osExtra: { '2026-12-04|evening': { got: 2, ot: [{ n: 2, h: 2 }, { n: 1, h: 0.5 }, { n: 0, h: 3 }], otNote: 'บัตร 1-3', otBy: 'นี', otAt: 5,
        otWho: { 'ค': 'นี' } } } };
    const eve = w.RosterCalc.otOf(X, '2026-12-04', 'evening');
    // ค อยู่กะเช้า (กลุ่ม A) แต่หัวหน้ากะบ่ายกรอกให้ — อยู่ต่อช่วงกะบ่าย
    expect(eve.people.map((p) => [p.name, p.h, p.os, p.by])).toEqual([['ก', 2, false, ''], ['ค', 1.5, false, 'นี'], ['โอ', 1, true, '']]);
    expect([eve.staffH, eve.os.hours, eve.os.people, eve.total, eve.note, eve.by]).toEqual([4.5, 4.5, 3, 9, 'บัตร 1-3', 'นี']);
    expect(w.RosterCalc.otOf(X, '2026-12-04', 'morning')).toMatchObject({ people: [], total: 0 });
  });

  it('OT OS เสริมใส่ชื่อ — {name, n: 1, h} นับคนละ 1 · กลุ่มแบบเก่ายังนับ · ข้อความสั้นมีชื่อก่อน', () => {
    const o = w.RosterCalc.osOt({ ot: [{ name: ' แดง ', n: 1, h: 3 }, { name: 'ดำ', h: 2.5 }, { n: 2, h: 1 }, { name: 'ขาว', n: 1, h: 0 }, null] });
    expect(o).toEqual({ names: [{ name: 'แดง', h: 3 }, { name: 'ดำ', h: 2.5 }], groups: [{ n: 2, h: 1 }], people: 4, hours: 7.5 });
    expect(w.RosterCalc.osOtText(o)).toBe('แดง 3 · ดำ 2.5 · 2 คน × 1');
    const X = { ...D, osExtra: { '2026-12-04|evening': { ot: [{ name: 'แดง', n: 1, h: 4 }] } } };
    expect(w.RosterCalc.otOf(X, '2026-12-04', 'evening')).toMatchObject({ total: 4, os: { people: 1, hours: 4, names: [{ name: 'แดง', h: 4 }] } });
  });

  it('ช่อง osExtra ว่าง — ไม่มีขอ มาจริง OT หมายเหตุ หรือคนกรอก OT', () => {
    const E = w.RosterCalc.oxEmpty;
    expect([E({}), E({ otWho: {} }), E({ ot: [] }), E(null)]).toEqual([true, true, true, true]);
    expect([E({ req: 0 }), E({ ot: [{ n: 1, h: 1 }] }), E({ otNote: 'x' }), E({ otWho: { ก: 'นี' } })]).toEqual([false, false, false, false]);
  });
});

describe('🎯 ส่งผิด / หยิบผิด — บันทึกตอนเกิด ความแม่นยำจากออเดอร์ที่กรอกทุกวัน', () => {
  const ord = (d, n) => ({ kind: 'orders', date: d, shift: 'morning', orders: n, by: 'มด', at: 1 });
  const err = (d, sh, found, x = {}) => ({ kind: 'err', date: d, shift: sh, found, type: 'item', by: 'มด', at: 2, ...x });
  const done = (d, sh) => ({ kind: 'done', date: d, shift: sh, time: '16:00', by: 'มด', at: 3 });

  it('ไม่ใช่งานค้าง — ไม่ขึ้นในรายการค้าง รายวัน หรือสรุปออเดอร์ติดปัญหา', () => {
    const log = { 'err-a': err('2026-12-02', 'morning', 'after'), [L.errqId('2026-12-02', 'evening')]: { kind: 'errq', date: '2026-12-02', shift: 'evening', ans: 'none' } };
    expect(L.openItems(log, [])).toEqual([]);
    expect(L.day(log, '2026-12-02', []).morning).toEqual([]);
    expect(L.month(log, '2026-12', []).handovers).toBe(0);
  });

  it('ความแม่นยำ = (ออเดอร์ − หลุดถึงลูกค้า) ÷ ออเดอร์ · ที่จับได้ก่อนส่งไม่หักแต่นับเป็นด่านตรวจ', () => {
    const log = {
      'orders-2026-12-01': ord('2026-12-01', 600), 'orders-2026-12-02': ord('2026-12-02', 400),
      'err-a': err('2026-12-01', 'morning', 'after', { n: 2 }),
      'err-b': err('2026-12-02', 'evening', 'before', { type: 'size' }),
      'err-c': err('2026-12-02', 'morning', 'before', { n: 3 }),
    };
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-03' });
    expect([s.orders, s.orderDays, s.escaped, s.caught, s.uncounted]).toEqual([1000, 2, 2, 4, 0]);
    expect(s.accuracy).toBe(99.8);
    expect(s.oneIn).toBe(500);
    expect(s.catchRate).toBe(67);
    expect(s.list.map((e) => e.id)).toEqual(['err-a', 'err-c', 'err-b']);   // วันที่ แล้วกะ
  });

  it('หลุดในวันที่ไม่ได้กรอกออเดอร์ — ไม่เอามาหาร บอกว่ายังไม่ครบ', () => {
    const log = { 'orders-2026-12-01': ord('2026-12-01', 500), 'err-a': err('2026-12-02', 'morning', 'after'), 'done-2026-12-02-morning': done('2026-12-02', 'morning') };
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-03' });
    expect([s.escaped, s.uncounted, s.accuracy, s.oneIn]).toEqual([1, 1, 100, null]);
    expect(s.noOrders).toEqual(['2026-12-02']);
    expect(s.partial).toBe(true);
  });

  it('ยังไม่มีออเดอร์เลย — ไม่มีตัวเลขความแม่นยำ (ไม่โชว์ 100% หลอก)', () => {
    const s = L.errMonth({ 'err-a': err('2026-12-01', 'morning', 'before') }, '2026-12', [], { today: '2026-12-05' });
    expect([s.accuracy, s.oneIn, s.catchRate]).toEqual([null, null, 100]);
  });

  it('ตอบครบไหม — กะที่ทำงานต้องตอบ "ไม่มี" หรือมีรายการ · วันนี้ยังไม่ถาม · วันหยุดไม่ถาม', () => {
    const q = (d, sh) => ({ [L.errqId(d, sh)]: { kind: 'errq', date: d, shift: sh, ans: 'none', by: 'มด', at: 1 } });
    const log = {
      ...q('2026-12-01', 'morning'), 'err-a': err('2026-12-01', 'evening', 'before'),
      ...q('2026-12-02', 'morning'),
      ...q('2026-12-04', 'morning'),   // วันนี้ตอบแล้วนับ
    };
    const worked = (d) => d !== '2026-12-03';
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-04', worked });
    expect([s.slots, s.answered]).toEqual([5, 4]);
    expect(s.unanswered.map((x) => [x.date, x.shift])).toEqual([['2026-12-02', 'evening']]);
    expect(L.errAnswer(log, '2026-12-01', 'evening')).toBe('yes');
    expect(L.errAnswer(log, '2026-12-01', 'morning')).toBe('none');
    expect(L.errAnswer(log, '2026-12-02', 'evening')).toBe('');
  });

  it('ไม่ส่ง worked มา — นับเฉพาะกะที่กดงานเสร็จแล้ว', () => {
    const log = { 'done-2026-12-01-morning': done('2026-12-01', 'morning'), 'done-2026-12-01-evening': done('2026-12-01', 'evening') };
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-05', since: '2026-12-01' });
    expect([s.slots, s.answered, s.unanswered.length]).toEqual([2, 0, 2]);
  });

  it('เริ่มนับตอบครบตั้งแต่วันแรกที่มีคนกด "ไม่มี" — เดือนก่อนมีปุ่มไม่โดนนับว่าลืม', () => {
    const q = { kind: 'errq', date: '2026-12-03', shift: 'morning', ans: 'none', by: 'มด', at: 1 };
    const all = () => true;
    expect(L.errSince({})).toBe('9999-12-31');
    expect(L.errSince({ [L.errqId('2026-12-03', 'morning')]: q })).toBe('2026-12-03');
    const log = { [L.errqId('2026-12-03', 'morning')]: q, 'err-a': err('2026-11-20', 'morning', 'before') };
    const dec = L.errMonth(log, '2026-12', [], { today: '2026-12-05', worked: all });
    expect([dec.slots, dec.answered]).toEqual([4, 1]);               // 3 ธ.ค. สองกะ + 4 ธ.ค. สองกะ
    const nov = L.errMonth(log, '2026-11', [], { today: '2026-12-05', worked: all });
    expect([nov.slots, nov.answered, nov.unanswered.length]).toEqual([1, 1, 0]);   // มีรายการ = ตอบแล้ว
    expect(L.errMonth({}, '2026-12', [], { today: '2026-12-05', worked: all }).slots).toBe(0);
  });

  it('Pareto — มากสุดก่อน พร้อม % สะสม นับเป็นออเดอร์ · ไม่เลือก = อื่น ๆ / ยังไม่รู้', () => {
    const log = {
      a: err('2026-12-01', 'morning', 'after', { type: 'size', where: 'pick', cause: 'alike', n: 3 }),
      b: err('2026-12-01', 'morning', 'before', { type: 'item', where: 'pick', cause: 'alike' }),
      c: err('2026-12-02', 'evening', 'before', { type: 'label', where: 'label' }),
      d: err('2026-12-02', 'evening', 'before', { type: 'zzz' }),
    };
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-05' });
    expect(s.byType.map((b) => [b.id, b.n, b.after, b.pct, b.cum])).toEqual([['size', 3, 3, 50, 50], ['item', 1, 0, 17, 67], ['label', 1, 0, 17, 83], ['other', 1, 0, 17, 100]]);
    expect(s.byWhere.map((b) => [b.label, b.n])).toEqual([['หยิบ', 4], ['ติดใบปะหน้า', 1], ['ยังไม่รู้', 1]]);
    expect(s.byCause[0]).toMatchObject({ id: 'alike', label: 'สินค้าคล้ายกัน / รหัสใกล้กัน', n: 4 });
    expect(s.byShift.map((b) => [b.label, b.n])).toEqual([['กะเช้า', 4], ['กะบ่าย', 2]]);
  });

  it('กะบ่ายกับกะสายเดือนเดียวกัน — แยกตามชื่อกะของวันนั้น', () => {
    const log = { a: err('2026-12-10', 'evening', 'before'), b: err('2026-12-14', 'evening', 'before') };
    expect(L.errMonth(log, '2026-12', LATE, { today: '2026-12-20' }).byShift.map((b) => b.label).sort()).toEqual(['กะบ่าย', 'กะสาย']);
  });

  it('ย้อนหลัง 6 เดือน — เก่าสุดก่อน ข้ามปีได้', () => {
    const log = { 'orders-2026-11-03': ord('2026-11-03', 200), a: err('2026-11-03', 'morning', 'after'), 'orders-2027-01-05': ord('2027-01-05', 100) };
    const t = L.errTrend(log, '2027-01', 6, [], { today: '2027-01-10' });
    expect(t.map((x) => x.ym)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
    expect(t[3]).toMatchObject({ orders: 200, escaped: 1, accuracy: 99.5, oneIn: 200 });
    expect(t[5]).toMatchObject({ orders: 100, escaped: 0, accuracy: 100 });
    expect(t[0].accuracy).toBe(null);
  });

  it('กี่ออเดอร์ — ไม่ใส่ / ใส่ผิด = 1', () => {
    expect([L.errN({}), L.errN({ n: 0 }), L.errN({ n: '4' }), L.errN({ n: 2.7 })]).toEqual([1, 1, 4, 2]);
  });
});

describe('หน้าสมุดกะ — 🎯 ส่งผิด', () => {
  const html = read('team/shiftlog/index.html');
  it('มีแท็บ ส่งผิด · ฟอร์มแยก · render วาดแท็บที่เปิดอยู่', () => {
    expect(html).toContain('data-page="err" onclick="showPage(\'err\',this)">🎯 ส่งผิด</button>');
    expect(html).toContain('<div id="page-err" class="page">');
    expect(html).toContain('<div class="sheet-bg no-print" id="err-sheet" hidden>');
    expect(html).toContain("if(curPage==='err')renderErr();");
  });
  it('ปิดกะ — แถวงานเสร็จถามว่ามีส่งผิดไหม · กดไม่มีบันทึก errq ของกะนั้น', () => {
    expect(html).toContain("'<button type=\"button\" class=\"btn-s\" onclick=\"doneUndo('+k+')\">↺ ยังไม่เสร็จ</button>'+errAskHtml(s.date,s.shift)");
    expect(html).toContain("log()[L.errqId(d,sh)]={kind:'errq',date:d,shift:sh,ans:'none',by:who,at:Date.now()}");
  });
  it('บันทึกเป็นรายการ err-<สุ่ม> ไม่มีช่องชื่อคนผิด · กำลังกรอกอยู่ไม่ดึงฉบับใหม่ทับ', () => {
    expect(html).toContain("log()['err-'+L.newId(new Date())]=rec;");
    expect(html).not.toMatch(/id="er-(who|person|staff)"/);
    expect(html).toContain("canApply:function(){return !_editId&&el('err-sheet').hidden;}");
  });
  it('ออเดอร์ติดปัญหา — ปุ่มนับเป็นส่งผิด ผูกกลับด้วย src', () => {
    expect(html).toContain("onclick=\"errFromOrder('+id+')\"");
    expect(html).toContain("errNew(e.date,e.shift,{src:id,order:e.order||'',sku:it?it.sku:'',found:'before'});");
  });
});

describe('🎯 ส่งผิด — ปิดกะถามเฉพาะที่จับได้ · ลูกค้าได้ของผิดรู้ทีหลังจาก Logis', () => {
  const err = (d, sh, found, x = {}) => ({ kind: 'err', date: d, found, type: 'item', by: 'มด', at: 2, ...(sh ? { shift: sh } : {}), ...x });

  it('รายการหลุดถึงลูกค้าที่ลงวันที่กะนี้ ไม่นับเป็นคำตอบของกะ — ตอนปิดกะยังไม่มีใครรู้', () => {
    const log = { a: err('2026-12-01', 'morning', 'after'), b: err('2026-12-01', 'evening', 'before') };
    expect(L.errAnswer(log, '2026-12-01', 'morning')).toBe('');
    expect(L.errAnswer(log, '2026-12-01', 'evening')).toBe('yes');
    expect(L.errOf(log, '2026-12-01', 'morning', 'before')).toEqual([]);
    expect(L.errOf(log, '2026-12-01', 'morning')).toHaveLength(1);
  });

  it('ไม่รู้กะ — นับในความแม่นยำ แยกเป็น "ไม่รู้กะ" ในกราฟกะ ไม่ไปลงกะบ่าย', () => {
    const log = { 'orders-2026-12-02': { kind: 'orders', date: '2026-12-02', orders: 100, by: 'มด', at: 1 }, a: err('2026-12-02', '', 'after') };
    const s = L.errMonth(log, '2026-12', [], { today: '2026-12-05' });
    expect([s.escaped, s.accuracy]).toEqual([1, 99]);
    expect(s.byShift.map((b) => b.label)).toEqual([L.ERR_NO_SHIFT]);
    expect(L.errAnswer(log, '2026-12-02', 'evening')).toBe('');
  });

  it('เดือนที่เพิ่งจบยังรอเรื่องจาก Logis อีก 7 วัน — เลยแล้วถือว่านิ่ง', () => {
    expect(L.errMonth({}, '2026-11', [], { today: '2026-12-07' })).toMatchObject({ settling: true, waitUntil: '2026-12-07' });
    expect(L.errMonth({}, '2026-11', [], { today: '2026-12-08' }).settling).toBe(false);
    expect(L.errMonth({}, '2026-12', [], { today: '2026-12-05' }).settling).toBe(false);   // เดือนนี้ยังไม่จบ ไม่ติดป้าย
    expect(L.errTrend({}, '2026-12', 2, [], { today: '2026-12-05' }).map((x) => x.settling)).toEqual([true, false]);
  });

  it('วันที่ยังไม่กรอกออเดอร์ นับตั้งแต่วันแรกที่มีคนกรอก — เดือนก่อนมีช่องไม่โดนนับว่าลืม', () => {
    const done = (d) => ({ kind: 'done', date: d, shift: 'morning', time: '16:00', by: 'มด', at: 3 });
    const log = { 'done-2026-11-20-morning': done('2026-11-20'), 'done-2026-12-02-morning': done('2026-12-02'), 'done-2026-12-03-morning': done('2026-12-03'),
      'orders-2026-12-02': { kind: 'orders', date: '2026-12-02', orders: 50, by: 'มด', at: 1 } };
    expect(L.errMonth(log, '2026-11', [], { today: '2026-12-05' }).noOrders).toEqual([]);
    expect(L.errMonth(log, '2026-12', [], { today: '2026-12-05' }).noOrders).toEqual(['2026-12-03']);
  });

  it('เลขออเดอร์จากข้อความที่วางมาจาก LINE', () => {
    expect(L.errOrderId('ออเดอร์ cr-94576 ลูกค้าได้ 6FT')).toBe('CR-94576');
    expect(L.errOrderId('แจ้งค่ะ AA-928761\nสั่ง 5FT')).toBe('AA-928761');
    expect(L.errOrderId('โทร 081-2345678')).toBe('');   // เบอร์โทรไม่ใช่เลขออเดอร์
    expect(L.errOrderId('ลูกค้าได้ของผิด')).toBe('');
  });
});

describe('หน้าสมุดกะ — ปุ่มลูกค้าได้ของผิด (Logis แจ้ง เราบันทึกเอง)', () => {
  const html = read('team/shiftlog/index.html');
  it('ต่องานกับแท็บส่งผิดมีปุ่ม ＋ ลูกค้าได้ของผิด เปิดฟอร์มเลือกหลุดถึงลูกค้า ไม่รู้กะ', () => {
    expect(html.match(/errNew\('','',\{found:'after',noShift:true\}\)"[^>]*>＋ ลูกค้าได้ของผิด/g)).toHaveLength(3);   // ต่องาน + แท็บส่งผิดบนคอม + แถบล่างบนมือถือ
    expect(html).toContain("🎯 กะนี้จับได้ว่าหยิบผิด / แพ็คผิดไหม? (ก่อนส่ง)");
    expect(html).not.toContain('กะนี้เจอส่งผิด');
  });
  it('วางข้อความ LINE แล้วเติมเลขออเดอร์ · ไม่รู้กะไม่เก็บ shift', () => {
    expect(html).toContain("function errPasteOrder(){var id=L.errOrderId(el('er-text').value);");
    expect(html).toContain("if(el('er-shift').value)rec.shift=el('er-shift').value;else delete rec.shift;");
  });
});

describe('ต่องานแล้วไม่ได้จบที่ส่งออกเสมอ — 📅 เลื่อนส่ง / ✕ ยกเลิก', () => {
  const ord = () => ({ date: '2026-12-08', shift: 'evening', kind: 'order', order: 'CR-95839', reason: 'qa', open: true, by: 'มด', at: 1 });
  it('เลื่อนส่ง — ปิดงาน เก็บวันใหม่ และต่อบรรทัดเหตุผลท้ายอัปเดต (หน้า Logis เห็น)', () => {
    const e = L.closeAs(ord(), 'postponed', { by: 'แดง', at: 5, to: '2026-12-15', why: '  ลูกค้าขอเลื่อน ' });
    expect(e).toMatchObject({ open: false, result: 'postponed', postponeTo: '2026-12-15', closedBy: 'แดง', closedAt: 5 });
    expect(e.updates).toEqual([{ by: 'แดง', at: 5, text: '📅 เลื่อนส่งเป็น อ. 15 ธ.ค. 2569 · ลูกค้าขอเลื่อน' }]);
    expect(L.resultOf(e)).toEqual({ id: 'postponed', label: 'เลื่อนส่ง' });
  });
  it('เลื่อนส่งยังไม่รู้วัน · วันที่ผิดรูปไม่เก็บ', () => {
    const e = L.closeAs(ord(), 'postponed', { by: 'แดง', at: 5, to: '15/12' });
    expect(e.postponeTo).toBeUndefined();
    expect(e.updates[0].text).toBe('📅 เลื่อนส่ง');
  });
  it('ยกเลิก — อัปเดตเดิมยังอยู่ · ส่งออกแล้วไม่ต่อบรรทัด', () => {
    const e = Object.assign(ord(), { updates: [{ by: 'มด', at: 2, text: 'แจ้ง Logis แล้ว' }] });
    L.closeAs(e, 'cancelled', { by: 'นี', at: 6, why: 'ลูกค้ายกเลิก' });
    expect(e.result).toBe('cancelled');
    expect(e.updates.map((u) => u.text)).toEqual(['แจ้ง Logis แล้ว', '✕ ยกเลิกออเดอร์ · ลูกค้ายกเลิก']);
    const s = L.closeAs(ord(), 'shipped', { by: 'นี', at: 7 });
    expect(s.result).toBe('shipped');
    expect(s.updates).toBeUndefined();
    expect(L.closeAs(ord(), 'nope', {}).result).toBe('shipped');
  });
  it('เรื่องอื่น (ไม่ใช่ออเดอร์) ปิดเป็นเสร็จ ไม่มีผล · เปิดกลับล้างผลแต่เก็บประวัติ', () => {
    const h = L.closeAs({ kind: 'handover', open: true, result: 'x' }, 'postponed', { by: 'ก', at: 1, to: '2026-12-15' });
    expect(h.result).toBeUndefined();
    expect(h.postponeTo).toBeUndefined();
    const e = L.reopen(L.closeAs(ord(), 'postponed', { by: 'แดง', at: 5, to: '2026-12-15' }));
    expect(e).toMatchObject({ open: true });
    expect(e.result).toBeUndefined();
    expect(e.postponeTo).toBeUndefined();
    expect(e.closedAt).toBeUndefined();
    expect(e.updates).toHaveLength(1);
  });
  it('สรุปเดือนนับ ส่งออก / เลื่อนส่ง / ยกเลิก แยกกัน · ของเก่าที่ไม่มีผลนับเป็นส่งออก', () => {
    const log = {
      a: L.closeAs(ord(), 'postponed', { by: 'ก', at: new Date(2026, 11, 9).getTime() }),
      b: L.closeAs(ord(), 'cancelled', { by: 'ก', at: new Date(2026, 11, 9).getTime() }),
      c: L.closeAs(ord(), 'shipped', { by: 'ก', at: new Date(2026, 11, 9).getTime() }),
      d: Object.assign(ord(), { open: false, closedAt: new Date(2026, 11, 9).getTime() }),
      e: ord(),
    };
    expect(L.month(log, '2026-12', [])).toMatchObject({ orders: 5, open: 1, shipped: 2, postponed: 1, cancelled: 1 });
  });
  it('หน้า: แถวมีปุ่ม ส่งแล้ว / เลื่อน / ยกเลิก + ป๊อปอัปเหตุผล · หน้า Logis มีป้ายเลื่อนส่ง', () => {
    const html = read('team/shiftlog/index.html');
    expect(html).toContain(String.raw`onclick="closeOther('+id+',\'postponed\')"`);
    expect(html).toContain(String.raw`onclick="closeOther('+id+',\'cancelled\')"`);
    // เลื่อน = ปุ่มเหลือง · ยกเลิก = ปุ่มแดง (ทั้งโหมดสว่างและมืด)
    expect(html).toContain(String.raw`class="btn-s post" onclick="closeOther('+id+',\'postponed\')"`);
    expect(html).toContain(String.raw`class="btn-s void" onclick="closeOther('+id+',\'cancelled\')"`);
    expect(html).toMatch(/\.btn-s\.post\{background:#fef3c7/);
    expect(html).toMatch(/\.btn-s\.void\{background:#fee2e2/);
    expect(read('team/team-dark.css')).toMatch(/\.btn-s\.post\{[^}]*\}\s*\n.*\.btn-s\.void\{/);
    expect(html).toContain('<div class="sheet-bg no-print" id="cl-sheet" hidden>');
    expect(html).toContain("L.closeAs(e,r,{by:author(),to:r==='postponed'?el('cl-to').value:'',why:el('cl-text').value});");
    expect(read('team/shiftlog/logis.html')).toContain("e.result==='postponed'?'<span class=\"st st-post\">📅 เลื่อนส่ง</span>'");
  });
  it('ฐานส่งให้ Logis มีช่อง result กับ updates อยู่แล้ว — เลื่อน / ยกเลิกไม่ต้องแก้ฐาน', () => {
    const sql = fs.readFileSync(path.resolve(__dirname, '../../supabase/team.sql'), 'utf8');
    expect(sql).toMatch(/'reason', 'logis', 'text', 'updates', 'open', 'result'/);
  });
});

describe('สมุดกะ — กรอกแยกฝั่ง กะเช้า | กะบ่าย', () => {
  const html = read('team/shiftlog/index.html');
  it('แถบ OS เสริม / ออเดอร์ / OT / งานเสร็จ อยู่ในก้อนเดียวที่มีหัวคอลัมน์กะ', () => {
    const i = html.indexOf('<div id="ssplit" class="ssplit no-print" hidden>');
    expect(i).toBeGreaterThan(0);
    const box = html.slice(i, html.indexOf('</details>', i));
    ['ss-h', 'ox-bar', 'ord-bar', 'ot-bar', 'done-bar'].forEach(id => expect(box).toContain('id="' + id + '"'));
  });
  it('คอลัมน์เรียงตามกะของวันนี้ แต่ละรายการลงคอลัมน์ของกะตัวเอง', () => {
    expect(html).toContain('var ids=L.shiftsOn(nowShift().date,defs()).map(function(x){return x.id;});');
    expect(html).toContain("var by={};slots.forEach(function(s){by[s.shift]=(by[s.shift]||'')+fn(s);});");
    ['L.oxSlots(', 'L.ordersSlots(', 'L.doneSlots('].forEach(f => expect(html).toContain('bar.innerHTML=ssSplit(ssBack(' + f));
    // OT กางช่องกรอกในฝั่งของกะนั้น
    expect(html).toContain("onclick=\"otOpen('+jsAttr(dy.date)+','+jsAttr(id)+')\"");
  });
  it('จอแคบเหลือฝั่งเดียว เปิดที่กะตอนนี้ กดหัวกะสลับ · จุดส้มบอกว่าอีกฝั่งยังมีช่องค้าง', () => {
    expect(html).toContain('@container (max-width:620px)');
    expect(html).toContain('.ssplit[data-show="0"] .shc[data-col="1"],.ssplit[data-show="1"] .shc[data-col="0"]{display:none}');
    expect(html).toContain('_ssShow=Math.max(0,ids.indexOf(my?my.shifts[0].id:n.shift));');   // พนักงานเปิดที่กะของตัวเอง
    expect(html).toContain('.ss-tab.need:not(.on) .ss-dot{display:inline-block}');
  });
  it('ไม่มีอะไรให้กรอก ซ่อนทั้งก้อน · ทุกแถบเรียก ssMark หลังวาด', () => {
    expect(html).toContain("w.hidden=!any;el('ss-box').hidden=!any;if(!any)return;");
    ['renderOx', 'renderOrd', 'renderOt', 'renderDone'].forEach(fn => {
      const at = html.indexOf('function ' + fn + '(){');
      const body = html.slice(at, html.indexOf('\n}\n', at));
      expect(body).toContain('ssMark();');
    });
  });
});

describe('สมุดกะ — ตรวจตามกฎ web-design-guidelines (ใช้ง่ายทุกเครื่อง)', () => {
  const html = read('team/shiftlog/index.html');
  it('1 แท็บอยู่ในที่อยู่เว็บ — รีเฟรช / ส่งลิงก์ต่อแล้วเปิดแท็บเดิม · ต่องานไม่มี #', () => {
    expect(html).toContain("var _h=id==='log'?'':'#'+id;if(location.hash!==_h)history.replaceState(null,'',location.pathname+location.search+_h);");
    expect(html).toContain("if(/^#(day|month|rep|req)$/.test(location.hash))showPage(location.hash.slice(1));");
    expect(html).toContain("if(location.hash==='#err')showPage('err');");
  });
  it('2 ฟอร์มบนมือถือ เลื่อนสุดแล้วหน้าข้างหลังไม่เลื่อนตาม', () => {
    expect(html).toMatch(/\.sheet-b\{[^}]*overscroll-behavior:contain/);
    expect(html).toMatch(/\.sheet-bg\{[^}]*overscroll-behavior:contain/);
  });
  it('3 ช่อง เพราะ ในฟอร์มเลื่อน / ยกเลิก มีชื่อ', () => {
    expect(html).toContain('<input id="cl-text" type="text" maxlength="200" autocomplete="off" aria-label="เพราะ (พิมพ์เอง)"');
  });
  it('4 แถวรายการปัญหาในรายงาน กดด้วยคีย์บอร์ดได้ (วันที่เป็นปุ่ม)', () => {
    expect(html).toContain('<button type="button" class="btn-link rp-plink" onclick="event.stopPropagation();repPick(');
  });
  it('5 ปุ่มสัญลักษณ์ ⓘ ✓ ＋ ✕ ‹ › มีชื่อปุ่ม', () => {
    const bad = (html.match(/<button[^>]*>(ⓘ|✓|＋|✕|×|‹|›|✎)<\/button>/g) || []).filter(b => !/aria-label=/.test(b));
    expect(bad).toEqual([]);
  });
  it('6 กรอกผิด = ข้อความแดงใต้ช่อง แทนกล่องเด้ง · ปิดฟอร์มแล้วหาย (ตัวช่วยอยู่ใน team-ui.js ใช้ทุกหน้า)', () => {
    expect(html).toContain('<script src="../team-ui.js"></script>');
    expect(html).not.toContain('function fieldErr(');
    // เหลือกล่องเด้งแค่รายการถูกคนอื่นลบไปแล้ว + พนักงานกดลบรายการของคนอื่น (ไม่มีช่องให้ขึ้นข้อความใต้)
    expect((html.match(/alert\(/g) || []).length).toBe(2);
    expect(html).toContain("alert('ลบได้เฉพาะรายการที่คุณบันทึกเอง");
    ['ใส่เลขออเดอร์', 'เลือกว่าติดเพราะอะไร', 'ใส่เรื่องที่ต้องตามต่อ', 'เลือกว่าผิดแบบไหน', 'ใส่เวลาที่งานเสร็จ เช่น 23:10', 'ใส่เป็นจำนวนคน 0–99']
      .forEach(m => expect(html).toContain("'" + m + "');"));
    ['function closeForm(saved)', 'function clClose()', 'function errClose(saved)'].forEach(fn => {
      const at = html.indexOf(fn);
      expect(html.slice(at, html.indexOf('\n', html.indexOf('sheet-open', at)))).toContain('fieldErrOff();');
    });
  });
  it('6 ช่องที่วาดใหม่หลังกรอกผิด — จำช่องไว้ด้วย selector แล้วชี้ช่องใหม่', () => {
    expect(html).toContain("var sel=fieldSel(i);_rq.next=null;renderReq();fieldErr(sel,'ใส่เป็นตัวเลข');");
  });
  it('7 กดปุ่มรัวๆ บนมือถือไม่ซูม (หน้าเว็บยังซูมสองนิ้วได้)', () => {
    expect(read('team/team-ui.js')).toContain('button,a,label,input,select,textarea,summary,[role=button],[onclick]{touch-action:manipulation}');
    expect(html).not.toMatch(/user-scalable=no|maximum-scale=1/);
  });
  it('8 หัวข้อทุกกล่องเป็นหัวข้อจริงสำหรับโปรแกรมอ่านจอ', () => {
    expect(html).not.toContain('<div class="card-title');
    expect((html.match(/<div role="heading" aria-level="3" class="card-title/g) || []).length).toBeGreaterThanOrEqual(21);
  });
});

describe('สมุดกะ — มือถือใช้ง่าย: ปุ่มบนสุด · รายกะพับไว้ · ปิดกะแผ่นเดียว · เลือกชื่อครั้งเดียว', () => {
  const html = read('team/shiftlog/index.html');
  const fn = (name) => { const at = html.indexOf('function ' + name + '('); return html.slice(at, html.indexOf('\n}\n', at) + 2); };
  const DEF = [{ from: '2020-01-01', shifts: {
    morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะบ่าย', start: '16:00', end: '24:00' } } }];
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const target = (log, now) => new Function('L', 'WmsShifts', 'log', 'defs', 'hhmm',
    'var CS_GRACE=120;' + fn('csSlots') + fn('csTarget') + 'return csTarget;')(
    L, win.WmsShifts, () => log, () => DEF, (t) => pad(t.getHours()) + ':' + pad(t.getMinutes()))(now);
  const done = (d, sh, time) => ({ ['done-' + d + '-' + sh]: { kind: 'done', date: d, shift: sh, time } });

  it('ปุ่มบันทึกอยู่ก่อนช่องรายกะ · ช่องรายกะอยู่ใน <details> · ปุ่มปิดกะอยู่ท้ายหน้า', () => {
    const log = html.slice(html.indexOf('<div id="page-log"'), html.indexOf('<!-- ═══ ย้อนดูรายวัน'));
    const act = log.indexOf('<div class="act-bar no-print">'), box = log.indexOf('<details id="ss-box"');
    expect(act).toBeGreaterThan(0);
    expect(box).toBeGreaterThan(act);
    expect(log.indexOf('<div id="ssplit"')).toBeGreaterThan(box);
    expect(log.indexOf('<div id="close-bar"')).toBeGreaterThan(log.indexOf('<div id="open-list">'));
    expect(log).toContain("errNew('','',{found:'before'})");   // หยิบ/แพ็คผิด กดได้ตั้งแต่ตอนเกิด
  });
  it('บรรทัดที่พับบอกว่าลืมกรอกย้อนหลังกี่อย่าง (แถว .miss) · จอคอมกางไว้ · มือถือปุ่มปิดกะอยู่เหนือเมนูล่าง', () => {
    expect(html).toContain("var miss=w.querySelectorAll('.oxr.miss').length;");
    ['need miss\':s.got', '<div class="oxr need miss"><span class="oxr-t">⚠ ลืมกรอกออเดอร์', '<div class="oxr need miss"><span class="oxr-t">⚠ ลืมกด งานเสร็จ']
      .forEach((x) => expect(html).toContain(x));
    expect(html).toContain("if(window.matchMedia&&matchMedia('(min-width:1024px)').matches)el('ss-box').open=true;");
    expect(html).toContain('html.tsh-on .close-bar{bottom:calc(76px + env(safe-area-inset-bottom))}');
  });
  it('ปิดกะ: กะที่เพิ่งเลิกไม่เกิน 2 ชม.ก่อน · ไม่มีก็กะที่ยังไม่เลิก · ปิดครบแล้วโชว์กะล่าสุด', () => {
    const t = (log, h, m) => { const x = target(log, new Date(2026, 11, 15, h, m || 0)); return x.shift + (x.rec ? '✓' : ''); };
    expect(t({}, 11)).toBe('morning');
    expect(t({}, 16, 30)).toBe('morning');                       // เพิ่งเลิกกะเช้า ยังไม่ปิด
    expect(t({}, 18, 30)).toBe('evening');                       // เลิกเกิน 2 ชม. — ปิดย้อนหลังในรายกะ
    expect(t(done('2026-12-15', 'morning', '16:05'), 16, 30)).toBe('evening');
    expect(t(done('2026-12-15', 'morning', '15:40'), 12)).toBe('morning✓');
    // หลังเที่ยงคืนยังเป็นวันทำงานของเมื่อวาน — กะบ่ายเพิ่งเลิก
    const y = target({}, new Date(2026, 11, 16, 0, 40));
    expect(y.date + ' ' + y.shift).toBe('2026-12-15 evening');
  });
  it('แผ่นปิดกะบันทึกลงที่เดียวกับแถบรายกะ — งานเสร็จ / ออเดอร์ / ไม่มีหยิบผิด / OS เสริม / ส่งต่อ', () => {
    const save = fn('csSave');
    ['log()[L.doneId(d,s)]=rec;', 'log()[L.ordersId(d)]=o;', "log()[L.errqId(d,s)]={kind:'errq',date:d,shift:s,ans:'none',by:who,at:at};",
      "e.got=n;e.gotAt=at;e.gotBy=who;", "log()[L.newId(new Date())]={kind:'handover',date:d,shift:s,text:hand,open:true,by:who,at:at};"]
      .forEach((x) => expect(save).toContain(x));
    // หยิบผิดต้องกดตอบ ไม่เลือกไว้ให้ก่อน · มี → เปิดฟอร์มส่งผิด · มี OT → เปิดช่อง OT รายคน
    expect(save).toContain("if(csHas('cs-err')&&!er){fieldErr('#cs-err-g','กด ไม่มี หรือ มี');return;}");
    expect(save).toContain("if(er==='yes'){errNew(d,s,{found:'before'});");
    expect(save).toContain("else if(ot==='yes')otOpen(d,s);");
    expect(html).toContain('<div class="sheet-bg no-print" id="cs-sheet" hidden>');
  });
  it('บันทึกในชื่อ: ชื่อที่เลือกในเครื่องนี้ก่อน ไม่มีใช้ชื่อบัญชี · ชื่อที่จำไว้ไม่ได้ทำงานกะนั้น ต้องเลือกใหม่', () => {
    expect(html).toContain("var WHO_KEY='wms:team:slWho';");
    expect(html).toContain('function author(){return isStaff()?acctName():(devWho()||acctName());}');
    expect(fn('csWhoDef')).toContain('return {cur:w,ask:!ppl.some(function(p){return p.work&&whoVal(p)===w;})};');
    expect(fn('csSave')).toContain("if(wv==='?'){fieldErr('#cs-who','เลือกชื่อคนปิดกะ');return;}");
  });
  it('บัญชีพนักงาน: บันทึกในชื่อบัญชีเสมอ ไม่มีช่องเลือกชื่อ · ลบได้แค่ของตัวเอง · รู้บัญชีแล้ววาดแถบชื่อใหม่', () => {
    expect(fn('whoOpts')).toContain("if(isStaff())return '';");
    expect(fn('mayDelete')).toContain("if(!isStaff()||String((e&&e.by)||'')===acctName())return true;");
    expect(fn('delEntry')).toContain('if(!e||!mayDelete(e))return;');
    expect(fn('errDel')).toContain('!mayDelete(log()[_errEdit])');
    expect(html).toContain('TeamGate.ready.then(function(){_ssShow=null;render();});');
    expect(html).toContain("txt=info.staff?'พนักงานแก้ได้แค่สมุดกะ");
  });
  it('สีโหมดมืดของปุ่มปิดกะ / ไม่มี-มี', () => {
    const dark = read('team/team-dark.css');
    expect(dark).toContain('.rc.on[data-g=no]{background:#143A2E');
    expect(dark).toContain(':is(.close-bar.late,.ss-miss)');
  });
});

describe('สมุดกะ — บันทึกไม่พลาด: กะของคนบันทึก · มีทั้งหยิบผิดและ OT · OT ที่ยังไม่ตอบ', () => {
  const html = read('team/shiftlog/index.html').replace(/\r\n/g, '\n');
  const fn = (name) => { const at = html.indexOf('function ' + name + '('); return html.slice(at, html.indexOf('\n}\n', at) + 2); };
  const line = (name) => { const at = html.indexOf('function ' + name + '('); return html.slice(at, html.indexOf('\n', at)); };
  const who = (mine, d, h, m = 0, defs = LATE) => { const x = L.entryShift(new Date(2026, 11, d, h, m), defs, mine); return x.date + ' ' + x.shift; };

  it('กะสายทับกะเช้า — คนกะเช้าบันทึกตอนบ่ายได้กะเช้า · คนกะสายได้กะสาย · ไม่รู้ว่าใครใช้กะตอนนี้', () => {
    expect(who('morning', 23, 12, 50)).toBe('2026-12-23 morning');
    expect(who('evening', 23, 12, 50)).toBe('2026-12-23 evening');
    expect(who('', 23, 12, 50)).toBe('2026-12-23 evening');
    expect(who('อะไรไม่รู้', 23, 12, 50)).toBe('2026-12-23 evening');
    expect(who('morning', 23, 17, 30)).toBe('2026-12-23 morning');   // อยู่ต่อหลังเลิกกะ
  });
  it('คนกะสายมาก่อนเวลาเข้า / ก่อนกะเช้าเข้า — ใช้กะตอนนี้เหมือนเดิม', () => {
    expect(who('evening', 23, 9)).toBe('2026-12-23 morning');
    expect(who('morning', 23, 6, 50)).toBe('2026-12-22 evening');
    expect(who('morning', 5, 0, 30, [])).toBe('2026-12-04 evening');   // กะบ่ายเลิกเที่ยงคืน
  });
  it('หน้า: ฟอร์มออเดอร์ / เรื่องอื่น / หยิบผิด ตั้งกะจากกลุ่มของคนบันทึกในตารางกะ', () => {
    const w = {};
    for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
    const data = { shiftDefs: LATE, periods: [{ id: 'p', start: '2026-12-13', groupA: 'morning' }],
      employees: [{ name: 'ก', group: 'A', dayOff: 0 }, { name: 'ข', group: 'B', dayOff: 0 }], outsource: [{ name: 'โอ', group: 'B', dayOff: 0 }] };
    const g = new Function('window', 'RosterCalc', 'RosterPeople', 'data', line('otPeople') + '\n' + html.split(line('otPeople') + '\n')[1].split('\n')[0] + '\n' +
      fn('groupShift') + 'return groupShift;')(w, w.RosterCalc, w.RosterPeople, data);
    expect(['ก', 'ข', 'โอ', 'ไม่มีชื่อนี้'].map((n) => g('2026-12-23', n))).toEqual(['morning', 'evening', 'evening', '']);
    expect(g('2026-12-01', 'ก')).toBe('');                           // ไม่อยู่ในคาบไหน
    expect(fn('resetForm')).toContain('var now=entryShift();');
    expect(fn('errNew')).toContain('var cur=entryShift();');
    expect(line('entryShift')).toContain("me?groupShift(n.date,me.name):''");
  });
  it('ปิดกะตอบ มี ทั้งหยิบผิดและ OT — ปิดฟอร์มหยิบผิดแล้วเปิดแผ่น OT ครั้งเดียว · เปิดฟอร์มเองไม่เด้ง', () => {
    expect(fn('csSave')).toContain("if(ot==='yes')_errThen=function(){otOpen(d,s);};}");
    const box = { hidden: false }, calls = [];
    const run = new Function('el', 'document', 'fieldErrOff', 'confirm', 'calls',
      "var _errEdit=null,_errSrc='',_errDirty=false,_errThen=function(){calls.push('ot');};" + fn('errClose') +
      "return {close:errClose,dirty:function(v){_errDirty=v;}};");
    let ok = false;
    const f = run(() => box, { body: { classList: { remove() {} } } }, () => {}, () => ok, calls);
    f.dirty(true); f.close(); expect([calls.length, box.hidden]).toEqual([0, false]);   // กด ยกเลิก — ยังอยู่ในฟอร์ม
    ok = true; f.close(); expect([calls.length, box.hidden]).toEqual([1, true]);
    f.close(true); expect(calls.length).toBe(1);
    expect(fn('errNew')).toContain('_errThen=null;');
    expect(fn('errEdit')).toContain('_errThen=null;');
  });
  it('OT ของฉัน — ยังไม่ตอบไม่ไฮไลต์ "ไม่มี" · ตอบแล้ว (otans) ถึงเป็นสีเขียว', () => {
    const fill = fn('otFill');
    expect(fill).toContain("oa=log()['otans-'+d+'-'+me.name],ans=!!oa&&oa.kind==='otans'");
    expect(fill).toContain('var on=v?mine&&mh===v:!mh&&ans;');
    expect(fill).toContain("!mh&&!ans?'<span class=\"hint\">ยังไม่ได้ตอบ");
  });
});
