// เช็คอินเข้ากะ (public/team/team-checkin.js)
//  • ตัวคิดจากตารางกะ: แผนกะ · กะของฉัน · ใครมาแล้ว / สาย / นอกคลัง · มาสายที่ยังไม่ลงตาราง
//  • โหมดซ้อม (TeamCheckin.mem) ทำตามกฎชุดเดียวกับฟังก์ชัน team_ci_* ใน supabase/team.sql — เดินเรื่องเดียวกันสองที่ ผลต้องเหมือนกัน
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

import fs from 'node:fs';
import path from 'node:path';

// ไฟล์หน้าเว็บเป็น classic script (บางไฟล์อ้าง window ตรง ๆ) — รันโดยให้ window = globalThis
// (ไม่ตั้ง globalThis.window ถาวร เพราะ PGlite จะนึกว่าอยู่ในเบราว์เซอร์)
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/team-db.js', 'team/team-checkin.js']) {
  new Function('window', fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8'))(globalThis);
}
const T = globalThis.TeamDB;
const CI = globalThis.TeamCheckin;

const EMP = [{ name: 'สมชาย ใจดี', nick: 'ต้น', group: 'A', dayOff: 0 }, { name: 'มะลิ ทองดี', group: 'A', dayOff: 0 },
  { name: 'ฝน ใจงาม', nick: 'ฝน', group: 'B', dayOff: 0 }, { name: 'บอย', group: 'B', dayOff: 0 }];
const DEFS = [{ from: '2026-11-21', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะบ่าย', start: '14:00', end: '23:00', ack: true } } }];
// คาบเริ่ม 12 ธ.ค. (ยาว 28 วัน) กลุ่ม A เช้า (ต้น มะลิ) กลุ่ม B บ่าย (ฝน บอย) · หยุดวันอาทิตย์ · 18 ธ.ค. 2026 = ศุกร์
function roster(extra) {
  return Object.assign({
    employees: EMP, outsource: [{ name: 'OS แดง', group: 'A' }], shiftDefs: DEFS,
    periods: [{ id: 'p1', start: '2026-12-12', groupA: 'morning' }],
  }, extra || {});
}

describe('ตัวคิดจากตารางกะ', () => {
  it('เวลาไทย · ระยะห่าง · คำ', () => {
    expect(CI.iso('2026-12-18', '07:00')).toBe('2026-12-18T07:00:00+07:00');
    expect(CI.iso('2026-12-18', '24:00')).toBe('2026-12-19T00:00:00+07:00');
    expect(CI.hm('2026-12-18T00:05:00Z')).toBe('07:05');
    expect(CI.dist({ lat: 13.7, lng: 100.6 }, { lat: 13.7216, lng: 100.6 })).toBeGreaterThan(2350);
    expect(CI.dist({ lat: 13.7, lng: 100.6 }, { lat: 13.7, lng: 100.6 })).toBe(0);
    expect([CI.distText(85), CI.distText(2401), CI.distText(null)]).toEqual(['85 ม.', '2.4 กม.', '']);
    expect(CI.whyOf('fuel')[1]).toBe('เติมน้ำมัน');
    expect(CI.whyOf('x')).toBeNull();
  });

  it('คนในกะ: ไม่นับ OS · ลาแยกออก · เวลาเข้าออกของกะ', () => {
    const p = roster();
    expect(CI.people(p, '2026-12-18', 'morning')).toEqual({ work: [{ name: 'สมชาย ใจดี', nick: 'ต้น' }, { name: 'มะลิ ทองดี', nick: '' }], leave: [] });
    const sl = CI.people(roster({ overrides: { '2026-12-18|บอย': 'SL' } }), '2026-12-18', 'evening');
    expect(sl.work.map((x) => x.name)).toEqual(['ฝน ใจงาม']);
    expect(sl.leave.map((x) => x.name)).toEqual(['บอย']);
    expect(CI.people(p, '2026-12-20', 'morning').work).toEqual([]);          // วันอาทิตย์หยุด
    expect(CI.people({ employees: EMP }, '2026-12-18', 'morning').work).toEqual([]);   // ยังไม่ตั้งคาบ
    const sp = CI.span(p, '2026-12-18', 'evening');
    expect(sp).toMatchObject({ name: 'กะบ่าย', start_at: '2026-12-18T14:00:00+07:00', end_at: '2026-12-18T23:00:00+07:00' });
  });

  it('แผนกะ: ทุกวัน ทุกกะ เรียงตามเวลาเข้า', () => {
    const rows = CI.plan(roster(), '2026-12-18', 2);
    expect(rows.map((r) => r.day + ' ' + r.shift)).toEqual(['2026-12-18 morning', '2026-12-18 evening', '2026-12-19 morning', '2026-12-19 evening']);
    expect(rows[0]).toMatchObject({ name: 'กะเช้า', start_at: '2026-12-18T07:00:00+07:00', end_at: '2026-12-18T16:00:00+07:00' });
    expect(rows.map((r) => r.emps.join(','))).toEqual(['สมชาย ใจดี,มะลิ ทองดี', 'ฝน ใจงาม,บอย', 'สมชาย ใจดี,มะลิ ทองดี', 'ฝน ใจงาม,บอย']);
    const m = CI.mine(roster(), '2026-12-18', 'บอย');
    expect([m.shift.id, m.leave, m.shifts.length]).toEqual(['evening', null, 2]);
    expect(CI.mine(roster(), '2026-12-20', 'บอย').shift).toBeNull();
  });

  it('ตัดสินเช็คอิน: สายเกินเกณฑ์ · ก่อนเวลา · นอกคลัง · งานนอกคลังประจำ · ไม่มีตำแหน่ง', () => {
    const sp = { start_at: '2026-12-18T07:00:00+07:00' };
    const cfg = { lat: 13.7, lng: 100.6, radius_m: 300, late_min: 5, offsite: ['บอย'] };
    expect(CI.judge({ emp: 'ต้น', at: '2026-12-18T06:52:00+07:00', dist_m: 40 }, sp, cfg)).toEqual({ late: 0, early: 8, out: false, offsite: false, noLoc: false });
    expect(CI.judge({ emp: 'ต้น', at: '2026-12-18T07:05:59+07:00', dist_m: 40 }, sp, cfg).late).toBe(0);    // 5 นาทียังไม่สาย
    expect(CI.judge({ emp: 'ต้น', at: '2026-12-18T07:12:30+07:00', dist_m: 900 }, sp, cfg)).toMatchObject({ late: 12, out: true });
    expect(CI.judge({ emp: 'บอย', at: '2026-12-18T07:00:00+07:00', dist_m: 9000 }, sp, cfg)).toMatchObject({ out: true, offsite: true });
    expect(CI.judge({ emp: 'ต้น', at: '2026-12-18T07:00:00+07:00', dist_m: null }, sp, cfg).noLoc).toBe(true);
    expect(CI.judge({ emp: 'ต้น', at: '2026-12-18T07:00:00+07:00', dist_m: null }, sp, null)).toMatchObject({ out: false, noLoc: false });
  });

  it('หน้า "ใครมาแล้ว": ยังไม่มาก่อน · มาแล้วเรียงเวลา · คนมาช่วยที่ไม่มีในตาราง · ลาท้ายสุด · มาสายที่ยังไม่ลงตาราง', () => {
    const day = '2026-12-18', id = 'morning';
    const data = roster({ overrides: { '2026-12-18|มะลิ ทองดี': 'SL' }, outsource: [] });
    const data2 = { ...data, employees: [...EMP, { name: 'แก้ว', group: 'A', dayOff: 0 }] };
    const rows = [
      { day, shift: id, emp: 'สมชาย ใจดี', at: '2026-12-18T07:20:00+07:00', dist_m: 10 },
      { day, shift: id, emp: 'บอย', at: '2026-12-18T06:50:00+07:00', dist_m: 10 },
      { day, shift: 'evening', emp: 'ฝน ใจงาม', at: '2026-12-18T13:50:00+07:00', dist_m: 10 },
    ];
    const b = CI.board(data2, day, id, rows, { late_min: 5 }, [{ active: true, emp: 'สมชาย ใจดี' }], Date.parse('2026-12-18T08:00:00+07:00'));
    expect(b.list.map((x) => [x.name, !!x.row, x.leave, x.extra])).toEqual([
      ['แก้ว', false, null, false], ['บอย', true, null, true], ['สมชาย ใจดี', true, null, false], ['มะลิ ทองดี', false, 'ลาป่วย', false]]);
    expect(b.list[2]).toMatchObject({ account: true, st: { late: 20 } });
    expect(b.n).toEqual({ in: 2, late: 1, miss: 1, leave: 1, total: 3 });
    // ก่อนเข้ากะ ยังไม่นับว่าขาด
    expect(CI.board(data2, day, id, [], {}, [], Date.parse('2026-12-18T06:00:00+07:00')).n.miss).toBe(0);
    const w = CI.lateWrites(b, data2);
    expect(w).toEqual([{ k: day + '|สมชาย ใจดี', name: 'สมชาย ใจดี', nick: 'ต้น', min: 20 }]);
    // ลงตารางแล้ว = ไม่ต้องลงซ้ำ
    expect(CI.lateWrites(b, { ...data2, late: { [day + '|สมชาย ใจดี']: 20 } })).toEqual([]);
  });

  it('ส่งแผนกะ: เฉพาะหัวหน้า / หัวหน้ากะ · ไม่ส่งซ้ำถ้าไม่เปลี่ยน', async () => {
    const box = {}, store = { getItem: (k) => box[k] || null, setItem: (k, v) => { box[k] = v; } };
    let n = 0;
    const api = { planSet: async (rows) => { n++; return rows.length; } };
    expect(await CI.syncPlan(api, roster(), 'staff', store)).toBe(false);
    expect(await CI.syncPlan(api, roster(), 'head', store)).toBe(true);
    expect(await CI.syncPlan(api, roster(), 'lead', store)).toBe(false);
    expect(await CI.syncPlan(api, roster({ employees: EMP.slice(0, 2) }), 'lead', store)).toBe(true);
    expect(n).toBe(2);
  });
});

/* ══ โหมดซ้อม = ของจริง ══ */
const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const PEOPLE = {
  a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head', null], b: [U(2), 'b@t.test', 'ฝน', 'lead', 'ฝน ใจงาม'],
  c: [U(3), 'c@t.test', 'ต้น', 'staff', 'สมชาย ใจดี'], d: [U(4), 'd@t.test', 'ดู', 'viewer', null], x: [U(5), 'x@t.test', '', null, null],
};
const TODAY = CI.today();
const WH = { lat: 13.7, lng: 100.6 }, FAR = { lat: 13.7216, lng: 100.6 };

async function pgSide() {
  const pg = await teamPg(Object.values(PEOPLE).map((p) => [p[0], p[1]]));
  await pg.as('owner');
  for (const [uid, email, name, role, emp] of Object.values(PEOPLE)) {
    if (role) await pg.q('insert into public.team_members (user_id, email, name, role, emp, by) values ($1, $2, $3, $4, $5, $6)', [uid, email, name, role, emp, 'เทสต์']);
  }
  let cur = null;
  const team = {
    mode: 'pg',
    async rpc(name, args) {
      await pg.as(cur);
      const keys = Object.keys(args || {});
      const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`;
      const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await pg.db.query(sql, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
    },
    onTables: () => () => {},
  };
  return { api: CI.supa(team), login: async (who) => { cur = PEOPLE[who][0]; } };
}

async function demoSide() {
  const team = T.mem(null);
  for (const k of Object.keys(PEOPLE)) await team.signUp(PEOPLE[k][1], 'pass123');
  await team.signIn(PEOPLE.a[1], 'pass123'); await team.claimHead(PEOPLE.a[2]);
  await team.kvSave([{ k: 'roster/employees', v: EMP, base: 0 }]);
  for (const k of ['b', 'c', 'd']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.a[1], 'pass123');
  const reqs = await team.requests();
  for (const k of ['b', 'c', 'd']) {
    const r = reqs.find((q) => q.email === PEOPLE[k][1]);
    await team.approve(r.user_id, PEOPLE[k][3], PEOPLE[k][4]);
  }
  return { api: CI.mem(team, null), login: (who) => team.signIn(PEOPLE[who][1], 'pass123') };
}

const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => (k === 'at' || k === 'now') && x ? 'T' : x));

async function story({ api, login }) {
  const out = [];
  const step = async (label, fn) => { try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); } };
  await login('x');
  await step('X ไม่อยู่ในทีม อ่าน', () => api.load(TODAY, TODAY));
  await step('X เช็คอิน', () => api.checkin({ day: TODAY, shift: 'morning' }));
  await login('d');
  await step('คนดู (ไม่ผูกชื่อ) เช็คอิน', () => api.checkin({ day: TODAY, shift: 'morning' }));
  await step('คนดู อ่าน (ยังไม่ตั้งค่า)', () => api.load(TODAY, TODAY));
  await login('c');
  await step('พนักงาน วันผิด', () => api.checkin({ day: CI.addDays(TODAY, 1), shift: 'morning' }));
  await step('พนักงาน วันเก่า', () => api.checkin({ day: CI.addDays(TODAY, -2), shift: 'morning' }));
  await step('พนักงาน กะผิด', () => api.checkin({ day: TODAY, shift: 'night' }));
  await step('พนักงาน ตำแหน่งเพี้ยน', () => api.checkin({ day: TODAY, shift: 'morning', lat: 95, lng: 1 }));
  await step('พนักงาน เช็คอิน ยังไม่ตั้งคลัง', () => api.checkin({ day: TODAY, shift: 'morning', ...WH, acc: 15 }));
  await step('พนักงาน ตั้งค่า', () => api.cfgSet({ radius_m: 100 }));
  await step('พนักงาน ส่งแผนกะ', () => api.planSet([]));
  await login('a');
  await step('หัวหน้า ตั้งค่า ตัวเลขผิด', () => api.cfgSet({ late_min: '5' }));
  await step('หัวหน้า ตั้งค่า เกินช่วง', () => api.cfgSet({ nock_min: 500 }));
  await step('หัวหน้า ตั้งค่า ตำแหน่งครึ่งเดียว', () => api.cfgSet({ lat: 13 }));
  await step('หัวหน้า ตั้งค่า ชื่อนอกคลังผิด', () => api.cfgSet({ offsite: 'บอย' }));
  await step('หัวหน้า ตั้งค่า', () => api.cfgSet({ ...WH, radius_m: 300, late_min: 7.5, offsite: [' บอย', 'บอย', 'มะลิ ทองดี', ''] }));
  await step('หัวหน้า ล้างตำแหน่ง (ค่าอื่นเดิม)', () => api.cfgSet({ lat: null, lng: null }));
  await step('หัวหน้า ตั้งตำแหน่งกลับ', () => api.cfgSet(WH));
  await login('b');
  await step('หัวหน้ากะ เช็คอินนอกคลัง', () => api.checkin({ day: TODAY, shift: 'evening', ...FAR, acc: 25 }));
  await step('หัวหน้ากะ บอกเหตุผล (เวลาเดิม)', () => api.checkin({ day: TODAY, shift: 'evening', why: 'deliver', note: ' ส่งของสาขา ' }));
  await step('หัวหน้ากะ เหตุผลแปลก ๆ', () => api.checkin({ day: TODAY, shift: 'evening', why: 'zzz' }));
  await step('หัวหน้ากะ ส่งแผนกะ ผิด', () => api.planSet([{ day: TODAY, shift: 'morning', start_at: 'x', end_at: 'y' }]));
  await step('หัวหน้ากะ ส่งแผนกะ', () => api.planSet([
    { day: TODAY, shift: 'morning', name: 'กะเช้า', start_at: CI.iso(TODAY, '07:00'), end_at: CI.iso(TODAY, '16:00'), emps: ['สมชาย ใจดี'] },
    { day: TODAY, shift: 'evening', name: 'กะบ่าย', start_at: CI.iso(TODAY, '14:00'), end_at: CI.iso(TODAY, '23:00'), emps: ['ฝน ใจงาม', 'บอย'] }]));
  await step('หัวหน้ากะ ลบเช็คอิน', () => api.del(TODAY, 'morning', 'สมชาย ใจดี'));
  await login('c');
  await step('พนักงาน อ่าน', () => api.load(CI.addDays(TODAY, -1), TODAY));
  await step('พนักงาน ช่วงวันยาวไป', () => api.load(TODAY, CI.addDays(TODAY, 70)));
  await step('พนักงาน ทดสอบเตือน (ยังไม่เปิด)', () => api.pushTest());
  await login('a');
  await step('หัวหน้า ลบเช็คอิน', () => api.del(TODAY, 'morning', 'สมชาย ใจดี'));
  await step('หัวหน้า อ่านหลังลบ', () => api.load(TODAY, TODAY).then((r) => r.rows.map((x) => x.emp)));
  return out;
}

describe('โหมดซ้อม = ของจริง (PGlite)', () => {
  let pg, demo;
  beforeAll(async () => { pg = await story(await pgSide()); demo = await story(await demoSide()); }, 60000);

  it('ทุกขั้นได้ผลเหมือนกัน', () => {
    expect(demo.map((x) => x[0])).toEqual(pg.map((x) => x[0]));
    for (let i = 0; i < pg.length; i++) expect([pg[i][0], demo[i][1]]).toEqual([pg[i][0], pg[i][1]]);
  });

  it('ผลที่ควรเป็น', () => {
    const r = Object.fromEntries(pg);
    expect(r['X ไม่อยู่ในทีม อ่าน']).toBe('ERR ไม่ได้อยู่ในทีม');
    expect(r['คนดู (ไม่ผูกชื่อ) เช็คอิน']).toMatch(/ยังไม่ได้ผูกกับชื่อในตารางกะ/);
    expect(r['คนดู อ่าน (ยังไม่ตั้งค่า)']).toMatchObject({ cfg: null, rows: [] });
    expect(r['พนักงาน เช็คอิน ยังไม่ตั้งคลัง']).toMatchObject({ emp: 'สมชาย ใจดี', dist_m: null, by: 'ต้น' });
    expect(r['พนักงาน ตั้งค่า']).toBe('ERR เฉพาะหัวหน้า');
    expect(r['หัวหน้า ตั้งค่า']).toMatchObject({ late_min: 8, offsite: ['บอย', 'มะลิ ทองดี'] });
    expect(r['หัวหน้า ล้างตำแหน่ง (ค่าอื่นเดิม)']).toMatchObject({ lat: null, lng: null, late_min: 8 });
    expect(r['หัวหน้ากะ เช็คอินนอกคลัง'].dist_m).toBeGreaterThan(2350);
    expect(r['หัวหน้ากะ บอกเหตุผล (เวลาเดิม)']).toMatchObject({ why: 'deliver', note: 'ส่งของสาขา', acc_m: 25 });
    expect(r['หัวหน้ากะ เหตุผลแปลก ๆ'].why).toBe('deliver');
    expect(r['หัวหน้ากะ ส่งแผนกะ']).toBe(2);
    expect(r['หัวหน้ากะ ลบเช็คอิน']).toBe('ERR เฉพาะหัวหน้า');
    expect(r['พนักงาน อ่าน'].rows.map((x) => x.emp)).toEqual(['สมชาย ใจดี', 'ฝน ใจงาม']);
    expect(r['พนักงาน ทดสอบเตือน (ยังไม่เปิด)']).toBe(false);
    expect(r['หัวหน้า อ่านหลังลบ']).toEqual(['ฝน ใจงาม']);
  });
});
