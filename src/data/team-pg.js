/**
 * Postgres จริง (PGlite) ที่มีของแบบ Supabase พอให้รัน supabase/team.sql ได้ — ใช้ร่วมกันในเทสต์ของแอปทีม
 * role anon / authenticated, auth.users, auth.uid(), auth.jwt(), publication realtime
 * และสิทธิ์เริ่มต้นแบบ Supabase (ทุกตาราง / ฟังก์ชันใหม่ให้ anon กับ authenticated โดยอัตโนมัติ)
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

export const SQL = readFileSync(new URL('../../supabase/team.sql', import.meta.url), 'utf8');
export const STUB = `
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

/** Storage จำลองพอให้ RLS ทำงาน — อัปโหลด = insert แถว · ลบ = delete แถว แบบที่ Storage API ทำในนามคนที่ล็อกอิน */
export const STORAGE = `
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

/** ฐานใหม่ + วาง team.sql แล้ว · as(uid | 'anon' | 'owner') สลับคนที่เรียก · opt.storage = มี Storage จำลองด้วย */
export async function teamPg(users = [], opt = {}) {
  const db = new PGlite();
  await db.exec(STUB);
  if (opt.storage) await db.exec(STORAGE);
  await db.exec(SQL);
  for (const [id, email] of users) await db.query('insert into auth.users values ($1, $2)', [id, email]);
  async function as(uid) {
    await db.exec('reset role');
    if (uid === 'owner') return;
    if (uid === 'anon') { await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false)"); return; }
    const email = (await db.query('select email from auth.users where id = $1', [uid])).rows[0].email;
    await db.query('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
      [uid, JSON.stringify({ sub: uid, email, role: 'authenticated' })]);
  }
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const err = async (sql, args) => { try { await db.query(sql, args); } catch (e) { return e.message; } return null; };
  return { db, as, q, err };
}
