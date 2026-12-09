/**
 * public/team/shiftlog/request.js — ตัวคิดของแท็บ 📣 ขอคน
 * (ย้อนหลังจาก doneMonth · วันที่จะถึงจากตารางกะ + ยอดคาด · ทางเลือก OS / OT / ให้บางส่วน)
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const win = {};
for (const f of ['wms-pick.js', 'wms-shifts.js', 'team/shiftlog/shiftlog.js', 'team/shiftlog/request.js']) new Function('window', read(f))(win);
const L = win.ShiftLog;
const Q = win.ShiftRequest;

const pad = (n) => (n < 10 ? '0' : '') + n;
const day = (n) => '2026-12-' + pad(n);
/** ข้อมูลปลอม: วัน n → [ออเดอร์, เวลาเลิกกะเช้า, เวลาเลิกกะบ่าย] · กะเช้า 10 คน (OS เสริม 2) กะบ่าย 6 คน */
function build(plan, ot = {}) {
  const log = {};
  Object.keys(plan).forEach((n) => {
    const [o, m, e] = plan[n], d = day(+n);
    if (o !== null) log['orders-' + d] = { kind: 'orders', date: d, shift: 'morning', orders: o, by: 'มด', at: 1 };
    if (m) log['done-' + d + '-morning'] = { kind: 'done', date: d, shift: 'morning', time: m, by: 'แดง', at: 1 };
    if (e) log['done-' + d + '-evening'] = { kind: 'done', date: d, shift: 'evening', time: e, by: 'นี', at: 1 };
  });
  const days = Object.keys(plan).map((n) => day(+n));
  const head = (d, sh) => (days.includes(d) ? (sh === 'morning' ? { total: 10, staff: 6, os: 2, extra: 2 } : { total: 6, staff: 4, os: 2, extra: 0 }) : null);
  const otOf = (d, sh) => ({ total: (ot[d] && ot[d][sh]) || 0, staffH: 0, os: { hours: 0 } });
  return { log, dm: L.doneMonth(log, '2026-12', [], { head, ot: otOf, today: '2026-12-31' }) };
}

describe('ย้อนหลัง — วันละแถว รวมทุกกะ', () => {
  const { dm } = build({
    2: [2000, '15:50', '23:30'], 3: [2100, '15:40', '00:50'], 4: [1800, '15:30', '22:00'],
    8: [1, '20:00', '01:36'], 9: [null, '20:59', null],
  }, { '2026-12-08': { morning: 20, evening: 8 } });
  const days = Q.past(dm.rows, '2026-12-01', '2026-12-09');
  it('รวมคน OS เสริม OT ของทุกกะ · วันที่มีกะเลิกเกินเวลา = late', () => {
    expect(days.map((d) => d.date)).toEqual([day(2), day(3), day(4), day(8), day(9)]);
    expect(days[0]).toMatchObject({ orders: 2000, people: 16, extra: 2, ot: 0, late: false });
    expect(days[1].late).toBe(true);                       // กะบ่ายเลิก 00:50 เกิน 24:00
    expect(days[3]).toMatchObject({ ot: 28, late: true });
    expect(days[4].orders).toBe(null);
    expect(days[3].shifts.map((s) => [s.id, s.time, s.over])).toEqual([['morning', '20:00', 240], ['evening', '01:36', 96]]);
  });
  it('หัวใบ: เลิกเกินกี่วัน · กะที่แย่สุด · ไม่ได้กรอกออเดอร์ · ยอดที่น่าจะพิมพ์ผิดไม่เอามาเฉลี่ย', () => {
    const s = Q.pastSum(days);
    expect(s).toMatchObject({ days: 5, late: 3, ot: 28, otDays: 1, missing: [day(9)], odd: [day(8)], ordersAvg: 1967, ordersMax: 2100, maxDate: day(3) });
    expect(s.worst).toMatchObject({ date: day(9), id: 'morning', over: 299, time: '20:59' });
  });
  it('ช่วงวันตัดตาม from..to', () => {
    expect(Q.past(dm.rows, day(3), day(4)).map((d) => d.date)).toEqual([day(3), day(4)]);
  });
  it('ยอดน้อยผิดปกติต้องมีอย่างน้อย 3 วันให้เทียบ', () => {
    expect(Q.oddDates([{ date: 'a', orders: 2000 }, { date: 'b', orders: 1 }])).toEqual([]);
  });
});

describe('วันที่จะถึง — คนที่ขาด', () => {
  const plan = { ready: true };
  const need = (p, n) => ({ ok: Math.ceil(n / 100), min: Math.ceil(n / 125) });   // 100 ออเดอร์ต่อคน (แบบสบาย)
  const opt = (fc) => ({
    dates: [day(12), day(13)], ids: ['morning', 'evening'], plan, need,
    fcast: (d) => fc[d] || null,
    have: (d, id) => (id === 'morning' ? 8 : 6),
    req: (d, id) => (d === day(12) ? (id === 'morning' ? 20 : 20) : 5),
  });
  it('ไม่ใส่ยอดคาด → ใช้ OS เสริมที่ขอไว้ในตารางกะ', () => {
    const a = Q.ahead(opt({}));
    expect(a[0]).toMatchObject({ haveT: 14, reqT: 40, gap: 40, basis: 'req', need: null });
    expect(a[1]).toMatchObject({ reqT: 10, gap: 10 });
  });
  it('ใส่ยอดคาด → คนที่ต้องใช้ − คนที่มี (ไม่ติดลบ)', () => {
    const a = Q.ahead(opt({ [day(12)]: 3000, [day(13)]: 1000 }));
    expect(a[0]).toMatchObject({ fcast: 3000, gap: 16, gapMin: 10, basis: 'fcast' });   // ต้องใช้ 30 มี 14
    expect(a[1]).toMatchObject({ gap: 0, basis: 'fcast' });                             // ต้องใช้ 10 มี 14
  });
  it('ตารางกะไม่รู้คนที่มี → คิดจากยอดคาดไม่ได้ ใช้ที่ขอไว้', () => {
    const o = opt({ [day(12)]: 3000 });
    o.have = () => null;
    expect(Q.ahead(o)[0]).toMatchObject({ haveT: null, basis: 'req', gap: 40 });
  });
});

describe('ทางเลือก — ให้ OS ครบ / ใช้ OT แทน / ให้บางส่วน', () => {
  const days = [{ date: day(12), gap: 20, haveT: 10 }, { date: day(13), gap: 10, haveT: 10 }];
  const base = { hours: 8, rate: 12, otDay: 4, osRate: 500, otRate: 90 };
  const o = Q.options(days, base, 10);
  it('ให้ OS ครบ: ไม่มี OT ไม่มีของค้าง จ่ายค่า OS', () => {
    expect(o.full).toMatchObject({ os: 30, otH: 0, backlog: 0, cost: 15000 });
  });
  it('ใช้ OT แทน: ต้อง OT คนละ 16 ชม. ทำได้แค่ 4 ที่เหลือส่งไม่ทัน', () => {
    expect(o.ot.want).toBe(16);                                   // 20 คน × 8 ชม. ÷ 10 คน
    expect(o.ot.perDay[0]).toMatchObject({ otH: 40, otPP: 4, leftH: 120, backlog: 1440 });
    expect(o.ot.perDay[1]).toMatchObject({ otH: 40, otPP: 4, leftH: 40, backlog: 480 });
    expect(o.ot).toMatchObject({ os: 0, otH: 80, otPP: 4, otWeek: 8, backlog: 1920, cost: 7200 });
  });
  it('ให้บางส่วน 10 คน/วัน: วันแรกขาด 10 ใช้ OT · วันที่สองพอดี', () => {
    expect(o.part.perDay.map((x) => [x.os, x.otH, x.leftH])).toEqual([[10, 40, 40], [10, 0, 0]]);
    expect(o.part).toMatchObject({ os: 20, otH: 40, backlog: 480, cost: 10000 + 3600 });
  });
  it('ไม่ให้ทั้ง OS และ OT: งานทั้งหมดที่ขาดค้าง', () => {
    expect(o.none).toMatchObject({ os: 0, otH: 0, leftH: 240, backlog: 2880, cost: 0 });
  });
  it('ไม่ใส่ค่าแรง → ค่าใช้จ่ายไม่รู้ (null) · ไม่รู้อัตรา → ของค้างไม่รู้ (null) แต่ชั่วโมงยังบอก', () => {
    const x = Q.scenario(days, { cap: 0, ot: true, hours: 8 });
    expect(x).toMatchObject({ cost: null, backlog: null, leftH: 160 });
    expect(Q.scenario(days, { cap: 0, ot: false, hours: 8 }).cost).toBe(0);   // ไม่จ่ายอะไรเลย = 0
  });
  it('OT ใน 7 วันติดกัน — เทียบกฎหมาย 36 ชม.', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ date: day(i + 1), gap: 10, haveT: 10 }));
    const x = Q.scenario(many, { cap: 0, ot: true, hours: 8, otDay: 6 });
    expect(x.otPP).toBe(6);
    expect(x.otWeek).toBe(42);
    expect(x.otWeek > Q.OT_WEEK).toBe(true);
  });
  it('ค่าเริ่มของทาง ค = ครึ่งหนึ่งของวันที่ขาดมากสุด', () => {
    expect(Q.partDefault(days)).toBe(10);
    expect(Q.partDefault([{ gap: 7 }])).toBe(4);
    expect(Q.partDefault([])).toBe(0);
  });
});

describe('ยอดคาด — รายการ fcast ในสมุดกะ', () => {
  it('รหัส fcast-<วันที่> · ต้องเป็นเลขบวก', () => {
    const log = { 'fcast-2026-12-12': { kind: 'fcast', date: '2026-12-12', orders: 5000 }, 'fcast-2026-12-13': { kind: 'fcast', date: '2026-12-13', orders: 0 } };
    expect(Q.fcastId('2026-12-12')).toBe('fcast-2026-12-12');
    expect(Q.fcastOf(log, '2026-12-12').orders).toBe(5000);
    expect(Q.fcastOf(log, '2026-12-13')).toBe(null);
    expect(Q.fcastOf(log, '2026-12-14')).toBe(null);
  });
  it('นับวันต่อกันข้ามเดือน', () => {
    expect(Q.dates('2026-12-30', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(Q.addDays('2026-12-01', -1)).toBe('2026-11-30');
  });
});

describe('หน้า 📣 ขอคน ในสมุดกะ', () => {
  const html = read('team/shiftlog/index.html');
  it('มีแท็บ ขอคน · โหลด request.js · render ตอนอยู่หน้านี้', () => {
    expect(html).toContain(`data-page="req" onclick="showPage('req',this)">📣 ขอคน</button>`);
    expect(html).toContain('<script src="request.js"></script>');
    expect(html).toMatch(/if\(curPage==='req'\)renderReq\(\);/);
    expect(html).toContain('<div id="page-req" class="page">');
  });
  it('มีครบ: ย้อนหลัง · วันที่จะถึง · ทางเลือก ก ข ค · รูป LINE · พิมพ์ A4', () => {
    for (const id of ['q-tiles', 'q-ahead', 'q-opts', 'q-past', 'q-osr', 'q-otr']) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('onclick="rqImage()"');
    expect(html).toContain('onclick="rqPrint()"');
    expect(html).toMatch(/#page-req\{page:req\}/);
    expect(html).toMatch(/@page req\{size:A4;margin:10mm\}/);
  });
  it('ค่าแรงอยู่ในเครื่องนี้เท่านั้น · ยอดคาดเก็บเป็น fcast ในสมุดกะ', () => {
    expect(html).toContain("RQ_RATES='wms:team:reqrates'");
    expect(html).toMatch(/log\(\)\[id\]=\{kind:'fcast',date:i\.dataset\.d,orders:v/);
  });
  it('ยอดคาดไม่ใช่งานค้าง — ไม่ขึ้นในรายการต่องาน', () => {
    const log = { 'fcast-2026-12-12': { kind: 'fcast', date: '2026-12-12', orders: 5000, by: 'มด', at: 1 } };
    expect(L.day(log, '2026-12-12', [])).toEqual({ morning: [], evening: [] });
  });
  it('มีสีโหมดมืด', () => {
    expect(read('team/team-dark.css')).toContain('.rq-opt li.bad');
  });
});
