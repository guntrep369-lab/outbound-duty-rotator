// เช็คอินเข้ากะ + เตือนบนมือถือ (team_v11_checkin) บน Postgres จริง (PGlite)
// เช็คอินของตัวเอง · ตั้งค่า · แผนกะ · คิวเตือนตามเวลา · เครื่องที่รับเตือน · สิทธิ์
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), TON = U(3), MALI = U(4), VIEW = U(5), BOY = U(6);
const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const at = (day, hm) => day + 'T' + hm + ':00+07:00';
// คลังสมมติ กับจุดที่ห่างราว 2.4 กม.
const WH = { lat: 13.7, lng: 100.6 }, FAR = { lat: 13.7216, lng: 100.6 };
const sub = (n) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/dev' + n, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), label: 'Android' });
let t;
const one = async (sql, args) => (await t.q(sql, args))[0];

beforeAll(async () => {
  t = await teamPg([[HEAD, 'head@team.test'], [LEAD, 'lead@team.test'], [TON, 'ton@team.test'], [MALI, 'mali@team.test'], [VIEW, 'view@team.test'], [BOY, 'boy@team.test']]);
  await t.db.exec(await import('node:fs').then((fs) => fs.readFileSync(new URL('../../supabase/team.sql', import.meta.url), 'utf8')));   // วางซ้ำได้
  await t.as(HEAD);
  await t.q("select public.team_claim_first_head('หัวหน้า')");
  await t.q('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/employees', base: 0,
    v: [{ name: 'สมชาย ใจดี', nick: 'ต้น' }, { name: 'มะลิ ทองดี' }, { name: 'ฝน ใจงาม', nick: 'ฝน' }, { name: 'บอย' }] }])]);
  for (const [id, nm] of [[LEAD, 'ฝน'], [TON, 'ต้น'], [MALI, 'มะลิ'], [VIEW, 'ดู'], [BOY, 'บอย']]) { await t.as(id); await t.q('select public.team_request($1)', [nm]); }
  await t.as(HEAD);
  await t.q('select public.team_approve($1, $2, $3)', [LEAD, 'lead', 'ฝน ใจงาม']);
  await t.q('select public.team_approve($1, $2, $3)', [TON, 'staff', 'สมชาย ใจดี']);
  await t.q('select public.team_approve($1, $2, $3)', [MALI, 'staff', 'มะลิ ทองดี']);
  await t.q('select public.team_approve($1, $2, $3)', [BOY, 'staff', 'บอย']);
  await t.q('select public.team_approve($1, $2)', [VIEW, 'viewer']);
}, 60000);

describe('เช็คอินเข้ากะ', () => {
  it('คนนอก / ไม่ล็อกอิน เรียกไม่ได้สักตัว · ตัวช่วยใน team_private ไม่มีใครเรียกผ่านเว็บได้', async () => {
    const rows = await t.q(`select p.proname f, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'team_ci%' or p.proname like 'team_checkin%' or p.proname like 'team_plan%' or p.proname like 'team_push%') order by 1`);
    expect(rows.map((r) => r.f)).toEqual(['team_checkin_del', 'team_checkin_do', 'team_ci_cfg_set', 'team_ci_load', 'team_plan_set',
      'team_push_delete', 'team_push_key', 'team_push_save', 'team_push_status', 'team_push_test', 'team_push_who']);
    expect(rows.filter((r) => r.anon)).toEqual([]);
    expect(rows.filter((r) => !r.auth)).toEqual([]);
    const priv = await t.q(`select p.proname f from pg_proc p where p.pronamespace = 'team_private'::regnamespace
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(priv).toEqual([]);
    await t.as(TON);
    expect(await t.err('select team_private.tick()')).toMatch(/permission denied/);
    expect(await t.err('select * from team_private.push_config')).toMatch(/permission denied/);
    expect(await t.err('select * from public.team_push_subs')).toMatch(/permission denied/);
    expect(await t.err('select * from public.team_push_outbox')).toMatch(/permission denied/);
    await t.as('anon');
    expect(await t.err('select public.team_ci_load($1, $2)', [TODAY, TODAY])).toMatch(/permission denied/);
    expect(await t.err('select * from public.team_checkin')).toMatch(/permission denied/);
  });

  it('ยังไม่ตั้งคลัง: เช็คอินได้ ไม่มีระยะ · เวลาเป็นของฐานข้อมูล · ชื่อคนกด = ชื่อบัญชี', async () => {
    await t.as(TON);
    const r = (await one('select public.team_checkin_do($1::jsonb) r', [JSON.stringify({ day: TODAY, shift: 'morning', lat: WH.lat, lng: WH.lng, acc: 12 })])).r;
    expect(r).toMatchObject({ day: TODAY, shift: 'morning', emp: 'สมชาย ใจดี', dist_m: null, acc_m: null, why: '', note: '', by: 'ต้น' });
    expect(r.user_id).toBeUndefined();
    expect(Math.abs(Date.parse(r.at) - Date.now())).toBeLessThan(60000);
    expect(await t.err('select * from public.team_checkin_do($1::jsonb)', [JSON.stringify({ day: TODAY, shift: 'morning' })])).toBeNull();
  });

  it('เช็คอินได้แค่วันนี้ / เมื่อวาน · กะต้องถูก · บัญชีที่ไม่ได้ผูกชื่อในตารางกะเช็คอินไม่ได้ · เขียนตารางตรงไม่ได้', async () => {
    await t.as(MALI);
    for (const day of [addDays(TODAY, -2), addDays(TODAY, 1), '2026-13-40', 'x', null]) {
      expect(await t.err('select public.team_checkin_do($1::jsonb)', [JSON.stringify({ day, shift: 'morning' })])).toMatch(/เฉพาะกะของวันนี้/);
    }
    expect(await t.err('select public.team_checkin_do($1::jsonb)', [JSON.stringify({ day: TODAY, shift: 'night' })])).toMatch(/กะไม่ถูกต้อง/);
    expect(await t.err('select public.team_checkin_do($1::jsonb)', [JSON.stringify({ day: TODAY, shift: 'morning', lat: 200, lng: 1 })])).toMatch(/ตำแหน่งไม่ถูกต้อง/);
    expect(await t.err("insert into public.team_checkin (day, shift, emp) values (current_date, 'morning', 'x')")).toMatch(/permission denied/);
    await t.as(VIEW);
    expect(await t.err('select public.team_checkin_do($1::jsonb)', [JSON.stringify({ day: TODAY, shift: 'morning' })])).toMatch(/ยังไม่ได้ผูกกับชื่อในตารางกะ/);
  });

  it('หัวหน้าตั้งคลังแล้ว: ฐานคิดระยะ (ไม่เก็บพิกัด) · นอกคลังบอกเหตุผล · เช็คอินซ้ำแก้เหตุผลได้ เวลาเดิม', async () => {
    await t.as(LEAD);
    expect(await t.err('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ lat: WH.lat, lng: WH.lng })])).toMatch(/เฉพาะหัวหน้า/);
    await t.as(HEAD);
    const c = (await one('select public.team_ci_cfg_set($1::jsonb) c', [JSON.stringify({ lat: WH.lat, lng: WH.lng, radius_m: 300 })])).c;
    expect(c).toMatchObject({ lat: WH.lat, lng: WH.lng, radius_m: 300, late_min: 5, before_end: 15, lead_after: 15, nock_min: 10, offsite: [], by: 'หัวหน้า' });
    await t.as(MALI);
    const a = (await one('select public.team_checkin_do($1::jsonb) r', [JSON.stringify({ day: TODAY, shift: 'evening', ...FAR, acc: 30 })])).r;
    expect(a.dist_m).toBeGreaterThan(2350);
    expect(a.dist_m).toBeLessThan(2450);
    expect([a.acc_m, a.why]).toEqual([30, '']);
    expect(Object.keys(a)).not.toContain('lat');
    const b = (await one('select public.team_checkin_do($1::jsonb) r', [JSON.stringify({ day: TODAY, shift: 'evening', why: 'fuel', note: ' ปั๊มหน้าคลัง ', lat: WH.lat, lng: WH.lng })])).r;
    expect([b.at, b.dist_m, b.why, b.note]).toEqual([a.at, a.dist_m, 'fuel', 'ปั๊มหน้าคลัง']);
    const x = (await one('select public.team_checkin_do($1::jsonb) r', [JSON.stringify({ day: TODAY, shift: 'evening', why: 'hack' })])).r;
    expect(x.why).toBe('fuel');   // เหตุผลที่ไม่รู้จัก = ไม่แก้
    // ทุกคนในทีมเห็นใครเช็คอินแล้ว (ไม่มี user_id) · ไม่อยู่ในทีม = ไม่ได้อะไร
    await t.as(TON);
    const L = (await one('select public.team_ci_load($1, $2) l', [addDays(TODAY, -1), TODAY])).l;
    expect(L.today).toBe(TODAY);
    expect(L.cfg).toMatchObject({ lat: WH.lat, radius_m: 300 });
    expect(L.rows.map((r) => [r.emp, r.shift, r.why])).toEqual([['สมชาย ใจดี', 'morning', ''], ['มะลิ ทองดี', 'evening', 'fuel']]);
    expect(L.rows.every((r) => !('user_id' in r))).toBe(true);
    expect(await t.err('select public.team_ci_load($1, $2)', [TODAY, addDays(TODAY, 90)])).toMatch(/ช่วงวันไม่ถูกต้อง/);
  });

  it('ตั้งค่า: ตัวเลขผิดบอกช่อง · ส่งเฉพาะช่องที่แก้ · งานนอกคลังไม่ซ้ำ · ล้างตำแหน่งได้', async () => {
    await t.as(HEAD);
    expect(await t.err('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ late_min: 'ห้า' })])).toMatch(/นาทีที่นับว่าสาย ต้องเป็นตัวเลข/);
    expect(await t.err('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ radius_m: 10 })])).toMatch(/ระยะที่นับว่าอยู่ในคลัง ต้องอยู่ระหว่าง 50 ถึง 5000/);
    expect(await t.err('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ lat: 13 })])).toMatch(/ตำแหน่งคลังไม่ถูกต้อง/);
    expect(await t.err('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ offsite: [1] })])).toMatch(/รายชื่องานนอกคลังไม่ถูกต้อง/);
    const c = (await one('select public.team_ci_cfg_set($1::jsonb) c', [JSON.stringify({ late_min: 7.4, offsite: ['บอย', ' บอย ', '', 'มะลิ ทองดี'] })])).c;
    expect([c.late_min, c.radius_m, c.lat, c.offsite]).toEqual([7, 300, WH.lat, ['บอย', 'มะลิ ทองดี']]);
    const d = (await one('select public.team_ci_cfg_set($1::jsonb) c', [JSON.stringify({ lat: null, lng: null })])).c;
    expect([d.lat, d.lng, d.late_min]).toEqual([null, null, 7]);
    await t.q('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ lat: WH.lat, lng: WH.lng, late_min: 5, offsite: [] })]);
  });

  it('หัวหน้าลบเช็คอินที่ผิดได้ · คนอื่นไม่ได้', async () => {
    await t.as(BOY);
    await t.q('select public.team_checkin_do($1::jsonb)', [JSON.stringify({ day: TODAY, shift: 'evening' })]);
    expect(await t.err('select public.team_checkin_del($1, $2, $3)', [TODAY, 'evening', 'บอย'])).toMatch(/เฉพาะหัวหน้า/);
    await t.as(HEAD);
    await t.q('select public.team_checkin_del($1, $2, $3)', [TODAY, 'evening', 'บอย']);
    expect(await t.q('select emp from public.team_checkin where emp = $1', ['บอย'])).toEqual([]);
  });
});

describe('แผนกะ + เตือน', () => {
  const PLAN = [
    { day: TODAY, shift: 'morning', name: 'กะเช้า', start_at: at(TODAY, '07:00'), end_at: at(TODAY, '16:00'), emps: ['สมชาย ใจดี', 'มะลิ ทองดี', 'ฝน ใจงาม', 'OS ไม่มีบัญชี'] },
    { day: TODAY, shift: 'evening', name: 'กะบ่าย', start_at: at(TODAY, '14:00'), end_at: at(TODAY, '23:00'), emps: ['บอย'] },
  ];

  it('แผนกะ: หัวหน้า / หัวหน้ากะส่งได้ พนักงานไม่ได้ · ข้อมูลเพี้ยนไม่บันทึก · ส่งใหม่แทนทั้งวัน', async () => {
    await t.as(TON);
    expect(await t.err('select public.team_plan_set($1::jsonb)', [JSON.stringify(PLAN)])).toMatch(/เฉพาะหัวหน้า/);
    expect(await t.q('select * from public.team_plan')).toEqual([]);   // พนักงานไม่เห็นแผนกะ
    await t.as(LEAD);
    for (const bad of [{ shift: 'night' }, { day: '2026-1-1' }, { end_at: at(TODAY, '06:00') }, { day: addDays(TODAY, 90) }, { emps: 'บอย' }, { start_at: 'เช้า' }]) {
      expect(await t.err('select public.team_plan_set($1::jsonb)', [JSON.stringify([{ ...PLAN[0], ...bad }])])).toMatch(/แผนกะไม่ถูกต้อง/);
    }
    expect((await one('select public.team_plan_set($1::jsonb) n', [JSON.stringify([...PLAN, { ...PLAN[0], day: addDays(TODAY, 1), start_at: at(addDays(TODAY, 1), '07:00'), end_at: at(addDays(TODAY, 1), '16:00') }])])).n).toBe(3);
    expect((await one('select public.team_plan_set($1::jsonb) n', [JSON.stringify(PLAN)])).n).toBe(2);
    expect((await t.q('select day::text d, shift, emps from public.team_plan order by day, start_at')).map((r) => [r.d, r.shift, r.emps.length])).toEqual([
      [TODAY, 'morning', 4], [TODAY, 'evening', 1], [addDays(TODAY, 1), 'morning', 4]]);
  });

  it('เครื่องที่รับเตือน: ข้อมูลเครื่องต้องถูก · เห็นแค่ของตัวเอง · ลบได้แค่ของตัวเอง · หัวหน้าเห็นว่าใครเปิดแล้ว', async () => {
    await t.as(TON);
    expect(await t.err('select public.team_push_save($1::jsonb)', [JSON.stringify({ ...sub(1), endpoint: 'http://x' })])).toMatch(/ข้อมูลเครื่องไม่ถูกต้อง/);
    expect(await t.err('select public.team_push_save($1::jsonb)', [JSON.stringify({ ...sub(1), auth: 'x' })])).toMatch(/ข้อมูลเครื่องไม่ถูกต้อง/);
    await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(1))]);
    expect((await one('select public.team_push_status() s')).s).toEqual({ ready: false, devices: 1 });
    expect((await one('select public.team_push_key() k')).k).toBeNull();      // ตัวส่งยังไม่เคยทำงาน
    expect((await one('select public.team_push_test() r')).r).toBe(true);
    await t.as(MALI);
    await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(2))]);
    await t.q('select public.team_push_delete($1)', [sub(1).endpoint]);        // ของคนอื่น — ไม่เกิดอะไร
    expect((await one('select public.team_push_test() r')).r).toBe(true);
    await t.as(LEAD); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(3))]);
    await t.as(BOY); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(4))]);
    await t.as(HEAD); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(5))]);
    expect(await t.err('select public.team_push_who()')).toBeNull();
    expect(Object.keys((await one('select public.team_push_who() w')).w).sort()).toEqual([HEAD, LEAD, TON, MALI, BOY].sort());
    await t.as(TON);
    expect(await t.err('select public.team_push_who()')).toMatch(/เฉพาะหัวหน้า/);
    await t.q('select public.team_push_test()'); await t.q('select public.team_push_test()');
    expect(await t.err('select public.team_push_test()')).toMatch(/ทดสอบบ่อยไป/);
    await t.as(VIEW);
    expect((await one('select public.team_push_test() r')).r).toBe(false);    // เครื่องนี้ยังไม่ได้เปิดรับ
    await t.as('owner');
    await t.q("delete from public.team_push_outbox where kind = 'test'");
  });

  const tick = (hm, day = TODAY) => one('select team_private.tick($1) n', [at(day, hm)]).then((r) => r.n);
  const box = (kind) => t.q('select o.user_id, o.title, o.body, o.url, o.tag from public.team_push_outbox o where kind = $1 order by o.user_id', [kind]);

  it('ยังไม่เช็คอินหลังเข้ากะ 10 นาที → เตือนคนนั้นครั้งเดียว (คนที่เช็คอินแล้วไม่โดน)', async () => {
    await t.as('owner');
    expect(await tick('07:05')).toBe(0);
    expect(await tick('07:10')).toBe(2);           // ฝน (หัวหน้ากะ) กับมะลิ (เช็คอินกะบ่าย ไม่ใช่กะเช้า) · ต้นเช็คอินแล้ว · OS ไม่มีบัญชี
    const r = await box('nock');
    expect(r.map((x) => x.user_id).sort()).toEqual([LEAD, MALI].sort());
    expect(r[0]).toMatchObject({ title: 'ยังไม่ได้เช็คอินกะเช้า', body: 'เข้ากะ 07:00 — แตะเพื่อเช็คอิน', url: 'checkin/', tag: 'nock|' + TODAY + '|morning' });
    expect(await tick('07:15')).toBe(0);           // เตือนแล้วไม่เตือนซ้ำ
    expect(await tick('14:30')).toBe(1);           // กะบ่าย: เช็คอินของบอยถูกหัวหน้าลบไป = ยังไม่เช็คอิน
    expect((await box('nock')).map((x) => x.user_id).sort()).toEqual([LEAD, MALI, BOY].sort());
  });

  it('ใกล้เลิกกะยังไม่ปิด → ทุกคนในกะที่มีเครื่องรับ · ปิดกะแล้วไม่เตือน · เลยเวลาเลิก → หัวหน้ากะในกะ (ไม่มีก็หัวหน้า)', async () => {
    await t.as('owner');
    expect(await tick('15:44')).toBe(0);
    expect(await tick('15:45')).toBe(3);           // ต้น มะลิ ฝน (OS ไม่มีบัญชี)
    const e = await box('end');
    expect(e.map((x) => x.user_id).sort()).toEqual([LEAD, TON, MALI].sort());
    expect(e[0]).toMatchObject({ title: 'ยังไม่ปิดกะเช้า', body: 'เลิกกะ 16:00 · ยังไม่มีใครกด 🏁 ปิดกะ — แตะเพื่อไปปิดกะ', url: 'shiftlog/' });
    expect(await tick('16:05')).toBe(0);
    expect(await tick('16:15')).toBe(1);           // หัวหน้ากะ (ฝน) อยู่ในกะเช้า
    expect((await box('late')).map((x) => [x.user_id, x.title])).toEqual([[LEAD, 'กะเช้าเลยเวลาเลิกแล้ว']]);
    // กะบ่าย: ปิดกะแล้ว = ไม่เตือนก่อนเลิก · ไม่มีหัวหน้ากะ → หัวหน้า (ถ้ายังไม่ปิด)
    await t.as(BOY);
    await t.q('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/shiftLog/' + TODAY.slice(0, 7), base: 0,
      v: { ['done-' + TODAY + '-evening']: { kind: 'done', date: TODAY, shift: 'evening', time: '22:40', by: 'บอย' } } }])]);
    await t.as('owner');
    expect(await tick('22:50')).toBe(0);
    expect(await tick('23:20')).toBe(0);
    await t.q("update public.team_kv set v = '{}'::jsonb where k like 'roster/shiftLog/%'");
    expect(await tick('23:20')).toBe(1);           // เลยช่วงเตือนก่อนเลิกแล้ว · กะบ่ายไม่มีหัวหน้ากะ → หัวหน้า
    expect((await box('late')).map((x) => x.user_id).sort()).toEqual([LEAD, HEAD].sort());
  });

  it('หัวหน้ายังไม่ตั้งค่า = ไม่เตือนเลย · ตั้งเป็น 0 = ปิดเรื่องนั้น · ล้างคิวเก่า', async () => {
    await t.as('owner');
    await t.q('delete from public.team_push_outbox');
    await t.as(HEAD);
    await t.q('select public.team_ci_cfg_set($1::jsonb)', [JSON.stringify({ before_end: 0, lead_after: 0, nock_min: 0 })]);
    await t.as('owner');
    expect(await tick('07:10', addDays(TODAY, 1))).toBe(0);
    expect(await tick('15:50', addDays(TODAY, 1))).toBe(0);
    await t.q('delete from public.team_ci_cfg');      // ไม่มีแถวตั้งค่า = ยังไม่เปิดใช้
    await t.q("delete from public.team_push_outbox");
    expect(await tick('07:10', addDays(TODAY, 1))).toBe(0);
    await t.q("insert into public.team_push_outbox (user_id, kind, title, body, at) values ($1, 'test', 'x', 'y', now() - interval '3 days')", [TON]);
    await tick('07:10', addDays(TODAY, 1));
    expect(await t.q('select id from public.team_push_outbox')).toEqual([]);
  });
});
