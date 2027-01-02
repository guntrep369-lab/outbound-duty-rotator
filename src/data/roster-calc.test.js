/**
 * public/team/roster/roster-calc.js — ค่าช่องในตารางกะ ที่หน้าตารางกะกับหน้า HR ใช้ร่วมกัน
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/roster/roster-calc.js'))(win);
const C = win.RosterCalc;
const BASE = win.WmsShifts.at([], '2026-11-15');
const LATE = win.WmsShifts.at([{ from: '2026-12-13', shifts: {
  morning: { name: 'กะเช้า', start: '07:00', end: '16:00' },
  evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }], '2026-12-13');

describe('คาบ', () => {
  const sp = C.sorted([{ id: 'b', start: '2026-12-13', groupA: 'evening' }, { id: 'a', start: '2026-11-15', groupA: 'morning' }]);
  it('เรียงตามวันเริ่ม จบวันก่อนคาบถัดไป คาบสุดท้ายครบ 28 วัน', () => {
    expect(sp.map((p) => p.id)).toEqual(['a', 'b']);
    expect(C.perEnd(sp[0], sp)).toBe('2026-12-12');
    expect(C.perEnd(sp[1], sp)).toBe('2027-01-09');
    expect(C.datesOf(sp[0], sp)).toHaveLength(28);
  });
  it('คาบปัจจุบัน = คาบล่าสุดที่เริ่มแล้ว', () => {
    expect(C.currentIdx(sp, '2026-11-01')).toBe(0);
    expect(C.currentIdx(sp, '2026-12-20')).toBe(1);
  });
  it('กลุ่มกับกะสลับกันตาม groupA', () => {
    expect(C.shiftOf(sp[0], 'A')).toBe('morning');
    expect(C.shiftOf(sp[1], 'A')).toBe('evening');
    expect(C.groupOf(sp[1], 'morning')).toBe('B');
  });
});

describe('ค่าช่องตามตาราง', () => {
  const hols = [{ date: '2026-12-05', name: 'วันพ่อ' }];
  it('วันหยุดพิเศษ / วันหยุดประจำ = H นอกนั้น W', () => {
    expect(C.avOf(hols, { dayOff: 0 }, '2026-12-05', 'morning', '2026-12-12', BASE)).toBe('H');
    expect(C.avOf(hols, { dayOff: 0 }, '2026-11-22', 'morning', '2026-12-12', BASE)).toBe('H'); // อาทิตย์
    expect(C.avOf(hols, { dayOff: 0 }, '2026-11-23', 'morning', '2026-12-12', BASE)).toBe('W');
  });
  it('กะบ่ายรุ่นเดิม วันสุดท้ายคาบ = 10-19 ยกเว้นคนหยุดเสาร์', () => {
    expect(C.lastOf(BASE)).toBe('10-19');
    expect(C.avOf([], { dayOff: 1 }, '2026-12-12', 'evening', '2026-12-12', BASE)).toBe('10-19');
    expect(C.avOf([], { dayOff: 6 }, '2026-12-12', 'evening', '2026-12-12', BASE)).toBe('H');
    expect(C.avOf([], { dayOff: 1 }, '2026-12-12', 'morning', '2026-12-12', BASE)).toBe('W');
  });
  it('ชุดกะที่ตั้งใหม่ไม่มีกติกาวันสุดท้าย', () => {
    expect(C.lastOf(LATE)).toBe('');
    expect(C.avOf([], { dayOff: 1 }, '2027-01-09', 'evening', '2027-01-09', LATE)).toBe('W');
  });
  it('วันโปรฯ — เลขเบิ้ล (ยกเว้น 1/1) กับวันที่ 15 · 25 · 28', () => {
    expect(['2026-12-12', '2026-11-15', '2026-11-25', '2026-11-28'].every(C.isPro)).toBe(true);
    expect(C.isPro('2027-01-01')).toBe(false);
    expect(C.isPro('2026-11-16')).toBe(false);
  });
});

describe('บอร์ดรายวัน (dayBoard) — ใครมา ใครไม่มา คนพอไหม', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [{ name: 'ก', nick: 'กอ', group: 'A', dayOff: 1 }, { name: 'ข', group: 'A', dayOff: 2 },
      { name: 'ค', group: 'A', dayOff: 3 }, { name: 'ง', group: 'B', dayOff: 0 }],
    outsource: [{ name: 'โอ', nick: 'OS1', group: 'A', dayOff: -1 }],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
    holidays: [{ date: '2026-12-10', name: 'วันรัฐธรรมนูญ' }],
    overrides: { '2026-12-04|ข': 'SL', '2026-12-04|ค': 'H' },
    late: { '2026-12-04|ก': 15 }, ot: { '2026-12-04|ก': 2 },
    minStaff: { morning: 4 }, osExtra: { '2026-12-04|morning': { req: 2 } }, shiftDefs: [],
  };
  it('ศ. 4 ธ.ค. กะเช้า (กลุ่ม A) — มา: ก (สาย 15 · OT 2) + OS ประจำ · ไม่มา: ข ลาป่วย, ค แก้เป็นหยุด · OS เสริมนับตามที่ขอ', () => {
    const b = B.dayBoard(D, '2026-12-04'), m = b.shifts[0];
    expect([b.hol, b.pro, b.last, m.id, m.group, m.def.name]).toEqual(['', false, false, 'morning', 'A', 'กะเช้า']);
    expect(m.come.map((x) => [x.name, x.nick, x.os, x.v, x.late, x.ot])).toEqual([['ก', 'กอ', false, 'W', 15, 2], ['โอ', 'OS1', true, 'W', 0, 0]]);
    expect(m.away.map((x) => [x.name, x.v, x.av, x.edited])).toEqual([['ข', 'SL', 'W', true], ['ค', 'H', 'W', true]]);
    expect([m.staff, m.osr, m.extra, m.extraReq, m.n, m.min, m.short, m.req, m.got]).toEqual([1, 1, 2, true, 4, 4, false, 2, null]);
    expect(b.shifts[1]).toMatchObject({ id: 'evening', group: 'B', min: null, short: false, n: 1 });
  });
  it('จ. 7 ธ.ค. ก หยุดประจำ — คนไม่ถึงขั้นต่ำ · วันหยุดพิเศษทุกคนไม่มาแต่ไม่เตือน · นอกคาบ = null', () => {
    const m = B.dayBoard(D, '2026-12-07').shifts[0];
    expect(m.away.map((x) => [x.name, x.v, x.edited])).toEqual([['ก', 'H', false]]);
    expect([m.n, m.short]).toEqual([3, true]);
    const h = B.dayBoard(D, '2026-12-10');
    expect(h.hol).toBe('วันรัฐธรรมนูญ');
    expect(h.shifts.every((s) => s.come.length === 0 && !s.short)).toBe(true);
    expect(B.dayBoard(D, '2026-11-01')).toBe(null);
  });
  it('วันสุดท้ายคาบ — กะบ่ายรุ่นเดิมเข้า 10-19 นับเป็นคนมา', () => {
    const b = B.dayBoard(D, '2026-12-12');
    expect(b.last).toBe(true);
    expect(b.shifts[1].come.map((x) => [x.name, x.v])).toEqual([['ง', '10-19']]);
  });
});

describe('แถวชีต HR (hrDay / hrTsv) — แยกกะ แถวละกะ คัดลอกไปวางในชีตที่ HR ให้กรอก', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 1 }, { name: 'ข', group: 'A', dayOff: 2 },
      { name: 'ค', group: 'A', dayOff: 3 }, { name: 'ง', group: 'B', dayOff: 0 }],
    outsource: [{ name: 'โอ', group: 'A', dayOff: -1 }, { name: 'บี', group: 'B', dayOff: -1 }],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
    holidays: [], overrides: { '2026-12-04|ข': 'SL' },
    ot: { '2026-12-04|ก': 2, '2026-12-04|ง': 1.5, '2026-12-04|โอ': 3, '2026-12-04|บี': 1, '2026-12-05|ก': 0, '2026-12-06|ค': 2 },
    osExtra: {
      '2026-12-04|morning': { req: 3, got: 2, ot: [{ name: 'สมชาย', h: 2 }, { n: 2, h: 1.5 }] },
      '2026-12-04|evening': { got: 1 },
      '2026-12-05|morning': { req: 2 },
      // ค (กะเช้า) อยู่ต่อช่วงกะบ่าย หัวหน้ากะบ่ายกรอก OT ให้ — นับเป็นของกะบ่าย
      '2026-12-06|evening': { otWho: { 'ค': 'หัวหน้าบ่าย' } },
    },
    shiftDefs: [],
  };
  it('ศ. 4 ธ.ค. — สองแถว เช้า / บ่าย: คนมา · OS เสริมขอ / มาจริง · OT แยกพนักงานกับ Outsource ตามกะ', () => {
    const [m, e] = B.hrDay(D, '2026-12-04');
    // กะเช้า (กลุ่ม A): ก ค มา (ข ลาป่วย) + โอ · OT ก 2 · โอ 3 + OS เสริม สมชาย 2 + 2 คน × 1.5
    expect(B.hrCells(m)).toEqual(['2026-12-04', 'Outbound เช้า', 2, 1, 3, 2, '', '', 2, 1, 8, 4]);
    // กะบ่าย (กลุ่ม B): ง + บี · ไม่ได้ขอ OS เสริมแต่มา 1 · OT ง 1.5 · บี 1
    expect(B.hrCells(e)).toEqual(['2026-12-04', 'Outbound บ่าย', 1, 1, 0, 1, '', '', 1.5, 1, 1, 1]);
    expect([m.shift, e.shift, m.miss, e.miss]).toEqual(['morning', 'evening', false, false]);
  });
  it('ขอ OS เสริมแต่ยังไม่ใส่มาจริง — ช่อง F ว่างเฉพาะกะนั้น · OT 0 ไม่นับคน · นอกคาบ = null', () => {
    const [m, e] = B.hrDay(D, '2026-12-05');
    expect([m.req, m.got, m.miss, m.otStaffN, m.otOsN]).toEqual([2, null, true, 0, 0]);
    expect([e.req, e.got, e.miss]).toEqual([0, 0, false]);
    expect(B.hrCells(m)[5]).toBe('');
    expect(B.hrDay(D, '2026-11-01')).toBe(null);
  });
  it('OT ที่หัวหน้ากะอื่นกรอกให้ — ไปอยู่แถวกะนั้น (กติกาเดียวกับสมุดกะ)', () => {
    const [m, e] = B.hrDay(D, '2026-12-06');
    expect([m.otStaffH, m.otStaffN, e.otStaffH, e.otStaffN]).toEqual([0, 0, 2, 1]);
  });
  it('หลายวันเป็นข้อความคั่นแท็บ แถวละกะ 12 ช่อง (A–L) · แผนกเปลี่ยนได้ · ไม่มีแท็บ / ขึ้นบรรทัดหลุดในช่อง', () => {
    const t = B.hrTsv(B.hrDay(D, '2026-12-04', 'Out\tbound').concat(B.hrDay(D, '2026-12-05')));
    const lines = t.split('\n');
    expect(lines.length).toBe(4);
    expect(lines.map((l) => l.split('\t').length)).toEqual([12, 12, 12, 12]);
    expect(lines[0]).toBe('2026-12-04\tOut bound เช้า\t2\t1\t3\t2\t\t\t2\t1\t8\t4');
    expect(lines[2].split('\t').slice(0, 6)).toEqual(['2026-12-05', 'Outbound เช้า', '3', '1', '2', '']);
    expect(lines[3].split('\t').slice(0, 6)).toEqual(['2026-12-05', 'Outbound บ่าย', '1', '1', '0', '0']);
  });
});

describe('เหตุผลช่อง G ของชีต HR (hrWhy) — เลือกให้ตามวันปกติ / วันโปร · หัวหน้าเลือกเองชนะ', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const base = {
    employees: [{ name: 'ก', group: 'A', dayOff: 0 }], outsource: [],
    periods: [{ id: 'p1', start: '2026-12-01', groupA: 'morning' }], holidays: [], overrides: {}, ot: {}, shiftDefs: [],
    hrWhy: [{ t: 'งานประจำวัน (สมมติ)', n: true }, { t: 'วันโปร (สมมติ)', p: true }, { t: 'อื่นๆ' }],
    extraPro: [{ date: '2026-12-17' }],
    events: [{ id: 'e1', from: '2026-12-21', to: '2026-12-23', name: 'โปรสมมติ', kind: 'promo' }, { id: 'e2', from: '2026-12-09', name: 'นับสต๊อก', kind: 'event' }],
  };
  const row = (osExtra, d, i = 0) => B.hrDay({ ...base, osExtra }, d)[i];
  it('วันปกติ / วันโปรตามกติกา / วันโปรที่เพิ่มเอง / โปรบริษัท — กิจกรรมไม่นับเป็นวันโปร', () => {
    expect(row({ '2026-12-08|morning': { req: 2 } }, '2026-12-08')).toMatchObject({ why: 'งานประจำวัน (สมมติ)', whyAuto: true });
    expect(row({ '2026-12-12|morning': { req: 2 } }, '2026-12-12').why).toBe('วันโปร (สมมติ)');   // 12.12
    expect(row({ '2026-12-17|morning': { got: 1 } }, '2026-12-17').why).toBe('วันโปร (สมมติ)');   // เพิ่มเอง · มาโดยไม่ได้ขอก็ต้องมีเหตุผล
    expect(row({ '2026-12-22|morning': { req: 1 } }, '2026-12-22').why).toBe('วันโปร (สมมติ)');   // โปรบริษัท 21–23
    expect(row({ '2026-12-09|morning': { req: 1 } }, '2026-12-09').why).toBe('งานประจำวัน (สมมติ)');
  });
  it('ไม่มี OS เสริม = ว่าง · ไม่ได้ติ๊กวันโปรใช้ตัววันปกติ · ยังไม่ตั้งตัวเลือก = ว่าง', () => {
    expect(row({}, '2026-12-08')).toMatchObject({ why: '', whyAuto: false });
    expect(row({ '2026-12-08|morning': { req: 0, got: 0 } }, '2026-12-08').why).toBe('');
    const noPro = { ...base, hrWhy: [{ t: 'งานประจำวัน (สมมติ)', n: true }], osExtra: { '2026-12-12|morning': { req: 1 } } };
    expect(B.hrDay(noPro, '2026-12-12')[0].why).toBe('งานประจำวัน (สมมติ)');
    expect(B.hrDay({ ...base, hrWhy: undefined, osExtra: { '2026-12-08|morning': { req: 1 } } }, '2026-12-08')[0].why).toBe('');
  });
  it('หัวหน้าเลือกเอง: ใช้ค่านั้น · "-" = ไม่ใส่ · รายละเอียด H เฉพาะตัวเลือก อื่นๆ · ลงช่อง G H ของแถว', () => {
    const r = row({ '2026-12-08|morning': { req: 2, got: 2, why: 'อื่นๆ', whyNote: ' ลูกค้าใหญ่เข้า ' } }, '2026-12-08');
    expect([r.why, r.whyAuto, r.whyNote]).toEqual(['อื่นๆ', false, 'ลูกค้าใหญ่เข้า']);
    expect(B.hrCells(r).slice(4, 8)).toEqual([2, 2, 'อื่นๆ', 'ลูกค้าใหญ่เข้า']);
    expect(row({ '2026-12-08|morning': { req: 2, why: 'วันโปร (สมมติ)', whyNote: 'ไม่ใช้' } }, '2026-12-08').whyNote).toBe('');
    expect(row({ '2026-12-08|morning': { req: 2, why: '-' } }, '2026-12-08')).toMatchObject({ why: '', whyAuto: false });
  });
  it('เหตุผลอย่างเดียวก็ยังเป็นช่องที่มีค่า (oxEmpty)', () => {
    expect(B.oxEmpty({ why: 'อื่นๆ' })).toBe(false);
    expect(B.oxEmpty({ whyNote: 'x' })).toBe(false);
    expect(B.oxEmpty({})).toBe(true);
  });
});

describe('OS เสริมที่ควรขอ (oxNeed) — ขั้นต่ำ − คนตามตาราง', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 1 }, { name: 'ข', group: 'A', dayOff: 2 }, { name: 'ค', group: 'B', dayOff: 0 }],
    outsource: [{ name: 'โอ', group: 'A', dayOff: -1 }],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
    holidays: [{ date: '2026-12-10', name: 'วันรัฐธรรมนูญ' }],
    overrides: { '2026-12-04|ข': 'SL' }, minStaff: { morning: 4 },
    osExtra: { '2026-12-04|morning': { req: 9, got: 9 } }, shiftDefs: [],
  };
  it('ศ. 4 ธ.ค. กะเช้า: ก + โอ มา (ข ลาป่วย) = 2 คน ขั้นต่ำ 4 → ขอ 2 · OS เสริมที่ขอไว้แล้วไม่นับเป็นคนตามตาราง', () => {
    expect(B.oxNeed(D, '2026-12-04', 'morning')).toEqual({ base: 2, min: 4, hol: false, need: 2 });
  });
  it('คนเกินขั้นต่ำ → 0 · ไม่ตั้งขั้นต่ำ / วันหยุดพิเศษ → need null · นอกคาบ → null', () => {
    const D2 = { ...D, minStaff: { morning: 1 } };
    expect(B.oxNeed(D2, '2026-12-04', 'morning').need).toBe(0);
    expect(B.oxNeed(D, '2026-12-04', 'evening')).toEqual({ base: 1, min: null, hol: false, need: null });
    expect(B.oxNeed(D, '2026-12-10', 'morning')).toMatchObject({ hol: true, need: null });
    expect(B.oxNeed(D, '2026-11-01', 'morning')).toBe(null);
  });
});

describe('ช่วงนี้มีอะไร (periodNotes) — วันหยุด · วันโปรฯ · โปรบริษัท · กิจกรรม · วันสุดท้ายคาบ · คาบใหม่', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [], outsource: [], shiftDefs: [],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }, { id: 'p2', start: '2026-12-13', groupA: 'evening' }],
    holidays: [{ date: '2026-12-10', name: 'วันรัฐธรรมนูญ' }],
    extraPro: [{ date: '2026-12-11', name: 'โปรพิเศษ' }],
    events: [
      { id: 'e1', from: '2026-12-09', to: '2026-12-12', name: 'ลดทั้งร้าน 12.12', kind: 'promo' },
      { id: 'e2', from: '2026-12-14', name: 'ตรวจนับสต๊อก', kind: 'event' },
      { id: 'e3', from: '2026-12-01', to: '2026-12-02', name: 'นอกช่วง', kind: 'promo' },
      { id: 'e4', from: '2026-12-10', name: '   ', kind: 'event' },
    ],
  };
  it('10–14 ธ.ค.: เรียงตามวัน · โปรบริษัทที่เริ่มก่อนช่วงก็ขึ้น · ชื่อว่าง / นอกช่วงไม่ขึ้น', () => {
    const n = B.periodNotes(D, '2026-12-10', '2026-12-14');
    expect(n.map((x) => [x.from, x.to, x.kind, x.name])).toEqual([
      ['2026-12-09', '2026-12-12', 'promo', 'ลดทั้งร้าน 12.12'],
      ['2026-12-10', '2026-12-10', 'hol', 'วันรัฐธรรมนูญ'],
      ['2026-12-11', '2026-12-11', 'pro', 'โปรพิเศษ'],
      ['2026-12-12', '2026-12-12', 'pro', 'วันเลขเบิ้ล 12.12'],
      ['2026-12-12', '2026-12-12', 'last', 'วันสุดท้ายคาบ · เวลาพิเศษ 10-19'],
      ['2026-12-13', '2026-12-13', 'per', 'เริ่มคาบใหม่ · กลุ่ม A กะบ่าย · กลุ่ม B กะเช้า'],
      ['2026-12-14', '2026-12-14', 'event', 'ตรวจนับสต๊อก'],
    ]);
    expect(n[0].id).toBe('e1');
  });
  it('วันโปรฯ ตามกติกา 15 / 25 / 28 · คาบแรกไม่ขึ้น "เริ่มคาบใหม่" · ช่วงกลับหัว = ว่าง', () => {
    const n = B.periodNotes(D, '2026-11-15', '2026-11-28');
    expect(n.map((x) => x.name)).toEqual(['วันโปรฯ วันที่ 15', 'วันโปรฯ วันที่ 25', 'วันโปรฯ วันที่ 28']);
    expect(B.periodNotes({ ...D, events: undefined, holidays: undefined }, '2026-12-14', '2026-12-14')).toEqual([]);
    expect(B.periodNotes(D, '2026-12-14', '2026-12-10')).toEqual([]);
  });
  it('วันสำคัญ: วันพ่อขึ้นเมื่อไม่ได้ตั้งเป็นวันหยุด · สงกรานต์เป็นช่วงเดียว · ช่วงนั้นมีวันหยุดแล้ว = ไม่ซ้ำ · ข้ามปี', () => {
    const E = { ...D, events: [], extraPro: [], periods: [{ id: 'p', start: '2026-01-01', groupA: 'morning' }] };
    expect(B.periodNotes(E, '2026-12-05', '2026-12-05').map((x) => [x.kind, x.name])).toEqual([['day', 'วันพ่อ']]);
    expect(B.periodNotes(E, '2027-04-14', '2027-04-20').filter((x) => x.kind === 'day')).toEqual([{ from: '2027-04-13', to: '2027-04-15', kind: 'day', name: 'วันสงกรานต์' }]);
    const H = { ...E, holidays: [{ date: '2027-04-14', name: 'หยุดสงกรานต์' }] };
    expect(B.periodNotes(H, '2027-04-13', '2027-04-15').map((x) => x.kind)).toEqual(['hol', 'pro']);   // 15 = วันโปรฯ
    expect(B.periodNotes(E, '2026-12-31', '2027-01-01').filter((x) => x.kind === 'day').map((x) => x.name)).toEqual(['วันสิ้นปี', 'วันขึ้นปีใหม่']);
  });
});

describe('วางแผน OS เสริมรู้จักโปรบริษัท', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const data = { extraPro: [{ date: '2026-12-17' }],
    events: [{ id: 'e1', from: '2026-12-21', to: '2026-12-23', name: 'โปรสมมติ', kind: 'promo' }, { id: 'e2', from: '2026-12-09', name: 'นับสต๊อก', kind: 'event' }] };
  it('วันโปร = วันโปรฯ ตามกติกา / ที่เพิ่มเอง / ช่วงโปรบริษัท · กิจกรรมไม่นับ', () => {
    expect(['2026-12-08', '2026-12-09', '2026-12-12', '2026-12-17', '2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24']
      .filter((d) => B.proDay(data, d))).toEqual(['2026-12-12', '2026-12-17', '2026-12-21', '2026-12-23']);
  });
  it('หน้าตารางกะ: ปุ่ม +1 วันโปร ใช้ proDay ตัวเดียวกับช่อง G · หัววันที่โปรบริษัทขีดชมพู · แถบสัปดาห์นี้มีอะไร', () => {
    const html = read('team/roster/index.html');
    expect(html).toContain("if(!RC.proDay(data,d)||isHol(d))return;");
    expect(html).toContain('>+1 วันโปร</button>');
    expect(html).toContain('.ox-tbl thead th.ox-promo{box-shadow:inset 0 -3px 0 #ec4899}');
    expect(html).toContain('<div class="ox-nt" id="ox-nt"></div>');
  });
});

describe('⚠ ตรวจตารางล่วงหน้า (checkAhead) — คนขาด · ทำติดกันเกิน 6 วัน · ยังไม่มีคาบ · ยังไม่ตั้งขั้นต่ำ', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  // คาบ 13 ธ.ค. – 9 ม.ค. กลุ่ม A กะเช้า · กะเช้าปกติมา 5 หยุดวันละ 1 คน = 4 พอดีขั้นต่ำ
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 1 }, { name: 'ข', group: 'A', dayOff: 2 },
      { name: 'ค', group: 'B', dayOff: 0 }, { name: 'ง', nick: 'งู', group: 'A', dayOff: 3 }],
    outsource: [{ name: 'โอ', group: 'A', dayOff: -1 }, { name: 'โบ', group: 'A', dayOff: 6 }],
    periods: [{ id: 'p1', start: '2026-12-13', groupA: 'morning' }],
    holidays: [{ date: '2026-12-31', name: 'วันสิ้นปี' }],
    // ก ลาป่วยวันอังคาร (ข หยุดวันนั้น) → เหลือ 3 · ง มาทำวันหยุด 23 ธ.ค. → ทำติดกัน 17–29 ธ.ค.
    // 29 ธ.ค. ก ลากิจ แต่ขอ OS เสริม 1 → ครบ
    overrides: { '2026-12-22|ก': 'SL', '2026-12-23|ง': 'W', '2026-12-29|ก': 'PL' },
    minStaff: { morning: 4 }, osExtra: { '2026-12-29|morning': { req: 1 } }, shiftDefs: [],
  };
  it('14 วันจาก 21 ธ.ค.: กะเช้าขาด 1 คนวันที่ 22 · ง ทำติดกัน 13 วัน · กะบ่ายยังไม่ตั้งขั้นต่ำ', () => {
    expect(B.checkAhead(D, '2026-12-21', 14)).toEqual([
      { k: 'short', d: '2026-12-22', sh: 'morning', n: 3, min: 4, miss: 1 },
      { k: 'run', d: '2026-12-23', from: '2026-12-17', to: '2026-12-29', n: 13, name: 'ง', nick: 'งู', os: false },
      { k: 'nomin', sh: 'evening' },
    ]);
  });
  it('ทำติดกันจบก่อนช่วง / วันที่ 7 เลยช่วงไป = ไม่เตือน · OS ไม่มีวันหยุดประจำไม่ตรวจ', () => {
    expect(B.checkAhead(D, '2027-01-01', 7).filter((x) => x.k === 'run')).toEqual([]);
    expect(B.checkAhead(D, '2026-12-13', 7).filter((x) => x.k === 'run')).toEqual([]);
    expect(B.checkAhead(D, '2026-12-13', 28).some((x) => x.name === 'โอ')).toBe(false);
  });
  it('ช่วงเลยคาบสุดท้าย = ยังไม่มีคาบตั้งแต่วันถัดไป · ไม่มีคาบเลย = ไม่มีรายการ', () => {
    expect(B.checkAhead(D, '2026-12-28', 14).filter((x) => x.k === 'noper')).toEqual([{ k: 'noper', d: '2027-01-10' }]);
    expect(B.checkAhead(D, '2027-02-01', 14).filter((x) => x.k === 'noper')).toEqual([{ k: 'noper', d: '2027-02-01' }]);
    expect(B.checkAhead({ ...D, periods: [] }, '2026-12-21', 14)).toEqual([]);
  });
  it('ตั้งขั้นต่ำครบ + ไม่มีลา = ไม่มีอะไรต้องดู', () => {
    const ok = { ...D, overrides: {}, osExtra: {}, minStaff: { morning: 4, evening: 0 } };
    expect(B.checkAhead(ok, '2026-12-21', 14)).toEqual([]);
  });
  it('หน้าตารางกะ: ปุ่ม ⚠ ท้ายแถบมุมมอง นับใหม่ทุกครั้งที่วาด · แตะแถวไปช่องคนมา / ช่องของคน / การ์ดรายวัน', () => {
    const html = read('team/roster/index.html');
    expect(html).toContain('id="ck-btn" onclick="openCk()"');
    expect(html).toContain('<div class="overlay" id="ck-modal">');
    expect(html).toMatch(/aria-pressed',String\(day\)\);\s*ckBadge\(\);/);
    expect(html).toContain('data-cd="\'+shift+\'|\'+d+\'"');
    expect(html).toContain('data-cl="\'+shift+\'"');
    expect(html).toContain('class="\'+cls+\'" data-n="\'+esc(x.name)+\'"');
    expect(html).toContain("closeModal('ck-modal');closeModal('mv-modal');gReturn();");
  });
});

describe('👤 OS ประจำย้ายเป็นพนักงาน — OS จบวันก่อน (end) พนักงานเริ่มวันนั้น (start) · เดือนก่อนไม่เปลี่ยน', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  // คาบ 20 ธ.ค. – 16 ม.ค. กลุ่ม A กะเช้า · โอ๊ต OS ประจำถึง 1 ม.ค. แล้วเป็นพนักงาน "นายโอ๊ต ทดสอบ" ตั้งแต่ 2 ม.ค.
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 6 }, { name: 'นายโอ๊ต ทดสอบ', nick: 'โอ๊ต', group: 'A', dayOff: 0, start: '2027-01-02' }],
    outsource: [{ name: 'โอ๊ต (OS)', nick: 'โอ๊ต', group: 'A', dayOff: 0, end: '2027-01-01' }],
    periods: [{ id: 'p', start: '2026-12-20', groupA: 'morning' }], holidays: [], shiftDefs: [],
    ot: { '2026-12-30|โอ๊ต (OS)': 2, '2027-01-04|นายโอ๊ต ทดสอบ': 3 }, minStaff: { morning: 1 },
  };
  it('ก่อน 2 ม.ค. นับเป็น OS ประจำ · ตั้งแต่ 2 ม.ค. นับเป็นพนักงาน · ไม่นับซ้ำ', () => {
    expect(B.headcount(D, '2026-12-30', 'morning')).toMatchObject({ staff: 1, os: 1, total: 2 });
    expect(B.headcount(D, '2027-01-04', 'morning')).toMatchObject({ staff: 2, os: 0, total: 2 });
    expect(B.cell(D, D.employees[1], '2027-01-01', 'morning', '2027-01-16', w.WmsShifts.at([], '2026-12-20'), 'A', false)).toMatchObject({ out: true, gone: true });
  });
  it('ชีต HR: ธ.ค. OT อยู่ช่อง OS (K/L) · ม.ค. อยู่ช่องพนักงาน (I/J)', () => {
    const dec = B.hrDay(D, '2026-12-30')[0], jan = B.hrDay(D, '2027-01-04')[0];
    expect([dec.staff, dec.osr, dec.otStaffH, dec.otOsH]).toEqual([1, 1, 0, 2]);
    expect([jan.staff, jan.osr, jan.otStaffH, jan.otOsH]).toEqual([2, 0, 3, 0]);
  });
  it('บอร์ดรายวัน / ตรวจตาราง ไม่เห็นคนนอกช่วง', () => {
    expect(B.dayBoard(D, '2027-01-04').shifts[0].come.map((x) => x.name)).toEqual(['ก', 'นายโอ๊ต ทดสอบ']);
    expect(B.dayBoard(D, '2026-12-30').shifts[0].come.map((x) => x.name)).toEqual(['ก', 'โอ๊ต (OS)']);
    expect(B.checkAhead(D, '2026-12-28', 14).filter((x) => x.k === 'short')).toEqual([]);
  });
  it('หน้าตารางกะ: ปุ่มย้ายเป็นพนักงาน · ช่องวันเริ่ม / วันสุดท้าย · ตารางไม่แสดงคนนอกช่วง · การลา / KPI เฉพาะคนของเดือน', () => {
    const html = read('team/roster/index.html');
    expect(html).toContain('onclick="openMove()"');
    expect(html).toContain('<div class="overlay" id="mv-modal">');
    expect(html).toContain("if(same){rename(o.name,osNm);o.name=osNm;}");
    expect(html).toContain("var last=addD(from,-1);if(!o.end||o.end>last)o.end=last;");
    expect(html).toContain('<input id="em-start" type="date">');
    expect(html).toContain('<input id="osm-end" type="date">');
    expect(html).toContain('return RP.on(x,d)&&RP.at(x,d).group===g;');
    expect(html).toContain("if(!RP.on(p,c))continue;");
    expect(html).toContain('return RP.during(p,from,to);');
    expect(read('team/roster/hr.html')).toContain('RP.on(x,d)&&RP.at(x,d).group===g');
    expect(read('team/roster/roster-week.js')).toContain('RP.on(x, d) && RP.at(x, d).group === g');
  });
});

describe('⏰ เวลาพิเศษเฉพาะวัน — ตารางทั้งคาบใช้เวลาของคาบ · วันนั้นใช้เวลาพิเศษ', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 6 }, { name: 'ข', group: 'B', dayOff: 6 }], outsource: [],
    periods: [{ id: 'p', start: '2026-12-19', groupA: 'morning' }], holidays: [],
    shiftDefs: [{ from: '2026-12-19', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะบ่าย', start: '14:00', end: '23:00' } } },
      { day: '2026-12-19', to: '2027-01-04', shifts: { evening: { start: '16:00', end: '23:00' } }, why: 'ของเข้าช้า' }],
  };
  it('perAt ได้เวลาของคาบ แม้เวลาพิเศษคลุมวันเริ่มคาบ', () => {
    expect(w.WmsShifts.timeText(B.perAt(D, '2027-01-02').def.shifts.evening)).toBe('14:00-23:00');
  });
  it('บอร์ดรายวันใช้เวลาของวันนั้น + บอกว่าพิเศษ', () => {
    const s = B.dayBoard(D, '2027-01-02').shifts[1];
    expect([w.WmsShifts.timeText(s.def), s.def.special]).toEqual(['16:00-23:00', true]);
    expect(B.dayBoard(D, '2027-01-05').shifts[1].def.special).toBeUndefined();
  });
  it('กล่อง 📌 มีป้าย ⏰ เวลากะ ตามช่วงที่ตั้ง (ชื่อกะ + เวลา + หมายเหตุ)', () => {
    expect(B.periodNotes(D, '2027-01-01', '2027-01-07').filter((n) => n.kind === 'time'))
      .toEqual([{ from: '2026-12-19', to: '2027-01-04', kind: 'time', name: 'กะบ่าย 16:00-23:00 · ของเข้าช้า' }]);
    expect(B.periodNotes(D, '2027-01-05', '2027-01-07').some((n) => n.kind === 'time')).toBe(false);
  });
  it('หน้าตารางกะ: กล่องเวลาพิเศษในแท็บกะ · มุมม่วงบนช่องจำนวนคน · ป้าย ⏰ ในบอร์ดรายวัน · หัวตารางใช้เวลาคาบ', () => {
    const html = read('team/roster/index.html');
    expect(html).toContain('<div id="spt-list"></div>');
    expect(html).toContain('onclick="stAdd()"');
    expect(html).toContain("(tm.special?' cnt-tm':'')");
    expect(html).toContain('⏰ เวลาพิเศษ</span>');
    expect(html).toContain('function defOf(p){return SH.base(shiftDefs,p?p.start:today());}');
    expect(html).toContain("var EV_K={time:'⏰ เวลากะ',");
    // เปิดหน้าใหม่ต้องไม่ทิ้งรายการ day (ไม่มี from) — ไม่งั้นบันทึกครั้งถัดไปลบหายจากทุกเครื่อง
    expect(html).toContain('x.from===undefined&&SH.days([x]).length>0');
    expect(read('team/roster/roster-week.js')).toContain("time: ['#F5F3FF', '#6D28D9', '#C4B5FD', 'เวลากะ']");
    expect(read('team/roster/hr.html')).toContain('def=SH.base(D.shiftDefs,p.start)');
  });
});
