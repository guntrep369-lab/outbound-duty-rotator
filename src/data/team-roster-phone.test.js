/**
 * public/team/roster/roster-phone.js — ตารางกะบนมือถือ: พนักงาน · การลา · คาบ · KPI เป็นแถว ไม่มีตารางปัดข้าง
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/roster/roster-phone.js');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RP = globalThis.RosterPhone, PH = RP({ esc }), html = read('team/roster/index.html');
const text = (h) => h.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
/** ช่อง KPI: กรอกเอง 2 ช่อง + ระบบคิดให้ 1 ช่อง */
const vals = (a, b, auto = null) => [
  { key: 'pickRate', unit: 'orders/hr', goal: '≥25', v: a, pass: a === null ? null : a >= 25, calc: false },
  { key: 'accuracy', unit: '%', goal: '≥99.7', v: b, pass: b === null ? null : b >= 99.7, calc: false },
  { key: 'attend', unit: '%', goal: '≥97', v: null, auto, pass: auto === null ? null : auto >= 97, calc: true }];
const P = (name, nick, a, b, auto) => ({ name, nick, vals: vals(a, b, auto) });

describe('เลขที่พิมพ์ในช่อง KPI', () => {
  it('ตัดลูกน้ำ % ช่องว่าง · ว่าง = ลบค่า · ไม่ใช่ตัวเลข = null ไม่เดาให้', () => {
    expect([' 1,035.5 ', '99.8%', '.5', '-3', 0].map(RP.num)).toEqual([1035.5, 99.8, 0.5, -3, 0]);
    expect([null, undefined, '', '  '].map(RP.num)).toEqual(['', '', '', '']);
    expect(['abc', '1.2.3', '12 คน', '1e5', '-', '.'].map(RP.num)).toEqual([null, null, null, null, null, null]);
  });
});

describe('KPI ทีละคน', () => {
  it('กรอกครบ = นับเฉพาะช่องที่คนต้องกรอก · ช่องที่ระบบคิดให้ไม่นับว่าค้าง แต่นับผ่าน / ไม่ผ่าน', () => {
    expect(RP.kpiSum(P('ก', '', 30, 99.9))).toMatchObject({ m: 2, of: 2, full: true, n: 2, p: 2 });
    const s = RP.kpiSum(P('ก', '', 20, null, 100));
    expect([s.m, s.of, s.full, s.n, s.p, s.bad.map((v) => v.key)]).toEqual([1, 2, false, 2, 1, ['pickRate']]);
    expect(RP.kpiSum(P('ก', '', 0, 0)).m).toBe(2);   // 0 = กรอกแล้ว
  });
  it('คนถัดไป = คนที่ยังไม่ครบ วนกลับต้นรายชื่อ ไม่วนมาที่คนเดิม', () => {
    const rows = [P('ก', '', null, null), P('ข', '', 30, 99.9), P('ค', '', 30, null)];
    expect([RP.kpiNext(rows, 'ก'), RP.kpiNext(rows, 'ข'), RP.kpiNext(rows, 'ค')]).toEqual(['ค', 'ค', 'ก']);
    expect(RP.kpiNext([rows[0], rows[1]], 'ก')).toBe('');
    expect(RP.kpiNext([rows[1]], 'ข')).toBe('');
  });
  it('แถวบอกว่ายังไม่กรอก / ค้างกี่ช่อง / ไม่ผ่านข้อไหน', () => {
    expect(PH.kpiHead(P('นาย ก', 'กอ', null, null), false)).toMatch(/กอ[\s\S]*ยังไม่กรอก[\s\S]*kp-go/);
    expect(PH.kpiHead(P('นาย ก', 'กอ', 30, null), false)).toContain('กรอกแล้ว 1 จาก 2 ช่อง');
    const h = text(PH.kpiHead(P('นาย ก', 'กอ', 20, 99.9), false));
    expect(h).toContain('ผ่าน 1 จาก 2'); expect(h).toContain('หยิบ / ชม.'); expect(h).toContain('50%');
  });
  it('เปิดคนไหน มีฟอร์มคนเดียว ช่องละ 1 KPI เปิดแป้นตัวเลข · ค่าที่คิดให้ขึ้นจางๆ ไม่ใช่ค่าที่กรอก', () => {
    const rows = [P('ก', 'กอ', 20, null, 96), P('ข', 'ขอ', null, null)], h = PH.kpi(rows, 'ก');
    expect(h.match(/<form/g)).toHaveLength(1);
    expect(h.match(/inputmode="decimal"/g)).toHaveLength(3);
    expect(h).toMatch(/data-kk="attend" value="" placeholder="คิดให้ 96"/);
    expect(h).toContain('บันทึก แล้วไปคนถัดไป');
    expect(PH.kpi([rows[0]], 'ก')).not.toContain('คนถัดไป');
    expect(PH.kpi(rows, '')).not.toContain('<form');
    expect(text(PH.kpi(rows, ''))).toContain('กรอกครบ 0 จาก 2 คน');
  });
  it('ชื่อย่อครบทุก KPI ที่หน้าใช้', () => {
    const keys = [...html.matchAll(/\{key:'(\w+)',\s*label:/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(5);
    keys.forEach((k) => expect(RP.KPI_TH[k], k).toBeTruthy());
  });
});

describe('พนักงาน · การลา · คาบ', () => {
  it('พนักงาน: ชื่อเล่นตัวใหญ่ ชื่อจริงบรรทัดเล็ก แตะ = แก้ · ไม่มีปุ่มลบข้างแถว · กลุ่มว่างไม่ขึ้น', () => {
    const h = PH.people([{ title: 'กลุ่ม A', list: [{ i: 4, name: 'นาย <ก>', nick: 'กอ', off: 'พุธ' }, { i: 5, name: 'นาย ข', nick: '', off: '' }] }, { title: 'กลุ่ม B', list: [] }], 'editEmp');
    expect(h).toContain('กลุ่ม A · 2 คน'); expect(h).not.toContain('กลุ่ม B');
    expect(h).toContain('onclick="editEmp(4)"'); expect(h).toContain('<b>กอ</b><small>นาย &lt;ก&gt;</small>');
    expect(h).toContain('<b>นาย ข</b>'); expect(h).toContain('หยุด พุธ'); expect(h).toContain('ไม่มีวันหยุดประจำ');
    expect(h).not.toMatch(/ลบ/);
  });
  it('การลา: ขึ้นเฉพาะคนที่มีรายการ ที่เหลือพับ · ไม่มีเลยก็บอก', () => {
    const rows = [{ nick: 'กอ', days: [{ d: 18, c: 'PL', label: 'ลากิจ' }], parts: ['ลากิจ 1 วัน'], yr: 3 }, { nick: 'ขอ', days: [], parts: [], yr: 0 }, { nick: 'คอ', days: [], parts: [], yr: 2 }];
    const h = PH.leave(rows);
    expect(text(h)).toContain('ลากิจ 1 วัน · ลาทั้งปี 3 วัน'); expect(h).toContain('title="ลากิจ">18<');
    expect(h).toContain('ไม่มีรายการเดือนนี้ 2 คน'); expect(h).toContain('(ลาทั้งปี 2)');
    expect(PH.leave(rows.slice(1))).toContain('เดือนนี้ยังไม่มีใครลา');
  });
  it('คาบ: ที่จบแล้วพับไว้ ล่าสุดอยู่บน · คาบที่ต่อกันไม่ชิดมีคำเตือน · เหลือแต่คาบเก่า = กางให้', () => {
    const p = (id, o) => ({ id, from: 'วัน' + id, to: 'ถึง' + id, days: 28, a: 'กะเช้า', b: 'กะบ่าย', ...o });
    const h = PH.periods([p(1, { past: true }), p(2, { past: true }), p(3, { now: true, gap: 'ขาดตาราง 2 วัน' })]);
    expect(h.indexOf('editPer(3)')).toBeLessThan(h.indexOf('<details'));
    expect(h.indexOf('editPer(2)')).toBeLessThan(h.indexOf('editPer(1)'));
    expect(h).toContain('ตอนนี้'); expect(h).toContain('⚠ ขาดตาราง 2 วัน'); expect(h).toContain('คาบที่จบแล้ว 2 คาบ');
    expect(PH.periods([p(1, { past: true })])).toContain('<details class="mm-rest" open>');
  });
});

describe('หน้าตารางกะ', () => {
  it('โหลดไฟล์แถว + แบบแถว · ปุ่มเปิดฟอร์มเพิ่มไม่ขึ้นบนจอคอม', () => {
    expect(html).toContain('src="roster-phone.js"'); expect(html).toContain('team-rows.css');
    const add = html.indexOf('\n.add-tg{display:none}');
    expect(add).toBeGreaterThan(html.indexOf('.btn-add{'));                  // ต้องอยู่หลัง ไม่งั้นแพ้ .btn-add
    expect(html.indexOf('.add-tg{display:inline-flex')).toBeGreaterThan(add);
  });
  it('ช่องเลือกเดือนมีลูกศรทั้งสองข้าง · แถวมือถือไม่ออกกระดาษ', () => {
    for (const id of ['lv-month', 'kpi-month']) expect(html.match(new RegExp(`monthStep\\('${id}',-?1\\)`, 'g')), id).toHaveLength(2);
    [...html.matchAll(/<div class="([^"]*ph-rows[^"]*)"/g)].forEach((m) => expect(m[1]).toContain('no-print'));
  });
});
