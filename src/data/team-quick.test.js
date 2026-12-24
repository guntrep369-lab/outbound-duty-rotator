/**
 * public/team/team-quick.js — บันทึกในหน้า "วันนี้" ของพนักงาน: ปิดกะ · OT · ยอดออเดอร์ · ออเดอร์ติดปัญหา
 * สิ่งที่ต้องแน่ใจ: รูปรายการเหมือนสมุดกะทุกช่อง (แต้ม / เตือนปิดกะ / รายงานใช้ต่อ) · ผิดแล้วไม่เขียนอะไร · ไม่ทับของเพื่อน
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const win = {};
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/team-today.js',
  'team/skill/skill.js', 'team/skill/pts.js', 'team/team-home.js', 'team/team-quick.js']) new Function('window', read(f))(win);
const Q = win.TeamQuick, L = win.ShiftLog, P = win.TeamPts, K = win.TeamSkill, H = win.TeamHome;

const CHAI = 'สมชาย ทดสอบ', JAI = 'ชูใจ ทดสอบ', D = '2026-12-23';
const LATE = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }];
const roster = (more) => ({ shiftDefs: LATE, periods: [{ id: 'p', start: '2026-12-13', groupA: 'morning' }], holidays: [], overrides: {},
  employees: [{ name: CHAI, nick: 'ชาย', group: 'A', dayOff: 0 }, { name: JAI, nick: 'ใจ', group: 'B', dayOff: 0 }], outsource: [], shiftLog: {}, ot: {}, osExtra: {}, ...more });
const ctx = (h, m = 0, more) => ({ day: D, shift: 'morning', who: 'ชาย', emp: CHAI, now: new Date(2026, 11, 23, h, m), ...more });
const T = (h, m = 0) => new Date(2026, 11, 23, h, m).getTime();
const clone = (v) => JSON.parse(JSON.stringify(v));
/** กดบันทึกด้วยค่าเริ่มต้น + ที่น้องกด */
const press = (k, R, c, f) => Q.save(k, R, c, { ...Q.init(k, R, c), ...f });

describe('ปิดกะ', () => {
  it('เวลาใส่ให้แล้ว · ไม่มีหยิบผิด — รายการเดียวกับสมุดกะ (done + errq) ไม่แตะ OS เสริมที่ไม่ได้ขอ', () => {
    const R = roster();
    expect(Q.init('close', R, ctx(16, 5))).toMatchObject({ time: '16:05', wrong: '', os: 'no', note: '' });
    expect(press('close', R, ctx(16, 5), { wrong: 'no' })).toEqual({ ok: true, msg: 'ปิดกะเช้าแล้ว 16:05' });
    expect(R.shiftLog).toEqual({
      [`done-${D}-morning`]: { kind: 'done', date: D, shift: 'morning', by: 'ชาย', at: T(16, 5), time: '16:05', acc: CHAI },
      [`errq-${D}-morning`]: { kind: 'errq', date: D, shift: 'morning', ans: 'none', by: 'ชาย', at: T(16, 5) },
    });
    expect(R.osExtra).toEqual({});
    expect([L.doneOf(R.shiftLog, D, 'morning').time, L.errAnswer(R.shiftLog, D, 'morning')]).toEqual(['16:05', 'none']);
  });
  it('มีหยิบผิด · OS เสริมมา · เลิกช้า · ฝากกะถัดไป — ลงครบ', () => {
    const R = roster({ osExtra: { [`${D}|morning`]: { req: 3 } } }), c = ctx(17, 10);
    expect(Q.init('close', R, c)).toMatchObject({ os: '', osn: 3 });
    expect(press('close', R, c, { wrong: 'yes', wtype: 'qty', word: ' cr-55 ', os: 'yes', osn: '2', why: 'truck', note: 'รถรอบเย็นยังไม่มา' }).ok).toBe(true);
    const all = Object.values(R.shiftLog);
    expect(all.find((e) => e.kind === 'done')).toMatchObject({ time: '17:10', reason: 'truck' });
    expect(all.find((e) => e.kind === 'err')).toEqual({ kind: 'err', by: 'ชาย', at: T(17, 10), date: D, found: 'before', type: 'qty', n: 1, shift: 'morning', order: 'CR-55' });
    expect(all.find((e) => e.kind === 'handover')).toEqual({ kind: 'handover', date: D, shift: 'morning', text: 'รถรอบเย็นยังไม่มา', open: true, by: 'ชาย', at: T(17, 10) });
    expect(R.osExtra[`${D}|morning`]).toEqual({ req: 3, got: 2, gotAt: T(17, 10), gotBy: 'ชาย' });
    expect(L.errAnswer(R.shiftLog, D, 'morning')).toBe('yes');
  });
  it('เลิกตรงเวลาไม่เก็บเหตุผล · ขอ OS ไว้แต่ไม่มา = 0', () => {
    const R = roster({ osExtra: { [`${D}|morning`]: { req: 3 } } });
    press('close', R, ctx(15, 50), { wrong: 'no', os: 'no', why: 'truck' });
    expect(R.shiftLog[`done-${D}-morning`].reason).toBeUndefined();
    expect(R.osExtra[`${D}|morning`].got).toBe(0);
    expect([Q.late(R, ctx(16), '16:00'), Q.late(R, ctx(16), '16:01'), Q.late(R, ctx(16), '')]).toEqual([false, true, false]);
  });
  it('ตอบไม่ครบ = บอกช่องที่ขาด และไม่เขียนอะไรเลย', () => {
    const R = roster({ osExtra: { [`${D}|morning`]: { req: 3 } } }), was = clone(R), c = ctx(16, 5);
    const bad = (f) => press('close', R, c, f).at;
    expect([bad({ time: '' }), bad({}), bad({ wrong: 'yes' }), bad({ wrong: 'no' }), bad({ wrong: 'no', os: 'yes', osn: '' }), bad({ wrong: 'no', os: 'yes', osn: '0' })])
      .toEqual(['time', 'wrong', 'wtype', 'os', 'osn', 'osn']);
    expect(R).toEqual(was);
  });
  it('เพื่อนปิดไปก่อน — ไม่ทับ บอกว่าใครปิดกี่โมง', () => {
    const R = roster({ shiftLog: { [`done-${D}-morning`]: { kind: 'done', date: D, shift: 'morning', time: '15:58', by: 'หญิง', at: 1 } } }), was = clone(R);
    expect(press('close', R, ctx(16, 5), { wrong: 'no' })).toEqual({ err: 'หญิง ปิดกะเช้าไปแล้ว 15:58', at: 'time', gone: true });
    expect(R).toEqual(was);
  });
  it('จดหยิบผิดไว้ระหว่างกะแล้ว — ไม่ถามซ้ำ ไม่ลงซ้ำ', () => {
    const R = roster({ shiftLog: { 'err-1': { kind: 'err', date: D, shift: 'morning', found: 'before', type: 'item', n: 1, by: 'หญิง', at: 1 } } });
    expect(Q.form('close', R, ctx(16), Q.init('close', R, ctx(16)))).toContain('จดไว้แล้ว 1 รายการ');
    expect(press('close', R, ctx(16, 5), {}).ok).toBe(true);
    expect(Object.values(R.shiftLog).filter((e) => e.kind === 'err' || e.kind === 'errq')).toHaveLength(1);
  });
});

describe('ลง OT ของฉัน', () => {
  it('กดชั่วโมง → เปลี่ยน → ไม่มี · กะที่นับ (otWho) ตามกะของฉัน · เวลาที่ตอบครั้งแรกคงไว้ (แต้ม)', () => {
    const R = roster(), id = `otans-${D}-${CHAI}`;
    expect(Q.save('ot', R, ctx(16), { h: 2 }).msg).toBe('ลง OT 2 ชม. แล้ว');
    expect([R.ot, R.osExtra]).toEqual([{ [`${D}|${CHAI}`]: 2 }, { [`${D}|morning`]: { otWho: { [CHAI]: 'ชาย' } } }]);
    expect(R.shiftLog[id]).toEqual({ kind: 'otans', date: D, name: CHAI, h: 2, by: 'ชาย', at: T(16), acc: CHAI });
    Q.save('ot', R, ctx(16, 5), { h: 0 });
    expect([R.ot, R.osExtra]).toEqual([{}, {}]);
    expect(R.shiftLog[id]).toMatchObject({ h: 0, at: T(16), editedAt: T(16, 5) });
  });
  it('พิมพ์เอง 2.5 ได้ · ว่าง / ตัวอักษร / เกิน 24 ไม่ได้', () => {
    const R = roster();
    expect(['', 'x', '25', '-1'].map((h) => Q.save('ot', R, ctx(16), { h }).at)).toEqual(['h', 'h', 'h', 'h']);
    expect(R.ot).toEqual({});
    Q.save('ot', R, ctx(16), { h: '2.5' });
    expect(R.ot[`${D}|${CHAI}`]).toBe(2.5);
  });
  it('ผลตรงกับแผ่น ⏱ OT ในสมุดกะ (otSetH ตัวจริง) — รวมที่เคยนับอยู่อีกกะ และของคนอื่นไม่หาย', () => {
    const html = read('team/shiftlog/index.html');
    const fn = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n}\n', a) + 2); };
    const one = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n', a)); };
    const page = (R, h, now) => new Function('data', 'WmsShifts', 'RosterCalc', 'window', 'now', 'h', 'name',
      `var _ot={date:'${D}',shift:'evening'},Date={now:function(){return now;}};function doneWho(){return 'ชาย';}function changed(){}function otFill(){}function otMe(){return {name:name};}` +
      `function withAcc(r){r.acc=name;return r;}function log(){return data.shiftLog;}` + ['oxMap', 'oxEmpty', 'otKey', 'otEntry'].map(one).join('\n') + fn('otSetH') + '\n' + fn('otAns') +
      ';otSetH(name,h);')(R, win.WmsShifts, win.RosterCalc, win, now, h, CHAI);
    const start = () => roster({ ot: { [`${D}|${CHAI}`]: 1, [`${D}|${JAI}`]: 3 }, osExtra: { [`${D}|evening`]: { req: 2, otWho: { [CHAI]: 'เก่า', [JAI]: 'ใจ' } } } });
    for (const h of [3, 0]) {
      const a = start(), b = start();
      page(a, h || null, T(16)); Q.save('ot', b, ctx(16), { h });
      expect(b).toEqual(a);
    }
  });
});

describe('ลงยอดออเดอร์', () => {
  it('ลงใหม่ · แก้ยอด (จำนวนชิ้นที่ใส่จากสมุดกะไม่หาย) · เพื่อนลงก่อนไม่ทับ', () => {
    const R = roster();
    expect(press('orders', R, ctx(15), { n: '' }).at).toBe('n');
    expect(press('orders', R, ctx(15), { n: '250' }).msg).toBe('ลงยอด 250 ออเดอร์แล้ว');
    expect(L.ordersOf(R.shiftLog, D)).toEqual({ kind: 'orders', date: D, shift: 'morning', orders: 250, by: 'ชาย', at: T(15), acc: CHAI });
    L.ordersOf(R.shiftLog, D).pieces = 400;
    expect(press('orders', R, ctx(16), { n: '260' }).ok).toBe(true);
    expect(L.ordersOf(R.shiftLog, D)).toMatchObject({ orders: 260, pieces: 400, at: T(15), editedAt: T(16), editedBy: 'ชาย' });
    expect(Q.save('orders', R, ctx(16), { n: '1', edit: false })).toMatchObject({ gone: true, err: 'ชาย ลงไปแล้ว 260 ออเดอร์' });
    expect(L.ordersOf(R.shiftLog, D).orders).toBe(260);
  });
});

describe('ออเดอร์ติดปัญหา', () => {
  it('ลงตามกะของคนบันทึก (ช่วงกะทับกัน) · เลขเป็นตัวใหญ่ · เหตุผลที่ต้องแจ้ง Logis ติดธงให้ · ขึ้นงานค้าง', () => {
    const R = roster();
    expect(press('prob', R, ctx(12, 50), { order: 'cr-1', reason: 'split', text: 'ขาด 1 ใบ' }).ok).toBe(true);
    expect(Object.values(R.shiftLog)).toEqual([{ date: D, shift: 'morning', kind: 'order', order: 'CR-1', reason: 'split', logis: true, open: true, by: 'ชาย', at: T(12, 50), text: 'ขาด 1 ใบ' }]);
    press('prob', R, ctx(12, 51, { emp: JAI, who: 'ใจ' }), { order: 'CR-2', reason: 'out' });
    expect(L.openItems(R.shiftLog, LATE).map((e) => [e.order, e.shift, e.logis])).toEqual([['CR-1', 'morning', true], ['CR-2', 'evening', false]]);
  });
  it('ไม่ใส่เลข / ไม่เลือกเหตุผลไม่บันทึก · ค้างอยู่แล้วเตือนก่อน กดอีกครั้งถึงลง · เปลี่ยนเลขเตือนใหม่', () => {
    const R = roster(), c = ctx(12);
    expect([press('prob', R, c, {}).at, press('prob', R, c, { order: 'CR-1' }).at]).toEqual(['order', 'reason']);
    press('prob', R, c, { order: 'CR-1', reason: 'out' });
    const r = press('prob', R, c, { order: 'cr-1', reason: 'out' });
    expect([r.at, r.dup, Object.keys(R.shiftLog).length]).toEqual(['order', 'CR-1', 1]);
    expect(press('prob', R, c, { order: 'CR-1', reason: 'out', again: 'CR-9' }).dup).toBe('CR-1');
    expect(press('prob', R, c, { order: 'CR-1', reason: 'out', again: 'CR-1' }).ok).toBe(true);
    expect(Object.keys(R.shiftLog)).toHaveLength(2);
  });
});

describe('แต้มกับรายการต้องทำ — บันทึกจากหน้านี้แล้วขึ้นเสร็จ ได้แต้มเหมือนเดิม', () => {
  it('ปิดกะ 2 + OT 1 + ออเดอร์ 1 · OT เมื่อวานที่ลืมตอบ ตอบเช้านี้ยังได้ +1', () => {
    const R = roster(), cfg = K.cfgOf({ auto: { on: true, start: '2026-12-01' } }), now = ctx(16, 5).now;
    Q.save('ot', R, ctx(9, 0, { day: '2026-12-22' }), { h: 0 });
    press('orders', R, ctx(15, 30), { n: '250' }); Q.save('ot', R, ctx(16), { h: 0 }); press('close', R, ctx(16, 5), { wrong: 'no' });
    const evs = P.events(R.shiftLog, cfg, { defs: LATE });
    expect(evs.map((e) => [e.k, e.d, e.pts]).sort()).toEqual([['close', D, 2], ['orders', D, 1], ['ot', '2026-12-22', 1], ['ot', D, 1]]);
    const x = H.todo({ R, emp: CHAI, now, my: H.myDay(R, CHAI, now), A: cfg.auto, evs });
    expect([x.allDone, x.left, x.earned]).toEqual([true, 0, 4]);
    expect(x.rows.find((r) => r.k === 'close').sh).toBe('morning');
  });
});

describe('ฟอร์ม', () => {
  const R = roster(), c = ctx(16, 5);
  const form = (k, f, e) => Q.form(k, R, c, { ...Q.init(k, R, c), ...f }, e);
  it('ทุกช่องมีป้ายชื่อ · ข้อความจากข้อมูลไม่หลุดเป็น HTML · ที่ผิดประกาศให้ได้ยิน', () => {
    const all = [form('close', { wrong: 'yes', os: 'yes', note: '"><img src=x>' }), form('ot', { more: true }), form('orders'), form('prob', { all: true })];
    for (const h of all) for (const m of h.matchAll(/<(?:input|select)[^>]* id="([^"]+)"/g)) expect(h, m[1]).toContain(`for="${m[1]}"`);
    expect(all[0]).not.toContain('<img');
    expect(form('orders', {}, { err: 'ใส่ยอด', at: 'n' })).toContain('role="alert">ใส่ยอด</p>');
  });
  it('OT: ยังไม่ตอบไม่มีอะไรขึ้นสี · ตอบแล้วขึ้นที่ตอบ · ชั่วโมงนอกปุ่มขึ้นที่ปุ่มสุดท้าย', () => {
    expect(form('ot')).not.toContain('aria-pressed="true"');
    const a = roster(); Q.save('ot', a, c, { h: 0 });
    expect(Q.form('ot', a, c, {})).toContain('class="qk-c on" data-qk-ot="0"');
    Q.save('ot', a, c, { h: 2.5 });
    expect(Q.form('ot', a, c, {})).toContain('class="qk-c on" data-qk-more="more" aria-expanded="false">2.5 ชม.');
  });
  it('ออเดอร์ติดปัญหา: 5 เหตุผลก่อน กดอื่น ๆ อีกถึงครบทุกเหตุผลของสมุดกะ', () => {
    const n = (h) => (h.match(/data-qk-c="reason"/g) || []).length;
    expect([n(form('prob')), n(form('prob', { all: true }))]).toEqual([5, L.REASONS.length]);
  });
});

describe('หน้าวันนี้ (index.html) — ต่อฟอร์มเข้ากับรายการ', () => {
  const html = read('team/index.html');
  it('โหลดหลังสมุดกะ · เฉพาะพนักงานที่ผูกชื่อแล้ว · หัวหน้าไม่เปลี่ยน', () => {
    expect(html.indexOf('src="team-quick.js"')).toBeGreaterThan(html.indexOf('src="shiftlog/shiftlog.js"'));
    expect(html).toContain('return !!(QK && isStaff() && m && m.emp);');
    expect(html).toContain("$('td-acts').hidden = !!(t && staff && qkOn());");
  });
  it('ป้าย "ตอนนี้" อ่านออกทั้งสว่างและมืด — สีเทาของ .hm-me-t span ไม่ทับสีของป้าย', () => {
    expect(html).toMatch(/\n\.hm-me-t \.hm-now\{[^}]*background:var\(--wms-primary\);color:#fff\}/);
    expect(html).toContain('html.tm-dark .hm-now{color:#0B1220}');
  });
  it('พิมพ์อยู่ไม่วาดทับ · อ่านข้อมูลใหม่ก่อนเขียน · บันทึกแล้วส่งขึ้นทันที', () => {
    expect(html).toContain('if (t && staff && qkTyping()) {');
    const sv = html.slice(html.indexOf('function qkSave('), html.indexOf("$('td-body').addEventListener('click'"));
    expect(sv).toContain('var d = localAll(), r = QK.save(');
    expect(sv).toContain('teamSync().sync()');
  });
});
