// ประกาศทีม — โหมดซ้อม (TeamAnnDB.mem) ต้องทำตามกฎชุดเดียวกับ team_ann_* + policy ของ Storage ใน supabase/team.sql
// เดินเรื่องเดียวกันสองที่: โหมดซ้อม กับ SQL จริงบน PGlite (ผ่าน TeamAnnDB.supa ตัวเดียวกับของจริง) ผลต้องเหมือนกันทุกขั้น
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import { teamPg } from './team-pg.js';

await import('../../public/team/team-db.js');
await import('../../public/team/announce/announce.js');
await import('../../public/team/announce/announce-db.js');
const T = globalThis.TeamDB, AN = globalThis.TeamAnn, ADB = globalThis.TeamAnnDB;

const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const EL = 'นายข สมมติ', EA = 'นายเอ สมมติ', EB = 'นายบี สมมติ';
// [uid, อีเมล, ชื่อในทีม, บทบาท, ชื่อในตารางกะ, เปิดรับเตือน]
const PEOPLE = {
  head: [U(1), 'a@t.test', 'หัวหน้า ก', 'head', null, true], lead: [U(2), 'b@t.test', 'ข', 'lead', EL, true], shared: [U(3), 'c@t.test', 'Outbound', 'lead', null, false],
  view: [U(4), 'd@t.test', 'คนดู', 'viewer', null, false], a: [U(5), 'e@t.test', 'เอ', 'staff', EA, true], b: [U(6), 'f@t.test', 'บี', 'staff', EB, false], x: [U(7), 'x@t.test', '', null, null, false],
};
const ID = (n) => 'aaaaaaaa-1111-4111-8111-11111111111' + n;
const jpg = (t) => new Blob([t], { type: 'image/jpeg' });

async function pgSide() {
  const t = await teamPg(Object.values(PEOPLE).map((p) => [p[0], p[1]]), { storage: true });
  for (const [i, [uid, email, name, role, emp, push]] of Object.values(PEOPLE).entries()) {
    if (role) await t.db.query('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)', [uid, email, name, role, 'เทสต์', emp]);
    if (push) await t.db.query('insert into public.team_push_subs (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)', [uid, 'https://push.test/' + i, 'k'.repeat(60), 'a'.repeat(20)]);
  }
  let cur = null;
  const bucketApi = (bucket) => ({
    async upload(path, blob, opts) {
      await t.as('owner');
      const b = (await t.q('select file_size_limit s, allowed_mime_types m from storage.buckets where id = $1', [bucket]))[0];
      if (blob.size > b.s) return { data: null, error: { message: 'The object exceeded the maximum allowed size', statusCode: '413' } };
      if (!b.m.includes(opts.contentType)) return { data: null, error: { message: 'mime type is not supported', statusCode: '415' } };
      await t.as(cur);
      const e = await t.err('insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())', [bucket, path]);
      if (!e) return { data: { path }, error: null };
      return { data: null, error: /duplicate key/.test(e) ? { message: 'The resource already exists', statusCode: '409' } : { message: e, statusCode: '403' } };
    },
    async createSignedUrl(path) {
      await t.as(cur);
      return (await t.q('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, path])).length ? { data: { signedUrl: 'https://signed.test/' + path }, error: null }
        : { data: null, error: { message: 'Object not found', statusCode: '404' } };
    },
    async remove(paths) { await t.as(cur); return { data: await t.q('delete from storage.objects where bucket_id = $1 and name = any ($2) returning name', [bucket, paths]), error: null }; },
  });
  const team = {
    mode: 'live',
    async rpc(name, args) {
      await t.as(cur);
      const keys = Object.keys(args || {});
      const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await t.db.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
    },
    storage: { from: bucketApi },
  };
  return {
    api: ADB.open(team), login: async (who) => { cur = PEOPLE[who][0]; },
    // เวลาเดินไป n นาที = เลื่อนเวลาของประกาศถอยหลัง
    pass: async (min) => { await t.as('owner'); await t.db.query(`update public.team_ann set at = at - interval '${min} minutes', remind_at = remind_at - interval '${min} minutes'`); },
    expire: async (id) => { await t.as('owner'); await t.db.query('update public.team_ann set until_day = team_private.bkk(now()) - 1 where id = $1', [id]); },
    leave: async (who) => { await t.as('owner'); await t.db.query('update public.team_members set active = false where user_id = $1', [PEOPLE[who][0]]); },
  };
}

function shelf() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
async function demoSide() {
  const team = T.mem(null), store = shelf(), push = {};
  for (const k of Object.keys(PEOPLE)) await team.signUp(PEOPLE[k][1], 'pass123');
  await team.signIn(PEOPLE.head[1], 'pass123'); await team.claimHead(PEOPLE.head[2]);
  await team.kvSave([{ k: 'roster/employees', v: [EL, EA, EB].map((name, i) => ({ name, nick: ['ข', 'เอ', 'บี'][i], group: 'A', dayOff: 0 })), base: 0 }], 'เทสต์');
  for (const k of ['lead', 'shared', 'view', 'a', 'b']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.head[1], 'pass123');
  for (const r of await team.requests()) {
    const k = Object.keys(PEOPLE).find((x) => PEOPLE[x][1] === r.email);
    await team.approve(r.user_id, PEOPLE[k][3], PEOPLE[k][4]);
  }
  const ms = await team.members(), uid = (k) => ms.find((m) => m.email === PEOPLE[k][1]).user_id;
  for (const k of Object.keys(PEOPLE)) if (PEOPLE[k][5]) push[uid(k)] = 1;
  let ahead = 0;
  const edit = (f) => { const S = JSON.parse(store.getItem(ADB.KEY)); f(S.ann); store.setItem(ADB.KEY, JSON.stringify(S)); };
  return {
    api: ADB.mem(team, store, { now: () => Date.now() + ahead, subs: () => push }), login: (who) => team.signIn(PEOPLE[who][1], 'pass123'),
    pass: async (min) => edit((L) => L.forEach((a) => ['at', 'remind_at'].forEach((k) => { if (a[k]) a[k] = new Date(Date.parse(a[k]) - min * 60000).toISOString(); }))),
    expire: async (id) => edit((L) => { L.find((a) => a.id === id).until = AN.addD(AN.bkk(Date.now()), -1); }),
    leave: async (who) => { await team.signIn(PEOPLE.head[1], 'pass123'); const m = ms.find((x) => x.email === PEOPLE[who][1]); await team.setMember(m.user_id, m.role, false, m.name, m.emp); },
  };
}

/** เวลา = มีค่าหรือไม่ · wait ปัดเป็นนาที · ลิงก์รูป = มีหรือไม่ */
const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => {
  if (['at', 'read_at', 'remind_at', 'off_at'].includes(k)) return x ? 'T' : x;
  if (k === 'wait') return Math.ceil(x / 60);
  if (k === 'to' && Array.isArray(x)) return x.slice().sort((p, q) => (p.name < q.name ? -1 : 1));
  return x;
}));

async function story(s) {
  const log = [], api = s.api;
  const step = async (name, who, f) => {
    await s.login(who);
    let r; try { r = norm(await f()); } catch (e) { r = 'ผิด: ' + e.message; }
    log.push([name + ' (' + who + ')', r]);
  };
  const base = { id: ID(1), body: '  พรุ่งนี้วันโปร\r\n\n\n\nมีข้าว ', aud: 'all', aud_name: 'ไม่ใช้', emps: null, days: 2, pic: '' };
  for (const [n, o] of [['ว่าง', { body: ' ' }], ['ยาวเกิน', { body: 'ก'.repeat(301) }], ['กะผิด', { aud: 'x' }], ['วันผิด', { days: 5 }], ['รหัสผิด', { id: '1' }], ['รูปผิด', { pic: 'a.png' }],
    ['รูปยังไม่ขึ้น', { pic: 'abcdef123456.jpg' }], ['กะไม่มีคน', { aud: 'morning', emps: ['ไม่มี'] }]]) await step('ส่ง ' + n, 'head', () => api.send({ ...base, ...o }));
  for (const w of ['lead', 'shared', 'view', 'a', 'x']) {
    await step('ส่งไม่ได้', w, () => api.send(base));
    await step('ดูรายชื่อไม่ได้', w, () => api.list());
  }
  await step('ส่งทุกคน', 'head', () => api.send(base));
  await step('ส่งซ้ำ', 'head', () => api.send(base));
  await step('ส่ง id เดิมคนละเรื่อง', 'head', () => api.send({ ...base, body: 'อื่น' }));
  for (const w of ['head', 'lead', 'shared', 'view', 'a', 'b', 'x']) await step('ของฉัน', w, () => api.mine());
  await step('รับทราบ', 'a', async () => !!(await api.ack(ID(1))));
  await step('รับทราบซ้ำ', 'a', async () => { const x = await api.ack(ID(1)), y = await api.ack(ID(1)); return +new Date(x) === +new Date(y); });
  for (const w of ['head', 'shared', 'view', 'x']) await step('รับทราบแทนไม่ได้', w, () => api.ack(ID(1)));
  await step('ใครอ่านแล้ว', 'head', () => api.list());
  await step('เตือนเร็วไป', 'head', () => api.remind(ID(1)));
  await s.pass(31);
  await step('เตือนซ้ำ', 'head', () => api.remind(ID(1)));
  await step('เตือนซ้ำไม่ได้', 'lead', () => api.remind(ID(1)));
  for (let i = 2; i <= 6; i++) { await s.pass(31); await step('เตือนครั้งที่ ' + i, 'head', async () => { const r = await api.remind(ID(1)); return [r.push, r.tell, r.ann.remind_n]; }); }
  await step('รับทราบ', 'lead', async () => !!(await api.ack(ID(1))));
  await step('เหลือแต่คนไม่เปิดรับ', 'head', async () => { const r = await api.remind(ID(1)); return [r.push, r.tell, r.ann.remind_n]; });
  // กะเดียว + รูป
  const p = { ...base, id: ID(2), body: 'รวมกะเช้า', aud: 'morning', aud_name: ' กะเช้า ', emps: [EA, EB, 'ไม่มี'], days: 1, pic: 'abcdef123456.jpg' };
  for (const w of ['lead', 'a', 'x']) await step('ส่งรูปไม่ได้', w, () => api.upload(ID(2), p.pic, jpg('x')));
  await step('ชื่อไฟล์ผิด', 'head', () => api.upload(ID(2), 'x.png', jpg('x')));
  await step('รูปใหญ่เกิน', 'head', () => api.upload(ID(2), p.pic, jpg('x'.repeat(1048577))));
  await step('ส่งรูป', 'head', () => api.upload(ID(2), p.pic, jpg('x')));
  await step('ส่งรูปซ้ำ', 'head', () => api.upload(ID(2), p.pic, jpg('x')));
  await step('ส่งกะเช้า', 'head', () => api.send(p));
  await step('ส่งรูปเพิ่มหลังส่งแล้วไม่ได้', 'head', () => api.upload(ID(2), 'bbbbbb123456.jpg', jpg('x')));
  for (const w of ['head', 'lead', 'shared', 'view', 'a', 'x']) await step('ดูรูป', w, async () => !!(await api.url(ID(2), p.pic)));
  await step('ลบรูปที่ยังแสดงอยู่', 'head', () => api.drop(ID(2), p.pic));
  await step('เรียงของที่ยังไม่อ่านก่อน', 'a', () => api.mine());
  await step('บัญชีกลางเห็นทุกเรื่อง', 'shared', () => api.mine());
  await s.leave('b');
  await step('คนออกแล้วรายชื่อคงเดิม', 'head', () => api.list());
  await step('คนออกแล้วไม่เห็น', 'b', () => api.mine());
  await step('คนออกแล้วกดไม่ได้', 'b', () => api.ack(ID(2)));
  for (const w of ['lead', 'a']) await step('ถอนไม่ได้', w, () => api.off(ID(2)));
  await step('ถอน', 'head', () => api.off(ID(2)));
  await step('ถอนซ้ำ', 'head', () => api.off(ID(2)));
  await step('ถอนแล้วไม่เห็น', 'a', () => api.mine());
  await step('ถอนแล้วกดไม่ได้', 'a', () => api.ack(ID(2)));
  await step('ถอนแล้วดูรูปไม่ได้', 'a', () => api.url(ID(2), p.pic));
  await step('ถอนแล้วเตือนไม่ได้', 'head', () => api.remind(ID(2)));
  await step('ลบรูป', 'a', () => api.drop(ID(2), p.pic));
  await step('ลบรูป', 'head', () => api.drop(ID(2), p.pic));
  await step('ไม่มีรูปแล้ว', 'head', () => api.url(ID(2), p.pic));
  await s.expire(ID(1));
  for (const w of ['a', 'lead', 'shared']) await step('หมดเวลาแล้วไม่เห็น', w, () => api.mine());
  await step('หมดเวลาแล้วเตือนไม่ได้', 'head', () => api.remind(ID(1)));
  await step('ไม่มีเรื่องนี้', 'head', () => api.remind(ID(9)));
  await step('ไม่มีเรื่องนี้', 'head', () => api.off(ID(9)));
  await step('ดูย้อนหลัง', 'head', () => api.list());
  await step('ดูย้อนหลังทีละเรื่อง', 'head', async () => { const x = await api.list(null, 1), y = await api.list(x[0].at, 1), z = await api.list(y[0].at, 1); return [x, y, z].map((l) => l.map((a) => a.id)); });
  return log;
}

describe('โหมดซ้อม = SQL จริง', () => {
  it('เดินเรื่องเดียวกันทั้งส่ง อ่าน เตือนซ้ำ รูป ถอน หมดเวลา — ผลเหมือนกันทุกขั้น', async () => {
    const [pg, demo] = [await story(await pgSide()), await story(await demoSide())];
    expect(demo.map((x) => x[0])).toEqual(pg.map((x) => x[0]));
    pg.forEach((x, i) => expect(demo[i], x[0]).toEqual(x));
    // เรื่องที่เดินต้องสำเร็จจริง ไม่ใช่ผิดเหมือนกันทั้งคู่
    const at = (n) => pg.find((x) => x[0] === n)[1];
    expect(at('ส่งทุกคน (head)')).toMatchObject({ push: 2, ann: { body: 'พรุ่งนี้วันโปร\n\nมีข้าว', aud_name: '', live: true } });
    expect(at('ส่งทุกคน (head)').ann.to.map((x) => x.name)).toEqual(['ข', 'บี', 'เอ']);
    expect(at('ส่งกะเช้า (head)').ann.to.map((x) => x.name)).toEqual(['บี', 'เอ']);
    expect(at('เตือนซ้ำ (head)')).toMatchObject({ push: 1, tell: 1 });
    expect(at('เตือนครั้งที่ 5 (head)')).toEqual([1, 1, 5]);
    expect(at('เตือนครั้งที่ 6 (head)')).toMatch(/เตือนครบ 5 ครั้งแล้ว/);
    expect([at('ดูรูป (a)'), at('ดูรูป (shared)'), at('ดูรูป (lead)')]).toEqual([true, true, 'ผิด: ไม่พบรูปนี้']);
    expect(at('ดูย้อนหลังทีละเรื่อง (head)')).toEqual([[ID(2)], [ID(1)], []]);
  }, 60000);

  it('ข้อผิดพลาดของ Storage เป็นไทย', () => {
    for (const [m, x] of [['new row violates row-level security policy', /ไม่มีสิทธิ์/], ['The object exceeded the maximum allowed size', /เกิน 1 MB/], ['mime type text/html is not supported', /ลองรูปอื่น/], ['Object not found', /ไม่พบ/]]) {
      expect(ADB.storageThai({ message: m })).toMatch(x);
    }
  });
});
