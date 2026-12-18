// ตัวส่งเตือนของแอปทีม (Supabase Edge Function "team-notify") — ส่งต่อจากคิว team_push_outbox ถึงมือถือ
//   • ฐานข้อมูลปลุกด้วย pg_net ทุกครั้งที่มีข้อความเข้าคิว + ตัวจับเวลาทุก 5 นาที (supabase/team.sql team_private.tick)
//   • ต้องมีรหัส x-team-secret ตรงกับ team_private.push_config.secret — คนนอกเรียกแล้วไม่ได้อะไร (จึงปิด Verify JWT ได้)
//   • ครั้งแรกสร้างกุญแจผู้ส่ง (VAPID) เอง เก็บในฐานข้อมูล — กุญแจลับไม่เคยอยู่ในไฟล์หรือแชต
//   • ไม่ต้องตั้ง secret เพิ่ม: SUPABASE_DB_URL มีให้ทุกฟังก์ชันอยู่แล้ว
//   • webpush.js ชุดเดียวกับแอปบ้านเรา (เทสต์ตามตัวอย่าง RFC 8291: src/data/team-webpush.test.js)
import postgres from 'npm:postgres@3.4.5';
import { makeVapidKeys, sendPush } from './webpush.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

type Job = { id: number; user_id: string; kind: string; title: string; body: string; url: string; tag: string };
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const [cfg] = await sql`select secret, subject, public_key, private_jwk from team_private.push_config where id = 1`;
  if (!cfg || !cfg.secret || !same(req.headers.get('x-team-secret') ?? '', cfg.secret)) {
    return new Response('forbidden', { status: 403 });
  }

  let vapid = { publicKey: cfg.public_key as string, privateJwk: cfg.private_jwk, subject: cfg.subject as string };
  if (!vapid.publicKey) {
    const k = await makeVapidKeys();
    await sql`update team_private.push_config set public_key = ${k.publicKey}, private_jwk = ${sql.json(k.privateJwk)}, at = now()
               where id = 1 and public_key is null`;
    const [c] = await sql`select public_key, private_jwk from team_private.push_config where id = 1`;
    vapid = { publicKey: c.public_key, privateJwk: c.private_jwk, subject: cfg.subject };
  }

  const out = { sent: 0, gone: 0, failed: 0, retry: 0 };
  for (let round = 0; round < 5; round++) {
    // จองงาน (sent_at = now) — ตัวส่งหลายตัวพร้อมกันไม่ส่งซ้ำ
    const jobs = await sql<Job[]>`
      update public.team_push_outbox set sent_at = now(), tries = tries + 1
       where id in (select id from public.team_push_outbox
                     where sent_at is null and tries < 3 and at > now() - interval '1 day'
                     order by id limit 50 for update skip locked)
      returning id, user_id, kind, title, body, url, tag`;
    if (!jobs.length) break;
    const users = [...new Set(jobs.map((j) => j.user_id))];
    const subs = await sql<Sub[]>`
      select s.id, s.user_id, s.endpoint, s.p256dh, s.auth from public.team_push_subs s
        join public.team_members m on m.user_id = s.user_id and m.active
       where s.user_id in ${sql(users)}`;

    const ok = new Set<string>(), gone = new Set<string>(), bad = new Set<string>();
    const retry: number[] = [];
    await Promise.all(jobs.map(async (j) => {
      const mine = subs.filter((s) => s.user_id === j.user_id);
      let delivered = false, again = false;
      await Promise.all(mine.map(async (s) => {
        try {
          // เตือนเรื่องกะหมดความหมายในไม่กี่ชั่วโมง — ค้างนานกว่านั้นไม่ต้องส่ง
          const r = await sendPush(s, { title: j.title, body: j.body, url: j.url, tag: j.tag, kind: j.kind }, vapid,
            { ttl: j.kind === 'test' ? 600 : 3 * 3600, urgency: j.kind === 'test' ? 'normal' : 'high' });
          await r.body?.cancel();
          if (r.ok) { delivered = true; ok.add(s.id); out.sent++; }
          else if (r.status === 404 || r.status === 410) { gone.add(s.id); out.gone++; }
          else if (r.status === 429 || r.status >= 500) { again = true; out.retry++; }
          else { bad.add(s.id); out.failed++; }
        } catch (_e) {
          again = true; out.retry++;
        }
      }));
      if (!delivered && again) retry.push(j.id);
    }));

    if (gone.size) await sql`delete from public.team_push_subs where id in ${sql([...gone])}`;
    if (bad.size) await sql`update public.team_push_subs set fails = fails + 1 where id in ${sql([...bad])}`;
    if (ok.size) await sql`update public.team_push_subs set fails = 0 where id in ${sql([...ok])} and fails > 0`;
    if (retry.length) await sql`update public.team_push_outbox set sent_at = null where id in ${sql(retry)}`;
  }
  return Response.json({ ok: true, ...out });
});
