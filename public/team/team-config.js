/**
 * @file team-config.js — ค่าเชื่อม Supabase ของแอป Outbound Team
 *
 * ใส่ 2 ค่าจาก Supabase → Project Settings → API (ดู docs/supabase-team.md ข้อ 5)
 *   url     = Project URL เช่น https://abcdefghijklmnop.supabase.co
 *   anonKey = anon public key (ขึ้นต้น eyJ…) หรือ publishable key (ขึ้นต้น sb_publishable_…)
 * สองค่านี้ออกแบบมาให้อยู่ในหน้าเว็บได้ — กันคนนอกด้วยกฎใน supabase/team.sql ไม่ใช่ด้วยการซ่อนค่า
 * ⚠ ห้ามใส่ service_role key หรือ secret key (sb_secret_…) หรือรหัสผ่านฐานข้อมูลที่นี่เด็ดขาด
 *
 * ยังว่าง = หน้าแอปเปิดโหมดซ้อม (ข้อมูลอยู่ในเครื่องนี้เท่านั้น)
 */
window.TEAM_CONFIG = {
  url: 'https://plqwgpjdjfscywqeimel.supabase.co',
  anonKey: 'sb_publishable_SvYScjRggOwJjP21n9gXCA_iP0Jyx8M',
};
