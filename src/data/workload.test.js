/**
 * ⚖️ ภาระงาน (public/team/shiftlog/workload.js) + คำถาม "ส่งไม่ทัน" ตอนปิดกะสุดท้าย
 * สิ่งที่ต้องแน่ใจ: วันที่ยอดไม่ครบ / พิมพ์ผิดไม่ปน · คนเกินกับคนขาดไม่ถูกนับเกินจริง · ช่องที่ยังไม่มีตัวเลขไม่พิมพ์ออกไป
 * · แผ่นปิดกะกับหน้าวันนี้เขียนรายการเดียวกัน · เห็นเฉพาะหัวหน้า
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const win = {};
for (const f of ['wms-pick.js', 'wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/shiftlog/request.js',
  'team/shiftlog/workload.js', 'team/team-today.js', 'team/skill/skill.js', 'team/skill/pts.js', 'team/team-home.js', 'team/team-quick.js']) new Function('window', read(f))(win);
const L = win.ShiftLog, W = win.ShiftLoad, Q = win.TeamQuick;
const html = read('team/shiftlog/index.html');
const fn = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n}\n', a) + 2); };

const day = (n) => '2026-11-' + String(n).padStart(2, '0');
const clock = (m) => { const v = ((1380 + m) % 1440 + 1440) % 1440; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); };
/** วันละ [วันที่, ออเดอร์, คน, OS เสริม, เลิกเกิน (นาที · null = ไม่ได้กดปิดกะ), OT] — กะสุดท้ายเลิก 23:00 */
const rowsOf = (days, mk = day) => days.map(([n, orders, people, extra, over, ot]) => ({ date: mk(n), shift: 'evening', name: 'กะบ่าย', end: '23:00', orders, people,
  head: { extra }, ot: ot || 0, over: over === null ? undefined : over, time: over === null ? '' : clock(over), finish: over === null ? null : 1380 + over }));
const opt = (more) => ({ from: day(1), to: day(31), today: '2026-12-15', last: () => 'evening', miss: () => null, floor: 10, ...more });
// 10 คน × 80–100 = เลิกทัน · 120–150 = เลิกช้า
const PLAN = [[2, 800, 10, 2, -30, 0], [3, 900, 10, 2, 0, 0], [4, 1000, 10, 2, -10, 2], [5, 1200, 10, 2, 45, 6], [6, 1400, 10, 3, 90, 12],
  [9, 1500, 10, 2, 130, 0], [10, 960, 16, 8, -60, 0], [11, 950, 10, 2, -5, 0], [12, 1450, 10, 2, 100, 14], [13, 1410, 15, 6, 10, 4]];
const M = (more, plan = PLAN) => W.model(rowsOf(plan), opt(more));

describe('วันที่เอามาคิด', () => {
  it('ไม่มียอด · ยอดน้อยหรือมากผิดปกติ · วันนี้ที่ยังไม่จบ — ไม่นับ และบอกว่าวันไหน', () => {
    const m = M({ today: day(18) }, [...PLAN, [16, null, 10, 2, 5, 0], [17, 11000, 10, 2, 5, 0], [18, 900, 10, 2, null, 0], [14, 1, 10, 2, 5, 0]]);
    expect(m.none.map((d) => d.date)).toEqual([day(16)]);
    expect(m.odd.map((d) => d.date).sort()).toEqual([day(14), day(17)]);
    expect(m.days).toHaveLength(PLAN.length);
    expect(m.orders).toBe(M().orders);
  });
  it('วันที่ผ่านแล้วแต่ลืมกดปิดกะ ยังนับคนกับออเดอร์ แต่ไม่นับว่าเลิกทันหรือช้า', () => {
    const m = M({}, [...PLAN, [16, 1000, 10, 2, null, 0]]);
    expect([m.days.length, m.late.of]).toEqual([PLAN.length + 1, PLAN.length]);
  });
  it('รับแถวจริงของสรุปเดือน (doneMonth) ได้ · เวลาเลิกคือกะสุดท้ายของวัน', () => {
    const log = { a: { kind: 'orders', date: day(3), shift: 'morning', orders: 1600, by: 'มด', at: 1 } };
    log['orders-' + day(3)] = log.a; delete log.a;
    [['morning', '15:50'], ['evening', '00:30']].forEach(([s, t]) => { log['done-' + day(3) + '-' + s] = { kind: 'done', date: day(3), shift: s, time: t, by: 'นี', at: 1 }; });
    const dm = L.doneMonth(log, '2026-11', [], { head: (d, s) => (d === day(3) ? { total: s === 'morning' ? 10 : 6, staff: 4, os: 2, extra: 1 } : null), ot: () => ({ total: 3, staffH: 0, os: { hours: 0 } }), today: '2026-12-15' });
    const d = W.daily(dm.rows, opt({ last: (x) => win.WmsShifts.order([], x).slice(-1)[0] })).find((x) => x.date === day(3));
    expect(d).toMatchObject({ orders: 1600, people: 16, extra: 2, ot: 6, time: '00:30', why: '', load: 100, miss: null });
    expect(d.end).toMatch(/^\d\d:\d\d$/);
    expect(d.finish).toBe(1470);
  });
});

describe('ออเดอร์ต่อคนเท่าไรถึงเลิกช้า', () => {
  it('หาเส้นแบ่งจากวันจริง แล้วตั้งวันเบา / วันหนักรอบเส้น', () => {
    const m = M();
    expect(m.edge).toMatchObject({ at: 100, n: 4, late: 4 });
    expect([m.lo, m.hi, m.auto]).toEqual([90, 110, true]);
    expect(W.edgeText(m)).toBe('เกิน 100 ออเดอร์ต่อคน กะบ่ายเลิกเกินเวลาทุกวัน (4 ใน 4 วัน)');
  });
  it('เลิกช้าไม่เกี่ยวกับยอด หรือข้อมูลน้อย — ไม่อ้างเส้น ใช้ค่ากลาง 100 / 120', () => {
    const mix = PLAN.map((d, i) => [d[0], d[1], d[2], d[3], i % 2 ? 40 : -10, 0]);
    expect(M({}, mix).edge).toBe(null);
    const few = M({}, PLAN.slice(0, 5));
    expect([few.edge, few.lo, few.hi]).toEqual([null, 100, 120]);
    expect(W.edgeText(few)).toBe('กะบ่ายเลิกเกินเวลา 2 ใน 5 วัน');
  });
  it('หัวหน้าตั้งเองใช้ค่านั้น', () => { expect(M({ lo: 95, hi: 130 })).toMatchObject({ lo: 95, hi: 130, auto: false }); });
});

describe('คนเกิน / คนขาด', () => {
  it('ระหว่างวันเบากับวันหนักไม่แตะ · ไม่ลดต่ำกว่าคนขั้นต่ำ', () => {
    const g = (o, p, f) => W.gapMix({ orders: o, people: p }, 100, 120, f);
    expect([g(1000, 10), g(1100, 10), g(1200, 10), g(1500, 10), g(1500, 18), g(500, 12, 10), g(500, 9, 10)]).toEqual([0, 0, 0, 3, -3, -2, 1]);
  });
  it('รวมทั้งเดือน: ขึ้น − ลง = สุทธิ ทั้งทาง ข และ ค · ทาง ค ใช้คนไม่น้อยกว่าทาง ข', () => {
    const m = M({ lo: 100, hi: 120 });
    expect(m.mix).toEqual({ up: 7, dn: 7, net: 0 });     // ขาด 2+3+2 (6, 9, 12) · เกิน 6+1 (10, 13)
    expect(m.full).toEqual({ up: 16, dn: 7, net: 9 });
    expect(m.days.reduce((s, d) => s + d.gap, 0)).toBe(m.mix.net);
  });
  it('วันที่เกินภาระ: ประหยัด OS เท่าไร แลกกับ OT / คืนที่เลิกหลังเที่ยงคืน / วันที่ไม่ได้ลง OT', () => {
    const m = M({ lo: 100, hi: 120 });
    expect(m.heavy).toMatchObject({ n: 4, short: 16, ot: 32, night: 3, noOt: [day(9)], miss: null, missDays: 0 });
    const k = M({ lo: 100, hi: 120, miss: (d) => ({ [day(6)]: 40, [day(9)]: 0, [day(3)]: 99 }[d] ?? null) });
    expect(k.heavy).toMatchObject({ miss: 40, missDays: 2 });   // วันที่ 3 ไม่ใช่วันหนัก ไม่รวม
  });
  it('เลิกเกินไม่กี่นาทีไม่ถือว่าลืมลง OT', () => {
    const no = (over) => M({ lo: 100, hi: 120 }, [...PLAN.slice(0, 5), [9, 1500, 10, 2, over, 0]]).heavy.noOt;
    expect([no(5), no(15)]).toEqual([[], [day(9)]]);
  });
  it('สองวันงานใกล้กันแต่คนต่างกัน — เลือกให้ และหัวหน้าเปลี่ยนวันได้', () => {
    const p = M().pair;
    expect([p.few.date, p.many.date]).toEqual([day(9), day(13)]);
    const q = M({ pair: [day(12), day(13)] }).pair;
    expect([q.few.date, q.many.date]).toEqual([day(12), day(13)]);
    expect(M({}, PLAN.slice(0, 4)).pair).toBe(null);
  });
});

describe('ก่อน / หลังลดคน', () => {
  const nov = (n) => (n <= 30 ? day(n) : '2026-12-' + String(n - 30).padStart(2, '0'));
  const rows = rowsOf([[1, null, 20, 8, 0], [2, null, 22, 10, 0], [22, 1800, 18, 6, 0], [23, 2000, 16, 4, 0], [44, 5000, 40, 20, 0], [45, 100, 1, 0, 0]], nov);
  it('ฝั่งละ 3 สัปดาห์ · เฉลี่ยเฉพาะวันที่มีคนทำงาน · วันนี้ไม่นับ', () => {
    const a = W.around(rows, day(22), '2026-12-15');
    expect(a.a).toMatchObject({ from: day(1), to: day(21), n: 2, extra: 9, people: 21, orders: null, load: null });
    expect(a.b).toMatchObject({ from: day(22), to: '2026-12-12', n: 2, extra: 5, people: 17, orders: 1900, load: 112 });
    expect(W.around(rows, day(22), day(23)).b).toMatchObject({ to: day(22), n: 1, orders: 1800 });
  });
  it('ช่วงก่อนไม่มีในแอป หัวหน้าพิมพ์เองได้', () => {
    expect(W.around(rows, day(22), '2026-12-15', { people: 22, orders: 1980 }).a).toMatchObject({ people: 22, orders: 1980, load: 90, extra: 9 });
  });
});

describe('กระดาษ', () => {
  const T = { title: 'พฤศจิกายน 2569', span: '2–13 พ.ย.', made: 'ทำเมื่อ 15 ธ.ค. 2569', skip: '' };
  it('หัวเรื่องตามตัวเลขจริง ไม่ขอเพิ่มคนถ้าคนพอ', () => {
    const h = (up, dn) => W.head({ mix: { up, dn, net: up - dn } }).join(' ');
    expect([h(5, 3), h(5, 0), h(0, 3), h(0, 0)]).toEqual(['ขอจัดคนตามยอดออเดอร์: ลดวันเบา เพิ่มวันหนัก', 'ขอเพิ่มคนในวันที่ออเดอร์เยอะ', 'วันเบามีคนเกิน วันหนักคนพอ', 'เดือนนี้คนพอดีกับงาน']);
  });
  it('ยังไม่มีตัวเลข = "รอตัวเลข" ในแถวที่ไม่พิมพ์ · ไม่ใส่ค่าแรงไม่มีคำว่าบาท', () => {
    const s = W.sheet(M(), T);
    expect(s.match(/<tr class="wl-w">/g)).toHaveLength(2);      // ส่งไม่ทัน · คนลาออก
    expect(s).not.toContain('บาท');
    expect(s).not.toMatch(/NaN|undefined|Infinity|null/);
    expect(read('team/shiftlog/workload.css')).toMatch(/@media print\{[\s\S]*\.wl-w\{display:none\}/);
  });
  it('ใส่ครบ: เงิน ค่า OS ต่อออเดอร์ ลาออก ส่งไม่ทัน ขึ้นครบ', () => {
    const m = M({ lo: 100, hi: 120, osRate: 500, otRate: 100, left: 2, miss: () => 5, around: W.around(rowsOf(PLAN), day(9), '2026-12-15', { people: 14, orders: 1000 }) });
    const s = W.sheet(m, T);
    expect(s).not.toContain('รอตัวเลข');
    ['16 คน-วัน · 8,000 บาท', '32 ชม. · 3,200 บาท', '20 ออเดอร์', '<b class="l">2 คน</b>', 'ก่อนและหลังลดคน', 'ค่า OS 500 บาท/คน/วัน'].forEach((x) => expect(s).toContain(x));
    expect(W.perOrder(m, m.full.net)).toBeCloseTo(9 * 500 / m.orders, 6);
    expect(W.perOrder(M(), 9)).toBe(null);
  });
  it('ข้อมูลไม่ถึง 5 วัน บอกว่าขาดอะไร ไม่วาดกราฟหลอก', () => {
    const s = W.sheet(M({}, PLAN.slice(0, 3)), T);
    expect(s).toContain('อย่างน้อย 5 วัน (เดือนนี้ 3 วัน)');
    expect(s).not.toContain('<svg');
    expect(W.sheet(W.model([], opt()), T)).toContain('(เดือนนี้ 0 วัน)');
  });
  it('ชื่อกะจากค่าตั้งไม่หลุดเป็น HTML', () => {
    const rows = rowsOf(PLAN).map((r) => ({ ...r, name: '<img src=x>' }));
    expect(W.sheet(W.model(rows, opt()), T)).not.toContain('<img');
  });
});

describe('ส่งไม่ทันของวัน — รายการ miss ในสมุดกะ', () => {
  const D = '2026-12-23', DEF = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะบ่าย', start: '14:00', end: '23:00' } } }];
  const roster = (more) => ({ shiftDefs: DEF, periods: [{ id: 'p', start: '2026-12-13', groupA: 'evening' }], holidays: [], overrides: {}, outsource: [], shiftLog: {}, ot: {}, osExtra: {},
    employees: [{ name: 'สมชาย ทดสอบ', nick: 'ชาย', group: 'A', dayOff: 0 }], ...more });
  const ctx = (shift, h) => ({ day: D, shift, who: 'ชาย', emp: 'สมชาย ทดสอบ', now: new Date(2026, 11, 23, h, 0) });
  const press = (R, c, f) => Q.save('close', R, c, { ...Q.init('close', R, c), wrong: 'no', ...f });
  it('ถามเฉพาะกะสุดท้ายของวัน', () => {
    expect([L.missAsk(DEF, D, 'morning'), L.missAsk(DEF, D, 'evening')]).toEqual([false, true]);
    const form = (s) => { const R = roster(), c = ctx(s, 15); return Q.form('close', R, c, Q.init('close', R, c)); };
    expect(form('morning')).not.toContain('ส่งไม่ทัน');
    expect(form('evening')).toContain('วันนี้มีส่งไม่ทันไหม');
    const R = roster();
    expect(press(R, ctx('morning', 16)).ok).toBe(true);
    expect(L.missOf(R.shiftLog, D)).toBe(null);
  });
  it('หน้าวันนี้: ต้องตอบ · มี = ต้องใส่จำนวน · ตอบแล้วลงวันละหนึ่งรายการ', () => {
    const c = ctx('evening', 22), R = roster();
    expect([press(R, c).at, press(R, c, { miss: 'yes' }).at, press(R, c, { miss: 'yes', missn: '0' }).at]).toEqual(['miss', 'missn', 'missn']);
    expect(R.shiftLog).toEqual({});
    expect(press(R, c, { miss: 'yes', missn: '35' }).ok).toBe(true);
    expect(R.shiftLog['miss-' + D]).toEqual({ kind: 'miss', date: D, shift: 'evening', n: 35, by: 'ชาย', at: c.now.getTime() });
    const Z = roster(); press(Z, c, { miss: 'no' });
    expect(L.missOf(Z.shiftLog, D).n).toBe(0);
  });
  it('แก้ทีหลัง คนตอบคนแรกยังอยู่ จดว่าใครแก้ · ค่าเดิมไม่แตะ · ข้อมูลเสียถือว่ายังไม่ตอบ', () => {
    const log = {};
    L.setMiss(log, D, 'evening', 0, 'ชาย', 1);
    L.setMiss(log, D, 'evening', 0, 'มด', 2);
    expect(log['miss-' + D]).toEqual({ kind: 'miss', date: D, shift: 'evening', n: 0, by: 'ชาย', at: 1 });
    L.setMiss(log, D, 'evening', 12, 'มด', 3);
    expect(log['miss-' + D]).toEqual({ kind: 'miss', date: D, shift: 'evening', n: 12, by: 'ชาย', at: 1, editedBy: 'มด', editedAt: 3 });
    expect(L.missOf({ ['miss-' + D]: { kind: 'miss', date: D, n: 'x' } }, D)).toBe(null);
  });
  it('ไม่ขึ้นเป็นรายการในต่องาน / งานค้าง', () => {
    const log = {}; L.setMiss(log, D, 'evening', 9, 'ชาย', 1);
    expect(L.day(log, D, DEF)).toEqual({ morning: [], evening: [] });
    expect(L.openItems(log)).toEqual([]);
  });
  it('แผ่นปิดกะในสมุดกะ: ถามกะเดียวกัน เขียนด้วยตัวเดียวกัน (setMiss)', () => {
    expect(fn('csFill')).toContain('if(L.missAsk(defs(),d,s)){');
    expect(fn('csSave')).toContain("if(ms)L.setMiss(log(),d,s,ms==='yes'?+msn:0,who,at);");
    expect(fn('csSave')).toContain("fieldErr('#cs-miss-g','กด ไม่มี หรือ มี')");
    expect(read('team/team-quick.js')).toContain('L().setMiss(log, c.day, c.shift,');
  });
});

describe('แท็บ ⚖️ ภาระงาน', () => {
  it('ซ่อนไว้ก่อน โชว์เมื่อรู้ว่าเป็นหัวหน้า · คนอื่นพิมพ์ #load ก็ไม่เปิด', () => {
    expect(html).toContain(`data-page="load" onclick="showPage('load',this)" hidden>⚖️ ภาระงาน</button>`);
    expect(fn('showPage')).toContain("if(id==='load'&&!wlHead())return;");
    expect(fn('renderLoad')).toContain('!wlHead()');
    const head = html.slice(html.indexOf('function wlHead('), html.indexOf('\n', html.indexOf('function wlHead(')));
    const is = (r) => new Function('window', 'TeamGate', head + 'return wlHead();')({ TeamGate: r }, r);
    expect([is({ role: () => 'head' }), is({ role: () => 'lead' }), is({ role: () => 'staff' }), is({ role: () => 'viewer' }), is(undefined)]).toEqual([true, false, false, false, false]);
  });
  it('ค่าแรงและตัวเลขที่พิมพ์เองอยู่ในเครื่องนี้ ไม่ลงสมุดกะ', () => {
    expect(html).toContain("WL_KEY='wms:team:load'");
    expect(fn('wlPut')).not.toMatch(/changed\(|log\(\)/);
  });
  it('กระดาษขาวเสมอ และพิมพ์ A4 หน้าเดียวของแท็บนี้', () => {
    const css = read('team/shiftlog/workload.css');
    expect(css).toMatch(/\.wl-sheet\{color-scheme:light/);
    expect(css).toMatch(/@page load\{size:A4/);
    expect(html).toContain('<link rel="stylesheet" href="workload.css">');
    expect(html).toContain('<script src="workload.js"></script>');
  });
});
