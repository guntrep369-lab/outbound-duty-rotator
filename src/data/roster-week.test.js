/**
 * public/team/roster/roster-week.js — ข้อมูลของรูปตารางกะรายสัปดาห์ (ส่ง HR ใน LINE)
 * เทสต์แค่ model() กับ weeks() — draw() ต้องใช้ canvas ของเบราว์เซอร์
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/roster/roster-week.js']) new Function('window', read(f))(win);
const W = win.RosterWeek;

// ข้อมูลสมมติ — คาบ 1 เริ่มอาทิตย์ 15 พ.ย. จบ 12 ธ.ค. · คาบ 2 เปลี่ยนกะที่ 2 เป็นกะสาย
const DATA = {
  employees: [
    { name: 'สมชาย ทดสอบ', nick: 'ชาย', group: 'A', dayOff: 0 },
    { name: 'มานี ทดสอบ', nick: 'นี', group: 'B', dayOff: 1 },
    { name: 'มานะ ทดสอบ', nick: 'นะ', group: 'B', dayOff: 6, changes: [{ from: '2026-12-09', group: 'A' }] },
  ],
  outsource: [{ name: 'โอเอส ทดสอบ', nick: 'โอ', group: 'A', dayOff: 3 }],
  periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }, { id: 'p2', start: '2026-12-13', groupA: 'evening' }],
  holidays: [{ date: '2026-12-10', name: 'วันรัฐธรรมนูญ' }],
  extraPro: [],
  overrides: { '2026-12-08|สมชาย ทดสอบ': 'SL', '2026-12-11|มานี ทดสอบ': 'H' },
  late: {}, ot: {},
  osExtra: { '2026-12-07|morning': { req: 2, got: 1 }, '2026-12-08|evening': { got: 3 } },
  shiftDefs: [{ from: '2026-12-13', shifts: {
    morning: { name: 'กะเช้า', start: '07:00', end: '16:00' },
    evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }],
};

describe('สัปดาห์ของคาบ', () => {
  it('ก้อนละ 7 วันนับจากวันเริ่มคาบ', () => {
    const sp = DATA.periods;
    expect(W.weeks(sp[0], sp)).toEqual([
      { from: '2026-11-15', to: '2026-11-21' }, { from: '2026-11-22', to: '2026-11-28' },
      { from: '2026-11-29', to: '2026-12-05' }, { from: '2026-12-06', to: '2026-12-12' }]);
  });
  it('ชื่อช่วงวัน', () => {
    expect(W.rangeText('2026-12-07', '2026-12-12')).toBe('7–12 ธ.ค. 2569');
    expect(W.rangeText('2026-11-29', '2026-12-05')).toBe('29 พ.ย. – 5 ธ.ค. 2569');
  });
});

describe('ข้อมูลของรูป', () => {
  it('เลือก 7–12 ธ.ค. ได้ 6 วัน สองกะ ชื่อกะของคาบนั้น', () => {
    const m = W.model(DATA, '2026-12-07', '2026-12-12');
    expect(m.days.map((d) => d.date)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(m.range).toBe('7–12 ธ.ค. 2569');
    expect(m.period).toBe(1);
    expect(m.sections.map((s) => [s.name, s.group])).toEqual([['กะเช้า', 'A'], ['กะบ่าย', 'B']]);
  });

  it('ช่องตรงกับตาราง — ลา หยุดพิเศษ แก้เป็นหยุด วันสุดท้ายคาบ', () => {
    const m = W.model(DATA, '2026-12-07', '2026-12-12');
    const row = (s, name) => m.sections[s].rows.find((r) => r.name === name);
    expect(row(0, 'สมชาย ทดสอบ').cells.map((c) => c.label)).toEqual(['W', 'ลป', 'W', 'H', 'W', 'W']);
    expect(row(1, 'มานี ทดสอบ').cells.map((c) => c.cls)).toEqual(['cH', 'cW', 'cW', 'cH', 'cOH', 'cL']);
    expect(row(1, 'มานี ทดสอบ').cells[5].label).toBe('10-19');
  });

  it('ย้ายกลุ่มกลางสัปดาห์ — มีชื่อทั้งสองกะ วันที่อยู่อีกกลุ่มเป็นช่องว่าง', () => {
    const m = W.model(DATA, '2026-12-07', '2026-12-12');
    const a = m.sections[0].rows.find((r) => r.name === 'มานะ ทดสอบ');
    const b = m.sections[1].rows.find((r) => r.name === 'มานะ ทดสอบ');
    expect(a.cells.map((c) => c.out)).toEqual([true, true, false, false, false, false]);
    expect(b.cells.map((c) => c.out)).toEqual([false, false, true, true, true, true]);
  });

  it('OS ประจำอยู่ท้ายกะ · แถว OS เสริมมีเฉพาะกะที่ขอไว้', () => {
    const m = W.model(DATA, '2026-12-07', '2026-12-12');
    expect(m.sections[0].rows.at(-1)).toMatchObject({ name: 'โอเอส ทดสอบ', os: true });
    expect(m.sections[0].ox).toEqual([2, null, null, null, null, null]);
    expect(m.sections[1].ox).toBe(null);   // มีแต่มาจริง ไม่มีขอ
    // ยอดรวมไว้ทำป้ายเหลืองบนรูป — HR ดูว่าต้องเรียกคนเสริมกี่คน
    expect([m.sections[0].oxSum, m.sections[1].oxSum, m.oxTotal]).toEqual([2, 0, 2]);
    expect(W.model(DATA, '2026-11-15', '2026-11-21').oxTotal).toBe(0);
  });

  it('ช่วงที่เลยวันสุดท้ายของคาบ ตัดเหลือแค่ในคาบ · วันแรกอยู่คาบใหม่ได้ชื่อกะใหม่', () => {
    expect(W.model(DATA, '2026-12-10', '2026-12-16').to).toBe('2026-12-12');
    const m = W.model(DATA, '2026-12-13', '2026-12-19');
    expect(m.period).toBe(2);
    expect(m.sections.map((s) => s.name)).toEqual(['กะเช้า', 'กะสาย']);
    expect(m.lastT).toBe('');
  });

  it('สลับวันกลับด้านให้เอง · วันที่ไม่อยู่ในคาบไหนได้ null', () => {
    expect(W.model(DATA, '2026-12-12', '2026-12-07').from).toBe('2026-12-07');
    expect(W.model(DATA, '2026-11-01', '2026-11-07')).toBe(null);
  });
});

describe('รูปบอกว่าสัปดาห์นี้มีอะไร (โปร / วันหยุด / กิจกรรม)', () => {
  const D = { ...DATA, extraPro: [{ date: '2026-12-09', name: 'โปรเพิ่มเอง' }],
    events: [{ id: 'e1', from: '2026-12-05', to: '2026-12-08', name: 'ลดสมมติ', kind: 'promo' }, { id: 'e2', from: '2026-12-11', name: 'นับสต๊อก', kind: 'event' }] };
  it('กล่องใต้ตาราง: เรียงตามวัน · โปรที่เริ่มก่อนสัปดาห์ก็ขึ้น · ไม่มีวันสุดท้ายคาบ / คาบใหม่', () => {
    const m = W.model(D, '2026-12-07', '2026-12-12');
    expect(m.notes.map((n) => [n.kind, n.name])).toEqual([
      ['promo', 'ลดสมมติ'], ['pro', 'โปรเพิ่มเอง'], ['hol', 'วันรัฐธรรมนูญ'], ['event', 'นับสต๊อก'], ['pro', 'วันเลขเบิ้ล 12.12'],
    ]);
  });
  it('หัววันที่: วันโปรฯ (ตามกติกา + เพิ่มเอง) · วันในช่วงโปรบริษัท', () => {
    const m = W.model(D, '2026-12-07', '2026-12-12');
    expect(m.days.filter((d) => d.pro).map((d) => d.date)).toEqual([9, 12]);
    expect(m.days.filter((d) => d.promo).map((d) => d.date)).toEqual([7, 8]);
  });
  it('ไม่มีอะไร = กล่องว่าง (ไม่วาด) · วันที่ในกล่อง', () => {
    expect(W.model({ ...DATA, holidays: [] }, '2026-12-01', '2026-12-03').notes).toEqual([]);
    expect(W.noteDate('2026-12-25', '2026-12-25')).toBe('ศ 25 ธ.ค.');
    expect(W.noteDate('2026-12-26', '2026-12-31')).toBe('26–31 ธ.ค.');
    expect(W.noteDate('2026-12-30', '2027-01-02')).toBe('30 ธ.ค.–2 ม.ค.');
  });
});

describe('สองหน้าใช้หน้าต่างทำรูปตัวเดียวกัน', () => {
  it.each(['team/roster/index.html', 'team/roster/hr.html'])('%s โหลด roster-week.js แล้วเรียก RosterWeek.open · แถวขอ OS เสริมมีคลาส osx-req', (f) => {
    const html = read(f);
    expect(html).toMatch(/<script src="roster-calc\.js"><\/script>\s*<script src="\.\.\/team-art\.js"><\/script>\s*<script src="roster-week\.js"><\/script>/);
    expect(html).toContain('RosterWeek.open({data:');
    expect(html).toContain('class="osx-row osx-req"');
  });
  it('มีสีของแถวขอ OS เสริมใน roster-table.css', () => {
    expect(read('team/roster/roster-table.css')).toMatch(/\.osx-row\.osx-req td\.ox-req\{/);
  });
});
