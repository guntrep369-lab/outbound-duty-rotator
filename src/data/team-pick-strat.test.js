/** public/team/pick/pick-strat.js — กลยุทธ์หยิบของและการแบ่งใบ · ชื่อสินค้า รหัส เลขออเดอร์ แต่งขึ้นทั้งหมด */
import { describe, it, expect } from 'vitest';
globalThis.window = globalThis;
for (const f of ['wms-pick', 'team/scan/scan-core', 'team/scan/scan-pick', 'team/pick/pick-strat']) await import('../../public/' + f + '.js');

const C = globalThis.ScanCore, P = globalThis.ScanPick, S = globalThis.PickStrat, T = '2026-12-25', CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];
const N = { M6: 'ที่นอน ตัวอย่าง A 6FT', M6B: 'ที่นอน ตัวอย่าง B 6FT', M5: 'ที่นอน ตัวอย่าง A 5FT', M35: 'ที่นอน ตัวอย่าง A 3.5FT', M: 'ที่นอน ตัวอย่าง ไม่บอกไซซ์', TOP: 'ท็อปเปอร์ ตัวอย่าง 5FT', DESK: 'โต๊ะปรับระดับ ตัวอย่าง', CHA: 'เก้าอี้ ตัวอย่าง', CARE: 'หมอนสุขภาพ ตัวอย่าง', PIL: 'หมอนหนุน ตัวอย่าง', FRE1: 'แถม - หมอนหนุน ตัวอย่าง', DUV: 'ผ้านวม ตัวอย่าง', MAS: 'ปืนนวด ตัวอย่าง', BOX: 'กล่องของขวัญ ตัวอย่าง', TAPE: 'เทปสมมติ' };
const B = (id, i, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: T, items: Object.entries(i).map(([s, q]) => ({ s, q })), ...o });
const make = (l) => C.create({ products: Object.fromEntries(Object.entries(N).map(([k, n]) => [k, { n }])), labels: l }), jobs = (db) => P.scope(db, { day: T, today: T });
const st = (n, o) => S.blank({ id: n, n, ...o }), ids = (l) => l.map((x) => x.u.id).join(' '), where = (db, L) => Object.fromEntries(jobs(db).map((x) => [x.u.id, (S.home(db, L, x) || { n: '-' }).n]));
const plan = (db, L, o) => S.plan(db, L, jobs(db), { by: 'st', max: -1, split: 'one', cars: CARS, day: T, ...o }), show = (l) => l.map((p) => [p.x.g, p.x.cars.join('+') + (p.x.trucks.length ? ' ' + p.x.trucks.join(',') : ''), Object.keys(p.labs).join(' ')]);

describe('กล่องไหนเข้ากลยุทธ์ไหน', () => {
  it('ชุดเริ่มต้น 13 กลยุทธ์: แยกตามชนิดและไซซ์ · ของที่ต้องเบิกจาก Return / QA มาก่อน · ไม่รู้จัก ไม่หายไปไหน', () => {
    const db = make([B('A', { M6: 1 }), B('B', { M5: 1, PIL: 2 }), B('C', { M35: 1 }), B('D', { M: 1 }), B('E', { TOP: 1 }), B('F', { DESK: 1 }), B('G', { CHA: 1 }), B('H', { CARE: 1 }), B('I', { PIL: 1 }), B('J', { DUV: 1 }), B('K', { MAS: 1 }), B('L', { BOX: 1 }), B('M', { 'M6#RT': 1 }), B('N', { PIL: 1, 'DUV#QA': 1 })]), L = S.first();
    expect(L).toHaveLength(13); expect(where(db, L)).toEqual({ A: 'ที่นอน 6 ฟุต', B: 'ที่นอน 4 / 5 ฟุต', C: 'ที่นอน 3 / 3.5 ฟุต', D: '-', E: 'ท็อปเปอร์ ที่นอนสัตว์', F: 'โต๊ะปรับระดับ', G: 'เก้าอี้', H: 'หมอนสุขภาพ เบาะรองนั่ง', I: 'หมอนหนุน', J: 'ชุดเครื่องนอน ผ้านวม ผ้ารอง', K: 'แก็ดเจ็ต', L: '-', M: 'เบิกของจาก Return', N: 'เบิกของจาก QA' });
  });
  it('เข้าได้หลายอัน อยู่กับอันบนสุด · สลับลำดับแล้วย้ายตาม', () => {
    const db = make([B('A', { M6: 1, PIL: 1 })]), a = st('ที่นอน', { cats: ['mat'] }), b = st('หมอน', { cats: ['pil'] }); expect(where(db, [a, b]).A).toBe('ที่นอน'); expect(where(db, [b, a]).A).toBe('หมอน');
  });
  it('ไม่รับกล่องที่มีของอื่นปน · เพิ่มรหัสเองได้ ยกเว้นรหัสชนะหมวด · เลือกขนส่ง · กล่องละชิ้นเดียว / หลายชิ้น ดูทั้งกล่องไม่ใช่เฉพาะที่เหลือ', () => {
    const db = make([B('A', { PIL: 1 }), B('B', { PIL: 1, DUV: 1 }), B('C', { BOX: 1 }), B('D', { PIL: 2 }, { car: 'Best', pk: { PIL: 1 } }), B('E', { CARE: 1 })]), on = (o) => Object.entries(where(db, [st('x', o)])).filter((e) => e[1] === 'x').map((e) => e[0]).join('');
    expect(on({ cats: ['pil'] })).toBe('ABD'); expect(on({ cats: ['pil'], mix: false })).toBe('AD'); expect(on({ cats: ['pil'], add: ['BOX'] })).toBe('ABCD'); expect(on({ cats: ['pil', 'duv'], cut: ['PIL'] })).toBe('B'); expect(on({ cats: ['pil'], cars: ['Best'] })).toBe('D'); expect(on({ cats: ['pil'], one: '1' })).toBe('A'); expect(on({ cats: ['pil'], one: '2' })).toBe('BD');
    expect(on({})).toBe(''); expect(on({ cats: ['pil'], add: ['PIL'], cut: ['PIL'] })).toBe('');
  });
  it('ที่มาของ: เฉพาะกล่องที่มีของต้องเบิก · ระบุหมวดด้วยก็ได้ · รหัสที่เพิ่มเองใช้กับของเบิกรหัสเดียวกันได้', () => {
    const db = make([B('A', { 'M6#QA': 1 }), B('B', { M6: 1 }), B('C', { 'PIL#RT': 1, M6: 1 }), B('D', { 'PIL#RT': 1 })]), on = (o) => Object.entries(where(db, [st('x', o)])).filter((e) => e[1] === 'x').map((e) => e[0]).join('');
    expect(on({ src: ['QA'] })).toBe('A'); expect(on({ src: ['RT', 'QA'] })).toBe('ACD'); expect(on({ src: ['RT'], cats: ['mat'] })).toBe('C'); expect(on({ add: ['M6'] })).toBe('ABC');
  });
  it('ของจากฐานที่ช่องขาดหรือมีหมวดแปลก ไม่ล้ม · ไม่เคยตั้ง = ชุดเริ่มต้น · ตั้งให้ว่าง = ว่าง', () => {
    expect(S.read([{ id: 'a', n: 'ก', cats: ['mat', 'ไม่มี'], z: ['6'] }, { id: 'b' }, null])).toEqual([st('a', { n: 'ก', cats: ['mat'], z: [6] })]); expect(S.read(undefined)).toEqual(S.first()); expect(S.read(null)).toHaveLength(13); expect(S.read([])).toEqual([]);
    expect(S.read(S.first())).toEqual(S.first()); expect(new Set(S.first().map((s) => s.id)).size).toBe(13); S.first()[2].z.push(9); expect(S.first()[2].z).toEqual([3, 3.5]);
  });
});

describe('แบ่งเป็นใบหยิบ', () => {
  const L = [st('ที่นอน', { cats: ['mat'], max: 2 }), st('หมอน', { cats: ['pil', 'care'], max: 20 })];
  it('ตามกลยุทธ์: เรียงตามลำดับที่ตั้ง ใบละไม่เกินที่ตั้งไว้ รุ่นเดียวกันอยู่ใบเดียวกัน · ไม่เข้ากลยุทธ์อยู่ท้าย · ตั้งจำนวนเองชนะ', () => {
    const db = make([B('A', { PIL: 1 }), B('B', { M6: 1 }), B('C', { M6B: 1 }), B('D', { M6: 1, PIL: 1 }), B('E', { M6: 1 }), B('F', { BOX: 1 })]);
    expect(show(plan(db, L))).toEqual([['ที่นอน', 'KEX', 'B E'], ['ที่นอน', 'KEX', 'D C'], ['หมอน', 'KEX', 'A'], [S.NONE, 'KEX', 'F']]); expect(show(plan(db, L, { max: 0 })).map((x) => x[2])).toEqual(['B E D C', 'A', 'F']);
    expect(plan(db, L)[1]).toEqual({ kind: 'mix', x: { cars: ['KEX'], trucks: [], day: T, g: 'ที่นอน', by: 'st' }, labs: { D: { M6: 1, PIL: 1 }, C: { M6B: 1 } } });
  });
  it('ตามชุดสินค้า: ซ้ำตั้งแต่ 5 กล่องได้ใบของตัวเอง ที่เหลือรวมกัน · ติ๊กมาชุดเดียวไม่ต้องรอครบ 5', () => {
    const db = make([...['A', 'B', 'C', 'D', 'E'].map((i) => B(i, { PIL: 2 })), B('F', { M6: 1 }), B('G', { CARE: 1 })]); expect(show(plan(db, L, { by: 'set' }))).toEqual([['ชุดเดียวกันทั้งใบ', 'KEX', 'A B C D E'], ['รวมชุดที่มีน้อย', 'KEX', 'F G']]);
    const one = make([B('A', { PIL: 2 }), B('B', { PIL: 2 })]), p = plan(one, L, { by: 'set' }); expect(show(p)).toEqual([['ชุดเดียวกันทั้งใบ', 'KEX', 'A B']]); expect(S.same(p[0])).toEqual({ n: 2, it: [{ s: 'PIL', q: 2 }] }); expect(S.same(plan(db, L, { by: 'set' })[1])).toBe(null);
  });
  it('รวมใบเดียวเรียงตามออเดอร์ · บนใบแยกหัวทีละออเดอร์ · ใบแบบอื่นไม่แยก', () => {
    const db = make([B('A', { PIL: 1 }, { so: 'SO-10' }), B('B', { M6: 1 }, { so: 'SO-2', car: 'รถบริษัท', truck: 'คัน 1' }), B('C', { PIL: 1, FRE1: 1 }, { so: 'SO-2', car: 'รถบริษัท', truck: 'คัน 1' })]), p = plan(db, L, { by: 'ord' }); expect(show(p)).toEqual([['หยิบตามออเดอร์', 'KEX+รถบริษัท คัน 1', 'B C A']]);
    expect(S.byOrd(db, p[0]).map((o) => [o.so, o.car, o.truck, o.n, o.rows.map((r) => r.s + r.q).join(' ')])).toEqual([['SO-2', 'รถบริษัท', 'คัน 1', 2, 'M61 PIL1 FRE11'], ['SO-10', 'KEX', '', 1, 'PIL1']]); expect(S.byOrd(db, plan(db, L)[0])).toBe(null);
  });
  it('แยกใบตามขนส่ง เรียงตามรถที่ออกก่อน · แยกทีละคัน คัน 2 มาก่อนคัน 10', () => {
    const db = make([B('A', { PIL: 1 }, { car: 'รถบริษัท', truck: 'คัน 10' }), B('B', { PIL: 1 }, { car: 'รถบริษัท', truck: 'คัน 2' }), B('C', { PIL: 1 }, { car: 'Best' }), B('D', { PIL: 1 })]);
    expect(show(plan(db, L)).map((x) => x[1])).toEqual(['KEX+Best+รถบริษัท คัน 2,คัน 10']); expect(show(plan(db, L, { split: 'car' })).map((x) => x[1])).toEqual(['KEX', 'Best', 'รถบริษัท คัน 2,คัน 10']); expect(show(plan(db, L, { split: 'van' })).map((x) => x[1])).toEqual(['KEX', 'Best', 'รถบริษัท คัน 2', 'รถบริษัท คัน 10']);
  });
  it.each([7, 1234, 98765])('แบ่งแบบไหน ของก็ครบ ไม่มีกล่องไหนหาย ซ้ำ หรือถูกผ่าครึ่ง · ไม่เกินจำนวนที่ตั้ง (สุ่มชุด %i)', (seed) => {
    let z = seed; const R = (n) => Math.floor((z = (z * 1103515245 + 12345) % 2147483648) / 2147483648 * n), K = Object.keys(N), CT = P.CATS.map((c) => c[0]), wrong = [], ok = (v, why) => { if (!v) wrong.push(why); }, some = (a, n) => a.filter(() => !R(n));
    for (let t = 0; t < 40; t++) {
      const db = make(Array.from({ length: 1 + R(40) }, (_, i) => { const it = {}; for (let j = 0; j <= R(3); j++) it[K[R(K.length)] + ['', '', '', '#QA', '#RT'][R(5)]] = 1 + R(3); const pk = {}; Object.keys(it).forEach((s) => { if (!R(4)) pk[s] = 1 + R(it[s]); }); return B('U' + i, it, { so: 'SO-' + R(25), car: CARS[R(4)], truck: R(2) ? 'คัน ' + R(12) : '', pk: Object.keys(pk).length ? pk : null, st: ['wait', 'wait', 'hold', 'done', 'cancel'][R(5)] }); }));
      const rule = R(3) ? Array.from({ length: R(6) }, (_, i) => st('g' + i, { cats: some(CT, 4), z: some([3.5, 5, 6], 3), add: some(K, 8), cut: some(K, 8), src: some(['QA', 'RT'], 6), cars: some(CARS, 6), one: ['', '', '1', '2'][R(4)], mix: !!R(4), max: [0, 1, 4, 12][R(4)] })) : S.first(), l = jobs(db), want = JSON.stringify(Object.fromEntries(l.map((x) => [x.u.id, x.items.map((i) => i.s + i.q).sort()]).sort((a, b) => (a[0] < b[0] ? -1 : 1))));
      const by = S.sort(db, rule, l); ok(Array.from(by.values()).reduce((a, x) => a + x.length, 0) === l.length, [t, 'แบ่งกลยุทธ์']);
      S.WAYS.forEach((w) => [-1, 0, 3].forEach((max) => ['one', 'car', 'van'].forEach((split) => {
        const p = plan(db, rule, { by: w, max, split }), got = p.flatMap((x) => Object.entries(x.labs)), why = [t, w, max, split]; ok(new Set(got.map((g) => g[0])).size === got.length, why.concat('กล่องซ้ำ'));
        ok(JSON.stringify(Object.fromEntries(got.map(([i, q]) => [i, Object.keys(q).map((s) => s + q[s]).sort()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)))) === want, why.concat('ของไม่ครบ')); if (max > 0) ok(p.every((x) => Object.keys(x.labs).length <= max), why.concat('เกินที่ตั้ง')); if (split !== 'one') ok(p.every((x) => x.x.cars.length === 1), why.concat('ปนขนส่ง')); if (split === 'van') ok(p.every((x) => x.x.trucks.length < 2), why.concat('ปนคัน'));
        p.forEach((x) => { const n = P.sumOf(P.rowsOf(db, x)), lay = P.layout(db, P.rowsOf(db, x), 'mix').reduce((a, y) => a + y.q, 0), o = S.byOrd(db, x); ok(n === lay && (!o || o.reduce((a, y) => a + P.sumOf(y.rows), 0) === n), why.concat('ยอดบนใบ')); });
      })));
    }
    expect(wrong).toEqual([]);
  });
});

describe('ดูงานสามทาง', () => {
  const db = make([B('A', { PIL: 2 }), B('B', { PIL: 2 }, { so: 'SO-A' }), B('C', { PIL: 1, M6: 1 }), B('D', { M6: 1 }, { so: 'SO-C' })]), l = jobs(db);
  it('ชุดที่เหมือนกันทุกชิ้น · ทุกกล่องที่มีสินค้านี้ · ทั้งออเดอร์', () => {
    expect(S.sets(l).map((x) => [x.k, ids(x.l)])).toEqual([['PIL*2', 'A B'], ['M6*1+PIL*1', 'C'], ['M6*1', 'D']]); expect(S.skus(l).map((x) => [x.k, x.it[0].q, ids(x.l)])).toEqual([['PIL', 5, 'A B C'], ['M6', 2, 'C D']]);
    expect(S.ords(l).map((x) => [x.k, ids(x.l), x.it.map((i) => i.s + i.q).join(' ')])).toEqual([['SO-A', 'A B', 'PIL4'], ['SO-C', 'C D', 'M62 PIL1']]); expect(S.qty(l)).toBe(7);
  });
});

describe('ตั้งกลยุทธ์', () => {
  const db = make([B('A', { M6: 1 }), B('B', { M6: 1, PIL: 1 }), B('C', { PIL: 1 }), B('D', { BOX: 1, M6: 1 }), B('E', { BOX: 2 }), B('F', { TAPE: 1, BOX: 1 })]), L = [st('ที่นอน', { cats: ['mat'] }), st('หมอน', { cats: ['pil'] })], l = jobs(db);
  it('ก่อนบันทึกบอกว่าได้กี่กล่อง กี่กล่องอยู่กับอันบน และดึงมาจากอันไหน', () => {
    const at = (s, i) => { const r = S.now(db, L, s, i, l); return [ids(r.l), r.lost, r.took]; };
    expect(at(st('ใหม่', { id: '', cats: ['pil'] }), 0)).toEqual(['B C', [], [['ที่นอน', 1], ['หมอน', 1]]]); expect(at(L[1], 1)).toEqual(['C', [['ที่นอน', 1]], []]); expect(at(st('ใหม่', { id: '' }), 0)).toEqual(['', [], []]); expect(at({ ...L[0], cut: ['M6'] }, 0)).toEqual(['', [], []]);
  });
  it('ของที่ยังไม่มีกลยุทธ์รับ ถามเฉพาะตัวที่ยังไม่รู้จัก · ของมีกลยุทธ์แล้วแต่ติดเงื่อนไข ไม่ถามซ้ำ', () => {
    const none = S.sort(db, L, l).get(''); expect(ids(none)).toBe('E F'); expect(S.loose(db, L, none)).toEqual(['BOX', 'TAPE']); const M = [st('หมอน Best', { cats: ['pil'], cars: ['Best'] })]; expect(S.loose(db, M, jobs(db).filter((x) => x.u.id === 'C'))).toEqual([]);
  });
  it('รายชื่อสินค้าในกลยุทธ์ · ไซซ์ให้เลือกรวมไซซ์ที่มีขายจริง · กติกาเป็นคำพูด · บันทึกไม่ได้ถ้ายังไม่เลือกอะไร', () => {
    expect(S.goods(db, L[0])).toEqual(['M6', 'M35', 'M5', 'M', 'M6B'].sort((a, b) => N[a].localeCompare(N[b], 'th', { numeric: true }))); expect(S.sizes(db)).toEqual([3, 3.5, 4, 5, 6]);
    expect(S.say(st('x', { cats: ['mat'], z: [6, 5], add: ['PIL'], cars: ['KEX'], one: '1', max: 8 }))).toBe('ที่นอน 5 / 6 ฟุต · เพิ่มเอง 1 รหัส · KEX · กล่องละชิ้นเดียว · ใบละไม่เกิน 8 กล่อง'); expect(S.say(st('x', { src: ['RT'], mix: false, max: 0 }))).toBe('ของที่ต้องเบิกจาก Return · ไม่รับกล่องที่มีของอื่นปน');
    expect([st('', { cats: ['mat'] }), st('ก'), st('ก', { cats: ['mat'] }), st('ก', { add: Array.from({ length: 501 }, (_, i) => 'A' + i) })].map((s) => S.check(s).slice(0, 8))).toEqual(['ใส่ชื่อก', 'เลือกหมว', '', 'เพิ่มหรื']);
  });
});
