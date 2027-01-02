/** สถิติยอดส่ง public/team/stats/ — อ่านไฟล์เดิม กติกานับช่วงโปร รวมจากยอดรายวัน คาดยอด ช่องที่ควรเช็ก และข้อห้ามของหน้า · ข้อมูลสมมติทั้งหมด */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const pub = path.resolve(__dirname, '../../public'), read = (f) => fs.readFileSync(path.join(pub, f), 'utf8').replace(/\r\n/g, '\n'), win = {};
for (const f of ['core', 'demo']) new Function('window', read('team/stats/stats-' + f + '.js'))(win);
const C = win.StatsCore;
const days = (from, n, v, skip = {}) => { const o = {}; for (let i = 0, d = from; i < n; i++, d = C.add(d, 1)) if (!(d in skip)) o[d] = typeof v === 'function' ? v(d) : v; return o; };
const X = (n, today, off = {}) => ({ n, today, off: (d) => !!off[d] });
const file = (a) => a.map((v) => (v === null ? null : { v, src: 'file' }));

describe('ไฟล์เดิม', () => {
  const csv = '\uFEFFตารางเปรียบเทียบ ประจำเดือน,,\nM/Y,2590,2591\nJan,"1,000",1200\nFeb,900,\nตารางโปรเบิ้ล,,\nM/Y,2590,2591\nPro 1.1,300,\nPay Day  28-30,,\nYear,2591,\nPro 28.2,50,\n';
  it('แยกตาราง ปี เดือน · ช่องว่างไม่ใช่ศูนย์ · เก็บแล้วอ่านกลับเท่าเดิม', () => {
    const r = C.parse(csv); expect([r.n, r.t]).toEqual([5, 3]); expect(C.val(r.V, 'm', 2591, 0)).toBe(1200); expect(C.at(r.V, 'm', 2591, 1)).toBe(null); expect(C.years(r.V, 'd')).toEqual([2590]); expect(C.val(r.V, 'end', 2591, 1)).toBe(50); expect(C.unpack(JSON.parse(JSON.stringify(C.pack(r.V))))).toEqual(r.V);
  });
  it('ไฟล์อื่นได้ 0 ช่อง · ของที่เก็บไว้เพี้ยนไม่พัง', () => { expect(C.parse('a,b\n1,2').n).toBe(0); expect(C.unpack({ m: { x: [1], 2590: ['1', -2, 3] }, zz: 1 })).toEqual({ m: { 2590: [null, null, { v: 3, src: 'file' }, ...Array(9).fill(null)] } }); });
});

describe('รวมจากยอดรายวัน', () => {
  it('สมุดกะชนะไฟล์ KPI เดิม · วันที่ไม่มียอดในไฟล์ = วันหยุด', () => {
    const r = C.dayMap({ 'orders-2047-03-02': { kind: 'orders', date: '2047-03-02', orders: 70 }, x: { kind: 'orders', date: '2047-03-09', orders: 5 } }, { days: { '2047-03-01': [50, 9, 50], '2047-03-02': [60, 9, 60], '2047-03-03': [0, 0, 0] } }); expect(r).toEqual({ n: { '2047-03-01': 50, '2047-03-02': 70 }, off: { '2047-03-03': 1 } });
  });
  it('เลขเบิ้ล 4 วันส่งของ ข้ามวันหยุดและวันที่ยอดหลุดมานิดเดียว', () => {
    const off = { '2047-05-06': 1 }, n = days('2047-05-01', 31, 100, off); n['2047-05-07'] = 5; n['2047-05-10'] = 400; const f = C.fill({}, X(n, '2047-06-01', off));
    expect(C.at(f.V, 'd', 2590, 4)).toEqual({ v: 100 + 100 + 100 + 400, src: 'app' }); expect(C.at(f.V, 'mid', 2590, 4).v).toBe(200); expect(C.at(f.V, 'end', 2590, 4).v).toBe(300); expect(C.at(f.V, 'm', 2590, 4).v).toBe(28 * 100 + 5 + 400);
  });
  it('28–30 ไม่ข้ามเดือน ก.พ. เหลือวันเดียว', () => { const f = C.fill({}, X(days('2047-02-01', 59, 100), '2047-04-01')); expect(C.at(f.V, 'end', 2590, 1).v).toBe(100); expect([C.span('end', 2047, 1), C.span('end', 2048, 1)]).toEqual([1, 2]); });
  it('วันนี้ยังไม่นับ · ยังไม่จบ = ไม่เอาไปเทียบ · วันทำงานที่ไม่มียอด = ขาดยอด ไม่เอาไปเทียบ', () => {
    const f = C.fill({}, X(days('2047-05-01', 15, 100), '2047-05-15')); expect(C.at(f.V, 'm', 2590, 4)).toEqual({ v: 1400, src: 'app', upto: 14 }); expect(C.val(f.V, 'm', 2590, 4)).toBe(null); expect(C.at(f.V, 'mid', 2590, 4)).toBe(null);
    const g = C.fill({}, X(days('2047-05-01', 31, 100, { '2047-05-16': 1 }), '2047-06-05')); expect(C.at(g.V, 'mid', 2590, 4)).toEqual({ v: 100, src: 'app', miss: ['2047-05-16'] }); expect(C.val(g.V, 'm', 2590, 4)).toBe(null); expect(g.daily).toEqual({});
  });
  it('ช่องที่ไฟล์มีเลขแล้วไม่ถูกทับ แต่บอกเมื่อไม่ตรงยอดรายวัน · กดว่าถูกแล้วไม่ถามอีก', () => {
    const V = { m: { 2590: file([null, null, null, null, 2000, null, null, null, null, null, null, null]) } }, f = C.fill(V, X(days('2047-05-01', 31, 100), '2047-06-01')); expect(C.val(f.V, 'm', 2590, 4)).toBe(2000); const o = C.odd(f.V, f.daily, {}); expect(o.map((x) => x.t)).toEqual(['daily']); expect(o[0].w).toContain('3,100'); expect(C.odd(f.V, f.daily, { [C.key('m', 2590, 4)]: 1 })).toEqual([]);
  });
});

describe('เทียบและคาด', () => {
  it('เทียบเฉพาะช่องที่มีทั้งสองปี · แซงยอดทั้งปีก่อน', () => { const V = { m: { 2590: file(Array(12).fill(100)), 2591: file([300, 300, 300, 400, ...Array(8).fill(null)]) } }, c = C.cmp(V, 'm', 2591); expect([c.a, c.n, c.cb, c.pct]).toEqual([1300, 4, 400, 225]); expect(C.passed(V, 'm', 2591)).toBe(3); });
  it('เฉลี่ย 3 ครั้งล่าสุด · ช่องที่ต่ำทุกปีใช้สัดส่วนของช่องนั้น · เลขไม่พอไม่เดา', () => {
    const y = [50, ...Array(11).fill(100)], V = { d: { 2590: file(y), 2591: file(y), 2592: file(y), 2593: file(y) } }; expect(C.guess(V, 'd', 2594, 0)).toMatchObject({ v: 50, sea: true }); expect(C.guess(V, 'd', 2593, 6)).toMatchObject({ v: 100, sea: false }); expect(C.guess({ d: { 2590: file([1, 2]) } }, 'd', 2590, 2)).toBe(null);
  });
  it('โปรที่กำลังมาเรียงตามวัน · โปรที่เริ่มแล้วยังนับไม่จบขึ้นก่อน นับจบแล้วหายไป', () => { const a = C.coming({}, '2047-01-02', 3); expect(a.map((x) => [x.k, x.left, x.run])).toEqual([['d', -1, true], ['mid', 13, false], ['pay', 23, false]]); expect(C.coming({ d: { 2590: file([9, ...Array(11).fill(null)]) } }, '2047-01-02', 1)[0].k).toBe('mid'); });
  it('โหมดซ้อมครบทุกชุดในหลายวันของปี', () => { for (const t of ['2047-01-02', '2047-02-28', '2047-07-15', '2047-12-31']) { const d = win.StatsDemo.make(t), m = C.dayMap(null, d.old), f = C.fill(C.unpack(d.sets), { n: m.n, today: t, off: (x) => !!m.off[x] }); expect(C.SETS.every((s) => C.years(f.V, s.k).length), t).toBe(true); expect(f.norm, t).toBeGreaterThan(0); expect(C.coming(f.V, t, 5).every((x) => C.guess(f.V, x.k, x.y, x.i)), t).toBe(true); } });
});

describe('ข้อห้ามของหน้า', () => {
  const html = read('team/stats/index.html'), app = read('team/stats/stats-app.js'), css = read('team/stats/stats.css').replace(/\/\*[\s\S]*?\*\//g, ''), all = html + ['core', 'stage', 'demo', 'app'].map((f) => read('team/stats/stats-' + f + '.js')).join('\n');
  it('เก็บในก้อน kpi/ เท่านั้น (พนักงานไม่เห็น หัวหน้าบันทึกคนเดียว) · ไม่มีลิงก์ออกนอก ไม่มีกุญแจ', () => { expect(C.K).toEqual({ promo: 'kpi/promo', old: 'kpi/old' }); expect(app).toContain("if (!head()) throw new Error("); expect(app).toContain("role !== 'head' && role !== 'lead' && role !== 'viewer'"); expect(all).not.toMatch(/https?:\/\/|service_role|eyJ[\w-]{10}/); });
  it('ไฟล์ที่โหลดมีจริง ไม่ซ้ำ · โหมดมืดอยู่หลังสุด', () => { const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((x) => x[1]), links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((x) => x[1]); [...list, ...links].forEach((f) => expect(fs.existsSync(path.join(pub, 'team/stats', f)), f).toBe(true)); expect(new Set(list).size).toBe(list.length); expect(links[links.length - 1]).toBe('../team-dark.css'); });
  it('ทุก id ที่เรียกมีจริง · ทุกปุ่มมีตัวรับ', () => { const ids = new Set([...all.matchAll(/\bid="([\w-]+)"/g)].map((x) => x[1])); expect([...new Set([...app.matchAll(/\$\('([\w-]+)'\)/g)].map((x) => x[1]))].filter((i) => !ids.has(i))).toEqual([]); const body = app.slice(app.indexOf('var ACT = {')); [...new Set([...all.matchAll(/data-a="(\w+)"/g)].map((x) => x[1]))].forEach((a) => expect(body, a).toMatch(new RegExp('\\b' + a + ': '))); });
  it('สไตล์อยู่ใต้ .hst ไม่ไปชนหน้าอื่น · หยุดภาพเคลื่อนไหวเมื่อเครื่องตั้งไว้', () => { let f = css; while (/\([^()]*\)/.test(f)) f = f.replace(/\([^()]*\)/g, ''); const sel = [...f.matchAll(/(?:^|[{};])\s*([^{};@]+)\{/g)].flatMap((x) => x[1].split(',')).map((s) => s.trim()).filter(Boolean); expect(sel.length).toBeGreaterThan(150); expect(sel.filter((s) => !/^(html\.tm-dark )?\.hst\b|^#h-print|^body>\*:not$|^body$/.test(s))).toEqual([]); expect(css).toMatch(/prefers-reduced-motion/); });
  it('ใบ A4 แนวนอนจบในแผ่นเดียว — รูปสูงไม่เกินพื้นที่พิมพ์ (210 − ขอบ 8 สองด้าน)', () => { expect(css).toMatch(/size:A4 landscape;margin:8mm/); expect(css.slice(css.indexOf('@media print'))).toContain('body{padding:0!important}'); expect(css.match(/(?<![\w>.-])body\{/g)).toHaveLength(1); expect(+css.match(/#h-print img\{[^}]*max-height:(\d+)mm/)[1]).toBeLessThan(194); });
});
