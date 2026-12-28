// public/team/orders/ord-line.js — ชื่อสินค้าแบ่งตัวหนา ของแถมแยกบรรทัด สีกับรูปของสถานะ เรียงตามหัวตาราง (ชื่อและเลขสมมติทั้งหมด)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8');
['scan/scan-core.js', 'orders/ord-track.js', 'orders/ord-line.js'].forEach((f) => (0, eval)(read(f)));
const L = globalThis.OrdLine, css = read('orders/orders.css'), app = read('orders/ord-app.js');

describe('ชื่อสินค้า: ตัวหนาคือสิ่งที่ต้องหยิบ', () => {
  it.each([
    ['ที่นอน 6FT ยี่ห้อหนึ่ง Cool Mattress', 'ที่นอน 6FT', 'ยี่ห้อหนึ่ง Cool Mattress', false], ['ที่นอน 3.5 ฟุต รุ่นหนึ่ง', 'ที่นอน 3.5 ฟุต', 'รุ่นหนึ่ง', false], ['หมอนหนุน Sample Pillow สีเทา', 'หมอนหนุน', 'Sample Pillow สีเทา', false],
    ['แถม - ผ้านวม 5FT Sample Duvet', 'ผ้านวม 5FT', 'Sample Duvet', true], ['เเถม-ปลอกหมอน Sample Case', 'ปลอกหมอน', 'Sample Case', true], ['พรม 40x60 CM Sample Rug', 'พรม 40x60 CM', 'Sample Rug', false],
    ['Sample Trimmer HT1', 'Sample Trimmer HT1', '', false], ['ผ้าห่ม (2 ผืน) Sample', 'ผ้าห่ม', '(2 ผืน) Sample', false], ['', '', '', false],
  ])('%s', (n, h, r, g) => expect(L.name(n)).toEqual({ g, h, r }));
  it('ตัวหนังสือไม่หายไม่ว่าชื่อแบบไหน', () => ['ที่นอน 6FT A', 'A B C', 'โต๊ะ 120 CM - ไม้', 'หมอน', '5FT', 'ชุดทดลอง 12 ชิ้น'].forEach((n) => { const x = L.name(n); expect((x.h + x.r).replace(/\s/g, '')).toBe(n.replace(/\s/g, '')); }));
});

describe('รายการในออเดอร์', () => {
  const it0 = [{ s: 'A1', n: 'หมอน B', q: 2 }, { s: 'F1', n: 'แถม - ผ้านวม C', q: 1 }, { s: 'A2#QA', n: 'ที่นอน A 5 ฟุต', q: 1 }, { s: 'A3', n: 'ผ้าปู D', q: 1 }, { s: 'A4', n: 'เตียง E', q: 1 }];
  it('เบิก QA ขึ้นก่อน · ของแถมแยกออกมา · เกินที่ให้โชว์บอกจำนวนที่ซ่อน · ไม่แตะรายการเดิม', () => {
    const p = L.pack(it0, 2); expect(p.main.map((i) => i.s)).toEqual(['A2#QA', 'A1']); expect(p.free.map((i) => i.h)).toEqual(['ผ้านวม']); expect(p.more).toBe(2); expect(L.pack(it0).main).toHaveLength(4); expect(L.pack(it0).more).toBe(0); expect(it0[0].s).toBe('A1');
  });
  it('รวมชิ้น · จำนวนที่ยังไม่รู้ไม่ทำให้พัง', () => { expect(L.qty({ items: it0 })).toBe(6); expect(L.qty({ items: [{ s: 'X', n: 'x' }, { s: 'Y', n: 'y', q: 3 }] })).toBe(3); });
});

describe('เรียงตามหัวตาราง', () => {
  const o = (so, n, q) => ({ so, items: [{ s: 'S', n, q }] }), l = [o('SO-10', 'หมอน A', 1), o('SO-9', 'แถม - เตียง B', 5), o('SO-100', 'ที่นอน C', 1)], so = (k) => L.sort(l, k).map((x) => x.so);
  it('เลขเรียงแบบคนอ่าน · จำนวนมากก่อน เท่ากันคงลำดับงาน · ไม่เลือกอะไรคือลำดับงานเดิม', () => { expect(so('so')).toEqual(['SO-9', 'SO-10', 'SO-100']); expect(so('q')).toEqual(['SO-9', 'SO-10', 'SO-100']); expect(so('')).toEqual(['SO-10', 'SO-9', 'SO-100']); expect(l[0].so).toBe('SO-10'); expect(so('n')).toHaveLength(3); });
});

describe('สีกับรูปของสถานะ', () => {
  it('แดงเฉพาะเรื่องที่ห้ามปล่อยของออก', () => { expect(['pull', 'chg', 'dup', 'two'].every((k) => L.red({ k }))).toBe(true); expect(['data', 'size', 'addr', 'hold', 'diff'].some((k) => L.red({ k }))).toBe(false); });
  it('ทุกสถานะมีรูปของตัวเอง ไม่ใช้สีอย่างเดียว · โปรแกรมอ่านจอข้ามรูป', () => { const k = ['wait', 'lab', 'half', 'done', 'warn', 'stop', 'off', 'post', 'erp'], s = k.map(L.icon); expect(new Set(s).size).toBe(k.length); s.forEach((x) => { expect(x).toContain('aria-hidden="true"'); expect(x).not.toMatch(/undefined|#[0-9a-f]{3}/i); }); });
});

describe('หน้าออเดอร์แบบใหม่', () => {
  it('ของขึ้นก่อนจำนวน · เลขออเดอร์ขึ้นก่อน Tracking · ปุ่มเข้มมีได้ปุ่มเดียวต่อจอ', () => { expect(app).toContain('S1.pack('); expect(app).toContain('S1.look('); expect(app).toMatch(/solid/); expect(app).not.toMatch(/btn\([^)]*'pri'[^)]*'pri'/); });
  it('มือถือนิ้วกดได้ 44 · จอกว้างแผ่นรายละเอียดอยู่ข้างรายการ · โหมดมืดมีสีของตัวเอง', () => { expect(css).toContain('@media (min-width:1270px)'); expect(css).toMatch(/html\.tm-dark \.oo/); expect(css).toMatch(/44px/); });
});
