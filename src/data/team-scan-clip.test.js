/**
 * ขอคลิปแพ็กของ (team_v33_scan_clip): ฐานจริง (PGlite) กับโหมดซ้อมให้ผลเหมือนกัน · สิทธิ์ของที่เก็บคลิป · คอมโต๊ะส่งขึ้นเอง · หน้าออเดอร์กับหน้าลิงก์
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg, SQL } from './team-pg.js';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-read.js';
import '../../public/team/scan/scan-db.js';
import '../../public/team/scan/scan-sync.js';
import '../../public/team/scan/scan-clip.js';

const C = globalThis.ScanCore, D = globalThis.ScanDB, W = globalThis.ScanClip, read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
const id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6), LOG2 = id(7);
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] }, LG = { [LOG]: { name: 'โลจิส นิด', menus: ['stat', 'clip'], active: true, pw_temp: false }, [LOG2]: { name: 'โลจิส หน่อย', menus: ['stat', 'send'], active: true, pw_temp: false } };
const SIGN = (n) => 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/clip/' + n + '?token=eyJhbGciOiJIUzI1NiJ9.abc-DEF_123.xyz';
let pg, real, demo, uid = HEAD;
beforeAll(async () => {
  pg = await teamPg([1, 3, 4, 5, 6, 7].map((n) => [id(n), n + '@x.co']), { storage: true }); await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  for (const [u, g] of Object.entries(LG)) await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [u, u.slice(-1) + '@x.co', g.name, g.menus]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { code: e.code }); }
  } });
  real.clipOpen = async (t, p) => { await pg.as('anon'); try { return (await pg.q('select public.scan_clip_open($1, $2) r', [t, p ? JSON.stringify(p) : null]))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { code: e.code }); } };
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: LG[uid] || null }) }, null, { blobs: globalThis.ScanBox.mem() });
}, 60000);

const T = (k, x) => (['now', 'at', 'exp', 'seen', 'in_at', 'up_at'].includes(k) && typeof x === 'string' ? 'T' : k === 'id' && /^[0-9a-f-]{36}$/.test(x) ? 'ID' : k === 'tok' ? 'TOK' : k === 'url' ? x.length : x);
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v), clean = (v) => sorted(JSON.parse(JSON.stringify(v, (k, x) => T(k, x))));
/** เรียกสองทางด้วยข้อมูลที่แต่ละทางถืออยู่ (รหัสสุ่มคนละตัว) แล้วเทียบ → ผลของฐานจริง */
async function both(f, note) {
  const run = async (api) => { try { return { ok: await f(api, api === real ? R : M) }; } catch (e) { return { err: e.message, code: e.code }; } }, a = await run(real), b = await run(demo);
  expect(clean(b), note).toEqual(clean(a)); if (a.ok) { R.last = a.ok; M.last = b.ok; } return a.err ? a : a.ok;
}
const R = {}, M = {}, at = (hm) => new Date('2026-12-27T' + hm + ':00+07:00').getTime();
const L = (i, so, o) => ({ id: i, code: i, so, car: 'KEX', items: [{ s: 'BED5', q: 1 }], ...o }), K = 'KEX|SO-1';
const ev = (k, l, o) => ({ id: C.uid(), k, l, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o });
const clip = (l, n, o) => ev('clip', l, { x: { d: '2026-12-27', f: 'SC_' + l + '_10' + String(n).padStart(2, '0') + '00_1.mp4', s: 40.5, b: at('10:' + String(n).padStart(2, '0')) }, t: new Date(at('11:00') + n * 1000).toISOString(), ...o });
const row = (r) => r.clips.find((x) => x.k === K), up = (o) => both((api, m) => api.clipUp({ op: 'up', id: m.id, i: 1, z: 8e6, url: [SIGN(m.id + '/1.mp4')], ...(typeof o === 'function' ? o(m) : o) }, 0)), ask = (k, rev) => both((api) => api.clipAsk({ op: 'ask', k: k || K }, rev || 0));

describe('ฐานจริงกับโหมดซ้อม เรื่องเดียวกัน', () => {
  it('ยังไม่มีคลิป = บอกเหตุผล · ข้อมูลไม่ครบ · ดูอย่างเดียว / คนนอก / โลจิสที่ไม่ได้ติ๊ก = ขอไม่ได้', async () => {
    const f = C.uid(); await both((api) => api.load({ id: f, name: 'ก.xlsx', labels: [L('K001', 'SO-1', { lab: 'กล่อง 1/2' }), L('K002', 'SO-1', { lab: 'กล่อง 2/2' }), L('K003', 'SO-3'), L('SO-4', '')], names: {} }, 0));
    expect((await ask()).err).toMatch(/ไม่มีคลิป/); expect((await ask('KEX')).err).toBe('ข้อมูลไม่ครบ'); expect((await both((api) => api.clipAsk({ op: 'x', k: K }, 0))).err).toBe('ข้อมูลไม่ครบ');
    await both((api) => api.sync(0, [clip('K001', 1), clip('K002', 2, { st: 'b', sn: 'โต๊ะ 2' }), ev('clip', 'K003', { x: { d: '../x', f: 'รหัสผ่าน.txt', s: 1, b: 1 } }), clip('SO-4', 5)]));
    expect((await ask('KEX|SO-3')).err).toMatch(/ไม่มีคลิป/);                                                   // ชื่อไฟล์แปลก ๆ ไม่รับ
    for (const u of [VIEW, OUT, LOG2]) { uid = u; expect((await ask()).code, u).toBe('42501'); } uid = STAFF;
  });
  it('น้องขอได้ · คอมที่อัดเห็นว่าต้องส่งไฟล์ไหน · ขอซ้ำไม่เปลี่ยนอะไร', async () => {
    const r = await ask(), a = row(r); expect(a).toMatchObject({ by: 'น้อง ค', c: [{ i: 1, l: 'K001', lab: 'กล่อง 1/2', sn: 'โต๊ะ 1', s: 40.5, t: at('10:01'), u: 'ask' }, { i: 2, l: 'K002', sn: 'โต๊ะ 2', u: 'ask' }] });
    expect(r.asks[0].c).toEqual([{ i: 1, st: 'a', d: '2026-12-27', f: 'SC_K001_100100_1.mp4' }, { i: 2, st: 'b', d: '2026-12-27', f: 'SC_K002_100200_1.mp4' }]); expect(a.tok).toMatch(/^[0-9a-f]{64}$/); expect(Date.parse(a.exp) - Date.now()).toBeGreaterThan(13.9 * 864e5);
    R.id = row(R.last).id; M.id = row(M.last).id; R.tok = row(R.last).tok; M.tok = row(M.last).tok; const again = await ask(K, r.rev); expect(again.rev).toBe(r.rev); expect(again.clips).toEqual([]); expect((await both((api) => api.sync(0, []))).asks).toHaveLength(1);
  });
  it('ลิงก์ส่งไปก่อนได้ · คนเปิดเห็นว่ารออยู่ ยังไม่นับว่าเปิดดู', async () => {
    const v = await both((api, m) => api.clipOpen(m.tok)); expect(v).toMatchObject({ car: 'KEX', so: 'SO-1', c: [{ i: 1, lab: 'กล่อง 1/2', u: 'ask' }, { i: 2, u: 'ask' }] }); expect(JSON.stringify(v)).not.toMatch(/โต๊ะ|น้อง|SC_/);
    expect((await both((api) => api.clipOpen('ผิด'))).err).toBe('ลิงก์ไม่ถูกต้อง'); expect((await both((api) => api.clipOpen('a'.repeat(64)))).err).toBe('ลิงก์นี้ใช้ไม่ได้แล้ว');
  });
  it('คอมบอกว่าขึ้นแล้ว: ลิงก์ต้องเป็นของคลิปนี้ในที่เก็บเราเท่านั้น · บอกซ้ำได้ · นับ 7 วันจากคลิปแรก', async () => {
    for (const u of [[], ['https://evil.example/1.mp4'], [SIGN(C.uid() + '/1.mp4')]]) expect((await up({ url: u })).err).toMatch(/ไม่ถูกต้อง|ไม่ครบ/);
    expect((await up((m) => ({ url: [SIGN(m.id + '/2.mp4')] }))).err).toBe('ลิงก์คลิปไม่ถูกต้อง'); expect((await up((m) => ({ url: [SIGN(m.id + '/1.webm')] }))).err).toBe('ลิงก์คลิปไม่ถูกต้อง'); expect((await up({ z: 0 })).err).toBe('ข้อมูลไม่ครบ'); expect((await up({ i: 9 })).err).toBe('ไม่ต้องส่งคลิปนี้แล้ว');
    uid = VIEW; expect((await up({})).code).toBe('42501'); uid = STAFF;
    const r = await up({}); expect(r.asks[0].c.map((c) => c.i)).toEqual([2]); const o = await both((api) => api.osync(0, [])); expect(row(o).c[0]).toMatchObject({ u: 'up' }); expect(row(R.last).c[0].url).toEqual([SIGN(R.id + '/1.mp4')]); expect(Date.parse(row(o).exp) - Date.now()).toBeLessThan(7.01 * 864e5);
    expect((await up({})).rev).toBe(r.rev);
  });
  it('คนที่ได้ลิงก์เปิดดู: ครั้งแรกเท่านั้นที่ขึ้นให้เห็น · เปิดค้างไว้ไม่นับซ้ำ', async () => {
    const a = (await both((api) => api.osync(0, []))).rev; await both((api, m) => api.clipOpen(m.tok, { seen: 0 })); const b = await both((api) => api.osync(a, [])); expect(b.rev).toBe(a + 1); expect(row(b).seen).toBeTruthy();
    await both((api, m) => api.clipOpen(m.tok, { seen: 1 })); await both((api, m) => api.clipOpen(m.tok)); expect((await both((api) => api.osync(0, []))).rev).toBe(a + 1);
  });
  it('หาไฟล์ไม่เจอ → ขอใหม่ได้ ตัวที่ขึ้นแล้วคงเดิม · คลิปที่มาเพิ่มขอเพิ่มได้ ลิงก์เดิมใช้ต่อ', async () => {
    await both((api, m) => api.clipUp({ op: 'miss', id: m.id, i: 2, why: 'อะไรก็ได้' }, 0)); expect(row(await both((api) => api.osync(0, []))).c[1]).toMatchObject({ u: 'miss', why: 'gone' });
    await both((api) => api.sync(0, [clip('K001', 3)])); const a = row(await ask()); expect(a.c.map((c) => [c.i, c.u])).toEqual([[1, 'up'], [4, 'ask'], [5, 'ask']]); expect(row(R.last).tok).toBe(R.tok);
  });
  it('โลจิสที่ติ๊ก "ขอคลิป" ขอเองได้ ไม่เห็นชื่อคนกับชื่อเครื่อง · เอาออกไม่ได้ · ที่ไม่ได้ติ๊กไม่เห็นอะไรเลย', async () => {
    uid = LOG; const r = await ask('KEX|SO-4'), s = JSON.stringify(r.clips); expect(r.clips.map((x) => x.k)).toEqual([K, 'KEX|SO-4']); expect(r.clips[1].by).toBe('โลจิส นิด'); expect(row(r).by).toBe('คลัง'); expect(s).not.toMatch(/โต๊ะ|น้อง|SC_/); expect(r.asks).toBeUndefined();
    expect((await both((api) => api.clipAsk({ op: 'drop', k: K }, 0))).code).toBe('42501'); expect((await up({ i: 4 })).code).toBe('42501'); uid = LOG2; expect((await both((api) => api.osync(0, []))).clips).toBeUndefined(); uid = STAFF;
  });
  it('เอาออก = ลิงก์ตายทันที คอมเลิกส่ง · ขอใหม่ = รหัสใหม่', async () => {
    const rev = (await both((api) => api.osync(0, []))).rev, r = await both((api) => api.clipAsk({ op: 'drop', k: K }, rev)); expect(r.clips).toEqual([{ k: K, off: true }]); expect(r.asks.map((x) => x.c)).toEqual([[]]);
    expect((await both((api, m) => api.clipOpen(m.tok))).err).toBe('ลิงก์นี้ใช้ไม่ได้แล้ว'); expect((await up({ i: 4 })).err).toBe('ไม่ต้องส่งคลิปนี้แล้ว'); expect((await both((api) => api.clipAsk({ op: 'drop', k: K }, rev + 1))).rev).toBe(rev + 1);
    const a = row(await ask()); expect(a.seen).toBeUndefined(); expect(a.c.map((c) => c.i)).toEqual([1, 2, 3]); expect(row(R.last).id).not.toBe(R.id); R.id = row(R.last).id; M.id = row(M.last).id; R.tok = row(R.last).tok; M.tok = row(M.last).tok;
  });
  it('คลิปยาวเกินไปกับที่เก็บเต็ม = ไม่รับ พร้อมบอกทางออก', async () => {
    await both((api) => api.load({ id: C.uid(), name: 'ข.xlsx', labels: ['K5', 'K6', 'K7'].map((x) => L(x, 'BIG-' + x)), names: {} }, 0)); const long = (l, s) => { const e = clip(l, 7); e.x.s = s; return e; };
    await both((api) => api.sync(0, [long('K5', 2100), long('K6', 1900), long('K7', 1900)])); expect((await ask('KEX|BIG-K5')).err).toMatch(/ยาวเกินไป/); expect((await ask('KEX|BIG-K6')).err).toBeUndefined(); expect((await ask('KEX|BIG-K7')).err).toMatch(/ที่เก็บคลิปบนเว็บเต็ม/);
    await both((api) => api.clipAsk({ op: 'drop', k: 'KEX|BIG-K6' }, 0)); expect((await ask('KEX|BIG-K7')).err).toBeUndefined(); await both((api) => api.clipAsk({ op: 'drop', k: 'KEX|BIG-K7' }, 0));
  });
});

describe('ที่เก็บคลิป (RLS ของ Storage)', () => {
  const add = async (u, n) => { await pg.as(u); return pg.err("insert into storage.objects (bucket_id, name, owner) values ('clip', $1, auth.uid())", [n]); }, del = async (u, n) => { await pg.as(u); return (await pg.db.query("delete from storage.objects where bucket_id = 'clip' and name = $1", [n])).affectedRows; };
  it('ที่เก็บส่วนตัว ไฟล์ละไม่เกิน 50 MB วิดีโอเท่านั้น', async () => { await pg.as('owner'); expect((await pg.q("select public, file_size_limit::int n, allowed_mime_types m from storage.buckets where id = 'clip'"))[0]).toEqual({ public: false, n: 52428800, m: ['video/mp4', 'video/webm'] }); });
  it('ส่งขึ้นได้เฉพาะคลิปที่มีคนขอและยังรออยู่ · คนในทีมที่ยิงได้เท่านั้น', async () => {
    for (const n of [R.id + '/9.mp4', R.id + '/1.webm', R.id + '/1-6.mp4', R.id + '/x/1.mp4', C.uid() + '/1.mp4', 'อะไรก็ได้.mp4']) expect(await add(STAFF, n), n).toMatch(/row-level security/);
    for (const u of [VIEW, OUT, LOG, LOG2]) expect(await add(u, R.id + '/1.mp4'), u).toMatch(/row-level security/); expect(await add('anon', R.id + '/1.mp4')).toMatch(/permission denied/);
    expect(await add(STAFF, R.id + '/1.mp4')).toBeNull(); expect(await add(STAFF, R.id + '/2.mp4')).toBeNull(); expect(await add(STAFF, R.id + '/2-2.mp4')).toBeNull();
    uid = STAFF; await up((m) => ({ url: [SIGN(m.id + '/1.mp4')] })); await up((m) => ({ i: 2, url: [SIGN(m.id + '/2.mp4'), SIGN(m.id + '/2-2.mp4')] })); expect(await add(STAFF, R.id + '/1-3.mp4')).toMatch(/row-level security/);      // ขึ้นแล้ว = เพิ่มไฟล์ไม่ได้อีก
  });
  it('อ่านได้เฉพาะคนในทีม · คลิปที่ยังใช้อยู่ลบไม่ได้ · เอาออกแล้วถึงเข้ารายการลบ', async () => {
    const see = async (u) => { await pg.as(u); return (await pg.q("select name from storage.objects where bucket_id = 'clip'")).length; }; expect([await see(VIEW), await see(OUT), await see(LOG)]).toEqual([3, 0, 0]);
    expect(await del(STAFF, R.id + '/1.mp4')).toBe(0); expect(await real.clipDue()).toEqual([]); uid = VIEW; await expect(real.clipDue()).rejects.toThrow(/ไม่มีสิทธิ์/); uid = STAFF;
    await both((api) => api.clipAsk({ op: 'drop', k: K }, 0)); expect(await real.clipDue()).toEqual([R.id + '/1.mp4', R.id + '/2-2.mp4', R.id + '/2.mp4']); expect(await del(VIEW, R.id + '/1.mp4')).toBe(0); expect(await del(STAFF, R.id + '/1.mp4')).toBe(1);
  });
  it('หมดอายุ: ลิงก์ตาย หน้าออเดอร์ไม่เห็น ไฟล์เข้ารายการลบ · เกิน 60 วันลบแถว · วาง SQL ซ้ำได้', async () => {
    await ask('KEX|SO-4'); await pg.as('owner'); const a = (await pg.q("select * from public.scan_ask where k = 'KEX|SO-4'"))[0]; await pg.q('insert into storage.objects (bucket_id, name) values ($1, $2)', ['clip', a.id + '/1.mp4']); await pg.q("update public.scan_ask set exp = now() - interval '1 minute' where k = 'KEX|SO-4'");
    uid = STAFF; await expect(real.clipOpen(a.tok)).rejects.toThrow('ลิงก์นี้หมดอายุแล้ว'); expect((await real.osync(0, [])).clips).toEqual([]); expect(await real.clipDue()).toContain(a.id + '/1.mp4');
    await pg.as('owner'); await pg.q("update public.scan_ask set exp = now() - interval '61 days' where k = 'KEX|SO-4'"); await pg.q('select team_private.ord_prune()'); expect((await pg.q("select count(*)::int n from public.scan_ask where k = 'KEX|SO-4'"))[0].n).toBe(0);
    await pg.db.exec(SQL); expect((await pg.q("select count(*)::int n from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'clip%'"))[0].n).toBe(3); expect((await pg.q('select menus from public.team_logis where user_id = $1', [LOG]))[0].menus).toEqual(['stat', 'clip']);
  }, 30000);
  it('ตารางนี้อ่านตรง ๆ ไม่ได้ · คนไม่ล็อกอินเรียกได้แค่เปิดลิงก์', async () => {
    for (const u of [HEAD, LOG, 'anon']) { await pg.as(u); expect(await pg.err('select * from public.scan_ask')).toMatch(/permission denied/); }
    await pg.as('anon'); for (const f of ["scan_clip_ask('{}')", "scan_clip_up('{}')", 'scan_clip_due()', "scan_clip_add('x')", "scan_clip_rm('x')"]) expect(await pg.err('select public.' + f), f).toMatch(/permission denied/);
  });
});

describe('คอมโต๊ะส่งคลิปขึ้นเอง', () => {
  const J = (i, o) => ({ id: id(1), i, st: 'a', d: '2026-12-27', f: 'SC_K_100000_1.mp4', ...o });
  function rig(asks, files, o) {
    const log = [], tm = [], s = { on: true, asks }, api = { files: { put: async (n, b, t) => { if (s.fail) throw Object.assign(new Error('เน็ตหลุด'), { code: '' }); log.push(['put', n, b.size, t]); }, sign: async (n, x) => { log.push(['sign', n, x]); return 'https://x/' + n; } }, clipUp: async (p) => { if (s.dead) throw Object.assign(new Error('ไม่ต้องส่งคลิปนี้แล้ว'), { team: true, code: 'P0001' }); log.push([p.op, p.i, p.why || p.url.length]); s.asks = s.asks.filter((x) => x.i !== p.i); } };
    s.x = W.sender({ api, asks: () => s.asks, cam: { raw: async (j) => files[j.f + j.i] || files[j.f] || { no: 'gone' } }, me: () => 'a', run: (f) => f(api, 0), ready: () => s.on, change: () => { s.drew = (s.drew || 0) + 1; }, timer: (f, ms) => { tm.push([f, ms]); return 1; }, ...o }); return Object.assign(s, { log, tm });
  }
  it('ส่งทีละไฟล์ ลิงก์อยู่ได้ 7 วันกว่า · ไฟล์เกิน 45 MB แบ่งส่วน', async () => {
    const big = { size: 1e8, slice: (a, b, t) => ({ size: Math.min(b, 1e8) - a, t }) }, r = rig([J(1), J(2, { f: 'SC_B_100000_1.webm' })], { 'SC_K_100000_1.mp4': { file: { size: 8e6 } }, 'SC_B_100000_1.webm': { file: big } }); await r.x.check();
    expect(r.log).toEqual([['put', id(1) + '/1.mp4', 8e6, 'video/mp4'], ['sign', id(1) + '/1.mp4', 608400], ['up', 1, 1], ['put', id(1) + '/2.webm', 45e6, 'video/webm'], ['sign', id(1) + '/2.webm', 608400], ['put', id(1) + '/2-2.webm', 45e6, 'video/webm'], ['sign', id(1) + '/2-2.webm', 608400], ['put', id(1) + '/2-3.webm', 1e7, 'video/webm'], ['sign', id(1) + '/2-3.webm', 608400], ['up', 2, 3]]);
  });
  it('ไฟล์หาย = บอกเฉพาะเครื่องที่อัดเอง · เครื่องอื่นที่ไม่มีไฟล์เงียบไว้ · ยาวเกินรับไม่ไหว', async () => {
    const r = rig([J(1), J(2, { st: 'b' }), J(3, { f: 'SC_H_100000_1.mp4' })], { 'SC_H_100000_1.mp4': { file: { size: 3e8 } } }); await r.x.check(); expect(r.log).toEqual([['miss', 1, 'gone'], ['miss', 3, 'big']]); await r.x.check(); expect(r.log.length).toBe(2);
  });
  it('โฟลเดอร์ยังใช้ไม่ได้ = ไม่บอกว่าไฟล์หาย ขึ้นแถบให้กดอนุญาต แล้วส่งต่อเอง', async () => {
    const f = { 'SC_K_100000_1.mp4': { no: 'dir' } }, r = rig([J(1)], f); await r.x.check(); expect([r.log, r.x.need(), r.drew]).toEqual([[], true, 1]); f['SC_K_100000_1.mp4'] = { file: { size: 5 } }; await r.x.check(); expect([r.log.map((x) => x[0]), r.x.need()]).toEqual([['put', 'sign', 'up'], false]);
    const other = rig([J(1, { st: 'b' })], { 'SC_K_100000_1.mp4': { no: 'dir' } }); await other.x.check(); expect(other.x.need()).toBe(false);
  });
  it('เน็ตหลุด = พักแล้วลองใหม่เอง ห่างขึ้นเรื่อย ๆ · คำขอถูกยกเลิก = ข้าม ไม่ขวางใบถัดไป · ออฟไลน์ไม่ทำอะไร', async () => {
    const r = rig([J(1)], { 'SC_K_100000_1.mp4': { file: { size: 5 } } }); r.fail = true; await r.x.check(); await r.x.check(); expect(r.tm.map((x) => x[1])).toEqual([15e3]); r.tm[0][0](); await new Promise((ok) => setTimeout(ok, 5)); expect(r.tm.map((x) => x[1])).toEqual([15e3, 6e4]);
    r.fail = false; r.tm[1][0](); await new Promise((ok) => setTimeout(ok, 5)); expect(r.log.pop()).toEqual(['up', 1, 1]);
    const d = rig([J(1), J(2)], { 'SC_K_100000_1.mp4': { file: { size: 5 } } }); d.dead = true; await d.x.check(); expect(d.log.filter((x) => x[0] === 'put').length).toBe(2); expect(d.tm).toEqual([]); const z = rig([J(1)], {}); z.on = false; await z.x.check(); expect(z.log).toEqual([]);
  });
  it('ลบไฟล์หมดอายุ: ไม่มีอะไรให้ลบไม่เรียก · พลาดแล้วเงียบ', async () => {
    const l = []; expect(await W.sweep({ clipDue: async () => [], files: { drop: async (n) => l.push(n) } })).toBe(0); expect(await W.sweep({ clipDue: async () => ['a/1.mp4'], files: { drop: async (n) => l.push(n) } })).toBe(1); expect(l).toEqual([['a/1.mp4']]); expect(await W.sweep({ clipDue: async () => { throw new Error('x'); } })).toBe(0);
  });
  it('คำขออยู่ในที่จำของเครื่อง: ปิดเปิดหน้าใหม่ยังรู้ว่าค้างส่ง · ส่งแล้วหายไป', async () => {
    const S = globalThis.ScanSync, box = globalThis.ScanBox.mem(), base = { full: true, conf: {}, labels: [], items: [], bars: [], files: [], res: [] }; let d = { ...base, rev: 5, asks: [{ id: 'x', c: [{ i: 1, st: 'a', d: 'd', f: 'f' }] }] };
    const run = [], timer = (f, ms) => { if (ms === 1200) run.push(f); return 0; }, open = () => S.open({ api: { sync: async () => d }, box, poll: 0, change: () => {}, timer }); const y = await open(); await y.pull(); expect(y.st().asks).toEqual([{ id: 'x', i: 1, st: 'a', d: 'd', f: 'f' }]); run.forEach((f) => f()); await new Promise((ok) => setTimeout(ok, 5)); y.stop();
    d = { ...base, full: false, rev: 5, asks: [] }; const z = await open(); expect(z.st().asks.length).toBe(1); d = { ...base, full: false, rev: 6, asks: [{ id: 'x', c: [] }] }; await z.pull(); expect(z.st().asks).toEqual([]); z.stop();
  });
});

describe('หน้าจอ', () => {
  const app = read('scan/scan-app.js'), page = read('scan/clip.html'), ord = read('orders/ord-clip.js');
  it('หน้าลิงก์: ไม่ให้ค้นเจอ ไม่ส่งที่มา ไม่ต้องล็อกอิน เล่นเฉพาะคลิปจากที่เก็บของเรา', () => {
    expect(page).toContain('content="noindex,nofollow"'); expect(page).toContain('content="no-referrer"'); expect(page).not.toMatch(/team-gate|supabase-js/); expect(page).toContain("x.origin === c.origin && x.pathname.indexOf('/storage/v1/object/sign/clip/') === 0"); expect(read('team-share.js')).toContain("clip: 'scan_clip_open'");
  });
  it('การส่งคลิปอยู่ข้างหลัง ไม่อยู่ในทางของการยิง · ไฟล์อยู่ในชุดที่เปิดได้แม้ไม่มีเน็ต', () => {
    expect(app).toContain("ready: ok, change: () => A.paint()"); expect(app).toContain("if (why === 'data' && A.send) A.send.check();"); expect(read('scan/index.html')).toContain('<script src="scan-clip.js"></script>'); expect(read('orders/index.html')).toMatch(/scan-clip\.js[\s\S]*ord-clip\.js"><\/script>\n<script src="ord-form\.js"><\/script>\n<script src="ord-inv\.js"><\/script>\n<script src="ord-link\.js"><\/script>\n<script src="ord-app\.js/);
  });
  it('หัวหน้าติ๊กสิทธิ์ให้โลจิสได้ · รหัสสิทธิ์ตรงกันทุกที่', () => {
    expect(read('team-db.js')).toContain("{ ids: ['clip'], label: 'ขอคลิป' }"); expect(read('index.html')).toContain("lgTicks(T.LOGIS_IDS.filter(function (k) { return k !== 'clip' && k !== 'pick'; }))");      /* เห็นที่อยู่ลูกค้า จึงไม่ติ๊กให้ตอนอนุมัติ */
    for (const f of ['team-gate.js', 'team-shell.js']) expect(read(f)).toContain("['stat', 'send', 'tag', 'truck', 'tell', 'clip']"); expect(ord).not.toMatch(/\?\.|\?\?/); expect(read('scan/scan-clip.js')).not.toMatch(/\?\.[a-z(]|\?\?/); expect(ord + app + page).not.toMatch(/\b(alert|confirm|prompt)\(/);
  });
});
