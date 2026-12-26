// แอป Outbound Team — โหมดซ้อม (TeamDB.mem) ต้องทำตามกฎชุดเดียวกับ supabase/team.sql
// เดินเรื่องเดียวกันกับสองที่: โหมดซ้อม กับ SQL จริงบน PGlite แล้วผลต้องเหมือนกันทุกขั้น
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

await import('../../public/team/team-db.js');
const T = globalThis.TeamDB;

const SQL = readFileSync(new URL('../../supabase/team.sql', import.meta.url), 'utf8');
const STUB = `
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, encrypted_password text, updated_at timestamptz);
create schema extensions;
create function extensions.gen_salt(text) returns text language sql as $$ select '$2a$06$salt' $$;
create function extensions.crypt(text, text) returns text language sql as $$ select '$2a$06$' || md5($1) $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated; grant execute on all functions in schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
create publication supabase_realtime;
`;

/** TeamDB แบบเดียวกับ supa() แต่คุยกับ PGlite ตรง ๆ ในฐานะคนที่ล็อกอินอยู่ — บัญชี / รหัสผ่านจำลองในเทสต์ */
function pgApi(db) {
  const users = {}; let me = null, n = 0;
  async function as() {
    await db.exec('reset role');
    await db.query('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
      [me ? me.uid : '', me ? JSON.stringify({ sub: me.uid, email: me.email }) : '']);
  }
  async function run(sql, args) {
    if (!me) throw new Error('ยังไม่ได้ล็อกอิน');
    await as();
    try { return (await db.query(sql, args)).rows; } catch (e) { throw new Error(T.thai(e)); }
  }
  const rpc1 = async (sql, args) => (await run(sql, args))[0].r;
  const act = async (sql, args) => { await run(sql, args); };   // ฟังก์ชัน void — supa() คืน null เหมือนกัน
  return {
    mode: 'pg',
    async signUp(email, pw) {
      if (users[email]) throw new Error('อีเมลนี้สมัครแล้ว — กด "เข้าสู่ระบบ" แทน');
      const uid = '00000000-0000-0000-0000-' + String(++n).padStart(12, '0');
      await db.exec('reset role'); await db.query('insert into auth.users values ($1, $2)', [uid, email]);
      users[email] = { uid, pw }; me = { uid, email }; return { ...me };
    },
    async signIn(email, pw) { const u = users[email]; if (!u || u.pw !== pw) throw new Error('อีเมลหรือรหัสผ่านไม่ถูก'); me = { uid: u.uid, email }; return { ...me }; },
    async signOut() { me = null; },
    async session() { return me && { ...me }; },
    me: () => rpc1('select public.team_me() r'),
    claimHead: (nm) => act('select public.team_claim_first_head($1)', [nm]),
    request: (nm) => act('select public.team_request($1)', [nm]),
    members: () => run('select * from public.team_members order by at'),
    requests: () => run('select * from public.team_requests order by at'),
    approve: (u, r, e) => act('select public.team_approve($1, $2, $3)', [u, r, e == null ? null : e]),
    reject: (u) => act('select public.team_reject($1)', [u]),
    setMember: (u, r, a, nm, e) => act('select public.team_set_member($1, $2, $3, $4, $5)', [u, r, a, nm, e == null ? null : e]),
    resetPw: (u) => rpc1('select public.team_reset_pw($1) r', [u]),
    pwDone: () => act('select public.team_pw_done()'),
    logisList: () => rpc1('select public.team_logis_list() r'),
    logisSet: (u, n, m, a) => act('select public.team_logis_set($1, $2, $3, $4)', [u, n || '', m || [], a == null ? null : !!a]),
    logisDrop: (u) => act('select public.team_logis_drop($1)', [u]),
    kvGet: (keys) => run('select * from public.team_kv where k = any($1::text[]) order by k', [keys]),
    kvSince: (rev) => run('select * from public.team_kv where rev > $1 order by rev', [rev || 0]),
    kvSave: (items, by) => rpc1('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by || '']),
    shareSet: (kind, tok) => act('select public.team_set_share($1, $2)', [kind, tok]),
    shareState: () => rpc1('select public.team_share_state() r'),
    async shareCheck(kind, tok) {
      if (kind !== 'hr' && kind !== 'logis') throw new Error('ไม่รู้จักหน้านี้');
      await run(`select public.team_share_${kind}($1) r`, [tok]);
      return true;
    },
    backup: (tok) => rpc1('select public.team_backup($1) r', [tok]),
  };
}

/** เรื่องเดียวกันทุกขั้น — คืนบันทึกผล (ค่า หรือข้อความผิดพลาด) ไม่เอา id / เวลา / rev ตัวจริงมาเทียบ */
async function story(api) {
  const out = [], uid = {};
  const step = async (label, fn) => {
    try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); }
  };
  const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => {
    if (k === 'user_id' || k === 'at' || k === 'uid' || k === 'made') return undefined;
    if (k === 'used') return x ? 'ใช้แล้ว' : x;
    if (k === 'rev' || k === 'revs') return typeof x === 'number' ? 'n' : x && typeof x === 'object' ? Object.keys(x) : x;
    return x;
  }));
  const login = async (email) => { const s = await api.signIn(email, 'pass123'); uid[email] = s.uid; };
  for (const e of ['a@t.test', 'b@t.test', 'c@t.test', 'd@t.test', 'e@t.test']) { const s = await api.signUp(e, 'pass123'); uid[e] = s.uid; }

  await login('a@t.test');
  await step('A me ทีมว่าง', () => api.me());
  await step('A เป็นหัวหน้า', () => api.claimHead('หัวหน้า ก'));
  await login('b@t.test');
  await step('B แย่งหัวหน้า', () => api.claimHead('บี'));
  await step('B อ่านคน', () => api.members());
  await step('B อ่านข้อมูล', () => api.kvSince(0));
  await step('B ขอแบบไม่มีชื่อ', () => api.request(' '));
  await step('B ขอเข้าทีม', () => api.request('หัวหน้ากะ บี'));
  await step('B เห็นคำขอตัวเอง', () => api.requests());
  await step('B บันทึกก่อนอนุมัติ', () => api.kvSave([{ k: 'roster/a', v: 1, base: 0 }]));
  await step('B อนุมัติตัวเอง', () => api.approve(uid['b@t.test'], 'head'));
  await login('c@t.test');
  await step('C ขอเข้าทีม', () => api.request('คนดู ซี'));
  await login('a@t.test');
  await step('A เห็นคำขอ', () => api.requests());
  await step('A สิทธิ์มั่ว', () => api.approve(uid['b@t.test'], 'boss'));
  await step('A อนุมัติ B', () => api.approve(uid['b@t.test'], 'lead'));
  await step('A อนุมัติ C', () => api.approve(uid['c@t.test'], 'viewer'));
  await step('A อนุมัติซ้ำ', () => api.approve(uid['c@t.test'], 'viewer'));
  await step('A รายชื่อทีม', () => api.members());
  await login('b@t.test');
  await step('B บันทึกสองก้อน', () => api.kvSave([{ k: 'roster/employees', v: [{ name: 'สมชาย' }], base: 0 }, { k: 'roster/ot/2026-12', v: { x: 2 }, base: 0 }], 'บี'));
  await login('a@t.test');
  await step('A บันทึกทับ rev เก่า', () => api.kvSave([{ k: 'roster/employees', v: [], base: 0 }, { k: 'roster/late/2026-12', v: {}, base: 0 }]));
  const rows = await api.kvSince(0);
  const e1 = rows.find((r) => r.k === 'roster/employees').rev;
  await step('A บันทึกต่อจาก rev ล่าสุด', () => api.kvSave([{ k: 'roster/employees', v: [{ name: 'สมชาย' }, { name: 'สมหญิง' }], base: e1 }]));
  await step('A ก้อนไม่มีแต่บอก rev', () => api.kvSave([{ k: 'roster/none', v: 1, base: 7 }]));
  await step('A ชื่อก้อนผิด', () => api.kvSave([{ k: 'Bad/../k', v: 1, base: 0 }]));
  await step('A ส่งว่าง', () => api.kvSave([]));
  await step('A ข้อมูลใหม่กว่า rev', async () => (await api.kvSince(e1)).map((r) => [r.k, r.v, r.by]));
  await login('c@t.test');
  await step('C อ่านได้', async () => (await api.kvSince(0)).map((r) => r.k));
  await step('C บันทึกไม่ได้', () => api.kvSave([{ k: 'roster/x', v: 1, base: 0 }]));
  await step('C อ่านเฉพาะก้อน', async () => (await api.kvGet(['roster/ot/2026-12', 'roster/none', 'roster/employees'])).map((r) => [r.k, r.v]));
  await login('b@t.test');
  await step('B ตั้งรหัส HR ไม่ได้', () => api.shareSet('hr', '12345678'));
  await step('B ดูสถานะรหัสไม่ได้', () => api.shareState());
  await login('a@t.test');
  await step('A เช็คก่อนตั้ง', () => api.shareCheck('hr', 'อะไรก็ได้'));
  await step('A รหัสสั้น', () => api.shareSet('hr', '1234567'));
  await step('A หน้าแปลก', () => api.shareSet('boss', '12345678'));
  await step('A ตั้ง HR', () => api.shareSet('hr', '  hr-pass-1  '));
  await step('A ตั้ง Logis ซ้ำ HR', () => api.shareSet('logis', 'hr-pass-1'));
  await step('A ตั้ง Logis', () => api.shareSet('logis', 'รหัสโลจิส'));
  await step('A สถานะรหัส', () => api.shareState());
  await step('A เช็ค HR ผิด', () => api.shareCheck('hr', 'hr-pass-2'));
  await step('A เช็ค HR ถูก (มีช่องว่าง)', () => api.shareCheck('hr', ' hr-pass-1'));
  await step('A เช็ค Logis ถูก', () => api.shareCheck('logis', 'รหัสโลจิส'));
  await step('A ปิด Logis', () => api.shareSet('logis', ''));
  await step('A สถานะหลังปิด', () => api.shareState());
  await step('A เช็ค Logis หลังปิด', () => api.shareCheck('logis', 'รหัสโลจิส'));
  const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789';
  await step('สำรองก่อนสร้างรหัส', () => api.backup(CODE));
  await step('A รหัสสำรองสั้น', () => api.shareSet('backup', 'abcdefgh12345678'));
  await step('A รหัสสำรองซ้ำ HR', () => api.shareSet('hr', 'hr-pass-1-ยาวพอเป็นรหัสสำรองได้'));
  await step('A รหัสสำรองซ้ำรหัส HR', () => api.shareSet('backup', 'hr-pass-1-ยาวพอเป็นรหัสสำรองได้'));
  await step('A ตั้ง HR กลับ', () => api.shareSet('hr', 'hr-pass-1'));
  await step('A สร้างรหัสสำรอง', () => api.shareSet('backup', CODE));
  await step('A สถานะก่อนสำรอง', async () => (await api.shareState()).backup);
  await step('สำรองรหัสผิด', () => api.backup(CODE.slice(1) + 'x'));
  await step('สำรองได้ทุกก้อน', () => api.backup(' ' + CODE + ' '));
  await step('A สถานะหลังสำรอง', async () => (await api.shareState()).backup);
  await step('A สร้างรหัสสำรองใหม่ = ลืมเวลาสำรอง', async () => { await api.shareSet('backup', CODE.split('').reverse().join('')); return (await api.shareState()).backup; });
  await step('สำรองด้วยรหัสเดิม', () => api.backup(CODE));
  // พนักงาน (staff): ผูกคนในตารางกะ · เห็นแค่ของตัวเอง · บันทึกได้แค่สมุดกะ · ชื่อคนบันทึกเป็นชื่อบัญชี
  await login('d@t.test');
  await step('D ขอเข้าทีม', () => api.request('ดี'));
  await login('a@t.test');
  await step('A งานหัวหน้า', () => api.kvSave([{ k: 'roster/headTasks', v: [{ id: 'x' }], base: 0 }]));
  await step('A พนักงานไม่ผูกคน', () => api.approve(uid['d@t.test'], 'staff'));
  await step('A ผูกคนที่ไม่มี', () => api.approve(uid['d@t.test'], 'staff', 'ไม่มีคนนี้'));
  await step('A อนุมัติ D เป็นพนักงาน', () => api.approve(uid['d@t.test'], 'staff', 'สมหญิง'));
  await step('A ผูก C ซ้ำคน', () => api.setMember(uid['c@t.test'], 'staff', true, '', 'สมหญิง'));
  await login('d@t.test');
  await step('D อ่านคน', () => api.members());
  await step('D อ่านข้อมูล', async () => (await api.kvSince(0)).map((r) => r.k).sort());
  await step('D อ่านงานหัวหน้า', () => api.kvGet(['roster/headTasks']));
  await step('D แก้รายชื่อ', () => api.kvSave([{ k: 'roster/employees', v: [], base: 0 }]));
  await step('D ลงสมุดกะ', () => api.kvSave([{ k: 'roster/shiftLog/2026-12', v: { o1: { kind: 'order', date: '2026-12-18', by: 'สมหญิง' }, o2: { kind: 'order', date: '2026-12-18', by: 'คนอื่น' } }, base: 0 }], 'แอบ'));
  await step('D เห็นชื่อตัวเอง', async () => (await api.kvGet(['roster/shiftLog/2026-12'])).map((r) => r.by));
  const sl = (await api.kvGet(['roster/shiftLog/2026-12']))[0].rev;
  await step('D ลบของคนอื่น', () => api.kvSave([{ k: 'roster/shiftLog/2026-12', v: { o1: { by: 'สมหญิง' } }, base: sl }]));
  await step('D ลบของตัวเอง', () => api.kvSave([{ k: 'roster/shiftLog/2026-12', v: { o2: { kind: 'order', date: '2026-12-18', by: 'คนอื่น' } }, base: sl }]));
  await step('D รีเซ็ตรหัสไม่ได้', () => api.resetPw(uid['c@t.test']));
  await login('a@t.test');
  await step('A รีเซ็ตรหัสตัวเอง', () => api.resetPw(uid['a@t.test']));
  await step('A รีเซ็ตรหัส D', async () => /^\d{6}$/.test(await api.resetPw(uid['d@t.test'])));
  await step('A เห็น D รอตั้งรหัส', async () => (await api.members()).filter((m) => m.role === 'staff').map((m) => [m.name, m.emp, m.pw_temp]));
  await step('A ลดตัวเอง (หัวหน้าคนเดียว)', () => api.setMember(uid['a@t.test'], 'lead', true, ''));
  await step('A ปิด B', () => api.setMember(uid['b@t.test'], 'lead', false, 'บี (พัก)'));
  await login('b@t.test');
  await step('B ถูกปิด อ่านไม่ได้', () => api.kvSince(0));
  await step('B me', () => api.me());
  await step('B บันทึกไม่ได้', () => api.kvSave([{ k: 'roster/x', v: 1, base: 0 }]));
  await step('B แก้คนไม่ได้', () => api.setMember(uid['c@t.test'], 'head', true, ''));
  // บัญชีโลจิส: รับจากคำขอ · ไม่ใช่คนในทีม อ่านอะไรของทีมไม่ได้ · เปิดปิด / รีเซ็ตรหัส / เอาออก
  const E = uid['e@t.test'];
  await login('e@t.test');
  await step('E ขอเข้า', () => api.request('โลจิส อี'));
  await step('E ดูรายชื่อโลจิสไม่ได้', () => api.logisList());
  await step('E รับตัวเองไม่ได้', () => api.logisSet(E, '', ['send'], true));
  await login('a@t.test');
  await step('A เมนูมั่ว', () => api.logisSet(E, '', ['send', 'roster'], true));
  await step('A คนในทีมเป็นโลจิสไม่ได้', () => api.logisSet(uid['c@t.test'], '', ['send'], true));
  await step('A ไม่มีคำขอ', () => api.logisSet('00000000-0000-0000-0000-0000000000ff', '', ['send'], true));
  await step('A รับ E เป็นโลจิส', () => api.logisSet(E, '', ['stat', 'send', 'send'], true));
  await step('A รายชื่อโลจิส', () => api.logisList());
  await step('A คำขอหมด', () => api.requests());
  await login('e@t.test');
  await step('E me', () => api.me());
  await step('E ขอซ้ำ', () => api.request('อี'));
  await step('E อ่านข้อมูลทีม', () => api.kvSince(0));
  await step('E อ่านคน', () => api.members());
  await step('E บันทึกไม่ได้', () => api.kvSave([{ k: 'roster/x', v: 1, base: 0 }]));
  await step('E อนุมัติคนไม่ได้', () => api.approve(E, 'head'));
  await login('a@t.test');
  await step('A แก้ชื่อ + เมนู', async () => { await api.logisSet(E, '  โลจิส นิด  ', ['tag'], null); return api.logisList(); });
  await step('A ปิด E', async () => { await api.logisSet(E, '', ['tag'], false); return api.logisList(); });
  await step('A รีเซ็ตรหัส E', async () => /^\d{6}$/.test(await api.resetPw(E)));
  await login('e@t.test').catch(() => {});
  await login('a@t.test');
  await step('A E รอตั้งรหัส', async () => (await api.logisList()).map((g) => [g.name, g.active, g.pw_temp, g.by]));
  await step('A เอา E ออก', async () => { await api.logisDrop(E); return api.logisList(); });
  return out;
}

let db;
beforeAll(async () => { db = new PGlite(); await db.exec(STUB); await db.exec(SQL); }, 60000);

describe('TeamDB — โหมดซ้อมเท่ากับ SQL จริงทุกขั้น', () => {
  it('เรื่องเดียวกัน ผลเดียวกัน', async () => {
    const real = await story(pgApi(db));
    const demo = await story(T.mem(null));
    expect(demo).toEqual(real);
    // จุดสำคัญของเรื่อง (กันทั้งสองฝั่งผิดเหมือนกัน)
    const at = (l) => real.find((x) => x[0] === l)[1];
    expect(at('A me ทีมว่าง')).toEqual({ empty: true, member: null, request: null, logis: null });
    expect(at('B แย่งหัวหน้า')).toBe('ERR ทีมนี้มีหัวหน้าแล้ว — ขอเข้าทีมแทน');
    expect(at('B อ่านข้อมูล')).toEqual([]);
    expect(at('B บันทึกก่อนอนุมัติ')).toBe('ERR ไม่มีสิทธิ์บันทึก');
    expect(at('B อนุมัติตัวเอง')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A รายชื่อทีม').map((m) => [m.email, m.role, m.by])).toEqual([
      ['a@t.test', 'head', 'คนแรก'], ['b@t.test', 'lead', 'หัวหน้า ก'], ['c@t.test', 'viewer', 'หัวหน้า ก']]);
    expect(at('A บันทึกทับ rev เก่า')).toEqual({ conflict: [{ k: 'roster/employees', v: [{ name: 'สมชาย' }], rev: 'n', by: 'บี' }] });
    expect(at('A ก้อนไม่มีแต่บอก rev')).toEqual({ conflict: [{ k: 'roster/none', v: null, rev: 'n' }] });
    expect(at('A ชื่อก้อนผิด')).toMatch(/^ERR ชื่อก้อนข้อมูลไม่ถูกต้อง/);
    // ก้อน OT บันทึกชุดเดียวกับ employees ได้ rev ถัดไป จึงใหม่กว่า e1 ด้วย · by ว่าง = ใช้ชื่อสมาชิก
    expect(at('A ข้อมูลใหม่กว่า rev')).toEqual([
      ['roster/ot/2026-12', { x: 2 }, 'บี'],
      ['roster/employees', [{ name: 'สมชาย' }, { name: 'สมหญิง' }], 'หัวหน้า ก'],
    ]);
    expect(at('C บันทึกไม่ได้')).toBe('ERR ไม่มีสิทธิ์บันทึก');
    expect(at('A ลดตัวเอง (หัวหน้าคนเดียว)')).toBe('ERR ต้องเหลือหัวหน้าที่ใช้งานอยู่อย่างน้อย 1 คน');
    expect(at('B me').member).toMatchObject({ active: false, name: 'บี (พัก)' });
    expect(at('C อ่านเฉพาะก้อน')).toEqual([['roster/employees', [{ name: 'สมชาย' }, { name: 'สมหญิง' }]], ['roster/ot/2026-12', { x: 2 }]]);
    expect(at('B ถูกปิด อ่านไม่ได้')).toEqual([]);
    expect(at('A พนักงานไม่ผูกคน')).toBe('ERR พนักงานต้องเลือกว่าเป็นใครในตารางกะ');
    expect(at('A ผูกคนที่ไม่มี')).toBe('ERR ไม่พบชื่อนี้ในตารางกะ');
    expect(at('A ผูก C ซ้ำคน')).toBe('ERR คนนี้มีบัญชีในทีมแล้ว — ปิดบัญชีเดิมก่อน');
    expect(at('D อ่านคน').map((m) => [m.email, m.name, m.role, m.emp])).toEqual([['d@t.test', 'สมหญิง', 'staff', 'สมหญิง']]);
    expect(at('D อ่านข้อมูล')).not.toContain('roster/headTasks');
    expect(at('D อ่านงานหัวหน้า')).toEqual([]);
    expect(at('D แก้รายชื่อ')).toBe('ERR พนักงานบันทึกได้เฉพาะสมุดกะ (ออเดอร์ติดปัญหา ปิดกะ OT)');
    expect(at('D เห็นชื่อตัวเอง')).toEqual(['สมหญิง']);
    expect(at('D ลบของคนอื่น')).toBe('ERR ลบได้เฉพาะรายการที่คุณบันทึกเอง — ให้หัวหน้าลบให้');
    expect(at('D ลบของตัวเอง')).toMatchObject({ revs: ['roster/shiftLog/2026-12'] });
    expect(at('D รีเซ็ตรหัสไม่ได้')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A รีเซ็ตรหัสตัวเอง')).toBe('ERR รีเซ็ตรหัสของตัวเองไม่ได้');
    expect(at('A รีเซ็ตรหัส D')).toBe(true);
    expect(at('A เห็น D รอตั้งรหัส')).toEqual([['สมหญิง', 'สมหญิง', true]]);
    for (const l of ['E ดูรายชื่อโลจิสไม่ได้', 'E รับตัวเองไม่ได้', 'E อนุมัติคนไม่ได้']) expect(at(l), l).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A เมนูมั่ว')).toBe('ERR เมนูไม่ถูกต้อง'); expect(at('A คนในทีมเป็นโลจิสไม่ได้')).toBe('ERR บัญชีนี้อยู่ในทีมแล้ว'); expect(at('A ไม่มีคำขอ')).toBe('ERR ไม่พบคำขอนี้');
    expect(at('A รายชื่อโลจิส')).toEqual([{ email: 'e@t.test', name: 'โลจิส อี', menus: ['send', 'stat'], active: true, pw_temp: false, by: 'หัวหน้า ก' }]); expect(at('A คำขอหมด')).toEqual([]);
    expect(at('E me')).toEqual({ empty: false, member: null, request: null, logis: { name: 'โลจิส อี', menus: ['send', 'stat'], active: true, pw_temp: false } });
    expect(at('E ขอซ้ำ')).toBe('ERR บัญชีนี้เป็นบัญชีโลจิส'); expect(at('E อ่านข้อมูลทีม')).toEqual([]); expect(at('E อ่านคน')).toEqual([]); expect(at('E บันทึกไม่ได้')).toBe('ERR ไม่มีสิทธิ์บันทึก');
    expect(at('A แก้ชื่อ + เมนู')[0]).toMatchObject({ name: 'โลจิส นิด', menus: ['tag'], active: true }); expect(at('A ปิด E')[0]).toMatchObject({ name: 'โลจิส นิด', active: false });
    expect(at('A รีเซ็ตรหัส E')).toBe(true); expect(at('A E รอตั้งรหัส')).toEqual([['โลจิส นิด', false, true, 'หัวหน้า ก']]); expect(at('A เอา E ออก')).toEqual([]);
    expect(at('B ตั้งรหัส HR ไม่ได้')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A เช็คก่อนตั้ง')).toBe('ERR ยังไม่ได้เปิดหน้า HR — หัวหน้าตั้งรหัส HR ในแอปทีม');
    expect(at('A รหัสสั้น')).toBe('ERR รหัสต้องยาวอย่างน้อย 8 ตัว');
    expect(at('A ตั้ง Logis ซ้ำ HR')).toBe('ERR รหัส HR กับรหัส Logis ต้องไม่ซ้ำกัน');
    expect(at('A สถานะรหัส')).toEqual({ hr: { by: 'หัวหน้า ก', used: null }, logis: { by: 'หัวหน้า ก', used: null }, backup: null, skill: null });
    expect(at('A เช็ค HR ผิด')).toBe('ERR รหัส HR ไม่ถูกต้อง');
    expect(at('A เช็ค HR ถูก (มีช่องว่าง)')).toBe(true);
    expect(at('A สถานะหลังปิด')).toEqual({ hr: { by: 'หัวหน้า ก', used: null }, logis: null, backup: null, skill: null });
    expect(at('A เช็ค Logis หลังปิด')).toBe('ERR ยังไม่ได้เปิดหน้าดูของ Logis — หัวหน้าตั้งรหัส Logis ในแอปทีม');
    // สำรอง: รหัสสุ่มยาว 24 ตัวขึ้นไป ไม่ซ้ำรหัสหน้าอื่น · ได้ทุกก้อน · ฐานจำเวลา + จำนวนก้อน · รหัสใหม่ = รหัสเดิมใช้ไม่ได้
    expect(at('สำรองก่อนสร้างรหัส')).toBe('ERR ยังไม่ได้เปิดการสำรอง — หัวหน้ากด "สร้างรหัส" ในแอปทีม (ตั้งค่า)');
    expect(at('A รหัสสำรองสั้น')).toBe('ERR รหัสสำรองต้องยาวอย่างน้อย 24 ตัว — กดสร้างรหัสในแอปทีม');
    expect(at('A รหัสสำรองซ้ำรหัส HR')).toBe('ERR รหัสสำรองต้องไม่ซ้ำกับรหัสหน้า HR / Logis');
    expect(at('A สถานะก่อนสำรอง')).toEqual({ by: 'หัวหน้า ก', used: null, n: null });
    expect(at('สำรองรหัสผิด')).toBe('ERR รหัสสำรองไม่ถูกต้อง — สร้างรหัสใหม่ในแอปทีมแล้ววางในสคริปต์');
    const bk = at('สำรองได้ทุกก้อน');
    expect(bk).toMatchObject({ kind: 'outbound-team-backup', v: 1 });
    expect(bk.rows.map((r) => [r.k, r.v, r.by, r.rev])).toEqual([
      ['roster/employees', [{ name: 'สมชาย' }, { name: 'สมหญิง' }], 'หัวหน้า ก', 'n'],
      ['roster/ot/2026-12', { x: 2 }, 'บี', 'n'],
    ]);
    expect(at('A สถานะหลังสำรอง')).toEqual({ by: 'หัวหน้า ก', used: 'ใช้แล้ว', n: 2 });
    expect(at('A สร้างรหัสสำรองใหม่ = ลืมเวลาสำรอง')).toEqual({ by: 'หัวหน้า ก', used: null, n: null });
    expect(at('สำรองด้วยรหัสเดิม')).toBe('ERR รหัสสำรองไม่ถูกต้อง — สร้างรหัสใหม่ในแอปทีมแล้ววางในสคริปต์');
  }, 30000);
});

describe('TeamDB — ล็อกอิน / โหมด / ข้อความ', () => {
  it('โหมดซ้อม: สมัคร ล็อกอิน ออก · จำไว้ในเครื่อง · แจ้งเมื่อมีคนบันทึก', async () => {
    const box = {}, store = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } };
    const a = T.mem(store);
    await expect(a.signUp('bad', 'pass123')).rejects.toThrow('รูปแบบอีเมลไม่ถูก');
    await expect(a.signUp('x@t.test', '123')).rejects.toThrow('อย่างน้อย 6 ตัว');
    await a.signUp('X@T.test', 'pass123');
    await expect(a.signUp('x@t.test', 'pass123')).rejects.toThrow('สมัครแล้ว');
    await a.claimHead('หัวหน้า');
    const seen = []; const stop = a.onChange((r) => seen.push(r.k));
    await a.kvSave([{ k: 'roster/a', v: 1, base: 0 }]);
    stop(); await a.kvSave([{ k: 'roster/b', v: 1, base: 0 }]);
    expect(seen).toEqual(['roster/a']);
    const b = T.mem(store);   // เปิดหน้าใหม่ — ยังล็อกอินอยู่ ข้อมูลอยู่ครบ
    expect((await b.session()).email).toBe('x@t.test');
    expect((await b.kvSince(0)).map((r) => r.k)).toEqual(['roster/a', 'roster/b']);
    await b.signOut();
    await expect(b.me()).rejects.toThrow('ยังไม่ได้ล็อกอิน');
    await expect(b.signIn('x@t.test', 'nope')).rejects.toThrow('อีเมลหรือรหัสผ่านไม่ถูก');
    await b.signIn('x@t.test', 'pass123');
    expect((await b.me()).member.role).toBe('head');
  });

  it('ตั้งค่าครบถึงใช้ของจริง · ?team=demo บังคับซ้อม', () => {
    const cfg = { url: 'https://abcdefghij.supabase.co', anonKey: 'eyJhbGciOi.x.y' };
    expect(T.configured(cfg)).toBe(true);
    expect(T.configured({ url: '', anonKey: '' })).toBe(false);
    expect(T.configured({ url: 'https://evil.example.com', anonKey: 'eyJx' })).toBe(false);
    expect(T.configured({ url: 'https://abc.supabase.co', anonKey: 'sb_publishable_xyz' })).toBe(true);
    expect(T.pickMode(cfg, '')).toBe('live');
    expect(T.pickMode(cfg, '?team=demo')).toBe('demo');
    expect(T.pickMode({ url: '', anonKey: '' }, '')).toBe('demo');
  });

  it('ข้อความ Supabase เป็นภาษาไทย · ข้อความจาก SQL ผ่านตรง', () => {
    expect(T.thai({ message: 'Invalid login credentials' })).toBe('อีเมลหรือรหัสผ่านไม่ถูก');
    expect(T.thai({ message: 'User already registered' })).toMatch('สมัครแล้ว');
    expect(T.thai({ message: 'Password should be at least 6 characters.' })).toMatch('6 ตัว');
    expect(T.thai({ message: 'Email not confirmed' })).toMatch('Confirm email');
    expect(T.thai({ message: 'TypeError: Failed to fetch' })).toMatch('ต่อเน็ตไม่ได้');
    expect(T.thai({ message: 'เฉพาะหัวหน้า' })).toBe('เฉพาะหัวหน้า');
  });

  it('ไฟล์ตั้งค่าในเว็บ — ว่าง หรือเป็นค่าที่ใส่หน้าเว็บได้เท่านั้น (ห้าม service_role / secret key)', () => {
    const src = readFileSync(new URL('../../public/team/team-config.js', import.meta.url), 'utf8');
    const url = (src.match(/url:\s*'([^']*)'/) || [])[1], key = (src.match(/anonKey:\s*'([^']*)'/) || [])[1];
    expect(url).not.toBeUndefined(); expect(key).not.toBeUndefined();
    expect(key).not.toMatch(/^sb_secret_/);
    if (url || key) {
      expect(T.configured({ url, anonKey: key })).toBe(true);
      if (key.startsWith('eyJ')) expect(JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role).toBe('anon');
    }
  });

  it('ตัวปลุกรายวันอ่านค่าจากไฟล์ตั้งค่าเว็บ ไม่ใช้ secret ใด ๆ และเรียก team_ping ที่ anon เรียกได้', () => {
    const yml = readFileSync(new URL('../../.github/workflows/team-ping.yml', import.meta.url), 'utf8');
    const sql = readFileSync(new URL('../../supabase/team.sql', import.meta.url), 'utf8');
    expect(yml).toMatch(/cron:/);
    expect(yml).toContain('public/team/team-config.js');
    expect(yml).toContain("url: *'([^']*)'");
    expect(yml).toContain("anonKey: *'([^']*)'");
    expect(yml).toContain('/rest/v1/rpc/team_ping');
    expect(yml).not.toMatch(/secrets\.|service_role|sb_secret_/);
    expect(sql).toMatch(/grant execute on function public\.team_ping\(\) to anon;/);
  });
});
