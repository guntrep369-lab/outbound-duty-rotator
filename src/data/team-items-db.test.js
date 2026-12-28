/**
 * รายชื่อสินค้า (team_v34_items): ฐานจริง (PGlite) กับโหมดซ้อมให้ผลเหมือนกัน · ใครเพิ่มได้ · ชื่อในรายการชนะชื่อในไฟล์งาน
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-read.js';
import '../../public/team/scan/scan-db.js';

const C = globalThis.ScanCore, D = globalThis.ScanDB, id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), LEAD = id(2), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6);
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [LEAD]: ['lead', 'กะ ข'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] }, LG = { [LOG]: { name: 'โลจิส นิด', menus: ['stat', 'send', 'tag'], active: true, pw_temp: false } };
let pg, real, demo, uid = HEAD;
beforeAll(async () => {
  pg = await teamPg([1, 2, 3, 4, 5, 6].map((n) => [id(n), n + '@x.co'])); await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  for (const [u, g] of Object.entries(LG)) await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [u, u.slice(-1) + '@x.co', g.name, g.menus]);
  real = D.supa({ mode: 'live', rpc: async (name, args) => {
    await pg.as(uid); const k = Object.keys(args);
    try { return (await pg.q(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))))[0].r; } catch (e) { throw Object.assign(new Error(e.message), { code: e.code }); }
  } });
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: LG[uid] || null }) }, null, {});
}, 60000);

const T = (k, x) => (['now', 'at', 'in_at', 'up_at', 'in'].includes(k) && typeof x === 'string' ? 'T' : x);
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v), clean = (v) => sorted(JSON.parse(JSON.stringify(v, (k, x) => T(k, x))));
async function both(f, note) {
  const run = async (api) => { try { return { ok: await f(api) }; } catch (e) { return { err: e.message, code: e.code }; } }, a = await run(real), b = await run(demo);
  expect(clean(b), note).toEqual(clean(a)); return a.err ? a : a.ok;
}
const put = (l, hand, rev) => both((api) => api.item({ op: 'put', l, hand }, rev || 0)), it1 = (r, s) => r.items.find((x) => x.s === s), n = (r) => r.sum;
const img = (k) => 'data:image/webp;base64,' + (k.repeat(8) + 'AB12').repeat(20) + '==';
const day = C.dayOf(Date.now()), lab = (i, items, o) => ({ id: i, code: i, so: 'SO-' + i, car: 'KEX', day, items, ...o }), load = (o, rev) => { const i = C.uid(); return both((api) => api.oload({ id: i, name: 'a.xlsx', labels: [], names: {}, ords: [], n: {}, ...o }, rev || 0)); };
const as = async (u, f) => { const was = uid; uid = u; try { return await f(); } finally { uid = was; } };

describe('ฐานจริงกับโหมดซ้อม เรื่องเดียวกัน', () => {
  it('วางรายชื่อสินค้า: เพิ่ม แก้ เหมือนเดิม · ไม่ส่งช่องไหนคงเดิม · รหัสเดียวกันสองแถวใช้แถวหลัง', async () => {
    expect((await both((api) => api.item({ op: 'guard', on: true }, 0))).err).toBe('ยังไม่มีสินค้าในรายการ');
    let r = await put([{ s: 'bed001', n: ' ที่นอน  A 6 ฟุต ' }, { s: 'PIL001', n: 'หมอน B', k: 'small', b: ['885001', ' 885002 '] }, { s: 'PIL001', n: 'หมอน B ใหม่' }]);
    expect(n(r)).toEqual({ add: 2, chg: 0, same: 0, bar: 2, clash: [] }); expect(it1(r, 'BED001')).toEqual({ s: 'BED001', n: 'ที่นอน A 6 ฟุต', t: 'ok' }); expect(it1(r, 'PIL001').n).toBe('หมอน B ใหม่');
    r = await put([{ s: 'BED001', n: 'ที่นอน A 6 ฟุต' }, { s: 'PIL001', k: 'big' }, { s: 'PIL002' }]); expect(n(r)).toMatchObject({ add: 1, chg: 1, same: 1 }); expect(it1(r, 'PIL001')).toEqual({ s: 'PIL001', n: 'หมอน B ใหม่', k: 'big', t: 'ok' });
    r = await put([{ s: 'BED001', n: 'ที่นอน A 6 ฟุต' }], false, r.rev); expect(r.items).toEqual([]);      // ไม่มีอะไรเปลี่ยน เครื่องยิงไม่ต้องโหลดใหม่
  });
  it('ชื่อที่แก้เองติดธงไว้ ไฟล์รอบหน้ารู้ว่าห้ามทับ · ทับแล้วธงหาย', async () => {
    let r = await put([{ s: 'PIL002', n: 'หมอน C ใบเล็ก' }], true); expect(it1(r, 'PIL002')).toMatchObject({ h: true, n: 'หมอน C ใบเล็ก' });
    r = await put([{ s: 'PIL002', k: 'small' }]); expect(it1(r, 'PIL002')).toMatchObject({ h: true, k: 'small' }); r = await put([{ s: 'PIL002', n: 'หมอน C' }]); expect(it1(r, 'PIL002')).toEqual({ s: 'PIL002', n: 'หมอน C', k: 'small', t: 'ok' });
  });
  it('บาร์โค้ดอื่น: ชนกับรหัสสินค้า เลขใบ หรือของตัวอื่น = ไม่เอา แล้วบอก · รหัสใหม่ที่เคยเป็นบาร์โค้ดของตัวอื่น เลิกคู่เดิม', async () => {
    await load({ labels: [lab('TRK1', [{ s: 'BED001', q: 1 }])] });
    let r = await put([{ s: 'BED001', b: ['885001', 'PIL001', 'TRK1', '885009', 'BED001', '', 'x'.repeat(61)] }]); expect(n(r)).toMatchObject({ bar: 1, clash: ['885001', 'PIL001', 'TRK1'], same: 1 });
    r = await put([{ s: '885009', n: 'ของที่รหัสเป็นเลขบาร์โค้ด' }]); expect(r.bars.some((b) => b.code === '885009')).toBe(false); expect(it1(r, '885009').t).toBe('ok');
    r = await both((api) => api.match('885002', '', 0)); r = await put([{ s: 'BED001', b: ['885002'] }]); expect(r.bars.find((b) => b.code === '885002').sku).toBe('BED001');
  });
  it('ชื่อในรายการชนะชื่อในไฟล์งานเสมอ · ตัวที่ยังไม่ยืนยันชื่อเปลี่ยนตามไฟล์ได้เหมือนเดิม', async () => {
    let r = await load({ labels: [lab('TRK2', [{ s: 'BED001', q: 1 }, { s: 'NEW001', q: 1 }])], names: { BED001: 'ชื่อมั่ว', NEW001: 'ของใหม่' } }); expect(it1(r, 'BED001').n).toBe('ที่นอน A 6 ฟุต'); expect(it1(r, 'NEW001')).toEqual({ s: 'NEW001', n: 'ของใหม่' });
    r = await load({ labels: [lab('TRK3', [{ s: 'NEW001', q: 1 }])], names: { NEW001: 'ของใหม่ ชื่อเต็ม' } }); expect(it1(r, 'NEW001').n).toBe('ของใหม่ ชื่อเต็ม');
  });
  it('วางไฟล์งานพร้อมเพิ่มสินค้าใหม่ในคำสั่งเดียว · ผิดตรงไหน ไม่ลงทั้งก้อน', async () => {
    let r = await load({ labels: [lab('TRK4', [{ s: 'NEW002', q: 1 }])], names: { NEW002: 'ชื่อจากไฟล์' }, add: [{ s: 'NEW002', n: 'ของใหม่ 2' }] }); expect(it1(r, 'NEW002')).toEqual({ s: 'NEW002', n: 'ของใหม่ 2', t: 'ok' }); expect(r.sum.add).toEqual(['TRK4']);
    expect((await load({ labels: [lab('TRK5', [{ s: 'NEW003', q: 1 }])], add: [{ s: 'NEW003' }, { s: 'NOSKU-AAA' }] })).err).toBe('รหัสสินค้าไม่ถูกต้อง'); r = await both((api) => api.osync(0)); expect([it1(r, 'NEW003'), r.labels.some((l) => l.id === 'TRK5')]).toEqual([undefined, false]);
  });
  it('เปิด / ปิดกันรหัส · เอาออกจากรายการ แล้วเพิ่มกลับได้ · ชื่อที่เคยตั้งยังอยู่', async () => {
    let r = await both((api) => api.item({ op: 'guard', on: true }, 0)); expect(r.conf.guard).toBe(true); r = await both((api) => api.item({ op: 'guard', on: false }, 0)); expect(r.conf.guard).toBe(false);
    r = await both((api) => api.item({ op: 'off', s: ' pil002 ' }, 0)); expect(it1(r, 'PIL002')).toMatchObject({ t: 'off', n: 'หมอน C' }); r = await put([{ s: 'PIL002' }]); expect(it1(r, 'PIL002')).toMatchObject({ t: 'ok', n: 'หมอน C', k: 'small' }); expect(n(r).add).toBe(1);
    expect((await both((api) => api.item({ op: 'off', s: 'ไม่มี' }, 0))).err).toBe('ไม่พบสินค้านี้');
  });
  it('รูปสินค้า: รูปเดียวใช้หลายรหัส · ใส่รูปเดิมซ้ำไม่เปลี่ยนอะไร · เปลี่ยน ยืมรูปเดิม เอาออก · รูปที่ไม่มีใครใช้หายเอง', async () => {
    const A = img('A'), Z = img('Z'), pic = (l) => both((api) => api.item({ op: 'pic', l }, 0)), all = (ids) => both((api) => api.pics(ids)), rows = async () => { await pg.as('owner'); return (await pg.q('select count(*)::int n from public.scan_pic'))[0].n; };
    let r = await pic([{ s: ['bed001', 'PIL001', 'ไม่มี'], d: A }]); expect(n(r)).toEqual({ n: 2, miss: ['ไม่มี'] }); const a = it1(r, 'BED001').p; expect(a).toMatch(/^[0-9a-f]{20}$/); expect(it1(r, 'PIL001').p).toBe(a); expect(await all([a, 'x', '0'.repeat(20)])).toEqual({ [a]: A }); expect(await rows()).toBe(1);
    r = await pic([{ s: ['BED001'], d: A }]); expect(n(r).n).toBe(0); r = await pic([{ s: ['BED001'], d: Z }, { s: ['PIL002'], id: a }]); const z = it1(r, 'BED001').p; expect(z).not.toBe(a); expect(it1(r, 'PIL002').p).toBe(a); expect(Object.keys(await all([a, z])).length).toBe(2);
    r = await pic([{ s: ['BED001'], d: A }, { s: ['BED001'] }]); expect(it1(r, 'BED001').p).toBeUndefined(); expect(await all([z])).toEqual({}); r = await pic([{ s: ['PIL001', 'PIL002'] }]); expect(n(r).n).toBe(2); expect(await rows()).toBe(0);
    r = await pic([{ s: ['PIL001'], d: A }]); r = await put([{ s: 'PIL001', n: 'หมอน B ใหม่กว่า' }]); expect(it1(r, 'PIL001').p).toBe(a);      // แก้ชื่อ รูปยังอยู่
    for (const [l, e] of [[undefined, 'ข้อมูลไม่ครบ'], [[], 'ข้อมูลไม่ครบ'], [[{ d: A }], 'ข้อมูลไม่ครบ'], [[{ s: [], d: A }], 'ข้อมูลไม่ครบ'], [[{ s: 'PIL001', d: A }], 'ข้อมูลไม่ครบ'], [Array.from({ length: 41 }, () => ({ s: ['PIL001'], d: A })), 'ข้อมูลไม่ครบ'],
      [[{ s: ['PIL001'], d: 'https://x.co/a.webp' }], 'รูปนี้ใช้ไม่ได้ ลองรูปอื่น'], [[{ s: ['PIL001'], d: A.replace('webp', 'svg+xml') }], 'รูปนี้ใช้ไม่ได้ ลองรูปอื่น'], [[{ s: ['PIL001'], d: A + 'A'.repeat(60000) }], 'รูปนี้ใช้ไม่ได้ ลองรูปอื่น'], [[{ s: ['PIL001'], id: 'f'.repeat(20) }], 'ไม่พบรูปนี้']]) expect((await pic(l)).err, JSON.stringify(l || '').slice(0, 60)).toBe(e);
    expect(await all({})).toEqual({}); expect(await rows()).toBe(1);
  });
  it('ข้อมูลเพี้ยน = ไม่รับ', async () => {
    for (const p of [{ op: 'put' }, { op: 'put', l: [] }, { op: 'put', l: [{ s: '' }] }, { op: 'put', l: [{ n: 'x' }] }, { op: 'put', l: [{ s: 'A1', k: 'huge' }] }, { op: 'put', l: [{ s: 'nosku-1' }] }, { op: 'put', l: [{ s: 'x'.repeat(61) }] }, { op: 'put', l: Array.from({ length: 1001 }, (_, i) => ({ s: 'A' + i })) }, { op: 'guard' }, { op: 'guard', on: 'yes' }, { op: 'off' }, { op: 'drop' }, {}]) {
      const r = await both((api) => api.item(p, 0), JSON.stringify(p).slice(0, 80)); expect(r.err, JSON.stringify(p).slice(0, 80)).toBeTruthy();
    }
  });
});

describe('ใครทำอะไรได้', () => {
  it('หัวหน้าและหัวหน้ากะเท่านั้น · น้อง คนดู คนนอก โลจิส เพิ่มเองไม่ได้ทั้งสองทาง', async () => {
    expect(n(await as(LEAD, () => put([{ s: 'LEAD01', n: 'กะเพิ่ม' }]))).add).toBe(1);
    for (const u of [STAFF, VIEW, OUT, LOG]) { expect((await as(u, () => put([{ s: 'X00001', n: 'x' }]))).code, u).toBe('42501'); expect((await as(u, () => both((api) => api.item({ op: 'guard', on: false }, 0)))).code, u).toBe('42501'); }
    for (const u of [STAFF, LOG]) { const r = await as(u, () => load({ labels: [lab('TRKX', [{ s: 'X00001', q: 1 }])], add: [{ s: 'X00001', n: 'x' }] })); expect([r.err, r.code]).toEqual(['เฉพาะหัวหน้าและหัวหน้ากะเพิ่มสินค้าได้', '42501']); }
    const r = await both((api) => api.osync(0)); expect([it1(r, 'X00001'), r.labels.some((l) => l.id === 'TRKX')]).toEqual([undefined, false]);
  });
  it('โลจิสวางไฟล์ที่มีรหัสใหม่ = เข้าได้แต่ยังไม่เป็นสินค้า · รู้ว่ารหัสไหนอยู่ในรายการและกันอยู่ไหม · ไม่เห็นว่าใครเพิ่ม', async () => {
    await both((api) => api.item({ op: 'guard', on: true }, 0)); const r = await as(LOG, () => load({ labels: [lab('TRK6', [{ s: 'LOGI01', q: 1 }])], names: { LOGI01: 'โลจิสพิมพ์', BED001: 'ทับชื่อ' } }));
    expect(it1(r, 'LOGI01')).toEqual({ s: 'LOGI01', n: 'โลจิสพิมพ์' }); expect(it1(r, 'BED001')).toEqual({ s: 'BED001', n: 'ที่นอน A 6 ฟุต', t: 'ok' }); expect(r.conf.guard).toBe(true); expect(JSON.stringify(r.items)).not.toMatch(/หัวหน้า|"by"|"h"/);
  });
  it('รูปสินค้า: หัวหน้าและหัวหน้ากะใส่ได้ · ทุกคนในทีมเปิดดูได้ · โลจิส คนนอก คนไม่ล็อกอิน ดูไม่ได้ · อ่านเขียนตารางตรงไม่ได้', async () => {
    const pic = () => both((api) => api.item({ op: 'pic', l: [{ s: ['BED001'], d: img('Q') }] }, 0)), p = it1(await as(LEAD, pic), 'BED001').p; expect(p).toBeTruthy();
    for (const u of [STAFF, VIEW, OUT, LOG]) expect((await as(u, pic)).code, u).toBe('42501'); for (const u of [HEAD, LEAD, STAFF, VIEW]) expect(await as(u, () => both((api) => api.pics([p]))), u).toEqual({ [p]: img('Q') }); for (const u of [OUT, LOG]) expect((await as(u, () => both((api) => api.pics([p])))).code, u).toBe('42501');
    await pg.as(HEAD); await expect(pg.q('select d from public.scan_pic')).rejects.toThrow(/permission denied/); await expect(pg.q("select team_private.scan_pic_put('[]'::jsonb, 'x', 1)")).rejects.toThrow(); await pg.as('anon'); await expect(pg.q("select public.scan_pics('[]'::jsonb)")).rejects.toThrow(/permission denied/);
  });
  it('คนนอกและคนไม่ล็อกอินอ่านตารางสินค้าไม่ได้ · ไม่มีใครเขียนตรงได้', async () => {
    for (const u of [OUT, LOG]) { await pg.as(u); expect((await pg.q('select count(*)::int n from public.scan_item'))[0].n).toBe(0); }
    await pg.as(HEAD); await expect(pg.q("insert into public.scan_item (sku, rev) values ('HACK', 1)")).rejects.toThrow(); await expect(pg.q("select team_private.scan_item_put('[]'::jsonb, 'x', true, 1)")).rejects.toThrow();
    await pg.as('anon'); await expect(pg.q("select public.scan_item_do('{}'::jsonb, 0)")).rejects.toThrow(/permission denied/);
  });
});
