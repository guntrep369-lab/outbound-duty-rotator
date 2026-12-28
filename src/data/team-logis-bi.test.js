// ใบปะหน้า Business Idea: bi-read.js (ไฟล์ → ออเดอร์ กล่อง ขนาดกล่อง) · bi-docs.js (ป้าย ใบส่งมอบ) · เทมเพลต · ส่งต่อให้ยิงตรวจ (ข้อมูลสมมติทั้งหมด)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import vm from 'node:vm';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-read.js';
import '../../public/team/team-logo.js';
import '../../public/team/truck/truck-read.js';
import '../../public/team/truck/truck-docs.js';
import '../../public/team/logis/bi-read.js';
import '../../public/team/logis/bi-docs.js';
import '../../public/team/logis/bi-demo.js';

const dir = path.resolve(__dirname, '../../public/team/logis'), win = {}; vm.runInNewContext(fs.readFileSync(path.join(dir, '../../wms-phone.js'), 'utf8'), { window: win }); globalThis.WmsPhone = win.WmsPhone;
const B = globalThis.BiRead, P = globalThis.BiDocs, R = globalThis.ScanRead, C = globalThis.ScanCore, H = globalThis.BiDemo.HEAD, today = '2026-12-26';
const row = (o) => H.map((h) => (o[h] === undefined ? '' : o[h]));
const L = (so, name, qty, o) => row({ วันที่ส่ง: 46382, เลขออเดอร์: so, ชื่อผู้รับ: 'ลูกค้าตัวอย่าง', เบอร์โทร: '0800000001', ที่อยู่: '88/1 ถ.สมมติ', รหัสสินค้า: /ที่นอน/.test(name) ? 'BED9990000022' : 'FRE9990000039', ชื่อสินค้า: name, จำนวน: qty, ...o });
const read = (...rows) => B.read([H, ...rows], { today }), BED = 'ที่นอน A 6 ฟุต', PIL = 'แถม - หมอน B';
const first = (...rows) => { const u = read(...rows).orders[0]; return { u, p: B.pack(u) }; }, look = (p) => p.box.map((l, i) => l.map((x) => x.n + '×' + x.q).join('+') + '|' + p.z[i]);

describe('อ่านไฟล์', () => {
  it('ไฟล์ตัวอย่าง: 5 ออเดอร์ ยกเลิก 1 · เบอร์ที่ Excel ตัดศูนย์ทิ้งเติมให้ · ยอดเก็บเงินกับหมายเหตุอยู่ครบ', () => {
    const r = B.read(globalThis.BiDemo.sheet(today), { today }), u = r.orders[2]; expect(r.orders.map((x) => [x.so, x.st, x.L.length])).toEqual([['XX-70001', '', 1], ['XX-70002', '', 2], ['XX-70010', '', 4], ['XX-70011', '', 2], ['XX-70003', 'cancel', 1]]);
    expect([u.con, u.day, u.phones, u.cod, u.notes]).toEqual(['BI HRZ 2612260003', today, ['080-0000003'], 12900, ['โทรก่อนส่ง 1 วัน']]); expect([r.days, r.lost, r.other]).toEqual([[today], [], {}]);
  });
  it('tem เดิม: เอาแต่แถว Business Idea ขนส่งอื่นนับให้ดู ไม่มีที่อยู่ก็อ่านได้', () => {
    const T = ['วันที่ส่ง', 'SUP', 'Order', 'Tracking', 'ชื่อสินค้า', 'QTY'], r = B.read([T, [46382, 'BUSINESS IDEA', 'XX-1', '', 'ที่นอน A 6 ฟุต (BED9990000022)', 1], [46382, 'KEX', 'XX-2', 'KEX001', 'หมอน B (FRE9990000039)', 1]], { today });
    expect(r.orders.map((u) => [u.so, u.L[0].s, u.addr])).toEqual([['XX-1', 'BED9990000022', '']]); expect(r.other).toEqual({ KEX: 1 });
  });
  it('เลขออเดอร์ว่าง: เซลล์ผสาน = ออเดอร์เดิม · มีชื่อลูกค้าอีกคน = ไม่เดา บอกเลขแถว', () => {
    const r = read(L('XX-1', BED, 1), L('', PIL, 2, { ชื่อผู้รับ: '', เบอร์โทร: '', ที่อยู่: '' }), L('', PIL, 1, { ชื่อผู้รับ: 'อีกคน' })); expect(r.orders.map((u) => [u.so, u.L.length])).toEqual([['XX-1', 2]]); expect(r.lost).toEqual([4]);
  });
  it('ไฟล์ที่อยู่แยกมา จับคู่ด้วยเลขออเดอร์ เติมเฉพาะที่ขาด', () => {
    const w = B.read([['เลขออเดอร์', 'ชื่อผู้รับ', 'เบอร์โทร', 'ที่อยู่'], ['xx-1', 'ก', '0800000002', '88/2 ถ.สมมติ']], { today }); expect(w.only).toBe(true);
    const u = read(L('XX-1', BED, 1, { ชื่อผู้รับ: 'ข', เบอร์โทร: '', ที่อยู่: '' })).orders[0], v = B.fill(u, w.people); expect([v.cust, v.phones, v.addr]).toEqual(['ข', ['080-0000002'], '88/2 ถ.สมมติ']); expect(u.addr).toBe('');
  });
  it('ไฟล์ผิดบอกว่าผิดอะไร', () => {
    expect(B.read([['ก', 'ข', 'ค']], { today }).err).toContain('หาหัวตารางไม่เจอ'); expect(B.read([H], { today }).err).toContain('มีแต่หัวตาราง');
    expect(B.read([['ชื่อรถ', 'เลขออเดอร์', 'ชื่อสินค้า', 'ของแถม', 'ที่อยู่'], ['1', 'XX-1', BED, '', 'x']], { today }).err).toContain('เทมเพลตรถบริษัท'); expect(B.read([['ขนส่ง', 'เลขออเดอร์', 'ชื่อสินค้า'], ['KEX', 'XX-1', BED]], { today }).err).toContain('มีแต่ KEX 1 แถว');
  });
});

describe('แยกกล่องกับขนาดกล่อง', () => {
  it('ไฟล์ไม่บอกกล่อง: ที่นอนชิ้นละกล่อง ของแถมรวมกล่องเดียว ขนาดกล่องต่างกัน = คนละกล่อง', () => {
    const a = first(L('XX-1', BED, 2), L('XX-1', PIL, 4, { ขนาดกล่อง: 'กล่อง m' }), L('XX-1', 'แถม - ผ้านวม', 1)); expect(look(a.p)).toEqual([BED + '×1|', BED + '×1|', 'หมอน B×4+ผ้านวม×1|M']);
    const b = first(L('XX-1', PIL, 2, { ขนาดกล่อง: 'S' }), L('XX-1', 'แถม - ผ้านวม', 1, { ขนาดกล่อง: 'L' })); expect(look(b.p)).toEqual(['หมอน B×2|S', 'ผ้านวม×1|L']);
  });
  it('ไฟล์บอกกล่องที่ = ตามนั้น · บอกไม่ครบ เลขข้าม ขนาดไม่ตรงกัน = เตือน', () => {
    const a = first(L('XX-1', BED, 1, { กล่องที่: 1 }), L('XX-1', PIL, 2, { กล่องที่: '2/2', ขนาดกล่อง: 'M' })); expect([look(a.p), a.p.odd, a.p.gap]).toEqual([[BED + '×1|', 'หมอน B×2|M'], false, false]);
    expect(first(L('XX-1', BED, 1, { กล่องที่: 1 }), L('XX-1', PIL, 2)).p.odd).toBe(true); expect(first(L('XX-1', BED, 1, { กล่องที่: 1 }), L('XX-1', PIL, 2, { กล่องที่: 3 })).p.gap).toBe(true);
    expect(first(L('XX-1', PIL, 1, { กล่องที่: 1, ขนาดกล่อง: 'S' }), L('XX-1', 'แถม - ผ้านวม', 1, { กล่องที่: 1, ขนาดกล่อง: 'L' })).p.z2).toBe(true);
  });
  it('คนย้ายกล่อง แยกชิ้น แก้ขนาด · ย้ายจนกล่องว่าง กล่องนั้นหายและขนาดตามไป · ไฟล์ใหม่รายการเปลี่ยน = เริ่มใหม่', () => {
    const { u, p } = first(L('XX-1', BED, 1), L('XX-1', PIL, 2, { ขนาดกล่อง: 'M' })); let q = B.pack(u, B.move(u, p, 1, 1)); expect(look(q)).toEqual([BED + '×1+หมอน B×2|M']);
    q = B.pack(u, B.move(u, p, 1, 'each')); expect(look(q)).toEqual([BED + '×1|', 'หมอน B×2|M']); q = B.pack(u, B.move(u, q, 2, 3)); expect(look(q)).toEqual([BED + '×1|', 'หมอน B×1|M', 'หมอน B×1|']);
    const e = B.size(u, q, 3, 'กล่อง s'); expect(look(B.pack(u, e))[2]).toBe('หมอน B×1|S'); const v = first(L('XX-1', BED, 1), L('XX-1', PIL, 3)).u; expect(look(B.pack(v, e))).toEqual([BED + '×1|', 'หมอน B×3|']);
  });
  it('ต้องดูก่อน: บอกเป็นเลขออเดอร์ให้คัดลอกไปถาม · ไม่มีที่อยู่ทั้งไฟล์ = บอกให้วางอีกไฟล์ ไม่ใช่ขึ้นแดงทุกใบ', () => {
    const go = (...rows) => { const r = read(...rows); return B.issues(r.orders.map((u) => ({ u, p: B.pack(u) })), r.lost, r.orders.map((u) => u.con)); }, k = (l) => l.map((x) => x.k), no = { ชื่อผู้รับ: '', เบอร์โทร: '', ที่อยู่: '' };
    expect(go(L('XX-1', BED, 1))).toEqual([]); const l = go(L('XX-1', BED, 1), L('XX-2', PIL, '', { ที่อยู่: '', รหัสสินค้า: '' })); expect(k(l)).toEqual(['qty', 'addr', 'size', 'sku']); expect(l[0].l).toEqual(['XX-2']);
    expect(k(go(L('XX-1', BED, 1, no)))).toEqual(['who']); expect(k(go(L('XX-1', BED, 1), L('XX-1', PIL, 1, { ขนาดกล่อง: 'S', ชื่อผู้รับ: 'อีกคน' })))).toEqual(['two']);
    const c = (n) => L('XX-' + n, BED, 1, { เลขงาน: 'BI HRZ 261226000' + n }); expect(go(c(1), c(2), c(4))[0].l).toEqual(['BI HRZ 2612260003']);
  });
});

describe('ส่งเข้ายิงตรวจ', () => {
  it('ตารางที่ส่งต่อไม่มีชื่อ เบอร์ ที่อยู่ ยอดเงิน หมายเหตุ · อ่านกลับเป็นใบต่อกล่อง QR ตรงกับใบ ขนาดกล่องอยู่ในหมายเหตุ', () => {
    const r = B.read(globalThis.BiDemo.sheet(today), { today }), g = B.grid(r.orders.map((u) => ({ u, p: B.pack(u) }))); expect(JSON.stringify(g)).not.toMatch(/ลูกค้าตัวอย่าง|0800000|88\/|12900|โทรก่อนส่ง/);
    const s = R.read(g, { today, cars: ['Business Idea'] }), of = (so) => s.labels.filter((l) => l.code === so); expect(s.bad).toEqual([]); expect(of('XX-70010').map((l) => [l.id, l.items.length, l.note])).toEqual([['XX-70010', 1, ''], ['XX-70010#2', 1, ''], ['XX-70010#3', 3, 'ใส่กล่อง L']]);
    expect(of('XX-70003')[0].st).toBe('cancel'); expect(of('XX-70010').map((l, i) => l.id === B.id('XX-70010', i + 1))).toEqual([true, true, true]);
    const db = C.create({ products: {}, labels: s.labels, cartons: [] }); [1, 2, 3].forEach((n) => { const h = C.resolve(db, B.qr('XX-70010', n, 3)); expect([h.type, h.list.map((l) => l.id)]).toEqual(['label', [B.id('XX-70010', n)]]); }); expect(B.qr('XX-70001', 1, 1)).toBe('XX-70001');
  });
  it('โลจิสส่งเทมเพลตเข้าหน้าส่งไฟล์ตรง ๆ ก็ผ่าน ไม่ต้องมีช่องขนส่ง · ช่องข้อมูลลูกค้าไม่ถูกเก็บ', () => {
    const s = R.read(globalThis.BiDemo.sheet(today), { today, cars: ['KEX', 'Best', 'Business Idea'] }); expect(new Set(s.labels.map((l) => l.car))).toEqual(new Set(['Business Idea'])); expect(s.labels.find((l) => l.id === 'XX-70010').note).toContain('ใส่กล่อง L'); expect(JSON.stringify(s.labels)).not.toMatch(/ลูกค้าตัวอย่าง|0800000|88\/\d/);
  });
});

describe('หน้าตาใบ', () => {
  const r = B.read(globalThis.BiDemo.sheet(today), { today }), of = (so) => { const u = r.orders.find((x) => x.so === so); return { u, p: B.pack(u) }; }, lab = (so, n) => { const { u, p } = of(so); return P.label(u, p, n, { day: today, qr: (t) => '[QR ' + t + ']' }); };
  it('ป้าย: กล่องที่ ขนาดกล่อง ชื่อ เบอร์ ที่อยู่ รหัส ชื่อของ จำนวน · ยอดเก็บเงินพิมพ์ที่กล่อง 1 ใบเดียว', () => {
    const a = lab('XX-70010', 3); ['[QR XX-70010-B3]', '3<i>/3</i>', 'ใส่กล่อง</small><b>L</b>', '080-0000003', 'FRE9990000039', 'ออเดอร์นี้มี 3 กล่อง ต้องไปด้วยกัน', 'เก็บเงินที่กล่อง 1', 'โทรก่อนส่ง 1 วัน'].forEach((t) => expect(a).toContain(t)); expect(a).not.toContain('12,900');
    expect(a.indexOf('<th>SKU')).toBeLessThan(a.indexOf('<th>รายการ')); expect(a.indexOf('<th>รายการ')).toBeLessThan(a.indexOf('<th>จำนวน')); expect(lab('XX-70010', 1)).toContain('เก็บเงินปลายทาง <b>12,900</b> บาท');
    expect(lab('XX-70001', 1)).toContain('ออเดอร์นี้มีกล่องเดียว'); expect(lab('XX-70001', 1)).toContain('กล่องนี้คือ</small><b class="s">ที่นอน'); expect(lab('XX-70011', 1)).toContain('<div class="sz no"><small>ใส่กล่อง</small><b></b></div>');
  });
  it('ไฟล์ไม่มีเบอร์โทร ป้ายไม่พิมพ์บรรทัดโทร', () => { const { u, p } = of('XX-70001'), a = P.label({ ...u, phones: [] }, p, 1, { day: today }); expect(a).not.toMatch(/โทร|ไม่มีเบอร์/); expect(a).toContain('88/1 หมู่บ้านสมมติ'); });
  it('ใบส่งมอบ: รวมกล่องทั้งวัน ชนิดกล่องต่อออเดอร์ ที่เซ็นสองฝ่าย ไม่มีที่อยู่กับเบอร์ลูกค้า', () => {
    const l = ['XX-70001', 'XX-70002', 'XX-70010'].map(of), s = P.slip(l, { day: today }); expect(s).toContain('<strong>6 กล่อง</strong><em>3 ออเดอร์</em>'); expect(s).toContain('aria-label="HORIZON"'); expect(s).toContain('ผู้ส่ง บริษัท ฮอริซอน กรุ๊ป (ประเทศไทย) จำกัด'); expect(s).toContain('ที่นอน × 2 · กล่อง L × 1'); expect(s).toContain('ทะเบียนรถ'); expect(s).toContain('รับจริงกี่กล่อง'); expect(s).not.toMatch(/0800000|080-|88\//);
  });
  it('ตัวหนังสือจากไฟล์ไม่กลายเป็นคำสั่งของหน้า', () => { const { u, p } = first(L('XX-1', PIL + '<img src=x>', 1, { ชื่อผู้รับ: '<b>ก', ที่อยู่: '"><script>', ขนาดกล่อง: '<i>', หมายเหตุ: '<u>' })); expect(P.label(u, p, 1, { day: today }) + P.slip([{ u, p }], { day: today })).not.toMatch(/<img|<script|<b>ก|<u>/); });
});

describe('เทมเพลต Excel', () => {
  it('หัวตารางตรงกับที่ตัวอ่านรู้จักทุกช่อง และเป็นไฟล์เปล่า ไม่มีข้อมูลใคร', () => {
    const z = fs.readFileSync(path.join(dir, 'bi-template.xlsx')), get = (n) => { for (let i = z.lastIndexOf('PK\x01\x02'), at = z.readUInt32LE(z.lastIndexOf('PK\x05\x06') + 16); at <= i;) { const nl = z.readUInt16LE(at + 28), off = z.readUInt32LE(at + 42); if (z.toString('utf8', at + 46, at + 46 + nl) === n) { const s = off + 30 + z.readUInt16LE(off + 26) + z.readUInt16LE(off + 28), b = z.subarray(s, s + z.readUInt32LE(at + 20)); return (z.readUInt16LE(at + 10) ? zlib.inflateRawSync(b) : b).toString('utf8'); } at += 46 + nl + z.readUInt16LE(at + 30) + z.readUInt16LE(at + 32); } return ''; };
    const sheet = get('xl/worksheets/sheet1.xml'), rows = sheet.split('<row ').slice(1), cells = (r) => [...r.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]);
    expect(sheet).toContain('<formula1>"' + globalThis.ScanCore.CARTONS.join(',') + '"</formula1>'); expect(get('xl/workbook.xml')).toContain('Business Idea'); expect(cells(rows[0])).toEqual(H); expect(rows.length).toBeGreaterThan(500); expect(rows.slice(1).join('')).not.toMatch(/<v>|<t[ >]/);
    expect(B.read([H, L('XX-1', PIL, 1, { ขนาดกล่อง: 'M', กล่องที่: 1 })], { today }).orders[0].L[0]).toMatchObject({ b: 1, z: 'M', q: 1 });
  });
});
