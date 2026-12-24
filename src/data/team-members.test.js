/**
 * public/team/team-members.js — สมาชิกทีมบนมือถือ: รายชื่ออ่านอย่างเดียว แตะ = แผ่นแก้ เลื่อนจอแล้วไม่โดนช่องสิทธิ์
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/team-members.js');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const label = { head: 'หัวหน้า', lead: 'หัวหน้ากะ', staff: 'พนักงาน', view: 'ดูอย่างเดียว' };
const MB = globalThis.TeamMembers({ esc, roles: Object.keys(label), label }), html = read('team/index.html');
const m = (o) => ({ uid: 'u1', name: 'กอ', email: 'a@demo.test', emp: 'นาย ก', nick: 'กอ', role: 'staff', active: true, me: false, pend: false, close: 4, when: '1 ธ.ค.', ...o });

describe('รายชื่อ', () => {
  it('หัวหน้าแตะได้ทุกแถว · คนอื่นเห็นแต่แตะไม่ได้ · ไม่มีช่องแก้ในรายชื่อ', () => {
    const rows = [m(), m({ uid: 'u2', name: 'ขอ' })], h = MB.list(rows, true), l = MB.list(rows, false);
    expect(h.match(/<button[^>]*data-mu="/g)).toHaveLength(2); expect(l).not.toContain('<button');
    expect(h + l).not.toMatch(/<(select|input)/);
  });
  it('บอกเรื่องที่ต้องจัดการ: ยังไม่ผูกชื่อ · รอตั้งรหัสใหม่ · ปิดกะกี่ครั้ง · ชื่อเล่นไม่ตรงจึงบอกชื่อในตารางกะ', () => {
    expect(MB.list([m({ emp: '', pend: true })], true)).toMatch(/ยังไม่ผูกชื่อในตารางกะ[\s\S]*ปิดกะเดือนนี้ 4 ครั้ง[\s\S]*รอตั้งรหัสใหม่/);
    expect(MB.list([m({ nick: 'ก้อง' })], true)).toContain('ในตารางกะ ก้อง');
    expect(MB.list([m()], true)).not.toContain('ในตารางกะ');
    expect(MB.list([m({ role: 'head', emp: '', me: true })], true)).toMatch(/\(ฉัน\)[\s\S]*a@demo\.test/);
  });
  it('บัญชีที่ปิดแล้วพับไว้ท้ายรายชื่อ · ชื่อแปลกไม่หลุดเป็นโค้ด', () => {
    const h = MB.list([m({ uid: 'x', active: false, name: '<b>ปิด' }), m()], true);
    expect(h).toContain('ปิดใช้งานแล้ว 1 คน'); expect(h.indexOf('data-mu="x"')).toBeGreaterThan(h.indexOf('<details')); expect(h).not.toContain('<b>ปิด');
  });
  it('คนที่ยังไม่มีบัญชี + ปุ่มส่งลิงก์ · ครบแล้วไม่ขึ้น', () => {
    expect(MB.miss(['ชาย', 'แนน'])).toMatch(/ยังไม่มีบัญชี 2 คน[\s\S]*ชาย · แนน[\s\S]*data-mb="link"/); expect(MB.miss([])).toBe('');
  });
});

describe('แผ่นแก้', () => {
  it('สิทธิ์ครบทุกแบบ เลือกอันปัจจุบัน · ชื่อแก้ได้เฉพาะคนที่ไม่ผูกกับตารางกะ (ผูกแล้วใช้ชื่อจากตาราง)', () => {
    const f = MB.form(m(), '<select data-f="emp"></select>');
    expect(f.match(/type="radio"/g)).toHaveLength(4); expect(f).toMatch(/value="staff" checked/); expect(f.match(/ checked/g)).toHaveLength(2);
    expect(f).not.toContain('data-f="name"'); expect(f).toContain('data-f="emp"');
    const g = MB.form(m({ emp: '', name: 'a"b', active: false }), '');
    expect(g).toContain('value="a&quot;b"'); expect(g).toMatch(/data-f="active">/);
  });
  it('หน้าแรกโหลดไฟล์ · บันทึกผ่านคำสั่งเดียวกับตารางบนคอม · ลิงก์ชวนใช้คำเดียวกับปุ่มหน้าเข้าสู่ระบบ', () => {
    expect(html).toContain('src="team-members.js"'); expect(html).toContain('id="mem-ph"'); expect(html).toContain('id="mb-dlg"');
    expect(html.match(/\.setMember\(/g).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('id="a-up">สมัครใหม่<'); expect(html).toContain('กด "สมัครใหม่" แล้วรอหัวหน้าอนุมัติ');
  });
});
