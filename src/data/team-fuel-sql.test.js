// ลงเวลาเติมน้ำมัน (team_v12_fuel) บน Postgres จริง (PGlite) — กติกาเดียวกับแอปเติมน้ำมันเดิม (Apps Script)
// น้องกดถึงปั๊ม / กลับคลัง · คนสำรองไปแทน · เกินเวลาต้องมีเหตุผล · คนตรวจแก้แบบมีเหตุผล · สิทธิ์อ่าน · หน้า HR · สำรอง / กู้
// เวลา "ตอนนี้" ตั้งเองได้ (แทน fuel_now ด้วยค่าจาก set_config) · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg, SQL } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), VIEW = U(3), A = U(4), B = U(5), C = U(6), D = U(7), OUT = U(8);
const EA = 'นายเอ สมมติ', EB = 'นายบี สมมติ', EC = 'นายซี สมมติ', ED = 'นายดี สมมติ';
const ST = [13.7, 100.5];     // ปั๊มสมมติ
const WH = [13.72, 100.52];   // คลังสมมติ (ห่างจากปั๊มราว 3 กม.)
const NOW_FN = `create or replace function public.fuel_now() returns timestamp language sql stable set search_path = public as
  $$ select coalesce(nullif(current_setting('fuel.now', true), ''), '2026-12-22 06:30')::timestamp $$`;

let db, as;
const at = (ts) => db.query("select set_config('fuel.now', $1, false)", [ts]);
async function rpc(who, name, args = {}) {
  await as(who);
  const keys = Object.keys(args);
  const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`;
  const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
  return (await db.query(sql, vals)).rows[0].r;
}
async function fail(...a) { try { await rpc(...a); } catch (e) { return e.message; } return null; }
const gps = (p, acc = 15) => ({ p_lat: p ? p[0] : null, p_lng: p ? p[1] : null, p_acc: p ? acc : null });
const arrive = (who, p, sub = null, why = null) => rpc(who, 'fuel_arrive', { ...gps(p), p_sub: sub, p_why: why });
const back = (who, p, why = null) => rpc(who, 'fuel_return', { ...gps(p), p_why: why });
const load = (who, f = '2026-11-01', t = '2026-12-31') => rpc(who, 'fuel_load', { p_from: f, p_to: t });
const rec = (l, day, emp) => l.recs.find((r) => r.day === day && r.emp === emp);

beforeAll(async () => {
  const pg = await teamPg([[HEAD, 'h@t.test'], [LEAD, 'l@t.test'], [VIEW, 'v@t.test'], [A, 'a@t.test'], [B, 'b@t.test'],
    [C, 'c@t.test'], [D, 'd@t.test'], [OUT, 'o@t.test']]);
  db = pg.db; as = pg.as;
  await as('owner');
  for (const [uid, email, name, role, emp] of [
    [HEAD, 'h@t.test', 'หัวหน้า ก', 'head', null], [LEAD, 'l@t.test', 'หัวหน้ากะ ข', 'lead', null],
    [VIEW, 'v@t.test', 'หัวหน้า Transport', 'viewer', null], [A, 'a@t.test', 'เอ', 'staff', EA], [B, 'b@t.test', 'บี', 'staff', EB],
    [C, 'c@t.test', 'ซี', 'staff', EC], [D, 'd@t.test', 'ดี', 'staff', ED]]) {
    await db.query('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)',
      [uid, email, name, role, 'เทสต์', emp]);
  }
  await db.query("insert into public.team_kv (k, v, rev) values ('roster/employees', $1, nextval('public.team_rev')), ('roster/holidays', $2, nextval('public.team_rev'))",
    [JSON.stringify([EA, EB, EC, ED].map((name, i) => ({ name, nick: ['เอ', 'บี', 'ซี', 'ดี'][i] }))),
      JSON.stringify([{ date: '2026-12-31', name: 'วันสิ้นปี' }])]);
  await db.exec(NOW_FN);
}, 60000);   // สร้างฐานใหม่ช้าเมื่อรันพร้อมไฟล์ฐานข้อมูลอื่น

describe('ตั้งค่าและรายชื่อ (หัวหน้า)', () => {
  it('ยังไม่อยู่ในรายชื่อคนเติมน้ำมัน กดไม่ได้', async () => {
    await at('2026-12-22 06:40');
    expect(await fail(A, 'fuel_arrive', { ...gps(ST), p_sub: null, p_why: null })).toMatch('ไม่ได้อยู่ในรายชื่อคนเติมน้ำมัน');
  });

  it('ตั้งค่าได้เฉพาะหัวหน้า · ค่าผิดไม่บันทึก', async () => {
    expect(await fail(LEAD, 'fuel_cfg_save', { p: { station: 'x' } })).toBe('เฉพาะหัวหน้า');
    expect(await fail(VIEW, 'fuel_cfg_save', { p: { station: 'x' } })).toBe('เฉพาะหัวหน้า');
    const c = await rpc(HEAD, 'fuel_cfg_save', { p: { station: ' ปั๊มสมมติ ', st_lat: ST[0], st_lng: ST[1], wh_lat: WH[0], wh_lng: WH[1],
      head_ob: 'หัวหน้า ก', head_tp: 'หัวหน้า Transport', company: 'บริษัทสมมติ' } });
    expect(c).toMatchObject({ station: 'ปั๊มสมมติ', st_lat: 13.7, radius: 300, open_at: '06:00', late_at: '08:00', back_at: '10:00',
      end_day: 20, due_day: 22, due_at: '12:00', due_shift: 'next', rate: null, by: 'หัวหน้า ก' });
    expect(await fail(HEAD, 'fuel_cfg_save', { p: { late_at: '8 โมง' } })).toMatch('เวลาต้องเป็นแบบ');
    expect(await fail(HEAD, 'fuel_cfg_save', { p: { st_lat: null } })).toMatch('พิกัดต้องมีทั้ง');
    expect(await fail(HEAD, 'fuel_cfg_save', { p: { radius: 5 } })).toMatch('ค่าตั้งค่าไม่ถูกต้อง');
    expect(await fail(HEAD, 'fuel_cfg_save', { p: { rate: 'ห้าสิบ' } })).toMatch('ค่าตั้งค่าไม่ถูกต้อง');
    expect(await fail(HEAD, 'fuel_cfg_save', { p: { open_at: '09:00' } })).toMatch('ไม่ก่อนเวลาเริ่มกด');
    expect((await rpc(HEAD, 'fuel_cfg_save', { p: { rate: 60 } })).rate).toBe(60);
    expect((await rpc(HEAD, 'fuel_cfg_save', { p: { rate: null } })).rate).toBe(null);
    await as('owner');
    const log = (await db.query("select field, old, new from public.fuel_log where act = 'cfg' order by id")).rows;
    expect(log.map((l) => l.field)).toEqual(['station', 'st_lat', 'st_lng', 'wh_lat', 'wh_lng', 'company', 'head_ob', 'head_tp', 'rate', 'rate']);
    expect(log[8]).toMatchObject({ old: '', new: '60.00' });
  });

  it('รายชื่อคนเติม: ชื่อต้องอยู่ในตารางกะ ไม่ซ้ำ บอกประจำ / สำรอง', async () => {
    const P = (emp, kind, x = {}) => ({ emp, kind, ...x });
    expect(await fail(LEAD, 'fuel_people_save', { p_list: [P(EA, 'main')] })).toBe('เฉพาะหัวหน้า');
    expect(await fail(HEAD, 'fuel_people_save', { p_list: [P('คนนอกตาราง', 'main')] })).toMatch('ไม่พบชื่อ คนนอกตาราง ในตารางกะ');
    expect(await fail(HEAD, 'fuel_people_save', { p_list: [P(EA, 'main'), P(EA, 'spare')] })).toMatch('ซ้ำในรายชื่อ');
    expect(await fail(HEAD, 'fuel_people_save', { p_list: [P(EA, 'boss')] })).toMatch('เป็นคนประจำหรือคนสำรอง');
    const list = await rpc(HEAD, 'fuel_people_save', { p_list: [
      P(EA, 'main', { fname: 'นายเอ สมมติ', code: '0012', pos: 'พนักงานคลัง' }), P(EB, 'main', { code: '0013' }), P(EC, 'spare')] });
    expect(list.map((p) => [p.emp, p.kind, p.sort, p.active])).toEqual([[EA, 'main', 1, true], [EB, 'main', 2, true], [EC, 'spare', 3, true]]);
  });
});

describe('น้องกดถึงปั๊ม / กลับถึงคลัง', () => {
  it('ก่อนเวลาเปิดกดไม่ได้ · กดได้วันละครั้ง · เวลาจากเซิร์ฟเวอร์', async () => {
    await at('2026-12-22 05:59');
    expect(await fail(A, 'fuel_arrive', { ...gps(ST), p_sub: null, p_why: null })).toBe('ยังไม่ถึงเวลา เปิดให้กดเวลา 06:00 น.');
    await at('2026-12-22 06:42:31');
    const r = (await arrive(A, ST)).rec;
    expect(r).toMatchObject({ day: '2026-12-22', emp: EA, sub: null, arr_at: '06:42', ret_at: null, arr_dist: 0, arr_acc: 15,
      flags: [], review: 'none', counted: true, src: 'app', by: 'เอ' });
    expect(r.uid).toBeUndefined();
    await at('2026-12-22 06:50');
    expect(await fail(A, 'fuel_arrive', { ...gps(ST), p_sub: null, p_why: null })).toBe('วันนี้บันทึกถึงปั๊มไปแล้ว เวลา 06:42 น.');
    expect(await fail(D, 'fuel_arrive', { ...gps(ST), p_sub: null, p_why: null })).toMatch('ไม่ได้อยู่ในรายชื่อ');
    expect(await fail(OUT, 'fuel_arrive', { ...gps(ST), p_sub: null, p_why: null })).toMatch('ไม่ได้อยู่ในรายชื่อ');
  });

  it('คนสำรองต้องเลือกน้องประจำที่ไปแทน · เกินเวลาต้องมีเหตุผล', async () => {
    await at('2026-12-22 08:15');
    expect(await arrive(C, ST)).toEqual({ need: 'sub' });
    expect(await arrive(C, ST, ED)).toEqual({ need: 'sub' });          // ไม่ได้อยู่ในรายชื่อ
    expect(await arrive(C, ST, EC)).toEqual({ need: 'sub' });          // ตัวเอง
    expect(await arrive(C, ST, EA)).toEqual({ need: 'why', after: '08:00' });
    expect(await arrive(C, ST, EA, '   ')).toEqual({ need: 'why', after: '08:00' });
    const r = (await arrive(C, ST, EA, 'รถติดหน้าปั๊ม')).rec;
    expect(r).toMatchObject({ emp: EC, sub: EA, arr_at: '08:15', flags: ['late_arr'], arr_why: 'รถติดหน้าปั๊ม', review: 'wait' });
  });

  it('ไม่มีตำแหน่ง / นอกพื้นที่ = ติดป้ายรอตรวจ', async () => {
    await at('2026-12-22 07:00');
    expect((await arrive(B, null)).rec).toMatchObject({ flags: ['nogps_st'], review: 'wait', arr_lat: null, arr_dist: null });
    await at('2026-12-23 07:05');
    const r = (await arrive(B, WH)).rec;
    expect(r.flags).toEqual(['out_st']);
    expect(r.arr_dist).toBeGreaterThan(2500);
  });

  it('กลับถึงคลัง: ต้องกดถึงปั๊มก่อน · ครั้งเดียว · เกินเวลาต้องมีเหตุผล', async () => {
    await at('2026-12-22 09:40');
    expect((await back(A, WH)).rec).toMatchObject({ ret_at: '09:40', ret_dist: 0, flags: [], review: 'none' });
    expect(await fail(A, 'fuel_return', { ...gps(WH), p_why: null })).toBe('วันนี้บันทึกกลับถึงคลังไปแล้ว เวลา 09:40 น.');
    expect(await fail(D, 'fuel_return', { ...gps(WH), p_why: null })).toMatch('ไม่ได้อยู่ในรายชื่อ');
    await at('2026-12-22 10:20');
    expect(await back(C, ST)).toEqual({ need: 'why', after: '10:00' });
    const r = (await back(C, ST, 'รอเติมรถคันสุดท้าย')).rec;
    expect(r).toMatchObject({ ret_at: '10:20', flags: ['late_arr', 'late_ret', 'out_wh'], ret_why: 'รอเติมรถคันสุดท้าย', review: 'wait' });
    await at('2026-12-24 07:00');
    expect(await fail(B, 'fuel_return', { ...gps(WH), p_why: null })).toMatch('ยังไม่ได้กด "ถึงปั๊มแล้ว"');
  });

  it('วันหยุดในตารางกะ = ติดป้ายวันหยุด', async () => {
    await at('2026-12-31 06:30');
    expect((await arrive(A, ST)).rec).toMatchObject({ flags: ['holiday'], review: 'wait' });
  });
});

describe('ใครเห็นอะไร', () => {
  it('พนักงานเห็นแค่ของตัวเอง กับวันที่มีคนไปแทนตัวเอง', async () => {
    const a = await load(A);
    expect(a.now).toBe('2026-12-31 06:30:00');
    expect(a.me).toMatchObject({ role: 'staff', emp: EA, boss: false, fuel: { emp: EA, kind: 'main', code: '0012' } });
    // เรียงตามวัน แล้วตามรหัสตัวอักษรของชื่อ (collate "C" — เหมือนกันทุกฐาน) · หน้าเว็บเรียงใหม่ตามลำดับในรายชื่อเอง
    expect(a.recs.map((r) => [r.day, r.emp])).toEqual([['2026-12-22', EC], ['2026-12-22', EA], ['2026-12-31', EA]]);
    expect(Object.keys(a.people[1]).sort()).toEqual(['active', 'emp', 'kind', 'sort']);   // ไม่เห็นรหัส / ตำแหน่งคนอื่น
    expect(a.boss).toEqual([]);
    expect(a.holidays).toEqual([{ date: '2026-12-31', name: 'วันสิ้นปี' }]);
    expect((await load(B)).recs.map((r) => r.day)).toEqual(['2026-12-22', '2026-12-23']);
    const d = await load(D);
    expect(d.recs).toEqual([]);
    expect(d.me.fuel).toBe(null);
    const l = await load(LEAD);
    expect(l.recs.length).toBe(5);
    expect(l.people[0].code).toBe('0012');
    expect(await fail(OUT, 'fuel_load', { p_from: '2026-12-01', p_to: '2026-12-31' })).toBe('ไม่มีสิทธิ์ดูข้อมูล');
    expect(await fail(LEAD, 'fuel_load', { p_from: '2025-01-01', p_to: '2026-12-31' })).toMatch('ไม่เกิน 400 วัน');
  });

  it('อ่านตารางตรง ๆ ก็ได้ตามสิทธิ์เดียวกัน · คนนอกอ่านไม่ได้ · เขียนตรงไม่ได้', async () => {
    await as(A);
    expect((await db.query('select emp from public.fuel_rec')).rows.length).toBe(3);
    await as(OUT);
    expect((await db.query('select emp from public.fuel_rec')).rows.length).toBe(0);
    expect((await db.query('select emp from public.fuel_people')).rows.length).toBe(0);
    await as(LEAD);
    expect((await db.query('select emp from public.fuel_rec')).rows.length).toBe(5);
    await expect(db.query("update public.fuel_rec set counted = false")).rejects.toThrow();
    await as('anon');
    await expect(db.query('select * from public.fuel_rec')).rejects.toThrow();
    await expect(db.query("select public.fuel_arrive(1, 1, 1, null, null)")).rejects.toThrow();
  });
});

describe('คนตรวจ: แก้ / เพิ่มแทน / นับวัน / ตรวจแล้ว', () => {
  it('หัวหน้าเพิ่มคนตรวจได้แค่หัวหน้ากะ / คนดู', async () => {
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2026-12-22', emp: EA, arr: '06:40' }, p_why: 'x' })).toBe('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
    expect(await fail(LEAD, 'fuel_boss_save', { p_users: [VIEW] })).toBe('เฉพาะหัวหน้า');
    expect(await fail(HEAD, 'fuel_boss_save', { p_users: [A] })).toBe('พนักงานเป็นคนตรวจไม่ได้');
    expect(await fail(HEAD, 'fuel_boss_save', { p_users: [HEAD] })).toMatch('เป็นหัวหน้า ตรวจได้อยู่แล้ว');
    expect(await rpc(HEAD, 'fuel_boss_save', { p_users: [VIEW, VIEW] })).toEqual([VIEW]);
    expect((await load(VIEW)).me.boss).toBe(true);
    expect((await load(HEAD)).boss).toEqual([{ user_id: VIEW, name: 'หัวหน้า Transport', role: 'viewer' }]);
  });

  it('แก้เวลาต้องมีเหตุผล · ลงประวัติ · ติดป้ายหัวหน้าแก้', async () => {
    const p = { day: '2026-12-22', emp: EA, arr: '06:40', ret: '09:40' };
    expect(await fail(VIEW, 'fuel_save', { p, p_why: ' ' })).toBe('ต้องใส่เหตุผล');
    expect(await fail(LEAD, 'fuel_save', { p, p_why: 'x' })).toBe('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
    expect(await fail(VIEW, 'fuel_save', { p: { ...p, arr: '25:00' }, p_why: 'x' })).toBe('เวลาถึงปั๊มไม่ถูกต้อง — ใส่แบบ 06:45');
    expect(await fail(VIEW, 'fuel_save', { p: { ...p, ret: '06:30' }, p_why: 'x' })).toBe('เวลากลับถึงคลังต้องหลังเวลาถึงปั๊ม');
    expect(await fail(VIEW, 'fuel_save', { p: { ...p, arr: '06:42' }, p_why: 'x' })).toBe('ไม่มีอะไรเปลี่ยน');
    expect(await fail(VIEW, 'fuel_save', { p: { ...p, day: '2026-12-21' }, p_why: 'x' })).toBe('ไม่พบรายการนี้ ให้กดโหลดใหม่');
    const r = (await rpc(VIEW, 'fuel_save', { p, p_why: 'น้องกดช้า เทียบสลิปแล้ว' })).rec;
    expect(r).toMatchObject({ arr_at: '06:40', ret_at: '09:40', flags: ['edited'], review: 'done', ed_by: 'หัวหน้า Transport' });
    const c = (await rpc(VIEW, 'fuel_save', { p: { day: '2026-12-22', emp: EC, arr: '08:15', ret: '10:05', sub: EB }, p_why: 'ไปแทนบี' })).rec;
    expect(c).toMatchObject({ sub: EB, ret_at: '10:05', flags: ['late_arr', 'late_ret', 'out_wh', 'edited'], review: 'done' });
  });

  it('เพิ่มแทน: ไม่ซ้ำ ไม่ล่วงหน้า คนสำรองต้องมีคนที่ไปแทน', async () => {
    const r = (await rpc(VIEW, 'fuel_save', { p: { day: '2026-12-20', emp: EB, arr: '6.55', ret: '0930', add: true }, p_why: 'มือถือเสีย' })).rec;
    expect(r).toMatchObject({ arr_at: '06:55', ret_at: '09:30', flags: ['boss'], src: 'boss', review: 'done', by: 'หัวหน้า Transport' });
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2026-12-20', emp: EB, arr: '07:00', add: true }, p_why: 'x' })).toMatch('มีรายการอยู่แล้ว');
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2027-01-02', emp: EB, arr: '07:00', add: true }, p_why: 'x' })).toBe('บันทึกล่วงหน้าไม่ได้');
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2026-12-19', emp: EC, arr: '07:00', add: true }, p_why: 'x' })).toBe('คนสำรองต้องระบุว่าไปแทนใคร');
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2026-12-19', emp: EA, arr: '07:00', sub: EB, add: true }, p_why: 'x' })).toBe('ระบุ "ไปแทน" ได้เฉพาะคนสำรอง');
    expect(await fail(VIEW, 'fuel_save', { p: { day: '2026-12-19', emp: ED, arr: '07:00', add: true }, p_why: 'x' })).toBe('เลือกคนที่ไปเติมน้ำมัน');
    await at('2026-12-31 06:31');
    expect((await rpc(HEAD, 'fuel_save', { p: { day: '2026-12-31', emp: EB, arr: '06:31', add: true }, p_why: 'ไปสองคน' })).rec.flags).toEqual(['boss', 'holiday']);
  });

  it('ไม่นับวัน / นับกลับ ต้องมีเหตุผลทั้งสองทาง', async () => {
    expect(await fail(VIEW, 'fuel_count', { p_day: '2026-12-22', p_emp: EC, p_counted: false, p_why: '' })).toBe('ต้องใส่เหตุผล');
    const r = (await rpc(VIEW, 'fuel_count', { p_day: '2026-12-22', p_emp: EC, p_counted: false, p_why: 'บีไปเองด้วย นับซ้ำ' })).rec;
    expect(r).toMatchObject({ counted: false, nc_why: 'บีไปเองด้วย นับซ้ำ', review: 'done' });
    expect(await fail(VIEW, 'fuel_count', { p_day: '2026-12-22', p_emp: EC, p_counted: false, p_why: 'x' })).toBe('รายการนี้ไม่นับอยู่แล้ว');
    expect(await fail(LEAD, 'fuel_count', { p_day: '2026-12-22', p_emp: EC, p_counted: true, p_why: 'x' })).toBe('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
  });

  it('ตรวจแล้วทีละหลายรายการ — นับเฉพาะที่รอตรวจ', async () => {
    const n = await rpc(VIEW, 'fuel_review', { p_keys: [{ day: '2026-12-22', emp: EB }, { day: '2026-12-23', emp: EB }, { day: '2026-12-22', emp: EA }] });
    expect(n).toEqual({ n: 2 });
    expect(await fail(VIEW, 'fuel_review', { p_keys: [] })).toBe('ไม่ได้เลือกรายการ');
    const l = await load(LEAD);
    expect(l.recs.filter((r) => r.review === 'wait').map((r) => [r.day, r.emp])).toEqual([['2026-12-31', EA]]);
  });

  it('สุ่มเทียบสลิป: คนตรวจติ๊กตรง / ไม่ตรง / ล้าง · ลงประวัติ · กดซ้ำค่าเดิมไม่ลงซ้ำ', async () => {
    const k = { p_day: '2026-12-22', p_emp: EA };
    expect(await fail(LEAD, 'fuel_spot', { ...k, p_res: 'ok' })).toBe('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
    expect(await fail(VIEW, 'fuel_spot', { ...k, p_res: 'yes' })).toBe('ผลเทียบสลิปไม่ถูกต้อง');
    expect(await fail(VIEW, 'fuel_spot', { ...k, p_day: '2026-12-01', p_res: 'ok' })).toBe('ไม่พบรายการนี้ ให้กดโหลดใหม่');
    expect((await rpc(VIEW, 'fuel_spot', { ...k, p_res: 'diff' })).rec.spot).toBe('diff');
    expect((await rpc(VIEW, 'fuel_spot', { ...k, p_res: 'ok' })).rec.spot).toBe('ok');
    expect((await rpc(VIEW, 'fuel_spot', { ...k, p_res: 'ok' })).rec.spot).toBe('ok');
    expect((await rpc(HEAD, 'fuel_spot', { ...k, p_res: '' })).rec.spot).toBe(null);
    await rpc(HEAD, 'fuel_spot', { ...k, p_res: 'ok' });
    await as('owner');
    const log = (await db.query("select old, new from public.fuel_log where act = 'spot' order by id")).rows;
    expect(log).toEqual([{ old: '', new: 'ไม่ตรงสลิป' }, { old: 'ไม่ตรงสลิป', new: 'ตรงสลิป' }, { old: 'ตรงสลิป', new: '' }, { old: '', new: 'ตรงสลิป' }]);
  });

  it('ประวัติการแก้: คนตรวจเห็น หัวหน้ากะไม่เห็น', async () => {
    const log = await rpc(VIEW, 'fuel_log_list', { p_from: '2020-01-01', p_to: '2030-12-31' });
    const acts = log.filter((l) => l.day).map((l) => [l.act, l.field, l.emp, l.old, l.new]);
    expect(acts).toContainEqual(['edit', 'arr', EA, '06:42', '06:40']);
    expect(acts).toContainEqual(['edit', 'sub', EC, EA, EB]);
    expect(acts).toContainEqual(['add', '', EB, '', '06:55–09:30']);
    expect(acts).toContainEqual(['nocount', 'counted', EC, 'นับ', 'ไม่นับ']);
    expect(acts.filter((a) => a[0] === 'review').length).toBe(2);
    expect(log[0].uid).toBeUndefined();
    expect(await fail(LEAD, 'fuel_log_list', { p_from: '2020-01-01', p_to: '2030-12-31' })).toBe('เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน');
    await as(LEAD);
    expect((await db.query('select id from public.fuel_log')).rows.length).toBe(0);
    await as(VIEW);
    expect((await db.query('select id from public.fuel_log')).rows.length).toBe(log.length);
  });

  it('คนที่มีรายการแล้วลบจากรายชื่อไม่ได้ — ปิดใช้งานแทน แล้วกดไม่ได้อีก', async () => {
    expect(await fail(HEAD, 'fuel_people_save', { p_list: [{ emp: EA, kind: 'main' }, { emp: EB, kind: 'main' }] }))
      .toBe(`มีรายการเติมน้ำมันของ ${EC} แล้ว — ปิดใช้งานแทนการลบ`);
    await rpc(HEAD, 'fuel_people_save', { p_list: [{ emp: EA, kind: 'main', fname: 'นายเอ สมมติ', code: '0012', pos: 'พนักงานคลัง' },
      { emp: EB, kind: 'main', code: '0013' }, { emp: EC, kind: 'spare', active: false }] });
    await at('2027-01-04 06:30');
    expect(await fail(C, 'fuel_arrive', { ...gps(ST), p_sub: EA, p_why: null })).toMatch('ไม่ได้อยู่ในรายชื่อ');
  });
});

describe('HR · ยกข้อมูลเดิม · สำรอง / กู้', () => {
  it('หน้า HR ใช้รหัส HR เดิม · ได้แค่วันที่นับ ไม่มีพิกัด', async () => {
    const args = { p_token: 'hr-pass-123', p_from: '2026-11-21', p_to: '2026-12-20' };
    expect(await fail('anon', 'fuel_share_hr', args)).toMatch('ยังไม่ได้เปิดหน้า HR');
    await rpc(HEAD, 'team_set_share', { p_kind: 'hr', p_token: 'hr-pass-123' });
    expect(await fail('anon', 'fuel_share_hr', { ...args, p_token: 'ผิด' })).toBe('รหัส HR ไม่ถูกต้อง');
    const h = await rpc('anon', 'fuel_share_hr', { ...args, p_to: '2026-12-31' });
    expect(h.recs.map((r) => [r.day, r.emp])).toEqual([['2026-12-20', EB], ['2026-12-22', EB], ['2026-12-22', EA],
      ['2026-12-23', EB], ['2026-12-31', EB], ['2026-12-31', EA]]);
    expect(Object.keys(h.recs[0]).sort()).toEqual(['arr_at', 'arr_why', 'day', 'emp', 'flags', 'ret_at', 'ret_why', 'sub']);
    expect(rec(h, '2026-12-22', EB).flags).toEqual([]);                    // ไม่มีตำแหน่ง → HR ไม่เห็น
    expect(rec(h, '2026-12-22', EA).flags).toEqual(['edited']);
    expect(h.people.find((p) => p.emp === EA)).toMatchObject({ fname: 'นายเอ สมมติ', code: '0012', pos: 'พนักงานคลัง' });
    expect(h.cfg).toMatchObject({ station: 'ปั๊มสมมติ', head_tp: 'หัวหน้า Transport', due_day: 22 });
    expect(h.cfg.st_lat).toBeUndefined();
  });

  it('ยกจากชีตเดิม: ผิดแถวเดียวไม่ยกสักแถว · วันที่มีแล้วข้าม', async () => {
    await at('2026-12-31 07:00');
    const rows = [{ day: '2026-11-25', emp: EA, arr: '06:50', ret: '09:45', flags: ['late_ret', 'แปลก'], ret_why: 'รถเสีย', review: 'done' },
      { day: '2026-12-22', emp: EA, arr: '06:42' }, { day: '2026-11-26', emp: EC, arr: '06:55', sub: EB, counted: false, nc_why: 'ซ้ำ' }];
    expect(await fail(HEAD, 'fuel_import', { p_rows: [...rows, { day: '2026-11-27', emp: ED, arr: '07:00' }] })).toMatch('แถว 4 ไม่พบ');
    expect(await fail(HEAD, 'fuel_import', { p_rows: [{ day: '2026-11-27', emp: EA, arr: '7 โมง' }] })).toMatch('เวลาถึงปั๊มในแถว 1 ไม่ถูกต้อง');
    expect(await fail(VIEW, 'fuel_import', { p_rows: rows })).toBe('เฉพาะหัวหน้า');
    expect(await rpc(HEAD, 'fuel_import', { p_rows: rows })).toEqual({ added: 2, skipped: 1 });
    const l = await load(LEAD);
    expect(rec(l, '2026-11-25', EA)).toMatchObject({ flags: ['late_ret'], ret_why: 'รถเสีย', src: 'import', review: 'done' });
    expect(rec(l, '2026-11-26', EC)).toMatchObject({ sub: EB, counted: false, nc_why: 'ซ้ำ' });
  });

  it('สำรองทุกคืนได้ก้อนเติมน้ำมันด้วย · กู้จากไฟล์ได้ของเดิมครบ', async () => {
    await rpc(HEAD, 'team_set_share', { p_kind: 'backup', p_token: 'b'.repeat(32) });
    const bk = await rpc('anon', 'team_backup', { p_token: 'b'.repeat(32) });
    const keys = bk.rows.map((r) => r.k).filter((k) => k.startsWith('fuel/'));
    expect(keys[0]).toBe('fuel/cfg');
    expect(keys).toEqual(expect.arrayContaining(['fuel/people', 'fuel/rec/2026-11', 'fuel/rec/2026-12']));
    expect(keys.some((k) => /^fuel\/log\/\d{4}-\d\d$/.test(k))).toBe(true);
    expect(JSON.stringify(bk.rows)).not.toContain('"uid"');
    const ex = await rpc(HEAD, 'fuel_export');
    expect(ex.map((r) => r.k)).toEqual(keys);
    expect(await fail(LEAD, 'fuel_export')).toBe('เฉพาะหัวหน้า');
    const before = await load(LEAD);
    await as('owner');
    await db.exec('delete from public.fuel_rec; delete from public.fuel_log; delete from public.fuel_people');
    expect(await fail(HEAD, 'fuel_restore', { p_rows: [{ k: 'roster/employees', v: [] }] })).toBe('ไฟล์นี้ไม่มีข้อมูลเติมน้ำมัน');
    const got = await rpc(HEAD, 'fuel_restore', { p_rows: ex });
    expect(got.recs).toBe(before.recs.length);
    const after = await load(LEAD);
    expect(after.recs).toEqual(before.recs);
    expect(after.people).toEqual(before.people);
    expect(after.cfg).toEqual(before.cfg);
    const log = await rpc(HEAD, 'fuel_log_list', { p_from: '2020-01-01', p_to: '2030-12-31' });
    expect(log[0]).toMatchObject({ act: 'restore', new: `${before.recs.length} รายการ` });
    expect(log[0].id).toBeGreaterThan(log[1].id);
  });

  it('วางไฟล์ SQL ซ้ำไม่เสียข้อมูล', async () => {
    const before = await load(LEAD);
    await as('owner');
    await db.exec(SQL);
    await db.exec(NOW_FN);
    expect((await load(LEAD)).recs).toEqual(before.recs);
    expect((await load(LEAD)).cfg).toEqual(before.cfg);
  });
});
