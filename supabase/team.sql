-- ════════════════════════════════════════════════════════════════════════════
--  Outbound Team — ที่เก็บข้อมูลของทีม Outbound บน Supabase
--
--  วิธีใช้: Supabase → SQL Editor → New query → วางทั้งไฟล์นี้ → กด Run
--  วางซ้ำได้ทุกเมื่อ (ตอนมีไฟล์รุ่นใหม่) ไม่ลบข้อมูลที่มีอยู่
--
--  หลักกันคนนอก
--   • ทุกตารางเปิด Row Level Security — ไม่ได้อยู่ในรายชื่อทีม อ่านอะไรไม่ได้เลย
--   • เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น (ตรวจสิทธิ์ในฟังก์ชัน) ไม่มีใครเขียนตารางตรง ๆ
--   • คนแรกที่สมัครแล้วกด "ฉันเป็นหัวหน้า" ได้เป็นหัวหน้าคนแรก ต่อจากนั้นทุกคนต้องขอเข้าทีม
--     แล้วหัวหน้ากดอนุมัติ — ผูกกับบัญชีที่สมัคร ไม่ใช่อีเมลที่พิมพ์ จึงสวมรอยไม่ได้
--  สิทธิ์: head = หัวหน้า / รอง (จัดการคน + แก้ทุกอย่าง) · lead = หัวหน้ากะ (แก้ข้อมูล) · viewer = ดูอย่างเดียว
-- ════════════════════════════════════════════════════════════════════════════

-- ── ตาราง ───────────────────────────────────────────────────────────────────
create table if not exists public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  name    text not null default '',
  role    text not null check (role in ('head', 'lead', 'viewer')),
  active  boolean not null default true,
  at      timestamptz not null default now(),
  by      text not null default ''
);

create table if not exists public.team_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  name    text not null default '',
  at      timestamptz not null default now()
);

-- ข้อมูลของทีมเป็นก้อน ๆ ตามชื่อ k เช่น 'roster/employees', 'roster/ot/2026-12'
-- rev เพิ่มทุกครั้งที่บันทึก (ลำดับเดียวทั้งตาราง) เครื่องที่ส่งต้องบอกว่าแก้ต่อจาก rev ไหน
create sequence if not exists public.team_rev;
create table if not exists public.team_kv (
  k   text primary key check (length(k) <= 120 and k ~ '^[a-z][a-z0-9_-]*(/[A-Za-z0-9_.:-]+)*$'),
  v   jsonb,
  rev bigint not null,
  at  timestamptz not null default now(),
  by  text not null default ''
);
create index if not exists team_kv_rev on public.team_kv (rev);

-- ใครบันทึกก้อนไหนเมื่อไหร่ (ไม่เก็บค่า) — เก็บ 180 วัน
create table if not exists public.team_kv_log (
  id  bigserial primary key,
  k   text not null,
  rev bigint not null,
  uid uuid,
  by  text not null default '',
  at  timestamptz not null default now()
);
create index if not exists team_kv_log_at on public.team_kv_log (at);

alter table public.team_members enable row level security;
alter table public.team_requests enable row level security;
alter table public.team_kv enable row level security;
alter table public.team_kv_log enable row level security;

-- เขียนตารางตรง ๆ ไม่ได้ — ต้องผ่านฟังก์ชัน
revoke insert, update, delete, truncate on public.team_members, public.team_requests, public.team_kv, public.team_kv_log
  from anon, authenticated;
revoke all on public.team_members, public.team_requests, public.team_kv, public.team_kv_log from anon;
grant select on public.team_members, public.team_requests, public.team_kv, public.team_kv_log to authenticated;

-- ── สิทธิ์ของคนที่ล็อกอินอยู่ ────────────────────────────────────────────────
create or replace function public.team_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.team_members where user_id = auth.uid() and active
$$;

-- ── ใครอ่านอะไรได้ ───────────────────────────────────────────────────────────
drop policy if exists team_members_read on public.team_members;
create policy team_members_read on public.team_members for select to authenticated
  using (public.team_role() is not null);

drop policy if exists team_requests_read on public.team_requests;
create policy team_requests_read on public.team_requests for select to authenticated
  using (user_id = auth.uid() or public.team_role() = 'head');

drop policy if exists team_kv_read on public.team_kv;
create policy team_kv_read on public.team_kv for select to authenticated
  using (public.team_role() is not null);

drop policy if exists team_kv_log_read on public.team_kv_log;
create policy team_kv_log_read on public.team_kv_log for select to authenticated
  using (public.team_role() = 'head');

-- ── ต้องเหลือหัวหน้าที่ใช้งานอยู่อย่างน้อยหนึ่งคนเสมอ ───────────────────────────
create or replace function public.team_keep_head() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.team_members) and
     not exists (select 1 from public.team_members where role = 'head' and active) then
    raise exception 'ต้องเหลือหัวหน้าที่ใช้งานอยู่อย่างน้อย 1 คน' using errcode = 'P0001';
  end if;
  return null;
end $$;
drop trigger if exists team_keep_head on public.team_members;
create trigger team_keep_head after update or delete on public.team_members
  for each statement execute function public.team_keep_head();

-- ── หน้าแอปถามว่าฉันเป็นใคร: {empty, member, request} ────────────────────────
create or replace function public.team_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'empty',   not exists (select 1 from public.team_members),
    'member',  (select to_jsonb(m) from public.team_members m where m.user_id = auth.uid()),
    'request', (select to_jsonb(r) from public.team_requests r where r.user_id = auth.uid()))
$$;

-- ── คนแรก: เป็นหัวหน้า (ได้ครั้งเดียวตอนทีมยังว่าง) ───────────────────────────
create or replace function public.team_claim_first_head(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'ยังไม่ได้ล็อกอิน' using errcode = 'P0001'; end if;
  lock table public.team_members in exclusive mode;
  if exists (select 1 from public.team_members) then
    raise exception 'ทีมนี้มีหัวหน้าแล้ว — ขอเข้าทีมแทน' using errcode = 'P0001';
  end if;
  insert into public.team_members (user_id, email, name, role, by)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', ''), left(coalesce(trim(p_name), ''), 60), 'head', 'คนแรก');
  delete from public.team_requests where user_id = auth.uid();
end $$;

-- ── คนใหม่: ขอเข้าทีม (อีเมลเอาจากบัญชีที่ล็อกอิน ไม่ใช่ที่พิมพ์) ─────────────────
create or replace function public.team_request(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'ยังไม่ได้ล็อกอิน' using errcode = 'P0001'; end if;
  if exists (select 1 from public.team_members where user_id = auth.uid()) then
    raise exception 'บัญชีนี้อยู่ในทีมแล้ว' using errcode = 'P0001';
  end if;
  if length(coalesce(trim(p_name), '')) = 0 then raise exception 'ใส่ชื่อก่อน' using errcode = 'P0001'; end if;
  insert into public.team_requests (user_id, email, name)
  values (auth.uid(), coalesce(auth.jwt() ->> 'email', ''), left(trim(p_name), 60))
  on conflict (user_id) do update set name = excluded.name, at = now();
end $$;

-- ── หัวหน้า: อนุมัติ / ไม่อนุมัติ / แก้สิทธิ์ ────────────────────────────────────
create or replace function public.team_need_head() returns text
language plpgsql stable security definer set search_path = public as $$
declare n text;
begin
  select name into n from public.team_members where user_id = auth.uid() and active and role = 'head';
  if not found then raise exception 'เฉพาะหัวหน้า' using errcode = 'P0001'; end if;
  return coalesce(nullif(n, ''), 'หัวหน้า');
end $$;

create or replace function public.team_approve(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); r public.team_requests;
begin
  if p_role not in ('head', 'lead', 'viewer') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into r from public.team_requests where user_id = p_user;
  if not found then raise exception 'ไม่พบคำขอนี้' using errcode = 'P0001'; end if;
  insert into public.team_members (user_id, email, name, role, by) values (r.user_id, r.email, r.name, p_role, who)
  on conflict (user_id) do update set role = excluded.role, active = true, at = now(), by = who;
  delete from public.team_requests where user_id = p_user;
end $$;

create or replace function public.team_reject(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.team_need_head();
  delete from public.team_requests where user_id = p_user;
end $$;

create or replace function public.team_set_member(p_user uuid, p_role text, p_active boolean, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head();
begin
  if p_role not in ('head', 'lead', 'viewer') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  update public.team_members set role = p_role, active = p_active,
    name = coalesce(left(nullif(trim(p_name), ''), 60), name), at = now(), by = who
  where user_id = p_user;
  if not found then raise exception 'ไม่พบคนนี้ในทีม' using errcode = 'P0001'; end if;
end $$;

-- ── บันทึกข้อมูล: ทั้งชุดผ่าน หรือไม่ผ่านเลย ────────────────────────────────────
-- p_items = [{"k": ชื่อก้อน, "v": ค่า (null = ลบ), "base": rev ที่เครื่องนี้รู้จัก (0 = ก้อนใหม่)}]
-- ถ้ามีก้อนไหนถูกเครื่องอื่นบันทึกไปก่อน (rev ไม่ตรง) ไม่บันทึกสักก้อน คืน {"conflict": [ก้อนล่าสุด]}
-- สำเร็จคืน {"revs": {k: rev ใหม่}, "rev": rev ล่าสุด}
create or replace function public.kv_save(p_items jsonb, p_by text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  my_role text := public.team_role();
  it jsonb; cur public.team_kv; hit boolean; bad jsonb := '[]'::jsonb; revs jsonb := '{}'::jsonb; nrev bigint; base bigint;
  who text := left(coalesce(nullif(trim(p_by), ''), (select name from public.team_members where user_id = auth.uid()), ''), 60);
begin
  if my_role is null or my_role not in ('head', 'lead') then raise exception 'ไม่มีสิทธิ์บันทึก' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'ไม่มีอะไรให้บันทึก' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'ส่งทีละไม่เกิน 50 ก้อน' using errcode = 'P0001'; end if;
  -- ล็อกก้อนที่จะเขียนตามลำดับชื่อ สองเครื่องส่งพร้อมกันจะได้ไม่ค้างรอกัน
  perform 1 from public.team_kv where k in (select x ->> 'k' from jsonb_array_elements(p_items) x) order by k for update;
  for it in select * from jsonb_array_elements(p_items) loop
    base := coalesce((it ->> 'base')::bigint, 0);
    select * into cur from public.team_kv where k = it ->> 'k';
    hit := found;
    if (hit and cur.rev <> base) or (not hit and base <> 0) then
      bad := bad || case when hit then to_jsonb(cur) else jsonb_build_object('k', it ->> 'k', 'v', null, 'rev', 0) end;
    end if;
  end loop;
  if jsonb_array_length(bad) > 0 then return jsonb_build_object('conflict', bad); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    nrev := nextval('public.team_rev');
    insert into public.team_kv (k, v, rev, at, by) values (it ->> 'k', it -> 'v', nrev, now(), who)
    on conflict (k) do update set v = excluded.v, rev = excluded.rev, at = excluded.at, by = excluded.by;
    insert into public.team_kv_log (k, rev, uid, by) values (it ->> 'k', nrev, auth.uid(), who);
    revs := revs || jsonb_build_object(it ->> 'k', nrev);
  end loop;
  delete from public.team_kv_log where at < now() - interval '180 days';
  return jsonb_build_object('revs', revs, 'rev', nrev);
end $$;

-- ── กันโปรเจกต์ฟรีหยุดพัก: GitHub เรียกวันละครั้ง (ไม่ต้องล็อกอิน ไม่เห็นข้อมูล) ────
create or replace function public.team_ping() returns timestamptz
language sql stable security invoker set search_path = public as $$ select now() $$;

-- ── ใครเรียกฟังก์ชันไหนได้ ───────────────────────────────────────────────────
revoke execute on function public.team_role(), public.team_me(), public.team_claim_first_head(text), public.team_request(text),
  public.team_need_head(), public.team_approve(uuid, text), public.team_reject(uuid), public.team_set_member(uuid, text, boolean, text),
  public.kv_save(jsonb, text), public.team_ping(), public.team_keep_head() from public, anon;
grant execute on function public.team_role(), public.team_me(), public.team_claim_first_head(text), public.team_request(text),
  public.team_approve(uuid, text), public.team_reject(uuid), public.team_set_member(uuid, text, boolean, text),
  public.kv_save(jsonb, text), public.team_ping() to authenticated;
grant execute on function public.team_ping() to anon;
-- Supabase ให้สิทธิ์ทุกฟังก์ชันใหม่กับคนล็อกอินโดยตรง — สองตัวนี้ใช้ภายในเท่านั้น
revoke execute on function public.team_need_head(), public.team_keep_head() from authenticated;

-- ── เครื่องอื่นเห็นทันทีที่มีคนบันทึก (Realtime ตามสิทธิ์อ่านด้านบน) ───────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'team_kv') then
    alter publication supabase_realtime add table public.team_kv;
  end if;
end $$;

select 'Outbound Team พร้อมใช้ ✓' as result;
