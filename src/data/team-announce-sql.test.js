// ประกาศทีม (team_v22_announce) บน Postgres จริง (PGlite) — ใครทำอะไรได้ · รายชื่อผู้รับคงที่ · เตือนซ้ำ · รูปใน bucket ส่วนตัว
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg, SQL } from './team-pg.js';

const U = (n) => '00000000-0000-0000-0000-0000000000' + String(n).padStart(2, '0');
const HEAD = U(1), LEAD = U(2), SHARED = U(3), VIEW = U(4), A = U(5), B = U(6), C = U(7), OFF = U(8), OUT = U(9), NOEMP = U(10);
const ID = (n) => 'aaaaaaaa-1111-4111-8111-1111111111' + String(n).padStart(2, '0');
let t;
const rpc = async (who, name, arg) => {
  await t.as(who);
  const v = arg !== null && typeof arg === 'object' ? JSON.stringify(arg) : arg;
  return (await t.q(arg === undefined ? `select public.${name}() r` : `select public.${name}($1) r`, arg === undefined ? [] : [v]))[0].r;
};
const bad = async (...a) => { try { await rpc(...a); } catch (e) { return e.message; } return null; };
const own = async (sql, args) => { await t.as('owner'); return t.q(sql, args); };
const list = async (who = HEAD) => { await t.as(who); return (await t.q('select public.team_ann_list(null, 20) r'))[0].r; };
const box = () => own("select user_id, kind, title, body, url, tag, sent_at is not null sent from public.team_push_outbox where kind = 'ann' order by id");
const up = async (who, name) => { await t.as(who); return t.err("insert into storage.objects (bucket_id, name, owner) values ('announce', $1, auth.uid())", [name]); };
const see = async (who, name) => { await t.as(who); return (await t.q("select 1 from storage.objects where bucket_id = 'announce' and name = $1", [name])).length; };
const del = async (who, name) => { await t.as(who); return (await t.db.query("delete from storage.objects where bucket_id = 'announce' and name = $1", [name])).affectedRows; };
const msg = (id, o = {}) => ({ id, body: 'พรุ่งนี้วันโปร มีข้าวกลางวัน', aud: 'all', days: 2, pic: '', ...o });
const names = (a) => a.to.map((x) => x.name).sort();

beforeAll(async () => {
  t = await teamPg([HEAD, LEAD, SHARED, VIEW, A, B, C, OFF, OUT, NOEMP].map((u, i) => [u, `u${i}@t.test`]), { storage: true });
  await t.db.exec(SQL);     // วางซ้ำได้
  for (const [u, name, role, emp, active] of [[HEAD, 'หัวหน้า ก', 'head', 'สมมติ ก', true], [LEAD, 'ข', 'lead', 'สมมติ ข', true], [SHARED, 'Outbound', 'lead', null, true],
    [VIEW, 'คนดู', 'viewer', 'สมมติ ว', true], [A, 'เอ', 'staff', 'สมมติ เอ', true], [B, 'บี', 'staff', 'สมมติ บี', true], [C, 'ซี', 'staff', 'สมมติ ซี', true],
    [OFF, 'ลาออก', 'staff', 'สมมติ อ', false], [NOEMP, 'ไม่ผูก', 'staff', '', true]]) {
    await t.db.query('insert into public.team_members (user_id, email, name, role, emp, active, by) values ($1, $2, $3, $4, $5, $6, $7)', [u, u + '@t.test', name, role, emp, active, 'เทสต์']);
  }
  // เอ กับหัวหน้ากะ และหัวหน้า เปิดรับเตือน · บี ซี ไม่ได้เปิด
  for (const [i, u] of [HEAD, LEAD, A, OFF].entries()) {
    await t.db.query('insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)', [u, 'https://push.test/' + i, 'k'.repeat(60), 'a'.repeat(20)]);
  }
}, 60000);

describe('สิทธิ์', () => {
  it('เปิดตารางตรง ๆ ไม่ได้ · คนนอกเรียกฟังก์ชันไม่ได้ · ฟังก์ชันภายในไม่มีใครเรียกผ่านเว็บได้', async () => {
    for (const who of [HEAD, A, 'anon']) for (const tb of ['team_ann', 'team_ann_to']) {
      await t.as(who);
      expect(await t.err(`select * from public.${tb}`), who + tb).toMatch(/permission denied/);
      expect(await t.err(`delete from public.${tb}`), who + tb).toMatch(/permission denied/);
    }
    const fns = await own(`select p.proname f, has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') u, p.prosecdef d, p.proconfig c
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'team_ann%' order by 1`);
    expect(fns.map((r) => r.f)).toEqual(['team_ann_ack', 'team_ann_list', 'team_ann_mine', 'team_ann_off', 'team_ann_pic_add', 'team_ann_pic_drop', 'team_ann_pic_see', 'team_ann_remind', 'team_ann_send']);
    for (const f of fns) expect([f.a, f.u, f.d, f.c], f.f).toEqual([false, true, true, ['search_path=public']]);
    const pv = await own("select count(*)::int n from pg_proc p where p.pronamespace = 'team_private'::regnamespace and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))");
    expect(pv[0].n).toBe(0);
    const rls = await own("select relname, relrowsecurity r from pg_class where relname in ('team_ann', 'team_ann_to') order by 1");
    expect(rls.map((x) => x.r)).toEqual([true, true]);
  });

  it('ส่ง / ดูรายชื่อ / เตือนซ้ำ / ถอน เฉพาะหัวหน้า', async () => {
    for (const who of [LEAD, SHARED, VIEW, A, OFF, OUT]) {
      expect(await bad(who, 'team_ann_send', msg(ID(1))), who).toBe('เฉพาะหัวหน้า');
      expect(await bad(who, 'team_ann_remind', ID(1)), who).toBe('เฉพาะหัวหน้า');
      expect(await bad(who, 'team_ann_off', ID(1)), who).toBe('เฉพาะหัวหน้า');
      await expect(list(who), who).rejects.toThrow('เฉพาะหัวหน้า');
    }
    expect((await own('select count(*)::int n from public.team_ann'))[0].n).toBe(0);
  });
});

describe('ส่งประกาศ', () => {
  it('ข้อความว่าง / ยาวเกิน / เลือกไม่ครบ — บอกเป็นไทย ไม่ลงตาราง', async () => {
    for (const [o, m] of [[{ body: ' \n ' }, /พิมพ์ข้อความก่อน/], [{ body: 'ก'.repeat(301) }, /ยาวเกิน 300/], [{ aud: 'night' }, /ส่งถึงใคร/], [{ aud: null }, /ส่งถึงใคร/], [{ days: 3 }, /แสดงถึงวันไหน/],
      [{ days: null }, /แสดงถึงวันไหน/], [{ id: 'x' }, /รหัสประกาศไม่ถูกต้อง/], [{ pic: '../x.jpg' }, /ชื่อไฟล์รูปไม่ถูกต้อง/], [{ pic: 'abcdef12.jpg' }, /รูปยังขึ้นไม่ครบ/],
      [{ aud: 'morning', emps: ['ไม่มีคนนี้'] }, /กะนี้ยังไม่มีใครมีบัญชี/], [{ aud: 'morning' }, /กะนี้ยังไม่มีใครมีบัญชี/]]) {
      expect(await bad(HEAD, 'team_ann_send', msg(ID(1), o)), JSON.stringify(o)).toMatch(m);
    }
    expect(await bad(HEAD, 'team_ann_send', [])).toMatch(/ข้อมูลไม่ครบ/);
    expect((await own('select (select count(*) from public.team_ann)::int a, (select count(*) from public.team_ann_to)::int b, (select count(*) from public.team_push_outbox)::int c'))[0]).toEqual({ a: 0, b: 0, c: 0 });
  });

  it('ทุกคน = หัวหน้ากะ + พนักงานที่ผูกชื่อ · ไม่นับหัวหน้า คนดู บัญชีกลาง คนที่ปิดบัญชี · เตือนเฉพาะคนที่เปิดรับ', async () => {
    const r = await rpc(HEAD, 'team_ann_send', msg(ID(1), { body: '  พรุ่งนี้วันโปร\r\n\n\n\nมีข้าวกลางวัน  ' }));
    expect(names(r.ann)).toEqual(['ข', 'ซี', 'บี', 'เอ']);
    expect(r.ann).toMatchObject({ id: ID(1), body: 'พรุ่งนี้วันโปร\n\nมีข้าวกลางวัน', aud: 'all', aud_name: '', by: 'หัวหน้า ก', live: true, off_at: null, remind_n: 0 });
    expect(r.ann.to.filter((x) => x.push).map((x) => x.name).sort()).toEqual(['ข', 'เอ']);
    expect(r.push).toBe(2);
    const [d] = await own("select until_day = team_private.bkk(now()) + 1 ok from public.team_ann where id = $1", [ID(1)]);
    expect(d.ok).toBe(true);
  });

  it('เตือนบนมือถือเป็นข้อความกลาง ๆ — ไม่มีเนื้อประกาศ ไม่มีชื่อคน · แตะแล้วเปิดประกาศ', async () => {
    const q = await box();
    expect(q.map((x) => x.user_id).sort()).toEqual([LEAD, A].sort());
    for (const x of q) expect(x).toMatchObject({ title: '📢 มีประกาศใหม่จากหัวหน้า', body: 'แตะเพื่ออ่าน', url: './#ann', tag: 'ann|' + ID(1) });
  });

  it('ส่ง id เดิมซ้ำ = ของเดิม ไม่เบิ้ล ไม่เตือนซ้ำ · เนื้อเปลี่ยน / คนอื่นใช้ id นี้ = บอกว่าส่งไปแล้ว', async () => {
    const same = msg(ID(1), { body: 'พรุ่งนี้วันโปร\n\nมีข้าวกลางวัน' });
    expect(await rpc(HEAD, 'team_ann_send', same)).toMatchObject({ push: 0, ann: { id: ID(1) } });
    expect(await bad(HEAD, 'team_ann_send', { ...same, body: 'เรื่องอื่น' })).toMatch(/ส่งไปแล้ว/);
    expect(await bad(HEAD, 'team_ann_send', { ...same, days: 7 })).toMatch(/ส่งไปแล้ว/);
    expect(await box()).toHaveLength(2);
    expect(await list()).toHaveLength(1);
  });

  it('กะเดียว = เฉพาะชื่อที่ส่งมาและมีบัญชี · ใส่ชื่อหัวหน้า / คนดู / คนปิดบัญชีมา ก็ไม่ติด', async () => {
    const r = await rpc(HEAD, 'team_ann_send', msg(ID(2), { aud: 'morning', aud_name: ' กะเช้า ', days: 1, emps: ['สมมติ เอ', 'สมมติ บี', 'สมมติ เอ', 'สมมติ ก', 'สมมติ ว', 'สมมติ อ', null, 'ไม่มี'] }));
    expect(names(r.ann)).toEqual(['บี', 'เอ']);
    expect(r.ann).toMatchObject({ aud: 'morning', aud_name: 'กะเช้า' });
  });
});

describe('อ่าน + รับทราบ', () => {
  it('เห็นเฉพาะที่ส่งถึงตัวเอง · บัญชีกลางเห็นทุกเรื่องแต่กดไม่ได้ · คนนอกรายชื่อ / คนดู / คนปิดบัญชี / คนนอกทีม ไม่เห็น', async () => {
    const ids = async (u) => (await rpc(u, 'team_ann_mine')).map((x) => x.id).sort();
    expect(await ids(A)).toEqual([ID(1), ID(2)]);
    expect(await ids(LEAD)).toEqual([ID(1)]);
    expect(await ids(C)).toEqual([ID(1)]);
    for (const u of [VIEW, OFF, OUT, HEAD, NOEMP]) expect(await ids(u), u).toEqual([]);
    const s = await rpc(SHARED, 'team_ann_mine');
    expect(s.map((x) => [x.id, x.can, x.read_at]).sort()).toEqual([[ID(1), false, null], [ID(2), false, null]]);
    const a = (await rpc(A, 'team_ann_mine'))[0];
    expect(Object.keys(a).sort()).toEqual(['at', 'aud', 'aud_name', 'body', 'can', 'id', 'pic', 'read_at', 'until']);   // ไม่มีรายชื่อคนอื่น
  });

  it('กดได้เฉพาะของตัวเอง · กดซ้ำเวลาไม่เปลี่ยน · คนอื่นไม่ถูกนับไปด้วย', async () => {
    const at = await rpc(A, 'team_ann_ack', ID(1));
    expect(at).toBeTruthy();
    expect(await rpc(A, 'team_ann_ack', ID(1))).toEqual(at);
    expect(await bad(SHARED, 'team_ann_ack', ID(1))).toBe('บัญชีกลางกดรับทราบไม่ได้ — เข้าด้วยบัญชีของตัวเอง');
    expect(await bad(LEAD, 'team_ann_ack', ID(2))).toBe('ประกาศนี้ไม่ได้ส่งถึงคุณ');
    expect(await bad(HEAD, 'team_ann_ack', ID(1))).toBe('ประกาศนี้ไม่ได้ส่งถึงคุณ');
    expect(await bad(A, 'team_ann_ack', ID(9))).toBe('ประกาศนี้ไม่ได้ส่งถึงคุณ');
    expect(await bad(OFF, 'team_ann_ack', ID(1))).toBe('ไม่ได้อยู่ในทีม');
    const a = (await list()).find((x) => x.id === ID(1));
    expect(a.to.filter((x) => x.read_at).map((x) => x.name)).toEqual(['เอ']);
    expect(a.to[a.to.length - 1].name).toBe('เอ');                       // คนที่ยังไม่อ่านขึ้นก่อน
    expect((await rpc(A, 'team_ann_mine')).map((x) => x.id)).toEqual([ID(2), ID(1)]);
  });

  it('รายชื่อคงที่ตั้งแต่ตอนส่ง — คนเข้าใหม่ไม่เพิ่ม คนออกไม่หาย ลบบัญชีก็ไม่หาย', async () => {
    await own("update public.team_members set emp = 'สมมติ ใหม่' where user_id = $1", [NOEMP]);
    await own('update public.team_members set active = false where user_id = $1', [C]);
    await own('delete from auth.users where id = $1', [B]);
    const a = (await list()).find((x) => x.id === ID(1));
    expect(names(a)).toEqual(['ข', 'ซี', 'บี', 'เอ']);
    expect(await rpc(NOEMP, 'team_ann_mine')).toEqual([]);
    expect(await rpc(C, 'team_ann_mine')).toEqual([]);
  });
});

describe('เตือนซ้ำ', () => {
  it('เพิ่งส่งไป ต้องรอ 30 นาที · ครบแล้วเตือนเฉพาะคนที่ยังไม่อ่านและเปิดรับ · บอกว่ากี่คนต้องบอกเอง', async () => {
    expect(await bad(HEAD, 'team_ann_remind', ID(1))).toBe('เพิ่งเตือนไป รออีก 30 นาที');
    await own("update public.team_ann set at = now() - interval '31 minutes' where id = $1", [ID(1)]);
    const r = await rpc(HEAD, 'team_ann_remind', ID(1));
    expect([r.push, r.tell, r.ann.remind_n]).toEqual([1, 2, 1]);          // ข ได้เตือน · บี ซี ต้องบอกเอง · เอ อ่านแล้ว
    expect(r.ann.wait).toBeGreaterThan(1700);
    const q = (await box()).filter((x) => x.tag === 'ann|' + ID(1) + '|1');
    expect(q.map((x) => x.user_id)).toEqual([LEAD]);
    expect(q[0]).toMatchObject({ title: '📢 มีประกาศใหม่จากหัวหน้า', body: 'แตะเพื่ออ่าน' });
    expect(await bad(HEAD, 'team_ann_remind', ID(1))).toBe('เพิ่งเตือนไป รออีก 30 นาที');
  });
  it('ไม่เกิน 5 ครั้ง · ไม่มีใครรับเตือนได้ = ไม่นับครั้ง · อ่านครบแล้ว = 0', async () => {
    await own("update public.team_ann set remind_n = 5, remind_at = now() - interval '2 hours' where id = $1", [ID(1)]);
    expect(await bad(HEAD, 'team_ann_remind', ID(1))).toMatch(/เตือนครบ 5 ครั้งแล้ว/);
    await rpc(LEAD, 'team_ann_ack', ID(1));
    expect(await rpc(HEAD, 'team_ann_remind', ID(1))).toMatchObject({ push: 0, tell: 2, ann: { remind_n: 5 } });
    expect(await bad(HEAD, 'team_ann_remind', ID(9))).toBe('ไม่พบประกาศนี้');
  });
});

describe('หมดเวลา + ถอน', () => {
  it('เลยวันที่แสดงแล้วหายเองจากทุกคน (รวมบัญชีกลาง) · หัวหน้ายังดูย้อนหลังได้ · เตือนซ้ำไม่ได้', async () => {
    await rpc(HEAD, 'team_ann_send', msg(ID(3), { body: 'หมดเวลา' }));
    await own('update public.team_ann set until_day = team_private.bkk(now()) where id = $1', [ID(3)]);
    expect((await rpc(A, 'team_ann_mine')).some((x) => x.id === ID(3))).toBe(true);         // วันสุดท้ายยังเห็น
    await own('update public.team_ann set until_day = team_private.bkk(now()) - 1 where id = $1', [ID(3)]);
    for (const u of [A, SHARED]) expect((await rpc(u, 'team_ann_mine')).some((x) => x.id === ID(3))).toBe(false);
    expect((await list()).find((x) => x.id === ID(3))).toMatchObject({ live: false, body: 'หมดเวลา' });
    expect(await bad(HEAD, 'team_ann_remind', ID(3))).toBe('ประกาศนี้หมดเวลาแล้ว');
  });
  it('ถอน — หายทันที · เตือนที่ยังไม่ส่งถูกลบ ที่ส่งไปแล้วกับของเรื่องอื่นอยู่ · กดรับทราบ / เตือนซ้ำไม่ได้แล้ว · ถอนซ้ำได้', async () => {
    await rpc(HEAD, 'team_ann_send', msg(ID(4), { body: 'ส่งผิด' }));
    await own("update public.team_push_outbox set sent_at = now() where tag = $1 and user_id = $2", ['ann|' + ID(4), LEAD]);
    const before = (await box()).filter((x) => !x.tag.includes(ID(4))).length;
    const r = await rpc(HEAD, 'team_ann_off', ID(4));
    expect(r).toMatchObject({ live: false }); expect(r.off_at).toBeTruthy();
    expect((await rpc(HEAD, 'team_ann_off', ID(4))).off_at).toBe(r.off_at);
    const q = await box();
    expect(q.filter((x) => x.tag.includes(ID(4))).map((x) => x.user_id)).toEqual([LEAD]);
    expect(q.filter((x) => !x.tag.includes(ID(4)))).toHaveLength(before);
    expect((await rpc(A, 'team_ann_mine')).some((x) => x.id === ID(4))).toBe(false);
    expect(await bad(A, 'team_ann_ack', ID(4))).toBe('หัวหน้าถอนประกาศนี้แล้ว');
    expect(await bad(HEAD, 'team_ann_remind', ID(4))).toBe('ถอนประกาศนี้ไปแล้ว');
    expect(await bad(HEAD, 'team_ann_off', ID(9))).toBe('ไม่พบประกาศนี้');
  });
});

describe('รูปใน bucket announce', () => {
  const P5 = ID(5) + '/abcdef123456.jpg';
  it('bucket ส่วนตัว รับแค่ JPEG ไม่เกิน 1 MB · policy อ่าน / ส่งขึ้น / ลบ ไม่มีแก้', async () => {
    expect((await own("select public, file_size_limit::int s, allowed_mime_types m from storage.buckets where id = 'announce'"))[0]).toEqual({ public: false, s: 1048576, m: ['image/jpeg'] });
    const pol = await own("select polname n, polcmd::text c from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'announce%' order by 1");
    expect(pol).toEqual([{ n: 'announce_add', c: 'a' }, { n: 'announce_drop', c: 'd' }, { n: 'announce_read', c: 'r' }]);
  });
  it('ส่งขึ้นได้เฉพาะหัวหน้า ก่อนส่งประกาศ ชื่อไฟล์ตามแบบ', async () => {
    for (const u of [LEAD, SHARED, A, OUT]) expect(await up(u, P5), u).toMatch(/row-level security/);
    for (const n of [ID(5) + '/x.png', 'abc/abcdef123456.jpg', ID(5) + '/../abcdef.jpg', ID(1) + '/abcdef123456.jpg']) expect(await up(HEAD, n), n).toMatch(/row-level security/);
    expect(await up(HEAD, P5)).toBeNull();
    expect(await see(A, P5)).toBe(0);                                       // ยังไม่ส่งประกาศ ไม่มีใครเห็น
    expect((await rpc(HEAD, 'team_ann_send', msg(ID(5), { aud: 'evening', aud_name: 'กะบ่าย', emps: ['สมมติ เอ'], pic: 'abcdef123456.jpg' }))).ann.pic).toBe('abcdef123456.jpg');
  });
  it('ดูได้เฉพาะคนที่ได้รับ + หัวหน้า + บัญชีกลาง · ลบของที่ยังแสดงอยู่ไม่ได้ · ถอนแล้วไม่มีใครเห็น หัวหน้าลบได้', async () => {
    for (const [u, n] of [[HEAD, 1], [A, 1], [SHARED, 1], [LEAD, 0], [VIEW, 0], [OFF, 0], [OUT, 0]]) expect(await see(u, P5), u).toBe(n);
    expect(await del(HEAD, P5)).toBe(0);
    await rpc(HEAD, 'team_ann_off', ID(5));
    expect([await see(A, P5), await see(SHARED, P5), await see(HEAD, P5)]).toEqual([0, 0, 1]);
    expect(await del(A, P5)).toBe(0);
    expect(await del(HEAD, P5)).toBe(1);
  });
});

describe('คิวเตือนรวมของแอปทีม', () => {
  it("ทุกที่ที่ตั้งเงื่อนไขเรื่องในคิว มี 'ann' ด้วย (วางไฟล์ซ้ำหลังมีประกาศแล้วต้องไม่พัง)", async () => {
    const m = [...SQL.matchAll(/kind in \('end'[^)]*\)/g)].map((x) => x[0]);
    expect(m.length).toBeGreaterThanOrEqual(4);
    for (const x of m) expect(x).toContain("'ann'");
    expect((await box()).length).toBeGreaterThan(0);
    await t.as('owner'); await t.db.exec(SQL);
    expect((await box()).length).toBeGreaterThan(0);
  });
});
