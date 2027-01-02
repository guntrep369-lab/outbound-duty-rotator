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
--  บัญชีโลจิส (team_logis) อยู่คนละตารางกับทีม: กฎทุกข้อที่ถาม team_role() ปฏิเสธเองโดยไม่ต้องแก้ เห็นได้แค่ฟังก์ชันของเมนูที่หัวหน้าติ๊กให้
--  ตารางกะ / สมุดกะ อยู่ใน team_kv · คลังของใช้ (วัสดุ + อุปกรณ์) อยู่ในตาราง store_* ครึ่งล่างของไฟล์
-- ════════════════════════════════════════════════════════════════════════════

-- ── ตาราง ───────────────────────────────────────────────────────────────────
create table if not exists public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  name    text not null default '',
  role    text not null check (role in ('head', 'lead', 'viewer', 'staff')),
  active  boolean not null default true,
  at      timestamptz not null default now(),
  by      text not null default '',
  emp     text,                                  -- เป็นใครในตารางกะ (name ใน roster/employees) · พนักงานต้องมี (team_v10)
  pw_temp boolean not null default false         -- หัวหน้ารีเซ็ตรหัสให้ ยังไม่ได้ตั้งรหัสใหม่ (team_v10)
);
-- team_v10_staff: บัญชีพนักงานรายคน — สิทธิ์ staff · ผูกกับชื่อในตารางกะ · หัวหน้ารีเซ็ตรหัสในแอป
alter table public.team_members add column if not exists emp text;
alter table public.team_members add column if not exists pw_temp boolean not null default false;
alter table public.team_members drop constraint if exists team_members_role_check;
alter table public.team_members add constraint team_members_role_check check (role in ('head', 'lead', 'viewer', 'staff'));

create table if not exists public.team_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  name    text not null default '',
  at      timestamptz not null default now()
);

-- บัญชีโลจิส (team_v31_logis) — ไม่ใช่คนในทีม · menus: send ส่งไฟล์ออเดอร์ · tag ใบปะหน้า Best · truck ใบงานรถบริษัท (ทำในเบราว์เซอร์ ฐานไม่มีข้อมูล) · tell แจ้งยกเลิก / เลื่อน · stat สถานะออเดอร์ · clip ขอคลิปแพ็กของ (team_v33_scan_clip) · pick ออกใบหยิบ (team_v43_pick)
create table if not exists public.team_logis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text not null,
  name    text not null default '',
  menus   text[] not null default '{}' check (menus <@ array['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick']),
  active  boolean not null default true,
  pw_temp boolean not null default false,
  at      timestamptz not null default now(),
  by      text not null default ''
);
alter table public.team_logis drop constraint if exists team_logis_menus_check;
alter table public.team_logis add constraint team_logis_menus_check check (menus <@ array['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick']);
alter table public.team_logis enable row level security;
revoke all on public.team_logis from anon, authenticated;                  -- อ่าน / เขียนผ่านฟังก์ชันเท่านั้น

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

-- ก้อนที่พนักงาน (staff) ไม่เห็น: KPI รายคน · รายการงานหัวหน้า · ติ๊กงานหัวหน้า · หน้า KPI ทีม (kpi/… · team_v35_kpi)
create or replace function public.team_staff_hidden(p_k text) returns boolean
language sql immutable set search_path = public as $$
  select p_k like 'roster/kpiData/%' or p_k = 'roster/headTasks' or p_k like 'roster/headDone/%' or p_k like 'kpi/%'
$$;
-- ก้อนที่พนักงาน (staff) บันทึกได้: สมุดกะ · OT · OS เสริมที่มาจริง (ของเดือนนั้น)
create or replace function public.team_staff_key(p_k text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_k ~ '^roster/(shiftLog|ot|osExtra)/[0-9]{4}-[0-9]{2}$', false)
$$;

-- ── ใครอ่านอะไรได้ ───────────────────────────────────────────────────────────
-- พนักงาน (staff) เห็นแค่แถวของตัวเอง — ไม่เห็นอีเมลคนอื่น
drop policy if exists team_members_read on public.team_members;
create policy team_members_read on public.team_members for select to authenticated
  using ((select public.team_role()) in ('head', 'lead', 'viewer')
    or ((select public.team_role()) = 'staff' and user_id = (select auth.uid())));

drop policy if exists team_requests_read on public.team_requests;
create policy team_requests_read on public.team_requests for select to authenticated
  using (user_id = auth.uid() or public.team_role() = 'head');

-- พนักงาน (staff) ไม่เห็น KPI รายคน กับงานหัวหน้า
drop policy if exists team_kv_read on public.team_kv;
create policy team_kv_read on public.team_kv for select to authenticated
  using ((select public.team_role()) is not null
    and ((select public.team_role()) <> 'staff' or not public.team_staff_hidden(k)));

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

-- ── หน้าแอปถามว่าฉันเป็นใคร: {empty, member, request, logis} ─────────────────
create or replace function public.team_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'empty',   not exists (select 1 from public.team_members),
    'member',  (select to_jsonb(m) from public.team_members m where m.user_id = auth.uid()),
    'request', (select to_jsonb(r) from public.team_requests r where r.user_id = auth.uid()),
    'logis',   (select jsonb_build_object('name', g.name, 'menus', g.menus, 'active', g.active, 'pw_temp', g.pw_temp) from public.team_logis g where g.user_id = auth.uid()))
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
  if exists (select 1 from public.team_logis where user_id = auth.uid()) then
    raise exception 'บัญชีนี้เป็นบัญชีโลจิส' using errcode = 'P0001';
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

-- พนักงาน: ชื่อที่ใช้ในทีม = ชื่อเล่น (ไม่มี = ชื่อ) ของคนนั้นในตารางกะ — ตรงกับชื่อที่สมุดกะใช้ (whoVal)
create or replace function public.team_emp_label(p_emp text) returns text
language sql stable security definer set search_path = public as $$
  select left(coalesce(nullif(e ->> 'nick', ''), e ->> 'name'), 60)
  from public.team_kv kv, jsonb_array_elements(case when jsonb_typeof(kv.v) = 'array' then kv.v else '[]'::jsonb end) e
  where kv.k = 'roster/employees' and e ->> 'name' = p_emp
  limit 1
$$;

-- p_emp = เป็นใครในตารางกะ (name ใน roster/employees) · พนักงานต้องมี · คนละบัญชีห้ามซ้ำคน
drop function if exists public.team_approve(uuid, text);
create or replace function public.team_approve(p_user uuid, p_role text, p_emp text default null) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); r public.team_requests; e text := nullif(trim(coalesce(p_emp, '')), ''); nm text;
begin
  if p_role not in ('head', 'lead', 'viewer', 'staff') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into r from public.team_requests where user_id = p_user;
  if not found then raise exception 'ไม่พบคำขอนี้' using errcode = 'P0001'; end if;
  if p_role = 'staff' and e is null then raise exception 'พนักงานต้องเลือกว่าเป็นใครในตารางกะ' using errcode = 'P0001'; end if;
  nm := r.name;
  if e is not null then
    nm := public.team_emp_label(e);
    if nm is null then raise exception 'ไม่พบชื่อนี้ในตารางกะ' using errcode = 'P0001'; end if;
    if exists (select 1 from public.team_members where emp = e and active and user_id <> p_user) then
      raise exception 'คนนี้มีบัญชีในทีมแล้ว — ปิดบัญชีเดิมก่อน' using errcode = 'P0001';
    end if;
  end if;
  insert into public.team_members (user_id, email, name, role, by, emp) values (r.user_id, r.email, nm, p_role, who, e)
  on conflict (user_id) do update set role = excluded.role, active = true, name = excluded.name, emp = excluded.emp, at = now(), by = who;
  delete from public.team_requests where user_id = p_user;
end $$;

create or replace function public.team_reject(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.team_need_head();
  delete from public.team_requests where user_id = p_user;
end $$;

-- p_emp: null = ไม่เปลี่ยน · '' = ไม่ผูก · ผูกกับคนในตารางกะแล้ว ชื่อในทีมตามชื่อเล่นของคนนั้นเสมอ
drop function if exists public.team_set_member(uuid, text, boolean, text);
create or replace function public.team_set_member(p_user uuid, p_role text, p_active boolean, p_name text, p_emp text default null) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); cur public.team_members; e text; nm text;
begin
  if p_role not in ('head', 'lead', 'viewer', 'staff') then raise exception 'สิทธิ์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into cur from public.team_members where user_id = p_user;
  if not found then raise exception 'ไม่พบคนนี้ในทีม' using errcode = 'P0001'; end if;
  e := case when p_emp is null then cur.emp else nullif(trim(p_emp), '') end;
  if p_role = 'staff' and e is null then raise exception 'พนักงานต้องเลือกว่าเป็นใครในตารางกะ' using errcode = 'P0001'; end if;
  nm := coalesce(left(nullif(trim(p_name), ''), 60), cur.name);
  if e is not null then
    nm := coalesce(public.team_emp_label(e), case when e = cur.emp then cur.name end);
    if nm is null then raise exception 'ไม่พบชื่อนี้ในตารางกะ' using errcode = 'P0001'; end if;
    if p_active and exists (select 1 from public.team_members where emp = e and active and user_id <> p_user) then
      raise exception 'คนนี้มีบัญชีในทีมแล้ว — ปิดบัญชีเดิมก่อน' using errcode = 'P0001';
    end if;
  end if;
  update public.team_members set role = p_role, active = p_active, name = nm, emp = e, at = now(), by = who
  where user_id = p_user;
end $$;

-- หัวหน้ารีเซ็ตรหัสให้คนในทีม (ไม่ใช่หัวหน้า ไม่ใช่ตัวเอง) หรือบัญชีโลจิส — ได้รหัสชั่วคราว 6 ตัวครั้งเดียว
-- เข้าด้วยรหัสนี้แล้วแอปบังคับตั้งรหัสใหม่ก่อน (pw_temp) · ฐานเก็บแค่ค่าแฮชแบบเดียวกับ Supabase Auth
create or replace function public.team_reset_pw(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); m public.team_members; code text;
begin
  select * into m from public.team_members where user_id = p_user;
  if not found and not exists (select 1 from public.team_logis where user_id = p_user) then raise exception 'ไม่พบคนนี้ในทีม' using errcode = 'P0001'; end if;
  if p_user = auth.uid() then raise exception 'รีเซ็ตรหัสของตัวเองไม่ได้' using errcode = 'P0001'; end if;
  if m.role = 'head' then raise exception 'รีเซ็ตรหัสหัวหน้าไม่ได้' using errcode = 'P0001'; end if;
  code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int) % 1000000)::text, 6, '0');
  update auth.users set encrypted_password = extensions.crypt(code, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  if not found then raise exception 'ไม่พบบัญชีนี้' using errcode = 'P0001'; end if;
  update public.team_members set pw_temp = true, at = now(), by = who where user_id = p_user;
  update public.team_logis set pw_temp = true, at = now(), by = who where user_id = p_user;
  return code;
end $$;

-- ตั้งรหัสใหม่แล้ว (หลังเข้าด้วยรหัสชั่วคราว)
create or replace function public.team_pw_done() returns void
language sql security definer set search_path = public as $$
  update public.team_members set pw_temp = false where user_id = auth.uid();
  update public.team_logis set pw_temp = false where user_id = auth.uid();
$$;

-- ── บัญชีโลจิส (หัวหน้า) ──────────────────────────────────────────────────────
-- → [{user_id, email, name, menus, active, pw_temp, at, by}] เก่าก่อน
create or replace function public.team_logis_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.team_need_head();
  return coalesce((select jsonb_agg(to_jsonb(g) order by g.at, g.email) from public.team_logis g), '[]'::jsonb);
end $$;

-- รับคำขอเป็นบัญชีโลจิส หรือแก้ชื่อ / เมนู / เปิดปิด · คนในทีมเป็นบัญชีโลจิสไม่ได้
create or replace function public.team_logis_set(p_user uuid, p_name text, p_menus text[], p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare who text := public.team_need_head(); r public.team_requests; nm text := left(btrim(coalesce(p_name, '')), 40); m text[];
begin
  if exists (select 1 from public.team_members where user_id = p_user) then raise exception 'บัญชีนี้อยู่ในทีมแล้ว' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_menus) x where x is null or x <> all (array['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick'])) then raise exception 'เมนูไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select coalesce(array_agg(x order by array_position(array['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick'], x)), '{}') into m from (select distinct u.x from unnest(p_menus) u(x)) d;
  update public.team_logis g set name = coalesce(nullif(nm, ''), g.name), menus = m, active = coalesce(p_active, g.active), at = now(), by = who where g.user_id = p_user;
  if found then return; end if;
  select * into r from public.team_requests where user_id = p_user;
  if not found then raise exception 'ไม่พบคำขอนี้' using errcode = 'P0001'; end if;
  insert into public.team_logis (user_id, email, name, menus, active, by) values (r.user_id, r.email, coalesce(nullif(nm, ''), left(r.name, 40)), m, coalesce(p_active, true), who);
  delete from public.team_requests where user_id = p_user;
end $$;

-- เอาออกจากรายชื่อโลจิส (รับผิดประเภท / เลิกใช้) · เขาขอเข้าใหม่ได้
create or replace function public.team_logis_drop(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.team_need_head();
  delete from public.team_logis where user_id = p_user;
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
  if my_role is null or my_role not in ('head', 'lead', 'staff') then raise exception 'ไม่มีสิทธิ์บันทึก' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'ไม่มีอะไรให้บันทึก' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'ส่งทีละไม่เกิน 50 ก้อน' using errcode = 'P0001'; end if;
  -- พนักงาน: บันทึกได้แค่สมุดกะ / OT / OS ที่มาจริง · ชื่อคนบันทึกเป็นชื่อบัญชีเสมอ (ไม่รับชื่อที่เครื่องส่งมา)
  if my_role = 'staff' then
    if exists (select 1 from jsonb_array_elements(p_items) x
               where not public.team_staff_key(x ->> 'k') or jsonb_typeof(x -> 'v') is distinct from 'object') then
      raise exception 'พนักงานบันทึกได้เฉพาะสมุดกะ (ออเดอร์ติดปัญหา ปิดกะ OT)' using errcode = 'P0001';
    end if;
    who := left(coalesce((select name from public.team_members where user_id = auth.uid()), ''), 60);
  end if;
  -- พาสปอร์ตทักษะ (skill/…) — แสตมป์ / แต้ม / ของรางวัล ให้ได้เฉพาะหัวหน้า
  if my_role <> 'head' and exists (select 1 from jsonb_array_elements(p_items) x where x ->> 'k' like 'skill/%') then
    raise exception 'เฉพาะหัวหน้าบันทึกพาสปอร์ตทักษะได้' using errcode = 'P0001';
  end if;
  -- KPI ทีม (kpi/…) — เป้า ไฟล์เดิม อุบัติเหตุ แก้ได้เฉพาะหัวหน้า (team_v35_kpi)
  if my_role <> 'head' and exists (select 1 from jsonb_array_elements(p_items) x where x ->> 'k' like 'kpi/%') then
    raise exception 'เฉพาะหัวหน้าบันทึกหน้า KPI ทีมได้' using errcode = 'P0001';
  end if;
  -- อีเมลสรุปรายวัน (daily/…) — ผู้รับ และลิงก์สคริปต์ที่แอปส่งสิทธิ์ล็อกอินไปให้ แก้ได้เฉพาะหัวหน้า (team_v36_daily)
  if my_role <> 'head' and exists (select 1 from jsonb_array_elements(p_items) x where x ->> 'k' like 'daily/%') then
    raise exception 'เฉพาะหัวหน้าตั้งค่าอีเมลสรุปได้' using errcode = 'P0001';
  end if;
  -- ล็อกก้อนที่จะเขียนตามลำดับชื่อ สองเครื่องส่งพร้อมกันจะได้ไม่ค้างรอกัน
  perform 1 from public.team_kv where k in (select x ->> 'k' from jsonb_array_elements(p_items) x) order by k for update;
  for it in select * from jsonb_array_elements(p_items) loop
    base := coalesce((it ->> 'base')::bigint, 0);
    select * into cur from public.team_kv where k = it ->> 'k';
    hit := found;
    if (hit and cur.rev <> base) or (not hit and base <> 0) then
      bad := bad || case when hit then to_jsonb(cur) else jsonb_build_object('k', it ->> 'k', 'v', null, 'rev', 0) end;
    -- พนักงานลบรายการในสมุดกะได้เฉพาะที่ตัวเองบันทึก (แก้ / ปิดงานของคนอื่นได้ตามปกติ)
    elsif my_role = 'staff' and hit and (it ->> 'k') like 'roster/shiftLog/%' and jsonb_typeof(cur.v) = 'object'
      and exists (select 1 from jsonb_each(cur.v) o where not ((it -> 'v') ? o.key) and coalesce(o.value ->> 'by', '') <> who) then
      raise exception 'ลบได้เฉพาะรายการที่คุณบันทึกเอง — ให้หัวหน้าลบให้' using errcode = 'P0001';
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
  public.team_need_head(), public.team_approve(uuid, text, text), public.team_reject(uuid), public.team_set_member(uuid, text, boolean, text, text),
  public.kv_save(jsonb, text), public.team_ping(), public.team_keep_head(), public.team_staff_hidden(text), public.team_staff_key(text),
  public.team_emp_label(text), public.team_reset_pw(uuid), public.team_pw_done() from public, anon;
grant execute on function public.team_role(), public.team_me(), public.team_claim_first_head(text), public.team_request(text),
  public.team_approve(uuid, text, text), public.team_reject(uuid), public.team_set_member(uuid, text, boolean, text, text),
  public.kv_save(jsonb, text), public.team_ping(), public.team_reset_pw(uuid), public.team_pw_done(),
  public.team_staff_hidden(text) to authenticated;   -- team_staff_hidden ใช้ในกฎอ่าน team_kv (กฎเรียกด้วยสิทธิ์ของคนอ่าน)
grant execute on function public.team_ping() to anon;
-- Supabase ให้สิทธิ์ทุกฟังก์ชันใหม่กับคนล็อกอินโดยตรง — ตัวเหล่านี้ใช้ภายในเท่านั้น
revoke execute on function public.team_need_head(), public.team_keep_head(), public.team_emp_label(text),
  public.team_staff_key(text) from authenticated;
revoke execute on function public.team_logis_list(), public.team_logis_set(uuid, text, text[], boolean), public.team_logis_drop(uuid) from public, anon;
grant execute on function public.team_logis_list(), public.team_logis_set(uuid, text, text[], boolean), public.team_logis_drop(uuid) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  หน้าดูของ HR (roster/hr.html) และ Logis (shiftlog/logis.html) — เปิดด้วยรหัส ไม่ต้องมีบัญชีทีม
--  หัวหน้าตั้งรหัสในแอปทีม (ใส่รหัสเดิม HR_TOKEN / VIEW_TOKEN ได้ ลิงก์ที่เคยส่งไปใช้ต่อได้)
--  เก็บแค่ sha256 ของรหัส · คัดข้อมูลในฐานก่อนส่งเหมือน apps-script/roster-api.gs ทุกข้อ
--   HR    — ตารางกะ วันลา สาย OT แผน OS เสริม · ไม่มี KPI สมุดกะ คนขั้นต่ำ · คนละคนได้แค่ชื่อ ชื่อเล่น กลุ่ม วันหยุด
--   Logis — ออเดอร์ที่ค้างในสมุดกะ กับที่เพิ่งปิดไม่เกิน 3 วัน · ไม่มีรายชื่อ วันลา หรือเรื่องภายในทีม
--   น้อง  — พาสปอร์ตทักษะ (skill/view.html): ชื่อ ชื่อเล่น ระดับทักษะ แต้ม ของรางวัล · ไม่เห็นตารางกะ วันลา หรือใครกดให้
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.team_share (
  kind text primary key check (kind in ('hr', 'logis', 'backup', 'skill')),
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
alter table public.team_share add constraint team_share_kind_check check (kind in ('hr', 'logis', 'backup', 'skill'));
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
  if p_kind not in ('hr', 'logis', 'backup', 'skill') then raise exception 'ไม่รู้จักหน้านี้' using errcode = 'P0001'; end if;
  if tok = '' then delete from public.team_share where kind = p_kind; return; end if;
  if p_kind = 'backup' and length(tok) < 24 then raise exception 'รหัสสำรองต้องยาวอย่างน้อย 24 ตัว — กดสร้างรหัสในแอปทีม' using errcode = 'P0001'; end if;
  if length(tok) < 8 then raise exception 'รหัสต้องยาวอย่างน้อย 8 ตัว' using errcode = 'P0001'; end if;
  select kind into other from public.team_share where kind <> p_kind and hash = public.team_hash(tok) limit 1;
  if other is not null then
    raise exception '%', case when 'backup' in (p_kind, other) then 'รหัสสำรองต้องไม่ซ้ำกับรหัสหน้า HR / Logis'
      when 'skill' in (p_kind, other) then 'รหัสลิงก์น้องต้องไม่ซ้ำกับรหัสหน้าอื่น'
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
    'backup', (select jsonb_build_object('at', at, 'by', by, 'used', used_at, 'n', used_n) from public.team_share where kind = 'backup'),
    'skill',  (select jsonb_build_object('at', at, 'by', by, 'used', used_at) from public.team_share where kind = 'skill'));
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

-- น้องดูพาสปอร์ตทักษะ (public/team/skill/view.html) — รายชื่อพนักงาน (ชื่อ ชื่อเล่น · ไม่มี OS) + ตั้งค่า + สมุดแต้ม
-- สมุดแต้มส่งเฉพาะรายการที่ไม่ถูกยกเลิก และไม่ส่งว่าหัวหน้าคนไหนกดให้ (by) · log = {id: รายการ} ทุกเดือนรวมกัน
create or replace function public.team_share_skill(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text;
begin
  select hash into h from public.team_share where kind = 'skill';
  if h is null then raise exception 'ยังไม่ได้เปิดลิงก์พาสปอร์ตทักษะ — หัวหน้าตั้งรหัสในแอปทีม' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then raise exception 'รหัสไม่ถูกต้อง' using errcode = 'P0001'; end if;
  perform public.team_share_used('skill');
  return jsonb_build_object('app', 'skill',
    'at', (select coalesce((extract(epoch from max(at)) * 1000)::bigint, 0) from public.team_kv where k like 'skill/%'),
    'people', public.team_pick(public.team_roster_list('employees'), array['name', 'nick']),
    'cfg', (select v from public.team_kv where k = 'skill/cfg'),
    'log', (select coalesce(jsonb_object_agg(e.key, (
        select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) from jsonb_each(e.value) f
        where f.key in ('d', 'at', 'p', 't', 's', 'lv', 'pts', 'm', 'ref', 'why'))), '{}'::jsonb)
      from public.team_kv kv, jsonb_each(case when jsonb_typeof(kv.v) = 'object' then kv.v else '{}'::jsonb end) e
      where kv.k like 'skill/log/%' and jsonb_typeof(e.value) = 'object' and not (e.value ? 'void')));
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  สำรองไป Google Drive ทุกคืน (apps-script/team-backup.gs ในบัญชี Google ของหัวหน้า)
--  สคริปต์เรียกด้วยรหัสสำรอง (หัวหน้ากด "สร้างรหัส" ในแอปทีม · ฐานเก็บแค่ sha256) ได้ทุกก้อนใน team_kv + ก้อนของคลังของใช้ (store_rows)
--  + ก้อนของลงเวลาเติมน้ำมัน (fuel_rows) + ก้อนของส่งมอบด่วน (pickup_rows · ตัวหนังสือเท่านั้น ไม่มีรูป / ลายเซ็น)
--  + ก้อนคำขอแลกของ (team_private.redeem_rows · ทุกสถานะ รวมที่ยังรอหัวหน้า · team_v22_redeem_backup)
--  + ก้อนของออเดอร์กับยิงตรวจ (team_private.scan_rows · ไม่มีข้อมูลลูกค้า รูปสินค้า คลิป · team_v45_scan_backup)
--  ไม่มีรายชื่อสมาชิก อีเมล หรือรหัสหน้าอื่น · จำเวลา + จำนวนก้อนของครั้งล่าสุด ให้หัวหน้าเห็นในแท็บตั้งค่า
--  ไฟล์รูปเดียวกับปุ่ม ⬇ ดาวน์โหลด ในแอปทีม (TeamSync.backupFile) — กู้ = ยกจากไฟล์
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.team_backup(p_token text) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout to '60s' as $$
declare h text; items jsonb;
begin
  select hash into h from public.team_share where kind = 'backup';
  if h is null then raise exception 'ยังไม่ได้เปิดการสำรอง — หัวหน้ากด "สร้างรหัส" ในแอปทีม (ตั้งค่า)' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then
    raise exception 'รหัสสำรองไม่ถูกต้อง — สร้างรหัสใหม่ในแอปทีมแล้ววางในสคริปต์' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(x order by x ->> 'k' collate "C"), '[]'::jsonb) into items from (
    select jsonb_build_object('k', k, 'v', v, 'rev', rev, 'at', at, 'by', by) x from public.team_kv
    union all
    select value from jsonb_array_elements(public.store_rows())
    union all
    select value from jsonb_array_elements(public.fuel_rows())
    union all
    select value from jsonb_array_elements(public.pickup_rows())
    union all
    select value from jsonb_array_elements(team_private.redeem_rows())
    union all
    select value from jsonb_array_elements(team_private.scan_rows())) s;
  update public.team_share set used_at = now(), used_n = jsonb_array_length(items) where kind = 'backup';
  return jsonb_build_object('kind', 'outbound-team-backup', 'v', 1, 'made', now(), 'rows', items);
end $$;

revoke execute on function public.team_hash(text), public.team_set_share(text, text), public.team_share_state(), public.team_share_used(text),
  public.team_roster_list(text), public.team_roster_map(text), public.team_roster_at(), public.team_pick(jsonb, text[]),
  public.team_truthy(jsonb), public.team_str(jsonb), public.team_shift_defs(jsonb), public.team_hr_people(jsonb),
  public.team_by_name(jsonb, text[]), public.team_hr_osextra(jsonb), public.team_share_hr(text), public.team_share_logis(text),
  public.team_share_skill(text), public.team_backup(text)
  from public, anon, authenticated;
grant execute on function public.team_set_share(text, text), public.team_share_state() to authenticated;
grant execute on function public.team_share_hr(text), public.team_share_logis(text), public.team_share_skill(text), public.team_backup(text)
  to anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  คลังของใช้ทีม (public/team/store/) — วัสดุสิ้นเปลือง + อุปกรณ์ · คลังเดียว
--   • ยอดคงเหลือ = store_items.qty แก้ได้ผ่านฟังก์ชันเท่านั้น · ทุกการขยับเป็นแถวใน store_moves (ไม่ลบ — กลับรายการแทน)
--   • ฟังก์ชันที่เขียนทุกตัวเข้าคิวเดียวกัน สองเครื่องกดพร้อมกันไม่ทับกัน ไม่ติดลบ · เลขรันใหม่ = มากสุด + 1
--   • หัวหน้ากะ (lead) ขึ้นไป: เบิก รับ คืน นับ · รับของตามใบสั่ง · ยืม คืน แจ้งซ่อม ซ่อม ตรวจอุปกรณ์
--     หัวหน้า (head): แก้รายการของ / อุปกรณ์ / ใบสั่งซื้อ · กลับรายการ · เปลี่ยนสถานะอุปกรณ์ · กู้จากไฟล์สำรอง
--   • คนดู (viewer) อ่านได้อย่างเดียว · คนนอกทีมอ่านไม่ได้เลย
--   • โหมดซ้อม (public/team/store/store-db.js) ทำตามกฎชุดเดียวกัน — tests เทียบสองแบบ (src/data/team-store-db.test.js)
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.store_items (
  id        text primary key check (id ~ '^S\d{4,}$'),
  name      text not null check (length(name) between 1 and 80),
  unit      text not null default 'ชิ้น' check (length(unit) between 1 and 20),
  cat       text not null default '' check (length(cat) <= 40),
  size      text not null default '' check (length(size) <= 40),
  place     text not null default '' check (length(place) <= 40),
  barcode   text not null default '' check (length(barcode) <= 60),
  min_qty   numeric(14,2) not null default 0 check (min_qty >= 0),
  price     numeric(14,2) not null default 0 check (price >= 0),
  lead_days integer not null default 7 check (lead_days between 0 and 365),
  sort      integer not null default 0,
  note      text not null default '' check (length(note) <= 120),
  active    boolean not null default true,
  qty       numeric(14,2) not null default 0 check (qty >= 0),
  at        timestamptz not null default now(),
  by        text not null default ''
);
-- team_v5_store_per100: ใช้ต่อ 100 ออเดอร์ (เตรียมของก่อนวันโปร) · ว่าง = ให้แอปคิดจากที่เบิกจริง ÷ ออเดอร์ในสมุดกะ · 0 = ไม่เกี่ยวกับออเดอร์
alter table public.store_items add column if not exists per100 numeric(14,2) check (per100 is null or per100 between 0 and 100000);
-- team_v19_store_per0: ใช้/วัน ตั้งต้น (ยอดจากระบบเดิม) — แอปใช้แทนยอดที่คิดเอง จนเบิก / นับจริงครบ 4 สัปดาห์หลังวันที่ตั้ง (per0_day)
alter table public.store_items add column if not exists per0 numeric(14,2) check (per0 is null or (per0 > 0 and per0 <= 100000));
alter table public.store_items add column if not exists per0_day date;
create unique index if not exists store_items_name on public.store_items (lower(name)) where active;
create unique index if not exists store_items_barcode on public.store_items (barcode) where active and barcode <> '';

create table if not exists public.store_po (
  id     bigint primary key,
  no     text not null check (length(no) between 1 and 40),
  sup    text not null default '' check (length(sup) <= 60),
  day    date not null,
  due    date,
  note   text not null default '' check (length(note) <= 120),
  lines  jsonb not null default '[]',         -- [{item, qty, price, got, plan?:[{due, qty}], short?:[{due, qty}]}] · plan = แบ่งส่งเป็นงวด (team_v7) · short = ที่ขาดย้ายไปงวดหน้า (team_v8)
  status text not null default 'open' check (status in ('open', 'part', 'done', 'cancel')),
  at     timestamptz not null default now(),
  by     text not null default '',
  closed timestamptz
);
create unique index if not exists store_po_no on public.store_po (lower(no));

-- in = รับเข้า · out = เบิก · ret = คืน · adj = นับ / ยอดตั้งต้น · undo = กลับรายการ (qty ติดลบของแถวเดิม)
create table if not exists public.store_moves (
  id    bigint primary key,
  day   date not null,
  at    timestamptz not null default now(),
  item  text not null references public.store_items (id),
  kind  text not null check (kind in ('in', 'out', 'ret', 'adj', 'undo')),
  qty   numeric(14,2) not null check (qty <> 0),
  who   text not null default '' check (length(who) <= 60),
  doc   text not null default '' check (length(doc) <= 40),
  note  text not null default '' check (length(note) <= 120),
  po    bigint references public.store_po (id),
  undo  bigint unique,
  batch bigint not null,
  by    text not null default '',
  uid   uuid
);
create index if not exists store_moves_day on public.store_moves (day);
create index if not exists store_moves_item on public.store_moves (item, day);
-- team_v9_store_cut: นับตัดเบิก — แถวจากการนับเก็บยอดที่นับได้ (cnt) · นับตรงกับระบบก็จดแถว 0 ไว้เป็นหลักรอบนับ
--   (คิดยอดใช้ตามรอบนับ: หลังวันนับครั้งก่อน .. วันนับครั้งนี้ · ไม่มี cnt = แถวทั่วไป)
alter table public.store_moves add column if not exists cnt numeric(14,2) check (cnt is null or cnt between 0 and 1e9);
alter table public.store_moves drop constraint if exists store_moves_qty_check;
alter table public.store_moves add constraint store_moves_qty_check check (qty <> 0 or cnt is not null);

-- สถานะ: ok พร้อมใช้ · use ยืมอยู่ · wait รอซ่อม · fix ส่งซ่อม · bad เสีย · lost หาย · off ปลดระวาง
create table if not exists public.store_equip (
  id       text primary key check (id ~ '^[A-Z0-9][A-Z0-9_-]{1,19}$'),
  type     text not null check (type ~ '^[A-Z]{2,5}$'),
  name     text not null check (length(name) between 1 and 80),
  model    text not null default '' check (length(model) <= 60),
  serial   text not null default '' check (length(serial) <= 60),
  place    text not null default '' check (length(place) <= 40),
  price    numeric(14,2) not null default 0 check (price >= 0),
  bought   date,
  note     text not null default '' check (length(note) <= 120),
  status   text not null default 'ok' check (status in ('ok', 'use', 'wait', 'fix', 'bad', 'lost', 'off')),
  holder   text not null default '' check (length(holder) <= 60),
  due      date,
  out_day  date,
  checked  date,
  check_ok boolean,
  at       timestamptz not null default now(),
  by       text not null default ''
);
create unique index if not exists store_equip_serial on public.store_equip (serial) where serial <> '';

create table if not exists public.store_elog (
  id    bigint primary key,
  equip text not null references public.store_equip (id),
  kind  text not null check (kind in ('add', 'edit', 'borrow', 'return', 'repair', 'fix', 'check', 'status')),
  day   date not null,
  at    timestamptz not null default now(),
  st    text not null,
  who   text not null default '',
  note  text not null default '',
  info  jsonb not null default '{}',
  by    text not null default '',
  uid   uuid
);
create index if not exists store_elog_day on public.store_elog (day);
create index if not exists store_elog_equip on public.store_elog (equip, id);

alter table public.store_items enable row level security;
alter table public.store_po enable row level security;
alter table public.store_moves enable row level security;
alter table public.store_equip enable row level security;
alter table public.store_elog enable row level security;
revoke insert, update, delete, truncate on public.store_items, public.store_po, public.store_moves, public.store_equip, public.store_elog
  from anon, authenticated;
revoke all on public.store_items, public.store_po, public.store_moves, public.store_equip, public.store_elog from anon;
grant select on public.store_items, public.store_po, public.store_moves, public.store_equip, public.store_elog to authenticated;

drop policy if exists store_items_read on public.store_items;
create policy store_items_read on public.store_items for select to authenticated using (public.team_role() is not null);
drop policy if exists store_po_read on public.store_po;
create policy store_po_read on public.store_po for select to authenticated using (public.team_role() is not null);
drop policy if exists store_moves_read on public.store_moves;
create policy store_moves_read on public.store_moves for select to authenticated using (public.team_role() is not null);
drop policy if exists store_equip_read on public.store_equip;
create policy store_equip_read on public.store_equip for select to authenticated using (public.team_role() is not null);
drop policy if exists store_elog_read on public.store_elog;
create policy store_elog_read on public.store_elog for select to authenticated using (public.team_role() is not null);

-- ── ตัวช่วย (ใช้ภายในเท่านั้น) ──────────────────────────────────────────────────
-- วันนี้ตามเวลาไทย (+7 ตลอดปี ไม่มีเวลาออมแสง)
create or replace function public.store_today() returns date
language sql stable set search_path = public as $$ select ((now() at time zone 'UTC') + interval '7 hours')::date $$;

-- ข้อความจาก JSON: ตัดช่องว่างหัวท้าย ยาวไม่เกิน n ตัว · ไม่ใช่ข้อความ = ว่าง
create or replace function public.store_txt(j jsonb, n integer) returns text
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(j) = 'string' then left(btrim(j #>> '{}', E' \t\r\n'), n) else '' end
$$;

-- ข้อความจากช่องข้อความของฟังก์ชัน
create or replace function public.store_str(p text, n integer) returns text
language sql immutable set search_path = public as $$ select left(btrim(coalesce(p, ''), E' \t\r\n'), n) $$;

-- ตัวเลขจาก JSON ปัดสองตำแหน่ง · ไม่ใช่ตัวเลข = null
create or replace function public.store_num(j jsonb) returns numeric
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(j) = 'number' then round((j #>> '{}')::numeric, 2) end
$$;

-- 'YYYY-MM-DD' → วันที่ · ว่าง = null · ผิดรูป = แจ้ง
create or replace function public.store_date(p text) returns date
language plpgsql immutable set search_path = public as $$
begin
  if coalesce(p, '') = '' then return null; end if;
  if p !~ '^20\d\d-\d\d-\d\d$' then raise exception 'วันที่ไม่ถูกต้อง: %', p using errcode = 'P0001'; end if;
  return p::date;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'วันที่ไม่ถูกต้อง: %', p using errcode = 'P0001';
end $$;

-- วันที่ลงรายการ: ว่าง = วันนี้ · ล่วงหน้าไม่ได้ · ย้อนหลังไม่เกิน 62 วัน
create or replace function public.store_day(p text) returns date
language plpgsql stable set search_path = public as $$
declare d date := public.store_date(p); t date := public.store_today();
begin
  if d is null then return t; end if;
  if d > t then raise exception 'ลงวันที่ล่วงหน้าไม่ได้' using errcode = 'P0001'; end if;
  if d < t - 62 then raise exception 'ลงย้อนหลังได้ไม่เกิน 62 วัน' using errcode = 'P0001'; end if;
  return d;
end $$;

-- คนที่กำลังบันทึก: หัวหน้ากะขึ้นไป (p_head = เฉพาะหัวหน้า) · เข้าคิวเขียนของคลัง · คืนชื่อสมาชิก
create or replace function public.store_who(p_head boolean) returns text
language plpgsql security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found or m.role not in ('head', 'lead') then raise exception 'ไม่มีสิทธิ์บันทึก' using errcode = 'P0001'; end if;
  if p_head and m.role <> 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(7262001);
  return coalesce(nullif(m.name, ''), case when m.role = 'head' then 'หัวหน้า' else 'หัวหน้ากะ' end);
end $$;

-- เบิก / คืน / รับเข้า (รวมรับตามใบสั่ง): พนักงาน (staff) บันทึกได้ด้วย — หน้างานใช้มือถือเอง · staff = true ให้ store_post ล็อกชื่อคนเบิก / คืน เป็นชื่อบัญชีตัวเอง
-- นับ / ปรับ / กลับรายการ / ใบสั่ง / ของ ยังใช้ store_who เดิม (หัวหน้ากะขึ้นไป)
create or replace function public.store_who_mv(out who text, out staff boolean)
language plpgsql security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found or m.role not in ('head', 'lead', 'staff') then raise exception 'ไม่มีสิทธิ์บันทึก' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(7262001);
  staff := m.role = 'staff';
  who := coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' when 'lead' then 'หัวหน้ากะ' else 'พนักงาน' end);
end $$;

-- ชื่อสถานะอุปกรณ์ในข้อความแจ้ง
create or replace function public.store_st(s text) returns text
language sql immutable set search_path = public as $$
  select case s when 'ok' then 'พร้อมใช้' when 'use' then 'ยืมอยู่' when 'wait' then 'รอซ่อม' when 'fix' then 'ส่งซ่อม'
    when 'bad' then 'เสีย' when 'lost' then 'หาย' when 'off' then 'ปลดระวาง' else s end
$$;

-- สถานะใบสั่งจากยอดรับ: ครบทุกบรรทัด = done · รับบ้าง = part · ยังไม่รับ = open (ยกเลิกแล้วคงเดิม)
create or replace function public.store_po_fix(p_id bigint) returns public.store_po
language plpgsql security definer set search_path = public as $$
declare p public.store_po; n_all int; n_full int; n_got int;
begin
  select * into p from public.store_po where id = p_id;
  if p.status = 'cancel' then return p; end if;
  select count(*), count(*) filter (where (x ->> 'got')::numeric >= (x ->> 'qty')::numeric), count(*) filter (where (x ->> 'got')::numeric > 0)
    into n_all, n_full, n_got from jsonb_array_elements(p.lines) x;
  update public.store_po set
    status = case when n_full = n_all then 'done' when n_got > 0 then 'part' else 'open' end,
    closed = case when n_full = n_all then coalesce(closed, now()) end
  where id = p_id returning * into p;
  return p;
end $$;

-- ── รายการของ (หัวหน้า) ─────────────────────────────────────────────────────────
-- p_items = [{id?, name, unit, cat, size, place, barcode, min_qty, price, lead_days, sort, note, active, qty?}]
-- มี id = แก้ (ช่องที่ไม่ส่งมาคงเดิม · qty แก้ตรงนี้ไม่ได้ ต้องนับ) · ไม่มี id = ของใหม่ qty = ยอดตั้งต้น
--   per100 = ใช้ต่อ 100 ออเดอร์ · per0 = ใช้/วัน ตั้งต้น (ว่าง / 0 = ไม่มี · เลขเปลี่ยน = per0_day เป็นวันนี้ เริ่มนับ 4 สัปดาห์ใหม่)
-- เลิกใช้ได้เมื่อของเหลือ 0 · ชื่อ / บาร์โค้ดซ้ำกับของที่ใช้อยู่ไม่ได้ · คืน {items, moves}
create or replace function public.store_items_save(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.store_who(true);
  it jsonb; cur public.store_items; hit boolean; v_id text; v_name text; v_bar text; v_act boolean;
  v_min numeric; v_price numeric; v_lead numeric; v_sort numeric; v_qty numeric; v_p100 numeric; v_p0 numeric; v_p0d date; k int; n int;
  mv public.store_moves; bat bigint; out_items jsonb := '[]'; out_moves jsonb := '[]';
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p_items);
  if k = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if k > 500 then raise exception 'ส่งทีละไม่เกิน 500 รายการ' using errcode = 'P0001'; end if;
  for it in select x from jsonb_array_elements(p_items) x loop
    if jsonb_typeof(it) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_id := public.store_txt(it -> 'id', 20);
    hit := false;
    if v_id <> '' then
      select * into cur from public.store_items where id = v_id;
      if not found then raise exception 'ไม่พบของรหัส %', v_id using errcode = 'P0001'; end if;
      hit := true;
    end if;
    v_name := case when it ? 'name' then public.store_txt(it -> 'name', 80) when hit then cur.name else '' end;
    if v_name = '' then raise exception 'ใส่ชื่อของ' using errcode = 'P0001'; end if;
    v_min := case when it ? 'min_qty' then public.store_num(it -> 'min_qty') when hit then cur.min_qty else 0 end;
    v_price := case when it ? 'price' then public.store_num(it -> 'price') when hit then cur.price else 0 end;
    v_lead := case when it ? 'lead_days' then public.store_num(it -> 'lead_days') when hit then cur.lead_days else 7 end;
    v_sort := case when it ? 'sort' then public.store_num(it -> 'sort') when hit then cur.sort else 0 end;
    if v_min is null or v_min < 0 or v_min > 1e9 or v_price is null or v_price < 0 or v_price > 1e9
       or v_lead is null or v_lead <> trunc(v_lead) or v_lead < 0 or v_lead > 365
       or v_sort is null or v_sort <> trunc(v_sort) or v_sort < 0 or v_sort > 99999 then
      raise exception 'ตัวเลขไม่ถูกต้อง: %', v_name using errcode = 'P0001';
    end if;
    -- ใช้ต่อ 100 ออเดอร์: null / "" = ให้แอปคิดเอง · ตัวเลข 0–100000
    if it ? 'per100' and jsonb_typeof(it -> 'per100') <> 'null' and coalesce(it ->> 'per100', '') <> '' then
      v_p100 := public.store_num(it -> 'per100');
      if v_p100 is null or v_p100 < 0 or v_p100 > 100000 then raise exception 'ใช้ต่อ 100 ออเดอร์ไม่ถูกต้อง: %', v_name using errcode = 'P0001'; end if;
    else
      v_p100 := case when it ? 'per100' then null when hit then cur.per100 else null end;
    end if;
    -- ใช้/วัน ตั้งต้น: null / "" / 0 = ไม่มี · ตัวเลขไม่เกิน 100000
    if it ? 'per0' and jsonb_typeof(it -> 'per0') <> 'null' and coalesce(it ->> 'per0', '') <> '' then
      v_p0 := public.store_num(it -> 'per0');
      if v_p0 is null or v_p0 < 0 or v_p0 > 100000 then raise exception 'ใช้/วัน ตั้งต้นไม่ถูกต้อง: %', v_name using errcode = 'P0001'; end if;
      v_p0 := nullif(v_p0, 0);
    else
      v_p0 := case when it ? 'per0' then null when hit then cur.per0 else null end;
    end if;
    v_p0d := case when v_p0 is null then null when hit and cur.per0 = v_p0 and cur.per0_day is not null then cur.per0_day else public.store_today() end;
    if not hit and not (it ? 'sort') then select coalesce(max(sort), -1) + 1 into v_sort from public.store_items; end if;
    v_act := case when jsonb_typeof(it -> 'active') = 'boolean' then (it ->> 'active')::boolean when hit then cur.active else true end;
    if hit and cur.active and not v_act and cur.qty <> 0 then
      raise exception '% ยังมีของ % % — เบิกออกหรือนับให้เหลือ 0 ก่อนเลิกใช้', v_name, trim_scale(cur.qty), cur.unit using errcode = 'P0001';
    end if;
    if v_act and exists (select 1 from public.store_items where active and lower(name) = lower(v_name) and id <> v_id) then
      raise exception 'ชื่อ "%" มีอยู่แล้ว', v_name using errcode = 'P0001';
    end if;
    v_bar := case when it ? 'barcode' then public.store_txt(it -> 'barcode', 60) when hit then cur.barcode else '' end;
    if v_act and v_bar <> '' and exists (select 1 from public.store_items where active and barcode = v_bar and id <> v_id) then
      raise exception 'บาร์โค้ด % ซ้ำกับของอื่น', v_bar using errcode = 'P0001';
    end if;
    v_qty := 0;
    if not hit and it ? 'qty' then
      v_qty := public.store_num(it -> 'qty');
      if v_qty is null or v_qty < 0 or v_qty > 1e9 then raise exception 'ยอดตั้งต้นของ % ไม่ถูกต้อง', v_name using errcode = 'P0001'; end if;
    end if;
    if hit then
      update public.store_items set name = v_name,
        unit = case when it ? 'unit' then coalesce(nullif(public.store_txt(it -> 'unit', 20), ''), 'ชิ้น') else unit end,
        cat = case when it ? 'cat' then public.store_txt(it -> 'cat', 40) else cat end,
        size = case when it ? 'size' then public.store_txt(it -> 'size', 40) else size end,
        place = case when it ? 'place' then public.store_txt(it -> 'place', 40) else place end,
        barcode = v_bar, min_qty = v_min, price = v_price, lead_days = v_lead, sort = v_sort, per100 = v_p100,
        per0 = v_p0, per0_day = v_p0d,
        note = case when it ? 'note' then public.store_txt(it -> 'note', 120) else note end,
        active = v_act, at = now(), by = who
      where id = v_id returning * into cur;
    else
      select coalesce(max(substr(id, 2)::int), 0) + 1 into n from public.store_items;
      v_id := 'S' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
      insert into public.store_items (id, name, unit, cat, size, place, barcode, min_qty, price, lead_days, sort, note, active, qty, by, per100, per0, per0_day)
      values (v_id, v_name, coalesce(nullif(public.store_txt(it -> 'unit', 20), ''), 'ชิ้น'), public.store_txt(it -> 'cat', 40),
        public.store_txt(it -> 'size', 40), public.store_txt(it -> 'place', 40), v_bar, v_min, v_price, v_lead, v_sort,
        public.store_txt(it -> 'note', 120), v_act, v_qty, who, v_p100, v_p0, v_p0d)
      returning * into cur;
      if v_qty > 0 then
        select coalesce(max(id), 0) + 1 into n from public.store_moves;
        bat := coalesce(bat, n);
        insert into public.store_moves (id, day, item, kind, qty, note, batch, by, uid)
        values (n, public.store_today(), v_id, 'adj', v_qty, 'ยอดตั้งต้น', bat, who, auth.uid())
        returning * into mv;
        out_moves := out_moves || (to_jsonb(mv) - 'uid');
      end if;
    end if;
    out_items := out_items || to_jsonb(cur);
  end loop;
  return jsonb_build_object('items', out_items, 'moves', out_moves);
end $$;

-- ── เบิก / รับ / คืน / นับ (หัวหน้ากะขึ้นไป) ─────────────────────────────────────
-- p_kind: in รับเข้า · out เบิก (ต้องมีชื่อคนเบิก ของต้องพอ) · ret คืน (ต้องมีชื่อ) · count นับ (qty = ยอดที่นับได้ → แถว adj ส่วนต่าง)
--   cut นับตัดเบิก (ต้องมีชื่อคนนับ): ทุกบรรทัดเป็นแถว cnt = ยอดที่นับ · ขาด → out (ใช้ไป) · เกิน → adj · ตรง → adj 0 (หลักรอบนับ)
-- p_lines = [{item, qty, note?, price?}] ไม่เกิน 100 บรรทัด ของละบรรทัด · price ของ in = ราคาล่าสุดของของนั้น
-- ตรวจครบทุกบรรทัดก่อนบันทึก ผิดบรรทัดเดียวไม่บันทึกสักบรรทัด · คืน {batch, moves, items:[{id, qty}]}
create or replace function public.store_post(p_kind text, p_day text, p_lines jsonb, p_who text, p_doc text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text; staff boolean := false;
  d date; v_who text := public.store_str(p_who, 60); v_doc text := public.store_str(p_doc, 40); v_note text := public.store_str(p_note, 120);
  l jsonb; i public.store_items; q numeric; dq numeric; pr numeric; v_item text; seen text[] := '{}'; k int;
  mv public.store_moves; n bigint; bat bigint; out_moves jsonb := '[]'; out_items jsonb := '[]';
begin
  -- เบิก / คืน / รับเข้า: พนักงานทำได้ (เบิก / คืน ในชื่อตัวเอง) · นับ = หัวหน้ากะขึ้นไป
  if coalesce(p_kind, '') in ('in', 'out', 'ret') then select w.who, w.staff into who, staff from public.store_who_mv() w;
  else who := public.store_who(false); end if;
  if staff and p_kind in ('out', 'ret') then v_who := who; end if;
  if p_kind is null or p_kind not in ('in', 'out', 'ret', 'count', 'cut') then raise exception 'ไม่รู้จักรายการนี้' using errcode = 'P0001'; end if;
  d := public.store_day(p_day);
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p_lines);
  if k = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if k > 100 then raise exception 'ส่งทีละไม่เกิน 100 รายการ' using errcode = 'P0001'; end if;
  if p_kind = 'out' and v_who = '' then raise exception 'ใส่ชื่อคนเบิก' using errcode = 'P0001'; end if;
  if p_kind = 'ret' and v_who = '' then raise exception 'ใส่ชื่อคนคืน' using errcode = 'P0001'; end if;
  if p_kind = 'cut' and v_who = '' then raise exception 'ใส่ชื่อคนนับ' using errcode = 'P0001'; end if;
  for l in select x from jsonb_array_elements(p_lines) x loop
    if jsonb_typeof(l) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_item := public.store_txt(l -> 'item', 20);
    select * into i from public.store_items where id = v_item;
    if not found then raise exception 'ไม่พบของรหัส %', v_item using errcode = 'P0001'; end if;
    if not i.active then raise exception '% เลิกใช้แล้ว', i.name using errcode = 'P0001'; end if;
    if v_item = any (seen) then raise exception '% ซ้ำในใบเดียวกัน', i.name using errcode = 'P0001'; end if;
    seen := seen || v_item;
    q := public.store_num(l -> 'qty');
    if q is null or q > 1e9 or (p_kind in ('count', 'cut') and q < 0) or (p_kind not in ('count', 'cut') and q <= 0) then
      raise exception 'จำนวนของ % ไม่ถูกต้อง', i.name using errcode = 'P0001';
    end if;
    if p_kind = 'out' and q > i.qty then
      raise exception 'ของไม่พอ: % เหลือ % %', i.name, trim_scale(i.qty), i.unit using errcode = 'P0001';
    end if;
  end loop;
  for l in select x from jsonb_array_elements(p_lines) x loop
    select * into i from public.store_items where id = public.store_txt(l -> 'item', 20);
    q := public.store_num(l -> 'qty');
    dq := case p_kind when 'out' then -q when 'count' then q - i.qty when 'cut' then q - i.qty else q end;
    if dq <> 0 or p_kind = 'cut' then
      select coalesce(max(id), 0) + 1 into n from public.store_moves;
      bat := coalesce(bat, n);
      insert into public.store_moves (id, day, item, kind, qty, who, doc, note, batch, by, uid, cnt)
      values (n, d, i.id, case when p_kind = 'count' then 'adj' when p_kind = 'cut' then case when dq < 0 then 'out' else 'adj' end else p_kind end,
        dq, v_who, v_doc, coalesce(nullif(public.store_txt(l -> 'note', 120), ''), v_note), bat, who, auth.uid(),
        case when p_kind = 'cut' then q end)
      returning * into mv;
      pr := case when p_kind = 'in' then public.store_num(l -> 'price') end;
      update public.store_items set qty = qty + dq, price = case when pr > 0 and pr <= 1e9 then pr else price end
      where id = i.id returning * into i;
      out_moves := out_moves || (to_jsonb(mv) - 'uid');
      out_items := out_items || jsonb_build_object('id', i.id, 'qty', i.qty);
    end if;
  end loop;
  return jsonb_build_object('batch', bat, 'moves', out_moves, 'items', out_items);
end $$;

-- ── กลับรายการ (หัวหน้า) — แถวใหม่ติดลบของแถวเดิม ลงวันเดียวกับแถวเดิม · กลับได้ครั้งเดียว · ห้ามติดลบ ──
create or replace function public.store_undo(p_id bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.store_who(true); m public.store_moves; i public.store_items; mv public.store_moves; n bigint;
begin
  select * into m from public.store_moves where id = p_id;
  if not found then raise exception 'ไม่พบรายการนี้' using errcode = 'P0001'; end if;
  if m.kind = 'undo' then raise exception 'รายการนี้เป็นการกลับรายการอยู่แล้ว' using errcode = 'P0001'; end if;
  if exists (select 1 from public.store_moves where undo = p_id) then raise exception 'รายการนี้กลับรายการไปแล้ว' using errcode = 'P0001'; end if;
  select * into i from public.store_items where id = m.item;
  if i.qty - m.qty < 0 then
    raise exception 'กลับรายการไม่ได้ — % จะติดลบ (เหลือ % %)', i.name, trim_scale(i.qty), i.unit using errcode = 'P0001';
  end if;
  select coalesce(max(id), 0) + 1 into n from public.store_moves;
  insert into public.store_moves (id, day, item, kind, qty, who, doc, note, po, undo, batch, by, uid, cnt)   -- cnt ตามแถวเดิม (กลับแถวนับตรง 0 ได้ = ยกเลิกรอบนับ)
  values (n, m.day, m.item, 'undo', -m.qty, m.who, m.doc, public.store_str(p_note, 120), m.po, m.id, n, who, auth.uid(), m.cnt)
  returning * into mv;
  update public.store_items set qty = qty - m.qty where id = m.item returning * into i;
  if m.po is not null then
    update public.store_po set lines = (
      select jsonb_agg(case when x ->> 'item' = m.item then jsonb_set(x, '{got}', to_jsonb(round((x ->> 'got')::numeric - m.qty, 2))) else x end order by o)
      from jsonb_array_elements(lines) with ordinality t(x, o))
    where id = m.po;
    perform public.store_po_fix(m.po);
  end if;
  return jsonb_build_object('batch', n, 'moves', jsonb_build_array(to_jsonb(mv) - 'uid'),
    'items', jsonb_build_array(jsonb_build_object('id', i.id, 'qty', i.qty)));
end $$;

-- ── ใบสั่งซื้อ ─────────────────────────────────────────────────────────────────
-- หัวหน้าสร้าง / แก้ (ยังไม่ปิด) · p = {id?, no?, sup, day, due, note, lines:[{item, qty, price?, plan?:[{due, qty}]}]}
-- เลขใบว่าง = PO-ปปดด-nn ให้เอง · แก้แล้วจำนวนต้องไม่น้อยกว่าที่รับแล้ว · บรรทัดที่รับแล้วลบไม่ได้
-- plan = แบ่งส่งเป็นงวด (ใบสั่งทั้งเดือน ส่งสัปดาห์ละครั้ง): ไม่เกิน 12 งวด · วันไม่ซ้ำ ไม่ก่อนวันสั่ง · รวมทุกงวด = จำนวนสั่ง
--   มีงวด = กำหนดของเข้าของใบเป็นงวดสุดท้าย · รับของยังรับรวมต่อบรรทัด (ที่รับแล้วนับเข้างวดแรก ๆ ก่อน ฝั่งหน้าเว็บคิดเอง)
-- short = ที่ร้านส่งขาดแล้วย้ายไปงวดหน้า [{due, qty}] ไม่เกิน 24 · ไม่ส่งมาตอนแก้ = เก็บของเดิม (คะแนนร้านยังเห็นว่างวดนั้นไม่ครบ)
create or replace function public.store_po_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.store_who(true);
  cur public.store_po; hit boolean := false; v_id bigint; v_no text; v_day date; v_due date; v_lines jsonb := '[]';
  l jsonb; i public.store_items; q numeric; pr numeric; g numeric; v_item text; seen text[] := '{}'; k int; old jsonb;
  r jsonb; v_plan jsonb; rd date; rq numeric; v_sum numeric; v_dates date[]; v_last date; v_short jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if jsonb_typeof(p -> 'id') = 'number' then
    select * into cur from public.store_po where id = (p ->> 'id')::bigint;
    if not found then raise exception 'ไม่พบใบสั่งซื้อนี้' using errcode = 'P0001'; end if;
    if cur.status in ('done', 'cancel') then raise exception 'ใบนี้ปิดแล้ว แก้ไม่ได้' using errcode = 'P0001'; end if;
    hit := true;
  end if;
  v_day := coalesce(case when p ? 'day' then public.store_date(p ->> 'day') when hit then cur.day end, public.store_today());
  v_due := case when p ? 'due' then public.store_date(p ->> 'due') when hit then cur.due end;
  if v_due < v_day then raise exception 'วันของเข้าต้องไม่ก่อนวันสั่ง' using errcode = 'P0001'; end if;
  v_no := case when p ? 'no' then public.store_txt(p -> 'no', 40) when hit then cur.no else '' end;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' then raise exception 'ใส่ของที่จะสั่งอย่างน้อย 1 รายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p -> 'lines');
  if k = 0 then raise exception 'ใส่ของที่จะสั่งอย่างน้อย 1 รายการ' using errcode = 'P0001'; end if;
  if k > 100 then raise exception 'ใบเดียวสั่งได้ไม่เกิน 100 รายการ' using errcode = 'P0001'; end if;
  for l in select x from jsonb_array_elements(p -> 'lines') x loop
    if jsonb_typeof(l) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_item := public.store_txt(l -> 'item', 20);
    select * into i from public.store_items where id = v_item;
    if not found then raise exception 'ไม่พบของรหัส %', v_item using errcode = 'P0001'; end if;
    if not i.active then raise exception '% เลิกใช้แล้ว', i.name using errcode = 'P0001'; end if;
    if v_item = any (seen) then raise exception '% ซ้ำในใบเดียวกัน', i.name using errcode = 'P0001'; end if;
    seen := seen || v_item;
    q := public.store_num(l -> 'qty');
    if q is null or q <= 0 or q > 1e9 then raise exception 'จำนวนของ % ไม่ถูกต้อง', i.name using errcode = 'P0001'; end if;
    pr := case when l ? 'price' then public.store_num(l -> 'price') else i.price end;
    if pr is null or pr < 0 or pr > 1e9 then raise exception 'ราคาของ % ไม่ถูกต้อง', i.name using errcode = 'P0001'; end if;
    g := null;
    if hit then select (x ->> 'got')::numeric into g from jsonb_array_elements(cur.lines) x where x ->> 'item' = v_item limit 1; end if;
    g := coalesce(g, 0);
    if q < g then raise exception '% รับแล้ว % % สั่งน้อยกว่านี้ไม่ได้', i.name, trim_scale(g), i.unit using errcode = 'P0001'; end if;
    v_plan := null;
    if jsonb_typeof(l -> 'plan') = 'array' and jsonb_array_length(l -> 'plan') > 0 then
      if jsonb_array_length(l -> 'plan') > 12 then raise exception '% แบ่งส่งได้ไม่เกิน 12 งวด', i.name using errcode = 'P0001'; end if;
      v_plan := '[]'; v_sum := 0; v_dates := '{}';
      for r in select x from jsonb_array_elements(l -> 'plan') x loop
        if jsonb_typeof(r) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
        rd := public.store_date(r ->> 'due');
        if rd is null then raise exception 'งวดส่งของ % ใส่วันที่ด้วย', i.name using errcode = 'P0001'; end if;
        if rd < v_day then raise exception 'งวดส่งของ % ต้องไม่ก่อนวันสั่ง', i.name using errcode = 'P0001'; end if;
        if rd = any (v_dates) then raise exception '% มีงวดส่งวันเดียวกันซ้ำ', i.name using errcode = 'P0001'; end if;
        v_dates := v_dates || rd;
        rq := public.store_num(r -> 'qty');
        if rq is null or rq <= 0 or rq > 1e9 then raise exception 'จำนวนงวดส่งของ % ไม่ถูกต้อง', i.name using errcode = 'P0001'; end if;
        v_sum := v_sum + rq;
        v_plan := v_plan || jsonb_build_object('due', rd, 'qty', rq);
      end loop;
      if v_sum <> q then
        raise exception 'งวดส่งของ % รวม % ไม่เท่าจำนวนสั่ง %', i.name, trim_scale(v_sum), trim_scale(q) using errcode = 'P0001';
      end if;
      select jsonb_agg(x order by x ->> 'due') into v_plan from jsonb_array_elements(v_plan) x;
      v_last := greatest(v_last, (select max(d) from unnest(v_dates) d));
    end if;
    v_short := null;   -- ที่ขาดซึ่งย้ายไปงวดหน้าแล้ว (คะแนนร้าน) · ไม่ส่งมา = เก็บของเดิม (team_v8)
    if l ? 'short' then
      if jsonb_typeof(l -> 'short') <> 'array' or jsonb_array_length(l -> 'short') > 24 then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
      for r in select x from jsonb_array_elements(l -> 'short') x loop
        if jsonb_typeof(r) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
        rd := public.store_date(r ->> 'due'); rq := public.store_num(r -> 'qty');
        if rd is null or rq is null or rq <= 0 or rq > 1e9 then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
        v_short := coalesce(v_short, '[]'::jsonb) || jsonb_build_object('due', rd, 'qty', rq);
      end loop;
    elsif hit then
      select x -> 'short' into v_short from jsonb_array_elements(cur.lines) x where x ->> 'item' = v_item limit 1;
    end if;
    v_lines := v_lines || (jsonb_build_object('item', v_item, 'qty', q, 'price', pr, 'got', g)
      || case when v_plan is null then '{}'::jsonb else jsonb_build_object('plan', v_plan) end
      || case when v_short is null then '{}'::jsonb else jsonb_build_object('short', v_short) end);
  end loop;
  if v_last is not null then v_due := v_last; end if;   -- แบ่งงวด → ของเข้าครบ = งวดสุดท้าย
  if hit then
    select x into old from jsonb_array_elements(cur.lines) x where (x ->> 'got')::numeric > 0 and not (x ->> 'item' = any (seen)) limit 1;
    if old is not null then
      raise exception '% รับแล้ว ลบออกจากใบไม่ได้', (select name from public.store_items where id = old ->> 'item') using errcode = 'P0001';
    end if;
  end if;
  if v_no = '' then
    k := 1;
    loop
      v_no := 'PO-' || to_char(v_day, 'YYMM') || '-' || case when k < 100 then lpad(k::text, 2, '0') else k::text end;
      exit when not exists (select 1 from public.store_po where lower(no) = lower(v_no));
      k := k + 1;
    end loop;
  elsif exists (select 1 from public.store_po where lower(no) = lower(v_no) and id <> coalesce(cur.id, 0)) then
    raise exception 'เลขใบสั่ง % มีอยู่แล้ว', v_no using errcode = 'P0001';
  end if;
  if hit then
    v_id := cur.id;
    update public.store_po set no = v_no, sup = case when p ? 'sup' then public.store_txt(p -> 'sup', 60) else sup end,
      day = v_day, due = v_due, note = case when p ? 'note' then public.store_txt(p -> 'note', 120) else note end,
      lines = v_lines, at = now(), by = who
    where id = v_id;
  else
    select coalesce(max(id), 0) + 1 into v_id from public.store_po;
    insert into public.store_po (id, no, sup, day, due, note, lines, by)
    values (v_id, v_no, public.store_txt(p -> 'sup', 60), v_day, v_due, public.store_txt(p -> 'note', 120), v_lines, who);
  end if;
  return to_jsonb(public.store_po_fix(v_id));
end $$;

-- หัวหน้ากะขึ้นไปรับของตามใบสั่ง (รับทีละบางส่วนได้ ไม่เกินที่ค้าง) — แถวรับเข้าผูกเลขใบ · ราคาจากใบ = ราคาล่าสุดของของ
create or replace function public.store_po_receive(p_id bigint, p_day text, p_lines jsonb, p_doc text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := (select w.who from public.store_who_mv() w);   -- พนักงานรับของตามใบได้ด้วย
  po public.store_po; d date; l jsonb; pl jsonb; v_item text; i public.store_items; q numeric; pr numeric; seen text[] := '{}'; k int;
  v_doc text; mv public.store_moves; n bigint; bat bigint; out_moves jsonb := '[]'; out_items jsonb := '[]';
begin
  select * into po from public.store_po where id = p_id;
  if not found then raise exception 'ไม่พบใบสั่งซื้อนี้' using errcode = 'P0001'; end if;
  if po.status = 'done' then raise exception 'ใบนี้รับครบแล้ว' using errcode = 'P0001'; end if;
  if po.status = 'cancel' then raise exception 'ใบนี้ยกเลิกแล้ว' using errcode = 'P0001'; end if;
  d := public.store_day(p_day);
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p_lines);
  if k = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if k > 100 then raise exception 'ส่งทีละไม่เกิน 100 รายการ' using errcode = 'P0001'; end if;
  for l in select x from jsonb_array_elements(p_lines) x loop
    if jsonb_typeof(l) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_item := public.store_txt(l -> 'item', 20);
    select x into pl from jsonb_array_elements(po.lines) x where x ->> 'item' = v_item limit 1;
    select * into i from public.store_items where id = v_item;
    if pl is null then raise exception '% ไม่อยู่ในใบสั่งนี้', coalesce(i.name, v_item) using errcode = 'P0001'; end if;
    if not i.active then raise exception '% เลิกใช้แล้ว', i.name using errcode = 'P0001'; end if;
    if v_item = any (seen) then raise exception '% ซ้ำในใบเดียวกัน', i.name using errcode = 'P0001'; end if;
    seen := seen || v_item;
    q := public.store_num(l -> 'qty');
    if q is null or q <= 0 or q > 1e9 then raise exception 'จำนวนของ % ไม่ถูกต้อง', i.name using errcode = 'P0001'; end if;
    if q > (pl ->> 'qty')::numeric - (pl ->> 'got')::numeric then
      raise exception 'รับเกินใบสั่ง: % ค้างรับ % %', i.name, trim_scale((pl ->> 'qty')::numeric - (pl ->> 'got')::numeric), i.unit using errcode = 'P0001';
    end if;
  end loop;
  v_doc := coalesce(nullif(public.store_str(p_doc, 40), ''), po.no);
  for l in select x from jsonb_array_elements(p_lines) x loop
    v_item := public.store_txt(l -> 'item', 20);
    q := public.store_num(l -> 'qty');
    select coalesce(max(id), 0) + 1 into n from public.store_moves;
    bat := coalesce(bat, n);
    insert into public.store_moves (id, day, item, kind, qty, who, doc, note, po, batch, by, uid)
    values (n, d, v_item, 'in', q, po.sup, v_doc, coalesce(nullif(public.store_txt(l -> 'note', 120), ''), public.store_str(p_note, 120)),
      po.id, bat, who, auth.uid())
    returning * into mv;
    select (x ->> 'price')::numeric into pr from jsonb_array_elements(po.lines) x where x ->> 'item' = v_item limit 1;
    update public.store_items set qty = qty + q, price = case when pr > 0 then pr else price end where id = v_item returning * into i;
    update public.store_po set lines = (
      select jsonb_agg(case when x ->> 'item' = v_item then jsonb_set(x, '{got}', to_jsonb(round((x ->> 'got')::numeric + q, 2))) else x end order by o)
      from jsonb_array_elements(lines) with ordinality t(x, o))
    where id = po.id;
    out_moves := out_moves || (to_jsonb(mv) - 'uid');
    out_items := out_items || jsonb_build_object('id', i.id, 'qty', i.qty);
  end loop;
  po := public.store_po_fix(po.id);
  return jsonb_build_object('batch', bat, 'moves', out_moves, 'items', out_items, 'po', to_jsonb(po));
end $$;

-- 🔗 ผูกรับเข้าเดิมกับใบสั่ง (หัวหน้า): รับผ่านหน้าเบิก/รับไปแล้วแต่ไม่ได้ผูกใบ → ผูกแถวเดิมแทนการรับซ้ำแล้วกลับรายการ
--   สต๊อกไม่เปลี่ยน · ตัดค้างรับในใบ · ร้าน = ร้านในใบ · เลขเอกสารว่าง = เลขใบ · ราคาของ = ราคาในใบ · หมายเหตุขึ้นต้นว่าใครผูก
--   ผูกได้เมื่อ: แถวรับเข้าที่ยังไม่ผูก ยังไม่กลับรายการ · ใบยังเปิด มีของนี้ ค้างพอ · วันรับไม่ก่อนวันสั่ง
--   กลับรายการแถวที่ผูกแล้ว = คืนค้างรับในใบ (store_undo เดิม)
create or replace function public.store_po_link(p_move bigint, p_po bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_by text := public.store_who(true); m public.store_moves; r public.store_po; pl jsonb; i public.store_items; pr numeric;
begin
  select * into m from public.store_moves where id = p_move;
  if not found then raise exception 'ไม่พบรายการนี้' using errcode = 'P0001'; end if;
  if m.kind <> 'in' then raise exception 'ผูกใบสั่งได้เฉพาะรายการรับเข้า' using errcode = 'P0001'; end if;
  if m.po is not null then raise exception 'รายการนี้ผูกใบสั่งอยู่แล้ว' using errcode = 'P0001'; end if;
  if exists (select 1 from public.store_moves where undo = m.id) then raise exception 'รายการนี้กลับรายการไปแล้ว' using errcode = 'P0001'; end if;
  select * into r from public.store_po where id = p_po;
  if not found then raise exception 'ไม่พบใบสั่งซื้อนี้' using errcode = 'P0001'; end if;
  if r.status = 'done' then raise exception 'ใบนี้รับครบแล้ว' using errcode = 'P0001'; end if;
  if r.status = 'cancel' then raise exception 'ใบนี้ยกเลิกแล้ว' using errcode = 'P0001'; end if;
  if m.day < r.day then raise exception 'รับเข้าก่อนวันสั่งของใบนี้ — ผูกไม่ได้' using errcode = 'P0001'; end if;
  select * into i from public.store_items where id = m.item;
  select x into pl from jsonb_array_elements(r.lines) x where x ->> 'item' = m.item limit 1;
  if pl is null then raise exception '% ไม่อยู่ในใบสั่งนี้', i.name using errcode = 'P0001'; end if;
  if m.qty > (pl ->> 'qty')::numeric - (pl ->> 'got')::numeric then
    raise exception 'รับเกินใบสั่ง: % ค้างรับ % %', i.name, trim_scale((pl ->> 'qty')::numeric - (pl ->> 'got')::numeric), i.unit using errcode = 'P0001';
  end if;
  update public.store_moves set po = r.id, who = r.sup, doc = case when doc = '' then r.no else doc end,
    note = public.store_str('ผูกใบ ' || r.no || ' โดย ' || v_by || case when note = '' then '' else ' · ' || note end, 120)
  where id = m.id returning * into m;
  pr := (pl ->> 'price')::numeric;
  update public.store_items set price = case when pr > 0 then pr else price end where id = m.item returning * into i;
  update public.store_po set lines = (
    select jsonb_agg(case when x ->> 'item' = m.item then jsonb_set(x, '{got}', to_jsonb(round((x ->> 'got')::numeric + m.qty, 2))) else x end order by o)
    from jsonb_array_elements(lines) with ordinality t(x, o))
  where id = r.id;
  r := public.store_po_fix(r.id);
  return jsonb_build_object('moves', jsonb_build_array(to_jsonb(m) - 'uid'),
    'items', jsonb_build_array(jsonb_build_object('id', i.id, 'qty', i.qty)), 'po', to_jsonb(r));
end $$;

-- หัวหน้ายกเลิกใบ (ที่รับแล้วยังอยู่ในสต๊อก ส่วนที่ค้างไม่รอแล้ว)
create or replace function public.store_po_cancel(p_id bigint, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.store_who(true); po public.store_po; v_note text := public.store_str(p_note, 120);
begin
  select * into po from public.store_po where id = p_id;
  if not found then raise exception 'ไม่พบใบสั่งซื้อนี้' using errcode = 'P0001'; end if;
  if po.status = 'done' then raise exception 'ใบนี้รับครบแล้ว' using errcode = 'P0001'; end if;
  if po.status = 'cancel' then raise exception 'ใบนี้ยกเลิกแล้ว' using errcode = 'P0001'; end if;
  update public.store_po set status = 'cancel', closed = now(), at = now(), by = who,
    note = case when v_note = '' then note else left('ยกเลิก: ' || v_note || case when note <> '' then ' · ' || note else '' end, 120) end
  where id = p_id returning * into po;
  return to_jsonb(po);
end $$;

-- ── อุปกรณ์ ──────────────────────────────────────────────────────────────────
-- หัวหน้าเพิ่ม / แก้ · p_rows = [{id?, type, name, model, serial, place, price, bought, note}]
-- id ที่ยังไม่มี = เพิ่มด้วยรหัสนั้น (สติกเกอร์เดิม) · ไม่ใส่ id = ประเภท-เลขถัดไป เช่น PDA-004 · สถานะแก้ตรงนี้ไม่ได้
create or replace function public.store_eq_save(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.store_who(true);
  r jsonb; cur public.store_equip; nw public.store_equip; hit boolean; v_id text; v_type text; v_name text; v_serial text;
  v_price numeric; v_bought date; k int; n int; ch jsonb; out_rows jsonb := '[]'; t date := public.store_today();
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p_rows);
  if k = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if k > 300 then raise exception 'ส่งทีละไม่เกิน 300 รายการ' using errcode = 'P0001'; end if;
  for r in select x from jsonb_array_elements(p_rows) x loop
    if jsonb_typeof(r) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_id := upper(public.store_txt(r -> 'id', 20));
    hit := false;
    if v_id <> '' then select * into cur from public.store_equip where id = v_id; hit := found; end if;
    v_name := case when r ? 'name' then public.store_txt(r -> 'name', 80) when hit then cur.name else '' end;
    if v_name = '' then raise exception 'ใส่ชื่ออุปกรณ์' using errcode = 'P0001'; end if;
    v_type := case when r ? 'type' then upper(public.store_txt(r -> 'type', 10)) when hit then cur.type else '' end;
    if v_type !~ '^[A-Z]{2,5}$' then raise exception 'ประเภทของ % ต้องเป็นอักษรอังกฤษ 2–5 ตัว เช่น PDA', v_name using errcode = 'P0001'; end if;
    if not hit and v_id <> '' and v_id !~ '^[A-Z0-9][A-Z0-9_-]{1,19}$' then
      raise exception 'รหัสอุปกรณ์ % ใช้ไม่ได้ — ใช้อักษรอังกฤษ ตัวเลข - _', v_id using errcode = 'P0001';
    end if;
    v_serial := case when r ? 'serial' then public.store_txt(r -> 'serial', 60) when hit then cur.serial else '' end;
    if v_serial <> '' and exists (select 1 from public.store_equip where serial = v_serial and id <> v_id) then
      raise exception 'S/N % ซ้ำกับ %', v_serial, (select id from public.store_equip where serial = v_serial and id <> v_id limit 1) using errcode = 'P0001';
    end if;
    v_price := case when r ? 'price' then public.store_num(r -> 'price') when hit then cur.price else 0 end;
    if v_price is null or v_price < 0 or v_price > 1e9 then raise exception 'ราคาของ % ไม่ถูกต้อง', v_name using errcode = 'P0001'; end if;
    v_bought := case when r ? 'bought' then public.store_date(r ->> 'bought') when hit then cur.bought end;
    if hit then
      update public.store_equip set type = v_type, name = v_name,
        model = case when r ? 'model' then public.store_txt(r -> 'model', 60) else model end,
        serial = v_serial,
        place = case when r ? 'place' then public.store_txt(r -> 'place', 40) else place end,
        price = v_price, bought = v_bought,
        note = case when r ? 'note' then public.store_txt(r -> 'note', 120) else note end,
        at = now(), by = who
      where id = v_id returning * into nw;
      select coalesce(jsonb_agg(f order by f collate "C"), '[]') into ch
      from unnest(array['type', 'name', 'model', 'serial', 'place', 'price', 'bought', 'note']) f
      where to_jsonb(cur) -> f is distinct from to_jsonb(nw) -> f;
      if jsonb_array_length(ch) > 0 then
        select coalesce(max(id), 0) + 1 into n from public.store_elog;
        insert into public.store_elog (id, equip, kind, day, st, info, by, uid) values (n, v_id, 'edit', t, nw.status, jsonb_build_object('f', ch), who, auth.uid());
      end if;
    else
      if v_id = '' then
        select coalesce(max(substring(id from length(v_type) + 2)::int), 0) + 1 into n
        from public.store_equip where id ~ ('^' || v_type || '-\d+$');
        v_id := v_type || '-' || case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
      end if;
      insert into public.store_equip (id, type, name, model, serial, place, price, bought, note, by)
      values (v_id, v_type, v_name, public.store_txt(r -> 'model', 60), v_serial, public.store_txt(r -> 'place', 40), v_price, v_bought,
        public.store_txt(r -> 'note', 120), who)
      returning * into nw;
      select coalesce(max(id), 0) + 1 into n from public.store_elog;
      insert into public.store_elog (id, equip, kind, day, st, by, uid) values (n, v_id, 'add', t, 'ok', who, auth.uid());
    end if;
    out_rows := out_rows || to_jsonb(nw);
  end loop;
  return jsonb_build_object('equip', out_rows);
end $$;

-- ยืม คืน แจ้งซ่อม ซ่อม ตรวจ เปลี่ยนสถานะ — ใช้ภายใน (store_eq_act / store_eq_check)
create or replace function public.store_eq_do(p_by text, p_id text, p_kind text, p jsonb, p_day date) returns public.store_equip
language plpgsql security definer set search_path = public as $$
declare e public.store_equip; st text; v_who text; v_note text; v_due date; info jsonb := '{}'; n bigint; c text; s text; ok boolean; cost numeric;
begin
  select * into e from public.store_equip where id = upper(public.store_str(p_id, 20));
  if not found then raise exception 'ไม่พบอุปกรณ์ %', coalesce(p_id, '') using errcode = 'P0001'; end if;
  if jsonb_typeof(p) is distinct from 'object' then p := '{}'; end if;
  v_who := public.store_txt(p -> 'who', 60);
  v_note := public.store_txt(p -> 'note', 120);
  if e.status = 'off' and p_kind is distinct from 'status' then raise exception '% ปลดระวางแล้ว', e.id using errcode = 'P0001'; end if;
  if p_kind = 'borrow' then
    if e.status <> 'ok' then raise exception '% ไม่ว่าง (%)', e.id, public.store_st(e.status) using errcode = 'P0001'; end if;
    if v_who = '' then raise exception 'ใส่ชื่อคนยืม' using errcode = 'P0001'; end if;
    v_due := public.store_date(p ->> 'due');
    if v_due < p_day then raise exception 'วันคืนต้องไม่ก่อนวันยืม' using errcode = 'P0001'; end if;
    st := 'use'; info := jsonb_build_object('due', v_due);
    update public.store_equip set status = st, holder = v_who, due = v_due, out_day = p_day, at = now(), by = p_by where id = e.id;
  elsif p_kind = 'return' then
    if e.status <> 'use' then raise exception '% ไม่ได้ถูกยืมอยู่', e.id using errcode = 'P0001'; end if;
    c := coalesce(nullif(public.store_txt(p -> 'cond', 10), ''), 'ok');
    if c not in ('ok', 'bad', 'lost') then raise exception 'สภาพตอนคืนไม่ถูกต้อง' using errcode = 'P0001'; end if;
    if c <> 'ok' and v_note = '' then raise exception 'บอกอาการเสีย / ที่หายด้วย' using errcode = 'P0001'; end if;
    st := case c when 'ok' then 'ok' when 'bad' then 'wait' else 'lost' end;
    info := jsonb_build_object('cond', c, 'late', e.due is not null and p_day > e.due);
    if v_who = '' then v_who := e.holder; end if;
    update public.store_equip set status = st, holder = '', due = null, out_day = null, at = now(), by = p_by where id = e.id;
  elsif p_kind = 'repair' then
    if e.status not in ('ok', 'bad') then raise exception '% แจ้งซ่อมไม่ได้ (%)', e.id, public.store_st(e.status) using errcode = 'P0001'; end if;
    if v_note = '' then raise exception 'บอกอาการเสียด้วย' using errcode = 'P0001'; end if;
    st := 'wait';
    update public.store_equip set status = st, at = now(), by = p_by where id = e.id;
  elsif p_kind = 'fix' then
    s := public.store_txt(p -> 'step', 10);
    if s not in ('send', 'done', 'cannot') then raise exception 'ขั้นซ่อมไม่ถูกต้อง' using errcode = 'P0001'; end if;
    if s = 'send' and e.status <> 'wait' then raise exception '% ไม่ได้รอซ่อม', e.id using errcode = 'P0001'; end if;
    if s <> 'send' and e.status not in ('wait', 'fix') then raise exception '% ไม่ได้อยู่ระหว่างซ่อม', e.id using errcode = 'P0001'; end if;
    cost := case when p ? 'cost' then public.store_num(p -> 'cost') else 0 end;
    if cost is null or cost < 0 or cost > 1e9 then raise exception 'ค่าซ่อมไม่ถูกต้อง' using errcode = 'P0001'; end if;
    st := case s when 'send' then 'fix' when 'done' then 'ok' else 'bad' end;
    info := jsonb_build_object('step', s)
      || case when s = 'send' then jsonb_build_object('shop', public.store_txt(p -> 'shop', 60)) else '{}' end
      || case when cost > 0 then jsonb_build_object('cost', cost) else '{}' end;
    update public.store_equip set status = st, at = now(), by = p_by where id = e.id;
  elsif p_kind = 'check' then
    if e.status = 'lost' then raise exception '% หายอยู่ — เจอแล้วให้หัวหน้าเปลี่ยนสถานะก่อน', e.id using errcode = 'P0001'; end if;
    if jsonb_typeof(p -> 'ok') is distinct from 'boolean' then raise exception 'เลือก ผ่าน / ไม่ผ่าน ของ %', e.id using errcode = 'P0001'; end if;
    ok := (p ->> 'ok')::boolean;
    if not ok and v_note = '' then raise exception 'บอกว่า % ไม่ผ่านเพราะอะไร', e.id using errcode = 'P0001'; end if;
    st := case when not ok and e.status = 'ok' then 'wait' else e.status end;
    info := jsonb_build_object('ok', ok);
    update public.store_equip set status = st, checked = p_day, check_ok = ok, at = now(), by = p_by where id = e.id;
  elsif p_kind = 'status' then
    s := public.store_txt(p -> 'status', 10);
    if s not in ('ok', 'wait', 'bad', 'lost', 'off') then raise exception 'สถานะไม่ถูกต้อง' using errcode = 'P0001'; end if;
    if v_note = '' then raise exception 'บอกเหตุผลที่เปลี่ยนสถานะ' using errcode = 'P0001'; end if;
    st := s; info := jsonb_build_object('from', e.status);
    update public.store_equip set status = st, holder = '', due = null, out_day = null, at = now(), by = p_by where id = e.id;
  else
    raise exception 'ไม่รู้จักรายการนี้' using errcode = 'P0001';
  end if;
  select coalesce(max(id), 0) + 1 into n from public.store_elog;
  insert into public.store_elog (id, equip, kind, day, st, who, note, info, by, uid)
  values (n, e.id, p_kind, p_day, st, v_who, v_note, info, p_by, auth.uid());
  select * into e from public.store_equip where id = e.id;
  return e;
end $$;

-- p_kind: borrow {who, due?} · return {cond ok|bad|lost, note} · repair {note} · fix {step send|done|cannot, shop?, cost?}
--         check {ok, note} · status {status, note} (เฉพาะหัวหน้า) · ทุกแบบมี day? (ว่าง = วันนี้)
create or replace function public.store_eq_act(p_id text, p_kind text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.store_who(coalesce(p_kind, '') = 'status');
begin
  return to_jsonb(public.store_eq_do(who, p_id, p_kind, p, public.store_day(p ->> 'day')));
end $$;

-- ตรวจรอบหลายเครื่องในครั้งเดียว · p_rows = [{id, ok, note}]
create or replace function public.store_eq_check(p_day text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.store_who(false); d date := public.store_day(p_day); r jsonb; k int; v_id text; seen text[] := '{}'; out_rows jsonb := '[]';
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  k := jsonb_array_length(p_rows);
  if k = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if k > 300 then raise exception 'ส่งทีละไม่เกิน 300 รายการ' using errcode = 'P0001'; end if;
  for r in select x from jsonb_array_elements(p_rows) x loop
    if jsonb_typeof(r) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    v_id := upper(public.store_txt(r -> 'id', 20));
    if v_id = any (seen) then raise exception '% ซ้ำ', v_id using errcode = 'P0001'; end if;
    seen := seen || v_id;
    out_rows := out_rows || to_jsonb(public.store_eq_do(who, v_id, 'check', r, d));
  end loop;
  return jsonb_build_object('equip', out_rows);
end $$;

-- ── อ่าน (ทุกคนในทีม) ─────────────────────────────────────────────────────────
-- ของทั้งหมด + ยอดยกมาก่อนวันแรก + การขยับในช่วงวัน + ใบสั่งที่ยังเปิด / สั่งในช่วง + อุปกรณ์ทั้งหมด + ประวัติอุปกรณ์ในช่วง
create or replace function public.store_load(p_from text, p_to text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.team_members; f date; t date;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ยังไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  f := coalesce(public.store_date(p_from), public.store_today() - 90);
  t := coalesce(public.store_date(p_to), public.store_today());
  if f > t then raise exception 'ช่วงวันไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if t - f > 400 then raise exception 'ดูได้ครั้งละไม่เกิน 400 วัน' using errcode = 'P0001'; end if;
  return jsonb_build_object('today', public.store_today(), 'from', f, 'to', t, 'role', m.role, 'name', m.name,
    'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.sort, i.id collate "C"), '[]') from public.store_items i),
    'open', (select coalesce(jsonb_object_agg(i.id, i.qty - coalesce((select sum(mv.qty) from public.store_moves mv where mv.item = i.id and mv.day >= f), 0)), '{}')
             from public.store_items i),
    'moves', (select coalesce(jsonb_agg(to_jsonb(mv) - 'uid' order by mv.day, mv.id), '[]') from public.store_moves mv where mv.day between f and t),
    'po', (select coalesce(jsonb_agg(to_jsonb(p) order by p.id), '[]') from public.store_po p where p.status in ('open', 'part') or p.day >= f),
    'equip', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id collate "C"), '[]') from public.store_equip e),
    'elog', (select coalesce(jsonb_agg(to_jsonb(l) - 'uid' order by l.id), '[]') from public.store_elog l where l.day between f and t));
end $$;

-- ตัวเลขบนหน้า "วันนี้" ของแอปทีม
-- ใบสั่งเลยกำหนด: บรรทัดแบ่งงวด = ของที่ควรมาก่อนวันนี้ยังมาไม่ครบ · บรรทัดไม่แบ่ง = ยังค้างและเลยกำหนดของเข้า (team_v7)
create or replace function public.store_po_late(p public.store_po, t date) returns boolean
language sql immutable set search_path = public as $$
  select p.status in ('open', 'part') and exists (
    select 1 from jsonb_array_elements(p.lines) x
    where case when jsonb_typeof(x -> 'plan') = 'array' and jsonb_array_length(x -> 'plan') > 0
      then (select coalesce(sum((r ->> 'qty')::numeric), 0) from jsonb_array_elements(x -> 'plan') r where (r ->> 'due')::date < t) > (x ->> 'got')::numeric
      else (x ->> 'qty')::numeric > (x ->> 'got')::numeric and p.due < t end)
$$;

create or replace function public.store_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t date := public.store_today();
begin
  if public.team_role() is null then raise exception 'ยังไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'items', (select count(*) from public.store_items where active),
    'out', (select count(*) from public.store_items where active and qty = 0),
    'low', (select count(*) from public.store_items where active and qty > 0 and qty <= min_qty),
    'eq', (select count(*) from public.store_equip where status <> 'off'),
    'eq_ok', (select count(*) from public.store_equip where status = 'ok'),
    'late', (select count(*) from public.store_equip where status = 'use' and due < t),
    'fix', (select count(*) from public.store_equip where status in ('wait', 'fix')),
    'po', (select count(*) from public.store_po where status in ('open', 'part')),
    'po_late', (select count(*) from public.store_po p where public.store_po_late(p, t)));
end $$;

-- ── สำรอง / กู้ ─────────────────────────────────────────────────────────────────
-- ก้อนของคลังในไฟล์สำรอง (รูปเดียวกับก้อนของ team_kv): store/items · store/po · store/equip · store/moves/ปปปป-ดด · store/elog/ปปปป-ดด
-- ตารางว่าง = ไม่มีก้อน · ใช้ภายใน (team_backup ของสคริปต์ Drive · store_export ของปุ่ม ⬇)
create or replace function public.store_rows() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(r order by r ->> 'k' collate "C"), '[]'::jsonb) from (
    select jsonb_build_object('k', 'store/items', 'v', jsonb_agg(to_jsonb(i) order by i.id collate "C"), 'rev', 0, 'at', max(i.at), 'by', '') r
      from public.store_items i having count(*) > 0
    union all
    select jsonb_build_object('k', 'store/po', 'v', jsonb_agg(to_jsonb(p) order by p.id), 'rev', 0, 'at', max(p.at), 'by', '')
      from public.store_po p having count(*) > 0
    union all
    select jsonb_build_object('k', 'store/equip', 'v', jsonb_agg(to_jsonb(e) order by e.id collate "C"), 'rev', 0, 'at', max(e.at), 'by', '')
      from public.store_equip e having count(*) > 0
    union all
    select jsonb_build_object('k', 'store/moves/' || to_char(m.day, 'YYYY-MM'), 'v', jsonb_agg(to_jsonb(m) - 'uid' order by m.id), 'rev', 0, 'at', max(m.at), 'by', '')
      from public.store_moves m group by to_char(m.day, 'YYYY-MM')
    union all
    select jsonb_build_object('k', 'store/elog/' || to_char(l.day, 'YYYY-MM'), 'v', jsonb_agg(to_jsonb(l) - 'uid' order by l.id), 'rev', 0, 'at', max(l.at), 'by', '')
      from public.store_elog l group by to_char(l.day, 'YYYY-MM')
  ) x
$$;

create or replace function public.store_export() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.store_who(true);
  return public.store_rows();
end $$;

-- หัวหน้ากู้คลังจากไฟล์สำรอง — แทนที่ของ / ใบสั่ง / อุปกรณ์ / ประวัติทั้งหมดด้วยของในไฟล์
create or replace function public.store_restore(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.store_who(true);
  r jsonb; v_items jsonb := '[]'; v_po jsonb := '[]'; v_eq jsonb := '[]'; v_mv jsonb := '[]'; v_el jsonb := '[]'; got boolean := false;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'ไฟล์นี้ไม่มีข้อมูลคลังของใช้' using errcode = 'P0001'; end if;
  for r in select x from jsonb_array_elements(p_rows) x where jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'v') = 'array' loop
    if r ->> 'k' = 'store/items' then v_items := r -> 'v'; got := true;
    elsif r ->> 'k' = 'store/po' then v_po := r -> 'v';
    elsif r ->> 'k' = 'store/equip' then v_eq := r -> 'v'; got := true;
    elsif r ->> 'k' ~ '^store/moves/\d{4}-\d\d$' then v_mv := v_mv || (r -> 'v');
    elsif r ->> 'k' ~ '^store/elog/\d{4}-\d\d$' then v_el := v_el || (r -> 'v');
    end if;
  end loop;
  if not got then raise exception 'ไฟล์นี้ไม่มีข้อมูลคลังของใช้' using errcode = 'P0001'; end if;
  begin
    delete from public.store_elog where true;
    delete from public.store_moves where true;
    delete from public.store_po where true;
    delete from public.store_equip where true;
    delete from public.store_items where true;
    insert into public.store_items select * from jsonb_populate_recordset(null::public.store_items, v_items);
    insert into public.store_po select * from jsonb_populate_recordset(null::public.store_po, v_po);
    insert into public.store_equip select * from jsonb_populate_recordset(null::public.store_equip, v_eq);
    insert into public.store_moves select * from jsonb_populate_recordset(null::public.store_moves, v_mv);
    insert into public.store_elog select * from jsonb_populate_recordset(null::public.store_elog, v_el);
  exception when others then
    raise exception 'ไฟล์คลังของใช้เสีย กู้ไม่ได้ (%)', sqlerrm using errcode = 'P0001';
  end;
  return jsonb_build_object('items', jsonb_array_length(v_items), 'po', jsonb_array_length(v_po), 'equip', jsonb_array_length(v_eq),
    'moves', jsonb_array_length(v_mv), 'elog', jsonb_array_length(v_el));
end $$;

-- ── ใครเรียกฟังก์ชันไหนได้ (ตัวช่วยไม่มีใครเรียกตรงได้ · คนนอกเรียกไม่ได้สักตัว) ─────────
revoke execute on function public.store_today(), public.store_txt(jsonb, integer), public.store_str(text, integer), public.store_num(jsonb),
  public.store_date(text), public.store_day(text), public.store_who(boolean), public.store_who_mv(), public.store_st(text), public.store_po_fix(bigint),
  public.store_po_late(public.store_po, date), public.store_items_save(jsonb), public.store_post(text, text, jsonb, text, text, text), public.store_undo(bigint, text),
  public.store_po_save(jsonb), public.store_po_receive(bigint, text, jsonb, text, text), public.store_po_link(bigint, bigint), public.store_po_cancel(bigint, text),
  public.store_eq_save(jsonb), public.store_eq_do(text, text, text, jsonb, date), public.store_eq_act(text, text, jsonb),
  public.store_eq_check(text, jsonb), public.store_load(text, text), public.store_summary(), public.store_rows(),
  public.store_export(), public.store_restore(jsonb)
  from public, anon, authenticated;
grant execute on function public.store_items_save(jsonb), public.store_post(text, text, jsonb, text, text, text), public.store_undo(bigint, text),
  public.store_po_save(jsonb), public.store_po_receive(bigint, text, jsonb, text, text), public.store_po_link(bigint, bigint), public.store_po_cancel(bigint, text),
  public.store_eq_save(jsonb), public.store_eq_act(text, text, jsonb), public.store_eq_check(text, jsonb),
  public.store_load(text, text), public.store_summary(), public.store_export(), public.store_restore(jsonb)
  to authenticated;

-- เครื่องอื่นเห็นทันทีที่มีคนเบิก / รับ / ยืม (Realtime ตามสิทธิ์อ่านด้านบน)
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['store_items', 'store_moves', 'store_po', 'store_equip', 'store_elog'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ── เครื่องอื่นเห็นทันทีที่มีคนบันทึก (Realtime ตามสิทธิ์อ่านด้านบน) ───────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'team_kv') then
    alter publication supabase_realtime add table public.team_kv;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  เตือนปิดกะบนมือถือ (team_v11_remind) — หน้า public/team/remind/
--   • มือถือเด้งเตือน แม้ไม่ได้เปิดแอป (Web Push เข้ารหัสถึงเครื่องตรง):
--       ใกล้เลิกกะแล้วยังไม่มีใครกด 🏁 ปิดกะ → ทุกคนในกะที่เปิดรับเตือน
--       เลยเวลาเลิกแล้วยังไม่ปิด → หัวหน้ากะที่อยู่ในกะนั้น (ไม่มี = หัวหน้า)
--     แต่ละเรื่องเตือนครั้งเดียวต่อกะ · ข้อความไม่มีชื่อคน (คนอื่นเห็นจอล็อกได้)
--   • ไม่มีเช็คอิน — เข้างานใช้แอปของบริษัทอยู่แล้ว ตรงนี้รู้ว่าใครอยู่กะไหนจากตารางกะ
--   • แผนกะ (team_plan): เครื่องหัวหน้า / หัวหน้ากะคิดจากตารางกะ (ใครเข้ากะไหน กี่โมง) แล้วส่งขึ้นมาให้ตัวเตือน
--   • ทุก 5 นาที team_private.tick() (ตั้งใน supabase/team-server.sql) ดูแผนกะ → เข้าคิว team_push_outbox
--     → ตัวส่ง supabase/functions/team-notify ส่งถึงมือถือ · หัวหน้ายังไม่บันทึกตั้งค่า (team_remind_cfg) = ไม่เตือนเลย
--   • กุญแจส่ง (VAPID) ตัวส่งสร้างเองครั้งแรก เก็บใน team_private ซึ่งไม่มีใครอ่านผ่านเว็บได้
--   • เติมน้ำมัน (team_v13_fuel_remind) ใช้คิว / ตัวส่งชุดนี้ด้วย — ตั้งเวลาในหน้าเติมน้ำมัน (fuel_cfg.rm_*) ดู team_private.fuel_tick
--   • งานหัวหน้า (team_v17_task_remind) ใช้คิว / ตัวส่งชุดนี้ด้วย — ดู team_private.task_tick ท้ายไฟล์
--   • ถาม "วันนี้มี OT ไหม" หลังเลิกกะ (team_v20_ot_ask · ot_after) ใช้คิว / ตัวส่งชุดนี้ด้วย — ดู team_private.ot_tick ท้ายไฟล์
--   • ประกาศทีม (team_v22_announce) ใช้คิว / ตัวส่งชุดนี้ด้วย (kind 'ann') — ดู team_private.ann_push ท้ายไฟล์
-- ════════════════════════════════════════════════════════════════════════════
create schema if not exists team_private;
revoke all on schema team_private from public;

create table if not exists team_private.push_config (
  id          smallint primary key default 1 check (id = 1),
  url         text not null default '',               -- ที่อยู่ตัวส่ง
  secret      text not null default '',               -- รหัสที่ฐานใช้ปลุกตัวส่ง
  subject     text not null default 'https://guntrep369-lab.github.io/outbound-duty-rotator/team/',
  public_key  text,                                   -- ตัวส่งสร้างเองครั้งแรก
  private_jwk jsonb,
  at          timestamptz not null default now()
);
revoke all on team_private.push_config from public;

-- ตั้งค่าเตือน (แถวเดียว · หัวหน้าตั้ง) · 0 = ไม่เตือนเรื่องนั้น
create table if not exists public.team_remind_cfg (
  id         smallint primary key default 1 check (id = 1),
  before_end integer not null default 15 check (before_end between 0 and 120),    -- เตือนคนในกะก่อนเลิก (นาที)
  lead_after integer not null default 15 check (lead_after between 0 and 240),    -- เตือนหัวหน้ากะหลังเลิก (นาที)
  at         timestamptz not null default now(),
  by         text not null default ''
);
-- ถามทุกคนในกะว่า "วันนี้มี OT ไหม" หลังเลิก (นาที · team_v20_ot_ask — ดู team_private.ot_tick ท้ายไฟล์)
alter table public.team_remind_cfg add column if not exists ot_after integer not null default 5 check (ot_after between 0 and 240);

-- แผนกะ: ใครเข้ากะไหน (name ในตารางกะ ไม่นับ OS · คนลาไม่อยู่) เวลาเข้า-ออกจริงของวันนั้น
create table if not exists public.team_plan (
  day      date not null,
  shift    text not null check (shift in ('morning', 'evening')),
  name     text not null default '' check (length(name) <= 40),
  start_at timestamptz not null,
  end_at   timestamptz not null,
  emps     text[] not null default '{}',
  at       timestamptz not null default now(),
  primary key (day, shift),
  check (end_at > start_at and end_at <= start_at + interval '24 hours')
);

-- เครื่องที่รับเตือน (แต่ละเครื่องสมัครเอง) · คิวข้อความ
create table if not exists public.team_push_subs (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh   text not null check (length(p256dh) between 40 and 200),
  auth     text not null check (length(auth) between 10 and 100),
  label    text not null default '' check (length(label) <= 60),
  fails    smallint not null default 0,
  at       timestamptz not null default now()
);
create index if not exists team_push_subs_user on public.team_push_subs (user_id);

create table if not exists public.team_push_outbox (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind    text not null check (kind in ('end', 'late', 'test', 'fuel', 'shop', 'task', 'ot', 'ann')),
  title   text not null,
  body    text not null,
  url     text not null default './',
  tag     text not null default '',
  at      timestamptz not null default now(),
  sent_at timestamptz,
  tries   smallint not null default 0
);
create index if not exists team_push_outbox_unsent on public.team_push_outbox (id) where sent_at is null;
create index if not exists team_push_outbox_user on public.team_push_outbox (user_id, at);
-- เรื่องเดียวกันเตือนคนเดียวกันครั้งเดียว (tag มีวัน + กะอยู่แล้ว)
create unique index if not exists team_push_outbox_once on public.team_push_outbox (user_id, tag) where kind <> 'test';
-- ฐานที่วางรุ่นก่อน (ยังไม่มี 'fuel' / 'shop' / 'task' / 'ot') — เปลี่ยนเงื่อนไขตรงนี้ · วางซ้ำได้ (ร้านแลกแต้ม team_v16 เปลี่ยนซ้ำอีกที)
alter table public.team_push_outbox drop constraint if exists team_push_outbox_kind_check;
alter table public.team_push_outbox add constraint team_push_outbox_kind_check check (kind in ('end', 'late', 'test', 'fuel', 'shop', 'task', 'ot', 'ann'));

alter table public.team_remind_cfg enable row level security;
alter table public.team_plan enable row level security;
alter table public.team_push_subs enable row level security;
alter table public.team_push_outbox enable row level security;
-- อ่าน / เขียนผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.team_remind_cfg, public.team_plan, public.team_push_subs, public.team_push_outbox from anon, authenticated;

-- ── ตัวช่วยภายใน (team_private — เรียกผ่านเว็บไม่ได้) ─────────────────────────
create or replace function team_private.bkk(p timestamptz) returns date
language sql stable set search_path = '' as $$ select ((p at time zone 'UTC') + interval '7 hours')::date $$;
create or replace function team_private.hm(p timestamptz) returns text
language sql stable set search_path = '' as $$ select to_char((p at time zone 'UTC') + interval '7 hours', 'HH24:MI') $$;

/** ตัวเลขจาก JSON ที่หัวหน้าตั้ง — ไม่มีช่องนั้น = ค่าเดิม · ไม่ใช่ตัวเลข / เกินช่วง = บอกว่าช่องไหนผิด */
create or replace function team_private.cfg_int(p jsonb, k text, cur integer, lo integer, hi integer, what text) returns integer
language plpgsql immutable set search_path = '' as $$
declare n numeric;
begin
  if not (p ? k) then return cur; end if;
  if jsonb_typeof(p -> k) is distinct from 'number' then raise exception '% ต้องเป็นตัวเลข', what using errcode = 'P0001'; end if;
  n := round((p ->> k)::numeric);
  if n < lo or n > hi then raise exception '% ต้องอยู่ระหว่าง % ถึง %', what, lo, hi using errcode = 'P0001'; end if;
  return n::integer;
end $$;

/** กะนี้ปิดแล้วไหม — สมุดกะบันทึก done-<วัน>-<กะ> ในก้อนเดือนนั้น (shiftlog.js) */
create or replace function team_private.closed(p_day date, p_shift text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_kv
    where k = 'roster/shiftLog/' || to_char(p_day, 'YYYY-MM') and jsonb_typeof(v) = 'object'
      and v -> ('done-' || to_char(p_day, 'YYYY-MM-DD') || '-' || p_shift) ->> 'kind' = 'done')
$$;

/** ปลุกตัวส่ง (มี pg_net เฉพาะบน Supabase — ตอนเทสต์ไม่มีก็ข้าม) */
create or replace function team_private.push_kick() returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if not exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'net' and p.proname = 'http_post') then
    return;
  end if;
  select url, secret into c from team_private.push_config where id = 1;
  if not found or c.url = '' or c.secret = '' then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 10000)'
    using c.url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'x-team-secret', c.secret);
end $$;

-- มีข้อความเข้าคิว = ปลุกตัวส่ง · ตัวจับเวลาเข้าคิวทีละหลายข้อความแล้วปลุกครั้งเดียวตอนจบ (team.no_kick)
create or replace function team_private.outbox_kick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('team.no_kick', true), '') <> '1' then perform team_private.push_kick(); end if;
  return null;
end $$;
drop trigger if exists team_push_outbox_kick on public.team_push_outbox;
create trigger team_push_outbox_kick after insert on public.team_push_outbox
  for each statement execute function team_private.outbox_kick();

/** เข้าคิวเตือน 1 คน — ข้ามถ้าไม่มีเครื่องที่รับ / ไม่ได้อยู่ในทีมแล้ว / เรื่องนี้เคยเตือนแล้ว · คืน true = เข้าคิว */
create or replace function team_private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_url text, p_tag text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_user is null or not exists (select 1 from public.team_members m join public.team_push_subs s on s.user_id = m.user_id
                                    where m.user_id = p_user and m.active) then
    return false;
  end if;
  insert into public.team_push_outbox (user_id, kind, title, body, url, tag)
  values (p_user, p_kind, left(coalesce(p_title, ''), 60), left(coalesce(p_body, ''), 140), left(coalesce(p_url, './'), 200), left(coalesce(p_tag, ''), 80))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;

/**
 * ทุก 5 นาที (supabase/team-server.sql) — เตือนตามแผนกะ + ล้างของเก่า · p_now ไว้ทดสอบ (ปกติ = ตอนนี้)
 * คืนจำนวนข้อความที่เข้าคิวรอบนี้
 */
create or replace function team_private.tick(p_now timestamptz default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  t date := team_private.bkk(coalesce(p_now, now()));
  c public.team_remind_cfg; r public.team_plan; u record; n integer := 0; got boolean;
begin
  perform set_config('team.no_kick', '1', true);
  delete from public.team_push_outbox where (sent_at is not null and sent_at < v_now - interval '7 days') or at < v_now - interval '2 days';
  delete from public.team_push_subs where fails >= 5;
  delete from public.team_plan where day < t - 7;
  select * into c from public.team_remind_cfg where id = 1;
  if found then
    for r in select * from public.team_plan where day between t - 1 and t + 1 and cardinality(emps) > 0 order by start_at loop
      continue when team_private.closed(r.day, r.shift);
      -- ใกล้เลิกกะ ยังไม่มีใครปิด → ทุกคนในกะ
      if c.before_end > 0 and v_now >= r.end_at - make_interval(mins => c.before_end) and v_now < r.end_at + interval '10 minutes' then
        for u in select m.user_id from public.team_members m where m.active and m.emp = any (r.emps) loop
          got := team_private.notify(u.user_id, 'end', 'ยังไม่ปิด' || r.name,
            'เลิกกะ ' || team_private.hm(r.end_at) || ' · ยังไม่มีใครกด 🏁 ปิดกะ — แตะเพื่อไปปิดกะ', 'shiftlog/',
            'end|' || r.day || '|' || r.shift);
          if got then n := n + 1; end if;
        end loop;
      end if;
      -- เลยเวลาเลิกแล้วยังไม่ปิด → หัวหน้ากะที่อยู่ในกะนั้น (ไม่มีก็หัวหน้า)
      if c.lead_after > 0 and v_now >= r.end_at + make_interval(mins => c.lead_after) and v_now < r.end_at + interval '3 hours' then
        for u in select m.user_id from public.team_members m where m.active and m.role = 'lead' and m.emp = any (r.emps)
                 union
                 select m.user_id from public.team_members m where m.active and m.role = 'head'
                   and not exists (select 1 from public.team_members l where l.active and l.role = 'lead' and l.emp = any (r.emps)) loop
          got := team_private.notify(u.user_id, 'late', r.name || 'เลยเวลาเลิกแล้ว',
            'เลิก ' || team_private.hm(r.end_at) || ' · ยังไม่มีใครปิดกะ (ในกะ ' || cardinality(r.emps) || ' คน)', 'shiftlog/',
            'late|' || r.day || '|' || r.shift);
          if got then n := n + 1; end if;
        end loop;
      end if;
    end loop;
  end if;
  -- เติมน้ำมัน (ตั้งเวลาในหน้าเติมน้ำมัน ไม่ขึ้นกับตั้งค่าเตือนปิดกะ) · ส่วนนี้พัง เตือนปิดกะยังไปตามปกติ
  begin
    n := n + team_private.fuel_tick(v_now);
  exception when others then
    raise warning 'fuel_tick: %', sqlerrm;
  end;
  -- งานหัวหน้า (team_v17 · ตั้งเวลาในแท็บงานหัวหน้า) — แยกกันพังเหมือนกัน
  begin
    n := n + team_private.task_tick(v_now);
  exception when others then
    raise warning 'task_tick: %', sqlerrm;
  end;
  -- ถาม OT หลังเลิกกะ (team_v20 · ตั้งในหน้าเตือนปิดกะ) — แยกกันพังเหมือนกัน
  begin
    n := n + team_private.ot_tick(v_now);
  exception when others then
    raise warning 'ot_tick: %', sqlerrm;
  end;
  if exists (select 1 from public.team_push_outbox where sent_at is null and tries < 3 and at > v_now - interval '1 day') then
    perform team_private.push_kick();
  end if;
  return n;
end $$;

-- ── ที่หน้าเว็บเรียก ────────────────────────────────────────────────────────────
-- ตั้งค่าเตือน (null = หัวหน้ายังไม่บันทึก → ยังไม่เตือน) · ทุกคนในทีม
create or replace function public.team_remind_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  return (select to_jsonb(c) from public.team_remind_cfg c where c.id = 1);
end $$;

-- หัวหน้าตั้งค่า p = {before_end, lead_after, ot_after} — ส่งเฉพาะช่องที่แก้
create or replace function public.team_remind_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); c public.team_remind_cfg;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ตั้งค่าไม่ถูกต้อง' using errcode = 'P0001'; end if;
  insert into public.team_remind_cfg (id) values (1) on conflict (id) do nothing;
  select * into c from public.team_remind_cfg where id = 1 for update;
  c.before_end := team_private.cfg_int(p, 'before_end', c.before_end, 0, 120, 'นาทีเตือนก่อนเลิกกะ');
  c.lead_after := team_private.cfg_int(p, 'lead_after', c.lead_after, 0, 240, 'นาทีเตือนหัวหน้ากะ');
  c.ot_after := team_private.cfg_int(p, 'ot_after', c.ot_after, 0, 240, 'นาทีถาม OT หลังเลิกกะ');
  update public.team_remind_cfg set before_end = c.before_end, lead_after = c.lead_after, ot_after = c.ot_after, at = now(), by = who
  where id = 1 returning * into c;
  return to_jsonb(c);
end $$;

-- แผนกะจากเครื่องหัวหน้า / หัวหน้ากะ p_rows = [{day, shift, name, start_at, end_at, emps:[name…]}] — แทนของวันที่ส่งมาทั้งวัน
create or replace function public.team_plan_set(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare r text := public.team_role(); t date := team_private.bkk(now()); n integer;
begin
  if r is null or r not in ('head', 'lead') then raise exception 'เฉพาะหัวหน้า / หัวหน้ากะ' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 120
     or exists (select 1 from jsonb_array_elements(p_rows) e
                 where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'day', '') !~ '^\d{4}-\d{2}-\d{2}$'
                    or coalesce(e ->> 'shift', '') not in ('morning', 'evening')
                    or (e ? 'emps' and jsonb_typeof(e -> 'emps') <> 'array')) then
    raise exception 'แผนกะไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  begin
    if exists (select 1 from jsonb_array_elements(p_rows) e where (e ->> 'day')::date not between t - 2 and t + 40) then
      raise exception 'range';
    end if;
    delete from public.team_plan where day in (select (e ->> 'day')::date from jsonb_array_elements(p_rows) e);
    insert into public.team_plan (day, shift, name, start_at, end_at, emps)
    select distinct on ((e ->> 'day')::date, e ->> 'shift')
      (e ->> 'day')::date, e ->> 'shift', left(coalesce(e ->> 'name', ''), 40), (e ->> 'start_at')::timestamptz, (e ->> 'end_at')::timestamptz,
      coalesce((select array_agg(distinct left(x, 120)) from jsonb_array_elements_text(coalesce(e -> 'emps', '[]'::jsonb)) x where x <> ''), '{}')
    from jsonb_array_elements(p_rows) e;
    get diagnostics n = row_count;
  exception when others then
    raise exception 'แผนกะไม่ถูกต้อง' using errcode = 'P0001';
  end;
  return n;
end $$;

-- ── เครื่องสมัคร / เลิกรับ / ทดสอบ ─────────────────────────────────────────────
-- กุญแจสาธารณะไว้ให้เครื่องสมัครรับ (null = ตัวส่งยังไม่เคยทำงาน)
create or replace function public.team_push_key() returns text
language sql stable security definer set search_path = public as $$
  select case when public.team_role() is not null then (select public_key from team_private.push_config where id = 1) end
$$;

-- p = {endpoint, p256dh, auth, label} จาก PushSubscription ของเครื่อง · คนละไม่เกิน 10 เครื่อง (เก่าสุดหลุด)
create or replace function public.team_push_save(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) is distinct from 'object'
     or coalesce(p ->> 'endpoint', '') !~ '^https://[^[:space:]]+$' or length(p ->> 'endpoint') not between 16 and 1000
     or coalesce(p ->> 'p256dh', '') !~ '^[A-Za-z0-9_=-]{80,100}$'
     or coalesce(p ->> 'auth', '') !~ '^[A-Za-z0-9_=-]{16,30}$' then
    raise exception 'ข้อมูลเครื่องไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  insert into public.team_push_subs (user_id, endpoint, p256dh, auth, label)
  values (auth.uid(), p ->> 'endpoint', p ->> 'p256dh', p ->> 'auth', left(trim(coalesce(p ->> 'label', '')), 60))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    label = excluded.label, fails = 0, at = now();
  delete from public.team_push_subs where user_id = auth.uid()
    and id not in (select id from public.team_push_subs where user_id = auth.uid() order by at desc limit 10);
end $$;

create or replace function public.team_push_delete(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.team_push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- {ready: ตัวส่งพร้อม, devices: เครื่องของฉันที่รับอยู่}
create or replace function public.team_push_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.team_role() is null then null else jsonb_build_object(
    'ready',   exists (select 1 from team_private.push_config where id = 1 and public_key is not null),
    'devices', (select count(*) from public.team_push_subs where user_id = auth.uid())) end
$$;

-- ส่งเตือนทดสอบหาตัวเอง (ไม่เกิน 3 ครั้งใน 10 นาที) — false = เครื่องของฉันยังไม่มีที่รับ
create or replace function public.team_push_test() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if (select count(*) from public.team_push_outbox where user_id = auth.uid() and kind = 'test' and at > now() - interval '10 minutes') >= 3 then
    raise exception 'ทดสอบบ่อยไป รอสัก 10 นาที' using errcode = 'P0001';
  end if;
  return team_private.notify(auth.uid(), 'test', 'Outbound', 'ทดสอบเตือน — เครื่องนี้รับได้แล้ว', 'remind/', 'test');
end $$;

-- หัวหน้า: ใครเปิดรับเตือนแล้ว {user_id: จำนวนเครื่อง}
create or replace function public.team_push_who() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.team_need_head();
  return coalesce((select jsonb_object_agg(user_id, n) from (
    select s.user_id, count(*) n from public.team_push_subs s join public.team_members m on m.user_id = s.user_id and m.active
    group by s.user_id) x), '{}'::jsonb);
end $$;

-- ── ใครเรียกได้ (คนนอกไม่ได้สักตัว · ตัวช่วยใน team_private ไม่มีใครเรียกผ่านเว็บได้) ───
revoke all on all functions in schema team_private from public;
revoke execute on function public.team_remind_get(), public.team_remind_set(jsonb), public.team_plan_set(jsonb),
  public.team_push_key(), public.team_push_save(jsonb), public.team_push_delete(text), public.team_push_status(),
  public.team_push_test(), public.team_push_who() from public, anon;
grant execute on function public.team_remind_get(), public.team_remind_set(jsonb), public.team_plan_set(jsonb),
  public.team_push_key(), public.team_push_save(jsonb), public.team_push_delete(text), public.team_push_status(),
  public.team_push_test(), public.team_push_who() to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  แต้มลงข้อมูล + ร้านแลกแต้ม (team_v16_points) — public/team/skill/ (pts.js · shop.html · shop-db.js)
--   • แต้มไม่ได้เก็บเป็นตัวเลข — แอปคิดจากสมุดกะ (ปิดกะ · ออเดอร์ของวัน · ตอบ OT ของตัวเอง) ทุกครั้งที่เปิด
--     ได้แต้มเฉพาะรายการที่กดจากบัญชีของคนนั้นเอง: ฐานใส่ acc = ชื่อในตารางกะของบัญชีที่บันทึก + sat = เวลาเซิร์ฟเวอร์
--     ให้รายการใหม่ในสมุดกะ (team_private.kv_stamp) · รายการเดิม acc / sat ไม่เปลี่ยนตลอด แก้ JSON เองก็ไม่ได้แต้ม
--     หน้าเว็บส่ง acc มาเฉพาะตอนกดจากบัญชีตัวเอง (เครื่องกลางที่เลือกชื่อเล่น ไม่ส่ง) · หัวหน้าส่งอะไรมาเก็บตามนั้น (กู้ข้อมูล)
--   • คำขอแลกของ (team_redeem): คนในทีมที่ผูกชื่อในตารางกะขอได้เฉพาะของตัวเอง (team_redeem_ask) — รอหัวหน้า = จองแต้ม
--     หัวหน้าเท่านั้นกด ให้ของแล้ว (ลงรายการ redeem ในสมุดแต้ม skill/log/<เดือน> ทันทีในคำสั่งเดียว) / ไม่อนุมัติ
--     คนขอยกเลิกคำขอที่ยังรอได้ · พนักงานเห็นแค่คำขอของตัวเอง หัวหน้าเห็นทั้งหมด · เขียนตารางตรง ๆ ไม่ได้
--   • ตรวจที่ฐาน: ร้านเปิดอยู่ (skill/cfg auto.on) · ของมีจริง · รอได้ไม่เกิน 3 คำขอ · ของจำกัดต่อเดือน (lim) ไม่เกิน
--     แต้มพอไหมคิดในแอป (ต้องรู้สมุดกะ + เวลากะ) — หัวหน้าเห็นแต้มที่ใช้ได้ก่อนกดให้ของ
--   • คำขอใหม่ → เด้งเตือนมือถือหัวหน้า (คิวเดียวกับเตือนปิดกะ kind 'shop' · ข้อความไม่มีชื่อคน)
--   • แบบช้อปปี้ (team_v21_shop): เลือกจำนวน 1–5 ชิ้นต่อคำขอ (qty · cost / baht = ยอดรวม · lim นับเป็นชิ้น)
--     ของที่หัวหน้าใส่จำนวน (rewards[].stock ณ เวลา sat) แลกได้ไม่เกินที่เหลือ · รูปสินค้าใน bucket ส่วนตัว 'shop' (หัวหน้าส่ง)
--     หัวหน้าให้ของ / ไม่อนุมัติ → เด้งบอกคนขอ (ข้อความมีแค่ชื่อของ)
-- ════════════════════════════════════════════════════════════════════════════

-- ── ใส่ acc / sat ให้รายการใหม่ในสมุดกะ (roster/shiftLog/<เดือน>) ──────────────────
create or replace function team_private.kv_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_role text; v_emp text; v_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  e record; o jsonb; nv jsonb; x jsonb;
begin
  if v_uid is null or jsonb_typeof(new.v) is distinct from 'object' then return new; end if;
  select m.role, nullif(m.emp, '') into v_role, v_emp from public.team_members m where m.user_id = v_uid and m.active;
  nv := new.v;
  for e in select key, value from jsonb_each(new.v) where jsonb_typeof(value) = 'object' loop
    o := case when tg_op = 'UPDATE' and jsonb_typeof(old.v) = 'object' then old.v -> e.key end;
    if jsonb_typeof(o) = 'object' then
      -- รายการเดิม: acc / sat ของเดิมเสมอ (ใครแก้ก็ไม่ย้ายแต้ม)
      if (e.value -> 'acc') is distinct from (o -> 'acc') or (e.value -> 'sat') is distinct from (o -> 'sat') then
        x := (e.value - 'acc' - 'sat') || jsonb_strip_nulls(jsonb_build_object('acc', o -> 'acc', 'sat', o -> 'sat'));
        nv := jsonb_set(nv, array[e.key], x);
      end if;
    elsif v_role is distinct from 'head' and (e.value ? 'acc' or e.value ? 'sat') then
      -- รายการใหม่: acc = ชื่อในตารางกะของบัญชีนี้ (ส่ง acc ว่างมา = ไม่ขอแต้ม) · sat = เวลาเซิร์ฟเวอร์
      if coalesce(e.value ->> 'acc', '') <> '' and v_emp is not null then
        x := (e.value - 'acc' - 'sat') || jsonb_build_object('acc', v_emp, 'sat', v_ms);
      else
        x := e.value - 'acc' - 'sat';
      end if;
      nv := jsonb_set(nv, array[e.key], x);
    end if;
  end loop;
  new.v := nv;
  return new;
end $$;
drop trigger if exists team_kv_stamp on public.team_kv;
create trigger team_kv_stamp before insert or update on public.team_kv
  for each row when (new.k like 'roster/shiftLog/%') execute function team_private.kv_stamp();

-- ── คำขอแลกของ ────────────────────────────────────────────────────────────────
create table if not exists public.team_redeem (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  emp     text not null check (length(emp) between 1 and 80),            -- ชื่อในตารางกะ (= p ในสมุดแต้ม)
  rw      text not null check (rw ~ '^[A-Za-z][A-Za-z0-9]{0,11}$'),       -- id ของรางวัลใน skill/cfg
  name    text not null check (length(name) between 1 and 40),
  cost    integer not null check (cost between 1 and 9999),              -- แต้ม (ตอนขอ)
  baht    integer not null default 0 check (baht between 0 and 99999),   -- ราคา (ตอนขอ) — งบเดือน
  st      text not null default 'wait' check (st in ('wait', 'given', 'no', 'cancel')),
  at      timestamptz not null default now(),
  dec_at  timestamptz,
  dec_by  text not null default '',
  note    text not null default '' check (length(note) <= 120)
);
create index if not exists team_redeem_user on public.team_redeem (user_id, at desc);
create index if not exists team_redeem_wait on public.team_redeem (at) where st = 'wait';
-- จำนวนชิ้นต่อคำขอ (team_v21_shop · แลกเลย + เลือกจำนวน) — cost / baht เป็นยอดรวม · name ต่อท้าย ×จำนวน เมื่อเกิน 1
alter table public.team_redeem add column if not exists qty smallint not null default 1 check (qty between 1 and 5);
alter table public.team_redeem enable row level security;
revoke all on public.team_redeem from anon, authenticated;
grant select on public.team_redeem to authenticated;
-- อ่าน: ของตัวเอง · หัวหน้าเห็นทั้งหมด (Realtime ใช้กฎนี้ด้วย) · เขียนผ่านฟังก์ชันด้านล่างเท่านั้น
drop policy if exists team_redeem_read on public.team_redeem;
create policy team_redeem_read on public.team_redeem for select to authenticated
  using (user_id = (select auth.uid()) or (select public.team_role()) = 'head');

-- คิวเตือนมือถือรับเรื่อง 'shop' ด้วย (ตารางสร้างไว้ในส่วนเตือนปิดกะ)
alter table public.team_push_outbox drop constraint if exists team_push_outbox_kind_check;
alter table public.team_push_outbox add constraint team_push_outbox_kind_check check (kind in ('end', 'late', 'test', 'fuel', 'shop', 'task', 'ot', 'ann'));

create or replace function public.team_redeem_out(q public.team_redeem) returns jsonb
language sql stable set search_path = public as $$
  select (to_jsonb(q) - 'user_id') || jsonb_build_object('mine', q.user_id = auth.uid())
$$;

/** ตัวเลขเต็มจาก JSON ของตั้งค่า (ไม่ใช่ตัวเลข / เกินช่วง = null) */
create or replace function public.team_redeem_int(j jsonb, lo integer, hi integer) returns integer
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(j) = 'number' and (j #>> '{}')::numeric = round((j #>> '{}')::numeric)
    and (j #>> '{}')::numeric between lo and hi then (j #>> '{}')::integer end
$$;

-- ── ร้านแบบช้อปปี้ (team_v21_shop) — จำนวนของในร้าน ──
--   ของใน skill/cfg.rewards มี stock = ของที่มีจริง ณ เวลา sat (ms · หัวหน้าตั้ง / เติม) · ไม่มี stock = ไม่นับจำนวน
--   มีของตอนนี้ (have) = stock − ชิ้นที่ให้ไปหลัง sat (สมุดแต้ม redeem ไม่ยกเลิก · n = จำนวนชิ้น ไม่มี = 1)
--   แลกได้อีก = have − ชิ้นในคำขอที่รอหัวหน้า (ของทุกคน) · ชุดเดียวกับ shop-db.js (โหมดซ้อม) และ pts.js (หน้าร้าน)
create or replace function team_private.shop_n(e jsonb) returns integer
language sql immutable set search_path = '' as $$ select coalesce(public.team_redeem_int(e -> 'n', 1, 5), 1) $$;

create or replace function team_private.shop_have(r jsonb) returns integer
language plpgsql stable set search_path = public as $$
declare v_stock integer := public.team_redeem_int(r -> 'stock', 0, 9999); v_sat numeric := 0; v_from text;
begin
  if v_stock is null then return null; end if;
  if jsonb_typeof(r -> 'sat') = 'number' and (r ->> 'sat')::numeric between 0 and 4102444800000 then v_sat := (r ->> 'sat')::numeric; end if;
  -- ก้อนสมุดแต้มตั้งแต่เดือนของวันก่อน sat (เวลาไทย) — กันนาฬิกาเครื่องคลาดเล็กน้อย
  v_from := 'skill/log/' || to_char(team_private.bkk(to_timestamp(v_sat / 1000) - interval '1 day'), 'YYYY-MM');
  return v_stock - coalesce((select sum(team_private.shop_n(e.value)) from public.team_kv kv,
      jsonb_each(case when jsonb_typeof(kv.v) = 'object' then kv.v else '{}'::jsonb end) e
    where kv.k like 'skill/log/%' and kv.k >= v_from and jsonb_typeof(e.value) = 'object' and e.value ->> 't' = 'redeem'
      and e.value ->> 's' = r ->> 'id' and not (e.value ? 'void')
      and jsonb_typeof(e.value -> 'at') = 'number' and (e.value ->> 'at')::numeric >= v_sat), 0)::integer;
end $$;

create or replace function team_private.shop_wait(p_rw text) returns integer
language sql stable set search_path = public as $$
  select coalesce(sum(qty), 0)::integer from public.team_redeem where rw = p_rw and st = 'wait'
$$;

create or replace function team_private.shop_left(r jsonb) returns integer
language sql stable set search_path = public as $$
  select team_private.shop_have(r) - team_private.shop_wait(r ->> 'id')
$$;

-- จำนวนของในร้าน (คนในทีมทุกคน) → {id: {have, wait}} เฉพาะของที่นับจำนวน
create or replace function public.team_shop_left() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; o jsonb := '{}'::jsonb; r jsonb; h integer;
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  select v into c from public.team_kv where k = 'skill/cfg';
  if c is null or jsonb_typeof(c -> 'rewards') is distinct from 'array' then return o; end if;
  for r in select x from jsonb_array_elements(c -> 'rewards') x where jsonb_typeof(x) = 'object' loop
    if coalesce(r ->> 'id', '') !~ '^[A-Za-z][A-Za-z0-9]{0,11}$' or o ? (r ->> 'id') then continue; end if;
    h := team_private.shop_have(r);
    if h is null then continue; end if;
    o := o || jsonb_build_object(r ->> 'id', jsonb_build_object('have', h, 'wait', team_private.shop_wait(r ->> 'id')));
  end loop;
  return o;
end $$;

-- น้องขอแลกของ p_qty ชิ้น (1–5 · ของตัวเอง) → คำขอรอหัวหน้า · เด้งเตือนหัวหน้า
--   ของที่หัวหน้าใส่จำนวน (stock) — แลกได้ไม่เกินที่เหลือ (team_private.shop_left) · จำกัดต่อเดือน (lim) นับเป็นชิ้น
drop function if exists public.team_redeem_ask(text);
create or replace function public.team_redeem_ask(p_rw text, p_qty integer default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.team_members; c jsonb; r jsonb; q public.team_redeem; u record;
  v_cost integer; v_baht integer; v_lim integer; v_ym text := to_char(team_private.bkk(now()), 'YYYY-MM'); v_used integer; v_left integer;
  v_name text;
begin
  if p_qty is null or p_qty not between 1 and 5 then raise exception 'จำนวนต้องเป็น 1–5 ชิ้น' using errcode = 'P0001'; end if;
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if m.role = 'viewer' then raise exception 'บัญชีดูอย่างเดียวแลกของไม่ได้' using errcode = 'P0001'; end if;
  if coalesce(m.emp, '') = '' then raise exception 'บัญชีนี้ยังไม่ได้ผูกกับชื่อในตารางกะ — บอกหัวหน้า' using errcode = 'P0001'; end if;
  select v into c from public.team_kv where k = 'skill/cfg';
  if jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(c -> 'auto') is distinct from 'object' or (c -> 'auto' -> 'on') is distinct from 'true'::jsonb then
    raise exception 'ร้านแลกแต้มยังปิดอยู่ — รอหัวหน้าเปิด' using errcode = 'P0001';
  end if;
  if jsonb_typeof(c -> 'hide') = 'array' and (c -> 'hide') ? m.emp then
    raise exception 'คุณไม่ได้อยู่ในพาสปอร์ตทักษะ — บอกหัวหน้า' using errcode = 'P0001';
  end if;
  select x into r from jsonb_array_elements(case when jsonb_typeof(c -> 'rewards') = 'array' then c -> 'rewards' else '[]'::jsonb end) x
    where jsonb_typeof(x) = 'object' and x ->> 'id' = p_rw and (x -> 'on') is distinct from 'false'::jsonb limit 1;
  v_cost := public.team_redeem_int(r -> 'cost', 1, 9999);
  if r is null or v_cost is null or coalesce(trim(r ->> 'name'), '') = '' or coalesce(p_rw, '') !~ '^[A-Za-z][A-Za-z0-9]{0,11}$' then
    raise exception 'ไม่พบของรางวัลนี้' using errcode = 'P0001';
  end if;
  if v_cost * p_qty > 9999 then raise exception 'แต้มรวมเกิน 9,999 — ลดจำนวนลง' using errcode = 'P0001'; end if;
  v_baht := least(coalesce(public.team_redeem_int(r -> 'baht', 0, 99999), 0) * p_qty, 99999);
  v_lim := coalesce(public.team_redeem_int(r -> 'lim', 0, 99), 0);
  v_name := left(trim(r ->> 'name'), 40);
  -- กดซ้ำเร็ว ๆ สองครั้ง ไม่ให้เกินเงื่อนไข — คนเดียวกันทำทีละคำขอ
  perform pg_advisory_xact_lock(hashtext('team_redeem'), hashtext(m.user_id::text));
  if (select count(*) from public.team_redeem where user_id = m.user_id and st = 'wait') >= 3 then
    raise exception 'มีคำขอรอหัวหน้าอยู่ 3 รายการแล้ว — รอหัวหน้าให้ของก่อน' using errcode = 'P0001';
  end if;
  if v_lim > 0 then
    v_used := (select coalesce(sum(team_private.shop_n(e.value)), 0) from public.team_kv kv, jsonb_each(case when jsonb_typeof(kv.v) = 'object' then kv.v else '{}'::jsonb end) e
        where kv.k = 'skill/log/' || v_ym and jsonb_typeof(e.value) = 'object' and e.value ->> 't' = 'redeem'
          and e.value ->> 'p' = m.emp and e.value ->> 's' = p_rw and not (e.value ? 'void'))
      + (select coalesce(sum(qty), 0) from public.team_redeem where user_id = m.user_id and rw = p_rw and st = 'wait');
    if v_used >= v_lim then
      raise exception 'เดือนนี้แลก% ครบ % ชิ้นแล้ว', v_name, v_lim using errcode = 'P0001';
    end if;
    if v_used + p_qty > v_lim then
      raise exception 'เดือนนี้แลก%ได้อีก % ชิ้น', v_name, v_lim - v_used using errcode = 'P0001';
    end if;
  end if;
  -- ของมีจำนวน: สองคนกดพร้อมกัน ไม่ให้เกินที่เหลือ — ของชิ้นเดียวกันทำทีละคำขอ
  if public.team_redeem_int(r -> 'stock', 0, 9999) is not null then
    perform pg_advisory_xact_lock(hashtext('team_redeem_rw'), hashtext(p_rw));
    v_left := team_private.shop_left(r);
    if v_left <= 0 then raise exception '%หมดแล้ว — รอหัวหน้าเติมของ', v_name using errcode = 'P0001'; end if;
    if p_qty > v_left then raise exception '%เหลือแค่ % ชิ้น', v_name, v_left using errcode = 'P0001'; end if;
  end if;
  insert into public.team_redeem (user_id, emp, rw, name, cost, baht, qty)
  values (m.user_id, m.emp, p_rw, case when p_qty > 1 then left(v_name, 36) || ' ×' || p_qty else v_name end, v_cost * p_qty, v_baht, p_qty)
  returning * into q;
  for u in select user_id from public.team_members where active and role = 'head' loop
    perform team_private.notify(u.user_id, 'shop', 'มีคำขอแลกของ', q.name || ' · ' || q.cost || ' แต้ม — แตะเพื่อดูคำขอ', 'skill/#reward', 'shop|' || q.id);
  end loop;
  return public.team_redeem_out(q);
end $$;

-- คนขอยกเลิกคำขอของตัวเองที่ยังรอ → แต้มที่จองคืน
create or replace function public.team_redeem_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q public.team_redeem;
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  update public.team_redeem set st = 'cancel', dec_at = now(),
    dec_by = left(coalesce((select name from public.team_members where user_id = auth.uid()), ''), 60)
  where id = p_id and user_id = auth.uid() and st = 'wait' returning * into q;
  if not found then raise exception 'ยกเลิกได้เฉพาะคำขอของคุณที่ยังรอหัวหน้า' using errcode = 'P0001'; end if;
  return public.team_redeem_out(q);
end $$;

-- หัวหน้า: ให้ของแล้ว (ลงสมุดแต้ม · หักแต้มจริง) / ไม่อนุมัติ (แต้มที่จองคืน)
create or replace function public.team_redeem_decide(p_id bigint, p_ok boolean, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.team_need_head(); q public.team_redeem; d date := team_private.bkk(now()); v_k text; nrev bigint;
begin
  select * into q from public.team_redeem where id = p_id for update;
  if not found then raise exception 'ไม่พบคำขอนี้' using errcode = 'P0001'; end if;
  if q.st <> 'wait' then
    raise exception 'คำขอนี้%ไปแล้ว', case q.st when 'given' then 'ให้ของ' when 'no' then 'ไม่อนุมัติ' else 'ถูกยกเลิก' end using errcode = 'P0001';
  end if;
  if p_ok then
    v_k := 'skill/log/' || to_char(d, 'YYYY-MM');
    nrev := nextval('public.team_rev');
    insert into public.team_kv (k, v, rev, at, by)
    values (v_k, jsonb_build_object('q' || q.id, jsonb_build_object('d', to_char(d, 'YYYY-MM-DD'), 'at', (extract(epoch from now()) * 1000)::bigint,
      'p', q.emp, 't', 'redeem', 's', q.rw, 'why', q.name, 'pts', -q.cost, 'baht', q.baht, 'rq', q.id, 'by', who, 'n', q.qty)), nrev, now(), who)
    on conflict (k) do update set v = (case when jsonb_typeof(public.team_kv.v) = 'object' then public.team_kv.v else '{}'::jsonb end) || excluded.v,
      rev = excluded.rev, at = excluded.at, by = excluded.by;
    insert into public.team_kv_log (k, rev, uid, by) values (v_k, nrev, auth.uid(), who);
  end if;
  update public.team_redeem set st = case when p_ok then 'given' else 'no' end, dec_at = now(), dec_by = who,
    note = left(trim(coalesce(p_note, '')), 120)
  where id = p_id returning * into q;
  -- บอกคนขอ (team_v21_shop · ข้อความมีแค่ชื่อของ ไม่มีชื่อคน / หมายเหตุหัวหน้า)
  perform team_private.notify(q.user_id, 'shop', case when p_ok then '🎁 ได้ของแล้ว' else 'คำขอแลกของไม่ผ่าน' end,
    q.name || case when p_ok then ' · หัก ' || q.cost || ' แต้ม' else ' · แต้มที่จองคืนแล้ว' end || ' — แตะเพื่อดู', 'skill/shop.html#orders', 'shopd|' || q.id);
  return public.team_redeem_out(q);
end $$;

-- คำขอที่เห็นได้: ที่ยังรอทั้งหมด + ตั้งแต่วัน p_since ('YYYY-MM-DD' · ว่าง = 400 วัน) · พนักงานเห็นของตัวเอง หัวหน้าเห็นทั้งหมด
create or replace function public.team_redeem_list(p_since text default '') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := public.team_role(); s date := current_date - 400;
begin
  if r is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if coalesce(p_since, '') ~ '^\d{4}-\d{2}-\d{2}$' then s := p_since::date; end if;
  return coalesce((select jsonb_agg(public.team_redeem_out(q) order by q.at desc, q.id desc) from public.team_redeem q
    where (q.st = 'wait' or q.at >= s) and (q.user_id = auth.uid() or r = 'head')), '[]'::jsonb);
end $$;

-- ── สำรองคำขอแลกของ (team_v22_redeem_backup) ──
--   ก้อนในไฟล์สำรอง (รูปเดียวกับก้อนของ team_kv): redeem/ปปปป-ดด ตามเดือนไทยของเวลาขอ · ทุกสถานะ (รอหัวหน้า / ให้แล้ว / ไม่อนุมัติ / ยกเลิก)
--   ไม่มี user_id (ชื่อคนขอ = emp ชื่อในตารางกะ) · ตารางว่าง = ไม่มีก้อน · ชุดเดียวกับ shop-db.js exportRows (โหมดซ้อม)
--   ใช้ใน team_backup (สคริปต์ Drive ทุกคืน) + team_redeem_export (ปุ่ม ⬇ ของหัวหน้า) · ยังไม่มีปุ่มกู้ — กู้ = ยกแถวจากไฟล์ด้วย SQL
--   (หา user_id จาก team_members.emp) · ของที่ให้แล้วอยู่ในสมุดแต้ม skill/log ด้วยอยู่แล้ว
create or replace function team_private.redeem_rows() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(z.r order by z.r ->> 'k' collate "C"), '[]'::jsonb) from (
    select jsonb_build_object('k', 'redeem/' || to_char(team_private.bkk(x.at), 'YYYY-MM'),
      'v', jsonb_agg(to_jsonb(x) - 'user_id' order by x.at, x.id), 'rev', 0, 'at', max(x.at), 'by', '') r
      from public.team_redeem x group by to_char(team_private.bkk(x.at), 'YYYY-MM')
  ) z
$$;

-- หัวหน้า: คำขอแลกของทั้งหมดเป็นก้อนสำหรับไฟล์สำรอง (ปุ่ม ⬇ ดาวน์โหลด ในแอปทีม)
create or replace function public.team_redeem_export() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.team_need_head();
  return team_private.redeem_rows();
end $$;

revoke all on function team_private.kv_stamp() from public;
revoke execute on function public.team_redeem_out(public.team_redeem), public.team_redeem_int(jsonb, integer, integer),
  public.team_redeem_ask(text, integer), public.team_redeem_cancel(bigint), public.team_redeem_decide(bigint, boolean, text),
  public.team_redeem_list(text) from public, anon;
revoke execute on function public.team_redeem_out(public.team_redeem), public.team_redeem_int(jsonb, integer, integer) from authenticated;
revoke all on function team_private.shop_n(jsonb), team_private.shop_have(jsonb), team_private.shop_wait(text), team_private.shop_left(jsonb) from public;
revoke all on function team_private.redeem_rows() from public;
revoke execute on function public.team_redeem_export() from public, anon;
grant execute on function public.team_redeem_export() to authenticated;
revoke execute on function public.team_shop_left() from public, anon;
grant execute on function public.team_shop_left() to authenticated;
grant execute on function public.team_redeem_ask(text, integer), public.team_redeem_cancel(bigint), public.team_redeem_decide(bigint, boolean, text),
  public.team_redeem_list(text) to authenticated;

-- หัวหน้าเห็นคำขอใหม่ทันที · น้องเห็นหัวหน้าให้ของ — Realtime ตามสิทธิ์อ่านด้านบน
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'team_redeem') then
    alter publication supabase_realtime add table public.team_redeem;
  end if;
end $$;

-- รูปสินค้าในร้าน (team_v21_shop) — bucket ส่วนตัว 'shop' · ฐานทดสอบที่ไม่มี Storage ข้ามส่วนนี้
--   ชื่อไฟล์ = <id ของ>/<สุ่ม>.jpg · อ่าน (signed URL) = คนในทีม · ส่งขึ้น / ลบ = หัวหน้า · ไม่มีสิทธิ์แก้ / ทับไฟล์
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('shop', 'shop', false, 524288, array['image/jpeg'])
    on conflict (id) do nothing;
  execute 'drop policy if exists shop_read on storage.objects';
  execute $q$create policy shop_read on storage.objects for select to authenticated
    using (bucket_id = 'shop' and (select public.team_role()) is not null)$q$;
  execute 'drop policy if exists shop_add on storage.objects';
  execute $q$create policy shop_add on storage.objects for insert to authenticated
    with check (bucket_id = 'shop' and (select public.team_role()) = 'head' and name ~ '^[A-Za-z][A-Za-z0-9]{0,11}/[a-z0-9]{6,16}\.jpg$')$q$;
  execute 'drop policy if exists shop_drop on storage.objects';
  execute $q$create policy shop_drop on storage.objects for delete to authenticated
    using (bucket_id = 'shop' and (select public.team_role()) = 'head')$q$;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  ลงเวลาเติมน้ำมัน (team_v12_fuel) — หน้า public/team/fuel/ · ใช้เบิกค่าเดินทาง ส่ง HR ทุกรอบ 21–20
--   • น้องที่ไปเติมน้ำมันให้รถบริษัทกด "ถึงปั๊ม" แล้ว "กลับถึงคลัง" ได้คนละ 1 รายการต่อวัน
--     เวลาเอาจากเซิร์ฟเวอร์ (ไม่เชื่อนาฬิกามือถือ) · ระยะห่างจากปั๊ม / คลัง คิดที่นี่จากพิกัดตอนกด
--   • คนสำรองต้องเลือกว่าไปแทนน้องประจำคนไหน (ค่าเดินทางวันนั้นเป็นของคนที่ไปจริง)
--   • เกินเวลา = กดได้ แต่ต้องใส่เหตุผล ติดป้ายแดง · นอกพื้นที่ / ไม่มีตำแหน่ง / วันหยุด = ติดป้ายรอตรวจ
--   • คนตรวจ = หัวหน้า (head) + คนที่หัวหน้าเพิ่มในรายชื่อคนตรวจ (fuel_boss เช่นหัวหน้า Transport)
--     แก้เวลา / เพิ่มแทน / ไม่นับวัน ต้องมีเหตุผล ลงประวัติ fuel_log ทุกครั้ง
--   • คนในทีมอ่านได้ · พนักงาน (staff) เห็นแค่รายการของตัวเอง กับวันที่มีคนไปแทนตัวเอง
--   • HR อ่านผ่านลิงก์รหัส HR เดิม (fuel_share_hr) ได้เฉพาะวันที่นับ ไม่มีพิกัด
--   • วันหยุดใช้ชุดเดียวกับตารางกะ (roster/holidays) · คนในรายชื่อต้องเป็นชื่อในตารางกะ (roster/employees)
--   • เวลาเก็บเป็นข้อความ 'HH:MM' ตามเวลาไทยของวันนั้น (day) · สำรองไป Drive พร้อมของอื่น (fuel_rows)
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.fuel_cfg (
  id        smallint primary key default 1 check (id = 1),
  station   text not null default '' check (length(station) <= 80),          -- ชื่อปั๊มบนเอกสาร
  st_lat    double precision check (st_lat between -90 and 90),              -- พิกัดปั๊ม
  st_lng    double precision check (st_lng between -180 and 180),
  wh_lat    double precision check (wh_lat between -90 and 90),              -- พิกัดคลัง
  wh_lng    double precision check (wh_lng between -180 and 180),
  radius    integer not null default 300 check (radius between 10 and 5000), -- ห่างเกินนี้ (เมตร) = นอกพื้นที่
  open_at   text not null default '06:00' check (open_at ~ '^([01]\d|2[0-3]):[0-5]\d$'), -- เริ่มกดถึงปั๊มได้
  late_at   text not null default '08:00' check (late_at ~ '^([01]\d|2[0-3]):[0-5]\d$'), -- ถึงปั๊มหลังนี้ = เกินเวลา
  back_at   text not null default '10:00' check (back_at ~ '^([01]\d|2[0-3]):[0-5]\d$'), -- กลับคลังหลังนี้ = เกินเวลา
  end_day   integer not null default 20 check (end_day between 1 and 28),   -- วันปิดรอบ
  due_day   integer not null default 22 check (due_day between 1 and 28),   -- วันส่ง HR
  due_at    text not null default '12:00' check (due_at ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  due_shift text not null default 'next' check (due_shift in ('next', 'prev')), -- วันส่งไม่ใช่วันทำการ: เลื่อนไปวันทำการถัดไป / ก่อนหน้า
  rate      numeric(10,2) check (rate between 0 and 100000),                 -- ค่าเดินทางต่อวัน · ว่าง = เอกสารแสดงแค่จำนวนวัน
  company   text not null default '' check (length(company) <= 120),
  head_ob   text not null default '' check (length(head_ob) <= 80),         -- ชื่อหัวหน้า Outbound บนเอกสาร
  head_tp   text not null default '' check (length(head_tp) <= 80),         -- ชื่อหัวหน้า Transport บนเอกสาร
  at        timestamptz not null default now(),
  by        text not null default ''
);
insert into public.fuel_cfg (id) values (1) on conflict (id) do nothing;
-- เตือนบนมือถือ (team_v13_fuel_remind) เวลาไทย 'HH:MM' · '' = ไม่เตือนเรื่องนั้น · เตือนเฉพาะคนที่ใช้งานอยู่ (ดู team_private.fuel_tick)
alter table public.fuel_cfg add column if not exists rm_arr  text not null default '07:30' check (rm_arr  ~ '^(([01]\d|2[0-3]):[0-5]\d)?$');  -- เวรยังไม่กดถึงปั๊ม → คนที่ต้องไป
alter table public.fuel_cfg add column if not exists rm_ret  text not null default '09:30' check (rm_ret  ~ '^(([01]\d|2[0-3]):[0-5]\d)?$');  -- ยังไม่กดกลับคลัง → คนนั้น
alter table public.fuel_cfg add column if not exists rm_none text not null default '08:00' check (rm_none ~ '^(([01]\d|2[0-3]):[0-5]\d)?$');  -- ยังไม่มีใครไป → หัวหน้ากะในกะ + หัวหน้า
alter table public.fuel_cfg add column if not exists rm_hr   text not null default '09:00' check (rm_hr   ~ '^(([01]\d|2[0-3]):[0-5]\d)?$');  -- วันทำการก่อนส่ง HR → หัวหน้า + คนตรวจ

-- คนที่ไปเติมน้ำมัน: emp = ชื่อในตารางกะ · main ประจำ / spare สำรอง · ชื่อเต็ม รหัส ตำแหน่ง ไว้พิมพ์บนเอกสาร
create table if not exists public.fuel_people (
  emp    text primary key check (length(emp) between 1 and 80),
  kind   text not null check (kind in ('main', 'spare')),
  fname  text not null default '' check (length(fname) <= 80),
  code   text not null default '' check (length(code) <= 20),
  pos    text not null default '' check (length(pos) <= 60),
  active boolean not null default true,
  sort   integer not null default 0,
  at     timestamptz not null default now(),
  by     text not null default ''
);

-- คนตรวจเพิ่ม (นอกจากหัวหน้า): หัวหน้ากะ / คนดู ที่หัวหน้าให้แก้รายการเติมน้ำมันได้ เช่นหัวหน้า Transport
create table if not exists public.fuel_boss (
  user_id uuid primary key references public.team_members (user_id) on delete cascade,
  at      timestamptz not null default now(),
  by      text not null default ''
);

-- 1 คน 1 รายการต่อวัน · flags: late_arr late_ret out_st out_wh nogps_st nogps_wh holiday edited boss
-- review: wait รอตรวจ · done ตรวจแล้ว · none ไม่ต้องตรวจ · src: app กดเอง · boss หัวหน้าเพิ่มแทน · import ยกจากชีตเดิม
create table if not exists public.fuel_rec (
  day      date not null,
  emp      text not null check (length(emp) between 1 and 80),
  sub      text check (sub is null or (length(sub) between 1 and 80 and sub <> emp)),   -- ไปแทนน้องประจำคนนี้
  arr_at   text not null check (arr_at ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  ret_at   text check (ret_at ~ '^([01]\d|2[0-3]):[0-5]\d$' and ret_at >= arr_at),
  arr_lat  double precision, arr_lng double precision, arr_acc integer, arr_dist integer,
  ret_lat  double precision, ret_lng double precision, ret_acc integer, ret_dist integer,
  flags    text[] not null default '{}',
  arr_why  text not null default '' check (length(arr_why) <= 200),   -- เหตุผลถึงปั๊มเกินเวลา
  ret_why  text not null default '' check (length(ret_why) <= 200),   -- เหตุผลกลับคลังเกินเวลา
  review   text not null default 'none' check (review in ('wait', 'done', 'none')),
  counted  boolean not null default true,
  nc_why   text not null default '' check (length(nc_why) <= 200),    -- เหตุผลไม่นับวัน
  spot     text check (spot in ('ok', 'diff')),                       -- สุ่มเทียบสลิปเติมน้ำมัน: ok ตรง · diff ไม่ตรง · null ยังไม่เทียบ
  src      text not null default 'app' check (src in ('app', 'boss', 'import')),
  by       text not null default '',
  uid      uuid,
  at       timestamptz not null default now(),
  ed_by    text not null default '',
  ed_at    timestamptz,
  primary key (day, emp)
);
create index if not exists fuel_rec_emp on public.fuel_rec (emp, day);

-- ประวัติการแก้ (ไม่ลบ) · act: add edit count nocount review spot cfg people boss import restore
create table if not exists public.fuel_log (
  id    bigserial primary key,
  at    timestamptz not null default now(),
  by    text not null default '',
  uid   uuid,
  day   date,
  emp   text,
  act   text not null,
  field text not null default '',
  old   text not null default '',
  new   text not null default '',
  why   text not null default ''
);
create index if not exists fuel_log_at on public.fuel_log (at);

alter table public.fuel_cfg enable row level security;
alter table public.fuel_people enable row level security;
alter table public.fuel_boss enable row level security;
alter table public.fuel_rec enable row level security;
alter table public.fuel_log enable row level security;
revoke insert, update, delete, truncate on public.fuel_cfg, public.fuel_people, public.fuel_boss, public.fuel_rec, public.fuel_log
  from anon, authenticated;
revoke all on public.fuel_cfg, public.fuel_people, public.fuel_boss, public.fuel_rec, public.fuel_log from anon;
revoke all on sequence public.fuel_log_id_seq from anon, authenticated;
grant select on public.fuel_cfg, public.fuel_people, public.fuel_boss, public.fuel_rec, public.fuel_log to authenticated;

-- ── ตัวช่วย ─────────────────────────────────────────────────────────────────────
-- เวลาไทยตอนนี้ (+7 ตลอดปี) · เทสต์แทนฟังก์ชันนี้เพื่อตั้งเวลาเอง · วางไฟล์ซ้ำ = กลับเป็นเวลาจริง
create or replace function public.fuel_now() returns timestamp
language sql stable set search_path = public as $$ select (now() at time zone 'UTC') + interval '7 hours' $$;

-- 'H:MM' 'HH.MM' 'HHMM' → 'HH:MM' · ว่าง = null · ผิดรูป = แจ้ง (p_what = ถึงปั๊ม / กลับถึงคลัง)
create or replace function public.fuel_hm(p text, p_what text) returns text
language plpgsql immutable set search_path = public as $$
declare t text := replace(replace(btrim(coalesce(p, '')), '.', ':'), ' ', ''); m text[];
begin
  if t = '' then return null; end if;
  if t ~ '^\d{3,4}$' then t := lpad(t, 4, '0'); t := left(t, 2) || ':' || right(t, 2); end if;
  m := regexp_match(t, '^(\d{1,2}):(\d{2})$');
  if m is null or m[1]::int > 23 or m[2]::int > 59 then
    raise exception 'เวลา%ไม่ถูกต้อง — ใส่แบบ 06:45', p_what using errcode = 'P0001';
  end if;
  return lpad(m[1], 2, '0') || ':' || m[2];
end $$;

create or replace function public.fuel_conf() returns public.fuel_cfg
language sql stable security definer set search_path = public as $$ select * from public.fuel_cfg where id = 1 $$;

-- ชื่อในตารางกะของคนที่ล็อกอิน (สมาชิกที่ใช้งานอยู่) · ใช้ในสิทธิ์อ่าน
create or replace function public.fuel_my_emp() returns text
language sql stable security definer set search_path = public as $$
  select emp from public.team_members where user_id = auth.uid() and active
$$;

-- คนตรวจ = หัวหน้า หรือหัวหน้ากะ / คนดู ที่อยู่ในรายชื่อคนตรวจ
create or replace function public.fuel_boss_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active
    and (m.role = 'head' or (m.role in ('lead', 'viewer') and exists (select 1 from public.fuel_boss b where b.user_id = m.user_id))))
$$;

-- p_need: any สมาชิก · boss คนตรวจ · head หัวหน้า — เข้าคิวเขียนของเติมน้ำมัน · คืนชื่อคนบันทึก
create or replace function public.fuel_who(p_need text) returns text
language plpgsql security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ไม่มีสิทธิ์บันทึก' using errcode = 'P0001'; end if;
  if p_need = 'head' and m.role <> 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = 'P0001'; end if;
  if p_need = 'boss' and not public.fuel_boss_ok() then raise exception 'เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(7262012);
  return coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' when 'lead' then 'หัวหน้ากะ' when 'staff' then 'พนักงาน' else 'สมาชิก' end);
end $$;

-- ระยะห่างสองพิกัด (เมตร · Haversine)
create or replace function public.fuel_dist(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision)
returns integer language sql immutable set search_path = public as $$
  select round(2 * 6371000 * asin(sqrt(power(sin(radians(b_lat - a_lat) / 2), 2) +
    cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2))))::integer
$$;

-- พิกัดที่มือถือส่งมาใช้ได้ไหม
create or replace function public.fuel_gps_ok(p_lat double precision, p_lng double precision) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_lat between -90 and 90 and p_lng between -180 and 180, false)
$$;

-- วันหยุดในตารางกะ
create or replace function public.fuel_hol(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jsonb_array_elements(public.team_roster_list('holidays')) h
    where jsonb_typeof(h) = 'object' and h ->> 'date' = to_char(d, 'YYYY-MM-DD'))
$$;

-- มีป้ายที่หัวหน้าต้องดู (ไม่ใช่ป้ายที่หัวหน้าทำเอง) = รอตรวจ
create or replace function public.fuel_review_of(f text[]) returns text
language sql immutable set search_path = public as $$
  select case when exists (select 1 from unnest(f) x where x not in ('edited', 'boss')) then 'wait' else 'none' end
$$;

create or replace function public.fuel_out(r public.fuel_rec) returns jsonb
language sql stable set search_path = public as $$ select to_jsonb(r) - 'uid' $$;

-- "ไปแทน": คนสำรองต้องระบุน้องประจำ · คนประจำระบุไม่ได้
create or replace function public.fuel_sub(p public.fuel_people, p_sub text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := nullif(public.store_str(p_sub, 80), '');
begin
  if v is null then
    if p.kind = 'spare' then raise exception 'คนสำรองต้องระบุว่าไปแทนใคร' using errcode = 'P0001'; end if;
    return null;
  end if;
  if p.kind <> 'spare' then raise exception 'ระบุ "ไปแทน" ได้เฉพาะคนสำรอง' using errcode = 'P0001'; end if;
  if v = p.emp or not exists (select 1 from public.fuel_people where emp = v and kind = 'main') then
    raise exception 'เลือกน้องประจำที่ไปแทน' using errcode = 'P0001';
  end if;
  return v;
end $$;

create or replace function public.fuel_note(p_day date, p_emp text, p_act text, p_field text, p_old text, p_new text, p_why text, p_by text)
returns void language sql security definer set search_path = public as $$
  insert into public.fuel_log (by, uid, day, emp, act, field, old, new, why)
  values (p_by, auth.uid(), p_day, p_emp, p_act, coalesce(p_field, ''), coalesce(p_old, ''), coalesce(p_new, ''), coalesce(p_why, ''))
$$;

-- ── น้องกด (คนในรายชื่อเติมน้ำมัน) ─────────────────────────────────────────────────
-- ยังไม่ส่งสิ่งที่ต้องใช้ = ไม่บันทึก คืน {need: 'sub'} ให้เลือกคนที่ไปแทน หรือ {need: 'why', after} ให้ใส่เหตุผลเกินเวลา
-- บันทึกแล้ว = {rec}
create or replace function public.fuel_arrive(p_lat double precision, p_lng double precision, p_acc double precision, p_sub text, p_why text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := public.fuel_my_emp(); who text; p public.fuel_people; c public.fuel_cfg; r public.fuel_rec;
  t timestamp; d date; hm text; fl text[] := '{}'; v_sub text; v_why text := public.store_str(p_why, 200); has boolean; dist integer;
begin
  select * into p from public.fuel_people where emp = me and active;
  if me is null or not found then raise exception 'บัญชีนี้ไม่ได้อยู่ในรายชื่อคนเติมน้ำมัน — แจ้งหัวหน้า' using errcode = 'P0001'; end if;
  who := public.fuel_who('any');
  c := public.fuel_conf();
  t := public.fuel_now(); d := t::date; hm := to_char(t, 'HH24:MI');
  if hm < c.open_at then raise exception 'ยังไม่ถึงเวลา เปิดให้กดเวลา % น.', c.open_at using errcode = 'P0001'; end if;
  select * into r from public.fuel_rec where day = d and emp = p.emp;
  if found then raise exception 'วันนี้บันทึกถึงปั๊มไปแล้ว เวลา % น.', r.arr_at using errcode = 'P0001'; end if;
  if p.kind = 'spare' then
    v_sub := nullif(public.store_str(p_sub, 80), '');
    if v_sub is null or v_sub = p.emp or not exists (select 1 from public.fuel_people where emp = v_sub and kind = 'main' and active) then
      return jsonb_build_object('need', 'sub');
    end if;
  end if;
  if hm > c.late_at then
    if v_why = '' then return jsonb_build_object('need', 'why', 'after', c.late_at); end if;
    fl := fl || 'late_arr'::text;
  else
    v_why := '';
  end if;
  has := public.fuel_gps_ok(p_lat, p_lng);
  if not has then fl := fl || 'nogps_st'::text;
  elsif c.st_lat is not null and c.st_lng is not null then
    dist := public.fuel_dist(c.st_lat, c.st_lng, p_lat, p_lng);
    if dist > c.radius then fl := fl || 'out_st'::text; end if;
  end if;
  if public.fuel_hol(d) then fl := fl || 'holiday'::text; end if;
  insert into public.fuel_rec (day, emp, sub, arr_at, arr_lat, arr_lng, arr_acc, arr_dist, flags, arr_why, review, src, by, uid)
  values (d, p.emp, v_sub, hm, case when has then round(p_lat::numeric, 6) end, case when has then round(p_lng::numeric, 6) end,
    case when has and p_acc between 0 and 100000 then round(p_acc)::integer end, dist, fl, v_why, public.fuel_review_of(fl), 'app', who, auth.uid())
  returning * into r;
  return jsonb_build_object('rec', public.fuel_out(r));
end $$;

create or replace function public.fuel_return(p_lat double precision, p_lng double precision, p_acc double precision, p_why text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := public.fuel_my_emp(); p public.fuel_people; c public.fuel_cfg; r public.fuel_rec;
  t timestamp; d date; hm text; fl text[]; v_why text := public.store_str(p_why, 200); has boolean; dist integer; fresh boolean := false;
begin
  select * into p from public.fuel_people where emp = me and active;
  if me is null or not found then raise exception 'บัญชีนี้ไม่ได้อยู่ในรายชื่อคนเติมน้ำมัน — แจ้งหัวหน้า' using errcode = 'P0001'; end if;
  perform public.fuel_who('any');
  c := public.fuel_conf();
  t := public.fuel_now(); d := t::date; hm := to_char(t, 'HH24:MI');
  select * into r from public.fuel_rec where day = d and emp = p.emp;
  if not found then raise exception 'วันนี้ยังไม่ได้กด "ถึงปั๊มแล้ว" — กดถึงปั๊มก่อน' using errcode = 'P0001'; end if;
  if r.ret_at is not null then raise exception 'วันนี้บันทึกกลับถึงคลังไปแล้ว เวลา % น.', r.ret_at using errcode = 'P0001'; end if;
  fl := r.flags;
  if hm > c.back_at then
    if v_why = '' then return jsonb_build_object('need', 'why', 'after', c.back_at); end if;
    fl := fl || 'late_ret'::text; fresh := true;
  else
    v_why := '';
  end if;
  has := public.fuel_gps_ok(p_lat, p_lng);
  if not has then fl := fl || 'nogps_wh'::text; fresh := true;
  elsif c.wh_lat is not null and c.wh_lng is not null then
    dist := public.fuel_dist(c.wh_lat, c.wh_lng, p_lat, p_lng);
    if dist > c.radius then fl := fl || 'out_wh'::text; fresh := true; end if;
  end if;
  update public.fuel_rec set ret_at = greatest(hm, r.arr_at),
    ret_lat = case when has then round(p_lat::numeric, 6) end, ret_lng = case when has then round(p_lng::numeric, 6) end,
    ret_acc = case when has and p_acc between 0 and 100000 then round(p_acc)::integer end, ret_dist = dist,
    flags = fl, ret_why = v_why, review = case when r.review = 'done' and not fresh then 'done' else public.fuel_review_of(fl) end
  where day = d and emp = p.emp returning * into r;
  return jsonb_build_object('rec', public.fuel_out(r));
end $$;

-- ── คนตรวจ: แก้ / เพิ่มแทน / นับวัน / ตรวจแล้ว (ต้องมีเหตุผล ลงประวัติ) ────────────────────
-- p = {day, emp, arr, ret, sub, add} · add = เพิ่มแทน (น้องลืมกด / มือถือเสีย) · ไม่ add = แก้รายการเดิม
-- แก้ได้แค่เวลาและคนที่ไปแทน — คนหรือวันผิด ให้ตั้ง "ไม่นับ" แล้วเพิ่มใหม่
create or replace function public.fuel_save(p jsonb, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.fuel_who('boss'); v_why text := public.store_str(p_why, 200);
  d date; v_emp text; pp public.fuel_people; r public.fuel_rec; a text; b text; s text; fl text[]; n integer := 0; ex boolean;
begin
  if v_why = '' then raise exception 'ต้องใส่เหตุผล' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  d := public.store_date(public.store_txt(p -> 'day', 10));
  if d is null then raise exception 'เลือกวันที่' using errcode = 'P0001'; end if;
  v_emp := public.store_txt(p -> 'emp', 80);
  select * into pp from public.fuel_people where emp = v_emp;
  if not found then raise exception 'เลือกคนที่ไปเติมน้ำมัน' using errcode = 'P0001'; end if;
  a := public.fuel_hm(public.store_txt(p -> 'arr', 10), 'ถึงปั๊ม');
  b := public.fuel_hm(public.store_txt(p -> 'ret', 10), 'กลับถึงคลัง');
  if a is null then raise exception 'ต้องใส่เวลาถึงปั๊ม' using errcode = 'P0001'; end if;
  if b is not null and b <= a then raise exception 'เวลากลับถึงคลังต้องหลังเวลาถึงปั๊ม' using errcode = 'P0001'; end if;
  s := public.fuel_sub(pp, public.store_txt(p -> 'sub', 80));
  select * into r from public.fuel_rec where day = d and emp = v_emp;
  ex := found;
  if public.team_truthy(p -> 'add') then
    if ex then raise exception 'วันนั้นคนนี้มีรายการอยู่แล้ว ให้กดแก้ไขรายการเดิมแทน' using errcode = 'P0001'; end if;
    if d > public.fuel_now()::date then raise exception 'บันทึกล่วงหน้าไม่ได้' using errcode = 'P0001'; end if;
    fl := array['boss']::text[] || case when public.fuel_hol(d) then array['holiday']::text[] else '{}'::text[] end;
    insert into public.fuel_rec (day, emp, sub, arr_at, ret_at, flags, review, src, by, uid, ed_by, ed_at)
    values (d, v_emp, s, a, b, fl, 'done', 'boss', who, auth.uid(), who, now()) returning * into r;
    perform public.fuel_note(d, v_emp, 'add', '', '', a || coalesce('–' || b, ''), v_why, who);
  else
    if not ex then raise exception 'ไม่พบรายการนี้ ให้กดโหลดใหม่' using errcode = 'P0001'; end if;
    if a is distinct from r.arr_at then perform public.fuel_note(d, v_emp, 'edit', 'arr', r.arr_at, a, v_why, who); n := n + 1; end if;
    if b is distinct from r.ret_at then perform public.fuel_note(d, v_emp, 'edit', 'ret', r.ret_at, b, v_why, who); n := n + 1; end if;
    if s is distinct from r.sub then perform public.fuel_note(d, v_emp, 'edit', 'sub', r.sub, s, v_why, who); n := n + 1; end if;
    if n = 0 then raise exception 'ไม่มีอะไรเปลี่ยน' using errcode = 'P0001'; end if;
    fl := r.flags;
    if not ('edited' = any (fl) or 'boss' = any (fl)) then fl := fl || 'edited'::text; end if;
    update public.fuel_rec set arr_at = a, ret_at = b, sub = s, flags = fl, review = 'done', ed_by = who, ed_at = now()
    where day = d and emp = v_emp returning * into r;
  end if;
  return jsonb_build_object('rec', public.fuel_out(r));
end $$;

-- นับ / ไม่นับวัน (เหตุผลทั้งสองทาง)
create or replace function public.fuel_count(p_day text, p_emp text, p_counted boolean, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.fuel_who('boss'); v_why text := public.store_str(p_why, 200); d date; r public.fuel_rec; v boolean := coalesce(p_counted, true);
begin
  if v_why = '' then raise exception 'ต้องใส่เหตุผล' using errcode = 'P0001'; end if;
  d := public.store_date(p_day);
  select * into r from public.fuel_rec where day = d and emp = public.store_str(p_emp, 80);
  if not found then raise exception 'ไม่พบรายการนี้ ให้กดโหลดใหม่' using errcode = 'P0001'; end if;
  if r.counted = v then raise exception '%', case when v then 'รายการนี้นับวันอยู่แล้ว' else 'รายการนี้ไม่นับอยู่แล้ว' end using errcode = 'P0001'; end if;
  update public.fuel_rec set counted = v, nc_why = case when v then '' else v_why end, review = 'done', ed_by = who, ed_at = now()
  where day = r.day and emp = r.emp returning * into r;
  perform public.fuel_note(r.day, r.emp, case when v then 'count' else 'nocount' end, 'counted',
    case when v then 'ไม่นับ' else 'นับ' end, case when v then 'นับ' else 'ไม่นับ' end, v_why, who);
  return jsonb_build_object('rec', public.fuel_out(r));
end $$;

-- ตรวจแล้ว: p_keys = [{day, emp}] เฉพาะรายการที่รอตรวจ · คืน {n}
create or replace function public.fuel_review(p_keys jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.fuel_who('boss'); k jsonb; r public.fuel_rec; n integer := 0;
begin
  if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys) = 0 then raise exception 'ไม่ได้เลือกรายการ' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_keys) > 500 then raise exception 'เลือกทีละไม่เกิน 500 รายการ' using errcode = 'P0001'; end if;
  for k in select x from jsonb_array_elements(p_keys) x loop
    if jsonb_typeof(k) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    update public.fuel_rec set review = 'done'
    where day = public.store_date(public.store_txt(k -> 'day', 10)) and emp = public.store_txt(k -> 'emp', 80) and review = 'wait'
    returning * into r;
    if found then
      n := n + 1;
      perform public.fuel_note(r.day, r.emp, 'review', 'review', 'รอตรวจ', 'ตรวจแล้ว', '', who);
    end if;
  end loop;
  return jsonb_build_object('n', n);
end $$;

-- สุ่มเทียบสลิป: คนตรวจติ๊กผลเทียบกับสลิปเติมน้ำมัน (ok ตรง · diff ไม่ตรง · ว่าง = ล้าง) · วันที่จะสุ่มหน้าเว็บเลือกเอง
-- เวลาไม่ตรง = ติ๊ก diff แล้วแก้เวลาด้วย fuel_save (ต้องมีเหตุผลตามปกติ)
create or replace function public.fuel_spot(p_day text, p_emp text, p_res text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.fuel_who('boss'); r public.fuel_rec; v text := nullif(public.store_str(p_res, 10), ''); o text;
begin
  if v is not null and v not in ('ok', 'diff') then raise exception 'ผลเทียบสลิปไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into r from public.fuel_rec where day = public.store_date(p_day) and emp = public.store_str(p_emp, 80);
  if not found then raise exception 'ไม่พบรายการนี้ ให้กดโหลดใหม่' using errcode = 'P0001'; end if;
  if r.spot is not distinct from v then return jsonb_build_object('rec', public.fuel_out(r)); end if;
  o := r.spot;
  update public.fuel_rec set spot = v where day = r.day and emp = r.emp returning * into r;
  perform public.fuel_note(r.day, r.emp, 'spot', 'spot',
    case o when 'ok' then 'ตรงสลิป' when 'diff' then 'ไม่ตรงสลิป' else '' end,
    case v when 'ok' then 'ตรงสลิป' when 'diff' then 'ไม่ตรงสลิป' else '' end, '', who);
  return jsonb_build_object('rec', public.fuel_out(r));
end $$;

-- ── หัวหน้า: ตั้งค่า / รายชื่อคนเติม / คนตรวจ / ยกข้อมูลเดิม ──────────────────────────────
-- p = เฉพาะช่องที่จะเปลี่ยน (ชื่อช่องเดียวกับตาราง fuel_cfg) · ลงประวัติทีละช่อง
create or replace function public.fuel_cfg_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.fuel_who('head'); c public.fuel_cfg := public.fuel_conf(); o jsonb; n jsonb; x public.fuel_cfg; k text;
  keys text[] := array['station', 'st_lat', 'st_lng', 'wh_lat', 'wh_lng', 'radius', 'open_at', 'late_at', 'back_at',
    'end_day', 'due_day', 'due_at', 'due_shift', 'rate', 'company', 'head_ob', 'head_tp', 'rm_arr', 'rm_ret', 'rm_none', 'rm_hr'];
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  o := to_jsonb(c);
  n := o || coalesce((select jsonb_object_agg(e.key,
      case when jsonb_typeof(e.value) = 'string' and e.key not in ('st_lat', 'st_lng', 'wh_lat', 'wh_lng', 'radius', 'end_day', 'due_day', 'rate')
           then to_jsonb(btrim(e.value #>> '{}')) else e.value end)
    from jsonb_each(p) e where e.key = any (keys)), '{}'::jsonb);
  for k in select unnest(array['open_at', 'late_at', 'back_at', 'due_at']) loop
    if coalesce(n ->> k, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'เวลาต้องเป็นแบบ 06:00' using errcode = 'P0001'; end if;
  end loop;
  for k in select unnest(array['rm_arr', 'rm_ret', 'rm_none', 'rm_hr']) loop
    if coalesce(n ->> k, '') !~ '^(([01]\d|2[0-3]):[0-5]\d)?$' then raise exception 'เวลาเตือนต้องเป็นแบบ 07:30 (ว่าง = ไม่เตือน)' using errcode = 'P0001'; end if;
  end loop;
  if (n -> 'st_lat' = 'null'::jsonb) <> (n -> 'st_lng' = 'null'::jsonb) or (n -> 'wh_lat' = 'null'::jsonb) <> (n -> 'wh_lng' = 'null'::jsonb) then
    raise exception 'พิกัดต้องมีทั้งละติจูดและลองจิจูด' using errcode = 'P0001';
  end if;
  begin
    x := jsonb_populate_record(null::public.fuel_cfg, n);
    update public.fuel_cfg set station = x.station, st_lat = x.st_lat, st_lng = x.st_lng, wh_lat = x.wh_lat, wh_lng = x.wh_lng,
      radius = x.radius, open_at = x.open_at, late_at = x.late_at, back_at = x.back_at, end_day = x.end_day, due_day = x.due_day,
      due_at = x.due_at, due_shift = x.due_shift, rate = x.rate, company = x.company, head_ob = x.head_ob, head_tp = x.head_tp,
      rm_arr = x.rm_arr, rm_ret = x.rm_ret, rm_none = x.rm_none, rm_hr = x.rm_hr, at = now(), by = who
    where id = 1 returning * into x;
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or datatype_mismatch then
    raise exception 'ค่าตั้งค่าไม่ถูกต้อง — ดูช่วงที่ใส่ได้ใต้แต่ละช่อง' using errcode = 'P0001';
  end;
  if x.late_at < x.open_at then raise exception 'เวลาเกินกำหนดต้องไม่ก่อนเวลาเริ่มกด' using errcode = 'P0001'; end if;
  n := to_jsonb(x);
  foreach k in array keys loop
    if (o -> k) is distinct from (n -> k) then
      perform public.fuel_note(null, null, 'cfg', k, coalesce(o ->> k, ''), coalesce(n ->> k, ''), '', who);
    end if;
  end loop;
  return n - 'id';
end $$;

-- p_list = [{emp, kind, fname, code, pos, active}] ทั้งรายชื่อ (เรียงตามที่ส่ง) · ชื่อต้องอยู่ในตารางกะ
-- คนที่มีรายการแล้วลบไม่ได้ — ปิดใช้งานแทน (เอกสารรอบเก่ายังต้องใช้ชื่อเต็ม / รหัส)
create or replace function public.fuel_people_save(p_list jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.fuel_who('head'); x jsonb; e text; k text; seen text[] := '{}'; i integer := 0; gone text; nm int := 0; ns int := 0;
begin
  if jsonb_typeof(p_list) is distinct from 'array' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_list) > 40 then raise exception 'รายชื่อไม่เกิน 40 คน' using errcode = 'P0001'; end if;
  for x in select v from jsonb_array_elements(p_list) v loop
    if jsonb_typeof(x) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
    e := public.store_txt(x -> 'emp', 80);
    if e = '' then raise exception 'เลือกชื่อจากตารางกะ' using errcode = 'P0001'; end if;
    if public.team_emp_label(e) is null then raise exception 'ไม่พบชื่อ % ในตารางกะ', e using errcode = 'P0001'; end if;
    if e = any (seen) then raise exception '% ซ้ำในรายชื่อ', e using errcode = 'P0001'; end if;
    seen := seen || e;
    k := public.store_txt(x -> 'kind', 10);
    if k not in ('main', 'spare') then raise exception 'เลือกว่า % เป็นคนประจำหรือคนสำรอง', e using errcode = 'P0001'; end if;
  end loop;
  select f.emp into gone from public.fuel_people f
  where not (f.emp = any (seen)) and exists (select 1 from public.fuel_rec r where r.emp = f.emp or r.sub = f.emp) limit 1;
  if gone is not null then raise exception 'มีรายการเติมน้ำมันของ % แล้ว — ปิดใช้งานแทนการลบ', gone using errcode = 'P0001'; end if;
  delete from public.fuel_people where not (emp = any (seen));
  for x in select v from jsonb_array_elements(p_list) v loop
    i := i + 1;
    e := public.store_txt(x -> 'emp', 80); k := public.store_txt(x -> 'kind', 10);
    insert into public.fuel_people (emp, kind, fname, code, pos, active, sort, at, by)
    values (e, k, public.store_txt(x -> 'fname', 80), public.store_txt(x -> 'code', 20), public.store_txt(x -> 'pos', 60),
      case when x ? 'active' then public.team_truthy(x -> 'active') else true end, i, now(), who)
    on conflict (emp) do update set kind = excluded.kind, fname = excluded.fname, code = excluded.code, pos = excluded.pos,
      active = excluded.active, sort = excluded.sort, at = now(), by = who;
  end loop;
  select count(*) filter (where kind = 'main' and active), count(*) filter (where kind = 'spare' and active) into nm, ns from public.fuel_people;
  perform public.fuel_note(null, null, 'people', '', '', 'ประจำ ' || nm || ' · สำรอง ' || ns, '', who);
  return coalesce((select jsonb_agg(to_jsonb(f) order by f.sort) from public.fuel_people f), '[]'::jsonb);
end $$;

-- p_users = [user_id] คนตรวจเพิ่ม (หัวหน้ากะ / คนดู ที่ใช้งานอยู่) ทั้งรายชื่อ
create or replace function public.fuel_boss_save(p_users jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.fuel_who('head'); ids uuid[] := '{}'; x jsonb; m public.team_members; names text := '';
begin
  if jsonb_typeof(p_users) is distinct from 'array' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_users) > 10 then raise exception 'คนตรวจไม่เกิน 10 คน' using errcode = 'P0001'; end if;
  for x in select v from jsonb_array_elements(p_users) v loop
    select * into m from public.team_members where user_id::text = (x #>> '{}') and active;
    if not found then raise exception 'ไม่พบสมาชิกคนนี้' using errcode = 'P0001'; end if;
    if m.role not in ('lead', 'viewer') then
      raise exception '%', case when m.role = 'head' then m.name || ' เป็นหัวหน้า ตรวจได้อยู่แล้ว' else 'พนักงานเป็นคนตรวจไม่ได้' end using errcode = 'P0001';
    end if;
    if not (m.user_id = any (ids)) then ids := ids || m.user_id; names := names || case when names = '' then '' else ', ' end || m.name; end if;
  end loop;
  delete from public.fuel_boss where not (user_id = any (ids));
  insert into public.fuel_boss (user_id, by) select u, who from unnest(ids) u on conflict (user_id) do nothing;
  perform public.fuel_note(null, null, 'boss', '', '', names, '', who);
  return to_jsonb(ids);
end $$;

-- ยกข้อมูลจากชีตเดิม (แอปเติมน้ำมัน Apps Script) · p_rows = [{day, emp, sub, arr, ret, flags, arr_why, ret_why, review, counted, nc_why}]
-- ตรวจครบทุกแถวก่อน ผิดแถวเดียวไม่ยกสักแถว · วันที่มีรายการอยู่แล้วข้าม · คืน {added, skipped}
create or replace function public.fuel_import(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.fuel_who('head'); x jsonb; d date; e text; pp public.fuel_people; a text; b text; s text; i integer := 0;
  added integer := 0; skipped integer := 0; fl text[]; rv text;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'ไม่มีรายการ' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_rows) > 3000 then raise exception 'ยกทีละไม่เกิน 3000 แถว' using errcode = 'P0001'; end if;
  for x in select v from jsonb_array_elements(p_rows) v loop
    i := i + 1;
    if jsonb_typeof(x) <> 'object' then raise exception 'แถว % ข้อมูลไม่ถูกต้อง', i using errcode = 'P0001'; end if;
    d := public.store_date(public.store_txt(x -> 'day', 10));
    if d is null or d > public.fuel_now()::date then raise exception 'แถว % วันที่ไม่ถูกต้อง', i using errcode = 'P0001'; end if;
    e := public.store_txt(x -> 'emp', 80);
    select * into pp from public.fuel_people where emp = e;
    if not found then raise exception 'แถว % ไม่พบ % ในรายชื่อคนเติมน้ำมัน', i, e using errcode = 'P0001'; end if;
    a := public.fuel_hm(public.store_txt(x -> 'arr', 10), 'ถึงปั๊มในแถว ' || i || ' ');
    b := public.fuel_hm(public.store_txt(x -> 'ret', 10), 'กลับถึงคลังในแถว ' || i || ' ');
    if a is null then raise exception 'แถว % ไม่มีเวลาถึงปั๊ม', i using errcode = 'P0001'; end if;
    if b is not null and b < a then raise exception 'แถว % เวลากลับคลังก่อนเวลาถึงปั๊ม', i using errcode = 'P0001'; end if;
    perform public.fuel_sub(pp, public.store_txt(x -> 'sub', 80));
  end loop;
  for x in select v from jsonb_array_elements(p_rows) v loop
    d := public.store_date(public.store_txt(x -> 'day', 10)); e := public.store_txt(x -> 'emp', 80);
    if exists (select 1 from public.fuel_rec where day = d and emp = e) then skipped := skipped + 1; continue; end if;
    select * into pp from public.fuel_people where emp = e;
    -- ป้ายที่รู้จัก ไม่ซ้ำ เรียงตามที่ส่งมา
    select coalesce(array_agg(z.f order by z.o), '{}') into fl from (
      select y.f, min(y.o) o from jsonb_array_elements_text(case when jsonb_typeof(x -> 'flags') = 'array' then x -> 'flags' else '[]'::jsonb end)
        with ordinality y(f, o)
      where y.f in ('late_arr', 'late_ret', 'out_st', 'out_wh', 'nogps_st', 'nogps_wh', 'holiday', 'edited', 'boss') group by y.f) z;
    rv := public.store_txt(x -> 'review', 10);
    insert into public.fuel_rec (day, emp, sub, arr_at, ret_at, flags, arr_why, ret_why, review, counted, nc_why, src, by, uid)
    values (d, e, public.fuel_sub(pp, public.store_txt(x -> 'sub', 80)),
      public.fuel_hm(public.store_txt(x -> 'arr', 10), 'ถึงปั๊ม'), public.fuel_hm(public.store_txt(x -> 'ret', 10), 'กลับถึงคลัง'), fl,
      public.store_txt(x -> 'arr_why', 200), public.store_txt(x -> 'ret_why', 200),
      case when rv in ('wait', 'done', 'none') then rv else 'done' end,
      case when x ? 'counted' then public.team_truthy(x -> 'counted') else true end, public.store_txt(x -> 'nc_why', 200),
      'import', who, auth.uid());
    added := added + 1;
  end loop;
  perform public.fuel_note(null, null, 'import', '', '', 'ยก ' || added || ' · ข้าม ' || skipped, '', who);
  return jsonb_build_object('added', added, 'skipped', skipped);
end $$;

-- ── อ่าน ───────────────────────────────────────────────────────────────────────────
-- ทุกอย่างที่หน้าเติมน้ำมันใช้ในรอบเดียว · p_from / p_to = 'YYYY-MM-DD' (ไม่เกิน 400 วัน)
-- พนักงาน (staff): รายชื่อแค่ชื่อ / ประจำ-สำรอง · รายการแค่ของตัวเองกับวันที่มีคนไปแทนตัวเอง
create or replace function public.fuel_load(p_from text, p_to text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.team_members; f date := public.store_date(p_from); t date := public.store_date(p_to); staff boolean; boss boolean;
  mine public.fuel_people;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ไม่มีสิทธิ์ดูข้อมูล' using errcode = 'P0001'; end if;
  if f is null or t is null or t < f then raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if t - f > 400 then raise exception 'เลือกช่วงไม่เกิน 400 วัน' using errcode = 'P0001'; end if;
  staff := m.role = 'staff'; boss := public.fuel_boss_ok();
  select * into mine from public.fuel_people where emp = m.emp;
  return jsonb_build_object(
    'now', to_char(public.fuel_now(), 'YYYY-MM-DD HH24:MI:SS'),
    'me', jsonb_build_object('role', m.role, 'name', m.name, 'emp', m.emp, 'boss', boss,
      'fuel', case when mine.emp is null then null else to_jsonb(mine) end),
    'cfg', to_jsonb(public.fuel_conf()) - 'id',
    'people', coalesce((select jsonb_agg(case when staff then jsonb_build_object('emp', p.emp, 'kind', p.kind, 'active', p.active, 'sort', p.sort)
        else to_jsonb(p) end order by p.sort, p.emp collate "C") from public.fuel_people p), '[]'::jsonb),
    'boss', case when staff then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', tm.name, 'role', tm.role) order by tm.name collate "C", b.user_id)
        from public.fuel_boss b join public.team_members tm on tm.user_id = b.user_id where tm.active), '[]'::jsonb) end,
    'holidays', public.team_pick(public.team_roster_list('holidays'), array['date', 'name']),
    'recs', coalesce((select jsonb_agg(public.fuel_out(r) order by r.day, r.emp collate "C") from public.fuel_rec r
        where r.day between f and t and (not staff or r.emp = m.emp or r.sub = m.emp)), '[]'::jsonb));
end $$;

-- ประวัติการแก้ (คนตรวจ) · ช่วงตามวันที่ทำ (เวลาไทย) · ล่าสุดก่อน ไม่เกิน 1000 แถว
create or replace function public.fuel_log_list(p_from text, p_to text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare f date := public.store_date(p_from); t date := public.store_date(p_to);
begin
  if not public.fuel_boss_ok() then raise exception 'เฉพาะหัวหน้าหรือคนตรวจเติมน้ำมัน' using errcode = 'P0001'; end if;
  if f is null or t is null or t < f then raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(to_jsonb(l) - 'uid' order by l.id desc) from (
    select g.* from public.fuel_log g where ((g.at at time zone 'UTC') + interval '7 hours')::date between f and t
    order by g.id desc limit 1000) l), '[]'::jsonb);
end $$;

-- HR เปิดลิงก์ (ไม่ได้ล็อกอิน) ด้วยรหัส HR เดียวกับหน้าตารางกะ · ได้เฉพาะวันที่นับ ไม่มีพิกัด / ระยะ / ป้ายตำแหน่ง
create or replace function public.fuel_share_hr(p_token text, p_from text, p_to text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h text; f date := public.store_date(p_from); t date := public.store_date(p_to); c public.fuel_cfg := public.fuel_conf();
begin
  select hash into h from public.team_share where kind = 'hr';
  if h is null then raise exception 'ยังไม่ได้เปิดหน้า HR — หัวหน้าตั้งรหัส HR ในแอปทีม' using errcode = 'P0001'; end if;
  if public.team_hash(trim(coalesce(p_token, ''))) <> h then raise exception 'รหัส HR ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if f is null or t is null or t < f or t - f > 400 then raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  perform public.team_share_used('hr');
  return jsonb_build_object(
    'now', to_char(public.fuel_now(), 'YYYY-MM-DD HH24:MI:SS'),
    'cfg', jsonb_build_object('station', c.station, 'company', c.company, 'head_ob', c.head_ob, 'head_tp', c.head_tp, 'rate', c.rate,
      'end_day', c.end_day, 'due_day', c.due_day, 'due_at', c.due_at, 'due_shift', c.due_shift, 'late_at', c.late_at, 'back_at', c.back_at),
    'people', coalesce((select jsonb_agg(jsonb_build_object('emp', p.emp, 'kind', p.kind, 'fname', p.fname, 'code', p.code, 'pos', p.pos,
        'active', p.active) order by p.sort, p.emp collate "C") from public.fuel_people p), '[]'::jsonb),
    'holidays', public.team_pick(public.team_roster_list('holidays'), array['date', 'name']),
    'recs', coalesce((select jsonb_agg(jsonb_build_object('day', r.day, 'emp', r.emp, 'sub', r.sub, 'arr_at', r.arr_at, 'ret_at', r.ret_at,
        'flags', (select coalesce(array_agg(x), '{}') from unnest(r.flags) x where x in ('late_arr', 'late_ret', 'holiday', 'edited', 'boss')),
        'arr_why', r.arr_why, 'ret_why', r.ret_why) order by r.day, r.emp collate "C")
      from public.fuel_rec r where r.day between f and t and r.counted), '[]'::jsonb));
end $$;

-- ── สำรอง / กู้ ─────────────────────────────────────────────────────────────────────
-- ก้อนในไฟล์สำรอง (รูปเดียวกับก้อนของ team_kv): fuel/cfg · fuel/people · fuel/rec/ปปปป-ดด · fuel/log/ปปปป-ดด
-- ไม่มีรายชื่อคนตรวจ (เป็นบัญชีสมาชิก) · ใช้ภายใน (team_backup ของสคริปต์ Drive · fuel_export ของปุ่ม ⬇)
create or replace function public.fuel_rows() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(r order by r ->> 'k' collate "C"), '[]'::jsonb) from (
    select jsonb_build_object('k', 'fuel/cfg', 'v', to_jsonb(c) - 'id', 'rev', 0, 'at', c.at, 'by', c.by) r
      from public.fuel_cfg c where c.id = 1 and c.at is not null and exists (select 1 from public.fuel_people)
    union all
    select jsonb_build_object('k', 'fuel/people', 'v', jsonb_agg(to_jsonb(p) order by p.sort, p.emp collate "C"), 'rev', 0, 'at', max(p.at), 'by', '')
      from public.fuel_people p having count(*) > 0
    union all
    select jsonb_build_object('k', 'fuel/rec/' || to_char(x.day, 'YYYY-MM'), 'v', jsonb_agg(to_jsonb(x) - 'uid' order by x.day, x.emp collate "C"),
      'rev', 0, 'at', max(x.at), 'by', '')
      from public.fuel_rec x group by to_char(x.day, 'YYYY-MM')
    union all
    select jsonb_build_object('k', 'fuel/log/' || to_char((l.at at time zone 'UTC') + interval '7 hours', 'YYYY-MM'),
      'v', jsonb_agg(to_jsonb(l) - 'uid' order by l.id), 'rev', 0, 'at', max(l.at), 'by', '')
      from public.fuel_log l group by to_char((l.at at time zone 'UTC') + interval '7 hours', 'YYYY-MM')
  ) z
$$;

create or replace function public.fuel_export() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.fuel_who('head');
  return public.fuel_rows();
end $$;

-- หัวหน้ากู้ข้อมูลเติมน้ำมันจากไฟล์สำรอง — แทนที่ตั้งค่า / รายชื่อ / รายการ / ประวัติทั้งหมดด้วยของในไฟล์
create or replace function public.fuel_restore(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.fuel_who('head'); r jsonb; v_cfg jsonb; v_pp jsonb := '[]'; v_rec jsonb := '[]'; v_log jsonb := '[]'; x public.fuel_cfg;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'ไฟล์นี้ไม่มีข้อมูลเติมน้ำมัน' using errcode = 'P0001'; end if;
  for r in select z from jsonb_array_elements(p_rows) z where jsonb_typeof(z) = 'object' loop
    if r ->> 'k' = 'fuel/cfg' and jsonb_typeof(r -> 'v') = 'object' then v_cfg := r -> 'v';
    elsif r ->> 'k' = 'fuel/people' and jsonb_typeof(r -> 'v') = 'array' then v_pp := r -> 'v';
    elsif r ->> 'k' ~ '^fuel/rec/\d{4}-\d\d$' and jsonb_typeof(r -> 'v') = 'array' then v_rec := v_rec || (r -> 'v');
    elsif r ->> 'k' ~ '^fuel/log/\d{4}-\d\d$' and jsonb_typeof(r -> 'v') = 'array' then v_log := v_log || (r -> 'v');
    end if;
  end loop;
  if jsonb_array_length(v_pp) = 0 then raise exception 'ไฟล์นี้ไม่มีข้อมูลเติมน้ำมัน' using errcode = 'P0001'; end if;
  begin
    delete from public.fuel_log where true;
    delete from public.fuel_rec where true;
    delete from public.fuel_people where true;
    if v_cfg is not null then
      -- ไฟล์สำรองรุ่นก่อนไม่มีเวลาเตือน = ใช้ที่ตั้งอยู่ตอนนี้
      v_cfg := coalesce((select jsonb_build_object('rm_arr', c.rm_arr, 'rm_ret', c.rm_ret, 'rm_none', c.rm_none, 'rm_hr', c.rm_hr)
        from public.fuel_cfg c where c.id = 1), '{}'::jsonb) || v_cfg;
      x := jsonb_populate_record(null::public.fuel_cfg, v_cfg || '{"id": 1}'::jsonb);
      delete from public.fuel_cfg where true;
      insert into public.fuel_cfg values (x.*);
    end if;
    insert into public.fuel_people select * from jsonb_populate_recordset(null::public.fuel_people, v_pp);
    insert into public.fuel_rec select * from jsonb_populate_recordset(null::public.fuel_rec, v_rec);
    insert into public.fuel_log select * from jsonb_populate_recordset(null::public.fuel_log, v_log);
    perform setval('public.fuel_log_id_seq', greatest(coalesce((select max(id) from public.fuel_log), 0), 1),
      exists (select 1 from public.fuel_log));
  exception when others then
    raise exception 'ไฟล์เติมน้ำมันเสีย กู้ไม่ได้ (%)', sqlerrm using errcode = 'P0001';
  end;
  perform public.fuel_note(null, null, 'restore', '', '', jsonb_array_length(v_rec) || ' รายการ', '', who);
  return jsonb_build_object('people', jsonb_array_length(v_pp), 'recs', jsonb_array_length(v_rec), 'log', jsonb_array_length(v_log));
end $$;

-- ── เตือนบนมือถือ (team_v13_fuel_remind) — team_private.tick เรียกทุก 5 นาที ────────────────
--   ใช้คิว / ตัวส่งเดียวกับเตือนปิดกะ (kind 'fuel') · แต่ละเรื่องเตือนคนละครั้งต่อวัน (tag) · ข้อความไม่มีชื่อคน
--   ยังไม่มีใครในรายชื่อเปิดใช้งาน = ไม่เตือนเลย · ใครอยู่กะไหนดูจากแผนกะ (team_plan) ที่เครื่องหัวหน้า / หัวหน้ากะส่งขึ้นมา
--   กะที่ไปเติม = กะที่เข้าเร็วสุดของวัน · คนที่ต้องไป = คนประจำที่เข้ากะนั้น (ไม่มีสักคน = คนสำรองที่เข้ากะ) แบบเดียวกับ fuel.js duty

/** เวลาไทย hm ของวัน d เป็น timestamptz */
create or replace function team_private.fuel_at(d date, p_hm text) returns timestamptz
language sql stable set search_path = '' as $$ select ((d + p_hm::time) - interval '7 hours') at time zone 'UTC' $$;

/** ตอนนี้อยู่ในช่วงเตือนเรื่องนั้นไหม (ตั้งแต่เวลาที่ตั้ง ไม่เกิน p_mins นาที — ตัวจับเวลาสะดุดก็ยังเตือนทัน) */
create or replace function team_private.fuel_win(p_now timestamptz, d date, p_hm text, p_mins integer) returns boolean
language sql stable set search_path = '' as $$
  select p_hm <> '' and p_now >= team_private.fuel_at(d, p_hm) and p_now < team_private.fuel_at(d, p_hm) + make_interval(mins => p_mins)
$$;

/** วันทำการของ HR: จันทร์–ศุกร์ ที่ไม่ใช่วันหยุดในตารางกะ (fuel.js workday) */
create or replace function team_private.fuel_wd(d date) returns boolean
language sql stable security definer set search_path = '' as $$ select extract(isodow from d) < 6 and not public.fuel_hol(d) $$;

/** วันส่ง HR ของรอบที่ปิดวัน p_end (fuel.js dueOf) */
create or replace function team_private.fuel_due(p_end date, c public.fuel_cfg) returns date
language plpgsql stable security definer set search_path = '' as $$
declare y integer := extract(year from p_end); m integer := extract(month from p_end); d date; i integer := 0;
begin
  if c.due_day <= c.end_day then m := m + 1; if m > 12 then m := 1; y := y + 1; end if; end if;
  d := make_date(y, m, c.due_day);
  while not team_private.fuel_wd(d) and i < 31 loop
    d := d + case when c.due_shift = 'prev' then -1 else 1 end; i := i + 1;
  end loop;
  return d;
end $$;

/** "ศ. 22 ม.ค." */
create or replace function team_private.fuel_dm(d date) returns text
language sql immutable set search_path = '' as $$
  select (array['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'])[extract(dow from d)::integer + 1] || ' ' || extract(day from d)::integer || ' ' ||
    (array['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'])[extract(month from d)::integer]
$$;

/** เข้าคิวเตือนเติมน้ำมันรอบนี้ · คืนจำนวนข้อความ */
create or replace function team_private.fuel_tick(p_now timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  t date := team_private.bkk(p_now); c public.fuel_cfg; r public.team_plan; has_plan boolean; went boolean;
  goes text[] := '{}'; spare boolean := false; u record; n integer := 0; e date; s date; due date; rd date; k integer;
begin
  select * into c from public.fuel_cfg where id = 1;
  if not found or not exists (select 1 from public.fuel_people where active) then return 0; end if;
  select * into r from public.team_plan where day = t order by start_at limit 1;
  has_plan := found;
  went := exists (select 1 from public.fuel_rec where day = t);
  if has_plan then
    select coalesce(array_agg(emp), '{}') into goes from public.fuel_people where active and kind = 'main' and emp = any (r.emps);
    if cardinality(goes) = 0 then
      select coalesce(array_agg(emp), '{}') into goes from public.fuel_people where active and kind = 'spare' and emp = any (r.emps);
      spare := cardinality(goes) > 0;
    end if;
  end if;

  -- 1) เวรวันนี้ยังไม่มีใครกดถึงปั๊ม → คนที่ต้องไป
  if not went and cardinality(goes) > 0 and team_private.fuel_win(p_now, t, c.rm_arr, 120) then
    for u in select m.user_id from public.team_members m where m.active and m.emp = any (goes) loop
      if team_private.notify(u.user_id, 'fuel', 'ยังไม่ได้กดถึงปั๊ม',
        case when spare then 'วันนี้คนประจำไม่มา · ถ้าไปเติมแทน ถึงปั๊มแล้วแตะเพื่อกด "ถึงปั๊ม"'
             else 'วันนี้เป็นเวรเติมน้ำมัน · ถึงปั๊มแล้วแตะเพื่อกด "ถึงปั๊ม"' end,
        'fuel/', 'fuel-arr|' || t) then n := n + 1; end if;
    end loop;
  end if;

  -- 2) กดถึงปั๊มแล้ว ยังไม่กดกลับคลัง → คนนั้น (รายการที่ยกจากชีตเดิมไม่นับ)
  if team_private.fuel_win(p_now, t, c.rm_ret, 180) then
    for u in select m.user_id from public.fuel_rec x join public.team_members m on m.active and m.emp = x.emp
             where x.day = t and x.ret_at is null and x.src <> 'import' loop
      if team_private.notify(u.user_id, 'fuel', 'ยังไม่ได้กดกลับคลัง', 'กลับถึงคลังแล้วแตะเพื่อกด "กลับถึงคลัง"',
        'fuel/', 'fuel-ret|' || t) then n := n + 1; end if;
    end loop;
  end if;

  -- 3) ยังไม่มีใครไปเติม → หัวหน้ากะที่เข้ากะนั้น + หัวหน้า (กะนั้นไม่มีใครเข้าเลย / ไม่มีแผนกะ = ไม่เตือน)
  if not went and has_plan and cardinality(r.emps) > 0 and team_private.fuel_win(p_now, t, c.rm_none, 180) then
    for u in select m.user_id from public.team_members m
             where m.active and (m.role = 'head' or (m.role = 'lead' and m.emp = any (r.emps))) loop
      if team_private.notify(u.user_id, 'fuel', 'ยังไม่มีใครไปเติมน้ำมัน',
        case when cardinality(goes) = 0 then 'วันนี้ตามตารางกะไม่มีคนเติมน้ำมันเข้า' || r.name || ' · แตะเพื่อดู / บันทึกแทน'
             else 'เลย ' || c.rm_none || ' แล้ว ยังไม่มีใครกด "ถึงปั๊ม" · แตะเพื่อดู' end,
        'fuel/', 'fuel-none|' || t) then n := n + 1; end if;
    end loop;
  end if;

  -- 4) วันทำการก่อนวันส่ง HR → หัวหน้า + คนตรวจ · ดูรอบนี้กับรอบก่อน (รอบที่มีรายการ)
  if team_private.fuel_win(p_now, t, c.rm_hr, 180) then
    e := make_date(extract(year from t)::integer, extract(month from t)::integer, c.end_day);
    if extract(day from t) > c.end_day then e := (e + interval '1 month')::date; end if;
    for i in 0..1 loop
      s := (e - interval '1 month')::date + 1;
      due := team_private.fuel_due(e, c);
      rd := due - 1; k := 0;
      while not team_private.fuel_wd(rd) and k < 31 loop rd := rd - 1; k := k + 1; end loop;
      if rd = t and exists (select 1 from public.fuel_rec where day between s and e) then
        select count(*) into k from public.fuel_rec where day between s and e and review = 'wait';
        for u in select m.user_id from public.team_members m where m.active and (m.role = 'head'
                   or (m.role in ('lead', 'viewer') and exists (select 1 from public.fuel_boss b where b.user_id = m.user_id))) loop
          if team_private.notify(u.user_id, 'fuel', 'ใกล้ส่ง HR — เอกสารเติมน้ำมัน',
            'ส่ง ' || team_private.fuel_dm(due) || ' ก่อน ' || c.due_at || ' · ' ||
              case when k > 0 then 'ยังรอตรวจ ' || k || ' รายการ · ' else '' end || 'พิมพ์เอกสาร เซ็นให้ครบ 3 คน',
            'fuel/#doc', 'fuel-hr|' || to_char(e, 'YYYY-MM')) then n := n + 1; end if;
        end loop;
      end if;
      e := (e - interval '1 month')::date;
    end loop;
  end if;
  return n;
end $$;
revoke all on all functions in schema team_private from public;

-- ── ใครอ่านอะไรได้ (ตาราง) ─────────────────────────────────────────────────────────
drop policy if exists fuel_cfg_read on public.fuel_cfg;
create policy fuel_cfg_read on public.fuel_cfg for select to authenticated using ((select public.team_role()) is not null);
drop policy if exists fuel_people_read on public.fuel_people;
create policy fuel_people_read on public.fuel_people for select to authenticated using ((select public.team_role()) is not null);
drop policy if exists fuel_boss_read on public.fuel_boss;
create policy fuel_boss_read on public.fuel_boss for select to authenticated using ((select public.team_role()) in ('head', 'lead', 'viewer'));
drop policy if exists fuel_rec_read on public.fuel_rec;
create policy fuel_rec_read on public.fuel_rec for select to authenticated
  using ((select public.team_role()) in ('head', 'lead', 'viewer')
    or ((select public.team_role()) = 'staff' and (emp = (select public.fuel_my_emp()) or sub = (select public.fuel_my_emp()))));
drop policy if exists fuel_log_read on public.fuel_log;
create policy fuel_log_read on public.fuel_log for select to authenticated using ((select public.fuel_boss_ok()));

-- ── ใครเรียกฟังก์ชันไหนได้ (ตัวช่วยไม่มีใครเรียกตรงได้ · คนนอกเรียกได้แค่หน้า HR ที่ต้องมีรหัส) ──
revoke execute on function public.fuel_now(), public.fuel_hm(text, text), public.fuel_conf(), public.fuel_my_emp(), public.fuel_boss_ok(),
  public.fuel_who(text), public.fuel_dist(double precision, double precision, double precision, double precision),
  public.fuel_gps_ok(double precision, double precision), public.fuel_hol(date), public.fuel_review_of(text[]), public.fuel_out(public.fuel_rec),
  public.fuel_sub(public.fuel_people, text), public.fuel_note(date, text, text, text, text, text, text, text),
  public.fuel_arrive(double precision, double precision, double precision, text, text),
  public.fuel_return(double precision, double precision, double precision, text),
  public.fuel_save(jsonb, text), public.fuel_count(text, text, boolean, text), public.fuel_review(jsonb), public.fuel_spot(text, text, text),
  public.fuel_cfg_save(jsonb), public.fuel_people_save(jsonb), public.fuel_boss_save(jsonb), public.fuel_import(jsonb),
  public.fuel_load(text, text), public.fuel_log_list(text, text), public.fuel_share_hr(text, text, text),
  public.fuel_rows(), public.fuel_export(), public.fuel_restore(jsonb)
  from public, anon, authenticated;
grant execute on function public.fuel_my_emp(), public.fuel_boss_ok(),
  public.fuel_arrive(double precision, double precision, double precision, text, text),
  public.fuel_return(double precision, double precision, double precision, text),
  public.fuel_save(jsonb, text), public.fuel_count(text, text, boolean, text), public.fuel_review(jsonb), public.fuel_spot(text, text, text),
  public.fuel_cfg_save(jsonb), public.fuel_people_save(jsonb), public.fuel_boss_save(jsonb), public.fuel_import(jsonb),
  public.fuel_load(text, text), public.fuel_log_list(text, text), public.fuel_export(), public.fuel_restore(jsonb)
  to authenticated;
grant execute on function public.fuel_share_hr(text, text, text) to anon, authenticated;

-- เครื่องอื่นเห็นทันทีที่มีคนกด (หน้าวันนี้ / หัวหน้า) — Realtime ตามสิทธิ์อ่านด้านบน
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'fuel_rec') then
    alter publication supabase_realtime add table public.fuel_rec;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  ส่งมอบด่วน (team_v15_pickup) — หน้า public/team/pickup/
--   • ออเดอร์ด่วนออกจากคลังสองทาง: ไรเดอร์แอปขนส่งมารับ (Lalamove / Grab / LINE MAN / อื่นๆ) หรือลูกค้ามารับเอง
--     รถ 1 คัน = 1 รายการ · Outbound บันทึกเองทั้งหมด ทีมอื่นไม่ต้องทำอะไร · ผู้รับเซ็นบนจอ
--   • รูปบังคับ 3 ใบ (รถเห็นทะเบียน · กล่องทั้งหมด · กล่องบนรถ) + รูปเพิ่มได้ 6 ใบ + ลายเซ็น
--     อยู่ใน Storage bucket 'pickup' (ส่วนตัว · ดูผ่าน signed URL) ที่ <id รายการ>/<ไฟล์>
--   • บันทึกตัวรายการก่อน แล้วค่อยส่งรูป — เน็ตอ่อน มือถือเก็บไว้ในเครื่องแล้วส่งเองทีหลัง (ส่งซ้ำได้ ไม่เบิ้ล)
--     ส่งรูปได้เฉพาะเครื่องของคนที่บันทึก · เฉพาะไฟล์ที่แจ้งไว้ · ภายใน 30 วัน · ทับ / แก้ไฟล์เดิมไม่ได้
--   • at = เวลาเซิร์ฟเวอร์ · dev_at = เวลาในมือถือตอนกดบันทึก (เผื่อเน็ตหลุดแล้วส่งขึ้นทีหลัง)
--   • ไม่มีใครลบรูปได้จนรายการอายุครบ 1 ปี — แอปลบไฟล์ผ่าน Storage API แล้วเรียก pickup_gone
--     (ห้ามลบแถวใน storage.objects ด้วย SQL) · ตัวหนังสือของรายการเก็บต่อ
--   • คนในทีมทุกสิทธิ์อ่านได้ · บันทึกได้: หัวหน้า หัวหน้ากะ พนักงาน (คนดูอย่างเดียวบันทึกไม่ได้)
--   • สำรองไป Drive ทุกคืน (team_backup) ได้ตัวหนังสือทุกรายการ — รูป / ลายเซ็นไม่อยู่ในไฟล์ (เพิ่มทีหลังใน team_v15_pickup_backup)
--   • แต้มลงข้อมูล (team_v18_pickup_pts): acc = ชื่อในตารางกะของบัญชีที่บันทึก (ฐานใส่ให้เอง ตอนบันทึก · ไม่ผูกชื่อ = ว่าง)
--     แอปให้แต้มคันละ auto.pick (ค่าเริ่ม 5) เมื่อ up_ok = รูป + ลายเซ็นขึ้นครบ · นับรวมเพดานเดือน · หัวหน้ายกเลิกรายคันได้ (skill/pts.js)
--   • แก้รายการหลังบันทึก (team_v23_pickup_fix · pickup_fix): เลขออเดอร์ ประเภท / แอป กล่อง ทะเบียน ผู้รับ กล่องมีปัญหา
--     คนบันทึกแก้ของตัวเองได้ภายใน 24 ชม. · หัวหน้า / หัวหน้ากะแก้ได้ทุกคัน · ต้องใส่เหตุผล · รูป ลายเซ็น เวลา แก้ไม่ได้
--     ทุกครั้งเก็บใน fixes [{at, by, why, old, new}] (เฉพาะช่องที่เปลี่ยน · ไม่เกิน 20 ครั้ง) · แต้มไม่เปลี่ยน
--     รายการที่อ่านได้มี mine = บัญชีนี้เป็นคนบันทึก (แอปใช้โชว์ปุ่ม ✏️ · ฐานตรวจสิทธิ์เองอีกที) — ไม่อยู่ในไฟล์สำรอง
--   • 🔗 ลิงก์หลักฐานรายคัน (team_v24_pickup_link · pickup_link_*): หัวหน้า / หัวหน้ากะสร้างลิงก์ส่ง CS / ลูกค้า
--     เปิดดูรูป + ลายเซ็นของคันเดียวที่ pickup/proof.html ไม่ต้องล็อกอิน · อายุ 3 / 7 / 30 วัน · ยกเลิกได้ · นับครั้งที่เปิด
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.pickup_rec (
  id       uuid primary key,                                            -- มือถือสร้างเอง ส่งซ้ำได้ไม่เบิ้ล
  kind     text not null check (kind in ('app', 'self')),               -- app ไรเดอร์แอปขนส่ง · self ลูกค้ารับเอง
  app      text not null default '' check (length(app) <= 40),          -- ชื่อแอปขนส่ง (kind = app)
  orders   text[] not null check (cardinality(orders) between 1 and 30),
  boxes    integer not null check (boxes between 1 and 999),
  plate    text not null default '' check (length(plate) <= 20),
  link     text not null default '' check (length(link) <= 500),        -- ลิงก์ติดตามจากแอป
  plate_ok boolean,                                                     -- ติ๊กว่าทะเบียนตรงกับลิงก์ (มีลิงก์เท่านั้น)
  bad      boolean not null default false,                              -- ⚠ กล่องมีปัญหา
  bad_note text not null default '' check (length(bad_note) <= 200),
  receiver text not null check (length(receiver) between 1 and 60),
  files    text[] not null,                                             -- ไฟล์ที่ต้องขึ้นครบ (pickup_files_ok)
  up_ok    boolean not null default false,                              -- รูปขึ้นครบแล้ว (pickup_up_done)
  dev_at   timestamptz,
  at       timestamptz not null default now(),
  by       text not null default '',
  uid      uuid,
  gone_at  timestamptz                                                  -- ลบรูปแล้ว (อายุครบ 1 ปี)
);
-- ชื่อในตารางกะของคนบันทึก (team_members.emp ตอนบันทึก) — ใช้ให้แต้มลงข้อมูล · ไม่เปลี่ยนตามทีหลัง (team_v18_pickup_pts)
alter table public.pickup_rec add column if not exists acc text check (length(acc) <= 80);
-- ประวัติการแก้ (team_v23_pickup_fix) [{at, by, why, old:{ช่อง: ค่าเดิม}, new:{ช่อง: ค่าใหม่}}] เก่าก่อน · เขียนได้ทาง pickup_fix เท่านั้น
alter table public.pickup_rec add column if not exists fixes jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pickup_rec_fixes_ok' and conrelid = 'public.pickup_rec'::regclass) then
    alter table public.pickup_rec add constraint pickup_rec_fixes_ok check (jsonb_typeof(fixes) = 'array' and jsonb_array_length(fixes) <= 20);
  end if;
end $$;
create index if not exists pickup_rec_at on public.pickup_rec (at desc);
create index if not exists pickup_rec_keep on public.pickup_rec (at) where gone_at is null;   -- pickup_due

alter table public.pickup_rec enable row level security;
revoke insert, update, delete, truncate on public.pickup_rec from anon, authenticated;
revoke all on public.pickup_rec from anon;
grant select on public.pickup_rec to authenticated;
drop policy if exists pickup_rec_read on public.pickup_rec;
create policy pickup_rec_read on public.pickup_rec for select to authenticated using ((select public.team_role()) is not null);

-- ไฟล์ที่รายการหนึ่งมีได้: car.jpg boxes.jpg load.jpg + sign.png (บังคับ) · x1–x6.jpg (รูปเพิ่ม) · ไม่ซ้ำ
create or replace function public.pickup_files_ok(f text[]) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(f @> array['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png']
    and cardinality(f) <= 10
    and cardinality(f) = (select count(distinct x) from unnest(f) x)
    and not exists (select 1 from unnest(f) x where x !~ '^((car|boxes|load|x[1-6])\.jpg|sign\.png)$'), false)
$$;

-- '<uuid>/<ไฟล์>' → uuid ของรายการ · รูปแบบอื่น = null
create or replace function public.pickup_path_id(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9.]{1,20}$'
    then split_part(p_name, '/', 1)::uuid end
$$;

-- คนบันทึก: หัวหน้า / หัวหน้ากะ / พนักงาน ที่ใช้งานอยู่ · คืนชื่อในทีม (พนักงาน = ชื่อเล่นในตารางกะ)
create or replace function public.pickup_who() returns text
language plpgsql stable security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found or m.role not in ('head', 'lead', 'staff') then
    raise exception 'ไม่มีสิทธิ์บันทึกส่งมอบ' using errcode = 'P0001';
  end if;
  return coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' when 'lead' then 'หัวหน้ากะ' else 'พนักงาน' end);
end $$;

-- ส่งให้แอป: ไม่มี uid · mine = บัญชีนี้เป็นคนบันทึก (team_v23_pickup_fix)
create or replace function public.pickup_out(r public.pickup_rec) returns jsonb
language sql stable set search_path = public as $$ select (to_jsonb(r) - 'uid') || jsonb_build_object('mine', coalesce(r.uid = auth.uid(), false)) $$;

-- บันทึกส่งมอบ 1 คัน · p = {id, kind, app, orders[], boxes, plate, link, plate_ok, bad, bad_note, receiver, files[], dev_at}
-- ส่ง id เดิมซ้ำ (เน็ตหลุดตอนรอคำตอบ) = ได้รายการเดิมคืน ไม่เบิ้ล · ผู้ส่งมอบ = ชื่อบัญชี · เวลา = เซิร์ฟเวอร์
create or replace function public.pickup_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_by text := public.pickup_who(); v_id uuid; r public.pickup_rec;
  v_kind text; v_app text; v_ord text[] := '{}'; v_o text; v_box integer; v_plate text; v_link text;
  v_bad boolean; v_note text; v_rcv text; v_files text[]; v_dev timestamptz;
  v_acc text := (select nullif(m.emp, '') from public.team_members m where m.user_id = auth.uid() and m.active);   -- แต้มเข้าชื่อนี้
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'รหัสรายการไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  v_id := (p ->> 'id')::uuid;
  select * into r from public.pickup_rec where id = v_id;
  if found then
    if r.uid is distinct from auth.uid() then raise exception 'รหัสรายการซ้ำกับของคนอื่น' using errcode = 'P0001'; end if;
    return public.pickup_out(r);
  end if;

  v_kind := p ->> 'kind';
  if v_kind is null or v_kind not in ('app', 'self') then
    raise exception 'เลือกประเภท: แอปขนส่ง หรือ ลูกค้ารับเอง' using errcode = 'P0001';
  end if;
  v_app := case when v_kind = 'app' then regexp_replace(btrim(coalesce(p ->> 'app', '')), '\s+', ' ', 'g') else '' end;
  if v_kind = 'app' and v_app = '' then raise exception 'เลือกแอปขนส่ง' using errcode = 'P0001'; end if;
  if char_length(v_app) > 40 then raise exception 'ชื่อแอปยาวเกิน 40 ตัว' using errcode = 'P0001'; end if;

  for v_o in select upper(regexp_replace(x, '\s', '', 'g'))
      from jsonb_array_elements_text(case when jsonb_typeof(p -> 'orders') = 'array' then p -> 'orders' else '[]'::jsonb end) x loop
    continue when coalesce(v_o, '') = '' or v_o = any (v_ord);   -- null ในรายการ = ข้าม (ไม่ใส่ช่องว่างลงตาราง)
    if v_o !~ '^[A-Z0-9][A-Z0-9_./#-]{2,39}$' then
      raise exception 'เลขออเดอร์ "%" ไม่ถูกต้อง', left(v_o, 40) using errcode = 'P0001';
    end if;
    v_ord := v_ord || v_o;
  end loop;
  if cardinality(v_ord) = 0 then raise exception 'ใส่เลขออเดอร์อย่างน้อย 1 เลข' using errcode = 'P0001'; end if;
  if cardinality(v_ord) > 30 then raise exception 'ใส่เลขออเดอร์ได้ไม่เกิน 30 เลขต่อคัน' using errcode = 'P0001'; end if;

  if coalesce(jsonb_typeof(p -> 'boxes'), '') <> 'number' or (p ->> 'boxes')::numeric <> trunc((p ->> 'boxes')::numeric)
     or (p ->> 'boxes')::numeric not between 1 and 999 then
    raise exception 'จำนวนกล่องต้องเป็น 1–999' using errcode = 'P0001';
  end if;
  v_box := (p ->> 'boxes')::integer;

  v_plate := regexp_replace(btrim(coalesce(p ->> 'plate', '')), '\s+', ' ', 'g');
  if char_length(v_plate) > 20 then raise exception 'ทะเบียนยาวเกิน 20 ตัว' using errcode = 'P0001'; end if;
  v_link := btrim(coalesce(p ->> 'link', ''));
  if v_link <> '' and (v_link !~* '^https?://\S+$' or char_length(v_link) > 500) then
    raise exception 'ลิงก์ติดตามต้องขึ้นต้นด้วย https://' using errcode = 'P0001';
  end if;
  v_bad := coalesce(p -> 'bad' = 'true'::jsonb, false);
  v_note := case when v_bad then btrim(coalesce(p ->> 'bad_note', '')) else '' end;
  if char_length(v_note) > 200 then raise exception 'หมายเหตุกล่องยาวเกิน 200 ตัว' using errcode = 'P0001'; end if;
  v_rcv := regexp_replace(btrim(coalesce(p ->> 'receiver', '')), '\s+', ' ', 'g');
  if v_rcv = '' then raise exception 'ใส่ชื่อผู้รับ' using errcode = 'P0001'; end if;
  if char_length(v_rcv) > 60 then raise exception 'ชื่อผู้รับยาวเกิน 60 ตัว' using errcode = 'P0001'; end if;

  select coalesce(array_agg(x order by o), '{}') into v_files
    from jsonb_array_elements_text(case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files' else '[]'::jsonb end) with ordinality t(x, o);
  if not public.pickup_files_ok(v_files) then
    raise exception 'รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ' using errcode = 'P0001';
  end if;
  begin v_dev := (p ->> 'dev_at')::timestamptz; exception when others then v_dev := null; end;
  if v_dev > now() + interval '10 minutes' or v_dev < now() - interval '30 days' then v_dev := null; end if;

  insert into public.pickup_rec (id, kind, app, orders, boxes, plate, link, plate_ok, bad, bad_note, receiver, files, dev_at, by, uid, acc)
    values (v_id, v_kind, v_app, v_ord, v_box, v_plate, v_link,
      case when v_link = '' then null else coalesce(p -> 'plate_ok' = 'true'::jsonb, false) end,
      v_bad, v_note, v_rcv, v_files, v_dev, v_by, auth.uid(), v_acc)
    on conflict (id) do nothing
    returning * into r;
  if not found then                                   -- สองคำขอเข้ามาพร้อมกัน — เอาของที่บันทึกไปก่อน
    select * into r from public.pickup_rec where id = v_id;
    if r.uid is distinct from auth.uid() then raise exception 'รหัสรายการซ้ำกับของคนอื่น' using errcode = 'P0001'; end if;
  end if;
  return public.pickup_out(r);
end $$;

-- รายการล่าสุด ใหม่ก่อน · p_before = เก่ากว่าเวลานี้ (กดโหลดเพิ่ม) · ทีละไม่เกิน 500 · คนนอกทีม = ว่าง
create or replace function public.pickup_list(p_before timestamptz, p_limit integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.team_role() is null then '[]'::jsonb else coalesce((
    select jsonb_agg(public.pickup_out(r) order by r.at desc) from (
      select * from public.pickup_rec where p_before is null or at < p_before
      order by at desc limit least(greatest(coalesce(p_limit, 300), 1), 500)) r), '[]'::jsonb) end
$$;

-- ส่งรูปขึ้นได้ไหม (RLS ของ storage.objects ตอน insert): เครื่องของคนที่บันทึก · ไฟล์ที่แจ้งไว้ · ภายใน 30 วัน
create or replace function public.pickup_can_upload(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pickup_rec r
    join public.team_members m on m.user_id = r.uid and m.active and m.role in ('head', 'lead', 'staff')
    where r.id = public.pickup_path_id(p_name)
      and r.uid = auth.uid()
      and split_part(p_name, '/', 2) = any (r.files)
      and r.gone_at is null
      and r.at > now() - interval '30 days')
$$;

-- ลบรูปได้ไหม (RLS ตอน delete): เฉพาะรายการอายุครบ 1 ปี — ก่อนนั้นไม่มีใครลบหลักฐานได้
create or replace function public.pickup_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.team_role() is not null and exists (select 1 from public.pickup_rec r
    where r.id = public.pickup_path_id(p_name) and r.at < now() - interval '1 year')
$$;

-- รูปของรายการนี้ขึ้นครบไหม → up_ok · คืน {ok, missing:[ไฟล์ที่ยังไม่มี]}
create or replace function public.pickup_up_done(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pickup_rec; v_miss text[];
begin
  if public.team_role() is null then raise exception 'ไม่มีสิทธิ์' using errcode = 'P0001'; end if;
  select * into r from public.pickup_rec where id = p_id;
  if not found then raise exception 'ไม่พบรายการส่งมอบนี้' using errcode = 'P0001'; end if;
  if r.up_ok or r.gone_at is not null then return jsonb_build_object('ok', true, 'missing', '[]'::jsonb); end if;
  select coalesce(array_agg(f order by f), '{}') into v_miss from unnest(r.files) f
    where not exists (select 1 from storage.objects o where o.bucket_id = 'pickup' and o.name = r.id::text || '/' || f);
  if cardinality(v_miss) = 0 then update public.pickup_rec set up_ok = true where id = p_id; end if;
  return jsonb_build_object('ok', cardinality(v_miss) = 0, 'missing', to_jsonb(v_miss));
end $$;

-- รายการที่อายุครบ 1 ปีแต่ยังไม่ได้ลบรูป (ทีละ 50 · เก่าก่อน) — แอปลบไฟล์ผ่าน Storage API แล้วเรียก pickup_gone
create or replace function public.pickup_due() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.team_role() is null then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'files', s.files) order by s.at) from (
      select id, files, at from public.pickup_rec where gone_at is null and at < now() - interval '1 year' order by at limit 50) s), '[]'::jsonb) end
$$;

-- ลบรูปครบแล้ว → gone_at (ต้องอายุครบ 1 ปี และไม่เหลือไฟล์ใน bucket)
create or replace function public.pickup_gone(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.pickup_rec; v_left integer;
begin
  if public.team_role() is null then raise exception 'ไม่มีสิทธิ์' using errcode = 'P0001'; end if;
  select * into r from public.pickup_rec where id = p_id for update;
  if not found then raise exception 'ไม่พบรายการส่งมอบนี้' using errcode = 'P0001'; end if;
  if r.gone_at is not null then return public.pickup_out(r); end if;
  if r.at >= now() - interval '1 year' then raise exception 'รายการนี้ยังไม่ครบ 1 ปี — ลบรูปไม่ได้' using errcode = 'P0001'; end if;
  select count(*) into v_left from storage.objects o where o.bucket_id = 'pickup' and o.name like r.id::text || '/%';
  if v_left > 0 then raise exception 'ยังลบรูปไม่หมด (เหลือ % ไฟล์)', v_left using errcode = 'P0001'; end if;
  update public.pickup_rec set gone_at = now() where id = p_id returning * into r;
  return public.pickup_out(r);
end $$;

-- แก้รายการหลังบันทึก (team_v23_pickup_fix) · p = {id, base, why, kind?, app?, orders?, boxes?, plate?, receiver?, bad?, bad_note?}
-- ช่องที่ไม่ส่ง = คงเดิม · กฎค่าเดียวกับ pickup_save · base = จำนวนครั้งที่แก้ตอนเปิดดู (มีคนแก้ไปก่อน = ไม่ทับ)
-- พนักงาน: รายการของตัวเอง ภายใน 24 ชม. · หัวหน้า / หัวหน้ากะ: ทุกคัน · รูป ลายเซ็น เวลา ผู้ส่งมอบ แก้ไม่ได้
create or replace function public.pickup_fix(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.team_members; r public.pickup_rec; v_id uuid; v_why text; v_n integer;
  v_kind text; v_app text; v_ord text[] := '{}'; v_o text; v_box integer; v_plate text; v_bad boolean; v_note text; v_rcv text;
  v_old jsonb := '{}'; v_new jsonb := '{}';
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found or m.role not in ('head', 'lead', 'staff') then raise exception 'ไม่มีสิทธิ์แก้รายการส่งมอบ' using errcode = 'P0001'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'รหัสรายการไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  v_id := (p ->> 'id')::uuid;
  select * into r from public.pickup_rec where id = v_id for update;
  if not found then raise exception 'ไม่พบรายการส่งมอบนี้' using errcode = 'P0001'; end if;
  if m.role = 'staff' and (r.uid is distinct from auth.uid() or r.at < now() - interval '24 hours') then
    raise exception 'แก้ได้เฉพาะรายการของตัวเอง ภายใน 24 ชม. — ให้หัวหน้าแก้ให้' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(r.fixes);
  if coalesce(jsonb_typeof(p -> 'base'), '') <> 'number' or (p ->> 'base')::numeric <> v_n then
    raise exception 'มีคนแก้รายการนี้ไปก่อนแล้ว — ปิดแล้วเปิดใหม่' using errcode = 'P0001';
  end if;
  v_why := regexp_replace(btrim(coalesce(p ->> 'why', '')), '\s+', ' ', 'g');
  if v_why = '' then raise exception 'ใส่เหตุผลที่แก้' using errcode = 'P0001'; end if;
  if char_length(v_why) > 100 then raise exception 'เหตุผลยาวเกิน 100 ตัว' using errcode = 'P0001'; end if;
  if v_n >= 20 then raise exception 'แก้รายการนี้ครบ 20 ครั้งแล้ว' using errcode = 'P0001'; end if;

  -- ค่าใหม่ (กฎเดียวกับ pickup_save · ไม่ส่ง = ค่าเดิม)
  v_kind := coalesce(p ->> 'kind', r.kind);
  if v_kind not in ('app', 'self') then raise exception 'เลือกประเภท: แอปขนส่ง หรือ ลูกค้ารับเอง' using errcode = 'P0001'; end if;
  v_app := case when v_kind = 'app' then regexp_replace(btrim(coalesce(p ->> 'app', r.app)), '\s+', ' ', 'g') else '' end;
  if v_kind = 'app' and v_app = '' then raise exception 'เลือกแอปขนส่ง' using errcode = 'P0001'; end if;
  if char_length(v_app) > 40 then raise exception 'ชื่อแอปยาวเกิน 40 ตัว' using errcode = 'P0001'; end if;
  if p ? 'orders' then
    for v_o in select upper(regexp_replace(x, '\s', '', 'g'))
        from jsonb_array_elements_text(case when jsonb_typeof(p -> 'orders') = 'array' then p -> 'orders' else '[]'::jsonb end) x loop
      continue when coalesce(v_o, '') = '' or v_o = any (v_ord);
      if v_o !~ '^[A-Z0-9][A-Z0-9_./#-]{2,39}$' then
        raise exception 'เลขออเดอร์ "%" ไม่ถูกต้อง', left(v_o, 40) using errcode = 'P0001';
      end if;
      v_ord := v_ord || v_o;
    end loop;
    if cardinality(v_ord) = 0 then raise exception 'ใส่เลขออเดอร์อย่างน้อย 1 เลข' using errcode = 'P0001'; end if;
    if cardinality(v_ord) > 30 then raise exception 'ใส่เลขออเดอร์ได้ไม่เกิน 30 เลขต่อคัน' using errcode = 'P0001'; end if;
  else
    v_ord := r.orders;
  end if;
  if p ? 'boxes' then
    if coalesce(jsonb_typeof(p -> 'boxes'), '') <> 'number' or (p ->> 'boxes')::numeric <> trunc((p ->> 'boxes')::numeric)
       or (p ->> 'boxes')::numeric not between 1 and 999 then
      raise exception 'จำนวนกล่องต้องเป็น 1–999' using errcode = 'P0001';
    end if;
    v_box := (p ->> 'boxes')::integer;
  else
    v_box := r.boxes;
  end if;
  v_plate := case when p ? 'plate' then regexp_replace(btrim(coalesce(p ->> 'plate', '')), '\s+', ' ', 'g') else r.plate end;
  if char_length(v_plate) > 20 then raise exception 'ทะเบียนยาวเกิน 20 ตัว' using errcode = 'P0001'; end if;
  v_bad := case when p ? 'bad' then coalesce(p -> 'bad' = 'true'::jsonb, false) else r.bad end;
  v_note := case when not v_bad then '' when p ? 'bad_note' then btrim(coalesce(p ->> 'bad_note', '')) else r.bad_note end;
  if char_length(v_note) > 200 then raise exception 'หมายเหตุกล่องยาวเกิน 200 ตัว' using errcode = 'P0001'; end if;
  v_rcv := case when p ? 'receiver' then regexp_replace(btrim(coalesce(p ->> 'receiver', '')), '\s+', ' ', 'g') else r.receiver end;
  if v_rcv = '' then raise exception 'ใส่ชื่อผู้รับ' using errcode = 'P0001'; end if;
  if char_length(v_rcv) > 60 then raise exception 'ชื่อผู้รับยาวเกิน 60 ตัว' using errcode = 'P0001'; end if;

  -- เก็บเฉพาะช่องที่เปลี่ยน
  if v_kind <> r.kind then v_old := v_old || jsonb_build_object('kind', r.kind); v_new := v_new || jsonb_build_object('kind', v_kind); end if;
  if v_app <> r.app then v_old := v_old || jsonb_build_object('app', r.app); v_new := v_new || jsonb_build_object('app', v_app); end if;
  if v_ord <> r.orders then v_old := v_old || jsonb_build_object('orders', to_jsonb(r.orders)); v_new := v_new || jsonb_build_object('orders', to_jsonb(v_ord)); end if;
  if v_box <> r.boxes then v_old := v_old || jsonb_build_object('boxes', r.boxes); v_new := v_new || jsonb_build_object('boxes', v_box); end if;
  if v_plate <> r.plate then v_old := v_old || jsonb_build_object('plate', r.plate); v_new := v_new || jsonb_build_object('plate', v_plate); end if;
  if v_bad <> r.bad then v_old := v_old || jsonb_build_object('bad', r.bad); v_new := v_new || jsonb_build_object('bad', v_bad); end if;
  if v_note <> r.bad_note then v_old := v_old || jsonb_build_object('bad_note', r.bad_note); v_new := v_new || jsonb_build_object('bad_note', v_note); end if;
  if v_rcv <> r.receiver then v_old := v_old || jsonb_build_object('receiver', r.receiver); v_new := v_new || jsonb_build_object('receiver', v_rcv); end if;
  if v_new = '{}'::jsonb then raise exception 'ไม่มีอะไรเปลี่ยน' using errcode = 'P0001'; end if;

  update public.pickup_rec set kind = v_kind, app = v_app, orders = v_ord, boxes = v_box, plate = v_plate, bad = v_bad, bad_note = v_note, receiver = v_rcv,
    fixes = fixes || jsonb_build_array(jsonb_build_object('at', now(), 'by',
      coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' when 'lead' then 'หัวหน้ากะ' else 'พนักงาน' end),
      'why', v_why, 'old', v_old, 'new', v_new))
    where id = v_id returning * into r;
  return public.pickup_out(r);
end $$;

-- ── 🔗 ลิงก์หลักฐานรายคัน (team_v24_pickup_link) ─────────────────────────────────────────
-- หัวหน้า / หัวหน้ากะสร้างลิงก์ให้ CS / ลูกค้าเปิดดูรูป + ลายเซ็นของคันเดียว ไม่ต้องล็อกอิน (pickup/proof.html#k=รหัส)
--   • รหัสสุ่ม 64 ตัว ฐานสร้างเอง ส่งกลับครั้งเดียว เก็บแค่แฮช · อายุ 3 / 7 / 30 วัน · ยกเลิกได้ · ไม่เกิน 20 ลิงก์ต่อคัน
--   • รูปอยู่ใน bucket ส่วนตัว: แอปขอ signed URL อายุเท่าลิงก์ (+1 ชม.) แล้วส่งมาเก็บคู่ลิงก์ — ฐานตรวจว่าเป็นไฟล์ของคันนี้ครบทุกไฟล์
--     หน้า proof.html แสดงเฉพาะรูปจากแอปทีมเอง (team-config) · ยกเลิกแล้วหน้าเว็บไม่ได้ลิงก์รูปอีก
--   • คนเปิดเห็น: เวลา ประเภท เลขออเดอร์ กล่อง ทะเบียน ผู้รับ สภาพกล่อง รูป ลายเซ็น ประวัติการแก้ — ไม่มีชื่อคนในทีม
--   • นับครั้งที่เปิด (used_n / used_at) ให้หัวหน้ารู้ว่าอีกฝั่งเปิดแล้ว · ไม่อยู่ในไฟล์สำรอง (ของชั่วคราว)
--   • ตารางนี้ไม่มีใครอ่านตรง ๆ ได้ (RLS ไม่มี policy) — ผ่านฟังก์ชันด้านล่างเท่านั้น
create table if not exists public.pickup_link (
  id      uuid primary key default gen_random_uuid(),
  rec     uuid not null references public.pickup_rec (id) on delete cascade,
  hash    text not null unique,                                          -- team_hash(รหัสในลิงก์)
  urls    jsonb not null check (jsonb_typeof(urls) = 'object'),          -- {ไฟล์: signed URL}
  days    integer not null check (days in (3, 7, 30)),
  exp     timestamptz not null,
  at      timestamptz not null default now(),
  by      text not null default '',
  uid     uuid,
  off_at  timestamptz,                                                   -- ยกเลิกแล้ว
  off_by  text not null default '',
  used_n  integer not null default 0,                                    -- เปิดดูกี่ครั้ง
  used_at timestamptz
);
create index if not exists pickup_link_rec on public.pickup_link (rec, at desc);
alter table public.pickup_link enable row level security;
revoke all on public.pickup_link from anon, authenticated;

-- ชื่อคนกด (หัวหน้า / หัวหน้ากะเท่านั้น)
create or replace function public.pickup_link_who() returns text
language plpgsql stable security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found or m.role not in ('head', 'lead') then
    raise exception 'ลิงก์หลักฐานใช้ได้เฉพาะหัวหน้า / หัวหน้ากะ' using errcode = 'P0001';
  end if;
  return coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' else 'หัวหน้ากะ' end);
end $$;

-- ส่งให้แอปหัวหน้า: ไม่มีแฮช / ลิงก์รูป / uid
create or replace function public.pickup_link_out(l public.pickup_link) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', l.id, 'rec', l.rec, 'days', l.days, 'exp', l.exp, 'at', l.at, 'by', l.by,
    'off_at', l.off_at, 'off_by', l.off_by, 'used_n', l.used_n, 'used_at', l.used_at)
$$;

-- p = {id: รายการ, days: 3 | 7 | 30, urls: {ไฟล์: signed URL ของ pickup/<id>/<ไฟล์>}} → {token, link}
create or replace function public.pickup_link_make(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_by text := public.pickup_link_who(); r public.pickup_rec; l public.pickup_link; v_days integer; v_tok text; v_f text; v_u text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'รหัสรายการไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  select * into r from public.pickup_rec where id = (p ->> 'id')::uuid;
  if not found then raise exception 'ไม่พบรายการส่งมอบนี้' using errcode = 'P0001'; end if;
  if r.gone_at is not null then raise exception 'ลบรูปของคันนี้แล้ว (ครบ 1 ปี) — สร้างลิงก์ไม่ได้' using errcode = 'P0001'; end if;
  if not r.up_ok then raise exception 'รูปของคันนี้ยังขึ้นไม่ครบ — ให้เครื่องที่บันทึกเปิดหน้าส่งมอบด่วนก่อน' using errcode = 'P0001'; end if;
  if coalesce(jsonb_typeof(p -> 'days'), '') <> 'number' or (p ->> 'days') not in ('3', '7', '30') then
    raise exception 'เลือกอายุลิงก์: 3 / 7 / 30 วัน' using errcode = 'P0001';
  end if;
  v_days := (p ->> 'days')::integer;
  if (select count(*) from public.pickup_link where rec = r.id) >= 20 then
    raise exception 'คันนี้สร้างลิงก์ครบ 20 ลิงก์แล้ว' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'urls'), '') <> 'object' or (select count(*) from jsonb_object_keys(p -> 'urls')) <> cardinality(r.files) then
    raise exception 'ลิงก์รูปไม่ครบ — ลองใหม่อีกครั้ง' using errcode = 'P0001';
  end if;
  foreach v_f in array r.files loop
    v_u := case when jsonb_typeof(p -> 'urls' -> v_f) = 'string' then p -> 'urls' ->> v_f end;
    if v_u is null or char_length(v_u) > 3000 or v_u !~ ('^https://[a-z0-9]{20}\.supabase\.co/storage/v1/object/sign/pickup/' || r.id::text || '/'
        || replace(v_f, '.', '\.') || '\?token=[A-Za-z0-9._-]{20,}$') then
      raise exception 'ลิงก์รูปไม่ครบ — ลองใหม่อีกครั้ง' using errcode = 'P0001';
    end if;
  end loop;
  v_tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.pickup_link (rec, hash, urls, days, exp, by, uid)
    values (r.id, public.team_hash(v_tok), p -> 'urls', v_days, now() + make_interval(days => v_days), v_by, auth.uid())
    returning * into l;
  return jsonb_build_object('token', v_tok, 'link', public.pickup_link_out(l));
end $$;

-- ลิงก์ทั้งหมดของคันนี้ ใหม่ก่อน (รวมที่หมดอายุ / ยกเลิกแล้ว)
create or replace function public.pickup_links(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.pickup_link_who();
  return coalesce((select jsonb_agg(public.pickup_link_out(l) order by l.at desc, l.id)
    from public.pickup_link l where l.rec = p_id), '[]'::jsonb);
end $$;

-- ยกเลิกลิงก์ (กดซ้ำได้ ได้ของเดิม)
create or replace function public.pickup_link_off(p_link uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_by text := public.pickup_link_who(); l public.pickup_link;
begin
  update public.pickup_link set off_at = now(), off_by = v_by where id = p_link and off_at is null returning * into l;
  if not found then
    select * into l from public.pickup_link where id = p_link;
    if not found then raise exception 'ไม่พบลิงก์นี้' using errcode = 'P0001'; end if;
  end if;
  return public.pickup_link_out(l);
end $$;

-- คนนอกเปิดลิงก์ (ไม่ต้องล็อกอิน) — ผิด / ยกเลิก / หมดอายุ = ข้อความไทย · ลบรูปแล้ว = ไม่มีลิงก์รูป (gone)
create or replace function public.pickup_link_open(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l public.pickup_link; r public.pickup_rec;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'ลิงก์ไม่ถูกต้อง — ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001';
  end if;
  select * into l from public.pickup_link where hash = public.team_hash(p_token) for update;
  if not found then raise exception 'ลิงก์ไม่ถูกต้อง — ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  if l.off_at is not null then raise exception 'ลิงก์นี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  if l.exp <= now() then raise exception 'ลิงก์นี้หมดอายุแล้ว — ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  select * into r from public.pickup_rec where id = l.rec;
  update public.pickup_link set used_n = used_n + 1, used_at = now() where id = l.id;
  return jsonb_build_object('exp', l.exp, 'made', l.at,
    'rec', jsonb_build_object('at', r.at, 'kind', r.kind, 'app', r.app, 'orders', to_jsonb(r.orders), 'boxes', r.boxes, 'plate', r.plate,
      'bad', r.bad, 'bad_note', r.bad_note, 'receiver', r.receiver, 'files', to_jsonb(r.files), 'gone', r.gone_at is not null,
      'fixes', coalesce((select jsonb_agg(x.f - 'by' order by x.o) from jsonb_array_elements(r.fixes) with ordinality x(f, o)), '[]'::jsonb)),
    'urls', case when r.gone_at is null then l.urls else '{}'::jsonb end);
end $$;

-- ── สำรอง ──────────────────────────────────────────────────────────────────────────
-- ก้อนในไฟล์สำรอง (รูปเดียวกับก้อนของ team_kv): pickup/rec/ปปปป-ดด ตามเดือนไทยของเวลาบันทึก · ตัวหนังสือเท่านั้น ไม่มี uid
-- ตารางว่าง = ไม่มีก้อน · ใช้ภายใน (team_backup ของสคริปต์ Drive) · ยังไม่มีปุ่มกู้ — ต้องกู้ = ยกแถวจากไฟล์ด้วย SQL
create or replace function public.pickup_rows() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(z.r order by z.r ->> 'k' collate "C"), '[]'::jsonb) from (
    select jsonb_build_object('k', 'pickup/rec/' || to_char((x.at at time zone 'UTC') + interval '7 hours', 'YYYY-MM'),
      'v', jsonb_agg(to_jsonb(x) - 'uid' order by x.at, x.id), 'rev', 0, 'at', max(x.at), 'by', '') r
      from public.pickup_rec x group by to_char((x.at at time zone 'UTC') + interval '7 hours', 'YYYY-MM')
  ) z
$$;

revoke execute on function public.pickup_files_ok(text[]), public.pickup_path_id(text), public.pickup_who(), public.pickup_out(public.pickup_rec),
  public.pickup_save(jsonb), public.pickup_list(timestamptz, integer), public.pickup_can_upload(text), public.pickup_can_delete(text),
  public.pickup_up_done(uuid), public.pickup_due(), public.pickup_gone(uuid), public.pickup_rows(), public.pickup_fix(jsonb),
  public.pickup_link_who(), public.pickup_link_out(public.pickup_link), public.pickup_link_make(jsonb), public.pickup_links(uuid),
  public.pickup_link_off(uuid), public.pickup_link_open(text)
  from public, anon, authenticated;
grant execute on function public.pickup_save(jsonb), public.pickup_list(timestamptz, integer), public.pickup_can_upload(text),
  public.pickup_can_delete(text), public.pickup_up_done(uuid), public.pickup_due(), public.pickup_gone(uuid), public.pickup_fix(jsonb),
  public.pickup_link_make(jsonb), public.pickup_links(uuid), public.pickup_link_off(uuid)
  to authenticated;
grant execute on function public.pickup_link_open(text) to anon, authenticated;

-- ── Storage: bucket ส่วนตัว + สิทธิ์ไฟล์ (ฐานทดสอบที่ไม่มี Storage ข้ามส่วนนี้) ──
-- อ่าน (signed URL / ดาวน์โหลด) = คนในทีม · ส่งขึ้น = pickup_can_upload · ลบ = pickup_can_delete · ไม่มีสิทธิ์แก้ / ทับไฟล์
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('pickup', 'pickup', false, 1048576, array['image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  execute 'drop policy if exists pickup_read on storage.objects';
  execute $q$create policy pickup_read on storage.objects for select to authenticated
    using (bucket_id = 'pickup' and (select public.team_role()) is not null)$q$;
  execute 'drop policy if exists pickup_add on storage.objects';
  execute $q$create policy pickup_add on storage.objects for insert to authenticated
    with check (bucket_id = 'pickup' and public.pickup_can_upload(name))$q$;
  execute 'drop policy if exists pickup_drop on storage.objects';
  execute $q$create policy pickup_drop on storage.objects for delete to authenticated
    using (bucket_id = 'pickup' and public.pickup_can_delete(name))$q$;
end $$;

-- เครื่องอื่นเห็นรายการใหม่ทันที (หัวหน้า / คนค้น) — Realtime ตามสิทธิ์อ่านด้านบน
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pickup_rec') then
    alter publication supabase_realtime add table public.pickup_rec;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  เตือนงานหัวหน้าเข้ามือถือ (team_v17_task_remind) — หน้า public/team/ แท็บงานหัวหน้า (#tasks)
--   • ทุกวันตามเวลาที่ตั้ง (ค่าเริ่ม 09:00 · ว่าง = ปิด) รวมเป็นข้อความเดียว: เลยกำหนดที่ยังไม่ติ๊ก · กำหนดวันนี้ · กำหนดพรุ่งนี้
--     ไม่มีงานแบบนั้น = ไม่เตือน · เลยกำหนดเตือนซ้ำทุกวันจนกว่าจะติ๊ก / ข้าม
--   • ถึงหัวหน้า (head) ที่เปิดรับเตือนในเครื่องแล้วเท่านั้น · ใช้คิว / ตัวส่งเดียวกับเตือนปิดกะ (kind 'task') ไม่ขึ้นกับตั้งค่าเตือนปิดกะ
--   • กำหนดของแต่ละรอบคิดที่เครื่องหัวหน้าที่เดียว (team-tasks.js plan) แล้วส่งขึ้นมา (team_task_due) เมื่อรายการ / ติ๊ก / ตารางกะเปลี่ยน
--     ติ๊กแล้วหรือยัง ดูสดจาก roster/headDone ตอนจะเตือน — ติ๊กจากเครื่องไหนก็หยุดเตือน
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.team_task_cfg (
  id      smallint primary key default 1 check (id = 1),
  rm_at   text not null default '09:00' check (rm_at ~ '^(([01]\d|2[0-3]):[0-5]\d)?$'),   -- เวลาไทย · '' = ไม่เตือน
  plan_at timestamptz,                                                                    -- เครื่องหัวหน้าส่งกำหนดขึ้นมาล่าสุด
  at      timestamptz not null default now(),
  by      text not null default ''
);
insert into public.team_task_cfg (id) values (1) on conflict (id) do nothing;

-- กำหนดของแต่ละรอบที่ยังไม่ติ๊ก (key เดียวกับ headDone เช่น "2026-12|ship") — เครื่องหัวหน้าส่งมาแทนทั้งชุด
create table if not exists public.team_task_due (
  key   text primary key check (key ~ '^\d{4}-\d{2}(-\d{2})?\|.' and length(key) <= 80),
  due   date not null,
  title text not null check (length(title) between 1 and 120),
  sort  integer not null default 0
);
alter table public.team_task_cfg enable row level security;
alter table public.team_task_due enable row level security;
-- อ่าน / เขียนผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.team_task_cfg, public.team_task_due from anon, authenticated;

-- คิวเตือนมือถือรับเรื่อง 'task' ด้วย (ตารางสร้างไว้ในส่วนเตือนปิดกะ)
alter table public.team_push_outbox drop constraint if exists team_push_outbox_kind_check;
alter table public.team_push_outbox add constraint team_push_outbox_kind_check check (kind in ('end', 'late', 'test', 'fuel', 'shop', 'task', 'ot', 'ann'));

/** เข้าคิวเตือนงานหัวหน้าของวันนี้ (คนละครั้งต่อวัน — tag มีวันที่) · team_private.tick เรียกทุก 5 นาที · คืนจำนวนข้อความ */
create or replace function team_private.task_tick(p_now timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare t date := team_private.bkk(p_now); hm text; total integer; late integer; txt text; u record; n integer := 0;
begin
  select c.rm_at into hm from public.team_task_cfg c where c.id = 1;
  if not found or not team_private.fuel_win(p_now, t, hm, 180) then return 0; end if;
  select count(*), count(*) filter (where p.due < t),
      string_agg(case when p.due < t then 'เลย ' || (t - p.due) || ' วัน: ' when p.due = t then 'วันนี้: ' else 'พรุ่งนี้: ' end ||
        case when length(p.title) > 28 then left(p.title, 27) || '…' else p.title end, ' · ' order by p.i) filter (where p.i <= 3)
    into total, late, txt
    -- บอกชื่อ 3 งาน: วันนี้ → พรุ่งนี้ → ที่เลยกำหนด (จำนวนที่เลยอยู่ในหัวข้อแล้ว)
    from (select d.due, d.title, row_number() over (order by d.due < t, d.due, d.sort, d.key) i
            from public.team_task_due d
           where d.due between t - 92 and t + 1
             and not exists (select 1 from public.team_kv k
                   where k.k = 'roster/headDone/' || left(d.key, 7) and jsonb_typeof(k.v) = 'object' and jsonb_typeof(k.v -> d.key) = 'object')) p;
  if total = 0 then return 0; end if;
  for u in select m.user_id from public.team_members m where m.active and m.role = 'head' loop
    if team_private.notify(u.user_id, 'task', '📌 งานหัวหน้า' || case when late > 0 then ' · เลยกำหนด ' || late else '' end,
      txt || case when total > 3 then ' · +' || (total - 3) || ' งาน' else '' end, './#tasks', 'task|' || t) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ── ที่หน้าเว็บเรียก (หัวหน้าเท่านั้น) ─────────────────────────────────────────────
create or replace function public.team_task_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.team_need_head();
  return (select to_jsonb(c) from public.team_task_cfg c where c.id = 1);
end $$;

-- ตั้งเวลาเตือน p = {rm_at: 'HH:MM' | ''}
create or replace function public.team_task_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); c public.team_task_cfg;
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'rm_at') is distinct from 'string'
     or (p ->> 'rm_at') !~ '^(([01]\d|2[0-3]):[0-5]\d)?$' then
    raise exception 'เวลาเตือนต้องเป็นแบบ 09:00 หรือเว้นว่าง (ไม่เตือน)' using errcode = 'P0001';
  end if;
  insert into public.team_task_cfg as x (id, rm_at, at, by) values (1, p ->> 'rm_at', now(), who)
  on conflict (id) do update set rm_at = excluded.rm_at, at = excluded.at, by = excluded.by
  returning x.* into c;
  return to_jsonb(c);
end $$;

-- กำหนดจากเครื่องหัวหน้า p_rows = [{key, due, title}] (วันเดียวกันบอกตามลำดับที่ส่ง) — แทนของเดิมทั้งชุด · คืนจำนวนรอบ
create or replace function public.team_task_plan_set(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare t date := team_private.bkk(now()); n integer;
begin
  perform public.team_need_head();
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'กำหนดงานไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_rows) > 500 or exists (select 1 from jsonb_array_elements(p_rows) e
      where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'key', '') !~ '^\d{4}-\d{2}(-\d{2})?\|.' or length(e ->> 'key') > 80
         or coalesce(e ->> 'due', '') !~ '^\d{4}-\d{2}-\d{2}$' or trim(coalesce(e ->> 'title', '')) = '') then
    raise exception 'กำหนดงานไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  -- หัวหน้าหลายเครื่องส่งพร้อมกัน — เข้าทีละเครื่อง
  update public.team_task_cfg set plan_at = now() where id = 1;
  begin
    if exists (select 1 from jsonb_array_elements(p_rows) e where (e ->> 'due')::date not between t - 100 and t + 200) then raise exception 'range'; end if;
    delete from public.team_task_due where true;
    insert into public.team_task_due (key, due, title, sort)
    select distinct on (e ->> 'key') e ->> 'key', (e ->> 'due')::date, left(trim(e ->> 'title'), 120), i
    from jsonb_array_elements(p_rows) with ordinality x(e, i) order by e ->> 'key', i;
    get diagnostics n = row_count;
  exception when others then
    raise exception 'กำหนดงานไม่ถูกต้อง' using errcode = 'P0001';
  end;
  return n;
end $$;

revoke all on all functions in schema team_private from public;
revoke execute on function public.team_task_get(), public.team_task_set(jsonb), public.team_task_plan_set(jsonb) from public, anon;
grant execute on function public.team_task_get(), public.team_task_set(jsonb), public.team_task_plan_set(jsonb) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
--  ถาม "วันนี้มี OT ไหม" หลังเลิกกะ (team_v20_ot_ask) — ตั้งในหน้า public/team/remind/ (หัวหน้า · ot_after นาที · 0 = ไม่ถาม)
--   • น้องที่ไม่มี OT มักไม่เข้ามากด "ไม่มี" เลยไม่ได้แต้มตอบ OT (skill/pts.js) — มือถือเด้งถามหลังเลิกกะแทน
--   • ถึงทุกคนในกะที่มีบัญชีผูกชื่อในตารางกะ + เปิดรับเตือนแล้ว · ข้ามคนที่ตอบแล้ว (สมุดกะ otans-<วัน>-<ชื่อ>)
--     หรือมีชั่วโมง OT ในตารางกะแล้ว (ot "<วัน>|<ชื่อ>") · คนละครั้งต่อวัน · อยู่สองกะ = ถามหลังกะที่เลิกทีหลัง
--   • แตะเตือน: พนักงาน → หน้าวันนี้ กางฟอร์ม OT (#ot · กด "ไม่มี" ทีเดียวจบ) · หัวหน้า / หัวหน้ากะ → สมุดกะ แผ่น OT
--   • ข้อความไม่มีชื่อคน · หัวหน้ายังไม่บันทึกตั้งค่าเตือนปิดกะ = ไม่ถาม (เหมือนเรื่องอื่นในหน้านั้น)
--   • ช่อง ot_after กับเรื่อง 'ot' ในคิว เพิ่มไว้ในส่วนเตือนปิดกะ (team_v11_remind) ด้านบน
-- ════════════════════════════════════════════════════════════════════════════

/** ตอบ OT ของวันนั้นแล้วไหม — แบบเดียวกับแถว OT ในหน้าวันนี้ (team-home.js otOf · team-quick.js) */
create or replace function team_private.ot_answered(p_day date, p_emp text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_kv k
      where k.k = 'roster/shiftLog/' || to_char(p_day, 'YYYY-MM') and jsonb_typeof(k.v) = 'object'
        and k.v -> ('otans-' || to_char(p_day, 'YYYY-MM-DD') || '-' || p_emp) ->> 'kind' = 'otans')
    or exists (select 1 from public.team_kv k
      where k.k = 'roster/ot/' || to_char(p_day, 'YYYY-MM') and jsonb_typeof(k.v) = 'object'
        and coalesce(k.v ->> (to_char(p_day, 'YYYY-MM-DD') || '|' || p_emp), '') ~ '^\s*[0-9]*\.?[0-9]+\s*$'
        and (k.v ->> (to_char(p_day, 'YYYY-MM-DD') || '|' || p_emp))::numeric > 0)
$$;

/** เข้าคิวถาม OT ของกะที่เลิกไปแล้ว ot_after นาที (ช่วง 3 ชม. — ตัวจับเวลาหยุดนานก็ไม่ถามดึก) · team_private.tick เรียกทุก 5 นาที */
create or replace function team_private.ot_tick(p_now timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare t date := team_private.bkk(p_now); aft integer; r public.team_plan; u record; n integer := 0;
begin
  select c.ot_after into aft from public.team_remind_cfg c where c.id = 1;
  if not found or coalesce(aft, 0) <= 0 then return 0; end if;
  for r in select * from public.team_plan p
            where p.day between t - 1 and t and cardinality(p.emps) > 0
              and p_now >= p.end_at + make_interval(mins => aft) and p_now < p.end_at + make_interval(mins => aft) + interval '3 hours'
            order by p.end_at loop
    for u in select m.user_id, m.role, m.emp from public.team_members m
              where m.active and m.emp = any (r.emps)
                and not exists (select 1 from public.team_plan x where x.day = r.day and x.end_at > r.end_at and m.emp = any (x.emps)) loop
      continue when team_private.ot_answered(r.day, u.emp);
      if team_private.notify(u.user_id, 'ot', '⏱ วันนี้มี OT ไหม',
          'เลิก' || r.name || ' ' || team_private.hm(r.end_at) || ' แล้ว · ไม่มีก็กด "ไม่มี" ทีเดียวจบ — แตะเพื่อตอบ',
          case when u.role = 'staff' then './#ot' else 'shiftlog/#ot' end, 'ot|' || r.day) then
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

revoke all on all functions in schema team_private from public;

-- ════════════════════════════════════════════════════════════════════════════
--  ประกาศทีม (team_v22_announce) — หน้า public/team/announce/ (หัวหน้าส่ง) + การ์ดในหน้าวันนี้ (น้อง / หัวหน้ากะ กดรับทราบ)
--   • หัวหน้าเท่านั้นที่ส่ง / ถอน / เตือนซ้ำ / ดูว่าใครอ่านแล้ว · ข้อความไม่เกิน 300 ตัว + รูปได้ 1 ใบ
--   • รายชื่อผู้รับคิดตอนส่งแล้วคงที่ (team_ann_to) ตารางกะ / สมาชิกเปลี่ยนทีหลัง จำนวนไม่ขยับ
--     ทุกคน = หัวหน้ากะ + พนักงานที่ใช้งานอยู่และผูกชื่อในตารางกะ · กะเดียว = คนในชื่อที่เครื่องหัวหน้าส่งมา (คิดจากตารางกะ announce.js spans)
--     หัวหน้า / คนดูอย่างเดียว / บัญชีกลาง (หัวหน้ากะที่ไม่ผูกชื่อ) ไม่นับ
--   • บัญชีกลางเห็นประกาศได้ แต่กดรับทราบไม่ได้ (ไม่รู้ว่าใครอ่าน) · คนนอกรายชื่ออ่านไม่ได้ทั้งข้อความและรูป
--   • แสดงถึงวันที่ until_day ตามวันไทย แล้วหายเอง · ถอน = หายทันที + เตือนที่ยังไม่ได้ส่งถูกยกเลิก
--   • เตือนมือถือ: คิว / ตัวส่งชุดเดียวกับเตือนปิดกะ (kind 'ann') ข้อความกลาง ๆ เสมอ ไม่มีเนื้อประกาศ / ชื่อคน (คนอื่นเห็นจอล็อกได้)
--     เตือนซ้ำเฉพาะคนที่ยังไม่อ่าน · ห่างจากครั้งก่อน 30 นาที · ไม่เกิน 5 ครั้งต่อประกาศ
--   • รูปอยู่ใน Storage bucket 'announce' (ส่วนตัว · ดูผ่าน signed URL) ที่ <id ประกาศ>/<ไฟล์>.jpg — ส่งรูปขึ้นก่อน แล้วค่อยส่งประกาศ
--   • กดรับทราบไม่ได้แต้ม · ไม่อยู่ในไฟล์สำรองทุกคืน (team_backup)
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.team_ann (
  id        uuid primary key,                                              -- เครื่องหัวหน้าสร้าง ส่งซ้ำได้ไม่เบิ้ล
  body      text not null check (char_length(body) between 1 and 300),
  aud       text not null check (aud in ('all', 'morning', 'evening')),    -- รหัสกะเดียวกับตารางกะ
  aud_name  text not null default '' check (char_length(aud_name) <= 40),  -- ชื่อกะตอนส่ง เช่น "กะเช้า" (ทุกคน = ว่าง)
  until_day date not null,                                                 -- วันสุดท้ายที่ยังแสดง (วันไทย)
  pic       text not null default '' check (pic = '' or pic ~ '^[a-z0-9]{6,16}\.jpg$'),
  at        timestamptz not null default now(),
  by        text not null default '',
  uid       uuid,
  off_at    timestamptz,                                                   -- ถอนแล้ว
  remind_n  smallint not null default 0,
  remind_at timestamptz
);
create index if not exists team_ann_at on public.team_ann (at desc);

-- ผู้รับของแต่ละประกาศ (คงที่ตั้งแต่ตอนส่ง) — ไม่ผูกกับ auth.users ลบบัญชีแล้วจำนวนไม่ขยับ
create table if not exists public.team_ann_to (
  ann     uuid not null references public.team_ann (id) on delete cascade,
  user_id uuid not null,
  name    text not null default '',
  emp     text not null default '',
  read_at timestamptz,
  primary key (ann, user_id)
);
create index if not exists team_ann_to_user on public.team_ann_to (user_id);

alter table public.team_ann enable row level security;
alter table public.team_ann_to enable row level security;
-- อ่าน / เขียนผ่านฟังก์ชันด้านล่างเท่านั้น
revoke all on public.team_ann, public.team_ann_to from anon, authenticated;

/** เข้าคิวเตือนคนที่ยังไม่อ่าน (เฉพาะคนที่เปิดรับเตือน) แล้วปลุกตัวส่งครั้งเดียว · คืนจำนวนคนที่เข้าคิว */
create or replace function team_private.ann_push(p_id uuid, p_tag text) returns integer
language plpgsql security definer set search_path = '' as $$
declare u record; n integer := 0;
begin
  perform set_config('team.no_kick', '1', true);
  for u in select t.user_id from public.team_ann_to t where t.ann = p_id and t.read_at is null loop
    if team_private.notify(u.user_id, 'ann', '📢 มีประกาศใหม่จากหัวหน้า', 'แตะเพื่ออ่าน', './#ann', p_tag) then n := n + 1; end if;
  end loop;
  perform set_config('team.no_kick', '', true);
  if n > 0 then perform team_private.push_kick(); end if;
  return n;
end $$;

/** ประกาศ 1 เรื่องที่หัวหน้าเห็น — พร้อมว่าใครอ่านแล้ว / ใครเปิดรับเตือน · wait = อีกกี่วินาทีจึงเตือนซ้ำได้ */
create or replace function team_private.ann_head(r public.team_ann) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'body', r.body, 'aud', r.aud, 'aud_name', r.aud_name, 'until', r.until_day, 'pic', r.pic,
    'at', r.at, 'by', r.by, 'off_at', r.off_at, 'remind_n', r.remind_n, 'remind_at', r.remind_at,
    'live', r.off_at is null and r.until_day >= team_private.bkk(now()),
    'wait', greatest(0, ceil(extract(epoch from coalesce(r.remind_at, r.at) + interval '30 minutes' - now())))::integer,
    'to', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'emp', t.emp, 'read_at', t.read_at,
        'push', exists (select 1 from public.team_push_subs s join public.team_members m on m.user_id = s.user_id and m.active
                         where s.user_id = t.user_id)) order by t.read_at is not null, t.name collate "C", t.emp collate "C")
      from public.team_ann_to t where t.ann = r.id), '[]'::jsonb))
$$;

-- ส่งประกาศ p = {id, body, aud: all|morning|evening, aud_name, emps: [ชื่อในตารางกะ] (กะเดียว), days: 1|2|7, pic: '<ไฟล์>.jpg' | ''}
-- ส่ง id เดิมซ้ำ (เน็ตหลุดตอนรอคำตอบ) = ได้ของเดิมคืน ไม่เบิ้ล ไม่เตือนซ้ำ · คืน {ann, push: เด้งกี่คน}
create or replace function public.team_ann_send(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.team_need_head(); r public.team_ann; v_id uuid; v_body text; v_aud text; v_name text; v_pic text;
  v_until date; v_emps text[]; n integer;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'รหัสประกาศไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  v_id := (p ->> 'id')::uuid;
  v_body := btrim(regexp_replace(replace(coalesce(p ->> 'body', ''), E'\r', ''), '\n{3,}', E'\n\n', 'g'), E' \n\t');
  if v_body = '' then raise exception 'พิมพ์ข้อความก่อน' using errcode = 'P0001'; end if;
  if char_length(v_body) > 300 then raise exception 'ข้อความยาวเกิน 300 ตัว' using errcode = 'P0001'; end if;
  v_aud := p ->> 'aud';
  if v_aud is null or v_aud not in ('all', 'morning', 'evening') then raise exception 'เลือกว่าส่งถึงใคร' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'days', '') not in ('1', '2', '7') then raise exception 'เลือกว่าแสดงถึงวันไหน' using errcode = 'P0001'; end if;
  v_until := team_private.bkk(now()) + (p ->> 'days')::integer - 1;
  v_name := case when v_aud = 'all' then '' else left(btrim(coalesce(p ->> 'aud_name', '')), 40) end;
  v_pic := coalesce(p ->> 'pic', '');
  if v_pic <> '' and v_pic !~ '^[a-z0-9]{6,16}\.jpg$' then raise exception 'ชื่อไฟล์รูปไม่ถูกต้อง' using errcode = 'P0001'; end if;

  select * into r from public.team_ann where id = v_id;
  if found then
    if r.uid is distinct from auth.uid() or r.body <> v_body or r.aud <> v_aud or r.pic <> v_pic or r.until_day <> v_until then
      raise exception 'ประกาศนี้ส่งไปแล้ว — โหลดหน้าใหม่' using errcode = 'P0001';
    end if;
    return jsonb_build_object('ann', team_private.ann_head(r), 'push', 0);
  end if;
  if v_pic <> '' and not exists (select 1 from storage.objects o where o.bucket_id = 'announce' and o.name = v_id::text || '/' || v_pic) then
    raise exception 'รูปยังขึ้นไม่ครบ ลองส่งใหม่' using errcode = 'P0001';
  end if;
  if v_aud <> 'all' then
    select coalesce(array_agg(distinct x), '{}') into v_emps
      from jsonb_array_elements_text(case when jsonb_typeof(p -> 'emps') = 'array' then p -> 'emps' else '[]'::jsonb end) x where coalesce(x, '') <> '';
  end if;

  insert into public.team_ann (id, body, aud, aud_name, until_day, pic, by, uid)
    values (v_id, v_body, v_aud, v_name, v_until, v_pic, who, auth.uid()) on conflict (id) do nothing returning * into r;
  if not found then raise exception 'ประกาศนี้ส่งไปแล้ว — โหลดหน้าใหม่' using errcode = 'P0001'; end if;   -- สองคำขอเข้ามาพร้อมกัน
  insert into public.team_ann_to (ann, user_id, name, emp)
    select r.id, m.user_id, coalesce(nullif(m.name, ''), m.emp), m.emp from public.team_members m
     where m.active and m.role in ('lead', 'staff') and coalesce(m.emp, '') <> '' and (v_aud = 'all' or m.emp = any (v_emps));
  get diagnostics n = row_count;
  if n = 0 then
    raise exception '%', case when v_aud = 'all' then 'ยังไม่มีใครในทีมให้ส่งถึง' else 'กะนี้ยังไม่มีใครมีบัญชี — ส่งถึงทุกคนแทน' end using errcode = 'P0001';
  end if;
  n := team_private.ann_push(r.id, 'ann|' || r.id);
  return jsonb_build_object('ann', team_private.ann_head(r), 'push', n);
end $$;

-- ประกาศที่ยังแสดงอยู่ของคนที่ล็อกอิน — อยู่ในรายชื่อ หรือเป็นบัญชีกลาง (can = false กดรับทราบไม่ได้) · ยังไม่อ่านก่อน ใหม่ก่อน
create or replace function public.team_ann_mine() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'aud', a.aud, 'aud_name', a.aud_name, 'until', a.until_day, 'pic', a.pic,
      'at', a.at, 'can', t.user_id is not null, 'read_at', t.read_at) order by t.read_at is not null, a.at desc), '[]'::jsonb)
    from public.team_members m
    join public.team_ann a on a.off_at is null and a.until_day >= team_private.bkk(now())
    left join public.team_ann_to t on t.ann = a.id and t.user_id = m.user_id
   where m.user_id = (select auth.uid()) and m.active
     and (t.user_id is not null or (m.role = 'lead' and coalesce(m.emp, '') = ''))
$$;

-- กดรับทราบ — ของตัวเองเท่านั้น (ชื่อจากบัญชีที่ล็อกอิน) · กดซ้ำได้เวลาเดิม · คืนเวลาที่อ่าน
create or replace function public.team_ann_ack(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare m public.team_members; r public.team_ann; t public.team_ann_to;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  select * into t from public.team_ann_to where ann = p_id and user_id = m.user_id;
  if not found then
    raise exception '%', case when m.role = 'lead' and coalesce(m.emp, '') = '' then 'บัญชีกลางกดรับทราบไม่ได้ — เข้าด้วยบัญชีของตัวเอง'
      else 'ประกาศนี้ไม่ได้ส่งถึงคุณ' end using errcode = 'P0001';
  end if;
  select * into r from public.team_ann where id = p_id;
  if r.off_at is not null then raise exception 'หัวหน้าถอนประกาศนี้แล้ว' using errcode = 'P0001'; end if;
  update public.team_ann_to set read_at = now() where ann = p_id and user_id = m.user_id and read_at is null returning * into t;
  if not found then select * into t from public.team_ann_to where ann = p_id and user_id = m.user_id; end if;
  return t.read_at;
end $$;

-- ประกาศทั้งหมด ใหม่ก่อน (หัวหน้า) · p_before = เก่ากว่าเวลานี้ (โหลดเพิ่ม) · ทีละไม่เกิน 50
create or replace function public.team_ann_list(p_before timestamptz, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.team_need_head();
  return coalesce((select jsonb_agg(team_private.ann_head(a) order by a.at desc) from (
    select * from public.team_ann where p_before is null or at < p_before
     order by at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) a), '[]'::jsonb);
end $$;

-- เตือนคนที่ยังไม่อ่านอีกครั้ง (หัวหน้า) · คืน {ann, push: เด้งกี่คน, tell: ยังไม่อ่านและไม่ได้เปิดรับเตือน กี่คน}
-- ไม่มีใครรับเตือนได้ = ไม่นับครั้ง
create or replace function public.team_ann_remind(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.team_ann; v_left integer; v_can integer; n integer := 0; w interval;
begin
  perform public.team_need_head();
  select * into r from public.team_ann where id = p_id for update;
  if not found then raise exception 'ไม่พบประกาศนี้' using errcode = 'P0001'; end if;
  if r.off_at is not null then raise exception 'ถอนประกาศนี้ไปแล้ว' using errcode = 'P0001'; end if;
  if r.until_day < team_private.bkk(now()) then raise exception 'ประกาศนี้หมดเวลาแล้ว' using errcode = 'P0001'; end if;
  select count(*), count(*) filter (where exists (select 1 from public.team_push_subs s join public.team_members m on m.user_id = s.user_id and m.active
      where s.user_id = t.user_id)) into v_left, v_can
    from public.team_ann_to t where t.ann = p_id and t.read_at is null;
  if v_can > 0 then
    if r.remind_n >= 5 then raise exception 'เตือนครบ 5 ครั้งแล้ว — ที่เหลือบอกเองดีกว่า' using errcode = 'P0001'; end if;
    w := coalesce(r.remind_at, r.at) + interval '30 minutes' - now();
    if w > interval '0' then
      raise exception 'เพิ่งเตือนไป รออีก % นาที', ceil(extract(epoch from w) / 60)::integer using errcode = 'P0001';
    end if;
    n := team_private.ann_push(p_id, 'ann|' || p_id || '|' || (r.remind_n + 1));
    update public.team_ann set remind_n = remind_n + 1, remind_at = now() where id = p_id returning * into r;
  end if;
  return jsonb_build_object('ann', team_private.ann_head(r), 'push', n, 'tell', v_left - n);
end $$;

-- ถอนประกาศ (หัวหน้า) — หายจากหน้าของทุกคนทันที · เตือนที่ยังค้างในคิวไม่ส่งแล้ว · ถอนซ้ำได้
create or replace function public.team_ann_off(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.team_ann;
begin
  perform public.team_need_head();
  update public.team_ann set off_at = coalesce(off_at, now()) where id = p_id returning * into r;
  if not found then raise exception 'ไม่พบประกาศนี้' using errcode = 'P0001'; end if;
  delete from public.team_push_outbox where kind = 'ann' and sent_at is null and tag like 'ann|' || p_id || '%';
  return team_private.ann_head(r);
end $$;

-- ── รูป (สิทธิ์ของ storage.objects) ─────────────────────────────────────────────
-- ดูได้: หัวหน้า · คนที่เห็นประกาศนั้นอยู่ (อยู่ในรายชื่อ / บัญชีกลาง · ยังไม่หมดเวลา · ยังไม่ถอน)
create or replace function public.team_ann_pic_see(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members m where m.user_id = auth.uid() and m.active and (m.role = 'head'
    or exists (select 1 from public.team_ann a where a.id = public.pickup_path_id(p_name) and a.pic = split_part(p_name, '/', 2)
        and a.off_at is null and a.until_day >= team_private.bkk(now())
        and ((m.role = 'lead' and coalesce(m.emp, '') = '')
          or exists (select 1 from public.team_ann_to t where t.ann = a.id and t.user_id = m.user_id)))))
$$;
-- ส่งขึ้นได้: หัวหน้า ก่อนส่งประกาศ (ส่งแล้วเปลี่ยนรูปไม่ได้)
create or replace function public.team_ann_pic_add(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role() = 'head' and split_part(p_name, '/', 2) ~ '^[a-z0-9]{6,16}\.jpg$'
    and public.pickup_path_id(p_name) is not null
    and not exists (select 1 from public.team_ann a where a.id = public.pickup_path_id(p_name)), false)
$$;
-- ลบได้: หัวหน้า — รูปของประกาศที่ถอนแล้ว หรือที่ยังไม่ได้ส่ง
create or replace function public.team_ann_pic_drop(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role() = 'head' and public.pickup_path_id(p_name) is not null
    and not exists (select 1 from public.team_ann a where a.id = public.pickup_path_id(p_name) and a.off_at is null), false)
$$;

revoke all on all functions in schema team_private from public;
revoke execute on function public.team_ann_send(jsonb), public.team_ann_mine(), public.team_ann_ack(uuid), public.team_ann_list(timestamptz, integer),
  public.team_ann_remind(uuid), public.team_ann_off(uuid), public.team_ann_pic_see(text), public.team_ann_pic_add(text), public.team_ann_pic_drop(text)
  from public, anon;
grant execute on function public.team_ann_send(jsonb), public.team_ann_mine(), public.team_ann_ack(uuid), public.team_ann_list(timestamptz, integer),
  public.team_ann_remind(uuid), public.team_ann_off(uuid), public.team_ann_pic_see(text), public.team_ann_pic_add(text), public.team_ann_pic_drop(text)
  to authenticated;

-- bucket ส่วนตัว + สิทธิ์ไฟล์ (ฐานทดสอบที่ไม่มี Storage ข้ามส่วนนี้) · ไม่มีสิทธิ์แก้ / ทับไฟล์
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('announce', 'announce', false, 1048576, array['image/jpeg'])
    on conflict (id) do nothing;
  execute 'drop policy if exists announce_read on storage.objects';
  execute $q$create policy announce_read on storage.objects for select to authenticated
    using (bucket_id = 'announce' and public.team_ann_pic_see(name))$q$;
  execute 'drop policy if exists announce_add on storage.objects';
  execute $q$create policy announce_add on storage.objects for insert to authenticated
    with check (bucket_id = 'announce' and public.team_ann_pic_add(name))$q$;
  execute 'drop policy if exists announce_drop on storage.objects';
  execute $q$create policy announce_drop on storage.objects for delete to authenticated
    using (bucket_id = 'announce' and public.team_ann_pic_drop(name))$q$;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
--  ยิงตรวจสินค้า (team_v25_scan) — หน้า public/team/scan/
--   • ก่อนปิดกล่อง ยิงใบปะหน้ากับของ ให้ตรงกันก่อนส่งขึ้นรถ · 1 ใบ = 1 กล่อง = 1 แถวใน scan_label
--     รอบแรกใช้ KEX เจ้าเดียว · ตารางเผื่อ Best / Business Idea / รถบริษัท / แยกช่องไว้แล้ว (code ซ้ำได้ · boxes · truck · x.slot)
--   • ไฟล์ออเดอร์ทีม Outbound โหลดเอง — ไม่มีชื่อ เบอร์ ที่อยู่ลูกค้า (หน้าเว็บตัดทิ้งก่อนส่ง ฐานไม่มีช่องเก็บ)
--     โหลดซ้ำได้: ใบที่ไม่มีในไฟล์ไม่ถูกลบ · ใบที่ตรวจแล้วไม่ถูกล้าง (ของในใบเปลี่ยน = chg รอหัวหน้าตัดสิน)
--   • ทุกครั้งที่ยิง = 1 เหตุการณ์ใน scan_ev (เพิ่มอย่างเดียว ไม่แก้ ไม่ลบ) รหัสสร้างจากเครื่องที่ยิง ส่งซ้ำได้ไม่นับเบิ้ล
--     เหตุการณ์ที่ใช้ไม่ได้ (ใบถูกยกเลิก / เครื่องอื่นตรวจจบแล้ว) เก็บไว้พร้อมเหตุผลในช่อง no ไม่ขวางตัวถัดไป
--   • สถานะของใบ (scan_label) ฐานเป็นคนคิดจากเหตุการณ์ · กติกาเดียวกับ ScanCore.apply ในหน้าเว็บ (เทสต์เทียบสองทาง)
--   • scan_state แถวเดียว: rev ขึ้นทุกครั้งที่มีอะไรเปลี่ยน — ทุกเครื่องฟัง Realtime แถวนี้แถวเดียว แล้วขอเฉพาะที่เปลี่ยนหลัง rev ที่มี
--     การบวก rev ล็อกแถวนี้ไว้จนจบคำสั่ง = ทุกเครื่องเข้าคิวทีละคำสั่ง ไม่มีใครข้าม rev ของใคร
--   • อ่านได้ทุกสิทธิ์ในทีม · ยิง / โหลดไฟล์: หัวหน้า หัวหน้ากะ พนักงาน · ยกเลิก / เลื่อน / คืนใบ / ตรวจใหม่ / จับคู่บาร์โค้ด:
--     หัวหน้า หัวหน้ากะ · ตั้งค่า: หัวหน้า
--   • 3PL อัปไฟล์เองผ่านลิงก์ได้ (team_v26_scan_send · หน้า scan/send.html) เข้า scan_inbox รอทีมเรากดรับ ไม่แตะใบเอง
--   • โลจิสแจ้งยกเลิก / เลื่อนเองผ่านอีกลิงก์ (team_v28_scan_tell · หน้า scan/tell.html) หยุดใบทันที เลขที่ยังไม่เข้าระบบจำไว้ใน scan_note
--   • ดักไฟล์โลจิส (team_v29_scan_guard): จำเลขงาน (con) ไว้จับออเดอร์ที่ตกหล่นข้ามไฟล์ · ออเดอร์ที่เคยส่งแล้วกลับมาในใบใหม่ = หยุดไว้ (re) รอหัวหน้าเลือก · มาหลังตัดรอบกี่นาที (late_min)
--   • ใบหยิบของ (team_v30_scan_pick · แท็บหยิบของ): ออกใบหยิบแล้วจำไว้ที่ใบ (scan_label.pk) ว่าหยิบอะไรไปแล้วกี่ชิ้น งานที่มาเพิ่มจึงขึ้นเฉพาะส่วนที่ต้องหยิบเพิ่ม · ใบหยิบแต่ละใบเก็บใน scan_pick
--   • สมุดกะ / ส่งผิด / หน้าวันนี้ อ่านยอดรายวันกับที่เครื่องยิงจับได้ผ่าน scan_day (team_v27_scan_day · หน้า public/team/team-scan.js)
--   • หน้าออเดอร์ / วางไฟล์ ใช้ร่วมกันคลังกับโลจิส (team_v32_orders · ord_*): ใบที่ข้อมูลยังไม่ครบ ข้อมูลไว้พิมพ์ใบ PDF ใบปะหน้า Best และจดว่าพิมพ์แล้ว
--   • ขอคลิป (team_v33_scan_clip · scan_clip_*): คลิปแพ็กของอยู่ในคอมโต๊ะ ใบที่มีคนขอเท่านั้นที่คอมนั้นส่งขึ้นที่เก็บส่วนตัว 'clip' เปิดได้ 7 วันแล้วลบ
--   • รายชื่อสินค้า (team_v34_items · scan_item.st = 'ok'): หัวหน้าวางไฟล์จาก ERP หรือกดเพิ่มทีละตัว ชื่อในนี้ชนะชื่อในไฟล์งานเสมอ · เปิดกันรหัสแล้ว (conf.guard) หน้าวางไฟล์แยกออเดอร์ที่มีรหัสนอกรายการไว้ให้หัวหน้ากดเพิ่ม · ไม่เก็บสต๊อก ราคา น้ำหนัก (อยู่ใน ERP) · โลจิสเพิ่มสินค้าเองไม่ได้
--   • รูปสินค้าบนจอยิง (team_v41_pics · scan_pic): หัวหน้า / หัวหน้ากะใส่ที่หน้าสินค้า รูปเดียวใช้ได้หลายรหัส · เครื่องยิงโหลดครั้งเดียวแล้วเก็บไว้ในเครื่อง ไม่มีเน็ตก็ขึ้น · มีไว้ให้คนดู ถูกหรือผิดยังตัดสินจากบาร์โค้ด
--   • ไฟล์ส่ง Inventory (team_v38_order_inv · ord_inv): ออเดอร์ที่แพ็กครบแล้วเข้าไฟล์ครั้งเดียว ของที่เปลี่ยนทีหลังเป็นแถวแก้ · หัวหน้าให้ผ่านโดยไม่ยิงได้ (เหตุการณ์ pass)
--   • ลิงก์เช็กสถานะให้เซล / แอดมิน (team_v42_see · scan_see · หน้า orders/check.html): วางเลขแล้วเห็นแค่สถานะของเลขนั้น ไม่มีข้อมูลลูกค้า
--   • หยิบของ (หน้า team/pick · scan_pick_do + ord_mark): ออกใบหยิบ แล้วยิงเลขใบหยิบที่จุดพิมพ์ ใบปะหน้าของใบนั้นออกมาเอง · โลจิสที่มีเมนู pick ออกใบได้ด้วย (team_v43_pick) ไม่ได้เปิดให้ก็ไม่ติดขัด คลังออกเองได้
--   • กลยุทธ์หยิบของ (team_v47_strat · scan_state.conf.strat = {rev, at, l: [กลยุทธ์]}): ตัวกรองที่หัวหน้าตั้งไว้ว่ากล่องแบบไหนอยู่กองไหน หน้าเว็บเป็นคนคิดว่ากล่องไหนเข้าอันไหน ฐานเก็บให้อย่างเดียว · ยังไม่เคยตั้ง = หน้าเว็บใช้ชุดเริ่มต้น · ใบหยิบชนิด mix = หยิบทั้งกล่องในใบเดียว
--   • เก็บ 90 วัน (ตั้งได้ 30–180) ลบเองวันละครั้งตอนโหลดไฟล์ · อยู่ในไฟล์สำรองทุกคืน (scan_rows) กู้ที่หน้าตั้งค่า (scan_restore)
--   • ผลของแอป (team_v46_proof · scan_proof · หน้า KPI ทีม): หยุดของผิดไว้กี่ออเดอร์ ยิงจริงกี่ % ทันรถไหม · ยอดรายวันเก็บไว้ใน scan_sum ก่อนใบถูกลบ ดูเดือนเก่าได้ตลอด
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.scan_state (
  id        boolean primary key default true check (id),
  rev       bigint not null default 0,
  conf      jsonb not null default '{}'::jsonb check (jsonb_typeof(conf) = 'object'),   -- {trucks:{KEX:'13:00'}, cartons:['S',…], keep:90}
  prune_day date
);
insert into public.scan_state (id) values (true) on conflict (id) do nothing;

create table if not exists public.scan_item (
  sku  text primary key check (length(sku) between 1 and 60),
  name text not null default '' check (length(name) <= 160),
  rev  bigint not null
);

create table if not exists public.scan_label (
  id      text primary key check (length(id) between 1 and 60),       -- KEX / Best = Tracking · เจ้าที่ใช้เลขเดียวหลายกล่อง = เลข#กล่อง
  code    text not null check (length(code) between 1 and 60),        -- เลขที่อยู่ในบาร์โค้ดของใบ
  so      text not null default '' check (length(so) <= 60),
  car     text not null check (length(car) between 1 and 40),
  lab     text not null default '' check (length(lab) <= 40),         -- 'กล่อง 1/2'
  truck   text not null default '' check (length(truck) <= 60),
  day     date not null,                                              -- วันที่ส่ง
  items   jsonb not null check (jsonb_typeof(items) = 'array'),       -- [{s: รหัส, q: จำนวน}] เรียงตามรหัส
  got     jsonb not null default '{}'::jsonb,                         -- {รหัส: ยิงแล้ว}
  multi   boolean not null default false,                             -- ใบเดียวหลายกล่อง
  boxes   jsonb,                                                      -- ของแต่ละกล่อง (เฉพาะ multi)
  st      text not null default 'wait' check (st in ('wait', 'hold', 'done', 'cancel', 'post')),
  open    text,                                                       -- เครื่องที่ถืออยู่
  open_by text not null default '',
  at      timestamptz,                                                -- ตรวจครบเมื่อ
  sn      text not null default '',                                   -- ที่เครื่องไหน
  who     text not null default '',                                   -- บัญชีไหน (ดูย้อนหลังรายใบ ไม่เอาไปจัดอันดับ)
  why     text not null default '' check (length(why) <= 60),         -- พักไว้เพราะ
  to_day  date,                                                       -- เลื่อนไปวันที่
  note    text not null default '' check (length(note) <= 200),
  carton  text not null default '' check (length(carton) <= 10),
  src     text not null default '' check (src in ('', 'file', 'hand')),  -- ยกเลิก / เลื่อนมาจากไหน (hand = ไฟล์คืนให้เองไม่ได้)
  pull    boolean not null default false,                             -- ต้องดึงกล่องออก
  chg     jsonb,                                                      -- ของในใบเปลี่ยนหลังตรวจแล้ว: รายการใหม่ รอหัวหน้าตัดสิน
  chg_no  jsonb,                                                      -- รายการใหม่ที่หัวหน้าบอกแล้วว่าใช้ของเดิม
  rev     bigint not null,
  up_at   timestamptz not null default now(),
  con     text not null default '' check (length(con) <= 60),         -- เลขงานในไฟล์ 3PL (Consign) 4 ตัวท้ายวิ่งต่อกัน 1 เลข = 1 ออเดอร์
  in_at   timestamptz not null default now(),                         -- เข้าระบบครั้งแรกเมื่อ (ไฟล์จากลิงก์ = เวลาที่เขากดส่ง ไม่ใช่เวลาที่เรากดรับ)
  late_min integer,                                                   -- มาหลังตัดรอบกี่นาที ตามเวลาตัดรอบของตอนนั้น
  re      jsonb                                                       -- หยุดไว้เพราะออเดอร์ซ้ำกับใบเดิม {l: ใบเดิม, c: เลข, st, at, same} · ว่าง = ไม่มี / ตัดสินแล้ว
);
alter table public.scan_label add column if not exists con text not null default '' check (length(con) <= 60);
alter table public.scan_label add column if not exists in_at timestamptz not null default now();
alter table public.scan_label add column if not exists late_min integer;
alter table public.scan_label add column if not exists re jsonb;
create index if not exists scan_label_con on public.scan_label (left(con, -4)) where con <> '';
create index if not exists scan_label_code on public.scan_label (code);
create index if not exists scan_label_so on public.scan_label (so);
create index if not exists scan_label_rev on public.scan_label (rev);
create index if not exists scan_label_up on public.scan_label (up_at);

create table if not exists public.scan_ev (
  id    uuid primary key,                                             -- เครื่องที่ยิงสร้างเอง
  seq   bigint generated always as identity,
  label text references public.scan_label (id) on delete cascade,
  k     text not null check (length(k) <= 12),
  s     text check (length(s) <= 60),                                 -- รหัสสินค้า / เลขที่ยิงได้
  n     integer,
  x     jsonb,
  st    text not null default '' check (length(st) <= 40),
  sn    text not null default '' check (length(sn) <= 30),
  by    text not null default '',
  t     timestamptz not null,                                         -- เวลาในเครื่องตอนยิง
  at    timestamptz not null default now(),                           -- ถึงฐานเมื่อ
  no    text                                                          -- ไม่ถูกนับเพราะ (ว่าง = นับ)
);
create index if not exists scan_ev_label on public.scan_ev (label, seq);
create index if not exists scan_ev_loose on public.scan_ev (at) where label is null;

create table if not exists public.scan_bar (
  code  text primary key check (length(code) between 1 and 60),
  kind  text not null default 'item' check (kind in ('item', 'label')),  -- label = หน้าตาเหมือนใบแต่ไม่มีในไฟล์
  sku   text references public.scan_item (sku),                          -- ว่าง = รอหัวหน้าจับคู่
  skip  boolean not null default false,                                  -- ไม่ใช่ของเรา / จบเรื่องแล้ว
  n     integer not null default 1,
  label text not null default '',
  sn    text not null default '',
  by    text not null default '',
  at    timestamptz not null default now(),
  rev   bigint not null
);
create index if not exists scan_bar_sku on public.scan_bar (sku);

-- ลิงก์ให้ 3PL อัปไฟล์เอง (team_v26_scan_send) — แถวเดียว เก็บแค่ค่าแฮชของรหัสในลิงก์ · ไม่มีแถว = ปิดอยู่
create table if not exists public.scan_link (
  id      boolean primary key default true check (id),
  hash    text not null,
  at      timestamptz not null default now(),
  by      text not null default '',
  used_at timestamptz
);
-- ไฟล์ที่ 3PL ส่งเข้ามา รอทีมเรากดรับ — ยังไม่แตะใบใด ๆ · กดรับ = scan_load ด้วย id เดียวกัน (มีใน scan_file = รับแล้ว)
create table if not exists public.scan_inbox (
  id   uuid primary key,
  at   timestamptz not null default now(),
  who  text not null default '' check (length(who) <= 40),            -- ชื่อคนส่งที่พิมพ์เอง
  name text not null default '' check (length(name) <= 120),
  n    integer not null,                                              -- กี่ใบ
  p    jsonb not null                                                 -- {labels, names, warn} คัดเฉพาะช่องที่รู้จัก ไม่มีข้อมูลลูกค้า
);
create index if not exists scan_inbox_at on public.scan_inbox (at desc);
-- ลิงก์ให้โลจิสแจ้งยกเลิก / เลื่อน (team_v28_scan_tell) — แยกจากลิงก์อัปไฟล์ ปิดคนละที่
create table if not exists public.scan_tell_key (
  id      boolean primary key default true check (id),
  hash    text not null,
  at      timestamptz not null default now(),
  by      text not null default '',
  used_at timestamptz
);
-- เรื่องที่แจ้ง 1 เลข = 1 แถว · bid = กดแจ้งครั้งเดียวกัน · เก็บ 30 วัน
create table if not exists public.scan_note (
  bid    uuid not null,
  code   text not null check (length(code) between 4 and 60),         -- เลขที่แจ้ง (Tracking / ออเดอร์)
  at     timestamptz not null default now(),
  who    text not null default '' check (length(who) <= 40),          -- ชื่อที่คนแจ้งพิมพ์เอง
  own    boolean not null default false,                              -- ทีมเราจดเองจากแชท
  act    text not null check (act in ('cancel', 'post', 'back')),
  to_day date,
  ids    text[] not null default '{}',                                -- ใบที่โดน · ว่าง = ยังไม่มีในระบบ รอไฟล์
  r      text not null,                                               -- ผลตอนแจ้ง (ดู scan_tell_do)
  st     text not null check (st in ('on', 'ask', 'off')),            -- on มีผลอยู่ · ask ขอกลับมาส่ง รอรับ · off จบแล้ว
  fin    text not null default '',                                    -- จบเพราะ new แจ้งใหม่แทน · undo คืนแล้ว · took รับกลับมาส่ง · no ไม่รับ
  by     text not null default '',
  by_at  timestamptz,
  rev    bigint not null,
  primary key (bid, code)
);
create index if not exists scan_note_code on public.scan_note (code) where st <> 'off';
create index if not exists scan_note_at on public.scan_note (at desc);
-- เรื่องที่เช็กแล้ว ไม่ต้องเตือนอีก (team_v29_scan_guard) · 'con:คำนำหน้าเลขงาน' → เช็กถึงเลขไหน · 'cut:ขนส่ง:วันที่' → วันนั้นไม่มีไฟล์ · เก็บ 30 วัน
create table if not exists public.scan_ack (
  k   text primary key check (k ~ '^(con|cut):.{1,60}$'),
  upto text not null default '' check (length(upto) <= 40),
  by  text not null default '',
  at  timestamptz not null default now(),
  rev bigint not null
);
-- ใบหยิบของ (team_v30_scan_pick) · labs = {ใบ: {รหัส: ชิ้น}} ตามที่ออกใบ ไม่แก้ทีหลัง · x = {cars, trucks, day} ไว้พิมพ์หัวใบ · back = จดว่าคืนของขึ้นชั้น · เก็บ 30 วัน
alter table public.scan_label add column if not exists pk jsonb;                     -- ออกใบหยิบไปแล้ว {รหัส: ชิ้น}
alter table public.scan_item add column if not exists kind text not null default '' check (kind in ('', 'big', 'small'));      -- หัวหน้าเลือกเอง: ใบที่นอน / ใบของชิ้นเล็ก · ว่าง = หน้าเว็บดูจากชื่อ
-- รายชื่อสินค้า (team_v34_items) · st: ok = อยู่ในรายการ · off = เอาออกแล้ว · ว่าง = เคยเห็นในไฟล์งาน ยังไม่มีใครยืนยัน · hand = ชื่อที่แก้เองในแอป ไฟล์ ERP รอบหน้าไม่ทับ
alter table public.scan_item add column if not exists st text not null default '' check (st in ('', 'ok', 'off'));
alter table public.scan_item add column if not exists hand boolean not null default false;
alter table public.scan_item add column if not exists by text not null default '';
alter table public.scan_item add column if not exists at timestamptz not null default now();
-- รูปสินค้า (team_v41_pics) · id = ลายนิ้วมือของรูป รูปเดิมใส่ซ้ำจึงเป็นแถวเดิม · d = data URL รูปย่อแล้ว (หน้าเว็บย่อก่อนส่ง) · ไม่มีสินค้าไหนใช้ = ลบทันที · อ่านผ่าน scan_pics เท่านั้น
create table if not exists public.scan_pic (
  id text primary key check (id ~ '^[0-9a-f]{20}$'),
  d  text not null check (length(d) <= 60000),
  by text not null default '',
  at timestamptz not null default now()
);
alter table public.scan_pic enable row level security;
revoke all on public.scan_pic from anon, authenticated;
alter table public.scan_item add column if not exists pic text references public.scan_pic (id);
create index if not exists scan_item_pic on public.scan_item (pic) where pic is not null;
create table if not exists public.scan_pick (
  id   uuid primary key,                                              -- หน้าเว็บสร้างเอง กดซ้ำได้ผลเดิม
  day  date not null,
  no   integer not null,                                              -- ใบที่เท่าไรของวัน (back = 0)
  kind text not null check (kind in ('big', 'small', 'back', 'mix')),       -- mix = ทั้งกล่องในใบเดียว (team_v47_strat) · big / small = ใบแบบเดิม
  x    jsonb not null default '{}'::jsonb,
  labs jsonb not null,
  off  boolean not null default false,                                -- ยกเลิกใบหยิบแล้ว
  at   timestamptz not null default now(),
  by   text not null default '',
  sn   text not null default '',
  rev  bigint not null
);
alter table public.scan_pick drop constraint if exists scan_pick_kind_check;
alter table public.scan_pick add constraint scan_pick_kind_check check (kind in ('big', 'small', 'back', 'mix'));
create index if not exists scan_pick_rev on public.scan_pick (rev);
alter table public.scan_pick enable row level security;
revoke all on public.scan_pick from anon, authenticated;
alter table public.scan_link enable row level security;
alter table public.scan_inbox enable row level security;
alter table public.scan_tell_key enable row level security;
alter table public.scan_note enable row level security;
alter table public.scan_ack enable row level security;
revoke all on public.scan_link, public.scan_inbox, public.scan_tell_key, public.scan_note, public.scan_ack from anon, authenticated;

create table if not exists public.scan_file (
  id   uuid primary key,                                              -- หน้าเว็บสร้างเอง กดซ้ำได้ผลเดิม
  at   timestamptz not null default now(),
  by   text not null default '',
  name text not null default '' check (length(name) <= 120),
  n    jsonb not null,                                                -- ผลที่ลงจริง {add:[…], can:[…], …}
  rev  bigint not null
);

do $$
declare t text;
begin
  foreach t in array array['scan_state', 'scan_item', 'scan_label', 'scan_ev', 'scan_bar', 'scan_file'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.team_role()) is not null)', t || '_read', t);
  end loop;
end $$;

-- คนที่ยิง / โหลดไฟล์ได้ · p_lead = เฉพาะหัวหน้า + หัวหน้ากะ · รหัส 42501 = เรื่องสิทธิ์ (หน้าเว็บเก็บคิวไว้ ไม่ทิ้ง)
create or replace function team_private.scan_me(p_lead boolean default false) returns public.team_members
language plpgsql stable security definer set search_path = '' as $$
declare m public.team_members;
begin
  select * into m from public.team_members where user_id = (select auth.uid()) and active;
  if not found or m.role not in ('head', 'lead', 'staff') then raise exception 'ไม่มีสิทธิ์ยิงตรวจสินค้า' using errcode = '42501'; end if;
  if p_lead and m.role = 'staff' then raise exception 'เฉพาะหัวหน้าและหัวหน้ากะ' using errcode = '42501'; end if;
  m.name := coalesce(nullif(m.name, ''), case m.role when 'head' then 'หัวหน้า' when 'lead' then 'หัวหน้ากะ' else 'พนักงาน' end);
  return m;
end $$;

create or replace function team_private.scan_need(p jsonb) returns integer
language sql immutable set search_path = '' as $$ select coalesce(sum((i ->> 'q')::integer), 0)::integer from jsonb_array_elements(p) i $$;
create or replace function team_private.scan_have(p jsonb) returns integer
language sql immutable set search_path = '' as $$ select coalesce(sum(v::integer), 0)::integer from jsonb_each_text(p) g(k, v) $$;

-- รายการของในใบ: รวมรหัสซ้ำ เรียงตามรหัส · ผิดรูปแบบ = null
-- ของที่ต้องเบิกจากทีม QA / กอง Return ใช้รหัสและบาร์โค้ดเดียวกับของใหม่ จึงเก็บเป็น รหัส#QA (team_v39_qa) / รหัส#RT (team_v40_return) นับ เทียบ และหยิบแยกจากของใหม่เสมอ · ชื่อสินค้าอยู่ที่รหัสเดิม
create or replace function team_private.scan_items(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare r jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 60 then return null; end if;
  if exists (select 1 from jsonb_array_elements(p) i where length(btrim(coalesce(i ->> 's', ''))) not between 1 and 60
    or coalesce(i ->> 'q', '') !~ '^[1-9][0-9]{0,2}$') then return null; end if;
  select jsonb_agg(jsonb_build_object('s', y.s, 'q', y.q) order by y.s collate "C") into r
    from (select upper(btrim(i ->> 's')) s, sum((i ->> 'q')::integer) q from jsonb_array_elements(p) i group by 1) y;
  return r;
end $$;

-- กลยุทธ์หยิบของ (team_v47_strat) ส่งเฉพาะตอนที่เปลี่ยน ไม่ติดไปกับค่าที่ตั้งไว้ทุกรอบ
create or replace function team_private.scan_strat(p_conf jsonb, p_rev bigint) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_conf ? 'strat' and (p_rev = 0 or (p_conf -> 'strat' ->> 'rev')::bigint > p_rev) then jsonb_build_object('strat', p_conf -> 'strat') else '{}'::jsonb end;
$$;

-- ของที่เปลี่ยนหลัง p_rev · 0 = ใบที่ยังต้องใช้ทั้งหมด (ยังไม่ตรวจ 14 วัน · ตรวจแล้ว 4 วัน · มีเรื่องค้าง)
create or replace function team_private.scan_delta(p_rev bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.scan_state; v bigint; d date := team_private.bkk(now());
begin
  select * into s from public.scan_state where id;
  v := case when coalesce(p_rev, 0) > s.rev or coalesce(p_rev, 0) < 0 then 0 else coalesce(p_rev, 0) end;
  return team_private.scan_strat(s.conf, v) || jsonb_build_object('rev', s.rev, 'full', v = 0, 'conf', s.conf - 'strat', 'now', now(),
    'labels', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(l) - 'up_at' - 'chg_no' - 'who') order by l.id collate "C") from public.scan_label l
      where l.rev > v and (v > 0 or l.pull or l.chg is not null or l.up_at > now() - interval '4 days' or (l.st <> 'done' and l.day >= d - 14))), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('s', i.sku, 'n', i.name, 'k', nullif(i.kind, ''), 't', nullif(i.st, ''), 'h', nullif(i.hand, false), 'p', i.pic)) order by i.sku collate "C") from public.scan_item i where i.rev > v), '[]'::jsonb),
    'bars', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(b) - 'rev') order by b.code collate "C") from public.scan_bar b
      where b.rev > v and (v > 0 or b.sku is not null or not b.skip)), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('at', f.at, 'by', f.by, 'name', f.name) order by f.at desc) from
      (select * from public.scan_file where v = 0 or rev > v order by at desc limit 5) f), '[]'::jsonb),
    'inbox', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'at', i.at, 'who', i.who, 'name', i.name, 'n', i.n,      -- ที่ยังไม่รับทุกไฟล์ เรียงตามที่ส่ง · old = ส่งก่อนอันที่รับล่าสุด
        'old', coalesce(i.at < (select max(c.at) from public.scan_inbox c join public.scan_file f on f.id = c.id), false)) order by i.at) from
      (select * from public.scan_inbox b where b.at > now() - interval '3 days' and not exists (select 1 from public.scan_file f where f.id = b.id) order by b.at limit 20) i), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('b', t.bid, 'c', t.code, 'at', t.at, 'who', t.who, 'own', t.own, 'act', t.act, 'to', t.to_day, 'ids', t.ids, 'r', t.r, 'st', t.st, 'fin', t.fin, 'by', t.by)) order by t.at desc, t.code collate "C") from      -- เรื่องที่โลจิสแจ้ง (เฉพาะที่เปลี่ยน)
      (select * from public.scan_note n where n.rev > v and (v > 0 or n.st = 'ask' or n.at > now() - interval '3 days' or (n.st = 'on' and cardinality(n.ids) = 0)) order by n.at desc, n.code collate "C" limit 200) t), '[]'::jsonb),
    'acks', coalesce((select jsonb_object_agg(a.k, a.upto) from public.scan_ack a where a.rev > v and (v > 0 or a.at > now() - interval '4 days')), '{}'::jsonb),
    'picks', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', k.id, 'day', k.day, 'no', k.no, 'kind', k.kind, 'x', k.x, 'labs', case when not k.off then k.labs end, 'off', nullif(k.off, false), 'at', k.at, 'by', k.by, 'sn', k.sn)) order by k.at, k.no, k.id::text)
      from public.scan_pick k where k.rev > v and k.at > now() - interval '3 days'), '[]'::jsonb),
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'c', z.w) order by a.k collate "C") from public.scan_ask a                  -- คลิปที่มีคนขอและยังไม่ขึ้นเว็บ คอมที่มีไฟล์ส่งขึ้นเอง
      cross join lateral (select coalesce(jsonb_agg(jsonb_build_object('i', c.v -> 'i', 'st', c.v -> 'st', 'd', c.v -> 'd', 'f', c.v -> 'f') order by c.o), '[]'::jsonb) w
        from jsonb_array_elements(a.clips) with ordinality c(v, o) where c.v ->> 'u' = 'ask' and not a.off and a.exp > now()) z
      where a.rev > v and (v > 0 or z.w <> '[]'::jsonb)), '[]'::jsonb));
end $$;

-- ส่งเหตุการณ์ที่ค้าง + รับของที่เปลี่ยน ในคำสั่งเดียว
-- p_ev = [{id, k, l: ใบ, s: รหัส, n: ชิ้น, st: เครื่อง, sn: ชื่อเครื่อง, t: เวลา, x: {…}}] เรียงตามที่ยิง
-- → {res: [{id, no}], rev, labels, items, bars, conf, files} · no ว่าง = นับแล้ว · ตัวที่พังไม่ลากตัวอื่นไปด้วย
create or replace function public.scan_sync(p_rev bigint default 0, p_ev jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.team_members; v_rev bigint; e jsonb; r public.scan_label; v_res jsonb := '[]'::jsonb;
  v_id uuid; v_k text; v_l text; v_s text; v_n integer; v_x jsonb; v_st text; v_sn text; v_t timestamptz; v_no text;
  v_dead boolean; v_mine boolean; v_put boolean; v_g integer; v_q integer; v_err text;
begin
  if (select public.team_role()) is null then raise exception 'ยังไม่ได้อยู่ในทีม' using errcode = '42501'; end if;
  if jsonb_typeof(p_ev) is distinct from 'array' or jsonb_array_length(p_ev) > 300 then raise exception 'ส่งได้ครั้งละไม่เกิน 300 รายการ' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_ev) = 0 then return team_private.scan_delta(p_rev) || jsonb_build_object('res', v_res); end if;
  m := team_private.scan_me();
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;

  for e in select a.v from jsonb_array_elements(p_ev) with ordinality a(v, o) order by a.o loop
    v_no := null; v_err := null;
    begin
      v_id := (e ->> 'id')::uuid;
      select h.no into v_no from public.scan_ev h where h.id = v_id;
      if found then
        v_res := v_res || jsonb_strip_nulls(jsonb_build_object('id', e -> 'id', 'no', v_no));
        update public.scan_label set rev = v_rev where id = e ->> 'l';      -- เครื่องที่ส่งซ้ำได้สถานะล่าสุดกลับไปด้วย
        continue;
      end if;
      v_k := coalesce(e ->> 'k', ''); v_l := nullif(e ->> 'l', ''); v_s := nullif(upper(btrim(coalesce(e ->> 's', ''))), '');
      v_n := coalesce((e ->> 'n')::integer, 1);
      v_x := case when jsonb_typeof(e -> 'x') = 'object' and length((e -> 'x')::text) <= 600 then e -> 'x' else '{}'::jsonb end;
      v_st := left(coalesce(e ->> 'st', ''), 40); v_sn := left(coalesce(e ->> 'sn', ''), 30);
      v_t := (e ->> 't')::timestamptz;
      if v_t is null or v_t > now() + interval '5 minutes' or v_t < now() - interval '7 days' then v_t := now(); end if;
      if v_n not between 1 and 999 or v_id is null or v_st = '' or v_k <> all (array['open', 'resume', 'take', 'close', 'ok', 'hand', 'done', 'hold', 'redo',
        'carton', 'newbox', 'due', 'pulled', 'set-cancel', 'set-post', 'restore', 'reset', 'keep', 'pass',
        'size', 'item', 'over', 'cancel', 'post', 'changed', 'slotbad', 'unlock', 'unknown', 'nolabel', 'clip']) then
        raise exception 'bad';
      end if;

      if v_l is not null then
        select * into r from public.scan_label where id = v_l;
        if not found then v_no := 'nolabel'; v_x := v_x || jsonb_build_object('l', left(v_l, 60)); v_l := null; end if;
      end if;

      if v_no is null and v_l is null and v_k in ('unknown', 'nolabel') and v_s is not null then
        insert into public.scan_bar as b (code, kind, label, sn, by, at, rev)
          values (left(v_s, 60), case v_k when 'nolabel' then 'label' else 'item' end, '', v_sn, m.name, v_t, v_rev)
          on conflict (code) do update set n = b.n + 1, sn = excluded.sn, by = excluded.by, at = excluded.at, rev = excluded.rev;
      end if;

      if v_no is null and v_l is not null then
        v_dead := r.st in ('cancel', 'post'); v_mine := coalesce(r.open = v_st, false); v_put := true;
        case
          when (v_k in ('set-cancel', 'set-post', 'restore', 'reset', 'keep') and m.role = 'staff') or (v_k = 'pass' and m.role <> 'head') then v_no := 'role'; v_put := false;
          when v_k in ('open', 'resume', 'take') then
            if v_dead or r.st = 'done' then v_no := r.st;
            elsif r.open is not null and not v_mine and v_k <> 'take' then v_no := 'held';
            else r.st := 'wait'; r.why := ''; r.open := v_st; r.open_by := v_sn; end if;
          when v_k = 'close' then
            if v_mine then r.open := null; r.open_by := ''; else v_no := 'held'; end if;
          when v_k in ('ok', 'hand', 'redo', 'newbox', 'hold') then
            if v_dead then
              v_no := r.st; if v_k = 'hold' then r.pull := true; end if;
            elsif r.st = 'done' then v_no := 'done';
            elsif not v_mine then v_no := 'held';
            elsif v_k = 'redo' then r.got := '{}'; r.boxes := case when r.multi then '[{}]'::jsonb end;
            elsif v_k = 'newbox' then
              if r.multi then r.boxes := coalesce(r.boxes, '[{}]'::jsonb) || '{}'::jsonb; else v_no := 'bad'; end if;
            elsif v_k = 'hold' then r.st := 'hold'; r.why := left(coalesce(v_x ->> 'why', ''), 60); r.open := null; r.open_by := '';
            else
              v_g := coalesce((r.got ->> v_s)::integer, 0);
              select (i ->> 'q')::integer into v_q from jsonb_array_elements(r.items) i where i ->> 's' = v_s;
              if not found or v_g + v_n > v_q then v_no := 'over';
              else
                r.got := r.got || jsonb_build_object(v_s, v_g + v_n);
                if r.multi then
                  r.boxes := coalesce(r.boxes, '[{}]'::jsonb);
                  r.boxes := jsonb_set(r.boxes, array[(jsonb_array_length(r.boxes) - 1)::text],
                    (r.boxes -> -1) || jsonb_build_object(v_s, coalesce((r.boxes -> -1 ->> v_s)::integer, 0) + v_n));
                end if;
              end if;
            end if;
          when v_k = 'done' then
            if v_dead then v_no := r.st; r.pull := true;
            elsif r.st = 'done' then v_no := 'done';
            elsif not v_mine then v_no := 'held';
            elsif team_private.scan_need(r.items) <> team_private.scan_have(r.got) then
              v_no := 'short'; r.st := 'hold'; r.why := 'ของในใบเปลี่ยน ตรวจใหม่'; r.open := null; r.open_by := '';
            else r.st := 'done'; r.at := v_t; r.sn := v_sn; r.who := m.name; r.open := null; r.open_by := ''; end if;
          when v_k = 'pass' then                                             -- หัวหน้าให้ผ่านโดยไม่ยิง: got คงเท่าที่ยิงจริง เหตุผลอยู่ใน why
            if v_dead or r.st = 'done' then v_no := r.st;
            else r.st := 'done'; r.at := v_t; r.sn := v_sn; r.who := m.name; r.why := left(coalesce(v_x ->> 'why', ''), 60); r.open := null; r.open_by := ''; end if;
          when v_k = 'carton' then
            if v_dead then v_no := r.st; elsif not (v_mine or r.st = 'done') then v_no := 'held';
            else r.carton := left(coalesce(v_x ->> 'c', ''), 10); end if;
          when v_k = 'due' then
            if r.st = 'post' and r.to_day <= team_private.bkk(v_t) then
              r.st := 'wait'; r.why := ''; r.to_day := null; r.src := ''; r.pull := false; r.got := '{}'; r.at := null; r.sn := ''; r.who := ''; r.carton := '';
              r.boxes := case when r.multi then '[{}]'::jsonb end;
            elsif v_dead then v_no := r.st; else v_put := false; end if;
          when v_k = 'pulled' then
            if r.pull then
              r.pull := false;
              if v_dead then r.got := '{}'; r.why := ''; r.at := null; r.sn := ''; r.who := ''; r.carton := ''; r.boxes := case when r.multi then '[{}]'::jsonb end; end if;
            else v_put := false; end if;
          when v_k in ('set-cancel', 'set-post') then
            r.pull := r.pull or r.st = 'done' or team_private.scan_have(r.got) > 0;
            r.st := substr(v_k, 5); r.src := 'hand'; r.open := null; r.open_by := ''; r.re := null;      -- เลือกแล้ว
            if not r.pull or r.at is null then r.why := ''; end if;            -- กล่องที่ปิดแล้วยังอยู่ = กลับมาส่งได้เลย เหตุผลที่ให้ผ่านต้องอยู่ด้วย
            r.to_day := case when v_k = 'set-post' and coalesce(v_x ->> 'to', '') ~ '^\d{4}-\d\d-\d\d$' then (v_x ->> 'to')::date end;
          when v_k = 'restore' then
            if v_dead then r.re := null; end if;
            if not v_dead then v_no := 'live';
            elsif r.pull and r.at is not null then r.st := 'done'; r.pull := false; r.to_day := null; r.src := '';      -- กล่องยังไม่ถูกดึง = ใช้ได้เลย
            else
              r.st := 'wait'; r.why := ''; r.pull := false; r.to_day := null; r.src := ''; r.got := '{}'; r.at := null; r.sn := ''; r.who := ''; r.carton := '';
              r.boxes := case when r.multi then '[{}]'::jsonb end;
            end if;
          when v_k = 'reset' then
            if v_dead then v_no := r.st;
            else
              if team_private.bkk(r.at) < team_private.bkk(v_t) then r.pk := null; end if;      -- ส่งไปวันก่อนแล้ว ของต้องหยิบใหม่
              r.items := coalesce(r.chg, r.items); r.chg := null; r.chg_no := null; r.st := 'wait'; r.why := ''; r.got := '{}'; r.pull := false;
              r.open := null; r.open_by := ''; r.at := null; r.sn := ''; r.who := ''; r.carton := ''; r.boxes := case when r.multi then '[{}]'::jsonb end;
            end if;
          when v_k = 'keep' then
            if r.chg is null then v_put := false; else r.chg_no := r.chg; r.chg := null; end if;
          else v_put := false;                                               -- ผิดไซซ์ / ผิดชิ้น / วิดีโอ … จดไว้อย่างเดียว
        end case;
        if v_put then
          update public.scan_label set items = r.items, got = r.got, boxes = r.boxes, st = r.st, open = r.open, open_by = r.open_by, at = r.at, sn = r.sn, who = r.who,
            why = r.why, to_day = r.to_day, carton = r.carton, src = r.src, pull = r.pull, chg = r.chg, chg_no = r.chg_no, re = r.re, pk = r.pk, rev = v_rev, up_at = now() where id = r.id;
        end if;
        if v_k = 'unknown' and v_s is not null then
          insert into public.scan_bar as b (code, kind, label, sn, by, at, rev) values (left(v_s, 60), 'item', r.id, v_sn, m.name, v_t, v_rev)
            on conflict (code) do update set n = b.n + 1, label = excluded.label, sn = excluded.sn, by = excluded.by, at = excluded.at, rev = excluded.rev;
        end if;
      end if;

      insert into public.scan_ev (id, label, k, s, n, x, st, sn, by, t, no)
        values (v_id, v_l, v_k, left(v_s, 60), case when v_k in ('ok', 'hand', 'newbox') then v_n end, nullif(v_x, '{}'::jsonb), v_st, v_sn, m.name, v_t, v_no);
    exception when others then v_no := 'bad'; v_err := left(sqlerrm, 120);
    end;
    v_res := v_res || jsonb_strip_nulls(jsonb_build_object('id', e -> 'id', 'no', v_no, 'err', v_err));
  end loop;
  return team_private.scan_delta(p_rev) || jsonb_build_object('res', v_res);
end $$;

-- โหลดไฟล์ออเดอร์ · p = {id, name, dry, day, labels: [{id, code, so, car, lab, truck, day, items: [{s, q}], multi, st, to, note, con}], names: {รหัส: ชื่อ}}
-- dry = ดูก่อนว่าจะเกิดอะไร ยังไม่ลง · → {add, can, post, back, chg, late, pull, hand, gone, bad: [id…], same: n} + ของที่เปลี่ยน (ถ้าลงจริง)
--   re = ออเดอร์นี้เคยส่งแล้วในใบอื่น (หรือมีใบเดิมที่ของเหมือนกันรออยู่) หยุดไว้รอหัวหน้าเลือก · slow = มาหลังตัดรอบ
--   told = โลจิสแจ้งยกเลิก / เลื่อนไว้ก่อนไฟล์เข้า หยุดไว้ให้ · late = ของในใบเปลี่ยนแต่ตรวจไปแล้ว (ไม่ล้าง รอหัวหน้า) · hand = เราเคยกดยกเลิก / เลื่อนเอง ไฟล์คืนให้ไม่ได้ · gone = ไม่มีในไฟล์นี้ เก็บไว้เหมือนเดิม
-- ตัวงานของ scan_load / ord_load · p_rev ว่าง = ดูก่อน ไม่ลง · p_own = คนในทีม (ไม่ใช่บัญชีโลจิส) → sum
create or replace function team_private.scan_load_do(p jsonb, p_who text, p_own boolean, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_dry boolean := p_rev is null; v_rev bigint := p_rev;
  d date := team_private.bkk(now()); x jsonb; o public.scan_label; v_items jsonb; v_id text; v_st text; v_to date; v_day date; v_car text;
  a_add text[] := '{}'; a_can text[] := '{}'; a_post text[] := '{}'; a_back text[] := '{}'; a_chg text[] := '{}'; a_late text[] := '{}';
  a_pull text[] := '{}'; a_hand text[] := '{}'; a_bad text[] := '{}'; a_all text[] := '{}'; a_car text[] := '{}'; v_same integer := 0; v_new text; v_done jsonb; a_told text[] := '{}'; w public.scan_note; v_so text;
  a_re text[] := '{}'; a_slow text[] := '{}'; q public.scan_label; v_ids text[]; v_in timestamptz := now(); v_cuts jsonb; v_cut text; v_late integer; v_con text; v_re jsonb;
  v_edit boolean := coalesce((p ->> 'edit')::boolean, false); v_note text;                                                     -- แก้ทีละออเดอร์จากหน้าออเดอร์ (ord_load)
begin
  if not v_dry then
    insert into public.scan_item as i (sku, name, rev)
      select upper(btrim(n.k)), left(btrim(n.v), 160), v_rev from jsonb_each_text(case when jsonb_typeof(p -> 'names') = 'object' then p -> 'names' else '{}'::jsonb end) n(k, v)
        where length(btrim(n.k)) between 1 and 60 and upper(btrim(n.k)) !~ '#(QA|RT)$'
      on conflict (sku) do update set name = excluded.name, rev = excluded.rev where excluded.name <> '' and excluded.name <> i.name and (i.name = '' or (p_own and i.st <> 'ok'));      -- โลจิสตั้งชื่อของใหม่ได้ แต่ทับชื่อที่คลังใช้อยู่ไม่ได้ · ชื่อในรายการสินค้าไม่มีไฟล์งานไหนทับได้
  end if;

  select array_agg(upper(btrim(coalesce(a.v ->> 'id', '')))) into v_ids from jsonb_array_elements(p -> 'labels') a(v);
  select case when jsonb_typeof(s.conf -> 'cuts') = 'object' then s.conf -> 'cuts' else '{}'::jsonb end into v_cuts from public.scan_state s where s.id;
  if coalesce(p ->> 'id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_in := coalesce((select b.at from public.scan_inbox b where b.id = (scan_load_do.p ->> 'id')::uuid), v_in); end if;

  for x in select a.v from jsonb_array_elements(p -> 'labels') with ordinality a(v, n) order by a.n loop
    v_id := upper(btrim(coalesce(x ->> 'id', ''))); v_items := team_private.scan_items(x -> 'items'); v_st := coalesce(nullif(x ->> 'st', ''), 'wait');
    v_car := btrim(coalesce(x ->> 'car', ''));
    if length(v_id) not between 1 and 60 or length(btrim(coalesce(x ->> 'code', ''))) not between 1 and 60 or v_items is null or v_st not in ('wait', 'cancel', 'post')
      or length(v_car) not between 1 and 40 or v_id = any (a_all) then a_bad := a_bad || v_id; continue; end if;
    v_day := case when coalesce(x ->> 'day', '') ~ '^\d{4}-\d\d-\d\d$' then (x ->> 'day')::date else d end;
    v_to := case when v_st = 'post' and coalesce(x ->> 'to', '') ~ '^\d{4}-\d\d-\d\d$' then (x ->> 'to')::date end;
    v_con := left(upper(regexp_replace(btrim(coalesce(x ->> 'con', '')), '\s+', ' ', 'g')), 60);
    a_all := a_all || v_id; if v_car <> all (a_car) then a_car := a_car || v_car; end if;
    if not v_dry then
      insert into public.scan_item (sku, rev) select regexp_replace(i ->> 's', '#(QA|RT)$', ''), v_rev from jsonb_array_elements(v_items) i on conflict (sku) do nothing;
    end if;
    select * into o from public.scan_label where id = v_id;
    -- หมายเหตุ: note = null คงของเดิม (โลจิสไม่เห็นหมายเหตุทั้งหมด จะได้ไม่เผลอลบ) · z = เปลี่ยนเฉพาะขนาดกล่อง
    v_note := case when o.id is not null and jsonb_typeof(x -> 'note') = 'null' then o.note else left(coalesce(x ->> 'note', ''), 200) end;
    if x ? 'z' then v_note := left(concat_ws(' / ', 'ใส่กล่อง ' || nullif(left(regexp_replace(coalesce(x ->> 'z', ''), '[/\s]+', ' ', 'g'), 12), ''), nullif(regexp_replace(v_note, '^ใส่กล่อง [^/]+( / )?', ''), '')), 200); end if;
    if o.id is null then
      v_so := left(upper(btrim(coalesce(x ->> 'so', ''))), 60); w := null; q := null; v_re := null; v_cut := v_cuts ->> v_car;
      -- ส่งของวันนี้หรือก่อนหน้า แต่มาถึงหลังเวลาตัดรอบ (ไฟล์ของพรุ่งนี้ที่ส่งมาเย็นนี้ไม่นับ)
      v_late := case when v_cut is not null and v_day <= team_private.bkk(v_in) then nullif(greatest(floor(extract(epoch from (v_in at time zone 'Asia/Bangkok')::time - v_cut::time) / 60)::integer, 0), 0) end;
      if v_st = 'wait' then w := team_private.scan_told(v_id, upper(btrim(x ->> 'code')), v_so); end if;
      -- ออเดอร์เดิมในเลขใบใหม่ และใบเดิมไม่ได้อยู่ในไฟล์นี้ด้วย: เคยตรวจส่งไปแล้วและมีของซ้ำกัน · หรือใบเดิมยังรอตรวจและของเหมือนกันทุกชิ้น (เปลี่ยนเลข Tracking?) หรือถูกแก้ของด้วยมือไว้
      if v_st = 'wait' and w.bid is null and v_so <> '' then
        select * into q from public.scan_label l where l.so = v_so and l.code <> upper(btrim(x ->> 'code')) and l.id <> all (v_ids)
            and ((l.st = 'done' and exists (select 1 from jsonb_array_elements(l.items) i join jsonb_array_elements(v_items) j on regexp_replace(i ->> 's', '#(QA|RT)$', '') = regexp_replace(j ->> 's', '#(QA|RT)$', ''))) or (l.st in ('wait', 'hold') and (l.items = v_items or exists (select 1 from public.scan_ord e where e.k = v_car || '|' || v_so and e.ed -> 'f' ? 'i'))))
          order by (l.st = 'done') desc, l.at desc nulls last, l.id collate "C" limit 1;
        if q.id is not null then v_re := jsonb_strip_nulls(jsonb_build_object('l', q.id, 'c', q.code, 'st', q.st, 'at', q.at, 'same', q.items = v_items)); end if;
      end if;
      if w.bid is not null then a_told := a_told || v_id; v_st := w.act; v_to := w.to_day;                      -- แจ้งยกเลิก / เลื่อนไว้ก่อนไฟล์เข้า
      elsif v_re is not null then a_re := a_re || v_id; v_st := 'cancel';
      elsif v_st = 'cancel' then a_can := a_can || v_id; elsif v_st = 'post' then a_post := a_post || v_id; else a_add := a_add || v_id; end if;
      if v_late is not null and v_st = 'wait' then a_slow := a_slow || v_id; end if;
      if not v_dry then
        insert into public.scan_label (id, code, so, car, lab, truck, day, items, multi, boxes, st, to_day, src, note, rev, con, in_at, late_min, re)
          values (v_id, upper(btrim(x ->> 'code')), v_so, v_car, left(coalesce(x ->> 'lab', ''), 40), left(coalesce(x ->> 'truck', ''), 60),
            v_day, v_items, coalesce((x ->> 'multi')::boolean, false), case when (x ->> 'multi')::boolean then '[{}]'::jsonb end, v_st, v_to,
            case when w.bid is not null or v_re is not null then 'hand' when v_st = 'wait' then '' else 'file' end, v_note, v_rev, v_con, v_in, v_late, v_re);
        if v_re is not null then
          insert into public.scan_ev (id, label, k, x, by, t) values (gen_random_uuid(), v_id, 'again', jsonb_build_object('src', 'file', 'l', q.id), p_who, now());
        end if;
        if w.bid is not null then
          update public.scan_note set ids = ids || v_id, rev = v_rev where bid = w.bid and code = w.code;
          insert into public.scan_ev (id, label, k, x, sn, by, t) values (gen_random_uuid(), v_id, 'set-' || v_st, jsonb_strip_nulls(jsonb_build_object('src', 'tell', 'to', v_to)),
            left(case when w.own then w.who else 'โลจิส ' || w.who end, 30), w.who, w.at);
        end if;
      end if;
      continue;
    end if;

    v_new := null;
    if v_st <> 'wait' then
      if o.st <> v_st then
        v_new := 'set-' || v_st;
        if v_st = 'cancel' then a_can := a_can || v_id; else a_post := a_post || v_id; end if;
        if o.st = 'done' or team_private.scan_have(o.got) > 0 then a_pull := a_pull || v_id; o.pull := true; end if;
        o.st := v_st; if not o.pull or o.at is null then o.why := ''; end if; o.open := null; o.open_by := '';
      end if;
      o.src := 'file'; o.to_day := v_to; o.re := null;
    elsif o.st in ('cancel', 'post') then
      if o.re is not null then a_re := a_re || v_id;                         -- ยังไม่มีใครเลือก หยุดไว้เหมือนเดิม
      elsif o.src = 'hand' then a_hand := a_hand || v_id;
      else
        a_back := a_back || v_id; v_new := 'restore'; o.src := ''; o.to_day := null;
        if o.pull and o.at is not null then o.st := 'done';
        else o.st := 'wait'; o.why := ''; o.got := '{}'; o.at := null; o.sn := ''; o.who := ''; o.carton := ''; o.boxes := case when o.multi then '[{}]'::jsonb end; end if;
        o.pull := false;
      end if;
    end if;

    if o.st in ('cancel', 'post') then                                       -- ไม่ส่งแล้ว: จำของล่าสุดไว้เฉย ๆ (ที่ตรวจไปแล้วคงเดิม ไว้เทียบตอนกลับมาส่ง)
      if o.at is null and v_items <> o.items then o.items := v_items; o.got := '{}'; o.boxes := case when o.multi then '[{}]'::jsonb end; end if;
    elsif v_items = o.items then o.chg := null; o.chg_no := null;
    elsif o.st = 'done' then
      if v_items is distinct from o.chg_no and v_items is distinct from o.chg then a_late := a_late || v_id; o.chg := v_items; end if;
    else
      a_chg := a_chg || v_id; o.items := v_items; o.got := '{}'; o.boxes := case when o.multi then '[{}]'::jsonb end; o.chg := null; o.chg_no := null;
      if v_new is null then v_new := 'items'; end if;
      if v_edit and o.st = 'hold' then o.st := 'wait'; o.why := ''; end if;                                                       -- พักไว้เพราะของหมด แล้วมีคนเปลี่ยนของให้ = กลับมารอแพ็ก
    end if;
    o.day := v_day; o.note := v_note; o.lab := left(coalesce(x ->> 'lab', ''), 40); o.truck := left(coalesce(x ->> 'truck', ''), 60);
    if v_con <> '' then o.con := v_con; end if;

    if v_new is null and v_id <> all (a_late) and v_id <> all (a_hand) and v_id <> all (a_re) then v_same := v_same + 1; end if;
    if not v_dry then
      update public.scan_label l set items = o.items, got = o.got, boxes = o.boxes, st = o.st, open = o.open, open_by = o.open_by, at = o.at, sn = o.sn, who = o.who, why = o.why,
          to_day = o.to_day, carton = o.carton, src = o.src, pull = o.pull, chg = o.chg, chg_no = o.chg_no, day = o.day, note = o.note, lab = o.lab, truck = o.truck, con = o.con, re = o.re, rev = v_rev, up_at = now()
        where l.id = v_id and (l.items, l.got, l.st, l.to_day, l.src, l.pull, l.chg, l.chg_no, l.day, l.note, l.lab, l.truck, l.con, l.re)
          is distinct from (o.items, o.got, o.st, o.to_day, o.src, o.pull, o.chg, o.chg_no, o.day, o.note, o.lab, o.truck, o.con, o.re);
      if v_new is not null or v_id = any (a_late) then
        insert into public.scan_ev (id, label, k, x, by, t) values (gen_random_uuid(), v_id, coalesce(v_new, 'late'), jsonb_build_object('src', case when v_edit then 'edit' else 'file' end), p_who, now());
      end if;
    end if;
  end loop;

  v_done := jsonb_build_object('add', a_add, 'can', a_can, 'post', a_post, 'back', a_back, 'chg', a_chg, 'late', a_late, 'pull', a_pull, 'hand', a_hand, 'told', a_told, 're', a_re, 'slow', a_slow, 'bad', a_bad, 'same', v_same,
    'gone', coalesce((select jsonb_agg(l.id order by l.id collate "C") from public.scan_label l
      where l.st in ('wait', 'hold') and l.day between d - 7 and d and l.car = any (a_car) and l.id <> all (a_all)), '[]'::jsonb));
  if not v_dry then
    update public.scan_bar set skip = true, rev = v_rev where kind = 'label' and not skip and exists (select 1 from public.scan_label l where l.code = scan_bar.code);
  end if;
  return v_done;
end $$;

-- ลบของเก่า วันละครั้ง ตอนโหลดไฟล์ (ลบใบ = ประวัติของใบไปด้วย) · เก็บยอดรายวันไว้ก่อน เก็บไม่ได้ = วันนี้ยังไม่ลบ การโหลดไฟล์ไม่สะดุด
create or replace function team_private.scan_prune() returns void
language plpgsql security definer set search_path = '' as $$
declare d date := team_private.bkk(now()); v_keep integer;
begin
  if (select prune_day from public.scan_state where id) is not distinct from d then return; end if;
  begin
    perform team_private.scan_sum_keep();
  exception when others then
    raise warning 'scan_sum_keep: %', sqlerrm; return;
  end;
  v_keep := coalesce((select (conf ->> 'keep')::integer from public.scan_state where id), 90);
  delete from public.scan_label where up_at < now() - make_interval(days => v_keep) and not pull;
  delete from public.scan_ev where label is null and at < now() - make_interval(days => v_keep);
  delete from public.scan_file where at < now() - make_interval(days => v_keep);
  delete from public.scan_bar where sku is null and at < now() - interval '30 days';
  update public.scan_state set prune_day = d where id;
end $$;

create or replace function public.scan_load(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(); v_rev bigint; v_done jsonb;
begin
  if jsonb_typeof(p -> 'labels') is distinct from 'array' or jsonb_array_length(p -> 'labels') not between 1 and 3000 then
    raise exception 'ไฟล์ต้องมี 1–3000 ใบ' using errcode = 'P0001'; end if;
  if coalesce((p ->> 'dry')::boolean, false) then return jsonb_build_object('sum', team_private.scan_load_do(p, m.name, true, null)); end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  select f.n into v_done from public.scan_file f where f.id = (p ->> 'id')::uuid;
  if found then return team_private.scan_delta(p_rev) || jsonb_build_object('sum', v_done); end if;
  v_done := team_private.scan_load_do(p, m.name, true, v_rev);
  insert into public.scan_file (id, by, name, n, rev) values ((p ->> 'id')::uuid, m.name, left(coalesce(p ->> 'name', ''), 120), v_done, v_rev);
  perform team_private.scan_prune();
  return team_private.scan_delta(p_rev) || jsonb_build_object('sum', v_done);
end $$;

-- จับคู่บาร์โค้ดที่ไม่รู้จักกับสินค้า · p_sku ว่าง = ไม่ใช่สินค้าเรา (เลิกถาม) · แก้คู่เดิมได้
create or replace function public.scan_match(p_code text, p_sku text default null, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); c text := upper(btrim(coalesce(p_code, ''))); k text := nullif(upper(btrim(coalesce(p_sku, ''))), ''); v_rev bigint;
begin
  if length(c) not between 1 and 60 then raise exception 'ไม่มีบาร์โค้ด' using errcode = 'P0001'; end if;
  if k is not null and not exists (select 1 from public.scan_item where sku = k) then raise exception 'ไม่พบสินค้านี้' using errcode = 'P0001'; end if;
  if exists (select 1 from public.scan_item where sku = c) then raise exception 'เลขนี้เป็นรหัสสินค้าอยู่แล้ว' using errcode = 'P0001'; end if;
  if exists (select 1 from public.scan_label where code = c) then raise exception 'เลขนี้เป็นเลขใบปะหน้า' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  insert into public.scan_bar as b (code, sku, skip, n, by, rev) values (c, k, k is null, 0, m.name, v_rev)
    on conflict (code) do update set sku = excluded.sku, skip = excluded.skip, by = excluded.by, at = now(), rev = excluded.rev;
  return team_private.scan_delta(p_rev);
end $$;

-- ตั้งค่า (หัวหน้า) · ส่งเฉพาะช่องที่เปลี่ยน
create or replace function public.scan_conf(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if (select public.team_role()) is distinct from 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  select conf into c from public.scan_state where id for update;
  if p ? 'trucks' then
    if jsonb_typeof(p -> 'trucks') <> 'object' or (select count(*) from jsonb_object_keys(p -> 'trucks')) > 20
      or exists (select 1 from jsonb_each_text(p -> 'trucks') t(k, v) where length(k) > 40 or v !~ '^([01]\d|2[0-3]):[0-5]\d$') then
      raise exception 'เวลารถต้องเป็นแบบ 13:00' using errcode = 'P0001'; end if;
    c := c || jsonb_build_object('trucks', p -> 'trucks');
  end if;
  if p ? 'cuts' then                                                         -- เวลาตัดรอบรับไฟล์ ไม่ตั้ง = ไม่เตือน
    if jsonb_typeof(p -> 'cuts') <> 'object' or (select count(*) from jsonb_object_keys(p -> 'cuts')) > 20
      or exists (select 1 from jsonb_each_text(p -> 'cuts') t(k, v) where length(k) > 40 or v !~ '^([01]\d|2[0-3]):[0-5]\d$') then
      raise exception 'เวลาตัดรอบต้องเป็นแบบ 13:00' using errcode = 'P0001'; end if;
    c := c || jsonb_build_object('cuts', p -> 'cuts');
  end if;
  if p ? 'cartons' then
    if jsonb_typeof(p -> 'cartons') <> 'array' or jsonb_array_length(p -> 'cartons') > 12
      or exists (select 1 from jsonb_array_elements_text(p -> 'cartons') t(v) where v !~ '^[A-Z0-9]{1,6}$') then
      raise exception 'ขนาดกล่องใช้ตัวอังกฤษหรือเลข ไม่เกิน 12 ขนาด' using errcode = 'P0001'; end if;
    c := c || jsonb_build_object('cartons', p -> 'cartons');
  end if;
  if p ? 'keep' then
    if coalesce(p ->> 'keep', '') !~ '^\d{2,3}$' or (p ->> 'keep')::integer not between 30 and 180 then raise exception 'เก็บได้ 30–180 วัน' using errcode = 'P0001'; end if;
    c := c || jsonb_build_object('keep', (p ->> 'keep')::integer);
  end if;
  update public.scan_state set conf = c, rev = rev + 1 where id;
  return team_private.scan_delta(p_rev);
end $$;

-- ประวัติของใบ (เก่าก่อน) + ใบ
create or replace function public.scan_story(p_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('label', (select jsonb_strip_nulls(to_jsonb(l) - 'chg_no') from public.scan_label l where l.id = p_id),
    'ev', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.id, 'k', e.k, 's', e.s, 'n', e.n, 'x', e.x, 'st', e.st, 'sn', e.sn, 'by', e.by, 't', e.t, 'no', e.no)) order by e.t, e.seq)
      from public.scan_ev e where e.label = p_id), '[]'::jsonb))
$$;

-- หาใบจาก Tracking / เลขออเดอร์ (บางส่วนก็ได้ อย่างน้อย 4 ตัว) ใหม่ก่อน ไม่เกิน 20
create or replace function public.scan_find(p_q text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(l) - 'up_at' - 'chg_no') order by l.up_at desc, l.id), '[]'::jsonb) from (
    select * from public.scan_label where length(btrim(p_q)) >= 4 and (strpos(code, upper(btrim(p_q))) > 0 or strpos(so, upper(btrim(p_q))) > 0) order by up_at desc, id limit 20) l
$$;

-- ── ให้สมุดกะ / ส่งผิด อ่าน (team_v27_scan_day) ─────────────────────────────────
--   อ่านอย่างเดียว ไม่แตะใบ · ยังไม่วางส่วนนี้ หน้าอื่นแค่ไม่ขึ้นตัวเลขจากยิงตรวจ
-- ยอดของแต่ละวัน + ของที่เครื่องยิงจับได้ ช่วง p_from … p_to (ไม่เกิน 62 วัน)
-- days = [{d, so: ออเดอร์, done: ตรวจครบทุกกล่อง, qty: ชิ้น}] ไม่นับใบยกเลิก / เลื่อน · ใบที่ตรวจช้ากว่าวันส่ง นับวันที่ตรวจ (ถึงตี 5 = ของวันก่อน กะบ่ายเลิกเที่ยงคืน)
-- bad  = [{t, k, l: ใบ, so, s: ที่ยิงได้, w: ที่ต้องเป็น, n: กี่ครั้ง}] ใบเดียวกันผิดแบบเดียวกันรวมเป็นแถวเดียว · names = {รหัส: ชื่อ} ของที่อยู่ใน bad · ไม่มีชื่อคน
create index if not exists scan_ev_bad on public.scan_ev (t) where k in ('size', 'item', 'over', 'cancel', 'post', 'slotbad');
create index if not exists scan_label_day on public.scan_label (day);
create or replace function public.scan_day(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v_days jsonb; v_bad jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'ช่วงวันไม่ถูก' using errcode = 'P0001'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('d', y.d, 'so', y.so, 'done', y.done, 'qty', y.qty) order by y.d), '[]'::jsonb) into v_days from (
    select x.d, count(*) so, count(*) filter (where x.ok) done, sum(x.qty) qty from (
      select max(greatest(l.day, case when l.st = 'done' then ((l.at at time zone 'UTC') + interval '2 hours')::date end)) d,
          bool_and(l.st = 'done') ok, sum((select sum((i ->> 'q')::integer) from jsonb_array_elements(l.items) i)) qty
        from public.scan_label l where l.day between p_from - 31 and p_to + 1 and l.st in ('wait', 'hold', 'done')
        group by l.day, coalesce(nullif(l.so, ''), l.code)) x
    where x.d between p_from and p_to group by x.d) y;
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(z)) order by z.t, z.l collate "C", z.k collate "C", z.s collate "C"), '[]'::jsonb) into v_bad from (
    select min(e.t) t, e.k, e.label l, nullif(l.so, '') so, e.s, e.x ->> 'want' w, count(*) n
      from public.scan_ev e left join public.scan_label l on l.id = e.label
      where e.k in ('size', 'item', 'over', 'cancel', 'post', 'slotbad') and e.no is null
        and e.t >= (p_from::timestamp - interval '7 hours') at time zone 'UTC' and e.t < (p_to::timestamp + interval '22 hours') at time zone 'UTC'
      group by e.k, e.label, l.so, e.s, e.x ->> 'want' order by 1 limit 3000) z;
  return jsonb_build_object('days', v_days, 'bad', v_bad, 'names', coalesce((select jsonb_object_agg(i.sku, i.name) from public.scan_item i
    where i.sku in (select regexp_replace(b ->> 's', '#(QA|RT)$', '') from jsonb_array_elements(v_bad) b union select regexp_replace(b ->> 'w', '#(QA|RT)$', '') from jsonb_array_elements(v_bad) b)), '{}'::jsonb));
end $$;
revoke execute on function public.scan_day(date, date) from public, anon;
grant execute on function public.scan_day(date, date) to authenticated;

-- ── บัญชีโลจิสใช้หน้าไหนได้ (team_v31_logis) ────────────────────────────────────
-- ชื่อบัญชี ถ้าหัวหน้าติ๊กเมนูนี้ให้และยังเปิดใช้งานอยู่ · ไม่ผ่าน = 42501
create or replace function team_private.logis_door(p_menu text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare g public.team_logis;
begin
  select * into g from public.team_logis where user_id = (select auth.uid()) and active;
  if not found or not (p_menu = any (g.menus)) then raise exception 'หัวหน้ายังไม่ได้เปิดเมนูนี้ให้' using errcode = '42501'; end if;
  return coalesce(nullif(g.name, ''), 'โลจิส');
end $$;

-- ── ลิงก์ให้ 3PL อัปไฟล์เอง (team_v26_scan_send) ───────────────────────────────
--   ทีมเราไม่ต้องรอใคร: ไม่มีลิงก์ / 3PL ไม่ส่ง ก็โหลดไฟล์เองได้เหมือนเดิม
-- หัวหน้าเปิด / เปลี่ยน / ปิดลิงก์ · p_token ไม่ส่ง = ดูสถานะ · '' = ปิด · รหัสใหม่ = ลิงก์เดิมใช้ไม่ได้ทันที
create or replace function public.scan_link_set(p_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); k text := btrim(p_token);
begin
  if m.role <> 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if k = '' then delete from public.scan_link where id;
  elsif k is not null then
    if length(k) not between 24 and 200 then raise exception 'รหัสลิงก์สั้นไป' using errcode = 'P0001'; end if;
    insert into public.scan_link (hash, by) values (public.team_hash(k), m.name)
      on conflict (id) do update set hash = excluded.hash, by = excluded.by, at = now(), used_at = null;
  end if;
  return coalesce((select jsonb_build_object('at', l.at, 'by', l.by, 'used', l.used_at) from public.scan_link l where l.id), '{}'::jsonb);
end $$;

-- ทีมเราเปิดดูไฟล์ที่ส่งมา (→ {id, at, who, name, labels, names, warn}) · p_drop = ไม่เอา ลบทิ้ง (หัวหน้า / หัวหน้ากะ)
create or replace function public.scan_inbox_get(p_id uuid, p_drop boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(coalesce(p_drop, false)); b public.scan_inbox;
begin
  if p_drop then
    delete from public.scan_inbox where id = p_id; update public.scan_state set rev = rev + 1 where id; return '{}'::jsonb;
  end if;
  select * into b from public.scan_inbox where id = p_id;
  if not found then raise exception 'ไฟล์นี้ถูกลบไปแล้ว' using errcode = 'P0001'; end if;
  return b.p || jsonb_build_object('id', b.id, 'at', b.at, 'who', b.who, 'name', b.name);
end $$;

-- คนนอกที่มีลิงก์ · p ว่าง = เปิดหน้า · p = {id, who, name, labels, names, warn} = ส่งไฟล์ (ส่งซ้ำ id เดิมได้ผลเดิม)
--   → {names: {รหัส: ชื่อสินค้า} ไว้แนะนำรหัส, sent: [{id, at, who, name, n, took}], cuts: เวลาตัดรอบ, now} · ไม่มีข้อมูลใบ / สต๊อก / คนในทีม ให้ดู
-- ไม่มีรหัสลิงก์แต่ล็อกอินบัญชีโลจิสที่มีเมนูส่งไฟล์ = ทำได้เหมือนกัน ชื่อคนส่งเป็นชื่อบัญชีเสมอ (team_v31_logis)
-- p = {look: [คำนำหน้าเลขงาน]} = ถามว่าเลขงานชุดนี้เคยส่งเลขไหนมาแล้ว ไว้จับออเดอร์ที่ตกหล่นข้ามไฟล์ → {runs: {คำนำหน้า: [เลข]}, seen: {คำนำหน้า: เช็กแล้วถึงเลขไหน}} ไม่แตะอะไร
create or replace function public.scan_send(p_token text, p jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text; v_labels jsonb; v_id uuid; v_look text[]; v_me text;
begin
  if btrim(coalesce(p_token, '')) = '' and (select auth.uid()) is not null then v_me := team_private.logis_door('send');
  else
    select hash into h from public.scan_link where id;
    if h is null then raise exception 'ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
    if public.team_hash(btrim(coalesce(p_token, ''))) <> h then raise exception 'ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  end if;
  if jsonb_typeof(p -> 'look') = 'array' then
    select coalesce(array_agg(left(t.v, 56)), '{}') into v_look from (select a.v from jsonb_array_elements_text(p -> 'look') a(v) where a.v <> '' limit 20) t;
    return jsonb_build_object(
      'runs', coalesce((select jsonb_object_agg(z.k, z.a) from (select y.k, jsonb_agg(y.n order by y.n) a from (
          select left(l.con, -4) k, right(l.con, 4)::integer n from public.scan_label l where l.con <> '' and left(l.con, -4) = any (v_look) and l.con ~ '\d{4}$'
          union select left(i.v ->> 'con', -4), right(i.v ->> 'con', 4)::integer from public.scan_inbox b, jsonb_array_elements(b.p -> 'labels') i(v)
            where b.at > now() - interval '3 days' and left(i.v ->> 'con', -4) = any (v_look) and i.v ->> 'con' ~ '\d{4}$') y group by y.k) z), '{}'::jsonb),
      'seen', coalesce((select jsonb_object_agg(substr(a.k, 5), a.upto) from public.scan_ack a where a.k = any (select 'con:' || t.v from unnest(v_look) t(v))), '{}'::jsonb));
  end if;
  if p is not null then
    if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    if jsonb_typeof(p -> 'labels') is distinct from 'array' or jsonb_array_length(p -> 'labels') not between 1 and 3000 then raise exception 'ไฟล์ต้องมี 1–3000 ใบ' using errcode = 'P0001'; end if;
    if length(p::text) > 1000000 then raise exception 'ไฟล์ใหญ่เกินไป' using errcode = 'P0001'; end if;
    v_id := (p ->> 'id')::uuid;
    if not exists (select 1 from public.scan_inbox where id = v_id) then
      if (select count(*) from public.scan_inbox where at > now() - interval '1 day') >= 40 then raise exception 'วันนี้ส่งครบ 40 ไฟล์แล้ว โทรหาทีม Outbound' using errcode = 'P0001'; end if;
      if exists (select 1 from jsonb_array_elements(p -> 'labels') x where team_private.scan_items(x -> 'items') is null or length(btrim(coalesce(x ->> 'id', ''))) not between 1 and 60
          or length(btrim(coalesce(x ->> 'car', ''))) not between 1 and 40) then raise exception 'ยังมีใบที่ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', upper(btrim(x.v ->> 'id')), 'code', upper(left(btrim(coalesce(x.v ->> 'code', x.v ->> 'id')), 60)), 'so', left(x.v ->> 'so', 60), 'car', btrim(x.v ->> 'car'),
          'lab', left(x.v ->> 'lab', 40), 'truck', left(x.v ->> 'truck', 60), 'day', substring(x.v ->> 'day' from '^\d{4}-\d{2}-\d{2}$'), 'items', team_private.scan_items(x.v -> 'items'), 'st', left(x.v ->> 'st', 10), 'to', substring(x.v ->> 'to' from '^\d{4}-\d{2}-\d{2}$'),
          'note', left(x.v ->> 'note', 200), 'con', nullif(left(upper(regexp_replace(btrim(coalesce(x.v ->> 'con', '')), '\s+', ' ', 'g')), 60), ''))) order by x.n) into v_labels from jsonb_array_elements(p -> 'labels') with ordinality x(v, n);
      update public.scan_state set rev = rev + 1 where id;                    -- ทุกเครื่องในทีมเห็นทันที
      insert into public.scan_inbox (id, who, name, n, p) values (v_id, left(coalesce(v_me, btrim(coalesce(p ->> 'who', ''))), 40), left(coalesce(p ->> 'name', ''), 120), jsonb_array_length(v_labels),
        jsonb_build_object('labels', v_labels,
          'names', coalesce((select jsonb_object_agg(upper(left(btrim(n.k), 60)), left(btrim(coalesce(n.v, '')), 160)) from jsonb_each_text(case when jsonb_typeof(p -> 'names') = 'object' then p -> 'names' else '{}'::jsonb end) n(k, v) where btrim(n.k) <> ''), '{}'::jsonb),
          'warn', coalesce((select jsonb_agg(left(w.v, 200)) from (select a.v from jsonb_array_elements_text(case when jsonb_typeof(p -> 'warn') = 'array' then p -> 'warn' else '[]'::jsonb end) a(v) limit 20) w), '[]'::jsonb)))
        on conflict (id) do nothing;
      delete from public.scan_inbox where at < now() - interval '14 days' or id not in (select i.id from public.scan_inbox i order by i.at desc limit 100);   -- ลิงก์หลุดก็กินที่ไม่เกินราว 100 MB
    end if;
    if v_me is null then update public.scan_link set used_at = now() where id; end if;
  end if;
  return jsonb_build_object('names', coalesce((select jsonb_object_agg(i.sku, i.name) from public.scan_item i where i.name <> ''), '{}'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'at', b.at, 'who', b.who, 'name', b.name, 'n', b.n, 'took', b.took) order by b.at desc) from
      (select i.*, (select f.at from public.scan_file f where f.id = i.id) took from public.scan_inbox i order by i.at desc limit 8) b), '[]'::jsonb),
    'cuts', coalesce((select s.conf -> 'cuts' from public.scan_state s where s.id), '{}'::jsonb), 'now', now());
end $$;
revoke execute on function public.scan_link_set(text), public.scan_inbox_get(uuid, boolean), public.scan_send(text, jsonb) from public, anon, authenticated;
grant execute on function public.scan_link_set(text), public.scan_inbox_get(uuid, boolean) to authenticated;
grant execute on function public.scan_send(text, jsonb) to anon, authenticated;

-- ── ลิงก์ให้โลจิสแจ้งยกเลิก / เลื่อนเอง (team_v28_scan_tell) ───────────────────────
--   แจ้งแล้วมีผลทันที ไม่รอทีมเรากดรับ (หยุดผิดยังแก้ได้ ส่งผิดแก้ไม่ได้) · ขอกลับมาส่ง = รอหัวหน้า / หัวหน้ากะรับ
--   เลขที่ยังไม่อยู่ในระบบ จำไว้ 14 วัน ไฟล์เข้าเมื่อไรหยุดให้เอง (scan_load) · ทีมเรากดคืนได้ทุกรายการ
-- จัดเลขที่ส่งมา: ตัวใหญ่ ไม่ซ้ำ เรียงตามที่ส่ง · ผิดรูปแบบแม้เลขเดียว = null
create or replace function team_private.scan_codes(p jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare r text[];
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 100 then return null; end if;
  if exists (select 1 from jsonb_array_elements_text(p) v where upper(btrim(coalesce(v, ''))) !~ '^[A-Z0-9][A-Z0-9/_.#-]{3,59}$') then return null; end if;
  select array_agg(y.c order by y.o) into r from (select upper(btrim(a.v)) c, min(a.o) o from jsonb_array_elements_text(p) with ordinality a(v, o) group by 1) y;
  return r;
end $$;

-- ใบนี้มีคนแจ้งยกเลิก / เลื่อนค้างไว้ไหม (ใช้ตอนใบใหม่เข้ามากับไฟล์) · ใบเดิมของเรื่องนั้นถูกคืนไปหมดแล้ว = ไม่มีผลแล้ว
create or replace function team_private.scan_told(p_id text, p_code text, p_so text) returns public.scan_note
language sql stable security definer set search_path = '' as $$
  select t from public.scan_note t
    where t.st = 'on' and t.act <> 'back' and t.code in (p_id, p_code, p_so) and t.at > now() - interval '14 days'
      and (t.to_day is null or t.to_day > team_private.bkk(now()))
      and (cardinality(t.ids) = 0 or exists (select 1 from public.scan_label l where l.id = any (t.ids) and l.st in ('cancel', 'post')))
    order by t.at desc, t.code collate "C" limit 1
$$;

-- ทำตามที่แจ้งทีละเลข · p_rev ว่าง = ดูก่อน ไม่แตะอะไร · → [{c: เลข, r, n: กี่ใบ}] (ดูก่อนมี st / to = สถานะตอนนี้ ถ้าไม่ส่งอยู่แล้ว)
--   r: stop ยังไม่แพ็ก หยุดทัน · pull หยิบหรือแพ็กแล้ว ต้องดึงออก · same เป็นแบบนั้นอยู่แล้ว · sent ตรวจจบไปวันก่อน ไม่แตะ · wait ยังไม่มีในระบบ จำไว้
--      ask ขอกลับมาส่ง รอรับ · live ยังส่งตามปกติอยู่ · none ไม่มีอะไรให้คืน
-- กติกาหยุดใบ = set-cancel / set-post ใน scan_sync (เทสต์เทียบกับ ScanCore.apply)
create or replace function team_private.scan_tell_do(p_bid uuid, p_who text, p_own boolean, p_act text, p_to date, p_codes text[], p_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text; l public.scan_label; o public.scan_note; d date := team_private.bkk(now()); v_ids text[]; v_n integer; v_live integer; v_pull boolean; v_new boolean; v_r text; v_st text; v_to date; v_out jsonb := '[]'::jsonb;
begin
  foreach c in array p_codes loop
    v_ids := '{}'; v_n := 0; v_live := 0; v_pull := false; v_new := false; v_st := null; v_to := null;
    for l in select * from public.scan_label x where x.code = c or x.so = c or x.id = c order by x.id collate "C" loop
      v_n := v_n + 1;
      if l.st in ('cancel', 'post') then v_st := l.st; v_to := l.to_day; else v_live := v_live + 1; end if;
      if p_act = 'back' then
        if l.st in ('cancel', 'post') then v_ids := v_ids || l.id; end if;
        continue;
      end if;
      if l.st = 'done' and greatest(l.day, team_private.bkk(l.at)) < d then continue; end if;
      v_ids := v_ids || l.id;
      if l.st = p_act and l.to_day is not distinct from p_to then
        if p_rev is not null and l.re is not null then update public.scan_label set re = null, rev = p_rev, up_at = now() where id = l.id; end if;      -- โลจิสยืนยันว่าไม่ส่ง = ไม่ต้องถามหัวหน้าแล้ว
        continue; end if;
      v_new := true; l.pull := l.pull or l.st = 'done' or team_private.scan_have(l.got) > 0; v_pull := v_pull or l.pull;
      if p_rev is not null then
        update public.scan_label set st = p_act, src = 'hand', pull = l.pull, re = null, why = case when l.pull and l.at is not null then why else '' end, open = null, open_by = '', to_day = p_to, rev = p_rev, up_at = now() where id = l.id;
        insert into public.scan_ev (id, label, k, x, sn, by, t)
          values (gen_random_uuid(), l.id, 'set-' || p_act, jsonb_strip_nulls(jsonb_build_object('src', 'tell', 'to', p_to)), left(case when p_own then p_who else 'โลจิส ' || p_who end, 30), p_who, now());
      end if;
    end loop;
    if v_n = 0 then
      select * into o from public.scan_note t where t.code = c and t.st = 'on' and t.act <> 'back' and cardinality(t.ids) = 0 order by t.at desc limit 1;
      if found then v_st := o.act; v_to := o.to_day; end if;
    end if;
    v_r := case when p_act = 'back' then case when cardinality(v_ids) > 0 or (v_n = 0 and v_st is not null) then 'ask' when v_n > 0 then 'live' else 'none' end
      when v_n = 0 then 'wait' when v_pull then 'pull' when v_new then 'stop' when cardinality(v_ids) > 0 then 'same' else 'sent' end;
    if p_rev is not null then
      if v_r not in ('sent', 'live', 'none') then                            -- แจ้งเรื่องเดิมใหม่ = ของเก่าจบ เหลืออันล่าสุดอันเดียว
        update public.scan_note t set st = 'off', fin = 'new', rev = p_rev where t.st = case when p_act = 'back' then 'ask' else t.st end and t.st <> 'off'
          and (t.code = c or (cardinality(t.ids) > 0 and t.ids <@ v_ids));
      end if;
      insert into public.scan_note (bid, code, who, own, act, to_day, ids, r, st, rev)
        values (p_bid, c, p_who, p_own, p_act, p_to, v_ids, v_r, case when v_r in ('sent', 'live', 'none') then 'off' when p_act = 'back' then 'ask' else 'on' end, p_rev);
    end if;
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object('c', c, 'r', v_r, 'n', v_n,
      'st', case when p_rev is null and v_live = 0 then v_st end, 'to', case when p_rev is null and v_live = 0 then v_to end));
  end loop;
  if p_rev is not null then delete from public.scan_note where at < now() - interval '30 days'; end if;
  return v_out;
end $$;

-- ก้อนที่ส่งมา → {act, to, codes, bid} ที่ใช้ได้ · ผิด = บอกเป็นไทย
create or replace function team_private.scan_tell_in(p jsonb, p_dry boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_codes text[] := team_private.scan_codes(p -> 'codes'); v_to date; d date := team_private.bkk(now());
begin
  if v_codes is null then raise exception 'ใส่เลขออเดอร์หรือเลขพัสดุ ครั้งละ 1–100 เลข' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'act', '') not in ('cancel', 'post', 'back') or (not p_dry and coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if p ->> 'act' = 'post' and coalesce(p ->> 'to', '') ~ '^\d{4}-\d\d-\d\d$' then v_to := (p ->> 'to')::date; end if;
  if v_to <= d or v_to > d + 90 then raise exception 'วันส่งใหม่ต้องเป็นพรุ่งนี้เป็นต้นไป ไม่เกิน 90 วัน' using errcode = 'P0001'; end if;
  return jsonb_build_object('codes', to_jsonb(v_codes), 'to', v_to);
end $$;

-- ผลของก้อนที่ลงไปแล้ว (ส่งซ้ำได้คำตอบเดิม)
create or replace function team_private.scan_tell_got(p_bid uuid, p_codes text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('c', t.code, 'r', t.r, 'n', cardinality(t.ids)) order by array_position(p_codes, t.code), t.code), '[]'::jsonb) from public.scan_note t where t.bid = p_bid
$$;

-- เปิด / เปลี่ยน / ปิดลิงก์ (หัวหน้า) · ไม่ส่งรหัส = ดูสถานะ · '' = ปิด
create or replace function public.scan_tell_set(p_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); k text := btrim(p_token);
begin
  if m.role <> 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if k = '' then delete from public.scan_tell_key where id;
  elsif k is not null then
    if length(k) not between 24 and 200 then raise exception 'รหัสลิงก์สั้นไป' using errcode = 'P0001'; end if;
    insert into public.scan_tell_key (hash, by) values (public.team_hash(k), m.name)
      on conflict (id) do update set hash = excluded.hash, by = excluded.by, at = now(), used_at = null;
  end if;
  return coalesce((select jsonb_build_object('at', l.at, 'by', l.by, 'used', l.used_at) from public.scan_tell_key l where l.id), '{}'::jsonb);
end $$;

-- คนนอกที่มีลิงก์ · p ว่าง = เปิดหน้า · p = {id, who, act: cancel | post | back, to: วันใหม่, codes: [เลข]} = แจ้ง · p.dry = ดูสถานะก่อน
--   → {res: [{c, r, n}], list: [{c, at, who, act, to, s}]} · list = ที่แจ้งไว้ 3 วันล่าสุด s = ตอนนี้เป็นอย่างไร (กติกาเดียวกับ ScanCore.noteNow)
--   คนที่มีลิงก์เห็นแค่สถานะของเลขที่พิมพ์มาเอง ไม่เห็นรายการออเดอร์ ของในใบ ลูกค้า หรือชื่อคนในทีม
create or replace function public.scan_tell(p_token text, p jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text; v jsonb; v_codes text[]; v_who text; v_bid uuid; v_rev bigint; v_res jsonb; v_me text;
begin
  if btrim(coalesce(p_token, '')) = '' and (select auth.uid()) is not null then v_me := team_private.logis_door('tell');      -- บัญชีโลจิส ไม่ต้องมีลิงก์ (team_v31_logis)
  else
    select hash into h from public.scan_tell_key where id;
    if h is null then raise exception 'ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
    if public.team_hash(btrim(coalesce(p_token, ''))) <> h then raise exception 'ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  end if;
  if p is not null then
    v := team_private.scan_tell_in(p, coalesce((p ->> 'dry')::boolean, false)); v_codes := array(select jsonb_array_elements_text(v -> 'codes'));
    if coalesce((p ->> 'dry')::boolean, false) then return jsonb_build_object('res', team_private.scan_tell_do(null, '', false, p ->> 'act', (v ->> 'to')::date, v_codes, null)); end if;
    v_who := left(coalesce(v_me, btrim(coalesce(p ->> 'who', ''))), 40); v_bid := (p ->> 'id')::uuid;
    if v_who = '' then raise exception 'ใส่ชื่อคนแจ้งก่อน' using errcode = 'P0001'; end if;
    update public.scan_state set rev = rev + 1 where id returning rev into v_rev;      -- ทุกเครื่องในทีมเห็นทันที + เข้าคิวทีละคำสั่ง
    if not exists (select 1 from public.scan_note where bid = v_bid) then
      if (select count(*) from public.scan_note where at > now() - interval '1 day' and not own) + cardinality(v_codes) > 300 then raise exception 'วันนี้แจ้งครบ 300 เลขแล้ว โทรหาทีม Outbound' using errcode = 'P0001'; end if;
      perform team_private.scan_tell_do(v_bid, v_who, false, p ->> 'act', (v ->> 'to')::date, v_codes, v_rev);
    end if;
    v_res := team_private.scan_tell_got(v_bid, v_codes);
    if v_me is null then update public.scan_tell_key set used_at = now() where id; end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('res', v_res)) || jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', t.code, 'at', t.at, 'who', case when t.own then 'คลัง' else t.who end, 'act', t.act, 'to', t.to_day, 's',
      case when t.act = 'back' then case when t.st = 'ask' then 'ask' when t.fin <> '' then t.fin else t.r end
        when t.st = 'off' then case when t.fin <> '' then t.fin else t.r end
        when cardinality(t.ids) = 0 then 'wait'
        when exists (select 1 from public.scan_label l where l.id = any (t.ids) and l.pull and l.st in ('cancel', 'post')) then 'pull'
        when not exists (select 1 from public.scan_label l where l.id = any (t.ids) and l.st in ('cancel', 'post')) then 'undo'
        when t.r = 'pull' then 'out' else 'stop' end)) order by t.at desc, t.code collate "C")
    from (select * from public.scan_note n where n.fin <> 'new' and n.at > now() - interval '3 days' order by n.at desc, n.code collate "C" limit 40) t), '[]'::jsonb));
end $$;

-- ทีมเราจัดการเรื่องที่แจ้ง (หัวหน้า / หัวหน้ากะ) · p = {op, b: รหัสก้อน, c: เลข, st, sn: เครื่องที่กด}
--   op take = รับกลับมาส่ง · drop = ไม่รับ · undo = คืนที่แจ้งยกเลิก / เลื่อน · add = จำเลขจากแชทที่ยังไม่มีในระบบ {id, act, to, codes}
--   คืนใบใช้เหตุการณ์ restore ของ scan_sync ตัวเดิม (กล่องยังไม่ถูกดึง = ใช้ต่อได้เลย) · กดซ้ำไม่มีผลเพิ่ม
create or replace function public.scan_note_do(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); v_op text := coalesce(p ->> 'op', ''); v jsonb; v_codes text[]; v_bid uuid; v_rev bigint; t public.scan_note; v_ids text[] := '{}'; v_ev jsonb; v_res jsonb;
begin
  if v_op not in ('take', 'drop', 'undo', 'add') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_op = 'add' then
    v := team_private.scan_tell_in(p, false); v_codes := array(select jsonb_array_elements_text(v -> 'codes')); v_bid := (p ->> 'id')::uuid;
    if p ->> 'act' = 'back' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
    if not exists (select 1 from public.scan_note where bid = v_bid) then perform team_private.scan_tell_do(v_bid, left(m.name, 40), true, p ->> 'act', (v ->> 'to')::date, v_codes, v_rev); end if;
    v_res := team_private.scan_tell_got(v_bid, v_codes);
    return team_private.scan_delta(p_rev) || jsonb_build_object('res', v_res);
  end if;

  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  select * into t from public.scan_note where bid::text = p ->> 'b' and code = p ->> 'c';
  if not found then raise exception 'ไม่พบเรื่องที่แจ้ง' using errcode = 'P0001'; end if;
  if (v_op = 'undo') <> (t.act <> 'back') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if t.st <> 'off' then
    if v_op <> 'drop' then
      select coalesce(array_agg(l.id order by l.id collate "C"), '{}') into v_ids from public.scan_label l
        where l.st in ('cancel', 'post') and case v_op when 'take' then l.code = t.code or l.so = t.code or l.id = t.code else l.id = any (t.ids) end;
      select coalesce(jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'k', 'restore', 'l', i, 't', now(), 'st', coalesce(nullif(left(p ->> 'st', 40), ''), 'web'), 'sn', coalesce(p ->> 'sn', '')) order by i collate "C"), '[]'::jsonb) into v_ev from unnest(v_ids) i;
      perform public.scan_sync(v_rev, v_ev);
    end if;
    update public.scan_note n set st = 'off', by = m.name, by_at = now(), rev = v_rev,
        fin = case when n.bid = t.bid and n.code = t.code then case v_op when 'take' then 'took' when 'drop' then 'no' else 'undo' end else 'undo' end
      where n.st <> 'off' and ((n.bid = t.bid and n.code = t.code) or (v_op = 'take' and n.act <> 'back' and (n.code = t.code or (cardinality(n.ids) > 0 and n.ids <@ v_ids))));
  end if;
  return team_private.scan_delta(p_rev);
end $$;
revoke execute on function public.scan_tell_set(text), public.scan_tell(text, jsonb), public.scan_note_do(jsonb, bigint) from public, anon, authenticated;
grant execute on function public.scan_tell_set(text), public.scan_note_do(jsonb, bigint) to authenticated;
grant execute on function public.scan_tell(text, jsonb) to anon, authenticated;

-- ── หน้างานโลจิส: ใบปะหน้า + สถานะออเดอร์ (team_v31_logis) ─────────────────────────
--   อ่านอย่างเดียว · คนในทีม หรือบัญชีโลจิสที่มีเมนู tag / stat · p_rev = เอาเฉพาะที่เปลี่ยน (0 = ทั้งหมด) · p_in = ไฟล์รอรับที่มีเนื้อในแล้ว ไม่ต้องส่งซ้ำ
--   → {rev, full, now, labels: [{id, code, so, car, lab, day, st, at, to_day, why, pull, re, items}], items: [{s, n}], inbox: [{id, at, who, name, n, labels, names}]}
--   เมนู tag เห็นของในใบเฉพาะ Best · ไม่มีเมนู stat ไม่เห็นใบของขนส่งอื่น · ไม่มีชื่อคนในทีม เครื่องที่ยิง หรือข้อมูลลูกค้า
create or replace function public.logis_data(p_rev bigint default 0, p_in jsonb default '[]'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.team_logis; v_tag boolean := true; v_stat boolean := true; s public.scan_state; v bigint; d date := team_private.bkk(now());
begin
  if (select public.team_role()) is null then
    select * into g from public.team_logis where user_id = (select auth.uid()) and active;
    v_tag := coalesce('tag' = any (g.menus), false); v_stat := coalesce('stat' = any (g.menus), false);
    if not (v_tag or v_stat) then raise exception 'หัวหน้ายังไม่ได้เปิดเมนูนี้ให้' using errcode = '42501'; end if;
  end if;
  select * into s from public.scan_state where id;
  v := case when coalesce(p_rev, 0) > s.rev or coalesce(p_rev, 0) < 0 then 0 else coalesce(p_rev, 0) end;
  return jsonb_build_object('rev', s.rev, 'full', v = 0, 'now', now(),
    'labels', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'code', nullif(l.code, l.id), 'so', l.so, 'car', l.car, 'lab', nullif(l.lab, ''), 'day', l.day, 'st', nullif(l.st, 'wait'),
        'at', case when l.st = 'done' then l.at end, 'to_day', case when l.st = 'post' then l.to_day end, 'why', case when l.st = 'hold' and l.why in ('ของหมด', 'หาของไม่เจอ', 'ของชำรุด') then l.why end,
        'pull', nullif(l.pull, false), 're', case when l.re is not null and l.st = 'cancel' then true end, 'items', case when v_tag and l.car = 'Best' then l.items end)) order by l.id collate "C") from public.scan_label l
      where l.rev > v and (v_stat or l.car = 'Best') and (v > 0 or l.pull or l.up_at > now() - interval '4 days' or (l.st <> 'done' and l.day >= d - 14))), '[]'::jsonb),
    'items', case when v_tag then coalesce((select jsonb_agg(jsonb_build_object('s', i.sku, 'n', i.name) order by i.sku collate "C") from public.scan_item i where i.rev > v), '[]'::jsonb) else '[]'::jsonb end,
    'inbox', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'at', b.at, 'who', b.who, 'name', b.name, 'n', b.n) || case when coalesce(p_in, '[]'::jsonb) ? b.id::text then '{}'::jsonb else jsonb_build_object(
        'names', case when v_tag then coalesce(b.p -> 'names', '{}'::jsonb) else '{}'::jsonb end,
        'labels', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.v -> 'id', 'code', case when x.v ->> 'code' <> x.v ->> 'id' then x.v -> 'code' end, 'so', x.v -> 'so', 'car', x.v -> 'car', 'lab', nullif(x.v ->> 'lab', ''), 'day', x.v -> 'day',
            'st', case when x.v ->> 'st' in ('cancel', 'post') then x.v -> 'st' end, 'to_day', case when x.v ->> 'st' = 'post' then x.v -> 'to' end, 'items', case when v_tag and x.v ->> 'car' = 'Best' then x.v -> 'items' end)) order by x.n)
          from jsonb_array_elements(b.p -> 'labels') with ordinality x(v, n) where v_stat or x.v ->> 'car' = 'Best'), '[]'::jsonb)) end order by b.at)
      from (select * from public.scan_inbox i where i.at > now() - interval '3 days' and not exists (select 1 from public.scan_file f where f.id = i.id) order by i.at limit 20) b), '[]'::jsonb));
end $$;
revoke execute on function public.logis_data(bigint, jsonb) from public, anon;
grant execute on function public.logis_data(bigint, jsonb) to authenticated;

-- ── เช็กแล้ว ไม่ต้องเตือนอีก (team_v29_scan_guard) · หัวหน้า / หัวหน้ากะ ────────────────
--   p_k = 'con:คำนำหน้าเลขงาน' p_v = เลข 4 ตัวสุดท้ายที่เช็กถึง · หรือ 'cut:ขนส่ง:วันที่' = วันนั้นไม่มีไฟล์
create or replace function public.scan_ok(p_k text, p_v text default '', p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); v_rev bigint;
begin
  if coalesce(p_k, '') !~ '^(con:.{1,56}|cut:.{1,40}:\d{4}-\d\d-\d\d)$' or (p_k like 'con:%' and coalesce(p_v, '') !~ '^\d{4}$') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  insert into public.scan_ack as a (k, upto, by, rev) values (p_k, case when p_k like 'con:%' then p_v else '' end, m.name, v_rev)
    on conflict (k) do update set upto = greatest(a.upto, excluded.upto), by = excluded.by, at = now(), rev = excluded.rev;
  delete from public.scan_ack where at < now() - interval '30 days';
  return team_private.scan_delta(p_rev);
end $$;

-- ── ใบหยิบของ (team_v30_scan_pick) ─────────────────────────────────────────────
-- บวก / ลบ ยอดที่ออกใบหยิบแล้วในใบ (p_sign = 1 / -1)
create or replace function team_private.scan_pk(p_labs jsonb, p_sign integer, p_rev bigint) returns void
language sql security definer set search_path = '' as $$
  update public.scan_label l set rev = p_rev, pk = (select jsonb_object_agg(z.s, z.q) from (
      select a.s, sum(a.q)::integer q from (select e.s, e.q::integer q from jsonb_each_text(l.pk) e(s, q) union all select i.s, p_sign * i.q::integer from jsonb_each_text(n.it) i(s, q)) a group by a.s) z where z.q > 0)
    from jsonb_each(p_labs) n(id, it) where l.id = n.id;
$$;

-- p = {op: new, sn: เครื่อง, sheets: [{id, kind: mix | big | small | back, x: {cars, trucks, day, g, by}, labs: {ใบ: {รหัส: ชิ้น}}}]}  ออกใบหยิบทุกใบพร้อมกัน ใบไหนไม่ผ่าน = ไม่ออกเลยสักใบ
--   back = คืนของที่หยิบมาแล้วไม่ใช้ (ใบถูกยกเลิก / ของเปลี่ยน) · x.g = ชื่อใบ
--   บัญชีโลจิสที่มีเมนู pick (team_v43_pick): ออกใบได้ ยกเลิกได้เฉพาะใบที่โลจิสออก · คืนของกับเลือกชนิดสินค้าเป็นเรื่องของคลัง
-- | {op: off, id}  ยกเลิกใบหยิบ = ของกลับไปอยู่ในยอดที่ยังไม่ออกใบ
-- | {op: kind, s: รหัส, k: big | small | ''}  สินค้านี้อยู่ใบไหน (หัวหน้า / หัวหน้ากะ) · ใช้กับใบแบบเดิม
-- | {op: strat, l: [{id, n, src, cats, z, add, cut, cars, one, mix, max}], was: รายการก่อนแก้ | null}  ตั้งกลยุทธ์หยิบของทั้งชุด เรียงตามลำดับ (หัวหน้า / หัวหน้ากะ) · was ไม่ตรงกับที่เก็บอยู่ = มีคนแก้ไปก่อน ไม่ทับ (P0409)
create or replace function public.scan_pick_do(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_op text := coalesce(p ->> 'op', ''); m jsonb; v_own boolean; d date := team_private.bkk(now()); v_rev bigint; s jsonb; k public.scan_pick; v_back boolean; v_bad integer; v_id uuid;
begin
  if v_op not in ('new', 'off', 'kind', 'strat') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_op in ('kind', 'strat') then perform team_private.scan_me(true); v_own := true; else m := team_private.ord_me(array['pick']); v_own := (m ->> 'own')::boolean; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  if v_op = 'kind' then
    if coalesce(p ->> 'k', '-') not in ('', 'big', 'small') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    update public.scan_item set kind = p ->> 'k', rev = v_rev where sku = upper(btrim(coalesce(p ->> 's', '')));
    if not found then raise exception 'ไม่พบสินค้านี้' using errcode = 'P0001'; end if;
  elsif v_op = 'strat' then
    if jsonb_typeof(p -> 'l') is distinct from 'array' or jsonb_array_length(p -> 'l') > 60 or length((p -> 'l')::text) > 120000
      or exists (select 1 from jsonb_array_elements(p -> 'l') e(v) where case when jsonb_typeof(e.v) <> 'object' then true
        else coalesce(e.v ->> 'id', '') !~ '^[0-9A-Za-z-]{1,40}$' or length(btrim(coalesce(e.v ->> 'n', ''))) not between 1 and 40 or coalesce(e.v ->> 'one', '-') not in ('', '1', '2')
          or jsonb_typeof(e.v -> 'mix') is distinct from 'boolean' or coalesce(e.v ->> 'max', '') !~ '^[0-9]{1,3}$'
          or exists (select 1 from (values ('src', 2, '^(QA|RT)$'), ('cats', 20, '^[a-z]{2,8}$'), ('z', 20, '^[0-9]{1,2}([.][0-9])?$'), ('add', 500, '^.{1,60}$'), ('cut', 500, '^.{1,60}$'), ('cars', 20, '^.{1,40}$')) t(k, n, re)
            where case when jsonb_typeof(e.v -> t.k) is distinct from 'array' then true when jsonb_array_length(e.v -> t.k) > t.n then true
              else exists (select 1 from jsonb_array_elements_text(e.v -> t.k) w(x) where w.x is null or w.x !~ t.re) end) end)
      or (select count(distinct e.v ->> 'id') from jsonb_array_elements(p -> 'l') e(v)) < jsonb_array_length(p -> 'l') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    update public.scan_state set conf = conf || jsonb_build_object('strat', jsonb_build_object('rev', v_rev, 'at', now(), 'l',
        (select coalesce(jsonb_agg(jsonb_build_object('id', e.v -> 'id', 'n', btrim(e.v ->> 'n'), 'src', e.v -> 'src', 'cats', e.v -> 'cats', 'z', e.v -> 'z', 'add', e.v -> 'add', 'cut', e.v -> 'cut', 'cars', e.v -> 'cars', 'one', e.v -> 'one', 'mix', e.v -> 'mix', 'max', e.v -> 'max') order by e.i), '[]'::jsonb)
          from jsonb_array_elements(p -> 'l') with ordinality e(v, i))))
      where id and conf -> 'strat' -> 'l' is not distinct from nullif(p -> 'was', 'null'::jsonb);
    if not found then raise exception 'มีคนเพิ่งแก้กลยุทธ์ ดูของใหม่แล้วแก้อีกครั้ง' using errcode = 'P0409'; end if;
  elsif v_op = 'off' then
    select * into k from public.scan_pick t where t.id::text = p ->> 'id' and t.at > now() - interval '3 days';
    if not found then raise exception 'ไม่พบใบหยิบนี้' using errcode = 'P0001'; end if;
    if not v_own and k."by" not like 'โลจิส%' then raise exception 'ใบนี้คลังเป็นคนออก ให้คลังยกเลิก' using errcode = 'P0001'; end if;
    if not k.off then
      perform team_private.scan_pk(k.labs, case k.kind when 'back' then 1 else -1 end, v_rev);
      update public.scan_pick set off = true, rev = v_rev where id = k.id;
    end if;
  else
    if jsonb_typeof(p -> 'sheets') is distinct from 'array' or jsonb_array_length(p -> 'sheets') not between 1 and 100 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    for s in select t.v from jsonb_array_elements(p -> 'sheets') with ordinality t(v, i) order by t.i loop
      if coalesce(s ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or coalesce(s ->> 'kind', '') not in ('mix', 'big', 'small', 'back') or (s ->> 'kind' = 'back' and not v_own)
        or jsonb_typeof(s -> 'labs') is distinct from 'object' or s -> 'labs' = '{}'::jsonb or length((s -> 'labs')::text) > 400000
        or jsonb_typeof(coalesce(s -> 'x', '{}'::jsonb)) <> 'object' or length(coalesce(s -> 'x', '{}'::jsonb)::text) > 3000 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
      v_id := (s ->> 'id')::uuid; v_back := s ->> 'kind' = 'back';
      if exists (select 1 from public.scan_pick t where t.id = v_id) then continue; end if;      -- กดซ้ำเพราะเน็ตหลุด
      if exists (select 1 from jsonb_each(s -> 'labs') n(id, it) where case when jsonb_typeof(n.it) <> 'object' or n.it = '{}'::jsonb then true
        else exists (select 1 from jsonb_each_text(n.it) i(sk, q) where i.q !~ '^[1-9][0-9]{0,2}$') end) then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
      select count(*) into v_bad from jsonb_each(s -> 'labs') n(id, it) left join public.scan_label l on l.id = n.id
        where l.id is null or (not v_back and l.st in ('done', 'cancel', 'post')) or exists (select 1 from jsonb_each_text(n.it) i(sk, q) where case when v_back then coalesce((l.pk ->> i.sk)::integer, 0) < i.q::integer
          else coalesce((l.pk ->> i.sk)::integer, 0) + i.q::integer > coalesce((select (t.v ->> 'q')::integer from jsonb_array_elements(l.items) t(v) where t.v ->> 's' = i.sk), 0) end);
      if v_bad > 0 then raise exception 'ยอดเพิ่งเปลี่ยน หรือมีเครื่องอื่นออกใบไปแล้ว ดูยอดใหม่แล้วกดอีกครั้ง' using errcode = 'P0001'; end if;
      insert into public.scan_pick (id, day, no, kind, x, labs, by, sn, rev)
        values (v_id, d, case when v_back then 0 else (select coalesce(max(t.no), 0) + 1 from public.scan_pick t where t.day = d) end, s ->> 'kind', coalesce(s -> 'x', '{}'::jsonb), s -> 'labs', m ->> 'who', left(coalesce(p ->> 'sn', ''), 30), v_rev);
      perform team_private.scan_pk(s -> 'labs', case when v_back then -1 else 1 end, v_rev);
    end loop;
    delete from public.scan_pick where at < now() - interval '30 days';
  end if;
  return case when v_own then team_private.scan_delta(p_rev) else public.ord_sync(p_rev) end;
end $$;

-- ── รายชื่อสินค้า (team_v34_items · public/team/items/) ─────────────────────────────
-- เพิ่ม / แก้หลายตัวพร้อมกัน · p = [{s: รหัส, n: ชื่อ, k: big | small | '' (ดูจากชื่อ), b: [บาร์โค้ดอื่น]}] ไม่ส่งช่องไหน = คงเดิม · p_hand = คนพิมพ์ชื่อเอง
--   → {add, chg, same, bar: บาร์โค้ดที่เพิ่ม, clash: [บาร์โค้ดที่ใช้ไม่ได้ เพราะเป็นของสินค้าอื่น / เลขใบปะหน้า]}
create or replace function team_private.scan_item_put(p jsonb, p_who text, p_hand boolean, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_add integer; v_chg integer; v_all integer; v_bar integer; v_clash text[];
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 1000 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p) a(v) where length(btrim(coalesce(a.v ->> 's', ''))) not between 1 and 60 or upper(btrim(a.v ->> 's')) like 'NOSKU-%' or coalesce(a.v ->> 'k', '') not in ('', 'big', 'small')) then
    raise exception 'รหัสสินค้าไม่ถูกต้อง' using errcode = 'P0001'; end if;
  with f as (
    select distinct on (y.s) y.s, y.n, y.k from (select upper(btrim(a.v ->> 's')) s, left(btrim(regexp_replace(coalesce(a.v ->> 'n', ''), '\s+', ' ', 'g')), 160) n, a.v ->> 'k' k, a.o from jsonb_array_elements(p) with ordinality a(v, o)) y order by y.s, y.o desc
  ), z as (
    select f.s, coalesce(nullif(f.n, ''), i.name, '') n, coalesce(f.k, i.kind, '') k, case when f.n = '' or f.n = i.name then coalesce(i.hand, false) else p_hand end h, coalesce(i.st, '') was, i.name n0, i.kind k0, i.hand h0
      from f left join public.scan_item i on i.sku = f.s
  ), w as (
    insert into public.scan_item as t (sku, name, kind, st, hand, by, at, rev) select z.s, z.n, z.k, 'ok', z.h, p_who, now(), p_rev from z where z.was <> 'ok' or (z.n, z.k, z.h) is distinct from (z.n0, z.k0, z.h0)
      on conflict (sku) do update set name = excluded.name, kind = excluded.kind, st = excluded.st, hand = excluded.hand, by = excluded.by, at = excluded.at, rev = excluded.rev
  )
  select count(*) filter (where z.was <> 'ok'), count(*) filter (where z.was = 'ok' and (z.n, z.k, z.h) is distinct from (z.n0, z.k0, z.h0)), count(*) into v_add, v_chg, v_all from z;
  if (select count(*) from public.scan_item where st = 'ok') > 10000 then raise exception 'เก็บได้ไม่เกิน 10,000 สินค้า คัดเฉพาะที่ยังขายอยู่' using errcode = 'P0001'; end if;
  -- รหัสที่เพิ่งเพิ่ม เคยถูกจับคู่เป็นบาร์โค้ดของตัวอื่น = เลิกคู่นั้น
  update public.scan_bar b set sku = null, skip = true, by = p_who, at = now(), rev = p_rev where b.sku is not null and b.code in (select upper(btrim(a.v ->> 's')) from jsonb_array_elements(p) a(v));
  with b as (
    select distinct on (x.c) x.c, x.s from (select upper(btrim(c.c)) c, upper(btrim(a.v ->> 's')) s, a.o from jsonb_array_elements(p) with ordinality a(v, o)
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(a.v -> 'b') = 'array' then a.v -> 'b' else '[]'::jsonb end) c(c)) x where length(x.c) between 1 and 60 and x.c <> x.s order by x.c, x.o
  ), z as (
    select b.c, b.s, exists (select 1 from public.scan_item i where i.sku = b.c) or exists (select 1 from public.scan_label l where l.code = b.c) or exists (select 1 from public.scan_bar o where o.code = b.c and o.sku is not null and o.sku <> b.s) no from b
  ), w as (
    insert into public.scan_bar as t (code, sku, skip, n, by, rev) select z.c, z.s, false, 0, p_who, p_rev from z where not z.no
      on conflict (code) do update set sku = excluded.sku, skip = false, by = excluded.by, at = now(), rev = excluded.rev where t.sku is distinct from excluded.sku returning 1
  )
  select (select count(*) from w), coalesce((select array_agg(z.c order by z.c collate "C") from z where z.no), '{}') into v_bar, v_clash;
  return jsonb_build_object('add', v_add, 'chg', v_chg, 'same', v_all - v_add - v_chg, 'bar', v_bar, 'clash', to_jsonb(v_clash));
end $$;

-- รูปสินค้า (team_v41_pics) · p = [{s: [รหัส], d: 'data:image/webp;base64,…'} รูปใหม่ | {s, id} ใช้รูปที่มีอยู่แล้ว | {s} เอารูปออก] รหัสเดียวกันหลายแถวใช้แถวหลัง
--   → {n: กี่รหัสที่เปลี่ยน, miss: [รหัสที่ไม่มีในระบบ]}
create or replace function team_private.scan_pic_put(p jsonb, p_who text, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_miss text[];
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 1 and 40 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p) a(v) where case when jsonb_typeof(a.v -> 's') = 'array' then jsonb_array_length(a.v -> 's') not between 1 and 500 else true end) then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p) a(v) where a.v ? 'd' and (length(coalesce(a.v ->> 'd', '')) not between 100 and 60000 or a.v ->> 'd' !~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/]+=*$')) then
    raise exception 'รูปนี้ใช้ไม่ได้ ลองรูปอื่น' using errcode = 'P0001'; end if;
  insert into public.scan_pic (id, d, by) select distinct on (z.id) z.id, z.d, p_who from (select left(encode(sha256(convert_to(a.v ->> 'd', 'UTF8')), 'hex'), 20) id, a.v ->> 'd' d from jsonb_array_elements(p) a(v) where a.v ? 'd') z order by z.id on conflict (id) do nothing;
  if exists (select 1 from jsonb_array_elements(p) a(v) where not a.v ? 'd' and a.v ->> 'id' is not null and not exists (select 1 from public.scan_pic c where c.id = a.v ->> 'id')) then raise exception 'ไม่พบรูปนี้' using errcode = 'P0001'; end if;
  with z as (
    select distinct on (y.s) y.s, y.id from (
      select upper(btrim(k.s)) s, case when a.v ? 'd' then left(encode(sha256(convert_to(a.v ->> 'd', 'UTF8')), 'hex'), 20) else a.v ->> 'id' end id, a.o from jsonb_array_elements(p) with ordinality a(v, o) cross join lateral jsonb_array_elements_text(a.v -> 's') k(s)) y order by y.s, y.o desc
  ), old as (select i.sku, i.pic from public.scan_item i join z on z.s = i.sku), w as (
    update public.scan_item i set pic = z.id, rev = p_rev from z where i.sku = z.s and i.pic is distinct from z.id returning 1
  )
  select (select count(*) from w), coalesce((select array_agg(left(z.s, 60) order by z.s collate "C") from z where not exists (select 1 from old where old.sku = z.s)), '{}') into v_n, v_miss;
  delete from public.scan_pic c where not exists (select 1 from public.scan_item i where i.pic = c.id);
  if (select count(*) from public.scan_pic) > 1000 then raise exception 'เก็บได้ไม่เกิน 1,000 รูป' using errcode = 'P0001'; end if;
  return jsonb_build_object('n', v_n, 'miss', to_jsonb(v_miss));
end $$;

-- รูปตามรหัสรูป ครั้งละไม่เกิน 40 → {รหัสรูป: data URL} · ทุกสิทธิ์ในทีม (บัญชีโลจิสไม่ได้)
create or replace function public.scan_pics(p_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select public.team_role()) is null then raise exception 'ยังไม่ได้อยู่ในทีม' using errcode = '42501'; end if;
  if jsonb_typeof(p_ids) is distinct from 'array' then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(c.id, c.d) from public.scan_pic c where c.id in (select x.v from jsonb_array_elements_text(p_ids) x(v) limit 40)), '{}'::jsonb);
end $$;

-- หัวหน้า / หัวหน้ากะ · p = {op: put, l: [ดู scan_item_put], hand} | {op: off, s: รหัส} เอาออกจากรายการ | {op: pic, l: [ดู scan_pic_put]} | {op: guard, on} กันรหัสนอกรายการตอนวางไฟล์ → scan_delta + {sum}
create or replace function public.scan_item_do(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.team_members := team_private.scan_me(true); v_op text := coalesce(p ->> 'op', ''); v_rev bigint; v_sum jsonb := '{}'::jsonb;
begin
  if v_op not in ('put', 'off', 'pic', 'guard') or (v_op = 'guard' and jsonb_typeof(p -> 'on') is distinct from 'boolean') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_op = 'guard' and p -> 'on' = 'true'::jsonb and not exists (select 1 from public.scan_item where st = 'ok') then raise exception 'ยังไม่มีสินค้าในรายการ' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  if v_op = 'put' then v_sum := team_private.scan_item_put(p -> 'l', m.name, p -> 'hand' is not distinct from 'true'::jsonb, v_rev);
  elsif v_op = 'off' then
    update public.scan_item set st = 'off', by = m.name, at = now(), rev = v_rev where sku = upper(btrim(coalesce(p ->> 's', '')));
    if not found then raise exception 'ไม่พบสินค้านี้' using errcode = 'P0001'; end if;
  elsif v_op = 'pic' then v_sum := team_private.scan_pic_put(p -> 'l', m.name, v_rev);
  else update public.scan_state set conf = conf || jsonb_build_object('guard', p -> 'on') where id;
  end if;
  return team_private.scan_delta(p_rev) || jsonb_build_object('sum', v_sum);
end $$;

-- ── หน้าออเดอร์ + วางไฟล์ ใช้ร่วมกันคลังกับโลจิส (team_v32_orders · public/team/orders/ · files/) ─────────────
--   • คลังทำได้ทุกขั้นเอง ไม่ต้องรอโลจิส · บัญชีโลจิสทำได้ตามเมนูที่หัวหน้าติ๊ก: send วางไฟล์ · tag / truck พิมพ์ใบ · tell เลื่อน ยกเลิก (scan_tell เดิม) · stat ดูอย่างเดียว
--     ไฟล์จากบัญชีโลจิสเข้าทันที ไม่ต้องกดรับ (ออเดอร์ที่ดูเหมือนส่งซ้ำยังถูกหยุดไว้รอคลังเลือกเหมือนเดิม) · ลิงก์ที่ไม่ล็อกอินยังต้องกดรับ
--   • scan_ord 1 แถว = 1 ออเดอร์ที่มีของต้องจำเพิ่มจากใบ
--       d    = ไว้พิมพ์ใบ เฉพาะ Business Idea / รถบริษัท: ชื่อ เบอร์ ที่อยู่ ยอดเก็บเงิน จุดส่ง
--       hold = แถวจากไฟล์ที่ยังขาดรหัส / จำนวน (ตัดข้อมูลลูกค้าแล้ว) ยังไม่มีใบให้ยิงจนกว่าจะแก้ครบ
--   • ข้อมูลลูกค้าอยู่ใน d กับไฟล์ PDF ของ Best เท่านั้น: อ่านผ่านฟังก์ชันได้เฉพาะคนล็อกอิน · ลบเอง 7 วันหลังวันส่ง (เลื่อน = นับวันใหม่ ไม่เกิน 30 วัน) · ไม่อยู่ในไฟล์สำรองทุกคืน
create table if not exists public.scan_ord (
  k    text primary key,                                              -- ขนส่ง|เลขออเดอร์
  car  text not null check (length(car) between 1 and 40),
  so   text not null check (length(so) between 1 and 60),
  day  date not null,                                                 -- วันที่ส่งตามไฟล์
  d    jsonb check (length(d::text) <= 12000),
  hold jsonb check (length(hold::text) <= 30000),
  at   timestamptz not null default now(),                            -- มากับไฟล์ล่าสุดเมื่อ
  by   text not null default '',
  rev  bigint not null
);
create index if not exists scan_ord_rev on public.scan_ord (rev);
-- แก้มือที่หน้าออเดอร์ (team_v37_order_edit) · ed = {f, x, log} ไม่มีข้อมูลลูกค้า
--   f   = ลายนิ้วมือของไฟล์ก่อนถูกแก้ เฉพาะช่องที่แก้ {i: ของ, t: รถ, cust, phones, addr, cod, notes, times} → วางไฟล์เดิมซ้ำแล้วเหมือน f = คงที่แก้ไว้ · ไม่เหมือน = ไฟล์มีข้อมูลใหม่ ใช้ตามไฟล์
--   x   = ใบของออเดอร์หลังแก้ [id] · h ใน f = แถวที่ข้อมูลไม่ครบซึ่งเติมให้แล้ว · log = 15 ครั้งล่าสุด [{at, by, own, t: ข้อความว่าเปลี่ยนอะไร}]
alter table public.scan_ord add column if not exists ed jsonb check (length(ed::text) <= 12000);
-- พิมพ์ใบ / แจ้งคนรถแล้ว · k = lab:ใบ | slip:วันที่ | job:วันที่:คัน | sign:… | line:… | diff:ใบ (ของไม่ตรงกับใบของ Best แต่ดูแล้ว) · sig = ลายนิ้วมือของที่พิมพ์ (เปลี่ยนหลังพิมพ์ = เตือน)
create table if not exists public.scan_print (
  k   text primary key check (k ~ '^(lab|slip|job|sign|line|diff):.{1,110}$'),
  sig text not null default '' check (length(sig) <= 40),
  at  timestamptz not null default now(),
  by  text not null default '',
  rev bigint not null
);
create index if not exists scan_print_rev on public.scan_print (rev);
-- PDF ใบปะหน้าของ Best (มีชื่อที่อยู่ลูกค้า) · pages = [{n: หน้า, c: Tracking, s: [รหัสที่ Best พิมพ์ไว้]}] · เก็บ 7 วัน
create table if not exists public.scan_pdf (
  id    uuid primary key,
  at    timestamptz not null default now(),
  by    text not null default '',
  name  text not null default '' check (length(name) <= 120),
  pages jsonb not null check (jsonb_typeof(pages) = 'array' and length(pages::text) <= 100000),
  b     bytea not null check (octet_length(b) <= 8000000),
  gone  boolean not null default false,                               -- เอาออกแล้ว (เนื้อไฟล์ลบทันที)
  rev   bigint not null
);
do $$
declare t text;
begin
  foreach t in array array['scan_ord', 'scan_print', 'scan_pdf'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ใครเรียก → {own: คนในทีม, who: ชื่อที่จด} · บัญชีโลจิสต้องมีเมนูใดเมนูหนึ่งใน p_menus
create or replace function team_private.ord_me(p_menus text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.team_members; g public.team_logis;
begin
  if (select public.team_role()) is not null then m := team_private.scan_me(); return jsonb_build_object('own', true, 'who', m.name); end if;
  select * into g from public.team_logis where user_id = (select auth.uid()) and active;
  if not found or not (g.menus && p_menus) then raise exception 'หัวหน้ายังไม่ได้เปิดเมนูนี้ให้' using errcode = '42501'; end if;
  return jsonb_build_object('own', false, 'who', left(btrim('โลจิส ' || regexp_replace(g.name, '^โลจิส\s*', '')), 40));
end $$;

-- ส่วนที่หน้าออเดอร์ได้เพิ่มจากหน้ายิงตรวจ · p_own = false คือโลจิส: ไม่เห็นชื่อคนในทีม · p_cust = เห็นข้อมูลลูกค้าไหม
create or replace function team_private.ord_more(p_v bigint, p_own boolean, p_cust boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ords', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('k', o.k, 'car', o.car, 'so', o.so, 'day', o.day, 'at', o.at, 'd', case when p_cust then o.d end, 'hold', o.hold,
        'ed', case when p_own or o.ed is null then o.ed else jsonb_set(o.ed, '{log}', coalesce((select jsonb_agg(case when (l.v ->> 'own')::boolean then l.v || '{"by": "คลัง"}'::jsonb else l.v end order by l.n) from jsonb_array_elements(o.ed -> 'log') with ordinality l(v, n)), '[]'::jsonb)) end)) order by o.k collate "C")
      from public.scan_ord o where o.rev > p_v and (p_v > 0 or o.d is not null or o.hold is not null or o.ed is not null)), '[]'::jsonb),
    'prints', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('k', t.k, 's', t.sig, 'at', t.at, 'by', case when p_own then t.by end)) order by t.k collate "C")
      from public.scan_print t where t.rev > p_v and t.at > now() - interval '12 days'), '[]'::jsonb),
    'pdfs', coalesce((select jsonb_agg(case when f.gone then jsonb_build_object('id', f.id, 'gone', true) else jsonb_build_object('id', f.id, 'at', f.at, 'by', case when p_own or f.by like 'โลจิส%' then f.by else 'คลัง' end, 'name', f.name, 'pages', f.pages) end order by f.at, f.id::text)
      from public.scan_pdf f where f.rev > p_v and (p_v > 0 or not f.gone)), '[]'::jsonb),
    'hist', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'at', h.at, 'by', case when p_own or h.by like 'โลจิส%' then h.by else 'คลัง' end, 'name', h.name,
        'n', (select jsonb_object_agg(e.k, case when jsonb_typeof(e.v) = 'array' then to_jsonb(jsonb_array_length(e.v)) else e.v end) from jsonb_each(h.n) e(k, v))) order by h.at desc, h.id::text)
      from (select * from public.scan_file x where x.rev > p_v and x.at > now() - interval '4 days' order by x.at desc limit 60) h), '[]'::jsonb))
$$;

-- เหมือน scan_sync แต่ได้ของหน้าออเดอร์ด้วย · บัญชีโลจิส (เมนูไหนก็ได้) อ่านได้อย่างเดียว ส่งเหตุการณ์ไม่ได้
--   ใบที่โลจิสได้: ไม่มีชื่อคน เครื่องที่ยิง ของที่ยิงไปแล้ว และหมายเหตุในใบ (เหลือแค่ขนาดกล่อง) · เมนู pick ได้ใบหยิบ กับยอดที่ออกใบไปแล้วในใบ (pk) ชนิดสินค้า (k) และกลยุทธ์หยิบของเพิ่ม (ดูอย่างเดียว)
create or replace function public.ord_sync(p_rev bigint default 0, p_ev jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; g public.team_logis; s public.scan_state; v bigint; d date := team_private.bkk(now()); v_pick boolean;
begin
  if (select public.team_role()) is not null then
    r := public.scan_sync(p_rev, p_ev);
    v := case when (r ->> 'full')::boolean then 0 else p_rev end;
    return r || team_private.ord_more(v, true, true) || team_private.clip_more(v, true);
  end if;
  select * into g from public.team_logis where user_id = (select auth.uid()) and active;
  if not found or cardinality(g.menus) = 0 or p_ev is distinct from '[]'::jsonb then raise exception 'หัวหน้ายังไม่ได้เปิดเมนูนี้ให้' using errcode = '42501'; end if;
  select * into s from public.scan_state where id;
  v := case when coalesce(p_rev, 0) > s.rev or coalesce(p_rev, 0) < 0 then 0 else coalesce(p_rev, 0) end; v_pick := 'pick' = any (g.menus);
  return jsonb_build_object('rev', s.rev, 'full', v = 0, 'now', now(), 'res', '[]'::jsonb,
    'conf', jsonb_strip_nulls(jsonb_build_object('trucks', s.conf -> 'trucks', 'cuts', s.conf -> 'cuts', 'cartons', s.conf -> 'cartons', 'guard', s.conf -> 'guard')),
    'labels', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'code', l.code, 'so', l.so, 'car', l.car, 'lab', nullif(l.lab, ''), 'truck', nullif(l.truck, ''), 'day', l.day, 'items', l.items, 'multi', nullif(l.multi, false), 'st', l.st,
        'at', case when l.st = 'done' or l.pull then l.at end, 'to_day', l.to_day, 'why', case when l.st = 'hold' and l.why in ('ของหมด', 'หาของไม่เจอ', 'ของชำรุด') then l.why end, 'pull', nullif(l.pull, false), 'chg', l.chg,
        'note', btrim(substring(l.note from 'ใส่กล่อง [^/]{1,12}')), 'con', nullif(l.con, ''), 'in_at', l.in_at, 'late_min', l.late_min, 're', l.re, 'pk', case when v_pick then l.pk end)) order by l.id collate "C") from public.scan_label l
      where l.rev > v and (v > 0 or l.pull or l.chg is not null or l.up_at > now() - interval '4 days' or (l.st <> 'done' and l.day >= d - 14))), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('s', i.sku, 'n', i.name, 't', nullif(i.st, ''), 'k', case when v_pick then nullif(i.kind, '') end)) order by i.sku collate "C") from public.scan_item i where i.rev > v), '[]'::jsonb),
    'inbox', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'at', b.at, 'who', b.who, 'name', b.name, 'n', b.n) order by b.at) from
      (select * from public.scan_inbox i where i.at > now() - interval '3 days' and not exists (select 1 from public.scan_file f where f.id = i.id) order by i.at limit 20) b), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('b', t.bid, 'c', t.code, 'at', t.at, 'who', case when t.own then 'คลัง' else t.who end, 'own', t.own, 'act', t.act, 'to', t.to_day, 'ids', t.ids, 'r', t.r, 'st', t.st, 'fin', t.fin)) order by t.at desc, t.code collate "C") from
      (select * from public.scan_note n where n.rev > v and (v > 0 or n.st = 'ask' or n.at > now() - interval '3 days' or (n.st = 'on' and cardinality(n.ids) = 0)) order by n.at desc, n.code collate "C" limit 200) t), '[]'::jsonb),
    'acks', coalesce((select jsonb_object_agg(a.k, a.upto) from public.scan_ack a where a.rev > v and (v > 0 or a.at > now() - interval '4 days')), '{}'::jsonb))
    || team_private.ord_more(v, false, g.menus && array['send', 'tag', 'truck']) || case when 'clip' = any (g.menus) then team_private.clip_more(v, false) else '{}'::jsonb end
    || case when v_pick then team_private.scan_strat(s.conf, v) || jsonb_build_object('picks', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', k.id, 'day', k.day, 'no', k.no, 'kind', k.kind, 'x', k.x, 'labs', case when not k.off then k.labs end, 'off', nullif(k.off, false), 'at', k.at,
        'by', case when k.by like 'โลจิส%' then k.by else 'คลัง' end)) order by k.at, k.no, k.id::text) from public.scan_pick k where k.rev > v and k.at > now() - interval '3 days'), '[]'::jsonb)) else '{}'::jsonb end;
end $$;

-- ข้อมูลลูกค้าอยู่ไม่เกิน 7 วันหลังวันส่ง · เรียกทุกครั้งที่มีไฟล์เข้า และทุกคืน (pg_cron ข้างล่าง)
create or replace function team_private.ord_prune() returns void
language plpgsql security definer set search_path = '' as $$
declare v text[];
begin
  select coalesce(array_agg(o.k), '{}') into v from public.scan_ord o where o.at < now() - interval '30 days'
    or greatest(o.day, coalesce((select max(l.to_day) from public.scan_label l where l.st = 'post' and l.car = o.car and (l.so = o.so or l.code = o.so)), o.day)) < team_private.bkk(now()) - 7;
  update public.scan_ord set d = null where k = any (v) and d is not null;
  delete from public.scan_ord where d is null and (hold is null or at < now() - interval '30 days') and at < now() - interval '1 day' and (ed is null or day < team_private.bkk(now()) - 30);
  delete from public.scan_pdf where at < now() - interval '7 days';
  delete from public.scan_print where at < now() - interval '30 days';
  delete from public.scan_ask where exp < now() - interval '60 days';                                                                        -- ตัวคลิปบนเว็บลบไปแล้วตั้งแต่หมดอายุ (scan_clip_due)
  delete from public.scan_inv where at < now() - interval '60 days';
end $$;

-- รวมที่แก้มือเข้ากับของเดิม · p = {f, x, t} (คนเรียกคิด f กับ x มาให้ครบ แทนของเดิม) · t ไม่ว่าง = จดประวัติเพิ่ม 1 บรรทัด
create or replace function team_private.ord_ed(p jsonb, p_old jsonb, p_who text, p_own boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p -> 'f', '{}'::jsonb); v_x jsonb := coalesce(p -> 'x', '[]'::jsonb); v_t text := left(btrim(coalesce(p ->> 't', '')), 240); l jsonb := coalesce(p_old -> 'log', '[]'::jsonb);
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(f) <> 'object' or jsonb_typeof(v_x) <> 'array' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if jsonb_array_length(v_x) > 60 or exists (select 1 from jsonb_array_elements(v_x) a(v) where jsonb_typeof(a.v) <> 'string' or length(a.v #>> '{}') not between 1 and 60)
    or exists (select 1 from jsonb_each(f) e(k, v) where e.k <> all (array['i', 't', 'h', 'cust', 'phones', 'addr', 'cod', 'notes', 'times']) or jsonb_typeof(e.v) <> 'string' or length(e.v #>> '{}') > 40) then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_t <> '' then l := l || jsonb_build_array(jsonb_build_object('at', now(), 'by', p_who, 'own', p_own, 't', v_t)); end if;
  if jsonb_array_length(l) > 15 then l := l - 0; end if;
  return jsonb_build_object('f', f, 'x', v_x, 'log', l);
end $$;

-- เอาไฟล์เข้า / แก้ออเดอร์ · p = {id, name, dry, edit, labels: [แบบ scan_load], names, n: {cars, ords…} ไว้โชว์ในประวัติ, ords: [{car, so, day, d, hold}]}
--   add: [{s, n}] รหัสใหม่ที่หัวหน้ากดเพิ่มเป็นสินค้าตอนวางไฟล์ (หัวหน้า / หัวหน้ากะ เท่านั้น)
--   ords[].ed = {f, x, t} แก้มือที่หน้าออเดอร์ (ord_ed) · มีคนอื่นเพิ่งแตะออเดอร์นั้นหลัง p_rev = ไม่ลงทั้งก้อน errcode P0409 (หน้าเว็บดึงของใหม่แล้วให้ดูอีกที) · วางไฟล์ก็เหมือนกันถ้ามีออเดอร์ในไฟล์เพิ่งถูกแก้มือ
--   ords: ส่งช่อง d / hold มา = แทนของเดิม (null = ลบ) ไม่ส่ง = คงเดิม · ออเดอร์ที่มีใบมาครบใน labels = เลิกค้าง (hold) ให้เอง
--   dry = ดูก่อน · edit = แก้ทีละออเดอร์จากหน้าออเดอร์ (ไม่ลงประวัติไฟล์) โลจิสที่มีเมนูวางไฟล์หรือพิมพ์ใบทำได้ · → ord_sync + {sum}
create or replace function public.ord_load(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_edit boolean := coalesce((p ->> 'edit')::boolean, false); m jsonb := team_private.ord_me(case when coalesce((p ->> 'edit')::boolean, false) then array['send', 'tag', 'truck'] else array['send'] end);
  v_rev bigint; v_sum jsonb := '{}'::jsonb; v_id uuid; x jsonb; v_car text; v_so text; nl integer; n integer; v_at timestamptz;
begin
  if jsonb_typeof(p -> 'labels') is distinct from 'array' or jsonb_typeof(p -> 'ords') is distinct from 'array' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  nl := jsonb_array_length(p -> 'labels'); n := jsonb_array_length(p -> 'ords');
  if nl > 3000 or n > 3000 or nl + n = 0 then raise exception 'ไฟล์ต้องมี 1–3000 ใบ' using errcode = 'P0001'; end if;
  if coalesce((p ->> 'dry')::boolean, false) then return jsonb_build_object('sum', case when nl > 0 then team_private.scan_load_do(p, m ->> 'who', (m ->> 'own')::boolean, null) else v_sum end); end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or length(coalesce(p -> 'n', '{}'::jsonb)::text) > 2000 or jsonb_typeof(coalesce(p -> 'n', '{}'::jsonb)) <> 'object' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  v_id := (p ->> 'id')::uuid;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  select f.n into v_sum from public.scan_file f where f.id = v_id;
  if found then return public.ord_sync(p_rev) || jsonb_build_object('sum', v_sum); end if;
  if exists (select 1 from jsonb_array_elements(p -> 'ords') a(v) cross join lateral (select btrim(a.v ->> 'car') car, upper(btrim(a.v ->> 'so')) so) y where a.v ? 'ed' and (
        exists (select 1 from public.scan_ord o where o.k = y.car || '|' || y.so and o.rev > coalesce(p_rev, 0))
        or (v_edit and exists (select 1 from public.scan_label l where (l.so = y.so or l.code = y.so) and l.car = y.car and l.rev > coalesce(p_rev, 0)))))
    or (not v_edit and exists (select 1 from public.scan_ord o where o.ed is not null and o.rev > coalesce(p_rev, 0) and o.k in
        (select btrim(a.v ->> 'car') || '|' || coalesce(nullif(upper(btrim(coalesce(a.v ->> 'so', ''))), ''), upper(btrim(a.v ->> 'code'))) from jsonb_array_elements(p -> 'labels') a(v)))) then
    raise exception 'มีคนเพิ่งเปลี่ยนออเดอร์เดียวกัน ดูอีกครั้งแล้วกดใหม่' using errcode = 'P0409'; end if;
  if jsonb_typeof(p -> 'add') = 'array' and p -> 'add' <> '[]'::jsonb then
    if coalesce((select public.team_role()), '') not in ('head', 'lead') then raise exception 'เฉพาะหัวหน้าและหัวหน้ากะเพิ่มสินค้าได้' using errcode = '42501'; end if;
    perform team_private.scan_item_put(p -> 'add', m ->> 'who', false, v_rev);
  end if;
  v_sum := case when nl > 0 then team_private.scan_load_do(p, m ->> 'who', (m ->> 'own')::boolean, v_rev) else '{}'::jsonb end;
  if nl > 0 then
    update public.scan_ord o set hold = null, rev = v_rev from (select distinct btrim(a.v ->> 'car') car, coalesce(nullif(upper(btrim(coalesce(a.v ->> 'so', ''))), ''), upper(btrim(a.v ->> 'code'))) so from jsonb_array_elements(p -> 'labels') a(v)) l
      where o.hold is not null and o.car = l.car and o.so = l.so and exists (select 1 from public.scan_label z where z.car = o.car and (z.so = o.so or z.code = o.so));
  end if;
  for x in select a.v from jsonb_array_elements(p -> 'ords') with ordinality a(v, i) order by a.i loop
    v_car := btrim(coalesce(x ->> 'car', '')); v_so := upper(btrim(coalesce(x ->> 'so', '')));
    if length(v_car) not between 1 and 40 or length(v_so) not between 1 and 60 or jsonb_typeof(coalesce(x -> 'd', 'null'::jsonb)) not in ('object', 'null') or jsonb_typeof(coalesce(x -> 'hold', 'null'::jsonb)) not in ('object', 'null')
      or length(coalesce(x -> 'd', '{}'::jsonb)::text) > 12000 or length(coalesce(x -> 'hold', '{}'::jsonb)::text) > 30000 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    insert into public.scan_ord as o (k, car, so, day, d, hold, by, rev, ed)
      values (v_car || '|' || v_so, v_car, v_so, case when coalesce(x ->> 'day', '') ~ '^\d{4}-\d\d-\d\d$' then (x ->> 'day')::date else team_private.bkk(now()) end, nullif(x -> 'd', 'null'::jsonb), nullif(x -> 'hold', 'null'::jsonb), m ->> 'who', v_rev,
        case when x ? 'ed' then team_private.ord_ed(x -> 'ed', (select t.ed from public.scan_ord t where t.k = v_car || '|' || v_so), m ->> 'who', (m ->> 'own')::boolean) end)
      on conflict (k) do update set day = excluded.day, ed = case when x ? 'ed' then excluded.ed else o.ed end, d = case when x ? 'd' then excluded.d else o.d end, hold = case when x ? 'hold' then excluded.hold else o.hold end,
        at = case when v_edit then o.at else excluded.at end, by = excluded.by, rev = excluded.rev;
  end loop;
  if not v_edit then
    select b.at into v_at from public.scan_inbox b where b.id = v_id;                                                                       -- ไฟล์จากลิงก์: ใบใช้เวลาที่เขากดส่ง
    v_sum := v_sum || jsonb_build_object('hold', (select count(*) from jsonb_array_elements(p -> 'ords') a(v) where jsonb_typeof(a.v -> 'hold') = 'object'), 'in', coalesce(v_at, now())) || coalesce(p -> 'n', '{}'::jsonb);
    insert into public.scan_file (id, by, name, n, rev) values (v_id, m ->> 'who', left(coalesce(p ->> 'name', ''), 120), v_sum, v_rev);
    perform team_private.scan_prune(); perform team_private.ord_prune();
  end if;
  return public.ord_sync(p_rev) || jsonb_build_object('sum', v_sum);
end $$;

-- จดว่าพิมพ์ใบ / แจ้งคนรถแล้ว · p = {m: [{k, s: ลายนิ้วมือ}]} ไม่เกิน 1000 · → ord_sync
create or replace function public.ord_mark(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m jsonb := team_private.ord_me(array['tag', 'truck']); v_rev bigint;
begin
  if jsonb_typeof(p -> 'm') is distinct from 'array' or jsonb_array_length(p -> 'm') not between 1 and 1000
    or exists (select 1 from jsonb_array_elements(p -> 'm') a(v) where coalesce(a.v ->> 'k', '') !~ '^(lab|slip|job|sign|line|diff):.{1,110}$' or length(coalesce(a.v ->> 's', '')) > 40) then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  insert into public.scan_print as t (k, sig, by, rev) select a.v ->> 'k', max(coalesce(a.v ->> 's', '')), m ->> 'who', v_rev from jsonb_array_elements(p -> 'm') a(v) group by 1
    on conflict (k) do update set sig = excluded.sig, at = now(), by = excluded.by, rev = excluded.rev;
  return public.ord_sync(p_rev);
end $$;

-- PDF ใบปะหน้าของ Best · p = {op: put, id, name, pages, b: base64} | {op: drop, id} → ord_sync  ·  {op: get, id} → {id, name, b}
create or replace function public.ord_pdf(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_op text := coalesce(p ->> 'op', ''); m jsonb := team_private.ord_me(array['send', 'tag', 'truck']); v_rev bigint; f public.scan_pdf; v_id uuid;
begin
  if v_op not in ('put', 'get', 'drop') or coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  v_id := (p ->> 'id')::uuid;
  if v_op = 'get' then
    select * into f from public.scan_pdf where id = v_id and not gone;
    if not found then raise exception 'ไฟล์ใบปะหน้านี้ถูกลบไปแล้ว วางใหม่อีกครั้ง' using errcode = 'P0001'; end if;
    return jsonb_build_object('id', f.id, 'name', f.name, 'b', replace(encode(f.b, 'base64'), E'\n', ''));
  end if;
  if v_op = 'put' and (jsonb_typeof(p -> 'pages') is distinct from 'array' or jsonb_array_length(p -> 'pages') not between 1 and 1000 or length((p -> 'pages')::text) > 100000 or coalesce(p ->> 'b', '') !~ '^JVBERi') then
    raise exception 'ไฟล์นี้ไม่ใช่ PDF ใบปะหน้า' using errcode = 'P0001'; end if;
  if length(p ->> 'b') > 10600000 then raise exception 'ไฟล์ PDF ใหญ่เกิน 8 MB แบ่งเป็นสองไฟล์' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  if v_op = 'drop' then update public.scan_pdf set gone = true, b = '', pages = '[]'::jsonb, name = '', rev = v_rev where id = v_id and not gone;
  else
    insert into public.scan_pdf (id, by, name, pages, b, rev) values (v_id, m ->> 'who', left(coalesce(p ->> 'name', ''), 120), p -> 'pages', decode(p ->> 'b', 'base64'), v_rev) on conflict (id) do nothing;
    perform team_private.ord_prune();
  end if;
  return public.ord_sync(p_rev);
end $$;
revoke execute on function public.ord_sync(bigint, jsonb), public.ord_load(jsonb, bigint), public.ord_mark(jsonb, bigint), public.ord_pdf(jsonb, bigint) from public, anon;
grant execute on function public.ord_sync(bigint, jsonb), public.ord_load(jsonb, bigint), public.ord_mark(jsonb, bigint), public.ord_pdf(jsonb, bigint) to authenticated;

-- ── ขอคลิปแพ็กของ (team_v33_scan_clip) ───────────────────────────────────────
-- คลิปอยู่ในโฟลเดอร์ของคอมโต๊ะ (scan-cam.js) · มีคนขอ = 1 แถวต่อออเดอร์ → คอมที่มีไฟล์เห็นใน scan_sync (asks) แล้วส่งขึ้นเอง → หน้าออเดอร์กับลิงก์เปิดดูได้
--   • ขอได้: หัวหน้า หัวหน้ากะ พนักงาน และบัญชีโลจิสที่หัวหน้าติ๊ก "ขอคลิป" · ส่งขึ้น / เอาออก: คนในทีม
--   • ไฟล์อยู่ในที่เก็บส่วนตัว 'clip' <id>/<ลำดับ>.mp4 (เกิน 45 MB แบ่งเป็น -2 … -5) · เปิดผ่านลิงก์ที่เซ็นไว้อายุ 7 วันเท่านั้น
--   • ในภาพเห็นชื่อที่อยู่ลูกค้าบนใบ: หมดอายุ 7 วันหลังคลิปแรกขึ้น · ไม่มีคลิปมาเลย 14 วัน = เลิกรอ · ตัวไฟล์ลบโดยหน้าเว็บ (scan_clip_due) เพราะ SQL ลบไฟล์ใน Storage ไม่ได้
--   • คนที่มีลิงก์ (scan/clip.html#k=tok) ไม่ต้องล็อกอิน เห็นเลขออเดอร์ เวลาแพ็ก กับคลิป ไม่มีชื่อคนในทีม · กดเอาออก = ลิงก์ใช้ไม่ได้ทันที
--   • ทั้งโปรเจกต์มีที่เก็บ 1 GB (แผนฟรี) จึงรับรวมไม่เกิน 700 MB
-- clips = [{i: ลำดับ, l: ใบ, lab, st: เครื่อง, sn: ชื่อเครื่อง, d: โฟลเดอร์, f: ชื่อไฟล์, s: วินาที, t: เริ่มอัด (ms), u: ask | up | miss, z: ขนาด, url: [ลิงก์ที่เซ็นแล้ว ทีละส่วน], why}]
create table if not exists public.scan_ask (
  k       text primary key check (length(k) between 3 and 101),       -- ขนส่ง|เลขออเดอร์ (แบบเดียวกับ scan_ord)
  id      uuid not null unique,                                       -- ชื่อโฟลเดอร์ในที่เก็บ · ขอใหม่หลังหมดอายุ = เลขใหม่
  tok     text not null unique check (tok ~ '^[0-9a-f]{64}$'),        -- รหัสในลิงก์
  clips   jsonb not null check (jsonb_typeof(clips) = 'array' and length(clips::text) <= 60000),
  at      timestamptz not null default now(),
  by      text not null default '',
  exp     timestamptz not null,
  off     boolean not null default false,
  used_n  integer not null default 0,
  used_at timestamptz,
  rev     bigint not null
);
create index if not exists scan_ask_rev on public.scan_ask (rev);
create index if not exists scan_ask_exp on public.scan_ask (exp);
alter table public.scan_ask enable row level security;
revoke all on public.scan_ask from anon, authenticated;

-- ไฟล์นี้ในที่เก็บเป็นของคลิปไหน → ask (รอไฟล์) | up (ใช้อยู่) | null (ไม่มีใครใช้แล้ว ลบได้)
create or replace function team_private.clip_at(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select c.v ->> 'u' from (select regexp_match(p_name, '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/(\d{1,4})(-[2-5])?\.(mp4|webm)$') g) n
    join public.scan_ask a on a.id = (n.g[1])::uuid and not a.off and a.exp > now()
    cross join lateral jsonb_array_elements(a.clips) c(v)
    where c.v ->> 'i' = n.g[2] and c.v ->> 'f' like '%.' || n.g[4] and c.v ->> 'u' in ('ask', 'up')
$$;
create or replace function public.scan_clip_add(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(public.team_role() in ('head', 'lead', 'staff') and team_private.clip_at(p_name) = 'ask', false) $$;
create or replace function public.scan_clip_rm(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(public.team_role() in ('head', 'lead', 'staff') and team_private.clip_at(p_name) is null, false) $$;

-- ขนาดที่ใช้ (ยังไม่ขึ้น = ประมาณจากความยาว วินาทีละ 0.2 MB)
create or replace function team_private.clip_size(p jsonb) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum(case when c ->> 'u' = 'miss' then 0 else coalesce((c ->> 'z')::numeric, (c ->> 's')::numeric * 200000) end), 0)::bigint from jsonb_array_elements(p) c
$$;

-- ส่วนที่หน้าออเดอร์ได้: คลิปที่มีคนขอ · โลจิสไม่เห็นชื่อคนในทีมกับชื่อเครื่อง
create or replace function team_private.clip_more(p_v bigint, p_own boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('clips', coalesce(jsonb_agg(case when a.off or a.exp <= now() then jsonb_build_object('k', a.k, 'off', true) else jsonb_strip_nulls(jsonb_build_object('k', a.k, 'id', a.id, 'tok', a.tok, 'at', a.at, 'exp', a.exp, 'seen', a.used_at,
      'by', case when p_own or a.by like 'โลจิส%' then a.by else 'คลัง' end,
      'c', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('i', c.v -> 'i', 'l', c.v -> 'l', 'lab', nullif(c.v ->> 'lab', ''), 'sn', case when p_own then nullif(c.v ->> 'sn', '') end, 'f', case when p_own then c.v -> 'f' end, 's', c.v -> 's', 't', c.v -> 't', 'u', c.v -> 'u', 'url', c.v -> 'url', 'why', c.v -> 'why')) order by c.o)
        from jsonb_array_elements(a.clips) with ordinality c(v, o)))) end order by a.k collate "C"), '[]'::jsonb))
  from public.scan_ask a where a.rev > p_v and (p_v > 0 or (not a.off and a.exp > now()))
$$;

-- ขอคลิป / เอาออกจากเว็บ · p = {op: ask | drop, k: ขนส่ง|เลขออเดอร์} → ord_sync
--   ขอซ้ำได้: คลิปที่รออยู่หรือขึ้นแล้วคงเดิม เพิ่มเฉพาะคลิปใหม่กับตัวที่เคยหาไฟล์ไม่เจอ · ลิงก์เดิมใช้ต่อได้
create or replace function public.scan_clip_ask(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_op text := coalesce(p ->> 'op', ''); v_k text := coalesce(p ->> 'k', ''); m jsonb; v_car text; v_so text; a public.scan_ask; v_live boolean; v_rev bigint; v_all jsonb; v_new jsonb; n integer := 0;
begin
  if v_op not in ('ask', 'drop') or v_k !~ '^[^|]{1,40}\|.{1,60}$' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_op = 'drop' then perform team_private.scan_me(); else m := team_private.ord_me(array['clip']); end if;
  perform 1 from public.scan_state where id for update;
  select * into a from public.scan_ask where k = v_k and not off and exp > now();
  v_live := found;
  if v_op = 'drop' then
    if v_live then
      update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
      update public.scan_ask set off = true, clips = '[]'::jsonb, rev = v_rev where k = v_k;
    end if;
    return public.ord_sync(p_rev);
  end if;
  v_car := split_part(v_k, '|', 1); v_so := substr(v_k, length(v_car) + 2);
  select jsonb_agg(z.c order by z.t, z.seq) into v_all from (
    select e.t, e.seq, jsonb_build_object('l', l.id, 'lab', l.lab, 'st', e.st, 'sn', e.sn, 'd', e.x -> 'd', 'f', e.x -> 'f', 's', greatest(0, least((e.x ->> 's')::numeric, 7200)), 't', e.x -> 'b') c
      from public.scan_label l join public.scan_ev e on e.label = l.id and e.k = 'clip'
      where l.car = v_car and (l.so = v_so or (l.so = '' and l.code = v_so)) and coalesce(e.x ->> 'd', '') ~ '^\d{4}-\d\d-\d\d$'
        and coalesce(e.x ->> 'f', '') ~ '^SC_[A-Za-z0-9-]{1,60}_\d{6}_\d{1,3}\.(webm|mp4)$' and jsonb_typeof(e.x -> 's') = 'number' and jsonb_typeof(e.x -> 'b') = 'number'
      order by e.t desc, e.seq desc limit 12) z;
  if v_all is null then raise exception 'ออเดอร์นี้ไม่มีคลิป ไม่ได้แพ็กที่โต๊ะที่มีกล้อง' using errcode = 'P0001'; end if;
  if v_live then select coalesce(max((c ->> 'i')::integer), 0) into n from jsonb_array_elements(a.clips) c; end if;
  select jsonb_agg(coalesce(o.c, x.v || jsonb_build_object('i', n + x.i, 'u', 'ask')) order by x.i) into v_new
    from jsonb_array_elements(v_all) with ordinality x(v, i)
    left join lateral (select y.c from jsonb_array_elements(case when v_live then a.clips else '[]'::jsonb end) y(c) where y.c ->> 'f' = x.v ->> 'f' and y.c ->> 'u' <> 'miss' limit 1) o on true;
  if v_live and v_new = a.clips then return public.ord_sync(p_rev); end if;
  if team_private.clip_size(v_new) > 400000000 then raise exception 'คลิปของออเดอร์นี้ยาวเกินไป ให้ก๊อปจากคอมโต๊ะแทน' using errcode = 'P0001'; end if;
  if (select count(*) >= 200 or coalesce(sum(team_private.clip_size(q.clips)), 0) + team_private.clip_size(v_new) > 700000000 from public.scan_ask q where not q.off and q.exp > now() and q.k <> v_k) then
    raise exception 'ที่เก็บคลิปบนเว็บเต็ม เอาคลิปที่ไม่ใช้แล้วออกก่อน' using errcode = 'P0001'; end if;
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  if v_live then update public.scan_ask set clips = v_new, rev = v_rev where k = v_k;
  else
    insert into public.scan_ask as q (k, id, tok, clips, by, exp, rev)
      values (v_k, gen_random_uuid(), replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_new, m ->> 'who', now() + interval '14 days', v_rev)
      on conflict (k) do update set id = excluded.id, tok = excluded.tok, clips = excluded.clips, at = now(), by = excluded.by, exp = excluded.exp, off = false, used_n = 0, used_at = null, rev = excluded.rev;
  end if;
  return public.ord_sync(p_rev);
end $$;

-- คอมโต๊ะบอกผล · p = {op: up, id, i, z: ขนาด, url: [ลิงก์ที่เซ็นแล้ว]} | {op: miss, id, i, why: gone | big} → scan_delta
create or replace function public.scan_clip_up(p jsonb, p_rev bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_op text := coalesce(p ->> 'op', ''); a public.scan_ask; c jsonb; v_rev bigint; v_add jsonb; v_first boolean; n integer;
begin
  perform team_private.scan_me();
  if v_op not in ('up', 'miss') or coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or coalesce(p ->> 'i', '') !~ '^\d{1,4}$' then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  perform 1 from public.scan_state where id for update;
  select * into a from public.scan_ask where id = (p ->> 'id')::uuid and not off and exp > now();
  if found then select x.v into c from jsonb_array_elements(a.clips) x(v) where x.v ->> 'i' = p ->> 'i'; end if;
  if c is null then raise exception 'ไม่ต้องส่งคลิปนี้แล้ว' using errcode = 'P0001'; end if;
  if c ->> 'u' <> 'ask' then return team_private.scan_delta(p_rev); end if;
  if v_op = 'miss' then v_add := jsonb_build_object('u', 'miss', 'why', case when p ->> 'why' = 'big' then 'big' else 'gone' end);
  else
    if coalesce(p ->> 'z', '') !~ '^[1-9]\d{0,8}$' or jsonb_typeof(p -> 'url') is distinct from 'array' or jsonb_array_length(p -> 'url') not between 1 and 5 then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
    for n in 1 .. jsonb_array_length(p -> 'url') loop
      if length(coalesce(p -> 'url' ->> (n - 1), '')) > 1500 or coalesce(p -> 'url' ->> (n - 1), '') !~ ('^https://[a-z0-9]{20}\.supabase\.co/storage/v1/object/sign/clip/' || a.id::text || '/' || (c ->> 'i')
          || case when n > 1 then '-' || n::text else '' end || '\.' || split_part(c ->> 'f', '.', 2) || '\?token=[A-Za-z0-9._-]{20,}$') then raise exception 'ลิงก์คลิปไม่ถูกต้อง' using errcode = 'P0001'; end if;
    end loop;
    v_add := jsonb_build_object('u', 'up', 'z', (p ->> 'z')::bigint, 'url', p -> 'url');
  end if;
  v_first := v_op = 'up' and not exists (select 1 from jsonb_array_elements(a.clips) x(v) where x.v ->> 'u' = 'up');
  update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
  update public.scan_ask q set rev = v_rev, exp = case when v_first then now() + interval '7 days' else q.exp end,
    clips = (select jsonb_agg(case when x.v ->> 'i' = p ->> 'i' then x.v || v_add else x.v end order by x.o) from jsonb_array_elements(q.clips) with ordinality x(v, o)) where q.id = a.id;
  return team_private.scan_delta(p_rev);
end $$;

-- ไฟล์ในที่เก็บที่ไม่มีใครใช้แล้ว (หมดอายุ / เอาออก / ส่งค้าง) → [ชื่อไฟล์] ให้หน้าเว็บลบผ่าน Storage API
create or replace function public.scan_clip_due() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform team_private.scan_me();
  return coalesce((select jsonb_agg(o.name order by o.name collate "C") from (select x.name from storage.objects x where x.bucket_id = 'clip' and team_private.clip_at(x.name) is null order by x.created_at limit 100) o), '[]'::jsonb);
end $$;

-- คนที่มีลิงก์เปิดดู (ไม่ต้องล็อกอิน) · p = {seen: เห็นไปแล้วกี่คลิป} หน้าเปิดค้างรอคลิปไม่นับซ้ำ → {so, car, exp, c: [{i, lab, s, t, u, url}]}
create or replace function public.scan_clip_open(p_token text, p jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.scan_ask; n integer; v_rev bigint;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then raise exception 'ลิงก์ไม่ถูกต้อง' using errcode = 'P0001'; end if;
  select * into a from public.scan_ask where tok = p_token;
  if not found or a.off then raise exception 'ลิงก์นี้ใช้ไม่ได้แล้ว' using errcode = 'P0001'; end if;
  if a.exp <= now() then raise exception 'ลิงก์นี้หมดอายุแล้ว' using errcode = 'P0001'; end if;
  select count(*) into n from jsonb_array_elements(a.clips) c where c ->> 'u' = 'up';
  if n > (case when coalesce(p ->> 'seen', '') ~ '^\d{1,2}$' then (p ->> 'seen')::integer else 0 end) then
    if a.used_n = 0 then update public.scan_state set rev = rev + 1 where id returning rev into v_rev; end if;                                 -- เปิดครั้งแรกเท่านั้นที่ปลุกเครื่องอื่น
    update public.scan_ask set used_n = used_n + 1, used_at = case when used_n = 0 then now() else used_at end, rev = coalesce(v_rev, rev) where k = a.k;
  end if;
  return jsonb_build_object('car', split_part(a.k, '|', 1), 'so', substr(a.k, length(split_part(a.k, '|', 1)) + 2), 'exp', a.exp,
    'c', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('i', c.v -> 'i', 'lab', nullif(c.v ->> 'lab', ''), 's', c.v -> 's', 't', c.v -> 't', 'u', c.v -> 'u', 'url', c.v -> 'url')) order by c.o) from jsonb_array_elements(a.clips) with ordinality c(v, o)), '[]'::jsonb));
end $$;
revoke execute on function public.scan_clip_ask(jsonb, bigint), public.scan_clip_up(jsonb, bigint), public.scan_clip_due(), public.scan_clip_open(text, jsonb), public.scan_clip_add(text), public.scan_clip_rm(text) from public, anon, authenticated;
grant execute on function public.scan_clip_ask(jsonb, bigint), public.scan_clip_up(jsonb, bigint), public.scan_clip_due(), public.scan_clip_add(text), public.scan_clip_rm(text) to authenticated;
grant execute on function public.scan_clip_open(text, jsonb) to anon, authenticated;

-- ที่เก็บส่วนตัว (ฐานทดสอบที่ไม่มี Storage ข้ามส่วนนี้) · อ่าน = คนในทีม · ส่งขึ้น = คลิปที่มีคนขอและยังไม่ขึ้น · ลบ = ไฟล์ที่ไม่มีใครใช้แล้ว · ไม่มีสิทธิ์แก้ / ทับไฟล์
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('clip', 'clip', false, 52428800, array['video/mp4', 'video/webm']) on conflict (id) do nothing;
  execute 'drop policy if exists clip_read on storage.objects';
  execute $q$create policy clip_read on storage.objects for select to authenticated using (bucket_id = 'clip' and (select public.team_role()) is not null)$q$;
  execute 'drop policy if exists clip_add on storage.objects';
  execute $q$create policy clip_add on storage.objects for insert to authenticated with check (bucket_id = 'clip' and public.scan_clip_add(name))$q$;
  execute 'drop policy if exists clip_drop on storage.objects';
  execute $q$create policy clip_drop on storage.objects for delete to authenticated using (bucket_id = 'clip' and public.scan_clip_rm(name))$q$;
end $$;

-- ── ไฟล์ส่ง Inventory ไปตัดสต๊อก (team_v38_order_inv) ───────────────────────────
--   ออเดอร์ที่แพ็กครบทุกกล่องแล้วเข้าไฟล์ครั้งเดียว ทำหลายไฟล์ในวันเดียวได้ ของไม่ซ้ำ · JST ไม่อยู่ในตารางนี้จึงไม่อยู่ในไฟล์ · ไม่มีข้อมูลลูกค้า
--   ใบที่เคยแจ้งแล้วของจริงเปลี่ยนทีหลัง (ยกเลิกและดึงกล่องออกแล้ว / แก้ของแล้วแพ็กใหม่) = แถว "แก้ไฟล์ก่อนหน้า" ในไฟล์ถัดไป
create table if not exists public.scan_inv (
  id   uuid primary key,                                              -- หน้าเว็บสร้างเอง กดซ้ำได้ไฟล์เดิม
  day  date not null,                                                 -- งานของวันไหน (ถึงตี 5 = ของวันก่อน)
  no   integer not null,                                              -- ครั้งที่เท่าไรของวัน
  at   timestamptz not null default now(),
  by   text not null default '',
  n    integer not null default 0,                                    -- กี่ออเดอร์
  q    integer not null default 0,                                    -- กี่ชิ้น
  list jsonb not null check (jsonb_typeof(list) = 'array'),           -- [{d: วันที่ส่ง, c: ขนส่ง, o: ออเดอร์, s: รหัส, a: 'QA' / 'Return' ถ้าไม่ได้เบิกจากของปกติ, n: ชื่อ, q}]
  fix  jsonb not null default '[]'::jsonb check (jsonb_typeof(fix) = 'array'),      -- [{d, c, o, s, n, w: เคยแจ้ง, q: ที่ถูก}]
  unique (day, no)
);
-- ใบไหนแจ้ง Inventory ไปแล้ว แจ้งว่าอะไร · items = [] คือแจ้งไปแล้วว่าไม่ได้ส่ง
create table if not exists public.scan_inv_label (
  label text primary key references public.scan_label (id) on delete cascade,
  day   date not null,                                                -- วันที่ที่ลงในไฟล์
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  at    timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['scan_inv', 'scan_inv_label'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ใบที่แพ็กแล้วหรือเคยแจ้งแล้ว มองจากไฟล์ส่ง Inventory · it = ของจริงตอนนี้ · was = ที่เคยแจ้ง
--   k = new เข้าไฟล์นี้ | next แพ็กล่วงหน้า รอวันส่ง | chg รอหัวหน้าเลือก | test ให้ผ่านเพราะทดลองระบบ (วันนี้) | part กล่องอื่นของออเดอร์ยังไม่ครบ (ของก่อนเริ่มใช้ไฟล์แรก และของทดลองวันก่อน ไม่ออกมา)
--     | fix เคยแจ้งแล้วของจริงเปลี่ยน | same เคยแจ้งแล้วเหมือนเดิม แต่ใบอื่นของออเดอร์เดียวกันเปลี่ยน (เอาไว้รวมยอด)
--   เลขใบเดิมส่งอีกรอบ (ไฟล์เลื่อนวันส่งมาวันหลัง แล้วแพ็กใหม่ โดยไม่ได้ยกเลิก / เลื่อนรอบแรก) = ของชุดใหม่ ไม่ใช่การแก้
create or replace function team_private.inv_list() returns table (id text, car text, so text, d date, k text, it jsonb, was jsonb)
language sql stable security definer set search_path = '' as $$
  with z as (select ((now() at time zone 'UTC') + interval '2 hours')::date t, team_private.bkk(now()) b),
    a0 as (select coalesce((select min(f.day) from public.scan_inv f), (select z.t from z)) d),
    o as materialized (select l.car, coalesce(nullif(l.so, ''), l.code) so, max(l.day) d from public.scan_label l, z where l.st in ('wait', 'hold') or (l.st = 'post' and l.to_day <= z.b) group by 1, 2),
    a as (select l.id, l.car, coalesce(nullif(l.so, ''), l.code) so, l.st, l.chg, l.why, l.items, greatest(l.day, ((l.at at time zone 'UTC') + interval '2 hours')::date) d, t.day td, t.items was,
        case when l.st in ('cancel', 'post') and not l.pull then '[]'::jsonb when l.st = 'done' and l.chg is null then l.items else t.items end it,
        t.label is null or (l.st = 'done' and (t.items = '[]'::jsonb or (l.day > t.day and ((l.at at time zone 'UTC') + interval '2 hours')::date > t.day      -- วันทำงาน (ถึงตี 5) ไม่ใช่วันตามปฏิทิน ไม่งั้นของที่แพ็กหลังเที่ยงคืนถูกแจ้งซ้ำ
          and not exists (select 1 from public.scan_ev e where e.label = l.id and e.k in ('set-cancel', 'set-post') and e.no is null and e.at > t.at)))) fresh
      from public.scan_label l left join public.scan_inv_label t on t.label = l.id cross join z where (l.st = 'done' and t.label is null) or t.day > z.t - 45),
    b as (select a.*, case when not a.fresh then case when a.it = a.was then 'same' else 'fix' end when a.d < a0.d or (a.why = 'ทดลองระบบ' and a.d < z.t) then 'old' when a.why = 'ทดลองระบบ' then 'test' when a.chg is not null then 'chg'
        when a.d > z.t then 'next' when exists (select 1 from o where o.car = a.car and o.so = a.so and a.d >= o.d) then 'part' else 'new' end k from a, a0, z)
  select r.id, r.car, r.so, r.d, r.k, r.it, r.was from (select b.id, b.car, b.so, case when b.fresh then b.d else b.td end d, b.k, case when b.fresh then b.items else b.it end it, case when b.fresh then '[]'::jsonb else b.was end was,
      bool_or(b.k = 'fix') over (partition by b.car, b.so, b.td) hit from b where b.k <> 'old') r where r.k <> 'same' or r.hit
$$;

-- p = {op: see ดูก่อน | make ทำไฟล์ {id} | get โหลดไฟล์เดิมอีกครั้ง {id} | skip ของก่อนวันนี้แจ้งทางอื่นไปแล้ว ไม่ต้องรวม (หัวหน้า / หัวหน้ากะ)}
--   see, skip → {day, no: ครั้งที่ถัดไป, list, fix, n: {new, next, chg, test, part} จำนวนออเดอร์, files: [{id, day, no, at, by, n, q, f: แถวที่แก้}]} · make, get → {id, day, no, at, by, n, q, list, fix}
create or replace function public.ord_inv(p jsonb default '{"op": "see"}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_op text := coalesce(p ->> 'op', ''); m public.team_members; v_id uuid; v_day date := ((now() at time zone 'UTC') + interval '2 hours')::date; v_all jsonb; v_list jsonb; v_fix jsonb; f public.scan_inv;
begin
  m := team_private.scan_me(v_op = 'skip');
  if v_op not in ('see', 'make', 'get', 'skip') or (v_op in ('make', 'get') and coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'ข้อมูลไม่ครบ' using errcode = 'P0001'; end if;
  if v_op in ('make', 'get') then v_id := (p ->> 'id')::uuid; end if;
  if v_op in ('make', 'skip') then perform 1 from public.scan_state where id for update; end if;      -- ทีละคน และไม่มีใครยิงหรือยกเลิกแทรกระหว่างทำไฟล์
  if v_op = 'skip' then
    insert into public.scan_inv_label (label, day, items) select x.id, x.d, x.it from team_private.inv_list() x where x.k = 'new' and x.d < v_day
      on conflict (label) do update set day = excluded.day, items = excluded.items, at = now();
  end if;
  if v_op = 'get' or (v_op = 'make' and exists (select 1 from public.scan_inv i where i.id = v_id)) then
    select * into f from public.scan_inv i where i.id = v_id;
    if not found then raise exception 'ไฟล์นี้ถูกลบไปแล้ว' using errcode = 'P0001'; end if;
  else
    v_all := coalesce((select jsonb_agg(to_jsonb(x)) from team_private.inv_list() x), '[]'::jsonb);      -- อ่านครั้งเดียว ทุกส่วนของไฟล์มาจากภาพเดียวกัน
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('d', r.d, 'c', r.car, 'o', r.so, 's', regexp_replace(r.s, '#(QA|RT)$', ''), 'a', case when r.s like '%#QA' then 'QA' when r.s like '%#RT' then 'Return' end, 'n', r.n, 'q', r.q)) order by r.d, r.car collate "C", r.so collate "C", r.s collate "C"), '[]'::jsonb) into v_list from (
      select x.d, x.car, x.so, i.v ->> 's' s, coalesce(t.name, '') n, sum((i.v ->> 'q')::integer) q from jsonb_to_recordset(v_all) x(car text, so text, d date, k text, it jsonb) cross join lateral jsonb_array_elements(x.it) i(v) left join public.scan_item t on t.sku = regexp_replace(i.v ->> 's', '#(QA|RT)$', '')
        where x.k = 'new' group by 1, 2, 3, 4, 5) r;
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('d', r.d, 'c', r.car, 'o', r.so, 's', regexp_replace(r.s, '#(QA|RT)$', ''), 'a', case when r.s like '%#QA' then 'QA' when r.s like '%#RT' then 'Return' end, 'n', r.n, 'w', r.w, 'q', r.q)) order by r.d, r.car collate "C", r.so collate "C", r.s collate "C"), '[]'::jsonb) into v_fix from (
      select x.d, x.car, x.so, i.s, coalesce(t.name, '') n, sum(i.w) w, sum(i.q) q from jsonb_to_recordset(v_all) x(car text, so text, d date, k text, it jsonb, was jsonb)
        cross join lateral (select v ->> 's' s, (v ->> 'q')::integer w, 0 q from jsonb_array_elements(x.was) v union all select v ->> 's', 0, (v ->> 'q')::integer from jsonb_array_elements(x.it) v) i left join public.scan_item t on t.sku = regexp_replace(i.s, '#(QA|RT)$', '')
        where x.k in ('fix', 'same') group by 1, 2, 3, 4, 5 having sum(i.w) <> sum(i.q)) r;
    if v_op <> 'make' then
      return jsonb_build_object('day', v_day, 'no', (select coalesce(max(i.no), 0) + 1 from public.scan_inv i where i.day = v_day), 'list', v_list, 'fix', v_fix,
        'n', '{"new": 0, "next": 0, "chg": 0, "test": 0, "part": 0}'::jsonb || coalesce((select jsonb_object_agg(y.k, y.c) from (select x.k, count(distinct (x.car, x.so)) c from jsonb_to_recordset(v_all) x(car text, so text, k text) where x.k in ('new', 'next', 'chg', 'test', 'part') group by x.k) y), '{}'::jsonb),
        'files', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'day', i.day, 'no', i.no, 'at', i.at, 'by', i.by, 'n', i.n, 'q', i.q, 'f', jsonb_array_length(i.fix)) order by i.day desc, i.no desc) from (select * from public.scan_inv x order by x.day desc, x.no desc limit 20) i), '[]'::jsonb));
    end if;
    if v_list = '[]'::jsonb and v_fix = '[]'::jsonb then raise exception 'ยังไม่มีของใหม่ให้ส่ง' using errcode = 'P0001'; end if;
    insert into public.scan_inv (id, day, no, by, n, q, list, fix) values (v_id, v_day, (select coalesce(max(i.no), 0) + 1 from public.scan_inv i where i.day = v_day), m.name,
      (select count(distinct (v ->> 'c', v ->> 'o')) from jsonb_array_elements(v_list) v), (select coalesce(sum((v ->> 'q')::integer), 0) from jsonb_array_elements(v_list) v), v_list, v_fix) returning * into f;
    insert into public.scan_inv_label (label, day, items) select x.id, x.d, x.it from jsonb_to_recordset(v_all) x(id text, d date, k text, it jsonb) where x.k in ('new', 'fix')
      on conflict (label) do update set day = excluded.day, items = excluded.items, at = now();
  end if;
  return jsonb_build_object('id', f.id, 'day', f.day, 'no', f.no, 'at', f.at, 'by', f."by", 'n', f.n, 'q', f.q, 'list', f.list, 'fix', f.fix);
end $$;
revoke execute on function public.ord_inv(jsonb) from public, anon;
grant execute on function public.ord_inv(jsonb) to authenticated;

-- ── ลิงก์เช็กสถานะให้เซล / แอดมิน (team_v42_see) ────────────────────────────────
-- คนที่มีลิงก์ (orders/check.html#k=รหัส) วางเลขออเดอร์หรือ Tracking แล้วเห็นเองว่าถึงไหน · ดูอย่างเดียว ไม่ต้องล็อกอิน
--   • เห็นเฉพาะเลขที่พิมพ์มาตรงทั้งเลข: ขนส่ง วันส่ง สถานะ เวลาแพ็ก Tracking เวลานัด — ไม่มีของในใบ ชื่อ เบอร์ ที่อยู่ลูกค้า ชื่อคนในทีม และไม่มีทางดูทั้งรายการ
--   • เก็บรหัสเต็มไว้ (ไม่ใช่ค่าแฮช) เพราะคนในทีมกับโลจิสต้องคัดลอกส่งต่อได้จากทุกเครื่อง · สร้าง เปลี่ยน ปิด = หัวหน้าเท่านั้น เปลี่ยนแล้วลิงก์เดิมใช้ไม่ได้ทันที
create table if not exists public.scan_see_key (
  id      boolean primary key default true check (id),
  tok     text not null check (length(tok) between 24 and 200),
  at      timestamptz not null default now(),
  by      text not null default '',
  used_at timestamptz,
  day     date,                                                       -- นับของวันไหน
  n       integer not null default 0,                                 -- วันนั้นมีคนกดเช็กกี่ครั้ง (ไม่นับที่หน้าเว็บดึงใหม่เอง)
  mn      timestamptz,
  hit     integer not null default 0                                  -- นาทีนั้นถามไปกี่เลข กันคนไล่ดูดเลข
);
alter table public.scan_see_key enable row level security;
revoke all on public.scan_see_key from anon, authenticated;

-- สถานะของเลขเดียว → [{so, car, k, day, …}] รอบล่าสุดก่อน · ไม่มีในระบบ = []
--   k: wait รอแพ็ก (ok / n แพ็กไปกี่กล่อง, busy กำลังแพ็ก) · done แพ็กแล้ว (at) · stuck ติดปัญหา (why: ของหมด หาของไม่เจอ ของชำรุด | dup เลขซ้ำ | chg ของเปลี่ยนหลังแพ็ก) · data ข้อมูลไม่ครบ
--      post เลื่อน (to) · off ยกเลิก · erp JST (มีแค่ใบงานคนรถ) · ask = ขอกลับมาส่งแล้วรอคลังรับ · pre = แจ้งไว้ก่อนไฟล์เข้า
-- ใบไหนเป็นของรอบนี้ใช้กติกาเดียวกับ OrdCore.build (เทสต์เทียบกัน)
create or replace function team_private.see_of(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d date := team_private.bkk(now()); c text := regexp_replace(p_code, '-B\d{1,2}$', ''); g record; a record; o public.scan_ord; t public.scan_note; k text; v jsonb := '[]'::jsonb;
begin
  for g in select y.car, y.so, max(y.day) from (
      select l.car, coalesce(nullif(l.so, ''), l.code) so, l.day from public.scan_label l where l.code in (p_code, c) or l.so in (p_code, c) or l.id = p_code
      union all select x.car, x.so, x.day from public.scan_ord x where x.k in ('KEX|' || c, 'Best|' || c, 'Business Idea|' || c, 'รถบริษัท|' || c)
        and (x.hold is not null or jsonb_path_exists(x.d, '$.p[*].u.jst ? (@ == true)'))) y group by 1, 2 order by 3 desc, 1 limit 5
  loop
    with l as (select x.*, x.re is not null and x.st = 'cancel' held, x.st in ('wait', 'hold', 'done') or (x.st = 'post' and x.to_day <= d) live,
        x.re ->> 'st' in ('wait', 'hold') and exists (select 1 from public.scan_label w where w.id = x.re ->> 'l' and w.st in ('cancel', 'post') and w.re is null) twin      -- ใบคู่ที่รอเลือก แต่ใบเดิมถูกยกเลิก / เลื่อนไปแล้ว
      from public.scan_label x where x.car = g.car and (x.so = g.so or (x.so = '' and x.code = g.so))),
    z as (select coalesce(bool_or(live and not held and st <> 'done'), false) open, max(day) filter (where live and not held and st <> 'done') last, coalesce(bool_or(held and twin is not true), false) re from l),
    u as (select l.*, case when z.re and not z.open then l.held and l.twin is not true else l.live and not l.held and (not z.open or l.st <> 'done' or l.day >= z.last or team_private.bkk(l.at) >= z.last) end use, z.re and not z.open stop from l, z)      -- เคยส่งแล้วมีใบใหม่รอเลือก = พูดถึงใบใหม่
    select count(*) n0, count(*) filter (where use) n, count(*) filter (where use and st = 'done') ok, coalesce(bool_or(stop), false) stop, coalesce(bool_or(use and open is not null), false) busy, coalesce(bool_or(use and st = 'hold'), false) hold,
      coalesce(bool_or(use and chg is not null), false) chg, max(at) filter (where use and st = 'done') as at, max(why) filter (where use and st = 'hold' and why in ('ของหมด', 'หาของไม่เจอ', 'ของชำรุด')) why,
      bool_or(st = 'post' and not held) post, max(to_day) filter (where st = 'post' and not held) to_day, coalesce(max(greatest(day, case when st = 'post' then to_day end)) filter (where use), max(day)) as day,
      coalesce(array_agg(distinct code) filter (where code <> g.so and (use or not exists (select 1 from u q where q.use))), '{}') trk into a from u;
    o := null; select * into o from public.scan_ord x where x.k = g.car || '|' || g.so;
    t := null; select * into t from public.scan_note n where n.code = any (a.trk || g.so) and ((n.act = 'back' and n.st = 'ask') or (n.act <> 'back' and n.st = 'on')) order by n.act = 'back' desc, n.at desc limit 1;
    k := case when a.n0 = 0 then case when o.hold is null then 'erp' when t.act in ('cancel', 'post') then case t.act when 'post' then 'post' else 'off' end else 'data' end
      when a.stop then 'stuck' when a.n = 0 then case when a.post then 'post' else 'off' end when a.chg then 'stuck' when a.ok = a.n then 'done' when a.hold then 'stuck' else 'wait' end;
    v := v || jsonb_strip_nulls(jsonb_build_object('so', g.so, 'car', g.car, 'k', k, 'day', coalesce(a.day, o.day), 'trk', case when cardinality(a.trk) > 0 then to_jsonb(a.trk) end,
      'at', case when k = 'done' then a.at end, 'to', case when k = 'post' then coalesce(a.to_day, t.to_day) end, 'n', case when k = 'wait' and a.ok > 0 then a.n end, 'ok', case when k = 'wait' and a.ok > 0 then a.ok end, 'busy', case when k = 'wait' and a.busy then true end,
      'why', case when k <> 'stuck' then null when a.stop then 'dup' when a.chg then 'chg' else a.why end, 'ask', case when k in ('post', 'off') and t.act = 'back' then true end,
      'appt', case when k in ('wait', 'done', 'erp') and g.car = 'รถบริษัท' then substring(o.d #>> '{p,0,s,times,0}' from '^\d{2}\.\d{2}$') end));
  end loop;
  if v = '[]'::jsonb then
    select * into t from public.scan_note n where n.code in (p_code, c) and n.st = 'on' and n.act <> 'back' and cardinality(n.ids) = 0 order by n.at desc limit 1;
    if found then v := jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('so', t.code, 'k', case t.act when 'post' then 'post' else 'off' end, 'to', t.to_day, 'pre', true))); end if;
  end if;
  return v;
end $$;

-- คนในทีมกับโลจิสที่ดูสถานะได้ = ดูลิงก์ไว้คัดลอก · ส่งรหัสมา = เปิด / เปลี่ยน · '' = ปิด (หัวหน้าเท่านั้น)
create or replace function public.scan_see_set(p_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb := team_private.ord_me(array['stat']); v_tok text := btrim(p_token); d date := team_private.bkk(now());
begin
  if v_tok is not null then
    if (select public.team_role()) is distinct from 'head' then raise exception 'เฉพาะหัวหน้า' using errcode = '42501'; end if;
    if v_tok = '' then delete from public.scan_see_key where id;
    else
      if length(v_tok) not between 24 and 200 then raise exception 'รหัสลิงก์สั้นไป' using errcode = 'P0001'; end if;
      insert into public.scan_see_key (tok, by) values (v_tok, v ->> 'who') on conflict (id) do update set tok = excluded.tok, by = excluded.by, at = now(), used_at = null, day = null, n = 0, mn = null, hit = 0;
    end if;
  end if;
  return coalesce((select jsonb_strip_nulls(jsonb_build_object('tok', s.tok, 'at', s.at, 'used', s.used_at, 'n', case when s.day = d then s.n else 0 end)) from public.scan_see_key s where s.id), '{}'::jsonb);
end $$;

-- คนที่มีลิงก์ · p ว่าง = เปิดหน้า · p = {codes: [เลข ไม่เกิน 50], auto: หน้าเว็บดึงใหม่เอง} → {now, trucks: เวลารถวันนี้, res: [{c, o: [ผลของ see_of]}]} · ไม่แตะออเดอร์เลย
create or replace function public.scan_see(p_token text, p jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tok text; v text[]; d date := team_private.bkk(now()); m timestamptz := date_trunc('minute', now());
begin
  select s.tok into v_tok from public.scan_see_key s where s.id;
  if not found then raise exception 'ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  if v_tok <> btrim(coalesce(p_token, '')) then raise exception 'ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound' using errcode = 'P0001'; end if;
  if p is null then return jsonb_build_object('now', now(), 'res', '[]'::jsonb); end if;
  v := team_private.scan_codes(p -> 'codes');
  if v is null or cardinality(v) > 50 then raise exception 'วางเลขได้ครั้งละ 1–50 เลข' using errcode = 'P0001'; end if;
  update public.scan_see_key s set used_at = case when p -> 'auto' = 'true'::jsonb then s.used_at else now() end, day = d, n = case when s.day = d then s.n else 0 end + case when p -> 'auto' = 'true'::jsonb then 0 else 1 end,
    mn = m, hit = case when s.mn = m then s.hit else 0 end + cardinality(v) where s.id and (s.mn is distinct from m or s.hit + cardinality(v) <= 1000);      -- เซล 50 คนเปิดค้างไว้พร้อมกันก็ยังไม่ชน

  if not found then raise exception 'ตอนนี้มีคนเช็กพร้อมกันเยอะ รอ 1 นาทีแล้วกดใหม่' using errcode = 'P0001'; end if;
  return jsonb_build_object('now', now(), 'trucks', coalesce((select s.conf -> 'trucks' from public.scan_state s where s.id), '{}'::jsonb),
    'res', (select jsonb_agg(jsonb_build_object('c', x.c, 'o', team_private.see_of(x.c)) order by x.i) from unnest(v) with ordinality x(c, i)));
end $$;
revoke all on function team_private.see_of(text) from public;
revoke execute on function public.scan_see_set(text), public.scan_see(text, jsonb) from public, anon, authenticated;
grant execute on function public.scan_see_set(text) to authenticated;
grant execute on function public.scan_see(text, jsonb) to anon, authenticated;

-- ── ผลของแอป (team_v46_proof · หน้า KPI ทีม แท็บผลของแอป) ──────────────────────────
--   ทุกอย่างมาจากการยิงที่ทำอยู่แล้ว ไม่มีใครต้องกรอกเพิ่ม · ไม่มีชื่อคน · เลขออเดอร์เก็บไว้ ชื่อลูกค้าไม่เก็บ
--   scan_sum = ยอดของวันที่ผ่านไป 10 วันแล้ว (ใบถูกลบที่ 90 วัน เวลารถเปลี่ยนทีหลังได้ ผลเดือนเก่าต้องไม่เปลี่ยน)
create table if not exists public.scan_sum (
  d  date primary key,
  v  jsonb not null check (jsonb_typeof(v) = 'object'),
  at timestamptz not null default now()
);
alter table public.scan_sum enable row level security;
revoke all on public.scan_sum from anon, authenticated;

-- ยอดของแต่ละวันจากใบจริง (เฉพาะวันที่มีอะไรเกิดขึ้น) · นับเป็นออเดอร์ ไม่ใช่กล่อง · ไม่นับใบยกเลิก / เลื่อน · วัน = ถึงตี 5 ยังเป็นของวันก่อน (กติกาเดียวกับ scan_day)
--   scan ยิงครบทุกชิ้น · pass หัวหน้าให้ผ่านโดยไม่ได้ยิงครบ · hand ใน scan มีชิ้นที่กดนับเอง · h {ชั่วโมง: [scan, pass]}        นับวันที่ตรวจเสร็จ
--   left เลยวันส่งแล้วยังไม่มีใครยิง (เสร็จช้ากว่า 7 วันก็นับเป็น left ยอดที่เก็บไปแล้วจะได้ไม่ขยับ) · car {ขนส่ง: [ยิงครบ, เสร็จหลังรถออก | null = ไม่ได้ตั้งเวลารถ]}   นับวันที่ส่ง
--   bad [{t, k, o ออเดอร์, s ที่ยิงได้, w ที่ต้องเป็น, n ครั้ง}] · over ยิงเกินกี่ครั้ง · loose ของที่ไม่มีใบไหนใช้กี่ครั้ง                      นับวันที่ยิง
create or replace function team_private.scan_sum_of(p_from date, p_to date) returns table (d date, v jsonb)
language sql stable set search_path = '' as $$
  with g as (
    select l.day, min(l.car collate "C") car, bool_and(l.st = 'done') ok, max(l.at) fin,
        bool_or(exists (select 1 from jsonb_array_elements(l.items) i where coalesce((l.got ->> (i ->> 's'))::integer, 0) < (i ->> 'q')::integer)) short,
        bool_or(exists (select 1 from public.scan_ev e where e.label = l.id and e.k = 'hand' and e.no is null)) hand
      from public.scan_label l where l.day between p_from - 7 and p_to + 62 and l.st in ('wait', 'hold', 'done')
      group by l.day, coalesce(nullif(l.so, ''), l.code)
  ), o as (
    select g.day, g.car, g.short, g.hand, g.fin, case when g.ok and z.fd <= g.day + 7 then z.fd end f,
        case when s.t ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (g.day + s.t::time) at time zone 'Asia/Bangkok' end lim
      from g cross join lateral (select ((g.fin at time zone 'UTC') + interval '2 hours')::date fd) z
        left join lateral (select x.conf -> 'trucks' ->> g.car t from public.scan_state x where x.id) s on true
  ), a as (
    select o.f d, count(*) filter (where not o.short) scan, count(*) filter (where o.short) pass, count(*) filter (where o.hand and not o.short) hand from o where o.f between p_from and p_to group by 1
  ), h as (
    select x.f d, jsonb_object_agg(x.hr, jsonb_build_array(x.a, x.b)) v from (
      select o.f, extract(hour from o.fin at time zone 'Asia/Bangkok')::integer hr, count(*) filter (where not o.short) a, count(*) filter (where o.short) b from o where o.f between p_from and p_to group by 1, 2) x group by 1
  ), b as (
    select o.day d, count(*) n from o where o.f is null and o.day between p_from and p_to and o.day < team_private.bkk(now()) group by 1
  ), c as (
    select x.day d, jsonb_object_agg(x.car, jsonb_build_array(x.n, x.late)) v from (
      select o.day, o.car, count(*) n, case when count(o.lim) > 0 then count(*) filter (where o.fin > o.lim) end late from o where o.f is not null and not o.short and o.day between p_from and p_to group by 1, 2) x group by 1
  ), e as (
    select ((ev.t at time zone 'UTC') + interval '2 hours')::date d, ev.t, ev.k, ev.label, coalesce(nullif(l.so, ''), l.code) o, ev.s, ev.x ->> 'want' w
      from public.scan_ev ev left join public.scan_label l on l.id = ev.label
      where ev.k in ('size', 'item', 'over', 'cancel', 'post', 'slotbad') and ev.no is null
        and ev.t >= (p_from::timestamp - interval '2 hours') at time zone 'UTC' and ev.t < (p_to::timestamp + interval '22 hours') at time zone 'UTC'
  ), q as (
    select e.d, count(*) filter (where e.k = 'over') ov, count(*) filter (where e.k <> 'over' and e.o is null) loose from e group by 1
  ), r as (
    select x.d, jsonb_agg(jsonb_strip_nulls(to_jsonb(x) - 'd') order by x.t, x.o collate "C", x.k collate "C", x.s collate "C", x.w collate "C") v from (
      select e.d, min(e.t) t, e.k, e.o, e.s, e.w, count(*) n from e where e.k <> 'over' and e.o is not null group by e.d, e.k, e.o, e.s, e.w) x group by 1
  )
  select y.d::date, jsonb_build_object('scan', coalesce(a.scan, 0), 'pass', coalesce(a.pass, 0), 'hand', coalesce(a.hand, 0), 'left', coalesce(b.n, 0), 'h', coalesce(h.v, '{}'::jsonb), 'car', coalesce(c.v, '{}'::jsonb),
      'bad', coalesce(r.v, '[]'::jsonb), 'over', coalesce(q.ov, 0), 'loose', coalesce(q.loose, 0))
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') y(d)
      left join a on a.d = y.d::date left join h on h.d = y.d::date left join b on b.d = y.d::date left join c on c.d = y.d::date left join q on q.d = y.d::date left join r on r.d = y.d::date
    where a.d is not null or b.d is not null or c.d is not null or q.d is not null
$$;

-- เก็บยอดของวันที่ผ่านไป 10 วันแล้วและยังไม่ได้เก็บ (เรียกจาก scan_prune ก่อนลบใบ) · เก็บแล้วไม่แก้อีก
create or replace function team_private.scan_sum_keep() returns void
language plpgsql set search_path = '' as $$
declare v_to date := team_private.bkk(now()) - 10; v_from date;
begin
  select coalesce((select max(s.d) + 1 from public.scan_sum s), (select min(l.day) - 31 from public.scan_label l)) into v_from;
  if v_from is null or v_from > v_to then return; end if;
  insert into public.scan_sum (d, v) select x.d, x.v from team_private.scan_sum_of(v_from, v_to) x on conflict (d) do nothing;
end $$;

-- หัวหน้า / หัวหน้ากะ / ดูอย่างเดียว: ยอดรายวันช่วง p_from … p_to (ไม่เกิน 100 วัน) → {days: [{d, …ยอดของวัน}], names: {รหัส: ชื่อ} ของที่อยู่ใน bad, trucks: เวลารถตอนนี้}
create or replace function public.scan_proof(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from date; v_days jsonb;
begin
  if coalesce(public.team_role(), '') not in ('head', 'lead', 'viewer') then raise exception 'เฉพาะหัวหน้า' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then raise exception 'ช่วงวันไม่ถูก' using errcode = 'P0001'; end if;
  select min(y.d)::date into v_from from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') y(d) where not exists (select 1 from public.scan_sum s where s.d = y.d::date);
  select coalesce(jsonb_agg(jsonb_build_object('d', z.d) || z.v order by z.d), '[]'::jsonb) into v_days from (
    select s.d, s.v from public.scan_sum s where s.d between p_from and p_to
    union all select x.d, x.v from team_private.scan_sum_of(v_from, p_to) x where v_from is not null and not exists (select 1 from public.scan_sum s where s.d = x.d)) z;
  return jsonb_build_object('days', v_days, 'trucks', coalesce((select x.conf -> 'trucks' from public.scan_state x where x.id), '{}'::jsonb), 'names', coalesce((select jsonb_object_agg(i.sku, i.name) from public.scan_item i
    where i.sku in (select regexp_replace(k.s, '#(QA|RT)$', '') from jsonb_array_elements(v_days) y cross join jsonb_array_elements(y -> 'bad') b cross join lateral (values (b ->> 's'), (b ->> 'w')) k(s))), '{}'::jsonb));
end $$;
revoke execute on function public.scan_proof(date, date) from public, anon;
grant execute on function public.scan_proof(date, date) to authenticated;

-- ── สำรองและกู้ออเดอร์กับประวัติยิงตรวจ (team_v45_scan_backup) ──────────────────────
--   ก้อนในไฟล์สำรอง (รูปเดียวกับก้อนของ team_kv): scan/label/เดือน · scan/ev/เดือน (30 วันหลังสุด ที่เก่ากว่านั้นอยู่ในไฟล์ของคืนก่อน ๆ)
--     · scan/ord | item | bar | note | pick | print | file | inv | invl | sum | conf
--   ไม่เอา: ข้อมูลลูกค้า (scan_ord.d กับลายนิ้วมือของมันใน ed.f · PDF ใบปะหน้า) เพราะระบบลบเองใน 7 วัน แต่ไฟล์สำรองอยู่ 60 วัน
--     · รหัสของลิงก์ · ไฟล์ที่ยังไม่กดรับ · รูปสินค้า · คลิป
--   คอลัมน์ที่ว่างไม่ใส่ ตารางมีคอลัมน์เพิ่มทีหลังก็กู้ไฟล์เก่าได้ (ช่องที่ไฟล์ไม่มีใช้ค่าตั้งต้น)
create or replace function team_private.scan_rows() returns jsonb
language sql stable set search_path = '' as $$
  with r (k, v, at) as (
    select 'scan/label/' || to_char(l.day, 'YYYY-MM'), jsonb_agg(jsonb_strip_nulls(to_jsonb(l)) - '{rev,open,open_by}'::text[] order by l.id collate "C"), max(l.up_at) from public.scan_label l group by 1
    union all select 'scan/ev/' || to_char(team_private.bkk(e.at), 'YYYY-MM'), jsonb_agg(jsonb_strip_nulls(to_jsonb(e)) - 'seq' order by e.seq), max(e.at) from public.scan_ev e where e.at > now() - interval '30 days' group by 1
    union all select 'scan/ord', jsonb_agg(jsonb_strip_nulls(to_jsonb(o)) - '{rev,d,ed}'::text[] || case when o.ed is null then '{}'::jsonb else jsonb_build_object('ed', o.ed || jsonb_build_object('f',
        (select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) from jsonb_each(coalesce(o.ed -> 'f', '{}'::jsonb)) f where f.key in ('i', 't', 'h')))) end order by o.k collate "C"), max(o.at)
      from public.scan_ord o where o.hold is not null or o.ed is not null
    union all select 'scan/item', jsonb_agg(jsonb_strip_nulls(to_jsonb(i)) - 'rev' order by i.sku collate "C"), max(i.at) from public.scan_item i
    union all select 'scan/bar', jsonb_agg(jsonb_strip_nulls(to_jsonb(b)) - 'rev' order by b.code collate "C"), max(b.at) from public.scan_bar b
    union all select 'scan/note', jsonb_agg(jsonb_strip_nulls(to_jsonb(n)) - 'rev' order by n.at, n.code collate "C"), max(n.at) from public.scan_note n
    union all select 'scan/pick', jsonb_agg(jsonb_strip_nulls(to_jsonb(k)) - 'rev' order by k.at, k.id), max(k.at) from public.scan_pick k
    union all select 'scan/print', jsonb_agg(jsonb_strip_nulls(to_jsonb(t)) - 'rev' order by t.k collate "C"), max(t.at) from public.scan_print t
    union all select 'scan/file', jsonb_agg(jsonb_strip_nulls(to_jsonb(f)) - 'rev' order by f.at, f.id), max(f.at) from public.scan_file f
    union all select 'scan/inv', jsonb_agg(jsonb_strip_nulls(to_jsonb(v)) order by v.day, v.no), max(v.at) from public.scan_inv v
    union all select 'scan/invl', jsonb_agg(jsonb_strip_nulls(to_jsonb(g)) order by g.label collate "C"), max(g.at) from public.scan_inv_label g
    union all select 'scan/sum', jsonb_agg(to_jsonb(u) order by u.d), max(u.at) from public.scan_sum u
    union all select 'scan/conf', jsonb_build_array(s.conf), now() from public.scan_state s where s.conf <> '{}'::jsonb)
  select coalesce(jsonb_agg(jsonb_build_object('k', r.k, 'v', r.v, 'rev', 0, 'at', r.at, 'by', '') order by r.k collate "C"), '[]'::jsonb) from r where r.v is not null
$$;

-- หัวหน้า: ออเดอร์เป็นก้อนสำหรับไฟล์สำรอง (ปุ่มดาวน์โหลดไฟล์สำรอง)
create or replace function public.scan_backup() returns jsonb
language plpgsql stable security definer set search_path = '' set statement_timeout to '60s' as $$
begin
  perform public.team_need_head();
  return team_private.scan_rows();
end $$;

-- เติมแถวที่ยังไม่มีลงตาราง (แถวที่มีอยู่แล้วไม่แตะ) → เติมกี่แถว · p_ok = เงื่อนไขของแถว x ที่เขียนไว้ในโค้ดเท่านั้น
create or replace function team_private.scan_put(p_t text, p_v jsonb, p_rev bigint, p_ok text) returns integer
language plpgsql set search_path = '' as $$
declare v_c text; v_x text; n integer;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum), string_agg(case when a.attname = 'rev' then '$2' else 'x.' || quote_ident(a.attname) end, ', ' order by a.attnum) into v_c, v_x
    from pg_catalog.pg_attribute a where a.attrelid = ('public.' || p_t)::regclass and a.attnum > 0 and not a.attisdropped and a.attidentity = ''
      and (a.attname = 'rev' or exists (select 1 from jsonb_array_elements(p_v) e(v) where e.v ? a.attname::text));
  execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) x where %s on conflict do nothing', p_t, v_c, v_x, p_t, p_ok) using p_v, p_rev;
  get diagnostics n = row_count;
  return n;
end $$;

-- หัวหน้ากู้ออเดอร์จากไฟล์สำรอง: เติมเฉพาะที่หายไป ของที่มีอยู่ไม่เปลี่ยน กดซ้ำได้ · p = [ก้อน] ส่งทีละส่วนได้ สินค้าก่อน แล้วใบ แล้วที่เหลือ
--   p_dry = ลองดูก่อนว่าจะเติมกี่แถว ไม่ลงจริง · → {item, label, ev, ord, more: เรื่องอื่นรวมกัน}
create or replace function public.scan_restore(p jsonb, p_dry boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout to '60s' as $$
declare r record; v jsonb; v_rev bigint; n integer; o jsonb := '{"item": 0, "label": 0, "ev": 0, "ord": 0, "more": 0}';
begin
  perform public.team_need_head();
  if jsonb_typeof(p) is distinct from 'array' or not exists (select 1 from jsonb_array_elements(p) e(v) where e.v ->> 'k' ~ '^scan/(label|ev|ord|item|bar|note|pick|print|file|inv|invl|sum|conf)(/|$)') then
    raise exception 'ไฟล์นี้ไม่มีออเดอร์' using errcode = 'P0001'; end if;
  begin
    update public.scan_state set rev = rev + 1 where id returning rev into v_rev;
    for r in select t.*, e.v -> 'v' v from (values (1, 'item', 'scan_item', 'true', 'item'), (2, 'bar', 'scan_bar', 'x.sku is null or exists (select 1 from public.scan_item i where i.sku = x.sku)', 'more'),
        (3, 'label', 'scan_label', 'true', 'label'), (4, 'ev', 'scan_ev', 'x.label is null or exists (select 1 from public.scan_label l where l.id = x.label)', 'ev'), (5, 'ord', 'scan_ord', 'true', 'ord'),
        (6, 'note', 'scan_note', 'true', 'more'), (6, 'pick', 'scan_pick', 'true', 'more'), (6, 'print', 'scan_print', 'true', 'more'), (6, 'file', 'scan_file', 'true', 'more'), (6, 'inv', 'scan_inv', 'true', 'more'), (6, 'sum', 'scan_sum', 'true', 'more'),
        (7, 'invl', 'scan_inv_label', 'exists (select 1 from public.scan_label l where l.id = x.label)', 'more'), (8, 'conf', '', '', '')) t (i, k, tab, ok, sum)
      join jsonb_array_elements(p) with ordinality e(v, j) on split_part(e.v ->> 'k', '/', 1) = 'scan' and split_part(e.v ->> 'k', '/', 2) = t.k where jsonb_typeof(e.v -> 'v') = 'array' order by t.i, e.j loop
      v := r.v;
      if r.k = 'conf' then
        if jsonb_typeof(v -> 0) = 'object' then                                                                                  -- ค่าที่ตั้งอยู่ตอนนี้ชนะ · กลยุทธ์ที่กู้มาต้องนับเป็นของใหม่ เครื่องอื่นถึงจะรับ
          update public.scan_state set conf = (v -> 0) || conf where id;
          update public.scan_state set conf = jsonb_set(conf, '{strat,rev}', to_jsonb(v_rev)) where id and jsonb_typeof(conf -> 'strat') = 'object';
        end if;
        continue;
      end if;
      if r.k = 'item' then                                                                                                      -- รูปไม่อยู่ในไฟล์ รหัสรูปที่ไม่มีแล้วตัดออก
        select jsonb_agg(case when e.v ? 'pic' and not exists (select 1 from public.scan_pic c where c.id = e.v ->> 'pic') then e.v - 'pic' else e.v end) into v from jsonb_array_elements(v) e(v);
      end if;
      n := team_private.scan_put(r.tab, coalesce(v, '[]'::jsonb), v_rev, r.ok);
      o := o || jsonb_build_object(r.sum, (o ->> r.sum)::integer + n);
    end loop;
    if p_dry then raise exception 'dry' using errcode = 'P0DRY'; end if;
  exception when sqlstate 'P0DRY' then null;
    when others then raise exception 'ไฟล์นี้เสีย กู้ไม่ได้ (%)', sqlerrm using errcode = 'P0001';
  end;
  return o;
end $$;
revoke execute on function public.scan_backup(), public.scan_restore(jsonb, boolean) from public, anon;
grant execute on function public.scan_backup(), public.scan_restore(jsonb, boolean) to authenticated;

-- ลบข้อมูลลูกค้าทุกคืน 03:15 น. แม้วันนั้นไม่มีใครวางไฟล์ (pg_cron เปิดไว้แล้วใน team-server.sql)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('team-ord-prune', '15 20 * * *', 'select team_private.ord_prune()'); end if;
end $$;

revoke all on all functions in schema team_private from public;
revoke execute on function public.scan_pick_do(jsonb, bigint) from public, anon;
grant execute on function public.scan_pick_do(jsonb, bigint) to authenticated;
revoke execute on function public.scan_item_do(jsonb, bigint) from public, anon;
grant execute on function public.scan_item_do(jsonb, bigint) to authenticated;
revoke execute on function public.scan_pics(jsonb) from public, anon;
grant execute on function public.scan_pics(jsonb) to authenticated;
revoke execute on function public.scan_ok(text, text, bigint) from public, anon;
grant execute on function public.scan_ok(text, text, bigint) to authenticated;
revoke execute on function public.scan_sync(bigint, jsonb), public.scan_load(jsonb, bigint), public.scan_match(text, text, bigint), public.scan_conf(jsonb, bigint),
  public.scan_story(text), public.scan_find(text) from public, anon;
grant execute on function public.scan_sync(bigint, jsonb), public.scan_load(jsonb, bigint), public.scan_match(text, text, bigint), public.scan_conf(jsonb, bigint),
  public.scan_story(text), public.scan_find(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'scan_state') then
    execute 'alter publication supabase_realtime add table public.scan_state';
  end if;
end $$;

select 'Outbound Team พร้อมใช้ ✓' as result;
