/** public/team/files/ord-read.js — วางไฟล์ไหนก็รู้เองว่าเป็นอะไร รวมหลายไฟล์เป็นออเดอร์พร้อมเข้าระบบ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect } from 'vitest';

globalThis.window = globalThis;
for (const f of ['wms-phone.js', 'wms-truck.js', 'team/scan/scan-core.js', 'team/scan/scan-read.js', 'team/scan/scan-file.js', 'team/scan/scan-view.js', 'team/scan/scan-demo.js', 'team/logis/bi-read.js', 'team/logis/bi-demo.js', 'team/truck/truck-read.js', 'team/truck/truck-demo.js', 'team/orders/ord-core.js', 'team/orders/ord-edit.js', 'team/files/ord-read.js']) await import('../../public/' + f);

const G = globalThis, O = G.OrdRead, R = G.ScanRead, T = '2026-12-27';
const BED = 'BED9990000022', PIL = 'FRE9990000039', H = R.HEAD, row = (o) => H.map((h) => (o[h] === undefined ? '' : o[h])), f1 = (...l) => [H, ...l.map(row)];
const K = (so, o) => ({ วันที่ส่ง: T, ขนส่ง: 'KEX', เลขออเดอร์: so, Tracking: 'TRK' + so, รหัสสินค้า: PIL, ชื่อสินค้า: 'หมอน ตัวอย่าง B', จำนวน: 1, ...o });
const open = (o) => { const x = { known: {}, labels: [], ords: new Map(), ...o }; return O.create({ today: () => T, known: () => x.known, labels: () => x.labels, ords: () => x.ords, runs: x.runs, ship: x.ship, boss: true }); };
const ids = (z) => z.labels.map((l) => l.id).sort(), ord = (z, so) => z.ords.find((x) => x.so === so);
const PEOPLE = (so, o) => [['เลขออเดอร์', 'ชื่อผู้รับ', 'เบอร์โทร', 'ที่อยู่'], [so, 'ลูกค้าตัวอย่าง 9', '0800000009', '99 ถ.สมมติ']];

describe('รู้เองว่าเป็นไฟล์อะไร', () => {
  it('tem 3PL · แบบฟอร์มเรา · Business Idea · รถบริษัท · ไฟล์ที่อยู่ · ปนกันในไฟล์เดียว · ไม่ใช่ไฟล์ออเดอร์', () => {
    const k = (mx) => O.kind(mx, T).kind; expect([k(G.ScanDemo.tem(T)), k(f1(K('S1'))), k(G.BiDemo.sheet(T)), k(G.TruckDemo.sheet(T)), k(PEOPLE('X1')), k(f1(K('S1'), K('B1', { ขนส่ง: 'Business Idea', Tracking: '' })))]).toEqual(['mix', 'tem', 'bi', 'truck', 'addr', 'mix']); expect(O.kind([['อะไร', 'ก็ไม่รู้'], [1, 2]], T).err).toBeTruthy();
  });
});

describe('วางหลายไฟล์ทีเดียว', () => {
  it('ทุกไฟล์รวมเป็นก้อนเดียว: ใบของแต่ละขนส่ง + ที่อยู่เก็บแยกจากใบ ไม่มีข้อมูลลูกค้าในใบ', () => {
    const s = open(); s.add('a.xlsx', [f1(K('S1'), K('S2'))]); s.add('b.xlsx', [G.BiDemo.sheet(T)]); s.add('c.xlsx', [G.TruckDemo.sheet(T)]); const z = s.out();
    expect(Object.keys(z.sum).sort()).toEqual(['Business Idea', 'KEX', 'รถบริษัท'].sort()); expect(z.sum.KEX.o).toBe(2); expect(z.n).toBe(Object.values(z.sum).reduce((a, x) => a + x.o, 0)); expect(ids(z).filter((x) => /^XX-70010/.test(x))).toEqual(['XX-70010', 'XX-70010#2', 'XX-70010#3']);
    expect(ord(z, 'XX-70001').d.cust).toBe('ลูกค้าตัวอย่าง 1'); expect(JSON.stringify(z.labels)).not.toMatch(/ลูกค้าตัวอย่าง|0800000/); expect(z.jst).toBeGreaterThan(0); expect(z.ords.filter((x) => x.car === 'รถบริษัท').every((x) => x.d.p.length > 0)).toBe(true);
    /* ทุกใบของรถบริษัทมีที่อยู่คู่กัน เลขตรงกัน */
    z.labels.filter((l) => l.car === 'รถบริษัท').forEach((l) => expect(ord(z, l.so)).toBeTruthy());
  });
  it('ปนกันในไฟล์เดียว: Business Idea แยกที่นอนกับของแถมคนละกล่องให้เหมือนวางไฟล์ของมันเอง', () => {
    const s = open(), b = { ขนส่ง: 'Business Idea', Tracking: '' }; s.add('a.xlsx', [f1(K('S1'), K('B1', { ...b, รหัสสินค้า: BED, ชื่อสินค้า: 'ที่นอน ตัวอย่าง A 6 ฟุต' }), K('B1', b))]); const z = s.out(); expect(ids(z)).toEqual(['B1', 'B1#2', 'TRKS1']); expect(z.issues.map((i) => [i.k, i.so[0], i.box])).toEqual([['size', 'B1', 2]]);
    s.size('B1', 2, 'กล่อง M'); const y = s.out(); expect(y.issues).toEqual([]); expect(y.labels.find((l) => l.id === 'B1#2').note).toBe('ใส่กล่อง M');
  });
  it('ออเดอร์เดียวกันอยู่สองไฟล์ ใช้ไฟล์ที่วางทีหลัง ไม่ซ้ำ · ไฟล์แรกขาดรหัส ไฟล์หลังครบ = ไม่ต้องถาม', () => {
    const s = open(); s.add('a.xlsx', [f1(K('S1', { รหัสสินค้า: '' }), K('S2'))]); expect(s.out()).toMatchObject({ wait: 1, n: 1 }); s.add('b.xlsx', [f1(K('S1', { จำนวน: 3 }))]); const z = s.out(); expect([z.wait, z.n, z.issues.length]).toEqual([0, 2, 0]); expect(z.labels.find((l) => l.id === 'TRKS1').items[0].q).toBe(3);
  });
  it('อ่านทุกชีต ไม่ต้องทำทีละชีต · ชีตที่ไม่เอากดออกได้', () => { const s = open(), a = f1(K('S1')), b = f1(K('S2')); a.sheet = 'KEX'; b.sheet = 'KEX2'; const f = s.add('a.xlsx', [a, b, [[]]]); expect(s.out().n).toBe(2); s.off(f.units[1].id, true); expect(ids(s.out())).toEqual(['TRKS1']); s.drop(f.id); expect(s.out().n).toBe(0); });
  it('ชีตสะสมทั้งเดือน: ออเดอร์ของวันก่อนที่ไม่เคยเข้าไม่กลายเป็นงานค้าง กดเอาเข้าด้วยได้ · ที่เคยเข้าแล้วยังอัปเดตได้', () => {
    const old = { วันที่ส่ง: '2026-12-20' }, s = open({ labels: [{ id: 'TRKS3', code: 'TRKS3', so: 'S3', car: 'KEX', day: '2026-12-20', st: 'wait', items: [{ s: PIL, q: 1 }] }] }); const f = s.add('a.xlsx', [f1(K('S1'), K('S2', old), K('S3', { ...old, สถานะ: 'ยกเลิก' }), K('S4', { ...old, รหัสสินค้า: '' }))]), z = s.out();
    expect([ids(z), z.old, z.wait, z.issues.length]).toEqual([['TRKS1', 'TRKS3'], 2, 0, 0]); s.old(f.units[0].id, true); expect(s.out()).toMatchObject({ old: 0, wait: 1 });
  });
  it('ไฟล์มีแต่ที่อยู่ เติมให้ออเดอร์ที่อยู่ในไฟล์อื่นหรือในระบบ · ไฟล์ใหม่ไม่มีที่อยู่ไม่ลบของเดิม', () => {
    const was = new Map([['Business Idea|X1', { k: 'Business Idea|X1', car: 'Business Idea', so: 'X1', day: T, d: { cust: 'เดิม', phones: [], addr: 'เดิม', cod: 5, notes: [] }, hold: null }]]), s = open({ ords: was, labels: [{ id: 'X1', code: 'X1', so: 'X1', car: 'Business Idea', day: T, st: 'wait', items: [{ s: PIL, q: 1 }] }] });
    s.add('p.xlsx', [PEOPLE('X1')]); s.add('p2.xlsx', [PEOPLE('X9')]); const z = s.out(); expect(z.addr).toEqual({ n: 2, hit: 1 }); expect(ord(z, 'X1').d).toMatchObject({ cust: 'ลูกค้าตัวอย่าง 9', addr: '99 ถ.สมมติ', cod: 5 }); s.clear();
    s.add('b.xlsx', [f1(K('X1', { ขนส่ง: 'Business Idea', Tracking: '' }))]); expect(ord(s.out(), 'X1').d).toMatchObject({ cust: 'เดิม', addr: 'เดิม' });
  });
});

describe('ไฟล์ไม่ได้ลงวันที่', () => {
  const N = '2026-12-28', no = { วันที่ส่ง: '' }, dayOf = (z, so) => z.labels.find((l) => l.so === so).day;
  it('ก่อนตัดรอบ = วันนี้ หลังตัดรอบ = พรุ่งนี้ บอกจำนวน และกดกลับเป็นวันนี้ได้ · ลงวันที่มาแล้วไม่แตะ', () => {
    const am = open({ ship: () => T }); am.add('a.xlsx', [f1(K('S1', no))]); expect([dayOf(am.out(), 'S1'), am.out().moved.n]).toEqual([T, 0]);
    const s = open({ ship: () => N }); s.add('a.xlsx', [f1(K('S1', no), K('S2', no))]); s.add('b.xlsx', [f1(K('S3'))]); let z = s.out(); expect([dayOf(z, 'S1'), dayOf(z, 'S2'), dayOf(z, 'S3')]).toEqual([N, N, T]); expect(z.moved).toEqual({ n: 2, day: N, now: false });
    s.now(true); z = s.out(); expect([dayOf(z, 'S1'), z.moved.n, z.moved.now]).toEqual([T, 2, true]); s.now(false); expect(dayOf(s.out(), 'S1')).toBe(N); s.now(true); s.clear(); s.add('a.xlsx', [f1(K('S1', no))]); expect(dayOf(s.out(), 'S1')).toBe(N);
    const old = open(); old.add('a.xlsx', [f1(K('S1', no))]); expect([dayOf(old.out(), 'S1'), old.out().moved.n]).toEqual([T, 0]);
  });
  it('แถวว่างวันที่ในออเดอร์ที่ลงวันแล้ว หรือทั้งไฟล์ลงวันเดียว = ตามวันนั้น ไม่ถูกย้าย', () => {
    const s = open({ ship: () => N }); s.add('a.xlsx', [f1(K('S1'), K('S1', { ...no, รหัสสินค้า: BED, ชื่อสินค้า: 'ที่นอน ตัวอย่าง A 6 ฟุต' }), K('S2', no))]); const z = s.out(); expect([dayOf(z, 'S1'), dayOf(z, 'S2'), z.moved.n]).toEqual([T, T, 0]);
    const o = open({ ship: () => N }); o.add('a.xlsx', [f1(K('S1', { วันที่ส่ง: '2026-12-20' }), K('S2', no))]); expect(o.out().labels.map((l) => [l.so, l.day])).toEqual([['S2', N]]);
  });
  it('วางไฟล์เดิมซ้ำหลังตัดรอบ ออเดอร์ที่มีอยู่แล้วอยู่วันเดิม · ค้างจากเมื่อวาน = วันนี้ ไม่เลื่อนไปพรุ่งนี้', () => {
    const lab = (so, day) => ({ id: 'TRK' + so, code: 'TRK' + so, so, car: 'KEX', day, st: 'wait', lab: '', truck: '', note: '', con: '', multi: true, items: [{ s: PIL, q: 1 }] }), s = open({ ship: () => N, labels: [lab('S1', T), lab('S2', '2026-12-26')] });
    s.add('a.xlsx', [f1(K('S1', no), K('S2', no), K('S3', no))]); const z = s.out(); expect([dayOf(z, 'S1'), dayOf(z, 'S2'), dayOf(z, 'S3'), z.moved.n]).toEqual([T, T, N, 1]);
  });
  it('Business Idea กับรถบริษัท: ใบ ที่อยู่ และออเดอร์ที่พักไว้ลงวันเดียวกัน', () => {
    const wipe = (mx) => { const i = mx.findIndex((r) => r.some((x) => /^(date|วันที่)/i.test(String(x)))), c = mx[i].findIndex((x) => /^(date|วันที่)/i.test(String(x))); return mx.map((r, n) => (n > i ? r.map((x, j) => (j === c ? '' : x)) : r)); };
    [G.BiDemo.sheet(T), G.TruckDemo.sheet(T)].forEach((mx) => { const s = open({ ship: () => N }); s.add('a.xlsx', [wipe(mx)]); const z = s.out(); expect(z.labels.length).toBeGreaterThan(0); expect(new Set(z.labels.map((l) => l.day))).toEqual(new Set([N])); expect(new Set(z.ords.map((x) => x.day))).toEqual(new Set([N])); });
    const h = open({ ship: () => N }); h.add('a.xlsx', [f1(K('S1', { ...no, รหัสสินค้า: '' }))]); expect(h.out().ords.map((x) => [x.so, x.day, !!x.hold])).toEqual([['S1', N, true]]);
  });
});

describe('แก้ครั้งเดียว', () => {
  it('ของชื่อเดียวกันไม่มีรหัสหลายออเดอร์ = ถามแถวเดียว เลือกรหัสแล้วผ่านทุกออเดอร์', () => {
    const s = open({ known: { [PIL]: 'หมอน ตัวอย่าง B' } }), no = { รหัสสินค้า: '' }; s.add('a.xlsx', [f1(K('S1', no), K('S2', no), K('S3', no), K('S4'))]); const z = s.out(); expect([z.n, z.wait, z.issues.length]).toEqual([1, 3, 1]); const g = z.issues[0]; expect([g.ids.length, g.so, g.hints[0].s]).toEqual([3, ['S1', 'S2', 'S3'], PIL]);
    s.fix(g.ids, { s: g.hints[0].s, y: g.hints[0].s }); const y = s.out(); expect([y.n, y.wait, y.issues.every((i) => i.ok)]).toEqual([4, 0, true]);
  });
  it('ไม่แก้ก็เอาเข้าได้: ออเดอร์นั้นพักไว้ในระบบ เปิดแก้ต่อทีหลังได้', () => { const s = open(); s.add('a.xlsx', [f1(K('S1', { รหัสสินค้า: '' }), K('S1', { ชื่อสินค้า: 'ผ้านวม ตัวอย่าง C 6 ฟุต', รหัสสินค้า: 'FRE9990000046' }))]); const z = s.out(), x = ord(z, 'S1'); expect([z.n, z.labels.length, x.car]).toEqual([0, 0, 'KEX']); const a = R.again(x.hold, { today: T, fix: { '2.0': { s: PIL, y: PIL } } }); expect(a.labels[0].items.map((i) => i.s).sort()).toEqual([PIL, 'FRE9990000046']); });
  it('ยกเลิกมาในไฟล์ทั้งที่ข้อมูลไม่ครบ ใบที่มีอยู่แล้วต้องหยุดตาม', () => { const lab = { id: 'TRKS1', code: 'TRKS1', so: 'S1', car: 'KEX', day: T, st: 'wait', items: [{ s: PIL, q: 1 }], lab: '', truck: '', note: '', con: '' }, s = open({ labels: [lab] }); s.add('a.xlsx', [f1(K('S1', { รหัสสินค้า: '', สถานะ: 'ยกเลิก' }), K('S5', { รหัสสินค้า: '', สถานะ: 'ยกเลิก' }))]); const z = s.out(); expect(z.labels.map((l) => [l.id, l.st])).toEqual([['TRKS1', 'cancel']]); expect(z.wait).toBe(0); });
  it('ชื่อเดียวกันหลายรหัส ใส่ไซซ์ครั้งเดียว · บางแถวไม่บอกกล่อง เลือกกล่องได้', () => {
    const s = open(), n = { ชื่อสินค้า: 'ที่นอน ตัวอย่าง Z' }; s.add('a.xlsx', [f1(K('S1', { ...n, รหัสสินค้า: 'BED9990000101' }), K('S2', { ...n, รหัสสินค้า: 'BED9990000102' }))]); expect(s.out().same).toEqual([{ n: 'ที่นอน ตัวอย่าง Z', l: [{ s: 'BED9990000101', v: '' }, { s: 'BED9990000102', v: '' }] }]); s.name('BED9990000101', 'ที่นอน ตัวอย่าง Z', '6 ฟุต'); expect(s.out().names['BED9990000101']).toBe('ที่นอน ตัวอย่าง Z 6 ฟุต'); s.clear();
    const b = { ขนส่ง: 'Business Idea', Tracking: '', ขนาดกล่อง: 'M' }; const mx = f1(K('B1', { ...b, กล่องที่: 1 }), K('B1', { ...b, กล่องที่: 2, รหัสสินค้า: 'FRE9990000046', ชื่อสินค้า: 'ผ้านวม ตัวอย่าง C 6 ฟุต' }), K('B1', { ...b, รหัสสินค้า: 'FRE9990000053', ชื่อสินค้า: 'ปลอกหมอน ตัวอย่าง D' })); mx[0].push('ขนาดกล่อง'); mx.slice(1).forEach((r) => r.push('M')); s.add('b.xlsx', [mx]);
    const i = s.out().issues.find((x) => x.k === 'box'); expect([i.so, i.n, i.b]).toEqual([['B1'], 2, 1]); s.move('B1', i.i, 2); const z = s.out(); expect(z.labels.find((l) => l.id === 'B1#2').items.length).toBe(2);
  });
});

describe('PDF ของ Best และเลขงาน', () => {
  it('หน้าที่ไม่มีออเดอร์ในระบบต้องบอก ไฟล์อ่านไม่ออกบอกเหตุผล', () => { const s = open(); s.add('a.xlsx', [f1(K('S1', { ขนส่ง: 'Best', Tracking: '99000000000001' }))]); s.pdf('b.pdf', [{ n: 1, code: '99000000000001', sku: [PIL] }, { n: 2, code: '99000000000002', sku: [] }, { n: 3, bad: 'หน้านี้เป็นรูป' }], new Uint8Array(1)); s.pdf('c.pdf', [{ n: 1, bad: 'ไม่ใช่ใบปะหน้าของ Best' }], null); const z = s.out(); expect(z.pdfs).toHaveLength(1); expect(z.pdfs[0]).toMatchObject({ name: 'b.pdf', bad: [3], none: ['99000000000002'], pages: [{ n: 1, c: '99000000000001', s: [PIL] }, { n: 2, c: '99000000000002', s: [] }] }); expect(s.files()[2].err).toBe('ไม่ใช่ใบปะหน้าของ Best'); });
  it('PDF ของ KEX เก็บว่าเป็นกล่องไหนของกี่กล่อง · เลขที่เป็นของขนส่งอื่น = ไม่มีในระบบ · เลขเดียวหลายใบนับครั้งเดียว', () => { const s = open(), k = (n, code, i, of) => ({ n, code, car: 'KEX', i, of, sku: [] }); s.add('a.xlsx', [f1(K('S1', { Tracking: 'KEX9900000011' }), K('S2', { ขนส่ง: 'Best', Tracking: '99000000000001' }))]); s.pdf('k.pdf', [k(1, 'KEX9900000011', 1, 2), k(2, 'KEX9900000011', 2, 2), k(3, '99000000000001', 1, 1), k(4, 'KEX9900000099', 1, 2), k(5, 'KEX9900000099', 2, 2)], new Uint8Array(1)); const p = s.out().pdfs[0]; expect(p.pages[1]).toEqual({ n: 2, c: 'KEX9900000011', s: [], k: 'KEX', i: 2, o: 2 }); expect(p.none).toEqual(['99000000000001', 'KEX9900000099']); });
  it('เลขงานขาดนับรวมทุกไฟล์ที่วางพร้อมกัน', () => { const c = (n) => ({ Consign: 1, เลขงาน: 'KEX HRZ 271226' + String(n).padStart(4, '0') }), mk = (...n) => { const m = f1(...n.map((x) => K('S' + x))); m[0] = m[0].concat('เลขงาน'); m.slice(1).forEach((r, i) => r.push(c(n[i]).เลขงาน)); return m; }; const s = open({ runs: () => ({ known: {}, seen: {} }) }); s.add('a.xlsx', [mk(1, 2, 3)]); s.add('b.xlsx', [mk(5, 6)]); expect(s.out().gaps[0].miss).toEqual([4]); s.add('c.xlsx', [mk(4)]); expect(s.out().gaps).toEqual([]); });
  it('ไฟล์จากลิงก์ 3PL ใช้ id เดิมของก้อน', () => { const s = open(); s.box({ id: 'b1', name: 'tem', who: 'นิด', labels: [{ id: 'T1', code: 'T1', so: 'S1', car: 'KEX', day: T, items: [{ s: PIL, q: 1 }], st: 'wait' }], names: { [PIL]: 'หมอน' }, warn: ['x'] }); const z = s.out(); expect([z.box, z.n, z.names[PIL], z.warn[0].t]).toEqual(['b1', 1, 'หมอน', 'x']); });
});

describe('ไฟล์ Pick List BI ของโลจิส', () => {
  const pk = () => G.BiDemo.pick(T), box = (z) => z.labels.map((l) => [l.id, l.items.map((i) => i.s + '×' + i.q).join('+'), l.note]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  it('วางทั้งไฟล์: ที่นอนกับของแถมคนละชีตรวมเป็นชุดเดียว ออเดอร์ที่อยู่สองชีตไม่ทับกัน ชีตบิลไม่ขึ้นเป็นข้อผิดพลาด', () => {
    const s = open({ runs: () => ({ known: [], seen: {} }) }), f = s.add('pick.xlsx', pk()), z = s.out(); expect([f.err, f.units.length, f.units[0].sheet]).toEqual(['', 1, 'ออเดอร์ที่นอน + ออเดอร์ของแถม']);
    expect(box(z)).toEqual([['XX-70101', BED + '×1', ''], ['XX-70102', 'BED9990000023×1', ''], ['XX-70102#2', PIL + '×2', 'ใส่กล่อง SS'], ['XX-70103', 'FRE9990000060×1', 'ใส่กล่อง L3'], ['XX-70104', 'FRE9990000046×1', '']]);
    expect([z.n, z.sum['Business Idea'].q, z.days]).toEqual([4, 6, { [T]: 4 }]); expect(z.names['BED9990000023']).toBe('Sample A Mattress 3.5 ฟุต'); expect(z.gaps).toEqual([]);
  });
  it('ขนาดกล่องใต้หัว Phone 1 ไม่กลายเป็นเบอร์โทร · #N/A = ยังไม่บอกขนาด ถามให้เลือก · ชื่อที่อยู่ไม่อยู่ในใบ', () => {
    const s = open(); s.add('pick.xlsx', pk()); const z = s.out(); expect(z.issues.map((i) => [i.k, i.so[0]])).toEqual([['size', 'XX-70104']]); expect(z.ords.every((o) => o.d.addr && o.d.cust && !o.d.phones.length)).toBe(true);
    expect(z.warn.map((w) => w.t)).toEqual(['ไฟล์ Business Idea นี้ไม่มีเบอร์โทร ป้ายจะมีแค่ชื่อกับที่อยู่']); expect(JSON.stringify(z.labels)).not.toMatch(/ลูกค้าตัวอย่าง|สมมติ/); s.size('XX-70104', 1, 'M'); expect(s.out().issues).toEqual([]);
  });
  it('หัว Phone 1 เป็นเบอร์จริงก็ยังเป็นเบอร์ · ขนาดกล่องพิมพ์แปลกแถวเดียว แถวอื่นยังอ่านได้', () => {
    const a = pk(); a[1][1][14] = '0800000002'; a[1][2][14] = '0800000003'; a[1][3][14] = ''; const s = open(); s.add('p.xlsx', a); const z = s.out(); expect(ord(z, 'XX-70103').d.phones).toEqual(['080-0000003']); expect(z.labels.every((l) => !l.note)).toBe(true);
    const b = pk(); b[1][2][14] = 'ถุงใหญ่'; b[1][3][14] = 'M'; const t = open(); t.add('p.xlsx', b); expect(t.out().labels.map((l) => l.note).filter(Boolean).sort()).toEqual(['ใส่กล่อง M', 'ใส่กล่อง SS', 'ใส่กล่อง ถุงใหญ่']);
  });
  it('Box Nim กรอกไว้: เติมขนาดที่ยังว่าง ไม่เพิ่มของ · ออเดอร์ที่มีแต่ใน Box Nim บอก ไม่หายเงียบ', () => {
    const a = pk(); a[2].push(['XX-70104', '', '', '', '', 'ผ้านวม', 1, 'L2', '', ''], ['XX-70199', '', '', '', '', 'หมอน', 1, 'M', '', '']); const s = open(); s.add('p.xlsx', a); const z = s.out();
    expect([z.n, z.issues.length, z.labels.find((l) => l.id === 'XX-70104').note]).toEqual([4, 0, 'ใส่กล่อง L2']); expect(z.warn.some((w) => /ไม่มีในชีตออเดอร์.*XX-70199/.test(w.t))).toBe(true);
  });
  it('ของเดียวกันอยู่สองชีตนับครั้งเดียว จำนวนต่างกันนับแยก · แถวไม่มีของต้องบอก', () => {
    const a = pk(), it = ['Sample A Mattress (BED9990000022)', 'King', 1]; a[1].splice(1, 0, [9, '', a[1][1][2], 'Business Idea HRZ', 'XX-70101', '', '', ...it, '', '', '', '', '']); a[0].push([5, '', a[1][1][2], 'Business Idea HRZ', 'XX-70105', '', '', '', '', '', '', '', 'ลูกค้าตัวอย่าง 5', '88/5 ถ.สมมติ']);
    const s = open(); s.add('p.xlsx', a); const z = s.out(), w = z.warn.map((x) => x.t).join('|'); expect(z.labels.filter((l) => l.so === 'XX-70101').map((l) => l.items)).toEqual([[{ s: BED, q: 1 }]]); expect(w).toMatch(/นับครั้งเดียว: XX-70101/); expect(w).toMatch(/ไม่มีของ.*XX-70105/);
  });
  it('วางไฟล์เดิมซ้ำ ไม่มีใบเพิ่ม · ขนส่งอื่นปนมาแถวเดียว ออเดอร์ที่นอนไม่หาย', () => {
    const s = open(); s.add('a.xlsx', pk()); const one = s.out().labels, t = open({ labels: one.map((l) => ({ ...l, st: 'wait' })) }); t.add('a.xlsx', pk()); expect(ids(t.out())).toEqual(ids({ labels: one }));
    const a = pk(); a[1].push([5, '', a[1][1][2], 'KEX', 'S9', '', '', '', '', '', 'หมอน B (FRE9990000039)', 1, '', '']); const u = open(); u.add('p.xlsx', a); expect(ids(u.out())).toEqual(ids({ labels: one }).filter((x) => !/S9/.test(x)));
  });
});
