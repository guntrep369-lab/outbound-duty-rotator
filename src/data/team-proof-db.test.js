/**
 * ผลของแอป ฝั่งฐาน (team_v46_proof): เก็บยอดรายวันก่อนใบถูกลบ · เก็บแล้วไม่ขยับ · เก็บไม่ได้ก็ไม่ลบและโหลดไฟล์ต่อได้ · อยู่ในไฟล์สำรอง · ใครเปิดได้
 * กติกาการนับ เทียบฐานจริงกับโหมดซ้อม อยู่ใน team-scan-db.test.js · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

const U = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = U(1), LEAD = U(2), STAFF = U(3), VIEW = U(4), OUT = U(5), uuid = () => globalThis.crypto.randomUUID();
const dayOf = (t) => new Date(t + 7 * 36e5).toISOString().slice(0, 10), day = (n) => dayOf(Date.now() + n * 864e5), at = (n, hm) => new Date(day(n) + 'T' + hm + ':00+07:00').toISOString();
let pg;
const call = async (who, sql, args = []) => { await pg.as(who); return (await pg.q('select ' + sql + ' r', args.map((a) => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a))))[0].r; };
const fail = async (...a) => { try { await call(...a); } catch (e) { return e.code + ' ' + e.message; } return null; };
const own = async (sql, args) => { await pg.as('owner'); return pg.q(sql, args); };
const load = (ls) => call(HEAD, 'public.scan_load($1, 0)', [{ id: uuid(), name: 'ก.xlsx', names: { BED: 'ที่นอน ตัวอย่าง', PIL: 'หมอน ตัวอย่าง' }, labels: ls }]);
const lab = (id, n, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', day: day(n), items: [{ s: 'PIL', q: 1 }], ...o });
const proof = (a, b, who = HEAD) => call(who, 'public.scan_proof($1, $2)', [day(a), day(b)]);
/** ตรวจเสร็จเมื่อ n วันก่อน — เวลาที่เก่ากว่า 7 วันส่งผ่านเครื่องยิงไม่ได้ ใส่ในฐานตรง ๆ */
const done = (id, n, hm, got = { PIL: 1 }) => own("update public.scan_label set st = 'done', got = $2::jsonb, at = $3, up_at = $3 where id = $1", [id, got, at(n, hm)]);
const evt = (k, l, n, hm, s, want) => own('insert into public.scan_ev (id, label, k, s, x, sn, t, at) values (gen_random_uuid(), $1, $2, $3, $4::jsonb, $5, $6, $6)', [l, k, s, want ? { want } : {}, 'โต๊ะ 1', at(n, hm)]);

beforeAll(async () => {
  pg = await teamPg([HEAD, LEAD, STAFF, VIEW, OUT].map((u) => [u, u.slice(-1) + '@x.co']));
  for (const [u, r] of [[HEAD, 'head'], [LEAD, 'lead'], [STAFF, 'staff'], [VIEW, 'viewer']]) await own('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', r, r]);
  await call(HEAD, 'public.scan_conf($1, 0)', [{ trucks: { KEX: '15:00' } }]);
  await own('update public.scan_state set prune_day = $1', [day(0)]);                          // ยังไม่ให้เก็บยอดตอนใส่ใบ ใบยังไม่ได้ตรวจ
  await load([lab('A1', -100), lab('A2', -100), lab('A3', -100), lab('B1', -12), lab('C1', -8), lab('C2', -8)]);
  await done('A1', -100, '14:00'); await done('A2', -100, '15:30'); await done('A3', -100, '16:00', {}); await done('B1', -12, '14:00'); await done('C1', -8, '14:00');
  await evt('size', 'A1', -100, '13:50', 'BED', 'PIL'); await evt('over', 'A1', -100, '13:51', 'PIL');
}, 60000);

describe('ยอดรายวันเก็บไว้ก่อนใบถูกลบ', () => {
  const A = { scan: 2, pass: 1, hand: 0, left: 0, h: { 14: [1, 0], 15: [1, 0], 16: [0, 1] }, car: { KEX: [2, 1] }, bad: [{ k: 'size', n: 1, o: 'SO-A1', s: 'BED', t: expect.any(String), w: 'PIL' }], over: 1, loose: 0 };
  it('วันที่ผ่านไป 10 วันเก็บ วันใหม่กว่านั้นยังคิดสด · ใบเก่าถูกลบแล้วยอดเดิมยังอยู่ครบ', async () => {
    expect((await proof(-100, -100)).days).toEqual([{ d: day(-100), ...A }]); await own("update public.scan_state set prune_day = null"); await load([lab('Z1', 0)]);
    expect((await own('select d::text from public.scan_sum order by d')).map((x) => x.d)).toEqual([day(-100), day(-12)]); expect((await own("select count(*)::int n from public.scan_label where id like 'A%'"))[0].n).toBe(0);
    const r = await proof(-100, 0); expect(r.days[0]).toEqual({ d: day(-100), ...A }); expect(r.names).toEqual({ BED: 'ที่นอน ตัวอย่าง', PIL: 'หมอน ตัวอย่าง' });
    expect(r.days.map((x) => [x.d, x.scan, x.left])).toEqual([[day(-100), 2, 0], [day(-12), 1, 0], [day(-8), 1, 1]]);
  });
  it('เปลี่ยนเวลารถทีหลัง ผลที่เก็บแล้วไม่เปลี่ยน · วันที่ยังไม่เก็บคิดตามเวลาใหม่', async () => {
    await call(HEAD, 'public.scan_conf($1, 0)', [{ trucks: { KEX: '13:00' } }]); const r = await proof(-100, 0);
    expect(r.days.map((x) => x.car.KEX)).toEqual([[2, 1], [1, 0], [1, 1]]); expect(r.trucks).toEqual({ KEX: '13:00' });
  });
  it('รันซ้ำวันถัดไป: เก็บต่อจากวันล่าสุด ไม่ทับของเดิม', async () => {
    await own("update public.scan_sum set v = v || '{\"scan\": 99}' where d = $1", [day(-12)]); await own("update public.scan_label set day = day - 3, at = at - interval '3 days' where id in ('C1', 'C2')"); await own('update public.scan_state set prune_day = null'); await load([lab('Z2', 0)]);
    expect((await own('select d::text, (v ->> \'scan\')::int n from public.scan_sum order by d')).map((x) => [x.d, x.n])).toEqual([[day(-100), 2], [day(-12), 99], [day(-11), 1]]);
  });
  it('เก็บยอดไม่ได้: วันนั้นไม่ลบอะไร แต่โหลดไฟล์ได้ตามปกติ', async () => {
    await own("update public.scan_label set up_at = now() - interval '95 days' where id = 'B1'"); await own('update public.scan_state set prune_day = null'); await own("alter table public.scan_sum add constraint stop check (d < '2000-01-01') not valid");
    await own("update public.scan_label set day = $1, at = at where id = 'C2'", [day(-10)]); expect((await load([lab('Z3', 0)])).sum.add).toEqual(['Z3']);
    expect((await own("select count(*)::int n from public.scan_label where id = 'B1'"))[0].n).toBe(1); expect((await own('select prune_day from public.scan_state'))[0].prune_day).toBe(null);
    await own('alter table public.scan_sum drop constraint stop'); await load([lab('Z4', 0)]); expect((await own("select count(*)::int n from public.scan_label where id = 'B1'"))[0].n).toBe(0);
  });
  it('อยู่ในไฟล์สำรอง กู้กลับเฉพาะวันที่หายไป', async () => {
    const f = await call(HEAD, 'public.scan_backup()'), was = await own('select d::text, v from public.scan_sum order by d'), g = f.find((x) => x.k === 'scan/sum'); expect(g.v.map((x) => x.d)).toEqual(was.map((x) => x.d));
    await own('delete from public.scan_sum where d = $1', [day(-100)]); await own("update public.scan_sum set v = v || '{\"pass\": 7}' where d = $1", [day(-12)]); expect((await call(HEAD, 'public.scan_restore($1)', [[g]])).more).toBe(1);
    const now = await own('select d::text, v from public.scan_sum order by d'); expect(now[0]).toEqual(was[0]); expect(now[1].v.pass).toBe(7);
  });
  it('เปิดได้เฉพาะหัวหน้า หัวหน้ากะ ดูอย่างเดียว · ตารางกับตัวช่วยเรียกตรงไม่ได้ · ช่วงวันผิดบอกตรง ๆ', async () => {
    for (const u of [LEAD, VIEW]) expect((await proof(-100, 0, u)).days.length).toBeGreaterThan(0);
    for (const u of [STAFF, OUT]) expect(await fail(u, 'public.scan_proof($1, $2)', [day(-1), day(0)])).toBe('42501 เฉพาะหัวหน้า');
    expect(await fail('anon', 'public.scan_proof($1, $2)', [day(-1), day(0)])).toMatch(/permission denied/);
    for (const f of ['team_private.scan_sum_keep()', "(select count(*) from team_private.scan_sum_of('2030-01-01', '2030-01-02'))", '(select count(*) from public.scan_sum)']) expect(await fail(HEAD, f), f).toMatch(/permission denied/);
    for (const [a, b] of [[day(0), day(-1)], [day(-101), day(0)], [null, day(0)]]) expect(await fail(HEAD, 'public.scan_proof($1, $2)', [a, b])).toBe('P0001 ช่วงวันไม่ถูก');
  });
});
