/** public/team/orders/ord-core.js — 1 ออเดอร์ 1 แถว: สถานะ ใบปะหน้า เรื่องที่ติดอยู่ ค้นหา (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect } from 'vitest';
globalThis.window = globalThis;
await import('../../public/wms-phone.js'); await import('../../public/wms-truck.js'); await import('../../public/team/scan/scan-core.js'); await import('../../public/team/scan/scan-read.js');
await import('../../public/team/truck/truck-read.js'); await import('../../public/team/orders/ord-core.js');

const C = globalThis.ScanCore, R = globalThis.ScanRead, O = globalThis.OrdCore, T = '2026-12-27';
const BED = 'BED9990000022', PIL = 'FRE9990000039', DUV = 'FRE9990000046', P = { [BED]: { n: 'ที่นอน ตัวอย่าง A 6 ฟุต' }, [PIL]: { n: 'หมอน ตัวอย่าง B' }, [DUV]: { n: 'ผ้านวม ตัวอย่าง C 6 ฟุต' } };
const L = (id, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: T, items: [{ s: PIL, q: 2 }], in_at: T + 'T01:00:00Z', ...o });
const bi = (so, o) => L(so, { so, car: 'Business Idea', note: 'ใส่กล่อง M', ...o }), D = { cust: 'ลูกค้าตัวอย่าง 1', phones: ['080-0000001'], addr: '88/1 ถ.สมมติ', cod: 0, notes: [] };
const ORD = (car, so, o) => ({ k: car + '|' + so, car, so, day: T, at: T + 'T01:00:00Z', ...o });
const make = (labels, o) => { const x = { ords: [], prints: [], pdfs: [], notes: [], own: true, cust: true, today: T, ...o }; const r = O.build({ ...x, db: C.create({ products: P, labels }), ords: new Map(x.ords.map((v) => [v.k, v])), prints: new Map(x.prints.map((v) => [v.k, v])) }); r.one = (so) => r.list.find((v) => v.so === so); return r; };
const ks = (o) => o.need.map((n) => n.k), done = (at) => ({ st: 'done', at: at || T + 'T03:00:00Z', got: { [PIL]: 2 } });

describe('สถานะของออเดอร์', () => {
  it('หลายกล่องรวมเป็นแถวเดียว บอกว่าแพ็กไปกี่กล่อง ของรวมทุกกล่อง', () => {
    const r = make([bi('X1', { items: [{ s: BED, q: 1 }], note: '', lab: 'กล่อง 1/2', ...done() }), bi('X1#2', { code: 'X1', so: 'X1', lab: 'กล่อง 2/2' })], { ords: [ORD('Business Idea', 'X1', { d: D })] }), o = r.one('X1');
    expect(r.list).toHaveLength(1); expect([o.st, o.n, o.ok, o.part, o.left]).toEqual(['wait', 2, 1, true, true]); expect(o.items.map((x) => [x.s, x.q])).toEqual([[BED, 1], [PIL, 2]]); expect(o.bx.map((b) => [b.t, b.z, b.soft])).toEqual([['กล่อง 1/2', '', false], ['กล่อง 2/2', 'M', true]]);
  });
  it('แพ็กแล้ว · พักไว้ · ยกเลิก · เลื่อน · เลื่อนมาถึงวันนี้ = กลับมาเป็นงานวันนี้', () => {
    const r = make([L('A', done()), L('B', { st: 'hold', why: 'ของหมด' }), L('C1', { st: 'cancel', src: 'file' }), L('D', { st: 'post', to_day: '2026-12-29' }), L('E', { st: 'post', to_day: T, day: '2026-12-25' })]);
    expect(['A', 'B', 'C1', 'D', 'E'].map((k) => r.one('SO-' + k).st)).toEqual(['done', 'hold', 'cancel', 'post', 'wait']); expect(r.one('SO-E').due).toBe(true); expect(r.one('SO-C1').who).toBe('ในไฟล์'); expect(r.one('SO-D').to).toBe('2026-12-29'); expect(ks(r.one('SO-B'))).toEqual(['hold']);
  });
  it('ออเดอร์เดิมกลับมาในเลขใหม่: เคยส่งแล้ว = หยุดรอเลือก · ใบเดิมยังรอ = มีสองใบ ใบเดิมยังแพ็กได้', () => {
    const re = (l, st) => ({ st: 'cancel', src: 'hand', re: { l, c: l, st, same: true } });
    const r = make([L('A1', { so: 'SO-1', day: '2026-12-24', ...done('2026-12-24T03:00:00Z') }), L('A2', { so: 'SO-1', ...re('A1', 'done') }), L('B1', { so: 'SO-2' }), L('B2', { so: 'SO-2', ...re('B1', 'wait') })]);
    expect([r.one('SO-1').st, ks(r.one('SO-1')), r.one('SO-1').trk]).toEqual(['stop', ['dup'], ['A2']]); expect(r.one('SO-1').need[0].t).toBe('ออเดอร์นี้เคยส่งไปแล้ว 24/12'); expect([r.one('SO-2').st, ks(r.one('SO-2')), r.one('SO-2').trk]).toEqual(['wait', ['two'], ['B1']]);
  });
  it('ออเดอร์มีใบคู่ที่รอเลือก แล้วแจ้งยกเลิกหรือเลื่อน = หยุดทั้งออเดอร์ ไม่ถามซ้ำ ไม่นับซ้ำ', () => {
    const re = { st: 'cancel', src: 'hand', re: { l: 'B1', c: 'B1', st: 'wait', same: true } }, two = (o) => make([L('B1', { so: 'SO-2', ...o }), L('B2', { so: 'SO-2', ...re })]).one('SO-2');
    const c = two({ st: 'cancel', src: 'hand' }), p = two({ st: 'post', to_day: '2026-12-29' }); expect([c.st, ks(c), c.trk]).toEqual(['cancel', [], ['B1']]); expect([p.st, p.to, ks(p)]).toEqual(['post', '2026-12-29', []]);
  });
  it('พิมพ์แล้วกดว่ายังไม่ได้พิมพ์ (ลายเซ็นว่าง) = กลับเป็นยังไม่พิมพ์', () => { expect(make([bi('X1')], { ords: [ORD('Business Idea', 'X1', { d: D })], prints: [{ k: 'lab:X1', s: '', at: T }] }).one('X1').lab.k).toBe('no'); });
  it('รอบก่อนส่งไปแล้ว รอบใหม่อนุญาตแล้ว ไม่เอากล่องเก่ามาปน', () => { const o = make([L('A1', { so: 'SO-1', day: '2026-12-24', ...done('2026-12-24T03:00:00Z') }), L('A2', { so: 'SO-1' })]).one('SO-1'); expect([o.st, o.n, o.trk]).toEqual(['wait', 1, ['A2']]); });
  it('ข้อมูลไม่ครบ = ขึ้นเป็นแถว ยังพิมพ์ไม่ได้ · ใบครบมีอยู่แล้ว = ใช้ของเดิม แต่บอกว่าไฟล์ล่าสุดขาด', () => {
    const H = R.HEAD, row = (o) => H.map((h) => o[h] || ''), hold = R.read([H, row({ วันที่ส่ง: T, ขนส่ง: 'KEX', เลขออเดอร์: 'SO-9', Tracking: 'K9', ชื่อสินค้า: 'หมอน ตัวอย่าง B', จำนวน: 1 })], { today: T, cars: R.CARS, hold: true }).held[0].hold;
    const r = make([L('K8', { so: 'SO-8' })], { ords: [ORD('KEX', 'SO-9', { hold }), ORD('KEX', 'SO-8', { hold })] }), o = r.one('SO-9');
    expect([o.st, ks(o), o.need[0].t, o.items, o.lab.k]).toEqual(['data', ['data'], 'ขาดรหัสสินค้า', [{ s: '', n: 'หมอน ตัวอย่าง B', q: 1 }], '']); expect([r.one('SO-8').st, ks(r.one('SO-8'))]).toEqual(['wait', ['stale']]);
    const n = { b: 'b', c: 'SO-9', at: T + 'T02:00:00Z', who: 'นิด', own: false, act: 'cancel', ids: [], r: 'wait', st: 'on' }; const c = make([], { ords: [ORD('KEX', 'SO-9', { hold })], notes: [n] }).one('SO-9'); expect([c.st, c.who, ks(c)]).toEqual(['cancel', 'โลจิส นิด', []]);
  });
  it('แจ้งยกเลิกไว้ก่อนไฟล์เข้า = มีแถวให้เห็นว่าจำไว้ · มีแต่ที่อยู่ ออเดอร์ยังไม่เข้า = ไม่ขึ้น', () => {
    const n = { b: 'b', c: 'SO-77', at: T + 'T02:00:00Z', who: 'หัวหน้า ก', own: true, act: 'cancel', ids: [], r: 'wait', st: 'on' }, r = make([], { notes: [n], ords: [ORD('Business Idea', 'X5', { d: D })] }); expect(r.list.map((o) => [o.so, o.st, !!o.ghost, o.who])).toEqual([['SO-77', 'cancel', true, 'หัวหน้า ก']]); expect(O.on(r.list[0], T, T)).toBe(true);
  });
});

describe('ใบปะหน้า', () => {
  const mark = (r, so, i) => ({ k: 'lab:' + r.one(so).bx[i || 0].u.id, s: O.sig(r.one(so), r.one(so).bx[i || 0], i || 0), at: T + 'T02:00:00Z' }), lab = (o) => o.lab.k;
  it('KEX เว็บ · Best รอ PDF จนมีหน้าของเลขนั้น · BI ขาดขนาดกล่อง / ที่อยู่', () => {
    const l = [L('K1'), L('99000000000001', { so: 'S1', car: 'Best' }), L('99000000000002', { so: 'S2', car: 'Best' }), bi('X1'), bi('X2', { note: '' }), bi('X3')], pdfs = [{ id: 'f', at: T, pages: [{ n: 1, c: '99000000000002', s: [PIL] }] }], ords = [ORD('Business Idea', 'X1', { d: D }), ORD('Business Idea', 'X2', { d: D })];
    const r = make(l, { pdfs, ords }); expect(['SO-K1', 'S1', 'S2', 'X1', 'X2', 'X3'].map((k) => lab(r.one(k)))).toEqual(['web', 'pdf', 'no', 'no', 'size', 'addr']); expect([ks(r.one('X2')), ks(r.one('X3'))]).toEqual([['size'], ['addr']]);
    expect(lab(make(l, { pdfs, cust: false }).one('X3'))).toBe('no');                 // ดูสถานะอย่างเดียว ไม่เห็นที่อยู่ = ไม่ฟ้องว่าขาด
  });
  const kp = (c, i, o, n) => ({ n: n || i, c, s: [], k: 'KEX', i, o }), F = (id, ...pages) => ({ id, at: T + 'T0' + id.length + ':00:00Z', pages });
  it('KEX วาง PDF แล้ว: ใบครบทุกกล่อง = พิมพ์จากระบบได้ · ขาดกล่อง หรือวันนั้นมี PDF แต่ไม่มีใบนี้ = รอ PDF · วันที่ยังไม่มีเลย กับใบที่แพ็กแล้ว = เว็บ KEX แบบเดิม', () => {
    const l = [L('K1'), L('K2'), L('K3'), L('K4', done()), L('K5', { day: '2026-12-26' }), L('K6', { day: '2026-12-26' })], go = (...pdfs) => { const r = make(l, { pdfs }); return ['K1', 'K2', 'K3', 'K4', 'K5'].map((k) => lab(r.one('SO-' + k))); };
    expect(go()).toEqual(['web', 'web', 'web', 'web', 'web']); expect(go(F('a', kp('K1', 1, 1), kp('K2', 1, 2)))).toEqual(['no', 'pdf', 'pdf', 'web', 'web']); expect(go(F('a', kp('K1', 1, 1), kp('K2', 1, 2)), F('bb', kp('K2', 2, 2)))).toEqual(['no', 'no', 'pdf', 'web', 'web']); expect(go(F('a', kp('K6', 1, 1)))).toEqual(['web', 'web', 'web', 'web', 'pdf']);
    const r = make(l, { pdfs: [F('a', kp('K2', 2, 2, 7), kp('K2', 1, 2, 9))] }); expect(O.sheets(r.page.get('K2')).map((w) => [w.p.i, w.p.n])).toEqual([[1, 9], [2, 7]]); expect(O.sheets(undefined)).toBe(null); expect(ks(r.one('SO-K1'))).toEqual([]);
  });
  it('KEX ส่ง PDF มาใหม่: ใช้ใบล่าสุดของแต่ละกล่อง · จำนวนกล่องเปลี่ยน = ใบเก่าใช้ไม่ได้ พิมพ์ไปแล้วต้องพิมพ์ใหม่ · PDF ถูกลบหลังพิมพ์ = ยังนับว่าพิมพ์แล้ว', () => {
    const l = [L('K1')], one = F('a', kp('K1', 1, 1)), two = F('bb', kp('K1', 1, 2), kp('K1', 2, 2)), at = (r, i) => O.sheets(r.page.get('K1'))[i].id; expect(at(make(l, { pdfs: [F('bb', kp('K1', 1, 1)), one] }), 0)).toBe('bb'); expect(lab(make(l, { pdfs: [F('a', kp('K1', 1, 2), kp('K1', 2, 2)), F('bb', kp('K1', 1, 3))] }).one('SO-K1'))).toBe('pdf');
    const m1 = mark(make(l, { pdfs: [one] }), 'SO-K1'), m2 = mark(make(l, { pdfs: [two] }), 'SO-K1'), go = (m, ...pdfs) => lab(make(l, { pdfs, prints: [m] }).one('SO-K1')); expect([go(m1, one), go(m1, one, two), go(m2, two), go(m2, two, F('ccc', kp('K1', 1, 1)))]).toEqual(['ok', 'old', 'ok', 'old']); expect([go(m1), go(m2)]).toEqual(['ok', 'ok']);
    expect(m1.s.length).toBeLessThanOrEqual(40); expect(m2.s.length).toBeLessThanOrEqual(40);
  });
  it('ข้อความทวง PDF แยกขนส่ง บอกเฉพาะเลขที่ขาด', () => {
    const r = make([L('K1'), L('K2'), L('99000000000001', { so: 'S1', car: 'Best' })], { pdfs: [F('a', kp('K1', 1, 1))] }); expect(O.ask(r.list)).toBe('ขาดไฟล์ PDF ใบปะหน้า Best 1 ใบ\n99000000000001\nขาดไฟล์ PDF ใบปะหน้า KEX 1 ใบ\nK2\nรบกวนส่ง PDF ให้ด้วย'); expect(O.pdfCars(r.list)).toBe('Best กับ KEX'); expect(O.ask(r.list.filter((o) => o.car === 'Best'))).toBe('ขาดไฟล์ PDF ใบปะหน้า Best 1 ใบ\n99000000000001\nรบกวนส่ง PDF ให้ด้วย');
  });
  it('ไม่มีเบอร์โทร: ไฟล์ที่ไม่มีเบอร์ทั้งวันไม่เตือนทีละออเดอร์ · คนอื่นมีเบอร์แต่ใบนี้ไม่มี = เตือน', () => {
    const l = [bi('X1'), bi('X2'), bi('X3')], no = { ...D, phones: [] }, go = (...d) => make(l, { ords: d.map((x, i) => ORD('Business Idea', 'X' + (i + 1), { d: x })) }).list.map((o) => ks(o).join());
    expect(go(no, no, no)).toEqual(['', '', '']); expect(go(D, D, no)).toEqual(['', '', 'tel']); expect(go(D, no, no)).toEqual(['', '', '']); expect(lab(make(l, { ords: [ORD('Business Idea', 'X1', { d: no })] }).one('X1'))).toBe('no');
  });
  it('พิมพ์แล้ว · ของหรือที่อยู่เปลี่ยนหลังพิมพ์ = ต้องพิมพ์ใหม่ · คนที่ไม่เห็นที่อยู่ไม่ฟ้องผิด', () => {
    const l = [bi('X1')], ords = [ORD('Business Idea', 'X1', { d: D })], m = mark(make(l, { ords }), 'X1'), go = (a, b, o) => make(a, { ords: b, prints: [m], ...o }).one('X1');
    expect(go(l, ords).lab).toMatchObject({ k: 'ok', at: m.at }); expect(lab(go([bi('X1', { items: [{ s: PIL, q: 3 }] })], ords))).toBe('old'); const moved = [ORD('Business Idea', 'X1', { d: { ...D, addr: 'ใหม่' } })]; expect(lab(go(l, moved))).toBe('old'); expect(lab(go(l, [], { cust: false }))).toBe('ok');
  });
  it('พิมพ์ไปกล่องเดียวจากสองกล่อง = ยังไม่ครบ', () => { const l = [bi('X1', { lab: 'กล่อง 1/2' }), bi('X1#2', { code: 'X1', so: 'X1', lab: 'กล่อง 2/2' })], ords = [ORD('Business Idea', 'X1', { d: D })], a = make(l, { ords }); expect(lab(make(l, { ords, prints: [mark(a, 'X1')] }).one('X1'))).toBe('no'); expect(lab(make(l, { ords, prints: [mark(a, 'X1'), mark(a, 'X1', 1)] }).one('X1'))).toBe('ok'); });
  it('ใบของ Best เขียนของคนละตัวกับไฟล์ = ให้ดูก่อน กดว่าดูแล้วก็ผ่าน', () => {
    const l = [L('99000000000001', { so: 'S1', car: 'Best' })], pdfs = [{ id: 'f', at: T, pages: [{ n: 1, c: '99000000000001', s: [BED] }] }]; expect(ks(make(l, { pdfs }).one('S1'))).toEqual(['diff']); expect(ks(make(l, { pdfs, prints: [{ k: 'diff:99000000000001', s: '1', at: T }] }).one('S1'))).toEqual([]);
    expect(ks(make(l, { pdfs, prints: [{ k: 'diff:99000000000001', s: '', at: T }] }).one('S1'))).toEqual(['diff']);
  });
});

describe('ใครต้องทำ', () => {
  it('ดึงกล่อง ของเปลี่ยน ตรวจซ้ำ ขอกลับมาส่ง = คลัง · เรื่องของฝั่งตัวเองขึ้นก่อน', () => {
    const l = [L('A', { st: 'cancel', pull: true, at: T + 'T02:00:00Z' }), L('B', { ...done(), chg: [{ s: DUV, q: 1 }] }), L('S7', { so: 'S7', ...done('2026-12-20T03:00:00Z') }), L('G', { st: 'cancel' })], notes = [{ b: 'b', c: 'SO-G', at: T + 'T02:00:00Z', who: 'นิด', own: false, act: 'back', ids: ['G'], r: 'ask', st: 'ask' }], r = make(l, { notes });
    expect(['SO-A', 'SO-B', 'S7', 'SO-G'].map((k) => r.one(k).need.map((n) => n.k + n.w))).toEqual([['pullคลัง'], ['chgคลัง'], ['againคลัง'], ['askคลัง']]);
    const m = [bi('X1', { note: '', st: 'hold', why: 'ของหมด' })], w = (own) => ks(make(m, { own, ords: [ORD('Business Idea', 'X1', { d: D })] }).one('X1')); expect([w(true), w(false)]).toEqual([['hold', 'size'], ['size', 'hold']]);
  });
});

describe('วัน · ค้นหา · รวมยอด', () => {
  const l = [L('K0001'), L('K0002', { day: '2026-12-26' }), L('K0003', { day: '2026-12-26', ...done('2026-12-26T03:00:00Z') }), L('K0004', { day: '2026-12-28' }), L('K0005', { st: 'cancel' })], r = make(l), at = (d) => r.list.filter((o) => O.on(o, d, T)).map((o) => o.so.slice(-1)).sort().join('');
  it('วันนี้รวมที่ค้างจากเมื่อวาน ไม่รวมที่ส่งไปแล้วกับของพรุ่งนี้', () => { expect([at(T), at('2026-12-26'), at('2026-12-28')]).toEqual(['125', '23', '4']); expect(O.tile(r.list.filter((o) => O.on(o, T, T)), '')).toMatchObject({ all: 2, left: 2, old: 1 }); });
  it('วางข้อความแชททั้งก้อน เจอเลขที่มี บอกเลขที่ไม่มี ไม่เอาวันที่กับเบอร์โทร', () => {
    const f = O.find(r.list, 'ยกเลิก K0001 กับ SO-K0004 และ SO-9999 โทร 081-234-5678 ส่ง 28/12/2026'); expect(f.many).toBe(true); expect(f.hit.map((o) => o.so)).toEqual(['SO-K0001', 'SO-K0004']); expect(f.miss).toEqual(['SO-9999']);
    expect(O.find(r.list, 'หมอน').hit).toHaveLength(5); expect(O.find(r.list, 'k0004').hit).toHaveLength(1); expect(O.find(r.list, '  ')).toBe(null);
  });
  it('หาจากชื่อลูกค้าหรือเบอร์ได้ · QR ของกล่องสองก็เจอ', () => { const x = make([bi('XX-70001')], { ords: [ORD('Business Idea', 'XX-70001', { d: D })] }); expect(O.find(x.list, 'ตัวอย่าง 1').hit).toHaveLength(1); expect(O.find(x.list, '0800000001').hit).toHaveLength(1); expect(O.find(x.list, 'XX-70001-B2 XX-70001').hit).toHaveLength(1); });
  it('เรียง: มีเรื่องค้างก่อน ยังไม่แพ็ก แล้วแพ็กแล้ว ท้ายสุดยกเลิก · รถมาก่อนขึ้นก่อน', () => { const x = make([L('1', done()), L('2', { st: 'cancel' }), L('3'), L('4', { car: 'Best' }), L('5', { st: 'hold' })]); expect(O.sort(x.list, { cars: ['Best', 'KEX'], me: 'คลัง' }).map((o) => o.so)).toEqual(['SO-5', 'SO-4', 'SO-3', 'SO-1', 'SO-2']); });
});

describe('รถบริษัท', () => {
  const p = (no, at, cust, o) => ({ p: [{ n: [{ no, say: 'คัน ' + no, who: 'ก', key: no + '|ก' }], i: 0, s: { cust, addr: '1 ถ.สมมติ', phones: ['080'], times: [at], pays: [], cards: [], notes: [] }, u: { so: 'x', sup: '', jst: false, plat: '', beds: [], gifts: [], ...o } }] });
  it('แยกคัน เรียงเวลานัด · JST มีป้ายของตัวเอง ขึ้นให้เห็นแต่ไม่นับเป็นงานแพ็ก', () => {
    const v = (so, id) => L(id, { so, code: so, car: 'รถบริษัท', truck: 'คัน1 .ก' }), r = make([v('X1', 'X1#T1'), v('X1', 'X1#TG'), v('X2', 'X2#T1')], { ords: [ORD('รถบริษัท', 'X1', { d: p(5, '13.00', 'ข') }), ORD('รถบริษัท', 'X2', { d: p(5, '09.00', 'ค') }), ORD('รถบริษัท', '900', { d: p(12, '10.00', 'ง', { jst: true, beds: [{ s: BED, n: 'ที่นอน', q: 1 }] }) })] });
    expect(O.vans(r.list).map((g) => [g.say, g.first, g.n, g.list.map((o) => o.so)])).toEqual([['คัน 5 ก', '09.00', 2, ['X2', 'X1']], ['คัน 12 ก', '10.00', 1, ['900']]]); expect([r.one('900').st, r.one('900').items[0].n]).toEqual(['erp', 'ที่นอน']); expect(O.tile(r.list, 'รถบริษัท').all).toBe(2); expect(r.one('X1').bx.map((b) => b.u.id)).toEqual(['X1#T1', 'X1#TG']);
  });
});

describe('จัดกล่องใหม่', () => {
  it('แยกหรือรวมกล่องแล้ว ใบที่เกินมาถูกยกเลิก ขนาดกล่องไปกับใบ ของไม่หาย', () => {
    const o = make([bi('X1', { items: [{ s: BED, q: 1 }], note: '', lab: 'กล่อง 1/2' }), bi('X1#2', { code: 'X1', so: 'X1', lab: 'กล่อง 2/2' })]).one('X1');
    const one = O.rebox(o, [{ items: [{ s: BED, q: 1 }, { s: PIL, q: 2 }], z: 'XL' }]); expect(one.map((l) => [l.id, l.lab, l.st, l.note])).toEqual([['X1', '', 'wait', 'ใส่กล่อง XL'], ['X1#2', 'กล่อง 2/2', 'cancel', 'ใส่กล่อง M']]);
    const three = O.rebox(o, [{ items: [{ s: BED, q: 1 }], z: '' }, { items: [{ s: PIL, q: 1 }], z: 'S' }, { items: [{ s: PIL, q: 1 }], z: 'S' }]); expect(three.map((l) => [l.id, l.lab, l.st])).toEqual([['X1', 'กล่อง 1/3', 'wait'], ['X1#2', 'กล่อง 2/3', 'wait'], ['X1#3', 'กล่อง 3/3', 'wait']]);
  });
});
