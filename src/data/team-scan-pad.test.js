/** public/team/scan/scan-pad.js + ScanCore.tailItem / tailLabel — ยิงไม่ติด: พิมพ์ 4 ตัวท้ายแทนการยิง */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-view.js';

const C = globalThis.ScanCore, V = globalThis.ScanView, read = (f) => readFileSync('public/team/scan/' + f, 'utf8'), pad = read('scan-pad.js'), app = read('scan-app.js');
const P = { FRE9990000039: { n: 'หมอน' }, FRE9990000053: { n: 'ผ้ารอง 5', bars: ['2000000007788'] }, LNO9990000039: { n: 'อื่น 1' }, NOZ9990000039: { n: 'อื่น 2' }, BED9990000015: { n: 'ที่นอน' }, 'NOSKU-A0053': { n: 'ถุง' } };
const lab = (id, it, o) => ({ id, code: id, so: 'SO-' + id.slice(-4), car: 'KEX', day: '2026-12-28', items: it.map(([s, q]) => ({ s, q })), ...o });
let t = Date.parse('2026-12-28T03:00:00Z');
function mk(more, labels) {
  const db = C.create({ products: { ...P, ...more }, cartons: ['S'], labels: labels || [lab('TEST0001001', [['FRE9990000039', 2], ['FRE9990000053', 1], ['NOSKU-A0053', 1]]), lab('TEST0002001', [['BED9990000015', 1]]), lab('TEST0001003', [['BED9990000015', 1]], { st: 'cancel' })] }), st = C.station('a', 'PDA 1');
  const scan = (...c) => { let r; c.forEach((k) => { r = C.scan(db, st, k, t += 1000); }); return r; }, type = (k) => { st.typed = true; try { return scan(k); } finally { st.typed = false; } };
  return { db, st, scan, type, item: (d) => C.tailItem(db, st, d), label: (d) => C.tailLabel(db, st, d), ev: (n) => db.ev.slice(-n).map((e) => [e.k, e.s, (e.x || {}).typed || 0]) };
}

describe('หาของจาก 4 ตัวท้าย', () => {
  it('ตัวเดียวแน่ → one · ของที่มีจริงแต่ไม่ใช่ของใบนี้ → bad · ไม่มีเลย → none · พิมพ์ไม่ครบ 4 ไม่เดา', () => {
    const x = mk(); x.scan('TEST0001001'); expect(x.item('0053')).toEqual({ k: 'one', sku: 'FRE9990000053' }); expect(x.item('0015')).toEqual({ k: 'bad' }); expect(x.item('8888')).toEqual({ k: 'none' }); expect(x.item('053')).toEqual({ k: 'none' });
  });
  it('ท้ายซ้ำกับสินค้าอื่น ไม่เดาให้ ต้องเลือกตัวหน้าที่เห็นบนป้าย เรียงตามตัวอักษร', () => {
    const x = mk(); x.scan('TEST0001001'); const r = x.item('0039'); expect(r.k).toBe('ask'); expect(r.list).toEqual([{ sku: 'FRE9990000039', t: 'FRE' }, { sku: 'LNO9990000039', t: 'LNO' }, { sku: 'NOZ9990000039', t: 'NOZ' }]);
  });
  it('ตัวหน้าก็ซ้ำ โชว์ทั้งรหัส · ท้ายซ้ำเยอะเหลือ 5 ปุ่ม ตัวที่ถูกอยู่ในนั้นเสมอ ตัวที่วันนี้มีงานมาก่อน', () => {
    const more = { FRE1110000039: { n: 'รุ่นเก่า' } }; 'ABCDEFGH'.split('').forEach((c) => { more['A' + c + 'X9990000039'] = { n: c }; }); const x = mk(more); x.scan('TEST0001001'); C.byId(x.db, 'TEST0002001').items.push({ s: 'NOZ9990000039', q: 1 });
    const l = x.item('0039').list; expect(l).toHaveLength(5); expect(l.map((i) => i.sku)).toEqual(expect.arrayContaining(['FRE9990000039', 'NOZ9990000039']));
    const y = mk({ FRE1110000039: { n: 'รุ่นเก่า' } }); y.scan('TEST0001001'); expect(y.item('0039').list.filter((i) => i.t.startsWith('FRE')).map((i) => i.t)).toEqual(['FRE1110000039', 'FRE9990000039']);
  });
  it('เลขบาร์โค้ดบนของที่ผูกไว้ก็ใช้ได้ · ของพิเศษที่ไม่มีบาร์โค้ดไม่ขึ้น', () => {
    const x = mk(); x.scan('TEST0001001'); expect(x.item('7788')).toEqual({ k: 'one', sku: 'FRE9990000053' }); expect(JSON.stringify(x.item('0053'))).not.toContain('NOSKU');
  });
  it('ยังไม่เปิดใบ ดูจากทุกใบที่รอ ไม่นับใบยกเลิก · แยกช่องดูเฉพาะใบในช่อง', () => {
    const x = mk(); expect(x.item('0015').k).toBe('one'); C.byId(x.db, 'TEST0002001').st = 'cancel'; expect(x.item('0015').k).toBe('bad');
    const y = mk(); C.mode(y.db, y.st, 'wall', t); y.scan('TEST0001001'); expect([y.item('0053').k, y.item('0015').k]).toEqual(['one', 'bad']);
  });
});

describe('หาใบจาก 4 ตัวท้าย', () => {
  it('เทียบทั้งเลขบนใบและเลขออเดอร์ · ใบที่ทำได้มาก่อน · ใบยกเลิกก็เจอ เปิดแล้วจอแดงตามปกติ', () => {
    const x = mk(); expect(x.label('2001').map((l) => l.code)).toEqual(['TEST0002001']); expect(x.label('1003')[0].u.st).toBe('cancel'); expect(x.label('9999')).toEqual([]); expect(x.type('TEST0001003').view.k).toBe('bad');
    const y = mk({}, [lab('AA0000001234', [['BED9990000015', 1]], { st: 'cancel' }), lab('BB0000001234', [['BED9990000015', 1]]), lab('CC0000005678', [['BED9990000015', 1]], { so: 'XX-01234' })]); expect(y.label('1234').map((l) => l.code)).toEqual(['BB0000001234', 'CC0000005678', 'AA0000001234']);
  });
  it('เลขเดียวหลายใบขึ้นแถวเดียว บอกจำนวนใบ · หยิบของมาก่อน ใบที่ตรงกับของในมืออยู่บนสุด', () => {
    const two = (id, it, o) => lab(id, it, { code: 'XX-71234', so: 'XX-71234', car: 'รถบริษัท', ...o }), x = mk({}, [two('XX-71234#1', [['BED9990000015', 1]]), two('XX-71234#2', [['FRE9990000039', 1]]), lab('ZZ0000001234', [['FRE9990000053', 1]])]);
    expect(x.label('1234').map((l) => [l.code, l.n])).toEqual([['XX-71234', 2], ['ZZ0000001234', 1]]); x.scan('FRE9990000053'); expect(x.label('1234')[0].code).toBe('ZZ0000001234');
  });
});

describe('พิมพ์แล้วนับเหมือนยิงจริง และจดไว้', () => {
  it('นับ 1 ชิ้น ครบแล้วพิมพ์อีก = เกินจำนวน · ชิ้นที่ยิงจริงไม่ติดป้ายพิมพ์', () => {
    const x = mk(); x.type('TEST0001001'); x.type('FRE9990000039'); x.scan('FRE9990000039'); expect(x.ev(3)).toEqual([['open', undefined, 1], ['ok', 'FRE9990000039', 1], ['ok', 'FRE9990000039', 0]]); expect(x.type('FRE9990000039').view.k).toBe('bad'); expect(x.ev(1)[0][0]).toBe('over');
  });
  it('ของก่อนใบ: พิมพ์ชิ้นหนึ่ง ยิงอีกชิ้น แล้วยิงใบ จดตามจริงทีละชิ้น', () => {
    const x = mk(); x.type('FRE9990000053'); x.scan('FRE9990000039', 'TEST0001001'); expect(x.ev(3)).toEqual([['open', undefined, 0], ['ok', 'FRE9990000053', 1], ['ok', 'FRE9990000039', 0]]);
    const y = mk(); y.scan('FRE9990000053'); y.type('FRE9990000039'); y.scan('TEST0001001'); expect(y.ev(2)).toEqual([['ok', 'FRE9990000053', 0], ['ok', 'FRE9990000039', 1]]);
  });
  it('แยกช่อง: พิมพ์ของแล้วยิงป้ายช่อง ยังจดว่าพิมพ์ พร้อมเลขช่อง · ชิ้นต่อไปที่ยิงจริงไม่ติดมาด้วย', () => {
    const x = mk(); C.mode(x.db, x.st, 'wall', t); x.scan('TEST0001001'); x.type('FRE9990000053'); x.scan('SLOT-01'); expect(x.db.ev[x.db.ev.length - 1].x).toEqual({ slot: 1, typed: 1 }); x.scan('FRE9990000039', 'SLOT-01'); expect(x.db.ev[x.db.ev.length - 1].x).toEqual({ slot: 1 });
  });
  it('ประวัติใบบอกหัวหน้าว่าพิมพ์เลข', () => { expect(read('scan-head.js')).toMatch(/typed \? ' \(พิมพ์เลข\)'/); });
});

describe('ปุ่ม ยิงไม่ติด', () => {
  const has = (h) => /data-act="miss"/.test(h), pri = (h) => /btn big pri" data-act="miss"/.test(h), draw = (x, o) => V.stage(x.db, x.st, o || { role: 'staff' });
  it('อยู่ทุกจอที่ยิงได้ · จอแดงไม่มี · เหลือแต่ของพิเศษไม่มี', () => {
    const x = mk(); expect(has(draw(x))).toBe(true); x.scan('TEST0001001'); expect(has(draw(x))).toBe(true); x.scan('BED9990000015'); expect(has(draw(x))).toBe(false); x.scan('CMD-GO', 'FRE9990000039', 'FRE9990000039', 'FRE9990000053'); expect(C.tail(C.cur(x.db, x.st)).length).toBe(1); expect(has(draw(x))).toBe(false);
    const y = mk(); y.scan('FRE9990000039'); expect(has(draw(y))).toBe(true);
  });
  it('อ่านไม่ครบ / อ่านติดกัน / ไม่รู้จัก ปุ่มเด่นขึ้นมา · หัวหน้าเจอบาร์ไม่รู้จัก ปุ่มเด่นคือจับคู่', () => {
    const x = mk(); x.scan('TEST0001001'); expect(pri(draw(x))).toBe(false); x.scan('FRE99900000'); expect(pri(draw(x))).toBe(true); expect(draw(x)).not.toContain('data-act="redo"'); x.scan('8859999999999'); expect(pri(draw(x))).toBe(true); expect(pri(draw(x, { role: 'head' }))).toBe(false); x.scan('FRE9990000039'); expect(pri(draw(x))).toBe(false);
  });
});

describe('แป้นพิมพ์', () => {
  it('ไม่มีช่องพิมพ์ แป้น Android จึงไม่เด้งมาบัง และยิงติดเมื่อไรก็ยิงต่อได้เลย', () => { expect(pad).not.toMatch(/<input|data-typed/); expect(app).toContain('if (pad.eat(code) || sheet.look(code)) return; if (!pad.on() && '); });
  it('ป้ายอ่านไม่ออก = พักใบไว้ ไม่มีทางนับผ่าน · เหตุผลเดียวกับในกล่องพักใบ', () => { const w = /data-why="([^"]+)"/.exec(pad)[1]; expect(/WHY = \[([^\]]+)\]/.exec(app)[1]).toContain("'" + w + "'"); expect(pad).not.toContain('C.emit'); expect(pad.match(/A\.typed\(/g)).toHaveLength(1); });
  it('รหัสกับชื่อจากไฟล์ไม่กลายเป็นโค้ดหน้าเว็บ', () => { expect(pad).toContain('data-v="\' + esc(v)'); expect(pad).toContain('esc(V.nm(A.db, got.sku))'); expect(pad).toContain('btn(\'go\', x.sku, esc(x.t))'); });
});
