// supabase/team.sql บน Postgres จริง (PGlite) — กันคนนอก / ขอเข้าทีม / อนุมัติ / บันทึกแบบชนกัน
// จำลองของที่ Supabase มีให้: role anon / authenticated, auth.users, auth.uid(), auth.jwt(), publication realtime
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const SQL = readFileSync(new URL('../../supabase/team.sql', import.meta.url), 'utf8');
const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, encrypted_password text, updated_at timestamptz);
create schema extensions;
create function extensions.gen_salt(text) returns text language sql as $$ select '$2a$06$salt' $$;
create function extensions.crypt(text, text) returns text language sql as $$ select '$2a$06$' || md5($1) $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create publication supabase_realtime;
`;
const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const HEAD = U(1), LEAD = U(2), VIEW = U(3), OUT = U(4), HEAD2 = U(5);

let db;
async function as(uid) {
  await db.exec('reset role');
  if (uid === 'owner') return;
  if (uid === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false)"); return; }
  const email = (await db.query('select email from auth.users where id = $1', [uid])).rows[0].email;
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
    [uid, JSON.stringify({ sub: uid, email, role: 'authenticated' })]);
}
async function q(sql, args) { return (await db.query(sql, args)).rows; }
async function err(sql, args) {
  try { await db.query(sql, args); } catch (e) { return e.message; }
  return null;
}
const save = (items, by = '') => q('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by]).then((r) => r[0].r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(SQL);
  await db.exec(SQL);   // วางซ้ำได้ ไม่พัง ไม่ลบข้อมูล
  for (const [id, email] of [[HEAD, 'head@team.test'], [LEAD, 'lead@team.test'], [VIEW, 'view@team.test'], [OUT, 'out@other.test'], [HEAD2, 'head2@team.test']]) {
    await db.query('insert into auth.users values ($1, $2)', [id, email]);
  }
}, 60000);

describe('supabase/team.sql — Postgres จริง', () => {
  it('สิทธิ์เรียกฟังก์ชัน: คนนอกเรียกได้แค่ ping หน้า HR / Logis / ลิงก์น้อง และสคริปต์สำรอง (ต้องมีรหัส) · ฟังก์ชันภายในไม่มีใครเรียกตรงได้ (Supabase ให้สิทธิ์ทุกฟังก์ชันใหม่โดยอัตโนมัติ)', async () => {
    const rows = await q(`select p.proname f, has_function_privilege('anon', p.oid, 'execute') anon,
      has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'team_%' or p.proname = 'kv_save') order by 1`);
    expect(rows.filter((r) => r.anon).map((r) => r.f)).toEqual(['team_backup', 'team_ping', 'team_share_hr', 'team_share_logis', 'team_share_skill']);
    expect(rows.filter((r) => !r.auth).map((r) => r.f)).toEqual(['team_by_name', 'team_emp_label', 'team_hash', 'team_hr_osextra', 'team_hr_people',
      'team_keep_head', 'team_need_head', 'team_pick', 'team_redeem_int', 'team_redeem_out', 'team_roster_at', 'team_roster_list', 'team_roster_map',
      'team_share_used', 'team_shift_defs', 'team_staff_key', 'team_str', 'team_truthy']);
  });

  it('ทีมยังว่าง: ใครก็อ่านไม่ได้ · คนนอกไม่ล็อกอินเรียกได้แค่ ping', async () => {
    await as('anon');
    expect(await err('select * from public.team_kv')).toMatch(/permission denied/);
    expect(await err('select public.team_me()')).toMatch(/permission denied/);
    expect((await q('select public.team_ping() is not null ok'))[0].ok).toBe(true);
    await as(OUT);
    expect((await q('select public.team_me() me'))[0].me).toEqual({ empty: true, member: null, request: null, logis: null });
    expect(await q('select * from public.team_kv')).toEqual([]);
  });

  it('คนแรกเป็นหัวหน้าได้ครั้งเดียว · อีเมลมาจากบัญชีที่ล็อกอิน', async () => {
    await as(HEAD);
    await q("select public.team_claim_first_head('หัวหน้า ก')");
    const me = (await q('select public.team_me() me'))[0].me;
    expect([me.empty, me.member.role, me.member.email, me.member.name]).toEqual([false, 'head', 'head@team.test', 'หัวหน้า ก']);
    await as(OUT);
    expect(await err("select public.team_claim_first_head('แอบ')")).toMatch(/มีหัวหน้าแล้ว/);
  });

  it('เขียนตารางตรง ๆ ไม่ได้ แม้เป็นหัวหน้า — ต้องผ่านฟังก์ชัน', async () => {
    await as(HEAD);
    expect(await err("insert into public.team_kv (k, v, rev) values ('x', '1', 1)")).toMatch(/permission denied/);
    expect(await err(`insert into public.team_members (user_id, email, role) values ('${OUT}', 'x', 'head')`)).toMatch(/permission denied/);
    expect(await err("update public.team_members set role = 'viewer'")).toMatch(/permission denied/);
    await as(OUT);
    expect(await err(`insert into public.team_requests (user_id, email) values ('${OUT}', 'x')`)).toMatch(/permission denied/);
  });

  it('ขอเข้าทีม → เห็นแค่คำขอของตัวเอง · หัวหน้าเห็นทุกคำขอ · คนนอกยังอ่านข้อมูลไม่ได้', async () => {
    for (const [id, nm] of [[LEAD, 'หัวหน้ากะ ข'], [VIEW, 'คนดู ค'], [OUT, 'คนนอก']]) { await as(id); await q('select public.team_request($1)', [nm]); }
    await as(LEAD);
    expect((await q('select public.team_me() me'))[0].me.request).toMatchObject({ email: 'lead@team.test', name: 'หัวหน้ากะ ข' });
    expect((await q('select email from public.team_requests')).map((r) => r.email)).toEqual(['lead@team.test']);
    expect(await q('select * from public.team_members')).toEqual([]);
    expect(await err("select public.team_request('')")).toMatch(/ใส่ชื่อก่อน/);
    await as(HEAD);
    expect((await q('select email from public.team_requests order by email')).map((r) => r.email)).toEqual(['lead@team.test', 'out@other.test', 'view@team.test']);
    expect(await err('select public.team_request($1)', ['x'])).toMatch(/อยู่ในทีมแล้ว/);
  });

  it('หัวหน้าอนุมัติ / ไม่อนุมัติ · คนที่ไม่ใช่หัวหน้าอนุมัติไม่ได้', async () => {
    await as(LEAD);
    expect(await err('select public.team_approve($1, $2)', [LEAD, 'head'])).toMatch(/เฉพาะหัวหน้า/);
    await as(HEAD);
    await q('select public.team_approve($1, $2)', [LEAD, 'lead']);
    await q('select public.team_approve($1, $2)', [VIEW, 'viewer']);
    await q('select public.team_reject($1)', [OUT]);
    expect(await err('select public.team_approve($1, $2)', [OUT, 'lead'])).toMatch(/ไม่พบคำขอนี้/);
    expect(await err('select public.team_approve($1, $2)', [HEAD, 'boss'])).toMatch(/สิทธิ์ไม่ถูกต้อง/);
    expect((await q('select email, role, by from public.team_members order by email'))).toEqual([
      { email: 'head@team.test', role: 'head', by: 'คนแรก' }, { email: 'lead@team.test', role: 'lead', by: 'หัวหน้า ก' },
      { email: 'view@team.test', role: 'viewer', by: 'หัวหน้า ก' }]);
    expect(await q('select * from public.team_requests')).toEqual([]);
    await as(OUT);
    expect(await q('select * from public.team_members')).toEqual([]);   // ไม่อนุมัติ = ยังอ่านไม่ได้
  });

  it('บันทึก: หัวหน้า / หัวหน้ากะได้ · คนดูกับคนนอกไม่ได้ · ทั้งชุดหรือไม่เลยเมื่อชนกัน', async () => {
    await as(LEAD);
    const a = await save([{ k: 'roster/employees', v: [{ name: 'สมชาย' }], base: 0 }, { k: 'roster/ot/2026-12', v: { '2026-12-01|สมชาย': 2 }, base: 0 }], 'ข');
    expect(Object.keys(a.revs)).toEqual(['roster/employees', 'roster/ot/2026-12']);
    const e1 = a.revs['roster/employees'];
    // เครื่องอื่นบันทึกต่อจาก rev เดิม — ไม่ผ่านทั้งชุด ได้ก้อนล่าสุดกลับไป
    await as(HEAD);
    const c = await save([{ k: 'roster/employees', v: [], base: 0 }, { k: 'roster/late/2026-12', v: {}, base: 0 }]);
    expect(c.conflict.map((x) => [x.k, x.rev, x.by])).toEqual([['roster/employees', e1, 'ข']]);
    expect(await q("select k from public.team_kv where k = 'roster/late/2026-12'")).toEqual([]);
    const ok = await save([{ k: 'roster/employees', v: [{ name: 'สมชาย' }, { name: 'สมหญิง' }], base: e1 }]);
    expect(ok.revs['roster/employees']).toBeGreaterThan(e1);
    expect(ok.rev).toBe(ok.revs['roster/employees']);
    await as(VIEW);
    expect(await err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/x', v: 1, base: 0 }])])).toMatch(/ไม่มีสิทธิ์บันทึก/);
    expect((await q("select v from public.team_kv where k = 'roster/employees'"))[0].v).toHaveLength(2);   // คนดูอ่านได้
    await as(OUT);
    expect(await err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/x', v: 1, base: 0 }])])).toMatch(/ไม่มีสิทธิ์บันทึก/);
    expect(await q('select * from public.team_kv')).toEqual([]);
  });

  it('ชื่อก้อนต้องเป็นรูปแบบที่กำหนด · ส่งว่างไม่ได้ · ก้อนที่ไม่มีอยู่แต่บอก rev มา = ชน', async () => {
    await as(HEAD);
    expect(await err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'Roster/../x', v: 1, base: 0 }])])).toMatch(/check constraint|team_kv_k_check/);
    expect(await err('select public.kv_save($1::jsonb)', ['[]'])).toMatch(/ไม่มีอะไรให้บันทึก/);
    const c = await save([{ k: 'roster/none', v: 1, base: 9 }]);
    expect(c.conflict).toEqual([{ k: 'roster/none', v: null, rev: 0 }]);
  });

  it('ใครบันทึกอะไร — หัวหน้าเห็นบันทึก คนอื่นไม่เห็น', async () => {
    await as(HEAD);
    expect((await q('select k, by from public.team_kv_log order by id')).map((r) => r.k)).toEqual(['roster/employees', 'roster/ot/2026-12', 'roster/employees']);
    await as(LEAD);
    expect(await q('select * from public.team_kv_log')).toEqual([]);
  });

  it('แก้สิทธิ์ / ปิดใช้งาน · ต้องเหลือหัวหน้าอย่างน้อยหนึ่งคน · ปิดแล้วอ่านไม่ได้', async () => {
    await as(HEAD);
    expect(await err('select public.team_set_member($1, $2, $3, $4)', [HEAD, 'lead', true, ''])).toMatch(/ต้องเหลือหัวหน้า/);
    await q('select public.team_set_member($1, $2, $3, $4)', [LEAD, 'lead', false, '']);
    await as(LEAD);
    expect(await q('select * from public.team_kv')).toEqual([]);
    expect((await q('select public.team_me() me'))[0].me.member.active).toBe(false);
    // หัวหน้าคนที่สอง แล้วคนแรกลดตัวเองได้
    await as(HEAD2); await q("select public.team_request('รอง')");
    await as(HEAD); await q('select public.team_approve($1, $2)', [HEAD2, 'head']);
    await q('select public.team_set_member($1, $2, $3, $4)', [HEAD, 'lead', true, 'หัวหน้า ก (ย้าย)']);
    expect((await q('select role, name from public.team_members where user_id = $1', [HEAD]))[0]).toEqual({ role: 'lead', name: 'หัวหน้า ก (ย้าย)' });
    expect(await err('select public.team_approve($1, $2)', [OUT, 'lead'])).toMatch(/เฉพาะหัวหน้า/);
  });

  it('วาง SQL ซ้ำหลังมีข้อมูลแล้ว — ข้อมูลอยู่ครบ · Realtime ส่งตาราง team_kv + ตารางคลังของใช้ + รายการเติมน้ำมัน', async () => {
    await as('owner');
    const n = (await q('select count(*)::int n from public.team_kv'))[0].n;
    await db.exec(SQL);
    expect((await q('select count(*)::int n from public.team_kv'))[0].n).toBe(n);
    expect((await q('select count(*)::int n from public.team_members'))[0].n).toBe(4);
    expect((await q("select tablename from pg_publication_tables where pubname = 'supabase_realtime'")).map((r) => r.tablename).sort())
      .toEqual(['fuel_rec', 'pickup_rec', 'scan_state', 'store_elog', 'store_equip', 'store_items', 'store_moves', 'store_po', 'team_kv', 'team_redeem']);
  });
});
