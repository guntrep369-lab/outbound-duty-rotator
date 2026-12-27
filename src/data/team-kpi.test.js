/**
 * 🎯 KPI ทีม (public/team/kpi/) — ตัวคิดเลข kpi.js + ตัวอ่านไฟล์เดิม kpi-file.js
 * สิ่งที่ต้องแน่ใจ: คนไม่พอ / คนเกิน / วางไม่ตรงวัน แยกกันถูก · ข้อมูลน้อยไม่ตัดสิน · วันที่แอปมียอดชนะไฟล์เดิม
 * · เป้าใหม่ไม่ไปเปลี่ยนผลเดือนเก่า · ไฟล์เดิมเอาเฉพาะของ Outbound และบอกเหตุผลที่ไม่เอาจากของจริงในไฟล์
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const win = {};
for (const f of ['wms-pick.js', 'wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/shiftlog/request.js',
  'team/shiftlog/workload.js', 'team/kpi/kpi.js', 'team/kpi/kpi-file.js']) new Function('window', read(f))(win);
const K = win.TeamKpi, F = win.TeamKpiFile, L = { lo: 80, hi: 100 };
const T = (n, m = '2030-03') => m + '-' + String(n).padStart(2, '0');
/** [วันที่, ออเดอร์, คน, เลิกเกิน, ot, ส่งไม่ทัน] */
const D = (a, m) => a.map(([n, s, p, over = null, ot = null, miss = null]) => K.mk(T(n, m), { s, p, over, ot, miss }));

describe('คำตอบของเดือน', () => {
  const of = (rows) => K.month(D(rows.map((r, i) => [i + 1, ...r])), '2030-03', L, 60);
  it('คนไม่พอ = คนรวมน้อยกว่าที่งานต้องการ ถึงให้คนละเต็มเป้า', () => {
    const r = of([[1000, 9], [1000, 9], [1200, 10], [900, 8], [1000, 10]]);
    expect([r.used, r.min, r.diag, r.gap, r.hot]).toEqual([46, 51, 'short', 5, 4]);
  });
  it('คนเกินงาน = คนรวมมากกว่าที่งานใช้ได้ ถึงให้คนละแค่ขอบล่าง', () => {
    const r = of([[800, 14], [800, 12], [800, 12], [800, 10], [800, 11]]);
    expect([r.used, r.max, r.diag, r.gap, r.low]).toEqual([59, 50, 'over', 9, 4]);
  });
  it('คนรวมพอ แต่วันที่พอดีไม่ถึงเป้า = วางไม่ตรงวัน · พอดีถึงเป้า = พอดี', () => {
    const r = of([[1500, 10], [700, 13], [900, 10], [1500, 11], [700, 14]]);
    expect([r.diag, r.hot, r.low, r.ok, Math.round(r.fit), r.gap]).toEqual(['mis', 2, 2, 1, 20, 0]);
    expect(of([[900, 10], [900, 10], [1500, 10], [900, 10], [700, 10]]).diag).toBe('ok');
  });
  it('ข้อมูลไม่ถึง 5 วันยังไม่ตัดสิน · วันที่ไม่มียอดไม่นับ แต่บอกว่าวันไหน', () => {
    expect(of([[1000, 5], [1000, 5], [1000, 5], [1000, 5]]).diag).toBe('none');
    const r = of([[1000, 10], [0, 9], [1000, 10], [1000, 10], [1000, 10], [1000, 10]]);
    expect([r.n, r.used, r.blank.map((x) => x.d)]).toEqual([5, 50, [T(2)]]);
  });
  it('เวลาเลิก OT และส่งทันวัน: ไม่มีคำตอบ = ไม่ใช่ศูนย์ · ส่งทันวันตัดสินเมื่อตอบเกือบทุกคืน', () => {
    const r = of([[1000, 10, 30, 2], [1000, 10, 0, 4], [1000, 10, -5], [1000, 10], [1000, 10]]);
    expect([r.nf, r.late, Math.round(r.fin), r.no, r.otsum, r.ot, r.ont]).toEqual([3, 1, 67, 2, 6, 3, null]);
    expect(of([[1000, 10]]).fin).toBe(null);
    const n12 = Array.from({ length: 12 }, (_, i) => [1000, 10, null, null, i === 0 ? 60 : 0]);
    expect(of(n12).ont).toBe(99.5);
    expect(of([...n12, ...Array.from({ length: 4 }, () => [1000, 10])]).ont).toBe(null);
  });
});

describe('เป้า', () => {
  it('เป้ามีผลตั้งแต่เดือนที่ตั้ง เดือนก่อนใช้ของเดิม · ตั้งซ้ำเดือนเดิมทับ · ค่าเท่าเดิมไม่เก็บซ้ำ', () => {
    const N = { fit: { v: 70 }, load: { lo: 80, hi: 120 }, ot: { v: 8 } };
    let t = K.setGoals({}, '2030-03', N);
    expect([K.tg(t, 'load', '2030-02').hi, K.tg(t, 'load', '2030-03').hi, K.tg(t, 'fit', '2030-04').v, t.ot]).toEqual([110, 120, 70, []]);
    t = K.setGoals(t, '2030-03', { load: { lo: 80, hi: 115 } });
    expect([t.load, t.fit.length]).toEqual([[{ f: '2030-03', lo: 80, hi: 115 }], 1]);
    expect(K.setGoals(t, '2030-03', { load: { lo: 80, hi: 110 } }).load).toEqual([]);
    expect(K.setGoals(t, '2030-02', { load: { lo: 70, hi: 100 } }).load.map((x) => x.f)).toEqual(['2030-02', '2030-03']);
  });
  it('ของที่เก็บไว้เพี้ยน ไม่พาหน้าพัง', () => {
    for (const v of [null, 5, [], { t: 7, cut: 'x', base: -1, added: 3 }]) expect(K.cfgOf(v)).toMatchObject({ cut: '', base: null, added: {} });
    expect(K.cfgOf({ t: { load: [{ f: '2030-03', lo: 90, hi: 80 }, { f: 'x', lo: 1, hi: 2 }], fit: [{ f: '2030-03', v: 170 }, { f: '2030-04', v: 70, z: 1 }] }, cut: '2030-02-30' }).t)
      .toMatchObject({ load: [], fit: [{ f: '2030-04', v: 70 }] });
    expect([K.goalOk('cost', { v: null }), K.goalOk('fit', { v: null }), K.goalOk('fit', { v: 100 }), K.goalOk('ot', { v: 300 })]).toEqual([true, false, true, true]);
  });
});

describe('ก่อน–หลังลดคน และลองจัดคน', () => {
  // 40 วันคนละ 80–90 แล้วคนหาย 3 คนจากวันที่ 41
  const all = Array.from({ length: 80 }, (_, i) => { const s = 1000 + ((i * 7) % 11) * 100; return K.mk(K.addDays('2030-01-07', i), { s, p: Math.round(s / 85) - (i >= 40 ? 3 : 0) }); });
  const cut = K.addDays('2030-01-07', 40);
  it('เดาวันที่เริ่มลดคนได้ใกล้ของจริง · คนไม่เปลี่ยน = ไม่เดา · ออเดอร์น้อยลงเฉย ๆ ไม่ใช่ลดคน', () => {
    const g = K.guess(all);
    expect(Math.abs((Date.parse(g) - Date.parse(cut)) / 864e5)).toBeLessThanOrEqual(2);
    expect(K.guess(all.slice(0, 40))).toBe('');
    expect(K.guess(all.map((x, i) => K.mk(x.d, { s: i < 40 ? 2000 : 1000, p: i < 40 ? 24 : 12 })))).toBe('');
  });
  it('ช่วงออเดอร์เป็นเลขกลมต่อกันครบ ไม่มีวันหลุด · เทียบคนก่อน–หลังในช่วงเดียวกัน', () => {
    const b = K.bands(all), l = K.like(all, cut);
    expect(b[0][0]).toBe(0); expect(b[b.length - 1][1]).toBe(Infinity);
    b.slice(1).forEach((x, i) => { expect(x[0]).toBe(b[i][1]); expect(x[0] % 100).toBe(0); });
    expect(K.sum(l, (x) => (x.a ? x.a.n : 0) + (x.z ? x.z.n : 0))).toBe(80);
    l.filter((x) => x.a && x.z).forEach((x) => expect(x.z.p).toBeLessThan(x.a.p));
    expect(K.bands(all.slice(0, 5))).toEqual([]);
  });
  it('จัดคนตามยอด: ไม่มีวันงานเกินคน · คนยืนพื้นมากขึ้น วันเรียก OS น้อยลง', () => {
    const p = K.plan(all, 12, L), q = K.plan(all, 16, L);
    expect(p.hot0).toBeGreaterThan(0);
    expect(p.now).toBe(K.sum(all, (x) => Math.max(12, Math.ceil(x.s / 100))));
    expect(q.call).toBeLessThan(p.call); expect(q.now).toBeGreaterThan(p.now);
  });
  it('รายสัปดาห์: ช่วงแกว่งปกติคิดจากก่อนลดคนเท่านั้น และต้องมี 8 สัปดาห์', () => {
    expect(K.weeks(all, cut).ok).toBe(false);
    const w = K.weeks(all, K.addDays('2030-01-07', 63));
    expect([w.ok, w.a.length, w.a[0].w]).toEqual([true, 12, '2030-01-07']);
    expect(w.lo).toBeLessThan(w.mean); expect(w.hi).toBeGreaterThan(w.mean);
    const r = K.run(all, cut); expect(r.from >= cut).toBe(true); expect(r.n).toBeGreaterThanOrEqual(7);
  });
  it('เลิกช้าแยกตามงานต่อคน', () => {
    const l = K.late(D([[1, 900, 10, -5], [2, 1000, 10, 10], [3, 1100, 10, 40], [4, 1300, 10, 80], [5, 1000, 10]]), '2030-03', L);
    expect([l.n, l.late, l.of, l.rows.map((r) => [r.of, r.late, r.avg])]).toEqual([4, 2, 2, [[2, 1, 10], [1, 1, 40], [1, 1, 80]]]);
  });
});

describe('วันจากแอป', () => {
  // กะเดียวจบ: พนักงาน 3 + OS 1 · วันที่ 6 หยุดทั้งทีม
  const emp = (name) => ({ id: name, name, group: 'A' });
  const log = {}, put = (e, id) => { log[id] = { by: 'มด', at: 1, ...e }; };
  const S = win.ShiftLog, base = { employees: [], outsource: [], periods: [], holidays: [], shiftDefs: [], osExtra: {}, ot: {}, shiftLog: log };
  it('ไม่มีตารางกะหรือสมุดกะ = ไม่มีวัน ไม่พัง', () => {
    expect(K.appDays(null, T(9))).toEqual([]); expect(K.appDays({}, T(9))).toEqual([]); expect(K.appDays({ ...base, shiftLog: {} }, T(9))).toEqual([]);
    expect(K.months([])).toEqual([]); expect(K.nextOff({}, T(9), 60)).toBe(null);
  });
  it('รวมคนทุกกะ · เวลาเลิกจากกะสุดท้าย · OT นับตั้งแต่วันแรกที่มีคนลง · ไม่มีคนเข้ากะ = วันหยุดจริง', () => {
    const C = win.RosterCalc, keep = [C.headcount, C.otOf], ids = win.WmsShifts.order([], T(4)), end = ids[ids.length - 1];
    C.headcount = (d, day) => (day === T(6) ? { total: 0, extra: 0 } : day > T(9) ? null : { total: 5, extra: 1 });
    C.otOf = (d, day, id) => ({ total: day === T(5) && id === end ? 3 : 0, staffH: 0, os: { hours: 0 } });
    try {
      [4, 5, 7, 8].forEach((n) => put({ kind: 'orders', date: T(n), shift: 'morning', orders: 900 + n }, S.ordersId ? S.ordersId(T(n)) : 'orders-' + T(n)));
      const sh = win.WmsShifts.shift([], T(4), end); put({ kind: 'done', date: T(4), shift: end, time: sh.end }, S.doneId(T(4), end));
      put({ kind: 'miss', date: T(4), n: 7 }, S.missId(T(4)));
      const data = { ...base, ot: { [T(5) + '|ก']: 3 } }, a = K.appDays(data, T(9)), by = Object.fromEntries(a.map((x) => [x.d, x]));
      expect(by[T(4)]).toMatchObject({ s: 904, p: 5 * ids.length, over: 0, ot: null, miss: 7, hol: false });
      expect(by[T(5)]).toMatchObject({ s: 905, ot: 3, miss: null, over: null });
      expect(by[T(6)]).toMatchObject({ hol: true, p: 0, s: 0 });
      expect(by[T(7)].ot).toBe(0);
      expect(by[T(9)]).toBe(undefined);                      // วันนี้ยังไม่ปิดกะ ไม่นับ
      expect(K.nextOff(data, T(5), 30)).toMatchObject({ from: T(6), to: T(6), back: T(7) });
      expect(K.after(K.merge(a, []))).toHaveLength(1);
    } finally { [C.headcount, C.otOf] = keep; }
  });
  it('ไฟล์เดิมเติมวันที่แอปไม่มี · วันที่แอปมียอดใช้ของแอป · แอปมีแค่เวลาเลิก เอายอดกับคนจากไฟล์', () => {
    const old = K.oldDays({ days: { [T(1)]: [500, 6, 510], [T(2)]: [510, 6, 0], [T(3)]: [0, 0, 0], [T(4)]: [600, 7, 0], 'เละ': [1], '2030-02-31': [1, 1, 1] } });
    expect(old.map((x) => x.d)).toEqual([T(1), T(2), T(3), T(4)]); expect(old[2].hol).toBe(true);
    const m = K.merge([K.mk(T(2), { s: 0, p: 9, over: 20 }), K.mk(T(4), { s: 700, p: 8 }), K.mk(T(5), { p: 8, odd: 1 })], old);
    expect(m.map((x) => [x.s, x.p, x.over, x.old])).toEqual([[500, 6, null, true], [510, 6, 20, true], [0, 0, null, true], [700, 8, null, false], [0, 8, null, false]]);
  });
  it('วันแรกหลังวันหยุดนับเฉพาะหลังวันหยุดจริง ไม่นับหลังวันที่ลืมกรอก', () => {
    const d = D([[1, 1000, 10], [2, 0, 0], [3, 1600, 10], [4, 1000, 10], [6, 1500, 10], [7, 1000, 10]]); d[1].hol = true;
    expect(K.after(d)).toEqual([{ d: T(3), s: 1600, p: 10, x: 1.6 }]);
  });
});

describe('ไฟล์ KPI เดิม', () => {
  const ser = (d) => Date.parse(d + 'T00:00:00Z') / 864e5 + 25569;
  const H = ['วันที่\n(Date)', 'สัปดาห์', 'ออเดอร์ทั้งหมด\n(กรอก)', 'ออเดอร์ที่ทำเสร็จ\nสินค้าปกติ (กรอก)', 'ออเดอร์ที่ทำเสร็จ\nสินค้าใหญ่/หนัก (กรอก)', 'ออเดอร์ถูกต้อง\nไม่มีข้อผิดพลาด (กรอก)', 'ออเดอร์แพ็คทัน\nปล่อยรถ (กรอก)', 'ต้นทุนแพ็คเกจจิ้ง\nจริง บาท (กรอก)', 'ชม. OT จริง\n(กรอก)', 'จุดตรวจ Safety\nทั้งหมด (กรอก)', 'Accuracy %'];
  const W = ['วันที่\n(Date)', 'Pick', 'Pack', 'Total', '', 'Pick', 'Pack', 'Total'];
  const out = [H, [ser('2030-01-01'), '', 9, 9, 0, 9, 9, 5, 1, 1, 1]], ppl = [W];
  for (let i = 1; i <= 10; i++) {
    const s = i === 4 ? 0 : 1000 + i;
    out.push([ser(T(i)), '', s + 5, 900, 50, s, s, '', 6, 20, 1]); if (i !== 9) ppl.push([ser(T(i)), 1, 1, i === 4 ? 0 : 6, '', 1, 1, i === 4 ? 0 : 4]);
  }
  out.push([ser(T(20)), '', 1, 1, 1, 1, 1, '', 6, 20, 1], [ser(T(11)), '', '', '', '', '', '', '', 6, 20, '']);
  const sheets = [{ name: 'README', rows: [['อ่านก่อน']] }, { name: 'Outbound_Daily', rows: out }, { name: 'Logistics3PL_Weekly', rows: [['x']] }, { name: 'Worker', rows: ppl }];
  it('เอายอดส่งออก คนสองกะ ยอดเข้า · ตัดแถวตัวอย่าง วันที่ยังไม่ถึง และวันที่ไม่รู้จำนวนคน · วันหยุดรู้จากคนเป็นศูนย์', () => {
    const r = F.read(sheets, T(12), (d) => d >= T(8));
    expect(r.days[T(1)]).toEqual([1001, 10, 1006]); expect(r.days[T(4)]).toEqual([0, 0, 5]); expect(r.days[T(9)]).toBe(undefined); expect(r.days[T(20)]).toBe(undefined);
    expect([r.from, r.to, r.n, r.off, r.overlap, r.solo, r.gap]).toEqual([T(1), T(10), { s: 9, p: 8, all: 9 }, 1, 2, ['2030-01-01'], 45]);
    expect(K.oldDays({ days: r.days }).filter((x) => x.hol).map((x) => x.d)).toEqual([T(4)]);
  });
  it('บอกเหตุผลที่ไม่เอา จากของที่เจอในไฟล์', () => {
    const s = Object.fromEntries(F.read(sheets, T(12)).skip.map((x) => [x.t, x.why]));
    expect(s['ความถูกต้อง และทันปล่อยรถ']).toBe('สองช่องเป็นเลขเดียวกันทุกวัน และเกิน 100% อยู่ 9 วัน');
    expect([s['ชั่วโมง OT'], s['ต้นทุนแพ็กเกจจิ้ง'], s['แผ่นของ 3PL']]).toEqual(['เลขเดียวกันทุกวัน', 'ไม่เคยกรอก', 'ไม่ใช่งานของ Outbound']);
  });
  it('ผิดไฟล์บอกว่าขาดแผ่นไหน · วันที่หลายแบบ', () => {
    expect(() => F.read([{ name: 'a', rows: [['x']] }], T(12))).toThrow('Outbound_Daily');
    expect(() => F.read(sheets.slice(0, 3), T(12))).toThrow('Worker');
    expect([F.day(ser(T(5))), F.day('5/3/2030'), F.day('05/03/2573'), F.day('2030-03-05 00:00'), F.day('31/2/2030'), F.day('รวม'), F.day(12)]).toEqual([T(5), T(5), T(5), T(5), '', '', '']);
  });
});

describe('ข้อความ ตาราง และใบส่งเจ้านาย (kpi-draw.js)', () => {
  new Function('window', read('team/kpi/kpi-draw.js'))(win); new Function('window', read('team/kpi/kpi-demo.js'))(win);
  const V = win.TeamKpiDraw, TODAY = '2030-05-28', BAD = /NaN|undefined|null|Infinity|\[object/;
  const ctx = (days, t, more = {}) => {
    const cfg = K.cfgOf(t), MS = K.months(days), R = {}, E = {}, cost = {};
    MS.forEach((m) => { R[m] = K.month(days, m, K.tg(cfg.t, 'load', m), K.tg(cfg.t, 'fit', m).v); E[m] = null; cost[m] = { v: null, t: 'คิดให้เมื่อจบเดือน' }; });
    const m = MS[MS.length - 1];
    return { D: days, MS, R, E, t: cfg.t, m, k: 'fit', cut: K.guess(days), auto: true, base: K.base0(days, K.tg(cfg.t, 'load', m)), sim: 0, phone: false, head: true, old: null, today: TODAY, cost, safe: [], q: '', demo: false, ...more };
  };
  const text = (v) => [...v.h, ...v.p].map((x) => x[0]).join('');
  const demo = win.TeamKpiDemo.make(TODAY), days = K.merge(K.appDays(demo.data, TODAY), K.oldDays(demo.old));
  it('ทุกเดือน ทั้งคอมและมือถือ ไม่มีตัวเลขเสีย ไม่ว่าจะเพิ่งเริ่มเก็บหรือมีครบ', () => {
    for (const set of [days, days.slice(-6), days.slice(-1), days.slice(0, 40)]) for (const phone of [false, true]) {
      const c = ctx(set, null, { phone });
      for (const m of c.MS) for (const sim of [0, 1]) {
        c.m = m; c.sim = sim;
        for (const [n, s] of [['hero', V.hero(c, 340)], ['score', V.score(c, 190)], ['table', V.table(c)], ['paper', V.paper(c, true)], ['paper0', V.paper(c, false)], ['foot', V.foot(c, c.MS)], ['verdict', text(V.verdict(c, m))]]) expect(s, n + ' ' + m).not.toMatch(BAD);
      }
      // ไฟล์ Excel มีทุกเดือนอยู่แล้ว ไม่ขึ้นกับเดือนที่เลือก — ตรวจทุกช่องครั้งเดียวต่อชุดข้อมูล
      const bad = V.sheets(c).flatMap(([name, rows]) => rows.flatMap((r, i) => r.map((x, j) => [name, i, j, x]))).filter(([, , , x]) => !(typeof x === 'string' ? !BAD.test(x) : Number.isFinite(x)));
      expect(bad).toEqual([]);
    }
  });
  it('คำตอบบรรทัดแรกตรงกับผลของเดือน', () => {
    const one = (rows) => { const c = ctx(D(rows.map((r, i) => [i + 1, ...r])), { t: K.setGoals(K.cfgOf(null).t, '2030-01', { load: L }) }); return text(V.verdict(c, c.m)); };
    expect(one([[1000, 9], [1000, 9], [1200, 10], [900, 8], [1000, 10]])).toMatch(/^มี\.ค\. คนไม่พอ ขาดอย่างน้อย 5 คน-วัน/);
    expect(one([[800, 14], [800, 12], [800, 12], [800, 10], [800, 11]])).toMatch(/^มี\.ค\. คนเกินงาน อยู่ 9 คน-วัน/);
    expect(one([[1000, 14], [1000, 14], [1000, 8], [1000, 8], [1000, 11]])).toMatch(/^มี\.ค\. คนพอ แต่วางไม่ตรงวัน/);
    expect(one([[1000, 11], [1000, 11], [1000, 11], [1000, 11], [1000, 11]])).toMatch(/^มี\.ค\. คนพอดีกับงาน/);
  });
  it('ใบส่งเจ้านาย: ข้อเสนอใส่เฉพาะตอนเลือก · โหมดซ้อมมีป้ายตัวเลขสมมติ · รูป LINE ไม่อธิบายเครื่องหมายที่ไม่มีในรูป', () => {
    const c = ctx(days, null);
    expect(V.paper(c, true)).toContain('ขอจัดคนตามยอด'); expect(V.paper(c, false)).not.toContain('ขอจัดคนตามยอด');
    expect(V.paper(c, true)).not.toContain('ตัวเลขสมมติ'); expect(V.paper({ ...c, demo: true }, true)).toContain('ตัวเลขสมมติ');
    expect(V.foot(c, c.MS)).toContain('◆'); expect(V.foot(c, c.MS, true)).not.toContain('◆');
  });
  it('วันเริ่มลดคนที่ระบบเดา มีปุ่มยืนยันให้หัวหน้าเท่านั้น · ยืนยันแล้วปุ่มหาย', () => {
    const draw = (more) => { const el = { innerHTML: '', clientWidth: 400, querySelector: () => null, querySelectorAll: () => [] }; try { V.evidence({ ...ctx(days, null), cut: '2030-04-10', ...more }, el); } catch { /* ส่วนกราฟต้องมีหน้าเว็บจริง */ } return el.innerHTML; };
    expect(draw({ auto: true })).toContain('data-a="cut"'); expect(draw({ auto: true })).toContain('ระบบเดาจากจำนวนคน</span>');
    expect(draw({ auto: true, head: false })).not.toContain('data-a="cut"'); expect(draw({ auto: false })).not.toContain('data-a="cut"');
    expect(draw({ auto: true, cut: '' })).not.toContain('data-a="cut"');
  });
  it('หน้าเว็บ: ช่องที่ kpi-app.js เรียกมีครบ · ใบพิมพ์อยู่นอกหน้า · ข้อความที่คนพิมพ์ถูกกันโค้ด', () => {
    const html = read('team/kpi/index.html'), app = read('team/kpi/kpi-app.js'), made = new Set([...app.matchAll(/id="([\w-]+)"/g), ...read('team/kpi/kpi-draw.js').matchAll(/id="([\w-]+)"/g)].map((m) => m[1]));
    for (const [, id] of app.matchAll(/\$\('([\w-]+)'\)/g)) expect(html.includes('id="' + id + '"') || made.has(id), id).toBe(true);
    for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) expect(fs.existsSync(path.resolve(__dirname, '../../public/team/kpi', src)), src).toBe(true);
    expect(html).toMatch(/<\/div>\n<div id="kpi-print" aria-hidden="true"><\/div>/);
    for (const k of ['esc(x.t)', 'esc(x.fix)', 'esc(x.p)', 'esc(errText(e))']) expect(app).toContain(k);
  });
});
