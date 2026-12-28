/**
 * รูปสินค้า (team_v41_pics) ฝั่งหน้าเว็บ: เก็บไว้ในเครื่อง ไม่มีเน็ตก็ขึ้น · ชุดรูป · จอแดงขีดคำที่ต่าง · ฐานข้อมูลอยู่ใน team-items-db.test.js
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-db.js';
import '../../public/team/scan/scan-sync.js';
import '../../public/team/scan/scan-pic.js';
import '../../public/team/scan/scan-view.js';
import '../../public/team/items/item-pic.js';

const C = globalThis.ScanCore, P = globalThis.ScanPic, V = globalThis.ScanView, I = globalThis.ItemPic, B = globalThis.ScanBox;
const img = (k) => 'data:image/webp;base64,' + btoa(('รูป' + k).split('').map((c) => String.fromCharCode(c.charCodeAt(0) % 200)).join('') + 'x'.repeat(100)), hex = (k) => String(k).padStart(20, 'a');
const N = { M5: 'ที่นอน 5FT รุ่น Alpha Evo Mattress', M6: 'ที่นอน 6FT รุ่น Alpha Evo Mattress', B5: 'ที่นอน 5FT รุ่น Alpha Basics Evo Mattress', PIL: 'หมอน นุ่ม', DUV: 'ผ้านวม อุ่น 5 ฟุต' };
const mk = (items, pic) => C.create({ products: Object.fromEntries(Object.entries(N).map(([s, n]) => [s, { n, pic: (pic || {})[s] || '' }])), labels: [{ id: 'K1', so: 'S1', car: 'KEX', items: Object.entries(items).map(([s, q]) => ({ s, q })) }] });
const world = (o) => { const w = { asked: [], off: false, n: 0, box: B.mem(), ...o }; w.api = { pics: async (l) => { if (w.off) throw new Error('Failed to fetch'); w.asked.push(l); return Object.fromEntries(l.filter((id) => w.have[id]).map((id) => [id, w.have[id]])); } }; w.open = (db) => P.open({ api: w.api, box: w.box, db, change: () => { w.n++; } }); return w; };

describe('รูปในเครื่อง', () => {
  it('โหลดของในใบก่อน ครั้งละ 20 · โหลดแล้วไม่ถามซ้ำ · รูปที่ฐานไม่มีไม่พัง', async () => {
    const pr = {}; for (let k = 0; k < 45; k++) pr['X' + k] = { n: 'ของ ' + k, pic: hex(100 + k) }; const have = Object.fromEntries(Object.values(pr).map((p, k) => [p.pic, img('a' + k)])); delete have[hex(144)];
    const db = C.create({ products: pr, labels: [{ id: 'K1', items: [{ s: 'X30', q: 1 }] }] }), w = world({ have }), a = w.open(db); await a.load();
    expect(w.asked.map((l) => l.length)).toEqual([20, 20, 5]); expect(w.asked[0][0]).toBe(hex(130)); expect(a.st()).toEqual({ want: 45, have: 44 }); expect(a.url(hex(144))).toBe(''); expect(a.url(hex(130))).toMatch(/^blob:/);
    w.asked = []; await a.load(); expect(w.asked).toEqual([[hex(144)]]);      // ตัวที่ยังขาดเท่านั้น
  });
  it('เน็ตหลุด: รูปที่เคยโหลดขึ้นจากในเครื่อง · รูปที่ไม่มีใครใช้แล้วลบทิ้ง · เน็ตมาแล้วโหลดต่อ', async () => {
    const w = world({ have: { [hex('b1')]: img('b1'), [hex('b2')]: img('b2'), [hex('b3')]: img('b3') } }), db = mk({ PIL: 1 }, { PIL: hex('b1'), DUV: hex('b2') }); await w.open(db).load();
    expect(await w.box.get('p:' + hex('b1'))).toBe(img('b1')); w.off = true;
    const db2 = mk({ PIL: 1 }, { PIL: hex('b1'), M5: hex('b3') }), b = w.open(db2); await b.load(); expect(b.url(hex('b1'))).toMatch(/^blob:/); expect(b.url(hex('b3'))).toBe(''); expect(await b.data(hex('b1'))).toBe(img('b1'));
    w.off = false; await b.load(); expect(b.url(hex('b3'))).toMatch(/^blob:/); expect(await w.box.get('p:' + hex('b2'))).toBeFalsy(); expect(await w.box.get('p:' + hex('b3'))).toBe(img('b3'));
  });
  it('มีรูปใช้รูปจริง + ป้ายไซซ์ · ไม่มีรูปใช้รูปวาดเดิม · ของจาก QA ใช้รูปเดียวกัน', async () => {
    const w = world({ have: { [hex('c1')]: img('c1') } }), db = mk({ M5: 1 }, { M5: hex('c1'), M6: hex('c1') }); await w.open(db).load();
    expect(V.pic(db, 'M6')).toMatch(/^<span class="sc-im z"><img src="blob:[^"]+" alt="" data-pic="a+c1".*<i class="sc-z z6">6<\/i><\/span>$/); expect(V.pic(db, 'M5')).toContain('<i class="sc-z">5</i>'); expect(V.pic(db, 'M5#QA')).toContain('blob:'); expect(V.pic(db, 'PIL')).toBe(V.glyph(db, 'PIL'));
    expect(P.link('data:text/html;base64,AAAA')).toBe(''); expect(P.link('https://x.co/a.png')).toBe('');
  });
});

describe('จอแดงเทียบสองตัว', () => {
  const shot = (items, ...codes) => { const db = mk(items), st = C.station('a', 'โต๊ะ 1'); let r; ['K1', ...codes].forEach((c, k) => { r = C.scan(db, st, c, k + 1); }); return { v: r.view, h: V.stage(db, st, {}), ev: db.ev[db.ev.length - 1] }; };
  it('รุ่นชื่อคล้ายกัน: บอกตัวที่ต้องใช้ ขีดเฉพาะคำที่ต่าง', () => {
    const x = shot({ M5: 1, PIL: 1 }, 'B5'); expect(x.v).toMatchObject({ k: 'bad', t: 'ไม่ใช่ของใบนี้', s: 'ชื่อคล้ายกัน ดูคำที่ขีดสี', got: 'B5', want: 'M5' }); expect(x.ev.x).toEqual({ want: 'M5' }); expect((x.h.match(/<mark>[^<]*<\/mark>/g))).toEqual(['<mark>Basics</mark>']);
  });
  it('ต่างทั้งรุ่นทั้งไซซ์ ขีดทั้งสองอย่าง · ผิดแค่ไซซ์ ขีดแค่ไซซ์', () => {
    expect(shot({ M6: 1 }, 'B5').h.match(/<mark>[^<]*<\/mark>/g)).toEqual(['<mark>Basics</mark>', '<mark>5 ฟุต</mark>', '<mark>6 ฟุต</mark>']);
    const x = shot({ M6: 1 }, 'M5'); expect(x.v).toMatchObject({ t: 'ผิดไซซ์', want: 'M6' }); expect(x.h.match(/<mark>[^<]*<\/mark>/g)).toEqual(['<mark>5 ฟุต</mark>', '<mark>6 ฟุต</mark>']);
  });
  it('คนละของกันเลย หรือตัวที่คล้ายยิงครบไปแล้ว = ไม่เดาว่าต้องใช้ตัวไหน', () => {
    for (const x of [shot({ M5: 1, PIL: 1 }, 'DUV'), shot({ M5: 1, PIL: 1 }, 'M5', 'B5')]) { expect(x.v).toMatchObject({ k: 'bad', t: 'ไม่ใช่ของใบนี้', s: 'เอาชิ้นนี้ออก' }); expect(x.v.want).toBeUndefined(); expect(x.h).not.toContain('ต้องใช้'); }
  });
  it('เทียบชื่อ: กันโค้ดแทรก · ชื่อเดียวกัน = ไม่ขีด', () => {
    expect(P.differ('หมอน A <b> 1', 'หมอน A 2')).toEqual(['หมอน A <mark>&lt;b&gt;</mark> <mark>1</mark>', 'หมอน A <mark>2</mark>']); expect(P.differ('หมอน A', 'หมอน A')).toBe(null); expect(P.differ('หมอน A', 'ผ้านวม B')).toBe(null);
  });
});

describe('ชุดรูป', () => {
  const J = (pics, v = 1) => JSON.stringify({ v, pics });
  it('อ่านไฟล์: ตัวที่ชื่อไม่ตรงเป๊ะขึ้นก่อน · รูปเสียหรือไม่มีรหัสข้ามไป · ไม่ใช่ชุดรูปบอกเลย', () => {
    const l = I.pack(J([{ s: [' m5 ', 'M6'], d: img(1), m: 'รุ่น Alpha' }, { s: ['PIL'], d: img(2), q: 1 }, { s: [], d: img(3) }, { s: ['DUV'], d: 'data:image/png;base64,AAAA' }])); expect(l.map((p) => [p.s, p.q, p.on])).toEqual([[['PIL'], 1, true], [['M5', 'M6'], 0, true]]);
    for (const t of ['', '{}', 'รหัส,ชื่อ', J([]), J([{ s: ['A'], d: img(1) }], 2)]) expect(() => I.pack(t), t).toThrow('ไฟล์นี้ไม่ใช่ชุดรูปสินค้า'); expect(() => I.pack(J([{ s: ['A'], d: 'https://x.co/a.webp' }]))).toThrow('อ่านรูปในไฟล์ไม่ได้');
  });
  it('รุ่นเดียวกันคนละไซซ์: เรียงเล็กไปใหญ่ · ไม่รวมตัวเอง รุ่นอื่น และของที่ไม่อยู่ในรายการ', () => {
    const db = C.create({ products: { ...Object.fromEntries(Object.entries(N).map(([s, n]) => [s, { n, t: 'ok' }])), M35: { n: 'ที่นอน 3.5FT รุ่น Alpha Evo Mattress', t: 'ok' }, M3: { n: 'ที่นอน 3FT รุ่น Alpha Evo Mattress' } } });
    expect(I.same(db.P, 'M5')).toEqual(['M35', 'M6']); expect(I.same(db.P, 'PIL')).toEqual([]); expect(I.same(db.P, 'ไม่มี')).toEqual([]);
  });
});
