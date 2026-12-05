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

-- ════════════════════════════════════════════════════════════════════════════
--  หน้าดูของ HR (roster/hr.html) และ Logis (shiftlog/logis.html) — เปิดด้วยรหัส ไม่ต้องมีบัญชีทีม
--  หัวหน้าตั้งรหัสในแอปทีม (ใส่รหัสเดิม HR_TOKEN / VIEW_TOKEN ได้ ลิงก์ที่เคยส่งไปใช้ต่อได้)
--  เก็บแค่ sha256 ของรหัส · คัดข้อมูลในฐานก่อนส่งเหมือน apps-script/roster-api.gs ทุกข้อ
--   HR    — ตารางกะ วันลา สาย OT แผน OS เสริม · ไม่มี KPI สมุดกะ คนขั้นต่ำ · คนละคนได้แค่ชื่อ ชื่อเล่น กลุ่ม วันหยุด
--   Logis — ออเดอร์ที่ค้างในสมุดกะ กับที่เพิ่งปิดไม่เกิน 3 วัน · ไม่มีรายชื่อ วันลา หรือเรื่องภายในทีม
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.team_share (
  kind text primary key check (kind in ('hr', 'logis', 'backup')),
  hash text not null,
  at   timestamptz not null default now(),
  by   text not null default '',
  used_at timestamptz,          -- hr / logis: คนนอกเปิดลิงก์ล่าสุด · backup: สคริปต์สำรองล่าสุด
  used_n  integer               -- backup: ครั้งล่าสุดได้กี่ก้อน
);
-- ฐานที่สร้างก่อนมีการสำรอง (team_v1 / team_v2) — เพิ่มช่องและชนิด backup ทีหลัง
alter table public.team_share add column if not exists used_at timestamptz;
alter table public.team_share add column if not exists used_n integer;
alter table public.team_share drop constraint if exists team_share_kind_check;
alter table public.team_share add constraint team_share_kind_check check (kind in ('hr', 'logis', 'backup'));
alter table public.team_share enable row level security;
revoke all on public.team_share from anon, authenticated;

create or replace function public.team_hash(p text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;

-- หัวหน้าตั้ง / เปลี่ยน / ปิด รหัส (ว่าง = ปิดหน้านั้น) · เปลี่ยนรหัส = ลิงก์เดิมใช้ไม่ได้ทันที
-- backup = รหัสของสคริปต์สำรอง (apps-script/team-backup.gs) แอปทีมสุ่มให้ 32 ตัว อ่านข้อมูลได้ทั้งชุดจึงต้องยาว
create or replace function public.team_set_share(p_kind text, p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); tok text := trim(coalesce(p_token, '')); other text;
begin
  if p_kind not in ('hr', 'logis', 'backup') then raise exception 'ไม่รู้จักหน้านี้' using errcode = 'P0001'; end if;
  if tok = '' then delete from public.team_share where kind = p_kind; return; end if;
  if p_kind = 'backup' and length(tok) < 24 then raise exception 'รหัสสำรองต้องยาวอย่างน้อย 24 ตัว — กดสร้างรหัสในแอปทีม' using errcode = 'P0001'; end if;
  if length(tok) < 8 then raise exception 'รหัสต้องยาวอย่างน้อย 8 ตัว' using errcode = 'P0001'; end if;
  select kind into other from public.team_share where kind <> p_kind and hash = public.team_hash(tok) limit 1;
  if other is not null then
    raise exception '%', case when 'backup' in (p_kind, other) then 'รหัสสำรองต้องไม่ซ้ำกับรหัสหน้า HR / Logis'
      else 'รหัส HR กับรหัส Logis ต้องไม่ซ้ำกัน' end using errcode = 'P0001';
  end if;
  -- รหัสใหม่ = ยังไม่มีใครใช้ ลืมเวลาใช้ล่าสุดของรหัสเดิม
  insert into public.team_share (kind, hash, by) values (p_kind, public.team_hash(tok), who)
  on conflict (kind) do update set hash = excluded.hash, at = now(), by = excluded.by, used_at = null, used_n = null;
end $$;

-- หัวหน้าดูว่าเปิดหน้าไหนอยู่ ใช้ล่าสุดเมื่อไร (ไม่เห็นรหัส)
create or replace function public.team_share_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.team_need_head();
  return jsonb_build_object(
    'hr',     (select jsonb_build_object('at', at, 'by', by, 'used', used_at) from public.team_share where kind = 'hr'),
    'logis',  (select jsonb_build_object('at', at, 'by', by, 'used', used_at) from public.team_share where kind = 'logis'),
    'backup', (select jsonb_build_object('at', at, 'by', by, 'used', used_at, 'n', used_n) from public.team_share where kind = 'backup'));
end $$;

-- คนนอกเปิดลิงก์ (ไม่ได้ล็อกอิน) — จำเวลาให้หัวหน้าเห็นว่าลิงก์ใช้อยู่ · หน้าโหลดซ้ำทุก 2 นาที จึงเขียนห่างกัน 10 นาทีขึ้นไป
-- หัวหน้ากด 🔗 เช็ครหัสในแอปทีม (ล็อกอินอยู่) ไม่นับ — ใช้ภายในเท่านั้น
create or replace function public.team_share_used(p_kind text) returns void
language sql security definer set search_path = public as $$
  update public.team_share set used_at = now()
  where kind = p_kind and auth.uid() is null and (used_at is null or used_at < now() - interval '10 minutes')
$$;

-- ── ตัวช่วยอ่านก้อนของตารางกะ (public/team/team-sync.js แบ่งไว้) — ใช้ภายในเท่านั้น ──
create or replace function public.team_roster_list(p_name text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select case when jsonb_typeof(v) = 'array' then v end from public.team_kv where k = 'roster/' || p_name), '[]'::jsonb)
$$;

-- ทุกก้อนเดือนของส่วนนั้นรวมเป็นชุดเดียว · ช่องที่ค้างสองก้อน (เพิ่งย้ายเดือน) เอาตัวที่อยู่ก้อนถูกเดือน
create or replace function public.team_roster_map(p_name text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(e.key, e.value order by
    (split_part(kv.k, '/', 3) = coalesce(substring(
      case when p_name = 'shiftLog' then case when jsonb_typeof(e.value -> 'date') = 'string' then e.value ->> 'date' else '' end else e.key end
      from '^(\d{4}-\d\d)(?:-\d\d)?(?:\||$)'), '_'))::int, kv.k), '{}'::jsonb)
  from public.team_kv kv, jsonb_each(case when jsonb_typeof(kv.v) = 'object' then kv.v else '{}'::jsonb end) e
  where kv.k like 'roster/' || p_name || '/%'
$$;

-- บันทึกล่าสุดเมื่อไร (มิลลิวินาที เหมือน at ของชีต)
create or replace function public.team_roster_at() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((extract(epoch from max(at)) * 1000)::bigint, 0) from public.team_kv where k like 'roster/%'
$$;

-- เลือกเฉพาะช่องที่อนุญาต จากรายการที่เป็น object
create or replace function public.team_pick(p_list jsonb, p_keys text[]) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg((select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
    from jsonb_each(x.value) f where f.key = any (p_keys)) order by x.n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end) with ordinality x(value, n)
  where jsonb_typeof(x.value) = 'object'
$$;

-- ค่าจริง/เท็จแบบ JavaScript (ว่าง 0 false null = เท็จ)
create or replace function public.team_truthy(j jsonb) returns boolean
language sql immutable set search_path = public as $$
  select j is not null and j not in ('null'::jsonb, 'false'::jsonb, '0'::jsonb, '""'::jsonb)
$$;

-- String(x || '') แบบ JavaScript สำหรับชื่อกับเวลากะ
create or replace function public.team_str(j jsonb) returns text
language sql immutable set search_path = public as $$
  select case when not public.team_truthy(j) then ''
              when jsonb_typeof(j) = 'string' then j #>> '{}'
              when jsonb_typeof(j) in ('number', 'boolean') then j::text
              else '' end
$$;

-- ชื่อกับเวลากะ — ส่งเฉพาะชื่อ เวลา รับงานต่อ และกติกาวันสุดท้าย
create or replace function public.team_shift_defs(p_defs jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('from', x.value -> 'from', 'shifts', (
    select jsonb_object_agg(id, (
      with s as (select case when jsonb_typeof(x.value -> 'shifts' -> id) = 'object' then x.value -> 'shifts' -> id else '{}'::jsonb end as v)
      select jsonb_build_object('name', public.team_str(s.v -> 'name'), 'start', public.team_str(s.v -> 'start'), 'end', public.team_str(s.v -> 'end'))
        || case when jsonb_typeof(s.v -> 'ack') = 'boolean' then jsonb_build_object('ack', s.v -> 'ack') else '{}'::jsonb end
        || case when jsonb_typeof(s.v -> 'last') = 'object' then jsonb_build_object('last',
             jsonb_build_object('start', public.team_str(s.v -> 'last' -> 'start'), 'end', public.team_str(s.v -> 'last' -> 'end'))
             || case when jsonb_typeof(s.v -> 'last' -> 'skipOff') = 'number' then jsonb_build_object('skipOff', s.v -> 'last' -> 'skipOff') else '{}'::jsonb end)
           else '{}'::jsonb end
      from s))
    from unnest(array['morning', 'evening']) id)) order by x.n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_defs) = 'array' then p_defs else '[]'::jsonb end) with ordinality x(value, n)
  where jsonb_typeof(x.value) = 'object' and jsonb_typeof(x.value -> 'from') = 'string' and public.team_truthy(x.value -> 'shifts')
$$;

-- คนแต่ละคนสำหรับ HR: ชื่อ ชื่อเล่น กลุ่ม วันหยุด กะ และวันที่ย้ายกลุ่ม
create or replace function public.team_hr_people(p_list jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg((select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
      from jsonb_each(x.value) f where f.key in ('name', 'nick', 'group', 'dayOff', 'shift'))
    || case when jsonb_typeof(x.value -> 'changes') = 'array' then jsonb_build_object('changes', (
         select coalesce(jsonb_agg(jsonb_build_object('from', c.value -> 'from')
           || case when c.value ? 'group' then jsonb_build_object('group', c.value -> 'group') else '{}'::jsonb end
           || case when c.value ? 'dayOff' then jsonb_build_object('dayOff', c.value -> 'dayOff') else '{}'::jsonb end order by c.n), '[]'::jsonb)
         from jsonb_array_elements(x.value -> 'changes') with ordinality c(value, n)
         where jsonb_typeof(c.value) = 'object' and jsonb_typeof(c.value -> 'from') = 'string'))
       else '{}'::jsonb end
    order by x.n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end) with ordinality x(value, n)
  where jsonb_typeof(x.value) = 'object' and jsonb_typeof(x.value -> 'name') = 'string'
$$;

-- ช่อง "วันที่|ชื่อ" เฉพาะของคนที่ยังอยู่ในรายชื่อ
create or replace function public.team_by_name(p_map jsonb, p_names text[]) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p_map) = 'object' then p_map else '{}'::jsonb end) e
  where position('|' in e.key) > 1 and substr(e.key, position('|' in e.key) + 1) = any (p_names)
$$;

-- แผน OS เสริม: ขอ / มาจริง / OT (คน × ชม.) / หมายเหตุ — ไม่มีชื่อคนกรอก
create or replace function public.team_hr_osextra(p_map jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, x), '{}'::jsonb) from (
    select e.key as k,
      case when jsonb_typeof(e.value -> 'req') = 'number' then jsonb_build_object('req', e.value -> 'req') else '{}'::jsonb end
      || case when jsonb_typeof(e.value -> 'got') = 'number' then jsonb_build_object('got', e.value -> 'got') else '{}'::jsonb end
      || coalesce((select jsonb_build_object('ot', jsonb_agg(jsonb_build_object('n', g.value -> 'n', 'h', g.value -> 'h') order by g.n))
           from jsonb_array_elements(case when jsonb_typeof(e.value -> 'ot') = 'array' then e.value -> 'ot' else '[]'::jsonb end) with ordinality g(value, n)
           where jsonb_typeof(g.value -> 'n') = 'number' and jsonb_typeof(g.value -> 'h') = 'number'
             and (g.value ->> 'n')::numeric > 0 and (g.value ->> 'h')::numeric > 0
           having count(*) > 0), '{}'::jsonb)
      || case when jsonb_typeof(e.value -> 'otNote') = 'string' and e.value ->> 'otNote' <> ''
              then jsonb_build_object('otNote', left(e.value ->> 'otNote', 120)) else '{}'::jsonb end as x
    from jsonb_each(case when jsonb_typeof(p_map) = 'object' then p_map else '{}'::jsonb end) e
    where e.key ~ '^\d{4}-\d\d-\d\d\|(morning|evening)$' and jsonb_typeof(e.value) = 'object'
  ) t where x <> '{}'::jsonb
$$;

create or replace function public.team_share_hr(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text; emp jsonb; os jsonb; names text[];
begin
  select hash into h from public.team_share where kind = 'hr';
  if h is null then raise exception 'ยังไม่ได้เปิดหน้า HR — หัวหน้าตั้งรหัส HR ในแอปทีม' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then raise exception 'รหัส HR ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  perform public.team_share_used('hr');
  emp := public.team_hr_people(public.team_roster_list('employees'));
  os := public.team_hr_people(public.team_roster_list('outsource'));
  select coalesce(array_agg(p ->> 'name'), '{}') into names from jsonb_array_elements(emp || os) p;
  return jsonb_build_object('app', 'roster', 'hr', true, 'at', public.team_roster_at(), 'data', jsonb_build_object(
    'employees', emp, 'outsource', os,
    'periods', public.team_pick(public.team_roster_list('periods'), array['id', 'start', 'end', 'groupA']),
    'holidays', public.team_pick(public.team_roster_list('holidays'), array['date', 'name']),
    'extraPro', public.team_pick(public.team_roster_list('extraPro'), array['date', 'name']),
    'overrides', public.team_by_name(public.team_roster_map('overrides'), names),
    'late', public.team_by_name(public.team_roster_map('late'), names),
    'ot', public.team_by_name(public.team_roster_map('ot'), names),
    'osExtra', public.team_hr_osextra(public.team_roster_map('osExtra')),
    'shiftDefs', public.team_shift_defs(public.team_roster_list('shiftDefs'))));
end $$;

create or replace function public.team_share_logis(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text; cut numeric := extract(epoch from now()) * 1000 - 3 * 86400000;
begin
  select hash into h from public.team_share where kind = 'logis';
  if h is null then raise exception 'ยังไม่ได้เปิดหน้าดูของ Logis — หัวหน้าตั้งรหัส Logis ในแอปทีม' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then raise exception 'รหัสดูไม่ถูกต้อง' using errcode = 'P0001'; end if;
  perform public.team_share_used('logis');
  return jsonb_build_object('app', 'roster', 'view', true, 'at', public.team_roster_at(),
    'shiftDefs', public.team_shift_defs(public.team_roster_list('shiftDefs')),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', e.key) || (
        select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) from jsonb_each(e.value) f
        where f.key in ('date', 'shift', 'sup', 'order', 'consign', 'items', 'product', 'size', 'qty', 'sku',
          'reason', 'logis', 'text', 'updates', 'open', 'result', 'by', 'at', 'closedBy', 'closedAt')) order by e.key), '[]'::jsonb)
      from jsonb_each(public.team_roster_map('shiftLog')) e
      where jsonb_typeof(e.value) = 'object' and e.value ->> 'kind' = 'order'
        and (public.team_truthy(e.value -> 'open')
          or (coalesce(e.value ->> 'closedAt', '') ~ '^-?\d+(\.\d+)?$' and (e.value ->> 'closedAt')::numeric > cut))));
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  สำรองไป Google Drive ทุกคืน (apps-script/team-backup.gs ในบัญชี Google ของหัวหน้า)
--  สคริปต์เรียกด้วยรหัสสำรอง (หัวหน้ากด "สร้างรหัส" ในแอปทีม · ฐานเก็บแค่ sha256) ได้ทุกก้อนใน team_kv
--  ไม่มีรายชื่อสมาชิก อีเมล หรือรหัสหน้าอื่น · จำเวลา + จำนวนก้อนของครั้งล่าสุด ให้หัวหน้าเห็นในแท็บตั้งค่า
--  ไฟล์รูปเดียวกับปุ่ม ⬇ ดาวน์โหลด ในแอปทีม (TeamSync.backupFile) — กู้ = ยกจากไฟล์
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.team_backup(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text; items jsonb;
begin
  select hash into h from public.team_share where kind = 'backup';
  if h is null then raise exception 'ยังไม่ได้เปิดการสำรอง — หัวหน้ากด "สร้างรหัส" ในแอปทีม (ตั้งค่า)' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then
    raise exception 'รหัสสำรองไม่ถูกต้อง — สร้างรหัสใหม่ในแอปทีมแล้ววางในสคริปต์' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'v', v, 'rev', rev, 'at', at, 'by', by) order by k collate "C"), '[]'::jsonb)
    into items from public.team_kv;
  update public.team_share set used_at = now(), used_n = jsonb_array_length(items) where kind = 'backup';
  return jsonb_build_object('kind', 'outbound-team-backup', 'v', 1, 'made', now(), 'rows', items);
end $$;

revoke execute on function public.team_hash(text), public.team_set_share(text, text), public.team_share_state(), public.team_share_used(text),
  public.team_roster_list(text), public.team_roster_map(text), public.team_roster_at(), public.team_pick(jsonb, text[]),
  public.team_truthy(jsonb), public.team_str(jsonb), public.team_shift_defs(jsonb), public.team_hr_people(jsonb),
  public.team_by_name(jsonb, text[]), public.team_hr_osextra(jsonb), public.team_share_hr(text), public.team_share_logis(text),
  public.team_backup(text)
  from public, anon, authenticated;
grant execute on function public.team_set_share(text, text), public.team_share_state() to authenticated;
grant execute on function public.team_share_hr(text), public.team_share_logis(text), public.team_backup(text) to anon, authenticated;

-- ── เครื่องอื่นเห็นทันทีที่มีคนบันทึก (Realtime ตามสิทธิ์อ่านด้านบน) ───────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'team_kv') then
    alter publication supabase_realtime add table public.team_kv;
  end if;
end $$;

select 'Outbound Team พร้อมใช้ ✓' as result;
