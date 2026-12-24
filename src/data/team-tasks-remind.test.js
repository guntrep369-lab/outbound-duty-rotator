// เตือนงานหัวหน้าเข้ามือถือ (team_v17_task_remind)
//  • TeamTasks.plan: กำหนดที่ยังไม่ติ๊ก ที่เครื่องหัวหน้าส่งขึ้นฐาน
//  • team_private.task_tick บน Postgres จริง (PGlite): วันละข้อความ · เลยกำหนด / วันนี้ / พรุ่งนี้ · ติ๊กแล้วหยุด · เฉพาะหัวหน้า
//  • โหมดซ้อม (TeamRemind.mem) ได้ผลเหมือน SQL ทุกขั้น
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg, SQL } from './team-pg.js';

for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/team-db.js', 'team/team-tasks.js', 'team/team-remind.js']) {
  new Function('window', fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8'))(globalThis);
}
const T = globalThis.TeamDB, RM = globalThis.TeamRemind, TK = globalThis.TeamTasks;
const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const TODAY = RM.today(), D = (n) => RM.addDays(TODAY, n);
const row = (n, id, title) => ({ key: D(n) + '|' + id, due: D(n), title: title || 'งาน ' + id });
const task = (o) => ({ id: 'a', name: 'สรุปยอด', rule: 'month', day: 5, since: '2026-12-01', ...o });

describe('TeamTasks.plan — กำหนดที่ส่งให้ตัวเตือน', () => {
  const now = new Date(2026, 11, 20, 8, 0);
  it('เลยกำหนด + ล่วงหน้า · ติ๊ก / ข้ามแล้วไม่ส่ง · งานที่ปิดไว้ไม่ส่ง · เรียงตามกำหนด', () => {
    const d = { headTasks: [task(), task({ id: 'b', name: 'สั่งกล่อง', day: 21 }), task({ id: 'c', day: 22, on: false })],
      headDone: { '2027-01|a': { by: 'ก', at: 1 }, '2027-02|b': { by: 'ก', at: 1, skip: true } } };
    const p = TK.plan(d, now);
    expect(p.slice(0, 4)).toEqual([{ key: '2026-12|a', due: '2026-12-05', title: 'สรุปยอด' }, { key: '2026-12|b', due: '2026-12-21', title: 'สั่งกล่อง' },
      { key: '2027-01|b', due: '2027-01-21', title: 'สั่งกล่อง' }, { key: '2027-02|a', due: '2027-02-05', title: 'สรุปยอด' }]);
    expect(p.some((x) => x.key.endsWith('|c'))).toBe(false);
    expect(p.at(-1).due <= '2027-05-19').toBe(true);
  });
  it('วันโปรบอกชื่อวัน · key เป็นวันโปร กำหนดก่อนหน้า', () => {
    const p = TK.plan({ headTasks: [task({ id: 'brief', name: 'บรีฟทีม', rule: 'pro', before: 2, set: 'double' })] }, now);
    expect(p.find((x) => x.key === '2027-02-02|brief')).toEqual({ key: '2027-02-02|brief', due: '2027-01-31', title: 'บรีฟทีม (2.2)' });
  });
  it('งานทุกวันไม่เกินที่ฐานรับ (500 รอบ)', () => {
    const daily = [1, 2, 3, 4].map((i) => task({ id: 'd' + i, rule: 'days', every: 1, start: '2026-10-01', since: '2026-10-01' }));
    expect(TK.plan({ headTasks: daily }, now)).toHaveLength(400);
  });
  it('ค่าเริ่มต้นทั้งชุดผ่านกฎของฐาน', () => {
    TK.plan({}, now).forEach((x) => { expect(x.key).toMatch(/^\d{4}-\d{2}(-\d{2})?\|./); expect(x.title.length).toBeLessThanOrEqual(120); });
  });
  it('ส่งขึ้นฐาน: เฉพาะหัวหน้า · ไม่ส่งซ้ำถ้าไม่เปลี่ยน · ติ๊กแล้วส่งใหม่', async () => {
    const box = {}, store = { getItem: (k) => box[k] || null, setItem: (k, v) => { box[k] = v; } }, sent = [];
    const api = { mode: 'live', taskPlanSet: async (r) => { sent.push(r.length); return r.length; } }, d = {};
    expect(await RM.syncTasks(api, d, 'lead', store)).toBe(false);
    expect(await RM.syncTasks(api, d, 'head', store)).toBe(true);
    expect(await RM.syncTasks(api, d, 'head', store)).toBe(false);
    const k = TK.plan(d, new Date())[0].key;
    TK.mark(d, k, 'ก', 1);
    expect(await RM.syncTasks(api, d, 'head', store)).toBe(true);
    expect(sent[1]).toBe(sent[0] - 1);
  });
});

describe('ตัวเตือนบน Postgres จริง', () => {
  const HEAD = U(1), HEAD2 = U(2), LEAD = U(3), STAFF = U(4);
  let t;
  const tick = async (day, hm) => { await t.as('owner'); return (await t.q('select team_private.tick($1::timestamptz) n', [day + 'T' + hm + ':00+07:00']))[0].n; };
  const out = async () => { await t.as('owner'); return t.q("select user_id, title, body, url, tag from public.team_push_outbox where kind = 'task' order by id"); };
  const planSet = async (rows) => { await t.as(HEAD); return (await t.q('select public.team_task_plan_set($1::jsonb) n', [JSON.stringify(rows)]))[0].n; };
  const set = async (hm) => { await t.as(HEAD); await t.q('select public.team_task_set($1::jsonb)', [JSON.stringify({ rm_at: hm })]); };
  const done = async (key, v) => { await t.as('owner');
    await t.q(`insert into public.team_kv (k, v, rev) values ($1, $2::jsonb, 1) on conflict (k) do update set v = excluded.v`, ['roster/headDone/' + key.slice(0, 7), JSON.stringify({ [key]: v })]); };

  beforeAll(async () => {
    t = await teamPg([[HEAD, 'a@t.test'], [HEAD2, 'b@t.test'], [LEAD, 'c@t.test'], [STAFF, 'd@t.test']]);
    await t.db.exec(SQL);   // วางซ้ำได้
    for (const [id, m, r] of [[HEAD, 'a', 'head'], [HEAD2, 'b', 'head'], [LEAD, 'c', 'lead'], [STAFF, 'd', 'staff']]) {
      await t.q('insert into public.team_members (user_id, email, name, role, by) values ($1, $2, $3, $4, $5)', [id, m + '@t.test', m, r, 'เทสต์']);
      if (id !== HEAD2) await t.q("insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)", [id, 'https://push.test/' + m, 'B'.repeat(87), 'a'.repeat(22)]);
    }
  }, 60000);
  beforeEach(async () => { await t.as('owner'); await t.db.exec('delete from public.team_push_outbox; delete from public.team_kv; delete from public.team_task_due;'); await set('09:00'); });

  it('ก่อนเวลาไม่เตือน · ถึงเวลาเตือนครั้งเดียว เฉพาะหัวหน้าที่เปิดรับ · รวมทุกงานในข้อความเดียว', async () => {
    expect(await planSet([row(-3, 'a', 'สรุปยอดส่งออก'), row(0, 'b', 'สั่งกล่อง'), row(1, 'c', 'บรีฟทีม (12.12)'), row(2, 'd')])).toBe(4);
    expect(await tick(TODAY, '08:55')).toBe(0);
    expect(await tick(TODAY, '09:00')).toBe(1);
    expect(await tick(TODAY, '09:05')).toBe(0);
    expect(await out()).toEqual([{ user_id: HEAD, title: '📌 งานหัวหน้า · เลยกำหนด 1', url: './#tasks', tag: 'task|' + TODAY,
      body: 'วันนี้: สั่งกล่อง · พรุ่งนี้: บรีฟทีม (12.12) · เลย 3 วัน: สรุปยอดส่งออก' }]);
  });
  it('ตัวจับเวลาสะดุดไม่เกิน 3 ชม. ยังเตือนทัน · เกินนั้นรอพรุ่งนี้', async () => {
    await planSet([row(0, 'a')]);
    expect(await tick(TODAY, '12:00')).toBe(0);
    expect(await tick(TODAY, '11:55')).toBe(1);
  });
  it('ก่อน 1 วัน → วันกำหนด → เลยกำหนดเตือนทุกวัน จนกว่าจะติ๊ก (ดูสดจาก headDone แม้กำหนดยังไม่ส่งใหม่)', async () => {
    const r = row(1, 'a', 'สั่งข้าว');
    await planSet([r]);
    for (const [n, body] of [[0, 'พรุ่งนี้: สั่งข้าว'], [1, 'วันนี้: สั่งข้าว'], [2, 'เลย 1 วัน: สั่งข้าว'], [3, 'เลย 2 วัน: สั่งข้าว']]) {
      expect(await tick(D(n), '09:00'), body).toBe(1);
      expect((await out()).at(-1).body).toBe(body);
    }
    await done(r.key, { by: 'a', at: 1 });
    expect(await tick(D(4), '09:00')).toBe(0);
    await done(r.key, null);                       // ยกเลิกติ๊ก = เตือนต่อ
    expect(await tick(D(4), '09:00')).toBe(1);
    await done(r.key, { by: 'a', at: 1, skip: true });
    expect(await tick(D(5), '09:00')).toBe(0);
  });
  it('งานครั้งเดียวที่หัวหน้าพิมพ์เพิ่ม: เตือนล่วงหน้า 1 วัน → วันกำหนด → ติ๊กแล้วหยุด · เลื่อนวันแล้วเตือนตามวันใหม่', async () => {
    const d = { headTasks: [] }, now = new Date(TODAY + 'T10:00:00');
    let k = TK.addOnce(d, 'ส่งเอกสารให้ HR', D(1), now);
    expect(TK.plan(d, now)).toEqual([{ key: k, due: D(1), title: 'ส่งเอกสารให้ HR' }]);
    expect(await planSet(TK.plan(d, now))).toBe(1);
    expect(await tick(TODAY, '09:00')).toBe(1);
    expect((await out()).at(-1).body).toBe('พรุ่งนี้: ส่งเอกสารให้ HR');
    k = TK.setOnce(d, k.slice(11), 'ส่งเอกสารให้ HR', D(3));
    expect(await planSet(TK.plan(d, now))).toBe(1);
    expect(await tick(D(1), '09:00')).toBe(0);
    expect(await tick(D(3), '09:00')).toBe(1);
    expect((await out()).at(-1).body).toBe('วันนี้: ส่งเอกสารให้ HR');
    await done(k, { by: 'a', at: 1 });
    expect(await tick(D(4), '09:00')).toBe(0);
    TK.mark(d, k, 'a', 1);
    expect(TK.plan(d, now)).toEqual([]);
  });
  it('งานรายเดือน (key เป็นเดือน) ติ๊กแล้วหยุด · ไม่มีงานถึงกำหนด = ไม่เตือน', async () => {
    const key = TODAY.slice(0, 7) + '|ship';
    await planSet([{ key, due: TODAY, title: 'สรุปยอด' }, row(5, 'z')]);
    await done(key, { by: 'a', at: 1 });
    expect(await tick(TODAY, '09:00')).toBe(0);
  });
  it('งานเยอะ / ชื่อยาว: บอก 3 งานแรก + จำนวนที่เหลือ ไม่เกิน 140 ตัว', async () => {
    await planSet([1, 2, 3, 4, 5].map((i) => row(-90 + i, 'x' + i, 'ก'.repeat(80))));
    expect(await tick(TODAY, '09:00')).toBe(1);
    const o = (await out())[0];
    expect(o.title).toBe('📌 งานหัวหน้า · เลยกำหนด 5');
    expect(o.body).toMatch(/^เลย 89 วัน: ก{27}… · เลย 88 วัน: ก{27}… · เลย 87 วัน: ก{27}… · \+2 งาน$/);
    expect(Array.from(o.body).length).toBeLessThanOrEqual(140);
    // งานของวันนี้ไม่ถูกงานค้างบัง
    await planSet([...[1, 2, 3, 4].map((i) => row(-i, 'x' + i)), row(0, 'now', 'สั่งข้าว')]);
    await t.as('owner'); await t.db.exec('delete from public.team_push_outbox');
    await tick(TODAY, '09:00');
    expect((await out())[0].body).toBe('วันนี้: สั่งข้าว · เลย 4 วัน: งาน x4 · เลย 3 วัน: งาน x3 · +2 งาน');
  });
  it('ปิดเตือน (ว่าง) = ไม่เตือน · เปลี่ยนเวลามีผลทันที', async () => {
    await planSet([row(0, 'a')]);
    await set('');
    expect(await tick(TODAY, '09:00')).toBe(0);
    await set('07:30');
    expect(await tick(TODAY, '07:30')).toBe(1);
  });
  it('task_tick พัง เตือนเรื่องอื่นยังทำงาน (tick ไม่ล้ม)', async () => {
    await t.as('owner');
    await t.db.exec('alter table public.team_task_due rename to team_task_due_x');
    expect(await tick(TODAY, '09:00')).toBe(0);
    await t.db.exec('alter table public.team_task_due_x rename to team_task_due');
  });
  it('ตารางอ่านตรงไม่ได้ · คนนอกเรียกไม่ได้ · ตัวช่วยเรียกผ่านเว็บไม่ได้', async () => {
    await t.as(HEAD);
    for (const tb of ['team_task_cfg', 'team_task_due']) expect(await t.err('select * from public.' + tb), tb).toMatch(/permission denied/);
    expect(await t.err('select team_private.task_tick(now())')).toMatch(/permission denied/);
    await t.as('anon');
    for (const f of ['team_task_get()', "team_task_set('{}'::jsonb)", "team_task_plan_set('[]'::jsonb)"]) expect(await t.err('select public.' + f), f).toMatch(/permission denied/);
  });
});

/* ══ โหมดซ้อม = ของจริง ══ */
const PEOPLE = { a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head'], b: [U(2), 'b@t.test', 'ฝน', 'lead'], c: [U(3), 'c@t.test', 'ต้น', 'staff'], x: [U(5), 'x@t.test', '', null] };
async function pgSide() {
  const pg = await teamPg(Object.values(PEOPLE).map((p) => [p[0], p[1]]));
  for (const [uid, email, name, role] of Object.values(PEOPLE)) if (role) await pg.q('insert into public.team_members (user_id, email, name, role, by) values ($1, $2, $3, $4, $5)', [uid, email, name, role, 'เทสต์']);
  let cur = null;
  const team = { mode: 'pg', async rpc(name, args) {
    await pg.as(cur);
    const keys = Object.keys(args || {}), vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
    try { return (await pg.db.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
  } };
  return { api: RM.supa(team), login: async (who) => { cur = PEOPLE[who][0]; } };
}
async function demoSide() {
  const team = T.mem(null);
  for (const k of Object.keys(PEOPLE)) await team.signUp(PEOPLE[k][1], 'pass123');
  await team.signIn(PEOPLE.a[1], 'pass123'); await team.claimHead(PEOPLE.a[2]);
  await team.kvSave([{ k: 'roster/employees', v: [{ name: 'ต้น ใจดี' }], base: 0 }]);
  for (const k of ['b', 'c']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.a[1], 'pass123');
  for (const r of await team.requests()) { const p = Object.values(PEOPLE).find((x) => x[1] === r.email); await team.approve(r.user_id, p[3], p[3] === 'staff' ? 'ต้น ใจดี' : null); }
  return { api: RM.mem(team, null), login: (who) => team.signIn(PEOPLE[who][1], 'pass123') };
}
const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => (k === 'at' || k === 'plan_at') && x ? 'T' : x));
async function story({ api, login }) {
  const out = [], step = async (label, fn) => { try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); } };
  for (const [who, l] of [['x', 'คนนอก'], ['c', 'พนักงาน'], ['b', 'หัวหน้ากะ']]) {
    await login(who);
    await step(l + ' อ่าน', () => api.taskGet());
    await step(l + ' ตั้งเวลา', () => api.taskSet({ rm_at: '08:00' }));
    await step(l + ' ส่งกำหนด', () => api.taskPlanSet([row(0, 'a')]));
  }
  await login('a');
  await step('อ่าน (ค่าเริ่ม)', () => api.taskGet());
  for (const v of ['9:00', '24:00', '09:60', 9, null, ' 09:00']) await step('ตั้งเวลาผิด ' + JSON.stringify(v), () => api.taskSet({ rm_at: v }));
  await step('ตั้งไม่ใช่ก้อน', () => api.taskSet([]));
  await step('ตั้งเวลา', () => api.taskSet({ rm_at: '08:30' }));
  await step('ปิด', () => api.taskSet({ rm_at: '' }));
  await step('ส่งกำหนด ซ้ำ key', () => api.taskPlanSet([row(0, 'a'), row(0, 'a', 'ซ้ำ'), row(3, 'b')]));
  await step('ส่งกำหนด ว่าง', () => api.taskPlanSet([]));
  for (const [l, bad] of Object.entries({ key: { key: 'x|a' }, keyยาว: { key: TODAY + '|' + 'a'.repeat(80) }, ไม่มีชื่อ: { title: ' ' }, วันเพี้ยน: { due: '2026-02-31' }, ไกลไป: { due: D(400) }, เก่าไป: { due: D(-200) } })) {
    await step('ส่งกำหนด ผิด ' + l, () => api.taskPlanSet([{ ...row(0, 'a'), ...bad }]));
  }
  await step('ส่งกำหนด ไม่ใช่รายการ', () => api.taskPlanSet({}));
  await step('ส่งกำหนด เกิน 500', () => api.taskPlanSet(Array.from({ length: 501 }, (_, i) => row(0, 'n' + i))));
  await step('อ่านหลังสุด', () => api.taskGet());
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
    for (const w of ['คนนอก', 'พนักงาน', 'หัวหน้ากะ']) for (const s of ['อ่าน', 'ตั้งเวลา', 'ส่งกำหนด']) expect(r[w + ' ' + s], w + s).toBe('ERR เฉพาะหัวหน้า');
    expect(r['อ่าน (ค่าเริ่ม)']).toMatchObject({ rm_at: '09:00', plan_at: null });
    pg.filter((x) => /^ตั้งเวลาผิด|^ตั้งไม่ใช่/.test(x[0])).forEach((x) => expect(x[1], x[0]).toMatch(/^ERR เวลาเตือนต้องเป็นแบบ/));
    pg.filter((x) => /^ส่งกำหนด (ผิด|ไม่ใช่|เกิน)/.test(x[0])).forEach((x) => expect(x[1], x[0]).toBe('ERR กำหนดงานไม่ถูกต้อง'));
    expect(r['ตั้งเวลา']).toMatchObject({ rm_at: '08:30', by: 'หัวหน้า ก' });
    expect([r['ส่งกำหนด ซ้ำ key'], r['ส่งกำหนด ว่าง']]).toEqual([2, 0]);
    expect(r['อ่านหลังสุด']).toMatchObject({ rm_at: '', plan_at: 'T' });
  });
});

describe('หน้าแอป', () => {
  const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
  it('ส่งกำหนดขึ้นฐานหลังดึง / บันทึกเสร็จเท่านั้น · แถวตั้งเวลาอยู่ในแท็บงานหัวหน้า', () => {
    const h = read('index.html');
    expect(h).toMatch(/state === 'readonly'\) \{ pulledAt = Date\.now\(\); taskUp\(\); \}/);
    expect(h.match(/taskUp\(\)/g)).toHaveLength(2);
    expect(h.indexOf('id="tk-rm"')).toBeGreaterThan(h.indexOf('id="t-tasks"'));
    expect(h.indexOf('id="tk-rm"')).toBeLessThan(h.indexOf('id="t-team"'));
  });
  it('แจ้งเตือนของวันใหม่แทนของเมื่อวาน', async () => {
    const on = {}, shown = [];
    new Function('self', read('sw.js'))({ addEventListener: (k, f) => { on[k] = f; }, registration: { scope: 'https://x.test/team/', showNotification: async (t, o) => shown.push(o) } });
    const push = (d) => on.push({ data: { json: () => d }, waitUntil: () => {} });
    push({ kind: 'task', tag: 'task|2026-12-20', url: './#tasks' }); push({ kind: 'end', tag: 'end|x', url: 'shiftlog/' });
    expect(shown.map((o) => [o.tag, o.data.url])).toEqual([['task', 'https://x.test/team/#tasks'], ['end|x', 'https://x.test/team/shiftlog/']]);
    // ประกาศทีม: เตือนซ้ำแทนอันเดิมของประกาศเดียวกัน คนละประกาศไม่ทับกัน
    shown.length = 0;
    push({ kind: 'ann', tag: 'ann|a1', url: './#ann' }); push({ kind: 'ann', tag: 'ann|a1|2', url: './#ann' }); push({ kind: 'ann', tag: 'ann|b2', url: './#ann' });
    expect(shown.map((o) => [o.tag, o.data.url])).toEqual([['ann|a1', 'https://x.test/team/#ann'], ['ann|a1', 'https://x.test/team/#ann'], ['ann|b2', 'https://x.test/team/#ann']]);
  });
});
