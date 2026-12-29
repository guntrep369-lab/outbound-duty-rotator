/**
 * public/team/team-scan.js — เอายอดกับหลักฐานจากยิงตรวจมาให้สมุดกะ / ส่งผิด / หน้าวันนี้
 * สิ่งที่ต้องแน่ใจ: เป็นตัวช่วยอย่างเดียว (คนกดเอง) · ไม่มีข้อมูล = ไม่ขึ้นอะไร · ไม่มีชื่อคน · ไม่ปนกับความแม่นยำ
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const win = {};
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/team-scan.js', 'team/team-quick.js']) new Function('window', read(f))(win);
const T = win.TeamScan, Q = win.TeamQuick, L = win.ShiftLog;
const D = '2026-12-23', at = (hm, d = D) => new Date(d + 'T' + hm + ':00+07:00').toISOString();
const R = { days: [{ d: D, so: 12, done: 9, qty: 30 }, { d: '2026-12-22', so: 0, done: 0, qty: 0 }], names: { B5: 'ที่นอน 5 ฟุต', B6: 'ที่นอน 6 ฟุต', P: 'หมอน' }, bad: [
  { t: at('09:00'), k: 'size', l: 'K1', so: 'SO-1', s: 'B6', w: 'B5', n: 2 }, { t: at('10:00'), k: 'size', l: 'K2', so: 'SO-2', s: 'B5', w: 'B6', n: 1 }, { t: at('10:01'), k: 'item', l: 'K2', so: 'SO-2', s: 'P', n: 1 },
  { t: at('11:00'), k: 'item', s: 'P', n: 1 }, { t: at('12:00'), k: 'over', l: 'K3', so: 'SO-3', s: 'P', n: 4 }, { t: at('13:00'), k: 'cancel', l: 'K4', so: 'SO-4', n: 1 }, { t: at('00:30', '2026-12-24'), k: 'item', l: 'K9', so: 'SO-9', s: 'P', n: 1 }] };

describe('ยอดกับที่จับได้', () => {
  it('ยอดของวัน · วันที่ไม่มีใบ = ไม่ขึ้นอะไร', () => {
    expect(T.of(R, D)).toEqual({ so: 12, done: 9, left: 3, qty: 30 });
    expect([T.of(R, '2026-12-22'), T.of(R, '2026-12-01'), T.of(null, D), T.of({ days: [] }, D)]).toEqual([null, null, null, null]);
  });
  it('นับเป็นกล่อง ใบเดียวผิดสองแบบ = กล่องเดียว · ยิงเกินกับใบยกเลิกแยกไว้ · หลังเที่ยงคืนยังเป็นของวันก่อน', () => {
    expect(T.hits(R, D)).toEqual({ n: 4, type: 'item', over: 1, dead: 1, text: 'ผิดชิ้น 3 · ผิดไซซ์ 2' });
    expect(T.hits(R, '2026-12-24')).toBeNull(); expect(T.hits({ bad: [] })).toBeNull(); expect(T.hits(null, D)).toBeNull();
    expect(T.hits({ bad: [R.bad[0]] })).toMatchObject({ n: 1, type: 'size', text: 'ผิดไซซ์ 1' }); expect(T.hits({ bad: [R.bad[4]] })).toMatchObject({ n: 0, type: '', over: 1 });
  });
  it('คู่ที่สลับกันรวมสองทาง ใช้ชื่อสินค้า', () => { expect(T.pairs(R)).toEqual([{ a: 'ที่นอน 5 ฟุต', b: 'ที่นอน 6 ฟุต', n: 2 }]); expect(T.pairs(null)).toEqual([]); });
});

describe('หลักฐานรายออเดอร์', () => {
  const l = (id, o) => ({ id, code: id, so: 'SO-1', car: 'KEX', day: D, st: 'done', at: at('14:02'), sn: 'โต๊ะ 1', who: 'บัญชีใครสักคน', items: [{ s: 'B5', q: 1 }], ...o });
  const E = [{ k: 'size', s: 'B6', t: at('14:00'), by: 'ใครสักคน' }, { k: 'hand', s: 'B5', n: 2, t: at('14:01') }, { k: 'hand', s: 'B5', n: 1, no: 'over', t: at('14:01') }, { k: 'clip', x: { d: '2026-12-23', f: 'K1.webm' }, sn: 'โต๊ะ 1', t: at('14:03') }];
  it('ครบ / บางกล่อง / ยังไม่ยิง / ยกเลิกหมด — บอกคำเดียวจบ', () => {
    const say = (...a) => T.say(T.proof(a, []));
    expect(say(l('K1'))).toEqual(['ok', 'ยิงครบทุกชิ้น']); expect(say(l('K1'), l('K2'))).toEqual(['ok', 'ยิงครบทุกชิ้น 2 กล่อง']);
    expect(say(l('K1'), l('K2', { st: 'wait', at: undefined }))).toEqual(['bad', 'ยิงแล้ว 1/2 กล่อง']); expect(say(l('K1', { st: 'hold' }))[1]).toBe('ยังไม่ได้ยิงตรวจ');
    expect(say(l('K1', { st: 'cancel' }))[1]).toBe('ใบยกเลิก / เลื่อน'); expect(say(l('K1'), l('K2', { st: 'cancel' }))[1]).toBe('ยิงครบทุกชิ้น'); expect(T.say(null)).toEqual(['', '']);
  });
  it('เอาเฉพาะที่ช่วยไล่เรื่อง ไม่มีชื่อบัญชี · นับเองเตือนไว้ · ก้อนที่เก็บถาวรเล็ก', () => {
    const p = T.proof([l('K1')], [E]); expect(p).toMatchObject({ s: 'all', n: 1, d: 1, day: D, bad: 1, hand: 2 }); expect(p.rows[0].clip).toEqual({ d: '2026-12-23', f: 'K1.webm', sn: 'โต๊ะ 1' });
    expect(JSON.stringify(p)).not.toContain('ใครสักคน'); expect(T.keep(p)).toEqual({ s: 'all', n: 1, d: 1, at: Date.parse(at('14:02')), bad: 1, hand: 2 }); expect(T.keep(T.proof([l('K1', { st: 'wait', at: undefined })], []))).toEqual({ s: 'no', n: 1, d: 0 });
  });
  it('เลขตรงทั้งเลขก่อน · พิมพ์บางส่วนใช้ได้เมื่อเหลือออเดอร์เดียว ไม่เดาข้ามออเดอร์', () => {
    const a = [l('K1', { so: 'SO-100' }), l('K2', { so: 'SO-1001' })];
    expect(T.pick(a, 'SO-100').map((x) => x.id)).toEqual(['K1']); expect(T.pick(a, 'SO-10')).toEqual([]); expect(T.pick([a[1]], '1001').length).toBe(1);
  });
});

describe('ต่อฐาน', () => {
  it('ของจริงเรียก scan_* · ยอดวันเดิมถามซ้ำใน 1 นาทีใช้ของเดิม · ผิดพลาดไม่จำไว้', async () => {
    const calls = []; let down = false;
    const db = { mode: 'live', rpc: async (n, a) => { calls.push([n, a]); if (down) throw new Error('เน็ตหลุด'); return n === 'scan_day' ? R : n === 'scan_find' ? [{ id: 'K1', code: 'K1', so: 'SO-1', day: D, st: 'done', at: at('14:02') }] : { ev: [] }; } };
    const x = T.open(db); await x.day(D, D); await x.day(D, D); expect(calls).toEqual([['scan_day', { p_from: D, p_to: D }]]);
    expect((await x.look(' so-1 ')).s).toBe('all'); expect(calls.slice(1)).toEqual([['scan_find', { p_q: 'SO-1' }], ['scan_story', { p_id: 'K1' }]]); expect(await x.look('SO-')).toBeNull(); expect(calls.length).toBe(3);
    down = true; await expect(x.day('2026-12-01', D)).rejects.toThrow(); down = false; expect(await x.day('2026-12-01', D)).toBe(R);
  });
  it('ไม่มีฐาน / โหมดซ้อมที่ยังไม่เคยเปิดหน้ายิงตรวจ — ไม่พัง และไม่สร้างข้อมูลแทนหน้านั้น', async () => {
    expect([T.open(null), T.open({ mode: 'live' })]).toEqual([null, null]);
    const x = T.open({ mode: 'demo' }); expect(await x.day(D, D)).toEqual({ days: [], bad: [], names: {} }); expect(await x.look('SO-1')).toBeNull();
  });
});

describe('หน้าวันนี้ของพนักงาน', () => {
  const CHAI = 'สมชาย ทดสอบ', LATE = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }];
  const roster = () => ({ shiftDefs: LATE, periods: [{ id: 'p', start: '2026-12-13', groupA: 'morning' }], holidays: [], overrides: {}, employees: [{ name: CHAI, nick: 'ชาย', group: 'A', dayOff: 0 }], outsource: [], shiftLog: {}, ot: {}, osExtra: {} });
  const c = (o) => ({ day: D, shift: 'evening', who: 'ชาย', emp: CHAI, now: new Date(2026, 11, 23, 19, 0), ...o }), S = { of: T.of(R, D), hit: T.hits(R, D) };
  it('ยอดออเดอร์: ขึ้นปุ่มให้กดเอง ช่องยังว่าง · กดแล้วบันทึกได้เลย', () => {
    const r = roster(), f = Q.init('orders', r, c()), h = Q.form('orders', r, c({ scan: S }), f); expect(f.n).toBe(''); expect(h).toContain('data-qk-c="n" data-v="12"'); expect(h).toContain('📦 ใช้ยอดยิงตรวจ 12');
    f.n = '12'; expect(Q.form('orders', r, c({ scan: S }), f)).toContain('class="qk-c on" data-qk-c="n"'); expect(Q.save('orders', r, c(), f).ok).toBe(true); expect(L.ordersOf(r.shiftLog, D).orders).toBe(12);
  });
  it('ปิดกะ: บอกว่าเครื่องจับได้กี่กล่อง หักที่จดแล้ว · ยังยิงไม่ครบกี่ออเดอร์ · ไม่ตอบแทน', () => {
    const r = roster(), f = Q.init('close', r, c()), h = Q.form('close', r, c({ scan: S }), f); expect(h).toContain('📦 วันนี้เครื่องยิงจับได้ 4 กล่อง (ผิดชิ้น 3 · ผิดไซซ์ 2)'); expect(h).toContain('📦 ยังยิงตรวจไม่ครบ 3 ออเดอร์'); expect([f.wrong, f.miss]).toEqual(['', '']);
    r.shiftLog['err-1'] = { kind: 'err', date: D, shift: 'morning', found: 'before', type: 'size', n: 3 }; expect(Q.scan('wrong', r, c({ scan: S }), f)).toContain('จดไว้แล้ว 3');
    expect(Q.scan('miss', r, c({ scan: { of: { so: 5, done: 5, left: 0, qty: 5 }, hit: null } }), f)).toBe('📦 ยิงตรวจครบทุกออเดอร์');
  });
  it('ไม่มีข้อมูลยิงตรวจ — ฟอร์มเหมือนเดิม ไม่มีคำว่ายิงตรวจ', () => {
    const r = roster(); for (const k of ['orders', 'close']) for (const s of [undefined, { of: null, hit: null }]) expect(Q.form(k, r, c({ scan: s }), Q.init(k, r, c()))).not.toMatch(/ยิง/);
  });
  it('มาทีหลังฟอร์ม เติมเฉพาะช่องของมัน ช่องที่กำลังพิมพ์ไม่หลุด', () => {
    const html = read('team/index.html'), at = html.indexOf('function qkScan('), fn = html.slice(at, html.indexOf('\n  }\n', at));
    expect(html.indexOf('src="team-scan.js"')).toBeLessThan(html.indexOf('src="team-quick.js"')); expect(fn).toContain("querySelectorAll('[data-qk-s]')"); expect(fn).not.toMatch(/qkDraw|renderHome/); expect(fn).toContain('if (qk !== me) return;');
  });
});

describe('สมุดกะ / แท็บส่งผิด', () => {
  const html = read('team/shiftlog/index.html');
  const fn = (name) => { const a = html.indexOf('function ' + name + '('); return html.slice(a, html.indexOf('\n}\n', a) + 2); };
  const line = (name) => { const a = html.indexOf('function ' + name + '('); return html.slice(a, html.indexOf('\n', a)); };
  it('ยอดออเดอร์จากยิงตรวจเป็นปุ่มให้กด ไม่เติมลงช่องเอง — ช่วงทดลองยังยิงไม่ครบทุกงาน', () => {
    expect(fn('tsBtn')).toContain('ordFill('); expect(fn('csFill')).toContain('csOrd('); expect(fn('csFill')).toContain('var o=L.ordersOf(log(),d),pre=o||dayOrders(d)'); expect(fn('tsLoad')).toContain('!_csDirty'); expect(fn('tsLoad')).not.toMatch(/ordFill|changed\(/);
  });
  it('ที่เครื่องจับได้ หักที่จดแล้วของทั้งวัน — สองกะเวลาทับกัน ไม่จดซ้ำ', () => {
    const lg = { a: { kind: 'err', date: D, shift: 'morning', found: 'before', type: 'item', n: 3 }, b: { kind: 'err', date: D, found: 'after', type: 'item', n: 9 }, c: { kind: 'err', date: '2026-12-22', found: 'before', n: 5 } };
    const g = new Function('TS', '_ts', 'L', 'log', 'defs', line('tsHits') + '\n' + fn('tsLeft') + '\nreturn tsLeft;');
    expect(g(T, R, L, () => lg, () => [])(D)).toEqual({ n: 4, type: 'item', text: 'ผิดชิ้น 3 · ผิดไซซ์ 2', had: 3, left: 1 });
    expect(g(T, R, L, () => ({}), () => [])('2026-12-20')).toBeNull(); expect(g(null, null, L, () => ({}), () => [])(D)).toBeNull();
  });
  it('วันกับกะจากใบ: ตรวจช้ากว่าวันส่งใช้วันที่ตรวจ · เวลาที่สองกะทำงานพร้อมกันไม่เดากะ', () => {
    const LATE = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }];
    const g = new Function('L', 'defs', 'fd', fn('errScanDay') + '\nreturn errScanDay;')(L, () => LATE, (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    const p = (h, d = 23) => ({ day: D, at: new Date(2026, 11, d, h, 5).getTime() });
    expect([g(p(8)), g(p(12)), g(p(17)), g(p(8, 24)), g(p(8, 22)), g({ day: D, at: 0 })]).toEqual([{ date: D, shift: 'morning' }, { date: D, shift: '' }, { date: D, shift: 'evening' }, { date: '2026-12-24', shift: 'morning' }, { date: D, shift: '' }, { date: D, shift: '' }]);
  });
  it('เก็บหลักฐานติดรายการ เปลี่ยนเลขแล้วไม่ค้างของเลขเก่า · จดไว้แล้วเปิดของเดิม ไม่จดซ้ำ', () => {
    const sv = fn('errSave'); expect(sv).toContain('if(_errPf&&od===_errPq){rec.scan=TS.keep(_errPf);rec.scan.o=od;}'); expect(sv).toContain('else if(rec.scan&&rec.scan.o!==od)delete rec.scan;');
    const go = fn('errGo'); expect(go).toContain('if(had)errEdit(had.id);else errNew('); expect(go).toContain('!otReady()');
  });
  it('ตัวเลขจากเครื่องยิงไม่เข้าไปในความแม่นยำ', () => { expect(read('team/shiftlog/shiftlog.js')).not.toMatch(/TeamScan|scan_/); expect(html).toContain('นับแยก ไม่รวมในความแม่นยำ'); });
  it('ลิงก์ไปกลับใช้คำเดียวกันทั้งสองหน้า', () => {
    const app = read('team/orders/ord-app.js'), head = read('team/scan/scan-head.js');
    expect(html).toContain("#find='+encodeURIComponent("); expect(app).toContain('/^#(find|in|car|left|day)=(.+)$/'); expect(html).toContain('../orders/'); expect(app).toContain('#err='); expect(head).toContain("'#err=' + encodeURIComponent("); expect(html).toContain('/^#err=/.test(location.hash)');
  });
});
