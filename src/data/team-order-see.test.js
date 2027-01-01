/**
 * ลิงก์เช็กสถานะให้เซล (team_v42_see): ฐานจริง (PGlite) กับโหมดซ้อมตอบเหมือนกัน · ตรงกับที่หน้าออเดอร์เห็น · สิทธิ์ · ไม่มีข้อมูลลูกค้าหลุด
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg, SQL } from './team-pg.js';
globalThis.window = globalThis;
for (const f of ['wms-phone.js', 'wms-truck.js', 'team/scan/scan-core.js', 'team/scan/scan-read.js', 'team/scan/scan-db.js', 'team/truck/truck-read.js', 'team/orders/ord-core.js', 'team/orders/ord-track.js', 'team/orders/ord-see.js', 'team/orders/ord-link.js']) await import('../../public/' + f);
delete globalThis.window;                                                     // ฐานจำลองเห็น window แล้วนึกว่าอยู่ในเบราว์เซอร์

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
const C = globalThis.ScanCore, D = globalThis.ScanDB, O = globalThis.OrdCore, KEY = 'wms:team:demo:scan', TOK = 'see' + 'k'.repeat(30), TOK2 = 'new' + 'z'.repeat(30);
const id = (n) => '00000000-0000-4000-8000-00000000000' + n, HEAD = id(1), LEAD = id(2), STAFF = id(3), VIEW = id(4), OUT = id(5), LOG = id(6), LOG2 = id(7);
const WHO = { [HEAD]: ['head', 'หัวหน้า ก'], [LEAD]: ['lead', 'หัวหน้ากะ ข'], [STAFF]: ['staff', 'น้อง ค'], [VIEW]: ['viewer', 'ดู ง'] }, LG = { [LOG]: { name: 'โลจิส นิด', menus: ['stat'], active: true, pw_temp: false }, [LOG2]: { name: 'โลจิส หน่อย', menus: ['send'], active: true, pw_temp: false } };
const TODAY = C.dayOf(Date.now()), plus = (n) => C.dayOf(Date.now() + n * 864e5), ago = (m) => new Date(Date.now() - m * 60000).toISOString(), iso = (s) => new Date(s).toISOString();
const CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];
let pg, real, demo, uid = HEAD; const box = {}, store = { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = String(v); } };
beforeAll(async () => {
  pg = await teamPg([1, 2, 3, 4, 5, 6, 7].map((n) => [id(n), n + '@x.co'])); await pg.as('owner');
  for (const [u, [r, n]] of Object.entries(WHO)) await pg.q('insert into public.team_members (user_id, email, name, role, active) values ($1, $2, $3, $4, true)', [u, u.slice(-1) + '@x.co', n, r]);
  for (const [u, g] of Object.entries(LG)) await pg.q('insert into public.team_logis (user_id, email, name, menus) values ($1, $2, $3, $4)', [u, u.slice(-1) + '@x.co', g.name, g.menus]);
  const call = (sql, a) => pg.q(sql, a).then((r) => r[0].r, (e) => { throw Object.assign(new Error(e.message), { code: e.code }); });
  real = D.supa({ mode: 'live', rpc: async (name, args) => { await pg.as(uid); const k = Object.keys(args); return call(`select public.${name}(${k.map((x, i) => x + ' => $' + (i + 1)).join(', ')}) r`, k.map((x) => (args[x] !== null && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))); } });
  real.see = async (t, p) => { await pg.as('anon'); return call('select public.scan_see($1, $2) r', [t, p ? JSON.stringify(p) : null]); };
  demo = D.mem({ mode: 'demo', me: async () => ({ member: WHO[uid] ? { user_id: uid, role: WHO[uid][0], name: WHO[uid][1], active: true } : null, logis: LG[uid] || null }) }, store, {});
  await demo.see(TOK).catch(() => {});
}, 60000);

/** เอางานชุดเดียวกันใส่ทั้งสองฝั่ง */
async function put(labels, ords, notes, conf) {
  const L = labels.map((u) => ({ id: u.code, so: '', lab: '', truck: '', items: [{ s: 'BED5', q: 1 }], got: {}, multi: false, boxes: null, st: 'wait', open: null, at: null, why: '', to_day: null, pull: false, chg: null, re: null, rev: 5, day: TODAY, ...u }));
  await pg.as('owner'); await pg.q('delete from public.scan_label'); await pg.q('delete from public.scan_ord'); await pg.q('delete from public.scan_note');
  await pg.q(`insert into public.scan_label (id, code, so, car, day, items, st, open, at, why, to_day, pull, chg, re, rev) select x.id, x.code, x.so, x.car, x.day, x.items, x.st, x.open, x.at, x.why, x.to_day, x.pull, x.chg, x.re, 5
    from jsonb_to_recordset($1) x(id text, code text, so text, car text, day date, items jsonb, st text, open text, at timestamptz, why text, to_day date, pull boolean, chg jsonb, re jsonb)`, [JSON.stringify(L)]);
  await pg.q('insert into public.scan_ord (k, car, so, day, d, hold, rev) select x.k, x.car, x.so, x.day, x.d, x.hold, 5 from jsonb_to_recordset($1) x(k text, car text, so text, day date, d jsonb, hold jsonb)', [JSON.stringify(ords || [])]);
  await pg.q('insert into public.scan_note (bid, code, at, who, act, to_day, ids, r, st, rev) select x.b, x.c, x.at, x.who, x.act, x."to", array(select jsonb_array_elements_text(x.ids)), x.r, x.st, 5 from jsonb_to_recordset($1) x(b uuid, c text, at timestamptz, who text, act text, "to" date, ids jsonb, r text, st text)', [JSON.stringify(notes || [])]);
  if (conf) await pg.q("update public.scan_state set conf = conf || $1::jsonb where id", [JSON.stringify(conf)]);
  const S = JSON.parse(box[KEY]); S.L = Object.fromEntries(L.map((u) => [u.id, u])); S.O = Object.fromEntries((ords || []).map((x) => [x.k, x])); S.T = (notes || []).slice(); if (conf) Object.assign(S.conf, conf); box[KEY] = JSON.stringify(S); return L;
}
const fix = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'now' ? 'T' : ['at', 'used'].includes(k) && typeof x === 'string' ? iso(x) : x))), sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
async function both(f, note, loose) {
  const run = async (api) => { try { return { ok: await f(api) }; } catch (e) { return { err: e.message, code: e.code }; } }, cl = (v) => sorted(JSON.parse(JSON.stringify(fix(v), (k, x) => (loose && ['at', 'used'].includes(k) ? 'T' : x)))), a = await run(real), b = await run(demo); expect(cl(b), note).toEqual(cl(a)); return a.err ? a : fix(a.ok);
}
const link = (k) => both((api) => api.seeLink(k), '', true), see = (...codes) => both((api) => api.see(TOK, { codes })), one = async (c) => (await see(c)).res[0].o;
const quiet = async () => { await pg.as('owner'); await pg.q('update public.scan_see_key set mn = null, hit = 0'); const S = JSON.parse(box[KEY]); if (S.SE) S.SE.mn = 0; box[KEY] = JSON.stringify(S); };

describe('ลิงก์: ใครเปิด ใครคัดลอก', () => {
  it('ยังไม่เปิด = ใครก็เช็กไม่ได้ · หัวหน้าเปิดคนเดียว · รหัสสั้นไม่รับ', async () => {
    expect((await both((api) => api.see(TOK))).err).toBe('ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound'); uid = HEAD; expect(await link()).toEqual({}); expect((await link('สั้น')).err).toBe('รหัสลิงก์สั้นไป');
    for (const u of [LEAD, STAFF, LOG]) { uid = u; expect(await link(), u).toEqual({}); expect((await link(TOK)).err, u).toBe('เฉพาะหัวหน้า'); expect((await link('')).err, u).toBe('เฉพาะหัวหน้า'); } uid = HEAD; expect(await link(TOK)).toMatchObject({ tok: TOK, n: 0 });
  });
  it('คนในทีมกับโลจิสที่ดูสถานะได้ คัดลอกลิงก์ได้ · โลจิสเมนูอื่น คนดูอย่างเดียว คนนอก ไม่ได้', async () => {
    for (const u of [LEAD, STAFF, LOG]) { uid = u; expect((await link()).tok, u).toBe(TOK); } for (const u of [VIEW, OUT, LOG2]) { uid = u; expect((await link()).code, u).toBe('42501'); } uid = HEAD;
    await pg.as('anon'); expect(await pg.err('select public.scan_see_set()')).toMatch(/permission denied/); for (const w of ['anon', HEAD]) { await pg.as(w); expect(await pg.err('select * from public.scan_see_key')).toMatch(/permission denied/); expect(await pg.err("select team_private.see_of('SO-1')")).toMatch(/permission denied/); }
  });
  it('นับเฉพาะที่คนกดเช็ก ไม่นับที่หน้าเว็บดึงใหม่เอง · รหัสผิดเข้าไม่ได้ · เปลี่ยนลิงก์แล้วของเดิมตายทันที · ปิดได้', async () => {
    await put([{ code: 'K100', so: 'SO-1', car: 'KEX' }]); await see('SO-1'); await both((api) => api.see(TOK, { codes: ['SO-1'], auto: true })); await both((api) => api.see(TOK)); expect(await link()).toMatchObject({ n: 1, used: 'T' === 0 ? '' : expect.any(String) });
    for (const t of ['x', '', null, TOK + 'x']) expect((await both((api) => api.see(t, { codes: ['SO-1'] }))).err).toBe('ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound');
    await link(TOK2); expect((await see('SO-1')).err).toMatch(/ลิงก์ไม่ถูกต้อง/); expect(await link()).toMatchObject({ tok: TOK2, n: 0 }); await link(''); expect((await both((api) => api.see(TOK2))).err).toMatch(/ปิดแล้ว/); await link(TOK);
  });
  it('วางซ้ำได้ ไม่ทำให้ลิงก์ที่เปิดอยู่หาย', async () => { await pg.as('owner'); await pg.db.exec(SQL); uid = HEAD; expect((await link()).tok).toBe(TOK); }, 60000);
});

describe('เลขที่วางมา', () => {
  beforeEach(quiet);
  it('ครั้งละ 1–50 เลข ต้องเป็นเลขจริง · ตัดซ้ำ ไม่สนตัวเล็กใหญ่', async () => {
    await put([{ code: 'K100', so: 'SO-1', car: 'KEX' }]); for (const c of [[], ['ab'], ['คุณสมมติ'], [''], [null], Array.from({ length: 51 }, (_, i) => 'SO-' + (1000 + i))]) expect((await both((api) => api.see(TOK, { codes: c }))).err, String(c)).toBe('วางเลขได้ครั้งละ 1–50 เลข');
    expect((await both((api) => api.see(TOK, {}))).err).toBe('วางเลขได้ครั้งละ 1–50 เลข'); expect((await see(' so-1 ', 'SO-1', 'k100')).res.map((x) => [x.c, x.o.length])).toEqual([['SO-1', 1], ['K100', 1]]);
  });
  it('ไล่เดาเลขทีละมาก ๆ ไม่ได้: นาทีละ 1,000 เลข แล้วหายเองนาทีถัดไป', async () => {
    const L = (k) => Array.from({ length: 50 }, (_, i) => 'SO-' + (k * 100 + i)); for (let k = 10; k < 30; k++) expect((await see(...L(k))).res).toHaveLength(50); expect((await see('SO-1')).err).toBe('ตอนนี้มีคนเช็กพร้อมกันเยอะ รอ 1 นาทีแล้วกดใหม่'); await quiet(); expect((await see('SO-1')).res).toHaveLength(1);
  });
  it('ต้องตรงทั้งเลข · บางส่วน ชื่อ เบอร์ ไม่เจออะไร', async () => {
    await put([{ code: 'TEST0001001', so: 'SO-1001', car: 'KEX' }], [{ k: 'Business Idea|BI-5', car: 'Business Idea', so: 'BI-5', day: TODAY, d: { cust: 'คุณสมมติ', phones: ['080-0000001'], addr: '1 ถ.สมมติ' } }]);
    const r = await see('SO-100', '1001', 'TEST000100', '080-0000001', '0800000001', 'BI-5'); expect(r.res.every((x) => !x.o.length)).toBe(true);      // มีแต่ที่อยู่ ออเดอร์ยังไม่เข้า = ไม่มีในระบบ เหมือนหน้าออเดอร์
  });
});

describe('แต่ละสถานะ', () => {
  beforeEach(quiet);
  it('รอแพ็ก กำลังแพ็ก แพ็กไปบางกล่อง แพ็กแล้ว · ค้นด้วย Tracking หรือเลขท้ายกล่องก็ได้', async () => {
    const at = ago(5); await put([{ code: 'K101', so: 'SO-1', car: 'KEX' }, { code: 'K102', so: 'SO-2', car: 'KEX', open: 'โต๊ะ 1' }, { code: 'B201', so: 'XX-3', car: 'Best', st: 'done', at }, { code: 'B202', so: 'XX-3', car: 'Best' }, { code: 'K104', so: 'SO-4', car: 'KEX', st: 'done', at }], [], [], { trucks: { KEX: '16:00' } });
    const r = await see('SO-1', 'SO-2', 'XX-3', 'K104', 'B202', 'XX-3-B2', 'SO-9999'); expect(r.trucks).toMatchObject({ KEX: '16:00' });
    expect(r.res.map((x) => x.o)).toEqual([[{ so: 'SO-1', car: 'KEX', k: 'wait', day: TODAY, trk: ['K101'] }], [{ so: 'SO-2', car: 'KEX', k: 'wait', day: TODAY, trk: ['K102'], busy: true }], [{ so: 'XX-3', car: 'Best', k: 'wait', day: TODAY, trk: ['B201', 'B202'], n: 2, ok: 1 }],
      [{ so: 'SO-4', car: 'KEX', k: 'done', day: TODAY, trk: ['K104'], at }], [expect.objectContaining({ so: 'XX-3' })], [expect.objectContaining({ so: 'XX-3' })], []]);
  });
  it('ติดปัญหาบอกแค่สามเรื่องที่เซลต้องรู้ · เหตุอื่นไม่บอก · เลขซ้ำ ของเปลี่ยนหลังแพ็ก', async () => {
    await put([{ code: 'K1001', so: 'SO-1', car: 'KEX', st: 'hold', why: 'ของหมด' }, { code: 'K1002', so: 'SO-2', car: 'KEX', st: 'hold', why: 'น้องลากลับก่อน' }, { code: 'K1003', so: 'SO-3', car: 'KEX', st: 'cancel', re: { l: 'K0', c: 'K0', st: 'done' } }, { code: 'K1004', so: 'SO-4', car: 'KEX', st: 'done', at: ago(9), chg: [{ s: 'BED5', q: 2 }] }]);
    const r = await see('SO-1', 'SO-2', 'SO-3', 'SO-4'); expect(r.res.map((x) => [x.o[0].k, x.o[0].why])).toEqual([['stuck', 'ของหมด'], ['stuck', undefined], ['stuck', 'dup'], ['stuck', 'chg']]); expect(JSON.stringify(r)).not.toMatch(/น้อง|BED5/);
  });
  it('เลื่อน ยกเลิก แจ้งไว้ก่อนไฟล์เข้า ขอกลับมาส่ง', async () => {
    const n = (c, act, o) => ({ b: C.uid(), c, at: ago(20), who: 'นิด', act, to: null, ids: [], r: 'wait', st: 'on', ...o }), to = plus(2); await put([{ code: 'K1001', so: 'SO-1', car: 'KEX', st: 'post', to_day: to }, { code: 'K1002', so: 'SO-2', car: 'KEX', st: 'post' }, { code: 'K1003', so: 'SO-3', car: 'KEX', st: 'cancel' }, { code: 'K1005', so: 'SO-5', car: 'KEX', st: 'cancel' }, { code: 'K1006', so: 'SO-6', car: 'KEX', st: 'post', to_day: TODAY, day: plus(-2) }], [],
      [n('SO-77', 'cancel'), n('SO-78', 'post', { to }), n('SO-5', 'back', { st: 'ask', r: 'ask' }), n('SO-79', 'cancel', { st: 'off' })]);
    expect((await see('SO-1', 'SO-2', 'SO-3', 'SO-5', 'SO-6', 'SO-77', 'SO-78', 'SO-79')).res.map((x) => x.o[0])).toEqual([{ so: 'SO-1', car: 'KEX', k: 'post', day: TODAY, trk: ['K1001'], to }, { so: 'SO-2', car: 'KEX', k: 'post', day: TODAY, trk: ['K1002'] }, { so: 'SO-3', car: 'KEX', k: 'off', day: TODAY, trk: ['K1003'] },
      { so: 'SO-5', car: 'KEX', k: 'off', day: TODAY, trk: ['K1005'], ask: true }, { so: 'SO-6', car: 'KEX', k: 'wait', day: TODAY, trk: ['K1006'] }, { so: 'SO-77', k: 'off', pre: true }, { so: 'SO-78', k: 'post', to, pre: true }, undefined]);
  });
  it('รถบริษัท: เวลานัดเฉพาะที่เป็นเวลาจริง · JST · ข้อมูลไม่ครบ · เลขเดียวหลายขนส่งขึ้นทุกอัน', async () => {
    const d = (t, jst) => ({ p: [{ s: { cust: 'คุณสมมติ', phones: ['080-0000001'], addr: '1 ถ.สมมติ', times: [t] }, u: { jst, beds: [], gifts: [] } }] }), v = (so, x) => ({ k: 'รถบริษัท|' + so, car: 'รถบริษัท', so, day: TODAY, d: x, hold: null });
    await put([{ code: '9001', so: '9001', car: 'รถบริษัท' }, { code: '9002', so: '9002', car: 'รถบริษัท' }, { code: 'K7001', so: '9001', car: 'KEX', day: plus(-9), st: 'done', at: ago(9 * 1440) }], [v('9001', d('10.00')), v('9002', d('โทรหา คุณสมมติ ก่อนส่ง')), v('9003', d('13.30', true)), { k: 'Best|XX-8', car: 'Best', so: 'XX-8', day: TODAY, d: null, hold: { car: 'Best', so: 'XX-8' } }]);
    const r = await see('9001', '9002', '9003', 'XX-8'); expect(r.res.map((x) => x.o.map((o) => [o.car, o.k, o.appt]))).toEqual([[['รถบริษัท', 'wait', '10.00'], ['KEX', 'done', undefined]], [['รถบริษัท', 'wait', undefined]], [['รถบริษัท', 'erp', '13.30']], [['Best', 'data', undefined]]]); expect(JSON.stringify(r)).not.toMatch(/สมมติ|080/);
  });
  it('ไม่มีชื่อ เบอร์ ที่อยู่ ของในใบ หรือคนในทีมหลุดออกไป: มีแค่ช่องที่ตั้งใจให้', async () => {
    const r = await see('9001', '9002', '9003', 'XX-8'), k = new Set(); r.res.forEach((x) => x.o.forEach((o) => Object.keys(o).forEach((i) => k.add(i)))); const OK = ['so', 'car', 'k', 'day', 'trk', 'at', 'to', 'n', 'ok', 'busy', 'why', 'ask', 'appt', 'pre']; k.forEach((i) => expect(OK).toContain(i)); expect(Object.keys(r).sort()).toEqual(['now', 'res', 'trucks']);
  });
});

describe('ตรงกับที่หน้าออเดอร์เห็น', () => {
  it('สุ่ม 700 ออเดอร์ทุกแบบ: ฐานจริง โหมดซ้อม และหน้าออเดอร์ บอกสถานะ วัน และ Tracking ตรงกันทุกใบ', async () => {
    let s = 20270104; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, pick = (a) => a[Math.floor(rnd() * a.length)], labels = [], ords = [], notes = [];
    for (let i = 0; i < 700; i++) {
      const car = pick(CARS), so = 'T' + (1000 + i), self = car === 'Business Idea' || car === 'รถบริษัท', n = pick([0, 1, 1, 1, 2, 3]);
      for (let j = 0; j < n; j++) {
        const st = pick(['wait', 'wait', 'done', 'done', 'hold', 'cancel', 'post']), day = pick([TODAY, TODAY, plus(-1), plus(-6), plus(1)]), code = self ? so : 'P' + (i * 10 + j + 10000), u = { id: self ? so + (j ? '#' + (j + 1) : '') : code, code, so: self && rnd() < 0.2 ? '' : so, car, day, st };
        if (st === 'done') { u.at = ago(pick([10, 90, 3000, 9000]) + j); if (rnd() < 0.15) u.chg = [{ s: 'BED5', q: 3 }]; } if (st === 'hold') u.why = pick(['ของหมด', 'หาของไม่เจอ', 'อื่น ๆ', '']); if (st === 'post' && rnd() < 0.8) u.to_day = pick([TODAY, plus(1), plus(5), plus(-1)]); if (st === 'wait' && rnd() < 0.2) u.open = 'โต๊ะ 1';
        if (st === 'cancel' && labels.length && rnd() < 0.5) { const w = j ? labels[labels.length - 1] : pick(labels); u.re = { l: w.id, c: w.code, st: pick(['wait', 'hold', 'done', 'cancel']) }; } labels.push(u);
      }
      if (!n || rnd() < 0.3) { const w = pick(['d', 'hold', 'jst']); ords.push({ k: car + '|' + so, car, so, day: TODAY, d: w === 'jst' ? { p: [{ s: { cust: 'ก', phones: [], addr: 'ข', times: ['09.00'] }, n: [], u: { jst: true, beds: [], gifts: [] } }] } : w === 'd' ? { cust: 'ก', phones: [], addr: 'ข', p: [{ s: { times: [] }, n: [], u: { beds: [], gifts: [] } }] } : null, hold: w === 'hold' ? { car, so, day: TODAY, items: [] } : null }); }
      if (rnd() < 0.15) { const act = pick(['cancel', 'post', 'back']); notes.push({ b: C.uid(), c: so, at: ago(30 + i), who: 'นิด', act, to: act === 'post' ? pick([plus(1), plus(4), null]) : null, ids: act === 'back' ? [] : labels.filter((u) => u.so === so).map((u) => u.id), r: 'x', st: act === 'back' ? 'ask' : 'on' }); }
    }
    const L = await put(labels, ords, notes), all = O.build({ db: C.create({ products: {}, labels: L }), ords: new Map(ords.map((x) => [x.k, x])), prints: new Map(), pdfs: [], notes, own: true, cust: true, today: TODAY }).list, by = new Map(all.map((o) => [o.so, o])), got = new Map();
    for (let i = 0; i < 700; i += 50) { await quiet(); (await see(...Array.from({ length: 50 }, (_, j) => 'T' + (1000 + i + j)))).res.forEach((x) => got.set(x.c, x.o)); }
    const cnt = {}; got.forEach((o, c) => {
      const w = by.get(c); if (!w) { expect(o.filter((x) => !x.pre), c).toEqual([]); return; } expect(o, c).toHaveLength(1); if (w.L.length && !w.use.length) return; const v = o[0], k = w.use.some((u) => u.chg) && w.live ? 'stuck' : { stop: 'stuck', hold: 'stuck', cancel: 'off' }[w.st] || w.st; cnt[v.k] = (cnt[v.k] || 0) + 1;
      expect(v.k, c + ' ' + w.st).toBe(k); expect(v.trk || [], c).toEqual(w.trk.slice().sort()); if (k === 'done') expect(v.at, c).toBe(w.at); if (k === 'post') expect(v.to || '', c).toBe(w.to || ''); if (k === 'wait') expect([v.n || 0, v.ok || 0, !!v.busy], c).toEqual(w.ok ? [w.n, w.ok, w.busy] : [0, 0, w.busy]); if (!w.need.some((n) => n.k === 'ask')) expect(v.ask, c).toBeUndefined();
      if (!w.use.some((u) => u.st === 'post')) expect(v.day, c).toBe(w.day);      // ใบที่เลื่อนมาถึงวันแล้ว บอกวันใหม่
    });
    ['wait', 'done', 'stuck', 'post', 'off', 'erp', 'data'].forEach((k) => expect(cnt[k], k).toBeGreaterThan(8));
  }, 60000);
});

describe('คำที่เซลเห็น (ord-see.js)', () => {
  const S = globalThis.OrdSee, N = globalThis.OrdTrack, NOW = '2026-12-27T13:47:00+07:00', X = { now: NOW, trucks: { KEX: '14:40', Best: '13:00' } }, T = '2026-12-27', o = (k, x) => ({ so: 'SO-1', car: 'KEX', k, day: T, trk: ['K1'], ...x }), say = (k, x) => { const s = S.say(o(k, x), X); return [s.t, s.s]; };
  it('แต่ละสถานะพูดว่าอะไร · เวลารถบอกเฉพาะคันที่ยังไม่ออก · ไม่เคยบอกว่าส่งแล้ว', () => {
    expect(say('done', { at: T + 'T03:24:00Z' })).toEqual(['แพ็กแล้ว', '10:24 น. · รถออก 14:40']); expect(say('done', { at: '2026-12-26T03:00:00Z', day: '2026-12-26' })).toEqual(['แพ็กแล้ว', '26/12 10:00 น.']); expect(say('wait')).toEqual(['รอแพ็ก', 'รถออก 14:40']); expect(say('wait', { car: 'Best' })).toEqual(['รอแพ็ก', '']);
    expect(say('wait', { busy: true })[0]).toBe('กำลังแพ็ก'); expect(say('wait', { ok: 1, n: 2 })[0]).toBe('แพ็กแล้ว 1/2 กล่อง'); expect(say('wait', { day: '2026-12-29' })[1]).toBe('ส่ง 29/12'); expect(say('wait', { car: 'รถบริษัท', appt: '10.00' })[1]).toBe('นัด 10.00');
    expect(say('stuck', { why: 'ของหมด' })).toEqual(['พักไว้', 'ของหมด คลังกำลังจัดการ']); expect(say('stuck')[1]).toBe('คลังกำลังจัดการ'); expect(say('stuck', { why: 'dup' })[1]).toMatch(/เลขซ้ำ/); expect(say('stuck', { why: 'chg' })[1]).toMatch(/ของเปลี่ยน/); expect(say('data')).toEqual(['ข้อมูลไม่ครบ', 'รอโลจิสเติมข้อมูล']);
    expect(say('post', { to: '2026-12-30' })).toEqual(['เลื่อนส่ง', 'ไป 30/12']); expect(say('post')[1]).toBe('ยังไม่รู้วัน'); expect(say('off')).toEqual(['ยกเลิก', '']); expect(say('off', { ask: true })[1]).toBe('ขอกลับมาส่ง รอคลังรับ'); expect(say('off', { pre: true })[1]).toBe('ไฟล์ยังไม่เข้า'); expect(say('erp', { appt: '09.00' })).toEqual(['อยู่ในใบงานคนรถ', 'JST · นัด 09.00']); expect(S.say(null, X).t).toBe('ไม่มีในระบบ');
    expect(read('orders/ord-see.js').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/ส่งแล้ว['" ]|จัดส่งสำเร็จ/);
  });
  it('คำตอบที่คัดลอกไป หน้าตาเดียวกับที่หน้าออเดอร์ทำให้', () => {
    const P = { PIL: { n: 'หมอน' } }, L = (c, x) => ({ id: c, code: c, so: 'SO-' + c, car: 'KEX', day: T, items: [{ s: 'PIL', q: 1 }], in_at: T + 'T01:00:00Z', ...x }), at = T + 'T03:24:00Z', labels = [L('A100', { st: 'done', at, got: { PIL: 1 } }), L('B100'), L('C100', { st: 'post', to_day: '2026-12-30' }), L('D100', { st: 'cancel' }), L('E100', { open: 'โต๊ะ 1' })];
    const w = O.build({ db: C.create({ products: P, labels }), ords: new Map(), prints: new Map(), pdfs: [], notes: [], own: true, cust: true, today: T }), A = ['A100', 'B100', 'D100', 'E100'], V = { A100: o('done', { at }), B100: o('wait'), D100: o('off'), E100: o('wait', { busy: true }) };
    const theirs = N.answer(A.map((c) => w.list.find((v) => v.so === 'SO-' + c)), { now: Date.parse(NOW), cars: [{ car: 'KEX', t: '14:40', m: 53 }], miss: ['SO-7777'] }).split('\n'), ours = S.text(A.map((c) => ({ c: 'SO-' + c, o: [{ ...V[c], so: 'SO-' + c, trk: [c] }] })).concat([{ c: 'SO-7777', o: [] }]), X).split('\n');
    expect(ours.map((l, i) => (i === 1 ? l.replace(' รถออก 14:40', '') : l))).toEqual(theirs);
  });
  it('จับเลขจากแชทได้เท่ากับหน้าออเดอร์ · วันที่ เวลา เบอร์โทร ไม่ขึ้นว่าไม่เจอ · มีของจริงก็ไม่ทิ้ง', () => {
    const t = 'ช่วยเช็ก SO-1001, xx-60001/ วันที่ 27/12/2026 เวลา 10.30 โทร 081-234-5678 (TEST0001001) #99000000010027 SO-1001 ค่ะ 12'; expect(S.codes(t)).toEqual(Array.from(new Set(C.codesIn(t))).filter((c) => c.length > 3)); expect(S.codes('')).toEqual([]); expect(S.codes('สวัสดีค่ะ')).toEqual([]);
    expect(S.clean(S.codes(t).map((c) => ({ c, o: [] }))).map((r) => r.c)).toEqual(['SO-1001', 'XX-60001', 'TEST0001001', '99000000010027']); ['01/01', '27/12/2026', '2026-12-27', '081-234-5678', '10:30', 'SO-1001', '60001'].forEach((c) => expect(S.junk(c), c).toBe(O.junk(c))); expect(S.clean([{ c: '0812345678', o: [o('wait')] }])).toHaveLength(1);
  });
  it('เลข Tracking ไปเว็บทางการของขนส่งเท่านั้น · ขนส่งอื่นไม่มีลิงก์ · สรุปยอดรวมกันเท่ากับทั้งหมด', () => {
    expect(S.web('KEX', 'K1&x=2')).toBe('https://th.kex-express.com/th/track/?track=K1%26x%3D2'); expect(new URL(S.web('Best', '990')).host).toBe('www.best-inc.co.th'); expect(S.web('Business Idea', '1') + S.web('รถบริษัท', '1')).toBe('');
    const R = ['done', 'wait', 'stuck', 'data', 'post', 'off', 'erp'].map((k) => ({ c: 'X', o: [o(k, { at: NOW })] })).concat([{ c: 'Y', o: [] }, { c: 'Z', o: [o('done'), o('wait')] }]); expect(S.sum(R).reduce((n, x) => n + x[1], 0)).toBe(10); expect(S.sum(R)[2]).toEqual(['มีปัญหา', 2]);
    expect(S.open([{ c: 'X', o: [o('done')] }, { c: 'Y', o: [o('off')] }])).toBe(false); expect(S.open([{ c: 'X', o: [o('wait')] }])).toBe(true); expect(S.open([{ c: 'X', o: [] }])).toBe(true);
  });
  it('จำเลขที่เช็กล่าสุดไว้ในเครื่อง: แค่เลขกับเวลา ไม่เกิน 20 เลข 14 วัน · ของเสียหรือของปลอมในเครื่องไม่ทำหน้าพัง', () => {
    const m = {}, s = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; let t = 1e12; const l = S.last(s, 'k', () => t); l.add(['SO-1001', 'SO-1002']); t += 1000; l.add(['SO-1002', 'SO-1003']); expect(l.list()).toEqual(['SO-1002', 'SO-1003', 'SO-1001']); expect(Object.keys(JSON.parse(m.k)[0]).sort()).toEqual(['c', 't']);
    l.add(Array.from({ length: 30 }, (_, i) => 'SO-' + (2000 + i))); expect(l.list()).toHaveLength(20); t += 15 * 864e5; expect(S.last(s, 'k', () => t).list()).toEqual([]); m.k = '{พัง'; expect(S.last(s, 'k', () => t).list()).toEqual([]); m.k = JSON.stringify([{ c: '<img src=x>', t }, { c: 'SO-1001', t }, null]); expect(S.last(s, 'k', () => t).list()).toEqual(['SO-1001']); l.wipe(); expect(JSON.parse(m.k)).toEqual([]);
  });
});

describe('หน้าเว็บ', () => {
  const html = read('orders/check.html'), js = html.slice(html.lastIndexOf('<script>')), link = read('orders/ord-link.js'), base = read('orders/ord-base.js'), see = read('orders/ord-see.js');
  it('หน้าของเซลเบา ไม่ต้องล็อกอิน ไม่โหลดข้อมูลคลัง · ไม่เข้ากูเกิล ไม่ส่งรหัสลิงก์ต่อไปเว็บขนส่ง', () => {
    expect(Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1])).toEqual(['../team-config.js', '../team-db.js', '../team-share.js', 'ord-see.js']); expect(html).toContain('content="noindex,nofollow"'); expect(html).toContain('<meta name="referrer" content="no-referrer">'); expect(html).toContain('target="_blank" rel="noopener noreferrer"'); expect(html).not.toMatch(/team-gate|scan-demo/);
    expect(js).toContain("if (!DEMO) return G.TeamShare.call('see'"); expect(js).not.toMatch(/console\.|eval\(|document\.write/);
  });
  it('id กับปุ่มมีตัวรับครบ · ทุกค่าจากฐานผ่าน esc · ข้อห้ามของไฟล์สาธารณะ', () => {
    Array.from(js.matchAll(/\$\('([\w-]+)'\)/g), (m) => m[1]).forEach((i) => expect(html, i).toContain('id="' + i + '"')); new Set(Array.from(js.matchAll(/data-a="(\w+)"/g), (m) => m[1])).forEach((a) => expect(js, a).toContain("a === '" + a + "'")); ['esc(o ? o.so : c)', 'esc(o.car)', 'esc(s.t)', 'esc(s.s)', 'esc(u)', 'esc(t)', 'esc(o.so)'].forEach((x) => expect(js, x).toContain(x));
    for (const t of [js, link, see]) { expect(t).not.toMatch(/\?\.[a-zA-Z[(]/); expect(t).not.toMatch(/\?\?/); expect(t).not.toMatch(/\b(alert|confirm|prompt)\(/); }
  });
  it('ปุ่มบนหน้าออเดอร์: คนในทีมกับโลจิสที่ติดตามออเดอร์ได้ · เปิด เปลี่ยน ปิด ขึ้นให้หัวหน้าคนเดียว · เปลี่ยนกับปิดต้องกดสองครั้ง', () => {
    expect(base).toContain("link: own ? staff : has('stat')"); expect(link.match(/A\.head/g)).toHaveLength(2); ['lknew', 'lkoff'].forEach((a) => expect(link).toContain(a + ': (d, b) => A.sure(b,')); const k = globalThis.OrdLink, u = k.url('a'.repeat(32), 'https://x.test/app/team/orders/?a=1#find=SO-1'); expect(u).toBe('https://x.test/app/team/orders/check.html#k=' + 'a'.repeat(32)); expect(k.url('b', 'http://localhost/team/orders/?team=demo#x')).toBe('http://localhost/team/orders/check.html?team=demo#k=b'); expect(k.note(u)).toContain(u);
    const page = read('orders/index.html'); expect(page).toContain('<script src="ord-link.js"></script>'); expect(read('orders/ord-app.js')).toContain("$('o-link').hidden = $('o-link2').hidden = !Lk.can"); expect(read('team-share.js')).toContain("see: 'scan_see'");
  });
});
