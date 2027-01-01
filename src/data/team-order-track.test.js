/** public/team/orders/ord-track.js — ถึงไหนแล้ว: ทางเดินงาน เส้น 3 ขั้น ข้อความตอบ หมุด (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
await import('../../public/wms-phone.js'); await import('../../public/wms-truck.js'); await import('../../public/team/scan/scan-core.js'); await import('../../public/team/scan/scan-read.js');
await import('../../public/team/truck/truck-read.js'); await import('../../public/team/orders/ord-core.js'); await import('../../public/team/orders/ord-track.js');

const C = globalThis.ScanCore, R = globalThis.ScanRead, O = globalThis.OrdCore, N = globalThis.OrdTrack, T = '2026-12-27', NOW = Date.parse('2026-12-27T13:47:00+07:00');
const BED = 'BED9990000022', PIL = 'FRE9990000039', P = { [BED]: { n: 'ที่นอน ตัวอย่าง A 6 ฟุต' }, [PIL]: { n: 'หมอน ตัวอย่าง B' } };
const L = (id, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: T, items: [{ s: PIL, q: 2 }], in_at: T + 'T01:00:00Z', ...o }), bi = (so, o) => L(so, { so, car: 'Business Idea', note: 'ใส่กล่อง M', ...o });
const D = { cust: 'คุณสมมติ นามสมมติ', phones: ['080-0000001'], addr: '88/1 ถ.สมมติ', cod: 0, notes: [] }, ORD = (car, so, o) => ({ k: car + '|' + so, car, so, day: T, at: T + 'T01:00:00Z', ...o }), done = (at) => ({ st: 'done', at: at || T + 'T03:24:00Z', got: { [PIL]: 2 } });
const make = (labels, o) => { const x = { ords: [], prints: [], pdfs: [], notes: [], own: true, cust: true, today: T, ...o }, r = O.build({ ...x, db: C.create({ products: P, labels }), ords: new Map(x.ords.map((v) => [v.k, v])), prints: new Map(x.prints.map((v) => [v.k, v])) }); r.one = (so) => r.list.find((v) => v.so === so); return r; };
const J = { f: { h: 'x' }, sum: null, p: [{ s: { cust: 'คุณสมมติ', phones: ['080-0000002'], addr: '1 ถ.สมมติ', times: [], pays: [], notes: [] }, n: [{ key: 'รถ1', say: 'รถ 1', no: 1, who: '' }], u: { jst: true, beds: [{ s: BED, n: 'ที่นอน', q: 1 }], gifts: [] } }] };
const day = () => make([
  L('A'), L('B', { open: 'โต๊ะ 1' }), L('C1', done()), L('D', { st: 'hold', why: 'ของหมด' }), L('E', { st: 'post', to_day: '2026-12-30' }), L('F', { st: 'cancel' }), L('G', { st: 'cancel', pull: true, at: T + 'T02:00:00Z' }), L('99000000000001', { so: 'XX-1', car: 'Best' }),
  bi('X1', {}), bi('X2', { note: '' }), bi('X3', { lab: 'กล่อง 1/2', ...done() }), bi('X3#2', { code: 'X3', so: 'X3', lab: 'กล่อง 2/2' }),
], { ords: [ORD('Business Idea', 'X1', { d: D }), ORD('Business Idea', 'X2', { d: D }), ORD('Business Idea', 'X3', { d: D }), ORD('รถบริษัท', '900', { d: J })], notes: [{ b: 'b', c: 'SO-Z9', at: T + 'T02:00:00Z', who: 'นิด', own: false, act: 'cancel', ids: [], st: 'on' }] });
const at = (r, so) => N.stage(r.one(so)), road = (o) => (N.steps(o) || []).map((x) => x.k).join(',');

describe('ทางเดินงาน', () => {
  it('1 ออเดอร์อยู่ช่องเดียว ทุกช่องรวมกันเท่ากับทั้งหมด', () => {
    const r = day(), V = N.VIEWS.filter((v) => !['all', 'left'].includes(v[0])); r.list.forEach((o) => expect(V.filter((v) => v[2](o)).length, o.so).toBe(1)); expect(V.reduce((n, v) => n + r.list.filter(v[2]).length, 0)).toBe(r.list.length);
    expect(N.VIEWS.map((v) => v[1])).toEqual(['ทั้งหมด', 'ติดอยู่', 'รอพิมพ์ใบ', 'รอแพ็ก', 'แพ็กแล้ว', 'เลื่อน', 'ยกเลิก', 'JST', 'ยังเหลือ']);
  });
  it('มีเรื่องรอคนกด = ติดอยู่ แม้ยกเลิกไปแล้ว · KEX ไม่ผ่านช่องรอพิมพ์ใบ · รอ PDF ของ Best ยังไม่ถึงคิวแพ็ก · แพ็กไปบางกล่อง = รอแพ็ก', () => {
    const r = day(); expect(['SO-D', 'SO-G', 'X2'].map((s) => at(r, s))).toEqual(['need', 'need', 'need']); expect(['SO-A', 'SO-B', 'X3'].map((s) => at(r, s))).toEqual(['wait', 'wait', 'wait']); expect(['XX-1', 'X1'].map((s) => at(r, s))).toEqual(['lab', 'lab']); expect(['SO-C1', 'SO-E', 'SO-F', 'SO-Z9'].map((s) => at(r, s))).toEqual(['done', 'post', 'off', 'off']);
  });
  it('ยังเหลือ = ทุกใบที่ต้องแพ็ก รวมที่ติดอยู่ ไม่รวมแพ็กแล้ว เลื่อน ยกเลิก', () => { const r = day(), l = r.list.filter(N.VIEWS.find((v) => v[0] === 'left')[2]).map((o) => o.so).sort(); expect(l).toEqual(['SO-A', 'SO-B', 'SO-D', 'X1', 'X2', 'X3', 'XX-1']); expect(l).toHaveLength(O.tile(r.list, '').left); });
  it('ยกเลิกที่ยังต้องดึงกล่อง ขึ้นก่อนงานที่ยังไม่แพ็ก', () => { const l = O.sort(day().list, { cars: O.CARS, view: 'all', me: 'คลัง' }).map((o) => o.so); expect(l.indexOf('SO-G')).toBeLessThan(l.indexOf('SO-A')); expect(l.indexOf('SO-F')).toBeGreaterThan(l.indexOf('SO-C1')); });
});

describe('เส้น 3 ขั้น กับคำสั้น ๆ', () => {
  it('แดงตรงขั้นที่ติด · KEX ขั้นพิมพ์เป็นเส้นประ · แพ็กบางกล่องเติมตามจำนวน · เลื่อนกับยกเลิกไม่มีเส้น', () => {
    const r = day(); expect(['SO-A', 'SO-C1', 'SO-D', 'X1', 'X2', 'XX-1'].map((s) => road(r.one(s)))).toEqual(['ok,skip,', 'ok,skip,ok', 'ok,skip,bad', 'ok,,', 'ok,bad,', 'ok,wr,']); expect(N.steps(r.one('X3'))[2]).toEqual({ k: 'part', v: 0.5 }); expect(['SO-E', 'SO-F', 'SO-G', '900'].map((s) => N.steps(r.one(s)))).toEqual([null, null, null, null]);
    const row = { วันที่ส่ง: T, ขนส่ง: 'KEX', เลขออเดอร์: 'SO-9', Tracking: 'K9', ชื่อสินค้า: 'หมอน ตัวอย่าง B', จำนวน: 1 }, hold = R.read([R.HEAD, R.HEAD.map((h) => row[h] || '')], { today: T, cars: R.CARS, hold: true }).held[0].hold, o = make([], { ords: [ORD('KEX', 'SO-9', { hold })] }).one('SO-9'); expect([road(o), N.stage(o), N.say(o)]).toEqual(['bad,skip,', 'need', { t: 'ขาดรหัสสินค้า', w: 'โลจิส' }]);
  });
  it('KEX วันที่วาง PDF แล้ว เดินเหมือนขนส่งอื่น: รอพิมพ์ใบ หรือรอ PDF', () => {
    const r = make([L('A'), L('B')], { pdfs: [{ id: 'f', at: T, pages: [{ n: 1, c: 'A', s: [], k: 'KEX', i: 1, o: 1 }] }] }); expect(['SO-A', 'SO-B'].map((s) => [road(r.one(s)), N.stage(r.one(s)), N.say(r.one(s)).t])).toEqual([['ok,,', 'lab', 'รอพิมพ์ใบ'], ['ok,wr,', 'lab', 'รอ PDF จาก KEX']]);
  });
  it('พิมพ์แล้ว = เขียว · ของเปลี่ยนหลังพิมพ์ = ต้องพิมพ์อีกรอบ อยู่ช่องรอพิมพ์ใบ', () => {
    const o = { need: [], live: true, st: 'wait', car: O.BI, n: 1, ok: 0, lab: { k: 'ok' } }; expect([road(o), N.stage(o), N.say(o).t]).toEqual(['ok,ok,', 'wait', 'รอแพ็ก']); o.lab = { k: 'old' }; expect([road(o), N.stage(o), N.say(o).t]).toEqual(['ok,wr,', 'lab', 'ของเปลี่ยน ต้องพิมพ์ใหม่']);
  });
  it('คำในตาราง: บอกว่าติดอะไร รอใคร', () => {
    const r = day(), s = (k) => N.say(r.one(k)); expect(s('SO-D')).toEqual({ t: 'พักไว้ ของหมด', w: 'คลัง' }); expect(s('X2')).toEqual({ t: 'ของแถมไม่มีขนาดกล่อง', w: 'โลจิส' }); expect(['SO-A', 'SO-B', 'X3', 'SO-C1', 'SO-E', 'SO-F', 'SO-Z9', 'XX-1', 'X1'].map((k) => s(k).t)).toEqual(['รอแพ็ก', 'กำลังแพ็ก', 'แพ็กแล้ว 1/2 กล่อง', 'แพ็กแล้ว', 'เลื่อนไป 30/12', 'ยกเลิก', 'แจ้งยกเลิกไว้ก่อน ไฟล์ยังไม่เข้า', 'รอ PDF จาก Best', 'รอพิมพ์ใบ']);
  });
});

describe('ข้อความตอบคนถาม', () => {
  const cars = [{ car: 'KEX', t: '14:40', m: 53 }, { car: 'Best', t: '13:00', m: -47 }];
  it('1 ออเดอร์ 1 บรรทัด บอกเลขที่ไม่มีในระบบด้วย · เวลารถบอกเฉพาะคันที่ยังไม่ออก', () => {
    const r = day(), t = N.answer(['SO-C1', 'SO-A', 'XX-1', 'X2', 'SO-E'].map(r.one), { now: NOW, cars, miss: ['SO-7777'] });
    expect(t.split('\n')).toEqual(['สถานะ 27/12 เวลา 13:47 น.', 'SO-C1  KEX  แพ็กแล้ว 10:24 น.  Tracking C1', 'SO-A  KEX  กำลังรอแพ็ก รถออก 14:40', 'XX-1  Best  รอ PDF จาก Best', 'X2  Business Idea  ของแถมไม่มีขนาดกล่อง', 'SO-E  KEX  เลื่อนไป 30/12', 'SO-7777  ไม่มีในระบบ']);
  });
  it('ไม่มีชื่อ เบอร์ ที่อยู่ลูกค้า · ไม่บอกว่าหัวหน้าให้ผ่าน', () => {
    const r = day(), t = N.answer(r.list, { now: NOW, cars }); expect(t).not.toMatch(/สมมติ|080-|88\/1/); expect(t.split('\n')).toHaveLength(r.list.length + 1); expect(N.answer([Object.assign({}, r.one('SO-C1'), { pass: true })], { now: NOW, cars })).toContain('แพ็กแล้ว 10:24');
  });
  it('แพ็กวันก่อนบอกวันที่ · งานวันหน้าบอกวันส่ง', () => { const r = make([L('K1', done('2026-12-26T03:00:00Z')), L('K2', { day: '2026-12-29' })]); expect(N.answer(r.list, { now: NOW, cars }).split('\n').slice(1).sort()).toEqual(['SO-K1  KEX  แพ็กแล้ว 26/12 10:00 น.  Tracking K1', 'SO-K2  KEX  กำลังรอแพ็ก ส่ง 29/12']); });
});

describe('หมุด', () => {
  let box; beforeEach(() => { box = {}; globalThis.localStorage = { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = String(v); } }; });
  it('จำข้ามการเปิดหน้าใหม่ จดแค่เลขออเดอร์กับเวลา · ใหม่สุดขึ้นก่อน · กดซ้ำ = เอาออก · เกิน 14 วันหายเอง', () => {
    let t = 1000 * 864e5; const p = N.pins(() => t); expect(p.flip('KEX|SO-1')).toBe(true); t += 5; p.flip('Best|XX-2'); expect(p.list()).toEqual(['Best|XX-2', 'KEX|SO-1']); expect(JSON.parse(box['wms:team:odPin'])).toEqual({ 'KEX|SO-1': 864e8, 'Best|XX-2': 864e8 + 5 });
    const q = N.pins(() => t); expect(q.has('KEX|SO-1')).toBe(true); expect(q.flip('KEX|SO-1')).toBe(false); expect(q.list()).toEqual(['Best|XX-2']); t += 15 * 864e5; expect(N.pins(() => t).list()).toEqual([]);
  });
  it('ไม่เกิน 60 หมุด · ย้อนได้เรียงเหมือนเดิม · ของในเครื่องเสียก็เปิดหน้าได้', () => {
    let t = 1000 * 864e5; const p = N.pins(() => t); for (let i = 0; i < 65; i++) { t += 1; p.flip('KEX|' + i); } expect(p.list()).toHaveLength(60); expect(p.has('KEX|0')).toBe(false); expect(p.has('KEX|64')).toBe(true); const l = p.list(); p.set([]); expect(p.list()).toEqual([]); p.set(l); expect(p.list()).toEqual(l);
    box['wms:team:odPin'] = '{พัง'; expect(N.pins(() => t).list()).toEqual([]);
  });
});

describe('หน้าออเดอร์ใช้กติกาชุดนี้', () => {
  const app = fs.readFileSync(path.resolve(__dirname, '../../public/team/orders/ord-app.js'), 'utf8'), html = fs.readFileSync(path.resolve(__dirname, '../../public/team/orders/index.html'), 'utf8');
  it('ลิงก์ #need เดิมยังใช้ได้ · เจ้าที่อาจไม่ทันกดแล้วเห็นเฉพาะที่เหลือ · ติ๊กทั้งหมดไม่กวาดหมุดที่ไม่ได้อยู่ในช่องนั้น', () => {
    expect(app).toContain("if (h === '#need') { st.view = 'need'"); expect(app).toContain("st.view = hot ? 'left'"); expect(app).toContain("rows().l.forEach((o) =>"); expect(html).toContain('ติดอยู่ = เรื่องที่รอคนกด'); expect(app + html).not.toContain('ต้องจัดการ');
  });
});
