/**
 * ผลของแอป (แท็บในหน้า KPI ทีม · public/team/kpi/kpi-proof.js) — ตัวคิดเลข
 * สิ่งที่ต้องแน่ใจ: ออเดอร์เดียวผิดหลายครั้งนับครั้งเดียว · ช่วงทดลองไม่ปน · พูดเท่าที่รู้ (ยิงน้อยไม่ให้ไปบอกเจ้านาย · ไม่รู้ว่ายิงไหมก็บอกว่าไม่รู้) · ก่อนกับหลังแก้นับถูก
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
for (const f of ['wms-pick.js', 'wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/kpi/kpi.js', 'team/kpi/kpi-draw.js', 'team/kpi/kpi-demo.js', 'team/kpi/kpi-proof.js', 'team/kpi/kpi-proof-draw.js', 'team/kpi/kpi-proof-app.js']) new Function('window', fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8'))(win);
const P = win.TeamKpiProof, FROM = '2030-03-04', cfg = (o) => P.cfgOf({ from: FROM, ...o }), T = (n, m = '2030-03') => m + '-' + String(n).padStart(2, '0');
const at = (d, hm) => new Date(d + 'T' + hm + ':00+07:00').toISOString(), bad = (d, hm, k, o, s, w, n = 1) => ({ t: at(d, hm), k, o, s, w, n });
const day = (d, scan, o) => ({ d, scan, pass: 0, hand: 0, left: 0, h: { 14: [scan, 0] }, car: { KEX: [scan, 0] }, bad: [], over: 0, loose: 0, ...o });
const names = { A5: 'ที่นอน เอ 5 ฟุต', A6: 'ที่นอน เอ 6 ฟุต', P1: 'หมอน นุ่ม', P2: 'หมอน แน่น' };
const make = (days, o = {}) => P.make({ r: { days, names, trucks: { KEX: '15:00' } }, cfg: cfg(), m: '2030-03', today: T(20), errs: [], ...o });
const say = (R, c = cfg()) => { const v = P.verdict(R, c); return [P.text(v.h), P.text(v.p)]; };

describe('นับออเดอร์ที่หยุดไว้', () => {
  it('ออเดอร์เดียวผิดหลายแบบหลายวันนับครั้งเดียว เอาเรื่องที่หนักกว่า · คู่ที่สลับนับแยกทุกคู่ · ยิงเกินไม่นับ', () => {
    const R = make([day(T(4), 10, { bad: [bad(T(4), '14:00', 'item', 'O1', 'P2', 'P1'), bad(T(4), '14:05', 'size', 'O1', 'A6', 'A5', 3), bad(T(4), '15:00', 'cancel', 'O2')], over: 4, loose: 2 }),
      day(T(5), 10, { bad: [bad(T(5), '09:30', 'size', 'O1', 'A6', 'A5'), bad(T(5), '10:00', 'size', 'O3', 'A5', 'A6'), bad(T(6), '00:20', 'slotbad', 'O4', 'P1'), bad(T(5), '11:00', 'post', 'O5'), bad(T(5), '11:30', 'item', 'O6', 'P1')] })]);
    expect(R.C.map((c) => [c.o, c.k, c.d, c.hm, c.got, c.want])).toEqual([['O4', 'slot', T(5), '0:20', 'หมอน นุ่ม', 'ต้องลงอีกช่อง'], ['O6', 'item', T(5), '11:30', 'หมอน นุ่ม', 'ไม่ใช่ของออเดอร์นี้'], ['O5', 'dead', T(5), '11:00', 'ออเดอร์เลื่อนส่ง', 'ยังไม่ต้องแพ็ก'],
      ['O3', 'size', T(5), '10:00', 'ที่นอน เอ 5 ฟุต', 'ที่นอน เอ 6 ฟุต'], ['O2', 'dead', T(4), '15:00', 'ออเดอร์ยกเลิก', 'ไม่ต้องส่ง'], ['O1', 'size', T(4), '14:05', 'ที่นอน เอ 6 ฟุต', 'ที่นอน เอ 5 ฟุต']]);
    expect([R.T, R.over, R.loose]).toEqual([{ size: 2, item: 1, slot: 1, dead: 2 }, 4, 2]); expect(R.P.map((p) => [p.k, p.n])).toEqual([['A5|A6', 2], ['P1|P2', 1]]); expect(R.D.slice(0, 3).map((x) => x.c)).toEqual([2, 4, 0]);
  });
  it('ของ QA กับของใหม่ชื่อเดียวกัน บอกว่าคนละที่', () => { const R = make([day(T(4), 1, { bad: [bad(T(4), '14:00', 'item', 'O1', 'P1', 'P1#QA')] })]); expect([R.C[0].got, R.C[0].want]).toEqual(['หมอน นุ่ม ของใหม่', 'หมอน นุ่ม ของ QA']); });
  it('ช่วงทดลองไม่ปนในยอด · ทุกวันตั้งแต่เริ่มถึงวันนี้มีแถว แม้ไม่มีงาน', () => {
    const r = [day(T(2), 3, { pass: 300, bad: [bad(T(2), '14:00', 'size', 'O1', 'A6', 'A5')] }), day(T(4), 10)], R = make(r); expect([R.N, R.C.length, R.D.length, R.D[0].d, R.z, R.P.length]).toEqual([10, 0, 17, T(4), T(20), 0]);
    expect(P.trial({ days: r }, FROM)).toEqual({ n: 303, scan: 3 }); expect(P.trial({ days: [] }, FROM)).toBe(null);
  });
  it('ยังไม่ถึงวันเริ่ม = ไม่มีผล · เดือนที่ดูได้เริ่มจากเดือนที่เริ่มนับ', () => {
    expect(make([], { today: T(2) })).toBe(null); expect(say(null)[0]).toBe('เริ่มนับวันจันทร์ที่ 4 มี.ค.'); expect(P.months(cfg(), T(2))).toEqual(['2030-03']); expect(P.months(cfg(), T(2, '2030-05'))).toEqual(['2030-03', '2030-04', '2030-05']); expect(P.months(cfg(), T(2, '2030-01'))).toEqual(['2030-03']);
    expect(P.span('2030-03')).toEqual(['2030-02-01', '2030-03-31']);
  });
});

describe('พูดเท่าที่รู้', () => {
  const err = (s, n = 1, d = T(6)) => ({ d, n, s }), full = (o) => [day(T(4), 600, { pass: 20, bad: [bad(T(4), '14:00', 'size', 'O1', 'A6', 'A5')], ...o })];
  it('ยิงน้อยกว่า 80% บอกเองว่ายังเอาไปบอกเจ้านายไม่ได้ · ใบที่ไม่มีใครยิงเลยก็นับเป็นไม่ได้ยิง', () => {
    const R = make([day(T(4), 60, { pass: 30, left: 30 })], { errs: [err('pass', 2)] }); expect([R.cov, R.no, R.st]).toEqual([50, 60, 'low']); expect(say(R)).toEqual(['ยิงจริงแค่ 50% ยังเอาไปบอกเจ้านายไม่ได้', 'ไม่ได้ยิงครบ 60 ออเดอร์ ในนั้นหลุดผิดถึงลูกค้า 2 ใบ']);
  });
  it('ไม่ถึง 500 ออเดอร์ ยังไม่สรุปว่าผิดบ่อยแค่ไหน · ยังไม่มีงานเลย = รอใบแรก', () => {
    const R = make([day(T(4), 100, { bad: [bad(T(4), '14:00', 'size', 'O1', 'A6', 'A5')] })], { today: T(5) }); expect(R.st).toBe('few'); expect(say(R)[0]).toBe('2 วันแรก หยุดของผิดไว้แล้ว 1 ออเดอร์'); expect(say(make([]))[0]).toBe('รอใบแรก');
    expect(say(make([day('2030-04-02', 100)], { m: '2030-04', today: '2030-04-03' }))[0]).toBe('เดือนนี้ ยังไม่เจอของผิด');
  });
  it('ประโยคเรื่องที่หลุดถึงลูกค้ามาจากหลักฐานจริง ไม่ใช่คำตายตัว', () => {
    expect(say(make(full()))).toEqual(['หยุดของผิดไว้ 1 ออเดอร์ ก่อนออกจากคลัง', 'ยังไม่มีใครแจ้งว่าส่งผิดถึงลูกค้า']);
    expect(say(make(full(), { errs: [err('pass'), err('no')] }))[1]).toBe('ใบที่ยิงครบ ไม่มีใบไหนหลุดผิดถึงลูกค้า ที่หลุด 2 ใบเป็นใบที่ไม่ได้ยิงครบ');
    expect(say(make(full(), { errs: [err('all'), err('no')] }))[1]).toMatch(/^ใบที่ยิงครบแล้วยังหลุดผิดถึงลูกค้า 1 ใบ/);
    expect(say(make(full(), { errs: [err(undefined), err('no')] }))[1]).toMatch(/ในนั้น 1 ใบยังไม่รู้ว่าได้ยิงไหม/); expect(say(make(full(), { errs: [err('off')] }))[1]).toMatch(/ยังไม่รู้ว่าได้ยิงไหม/);
    expect(make(full(), { errs: [err('all', 1, T(1))] }).esc.n).toBe(0);                                      // ก่อนเริ่มนับ
  });
  it('ช่วงที่ผิดเยอะกว่างานจริง บอกเมื่อมีที่ผิดพอและต่างกันชัด', () => {
    const evening = (n) => Array.from({ length: n }, (_, i) => bad(T(4), '19:00', 'size', 'E' + i, 'A6', 'A5')), h = { 10: [200, 0], 14: [300, 5], 16: [20, 40], 19: [80, 0] };
    expect(P.shift(make([day(T(4), 600, { h, bad: evening(12) })]))).toEqual({ t: 'หลัง 17:00', p: 100, q: 13 }); expect(P.shift(make([day(T(4), 600, { h, bad: evening(9) })]))).toBe(null);
    expect(P.shift(make([day(T(4), 600, { h: { 19: [600, 0] }, bad: evening(12) })]))).toBe(null); expect(P.peak(make([day(T(4), 600, { h })]))).toBe(16); expect(P.peak(make([day(T(4), 6)]))).toBe(null);
    expect(P.shift(make([day(T(4), 600, { h: { 14: [590, 0], 1: [10, 0] }, bad: Array.from({ length: 10 }, (_, i) => bad(T(5), '01:00', 'size', 'E' + i, 'A6', 'A5')) })])).t).toBe('หลัง 17:00');
  });
});

describe('ทันรถ · เงิน · แก้ที่ต้นเหตุ', () => {
  it('ทันรถคิดเฉพาะเจ้าที่ตั้งเวลารถ · ไม่ตั้งเลย = บอกไม่ได้', () => {
    const R = make([day(T(4), 100, { car: { KEX: [80, 4], Best: [20, null] } }), day(T(5), 20, { car: { KEX: [20, 1] } })]); expect(R.cars).toEqual([{ car: 'KEX', t: '15:00', n: 100, all: 100, bad: 5 }, { car: 'Best', t: '', n: 0, all: 20, bad: null }]); expect([R.ln, R.lb, P.pct(R), R.D[0].miss]).toEqual([100, 5, 95, 4]);
    expect(P.pct(make([day(T(4), 5, { car: { Best: [5, null] } })]))).toBe(null);
  });
  it('เงินเป็นค่าประเมินที่หัวหน้าตั้งเอง ยังไม่ตั้ง = ตัวอย่าง ไม่ออกในข้อความ', () => {
    const R = make([day(T(4), 600, { bad: [bad(T(4), '14:00', 'size', 'O1', 'A6', 'A5'), bad(T(4), '14:00', 'size', 'O2', 'A6', 'A5')] })]); expect([cfg().set, P.money(R, cfg()), P.money(R, cfg({ cost: 300, self: 0 }))]).toEqual([false, 500, 600]);
    expect(P.line(R, cfg(), true)).not.toContain('บาท'); expect(P.line(R, cfg({ cost: 300, self: 10 }), true)).toContain('กันเงินไว้ได้ประมาณ 540 บาท'); expect(P.line(R, cfg({ cost: 300 }), false)).not.toContain('บาท');
    expect(P.line(R, cfg()).split('\n')).toEqual(['ผลของระบบยิงตรวจ ทีม Outbound 4–20 มี.ค.', 'หยุดของผิดไว้ 2 ออเดอร์ ก่อนออกจากคลัง', 'ยังไม่มีใครแจ้งว่าส่งผิดถึงลูกค้า', 'ยิงจริง 100% จาก 600 ออเดอร์ แพ็กทันรถ 100.0%']);
  });
  it('กดแก้แล้ว นับก่อนกับหลังข้ามเดือน เฉพาะวันที่มีคนยิง · หายไปแล้วยังขึ้นให้เห็นว่าได้ผล', () => {
    const b = (d, o) => bad(d, '14:00', 'size', o, 'A6', 'A5'), days = [day(T(28), 50, { bad: [b(T(28), 'O1'), b(T(28), 'O2')] }), day(T(30), 50, { bad: [b(T(30), 'O3')] }), day('2030-04-01', 50, { bad: [b('2030-04-01', 'O4')] }), day('2030-04-03', 50), day('2030-04-04', 50)];
    const fix = { 'A5|A6': { w: 'ติดป้ายเตือน', d: '2030-04-02', n: [names.A5, names.A6] } }, o = { m: '2030-04', today: '2030-04-05' }, R = make(days, { ...o, cfg: cfg({ fix }) });
    expect(R.P.map((p) => [p.n, p.was, p.wd, p.now, p.nd])).toEqual([[1, 4, 3, 0, 2]]); expect(make(days.filter((x) => x.d !== '2030-04-01'), { ...o, cfg: cfg({ fix }) }).P.map((p) => [p.a, p.n, p.was])).toEqual([['ที่นอน เอ 5 ฟุต', 0, 3]]);
    expect(make(days, { today: '2030-04-05', cfg: cfg({ fix }) }).P[0].fix).toBe(null);      // ดูเดือนก่อน: ตอนนั้นยังไม่ได้แก้
    expect(P.todo(R)).toBe('ดูผลของที่แก้ไปแล้วต่ออีกหนึ่งเดือน'); expect(P.todo(make(days, { today: '2030-04-05' }))).toBe('ที่นอน เอ 5 ฟุต กับ ที่นอน เอ 6 ฟุต ยังสลับกัน 3 ออเดอร์ จะแยกที่เก็บให้ห่างกัน');
  });
  it('ค่าที่เก็บไว้เพี้ยนไม่พาหน้าพัง · บันทึกช่องเดียว ช่องอื่นไม่หาย', () => {
    expect(P.cfgOf({ cost: 'x', self: 400, from: '4/1', fix: { 'A|B': 3, C: { w: 'ก', d: FROM }, 'A|D': { w: 'ก', d: FROM } } })).toEqual({ cost: 500, self: 50, set: false, from: P.FROM, fix: { 'A|D': { w: 'ก', d: FROM, n: ['A', 'D'] } } });
    expect(P.cfgOf(null).from).toBe('2027-01-04'); expect(P.packOf({ cost: 1, fix: { a: 1 }, later: 9 }, { cost: null, self: 20 })).toEqual({ self: 20, fix: { a: 1 }, later: 9 });
    expect(make([null, { d: 'x' }, { d: T(5) }]).N).toBe(0); expect(P.make({ r: null, cfg: cfg(), m: '2030-03', today: T(20) }).st).toBe('zero');
  });
});

describe('หน้าจอและใบส่งเจ้านาย', () => {
  const W = win.TeamKpiProofDraw, D = win.TeamKpiDemo, u = (o) => ({ ev: 'hit', f: null, all: false, more: false, go: false, baht: false, ...o }), o = { W: 1100, phone: false, head: true, trial: null };
  const demo = (kind) => { const f = D.proof('2030-04-10', kind), c = P.cfgOf({ from: f.from, fix: f.fix }); return { f, c, R: P.make({ r: f.r, cfg: c, m: f.today.slice(0, 7), today: f.today, errs: f.errs, was: f.was }) }; };
  it('ตัวเลขตัวอย่างออกครบทุกสถานการณ์ และเป็นชุดเดิมทุกครั้ง', () => {
    expect(['month', 'week', 'low', 'none'].map((k) => { const r = demo(k).R; return r && r.st; })).toEqual(['ok', 'few', 'low', null]); expect(JSON.stringify(demo('month').R)).toBe(JSON.stringify(demo('month').R));
    const { R, f } = demo('none'); expect([R, P.trial(f.r, f.from)]).toEqual([null, { n: 328, scan: 8 }]);
  });
  it('ทุกมุมวาดได้ ไม่มี NaN / undefined · มือถือใช้ปฏิทินแทนกราฟวัน', () => {
    for (const k of ['month', 'week', 'low', 'none']) for (const W0 of [355, 1100]) { const { R, c } = demo(k); for (const ev of ['hit', 'scan', 'esc', 'late', 'baht']) { const h = W.page(R, c, u({ ev }), { ...o, W: W0, phone: W0 < 700 }); expect(h, k + ev).not.toMatch(/NaN|undefined|Infinity|null/); } }
    const { R, c } = demo('month'); expect(W.page(R, c, u(), { ...o, W: 355, phone: true })).toContain('class="cl"'); expect(W.page(R, c, u(), o)).not.toContain('class="cl"');
  });
  it('คนดูอย่างเดียวไม่มีปุ่มแก้ค่าและปุ่มแก้แล้ว', () => { const { R, c } = demo('month'), h = W.page(R, c, u({ ev: 'baht' }), { ...o, head: false }); expect(h).not.toMatch(/data-pfs|data-pfx/); expect(W.page(R, c, u({ ev: 'baht' }), o)).toMatch(/data-pfs[\s\S]*data-pfx/); });
  it('กรองแล้วรายการเหลือเฉพาะที่เลือก · คู่ที่สลับนับรวมออเดอร์ที่ผิดหลายแบบ', () => {
    const { R, c } = demo('month'), n = (f) => +/ที่หยุดไว้ (\d+) ออเดอร์/.exec(W.page(R, c, u({ f }), o))[1]; expect(n({ k: 't', v: 'size' })).toBe(R.T.size); expect(n({ k: 'd', v: R.C[0].d })).toBe(R.D.find((x) => x.d === R.C[0].d).c); for (const p of R.P) expect(n({ k: 'p', v: p.k }), p.k).toBe(p.n);
    const two = make([day(T(4), 9, { bad: [bad(T(4), '14:00', 'size', 'O1', 'A6', 'A5'), bad(T(4), '14:01', 'item', 'O1', 'P1', 'P2')] })]); expect(W.page(two, cfg(), u({ f: { k: 'p', v: 'P1|P2' } }), o)).toContain('ที่หยุดไว้ 1 ออเดอร์');
  });
  it('ใบ A4: เรื่องเงินขึ้นเมื่อหัวหน้าตั้งค่าเองและติ๊กเท่านั้น · ยิงน้อยเตือนก่อนส่ง · ชื่อของมีเครื่องหมายไม่พาหน้าพัง', () => {
    const { R, c } = demo('month'), set = P.cfgOf({ from: demo('month').f.from, cost: 300 }); expect(W.paper(R, c, u({ baht: true }), true)).not.toContain('กันเงิน'); expect(W.paper(R, set, u(), true)).not.toContain('กันเงิน'); expect(W.paper(R, set, u({ baht: true }), true)).toContain('กันเงิน');
    expect(W.warn(demo('low').R)).toContain('รอให้เกิน 80%'); expect(W.warn(demo('week').R)).toContain('500'); expect(W.warn(R)).toBe(''); expect(W.paper(R, c, u(), true)).toContain('ตัวเลขสมมติ');
    const x = make([day(T(4), 9, { bad: [bad(T(4), '14:00', 'item', '<b>', '<i>', '"q"')] })]); for (const h of [W.page(x, cfg(), u(), o), W.paper(x, cfg(), u(), false)]) { expect(h).not.toContain('<i>"'); expect(h).toContain('&lt;b&gt;'); }
  });
  it('ของผิดเยอะมาก: 1 กล่องแทนหลายออเดอร์และบอกไว้ · กราฟวันเป็นแท่ง', () => {
    const R = make([day(T(4), 900, { bad: Array.from({ length: 150 }, (_, i) => bad(T(4), '14:00', 'size', 'O' + i, 'A6', 'A5')) })]), h = W.page(R, cfg(), u(), o); expect(h).toContain('1 กล่องคือ 3 ออเดอร์'); expect((h.match(/--i:/g) || []).length).toBe(50); expect(W.paper(R, cfg(), u(), false)).toContain('1 กล่องคือ 7 ออเดอร์');
  });
  it('ที่หลุดถึงลูกค้านับตามวันที่ยิงใบนั้น ไม่ใช่วันที่มีคนแจ้ง · ของเดือนก่อนเริ่มใช้นับจากที่จดจริง', () => {
    const A = win.TeamKpiProofApp, log = { a: { kind: 'err', date: T(9), found: 'after', order: 'O1', scan: { s: 'pass', n: 1, d: 1, at: Date.parse(at(T(2), '16:00')) } }, b: { kind: 'err', date: T(9), found: 'after', n: 2 }, c: { kind: 'err', date: T(9), found: 'before' }, d: { kind: 'err', date: '2030-02-10', found: 'before', n: 3 } };
    expect(A.escaped(log, []).sort((p, q) => (p.d < q.d ? -1 : 1))).toEqual([{ d: T(2), n: 1, s: 'pass' }, { d: T(9), n: 2, s: undefined }]); expect(A.before(log, [], FROM)).toEqual({ m: '2030-02', n: 3 }); expect(A.before({}, [], FROM)).toEqual({ m: '2030-02', n: null });
  });
});
