/**
 * public/team/shiftlog/report.js — ตัวคิดตัวเลขของแท็บ 📄 รายงานเดือน
 * (หน้าเอาไปวาดกราฟ / ช่องตัวเลข / ข้อสังเกต — ไฟล์นี้คิดอย่างเดียว ไม่แตะหน้า)
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const win = {};
for (const f of ['wms-pick.js', 'wms-shifts.js', 'team/shiftlog/shiftlog.js', 'team/roster/roster-people.js', 'team/shiftlog/report.js']) new Function('window', read(f))(win);
const L = win.ShiftLog;
const R = win.ShiftReport;

// กะตั้งต้น: กะเช้า 07:00–16:00 · กะบ่าย 16:00–24:00
const pad = (n) => (n < 10 ? '0' : '') + n;
const day = (n, ym = '2026-12') => ym + '-' + pad(n);
/** ข้อมูลปลอม: วัน n → [ออเดอร์, เวลาเลิกกะเช้า, เวลาเลิกกะบ่าย] (null = ไม่ได้กด) */
function build(plan, ym = '2026-12', people = { morning: 10, evening: 6 }) {
  const log = {};
  Object.keys(plan).forEach((n) => {
    const [o, m, e] = plan[n], d = day(+n, ym);
    if (o !== null) log['orders-' + d] = { kind: 'orders', date: d, shift: 'morning', orders: o, by: 'มด', at: 1 };
    if (m) log['done-' + d + '-morning'] = { kind: 'done', date: d, shift: 'morning', time: m, by: 'แดง', at: 1 };
    if (e) log['done-' + d + '-evening'] = { kind: 'done', date: d, shift: 'evening', time: e, by: 'นี', at: 1 };
  });
  const days = Object.keys(plan).map((n) => day(+n, ym));
  const dm = L.doneMonth(log, ym, [], { head: (d, sh) => (days.includes(d) ? { total: people[sh] } : null), today: ym + '-31' });
  return { log, dm, ser: R.series(dm) };
}

describe('series — แถวรายกะ → วันละหนึ่งจุด', () => {
  const { ser } = build({ 1: [800, '15:50', '23:40'], 2: [1200, '16:30', null] });
  it('วันละหนึ่งจุด กะอยู่ข้างใน', () => {
    expect(ser.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(ser[0].shifts.map((s) => s.id)).toEqual(['morning', 'evening']);
    expect(ser[0].orders).toBe(800);
    expect(ser[0].people).toBe(16);
  });
  it('เลิกเกินเวลา / กดครบทุกกะ ติดมากับวัน', () => {
    expect(ser[0].late).toBe(false);
    expect(ser[0].done).toBe(true);
    expect(ser[1].late).toBe(true);
    expect(ser[1].done).toBe(false);
    expect(ser[1].shifts[0].over).toBe(30);
    expect(ser[1].shifts[1].rec).toBe(false);
  });
  it('ค่าของจุดตามตัวเลขที่เลือก — ไม่มีวัน = null · OT ไม่มี = 0', () => {
    expect(R.val(ser[0], 'orders')).toBe(800);
    expect(R.val(ser[0], 'ot')).toBe(0);
    expect(R.val(null, 'orders')).toBe(null);
    expect(R.metric('nope').id).toBe('orders');
  });
});

describe('stats — ตัวเลขของช่วง', () => {
  const plan = {};
  for (let n = 1; n <= 10; n++) plan[n] = [n === 5 ? 2000 : 1000, n === 5 ? '17:00' : '15:45', '23:50'];
  const { log, ser } = build(plan);
  const errs = [
    { kind: 'err', date: day(2), found: 'after', type: 'item', cause: 'alike' },
    { kind: 'err', date: day(3), found: 'before', type: 'size', cause: 'alike' },
    { kind: 'err', date: day(4), found: 'after', type: 'qty', cause: 'rush' },
    { kind: 'err', date: day(20), found: 'after', type: 'item', cause: 'loc' },   // วันที่ไม่มีออเดอร์
  ];
  const probs = [
    { date: day(1), order: 'A1', reason: 'out', open: true },
    { date: day(2), order: 'A2', reason: 'out', open: false },
    { date: day(3), order: 'A3', reason: 'damaged', open: false },
  ];
  const ctx = { errs, em: { unanswered: [], noOrders: [] }, probs,
    overrides: { '2026-12-02|สมชาย': 'SL', '2026-12-03|สมชาย': 'AB', '2026-12-04|มานี': 'PL', '2026-12-04|มานี2': 'OFF' },
    late: { '2026-12-05|มานี': 15, '2026-12-06|มานี': 10 } };
  const all = R.stats(ser, ctx, '', '');

  it('ทั้งเดือน — ออเดอร์รวม / ต่อวัน / วันทำงาน', () => {
    expect(all.days).toBe(10);
    expect(all.orders).toBe(11000);
    expect(all.ordersDay).toBe(1100);
    expect(all.from).toBe('2026-12-01');
    expect(all.to).toBe('2026-12-10');
  });
  it('ส่งถูก = (ออเดอร์ − หลุด) ÷ ออเดอร์ · หลุดในวันที่ไม่มียอด ไม่เอามาหาร แต่บอกว่าข้อมูลยังไม่ครบ', () => {
    expect(all.escaped).toBe(3);
    expect(all.caught).toBe(1);
    expect(all.uncounted).toBe(1);
    expect(all.accuracy).toBe(Math.round((11000 - 2) / 11000 * 10000) / 100);
    expect(all.partial).toBe(true);
    expect(all.catchRate).toBe(25);
    expect(all.errTop[0]).toMatchObject({ id: 'alike', n: 2, pct: 50 });
  });
  it('เลิกตรงเวลา — นับเฉพาะกะที่กด · กะไหนเลิกเกินวันไหน', () => {
    expect(all.done).toBe(20);
    expect(all.late).toBe(1);
    expect(all.onTimePct).toBe(95);
    const m = all.shifts.find((s) => s.id === 'morning');
    expect(m.lateDates).toEqual(['2026-12-05']);
    expect(m.overAvg).toBe(60);
  });
  it('ออเดอร์ติดปัญหา — สาเหตุมากสุดก่อน + ยังค้าง', () => {
    expect(all.probs).toBe(3);
    expect(all.probOpen).toBe(1);
    expect(all.probTop[0]).toMatchObject({ id: 'out', n: 2, pct: 67 });
  });
  it('ลา / ขาด / สาย จากตารางกะ — คนขาดขึ้นก่อน · วันหยุด (OFF) ไม่นับ', () => {
    expect(all.leave).toMatchObject({ SL: 1, PL: 1, VL: 0, AB: 1, lateTimes: 2, lateMins: 25 });
    expect(all.leave.people[0].name).toBe('สมชาย');
    expect(all.leave.people.map((p) => p.name)).not.toContain('มานี2');
  });
  it('เลือกช่วง — คิดเฉพาะวันในช่วง', () => {
    const st = R.stats(ser, ctx, '2026-12-01', '2026-12-03');
    expect(st.days).toBe(3);
    expect(st.orders).toBe(3000);
    expect(st.escaped).toBe(1);
    expect(st.probs).toBe(3);
    expect(st.leave.AB).toBe(1);
    expect(st.leave.PL).toBe(0);
  });
  it('ไม่มีข้อมูลเลย — ไม่พัง ได้ค่าว่าง', () => {
    const st = R.stats([], {}, '', '');
    expect(st).toMatchObject({ days: 0, orders: 0, ordersDay: null, accuracy: null, onTimePct: null, perHour: null, from: '', to: '' });
  });
  it('โน้ตของวัน / ช่องหัวหน้าเขียน อยู่ใน shiftLog ด้วย id ของตัวเอง', () => {
    const lg = Object.assign({}, log, {
      [R.noteId('2026-12-05')]: { kind: 'rnote', date: '2026-12-05', text: 'ลดราคา', by: 'ก', at: 1 },
      [R.noteId('2026-11-30')]: { kind: 'rnote', date: '2026-11-30', text: 'เดือนก่อน', by: 'ก', at: 1 },
      [R.repId('2026-12')]: { kind: 'mrep', date: '2026-12-01', good: 'ดี', issue: '', plan: 'แผน', by: 'ก', at: 1 },
    });
    expect(R.notes(lg, '2026-12')).toEqual({ '2026-12-05': 'ลดราคา' });
    expect(R.noteOf(lg, '2026-12-05').text).toBe('ลดราคา');
    expect(R.noteOf(lg, '2026-12-06')).toBe(null);
    expect(R.repOf(lg, '2026-12').plan).toBe('แผน');
    expect(R.repOf(lg, '2026-11')).toBe(null);
  });
  it('โน้ต / ช่องหัวหน้าเขียน ไม่ขึ้นเป็นงานค้างของสมุดกะ', () => {
    expect(read('team/shiftlog/shiftlog.js')).toMatch(/NOT_ROWS = \{[^}]*rnote: 1[^}]*mrep: 1/);
  });
});

describe('compare — เทียบช่วงเดียวกันเดือนก่อน สีตามความหมาย', () => {
  const c = { ordersDay: 1100, peopleDay: 16, perHour: 8, onTimePct: 90, ot: 20, accuracy: 99.95, probs: 3, leave: { AB: 2 } };
  const p = { ordersDay: 1000, peopleDay: 16, perHour: 7, onTimePct: 95, ot: 10, accuracy: 99.94, probs: 5, leave: { AB: 2 } };
  const rows = R.compare(c, p), by = (k) => rows.find((r) => r.key === k);
  it('ขึ้น = ดี / แย่ ตามตัวเลข · ออเดอร์ไม่ตัดสิน', () => {
    expect(by('ordersDay')).toMatchObject({ diff: 100, pct: 10, tone: '' });
    expect(by('perHour').tone).toBe('good');
    expect(by('onTimePct').tone).toBe('bad');
    expect(by('ot').tone).toBe('bad');
    expect(by('probs').tone).toBe('good');
    expect(by('absent')).toMatchObject({ diff: 0, tone: '' });
  });
  it('ส่งถูกต่างกันทีละ 0.01 จุด ไม่ปัดเป็นศูนย์', () => {
    expect(by('accuracy')).toMatchObject({ diff: 0.01, tone: 'good' });
  });
  it('เดือนก่อนไม่มีข้อมูล → ไม่มีลูกศร', () => {
    expect(R.compare(c, {}).find((r) => r.key === 'perHour')).toMatchObject({ prev: null, diff: null, tone: '' });
  });
});

describe('anomalies — วันผิดปกติ (ค่ากลาง / MAD)', () => {
  const s = (vals) => vals.map((v, i) => ({ date: day(i + 1), perHour: v }));
  it('วันที่ต่ำผิดวิสัยถูกจับ วันปกติไม่โดน', () => {
    const a = R.anomalies(s([8, 8.2, 7.9, 8.1, 8, 7.8, 8.3, 3]), 'perHour');
    expect(a).toEqual([{ date: '2026-12-08', v: 3, mid: 8, dir: 'low' }]);
  });
  it('ไม่ถึง 7 วันไม่ตัดสิน · ค่าเท่ากันหมดไม่มีผิดปกติ', () => {
    expect(R.anomalies(s([8, 8, 8, 3]), 'perHour')).toEqual([]);
    expect(R.anomalies(s([8, 8, 8, 8, 8, 8, 8, 8]), 'perHour')).toEqual([]);
  });
  it('ค่ากลางไม่โดนวันแปลก ๆ ดึง', () => {
    expect(R.median([1, 2, 100])).toBe(2);
    expect(R.median([1, 2, 3, 100])).toBe(2.5);
  });
});

describe('loadSplit / project / insights / gaps', () => {
  const plan = {};
  // วันออเดอร์เยอะ (≥ 1300) เลิกช้าทุกวัน · วันน้อยเลิกทัน
  [1000, 1050, 980, 1400, 1500, 1020, 1350, 990, 1600, 1010].forEach((o, i) => { plan[i + 1] = [o, o >= 1300 ? '16:40' : '15:40', '23:30']; });
  const { ser } = build(plan);
  const st = R.stats(ser, { errs: [], em: {}, probs: [] }, '', '');

  it('loadSplit — แบ่งวันด้วยค่ากลางของออเดอร์ แล้วนับวันเลิกช้า', () => {
    const ls = R.loadSplit(ser);
    expect(ls.cut).toBe(1035);
    expect(ls.hi).toMatchObject({ days: 5, late: 4 });
    expect(ls.lo).toMatchObject({ days: 5, late: 0 });
  });
  it('loadSplit — วันไม่ถึง 6 หรือไม่มีวันเลิกช้า = null', () => {
    expect(R.loadSplit(ser.slice(0, 5))).toBe(null);
    expect(R.loadSplit(ser.filter((d) => !d.late))).toBe(null);
  });
  it('project — เดือนที่ยังไม่จบ คาดทั้งเดือนตามวันทำงานที่ผ่านมา', () => {
    expect(R.project({ orderDays: 5, orders: 5000, ordersDay: 1000 }, '2026-12', '2026-12-10')).toBe(15500);
    expect(R.project({ orderDays: 5, orders: 5000, ordersDay: 1000 }, '2026-11', '2026-12-10')).toBe(null);
    expect(R.project({ orderDays: 3, orders: 3000, ordersDay: 1000 }, '2026-12', '2026-12-10')).toBe(null);
  });
  it('insights — วันงานหนักเลิกช้าขึ้นก่อน กดแล้วไฮไลต์วัน · วันพีคพาไปวันนั้น', () => {
    const ins = R.insights(ser, st, null, {}, 6);
    expect(ins[0].id).toBe('load');
    expect(ins[0].hl).toEqual(['2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-09']);
    const peak = ins.find((x) => x.id === 'peak');
    expect(peak).toMatchObject({ date: '2026-12-09', metric: 'orders', tone: 'info' });
    expect(ins.length).toBeLessThanOrEqual(6);
  });
  it('insights — ออเดอร์/คน/ชม. เทียบเดือนก่อน · OT เกินกฎหมาย', () => {
    const ins = R.insights(ser, st, { perHour: st.perHour * 0.8 }, { ot: { over: ['สมชาย'], top3: 40 } }, 6);
    expect(ins.find((x) => x.id === 'perHour').tone).toBe('good');
    expect(ins.find((x) => x.id === 'ot36').text).toContain('สมชาย');
    expect(R.insights(ser, st, null, {}, 2)).toHaveLength(2);
  });
  it('gaps — บอกช่องที่ยังไม่กรอก พร้อมวันให้กดไปเติม', () => {
    const { ser: s2 } = build({ 1: [900, '15:40', null], 2: [null, '15:40', '23:30'] });
    const st2 = R.stats(s2, { errs: [{ date: day(2), found: 'after', type: 'item' }], em: { unanswered: [{ date: day(1) }], noOrders: [day(2)] }, probs: [] }, '', '');
    const g = R.gaps(st2, s2);
    expect(g.map((x) => x.key)).toEqual(['orders', 'done', 'errq', 'uncounted']);
    expect(g[0].date).toBe('2026-12-02');
    expect(g[1]).toMatchObject({ date: '2026-12-01', text: expect.stringContaining('กะบ่าย') });
  });
});

describe('หน้าสมุดกะ — แท็บ 📄 รายงาน', () => {
  const html = read('team/shiftlog/index.html');
  it('มีแท็บ + หน้า + โหลดสคริปต์กราฟ / ตัวคิดต่อจาก shiftlog.js', () => {
    expect(html).toContain('data-page="rep" onclick="showPage(\'rep\',this)">📄 รายงาน</button>');
    expect(html).toContain('<div id="page-rep" class="page">');
    expect(html).toMatch(/<script src="shiftlog\.js"><\/script>\s*<script src="\.\.\/team-chart\.js"><\/script>\s*<script src="report\.js"><\/script>/);
    expect(html).toContain("if(curPage==='rep')renderRep();");
  });
  it('ช่องที่หน้าใช้มีครบ ไม่มี id ซ้ำ', () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    for (const id of ['r-month', 'r-tiles', 'r-ins', 'r-c1', 'r-c2', 'r-c3', 'r-c4', 'r-day', 'r-planbox', 'r-good', 'r-issue', 'r-plan', 'r-good-p', 'r-plan-p']) expect(ids).toContain(id);
  });
  it('พิมพ์ A4 — ช่องพิมพ์ของหัวหน้าขึ้นแทนกล่องพิมพ์', () => {
    expect(html).toContain('@page rep{size:A4;margin:10mm}');
    expect(html).toMatch(/@media print\{[\s\S]*\.rp-p,\.rp-note-p\{display:block!important\}/);
  });
});
