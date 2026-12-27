/**
 * ก้อน kpi/… (หน้า KPI ทีม · team_v35_kpi) — หัวหน้าบันทึกได้คนเดียว · หัวหน้ากะเปิดดูได้ · พนักงานไม่เห็นและบันทึกไม่ได้
 * โหมดซ้อม (team-db.js) กับ Postgres จริง (PGlite + supabase/team.sql) ต้องได้ผลตรงกันทุกขั้น
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { teamPg } from './team-pg.js';

const win = {};
new Function('window', readFileSync(new URL('../../public/team/team-db.js', import.meta.url), 'utf8'))(win);
const T = win.TeamDB, U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const WHO = [['head', U(1), 'หัวหน้า', 'head'], ['lead', U(2), 'ฝน', 'lead'], ['viewer', U(3), 'ผู้ดู', 'viewer'], ['staff', U(4), 'ต้น', 'staff']];
const EMP = [{ name: 'สมชาย ใจดี', nick: 'ต้น' }];

async function mems() {
  const box = new Map(), m = T.mem({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }), out = {};
  for (const [r, , nm] of WHO) { await m.signUp(r + '@t.test', 'pass123'); await (r === 'head' ? m.claimHead(nm) : m.request(nm)); }
  await m.signIn('head@t.test', 'pass123'); await m.kvSave([{ k: 'roster/employees', v: EMP, base: 0 }]);
  for (const q of await m.requests()) { const w = WHO.find((x) => x[0] + '@t.test' === q.email); await m.approve(q.user_id, w[3], w[0] === 'staff' ? 'สมชาย ใจดี' : undefined); }
  for (const [r] of WHO) out[r] = Object.fromEntries(['kvGet', 'kvSave', 'kvSince'].map((k) => [k, async (...a) => { await m.signIn(r + '@t.test', 'pass123'); return m[k](...a); }]));
  return out;
}
async function pgs() {
  const pg = await teamPg(WHO.map(([r, id]) => [id, r + '@t.test'])), out = {};
  await pg.as(U(1)); await pg.q("select public.team_claim_first_head('หัวหน้า')");
  await pg.q('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/employees', v: EMP, base: 0 }])]);
  for (const [r, id, nm, role] of WHO.slice(1)) {
    await pg.as(id); await pg.q('select public.team_request($1)', [nm]);
    await pg.as(U(1)); await pg.q('select public.team_approve($1, $2, $3)', [id, role, r === 'staff' ? 'สมชาย ใจดี' : null]);
  }
  for (const [r, id] of WHO) {
    const run = async (sql, args) => { await pg.as(id); try { return await pg.q(sql, args); } catch (x) { throw new Error(T.thai(x)); } };
    out[r] = {
      kvGet: (keys) => run('select * from public.team_kv where k = any($1::text[]) order by k', [keys]),
      kvSince: (rev) => run('select * from public.team_kv where rev > $1 order by rev', [rev]),
      kvSave: async (items, by) => (await run('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by || '']))[0].r,
    };
  }
  return out;
}
async function story(db) {
  const out = {}, step = async (n, f) => { try { out[n] = await f(); } catch (x) { out[n] = 'ERR ' + x.message; } };
  const KEYS = ['kpi/cfg', 'kpi/old', 'kpi/safe'], save = (r, k, v, base = 0) => db[r].kvSave([{ k, v, base }]).then((x) => (x.conflict ? 'ชนกัน' : 'ok'));
  await step('หัวหน้าบันทึก', async () => [await save('head', 'kpi/cfg', { t: {}, cut: '2030-01-02' }), await save('head', 'kpi/old', { v: 1, days: { '2030-01-01': [1, 2, 3] } }), await save('head', 'kpi/safe', { items: [] })]);
  await step('บันทึกทับรุ่นเก่า', () => save('head', 'kpi/cfg', { t: {} }));
  for (const r of ['lead', 'viewer', 'staff']) {
    await step(r + ' เห็น', async () => (await db[r].kvGet(KEYS)).map((x) => x.k));
    await step(r + ' เห็นของใหม่', async () => (await db[r].kvSince(0)).map((x) => x.k).filter((k) => k.startsWith('kpi/')).sort());
    for (const k of KEYS) await step(r + ' บันทึก ' + k, () => save(r, k, { x: 1 }));
    await step(r + ' แอบส่งปนกับตารางกะ', () => db[r].kvSave([{ k: 'roster/ot/2030-01', v: {}, base: 0 }, { k: 'kpi/cfg', v: null, base: 0 }]).then(() => 'ok'));
  }
  await step('หัวหน้ากะยังบันทึกตารางกะได้', () => save('lead', 'roster/ot/2030-01', { '2030-01-01|สมชาย ใจดี': 1 }));
  await step('ของหัวหน้ายังอยู่', async () => (await db.head.kvGet(['kpi/cfg']))[0].v);
  return out;
}

describe('สิทธิ์ของก้อน kpi/…', () => {
  let a, b;
  beforeAll(async () => { a = await story(await mems()); b = await story(await pgs()); }, 60000);
  it('โหมดซ้อมกับฐานจริงได้ผลเท่ากันทุกขั้น', () => { expect(a).toEqual(b); });
  it('หัวหน้าบันทึกได้คนเดียว · หัวหน้ากะ ดูอย่างเดียว เปิดดูได้ · พนักงานไม่เห็น', () => {
    expect(b['หัวหน้าบันทึก']).toEqual(['ok', 'ok', 'ok']); expect(b['บันทึกทับรุ่นเก่า']).toBe('ชนกัน');
    for (const r of ['lead', 'viewer']) for (const n of [' เห็น', ' เห็นของใหม่']) expect(b[r + n], r).toEqual(['kpi/cfg', 'kpi/old', 'kpi/safe']);
    expect([b['staff เห็น'], b['staff เห็นของใหม่']]).toEqual([[], []]);
    for (const r of ['lead', 'viewer', 'staff']) for (const k of ['บันทึก kpi/cfg', 'บันทึก kpi/old', 'บันทึก kpi/safe', 'แอบส่งปนกับตารางกะ']) expect(b[r + ' ' + k], r + k).toMatch(/^ERR /);
    expect(b['lead บันทึก kpi/cfg']).toBe('ERR เฉพาะหัวหน้าบันทึกหน้า KPI ทีมได้');
    expect(b['หัวหน้ากะยังบันทึกตารางกะได้']).toBe('ok'); expect(b['ของหัวหน้ายังอยู่']).toEqual({ t: {}, cut: '2030-01-02' });
  });
});
