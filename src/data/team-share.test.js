/**
 * supabase/team.sql — หน้าดูของ HR และ Logis บนแอปทีม (team_share_hr / team_share_logis)
 *
 * ต้องคัดข้อมูลเหมือน apps-script/roster-api.gs ทุกข้อ: เอาข้อมูลชุดเดียวกันใส่ทั้งสองที่
 * (ชีตปลอม กับก้อนใน team_kv ที่ team-sync.js แบ่ง) แล้วผลต้องเท่ากัน
 * ข้อมูลสมมติทั้งหมด — ไม่ใช่รายชื่อจริง
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg } from './team-pg.js';

const pub = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const win = {};
new Function('window', pub('team/roster/roster-sync.js'))(win);
new Function('window', pub('team/team-sync.js'))(win);
const TeamSync = win.TeamSync;

const GS = fs.readFileSync(path.resolve(__dirname, '../../apps-script/roster-api.gs'), 'utf8');
/** apps-script/roster-api.gs ตัวจริงกับชีตปลอม (แบบเดียวกับ roster-api.test.js) */
function gs(data, body) {
  const text = 'j' + JSON.stringify(data);
  const props = data ? { rev: '3', at: '1000', by: 'x', col: '1', chunks: '1' } : {};
  const sheet = { getRange: () => ({ getValues: () => [[text]] }) };
  const env = {
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => props }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }) },
    LockService: {},
  };
  const src = GS.replace("var VIEW_TOKEN = '';", "var VIEW_TOKEN = 'logis-pass';")
    .replace("var ROSTER_TOKEN = '';", "var ROSTER_TOKEN = 'full-pass';")
    .replace("var HR_TOKEN = '';", "var HR_TOKEN = 'hr-pass-1';");
  const api = new Function(...Object.keys(env), src + '\nreturn { doPost: doPost };')(...Object.values(env));
  return api.doPost({ postData: { contents: JSON.stringify(body) } });
}

const now = Date.now();
const LOG = {
  a: { kind: 'order', date: '2026-11-29', order: 'CR-1', reason: 'split', logis: true, open: true, by: 'กัน', secret: 'x',
    items: [{ product: 'หมอน', qty: 2 }, { sku: 'LEG0000000032' }] },
  b: { kind: 'order', date: '2026-12-01', order: 'CR-2', open: false, result: 'shipped', closedAt: now - 3600000, product: 'ผ้าหุ้ม', sku: 'LEG0000000032' },
  c: { kind: 'order', date: '2026-11-20', order: 'CR-3', open: false, result: 'shipped', closedAt: now - 5 * 86400000 },
  d: { kind: 'handover', date: '2026-12-02', text: 'คนไม่พอ', open: true },
  e: { kind: 'order', order: 'CR-5', open: 1 },
};
const FULL = {
  employees: [
    { name: 'สมชาย ทดสอบ', nick: 'ชาย', group: 'A', dayOff: 0, salary: 1, changes: [{ from: '2026-12-13', group: 'B', note: 'x' }, { from: 5 }, null] },
    { name: 'สมหญิง ทดสอบ', nick: 'หญิง', group: 'B', dayOff: 6, nick2: null },
    { nick: 'ไม่มีชื่อ' },
  ],
  outsource: [{ name: 'OS ทดสอบ', nick: 'โอ', group: 'A', dayOff: 3, phone: '08x' }],
  periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning', secret: 1 }, { id: 'p2', start: '2026-11-29', end: '2026-12-12', groupA: 'evening' }],
  holidays: [{ date: '2026-12-05', name: 'วันพ่อ', x: 1 }],
  extraPro: [{ date: '2026-11-20' }],
  overrides: { '2026-11-16|สมชาย ทดสอบ': 'SL', '2026-11-17|คนที่ลาออกแล้ว': 'PL', '2026-12-01|OS ทดสอบ': 'H', '|สมชาย ทดสอบ': 'X' },
  late: { '2026-11-18|สมหญิง ทดสอบ': 15, '2026-11-18|คนที่ลาออกแล้ว': 5 },
  ot: { '2026-11-19|OS ทดสอบ': 2 },
  kpiData: { 'สมชาย ทดสอบ': { '2026-11': { pickRate: 30 } } },
  minStaff: { morning: 6 },
  osExtra: {
    '2026-11-16|morning': { req: 2 }, '2026-11-16|evening': { req: 3, got: 2, note: 'x' }, bad: { req: 1 }, '2026-11-17|morning': { req: '4' },
    '2026-11-20|evening': { got: 4, gotBy: 'นี', ot: [{ n: 3, h: 2 }, { n: 1, h: 1.5, x: 1 }, { n: 0, h: 2 }, { n: '2', h: 1 }],
      otNote: 'บัตร 101-104', otBy: 'นี', otAt: 1, otWho: { 'สมชาย ทดสอบ': 'นี' } },
    '2026-11-21|morning': { ot: [{ n: 2, h: 3 }, { name: 'เสริมทดสอบ', n: 1, h: 2.5 }] },   // แถวใส่ชื่อ (สมุดกะรุ่นใหม่)
    '2026-11-22|morning': { otWho: { 'สมชาย ทดสอบ': 'นี' } },
    '2026-11-23|evening': { otNote: 'ย'.repeat(150) },
  },
  shiftLog: LOG,
  shiftDefs: [
    { from: '2026-11-15', note: 'x', shifts: {
      morning: { name: 'กะเช้า', start: '07:00', end: '16:00', secret: 1 },
      evening: { name: 'กะบ่าย', start: '16:00', end: '24:00', ack: true, last: { start: '10:00', end: '19:00', skipOff: 6, x: 1 } } } },
    null, { from: 5 }, { from: '2026-12-13', shifts: { morning: { name: 'เช้า' } } },
  ],
};

const HEAD = '00000000-0000-0000-0000-000000000001', LEAD = '00000000-0000-0000-0000-000000000002';
let pg;
/** ใส่ข้อมูลชุดนี้เป็นก้อนแบบที่ team-sync.js บันทึก */
async function put(data, extra = {}) {
  await pg.as('owner');
  await pg.q("delete from public.team_kv where k like 'roster/%'");
  const b = { ...TeamSync.split(data || {}), ...extra };
  for (const [k, v] of Object.entries(b)) await pg.q("insert into public.team_kv (k, v, rev) values ($1, $2::jsonb, nextval('public.team_rev'))", [k, JSON.stringify(v)]);
}
async function hr(token) { await pg.as('anon'); return (await pg.q('select public.team_share_hr($1) r', [token]))[0].r; }
async function logis(token) { await pg.as('anon'); return (await pg.q('select public.team_share_logis($1) r', [token]))[0].r; }
const byId = (items) => [...items].sort((x, y) => x.id.localeCompare(y.id));

beforeAll(async () => {
  pg = await teamPg([[HEAD, 'head@team.test'], [LEAD, 'lead@team.test']]);
  await pg.as(HEAD); await pg.q("select public.team_claim_first_head('หัวหน้า')");
  await pg.as(LEAD); await pg.q("select public.team_request('หัวหน้ากะ')");
  await pg.as(HEAD); await pg.q('select public.team_approve($1, $2)', [LEAD, 'lead']);
}, 60000);

describe('รหัสหน้า HR / Logis', () => {
  it('ยังไม่ตั้ง = ปิดอยู่ แม้ส่งรหัสว่างมา', async () => {
    await pg.as('anon');
    expect(await pg.err('select public.team_share_hr($1)', [''])).toMatch(/ยังไม่ได้เปิดหน้า HR/);
    expect(await pg.err('select public.team_share_logis($1)', [''])).toMatch(/ยังไม่ได้เปิดหน้าดูของ Logis/);
  });

  it('ตั้งได้เฉพาะหัวหน้า · ยาว 8 ตัวขึ้นไป · สองหน้าห้ามรหัสเดียวกัน', async () => {
    await pg.as('anon');
    expect(await pg.err("select public.team_set_share('hr', 'hr-pass-1')")).toMatch(/permission denied/);
    await pg.as(LEAD);
    expect(await pg.err("select public.team_set_share('hr', 'hr-pass-1')")).toMatch(/เฉพาะหัวหน้า/);
    await pg.as(HEAD);
    expect(await pg.err("select public.team_set_share('hr', 'short')")).toMatch(/8 ตัว/);
    expect(await pg.err("select public.team_set_share('boss', 'hr-pass-1')")).toMatch(/ไม่รู้จัก/);
    await pg.q("select public.team_set_share('hr', 'hr-pass-1')");
    expect(await pg.err("select public.team_set_share('logis', ' hr-pass-1 ')")).toMatch(/ไม่ซ้ำ/);
    await pg.q("select public.team_set_share('logis', 'logis-pass')");
    const st = (await pg.q('select public.team_share_state() s'))[0].s;
    expect(st.hr.by).toBe('หัวหน้า');
    expect(st.logis).toBeTruthy();
    await pg.as(LEAD);
    expect(await pg.err('select public.team_share_state()')).toMatch(/เฉพาะหัวหน้า/);
  });

  it('เก็บแค่ sha256 · ไม่มีใครอ่านตารางรหัสได้ แม้เป็นหัวหน้า', async () => {
    await pg.as('owner');
    const rows = await pg.q('select hash from public.team_share');
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.hash))).toBe(true);
    for (const who of [HEAD, 'anon']) {
      await pg.as(who);
      expect(await pg.err('select * from public.team_share')).toMatch(/permission denied/);
    }
  });

  it('รหัสผิด / รหัสของอีกหน้า = เปิดไม่ได้ · ตัวช่วยภายในเรียกตรงไม่ได้', async () => {
    await put(FULL);
    await pg.as('anon');
    expect(await pg.err('select public.team_share_hr($1)', ['nope-nope'])).toMatch(/รหัส HR ไม่ถูกต้อง/);
    expect(await pg.err('select public.team_share_hr($1)', ['logis-pass'])).toMatch(/รหัส HR ไม่ถูกต้อง/);
    expect(await pg.err('select public.team_share_logis($1)', ['hr-pass-1'])).toMatch(/รหัสดูไม่ถูกต้อง/);
    for (const f of ["team_roster_map('shiftLog')", "team_roster_list('employees')", "team_hash('x')"]) {
      expect(await pg.err(`select public.${f}`)).toMatch(/permission denied/);
    }
    await pg.as(LEAD);
    expect(await pg.err("select public.team_roster_map('kpiData')")).toMatch(/permission denied/);
  });
});

describe('คัดข้อมูลเหมือนสคริปต์ชีตเดิมทุกช่อง', () => {
  it('HR: ตารางกะ วันลา OS เสริม — ไม่มี KPI สมุดกะ คนขั้นต่ำ หรือคนที่ลาออก', async () => {
    await put(FULL);
    const r = await hr('hr-pass-1');
    const g = gs(FULL, { op: 'hr', token: 'hr-pass-1' });
    expect(r.data).toEqual(g.data);
    expect(r.hr).toBe(true);
    expect(r.at).toBeGreaterThan(0);
    const text = JSON.stringify(r);
    for (const no of ['pickRate', 'CR-1', 'คนไม่พอ', 'คนที่ลาออกแล้ว', 'salary', '08x', 'otWho', 'gotBy']) expect(text).not.toContain(no);
    expect(r.data.osExtra['2026-11-23|evening'].otNote).toHaveLength(120);
    // OS เสริมที่ใส่ชื่อ — HR ได้เป็น 1 คน × ชม. ไม่เห็นชื่อ (ฐานข้อมูลไม่ต้องแก้)
    expect(r.data.osExtra['2026-11-21|morning'].ot).toEqual([{ n: 2, h: 3 }, { n: 1, h: 2.5 }]);
    expect(text).not.toContain('เสริมทดสอบ');
  });

  it('HR: ยังไม่มีข้อมูลในแอปทีม = ได้ข้อมูลว่างแบบเดียวกับชีตว่าง', async () => {
    await put(null);
    expect((await hr('hr-pass-1')).data).toEqual(gs(null, { op: 'hr', token: 'hr-pass-1' }).data);
  });

  it('Logis: เฉพาะออเดอร์ที่ค้างกับที่เพิ่งปิดไม่เกิน 3 วัน + ชื่อเวลากะ', async () => {
    await put(FULL);
    const r = await logis('logis-pass');
    const g = gs(FULL, { op: 'view', token: 'logis-pass' });
    expect(byId(r.items)).toEqual(byId(g.items));
    expect(r.items.map((x) => x.id)).toEqual(['a', 'b', 'e']);
    expect(r.shiftDefs).toEqual(g.shiftDefs);
    const text = JSON.stringify(r);
    for (const no of ['สมชาย', 'คนไม่พอ', 'secret', 'pickRate']) expect(text).not.toContain(no);
  });

  it('Logis: รายการที่ค้างสองก้อน (เพิ่งย้ายเดือน) ออกครั้งเดียว ใช้ตัวที่อยู่ก้อนถูกเดือน', async () => {
    const moved = { ...LOG.a, date: '2026-12-03', order: 'CR-1 ใหม่' };
    await put({ ...FULL, shiftLog: { a: moved } }, { 'roster/shiftLog/2026-11': { a: LOG.a } });
    const r = await logis('logis-pass');
    expect(r.items).toHaveLength(1);
    expect(r.items[0].order).toBe('CR-1 ใหม่');
  });

  it('หัวหน้าปิดรหัส (ส่งว่าง) = เปิดไม่ได้อีก', async () => {
    await pg.as(HEAD);
    await pg.q("select public.team_set_share('logis', '')");
    await pg.as('anon');
    expect(await pg.err('select public.team_share_logis($1)', ['logis-pass'])).toMatch(/ยังไม่ได้เปิด/);
    expect((await hr('hr-pass-1')).hr).toBe(true);
  });
});
