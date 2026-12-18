// เตือนปิดกะบนมือถือ (team_v11_remind) บน Postgres จริง (PGlite)
// ตั้งค่า · แผนกะ · คิวเตือนตามเวลา · เครื่องที่รับเตือน · สิทธิ์
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), TON = U(3), MALI = U(4), VIEW = U(5), BOY = U(6);
const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const at = (day, hm) => day + 'T' + hm + ':00+07:00';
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

describe('สิทธิ์', () => {
  it('คนนอก / ไม่ล็อกอิน เรียกไม่ได้สักตัว · ตัวช่วยใน team_private ไม่มีใครเรียกผ่านเว็บได้ · ตารางอ่านตรงไม่ได้', async () => {
    const rows = await t.q(`select p.proname f, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'team_remind%' or p.proname like 'team_plan%' or p.proname like 'team_push%') order by 1`);
    expect(rows.map((r) => r.f)).toEqual(['team_plan_set', 'team_push_delete', 'team_push_key', 'team_push_save', 'team_push_status', 'team_push_test',
      'team_push_who', 'team_remind_get', 'team_remind_set']);
    expect(rows.filter((r) => r.anon)).toEqual([]);
    expect(rows.filter((r) => !r.auth)).toEqual([]);
    const priv = await t.q(`select p.proname f from pg_proc p where p.pronamespace = 'team_private'::regnamespace
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
    expect(priv).toEqual([]);
    await t.as(HEAD);
    expect(await t.err('select team_private.tick()')).toMatch(/permission denied/);
    expect(await t.err('select * from team_private.push_config')).toMatch(/permission denied/);
    for (const tb of ['team_push_subs', 'team_push_outbox', 'team_plan', 'team_remind_cfg']) {
      expect(await t.err('select * from public.' + tb), tb).toMatch(/permission denied/);
    }
    await t.as('anon');
    expect(await t.err('select public.team_remind_get()')).toMatch(/permission denied/);
    // ไม่มีเช็คอินแล้ว (เข้างานใช้แอปบริษัท)
    expect(await t.q("select 1 from pg_class where relname in ('team_checkin', 'team_ci_cfg')")).toEqual([]);
  });
});

describe('ตั้งค่า + แผนกะ + เครื่องที่รับเตือน', () => {
  const PLAN = [
    { day: TODAY, shift: 'morning', name: 'กะเช้า', start_at: at(TODAY, '07:00'), end_at: at(TODAY, '16:00'), emps: ['สมชาย ใจดี', 'มะลิ ทองดี', 'ฝน ใจงาม', 'OS ไม่มีบัญชี'] },
    { day: TODAY, shift: 'evening', name: 'กะบ่าย', start_at: at(TODAY, '14:00'), end_at: at(TODAY, '23:00'), emps: ['บอย'] },
  ];

  it('ตั้งค่า: ยังไม่บันทึก = null · หัวหน้าเท่านั้น · ตัวเลขผิดบอกช่อง · ส่งเฉพาะช่องที่แก้', async () => {
    await t.as(TON);
    expect((await one('select public.team_remind_get() c')).c).toBeNull();
    expect(await t.err('select public.team_remind_set($1::jsonb)', [JSON.stringify({ before_end: 10 })])).toMatch(/เฉพาะหัวหน้า/);
    await t.as(HEAD);
    expect(await t.err('select public.team_remind_set($1::jsonb)', [JSON.stringify({ before_end: 'สิบ' })])).toMatch(/นาทีเตือนก่อนเลิกกะ ต้องเป็นตัวเลข/);
    expect(await t.err('select public.team_remind_set($1::jsonb)', [JSON.stringify({ lead_after: 999 })])).toMatch(/นาทีเตือนหัวหน้ากะ ต้องอยู่ระหว่าง 0 ถึง 240/);
    expect(await t.err('select public.team_remind_set($1::jsonb)', ['[]'])).toMatch(/ตั้งค่าไม่ถูกต้อง/);
    expect((await one('select public.team_remind_set($1::jsonb) c', [JSON.stringify({ before_end: 9.6 })])).c).toMatchObject({ before_end: 10, lead_after: 15, by: 'หัวหน้า' });
    expect((await one('select public.team_remind_set($1::jsonb) c', [JSON.stringify({ before_end: 15 })])).c).toMatchObject({ before_end: 15, lead_after: 15 });
    await t.as(TON);
    expect((await one('select public.team_remind_get() c')).c).toMatchObject({ before_end: 15, lead_after: 15 });
  });

  it('แผนกะ: หัวหน้า / หัวหน้ากะส่งได้ พนักงานไม่ได้ · ข้อมูลเพี้ยนไม่บันทึก · ส่งใหม่แทนทั้งวัน', async () => {
    await t.as(TON);
    expect(await t.err('select public.team_plan_set($1::jsonb)', [JSON.stringify(PLAN)])).toMatch(/เฉพาะหัวหน้า/);
    await t.as(LEAD);
    for (const bad of [{ shift: 'night' }, { day: '2026-1-1' }, { end_at: at(TODAY, '06:00') }, { day: addDays(TODAY, 90) }, { emps: 'บอย' }, { start_at: 'เช้า' }]) {
      expect(await t.err('select public.team_plan_set($1::jsonb)', [JSON.stringify([{ ...PLAN[0], ...bad }])])).toMatch(/แผนกะไม่ถูกต้อง/);
    }
    expect((await one('select public.team_plan_set($1::jsonb) n', [JSON.stringify([...PLAN, { ...PLAN[0], day: addDays(TODAY, 1), start_at: at(addDays(TODAY, 1), '07:00'), end_at: at(addDays(TODAY, 1), '16:00') }])])).n).toBe(3);
    expect((await one('select public.team_plan_set($1::jsonb) n', [JSON.stringify(PLAN)])).n).toBe(2);
    await t.as('owner');
    expect((await t.q('select day::text d, shift, emps from public.team_plan order by day, start_at')).map((r) => [r.d, r.shift, r.emps.length])).toEqual([
      [TODAY, 'morning', 4], [TODAY, 'evening', 1], [addDays(TODAY, 1), 'morning', 4]]);
  });

  it('เครื่องที่รับเตือน: ข้อมูลเครื่องต้องถูก · ลบได้แค่ของตัวเอง · ทดสอบได้ 3 ครั้ง / 10 นาที · หัวหน้าเห็นว่าใครเปิดแล้ว', async () => {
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
    await t.as(LEAD); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(3))]);
    await t.as(BOY); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(4))]);
    await t.as(HEAD); await t.q('select public.team_push_save($1::jsonb)', [JSON.stringify(sub(5))]);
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
});

describe('เตือนตามเวลา (team_private.tick)', () => {
  const tick = (hm, day = TODAY) => one('select team_private.tick($1) n', [at(day, hm)]).then((r) => r.n);
  const box = (kind) => t.q('select o.user_id, o.title, o.body, o.url, o.tag from public.team_push_outbox o where kind = $1 order by o.user_id', [kind]);

  it('ใกล้เลิกกะยังไม่ปิด → ทุกคนในกะที่มีเครื่องรับ ครั้งเดียว · เลยเวลาเลิก → หัวหน้ากะในกะ', async () => {
    await t.as('owner');
    expect(await tick('15:44')).toBe(0);
    expect(await tick('15:45')).toBe(3);           // ต้น มะลิ ฝน (OS ไม่มีบัญชี)
    const e = await box('end');
    expect(e.map((x) => x.user_id).sort()).toEqual([LEAD, TON, MALI].sort());
    expect(e[0]).toMatchObject({ title: 'ยังไม่ปิดกะเช้า', body: 'เลิกกะ 16:00 · ยังไม่มีใครกด 🏁 ปิดกะ — แตะเพื่อไปปิดกะ', url: 'shiftlog/', tag: 'end|' + TODAY + '|morning' });
    expect(await tick('15:50')).toBe(0);           // เตือนแล้วไม่เตือนซ้ำ
    expect(await tick('16:05')).toBe(0);
    expect(await tick('16:15')).toBe(1);           // หัวหน้ากะ (ฝน) อยู่ในกะเช้า
    expect((await box('late')).map((x) => [x.user_id, x.title, x.body])).toEqual([[LEAD, 'กะเช้าเลยเวลาเลิกแล้ว', 'เลิก 16:00 · ยังไม่มีใครปิดกะ (ในกะ 4 คน)']]);
  });

  it('ปิดกะแล้ว = ไม่เตือน · กะที่ไม่มีหัวหน้ากะ → หัวหน้า', async () => {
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

  it('ตั้งเป็น 0 = ปิดเรื่องนั้น · หัวหน้ายังไม่บันทึกตั้งค่า = ไม่เตือนเลย · ล้างคิวเก่า', async () => {
    await t.as('owner');
    await t.q('delete from public.team_push_outbox');
    await t.as(HEAD);
    await t.q('select public.team_remind_set($1::jsonb)', [JSON.stringify({ before_end: 0, lead_after: 0 })]);
    await t.as('owner');
    expect(await tick('15:50', addDays(TODAY, 1))).toBe(0);
    expect(await tick('16:30', addDays(TODAY, 1))).toBe(0);
    await t.q('delete from public.team_remind_cfg');      // ไม่มีแถวตั้งค่า = ยังไม่เปิดใช้
    expect(await tick('15:50', addDays(TODAY, 1))).toBe(0);
    await t.q("insert into public.team_push_outbox (user_id, kind, title, body, at) values ($1, 'test', 'x', 'y', now() - interval '3 days')", [TON]);
    await tick('07:10', addDays(TODAY, 1));
    expect(await t.q('select id from public.team_push_outbox')).toEqual([]);
  });
});
