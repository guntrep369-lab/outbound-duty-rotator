// คลังของใช้ทีม — ตัวคิด (store.js) + หน้า store/index.html ต่อกับแอปทีมถูกที่ · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/store/store.js');
const TS = globalThis.TeamStore;

const T = '2026-12-11';
const item = (id, o) => ({ id, name: 'ของสมมติ ' + id, unit: 'ชิ้น', cat: '', size: '', place: '', barcode: '', min_qty: 0, price: 0, lead_days: 7, sort: 0, note: '', active: true, qty: 0, ...o });
let seq = 0;
const mv = (day, it, kind, qty, o) => ({ id: ++seq, day, at: day + 'T03:00:00Z', item: it, kind, qty, who: '', doc: '', note: '', po: null, undo: null, batch: seq, by: 'บี', ...o });

describe('store.js — ตัวคิดคลังของใช้', () => {
  it('live: แถวที่กลับรายการแล้ว + แถวกลับ ไม่นับ · undone บอกว่าแถวไหนถูกกลับ', () => {
    seq = 0;
    const ms = [mv(T, 'S0001', 'out', -5), mv(T, 'S0001', 'out', -3), mv(T, 'S0001', 'undo', 3, { undo: 2 })];
    const L = TS.live(ms);
    expect(L.list.map((m) => m.id)).toEqual([1]);
    expect(L.undone).toEqual({ 2: 3 });
  });

  it('plan: ใช้ต่อวันจากเบิก − คืน · อย่างน้อย 7 วัน · ค้างรับในใบสั่งหักจากที่แนะนำ · สถานะ หมด / ใกล้หมด / ควรสั่ง / กำลังมา', () => {
    seq = 0;
    const items = [
      item('S0001', { qty: 40, min_qty: 20, lead_days: 5 }),   // ใช้ 10/วัน เหลือ 4 วัน → ควรสั่ง
      item('S0002', { qty: 0, min_qty: 5 }),                    // หมด
      item('S0003', { qty: 3, min_qty: 5 }),                    // ใกล้หมด แต่มีของกำลังมา 10
      item('S0004', { qty: 100 }),                              // ไม่มีจุดสั่ง ไม่ได้ใช้ → พอ
      item('S0005', { qty: 9, active: false }),                 // เลิกใช้ → ไม่อยู่ในแผน
    ];
    const moves = [];
    for (let d = 0; d < 10; d++) moves.push(mv(TS.addDays(T, -d), 'S0001', 'out', -11));
    moves.push(mv(TS.addDays(T, -1), 'S0001', 'ret', 10));      // คืน 10 → ใช้จริง 100 ใน 10 วัน
    const po = [{ id: 1, status: 'part', lines: [{ item: 'S0003', qty: 15, got: 5, price: 1 }] }, { id: 2, status: 'cancel', lines: [{ item: 'S0004', qty: 9, got: 0, price: 1 }] }];
    const P = TS.plan(items, moves, po, { today: T, from: TS.addDays(T, -60), days: 30, cover: 30 });
    const by = Object.fromEntries(P.map((r) => [r.id, r]));
    expect(Object.keys(by)).toEqual(['S0001', 'S0002', 'S0003', 'S0004']);
    expect(by.S0001).toMatchObject({ per: 10, left: 4, onOrder: 0, status: 'order', suggest: 330, span: 10 });   // 10×(5+30)+20−40
    expect(by.S0001.by).toBe(TS.addDays(T, -3));                 // ถึงจุดสั่งใน 2 วัน − รอของ 5 วัน = เลยมา 3 วัน
    expect(by.S0002).toMatchObject({ status: 'out', per: 0, left: null, suggest: 10 });          // ไม่มีประวัติใช้ → จุดสั่ง × 2
    expect(by.S0003).toMatchObject({ status: 'wait', onOrder: 10, suggest: 0 });
    expect(by.S0004).toMatchObject({ status: 'ok', suggest: 0 });
    expect(P.filter(TS.needsOrder).map((r) => r.id)).toEqual(['S0001', 'S0002']);
    // หมดแต่สั่งไว้พอแล้ว (ค้างรับ ≥ ที่ต้องการ) = ไม่ต้องสั่งซ้ำ · หมดและยังไม่ได้สั่ง = ต้องสั่ง
    expect(TS.needsOrder({ status: 'out', suggest: 0, onOrder: 12 })).toBe(false);
    expect(TS.needsOrder({ status: 'out', suggest: 0, onOrder: 0 })).toBe(true);
    // ข้อมูลน้อยกว่า 7 วัน หารด้วย 7 กันตกใจ
    const P2 = TS.plan([item('S0001', { qty: 50 })], [mv(T, 'S0001', 'out', -14)], [], { today: T, days: 30 });
    expect(P2[0]).toMatchObject({ per: 2, span: 7, left: 25 });
  });

  it('month + running: ยกมา รับ เบิก คืน ปรับ คงเหลือ มูลค่า · คงเหลือหลังแต่ละแถว · รายการที่กลับแล้วไม่นับ', () => {
    seq = 0;
    const items = [item('S0001', { price: 2, qty: 75 }), item('S0002', { price: 10, qty: 0, active: false })];
    const from = '2026-11-01';
    const moves = [
      mv('2026-11-20', 'S0001', 'in', 100),
      mv('2026-12-02', 'S0001', 'out', -20, { who: 'สมมติ หนึ่ง' }),
      mv('2026-12-03', 'S0001', 'out', -10, { who: 'สมมติ สอง' }),
      mv('2026-12-03', 'S0001', 'undo', 10, { undo: 3 }),
      mv('2026-12-05', 'S0001', 'ret', 2),
      mv('2026-12-06', 'S0001', 'adj', -7),
    ];
    const open = { S0001: 0, S0002: 0 };
    const M = TS.month(items, open, moves, { from, start: '2026-12-01', end: T });
    expect(M.rows).toHaveLength(1);                               // เลิกใช้ + ไม่มีความเคลื่อนไหว = ไม่ขึ้น
    expect(M.rows[0]).toMatchObject({ open: 100, in: 0, out: 20, ret: 2, adj: -7, close: 75, outValue: 40 });
    expect(M.outValue).toBe(40);
    expect(M.outCount).toBe(1);
    expect(M.who).toEqual([{ who: 'สมมติ หนึ่ง', value: 40, n: 1 }]);
    expect(M.days).toHaveLength(11);
    expect(M.days[1]).toEqual({ day: '2026-12-02', out: 40, in: 0 });
    expect(TS.running(open, moves)).toEqual({ 1: 100, 2: 80, 3: 70, 4: 80, 5: 82, 6: 75 });
  });

  it('parseTSV (วางจาก Excel) · parseNum · matchItem (บาร์โค้ด → รหัส → ชื่อ → คำในชื่อที่เจออันเดียว)', () => {
    expect(TS.parseTSV('กล่อง A\t10\r\nเทป\t2\n\n')).toEqual([['กล่อง A', '10'], ['เทป', '2']]);
    expect(TS.parseTSV('"ชื่อ\nสองบรรทัด"\t3\t"มี ""คำพูด"""')).toEqual([['ชื่อ\nสองบรรทัด', '3', 'มี "คำพูด"']]);
    expect(TS.parseTSV(' เดี่ยว ')).toEqual([['เดี่ยว']]);
    expect(TS.parseTSV('')).toEqual([]);
    expect([TS.parseNum('1,200'), TS.parseNum('฿35.5'), TS.parseNum('12 บาท'), TS.parseNum(''), TS.parseNum('สิบ'), TS.parseNum(-2)]).toEqual([1200, 35.5, 12, null, null, -2]);
    const items = [item('S0001', { name: 'กล่องเบอร์ A สมมติ', barcode: 'AAA001' }), item('S0002', { name: 'กล่องเบอร์ C สมมติ' }), item('S0003', { name: 'เทปใส สมมติ', active: false })];
    expect(TS.matchItem(items, 'AAA001').id).toBe('S0001');
    expect(TS.matchItem(items, 's0002').id).toBe('S0002');
    expect(TS.matchItem(items, 'กล่องเบอร์ c สมมติ').id).toBe('S0002');
    expect(TS.matchItem(items, 'เบอร์ A').id).toBe('S0001');
    expect(TS.matchItem(items, 'กล่อง')).toBe(null);             // เจอสองอัน ไม่เดา
    expect(TS.matchItem(items, 'เทปใส')).toBe(null);             // เลิกใช้แล้ว
  });

  it('ป้าย QR ติดชั้น: ลิงก์หน้าเบิก (labelUrl) ↔ อ่านกลับ (readLabel) · matchItem รับลิงก์บนป้ายได้เลย', () => {
    const page = 'https://x.github.io/app/team/store/', items = [item('S0001', { name: 'กล่อง สมมติ' }), item('S0003', { name: 'เทปใส สมมติ', active: false })];
    const u = TS.labelUrl(page, 'S0001');
    expect(u).toBe('https://x.github.io/app/team/store/?openExternalBrowser=1#move/out/S0001');
    expect(TS.labelUrl(page + '?team=demo#stock', 'S0001', true)).toBe('https://x.github.io/app/team/store/?team=demo&openExternalBrowser=1#move/out/S0001');
    expect(TS.readLabel(u)).toEqual({ item: 'S0001' });
    expect(TS.readLabel(page + '#eq/%E0%B8%81-001')).toEqual({ eq: 'ก-001' });   // บัตรอุปกรณ์
    for (const x of ['', null, 'S0001', 'AAA001', 'https://x.github.io/app/', page + '#stock', page + '#move/scan', page + '#move/out/%']) expect(TS.readLabel(x), x).toBe(null);
    expect(TS.matchItem(items, u).id).toBe('S0001');
    expect(TS.matchItem(items, TS.labelUrl(page, 'S0003'))).toBe(null);          // เลิกใช้แล้ว
    expect(TS.matchItem(items, page + '#eq/S0001')).toBe(null);                  // บัตรอุปกรณ์ไม่ใช่ของใช้
  });

  it('ป้าย QR มีจำนวน: ยิงแล้วได้ทั้งของและจำนวน · ป้ายเดิมที่ไม่มีจำนวนยังใช้ได้ · จำนวนผิดรูป = ไม่ใช่ป้ายของเรา', () => {
    const page = 'https://x.github.io/app/team/store/', items = [item('S0001', { name: 'กล่อง สมมติ' })];
    const u = TS.labelUrl(page, 'S0001', false, '25');
    expect(u).toBe('https://x.github.io/app/team/store/?openExternalBrowser=1#move/out/S0001/25');
    expect(TS.readLabel(u)).toEqual({ item: 'S0001', qty: 25 });
    expect(TS.matchItem(items, u).id).toBe('S0001');
    expect(TS.readLabel(TS.labelUrl(page, 'S0001', true, '1,250.5'))).toEqual({ item: 'S0001', qty: 1250.5 });
    for (const q of [undefined, null, '', ' ', 0, '0', '-5', 'abc', '1.234', '99999999']) {   // ไม่มีจำนวน / ใช้ไม่ได้ = ป้ายแบบเลือกของอย่างเดียว
      expect(TS.labelQty(q), String(q)).toBe(null);
      expect(TS.labelUrl(page, 'S0001', false, q)).toBe(TS.labelUrl(page, 'S0001'));
    }
    expect([TS.labelQty('0.5'), TS.labelQty(1e6), TS.labelQty('1000001')]).toEqual([0.5, 1e6, null]);
    for (const x of ['#move/out/S0001/0', '#move/out/S0001/x', '#move/out/S0001/20/5', '#eq/A-001/20']) expect(TS.readLabel(page + x), x).toBe(null);
  });

  it('csv มี BOM ให้ Excel อ่านไทยได้ · ช่องที่มีจุลภาค / คำพูด / ขึ้นบรรทัด ใส่เครื่องหมายคำพูด', () => {
    expect(TS.csv([['ก', 'a,b'], ['"x"', 'บรรทัด\nสอง', null]])).toBe('﻿ก,"a,b"\r\n"""x""","บรรทัด\nสอง",');
  });

  it('วันที่ไทย · อุปกรณ์เลยกำหนดคืน / ถึงรอบตรวจ', () => {
    expect(TS.thDay('2026-12-11', T)).toBe('11 ธ.ค.');
    expect(TS.thDay('2025-01-02', T)).toBe('2 ม.ค. 68');
    expect(TS.thMonth('2026-12')).toBe('ธันวาคม 2569');
    expect(TS.eqLate({ status: 'use', due: '2026-12-10' }, T)).toBe(true);
    expect(TS.eqLate({ status: 'use', due: T }, T)).toBe(false);
    expect(TS.eqLate({ status: 'use', due: null }, T)).toBe(false);
    expect(TS.eqCheckDue({ status: 'ok', checked: null }, T)).toBe(true);
    expect(TS.eqCheckDue({ status: 'ok', checked: '2026-11-20' }, T)).toBe(false);
    expect(TS.eqCheckDue({ status: 'off', checked: null }, T)).toBe(false);
  });
});

describe('store.js — เตรียมของก่อนวันโปร', () => {
  it('proKind / promoDays: เลขเบิ้ล 2.2–12.12 · 15 25 28 · วันที่เพิ่มเองในตารางกะ · 1.1 ไม่ใช่', () => {
    expect(['2026-12-12', '2026-01-01', '2026-12-15', '2026-02-28', '2026-12-20'].map((d) => TS.proKind(d, [{ date: '2026-12-20' }])))
      .toEqual(['double', null, 'mid', 'mid', 'extra']);
    expect(TS.proKind('2026-12-20', [])).toBe(null);
    expect(TS.promoDays(T, [{ date: '2026-12-20' }], 21).map((x) => [x.date, x.kind, x.label])).toEqual([
      ['2026-12-12', 'double', '12.12'], ['2026-12-15', 'mid', '15 ธ.ค.'], ['2026-12-20', 'extra', '20 ธ.ค.'], ['2026-12-25', 'mid', '25 ธ.ค.'], ['2026-12-28', 'mid', '28 ธ.ค.'],
    ]);
  });

  it('ordersOf: ออเดอร์ของวัน + ยอดคาดจากสมุดกะ · รหัสไม่ตรงวัน / ยอดคาด 0 / รายการอื่น ไม่เอา', () => {
    const log = {
      'orders-2026-12-01': { kind: 'orders', date: '2026-12-01', orders: 800 },
      'orders-2026-12-02': { kind: 'orders', date: '2026-12-03', orders: 5 },
      'fcast-2026-12-15': { kind: 'fcast', date: '2026-12-15', orders: 2000 },
      'fcast-2026-12-16': { kind: 'fcast', date: '2026-12-16', orders: 0 },
      'done-2026-12-01-m': { kind: 'done', date: '2026-12-01', time: '17:00' },
    };
    expect(TS.ordersOf(log)).toEqual({ orders: { '2026-12-01': 800 }, fcast: { '2026-12-15': 2000 } });
    expect(TS.ordersOf(null)).toEqual({ orders: {}, fcast: {} });
  });

  it('orderStats: วันธรรมดาเฉลี่ย 30 วัน (ไม่นับวันโปร / วันนี้) · วันโปรแบบเดียวกัน 3 ครั้งล่าสุด', () => {
    const st = TS.orderStats({
      '2026-09-09': 1000, '2026-10-10': 2000, '2026-11-11': 3000, '2026-11-25': 1500,
      '2026-11-05': 700, '2026-12-01': 800, '2026-12-02': 1000, '2026-12-10': 900, '2026-12-11': 9999,
    }, T, [{ date: '2026-12-20' }]);
    expect([st.normal, st.normalDays]).toEqual([900, 3]);
    const g = st.guess('2026-12-12');
    expect([g.kind, g.orders, g.last.map((x) => x.date)]).toEqual(['double', 2000, ['2026-11-11', '2026-10-10', '2026-09-09']]);
    expect(st.guess('2026-12-15')).toMatchObject({ kind: 'mid', orders: 1500 });
    expect(st.guess('2026-12-20')).toMatchObject({ kind: 'extra', orders: null, last: [] });
  });

  it('rates: (เบิก − คืน) ÷ ออเดอร์ × 100 ถึงเมื่อวาน · วันลืมกรอกใช้ค่ากลาง (วันหยุดไม่นับ) · รายการที่กลับแล้วไม่นับ · ข้อมูลน้อย = ยังไม่รู้', () => {
    seq = 0;
    const items = [item('S0001'), item('S0002'), item('S0003')];
    const orders = {};
    for (let d = '2026-11-11'; d <= '2026-12-10'; d = TS.addDays(d, 1)) if (d !== '2026-12-01' && d !== '2026-12-02') orders[d] = 1000;
    orders['2026-11-11'] = 3000;
    const moves = [
      mv('2026-11-11', 'S0001', 'adj', 2000), mv('2026-11-15', 'S0001', 'out', -200), mv('2026-12-05', 'S0001', 'out', -120), mv('2026-12-06', 'S0001', 'ret', 10),
      mv('2026-11-20', 'S0001', 'out', -100), mv('2026-11-20', 'S0002', 'out', -31), mv(T, 'S0001', 'out', -50),
    ];
    moves.push(mv('2026-11-20', 'S0001', 'undo', 100, { undo: 5 }));
    const r = TS.rates(items, moves, orders, { today: T, days: 90, hol: [{ date: '2026-12-02', name: 'วันหยุดสมมติ' }] });
    expect([r.start, r.end, r.span, r.have, r.missing, r.orders, r.ok]).toEqual(['2026-11-11', '2026-12-10', 30, 28, 1, 31000, true]);
    expect(r.by).toEqual({ S0001: { used: 310, rate: 1 }, S0002: { used: 31, rate: 0.1 }, S0003: { used: 0, rate: 0 } });
    const few = TS.rates(items, moves, { '2026-12-06': 900, '2026-12-07': 900, '2026-12-08': 900 }, { today: T, days: 90 });
    expect([few.ok, few.by.S0001.rate]).toEqual([false, null]);
  });

  it('promoPlan: เหลือก่อนวันโปร (ใช้ปกติ + วันโปรก่อนหน้า + ใบสั่งที่ทัน) · วันโปรใช้ · ควรสั่ง (เผื่อจุดสั่ง) · สั่งภายใน · สถานะ', () => {
    seq = 0;
    const items = [
      item('S0001', { qty: 500, min_qty: 100, lead_days: 2, per100: 100 }),   // ตั้งเอง 100/100 ออเดอร์ ใช้ปกติ 50/วัน
      item('S0002', { qty: 100, min_qty: 10, lead_days: 7, per100: null }),   // จากของจริง 2/100 · ใบสั่งมาหลังวันโปร ไม่นับ
      item('S0003', { qty: 10, per100: 0 }),                                   // ไม่เกี่ยวกับออเดอร์
      item('S0004', { qty: 5, lead_days: 3 }),                                 // ยังไม่รู้ · ใบสั่งไม่มีกำหนดส่ง = วันสั่ง + วันรอของ
      item('S0005', { qty: 10, lead_days: 7 }),                                // จากของจริง 5/100 · สั่งไม่ทันแล้ว
      item('S0006', { qty: 10, active: false }),
    ];
    const moves = [mv('2026-11-12', 'S0001', 'adj', 2000), mv('2026-11-20', 'S0001', 'out', -1500)];
    const po = [
      { id: 1, day: '2026-12-10', due: '2026-12-13', status: 'open', lines: [{ item: 'S0001', qty: 3000, got: 0 }] },
      { id: 2, day: '2026-12-10', due: '2026-12-20', status: 'open', lines: [{ item: 'S0002', qty: 50, got: 0 }] },
      { id: 3, day: '2026-12-10', due: null, status: 'part', lines: [{ item: 'S0004', qty: 30, got: 10 }] },
      { id: 4, day: '2026-12-01', due: '2026-12-05', status: 'done', lines: [{ item: 'S0001', qty: 99, got: 99 }] },
    ];
    const o = { today: T, day: '2026-12-15', orders: 1500, others: [{ date: '2026-12-12', orders: 2000 }, { date: '2026-12-20', orders: 9000 }], rates: { S0002: 2, S0005: 5 }, days: 30 };
    const rows = TS.promoPlan(items, moves, po, o);
    const pick = (r) => [r.id, r.src, r.rate, r.per, r.incoming, r.extra, r.before, r.need, r.after, r.short, r.by, r.status];
    expect(rows.map(pick)).toEqual([
      ['S0001', 'set', 100, 50, 3000, 1950, 1350, 1500, -150, 250, '2026-12-12', 'short'],
      ['S0002', 'auto', 2, 0, 0, 40, 60, 30, 30, 0, '2026-12-07', 'ok'],
      ['S0003', 'set', 0, 0, 0, 0, null, null, null, null, '2026-12-07', 'skip'],
      ['S0004', null, null, 0, 20, 0, 25, null, null, null, '2026-12-11', 'norate'],
      ['S0005', 'auto', 5, 0, 0, 100, -90, 75, -165, 165, '2026-12-07', 'late'],
    ]);
    expect(TS.promoPlan(items, moves, po, { ...o, orders: null }).map((r) => r.status)).toEqual(['noord', 'noord', 'skip', 'norate', 'noord']);
  });
});

describe('store.js — ใบสั่งซื้อ A4 / รูปส่ง LINE', () => {
  it('bahtText: แบบ BAHTTEXT ของ Excel — เอ็ด ยี่สิบ ล้าน สตางค์ ถ้วน', () => {
    expect([0, 1, 10, 11, 21, 101, 120, 14500, 10701.5, 1000001, 21000000, 0.25, 0.01, 2345678.99, -5].map(TS.bahtText)).toEqual([
      'ศูนย์บาทถ้วน', 'หนึ่งบาทถ้วน', 'สิบบาทถ้วน', 'สิบเอ็ดบาทถ้วน', 'ยี่สิบเอ็ดบาทถ้วน', 'หนึ่งร้อยเอ็ดบาทถ้วน', 'หนึ่งร้อยยี่สิบบาทถ้วน',
      'หนึ่งหมื่นสี่พันห้าร้อยบาทถ้วน', 'หนึ่งหมื่นเจ็ดร้อยเอ็ดบาทห้าสิบสตางค์', 'หนึ่งล้านเอ็ดบาทถ้วน', 'ยี่สิบเอ็ดล้านบาทถ้วน',
      'ยี่สิบห้าสตางค์', 'หนึ่งสตางค์', 'สองล้านสามแสนสี่หมื่นห้าพันหกร้อยเจ็ดสิบแปดบาทเก้าสิบเก้าสตางค์', 'ลบห้าบาทถ้วน',
    ]);
  });

  it('poDoc: ชื่อ / ขนาด / หน่วยจากรายการของ · จำนวนเงินต่อบรรทัด + รวม + ตัวหนังสือ · ของที่ไม่มีแล้วใช้รหัส · thFull', () => {
    const items = [item('S0001', { name: 'กล่อง A สมมติ', size: '20x30', unit: 'ใบ' }), item('S0002', { name: 'เทป สมมติ', unit: 'ม้วน' })];
    const d = TS.poDoc({ no: 'PO-2612-01', sup: 'ร้านสมมติ', day: '2026-12-12', due: null, note: 'เตรียม 15 ธ.ค.', status: 'part', by: 'บี',
      lines: [{ item: 'S0001', qty: 1610, price: 4.5, got: 0 }, { item: 'S0002', qty: 108, price: 32, got: 50 }, { item: 'S0099', qty: 2, price: 0.255, got: 0 }] }, items);
    expect(d.lines.map((l) => [l.n, l.name, l.size, l.unit, l.qty, l.price, l.amount])).toEqual([
      [1, 'กล่อง A สมมติ', '20x30', 'ใบ', 1610, 4.5, 7245], [2, 'เทป สมมติ', '', 'ม้วน', 108, 32, 3456], [3, 'S0099', '', '', 2, 0.255, 0.51],
    ]);
    expect([d.total, d.words, d.got, d.due, d.note]).toEqual([10701.51, 'หนึ่งหมื่นเจ็ดร้อยเอ็ดบาทห้าสิบเอ็ดสตางค์', true, '', 'เตรียม 15 ธ.ค.']);
    expect(TS.thFull('2026-12-12')).toBe('12 ธันวาคม 2569');
  });
});

describe('store.js — ใบสั่งทั้งเดือน แบ่งส่งรายสัปดาห์', () => {
  it('weekdays / monthEnd / dowTh · split เป็นจำนวนเต็มรวมเท่าเดิม (เศษไปงวดที่เศษเยอะ · ทศนิยมไปงวดแรกที่มีน้ำหนัก · น้ำหนัก 0 ทั้งหมด = เท่ากัน)', () => {
    expect(TS.weekdays('2027-01-01', TS.monthEnd('2027-01'), 1)).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    expect(TS.weekdays('2027-01-12', '2027-01-31', 5)).toEqual(['2027-01-15', '2027-01-22', '2027-01-29']);
    expect([TS.monthEnd('2028-02'), TS.monthEnd('2026-12'), TS.dowTh('2027-01-04'), TS.dowTh('2027-01-10')]).toEqual(['2028-02-29', '2026-12-31', 'จ.', 'อา.']);
    expect(TS.split(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(TS.split(1000, [1, 1, 3, 1])).toEqual([167, 167, 500, 166]);
    expect(TS.split(10.5, [0, 1, 1])).toEqual([0, 5.5, 5]);
    expect(TS.split(7, [0, 0])).toEqual([4, 3]);
    expect(TS.split(5, [])).toEqual([]);
  });

  it('roundUse: ใช้ตั้งแต่วันงวดถึงก่อนงวดถัดไป · งวดสุดท้ายถึงสิ้นเดือน', () => {
    const use = (d) => (d === '2027-01-15' ? 100 : 10);   // 15 ม.ค. วันโปร
    expect(TS.roundUse(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'], '2027-01-31', use)).toEqual([70, 160, 70, 70]);
  });

  it('rounds / dueNow / poRounds / nextRound: ที่รับแล้วนับเข้างวดแรกก่อน · ควรรับ = งวดที่ถึงแล้วที่ยังค้าง ไม่มีก็งวดถัดไป', () => {
    const plan = [{ due: '2027-01-04', qty: 300 }, { due: '2027-01-11', qty: 300 }, { due: '2027-01-18', qty: 400 }];
    const l = { item: 'S0001', qty: 1000, got: 450, price: 1, plan };
    expect(TS.rounds(l)).toEqual([
      { due: '2027-01-04', qty: 300, got: 300, left: 0 }, { due: '2027-01-11', qty: 300, got: 150, left: 150 }, { due: '2027-01-18', qty: 400, got: 0, left: 400 },
    ]);
    expect(TS.dueNow(l, '2027-01-12')).toEqual({ qty: 150, due: '2027-01-11', late: true });
    expect(TS.dueNow(l, '2027-01-18')).toEqual({ qty: 550, due: '2027-01-18', late: true });
    expect(TS.dueNow({ ...l, got: 300 }, '2027-01-05')).toEqual({ qty: 300, due: '2027-01-11', late: false });
    expect(TS.dueNow({ item: 'S0002', qty: 50, got: 20, price: 1 }, '2027-01-05')).toEqual({ qty: 30, due: null, late: false });
    const p = { id: 7, status: 'part', day: '2026-12-28', due: '2027-01-18', lines: [l, { item: 'S0002', qty: 80, got: 0, price: 1, plan: [{ due: '2027-01-25', qty: 80 }] }] };
    expect(TS.poRounds(p)).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    expect(TS.nextRound(p, '2027-01-12')).toEqual({ due: '2027-01-11', k: 2, n: 4, late: true });
    expect(TS.nextRound({ ...p, lines: [{ ...l, got: 1000 }, p.lines[1]] }, '2027-01-12')).toEqual({ due: '2027-01-25', k: 4, n: 4, late: false });
    expect(TS.nextRound({ id: 8, lines: [{ item: 'S0001', qty: 5, got: 0 }] }, '2027-01-12')).toBe(null);
    // เลยกำหนด: แบ่งงวด = ที่ควรมาก่อนวันนี้ยังไม่ครบ (กำหนดใบยังไม่ถึงก็เลย) · ไม่แบ่ง = ค้างและเลยกำหนด · ปิดแล้วไม่นับ
    expect([TS.poLate(p, '2027-01-11'), TS.poLate(p, '2027-01-12'), TS.poLate({ ...p, status: 'cancel' }, '2027-01-12')]).toEqual([false, true, false]);
    expect([TS.poLate({ status: 'open', due: '2027-01-05', lines: [{ qty: 5, got: 0 }] }, '2027-01-06'), TS.poLate({ status: 'part', due: '2027-01-05', lines: [{ qty: 5, got: 5 }, { qty: 1, got: 0, plan: [{ due: '2027-01-09', qty: 1 }] }] }, '2027-01-06')]).toEqual([true, false]);
  });

  it('arrivals: แบ่งงวด = งวดที่ค้าง · ไม่แบ่ง = กำหนดส่ง / วันสั่ง + วันรอของ · ใบปิด / ใบที่ข้าม ไม่นับ · promoPlan นับเฉพาะงวดที่มาก่อนวันโปร', () => {
    const items = [item('S0001', { qty: 100, lead_days: 3 }), item('S0002', { qty: 0, lead_days: 5 })];
    const po = [
      { id: 1, status: 'part', day: '2027-01-01', due: '2027-01-18', lines: [{ item: 'S0001', qty: 600, got: 200, price: 1, plan: [{ due: '2027-01-04', qty: 200 }, { due: '2027-01-11', qty: 200 }, { due: '2027-01-18', qty: 200 }] }] },
      { id: 2, status: 'open', day: '2027-01-02', due: null, lines: [{ item: 'S0002', qty: 40, got: 0, price: 1 }] },
      { id: 3, status: 'done', day: '2027-01-02', due: null, lines: [{ item: 'S0002', qty: 9, got: 9, price: 1 }] },
    ];
    expect(TS.arrivals(po, items)).toEqual([
      { po: 1, item: 'S0001', at: '2027-01-11', qty: 200 }, { po: 1, item: 'S0001', at: '2027-01-18', qty: 200 }, { po: 2, item: 'S0002', at: '2027-01-07', qty: 40 },
    ]);
    expect(TS.arrivals(po, items, 1).map((a) => a.po)).toEqual([2]);
    const P = TS.promoPlan(items, [], po, { today: '2027-01-05', day: '2027-01-15', orders: 1000, rates: { S0001: 10, S0002: 1 }, days: 30 });
    expect(P.map((r) => [r.id, r.incoming])).toEqual([['S0001', 200], ['S0002', 40]]);
  });

  it('useModel: ใช้ต่อ 100 ออเดอร์ × ออเดอร์คาด (วันโปรมากกว่า) · ไม่รู้ออเดอร์ / ไม่รู้อัตรา / ไม่เกี่ยวกับออเดอร์ = ใช้ต่อวันปกติ', () => {
    seq = 0;
    const items = [item('S0001', { qty: 500 }), item('S0002', { qty: 50, per100: 2 }), item('S0003', { qty: 50, per100: 0 }), item('S0004', { qty: 9 })];
    const moves = [];
    for (let d = 0; d < 10; d++) { moves.push(mv(TS.addDays(T, -d), 'S0001', 'out', -20)); moves.push(mv(TS.addDays(T, -d), 'S0003', 'out', -3)); }
    const orders = (d) => (d === '2026-12-15' ? 3000 : d === '2026-12-16' ? 0 : 1000);
    const use = TS.useModel(items, moves, [], { today: T, days: 30, rates: { S0001: 1.5 }, orders });
    expect([use('S0001', '2026-12-14'), use('S0001', '2026-12-15'), use('S0001', '2026-12-16'), use('S0002', '2026-12-15'), use('S0003', '2026-12-15'), use('S0004', '2026-12-15')])
      .toEqual([15, 45, 20, 60, 3, 0]);
    expect(TS.useModel(items, moves, [], { today: T, days: 30, rates: { S0001: 1.5 } })('S0001', '2026-12-15')).toBe(20);   // ไม่มีข้อมูลออเดอร์
  });

  it('project: คาดคงเหลือก่อน / หลังของแต่ละงวดมา (ใบอื่นที่มาก่อนนับด้วย) · monthNeed: ควรสั่งให้เหลือราวจุดสั่งตอนจบเดือน', () => {
    const it1 = item('S0001', { qty: 100, min_qty: 50 }), use = () => 10;
    const arr = [{ po: 9, item: 'S0001', at: '2027-01-06', qty: 30 }, { po: 9, item: 'S0002', at: '2027-01-06', qty: 999 }];
    // วันนี้ 1 ม.ค. · งวด 4 ม.ค. (ใช้ 1–3 = 30) และ 11 ม.ค. (ใช้ 1–10 = 100 · ใบอื่น 30 · งวดแรก 40)
    expect(TS.project(it1, ['2027-01-04', '2027-01-11'], [40, 60], { today: '2027-01-01', use, arr })).toEqual([
      { due: '2027-01-04', before: 70, after: 110 }, { due: '2027-01-11', before: 70, after: 130 },
    ]);
    expect(TS.project(it1, ['2026-12-30'], [10], { today: '2027-01-01', use, arr })).toEqual([{ due: '2026-12-30', before: 100, after: 110 }]);   // งวดเลยแล้วยังไม่มา
    // ใช้ 1–31 ม.ค. = 310 + จุดสั่ง 50 − (คงเหลือ 100 + ใบอื่น 30) = 230
    expect(TS.monthNeed(it1, '2027-01-04', '2027-01-31', { today: '2027-01-01', use, arr })).toBe(230);
    expect(TS.monthNeed({ ...it1, qty: 5000 }, '2027-01-04', '2027-01-31', { today: '2027-01-01', use, arr })).toBe(0);
    // ขาดก่อนงวดแรก (คงเหลือ 10 ใช้ 1–3 = 30) ไม่บวกเพิ่ม: ใช้ 4–31 = 280 + จุดสั่ง 50 − ใบอื่น 30 = 300
    expect(TS.monthNeed({ ...it1, qty: 10 }, '2027-01-04', '2027-01-31', { today: '2027-01-01', use, arr })).toBe(300);
  });

  it('poDoc.sched: วันส่งทุกงวดของใบ (เรียงวัน) × ของแต่ละบรรทัด · ใบไม่แบ่งงวด = null', () => {
    const items = [item('S0001', { name: 'กล่อง A สมมติ', unit: 'ใบ' }), item('S0002', { name: 'เทป สมมติ', unit: 'ม้วน' })];
    const p = { no: 'PO-2701-01', sup: 'ร้านสมมติ', day: '2026-12-28', due: '2027-01-25', status: 'open', lines: [
      { item: 'S0001', qty: 1000, got: 0, price: 2, plan: [{ due: '2027-01-11', qty: 500 }, { due: '2027-01-04', qty: 500 }] },
      { item: 'S0002', qty: 30, got: 0, price: 10, plan: [{ due: '2027-01-25', qty: 30 }] },
    ] };
    const d = TS.poDoc(p, items);
    expect(d.sched.dates).toEqual(['2027-01-04', '2027-01-11', '2027-01-25']);
    expect(d.sched.rows.map((r) => [r.n, r.name, r.unit, r.q, r.total])).toEqual([[1, 'กล่อง A สมมติ', 'ใบ', [500, 500, 0], 1000], [2, 'เทป สมมติ', 'ม้วน', [0, 0, 30], 30]]);
    expect(TS.poDoc({ ...p, lines: [{ item: 'S0001', qty: 5, got: 0, price: 1 }] }, items).sched).toBe(null);
  });

  it('nextMonth: เดือนที่มีงวดมากสุด + 1 (ข้ามปี) · วันส่งที่ใช้บ่อยสุด · ไม่แบ่งงวด = null', () => {
    const po = (dates) => ({ lines: [{ item: 'S0001', qty: dates.length, got: 0, plan: dates.map((due) => ({ due, qty: 1 })) }] });
    expect(TS.nextMonth(po(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']))).toEqual({ ym: '2027-02', wd: 1 });
    // เริ่มกลางธันวา ไหลไปมกรา: ม.ค. มี 3 งวด > ธ.ค. 1 งวด → ใบถัดไป ก.พ. · วันส่งส่วนใหญ่วันพุธ
    expect(TS.nextMonth(po(['2026-12-28', '2027-01-06', '2027-01-13', '2027-01-20']))).toEqual({ ym: '2027-02', wd: 3 });
    expect(TS.nextMonth(po(['2026-12-07', '2026-12-14']))).toEqual({ ym: '2027-01', wd: 1 });
    // เท่ากัน = เดือนหลัง
    expect(TS.nextMonth(po(['2027-01-25', '2027-02-01']))).toEqual({ ym: '2027-03', wd: 1 });
    expect(TS.nextMonth({ lines: [{ item: 'S0001', qty: 5, got: 0 }] })).toBe(null);
  });

  it('moveShort: ที่ขาดของงวดที่ถึงแล้วไปรวมงวดถัดไป · งวดที่ไม่ได้รับเลยตัดออก · ไม่มีงวดหลังวันนี้ = งวดใหม่ · จำนวนรวมเท่าเดิม', () => {
    const plan = [{ due: '2027-01-04', qty: 550 }, { due: '2027-01-11', qty: 621 }, { due: '2027-01-18', qty: 550 }];
    const p = { lines: [
      { item: 'S0001', qty: 1721, price: 4.5, got: 400, plan },                          // งวด 4 ม.ค. ส่งมา 400 ขาด 150
      { item: 'S0002', qty: 30, price: 10, got: 0 },                                     // ไม่แบ่งงวด → ไม่แตะ
      { item: 'S0003', qty: 60, price: 32, got: 20, plan: [{ due: '2027-01-04', qty: 20 }, { due: '2027-01-11', qty: 40 }] },   // ครบงวดแล้ว
    ] };
    const r = TS.moveShort(p, '2027-01-05');
    expect(r.moved).toEqual([{ item: 'S0001', short: 150, from: ['2027-01-04'], to: '2027-01-11', add: false }]);
    expect(r.lines).toEqual([
      { item: 'S0001', qty: 1721, price: 4.5, plan: [{ due: '2027-01-04', qty: 400 }, { due: '2027-01-11', qty: 771 }, { due: '2027-01-18', qty: 550 }], short: [{ due: '2027-01-04', qty: 150 }] },
      { item: 'S0002', qty: 30, price: 10 },
      { item: 'S0003', qty: 60, price: 32, plan: [{ due: '2027-01-04', qty: 20 }, { due: '2027-01-11', qty: 40 }] },
    ]);
    const sum = (l) => l.plan.reduce((a, x) => a + x.qty, 0);
    r.lines.filter((l) => l.plan).forEach((l) => expect(sum(l)).toBe(l.qty));
    // งวดวันนี้นับด้วย (ของมาวันนี้ไม่ครบ) · 2 งวดที่ถึงแล้ว: งวดแรกได้บางส่วน งวดสองไม่ได้เลย → ตัดออก
    const r2 = TS.moveShort({ lines: [{ ...p.lines[0], got: 300 }] }, '2027-01-11');
    expect(r2.moved).toEqual([{ item: 'S0001', short: 871, from: ['2027-01-04', '2027-01-11'], to: '2027-01-18', add: false }]);
    expect(r2.lines[0].plan).toEqual([{ due: '2027-01-04', qty: 300 }, { due: '2027-01-18', qty: 1421 }]);
    expect(r2.lines[0].short).toEqual([{ due: '2027-01-04', qty: 250 }, { due: '2027-01-11', qty: 621 }]);
    // ย้ายซ้ำ (เช่น กลับรายการรับไปแล้ว) — ที่ขาดวันเดิมรวมกับของเดิม · บรรทัดที่ไม่ขาดก็ส่ง short เดิมไปด้วย
    const again = TS.moveShort({ lines: [{ ...p.lines[0], got: 300, plan: r.lines[0].plan, short: r.lines[0].short }, { ...p.lines[2], short: [{ due: '2026-12-28', qty: 5 }] }] }, '2027-01-05');
    expect(again.lines[0].short).toEqual([{ due: '2027-01-04', qty: 250 }]);
    expect(again.lines[1].short).toEqual([{ due: '2026-12-28', qty: 5 }]);
    // งวดสุดท้ายผ่านไปแล้ว → งวดใหม่วันจันทร์ถัดจากวันนี้
    const r3 = TS.moveShort({ lines: [{ ...p.lines[0], got: 1700 }] }, '2027-01-20');
    expect(r3.moved).toEqual([{ item: 'S0001', short: 21, from: ['2027-01-18'], to: '2027-01-25', add: true }]);
    expect(r3.lines[0].plan).toEqual([{ due: '2027-01-04', qty: 550 }, { due: '2027-01-11', qty: 621 }, { due: '2027-01-18', qty: 529 }, { due: '2027-01-25', qty: 21 }]);
    // ไม่มีอะไรขาด (หรือส่งมาก่อนงวด) = null
    expect(TS.moveShort({ lines: [{ ...p.lines[0], got: 600 }] }, '2027-01-05')).toBe(null);
    expect(TS.moveShort(p, '2027-01-03')).toBe(null);
  });

  it('supScore: งวดตรงวันครบ · ส่งครบ % · ช้าเฉลี่ย · ค้างอยู่ · ที่ขาดย้ายไปงวดหน้ายังนับว่าไม่ครบ · ยกเลิกนับแค่ก่อนวันยกเลิก · วันนี้ยังไม่นับ', () => {
    const mv = (po, item, day, qty, kind = 'in') => ({ po, item, day, qty, kind });
    const po = [
      // ร้าน ก: 3 งวด — 4 ม.ค. ครบตรงวัน · 11 ม.ค. มาช้า 2 วัน · 18 ม.ค. ขาด 40 ย้ายไปงวด 25 ม.ค. (วันนี้ = 25 ยังไม่นับ)
      { id: 1, no: 'PO-A', sup: 'ร้าน ก สมมติ', status: 'part', day: '2026-12-28', due: '2027-01-25', closed: null, lines: [
        { item: 'S0001', qty: 400, price: 1, got: 260, plan: [{ due: '2027-01-04', qty: 100 }, { due: '2027-01-11', qty: 100 }, { due: '2027-01-18', qty: 60 }, { due: '2027-01-25', qty: 140 }], short: [{ due: '2027-01-18', qty: 40 }] },
      ] },
      // ร้าน ข: ไม่แบ่งงวด ครบตรงวัน + ใบที่ยังไม่มา (ค้าง) · ใบไม่มีวันของเข้าไม่นับ
      { id: 2, no: 'PO-B1', sup: 'ร้าน ข สมมติ', status: 'done', day: '2027-01-02', due: '2027-01-08', closed: '2027-01-08T03:00:00Z', lines: [{ item: 'S0002', qty: 10, price: 1, got: 10 }] },
      { id: 3, no: 'PO-B2', sup: 'ร้าน ข สมมติ', status: 'open', day: '2027-01-10', due: '2027-01-20', closed: null, lines: [{ item: 'S0002', qty: 10, price: 1, got: 0 }] },
      { id: 4, no: 'PO-B3', sup: 'ร้าน ข สมมติ', status: 'open', day: '2027-01-10', due: null, closed: null, lines: [{ item: 'S0002', qty: 10, price: 1, got: 0 }] },
      // ยกเลิกวันที่ 15 (เวลาไทย): งวด 12 ม.ค. ไม่มา = นับ (cancel) · งวด 19 ม.ค. หลังยกเลิก = ไม่นับ
      { id: 5, no: 'PO-C', sup: ' ร้าน ข สมมติ ', status: 'cancel', day: '2027-01-02', due: '2027-01-19', closed: '2027-01-14T18:00:00Z', lines: [
        { item: 'S0003', qty: 20, price: 1, got: 0, plan: [{ due: '2027-01-12', qty: 10 }, { due: '2027-01-19', qty: 10 }] },
      ] },
    ];
    const moves = [
      mv(1, 'S0001', '2027-01-04', 100), mv(1, 'S0001', '2027-01-13', 100), mv(1, 'S0001', '2027-01-18', 60),
      mv(1, 'S0001', '2027-01-18', 5), mv(1, 'S0001', '2027-01-18', -5, 'undo'),   // รับผิดแล้วกลับรายการ = ไม่นับ
      mv(2, 'S0002', '2027-01-07', 10), mv(null, 'S0002', '2027-01-07', 99), mv(2, 'S0002', '2027-01-09', -3, 'out'),
    ];
    const r = TS.supScore(po, moves, '2027-01-01', '2027-01-25');
    expect(r.rows).toEqual([
      { sup: 'ร้าน ก สมมติ', po: 1, n: 3, ok: 1, okPct: 33, fill: 53, late: 2, open: 0 },   // ส่งครบ = (1 + 0 + 0.6) ÷ 3 = 53%
      { sup: 'ร้าน ข สมมติ', po: 3, n: 3, ok: 1, okPct: 33, fill: 33, late: null, open: 1 },
    ]);
    expect(r.bad.map((b) => [b.no, b.due, b.ask, b.got, b.cut, b.st, b.late, b.done])).toEqual([
      ['PO-B2', '2027-01-20', 10, 0, 0, 'open', 5, ''],
      ['PO-A', '2027-01-18', 100, 60, 40, 'moved', 0, ''],
      ['PO-C', '2027-01-12', 10, 0, 0, 'cancel', 0, ''],
      ['PO-A', '2027-01-11', 100, 0, 0, 'late', 2, '2027-01-13'],
    ]);
    // ช่วงสั้นลง: เอาแค่ตั้งแต่ 12 ม.ค. — ตรงวัน 0% ทั้งคู่ → งวดเยอะกว่าขึ้นก่อน
    expect(TS.supScore(po, moves, '2027-01-12', '2027-01-25').rows.map((x) => [x.sup, x.n, x.okPct])).toEqual([['ร้าน ข สมมติ', 2, 0], ['ร้าน ก สมมติ', 1, 0]]);
    // รับก่อนช่วงที่โหลดมา (got มากกว่าที่เห็นในประวัติ) = ถือว่ามาทัน
    expect(TS.supScore([po[1]], [], '2027-01-01', '2027-01-25').rows[0]).toMatchObject({ n: 1, ok: 1, okPct: 100, fill: 100 });
    expect(TS.supScore([], [], '2027-01-01', '2027-01-25')).toEqual({ rows: [], bad: [], items: {} });
  });
});

describe('store.js — รับเข้าจากหน้าเบิก/รับ ผูกใบสั่ง (กันค้างรับเก่า / รับเบิ้ล)', () => {
  const po = (id, no, day, status, lines) => ({ id, no, sup: 'ร้านสมมติ', day, status, lines });
  const P = [
    po(3, 'PO-3', '2026-12-15', 'open', [{ item: 'S0001', qty: 40, got: 0 }]),
    po(1, 'PO-1', '2026-12-10', 'part', [{ item: 'S0001', qty: 20, got: 20 }, { item: 'S0002', qty: 30, got: 5 }]),
    po(2, 'PO-2', '2026-12-10', 'open', [{ item: 'S0001', qty: 10, got: 4 }]),
    po(4, 'PO-4', '2026-12-01', 'done', [{ item: 'S0001', qty: 9, got: 9 }]),
    po(5, 'PO-5', '2026-12-01', 'cancel', [{ item: 'S0001', qty: 9, got: 0 }]),
  ];

  it('poOpenFor: เฉพาะใบเปิด / รับบางส่วนที่ยังค้างของนี้ · เก่าสุดก่อน (วันสั่ง แล้วเลขใบ) · ใบรับครบ / ยกเลิก / บรรทัดรับครบ ไม่เอา', () => {
    expect(TS.poOpenFor(P, 'S0001').map((x) => [x.po.no, x.left])).toEqual([['PO-2', 6], ['PO-3', 40]]);
    expect(TS.poOpenFor(P, 'S0002').map((x) => [x.po.no, x.left, x.line.qty])).toEqual([['PO-1', 25, 30]]);
    expect(TS.poOpenFor(P, 'S0009')).toEqual([]);
    expect(TS.poOpenFor(null, 'S0001')).toEqual([]);
  });

  it('looseIn: รับเข้าไม่ผูกใบ ของในใบ ตั้งแต่วันสั่ง · ที่กลับรายการแล้ว / ผูกใบ / ก่อนวันสั่ง / ของอื่น ไม่นับ', () => {
    seq = 0;
    const moves = [
      mv('2026-12-09', 'S0002', 'in', 10),                 // ก่อนวันสั่ง
      mv('2026-12-12', 'S0002', 'in', 30),                 // ← อาจรับซ้ำ
      mv('2026-12-12', 'S0002', 'in', 5, { po: 1 }),       // รับตามใบ
      mv('2026-12-13', 'S0007', 'in', 8),                  // ของไม่อยู่ในใบ
      mv('2026-12-14', 'S0002', 'out', -3, { who: 'สมมติ' }),
      mv('2026-12-15', 'S0002', 'in', 7),                  // กลับรายการแล้ว
    ];
    moves.push(mv('2026-12-15', 'S0002', 'undo', -7, { undo: moves[5].id }));
    expect(TS.looseIn(P[1], moves).map((m) => [m.day, m.item, m.qty])).toEqual([['2026-12-12', 'S0002', 30]]);
    expect(TS.looseIn(P[0], moves)).toEqual([]);
  });

  it('linkFor (🔗 ผูกใบ): แถวรับเข้าที่ยังไม่ผูก · ใบเปิด ค้าง ≥ จำนวน · สั่งไม่หลังวันรับ · เก่าสุดก่อน', () => {
    const m = (day, item, kind, qty, x) => ({ id: 1, day, item, kind, qty, po: null, ...x });
    expect(TS.linkFor(m('2026-12-16', 'S0001', 'in', 6), P).map((x) => x.po.no)).toEqual(['PO-2', 'PO-3']);
    expect(TS.linkFor(m('2026-12-16', 'S0001', 'in', 7), P).map((x) => x.po.no)).toEqual(['PO-3']);       // PO-2 ค้างแค่ 6
    expect(TS.linkFor(m('2026-12-12', 'S0001', 'in', 6), P).map((x) => x.po.no)).toEqual(['PO-2']);       // PO-3 สั่งหลังวันรับ
    expect(TS.linkFor(m('2026-12-16', 'S0001', 'in', 41), P)).toEqual([]);
    expect(TS.linkFor(m('2026-12-16', 'S0001', 'in', 6, { po: 2 }), P)).toEqual([]);                     // ผูกแล้ว
    expect(TS.linkFor(m('2026-12-16', 'S0001', 'out', -6), P)).toEqual([]);
    expect(TS.linkFor(null, P)).toEqual([]);
  });
});

describe('store.js — 🛡 จุดสั่งแนะนำ (ของกันขาด)', () => {
  const D = (n) => TS.addDays(T, n);   // T = ศ. 11 ธ.ค.
  // กล่อง: นับตัดทุกศุกร์ · เทป: เบิกทุกอังคาร + ใบสั่งแบ่ง 4 งวด ร้านช้า 2 งวด (2 + 4 วัน) · ถุงมือ: ข้อมูลไม่ถึง 4 สัปดาห์ · S0004 ไม่มียอดใช้
  const fixture = () => {
    seq = 0;
    const items = [item('S0001', { cat: 'กล่อง', lead_days: 5, qty: 300 }), item('S0002', { cat: 'เทป', lead_days: 3, min_qty: 4, qty: 20 }),
      item('S0003', { cat: 'ของใช้', lead_days: 3, min_qty: 20, qty: 30 }), item('S0004', { lead_days: 3, qty: 10 })];
    const moves = [mv(D(-42), 'S0001', 'in', 800)];
    let c = 800;
    [70, 84, 63, 77, 91].forEach((u, k) => { c -= u; moves.push(mv(D(-35 + 7 * k), 'S0001', 'out', -u, { cnt: c })); });
    moves.push(mv('2026-11-09', 'S0002', 'in', 10));
    [['2026-11-10', 10], ['2026-11-17', 12], ['2026-11-24', 8], ['2026-12-01', 10], ['2026-12-08', 9]].forEach(([d, q]) => moves.push(mv(d, 'S0002', 'out', -q, { who: 'สมมติ' })));
    [['2026-11-12', 10], ['2026-11-21', 10], ['2026-11-26', 10], ['2026-12-07', 10]].forEach(([d, q]) => moves.push(mv(d, 'S0002', 'in', q, { po: 1 })));
    moves.push(mv('2026-12-01', 'S0003', 'in', 36), mv('2026-12-02', 'S0003', 'out', -6, { who: 'สมมติ' }), mv('2026-12-01', 'S0004', 'in', 10));
    const po = [{ id: 1, no: 'PO-1', sup: 'ร้านสมมติ', status: 'done', day: '2026-11-05', due: null,
      lines: [{ item: 'S0002', qty: 40, got: 40, plan: ['2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03'].map((due) => ({ due, qty: 10 })) }] }];
    return { items, moves, po };
  };
  const run = (items, moves, po, o) => TS.safety(items, moves, po, { today: T, rows: TS.plan(items, moves, po, { today: T, days: 30, cover: 30 }), ...o });
  const pick = (r) => ({ how: r.how, mode: r.mode, exp: r.exp, weeks: r.weeks, sd: r.sd, swing: r.swing, late: r.late, rule: r.rule, ss: r.ss, ssDays: r.ssDays, flag: r.flag });

  it('supScore.items: งวดต่อของ + งวดที่ช้า + วันที่ช้ารวม · ย้ายที่ขาดไปงวดหน้า = ช้าถึงงวดถัดไป', () => {
    const { moves, po } = fixture();
    expect(TS.supScore(po, moves, D(-182), T).items).toEqual({ S0002: { n: 4, late: 2, days: 6 } });
    seq = 0;
    const po2 = [{ id: 2, no: 'PO-2', sup: 'ร้านสมมติ', status: 'done', day: '2026-11-05', due: null,
      lines: [{ item: 'S0009', qty: 20, got: 20, plan: [{ due: '2026-11-12', qty: 5 }, { due: '2026-11-19', qty: 15 }], short: [{ due: '2026-11-12', qty: 5 }] }] }];
    const mv2 = [mv('2026-11-12', 'S0009', 'in', 5, { po: 2 }), mv('2026-11-19', 'S0009', 'in', 15, { po: 2 })];
    expect(TS.supScore(po2, mv2, D(-182), T).items).toEqual({ S0009: { n: 2, late: 1, days: 7 } });
  });

  it('นับตัดเบิก: ยอดใช้ต่อรอบนับ · ช่วงเสี่ยง = รอของ + 7 · ลงเบิก: สัปดาห์ จ.–อา. + ร้านส่งช้า · ข้อมูลน้อย = กฎชั่วคราว · ไม่มียอดใช้ = ไม่แนะนำ', () => {
    const { items, moves, po } = fixture();
    const R = run(items, moves, po);
    expect(R.map(pick)).toEqual([
      { how: 'stat', mode: 'cut', exp: 12, weeks: [84, 63, 77, 91], sd: 11.95, swing: 25.82, late: 0, rule: null, ss: 26, ssDays: 2.31, flag: 'zero' },
      { how: 'stat', mode: 'week', exp: 3, weeks: [10, 12, 8, 10], sd: 1.63, swing: 1.76, late: 3, rule: null, ss: 6, ssDays: 4.62, flag: 'low' },
      { how: 'rule', mode: 'week', exp: 3, weeks: [6], sd: null, swing: 0, late: 0, rule: 3, ss: 1, ssDays: 5, flag: 'high' },
      { how: 'none', mode: 'week', exp: 3, weeks: [], sd: null, swing: 0, late: 0, rule: null, ss: null, ssDays: null, flag: 'none' },
    ]);
    expect(R[1]).toMatchObject({ lateN: 2, lateOf: 4, cur: 4, curDays: 3.08, per: 1.3 });
  });

  it('จุดสั่งพอดี = ok · ต่ำกว่าแนะนำเกิน 30% = low · ชื่อมีกล่องก็ใช้ 7 วัน · ร้านช้าน้อยกว่า 1 ใน 10 ไม่เผื่อ · ขั้นต่ำใช้ 2 วัน · from ตัดรอบนับก่อนช่วงที่โหลด', () => {
    const { items, moves, po } = fixture();
    items[0].min_qty = 26; items[1].min_qty = 6;
    expect(run(items, moves, po).slice(0, 2).map((r) => r.flag)).toEqual(['ok', 'ok']);
    items[0].min_qty = 18;
    expect(run(items, moves, po)[0].flag).toBe('low');
    items[2].cat = ''; items[2].name = 'กล่องพัสดุ สมมติ';
    expect(run(items, moves, po)[2]).toMatchObject({ how: 'rule', rule: 7, ss: 2 });
    // ชื่อเป็นแค่ขนาด อยู่หมวด "บรรจุภัณฑ์" (กล่องของจริง) ก็ 7 วัน · ของอื่นยัง 3 วัน
    items[2].cat = 'บรรจุภัณฑ์'; items[2].name = 'สมมติ XL-9';
    expect(run(items, moves, po)[2]).toMatchObject({ how: 'rule', rule: 7, ss: 2 });
    items[2].cat = 'อุปกรณ์'; items[2].name = 'AIR BUBBLE สมมติ';
    expect(run(items, moves, po)[2]).toMatchObject({ how: 'rule', rule: 3, ss: 1 });
    // ร้านช้า 1 ใน 12 งวด → ไม่เผื่อ · ยอดใช้นิ่ง → ขั้นต่ำ 2 วัน
    const po12 = [{ ...po[0], lines: [{ item: 'S0002', qty: 120, got: 120, plan: Array.from({ length: 12 }, (_, k) => ({ due: TS.addDays('2026-09-17', 7 * k), qty: 10 })) }] }];
    const mv12 = moves.filter((m) => m.po !== 1);
    po12[0].lines[0].plan.forEach((r, k) => mv12.push(mv(k === 3 ? TS.addDays(r.due, 2) : r.due, 'S0002', 'in', 10, { po: 1 })));
    const r12 = run(items, mv12, po12)[1];
    expect(r12).toMatchObject({ lateN: 1, lateOf: 12, late: 0 });
    expect(r12.ss).toBe(3);   // แกว่ง 1.76 < ใช้ 2 วัน (2.6) → 3 · สัปดาห์ก่อนเบิกครั้งแรก (มีแค่รับเข้า) ไม่นับเป็นใช้ 0
    expect(r12.weeks).toEqual([10, 12, 8, 10]);
    expect(run(items, moves, po, { from: D(-20) })[0]).toMatchObject({ mode: 'cut', weeks: [91], how: 'rule', rule: 7 });
  });
});

describe('store.js — นับตัดเบิก (นับสต๊อกสัปดาห์ละครั้ง ส่วนที่ขาด = ใช้ไป)', () => {
  const D = (n) => TS.addDays(T, n);   // T = ศ. 11 ธ.ค.
  // กล่อง: รับ 500 · นับตัดทุกศุกร์ (ตัด 100 / 70 / 84) · รอบที่ยกเลิกแล้วไม่นับ · ถุงมือนับตรง (แถว 0) · เทปนับครั้งเดียว + เบิกปกติหลังนับ
  const fixture = () => {
    seq = 0;
    const items = [item('S0001', { qty: 246, price: 5 }), item('S0002', { qty: 30, price: 1 }), item('S0003', { qty: 75, price: 2 })];
    const moves = [
      mv(D(-30), 'S0001', 'in', 500), mv(D(-30), 'S0002', 'in', 30), mv(D(-30), 'S0003', 'in', 100),
      mv(D(-21), 'S0001', 'out', -100, { cnt: 400 }), mv(D(-14), 'S0001', 'out', -70, { cnt: 330 }), mv(D(-14), 'S0002', 'adj', 0, { cnt: 30 }),
      mv(D(-7), 'S0001', 'out', -84, { cnt: 246 }), mv(D(-7), 'S0002', 'adj', 0, { cnt: 30 }), mv(D(-7), 'S0003', 'out', -20, { cnt: 80 }),
      mv(D(-3), 'S0001', 'out', -10, { cnt: 236 }),
      mv(D(-2), 'S0003', 'out', -5, { who: 'สมมติ' }),
    ];
    moves.push(mv(D(-3), 'S0001', 'undo', 10, { undo: 10, cnt: 236 }));   // นับวันที่ 8 ผิด กลับรายการแล้ว
    return { items, moves };
  };

  it('cutDays: วันนับของแต่ละของ ไม่เอารอบที่กลับรายการ · cutWin: รอบล่าสุด ย้อนได้ราว lookback วัน', () => {
    const { moves } = fixture();
    const C = TS.cutDays(moves);
    expect(C).toEqual({ S0001: [D(-21), D(-14), D(-7)], S0002: [D(-14), D(-7)], S0003: [D(-7)] });
    expect(TS.cutWin(C.S0001, T, 30)).toEqual({ s: D(-21), e: D(-7) });
    expect(TS.cutWin(C.S0001, T, 7)).toEqual({ s: D(-14), e: D(-7) });
    expect(TS.cutWin(C.S0001, T, 3)).toEqual({ s: D(-14), e: D(-7) });   // รอบเดียวยาวกว่า lookback ใช้ทั้งรอบ
    expect(TS.cutWin(C.S0001, D(-10), 30)).toEqual({ s: D(-21), e: D(-14) });
    expect(TS.cutWin(C.S0003, T, 30)).toEqual({ s: null, e: D(-7) });
    expect(TS.cutWin(undefined, T, 30)).toBe(null);
  });

  it('plan: ใช้ต่อวันตามรอบนับ · คงเหลือคาด = ในระบบ − ที่คาดว่าใช้หลังวันนับ (หักที่เบิกปกติแล้ว) · นับครั้งเดียว = นับตั้งแต่มีข้อมูล', () => {
    const { items, moves } = fixture();
    const P = Object.fromEntries(TS.plan(items, moves, [], { today: T, from: D(-60), days: 30, cover: 30 }).map((r) => [r.id, r]));
    expect(P.S0001).toMatchObject({ per: 11, span: 14, book: 246, qty: 169, last: D(-7), left: 15 });   // (70+84) ÷ 14 · 246 − 11×7
    const P7 = Object.fromEntries(TS.plan(items, moves, [], { today: T, from: D(-60), days: 7, cover: 30 }).map((r) => [r.id, r]));
    expect(P7.S0001).toMatchObject({ per: 12, span: 7, qty: 162 });
    expect(P.S0002).toMatchObject({ per: 0, qty: 30, book: 30, last: D(-7) });
    expect(P.S0003).toMatchObject({ per: 0.83, span: 24, book: 75, qty: 74.19, last: D(-7) });   // 20 ÷ 24 วัน · คาดใช้ 5.81 เบิกลงแล้ว 5
    expect(TS.plan(items, moves, [], { today: D(-7), from: D(-60), days: 30, cover: 30 }).find((r) => r.id === 'S0001')).toMatchObject({ qty: 246, book: 246 });   // วันนับ = ในระบบ
  });

  it('rates: ของที่นับตัดเบิก ใช้ต่อ 100 ออเดอร์ตามรอบนับ (ออเดอร์วันเดียวกัน) · promoPlan / project ใช้คงเหลือคาด', () => {
    const { items, moves } = fixture();
    const orders = {};
    for (let d = -40; d <= -1; d++) orders[D(d)] = 100;
    const R = TS.rates(items, moves, orders, { today: T, days: 90, hol: [] });
    expect(R.by.S0001).toEqual({ used: 154, rate: 11, win: { start: D(-20), end: D(-7), orders: 1400 } });
    expect(R.by.S0003.win).toEqual({ start: R.start, end: D(-7), orders: 100 * (TS.dayDiff(R.start, D(-7)) + 1) });
    const pp = TS.promoPlan(items, moves, [], { today: T, day: D(4), orders: 1000, others: [], rates: { S0001: 11 }, from: D(-60), days: 30 });
    expect(pp.find((r) => r.id === 'S0001')).toMatchObject({ before: 125, need: 110 });   // 169 − 11×4
    expect(TS.project(items[0], [D(2)], [0], { today: T, use: () => 11, arr: [], have: { S0001: 169 } })[0].before).toBe(147);
    expect(TS.monthNeed(items[0], D(2), D(10), { today: T, use: () => 11, arr: [], have: { S0001: 169 } })).toBe(0);   // 169 − 11×10 = 59
  });

  it('costPerOrder: รอบนับ (หลังวันนับก่อน .. วันนับนี้] × ราคา ÷ ออเดอร์วันเดียวกัน · รอบแรกไม่คิด · วันไม่กรอกใช้ค่ากลาง', () => {
    const { items, moves } = fixture();
    const orders = {};
    for (let d = -13; d <= -7; d++) if (d !== -10) orders[D(d)] = 100;   // 1 ธ.ค. ลืมกรอก
    const dec = TS.costPerOrder(items, moves, orders, { start: '2026-12-01', end: '2026-12-31', today: T, hol: [] });
    expect(dec.mode).toBe('cut');
    expect(dec.weeks).toEqual([{ start: D(-13), e: D(-7), days: 7, value: 460, orders: 700, have: 6, miss: 1, per: 0.66, first: false }]);   // 84×5 + 20×2
    expect(dec).toMatchObject({ value: 460, orders: 700, miss: 1, per: 0.66 });
    const nov = TS.costPerOrder(items, moves, orders, { start: '2026-11-01', end: '2026-11-30', today: T, hol: [{ date: D(-17) }] });
    expect(nov.weeks.map((w) => [w.e, w.first, w.value, w.miss])).toEqual([[D(-21), true, 0, 0], [D(-14), false, 350, 6]]);   // วันหยุดไม่นับว่าลืม
    expect(nov.per).toBe(0.58);   // 350 ÷ (100 × 6)
  });

  it('costPerOrder: ไม่มีการนับเลย = สัปดาห์ จ.–อา. ถึงเมื่อวาน · month(): ที่นับตัดเบิกรวมเป็น "🔢 นับตัดเบิก" ไม่นับเป็นครั้งเบิก', () => {
    seq = 0;
    const items = [item('S0001', { price: 2 })];
    const moves = [mv('2026-12-02', 'S0001', 'out', -10, { who: 'สมมติ' }), mv('2026-12-08', 'S0001', 'out', -5, { who: 'สมมติ' }), mv('2026-12-09', 'S0001', 'ret', 1, { who: 'สมมติ' })];
    const W = TS.costPerOrder(items, moves, { '2026-12-02': 40 }, { start: '2026-12-01', end: '2026-12-31', today: T, hol: [] });
    expect(W.mode).toBe('week');
    expect(W.weeks.map((w) => [w.start, w.e, w.value, w.orders, w.miss])).toEqual([['2026-12-01', '2026-12-06', 20, 240, 5], ['2026-12-07', '2026-12-10', 8, 160, 4]]);
    const f = fixture();
    const M = TS.month(f.items, { S0001: 0, S0002: 0, S0003: 0 }, f.moves, { from: D(-30), start: '2026-12-01', end: T });
    expect(M.outCount).toBe(1);
    expect(M.who).toEqual([{ who: '🔢 นับตัดเบิก', value: 460, n: 2 }, { who: 'สมมติ', value: 10, n: 1 }]);
  });
});

describe('store.js — ใช้/วัน ตั้งต้น (ยอดจากระบบเดิม ใช้จนมียอดจริงครบ 4 สัปดาห์)', () => {
  const D = (n) => TS.addDays(T, n);   // T = ศ. 11 ธ.ค.
  const P = (items, moves, today, o) => Object.fromEntries(TS.plan(items, moves, [], { today, from: D(-60), days: 30, cover: 30, ...o }).map((r) => [r.id, r]));

  it('plan: ยังไม่มียอดจริง ใช้ยอดตั้งต้นคิดพอใช้ / แนะนำสั่ง · ไม่ตั้ง = เหมือนเดิม', () => {
    seq = 0;
    const items = [item('S0001', { qty: 500, lead_days: 10, per0: 50, per0_day: T }), item('S0002', { qty: 500, lead_days: 10 }), item('S0003', { qty: 5, per0: null, per0_day: null })];
    const by = P(items, [mv(T, 'S0001', 'in', 500), mv(T, 'S0002', 'in', 500)], T);
    expect(by.S0001).toMatchObject({ per: 50, real: 0, src: 'start', left: 10, suggest: 1500, status: 'order' });   // 50 × (10 + 30) − 500
    expect(by.S0001.start).toEqual({ per: 50, day: T, from: null, n: 0, need: 28, on: true });
    expect(by.S0002).toMatchObject({ per: 0, src: null, start: null, left: null, status: 'ok' });
    expect(by.S0003).toMatchObject({ per: 0, src: null, start: null });
  });

  it('นับตัดเบิก: นับครั้งแรกถึงล่าสุดหลังวันที่ตั้งครบ 28 วัน = ใช้ยอดจริง · ก่อนนั้นใช้ยอดตั้งต้น (คงเหลือคาดก็ใช้ยอดนี้)', () => {
    seq = 0;
    const items = [item('S0001', { qty: 300, per0: 50, per0_day: T })];
    const ms = [mv(D(-3), 'S0001', 'out', -700, { cnt: 1000 })];   // นับก่อนวันที่ตั้ง ไม่นับเป็นข้อมูลจริง
    [3, 10, 17, 24, 31].forEach((d) => ms.push(mv(D(d), 'S0001', 'out', -140, { cnt: 1 })));
    const upto = (n) => ms.filter((m) => m.day <= D(n));
    expect(P(items, upto(24), D(26)).S0001).toMatchObject({ src: 'start', per: 50, qty: 200, book: 300, start: { from: D(3), n: 21, on: true } });   // 300 − 50 × 2
    expect(P(items, upto(31), D(31)).S0001).toMatchObject({ src: 'real', per: 20, real: 20, qty: 300, start: { n: 28, on: false } });   // 140 × 4 ÷ 28
    // ตั้งเลขใหม่ = เริ่มนับ 4 สัปดาห์ใหม่
    expect(P([{ ...items[0], per0: 80, per0_day: D(31) }], upto(31), D(31)).S0001).toMatchObject({ src: 'start', per: 80, start: { from: D(31), n: 0 } });
  });

  it('ลงเบิกปกติ: ครบ 28 วันนับจากเบิกครั้งแรกหลังวันที่ตั้ง · รับเข้าอย่างเดียวไม่นับ', () => {
    seq = 0;
    const items = [item('S0001', { qty: 300, per0: 50, per0_day: T })], ms = [mv(T, 'S0001', 'in', 900)];
    expect(P(items, ms, D(60), { from: T }).S0001).toMatchObject({ src: 'start', per: 50, start: { n: 0 } });
    ms.push(mv(D(2), 'S0001', 'out', -30));
    expect(P(items, ms, D(29)).S0001).toMatchObject({ src: 'start', per: 50, qty: 300, start: { from: D(2), n: 27 } });
    expect(P(items, ms, D(30)).S0001).toMatchObject({ src: 'real', per: 1, start: { n: 28, on: false } });   // 30 ÷ 30
  });

  it('จุดสั่งแนะนำ / วันโปร / ใบทั้งเดือน ใช้ยอดตั้งต้นด้วย', () => {
    seq = 0;
    const items = [item('S0001', { qty: 1000, name: 'กล่อง สมมติ', lead_days: 10, per0: 50, per0_day: T })], ms = [mv(D(-1), 'S0001', 'out', -4)];
    const rows = TS.plan(items, ms, [], { today: T, from: D(-60), days: 30, cover: 30 });
    expect(TS.safety(items, ms, [], { today: T, from: D(-60), rows })[0]).toMatchObject({ per: 50, src: 'start', how: 'rule', rule: 7, ss: 350 });
    const orders = {};
    for (let d = -40; d <= -1; d++) orders[D(d)] = 200;
    const R = TS.rates(items, ms, orders, { today: T, days: 90, hol: [] });
    expect(R.ok).toBe(false);   // ข้อมูลเบิกยังน้อย แต่ของที่มียอดตั้งต้นคิดให้ได้
    expect(R.by.S0001).toEqual({ used: 0, rate: 25, start: true });   // 50 ÷ 200 × 100
    const rates = { S0001: 25 };
    expect(TS.promoPlan(items, ms, [], { today: T, day: D(4), orders: 1000, others: [], rates, from: D(-60), days: 30 })[0]).toMatchObject({ src: 'start', rate: 25, per: 50, before: 800, need: 250 });
    const use = TS.useModel(items, ms, [], { today: T, from: D(-60), days: 30, rates, orders: (d) => (d === D(4) ? 1000 : 200) });
    expect([use('S0001', D(1)), use('S0001', D(4))]).toEqual([50, 250]);
    // ออเดอร์กรอกไม่ถึง 7 วัน = ยังเทียบไม่ได้ ใช้ต่อวันตั้งต้นตรง ๆ
    expect(TS.rates(items, ms, { [D(-1)]: 200 }, { today: T, days: 90, hol: [] }).by.S0001.rate).toBe(null);
    expect(TS.useModel(items, ms, [], { today: T, from: D(-60), days: 30, rates: { S0001: null }, orders: () => 200 })('S0001', D(1))).toBe(50);
  });

  it('readRates: จับคู่ด้วยชื่อ ไม่สนลำดับ · ใช้ช่องที่หัวเขียน ใช้/วัน ช่องแรก · รวม / 0 / ว่าง ข้าม · ชื่อไม่ตรงบอก', () => {
    const items = [item('S0001', { name: 'กล่อง เอ' }), item('S0002', { name: 'กล่อง บี' }), item('S0003', { name: 'กล่อง ซี' }), item('S0009', { name: 'เลิกใช้', active: false })];
    const t = ['แผนสมมติ\t\t', 'รายการ\tคงเหลือ\tใช้/วัน ปัจจุบัน\tเผื่อ\tใช้/วัน ที่ใช้วางแผน', ' กล่อง  บี\t700\t44.4\t0\t44.4', 'กล่อง เอ\t0\t1,250.25\t20%\t999',
      'กล่อง ซี\t0\t0\t\t0', 'ของอื่น\t1\t9\t\t9', 'เลิกใช้\t1\t9\t\t9', 'รวม\t700\t1294\t\t99'].join('\n');
    expect(TS.readRates(t, items)).toEqual({ hits: [{ id: 'S0002', name: 'กล่อง บี', per: 44.4 }, { id: 'S0001', name: 'กล่อง เอ', per: 1250.25 }], miss: ['ของอื่น', 'เลิกใช้'], bad: [], err: '' });
    expect(TS.readRates('กล่อง เอ\t12.5\nS0002\t3', items).hits.map((h) => [h.id, h.per])).toEqual([['S0001', 12.5], ['S0002', 3]]);   // ไม่มีหัว ช่องตัวเลขเดียว
    expect(TS.readRates('กล่อง เอ\t12.5\t9', items)).toMatchObject({ hits: [], err: expect.stringContaining('หลายช่อง') });
    expect(TS.readRates('ชื่อสินค้า\tใช้/วัน\tใช้/เดือน\nกล่อง เอ\tผิด\t9\nกล่อง บี\t5\t9\nกล่อง บี\t6\t9', items)).toMatchObject({ hits: [{ id: 'S0002', per: 5 }], bad: ['กล่อง เอ', 'กล่อง บี (มี 2 ยอด)'] });
    expect(TS.readRates('', items).err).not.toBe('');
    expect(TS.readRates('กล่อง เอ', items).err).not.toBe('');
    expect(TS.readRates('รหัส\tใช้/วัน\nZZZ\t5', items)).toMatchObject({ hits: [], miss: ['ZZZ'], err: 'ไม่มีชื่อที่ตรงกับของในคลัง' });
  });
});

describe('หน้า store/index.html — อยู่ในแอปทีม หน้าตาเดียวกับตารางกะ / สมุดกะ', () => {
  const html = read('team/store/index.html');
  const head = html.slice(0, html.indexOf('</head>'));

  it('ใบแบ่งงวด: 📋 ทำใบเดือนหน้า / สั่งซ้ำ + ↪ ย้ายที่ขาด เฉพาะหัวหน้า · ย้ายแล้วแก้ใบด้วย savePO แล้วเปิดใบให้ส่งร้าน · รับของขาดแล้วถามย้าย', () => {
    expect(html).toMatch(/function poDActs\(p, hasPlan, t\) \{\s*if \(!isHead\(\)\) return '';/);
    expect(html).toContain("(late && nr && isHead() ? '<button type=\"button\" class=\"btn sm po-mv\" data-po=\"move\"");
    expect(html).toContain("await api.savePO({ id: id, no: p.no, sup: p.sup, day: p.day, due: '', note: p.note, lines: mv.lines });");
    expect(html).toMatch(/if \(isHead\(\)\) moveForm\(np, /);
    expect(html).toContain("poForm(null, ls, nm ? { mode: 'week', ym: ym, wd: nm.wd } : { mode: 'one' });");
  });

  it('🏅 คะแนนร้าน: ปุ่มที่ 3 ในแท็บสั่งซื้อ (#order/sup) · โหลดย้อนไม่เกิน 400 วัน และครั้งเดียวต่อช่วง (ไม่วนโหลดซ้ำ) · Excel', () => {
    expect(html).toContain('<button type="button" data-om="sup">🏅 คะแนนร้าน</button>');
    expect(html).toContain("if (tab === 'order') UI.o.mode = p[1] === 'promo' || p[1] === 'sup' || p[1] === 'safe' ? p[1] : 'plan';");
    expect(html).toContain("cap = TS.addDays(t, -400);");
    expect(html).toContain("if (RANGE.from > X.need && !spTried[X.need]) {");
    expect(html).toContain("spBusy = false; spTried[X.need] = true;");
    expect(html).toContain("S: TS.supScore(D.po, D.moves, from, t)");
    expect(html).toMatch(/download\('คลังของใช้-คะแนนร้าน-'/);
  });

  it('รับเข้า (เบิก/รับ): ของที่มีใบสั่งค้างรับผูกใบเก่าสุดให้ → รับตามใบ (ตัดค้างรับ) · เลือกไม่ใช่ของใบสั่งได้ · เกินค้างไม่บันทึก · รับตามใบเตือนอาจรับซ้ำ', () => {
    expect(html).toContain("return ops.filter(function (x) { return String(x.po.id) === String(l.po); })[0] || ops[0] || null;");
    expect(html).toContain('ไม่ใช่ของใบสั่ง</option>');
    expect(html).toContain("P.po ? await api.receivePO(P.po.id, day, P.lines, doc, note) : await api.post(MV.kind, day, P.lines, who, doc, note)");
    expect(html).toContain("MV.lines = MV.lines.filter(function (l) { return P.src.indexOf(l) < 0; });");
    expect(html).toContain("if (o.qty > lp.left) { bad.push(");
    expect(html).toContain("var body = looseBox(p, t) + ");
    expect(html).toContain("if (dup.length && !confirm('อาจรับซ้ำ: '");
    expect(html).toContain("tag('warn', 'อาจรับซ้ำ')");
  });

  it('เบิก / รับ มือถือ (หน้างาน): รายการแตะ ＋ / − ใช้ตะกร้าเดียวกับตาราง · พนักงานเบิก / คืน / รับเข้าได้ ชื่อตัวเอง · ไม่เห็นสั่งซื้อ / สรุปเดือน', () => {
    expect(html).toContain('<div class="m-mob" id="m-mob">');
    expect(html).toContain('<div class="wrap free m-desk"><table class="t" id="m-grid"></table></div>');
    expect(html).toMatch(/@media \(max-width:600px\)\{\s*\.m-mob\{display:block\}\s*\.m-desk\{display:none !important\}/);
    expect(html).toContain("function canMove() { return role === 'head' || role === 'lead' || role === 'staff'; }");
    expect(html).toContain("var ro = !canMove();");
    expect(html).toContain("var STAFF_TABS = ['stock', 'move', 'eq', 'log'];");
    expect(html).toContain("$('m-who').readOnly = me; if (me) $('m-who').value = G.name();");
    expect(html).toContain("if (!v && !row.classList.contains('off')) mvSet(id, 1);");
    expect(html).toContain('drawMob();\n    var n = MV.lines.filter');
    expect(html).toContain("#m-form:not(.more) .m-opt{display:none}");
  });

  it('🔗 ผูกใบ: ปุ่มในประวัติข้างกลับรายการ (หัวหน้า) · ป้ายยังไม่ผูกใบ · ปุ่มในกล่องอาจรับซ้ำ · ผูกเสร็จเปิดหน้ารับของกลับ', () => {
    expect(html).toContain("lnk = !gone && TS.linkFor(m, D.po).length > 0;");
    expect(html).toContain("(can && lnk ? '<button type=\"button\" class=\"btn sm\" data-link=\"' + m.id + '\"");
    expect(html).toContain("if ((b = e.target.closest('[data-link]'))) return linkForm(+b.getAttribute('data-link'));");
    expect(html).toContain("(isHead() ? looseLinks(p, t) :");
    expect(html).toContain("var r = await api.linkPO(id, pid);");
    expect(html).toContain("if (np && (np.status === 'open' || np.status === 'part')) recvForm(np);");
  });

  it('🛡 จุดสั่ง: มุมมองที่ 4 ในสั่งซื้อ (#order/safe) · หัวหน้าติ๊กแล้วบันทึกแค่ min_qty · ใช้ปกติมีปุ่มเตือนจุดสั่งไม่พอ', () => {
    expect(html).toContain('<button type="button" data-om="safe">🛡 จุดสั่ง</button>');
    expect(html).toContain("p[1] === 'safe' ? p[1] : 'plan'");
    expect(html).toContain("TS.safety(D.items, D.moves, D.po, { today: today(), from: RANGE.from, rows: planRows() })");
    expect(html).toContain('return { id: id, min_qty: n };');
    expect(html).toContain('await api.saveItems(lines);');
    expect(html).toContain('data-om="safe">🛡 จุดสั่งยังไม่พอ');
    expect(html).toContain("ensureFrom(need)");
    expect(html).toContain('id="o-safeinfo"');
  });

  it('ใช้/วัน ตั้งต้น: ช่องใน ✏ แก้รายการ + 📋 วางจาก Excel จับคู่ชื่อ (หัวหน้ากดบันทึกเอง) · ป้าย ตั้งต้น ใต้ตัวเลข', () => {
    expect(html).toContain("['per0', 'ใช้/วัน ตั้งต้น', 92, 1,");
    expect(html).toContain('data-s="rates"');
    expect(html).toContain("(c[0] === 'per100' || c[0] === 'per0' ? null : 0)");
    const dlg = html.slice(html.indexOf('function ratesDlg('), html.indexOf('async function seedDemo('));
    expect(dlg.length).toBeGreaterThan(500);
    expect(dlg).not.toContain('api.');   // ใส่ในตารางแก้เท่านั้น
    expect(html.match(/perCell\(r\)/g).length).toBe(4);   // สต๊อก · ใช้ปกติ · จุดสั่ง + ตัวมันเอง
  });
  it('🔢 นับสต๊อก: ค่าเริ่มเป็นนับตัดเบิก (post cut) · ✏ ปรับยอดแยกไว้แก้ยอดผิด · ควรสั่งแสดงคงเหลือคาด ≈ · สรุปเดือนมีค่าของใช้ต่อออเดอร์', () => {
    expect(html).toContain("UI.cday = today(); UI.cmode = 'cut';");
    expect(html).toContain("await api.post(cut ? 'cut' : 'count', UI.cday,");
    expect(html).toContain('data-cm="adj"');
    expect(html).toContain("'<td class=\"num\">' + qtyCell(r) + '</td>");
    expect(html).toContain('W.use = poUse(); W.have = poHave();');
    expect(html).toContain('{ today: t, use: W.use, arr: W.arr, have: W.have }');
    expect(html).toContain('cpoBox(start, end) +');
    expect(html).toContain("TS.costPerOrder(D.items, D.moves, O.orders, { start: start, end: end, today: t, hol: O.hol })");
    expect(html).not.toContain('TS.KIND[m.kind]');
  });

  it('เข้าด้วยบัญชีทีม (team-gate data-page="store") · โครง .wms-shell > เมนู + .wms-main · ที่อยู่ไฟล์สองชั้นขึ้นไป', () => {
    expect(head).toMatch(/<script src="\.\.\/team-shell\.js"><\/script>\s*<script src="\.\.\/team-config\.js"><\/script>\s*<script src="\.\.\/team-db\.js"><\/script>\s*<script src="\.\.\/team-gate\.js" data-page="store"><\/script>/);
    expect(head).toMatch(/<script src="store-db\.js"><\/script>\s*<script src="store\.js"><\/script>/);
    expect(html).toContain('<div class="wms-shell">\n<div data-team-bar></div>\n<div class="wms-main">');
    expect(html).toContain('</div><!-- /.wms-main -->\n</div><!-- /.wms-shell -->');
    expect(html).toContain("mountMotion(document, '../../')");
    expect(html).not.toMatch(/wms-gate\.(js|css)|wms-shell\.js|data-wms-shell/);
    expect(html).not.toMatch(/(src|href)="\.\.\/(team\/|wms-|icons\/)|'\.\.\/team\/'/);
    expect(html).toContain('TeamShell.refresh()');
  });

  it('แท็บทุกแท็บมี data-page + หน้าของมัน · ลิงก์ #order #eq จากงานหัวหน้าเปิดได้', () => {
    for (const t of ['stock', 'move', 'eq', 'order', 'log', 'month']) {
      expect(html).toContain(`class="mod-tab${t === 'stock' ? ' active' : ''}" data-page="${t}"`);
      expect(html).toContain(`<section id="p-${t}" class="page`);
    }
    expect(html).toContain("['stock', 'move', 'eq', 'order', 'log', 'month'].indexOf(p[0])");
  });

  it('ไม่ต่อ Firebase / ไม่มีกุญแจของใคร · ของตัวอย่างในโหมดซ้อมเป็นของสมมติ', () => {
    for (const f of ['team/store/index.html', 'team/store/store.js', 'team/store/store-db.js', 'team/store/store-phone.js']) {
      const s = read(f);
      expect(s, f).not.toMatch(/firebase|apiKey|AIza[0-9A-Za-z_-]{10}|service_role/i);
      expect(s, f).not.toMatch(/[\u0E80-\u0EFF]/);   // ไม่มีตัวอักษรลาวปน
    }
    const seed = html.slice(html.indexOf('async function seedDemo'), html.indexOf('$(\'s-q\')'));
    for (const m of seed.matchAll(/name: '([^']+)'/g)) expect(m[1]).toMatch(/สมมติ/);
    expect(seed).toContain('if (!G.demo()) return;');
    expect(html).toContain("(G.demo() ? '<br><br><button type=\"button\" class=\"btn\" data-s=\"seed\">");
  });

  it('เลขบนเมนู + การ์ดหน้าวันนี้ใช้ตัวเลขชุดเดียวกับ store_summary (จำใน wms:team:store:sum)', () => {
    expect(html).toContain("SUM_KEY = 'wms:team:store:sum'");
    expect(read('team/team-shell.js')).toContain("var STORE_KEY = 'wms:team:store:sum';");
    const home = read('team/index.html');
    expect(home).toContain("var STORE_SUM = 'wms:team:store:sum'");
    expect(home).toContain('<script src="store/store-db.js"></script>');
    for (const k of ['items', 'out', 'low', 'eq', 'fix', 'po', 'po_late', 'late']) {
      expect(html, k).toMatch(new RegExp(`[{ ,]${k}: `));
      expect(read('../supabase/team.sql'), k).toContain(`'${k}', (select count(*)`);
    }
  });

  it('ไฟล์สำรองในหน้าตั้งค่ารวมคลังของใช้ด้วย · หน้าคลังกู้จากไฟล์สำรองเดียวกันได้ (เอาแต่ก้อน store/)', () => {
    const home = read('team/index.html');
    expect(home).toContain('st = await StoreDB.open(db).exportRows();');
    expect(home).toContain("TS.backupFile(rows.concat(st || [], fu || [], pk || [], rd || [], sc || []), 'browser')");
    expect(html).toContain("j.rows.filter(function (r) { return r && /^store\\//.test(r.k); })");
    expect(html).toContain("kind: 'outbound-team-backup', v: 1");
  });

  it('ป้าย QR: ติ๊กเลือกเอง + จำนวนต่อการยิง · A4 / สติกเกอร์ 100×150 · 1 รายการ = 1 แผ่น ไม่มีแผ่นเปล่า · ค้างในกล้องไม่บวกซ้ำ', () => {
    expect(html).toContain("var LB_PAGE = { st: '100mm 150mm', a4: 'A4 portrait' };");
    expect(html).toContain('data-lbp="st">สติกเกอร์ 100×150 มม.</button><button type="button" data-lbp="a4">A4</button>');
    expect(html).toContain("'@page{size:' + page + ';margin:0}'");
    expect(html).toContain('html.lb-print body>*:not(#print-area){display:none!important}');   // ไม่ซ่อนแบบนี้ = แผ่นเปล่าตามความยาวหน้าเว็บ
    expect(html).toMatch(/\.slb\{[^}]*height:149mm[^}]*break-after:page/);
    expect(html).toContain('.slb.a4{--u:1.9mm;width:210mm;height:296mm;');
    expect(html.match(/window\.print\(\)/g)).toHaveLength(1);                                 // ทุกปุ่มพิมพ์ผ่าน doPrint — ขนาดป้ายไม่ค้างไปใบสั่ง A4
    expect(html).toContain("P.some(lbBad)");
    expect(html).toContain('if (raw === SCAN.last && now - SCAN.lastAt <= 1500) { if (TS.readLabel(raw)) SCAN.lastAt = now; }');
    expect(html).toContain("p[2].toUpperCase(), TS.labelQty(p[3]));");
  });

  it('ป้าย QR ที่ชั้น: พิมพ์จากแท็บสต๊อก · ลิงก์ทำครั้งเดียวแล้วเหลือ #move · ส่องค้างไม่บวกซ้ำ · ล็อกอินแล้วกลับมาตรงของชิ้นเดิม', () => {
    expect(html).toContain('data-s="qr">🏷 ป้าย QR</button>');
    expect(html).toContain('TS.labelUrl(location.origin + location.pathname, i.id, G.demo(), lbRaw(i))');
    expect(html).toContain("(G.demo() ? ' · ป้ายซ้อม — ห้ามติดจริง'");
    const route = html.slice(html.indexOf('  function route() {'), html.indexOf("$('tabs').addEventListener"));
    expect(route).toContain("history.replaceState(null, '', location.pathname + location.search + '#move');");
    expect(route).toContain('if (!canMove()) return;');
    expect(html).toContain('if (lb && !lb.qty) { var had = !!mvLine(i.id); if (!had) mvBlank(i);');
    const home = read('team/index.html');
    expect(home).toContain("' + Q + '#move/scan\">📷 เบิกของ</a>");
    expect(home).toContain("' + Q + '#move/in\">📦 รับเข้า / คืน</a>");
    expect(route).toContain("if (!p[2] && (p[1] === 'in' || p[1] === 'ret')) goMove(p[1]);");
    expect(home).toContain("|| nx[1]) + '/' + Q + at); return;");
  });

  it('เบิกเร็ว (มือถือ): ส่องป้าย / กดเบิกของ = หน้าเบิกปุ่มเดียว · คอมยังเป็นตาราง · ปิดหน้า = ดับกล้อง', () => {
    expect(html).toContain("if (p[1] === 'scan') { if (isMob()) qkOpen(true); else goMove('out'); }");
    expect(html).toContain("if (kind === 'out' && isMob()) {");
    expect(html).toContain("function isMob() { return matchMedia('(max-width:600px)').matches; }");
    const hide = html.slice(html.indexOf('  function qkHide() {'), html.indexOf('  function qkCam() {'));
    expect(hide).toContain('if (SCAN.ui === QK_UI) scanStop();');
    expect(html).toContain('if (!SCAN.on || SCAN.seq !== my) { stream.getTracks()');       // ปิดก่อนกล้องเปิดเสร็จ = ดับ ไม่ค้าง
    expect(html).toContain("w.readOnly = isStaff(); w.value = isStaff() ? G.name()");        // พนักงานเบิกในชื่อตัวเอง
    expect(html).toContain("if (MV.kind === 'out' && QK.unsure) { qkOpen(false);");          // ค้างตอนเน็ตหลุด ฟอร์มเดิมไม่ส่งซ้ำ
  });

  /** รันปุ่มเบิกจริงจากหน้าเว็บกับฐานข้อมูลปลอม · net: 'ok' | 'lost' = ลงแล้วแต่คำตอบหาย | 'fail' = ไปไม่ถึง */
  const quick = (qty, stock = 100) => {
    const src = html.slice(html.indexOf('  function qkRefused(e) {'), html.indexOf("  $('qk-open').addEventListener"));
    const db = { net: 'ok', online: true, posts: 0, stock, moves: [{ id: 5, kind: 'out', item: 'S0001', qty: -qty, who: 'เอ' }] };   // เคยเบิกเท่ากันมาก่อน — ห้ามเข้าใจว่าเป็นครั้งนี้
    const snap = () => ({ items: [{ id: 'S0001', name: 'กล่อง สมมติ', unit: 'กล่อง', qty: db.stock }], moves: db.moves.slice() });
    const els = {}, $ = (k) => (els[k] = els[k] || { value: 'เอ', textContent: '', className: '' });
    const lost = () => Object.assign(new Error('ต่อเน็ตไม่ได้'), { team: true, code: '' });
    const api = { post: async (kind, day, lines) => {
      db.posts++;
      if (db.net === 'fail') throw lost();
      if (lines[0].qty > db.stock) throw Object.assign(new Error('ของไม่พอ'), { team: true, code: 'P0001' });
      db.stock -= lines[0].qty; db.moves.push({ id: 5 + db.posts, kind: 'out', item: 'S0001', qty: -lines[0].qty, who: 'เอ' });
      if (db.net === 'lost') throw lost();
    } };
    const QK = { unsure: null, done: null }, MV = { lines: [{ item: 'S0001', qty: String(qty) }] };
    const run = new Function('$', 'api', 'QK', 'MV', 'TS', 'f', 'snap', 'db', `var D = snap(), QK_OFF = 'OFF', navigator = {};
      function item(id) { return D.items.filter(function (i) { return i.id === id; })[0]; }
      function qkLines() { return MV.lines; } function qkCamOff() {} function qkDraw() {} function today() { return '2026-12-23'; } function errText(e) { return e.message; }
      async function reload() { if (db.online) D = snap(); else throw new Error('offline'); }
      ${src}; return qkSave;`)($, api, QK, MV, TS, String, snap, db);
    return { db, QK, MV, msg: () => els['qk-msg'].textContent, go: () => run({}) };
  };
  it('เบิกเร็ว: เน็ตหลุดตอนกดเบิก ไม่เบิกซ้ำ แม้แก้จำนวนแล้วกดใหม่', async () => {
    const a = quick(20); await a.go();                                   // ปกติ
    expect([a.db.posts, a.db.stock, a.QK.done[0].left, a.MV.lines.length]).toEqual([1, 80, 80, 0]);

    const b = quick(20); b.db.net = 'lost'; await b.go();                // ลงแล้วแต่คำตอบหาย โหลดใหม่ได้
    expect([b.db.posts, b.db.stock, b.QK.done[0].qty, b.QK.unsure]).toEqual([1, 80, 20, null]);

    const c = quick(20); c.db.net = 'lost'; c.db.online = false; await c.go();   // ลงแล้ว แต่เน็ตหลุดสนิท
    expect([c.msg(), c.QK.done, c.MV.lines.length]).toEqual(['OFF', null, 1]);
    c.MV.lines[0].qty = '40'; await c.go();                              // ยังหลุดอยู่ แก้จำนวนแล้วกดอีก = ไม่ส่ง
    expect(c.db.posts).toBe(1);
    c.db.net = 'ok'; c.db.online = true; await c.go();                   // เน็ตกลับมา = บอกว่าครั้งก่อนลงแล้ว 20
    expect([c.db.posts, c.db.stock, c.QK.done[0].qty, c.QK.unsure]).toEqual([1, 80, 20, null]);
    expect(c.msg()).toContain('ครั้งก่อนบันทึกไปแล้ว');

    const d = quick(20); d.db.net = 'fail'; await d.go();                // ไปไม่ถึง (ก่อนหน้านี้เคยเบิก 20 เท่ากัน)
    expect([d.db.stock, d.QK.done, d.QK.unsure]).toEqual([100, null, null]);
    expect(d.msg()).toContain('ยังไม่ได้เบิก');
    d.db.net = 'ok'; await d.go();
    expect([d.db.posts, d.db.stock, d.QK.done[0].left]).toEqual([2, 80, 80]);

    const e = quick(20, 10); await e.go();                               // ฐานข้อมูลไม่รับ
    expect([e.db.stock, e.QK.done, e.QK.unsure]).toEqual([10, null, null]);
    expect(e.msg()).toContain('ของไม่พอ');
    expect(read('team/team-db.js')).toContain("e.code = String(r.error.code || ''); throw e;");   // แยก "ไม่รับ" ออกจาก "เน็ตหลุด"
  });

  it('ช่องเลือกใช้รายการของแอปเอง (data-ac) ไม่ใช้ datalist ของเบราว์เซอร์ · ทุกชนิดมีที่มา · มือถือตัวอักษร 16px (iPhone ไม่ซูม)', () => {
    expect(html).not.toMatch(/<datalist|\slist="/);
    const kinds = new Set([...html.matchAll(/data-ac="([a-z]+)"/g)].map((m) => m[1]));
    expect([...kinds].sort()).toEqual(['items', 'people', 'place', 'sup', 'types']);
    expect(html).toContain("' data-ac=\"' + c[0] + '\" autocomplete=\"off\"'");   // หน่วย / หมวด / ที่เก็บ ในตารางแก้รายการ
    for (const k of ['items', 'sup', 'types', 'unit', 'cat', 'place', 'who']) expect(html).toContain('LISTS.' + k + ' =');
    expect(html).toContain("kind === 'people' ? uniqList(people().concat(LISTS.who || []))");
    expect(html).toContain("$('m-who').setAttribute('data-ac', MV.kind === 'in' ? 'sup' : 'people');");
    // เลือกตอนปล่อยนิ้ว / เมาส์ ไม่ใช่ตอนกด — ไม่งั้นคลิกทะลุไปปิดหน้าต่าง
    expect(html).toContain("AC.el.addEventListener('mousedown', function (e) { e.preventDefault(); });");
    expect(html).toMatch(/AC\.el\.addEventListener\('click', function \(e\) \{ e\.stopPropagation\(\); var o = e\.target\.closest\('\[data-i\]'\); if \(o\) acPick/);
    expect(html).toMatch(/@media\(max-width:1023px\)\{\s*\.inp,\.srch,\.t input\.cell,\.t select\.cell\{font-size:16px\}/);
  });
});
