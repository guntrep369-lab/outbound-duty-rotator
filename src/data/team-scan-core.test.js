/**
 * public/team/scan/scan-core.js — กติกาการยิงตรวจสินค้า (ไม่มีหน้าจอ ไม่มีเน็ต)
 * ชุดนี้ย้ายมาจากแบบร่างที่อนุมัติแล้ว + ของที่เพิ่มตอนทำจริง (เหตุการณ์ / ยึดใบ / ข้อมูลกลางเปลี่ยนกลางคัน)
 */
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';

const C = globalThis.ScanCore;
const P = {
  BED5: { n: 'ที่นอน A 5 ฟุต', bars: ['2000000000015'] }, BED6: { n: 'ที่นอน A 6 ฟุต', bars: ['2000000000022'] }, PIL: { n: 'หมอน B', bars: ['2000000000039'] },
  PR5: { n: 'ผ้ารอง D 5 ฟุต', bars: ['2000000000053'] }, PR6: { n: 'ผ้ารอง D 6 ฟุต', bars: ['2000000000060'] }, DUV: { n: 'ผ้านวม C 6 ฟุต', bars: ['2000000000046'] },
};
const i = (o) => Object.entries(o).map(([s, q]) => ({ s, q }));
const LABELS = () => [
  { code: 'TEST0001001', so: 'SO-1', car: 'KEX', items: i({ PIL: 2, PR5: 1 }) }, { code: 'TEST0001002', so: 'SO-1', car: 'KEX', items: i({ BED5: 1 }) },
  { code: 'TEST0001003', so: 'SO-2', car: 'KEX', st: 'cancel', items: i({ BED5: 1 }) }, { code: 'TEST0001004', so: 'SO-3', car: 'KEX', st: 'post', to_day: '2026-12-27', items: i({ PIL: 1 }) },
  { code: 'TEST0001005', so: 'SO-4', car: 'KEX', items: i({ BED5: 1 }) },
  { id: 'SO-5#1', code: 'SO-5', so: 'SO-5', car: 'Business Idea', items: i({ BED5: 1 }) }, { id: 'SO-5#2', code: 'SO-5', so: 'SO-5', car: 'Business Idea', items: i({ PIL: 2 }) },
  { code: 'SO-6/1', so: 'SO-6', car: 'รถบริษัท', items: i({ BED6: 1 }) }, { code: 'SO-6/G', so: 'SO-6', car: 'รถบริษัท', multi: true, items: i({ DUV: 1, PIL: 6 }) },
];
let t = Date.parse('2026-12-25T03:00:00Z');
function mk(labels) {
  const db = C.create({ products: P, labels: labels || LABELS(), cartons: ['S', 'M'] }), a = C.station('a', 'โต๊ะ 1'), b = C.station('b', 'PDA 2');
  a.wall = Array(3).fill(null); b.wall = Array(3).fill(null);
  return { db, a, b, id: (k) => C.byId(db, k) };
}
const run = (x, st, ...codes) => { let r; codes.forEach((k) => { r = C.scan(x.db, st, k, t += 1000); }); return r; };
const kinds = (x) => x.db.ev.map((e) => e.k);

describe('KEX: Tracking เดียวหลายกล่อง', () => {
  const kex = (items, o) => mk([{ code: 'K1', so: 'SO-9', car: 'KEX', multi: true, items: i(items), ...o }]);
  it('ยิงใบเดิมซ้ำตอนกล่องมีของแล้ว = กล่องถัดไป · กล่องยังว่างไม่ขึ้นซ้ำ · ยิงเลขออเดอร์ไม่นับ · จบบอกว่ากี่กล่อง', () => {
    const x = kex({ BED5: 2, PIL: 1 }); let r = run(x, x.a, 'K1', 'K1'); expect([r.sound, x.id('K1').boxes.length]).toEqual(['warn', 1]);
    r = run(x, x.a, 'BED5', 'SO-9'); expect(x.id('K1').boxes).toHaveLength(1); r = run(x, x.a, 'K1'); expect([r.sound, r.view.t, r.view.s, r.say]).toEqual(['open', 'กล่องที่ 2', 'อีก 2 ชิ้น', 'กล่องที่ 2']);
    r = run(x, x.a, 'K1'); expect([r.sound, x.id('K1').boxes.length]).toEqual(['warn', 2]);
    r = run(x, x.a, 'BED5', 'K1', 'PIL'); expect([r.sound, r.view.s]).toEqual(['done', '3 ชิ้น 3 กล่อง วางกอง KEX']); expect(x.id('K1').boxes).toEqual([{ BED5: 1 }, { BED5: 1 }, { PIL: 1 }]);
  });
  it('ชิ้นเดียวไม่มีเรื่องกล่อง · ใส่กล่องเดียวหมดก็ได้ · เริ่มใหม่ล้างกล่องด้วย', () => {
    const x = kex({ PIL: 1 }); expect(run(x, x.a, 'K1', 'CMD-BOX').view.t).toBe('ใบนี้มีกล่องเดียว'); expect(run(x, x.a, 'PIL').view.s).toBe('1 ชิ้น วางกอง KEX');
    const y = kex({ PIL: 3 }); expect(run(y, y.a, 'K1', 'PIL', 'K1', 'CMD-REDO', 'PIL', 'PIL', 'PIL').view.s).toBe('3 ชิ้น วางกอง KEX');
  });
  it('ใบของแถมรถบริษัทใช้เลขร่วมกับใบที่นอน ยิงซ้ำไม่ขึ้นกล่อง', () => { const x = mk([{ id: 'XX-1#TG', code: 'XX-1', so: 'XX-1', car: 'รถบริษัท', multi: true, items: i({ PIL: 3 }) }]); run(x, x.a, 'XX-1', 'PIL', 'XX-1'); expect(x.id('XX-1#TG').boxes).toHaveLength(1); });
});

describe('ของพิเศษไม่มีบาร์โค้ด', () => {
  const Z = 'NOSKU-ABC', Y = 'NOSKU-DEF', one = (items, o) => { const x = mk([{ code: 'K1', so: 'SO-9', car: 'KEX', items: i(items), ...o }, { code: 'K2', so: 'SO-8', car: 'KEX', items: i({ PIL: 1 }) }]); C.addProduct(x.db, Z, { n: 'ถุงคลุม' }); C.addProduct(x.db, Y, { n: 'ใบเบิก' }); return x; }, tick = (x, s) => C.tick(x.db, x.a, 'K1', s || '', t += 1000);
  it('ยังไม่กด ใบไม่ครบ · ยิงของครบแล้วจอบอกให้กด · กดแล้วจบ จดว่าคนกดเอง', () => {
    const x = one({ PIL: 1, [Z]: 2 }); expect(run(x, x.a, 'K1').view.t).toBe('ยิงของ 3 ชิ้น'); let r = run(x, x.a, 'PIL'); expect([r.sound, r.view.t, r.say]).toEqual(['ok', 'เหลือของไม่มีบาร์โค้ด', 'เหลือของพิเศษ']); expect(x.id('K1').st).toBe('wait');
    r = tick(x); expect([r.sound, x.id('K1').st, x.id('K1').got[Z]]).toEqual(['done', 'done', 2]); expect(kinds(x)).toEqual(['open', 'ok', 'hand', 'done']);
  });
  it('กดก่อนยิงของก็ได้ · กดทีละอย่าง · ยิงแผ่นคำสั่งแทนกดได้ · ใบที่ไม่มีของพิเศษ กดแล้วไม่เกิดอะไร', () => {
    const x = one({ PIL: 1, [Z]: 1, [Y]: 1 }); run(x, x.a, 'K1'); expect(tick(x, Z).view.t).toBe('อีก 2 ชิ้น'); run(x, x.a, 'PIL'); expect(run(x, x.a, 'CMD-TICK').sound).toBe('done');
    expect(run(x, x.a, 'CMD-TICK').sound).toBe('warn'); run(x, x.a, 'K2'); expect([run(x, x.a, 'CMD-TICK').sound, C.have(x.id('K2'))]).toEqual(['warn', 0]); expect(C.tick(x.db, x.b, 'K2', '', t).sound).toBe('warn'); expect(C.have(x.id('K2'))).toBe(0);
  });
  it('จอล็อกอยู่กดไม่ได้ · ใบที่มีแต่ของพิเศษก็ต้องกด', () => {
    const x = one({ PIL: 1, [Z]: 1 }); run(x, x.a, 'K1', 'BED5'); expect(tick(x).sound).toBe('bad'); expect(x.id('K1').got).toEqual({});
    const y = one({ [Z]: 1 }); expect(run(y, y.a, 'K1').view.t).toBe('เหลือของไม่มีบาร์โค้ด'); expect(tick(y).sound).toBe('done');
  });
  it('แยกช่อง: ยิงใบในช่องแล้วบอกว่าต้องใส่อะไร กดแล้วปิดกล่องเลย · กดจากหน้าช่องก็ได้', () => {
    const go = () => { const x = one({ PIL: 1, [Z]: 1 }); C.mode(x.db, x.a, 'wall', t); run(x, x.a, 'K1', 'PIL'); return x; }; let x = go(), r = run(x, x.a, 'SLOT-01'); expect([r.sound, r.view.t]).toEqual(['ok', 'ช่อง 1 เหลือของพิเศษ']);
    r = run(x, x.a, 'K1'); expect(r.view).toMatchObject({ k: 'warn', s: 'ถุงคลุม', tick: 'K1' }); r = run(x, x.a, 'CMD-TICK'); expect([r.sound, x.id('K1').st, x.a.wall[0]]).toEqual(['done', 'done', null]);
    x = go(); expect(tick(x, Z).view.s).toBe('วางแล้วยิงป้ายช่อง'); run(x, x.a, 'SLOT-01'); expect(tick(x, Z).view.t).toBe('ช่อง 1 ครบ'); expect(run(x, x.a, 'K1').sound).toBe('done');
  });
  it('ชื่อเดียวกับสินค้าที่มีรหัสจริง ไม่ต่อเลขท้ายรหัส', () => { const x = one({ PIL: 1 }); C.addProduct(x.db, Z, { n: 'หมอน B' }); expect([C.twin(x.db, 'PIL'), C.twin(x.db, Z)]).toEqual(['', '']); });
});

describe('ยิงใบ ยิงของ', () => {
  it('ใบก่อน แล้วของครบ', () => {
    const x = mk(); let r = run(x, x.a, 'TEST0001001');
    expect(r.view.t).toBe('ยิงของ 3 ชิ้น');
    r = run(x, x.a, '2000000000039'); expect([r.sound, r.view.t]).toEqual(['ok', 'อีก 2 ชิ้น']);
    r = run(x, x.a, 'PIL', 'PR5'); expect(r.sound).toBe('done'); expect(r.view.s).toMatch(/ยังเหลืออีก 1 ใบ/);
    expect([x.id('TEST0001001').st, x.id('TEST0001002').st, x.id('TEST0001001').sn]).toEqual(['done', 'wait', 'โต๊ะ 1']);
    expect(kinds(x)).toEqual(['open', 'ok', 'ok', 'ok', 'done']);
  });
  it('เสียงถูกไล่สูงขึ้นทีละขั้น', () => {
    const x = mk(); run(x, x.a, 'TEST0001001');
    expect([run(x, x.a, 'PIL').step, run(x, x.a, 'PIL').step]).toEqual([0, 1]);
  });
  it('ของก่อน แล้วใบ', () => {
    const x = mk(); let r = run(x, x.a, 'BED5');
    expect(r.view.k).toBe('hand'); expect(r.view.s).toMatch(/3 ใบ/);
    r = run(x, x.a, 'TEST0001005'); expect(r.sound).toBe('done'); expect(x.a.hand).toEqual([]);
  });
  it('ของก่อนแต่ใบไม่ตรง ต้องล็อก', () => {
    const x = mk(), r = run(x, x.a, 'BED5', 'TEST0001001');
    expect(r.sound).toBe('bad'); expect(x.a.lock).toBeTruthy(); expect(C.have(x.id('TEST0001001'))).toBe(0);
  });
  it('ของในมือ 2 ชิ้นที่ไม่มีใบใช้ร่วมกัน', () => {
    const x = mk(); expect(run(x, x.a, 'BED5', 'PR5').sound).toBe('bad');
    run(x, x.a, 'PR5'); expect(x.a.lock).toBe(null); expect(x.a.hand).toEqual(['BED5']);
  });
  it('ขนาดกล่อง: ยิงก่อนหรือหลังปิดกล่องก็ได้', () => {
    const x = mk(); let r = run(x, x.a, 'TEST0001005', 'BED5', 'BOX-M');
    expect([r.view.k, x.id('TEST0001005').carton]).toEqual(['done', 'M']);
    r = run(x, x.a, 'TEST0001002', 'BOX-S'); expect([r.view.k, x.id('TEST0001002').carton]).toEqual(['open', 'S']);
    expect(run(mk(), C.station('z', 'z'), 'BOX-M').view.t).toMatch(/ยิงใบก่อน/);
  });
  it('นับเอง: ใส่จำนวนที่เหลือทีเดียว ไม่เกินที่ต้องใช้', () => {
    const x = mk(); run(x, x.a, 'SO-6/G', 'PIL');
    const r = C.add(x.db, x.a, x.id('SO-6/G'), 'PIL', 99, t, 'hand');
    expect([r.sound, x.id('SO-6/G').got.PIL]).toEqual(['ok', 6]);
    expect(x.db.ev[x.db.ev.length - 1]).toMatchObject({ k: 'hand', s: 'PIL', n: 5 });
  });
});

describe('ยิงผิด = ล็อกจนเอาออก', () => {
  it('ผิดไซซ์ ล็อก แล้วยิงตัวเดิมเพื่อเอาออก', () => {
    const x = mk(); let r = run(x, x.a, 'TEST0001002', 'BED6');
    expect([r.view.t, r.view.want, r.loop]).toEqual(['ผิดไซซ์', 'BED5', true]);
    r = run(x, x.a, 'BED5'); expect([r.sound, r.again]).toEqual(['bad', true]); expect(C.have(C.cur(x.db, x.a))).toBe(0);
    r = run(x, x.a, 'BED6'); expect(r.stop).toBe(true); expect(x.a.lock).toBe(null);
    expect(run(x, x.a, 'BED5').sound).toBe('done');
    expect(x.db.ev.find((e) => e.k === 'size')).toMatchObject({ s: 'BED6', x: { want: 'BED5' }, l: 'TEST0001002' });
  });
  it('เกินจำนวน', () => {
    const x = mk(), r = run(x, x.a, 'TEST0001001', 'PIL', 'PIL', 'PIL');
    expect(r.view.t).toBe('เกินจำนวน'); expect(x.id('TEST0001001').got.PIL).toBe(2);
  });
  it('ไม่รู้จัก: ไม่นับ ไม่ใช่เสียงถูก ยิงต่อได้ — จับคู่แล้วใช้ได้เลย', () => {
    const x = mk(); let r = run(x, x.a, 'TEST0001002', '8850000000001');
    expect(r.sound).toBe('warn'); expect(C.have(C.cur(x.db, x.a))).toBe(0);
    expect(x.db.ev[x.db.ev.length - 1]).toMatchObject({ k: 'unknown', s: '8850000000001', l: 'TEST0001002' });
    r = run(x, x.a, 'BED5'); expect(r.sound).toBe('done');
    C.addProduct(x.db, 'BED5', { bars: ['8850000000001'] });
    expect(run(x, x.a, 'TEST0001005', '8850000000001').sound).toBe('done');
  });
  it('อ่านไม่ครบ / อ่านติดกัน ไม่เปิดใบมั่ว', () => {
    const x = mk();
    expect(run(x, x.a, 'TEST00010').view.t).toMatch(/อ่านไม่ครบ/); expect(x.a.cur).toBe(null);
    expect(run(x, x.a, '0001002').view.t).toMatch(/อ่านไม่ครบ/); expect(x.a.cur).toBe(null);
    expect(run(x, x.a, 'TEST0001002PIL').view.t).toMatch(/ติดกัน/); expect(x.a.cur).toBe(null);
    expect(x.db.ev).toEqual([]);
  });
  it('หน้าตาเหมือนใบแต่ไม่มีในไฟล์ แยกจากบาร์โค้ดสินค้าที่ไม่รู้จัก', () => {
    const x = mk(), r = run(x, x.a, 'TEST0009999');
    expect(r.view.t).toBe('ใบนี้ไม่อยู่ในไฟล์'); expect(kinds(x)).toEqual(['nolabel']);
  });
  it('ยิงว่าง / ช่องว่าง ไม่เกิดอะไร', () => { const x = mk(); expect(run(x, x.a, '  ').sound).toBe(''); expect(x.db.ev).toEqual([]); });
});

describe('ใบที่ห้ามแพ็ก', () => {
  it('ยกเลิก เลื่อน ตรวจแล้ว', () => {
    const x = mk(); expect(run(x, x.a, 'TEST0001003').view.t).toBe('ใบนี้ยกเลิก'); expect(run(x, x.a, 'BED5').sound).toBe('bad'); run(x, x.a, 'CMD-GO');
    expect(run(x, x.a, 'TEST0001004').view.t).toMatch(/27\/12/); run(x, x.a, 'TEST0001004'); expect(x.a.lock).toBe(null);
    run(x, x.a, 'TEST0001005', 'BED5'); expect(run(x, x.b, 'TEST0001005').view.t).toBe('ใบนี้ตรวจแล้ว'); expect(x.b.lock).toBe(null);
  });
  it('ออเดอร์เดิมมาในเลขใบใหม่: ล็อกและบอกว่ารอหัวหน้า ไม่ใช่บอกว่ายกเลิก · หัวหน้าเลือกแล้วแพ็กได้ / เลิกถาม · จดยกเลิกจากแชทก็เลิกถาม', () => {
    const R = (code, re) => ({ code, so: 'SO-1', car: 'KEX', st: 'cancel', src: 'hand', re, items: i({ PIL: 1 }) }), x = mk([R('TEST0002001', { l: 'A', c: 'A', st: 'done', at: '2026-12-20T03:00:00Z' }), R('TEST0002002', { l: 'B', c: 'B', st: 'wait', same: true }), R('TEST0002003', { l: 'A', c: 'A', st: 'done' })]);
    let r = run(x, x.a, 'TEST0002001'); expect([r.sound, r.view.t]).toEqual([run(mk(), C.station('z', 'z'), 'TEST0001003').sound, 'ใบนี้รอหัวหน้าเช็ก']); expect(r.view.s).toMatch(/เคยส่งแล้ว 20\/12 อย่าเพิ่งแพ็ก/); run(x, x.a, 'TEST0002001');
    expect(run(x, x.a, 'TEST0002002').view.s).toMatch(/มีใบเดิมอยู่แล้ว/); run(x, x.a, 'TEST0002002'); expect(C.chores(x.db).re.map((u) => u.id)).toEqual(['TEST0002001', 'TEST0002002', 'TEST0002003']);
    C.emit(x.db, x.a, t, 'restore', 'TEST0002001'); C.emit(x.db, x.a, t, 'set-cancel', 'TEST0002002'); expect(C.chores(x.db).re.map((u) => u.id)).toEqual(['TEST0002003']);
    expect(run(x, x.a, 'TEST0002001', 'PIL').sound).toBe('done'); expect(run(x, x.a, 'TEST0002002').view.t).toBe('ใบนี้ยกเลิก');
  });
  it('ใบที่เลื่อนมาถึงวันแล้ว ตรวจได้เลย ไม่ต้องรอหัวหน้า', () => {
    const x = mk(); t = Date.parse('2026-12-27T01:00:00Z');
    expect(run(x, x.a, 'TEST0001004', 'PIL').sound).toBe('done'); expect(kinds(x)).toEqual(['due', 'open', 'ok', 'done']);
    t = Date.parse('2026-12-25T03:00:00Z');
  });
  it('สองเครื่องถือใบเดียวกันไม่ได้ — กดเอามาทำต่อได้ อีกเครื่องรู้เอง', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL');
    let r = run(x, x.b, 'TEST0001001'); expect(r.view.t).toMatch(/โต๊ะ 1 ถือ/); expect(r.view.take).toBe('TEST0001001'); expect(x.b.cur).toBe(null);
    r = C.take(x.db, x.b, r.view.take, t); expect(r.view.t).toBe('อีก 2 ชิ้น'); expect(x.b.cur).toBe('TEST0001001');
    r = C.settle(x.db, x.a, t); expect(r.view.t).toBe('PDA 2 เอาใบนี้ไปทำต่อแล้ว'); expect(x.a.cur).toBe(null);
    expect(run(x, x.b, 'PIL', 'PR5').sound).toBe('done');
  });
  it('ใบเดิมยังไม่ครบ ห้ามข้าม / ยังไม่ยิงของเลยข้ามได้', () => {
    const x = mk(); run(x, x.a, 'TEST0001001'); expect(run(x, x.a, 'TEST0001002').sound).toBe('open'); expect(x.id('TEST0001001').open).toBe(null);
    run(x, x.a, 'TEST0001001', 'PIL'); expect(run(x, x.a, 'TEST0001005').view.t).toMatch(/ยังไม่ครบ/); expect(x.a.cur).toBe('TEST0001001');
    run(x, x.b, 'TEST0001005'); expect(C.take(x.db, x.a, 'TEST0001005', t).view.t).toMatch(/ยังไม่ครบ/);
  });
  it('พักไว้ แล้วต่ออีกเครื่อง ยอดไม่หาย', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL', 'CMD-HOLD'); expect(x.id('TEST0001001').st).toBe('hold');
    expect(run(x, x.b, 'TEST0001001').view.t).toBe('อีก 2 ชิ้น'); expect(run(x, x.b, 'PIL', 'PR5').sound).toBe('done');
    expect(kinds(x)).toContain('resume');
  });
  it('ปิดหน้าแล้วเปิดใหม่ ใบที่ถือค้างกลับมา', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL');
    const a2 = C.station('a', 'โต๊ะ 1'); expect(C.adopt(x.db, a2).id).toBe('TEST0001001'); expect(a2.view.t).toBe('อีก 2 ชิ้น');
    expect(C.adopt(x.db, C.station('c', 'PDA 3'))).toBe(null);
  });
});

describe('เลขเดียวหลายกล่อง / หลายกล่องในใบเดียว', () => {
  const BI = (o) => ({ code: 'XX-1', so: 'XX-1', car: 'Business Idea', ...o });
  it('Best ออเดอร์เดียวหลายใบ: ยิงเลขออเดอร์ไม่เดาว่าใบไหน ให้ยิงเลขบนใบ · เหลือใบเดียวเปิดให้เลย', () => {
    const x = mk([1, 2].map((n) => ({ code: '9900000000000' + n, so: 'XX-9', car: 'Best', items: i({ BED5: 1 }) })));
    let r = run(x, x.a, 'XX-9'); expect([r.sound, r.view.t]).toEqual(['warn', 'ออเดอร์นี้มี 2 ใบ']); expect(x.a.cur).toBe(null); expect(x.db.ev).toEqual([]);
    r = run(x, x.a, '99000000000002', 'BED5'); expect(r.view.s).toBe('1 ชิ้น วางกอง Best · ออเดอร์นี้ยังเหลืออีก 1 ใบ');
    expect(run(x, x.a, 'XX-9').sound).toBe('open'); expect(x.a.cur).toBe('99000000000001');
  });
  it('ออเดอร์เดียวแบ่งส่งสองขนส่ง: ถือใบ Business Idea อยู่ หยิบของของใบ KEX ต้องเตือน ไม่สลับใบให้เอง', () => {
    const x = mk([BI({ id: 'XX-1', items: i({ BED5: 1 }) }), { code: 'KEX1', so: 'XX-1', car: 'KEX', items: i({ PIL: 1 }) }]);
    run(x, x.a, 'XX-1'); expect(x.a.cur).toBe('XX-1'); expect(run(x, x.a, 'PIL').sound).toBe('bad'); expect(x.a.cur).toBe('XX-1');
  });
  it('หยิบของก่อน แล้วยิงเลขที่มีหลายกล่อง = เปิดกล่องที่ตรงกับของในมือ', () => {
    const x = mk([BI({ id: 'XX-1', items: i({ BED5: 1, DUV: 1 }) }), BI({ id: 'XX-1#2', items: i({ BED5: 1, PIL: 1 }) })]);
    expect(run(x, x.a, 'BED5', 'PIL', 'XX-1').sound).toBe('done'); expect(x.id('XX-1#2').st).toBe('done'); expect(x.id('XX-1').st).toBe('wait');
  });
  it('ยกเลิกจากแชทด้วยเลขออเดอร์ = โดนทุกกล่องทุกขนส่ง · ใบที่ตรวจวันอื่นบอกวันที่', () => {
    const x = mk([BI({ id: 'XX-1', items: i({ BED5: 1 }) }), BI({ id: 'XX-1#2', items: i({ PIL: 1 }) }), { code: 'KEX1', so: 'XX-1', car: 'KEX', items: i({ PIL: 1 }) }, { code: 'KEX2', so: 'XX-2', car: 'KEX', st: 'done', at: '2026-12-20T03:00:00Z', sn: 'โต๊ะ 1', items: i({ PIL: 1 }) }]);
    expect(C.findAll(x.db, ['xx-1']).hit.map((u) => u.id)).toEqual(['XX-1', 'XX-1#2', 'KEX1']); expect(C.findAll(x.db, ['XX-1#2']).hit).toHaveLength(1);
    expect(run(x, x.a, 'KEX2').view.s).toMatch(/^วันที่ 20\/12 /);
  });
  it('Business Idea เลือกกล่องจากของ', () => {
    const x = mk(); run(x, x.a, 'SO-5', 'PIL'); expect(x.a.cur).toBe('SO-5#2'); expect(run(x, x.a, 'PIL').sound).toBe('done');
    run(x, x.a, 'SO-5'); expect(x.a.cur).toBe('SO-5#1'); expect(run(x, x.a, 'BED5').sound).toBe('done');
    expect(run(x, x.a, 'SO-5').view.t).toBe('ใบนี้ตรวจแล้ว');
  });
  it('QR ต่อกล่องของ Business Idea (-B2) เปิดกล่องนั้นตรงตัว หยิบของของอีกกล่องต้องแดง ไม่สลับใบให้', () => {
    const two = () => mk([BI({ id: 'XX-1', items: i({ BED5: 1 }) }), BI({ id: 'XX-1#2', items: i({ PIL: 1 }) })]), x = two();
    expect(run(x, x.a, 'XX-1-B2').sound).toBe('open'); expect(x.a.cur).toBe('XX-1#2'); expect(run(x, x.a, 'BED5').sound).toBe('bad'); expect(x.id('XX-1').st).toBe('wait'); expect(run(x, x.a, 'BED5', 'PIL').sound).toBe('done'); expect(x.id('XX-1#2').st).toBe('done');
    expect(run(x, x.a, 'xx-1-b1').sound).toBe('open'); expect(x.a.cur).toBe('XX-1'); expect(run(x, x.a, 'BED5').sound).toBe('done');
    const y = mk([BI({ id: 'XX-12345', code: 'XX-12345', so: 'XX-12345', items: i({ BED5: 1, PIL: 1 }) })]); expect(run(y, y.a, 'XX-12345-B2').sound).toBe('open'); expect(y.a.cur).toBe('XX-12345');   // ในระบบยังไม่แยกกล่อง
    expect(run(y, y.b, 'XX-12399-B2').view.t).toBe(run(y, y.b, 'XX-12399').view.t); expect(C.resolve(y.db, 'XX-12399-B2').type).toBe('nolabel');
    const k = mk([{ code: 'KEX-B1', so: 'XX-1', car: 'KEX', items: i({ PIL: 1 }) }]); expect(run(k, k.a, 'KEX-B1').sound).toBe('open');   // เลขที่ลงท้ายแบบนี้จริง ๆ มาก่อน
  });
  it('ไฟล์บังคับขนาดกล่อง: กดกล่องผิดขนาดเตือน ไม่จด · กดถูกจดตามปกติ · ใบที่ไม่บังคับกดอะไรก็ได้', () => {
    const x = mk([BI({ id: 'XX-1', note: 'ใส่กล่อง M / โทรก่อน', items: i({ PIL: 1 }) }), BI({ id: 'XX-2', code: 'XX-2', so: 'XX-2', items: i({ PIL: 1 }) })]), [s, m] = Object.keys(x.db.cartons); expect([C.wants(x.id('XX-1')), C.wants(x.id('XX-2')), C.wants(null)]).toEqual(['M', '', '']);
    run(x, x.a, 'XX-1', 'PIL'); let r = run(x, x.a, s); expect([r.sound, r.say]).toEqual(['warn', 'ต้องใช้กล่อง M']); expect(x.id('XX-1').carton || '').toBe(''); r = run(x, x.a, m); expect(r.sound).not.toBe('warn'); expect(x.id('XX-1').carton).toBe('M');
    run(x, x.a, 'XX-2', 'PIL', s); expect(x.id('XX-2').carton).toBe('S');
  });
  it('รถบริษัท QR เลขออเดอร์เปล่า + ขึ้นกล่องใหม่', () => {
    const x = mk(); run(x, x.a, 'SO-6', 'PIL'); expect(x.a.cur).toBe('SO-6/G');
    run(x, x.a, 'PIL', 'PIL', 'CMD-BOX', 'PIL', 'PIL', 'PIL'); expect(run(x, x.a, 'DUV').sound).toBe('done');
    expect(x.id('SO-6/G').boxes).toEqual([{ PIL: 3 }, { PIL: 3, DUV: 1 }]);
  });
  /* ใบรถบริษัทจากตัวอ่านไฟล์: เลขบนใบ = เลขออเดอร์ทุกใบ */
  const TR = (id, items, o) => ({ id, code: 'XX-6', so: 'XX-6', car: 'รถบริษัท', truck: 'รถ 1', lab: 'ที่นอน', items: i(items), ...o }), vans = () => mk([TR('XX-6#T1', { BED6: 1 }), TR('XX-6#T2', { BED5: 1 }), TR('XX-6#TG', { PIL: 4, DUV: 1 }, { lab: 'ของแถม', multi: true })]);
  it('รถบริษัท: ยิงเลขออเดอร์แล้วยังไม่รู้ว่าใบไหน จอบอกให้ยิงของ · ของชิ้นแรกเลือกใบให้ · ของแถมแบ่งกล่องแล้วจบที่กองรถ', () => {
    const x = vans(); let r = run(x, x.a, 'XX-6'); expect(r.view).toMatchObject({ k: 'open', t: 'ยิงของชิ้นแรก', pick: ['XX-6#T1', 'XX-6#T2', 'XX-6#TG'] });
    r = run(x, x.a, 'BED5'); expect([r.sound, r.view.label, r.view.s]).toEqual(['done', 'XX-6#T2', '1 ชิ้น วางกอง รถ 1 · ออเดอร์นี้ยังเหลืออีก 2 ใบ']);
    run(x, x.a, 'XX-6', 'PIL', 'PIL', 'PIL', 'PIL'); expect(x.a.cur).toBe('XX-6#TG'); expect(run(x, x.a, 'CMD-BOX').view.pick).toBeUndefined(); r = run(x, x.a, 'DUV'); expect(r.view.s).toBe('5 ชิ้น 2 กล่อง เขียนเลขกล่องด้วย วางกอง รถ 1 · ออเดอร์นี้ยังเหลืออีก 1 ใบ');
    r = run(x, x.a, 'XX-6'); expect(r.view.t).toBe('ยิงของ 1 ชิ้น'); expect(run(x, x.a, 'BED6').sound).toBe('done'); expect(run(x, x.a, 'XX-6').view.t).toBe('ใบนี้ตรวจแล้ว');
    expect(x.db.ev.some((e) => e.no)).toBe(false);
  });
  it('รถบริษัท: ของที่ไม่อยู่ในใบไหนของออเดอร์ = ผิด · ใบของชิ้นนั้นอยู่เครื่องอื่น = บอกว่าใครถือ ไม่ใช่บอกว่าผิด', () => {
    const x = vans(); run(x, x.a, 'XX-6', 'BED5'); run(x, x.a, 'XX-6', 'PIL'); const r = run(x, x.b, 'XX-6'); expect(r.view.pick).toBeUndefined(); expect(x.b.cur).toBe('XX-6#T1');
    expect(run(x, x.b, 'DUV').view).toMatchObject({ k: 'warn', t: 'โต๊ะ 1 ถือใบของชิ้นนี้อยู่', take: 'XX-6#TG' }); expect(run(x, x.b, 'PR5').view.t).toBe('ไม่ใช่ของใบนี้'); run(x, x.b, 'CMD-GO'); expect(run(x, x.b, 'BED6').sound).toBe('done');
  });
  it('รถบริษัท: แตะเลือกใบเองได้ · เลือกแล้วยิงของใบอื่นยังถือว่าผิด · ยังไม่รู้ใบ กล่องใหม่ยังไม่มีผล', () => {
    const x = vans(); run(x, x.a, 'XX-6'); expect(run(x, x.a, 'CMD-BOX').view.t).toBe('ใบนี้มีกล่องเดียว'); C.pick(x.db, x.a, 'XX-6#TG', t); expect(x.a.view).toMatchObject({ k: 'open', t: 'ยิงของ 5 ชิ้น' }); expect(run(x, x.a, 'BED6').view.t).toBe('ไม่ใช่ของใบนี้');
    run(x, x.a, 'CMD-GO'); const v = x.a.view; C.pick(x.db, x.a, 'XX-6#T1', t); expect(x.a.view).toBe(v); expect(x.a.cur).toBe('XX-6#TG');
    expect(['XX-6#TG', 'XX-6#T2', 'XX-1#2', 'KEX1'].map(C.say)).toEqual(['XX-6 ของแถม', 'XX-6 ใบที่ 2', 'XX-1 กล่อง 2', 'KEX1']);
  });
  it('ยกเลิกกล่องเดียว ไม่พากล่องอื่นไปด้วย', () => {
    const x = mk(); C.change(x.db, x.a, ['SO-5#1'], 'cancel', '', t); expect(x.id('SO-5#2').st).toBe('wait');
    expect(run(x, x.a, 'SO-5').sound).toBe('open'); expect(x.a.cur).toBe('SO-5#2');
  });
});

describe('ข้อมูลกลางเปลี่ยนกลางคัน', () => {
  it('ยกเลิกระหว่างที่เครื่องถืออยู่ เครื่องต้องร้อง — กดเอาออกแล้ว = ดึงออกแล้ว', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL');
    const c = C.change(x.db, x.b, ['TEST0001001', 'XX999'], 'cancel', '', t); expect([c.hit.length, c.miss, c.pull.length]).toEqual([1, ['XX999'], 1]);
    const r = C.settle(x.db, x.a, t); expect([r.sound, r.loop, r.view.t]).toEqual(['bad', true, 'ใบนี้เพิ่งยกเลิก']); expect(x.a.lock).toBeTruthy();
    expect(run(x, x.a, 'PIL').sound).toBe('bad'); run(x, x.a, 'CMD-GO'); expect(x.a.view.k).toBe('idle');
    expect([x.id('TEST0001001').pull, x.id('TEST0001001').got]).toEqual([false, {}]);
  });
  it('ยกเลิกหลังตรวจ ต้องดึงกล่อง / คืนใบก่อนดึง = ยังตรวจแล้ว / คืนหลังดึง = ตรวจใหม่', () => {
    const x = mk(); run(x, x.a, 'TEST0001005', 'BED5');
    expect(C.change(x.db, x.b, ['SO-4'], 'cancel', '', t).pull).toHaveLength(1);
    C.emit(x.db, x.b, t, 'restore', 'TEST0001005'); expect(x.id('TEST0001005').st).toBe('done');
    C.change(x.db, x.b, ['SO-4'], 'cancel', '', t);
    expect(run(x, x.a, 'TEST0001005').view.s).toMatch(/ดึงกล่อง/); run(x, x.a, 'CMD-GO'); expect(x.id('TEST0001005').pull).toBe(false);
    expect(run(x, x.a, 'TEST0001005').view.s).toMatch(/อย่าแพ็ก/); run(x, x.a, 'CMD-GO');
    C.emit(x.db, x.b, t, 'restore', 'TEST0001005'); expect(run(x, x.a, 'TEST0001005', 'BED5').sound).toBe('done');
  });
  it('ของในใบเปลี่ยนระหว่างยิง ต้องเอาออกแล้วเริ่มใหม่', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL');
    Object.assign(x.id('TEST0001001'), { items: i({ PIL: 1 }), got: {} });
    const r = C.settle(x.db, x.a, t); expect([r.sound, r.view.t]).toEqual(['bad', 'ของในใบเพิ่งเปลี่ยน']); expect(C.settle(x.db, x.a, t)).toBe(null);
    run(x, x.a, 'CMD-GO'); expect(run(x, x.a, 'PIL').sound).toBe('done');
  });
  it('หัวหน้าสั่งตรวจใหม่ / ใบหายไป / ตรวจจบที่อื่น', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL'); C.emit(x.db, x.b, t, 'reset', 'TEST0001001');
    expect(C.settle(x.db, x.a, t).view.t).toBe('ใบนี้ต้องยิงใหม่');
    run(x, x.a, 'TEST0001005'); C.take(x.db, x.b, 'TEST0001005', t); run(x, x.b, 'BED5');
    expect(C.settle(x.db, x.a, t).view.t).toBe('ใบนี้ตรวจจบแล้วที่ PDA 2'); expect(C.settle(x.db, x.a, t)).toBe(null);
  });
  it('เลขจากแชททั้งก้อน', () => {
    expect(C.codesIn('ยกเลิก TEST0001001 นะคะ\nกับ so-4, (SO-6/1). ขอบคุณค่ะ 5')).toEqual(['TEST0001001', 'SO-4', 'SO-6/1'].filter((x) => /\d{3}/.test(x)));
    expect(C.codesIn('#KEX0001234567# SO-2612001.')).toEqual(['KEX0001234567', 'SO-2612001']);
  });
});

describe('แยกช่อง: สลับโหมด เปิดหน้าใหม่ ข้อมูลเปลี่ยน', () => {
  const W = (x, ...c) => { C.mode(x.db, x.a, 'wall', t); return c.length ? run(x, x.a, ...c) : null; };
  it('สลับไปแยกช่องตอนยิงค้าง = พักให้ · ยังไม่ได้ยิง = คืนใบ · จอแดงสลับไม่ได้', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL'); let r = C.mode(x.db, x.a, 'wall', t); expect([r.view.s, x.id('TEST0001001').st, x.a.cur]).toEqual(['พักใบเดิมไว้แล้ว', 'hold', null]);
    C.mode(x.db, x.a, 'check', t); run(x, x.a, 'TEST0001005'); W(x); expect(x.id('TEST0001005').open).toBe(null); C.mode(x.db, x.a, 'check', t); run(x, x.a, 'TEST0001003'); r = C.mode(x.db, x.a, 'wall', t); expect([x.a.mode, r.sound]).toEqual(['check', 'bad']);
  });
  it('ใบที่พักไว้ลงช่องต่อได้ ของที่ยิงแล้วยังอยู่ · กลับไปโหมดตรวจ ใบในช่องยังเป็นของเรา ยิงซ้ำบอกว่าอยู่ช่องไหน ไม่นับว่าว่าง', () => {
    const x = mk(); run(x, x.a, 'TEST0001001', 'PIL'); expect(W(x, 'TEST0001001').view.s).toBe('2 ชิ้น'); expect(x.id('TEST0001001').got).toEqual({ PIL: 1 });
    C.mode(x.db, x.a, 'check', t); expect(x.a.wall[0]).toBe('TEST0001001'); expect(run(x, x.a, 'TEST0001001').view.t).toBe('ใบนี้อยู่ช่อง 1'); run(x, x.a, 'PR5'); expect(x.a.view.t).toBe('ของช่อง 1'); expect(C.settle(x.db, x.a, t)).toBe(null);
    C.mode(x.db, x.a, 'wall', t); run(x, x.a, 'PIL', 'SLOT-01', 'PR5', 'SLOT-01'); expect(run(x, x.a, 'TEST0001001').sound).toBe('done'); expect(x.db.ev.some((e) => e.no)).toBe(false);
  });
  it('รีเฟรช: ช่องกลับมาเหมือนเดิม · ไม่ดึงใบในช่องมาเป็นใบที่ถืออยู่ · ใบที่คนอื่นเอาไปแล้วไม่กลับมา · ของเปลี่ยนตอนปิดเครื่องยังเตือน', () => {
    const x = mk(); W(x, 'TEST0001001', 'SO-6/G', 'PIL', 'SLOT-01'); const s = JSON.parse(JSON.stringify(C.shelf(x.a))); expect(s.map((k) => k && k.id)).toEqual(['TEST0001001', 'SO-6/G', null]);
    const n = C.station('a', 'โต๊ะ 1'); n.mode = 'wall'; C.adopt(x.db, n, s); expect(n.wall.slice(0, 3)).toEqual(['TEST0001001', 'SO-6/G', null]); expect([n.cur, n.view.k]).toEqual([null, 'idle']); C.adopt(x.db, n, s); expect(n.wall.filter(Boolean)).toHaveLength(2);
    const m = C.station('a', 'โต๊ะ 1'); expect(C.adopt(x.db, m, s)).toBe(null); expect(m.cur).toBe(null);
    C.take(x.db, x.b, 'SO-6/G', t); x.id('TEST0001001').items = i({ PIL: 3 }); x.id('TEST0001001').got = {}; const z = C.station('a', 'โต๊ะ 1'); z.mode = 'wall'; C.adopt(x.db, z, s); expect(z.wall.filter(Boolean)).toEqual(['TEST0001001']);
    expect(C.settle(x.db, z, t).view).toMatchObject({ t: 'ของในใบเพิ่งเปลี่ยน', s: 'เอาของออกจากช่อง 1 แล้วยิงใหม่ทั้งใบ', slot: 1 }); expect(C.settle(x.db, z, t)).toBe(null);
  });
  it('ใบอื่นถูกยกเลิกตอนถือของรอยืนยันช่องอยู่: เอาออกแล้วกลับมาชิ้นที่ค้าง ไม่ลืม', () => {
    const x = mk(); W(x, 'TEST0001001', 'SO-6/G', 'DUV'); expect(x.a.pend.slot).toBe(2); C.change(x.db, x.b, ['TEST0001001'], 'cancel', '', t); let r = C.settle(x.db, x.a, t); expect(r.view).toMatchObject({ t: 'ช่อง 1 ใบนี้เพิ่งยกเลิก', s: 'เอาใบกับของออกจากช่อง' }); expect(x.a.wall[0]).toBe(null);
    expect(run(x, x.a, 'SLOT-02').sound).toBe('bad'); r = run(x, x.a, 'CMD-GO'); expect(r.view).toMatchObject({ k: 'slot', slot: 2 }); expect(run(x, x.a, 'SLOT-02').view.k).toBe('put'); expect(x.id('SO-6/G').got).toEqual({ DUV: 1 });
    run(x, x.a, 'PIL'); C.take(x.db, x.b, 'SO-6/G', t); r = C.settle(x.db, x.a, t); expect(r.view.t).toBe('ช่อง 2 PDA 2 เอาใบนี้ไปทำต่อแล้ว'); expect([x.a.pend, x.a.wall[1]]).toEqual([null, null]);
  });
  it('เอาใบออกจากช่อง: ยังไม่มีของ = คืนใบ · มีของแล้ว = พักพร้อมเหตุผล · ช่องว่างกดแล้วเงียบ', () => {
    const x = mk(); W(x, 'TEST0001001', 'SO-6/G', 'DUV', 'SLOT-02'); C.lift(x.db, x.a, 1, '', t); expect([x.id('TEST0001001').st, x.id('TEST0001001').open]).toEqual(['wait', null]); const r = C.lift(x.db, x.a, 2, 'ของหมด', t); expect(r.view.s).toMatch(/ช่อง 2 ว่างแล้ว พักใบไว้ให้/);
    expect([x.id('SO-6/G').st, x.id('SO-6/G').why, x.a.wall.some(Boolean)]).toEqual(['hold', 'ของหมด', false]); C.lift(x.db, x.a, 3, '', t); expect(x.db.ev.some((e) => e.no)).toBe(false);
  });
  it('รถบริษัท: ยิงเลขออเดอร์ได้ใบของแถมลงช่องก่อน · ยิงซ้ำตอนครบ = ปิดกล่อง · ที่นอนใบเดียวไม่ลงช่อง · เลขออเดอร์ที่มีหลาย Tracking ให้ยิงเลขบนใบ', () => {
    const x = mk([{ id: 'XX-6#T1', code: 'XX-6', so: 'XX-6', car: 'รถบริษัท', items: i({ BED6: 1 }) }, { id: 'XX-6#TG', code: 'XX-6', so: 'XX-6', car: 'รถบริษัท', multi: true, items: i({ PIL: 1, DUV: 1 }) }, { code: 'TEST01', so: 'SO-8', car: 'Best', items: i({ PIL: 2 }) }, { code: 'TEST02', so: 'SO-8', car: 'Best', items: i({ DUV: 2 }) }]);
    W(x, 'XX-6'); expect(x.a.wall[0]).toBe('XX-6#TG'); expect(run(x, x.a, 'XX-6').view.t).toBe('ช่อง 1 ยังไม่ครบ'); run(x, x.a, 'PIL', 'SLOT-01', 'DUV'); expect(run(x, x.a, 'SLOT-01').view.k).toBe('full'); expect(run(x, x.a, 'XX-6').view).toMatchObject({ k: 'done', label: 'XX-6#TG' });
    expect(run(x, x.a, 'XX-6').view).toMatchObject({ k: 'warn', one: 'XX-6#T1' }); expect(run(x, x.a, 'SO-8').view.t).toBe('ออเดอร์นี้มี 2 ใบ'); expect(x.a.wall.some(Boolean)).toBe(false); expect(run(x, x.a, 'SLOT-77').view.t).toBe('ช่อง 77');
  });
  it('เอาใบของเครื่องอื่นมาลงช่องได้ · ถือของรอยืนยันอยู่ห้ามเอาใบใหม่เข้า', () => {
    const x = mk(); run(x, x.b, 'TEST0001001'); W(x); const v = run(x, x.a, 'TEST0001001').view; expect(v.take).toBe('TEST0001001'); C.take(x.db, x.a, v.take, t); expect([x.a.wall[0], x.a.cur]).toEqual(['TEST0001001', null]); run(x, x.b, 'CMD-GO');
    run(x, x.a, 'PIL'); C.take(x.db, x.a, 'TEST0001001', t); C.take(x.db, x.a, 'SO-6/G', t); expect(x.a.wall.filter(Boolean)).toHaveLength(1);
  });
});

describe('แยกช่อง', () => {
  it('ครบวงจร', () => {
    const x = mk(); x.a.mode = 'wall'; let r = run(x, x.a, 'TEST0001001'); expect(r.view.slot).toBe(1);
    r = run(x, x.a, 'SO-6/G'); expect(r.view.slot).toBe(2); r = run(x, x.a, 'PIL'); expect(r.view.t).toBe('ช่อง 1'); expect(run(x, x.a, 'PIL').sound).toBe('warn');
    r = run(x, x.a, 'SLOT-02'); expect(r.view.t).toBe('ผิดช่อง'); expect(C.have(x.id('TEST0001001'))).toBe(0);
    r = run(x, x.a, 'CMD-GO'); expect(r.view.t).toBe('ช่อง 1'); expect(run(x, x.a, 'SLOT-01').view.k).toBe('put');
    run(x, x.a, 'PIL', 'SLOT-02'); expect(x.a.lock).toBeTruthy(); r = run(x, x.a, 'SLOT-01'); expect(r.stop).toBe(true); expect(x.a.lock).toBe(null); expect(x.id('TEST0001001').got.PIL).toBe(2);
    run(x, x.a, 'PIL'); expect(x.a.pend).toBeTruthy(); run(x, x.a, 'CMD-GO'); expect(x.a.pend).toBe(null); expect(x.a.view.k).toBe('idle');
    expect(run(x, x.a, 'TEST0001001').view.t).toMatch(/ยังไม่ครบ/); expect(run(x, x.a, 'PR6').view.t).toBe('ผิดไซซ์'); run(x, x.a, 'PR6');
    expect(run(x, x.a, 'PR5', 'SLOT-1').view.k).toBe('full'); expect(run(x, x.a, 'TEST0001001').sound).toBe('done');
    expect([x.a.wall[0], x.id('TEST0001001').st]).toEqual([null, 'done']);
  });
  it('ใบชิ้นเดียว / เครื่องอื่นหยิบไม่ได้ / ยกเลิกในช่อง', () => {
    const x = mk(); x.a.mode = 'wall'; expect(run(x, x.a, 'TEST0001002').view.t).toMatch(/ชิ้นเดียว/); run(x, x.a, 'TEST0001001');
    expect(run(x, x.b, 'TEST0001001').sound).toBe('warn'); C.change(x.db, x.b, ['TEST0001001'], 'cancel', '', t); C.settle(x.db, x.a, t);
    expect(x.a.wall[0]).toBe(null); run(x, x.a, 'CMD-GO'); expect(run(x, x.a, 'TEST0001001').view.t).toBe('ใบนี้ยกเลิก');
  });
});

describe('ตัวเลขของหัวหน้า', () => {
  it('ยอดวันนี้ไม่ปนของค้างวันก่อน / ของวันหน้า', () => {
    const D = (code, day, o) => ({ code, car: 'KEX', day, items: i({ PIL: 1 }), ...o });
    const x = mk([D('K1', '2026-12-25'), D('K2', '2026-12-25', { st: 'done', at: '2026-12-25T02:00:00Z' }), D('K3', '2026-12-24'), D('K4', '2026-12-26'), D('K5', '2026-12-25', { st: 'cancel', pull: true }),
      D('K6', '2026-12-24', { st: 'done', at: '2026-12-25T01:00:00Z' }), D('K7', '2026-12-25', { st: 'hold' }), D('K8', '2026-12-24', { st: 'post', to_day: '2026-12-25' })]);
    expect(C.lanes(x.db, ['KEX'], '2026-12-25')[0]).toMatchObject({ total: 5, done: 2, left: 3, hold: 1, off: 1, old: 1, next: 1, pull: 1 });
  });
  it('ใกล้ตัดรอบแล้ววันนี้ยังไม่มีไฟล์ = เตือน · มีใบแล้ว / มีไฟล์รอรับ / บอกแล้วว่าวันนี้ไม่มี / ไม่ตั้งเวลา = เงียบ', () => {
    const D = (code, car, day, in_at) => ({ code, car, day, in_at, items: i({ PIL: 1 }) }), at = (hm) => Date.parse('2026-12-25T' + hm + ':00+07:00'), cars = ['KEX', 'Best'], cuts = { KEX: '14:00', Best: '16:00' };
    const x = mk([D('K1', 'KEX', '2026-12-24', '2026-12-24T03:00:00Z')]), go = (hm, o) => C.noFile(x.db, cars, o && 'cuts' in o ? o.cuts : cuts, at(hm), (o && o.acks) || {}, (o && o.inbox) || 0).map((y) => [y.car, y.m]);
    expect(go('13:29')).toEqual([]); expect(go('13:30')).toEqual([['KEX', 30]]); expect(go('15:40')).toEqual([['KEX', -100], ['Best', 20]]); expect(go('15:40', { inbox: 1 })).toEqual([]); expect(go('15:40', { cuts: undefined })).toEqual([]); expect(go('15:40', { cuts: { KEX: '14:00' } })).toEqual([['KEX', -100]]);
    expect(go('15:40', { acks: { 'cut:KEX:2026-12-25': '' } })).toEqual([['Best', 20]]); expect(go('15:40', { acks: { 'cut:KEX:2026-12-24': '' } })).toHaveLength(2);
    const y = mk([D('K1', 'KEX', '2026-12-25', '2026-12-24T12:00:00Z'), D('B1', 'Best', '2026-12-24', '2026-12-25T03:00:00Z')]); expect(C.noFile(y.db, cars, cuts, at('17:00'), {}, 0)).toEqual([]);
  });
  it('รถออกเช้า (รถบริษัท รับไฟล์ถึง 17:00 รถออก 08:00): เตือนหาไฟล์ของพรุ่งนี้ มีแต่ของวันนี้ยังต้องเตือน', () => {
    const V = 'รถบริษัท', D = (code, day, in_at) => ({ code, car: V, day, in_at, items: i({ PIL: 1 }) }), at = (hm) => Date.parse('2026-12-25T' + hm + ':00+07:00'), cuts = { [V]: '17:00', KEX: '14:00' }, trucks = { [V]: '08:00', KEX: '16:00' };
    const x = mk([D('V1', '2026-12-25', '2026-12-25T01:00:00Z')]), go = (db, hm, acks, tr) => C.noFile(db, [V], cuts, at(hm), acks || {}, 0, tr === undefined ? trucks : tr).map((y) => [y.m, y.eve, y.day]);
    expect(go(x.db, '16:29')).toEqual([]); expect(go(x.db, '16:30')).toEqual([[30, true, '2026-12-26']]); expect(go(x.db, '16:30', { ['cut:' + V + ':2026-12-26']: '' })).toEqual([]); expect(go(x.db, '16:30', { ['cut:' + V + ':2026-12-25']: '' })).toHaveLength(1);
    expect(go(x.db, '16:30', {}, null)).toEqual([]); const y = mk([D('V2', '2026-12-26', '2026-12-25T09:10:00Z')]); expect(go(y.db, '16:59')).toEqual([]);
    expect([C.eve('17:00', '08:00'), C.eve('14:00', '16:00'), C.eve('17:00', '16:00'), C.eve('07:00', '08:00'), C.eve('', '08:00'), C.eve('17:00', '')]).toEqual([true, false, false, false, false, false]);
  });
  it('ไฟล์ไม่ลงวันที่ รับตอนนี้ได้ไปวันไหน: ก่อนตัดรอบวันนี้ ตั้งแต่ตัดรอบพรุ่งนี้ · รถออกเช้าดูเวลารถ', () => {
    const V = 'รถบริษัท', cuts = { [V]: '17:00', KEX: '14:00' }, trucks = { [V]: '08:00', KEX: '16:00' }, go = (car, t) => C.shipDay(car, Date.parse(t + ':00+07:00'), cuts, trucks);
    expect([go('KEX', '2026-12-31T13:59'), go('KEX', '2026-12-31T14:00'), go(V, '2026-12-31T07:59'), go(V, '2026-12-31T08:00'), go(V, '2026-12-31T16:30'), go('Best', '2026-12-31T20:00')]).toEqual(['2026-12-31', '2027-01-01', '2026-12-31', '2027-01-01', '2027-01-01', '2026-12-31']);
    expect(C.shipDay('KEX', Date.parse('2026-12-31T20:00:00+07:00'))).toBe('2026-12-31');
  });
  it('แถบขนส่งนับใบที่มาหลังตัดรอบ ไม่นับใบที่ยกเลิก', () => {
    const D = (code, o) => ({ code, car: 'KEX', day: '2026-12-25', items: i({ PIL: 1 }), ...o }), x = mk([D('K1', { late_min: 5 }), D('K2', { late_min: 9, st: 'cancel' }), D('K3')]); expect(C.lanes(x.db, ['KEX'], '2026-12-25')[0].slow).toBe(1);
  });
  it('ทำตามคิวรถ ทันไหม', () => {
    const ls = [{ car: 'B', left: 40 }, { car: 'A', left: 60 }, { car: 'C', left: 0 }], cut = { A: 720, B: 840, C: 700 };
    let q = C.queue(ls, 15, 2, 600, cut); expect([q.first, q.rows[0].at, q.rows[0].ok, q.rows[1].at, q.rows[1].ok, q.need]).toEqual(['A', 720, true, 800, true, 2]);
    q = C.queue(ls, 15, 1, 600, cut); expect([q.rows[0].ok, q.rows[0].short, q.rows[1].short, q.need]).toEqual([false, 30, 40, 2]);
    q = C.queue(ls, 15, 0, 600, cut); expect([q.rows[0].short, q.rows[0].at]).toEqual([60, null]);
    expect(C.queue(ls, 15, 9, 730, cut).never).toBe(true); expect(C.queue([{ car: 'A', left: 0 }], 15, 1, 600, cut).rows).toHaveLength(0);
  });
  it('คู่ที่สลับ / กองของ / จับได้กี่ครั้ง', () => {
    const x = mk(); run(x, x.a, 'TEST0001002', 'BED6', 'BED6', 'BED6', 'CMD-GO', 'BED5');
    expect(C.mixups(x.db, x.db.ev)[0]).toEqual({ a: 'BED5', b: 'BED6', n: 2 }); expect(C.caught(x.db.ev)).toBe(2);
    expect(C.pile(x.db).find((p) => p.sku === 'BED5')).toMatchObject({ need: 3, got: 1, back: 1 });
  });
  it('ความเร็วทั้งทีม: ไม่ถึง 5 ใบยังไม่บอก · เพิ่งเริ่มงานไม่หารด้วยชั่วโมงเต็ม · ของเก่ากว่าชั่วโมงไม่นับ', () => {
    const now = Date.parse('2026-12-25T05:00:00Z'), D = (n, from, sn) => Array.from({ length: n }, (_, k) => ({ st: 'done', items: [], got: {}, at: new Date(now - (from - k) * 6e4).toISOString(), sn }));
    expect(C.pace(D(4, 10, 'a'), now)).toMatchObject({ n: 4, hour: 0 }); expect(C.pace([], now)).toMatchObject({ n: 0, hour: 0 });
    expect(C.pace(D(10, 30, 'a').concat(D(10, 29, 'b')), now)).toEqual({ n: 20, st: 2, hour: 40, each: 20 }); expect(C.pace(D(6, 6, 'a'), now).hour).toBe(24);
    expect(C.pace(D(5, 90, 'a').concat(D(6, 60 - 1, 'a')), now).n).toBe(6);
  });
  it('รถบริษัทแยกตามชื่อรถ: คันที่ครบแล้วรู้เลย · เรียงเลขถูก · ใบยกเลิกไม่นับ', () => {
    const D = (code, truck, st) => ({ code, car: 'รถบริษัท', truck, day: '2026-12-25', items: i({ PIL: 1 }), st: st || 'wait', at: st === 'done' ? '2026-12-25T02:00:00Z' : null }), x = mk([D('A1', 'รถ 10'), D('A2', 'รถ 2', 'done'), D('A3', 'รถ 2', 'cancel'), D('A4', 'รถ 10', 'done'), D('A5', '')]);
    expect(C.trucks(C.lanes(x.db, ['รถบริษัท'], '2026-12-25')[0])).toEqual([{ truck: 'รถ 2', total: 1, left: 0 }, { truck: 'รถ 10', total: 2, left: 1 }]);
  });
  it('เรียงตามรถที่มาก่อน ยังไม่ตั้งเวลาอยู่ท้าย', () => {
    const l = ['KEX', 'Best', 'Business Idea'].map((car) => ({ car })), by = (x) => C.byTruck(l, x).map((y) => y.car);
    expect(by({ KEX: '16:00', 'Business Idea': '09:30' })).toEqual(['Business Idea', 'KEX', 'Best']); expect(by(undefined)).toEqual(['KEX', 'Best', 'Business Idea']); expect([C.mins('09:30'), C.mins('')]).toEqual([570, null]);
  });
  it('ออเดอร์เดิมกลับมา (ใช้เลขออเดอร์เป็นเลขใบ) ขึ้นเรื่องติดอยู่ · ตรวจล่วงหน้าคืนก่อน / KEX ไม่ขึ้น', () => {
    const D = (code, o) => ({ code, so: code, car: 'Business Idea', day: '2026-12-25', st: 'done', at: '2026-12-20T03:00:00Z', items: i({ PIL: 1 }), ...o });
    const x = mk([D('XX-1'), D('XX-2', { at: '2026-12-24T12:00:00Z' }), D('XX-3', { day: '2026-12-20' }), D('KEX1', { so: 'XX-4', car: 'KEX' })]);
    expect(C.chores(x.db, '2026-12-25').again.map((u) => u.id)).toEqual(['XX-1']); expect(C.chores(x.db).again).toEqual([]);
    C.emit(x.db, x.a, t, 'reset', 'XX-1'); expect(C.chores(x.db, '2026-12-25').again).toEqual([]); expect(run(x, x.a, 'XX-1', 'PIL').sound).toBe('done');
  });
  it('ชื่อสินค้า → ไซซ์', () => {
    expect(C.parts('ผ้าปู X 6x6.5 ฟุต')).toEqual({ base: 'ผ้าปู X', size: 6, unit: 'ฟุต' });
    expect(C.parts('TOPPER 3.5 FT')).toEqual({ base: 'TOPPER', size: 3.5, unit: 'ฟุต' });
    expect(C.parts('ที่นอน 6FT รุ่น A Mattress')).toEqual({ base: 'ที่นอน รุ่น A Mattress', size: 6, unit: 'ฟุต' }); expect(C.parts('แถม - ชุดผ้าปู 3.5FT (2 pcs) A สีเทา')).toEqual({ base: 'แถม - ชุดผ้าปู (2 pcs) A สีเทา', size: 3.5, unit: 'ฟุต' });
    expect(C.parts('ผ้านวม A (5 ฟุต)')).toEqual({ base: 'ผ้านวม A', size: 5, unit: 'ฟุต' }); expect(C.parts('ที่นอน 5FT คู่กับ 6FT').size).not.toBe(5); expect(C.parts('ที่นอน A 20 นิ้ว')).toEqual({ base: 'ที่นอน A', size: 20, unit: 'นิ้ว' }); expect(C.parts('หมอน A2 GIFT 50 ชิ้น').size).toBe(null);
    expect(C.parts('หมอน')).toEqual({ base: 'หมอน', size: null, unit: '' });
  });
});

it('ยิงรัว 5 หมื่นครั้ง ยอดไม่เกิน ไม่ผ่านมั่ว ไม่มีสองเครื่องถือใบเดียวกัน', () => {
  const x = mk(); let s = 7; const R = (k) => (s = (s * 1103515245 + 12345) % 2147483648) % k;
  const all = [...x.db.code.keys(), ...Object.keys(P), 'CMD-GO', 'CMD-HOLD', 'CMD-REDO', 'CMD-BOX', 'SLOT-1', 'SLOT-2', 'SLOT-3', '8850000000001', 'TEST000', 'TEST0009999', 'BOX-M'];
  let fault = '';
  for (let k = 0; k < 50000 && !fault; k++) {
    const st = R(2) ? x.a : x.b;
    if (R(150) === 0) C.mode(x.db, st, R(2) ? 'wall' : 'check', t);
    if (R(90) === 0 && st.mode === 'wall') C.lift(x.db, st, 1 + R(3), 'ของหมด', t);
    if (R(20) === 0 && st.view && st.view.pick) C.pick(x.db, st, st.view.pick[R(st.view.pick.length)], t);
    if (R(300) === 0) { const s = C.shelf(st), n = C.station(st.id, st.name); n.mode = st.mode; n.wall = Array(3).fill(null); C.adopt(x.db, n, s); Object.assign(st, n); }
    const r = R(60) === 0 && st.mode === 'check' && st.view && st.view.take ? C.take(x.db, st, st.view.take, t += 1000) : C.scan(x.db, st, all[R(all.length)], t += 1000);
    C.settle(x.db, st === x.a ? x.b : x.a, t);
    if (!r || !r.view) fault = 'ไม่มีจอ';
    x.db.L.forEach((u) => {
      if (u.items.some((it) => (u.got[it.s] || 0) > it.q)) fault = 'เกิน ' + u.id;
      if (u.st === 'done' && C.left(u)) fault = 'ปิดทั้งที่ไม่ครบ ' + u.id;
      if (u.boxes && u.boxes.reduce((a, b) => a + Object.values(b).reduce((c, d) => c + d, 0), 0) !== C.have(u)) fault = 'กล่องไม่ตรง ' + u.id;
    });
    if (x.a.cur && x.a.cur === x.b.cur) fault = 'ถือใบเดียวกัน'; const w = [x.a.cur, x.b.cur].concat(x.a.wall, x.b.wall).filter(Boolean); if (new Set(w).size !== w.length) fault = 'ใบเดียวอยู่สองที่';
    if (!st.lock && w.some((id) => { const u = x.id(id); return u.st !== 'wait' || !u.open; }) && !x.a.lock && !x.b.lock) fault = 'ช่องมีใบที่ไม่ได้ถือแล้ว';
    if (x.db.ev.some((e) => e.no)) fault = 'หน้าจอยอมให้ทำสิ่งที่กติกาไม่นับ: ' + JSON.stringify(x.db.ev.find((e) => e.no));
    if (x.db.ev.length > 200) x.db.ev.length = 0;
    if (k % 997 === 0) x.db.L.forEach((u) => { if (u.st === 'done' && !R(3)) C.emit(x.db, x.a, t, 'reset', u.id); });
  }
  expect(fault).toBe('');
}, 60000);

describe('ชื่อเดียวกันแต่คนละรหัส (ไฟล์ 3PL ไม่บอกไซซ์)', () => {
  const N = 'ที่นอน ตัวอย่าง E', mk = (p) => C.create({ products: p, labels: [{ id: 'K1', so: 'S1', car: 'KEX', items: [{ s: 'BED9990000084', q: 1 }] }] });
  it('บอกว่าคนละรหัส โชว์เทียบกัน พร้อมเลขท้ายที่แยกออก', () => {
    const db = mk({ BED9990000084: { n: N }, BED9990000085: { n: N }, PIL9990000001: { n: 'หมอน' } }), st = C.station('a', 'โต๊ะ 1');
    expect([C.twin(db, 'BED9990000084'), C.twin(db, 'BED9990000085'), C.twin(db, 'PIL9990000001')]).toEqual(['084', '085', '']);
    C.scan(db, st, 'K1', 1); const r = C.scan(db, st, 'BED9990000085', 2);
    expect(r.view).toMatchObject({ k: 'bad', t: 'คนละรหัส', got: 'BED9990000085', want: 'BED9990000084' }); expect(st.lock.kind).toBe('item'); expect(r.loop).toBe(true);
    C.scan(db, st, 'BED9990000085', 3); expect(C.scan(db, st, 'BED9990000084', 4).view.k).toBe('done');
  });
  it('ใส่ไซซ์แล้วเลิกโชว์เลขท้าย กลับไปเตือนผิดไซซ์ · เลขท้าย 3 ตัวซ้ำกัน ยาวขึ้นเอง', () => {
    const db = mk({ BED9990000084: { n: N }, BED9990000085: { n: N } }), st = C.station('a', 'โต๊ะ 1');
    C.addProduct(db, 'BED9990000084', { n: N + ' 5 ฟุต' }); C.addProduct(db, 'BED9990000085', { n: N + ' 6 ฟุต' }); expect(C.twin(db, 'BED9990000084')).toBe('');
    C.scan(db, st, 'K1', 1); expect(C.scan(db, st, 'BED9990000085', 2).view.t).toBe('ผิดไซซ์');
    expect(C.twin(mk({ AAA9990001084: { n: N }, AAA9990002084: { n: N } }), 'AAA9990001084')).toBe('1084');
  });
});
