// บัญชีโลจิส (team_v31_logis) บน Postgres จริง (PGlite) — ต้องเห็นเฉพาะเมนูที่หัวหน้าติ๊กให้ นอกนั้นเท่ากับคนนอก
// ไล่ทุกตารางและทุกฟังก์ชันที่คนล็อกอินเรียกได้ ฟังก์ชันใหม่ที่เพิ่มทีหลังจึงโดนตรวจด้วยเสมอ
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg, SQL } from './team-pg.js';

const U = (n) => '00000000-0000-4000-8000-00000000000' + n;
const HEAD = U(1), LEAD = U(2), STAFF = U(3), VIEW = U(4), LOG = U(5), OFF = U(6), NEW = U(7);
const uuid = () => globalThis.crypto.randomUUID();
let pg;
const call = async (who, sql, args = []) => { await pg.as(who); return (await pg.q('select ' + sql + ' r', args.map((a) => (a !== null && typeof a === 'object' && !Array.isArray(a) ? JSON.stringify(a) : a))))[0].r; };
const fail = async (...a) => { try { await call(...a); } catch (e) { return e.code + ' ' + e.message; } return null; };

beforeAll(async () => {
  pg = await teamPg([[HEAD, 'h@x.co'], [LEAD, 'l@x.co'], [STAFF, 's@x.co'], [VIEW, 'v@x.co'], [LOG, 'g@x.co'], [OFF, 'x@x.co'], [NEW, 'n@x.co']], { storage: true });
  await pg.as('owner');
  for (const [u, r] of [[HEAD, 'head'], [LEAD, 'lead'], [STAFF, 'staff'], [VIEW, 'viewer']]) await pg.q('insert into public.team_members (user_id, email, name, role) values ($1, $2, $3, $4)', [u, r + '@x.co', r, r]);
  for (const u of [LOG, OFF]) { await call(u, "public.team_request('โลจิส')"); await call(HEAD, 'public.team_logis_set($1, $2, $3, $4)', [u, '', ['send', 'tag', 'truck', 'tell', 'stat'], u === LOG]); }
  // ของในทีมที่ต้องไม่หลุดไปถึงโลจิส
  await call(HEAD, `public.kv_save('[{"k":"roster/employees","v":[{"name":"ลับ"}],"base":0}]')`);
  await call(HEAD, 'public.scan_load($1, 0)', [{ id: uuid(), name: 'a', labels: [{ id: 'K1', code: 'K1', so: 'S1', car: 'KEX', note: 'โน้ตลับ', items: [{ s: 'BED5', q: 1 }] }], names: { BED5: 'ที่นอน' } }]);
}, 60000);

describe('โลจิสเห็นเท่าที่ให้', () => {
  it('ทุกตารางในฐาน: อ่านได้ 0 แถวหรืออ่านไม่ได้เลย เขียนไม่ได้เลย ทั้งบัญชีที่เปิดและปิดอยู่', async () => {
    await pg.as('owner'); const t = (await pg.q("select relname n from pg_class where relkind in ('r', 'v', 'm') and relnamespace = 'public'::regnamespace order by 1")).map((x) => x.n); expect(t.length).toBeGreaterThan(20);
    expect((await pg.q("select relname n from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and not relrowsecurity")).map((x) => x.n)).toEqual([]);
    for (const who of [LOG, OFF]) {
      await pg.as(who);
      for (const n of t) {
        let r; try { r = (await pg.q(`select * from public."${n}"`)).length; } catch (e) { r = e.code; } expect([0, '42501'], n).toContain(r);
        expect(await pg.err(`delete from public."${n}"`), n).toMatch(/permission denied/);
      }
      expect((await pg.q('select * from storage.objects')).length).toBe(0);
    }
    await pg.as(HEAD); expect((await pg.q('select * from public.team_kv')).length).toBe(1); expect(await pg.err('select * from public.team_logis')).toMatch(/permission denied/);
  });
  it('ทุกฟังก์ชันที่คนล็อกอินเรียกได้: นอกจากของเมนูตัวเองแล้วถูกปฏิเสธ หรือได้ค่าว่าง', async () => {
    await pg.as('owner');
    const f = await pg.q(`select p.proname n, coalesce((select string_agg(format('null::%s', format_type(t, null)), ', ' order by o) from unnest(p.proargtypes) with ordinality a(t, o)), '') a
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    expect(f.length).toBeGreaterThan(40); const open = {}, dig = (v) => (v === null || v === undefined || v === false || v === '' || v === 0 ? 0 : Array.isArray(v) ? v.reduce((a, x) => a + dig(x), 0) : typeof v === 'object' ? Object.values(v).reduce((a, x) => a + dig(x), 0) : 1);
    for (const x of f) { await pg.as(LOG); await pg.db.exec('begin'); let r; try { r = (await pg.q(`select public.${x.n}(${x.a}) r`))[0]; r = r ? r.r : null; } catch (e) { r = null; } await pg.db.exec('rollback'); if (dig(r)) open[x.n] = r; }
    // ที่ตอบอะไรกลับมาได้มีเท่านี้: ของเมนูโลจิสเอง · ตัวเองเป็นใคร · นาฬิกา
    expect(Object.keys(open).filter((n) => !['logis_data', 'ord_sync', 'scan_send', 'scan_tell', 'team_me', 'team_ping'].includes(n))).toEqual([]); expect(open).toHaveProperty('logis_data');
    expect(JSON.stringify(open)).not.toMatch(/ลับ|h@x|lead|staff|viewer/);
  });
  it('เรียกด้วยค่าจริงก็ไม่ได้: ข้อมูลทีม ยิงตรวจ ของใช้ น้ำมัน ส่งมอบด่วน จัดการคน', async () => {
    for (const [s, a] of [["public.kv_save('[{\"k\":\"roster/x\",\"v\":1,\"base\":0}]')"], ["public.scan_sync(0, '[]')"], ['public.scan_load($1, 0)', [{ id: uuid(), name: 'x', labels: [{ id: 'Z1', car: 'KEX', items: [{ s: 'A', q: 1 }] }] }]], ["public.scan_conf('{}', 0)"], ["public.scan_link_set('')"], ["public.scan_tell_set('')"],
      ['public.scan_inbox_get($1)', [uuid()]], ['public.team_logis_list()'], ['public.team_logis_set($1, $2, $3, true)', [LOG, '', ['send']]], ['public.team_logis_drop($1)', [LOG]], ["public.team_approve($1, 'head')", [LOG]], ['public.team_reset_pw($1)', [STAFF]], ["public.team_request('ขอเข้าทีม')"], ["public.team_claim_first_head('x')"]])
      expect(await fail(LOG, s, a), s).toMatch(/^(42501|P0001) /);
    expect(await call(LOG, "public.scan_find('K1')")).toEqual([]); expect(await call(LOG, "public.scan_day('2026-12-01', '2026-12-31')")).toEqual({ days: [], bad: [], names: {} }); expect(await call(LOG, "public.scan_story('K1')")).toEqual({ label: null, ev: [] }); expect(await fail(LOG, "team_private.logis_door('send')")).toMatch(/permission denied/); expect(await fail('anon', 'public.logis_data(0)')).toMatch(/permission denied/);
    expect(await fail('anon', "public.scan_send('')")).toMatch(/ปิดแล้ว/); expect(await fail('anon', "public.scan_tell('')")).toMatch(/ปิดแล้ว/);
  });
  it('หัวหน้าปิดบัญชีแล้วใช้ไม่ได้ทันที ไม่ต้องรอล็อกอินใหม่ · เปิดกลับได้ · เอาเมนูออกทีละอันได้', async () => {
    expect((await call(LOG, 'public.logis_data(0)')).labels.length).toBe(1); expect(await fail(OFF, 'public.logis_data(0)')).toMatch(/^42501/); expect(await fail(OFF, "public.scan_send('')")).toMatch(/^42501/);
    await call(HEAD, 'public.team_logis_set($1, $2, $3, false)', [LOG, '', ['stat']]); expect(await fail(LOG, 'public.logis_data(0)')).toMatch(/^42501/); expect((await call(LOG, 'public.team_me()')).logis.active).toBe(false);
    await call(HEAD, 'public.team_logis_set($1, $2, $3, true)', [LOG, '', ['stat']]); expect((await call(LOG, 'public.logis_data(0)')).labels.length).toBe(1); expect(await fail(LOG, "public.scan_send('')")).toMatch(/^42501/); expect(await fail(LOG, "public.scan_tell('')")).toMatch(/^42501/);
    for (const w of [LEAD, STAFF, VIEW]) { expect(await fail(w, 'public.team_logis_list()')).toMatch(/เฉพาะหัวหน้า/); expect(await fail(w, 'public.team_logis_set($1, $2, $3, true)', [LOG, '', ['send']])).toMatch(/เฉพาะหัวหน้า/); }
  });
  it('วาง team.sql ซ้ำ บัญชีกับเมนูยังอยู่ · ลบบัญชีในระบบล็อกอิน แถวหายตาม', async () => {
    await pg.as('owner'); await pg.db.exec(SQL); expect((await pg.q('select menus, active from public.team_logis where user_id = $1', [LOG]))[0]).toEqual({ menus: ['stat'], active: true });
    await pg.q('delete from auth.users where id = $1', [OFF]); expect((await pg.q('select count(*)::int n from public.team_logis'))[0].n).toBe(1);
  });

  it('หน้าออเดอร์: อ่านได้ทุกเมนู ไม่มีชื่อคนในทีม · ข้อมูลลูกค้าเฉพาะเมนูที่พิมพ์ / วางไฟล์ · ทำได้เฉพาะที่ติ๊ก', async () => {
    const menus = (m) => call(HEAD, 'public.team_logis_set($1, $2, $3, true)', [LOG, '', m]), get = () => call(LOG, 'public.ord_sync(0)'), bi = (so, o) => ({ car: 'Business Idea', so, day: '2026-12-27', d: { cust: 'ลูกค้าหนึ่ง', phones: ['080-000-0000'], addr: 'บ้าน' }, ...o });
    const p = (o) => ({ id: uuid(), name: 'bi.xlsx', labels: [{ id: 'BI-1', code: 'BI-1', so: 'BI-1', car: 'Business Idea', note: 'ใส่กล่อง M / โน้ตลับ', items: [{ s: 'BED5', q: 1 }] }], names: {}, ords: [bi('BI-1')], n: { ords: 1 }, ...o });
    await call(HEAD, 'public.ord_load($1, 0)', [p()]); await call(HEAD, 'public.ord_mark($1, 0)', [{ m: [{ k: 'lab:BI-1', s: 'x' }] }]);
    await menus(['stat']); let r = await get(); const s = JSON.stringify(r); expect(s).not.toMatch(/ลับ|ลูกค้าหนึ่ง|080-|"head"|"lead"/); expect(r.labels.find((x) => x.id === 'BI-1')).toMatchObject({ note: 'ใส่กล่อง M' }); expect(r.ords[0].d).toBeUndefined(); expect(r.prints).toEqual([{ k: 'lab:BI-1', s: 'x', at: expect.any(String) }]); expect(r.hist[0]).toMatchObject({ by: 'คลัง', name: 'bi.xlsx' });
    for (const [q, a] of [['public.ord_load($1, 0)', p()], ['public.ord_load($1, 0)', p({ edit: true })], ['public.ord_mark($1, 0)', { m: [{ k: 'lab:BI-1' }] }], ['public.ord_pdf($1, 0)', { op: 'get', id: uuid() }]]) expect(await fail(LOG, q, [a]), q).toMatch(/^42501/);
    expect(await fail(LOG, "public.ord_sync(0, '[{}]')")).toMatch(/^42501/);
    await menus(['tag']); r = await get(); expect(r.ords[0].d.cust).toBe('ลูกค้าหนึ่ง'); expect(await fail(LOG, 'public.ord_load($1, 0)', [p()])).toMatch(/^42501/); await call(LOG, 'public.ord_load($1, 0)', [p({ edit: true })]); await call(LOG, 'public.ord_mark($1, 0)', [{ m: [{ k: 'lab:BI-1', s: 'y' }] }]);
    await menus(['send']); r = await call(LOG, 'public.ord_load($1, 0)', [p({ names: { BED5: 'ชื่อที่โลจิสตั้ง', NEW1: 'ของใหม่' } })]); expect(r.hist[0].by).toBe('โลจิส'); expect(r.items.find((x) => x.s === 'BED5').n).toBe('ที่นอน'); expect(r.items.find((x) => x.s === 'NEW1').n).toBe('ของใหม่');
    expect(await fail(LOG, 'public.ord_mark($1, 0)', [{ m: [{ k: 'lab:BI-1' }] }])).toMatch(/^42501/); await menus(['tell']); expect((await get()).ords[0].d).toBeUndefined();
    expect(await fail(VIEW, 'public.ord_load($1, 0)', [p()])).toMatch(/^42501/); expect((await call(VIEW, 'public.ord_sync(0)')).labels.length).toBe(2); expect(await fail(NEW, 'public.ord_sync(0)')).toMatch(/^42501/); expect(await fail('anon', 'public.ord_sync(0)')).toMatch(/permission denied/);
    await call(HEAD, 'public.team_logis_set($1, $2, $3, false)', [LOG, '', ['stat']]); expect(await fail(LOG, 'public.ord_sync(0)')).toMatch(/^42501/); await call(HEAD, 'public.team_logis_set($1, $2, $3, true)', [LOG, '', ['stat']]);
  });
  it('ข้อมูลลูกค้าลบเอง 7 วันหลังวันส่ง · เลื่อนส่งนับวันใหม่ · ใบที่ยังขาดข้อมูลไม่หายไปด้วย', async () => {
    const day = (n) => new Date(Date.now() + 7 * 36e5 + n * 864e5).toISOString().slice(0, 10), o = (so, d, x) => ({ car: 'Business Idea', so, day: day(d), d: { cust: 'ก' }, ...x }), pdf = uuid();
    await call(HEAD, 'public.ord_load($1, 0)', [{ id: uuid(), name: 'x', labels: [{ id: 'OLD-2', code: 'OLD-2', so: 'OLD-2', car: 'Business Idea', st: 'post', to: day(3), day: day(-9), items: [{ s: 'BED5', q: 1 }] }], ords: [o('OLD-1', -8), o('OLD-2', -9), o('OLD-3', -8, { hold: { mx: [] } }), o('OLD-4', -7)] }]);
    await call(HEAD, 'public.ord_pdf($1, 0)', [{ op: 'put', id: pdf, name: 'a.pdf', pages: [{ n: 1, c: '69000000000001' }], b: Buffer.from('%PDF-1.4 ลูกค้า').toString('base64') }]);
    expect(Buffer.from((await call(STAFF, 'public.ord_pdf($1, 0)', [{ op: 'get', id: pdf }])).b, 'base64').toString()).toBe('%PDF-1.4 ลูกค้า');
    await pg.as('owner'); await pg.q("update public.scan_ord set at = at - interval '9 days' where so like 'OLD-%'"); await pg.q("update public.scan_pdf set at = at - interval '8 days'"); await pg.q('select team_private.ord_prune()');
    const r = (await call(HEAD, 'public.ord_sync(0)')).ords.filter((x) => /^OLD/.test(x.so)).map((x) => [x.so, !!x.d, !!x.hold]); expect(r).toEqual([['OLD-2', true, false], ['OLD-3', false, true], ['OLD-4', true, false]]);
    expect(await fail(HEAD, 'public.ord_pdf($1, 0)', [{ op: 'get', id: pdf }])).toMatch(/ถูกลบ/);
  });
});
