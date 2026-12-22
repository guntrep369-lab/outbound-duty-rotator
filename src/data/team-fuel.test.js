/**
 * public/team/fuel/fuel.js — ตัวคิดหน้าเติมน้ำมัน: รอบเบิก 21–20 · วันส่ง HR · ใครต้องไปวันนี้ (อ่านตารางกะ) · สุ่มเทียบสลิป
 * ข้อมูลสมมติทั้งหมด — ชุดเดียวกับแบบหน้าจอ (design/team-fuel.html): ต้น / นัท กลุ่ม B · บอล / เอก กลุ่ม A
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/roster/roster-people.js'))(win);
new Function('window', read('team/roster/roster-calc.js'))(win);
new Function('window', read('team/fuel/fuel.js'))(win);
const F = win.TeamFuel;

const TON = 'นายต้น ตัวอย่าง', NAT = 'นายนัท ตัวอย่าง', BALL = 'นายบอล ตัวอย่าง', EK = 'นายเอก ตัวอย่าง', KENG = 'นายเก่ง ตัวอย่าง';
// คาบ 7 ธ.ค. – 3 ม.ค. กลุ่ม A กะเช้า · คาบ 4 ม.ค. – กลุ่ม B กะเช้า · ประจำหยุดอาทิตย์ สำรองหยุดพุธ
const ROSTER = {
  periods: [{ id: 'p1', start: '2026-12-07', groupA: 'morning' }, { id: 'p2', start: '2027-01-04', groupA: 'evening' }],
  holidays: [{ date: '2026-12-31', name: 'วันสิ้นปี' }, { date: '2027-01-01', name: 'วันขึ้นปีใหม่' }],
  employees: [
    { name: TON, nick: 'ต้น', group: 'B', dayOff: 0 },
    { name: NAT, nick: 'นัท', group: 'B', dayOff: 3 },
    { name: BALL, nick: 'บอล', group: 'A', dayOff: 0 },
    { name: EK, group: 'A', dayOff: 3 },
    { name: KENG, nick: 'เก่ง', group: 'B', dayOff: 1 },
  ],
  overrides: { [`2027-01-09|${TON}`]: 'SL', [`2027-01-17|${NAT}`]: 'VL' },
};
const PEOPLE = [
  { emp: TON, kind: 'main', active: true }, { emp: BALL, kind: 'main', active: true },
  { emp: NAT, kind: 'spare', active: true }, { emp: EK, kind: 'spare', active: true },
];
const CFG = { end_day: 20, due_day: 22, due_at: '12:00', due_shift: 'next', late_at: '08:00', back_at: '10:00', rate: null };
const rec = (day, emp, o) => ({ day, emp, sub: null, arr_at: '06:45', ret_at: '09:40', flags: [], review: 'none', counted: true, spot: null, src: 'app', ...o });
const bkk = (day, hm) => new Date(`${day}T${hm}:00+07:00`);

describe('fuel.js — วัน เวลาไทย รอบเบิก', () => {
  it('วัน / เวลาไทยไม่ขึ้นกับเขตเวลาเครื่อง · ข้อความวันที่แบบไทย', () => {
    const t = new Date('2027-01-14T23:30:00Z');
    expect(F.today(t)).toBe('2027-01-15');
    expect(F.hmNow(t)).toBe('06:30');
    expect(F.at('2027-01-15', '06:30')).toBe(+t);
    expect(F.dayText('2027-01-15')).toBe('ศ. 15 ม.ค.');
    expect(F.dayText('2027-01-15', true)).toBe('ศ. 15 ม.ค. 2570');
    expect(F.dmy('2027-01-05')).toBe('05/01/70');
    expect(F.addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(F.hmShort('06:05')).toBe('6:05');
    expect(F.okDay('2027-02-30')).toBe(false);
  });

  it('รอบ 21–20: รหัส = เดือนที่ปิดรอบ · ข้ามปี · ย้อนหลัง · วันปิดรอบอื่น', () => {
    const c = F.cycleOf('2027-01-15', CFG);
    expect(c).toEqual({ id: '2027-01', start: '2026-12-21', end: '2027-01-20', label: '21 ธ.ค. 69 – 20 ม.ค. 70' });
    expect(F.cycleOf('2027-01-20', CFG).id).toBe('2027-01');
    expect(F.cycleOf('2027-01-21', CFG).id).toBe('2027-02');
    expect(F.cycleOf('2026-12-21', CFG).id).toBe('2027-01');
    expect(F.cycleOf('2026-11-05', CFG).label).toBe('21 ต.ค. – 20 พ.ย. 69');
    expect(F.cycleById('2027-01', CFG)).toEqual(c);
    expect(F.cycleById('2027-13', CFG)).toBe(null);
    expect(F.cycleList('2027-01-15', 3, CFG).map((x) => x.id)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(F.cycleStep(c, 1, CFG).id).toBe('2027-02');
    expect(F.cycleDays(c)).toHaveLength(31);
    expect(F.cycleOf('2027-01-26', { end_day: 25 })).toMatchObject({ id: '2027-02', start: '2027-01-26', end: '2027-02-25' });
  });

  it('วันส่ง HR: วันที่ 22 ของเดือนปิดรอบ · ตรงเสาร์-อาทิตย์ / วันหยุดตารางกะ เลื่อนไปวันทำการถัดไป (หรือก่อนหน้า)', () => {
    const jan = F.dueOf(F.cycleById('2027-01', CFG), CFG, ROSTER.holidays);
    expect(jan).toEqual({ nominal: '2027-01-22', day: '2027-01-22', shifted: false, time: '12:00', ms: F.at('2027-01-22', '12:00') });
    const nov = F.cycleById('2026-11', CFG);                          // 22 พ.ย. 69 = อาทิตย์
    expect(F.dueOf(nov, CFG, []).day).toBe('2026-11-23');
    expect(F.dueOf(nov, { ...CFG, due_shift: 'prev' }, []).day).toBe('2026-11-20');
    const dec = F.dueOf(F.cycleById('2026-12', CFG), CFG, [{ date: '2026-12-22', name: 'หยุดชดเชย' }]);
    expect(dec).toMatchObject({ nominal: '2026-12-22', day: '2026-12-23', shifted: true });
    expect(F.dueOf(F.cycleById('2027-02', { end_day: 25 }), { end_day: 25, due_day: 5 }, []).nominal).toBe('2027-03-05');   // วันส่ง ≤ วันปิดรอบ = เดือนถัดไป
  });

  it('นับถอยหลัง: วัน + ชม. · ใกล้แล้วเป็น ชม. + นาที · เลยกำหนด', () => {
    const due = F.at('2027-01-22', '12:00');
    expect(F.left(due, bkk('2027-01-15', '09:02'))).toMatchObject({ late: false, d: 7, h: 2, text: '7 วัน 2 ชม.' });
    expect(F.left(due, bkk('2027-01-22', '06:40')).text).toBe('5 ชม. 20 นาที');
    expect(F.left(due, bkk('2027-01-22', '11:55')).text).toBe('5 นาที');
    expect(F.left(due, bkk('2027-01-22', '14:00'))).toMatchObject({ late: true, text: 'เลยกำหนด 2 ชม.' });
  });
});

describe('fuel.js — รายการ ยอด เอกสาร สุ่มสลิป', () => {
  const C = F.cycleById('2027-01', CFG);
  const RECS = [
    rec('2027-01-15', TON),
    rec('2027-01-13', TON, { flags: ['out_st'], review: 'wait' }),
    rec('2027-01-09', NAT, { sub: TON, flags: ['nogps_wh'], review: 'wait' }),
    rec('2027-01-08', TON, { arr_at: '08:12', ret_at: '10:05', flags: ['late_arr'], arr_why: 'รถติด', review: 'done' }),
    rec('2027-01-02', BALL, { counted: false, nc_why: 'ไม่ได้ไปจริง' }),
    rec('2026-12-31', BALL, { flags: ['holiday'], review: 'done' }),
    rec('2026-12-26', BALL, { spot: 'ok' }),
    rec('2026-12-23', BALL, { flags: ['boss'], review: 'done', src: 'boss' }),
    rec('2026-12-20', BALL),                                       // รอบก่อน
  ];

  it('สีช่อง: ไม่นับ > รอตรวจ > หัวหน้าแก้ > เกินเวลา > ปกติ · ป้ายเรียงตามลำดับ', () => {
    expect(RECS.map(F.tone)).toEqual(['go', 'wait', 'wait', 'late', 'nc', 'go', 'go', 'boss', 'go']);
    expect(F.toneText(RECS[3])).toBe('เกินเวลา');
    expect(F.flagList(rec('x', TON, { flags: ['edited', 'late_arr', 'out_st'] })).map((f) => f.code)).toEqual(['late_arr', 'out_st', 'edited']);
    expect(Object.keys(F.FLAG).filter((k) => F.FLAG[k].need)).toEqual(['late_arr', 'late_ret', 'out_st', 'out_wh', 'nogps_st', 'nogps_wh', 'holiday']);
  });

  it('ยอดของรอบ: นับเฉพาะในรอบและนับวัน · คนที่ไปแทนได้วันนั้น · คนที่ออกจากรายชื่อแล้วยังขึ้นท้าย', () => {
    const t = F.tally(RECS, PEOPLE.filter((p) => p.emp !== EK), C);
    expect(t).toMatchObject({ total: 7, nc: 1, wait: 2, by: { [TON]: 3, [NAT]: 1, [BALL]: 3 } });
    expect(t.list.map((x) => [x.emp, x.n])).toEqual([[TON, 3], [BALL, 3], [NAT, 1]]);
    const t2 = F.tally(RECS, [{ emp: TON, kind: 'main' }], C);
    expect(t2.list.map((x) => [x.emp, x.n, x.active])).toEqual([[TON, 3, true], [NAT, 1, false], [BALL, 3, false]]);
    expect(F.countedIn(RECS, C).map((r) => r.day)).toEqual(['2026-12-23', '2026-12-26', '2026-12-31', '2027-01-08', '2027-01-09', '2027-01-13', '2027-01-15']);
    expect(F.money(14, 60)).toBe(840);
    expect(F.money(14, null)).toBe(null);
    expect(F.money(3, '45.5')).toBe(136.5);
    expect(F.baht(1860)).toBe('1,860');
  });

  it('หมายเหตุในเอกสาร: เกินเวลา + เหตุผล · ไปแทน · หัวหน้าแก้จากค่าเดิม (มีประวัติ) / ไม่มีประวัติ · บันทึกแทน', () => {
    const nk = (e) => F.nick(ROSTER, e);
    expect(F.docNote(RECS[3], CFG, [], nk)).toMatchObject({ arr: '08:12', ret: '10:05', note: 'ถึงปั๊มหลัง 08:00: รถติด', star: { arr: false, ret: false } });
    expect(F.docNote(RECS[2], CFG, [], nk).note).toBe('ไปแทนต้น');
    const ed = rec('2027-01-13', TON, { arr_at: '06:40', flags: ['out_st', 'edited'], review: 'done' });
    const log = [
      { act: 'edit', day: '2027-01-13', emp: TON, field: 'arr', old: '06:55', new: '06:40', why: 'เทียบสลิปแล้ว' },
      { act: 'review', day: '2027-01-13', emp: TON, field: 'review', old: '', new: '', why: '' },
      { act: 'edit', day: '2027-01-14', emp: TON, field: 'arr', old: '06:00', new: '06:50', why: 'อื่น' },
    ];
    expect(F.docNote(ed, CFG, log, nk)).toMatchObject({ note: '* หัวหน้าแก้เวลาถึงปั๊มจาก 06:55: เทียบสลิปแล้ว', star: { arr: true, ret: false } });
    expect(F.docNote(ed, CFG, null, nk)).toMatchObject({ note: '* หัวหน้าแก้', star: { arr: true, ret: false } });
    expect(F.docNote(RECS[7], CFG, [], nk)).toMatchObject({ note: '* หัวหน้าบันทึกแทน', star: { arr: true, ret: true } });
    const two = rec('2027-01-08', TON, { flags: ['late_arr', 'late_ret'], arr_why: 'รถติด', ret_why: 'รอคิว' });
    expect(F.docNote(two, CFG, [], nk).note).toBe('ถึงปั๊มหลัง 08:00: รถติด · กลับคลังหลัง 10:00: รอคิว');
    // หัวหน้าแก้เวลาตามสลิปจนไม่เกินแล้ว → ไม่ขึ้น "ถึงหลัง 08:00" ค้าง · ถึงปั๊มก่อนกลับคลัง · ช่องว่างเดิม = "ใส่" · แก้ซ้ำ = เวลาเดิมแรกสุด
    const fix = rec('2027-01-09', TON, { arr_at: '07:52', ret_at: '09:45', flags: ['late_arr', 'nogps_st', 'edited'], arr_why: 'รถเสีย', review: 'done' });
    const flog = [   // มาจาก logList — ใหม่สุดก่อน
      { id: 9, act: 'edit', day: '2027-01-09', emp: TON, field: 'arr', old: '07:55', new: '07:52', why: '' },
      { id: 8, act: 'edit', day: '2027-01-09', emp: TON, field: 'ret', old: '', new: '09:45', why: 'เทียบสลิปแล้ว' },
      { id: 7, act: 'edit', day: '2027-01-09', emp: TON, field: 'arr', old: '14:34', new: '07:55', why: 'เทียบสลิปแล้ว' },
    ];
    expect(F.docNote(fix, CFG, flog, nk)).toMatchObject({ star: { arr: true, ret: true },
      note: '* หัวหน้าแก้เวลาถึงปั๊มจาก 14:34: เทียบสลิปแล้ว · * หัวหน้าใส่เวลากลับคลัง: เทียบสลิปแล้ว' });
    // หัวหน้าแก้ให้เกินเวลา → ขึ้นเกินเวลา (ไม่มีเหตุผลของน้อง)
    const late = rec('2027-01-10', TON, { arr_at: '08:30', flags: ['edited'] });
    expect(F.docNote(late, CFG, null, nk).note).toBe('ถึงปั๊มหลัง 08:00 · * หัวหน้าแก้');
  });

  it('สุ่มเทียบสลิป: 3 วันจากที่นับวันในรอบ · ที่เทียบแล้วอยู่เสมอ · สุ่มซ้ำได้ผลเดิม · รอบอื่นสุ่มคนละชุด', () => {
    const P = F.spotPick(RECS, C);
    expect(P).toHaveLength(3);
    expect(P.some((r) => r.day === '2026-12-26')).toBe(true);           // spot ok อยู่ในรายการ
    expect(P.every((r) => r.counted !== false && F.inCycle(r.day, C))).toBe(true);
    expect(P.map((r) => r.day)).toEqual([...P.map((r) => r.day)].sort());
    expect(F.spotPick(RECS.slice().reverse(), C)).toEqual(P);
    const many = [];
    for (let i = 21; i <= 31; i++) many.push(rec(`2026-12-${i}`, BALL));
    const a = F.spotPick(many, F.cycleById('2027-01', CFG)).map((r) => r.day);
    const shifted = many.map((r) => ({ ...r, day: F.addDays(r.day, -31) }));
    const b = F.spotPick(shifted, F.cycleById('2026-12', CFG)).map((r) => F.addDays(r.day, 31));
    expect(a).not.toEqual(b);
    expect(F.spotPick([], C)).toEqual([]);
    expect(F.spotPick(RECS.map((r) => ({ ...r, spot: 'ok' })), C)).toHaveLength(7);   // เทียบเกิน 3 ก็โชว์ครบ
  });
});

describe('fuel.js — ใครต้องไปวันนี้ (อ่านตารางกะ)', () => {
  const card = (day, emp) => F.cardFor(F.duty(ROSTER, PEOPLE, day), emp);

  it('ศ. 15 ม.ค. (คาบกลุ่ม B กะเช้า): ต้นการ์ดใหญ่ · นัทไม่มีการ์ด (ประจำมา) · บอลอยู่กะบ่าย · เก่งไม่อยู่ในรายชื่อ', () => {
    const D = F.duty(ROSTER, PEOPLE, '2027-01-15');
    expect(D.shift).toMatchObject({ id: 'morning', name: 'กะเช้า', start: '07:00' });
    expect(D.list.map((x) => [x.nick, x.state, x.label, x.group])).toEqual([
      ['ต้น', 'work', 'กะเช้า', 'B'], ['บอล', 'other', 'คาบนี้อยู่กะบ่าย', 'A'], ['นัท', 'work', 'กะเช้า', 'B'], ['เอก', 'other', 'คาบนี้อยู่กะบ่าย', 'A'],
    ]);
    expect(D.goes.map((x) => x.nick)).toEqual(['ต้น']);
    expect(D.nobody).toBe(false);
    expect(card('2027-01-15', TON).card).toBe('big');
    expect(card('2027-01-15', NAT).card).toBe('none');
    expect(card('2027-01-15', BALL)).toMatchObject({ card: 'none', why: 'คาบนี้อยู่กะบ่าย' });
    expect(card('2027-01-15', KENG).card).toBe('out');
  });

  it('ส. 9 ม.ค. ต้นลาป่วย / อา. 10 ม.ค. ต้นหยุด → นัทการ์ดเล็ก "ไปแทนต้น" พร้อมเหตุผล', () => {
    expect(card('2027-01-09', NAT)).toMatchObject({ card: 'small', sub: { emp: TON, nick: 'ต้น' }, why: 'ลาป่วย' });
    expect(card('2027-01-09', TON)).toMatchObject({ card: 'none', why: 'ลาป่วย' });
    expect(card('2027-01-10', NAT)).toMatchObject({ card: 'small', why: 'วันหยุด' });
    const D = F.duty(ROSTER, PEOPLE, '2027-01-09');
    expect(D.goes.map((x) => x.nick)).toEqual(['นัท']);
    expect(F.subChoices(D, PEOPLE).map((x) => [x.nick, x.label])).toEqual([['ต้น', 'ลาป่วย'], ['บอล', 'คาบนี้อยู่กะบ่าย']]);
  });

  it('พ. 13 ม.ค. นัทหยุดประจำ ต้นมา → ต้นการ์ดใหญ่ · อา. 17 ม.ค. ต้นหยุด นัทลาพักร้อน → ไม่มีใครไป', () => {
    expect(card('2027-01-13', TON).card).toBe('big');
    expect(card('2027-01-13', NAT)).toMatchObject({ card: 'none', why: 'วันหยุด' });
    const D = F.duty(ROSTER, PEOPLE, '2027-01-17');
    expect(D).toMatchObject({ nobody: true, goes: [] });
    expect(card('2027-01-17', NAT)).toMatchObject({ card: 'none', why: 'พักร้อน' });
  });

  it('คาบก่อน (กลุ่ม A กะเช้า): บอลการ์ดใหญ่ · วันหยุดในตารางกะไม่มีใครเข้ากะ บอกชื่อวันหยุด', () => {
    expect(card('2026-12-26', BALL).card).toBe('big');
    expect(card('2026-12-26', TON)).toMatchObject({ card: 'none', why: 'คาบนี้อยู่กะบ่าย' });
    const H = F.duty(ROSTER, PEOPLE, '2026-12-31');
    expect(H.nobody).toBe(true);
    expect(H.list.find((x) => x.emp === BALL)).toMatchObject({ state: 'off', label: 'วันสิ้นปี' });
  });

  it('กะที่ไปเติม = กะที่เข้างานเร็วสุด — ตั้งกะที่ 2 เข้าเช้ากว่า กลุ่มที่อยู่กะนั้นเป็นคนไป', () => {
    const R = { ...ROSTER, shiftDefs: [{ from: '2027-01-04', shifts: { morning: { name: 'กะสาย', start: '10:00', end: '19:00' }, evening: { name: 'กะรุ่ง', start: '06:00', end: '15:00' } } }] };
    const D = F.duty(R, PEOPLE, '2027-01-15');
    expect(D.shift).toMatchObject({ id: 'evening', name: 'กะรุ่ง' });
    expect(D.goes.map((x) => x.nick)).toEqual(['บอล']);
    expect(F.cardFor(D, TON)).toMatchObject({ card: 'none', why: 'คาบนี้อยู่กะสาย' });
  });

  it('ไม่ตั้งคาบ / ชื่อหายจากตารางกะ / ปิดใช้งาน ไม่พัง · ชื่อเรียกไม่มีชื่อเล่นใช้ชื่อต้น', () => {
    const D = F.duty({ employees: ROSTER.employees }, PEOPLE, '2027-01-15');
    expect(D.nobody).toBe(true);
    expect(D.list[0]).toMatchObject({ state: 'none' });
    const G = F.duty(ROSTER, [{ emp: 'นายหาย ไปแล้ว', kind: 'main' }, { emp: TON, kind: 'main', active: false }], '2027-01-15');
    expect(G.list.map((x) => [x.nick, x.state])).toEqual([['หาย', 'gone']]);
    expect(F.nick(ROSTER, EK)).toBe('เอก');
    expect(F.onFuelShift(ROSTER, TON, '2026-12-26')).toBe(false);
    expect(F.onFuelShift(ROSTER, TON, '2027-01-10')).toBe(true);    // วันหยุดประจำ แต่ยังเป็นกะของกลุ่มนี้
  });

  it('แถบคาบในตารางทีม: ช่วงวันที่กลุ่มเดียวกันอยู่กะไปเติม', () => {
    const b = F.bands(ROSTER, F.cycleDays(F.cycleById('2027-01', CFG)));
    expect(b.map((x) => [x.start, x.end, x.group, x.shift])).toEqual([['2026-12-21', '2027-01-03', 'A', 'กะเช้า'], ['2027-01-04', '2027-01-20', 'B', 'กะเช้า']]);
  });
});
