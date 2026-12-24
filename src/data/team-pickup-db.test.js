// ส่งมอบด่วน — โหมดซ้อม (PickupDB.mem) ต้องทำตามกฎชุดเดียวกับฟังก์ชัน pickup_* + policy ของ Storage ใน supabase/team.sql
// เดินเรื่องเดียวกันกับสองที่: โหมดซ้อม กับ SQL จริงบน PGlite (ผ่าน PickupDB.supa ตัวเดียวกับของจริง) ผลต้องเหมือนกันทุกขั้น
// Storage จำลองแบบ Supabase: อัปโหลด = insert แถวใน storage.objects ผ่าน RLS · ลบ = delete ผ่าน RLS · ดู / โหลด = select ผ่าน RLS
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด (เลขออเดอร์ ทะเบียน ชื่อ)
import { describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { STUB, SQL } from './team-pg.js';

await import('../../public/team/team-db.js');
await import('../../public/team/pickup/pickup.js');
await import('../../public/team/pickup/pickup-db.js');
await import('../../public/team/pickup/pickup-box.js');
const T = globalThis.TeamDB;
const P = globalThis.TeamPickup;
const PDB = globalThis.PickupDB;

const STORAGE = `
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

const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
const EA = 'นายเอ สมมติ', EB = 'นายบี สมมติ';
// [uid, อีเมล, ชื่อในทีม, บทบาท, ชื่อในตารางกะ] — พนักงานผูกชื่อในตารางกะ ชื่อในทีม = ชื่อเล่น
const PEOPLE = {
  a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head', null], b: [U(2), 'b@t.test', 'หัวหน้ากะ ข', 'lead', null], c: [U(3), 'c@t.test', 'คนดู ค', 'viewer', null],
  s1: [U(4), 's1@t.test', 'เอ', 'staff', EA], s2: [U(5), 's2@t.test', 'บี', 'staff', EB], x: [U(6), 'x@t.test', '', null, null],
};
const EMPLOYEES = [EA, EB].map((name, i) => ({ name, nick: ['เอ', 'บี'][i], group: 'A', dayOff: 0 }));
const ID1 = 'aaaaaaaa-1111-4111-8111-11111111111a', ID2 = 'bbbbbbbb-2222-4222-8222-22222222222b', ID3 = 'cccccccc-3333-4333-8333-33333333333c';
const FILES = ['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png'];
const img = (t, type = 'image/jpeg') => new Blob([t], { type });
const DENY = 'ไม่มีสิทธิ์ส่งรูปนี้ — ส่งได้เฉพาะเครื่องที่บันทึก ภายใน 30 วัน';

/** PickupDB.supa คุยกับ PGlite ในฐานะคนที่ล็อกอินอยู่ — rpc แบบ TeamDB.rpc · storage แบบ supabase-js (คืน {data, error}) */
async function pgSide() {
  const db = new PGlite();
  await db.exec(STUB); await db.exec(STORAGE); await db.exec(SQL);
  for (const [uid, email, name, role, emp] of Object.values(PEOPLE)) {
    await db.query('insert into auth.users values ($1, $2)', [uid, email]);
    if (role) await db.query('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)', [uid, email, name, role, 'เทสต์', emp]);
  }
  let cur = null;
  async function as(uid) {
    await db.exec('reset role');
    if (!uid) return;
    if (uid === 'anon') {   // คนนอกไม่ล็อกอิน (หน้า proof.html เรียกด้วย publishable key)
      await db.query("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '{\"role\":\"anon\"}', false)");
      await db.query('set role anon');
      return;
    }
    await db.query('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
      [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]);
  }
  const blobs = new Map();
  const seen = async (bucket, name) => (await db.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).rows.length > 0;
  const bucketApi = (bucket) => ({
    async upload(path, blob, opts) {
      await as(null);
      const b = (await db.query('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucket])).rows[0];
      if (blob.size > b.file_size_limit) return { data: null, error: { message: 'The object exceeded the maximum allowed size', statusCode: '413' } };
      const type = (opts && opts.contentType) || blob.type;
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(type)) return { data: null, error: { message: `mime type ${type} is not supported`, statusCode: '415' } };
      await as(cur);
      try {
        await db.query('insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())', [bucket, path]);
      } catch (e) {
        if (/duplicate key/.test(e.message)) return { data: null, error: { message: 'The resource already exists', statusCode: '409' } };
        return { data: null, error: { message: e.message, statusCode: '403' } };
      }
      blobs.set(path, blob);
      return { data: { path }, error: null };
    },
    async createSignedUrl(path, sec) {
      await as(cur);
      // รูปแบบเดียวกับ supabase-js: <โปรเจกต์>.supabase.co/storage/v1/object/sign/<bucket>/<ไฟล์>?token=<JWT>
      return (await seen(bucket, path)) ? { data: { signedUrl: 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/' + bucket + '/' + path + '?token=fake.jwt.' + 'x'.repeat(20) + sec }, error: null }
        : { data: null, error: { message: 'Object not found', statusCode: '404' } };
    },
    async download(path) {
      await as(cur);
      return (await seen(bucket, path)) ? { data: blobs.get(path), error: null } : { data: null, error: { message: 'Object not found', statusCode: '404' } };
    },
    async remove(paths) {
      await as(cur);
      const r = (await db.query('delete from storage.objects where bucket_id = $1 and name = any ($2) returning name', [bucket, paths])).rows;
      r.forEach((x) => blobs.delete(x.name));
      return { data: r, error: null };
    },
  });
  const team = {
    mode: 'pg',
    async rpc(name, args) {
      await as(cur);
      const keys = Object.keys(args || {});
      const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`;
      const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await db.query(sql, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
    },
    storage: { from: bucketApi },
    onTables: () => () => {},
  };
  return {
    api: PDB.open(team),
    login: async (who) => { cur = who === 'anon' ? 'anon' : PEOPLE[who][0]; },
    age: async (id, days) => { await as(null); await db.query(`update public.pickup_rec set at = now() - interval '${days} days' where id = $1`, [id]); },
    linkExp: async (lid) => { await as(null); await db.query("update public.pickup_link set exp = now() - interval '1 second' where id = $1", [lid]); },
    sqlRows: async () => { await as(null); return (await db.query('select public.pickup_rows() r')).rows[0].r; },   // ที่สคริปต์ Drive ได้
  };
}

/** โหมดซ้อมเต็มทาง: TeamDB.mem (สมัคร / ขอเข้าทีม / อนุมัติ) + PickupDB.mem + รูปในที่เก็บในเครื่อง (PickupBox แบบหน่วยความจำ) */
async function demoSide() {
  const team = T.mem(null);
  for (const k of Object.keys(PEOPLE)) await team.signUp(PEOPLE[k][1], 'pass123');
  await team.signIn(PEOPLE.a[1], 'pass123'); await team.claimHead(PEOPLE.a[2]);
  await team.kvSave([{ k: 'roster/employees', v: EMPLOYEES, base: 0 }], 'เทสต์');
  for (const k of ['b', 'c', 's1', 's2']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.a[1], 'pass123');
  for (const r of await team.requests()) {
    const k = Object.keys(PEOPLE).find((x) => PEOPLE[x][1] === r.email);
    await team.approve(r.user_id, PEOPLE[k][3], PEOPLE[k][4]);
  }
  const box = globalThis.PickupBox.memBox();
  const api = PDB.open(team, null, box.files);
  return { api, login: (who) => (who === 'anon' ? team.signOut() : team.signIn(PEOPLE[who][1], 'pass123')), age: async (id, days) => api._age(id, days),
    linkExp: async (lid) => api._linkExp(lid) };
}

/** เวลาเซิร์ฟเวอร์ / เวลาเครื่อง = มีค่าหรือไม่ (สองที่เวลาไม่ตรงกันอยู่แล้ว) · ลิงก์รูป = มีหรือไม่ */
const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => {
  if (k === 'at' || k === 'dev_at' || k === 'gone_at' || k === 'exp' || k === 'made' || k === 'used_at' || k === 'off_at') return x ? 'T' : x;
  return x;
}));

const good = (o = {}) => ({ id: ID1, kind: 'app', app: ' Lalamove ', orders: ['cr-90001', ' CR-90002 ', 'cr-90001', null], boxes: 3,
  plate: ' 1กก   1234 ', link: '', plate_ok: true, bad: false, bad_note: 'ไม่ควรเก็บ', receiver: '  สมมติ   ใจดี ', files: FILES,
  dev_at: new Date().toISOString(), ...o });

async function story(side) {
  const { api, login, age, linkExp } = side;
  const out = [];
  const step = async (label, fn) => {
    try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); }
  };
  const ups = async (id, names, by) => { const r = []; for (const n of names) r.push(await api.upload(id, n, img(by + ':' + n, n.endsWith('.png') ? 'image/png' : 'image/jpeg'))); return r; };

  await login('x');
  await step('X นอกทีม อ่าน', () => api.list());
  await step('X นอกทีม บันทึก', () => api.save(good()));
  await step('X นอกทีม ถามรูปครบ', () => api.upDone(ID1));
  await login('c');
  await step('C ดูอย่างเดียว บันทึก', () => api.save(good()));
  await step('C อ่าน (ว่าง)', () => api.list());

  await login('s1');
  await step('S1 ไม่ใช่ object', () => api.save([1]));
  await step('S1 id ผิด', () => api.save(good({ id: 'abc' })));
  await step('S1 id ตัวใหญ่', () => api.save(good({ id: ID1.toUpperCase() })));
  await step('S1 ไม่เลือกประเภท', () => api.save(good({ kind: 'bike' })));
  await step('S1 แอปว่าง', () => api.save(good({ app: '   ' })));
  await step('S1 แอปยาว', () => api.save(good({ app: 'ก'.repeat(41) })));
  await step('S1 เลขออเดอร์ผิด', () => api.save(good({ orders: ['CR-1', 'ออเดอร์ไทย'] })));
  await step('S1 เลขออเดอร์สั้น', () => api.save(good({ orders: ['AB'] })));
  await step('S1 ไม่มีเลขออเดอร์', () => api.save(good({ orders: [' ', null] })));
  await step('S1 เลขออเดอร์ไม่ใช่ array', () => api.save(good({ orders: 'CR-90001' })));
  await step('S1 เลขออเดอร์ 31 เลข', () => api.save(good({ orders: Array.from({ length: 31 }, (_, i) => 'CR-' + (10000 + i)) })));
  await step('S1 กล่อง 0', () => api.save(good({ boxes: 0 })));
  await step('S1 กล่องทศนิยม', () => api.save(good({ boxes: 2.5 })));
  await step('S1 กล่องเป็นข้อความ', () => api.save(good({ boxes: '3' })));
  await step('S1 กล่อง 1000', () => api.save(good({ boxes: 1000 })));
  await step('S1 ทะเบียนยาว', () => api.save(good({ plate: '1'.repeat(21) })));
  await step('S1 ลิงก์ผิด', () => api.save(good({ link: 'lalamove.test/x' })));
  await step('S1 ลิงก์มีเว้นวรรค', () => api.save(good({ link: 'https://a.test/x y' })));
  await step('S1 หมายเหตุยาว', () => api.save(good({ bad: true, bad_note: 'ก'.repeat(201) })));
  await step('S1 ไม่ใส่ชื่อผู้รับ', () => api.save(good({ receiver: '  ' })));
  await step('S1 ชื่อผู้รับยาว', () => api.save(good({ receiver: 'ก'.repeat(61) })));
  await step('S1 ไม่มีลายเซ็น', () => api.save(good({ files: ['car.jpg', 'boxes.jpg', 'load.jpg'] })));
  await step('S1 ไฟล์ซ้ำ', () => api.save(good({ files: [...FILES, 'car.jpg'] })));
  await step('S1 ไฟล์แปลก', () => api.save(good({ files: [...FILES, 'x7.jpg'] })));
  await step('S1 ไฟล์ไม่ใช่ array', () => api.save(good({ files: 'car.jpg' })));
  await step('S1 ยังไม่มีรายการ อ่าน', () => api.list());

  await step('S1 บันทึก', () => api.save(good()));
  await step('S1 ส่งซ้ำ (เน็ตหลุดตอนรอคำตอบ) ได้ของเดิม', () => api.save(good({ boxes: 9 })));
  await step('S1 ถามรูปครบ (ยังไม่มี)', () => api.upDone(ID1));
  await step('S1 ถามรูปครบ รายการไม่มีจริง', () => api.upDone(ID3));
  await login('s2');
  await step('S2 ใช้ id ซ้ำของคนอื่น', () => api.save(good({ receiver: 'คนอื่น' })));
  await step('S2 ส่งรูปของรายการคนอื่น', () => api.upload(ID1, 'car.jpg', img('x')));
  await login('c');
  await step('C ดูอย่างเดียว ส่งรูป', () => api.upload(ID1, 'car.jpg', img('x')));
  await login('s1');
  await step('S1 ส่งรูปที่ไม่ได้แจ้งไว้', () => api.upload(ID1, 'x1.jpg', img('x')));
  await step('S1 ส่งรูปรายการที่ไม่มี', () => api.upload(ID3, 'car.jpg', img('x')));
  await step('S1 ส่งรูปใหญ่เกิน', () => api.upload(ID1, 'car.jpg', img(new Uint8Array(1048577))));
  await step('S1 ส่งรูป 2 ใบ', () => ups(ID1, ['car.jpg', 'sign.png'], 's1'));
  await step('S1 ถามรูปครบ (ขาด 2)', () => api.upDone(ID1));
  await step('S1 คันที่ได้แต้ม (รูปยังไม่ครบ)', () => api.ptsRows());
  await step('S1 ส่งรูปเดิมซ้ำ = ผ่าน ไม่ทับ', () => api.upload(ID1, 'car.jpg', img('ใหม่')));
  await step('S1 ส่งรูปที่เหลือ', () => ups(ID1, ['boxes.jpg', 'load.jpg'], 's1'));
  await step('S1 ถามรูปครบ', () => api.upDone(ID1));
  await step('S1 ถามรูปครบอีกที', () => api.upDone(ID1));

  await login('c');
  await step('C อ่าน', () => api.list());
  await step('C โหลดรูปรถ', async () => (await api.blob(ID1, 'car.jpg')).text());
  await step('C ลิงก์รูป', async () => typeof (await api.url(ID1, 'sign.png')) === 'string');
  await step('C คันที่ได้แต้ม (รูปครบ)', () => api.ptsRows());
  await step('C โหลดรูปที่ไม่มี', () => api.blob(ID1, 'x1.jpg'));

  await login('a');
  await step('A ลูกค้ารับเอง มีลิงก์ กล่องบุบ', () => api.save(good({ id: ID2, kind: 'self', app: 'Grab', orders: ['wb-55501'], boxes: 1, plate: '',
    link: ' https://track.test/a1 ', plate_ok: 'yes', bad: true, bad_note: '  มุมบุบ 1 กล่อง ', receiver: 'ลูกค้า สมมติ', acc: EB,
    files: [...FILES, 'x1.jpg'], dev_at: '2020-01-01T00:00:00Z' })));
  await step('A อ่าน (ใหม่ก่อน)', async () => (await api.list()).map((r) => r.id));
  await step('A อ่านทีละ 1', async () => (await api.list(null, 1)).map((r) => r.id));
  await step('A ถามรูปครบ ของคนอื่น', () => api.upDone(ID1));
  await step('A คันที่ได้แต้ม (หัวหน้าไม่ผูกชื่อ)', () => api.ptsRows());

  // ✏️ แก้หลังบันทึก (pickup_fix)
  const fx = (o = {}) => ({ id: ID1, base: 0, why: 'พิมพ์ผิด', ...o });
  await login('c');
  await step('C ดูอย่างเดียว แก้', () => api.fix(fx({ boxes: 4 })));
  await login('x');
  await step('X นอกทีม แก้', () => api.fix(fx({ boxes: 4 })));
  await login('s2');
  await step('S2 แก้รายการคนอื่น', () => api.fix(fx({ boxes: 4 })));
  await login('s1');
  await step('S1 แก้ ไม่ใช่ object', () => api.fix([1]));
  await step('S1 แก้ id ผิด', () => api.fix(fx({ id: 'abc' })));
  await step('S1 แก้ รายการไม่มีจริง', () => api.fix(fx({ id: ID3 })));
  await step('S1 แก้ ไม่ส่ง base', () => api.fix({ id: ID1, why: 'x', boxes: 4 }));
  await step('S1 แก้ base ผิด', () => api.fix(fx({ base: 1, boxes: 4 })));
  await step('S1 แก้ ไม่ใส่เหตุผล', () => api.fix(fx({ why: '   ', boxes: 4 })));
  await step('S1 แก้ เหตุผลยาว', () => api.fix(fx({ why: 'ก'.repeat(101), boxes: 4 })));
  await step('S1 แก้ ไม่มีอะไรเปลี่ยน', () => api.fix(fx({ boxes: 3, orders: ['cr-90001', 'CR-90002'], plate: ' 1กก 1234 ' })));
  await step('S1 แก้ เลขออเดอร์ผิด', () => api.fix(fx({ orders: ['ออเดอร์ไทย'] })));
  await step('S1 แก้ ไม่มีเลขออเดอร์', () => api.fix(fx({ orders: [] })));
  await step('S1 แก้ กล่อง 0', () => api.fix(fx({ boxes: 0 })));
  await step('S1 แก้ ประเภทแปลก', () => api.fix(fx({ kind: 'bike' })));
  await step('S1 แก้ แอปว่าง', () => api.fix(fx({ app: '  ' })));
  await step('S1 แก้ ผู้รับว่าง', () => api.fix(fx({ receiver: ' ' })));
  await step('S1 แก้ ทะเบียนยาว', () => api.fix(fx({ plate: '1'.repeat(21) })));
  await step('S1 แก้เลขออเดอร์ + กล่อง', () => api.fix(fx({ why: '  พิมพ์   เลขผิด ', orders: ['cr-90003', 'CR-90002', null], boxes: 4 })));
  await step('S1 แก้ซ้ำด้วย base เดิม', () => api.fix(fx({ boxes: 5 })));
  await step('S1 เปลี่ยนเป็นลูกค้ารับเอง + กล่องมีปัญหา', () => api.fix(fx({ base: 1, kind: 'self', bad: true, bad_note: ' บุบ ', receiver: 'ลูกค้า สมมติ' })));
  await login('b');
  await step('B หัวหน้ากะ แก้ของพนักงาน', () => api.fix(fx({ base: 2, kind: 'app', app: 'Grab', bad: false })));
  await age(ID1, 2);
  await login('s1');
  await step('S1 แก้หลัง 24 ชม.', () => api.fix(fx({ base: 3, boxes: 6 })));
  await step('S1 อ่าน ของตัวเอง', async () => (await api.list()).map((r) => [r.id, r.mine, r.fixes.length]));
  await login('a');
  await step('A หัวหน้าแก้หลัง 24 ชม.', () => api.fix(fx({ base: 3, plate: '1กข 9999' })));
  for (let i = 0; i < 20; i++) await api.fix({ id: ID2, base: i, why: 'ลองนับ', boxes: i % 2 ? 1 : 2 });
  await step('A แก้ครบ 20 ครั้ง', () => api.fix({ id: ID2, base: 20, why: 'ลองนับ', boxes: 7 }));
  await step('A อ่าน ของใคร', async () => (await api.list()).map((r) => [r.id, r.mine, r.fixes.length]));

  // 🔗 ลิงก์หลักฐาน (pickup_link_*) — รหัส / id ลิงก์สุ่ม: เก็บไว้ใน K แล้วโชว์ในผลเป็น 'K' / 'L'
  const K = {};
  const lk = (l) => (l && typeof l === 'object' ? { ...l, id: /^[0-9a-f-]{36}$/.test(l.id) ? 'L' : l.id } : l);
  const mk = (label, key, id, files, days) => step(label, async () => {
    const r = await api.linkMake(id, files, days);
    if (key) K[key] = r;
    return { token: /^[0-9a-f]{64}$/.test(r.token) ? 'K' : r.token, link: lk(r.link) };
  });
  const view = (label, key) => step(label, async () => {
    const v = await api.linkOpen(typeof key === 'string' && K[key] ? K[key].token : key);
    return { ...v, urls: Object.keys(v.urls).sort().map((f) => [f, typeof v.urls[f] === 'string' && v.urls[f].length > 0]) };
  });
  await login('s1');
  await mk('S1 พนักงานสร้างลิงก์', null, ID1, FILES, 7);
  await login('c');
  await step('C ดูอย่างเดียว ดูลิงก์', () => api.links(ID1));
  await login('x');
  await mk('X นอกทีม สร้างลิงก์', null, ID1, FILES, 7);
  await login('b');
  await mk('B ลิงก์ id ผิด', null, 'abc', FILES, 7);
  await mk('B ลิงก์ รายการไม่มีจริง', null, ID3, FILES, 7);
  await mk('B ลิงก์ รูปยังไม่ครบ', null, ID2, [...FILES, 'x1.jpg'], 7);
  await mk('B ลิงก์ อายุ 5 วัน', null, ID1, FILES, 5);
  await mk('B ลิงก์ อายุเป็นข้อความ', null, ID1, FILES, '7');
  await mk('B ลิงก์ ไฟล์ไม่ครบ', null, ID1, ['car.jpg', 'sign.png'], 7);
  await mk('B สร้างลิงก์ 7 วัน', 'b7', ID1, FILES, 7);
  await mk('B สร้างลิงก์ 3 วัน', 'b3', ID1, FILES, 3);
  await step('B ดูลิงก์ของคัน (ใหม่ก่อน)', async () => (await api.links(ID1)).map(lk));
  await step('B ดูลิงก์ คันที่ไม่มีลิงก์', () => api.links(ID2));
  await login('anon');
  await view('ไม่ล็อกอิน เปิดลิงก์ รหัสผิดรูป', 'abc');
  await view('ไม่ล็อกอิน เปิดลิงก์ รหัสไม่มีจริง', '0'.repeat(64));
  await view('ไม่ล็อกอิน เปิดลิงก์', 'b7');
  await view('ไม่ล็อกอิน เปิดลิงก์อีกครั้ง', 'b7');
  await login('b');
  await step('B ดูลิงก์ หลังมีคนเปิด', async () => (await api.links(ID1)).map(lk));
  await step('B ยกเลิกลิงก์ 3 วัน', async () => lk(await api.linkOff(K.b3.link.id)));
  await step('B ยกเลิกซ้ำ', async () => lk(await api.linkOff(K.b3.link.id)));
  await step('B ยกเลิก ลิงก์ไม่มีจริง', () => api.linkOff(ID3));
  await login('s2');
  await step('S2 พนักงานยกเลิกลิงก์', () => api.linkOff(K.b7.link.id));
  await login('anon');
  await view('ไม่ล็อกอิน เปิดลิงก์ที่ยกเลิก', 'b3');
  await linkExp(K.b7.link.id);
  await view('ไม่ล็อกอิน เปิดลิงก์หมดอายุ', 'b7');
  await login('a');
  await mk('A สร้างลิงก์ 30 วัน', 'a30', ID1, FILES, 30);
  for (let i = 0; i < 17; i++) await api.linkMake(ID1, FILES, 3);
  await mk('A สร้างลิงก์ที่ 21', null, ID1, FILES, 3);
  await step('A นับลิงก์ของคัน', async () => (await api.links(ID1)).length);

  await step('A ครบปีหรือยัง (ยัง)', () => api.due());
  await step('A ลบรูปก่อนครบปี', () => api.remove([ID1 + '/car.jpg']));
  await step('A บอกลบแล้ว ก่อนครบปี', () => api.gone(ID1));
  await step('C โหลดรูปหลังลองลบ ยังอยู่', async () => { await login('c'); return (await api.blob(ID1, 'car.jpg')).text(); });

  await age(ID1, 31);
  await login('s1');
  await step('S1 ส่งรูปหลัง 30 วัน', () => api.upload(ID1, 'x1.jpg', img('x')));
  await age(ID1, 366);
  await login('b');
  await step('B ครบปี', () => api.due());
  await step('B บอกลบแล้ว ทั้งที่รูปยังอยู่', () => api.gone(ID1));
  await login('x');
  await step('X นอกทีม ลบรูป', () => api.remove(FILES.map((f) => ID1 + '/' + f)));
  await login('c');
  await step('C ลบรูปอายุครบปี', () => api.remove([...FILES, 'x1.jpg'].map((f) => ID1 + '/' + f)));
  await step('C บอกลบแล้ว', () => api.gone(ID1));
  await step('C บอกลบแล้วซ้ำ', () => api.gone(ID1));
  await step('C ครบปี (หมดแล้ว)', () => api.due());
  await step('C ถามรูปครบ หลังลบ', () => api.upDone(ID1));
  await step('C โหลดรูปหลังลบ', () => api.blob(ID1, 'car.jpg'));
  await step('C บอกลบแล้ว รายการไม่มีจริง', () => api.gone(ID3));
  await login('anon');
  await view('ไม่ล็อกอิน เปิดลิงก์ หลังลบรูป', 'a30');
  await login('a');
  await mk('A สร้างลิงก์ หลังลบรูป', null, ID1, FILES, 7);
  await age(ID2, 400);
  await login('s2');
  await step('S2 ลบอัตโนมัติ (TeamPickup.purge)', () => P.purge(api));
  await step('S2 อ่านหลังลบ', async () => (await api.list()).map((r) => [r.id, !!r.gone_at, r.up_ok]));
  await step('S2 ไฟล์สำรอง (ปุ่ม ⬇)', () => api.exportRows());
  await login('x');
  await step('X นอกทีม ไฟล์สำรอง', () => api.exportRows());
  await step('X นอกทีม คันที่ได้แต้ม', () => api.ptsRows());
  return out;
}

describe('ส่งมอบด่วน — โหมดซ้อมกับ SQL จริงได้ผลเดียวกันทุกขั้น', () => {
  it('เรื่องเดียวกันทั้งเรื่อง', async () => {
    const pg = await story(await pgSide());
    const demo = await story(await demoSide());
    expect(demo.length).toBe(pg.length);
    for (let i = 0; i < pg.length; i++) expect([i, ...demo[i]]).toEqual([i, ...pg[i]]);
    // จุดที่ต้องเป็นจริง (กันทั้งสองฝั่งผิดเหมือนกัน)
    const get = (label) => pg.find((s) => s[0] === label)[1];
    expect(get('X นอกทีม อ่าน')).toEqual([]);
    expect(get('X นอกทีม บันทึก')).toBe('ERR ไม่มีสิทธิ์บันทึกส่งมอบ');
    expect(get('C ดูอย่างเดียว บันทึก')).toBe('ERR ไม่มีสิทธิ์บันทึกส่งมอบ');
    expect(get('S1 id ตัวใหญ่')).toBe('ERR รหัสรายการไม่ถูกต้อง');
    expect(get('S1 เลขออเดอร์ผิด')).toBe('ERR เลขออเดอร์ "ออเดอร์ไทย" ไม่ถูกต้อง');
    expect(get('S1 ไม่มีเลขออเดอร์')).toBe('ERR ใส่เลขออเดอร์อย่างน้อย 1 เลข');
    expect(get('S1 กล่องเป็นข้อความ')).toBe('ERR จำนวนกล่องต้องเป็น 1–999');
    expect(get('S1 ลิงก์มีเว้นวรรค')).toBe('ERR ลิงก์ติดตามต้องขึ้นต้นด้วย https://');
    expect(get('S1 ไฟล์แปลก')).toBe('ERR รูปไม่ครบ — ต้องมีรูปรถ กล่องทั้งหมด กล่องบนรถ และลายเซ็นผู้รับ');
    expect(get('S1 บันทึก')).toMatchObject({ id: ID1, kind: 'app', app: 'Lalamove', orders: ['CR-90001', 'CR-90002'], boxes: 3, plate: '1กก 1234',
      link: '', plate_ok: null, bad: false, bad_note: '', receiver: 'สมมติ ใจดี', files: FILES, up_ok: false, by: 'เอ', at: 'T', dev_at: 'T', gone_at: null, acc: EA });
    expect(get('S1 บันทึก')).not.toHaveProperty('uid');
    expect(get('S1 ส่งซ้ำ (เน็ตหลุดตอนรอคำตอบ) ได้ของเดิม')).toMatchObject({ boxes: 3 });
    expect(get('S2 ใช้ id ซ้ำของคนอื่น')).toBe('ERR รหัสรายการซ้ำกับของคนอื่น');
    for (const k of ['S2 ส่งรูปของรายการคนอื่น', 'C ดูอย่างเดียว ส่งรูป', 'S1 ส่งรูปที่ไม่ได้แจ้งไว้', 'S1 ส่งรูปรายการที่ไม่มี', 'S1 ส่งรูปหลัง 30 วัน']) expect(get(k), k).toBe('ERR ' + DENY);
    expect(get('S1 ส่งรูปใหญ่เกิน')).toBe('ERR รูปใหญ่เกิน 1 MB');
    expect(get('S1 ถามรูปครบ (ยังไม่มี)')).toEqual({ ok: false, missing: ['boxes.jpg', 'car.jpg', 'load.jpg', 'sign.png'] });
    expect(get('S1 ถามรูปครบ (ขาด 2)')).toEqual({ ok: false, missing: ['boxes.jpg', 'load.jpg'] });
    expect(get('S1 ถามรูปครบ')).toEqual({ ok: true, missing: [] });
    expect(get('C โหลดรูปรถ')).toBe('s1:car.jpg');      // ส่งซ้ำไม่ทับของเดิม
    expect(get('C อ่าน')[0]).toMatchObject({ id: ID1, up_ok: true });
    expect(get('A ลูกค้ารับเอง มีลิงก์ กล่องบุบ')).toMatchObject({ kind: 'self', app: '', link: 'https://track.test/a1', plate_ok: false,
      bad: true, bad_note: 'มุมบุบ 1 กล่อง', dev_at: null, by: 'หัวหน้า ก', acc: null });   // acc ส่งมาเองไม่ได้ · หัวหน้าไม่ผูกชื่อ = ไม่มี
    // แต้มลงข้อมูล: เฉพาะคันที่รูป + ลายเซ็นขึ้นครบ และรู้ชื่อในตารางกะของคนบันทึก
    expect(get('S1 คันที่ได้แต้ม (รูปยังไม่ครบ)')).toEqual([]);
    expect(get('C คันที่ได้แต้ม (รูปครบ)')).toEqual([{ id: ID1, at: 'T', acc: EA, ord: 'CR-90001' }]);
    expect(get('A คันที่ได้แต้ม (หัวหน้าไม่ผูกชื่อ)')).toEqual([{ id: ID1, at: 'T', acc: EA, ord: 'CR-90001' }]);
    expect(get('X นอกทีม คันที่ได้แต้ม')).toEqual([]);
    expect(get('A อ่าน (ใหม่ก่อน)')).toEqual([ID2, ID1]);
    expect(get('A อ่านทีละ 1')).toEqual([ID2]);
    expect(get('A ครบปีหรือยัง (ยัง)')).toEqual([]);
    expect(get('A ลบรูปก่อนครบปี')).toBe(0);
    expect(get('A บอกลบแล้ว ก่อนครบปี')).toBe('ERR รายการนี้ยังไม่ครบ 1 ปี — ลบรูปไม่ได้');
    expect(get('B ครบปี')).toEqual([{ id: ID1, files: FILES }]);
    expect(get('B บอกลบแล้ว ทั้งที่รูปยังอยู่')).toBe('ERR ยังลบรูปไม่หมด (เหลือ 4 ไฟล์)');
    expect(get('X นอกทีม ลบรูป')).toBe(0);
    expect(get('C ลบรูปอายุครบปี')).toBe(4);
    expect(get('C บอกลบแล้ว')).toMatchObject({ id: ID1, gone_at: 'T' });
    expect(get('C โหลดรูปหลังลบ')).toBe('ERR ไม่พบรูปนี้ (อาจลบแล้วเมื่อครบ 1 ปี)');
    expect(get('S2 ลบอัตโนมัติ (TeamPickup.purge)')).toBe(1);
    expect(get('S2 อ่านหลังลบ')).toEqual([[ID1, true, true], [ID2, true, false]]);
    const bk = get('S2 ไฟล์สำรอง (ปุ่ม ⬇)');
    expect(bk.flatMap((c) => c.v.map((r) => r.id)).sort()).toEqual([ID1, ID2]);
    expect(bk.every((c) => /^pickup\/rec\/\d{4}-\d\d$/.test(c.k) && c.rev === 0 && c.by === '')).toBe(true);
    expect(JSON.stringify(bk)).not.toContain('"uid"');
    expect(get('X นอกทีม ไฟล์สำรอง')).toEqual([]);
    // ✏️ แก้หลังบันทึก
    for (const k of ['C ดูอย่างเดียว แก้', 'X นอกทีม แก้']) expect(get(k), k).toBe('ERR ไม่มีสิทธิ์แก้รายการส่งมอบ');
    for (const k of ['S2 แก้รายการคนอื่น', 'S1 แก้หลัง 24 ชม.']) expect(get(k), k).toBe('ERR แก้ได้เฉพาะรายการของตัวเอง ภายใน 24 ชม. — ให้หัวหน้าแก้ให้');
    for (const k of ['S1 แก้ ไม่ส่ง base', 'S1 แก้ base ผิด', 'S1 แก้ซ้ำด้วย base เดิม']) expect(get(k), k).toBe('ERR มีคนแก้รายการนี้ไปก่อนแล้ว — ปิดแล้วเปิดใหม่');
    expect(get('S1 แก้ ไม่ใส่เหตุผล')).toBe('ERR ใส่เหตุผลที่แก้');
    expect(get('S1 แก้ เหตุผลยาว')).toBe('ERR เหตุผลยาวเกิน 100 ตัว');
    expect(get('S1 แก้ ไม่มีอะไรเปลี่ยน')).toBe('ERR ไม่มีอะไรเปลี่ยน');
    expect(get('S1 แก้ เลขออเดอร์ผิด')).toBe('ERR เลขออเดอร์ "ออเดอร์ไทย" ไม่ถูกต้อง');
    expect(get('S1 แก้ ไม่มีเลขออเดอร์')).toBe('ERR ใส่เลขออเดอร์อย่างน้อย 1 เลข');
    expect(get('S1 แก้ แอปว่าง')).toBe('ERR เลือกแอปขนส่ง');
    expect(get('S1 แก้ ผู้รับว่าง')).toBe('ERR ใส่ชื่อผู้รับ');
    const f1 = get('S1 แก้เลขออเดอร์ + กล่อง');
    expect(f1).toMatchObject({ id: ID1, orders: ['CR-90003', 'CR-90002'], boxes: 4, mine: true, by: 'เอ', acc: EA, up_ok: true });
    expect(f1.fixes).toEqual([{ at: 'T', by: 'เอ', why: 'พิมพ์ เลขผิด', old: { orders: ['CR-90001', 'CR-90002'], boxes: 3 }, new: { orders: ['CR-90003', 'CR-90002'], boxes: 4 } }]);
    const f2 = get('S1 เปลี่ยนเป็นลูกค้ารับเอง + กล่องมีปัญหา');
    expect(f2).toMatchObject({ kind: 'self', app: '', bad: true, bad_note: 'บุบ', receiver: 'ลูกค้า สมมติ' });
    expect(f2.fixes[1]).toMatchObject({ old: { kind: 'app', app: 'Lalamove', bad: false, bad_note: '', receiver: 'สมมติ ใจดี' },
      new: { kind: 'self', app: '', bad: true, bad_note: 'บุบ', receiver: 'ลูกค้า สมมติ' } });
    const f3 = get('B หัวหน้ากะ แก้ของพนักงาน');
    expect(f3).toMatchObject({ kind: 'app', app: 'Grab', bad: false, bad_note: '', mine: false, by: 'เอ' });   // ผู้ส่งมอบยังเป็นคนเดิม
    expect(f3.fixes[2]).toMatchObject({ by: 'หัวหน้ากะ ข', old: { kind: 'self', app: '', bad: true, bad_note: 'บุบ' }, new: { kind: 'app', app: 'Grab', bad: false, bad_note: '' } });
    expect(get('S1 อ่าน ของตัวเอง')).toEqual([[ID2, false, 0], [ID1, true, 3]]);
    expect(get('A หัวหน้าแก้หลัง 24 ชม.')).toMatchObject({ plate: '1กข 9999', mine: false });
    expect(get('A แก้ครบ 20 ครั้ง')).toBe('ERR แก้รายการนี้ครบ 20 ครั้งแล้ว');
    expect(get('A อ่าน ของใคร')).toEqual([[ID2, true, 20], [ID1, false, 4]]);
    expect(bk.flatMap((c) => c.v.map((r) => r.fixes.length)).sort()).toEqual([20, 4]);    // ประวัติอยู่ในไฟล์สำรอง
    expect(JSON.stringify(bk)).not.toContain('"mine"');
    // 🔗 ลิงก์หลักฐาน
    for (const k of ['S1 พนักงานสร้างลิงก์', 'C ดูอย่างเดียว ดูลิงก์', 'X นอกทีม สร้างลิงก์', 'S2 พนักงานยกเลิกลิงก์'])
      expect(get(k), k).toBe('ERR ลิงก์หลักฐานใช้ได้เฉพาะหัวหน้า / หัวหน้ากะ');
    expect(get('B ลิงก์ id ผิด')).toBe('ERR รหัสรายการไม่ถูกต้อง');
    expect(get('B ลิงก์ รายการไม่มีจริง')).toBe('ERR ไม่พบรายการส่งมอบนี้');
    expect(get('B ลิงก์ รูปยังไม่ครบ')).toBe('ERR รูปของคันนี้ยังขึ้นไม่ครบ — ให้เครื่องที่บันทึกเปิดหน้าส่งมอบด่วนก่อน');
    for (const k of ['B ลิงก์ อายุ 5 วัน', 'B ลิงก์ อายุเป็นข้อความ']) expect(get(k), k).toBe('ERR เลือกอายุลิงก์: 3 / 7 / 30 วัน');
    expect(get('B ลิงก์ ไฟล์ไม่ครบ')).toBe('ERR ลิงก์รูปไม่ครบ — ลองใหม่อีกครั้ง');
    expect(get('B สร้างลิงก์ 7 วัน')).toEqual({ token: 'K', link: { id: 'L', rec: ID1, days: 7, exp: 'T', at: 'T', by: 'หัวหน้ากะ ข',
      off_at: null, off_by: '', used_n: 0, used_at: null } });
    expect(get('B ดูลิงก์ของคัน (ใหม่ก่อน)').map((l) => l.days)).toEqual([3, 7]);
    expect(get('B ดูลิงก์ คันที่ไม่มีลิงก์')).toEqual([]);
    for (const k of ['ไม่ล็อกอิน เปิดลิงก์ รหัสผิดรูป', 'ไม่ล็อกอิน เปิดลิงก์ รหัสไม่มีจริง']) expect(get(k), k).toBe('ERR ลิงก์ไม่ถูกต้อง — ขอลิงก์ใหม่จากทีม Outbound');
    const v1 = get('ไม่ล็อกอิน เปิดลิงก์');
    expect(v1).toMatchObject({ exp: 'T', made: 'T', rec: { at: 'T', kind: 'app', app: 'Grab', boxes: 4, plate: '1กข 9999', bad: false, receiver: 'ลูกค้า สมมติ', files: FILES, gone: false } });
    expect(v1.urls).toEqual(FILES.slice().sort().map((f) => [f, true]));
    expect(v1.rec.fixes.length).toBe(4);
    expect(JSON.stringify(v1)).not.toMatch(/"by"|"uid"|"acc"|"mine"|"id"|เอ"|หัวหน้า/);   // ไม่มีชื่อคนในทีม ไม่มีรหัสภายใน
    expect(get('B ดูลิงก์ หลังมีคนเปิด').map((l) => [l.days, l.used_n, l.used_at])).toEqual([[3, 0, null], [7, 2, 'T']]);
    expect(get('B ยกเลิกลิงก์ 3 วัน')).toMatchObject({ days: 3, off_at: 'T', off_by: 'หัวหน้ากะ ข' });
    expect(get('B ยกเลิกซ้ำ')).toEqual(get('B ยกเลิกลิงก์ 3 วัน'));
    expect(get('B ยกเลิก ลิงก์ไม่มีจริง')).toBe('ERR ไม่พบลิงก์นี้');
    expect(get('ไม่ล็อกอิน เปิดลิงก์ที่ยกเลิก')).toBe('ERR ลิงก์นี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากทีม Outbound');
    expect(get('ไม่ล็อกอิน เปิดลิงก์หมดอายุ')).toBe('ERR ลิงก์นี้หมดอายุแล้ว — ขอลิงก์ใหม่จากทีม Outbound');
    expect(get('A สร้างลิงก์ 30 วัน')).toMatchObject({ token: 'K', link: { days: 30, by: 'หัวหน้า ก' } });
    expect(get('A สร้างลิงก์ที่ 21')).toBe('ERR คันนี้สร้างลิงก์ครบ 20 ลิงก์แล้ว');
    expect(get('A นับลิงก์ของคัน')).toBe(20);
    expect(get('ไม่ล็อกอิน เปิดลิงก์ หลังลบรูป')).toMatchObject({ rec: { gone: true }, urls: [] });
    expect(get('A สร้างลิงก์ หลังลบรูป')).toBe('ERR ลบรูปของคันนี้แล้ว (ครบ 1 ปี) — สร้างลิงก์ไม่ได้');
    expect(JSON.stringify(bk)).not.toContain('token');                                     // ลิงก์ไม่อยู่ในไฟล์สำรอง
  }, 60000);

  it('ปุ่ม ⬇ ในแอปทีมได้ก้อนตรงกับที่สคริปต์ Drive ได้ (pickup_rows) ทุกตัวอักษร · คนละเดือนไทย = คนละก้อน', async () => {
    const { api, login, age, sqlRows } = await pgSide();
    await login('s1');
    expect(await api.exportRows()).toEqual([]);
    expect(await sqlRows()).toEqual([]);
    await api.save(good());
    await api.save(good({ id: ID2, orders: ['wb-55501'] }));
    await api.save(good({ id: ID3, kind: 'self', orders: ['wb-55502'], receiver: 'ลูกค้ารับเอง' }));
    await age(ID1, 40); await age(ID3, 40);
    const mine = await api.exportRows(), sql = await sqlRows();
    expect(mine).toEqual(sql);
    expect(mine.length).toBe(2);
    expect(mine[0].v.map((r) => r.id)).toEqual([ID1, ID3]);   // ในก้อนเรียงตามเวลา
  }, 60000);
});
