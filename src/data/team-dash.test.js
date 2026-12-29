/** ภาพรวมงานส่งของ public/team/dash/ — จะทันรถไหม ติดอยู่กี่ใบ ประโยคบนสุด ส่วนล่างของหน้า และข้อห้ามของหน้านี้ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const pub = path.resolve(__dirname, '../../public'), read = (f) => fs.readFileSync(path.join(pub, f), 'utf8'), win = {};
for (const f of ['wms-phone.js', 'wms-truck.js', 'wms-shifts.js', 'team/scan/scan-core.js', 'team/scan/scan-read.js', 'team/truck/truck-read.js', 'team/orders/ord-core.js', 'team/orders/ord-track.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/daily/daily-core.js', 'team/dash/dash-core.js', 'team/dash/dash-demo.js']) new Function('window', read(f))(win);
win.PickupDB = { waitOf: (l) => l.filter((r) => !r.photo) };
const { ScanCore: C, OrdCore: O, OrdTrack: N, DashCore: K, DashDemo: Demo } = win, T = '2030-01-31', Y = '2030-01-30', PIL = 'FRE9990000039', P = { [PIL]: { n: 'หมอน ตัวอย่าง B' } };
const at = (h, d) => Date.parse((d || T) + 'T' + h + ':00+07:00'), iso = (h, d) => new Date(at(h, d)).toISOString(), CUT = { KEX: '11:30', Best: '10:00', 'Business Idea': '', รถบริษัท: '14:00' };
const lab = (id, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: T, items: [{ s: PIL, q: 1 }], in_at: iso('07:00'), ...o }), done = (h, d) => ({ st: 'done', at: iso(h, d), got: { [PIL]: 1 } });
const many = (n, a, o) => Array.from({ length: n }, (x, i) => lab(a + String(i).padStart(3, '0'), typeof o === 'function' ? o(i) : o));
/** n ใบที่แพ็กเสร็จในชั่วโมงล่าสุดก่อน 09:00 = ความเร็ว n ใบต่อชั่วโมง */
const sped = (n, o) => many(n, 'P', (i) => ({ ...done('08:' + String(Math.floor(i * 58 / n)).padStart(2, '0')), at: new Date(at('08:00') + 1000 + Math.floor(i * 58 / n) * 6e4).toISOString(), ...o }));
const see = (labels, o = {}) => { const day = o.day || T, now = at(o.h || '09:00'), db = C.create({ products: P, labels }), r = O.build({ ords: new Map(), prints: new Map(), pdfs: [], notes: [], own: true, cust: true, today: T, db }); return K.look({ list: r.list, db, cars: O.CARS.map((car) => ({ car, t: (o.cut || CUT)[car] })), acks: o.acks || {}, now, at: o.at ? at(o.at) : now, off: !!o.off, today: T, day }); };
const L = (m, car) => m.lanes.find((l) => l.car === car), st = (m) => Object.fromEntries(m.lanes.map((l) => [l.car, l.st]));

describe('จะทันรถไหม', () => {
  it('เร็วพอ = ทัน · ช้าไป = อาจไม่ทัน บอกจำนวนกับเวลาที่จะเสร็จ และต้องเร็วแค่ไหน', () => {
    const ok = see([...sped(30), ...many(40, 'W')]); expect(L(ok, 'KEX')).toMatchObject({ st: 'ok', n: 70, ok: 30, left: 40, late: 0, cut: 690 }); expect(ok).toMatchObject({ pace: 30, low: false, left: 40, n: 70 }); expect(Math.round(L(ok, 'KEX').fin)).toBe(620);
    const no = see([...sped(30), ...many(100, 'W')]), l = L(no, 'KEX'); expect(l).toMatchObject({ st: 'risk', left: 100, late: 25, nd: 40 }); expect(no).toMatchObject({ low: true, need: 40 }); expect(Math.round(l.fin)).toBe(740);
  });
  it('คำตอบมาจากคิวเดียวกับหน้าออเดอร์ (ScanCore.queue) รถที่ออกก่อนทำก่อน', () => {
    const labels = [...sped(30), ...many(20, 'B', { car: 'Best' }), ...many(60, 'W'), ...many(9, 'V', { car: 'รถบริษัท', truck: 'รถ 1' })], m = see(labels), db = C.create({ products: P, labels }), p = C.pace(db.L, at('09:00')), cut = Object.fromEntries(m.lanes.map((l) => [l.car, l.cut]));
    const q = C.queue([['Best', 20], ['KEX', 60], ['รถบริษัท', 9]].map(([car, left]) => ({ car, left })), p.each, p.st, 540, cut); q.rows.forEach((r) => { const l = L(m, r.car); expect([l.car, l.held < l.left ? l.st : r.ok ? 'ok' : 'risk', l.fin, l.short]).toEqual([r.car, r.ok ? 'ok' : 'risk', r.at, r.ok ? 0 : r.short]); }); expect(q.rows).toHaveLength(3); expect(L(m, 'KEX').from).toBe(L(m, 'Best').fin);
  });
  it('ไม่ทันนับเป็นออเดอร์ ไม่ใช่ใบ: ออเดอร์เดียวหลายกล่องนับครั้งเดียว', () => {
    const box = (i, n) => lab('M' + i + (n > 1 ? '#' + n : ''), { code: 'M' + i, so: 'SO-M' + i, lab: 'กล่อง ' + n + '/4' }), m = see([...sped(30), ...Array.from({ length: 25 }, (x, i) => [1, 2, 3, 4].map((n) => box(i, n))).flat()]), l = L(m, 'KEX');
    expect(l.left).toBe(25); expect(l.short).toBe(25); expect(l.late).toBe(7); expect(l.late).toBeLessThanOrEqual(l.left);
  });
  it('เลยเวลารถแล้ว = ที่เหลือทั้งหมดไม่ทัน แม้ใบที่เหลือจะติดอยู่ · แพ็กหลังรถถูกนับแยก', () => {
    const m = see([...many(3, 'B', { car: 'Best' }), lab('BH', { car: 'Best', st: 'hold', why: 'ของหมด' }), lab('BX', { car: 'Best', ...done('10:20') })], { h: '10:30' }); expect(L(m, 'Best')).toMatchObject({ st: 'over', left: 4, late: 4, after: 1 });
    expect(L(see([lab('BH', { car: 'Best', st: 'hold', why: 'ของหมด' })], { h: '10:30' }), 'Best').st).toBe('over');
  });
  it('ไม่มีเวลารถ · ที่เหลือติดอยู่หมด · เพิ่งเริ่มแพ็ก · ครบแล้ว · ไม่มีไฟล์ · โลจิสบอกว่าไม่มี', () => {
    const m = see([...sped(30, { car: 'Best' }), lab('K1', { st: 'hold', why: 'ของหมด' }), lab('V1', { car: 'Business Idea', ...done('08:40') })], { acks: { ['cut:รถบริษัท:' + T]: 1 } }); expect(st(m)).toEqual({ KEX: 'stuck', Best: 'done', 'Business Idea': 'done', รถบริษัท: 'none' });
    expect(L(see(many(3, 'W'), { cut: { ...CUT, KEX: '' } }), 'KEX').st).toBe('nocut');
    expect(L(see(many(5, 'W')), 'KEX').st).toBe('unk'); expect(see([])).toMatchObject({ n: 0, left: 0, pace: 0 }); expect(new Set(Object.values(st(see([]))))).toEqual(new Set(['nofile'])); expect(see(many(5, 'W')).lanes.every((l) => l.fin === null || Number.isFinite(l.fin))).toBe(true);
  });
  it('ของค้างจากวันก่อนรวมอยู่ในที่เหลือ และบอกแยก', () => { const m = see([...many(3, 'O', { day: Y, in_at: iso('07:00', Y) }), ...many(2, 'W'), ...sped(10)]); expect(m).toMatchObject({ left: 5, old: 3 }); expect(L(m, 'KEX').n).toBe(15); });
  it('เน็ตหลุด = คิดจากเวลาข้อมูลล่าสุด ไม่ใช่เวลาตอนนี้', () => { const m = see([...sped(30), ...many(40, 'W')], { off: true, at: '09:00', h: '11:45' }); expect(m).toMatchObject({ off: true, at: 540, now: 705, pace: 30 }); expect(L(m, 'KEX').st).toBe('ok'); });
  it('เมื่อวาน: ไม่มีการคาด เห็นเฉพาะครบหรือยังค้าง', () => {
    const m = see([...many(4, 'O', { day: Y, in_at: iso('07:00', Y), ...done('09:30', Y) }), lab('Z', { day: Y, in_at: iso('07:00', Y), car: 'Best' })], { day: Y }); expect(m).toMatchObject({ y: true, off: false, n: 5, ok: 4, left: 1, pace: 0, need: 0 }); expect(st(m)).toMatchObject({ KEX: 'done', Best: 'rest', รถบริษัท: 'none' }); expect(L(m, 'KEX').last).toBe(570);
  });
  it('แกนเวลาครอบทุกอย่างที่ต้องวาด ไม่หลุดขอบวัน', () => {
    const m = see([...sped(6), lab('E', done('05:10'))], { cut: { ...CUT, รถบริษัท: '22:30' } }); expect(m.t0).toBe(300); expect(m.t1).toBe(1380); const e = see([], { h: '23:50' }); expect([e.t0, e.t1]).toEqual([480, 1440]);
    expect(K.minOf(iso('00:20'), Y)).toBe(1460); expect(K.minOf(iso('23:00', Y), T)).toBe(-1);
  });
});

describe('ติดอยู่ และประโยคบนสุด', () => {
  it('เรื่องเดียวกันรวมเป็นแถวเดียว บอกว่าใครต้องแก้ · ยอดตรงกับช่องติดอยู่ของหน้าออเดอร์', () => {
    const labels = [...many(3, 'H', { st: 'hold', why: 'ของหมด' }), lab('G', { st: 'cancel', pull: true, at: iso('08:00') }), ...many(4, 'W')], m = see(labels), r = O.build({ ords: new Map(), prints: new Map(), pdfs: [], notes: [], own: true, cust: true, today: T, db: C.create({ products: P, labels }) });
    expect(m.nStuck).toBe(r.list.filter((o) => N.stage(o) === 'need').length); expect(m.nStuck).toBe(4); expect(m.stuck[0]).toMatchObject({ n: 3, w: 'คลัง', cars: ['KEX'] }); expect(m.stuck[0].t).toContain('ของหมด'); expect(m.stuck.reduce((a, g) => a + g.n, 0)).toBe(4); expect(m.k).toEqual({ คลัง: 4, โลจิส: 0 }); expect(L(m, 'KEX').held).toBe(3);
  });
  const say = (l, o) => K.talk(see(l, o));
  it('เรื่องที่ต้องรีบที่สุดขึ้นก่อน และปุ่มพาไปถูกที่', () => {
    expect(say([])).toMatchObject({ h: 'ยังไม่มีไฟล์งานของวันนี้', b: ['วางไฟล์', 'files'] }); expect(say([])).toHaveProperty('p', expect.stringContaining('10:00'));
    expect(say([...sped(30), ...many(100, 'W')])).toMatchObject({ h: 'KEX อาจไม่ทันรถ 11:30 ราว 25 ออเดอร์', b: ['ดูออเดอร์ที่เหลือ', 'left:KEX'] });
    const both = say([...many(2, 'B', { car: 'Best' }), ...many(500, 'W'), ...many(20, 'Q', { ...done('10:15') })], { h: '10:30' }); expect(both.h).toBe('Best เลยเวลารถ 10:00 ยังเหลือ 2 ออเดอร์'); expect(both.b[1]).toBe('left:Best');
    expect(say([...sped(30), ...many(20, 'W')]).p).toContain('KEX 11:30'); expect(say(many(3, 'H', { st: 'hold', why: 'ของหมด' }))).toMatchObject({ h: 'เหลือแต่ออเดอร์ที่ติดอยู่ 3 ออเดอร์', b: ['ดูที่ติดอยู่', 'need'] });
    expect(say(many(5, 'W')).h).toBe('เพิ่งเริ่มแพ็ก ยังบอกไม่ได้ว่าทันไหม'); expect(say(many(3, 'O', { day: Y, in_at: iso('07:00', Y) })).h).toBe('ค้างจากวันก่อน 3 ออเดอร์');
  });
  it('มีขนส่งที่ติดอยู่ทั้งหมด ไม่พูดว่าทันทุกคันเฉย ๆ', () => { const w = say([...sped(30), ...many(20, 'W'), ...many(2, 'B', { car: 'Best', st: 'hold', why: 'ของหมด' })]); expect(w.h).toBe('ที่แพ็กได้ตอนนี้ทันรถทุกคัน'); expect(w.p).toContain('Best ติดอยู่ 2 ออเดอร์'); expect(w.b[1]).toBe('need'); });
  it('แพ็กครบแต่ยังขาดไฟล์ ไม่บอกว่าครบทั้งวัน · ครบจริงบอกเวลาเสร็จ', () => {
    expect(say(sped(6))).toMatchObject({ h: 'แพ็กครบทุกออเดอร์ที่มีตอนนี้', p: 'ยังไม่มีไฟล์ Best, รถบริษัท และ Business Idea' }); const acks = Object.fromEntries(O.CARS.map((c) => ['cut:' + c + ':' + T, 1])); expect(say(sped(6), { acks })).toMatchObject({ h: 'แพ็กครบทั้ง 6 ออเดอร์แล้ว' });
  });
  it('ทุกสถานะมีคำกับไอคอน ไม่มีคำแปลก', () => { [[], many(5, 'W'), [...sped(30), ...many(100, 'W')], [...sped(30), ...many(9, 'W')], sped(4)].forEach((l) => ['09:00', '12:00', '15:00'].forEach((h) => [T, Y].forEach((day) => { const m = see(l, { h, day }), w = K.talk(m), all = JSON.stringify([w, m.lanes.map((x) => K.verdict(x, m))]); expect(all).not.toMatch(/undefined|NaN|null|Infinity/); expect(w.h.length).toBeGreaterThan(5); m.lanes.forEach((x) => expect(['clock', 'alert', 'tick', 'up']).toContain(K.verdict(x, m).i)); }))); });
  it('เวลากับช่วงเวลาอ่านง่าย', () => { expect([K.hm(545), K.hm(1439.7), K.dur(59), K.dur(60), K.dur(135), K.dur(-4)]).toEqual(['09:05', '00:00', '59 นาที', '1 ชม.', '2 ชม. 15 นาที', '0 นาที']); expect(K.plus('2030-03-01', -1)).toBe('2030-02-28'); });
});

describe('ส่วนล่างของหน้า', () => {
  const now = at('09:00'), book = Demo.fill(null, T, now), side = (o) => K.side({ day: T, today: T, now, log: book.shiftLog, roster: book, list: [], picks: [], ...o });
  it('ยังไม่มีข้อมูล = ไม่มี ไม่ใส่ศูนย์แทน', () => {
    const x = side({ log: {}, roster: {}, picks: null }); expect(x).toMatchObject({ jst: null, ppl: null, pick: null, acc: null, fin: null, total: 0 }); expect(x.hist).toHaveLength(14); expect(x.hist.every((h) => h.n === null && h.miss === null)).toBe(true); expect([x.hist[0].d, x.hist[13].d]).toEqual(['2030-01-17', Y]);
  });
  it('ยอดทั้งวันตรงกับหน้าสรุปรายวัน · JST บอกเวลาไฟล์ · ขนส่งเยอะรวมเป็นแถวอื่น ๆ โดยยอดไม่หาย', () => {
    const x = side(), e = win.DailyCore.of(book.shiftLog, T); expect(x.total).toBe(win.DailyCore.total(e, win.DailyCore.own([], [], T, []))); expect(x.jst).toMatchObject({ n: e.erp.n, t: e.erp.t });
    const car = Object.fromEntries(Array.from({ length: 12 }, (z, i) => ['ขนส่ง ' + i, [i, 1, 0, 0]])), y = side({ log: { ['daily-' + T]: { kind: 'daily', date: T, by: 'ก', at: now, erp: { car, n: 78, t: now, ch: {}, pcs: 0, both: [] } } } }); expect(y.jst.rows).toHaveLength(8); expect(y.jst.rows[7][0]).toBe('อื่น ๆ 5 เจ้า'); expect(y.jst.rows.reduce((a, r) => a + r[1] + r[2] + r[3] + r[4], 0)).toBe(78);
  });
  it('คนตามตารางเป็นจำนวน ไม่มีชื่อคน · ส่งไม่ทันที่ยังไม่มีใครตอบ ไม่ใช่ศูนย์', () => {
    const x = side(); expect(x.ppl.n).toBeGreaterThan(0); expect(JSON.stringify(x)).not.toContain('คนสมมติ'); expect(x.hist.filter((h) => h.miss === null && h.n !== null)).toHaveLength(1); expect(x.fin).toMatchObject({ t: '22:40', open: [] }); expect(x.acc.pct).toBeLessThanOrEqual(100);
  });
  it('ส่งมอบด่วนนับเฉพาะของวันนั้นที่ไม่ได้ลบ', () => { const r = (o) => ({ at: iso('08:00'), orders: ['A'], ...o }); expect(side({ picks: [r(), r({ photo: 1 }), r({ gone_at: 1 }), r({ at: iso('08:00', Y) })] }).pick).toEqual({ n: 2, wait: 1 }); });
});

describe('ข้อห้ามของหน้า', () => {
  const html = read('team/dash/index.html'), app = read('team/dash/dash-app.js'), css = read('team/dash/dash.css'), all = html + app + ['core', 'yard', 'demo'].map((f) => read('team/dash/dash-' + f + '.js')).join('\n'), code = all.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');
  it('ดูอย่างเดียว ไม่บันทึกอะไรขึ้นระบบ · ไม่แตะข้อมูล KPI · ไม่มีลิงก์ออกนอก ไม่มีกุญแจ', () => {
    expect(code).not.toMatch(/\.changed\(|\.emit\(|kvSave|kvGet|\.push\(\{\s*op|service_role|eyJ[\w-]{10}/); expect(code).not.toMatch(/kpi\//i); expect(all.replace(/http:\/\/www\.w3\.org\/\S+/g, '')).not.toMatch(/https?:\/\//);
  });
  it('ไฟล์ที่โหลดมีจริง ไม่ซ้ำ ตัวคิดเลขมาก่อนตัวหน้า · โหมดมืดอยู่หลังสุด', () => {
    const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((x) => x[1]); list.forEach((f) => expect(fs.existsSync(path.join(pub, 'team/dash', f)), f).toBe(true)); expect(new Set(list).size).toBe(list.length); expect(list.slice(-4)).toEqual(['dash-core.js', 'dash-yard.js', 'dash-demo.js', 'dash-app.js']); expect(html).toContain('<script src="../team-gate.js" data-page="dash"></script>');
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((x) => x[1]); links.forEach((f) => expect(fs.existsSync(path.join(pub, 'team/dash', f)), f).toBe(true)); expect(links[links.length - 1]).toBe('../team-dark.css');
  });
  it('ทุก id ที่โค้ดเรียกมีจริง · ทุกปุ่มมีตัวรับ', () => {
    const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((x) => x[1])), used = [...app.matchAll(/\$\('([\w-]+)'\)|\bput\('([\w-]+)'/g)].map((x) => x[1] || x[2]); expect(used.length).toBeGreaterThan(20); expect([...new Set(used)].filter((i) => !ids.has(i))).toEqual([]);
    const acts = new Set([...all.matchAll(/data-a="([a-z]+)"/g)].map((x) => x[1])), body = app.slice(app.indexOf('const act = {'), app.indexOf('function wire()')); expect(acts.size).toBeGreaterThan(6); acts.forEach((a) => expect(body, a).toMatch(new RegExp('\\b' + a + ': ')));
  });
  it('สไตล์อยู่ใต้ .dsh และชื่อคลาสขึ้นต้น y- ไม่ไปชนหน้าออเดอร์', () => {
    let flat = css.replace(/\/\*[\s\S]*?\*\//g, ''); while (/\([^()]*\)/.test(flat)) flat = flat.replace(/\([^()]*\)/g, ''); const sel = [...flat.matchAll(/(?:^|[{};])\s*([^{};@]+)\{/g)].map((x) => x[1].trim()).filter((s) => s && !/^(\d+%|from|to)([\s,]|$)/.test(s)); expect(sel.length).toBeGreaterThan(80);
    const parts = sel.flatMap((s) => s.split(',')).map((s) => s.trim()); expect(parts.filter((s) => !/^(html\.tm-dark )?\.dsh\b/.test(s))).toEqual([]); const own = [...new Set([...flat.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((x) => x[1]))].filter((c) => !/^y-/.test(c)); expect(own.filter((c) => !/^(dsh|tm-dark|btn|pri|mod-\w+|od-\w+|sp|x|mu|toast|dlg\S*|ic|i|sm|ok)$/.test(c))).toEqual([]);
  });
  it('หยุดภาพเคลื่อนไหวเมื่อเครื่องตั้งให้ลดการเคลื่อนไหว', () => { expect(css).toMatch(/prefers-reduced-motion/); });
  it('หน้าออเดอร์รับลิงก์ #left #left=ขนส่ง #day จากหน้านี้', () => { const o = read('team/orders/ord-app.js'), r = o.slice(o.indexOf('function route()'), o.indexOf('function route()') + 1600); expect(r).toContain("h === '#left'"); expect(r).toContain('find|in|car|left|day'); expect(r).toMatch(/m\[1\] === 'left' && O\.CARS\.includes\(v\)/); expect(r).toMatch(/m\[1\] === 'day'[^;]*st\.day = v/); });
});
