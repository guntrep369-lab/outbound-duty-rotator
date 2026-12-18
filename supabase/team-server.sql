-- ════════════════════════════════════════════════════════════════════════════
--  ตั้งค่าฝั่งเซิร์ฟเวอร์ของ "เตือนบนมือถือ" แอปทีม — รันบน Supabase จริงเท่านั้น (เทสต์ในเครื่องไม่ใช้ไฟล์นี้)
--  ลำดับ: team.sql (ส่วนเช็คอิน team_v11) → ส่งตัวส่ง supabase/functions/team-notify ขึ้น (ปิด Verify JWT)
--         → ไฟล์นี้ → select team_private.push_kick()  (ตัวส่งทำงานครั้งแรก = สร้างกุญแจส่งเอง)
--  รันซ้ำได้: รหัสปลุกตัวส่งเดิมไม่เปลี่ยน (อยากเปลี่ยน: update team_private.push_config set secret = …)
--  รหัสปลุกสุ่มในฐานข้อมูลเอง ไม่อยู่ในไฟล์ แชต หรือหน้าเว็บ · ตัวส่งอ่านเองจากฐาน (SUPABASE_DB_URL)
-- ════════════════════════════════════════════════════════════════════════════
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

insert into team_private.push_config (id, url, secret)
values (1, 'https://plqwgpjdjfscywqeimel.supabase.co/functions/v1/team-notify',
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do update set url = excluded.url;

-- ทุก 5 นาที: เตือนใกล้เลิกกะ / เลยเวลาเลิก / ยังไม่เช็คอิน + ล้างของเก่า + ปลุกตัวส่งถ้ายังมีค้าง
select cron.schedule('team-push-tick', '*/5 * * * *', 'select team_private.tick()');
