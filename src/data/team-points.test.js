/**
 * แต้มลงข้อมูล + ร้านแลกแต้ม (team_v16_points) — public/team/skill/pts.js · shop-db.js · skill.js · team-db.js stamp
 * ตัวคิดแต้ม (ฟังก์ชันล้วน) + ฐานข้อมูลจริงบน PGlite: ใส่ acc / sat ให้สมุดกะ · คำขอแลกของ · สิทธิ์ RLS
 * โหมดซ้อม (TeamDB.mem + TeamShop.demo) กับ SQL ต้องได้ผลเท่ากันทุกขั้น · ข้อมูลสมมติทั้งหมด ไม่ใช่รายชื่อจริง
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg } from './team-pg.js';

const pub = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const win = { crypto: globalThis.crypto };
for (const f of ['wms-shifts.js', 'team/team-db.js', 'team/skill/skill.js', 'team/skill/pts.js', 'team/skill/shop-db.js']) new Function('window', pub(f))(win);
const { TeamDB: T, TeamSkill: K, TeamPts: P, TeamShop: S } = win;

const A = 'สมชาย ใจดี', B = 'มะลิ ทองดี', C = 'บอย';
const PEOPLE = [{ name: A, nick: 'ต้น' }, { name: B }, { name: C }];
const START = '2026-12-01';
const cfgOn = (auto = {}, more = {}) => K.cfgOf({ auto: { on: true, start: START, ...auto }, ...more });
const ms = (d, hm) => { const [y, m, dd] = d.split('-').map(Number), [h, mi] = hm.split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
// กะเริ่มต้น: เช้า 07–16 · บ่าย 16–24 → ปิดกะเช้าได้แต้มถึง 18:00 · ปิดกะบ่าย / ออเดอร์ / OT ถึง 02:00 ของวันถัดไป
const done = (d, sh, by, hm, acc = by) => ({ ['done-' + d + '-' + sh]: { kind: 'done', date: d, shift: sh, time: '16:00', by, at: ms(...hm), ...(acc ? { acc, sat: ms(...hm) } : {}) } });
const orders = (d, by, hm, acc = by) => ({ ['orders-' + d]: { kind: 'orders', date: d, shift: 'morning', orders: 120, by, at: ms(...hm), ...(acc ? { acc, sat: ms(...hm) } : {}) } });
const otans = (d, name, h, hm, acc = name) => ({ ['otans-' + d + '-' + name]: { kind: 'otans', date: d, name, h, by: name, at: ms(...hm), ...(acc ? { acc, sat: ms(...hm) } : {}) } });

describe('ตั้งค่าแต้มลงข้อมูล (autoOf)', () => {
  it('ยังไม่ตั้ง = ปิดอยู่ · ค่าที่ตกลง: ปิดกะ 2 ออเดอร์ 1 OT 1 ส่งมอบด่วน 5 เพดาน 30 · ภายใน 2 ชม. · งบ 1,000 · โบนัสทีมปิด', () => {
    expect(K.cfgOf(null).auto).toEqual({ on: false, start: '', close: 2, orders: 1, ot: 1, pick: 5, cap: 30, closeH: 2, budget: 1000, team: { on: false, pts: 5, pct: 100 } });
    expect(K.cfgOf(null).rewards.map((r) => [r.id, r.cost, r.baht, r.lim])).toEqual([['water', 10, 10, 0], ['snack', 15, 20, 0], ['meal', 60, 60, 1]]);
  });
  it('ค่าเพี้ยนใช้ค่าเริ่มต้นของช่องนั้น', () => {
    const a = K.autoOf({ on: 'yes', start: '1/12/2026', close: -1, orders: 3, ot: 'x', pick: 51, cap: 1000, closeH: 2.5, budget: 500, team: { on: true, pts: 99, pct: 40 } });
    expect(a).toEqual({ on: false, start: '', close: 2, orders: 3, ot: 1, pick: 5, cap: 30, closeH: 2, budget: 500, team: { on: true, pts: 5, pct: 100 } });
    expect(K.autoOf({ pick: 0 }).pick).toBe(0);
    expect(K.autoOf({ pick: 12 }).pick).toBe(12);
  });
});

describe('ช่องแต้ม · ตรงเวลา · เพดาน (events)', () => {
  const cfg = cfgOn();
  it('ระบบปิด = ไม่มีแต้ม', () => {
    expect(P.events(done('2026-12-10', 'morning', A, ['2026-12-10', '16:05']), K.cfgOf(null), {})).toEqual([]);
  });
  it('ปิดกะภายใน 2 ชม. +2 · เกิน = ลงช้า 0 · ไม่มี acc (เครื่องกลาง) ไม่ได้แต้ม · ก่อนวันเริ่มไม่นับ', () => {
    const log = {
      ...done('2026-12-10', 'morning', A, ['2026-12-10', '17:59']),
      ...done('2026-12-10', 'evening', B, ['2026-12-11', '02:01']),
      ...done('2026-12-11', 'morning', C, ['2026-12-11', '16:10'], ''),
      ...done('2026-11-30', 'morning', A, ['2026-11-30', '16:10']),
    };
    const ev = P.events(log, cfg, {});
    expect(ev.map((s) => [s.k, s.p, s.d, s.pts, s.why])).toEqual([['close', A, '2026-12-10', 2, ''], ['close', B, '2026-12-10', 0, 'late']]);
  });
  it('ออเดอร์ / ตอบ OT ได้ถึงตีสองของวันถัดไป · ตอบว่า "ไม่มี OT" ก็ได้แต้ม · OT ต้องเป็นชื่อของตัวเอง', () => {
    const log = {
      ...orders('2026-12-10', A, ['2026-12-11', '01:30']),
      ...orders('2026-12-12', B, ['2026-12-13', '09:00']),
      ...otans('2026-12-10', A, 0, ['2026-12-10', '20:00']),
      ...otans('2026-12-10', B, 2, ['2026-12-10', '23:00'], A),     // ตอบ OT ให้คนอื่น = ไม่ใช่ช่องของใคร
    };
    const ev = P.events(log, cfg, {});
    expect(ev.map((s) => [s.k, s.p, s.pts, s.why])).toEqual([['ot', A, 1, ''], ['orders', A, 1, ''], ['orders', B, 0, 'late']]);
  });
  it('ลืมตอบ OT: ตอบได้แต้มถึงสิ้นวันถัดไป (ตีสองของอีกวัน) · เลยนั้น = ลงช้า 0', () => {
    const log = {
      ...otans('2026-12-10', A, 0, ['2026-12-11', '20:00']),
      ...otans('2026-12-10', B, 0, ['2026-12-12', '01:59']),
      ...otans('2026-12-10', C, 0, ['2026-12-12', '02:01']),
    };
    expect(P.events(log, cfg, {}).map((s) => [s.p, s.pts, s.why])).toEqual([[A, 1, ''], [B, 1, ''], [C, 0, 'late']]);
    expect(new Date(P.otDue(cfg.auto, null, '2026-12-10'))).toEqual(new Date(2026, 11, 12, 2, 0));
  });
  it('เพดาน 30 ต่อเดือน: ชนเพดานได้บางส่วน แล้วเต็มเดือน · เดือนใหม่เริ่มใหม่', () => {
    const log = {};
    for (let i = 1; i <= 16; i++) Object.assign(log, done('2026-12-' + String(i).padStart(2, '0'), 'morning', A, ['2026-12-' + String(i).padStart(2, '0'), '16:30']));
    Object.assign(log, orders('2026-12-15', A, ['2026-12-15', '10:00']));
    Object.assign(log, done('2027-01-02', 'morning', A, ['2027-01-02', '16:30']));
    const ev = P.events(log, cfgOn({ cap: 30 }), {});
    expect(P.autoSum(ev)).toEqual({ [A]: 32 });
    expect(P.monthUsed(ev, A, '2026-12')).toBe(30);
    expect(ev.filter((s) => s.why === 'cap').map((s) => [s.d, s.pts])).toEqual([['2026-12-15', 1], ['2026-12-16', 0]]);
    // เวลาเรียง: 15 ธ.ค. ออเดอร์ 10:00 มาก่อนปิดกะ 16:30 → ออเดอร์ได้ 1 (รวม 29) ปิดกะได้ 1 (ชนเพดาน)
    const c = P.events(log, cfgOn({ cap: 29 }), {}).filter((s) => s.d === '2026-12-15');
    expect(c.map((s) => [s.k, s.pts, s.why])).toEqual([['orders', 1, ''], ['close', 0, 'cap']]);
  });
  it('หัวหน้ายกเลิกแต้ม (nopt) = 0 · ยกเลิกการยกเลิก = แต้มกลับมา · คนที่ซ่อน / ไม่อยู่ในรายชื่อไม่ได้แต้ม', () => {
    const log = { ...done('2026-12-10', 'morning', A, ['2026-12-10', '16:30']), ...orders('2026-12-10', C, ['2026-12-10', '12:00']) };
    const ev = P.events(log, cfg, {});
    const st = K.build(cfg, [], PEOPLE, '2026-12-12', { auto: P.autoSum(ev) });
    const rows = K.checkNopt(cfg, st, ev.find((s) => s.p === A), 'กดปิดกะแทนคนอื่น');
    const spent = K.build(cfg, [{ id: 'r1', d: '2026-12-11', at: 1, t: 'redeem', p: A, s: 'x', why: 'x', pts: -1 }], PEOPLE, '2026-12-12', { auto: P.autoSum(ev) });
    expect(() => K.checkNopt(cfg, spent, ev.find((s) => s.p === A), 'x')).toThrow('แต้มของ ' + A + ' จะติดลบ');
    expect(rows).toEqual([{ t: 'nopt', p: A, ref: 'close|2026-12-10|morning', why: 'กดปิดกะแทนคนอื่น', pts: 0 }]);
    const list = [{ id: 'n1', d: '2026-12-11', at: 1, by: 'หัวหน้า', ...rows[0] }];
    expect(P.events(log, cfg, { list }).map((s) => [s.p, s.pts, s.why])).toEqual([[C, 1, ''], [A, 0, 'void']]);
    expect(() => K.checkNopt(cfg, K.build(cfg, list, PEOPLE, '2026-12-12'), ev.find((s) => s.p === A), 'ซ้ำ')).toThrow('แต้มนี้ยกเลิกไปแล้ว');
    expect(() => K.checkNopt(cfg, st, ev[0], '  ')).toThrow('บอกเหตุผลที่ยกเลิก');
    expect(() => K.checkNopt(cfg, st, null, 'x')).toThrow('ไม่พบแต้มนี้');
    list[0].void = { by: 'หัวหน้า', at: 2, why: 'ดูผิด' };
    expect(P.events(log, cfg, { list }).map((s) => s.pts)).toEqual([1, 2]);
    expect(P.events(log, cfgOn({}, { hide: [C] }), {}).map((s) => s.p)).toEqual([A]);
    expect(P.events(log, cfg, { people: [A] }).map((s) => s.p)).toEqual([A]);
  });
  it('ช่องละ 1 แต้ม: ปิดกะ / ออเดอร์มีรหัสเดียวต่อกะ / วัน · ตอบ OT คนละช่อง', () => {
    const log = { ...otans('2026-12-10', A, 1, ['2026-12-10', '20:00']), ...otans('2026-12-10', B, 0, ['2026-12-10', '20:01']) };
    expect(P.events(log, cfg, {}).map((s) => s.id)).toEqual(['ot|2026-12-10|' + A, 'ot|2026-12-10|' + B]);
  });
  it('โบนัสทีม: ปิดไว้ = ไม่มี · เปิด + ครบ 100% ทั้งสัปดาห์ = คนที่ได้แต้มตรงเวลาสัปดาห์นั้นได้ +5', () => {
    const log = {};
    for (let d = 7; d <= 13; d++) {
      const day = '2026-12-' + String(d).padStart(2, '0');
      Object.assign(log, done(day, 'morning', A, [day, '16:30']), done(day, 'evening', B, [day, '23:50']), orders(day, A, [day, '12:00']));
    }
    const now = new Date(2026, 11, 20);
    expect(P.events(log, cfg, { now }).filter((s) => s.k === 'team')).toEqual([]);
    const on = cfgOn({ team: { on: true, pts: 5, pct: 100 }, cap: 999 });
    expect(P.events(log, on, { now }).filter((s) => s.k === 'team').map((s) => [s.p, s.d, s.pts])).toEqual([[B, '2026-12-13', 5], [A, '2026-12-13', 5]]);
    delete log['orders-2026-12-09'];
    expect(P.events(log, on, { now }).filter((s) => s.k === 'team')).toEqual([]);
  });
});

describe('🚚 ส่งมอบด่วน คันละ 5 แต้ม (picks จาก PickupDB.ptsRows)', () => {
  const cfg = cfgOn();
  const iso = (d, hm) => new Date(ms(d, hm)).toISOString();
  const pk = (id, acc, d, hm, ord = 'CR-9000' + id.slice(-1)) => ({ id: '00000000-0000-4000-8000-00000000000' + id.slice(-1), at: iso(d, hm), acc, ord });
  it('คันละ +5 เข้าชื่อคนบันทึก · ไม่มีลงช้า · วัน = วันที่บันทึก · ก่อนวันเริ่ม / ไม่มีชื่อ / ข้อมูลเสีย ไม่นับ', () => {
    const picks = [pk('p1', A, '2026-12-10', '23:50'), pk('p2', B, '2026-12-11', '08:00'), pk('p3', A, '2026-11-30', '10:00'),
      { id: 'x', at: iso('2026-12-10', '10:00'), acc: '' }, { id: 'y', at: 'เมื่อวาน', acc: A }, null];
    const ev = P.events({}, cfg, { picks });
    expect(ev.map((s) => [s.k, s.p, s.d, s.pts, s.why, s.ord])).toEqual([['pick', A, '2026-12-10', 5, '', 'CR-90001'], ['pick', B, '2026-12-11', 5, '', 'CR-90002']]);
    expect(ev[0].id).toBe('pick|00000000-0000-4000-8000-000000000001');
    expect(P.events({}, cfg, {})).toEqual([]);
  });
  it('หัวหน้าตั้ง 0 = ไม่นับ · ตั้งค่าอื่นได้ · คนที่ซ่อน / ไม่อยู่ในรายชื่อไม่ได้', () => {
    const picks = [pk('p1', A, '2026-12-10', '10:00'), pk('p2', C, '2026-12-10', '11:00')];
    expect(P.events({}, cfgOn({ pick: 0 }), { picks })).toEqual([]);
    expect(P.events({}, cfgOn({ pick: 8 }), { picks }).map((s) => s.pts)).toEqual([8, 8]);
    expect(P.events({}, cfgOn({}, { hide: [C] }), { picks }).map((s) => s.p)).toEqual([A]);
    expect(P.events({}, cfg, { picks, people: [A] }).map((s) => s.p)).toEqual([A]);
  });
  it('นับรวมเพดานเดือนกับปิดกะ / ออเดอร์ / OT ตามลำดับเวลา · หัวหน้ายกเลิกรายคันได้', () => {
    const log = {};
    for (let i = 1; i <= 13; i++) { const d = '2026-12-' + String(i).padStart(2, '0'); Object.assign(log, done(d, 'morning', A, [d, '16:30'])); }   // 26 แต้ม
    const picks = [pk('p1', A, '2026-12-14', '10:00'), pk('p2', A, '2026-12-15', '10:00')];
    const ev = P.events(log, cfg, { picks });
    expect(ev.filter((s) => s.k === 'pick').map((s) => [s.pts, s.why])).toEqual([[4, 'cap'], [0, 'cap']]);
    expect(P.monthUsed(ev, A, '2026-12')).toBe(30);
    const st = K.build(cfg, [], PEOPLE, '2026-12-16', { auto: P.autoSum(ev) });
    const rows = K.checkNopt(cfg, st, ev.find((s) => s.k === 'pick' && s.pts), 'บันทึกซ้ำคันเดิม');
    expect(rows).toEqual([{ t: 'nopt', p: A, ref: 'pick|00000000-0000-4000-8000-000000000001', why: 'บันทึกซ้ำคันเดิม', pts: 0 }]);
    const ev2 = P.events(log, cfg, { picks, list: [{ id: 'n1', d: '2026-12-16', at: 1, ...rows[0] }] });
    expect(ev2.filter((s) => s.k === 'pick').map((s) => [s.pts, s.why])).toEqual([[0, 'void'], [4, 'cap']]);
  });
  it('กระเป๋า / ประวัติ / วันนี้ / สรุปเดือน เห็นส่งมอบด่วนพร้อมเลขออเดอร์', () => {
    const picks = [pk('p1', A, '2026-12-10', '10:00')];
    const w = P.wallet({ cfg, list: [] }, { employees: PEOPLE, shiftLog: {} }, [], new Date(2026, 11, 10, 12, 0), PEOPLE, picks);
    expect(w.st.people.find((p) => p.name === A)).toMatchObject({ auto: 5, use: 5 });
    expect(P.wallet({ cfg, list: [] }, { employees: PEOPLE, shiftLog: {} }, [], new Date(2026, 11, 10, 12, 0), PEOPLE).st.people.find((p) => p.name === A).auto).toBe(0);
    expect(P.history(cfg, w.st, w.ev, [], A).map((x) => [x.kind, x.text, x.pts])).toEqual([['auto', '🚚 ส่งมอบด่วน CR-90001', 5]]);
    expect(P.today(cfg, w.ev, {}, A, ['morning'], null, new Date(2026, 11, 10, 12, 0)).got.map((s) => [s.k, s.pts])).toEqual([['pick', 5]]);
    expect(P.monthBy(w.ev, '2026-12')[A]).toEqual({ close: 0, orders: 0, ot: 0, pick: 1, team: 0, late: 0, pts: 5 });
    expect(P.KINDS.pick).toBe('🚚 ส่งมอบด่วน');
  });
});

describe('🚚 ส่งมอบด่วน — หน้าเว็บส่งคันที่ได้แต้มเข้ากระเป๋า', () => {
  it('หน้าพาสปอร์ต / ร้าน / วันนี้ โหลด pickup-db.js แล้วส่ง ptsRows เข้า wallet · หัวหน้าตั้งแต้มต่อคันได้ · สรุปเดือนมีคอลัมน์ส่งมอบ', () => {
    const sk = pub('team/skill/index.html'), sh = pub('team/skill/shop.html'), hm = pub('team/index.html');
    for (const [f, h] of [['skill', sk], ['shop', sh]]) expect(h, f).toContain('<script src="../pickup/pickup-db.js"></script>');
    expect(hm).toContain('<script src="pickup/pickup-db.js"></script>');
    expect(sk).toContain('W = P.wallet(D, R, REQS, new Date(), people(), PICKS);');
    expect(sk).toContain("PICK ? PICK.ptsRows().catch(function () { return PICKS; }) : []]);");
    expect(sh).toContain('W = P.wallet(D, R, REQS, new Date(), null, PICKS);');
    expect(sh).toContain("pick ? pick.ptsRows().catch(function () { return PICKS; }) : [],");
    expect(hm.match(/TeamPts\.wallet\(PTS\.d, d, PTS\.reqs, now, null, PTS\.picks\)/g)).toHaveLength(2);
    expect(hm).toContain('picks = PickupDB.ptsOf(await pkList());');   // หน้าวันนี้อ่านก้อนเดียว ใช้ทั้งแต้มและรูปค้าง
    expect(sk).toContain("num('au-pick', '🚚 ส่งมอบด่วน คันละ +', A.pick, 0, 50, 'รูป + ลายเซ็นขึ้นครบ · 0 = ไม่นับ')");
    expect(sk).toContain("['pick', 0, 50]");
    expect(sk).toContain('/^au-(close|closeH|orders|ot|pick|cap|budget)$/');
    expect(sk).toContain('<th class="num">🚚 ส่งมอบ</th>');
    expect(sh).toContain("' · 🚚 บันทึกส่งมอบด่วน (รูป + ลายเซ็นขึ้นครบ) คันละ +' + A.pick");
  });
});

describe('ก่อน / หลังเริ่ม (rate · trial)', () => {
  it('% กะที่ปิดตรงเวลา · % วันที่ลงออเดอร์วันเดียวกัน — นับทุกคนที่กด ไม่ดูบัญชี · ข้ามกะที่ไม่มีคนทำงาน', () => {
    const A0 = cfgOn().auto;
    const log = {
      ...done('2026-11-30', 'morning', A, ['2026-11-30', '16:30'], ''),
      ...done('2026-11-30', 'evening', B, ['2026-12-01', '03:00'], ''),
      ...orders('2026-11-30', A, ['2026-11-30', '12:00'], ''),
      ...done('2026-12-01', 'morning', A, ['2026-12-01', '16:30']),
      ...done('2026-12-01', 'evening', B, ['2026-12-01', '23:59']),
      ...orders('2026-12-01', A, ['2026-12-01', '12:00']),
    };
    expect(P.rate(log, A0, null, '2026-11-30', '2026-11-30')).toMatchObject({ shifts: 2, closed: 1, days: 1, ordered: 1, closePct: 50, ordPct: 100 });
    expect(P.rate(log, A0, null, '2026-11-29', '2026-11-30', (d) => d !== '2026-11-29')).toMatchObject({ shifts: 2, days: 1 });
    const t = P.trial(log, A0, null, '2026-12-03');
    expect([t.before.from, t.before.to, t.after.from, t.after.to]).toEqual(['2026-11-01', '2026-11-30', '2026-12-01', '2026-12-02']);
    expect(t.after.closePct).toBe(50);   // 2 ธ.ค. ไม่มีใครปิด
  });
});

describe('กระเป๋า ร้าน ประวัติ วันนี้ งบ', () => {
  const cfg = cfgOn();
  const log = { ...done('2026-12-10', 'morning', A, ['2026-12-10', '16:30']), ...orders('2026-12-10', A, ['2026-12-10', '11:00']),
    ...done('2026-12-11', 'morning', A, ['2026-12-11', '19:00']) };
  const ev = P.events(log, cfg, {});
  const list = [
    { id: 'b1', d: '2026-12-05', at: 5, by: 'หัวหน้า', t: 'bonus', p: A, why: 'ไอเดียปรับปรุงงาน', pts: 20 },
    { id: 'q1', d: '2026-12-12', at: 12, by: 'หัวหน้า', t: 'redeem', p: A, s: 'water', why: 'น้ำ 1 ขวด', pts: -10, baht: 10, rq: 1 },
    { id: 'r9', d: '2026-11-20', at: 1, by: 'หัวหน้า', t: 'redeem', p: B, s: 'snack', why: 'ขนม 1 ห่อ', pts: -15 },
  ];
  const reqs = [
    { id: 1, emp: A, rw: 'water', name: 'น้ำ 1 ขวด', cost: 10, baht: 10, st: 'given', at: '2026-12-12T03:00:00Z' },
    { id: 2, emp: A, rw: 'meal', name: 'เลี้ยงข้าว 1 มื้อ', cost: 60, baht: 60, st: 'no', at: '2026-12-12T04:00:00Z' },
    { id: 3, emp: A, rw: 'snack', name: 'ขนม 1 ห่อ', cost: 15, baht: 20, st: 'wait', at: '2026-12-13T04:00:00Z' },
  ];
  const st = K.build(cfg, list, PEOPLE, '2026-12-13', { auto: P.autoSum(ev), hold: P.holdSum(reqs) });

  it('แต้ม = พาสปอร์ต + ลงข้อมูล − แลกแล้ว · ใช้ได้ = แต้ม − ที่จองรอหัวหน้า', () => {
    const me = st.people.find((p) => p.name === A);
    expect([me.pts, me.auto, me.hold, me.use]).toEqual([20 + 3 - 10, 3, 15, -2]);
    expect(st.use(A)).toBe(-2);
  });
  it('ร้าน: แลกได้ / ขาดอีก / ครบเดือนแล้ว (คำขอที่รอนับด้วย)', () => {
    const sh = P.shop(cfg, st, A, reqs, '2026-12');
    expect([sh.pts, sh.hold, sh.use]).toEqual([13, 15, -2]);
    expect(sh.items.map((i) => [i.id, i.state, i.short, i.used])).toEqual([['water', 'short', 12, 1], ['snack', 'short', 17, 1], ['meal', 'short', 62, 0]]);
    const rich = K.build(cfg, [...list, { id: 'b2', d: '2026-12-06', at: 6, by: 'หัวหน้า', t: 'bonus', p: A, why: 'x', pts: 100 }], PEOPLE, '2026-12-13', { auto: P.autoSum(ev), hold: P.holdSum(reqs) });
    const reqs2 = [...reqs, { id: 4, emp: A, rw: 'meal', name: 'เลี้ยงข้าว 1 มื้อ', cost: 60, baht: 60, st: 'wait', at: '2026-12-13T05:00:00Z' }];
    const rich2 = K.build(cfg, rich.list, PEOPLE, '2026-12-13', { auto: P.autoSum(ev), hold: P.holdSum(reqs2) });
    expect(P.shop(cfg, rich2, A, reqs2, '2026-12').items.map((i) => [i.id, i.state])).toEqual([['water', 'ok'], ['snack', 'ok'], ['meal', 'limit']]);
    expect(() => K.checkRedeem(cfg, rich2, A, 'meal', 1)).toThrow('ต้น แลกเลี้ยงข้าว 1 มื้อครบ 1 ครั้งของเดือนนี้แล้ว');
    expect(K.checkRedeem(cfg, rich2, A, 'water', 0)).toEqual([{ t: 'redeem', p: A, s: 'water', why: 'น้ำ 1 ขวด', pts: -10, baht: 10 }]);
    expect(() => K.checkRedeem(cfg, st, A, 'water')).toThrow('ต้น มี -2 แต้ม (จองไว้ 15) — ยังขาดอีก 12 แต้ม');
  });
  it('ประวัติ: แสตมป์ / แต้มพิเศษ · แต้มลงข้อมูล (ลงช้า 0) · คำขอพร้อมสถานะ — แลกจากร้านไม่ขึ้นซ้ำ', () => {
    const h = P.history(cfg, st, ev, reqs, A, { '2026-12-10|morning': 'กะเช้า', '2026-12-11|morning': 'กะเช้า' });
    expect(h.map((x) => [x.kind, x.text, x.pts, x.note])).toEqual([
      ['req', '🛒 แลก ขนม 1 ห่อ', -15, 'รอหัวหน้า'],
      ['req', '🛒 แลก เลี้ยงข้าว 1 มื้อ', 0, 'ไม่อนุมัติ'],
      ['req', '🛒 แลก น้ำ 1 ขวด', -10, 'ได้ของแล้ว'],
      ['auto', '🏁 ปิดกะ กะเช้า', 0, 'ลงช้า'],
      ['auto', '🏁 ปิดกะ กะเช้า', 2, ''],
      ['auto', '📦 ลงออเดอร์', 1, ''],
      ['skill', '⭐ ไอเดียปรับปรุงงาน', 20, ''],
    ]);
  });
  it('วันนี้: ได้อะไรแล้ว · ยังเหลืออะไร (เฉพาะกะที่ทำ ยังไม่มีใครกด ยังไม่เลยเวลา) · เต็มเดือนแล้วไม่ชวนต่อ', () => {
    const now = new Date(2026, 11, 10, 17, 0);
    const t = P.today(cfg, ev, log, A, ['morning'], null, now);
    expect(t.date).toBe('2026-12-10');
    expect(t.got.map((s) => s.k)).toEqual(['orders', 'close']);
    expect(t.left).toEqual([{ k: 'ot', pts: 1, label: 'ตอบ OT' }]);
    const t2 = P.today(cfg, ev, {}, B, ['evening'], null, new Date(2026, 11, 10, 17, 0));
    expect(t2.left.map((x) => x.label)).toEqual(['ปิดกะบ่าย', 'ลงออเดอร์', 'ตอบ OT']);
    expect(P.today(cfg, ev, {}, B, [], null, now).left).toEqual([]);
    expect(P.today(cfgOn({ cap: 3 }), ev, {}, A, ['morning'], null, now)).toMatchObject({ full: true, left: [] });
  });
  it('วันนี้: OT เมื่อวานที่ยังไม่ตอบ (prev = กะของฉันเมื่อวาน) ยังได้แต้ม · ตอบแล้ว / เมื่อวานหยุด / เลยเวลา = ไม่ชวน', () => {
    const now = new Date(2026, 11, 10, 17, 0);
    expect(P.today(cfg, [], {}, B, ['evening'], null, now, ['evening']).left[0]).toEqual({ k: 'ot', d: '2026-12-09', pts: 1, label: 'ตอบ OT เมื่อวาน' });
    expect(P.today(cfg, [], otans('2026-12-09', B, 0, ['2026-12-10', '08:00']), B, ['evening'], null, now, ['evening']).left.map((x) => x.label)).toEqual(['ปิดกะบ่าย', 'ลงออเดอร์', 'ตอบ OT']);
    expect(P.today(cfg, [], {}, B, ['evening'], null, now, []).left.some((x) => x.d)).toBe(false);
    expect(P.today(cfg, [], {}, B, [], null, new Date(2026, 11, 11, 2, 30), ['evening']).left).toEqual([]);
  });
  it('งบเดือน: บาทของที่ให้แล้ว (รายการเก่าไม่มีบาทใช้ราคาปัจจุบัน) + ที่รออนุมัติ', () => {
    const b = P.budget(cfg, [...list, { id: 'q7', d: '2026-12-14', t: 'redeem', p: B, s: 'snack', why: 'ขนม 1 ห่อ', pts: -15 },
      { id: 'q8', d: '2026-12-14', t: 'redeem', p: B, s: 'snack', pts: -15, void: { why: 'x' } }], reqs, '2026-12');
    expect(b).toMatchObject({ cap: 1000, used: 30, wait: 20, n: 2 });
    expect(b.items.snack).toEqual({ name: 'ขนม 1 ห่อ', n: 1, baht: 20 });
  });
  it('สรุปเดือนรายคน (หัวหน้า): นับช่อง / ลงช้า / แต้ม — เรียงตามชื่อ ไม่จัดอันดับ', () => {
    expect(P.monthBy(ev, '2026-12')).toEqual({ [A]: { close: 1, orders: 1, ot: 0, pick: 0, team: 0, late: 1, pts: 3 } });
  });
  it('ยกเลิกในสมุด: ของที่แลกจากร้านยกเลิกไม่ได้ (คืนของในร้านไม่ได้เหมือนกัน)', () => {
    expect(() => K.checkVoid(cfg, st, 'q1')).toThrow('ร้านแลกแต้ม');
  });
});

describe('ร้านแบบช้อปปี้ (team_v21_shop) — ตั้งค่าสินค้า · หน้าร้าน', () => {
  it('ตั้งค่าเก็บรูป / รายละเอียด / จำนวนของ · รูปต้องเป็นไฟล์ของสินค้านั้น · จำนวนเพี้ยน = ไม่นับ', () => {
    const c = K.cfgOf({ rewards: [
      { id: 'box', name: 'กล่องข้าว', cost: 5, img: 'box/abc123def0.jpg', desc: '  ข้าวกล่อง  ', stock: 3, sat: 1766000000000 },
      { id: 'cup', name: 'แก้ว', cost: 3, img: 'box/abc123def0.jpg', stock: -1 },
      { id: 'pen', name: 'ปากกา', cost: 2, img: '../x.jpg', desc: '', stock: 2 },
    ] });
    expect(c.rewards).toEqual([
      { id: 'box', name: 'กล่องข้าว', cost: 5, on: true, baht: 0, lim: 0, img: 'box/abc123def0.jpg', desc: 'ข้าวกล่อง', stock: 3, sat: 1766000000000 },
      { id: 'cup', name: 'แก้ว', cost: 3, on: true, baht: 0, lim: 0 },
      { id: 'pen', name: 'ปากกา', cost: 2, on: true, baht: 0, lim: 0, stock: 2, sat: 0 },
    ]);
  });
  it('หน้าร้าน: เหลือกี่ชิ้น (จองแล้วหัก) · หมด · แลกแล้วกี่ชิ้น · เลือกได้สูงสุด (5 / ของเหลือ / จำกัดเดือน / แต้ม) · จำกัดนับเป็นชิ้น', () => {
    const cfg = cfgOn({}, { rewards: [
      { id: 'box', name: 'กล่องข้าว', cost: 5, stock: 3 }, { id: 'cup', name: 'แก้ว', cost: 3, lim: 4 },
      { id: 'pen', name: 'ปากกา', cost: 2, stock: 9 }, { id: 'bag', name: 'กระเป๋า', cost: 40 },
    ] });
    const list = [
      { id: 'b1', d: '2026-12-02', at: 2, t: 'bonus', p: A, why: 'x', pts: 50 },
      { id: 'q1', d: '2026-12-03', at: 3, t: 'redeem', p: A, s: 'cup', why: 'แก้ว ×2', pts: -6, n: 2 },
      { id: 'q2', d: '2026-12-03', at: 4, t: 'redeem', p: B, s: 'box', why: 'กล่องข้าว', pts: -5 },
    ];
    const reqs = [{ id: 9, emp: A, rw: 'cup', name: 'แก้ว', cost: 3, qty: 1, st: 'wait', at: '2026-12-13T05:00:00Z' }];
    const st = K.build(cfg, list, PEOPLE, '2026-12-13', { auto: {}, hold: P.holdSum(reqs) });
    const sh = P.shop(cfg, st, A, reqs, '2026-12', { box: { have: 2, wait: 2 }, pen: { have: 9, wait: 1 } });
    expect([sh.pts, sh.hold, sh.use, sh.wait]).toEqual([44, 3, 41, 1]);
    expect(sh.items.map((i) => [i.id, i.state, i.left, i.sold, i.used, i.max])).toEqual([
      ['box', 'out', 0, 1, 0, 0],
      ['cup', 'ok', null, 2, 3, 1],
      ['pen', 'ok', 8, 0, 0, 5],
      ['bag', 'ok', null, 0, 0, 1],
    ]);
    expect(K.usedOf(st, A, 'cup', '2026-12', 1)).toBe(3);
    expect(P.shop(cfg, st, A, reqs, '2026-12').items[0]).toMatchObject({ left: 3, state: 'ok', max: 3 });   // ยังไม่ได้จำนวนจากฐาน = ใช้ตัวเลขที่ตั้ง
    expect(P.budget(cfg, list, reqs, '2026-12')).toMatchObject({ n: 3 });
  });
});

/* ══ ฐานข้อมูล: โหมดซ้อม กับ SQL ══ */
const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), TON = U(3), MALI = U(4), VIEW = U(5);
const USERS = [[HEAD, 'head@team.test'], [LEAD, 'lead@team.test'], [TON, 'ton@team.test'], [MALI, 'mali@team.test'], [VIEW, 'view@team.test']];
const ROLES = [[LEAD, 'ฝน', 'lead', null], [TON, 'ต้น', 'staff', A], [MALI, 'มะลิ', 'staff', B], [VIEW, 'ดู', 'viewer', null]];
let pg;
beforeAll(async () => {
  pg = await teamPg(USERS);
  await pg.as(HEAD); await pg.q("select public.team_claim_first_head('หัวหน้า')");
  await pg.q('select public.kv_save($1::jsonb, $2)', [JSON.stringify([{ k: 'roster/employees', v: PEOPLE, base: 0 }]), '']);
  for (const [id, nm] of ROLES) { await pg.as(id); await pg.q('select public.team_request($1)', [nm]); }
  await pg.as(HEAD);
  for (const [id, , r, e] of ROLES) await pg.q('select public.team_approve($1, $2, $3)', [id, r, e]);
}, 60000);

/** TeamDB ส่วนที่ใช้ คุยกับ PGlite ตรง ๆ ในฐานะ uid (เหมือนของจริงทุกอย่าง ยกเว้นเครือข่าย) */
function pgDb(uid) {
  const run = async (sql, args) => { await pg.as(uid); try { return await pg.q(sql, args); } catch (x) { throw new Error(T.thai(x)); } };
  return {
    mode: 'live',
    kvGet: (keys) => run('select * from public.team_kv where k = any($1::text[]) order by k', [keys]),
    kvSave: async (items, by) => (await run('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by || '']))[0].r,
    rpc: async (name, args) => {
      const ks = Object.keys(args || {});
      return (await run('select public.' + name + '(' + ks.map((k, i) => k + ' => $' + (i + 1)).join(', ') + ') r', ks.map((k) => args[k])))[0].r;
    },
  };
}
/** โหมดซ้อม: ทุกบัญชีล็อกอินสลับกันในเครื่องเดียว */
async function memDbs() {
  const box = new Map(), ls = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
  const m = T.mem(ls);
  await m.signUp('head@team.test', 'pass123'); await m.claimHead('หัวหน้า');
  await m.kvSave([{ k: 'roster/employees', v: PEOPLE, base: 0 }]);
  for (const [id, nm] of ROLES) { await m.signUp(USERS.find((u) => u[0] === id)[1], 'pass123'); await m.request(nm); }
  await m.signIn('head@team.test', 'pass123');
  const rq = await m.requests();
  for (const [id, nm, r, e] of ROLES) await m.approve(rq.find((x) => x.name === nm).user_id, r, e);
  const as = (uid) => {
    const email = USERS.find((u) => u[0] === uid)[1];
    return new Proxy(m, { get: (o, k) => (typeof o[k] === 'function' ? async (...a) => { await o.signIn(email, 'pass123'); return o[k](...a); } : o[k]) });
  };
  return { as, ls };
}

/** ใส่ acc / sat — เรื่องเดียวกันทุกขั้น (sat เทียบแค่ว่ามีเวลาเซิร์ฟเวอร์ไหม) */
async function stampStory(dbOf) {
  const out = [], k = 'roster/shiftLog/2026-12';
  const step = async (label, fn) => { try { out.push([label, await fn()]); } catch (x) { out.push([label, 'ERR ' + x.message]); } };
  const cur = async () => (await dbOf(HEAD).kvGet([k]))[0];
  const put = async (uid, fn) => { const c = await cur(), v = fn(JSON.parse(JSON.stringify(c ? c.v : {}))); const r = await dbOf(uid).kvSave([{ k, v, base: c ? c.rev : 0 }]); return r.conflict ? 'conflict' : 'ok'; };
  const view = async () => { const v = (await cur()).v; return Object.keys(v).sort().map((id) => [id, v[id].acc ?? null, v[id].sat > 1e12 ? 'server' : v[id].sat ?? null]); };
  const rec = (id, o) => (v) => { v[id] = { kind: 'done', date: '2026-12-10', shift: 'morning', time: '16:00', by: 'x', at: 1, ...o }; return v; };
  await step('ต้นปิดกะจากบัญชีตัวเอง (ส่ง acc ชื่ออื่น เวลาปลอม)', () => put(TON, rec('done-2026-12-10-morning', { by: 'ต้น', acc: B, sat: 5 })));
  await step('มะลิลงออเดอร์จากเครื่องกลาง (ไม่ส่ง acc)', () => put(MALI, rec('orders-2026-12-10', { kind: 'orders', orders: 9, by: 'มะลิ' })));
  await step('มะลิส่ง sat มาเอง ไม่มี acc', () => put(MALI, rec('otans-2026-12-10-' + B, { kind: 'otans', name: B, h: 0, by: 'มะลิ', sat: 99 })));
  await step('มะลิแก้รายการของต้นให้เป็นของตัวเอง', () => put(MALI, (v) => { v['done-2026-12-10-morning'].acc = B; v['done-2026-12-10-morning'].note = 'แก้'; return v; }));
  await step('มะลิลบ acc ของต้นทิ้ง', () => put(MALI, (v) => { delete v['done-2026-12-10-morning'].acc; delete v['done-2026-12-10-morning'].sat; return v; }));
  await step('มะลิเติม acc ให้รายการเครื่องกลางที่ลงไปแล้ว', () => put(MALI, (v) => { v['orders-2026-12-10'].acc = B; return v; }));
  await step('หัวหน้ากะไม่ผูกชื่อ ส่ง acc', () => put(LEAD, rec('done-2026-12-10-evening', { shift: 'evening', by: 'ฝน', acc: 'ฝน' })));
  await step('หัวหน้ากู้รายการ acc / sat ตามที่ส่ง', () => put(HEAD, rec('done-2026-12-11-morning', { date: '2026-12-11', by: 'ต้น', acc: A, sat: 1765000000000 })));
  await step('ผล', view);
  return out;
}

/** ร้านแลกแต้ม — เรื่องเดียวกันทุกขั้น */
async function shopStory(dbOf, shopOf) {
  const out = [], ym = S.bkk(Date.now()).slice(0, 7);
  const step = async (label, fn) => { try { out.push([label, await fn()]); } catch (x) { out.push([label, 'ERR ' + x.message]); } };
  const ids = {};
  const row = (q) => [q.emp, q.rw, q.name, q.cost, q.baht, q.st, q.mine, q.dec_by, q.note, q.qty];
  const ask = (uid, rw, tag) => step(tag || 'ขอ ' + rw, async () => { const q = await shopOf(uid).ask(rw); ids[tag || rw] = q.id; return row(q); });
  const cfgSave = (v) => step('หัวหน้าตั้งค่า', async () => { const c = (await dbOf(HEAD).kvGet(['skill/cfg']))[0]; return (await dbOf(HEAD).kvSave([{ k: 'skill/cfg', v, base: c ? c.rev : 0 }])).conflict ? 'conflict' : 'ok'; });
  const RW = [{ id: 'water', name: 'น้ำ 1 ขวด', cost: 10, baht: 10 }, { id: 'meal', name: 'เลี้ยงข้าว 1 มื้อ', cost: 60, baht: 60, lim: 1 }, { id: 'old', name: 'ของเลิก', cost: 5, on: false }];

  await ask(TON, 'water', 'ร้านยังปิด');
  await cfgSave({ auto: { on: true, start: '2026-12-01' }, rewards: RW, hide: [C] });
  await ask(LEAD, 'water', 'หัวหน้ากะไม่ผูกชื่อ');
  await ask(VIEW, 'water', 'บัญชีดูอย่างเดียว');
  await ask(TON, 'old', 'ของที่ปิดไว้');
  await ask(TON, 'nope', 'ไม่มีของนี้');
  await ask(TON, 'water', 'w1');
  await ask(TON, 'meal', 'm1');
  await ask(TON, 'meal', 'ข้าวครั้งที่สองในเดือน');
  await ask(TON, 'water', 'w2');
  await ask(TON, 'water', 'รอเกิน 3');
  await ask(MALI, 'water', 'mw');
  await step('ต้นเห็นของตัวเอง', async () => (await shopOf(TON).list('')).map((q) => [q.rw, q.st, q.mine]));
  await step('มะลิเห็นของตัวเอง', async () => (await shopOf(MALI).list('')).map((q) => [q.emp, q.rw, q.mine]));
  await step('หัวหน้าเห็นทั้งหมด', async () => (await shopOf(HEAD).list('')).map((q) => [q.emp, q.rw, q.st, q.mine]));
  await step('ต้นกดให้ของเอง', () => shopOf(TON).decide(ids.w1, true));
  await step('หัวหน้ากะกดให้ของ', () => shopOf(LEAD).decide(ids.w1, true));
  await step('มะลิยกเลิกคำขอของต้น', () => shopOf(MALI).cancel(ids.w2));
  await step('ต้นยกเลิก w2', async () => row(await shopOf(TON).cancel(ids.w2)));
  await step('ต้นยกเลิก w2 ซ้ำ', () => shopOf(TON).cancel(ids.w2));
  await step('หัวหน้าให้ข้าว', async () => row(await shopOf(HEAD).decide(ids.m1, true, '  เที่ยงพรุ่งนี้  ')));
  await step('หัวหน้ากดให้ข้าวซ้ำ', () => shopOf(HEAD).decide(ids.m1, true));
  await step('หัวหน้าไม่อนุมัติน้ำ', async () => row(await shopOf(HEAD).decide(ids.w1, false, 'ของหมด')));
  await step('หัวหน้ายกเลิกคำขอที่ไม่ใช่ของตัวเอง', () => shopOf(HEAD).cancel(ids.mw));
  await step('สมุดแต้มเดือนนี้', async () => {
    const r = (await dbOf(HEAD).kvGet(['skill/log/' + ym]))[0];
    return Object.keys(r.v).map((id) => { const e = r.v[id]; return [id === 'q' + ids.m1, e.d === S.bkk(Date.now()), e.p, e.t, e.s, e.why, e.pts, e.baht, e.rq === ids.m1, e.by, e.at > 1e12, e.n]; });
  });
  await ask(TON, 'meal', 'ข้าวหลังได้ของแล้ว');
  await step('แต้มของต้นจากสมุด', async () => { const d = await K.store(dbOf(HEAD), 'หัวหน้า').load(new Date()); return K.build(d.cfg, d.list, PEOPLE, S.bkk(Date.now())).pts(A); });
  await step('ปิดร้าน → ขอไม่ได้ แต่หัวหน้ายังตัดสินคำขอที่ค้าง', async () => {
    const c = (await dbOf(HEAD).kvGet(['skill/cfg']))[0];
    await dbOf(HEAD).kvSave([{ k: 'skill/cfg', v: { ...c.v, auto: { ...c.v.auto, on: false } }, base: c.rev }]);
    let e1 = ''; try { await shopOf(MALI).ask('water'); } catch (x) { e1 = x.message; }
    return [e1, (await shopOf(HEAD).decide(ids.mw, false)).st];
  });
  return out;
}

/** ร้านแบบช้อปปี้ (team_v21_shop): เลือกจำนวน · ของมีจำนวน หมดแล้วแลกไม่ได้ · จำกัดต่อเดือนนับเป็นชิ้น · เติมของ — ต่อจาก shopStory */
async function stockStory(dbOf, shopOf) {
  const out = [], ids = {}, ym = S.bkk(Date.now()).slice(0, 7);
  const step = async (label, fn) => { try { out.push([label, await fn()]); } catch (x) { out.push([label, 'ERR ' + x.message]); } };
  const row = (q) => [q.emp, q.rw, q.name, q.cost, q.baht, q.qty, q.st];
  const ask = (uid, rw, qty, tag) => step(tag, async () => { const q = await shopOf(uid).ask(rw, qty); ids[tag] = q.id; return row(q); });
  const left = (tag) => step(tag, () => shopOf(TON).left());
  const setCfg = (tag, fn) => step(tag, async () => { const c = (await dbOf(HEAD).kvGet(['skill/cfg']))[0]; return (await dbOf(HEAD).kvSave([{ k: 'skill/cfg', v: fn(c.v), base: c.rev }])).conflict ? 'conflict' : 'ok'; });
  const RW = [{ id: 'water', name: 'น้ำ 1 ขวด', cost: 10, baht: 10 }, { id: 'meal', name: 'เลี้ยงข้าว 1 มื้อ', cost: 60, baht: 60, lim: 1 }, { id: 'old', name: 'ของเลิก', cost: 5, on: false }];
  const RW2 = [...RW, { id: 'box', name: 'กล่องข้าว', cost: 5, baht: 30, stock: 3, sat: 0, desc: 'ข้าวกล่องร้านหน้าคลัง' },
    { id: 'cup', name: 'แก้วน้ำ', cost: 3, lim: 2 }, { id: 'tv', name: 'ทีวี', cost: 3000 }];

  await setCfg('เปิดร้าน + ของใหม่', (v) => ({ ...v, auto: { ...v.auto, on: true }, rewards: RW2 }));
  await left('เริ่ม: นับเฉพาะของที่มีจำนวน');
  await ask(MALI, 'box', 2, 'มะลิขอกล่องข้าว 2');
  await left('จองไว้ 2');
  await ask(TON, 'box', 2, 'ต้นขอ 2 แต่เหลือ 1');
  await ask(TON, 'box', 1, 'ต้นขอ 1');
  await ask(TON, 'box', 1, 'หมดแล้ว');
  await ask(TON, 'box', 6, 'ขอ 6 ชิ้น');
  await ask(TON, 'box', 0, 'ขอ 0 ชิ้น');
  await ask(TON, 'cup', 3, 'แก้วเดือนละ 2 ขอ 3');
  await ask(TON, 'cup', 2, 'แก้ว 2');
  await ask(TON, 'cup', 1, 'แก้วครบเดือน');
  await ask(TON, 'tv', 4, 'แต้มรวมเกิน');
  await step('หัวหน้าให้กล่องข้าวมะลิ', async () => (await shopOf(HEAD).decide(ids['มะลิขอกล่องข้าว 2'], true)).st);
  await left('ให้ไป 2 · ต้นจอง 1');
  await step('ต้นยกเลิก', async () => (await shopOf(TON).cancel(ids['ต้นขอ 1'])).st);
  await left('ยกเลิกแล้วของคืน');
  const tick = () => new Promise((ok) => setTimeout(ok, 5));   // โหมดซ้อมเร็วจนเวลาชนกันในมิลลิวินาทีเดียว — เว้นให้ชัดว่าก่อน / หลังนับ
  await tick();
  await setCfg('หัวหน้านับของใหม่ = 5', (v) => ({ ...v, rewards: v.rewards.map((r) => (r.id === 'box' ? { ...r, stock: 5, sat: Date.now() } : r)) }));
  await tick();
  await left('หลังนับใหม่ ของที่ให้ก่อนหน้าไม่นับซ้ำ');
  await ask(MALI, 'box', 5, 'มะลิเหมา 5');
  await step('หัวหน้าให้ 5', async () => (await shopOf(HEAD).decide(ids['มะลิเหมา 5'], true)).st);
  await left('ให้หมดแล้ว');
  await ask(TON, 'box', 1, 'หมดหลังให้');
  await step('สมุดแต้ม: จำนวนชิ้น', async () => {
    const r = (await dbOf(HEAD).kvGet(['skill/log/' + ym]))[0];
    return Object.values(r.v).filter((e) => e.s === 'box').map((e) => [e.p, e.why, e.pts, e.baht, e.n]);
  });
  await step('ปิดคำขอที่ค้าง', async () => (await shopOf(HEAD).decide(ids['แก้ว 2'], false, 'x')).st);
  await setCfg('คืนตั้งค่าเดิม', (v) => ({ ...v, auto: { ...v.auto, on: false }, rewards: RW }));
  await left('ไม่มีของนับจำนวนแล้ว');
  return out;
}

/** ไฟล์สำรองคำขอแลกของ (exportRows) — เทียบรูปก้อน + ทุกคำขอ (เวลาเทียบแค่ว่าเป็นเวลา · id เทียบแค่ลำดับ) */
async function exportView(dbOf, shopOf) {
  const out = [];
  const step = async (label, fn) => { try { out.push([label, await fn()]); } catch (x) { out.push([label, 'ERR ' + x.message]); } };
  const setOn = (label, on) => step(label, async () => {
    const c = (await dbOf(HEAD).kvGet(['skill/cfg']))[0];
    return (await dbOf(HEAD).kvSave([{ k: 'skill/cfg', v: { ...c.v, auto: { ...c.v.auto, on } }, base: c.rev }])).conflict ? 'conflict' : 'ok';
  });
  await setOn('เปิดร้าน', true);
  await step('ต้นขอน้ำ 2 (รอหัวหน้า)', async () => (await shopOf(TON).ask('water', 2)).st);
  await setOn('ปิดร้าน', false);
  await step('ต้นขอไฟล์สำรอง', () => shopOf(TON).exportRows());
  await step('หัวหน้ากะขอไฟล์สำรอง', () => shopOf(LEAD).exportRows());
  await step('หัวหน้าขอไฟล์สำรอง', async () => (await shopOf(HEAD).exportRows()).map((c) => [
    c.k, c.rev, c.by, !isNaN(Date.parse(c.at)), c.at === c.v[c.v.length - 1].at,
    c.v.map((q, i) => i === 0 || q.id > c.v[i - 1].id),
    c.v.map((q) => [Object.keys(q).sort().join(','), q.emp, q.rw, q.name, q.cost, q.baht, q.qty, q.st, q.dec_by, q.note, q.dec_at !== null, !isNaN(Date.parse(q.at))]),
  ]));
  return out;
}

describe('ฐานข้อมูล — โหมดซ้อมกับ SQL ได้ผลเท่ากัน', () => {
  let memStamp, pgStamp, memShop, pgShop, memStock, pgStock, memExp, pgExp;
  beforeAll(async () => {
    const m = await memDbs();
    memStamp = await stampStory(m.as);
    pgStamp = await stampStory(pgDb);
    const m2 = await memDbs();
    memShop = await shopStory(m2.as, (uid) => S.demo(m2.as(uid), m2.ls));
    pgShop = await shopStory(pgDb, (uid) => S.open(pgDb(uid)));
    memStock = await stockStory(m2.as, (uid) => S.demo(m2.as(uid), m2.ls));
    pgStock = await stockStory(pgDb, (uid) => S.open(pgDb(uid)));
    memExp = await exportView(m2.as, (uid) => S.demo(m2.as(uid), m2.ls));
    pgExp = await exportView(pgDb, (uid) => S.open(pgDb(uid)));
  }, 60000);

  it('ใส่ acc / sat ให้สมุดกะ: ตรงกันทุกขั้น', () => { expect(memStamp).toEqual(pgStamp); });
  it('ใส่ acc / sat: ชื่อจากบัญชีที่กดจริง · เวลาเซิร์ฟเวอร์ · แก้ / ลบ / เติมทีหลังไม่ได้ · หัวหน้ากู้ได้', () => {
    expect(pgStamp.at(-1)[1]).toEqual([
      ['done-2026-12-10-evening', null, null],
      ['done-2026-12-10-morning', A, 'server'],
      ['done-2026-12-11-morning', A, 'server'],
      ['orders-2026-12-10', null, null],
      ['otans-2026-12-10-' + B, null, null],
    ]);
  });
  it('ร้าน: ตรงกันทุกขั้น', () => { expect(memShop).toEqual(pgShop); });
  it('ร้าน: กฎที่ฐานตรวจ', () => {
    const o = Object.fromEntries(pgShop);
    expect(o['ร้านยังปิด']).toMatch(/ร้านแลกแต้มยังปิดอยู่/);
    expect(o['หัวหน้ากะไม่ผูกชื่อ']).toMatch(/ยังไม่ได้ผูกกับชื่อในตารางกะ/);
    expect(o['บัญชีดูอย่างเดียว']).toMatch(/ดูอย่างเดียว/);
    expect(o['ของที่ปิดไว้']).toMatch(/ไม่พบของรางวัลนี้/);
    expect(o['ไม่มีของนี้']).toMatch(/ไม่พบของรางวัลนี้/);
    expect(o.w1).toEqual([A, 'water', 'น้ำ 1 ขวด', 10, 10, 'wait', true, '', '', 1]);
    expect(o['ข้าวครั้งที่สองในเดือน']).toMatch(/เดือนนี้แลกเลี้ยงข้าว 1 มื้อ ครบ 1 ชิ้นแล้ว/);
    expect(o['รอเกิน 3']).toMatch(/รอหัวหน้าอยู่ 3 รายการ/);
    expect(o['ต้นเห็นของตัวเอง']).toEqual([['water', 'wait', true], ['meal', 'wait', true], ['water', 'wait', true]]);
    expect(o['มะลิเห็นของตัวเอง']).toEqual([[B, 'water', true]]);
    expect(o['หัวหน้าเห็นทั้งหมด'].map((r) => r[0])).toEqual([B, A, A, A]);
    expect(o['ต้นกดให้ของเอง']).toMatch(/เฉพาะหัวหน้า/);
    expect(o['หัวหน้ากะกดให้ของ']).toMatch(/เฉพาะหัวหน้า/);
    expect(o['มะลิยกเลิกคำขอของต้น']).toMatch(/เฉพาะคำขอของคุณ/);
    expect(o['ต้นยกเลิก w2'].slice(5, 8)).toEqual(['cancel', true, 'ต้น']);
    expect(o['หัวหน้าให้ข้าว'].slice(5)).toEqual(['given', false, 'หัวหน้า', 'เที่ยงพรุ่งนี้', 1]);
    expect(o['หัวหน้ากดให้ข้าวซ้ำ']).toMatch(/ให้ของไปแล้ว/);
    expect(o['หัวหน้าไม่อนุมัติน้ำ'].slice(5)).toEqual(['no', false, 'หัวหน้า', 'ของหมด', 1]);
    expect(o['สมุดแต้มเดือนนี้']).toEqual([[true, true, A, 'redeem', 'meal', 'เลี้ยงข้าว 1 มื้อ', -60, 60, true, 'หัวหน้า', true, 1]]);
    expect(o['ข้าวหลังได้ของแล้ว']).toMatch(/ครบ 1 ชิ้นแล้ว/);
    expect(o['แต้มของต้นจากสมุด']).toBe(-60);
    expect(o['ปิดร้าน → ขอไม่ได้ แต่หัวหน้ายังตัดสินคำขอที่ค้าง']).toEqual([expect.stringMatching(/ยังปิดอยู่/), 'no']);
  });
  it('ร้านแบบช้อปปี้ (จำนวน · ของหมด · เติมของ): ตรงกันทุกขั้น', () => { expect(memStock).toEqual(pgStock); });
  it('ร้านแบบช้อปปี้: กฎที่ฐานตรวจ', () => {
    const o = Object.fromEntries(pgStock);
    expect(o['เปิดร้าน + ของใหม่']).toBe('ok');
    expect(o['เริ่ม: นับเฉพาะของที่มีจำนวน']).toEqual({ box: { have: 3, wait: 0 } });
    expect(o['มะลิขอกล่องข้าว 2']).toEqual([B, 'box', 'กล่องข้าว ×2', 10, 60, 2, 'wait']);
    expect(o['จองไว้ 2']).toEqual({ box: { have: 3, wait: 2 } });
    expect(o['ต้นขอ 2 แต่เหลือ 1']).toBe('ERR กล่องข้าวเหลือแค่ 1 ชิ้น');
    expect(o['ต้นขอ 1']).toEqual([A, 'box', 'กล่องข้าว', 5, 30, 1, 'wait']);
    expect(o['หมดแล้ว']).toBe('ERR กล่องข้าวหมดแล้ว — รอหัวหน้าเติมของ');
    expect(o['ขอ 6 ชิ้น']).toBe('ERR จำนวนต้องเป็น 1–5 ชิ้น');
    expect(o['ขอ 0 ชิ้น']).toBe('ERR จำนวนต้องเป็น 1–5 ชิ้น');
    expect(o['แก้วเดือนละ 2 ขอ 3']).toBe('ERR เดือนนี้แลกแก้วน้ำได้อีก 2 ชิ้น');
    expect(o['แก้ว 2']).toEqual([A, 'cup', 'แก้วน้ำ ×2', 6, 0, 2, 'wait']);
    expect(o['แก้วครบเดือน']).toBe('ERR เดือนนี้แลกแก้วน้ำ ครบ 2 ชิ้นแล้ว');
    expect(o['แต้มรวมเกิน']).toBe('ERR แต้มรวมเกิน 9,999 — ลดจำนวนลง');
    expect(o['ให้ไป 2 · ต้นจอง 1']).toEqual({ box: { have: 1, wait: 1 } });
    expect(o['ยกเลิกแล้วของคืน']).toEqual({ box: { have: 1, wait: 0 } });
    expect(o['หลังนับใหม่ ของที่ให้ก่อนหน้าไม่นับซ้ำ']).toEqual({ box: { have: 5, wait: 0 } });
    expect(o['มะลิเหมา 5'].slice(2, 6)).toEqual(['กล่องข้าว ×5', 25, 150, 5]);
    expect(o['ให้หมดแล้ว']).toEqual({ box: { have: 0, wait: 0 } });
    expect(o['หมดหลังให้']).toMatch(/หมดแล้ว/);
    expect(o['สมุดแต้ม: จำนวนชิ้น']).toEqual([[B, 'กล่องข้าว ×2', -10, 60, 2], [B, 'กล่องข้าว ×5', -25, 150, 5]]);
    expect(o['ไม่มีของนับจำนวนแล้ว']).toEqual({});
  });
  it('ไฟล์สำรองคำขอแลกของ (team_v22_redeem_backup): ตรงกันทุกขั้น', () => { expect(memExp).toEqual(pgExp); });
  it('ไฟล์สำรองคำขอแลกของ: หัวหน้าเท่านั้น · ก้อน redeem/เดือนไทย · ทุกสถานะรวมที่ยังรอ · ไม่มี user_id', () => {
    const o = Object.fromEntries(pgExp), ym = S.bkk(Date.now()).slice(0, 7);
    expect([o['เปิดร้าน'], o['ต้นขอน้ำ 2 (รอหัวหน้า)'], o['ปิดร้าน']]).toEqual(['ok', 'wait', 'ok']);
    expect(o['ต้นขอไฟล์สำรอง']).toBe('ERR เฉพาะหัวหน้า');
    expect(o['หัวหน้ากะขอไฟล์สำรอง']).toBe('ERR เฉพาะหัวหน้า');
    const ch = o['หัวหน้าขอไฟล์สำรอง'];
    expect(ch.map((c) => c.slice(0, 5))).toEqual([['redeem/' + ym, 0, '', true, true]]);
    expect(ch[0][5].every(Boolean)).toBe(true);
    const qs = ch[0][6];
    expect(new Set(qs.map((q) => q[0]))).toEqual(new Set(['at,baht,cost,dec_at,dec_by,emp,id,name,note,qty,rw,st']));
    expect(new Set(qs.map((q) => q[7]))).toEqual(new Set(['wait', 'given', 'no', 'cancel']));
    expect(qs.filter((q) => q[7] === 'wait').map((q) => q.slice(1, 8))).toEqual([[A, 'water', 'น้ำ 1 ขวด ×2', 20, 20, 2, 'wait']]);
    expect(qs.filter((q) => q[7] === 'wait').every((q) => q[10] === false)).toBe(true);
    expect(qs.find((q) => q[3] === 'กล่องข้าว ×5').slice(1, 8)).toEqual([B, 'box', 'กล่องข้าว ×5', 25, 150, 5, 'given']);
  });
});

describe('สิทธิ์ตาราง team_redeem (SQL)', () => {
  it('เขียนตารางตรง ๆ ไม่ได้ทุกคน · อ่านได้เฉพาะของตัวเอง (หัวหน้าเห็นหมด) · คนนอกไม่เห็นอะไร', async () => {
    for (const uid of [TON, HEAD]) {
      await pg.as(uid);
      expect(await pg.err("insert into public.team_redeem (user_id, emp, rw, name, cost) values ($1, 'x', 'water', 'น้ำ', 1)", [uid])).toMatch(/permission denied/);
      expect(await pg.err("update public.team_redeem set st = 'given'")).toMatch(/permission denied/);
      expect(await pg.err('delete from public.team_redeem')).toMatch(/permission denied/);
    }
    await pg.as(TON);
    expect((await pg.q('select distinct emp from public.team_redeem')).map((r) => r.emp)).toEqual([A]);
    await pg.as(MALI);
    expect((await pg.q('select distinct emp from public.team_redeem')).map((r) => r.emp)).toEqual([B]);
    await pg.as(HEAD);
    expect((await pg.q('select distinct emp from public.team_redeem order by 1')).map((r) => r.emp)).toEqual([A, B].sort());
    await pg.as('anon');
    expect(await pg.err('select * from public.team_redeem')).toMatch(/permission denied/);
    for (const f of ["team_redeem_ask('water')", "team_redeem_ask('water', 2)", 'team_redeem_cancel(1)', 'team_redeem_decide(1, true)', "team_redeem_list('')", 'team_shop_left()', 'team_redeem_export()']) {
      expect(await pg.err('select public.' + f), f).toMatch(/permission denied/);
    }
    await pg.as(TON);
    expect(await pg.err("select public.team_redeem_int('1'::jsonb, 0, 9)")).toMatch(/permission denied/);
  });
  it('ขอแลก → เด้งเตือนมือถือหัวหน้า (ข้อความไม่มีชื่อคน) · ใครไม่ได้ลงเครื่องรับเตือนไม่เข้าคิว', async () => {
    await pg.as('owner');
    await pg.q("insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/h1', $2, 'aaaaaaaaaaaaaaaa')", [HEAD, 'B'.repeat(80)]);
    const c = (await pg.q("select v from public.team_kv where k = 'skill/cfg'"))[0].v;
    await pg.q("update public.team_kv set v = $1::jsonb where k = 'skill/cfg'", [JSON.stringify({ ...c, auto: { ...c.auto, on: true } })]);
    await pg.as(MALI);
    const q = (await pg.q("select public.team_redeem_ask('water') r"))[0].r;
    await pg.as('owner');
    const rows = await pg.q('select user_id, kind, title, body, url, tag from public.team_push_outbox where tag = $1', ['shop|' + q.id]);
    expect(rows).toEqual([{ user_id: HEAD, kind: 'shop', title: 'มีคำขอแลกของ', body: 'น้ำ 1 ขวด · 10 แต้ม — แตะเพื่อดูคำขอ', url: 'skill/#reward', tag: 'shop|' + q.id }]);
    expect(JSON.stringify(rows)).not.toMatch(/มะลิ|ทองดี/);
  });
  it('หัวหน้าให้ของ / ไม่อนุมัติ → เด้งบอกคนขอ (ข้อความมีแค่ชื่อของ ไม่มีชื่อคน / หมายเหตุ) · หัวหน้าไม่ได้เตือนตัวเอง', async () => {
    await pg.as('owner');
    await pg.q("insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/m1', $2, 'aaaaaaaaaaaaaaaa')", [MALI, 'C'.repeat(80)]);
    await pg.as(MALI);
    const q = (await pg.q("select public.team_redeem_list('') r"))[0].r.find((x) => x.st === 'wait');
    const q2 = (await pg.q("select public.team_redeem_ask('water', 2) r"))[0].r;
    await pg.as(HEAD);
    await pg.q('select public.team_redeem_decide($1, true, $2)', [q.id, 'มะลิมารับที่โต๊ะ']);
    await pg.q('select public.team_redeem_decide($1, false, $2)', [q2.id, 'ของหมด']);
    await pg.as('owner');
    const rows = await pg.q("select user_id, kind, title, body, url, tag from public.team_push_outbox where tag like 'shopd|%' order by id");
    expect(rows).toEqual([
      { user_id: MALI, kind: 'shop', title: '🎁 ได้ของแล้ว', body: 'น้ำ 1 ขวด · หัก 10 แต้ม — แตะเพื่อดู', url: 'skill/shop.html#orders', tag: 'shopd|' + q.id },
      { user_id: MALI, kind: 'shop', title: 'คำขอแลกของไม่ผ่าน', body: 'น้ำ 1 ขวด ×2 · แต้มที่จองคืนแล้ว — แตะเพื่อดู', url: 'skill/shop.html#orders', tag: 'shopd|' + q2.id },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/มะลิ|ทองดี|ของหมด/);
  });
  it('สำรองไป Drive ทุกคืน (team_backup) มีคำขอแลกของทุกรายการ รวมที่ยังรอ · คนละเดือนไทย = คนละก้อน · เท่ากับปุ่ม ⬇ ของหัวหน้า · ไม่มี user_id', async () => {
    await pg.as('owner');
    await pg.q("insert into public.team_redeem (user_id, emp, rw, name, cost, baht, st, at, dec_at, dec_by) values ($1, $2, 'water', 'น้ำ 1 ขวด', 10, 10, 'given', now() - interval '40 days', now() - interval '39 days', 'หัวหน้า')", [TON, A]);
    const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789';
    await pg.as(HEAD);
    await pg.q('select public.team_set_share($1, $2)', ['backup', CODE]);
    const exp = (await pg.q('select public.team_redeem_export() r'))[0].r;
    await pg.as('anon');
    const bk = (await pg.q('select public.team_backup($1) r', [CODE]))[0].r;
    const ks = bk.rows.map((r) => r.k);
    expect(ks).toEqual([...ks].sort());
    const mine = bk.rows.filter((r) => r.k.startsWith('redeem/'));
    expect(mine).toEqual(exp);
    await pg.as('owner');
    const months = (await pg.q("select distinct to_char(team_private.bkk(at), 'YYYY-MM') m from public.team_redeem order by 1")).map((r) => r.m);
    expect(months.length).toBe(2);
    expect(mine.map((r) => r.k)).toEqual(months.map((m) => 'redeem/' + m));
    const all = mine.flatMap((r) => r.v);
    const n = (await pg.q('select count(*)::int n, count(*) filter (where st = $1)::int w from public.team_redeem', ['wait']))[0];
    expect(all).toHaveLength(n.n);
    expect(all.filter((q) => q.st === 'wait')).toHaveLength(n.w);
    expect(n.w).toBeGreaterThan(0);
    expect(JSON.stringify(mine)).not.toContain('user_id');
    for (const who of [TON, HEAD, 'anon']) {
      await pg.as(who);
      expect(await pg.err('select team_private.redeem_rows()'), who).toMatch(/permission denied/);
    }
    await pg.as(TON);
    expect(await pg.err('select public.team_redeem_export()')).toMatch(/เฉพาะหัวหน้า/);
  });
});
