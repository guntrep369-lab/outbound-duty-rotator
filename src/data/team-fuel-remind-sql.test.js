// เตือนเติมน้ำมันบนมือถือ (team_v13_fuel_remind) บน Postgres จริง (PGlite)
// team_private.tick → team_private.fuel_tick: เวรยังไม่กดถึงปั๊ม · ยังไม่กดกลับคลัง · ยังไม่มีใครไป · ก่อนวันส่ง HR
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), A = U(3), B = U(4), C = U(5), VIEW = U(6), X = U(7), LEAD2 = U(8);
const EA = 'นายเอ สมมติ', EB = 'นายบี สมมติ', EC = 'นายซี สมมติ', EL = 'นายแอล สมมติ', EX = 'นายเอ็กซ์ สมมติ', EL2 = 'นายแอลสอง สมมติ';
const TODAY = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const at = (day, hm) => day + 'T' + hm + ':00+07:00';
let t;

const tick = async (day, hm) => (await t.q('select team_private.tick($1) n', [at(day, hm)]))[0].n;
// แต่ละเรื่องเตือนครั้งเดียวต่อวันเพราะแถวในคิวกันไว้ (tag) — อย่าล้างคิวกลางวันที่ยังอยู่ในช่วงเตือน
const box = (tag = '') => t.q("select user_id, title, body, url, tag from public.team_push_outbox where kind = 'fuel' and tag like $1 order by tag, user_id", [tag + '%']);
const plan = (day, morning, evening = [EL2]) => t.q(`insert into public.team_plan (day, shift, name, start_at, end_at, emps) values
  ($1, 'morning', 'กะเช้า', $2, $3, $4), ($1, 'evening', 'กะบ่าย', $5, $6, $7)
  on conflict (day, shift) do update set emps = excluded.emps`,
  [day, at(day, '07:00'), at(day, '16:00'), morning, at(day, '14:00'), at(day, '23:00'), evening]);
const rec = (day, emp, extra = {}) => t.q(`insert into public.fuel_rec (day, emp, arr_at, ret_at, src, review)
  values ($1, $2, $3, $4, $5, $6)`, [day, emp, extra.arr || '07:40', extra.ret || null, extra.src || 'app', extra.review || 'none']);

beforeAll(async () => {
  t = await teamPg([[HEAD, 'head@t.test'], [LEAD, 'lead@t.test'], [A, 'a@t.test'], [B, 'b@t.test'], [C, 'c@t.test'],
    [VIEW, 'view@t.test'], [X, 'x@t.test'], [LEAD2, 'lead2@t.test']]);
  await t.as('owner');
  for (const [id, nm, role, emp] of [[HEAD, 'หัวหน้า', 'head', null], [LEAD, 'แอล', 'lead', EL], [A, 'เอ', 'staff', EA], [B, 'บี', 'staff', EB],
    [C, 'ซี', 'staff', EC], [VIEW, 'Transport', 'viewer', null], [X, 'เอ็กซ์', 'staff', EX], [LEAD2, 'แอลสอง', 'lead', EL2]]) {
    await t.q('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)', [id, nm + '@t.test', nm, role, 'เทสต์', emp]);
  }
  // ทุกคนเปิดรับเตือน ยกเว้นบี (ไม่มีเครื่อง = ข้าม)
  for (const [i, id] of [HEAD, LEAD, A, C, VIEW, X, LEAD2].entries()) {
    await t.q('insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)',
      [id, 'https://fcm.googleapis.com/fcm/send/dev' + i, 'B'.repeat(87), 'a'.repeat(22)]);
  }
  // ยังไม่เปิดใช้ (ตั้งรายชื่อไว้ก่อนวันเปิดใช้)
  await t.q(`insert into public.fuel_people (emp, kind, active) values ($1, 'main', false), ($2, 'main', false), ($3, 'spare', false)`, [EA, EB, EC]);
  await t.q('insert into public.fuel_boss (user_id) values ($1)', [VIEW]);
}, 60000);

describe('ตั้งค่าเวลาเตือน', () => {
  it('ค่าเริ่ม 07:30 / 09:30 / 08:00 / 09:00 · ใส่ได้แค่ HH:MM หรือว่าง', async () => {
    await t.as('owner');
    expect((await t.q('select rm_arr, rm_ret, rm_none, rm_hr from public.fuel_cfg'))[0]).toEqual({ rm_arr: '07:30', rm_ret: '09:30', rm_none: '08:00', rm_hr: '09:00' });
    expect(await t.err("update public.fuel_cfg set rm_arr = '7:30'")).toMatch(/check/);
    expect(await t.err("update public.fuel_cfg set rm_ret = ''")).toBeNull();
    await t.q("update public.fuel_cfg set rm_ret = '09:30'");
  });
});

describe('เตือนเวร / กลับคลัง / ยังไม่มีใครไป (วันนี้ตามแผนกะ)', () => {
  it('ยังไม่มีใครในรายชื่อเปิดใช้งาน = ไม่เตือนเลย', async () => {
    await t.as('owner');
    await plan(TODAY, [EA, EB, EC, EL, EX]);
    expect(await tick(TODAY, '07:30')).toBe(0);
    expect(await tick(TODAY, '08:00')).toBe(0);
    expect(await box()).toEqual([]);
  });

  it('เวรยังไม่กดถึงปั๊ม → คนประจำที่เข้ากะ (คนสำรองไม่ได้ เพราะมีคนประจำ) ครั้งเดียว', async () => {
    await t.q('update public.fuel_people set active = true');
    expect(await tick(TODAY, '07:25')).toBe(0);
    expect(await tick(TODAY, '07:30')).toBe(1);          // เอ (บีไม่มีเครื่อง)
    expect(await box()).toEqual([{ user_id: A, title: 'ยังไม่ได้กดถึงปั๊ม', body: 'วันนี้เป็นเวรเติมน้ำมัน · ถึงปั๊มแล้วแตะเพื่อกด "ถึงปั๊ม"', url: 'fuel/', tag: 'fuel-arr|' + TODAY }]);
    expect(await tick(TODAY, '07:35')).toBe(0);          // เตือนแล้วไม่เตือนซ้ำ
  });

  it('ยังไม่มีใครไป → หัวหน้ากะที่อยู่ในกะนั้น + หัวหน้า (หัวหน้ากะกะบ่ายไม่ได้)', async () => {
    expect(await tick(TODAY, '07:59')).toBe(0);
    expect(await tick(TODAY, '08:00')).toBe(2);
    expect((await box('fuel-none|')).map((x) => [x.user_id, x.title, x.body, x.tag])).toEqual([
      [HEAD, 'ยังไม่มีใครไปเติมน้ำมัน', 'เลย 08:00 แล้ว ยังไม่มีใครกด "ถึงปั๊ม" · แตะเพื่อดู', 'fuel-none|' + TODAY],
      [LEAD, 'ยังไม่มีใครไปเติมน้ำมัน', 'เลย 08:00 แล้ว ยังไม่มีใครกด "ถึงปั๊ม" · แตะเพื่อดู', 'fuel-none|' + TODAY]].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  });

  it('กดถึงปั๊มแล้วยังไม่กดกลับคลัง → คนนั้น · รายการที่ยกจากชีตเดิมไม่นับ · กดกลับแล้วไม่เตือน', async () => {
    await rec(TODAY, EA);
    await rec(TODAY, EC, { src: 'import' });
    expect(await tick(TODAY, '09:29')).toBe(0);
    expect(await tick(TODAY, '09:30')).toBe(1);
    expect(await box('fuel-ret|')).toEqual([{ user_id: A, title: 'ยังไม่ได้กดกลับคลัง', body: 'กลับถึงคลังแล้วแตะเพื่อกด "กลับถึงคลัง"', url: 'fuel/', tag: 'fuel-ret|' + TODAY }]);
    expect(await tick(TODAY, '09:40')).toBe(0);
    await t.q("delete from public.team_push_outbox where tag like 'fuel-ret|%'");
    await t.q("update public.fuel_rec set ret_at = '09:45' where day = $1 and emp = $2", [TODAY, EA]);
    expect(await tick(TODAY, '09:50')).toBe(0);
    expect(await tick(TODAY, '13:00')).toBe(0);          // เลยช่วงเตือนแล้ว
  });

  it('คนประจำไม่มาสักคน → คนสำรองที่เข้ากะ (ข้อความบอกว่าไปแทน)', async () => {
    const d = addDays(TODAY, 1);
    await plan(d, [EC, EL, EX]);
    expect(await tick(d, '07:30')).toBe(1);
    expect((await box('fuel-arr|' + d)).map((x) => [x.user_id, x.body])).toEqual([[C, 'วันนี้คนประจำไม่มา · ถ้าไปเติมแทน ถึงปั๊มแล้วแตะเพื่อกด "ถึงปั๊ม"']]);
  });

  it('มีคนกดแล้ว (ใครก็ได้) = ไม่เตือนเวร / ไม่เตือนหัวหน้า', async () => {
    const d = addDays(TODAY, 1);
    await rec(d, EC);
    expect(await tick(d, '07:31')).toBe(0);
    expect(await tick(d, '08:00')).toBe(0);
  });

  it('ตามตารางกะไม่มีคนเติมน้ำมันเข้ากะ → ไม่มีใครโดนเตือนเวร · หัวหน้ารู้ตอน 08:00 · ไม่มีแผนกะ = ไม่เตือน', async () => {
    const d = addDays(TODAY, -1);
    await plan(d, [EL, EX]);
    expect(await tick(d, '07:30')).toBe(0);
    expect(await tick(d, '08:00')).toBe(2);
    expect((await box('fuel-none|' + d)).map((x) => x.body)).toEqual(Array(2).fill('วันนี้ตามตารางกะไม่มีคนเติมน้ำมันเข้ากะเช้า · แตะเพื่อดู / บันทึกแทน'));
    expect(await tick(addDays(TODAY, 2), '07:30')).toBe(0);
    expect(await tick(addDays(TODAY, 2), '08:00')).toBe(0);
  });

  it('ลบเวลา (ว่าง) = ไม่เตือนเรื่องนั้น · ปิดใช้งาน = ไม่โดนเตือน', async () => {
    const d = addDays(TODAY, 2);
    await plan(d, [EA, EB, EL]);
    await t.q("update public.fuel_cfg set rm_arr = '', rm_none = ''");
    expect(await tick(d, '07:30')).toBe(0);
    expect(await tick(d, '08:00')).toBe(0);
    await t.q("update public.fuel_cfg set rm_arr = '07:30', rm_none = '08:00'");
    await t.q('update public.fuel_people set active = false where emp = $1', [EA]);
    expect(await tick(d, '07:31')).toBe(0);              // เอปิดใช้งาน · บีไม่มีเครื่อง
    expect(await tick(d, '08:01')).toBe(2);              // แต่ยังมีเวร (บี) → หัวหน้ารู้
    expect((await box('fuel-none|' + d)).map((x) => x.body)).toEqual(Array(2).fill('เลย 08:00 แล้ว ยังไม่มีใครกด "ถึงปั๊ม" · แตะเพื่อดู'));
    await t.q('update public.fuel_people set active = true');
  });
});

describe('ก่อนวันส่ง HR 1 วันทำการ', () => {
  // รอบ 21 ม.ค. – 20 ก.พ. 70 (รหัส 2027-02) ส่ง HR จ. 22 ก.พ. → เตือน ศ. 19 ก.พ. 09:00
  // ตัวจับเวลาล้างคิวที่เก่ากว่าเวลาที่ส่งมา 2 วัน — วันในอนาคตเทสต์ "เตือนครั้งเดียว" ไม่ได้ (เทสต์กับวันนี้แล้วข้างบน)
  it('หัวหน้า + คนตรวจ (หัวหน้ากะที่ไม่ใช่คนตรวจไม่ได้) · บอกจำนวนที่ยังรอตรวจ · วันอื่นไม่เตือน', async () => {
    await t.as('owner');
    await rec('2027-01-25', EA, { ret: '09:00' });
    await rec('2027-02-03', EB, { ret: '09:10', review: 'wait' });
    expect(await tick('2027-02-18', '09:00')).toBe(0);
    expect(await tick('2027-02-19', '08:59')).toBe(0);
    expect(await tick('2027-02-19', '09:00')).toBe(2);
    expect((await box('fuel-hr|')).map((x) => [x.user_id, x.title, x.body, x.url, x.tag])).toEqual([HEAD, VIEW].map((id) =>
      [id, 'ใกล้ส่ง HR — เอกสารเติมน้ำมัน', 'ส่ง จ. 22 ก.พ. ก่อน 12:00 · ยังรอตรวจ 1 รายการ · พิมพ์เอกสาร เซ็นให้ครบ 3 คน', 'fuel/#doc', 'fuel-hr|2027-02']));
    expect(await tick('2027-02-22', '09:00')).toBe(0);
  });

  it('วันก่อนส่งเป็นวันหยุดในตารางกะ → เลื่อนไปวันทำการก่อนหน้า · ตรวจครบแล้วไม่บอกจำนวน', async () => {
    await t.q("insert into public.team_kv (k, v, rev) values ('roster/holidays', $1, nextval('public.team_rev'))",
      [JSON.stringify([{ date: '2027-02-19', name: 'วันหยุดสมมติ' }])]);
    await t.q("update public.fuel_rec set review = 'done'");
    expect(await tick('2027-02-19', '09:00')).toBe(0);
    expect(await tick('2027-02-18', '09:00')).toBe(2);
    expect((await box('fuel-hr|')).map((x) => x.body)).toEqual(Array(2).fill('ส่ง จ. 22 ก.พ. ก่อน 12:00 · พิมพ์เอกสาร เซ็นให้ครบ 3 คน'));
  });

  it('รอบที่ไม่มีรายการ = ไม่เตือน · ลบเวลา = ไม่เตือน', async () => {
    expect(await tick('2027-03-19', '09:00')).toBe(0);   // รอบ 21 ก.พ. – 20 มี.ค. ยังไม่มีรายการ
    await t.q("update public.fuel_cfg set rm_hr = ''");
    expect(await tick('2027-02-18', '09:01')).toBe(0);
    await t.q("update public.fuel_cfg set rm_hr = '09:00'");
  });

  it('วันส่ง HR แบบเดียวกับ fuel.js dueOf (เลื่อนไปข้างหน้า / ย้อนหลัง · วันส่งน้อยกว่าวันปิดรอบ = เดือนถัดไป)', async () => {
    const due = async (end, patch) => (await t.q(`select to_char(team_private.fuel_due($1::date, jsonb_populate_record(f, $2::jsonb)), 'YYYY-MM-DD') d
      from public.fuel_cfg f`, [end, JSON.stringify(patch)]))[0].d;
    expect(await due('2027-02-20', {})).toBe('2027-02-22');
    expect(await due('2027-05-20', {})).toBe('2027-05-24');                       // 22 พ.ค. 70 = ส. → จ. 24
    expect(await due('2027-05-20', { due_shift: 'prev' })).toBe('2027-05-21');   // → ศ. 21
    expect(await due('2027-01-25', { end_day: 25, due_day: 5 })).toBe('2027-02-05');
  });
});

describe('ตัวเตือนเติมน้ำมันพัง เตือนปิดกะยังไปตามปกติ', () => {
  it('fuel_tick error → tick ยังทำงาน (เตือนปิดกะของวันนั้นเข้าคิว)', async () => {
    await t.as('owner');
    await t.q("delete from public.team_push_outbox");
    await t.q("insert into public.team_remind_cfg (id, before_end, lead_after) values (1, 15, 15) on conflict (id) do nothing");
    await plan(TODAY, [EA, EB, EC, EL, EX]);
    await t.q("alter table public.fuel_cfg rename column rm_arr to rm_arr_x");
    try {
      expect(await tick(TODAY, '15:45')).toBe(4);       // ทุกคนในกะเช้าที่มีเครื่อง: เอ ซี แอล เอ็กซ์
    } finally {
      await t.q("alter table public.fuel_cfg rename column rm_arr_x to rm_arr");
    }
  });
});
