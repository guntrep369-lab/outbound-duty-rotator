// ยิงตรวจสินค้า (team_v25_scan) บน Postgres จริง (PGlite) — สิทธิ์ · วางซ้ำได้ · ส่งซ้ำไม่นับเบิ้ล · ตัวเสียไม่ขวางตัวอื่น · ลบของเก่า
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg, SQL } from './team-pg.js';

const U = (n) => '00000000-0000-4000-8000-00000000000' + n;
const HEAD = U(1), LEAD = U(2), STAFF = U(3), VIEW = U(4), OUT = U(5), OFF = U(6);
const TABLES = ['scan_state', 'scan_item', 'scan_label', 'scan_ev', 'scan_bar', 'scan_file'];
const uuid = () => globalThis.crypto.randomUUID();
let pg;
const call = async (who, sql, args = []) => { await pg.as(who); return (await pg.q('select ' + sql + ' r', args.map((a) => (a !== null && typeof a === 'object' ? JSON.stringify(a) : a))))[0].r; };
const fail = async (...a) => { try { await call(...a); } catch (e) { return e.code + ' ' + e.message; } return null; };
const file = (labels, o) => ({ id: uuid(), name: 'ทดสอบ.xlsx', labels, names: { BED5: 'ที่นอน 5 ฟุต' }, ...o });
const lab = (id, o) => ({ id, code: id, so: 'SO-' + id, car: 'KEX', items: [{ s: 'BED5', q: 1 }], ...o });
const ev = (k, l, o) => ({ id: uuid(), k, l, st: 'a', sn: 'โต๊ะ 1', t: new Date().toISOString(), ...o });
const load = (who, labels, o) => call(who, 'public.scan_load($1, 0)', [file(labels, o)]);
const sync = (who, list, rev = 0) => call(who, 'public.scan_sync($1, $2)', [rev, list]);
const row = async (id) => { await pg.as('owner'); return (await pg.q('select * from public.scan_label where id = $1', [id]))[0]; };

beforeAll(async () => {
  pg = await teamPg([[HEAD, 'h@x.co'], [LEAD, 'l@x.co'], [STAFF, 's@x.co'], [VIEW, 'v@x.co'], [OUT, 'o@x.co'], [OFF, 'x@x.co']]);
  await pg.as('owner');
  for (const [u, r, on] of [[HEAD, 'head', true], [LEAD, 'lead', true], [STAFF, 'staff', true], [VIEW, 'viewer', true], [OFF, 'staff', false]])
    await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, $5)', [u, r + on + '@x.co', r, r, on]);
}, 60000);

describe('สิทธิ์', () => {
  it('ทุกตารางเปิด RLS · คนไม่ล็อกอินอ่านไม่ได้ · คนนอกทีม / ถูกปิดบัญชีได้ 0 แถว · คนในทีมเขียนตรงไม่ได้', async () => {
    await load(STAFF, [lab('K100')]); await sync(STAFF, [ev('unknown', '', { s: '885001', x: { type: 'item' } })]);
    await pg.as('owner');
    expect((await pg.q("select count(*)::int n from pg_class where relrowsecurity and relnamespace = 'public'::regnamespace and relname like 'scan\\_%' and relkind = 'r'"))[0].n).toBe(TABLES.length);
    for (const t of TABLES) {
      await pg.as('anon'); expect(await pg.err('select * from public.' + t), t).toMatch(/permission denied/);
      for (const who of [OUT, OFF]) { await pg.as(who); expect((await pg.q('select * from public.' + t)).length, t).toBe(0); }
      await pg.as(VIEW); expect((await pg.q('select * from public.' + t)).length, t).toBeGreaterThan(0);
      await pg.as(HEAD); expect(await pg.err('delete from public.' + t), t).toMatch(/permission denied/); expect(await pg.err('truncate public.' + t), t).toMatch(/permission denied/);
    }
    expect(await pg.err("insert into public.scan_label (id, code, car, day) values ('X', 'X', 'KEX', now())")).toMatch(/permission denied/);
    expect(await pg.err("update public.scan_label set st = 'done'")).toMatch(/permission denied/);
  });
  it('ฟังก์ชันทุกตัว: คนไม่ล็อกอินเรียกไม่ได้ · คนนอกทีมถูกปฏิเสธ · ตัวช่วยข้างในเรียกจากข้างนอกไม่ได้', async () => {
    const fns = [["public.scan_sync(0, '[]')"], ['public.scan_load($1, 0)', [file([lab('K1')])]], ["public.scan_match('A', 'BED5', 0)"], ["public.scan_conf('{}', 0)"], ["public.scan_story('K1')"], ["public.scan_find('K100')"]];
    for (const [f, a] of fns) {
      expect(await fail('anon', f, a), f).toMatch(/permission denied/);
      for (const who of [OUT, OFF]) { let r; try { r = await call(who, f, a); } catch (e) { r = e.code; } if (/story|find/.test(f)) expect(JSON.stringify(r), f).toMatch(/42501|^null$|^\[\]$|^\{"ev":\[\],"label":null\}$/); else expect(r, f).toBe('42501'); }
    }
    expect((await call(STAFF, "public.scan_find('K100')")).length).toBe(1);
    expect(await fail(HEAD, 'team_private.scan_delta(0)')).toMatch(/permission denied/);
  });
  it('คนดูอย่างเดียวยิงและโหลดไฟล์ไม่ได้ แต่รับของใหม่ได้ · พนักงานจับคู่ / ยกเลิก / ตั้งค่าไม่ได้ · หัวหน้ากะตั้งค่าไม่ได้', async () => {
    expect((await sync(VIEW, [])).labels.length).toBeGreaterThan(0);
    expect(await fail(VIEW, 'public.scan_sync(0, $1)', [[ev('open', 'K100')]])).toMatch(/^42501/);
    expect(await fail(VIEW, 'public.scan_load($1, 0)', [file([lab('K1')])])).toMatch(/^42501/);
    expect(await fail(STAFF, "public.scan_match('885001', 'BED5', 0)")).toMatch(/^42501/);
    expect(await fail(LEAD, "public.scan_conf('{}', 0)")).toMatch(/^42501/);
    expect((await sync(STAFF, [ev('set-cancel', 'K100')])).res[0].no).toBe('role'); expect((await row('K100')).st).toBe('wait');
  });
  it('ทุกฟังก์ชัน SECURITY DEFINER ล็อก search_path', async () => {
    await pg.as('owner');
    const f = await pg.q("select proname, proconfig from pg_proc where prosecdef and proname like 'scan\\_%'");
    expect(f.length).toBeGreaterThan(5); f.forEach((x) => expect(String(x.proconfig), x.proname).toMatch(/search_path=/));
  });
});

describe('ข้อมูล', () => {
  it('ตารางไม่มีที่เก็บชื่อ เบอร์ ที่อยู่ลูกค้า · ส่งมาก็ไม่ถูกเก็บ', async () => {
    await pg.as('owner');
    const cols = (await pg.q("select table_name || '.' || column_name c from information_schema.columns where table_schema = 'public' and table_name like 'scan\\_%'")).map((x) => x.c).join(' ');
    expect(cols).not.toMatch(/phone|address|customer|email/);
    await load(STAFF, [lab('K200', { customer: 'ลูกค้า สมมติ', phone: '0800000000' })]);
    await pg.as('owner'); expect(JSON.stringify(await pg.q('select * from public.scan_label, public.scan_file'))).not.toMatch(/0800000000|ลูกค้า สมมติ/);
  });
  it('ส่งก้อนเดิมซ้ำ ไม่นับเบิ้ล', async () => {
    await load(STAFF, [lab('K300', { items: [{ s: 'BED5', q: 2 }] })]); const list = [ev('open', 'K300'), ev('ok', 'K300', { s: 'BED5', n: 1 })];
    await sync(STAFF, list); await sync(STAFF, list); expect((await row('K300')).got).toEqual({ BED5: 1 });
    await pg.as('owner'); expect((await pg.q("select count(*)::int n from public.scan_ev where label = 'K300'"))[0].n).toBe(2);
  });
  it('มีตัวเสียในก้อน ตัวอื่นยังผ่าน', async () => {
    await load(STAFF, [lab('K400')]);
    const r = await sync(STAFF, [{ id: 'พัง' }, ev('open', 'K400'), ev('เดา', 'K400'), ev('ok', 'K400', { s: 'BED5', n: 1 }), ev('open', 'ไม่มีใบนี้'), ev('done', 'K400')]);
    expect(r.res.filter((x) => !x.no).length).toBe(3); expect((await row('K400')).st).toBe('done');
  });
  it('สองเครื่องแย่งใบเดียวกัน: เครื่องแรกจบ เครื่องหลังไม่นับและบอกเหตุผล ใบอื่นของเครื่องหลังยังเข้า', async () => {
    await load(STAFF, [lab('K500'), lab('K501')]); const go = (l, st) => [ev('open', l, { st }), ev('ok', l, { st, s: 'BED5', n: 1 }), ev('done', l, { st })];
    await sync(STAFF, go('K500', 'a')); const r = await sync(LEAD, [...go('K500', 'b'), ...go('K501', 'b')]);
    expect(r.res.map((x) => x.no || '')).toEqual(['done', 'done', 'done', '', '', '']); expect((await row('K501')).st).toBe('done');
  });
  it('โหลดไฟล์ซ้ำ: ใบที่ไม่อยู่ในไฟล์ไม่หาย ใบที่ตรวจแล้วไม่ถูกล้าง', async () => {
    const r = await load(STAFF, [lab('K501'), lab('K600')]);
    expect(r.sum.add).toEqual(['K600']); expect(r.sum.gone).toEqual(expect.arrayContaining(['K100', 'K300'])); expect((await row('K501')).st).toBe('done'); expect((await row('K500')).st).toBe('done');
  });
  it('ดูก่อน (dry) ไม่เขียนอะไรลงฐาน', async () => {
    await pg.as('owner'); const was = await pg.q('select rev from public.scan_state');
    const r = await load(STAFF, [lab('K601')], { dry: true }); expect(r.sum.add).toEqual(['K601']);
    expect(await row('K601')).toBe(undefined); await pg.as('owner'); expect(await pg.q('select rev from public.scan_state')).toEqual(was);
  });
  it('ของเก่าเกินกำหนดลบวันละครั้งตอนโหลดไฟล์ · ใบที่ยังต้องดึงกล่องออกไม่ถูกลบ · ประวัติของใบไปด้วยกัน', async () => {
    await load(STAFF, [lab('K700'), lab('K701')]); await sync(STAFF, [ev('open', 'K700')]);
    await pg.as('owner'); await pg.q("update public.scan_label set up_at = now() - interval '91 days', pull = (id = 'K701') where id in ('K700', 'K701')");
    await load(STAFF, [lab('K702')]); expect(await row('K700')).toBeTruthy();                       // วันนี้ลบไปแล้วรอบหนึ่ง
    await pg.as('owner'); await pg.q('update public.scan_state set prune_day = prune_day - 1'); await load(STAFF, [lab('K703')]);
    expect(await row('K700')).toBe(undefined); expect(await row('K701')).toBeTruthy(); expect(await row('K702')).toBeTruthy();
    await pg.as('owner'); expect((await pg.q("select count(*)::int n from public.scan_ev where label = 'K700'"))[0].n).toBe(0);
  });
  it('วาง team.sql ซ้ำ ข้อมูลและค่าที่ตั้งไว้อยู่ครบ', async () => {
    await call(HEAD, 'public.scan_conf($1, 0)', [{ trucks: { KEX: '13:00' }, cartons: ['S', 'M'], keep: 60 }]);
    await pg.as('owner'); const n = (await pg.q('select count(*)::int n from public.scan_label'))[0].n; await pg.db.exec(SQL);
    expect((await pg.q('select count(*)::int n from public.scan_label'))[0].n).toBe(n);
    expect((await pg.q('select conf from public.scan_state'))[0].conf).toEqual({ trucks: { KEX: '13:00' }, cartons: ['S', 'M'], keep: 60 });
  }, 60000);
});
