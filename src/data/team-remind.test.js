// เตือนปิดกะบนมือถือ (public/team/team-remind.js)
//  • ตัวคิดจากตารางกะ: คนในกะ · เวลาเข้าออก · แผนกะที่ส่งให้ตัวเตือน · เวลาที่จะเตือน
//  • โหมดซ้อม (TeamRemind.mem) ทำตามกฎชุดเดียวกับฟังก์ชัน team_remind_* / team_plan_set / team_push_* ใน supabase/team.sql
//    — เดินเรื่องเดียวกันสองที่ ผลต้องเหมือนกัน
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

import fs from 'node:fs';
import path from 'node:path';

// ไฟล์หน้าเว็บเป็น classic script (บางไฟล์อ้าง window ตรง ๆ) — รันโดยให้ window = globalThis
// (ไม่ตั้ง globalThis.window ถาวร เพราะ PGlite จะนึกว่าอยู่ในเบราว์เซอร์)
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/team-db.js', 'team/team-remind.js']) {
  new Function('window', fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8'))(globalThis);
}
const T = globalThis.TeamDB;
const RM = globalThis.TeamRemind;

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
  it('เวลาไทย', () => {
    expect(RM.iso('2026-12-18', '07:00')).toBe('2026-12-18T07:00:00+07:00');
    expect(RM.iso('2026-12-18', '24:00')).toBe('2026-12-19T00:00:00+07:00');
    expect(RM.hm('2026-12-18T00:05:00Z')).toBe('07:05');
  });

  it('คนในกะ: ไม่นับ OS · คนลาไม่อยู่ · วันหยุด / ยังไม่ตั้งคาบ = ไม่มีใคร · เวลาเข้าออกของกะ', () => {
    const p = roster();
    expect(RM.people(p, '2026-12-18', 'morning')).toEqual([{ name: 'สมชาย ใจดี', nick: 'ต้น' }, { name: 'มะลิ ทองดี', nick: '' }]);
    expect(RM.people(roster({ overrides: { '2026-12-18|บอย': 'SL' } }), '2026-12-18', 'evening').map((x) => x.name)).toEqual(['ฝน ใจงาม']);
    expect(RM.people(p, '2026-12-20', 'morning')).toEqual([]);          // วันอาทิตย์หยุด
    expect(RM.people({ employees: EMP }, '2026-12-18', 'morning')).toEqual([]);   // ยังไม่ตั้งคาบ
    expect(RM.span(p, '2026-12-18', 'evening')).toMatchObject({ name: 'กะบ่าย', start: '14:00', end: '23:00', start_at: '2026-12-18T14:00:00+07:00', end_at: '2026-12-18T23:00:00+07:00' });
    // กะข้ามเที่ยงคืน — ออกวันถัดไป
    const night = { ...p, shiftDefs: [{ from: '2026-11-21', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะดึก', start: '22:00', end: '06:00' } } }] };
    expect(RM.span(night, '2026-12-18', 'evening').end_at).toBe('2026-12-19T06:00:00+07:00');
  });

  it('แผนกะ: ทุกวัน ทุกกะ เรียงตามเวลาเข้า', () => {
    const rows = RM.plan(roster(), '2026-12-18', 2);
    expect(rows.map((r) => r.day + ' ' + r.shift)).toEqual(['2026-12-18 morning', '2026-12-18 evening', '2026-12-19 morning', '2026-12-19 evening']);
    expect(rows[0]).toMatchObject({ name: 'กะเช้า', start_at: '2026-12-18T07:00:00+07:00', end_at: '2026-12-18T16:00:00+07:00' });
    expect(rows.map((r) => r.emps.join(','))).toEqual(['สมชาย ใจดี,มะลิ ทองดี', 'ฝน ใจงาม,บอย', 'สมชาย ใจดี,มะลิ ทองดี', 'ฝน ใจงาม,บอย']);
  });

  it('เวลาที่จะเตือน: ก่อนเลิก / หลังเลิก / ถาม OT · 0 = ปิดเรื่องนั้น · ยังไม่ตั้ง = ค่าเริ่ม 15 / 15 / 5', () => {
    const sp = RM.span(roster(), '2026-12-18', 'morning');
    expect(RM.when(sp, null)).toEqual({ end: '15:45', late: '16:15', ot: '16:05' });
    expect(RM.when(sp, { before_end: 30, lead_after: 0, ot_after: 0 })).toEqual({ end: '15:30', late: null, ot: null });
    expect(RM.when(sp, { before_end: 0, lead_after: 60, ot_after: 30 })).toEqual({ end: null, late: '17:00', ot: '16:30' });
  });

  it('ส่งแผนกะ: เฉพาะหัวหน้า / หัวหน้ากะ · ไม่ส่งซ้ำถ้าไม่เปลี่ยน · โหมดซ้อมกับของจริงไม่ปนกัน', async () => {
    const box = {}, store = { getItem: (k) => box[k] || null, setItem: (k, v) => { box[k] = v; } };
    let n = 0;
    const api = { mode: 'live', planSet: async (rows) => { n++; return rows.length; } };
    expect(await RM.syncPlan(api, roster(), 'staff', store)).toBe(false);
    expect(await RM.syncPlan(api, roster(), 'head', store)).toBe(true);
    expect(await RM.syncPlan(api, roster(), 'lead', store)).toBe(false);
    expect(await RM.syncPlan(api, roster({ employees: EMP.slice(0, 2) }), 'lead', store)).toBe(true);
    expect(await RM.syncPlan({ ...api, mode: 'demo' }, roster({ employees: EMP.slice(0, 2) }), 'lead', store)).toBe(true);
    expect(n).toBe(3);
  });

  it('เครื่องนี้รับเตือนได้ไหม — โหมดซ้อมได้เสมอ · เบราว์เซอร์ที่ไม่มี Push = ไม่ได้', () => {
    expect(RM.support(true)).toBe('ok');
    expect(RM.support(false)).toBe('none');            // node ไม่มี serviceWorker / PushManager
  });
});

/* ══ โหมดซ้อม = ของจริง ══ */
const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const PEOPLE = {
  a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head', null], b: [U(2), 'b@t.test', 'ฝน', 'lead', 'ฝน ใจงาม'],
  c: [U(3), 'c@t.test', 'ต้น', 'staff', 'สมชาย ใจดี'], d: [U(4), 'd@t.test', 'ดู', 'viewer', null], x: [U(5), 'x@t.test', '', null, null],
};
const TODAY = RM.today();
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/demo-1', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), label: 'Android' };
const plan = (day, shift, s, e, emps) => ({ day, shift, name: shift === 'morning' ? 'กะเช้า' : 'กะบ่าย', start_at: RM.iso(day, s), end_at: RM.iso(day, e), emps });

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
  };
  return { api: RM.supa(team), login: async (who) => { cur = PEOPLE[who][0]; } };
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
  return { api: RM.mem(team, null), login: (who) => team.signIn(PEOPLE[who][1], 'pass123') };
}

const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => (k === 'at' || k === 'id') && x ? 'T' : x));

async function story({ api, login }) {
  const out = [];
  const step = async (label, fn) => { try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); } };
  await login('x');
  await step('X ไม่อยู่ในทีม อ่าน', () => api.get());
  await step('X เปิดรับเตือน', () => api.pushSave(SUB));
  await login('d');
  await step('คนดู อ่าน (ยังไม่ตั้งค่า)', () => api.get());
  await step('คนดู ตั้งค่า', () => api.set({ before_end: 5 }));
  await step('คนดู ส่งแผนกะ', () => api.planSet([]));
  await login('c');
  await step('พนักงาน ส่งแผนกะ', () => api.planSet([]));
  await step('พนักงาน ทดสอบเตือน (ยังไม่เปิด)', () => api.pushTest());
  await step('พนักงาน เปิดรับเตือน', () => api.pushSave(SUB));
  await step('พนักงาน เครื่องที่รับ', () => api.pushStatus().then((s) => s.devices));
  await step('พนักงาน ทดสอบเตือน 1', () => api.pushTest());
  await step('พนักงาน ทดสอบเตือน 2', () => api.pushTest());
  await step('พนักงาน ทดสอบเตือน 3', () => api.pushTest());
  await step('พนักงาน ทดสอบเตือน 4', () => api.pushTest());
  await step('พนักงาน ดูใครเปิด', () => api.pushWho());
  await login('a');
  await step('หัวหน้า ตั้งค่า ไม่ใช่ตัวเลข', () => api.set({ before_end: '15' }));
  await step('หัวหน้า ตั้งค่า เกินช่วง', () => api.set({ lead_after: 500 }));
  await step('หัวหน้า ตั้งถาม OT เกินช่วง', () => api.set({ ot_after: 241 }));
  await step('หัวหน้า ตั้งค่า ไม่ใช่ก้อน', () => api.set([]));
  await step('หัวหน้า ตั้งค่า', () => api.set({ before_end: 9.5 }));
  await step('หัวหน้า ปิดเตือนหัวหน้ากะ (ค่าอื่นเดิม)', () => api.set({ lead_after: 0 }));
  await step('หัวหน้า ถาม OT หลังเลิก 10 นาที', () => api.set({ ot_after: 10 }));
  await step('หัวหน้า ดูใครเปิด', () => api.pushWho().then((w) => Object.values(w)));
  await login('b');
  await step('หัวหน้ากะ ส่งแผนกะ ผิด', () => api.planSet([{ day: TODAY, shift: 'morning', start_at: 'x', end_at: 'y' }]));
  await step('หัวหน้ากะ ส่งแผนกะ กะแปลก', () => api.planSet([plan(TODAY, 'night', '07:00', '16:00', [])]));
  await step('หัวหน้ากะ ส่งแผนกะ ไกลไป', () => api.planSet([plan(RM.addDays(TODAY, 60), 'morning', '07:00', '16:00', [])]));
  await step('หัวหน้ากะ ส่งแผนกะ เลิกก่อนเข้า', () => api.planSet([{ ...plan(TODAY, 'morning', '07:00', '16:00', []), end_at: RM.iso(TODAY, '06:00') }]));
  await step('หัวหน้ากะ ส่งแผนกะ', () => api.planSet([
    plan(TODAY, 'morning', '07:00', '16:00', ['สมชาย ใจดี', 'สมชาย ใจดี', '']),
    plan(TODAY, 'evening', '14:00', '23:00', ['ฝน ใจงาม', 'บอย']),
    plan(TODAY, 'evening', '14:00', '23:00', ['บอย'])]));
  await step('หัวหน้ากะ อ่านตั้งค่า', () => api.get());
  await login('c');
  await step('พนักงาน ปิดเตือน', () => api.pushDelete(SUB.endpoint));
  await step('พนักงาน เครื่องที่รับหลังปิด', () => api.pushStatus().then((s) => s.devices));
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
    expect(r['X เปิดรับเตือน']).toBe('ERR ไม่ได้อยู่ในทีม');
    expect(r['คนดู อ่าน (ยังไม่ตั้งค่า)']).toBeNull();
    expect(r['คนดู ตั้งค่า']).toBe('ERR เฉพาะหัวหน้า');
    expect(r['คนดู ส่งแผนกะ']).toMatch(/เฉพาะหัวหน้า \/ หัวหน้ากะ/);
    expect(r['พนักงาน ทดสอบเตือน (ยังไม่เปิด)']).toBe(false);
    expect(r['พนักงาน เครื่องที่รับ']).toBe(1);
    expect([r['พนักงาน ทดสอบเตือน 1'], r['พนักงาน ทดสอบเตือน 3'], r['พนักงาน ทดสอบเตือน 4']]).toEqual([true, true, 'ERR ทดสอบบ่อยไป รอสัก 10 นาที']);
    expect(r['พนักงาน ดูใครเปิด']).toBe('ERR เฉพาะหัวหน้า');
    expect(r['หัวหน้า ตั้งค่า ไม่ใช่ตัวเลข']).toBe('ERR นาทีเตือนก่อนเลิกกะ ต้องเป็นตัวเลข');
    expect(r['หัวหน้า ตั้งค่า เกินช่วง']).toBe('ERR นาทีเตือนหัวหน้ากะ ต้องอยู่ระหว่าง 0 ถึง 240');
    expect(r['หัวหน้า ตั้งถาม OT เกินช่วง']).toBe('ERR นาทีถาม OT หลังเลิกกะ ต้องอยู่ระหว่าง 0 ถึง 240');
    expect(r['หัวหน้า ตั้งค่า']).toMatchObject({ before_end: 10, lead_after: 15, ot_after: 5, by: 'หัวหน้า ก' });
    expect(r['หัวหน้า ปิดเตือนหัวหน้ากะ (ค่าอื่นเดิม)']).toMatchObject({ before_end: 10, lead_after: 0, ot_after: 5 });
    expect(r['หัวหน้า ถาม OT หลังเลิก 10 นาที']).toMatchObject({ before_end: 10, lead_after: 0, ot_after: 10 });
    expect(r['หัวหน้า ดูใครเปิด']).toEqual([1]);
    for (const k of ['ผิด', 'กะแปลก', 'ไกลไป', 'เลิกก่อนเข้า']) expect(r['หัวหน้ากะ ส่งแผนกะ ' + k], k).toBe('ERR แผนกะไม่ถูกต้อง');
    expect(r['หัวหน้ากะ ส่งแผนกะ']).toBe(2);
    expect(r['หัวหน้ากะ อ่านตั้งค่า']).toMatchObject({ before_end: 10, lead_after: 0, ot_after: 10 });
    expect(r['พนักงาน เครื่องที่รับหลังปิด']).toBe(0);
  });
});
