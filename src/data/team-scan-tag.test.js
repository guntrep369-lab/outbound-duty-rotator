/** public/team/scan/scan-tag.js — ใบปะหน้า Best รวมรายการของ · ข้อความบนใบ เลข ชื่อ แต่งขึ้นทั้งหมด วางตำแหน่งเหมือนใบจริง */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
await import('../../public/team/scan/scan-core.js'); await import('../../public/team/scan/scan-tag.js');

const C = globalThis.ScanCore, T = globalThis.ScanTag, DAY = '2026-12-26';
/** ใบเดียวบนกระดาษ: u = ขนาดต่อ 1px ของเว็บ Best (A4 = 0.975 · กระดาษอื่นไม่เท่ากัน) ox, oy = เยื้องจากมุม */
const paper = (code, { u = 0.975, ox = 0, oy = 0, sku = 'BED9990000022', mark = 'www.best-inc.co.th' } = {}) => [
  [mark, 3.766, 54, 12, 100], ['DR1', 344, 36, 15, 28], ['VIP-X999-000-001', 22, 97, 30, 300], ['ชื่อ ตัวอย่าง', 46, 130, 13, 80], ['0800000000', 140, 130, 13, 70], [code, 146, 315, 12, 90],
  ['เลขรหัสพัสดุ: 90000000-0000001-1', 8, 336, 12, 180], ['สินค้า: ที่นอน ตัวอย่าง;sku:' + sku.slice(0, 5), 8, 352, 12, 290], [sku.slice(5) + '[null]|แถม-หมอน', 8, 371, 12, 120], ['เซ็นชื่อผู้รับ:', 8, 402, 12, 60],
].map(([s, x, y, h, w]) => ({ s, x: ox + x * u, y: oy + y * u, w: w * u, h: h * u }));
const read = (t, w = 595, h = 842, has) => T.read(t, w, h, has);
const L = (code, o) => ({ id: code, code, so: 'XX-' + code.slice(-4), car: 'Best', day: DAY, items: [{ s: 'BED9990000022', q: 1 }], ...o });
const make = (l) => C.create({ products: { BED9990000022: { n: 'ที่นอน ตัวอย่าง 6 ฟุต' } }, labels: l });
const code = (n) => '99000000010' + String(n).padStart(3, '0');

describe('อ่านหน้าใบของ Best', () => {
  it('ได้เลข Tracking จากหน้านั้น ไม่หยิบเบอร์โทรหรือเลขรหัสพัสดุ · รหัสสินค้าที่ตัดขึ้นบรรทัดใหม่ต่อให้ครบ', () => {
    const r = read(paper(code(1))); expect(r.code).toBe(code(1)); expect(r.sku).toEqual(['BED9990000022']); expect(r.top).toBe('DR1'); expect(r.u).toBeCloseTo(0.975, 3); expect(r.x).toBeCloseTo(0, 1); expect(r.right).toBeCloseTo(372.6, 0); expect(r.cut).toBeCloseTo(398, 0);
  });
  it('กระดาษคนละขนาด หรือใบวางเยื้องจากมุม ก็ตัดตรงขอบใบเหมือนกัน', () => {
    [{ u: 0.742, w: 283.5, h: 425 }, { u: 0.585, ox: 60, oy: 40, w: 595, h: 842 }].forEach((o) => { const r = read(paper(code(2), o), o.w, o.h); expect(r.code).toBe(code(2)); expect((r.right - r.x) / o.u).toBeCloseTo(382.2, 0); expect((r.cut - r.y) / o.u).toBeCloseTo(408.2, 0); });
  });
  it('หน้าที่ใช้ไม่ได้บอกเหตุผล ไม่เดา', () => {
    expect(read([]).bad).toContain('เป็นรูป'); expect(read(paper(code(1), { mark: 'www.example.com' })).bad).toContain('ไม่ใช่ใบปะหน้าของ Best');
    expect(read(paper(code(1)).concat(paper(code(2), { ox: 0, oy: 420 }))).bad).toContain('หลายใบ'); expect(read(paper(code(1)).concat([{ s: code(9), x: 10, y: 380, w: 80, h: 12 }])).bad).toContain('มากกว่า 1 เลข'); expect(read(paper('ไม่มีเลข')).bad).toContain('ไม่เจอ');
  });
  it('เลขแบบอื่นใช้ได้เฉพาะที่ตรงกับใบในระบบ', () => { expect(read(paper('BXTEST000123')).bad).toContain('ไม่เจอ'); expect(read(paper('BXTEST000123'), 595, 842, (c) => c === 'BXTEST000123').code).toBe('BXTEST000123'); });
});

describe('จับคู่กับใบในระบบ', () => {
  const db = make([L(code(1)), L(code(2), { st: 'done' }), L(code(3), { st: 'cancel' }), L(code(4), { st: 'post' }), L(code(5), { st: 'hold', why: 'ของหมด' }), L(code(6)), L(code(7), { day: '2026-12-28' }), L(code(8)), L('TEST0001', { car: 'KEX' })]);
  const p = (n, o) => Object.assign({ n, code: code(n), sku: ['BED9990000022'] }, o), m = (l, pr) => T.match(l, db, pr || {}, DAY);
  it('พิมพ์ให้เฉพาะใบที่ยังต้องส่ง · ยกเลิก เลื่อน ไม่มีในระบบ ซ้ำ ตรวจไปแล้ว ไม่ติ๊กให้', () => {
    const r = m([p(1), p(2), p(3), p(4), p(5), p(1), p(99), { n: 9, bad: 'หน้านี้เป็นรูป' }]).rows;
    expect(r.map((x) => x.k + (x.on ? '*' : ''))).toEqual(['ok*', 'done', 'cancel', 'post', 'hold*', 'dup', 'none', 'bad']);
  });
  it('รหัสที่ Best พิมพ์ไม่อยู่ในออเดอร์ = ไม่ติ๊ก ให้คนดูก่อน · Best ไม่ได้พิมพ์รหัสไว้ ก็ไม่ห้าม', () => {
    expect(m([p(1, { sku: ['BED9990000015'] })]).rows[0]).toMatchObject({ k: 'diff', on: false }); expect(m([p(1, { sku: [] })]).rows[0]).toMatchObject({ k: 'ok', on: true }); expect(m([p(3, { sku: ['BED9990000015'] })]).rows[0].k).toBe('cancel');
  });
  it('พิมพ์แล้วไม่ติ๊กซ้ำ · บอกใบ Best ของวันนี้ที่ยังไม่มีใน PDF ไม่นับใบวันหน้า ใบจบแล้ว ใบขนส่งอื่น', () => {
    const r = m([p(1), p(6)], { [code(1)]: 1 }); expect(r.rows.map((x) => x.on)).toEqual([false, true]); expect(r.miss.map((u) => u.code)).toEqual([code(5), code(8)]); expect(m([p(1)], { [code(6)]: 1 }).miss.map((u) => u.code)).toEqual([code(5), code(8)]);
  });
});

describe('จัดตาราง', () => {
  const it1 = (n, long) => Array.from({ length: n }, (_, i) => ({ s: 'S' + i, n: long ? 'ยาว' : 'สั้น', q: 1 })), cnt = (t) => (t === 'ยาว' ? 2 : 1), P = (n, long) => T.plan(it1(n, long), 41, 109, cnt), sum = (a) => a.reduce((x, y) => x + y, 0);
  it('ของน้อยแถวสูง ของมากบีบลง · 7 รายการยังอยู่แผ่นเดียว มากกว่านั้นขึ้นแผ่น 2', () => {
    expect(P(1)[0].h[0]).toBeCloseTo(12, 1); expect(P(6)[0].h[0]).toBeCloseTo((41 - 5.95) / 6, 1); expect(P(7).length).toBe(1); expect(P(9).length).toBe(2); expect(P(5, true).length).toBe(1); expect(P(8, true).length).toBe(2);
  });
  it('ทุกจำนวน: ของครบไม่หายไม่ซ้ำ ไม่ล้นแผ่น แถวไม่เตี้ยกว่าที่อ่านออก แผ่นก่อนหน้าบอกจำนวนที่เหลือตรง', () => {
    for (let n = 1; n <= 80; n++) [false, true].forEach((long) => {
      const items = it1(n, long), S = T.plan(items, 41, 109, cnt); expect(S.flatMap((x) => x.items)).toEqual(items);
      S.forEach((x, i) => { const last = i === S.length - 1; expect(x.items.length).toBeGreaterThan(0); expect(sum(x.h) + 5.95 + (last ? 0 : 5.4)).toBeLessThanOrEqual((i ? 109 : 41) + 0.01); expect(Math.min(...x.h)).toBeGreaterThanOrEqual(4.39); expect(x.more).toBe(sum(S.slice(i + 1).map((z) => z.items.length))); expect(last).toBe(!x.more); });
    });
  });
  it('ชื่อยาวขึ้นบรรทัดใหม่ตามคำ ตัวท้ายไม่หาย · คำเดียวยาวเกินช่องตัดกลางคำ · เกินบรรทัดที่ให้ลงท้าย …', () => {
    const wd = (s) => s.length, t = 'ผ้านวม 6FT Sample Duvet Cloudy Gray สีเทาเข้ม', w = T.wrap(t, 24, wd); expect(w.length).toBe(2); expect(w.join(' ').replace(/\s/g, '')).toBe(t.replace(/\s/g, '')); w.forEach((l) => expect(l.length).toBeLessThanOrEqual(24));
    expect(T.wrap('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 10, wd)).toEqual(['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ']); const z = T.wrap(t, 12, wd, 2); expect(z.length).toBe(2); expect(z[1].endsWith('…')).toBe(true); expect(z[1].length).toBeLessThanOrEqual(12); expect(T.wrap('', 10, wd)).toEqual(['']);
  });
});

describe('ความปลอดภัยของข้อมูลลูกค้า', () => {
  const dir = path.resolve(__dirname, '../../public/team/scan'), rd = (f) => fs.readFileSync(path.join(dir, f), 'utf8'), a = rd('scan-tag.js'), b = rd('scan-tagtab.js');
  it('ตัวไฟล์ PDF ไม่ถูกส่งออกและไม่ถูกเก็บลงเครื่อง จำเฉพาะเลขที่พิมพ์แล้ว · ตัวอ่านอยู่ในเว็บเราเอง ไม่โหลดจากเว็บอื่น', () => {
    expect(a + b).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|A\.y\.run|api\.|https?:/); expect(b.match(/box\.set\([^)]*\)/g)).toEqual(["box.set('tags', printed)"]);
    ['pdf.min.js', 'pdf.worker.min.js', 'pdf-lib.min.js'].forEach((f) => { expect(a).toContain("at('" + f + "')"); expect(fs.existsSync(path.join(dir, 'lib', f)), f).toBe(true); });
  });
  it('แผ่น 2 ไม่มีบาร์โค้ด · เลือกทั้งหมดไม่ลากใบที่ของไม่ตรงมาด้วย', () => { expect(a).not.toMatch(/ScanKey|code128/); expect(b).toContain("(r.k === 'ok' || r.k === 'hold') && !printed[r.code]"); });
});
