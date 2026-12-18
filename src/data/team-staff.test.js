// บัญชีพนักงานรายคน (team_v10_staff) บน Postgres จริง (PGlite) — สิทธิ์ staff · ผูกชื่อในตารางกะ · รีเซ็ตรหัส
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), TON = U(3), MALI = U(4), OTHER = U(5);
let t;
const save = (items, by = '') => t.q('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by]).then((r) => r[0].r);
const rev = async (k) => ((await t.q('select rev from public.team_kv where k = $1', [k]))[0] || {}).rev || 0;

beforeAll(async () => {
  t = await teamPg([[HEAD, 'head@team.test'], [LEAD, 'lead@team.test'], [TON, 'ton@team.test'], [MALI, 'mali@team.test'], [OTHER, 'other@team.test']]);
  await t.as(HEAD);
  await t.q("select public.team_claim_first_head('หัวหน้า')");
  await save([
    { k: 'roster/employees', v: [{ name: 'สมชาย ใจดี', nick: 'ต้น' }, { name: 'มะลิ ทองดี', nick: '' }, { name: 'บอย' }], base: 0 },
    { k: 'roster/kpiData/_', v: { 'สมชาย ใจดี': { score: 90 } }, base: 0 },
    { k: 'roster/headTasks', v: [{ id: 'ship' }], base: 0 },
    { k: 'roster/headDone/2026-12', v: { '2026-12|ship': { by: 'หัวหน้า' } }, base: 0 },
    { k: 'roster/shiftLog/2026-12', v: { a1: { kind: 'order', date: '2026-12-18', by: 'หัวหน้า', open: true } }, base: 0 },
  ]);
  for (const [id, nm] of [[LEAD, 'ฝน'], [TON, 'ต้น'], [MALI, 'มะลิ'], [OTHER, 'ต้นปลอม']]) { await t.as(id); await t.q('select public.team_request($1)', [nm]); }
  await t.as(HEAD);
  await t.q('select public.team_approve($1, $2)', [LEAD, 'lead']);     // แอปรุ่นเก่าเรียกสองช่อง — ยังใช้ได้
}, 60000);

describe('บัญชีพนักงาน (staff)', () => {
  it('อนุมัติเป็นพนักงานต้องเลือกคนในตารางกะ · ชื่อในทีม = ชื่อเล่น · คนเดียวมีบัญชีเดียว', async () => {
    await t.as(HEAD);
    expect(await t.err('select public.team_approve($1, $2)', [TON, 'staff'])).toMatch(/ต้องเลือกว่าเป็นใครในตารางกะ/);
    expect(await t.err('select public.team_approve($1, $2, $3)', [TON, 'staff', 'ไม่มีคนนี้'])).toMatch(/ไม่พบชื่อนี้ในตารางกะ/);
    await t.q('select public.team_approve($1, $2, $3)', [TON, 'staff', 'สมชาย ใจดี']);
    expect(await t.err('select public.team_approve($1, $2, $3)', [OTHER, 'staff', 'สมชาย ใจดี'])).toMatch(/มีบัญชีในทีมแล้ว/);
    await t.q('select public.team_approve($1, $2, $3)', [MALI, 'staff', 'มะลิ ทองดี']);
    expect(await t.q('select email, name, role, emp from public.team_members where role = $1 order by email', ['staff'])).toEqual([
      { email: 'mali@team.test', name: 'มะลิ ทองดี', role: 'staff', emp: 'มะลิ ทองดี' },   // ไม่มีชื่อเล่น = ชื่อ
      { email: 'ton@team.test', name: 'ต้น', role: 'staff', emp: 'สมชาย ใจดี' }]);
    await t.as(LEAD);
    expect(await t.err('select public.team_approve($1, $2, $3)', [OTHER, 'staff', 'บอย'])).toMatch(/เฉพาะหัวหน้า/);
  });

  it('พนักงานเห็นแค่แถวของตัวเอง · ไม่เห็น KPI กับงานหัวหน้า · เห็นตารางกะกับสมุดกะ', async () => {
    await t.as(TON);
    expect((await t.q('select email from public.team_members')).map((r) => r.email)).toEqual(['ton@team.test']);
    expect((await t.q('select k from public.team_kv order by k')).map((r) => r.k)).toEqual(['roster/employees', 'roster/shiftLog/2026-12']);
    expect((await t.q('select public.team_me() me'))[0].me.member).toMatchObject({ role: 'staff', emp: 'สมชาย ใจดี', pw_temp: false });
    await t.as(LEAD);   // หัวหน้ากะยังเห็นทุกอย่างเหมือนเดิม
    expect((await t.q('select k from public.team_kv')).length).toBe(5);
    expect((await t.q('select email from public.team_members')).length).toBe(4);
  });

  it('พนักงานบันทึกได้แค่สมุดกะ / OT / OS ที่มาจริง · ชื่อคนบันทึกเป็นชื่อบัญชีเสมอ', async () => {
    await t.as(TON);
    for (const k of ['roster/employees', 'roster/overrides/2026-12', 'roster/kpiData/_', 'skill/cfg', 'roster/shiftLog/_', 'roster/ot/2026-12-01']) {
      expect(await t.err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k, v: {}, base: await rev(k) }])])).toMatch(/พนักงานบันทึกได้เฉพาะสมุดกะ/);
    }
    // ลบทั้งก้อน (v = null) ไม่ได้
    expect(await t.err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/shiftLog/2026-12', v: null, base: await rev('roster/shiftLog/2026-12') }])])).toMatch(/พนักงานบันทึกได้เฉพาะสมุดกะ/);
    const k = 'roster/shiftLog/2026-12';
    const r = await save([
      { k, v: { a1: { kind: 'order', date: '2026-12-18', by: 'หัวหน้า', open: false, doneBy: 'ต้น' }, b1: { kind: 'order', date: '2026-12-18', by: 'ต้น', open: true } }, base: await rev(k) },
      { k: 'roster/ot/2026-12', v: { '2026-12-18|สมชาย ใจดี': 2 }, base: 0 },
      { k: 'roster/osExtra/2026-12', v: { '2026-12-18|morning': { got: 2 } }, base: 0 },
    ], 'แอบใส่ชื่อคนอื่น');
    expect(Object.keys(r.revs).sort()).toEqual(['roster/osExtra/2026-12', 'roster/ot/2026-12', k]);
    await t.as(HEAD);
    expect((await t.q('select distinct by from public.team_kv_log where uid = $1', [TON])).map((x) => x.by)).toEqual(['ต้น']);
    expect((await t.q('select by from public.team_kv where k = $1', [k]))[0].by).toBe('ต้น');
  });

  it('พนักงานลบรายการในสมุดกะได้เฉพาะที่ตัวเองบันทึก · หัวหน้ากะลบได้ทุกอัน', async () => {
    const k = 'roster/shiftLog/2026-12';
    await t.as(TON);
    expect(await t.err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k, v: { b1: { kind: 'order', date: '2026-12-18', by: 'ต้น' } }, base: await rev(k) }])]))
      .toMatch(/ลบได้เฉพาะรายการที่คุณบันทึกเอง/);
    await save([{ k, v: { a1: { kind: 'order', date: '2026-12-18', by: 'หัวหน้า', open: false } }, base: await rev(k) }]);   // ลบ b1 ของตัวเอง
    await t.as(MALI);   // มะลิลบของต้นไม่ได้
    await save([{ k, v: { a1: { kind: 'order', date: '2026-12-18', by: 'หัวหน้า', open: false }, c1: { kind: 'order', date: '2026-12-18', by: 'มะลิ ทองดี' } }, base: await rev(k) }]);
    expect(await t.err('select public.kv_save($1::jsonb)', [JSON.stringify([{ k, v: { c1: { by: 'มะลิ ทองดี' } }, base: await rev(k) }])])).toMatch(/ลบได้เฉพาะ/);
    await t.as(LEAD);
    await save([{ k, v: {}, base: await rev(k) }], 'ฝน');
    expect((await t.q('select v from public.team_kv where k = $1', [k]))[0].v).toEqual({});
  });

  it('แก้สิทธิ์: พนักงานต้องผูกคน · เปลี่ยนคนแล้วชื่อตาม · แอปรุ่นเก่าส่งสี่ช่อง = ผูกเดิมไว้', async () => {
    await t.as(HEAD);
    expect(await t.err('select public.team_set_member($1, $2, true, $3, $4)', [TON, 'staff', '', ''])).toMatch(/ต้องเลือกว่าเป็นใครในตารางกะ/);
    expect(await t.err('select public.team_set_member($1, $2, true, $3, $4)', [MALI, 'staff', '', 'สมชาย ใจดี'])).toMatch(/มีบัญชีในทีมแล้ว/);
    await t.q('select public.team_set_member($1, $2, true, $3)', [TON, 'lead', 'ชื่อที่พิมพ์']);
    expect((await t.q('select name, role, emp from public.team_members where user_id = $1', [TON]))[0]).toEqual({ name: 'ต้น', role: 'lead', emp: 'สมชาย ใจดี' });
    await t.q('select public.team_set_member($1, $2, true, $3, $4)', [TON, 'staff', '', 'บอย']);
    expect((await t.q('select name, emp from public.team_members where user_id = $1', [TON]))[0]).toEqual({ name: 'บอย', emp: 'บอย' });
    await t.q('select public.team_set_member($1, $2, true, $3, $4)', [TON, 'staff', '', 'สมชาย ใจดี']);
    await t.q('select public.team_set_member($1, $2, true, $3, $4)', [LEAD, 'lead', 'ฝน', '']);   // หัวหน้ากะไม่ผูกก็ได้
    expect((await t.q('select name, emp from public.team_members where user_id = $1', [LEAD]))[0]).toEqual({ name: 'ฝน', emp: null });
  });

  it('รีเซ็ตรหัส: หัวหน้าเท่านั้น · ไม่ใช่ตัวเอง / หัวหน้า · ได้ 6 ตัว · ตั้งใหม่แล้วธงหาย', async () => {
    await t.as(LEAD);
    expect(await t.err('select public.team_reset_pw($1)', [TON])).toMatch(/เฉพาะหัวหน้า/);
    await t.as(HEAD);
    expect(await t.err('select public.team_reset_pw($1)', [HEAD])).toMatch(/ของตัวเองไม่ได้/);
    expect(await t.err('select public.team_reset_pw($1)', [OTHER])).toMatch(/ไม่พบคนนี้ในทีม/);
    const code = (await t.q('select public.team_reset_pw($1) c', [TON]))[0].c;
    expect(code).toMatch(/^\d{6}$/);
    await t.as('owner');
    expect((await t.q('select encrypted_password p from auth.users where id = $1', [TON]))[0].p).toMatch(/^\$2a\$/);
    await t.as(TON);
    expect((await t.q('select public.team_me() me'))[0].me.member.pw_temp).toBe(true);
    await t.q('select public.team_pw_done()');
    expect((await t.q('select public.team_me() me'))[0].me.member.pw_temp).toBe(false);
    expect(await t.err('select public.team_reset_pw($1)', [MALI])).toMatch(/เฉพาะหัวหน้า/);
  });

  it('ตัวช่วยภายในเรียกตรงไม่ได้ · คนนอกเรียกฟังก์ชันใหม่ไม่ได้', async () => {
    await t.as(TON);
    expect(await t.err("select public.team_emp_label('สมชาย ใจดี')")).toMatch(/permission denied/);
    expect(await t.err("select public.team_staff_key('roster/shiftLog/2026-12')")).toMatch(/permission denied/);
    await t.as('anon');
    for (const f of ['team_reset_pw($1)', 'team_pw_done()']) {
      expect(await t.err('select public.' + f, f.includes('$1') ? [TON] : undefined)).toMatch(/permission denied/);
    }
  });
});
