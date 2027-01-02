// ยิงตรวจสินค้า (team_v25_scan) บน Postgres จริง (PGlite) — สิทธิ์ · วางซ้ำได้ · ส่งซ้ำไม่นับเบิ้ล · ตัวเสียไม่ขวางตัวอื่น · ลบของเก่า
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg, SQL } from './team-pg.js';

const U = (n) => '00000000-0000-4000-8000-00000000000' + n;
const HEAD = U(1), LEAD = U(2), STAFF = U(3), VIEW = U(4), OUT = U(5), OFF = U(6);
const TABLES = ['scan_state', 'scan_item', 'scan_label', 'scan_ev', 'scan_bar', 'scan_file'], LOCKED = ['scan_pic', 'scan_link', 'scan_inbox', 'scan_tell_key', 'scan_note', 'scan_ack', 'scan_pick', 'scan_ord', 'scan_print', 'scan_pdf', 'scan_ask', 'scan_inv', 'scan_inv_label', 'scan_see_key', 'scan_sum'];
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
    expect((await pg.q("select count(*)::int n from pg_class where relrowsecurity and relnamespace = 'public'::regnamespace and relname like 'scan\\_%' and relkind = 'r'"))[0].n).toBe(TABLES.length + LOCKED.length);
    for (const t of LOCKED) for (const who of ['anon', OUT, VIEW, STAFF, HEAD]) { await pg.as(who); expect(await pg.err('select * from public.' + t), t).toMatch(/permission denied/); expect(await pg.err('delete from public.' + t), t).toMatch(/permission denied/); }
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
    const fns = [["public.scan_sync(0, '[]')"], ['public.scan_load($1, 0)', [file([lab('K1')])]], ["public.scan_match('A', 'BED5', 0)"], ["public.scan_ok('con:A', '0001', 0)"], ["public.scan_pick_do('{\"op\":\"new\"}', 0)"], ["public.scan_pick_do('{\"op\":\"strat\",\"l\":[]}', 0)"], ["public.scan_conf('{}', 0)"], ["public.scan_story('K1')"], ["public.scan_find('K100')"], ["public.scan_day('2026-12-01', '2026-12-31')"]];
    for (const [f, a] of fns) {
      expect(await fail('anon', f, a), f).toMatch(/permission denied/);
      for (const who of [OUT, OFF]) { let r; try { r = await call(who, f, a); } catch (e) { r = e.code; } if (/story|find|day/.test(f)) expect(JSON.stringify(r), f).toMatch(/42501|^null$|^\[\]$|^\{"ev":\[\],"label":null\}$|^\{"bad":\[\],"days":\[\],"names":\{\}\}$/); else expect(r, f).toBe('42501'); }
    }
    expect((await call(STAFF, "public.scan_find('K100')")).length).toBe(1);
    expect(await fail(HEAD, 'team_private.scan_delta(0)')).toMatch(/permission denied/); expect(await fail(HEAD, "team_private.scan_strat('{}', 0)")).toMatch(/permission denied/);
  });
  it('คนดูอย่างเดียวยิงและโหลดไฟล์ไม่ได้ แต่รับของใหม่ได้ · พนักงานจับคู่ / ยกเลิก / ตั้งค่าไม่ได้ · หัวหน้ากะตั้งค่าไม่ได้', async () => {
    expect((await sync(VIEW, [])).labels.length).toBeGreaterThan(0);
    expect(await fail(VIEW, 'public.scan_sync(0, $1)', [[ev('open', 'K100')]])).toMatch(/^42501/);
    expect(await fail(VIEW, 'public.scan_load($1, 0)', [file([lab('K1')])])).toMatch(/^42501/);
    expect(await fail(STAFF, "public.scan_match('885001', 'BED5', 0)")).toMatch(/^42501/);
    expect(await fail(STAFF, "public.scan_ok('con:A', '0001', 0)")).toMatch(/^42501/);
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

describe('🔗 ลิงก์ให้ 3PL อัปไฟล์เอง (team_v26_scan_send)', () => {
  const K = 'k'.repeat(12) + 'abcdef0123456789', put = (o) => ({ id: uuid(), who: 'สมมติ', name: 'tem.xlsx', labels: [lab('V001')], names: { BED5: 'ที่นอน 5 ฟุต' }, warn: [], ...o });
  const link = (who, k) => (k === undefined ? call(who, 'public.scan_link_set()') : call(who, 'public.scan_link_set($1)', [k])), send = (p, k = K, who = 'anon') => call(who, 'public.scan_send($1, $2)', [k, p === undefined ? null : p]);
  const inbox = async (who = STAFF) => (await sync(who, [])).inbox;
  it('ยังไม่เปิดลิงก์ = ส่งไม่ได้ · เปิด ปิด เปลี่ยนได้เฉพาะหัวหน้า · ฐานเก็บแค่ค่าแฮช', async () => {
    expect(await fail('anon', 'public.scan_send($1)', [K])).toMatch(/ลิงก์นี้ปิดแล้ว/); expect(await link(HEAD)).toEqual({});
    for (const w of [LEAD, STAFF, VIEW, OUT, OFF]) expect(await fail(w, 'public.scan_link_set($1)', [K]), w).toMatch(/^42501/);
    expect(await fail('anon', 'public.scan_link_set($1)', [K])).toMatch(/permission denied/); expect(await fail('anon', 'public.scan_inbox_get($1)', [uuid()])).toMatch(/permission denied/);
    expect(await fail(HEAD, "public.scan_link_set('สั้น')")).toMatch(/สั้นไป/); expect(await link(HEAD, K)).toMatchObject({ by: 'head', used: null });
    await pg.as('owner'); expect(JSON.stringify(await pg.q('select * from public.scan_link'))).not.toContain(K);
    expect(await fail('anon', 'public.scan_send($1)', [K + 'x'])).toMatch(/ลิงก์ไม่ถูกต้อง/); expect(await fail('anon', 'public.scan_send(null)')).toMatch(/ลิงก์ไม่ถูกต้อง/);
  });
  it('เปิดหน้าเห็นแค่ชื่อสินค้ากับไฟล์ที่ส่ง · ส่งแล้วไม่แตะใบ ทีมเห็นในกล่อง · ช่องที่ไม่รู้จัก (ข้อมูลลูกค้า) ไม่ถูกเก็บ', async () => {
    const v = await send(); expect(Object.keys(v).sort()).toEqual(['cuts', 'names', 'now', 'sent']); expect(v.names.BED5).toBe('ที่นอน 5 ฟุต'); expect(v.sent).toEqual([]);
    const p = put({ labels: [lab('V001', { customer: 'คุณลับ', phone: '0800000000', day: '<b>x</b>', to: '2026-12-30' })], secret: 'คุณลับ', warn: ['เลขงานข้าม'] }), r = await send(p);
    expect(r.sent).toHaveLength(1); expect(r.sent[0]).toMatchObject({ id: p.id, who: 'สมมติ', n: 1, took: null }); expect(await row('V001')).toBe(undefined);
    await pg.as('owner'); expect(JSON.stringify(await pg.q('select * from public.scan_inbox'))).not.toMatch(/ลับ|0800000000|<b>/);
    expect(await inbox()).toEqual([expect.objectContaining({ id: p.id, n: 1, old: false })]);
    const b = await call(STAFF, 'public.scan_inbox_get($1)', [p.id]); expect(b).toMatchObject({ who: 'สมมติ', warn: ['เลขงานข้าม'], names: { BED5: 'ที่นอน 5 ฟุต' } }); expect(b.labels).toEqual([{ id: 'V001', code: 'V001', so: 'SO-V001', car: 'KEX', items: [{ s: 'BED5', q: 1 }], to: '2026-12-30' }]);
    expect((await send(p)).sent).toHaveLength(1);                                                                            // กดส่งซ้ำ ไม่เบิ้ล
    await load(STAFF, b.labels, { id: p.id }); expect(await inbox()).toEqual([]); expect((await send()).sent[0].took).not.toBe(null); expect((await row('V001')).st).toBe('wait');
  });
  it('ไฟล์ที่ยังไม่รับไม่หายเงียบ แม้รับไฟล์ที่ส่งทีหลังไปแล้ว · ลบทิ้งได้เฉพาะหัวหน้า / หัวหน้ากะ', async () => {
    const a = put(), b = put({ labels: [lab('V002')] }); await send(a); await send(b); expect((await inbox()).map((x) => [x.id, x.old])).toEqual([[a.id, false], [b.id, false]]);
    await load(STAFF, b.labels, { id: b.id }); expect((await inbox()).map((x) => [x.id, x.old])).toEqual([[a.id, true]]);
    expect(await fail(STAFF, 'public.scan_inbox_get($1, true)', [a.id])).toMatch(/^42501/); for (const w of [OUT, OFF]) expect(await fail(w, 'public.scan_inbox_get($1)', [a.id])).toMatch(/^42501/);
    await call(LEAD, 'public.scan_inbox_get($1, true)', [a.id]); expect(await inbox()).toEqual([]); expect(await fail(STAFF, 'public.scan_inbox_get($1)', [a.id])).toMatch(/ถูกลบ/);
  });
  it('ข้อมูลไม่ครบส่งไม่ผ่านแม้ข้ามหน้าเว็บมา · ใหญ่เกิน / ถี่เกินไม่รับ · ปิดลิงก์แล้วใช้ไม่ได้ทันที', async () => {
    for (const x of [[], [lab('V9', { items: [] })], [lab('V9', { items: [{ s: '', q: 1 }] })], [lab('V9', { items: [{ s: 'BED5', q: 0 }] })], [lab('')], [lab('V9', { car: ' ' })], 'มั่ว']) expect(await fail('anon', 'public.scan_send($1, $2)', [K, put({ labels: x })]), JSON.stringify(x)).toMatch(/^P0001/);
    expect(await fail('anon', 'public.scan_send($1, $2)', [K, put({ id: 'x' })])).toMatch(/ข้อมูลไม่ครบ/); expect(await fail('anon', 'public.scan_send($1, $2)', [K, put({ x: 'ก'.repeat(2000001) })])).toMatch(/ใหญ่เกินไป/);
    await pg.as('owner'); await pg.q("insert into public.scan_inbox (id, n, p, at) select gen_random_uuid(), 1, '{}', now() - interval '2 hours' from generate_series(1, 40)");
    expect(await fail('anon', 'public.scan_send($1, $2)', [K, put()])).toMatch(/ครบ 40 ไฟล์/);
    await pg.as('owner'); await pg.q("update public.scan_inbox set at = now() - interval '15 days' where p = '{}'"); await send(put()); await pg.as('owner'); expect((await pg.q("select count(*)::int n from public.scan_inbox where p = '{}'"))[0].n).toBe(0);
    await pg.q("insert into public.scan_inbox (id, n, p, at) select gen_random_uuid(), 1, '{}', now() - interval '5 days' from generate_series(1, 130)"); const z = put(); await send(z); await pg.as('owner');   // เก็บไม่เกิน 100 ไฟล์ล่าสุด
    expect((await pg.q('select count(*)::int n, bool_or(id = $1) me from public.scan_inbox', [z.id]))[0]).toEqual({ n: 100, me: true });
    await link(HEAD, K + '2'); expect(await fail('anon', 'public.scan_send($1)', [K])).toMatch(/ลิงก์ไม่ถูกต้อง/); await link(HEAD, ''); expect(await fail('anon', 'public.scan_send($1)', [K + '2'])).toMatch(/ปิดแล้ว/);
  });
});

describe('📢 ลิงก์ให้โลจิสแจ้งยกเลิก / เลื่อน (team_v28_scan_tell)', () => {
  const K = 't'.repeat(28), tell = (p, k = K, who = 'anon') => call(who, 'public.scan_tell($1, $2)', [k, p === undefined ? null : p]), put = (o) => ({ id: uuid(), who: 'สมมติ', act: 'cancel', codes: ['SO-N001'], ...o });
  it('สิทธิ์: ตั้งลิงก์ = หัวหน้า · จัดการเรื่องที่แจ้ง = หัวหน้า / หัวหน้ากะ · ไม่ล็อกอินเรียกได้ตัวเดียวและต้องมีรหัส · ฐานเก็บแค่แฮช', async () => {
    expect(await fail('anon', 'public.scan_tell($1)', [K])).toMatch(/ปิดแล้ว/); for (const w of [LEAD, STAFF, VIEW, OUT, OFF]) expect(await fail(w, 'public.scan_tell_set($1)', [K]), w).toMatch(/^42501/);
    for (const f of ['public.scan_tell_set($1)', "public.scan_note_do(jsonb_build_object('op', $1::text), 0)"]) expect(await fail('anon', f, [K]), f).toMatch(/permission denied/);
    for (const w of [STAFF, VIEW, OUT, OFF]) expect(await fail(w, "public.scan_note_do('{\"op\":\"take\"}', 0)"), w).toMatch(/^42501/);
    await call(HEAD, 'public.scan_tell_set($1)', [K]); await pg.as('owner'); expect(JSON.stringify(await pg.q('select * from public.scan_tell_key'))).not.toContain(K);
    expect(await fail('anon', 'public.scan_tell(null)')).toMatch(/ไม่ถูกต้อง/); expect(await fail('anon', "team_private.scan_tell_do(gen_random_uuid(), 'x', false, 'cancel', null, '{K1}', 1)")).toMatch(/permission denied/);
    expect(await fail(HEAD, 'public.scan_send($1)', [K])).toMatch(/ปิดแล้ว|ไม่ถูกต้อง/);                         // รหัสของลิงก์นี้ใช้กับหน้าอัปไฟล์ไม่ได้
  });
  it('คนที่มีลิงก์เห็นแค่สถานะของเลขที่ตัวเองพิมพ์ — ไม่มีของในใบ ขนส่ง เครื่องที่ตรวจ หรือชื่อคนในทีม', async () => {
    await load(STAFF, [lab('N001'), lab('N002', { note: 'หมายเหตุลับ' })]); const a = await tell({ dry: true, act: 'cancel', codes: ['SO-N001', 'N002'] }); expect(a).toEqual({ res: [{ c: 'SO-N001', r: 'stop', n: 1 }, { c: 'N002', r: 'stop', n: 1 }] });
    const r = await tell(put()); expect(Object.keys(r.list[0]).sort()).toEqual(['act', 'at', 'c', 's', 'who']); expect(JSON.stringify(r)).not.toMatch(/BED5|KEX|ลับ|staff|head/); expect((await row('N001'))).toMatchObject({ st: 'cancel', src: 'hand' }); expect((await row('N002')).st).toBe('wait');
    expect((await tell({ dry: true, act: 'cancel', codes: ['N0', 'SO-N'].map((x) => x + '00') })).res.every((x) => x.r === 'wait' && x.n === 0)).toBe(true);       // เลขไม่ครบตัว ไม่บอกใบ้
  });
  it('กันพัง: วันละไม่เกิน 300 เลข · เกินแล้วไม่มีอะไรลงสักเลข · เก็บ 30 วัน · จำเลขที่ยังไม่เข้า 14 วัน', async () => {
    await pg.as('owner'); await pg.q("insert into public.scan_note (bid, code, act, r, st, rev, at) select gen_random_uuid(), 'OLD-' || i, 'cancel', 'wait', 'on', 1, now() - interval '2 hours' from generate_series(1, 299) i");
    expect(await fail('anon', 'public.scan_tell($1, $2)', [K, put({ codes: ['SO-N002', 'SO-N003'] })])).toMatch(/ครบ 300 เลข/); expect((await row('N002')).st).toBe('wait');
    await pg.as('owner'); await pg.q("update public.scan_note set at = now() - interval '31 days' where code = 'OLD-1'"); await pg.q("update public.scan_note set at = now() - interval '15 days' where code like 'OLD-%' and code <> 'OLD-1'"); await tell(put({ codes: ['SO-N003'] }));
    await pg.as('owner'); expect((await pg.q("select count(*)::int n from public.scan_note where code = 'OLD-1'"))[0].n).toBe(0);
    const s = (await load(STAFF, [lab('N009', { so: 'OLD-2' }), lab('N003')])).sum; expect(s.add).toEqual(['N009']); expect(s.told).toEqual(['N003']);
  });
  it('พนักงานคืนใบที่โลจิสยกเลิกเองไม่ได้', async () => { expect((await sync(STAFF, [ev('restore', 'N001')])).res[0].no).toBe('role'); expect((await row('N001')).st).toBe('cancel'); });
});
