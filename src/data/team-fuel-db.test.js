// เติมน้ำมัน — โหมดซ้อม (FuelDB.mem) ต้องทำตามกฎชุดเดียวกับฟังก์ชัน fuel_* ใน supabase/team.sql
// เดินเรื่องเดียวกันกับสองที่: โหมดซ้อม กับ SQL จริงบน PGlite (ผ่าน FuelDB.supa ตัวเดียวกับของจริง) ผลต้องเหมือนกันทุกขั้น
// นาฬิกาตั้งเองได้ทั้งสองที่ (fuel.now ใน SQL · opts.now ในโหมดซ้อม) · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import { teamPg } from './team-pg.js';

await import('../../public/team/team-db.js');
await import('../../public/team/fuel/fuel-db.js');
const T = globalThis.TeamDB;
const FD = globalThis.FuelDB;

const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const EA = 'นายเอ สมมติ', EB = 'นายบี สมมติ', EC = 'นายซี สมมติ', ED = 'นายดี สมมติ';
// [uid, อีเมล, ชื่อในทีม, บทบาท, ชื่อในตารางกะ]
const PEOPLE = {
  a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head', null], b: [U(2), 'b@t.test', 'หัวหน้ากะ ข', 'lead', null],
  c: [U(3), 'c@t.test', 'หัวหน้า Transport', 'viewer', null], s1: [U(4), 's1@t.test', 'เอ', 'staff', EA],
  s2: [U(5), 's2@t.test', 'บี', 'staff', EB], s3: [U(6), 's3@t.test', 'ซี', 'staff', EC], x: [U(7), 'x@t.test', '', null, null],
};
const EMPLOYEES = [EA, EB, EC, ED].map((name, i) => ({ name, nick: ['เอ', 'บี', 'ซี', 'ดี'][i], group: 'A', dayOff: 0 }));
const HOLIDAYS = [{ date: '2026-12-31', name: 'วันสิ้นปี', extra: 'ไม่ส่งออก' }];
const ST = [13.7, 100.5], WH = [13.72, 100.52], FAR = [13.8, 100.6];
const HR = 'hr-code-1234';
const NOW_FN = `create or replace function public.fuel_now() returns timestamp language sql stable set search_path = public as
  $$ select coalesce(nullif(current_setting('fuel.now', true), ''), '2026-12-22 06:30')::timestamp $$`;

/** FuelDB.supa คุยกับ PGlite ในฐานะคนที่ล็อกอินอยู่ — แบบเดียวกับ TeamDB.rpc ของจริง */
async function pgSide(clock) {
  const pg = await teamPg(Object.values(PEOPLE).map((p) => [p[0], p[1]]));
  await pg.as('owner');
  for (const [uid, email, name, role, emp] of Object.values(PEOPLE)) {
    if (role) await pg.q('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)', [uid, email, name, role, 'เทสต์', emp]);
  }
  await pg.q("insert into public.team_kv (k, v, rev) values ('roster/employees', $1, nextval('public.team_rev')), ('roster/holidays', $2, nextval('public.team_rev'))",
    [JSON.stringify(EMPLOYEES), JSON.stringify(HOLIDAYS)]);
  await pg.db.exec(NOW_FN);
  let cur = null;
  const team = {
    mode: 'pg',
    async rpc(name, args) {
      await pg.as(cur);
      await pg.db.query("select set_config('fuel.now', $1, false)", [clock.now]);
      const keys = Object.keys(args || {});
      const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`;
      const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await pg.db.query(sql, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
    },
    onTables: () => () => {},
  };
  cur = PEOPLE.a[0];
  await team.rpc('team_set_share', { p_kind: 'hr', p_token: HR });
  const ids = Object.fromEntries(Object.entries(PEOPLE).map(([k, p]) => [p[0], 'U:' + k]));
  return { api: FD.supa(team), login: async (who) => { cur = PEOPLE[who][0]; }, uid: (who) => PEOPLE[who][0], ids };
}

/** โหมดซ้อมเต็มทาง: TeamDB.mem (สมัคร / ขอเข้าทีม / อนุมัติ / ตารางกะ / รหัส HR) + FuelDB.mem */
async function demoSide(clock) {
  const team = T.mem(null), ids = {}, uid = {};
  for (const k of Object.keys(PEOPLE)) { const s = await team.signUp(PEOPLE[k][1], 'pass123'); ids[s.uid] = 'U:' + k; uid[k] = s.uid; }
  await team.signIn(PEOPLE.a[1], 'pass123'); await team.claimHead(PEOPLE.a[2]);
  await team.kvSave([{ k: 'roster/employees', v: EMPLOYEES, base: 0 }, { k: 'roster/holidays', v: HOLIDAYS, base: 0 }], 'เทสต์');
  await team.shareSet('hr', HR);
  for (const k of ['b', 'c', 's1', 's2', 's3']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.a[1], 'pass123');
  for (const r of await team.requests()) {
    const k = Object.keys(PEOPLE).find((x) => PEOPLE[x][1] === r.email);
    await team.approve(r.user_id, PEOPLE[k][3], PEOPLE[k][4]);
  }
  const now = () => new Date(clock.now.replace(' ', 'T') + ':00+07:00');
  return { api: FD.mem(team, null, { now }), login: (who) => team.signIn(PEOPLE[who][1], 'pass123'), uid: (who) => uid[who], ids };
}

/** JSON เรียงชื่อช่อง — เทียบเนื้อหา ไม่สนลำดับช่อง */
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
const norm = (v, ids) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => {
  if (k === 'uid') return undefined;
  if (k === 'at' || k === 'ed_at') return x ? 'T' : x;
  if (typeof x === 'string' && ids[x]) return ids[x];
  return x;
}));

async function story(side, clock) {
  const { api, login, uid, ids } = side;
  const out = [];
  const step = async (label, fn) => {
    try { out.push([label, norm(await fn(), ids)]); } catch (e) { out.push([label, 'ERR ' + e.message]); }
  };
  const gps = (p, acc = 12.4) => (p ? [p[0], p[1], acc] : [null, null, null]);
  const W = ['2026-11-01', '2027-01-31'];

  // ── ตั้งค่า / รายชื่อ / คนตรวจ ──
  clock.now = '2026-12-20 09:00';
  await login('x');
  await step('X ไม่อยู่ในทีม อ่าน', () => api.load(...W));
  await step('X ไม่อยู่ในทีม กด', () => api.arrive(...gps(ST), '', ''));
  await login('s1');
  await step('S1 ยังไม่อยู่ในรายชื่อ กด', () => api.arrive(...gps(ST), '', ''));
  await step('S1 อ่านวันที่ผิดรูป', () => api.load('2026-13-01', W[1]));
  await step('S1 อ่านช่วงกลับหัว', () => api.load(W[1], W[0]));
  await step('S1 อ่านช่วงยาวเกิน', () => api.load('2025-01-01', W[1]));
  await login('b');
  await step('B หัวหน้ากะ ตั้งค่า', () => api.cfgSave({ station: 'x' }));
  await login('a');
  await step('A ตั้งค่า', () => api.cfgSave({ station: ' ปั๊มสมมติ ', st_lat: ST[0], st_lng: ST[1], wh_lat: WH[0], wh_lng: WH[1],
    company: 'บริษัทสมมติ', head_ob: 'หัวหน้า ก', head_tp: 'หัวหน้า Transport', radius: '400', nope: 1 }));
  await step('A เวลาผิดรูป', () => api.cfgSave({ late_at: '8 โมง' }));
  await step('A เวลาเป็นตัวเลข', () => api.cfgSave({ due_at: 12 }));
  await step('A พิกัดไม่ครบ', () => api.cfgSave({ wh_lng: null }));
  await step('A รัศมีเล็กไป', () => api.cfgSave({ radius: 5 }));
  await step('A รัศมีทศนิยม', () => api.cfgSave({ radius: 300.5 }));
  await step('A ค่าเดินทางไม่ใช่ตัวเลข', () => api.cfgSave({ rate: 'ห้าสิบ' }));
  await step('A ค่าเดินทางว่าง', () => api.cfgSave({ rate: '' }));
  await step('A ชื่อปั๊มว่างเปล่า (null)', () => api.cfgSave({ station: null }));
  await step('A วันปิดรอบเกิน', () => api.cfgSave({ end_day: 29 }));
  await step('A เลื่อนวันส่งผิด', () => api.cfgSave({ due_shift: 'later' }));
  await step('A เปิดกดหลังเวลาเกิน', () => api.cfgSave({ open_at: '09:00' }));
  await step('A ไม่ใช่ object', () => api.cfgSave([1]));
  await step('A ค่าเดินทาง 60.555 + ชื่อปั๊มเป็นเลข', () => api.cfgSave({ rate: 60.555, station: 123 }));
  await step('A ค่าเดินทางเป็นข้อความ', () => api.cfgSave({ rate: '60', station: 'ปั๊มสมมติ', due_shift: 'prev' }));
  // เตือนบนมือถือ: 'HH:MM' หรือว่าง (ไม่เตือน)
  await step('A เวลาเตือนผิดรูป', () => api.cfgSave({ rm_arr: '7 โมงครึ่ง' }));
  await step('A เวลาเตือนเป็นตัวเลข', () => api.cfgSave({ rm_ret: 930 }));
  await step('A เวลาเตือน null', () => api.cfgSave({ rm_none: null }));
  await step('A เวลาเตือน 24:00', () => api.cfgSave({ rm_hr: '24:00' }));
  await step('A เวลาเตือน', () => api.cfgSave({ rm_arr: ' 07:15 ', rm_ret: '', rm_none: '08:10', rm_hr: '10:00' }));
  await step('A รายชื่อไม่ใช่ array', () => api.peopleSave({}));
  await step('A รายชื่อไม่มีชื่อ', () => api.peopleSave([{ emp: ' ', kind: 'main' }]));
  await step('A รายชื่อไม่อยู่ในตารางกะ', () => api.peopleSave([{ emp: 'นายใคร ไม่รู้', kind: 'main' }]));
  await step('A รายชื่อซ้ำ', () => api.peopleSave([{ emp: EA, kind: 'main' }, { emp: EA, kind: 'spare' }]));
  await step('A รายชื่อไม่บอกประจำ / สำรอง', () => api.peopleSave([{ emp: EA }]));
  await step('A รายชื่อ', () => api.peopleSave([
    { emp: EA, kind: 'main', fname: 'นายเอ สมมติ', code: '0012', pos: 'พนักงานคลังสินค้า' },
    { emp: EB, kind: 'main', fname: 'นายบี สมมติ', code: '0013', pos: 'พนักงานคลังสินค้า', active: 1 },
    { emp: EC, kind: 'spare', fname: 'นายซี สมมติ', code: '0031', pos: 'พนักงานคลังสินค้า' },
    { emp: ED, kind: 'spare', active: false }]));
  await step('A คนตรวจเป็นหัวหน้า', () => api.bossSave([uid('a')]));
  await step('A คนตรวจเป็นพนักงาน', () => api.bossSave([uid('s1')]));
  await step('A คนตรวจไม่มีตัว', () => api.bossSave(['ไม่มี']));
  await step('A คนตรวจ', () => api.bossSave([uid('c'), uid('c')]));
  await step('A อ่าน', () => api.load(...W));
  await login('c');
  await step('C คนตรวจ อ่าน', () => api.load(...W));
  await login('b');
  await step('B หัวหน้ากะ (ไม่ใช่คนตรวจ) อ่าน', () => api.load(...W));

  // ── น้องกด ──
  clock.now = '2026-12-22 05:50';
  await login('s1');
  await step('S1 กดก่อนเวลา', () => api.arrive(...gps(ST), '', ''));
  clock.now = '2026-12-22 06:40';
  await step('S1 ใส่ไปแทน (ประจำ ไม่สน)', () => api.arrive(...gps([13.7004, 100.5003], 12.5), EB, 'ไม่ต้องใช้'));
  await step('S1 กดซ้ำ', () => api.arrive(...gps(ST), '', ''));
  await step('S1 กลับคลังก่อนเวลาเกิน ไม่มีตำแหน่ง', () => api.back(...gps(null), ''));
  await step('S1 กลับคลังซ้ำ', () => api.back(...gps(WH), ''));
  await login('s3');
  clock.now = '2026-12-22 08:15';
  await step('S3 สำรอง ไม่บอกแทนใคร', () => api.arrive(...gps(ST), '', ''));
  await step('S3 สำรอง แทนตัวเอง', () => api.arrive(...gps(ST), EC, ''));
  await step('S3 สำรอง แทนคนสำรอง', () => api.arrive(...gps(ST), ED, ''));
  await step('S3 สำรอง เกินเวลาไม่มีเหตุผล', () => api.arrive(...gps(ST), EB, ' '));
  await step('S3 สำรอง เกินเวลา ไม่มีตำแหน่ง', () => api.arrive(null, 100.5, 5, EB, ' รถติด '));
  clock.now = '2026-12-22 10:20';
  await step('S3 กลับคลังเกินเวลาไม่มีเหตุผล', () => api.back(...gps(FAR), ''));
  await step('S3 กลับคลังเกินเวลา นอกพื้นที่', () => api.back(...gps(FAR, 2500.5), 'รอคิว'));
  await login('s2');
  clock.now = '2026-12-22 06:50';
  await step('S2 กลับคลังโดยยังไม่ถึงปั๊ม', () => api.back(...gps(WH), ''));
  await step('S2 ถึงปั๊ม นอกพื้นที่', () => api.arrive(...gps(FAR, -3), '', ''));
  await step('S2 อ่าน (พนักงาน)', () => api.load(...W));
  await login('s3');
  await step('S3 อ่าน (เห็นของตัวเอง)', () => api.load(...W));

  // ── คนตรวจ ──
  await login('b');
  await step('B แก้ (ไม่ใช่คนตรวจ)', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30' }, 'x'));
  await step('B ประวัติ (ไม่ใช่คนตรวจ)', () => api.logList(...W));
  await login('c');
  await step('C แก้ไม่มีเหตุผล', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30' }, ' '));
  await step('C แก้ข้อมูลผิดรูป', () => api.save([1], 'x'));
  await step('C แก้ไม่มีวันที่', () => api.save({ emp: EA, arr: '06:30' }, 'x'));
  await step('C แก้วันที่ผิด', () => api.save({ day: '2026-02-30', emp: EA, arr: '06:30' }, 'x'));
  await step('C แก้ไม่มีคน', () => api.save({ day: '2026-12-22', emp: 'ใคร', arr: '06:30' }, 'x'));
  await step('C แก้เวลาผิด', () => api.save({ day: '2026-12-22', emp: EA, arr: '24:10' }, 'x'));
  await step('C แก้เวลากลับผิด', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30', ret: '9.7' }, 'x'));
  await step('C แก้ไม่มีเวลาถึง', () => api.save({ day: '2026-12-22', emp: EA, arr: ' ' }, 'x'));
  await step('C แก้กลับก่อนถึง', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30', ret: '06:30' }, 'x'));
  await step('C แก้สำรองไม่มีแทน', () => api.save({ day: '2026-12-22', emp: EC, arr: '08:15' }, 'x'));
  await step('C แก้ประจำใส่แทน', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30', sub: EB }, 'x'));
  await step('C แก้รายการไม่มี', () => api.save({ day: '2026-12-21', emp: EA, arr: '06:30' }, 'x'));
  await step('C แก้เวลาถึง + กลับ', () => api.save({ day: '2026-12-22', emp: EA, arr: '630', ret: '9.45' }, ' เทียบสลิปแล้ว '));
  await step('C แก้ซ้ำไม่เปลี่ยน', () => api.save({ day: '2026-12-22', emp: EA, arr: '06:30', ret: '09:45' }, 'x'));
  await step('C แก้คนที่ไปแทน', () => api.save({ day: '2026-12-22', emp: EC, arr: '08:15', ret: '10:20', sub: EA }, 'ผิดคน'));
  await step('C เพิ่มแทน', () => api.save({ day: '2026-12-21', emp: EB, arr: '06:45', add: true }, 'น้องลืมกด'));
  await step('C เพิ่มแทนซ้ำ', () => api.save({ day: '2026-12-21', emp: EB, arr: '06:45', add: 1 }, 'น้องลืมกด'));
  await step('C เพิ่มล่วงหน้า', () => api.save({ day: '2026-12-23', emp: EB, arr: '06:45', add: true }, 'x'));
  await step('C ไม่นับไม่มีเหตุผล', () => api.count('2026-12-22', EB, false, ''));
  await step('C ไม่นับไม่มีรายการ', () => api.count('2026-12-20', EB, false, 'x'));
  await step('C ไม่นับวันที่ผิด', () => api.count('22/12/2026', EB, false, 'x'));
  await step('C ไม่นับ', () => api.count('2026-12-22', EB, false, 'ไม่ได้ไปจริง'));
  await step('C ไม่นับซ้ำ', () => api.count('2026-12-22', EB, false, 'x'));
  await step('C นับคืน', () => api.count('2026-12-22', EB, true, 'ไปจริง'));
  await step('C นับซ้ำ (ค่าว่าง = นับ)', () => api.count('2026-12-22', EB, null, 'x'));
  await step('C ตรวจว่าง', () => api.review([]));
  await step('C ตรวจผิดรูป', () => api.review([1]));
  await step('C ตรวจ', () => api.review([{ day: '2026-12-22', emp: EB }, { day: '2026-12-22', emp: EA }, { day: '', emp: EC }]));
  await step('C ตรวจซ้ำ', () => api.review([{ day: '2026-12-22', emp: EB }]));
  await step('C เทียบสลิปผิดค่า', () => api.spot('2026-12-22', EA, 'yes'));
  await step('C เทียบสลิปไม่มีรายการ', () => api.spot('2026-12-20', EA, 'ok'));
  await step('C เทียบสลิป ไม่ตรง', () => api.spot('2026-12-22', EA, 'diff'));
  await step('C เทียบสลิป ตรง', () => api.spot('2026-12-22', EA, ' ok '));
  await step('C เทียบสลิป ตรงซ้ำ', () => api.spot('2026-12-22', EA, 'ok'));
  await step('C เทียบสลิป ล้าง', () => api.spot('2026-12-22', EA, ''));

  // ── วันหยุด / กลับก่อนถึง ──
  clock.now = '2026-12-31 06:30';
  await login('s1');
  await step('S1 วันหยุด ถึงปั๊ม', () => api.arrive(...gps(ST, 0), '', ''));
  await step('S1 วันหยุด กลับคลัง', () => api.back(...gps(WH, 100000), ''));
  await login('a');
  await step('A เพิ่มแทนวันหยุด', () => api.save({ day: '2026-12-31', emp: EB, arr: '07:00', ret: '09:00', add: true }, 'มือถือเสีย'));

  // ── ยกข้อมูลเดิม / รายชื่อ ──
  await step('A ยกว่าง', () => api.importRows([]));
  await step('A ยกแถวผิดรูป', () => api.importRows([{ day: '2026-12-01', emp: EA, arr: '06:40' }, 'x']));
  await step('A ยกวันล่วงหน้า', () => api.importRows([{ day: '2027-01-02', emp: EA, arr: '06:40' }]));
  await step('A ยกวันผิด', () => api.importRows([{ day: '1/12/2026', emp: EA, arr: '06:40' }]));
  await step('A ยกไม่มีคน', () => api.importRows([{ day: '2026-12-01', emp: 'ใคร', arr: '06:40' }]));
  await step('A ยกเวลาผิด', () => api.importRows([{ day: '2026-12-01', emp: EA, arr: '06:40' }, { day: '2026-12-02', emp: EA, arr: '6.4.0' }]));
  await step('A ยกกลับผิด', () => api.importRows([{ day: '2026-12-02', emp: EA, arr: '06:40', ret: 'x' }]));
  await step('A ยกไม่มีเวลาถึง', () => api.importRows([{ day: '2026-12-02', emp: EA, ret: '09:00' }]));
  await step('A ยกกลับก่อนถึง', () => api.importRows([{ day: '2026-12-02', emp: EA, arr: '06:40', ret: '06:39' }]));
  await step('A ยกสำรองไม่มีแทน', () => api.importRows([{ day: '2026-12-02', emp: EC, arr: '06:40' }]));
  await step('A ยก', () => api.importRows([
    { day: '2026-12-01', emp: EA, arr: '6:40', ret: '0940', flags: ['edited', 'late_arr', 'late_arr', 'xx', 3], arr_why: 'รถติด', review: 'wait' },
    { day: '2026-12-02', emp: EA, arr: '06:41', ret: '06:41', counted: 0, nc_why: 'ไม่ได้ไป', review: 'อะไร' },
    { day: '2026-12-02', emp: EA, arr: '06:42' },
    { day: '2026-12-03', emp: EC, arr: '06:50', sub: EA, flags: 'late_arr' },
    { day: '2026-12-22', emp: EA, arr: '06:00' }]));
  await step('A ลบคนที่มีรายการ', () => api.peopleSave([{ emp: EA, kind: 'main' }, { emp: EB, kind: 'main' }, { emp: ED, kind: 'spare' }]));
  await step('A ปิดใช้งานคนสำรอง', () => api.peopleSave([{ emp: EA, kind: 'main' }, { emp: EB, kind: 'main' }, { emp: EC, kind: 'spare', active: false }, { emp: ED, kind: 'main' }]));
  await login('s3');
  await step('S3 ถูกปิดใช้งาน กด', () => api.arrive(...gps(ST), EA, ''));

  // ── ประวัติ / HR / สำรอง ──
  await login('a');
  await step('A ประวัติช่วงผิด', () => api.logList(W[1], W[0]));
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  await step('A ประวัติ', () => api.logList(today, today));
  await step('A ประวัติวันอื่น', () => api.logList('2026-01-01', '2026-01-02'));
  await step('HR รหัสผิด', () => api.shareHr('ผิด', ...W));
  await step('HR ช่วงผิด', () => api.shareHr(HR, W[1], W[0]));
  await step('HR วันผิดรูป', () => api.shareHr('ผิด', 'x', W[1]));
  await step('HR', () => api.shareHr(` ${HR} `, ...W));
  await login('b');
  await step('B สำรอง', () => api.exportRows());
  await step('B กู้', () => api.restore([]));
  await login('a');
  let rows = null;
  await step('A สำรอง', async () => (rows = await api.exportRows()));
  const before = norm(await api.load(...W), ids);
  await step('A กู้ไม่ใช่ array', () => api.restore({}));
  await step('A กู้ไม่มีรายชื่อ', () => api.restore([{ k: 'fuel/rec/2026-12', v: [] }]));
  await step('A กู้', () => api.restore(rows));
  await step('A อ่านหลังกู้เท่าเดิม', async () => stable(norm(await api.load(...W), ids)) === stable(before));
  // ไฟล์สำรองรุ่นก่อน (ไม่มีเวลาเตือน) = ใช้เวลาเตือนที่ตั้งอยู่ · ไฟล์ที่มี = ใช้ของในไฟล์
  await step('A ตั้งเวลาเตือนก่อนกู้ไฟล์เก่า', () => api.cfgSave({ rm_arr: '07:40', rm_ret: '09:20' }));
  const old = rows.map((r) => (r.k === 'fuel/cfg' ? { ...r, v: Object.fromEntries(Object.entries(r.v).filter(([k]) => !k.startsWith('rm_'))) } : r));
  await step('A กู้ไฟล์รุ่นก่อน', () => api.restore(old));
  await step('A เวลาเตือนหลังกู้ไฟล์รุ่นก่อน', async () => { const c = (await api.load(...W)).cfg; return [c.rm_arr, c.rm_ret, c.rm_none, c.rm_hr]; });
  await step('A กู้ไฟล์ที่มีเวลาเตือน', () => api.restore(rows));
  await step('A เวลาเตือนหลังกู้', async () => { const c = (await api.load(...W)).cfg; return [c.rm_arr, c.rm_ret, c.rm_none, c.rm_hr]; });
  await step('A ประวัติหลังกู้', async () => (await api.logList(today, today)).slice(0, 2));
  return out;
}

describe('เติมน้ำมัน — โหมดซ้อมกับ SQL จริงได้ผลเดียวกันทุกขั้น', () => {
  it('เรื่องเดียวกันทั้งเรื่อง', async () => {
    const c1 = { now: '' }, c2 = { now: '' };
    const pg = await story(await pgSide(c1), c1);
    const demo = await story(await demoSide(c2), c2);
    expect(demo.length).toBe(pg.length);
    for (let i = 0; i < pg.length; i++) expect([i, ...demo[i]]).toEqual([i, ...pg[i]]);
    // จุดที่ต้องเป็นจริง (กันทั้งสองฝั่งผิดเหมือนกัน)
    const get = (label) => pg.find((s) => s[0] === label)[1];
    expect(get('A ตั้งค่า')).toMatchObject({ station: 'ปั๊มสมมติ', radius: 400, open_at: '06:00', rate: null, by: 'หัวหน้า ก' });
    expect(get('A ค่าเดินทาง 60.555 + ชื่อปั๊มเป็นเลข')).toMatchObject({ rate: 60.56, station: '123' });
    expect(get('A ชื่อปั๊มว่างเปล่า (null)')).toBe('ERR ค่าตั้งค่าไม่ถูกต้อง — ดูช่วงที่ใส่ได้ใต้แต่ละช่อง');
    expect(get('S1 ใส่ไปแทน (ประจำ ไม่สน)').rec).toMatchObject({ sub: null, arr_at: '06:40', arr_why: '', flags: [], review: 'none', arr_dist: 55, arr_acc: 12 });
    expect(get('S3 สำรอง เกินเวลา ไม่มีตำแหน่ง').rec).toMatchObject({ sub: EB, arr_why: 'รถติด', flags: ['late_arr', 'nogps_st'], review: 'wait', arr_lat: null });
    expect(get('S3 กลับคลังเกินเวลา นอกพื้นที่').rec).toMatchObject({ ret_at: '10:20', flags: ['late_arr', 'nogps_st', 'late_ret', 'out_wh'], ret_acc: 2500 });
    expect(get('S2 ถึงปั๊ม นอกพื้นที่').rec).toMatchObject({ flags: ['out_st'], arr_acc: null });
    expect(get('C แก้เวลาถึง + กลับ').rec).toMatchObject({ arr_at: '06:30', ret_at: '09:45', flags: ['nogps_wh', 'edited'], review: 'done', ed_by: 'หัวหน้า Transport' });
    expect(get('S1 วันหยุด กลับคลัง').rec).toMatchObject({ arr_at: '06:30', ret_at: '06:30', flags: ['holiday'], ret_acc: 100000 });
    expect(get('A เพิ่มแทนวันหยุด').rec).toMatchObject({ flags: ['boss', 'holiday'], src: 'boss', review: 'done' });
    expect(get('A ยก')).toEqual({ added: 3, skipped: 2 });   // วันซ้ำในชุด + วันที่มีอยู่แล้ว = ข้าม
    expect(get('A อ่านหลังกู้เท่าเดิม')).toBe(true);
    expect(get('A ตั้งค่า')).toMatchObject({ rm_arr: '07:30', rm_ret: '09:30', rm_none: '08:00', rm_hr: '09:00' });   // ค่าเริ่ม
    for (const k of ['A เวลาเตือนผิดรูป', 'A เวลาเตือนเป็นตัวเลข', 'A เวลาเตือน 24:00']) expect(get(k), k).toBe('ERR เวลาเตือนต้องเป็นแบบ 07:30 (ว่าง = ไม่เตือน)');
    expect(get('A เวลาเตือน null')).toMatch(/^ERR ค่าตั้งค่าไม่ถูกต้อง/);
    expect(get('A เวลาเตือน')).toMatchObject({ rm_arr: '07:15', rm_ret: '', rm_none: '08:10', rm_hr: '10:00' });
    expect(get('A เวลาเตือนหลังกู้ไฟล์รุ่นก่อน')).toEqual(['07:40', '09:20', '08:10', '10:00']);
    expect(get('A เวลาเตือนหลังกู้')).toEqual(['07:15', '', '08:10', '10:00']);
  }, 60000);
});
