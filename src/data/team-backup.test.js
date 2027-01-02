/**
 * ขั้น 3 ของแอปทีม — สำรองไป Google Drive ทุกคืน + เช็คก่อนปิดชีตเดิม
 *
 * รันของจริงทั้งสาย: supabase/team.sql บน Postgres (PGlite) ← apps-script/team-backup.gs (Google ปลอม)
 * → ไฟล์ใน Drive ปลอม → TeamSync.readFile → กู้กลับ (importData) ได้ข้อมูลเท่าเดิม
 * ข้อมูลทั้งหมดสมมติขึ้น (repo นี้เป็นสาธารณะ)
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

const root = (p) => path.resolve(__dirname, '../..', p);
const SQL = fs.readFileSync(root('supabase/team.sql'), 'utf8');
const GS = fs.readFileSync(root('apps-script/team-backup.gs'), 'utf8');
const PAGE = fs.readFileSync(root('public/team/index.html'), 'utf8');

const win = {};
for (const f of ['team/roster/roster-sync.js', 'team/team-db.js', 'team/team-sync.js']) {
  new Function('window', fs.readFileSync(root('public/' + f), 'utf8'))(win);
}
const TS = win.TeamSync, TeamDB = win.TeamDB;
const clone = (v) => JSON.parse(JSON.stringify(v));

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create publication supabase_realtime;
`;
const HEAD = '00000000-0000-0000-0000-000000000001';
const URL_ = 'https://demoteamproject.supabase.co';
const KEY = 'sb_publishable_ตัวอย่างไม่ใช่ของจริง';
const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789';

const DATA = {
  employees: [{ name: 'สมชาย', nick: 'ชาย', group: 'A' }, { name: 'สมหญิง', group: 'B' }],
  outsource: [{ name: 'โอเอส หนึ่ง', group: 'A' }],
  periods: [{ id: 1, start: '2026-11-23', groupA: 'morning' }],
  holidays: [{ date: '2026-12-05', name: 'วันหยุดสมมติ' }], extraPro: [], shiftDefs: [],
  overrides: { '2026-11-30|สมชาย': 'SL', '2026-12-01|สมหญิง': 'H' },
  kpiData: { สมชาย: { '2026-11': { speed: 90 } } },
  minStaff: { morning: 8 },
  osExtra: { '2026-12-01|morning': { req: 3, got: 2 } },
  shiftLog: { a1: { kind: 'order', date: '2026-11-29', order: 'CR-1', open: true }, c3: { kind: 'note', text: 'ไม่มีวันที่' } },
  late: { '2026-12-01|สมชาย': 15 }, ot: { '2026-11-30|สมหญิง': 2 },
};

const ALL = Object.keys(TS.split(DATA)).length + 1;     // ก้อนตารางกะ + roster/meta

let db;
async function as(who) {
  await db.exec('reset role');
  if (who === 'owner') return;
  if (who === 'anon') {
    await db.exec("set role anon; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false)");
    return;
  }
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)",
    [who, JSON.stringify({ sub: who, email: 'head@team.test', role: 'authenticated' })]);
}
const q = async (sql, args) => (await db.query(sql, args)).rows;
const state = async () => { await as(HEAD); return (await q('select public.team_share_state() r'))[0].r; };
const setCode = async (kind, code) => { await as(HEAD); await q('select public.team_set_share($1, $2)', [kind, code]); };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(SQL);
  await db.query('insert into auth.users values ($1, $2)', [HEAD, 'head@team.test']);
  await as(HEAD);
  await q("select public.team_claim_first_head('หัวหน้า สมมติ')");
  const items = Object.entries(TS.split(DATA)).map(([k, v]) => ({ k, v, base: 0 }));
  items.push({ k: TS.META, v: { at: 1764900000000, by: 'หัวหน้า สมมติ', from: 'sheet' }, base: 0 });
  await q('select public.kv_save($1::jsonb, $2)', [JSON.stringify(items), 'หัวหน้า สมมติ']);
}, 60000);

/** Google ปลอม: UrlFetchApp คุยกับ PGlite แบบ PostgREST ในฐานะคนนอก (anon) · Drive / ตั้งเวลา / ค่าในสคริปต์ในหน่วยความจำ */
function google() {
  const calls = [], folders = [], props = {}, triggers = [], logs = [];
  let n = 0;
  const iter = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const mkFile = (folder, name, content, created) => {
    const f = { id: 'f' + ++n, name, content, created: created || new Date(), trashed: false };
    Object.assign(f, {
      getId: () => f.id, getName: () => f.name, getDateCreated: () => f.created,
      isTrashed: () => f.trashed, setTrashed: (v) => { f.trashed = !!v; },
    });
    folder.files.push(f);
    return f;
  };
  const mkFolder = (name) => {
    const fo = { id: 'd' + ++n, name, files: [] };
    Object.assign(fo, {
      getId: () => fo.id, isTrashed: () => false, getFiles: () => iter(fo.files.slice()),
      createFile: (fname, content, mime) => { expect(mime).toBe('application/json'); return mkFile(fo, fname, content); },
    });
    folders.push(fo);
    return fo;
  };
  const env = {
    UrlFetchApp: {
      fetch: async (url, opt) => {
        calls.push({ url, opt });
        const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
        if (url !== URL_ + '/rest/v1/rpc/team_backup') return resp(404, { message: 'ไม่มีฟังก์ชันนี้' });
        if (opt.headers.apikey !== KEY) return resp(401, { message: 'Invalid API key' });
        await as('anon');
        try {
          const r = (await q('select public.team_backup($1) r', [JSON.parse(opt.payload).p_token]))[0].r;
          return resp(200, r);
        } catch (e) { return resp(400, { code: 'P0001', message: e.message }); }
        finally { await db.exec('reset role'); }
      },
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (h) => {
        const t = { h, getHandlerFunction: () => h };
        const c = { timeBased: () => c, atHour: (x) => { t.hour = x; return c; }, everyDays: (x) => { t.days = x; return c; },
          inTimezone: (z) => { t.tz = z; return c; }, create: () => { triggers.push(t); return t; } };
        return c;
      },
    },
    DriveApp: {
      getFolderById: (id) => { const f = folders.find((x) => x.id === id); if (!f) throw new Error('ไม่มีโฟลเดอร์'); return f; },
      getFoldersByName: (name) => iter(folders.filter((f) => f.name === name)),
      createFolder: mkFolder,
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        expect([tz, fmt]).toEqual(['Asia/Bangkok', 'yyyy-MM-dd-HHmm']);
        const s = new Date(d.getTime() + 7 * 3600000).toISOString();
        return s.slice(0, 10) + '-' + s.slice(11, 13) + s.slice(14, 16);
      },
    },
    Logger: { log: (s) => logs.push(String(s)) },
  };
  /**
   * สคริปต์ที่หัวหน้าวาง 3 บรรทัดแล้ว · UrlFetchApp ของจริงรอคำตอบเอง (ไม่ใช่ Promise) แต่ PGlite ต้อง await
   * จึงแปลงสคริปต์ให้ await ที่จุดเรียกเน็ตจุดเดียว (fetch_) แล้วไล่ async ขึ้นไปถึงฟังก์ชันที่เรียกใช้
   */
  const load = (over = { TEAM_URL: `'${URL_}'`, TEAM_KEY: `'${KEY}'`, BACKUP_CODE: `'${CODE}'` }) => {
    let src = GS;
    for (const [k, v] of Object.entries(over)) src = src.replace(new RegExp(`var ${k} = '';`), `var ${k} = ${v};`);
    src = src.replace('var res = UrlFetchApp.fetch(', 'var res = await UrlFetchApp.fetch(')
      .replace(/function (fetch_|backupNightly|backupNow|installBackup)\(/g, 'async function $1(')
      .replace('var b = fetch_();', 'var b = await fetch_();')
      .replace('return backupNightly();\n}\n\n/** เลิก', 'return await backupNightly();\n}\n\n/** เลิก')
      .replace('function backupNow() {\n  return backupNightly();', 'function backupNow() {\n  return await backupNightly();');
    return new Function(...Object.keys(env), `${src}\nreturn { installBackup, stopBackup, backupNow, backupNightly };`)(...Object.values(env));
  };
  return { env, load, calls, folders, props, triggers, logs, mkFile, mkFolder,
    files: () => (folders[0] ? folders[0].files : []) };
}

describe('team-backup.gs — สำรองไป Drive ทุกคืน', () => {
  beforeEach(async () => { await setCode('backup', CODE); });

  it('ไฟล์ใน repo ไม่มีค่าจริง: URL / key / รหัสว่าง · ยังไม่วาง 3 บรรทัด = บอกให้กดสร้างรหัส ไม่ตั้งเวลา ไม่เรียกเน็ต', async () => {
    expect(GS).toMatch(/^var TEAM_URL = '';/m);
    expect(GS).toMatch(/^var TEAM_KEY = '';/m);
    expect(GS).toMatch(/^var BACKUP_CODE = '';/m);
    const g = google();
    await expect(g.load({}).installBackup()).rejects.toThrow(/ใส่ TEAM_URL ก่อน/);
    await expect(g.load({ TEAM_URL: `'${URL_}'`, TEAM_KEY: "'sb_secret_xxx'", BACKUP_CODE: `'${CODE}'` }).backupNow()).rejects.toThrow(/ห้ามใส่ secret/);
    await expect(g.load({ TEAM_URL: `'${URL_}'`, TEAM_KEY: `'${KEY}'`, BACKUP_CODE: "'สั้นไป'" }).backupNow()).rejects.toThrow(/ใส่ BACKUP_CODE ก่อน/);
    expect(g.triggers).toEqual([]);
    expect(g.calls).toEqual([]);
  });

  it('installBackup: ตั้งเวลาตี 2 เวลาไทยครั้งเดียว + สำรองทันที · ส่งรหัสด้วย publishable key เท่านั้น · หัวหน้าเห็นเวลาและจำนวนก้อน', async () => {
    const g = google(), s = g.load();
    const r = await s.installBackup();
    await s.installBackup();                                   // กดซ้ำ = ยังมีตัวตั้งเวลาตัวเดียว
    expect(g.triggers.map((t) => [t.h, t.hour, t.days, t.tz])).toEqual([['backupNightly', 2, 1, 'Asia/Bangkok']]);
    expect(r).toMatchObject({ rows: ALL, trashed: 0 });
    expect(r.name).toMatch(/^outbound-team-\d{4}-\d\d-\d\d-\d{4}\.json$/);
    const c = g.calls[0];
    expect(c.opt).toMatchObject({ method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { apikey: KEY } });
    expect(Object.keys(c.opt.headers)).toEqual(['apikey']);
    expect(JSON.parse(c.opt.payload)).toEqual({ p_token: CODE });
    expect(g.folders.map((f) => f.name)).toEqual(['Outbound Team สำรอง']);
    const st = (await state()).backup;
    expect(st.n).toBe(ALL);
    expect(Date.now() - Date.parse(st.used)).toBeLessThan(60000);
  });

  it('ไฟล์ใน Drive อ่านกลับด้วยปุ่ม "เลือกไฟล์…" ได้ข้อมูลเท่าเดิมทุกส่วน · บอกว่าเป็นไฟล์สำรองเมื่อไร', async () => {
    const g = google();
    await g.load().backupNow();
    const file = JSON.parse(g.files()[0].content);
    expect(file).toMatchObject({ kind: 'outbound-team-backup', v: 1, from: 'drive' });
    expect(file.rows.map((x) => x.k)).toContain('roster/meta');
    const res = TS.readFile(g.files()[0].content);
    expect(res.error).toBeUndefined();
    expect(TS.split(res.data)).toEqual(TS.split(DATA));
    expect(res.backup).toMatchObject({ from: 'drive', rows: ALL });
    expect(Date.parse(res.backup.made)).toBeGreaterThan(0);
    expect(res.data.savedAt).toBeGreaterThan(0);
  });

  it('รหัสถูกเปลี่ยน / ปิดการสำรอง = สคริปต์ล้ม (Google ส่งอีเมลแจ้ง) ไม่สร้างไฟล์ · ไม่มีรายชื่อสมาชิกหรือรหัสหน้าอื่นในไฟล์', async () => {
    const g = google(), s = g.load();
    await s.backupNow();
    expect(g.files()[0].content).not.toMatch(/head@team\.test|hash|team_members/);
    await setCode('backup', CODE.split('').reverse().join(''));
    expect((await state()).backup.used).toBe(null);           // รหัสใหม่ยังไม่เคยสำรอง
    await expect(s.backupNow()).rejects.toThrow(/สำรองไม่สำเร็จ \(400\): รหัสสำรองไม่ถูกต้อง/);
    await setCode('backup', '');
    await expect(s.backupNow()).rejects.toThrow(/ยังไม่ได้เปิดการสำรอง/);
    expect(g.files().length).toBe(1);
    expect((await state()).backup).toBe(null);
  });

  it('เก็บ 60 วัน: เก่ากว่านั้นย้ายไปถังขยะ แต่เหลือล่าสุด 14 ไฟล์เสมอ · ไฟล์อื่นในโฟลเดอร์ไม่แตะ', async () => {
    const g = google(), fo = g.mkFolder('Outbound Team สำรอง');
    const old = (i) => new Date(Date.now() - (100 + i) * 86400000);
    for (let i = 0; i < 20; i++) g.mkFile(fo, `outbound-team-2026-0${1 + (i % 8)}-${String(10 + i).padStart(2, '0')}-0200.json`, '{}', old(i));
    const mine = g.mkFile(fo, 'บันทึกของหัวหน้า.json', '{}', old(50));
    const r = await g.load().backupNow();
    expect(r.trashed).toBe(7);                                  // ใหม่ 1 + เก่า 20 = 21 · เหลือ 14
    expect(fo.files.filter((f) => !f.trashed).length).toBe(15);  // 14 ไฟล์สำรอง + ไฟล์ของหัวหน้า
    expect(mine.trashed).toBe(false);
    const again = await g.load().backupNow();                   // คืนถัดไป: ไฟล์ในถังขยะไม่นับ ไม่ทิ้งซ้ำ
    expect(again.trashed).toBe(1);
    expect(fo.files.filter((f) => !f.trashed && /^outbound-team-/.test(f.name)).length).toBe(14);
  });
});

describe('ปุ่ม ⬇ ดาวน์โหลด และกู้จากไฟล์สำรอง', () => {
  it('ไฟล์จากเครื่องรูปเดียวกับไฟล์จาก Drive — อ่านกลับได้ข้อมูลชุดเดียวกัน', async () => {
    await setCode('backup', CODE);
    const g = google();
    await g.load().backupNow();
    const drive = JSON.parse(g.files()[0].content);
    await as(HEAD);
    const rows = await q('select * from public.team_kv order by rev');
    const mine = TS.backupFile(rows, 'browser');
    expect(Object.keys(mine).sort()).toEqual(Object.keys(drive).sort());
    expect(mine.rows.map((x) => x.k)).toEqual(drive.rows.map((x) => x.k));
    expect(mine.rows.map((x) => [x.v, Number(x.rev)])).toEqual(drive.rows.map((x) => [x.v, Number(x.rev)]));
    const a = TS.readFile(JSON.stringify(mine)), b = TS.readFile(JSON.stringify(drive));
    expect(a.data).toEqual({ ...b.data, savedAt: a.data.savedAt });
    expect(a.backup.from).toBe('browser');
  });

  it('กู้คืนแทนทั้งชุด: ที่แก้หลังเวลาสำรองหาย ก้อนที่ไม่มีในไฟล์ถูกลบ · ที่มาในแอปทีมบอกว่าไฟล์สำรอง · ยังจำวันยกครั้งแรก', async () => {
    const mem = TeamDB.mem(null);
    await mem.signUp('head@t.test', 'secret1');
    await mem.claimHead('หัวหน้า');
    const dev = { data: {} }, store = new Map();
    const sync = TS.create({
      ready: Promise.resolve({ db: mem, role: 'head' }), project: () => 'p1', key: 'wms:team:sync',
      store: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
      get: () => clone(dev.data), put: (d) => { dev.data = clone(d); return {}; }, me: () => 'หัวหน้า',
      ask: () => true, canApply: () => true, status: () => {}, later: () => 0,
    });
    await sync.importData(DATA, { from: 'sheet' });
    const first = sync.meta().at;
    expect(sync.meta().first).toBe(first);
    const file = JSON.stringify(TS.backupFile(await mem.kvSince(0), 'browser'));
    const changed = clone(DATA);
    changed.employees.push({ name: 'คนใหม่หลังสำรอง' });
    changed.overrides['2027-01-02|สมชาย'] = 'W';
    await sync.importData(changed, { from: 'file' });
    const res = TS.readFile(file);
    await sync.importData(res.data, { from: 'backup' });
    const now = {};
    (await mem.kvSince(0)).forEach((r) => { if (r.v !== null && TS.kind(r.k) !== 'meta') now[r.k] = r.v; });
    expect(now).toEqual(TS.split(DATA));
    expect(sync.meta()).toMatchObject({ from: 'backup', by: 'หัวหน้า', first });   // วันใช้คู่ชีตเดิมนับจากยกครั้งแรก ไม่เริ่มใหม่
  });

  it('ไฟล์สำรองเสีย / ว่าง — บอกเป็นภาษาไทย', () => {
    expect(TS.readFile(JSON.stringify({ kind: 'outbound-team-backup', v: 1 })).error).toBe('ไฟล์สำรองนี้เสีย — ไม่มีรายการก้อนข้อมูล');
    expect(TS.readFile(JSON.stringify({ kind: 'outbound-team-backup', v: 1, rows: [{ k: 'roster/meta', v: {} }] })).error)
      .toMatch(/ไฟล์สำรองนี้ไม่มีรายชื่อพนักงาน/);
    // ก้อนแปลก / ค่าว่าง ไม่เอา
    const r = TS.readFile(JSON.stringify({ kind: 'outbound-team-backup', v: 1, rows: [
      { k: 'roster/employees', v: [{ name: 'สมชาย' }], at: '2026-12-05T01:00:00Z' }, { k: 'other/x', v: 1 }, { k: 'roster/outsource', v: null }] }));
    expect(r.data.employees).toEqual([{ name: 'สมชาย' }]);
    expect(r.data.outsource).toBeUndefined();
    expect(r.data.savedAt).toBe(Date.parse('2026-12-05T01:00:00Z'));
  });
});

describe('ลิงก์ HR / Logis — หัวหน้าเห็นว่ามีคนเปิดลิงก์จากแอปทีมแล้ว (ก่อนปิดชีตเดิม)', () => {
  it('คนนอกเปิดลิงก์ = จำเวลา · หัวหน้ากด 🔗 เช็ค (ล็อกอินอยู่) ไม่นับ · เขียนห่างกัน 10 นาทีขึ้นไป · ตั้งรหัสใหม่ = เริ่มนับใหม่', async () => {
    await setCode('hr', 'hr-pass-สมมติ');
    await setCode('logis', 'logis-pass-สมมติ');
    expect((await state()).hr.used).toBe(null);
    await as(HEAD);
    await q("select public.team_share_hr('hr-pass-สมมติ')");
    expect((await state()).hr.used).toBe(null);
    await as('anon');
    await q("select public.team_share_hr('hr-pass-สมมติ')");
    const first = (await state()).hr.used;
    expect(first).not.toBe(null);
    expect((await state()).logis.used).toBe(null);
    await as('anon');
    await q("select public.team_share_hr('hr-pass-สมมติ')");
    expect((await state()).hr.used).toBe(first);               // ไม่ถึง 10 นาที ไม่เขียนซ้ำ
    await as('owner');
    await q("update public.team_share set used_at = now() - interval '11 minutes' where kind = 'hr'");
    await as('anon');
    await q("select public.team_share_hr('hr-pass-สมมติ')");
    expect(Date.now() - Date.parse((await state()).hr.used)).toBeLessThan(60000);
    await as('anon');
    await q("select public.team_share_logis('logis-pass-สมมติ')");
    expect((await state()).logis.used).not.toBe(null);
    await as('anon');
    await expect(q("select public.team_share_hr('ผิด')")).rejects.toThrow(/รหัส HR ไม่ถูกต้อง/);
    await setCode('hr', 'hr-pass-ใหม่สมมติ');
    expect((await state()).hr.used).toBe(null);
  });

  it('ตารางรหัสยังไม่มีใครอ่านตรงได้ · ฟังก์ชันจำเวลาเรียกตรงไม่ได้', async () => {
    await as('anon');
    await expect(q('select * from public.team_share')).rejects.toThrow(/permission denied/);
    await expect(q("select public.team_share_used('hr')")).rejects.toThrow(/permission denied/);
    await as(HEAD);
    await expect(q('select * from public.team_share')).rejects.toThrow(/permission denied/);
    await expect(q("select public.team_share_used('hr')")).rejects.toThrow(/permission denied/);
  });
});

describe('หน้าแอปทีม — ส่วนสำรอง / ปิดชีต', () => {
  it('3 บรรทัดที่ให้คัดลอก ชื่อตัวแปรตรงกับ team-backup.gs · URL / key มาจาก team-config.js (โหมดซ้อม = ว่าง)', () => {
    const lines = PAGE.match(/function gsLines\(code\) \{[\s\S]*?\n  \}/)[0];
    for (const v of ['TEAM_URL', 'TEAM_KEY', 'BACKUP_CODE']) {
      expect(lines).toContain(`var ${v} = '`);
      expect(GS).toMatch(new RegExp(`^var ${v} = '';`, 'm'));
    }
    expect(lines).toMatch(/db\.mode === 'live' \? \(window\.TEAM_CONFIG/);
    // รหัสสุ่มจาก crypto ยาว 32 ตัว — ฐานรับ 24 ขึ้นไป
    expect(PAGE).toMatch(/new Uint8Array\(32\)/);
    expect(PAGE).toMatch(/crypto\.getRandomValues/);
  });

  it('⬇ ดาวน์โหลดใช้ TeamSync.backupFile · เลือกไฟล์สำรอง = กู้ (ถามก่อนพร้อมเวลาสำรอง) · รหัสไม่ค้างบนจอเมื่อออกจากแท็บ / ออกจากระบบ', () => {
    // ไฟล์เดียวรวมก้อน team_kv + ก้อนคลังของใช้ (store_*) + ก้อนเติมน้ำมัน (fuel_*) + ก้อนส่งมอบด่วน (pickup_rec) — แบบเดียวกับ team_backup ที่สคริปต์ Drive ใช้
    expect(PAGE).toMatch(/TS\.backupFile\(rows\.concat\(st \|\| \[\], fu \|\| \[\], pk \|\| \[\], rd \|\| \[\], sc \|\| \[\]\), 'browser'\)/);
    expect(PAGE).toContain('rd = await TeamShop.open(db).exportRows();');   // คำขอแลกของ (team_redeem) อยู่ในไฟล์เดียวกัน
    expect(PAGE).toContain('fu = await FuelDB.open(db).exportRows();');
    expect(PAGE).toContain('pk = await PickupDB.open(db).exportRows();');
    expect(PAGE).toContain("' + ส่งมอบด่วน ' + pk.reduce(function (n, c) { return n + c.v.length; }, 0) + ' รายการ'");   // นับเป็นรายการ ไม่ใช่ก้อนเดือน
    expect(PAGE).toContain('<script src="pickup/pickup-db.js"></script>');
    expect(PAGE).toMatch(/if \(res\.backup\) doImport\(res\.data, 'backup', null, res\.backup\)/);
    expect(PAGE).toMatch(/'กู้จากไฟล์สำรอง' \+ \(bk\.made \? ' \(สำรองเมื่อ ' \+ when\(bk\.made\)/);
    expect(PAGE).toMatch(/if \(t !== 'setup'\) hideCode\(\)/);
    expect(PAGE).toMatch(/lists = \{ members: \[\], requests: \[\] \}; hideCode\(\);/);
    for (const id of ['bk-tb', 'bk-code', 'bk-lines', 'bk-copy', 'off-tb', 'off-state']) expect(PAGE).toContain(`id="${id}"`);
  });
});
