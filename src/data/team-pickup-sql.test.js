// ส่งมอบด่วน (team_v15_pickup) บน Postgres จริง (PGlite) — ตาราง pickup_rec + สิทธิ์ไฟล์ใน Storage bucket 'pickup'
// Storage จำลองแค่ตาราง storage.buckets / storage.objects พอให้ RLS ทำงาน (อัปโหลด = insert แถว · ลบ = delete แถว แบบที่ Storage API ทำ)
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด (เลขออเดอร์ ทะเบียน ชื่อ)
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { STUB, SQL } from './team-pg.js';

const STORAGE = `
create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
  name text not null, owner uuid, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;
`;

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), VIEW = U(3), A = U(4), B = U(5), OUT = U(6);
const ID1 = 'aaaaaaaa-1111-4111-8111-11111111111a', ID2 = 'bbbbbbbb-2222-4222-8222-22222222222b', ID3 = 'cccccccc-3333-4333-8333-33333333333c';
const FILES = ['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png'];

let db;
async function as(uid) {
  await db.exec('reset role');
  if (uid === 'owner') return;
  if (uid === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false)"); return; }
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
    [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]);
}
async function rpc(who, name, arg) {
  await as(who);
  const sql = arg === undefined ? `select public.${name}() r` : `select public.${name}($1) r`;
  const v = arg !== null && typeof arg === 'object' ? JSON.stringify(arg) : arg;
  return (await db.query(sql, arg === undefined ? [] : [v])).rows[0].r;
}
async function fail(...a) { try { await rpc(...a); } catch (e) { return e.message; } return null; }
async function q(who, sql, args = []) { await as(who); return (await db.query(sql, args)); }
async function qerr(who, sql, args = []) { try { await q(who, sql, args); } catch (e) { return e.message; } return null; }
/** อัปโหลด = แถวใหม่ใน storage.objects ผ่าน RLS (แบบที่ Storage API ทำในนามคนที่ล็อกอิน) */
const up = (who, name) => qerr(who, "insert into storage.objects (bucket_id, name, owner) values ('pickup', $1, auth.uid())", [name]);
const del = async (who, name) => (await q(who, "delete from storage.objects where bucket_id = 'pickup' and name = $1", [name])).affectedRows;
const age = (id, days) => q('owner', `update public.pickup_rec set at = now() - interval '${days} days' where id = $1`, [id]);

const base = (o = {}) => ({ id: ID1, kind: 'app', app: 'Lalamove', orders: ['cr-90001', ' CR-90002 ', 'cr-90001'], boxes: 3,
  plate: ' 1กก   1234 ', link: '', receiver: '  สมมติ   ใจดี ', files: FILES, dev_at: new Date().toISOString(), ...o });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(STORAGE);
  await db.exec(SQL);
  await db.exec(SQL);   // วางซ้ำได้ (bucket / policy ไม่ซ้ำ)
  for (const [id, email] of [[HEAD, 'h@t.test'], [LEAD, 'l@t.test'], [VIEW, 'v@t.test'], [A, 'a@t.test'], [B, 'b@t.test'], [OUT, 'o@t.test']]) {
    await db.query('insert into auth.users values ($1, $2)', [id, email]);
  }
  for (const [uid, email, name, role] of [[HEAD, 'h@t.test', 'หัวหน้า ก', 'head'], [LEAD, 'l@t.test', 'หัวหน้ากะ ข', 'lead'],
    [VIEW, 'v@t.test', 'คนดู', 'viewer'], [A, 'a@t.test', 'เอ', 'staff'], [B, 'b@t.test', 'บี', 'staff']]) {
    await db.query('insert into public.team_members (user_id, email, name, role, by) values ($1, $2, $3, $4, $5)', [uid, email, name, role, 'เทสต์']);
  }
}, 60000);

describe('ตาราง + bucket', () => {
  it('bucket pickup ส่วนตัว · รับแค่ JPEG / PNG ไม่เกิน 1 MB · policy 3 ตัว (อ่าน / ส่งขึ้น / ลบ) ไม่มีแก้', async () => {
    const b = (await q('owner', "select * from storage.buckets where id = 'pickup'")).rows;
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ public: false, file_size_limit: 1048576, allowed_mime_types: ['image/jpeg', 'image/png'] });
    const pol = (await q('owner', "select polname, polcmd from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'pickup%' order by polname")).rows;
    expect(pol).toEqual([{ polname: 'pickup_add', polcmd: 'a' }, { polname: 'pickup_drop', polcmd: 'd' }, { polname: 'pickup_read', polcmd: 'r' }]);
  });

  it('เขียนตารางตรง ๆ ไม่ได้ · คนนอกเรียกฟังก์ชันไม่ได้', async () => {
    expect(await qerr(A, "insert into public.pickup_rec (id, kind, orders, boxes, receiver, files) values ($1, 'self', '{X-1}', 1, 'x', '{}')", [ID3]))
      .toMatch('permission denied');
    expect(await qerr(HEAD, 'update public.pickup_rec set boxes = 2')).toMatch('permission denied');
    expect(await qerr(HEAD, 'delete from public.pickup_rec')).toMatch('permission denied');
    expect(await fail('anon', 'pickup_save', base())).toMatch('permission denied');
    expect(await fail('anon', 'pickup_due')).toMatch('permission denied');
    expect(await qerr('anon', 'select * from public.pickup_rec')).toMatch('permission denied');
  });
});

describe('บันทึกส่งมอบ (pickup_save)', () => {
  it('คนดูอย่างเดียว / คนนอกทีม บันทึกไม่ได้', async () => {
    expect(await fail(VIEW, 'pickup_save', base())).toBe('ไม่มีสิทธิ์บันทึกส่งมอบ');
    expect(await fail(OUT, 'pickup_save', base())).toBe('ไม่มีสิทธิ์บันทึกส่งมอบ');
  });

  it.each([
    [{ id: 'abc' }, 'รหัสรายการไม่ถูกต้อง'],
    [{ id: ID1.toUpperCase() }, 'รหัสรายการไม่ถูกต้อง'],
    [{ kind: 'truck' }, 'เลือกประเภท: แอปขนส่ง หรือ ลูกค้ารับเอง'],
    [{ app: '  ' }, 'เลือกแอปขนส่ง'],
    [{ app: 'x'.repeat(41) }, 'ชื่อแอปยาวเกิน 40 ตัว'],
    [{ orders: [] }, 'ใส่เลขออเดอร์อย่างน้อย 1 เลข'],
    [{ orders: ['  '] }, 'ใส่เลขออเดอร์อย่างน้อย 1 เลข'],
    [{ orders: ['CR'] }, 'เลขออเดอร์ "CR" ไม่ถูกต้อง'],
    [{ orders: ['ออเดอร์1'] }, 'เลขออเดอร์ "ออเดอร์1" ไม่ถูกต้อง'],
    [{ orders: Array.from({ length: 31 }, (_, i) => 'CR-' + (10000 + i)) }, 'ใส่เลขออเดอร์ได้ไม่เกิน 30 เลขต่อคัน'],
    [{ boxes: 0 }, 'จำนวนกล่องต้องเป็น 1–999'],
    [{ boxes: 1.5 }, 'จำนวนกล่องต้องเป็น 1–999'],
    [{ boxes: '3' }, 'จำนวนกล่องต้องเป็น 1–999'],
    [{ boxes: 1000 }, 'จำนวนกล่องต้องเป็น 1–999'],
    [{ plate: 'x'.repeat(21) }, 'ทะเบียนยาวเกิน 20 ตัว'],
    [{ link: 'lalamove.com/t/1' }, 'ลิงก์ติดตามต้องขึ้นต้นด้วย https://'],
    [{ link: 'https://a b' }, 'ลิงก์ติดตามต้องขึ้นต้นด้วย https://'],
    [{ bad: true, bad_note: 'x'.repeat(201) }, 'หมายเหตุกล่องยาวเกิน 200 ตัว'],
    [{ receiver: ' ' }, 'ใส่ชื่อผู้รับ'],
    [{ receiver: 'x'.repeat(61) }, 'ชื่อผู้รับยาวเกิน 60 ตัว'],
    [{ files: ['car.jpg', 'boxes.jpg', 'sign.png'] }, 'รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ'],
    [{ files: [...FILES, 'x7.jpg'] }, 'รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ'],
    [{ files: [...FILES, 'car.jpg'] }, 'รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ'],
    [{ files: [...FILES, '../x.jpg'] }, 'รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ'],
  ])('ผิดกฎ %j → %s', async (o, msg) => {
    expect(await fail(A, 'pickup_save', base(o))).toBe(msg);
  });

  it('พนักงานบันทึกได้ · ผู้ส่งมอบ = ชื่อบัญชี · เวลาเซิร์ฟเวอร์ · เลขออเดอร์ตัวใหญ่ ไม่ซ้ำ · ไม่มี uid ในผล', async () => {
    const before = Date.now();
    const r = await rpc(A, 'pickup_save', base({ by: 'ปลอมชื่อ', at: '2020-01-01T00:00:00Z', up_ok: true }));
    expect(r).toMatchObject({ id: ID1, kind: 'app', app: 'Lalamove', orders: ['CR-90001', 'CR-90002'], boxes: 3, plate: '1กก 1234',
      link: '', plate_ok: null, bad: false, bad_note: '', receiver: 'สมมติ ใจดี', files: FILES, up_ok: false, by: 'เอ', gone_at: null });
    expect(r).not.toHaveProperty('uid');
    expect(Date.parse(r.at)).toBeGreaterThanOrEqual(before - 5000);
    expect(r.dev_at).not.toBe(null);
  });

  it('ส่ง id เดิมซ้ำ = ได้รายการเดิม (ไม่เบิ้ล ไม่เปลี่ยน) · คนอื่นใช้ id นี้ไม่ได้', async () => {
    const a = (await q('owner', 'select at from public.pickup_rec where id = $1', [ID1])).rows[0].at;
    const r = await rpc(A, 'pickup_save', base({ boxes: 9, receiver: 'คนอื่น' }));
    expect(r).toMatchObject({ boxes: 3, receiver: 'สมมติ ใจดี' });
    expect(new Date(r.at).getTime()).toBe(new Date(a).getTime());
    expect(await fail(B, 'pickup_save', base())).toBe('รหัสรายการซ้ำกับของคนอื่น');
    expect((await q('owner', 'select count(*)::int n from public.pickup_rec')).rows[0].n).toBe(1);
  });

  it('ลูกค้ารับเอง ไม่มีชื่อแอป · มีลิงก์ = เก็บติ๊กทะเบียน · กล่องมีปัญหาเก็บหมายเหตุ · ไม่ติ๊กปัญหา = ทิ้งหมายเหตุ · เวลาเครื่องเพี้ยน = ไม่เก็บ', async () => {
    const r = await rpc(LEAD, 'pickup_save', base({ id: ID2, kind: 'self', app: 'Grab', link: 'https://example.test/track/1', plate_ok: true,
      bad: true, bad_note: ' มุมบุบ 1 กล่อง ', files: [...FILES, 'x1.jpg', 'x2.jpg'], dev_at: '2099-01-01T00:00:00Z' }));
    expect(r).toMatchObject({ kind: 'self', app: '', link: 'https://example.test/track/1', plate_ok: true, bad: true, bad_note: 'มุมบุบ 1 กล่อง',
      dev_at: null, by: 'หัวหน้ากะ ข', files: [...FILES, 'x1.jpg', 'x2.jpg'] });
    const r3 = await rpc(HEAD, 'pickup_save', base({ id: ID3, link: 'https://example.test/t', bad: false, bad_note: 'ไม่ควรเก็บ', dev_at: 'เมื่อวาน' }));
    expect(r3).toMatchObject({ plate_ok: false, bad: false, bad_note: '', dev_at: null, by: 'หัวหน้า ก' });
  });

  it('คนในทีมทุกสิทธิ์อ่านได้ · คนนอกทีมไม่เห็นอะไร', async () => {
    for (const who of [HEAD, LEAD, VIEW, A, B]) {
      expect((await q(who, 'select id from public.pickup_rec order by at')).rows, who).toHaveLength(3);
    }
    expect((await q(OUT, 'select id from public.pickup_rec')).rows).toEqual([]);
  });
});

describe('รูปใน Storage', () => {
  it('ส่งขึ้นได้เฉพาะเครื่องของคนที่บันทึก · เฉพาะไฟล์ที่แจ้งไว้ · ส่งซ้ำ = ซ้ำ (ทับไม่ได้)', async () => {
    expect(await up(A, ID1 + '/car.jpg')).toBe(null);
    expect(await up(B, ID1 + '/boxes.jpg')).toMatch('row-level security');      // พนักงานคนอื่น
    expect(await up(HEAD, ID1 + '/boxes.jpg')).toMatch('row-level security');   // หัวหน้าก็ส่งแทนไม่ได้
    expect(await up(OUT, ID1 + '/boxes.jpg')).toMatch('row-level security');
    expect(await up(A, ID1 + '/x1.jpg')).toMatch('row-level security');         // ไม่ได้แจ้งไว้
    expect(await up(A, ID1 + '/car.png')).toMatch('row-level security');
    expect(await up(A, ID1 + '/sub/car.jpg')).toMatch('row-level security');
    expect(await up(A, ID1.toUpperCase() + '/car.jpg')).toMatch('row-level security');
    expect(await up(A, 'other/' + ID1 + '/car.jpg')).toMatch('row-level security');
    expect(await up(A, ID1 + '/car.jpg')).toMatch('duplicate key');
    expect(await qerr(A, "update storage.objects set name = $1 where name = $2", [ID1 + '/boxes.jpg', ID1 + '/car.jpg'])).toBe(null);
    expect((await q('owner', 'select name from storage.objects')).rows).toEqual([{ name: ID1 + '/car.jpg' }]);   // ไม่มี policy แก้ = ไม่เปลี่ยน
  });

  it('รูปขึ้นครบ → up_ok · ยังไม่ครบบอกไฟล์ที่ขาด', async () => {
    expect(await rpc(A, 'pickup_up_done', ID1)).toEqual({ ok: false, missing: ['boxes.jpg', 'load.jpg', 'sign.png'] });
    for (const f of ['boxes.jpg', 'load.jpg', 'sign.png']) expect(await up(A, ID1 + '/' + f)).toBe(null);
    expect(await rpc(VIEW, 'pickup_up_done', ID1)).toEqual({ ok: true, missing: [] });
    expect((await q('owner', 'select up_ok from public.pickup_rec where id = $1', [ID1])).rows[0].up_ok).toBe(true);
    expect(await fail(OUT, 'pickup_up_done', ID1)).toBe('ไม่มีสิทธิ์');
    expect(await fail(A, 'pickup_up_done', '99999999-9999-4999-8999-999999999999')).toBe('ไม่พบรายการส่งมอบนี้');
  });

  it('คนในทีมเห็นไฟล์ (signed URL) · คนนอกไม่เห็น', async () => {
    expect((await q(VIEW, "select name from storage.objects where bucket_id = 'pickup'")).rows).toHaveLength(4);
    expect((await q(OUT, "select name from storage.objects where bucket_id = 'pickup'")).rows).toEqual([]);
  });

  it('ส่งรูปช้าเกิน 30 วันไม่ได้', async () => {
    await age(ID2, 31);
    expect(await up(LEAD, ID2 + '/car.jpg')).toMatch('row-level security');
    await age(ID2, 29);
    expect(await up(LEAD, ID2 + '/car.jpg')).toBe(null);
  });

  it('ไม่มีใครลบรูปได้ก่อนครบ 1 ปี — หัวหน้าก็ไม่ได้', async () => {
    for (const who of [HEAD, LEAD, A, OUT]) expect(await del(who, ID1 + '/car.jpg'), who).toBe(0);
    expect(await rpc(HEAD, 'pickup_due')).toEqual([]);
    expect(await fail(HEAD, 'pickup_gone', ID1)).toBe('รายการนี้ยังไม่ครบ 1 ปี — ลบรูปไม่ได้');
  });

  it('ครบ 1 ปี: แอปเห็นในรายการต้องลบ → ลบผ่าน API → ทำเครื่องหมายลบแล้ว · ตัวหนังสือเก็บต่อ', async () => {
    await age(ID1, 367);
    expect(await rpc(A, 'pickup_due')).toEqual([{ id: ID1, files: FILES }]);
    expect(await rpc(OUT, 'pickup_due')).toEqual([]);
    expect(await del(OUT, ID1 + '/car.jpg')).toBe(0);
    expect(await del(A, ID1 + '/car.jpg')).toBe(1);
    expect(await fail(A, 'pickup_gone', ID1)).toBe('ยังลบรูปไม่หมด (เหลือ 3 ไฟล์)');
    for (const f of ['boxes.jpg', 'load.jpg', 'sign.png']) expect(await del(VIEW, ID1 + '/' + f)).toBe(1);
    const g = await rpc(A, 'pickup_gone', ID1);
    expect(g).toMatchObject({ id: ID1, orders: ['CR-90001', 'CR-90002'], receiver: 'สมมติ ใจดี' });
    expect(g.gone_at).not.toBe(null);
    expect(await rpc(A, 'pickup_due')).toEqual([]);
    expect(await up(A, ID1 + '/car.jpg')).toMatch('row-level security');   // ลบแล้วส่งกลับขึ้นไม่ได้
    expect(await rpc(A, 'pickup_up_done', ID1)).toEqual({ ok: true, missing: [] });
  });
});

describe('✏️ แก้หลังบันทึก (pickup_fix · team_v23_pickup_fix)', () => {
  it('คนนอกเรียกไม่ได้ · แก้ตารางตรง ๆ ไม่ได้ (ทั้ง fixes) · ประวัติเกิน 20 ครั้งฐานไม่รับ', async () => {
    expect(await fail('anon', 'pickup_fix', { id: ID2, base: 0, why: 'x', boxes: 2 })).toMatch('permission denied');
    expect(await qerr(HEAD, "update public.pickup_rec set fixes = '[]'")).toMatch('permission denied');
    const many = JSON.stringify(Array.from({ length: 21 }, () => ({})));
    expect(await qerr('owner', 'update public.pickup_rec set fixes = $1::jsonb where id = $2', [many, ID2])).toMatch('pickup_rec_fixes_ok');
    expect(await qerr('owner', "update public.pickup_rec set fixes = '{}'::jsonb where id = $1", [ID2])).toMatch('pickup_rec_fixes_ok');
  });
  it('รายการที่อ่านได้บอก mine (คนบันทึกเอง) · ผู้ส่งมอบ เวลา รูป ไม่เปลี่ยนเมื่อหัวหน้าแก้', async () => {
    const before = (await q(HEAD, 'select public.pickup_list(null, 50) r')).rows[0].r.find((r) => r.id === ID2);
    expect(before).toBeTruthy();
    const mineOf = async (who) => (await q(who, 'select public.pickup_list(null, 50) r')).rows[0].r.map((r) => [r.id, r.mine]);
    const owner = (await q('owner', 'select uid from public.pickup_rec where id = $1', [ID2])).rows[0].uid;
    for (const who of [HEAD, LEAD, A, B]) for (const [id, m] of await mineOf(who)) if (id === ID2) expect(m, who).toBe(owner === who);
    const r = await rpc(LEAD, 'pickup_fix', { id: ID2, base: before.fixes.length, why: 'ลองแก้', plate: '9ขข 9999' });
    expect(r).toMatchObject({ plate: '9ขข 9999', by: before.by, at: before.at, files: before.files, up_ok: before.up_ok, acc: before.acc });
    expect(r.fixes.at(-1)).toMatchObject({ by: 'หัวหน้ากะ ข', why: 'ลองแก้', old: { plate: before.plate }, new: { plate: '9ขข 9999' } });
    expect(r).not.toHaveProperty('uid');
  });
});

describe('🔗 ลิงก์หลักฐานรายคัน (pickup_link_* · team_v24_pickup_link)', () => {
  const ID4 = 'dddddddd-4444-4444-8444-44444444444d';
  const SIGN = 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/pickup/';
  const urls = (o = {}) => ({ ...Object.fromEntries(FILES.map((f) => [f, SIGN + ID4 + '/' + f + '?token=eyJhbGciOiJIUzI1NiJ9.e30.sig_' + f.length])), ...o });
  const mk = (who, o = {}) => rpc(who, 'pickup_link_make', { id: ID4, days: 7, urls: urls(), ...o });
  const mkErr = async (who, o) => { try { await mk(who, o); } catch (e) { return e.message; } return null; };
  beforeAll(async () => {
    await rpc(A, 'pickup_save', base({ id: ID4, orders: ['cr-77001'] }));
    for (const f of FILES) expect(await up(A, ID4 + '/' + f)).toBe(null);
    expect(await rpc(A, 'pickup_up_done', ID4)).toEqual({ ok: true, missing: [] });
  });

  it('ใช้ได้เฉพาะหัวหน้า / หัวหน้ากะ · คนนอกเรียกได้แค่เปิดลิงก์ · ตารางลิงก์อ่าน / เขียนตรง ๆ ไม่ได้ (หัวหน้าก็ไม่ได้)', async () => {
    for (const who of [A, VIEW, OUT]) expect(await mkErr(who), who).toBe('ลิงก์หลักฐานใช้ได้เฉพาะหัวหน้า / หัวหน้ากะ');
    for (const who of [A, VIEW]) expect(await fail(who, 'pickup_links', ID4), who).toBe('ลิงก์หลักฐานใช้ได้เฉพาะหัวหน้า / หัวหน้ากะ');
    for (const [fn, arg] of [['pickup_link_make', { id: ID4 }], ['pickup_links', ID4], ['pickup_link_off', ID4]]) {
      expect(await fail('anon', fn, arg), fn).toMatch('permission denied');
    }
    for (const fn of ['pickup_link_who']) for (const who of [HEAD, 'anon']) expect(await fail(who, fn), who).toMatch('permission denied');
    for (const who of [HEAD, LEAD, 'anon']) {
      expect(await qerr(who, 'select * from public.pickup_link'), who).toMatch('permission denied');
      expect(await qerr(who, "update public.pickup_link set exp = now() + interval '1 year'"), who).toMatch('permission denied');
    }
  });

  it('ลิงก์รูปต้องเป็น signed URL ของไฟล์คันนี้ ครบทุกไฟล์ ไม่มีเกิน — ใส่ลิงก์ที่อื่นแทนรูปจริงไม่ได้', async () => {
    const BAD = 'ลิงก์รูปไม่ครบ — ลองใหม่อีกครั้ง';
    const other = SIGN.replace('abcdefghijklmnopqrst.supabase.co', 'evil.example.com');
    const cases = {
      'ไม่ส่ง urls': { urls: undefined },
      'urls เป็น array': { urls: [] },
      'ขาดลายเซ็น': { urls: Object.fromEntries(FILES.slice(0, 3).map((f) => [f, urls()[f]])) },
      'มีไฟล์เกิน': { urls: urls({ 'x1.jpg': SIGN + ID4 + '/x1.jpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig' }) },
      'ชื่อไฟล์ผิดที่': { urls: urls({ 'car.jpg': urls()['boxes.jpg'] }) },
      'รูปของคันอื่น': { urls: urls({ 'car.jpg': SIGN + ID1 + '/car.jpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig' }) },
      'โดเมนอื่น': { urls: urls({ 'car.jpg': other + ID4 + '/car.jpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig' }) },
      'http ธรรมดา': { urls: urls({ 'car.jpg': urls()['car.jpg'].replace('https:', 'http:') }) },
      'javascript:': { urls: urls({ 'car.jpg': 'javascript:alert(1)' }) },
      'จุดในชื่อไฟล์เป็นตัวอื่น': { urls: urls({ 'car.jpg': SIGN + ID4 + '/carXjpg?token=eyJhbGciOiJIUzI1NiJ9.e30.sig' }) },
      'รหัสมีเครื่องหมายแปลก': { urls: urls({ 'car.jpg': urls()['car.jpg'] + '"><img' }) },
      'ไม่ใช่ข้อความ': { urls: urls({ 'car.jpg': 1 }) },
      'ยาวเกิน': { urls: urls({ 'car.jpg': urls()['car.jpg'] + 'a'.repeat(3000) }) },
    };
    for (const [k, o] of Object.entries(cases)) expect(await mkErr(LEAD, o), k).toBe(BAD);
    expect(await rpc(LEAD, 'pickup_links', ID4)).toEqual([]);                        // ไม่มีอะไรเข้า
  });

  it('สร้างแล้ว: รหัสกลับมาครั้งเดียว ฐานเก็บแค่แฮช · คนนอกเปิดได้ไม่ต้องล็อกอิน เห็นเฉพาะของคันนี้ ไม่มีชื่อคนในทีม · นับครั้งที่เปิด', async () => {
    const r = await mk(LEAD);
    expect(r.token).toMatch(/^[0-9a-f]{64}$/);
    expect(r.link).toMatchObject({ rec: ID4, days: 7, by: 'หัวหน้ากะ ข', off_at: null, used_n: 0, used_at: null });
    expect(Object.keys(r.link).sort()).toEqual(['at', 'by', 'days', 'exp', 'id', 'off_at', 'off_by', 'rec', 'used_at', 'used_n']);
    expect(Date.parse(r.link.exp) - Date.parse(r.link.at)).toBe(7 * 86400000);
    const row = (await q('owner', 'select hash, urls, uid from public.pickup_link where id = $1', [r.link.id])).rows[0];
    expect(row.hash).toBe((await q('owner', 'select public.team_hash($1) h', [r.token])).rows[0].h);
    expect(row.hash).not.toBe(r.token);
    expect(JSON.stringify(row)).not.toContain(r.token);
    expect(row.uid).toBe(LEAD);
    const v = await rpc('anon', 'pickup_link_open', r.token);
    expect(v.urls).toEqual(urls());
    expect(v.rec).toMatchObject({ kind: 'app', app: 'Lalamove', orders: ['CR-77001'], boxes: 3, plate: '1กก 1234', receiver: 'สมมติ ใจดี', files: FILES, gone: false, fixes: [] });
    expect(Object.keys(v.rec).sort()).toEqual(['app', 'at', 'bad', 'bad_note', 'boxes', 'files', 'fixes', 'gone', 'kind', 'orders', 'plate', 'receiver']);
    expect(JSON.stringify(v)).not.toMatch(/เอ"|หัวหน้า|"by"|"uid"|"acc"|"id"/);
    await rpc('anon', 'pickup_link_open', r.token);
    const l = (await rpc(HEAD, 'pickup_links', ID4))[0];
    expect(l).toMatchObject({ id: r.link.id, used_n: 2 });
    expect(l.used_at).not.toBe(null);
    expect(JSON.stringify(await rpc(HEAD, 'pickup_links', ID4))).not.toMatch(/hash|token|supabase\.co|"uid"/);
    expect(await fail('anon', 'pickup_link_open', r.token.toUpperCase())).toBe('ลิงก์ไม่ถูกต้อง — ขอลิงก์ใหม่จากทีม Outbound');
    expect(await fail('anon', 'pickup_link_open', null)).toBe('ลิงก์ไม่ถูกต้อง — ขอลิงก์ใหม่จากทีม Outbound');
  });

  it('ยกเลิก / หมดอายุ = เปิดไม่ได้ · อายุ 30 วัน · คนในทีมเปิดลิงก์ได้เหมือนคนนอก', async () => {
    const a = await mk(HEAD, { days: 30 }), b = await mk(HEAD, { days: 3 });
    expect(Date.parse(a.link.exp) - Date.parse(a.link.at)).toBe(30 * 86400000);
    expect(await rpc(A, 'pickup_link_open', a.token)).toMatchObject({ rec: { orders: ['CR-77001'] } });
    const off = await rpc(HEAD, 'pickup_link_off', a.link.id);
    expect(off).toMatchObject({ off_by: 'หัวหน้า ก' });
    expect(await fail('anon', 'pickup_link_open', a.token)).toBe('ลิงก์นี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากทีม Outbound');
    await q('owner', "update public.pickup_link set exp = now() - interval '1 second' where id = $1", [b.link.id]);
    expect(await fail('anon', 'pickup_link_open', b.token)).toBe('ลิงก์นี้หมดอายุแล้ว — ขอลิงก์ใหม่จากทีม Outbound');
    expect(await fail(HEAD, 'pickup_link_off', ID3)).toBe('ไม่พบลิงก์นี้');
  });
});

describe('สำรองไป Drive ทุกคืน (team_backup)', () => {
  it('ได้ตัวหนังสือทุกรายการเป็นก้อน pickup/rec/ปปปป-ดด ตามเดือนไทย · ไม่มี uid · ไม่มีรูป · เรียก pickup_rows ตรง ๆ ไม่ได้', async () => {
    const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789';
    await q(HEAD, 'select public.team_set_share($1, $2)', ['backup', CODE]);
    const bk = await rpc('anon', 'team_backup', CODE);
    const ks = bk.rows.map((r) => r.k);
    expect(ks).toEqual([...ks].sort());
    const mine = bk.rows.filter((r) => r.k.startsWith('pickup/'));
    const months = (await q('owner', "select distinct to_char((at at time zone 'UTC') + interval '7 hours', 'YYYY-MM') m from public.pickup_rec order by 1")).rows.map((r) => r.m);
    expect(months.length).toBeGreaterThan(1);   // ID1 ย้อนไป 1 ปีแล้ว — อยู่คนละก้อน
    expect(mine.map((r) => r.k)).toEqual(months.map((m) => 'pickup/rec/' + m));
    const recs = mine.flatMap((r) => r.v);
    expect(recs).toHaveLength(Number((await q('owner', 'select count(*) n from public.pickup_rec')).rows[0].n));
    expect(recs.find((r) => r.id === ID1)).toMatchObject({ orders: ['CR-90001', 'CR-90002'], receiver: 'สมมติ ใจดี', files: FILES });
    expect(recs.find((r) => r.id === ID1).gone_at).not.toBe(null);   // ลบรูปแล้ว ตัวหนังสือยังอยู่ในไฟล์สำรอง
    expect(JSON.stringify(mine)).not.toContain('"uid"');
    expect(JSON.stringify(mine)).not.toContain('"mine"');
    expect(recs.find((r) => r.id === ID2).fixes.length).toBeGreaterThan(0);   // ประวัติการแก้อยู่ในไฟล์สำรอง
    expect(JSON.stringify(bk)).not.toMatch(/pickup_link|token=|"hash"/);         // ลิงก์หลักฐานไม่อยู่ในไฟล์สำรอง
    for (const who of [A, HEAD, 'anon']) expect(await fail(who, 'pickup_rows'), who).toMatch('permission denied');
  });
});

describe('ฐานที่ไม่มี Storage', () => {
  it('team.sql วางได้ (ข้าม bucket / policy) · ฟังก์ชันที่ไม่แตะไฟล์ใช้ได้', async () => {
    const d = new PGlite();
    await d.exec(STUB);
    await d.exec(SQL);
    expect((await d.query("select to_regclass('public.pickup_rec') t")).rows[0].t).toBe('pickup_rec');
    expect((await d.query("select public.pickup_files_ok(array['car.jpg','boxes.jpg','load.jpg','sign.png']) a, public.pickup_files_ok(null) b")).rows[0])
      .toEqual({ a: true, b: false });
  }, 60000);
});
