// ร้านแลกแต้มแบบช้อปปี้ (team_v21_shop) บน Postgres จริง (PGlite) — สิทธิ์รูปสินค้าใน Storage bucket 'shop'
// Storage จำลองแค่ตาราง storage.buckets / storage.objects พอให้ RLS ทำงาน (อัปโหลด = insert แถว · ลบ = delete แถว แบบที่ Storage API ทำ)
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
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
const HEAD = U(1), LEAD = U(2), VIEW = U(3), A = U(4), OUT = U(6);

let db;
async function as(uid) {
  await db.exec('reset role');
  if (uid === 'owner') return;
  if (uid === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false)"); return; }
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
    [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]);
}
async function q(who, sql, args = []) { await as(who); return (await db.query(sql, args)); }
async function qerr(who, sql, args = []) { try { await q(who, sql, args); } catch (e) { return e.message; } return null; }
const up = (who, name, bucket = 'shop') => qerr(who, 'insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())', [bucket, name]);
const del = async (who, name) => (await q(who, "delete from storage.objects where bucket_id = 'shop' and name = $1", [name])).affectedRows;
const see = async (who) => (await q(who, "select name from storage.objects where bucket_id = 'shop' order by name")).rows.map((r) => r.name);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(STORAGE);
  await db.exec(SQL);
  await db.exec(SQL);   // วางซ้ำได้ (bucket / policy ไม่ซ้ำ)
  for (const [id, email] of [[HEAD, 'h@t.test'], [LEAD, 'l@t.test'], [VIEW, 'v@t.test'], [A, 'a@t.test'], [OUT, 'o@t.test']]) {
    await db.query('insert into auth.users values ($1, $2)', [id, email]);
  }
  for (const [uid, email, name, role] of [[HEAD, 'h@t.test', 'หัวหน้า ก', 'head'], [LEAD, 'l@t.test', 'หัวหน้ากะ ข', 'lead'],
    [VIEW, 'v@t.test', 'คนดู', 'viewer'], [A, 'a@t.test', 'เอ', 'staff']]) {
    await db.query('insert into public.team_members (user_id, email, name, role, by) values ($1, $2, $3, $4, $5)', [uid, email, name, role, 'เทสต์']);
  }
}, 60000);

describe("รูปสินค้า — bucket 'shop'", () => {
  it('bucket ส่วนตัว · JPEG อย่างเดียว ไม่เกิน 512 KB · policy 3 ตัว (อ่าน / ส่งขึ้น / ลบ) ไม่มีแก้', async () => {
    const b = (await q('owner', "select * from storage.buckets where id = 'shop'")).rows;
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ public: false, file_size_limit: 524288, allowed_mime_types: ['image/jpeg'] });
    const pol = (await q('owner', "select polname, polcmd from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'shop%' order by polname")).rows;
    expect(pol).toEqual([{ polname: 'shop_add', polcmd: 'a' }, { polname: 'shop_drop', polcmd: 'd' }, { polname: 'shop_read', polcmd: 'r' }]);
  });
  it('ส่งรูปขึ้นได้เฉพาะหัวหน้า · ชื่อไฟล์ต้องเป็น <id ของ>/<สุ่ม>.jpg', async () => {
    for (const who of [LEAD, VIEW, A, OUT]) expect(await up(who, 'box/abc123def0.jpg'), who).toMatch(/row-level security/);
    expect(await up('anon', 'box/abc123def0.jpg')).toMatch(/permission denied|row-level security/);
    for (const bad of ['box/abc.jpg', '../box/abc123def0.jpg', 'box/abc123def0.png', '1box/abc123def0.jpg', 'box/ABC123DEF0.jpg', 'box/sub/abc123def0.jpg']) {
      expect(await up(HEAD, bad), bad).toMatch(/row-level security/);
    }
    expect(await up(HEAD, 'box/abc123def0.jpg')).toBe(null);
    expect(await up(HEAD, 'cup/zz99yy88xx.jpg')).toBe(null);
  });
  it('คนในทีมเห็นรูป (ทำ signed URL ได้) · คนนอกทีมไม่เห็น · แก้ชื่อไม่ได้ · ลบได้เฉพาะหัวหน้า', async () => {
    for (const who of [HEAD, LEAD, VIEW, A]) expect(await see(who), who).toEqual(['box/abc123def0.jpg', 'cup/zz99yy88xx.jpg']);
    expect(await see(OUT)).toEqual([]);
    await q(HEAD, "update storage.objects set name = 'box/aaaaaaaaaa.jpg' where name = 'box/abc123def0.jpg'");
    expect(await see('owner')).toEqual(['box/abc123def0.jpg', 'cup/zz99yy88xx.jpg']);
    for (const who of [LEAD, VIEW, A, OUT]) expect(await del(who, 'box/abc123def0.jpg'), who).toBe(0);
    expect(await del(HEAD, 'box/abc123def0.jpg')).toBe(1);
    expect(await see('owner')).toEqual(['cup/zz99yy88xx.jpg']);
  });
  it('สิทธิ์ของ bucket อื่นไม่ปน — หัวหน้าส่งชื่อแบบร้านเข้า bucket pickup ไม่ได้', async () => {
    expect(await up(HEAD, 'box/abc123def0.jpg', 'pickup')).toMatch(/row-level security/);
  });
});
