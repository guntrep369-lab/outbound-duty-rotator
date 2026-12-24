/** เติมน้ำมันบนมือถือ (public/team/fuel/fuel-phone.js) — รอตรวจ · ปฏิทินทั้งรอบ · แถวรายการ */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve('public/team', f), 'utf8');
let P, F, boss = true;
const nick = (e) => ({ A: 'ชาย', B: 'นา' })[e] || e;
const rec = (day, emp, arr_at, ret_at, o = {}) => ({ day, emp, arr_at, ret_at, sub: null, flags: [], review: 'none', counted: true, nc_why: '', spot: '', arr_why: '', ret_why: '', ...o });
const make = () => P({ esc: (s) => String(s).replace(/</g, '&lt;'), nick, flagText: (r) => F.flagList(r).map((f) => f.t).join(' · '), isBoss: () => boss });
const people = [{ emp: 'A', kind: 'main', active: true }, { emp: 'B', kind: 'spare', active: true }];
const duty = (o = {}) => ({ shift: { name: 'กะเช้า' }, list: [{}], goes: [{ emp: 'A', nick: 'ชาย' }], absent: [], nobody: false, ...o });

beforeAll(() => {
  const g = {};
  new Function('window', 'globalThis', read('fuel/fuel.js'))(g, g);
  new Function('window', 'globalThis', read('fuel/fuel-phone.js'))(g, g);
  F = g.TeamFuel; P = g.FuelPhone;
});

describe('แถบเช้านี้', () => {
  it('ยังไม่มีใครกด / เลยเวลา / มีคนไปแล้ว / ไม่มีใครมา', () => {
    const p = make();
    expect(p.today([], duty(), false, '08:00')).toContain('ยังไม่มีใครกด');
    expect(p.today([], duty(), true, '08:00')).toMatch(/fp-now warn.*เวร ชาย.*เลย 08:00 ยังไม่มีใครกด/);
    expect(p.today([rec('2026-12-24', 'A', '07:10', null)], duty(), true, '08:00')).toContain('ชาย ถึงปั๊ม 07:10 ยังไม่กลับคลัง');
    expect(p.today([], duty({ nobody: true, goes: [], absent: [{ nick: 'ชาย', label: 'ลาป่วย' }] }), true, '08:00')).toMatch(/fp-now bad.*ชาย ลาป่วย.*จัดคน/);
    expect(p.today([], null, false, '')).toContain('ยังไม่มีตารางกะ');
  });
});

describe('รอตรวจ', () => {
  const w = [rec('2026-12-21', 'A', '07:12', null, { review: 'wait', flags: ['nogps_wh'] }), rec('2026-12-22', 'B', '08:12', '08:51', { review: 'wait', flags: ['late_arr'], arr_why: 'ปั๊มคิวยาว' })];
  it('แถวละรายการ + แก้ / ตรวจ · 2 รายการขึ้นไปมีตรวจทั้งหมด', () => {
    const h = make().waits(w);
    expect(h).toContain('data-rv="all"');
    expect(h).toContain('data-ed="2026-12-22|B"');
    expect(h).toContain('data-rv="2026-12-22|B"');
    expect(h).toContain('เหตุผล: ปั๊มคิวยาว');
    expect(h).toContain('07:12 · ไม่มีเวลากลับ');
    expect(make().waits(w.slice(0, 1))).not.toContain('data-rv="all"');
  });
  it('หัวหน้ากะที่ไม่ใช่คนตรวจ เห็นแต่กดไม่ได้ · ไม่มีค้าง = บรรทัดเดียว', () => {
    boss = false;
    expect(make().waits(w)).not.toMatch(/data-(rv|ed)=/);
    boss = true;
    expect(make().waits([])).toContain('ไม่มีรายการรอตรวจ');
  });
});

describe('ปฏิทินทั้งรอบ', () => {
  const recs = [rec('2026-12-21', 'A', '07:12', '07:50'), rec('2026-12-22', 'A', '07:05', '07:44', { counted: false }), rec('2026-12-22', 'B', '08:12', '08:51', { flags: ['late_arr'], review: 'done' })];
  const cal = (o = {}) => {
    const cyc = F.cycleOf('2026-12-24', {});
    return make().cal({ cyc, cur: cyc, first: F.cycleStep(cyc, -12, {}), recs, T: F.tally(recs, people, cyc), emp: '', today: '2026-12-24', hol: { '2027-01-01': 'ปีใหม่' }, where: () => null, due: F.dueOf(cyc, {}, []), left: { late: false, text: '29 วัน' }, ...o });
  };
  it('ครบทุกวันของรอบ เริ่มช่องวันจันทร์', () => {
    const h = cal();
    expect((h.match(/class="fp-d[ "]/g) || []).length).toBe(31);
    expect(h).toContain('<i class="we">อา</i><button type="button" data-cal="2026-12-21"');     // 21 ธ.ค. 69 = จันทร์ ไม่ต้องเว้นช่อง
    const c = F.cycleOf('2027-01-25', {});      // 21 ม.ค. 70 = พฤหัส → เว้น 3 ช่อง
    expect(cal({ cyc: c, recs: [] })).toContain('อา</i><span></span><span></span><span></span><');
  });
  it('คนเดียว = ชื่อ + เวลา · หลายคน = จำนวนคน สีตามเรื่องที่ต้องดูก่อน', () => {
    const h = cal();
    expect(h).toMatch(/fp-d go"[^>]*><b>21<\/b><small>ชาย<\/small><small>7:12/);
    expect(h).toMatch(/fp-d late"[^>]*><b>22<\/b><small>2 คน/);
    expect(h).toContain('fp-d hol fut');
    expect(h).toMatch(/fp-d today"[^>]*><b>24/);
  });
  it('แตะได้ถึงวันนี้ อนาคตแตะไม่ได้ · คนที่ตรวจไม่ได้แตะไม่ได้เลย', () => {
    expect((cal().match(/data-cal=/g) || []).length).toBe(4);
    boss = false;
    expect(cal()).not.toContain('data-cal=');
    boss = true;
  });
  it('เลือกดูคนเดียว: เวลา + ลา · คำอธิบายสีเฉพาะที่มีจริง', () => {
    const h = cal({ emp: 'A', where: (e, d) => (d === '2026-12-23' ? { state: 'leave', label: 'ลาป่วย' } : null) });
    expect(h).toMatch(/<b>23<\/b><small>ลา/);
    expect(h).toMatch(/fp-d nc"[^>]*><b>22<\/b><small>7:05/);
    expect(h).toContain('<b>1</b> วัน');
    expect(h).toContain('วันหยุด');
    expect(h).not.toContain('รอตรวจ');
  });
  it('รอบปัจจุบันไปข้างหน้าไม่ได้ · รอบเก่ามีปุ่มกลับรอบนี้', () => {
    expect(cal()).toMatch(/data-cy="1"[^>]*disabled/);
    expect(cal()).not.toContain('data-cy="0"');
    const old = F.cycleStep(F.cycleOf('2026-12-24', {}), -1, {});
    expect(cal({ cyc: old })).toContain('data-cy="0"');
  });
});

describe('รายการ · เอกสาร · ประวัติ', () => {
  it('รายการ: หัวหน้าแตะแถว = แก้ · คนอื่นดูอย่างเดียว · ไม่นับ = จาง', () => {
    const l = [rec('2026-12-22', 'B', '07:05', '07:44', { counted: false, nc_why: 'ไปสองคน', sub: 'A' })];
    expect(make().list(l)).toMatch(/mm-it off.*<button type="button" data-ed="2026-12-22\|B"/);
    expect(make().list(l)).toContain('แทนชาย');
    boss = false;
    expect(make().list(l)).not.toContain('data-ed');
    boss = true;
  });
  it('เอกสาร: แตะ = ดู · มีวันที่ไป = พิมพ์ได้ · รวมทุกคนล่างสุด', () => {
    const h = make().docs([{ emp: 'A', kind: 'main', n: 3 }, { emp: 'B', kind: 'spare', n: 0 }], (e) => (e === 'A' ? { fname: 'สมชาย', code: '1000' } : {}), (n) => String(n * 60));
    expect(h).toContain('data-dv="B"');
    expect(h).toContain('data-dp="A"');
    expect(h).not.toContain('data-dp="B"');
    expect(h).toContain('data-dp="*"');
    expect(h).toContain('180 ฿');
    expect(h).toContain('ยังไม่ใส่ชื่อเต็ม');
  });
  it('ประวัติ: แบ่งตามวัน ค่าเดิมขีดฆ่า', () => {
    const l = (d) => ({ d, tm: '10:00', by: 'บอย', what: 'แก้ ถึงปั๊ม', on: 'อ. 22 ธ.ค. · นา', old: '08:20', new: '08:12', why: 'เทียบสลิป' });
    const h = make().logs([l('2026-12-22'), l('2026-12-22'), l('2026-12-21')]);
    expect(h.match(/mm-day/g).length).toBe(2);
    expect(h).toContain('<s>08:20</s> → 08:12 · เทียบสลิป');
    expect((h.match(/<div/g) || []).length).toBe((h.match(/<\/div>/g) || []).length);
  });
});

describe('หน้า fuel/index.html', () => {
  const h = read('fuel/index.html');
  it('โหลดหลัง fuel.js · สไตล์แถวก่อน <style> ของหน้า · ใช้เฉพาะจอ ≤ 600px', () => {
    expect(h.indexOf('src="fuel.js"')).toBeLessThan(h.indexOf('src="fuel-phone.js"'));
    expect(h.indexOf('../team-rows.css')).toBeLessThan(h.indexOf('<style>'));
    expect(h).toContain('if (isMob()) return phOver(d0, D, T, recs);');
  });
  it('แตะวันว่าง = เพิ่มแทน · ปุ่มเลื่อนรอบใช้ตัวเดียวกับแถบรอบ', () => {
    expect(h).toContain('if (!d) return cyGo(e);');
    expect(h).toContain('openAdd(day, p);');
  });
});
