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

describe('แถวชีต HR รายวัน (hrDay / hrTsv) — คัดลอกไปวางในชีตที่ HR ให้กรอก', () => {
  const w = {};
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js']) new Function('window', read(f))(w);
  const B = w.RosterCalc;
  const D = {
    employees: [{ name: 'ก', group: 'A', dayOff: 1 }, { name: 'ข', group: 'A', dayOff: 2 },
      { name: 'ค', group: 'A', dayOff: 3 }, { name: 'ง', group: 'B', dayOff: 0 }],
    outsource: [{ name: 'โอ', group: 'A', dayOff: -1 }, { name: 'บี', group: 'B', dayOff: -1 }],
    periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
    holidays: [], overrides: { '2026-12-04|ข': 'SL' },
    ot: { '2026-12-04|ก': 2, '2026-12-04|ง': 1.5, '2026-12-04|โอ': 3, '2026-12-05|ก': 0 },
    osExtra: {
      '2026-12-04|morning': { req: 3, got: 2, ot: [{ name: 'สมชาย', h: 2 }, { n: 2, h: 1.5 }] },
      '2026-12-04|evening': { got: 1 },
      '2026-12-05|morning': { req: 2 },
    },
    shiftDefs: [],
  };
  it('ศ. 4 ธ.ค. — สองกะรวมกัน: คนมา · OS เสริมขอ / มาจริง · OT แยกพนักงานกับ Outsource (OS ประจำ + OS เสริม)', () => {
    const r = B.hrDay(D, '2026-12-04');
    // กะเช้า: ก ค มา (ข ลาป่วย) + โอ · กะบ่าย: ง + บี
    expect([r.staff, r.osr, r.req, r.got, r.miss]).toEqual([3, 2, 3, 3, []]);
    expect([r.otStaffH, r.otStaffN, r.otOsH, r.otOsN]).toEqual([3.5, 2, 8, 4]);
    expect(B.hrCells(r)).toEqual(['2026-12-04', 'Outbound', 3, 2, 3, 3, '', '', 3.5, 2, 8, 4]);
  });
  it('ขอ OS เสริมแต่ยังไม่ใส่มาจริง — ช่อง F ว่าง + บอกกะที่ขาด · OT 0 ไม่นับคน · นอกคาบ = null', () => {
    const r = B.hrDay(D, '2026-12-05');
    expect([r.req, r.got, r.miss, r.otStaffN, r.otOsN]).toEqual([2, null, ['morning'], 0, 0]);
    expect(B.hrCells(r)[5]).toBe('');
    expect(B.hrDay(D, '2026-11-01')).toBe(null);
  });
  it('หลายวันเป็นข้อความคั่นแท็บ แถวละวัน 12 ช่อง (A–L) · แผนกเปลี่ยนได้ · ไม่มีแท็บ / ขึ้นบรรทัดหลุดในช่อง', () => {
    const t = B.hrTsv([B.hrDay(D, '2026-12-04', 'Out\tbound'), B.hrDay(D, '2026-12-05')]);
    const lines = t.split('\n');
    expect(lines.length).toBe(2);
    expect(lines.map((l) => l.split('\t').length)).toEqual([12, 12]);
    expect(lines[0]).toBe('2026-12-04\tOut bound\t3\t2\t3\t3\t\t\t3.5\t2\t8\t4');
    expect(lines[1].split('\t').slice(0, 6)).toEqual(['2026-12-05', 'Outbound', '4', '2', '2', '']);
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
