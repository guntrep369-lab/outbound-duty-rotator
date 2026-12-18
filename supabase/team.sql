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

-- ก้อนที่พนักงาน (staff) ไม่เห็น: KPI รายคน · รายการงานหัวหน้า · ติ๊กงานหัวหน้า
create or replace function public.team_staff_hidden(p_k text) returns boolean
language sql immutable set search_path = public as $$
  select p_k like 'roster/kpiData/%' or p_k = 'roster/headTasks' or p_k like 'roster/headDone/%'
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

-- หัวหน้ารีเซ็ตรหัสให้คนในทีม (ไม่ใช่หัวหน้า ไม่ใช่ตัวเอง) — ได้รหัสชั่วคราว 6 ตัวครั้งเดียว
-- เข้าด้วยรหัสนี้แล้วแอปบังคับตั้งรหัสใหม่ก่อน (pw_temp) · ฐานเก็บแค่ค่าแฮชแบบเดียวกับ Supabase Auth
create or replace function public.team_reset_pw(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); m public.team_members; code text;
begin
  select * into m from public.team_members where user_id = p_user;
  if not found then raise exception 'ไม่พบคนนี้ในทีม' using errcode = 'P0001'; end if;
  if p_user = auth.uid() then raise exception 'รีเซ็ตรหัสของตัวเองไม่ได้' using errcode = 'P0001'; end if;
  if m.role = 'head' then raise exception 'รีเซ็ตรหัสหัวหน้าไม่ได้' using errcode = 'P0001'; end if;
  code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int) % 1000000)::text, 6, '0');
  update auth.users set encrypted_password = extensions.crypt(code, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  if not found then raise exception 'ไม่พบบัญชีนี้' using errcode = 'P0001'; end if;
  update public.team_members set pw_temp = true, at = now(), by = who where user_id = p_user;
  return code;
end $$;

-- ตั้งรหัสใหม่แล้ว (หลังเข้าด้วยรหัสชั่วคราว)
create or replace function public.team_pw_done() returns void
language sql security definer set search_path = public as $$
  update public.team_members set pw_temp = false where user_id = auth.uid()
$$;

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
  select coalesce(jsonb_agg(x order by x ->> 'k' collate "C"), '[]'::jsonb) into items from (
    select jsonb_build_object('k', k, 'v', v, 'rev', rev, 'at', at, 'by', by) x from public.team_kv
    union all
    select value from jsonb_array_elements(public.store_rows())) s;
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
-- เลิกใช้ได้เมื่อของเหลือ 0 · ชื่อ / บาร์โค้ดซ้ำกับของที่ใช้อยู่ไม่ได้ · คืน {items, moves}
create or replace function public.store_items_save(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  who text := public.store_who(true);
  it jsonb; cur public.store_items; hit boolean; v_id text; v_name text; v_bar text; v_act boolean;
  v_min numeric; v_price numeric; v_lead numeric; v_sort numeric; v_qty numeric; v_p100 numeric; k int; n int;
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
        note = case when it ? 'note' then public.store_txt(it -> 'note', 120) else note end,
        active = v_act, at = now(), by = who
      where id = v_id returning * into cur;
    else
      select coalesce(max(substr(id, 2)::int), 0) + 1 into n from public.store_items;
      v_id := 'S' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
      insert into public.store_items (id, name, unit, cat, size, place, barcode, min_qty, price, lead_days, sort, note, active, qty, by, per100)
      values (v_id, v_name, coalesce(nullif(public.store_txt(it -> 'unit', 20), ''), 'ชิ้น'), public.store_txt(it -> 'cat', 40),
        public.store_txt(it -> 'size', 40), public.store_txt(it -> 'place', 40), v_bar, v_min, v_price, v_lead, v_sort,
        public.store_txt(it -> 'note', 120), v_act, v_qty, who, v_p100)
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
  who text := public.store_who(false);
  d date; v_who text := public.store_str(p_who, 60); v_doc text := public.store_str(p_doc, 40); v_note text := public.store_str(p_note, 120);
  l jsonb; i public.store_items; q numeric; dq numeric; pr numeric; v_item text; seen text[] := '{}'; k int;
  mv public.store_moves; n bigint; bat bigint; out_moves jsonb := '[]'; out_items jsonb := '[]';
begin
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
  who text := public.store_who(false);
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
  public.store_date(text), public.store_day(text), public.store_who(boolean), public.store_st(text), public.store_po_fix(bigint),
  public.store_po_late(public.store_po, date), public.store_items_save(jsonb), public.store_post(text, text, jsonb, text, text, text), public.store_undo(bigint, text),
  public.store_po_save(jsonb), public.store_po_receive(bigint, text, jsonb, text, text), public.store_po_cancel(bigint, text),
  public.store_eq_save(jsonb), public.store_eq_do(text, text, text, jsonb, date), public.store_eq_act(text, text, jsonb),
  public.store_eq_check(text, jsonb), public.store_load(text, text), public.store_summary(), public.store_rows(),
  public.store_export(), public.store_restore(jsonb)
  from public, anon, authenticated;
grant execute on function public.store_items_save(jsonb), public.store_post(text, text, jsonb, text, text, text), public.store_undo(bigint, text),
  public.store_po_save(jsonb), public.store_po_receive(bigint, text, jsonb, text, text), public.store_po_cancel(bigint, text),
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
--  เช็คอินเข้ากะ + เตือนบนมือถือ (team_v11_checkin) — หน้า public/team/checkin/
--   • เช็คอิน: แต่ละคนกดเองจากมือถือ (สแกน QR ที่ผนัง หรือเปิดแอป) · เวลาเป็นของฐานข้อมูล ไม่ใช่นาฬิกามือถือ
--     ไม่เก็บพิกัด: ฐานคิดว่าห่างคลังกี่เมตรแล้วเก็บแค่ตัวเลขนั้น · อยู่นอกคลังบอกเหตุผลได้ (เติมน้ำมัน ส่งของ …)
--     ใช้ดูกันในทีม ไม่ได้แทนเครื่องสแกนนิ้วของ HR · มาสาย = หัวหน้ากดใส่ตารางกะเองหลังดูแล้ว
--   • แผนกะ (team_plan): เครื่องหัวหน้า / หัวหน้ากะคิดจากตารางกะ (ใครเข้ากะไหน กี่โมง) แล้วส่งขึ้นมา — ตัวเตือนใช้ตัวนี้
--   • เตือน: ทุก 5 นาที team_private.tick() (ตั้งใน supabase/team-server.sql) ดูแผนกะ → เข้าคิว team_push_outbox
--     → ตัวส่ง supabase/functions/team-notify ส่งถึงมือถือ (Web Push เข้ารหัสถึงเครื่องตรง)
--       ใกล้เลิกกะยังไม่มีใครกด 🏁 ปิดกะ → ทุกคนในกะ · เลยเวลาเลิกแล้วยังไม่ปิด → หัวหน้ากะในกะนั้น (ไม่มี = หัวหน้า)
--       เข้ากะแล้วยังไม่เช็คอิน → คนนั้น · แต่ละเรื่องเตือนครั้งเดียว
--     หัวหน้ายังไม่บันทึกตั้งค่า (team_ci_cfg) = ไม่เตือนเลย · ข้อความเตือนไม่มีชื่อคน (คนอื่นเห็นจอล็อกได้)
--   • กุญแจส่ง (VAPID) ตัวส่งสร้างเองครั้งแรก เก็บใน team_private ซึ่งไม่มีใครอ่านผ่านเว็บได้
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

-- ตั้งค่าเช็คอิน + เตือน (แถวเดียว · หัวหน้าตั้ง) · นาทีเป็น 0 = ไม่เตือนเรื่องนั้น
create table if not exists public.team_ci_cfg (
  id         smallint primary key default 1 check (id = 1),
  lat        double precision check (lat between -90 and 90),      -- ที่ตั้งคลัง (ไม่ตั้ง = ไม่ดูว่าอยู่ในคลังไหม)
  lng        double precision check (lng between -180 and 180),
  radius_m   integer not null default 300 check (radius_m between 50 and 5000),   -- ห่างไม่เกินนี้ = อยู่ในคลัง
  late_min   integer not null default 5 check (late_min between 0 and 120),       -- เกินเวลาเข้ากี่นาทีนับว่าสาย
  before_end integer not null default 15 check (before_end between 0 and 120),    -- เตือนคนในกะก่อนเลิก
  lead_after integer not null default 15 check (lead_after between 0 and 240),    -- เตือนหัวหน้ากะหลังเลิก
  nock_min   integer not null default 10 check (nock_min between 0 and 240),      -- เตือนคนที่ยังไม่เช็คอินหลังเข้ากะ
  offsite    text[] not null default '{}',             -- งานนอกคลังประจำ (name ในตารางกะ) — ไม่ถามเหตุผล
  at         timestamptz not null default now(),
  by         text not null default ''
);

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

-- เช็คอิน: คนละครั้งต่อกะ · at = เวลาของฐานข้อมูล · dist_m = ห่างคลังกี่เมตร (ไม่ให้ตำแหน่ง / ยังไม่ตั้งคลัง = null)
create table if not exists public.team_checkin (
  day     date not null,
  shift   text not null check (shift in ('morning', 'evening')),
  emp     text not null check (length(emp) between 1 and 120),
  user_id uuid references auth.users (id) on delete set null,
  at      timestamptz not null default now(),
  dist_m  integer,
  acc_m   integer,
  why     text not null default '' check (why in ('', 'fuel', 'deliver', 'errand', 'other')),
  note    text not null default '' check (length(note) <= 120),
  by      text not null default '',
  primary key (day, shift, emp)
);
create index if not exists team_checkin_user on public.team_checkin (user_id);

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
  kind    text not null check (kind in ('end', 'late', 'nock', 'test')),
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

alter table public.team_ci_cfg enable row level security;
alter table public.team_plan enable row level security;
alter table public.team_checkin enable row level security;
alter table public.team_push_subs enable row level security;
alter table public.team_push_outbox enable row level security;
revoke all on public.team_ci_cfg, public.team_plan, public.team_checkin, public.team_push_subs, public.team_push_outbox from anon;
revoke insert, update, delete, truncate on public.team_ci_cfg, public.team_plan, public.team_checkin from authenticated;
revoke all on public.team_push_subs, public.team_push_outbox from authenticated;
grant select on public.team_ci_cfg, public.team_plan, public.team_checkin to authenticated;

-- ทุกคนในทีมเห็นตั้งค่า + ใครเช็คอินแล้ว (เหมือนตารางกะที่เห็นวันลา / มาสายของทุกคนอยู่แล้ว) · แผนกะ: ไม่ใช่พนักงาน
drop policy if exists team_ci_cfg_read on public.team_ci_cfg;
create policy team_ci_cfg_read on public.team_ci_cfg for select to authenticated using ((select public.team_role()) is not null);
drop policy if exists team_checkin_read on public.team_checkin;
create policy team_checkin_read on public.team_checkin for select to authenticated using ((select public.team_role()) is not null);
drop policy if exists team_plan_read on public.team_plan;
create policy team_plan_read on public.team_plan for select to authenticated using ((select public.team_role()) in ('head', 'lead', 'viewer'));

-- ── ตัวช่วยภายใน (team_private — เรียกผ่านเว็บไม่ได้) ─────────────────────────
create or replace function team_private.bkk(p timestamptz) returns date
language sql stable set search_path = '' as $$ select ((p at time zone 'UTC') + interval '7 hours')::date $$;
create or replace function team_private.hm(p timestamptz) returns text
language sql stable set search_path = '' as $$ select to_char((p at time zone 'UTC') + interval '7 hours', 'HH24:MI') $$;

/** ระยะห่าง (เมตร) สองจุดบนผิวโลก — สูตร haversine */
create or replace function team_private.dist_m(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision) returns integer
language sql immutable set search_path = '' as $$
  select round(2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(b_lat - a_lat) / 2), 2) +
    cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)))))::integer
$$;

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
  c public.team_ci_cfg; r public.team_plan; u record; n integer := 0; got boolean;
begin
  perform set_config('team.no_kick', '1', true);
  delete from public.team_push_outbox where (sent_at is not null and sent_at < v_now - interval '7 days') or at < v_now - interval '2 days';
  delete from public.team_push_subs where fails >= 5;
  delete from public.team_plan where day < t - 7;
  delete from public.team_checkin where day < t - 400;
  select * into c from public.team_ci_cfg where id = 1;
  if found then
    for r in select * from public.team_plan where day between t - 1 and t + 1 and cardinality(emps) > 0 order by start_at loop
      -- ใกล้เลิกกะ ยังไม่มีใครปิด → ทุกคนในกะ
      if c.before_end > 0 and v_now >= r.end_at - make_interval(mins => c.before_end) and v_now < r.end_at + interval '10 minutes'
         and not team_private.closed(r.day, r.shift) then
        for u in select m.user_id from public.team_members m where m.active and m.emp = any (r.emps) loop
          got := team_private.notify(u.user_id, 'end', 'ยังไม่ปิด' || r.name,
            'เลิกกะ ' || team_private.hm(r.end_at) || ' · ยังไม่มีใครกด 🏁 ปิดกะ — แตะเพื่อไปปิดกะ', 'shiftlog/',
            'end|' || r.day || '|' || r.shift);
          if got then n := n + 1; end if;
        end loop;
      end if;
      -- เลยเวลาเลิกแล้วยังไม่ปิด → หัวหน้ากะที่อยู่ในกะนั้น (ไม่มีก็หัวหน้า)
      if c.lead_after > 0 and v_now >= r.end_at + make_interval(mins => c.lead_after) and v_now < r.end_at + interval '3 hours'
         and not team_private.closed(r.day, r.shift) then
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
      -- เข้ากะแล้วยังไม่เช็คอิน → คนนั้น
      if c.nock_min > 0 and v_now >= r.start_at + make_interval(mins => c.nock_min) and v_now < least(r.end_at, r.start_at + interval '3 hours') then
        for u in select m.user_id from public.team_members m where m.active and m.emp = any (r.emps)
                   and not exists (select 1 from public.team_checkin k where k.day = r.day and k.shift = r.shift and k.emp = m.emp) loop
          got := team_private.notify(u.user_id, 'nock', 'ยังไม่ได้เช็คอิน' || r.name,
            'เข้ากะ ' || team_private.hm(r.start_at) || ' — แตะเพื่อเช็คอิน', 'checkin/',
            'nock|' || r.day || '|' || r.shift);
          if got then n := n + 1; end if;
        end loop;
      end if;
    end loop;
  end if;
  if exists (select 1 from public.team_push_outbox where sent_at is null and tries < 3 and at > v_now - interval '1 day') then
    perform team_private.push_kick();
  end if;
  return n;
end $$;

-- ── ที่หน้าเว็บเรียก ────────────────────────────────────────────────────────────
-- ตั้งค่า + เช็คอินของช่วงวัน (ไม่เกิน 62 วัน) · ทุกคนในทีม
create or replace function public.team_ci_load(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.team_role() is null then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'ช่วงวันไม่ถูกต้อง' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'today', team_private.bkk(now()), 'now', now(),
    'cfg', (select to_jsonb(c) from public.team_ci_cfg c where c.id = 1),
    'rows', coalesce((select jsonb_agg(to_jsonb(k) - 'user_id' order by k.day, k.at, k.emp)
                        from public.team_checkin k where k.day between p_from and p_to), '[]'::jsonb));
end $$;

-- เช็คอินของตัวเอง p = {day, shift, lat?, lng?, acc?, why?, note?} — เช็คอินซ้ำ = แก้เหตุผล / หมายเหตุ (เวลาเดิม)
create or replace function public.team_checkin_do(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.team_members; c public.team_ci_cfg; r public.team_checkin; t date := team_private.bkk(now()); d date;
  la double precision; lo double precision; ac double precision; v_dist integer; v_acc integer; v_why text; v_note text;
begin
  select * into m from public.team_members where user_id = auth.uid() and active;
  if not found then raise exception 'ไม่ได้อยู่ในทีม' using errcode = 'P0001'; end if;
  if m.emp is null then raise exception 'บัญชีนี้ยังไม่ได้ผูกกับชื่อในตารางกะ — บอกหัวหน้า' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'เช็คอินได้เฉพาะกะของวันนี้' using errcode = 'P0001';
  end if;
  begin d := (p ->> 'day')::date; exception when others then d := null; end;
  if d is null or d < t - 1 or d > t then raise exception 'เช็คอินได้เฉพาะกะของวันนี้' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'shift', '') not in ('morning', 'evening') then raise exception 'กะไม่ถูกต้อง' using errcode = 'P0001'; end if;
  if jsonb_typeof(p -> 'lat') = 'number' and jsonb_typeof(p -> 'lng') = 'number' then
    la := (p ->> 'lat')::double precision; lo := (p ->> 'lng')::double precision;
    if la not between -90 and 90 or lo not between -180 and 180 then raise exception 'ตำแหน่งไม่ถูกต้อง' using errcode = 'P0001'; end if;
    if jsonb_typeof(p -> 'acc') = 'number' then ac := (p ->> 'acc')::double precision; v_acc := least(greatest(round(ac), 0), 100000)::integer; end if;
    select * into c from public.team_ci_cfg where id = 1;
    if found and c.lat is not null and c.lng is not null then v_dist := team_private.dist_m(c.lat, c.lng, la, lo); end if;
  end if;
  v_why := coalesce(p ->> 'why', '');
  if v_why not in ('', 'fuel', 'deliver', 'errand', 'other') then v_why := ''; end if;
  v_note := left(trim(coalesce(p ->> 'note', '')), 120);
  insert into public.team_checkin as k (day, shift, emp, user_id, dist_m, acc_m, why, note, by)
  values (d, p ->> 'shift', m.emp, auth.uid(), v_dist, case when v_dist is null then null else v_acc end, v_why, v_note, left(m.name, 60))
  on conflict (day, shift, emp) do update set
    why    = case when excluded.why <> '' then excluded.why else k.why end,
    note   = case when excluded.note <> '' then excluded.note else k.note end,
    acc_m  = case when k.dist_m is null then excluded.acc_m else k.acc_m end,
    dist_m = coalesce(k.dist_m, excluded.dist_m)
  returning * into r;
  return to_jsonb(r) - 'user_id';
end $$;

-- หัวหน้าลบเช็คอินที่ผิด (กดผิดกะ ฯลฯ)
create or replace function public.team_checkin_del(p_day date, p_shift text, p_emp text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.team_need_head();
  delete from public.team_checkin where day = p_day and shift = p_shift and emp = p_emp;
end $$;

-- หัวหน้าตั้งค่า p = {lat, lng (null = ไม่ดูตำแหน่ง), radius_m, late_min, before_end, lead_after, nock_min, offsite: [name…]} — ส่งเฉพาะช่องที่แก้
create or replace function public.team_ci_cfg_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.team_need_head(); c public.team_ci_cfg; v_off text[];
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'ตั้งค่าไม่ถูกต้อง' using errcode = 'P0001'; end if;
  insert into public.team_ci_cfg (id) values (1) on conflict (id) do nothing;
  select * into c from public.team_ci_cfg where id = 1 for update;
  if p ? 'lat' or p ? 'lng' then
    if jsonb_typeof(p -> 'lat') = 'number' and jsonb_typeof(p -> 'lng') = 'number'
       and (p ->> 'lat')::double precision between -90 and 90 and (p ->> 'lng')::double precision between -180 and 180 then
      c.lat := (p ->> 'lat')::double precision; c.lng := (p ->> 'lng')::double precision;
    elsif jsonb_typeof(p -> 'lat') is not distinct from 'null' and jsonb_typeof(p -> 'lng') is not distinct from 'null' then
      c.lat := null; c.lng := null;
    else
      raise exception 'ตำแหน่งคลังไม่ถูกต้อง' using errcode = 'P0001';
    end if;
  end if;
  c.radius_m   := team_private.cfg_int(p, 'radius_m', c.radius_m, 50, 5000, 'ระยะที่นับว่าอยู่ในคลัง');
  c.late_min   := team_private.cfg_int(p, 'late_min', c.late_min, 0, 120, 'นาทีที่นับว่าสาย');
  c.before_end := team_private.cfg_int(p, 'before_end', c.before_end, 0, 120, 'นาทีเตือนก่อนเลิกกะ');
  c.lead_after := team_private.cfg_int(p, 'lead_after', c.lead_after, 0, 240, 'นาทีเตือนหัวหน้ากะ');
  c.nock_min   := team_private.cfg_int(p, 'nock_min', c.nock_min, 0, 240, 'นาทีเตือนคนที่ยังไม่เช็คอิน');
  if p ? 'offsite' then
    if jsonb_typeof(p -> 'offsite') is distinct from 'array' or jsonb_array_length(p -> 'offsite') > 200
       or exists (select 1 from jsonb_array_elements(p -> 'offsite') x where jsonb_typeof(x) <> 'string' or length(x #>> '{}') > 120) then
      raise exception 'รายชื่องานนอกคลังไม่ถูกต้อง' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct x order by x), '{}') into v_off
      from (select trim(e) x from jsonb_array_elements_text(p -> 'offsite') e) z where x <> '';
    c.offsite := v_off;
  end if;
  update public.team_ci_cfg set lat = c.lat, lng = c.lng, radius_m = c.radius_m, late_min = c.late_min, before_end = c.before_end,
    lead_after = c.lead_after, nock_min = c.nock_min, offsite = c.offsite, at = now(), by = who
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

-- ── เตือนบนมือถือ: เครื่องสมัคร / เลิกรับ / ทดสอบ ─────────────────────────────────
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
  return team_private.notify(auth.uid(), 'test', 'Outbound', 'ทดสอบเตือน — เครื่องนี้รับได้แล้ว', 'checkin/', 'test');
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
revoke execute on function public.team_ci_load(date, date), public.team_checkin_do(jsonb), public.team_checkin_del(date, text, text),
  public.team_ci_cfg_set(jsonb), public.team_plan_set(jsonb), public.team_push_key(), public.team_push_save(jsonb),
  public.team_push_delete(text), public.team_push_status(), public.team_push_test(), public.team_push_who() from public, anon;
grant execute on function public.team_ci_load(date, date), public.team_checkin_do(jsonb), public.team_checkin_del(date, text, text),
  public.team_ci_cfg_set(jsonb), public.team_plan_set(jsonb), public.team_push_key(), public.team_push_save(jsonb),
  public.team_push_delete(text), public.team_push_status(), public.team_push_test(), public.team_push_who() to authenticated;

-- หัวหน้าเห็นคนเช็คอินเข้ามาทันที (Realtime ตามสิทธิ์อ่านด้านบน)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'team_checkin') then
    alter publication supabase_realtime add table public.team_checkin;
  end if;
end $$;

select 'Outbound Team พร้อมใช้ ✓' as result;
