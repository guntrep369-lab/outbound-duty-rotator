/**
 * public/team/team-chart.js — กราฟ SVG ของแอปทีม (ไม่ใช้ไลบรารีนอก)
 * ฟังก์ชันวาดคืนข้อความ SVG — เทสต์ได้ตรง ๆ และใช้ทำรูปส่ง LINE ได้
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const win = {};
new Function('window', read('team/team-chart.js'))(win);
const C = win.TeamChart;
const count = (s, re) => (s.match(re) || []).length;

const days = (n, f) => Array.from({ length: n }, (_, i) => Object.assign({ key: '2026-12-' + String(i + 1).padStart(2, '0'), label: String(i + 1) }, f(i)));

describe('bars — แท่งรายวัน', () => {
  const data = days(10, (i) => ({ v: i === 3 ? null : 100 + i * 10, prev: 90 + i * 5, late: i === 5, anom: i === 7, note: i === 2 }));
  const svg = C.bars({ w: 600, h: 200, data, avg: 140, prev: true, label: 'ออเดอร์ <ทดสอบ>' });
  it('ที่กดได้ครบทุกวัน (รวมวันไม่มีข้อมูล) ใหญ่กว่าแท่ง · ไม่มี NaN', () => {
    expect(count(svg, /class="tc-hit"/g)).toBe(10);
    expect(svg).not.toMatch(/NaN|undefined/);
    expect(svg).toContain('data-n="10"');
  });
  it('ขีดเลิกเกิน / วงผิดปกติ / ธงโน้ต / เส้นประเดือนก่อน / เส้นเฉลี่ย', () => {
    expect(count(svg, /height="3" rx="1"/g)).toBe(1);
    expect(count(svg, /<circle/g)).toBe(1);
    expect(svg).toContain('l7 3-7 3');
    expect(svg).toContain('stroke-dasharray="3 3"');
    expect(svg).toContain('เฉลี่ย 140');
    expect(svg).toContain('paint-order="stroke"');
  });
  it('ชื่อกราฟ escape แล้ว (ไม่มีแท็กหลุด)', () => {
    expect(svg).toContain('aria-label="ออเดอร์ &lt;ทดสอบ&gt;"');
  });
  it('เลือกวัน = กรอบ · เลือกช่วง = แถบ + วันนอกช่วงจาง · ไฮไลต์วันตามข้อสังเกต', () => {
    const sel = C.bars({ w: 600, data, sel: 2 });
    expect(sel).toContain('stroke-width="1.5" rx="3"');
    const rg = C.bars({ w: 600, data, range: [1, 4] });
    expect(rg).toContain('fill-opacity="0.1"');
    expect(count(rg, /fill-opacity="0.3"/g)).toBeGreaterThan(0);
    const hl = C.bars({ w: 600, data, hl: ['2026-12-01'] });
    expect(count(hl, /<path d="M[^"]+Z" fill="#257de0"\/>/g)).toBe(1);
  });
  it('ไม่มีข้อมูลเลยก็วาดได้', () => {
    expect(C.bars({ w: 300, data: [] })).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});

describe('lines — เลิกงานเทียบเวลาเลิกกะ', () => {
  const svg = C.lines({ w: 400, n: 5, labels: ['1', '2', '3', '4', '5'], zeroLabel: 'เวลาเลิกกะ', label: 'x',
    series: [{ name: 'กะเช้า', short: 'เช้า', color: '#257de0', pts: [-10, 5, null, 20, 10] }, { name: 'กะบ่าย', short: 'บ่าย', color: '#f47230', pts: [0, 30, 15, null, 11] }] });
  it('จุดเฉพาะวันที่มีค่า · เส้นขาดตรงวันไม่มี · ป้ายท้ายเส้น', () => {
    expect(count(svg, /<circle/g)).toBe(8);
    expect(svg).toContain('>เช้า</text>');
    expect(svg).toContain('>บ่าย</text>');
    expect(svg).toContain('เวลาเลิกกะ');
    expect(svg).not.toMatch(/NaN/);
  });
  it('ป้ายท้ายเส้นจบใกล้กัน ดันห่างกันไม่ซ้อน', () => {
    const y = (n) => +svg.match(new RegExp('y="([\\d.]+)"[^>]*>' + n + '</text>'))[1];
    expect(Math.abs(y('เช้า') - y('บ่าย'))).toBeGreaterThanOrEqual(12);
  });
});

describe('trend — ส่งถูกย้อนหลัง + เส้นเป้า', () => {
  const svg = C.trend({ w: 340, h: 190, vals: [null, 99.8, 99.99], labels: ['ต.ค.', 'พ.ย.', 'ธ.ค.'], targets: [{ v: 99.5, label: 'เงิน' }, { v: 99.9, label: 'ทอง' }], min: 99, max: 100, dp: 2, unit: '%', sel: 2 });
  it('เส้นเป้า 2 เส้น · ค่าล่าสุดทศนิยม 2 ตำแหน่ง (99.99 ไม่ปัดเป็น 100)', () => {
    expect(svg).toContain('>เงิน</text>');
    expect(svg).toContain('>ทอง</text>');
    expect(svg).toContain('>99.99%</text>');
    expect(count(svg, /class="tc-hit"/g)).toBe(3);
  });
  it('ค่าชิดขอบบน — ป้ายย้ายไปใต้จุด ไม่ตกขอบ', () => {
    const y = +svg.match(/y="([\d.]+)"[^>]*>99\.99%<\/text>/)[1];
    expect(y).toBeGreaterThan(14);
  });
});

describe('hbars — ปัญหามากสุดก่อน', () => {
  it('ที่กดมี id ของสาเหตุ (escape แล้ว) · เลือกอันหนึ่ง อันอื่นจาง', () => {
    const svg = C.hbars({ w: 340, items: [{ id: 'out', label: 'หมด', n: 4, pct: 67 }, { id: 'a"b', label: 'อื่น', n: 2, pct: 33 }], sel: 'out' });
    expect(svg).toContain('data-id="out"');
    expect(svg).toContain('data-id="a&quot;b"');
    expect(svg).toContain('4 · 67%');
    expect(count(svg, /fill-opacity="0.3"/g)).toBe(1);
  });
  it('ไม่มีรายการ — ข้อความบอก', () => {
    expect(C.hbars({ items: [], empty: 'ไม่มีส่งผิด' })).toContain('ไม่มีส่งผิด');
  });
});

describe('สีกับแกน', () => {
  it('ขอบบนของแกนเป็นเลขกลม ๆ', () => {
    expect([C.nice(0), C.nice(7), C.nice(13), C.nice(240), C.nice(1650 * 1.05)]).toEqual([1, 10, 20, 250, 2000]);
  });
  it('โหมดมืดมีสีของตัวเอง — ชุดสีลำดับเดิม ฟ้าก่อนส้ม', () => {
    const l = C.theme(false), d = C.theme(true);
    expect([l.s1, l.s2]).toEqual(['#257de0', '#f47230']);
    expect([d.s1, d.s2]).toEqual(['#338ced', '#e76624']);
    expect(d.bg).not.toBe(l.bg);
  });
  it('ไม่มี DOM (เทสต์ / เครื่องเก่า) — ทำรูปคืน null ไม่พัง', async () => {
    expect(await C.image('<svg/>')).toBe(null);
  });
});
