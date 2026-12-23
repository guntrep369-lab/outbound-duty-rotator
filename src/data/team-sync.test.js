/**
 * public/team/team-sync.js — ตารางกะ + สมุดกะ บน Supabase ของแอปทีม แบ่งเป็นก้อน
 *
 * หลายเครื่องคุยกับที่เก็บเดียวกัน (TeamDB.mem — กฎเดียวกับ SQL จริง ดู team-db.test.js)
 * สิ่งที่ต้องแน่ใจ: ยกข้อมูลแล้วทุกเครื่องเห็นชุดเดียวกัน · แก้พร้อมกันไม่มีใครทับใครเงียบ ๆ
 * · ส่งเฉพาะก้อนที่แก้ · คนดูอย่างเดียวแก้ไม่ติด · ยังไม่ยกข้อมูล = ไม่มีเครื่องไหนส่งของในเครื่องขึ้นไปเอง
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const win = {};
new Function('window', read('team/roster/roster-sync.js'))(win);
new Function('window', read('team/team-db.js'))(win);
new Function('window', read('team/team-sync.js'))(win);
const S = win.TeamSync, TeamDB = win.TeamDB;
const clone = (v) => JSON.parse(JSON.stringify(v));

const DATA = {
  employees: [{ name: 'สมชาย', nick: 'ชาย', group: 'A' }, { name: 'สมหญิง', group: 'B' }],
  outsource: [{ name: 'โอเอส หนึ่ง', group: 'A' }],
  periods: [{ id: 1, start: '2026-11-23', groupA: 'morning' }],
  holidays: [{ date: '2026-12-05', name: 'วันพ่อ' }], extraPro: [], shiftDefs: [],
  overrides: { '2026-11-30|สมชาย': 'SL', '2026-12-01|สมหญิง': 'H' },
  kpiData: { สมชาย: { '2026-11': { speed: 90 } } },
  minStaff: { morning: 8 },
  osExtra: { '2026-12-01|morning': { req: 3, got: 2 } },
  shiftLog: {
    a1: { kind: 'order', date: '2026-11-29', order: 'CR-1', open: true },
    b2: { kind: 'handover', date: '2026-12-02', text: 'คนไม่พอ', open: false },
    c3: { kind: 'note', text: 'ไม่มีวันที่' },
  },
  late: { '2026-12-01|สมชาย': 15 }, ot: { '2026-11-30|สมหญิง': 2 },
  savedAt: 1764800000000,
};
/** ข้อมูลที่หน้าเว็บจะได้กลับ — ส่วนที่เป็นช่องมีครบทุกส่วน savedAt ไม่ซิงก์ */
function norm(d) {
  const o = clone(d); delete o.savedAt;
  for (const n of S.MAPS) o[n] = o[n] || {};
  return o;
}

describe('แบ่งเป็นก้อน', () => {
  it('ก้อนรายการ ก้อนรายเดือน ก้อนไม่มีเดือน — ชื่อก้อนผ่านกติกาชื่อของ SQL', () => {
    const b = S.split(DATA);
    expect(Object.keys(b).sort()).toEqual([
      'roster/employees', 'roster/extraPro', 'roster/holidays',
      'roster/kpiData/_', 'roster/late/2026-12', 'roster/minStaff/_',
      'roster/osExtra/2026-12', 'roster/ot/2026-11', 'roster/outsource',
      'roster/overrides/2026-11', 'roster/overrides/2026-12', 'roster/periods', 'roster/shiftDefs',
      'roster/shiftLog/2026-11', 'roster/shiftLog/2026-12', 'roster/shiftLog/_',
    ]);
    for (const k of Object.keys(b)) expect(TeamDB.KEY_RE.test(k), k).toBe(true);
    expect(b['roster/shiftLog/2026-12']).toEqual({ b2: DATA.shiftLog.b2 });
  });

  it('แบ่งแล้วรวมกลับได้ชุดเดิม', () => {
    expect(S.join(S.split(DATA))).toEqual(norm(DATA));
  });

  it('รายการสมุดกะที่ค้างอยู่สองก้อน (เพิ่งย้ายเดือน) — เอาตัวที่อยู่ก้อนถูกเดือน', () => {
    const moved = { ...DATA.shiftLog.a1, date: '2026-12-03', text: 'ใหม่' };
    const d = S.join({ 'roster/shiftLog/2026-11': { a1: DATA.shiftLog.a1 }, 'roster/shiftLog/2026-12': { a1: moved } });
    expect(d.shiftLog.a1).toEqual(moved);
  });

  it('ไม่ใช่ก้อนของตารางกะ = ไม่สนใจ', () => {
    expect(S.kind('roster/meta')).toBe('meta');
    expect(S.kind('roster/nope')).toBe(null);
    expect(S.kind('other/employees')).toBe(null);
    expect(S.join({ 'roster/meta': { at: 1 }, 'x/y': 1 })).toEqual(norm({}));
  });
});

describe('ไฟล์ที่หัวหน้าเลือกยก', () => {
  it('ไฟล์ส่งออกจากหน้าตารางกะ · ไฟล์สำรอง WMS · shift-program.html · ไฟล์ข้อมูลตรง ๆ', () => {
    expect(S.readFile(JSON.stringify({ app: 'WMS', kind: 'roster', at: 1, data: DATA }))).toEqual({ data: DATA });
    expect(S.readFile('\uFEFF' + JSON.stringify({ kind: 'settings-backup', data: { 'wms:roster': JSON.stringify(DATA) } }))).toEqual({ data: DATA });
    expect(S.readFile('<html>\n<script>\nvar SAVED_DATA = ' + JSON.stringify(DATA) + ';\n</script>')).toEqual({ data: DATA });
    expect(S.readFile(JSON.stringify(DATA))).toEqual({ data: DATA });
  });
  it('ไฟล์ผิด — บอกเป็นภาษาไทยว่าผิดตรงไหน', () => {
    expect(S.readFile('ไม่ใช่ json').error).toBe('ไฟล์นี้ไม่ใช่ไฟล์ตารางกะ');
    expect(S.readFile('<html>var SAVED_DATA = 1</html>').error).toBe('ไม่พบข้อมูลตารางกะในไฟล์ HTML นี้');
    expect(S.readFile('<html>\nvar SAVED_DATA = null;\n</html>').error).toMatch(/โปรแกรมเปล่า/);
    expect(S.readFile(JSON.stringify({ kind: 'settings-backup', data: {} })).error).toBe('ไฟล์สำรองนี้ไม่มีข้อมูลตารางกะ');
    expect(S.readFile(JSON.stringify({ kind: 'roster', data: { shiftLog: {} } })).error).toBe('ไฟล์นี้ไม่มีรายชื่อพนักงาน');
    expect(S.readFile(JSON.stringify({ hello: 1 })).error).toBe('ไฟล์นี้ไม่ใช่ไฟล์ตารางกะ');
  });
});

/** เครื่องหนึ่งเครื่อง: เก็บข้อมูลในเครื่อง + สถานะซิงก์ของตัวเอง คุยกับที่เก็บเดียวกัน */
function device(db, { role = 'head', data = {}, answers = [], me = 'เครื่อง' } = {}) {
  const store = new Map();
  const dev = { data: clone(data), log: [], asks: [], applyOk: true };
  dev.sync = S.create({
    ready: Promise.resolve({ db, role }),
    project: () => 'p1',
    store: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    key: 'wms:team:sync',
    get: () => clone(dev.data),
    put: (d) => { dev.data = clone(d); return {}; },
    me: () => me,
    ask: (m) => { dev.asks.push(m); return answers.length ? answers.shift() : true; },
    canApply: () => dev.applyOk,
    status: (s, i) => dev.log.push([s, i]),
    later: () => 0,
  });
  dev.last = () => dev.log[dev.log.length - 1][0];
  dev.edit = async (fn) => { fn(dev.data); dev.sync.changed(); };
  return dev;
}

/** ที่เก็บกลางหนึ่งชุด — ทุกเครื่องล็อกอินบัญชีหัวหน้าเดียวกัน (โทรศัพท์หลายเครื่องของคนเดียว) */
async function backend() {
  const db = TeamDB.mem(null);
  await db.signUp('head@t.test', 'secret1');
  await db.claimHead('หัวหน้า');
  const saves = [];
  const real = db.kvSave;
  db.kvSave = async (items, by) => { saves.push(items.map((x) => x.k)); return real(items, by); };
  db.saves = saves;
  return db;
}

describe('ยกข้อมูลเดิม แล้วทุกเครื่องเห็นชุดเดียวกัน', () => {
  let db;
  beforeEach(async () => { db = await backend(); });

  it('ยังไม่ยก = ทุกเครื่องบอกว่าว่าง และไม่ส่งของในเครื่องขึ้นไปเอง แม้แก้แล้ว', async () => {
    const a = device(db, { data: DATA });
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await a.sync.sync();
    expect(a.last()).toBe('empty');
    expect(a.log.find((x) => x[0] === 'empty')[1]).toEqual({ head: true });
    expect(db.saves).toEqual([]);
  });

  it('หัวหน้ายก → เครื่องอื่นที่มีข้อมูลชีตเก่าค้างอยู่ได้ชุดของแอปทีมแทน', async () => {
    const a = device(db, { data: DATA });
    const r = await a.sync.importData(DATA, { from: 'sheet', rev: 41 });
    expect(r.buckets).toBe(17);                                          // 16 ก้อน + meta
    expect(a.sync.meta()).toMatchObject({ from: 'sheet', rev: 41, by: 'เครื่อง', savedAt: DATA.savedAt });
    const b = device(db, { data: { employees: [{ name: 'คนเก่า' }], overrides: { '2026-01-01|คนเก่า': 'X' } } });
    await b.sync.sync();
    expect(b.data).toEqual(norm(DATA));
    expect(b.last()).toBe('pulled');
    await b.sync.sync();
    expect(b.last()).toBe('synced');
  });

  it('ยกใหม่ทับ — ก้อนที่ชุดใหม่ไม่มีแล้วถูกลบ', async () => {
    const a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    const smaller = { ...clone(DATA), shiftLog: {}, overrides: {} };
    await a.sync.importData(smaller, { from: 'file' });
    const b = device(db);
    await b.sync.sync();
    expect(b.data.shiftLog).toEqual({});
    expect(b.data.overrides).toEqual({});
    expect(b.data.employees).toEqual(DATA.employees);
  });

  it('ยกได้เฉพาะหัวหน้า', async () => {
    const v = device(db, { role: 'lead' });
    await expect(v.sync.importData(DATA, {})).rejects.toThrow('เฉพาะหัวหน้า');
  });
});

describe('หลายเครื่องแก้พร้อมกัน', () => {
  let db, a, b;
  beforeEach(async () => {
    db = await backend();
    a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    b = device(db);
    await b.sync.sync();
    db.saves.length = 0;
  });

  it('ส่งเฉพาะก้อนที่แก้', async () => {
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await a.sync.sync();
    expect(db.saves).toEqual([['roster/overrides/2026-12']]);
    expect(a.last()).toBe('saved');
  });

  it('แก้คนละเดือน — รวมกันได้ทั้งสองฝั่ง ไม่ถามใคร', async () => {
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await b.edit((d) => { d.overrides['2026-11-28|สมหญิง'] = 'SL'; });
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();
    expect(a.data.overrides).toEqual(b.data.overrides);
    expect(a.data.overrides).toMatchObject({ '2026-12-09|สมชาย': 'W', '2026-11-28|สมหญิง': 'SL' });
    expect([...a.asks, ...b.asks]).toEqual([]);
  });

  it('แก้ก้อนเดียวกันคนละช่อง — เครื่องที่ส่งทีหลังรวมแล้วส่งใหม่', async () => {
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await b.edit((d) => { d.overrides['2026-12-10|สมหญิง'] = 'H'; });
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();
    expect(b.data.overrides).toMatchObject({ '2026-12-09|สมชาย': 'W', '2026-12-10|สมหญิง': 'H' });
    expect(a.data).toEqual(b.data);
  });

  it('บันทึกด้วยฉบับเก่า (ยังไม่ได้ดึง) — ที่เก็บไม่รับ เครื่องนั้นรวมแล้วส่งใหม่', async () => {
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await a.sync.sync();
    // b ไม่ได้ดึงก่อน — แอบให้ดึงไม่เห็นอะไร เพื่อให้ไปชนตอนบันทึก
    const since = db.kvSince;
    db.kvSince = async () => [];
    await b.edit((d) => { d.overrides['2026-12-10|สมหญิง'] = 'H'; });
    await b.sync.sync();
    db.kvSince = since;
    expect(b.data.overrides).toMatchObject({ '2026-12-09|สมชาย': 'W', '2026-12-10|สมหญิง': 'H' });
    await a.sync.sync();
    expect(a.data.overrides).toEqual(b.data.overrides);
  });

  it('ช่องเดียวกันแก้ทั้งสองฝั่ง — เครื่องที่กดทีหลังชนะ เหมือนตอนใช้ชีต', async () => {
    await a.edit((d) => { d.overrides['2026-12-01|สมหญิง'] = 'SL'; });
    await b.edit((d) => { d.overrides['2026-12-01|สมหญิง'] = 'LP'; });
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();
    expect(a.data.overrides['2026-12-01|สมหญิง']).toBe('LP');
    expect(b.data.overrides['2026-12-01|สมหญิง']).toBe('LP');
  });

  it('รายชื่อแก้ทั้งสองฝั่ง — ถามคน: OK = ของเครื่องนี้', async () => {
    const b2 = device(db, { answers: [true] });
    await b2.sync.sync();
    await a.edit((d) => { d.employees.push({ name: 'คนใหม่ เอ' }); });
    await b2.edit((d) => { d.employees.push({ name: 'คนใหม่ บี' }); });
    await a.sync.sync();
    await b2.sync.sync();
    expect(b2.asks[0]).toContain('รายชื่อพนักงาน');
    expect(b2.data.employees.map((e) => e.name)).toContain('คนใหม่ บี');
    await a.sync.sync();
    expect(a.data.employees).toEqual(b2.data.employees);
  });

  it('รายชื่อแก้ทั้งสองฝั่ง — ถามคน: ยกเลิก = ของเครื่องอื่น', async () => {
    const b2 = device(db, { answers: [false] });
    await b2.sync.sync();
    await a.edit((d) => { d.employees.push({ name: 'คนใหม่ เอ' }); });
    await b2.edit((d) => { d.employees.push({ name: 'คนใหม่ บี' }); });
    await a.sync.sync();
    await b2.sync.sync();
    expect(b2.data.employees.map((e) => e.name)).toEqual(['สมชาย', 'สมหญิง', 'คนใหม่ เอ']);
  });

  it('สมุดกะ: รายการย้ายเดือน — ก้อนเก่าไม่มีรายการนั้นแล้ว เครื่องอื่นเห็นรายการเดียว', async () => {
    await a.edit((d) => { d.shiftLog.a1 = { ...d.shiftLog.a1, date: '2026-12-04' }; });
    await a.sync.sync();
    expect(db.saves[0].sort()).toEqual(['roster/shiftLog/2026-11', 'roster/shiftLog/2026-12']);
    await b.sync.sync();
    expect(b.data.shiftLog.a1.date).toBe('2026-12-04');
    expect(Object.keys(b.data.shiftLog).sort()).toEqual(['a1', 'b2', 'c3']);
  });

  it('อีกหน้าในเครื่องเดียวกันแก้ไว้ยังไม่ได้ส่ง (ธงของหน้านี้ไม่ขึ้น) — ไม่ทับด้วยของแอปทีม รวมแล้วส่งขึ้น', async () => {
    a.data.overrides['2026-12-09|สมชาย'] = 'W';        // แก้ลงข้อมูลในเครื่องโดยไม่ผ่าน changed() ของตัวซิงก์นี้
    await b.edit((d) => { d.shiftLog.x9 = { kind: 'note', date: '2026-12-05', text: 'จากบี' }; });
    await b.sync.sync();
    await a.sync.sync();
    expect(a.data.overrides['2026-12-09|สมชาย']).toBe('W');
    expect(a.data.shiftLog.x9.text).toBe('จากบี');
    expect(a.last()).toBe('saved');
    await b.sync.sync();
    expect(b.data.overrides['2026-12-09|สมชาย']).toBe('W');
  });

  it('ธงไม่ขึ้นแต่ของในเครื่องต่างจากฉบับล่าสุด — ส่งขึ้นเองตอนเช็ครอบถัดไป', async () => {
    a.data.late['2026-12-03|สมชาย'] = 30;
    await a.sync.sync();
    expect(db.saves).toEqual([['roster/late/2026-12']]);
    await b.sync.sync();
    expect(b.data.late['2026-12-03|สมชาย']).toBe(30);
  });

  it('แก้เพิ่มระหว่างกำลังส่ง — ส่งอีกรอบเอง', async () => {
    const real = db.kvSave;
    let once = true;
    db.kvSave = async (items, by) => {
      const r = await real(items, by);
      if (once) { once = false; a.data.late['2026-12-02|สมหญิง'] = 5; a.sync.changed(); }
      return r;
    };
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await a.sync.sync();
    db.kvSave = real;
    await b.sync.sync();
    expect(b.data.late['2026-12-02|สมหญิง']).toBe(5);
    expect(b.data.overrides['2026-12-09|สมชาย']).toBe('W');
  });

  it('มีหน้าต่างแก้ไขเปิดค้าง — ยังไม่ดึงของใหม่มาแทนบนจอ รอรอบหน้า', async () => {
    await a.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await a.sync.sync();
    b.applyOk = false;
    await b.sync.sync();
    expect(b.data.overrides['2026-12-09|สมชาย']).toBeUndefined();
    b.applyOk = true;
    await b.sync.sync();
    expect(b.data.overrides['2026-12-09|สมชาย']).toBe('W');
  });
});

describe('สิทธิ์และเน็ต', () => {
  it('ดูอย่างเดียว: แก้แล้วเด้งกลับเป็นของแอปทีม ไม่ส่งอะไร', async () => {
    const db = await backend();
    const a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    db.saves.length = 0;
    const v = device(db, { role: 'viewer' });
    await v.sync.sync();
    await v.edit((d) => { d.overrides['2026-12-09|สมชาย'] = 'W'; });
    await v.sync.sync();
    expect(v.last()).toBe('readonly');
    expect(v.data).toEqual(norm(DATA));
    expect(db.saves).toEqual([]);
  });

  it('พนักงานลบช่องสุดท้ายของเดือน (OT 2 ชม. → ไม่มี) — ฐานรับ · ไม่ค้างส่งซ้ำ · เครื่องอื่นเห็นว่าว่าง', async () => {
    const db = await backend();
    const a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    const s = device(db, { role: 'staff', me: 'ต้น' });
    await s.sync.sync();
    await s.edit((d) => { d.ot['2026-12-18|สมชาย'] = 2; });
    await s.sync.sync(); await a.sync.sync();
    expect(a.data.ot['2026-12-18|สมชาย']).toBe(2);
    await s.edit((d) => { delete d.ot['2026-12-18|สมชาย']; });
    await s.sync.sync();
    expect(s.last()).toBe('saved');
    db.saves.length = 0;
    await s.sync.sync(); await a.sync.sync(); await a.sync.sync();
    expect(db.saves).toEqual([]);
    expect(a.data.ot).toEqual(DATA.ot);
    await a.edit((d) => { d.ot['2026-12-19|สมชาย'] = 1; });
    await a.sync.sync(); await s.sync.sync();
    expect(s.data.ot['2026-12-19|สมชาย']).toBe(1);
  });

  it('พนักงาน (staff) — ส่งแค่ก้อนสมุดกะ / OT · แก้ตารางกะในเครื่องถูกคืนเป็นของทีม', async () => {
    const db = await backend();
    const a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    db.saves.length = 0;
    const s = device(db, { role: 'staff', me: 'ต้น' });
    await s.sync.sync();
    await s.edit((d) => {
      d.overrides['2026-12-09|สมชาย'] = 'W';
      d.shiftLog = d.shiftLog || {};
      d.shiftLog.z1 = { kind: 'order', date: '2026-12-18', by: 'ต้น', open: true };
      d.ot['2026-12-18|สมชาย'] = 2;
    });
    await s.sync.sync();
    expect(db.saves).toEqual([['roster/ot/2026-12', 'roster/shiftLog/2026-12']]);
    expect(s.data.overrides['2026-12-09|สมชาย']).toBe(norm(DATA).overrides['2026-12-09|สมชาย']);
    expect(s.last()).toBe('saved');
    // แก้แต่ตารางกะ = ไม่ส่งอะไร บอกว่าพนักงานแก้ได้แค่สมุดกะ
    db.saves.length = 0;
    await s.edit((d) => { d.overrides['2026-12-10|สมชาย'] = 'L'; });
    await s.sync.sync();
    expect(db.saves).toEqual([]);
    expect(s.log[s.log.length - 1]).toEqual(['readonly', { staff: true }]);
    expect(s.data.overrides['2026-12-10|สมชาย']).toBe(norm(DATA).overrides['2026-12-10|สมชาย']);
    // หน้าเติมค่าตั้งต้นกลับทันทีหลังคืนก้อน (เช่น วันหยุด) — ก็ยังไม่ส่งก้อนนั้น
    const extra = [{ date: '2026-12-31', name: 'เติมเอง' }];
    await s.edit((d) => { d.holidays = extra; });
    await s.sync.sync();
    s.data.holidays = extra;
    s.sync.changed();
    await s.sync.sync();
    expect(db.saves).toEqual([]);
  });

  it('เน็ตหลุด — บอกว่าต่อไม่ได้ ของยังอยู่ในเครื่อง ต่อได้แล้วส่งขึ้นเอง', async () => {
    const db = await backend();
    const a = device(db, { data: DATA });
    await a.sync.importData(DATA, { from: 'sheet' });
    const since = db.kvSince;
    db.kvSince = async () => { throw Object.assign(new Error('ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง'), { team: true }); };
    await a.edit((d) => { d.ot['2026-12-03|สมชาย'] = 3; });
    await a.sync.sync();
    expect(a.last()).toBe('offline');
    db.kvSince = since;
    await a.sync.sync();
    expect(a.last()).toBe('saved');
    const b = device(db);
    await b.sync.sync();
    expect(b.data.ot['2026-12-03|สมชาย']).toBe(3);
  });

  it('หมดเวลาล็อกอิน — บอกให้ล็อกอินใหม่', async () => {
    const db = await backend();
    const a = device(db, { data: DATA });
    db.kvSince = async () => { throw Object.assign(new Error('หมดเวลาล็อกอิน — ล็อกอินใหม่'), { team: true }); };
    await a.sync.sync();
    expect(a.last()).toBe('login');
  });

  it('เปลี่ยนโปรเจกต์ Supabase = เริ่มซิงก์ใหม่ ไม่เอาเลขฉบับของโปรเจกต์เก่ามาใช้', async () => {
    const db = await backend();
    const store = new Map([['wms:team:sync', JSON.stringify({ project: 'old', rev: 999, base: { 'roster/employees': { rev: 999, v: [] } }, dirty: false, synced: true })]]);
    let data = {};
    const s = S.create({
      ready: Promise.resolve({ db, role: 'head' }), project: () => 'p1',
      store: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) }, key: 'wms:team:sync',
      get: () => data, put: (d) => { data = d; return {}; }, me: () => 'x', ask: () => true, canApply: () => true, status: () => {}, later: () => 0,
    });
    await s.importData(DATA, { from: 'file' });
    expect(JSON.parse(store.get('wms:team:sync')).project).toBe('p1');
    expect(s.state().synced).toBe(true);
  });
});

describe('ที่เก็บในเครื่องของแอปทีม (wms:team:roster) — ย้ายจากคีย์เดิมโดยไม่ทำข้อมูลทีมหาย', () => {
  const mapStore = (init = {}) => {
    const m = new Map(Object.entries(init));
    return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  };
  /** หน้าแอปทีมจำลอง: adopt ก่อน → อ่าน wms:team:roster (ไม่มีก็เติมตัวอย่างแบบหน้าตารางกะ) → ซิงก์ */
  function page(db, store, { key = S.LOCAL, adopt = true } = {}) {
    const res = adopt ? S.adopt(store) : null;
    const dev = { data: JSON.parse(store.getItem(key) || 'null') || { employees: [{ name: 'ตัวอย่าง' }] }, log: [], res };
    dev.sync = S.create({
      ready: Promise.resolve({ db, role: 'head' }), project: () => 'p1', key: S.STATE, store,
      get: () => clone(dev.data),
      put: (d) => { dev.data = clone(d); store.setItem(key, JSON.stringify(d)); return {}; },
      me: () => 'เครื่อง', ask: () => true, canApply: () => true, status: (s) => dev.log.push(s), later: () => 0,
    });
    return dev;
  }

  it('คีย์ที่ใช้', () => {
    expect([S.LOCAL, S.STATE, S.OLD]).toEqual(['wms:team:roster', 'wms:team:sync', 'wms:roster']);
  });

  it('ไม่เคยซิงก์ หรือมีของในที่ใหม่แล้ว = ไม่ทำอะไร', () => {
    const fresh = mapStore({ 'wms:roster': JSON.stringify({ employees: [] }) });
    expect(S.adopt(fresh)).toBe(false);
    expect(fresh.m.has('wms:team:roster')).toBe(false);
    const done = mapStore({ 'wms:team:roster': '{"employees":[]}', 'wms:team:sync': '{}', 'wms:roster': '{"employees":[1]}' });
    expect(S.adopt(done)).toBe(false);
    expect(done.m.get('wms:team:roster')).toBe('{"employees":[]}');
  });

  it('เครื่องที่ใช้แอปทีมก่อนแยกคีย์ → ย้ายมา ซิงก์ต่อได้เลย ไม่ส่งอะไรขึ้นไป · งานที่ยังไม่ได้ส่งไม่หาย', async () => {
    const db = await backend();
    const store = mapStore();
    const before = page(db, store, { key: S.OLD, adopt: false });   // ขั้น 2 รุ่นแรก: แอปทีมเก็บใน wms:roster
    before.data = clone(DATA);
    await before.sync.importData(DATA, { from: 'sheet' });
    store.setItem(S.OLD, JSON.stringify(DATA));
    const saved = db.saves.length;
    // แก้ค้างไว้ยังไม่ได้ส่ง แล้วอัปเดตหน้าเว็บ
    const edited = clone(DATA); edited.overrides['2026-12-09|สมชาย'] = 'W';
    store.setItem(S.OLD, JSON.stringify(edited));
    const after = page(db, store);
    expect(after.res).toBe('moved');
    expect(after.data.overrides['2026-12-09|สมชาย']).toBe('W');
    await after.sync.sync();
    expect(db.saves.slice(saved)).toEqual([['roster/overrides/2026-12']]);   // ส่งแค่ช่องที่แก้ ไม่ลบอะไร
    const other = page(db, mapStore());
    await other.sync.sync();
    expect(other.data.employees).toEqual(DATA.employees);
    expect(other.data.overrides['2026-12-09|สมชาย']).toBe('W');
  });

  it('จำว่าซิงก์แล้วแต่ไม่มีข้อมูลในเครื่องเลย → ลืมสถานะ ดึงของทีมลงมาทั้งชุด ไม่ส่งของว่าง / ตัวอย่างขึ้นไปทับ', async () => {
    const db = await backend();
    const a = page(db, mapStore());
    a.data = clone(DATA);
    await a.sync.importData(DATA, { from: 'sheet' });
    const saved = db.saves.length;
    const lost = mapStore({ 'wms:team:sync': JSON.stringify({ project: 'p1', rev: 99, base: { 'roster/employees': { rev: 1, v: DATA.employees } }, dirty: false, synced: true }) });
    const b = page(db, lost);
    expect(b.res).toBe('reset');
    expect(b.data.employees).toEqual([{ name: 'ตัวอย่าง' }]);
    await b.sync.sync();
    expect(db.saves.length).toBe(saved);
    expect(b.data.employees).toEqual(DATA.employees);
    expect(b.log).toContain('pulled');
  });

  it('ที่เก็บเดิมมีของที่ไม่ใช่ตารางกะ → ไม่ย้าย ดึงใหม่แทน', () => {
    const s = mapStore({ 'wms:team:sync': '{"base":{},"synced":true}', 'wms:roster': '{"x":1}' });
    expect(S.adopt(s)).toBe('reset');
    expect(s.m.has('wms:team:roster')).toBe(false);
    expect(s.m.has('wms:team:sync')).toBe(false);
  });
});
