/**
 * พาสปอร์ตทักษะ (public/team/skill/) — ตัวคิดแต้ม / ระดับ (skill.js) + ที่เก็บใน team_kv + ลิงก์ของน้อง (team_share_skill)
 * โหมดซ้อม (TeamDB.mem) กับ SQL จริงบน PGlite ต้องทำตามกฎเดียวกัน · ข้อมูลสมมติทั้งหมด ไม่ใช่รายชื่อจริง
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg } from './team-pg.js';

const pub = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const win = { crypto: globalThis.crypto };
new Function('window', pub('team/team-db.js'))(win);
new Function('window', pub('team/skill/skill.js'))(win);
const { TeamDB: T, TeamSkill: K } = win;

const PEOPLE = [{ name: 'สมชาย ทดสอบ', nick: 'ชาย' }, { name: 'สมหญิง ทดสอบ', nick: 'หญิง' }, { name: 'นายมานะ ทดสอบ' }];
const [A, B, C] = PEOPLE.map((p) => p.name);
const cfg0 = K.cfgOf(null);
let at = 0;
const e = (o) => ({ id: 'e' + ++at, d: '2026-12-10', at, pts: 0, by: 'หัวหน้า', ...o });

describe('ตั้งค่า (cfgOf)', () => {
  it('ยังไม่มีก้อน = ค่าที่หัวหน้าตกลงไว้: 8 ทักษะ · น้ำ ขนม ข้าว · แต้ม 5/10/20/30', () => {
    expect(cfg0.skills.map((s) => s.name)).toEqual(['หยิบ', 'แพ็คชิ้นใหญ่', 'แพ็คชิ้นเล็ก', 'สแกน QC ชิ้นเล็ก', 'สแกน QC ชิ้นใหญ่', 'คีย์ระบบ', 'เช็คงานระบบ', 'ปริ้นใบหยิบ']);
    expect(cfg0.skills.every((s) => s.on && s.checks.length >= 3)).toBe(true);
    expect(cfg0.rewards.map((r) => [r.name, r.cost])).toEqual([['น้ำ 1 ขวด', 10], ['ขนม 1 ห่อ', 15], ['เลี้ยงข้าว 1 มื้อ', 60]]);
    expect(cfg0.pts).toEqual({ lv: [0, 5, 10, 20, 30], teach: 15 });
    expect(cfg0.goal).toEqual({ n: 30, prize: 'เลี้ยงข้าวทั้งทีม 1 มื้อ' });
  });
  it('ช่องเสียใช้ค่าเริ่มต้นของช่องนั้น · id ซ้ำ / ชื่อว่าง ทิ้ง · เช็กลิสต์ว่างได้ข้อกลาง', () => {
    const c = K.cfgOf({
      skills: [{ id: 'pick', name: 'หยิบของ', checks: [] }, { id: 'pick', name: 'ซ้ำ' }, { id: '1bad', name: 'x' }, { id: 'fork', name: '', checks: ['a'] },
        { id: 'load', name: 'ขึ้นรถ', checks: ['เรียงตามคิว'], on: false }],
      pts: { lv: [9, 6, 'x', -1, 40], teach: 1000 },
      rewards: [{ id: 'w', name: 'น้ำ', cost: 0 }, { id: 'c', name: 'กาแฟ', cost: 25 }],
      goal: { n: 0 }, hide: ['สมหญิง ทดสอบ', 3],
    });
    expect(c.skills).toEqual([{ id: 'pick', name: 'หยิบของ', checks: ['ทำให้ดูได้ถูกต้อง'], on: true }, { id: 'load', name: 'ขึ้นรถ', checks: ['เรียงตามคิว'], on: false }]);
    expect(c.pts).toEqual({ lv: [0, 6, 10, 20, 40], teach: 15 });
    expect(c.rewards).toEqual([{ id: 'c', name: 'กาแฟ', cost: 25, on: true, baht: 0, lim: 0 }]);
    expect(c.goal).toEqual({ n: 0, prize: '' });
    expect(c.hide).toEqual(['สมหญิง ทดสอบ']);
    expect(K.onSkills(c).map((s) => s.id)).toEqual(['pick']);
  });
});

describe('ระดับ แต้ม เป้าทีม (build)', () => {
  const list = [
    e({ t: 'base', p: A, s: 'pick', lv: 4 }),
    e({ t: 'stamp', p: B, s: 'pick', lv: 1, pts: 5 }),
    e({ t: 'stamp', p: B, s: 'pick', lv: 2, pts: 10, m: A }),
    e({ t: 'teach', p: A, s: 'pick', lv: 2, pts: 15, ref: 'e3' }),
    e({ t: 'bonus', p: C, why: 'แจ้งเกือบเกิดเหตุ', pts: 5 }),
    e({ t: 'redeem', p: A, s: 'water', why: 'น้ำ 1 ขวด', pts: -10 }),
    e({ t: 'stamp', p: C, s: 'key', lv: 1, pts: 5, void: { by: 'หัวหน้า', at: 1, why: 'กดผิดคน' } }),
    e({ t: 'stamp', p: C, s: 'pick', lv: 1, pts: 5, d: '2026-11-30' }),
  ];
  const st = K.build(cfg0, list, PEOPLE, '2026-12-12');
  it('ระดับล่าสุดต่อทักษะ · ตั้งต้นไม่ได้แต้ม · ยกเลิกแล้วไม่นับ', () => {
    expect(st.lv(A, 'pick')).toBe(4);
    expect(st.lv(B, 'pick')).toBe(2);
    expect(st.lv(C, 'key')).toBe(0);
    expect(st.people.map((p) => [p.short, p.pts, p.earned, p.stamps, p.month])).toEqual([
      ['ชาย', 5, 15, 0, 0], ['หญิง', 15, 15, 2, 2], ['มานะ', 10, 10, 1, 0],
    ]);
  });
  it('เป้าทีม = แสตมป์ของเดือนนี้ (ไม่นับตั้งต้น / ยกเลิก / เดือนก่อน)', () => {
    expect(st.goal).toEqual({ n: 30, got: 2, prize: 'เลี้ยงข้าวทั้งทีม 1 มื้อ', month: '2026-12', done: false });
  });
  it('คนที่ซ่อนไม่ขึ้นตาราง แต่สมุดแต้มยังอยู่', () => {
    const s2 = K.build({ ...cfg0, hide: [B] }, list, PEOPLE, '2026-12-12');
    expect(s2.people.map((p) => p.name)).toEqual([A, C]);
    expect(s2.pts(B)).toBe(15);
  });

  it('ทดสอบผ่าน: ต้องติ๊กครบ · ขึ้นทีละระดับ · พี่เลี้ยงต้องระดับ 3 ขึ้นไป ได้ +15', () => {
    expect(() => K.checkStamp(cfg0, st, B, 'pick', {})).toThrow('ติ๊กเช็กลิสต์ให้ครบทุกข้อก่อน');
    expect(K.checkStamp(cfg0, st, B, 'pick', { ticks: true, m: A })).toEqual([
      { t: 'stamp', p: B, s: 'pick', lv: 3, pts: 20, m: A }, { t: 'teach', p: A, s: 'pick', lv: 3, pts: 15 }]);
    expect(() => K.checkStamp(cfg0, st, A, 'pick', { ticks: true })).toThrow('ได้ระดับ 4 หยิบ แล้ว');
    expect(() => K.checkStamp(cfg0, st, C, 'pick', { ticks: true, m: B })).toThrow('ยังไม่ถึงระดับ 3');
    expect(() => K.checkStamp(cfg0, st, C, 'pick', { ticks: true, m: C })).toThrow('พี่เลี้ยงต้องเป็นคนอื่น');
    expect(() => K.checkStamp(cfg0, st, 'คนนอก', 'pick', { ticks: true })).toThrow('ไม่พบ คนนอก');
    expect(() => K.checkStamp(cfg0, st, C, 'fork', { ticks: true })).toThrow('ไม่พบทักษะนี้');
  });
  it('แลกของ: แต้มไม่พอบอกว่าขาดเท่าไร · ตั้งต้น / แต้มพิเศษ ตรวจค่า', () => {
    expect(() => K.checkRedeem(cfg0, st, B, 'meal')).toThrow('หญิง มี 15 แต้ม — ยังขาดอีก 45 แต้ม');
    expect(K.checkRedeem(cfg0, st, B, 'snack')).toEqual([{ t: 'redeem', p: B, s: 'snack', why: 'ขนม 1 ห่อ', pts: -15, baht: 20 }]);
    expect(() => K.checkBase(cfg0, st, A, 'pick', 4)).toThrow('อยู่ระดับ 4 อยู่แล้ว');
    expect(() => K.checkBase(cfg0, st, A, 'pick', 5)).toThrow('ระดับต้องเป็น 0–4');
    expect(() => K.checkBonus(cfg0, st, C, ' ', 5)).toThrow('บอกว่าให้แต้มเพราะอะไร');
    expect(() => K.checkBonus(cfg0, st, C, 'ไอเดีย', 500)).toThrow('1–200');
  });
  it('ยกเลิก: แสตมป์พาแต้มพี่เลี้ยงไปด้วย · มีระดับสูงกว่าตามมา / แต้มจะติดลบ = ไม่ได้', () => {
    const noSpend = K.build(cfg0, list.filter((x) => x.t !== 'redeem'), PEOPLE, '2026-12-12');
    expect(K.checkVoid(cfg0, noSpend, 'e3')).toEqual(['e3', 'e4']);
    expect(() => K.checkVoid(cfg0, st, 'e3')).toThrow('แต้มของ สมชาย ทดสอบ จะติดลบ');
    expect(() => K.checkVoid(cfg0, st, 'e2')).toThrow('ตามมาแล้ว — ยกเลิกอันล่าสุดก่อน');
    expect(() => K.checkVoid(cfg0, st, 'e4')).toThrow('ยกเลิกที่แสตมป์ของน้อง');
    expect(() => K.checkVoid(cfg0, st, 'e7')).toThrow('ยกเลิกไปแล้ว');
    const spent = K.build(cfg0, list.concat(e({ t: 'redeem', p: B, s: 'snack', why: 'ขนม 1 ห่อ', pts: -15 })), PEOPLE, '2026-12-12');
    expect(() => K.checkVoid(cfg0, spent, 'e3')).toThrow('จะติดลบ (แลกของไปแล้ว)');
  });
  it('7 วันข้างหน้า: นับเฉพาะคนที่มาทำงานและระดับ 3 ขึ้นไป · ทักษะถัดไป + พี่เลี้ยง', () => {
    const cov = K.coverage(cfg0, st, [{ date: '2026-12-13', shifts: [{ id: 'morning', name: 'กะเช้า', people: [A, B, 'OS ทดสอบ'] }, { id: 'evening', name: 'กะบ่าย', people: [C] }] }]);
    expect(cov.map((r) => [r.id, r.n.pick, r.n.key, r.staff, r.who.pick])).toEqual([['morning', 1, 0, 2, [A]], ['evening', 0, 0, 1, []]]);
    // หญิงเรียนหยิบค้างอยู่ระดับ 2 → ต่อหยิบให้จบก่อน พี่เลี้ยง = ชาย (ระดับ 4) · มานะยังไม่เคยอะไร (ระดับ 1 ถูกยกเลิก) → ทักษะแรก
    expect(K.nextOf(cfg0, st, B)).toMatchObject({ lv: 2, next: 3, pts: 20, mentors: ['ชาย'] });
    expect(K.nextOf(cfg0, st, B).skill.id).toBe('pick');
    expect(K.nextOf(cfg0, K.build(cfg0, [e({ t: 'base', p: C, s: 'packS', lv: 1 }), e({ t: 'base', p: C, s: 'key', lv: 2 })], PEOPLE, '2026-12-12'), C).skill.id).toBe('key');
    expect(K.nextOf(cfg0, K.build(cfg0, [], PEOPLE, '2026-12-12'), C)).toMatchObject({ lv: 0, next: 1, pts: 5 });
    expect(K.nextOf(cfg0, K.build(cfg0, [], PEOPLE, '2026-12-12'), C).skill.id).toBe('pick');
    expect(K.nextOf(cfg0, K.build(cfg0, [e({ t: 'base', p: A, s: 'pick', lv: 4 })], PEOPLE, '2026-12-12'), B).mentors).toEqual(['ชาย']);
    expect(K.nextReward(cfg0, 12)).toMatchObject({ id: 'snack' });
    expect(K.nextReward(cfg0, 99)).toBe(null);
  });
});

/* ── ที่เก็บ: โหมดซ้อม กับ SQL ── */
const HEAD = '00000000-0000-0000-0000-000000000001', LEAD = '00000000-0000-0000-0000-000000000002';
let pg;
beforeAll(async () => {
  pg = await teamPg([[HEAD, 'head@team.test'], [LEAD, 'lead@team.test']]);
  await pg.as(HEAD); await pg.q("select public.team_claim_first_head('หัวหน้า')");
  await pg.as(LEAD); await pg.q("select public.team_request('หัวหน้ากะ')");
  await pg.as(HEAD); await pg.q('select public.team_approve($1, $2)', [LEAD, 'lead']);
}, 60000);

/** TeamDB ส่วนที่พาสปอร์ตใช้ คุยกับ PGlite ตรง ๆ ในฐานะ uid */
function pgDb(uid) {
  const run = async (sql, args) => { await pg.as(uid); try { return await pg.q(sql, args); } catch (x) { throw new Error(T.thai(x)); } };
  return {
    kvGet: (keys) => run('select * from public.team_kv where k = any($1::text[]) order by k', [keys]),
    kvSave: async (items, by) => (await run('select public.kv_save($1::jsonb, $2) r', [JSON.stringify(items), by || '']))[0].r,
    shareSet: async (kind, tok) => { await run('select public.team_set_share($1, $2)', [kind, tok]); },
    shareState: async () => (await run('select public.team_share_state() r'))[0].r,
  };
}
/** โหมดซ้อม: หัวหน้า + หัวหน้ากะ ล็อกอินสลับกันในเครื่องเดียว */
async function memDbs() {
  const box = new Map(), ls = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const m = T.mem(ls);
  await m.signUp('h@t.test', 'pass123'); await m.claimHead('หัวหน้า');
  await m.signUp('l@t.test', 'pass123'); await m.request('หัวหน้ากะ');
  await m.signIn('h@t.test', 'pass123');
  await m.approve((await m.requests())[0].user_id, 'lead');
  const as = (email) => new Proxy(m, { get: (o, k) => (typeof o[k] === 'function' ? async (...a) => { await o.signIn(email, 'pass123'); return o[k](...a); } : o[k]) });
  return { head: as('h@t.test'), lead: as('l@t.test'), m };
}

/** เรื่องเดียวกันทุกขั้น → บันทึกผล (ไม่เอา id / เวลา / rev ตัวจริงมาเทียบ) */
async function story(head, lead, setRoster, share) {
  const out = [];
  const step = async (label, fn) => { try { out.push([label, await fn()]); } catch (x) { out.push([label, 'ERR ' + x.message]); } };
  const now = new Date(2026, 11, 12, 9, 0);
  const S = K.store(head, 'หัวหน้า'), L = K.store(lead, 'หัวหน้ากะ');
  await setRoster({ employees: [...PEOPLE, { name: 'ลาออกแล้ว', salary: 1, dayOff: 2 }] });
  const view = async () => { const d = await S.load(now); return { d, st: K.build(d.cfg, d.list, PEOPLE, '2026-12-12') }; };

  await step('หัวหน้ากะให้แสตมป์', async () => { const { d, st } = await view(); return L.add(K.checkStamp(d.cfg, st, B, 'pick', { ticks: true }), now); });
  await step('หัวหน้ากะแก้ตั้งค่า', () => L.saveCfg({ goal: { n: 5 } }, 0));
  await step('หัวหน้ากะยังบันทึกตารางกะได้', async () => (await lead.kvSave([{ k: 'roster/kpiData/_', v: { x: 1 }, base: 0 }])).revs ? 'ok' : 'x');
  await step('ตั้งต้น ชาย หยิบ 4', async () => { const { d, st } = await view(); return (await S.add(K.checkBase(d.cfg, st, A, 'pick', 4), now)).map((x) => [x.t, x.p, x.lv, x.pts]); });
  await step('หญิงผ่านหยิบ 1 พี่เลี้ยงชาย', async () => { const { d, st } = await view(); return (await S.add(K.checkStamp(d.cfg, st, B, 'pick', { ticks: true, m: A }), now)).map((x) => [x.t, x.p, x.lv, x.pts, x.m || '', x.ref ? 'ref' : '']); });
  await step('มานะแต้มพิเศษ', async () => { const { d, st } = await view(); return (await S.add(K.checkBonus(d.cfg, st, C, 'แจ้งเกือบเกิดเหตุ', 5), now)).length; });
  await step('แต้ม', async () => (await view()).st.people.map((p) => [p.short, p.pts, p.lv.pick]));
  await step('ยกเลิกแสตมป์หญิง', async () => { const { d, st } = await view(); const id = st.list.find((x) => x.t === 'stamp').id; await S.voidIt(st, K.checkVoid(d.cfg, st, id), 'กดผิด'); return 'ok'; });
  await step('ยกเลิกไม่บอกเหตุผล', async () => { const { st } = await view(); await S.voidIt(st, [st.list[0].id], ' '); });
  await step('แต้มหลังยกเลิก', async () => (await view()).st.people.map((p) => [p.short, p.pts, p.lv.pick]));
  await step('มานะแลกน้ำ แต้มไม่พอ', async () => { const { d, st } = await view(); return S.add(K.checkRedeem(d.cfg, st, C, 'water'), now); });
  await step('ชายได้แต้มไอเดียแล้วแลกน้ำ', async () => {
    let { d, st } = await view(); await S.add(K.checkBonus(d.cfg, st, A, 'ไอเดียปรับปรุงงาน', 20), now);
    ({ d, st } = await view()); return (await S.add(K.checkRedeem(d.cfg, st, A, 'water'), now)).map((x) => [x.t, x.why, x.pts]);
  });
  await step('แต้มสุดท้าย', async () => (await view()).st.people.map((p) => [p.short, p.pts, p.earned]));
  await step('ตั้งค่าครั้งแรก', async () => typeof (await S.saveCfg({ goal: { n: 12, prize: 'ข้าวมันไก่' } }, 0)));
  await step('ตั้งค่าทับ rev เก่า', () => S.saveCfg({ goal: { n: 1 } }, 0));
  await step('ตั้งค่าที่อ่านได้', async () => (await view()).d.cfg.goal);
  await step('ลิงก์น้อง: ยังไม่ตั้ง', () => share('x'));
  await step('หัวหน้ากะตั้งรหัสลิงก์น้อง', () => lead.shareSet('skill', 'น้องดูได้นะ1'));
  await step('ตั้งรหัสสั้น', () => head.shareSet('skill', 'abc'));
  await step('ตั้งรหัสลิงก์น้อง', () => head.shareSet('skill', 'น้องดูได้นะ1'));
  await step('รหัส HR ซ้ำกับลิงก์น้อง', () => head.shareSet('hr', 'น้องดูได้นะ1'));
  await step('รหัสผิด', () => share('ผิด'));
  await step('น้องเปิดลิงก์', async () => {
    const r = await share(' น้องดูได้นะ1 ');
    const log = Object.values(r.log).map((x) => [x.t, x.p, x.lv ?? null, x.pts, 'by' in x, 'void' in x]).sort();
    return { app: r.app, at: r.at > 0, people: r.people, goal: r.cfg.goal, log };
  });
  await step('สถานะลิงก์', async () => { const s = await head.shareState(); return s.skill && { by: s.skill.by, used: !!s.skill.used }; });
  return out;
}

describe('ที่เก็บ + ลิงก์น้อง — โหมดซ้อมกับ SQL ได้ผลเท่ากัน', () => {
  let memOut, pgOut;
  beforeAll(async () => {
    const { head, lead, m } = await memDbs();
    memOut = await story(head, lead,
      (d) => head.kvSave([{ k: 'roster/employees', v: d.employees, base: 0 }]),
      async (tok) => m.skillShare(tok));
    pgOut = await story(pgDb(HEAD), pgDb(LEAD),
      async (d) => { await pg.as('owner'); await pg.q("insert into public.team_kv (k, v, rev) values ('roster/employees', $1::jsonb, nextval('public.team_rev'))", [JSON.stringify(d.employees)]); },
      async (tok) => { await pg.as('anon'); try { return (await pg.q('select public.team_share_skill($1) r', [tok]))[0].r; } catch (x) { throw new Error(T.thai(x)); } });
  }, 60000);

  it('ผลทุกขั้นตรงกัน', () => { expect(memOut).toEqual(pgOut); });
  it('หัวหน้ากะ / คนดู บันทึกพาสปอร์ตไม่ได้ แต่ยังบันทึกตารางกะได้', () => {
    const r = Object.fromEntries(pgOut);
    expect(r['หัวหน้ากะให้แสตมป์']).toBe('ERR เฉพาะหัวหน้าบันทึกพาสปอร์ตทักษะได้');
    expect(r['หัวหน้ากะแก้ตั้งค่า']).toBe('ERR เฉพาะหัวหน้าบันทึกพาสปอร์ตทักษะได้');
    expect(r['หัวหน้ากะยังบันทึกตารางกะได้']).toBe('ok');
  });
  it('แสตมป์ + แต้มพี่เลี้ยงลงพร้อมกัน · ยกเลิกแล้วหายทั้งคู่ · แลกของหักแต้ม', () => {
    const r = Object.fromEntries(pgOut);
    expect(r['หญิงผ่านหยิบ 1 พี่เลี้ยงชาย']).toEqual([['stamp', B, 1, 5, A, ''], ['teach', A, 1, 15, '', 'ref']]);
    expect(r['แต้ม']).toEqual([['ชาย', 15, 4], ['หญิง', 5, 1], ['มานะ', 5, 0]]);
    expect(r['ยกเลิกแสตมป์หญิง']).toBe('ok');
    expect(r['ยกเลิกไม่บอกเหตุผล']).toBe('ERR บอกเหตุผลที่ยกเลิก');
    expect(r['แต้มหลังยกเลิก']).toEqual([['ชาย', 0, 4], ['หญิง', 0, 0], ['มานะ', 5, 0]]);
    expect(r['มานะแลกน้ำ แต้มไม่พอ']).toBe('ERR มานะ มี 5 แต้ม — ยังขาดอีก 5 แต้ม');
    expect(r['ชายได้แต้มไอเดียแล้วแลกน้ำ']).toEqual([['redeem', 'น้ำ 1 ขวด', -10]]);
    expect(r['แต้มสุดท้าย']).toEqual([['ชาย', 10, 20], ['หญิง', 0, 0], ['มานะ', 5, 5]]);
  });
  it('ตั้งค่า: มีคนแก้ไปก่อน = ไม่ทับ', () => {
    const r = Object.fromEntries(pgOut);
    expect(r['ตั้งค่าทับ rev เก่า']).toBe('ERR มีคนแก้ตั้งค่าไปก่อนแล้ว — กดโหลดใหม่แล้วแก้อีกครั้ง');
    expect(r['ตั้งค่าที่อ่านได้']).toEqual({ n: 12, prize: 'ข้าวมันไก่' });
  });
  it('ลิงก์น้อง: เฉพาะหัวหน้าตั้งรหัส · เห็นแค่ชื่อ / ชื่อเล่น · ไม่มีว่าใครกดให้ · ไม่มีรายการที่ยกเลิก', () => {
    const r = Object.fromEntries(pgOut);
    expect(r['ลิงก์น้อง: ยังไม่ตั้ง']).toBe('ERR ยังไม่ได้เปิดลิงก์พาสปอร์ตทักษะ — หัวหน้าตั้งรหัสในแอปทีม');
    expect(r['หัวหน้ากะตั้งรหัสลิงก์น้อง']).toBe('ERR เฉพาะหัวหน้า');
    expect(r['ตั้งรหัสสั้น']).toBe('ERR รหัสต้องยาวอย่างน้อย 8 ตัว');
    expect(r['รหัส HR ซ้ำกับลิงก์น้อง']).toBe('ERR รหัสลิงก์น้องต้องไม่ซ้ำกับรหัสหน้าอื่น');
    expect(r['รหัสผิด']).toBe('ERR รหัสไม่ถูกต้อง');
    const v = r['น้องเปิดลิงก์'];
    expect(v.people).toEqual([{ name: A, nick: 'ชาย' }, { name: B, nick: 'หญิง' }, { name: C }, { name: 'ลาออกแล้ว' }]);
    expect(v.goal).toEqual({ n: 12, prize: 'ข้าวมันไก่' });
    expect(v.log).toEqual([['base', A, 4, 0, false, false], ['bonus', C, null, 5, false, false], ['bonus', A, null, 20, false, false],
      ['redeem', A, null, -10, false, false]]);
    expect(r['สถานะลิงก์']).toEqual({ by: 'หัวหน้า', used: true });
  });
  it('ใครเรียกฟังก์ชันลิงก์น้องได้: คนนอก (anon) ได้ · ตั้งรหัสต้องล็อกอิน', async () => {
    await pg.as('anon');
    expect(await pg.err("select public.team_set_share('skill', 'abcdefgh1')")).toMatch(/permission denied/);
  });
});
