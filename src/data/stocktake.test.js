/**
 * นับสต๊อกใหญ่: apps-script/stocktake-api.gs (ชีตเก็บผลนับ) กับ public/wms-stocktake.js (ตรรกะของหน้าเว็บ)
 *
 * รันสคริปต์ตัวจริงกับชีตในหน่วยความจำ (src/dev/fake-gas.js) เพราะสิ่งที่พังแล้วเสียหายจริงอยู่ฝั่งชีต:
 * แถวนับหาย ถูกเขียนทับ ส่งซ้ำแล้วนับเบิ้ล หรือคนนับเห็นยอดในสมุด
 * ยอดตั้งต้นต้องตรงกับยอดของ tx-api.gs ทุกกอง จึงรันสคริปต์นั้นเทียบด้วย ข้อมูลทั้งหมดสมมติ repo นี้เป็นสาธารณะ
 */
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadStocktake, fakeFifo, loadStockApi, fakeStockTabs } from '../dev/fake-gas.js';

const JS = fs.readFileSync(path.resolve(__dirname, '../../public/wms-stocktake.js'), 'utf8');
const TX = fs.readFileSync(path.resolve(__dirname, '../../apps-script/tx-api.gs'), 'utf8');

let S;
beforeAll(() => {
  const win = {};
  new Function('window', JS)(win);
  S = win.WmsStocktake;
});

const HEAD = 'head-secret';
const ROUND = { name: 'นับใหญ่ พ.ย. สมมติ', date: '2026-11-15', cutoff: '2026-11-14T18:00', settings: { auditMin: 20 } };
const PILES = [
  ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 0],
  ['R1-01-02', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '9', '9900000002', 4, 0],
  ['A-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 3, 1],
];
const LOCS = [['R1-01-01', 'R', 'R1', 'สมุด'], ['R1-01-02', 'R', 'R1', 'สมุด'], ['A-01-01', 'A', 'A-01', 'สมุด'], ['A-01-02', 'A', 'A-01', 'สมุด (ว่าง)']];
const TEAMS = [
  { id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย', 'สมหญิง'], zones: ['R1'], locs: 2 },
  { id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: ['A-01'], locs: 2 },
  { id: 'AUD1', kind: 'Audit', name: 'วิไล', members: ['วิไล'], zones: ['R1', 'A-01'], locs: 4 },
];

/** รอบที่พร้อมนับ: ตั้งรอบ ส่งยอดตั้งต้น บันทึกทีม แล้วเริ่มนับรอบ 1 */
function ready(api, { start = true } = {}) {
  const id = api.post({ op: 'st-round-save', t: HEAD, round: ROUND, by: 'หัวหน้าสมมติ' }).round.id;
  api.post({ op: 'st-baseline', t: HEAD, round: id, piles: PILES, skus: [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ']], pos: [['9900000001', 'ผู้ผลิต ก สมมติ']], lastRow: 500, lastDate: '2026-11-14' });
  api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS, locs: LOCS });
  if (start) expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).error).toBeUndefined();
  return id;
}

const item = (o) => ({ uid: o.uid, pass: 1, team: 'INV1', who: 'สมชาย', loc: 'R1-01-01', sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 10, type: 'นับ', at: '10:00', ...o });

describe('stocktake-api.gs — รหัสและรอบนับ', () => {
  it('ไม่ใส่ api บอกว่าเป็นสคริปต์นับสต๊อก', () => {
    expect(loadStocktake().get({})).toEqual({ app: 'stocktake', v: expect.any(Number) });
    expect(loadStocktake().get({}).v).toBeGreaterThanOrEqual(S.API_V);
  });

  it('ยังไม่ตั้ง HEAD_TOKEN ไม่ให้ใครใช้หน้าหัวหน้า แม้ส่งรหัสว่างมา', () => {
    const api = loadStocktake({ head: '' });
    expect(api.get({ api: 'st-rounds', t: '' }).error).toMatch(/HEAD_TOKEN/);
    expect(api.post({ op: 'st-round-save', t: '', round: ROUND }).error).toMatch(/HEAD_TOKEN/);
  });

  it('รหัสหัวหน้าผิดใช้ไม่ได้', () => {
    const api = loadStocktake();
    expect(api.get({ api: 'st-rounds', t: 'เดา' }).error).toBe('รหัสหัวหน้าไม่ถูก');
  });

  it('สร้างรอบแล้วได้รหัส ST+ปีเดือนวัน และสร้างแท็บครบ 11 แท็บพร้อมหัวตาราง', () => {
    const api = loadStocktake();
    const a = api.post({ op: 'st-round-save', t: HEAD, round: ROUND, by: 'หัวหน้าสมมติ' });
    const b = api.post({ op: 'st-round-save', t: HEAD, round: ROUND });
    expect(a.round.id).toMatch(/^ST\d{6}-1$/);
    expect(b.round.id).toMatch(/^ST\d{6}-2$/);
    expect(a.round).toMatchObject({ status: 'ตั้งค่า', pass: 0, set: 0, cutoff: '2026-11-14 18:00', settings: { auditMin: 20 } });
    api.get({ api: 'st-rounds', t: HEAD });
    expect(api.ss.tabs.map((t) => t.name)).toEqual(['รอบนับ', 'ทีมและโซน', 'Location', 'ยอดตั้งต้น', 'รายการสินค้า', 'บันทึกนับ', 'ผลสรุป', 'แผนนับรอบ 2', 'แผนนับรอบ 3', 'ประวัติหัวหน้า', 'หมายเหตุคนนับ']);
    expect(api.ss.tab('บันทึกนับ').grid[0]).toContain('รหัสแถว');
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds.map((r) => r.id)).toEqual([b.round.id, a.round.id]);
  });

  it('ไม่มีชื่อ วันที่ผิดรูป หรือเวลาตัดยอดไม่ครบ บอกว่าผิดตรงไหน', () => {
    const api = loadStocktake();
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, name: ' ' } }).error).toBe('ตั้งชื่อรอบก่อน');
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, date: '15/11/2026' } }).error).toMatch(/วันที่นับ/);
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, cutoff: '2026-11-14' } }).error).toMatch(/เวลาตัดยอด/);
  });

  it('เริ่มนับแล้วเปลี่ยนเวลาตัดยอดไม่ได้ แต่แก้ชื่อได้', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id, cutoff: '2026-11-14T20:00' } }).error).toMatch(/เปลี่ยนวันที่/);
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id, name: 'ชื่อใหม่' } }).round.name).toBe('ชื่อใหม่');
  });
});

describe('stocktake-api.gs — ยอดตั้งต้น ทีม และสถานะ', () => {
  it('ดึงยอดใหม่ได้ชุดที่ 2 ชุดแรกยังอยู่ในแท็บ หน้าหัวหน้าได้เฉพาะชุดล่าสุด', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    const r2 = api.post({ op: 'st-baseline', t: HEAD, round: id, piles: PILES.slice(0, 1), skus: [], pos: [], lastRow: 510 });
    expect(r2.round).toMatchObject({ set: 2, lastRow: 510 });
    expect(api.ss.tab('ยอดตั้งต้น').getLastRow()).toBe(1 + 3 + 1);
    const h = api.get({ api: 'st-head', round: id, t: HEAD });
    expect(h.piles).toEqual([PILES[0]]);
    expect(h.skus).toEqual([]);   // รายการสินค้าแทนชุดเดิมทั้งชุด
  });

  it('LOT กับ PO ถูกตั้งเป็นข้อความก่อนเขียน ชีตจะไม่ตัด 0 นำหน้าหรือแปลงเป็นตัวเลข', () => {
    const api = loadStocktake();
    ready(api, { start: false });
    const f = api.ss.tab('ยอดตั้งต้น').formats.filter((x) => x.r === 2).map((x) => x.c);
    expect(f).toEqual(expect.arrayContaining([3, 7, 8]));
    expect(f).not.toContain(9);   // ยอดยังเป็นตัวเลข
  });

  it('ยอดตั้งต้นที่ไม่มี Location หรือยอดไม่ใช่ตัวเลข ไม่รับทั้งชุด', () => {
    const api = loadStocktake();
    const id = api.post({ op: 'st-round-save', t: HEAD, round: ROUND }).round.id;
    expect(api.post({ op: 'st-baseline', t: HEAD, round: id, piles: [['', 'A', 'A', '', '', '', 1, 0]] }).error).toMatch(/ไม่ครบ/);
    expect(api.post({ op: 'st-baseline', t: HEAD, round: id, piles: [['R1-01-01', 'A', 'A', '', '', '', '5', 0]] }).error).toMatch(/ไม่ครบ/);
  });

  it('บันทึกทีมซ้ำแทนชุดเดิมของรอบนับนั้น ทีมรอบนับอื่นอยู่ครบ', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 2, teams: [{ id: 'INV9', kind: 'Inventory', zones: ['R1'] }] });
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS.slice(0, 2) });
    const t = api.get({ api: 'st-head', round: id, t: HEAD }).teams;
    expect(t.map((x) => `${x.pass}:${x.id}`).sort()).toEqual(['1:INV1', '1:INV2', '2:INV9']);
    expect(api.get({ api: 'st-head', round: id, t: HEAD }).locs).toHaveLength(4);   // ไม่ส่ง locs = ใช้ชุดเดิม
  });

  it('แถวที่ตั้งไม่นับเก็บในค่าตั้งของรอบ โลยังอยู่ ไม่ส่ง skip = ใช้ค่าเดิม ค่าอื่นของรอบไม่หาย', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS, skip: ['RIB', 'dockload'] });
    let h = api.get({ api: 'st-head', round: id, t: HEAD });
    expect(h.round.settings.skip).toEqual(['RIB', 'DOCKLOAD']);
    expect(h.round.settings.auditMin).toBe(ROUND.settings.auditMin);
    expect(h.locs).toHaveLength(4);
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS });
    h = api.get({ api: 'st-head', round: id, t: HEAD });
    expect(h.round.settings.skip).toEqual(['RIB', 'DOCKLOAD']);
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS, skip: [] });
    expect(api.get({ api: 'st-head', round: id, t: HEAD }).round.settings.skip).toEqual([]);
  });

  it('รหัสทีมซ้ำ หรือประเภทไม่ใช่ Inventory / Audit ไม่รับ', () => {
    const api = loadStocktake();
    const id = api.post({ op: 'st-round-save', t: HEAD, round: ROUND }).round.id;
    expect(api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: [TEAMS[0], TEAMS[0]] }).error).toMatch(/ซ้ำ/);
    expect(api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: [{ id: 'X', kind: 'QA' }] }).error).toMatch(/Inventory หรือ Audit/);
  });

  it('ชื่อที่ขึ้นต้นด้วยเครื่องหมายสูตรถูกตัดออก ไม่กลายเป็นสูตรในชีต', () => {
    const api = loadStocktake();
    const id = api.post({ op: 'st-round-save', t: HEAD, round: ROUND }).round.id;
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: [{ id: 'INV1', kind: 'Inventory', name: '=HYPERLINK("x")', members: ['+สมชาย'] }] });
    const row = api.ss.tab('ทีมและโซน').grid[1];
    expect(row[4]).toBe('HYPERLINK("x")');
    expect(row[5]).toBe('สมชาย');
  });

  it('เริ่มนับไม่ได้ถ้ายังไม่มียอดตั้งต้น ทีม Inventory หรือรายการ Location', () => {
    const api = loadStocktake();
    const id = api.post({ op: 'st-round-save', t: HEAD, round: ROUND }).round.id;
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).error).toMatch(/ยอดตั้งต้น/);
    api.post({ op: 'st-baseline', t: HEAD, round: id, piles: PILES });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).error).toMatch(/ทีม Inventory/);
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).error).toMatch(/Location/);
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS, locs: LOCS });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).round).toMatchObject({ status: 'นับรอบ 1', pass: 1 });
  });

  it('ปิดรอบผ่านการเปลี่ยนสถานะไม่ได้ ต้องอนุมัติด้วย st-close', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'ปิดแล้ว' }).error).toMatch(/ไม่ได้/);
  });

  it('นับรอบ 1 ↔ วิเคราะห์ ได้ แต่ข้ามจากตั้งค่าไปวิเคราะห์ไม่ได้ ระหว่างวิเคราะห์ยังรับผลที่ค้างส่ง', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).error).toMatch(/ไม่ได้/);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).round.status).toBe('วิเคราะห์');
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'ตั้งค่า' }).error).toMatch(/ไม่ได้/);
    expect(api.post({ op: 'st-count', k: HEAD, round: id, items: [item({ uid: 'late-1' })] }).saved).toBe(1);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).round.status).toBe('นับรอบ 1');
  });

  it('ผลสรุป: แทนชุดเดิมของรอบ ตัดสูตร ช่องตัวเลขต้องเป็นตัวเลข บันทึกเวลาไว้ในรอบ', () => {
    const api = loadStocktake();
    const id = ready(api);
    const row = ['R1-01-01', 'AAA001', 'AAA0000000001', '=HYPERLINK("x")', '8', '9900000001', 10, 9, '', '', 9, -1, 'ขาด', 'ขาด 1', 'ทีม 1', 'สมชาย'];
    expect(api.post({ op: 'st-summary', round: id, lines: [row] }).error).toMatch(/รหัสหัวหน้า/);
    expect(api.post({ op: 'st-summary', t: HEAD, round: id, lines: [row.slice(0, 15)] }).error).toMatch(/16 ช่อง/);
    expect(api.post({ op: 'st-summary', t: HEAD, round: id, lines: [[...row.slice(0, 6), '10', ...row.slice(7)]] }).error).toMatch(/ตัวเลข/);
    expect(api.post({ op: 'st-summary', t: HEAD, round: id, lines: [row, row] }).saved).toBe(2);
    const res = api.post({ op: 'st-summary', t: HEAD, round: id, lines: [row], by: 'หัวหน้า' });
    expect(res.saved).toBe(1);
    expect(res.round.settings).toMatchObject({ summaryBy: 'หัวหน้า', summaryRows: 1 });
    const tab = api.ss.tab('ผลสรุป');
    expect(tab.getLastRow()).toBe(2);
    expect(tab.grid[1].slice(0, 5)).toEqual([id, 'R1-01-01', 'AAA001', 'AAA0000000001', 'HYPERLINK("x")']);
    expect(tab.grid[1].slice(7, 10)).toEqual([10, 9, '']);
    expect(tab.grid[1][11]).toBe(9);
  });
});

describe('stocktake-api.gs — แผนรอบ 2 นับรอบ 2 และปิดรอบ', () => {
  const PLAN = [
    ['R1-01-01', 'R1', 'Inv≠Audit 1', 'INV2', ['สมชาย'], 'INV1', 'R'],
    ['B-09-09', 'B-09', 'หัวหน้าเพิ่ม', 'INV1', [], '', 'B'],
  ];
  const ROW = ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 10, 9, 9, 9, -1, 'ขาด', 'ยอดจากรอบ 2', 'ทีม 2', 'มานะ'];
  const analyzing = (api) => { const id = ready(api); api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }); return id; };

  it('แผนรอบ 2: ทำได้หลังปิดรับรอบ 1 ทีมต้องเป็นทีม Inventory รอบ 1 โลซ้ำไม่ได้', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN }).error).toMatch(/หลังปิดรับ/);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' });
    expect(api.post({ op: 'st-plan', round: id, plan: PLAN }).error).toMatch(/รหัสหัวหน้า/);
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, plan: [[...PLAN[0].slice(0, 3), 'AUD1', [], '', 'R']] }).error).toMatch(/ไม่มีทีม Inventory AUD1/);
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, plan: [PLAN[0], PLAN[0]] }).error).toMatch(/ซ้ำ/);
  });

  it('บันทึกแผน: ทีมรอบนับ 2 ได้รายการโล คนเดิม ทีมรอบ 1 อยู่ครบ โลใหม่เพิ่มในแท็บ Location บันทึกซ้ำแทนชุดเดิม', () => {
    const api = loadStocktake();
    const id = analyzing(api);
    const res = api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN, opts: { minQty: 2 }, by: 'หัวหน้าสมมติ' });
    expect(res.error).toBeUndefined();
    expect(res.plan).toEqual([['R1-01-01', 'R1', 'Inv≠Audit 1', 'INV2', ['สมชาย'], 'INV1'], ['B-09-09', 'B-09', 'หัวหน้าเพิ่ม', 'INV1', [], '']]);
    const t2 = res.teams.filter((t) => t.pass === 2);
    expect(t2).toEqual([
      expect.objectContaining({ id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: ['R1-01-01'], locs: 1 }),
      expect.objectContaining({ id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย', 'สมหญิง'], zones: ['B-09-09'], locs: 1 }),
    ]);
    expect(res.teams.filter((t) => t.pass === 1)).toHaveLength(3);
    expect(res.added).toBe(1);
    expect(api.ss.tab('Location').grid.find((r) => r[1] === 'B-09-09')).toEqual([id, 'B-09-09', 'B', 'B-09', 'รอบ 2']);
    expect(res.round.settings).toMatchObject({ r2: { minQty: 2 }, planRows: 2, planBy: 'หัวหน้าสมมติ', auditMin: 20 });
    const again = api.post({ op: 'st-plan', t: HEAD, round: id, plan: [PLAN[0]] });
    expect(again.plan).toHaveLength(1);
    expect(again.added).toBe(0);
    expect(again.teams.filter((t) => t.pass === 2).map((t) => t.id)).toEqual(['INV2']);
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).plan).toHaveLength(1);
  });

  it('สคริปต์รุ่น 11 นับเฉพาะ SKU: มือถือได้แค่รายการ SKU (ไม่มีเหตุผล ไม่มีตัวเลข) · ลิงก์ Audit ได้ planSku', () => {
    const api = loadStocktake();
    const id = analyzing(api);
    expect(api.get({}).v).toBeGreaterThanOrEqual(S.SKU_V);
    const plan = [['R1-01-01', 'R1', '[SKU:AAA001,bbb001] ขาด 2 · เกิน 3', 'INV2', ['สมชาย'], 'INV1', 'R'], PLAN[1]];
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, plan }).error).toBeUndefined();
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).plan[0][2], 'หัวหน้าเห็นเหตุผลเต็ม').toBe('[SKU:AAA001,bbb001] ขาด 2 · เกิน 3');
    const rd = api.get({ api: 'st-round', round: id });
    expect(rd.plan).toEqual([['R1-01-01', ['สมชาย'], 2, ['AAA001', 'BBB001']], ['B-09-09', [], 2, []]]);
    expect(JSON.stringify(rd)).not.toContain('ขาด 2');
    const a = api.post({ op: 'st-look-key', t: HEAD, round: id }).key;
    const v = api.get({ api: 'st-look', round: id, a });
    expect(v.plan).toEqual(['R1-01-01', 'B-09-09']);
    expect(v.planSku).toEqual({ 'R1-01-01': ['AAA001', 'BBB001'] });
    expect(v.plan3Sku).toEqual({});
    expect(JSON.stringify(v)).not.toContain('ขาด 2');
  });

  it('นับรอบ 2: ต้องมีแผนก่อน เปิดแล้วรอบนับเป็น 2 กลับไปนับรอบ 1 ไม่ได้ ปิดรับแล้วกลับมาวิเคราะห์ได้', () => {
    const api = loadStocktake();
    const id = analyzing(api);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 2' }).error).toMatch(/แผน/);
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 2' }).round).toMatchObject({ status: 'นับรอบ 2', pass: 2 });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).round).toMatchObject({ status: 'วิเคราะห์', pass: 2 });
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' }).error).toMatch(/รอบ 2/);
  });

  it('รอบ 2: คนที่นับโลนั้นในรอบ 1 ส่งไม่ได้ คนอื่นส่งได้ หน้ากรอกได้แค่โลกับชื่อที่ห้าม ไม่มีเหตุผล', () => {
    const api = loadStocktake();
    const id = analyzing(api);
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: [['R1-01-01', 'R1', 'ขาด 3', 'INV1', ['สมชาย'], 'INV1', 'R']] });
    const it2 = (o) => item({ pass: 2, ...o });
    expect(api.post({ op: 'st-count', round: id, items: [it2({ uid: 'p2-0', who: 'สมหญิง' })] }).rejected[0].why).toMatch(/รอบนับ 2 ยังไม่เปิด/);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 2' });
    const res = api.post({ op: 'st-count', round: id, items: [it2({ uid: 'p2-1', who: 'สมชาย' }), it2({ uid: 'p2-2', who: 'สมหญิง' }), item({ uid: 'p1-late', who: 'สมชาย' })] });
    expect(res.saved).toBe(2);
    expect(res.rejected).toEqual([{ uid: 'p2-1', why: 'สมชาย นับโล R1-01-01 ในรอบ 1 แล้ว ให้คนอื่นนับ' }]);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.plan, 'ช่องที่ 3 = รอบนับของแผน · ช่องที่ 4 = SKU ที่นับเฉพาะ (ว่าง = ทั้งโล)').toEqual([['R1-01-01', ['สมชาย'], 2, []]]);
    expect(JSON.stringify(view)).not.toContain('ขาด 3');
    expect(view.teams.find((t) => t.pass === 2)).toMatchObject({ id: 'INV1', zones: ['R1-01-01'] });
  });

  it('ปิดรอบ: ต้องมีชื่อคนอนุมัติ ทำได้หลังปิดรับรอบ 1 เก็บยอดสุดท้ายในผลสรุป หน้าหัวหน้าได้ผลสรุปกลับไป', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [ROW] }).error).toMatch(/หลังปิดรับ/);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' });
    expect(api.post({ op: 'st-close', t: HEAD, round: id, lines: [ROW] }).error).toMatch(/ชื่อคนอนุมัติ/);
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [ROW.slice(0, 15)] }).error).toMatch(/16 ช่อง/);
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [] }).error).toMatch(/ไม่มียอดสุดท้าย/);
    const res = api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', by: 'เครื่องหัวหน้า', lines: [ROW], totals: { lines: 1, adjLines: 1, book: 10, final: 9, plus: 0, minus: 1, net: -1, junk: 'x' } });
    expect(res.round).toMatchObject({ status: 'ปิดแล้ว', approvedBy: 'หัวหน้าสมมติ' });
    expect(res.round.approvedAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(res.round.settings.closeTotals).toEqual({ lines: 1, adjLines: 1, book: 10, final: 9, plus: 0, minus: 1, net: -1 });
    const head = api.get({ api: 'st-head', t: HEAD, round: id });
    expect(head.sum).toEqual([ROW]);
    expect(api.ss.tab('รอบนับ').grid[1].slice(15, 17)).toEqual(['หัวหน้าสมมติ', res.round.approvedAt]);
  });

  it('ปิดแล้ว: ส่งผลนับ แผน ทีม สถานะ ยอดตั้งต้น และอนุมัติซ้ำ ไม่ได้ทั้งหมด หน้ากรอกขึ้นว่าปิดแล้ว', () => {
    const api = loadStocktake();
    const id = analyzing(api);
    api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [ROW] });
    expect(api.post({ op: 'st-count', round: id, items: [item({ uid: 'after' })] }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-baseline', t: HEAD, round: id, piles: PILES }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-summary', t: HEAD, round: id, lines: [ROW] }).error).toMatch(/ปิดแล้ว/);
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'คนอื่น', lines: [ROW] }).error).toMatch(/อนุมัติโดย หัวหน้าสมมติ/);
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id } }).error).toMatch(/ปิดแล้ว/);
    expect(api.get({ api: 'st-round', round: id }).round.status).toBe('ปิดแล้ว');
  });
});

describe('stocktake-api.gs — ใครเปิดโลไหนอยู่ (กันสองคนนับโลเดียวกัน)', () => {
  const op = (api, o) => api.post({ op: 'st-open', round: 'ST1', pass: 1, kind: 'Inventory', ...o });

  it('คนที่สองเปิดโลเดียวกัน เห็นคนแรก · คนแรกไม่เห็นตัวเอง', () => {
    const api = loadStocktake();
    expect(op(api, { device: 'd1', who: 'สมชาย', loc: 'r1-01-01' }).others).toEqual([]);
    expect(op(api, { device: 'd2', who: 'สมหญิง', loc: 'R1-01-01' }).others).toEqual([{ who: 'สมชาย', ago: 0 }]);
    expect(op(api, { device: 'd1', who: 'สมชาย', loc: 'R1-01-01' }).others).toEqual([{ who: 'สมหญิง', ago: 0 }]);
  });

  it('ไปโลอื่นหรือออกจากโล โลเดิมว่าง · คนละรอบนับ / Audit ไม่นับว่าซ้ำ · ชื่อเดียวกันสองเครื่องไม่เตือน', () => {
    const api = loadStocktake();
    op(api, { device: 'd1', who: 'สมชาย', loc: 'R1-01-01' });
    op(api, { device: 'd1', who: 'สมชาย', loc: 'R1-01-02' });
    expect(op(api, { device: 'd2', who: 'สมหญิง', loc: 'R1-01-01' }).others).toEqual([]);
    op(api, { device: 'd2', who: 'สมหญิง', loc: '' });
    expect(op(api, { device: 'd3', who: 'มานะ', loc: 'R1-01-01' }).others).toEqual([]);
    expect(op(api, { device: 'd4', who: 'วิไล', kind: 'Audit', loc: 'R1-01-02' }).others).toEqual([]);
    expect(op(api, { device: 'd5', who: 'ปรีชา', pass: 2, loc: 'R1-01-02' }).others).toEqual([]);
    expect(op(api, { device: 'd6', who: 'สมชาย', loc: 'R1-01-02' }).others).toEqual([]);
  });

  it('เปิดค้างเกิน 15 นาทีถือว่าออกไปแล้ว · บอกกี่นาทีก่อน · ไม่แตะชีต', () => {
    const api = loadStocktake();
    let t = 1_800_000_000_000;
    api.ctx.now_ = () => t;
    op(api, { device: 'd1', who: 'สมชาย', loc: 'R1-01-01' });
    t += 4 * 60000;
    expect(op(api, { device: 'd2', who: 'สมหญิง', loc: 'R1-01-01' }).others).toEqual([{ who: 'สมชาย', ago: 4 }]);
    t += 16 * 60000;
    expect(op(api, { device: 'd3', who: 'มานะ', loc: 'R1-01-01' }).others).toEqual([]);
    expect(api.lock.waits).toBe(0);
    expect(api.ss.getSheets().length).toBe(0);
  });

  it('ต้องมีรหัสลิงก์ถ้าตั้งไว้ และต้องบอกรอบกับเครื่อง', () => {
    expect(op(loadStocktake({ count: 'nab' }), { device: 'd1', loc: 'R1-01-01' }).error).toMatch(/ลิงก์นับไม่ถูก/);
    expect(op(loadStocktake(), { device: '', loc: 'R1-01-01' }).error).toBeTruthy();
  });
});

describe('stocktake-api.gs — หน้ากรอกของคนนับ', () => {
  it('หน้ากรอกไม่ได้ยอดในสมุดเลย ไม่มีช่องยอดแม้แต่ช่องเดียว', () => {
    const api = loadStocktake();
    const id = ready(api);
    const v = api.get({ api: 'st-round', round: id });
    expect(v.piles).toBeUndefined();
    expect(v.countKey).toBeUndefined();
    expect(v.round.lastRow).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/"qty"|ยอดในสมุด/);
    expect(v.locs).toEqual([['R1-01-01', 'R1'], ['R1-01-02', 'R1'], ['A-01-01', 'A-01'], ['A-01-02', 'A-01']]);
    expect(v.round.auditMin).toBe(20);
    expect(v.skus).toEqual([['AAA001', 'AAA0000000001', 'ที่นอนสมมติ']]);
  });

  it('ทุกคำตอบบอกรุ่นสคริปต์ ตรงกับรุ่นที่หน้าเว็บต้องใช้ · ไม่มีเลขรุ่น = รุ่นเก่า', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.get({ api: 'st-round', round: id }).v).toBeGreaterThanOrEqual(S.API_V);   // สคริปต์ใหม่กว่าได้ (ลิงก์ Audit รุ่น 8 ไม่บังคับ)
    expect(api.get({ api: 'st-head', round: id, t: HEAD }).v).toBeGreaterThanOrEqual(S.API_V);
    expect(api.post({ op: 'ไม่มี' })).toMatchObject({ error: expect.any(String), v: S.KEEP_V });
    expect(S.oldScript(api.get({ api: 'st-round', round: id }))).toBe(null);
    expect(S.oldScript({ app: 'stocktake' })).toEqual({ have: 0, need: S.API_V });
    expect(S.oldScript({ v: S.API_V - 1 })).toEqual({ have: S.API_V - 1, need: S.API_V });
    expect(S.oldScript(null)).toBe(null);
  });

  it('PO เก็บ SKU กับ LOT ที่เคยรับ ส่งให้หน้ากรอกเป็นรายการ (ไม่มียอด) หัวตารางชีตเก่าถูกเขียนใหม่ให้ครบ', () => {
    const api = loadStocktake();
    const id = ready(api);
    const sheet = api.ss.getSheetByName('รายการสินค้า');
    sheet.getRange(1, 1, 1, 7).setValues([['รหัสรอบ', 'ชนิด', 'รหัส', 'รหัสเต็ม / Supplier', 'ชื่อสินค้า', '', '']]);
    api.post({ op: 'st-baseline', t: HEAD, round: id, piles: PILES, skus: [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ']],
      pos: [['9900000001', 'ผู้ผลิต ก สมมติ', ['AAA0000000001', 'BBB0000000001'], ['8', '9'], '2026-10-02'], ['9900000002', '', [], [], 'เมื่อวาน'], ['9900000003', 'ค']] });
    const v = api.get({ api: 'st-round', round: id });
    /* ช่องท้าย = วันรับแรกของ PO (บอกปีของ LOT) ไม่ใช่วันที่ = '' */
    expect(v.pos).toEqual([
      ['9900000001', 'ผู้ผลิต ก สมมติ', ['AAA0000000001', 'BBB0000000001'], ['8', '9'], '2026-10-02'],
      ['9900000002', '', [], [], ''],
      ['9900000003', 'ค', [], [], ''],
    ]);
    expect(sheet.getRange(1, 1, 1, 7).getValues()[0].slice(4)).toEqual(['ชื่อสินค้า / วันรับแรกของ PO', 'SKU ที่เคยรับ', 'LOT ที่เคยรับ']);
  });

  it('ตั้ง COUNT_TOKEN แล้ว ลิงก์ที่ไม่มีรหัสใช้ไม่ได้ รหัสหัวหน้าใช้แทนได้', () => {
    const api = loadStocktake({ count: 'nab' });
    const id = ready(api);
    expect(api.get({ api: 'st-round', round: id }).error).toMatch(/ลิงก์นับไม่ถูก/);
    expect(api.get({ api: 'st-round', round: id, k: 'nab' }).round.id).toBe(id);
    expect(api.get({ api: 'st-round', round: id, k: HEAD }).round.id).toBe(id);
    expect(api.get({ api: 'st-head', round: id, t: HEAD }).countKey).toBe('nab');
  });

  it('ยังไม่เริ่มนับ ส่งผลนับไม่ได้', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    expect(api.post({ op: 'st-count', round: id, items: [item({ uid: 'a1' })] }).error).toMatch(/ยังไม่เปิดนับ/);
  });

  it('ส่งชุดเดิมซ้ำ (เน็ตหลุดก่อนได้คำตอบ) แถวไม่ถูกเขียนซ้ำ', () => {
    const api = loadStocktake();
    const id = ready(api);
    const items = [item({ uid: 'd1-a' }), item({ uid: 'd1-b', loc: 'R1-01-02', qty: 0, type: 'ว่าง' })];
    expect(api.post({ op: 'st-count', round: id, device: 'd1', items })).toMatchObject({ saved: 2, dup: 0 });
    expect(api.post({ op: 'st-count', round: id, device: 'd1', items })).toMatchObject({ saved: 0, dup: 2 });
    expect(api.ss.tab('บันทึกนับ').getLastRow()).toBe(3);
  });

  it('หลายเครื่องส่งพร้อมกัน แถวต่อกันครบ ไม่มีแถวไหนทับกัน และทุกครั้งเขียนภายใต้ล็อก', () => {
    const api = loadStocktake();
    const id = ready(api);
    const before = api.lock.waits;
    for (let d = 1; d <= 15; d++) {
      const items = Array.from({ length: 10 }, (_, i) => item({ uid: `dev${d}-${i}`, who: `คน${d}`, qty: i }));
      expect(api.post({ op: 'st-count', round: id, device: `dev${d}`, items }).saved).toBe(10);
    }
    const uids = api.ss.tab('บันทึกนับ').grid.slice(1).map((r) => r[14]);
    expect(uids).toHaveLength(150);
    expect(new Set(uids).size).toBe(150);
    expect(api.lock.waits - before).toBe(15);
    expect(api.lock.held).toBe(false);
  });

  it('แถวที่ผิด (ทีมไม่มี จำนวนติดลบ ไม่มี SKU ยกเลิกไม่บอกแถว) ถูกตีกลับทีละแถว แถวที่ถูกในชุดเดียวกันยังเข้า', () => {
    const api = loadStocktake();
    const id = ready(api);
    const res = api.post({
      op: 'st-count', round: id, items: [
        item({ uid: 'ok' }),
        item({ uid: 'x1', team: 'INV99' }),
        item({ uid: 'x2', qty: -1 }),
        item({ uid: 'x3', sku: '', long: '' }),
        item({ uid: 'x4', type: 'ยกเลิก', ref: '' }),
        item({ uid: 'x5', pass: 2 }),
        item({ uid: '' }),
      ],
    });
    expect(res.saved).toBe(1);
    expect(res.rejected.map((r) => r.uid)).toEqual(['x1', 'x2', 'x3', 'x4', 'x5', '']);
    expect(res.rejected[4].why).toMatch(/รอบนับ 2 ยังไม่เปิด/);
  });

  it('แก้กองเป็นแถวใหม่ที่ชี้แถวเดิม แถวเดิมยังอยู่ครบ', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'p1', qty: 10 })] });
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'p2', qty: 12, ref: 'p1' }), item({ uid: 'p3', type: 'ยกเลิก', ref: 'p2', qty: '' })] });
    const g = api.ss.tab('บันทึกนับ').grid;
    expect(g.slice(1).map((r) => [r[14], r[11], r[12], r[13]])).toEqual([['p1', 10, 'นับ', ''], ['p2', 12, 'นับ', 'p1'], ['p3', '', 'ยกเลิก', 'p2']]);
  });

  it('คำตอบตอนส่งมีแถวของทีมตัวเองที่ใหม่กว่า since เท่านั้น ไม่เห็นตัวเลขของ Audit', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'aud', team: 'AUD1', who: 'วิไล', qty: 9 })] });
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'mate', who: 'สมหญิง', loc: 'R1-01-02', qty: 4 })] });
    const res = api.post({ op: 'st-count', round: id, team: 'INV1', since: 0, items: [item({ uid: 'me' })] });
    expect(res.rows.map((r) => r[14])).toEqual(['mate', 'me']);
    expect(res.last).toBe(4);
    const mine = api.get({ api: 'st-mine', round: id, team: 'INV1', since: 3 });
    expect(mine.rows.map((r) => r[14])).toEqual(['me']);
    expect(api.get({ api: 'st-mine', round: id }).error).toMatch(/ทีม/);
  });

  it('หัวหน้าอ่านต่อจากแถวที่ since ได้ทุกทีม', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'a' }), item({ uid: 'b', team: 'AUD1' })] });
    const all = api.get({ api: 'st-log', round: id, since: 0, t: HEAD });
    expect(all.rows.map((r) => r[14])).toEqual(['a', 'b']);
    expect(all.rows[0]).toEqual([2, expect.any(Number), 1, 'INV1', 'Inventory', 'สมชาย', 'R1-01-01', 'AAA001', 'AAA0000000001', '8', '9900000001', 10, 'นับ', '', 'a', '10:00']);
    expect(api.get({ api: 'st-log', round: id, since: 2, t: HEAD }).rows.map((r) => r[14])).toEqual(['b']);
    expect(api.get({ api: 'st-log', round: id, since: 3, t: HEAD }).rows).toEqual([]);
  });
});

/* ── ตรรกะของหน้าเว็บ ─────────────────────────────────────────────────── */

/** โหลด tx-api.gs ตัวจริงกับแถวสมุดสมมติ ไว้เทียบยอดกับ WmsStocktake.baseline */
function txApi(rows) {
  const HEADS = ['SKU', 'SKU', 'Product Name', 'LOT', 'PO.', 'Location เบิก', 'Location รับ', 'QTY', 'รับ/เบิก', 'Note', 'Status', 'NAME'];
  const grid = [HEADS, ...rows];
  const sheet = {
    getLastRow: () => grid.length, getLastColumn: () => HEADS.length, getSheetId: () => 1, getName: () => 'Transaction',
    getRange: (r, c, nr, nc) => ({ getValues: () => grid.slice(r - 1, r - 1 + nr).map((x) => x.slice(c - 1, c - 1 + nc)) }),
  };
  const ss = {
    getSheets: () => [sheet], getSheetByName: () => null, getSpreadsheetTimeZone: () => 'UTC',
    getUrl: () => 'https://docs.example/d/1/edit',
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
  };
  vm.createContext(ctx);
  vm.runInContext(TX, ctx);
  return ctx;
}

const L = (o) => [o.sku ?? 'AAA001', o.long ?? `L-${o.sku ?? 'AAA001'}`, 'สินค้าสมมติ', o.lot ?? 8, o.po ?? 9900000001,
  o.from ?? '', o.to ?? '', o.qty ?? 1, o.type ?? 'รับ', o.note ?? 'โอนย้าย', o.status ?? '', 'สมมติ'];

describe('WmsStocktake.baseline — ยอดตั้งต้นตรงกับ tx-api.gs ทุกกอง', () => {
  it('รับ ขาย ย้าย ติดลบ LOT เป็นข้อความ/ตัวเลข และ Location พิมพ์เล็กใหญ่ต่างกัน ได้ยอดเท่าหน้าสต๊อกราย Location', () => {
    const rows = [
      L({ to: 'R1-01-01', qty: 10 }),
      L({ to: 'r1-01-01', qty: 2, lot: '8' }),             // LOT ข้อความ "8" กับตัวเลข 8 คือกองเดียวกัน
      L({ from: 'R1-01-01', to: 'A-01-01', qty: 3, type: 'เบิก', status: 'เปิด' }),
      L({ from: 'A-01-01', qty: 1, type: 'ขาย', note: '01/11/2026' }),
      L({ from: 'A-01-01', qty: 5, type: 'ขาย', note: '02/11/2026' }),   // ขายเกิน → ติดลบ
      L({ sku: 'BBB001', to: 'R1-01-02', qty: 4, po: 9900000002 }),
      L({ sku: 'BBB001', from: 'R1-01-02', to: 'R1-01-03', qty: 4, type: 'รับ' }),   // ประเภทรับ: ไม่หักต้นทาง แบบเดียวกับสูตรชีต
      L({ sku: 'CCC001', to: 'QA', qty: 7, lot: '' }),
      L({ sku: 'CCC001', from: 'QA', qty: 7, type: 'เบิก' }),   // หมดเป็น 0 ไม่ส่ง
    ];
    const tx = txApi(rows);
    const sum = tx.summary_();
    const want = sum.keys.map((k) => {
      const s = sum.skus[k[0]];
      return `${String(sum.locs[k[3]]).toUpperCase()}|${s[1]}|${k[1] === '' ? '' : String(k[1])}|${k[2]}|${k[4]}|${k[5]}`;
    }).sort();
    const b = S.baseline(JSON.parse(JSON.stringify(tx.fifo_())));
    const got = b.piles.map((p) => `${p[0]}|${p[2]}|${p[4]}|${p[5]}|${p[6]}|${p[7]}`).sort();
    expect(got).toEqual(want);
    expect(got).toContain('A-01-01|L-AAA001|8|9900000001|-3|1');
    expect(b.lastRow).toBe(10);
  });

  it('สมุดสมมติทั้งคลัง: ทุกกองมี SKU และ Location และไม่มีกองยอด 0', () => {
    const b = S.baseline(fakeFifo(), (po) => `sup-${po}`);
    expect(b.piles.length).toBeGreaterThan(40);
    expect(b.piles.every((p) => p[0] && p[2] && p[6] !== 0)).toBe(true);
    expect(b.pos[0].slice(0, 2)).toEqual(['9900000001', 'sup-9900000001']);
    expect(b.locs.find((l) => l.loc === 'DOCKLOAD').piles).toBe(0);
  });

  it('PO บอก SKU กับ LOT ที่เคยรับ (ไม่มียอด) ทุกกองในสมุดอยู่ใน PO ของตัวเอง', () => {
    const b = S.baseline(fakeFifo());
    const po = new Map(b.pos.map((p) => [p[0], p]));
    expect(b.pos.every((p) => Array.isArray(p[2]) && Array.isArray(p[3]))).toBe(true);
    expect(b.pos[0][2].length).toBeGreaterThan(0);
    for (const p of b.piles.filter((x) => x[5])) {
      expect(po.get(p[5])[2], `${p[0]} ${p[2]} PO ${p[5]}`).toContain(p[2]);
      if (p[4]) expect(po.get(p[5])[3], `${p[0]} LOT ${p[4]} PO ${p[5]}`).toContain(p[4]);
    }
    expect(b.pos.flat(2).some((x) => typeof x === 'number')).toBe(false);
  });
});

describe('WmsStocktake — Location โซน แถว', () => {
  it('แยกโซน แถว ชั้นจากชื่อ Location', () => {
    expect(S.parseLoc('R1-03-02')).toEqual({ zone: 'R', group: 'R1', level: 2 });
    expect(S.parseLoc('r12-01-04')).toEqual({ zone: 'R', group: 'R12', level: 4 });
    expect(S.parseLoc('A-01-05')).toEqual({ zone: 'A', group: 'A-01', level: 0 });
    expect(S.parseLoc('S-02-01').group).toBe('S-02');
    expect(S.parseLoc('QA')).toEqual({ zone: 'QA', group: 'QA', level: 0 });
    expect(S.parseLoc('DOCKLOAD')).toEqual({ zone: 'อื่นๆ', group: 'อื่นๆ', level: 0 });
  });

  it('เรียงตามทางเดิน: แร็คก่อนพื้น เลขเรียงแบบตัวเลข', () => {
    const list = ['A-02-01', 'R10-01-01', 'QA', 'R2-01-02', 'DOCKLOAD', 'A-01-03', 'R2-01-01', 'S-01-01'];
    expect(list.sort(S.locCmp)).toEqual(['R2-01-01', 'R2-01-02', 'R10-01-01', 'A-01-03', 'A-02-01', 'S-01-01', 'QA', 'DOCKLOAD']);
    expect(['A-01', 'R10', 'อื่นๆ', 'R2', 'QA'].sort(S.groupCmp)).toEqual(['R2', 'R10', 'A-01', 'QA', 'อื่นๆ']);
  });

  it('รายการโล: โลที่มีของ + ที่เก็บจริงที่ว่าง + ที่วางเพิ่ม ไม่เอาชื่อแปลกที่ว่าง', () => {
    const base = { locs: [{ loc: 'R1-01-01', piles: 2 }, { loc: 'R1-01-02', piles: 0 }, { loc: 'R1-0l-03', piles: 0 }, { loc: 'OFFICE', piles: 1 }] };
    const list = S.locations(base, S.parseLocList('R1-01-09\nr1-01-01\n\nR1-01-10, R1-01-11'));
    expect(list.map((l) => `${l.loc}:${l.src}`)).toEqual([
      'R1-01-01:สมุด', 'R1-01-02:สมุด (ว่าง)', 'R1-01-09:เพิ่มเอง', 'R1-01-10:เพิ่มเอง', 'R1-01-11:เพิ่มเอง', 'OFFICE:สมุด',
    ]);
  });

  it('แบ่งอัตโนมัติ: ทุกแถวมีทีม แถวติดกันอยู่ทีมเดียวกัน จำนวนโลใกล้กัน', () => {
    const g = S.groups(S.locations(S.baseline(fakeFifo())));
    const split = S.autoSplit(g, ['T1', 'T2', 'T3']);
    expect(g.every((x) => split[x.group])).toBe(true);
    const seq = g.map((x) => split[x.group]);
    expect(seq.filter((t, i) => i && t !== seq[i - 1])).toHaveLength(2);   // เปลี่ยนทีมแค่ 2 ครั้ง = ติดกัน
    const n = (t) => g.filter((x) => split[x.group] === t).reduce((s, x) => s + x.n, 0);
    const sizes = ['T1', 'T2', 'T3'].map(n);
    const biggest = Math.max(...g.map((x) => x.n));
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(biggest);
  });
});

describe('WmsStocktake — บันทึกนับในเครื่อง', () => {
  const e = (o) => ({ pass: 1, team: 'INV1', kind: 'Inventory', who: 'สมชาย', loc: 'R1-01-01', long: 'A', qty: 1, type: 'นับ', ...o });

  it('แก้ซ้อนแก้เหลือตัวล่าสุด ยกเลิกแล้วหายไป แถวว่างนับเป็นไปแล้ว', () => {
    const list = [e({ uid: 'a', qty: 5 }), e({ uid: 'b', qty: 6, ref: 'a' }), e({ uid: 'c', qty: 7, ref: 'b' }),
      e({ uid: 'd' }), e({ uid: 'x', type: 'ยกเลิก', ref: 'd' }), e({ uid: 'v', loc: 'R1-01-02', type: 'ว่าง', qty: 0 })];
    expect(S.effective(list).map((x) => x.uid)).toEqual(['c', 'v']);
    expect(S.atLoc(list, 'r1-01-01', 'INV1').map((x) => x.qty)).toEqual([7]);
  });

  it('ส่งแล้วเอาออกจากคิว แถวที่ถูกตีกลับแยกไว้พร้อมเหตุผล ไม่หาย', () => {
    const out = [e({ uid: 'a' }), e({ uid: 'b' }), e({ uid: 'c' })];
    const sent = S.batch(out, 2);
    const res = S.ack(out, sent, { rejected: [{ uid: 'b', why: 'ไม่มีทีม' }] });
    expect(res.outbox.map((x) => x.uid)).toEqual(['c']);
    expect(res.rejected).toEqual([expect.objectContaining({ uid: 'b', why: 'ไม่มีทีม' })]);
  });

  it('รวมแถวจากสคริปต์กับในเครื่อง ไม่ซ้ำ', () => {
    expect(S.merge([e({ uid: 'a' })], [e({ uid: 'a' }), e({ uid: 'b' })]).map((x) => x.uid)).toEqual(['a', 'b']);
  });

  it('รหัสแถวไม่ซ้ำแม้กดเร็วในมิลลิวินาทีเดียวกัน', () => {
    const ids = new Set(Array.from({ length: 500 }, () => S.uid('dev1', 1700000000000)));
    expect(ids.size).toBe(500);
  });

  it('ความคืบหน้า: โลที่นับแล้ว ทีม และ Audit ต่ำกว่า 20% ขึ้นเตือน', () => {
    const locs = S.locations({ locs: [], }, ['R1-01-01', 'R1-01-02', 'R1-01-03', 'R1-01-04', 'R1-01-05', 'A-01-01', 'A-01-02']);
    const teams = TEAMS.map((t) => ({ ...t, pass: 1 }));
    const entries = [
      e({ uid: '1', loc: 'R1-01-01' }), e({ uid: '2', loc: 'R1-01-02', type: 'ว่าง' }),
      e({ uid: '3', loc: 'A-01-01', team: 'INV2', who: 'มานะ' }),
      e({ uid: '4', loc: 'A-01-01', team: 'AUD1', kind: 'Audit', who: 'วิไล' }),
      e({ uid: '5', loc: 'R1-01-03' }), e({ uid: '6', type: 'ยกเลิก', ref: '5' }),
      e({ uid: '7', loc: 'X-99' }),
    ];
    const p = S.progress(locs, teams, entries, { auditMin: 20 });
    expect(p).toMatchObject({ total: 7, done: 3, pct: 43 });
    const r1 = p.groups.find((g) => g.group === 'R1');
    expect(r1).toMatchObject({ n: 5, done: 2, team: 'INV1', auditDone: 0, auditPct: 0, auditLow: true });
    expect(r1.left).toEqual(['R1-01-03', 'R1-01-04', 'R1-01-05']);
    expect(p.groups.find((g) => g.group === 'A-01')).toMatchObject({ auditDone: 1, auditPct: 50, auditLow: false });
    expect(p.teams.find((t) => t.id === 'AUD1')).toMatchObject({ n: 7, done: 1, pct: 14 });
    expect(p.audit).toMatchObject({ n: 7, done: 1, pct: 14, min: 20 });
    expect(p.extra).toEqual([{ loc: 'X-99', n: 1 }]);
  });

  it('ทีมเห็นเฉพาะโลในแถวของตัวเอง เรียงตามทางเดิน', () => {
    expect(S.teamLocs(TEAMS[1], [['A-01-02', 'A-01'], ['R1-01-01', 'R1'], ['A-01-01', 'A-01']]).map((l) => l.loc)).toEqual(['A-01-01', 'A-01-02']);
  });

  it('บัญชีเดินคู่ทีม Inventory = ได้แถวเหมือนกันทุกแถว (ไม่ได้เก็บแยกในชีต)', () => {
    const teams = [
      { id: 'INV1', kind: 'Inventory', name: 'ทีม 1', zones: ['R1', 'R1 บน'], pass: 1 },
      { id: 'INV2', kind: 'Inventory', name: 'ทีม 2', zones: ['A-01', 'A-02'], pass: 1 },
      { id: 'AUD1', kind: 'Audit', name: 'บัญชี ก', zones: ['r1 บน', 'R1'], pass: 1 },   // ลำดับ/ตัวพิมพ์ต่างกันได้
      { id: 'AUD2', kind: 'Audit', name: 'บัญชี ข', zones: ['A-01'], pass: 1 },          // ได้ไม่ครบทุกแถว = สุ่มเอง
      { id: 'AUD3', kind: 'Audit', name: 'บัญชี ค', zones: [], pass: 1 },
      { id: 'INV9', kind: 'Inventory', name: 'ทีมรอบ 2', zones: ['A-01'], pass: 2 },
    ];
    const p = S.pairOf(teams, 1);
    expect(Object.keys(p)).toEqual(['AUD1']);
    expect(p.AUD1.id).toBe('INV1');
    /* รอบ 2 ดูเฉพาะทีมรอบ 2 */
    expect(S.pairOf(teams.concat([{ id: 'AUD9', kind: 'Audit', name: 'x', zones: ['A-01'], pass: 2 }]), 2).AUD9.id).toBe('INV9');
    /* บัญชีเดินคู่เห็นโลเดียวกับทีมคู่ เรียงทางเดินเหมือนกัน */
    const list = [['R1-01-02', 'R1'], ['R1-03-01', 'R1 บน'], ['R1-01-01', 'R1'], ['A-01-01', 'A-01']];
    expect(S.teamLocs(teams[2], list)).toEqual(S.teamLocs(teams[0], list));
  });
});

describe('บัญชีเดินคู่ทีม Inventory — สคริปต์ หน้าหัวหน้า หน้ากรอก', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');

  it('บันทึกทีมแบบเดินคู่ผ่านสคริปต์ตัวจริง แล้วหน้ากรอกอ่านคู่ได้ (ไม่ต้องเปลี่ยนสคริปต์)', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    const teams = TEAMS.slice(0, 2).concat([
      { id: 'AUD1', kind: 'Audit', name: 'บัญชี ก', members: ['บัญชี ก'], zones: ['R1'], locs: 2 },
      { id: 'AUD2', kind: 'Audit', name: 'บัญชี ข', members: ['บัญชี ข'], zones: ['A-01'], locs: 2 },
    ]);
    expect(api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams, locs: LOCS }).error).toBeUndefined();
    const h = api.get({ api: 'st-head', t: HEAD, round: id });
    const p = S.pairOf(h.teams, 1);
    expect([p.AUD1.id, p.AUD2.id]).toEqual(['INV1', 'INV2']);
  });

  it('หน้าหัวหน้ามีปุ่มเดินคู่ ช่องเดินคู่ต่อคน และแถวของทีมคู่ตามคู่เสมอ', () => {
    expect(IDX).toContain('data-auto="pair"');
    expect(IDX).toContain('data-pair="${i}"');
    expect(IDX).toContain('function syncPairs(d)');
    expect(IDX).toContain("function touch(msg) { syncPairs(D());");
    expect(IDX).toContain('pair: pairs[t.id] ? pairs[t.id].id');
  });

  it('หน้ากรอก: บัญชีเดินคู่นับทุกโลเหมือนทีม Inventory ไม่ใช่ข้อความสุ่ม', () => {
    expect(CNT).toContain('function pairInv()');
    expect(CNT).toContain('function isSample() { return isAudit() && !pairInv(); }');
    expect(CNT).toContain('บัญชีเดินคู่ <b>${esc(pair.name)}</b>');
    expect(CNT).not.toMatch(/const audit = isAudit\(\);/);
  });
});

describe('WmsStocktake — ช่องพิมพ์และลิงก์', () => {
  const SK = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['AAA010', 'AAA0000000010', 'ที่นอนอีกรุ่น'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์ AAA']];

  it('SKU ที่ขึ้นต้นตรงมาก่อน ชื่อที่มีคำนี้มาท้าย', () => {
    expect(S.skuSearch(SK, 'aaa0').map((s) => s[0])).toEqual(['AAA001', 'AAA010']);
    expect(S.skuSearch(SK, 'AAA').map((s) => s[0])).toEqual(['AAA001', 'AAA010', 'BBB001']);
    expect(S.skuSearch(SK, '')).toEqual([]);
    expect(S.skuExact(SK, ' aaa0000000010 ')[0]).toBe('AAA010');
    expect(S.skuExact(SK, 'AAA00')).toBe(null);
  });

  it('ช่องกรอกที่ยังไม่ได้บันทึก: กองใหม่มีอะไรพิมพ์ไว้ / กองที่แก้ต่างจากเดิม', () => {
    const blank = { sku: '', long: '', lot: '', po: '', qty: '' };
    expect(S.formDirty(blank, null)).toBe(false);
    expect(S.formDirty({ ...blank, sku: '  ' }, null)).toBe(false);
    expect(S.formDirty({ ...blank, sku: 'AAA001' }, null)).toBe(true);
    expect(S.formDirty({ ...blank, qty: '5' }, null)).toBe(true);
    expect(S.formDirty(undefined, null)).toBe(false);
    const pile = { sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 10 };
    const same = { sku: 'aaa001', lot: ' 8', po: '9900000001', qty: '10' };
    expect(S.formDirty(same, pile)).toBe(false);
    expect(S.formDirty({ ...same, sku: 'AAA0000000001' }, pile)).toBe(false);
    expect(S.formDirty({ ...same, qty: '1,0' }, pile)).toBe(false);
    expect(S.formDirty({ ...same, qty: '12' }, pile)).toBe(true);
    expect(S.formDirty({ ...same, lot: '9' }, pile)).toBe(true);
    expect(S.formDirty({ ...same, po: '9900000002' }, pile)).toBe(true);
    expect(S.formDirty({ ...same, sku: 'BBB001' }, pile)).toBe(true);
  });

  it('เตือนตอนกรอก: ไม่ใส่ LOT / PO, ไม่มี PO นี้, PO ไม่เคยรับ SKU นี้, LOT ไม่ตรงกับ PO', () => {
    const SK = [['AAA001', 'AAA0000000001', 'ก'], ['BBB001', 'BBB0000000001', 'ข'], ['CCC001', 'CCC0000000001', 'ค']];
    const PO = [['9900000001', 'ผู้ผลิต ก', ['AAA0000000001', 'BBB0000000001'], ['8', '9']], ['9900000002', '', [], []]];
    const w = (o, typing) => S.pileWarn({ sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', ...o }, PO, SK, typing);
    expect(w({})).toEqual([]);
    expect(w({ sku: 'aaa001', long: '', po: ' 9900000001 ' })).toEqual([]);
    expect(w({ lot: '', po: '' })).toEqual(['ไม่ได้ใส่ LOT และ PO (ไม่มีป้าย ให้ใส่ 0)']);
    expect(w({ lot: '' })).toEqual(['ไม่ได้ใส่ LOT (ไม่มีป้าย ให้ใส่ 0)']);
    expect(w({ po: '' })).toEqual(['ไม่ได้ใส่ PO (ไม่มีป้าย ให้ใส่ 0)']);
    expect(w({ lot: '', po: '' }, true)).toEqual([]);
    expect(w({ lot: '0', po: '0' })).toEqual([]);
    expect(w({ po: '9900000009' })).toEqual(['ไม่พบ PO 9900000009 ในสมุด']);
    expect(w({ po: '990' }, true)).toEqual([]);
    expect(w({ sku: 'CCC001', long: 'CCC0000000001' })).toEqual(['PO 9900000001 ไม่เคยรับ CCC001 (เคยรับ AAA001, BBB001)']);
    expect(w({ lot: '7' })).toEqual(['LOT 7 ไม่ตรงกับ PO 9900000001 (PO นี้มี LOT 8, 9)']);
    expect(w({ sku: 'CCC001', long: 'CCC0000000001', lot: '7' })).toHaveLength(2);
    expect(w({ sku: 'CCC001', long: 'CCC0000000001', po: '9900000002', lot: '1' })).toEqual([]);
    expect(S.pileWarn({ sku: 'X', lot: '1', po: '9900000001' }, [['9900000001', 'ก']], SK)).toEqual([]);
    expect(S.pileWarn({ sku: 'X', lot: '1', po: '1' }, [], SK)).toEqual([]);
  });

  it('PO ขึ้นต้นด้วยที่พิมพ์ พร้อมชื่อ Supplier', () => {
    expect(S.poSearch([['9900000001', 'ก'], ['9900000012', 'ข'], ['1200000001', 'ค']], '990000001')).toEqual([['9900000012', 'ข']]);
    expect(S.poSearch([['9900000001', 'ก']], '9')).toEqual([]);
  });

  it('LOT 08 กับ 8 เทียบเท่ากัน', () => {
    expect(S.norm(' 08 ')).toBe(S.norm(8));
    expect(S.norm('lot  0')).toBe('LOT 0');
  });

  it('ลิงก์คนนับ: URL สคริปต์และรหัสอยู่หลัง # อ่านกลับได้ครบ', () => {
    const link = S.countLink('https://x.github.io/app/stocktake/count.html#old', 'https://script.google.com/macros/s/ABC/exec', 'nab', 'ST261115-1');
    expect(link.split('#')[0]).toBe('https://x.github.io/app/stocktake/count.html?openExternalBrowser=1');
    expect(S.parseLink(link.split('#')[1])).toEqual({ url: 'https://script.google.com/macros/s/ABC/exec', key: 'nab', round: 'ST261115-1' });
    expect(S.countLink('p', 'u', '', 'r')).not.toContain('k=');
  });

  it('ลิงก์คนนับเปิดนอกแอป LINE: มี openExternalBrowser=1 ครั้งเดียว ต่อท้าย ? เดิมได้', () => {
    expect(S.countLink('https://x/count.html?a=1', 'u', 'k', 'r').split('#')[0]).toBe('https://x/count.html?a=1&openExternalBrowser=1');
    const twice = S.countLink(S.countLink('https://x/count.html', 'u', 'k', 'r'), 'u', 'k', 'r');
    expect(twice.split('#')[0].match(/openExternalBrowser/g)).toHaveLength(1);
  });

  it('แถวสมุดหลังดึงยอด: แยกก่อนตัดยอด / วันตัดยอด / ระหว่างนับ', () => {
    const f = fakeFifo({ extraRows: [[0, 8, 0, 66, -1, 1, 2, 2, 8], [1, 8, 0, 67, -1, 1, 2, 5, 8], [2, 8, 0, -1, 0, 5, 0, -1, 0]] });
    f.days.push('2026-11-14', '2026-11-15');
    const lastRow = f.rows[f.rows.length - 4][0];
    const m = S.movesAfter(f, lastRow, '2026-11-14 18:00');
    expect(m.map((x) => x.when)).toEqual(['ก่อนตัดยอด', 'ระหว่างนับ', 'ไม่มีวันที่']);
    expect(m[0]).toMatchObject({ type: 'ขาย', qty: 1, sku: 'AAA001' });
  });
});

/* ── ขั้นที่ 2: วิเคราะห์ผลนับ ─────────────────────────────────────────────── */

describe('WmsStocktake.analyze — แยกกลุ่มปัญหา', () => {
  const SKUS = [
    ['AAA001', 'AAA0000000001', 'ที่นอนสมมติ 1'], ['AAA002', 'AAA0000000002', 'ที่นอนสมมติ 2'],
    ['AAA008', 'AAA0000000008', 'ที่นอนสมมติ 8'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ'], ['CCC001', 'CCC0000000001', 'หมอนสมมติ'],
  ];
  const long = (s) => (SKUS.find((x) => x[0] === s) || [])[1] || s;
  const P = (loc, sku, lot, po, qty) => [loc, sku, long(sku), '', String(lot), po, qty, 0];
  const PILES2 = [
    P('R1-01-01', 'AAA001', 8, '9900000001', 10),
    P('R1-01-02', 'AAA002', 8, '9900000001', 6),
    P('R1-02-01', 'BBB001', 8, '9900000002', 5),
    P('R1-02-02', 'CCC001', 8, '9900000001', 12),
    P('R1-03-01', 'AAA001', 8, '9900000001', 4),
    P('A-01-02', 'AAA002', 8, '9900000001', 3),
    P('A-01-03', 'CCC001', 8, '9900000001', 2),
    P('RIB', 'AAA001', 8, '9900000001', 7),
  ];
  const LOCS2 = ['R1-01-01', 'R1-01-02', 'R1-02-01', 'R1-02-02', 'R1-03-01', 'A-01-01', 'A-01-02', 'A-01-03']
    .map((loc) => (loc[0] === 'R' ? { loc, zone: 'R', group: 'R1' } : { loc, zone: 'A', group: 'A-01' }));
  const T2 = [
    { pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', zones: ['R1'] },
    { pass: 1, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', zones: ['A-01'] },
    { pass: 1, id: 'AUD1', kind: 'Audit', name: 'วิไล', zones: ['R1', 'A-01'] },
  ];
  let n = 0;
  const E = (o) => ({
    uid: o.uid || 'e' + (++n), ref: '', pass: 1, team: 'INV1', kind: 'Inventory', who: 'สมชาย', type: 'นับ', lot: '8', po: '9900000001',
    ...o, long: o.long !== undefined ? o.long : long(o.sku || ''),
  });
  const INV2 = { team: 'INV2', who: 'มานะ' };
  const AUD = { team: 'AUD1', kind: 'Audit', who: 'วิไล' };
  const ENTRIES = [
    E({ uid: 'u1', loc: 'R1-01-01', sku: 'AAA001', qty: 11 }),
    E({ loc: 'R1-01-01', sku: 'AAA001', qty: 10, ref: 'u1' }),                 // แก้ 11 → 10
    E({ loc: 'R1-01-01', sku: 'AAA001', qty: 10, ...INV2 }),                   // ทีมอื่นนับซ้ำ ไม่เอามารวม
    E({ loc: 'R1-01-02', sku: 'AAA002', lot: '9', qty: 6 }),
    E({ loc: 'R1-02-01', type: 'ว่าง', qty: 0, sku: '' }),
    E({ loc: 'R1-02-02', sku: 'CCC001', qty: 21 }),
    E({ loc: 'R1-03-01', sku: 'AAA008', qty: 4 }),
    E({ loc: 'A-01-01', sku: 'BBB001', po: '9900000002', qty: 5, ...INV2 }),
    E({ loc: 'A-01-01', sku: 'CCC001', lot: '9', qty: 3, ...INV2 }),
    E({ loc: 'A-01-02', sku: 'AAA002', qty: 1, ...INV2 }),
    E({ loc: 'A-01-02', sku: 'ZZZ999', long: '', qty: 1, ...INV2 }),
    E({ loc: 'R1-01-01', sku: 'AAA001', qty: 9, ...AUD }),
    E({ loc: 'A-01-02', sku: 'AAA002', qty: 1, ...AUD }),
    E({ loc: 'A-01-02', sku: 'ZZZ999', long: '', qty: 1, ...AUD }),
  ];
  let R;
  beforeAll(() => { R = S.analyze({ piles: PILES2, entries: ENTRIES, teams: T2, locs: LOCS2, skus: SKUS, skip: ['RIB'], pass: 1 }); });
  const at = (loc, sku, lot) => R.lines.find((l) => l.loc === loc && l.sku === sku && (lot === undefined || l.lot === String(lot)));

  it('นับตรงกับสมุด = ตรง ใช้ยอดที่แก้แล้ว และไม่บวกทีมอื่นที่นับซ้ำ', () => {
    expect(at('R1-01-01', 'AAA001')).toMatchObject({ group: 'ตรง', book: 10, inv: 10, diff: 0, team: 'INV1', who: ['สมชาย'] });
  });

  it('LOT/PO ผิด: SKU เดียวกันในโลเดียวกัน ย้าย LOT', () => {
    expect(at('R1-01-02', 'AAA002', 8)).toMatchObject({ group: 'LOT/PO ผิด', diff: -6 });
    expect(at('R1-01-02', 'AAA002', 9)).toMatchObject({ group: 'LOT/PO ผิด', diff: 6 });
    expect(at('R1-01-02', 'AAA002', 8).fix).toMatch(/ป้าย LOT\/PO/);
  });

  it('วางผิดโล: ขาดที่หนึ่ง เกินอีกที่ บอกโลคู่และวิธีแก้', () => {
    const s = at('R1-02-01', 'BBB001'), x = at('A-01-01', 'BBB001');
    expect(s).toMatchObject({ group: 'วางผิดโล', diff: -5 });
    expect(x).toMatchObject({ group: 'วางผิดโล', diff: 5 });
    expect(s.note).toContain('เจอที่ A-01-01 5');
    expect(s.fix).toContain('ลงสมุดย้าย R1-02-01 → A-01-01 × 5');
    expect(x.note).toContain('น่าจะมาจาก R1-02-01');
  });

  it('พิมพ์ผิด: จำนวนสลับหลัก SKU เกือบเหมือน และ SKU ที่ไม่มีในคลัง', () => {
    expect(at('R1-02-02', 'CCC001')).toMatchObject({ group: 'น่าจะพิมพ์ผิด', typo: 'จำนวน' });
    expect(at('R1-02-02', 'CCC001').fix).toContain('น่าจะเป็น 12');
    expect(at('R1-03-01', 'AAA008')).toMatchObject({ group: 'น่าจะพิมพ์ผิด' });
    expect(at('R1-03-01', 'AAA008').fix).toContain('น่าจะเป็น AAA001');
    expect(at('R1-03-01', 'AAA001')).toMatchObject({ group: 'น่าจะพิมพ์ผิด' });
    expect(at('R1-03-01', 'AAA001').fix).toContain('อาจกรอกเป็น AAA008');
    expect(at('A-01-02', 'ZZZ999')).toMatchObject({ group: 'น่าจะพิมพ์ผิด', typo: 'SKU' });
  });

  it('ที่อธิบายไม่ได้ = ขาด / เกิน', () => {
    expect(at('A-01-02', 'AAA002')).toMatchObject({ group: 'ขาด', diff: -2 });
    expect(at('A-01-01', 'CCC001')).toMatchObject({ group: 'เกิน', diff: 3 });
  });

  it('ยังไม่นับ: บอกทีมที่ต้องไป แถวที่ตั้งไม่นับไม่เอามาคิด', () => {
    expect(at('A-01-03', 'CCC001')).toMatchObject({ group: 'ยังไม่นับ', inv: null, book: 2 });
    expect(at('A-01-03', 'CCC001').fix).toBe('ส่ง ทีม 2 ไปนับ');
    expect(R.lines.some((l) => l.loc === 'RIB')).toBe(false);
  });

  it('Inv≠Audit แยกรายการ และนับว่าใครต่างกับ Audit บ่อย', () => {
    expect(R.audit).toHaveLength(1);
    expect(R.audit[0]).toMatchObject({ loc: 'R1-01-01', sku: 'AAA001', inv: 10, aud: 9, book: 10, auditor: ['วิไล'] });
    expect(R.people[0]).toMatchObject({ who: 'สมชาย', teamName: 'ทีม 1', checked: 1, bad: 1, pct: 100 });
    expect(R.people.find((p) => p.who === 'มานะ')).toMatchObject({ checked: 1, bad: 0, pct: 0 });
  });

  it('สรุปจำนวนต่อกลุ่ม จุดที่ผิดบ่อย และยอดรวม', () => {
    expect(R.counts['น่าจะพิมพ์ผิด'].n).toBe(4);
    expect(R.counts['วางผิดโล'].n).toBe(2);
    expect(R.counts['ยังไม่นับ'].locs).toBe(1);
    expect(R.hot[0]).toMatchObject({ row: 'R1', level: 1, n: 4 });
    expect(R.totals).toMatchObject({ locs: 8, counted: 7, book: 40, inv: 51, diff: 11 });
  });

  it('แถวผลสรุปลงชีต: ยอดสุดท้ายใช้ที่นับ โลที่ยังไม่นับใช้ยอดในสมุด Inv≠Audit ติดกลุ่มไว้', () => {
    const rows = S.summaryRows(R);
    const r1 = rows.find((r) => r[0] === 'R1-01-01' && r[1] === 'AAA001');
    expect(r1).toEqual(['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ 1', '8', '9900000001', 10, 10, 9, '', 10, 0, 'Inv≠บัญชี', 'Inventory 10 · บัญชี 9', 'ทีม 1', 'สมชาย']);
    const left = rows.find((r) => r[0] === 'A-01-03');
    expect(left.slice(6, 13)).toEqual([2, '', '', '', 2, 0, 'ยังไม่นับ']);
    expect(rows.every((r) => r.length === 16)).toBe(true);
  });

  it('แถวสมุดที่น่าสงสัย: แถวล่าสุดของ SKU นี้ที่เข้าออกโลนี้หรือโลคู่', () => {
    const fifo = {
      skus: [['BBB001', 'BBB0000000001', ''], ['AAA001', 'AAA0000000001', '']], pos: ['9900000002'],
      locs: ['R1-02-01', 'A-01-01', 'B-01-01'], days: ['2026-11-01'],
      rows: [[2, 0, 8, 0, -1, 0, 5, 0, 0, 10], [3, 1, 8, 0, -1, 0, 1, 0, 0, 8], [4, 0, 8, 0, 0, 1, 5, 1, 0, 8], [5, 0, 8, 0, -1, 2, 1, 0, 0, 8]],
    };
    const s = S.suspects(fifo, at('R1-02-01', 'BBB001'));
    expect(s.map((x) => x.row)).toEqual([4, 2]);
    expect(s[0]).toMatchObject({ type: 'เบิก', from: 'R1-02-01', to: 'A-01-01', qty: 5, date: '2026-11-01', po: '9900000002' });
  });

  /* ── ขั้นที่ 3: แผนรอบ 2 ยอดสุดท้าย และไฟล์ปรับยอด ── */

  it('หลายคนนับโลเดียวกัน: ติดธงแยก Inventory / Audit ทีมอื่นที่ไม่เอามารวมไม่นับ', () => {
    expect(R.multi).toEqual([]);
    const R3 = S.analyze({ piles: PILES2, teams: T2, locs: LOCS2, skus: SKUS, skip: ['RIB'], pass: 1, entries: ENTRIES.concat([
      E({ loc: 'R1-03-01', sku: 'AAA001', qty: 1, who: 'สมหญิง' }),
      E({ loc: 'A-01-02', sku: 'AAA002', qty: 1, ...AUD, who: 'ปรีชา' }),
    ]) });
    expect(R3.multi).toHaveLength(2);
    expect(R3.multi).toEqual(expect.arrayContaining([
      { loc: 'R1-03-01', kind: 'Inventory', who: ['สมชาย', 'สมหญิง'] },
      { loc: 'A-01-02', kind: 'Audit', who: ['ปรีชา', 'วิไล'] },
    ]));
    const p = S.plan2(R3, { teams: T2, locs: LOCS2 });
    const r3 = p.locs.find((l) => l.loc === 'R1-03-01');
    expect(r3.tags).toContain('หลายคนนับ');
    expect(r3.why).toContain('หลายคนนับ (สมชาย, สมหญิง)');
    expect(p.locs.find((l) => l.loc === 'A-01-02').tags).not.toContain('หลายคนนับ');
    const off = S.plan2(R3, { teams: T2, locs: LOCS2, opts: { multi: false } });
    expect(off.opts.multi).toBe(false);
    expect(off.locs.find((l) => l.loc === 'R1-03-01').tags).not.toContain('หลายคนนับ');
  });

  describe('ขั้นที่ 3 — แผนรอบ 2', () => {
    const one = (p, loc) => p.locs.find((l) => l.loc === loc);

    it('ค่าเริ่มต้น: ทุกกลุ่มปัญหา ต่าง ≥ 1 ได้ทุกโลที่มีปัญหา พร้อมเหตุผลสั้น ๆ', () => {
      const p = S.plan2(R, { teams: T2, locs: LOCS2 });
      expect(p.opts).toMatchObject({ groups: S.GROUPS, minQty: 1, hotPct: 40, hotMin: 2 });
      expect(p.locs.map((l) => [l.loc, l.why])).toEqual([
        ['R1-01-01', 'Inv≠บัญชี 1'],
        ['R1-01-02', 'LOT/PO ผิด 6'],
        ['R1-02-01', 'วางผิดโล 5 คู่ A-01-01'],
        ['R1-02-02', 'น่าจะพิมพ์ผิด 9'],
        ['R1-03-01', 'น่าจะพิมพ์ผิด 4'],
        ['A-01-01', 'วางผิดโล 5 คู่ R1-02-01 · เกิน 3'],
        ['A-01-02', 'ขาด 2 · น่าจะพิมพ์ผิด 1'],
        ['A-01-03', 'ยังไม่นับ'],
      ]);
      expect(p.counts).toMatchObject({ all: 8, picked: 8, dropped: 0 });
      expect(p.warn).toEqual([]);
    });

    it('r2Must: ปุ่มตัดทั้งโซนเว้นยังไม่นับ วางผิดโล (และคู่) Inv≠บัญชี หลายคนนับ หัวหน้าเพิ่ม', () => {
      const p = S.plan2(R, { teams: T2, locs: LOCS2, opts: { add: ['B-01-01'] } });
      expect(p.locs.filter(S.r2Must).map((l) => l.loc)).toEqual(['R1-01-01', 'R1-02-01', 'A-01-01', 'A-01-03', 'B-01-01']);
      expect(p.locs.filter((l) => l.zone === 'R' && !S.r2Must(l)).map((l) => l.loc)).toEqual(['R1-01-02', 'R1-02-02', 'R1-03-01']);
      expect(S.r2Must({ tags: ['หลายคนนับ'] })).toBe(true);
      expect(S.r2Must({ tags: ['คู่วางผิดโล'] })).toBe(true);
      expect(S.r2Must({ tags: ['ขาด', 'ทั้งแถว'] })).toBe(false);
      expect(S.r2Must(null)).toBe(false);
    });

    it('ทีม Audit เรียกว่าบัญชี: ค่าที่บันทึกไว้ด้วยชื่อกลุ่มเดิม Inv≠Audit ยังเลือกกลุ่มนี้อยู่ ค่าในชีตยังเป็น Audit', () => {
      expect(S.G.AUDIT).toBe('Inv≠บัญชี');
      expect(S.kindName('Audit')).toBe('บัญชี');
      expect(S.kindName('Inventory')).toBe('Inventory');
      const old = S.plan2(R, { teams: T2, locs: LOCS2, opts: { groups: ['Inv≠Audit', 'Inv≠บัญชี', 'LOT/PO ผิด'] } });
      expect(old.opts.groups).toEqual(['Inv≠บัญชี', 'LOT/PO ผิด']);
      expect(old.locs.map((l) => [l.loc, l.why])).toEqual([['R1-01-01', 'Inv≠บัญชี 1'], ['R1-01-02', 'LOT/PO ผิด 6']]);
    });

    it('ทีมรอบ 2 ไม่ใช่ทีมที่นับรอบ 1 และห้ามคนที่นับโลนั้นในรอบ 1', () => {
      const p = S.plan2(R, { teams: T2, locs: LOCS2 });
      expect(one(p, 'R1-01-01')).toMatchObject({ r1team: 'INV1', team: 'INV2', forbid: ['สมชาย'] });
      expect(one(p, 'R1-02-01')).toMatchObject({ r1team: 'INV1', team: 'INV2', forbid: ['สมชาย'] });
      expect(one(p, 'A-01-01')).toMatchObject({ r1team: 'INV2', team: 'INV1', forbid: ['มานะ'] });
      expect(one(p, 'A-01-03')).toMatchObject({ r1team: 'INV2', team: 'INV1', forbid: [] });
      expect(p.locs.every((l) => l.team !== l.r1team)).toBe(true);
      expect(p.teams.map((t) => [t.id, t.pass, t.zones.length])).toEqual([['INV1', 2, 3], ['INV2', 2, 5]]);
    });

    it('ปรับค่าได้: ต่างน้อยไม่นับซ้ำ แถวที่ Audit ผิดบ่อยนับทั้งแถว ตัดออก เพิ่มเอง เลือกทีมเอง', () => {
      const p = S.plan2(R, { teams: T2, locs: LOCS2, opts: { minQty: 3, hotMin: 1, drop: ['r1-02-02'], add: ['B-01-01'], set: { 'A-01-03': 'INV2' } } });
      expect(one(p, 'A-01-02')).toBeUndefined();
      expect(one(p, 'R1-01-01').why).toBe('ทั้งแถว R1 (บัญชีไม่ตรง 1/1 โล)');
      expect(one(p, 'R1-01-02').why).toBe('LOT/PO ผิด 6 · ทั้งแถว R1 (บัญชีไม่ตรง 1/1 โล)');
      expect(one(p, 'R1-02-02')).toMatchObject({ drop: true, team: '' });
      expect(one(p, 'B-01-01')).toMatchObject({ why: 'หัวหน้าเพิ่ม', r1team: '', team: 'INV1' });
      expect(one(p, 'A-01-03')).toMatchObject({ team: 'INV2', auto: 'INV1' });
      expect(p.hot[0]).toMatchObject({ row: 'R1', checked: 1, bad: 1, pct: 100, on: true });
      expect(p.counts).toMatchObject({ all: 8, picked: 7, dropped: 1 });
      const rows = S.planRows(p);
      expect(rows).toHaveLength(7);
      expect(rows.find((r) => r[0] === 'A-01-03')).toEqual(['A-01-03', 'A-01', 'ยังไม่นับ', 'INV2', [], 'INV2', 'A']);
      expect(rows.some((r) => r[0] === 'R1-02-02')).toBe(false);
    });

    it('ค่าที่ส่งมาผิดใช้ค่าเริ่มต้น กลุ่มที่ไม่รู้จักตัดทิ้ง', () => {
      expect(S.r2Opts({ minQty: '', hotPct: 'x', hotMin: 0, groups: ['ขาด', 'อะไร'] })).toMatchObject({ minQty: 1, hotPct: 40, hotMin: 1, groups: ['ขาด'] });
      expect(S.plan2(R, { teams: T2, locs: LOCS2, opts: { groups: ['ยังไม่นับ'] } }).locs.map((l) => l.loc)).toEqual(['A-01-03']);
    });

    it('มีทีม Inventory ทีมเดียว: ใช้ทีมเดิม เตือน และบอกโลที่ทุกคนในทีมนับไปแล้ว', () => {
      const solo = [{ pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย'], zones: ['R1', 'A-01'] }];
      const p = S.plan2(R, { teams: solo, locs: LOCS2 });
      expect(p.locs.every((l) => l.team === 'INV1')).toBe(true);
      expect(p.warn[0]).toMatch(/ทีมเดียว/);
      expect(p.warn).toContain('R1-01-01: ทุกคนใน ทีม 1 นับโลนี้ในรอบ 1 แล้ว เลือกทีมอื่น');
      expect(p.warn.some((w) => w.startsWith('A-01-01'))).toBe(false);
    });
  });

  describe('ขั้นที่ 3 — รอบ 2 ยอดสุดท้าย และไฟล์ปรับยอด', () => {
    let plan, planLocs, res2, fin;
    const R2E = { pass: 2, team: 'INV2', who: 'มานะ' }, R2F = { pass: 2, team: 'INV1', who: 'สมหญิง' };
    const E2 = () => [
      E({ loc: 'R1-01-01', sku: 'AAA001', qty: 9, ...R2E }),
      E({ loc: 'R1-02-01', type: 'ว่าง', qty: 0, sku: '', ...R2E }),
      E({ loc: 'R1-03-01', sku: 'AAA001', qty: 4, ...R2E }),
      E({ loc: 'A-01-01', sku: 'BBB001', po: '9900000002', qty: 5, ...R2F }),
      E({ loc: 'A-01-01', sku: 'CCC001', lot: '9', qty: 3, ...R2F }),
      E({ loc: 'A-01-03', sku: 'CCC001', qty: 2, ...R2F }),
    ];
    beforeAll(() => {
      plan = S.plan2(R, { teams: T2, locs: LOCS2 });
      planLocs = S.planRows(plan).map((r) => ({ loc: r[0], team: r[3] }));
      const entries = ENTRIES.concat(E2());
      res2 = S.analyze({ piles: PILES2, entries, teams: T2.concat(plan.teams), locs: planLocs, skus: SKUS, pass: 2, only: planLocs.map((l) => l.loc) });
      fin = S.finalLines(R, res2, planLocs, {});
    });
    const line = (loc, sku, lot) => fin.find((l) => l.loc === loc && l.sku === sku && (lot === undefined || l.lot === String(lot)));

    it('ความคืบหน้ารอบ 2 ตามแผนที่บันทึก แยกทีม บอกโลที่เหลือ', () => {
      const p = S.progress2(planLocs, ENTRIES.concat(E2()));
      expect(p).toMatchObject({ total: 8, done: 5, pct: 63, left: ['R1-01-02', 'R1-02-02', 'A-01-02'], extra: [] });
      expect(p.teams).toEqual([{ id: 'INV2', n: 5, done: 3, pct: 60 }, { id: 'INV1', n: 3, done: 2, pct: 67 }]);
    });

    it('รอบ 2 คิดเฉพาะโลในแผน ทีมรอบ 2 เป็นเจ้าของโลตามรายการโล', () => {
      expect(res2.lines.every((l) => planLocs.some((p) => p.loc === l.loc))).toBe(true);
      expect(res2.done).toEqual(['R1-01-01', 'R1-02-01', 'R1-03-01', 'A-01-01', 'A-01-03']);
      expect(res2.lines.find((l) => l.loc === 'R1-02-01')).toMatchObject({ group: 'วางผิดโล', team: 'INV2', who: ['มานะ'] });
    });

    it('ยอดสุดท้าย: นับรอบ 2 แล้วใช้รอบ 2 ทั้งโล ยังไม่นับรอบ 2 ใช้รอบ 1 และขึ้นว่าค้าง', () => {
      expect(fin).toHaveLength(13);
      /* RIB ตั้งไว้ไม่นับรอบนี้: ยกยอดสมุดไปเลย (เดิมหายไปทั้งแถว สมุดใหม่ของหาย 7 ชิ้น) */
      expect(line('RIB', 'AAA001')).toMatchObject({ book: 7, r1: null, r2: null, final: 7, adj: 0, src: 'ตั้งไว้ไม่นับ', flag: '', group: 'ตั้งไว้ไม่นับ' });
      expect(line('R1-01-01', 'AAA001')).toMatchObject({ book: 10, r1: 10, aud: 9, r2: 9, final: 9, adj: -1, src: 'รอบ 2', flag: 'สามค่าไม่ตรง', group: 'ขาด' });
      expect(line('R1-02-01', 'BBB001')).toMatchObject({ book: 5, r1: 0, r2: 0, final: 0, adj: -5, src: 'รอบ 2', flag: '', group: 'วางผิดโล' });
      expect(line('R1-03-01', 'AAA008')).toMatchObject({ book: 0, r1: 4, r2: 0, final: 0, adj: 0, group: 'ตรง' });
      expect(line('R1-01-02', 'AAA002', 9)).toMatchObject({ book: 0, r1: 6, r2: null, final: 6, adj: 6, src: 'รอบ 1', flag: 'ค้างรอบ 2', group: 'LOT/PO ผิด' });
      expect(line('A-01-03', 'CCC001')).toMatchObject({ book: 2, r1: null, r2: 2, final: 2, adj: 0, group: 'ตรง', flag: '' });
    });

    it('ไม่มีใครนับเลยใช้ยอดในสมุด ขึ้นว่าไม่ได้นับ', () => {
      const f2 = S.finalLines(R, res2, [], {});
      expect(f2.find((l) => l.loc === 'A-01-03')).toMatchObject({ r1: null, r2: null, final: 2, adj: 0, src: 'สมุด', flag: 'ไม่ได้นับ', group: 'ยังไม่นับ' });
      expect(f2.find((l) => l.loc === 'R1-01-01')).toMatchObject({ r2: null, src: 'รอบ 1', flag: '' });
    });

    it('หัวหน้าแก้ตัวเลขทับได้ ใส่ค่าเท่าที่ระบบคิดไม่นับว่าแก้', () => {
      const a = line('A-01-02', 'AAA002'), c = line('R1-02-02', 'CCC001'), x = line('R1-01-01', 'AAA001');
      const f2 = S.finalLines(R, res2, planLocs, { [a.id]: 2, [c.id]: 12, [x.id]: 9 });
      expect(f2.find((l) => l.id === a.id)).toMatchObject({ auto: 1, final: 2, adj: -1, src: 'หัวหน้าแก้', group: 'หัวหน้าแก้' });
      expect(f2.find((l) => l.id === c.id)).toMatchObject({ auto: 21, final: 12, adj: 0, src: 'หัวหน้าแก้', group: 'ตรง' });
      expect(f2.find((l) => l.id === x.id)).toMatchObject({ final: 9, src: 'รอบ 2' });
    });

    it('ยอดรวม: สมุด ยอดสุดท้าย ปรับเพิ่ม ปรับลด สุทธิ และนับธงแต่ละแบบ', () => {
      expect(S.finalTotals(fin)).toMatchObject({
        lines: 13, adjLines: 9, book: 49, final: 59, plus: 24, minus: 14, net: 10,
        src: { 'รอบ 2': 7, 'รอบ 1': 5, 'ตั้งไว้ไม่นับ': 1 }, flag: { 'สามค่าไม่ตรง': 1, 'ค้างรอบ 2': 5 },
      });
    });

    it('แถวปิดรอบ 16 ช่อง: ยอดจากไหน ธง ทีมรอบ 2 และคนนับทั้งสองรอบ', () => {
      const rows = S.closeRows(fin, R.teamName);
      expect(rows.every((r) => r.length === 16)).toBe(true);
      expect(rows[0]).toEqual(['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ 1', '8', '9900000001', 10, 10, 9, 9, 9, -1, 'ขาด',
        'ยอดจากรอบ 2 · สามค่าไม่ตรง · ขาด 1', 'ทีม 2', 'รอบ 2: มานะ · รอบ 1: สมชาย']);
      expect(rows.find((r) => r[0] === 'A-01-03').slice(6, 12)).toEqual([2, '', '', 2, 2, 0]);
    });

    it('ไฟล์ปรับยอด: เฉพาะรายการที่ต้องปรับ จับคู่แก้ LOT/PO กับย้ายโล และสรุปพร้อมคนอนุมัติ', () => {
      const rows = S.closeRows(fin, R.teamName);
      const [adj, pairs, sum] = S.adjustBook(rows, { id: 'ST261115-1', name: 'นับใหญ่สมมติ', approvedBy: 'หัวหน้าสมมติ', approvedAt: '2026-11-16 09:00:00' });
      expect([adj.name, pairs.name, sum.name]).toEqual(['ปรับยอด', 'จับคู่ย้ายโล-แก้ LOT', 'สรุป']);
      expect(adj.aoa).toHaveLength(10);
      expect(adj.aoa[1].slice(0, 10)).toEqual(['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ 1', '8', '9900000001', 10, 9, -1, 'ปรับลด']);
      expect(pairs.aoa.slice(1)).toEqual([
        ['แก้ LOT/PO', 'R1-01-02', 'R1-01-02', 'AAA002', 'AAA0000000002', 'ที่นอนสมมติ 2', '8', '9900000001', '9', '9900000001', 6],
        ['ย้ายโล', 'R1-02-01', 'A-01-01', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '8', '9900000002', '8', '9900000002', 5],
      ]);
      const kv = Object.fromEntries(sum.aoa.slice(1));
      expect(kv).toMatchObject({ 'อนุมัติโดย': 'หัวหน้าสมมติ', 'รายการทั้งหมด': 13, 'รายการที่ต้องปรับ': 9, 'ปรับเพิ่มรวม': 24, 'ปรับลดรวม': 14, 'สุทธิ': 10, 'จับคู่ย้ายโล': 1 });
      expect(S.adjustBook(rows, {})[2].aoa.find((r) => r[0] === 'อนุมัติโดย')[1]).toMatch(/ร่าง/);
      expect(sum.aoa.every((r) => r.length === 2) && adj.aoa.every((r) => r.length === 15)).toBe(true);
    });
  });
});

/* ยกยอดไปสมุดใหม่ต้องเป็นของที่มีจริง: เคยใช้ยอดสมุดของโลที่ไม่มีใครนับ (ของซ้ำกับที่นับเกินโลอื่น)
   ทำแถวที่ตั้งไม่นับหายทั้งแถว และยกของในชื่อโลที่พิมพ์ผิดไปด้วย
   ของจริงในคลังตัวอย่างนี้ = R1-01-01 นับได้ 14 + แถว S-01 ที่ไม่ได้นับ 6 = 20 */
describe('WmsStocktake — ยอดสุดท้ายใช้ของที่นับจริง', () => {
  const piles = [
    ['R1-01-01', 'AAA001', 'AAA001', 'ที่นอนสมมติ', '8', '990001', 10, 0],   // นับได้ 14 (ของจาก R1-0104 มาอยู่นี่)
    ['R1-01-02', 'AAA001', 'AAA001', 'ที่นอนสมมติ', '8', '990001', 5, 0],    // ไปดูแล้วว่าง
    ['R1-01-03', 'AAA001', 'AAA001', 'ที่นอนสมมติ', '8', '990001', 7, 0],    // โลจริง ไม่มีใครไปนับ
    ['R1-0104', 'AAA001', 'AAA001', 'ที่นอนสมมติ', '8', '990001', 4, 0],     // ชื่อโลพิมพ์ผิดในสมุด
    ['S-01-01', 'AAA001', 'AAA001', 'ที่นอนสมมติ', '8', '990001', 6, 1],     // แถว S-01 ตั้งไม่นับรอบนี้
  ];
  const teams = [{ id: 'T1', kind: 'Inventory', name: 'ทีม 1', zones: ['R1'], pass: 1 }];
  const e = (uid, loc, type, qty, pass = 1) => ({ uid, pass, team: 'T1', kind: 'Inventory', who: 'สมชาย', loc, sku: 'AAA001', long: 'AAA001', lot: '8', po: '990001', qty, type, at: '10:00' });
  const entries = [e('1', 'R1-01-01', 'นับ', 14), e('2', 'R1-01-02', 'ว่าง', 0)];
  let locs, res1;
  beforeAll(() => {
    locs = S.locations({ locs: [...new Set(piles.map((p) => p[0]))].map((loc) => ({ loc, piles: 1 })).concat([{ loc: 'R1-01-05', piles: 0 }]) });
    const count = locs.filter((l) => l.group !== 'S-01');
    res1 = S.analyze({ piles, entries, teams, locs: count, skus: [['AAA001', 'AAA001', 'ที่นอนสมมติ']], skip: ['S-01'], pass: 1 });
  });
  const at = (fin, loc) => fin.find((l) => l.loc === loc);

  it('โลไม่มีจริงเป็น 0 บอกว่าของไปโผล่ที่ไหน · แถวที่ตั้งไม่นับยกยอดสมุด · โลจริงที่ไม่ได้นับห้ามปิดรอบ', () => {
    const fin = S.finalLines(res1, null, [], {});
    expect(at(fin, 'R1-0104')).toMatchObject({ book: 4, final: 0, adj: -4, src: 'โลไม่มีจริง', flag: '', group: 'โลไม่มีจริง' });
    expect(at(fin, 'R1-0104').note).toContain('นับเกินที่ R1-01-01 +4');
    expect(at(fin, 'S-01-01')).toMatchObject({ book: 6, final: 6, adj: 0, src: 'ตั้งไว้ไม่นับ', group: 'ตั้งไว้ไม่นับ', row: 'S-01' });
    expect(at(fin, 'R1-01-03')).toMatchObject({ book: 7, final: 7, src: 'สมุด', flag: 'ไม่ได้นับ' });
    const chk = S.closeCheck(fin, res1, null);
    expect(chk.block).toEqual([{ loc: 'R1-01-03', lines: 1, qty: 7 }]);
    expect(chk.empty).toEqual(['R1-01-05']);
  });

  it('นับ R1-01-03 ในรอบ 2 แล้วปิดได้ ยอดรวมเท่าของจริง 20', () => {
    const plan = [{ loc: 'R1-01-03', team: 'T1' }, { loc: 'R1-01-05', team: 'T1' }];
    const all = entries.concat([e('3', 'R1-01-03', 'ว่าง', 0, 2), e('4', 'R1-01-05', 'ว่าง', 0, 2)]);
    const res2 = S.analyze({ piles, entries: all, teams: teams.concat([{ ...teams[0], pass: 2, zones: plan.map((p) => p.loc) }]), locs: plan, skus: [], pass: 2, only: plan.map((p) => p.loc) });
    const fin = S.finalLines(res1, res2, plan, {});
    expect(S.closeCheck(fin, res1, res2)).toEqual({ block: [], empty: [] });
    expect(S.finalTotals(fin).final).toBe(20);
  });

  it('ตั้งแถวไม่นับทีหลัง แต่โลนั้นนับรอบ 2 ไปแล้ว: ใช้ผลนับ ไม่ยกยอดสมุดซ้ำ', () => {
    const plan = [{ loc: 'R1-01-03', team: 'T1' }, { loc: 'S-01-01', team: 'T1' }];
    const all = entries.concat([e('3', 'R1-01-03', 'ว่าง', 0, 2), e('5', 'S-01-01', 'นับ', 5, 2)]);
    const res2 = S.analyze({ piles, entries: all, teams: teams.concat([{ ...teams[0], pass: 2, zones: plan.map((p) => p.loc) }]), locs: plan, skus: [], pass: 2, only: plan.map((p) => p.loc) });
    const fin = S.finalLines(res1, res2, plan, {});
    expect(fin.filter((l) => l.loc === 'S-01-01').map((l) => [l.src, l.book, l.final])).toEqual([['รอบ 2', 6, 5]]);
    expect(S.finalTotals(fin).final).toBe(19);
  });

  it('หัวหน้าใส่ยอดเองในแถวที่ไม่ได้นับ (เท่ายอดสมุดก็ได้) = ยืนยันเอง ปิดได้ แต่มีธงบอก', () => {
    const id = at(S.finalLines(res1, null, [], {}), 'R1-01-03').id;
    const same = S.finalLines(res1, null, [], { [id]: 7 });
    expect(at(same, 'R1-01-03')).toMatchObject({ final: 7, adj: 0, src: 'หัวหน้าแก้', flag: 'หัวหน้าใส่ยอดเอง', group: 'ยังไม่นับ' });
    expect(S.closeCheck(same, res1, null).block).toEqual([]);
    expect(S.closeRows(same, {}).find((r) => r[0] === 'R1-01-03')[13]).toContain('หัวหน้าใส่ยอดเอง');
  });

  it('แผนรอบ 2 ไม่ส่งคนไปนับชื่อโลที่ไม่มีจริง', () => {
    const p = S.plan2(res1, { teams: teams.concat([{ id: 'T2', kind: 'Inventory', name: 'ทีม 2', zones: [], pass: 1 }]), locs: locs.filter((l) => l.group !== 'S-01'), opts: { groups: ['ยังไม่นับ'] } });
    const got = p.locs.map((l) => l.loc);
    expect(got).toContain('R1-01-03');
    expect(got).not.toContain('R1-0104');
  });

  it('รายงานปิดรอบไม่นับยอดสมุด / ตั้งไว้ไม่นับ / โลไม่มีจริง เป็นผลนับ · สมุดใหม่ไม่มีแถวยอด 0 และนับแถวที่ยกยอดสมุด', () => {
    const fin = S.finalLines(res1, null, [], {});
    const rep = S.closeReport({ lines: fin, entries, teams });
    expect(rep.counted.lines).toBe(2);
    expect(rep.left).toBe(3);
    expect(rep.leftBy).toEqual({ book: 1, skip: 1, ghost: 1, hand: 0 });
    expect(rep.groups.map((g) => g.group)).toContain('โลไม่มีจริง');
    const op = S.openingRows({ lines: fin, fifo: fakeFifo([]), piles, note: 'Stock Count ทดสอบ', name: 'หัวหน้าสมมติ' });
    expect(op.rows.map((r) => [r[6], r[7]])).toEqual([['R1-01-01', 14], ['R1-01-03', 7], ['S-01-01', 6]]);
    expect(op.tot).toMatchObject({ book: 1, skip: 1, hand: 0 });
  });
});

describe('WmsStocktake — PO ที่ลง -01 ต่อท้าย (วันที่รับเข้า) เทียบด้วยเลขหลัก คนนับพิมพ์แค่เลขหลักได้', () => {
  const SKUS = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ']];
  const piles = [
    ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001-01', 10, 0],
    ['R1-01-02', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000002-05', 4, 0],   // PO เดียวกันรับสองวัน วางโลเดียวกัน
    ['R1-01-02', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000002-12', 3, 0],
    ['R1-01-03', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000003-01', 5, 0],
    ['R1-02-01', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '9', '9900000004-02', 6, 0],
  ];
  const teams = [{ id: 'T1', kind: 'Inventory', name: 'ทีม 1', zones: ['R1-01', 'R1-02'], pass: 1 }];
  const e = (uid, loc, sku, long, lot, po, qty, type = 'นับ') => ({ uid, pass: 1, team: 'T1', kind: 'Inventory', who: 'สมชาย', loc, sku, long, lot, po, qty, type, at: '10:00' });
  const entries = [
    e('1', 'R1-01-01', 'AAA001', 'AAA0000000001', '8', '9900000001', 10),       // พิมพ์แค่เลขหลัก
    e('2', 'R1-01-02', 'AAA001', 'AAA0000000001', '8', '9900000002', 7),
    e('3', 'R1-01-03', 'AAA001', 'AAA0000000001', '8', '9900000003-01', 3),    // พิมพ์ตามป้ายมีเลขต่อท้าย
    e('4', 'R1-02-01', '', '', '', '', 0, 'ว่าง'),
    e('5', 'R1-02-02', 'BBB001', 'BBB0000000001', '9', '9900000004', 6),       // ของจาก R1-02-01 มาอยู่นี่
  ];
  let res;
  beforeAll(() => {
    const locs = S.locations({ locs: ['R1-01-01', 'R1-01-02', 'R1-01-03', 'R1-02-01', 'R1-02-02'].map((loc) => ({ loc, piles: 1 })) });
    res = S.analyze({ piles, entries, teams, locs, skus: SKUS, pass: 1 });
  });
  const at = (list, loc) => list.filter((l) => l.loc === loc && (l.sku || l.long));

  it('poKey / poBase: ตัดเลขต่อท้ายเฉพาะ PO เลขล้วน 6 หลักขึ้นไป', () => {
    expect(S.poKey('9900000001-01')).toBe('9900000001');
    expect(S.poKey(' 9900000001-7 ')).toBe('9900000001');
    expect(S.poKey('9900000001')).toBe('9900000001');
    expect(S.poKey('12345-01')).toBe('12345-01');
    expect(S.poKey('PO-01')).toBe('PO-01');
    expect(S.poBase('9900000001-26')).toBe('9900000001');
  });

  it('นับด้วยเลขหลัก = ตรงกับกอง -01 ในสมุด ไม่ขึ้น LOT/PO ผิด และ PO ที่แสดงยังเป็นตัวเต็มตามสมุด', () => {
    expect(at(res.lines, 'R1-01-01')).toMatchObject([{ po: '9900000001-01', book: 10, inv: 10, diff: 0, group: 'ตรง' }]);
    expect(at(res.lines, 'R1-01-03')).toMatchObject([{ po: '9900000003-01', book: 5, inv: 3, diff: -2, group: 'ขาด' }]);
    expect(res.counts['LOT/PO ผิด'].n).toBe(0);
  });

  it('กอง -05 กับ -12 ของ PO เดียวกันในโลเดียวกัน รวมเป็นแถวเดียว หมายเหตุบอกยอดแยกตามสมุด', () => {
    const l = at(res.lines, 'R1-01-02');
    expect(l).toMatchObject([{ po: '9900000002', book: 7, inv: 7, diff: 0, group: 'ตรง' }]);
    expect(l[0].note).toContain('สมุดแยก 9900000002-05 = 4, 9900000002-12 = 3');
  });

  it('วางผิดโล: กองที่นับเจอเป็นเลขหลัก จับคู่กับ PO -02 ที่หายจากโลเดิม ไฟล์ปรับยอดลงเป็นย้ายโลด้วย PO เต็ม', () => {
    expect(at(res.lines, 'R1-02-01')).toMatchObject([{ po: '9900000004-02', book: 6, inv: 0, group: 'วางผิดโล' }]);
    expect(at(res.lines, 'R1-02-02')).toMatchObject([{ po: '9900000004-02', book: 0, inv: 6, group: 'วางผิดโล' }]);
    const fin = S.finalLines(res, null, [], {});
    const pairs = S.pairAdjust(S.closeRows(fin, {}).filter((r) => r[11] !== 0));
    expect(pairs.map((p) => [p[0], p[1], p[2], p[7], p[9], p[10]])).toEqual([
      ['ย้ายโล', 'R1-02-01', 'R1-02-02', '9900000004-02', '9900000004-02', 6],
    ]);
  });

  it('pairAdjust: -01 กับเลขหลักคือ PO เดียวกัน ไม่จับเป็นแก้ PO', () => {
    const row = (loc, po, adj) => [loc, 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', po, 0, '', '', '', 0, adj, '', '', '', ''];
    expect(S.pairAdjust([row('R1-01-01', '9900000001-01', -3), row('R1-01-01', '9900000001', 3)])).toEqual([]);
    expect(S.pairAdjust([row('R1-01-01', '9900000001-01', -3), row('R1-01-05', '9900000001', 3)]).map((p) => p[0])).toEqual(['ย้ายโล']);
  });

  it('ยอดที่หัวหน้าแก้ไว้ก่อน (id มี PO เต็ม) ยังใช้ได้', () => {
    const L = at(res.lines, 'R1-01-03')[0];
    const old = `R1-01-03|${L.k}|8|9900000003-01`;
    expect(L.id).not.toBe(old);
    expect(at(S.finalLines(res, null, [], { [old]: 4 }), 'R1-01-03')).toMatchObject([{ final: 4, src: 'หัวหน้าแก้' }]);
  });

  it('มือถือ: ปุ่มแนะนำ PO ละปุ่มเดียวเป็นเลขหลัก พิมพ์เลขหลักหรือมีเลขต่อท้ายก็ผ่าน', () => {
    const pos = [
      ['9900000001-01', 'ผู้ผลิต ก', ['AAA0000000001'], ['8'], '2026-10-01'],
      ['9900000001-15', '', ['BBB0000000001'], ['9'], '2026-09-15'],
      ['9900000002', 'ผู้ผลิต ข', ['AAA0000000001'], ['10'], '2026-11-01'],
    ];
    const m = S.poMerge(pos);
    expect(m).toEqual([
      ['9900000001', 'ผู้ผลิต ก', ['AAA0000000001', 'BBB0000000001'], ['8', '9'], '2026-09-15'],
      ['9900000002', 'ผู้ผลิต ข', ['AAA0000000001'], ['10'], '2026-11-01'],
    ]);
    expect(S.poMerge(m.slice())).toEqual(m);
    expect(S.poChoices(pos, SKUS, 'AAA001', '')).toEqual([['9900000002', 'ผู้ผลิต ข'], ['9900000001', 'ผู้ผลิต ก']]);
    expect(S.lotChoices(pos, SKUS, 'BBB001', '9900000001-01')).toEqual(['9', '8']);
    const v = (po) => ({ sku: 'AAA001', long: 'AAA0000000001', lot: '8', po });
    expect(S.pileWarn(v('9900000001'), pos, SKUS)).toEqual([]);
    expect(S.pileWarn(v('9900000001-01'), pos, SKUS)).toEqual([]);
    expect(S.pileWarn(v('9900000001-07'), pos, SKUS)).toEqual([]);
    expect(S.pileWarn(v('9900000009'), pos, SKUS)).toEqual(['ไม่พบ PO 9900000009 ในสมุด']);
    expect(S.poFind(pos, '9900000001-01')[0]).toBe('9900000001');
    expect(S.poFind(pos, '0')).toBe(null);
    expect(S.poSearch(pos, '9900000001-').map((p) => p[0])).toEqual(['9900000001']);
    expect(S.poSearch(pos, '99000').length).toBe(2);
    /* รอบเก่าที่รายการ PO ไม่มีช่อง SKU / LOT */
    expect(S.poMerge([['9900000003-01', 'ก'], ['9900000003-02', '']])).toEqual([['9900000003', 'ก']]);
  });

  it('ตั้งต้นสมุด: กองเลขหลักหาวันรับจาก GR -01 / -15 เจอ และจองยอด GR ทั้งสองรอบ ไม่แจกซ้ำให้กองที่ไม่รู้ PO', () => {
    const fifo = {
      skus: [SKUS[0]], pos: ['9900000001-01', '9900000001-15'], locs: ['A-01-01'], days: ['2026-09-01', '2026-09-15'],
      rows: [[2, 0, 8, 0, -1, 0, 10, 0, 0, 2 + 8], [3, 0, 8, 1, -1, 0, 5, 0, 1, 2 + 8]],
    };
    const ln = (loc, lot, po, final) => ({ loc, sku: 'AAA001', long: 'AAA0000000001', name: 'ที่นอนสมมติ', lot, po, final, src: 'รอบ 1' });
    const op = S.openingRows({ lines: [ln('A-01-01', '8', '9900000001', 15), ln('R1-01-01', '0', '0', 3)], fifo, note: 'Stock Count ทดสอบ' });
    const known = op.rows.find((r) => r[6] === 'A-01-01');
    expect(known[9]).toContain('GR 01-09-26');
    expect(op.est).toMatchObject([{ loc: 'R1-01-01', to: [], left: 3 }]);
  });
});

describe('WmsStocktake — ประวัติการกดบันทึก ใครนับ เมื่อไร', () => {
  const T = (h, m) => Date.UTC(2026, 11, 19, h - 7, m, 0);   // เวลาไทย 19 ธ.ค.
  const row = (uid, n, type, fields, who, h, m) => ({
    row: n, at: T(h, m), pass: 1, team: 'T1', kind: 'Inventory', who, loc: 'R1-01-01', sku: '', long: '', lot: '', po: '', qty: '', type, ref: '', uid, clientAt: '', ...fields,
  });
  const aaa = { sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001' };
  const entries = [
    row('u1', 2, 'นับ', { ...aaa, qty: 10 }, 'สมชาย', 10, 32),
    row('u2', 3, 'นับ', { ...aaa, lot: '9', qty: 12, ref: 'u1' }, 'สมหญิง', 10, 40),
    row('u3', 4, 'นับ', { sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5 }, 'สมชาย', 10, 45),
    row('u4', 5, 'ยกเลิก', { ref: 'u3' }, 'สมชาย', 10, 50),
    row('u5', 6, 'ว่าง', { loc: 'R1-01-02', qty: 0 }, 'มานะ', 11, 0),
    row('u6', 7, 'ยกเลิก', { loc: 'R1-01-02', ref: 'u5' }, 'มานะ', 11, 5),
  ];

  it('เวลาไทยจาก ms', () => {
    expect(S.thaiTime(Date.UTC(2026, 11, 19, 3, 32, 5))).toEqual({ d: '19/12/2026', t: '10:32:05', s: '19/12 10:32' });
    expect(S.thaiTime(0)).toEqual({ d: '', t: '', s: '' });
  });

  it('ทุกแถวของโลอยู่ครบ: นับ แก้ ลบ บอกว่าใครทำ เมื่อไร แถวไหนถูกแทนแล้ว', () => {
    const h = S.history(entries, { loc: 'r1-01-01' });
    expect(h.map((x) => [x.who, x.act, x.state])).toEqual([
      ['สมชาย', 'นับ', 'ถูกแก้'], ['สมหญิง', 'แก้', 'ใช้อยู่'], ['สมชาย', 'นับ', 'ถูกลบ'], ['สมชาย', 'ลบ', ''],
    ]);
    expect(h[0].by).toEqual({ who: 'สมหญิง', ms: T(10, 40), act: 'แก้' });
    expect(h[3]).toMatchObject({ sku: 'BBB001', lot: '9', po: '9900000002', qty: '' });
    expect(h.map(S.historyText)).toEqual(['นับ 10', 'แก้ 10 → 12 (LOT 8 → 9)', 'นับ 5', 'ลบกอง 5']);
    expect(S.history(entries, { loc: 'R1-01-02' }).map((x) => [x.act, x.state])).toEqual([['ว่าง', 'ถูกลบ'], ['ยกเลิกว่าง', '']]);
  });

  it('ผลวันแรกของโลที่ขยับ (ไม่อยู่ในแถวที่ใช้คิด) ขึ้นว่าไม่ใช้', () => {
    expect(S.history(entries.slice(0, 1), { used: [] })[0].state).toBe('ไม่ใช้ (โลขยับ นับใหม่วันที่ 2)');
  });

  it('Excel ผลนับทั้งหมด: ทุกครั้งที่กดบันทึก เรียงตามเวลา มีชื่อสินค้า ชื่อทีม และใครมาแก้ทับ', () => {
    const sh = S.historySheet(entries, { skus: [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ']], teamName: { T1: 'ทีม 1' } });
    expect(sh.aoa.length).toBe(7);
    expect(sh.aoa[0].length).toBe(sh.cols.length);
    expect(sh.aoa[1]).toEqual(['19/12/2026', '10:32:00', 1, 'ทีม 1', 'Inventory', 'สมชาย', 'R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ',
      '8', '9900000001', 10, 'นับ', 'นับ 10', 'ถูกแก้', 'สมหญิง', '19/12/2026 10:40:00']);
    expect(sh.aoa[4].slice(12, 16)).toEqual(['', 'ลบ', 'ลบกอง 5', '']);
  });
});

describe('WmsStocktake — หน้าตาพิมพ์ผิด', () => {
  it('จำนวน: สลับหลัก ศูนย์เกิน กดผิดหลักหน้า แต่หลักสุดท้ายหรือเลขหลักเดียวไม่นับ', () => {
    expect(S.qtyTypo(12, 21)).toBe(true);
    expect(S.qtyTypo(5, 50)).toBe(true);
    expect(S.qtyTypo(25, 85)).toBe(true);
    expect(S.qtyTypo(15, 12)).toBe(false);   // หลักสุดท้ายต่าง = ขาดจริงมากกว่า
    expect(S.qtyTypo(123, 132)).toBe(true);
    expect(S.qtyTypo(3, 8)).toBe(false);
    expect(S.qtyTypo(12, 30)).toBe(false);
    expect(S.qtyTypo(10, 10)).toBe(false);
  });

  it('SKU: ต่างกันหนึ่งตัว (สองตัวถ้ารหัสยาว)', () => {
    expect(S.similarCode('AAA001', 'AAA008')).toBe(true);
    expect(S.similarCode('AAA0000000001', 'AAA0000000010')).toBe(true);
    expect(S.similarCode('AAA001', 'BBB001')).toBe(false);
    expect(S.similarCode('AAA001', 'AAA001')).toBe(false);
  });
});

/* หน้ามือถือ: ส่งผลนับเบื้องหลังเสร็จ (ราว 1.5 วิหลังเพิ่มกอง) เคยวาดทั้งหน้าใหม่ ช่องที่กำลังพิมพ์กองถัดไปหลุด คีย์บอร์ดหุบ */
describe('count.html — งานเบื้องหลังไม่วาดฟอร์มที่กำลังพิมพ์ใหม่', () => {
  const HTML = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const body = (name) => {
    const at = HTML.indexOf(`async function ${name}(`);
    expect(at, `ไม่มี ${name}()`).toBeGreaterThan(-1);
    return HTML.slice(at, HTML.indexOf('\n}\n', at));
  };
  for (const name of ['flush', 'pull']) {
    it(`${name}() วาดผ่าน bgPaint เท่านั้น`, () => {
      const src = body(name);
      expect(src).toMatch(/bgPaint\(\)/);
      expect(src).not.toMatch(/(^|[^a-zA-Z])paint\(\)/m);
    });
  }
  it('bgPaint ในหน้าโลแตะแค่รายการกองกับคำเตือน', () => {
    const at = HTML.indexOf('function bgPaint(');
    const src = HTML.slice(at, HTML.indexOf('\n}\n', at));
    expect(src).toMatch(/\$\('piles'\)/);
    expect(src).not.toMatch(/\$\('main'\)/);
  });
});

/* แป้นตัวเลขของหน้ามือถือ: ช่องจำนวนคูณ / บวกได้ และปุ่มเลือก PO / LOT จากยอดตั้งต้น */
describe('แป้นตัวเลข — คูณจำนวน และปุ่มเลือก PO / LOT', () => {
  it('qtyOf: ตัวเลขธรรมดา คูณ บวก จุลภาค และค่าที่ผิดรูป', () => {
    expect(S.qtyOf('12')).toBe(12);
    expect(S.qtyOf('1,250')).toBe(1250);
    expect(S.qtyOf('4×6×3')).toBe(72);
    expect(S.qtyOf('4x6')).toBe(24);
    expect(S.qtyOf('2.5*4')).toBe(10);
    expect(S.qtyOf(' 3 × 0.5 ')).toBe(1.5);
    expect(S.qtyOf('4×6×3+5'), 'คูณก่อนบวก').toBe(77);
    expect(S.qtyOf('10+2.5')).toBe(12.5);
    expect(S.qtyOf('2+3×4')).toBe(14);
    for (const bad of ['', '×', '4×', '×4', '4××6', 'abc', '4×a', '1.2.3', '+5', '5+', '5++2', '5+×2']) expect(S.qtyOf(bad), bad).toBeNaN();
  });
  it('formDirty: แก้กองแล้วพิมพ์จำนวนเป็นตัวคูณที่ได้ค่าเดิม ไม่นับว่าแก้', () => {
    const pile = { sku: 'AAA001', long: 'AAA0000000001', lot: '9', po: '9900000001', qty: 24 };
    expect(S.formDirty({ sku: 'AAA001', lot: '9', po: '9900000001', qty: '4×6' }, pile)).toBe(false);
    expect(S.formDirty({ sku: 'AAA001', lot: '9', po: '9900000001', qty: '4×7' }, pile)).toBe(true);
  });
  const skus = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB002', 'BBB0000000002', 'ท็อปเปอร์สมมติ']];
  const pos = [
    ['9900000001', 'ผู้ผลิต ก สมมติ', ['AAA0000000001'], ['8', '9']],
    ['9900000002', 'ผู้ผลิต ข สมมติ', ['AAA0000000001', 'BBB0000000002'], ['10']],
    ['9900000003', 'ผู้ผลิต ค สมมติ', ['BBB0000000002'], ['9']],
  ];
  it('poChoices: PO ที่เคยรับ SKU นี้ (พิมพ์ SKU สั้นหรือเต็มก็ได้) ใหม่สุดก่อน ใส่ LOT แล้วเหลือ PO ที่มี LOT นั้น', () => {
    expect(S.poChoices(pos, skus, 'AAA001', '')).toEqual([['9900000002', 'ผู้ผลิต ข สมมติ'], ['9900000001', 'ผู้ผลิต ก สมมติ']]);
    expect(S.poChoices(pos, skus, 'aaa0000000001', '').map((p) => p[0])).toEqual(['9900000002', '9900000001']);
    expect(S.poChoices(pos, skus, 'AAA001', '9').map((p) => p[0])).toEqual(['9900000001']);
    expect(S.poChoices(pos, skus, 'AAA001', '7').map((p) => p[0]), 'LOT ไม่ตรงสักใบ = ขึ้นทั้งหมด').toEqual(['9900000002', '9900000001']);
    expect(S.poChoices(pos, skus, '', '')).toEqual([]);
    expect(S.poChoices([['9900000001', 'ผู้ผลิต ก สมมติ']], skus, 'AAA001', ''), 'ยอดตั้งต้นแบบเก่า').toEqual([]);
  });
  it('lotChoices: ใส่ PO แล้ว = LOT ของ PO นั้น · ยังไม่ใส่ = LOT ทุกใบที่เคยรับ SKU นี้ เรียงตัวเลขใหม่สุดก่อน', () => {
    expect(S.lotChoices(pos, skus, 'AAA001', '9900000001')).toEqual(['9', '8']);
    expect(S.lotChoices(pos, skus, 'AAA001', '')).toEqual(['10', '9', '8']);
    expect(S.lotChoices(pos, skus, 'BBB002', '0')).toEqual(['10', '9']);
    expect(S.lotChoices(pos, skus, 'AAA001', '99'), 'PO ยังพิมพ์ไม่ครบ ใช้ตาม SKU').toEqual(['10', '9', '8']);
  });
});

/* ฉากเปิดแอปของหน้ามือถือ: คลิปกับภาพนิ่งต้องมีจริง และไฟล์เล็กพอโหลดผ่านเน็ตมือถือ */
describe('count.html — ฉากเปิดแอป', () => {
  const HTML = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  it('คลิปและภาพนิ่งที่ชี้ไปมีไฟล์ ขนาดไม่เกิน 600 KB', () => {
    const v = HTML.match(/<video src="([^"]+)" poster="([^"]+)"/);
    expect(v, 'ไม่มีวิดีโอเปิดแอป').not.toBe(null);
    for (const rel of [v[1], v[2]]) {
      const file = path.resolve(__dirname, '../../public/stocktake', rel);
      expect(fs.existsSync(file), `ไม่มีไฟล์ ${rel}`).toBe(true);
      expect(fs.statSync(file).size, `${rel} ใหญ่เกิน`).toBeLessThan(600 * 1024);
    }
  });
  it('ขึ้นครั้งเดียวต่อแท็บ และไม่ขึ้นเมื่อเครื่องตั้งลดการเคลื่อนไหว', () => {
    expect(HTML).toMatch(/sessionStorage\.getItem\('wms:st:intro'\)/);
    expect(HTML).toMatch(/prefers-reduced-motion: reduce\)'\)\.matches\) document\.documentElement\.classList\.add\('intro'\)/);
  });
});

/* ปุ่มที่น้อง ๆ ขอหลังลองใช้: สแกนบาร์โค้ดช่อง SKU (มีไว้เผื่อ) · เพิ่มโล (ของวางผิดที่ / โลที่ไม่มีในรายการ) */
describe('count.html — สแกนบาร์โค้ดกับเพิ่มโล', () => {
  const HTML = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const locs = [['R1-01-01', 'R1'], ['R1-01-02', 'R1'], ['R1-02-01', 'R1'], ['A-01-01', 'A-01'], ['A-01-02', 'A-01'], ['QA', 'QA']];
  const teams = [
    { id: 'INV1', pass: 1, kind: 'Inventory', name: 'ทีม 1', zones: ['R1'] },
    { id: 'AUD1', pass: 1, kind: 'Audit', name: 'Audit 1', zones: ['R1', 'A-01'] },
    { id: 'INV2', pass: 1, kind: 'Inventory', name: 'ทีม 2', zones: ['A-01'] },
    { id: 'R2T1', pass: 2, kind: 'Inventory', name: 'รอบ 2 ทีม 1', zones: ['QA'] },
  ];
  const chk = (q, team = 'INV1', pass = 1) => S.locCheck(q, locs, teams, team, pass);

  it('locCheck: ในรายการของทีมตัวเอง = mine', () => {
    expect(chk('r1-01-02')).toMatchObject({ loc: 'R1-01-02', kind: 'mine', team: '' });
    expect(chk('A-01-01', 'AUD1').kind, 'Audit มีแถวนี้ด้วย').toBe('mine');
  });
  it('locCheck: มีในคลังแต่เป็นของทีมอื่น = other บอกชื่อทีม Inventory ก่อน Audit', () => {
    expect(chk('A-01-02')).toMatchObject({ kind: 'other', team: 'ทีม 2' });
    expect(chk('QA'), 'รอบ 2 ไม่นับว่าเป็นเจ้าของในรอบ 1').toMatchObject({ kind: 'other', team: '' });
  });
  it('locCheck: ไม่มีในคลัง แยกชื่อรูปแบบโลจริง (new) กับพิมพ์มั่ว (odd)', () => {
    expect(chk('R9-01-01').kind).toBe('new');
    expect(chk('ZZZ').kind).toBe('odd');
    expect(chk('R').kind, 'พิมพ์ไม่ถึง 2 ตัว').toBe('');
  });
  it('locCheck: ปุ่มโลที่ขึ้นต้นเหมือนกัน เรียงตามทางเดิน ไม่ซ้ำกับที่พิมพ์ตรงตัว', () => {
    expect(chk('R1-0').sug).toEqual(['R1-01-01', 'R1-01-02', 'R1-02-01']);
    expect(chk('R1-01-01').sug).toEqual([]);
    expect(S.locCheck('R1', locs, teams, 'INV1', 1, 2).sug).toHaveLength(2);
  });
  it('scanSku: ตรงกับ SKU เต็ม → ใส่ SKU สั้น · ไม่พบ = ใส่ค่าที่อ่านได้ · ตัดตัวคั่นที่มองไม่เห็น', () => {
    const skus = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['', '8850000000017', 'ของแถมสมมติ']];
    expect(S.scanSku(' AAA0000000001\n', skus)).toMatchObject({ code: 'AAA0000000001', sku: 'AAA001' });
    expect(S.scanSku('\u001d8850000000017', skus).sku, 'ไม่มี SKU สั้น ใช้ SKU เต็ม').toBe('8850000000017');
    expect(S.scanSku('08850000000017', skus).hit, 'UPC ที่มี 0 นำหน้า').not.toBe(null);
    expect(S.scanSku('4900000000000', skus)).toMatchObject({ code: '4900000000000', sku: '4900000000000', hit: null });
  });
  it('ปุ่มสแกนขึ้นเฉพาะเครื่องที่มีกล้อง ตัวอ่านสำรองล็อกเวอร์ชัน โหลดตอนกดเท่านั้น', () => {
    expect(HTML).toMatch(/\$\{CAM \? `<button type="button" class="ct-scanbtn" data-act="scan"/);
    expect(HTML).toMatch(/const SCAN_LIB = 'https:\/\/cdn\.jsdelivr\.net\/npm\/barcode-detector@\d+\.\d+\.\d+\/dist\/es\/ponyfill\.js'/);
    expect(HTML).not.toMatch(/<script[^>]+barcode-detector/);
    expect(HTML, 'ปิดกล้องตอนสลับแอป').toMatch(/document\.hidden && OV === 'scan'\) scanClose\(\)/);
  });
  it('ปุ่มเพิ่มโลขึ้นเฉพาะรอบ 1 (รอบ 2 นับเฉพาะโลที่แตกต่าง)', () => {
    expect(HTML).toMatch(/\$\{ME\.pass < 2 \? '<button type="button" class="ct-btn" data-act="addloc">\+ เพิ่มโล<\/button>' : ''\}/);
    for (const act of ['scan', 'scan-close', 'scan-torch', 'addloc', 'addloc-close', 'addloc-go']) expect(HTML, act).toContain(`case '${act}':`);
  });
});

/* เปลี่ยนทีม/ชื่อ กับ โหลดรายการใหม่ เคยอยู่ท้ายรายการโล ต้องเลื่อนลงไปหา ย้ายขึ้นแถบบนที่ติดจอ */
describe('count.html — ปุ่มเปลี่ยนทีม/โหลดใหม่อยู่แถบบน', () => {
  const HTML = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const top = HTML.slice(HTML.indexOf('function paintTop('), HTML.indexOf('\n}\n', HTML.indexOf('function paintTop(')));
  it('แถบบนมีชื่อที่แตะเปลี่ยนทีมได้ (หน้ารายการโล) กับปุ่มโหลดใหม่ (ไม่ขึ้นในหน้าโล)', () => {
    expect(top).toMatch(/t && VIEW === 'list'\s*\? `<button type="button" class="sw" data-act="who"/);
    expect(top).toMatch(/RD && VIEW !== 'loc' \? `<button type="button" class="ct-ico[^`]*data-act="reload"/);
  });
  it('ท้ายรายการโลไม่มีปุ่มซ้ำแล้ว · หน้าเลือกทีมมีปุ่มกลับไปนับต่อ', () => {
    expect(HTML).not.toMatch(/<div class="ct-foot"><button[^>]*data-act="who"/);
    expect(HTML).toContain("case 'who-cancel':");
  });
  /* คนนับหาที่เลือกชื่อไม่เจอ (อยู่ใต้การ์ดทีมทั้งหมด) และไม่รู้ว่ากลับไปเปลี่ยนทีมตรงไหน (2026-12-19) */
  it('ปุ่มบนแถบบนมีคำว่า "เปลี่ยน" ชัด ๆ · เลือกทีมแล้วขึ้นหน้าชื่อทันที มีปุ่มเลือกทีมอื่น', () => {
    expect(top).toContain('<span class="chg">เปลี่ยน</span>');
    const who = HTML.slice(HTML.indexOf('function whoView('), HTML.indexOf('\n}\n', HTML.indexOf('function whoView(')));
    const step2 = who.indexOf('if (t) {'), step1 = who.indexOf('เลือกทีมของคุณ');
    expect(step2).toBeGreaterThan(0);
    expect(step1).toBeGreaterThan(step2);   // หน้าชื่อคืนก่อน ไม่วาดการ์ดทีมทั้งหมดซ้อนข้างบน
    expect(who.slice(step2, step1)).toContain('data-act="team-other"');
    expect(who.slice(step2, step1)).toContain('data-act="who-ok"');
    expect(who.slice(step1)).not.toContain('data-act="who-ok"');
    expect(HTML).toContain("case 'team-other': PICK = { team: '', who: '' };");
  });
});

/* หน้างานเดินไม่ตรงลำดับในรายการ: เสร็จโลแล้วกลับไปรายการให้เลือกโลต่อเอง ระบบไม่เปิดโลถัดไปให้ */
describe('count.html — เสร็จโลแล้วเลือกโลต่อเอง', () => {
  const HTML = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const fn = (name) => {
    const at = HTML.indexOf(`function ${name}(`);
    expect(at, `ไม่มี ${name}()`).toBeGreaterThan(-1);
    return HTML.slice(at, HTML.indexOf('\n}\n', at));
  };
  it('ปุ่มล่างเป็น "เสร็จโลนี้" ไม่มี "โลถัดไป" และไม่มีโค้ดเปิดโลถัดไปเองแล้ว', () => {
    expect(fn('locBottom')).toContain('data-act="next">เสร็จโลนี้ ✓</button>');
    expect(HTML).not.toMatch(/โลถัดไป<\/button>/);
    expect(HTML).not.toMatch(/function nextLoc\(|nextLoc\(\)/);
    expect(fn('toList'), 'กลับรายการเสมอ ไม่เปิดโลอื่น').not.toMatch(/openLoc\(/);
  });
  it('เสร็จโล / โลนี้ว่าง / ปุ่มกลับ ไปที่รายการแล้วเลื่อนมาที่โลที่เพิ่งออกมา', () => {
    /* บันทึกกองที่พิมพ์ค้างก่อน (รอบ MFG ถาม SKU ที่ควรมีแต่ยังไม่กรอกตรงกลาง) แล้วกลับรายการ */
    expect(fn('doneLoc')).toMatch(/if \(!keepTyped\(\)\) return;/);
    expect(fn('doneLoc')).toMatch(/\n {2}toList\(loc\); cheer\(loc, before\);$/);
    expect(HTML).toMatch(/push\('ว่าง', \{\}\); toList\(loc\); cheer\(loc, before\);/);
    expect(HTML).toMatch(/case 'back': if \(VIEW !== 'loc' \|\| keepTyped\(\)\) toList\(LOC\); break;/);
    expect(fn('toList')).toMatch(/row\.scrollIntoView\(\{ block: 'center' \}\)/);
  });
  it('โลที่เพิ่งเสร็จยังโชว์ในรายการ "เหลือ" พร้อมแถบ (ยกเว้นนับครบแล้ว ให้ขึ้นข้อความนับครบ)', () => {
    const lv = fn('listView');
    expect(lv).toMatch(/const keep = \(l\) => l\.loc === NEAR && left > 0;/);
    expect(lv).toMatch(/!st\[l\.loc\] \|\| keep\(l\)/);
    expect(lv).toMatch(/ct-loc\$\{l\.loc === NEAR \? ' near' : ''\}/);
    expect(HTML).toMatch(/\.ct-loc\.near\{/);
  });
});

/* ลบรอบ: รอบทดลอง / ตั้งผิด หัวหน้าลบได้ ต้องพิมพ์ชื่อรอบยืนยัน รอบอื่นต้องไม่โดนแตะ และมือถือที่เปิดลิงก์เก่าต้องไม่เห็นของค้าง */
describe('ลบรอบ (st-round-del)', () => {
  const SUM = ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 9, '', '', 9, -1, 'ขาด', 'ขาด 1', 'ทีม 1', 'สมชาย'];
  const of = (api, tab, id, col = 0) => api.ss.tab(tab).grid.slice(1).filter((r) => r && r[col] === id).length;
  const SETS = ['ทีมและโซน', 'Location', 'ยอดตั้งต้น', 'รายการสินค้า', 'ผลสรุป'];

  it('ต้องเป็นหัวหน้า และพิมพ์ชื่อรอบตรงทุกตัว', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-round-del', round: id, confirm: ROUND.name }).error).toMatch(/รหัสหัวหน้า/);
    expect(api.post({ op: 'st-round-del', t: HEAD, round: id, confirm: 'นับใหญ่' }).error).toMatch(/ไม่ตรง/);
    expect(api.post({ op: 'st-round-del', t: HEAD, round: id }).error).toMatch(/ไม่ตรง/);
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds.map((r) => r.id)).toEqual([id]);
  });

  it('เอาแถวของรอบนี้ออกทุกแท็บ รอบอื่นอยู่ครบ · ไม่ขึ้นในรายการรอบ · ลิงก์เก่าขึ้นว่าถูกลบ ส่งผลนับไม่ได้', () => {
    const api = loadStocktake();
    const a = ready(api), b = ready(api);
    api.post({ op: 'st-count', round: a, items: [item({ uid: 'a1' }), item({ uid: 'a2', loc: 'R1-01-02' })] });
    api.post({ op: 'st-count', round: b, items: [item({ uid: 'b1' })] });
    api.post({ op: 'st-summary', t: HEAD, round: a, lines: [SUM] });
    api.post({ op: 'st-summary', t: HEAD, round: b, lines: [SUM] });
    const res = api.post({ op: 'st-round-del', t: HEAD, round: a, confirm: ` ${ROUND.name} `, by: 'หัวหน้าสมมติ' });
    expect(res).toMatchObject({ deleted: a, inPlace: true });
    expect(res.rows['บันทึกนับ']).toBe(2);
    for (const tab of SETS) {
      expect(of(api, tab, a), tab).toBe(0);
      expect(of(api, tab, b), tab).toBeGreaterThan(0);
    }
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds.map((r) => r.id)).toEqual([b]);
    expect(api.get({ api: 'st-round', round: a }).error).toMatch(/ถูกหัวหน้าลบแล้ว/);
    expect(api.get({ api: 'st-head', t: HEAD, round: a }).error).toMatch(/ถูกหัวหน้าลบแล้ว/);
    expect(api.post({ op: 'st-count', round: a, items: [item({ uid: 'a3' })] }).error).toMatch(/ถูกหัวหน้าลบแล้ว/);
    expect(api.post({ op: 'st-round-del', t: HEAD, round: a, confirm: ROUND.name }).error, 'ลบซ้ำ').toMatch(/ถูกหัวหน้าลบแล้ว/);
    const row = api.ss.tab('รอบนับ').grid.slice(1).find((r) => r[0] === a);
    expect(row[4]).toBe('ลบแล้ว');
    expect(row[13]).toBe('หัวหน้าสมมติ');
  });

  it('บันทึกนับตอนมีรอบอื่นเปิดอยู่: ล้างในที่เดิม เลขแถวของรอบนั้นไม่ขยับ หน้ากรอกที่อ่านต่อจากแถวเดิมไม่พลาดแถวใหม่', () => {
    const api = loadStocktake();
    const a = ready(api), b = ready(api);
    api.post({ op: 'st-count', round: b, items: [item({ uid: 'b1' })] });
    api.post({ op: 'st-count', round: a, items: [item({ uid: 'a1' }), item({ uid: 'a2', loc: 'R1-01-02' })] });
    const seen = api.get({ api: 'st-mine', round: b, team: 'INV1', since: 0 });
    expect(seen.last).toBe(4);
    api.post({ op: 'st-round-del', t: HEAD, round: a, confirm: ROUND.name });
    const log = api.ss.tab('บันทึกนับ');
    expect(log.getLastRow(), 'แถวท้ายของรอบที่ลบไม่หาย').toBe(4);
    expect(log.grid[2][0]).toBe('ลบแล้ว');
    expect(log.grid[2].slice(1).every((v) => v === '')).toBe(true);
    api.post({ op: 'st-count', round: b, items: [item({ uid: 'b2', loc: 'R1-01-02' })] });
    const next = api.get({ api: 'st-mine', round: b, team: 'INV1', since: seen.last });
    expect(next.rows.map((r) => r[14])).toEqual(['b2']);
    expect(next.rows[0][0], 'ต่อท้ายแถว 4 ไม่ทับ').toBe(5);
  });

  it('ไม่มีรอบไหนเปิดอยู่: เอาแถวออกจริง · รอบที่ปิดแล้วก็ลบได้ · รหัสรอบไม่ถูกใช้ซ้ำ', () => {
    const api = loadStocktake();
    const a = ready(api);
    api.post({ op: 'st-count', round: a, items: [item({ uid: 'a1' }), item({ uid: 'a2', loc: 'R1-01-02' })] });
    api.post({ op: 'st-status', t: HEAD, round: a, status: 'วิเคราะห์' });
    api.post({ op: 'st-close', t: HEAD, round: a, approver: 'หัวหน้าสมมติ', lines: [SUM] });
    const res = api.post({ op: 'st-round-del', t: HEAD, round: a, confirm: ROUND.name });
    expect(res).toMatchObject({ deleted: a, inPlace: false });
    expect(api.ss.tab('บันทึกนับ').getLastRow(), 'เหลือแค่หัวตาราง').toBe(1);
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds).toEqual([]);
    const fresh = ready(api);
    expect(fresh).not.toBe(a);
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds.map((r) => r.id)).toEqual([fresh]);
  });

  it('ตั้งสถานะ "ลบแล้ว" ผ่าน st-status ไม่ได้', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'ลบแล้ว' }).error).toBeTruthy();
    expect(api.get({ api: 'st-rounds', t: HEAD }).rounds).toHaveLength(1);
  });

  it('หน้าเว็บ: ปุ่มลบกดได้เมื่อพิมพ์ชื่อตรง · หน้ากรอกไม่ใช้ข้อมูลที่โหลดไว้ของรอบที่ถูกลบ', () => {
    const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
    expect(IDX).toMatch(/data-act="del-go" disabled/);
    expect(IDX).toMatch(/g\.disabled = !!S\.old \|\| e\.target\.value\.trim\(\) !== r\.name/);
    expect(IDX).toMatch(/op: 'st-round-del', round: r\.id, confirm: typed/);
    expect(CNT).toMatch(/if \(\/ถูกหัวหน้าลบแล้ว\/\.test\(e\.message\)\) \{ RD = null;/);
  });
});

/*
 * นับ 2 วัน: วันแรกนับ R กับโลปิด (Outbound ยังส่งของจากโลเปิด) วันที่ 2 นับ S, A, B กับโลเปิด ตอนสต๊อกนิ่ง
 * ตัดยอดเช้าวันที่ 2 ครั้งเดียว โลวันแรกที่มีรายการในสมุดหลังเริ่มนับต้องนับใหม่
 */
describe('นับ 2 วัน', () => {
  const D2 = { zones: ['A'], locs: [], openToo: 0 };
  const day2 = (o) => S.day2Of({ day2: { ...D2, ...o } });

  it('day2Of / day2Test: ทั้งโซน + โลเปิดที่ระบุ · ไม่ได้ตั้ง = นับวันเดียว', () => {
    expect(S.day2Of({})).toBe(null);
    expect(S.day2Of({ day2: { zones: [], locs: [] } })).toBe(null);
    const d = S.day2Of({ day2: { zones: ['s', 'A', 'B'], locs: ['c-01-02'], openToo: 1, row1: 500 } });
    expect(d).toMatchObject({ zones: ['S', 'A', 'B'], locs: ['C-01-02'], row1: 500, on: 0, moved: [] });
    const is = S.day2Test(d);
    expect(['S-01-01', 'A-01-01', 'B-02-03', 'C-01-02'].every(is)).toBe(true);
    expect(['R1-01-01', 'C-01-03', 'D-01-01', 'QA', ''].some(is)).toBe(false);
    expect(S.day2Test(null)('A-01-01')).toBe(false);
  });

  it('day2Wait: ก่อนเปิดวันที่ 2 โลวันที่ 2 ยังนับไม่ได้ · เปิดแล้วนับได้ทุกโล', () => {
    expect(S.day2Wait(day2())('A-01-01')).toBe(true);
    expect(S.day2Wait(day2())('R1-01-01')).toBe(false);
    expect(S.day2Wait(day2({ on: 1, at: 5 }))('A-01-01')).toBe(false);
    expect(S.day2Wait(null)('A-01-01')).toBe(false);
  });

  it('day2Plan: โลเปิดขายนอกโซนที่เลือก นับวันที่ 2 ด้วย · โลปิดกับโลว่างเป็นวันแรก', () => {
    const piles = [
      ['C-01-02', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['C-01-02', 'BBB001', 'BBB0000000001', 'สมมติ', '8', '9900000001', 5, 0],
      ['C-01-03', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 0],
      ['A-01-01', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['D-02-01', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
    ];
    expect(S.day2Plan(piles, ['s', 'A', 'B', 'A'], true)).toEqual({ zones: ['S', 'A', 'B'], locs: ['C-01-02', 'D-02-01'], openToo: 1 });
    expect(S.day2Plan(piles, ['A'], false)).toEqual({ zones: ['A'], locs: [], openToo: 0 });
  });

  it('day2Plan: QA / IQA / RIB มีของใส่ว่าเปิด ก็ยังนับวันแรก · เลือกเป็นโซนวันที่ 2 เองได้', () => {
    const piles = [
      ['QA', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['IQA', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['RIB', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['C-01-02', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
    ];
    expect(S.openLocs(piles)).toEqual(['C-01-02']);
    expect(S.day2Plan(piles, ['S', 'A', 'B'], true).locs).toEqual(['C-01-02']);
    expect(S.day2Test(S.day2Plan(piles, ['QA'], true))('QA')).toBe(true);
  });

  it('day2Plan + day1Open: โลเปิดที่หัวหน้าย้ายมานับวันแรก ตัดออกจากวันที่ 2 · อ่านกลับจากรายการที่บันทึกได้', () => {
    const piles = [
      ['C-01-02', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['C-01-03', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['A-01-01', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
      ['D-02-01', 'AAA001', 'AAA0000000001', 'สมมติ', '8', '9900000001', 5, 1],
    ];
    const plan = S.day2Plan(piles, ['S', 'A', 'B'], true, ['c-01-03', 'A-01-01']);
    expect(plan).toEqual({ zones: ['S', 'A', 'B'], locs: ['C-01-02', 'D-02-01'], openToo: 1 });
    expect(S.day2Test(plan)('C-01-03')).toBe(false);   // นับวันแรกแล้ว
    expect(S.day2Test(plan)('A-01-01')).toBe(true);    // อยู่โซน A ทั้งโซนยังวันที่ 2
    /* อ่านกลับ: โลเปิดนอกโซนวันที่ 2 ที่ไม่อยู่ในรายการ = ย้ายมาแล้ว */
    const saved = S.day2Of({ day2: { ...plan, row1: 9 } });
    expect(S.day1Open(piles, saved)).toEqual(['C-01-03']);
    expect(S.day2Plan(piles, saved.zones, true, S.day1Open(piles, saved))).toEqual(plan);   // บันทึกซ้ำไม่ดึงกลับไปวันที่ 2
    expect(S.day1Open(piles, S.day2Of({ day2: S.day2Plan(piles, ['A'], true) }))).toEqual([]);
    expect(S.day1Open(piles, S.day2Of({ day2: { zones: ['A'], locs: [], openToo: 0 } }))).toEqual([]);   // ไม่ได้ติ๊กโลเปิด
    expect(S.day1Open(piles, null)).toEqual([]);
  });

  it('voidMoved: โลวันแรกที่ขยับ ผลนับก่อนเปิดวันที่ 2 ไม่ใช้ · นับใหม่หลังเปิดอยู่ครบ · โลอื่นไม่โดน', () => {
    const at = Date.parse('2026-11-16T08:00:00+07:00');
    const d = day2({ on: 1, at, moved: ['R1-01-01'] });
    const e = (o) => ({ uid: o.uid, loc: 'R1-01-01', type: 'นับ', at: at - 20 * 3600000, clientAt: new Date(at - 20 * 3600000).toISOString(), ...o });
    const rows = [
      e({ uid: 'day1' }),
      e({ uid: 'other', loc: 'R1-01-02' }),
      e({ uid: 'late', at: at + 60000 }),                                              // นับวันแรก เครื่องออฟไลน์ ส่งถึงชีตวันที่ 2
      e({ uid: 'day2', at: at + 3600000, clientAt: new Date(at + 3590000).toISOString() }),
      e({ uid: 'skew', at: at + 600000, clientAt: new Date(at - 5 * 60000).toISOString() }),   // นาฬิกามือถือช้า 5 นาที
      e({ uid: 'local', at: new Date(at + 7200000).toISOString(), clientAt: undefined }),      // แถวในเครื่องยังไม่ได้ส่ง
      e({ uid: 'just', at: at - 60000, clientAt: new Date(at - 60000).toISOString() }),        // ชีตรับก่อนเปิดวันที่ 2 นาทีเดียว = ยังเป็นของวันแรก
    ];
    expect(S.voidMoved(rows, d).map((x) => x.uid)).toEqual(['other', 'day2', 'skew', 'local']);
    expect(S.voidMoved(rows, day2({ moved: ['R1-01-01'] })), 'ยังไม่เปิดวันที่ 2').toHaveLength(7);
    expect(S.voidMoved(rows, null)).toHaveLength(7);
  });

  it('day2Moved: แถวสมุดหลังเริ่มวันแรกที่แตะโลวันแรก = นับใหม่ · ขายจากโลเปิด (โลวันที่ 2) ไม่นับ', () => {
    const fifo = {
      skus: [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ']], pos: ['9900000001'], days: ['2026-11-15'],
      locs: ['R1-01-01', 'R1-01-02', 'A-01-01', 'C-01-02', 'C-01-03', 'DOCKLOAD'],
      rows: [
        [500, 0, 8, 0, -1, 0, 10, 0, 0, 8],     // ก่อนเริ่มวันแรก
        [501, 0, 8, 0, 2, -1, 1, 2, 0, 8],      // ขายจาก A-01-01 (วันที่ 2) ปกติ
        [502, 0, 8, 0, 3, -1, 1, 2, 0, 8],      // ขายจาก C-01-02 (โลเปิด วันที่ 2) ปกติ
        [503, 0, 8, 0, 0, 2, 2, 1, 0, 9],       // เบิกจาก R1-01-01 ไปเติม A-01-01 → R1-01-01 ขยับ
        [504, 0, 8, 0, -1, 4, 3, 0, 0, 8],      // รับเข้า C-01-03 (โลปิด วันแรก) → ขยับ
        [505, 0, 8, 0, 4, 5, 1, 1, 0, 8],       // C-01-03 → DOCKLOAD (ไม่อยู่ในรายการนับ)
      ],
    };
    const d = S.day2Of({ day2: { zones: ['A'], locs: ['C-01-02'], row1: 500 } });
    const names = ['R1-01-01', 'R1-01-02', 'A-01-01', 'C-01-02', 'C-01-03'];
    const moved = S.day2Moved(fifo, d, names);
    expect(moved.map((m) => m.loc), 'เรียงตามทางเดิน').toEqual(['R1-01-01', 'C-01-03']);
    expect(moved[1].rows.map((r) => r.row)).toEqual([504, 505]);
    expect(S.day2Moved(fifo, S.day2Of({ day2: { zones: ['A'] } }), names), 'ยังไม่รู้แถวเริ่มวันแรก').toEqual([]);
  });

  it('analyze: โลที่รอวันที่ 2 ยังไม่เอามาคิด ทั้งยอดในสมุดและรายการโล · เปิดวันที่ 2 แล้วคิดครบ', () => {
    const piles = [PILES[0], PILES[1], PILES[2]];
    const locs = LOCS.map((l) => ({ loc: l[0], zone: l[1], group: l[2] }));
    const run = (d) => S.analyze({ piles, entries: [], teams: TEAMS.map((t) => ({ ...t, pass: 1 })), locs, skus: [], pass: 1, day2: d });
    const locsOf = (res) => [...new Set(res.lines.map((l) => l.loc))].sort();
    expect(locsOf(run(null))).toEqual(['A-01-01', 'A-01-02', 'R1-01-01', 'R1-01-02']);
    expect(locsOf(run(day2()))).toEqual(['R1-01-01', 'R1-01-02']);
    expect(locsOf(run(day2({ on: 1, at: 5 })))).toEqual(['A-01-01', 'A-01-02', 'R1-01-01', 'R1-01-02']);
  });

  /* ── สคริปต์ ── */
  const set = (api, id, d) => api.post({ op: 'st-day2', t: HEAD, round: id, day2: d });

  it('st-day2: หัวหน้าเท่านั้น ตั้งได้ตอนตั้งค่า / นับรอบ 1 ยกเลิกได้ · เริ่มนับแล้วจำแถวสุดท้ายในสมุด', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    expect(api.post({ op: 'st-day2', round: id, day2: D2 }).error).toMatch(/รหัสหัวหน้า/);
    expect(set(api, id, { zones: ['a', 'A'], locs: ['r1-01-02'], openToo: 1 }).round.settings.day2).toEqual({ zones: ['A'], locs: ['R1-01-02'], openToo: 1, row1: 0 });
    const started = api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    expect(started.round.settings.day2.row1, 'แถวสุดท้ายตอนดึงยอดตั้งต้น').toBe(500);
    expect(set(api, id, null).round.settings.day2).toBeUndefined();
    expect(set(api, id, D2).round.settings.day2.row1, 'ตั้งหลังเริ่มนับ').toBe(500);
  });

  it('บันทึกรอบจากหน้าที่เปิดค้างไว้ไม่ทับค่าแบ่งวัน', () => {
    const api = loadStocktake();
    const id = ready(api);
    set(api, id, D2);
    const res = api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id, settings: { auditMin: 30 } } });
    expect(res.round.settings).toMatchObject({ auditMin: 30, day2: { zones: ['A'], row1: 500 } });
  });

  it('วันแรก: หน้ากรอกไม่เห็นโลที่รอวันที่ 2 และสคริปต์ไม่รับผลนับของโลนั้น · ปิดรับรอบ 1 วันแรกได้ แต่ปิดรอบไม่ได้จนกว่าจะเปิดวันที่ 2', () => {
    const api = loadStocktake();
    const id = ready(api);
    set(api, id, D2);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.round.day).toBe(1);
    expect(view.locs.map((l) => l[0])).toEqual(['R1-01-01', 'R1-01-02']);
    expect(view.wait).toEqual([['A-01-01', 'A-01'], ['A-01-02', 'A-01']]);
    expect(view.day2).toMatchObject({ zones: ['A'], on: 0, moved: [] });
    const res = api.post({ op: 'st-count', round: id, team: 'INV1', items: [item({ uid: 'r1' }), item({ uid: 'a1', team: 'INV2', who: 'มานะ', loc: 'A-01-01' })] });
    expect(res.saved).toBe(1);
    expect(res.rejected).toEqual([{ uid: 'a1', why: expect.stringMatching(/นับวันที่ 2/) }]);
    expect(res.round.day).toBe(1);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).round.status, 'รุ่น 9: เคลียร์รอบ 2/3 ของวันแรกได้').toBe('วิเคราะห์');
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 8, '', '', 8, -2, 'ขาด', 'ยอดจากรอบ 1', 'ทีม 1', 'สมชาย']] }).error).toMatch(/ยังไม่ได้เปิดนับวันที่ 2/);
  });

  it('เปิดวันที่ 2: หลังเริ่มนับรอบ 1 เปิดซ้ำไม่ได้ · หน้ากรอกเห็นครบทุกโล รู้ว่าโลไหนต้องนับใหม่ · ส่งผลนับโลวันที่ 2 ได้', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    expect(api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: [] }).error).toMatch(/ไม่ได้แบ่งนับ 2 วัน/);
    set(api, id, D2);
    expect(api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: [] }).error).toMatch(/หลังเริ่มนับรอบ 1/);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    expect(api.post({ op: 'st-day2-open', round: id, moved: [] }).error).toMatch(/รหัสหัวหน้า/);
    const res = api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: ['r1-01-02', 'R1-01-02'], by: 'หัวหน้าสมมติ' });
    expect(res.round.settings.day2).toMatchObject({ zones: ['A'], row1: 500, on: 1, moved: ['R1-01-02'], by: 'หัวหน้าสมมติ' });
    expect(res.round.settings.day2.at).toBeGreaterThan(0);
    expect(api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: [] }).error).toMatch(/เปิดนับวันที่ 2 ไปแล้ว/);
    expect(set(api, id, null).error).toMatch(/เปลี่ยนการแบ่งวันไม่ได้/);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.round.day).toBe(2);
    expect(view.locs).toHaveLength(4);
    expect(view.wait).toEqual([]);
    expect(view.day2).toMatchObject({ on: 1, moved: ['R1-01-02'] });
    expect(api.post({ op: 'st-count', round: id, items: [item({ uid: 'a1', team: 'INV2', who: 'มานะ', loc: 'A-01-01' })] }).saved).toBe(1);
    expect(api.get({ api: 'st-mine', round: id, team: 'INV2', since: 0 }).round.day).toBe(2);
    expect(api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' }).round.status).toBe('วิเคราะห์');
  });

  it('รอบที่ไม่ได้แบ่งวัน: หน้ากรอกได้ทุกโล day = 0 เหมือนเดิม', () => {
    const api = loadStocktake();
    const id = ready(api);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.round.day).toBe(0);
    expect(view.locs).toHaveLength(4);
    expect(view.wait).toEqual([]);
    expect(view.day2).toBe(null);
  });
});

/* นับ 2 วัน: สายไฟของสองหน้า — หลุดเส้นใดเส้นหนึ่ง ตัวเลขจะผิดแบบเงียบ ๆ (โลที่ยังขายอยู่ถูกนับ / ผลนับวันแรกของโลที่ขยับถูกใช้) */
describe('นับ 2 วัน — หน้าหัวหน้าและหน้ากรอก', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');

  it('หน้าหัวหน้า: ก่อนเปิดวันที่ 2 ความคืบหน้ากับผลวิเคราะห์ไม่รวมโลที่รอ · แถวที่ใช้คิดตัดผลนับวันแรกของโลที่ขยับ', () => {
    expect(IDX).toMatch(/function countLocs\(\) \{ const w = ST\.day2Wait\(day2\(\)\); return countLocsAll\(\)\.filter\(l => !w\(l\.loc\)\); \}/);
    expect(IDX).toMatch(/S\.log = ST\.voidMoved\(S\.raw, day2\(\)\);/);
    expect(IDX).toMatch(/ST\.analyze\(\{[^}]*pass: 1, day2: day2\(\) \}\)/);
  });

  it('หน้าหัวหน้า: เปิดวันที่ 2 = ดึงยอดสมุดใหม่ก่อน แล้วส่งโลวันแรกที่ขยับ · ปิดรอบไม่ได้ถ้ายังไม่เปิดวันที่ 2', () => {
    const at = IDX.indexOf('async function openDay2(');
    const body = IDX.slice(at, IDX.indexOf('\n}\n', at));
    expect(body.indexOf('await pullCore(r)')).toBeGreaterThan(-1);
    expect(body.indexOf("op: 'st-day2-open'")).toBeGreaterThan(body.indexOf('await pullCore(r)'));
    expect(body).toMatch(/ST\.day2Moved\(fifo, d, /);
    expect(IDX).toMatch(/if \(d2c && !d2c\.on\) \{ alert\('ยังปิดรอบไม่ได้/);
  });

  it('หน้าหัวหน้า: เช็คสมุดวันแรกดูเฉพาะแถวที่แตะโลวันแรก (ขายจากโลเปิดเป็นเรื่องปกติ)', () => {
    expect(IDX).toMatch(/list = list\.filter\(m => mine\.has\(ST\.up\(m\.from\)\) \|\| mine\.has\(ST\.up\(m\.to\)\)\);/);
  });

  it('หน้าหัวหน้า: ดึงยอดตั้งต้นใหม่ตอนยังไม่เริ่มนับ อัปเดตโลเปิดที่นับวันที่ 2 ให้ · เริ่มนับแล้วไม่เปลี่ยน', () => {
    expect(IDX).toMatch(/d2 && !d2\.on && d2\.openToo && r\.status === 'ตั้งค่า' \? ST\.day2Plan\(b\.piles, d2\.zones, true, keep\) : null/);
    expect(IDX).toContain('const keep = d2 && S.head ? ST.day1Open(S.head.piles, d2) : [];');
  });

  it('หน้ากรอก: ตัดผลนับวันแรกของโลที่ขยับ · กันเพิ่มโลที่รอวันที่ 2 · หัวหน้าเปิดวันที่ 2 แล้วโหลดรายการใหม่เอง', () => {
    expect(CNT).toMatch(/return ST\.voidMoved\(ST\.merge\(\(MINE && MINE\.rows\) \|\| \[\], local\), RD && RD\.day2\);/);
    expect(CNT).toMatch(/go\.disabled = !c\.kind \|\| wait;/);
    expect(CNT).toMatch(/if \(!c\.kind \|\| waitLoc\(c\.loc\)\) return;/);
    expect(CNT).toMatch(/RD\.round\.day !== day\) \{ DAY_MSG = RD\.round\.day === 2; setTimeout\(loadRound, 0\); \}/);
  });
});

/*
 * ห้องควบคุมการนับ: หัวหน้าดูหน้านี้ตัดสินใจระหว่างวันนับ (ย้ายคน เรียกทีมที่เงียบ สงสัยยอดตั้งต้น)
 * ตัวเลขผิดแล้วตัดสินใจผิดทั้งวัน: เวลาเสร็จ ความเร็ว ทีมเงียบ แถวที่ต่างกับสมุดผิดปกติ
 */
describe('ห้องควบคุมการนับ', () => {
  const T = Date.parse('2026-12-20T10:00:00+07:00');
  const M = 60000;
  const row = (g, n, zone = 'R') => Array.from({ length: n }, (_, i) => ({ loc: `${g}-01-${String(i + 1).padStart(2, '0')}`, group: g, zone }));
  const TM = [
    { id: 'INV1', pass: 1, kind: 'Inventory', name: 'ทีม 1', zones: ['R1'] },
    { id: 'INV2', pass: 1, kind: 'Inventory', name: 'ทีม 2', zones: ['R2'] },
    { id: 'AUD1', pass: 1, kind: 'Audit', name: 'วิไล', zones: ['R1', 'R2'] },
  ];
  /** แถวนับ: min = กี่นาทีก่อนตอนนี้ */
  const e = (loc, min, o) => ({ uid: `${loc}@${min}`, pass: 1, team: 'INV1', kind: 'Inventory', who: 'สมชาย', loc, type: 'นับ', qty: 1, at: T - min * M, ...o });
  const run = (o) => S.control({ teams: TM, now: T, counting: true, ...o });

  it('cellPos: แร็ค = ช่อง × ชั้น · พื้น = ตำแหน่ง (ชั้นถ้ามี) · ชื่อพิเศษ = ช่องเดียว', () => {
    expect(S.cellPos('r1-03-02')).toEqual({ col: 3, row: 2 });
    expect(S.cellPos('A-01-02')).toEqual({ col: 2, row: 1 });
    expect(S.cellPos('A-01-02-03')).toEqual({ col: 2, row: 3 });
    expect(S.cellPos('QA')).toEqual({ col: 1, row: 1 });
  });

  it('ความเร็วกับเวลาเสร็จ: คิดจากเวลาที่ใช้ต่อโล ทีมที่ช้าสุดคือเวลาเสร็จของทั้งรอบ ความเร็วรวม = ทุกทีมรวมกัน', () => {
    const locs = row('R1', 10).concat(row('R2', 20));
    const entries = [29, 24, 19, 14, 9, 4].map((m, i) => e(locs[i].loc, m))
      .concat([28, 20, 12, 4].map((m, i) => e(locs[10 + i].loc, m, { team: 'INV2', who: 'มานะ' })));
    const r = run({ locs, entries });
    expect(r).toMatchObject({ total: 30, done: 10, left: 20, pct: 33, paused: 0, active: 2, pace: 19.5 });
    const [a, b] = r.teams;
    expect(a, 'โลละ 5 นาที').toMatchObject({ id: 'INV1', done: 6, left: 4, pace: 12, idle: 4, here: 1, guess: false });
    expect((a.eta - T) / M).toBeCloseTo(20, 5);
    expect(b, 'โลละ 8 นาที').toMatchObject({ id: 'INV2', done: 4, left: 16, pace: 7.5 });
    expect((b.eta - T) / M).toBeCloseTo(128, 5);
    expect(r.etaTeam, 'ทีม 2 เหลือเยอะกว่าและช้ากว่า').toBe('INV2');
    expect(r.eta).toBe(b.eta);
    expect(r.teams.map((t) => t.id), 'Audit ไม่อยู่ในช่องทีม').toEqual(['INV1', 'INV2']);
    expect(r.alerts).toEqual([{ level: 'info', code: 'slow', team: 'INV2', text: 'ทีม 2 จะเสร็จช้ากว่า ทีม 1 ราว 108 นาที' }]);
  });

  it('เพิ่งเริ่มนับ: โลเดียวยังไม่รู้ว่าใช้เวลาเท่าไร ยังไม่บอกความเร็วกับเวลาเสร็จ · สองโลขึ้นไปถึงบอก', () => {
    const locs = row('R1', 10);
    const one = run({ locs, entries: [e(locs[0].loc, 1)] });
    expect(one.teams[0]).toMatchObject({ pace: 0, eta: 0, started: true });
    expect(one.eta, 'ไม่เดาเวลาเสร็จจากโลเดียว').toBe(0);
    expect(run({ locs, entries: [e(locs[0].loc, 10), e(locs[1].loc, 2)] }).teams[0].pace, 'โลละ 8 นาที').toBe(7.5);
  });

  it('โลที่กองเยอะ: ใช้เวลานานแต่มีแถวเข้ามาเรื่อย ๆ ยังเป็นเวลาทำงาน ไม่ถูกมองเป็นช่วงพัก', () => {
    const locs = row('R1', 10);
    const entries = [40, 35, 30, 25, 20].map((m) => e(locs[0].loc, m)).concat([e(locs[1].loc, 15)]);
    expect(run({ locs, entries }).teams[0].pace, 'หนึ่งโลใช้ 25 นาที').toBe(2.4);
  });

  it('พักเที่ยง: ช่วงที่ทีมไม่ส่งอะไรเลยเกิน 10 นาทีไม่นับเป็นเวลาทำงาน · ทั้งรอบหยุดบอกว่าหยุดกี่นาที ไม่เตือนรายทีม', () => {
    const locs = row('R1', 10).concat(row('R2', 10));
    const before = [70, 65, 60, 55, 50, 45].map((m, i) => e(locs[i].loc, m))
      .concat([62, 48].map((m, i) => e(locs[10 + i].loc, m, { team: 'INV2', who: 'มานะ' })));
    const r = run({ locs, entries: before });
    expect(r.paused).toBe(45);
    expect(r.active).toBe(0);
    expect(r.teams[0].pace, 'ความเร็วของช่วงก่อนพัก').toBe(12);
    expect(r.teams[1], 'สองโลห่างกัน 14 นาที ไม่มีแถวคั่น = ไม่รู้เวลาทำงานจริง ใช้ของทีมอื่นไปก่อน').toMatchObject({ pace: 0, guess: true });
    expect(r.eta).toBeGreaterThan(T);
    expect(r.alerts.map((x) => [x.level, x.code])).toEqual([['info', 'paused']]);
    expect(r.alerts[0].text).toBe('ทุกทีมหยุดนับ 45 นาที');
    /* กลับจากพักแล้วนับได้โลเดียว: ความเร็วยังเป็นของช่วงก่อนพัก ไม่ใช่หนึ่งโลใน 44 นาที (เคยขึ้นว่าเสร็จเกิน 12 ชม.) */
    const back = run({ locs, entries: before.concat([e(locs[6].loc, 1)]) });
    expect(back.paused).toBe(0);
    expect(back.teams[0]).toMatchObject({ done: 7, left: 3, pace: 12 });
    expect((back.teams[0].eta - T) / M).toBeCloseTo(15, 5);
  });

  it('หยุดข้ามคืน (เช้าวันที่ 2): บอกเป็นชั่วโมง ไม่ใช่ 890 นาที', () => {
    expect(S.spanText(45)).toBe('45 นาที');
    expect(S.spanText(119)).toBe('119 นาที');
    expect(S.spanText(900)).toBe('15 ชม.');
    const locs = row('R1', 10).concat(row('R2', 10));
    const r = run({ locs, entries: [e(locs[0].loc, 900), e(locs[1].loc, 895), e(locs[10].loc, 890, { team: 'INV2', who: 'มานะ' })] });
    expect(r.alerts.map((x) => x.text)).toEqual(['ทุกทีมหยุดนับ 15 ชม.']);
    expect(r.teams[0].pace, 'ความเร็วของเมื่อวานยังใช้ประมาณเวลาเสร็จของวันนี้ได้').toBe(12);
  });

  it('ทีมเงียบขณะที่ทีมอื่นยังนับ = เตือนพร้อมโลล่าสุด · ทีมที่ยังไม่เริ่มหลังคนอื่นเริ่มไป 20 นาที = เตือน', () => {
    const locs = row('R1', 10).concat(row('R2', 10));
    const quiet = run({ locs, entries: [e(locs[0].loc, 40), e(locs[1].loc, 25), e(locs[10].loc, 3, { team: 'INV2', who: 'มานะ' })] });
    expect(quiet.alerts.filter((x) => x.level === 'warn')).toEqual([
      { level: 'warn', code: 'idle', team: 'INV1', text: 'ทีม 1 เงียบ 25 นาที ล่าสุดที่ R1-01-02 (สมชาย)' },
    ]);
    const late = run({ locs, entries: [e(locs[0].loc, 30), e(locs[1].loc, 25), e(locs[2].loc, 2)] });
    expect(late.alerts.filter((x) => x.level === 'warn')).toEqual([{ level: 'warn', code: 'unstarted', team: 'INV2', text: 'ทีม 2 ยังไม่เริ่มนับ' }]);
    expect(late.teams[0].pace).toBe(12);
    expect(late.teams[1], 'ยังไม่มีความเร็วของตัวเอง ใช้ของทีมอื่นไปก่อน').toMatchObject({ started: false, pace: 0, guess: true });
    expect((late.teams[1].eta - T) / M).toBeCloseTo(50, 5);
    expect(late).toMatchObject({ etaTeam: 'INV2', etaGuess: true });
    const closed = run({ locs, counting: false, entries: [e(locs[0].loc, 40), e(locs[10].loc, 3, { team: 'INV2', who: 'มานะ' })] });
    expect(closed.alerts, 'ปิดรับนับแล้วไม่เตือนเรื่องทีมเงียบ').toEqual([]);
  });

  it('ทีมหนึ่งเสร็จแล้ว อีกทีมยังเหลืออีกนาน = บอกให้ย้ายไปช่วย', () => {
    const locs = row('R1', 2).concat(row('R2', 30));
    const entries = [e(locs[0].loc, 20), e(locs[1].loc, 15)].concat([25, 5].map((m, i) => e(locs[2 + i].loc, m, { team: 'INV2', who: 'มานะ' })));
    const r = run({ locs, entries });
    expect(r.teams[0]).toMatchObject({ left: 0, pct: 100, eta: 0 });
    expect(r.alerts.map((x) => x.code)).toEqual(['help']);
    expect(r.alerts[0].text).toBe('ทีม 1 เสร็จแล้ว ย้ายไปช่วย ทีม 2 ได้ (เหลือ 28 โล)');
  });

  it('ผัง: ยังไม่นับ / ตรง / ต่างกับสมุด / นับใหม่ / รอวันที่ 2 · จุดคนนับอยู่ที่โลล่าสุดใน 5 นาที · Audit ไม่นับว่านับแล้ว', () => {
    const locs = row('R1', 5);
    const wait = ['A-01-01', 'A-01-02'].map((loc) => ({ loc, group: 'A-01', zone: 'A' }));
    const entries = [
      e('R1-01-01', 30), e('R1-01-02', 12), e('R1-01-02', 3, { uid: 'again', who: 'สมหญิง' }),
      e('R1-01-04', 2, { team: 'AUD1', kind: 'Audit', who: 'วิไล' }),
      e('R1-01-05', 50, { uid: 'gone' }), e('R1-01-05', 49, { uid: 'cancel', type: 'ยกเลิก', ref: 'gone' }),
    ];
    const r = run({ locs, wait, entries, lines: [{ loc: 'R1-01-02', group: 'ขาด' }, { loc: 'R1-01-01', group: 'ตรง' }, { loc: 'R1-01-03', group: 'ยังไม่นับ' }], again: ['r1-01-03'] });
    expect(Object.fromEntries(Object.entries(r.cells).map(([l, c]) => [l, c.s]))).toEqual({
      'R1-01-01': 'ok', 'R1-01-02': 'bad', 'R1-01-03': 'again', 'R1-01-04': 'todo', 'R1-01-05': 'todo', 'A-01-01': 'wait', 'A-01-02': 'wait',
    });
    expect(r.cells['R1-01-02']).toMatchObject({ who: ['สมชาย', 'สมหญิง'], here: ['สมหญิง'], team: 'INV1', at: T - 12 * M });
    expect(r.cells['R1-01-04'].here, 'Audit ก็ขึ้นจุดบนผัง').toEqual(['วิไล']);
    expect(r).toMatchObject({ total: 5, done: 2, active: 2, acc: { checked: 2, ok: 1, pct: 50 } });
    expect(r.groups.map((g) => [g.group, g.total, g.done, g.bad, g.wait, g.team])).toEqual([['R1', 5, 2, 1, 0, 'INV1'], ['A-01', 0, 0, 0, 2, '']]);
    expect(r.alerts.map((x) => x.code)).toEqual(['again']);
  });

  it('แถวที่ต่างกับสมุดผิดปกติ: นับแล้ว 5 โลขึ้นไป ต่าง 3 โลและ 40% ขึ้นไป = เตือน (ติดป้ายว่าห้ามขึ้นจอคนนับ)', () => {
    const locs = row('R1', 10);
    const entries = [9, 8, 7, 6, 5].map((m, i) => e(locs[i].loc, m));
    const bad = (n) => locs.slice(0, n).map((l) => ({ loc: l.loc, group: 'เกิน' }));
    expect(run({ locs, entries, lines: bad(2) }).alerts).toEqual([]);
    const r = run({ locs, entries, lines: bad(3) });
    expect(r.alerts).toEqual([{ level: 'warn', code: 'spike', blind: true, group: 'R1', text: expect.stringMatching(/^แถว R1 ต่างกับสมุด 3 จาก 5 โล/) }]);
    expect(run({ locs, entries: entries.slice(0, 4), lines: bad(4) }).alerts, 'นับยังไม่ถึง 5 โล ยังไม่สรุป').toEqual([]);
  });

  it('ครบทุกโล = 100% กับข้อความนับครบ · เหลือโลเดียวจากพันโลยังไม่ขึ้น 100', () => {
    const locs = row('R1', 3);
    const done = run({ locs, entries: locs.map((l, i) => e(l.loc, 9 - i)) });
    expect(done).toMatchObject({ pct: 100, left: 0, eta: 0 });
    expect(done.alerts).toEqual([{ level: 'ok', code: 'done', text: 'นับครบทุกโลแล้ว' }]);
    const many = Array.from({ length: 1000 }, (_, i) => ({ loc: `R1-${String(i + 1).padStart(4, '0')}-01`, group: 'R1', zone: 'R' }));
    expect(run({ locs: many, entries: many.slice(0, 999).map((l) => e(l.loc, 5)) }).pct).toBe(99);
  });

  it('นาฬิกาเครื่องหัวหน้าช้ากว่าชีต: ไม่ขึ้นว่าทีมเงียบติดลบ ใช้เวลาของแถวล่าสุดเป็นตอนนี้', () => {
    const locs = row('R1', 4);
    const r = run({ locs, entries: [e(locs[0].loc, -7)] });
    expect(r.now).toBe(T + 7 * M);
    expect(r.teams[0]).toMatchObject({ idle: 0, here: 1 });
  });

  it('รอบ 2: ทีมได้เป็นรายโล ใช้แถวของรอบนับ 2 เท่านั้น', () => {
    const locs = row('R1', 3);
    const teams = TM.concat([{ id: 'INV2', pass: 2, kind: 'Inventory', name: 'ทีม 2', zones: ['R1-01-01', 'R1-01-02'] }]);
    const r = S.control({ locs: locs.slice(0, 2), teams, pass: 2, now: T, counting: true, entries: [e('R1-01-01', 20), e('R1-01-02', 3, { pass: 2, team: 'INV2', who: 'มานะ' })] });
    expect(r).toMatchObject({ total: 2, done: 1 });
    expect(r.teams.map((t) => [t.id, t.total, t.done])).toEqual([['INV2', 2, 1]]);
    expect(r.cells['R1-01-02']).toMatchObject({ s: 'ok', team: 'INV2' });
    expect(r.cells['R1-01-01'].s, 'นับในรอบ 1 ไม่นับว่ารอบ 2 นับแล้ว').toBe('todo');
  });
});

/* ห้องควบคุมบนหน้าหัวหน้า: จอทีวีเปิดให้คนนับเห็น ถ้าหลุดบอกว่าโลไหนต่างกับสมุด การนับแบบไม่รู้ยอดก็ไม่มีความหมาย */
describe('ห้องควบคุมการนับ — หน้าหัวหน้ากับจอทีวี', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const fn = (name) => {
    const at = IDX.indexOf(`function ${name}(`);
    expect(at, `ไม่มี ${name}()`).toBeGreaterThan(-1);
    return IDX.slice(at, IDX.indexOf('\n}\n', at));
  };

  it('มีแท็บห้องควบคุม และดึงบันทึกนับเองทุก 20 วินาทีตอนเปิดแท็บนี้', () => {
    expect(IDX).toMatch(/\['control', 'ห้องควบคุม', '\.\.\/icons\/boxes\.png'\]/);
    expect(IDX).toMatch(/const LIVE_TABS = \['control', 'progress', 'analyze', 'round2', 'close', 'report'];/);
    expect(IDX).toMatch(/if \(\+\+POLL_N % 3 && TAB !== 'control'\) return;/);
    expect(IDX).toMatch(/\}, POLL_MS \/ 3\);/);
    expect(fs.existsSync(path.resolve(__dirname, '../../public/icons/boxes.png'))).toBe(true);
  });

  it('จอทีวี: ช่องที่ต่างกับสมุดแสดงเป็นนับแล้ว กดดูรายละเอียดไม่ได้ ไม่มีตัวเลขความแม่นยำ คำเตือนที่บอกผลต่างไม่ขึ้น', () => {
    expect(fn('ctShown')).toMatch(/return CT\.tv && s === 'bad' \? 'ok' : s;/);
    const cell = fn('ctCell');
    expect(cell, 'ข้อความกับสีของช่องมาจากสีที่แสดงจริง').toMatch(/CT_STATE\[shown\]/);
    expect(cell).not.toMatch(/CT_STATE\[c\.s\]/);
    expect(cell, 'จอทีวีไม่มีปุ่มในผัง').toMatch(/return CT\.tv \|\| c\.s === 'wait'\s*\? `<i class=/);
    expect(fn('ctSel')).toMatch(/if \(!c \|\| CT\.tv\) return '';/);
    const view = fn('controlView');
    expect(view).toMatch(/controlAlerts\(cm\)\.filter\(a => !\(tv && a\.blind\)\)/);
    expect(view, 'ช่องตรงกับสมุดมีเฉพาะหน้าหัวหน้า').toMatch(/\(tv \? kpi\('เหลือ'/);
    expect(fn('ctMap')).toMatch(/\$\{CT\.tv \? '' : key\('bad', 'ต่างกับสมุด'\)\}/);
  });

  it('จอทีวีซ่อนเมนูกับแท็บ จึงเปิดได้เฉพาะตอนมีรอบให้ดู และกดออกได้ทั้งปุ่มกับ Esc', () => {
    expect(IDX).toMatch(/classList\.toggle\('st-tv', CT\.tv && TAB === 'control' && !!S\.head && S\.rid !== 'new'/);
    expect(IDX).toMatch(/else if \(act === 'tv-exit'\) setTv\(false\);/);
    expect(IDX).toMatch(/if \(e\.key !== 'Escape' \|\| TAB !== 'control'\) return;\s+if \(CT\.tv && !document\.fullscreenElement\) setTv\(false\);/);
    /* Esc นอกจอทีวี = ปิดกล่องรายละเอียดโลที่ลอยอยู่ */
    expect(IDX).toMatch(/else if \(!CT\.tv && CT\.sel\) \{ CT\.sel = ''; paintBody\(\); \}/);
  });
});

/* สำเนาสมุดพังครึ่งเดียวตอบมาเหมือนปกติ ยอดตั้งต้นจะขาดเป็นก้อน (16/11 สูตร IMPORTRANGE เพิ่งพังจริง) และลิงก์ที่เปิดในแอป LINE อาจทำผลนับในเครื่องหาย */
describe('กันยอดตั้งต้นผิดกับผลนับหาย', () => {
  const row = (n) => [n, 0, '8', 0, -1, 0, 1, 0, -1, 8];
  const rows = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i));
  const fifo = (o) => ({ rows: rows(2, 900), last: '2026-11-14', sheet: { end: 30000 }, ...o });

  it('สมุดครบ ไม่เตือนอะไร และบอกจำนวนแถวกับวันขายล่าสุด', () => {
    const c = S.ledgerCheck(fifo(), { cutoff: '2026-11-14 18:00' });
    expect(c.stop).toEqual([]);
    expect(c.ask).toEqual([]);
    expect(c.info).toMatchObject({ rows: 899, first: 2, lastRow: 900, lastDate: '2026-11-14' });
  });

  it('ไม่ดึง: ไม่มีแถว / แถวต้นสมุดหาย / แถวหายเป็นช่วงกลาง / สั้นลงจากชุดก่อนในรอบเดียวกัน', () => {
    expect(S.ledgerCheck(fifo({ rows: [] }), {}).stop[0]).toMatch(/ไม่มีแถว/);
    expect(S.ledgerCheck(fifo({ rows: rows(20001, 20500) }), {}).stop[0]).toMatch(/แถวต้นสมุดหาย.*20,001/);
    const mid = S.ledgerCheck(fifo({ rows: rows(2, 400).concat(rows(1500, 1600)) }), {});
    expect(mid.stop[0]).toMatch(/แถว 401–1,499 ว่างหมด \(1,099 แถว\)/);
    expect(S.ledgerCheck(fifo(), { prevRow: 950 }).stop[0]).toMatch(/สมุดสั้นลง.*950.*900/);
    expect(S.ledgerCheck(fifo(), { prevRow: 900 }).stop, 'ดึงซ้ำได้แถวเท่าเดิม = ปกติ').toEqual([]);
  });

  it('แถวว่างไม่กี่ร้อยแถวกลางสมุดยังดึงได้ (เกณฑ์ 500)', () => {
    expect(S.ledgerCheck(fifo({ rows: rows(2, 400).concat(rows(800, 900)) }), {}).stop).toEqual([]);
  });

  it('ถามก่อน: ขายล่าสุดห่างวันตัดยอดเกิน 2 วัน / ไม่มีวันขาย / ใกล้ท้ายช่วงที่สำเนาดึง', () => {
    expect(S.ledgerCheck(fifo(), { cutoff: '2026-11-16 18:00' }).ask).toEqual([]);
    expect(S.ledgerCheck(fifo(), { cutoff: '2026-11-17 18:00' }).ask[0]).toMatch(/ขายล่าสุดในสมุดคือ 14\/11 แต่ตัดยอด 17\/11 \(ห่าง 3 วัน\)/);
    expect(S.ledgerCheck(fifo({ last: '' }), { cutoff: '2026-11-14 18:00' }).ask[0]).toMatch(/ไม่เจอรายการขาย/);
    expect(S.ledgerCheck(fifo({ sheet: { end: 1000 } }), {}).ask[0]).toMatch(/สำเนาดึงถึงแถว 1,000 ตอนนี้ใช้ถึงแถว 900/);
    expect(S.ledgerCheck(fifo({ sheet: { end: 500 } }), {}).ask, 'แยกสูตรหลายช่วง แถวเกินช่วงแรก = มีช่วงต่อ').toEqual([]);
  });

  it('สมุดสมมติของ dev server ผ่านการเช็ค', () => {
    const f = fakeFifo();
    expect(S.ledgerCheck(f, {}).stop).toEqual([]);
  });

  it('หน้าหัวหน้าเช็คก่อนเก็บยอดตั้งต้น ทั้งดึงปกติและเปิดนับวันที่ 2', () => {
    const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    const core = IDX.slice(IDX.indexOf('async function pullCore('), IDX.indexOf('\n}\n', IDX.indexOf('async function pullCore(')));
    expect(core).toMatch(/ST\.ledgerCheck\(fifo, \{ cutoff: r\.cutoff, prevRow: r\.set \? r\.lastRow : 0 \}\)/);
    expect(core.indexOf('ledgerCheck'), 'เช็คก่อนส่งยอดไปชีต').toBeLessThan(core.indexOf("op: 'st-baseline'"));
    expect(core).toMatch(/if \(chk\.stop\.length\) throw new Error/);
    expect(IDX).toMatch(/const \{ fifo, locs \} = await pullCore\(r\);/);   // เปิดวันที่ 2 ผ่าน pullCore เหมือนกัน
  });

  it('ลิงก์จากแอป LINE: หน้ากรอกรู้ว่าอยู่ใน LINE ไม่ลบรหัสออกจากลิงก์ (เมนูเปิดเบราว์เซอร์อื่นพาไปด้วย) และขึ้นแถบเตือน', () => {
    const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
    expect(CNT).toContain('const IN_LINE = / Line' + String.fromCharCode(92) + '//i.test');
    expect(CNT).toMatch(/if \(!IN_LINE \|\| ext\) history\.replaceState/);
    expect(CNT).toMatch(/qs\.delete\('openExternalBrowser'\)/);
    expect(CNT).toMatch(/return \[bands\(\) \+ lineBand\(\) \+ listView\(\), ''\];/);
    expect(CNT).toMatch(/navigator\.storage\.persist\(\)/);
  });
});

/* ผลนับที่ค้างในมือถือ หัวหน้ามองไม่เห็น ปิดรับนับไปแล้วโลพวกนั้นขึ้นว่ายังไม่นับ */
describe('มือถือที่ยังค้างส่ง', () => {
  const NOW = Date.UTC(2026, 10, 17, 6, 0);
  const min = (m) => NOW - m * 60000;
  const dev = (o) => ({ device: 'D1', who: 'สมชาย', team: 'INV1', pass: 1, pend: 0, old: 0, at: min(1), ...o });

  it('แยกเครื่องที่ยังค้างส่ง กับเครื่องที่ส่งครบแล้วแต่เงียบเกิน 15 นาที เรียงจากติดต่อนานสุด', () => {
    const w = S.deviceWatch([
      dev({ device: 'A', pend: 12, at: min(3) }),
      dev({ device: 'B', pend: 2, at: min(40) }),
      dev({ device: 'C', at: min(20) }),
      dev({ device: 'D', at: min(5) }),
      dev({ device: 'E', pass: 2, pend: 9 }),
    ], NOW, { pass: 1 });
    expect(w.stuck.map((d) => d.device)).toEqual(['B', 'A']);
    expect(w.stuck[0]).toMatchObject({ pend: 2, min: 40, who: 'สมชาย' });
    expect(w.quiet.map((d) => d.device)).toEqual(['C']);
  });

  it('ไม่มีข้อมูลเครื่อง (สคริปต์รุ่นเก่า) ได้รายการว่าง', () => {
    expect(S.deviceWatch(null, NOW, {})).toEqual({ stuck: [], quiet: [] });
  });

  it('มือถือบอกสคริปต์ทุกครั้งที่ติดต่อ (ดึง ส่ง เปิดโล) ว่ายังค้างกี่แถว และส่งแบบ beacon ตอนสลับแอป/ปิดหน้า', () => {
    const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
    expect(CNT).toMatch(/function meta\(\) \{ return ME \? \{ device: DEV, who: ME\.who, pass: ME\.pass, pend: BOX\.out\.length, old: oldMin\(\) \}/);
    expect(CNT).toMatch(/urlOf\('st-mine', \{ team: t, since, \.\.\.meta\(\) \}\)/);
    expect(CNT).toMatch(/\{ op: 'st-count', k: CFG\.key, round: CFG\.round, \.\.\.meta\(\), team: t, since, items: sent\.map\(wire\) \}/);
    expect(CNT).toMatch(/\{ op: 'st-open', k: CFG\.key, round: CFG\.round, \.\.\.meta\(\),/);
    expect(CNT).toMatch(/if \(!document\.hidden\) \{ flush\(\); pull\(\); \} else beacon\(\);/);
    expect(CNT).toMatch(/navigator\.sendBeacon\(CFG\.url, new Blob\(\[JSON\.stringify\(body\)\], \{ type: 'text\/plain;charset=utf-8' \}\)\)/);
    expect(CNT, 'ค้างนาน 10 นาทีขึ้นแถบแดง').toMatch(/if \(BOX\.out\.length && om >= STUCK_MIN\)/);
  });

  it('หน้าหัวหน้า: ห้องควบคุมเตือนเครื่องที่ค้างส่ง และปุ่มปิดรับนับทั้งสองรอบบอกรายชื่อก่อนยืนยัน', () => {
    const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    expect(IDX).toMatch(/S\.devices = r\.devices \|\| null;/);
    expect(IDX).toMatch(/ST\.deviceWatch\(S\.devices, Date\.now\(\), \{ pass: cm\.pass \}\)\.stuck\.forEach/);
    expect(IDX).toMatch(/ย้อนกลับไปนับต่อได้' \+ unsentText\(1\)\)\) setStatus\('วิเคราะห์'\)/);
    expect(IDX).toMatch(/เปิดนับต่อได้' \+ unsentText\(2\)\)\) setStatus\('วิเคราะห์'\)/);
  });
});

describe('stocktake-api.gs — มือถือบอกว่ายังค้างส่งกี่แถว', () => {
  const devs = (api, id) => api.get({ api: 'st-log', t: HEAD, round: id, since: 0 }).devices;

  it('ส่งผลนับ: แถวที่สคริปต์เพิ่งรับไม่นับเป็นค้าง · หน้าหัวหน้าได้รายชื่อเครื่องใน st-log', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-count', round: id, device: 'd1', who: 'สมชาย', team: 'INV1', pass: 1, pend: 5, old: 12, items: [item({ uid: 'a1' }), item({ uid: 'a2', qty: 3 })] });
    expect(devs(api, id)).toEqual([expect.objectContaining({ device: 'd1', who: 'สมชาย', team: 'INV1', pass: 1, pend: 3, old: 12 })]);
    api.post({ op: 'st-count', round: id, device: 'd1', who: 'สมชาย', team: 'INV1', pass: 1, pend: 3, old: 2, items: [item({ uid: 'a3' }), item({ uid: 'a4' }), item({ uid: 'a5' })] });
    expect(devs(api, id)[0]).toMatchObject({ pend: 0, old: 0 });
  });

  it('ดึงแถว (GET ค่าเป็นข้อความ) กับเปิดโลก็บันทึก · เปิดโลไม่ได้บอกทีม ใช้ทีมเดิม', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.get({ api: 'st-mine', round: id, team: 'INV1', since: '0', device: 'd2', who: 'มานะ', pass: '1', pend: '4', old: '15' });
    expect(devs(api, id)[0]).toMatchObject({ device: 'd2', team: 'INV1', pend: 4, old: 15 });
    api.post({ op: 'st-open', round: id, device: 'd2', who: 'มานะ', pass: 1, kind: 'Inventory', loc: 'R1-01-01', pend: 0, old: 0 });
    expect(devs(api, id)[0]).toMatchObject({ team: 'INV1', pend: 0 });
  });

  it('หน้ากรอกรุ่นเก่า (ไม่ส่ง pend) ไม่ถูกบันทึก', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-count', round: id, device: 'old', items: [item({ uid: 'o1' })] });
    expect(devs(api, id)).toEqual([]);
  });

  it('ส่งไม่ผ่าน (รอบปิดแล้ว) แถวยังค้างในเครื่อง', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    api.post({ op: 'st-count', round: id, device: 'd3', who: 'วิไล', team: 'INV2', pass: 1, pend: 7, items: [item({ uid: 'x1' })] });
    expect(devs(api, id)[0].pend).toBe(7);
  });

  it('ค่าเดิมไม่เขียนซ้ำภายใน 3 นาที (โควตา Properties) ค่าเปลี่ยนเขียนทันที', () => {
    const api = loadStocktake();
    const id = ready(api);
    let now = Date.UTC(2026, 10, 17, 3, 0);
    api.ctx.now_ = () => now;
    const ping = (pend) => api.get({ api: 'st-mine', round: id, team: 'INV1', since: '0', device: 'd1', who: 'สมชาย', pass: '1', pend: String(pend), old: '0' });
    ping(0);
    const at0 = devs(api, id)[0].at;
    now += 60000; ping(0);
    expect(devs(api, id)[0].at).toBe(at0);
    now += 60000; ping(2);
    expect(devs(api, id)[0]).toMatchObject({ pend: 2, at: now });
    now += 3 * 60000; ping(2);
    expect(devs(api, id)[0].at, 'ห่างเกิน 3 นาที อัปเดตเวลาติดต่อล่าสุด').toBe(now);
  });

  it('ลบรอบแล้วลบข้อมูลเครื่องของรอบนั้นทิ้ง รอบอื่นยังอยู่', () => {
    const api = loadStocktake();
    const a = ready(api);
    const b = api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, name: 'รอบสอง สมมติ' } }).round.id;
    api.post({ op: 'st-open', round: a, device: 'd1', who: 'ก', pass: 1, kind: 'Inventory', loc: '', pend: 1 });
    api.post({ op: 'st-open', round: b, device: 'd1', who: 'ก', pass: 1, kind: 'Inventory', loc: '', pend: 1 });
    expect(api.post({ op: 'st-round-del', t: HEAD, round: a, confirm: ROUND.name }).error).toBeUndefined();
    expect([...api.props.keys()]).toEqual([`stv|${b}|d1`]);
  });
});

describe('รายงานปิดรอบ', () => {
  const L = (loc, sku, book, r1, r2, final, src, group, aud = null) =>
    ({ loc, sku, long: sku + '-LONG', name: 'สินค้าสมมติ ' + sku, lot: '8', po: '9900000001', book, r1, aud, r2, final, adj: final - book, src, group });
  const LINES = [
    L('R1-01-01', 'AAA001', 10, 10, null, 10, 'รอบ 1', 'ตรง', 10),
    L('R1-01-02', 'AAA001', 4, 6, 2, 2, 'รอบ 2', 'ขาด'),
    L('R1-02-01', 'BBB001', 0, 3, null, 3, 'รอบ 1', 'วางผิดโล'),
    L('A-01-01', 'BBB001', 3, 0, 0, 0, 'รอบ 2', 'วางผิดโล', 1),
    L('A-01-02', 'CCC001', 5, 5, null, 5, 'รอบ 1', 'ตรง'),
    L('A-01-03', 'CCC001', 2, null, null, 2, 'สมุด', 'ยังไม่นับ'),
    L('A-01-02', 'DDD001', 1, 1, null, 4, 'หัวหน้าแก้', 'หัวหน้าแก้'),
  ];
  const T0 = Date.UTC(2026, 10, 15, 1, 0), M = 60000;
  let n = 0;
  const E = (min, loc, team, who, x = {}) => ({ uid: 'r' + (++n), at: T0 + min * M, pass: 1, kind: 'Inventory', type: 'นับ', loc, team, who, sku: 'AAA001', qty: 1, ...x });
  const ENTRIES = [
    E(0, 'R1-01-01', 'INV1', 'สมชาย'), E(5, 'R1-01-02', 'INV1', 'สมหญิง'), E(10, 'R1-02-01', 'INV1', 'สมชาย'),
    E(70, 'R1-02-01', 'INV1', 'สมชาย'),
    E(2, 'A-01-01', 'INV2', 'มานะ'), E(8, 'A-01-02', 'INV2', 'มานะ'),
    E(15, 'R1-01-01', 'AUD1', 'วิไล', { kind: 'Audit' }),
    E(120, 'R1-01-02', 'INV2', 'มานะ', { pass: 2 }), E(125, 'A-01-01', 'INV1', 'สมหญิง', { pass: 2 }),
  ];
  /* ทีมรอบ 2 ต่อท้ายด้วยรหัสเดิม (แบบที่บันทึกแผนรอบ 2 แล้ว) ตารางทีมยังเรียงตามรอบ 1 */
  const TEAMS = [
    { id: 'INV1', kind: 'Inventory', name: 'ทีม 1', zones: ['R1'] },
    { id: 'INV2', kind: 'Inventory', name: 'ทีม 2', zones: ['A-01'] },
    { id: 'AUD1', kind: 'Audit', name: 'วิไล', zones: ['R1', 'A-01'] },
    { id: 'INV2', kind: 'Inventory', pass: 2, name: 'ทีม 2', zones: [] },
    { id: 'INV1', kind: 'Inventory', pass: 2, name: 'ทีม 1', zones: [] },
  ];
  const PRICES = { AAA001: 100, BBB001: 50 };

  it('ความแม่นยำคิดเฉพาะรายการที่มีคนนับ: Location / SKU (ของวางผิดโลหักกัน) / ยอดชิ้น / นับครั้งแรก / Audit', () => {
    const r = S.closeReport({ lines: LINES, entries: ENTRIES, teams: TEAMS });
    expect(r.counted).toEqual({ lines: 6, locs: 5 });
    expect(r.left).toBe(1);
    expect(r.acc.line).toEqual({ n: 6, ok: 2, pct: 33.3 });
    expect(r.acc.loc).toEqual({ n: 5, ok: 1, pct: 20 });
    expect(r.acc.sku).toEqual({ n: 4, ok: 2, pct: 50 });
    expect(r.acc).toMatchObject({ diff: 11, book: 23, qty: 52.2 });
    expect(r.first).toEqual({ n: 6, ok: 4, checked: 3, pct: 66.7 });
    expect(r.audit).toEqual({ n: 2, ok: 1, pct: 50 });
    expect(r.recount).toMatchObject({ locs: 2, pct: 40, entered: 2 });
    expect(r.tot).toMatchObject({ lines: 7, adjLines: 4, plus: 6, minus: 5, net: 1 });
  });

  it('กลุ่มปัญหาเรียงตามลำดับชิป โซนเรียงตามคลัง นับรายการที่ไม่ได้นับแยกไว้', () => {
    const r = S.closeReport({ lines: LINES, entries: ENTRIES, teams: TEAMS });
    expect(r.groups.map((g) => [g.group, g.n, g.qty])).toEqual([['ขาด', 1, 2], ['วางผิดโล', 2, 6], ['หัวหน้าแก้', 1, 3]]);
    expect(r.zones).toEqual([
      { zone: 'R', locs: 3, lines: 3, ok: 1, left: 0, plus: 3, minus: 2, net: 1, val: 0, pct: 33.3 },
      { zone: 'A', locs: 2, lines: 3, ok: 1, left: 1, plus: 3, minus: 3, net: 0, val: 0, pct: 33.3 },
    ]);
  });

  it('ทีม: โลที่นับรอบ 1 คนนับ นับครั้งแรกถูก ความเร็วจากเวลาทำงานจริง (หักช่วงพัก) โลรอบ 2 · Audit ไม่ขึ้นเป็นทีม', () => {
    const r = S.closeReport({ lines: LINES, entries: ENTRIES, teams: TEAMS });
    expect(r.teams).toEqual([
      { id: 'INV1', name: 'ทีม 1', locs: 3, r2: 1, people: ['สมชาย', 'สมหญิง'], lines: 3, wrong: 1, adj: 2, first: 66.7,
        start: T0, end: T0 + 70 * M, workMin: 10, pace: 18 },
      { id: 'INV2', name: 'ทีม 2', locs: 2, r2: 1, people: ['มานะ'], lines: 3, wrong: 1, adj: 2, first: 66.7,
        start: T0 + 2 * M, end: T0 + 8 * M, workMin: 6, pace: 20 },
    ]);
    expect(r.span).toEqual({ start: T0, end: T0 + 125 * M, workMin: 20, people: 4 });
  });

  it('มูลค่าคิดเมื่อมีราคา SKU ที่ไม่มีราคานับไว้ · SKU ต่างมากสุดเรียงตามมูลค่า ไม่มีราคาเรียงตามจำนวน', () => {
    const r = S.closeReport({ lines: LINES, entries: ENTRIES, teams: TEAMS, prices: PRICES });
    expect(r.value).toEqual({ has: true, plus: 150, minus: 350, net: -200, missing: 1, priced: 2 });
    expect(r.groups.find((g) => g.group === 'วางผิดโล').val).toBe(0);
    expect(r.zones.map((z) => z.val)).toEqual([-50, -150]);
    expect(r.top.map((t) => [t.sku, t.net, t.val, t.locs])).toEqual([['AAA001', -2, -200, 1], ['DDD001', 3, 0, 1]]);
    const r0 = S.closeReport({ lines: LINES, entries: ENTRIES, teams: TEAMS });
    expect(r0.value.has).toBe(false);
    expect(r0.top.map((t) => t.sku)).toEqual(['DDD001', 'AAA001']);
    expect(S.closeReport({ lines: LINES, top: 1 })).toMatchObject({ topMore: 1, teams: [] });
  });

  it('ไม่มีบันทึกนับ (แถวสรุปที่ปิดแล้วอย่างเดียว) ยังได้ตัวเลขหลัก ไม่มีผลนับเลยขึ้น null ไม่หารศูนย์', () => {
    const r = S.closeReport({ lines: LINES });
    expect(r.acc.loc.pct).toBe(20);
    expect(r.span).toEqual({ start: 0, end: 0, workMin: 0, people: 0 });
    const e = S.closeReport({ lines: [L('A-01-03', 'CCC001', 2, null, null, 2, 'สมุด', 'ยังไม่นับ')] });
    expect(e.acc.loc.pct).toBeNull();
    expect(e.acc.qty).toBeNull();
    expect(e.first.pct).toBeNull();
  });

  it('ยังไม่มีการตรวจซ้ำ (ไม่มีรอบ 2 ไม่มีหัวหน้าแก้) นับครั้งแรกถูกขึ้น null ไม่ใช่ 100%', () => {
    const only1 = LINES.filter((l) => l.r2 === null && l.src !== 'หัวหน้าแก้');
    const r = S.closeReport({ lines: only1, entries: ENTRIES, teams: TEAMS });
    expect(r.first).toMatchObject({ n: 3, ok: 3, checked: 0, pct: null });
    expect(r.teams.map((t) => t.first)).toEqual([null, null]);
  });

  it('วางราคาจาก Excel: แท็บ จุลภาค ช่องว่าง หลายคอลัมน์ ตัด ฿ กับจุลภาคหลักพัน ข้ามหัวตาราง', () => {
    expect(S.parsePrices('SKU\tราคา\nAAA001\t1,250.50\nbbb001\t฿80\nCCC001\tไม่มี\n0012\t5\n\n')).toEqual({ map: { AAA001: 1250.5, BBB001: 80, 12: 5 }, n: 3, bad: 1 });
    expect(S.parsePrices('AAA001,100\nBBB001 50\nCCC001\tที่นอนสมมติ\t120\tชิ้น').map).toEqual({ AAA001: 100, BBB001: 50, CCC001: 120 });
    expect(S.workMs([3 * M, 0, M, 30 * M], 10)).toBe(2 * M);
  });
});

describe('รายงานปิดรอบ — หน้าหัวหน้า', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');

  it('แท็บรายงานต่อจากปิดรอบ ใช้ยอดที่อนุมัติเมื่อปิดแล้ว ไม่งั้นร่างจากตัวเลขเดียวกับแท็บปิดรอบ', () => {
    expect(IDX).toMatch(/\['close', 'ปิดรอบ', '\.\.\/icons\/tab-fix\.png'\],\s*\['report', 'รายงาน'/);
    expect(IDX).toContain("else if (TAB === 'report') box.innerHTML = reportView();");
    expect(IDX).toContain("const fin = closed ? (S.head.sum || []).map(fromSum) : finals();\n  const rep = ST.closeReport(");
  });

  it('พิมพ์ได้หน้าเดียว (ซ่อนแถบรอบ แท็บ ปุ่ม) รูปสรุปคัดลอก / แชร์ / โหลด ราคาเก็บในเครื่อง วางที่ไหนก็ได้บนแท็บ', () => {
    expect(IDX).toMatch(/@media print\{\s*@page\{size:A4/);
    expect(IDX).toContain('.st-src,.tx-tabs,.rp-tools,.rp-price,.st-shot{display:none !important}');
    expect(IDX).toContain("else if (act === 'rp-print') window.print();");
    ['shotcopy', 'shotshare', 'shotsave', 'shotclose'].forEach((a) => expect(IDX).toContain(`act === '${a}'`));
    expect(IDX).toContain("const PRICE_KEY = 'wms:st:price';");
    expect(IDX).toContain("if (TAB !== 'report' || !S.head) return;");
    /* กำลังพิมพ์ราคาในกล่อง ดึงบันทึกนับรอบใหม่ต้องไม่วาดทับ */
    expect(IDX).toContain("(a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')");
  });
});

describe('ตั้งต้นสมุด Transaction ใหม่จากยอดนับ', () => {
  /* สมุดเดิม: แถว GR สามรอบของ AAA หนึ่งรอบของ BBB กับแถวย้ายที่ไม่ใช่ GR (ต้องไม่ถูกนับเป็นของรับเข้า) */
  const FIFO = {
    skus: [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ']],
    pos: ['9900000001', '9900000002', '9900000003'],
    locs: ['R1-01-01', 'A-01-01', 'R1-01-02'],
    days: ['2026-09-01', '2026-10-02', '2026-11-03'],
    rows: [
      [2, 0, 8, 0, -1, 0, 20, 0, 0, 2 + 8],
      [3, 0, 10, 1, -1, 0, 15, 0, 1, 2 + 8],
      [4, 0, 11, 2, -1, 0, 6, 0, 2, 2 + 8],
      [5, 1, 9, 1, -1, 2, 5, 0, 1, 2 + 8],
      [6, 0, 8, 0, 0, 1, 3, 1, 1, 1],
    ],
  };
  const PILES0 = [['A-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 3, 1]];
  const ln = (loc, sku, lot, po, final, src = 'รอบ 1') => ({
    loc, sku: `${sku}001`, long: `${sku}0000000001`, name: sku === 'AAA' ? 'ที่นอนสมมติ' : 'ท็อปเปอร์สมมติ', lot, po, final, src,
  });
  const LINES0 = [
    ln('A-01-01', 'AAA', '8', '9900000001', 5),
    ln('R1-01-01', 'AAA', '11', '9900000003', 2),
    ln('R1-01-01', 'AAA', '0', '0', 7),            // ไม่มีป้าย
    ln('R1-01-02', 'AAA', '10', '0', 2),           // รู้ LOT ไม่รู้ PO
    ln('R1-01-02', 'BBB', '', '', 8),              // GR มีแค่ 5
    ln('A-01-01', 'BBB', '9', '9900000002', 0),    // ยอด 0 ไม่ลง
    ln('R1-01-02', 'AAA', '8', '9900000001', 1, 'สมุด'),
  ];
  const NOTE = 'Stock Count Q4/26';
  const run = () => S.openingRows({ lines: LINES0, fifo: FIFO, piles: PILES0, note: NOTE, name: 'หัวหน้าสมมติ' });
  const find = (rows, loc, sku, lot, po) => rows.filter((r) => r[6] === loc && r[0] === sku && r[3] === lot && r[4] === po);

  it('ชื่อรอบใน Note จากวันที่นับ วันรับแบบที่ทีมพิมพ์ และ LOT/PO ที่ไม่รู้', () => {
    expect(S.countLabel('2026-12-19')).toBe('Stock Count Q4/26');
    expect(S.countLabel('2026-08-02')).toBe('Stock Count Q3/26');
    expect(S.countLabel('')).toBe('Stock Count');
    expect(S.grText('2026-10-02')).toBe('02-10-26');
    expect(['', '0', '00', '0.0', null, ' 0 '].every(S.unknownCode)).toBe(true);
    expect(['0.11', '8', '9900000001'].some(S.unknownCode)).toBe(false);
    expect(S.OPEN_HEAD).toEqual(['SKU', 'SKU', 'Product Name', 'LOT', 'PO', 'Location เบิก', 'Location รับ', 'QTY', 'รับ/เบิก', 'Note', 'Status', 'NAME']);
  });

  it('กองที่รู้ LOT/PO ลงตรงตัว พ่วงวันรับแรกของ PO ไว้ใน Note โลเปิดได้ Status เปิด', () => {
    const { rows } = run();
    expect(find(rows, 'A-01-01', 'AAA001', '8', '9900000001')).toEqual([
      ['AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', '', 'A-01-01', 5, 'รับ', 'Stock Count Q4/26 · GR 01-09-26', 'เปิด', 'หัวหน้าสมมติ'],
    ]);
    /* ยอดจากสมุด (ไม่มีใครนับ) ก็ลง เพราะสมุดใหม่ต้องมีของครบทุกกอง */
    expect(find(rows, 'R1-01-02', 'AAA001', '8', '9900000001')[0].slice(7, 11)).toEqual([1, 'รับ', 'Stock Count Q4/26 · GR 01-09-26', '']);
    expect(rows.some((r) => r[0] === 'BBB001' && r[6] === 'A-01-01')).toBe(false);
    /* ไม่มีแถวไหนขึ้นต้นด้วย GR (จะกลายเป็นแถวรับเข้าวันนั้น) และไม่มีช่อง Location เบิก */
    expect(rows.every((r) => !/^GR/i.test(r[9]) && /^Stock Count/.test(r[9]) && r[5] === '' && r[8] === 'รับ')).toBe(true);
  });

  it('ไม่รู้ LOT/PO เติมจาก GR ล่าสุดย้อนหลัง หักที่กองรู้ LOT/PO จองไว้ก่อน รู้ครึ่งเดียวได้ก่อนและเลือกได้แค่ที่ตรง', () => {
    const { rows, est } = run();
    /* AAA LOT 11 รับ 6 กองที่รู้จองไป 2 เหลือ 4 · LOT 10 รับ 15 กองที่รู้ LOT 10 ได้ไปก่อน 2 */
    expect(find(rows, 'R1-01-02', 'AAA001', '10', '9900000002').map((r) => [r[7], r[9]])).toEqual([[2, 'Stock Count Q4/26 · GR 02-10-26 · ประมาณ LOT/PO จาก GR']]);
    expect(find(rows, 'R1-01-01', 'AAA001', '11', '9900000003').map((r) => [r[7], r[9]])).toEqual([
      [2, 'Stock Count Q4/26 · GR 03-11-26'],
      [4, 'Stock Count Q4/26 · GR 03-11-26 · ประมาณ LOT/PO จาก GR'],
    ]);
    expect(find(rows, 'R1-01-01', 'AAA001', '10', '9900000002').map((r) => r[7])).toEqual([3]);
    expect(find(rows, 'R1-01-01', 'AAA001', '0', '0')).toEqual([]);
    /* BBB มี GR แค่ 5 ที่เหลือ 3 คง LOT/PO เดิม (ว่าง) ไม่มีวันรับ ไม่ขึ้นว่าประมาณ */
    expect(find(rows, 'R1-01-02', 'BBB001', '9', '9900000002').map((r) => r[7])).toEqual([5]);
    expect(find(rows, 'R1-01-02', 'BBB001', '', '').map((r) => [r[7], r[9]])).toEqual([[3, 'Stock Count Q4/26']]);
    expect(est.map((e) => [e.loc, e.sku, e.qty, e.to.map((t) => `${t.lot}/${t.po}:${t.qty}`).join(' '), e.left])).toEqual([
      ['R1-01-02', 'AAA001', 2, '10/9900000002:2', 0],
      ['R1-01-01', 'AAA001', 7, '11/9900000003:4 10/9900000002:3', 0],
      ['R1-01-02', 'BBB001', 8, '9/9900000002:5', 3],
    ]);
  });

  it('ยอดรวมแถวตั้งต้นเท่ายอดนับสุดท้ายพอดี บอกจำนวนที่ประมาณ ที่ยังไม่รู้ ที่มาจากสมุด และโลเปิด', () => {
    const { rows, tot } = run();
    expect(tot).toMatchObject({ rows: rows.length, qty: 25, lines: 6, book: 1, open: 1, noGr: 0, est: { lines: 3, qty: 14, left: 3 } });
    expect(rows.reduce((s, r) => s + r[7], 0)).toBe(LINES0.reduce((s, l) => s + l.final, 0));
    /* เรียงตามทางเดิน แบบเดียวกับหน้าอื่น */
    const locs = rows.map((r) => r[6]);
    expect(locs).toEqual(locs.slice().sort(S.locCmp));
  });

  it('วางลงสมุดใหม่แล้ว tx-api.gs ตัวจริงอ่านกลับได้ยอดเท่าที่นับทุกกอง แถวขายหลังเปิดคลังไม่นับในการเช็ค', () => {
    const { rows } = run();
    /* Excel แปลงตัวเลขที่เป็นข้อความเป็นตัวเลข แบบเดียวกับที่ทีมพิมพ์ลงสมุด */
    const num = (v) => (/^\d+(\.\d+)?$/.test(v) ? Number(v) : v);
    const sheet = rows.map((r) => r.map((v, i) => (i === 3 || i === 4 ? num(v) : v)));
    const tx = txApi([...sheet, L({ sku: 'AAA001', long: 'AAA0000000001', from: 'A-01-01', qty: 1, type: 'ขาย', note: '21/12/2026' })]);
    const fifo = JSON.parse(JSON.stringify(tx.fifo_()));
    const chk = S.openingCheck(fifo, rows);
    expect(chk).toMatchObject({ ok: true, rows: rows.length, want: 25, got: 25, diff: [] });
    /* วันรับที่พ่วงไว้ใน Note ส่งให้หน้า FIFO ด้วย แถวที่ไม่มีวันรับไม่ส่ง */
    expect(fifo.cgr.length).toBe(rows.filter((r) => / GR \d/.test(r[9])).length);
    expect(fifo.cgr[0]).toEqual([2, expect.stringMatching(/^2026-(09|10|11)-0[123]$/)]);
    /* แถวนับไม่ใช่แถวรับเข้า (ธง GR) รายงานรับเข้ารายเดือนไม่เพี้ยน */
    expect(fifo.rows.every((r) => !(r[9] & 2))).toBe(true);
  });

  it('เช็คสมุดใหม่เจอแถวที่วางขาด วางซ้ำ หรือยังไม่ได้วาง', () => {
    const { rows } = run();
    /* แถวแรกหาย แถวสุดท้ายวางซ้ำ */
    const tx = txApi(rows.slice(1).concat([rows[rows.length - 1]]));
    const chk = S.openingCheck(JSON.parse(JSON.stringify(tx.fifo_())), rows);
    expect(chk.ok).toBe(false);
    expect(chk.diff.map((d) => [d.loc, d.want - d.got])).toEqual(expect.arrayContaining([
      [rows[0][6], rows[0][7]],
      [rows[rows.length - 1][6], -rows[rows.length - 1][7]],
    ]));
    expect(S.openingCheck({ rows: [] }, rows)).toMatchObject({ ok: false, rows: 0, got: 0 });
  });

  it('ของเดิมยังลบไม่หมด (แถวโอนย้ายอยู่ก่อนแถวตั้งต้น) ไม่ผ่าน แม้ยอดแถวนับจะตรง', () => {
    const { rows, info } = run();
    const old = L({ sku: 'CCC001', long: 'CCC0000000001', to: 'QA', qty: 4, note: 'โอนย้าย' });
    const chk = S.openingCheck(JSON.parse(JSON.stringify(txApi([old, ...rows]).fifo_())), rows);
    expect(chk).toMatchObject({ ok: false, mixed: 1, first: 2, diff: [] });
    /* info คู่กับแถว: บอกว่าแถวไหนประมาณ แถวไหนยังไม่รู้ มาจากสมุด และโลเปิด */
    expect(info.length).toBe(rows.length);
    expect(info.filter((x) => x.kind === 'est').length).toBe(4);
    expect(info.filter((x) => x.kind === 'left').length).toBe(1);
    expect(info.filter((x) => x.src === 'สมุด').length).toBe(1);
    expect(info.filter((x) => x.open).length).toBe(1);
  });

  it('ไม่มีไฟล์ในเครื่อง เทียบแบบ Location × SKU กับยอดสุดท้ายได้ (ไม่สน LOT/PO ที่ประมาณ)', () => {
    const { rows } = run();
    const fifo = JSON.parse(JSON.stringify(txApi(rows).fifo_()));
    const plain = LINES0.filter((l) => l.final > 0).map((l) => [l.sku, l.long, '', l.lot, l.po, '', l.loc, l.final]);
    expect(S.openingCheck(fifo, plain).ok).toBe(false);   // LOT/PO ของกองที่ไม่รู้ถูกเติมแล้ว เทียบตรงตัวไม่ได้
    expect(S.openingCheck(fifo, plain, true)).toMatchObject({ ok: true, want: 25, got: 25 });
    const short = plain.map((r, i) => (i === 0 ? r.slice(0, 7).concat([r[7] + 1]) : r));
    expect(S.openingCheck(fifo, short, true).diff).toEqual([{ loc: 'A-01-01', sku: 'AAA001', lot: '', po: '', want: 6, got: 5 }]);
  });

  it('ยอดติดลบของโลที่ไม่ได้นับไม่ลง บอกจำนวนไว้', () => {
    const r = S.openingRows({ lines: [...LINES0, ln('R1-01-03', 'AAA', '8', '9900000001', -2, 'สมุด')], fifo: FIFO, note: NOTE });
    expect(r.tot.neg).toEqual({ lines: 1, qty: -2 });
    expect(r.rows.some((x) => x[6] === 'R1-01-03')).toBe(false);
  });

  it('Excel ตั้งต้นสมุด: ชีตแรกวางลงแท็บ Transaction ได้ทันที LOT/PO เป็นตัวเลข ร่างบอกห้ามวาง', () => {
    const res = run();
    const meta = { id: 'R-1', name: 'นับปลายปีสมมติ', date: '2026-12-19', note: NOTE, who: 'หัวหน้าสมมติ', final: 25, lastRow: 900,
      moves: [{ row: 901 }, { row: 905 }] };
    const book = S.openingBook(res, meta);
    expect(book.map((b) => b.name)).toEqual(['ยอดตั้งต้น', 'ประมาณ LOT-PO', 'วิธีวาง', 'สรุป']);
    const [a1, a2, a3, a4] = book.map((b) => b.aoa);
    expect(a1[0]).toEqual(S.OPEN_HEAD);
    expect(a1.length).toBe(res.rows.length + 1);
    const first = a1.find((r) => r[6] === 'A-01-01');
    expect(first.slice(3, 5)).toEqual([8, 9900000001]);
    expect(a1.find((r) => r[0] === 'BBB001' && r[3] === '').slice(3, 5)).toEqual(['', '']);
    expect(S.sheetNum('0.11')).toBe(0.11);
    expect(S.sheetNum('08')).toBe('08');
    expect(S.sheetNum('PO-1')).toBe('PO-1');
    /* ประมาณ: หนึ่งแถวต่อ LOT/PO ที่ได้ + แถวที่ยังไม่รู้ */
    expect(a2.length).toBe(1 + 4 + 1);
    expect(a2.find((r) => r[7] === 'ยังไม่รู้')).toEqual(['R1-01-02', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '', '', 8, 'ยังไม่รู้', 'ยังไม่รู้', 3, 'GR ในสมุดเดิมไม่พอ']);
    expect(a3[1][1]).toMatch(/ร่าง.*ห้ามวาง/);
    expect(a3.some((r) => /แถว 901 ถึง 905/.test(r[1]))).toBe(true);
    expect(a3.some((r) => new RegExp(`แถว 2 ถึง ${res.rows.length + 1}`).test(r[1]))).toBe(true);
    expect(a4.find((r) => r[0] === 'ชิ้นรวม')[1]).toBe(25);
    expect(a4.find((r) => r[0] === 'อนุมัติโดย')[1]).toMatch(/ร่าง/);
    const ok = S.openingBook(res, { ...meta, approvedBy: 'หัวหน้าสมมติ', moves: [] }).map((b) => b.aoa);
    expect(ok[2][1][1]).toMatch(/ก่อนเปิดคลัง/);
    expect(ok[2].some((r) => /ไม่ต้องคัดลอกอะไรต่อ/.test(r[1]))).toBe(true);
  });
});

describe('ปีของ LOT — tx-api.gs ส่งเดือนรอบนับ และรายการ PO มีวันรับแรก', () => {
  const rows = [
    L({ to: 'R1-01-01', qty: 5, lot: 4, po: 9900000001, note: 'Stock Count Q4/26 · GR 15-01-26' }),
    L({ to: 'R1-01-02', qty: 3, lot: 12, po: 9900000002, note: 'Stock Count Q4/26' }),
    L({ to: 'R1-01-03', qty: 2, lot: 0.11, po: 9900000003, note: 'Stock Count Q4/26' }),
    L({ to: 'R1-01-04', qty: 1, lot: 7, po: 9900000004, note: 'Stock count Q3/2026' }),
    L({ to: 'R2-01-01', qty: 6, lot: 1, po: 9900000005, note: 'GR 10-01-27' }),
    L({ to: 'R2-01-02', qty: 2, lot: 1, po: 9900000002, note: 'GR 12-01-27' }),
  ];
  const fifo = () => JSON.parse(JSON.stringify(txApi(rows).fifo_()));

  it('แถวนับที่ไม่มีวันรับได้เดือนของรอบนับ (Q4/26 = ธ.ค. 2026) รวมเป็นช่วงแถว แถวที่มี GR ไม่ต้องใช้', () => {
    const f = fifo();
    expect(f.cgr).toEqual([[2, '2026-01-15']]);
    expect(f.cq).toEqual([['2026-12-01', 3, 4], ['2026-09-01', 5, 5]]);
  });

  it('baseline: PO ได้วันรับแรก จาก GR ก่อน ไม่มีก็วันในแถวนับ แล้วเดือนรอบนับ', () => {
    const b = S.baseline(fifo());
    const day = Object.fromEntries(b.pos.map((p) => [p[0], p[4]]));
    expect(day).toEqual({
      9900000001: '2026-01-15', 9900000002: '2027-01-12', 9900000003: '2026-12-01', 9900000004: '2026-09-01', 9900000005: '2027-01-10',
    });
  });
});

describe('ตั้งต้นสมุด — หน้าหัวหน้า', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');

  it('แท็บต่อจากรายงาน ไฟล์ Excel สี่ชีต เก็บแถวย่อไว้เช็คหลังวาง สมุดใหม่แล้วไม่คิดแถวซ้ำจากสมุดใหม่', () => {
    expect(IDX).toMatch(/\['report', 'รายงาน', '\.\.\/icons\/clipboard-list\.png'\],\s*\['trc', 'กระทบ TRcloud', '[^']+'\], \['opening', 'ตั้งต้นสมุด'/);
    expect(IDX).toContain("else if (TAB === 'trc') box.innerHTML = trcView();");
    expect(IDX).toContain("const json = await WmsGas.json(url, 'stock-all', { retries: 1 });");
    /* ราคาทุนจาก TRcloud ใช้ในรายงานด้วย ราคาที่วางเองทับ */
    expect(IDX).toContain('prices: { ...trcCost(), ...pm.map }');
    ['trc-xlsx', 'trc-load'].forEach((a) => expect(IDX).toContain(`act === '${a}'`));
    expect(IDX).toContain("else if (TAB === 'opening') box.innerHTML = openingView();");
    expect(IDX).toContain('ST.openingBook(o, {');
    expect(IDX).toContain("const OP_KEY = 'wms:st:open:';");
    expect(IDX).toContain('if (opReset(FIFO.data)) {');
    expect(IDX).toContain('const res = ST.openingCheck(fifo, rows, mode === \'sku\');');
    ['op-xlsx', 'op-check', 'op-fifo'].forEach((a) => expect(IDX).toContain(`act === '${a}'`));
  });
});

describe('กระทบ TRcloud — WH-02 / WH-QA ให้เท่ายอดนับ ส่วนต่างไป-กลับ WH-Loss', () => {
  const TABS = {
    Stock: [
      ['SKU', 'Description', 'QA', 'NEW WH', 'Total'],
      ['AAA0000000001', 'ที่นอนสมมติ', 0, 10, 10],
      ['BBB0000000001', 'ท็อปเปอร์สมมติ', 0, 10, 10],
      ['CCC0000000001', 'หมอนสมมติ', 5, 0, 5],
      ['DDD0000000001', 'ผ้าสมมติ', 2, 8, 10],
      ['EEE0000000001', 'ของหายสมมติ', 0, 4, 4],
      ['GGG0000000001', 'ของแปลงสมมติ', 0, 6, 6],
      ['III0000000001', 'ของเกินสมมติ', 0, 5, 5],
    ],
    'WH-Loss': [['รายงานคงเหลือ คลัง WH-Loss สมมติ'], [''], ['รหัสสินค้า', 'ชื่อสินค้า', 'คงเหลือ'],
      ['AAA0000000001', 'ที่นอนสมมติ', 2], ['BBB0000000001', 'ท็อปเปอร์สมมติ', -1], ['III0000000001', 'ของเกินสมมติ', 1], ['ZZZ0000000001', 'ค้างสมมติ', 5]],
    ราคาทุน: [['SKU', 'ราคาทุน'], ['AAA0000000001', 100], ['BBB0000000001', '50'], ['EEE0000000001', 20]],
  };
  const ln = (loc, long, final, sku = long.slice(0, 3) + '001') => ({ loc, sku, long, name: '', final });
  const LINES = [
    ln('R1-01-01', 'AAA0000000001', 12),
    ln('R1-01-02', 'BBB0000000001', 7),
    ln('A-01-01', 'CCC0000000001', 5),
    ln('RIB', 'DDD0000000001', 8),
    ln('IQA', 'DDD0000000001', 2),
    ln('R1-02-01', 'FFF0000000001', 3),
    ln('R1-02-02', 'GGG0000000002', 6, 'GGG002'),
    ln('S-01-01', 'ถุงมือ', 10, 'ถุงมือ'),
    ln('R1-03-01', 'III0000000001', 8),
    ln('R1-03-02', 'EEE0000000001', 0),
  ];
  const CONVERT = { pairs: [['GGG0000000002', 'GGG0000000001', 'ของแปลงสมมติ']] };
  let trc, res;
  beforeAll(() => {
    trc = S.trcParse(loadStockApi(TABS).get({ api: 'stock-all' }));
    res = S.trcRecon({ lines: LINES, trc, convert: CONVERT, date: '2026-12-19', ref: 'ST-1' });
  });
  const item = (sku) => res.items.find((x) => x.sku === sku);

  it('คลังของ Location: QA, IQA = WH-QA · RIB และที่เหลือ = WH-02', () => {
    expect(['QA', 'IQA', 'qa-01', 'IQA2'].map(S.whOf)).toEqual(['WH-QA', 'WH-QA', 'WH-QA', 'WH-QA']);
    expect(['RIB', 'R1-01-01', 'AQA', 'QAX', 'A-01-01'].map(S.whOf)).toEqual(['WH-02', 'WH-02', 'WH-02', 'WH-02', 'WH-02']);
  });

  it('stock-api.gs รุ่น 3: ?api=stock-all ส่งแท็บ Stock / WH-Loss / ราคาทุน · เรียกแบบเดิมยังได้ array แท็บ Stock เหมือน v2', () => {
    const api = loadStockApi(TABS);
    const old = api.get({ api: 'stock' });
    expect(Array.isArray(old)).toBe(true);
    expect(old[0]).toEqual({ SKU: 'AAA0000000001', Description: 'ที่นอนสมมติ', QA: 0, 'NEW WH': 10, Total: 10 });
    expect(api.get({})).toEqual(old);
    /* หัวตาราง WH-Loss อยู่แถว 3 (ไฟล์ export มีชื่อรายงานข้างบน) ชื่อแท็บพิมพ์ต่างได้ */
    const all = loadStockApi({ Stock: TABS.Stock, 'wh loss': TABS['WH-Loss'], ราคาทุน: TABS.ราคาทุน }).get({ api: 'stock-all' });
    expect(all.tabs).toEqual({ stock: 'Stock', loss: 'wh loss', cost: 'ราคาทุน' });
    expect(all.loss[0]).toEqual({ รหัสสินค้า: 'AAA0000000001', ชื่อสินค้า: 'ที่นอนสมมติ', คงเหลือ: 2 });
    expect(loadStockApi({ Stock: TABS.Stock }).get({ api: 'stock-all' })).toMatchObject({ v: 3, loss: null, cost: null });
    expect(loadStockApi({}).get({ api: 'stock-all' }).error).toMatch(/ไม่พบ Sheet/);
  });

  it('แปลงคำตอบ: NEW WH = WH-02, QA = WH-QA, WH-Loss บวก/ลบ, ราคาทุน · สคริปต์รุ่นเก่าไม่มี Loss', () => {
    expect(trc).toMatchObject({ v: 3, n: 7, cols: { loss: 'คงเหลือ', cost: 'ราคาทุน' } });
    expect(trc.stock['CCC0000000001']).toEqual({ sku: 'CCC0000000001', name: 'หมอนสมมติ', main: 0, qa: 5 });
    expect(trc.loss).toEqual({ AAA0000000001: 2, BBB0000000001: -1, III0000000001: 1, ZZZ0000000001: 5 });
    expect(trc.cost).toEqual({ AAA0000000001: 100, BBB0000000001: 50, EEE0000000001: 20 });
    const old = S.trcParse(loadStockApi(TABS).get({}));
    expect(old).toMatchObject({ v: 2, n: 7, loss: null, cost: null });
    expect(() => S.trcParse({ error: 'ไม่พบ Sheet: Stock' })).toThrow(/stock-api: ไม่พบ Sheet/);
    expect(() => S.trcParse([{ SKU: 'A', QA: 1 }])).toThrow(/NEW WH/);
  });

  it('แต่ละ SKU: เจอของที่เคยหาย / หายเพิ่มหักกับที่เคยเกิน / ย้าย QA ตรง / ไม่เจอในคลัง / ไม่มีใน TRcloud / แปลงรวมเข้า SKU ตอนซื้อ', () => {
    const pick = (x) => [x.group, x.moves.map((m) => `${m.from}>${m.to}:${m.qty}`).join(' '), x.lossAfter];
    expect(pick(item('AAA0000000001'))).toEqual(['เจอของที่เคยหาย', 'WH-Loss>WH-02:2', 0]);
    expect(pick(item('BBB0000000001'))).toEqual(['หายเพิ่ม', 'WH-02>WH-Loss:3', 2]);
    expect(item('BBB0000000001')).toMatchObject({ back: 1, lossNew: 2 });
    expect(pick(item('CCC0000000001'))).toEqual(['ย้าย QA ↔ WH-02', 'WH-QA>WH-02:5', 0]);
    expect(pick(item('DDD0000000001'))).toEqual(['ตรง', '', 0]);
    expect(item('DDD0000000001')).toMatchObject({ c02: 8, cqa: 2 });
    expect(pick(item('EEE0000000001'))).toEqual(['ไม่เจอในคลัง', 'WH-02>WH-Loss:4', 4]);
    expect(pick(item('FFF0000000001'))).toEqual(['ไม่มีในไฟล์ TRcloud', 'WH-Loss>WH-02:3', -3]);
    expect(pick(item('GGG0000000001'))).toEqual(['ตรง', '', 0]);
    expect(item('GGG0000000001').conv).toEqual(['GGG0000000002']);
    expect(pick(item('III0000000001'))).toEqual(['เจอของที่เคยหาย', 'WH-Loss>WH-02:3', -2]);
    expect(item('III0000000001')).toMatchObject({ found: 1, overNew: 2 });
    expect(res.internal).toEqual([{ sku: 'ถุงมือ', long: 'ถุงมือ', name: '', qty: 10, locs: [{ loc: 'S-01-01', qty: 10 }] }]);
    expect(res.items.some((x) => x.sku === 'ZZZ0000000001')).toBe(false);   // ค้างใน Loss อย่างเดียว ไม่ต้องทำอะไร
  });

  it('แถวไฟล์ TRcloud: หนึ่งการโอน = ลดต้นทาง + เพิ่มปลายทาง วันตัดยอด รหัสรอบ แผนก IV', () => {
    expect(res.rows.filter((r) => r[0] === 'AAA0000000001')).toEqual([
      ['AAA0000000001', '2026-12-19', '', 2, '', '', 'ST-1', 'IV', 'WH-Loss', ''],
      ['AAA0000000001', '2026-12-19', 2, '', '', '', 'ST-1', 'IV', 'WH-02', ''],
    ]);
    expect(res.rows.length).toBe(2 * 6);
    /* ทุกคลังรวมเพิ่ม = รวมลด (โอนอย่างเดียว ไม่มีของหายไปจากบริษัท) */
    const plus = res.rows.reduce((s, r) => s + (r[2] || 0), 0), minus = res.rows.reduce((s, r) => s + (r[3] || 0), 0);
    expect(plus).toBe(minus);
  });

  it('ยอดรวม: Loss เดิม → หลังปรับ เจอ / หายเพิ่ม / เกินเพิ่ม / หักกับที่เคยเกิน และมูลค่าจากราคาทุน', () => {
    expect(res.tot).toMatchObject({
      skus: 8, adj: 6, move: 5, lossBefore: 7, lossAfter: 6, found: 3, lossNew: 6, overNew: 5, back: 1, toLoss: 7, fromLoss: 8, internal: 1, conv: 1,
      wh: { 'WH-02': { plus: 13, minus: 7 }, 'WH-QA': { plus: 0, minus: 5 }, 'WH-Loss': { plus: 7, minus: 8 } },
      count: { main: 49, qa: 2 }, trc: { main: 43, qa: 7 },
    });
    expect(res.tot.value).toEqual({ has: true, missing: 2, lossNew: 180, found: 200, overNew: 0, net: 30 });
    /* ไม่มีราคาทุนใน TRcloud ใช้ราคาที่วางเองในแท็บรายงาน (SKU สั้นก็ได้) */
    const r2 = S.trcRecon({ lines: LINES, trc: { ...trc, cost: null }, prices: { FFF001: 10 }, date: '2026-12-19' });
    expect(r2.items.find((x) => x.sku === 'FFF0000000001').price).toBe(10);
  });

  it('Excel ลง TRcloud: ชีตแรกหัวตารางเดียวกับหน้าเช็คตัดสต๊อก ร่างบอกห้ามลง', () => {
    const CUT = fs.readFileSync(path.resolve(__dirname, '../../public/wms-cut.js'), 'utf8');
    const cutHead = /var TRC_HEAD = (\[[^\]]*\]);/.exec(CUT)[1];
    expect(JSON.stringify(S.TRC_HEAD)).toBe(JSON.stringify(eval(cutHead)));
    const book = S.trcBook(res, { id: 'ST-1', name: 'นับปลายปีสมมติ', date: '2026-12-19', tabs: trc.tabs });
    expect(book.map((b) => b.name)).toEqual(['TRcloud', 'เทียบราย SKU', 'ของใช้ภายใน', 'สรุป']);
    const [a1, a2, a3, a4] = book.map((b) => b.aoa);
    expect(a1.length).toBe(res.rows.length + 1);
    const b = a2.find((r) => r[0] === 'BBB0000000001');
    expect(b.slice(2, 16)).toEqual([7, 10, -3, 0, 0, 0, -1, 3, 2, 0, 2, 0, 1, 'หายเพิ่ม']);
    expect(b[17]).toBe(150);
    expect(a2.find((r) => r[0] === 'GGG0000000001')[19]).toMatch(/GGG0000000002/);
    expect(a2.find((r) => r[0] === 'FFF0000000001')[19]).toMatch(/ไม่มีในไฟล์ TRcloud/);
    expect(a3[1].slice(0, 4)).toEqual(['ถุงมือ', 'ถุงมือ', '', 10]);
    expect(a4.find((r) => r[0] === 'อนุมัติโดย')[1]).toMatch(/ร่าง/);
    expect(a4.find((r) => r[0] === 'มูลค่าสุทธิเข้า Loss')[1]).toBe(30);
  });

  it('ชีตสต๊อกสมมติของ dev server เข้ากับสมุดสมมติ', () => {
    const t = S.trcParse(loadStockApi(fakeStockTabs()).get({ api: 'stock-all' }));
    expect(t.n).toBeGreaterThan(20);
    expect(t.loss['YYY0000000001']).toBe(5);
  });
});

describe('ลิงก์ Audit — ทีม Audit นับแยกเอง ค้นราย SKU ว่า Inventory นับครบไหม นับได้เท่าไหร่', () => {
  it('st-look-key ใช้รหัสหัวหน้า · ยังไม่มีลิงก์ / รหัสผิด เปิดไม่ได้ · บันทึกรอบไม่ทับรหัส · ทำใหม่แล้วลิงก์เก่าใช้ไม่ได้', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.get({ api: 'st-look', round: id, a: 'x' }).error).toMatch(/ยังไม่มีลิงก์ Audit/);
    expect(api.post({ op: 'st-look-key', round: id }).error).toMatch(/รหัสหัวหน้า/);
    const k1 = api.post({ op: 'st-look-key', t: HEAD, round: id, by: 'หัวหน้าสมมติ' }).key;
    expect(k1).toMatch(/^\w{20,}$/);
    expect(api.get({ api: 'st-look', round: id, a: 'ผิด' }).error).toMatch(/ใช้ไม่ได้แล้ว/);
    expect(api.get({ api: 'st-look', round: id, a: k1 }).round.id).toBe(id);
    /* หน้าตั้งรอบที่เปิดค้างไว้ส่งค่าตั้งชุดเก่า (ไม่มีรหัส) มาบันทึก รหัสต้องอยู่ */
    expect(api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id, name: 'ชื่อใหม่', settings: { auditMin: 30 } } }).error).toBeUndefined();
    expect(api.get({ api: 'st-look', round: id, a: k1 }).error).toBeUndefined();
    const k2 = api.post({ op: 'st-look-key', t: HEAD, round: id }).key;
    expect(k2).not.toBe(k1);
    expect(api.get({ api: 'st-look', round: id, a: k1 }).error).toMatch(/ใช้ไม่ได้แล้ว/);
    expect(api.get({ api: 'st-look', round: id, a: k2 }).v).toBeGreaterThanOrEqual(S.LOOK_V);
    /* หน้าคนนับไม่เคยได้รหัสลิงก์ Audit */
    expect(JSON.stringify(api.get({ api: 'st-round', round: id }))).not.toContain(k2);
  });

  it('ไม่มียอดในสมุด ไม่มีชื่อคนนับ ไม่มีรหัสทีม ไม่มีแถวของทีมบัญชี · since ดึงเพิ่มแค่แถวใหม่', () => {
    const api = loadStocktake();
    const id = ready(api);
    const a = api.post({ op: 'st-look-key', t: HEAD, round: id }).key;
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'i1' }), item({ uid: 'a1', team: 'AUD1', who: 'วิไล', qty: 9 })] });
    const v = api.get({ api: 'st-look', round: id, a });
    expect(v.piles.every((p) => p.length === 6)).toBe(true);
    expect(v.piles.map((p) => p[0])).toEqual(['R1-01-01', 'R1-01-02', 'A-01-01']);
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0][3]).toBe('');
    expect(v.rows[0][4]).toBe('Inventory');
    expect(v.rows[0][5]).toBe('');
    const txt = JSON.stringify(v);
    ['สมชาย', 'สมหญิง', 'วิไล', 'INV1', 'AUD1', 'countKey', 'head-secret'].forEach((w) => expect(txt).not.toContain(w));
    expect(v.round).toEqual({ id, name: ROUND.name, date: ROUND.date, status: 'นับรอบ 1', pass: 1, day: 0 });
    expect(v.skip).toEqual([]);
    expect(v.day2).toBe(null);
    expect(v.plan).toEqual([]);

    api.post({ op: 'st-count', round: id, items: [item({ uid: 'i2', team: 'INV2', who: 'มานะ', loc: 'A-01-01', qty: 2 })] });
    const v2 = api.get({ api: 'st-look', round: id, a, since: v.upto });
    expect(v2.piles).toBeUndefined();
    expect(v2.rows.map((r) => r[6])).toEqual(['A-01-01']);
    expect(v2.upto).toBeGreaterThan(v.upto);

    /* หน้าเว็บคิดต่อเองได้ */
    const idx = S.lookIndex({ ...v, rows: v.rows.concat(v2.rows) });
    const aaa = idx.find((s) => s.sku === 'AAA001');
    expect(aaa).toMatchObject({ name: 'ที่นอนสมมติ', qty: 12, n: 2, done: 2, left: 0, full: true });
    const bbb = idx.find((s) => s.sku === 'BBB001');
    expect(bbb).toMatchObject({ qty: 0, n: 1, done: 0, left: 1, full: false });
    expect(bbb.locs[0]).toMatchObject({ loc: 'R1-01-02', st: S.LOOK.LEFT, qty: null });
  });

  const SKUS = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ']];
  const P = (loc, k, lot, po) => [loc, k === 'A' ? 'AAA001' : 'BBB001', k === 'A' ? 'AAA0000000001' : 'BBB0000000001', '', lot, po];
  const PIL = [
    P('R1-01-01', 'A', '8', '9900000001'), P('R1-01-02', 'A', '8', '9900000001'), P('A-01-01', 'A', '9', '9900000002'),
    P('A-02-01', 'A', '9', '9900000002'), P('S-01-01', 'A', '9', '9900000002'), P('R1-01-02', 'B', '9', '9900000003'),
  ];
  let n = 0;
  const E = (o) => ({ row: ++n + 1, at: 1000 + n, pass: 1, team: '', kind: 'Inventory', who: '', loc: 'R1-01-01', sku: 'AAA001', long: '', lot: '8', po: '9900000001', qty: 1, type: 'นับ', ref: '', uid: 'u' + n, clientAt: '', ...o });
  const ROWS = () => [
    E({ qty: 6, po: '9900000001-05' }), E({ qty: 4 }),
    E({ loc: 'R1-01-02', sku: 'BBB001', lot: '9', po: '9900000003', qty: 3 }),
    E({ loc: 'B-01-01', lot: '10', qty: 5, uid: 'x1' }), E({ loc: 'B-01-01', lot: '10', qty: 2, ref: 'x1', uid: 'x2' }),
    E({ loc: 'A-01-01', kind: 'Audit', qty: 9 }),
  ];
  const base = (o) => ({ round: { pass: 1 }, skus: SKUS, piles: PIL, skip: ['A-02'], day2: { zones: ['S'], locs: [], on: 0 }, plan: [], rows: ROWS(), ...o });
  const at = (s, loc) => s.locs.find((l) => l.loc === loc);

  it('สถานะรายโล: นับแล้ว / นับแล้วไม่เจอ / ยังไม่นับ / รอวันที่ 2 / ไม่นับรอบนี้ · PO ที่ลง -05 รวมกับเลขหลัก · แก้กองใช้ตัวล่าสุด · ไม่สนแถวทีมบัญชี', () => {
    const idx = S.lookIndex(base());
    expect(idx.map((s) => s.sku)).toEqual(['AAA001', 'BBB001']);
    const a = idx[0];
    expect(at(a, 'R1-01-01')).toMatchObject({ st: S.LOOK.DONE, qty: 10, lots: [{ lot: '8', po: '9900000001', qty: 10 }], pass: 1, extra: false });
    expect(at(a, 'R1-01-02')).toMatchObject({ st: S.LOOK.ZERO, qty: 0, lots: [] });
    expect(at(a, 'B-01-01')).toMatchObject({ st: S.LOOK.DONE, qty: 2, extra: true });
    expect(at(a, 'A-01-01')).toMatchObject({ st: S.LOOK.LEFT, qty: null, at: 0 });
    expect(at(a, 'A-02-01')).toMatchObject({ st: S.LOOK.SKIP, qty: null });
    expect(at(a, 'S-01-01')).toMatchObject({ st: S.LOOK.WAIT, qty: null });
    expect(a).toMatchObject({ name: 'ที่นอนสมมติ', qty: 12, n: 6, done: 3, left: 1, wait: 1, skip: 1, recount: 0, full: false });
    expect(at(a, 'R1-01-02').at).toBeGreaterThan(0);   // นับโลแล้วแต่ไม่เจอ ขึ้นเวลาที่นับโลนั้น
    expect(idx[1]).toMatchObject({ qty: 3, n: 1, done: 1, full: true });
  });

  it('รอบ 2: โลที่นับซ้ำแล้วใช้รอบ 2 ทั้งโล · โลในแผนที่ยังไม่นับซ้ำติดรอนับซ้ำ · นับ 2 วันโลที่ขยับไม่ใช้ผลวันแรก', () => {
    const r2 = S.lookIndex(base({ round: { pass: 2 }, plan: ['R1-01-01', 'R1-01-02'], rows: ROWS().concat([E({ pass: 2, qty: 9 })]) }))[0];
    expect(at(r2, 'R1-01-01')).toMatchObject({ st: S.LOOK.DONE, qty: 9, pass: 2, recount: false });
    expect(at(r2, 'R1-01-02')).toMatchObject({ st: S.LOOK.ZERO, pass: 1, recount: true });
    expect(r2).toMatchObject({ qty: 11, recount: 1 });

    const d2 = S.lookIndex(base({ day2: { zones: ['S'], locs: [], on: 1, at: 5000, moved: ['R1-01-01'] } }))[0];
    expect(at(d2, 'R1-01-01')).toMatchObject({ st: S.LOOK.LEFT, qty: null });
    expect(at(d2, 'S-01-01').st).toBe(S.LOOK.LEFT);   // เปิดวันที่ 2 แล้ว โลวันที่ 2 นับได้
  });

  it('ค้น: คำเดียว (ตรงตัวขึ้นก่อน) · ชื่อสินค้า · วางรายการหลายบรรทัด / คั่นด้วยช่องว่าง เรียงตามที่วาง บอกตัวที่ไม่มี', () => {
    const idx = S.lookIndex(base());
    const ids = (r) => r.rows.map((s) => s.sku);
    expect(ids(S.lookFind(idx, ''))).toEqual(['AAA001', 'BBB001']);
    expect(ids(S.lookFind(idx, 'aaa001'))).toEqual(['AAA001']);
    expect(ids(S.lookFind(idx, 'ท็อปเปอร์'))).toEqual(['BBB001']);
    expect(ids(S.lookFind(idx, 'สมมติ'))).toEqual(['AAA001', 'BBB001']);
    expect(S.lookFind(idx, 'BBB0000000001\nAAA001\nZZZ9')).toEqual({ rows: [idx[1], idx[0]], miss: ['ZZZ9'], list: true });
    expect(S.lookFind(idx, 'BBB001, AAA001')).toMatchObject({ rows: [idx[1], idx[0]], miss: [], list: true });
    expect(ids(S.lookFind(idx, 'BBB001 AAA001'))).toEqual(['BBB001', 'AAA001']);
    expect(S.lookFind(idx, 'ไม่มีแน่')).toEqual({ rows: [], miss: [], list: false });
  });

  it('ลิงก์: ใส่รหัสลิงก์ Audit หลัง # อ่านกลับได้ · ไม่ครบ / URL แปลก = null', () => {
    const url = S.lookLink('https://x.test/stocktake/audit.html#old', 'https://script.test/exec', 'k1', 'ST261203-1');
    expect(url).toBe('https://x.test/stocktake/audit.html?openExternalBrowser=1#u=https%3A%2F%2Fscript.test%2Fexec&a=k1&r=ST261203-1');
    expect(S.parseLookLink(url.slice(url.indexOf('#')))).toEqual({ url: 'https://script.test/exec', key: 'k1', round: 'ST261203-1' });
    expect(S.parseLookLink('#u=demo%3Ast&a=k&r=R')).toEqual({ url: 'demo:st', key: 'k', round: 'R' });
    expect(S.parseLookLink('#u=javascript%3Ax&a=k&r=R')).toBe(null);
    expect(S.parseLookLink('#u=https%3A%2F%2Fs&r=R')).toBe(null);
  });

  it('หน้าหัวหน้ามีปุ่มลิงก์ Audit · หน้า audit.html ใช้ st-look และโหลดโหมดทดลองก่อนสคริปต์อื่น', () => {
    const head = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    expect(head).toContain('data-act="look"');
    expect(head).toContain("op: 'st-look-key'");
    const page = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/audit.html'), 'utf8');
    expect(page).toContain("api: 'st-look'");
    expect(page.indexOf('wms-demo.js')).toBeLessThan(page.indexOf('wms-gas.js'));
  });

  it('Excel ให้ Audit: เฉพาะ SKU ที่ค้นไว้ · ราย SKU + ราย Location หนึ่งแถวต่อ LOT/PO · SKU ที่ไม่มีในรอบขึ้นท้าย · ไม่มียอดสมุด ไม่มีชื่อคน', () => {
    const idx = S.lookIndex(base());
    const res = S.lookFind(idx, 'BBB001\nAAA001\nZZZ9');
    const sh = S.lookSheet(res.rows, { miss: res.miss, round: { id: 'ST261220-1', name: 'นับใหญ่ สมมติ', status: 'นับรอบ 1' }, at: Date.UTC(2026, 11, 20, 3, 5) });
    expect(sh.map((x) => x.name)).toEqual(['ราย SKU', 'ราย Location', 'อ่านก่อน']);
    const [sku, loc, info] = sh.map((x) => x.aoa);
    expect(sku[0]).toEqual(['SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'Inventory นับได้', 'โลที่นับแล้ว', 'โลทั้งหมด', 'สถานะ', 'นับล่าสุด']);
    expect(sku.slice(1).map((r) => r.slice(0, 7))).toEqual([
      ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', 3, 1, 1, 'นับครบ'],
      ['AAA001', 'AAA0000000001', 'ที่นอนสมมติ', 12, 3, 5, 'ค้าง 2 โล · ไม่นับรอบนี้ 1 โล'],
      ['ZZZ9', '', '', '', '', '', 'ไม่มีในรอบนี้ (สมุดไม่มี และ Inventory ไม่ได้นับเจอ)'],
    ]);
    const a = loc.filter((r) => r[0] === 'AAA001');
    const row = (l) => a.filter((r) => r[3] === l).map((r) => r.slice(3, 9));
    expect(row('R1-01-01')).toEqual([['R1-01-01', '8', '9900000001', 10, 'นับแล้ว', 1]]);
    expect(row('R1-01-02')).toEqual([['R1-01-02', '', '', 0, 'นับแล้ว ไม่เจอ', 1]]);
    expect(row('A-01-01')).toEqual([['A-01-01', '', '', '', 'ยังไม่นับ', '']]);
    expect(row('S-01-01')[0][4]).toBe('รอวันที่ 2');
    expect(a.find((r) => r[3] === 'B-01-01')[10]).toMatch(/นอกสมุด/);
    expect(loc.filter((r) => r[0] === 'BBB001')).toHaveLength(1);
    expect(loc.slice(1).every((r) => r.length === loc[0].length)).toBe(true);
    expect(info[1]).toEqual(['รอบนับ', 'นับใหญ่ สมมติ (ST261220-1)']);
    expect(info[3]).toEqual(['ข้อมูล ณ', '20/12/2026 10:05']);
    expect(sku[2][3], 'ไม่รวมแถวทีมบัญชี (9 ชิ้นที่ A-01-01)').toBe(12);
  });

  it('หน้า audit.html มีปุ่ม Excel ที่โหลดเฉพาะ SKU ที่ขึ้นอยู่', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/audit.html'), 'utf8');
    expect(page).toContain('data-act="xlsx"');
    expect(page).toMatch(/ST\.lookSheet\(rows, \{ miss: res\.miss/);
    expect(page).toMatch(/const rows = pk\.length \? pk : res\.rows\.filter\(inView\);/);
  });

  /* Audit อยากโหลดเฉพาะบางตัว: ติ๊กหน้าแถว สะสมข้ามการค้น แล้วปุ่ม Excel โหลดเฉพาะที่ติ๊ก (2026-12-19) */
  it('audit.html ติ๊กเลือก SKU ได้ · Excel โหลดเฉพาะที่ติ๊ก · ไม่ติ๊ก = โหลดที่ขึ้นอยู่เหมือนเดิม', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/audit.html'), 'utf8');
    expect(page).toContain('pick: new Set()');
    expect(page).toContain('data-pick="${esc(s.k)}"');
    expect(page).toContain('id="pickAll"');
    expect(page).toContain("function picked() { return A.pick.size ? A.index.filter(s => A.pick.has(s.k)) : []; }");
    expect(page).toContain('`⬇ Excel ${f(pk.length)} SKU ที่เลือก`');
    expect(page).toContain('data-act="unpick"');
    expect(page).toContain("if (e.target.closest('.ck')) return;");   // ติ๊กแล้วแถวไม่เปิด/ปิด
    expect(page).toContain('<td colspan="7">');                         // มีคอลัมน์ติ๊กเพิ่ม
    expect(page).toMatch(/\.chips\{flex-wrap:wrap;overflow:visible\}/); // มือถือ: ปุ่ม Excel ไม่หลบไปขวาสุด
  });
});

describe('เช็คสมุดก่อนนับ — ของเพี้ยนในสมุดที่ต้องแก้ก่อนดึงยอดตั้งต้น', () => {
  /* เลขแถวในสมุด = ลำดับในรายการ + 2 */
  const rows = [
    L({ to: 'R1-01-01', qty: 10 }),                                          // 2 ปกติ
    L({ from: 'R1-01-01', qty: 4, type: 'ขาย', note: '01/11/2026' }),         // 3 ยังเหลือ 6
    L({ sku: 'BBB001', to: 'R1-01-02', qty: 5 }),                            // 4
    L({ sku: 'BBB001', from: 'R1-01-02', qty: 7, type: 'ขาย' }),              // 5 ติดลบครั้งแรก
    L({ sku: 'BBB001', to: 'R1-01-02', qty: 3 }),                            // 6 กลับมาเป็นบวก
    L({ sku: 'BBB001', from: 'R1-01-02', qty: 3, type: 'ขาย' }),              // 7 ติดลบอีก → แถวที่ต้องแก้
    L({ sku: 'CCC001', to: 'DOCK', qty: 6 }),                                // 8 ชื่อโลไม่มีในผัง
    L({ sku: 'CCC001', from: 'DOCK', to: 'R1-01-03', qty: 2, type: 'เบิก' }), // 9 ยังค้างที่ DOCK 4
    L({ sku: 'DDD001', to: 'R1-01-04', qty: 'สิบ' }),                        // 10 จำนวนพิมพ์เป็นข้อความ
    L({ sku: 'DDD001', to: 'R1-01-04', qty: '' }),                           // 11 จำนวนว่าง
    L({ sku: 'DDD001', from: '', qty: 2, type: 'ขาย' }),                     // 12 ไม่มี Location เบิก
    L({ sku: 'EEE001', to: 'R1-01-05', qty: 3, lot: 0, po: 0 }),             // 13 LOT 0 / PO 0
    L({ sku: 'EEE001', to: 'R1-01-06', qty: 3, lot: '' }),                   // 14 LOT ว่าง
    L({ sku: 'FFF001', to: 'IQA', qty: 2 }),                                 // 15 ของค้างที่ IQA
    L({ sku: 'GGG001', from: 'R1-02-01', qty: 2, type: 'ขาย' }),              // 16 ขายก่อนลงรับ
    L({ sku: 'GGG001', to: 'R1-02-01', qty: 5 }),                            // 17 สุดท้ายเหลือ 3 ไม่ติดลบ
    L({ sku: 'HHH001', to: 'XX-9', qty: 1 }),                                // 18 ชื่อผิด แต่ย้ายออกหมดแล้ว
    L({ sku: 'HHH001', from: 'XX-9', to: 'R1-02-02', qty: 1, type: 'เบิก' }), // 19
    L({ sku: 'JJJ001', from: 'R9-01-01', qty: 9, type: 'ขาย' }),              // 20 แถว R9 ไม่นับรอบนี้
  ];
  const fifo = () => JSON.parse(JSON.stringify(txApi(rows).fifo_()));
  const by = (res) => Object.fromEntries(res.groups.map((g) => [g.key, g.items]));

  it('tx-api.gs ส่งแถวที่ QTY ไม่ใช่ตัวเลขมาใน bq', () => {
    expect(fifo().bq).toEqual([[10, 'สิบ'], [11, '']]);
  });

  it('แยกห้าเรื่อง บอกแถวที่ต้องแก้ ไม่โวยกองที่ยอดกลับมาปกติ', () => {
    const res = S.readyCheck(fifo(), { skip: ['R9'] });
    const g = by(res);
    expect(g.neg.map((i) => [i.loc, i.sku, i.qty, i.rows])).toEqual([['R1-01-02', 'BBB001', -2, [7]]]);
    expect(g.ghost.map((i) => [i.loc, i.sku, i.qty, i.rows])).toEqual([['DOCK', 'CCC001', 4, [8, 9]]]);
    expect(g.row.map((i) => [i.rows[0], i.why, i.loc])).toEqual([
      [10, 'จำนวน "สิบ" ไม่ใช่ตัวเลข', 'R1-01-04'], [11, 'จำนวนว่าง', 'R1-01-04'], [12, 'ไม่มี Location เบิก', ''],
    ]);
    expect(g.code.map((i) => [i.loc, i.lot, i.po, i.rows])).toEqual([['R1-01-05', '0', '0', [13]], ['R1-01-06', '', '9900000001', [14]]]);
    expect(g.iqa.map((i) => [i.loc, i.sku, i.qty])).toEqual([['IQA', 'FFF001', 2]]);
    expect([res.bad, res.warn, res.info, res.qty]).toEqual([5, 2, 1, true]);
    expect(res.groups.map((x) => x.level)).toEqual(['bad', 'bad', 'bad', 'warn', 'info']);
  });

  it('แถวที่ไม่นับรอบนี้ไม่ต้องเช็ค ไม่ใส่ skip ก็ขึ้นติดลบ', () => {
    expect(by(S.readyCheck(fifo(), {})).neg.map((i) => i.loc)).toEqual(['R1-01-02', 'R9-01-01']);
  });

  it('สคริปต์สมุดรุ่นเก่า (ไม่มี bq) ยังเช็คเรื่องอื่นได้ และบอกว่าเช็คจำนวนไม่ได้', () => {
    const f = fifo();
    delete f.bq;
    const res = S.readyCheck(f, { skip: ['R9'] });
    expect(res.qty).toBe(false);
    expect(by(res).row.map((i) => i.rows[0])).toEqual([12]);
    expect(by(res).neg).toHaveLength(1);
  });

  it('รายการเยอะ ขึ้นเลขแถวล่าสุด 5 แถว ที่เหลือบอกเป็นจำนวน', () => {
    const many = [L({ to: 'NOWHERE', qty: 1 }), ...Array.from({ length: 7 }, () => L({ to: 'NOWHERE', qty: 1 }))];
    const it0 = S.readyCheck(JSON.parse(JSON.stringify(txApi(many).fifo_())), {}).groups[1].items[0];
    expect([it0.qty, it0.rows, it0.more]).toEqual([8, [5, 6, 7, 8, 9], 3]);
  });

  it('สมุดสะอาด ไม่มีอะไรต้องแก้ และ Excel มีหัวตารางกับทุกรายการ', () => {
    const clean = S.readyCheck(JSON.parse(JSON.stringify(txApi(rows.slice(0, 2)).fifo_())), {});
    expect([clean.bad, clean.warn, clean.info]).toEqual([0, 0, 0]);
    const sh = S.readySheet(S.readyCheck(fifo(), { skip: ['R9'] }));
    expect(sh.aoa[0]).toEqual(['เรื่อง', 'Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'ยอดในสมุด', 'แถวในสมุด', 'ต้องแก้ยังไง']);
    expect(sh.aoa).toHaveLength(1 + 8);
    expect(sh.aoa.find((r) => r[0] === 'ชื่อโลไม่มีในผัง').slice(1, 3).concat(sh.aoa.find((r) => r[0] === 'ชื่อโลไม่มีในผัง')[8])).toEqual(['DOCK', 'CCC001', '8, 9']);
    expect(sh.aoa.find((r) => r[8] === '10')[7]).toBe('จำนวน "สิบ" ไม่ใช่ตัวเลข');
  });

  it('หน้าหัวหน้ามีขั้นเช็คสมุดก่อนดึงยอด และดึงยอดแล้วใช้ผลเช็คชุดเดียวกัน', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    expect(page).toContain('data-act="ready"');
    expect(page).toContain("act === 'ready') readyRun()");
    expect(page).toContain('ST.readyCheck(fifo');
    expect(page.indexOf('readySet(r, fifo, chk)')).toBeGreaterThan(page.indexOf('async function pullCore'));
  });
});

describe('กองซ้ำในมือถือ — บอกว่าใครนับไว้ แก้กองเดิมเป็นปุ่มหลัก', () => {
  const at = (hm) => `2026-12-19T${hm}:00+07:00`;
  const row = (o) => ({ type: 'นับ', uid: o.uid, who: o.who, sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001-05', qty: o.qty, at: at(o.hm) });
  const rows = [
    row({ uid: 'a', who: 'สมชาย', qty: 12, hm: '10:42' }),
    { type: 'นับ', uid: 'b', who: 'สมชาย', sku: 'AAA001', long: 'AAA0000000001', lot: '9', po: '9900000001', qty: 3, at: at('10:43') },
    { type: 'ว่าง', uid: 'c', who: 'มานี', qty: 0, at: at('09:00') },
  ];
  const v = (o) => ({ sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 12, ...o });

  it('ตรง SKU + LOT + PO (เลขหลัก) บอกใคร เท่าไร เวลาเท่าไร · คนละ LOT ไม่นับว่าซ้ำ', () => {
    const d = S.dupPile(rows, v(), 'มานี');
    expect(d.piles.map((p) => [p.uid, p.who, p.mine, p.qty, S.thaiTime(p.at).t.slice(0, 5)])).toEqual([['a', 'สมชาย', false, 12, '10:42']]);
    expect([d.last.uid, d.qty, d.same]).toEqual(['a', 12, true]);
    expect(S.dupPile(rows, v({ lot: '10' }), 'มานี')).toBeNull();
    expect(S.dupPile(rows, v({ po: '9900000002' }), 'มานี')).toBeNull();
    expect(S.dupPile([], v(), 'มานี')).toBeNull();
  });

  it('พิมพ์ไม่เท่ากองเดิม same = false · นับเองไว้ = mine · หลายกองเรียงเก่า → ใหม่ กองล่าสุดเป็นกองที่จะแก้', () => {
    const more = rows.concat([row({ uid: 'd', who: 'มานี', qty: 5, hm: '11:05' })]);
    const d = S.dupPile(more, v({ qty: 15, sku: 'aaa001', long: '' }), 'มานี');
    expect(d.piles.map((p) => [p.uid, p.mine])).toEqual([['a', false], ['d', true]]);
    expect([d.last.uid, d.qty, d.same]).toEqual(['d', 17, false]);
  });

  it('หน้ามือถือ: แผ่นเลือกแทน confirm ปุ่มหลักแก้กองเดิม แก้ = แถวนับใหม่ชี้กองเดิม', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
    expect(page).toContain('id="dupBox"');
    expect(page).toContain('ST.dupPile(rows, v, ME.who)');
    expect(page).toMatch(/class="ct-btn p w" data-act="dup-edit"/);
    expect(page).toContain("push('นับ', { ...v, ref: d.last.uid })");
    expect(page).toContain("case 'dup-add': dupPick('add')");
  });
});

/*
 * นับได้ถึงรอบ 3 และนับ 2 วันมีรอบ 2/3 ของแต่ละวัน (ผู้ใช้สั่ง 2026-12-03)
 *   วันแรกเคลียร์โลวันแรกให้จบ (รอบ 1 → 2 → 3) วันที่ 2 จะได้โฟกัสเฉพาะโลวันที่ 2
 *   รอบ 3 = โลที่รอบ 1 กับรอบ 2 นับไม่ตรงกัน · คนที่นับโลนั้นในรอบ 1 หรือ 2 ห้ามนับ
 * พังแล้วเสียจริง: ผลนับรอบ 3 ทับแผนรอบ 2 / คนเดิมนับซ้ำแล้วยืนยันตัวเลขผิดของตัวเอง / ปิดรอบก่อนนับวันที่ 2
 */
describe('รอบ 3 — สคริปต์ (stocktake-api.gs รุ่น 9)', () => {
  const PLAN2 = [['R1-01-01', 'R1', 'ขาด 2', 'INV2', ['สมชาย'], 'INV1', 'R']];
  const PLAN3 = [['R1-01-01', 'R1', 'รอบ 1 ≠ รอบ 2 1 กอง ต่าง 1', 'INV1', ['สมชาย', 'มานะ'], 'INV1', 'R']];
  const it2 = (o) => item({ pass: 2, team: 'INV2', who: 'มานะ', qty: 9, ...o });
  const it3 = (o) => item({ pass: 3, team: 'INV1', who: 'สมหญิง', qty: 8, ...o });
  const st = (api, id, status) => api.post({ op: 'st-status', t: HEAD, round: id, status });

  /** รอบที่นับรอบ 1 กับรอบ 2 เสร็จแล้ว (ปิดรับรอบ 2) */
  function after2(api) {
    const id = ready(api);
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'p1', qty: 8 })] });
    st(api, id, 'วิเคราะห์');
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN2 });
    st(api, id, 'นับรอบ 2');
    api.post({ op: 'st-count', round: id, items: [it2({ uid: 'p2' })] });
    st(api, id, 'วิเคราะห์');
    return id;
  }

  it('รุ่นสคริปต์ 9 · หน้าเว็บรู้จักรุ่นที่ต้องใช้ แต่ไม่เพิ่ม API_V (หน้าอื่นไม่ขึ้นแถบให้ Deploy)', () => {
    expect(loadStocktake().get({}).v).toBeGreaterThanOrEqual(9);
    expect(S.R3_V).toBe(9);
    expect(S.API_V).toBeLessThan(S.R3_V);
  });

  it('แผนรอบ 3: ทำได้หลังปิดรับรอบ 2 ของวันนี้ · เก็บแท็บแยก ไม่ทับแผนรอบ 2 · ทีมรอบนับ 3 ได้รายการโล', () => {
    const api = loadStocktake();
    const id = ready(api);
    st(api, id, 'วิเคราะห์');
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 }).error, 'ยังไม่นับรอบ 2').toMatch(/หลังปิดรับนับรอบ 2/);
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN2 });
    st(api, id, 'นับรอบ 2');
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 }).error, 'รอบ 2 ยังเปิดอยู่').toMatch(/หลังปิดรับนับรอบ 2/);
    st(api, id, 'วิเคราะห์');
    const res = api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3, opts: { groups: ['รอบ 1 ≠ รอบ 2'] }, by: 'หัวหน้าสมมติ' });
    expect(res.error).toBeUndefined();
    expect(res.plan).toEqual([['R1-01-01', 'R1', 'รอบ 1 ≠ รอบ 2 1 กอง ต่าง 1', 'INV1', ['สมชาย', 'มานะ'], 'INV1']]);
    expect(res.teams.filter((t) => t.pass === 3)).toEqual([expect.objectContaining({ id: 'INV1', zones: ['R1-01-01'] })]);
    expect(res.teams.filter((t) => t.pass === 2), 'ทีมรอบ 2 อยู่ครบ').toEqual([expect.objectContaining({ id: 'INV2', zones: ['R1-01-01'] })]);
    expect(res.round.settings).toMatchObject({ r3: { groups: ['รอบ 1 ≠ รอบ 2'] }, plan3Rows: 1, plan3By: 'หัวหน้าสมมติ' });
    expect(res.round.settings.planRows, 'ค่าตั้งแผนรอบ 2 ไม่โดนทับ').toBe(1);
    const head = api.get({ api: 'st-head', t: HEAD, round: id });
    expect(head.plan).toEqual([['R1-01-01', 'R1', 'ขาด 2', 'INV2', ['สมชาย'], 'INV1']]);
    expect(head.plan3).toHaveLength(1);
    expect(api.ss.tab('แผนนับรอบ 3').grid).toHaveLength(2);
  });

  it('นับรอบ 3: ต้องมีแผนก่อน · เปิดแล้วรอบนับเป็น 3 · กลับไปนับรอบ 1 ไม่ได้ · กลับไปนับรอบ 2 ต่อได้', () => {
    const api = loadStocktake();
    const id = after2(api);
    expect(st(api, id, 'นับรอบ 3').error).toMatch(/แผนนับรอบ 3/);
    api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 });
    const on = st(api, id, 'นับรอบ 3').round;
    expect(on).toMatchObject({ status: 'นับรอบ 3', pass: 3, settings: expect.objectContaining({ cur: 3, top: 3 }) });
    expect(api.get({ api: 'st-round', round: id }).round).toMatchObject({ pass: 3, cur: 3 });
    expect(api.get({ api: 'st-mine', round: id, team: 'INV1', since: 0 }).round).toMatchObject({ cur: 3 });
    expect(st(api, id, 'วิเคราะห์').round).toMatchObject({ status: 'วิเคราะห์', pass: 3 });
    expect(st(api, id, 'นับรอบ 1').error).toMatch(/รอบ 2 ของวันนี้/);
    expect(st(api, id, 'นับรอบ 2').round.settings, 'นับรอบ 2 ต่อ').toMatchObject({ cur: 2, top: 3 });
  });

  it('รอบ 3: คนที่นับโลนั้นในรอบ 1 หรือรอบ 2 ส่งไม่ได้ · คนอื่นส่งได้ · แถวรอบ 2 ที่ค้างในเครื่องยังส่งเข้ามาได้', () => {
    const api = loadStocktake();
    const id = after2(api);
    api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 });
    expect(api.post({ op: 'st-count', round: id, items: [it3({ uid: 'p3-0' })] }).rejected[0].why).toMatch(/รอบนับ 3 ยังไม่เปิด/);
    st(api, id, 'นับรอบ 3');
    const res = api.post({ op: 'st-count', round: id, items: [
      it3({ uid: 'p3-1', who: 'สมชาย' }), it3({ uid: 'p3-2', who: 'มานะ' }), it3({ uid: 'p3-3' }), it2({ uid: 'p2-late', who: 'สมหญิง', team: 'INV2' }),
    ] });
    expect(res.saved).toBe(2);
    expect(res.rejected).toEqual([
      { uid: 'p3-1', why: 'สมชาย นับโล R1-01-01 ในรอบ 1 หรือ 2 แล้ว ให้คนอื่นนับ' },
      { uid: 'p3-2', why: 'มานะ นับโล R1-01-01 ในรอบ 1 หรือ 2 แล้ว ให้คนอื่นนับ' },
    ]);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.plan, 'หน้ากรอกรู้ว่าห้ามใครในรอบไหน').toEqual([['R1-01-01', ['สมชาย'], 2, []], ['R1-01-01', ['สมชาย', 'มานะ'], 3, []]]);
    expect(JSON.stringify(view)).not.toContain('ต่าง 1');
  });

  it('ไม่แบ่งวัน: ปิดรอบได้หลังรอบ 3 · บันทึกค่าตั้งรอบจากหน้าที่เปิดค้างไว้ไม่ลบรอบนับที่กำลังเปิด', () => {
    const api = loadStocktake();
    const id = after2(api);
    api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 });
    st(api, id, 'นับรอบ 3');
    const saved = api.post({ op: 'st-round-save', t: HEAD, round: { ...ROUND, id, settings: { auditMin: 30 } } });
    expect(saved.round.settings).toMatchObject({ auditMin: 30, cur: 3, top: 3 });
    const row = ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 8, '', 9, 8, -2, 'ขาด', 'ยอดจากรอบ 3', 'ทีม 1', 'รอบ 3: สมหญิง'];
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [row] }).round.status).toBe('ปิดแล้ว');
  });

  it('นับ 2 วัน: วันแรกรอบ 1 → 2 → 3 ของโลวันแรก · เปิดวันที่ 2 กลับมารอบ 1 · วันที่ 2 ต้องนับรอบ 2 ใหม่ก่อนรอบ 3 · ปิดรอบได้หลังวันที่ 2', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-day2', t: HEAD, round: id, day2: { zones: ['A'], locs: [], openToo: 0 } });
    api.post({ op: 'st-count', round: id, items: [item({ uid: 'p1', qty: 8 })] });
    expect(st(api, id, 'วิเคราะห์').round.status).toBe('วิเคราะห์');
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 8, '', '', 8, -2, 'ขาด', 'ยอดจากรอบ 1', 'ทีม 1', 'สมชาย']] }).error).toMatch(/ยังไม่ได้เปิดนับวันที่ 2/);
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: PLAN2 });
    st(api, id, 'นับรอบ 2');
    api.post({ op: 'st-count', round: id, items: [it2({ uid: 'p2' })] });
    st(api, id, 'วิเคราะห์');
    api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 });
    st(api, id, 'นับรอบ 3');
    expect(api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: [] }).error, 'รอบ 3 ยังเปิดอยู่').toMatch(/ปิดรับนับรอบ 3ของวันแรกก่อน/);
    st(api, id, 'วิเคราะห์');

    const open = api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: [], by: 'หัวหน้าสมมติ' });
    expect(open.round).toMatchObject({ status: 'นับรอบ 1', pass: 3, settings: expect.objectContaining({ cur: 1, top: 1 }) });
    expect(api.get({ api: 'st-round', round: id }).round).toMatchObject({ day: 2, cur: 1 });
    const late = api.post({ op: 'st-count', round: id, items: [it3({ uid: 'p3-late' }), item({ uid: 'a1', team: 'INV2', who: 'มานะ', loc: 'A-01-01', qty: 3 })] });
    expect(late.saved, 'แถวรอบ 3 ของวันแรกที่ค้างส่ง + รอบ 1 วันที่ 2').toBe(2);
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).plan3, 'แผนรอบ 3 วันแรกอยู่ครบ').toHaveLength(1);

    st(api, id, 'วิเคราะห์');
    expect(st(api, id, 'นับรอบ 3').error, 'วันที่ 2 ยังไม่ได้นับรอบ 2').toMatch(/นับรอบ 2 ของวันนี้ก่อน/);
    expect(api.post({ op: 'st-plan', t: HEAD, round: id, pass: 3, plan: PLAN3 }).error).toMatch(/รอบ 2 ของวันนี้/);
    expect(st(api, id, 'นับรอบ 1').round.status, 'วันที่ 2 ยังเปิดรอบ 1 ต่อได้').toBe('นับรอบ 1');
    st(api, id, 'วิเคราะห์');
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: [...PLAN2, ['A-01-01', 'A-01', 'ขาด 1', 'INV1', ['มานะ'], 'INV2', 'A']] });
    expect(st(api, id, 'นับรอบ 2').round.settings).toMatchObject({ cur: 2, top: 2 });
    st(api, id, 'วิเคราะห์');
    expect(st(api, id, 'นับรอบ 1').error).toMatch(/รอบ 2 ของวันนี้/);
    const row = ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 8, '', 9, 8, -2, 'ขาด', 'ยอดจากรอบ 3', 'ทีม 1', 'รอบ 3: สมหญิง'];
    expect(api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [row] }).round.status).toBe('ปิดแล้ว');
  });

  it('รอบเก่าที่ไม่มี cur / top ใช้ pass แบบเดิม', () => {
    expect(S.curPass({ pass: 2 })).toBe(2);
    expect(S.curPass({ pass: 3, settings: { cur: 1 } })).toBe(1);
    expect(S.curPass({ pass: 2, cur: 2 })).toBe(2);
    expect(S.topPass({ pass: 2, settings: {} })).toBe(2);
    expect(S.topPass({ pass: 3, settings: { top: 1 } })).toBe(1);
    expect(S.curPass(null)).toBe(0);
  });
});

describe('รอบ 3 — เลือกโล ห้ามคนเดิม ยอดสุดท้าย', () => {
  const T3 = [
    { pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย', 'สมหญิง'], zones: ['R1'] },
    { pass: 1, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: ['A-01'] },
    { pass: 1, id: 'INV3', kind: 'Inventory', name: 'ทีม 3', members: ['ดวงใจ'], zones: [] },
  ];
  const LOCS3 = LOCS.map((l) => ({ loc: l[0], zone: l[1], group: l[2] }));
  const SKUS = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ']];
  const e = (o) => ({ uid: o.uid, kind: 'Inventory', type: 'นับ', at: 1000, lot: '8', po: '9900000001', ...o });
  /* รอบ 1: ขาดทุกโล · รอบ 2: R1-01-01 ได้ 9 (≠ รอบ 1) · R1-01-02 ได้ 3 เท่ารอบ 1 (ต่างจริง) · A-01-01 ยังไม่นับ */
  const E1 = [
    e({ uid: 'a', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'R1-01-01', sku: 'AAA001', long: 'AAA0000000001', qty: 8 }),
    e({ uid: 'b', pass: 1, team: 'INV1', who: 'สมหญิง', loc: 'R1-01-02', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 3 }),
    e({ uid: 'c', pass: 1, team: 'INV2', who: 'มานะ', loc: 'A-01-01', sku: 'AAA001', long: 'AAA0000000001', qty: 2 }),
    e({ uid: 'd', pass: 1, team: 'INV2', who: 'มานะ', loc: 'A-01-02', type: 'ว่าง', qty: 0 }),
  ];
  const E2 = [
    e({ uid: 'f', pass: 2, team: 'INV2', who: 'มานะ', loc: 'R1-01-01', sku: 'AAA001', long: 'AAA0000000001', qty: 9 }),
    e({ uid: 'g', pass: 2, team: 'INV2', who: 'มานะ', loc: 'R1-01-02', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 3 }),
  ];
  const P2 = [
    ['R1-01-01', 'R1', 'ขาด 2', 'INV2', ['สมชาย'], 'INV1'],
    ['R1-01-02', 'R1', 'ขาด 1', 'INV2', ['สมหญิง'], 'INV1'],
    ['A-01-01', 'A-01', 'ขาด 1', 'INV1', ['มานะ'], 'INV2'],
  ];
  const P2T = (teams) => teams.concat([
    { pass: 2, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: ['R1-01-01', 'R1-01-02'] },
    { pass: 2, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย', 'สมหญิง'], zones: ['A-01-01'] },
  ]);
  const run = (entries, teams = T3) => {
    const all = P2T(teams);
    const res1 = S.analyze({ piles: PILES, entries, teams: all, locs: LOCS3, skus: SKUS, pass: 1 });
    const only = P2.map((p) => p[0]);
    const res2 = S.analyze({ piles: PILES, entries, teams: all, locs: only.map((loc) => ({ loc })), skus: SKUS, pass: 2, only });
    return { res1, res2, all };
  };

  it('plan3: เลือกโลที่รอบ 1 ≠ รอบ 2 กับโลที่รอบ 2 ยังไม่นับ · รอบ 1 = รอบ 2 แต่ไม่ตรงสมุด = ต่างจริง ไม่นับซ้ำ', () => {
    const { res1, res2, all } = run(E1.concat(E2));
    const p = S.plan3(res1, res2, { teams: all, plan2: P2 });
    expect(p.locs.map((l) => l.loc).sort()).toEqual(['A-01-01', 'R1-01-01']);
    const r = p.locs.find((l) => l.loc === 'R1-01-01');
    expect(r).toMatchObject({ tags: ['รอบ 1 ≠ รอบ 2'], why: 'รอบ 1 ≠ รอบ 2 1 กอง ต่าง 1', r1team: 'INV1', r2team: 'INV2', team: 'INV3' });
    expect(r.forbid.slice().sort(), 'คนนับรอบ 1 + รอบ 2').toEqual(['มานะ', 'สมชาย'].sort());
    expect(p.locs.find((l) => l.loc === 'A-01-01')).toMatchObject({ tags: ['รอบ 2 ยังไม่นับ'], forbid: ['มานะ'], team: 'INV3' });
    expect(p.teams.find((t) => t.id === 'INV3')).toMatchObject({ pass: 3, locs: 2 });
    expect(p.teams.every((t) => t.pass === 3)).toBe(true);
    /* นับเฉพาะ SKU (ค่าเริ่มต้น): รอบ 3 นับเฉพาะ SKU ของกองที่รอบ 1 ≠ รอบ 2 · A-01-01 รอบ 2 ไม่มีรายการ = ทั้งโล */
    expect(S.planRows(p).find((x) => x[0] === 'R1-01-01').slice(0, 4)).toEqual(['R1-01-01', 'R1', '[SKU:AAA001] รอบ 1 ≠ รอบ 2 1 กอง ต่าง 1', 'INV3']);
    expect(r.skus).toEqual(['AAA001']);
    expect(p.locs.find((l) => l.loc === 'A-01-01').skus).toBeNull();
    const whole = S.plan3(res1, res2, { teams: all, plan2: P2, opts: { bySku: false } });
    expect(S.planRows(whole).find((x) => x[0] === 'R1-01-01')[2], 'ปิดนับเฉพาะ SKU = เหมือนเดิม').toBe('รอบ 1 ≠ รอบ 2 1 กอง ต่าง 1');
    expect(p.warn).toEqual([]);
  });

  it('plan3: เลือกเหตุผล · ตัด / เพิ่ม / เปลี่ยนทีม · นับ 2 วัน = เฉพาะโลวันนี้ · ทีมไม่พอใช้ทีมเดิมแต่คนเดิมห้ามนับ', () => {
    const { res1, res2, all } = run(E1.concat(E2));
    const only = S.plan3(res1, res2, { teams: all, plan2: P2, opts: { groups: ['รอบ 1 ≠ รอบ 2'] } });
    expect(only.locs.map((l) => l.loc)).toEqual(['R1-01-01']);
    const hand = S.plan3(res1, res2, { teams: all, plan2: P2, opts: { drop: ['A-01-01'], add: ['R1-01-02'], set: { 'r1-01-01': 'INV1' } } });
    expect(hand.locs.find((l) => l.loc === 'A-01-01')).toMatchObject({ drop: true, team: '' });
    expect(hand.locs.find((l) => l.loc === 'R1-01-02')).toMatchObject({ tags: ['หัวหน้าเพิ่ม'] });
    expect(hand.locs.find((l) => l.loc === 'R1-01-01')).toMatchObject({ team: 'INV1', auto: 'INV3' });
    expect(hand.warn).toEqual([]);
    const day = S.plan3(res1, res2, { teams: all, plan2: P2, scope: ['A-01-01', 'A-01-02'] });
    expect(day.locs.map((l) => l.loc), 'วันที่ 2 ไม่ดึงโลวันแรกกลับมา').toEqual(['A-01-01']);
    const two = S.plan3(res1, res2, { teams: T3.slice(0, 2).concat(P2T([]).slice(0)), plan2: P2 });
    expect(two.locs.find((l) => l.loc === 'R1-01-01').team, 'ทีม 1 ทีม 2 เคยนับทั้งคู่ → ทีมที่ไม่ใช่ทีมรอบ 2').toBe('INV1');
    expect(two.warn.join(' ')).toMatch(/มีทีม Inventory 2 ทีม/);
  });

  it('plan2 scope: วันที่ 2 ทำแผนรอบ 2 เฉพาะโลวันนี้ · โลที่หัวหน้าเพิ่มไม่สน scope', () => {
    const { res1, all } = run(E1);
    const full = S.plan2(res1, { teams: all, locs: LOCS3 });
    expect(full.locs.map((l) => l.loc)).toEqual(expect.arrayContaining(['R1-01-01', 'A-01-01']));
    const day = S.plan2(res1, { teams: all, locs: LOCS3, scope: ['A-01-01', 'A-01-02'], opts: { add: ['R1-01-02'] } });
    expect(day.locs.map((l) => l.loc).sort()).toEqual(['A-01-01', 'R1-01-02']);
  });

  it('finalLines: นับรอบ 3 แล้วใช้รอบ 3 · ในแผนรอบ 3 แต่ยังไม่นับ = ค้างรอบ 3 · ทุกค่าไม่ตรงกันเลย = สามค่าไม่ตรง', () => {
    const E3 = [e({ uid: 'h', pass: 3, team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-01', sku: 'AAA001', long: 'AAA0000000001', qty: 8 })];
    const P3 = [['R1-01-01', 'R1', 'รอบ 1 ≠ รอบ 2', 'INV3', ['สมชาย', 'มานะ'], 'INV1'], ['A-01-01', 'A-01', 'รอบ 2 ยังไม่นับ', 'INV3', ['มานะ'], 'INV2']];
    const teams = T3.concat([{ pass: 3, id: 'INV3', kind: 'Inventory', name: 'ทีม 3', members: ['ดวงใจ'], zones: ['R1-01-01', 'A-01-01'] }]);
    const go = (e3) => {
      const { res1, res2, all } = run(E1.concat(E2, e3), teams);
      const only = P3.map((x) => x[0]);
      const res3 = S.analyze({ piles: PILES, entries: E1.concat(E2, e3), teams: all, locs: only.map((loc) => ({ loc })), skus: SKUS, pass: 3, only });
      return { fin: S.finalLines(res1, res2, P2.map((x) => x[0]), {}, res3, P3), res1, res2, res3 };
    };
    const { fin, res1, res2, res3 } = go(E3);
    const a = fin.find((l) => l.loc === 'R1-01-01' && l.sku === 'AAA001');
    expect(a).toMatchObject({ r1: 8, r2: 9, r3: 8, final: 8, adj: -2, src: 'รอบ 3', flag: '', plan3: true, team3: 'INV3', who3: ['ดวงใจ'] });
    expect(fin.find((l) => l.loc === 'A-01-01')).toMatchObject({ r1: 2, r2: null, r3: null, src: 'รอบ 1', flag: 'ค้างรอบ 3' });
    expect(fin.find((l) => l.loc === 'R1-01-02')).toMatchObject({ r1: 3, r2: 3, src: 'รอบ 2', flag: '' });
    const odd = go([{ ...E3[0], qty: 7 }]).fin.find((l) => l.loc === 'R1-01-01' && l.sku === 'AAA001');
    expect(odd).toMatchObject({ r3: 7, final: 7, flag: 'สามค่าไม่ตรง' });

    expect(S.closeCheck(fin, res1, res2, res3).block).toEqual([]);
    const row = S.closeRows([a], { INV3: 'ทีม 3' })[0];
    expect(row[13]).toMatch(/^ยอดจากรอบ 3/);
    expect(row[14]).toBe('ทีม 3');
    expect(row[15]).toBe('รอบ 3: ดวงใจ · รอบ 2: มานะ · รอบ 1: สมชาย');
    const pr = S.progressN(P3.map((x) => ({ loc: x[0], team: x[3] })), E1.concat(E2, E3), 3);
    expect(pr).toMatchObject({ total: 2, done: 1, left: ['A-01-01'] });
    expect(S.progress2(P2.map((x) => ({ loc: x[0], team: x[3] })), E1.concat(E2, E3)).done, 'รอบ 2 นับแยกจากรอบ 3').toBe(2);
    const rep = S.closeReport({ lines: fin, entries: E1.concat(E2, E3), teams });
    expect(rep).toBeTruthy();
  });

  it('ลิงก์ Audit: โลที่นับรอบ 3 แล้วใช้ตัวเลขรอบ 3 · ในแผนรอบ 3 ยังไม่นับ = รอนับซ้ำ', () => {
    const E3 = [e({ uid: 'h', pass: 3, team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-01', sku: 'AAA001', long: 'AAA0000000001', qty: 8 })];
    const idx = S.lookIndex({
      skus: SKUS, piles: PILES, rows: E1.concat(E2, E3), plan: P2.map((x) => x[0]), plan3: ['R1-01-01', 'A-01-01'], round: { pass: 3 },
    });
    const aaa = idx.find((x) => x.sku === 'AAA001');
    expect(aaa.locs.find((l) => l.loc === 'R1-01-01')).toMatchObject({ pass: 3, qty: 8, recount: false });
    expect(aaa.locs.find((l) => l.loc === 'A-01-01')).toMatchObject({ pass: 1, qty: 2, recount: true });
  });
});

describe('รอบ 3 — สายไฟหน้าหัวหน้าและหน้ากรอก', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');

  it('หน้าหัวหน้า: ยอดสุดท้ายรวมรอบ 3 · บันทึกแผนรอบ 3 ส่ง pass 3 · บันทึกแผนวันที่ 2 ส่งแถววันแรกกลับไปด้วย', () => {
    expect(IDX).toMatch(/ST\.finalLines\(analysis\(\), analysis2\(\), planSaved\(\), edits\(\), analysis3\(\), plan3Saved\(\)\)/);
    expect(IDX).toMatch(/ST\.closeCheck\(fin, analysis\(\), analysis2\(\), analysis3\(\)\)/);
    expect(IDX).toMatch(/op: 'st-plan', pass: 3, round: S\.rid, plan: rows\.concat\(keep\)/);
    expect(IDX).toMatch(/op: 'st-plan', round: S\.rid, plan: rows\.concat\(keep\)/);
    expect(IDX).toMatch(/ST\.plan2\(a, \{ teams: S\.head\.teams, locs: countLocs\(\), opts, scope: sc \? \[\.\.\.sc\] : null \}\)/);
    expect(IDX).toMatch(/ST\.plan3\(a1, a2, \{ teams: S\.head\.teams, plan2: S\.head\.plan \|\| \[\], scope:/);
  });

  it('หน้าหัวหน้า: สคริปต์เก่าห้ามบันทึกแผนรอบ 3 (สคริปต์รุ่น 8 จะเอาไปทับแผนรอบ 2)', () => {
    const at = IDX.indexOf('async function savePlan3(');
    expect(IDX.slice(at, at + 200)).toMatch(/if \(r3Old\(\)\) \{ S\.err = r3Deploy\(\);/);
    expect(IDX).toMatch(/S\.old = ST\.oldScript\(res\); S\.ver = \+res\.v \|\| 0;/);
    expect(IDX).not.toMatch(/function top\(/);
  });

  it('หน้ากรอก: ห้ามคนเดิมตามรอบของแผน · หัวหน้าเปลี่ยนรอบ (รวมวันที่ 2 กลับมารอบ 1) ให้เลือกทีมใหม่', () => {
    expect(CNT).toMatch(/RD\.plan\.find\(p => p\[0\] === ST\.up\(loc\) && \(\+p\[2\] \|\| 2\) === ME\.pass\)/);
    expect(CNT).toMatch(/if \(ME && RD && curPass\(\) && curPass\(\) !== ME\.pass && \/\^นับรอบ\/\.test\(RD\.round\.status\)\) \{ ME = null; PICK = null; \}/);
    expect(CNT).toMatch(/RD\.teams\.filter\(t => t\.pass === pass && t\.zones\.length\)/);
    expect(CNT).toMatch(/const pass = curPass\(\) \|\| 1;/);
  });
});

describe('แร็คแยกชั้นบน — ทีมรถยกนับชั้น 3 ขึ้นไป', () => {
  const HI_PILES = [
    ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 0],
    ['R1-01-03', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 6, 0],
    ['R1-01-04', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '9', '9900000002', 4, 0],
    ['A-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 3, 0],
  ];
  const BASE = { locs: [{ loc: 'R1-01-01', piles: 1 }, { loc: 'R1-01-02', piles: 0 }, { loc: 'R1-01-03', piles: 1 }, { loc: 'R1-01-04', piles: 1 }, { loc: 'A-01-01', piles: 1 }, { loc: 'R2-01-03', piles: 0 }] };
  const SKUS = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ']];
  /* ทีม 1 เดินนับ R1 ชั้นล่าง · ทีม 2 พื้น A · ทีม 3 กับทีม 4 มีรถยก ได้ชั้นบน */
  const TH = [
    { pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย'], zones: ['R1'] },
    { pass: 1, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: ['A-01'] },
    { pass: 1, id: 'INV3', kind: 'Inventory', name: 'ทีม 3', members: ['ดวงใจ'], zones: ['R1 บน'] },
    { pass: 1, id: 'INV4', kind: 'Inventory', name: 'ทีม 4', members: ['ปิติ'], zones: ['R2 บน'] },
  ];
  const e = (o) => ({ uid: o.uid, kind: 'Inventory', type: 'นับ', at: 1000, pass: 1, sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', ...o });
  const locsHi = () => S.locations(BASE, [], { hi: 3 });

  it('groupOf / locations: ชั้น 3 ขึ้นไปของแร็คเป็นแถว "R1 บน" · พื้นกับไม่แยกไม่เปลี่ยน', () => {
    expect(S.groupOf('R1-01-03', 3)).toBe('R1 บน');
    expect(S.groupOf('R12-05-04', 3)).toBe('R12 บน');
    expect(S.groupOf('R1-01-02', 3)).toBe('R1');
    expect(S.groupOf('A-01-03', 3), 'พื้นไม่แยก').toBe('A-01');
    expect(S.groupOf('R1-01-04', 0), 'ไม่แยก').toBe('R1');
    expect(S.locations(BASE).map((l) => l.group), 'ไม่ใส่ hi = แบบเดิม').toEqual(['R1', 'R1', 'R1', 'R1', 'R2', 'A-01']);
    const g = S.groups(locsHi());
    expect(g.map((x) => x.group), 'ชั้นบนต่อท้ายแร็คของตัวเอง').toEqual(['R1', 'R1 บน', 'R2 บน', 'A-01']);
    expect(g.find((x) => x.group === 'R1 บน')).toMatchObject({ zone: 'R', locs: ['R1-01-03', 'R1-01-04'], n: 2 });
    expect(S.zoneOfGroup('R1 บน')).toBe('R');
    expect(S.isHiGroup('R1 บน') && !S.isHiGroup('R1') && !S.isHiGroup('A-01')).toBe(true);
    expect(S.baseGroup('R1 บน')).toBe('R1');
    expect(S.baseGroup('A-01')).toBe('A-01');
  });

  it('hiOf / grouper: รู้ชั้นที่แยกจากรายการโลที่บันทึก · โลนอกรายการได้แถวแบบเดียวกัน', () => {
    const L = locsHi();
    expect(S.hiOf(L)).toBe(3);
    expect(S.hiOf(L.map((l) => [l.loc, l.group])), 'แบบหน้ากรอก [loc, group]').toBe(3);
    expect(S.hiOf(L.map((l) => [l.loc, l.zone, l.group, l.src])), 'แบบแท็บ Location').toBe(3);
    expect(S.hiOf(S.locations(BASE))).toBe(0);
    const G = S.grouper(L);
    expect(G('r1-01-04')).toBe('R1 บน');
    expect(G('R5-02-03'), 'โลที่ไม่อยู่ในรายการ').toBe('R5 บน');
    expect(G('R5-02-02')).toBe('R5');
    expect(S.grouper(S.locations(BASE))('R5-02-03'), 'ไม่ได้แยก').toBe('R5');
  });

  it('teamLocs / locCheck / liftTeams: ทีมรถยกได้แต่ชั้นบน · ทีมเดียวได้ทั้งสองแถว = เดินชั้นล่างจบก่อนขึ้นชั้นบน', () => {
    const L = locsHi().map((l) => [l.loc, l.group]);
    expect(S.teamLocs(TH[2], L).map((l) => l.loc)).toEqual(['R1-01-03', 'R1-01-04']);
    expect(S.teamLocs(TH[0], L).map((l) => l.loc)).toEqual(['R1-01-01', 'R1-01-02']);
    const L2 = L.concat([['R1-02-01', 'R1'], ['R1-02-03', 'R1 บน']]);
    expect(S.teamLocs({ zones: ['R1', 'R1 บน'] }, L2).map((l) => l.loc)).toEqual(['R1-01-01', 'R1-01-02', 'R1-02-01', 'R1-01-03', 'R1-01-04', 'R1-02-03']);
    expect(S.locCheck('R1-01-04', L, TH, 'INV1', 1)).toMatchObject({ kind: 'other', team: 'ทีม 3' });
    expect(S.locCheck('R1-01-04', L, TH, 'INV3', 1).kind).toBe('mine');
    expect(S.liftTeams(TH)).toEqual({ INV3: 1, INV4: 1 });
    expect(S.liftTeams(TEAMS), 'ไม่ได้แยก = ไม่มีทีมรถยก').toEqual({});
  });

  it('progress / analyze: ชั้นบนเป็นงานของทีมรถยก ยอดของโลมาจากทีมที่ได้แถวนั้น', () => {
    const L = locsHi();
    const E = [
      e({ uid: 'a', team: 'INV1', who: 'สมชาย', loc: 'R1-01-01', qty: 10 }),
      e({ uid: 'b', team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-03', qty: 5 }),
      e({ uid: 'c', team: 'INV1', who: 'สมชาย', loc: 'R1-01-03', qty: 99 }),
    ];
    const p = S.progress(L, TH, E, { pass: 1 });
    expect(p.groups.find((g) => g.group === 'R1 บน')).toMatchObject({ team: 'INV3', n: 2, done: 1 });
    expect(p.groups.find((g) => g.group === 'R1')).toMatchObject({ team: 'INV1', n: 2, done: 1 });
    expect(p.teams.find((t) => t.id === 'INV3')).toMatchObject({ n: 2, done: 1 });
    const res = S.analyze({ piles: HI_PILES, entries: E, teams: TH, locs: L, skus: SKUS, pass: 1 });
    const l3 = res.lines.find((x) => x.loc === 'R1-01-03');
    expect(l3).toMatchObject({ row: 'R1 บน', team: 'INV3', inv: 5, book: 6 });
    expect(res.multi.find((m) => m.loc === 'R1-01-03'), 'ทีมเจ้าของแถวนับแล้ว ใช้ยอดทีมนั้น ไม่รวมคนนอกแถว').toBeUndefined();
    const skip = S.analyze({ piles: HI_PILES, entries: E, teams: TH, locs: L, skus: SKUS, pass: 1, skip: ['R1 บน'] });
    expect(skip.lines.some((x) => x.loc === 'R1-01-03')).toBe(false);
    expect(skip.lines.some((x) => x.loc === 'R1-01-01')).toBe(true);
  });

  it('plan2: โลชั้นบนนับซ้ำได้แต่ทีมรถยก แม้ทีมอื่นงานน้อยกว่า · ชั้นล่างไปทีมไหนก็ได้', () => {
    const L = locsHi();
    const E = [
      e({ uid: 'a', team: 'INV1', who: 'สมชาย', loc: 'R1-01-01', qty: 7 }),
      e({ uid: 'b', team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-03', qty: 2 }),
      e({ uid: 'c', team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-04', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 1 }),
      e({ uid: 'd', team: 'INV2', who: 'มานะ', loc: 'A-01-01', qty: 3 }),
    ];
    const res = S.analyze({ piles: HI_PILES, entries: E, teams: TH, locs: L, skus: SKUS, pass: 1 });
    const p = S.plan2(res, { teams: TH, locs: L });
    const at = (loc) => p.locs.find((l) => l.loc === loc);
    expect(at('R1-01-03')).toMatchObject({ row: 'R1 บน', r1team: 'INV3', team: 'INV4', forbid: ['ดวงใจ'] });
    expect(at('R1-01-04').team).toBe('INV4');
    expect(['INV2', 'INV3', 'INV4']).toContain(at('R1-01-01').team);
    expect(at('R1-01-01').row).toBe('R1');
    expect(p.warn).toEqual([]);
    /* เลือกเองให้ทีมเดินนับ = เตือน */
    const hand = S.plan2(res, { teams: TH, locs: L, opts: { set: { 'R1-01-03': 'INV2' } } });
    expect(hand.warn.join(' ')).toMatch(/R1-01-03: อยู่ชั้นบน แต่ ทีม 2 ไม่ใช่ทีมรถยก/);
    /* ทีมรถยกทีมเดียว: ใช้ทีมเดิม คนเดิมห้ามนับ */
    const one = TH.slice(0, 3);
    const p1 = S.plan2(S.analyze({ piles: HI_PILES, entries: E, teams: one, locs: L, skus: SKUS, pass: 1 }), { teams: one, locs: L });
    expect(p1.locs.find((l) => l.loc === 'R1-01-03')).toMatchObject({ team: 'INV3', forbid: ['ดวงใจ'] });
    expect(p1.warn.join(' ')).toMatch(/ชั้นบนมีทีมรถยกทีมเดียว \(ทีม 3\)/);
    /* ไม่ได้แยกชั้นบน: แบบเดิม ทุกทีมนับได้ */
    const flat = S.locations(BASE);
    const T0 = [TH[0], TH[1], { ...TH[2], zones: [] }];
    const p0 = S.plan2(S.analyze({ piles: HI_PILES, entries: E, teams: T0, locs: flat, skus: SKUS, pass: 1 }), { teams: T0, locs: flat });
    expect(p0.locs.find((l) => l.loc === 'R1-01-03').row).toBe('R1');
  });

  it('plan3: โลชั้นบนที่รอบ 1 ≠ รอบ 2 ให้ทีมรถยกที่ยังไม่ได้นับ ไม่มีแล้ว = ทีมรถยกเดิม คนเดิมห้ามนับ', () => {
    const L = locsHi();
    const T = TH.concat([{ pass: 1, id: 'INV5', kind: 'Inventory', name: 'ทีม 5', members: ['ชูใจ'], zones: ['R3 บน'] }]);
    const E = [
      e({ uid: 'a', team: 'INV3', who: 'ดวงใจ', loc: 'R1-01-03', qty: 2 }),
      e({ uid: 'b', pass: 2, team: 'INV4', who: 'ปิติ', loc: 'R1-01-03', qty: 4 }),
    ];
    const P2 = [['R1-01-03', 'R1 บน', 'ขาด 4', 'INV4', ['ดวงใจ'], 'INV3']];
    const res1 = S.analyze({ piles: HI_PILES, entries: E, teams: T, locs: L, skus: SKUS, pass: 1 });
    const res2 = S.analyze({ piles: HI_PILES, entries: E, teams: T, locs: [{ loc: 'R1-01-03', group: 'R1 บน' }], skus: SKUS, pass: 2, only: ['R1-01-03'] });
    const p = S.plan3(res1, res2, { teams: T, plan2: P2, locs: L });
    expect(p.locs[0]).toMatchObject({ loc: 'R1-01-03', row: 'R1 บน', team: 'INV5' });
    expect(p.locs[0].forbid.slice().sort()).toEqual(['ดวงใจ', 'ปิติ'].sort());
    const p4 = S.plan3(res1, res2, { teams: TH, plan2: P2, locs: L });
    expect(['INV3', 'INV4'], 'ทีมรถยกหมดแล้ว ไม่ส่งให้ทีมเดินนับ').toContain(p4.locs[0].team);
    const added = S.plan3(res1, res2, { teams: T, plan2: P2, locs: L, opts: { add: ['R1-01-04'] } });
    expect(added.locs.find((l) => l.loc === 'R1-01-04')).toMatchObject({ row: 'R1 บน' });
    expect(['INV3', 'INV4', 'INV5']).toContain(added.locs.find((l) => l.loc === 'R1-01-04').team);
  });

  it('สคริปต์เก็บแถว "R1 บน" ในแท็บ Location กับทีม หน้ากรอกได้ตามนั้น', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    const locs = locsHi().map((l) => [l.loc, l.zone, l.group, l.src]);
    const teams = [
      { id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย'], zones: ['R1', 'R2'] },
      { id: 'INV3', kind: 'Inventory', name: 'ทีม 3', members: ['ดวงใจ'], zones: ['R1 บน', 'R2 บน'] },
    ];
    expect(api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams, locs }).error).toBeUndefined();
    const h = api.get({ api: 'st-head', round: id, t: HEAD });
    expect(h.teams.find((t) => t.id === 'INV3').zones).toEqual(['R1 บน', 'R2 บน']);
    expect(h.locs.find((l) => l[0] === 'R1-01-04')[2]).toBe('R1 บน');
    expect(S.hiOf(h.locs)).toBe(3);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    const v = api.get({ api: 'st-round', round: id });
    expect(v.locs.find((l) => l[0] === 'R1-01-03')).toEqual(['R1-01-03', 'R1 บน']);
    expect(S.teamLocs(v.teams.find((t) => t.id === 'INV3'), v.locs).map((l) => l.loc)).toEqual(['R1-01-03', 'R1-01-04', 'R2-01-03']);
  });

  it('หน้าหัวหน้า / หน้ากรอก: ปุ่มแยกชั้นบน ติ๊กรถยก โลใหม่เข้าแถวชั้นบน', () => {
    const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
    const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
    expect(IDX).toMatch(/function setHi\(n\)/);
    expect(IDX).toMatch(/dd\.locs\.forEach\(l => \{ l\.group = ST\.groupOf\(l\.loc, n\); \}\)/);
    expect(IDX).toMatch(/inv, aud, locs, hi: ST\.hiOf\(locs\)/);
    expect(IDX).toMatch(/lift: t\.kind !== 'Audit' && t\.zones\.some\(ST\.isHiGroup\)/);
    expect(IDX).toMatch(/group: ST\.groupOf\(loc, d\.hi\), src: 'เพิ่มเอง'/);
    expect(IDX).toMatch(/ST\.locations\(b, null, \{ hi: ST\.hiOf\(locList\(\)\) \}\)/);
    expect(IDX).toMatch(/opts, locs: countLocs\(\) \}\);/);
    expect(IDX).toMatch(/data-auto="hi"/);
    expect(IDX).toMatch(/data-lift="\$\{i\}"/);
    expect(CNT).toMatch(/const p = \{ group: ST\.grouper\(RD\.locs\)\(LOC\) \};/);
  });
});

describe('stocktake-api.gs — ประวัติหัวหน้า (ใคร เมื่อไร ทำอะไร ค่าเดิม ค่าใหม่)', () => {
  const ROW = ['R1-01-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10, 10, 9, 9, 9, -1, 'ขาด', 'ยอดจากรอบ 2', 'ทีม 2', 'มานะ'];
  const hlog = (api, id) => api.get({ api: 'st-hlog', t: HEAD, round: id }).rows;
  const what = (api, id) => hlog(api, id).map((h) => h[1]);

  it('ทุกขั้นของหัวหน้าลงแถว ต่อท้ายอย่างเดียว · กดบันทึกแล้วไม่มีอะไรเปลี่ยน = ไม่ลงแถว', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(what(api, id)).toEqual(['สร้างรอบ', 'ดึงยอดตั้งต้น', 'แบ่งทีม', 'รายการ Location', 'เปลี่ยนสถานะ']);
    const rows = hlog(api, id);
    expect(rows[0]).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/), 'สร้างรอบ', 'หัวหน้าสมมติ', ROUND.name, '', 'วันที่นับ 2026-11-15 · ตัดยอด 2026-11-14 18:00', '']);
    expect(rows[1][5]).toBe('ชุด 1 · 3 กอง · ยอดรวม 17 · สมุดถึงแถว 500 (2026-11-14)');
    expect(rows[1][4]).toBe('ยังไม่เคยดึง');
    expect(rows[2][5]).toContain('ทีม 1 [INV1] Inventory · คน: สมชาย, สมหญิง · โซน: R1');
    expect(rows[3].slice(4, 6)).toEqual(['0 โล', '4 โล']);
    expect(rows[4].slice(4, 6)).toEqual(['ตั้งค่า', 'นับรอบ 1']);
    expect(rows[1][2], 'ไม่ส่งชื่อมา = หัวหน้า').toBe('หัวหน้า');

    const n = api.ss.tab('ประวัติหัวหน้า').grid.length;
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: TEAMS, locs: LOCS, by: 'หัวหน้า ข' });
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    expect(api.ss.tab('ประวัติหัวหน้า').grid.length, 'แบ่งทีมเหมือนเดิม / สถานะเดิม ไม่ลงแถว').toBe(n);

    const two = TEAMS.map((t) => (t.id === 'INV2' ? { ...t, members: ['มานะ', 'ชูใจ'] } : t));
    api.post({ op: 'st-teams', t: HEAD, round: id, pass: 1, teams: two, locs: LOCS, by: 'หัวหน้า ข' });
    const last = hlog(api, id).at(-1);
    expect(last.slice(1, 4)).toEqual(['แบ่งทีม', 'หัวหน้า ข', 'รอบนับ 1']);
    expect(last[4]).toContain('คน: มานะ ·');
    expect(last[5]).toContain('คน: มานะ, ชูใจ ·');
  });

  it('แก้ค่าตั้งรอบ: บอกช่องที่เปลี่ยน ค่าเดิม ค่าใหม่ · รหัสลิงก์ไม่ลงประวัติ', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    api.post({ op: 'st-round-save', t: HEAD, by: 'หัวหน้า ก', round: { ...ROUND, id, settings: { auditMin: 30 } } });
    api.post({ op: 'st-round-save', t: HEAD, by: 'หัวหน้า ก', round: { ...ROUND, id, settings: { auditMin: 30 } } });
    const ed = hlog(api, id).filter((h) => h[1] === 'แก้ค่าตั้งรอบ');
    expect(ed.length, 'บันทึกซ้ำค่าเดิม ไม่ลงแถว').toBe(1);
    expect(ed[0].slice(2, 6)).toEqual(['หัวหน้า ก', 'บัญชีสุ่มนับขั้นต่ำ %', 'บัญชีสุ่มนับขั้นต่ำ %: 20', 'บัญชีสุ่มนับขั้นต่ำ %: 30']);
    const key = api.post({ op: 'st-look-key', t: HEAD, round: id, by: 'หัวหน้า ก' }).key;
    api.post({ op: 'st-look-key', t: HEAD, round: id, by: 'หัวหน้า ก' });
    const lk = hlog(api, id).filter((h) => h[1] === 'ทำลิงก์ Audit');
    expect(lk.map((h) => h[4])).toEqual(['ยังไม่มี', 'มีลิงก์เดิม (ใช้ไม่ได้แล้ว)']);
    expect(JSON.stringify(api.ss.tab('ประวัติหัวหน้า').grid)).not.toContain(key);
  });

  it('แก้ยอดสุดท้าย: ลงชีตทันที ทุกเครื่องได้จาก st-head · เดิมเท่าไร ใครแก้ เมื่อไร · ใช้ค่าระบบ = เอาออก', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' });
    const L = 'R1-01-01|AAA001|8|9900000001';
    const e1 = api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 5, auto: 10, info: 'R1-01-01 · AAA001', by: 'หัวหน้า ก' });
    expect(e1.edit).toEqual([5, 'หัวหน้า ก', expect.any(String), 'ใช้ค่าระบบ 10']);
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).edits).toEqual({ [L]: e1.edit });
    api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 7, auto: 10, by: 'หัวหน้า ข' });
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).edits[L].slice(0, 2)).toEqual([7, 'หัวหน้า ข']);
    expect(api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 7, auto: 10, by: 'หัวหน้า ข' }).same, 'ค่าเดิม ไม่ลงแถว').toBe(1);
    api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: null, auto: 10, by: 'หัวหน้า ก' });
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).edits[L]).toEqual([null, 'หัวหน้า ก', expect.any(String), '7']);
    const ed = hlog(api, id).filter((h) => h[1] === 'แก้ยอดสุดท้าย');
    expect(ed.map((h) => [h[2], h[4], h[5]])).toEqual([['หัวหน้า ก', 'ใช้ค่าระบบ 10', '5'], ['หัวหน้า ข', '5', '7'], ['หัวหน้า ก', '7', 'ใช้ค่าระบบ 10']]);
    expect(ed[0][3]).toBe(L);
    expect(ed[0][6]).toBe('R1-01-01 · AAA001');
    const zero = api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 0, auto: 10 });
    expect(zero.edit[0], 'ยอด 0 = แก้เป็น 0 ไม่ใช่ใช้ค่าระบบ').toBe(0);
    expect(api.get({ api: 'st-head', t: HEAD, round: id }).edits[L][0]).toBe(0);

    expect(api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: -1 }).error).toMatch(/ไม่ติดลบ/);
    expect(api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 'สิบ' }).error).toMatch(/ไม่ติดลบ/);
    expect(api.post({ op: 'st-edit', t: HEAD, round: id, value: 1 }).error).toMatch(/แถว/);
    expect(api.post({ op: 'st-edit', round: id, id: L, value: 1 }).error).toMatch(/รหัสหัวหน้า/);
    api.post({ op: 'st-close', t: HEAD, round: id, approver: 'หัวหน้าสมมติ', lines: [ROW], totals: { lines: 1, adjLines: 1, plus: 0, minus: 1, net: -1 } });
    expect(api.post({ op: 'st-edit', t: HEAD, round: id, id: L, value: 3 }).error).toMatch(/ปิดแล้ว/);
    expect(hlog(api, id).at(-1).slice(1, 6)).toEqual(['อนุมัติปิดรอบ', 'หัวหน้า', 'ผู้อนุมัติ หัวหน้าสมมติ', 'วิเคราะห์', 'ปิดแล้ว · 1 รายการ · ต้องปรับ 1 · เพิ่ม +0 · ลด −1 · สุทธิ -1']);
  });

  it('ข้อความจากเว็บไม่กลายเป็นสูตรในชีต · ลบรอบแล้วประวัติยังอยู่ + มีแถวว่าใครลบ', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' });
    api.post({ op: 'st-edit', t: HEAD, round: id, id: 'R1-01-01|AAA001|8|9900000001', value: 1, info: '=HYPERLINK("x")' });
    const grid = api.ss.tab('ประวัติหัวหน้า').grid;
    expect(grid.slice(1).every((row) => row.every((c) => !/^[=+@]/.test(String(c))))).toBe(true);
    const n = grid.length;
    api.post({ op: 'st-round-del', t: HEAD, round: id, confirm: ROUND.name, by: 'หัวหน้า ก' });
    const after = api.ss.tab('ประวัติหัวหน้า').grid;
    expect(after.length).toBe(n + 1);
    expect(after.at(-1).slice(1, 8)).toEqual([id, ROUND.name, 'ลบรอบ', 'หัวหน้า ก', ROUND.name, 'วิเคราะห์', 'ลบแล้ว']);
    expect(after.at(-1)[8]).toContain('ประวัติหัวหน้าเก็บไว้');
  });

  it('แผนรอบ 2 / ผลสรุป / นับ 2 วัน ลงประวัติ · คำตัดสิน MFG ลงทีละ SKU', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    api.post({ op: 'st-day2', t: HEAD, round: id, day2: { zones: ['A'] }, by: 'หัวหน้า ก' });
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'นับรอบ 1' });
    api.post({ op: 'st-status', t: HEAD, round: id, status: 'วิเคราะห์' });
    api.post({ op: 'st-summary', t: HEAD, round: id, lines: [ROW], by: 'หัวหน้า ก' });
    api.post({ op: 'st-plan', t: HEAD, round: id, plan: [['R1-01-01', 'R1', 'ขาด', 'INV1', ['สมชาย'], 'INV1', 'R']], by: 'หัวหน้า ก' });
    api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: ['R1-01-02'], by: 'หัวหน้า ก' });
    const rows = hlog(api, id);
    const get = (w) => rows.find((h) => h[1] === w);
    expect(get('ตั้งนับ 2 วัน').slice(4, 6)).toEqual(['ไม่แบ่ง (นับวันเดียว)', 'วันที่ 2: โซน A']);
    expect(get('บันทึกผลสรุป').slice(4, 6)).toEqual(['ยังไม่เคยบันทึก', '1 แถว']);
    expect(get('แผนรอบ 2').slice(4, 6)).toEqual(['(ไม่มีแผน)', '1 โล: R1-01-01→INV1']);
    expect(get('เปิดนับวันที่ 2')[6]).toBe('โลวันแรกที่ขยับ นับใหม่ 1 โล: R1-01-02');

    const mid = api.post({ op: 'st-round-save', t: HEAD, round: { name: 'MFG สมมติ', date: '2026-11-15', cutoff: '2026-11-14 18:00', settings: { kind: 'mfg', list: [['AAA001'], ['BBB001']] } } }).round.id;
    api.post({ op: 'st-decide', t: HEAD, round: mid, changes: { AAA001: ['sell', ''], BBB001: ['wait', 'เดือนหน้า'] }, by: 'หัวหน้า ก' });
    api.post({ op: 'st-decide', t: HEAD, round: mid, changes: { AAA001: ['sell', ''], BBB001: null }, remarks: { AAA001: 'ถุงรั่ว' }, by: 'หัวหน้า ก' });
    const dec = hlog(api, mid).filter((h) => h[1] !== 'สร้างรอบ').map((h) => h.slice(1, 6));
    expect(dec).toEqual([
      ['คำตัดสิน (หัวหน้าใส่)', 'หัวหน้า ก', 'AAA001', '(ไม่มี)', 'sell'],
      ['คำตัดสิน (หัวหน้าใส่)', 'หัวหน้า ก', 'BBB001', '(ไม่มี)', 'wait · เดือนหน้า'],
      ['คำตัดสิน (หัวหน้าใส่)', 'หัวหน้า ก', 'BBB001', 'wait · เดือนหน้า', '(ลบ)'],
      ['Remark ทีม', 'หัวหน้า ก', 'AAA001', '(ไม่มี)', 'ถุงรั่ว'],
    ]);
  });
});

describe('หน้าตั้งรอบ: แถบช่วงงาน ขั้นที่ทำตอนนี้ ปุ่มอยู่ในแถว', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');

  it('แถบช่วงงานบอกตอนนี้อยู่ไหน · นับ 2 วันช่องสุดท้ายเป็นวันที่ 2', () => {
    expect(IDX).toContain('function stageBar(r, d2, tp)');
    expect(IDX).toContain("next2 ? 'วันที่ 2' : 'ปิดรอบ'");
    expect(IDX).toContain('aria-current="step"');
    expect(IDX).toMatch(/return stageBar\(r, d2, tp\) \+/);
  });

  it('แถวม่วง = ขั้นที่ต้องทำ · ปุ่มปิดรับนับอยู่ในหน้าตั้งรอบ · กลับไปตั้งค่าซ่อนใต้ ⓘ', () => {
    expect(IDX).toMatch(/const cur = closed \? '' : st === 'ตั้งค่า' \? \(!r\.set \? '1' : !teamOk \? '2' : '4'\)/);
    expect(IDX).toContain('<button class="st-btn p" data-act="close1">ปิดรับนับรอบ 1</button>');
    expect(IDX).toContain('<button class="st-btn p" data-act="stop2">ปิดรับนับรอบ 2</button>');
    expect(IDX).toContain('<button class="st-btn p" data-act="stop3">ปิดรับนับรอบ 3</button>');
    expect(IDX).toMatch(/ยังไม่ควรเริ่ม <button class="st-btn" data-act="pause">กลับไปตั้งค่า<\/button>/);
  });

  it('ลิงก์ยาวอยู่หลัง ⓘ · เช็คสมุดรวมในขั้น 1 · เครื่องมือรวมแถวเดียว', () => {
    expect(IDX).toMatch(/'ลิงก์พร้อมส่งใน LINE'[\s\S]{0,200}<span class="st-link">\$\{esc\(link\(\)\)\}<\/span>/);
    expect(IDX).toContain("step('1', 1, 'สมุด + ยอดตั้งต้น'");
    expect(IDX).toContain('data-act="ready"');
    expect(IDX).toContain('function setupTools(r)');
    expect(IDX).toContain('data-open="#cfg"');
    expect(IDX).toMatch(/if \(!DEL\) return '';/);
  });

  it('แท็บ 10 อันไม่ตกขอบจอ 1280', () => {
    expect(IDX).toMatch(/@media \(min-width:641px\) and \(max-width:1440px\)\{\s*\.tx-tabs\{padding:0 10px\}\s*\.tx-tab\{padding:9px 6px;gap:5px\}/);
  });
});

describe('แท็บทีม/โซน: ทีมนับ → วิธีนับ → ระบายสีแถว', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');

  it('3 ขั้น · ตารางเดิมยังเปิดได้ แก้ร่างเดียวกัน', () => {
    expect(IDX).toMatch(/if \(TZ_TABLE\) return [\s\S]{0,200}\+ teamsTable\(\);/);
    expect(IDX).toContain('function teamsTable() {');
    expect(IDX).toContain('<span class="tz-no">1</span>ทีมนับ');
    expect(IDX).toContain('<span class="tz-no">2</span>วิธีนับ');
    expect(IDX).toContain('<span class="tz-no">3</span>แบ่งแถว');
    expect(IDX).toContain('data-act="tz-table">ดูแบบตาราง');
  });

  it('ระบายสี: กดสีแล้วกดแถว · กดซ้ำล้าง · ทั้งโซนไม่ทับชั้นบนของทีมที่ไม่มีรถยก', () => {
    expect(IDX).toContain("if (!k) { TOAST = 'กดสีทีมด้านบนก่อน แล้วค่อยกดแถว'");
    expect(IDX).toContain('if (!whole && dd.inv[list[0]] === k) setInv(dd, list[0], \'\');');
    expect(IDX).toMatch(/whole && dd\.hi && ST\.isHiGroup\(g\) && k !== ST\.SKIP && !lift\.has\(k\)/);
    /* ไม่นับ = ทั้งแร็ค ใช้กฎเดียวกับตารางเดิม */
    expect(IDX).toContain("if (d.inv !== undefined) { setInv(D(), d.inv, t.value); touch(); return; }");
  });

  it('บัญชีสุ่มที่ได้แถวตรงกับทีม: เตือนในขั้น 1 และถามก่อนบันทึก · เลิกคู่แล้วล้างแถว', () => {
    expect(IDX).toContain('function tzSame(d, a)');
    expect(IDX).toContain('มือถือจะให้นับทุกโลเหมือนเดินคู่ทีมนั้น');
    expect(IDX).toContain('function unpairAud(dd, a)');
    expect(IDX).toContain("if (!t.value && tm.pair) unpairAud(dd, tm);");
    expect(IDX).toContain('data-pair-inv="${esc(t.id)}"');
  });
});

/* วางรายการแร็คเพิ่มเกินช่องที่มีจริง บันทึกไปแล้วลบไม่ได้ → ช่อง − ลบโล ในแท็บทีม/โซน (2026-12-19) */
describe('index.html — ลบโลที่หัวหน้าเพิ่มเอง', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const code = IDX.slice(IDX.indexOf('function delBox()'), IDX.indexOf('async function saveTeams()'));
  function run(status, list) {
    const ctx = {
      ST: S, TOAST: '', touched: '',
      DRAFT: { locs: [
        { loc: 'R1-01-01', src: 'มีของ' }, { loc: 'R1-12-04', src: 'เพิ่มเอง' }, { loc: 'R1-12-05', src: 'เพิ่มเอง' }, { loc: 'R1-11-04', src: 'เพิ่มเอง' },
      ] },
      S: { head: { piles: [['R1-01-01'], ['R1-11-04']] } },
      ROUND: { status },
    };
    vm.createContext(ctx);
    vm.runInContext(code + `
      function D() { return DRAFT; } function R() { return ROUND; }
      function touch(m) { touched = m; } function paintBody() {}
      delLocs(${JSON.stringify(list)});
      var left = DRAFT.locs.map(function (l) { return l.loc; }); var box = delBox();`, ctx);
    return ctx;
  }
  it('ลบได้เฉพาะโลที่เพิ่มเองและสมุดไม่มีของ · บอกโลที่ลบไม่ได้', () => {
    const c = run('ตั้งค่า', ['r1-12-04', 'R1-12-05', 'R1-01-01', 'R1-11-04', 'ZZ-99-99']);
    expect(c.left).toEqual(['R1-01-01', 'R1-11-04']);
    expect(c.touched).toContain('✓ ลบ 2 โล');
    expect(c.touched).toContain('จากสมุด ลบไม่ได้ 1: R1-01-01');
    expect(c.touched).toContain('สมุดมีของ ลบไม่ได้ 1: R1-11-04');
    expect(c.touched).toContain('ไม่มีในรายการ 1');
    expect(c.box).toContain('id="delLoc"');   // ยังมีโลเพิ่มเองเหลือ (R1-11-04) ช่องยังอยู่
  });
  it('เริ่มนับแล้วลบไม่ได้ ช่องก็ไม่ขึ้น', () => {
    const c = run('นับรอบ 1', ['R1-12-04']);
    expect(c.left).toHaveLength(4);
    expect(c.TOAST).toBe('เริ่มนับแล้ว ลบโลไม่ได้');
    expect(c.box).toBe('');
  });
  it('ช่องอยู่ทั้งแบบระบายสีและแบบตาราง · วางหลายโลลงช่องลบ = ลบทันที', () => {
    expect(IDX.match(/\$\{delBox\(\)\}/g)).toHaveLength(2);
    expect(IDX).toContain("if (e.target.id === 'delLoc') {");
    expect(IDX).toContain("if (e.key === 'Enter' && e.target.id === 'delLoc') {");
  });
});

describe('index.html — ย้ายโลเปิดมานับวันแรก (สมุดใส่เปิด แต่หน้างานไม่ได้ขาย)', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const code = IDX.slice(IDX.indexOf('const DAY1_HELP'), IDX.indexOf('/* ลบโลที่หัวหน้าเพิ่มเองผิด'));
  const piles = [['C-01-02', 'AAA001', '', '', '', '', 5, 1], ['C-01-03', 'AAA001', '', '', '', '', 5, 1], ['A-01-01', 'AAA001', '', '', '', '', 5, 1], ['C-01-04', 'AAA001', '', '', '', '', 5, 0], ['QA', 'AAA001', '', '', '', '', 5, 1]];
  function run(status, js, o = {}) {
    const ctx = {
      ST: S, TOAST: '', touched: '',
      DRAFT: { locs: ['C-01-02', 'C-01-03', 'A-01-01', 'C-01-04', 'QA', 'R1-01-01'].map(loc => ({ loc })), day2: { zones: ['S', 'A', 'B'], open: true, on: 0, day1: o.day1 || [] } },
      S: { head: { piles }, log: o.log || [] },
      ROUND: { status },
    };
    vm.createContext(ctx);
    vm.runInContext(code + `
      function D() { return DRAFT; } function R() { return ROUND; }
      function touch(m) { touched = m; } function paintBody() {}
      function esc(s) { return String(s); } function f(n) { return String(n); }
      ${js}
      var one = DRAFT.day2.day1.slice(); var box = day1Box(DRAFT.day2); var open = [...tzOpen(DRAFT.day2)].sort();`, ctx);
    return ctx;
  }
  it('ย้ายได้เฉพาะโลเปิดนอกโซนวันที่ 2 · บอกโลที่ย้ายไม่ได้ · ระหว่างนับรอบ 1 ทำได้', () => {
    const c = run('นับรอบ 1', `day1Locs(['c-01-03', 'A-01-01', 'C-01-04', 'QA', 'ZZ-9']);`);
    expect(c.one).toEqual(['C-01-03']);
    expect(c.open).toEqual(['A-01-01', 'C-01-02']);   // ตัวเลข + โลเปิด และป้ายวัน 2 ไม่นับโลที่ย้ายแล้ว
    expect(c.touched).toContain('✓ ย้าย 1 โลมานับวันแรก');
    expect(c.touched).toContain('อยู่โซนที่นับวันที่ 2 ทั้งโซน ย้ายรายโลไม่ได้ 1: A-01-01');
    expect(c.touched).toContain('นับวันแรกอยู่แล้ว 2: C-01-04, QA');
    expect(c.touched).toContain('ไม่มีในรายการ 1');
    expect(c.box).toContain('id="day1Loc"');
    expect(c.box).toContain('data-day1-back="C-01-03"');
  });
  it('กด × กลับไปวันที่ 2 ได้ ถ้ายังไม่มีใครนับโลนั้น', () => {
    const c = run('นับรอบ 1', `day1Back('C-01-03');`, { day1: ['C-01-03'] });
    expect(c.one).toEqual([]);
    expect(c.touched).toContain('C-01-03 กลับไปนับวันที่ 2');
    const n = run('นับรอบ 1', `day1Back('C-01-03');`, { day1: ['C-01-03'], log: [{ loc: 'C-01-03', type: 'นับ' }] });
    expect(n.one).toEqual(['C-01-03']);
    expect(n.TOAST).toBe('C-01-03 มีคนนับไปแล้ว ย้ายกลับไปวันที่ 2 ไม่ได้');
  });
  it('ปิดรับรอบ 1 / เปิดวันที่ 2 แล้ว ย้ายไม่ได้ ช่องไม่ขึ้น', () => {
    const c = run('วิเคราะห์', `day1Locs(['C-01-03']);`);
    expect(c.one).toEqual([]);
    expect(c.TOAST).toBe('ย้ายวันนับได้ตอนตั้งค่าหรือระหว่างนับรอบ 1 ก่อนเปิดวันที่ 2');
    expect(c.box).toBe('');
    const on = run('นับรอบ 1', `DRAFT.day2.on = 1; day1Locs(['C-01-03']);`);
    expect(on.one).toEqual([]);
    expect(on.box).toBe('');
  });
  it('บันทึกทีม/โซนส่งรายการวันที่ 2 ที่ตัดโลย้ายแล้ว · ร่างอ่านโลที่ย้ายกลับมาจากที่บันทึก · ช่องอยู่ทั้ง 2 แบบ', () => {
    expect(IDX).toContain('ST.day2Plan(S.head.piles, d.day2.zones, d.day2.open, d.day2.day1)');
    expect(IDX).toContain('day1: ST.day1Open(h.piles, d2)');
    expect(IDX).toContain('const d1 = day1Box(dz);');   // แบบระบายสี
    expect(IDX).toContain('${day1Box(dz)}');            // แบบตาราง
    expect(IDX).toContain("if (e.key === 'Enter' && e.target.id === 'day1Loc') {");
    expect(IDX).toContain("if (e.target.id === 'day1Loc') {");
    expect(IDX).toContain('if (d.day1Back) { day1Back(d.day1Back); return; }');
  });
});

describe('index.html — แผนรอบ 2 ชิปโซน + ตัดทั้งโซน (เว้นโลที่ควรนับ)', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const code = IDX.slice(IDX.indexOf('function r2Zone('), IDX.indexOf('function addR2('));
  const LOCS = [
    { loc: 'R1-01-01', zone: 'R', tags: ['ขาด'] },
    { loc: 'R1-01-02', zone: 'R', tags: ['ยังไม่นับ'] },
    { loc: 'R1-02-01', zone: 'R', tags: ['เกิน', 'Inv≠บัญชี'] },
    { loc: 'R1-02-02', zone: 'R', tags: ['LOT/PO ผิด'] },
    { loc: 'A-01-01', zone: 'A', tags: ['ขาด'] },
  ];
  function run(filter, drop, js) {
    const ctx = { ST: S, FILTER: filter, OPTS: { drop: drop.slice() }, LOCS };
    vm.createContext(ctx);
    vm.runInContext(code + `
      function planNow() { return { locs: LOCS.map(l => ({ ...l, drop: OPTS.drop.includes(l.loc) })) }; }
      function r2Set(fn) { fn(OPTS); }
      ${js}`, ctx);
    return ctx.OPTS.drop;
  }
  it('ตัดโซน R: ตัดเฉพาะโลที่ไม่ใช่ยังไม่นับ / Inv≠บัญชี · โลที่ตัดไว้แล้วไม่ซ้ำ · โซนอื่นไม่โดน', () => {
    expect(run('z:R', ['A-01-01', 'R1-02-02'], 'r2Zone(true);')).toEqual(['A-01-01', 'R1-02-02', 'R1-01-01']);
  });
  it('เอากลับทั้งโซน R: คืนเฉพาะโลโซน R · ไม่ได้กรองโซน = ไม่ทำอะไร', () => {
    expect(run('z:R', ['A-01-01', 'R1-02-02', 'R1-01-02'], 'r2Zone(false);')).toEqual(['A-01-01']);
    expect(run('', ['R1-01-01'], 'r2Zone(true); r2Zone(false);')).toEqual(['R1-01-01']);
    expect(run('t:INV1', ['R1-01-01'], 'r2Zone(false);')).toEqual(['R1-01-01']);
  });
  it('หน้าแผนรอบ 2: กรองโซนเห็นโลที่ตัดออกด้วย · แถบโซนอยู่เหนือตาราง · ปุ่มต่อกับ r2Zone', () => {
    expect(IDX).toContain("if (zf) return l.zone === zf;");
    expect(IDX).toContain("${zbar}");
    expect(IDX).toContain('data-act="r2-zdrop"');
    expect(IDX).toContain('data-act="r2-zkeep"');
    expect(IDX).toContain("else if (act === 'r2-zdrop' || act === 'r2-zkeep') r2Zone(act === 'r2-zdrop');");
  });
});

describe('รอบ 2/3 นับเฉพาะ SKU — โลพื้นใหญ่หลาย SKU ไม่ต้องนับซ้ำทั้งโล (2026-12-20)', () => {
  const TEAMS = [
    { pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย'], zones: ['D-03'] },
    { pass: 1, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: [] },
  ];
  const SK = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ'], ['CCC001', 'CCC0000000001', 'หมอนสมมติ']];
  /* สมุด: D-03-01 มี AAA001 10 กับ BBB001 5 · ไม่เคยมี CCC001 */
  const PIL = [
    ['D-03-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10],
    ['D-03-01', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '9', '9900000002', 5],
  ];
  const LOC = [{ loc: 'D-03-01', zone: 'D', group: 'D-03' }];
  const e = (o) => ({ kind: 'Inventory', type: 'นับ', at: 1000, ...o });
  /* รอบ 1: AAA001 ตรง 10 · BBB001 ไม่เจอ (ขาด 5) · CCC001 เจอ 4 (เกิน ไม่มีในสมุดโลนี้) */
  const E1 = [
    e({ uid: 'a', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-01', sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 10 }),
    e({ uid: 'c', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-01', sku: 'CCC001', long: 'CCC0000000001', lot: '1', po: '9900000009', qty: 4 }),
  ];
  const res1 = (entries) => S.analyze({ piles: PIL, entries, teams: TEAMS, locs: LOC, skus: SK, pass: 1 });
  function round2(entries, opts) {
    const r1 = res1(entries);
    const plan = S.plan2(r1, { teams: TEAMS, locs: LOC, opts });
    const rows = S.planRows(plan);
    const items = rows.map((r) => ({ loc: r[0], row: r[1], why: r[2], team: r[3], forbid: r[4], r1team: r[5] }));
    const teams = TEAMS.concat(plan.teams);
    const carry = S.carryRows(entries, items, [r1], 2);
    const only = items.map((x) => x.loc);
    const r2 = S.analyze({ piles: PIL, entries: entries.concat(carry), teams, locs: only.map((loc) => ({ loc, group: 'D-03' })), skus: SK, pass: 2, only });
    const fin = S.finalLines(r1, r2, items, {}, null, []);
    const q = (sku) => { const L = fin.find((x) => x.sku === sku); return L ? L.final : undefined; };
    return { r1, plan, rows, items, carry, r2, fin, q };
  }

  it('แผนรอบ 2 เก็บ SKU ที่ไม่ตรงไว้หน้าเหตุผล · SKU ที่เกินสมุด (โลนี้ไม่เคยมี) อยู่ในรายการด้วย', () => {
    const { plan, rows } = round2(E1);
    const d = plan.locs.find((l) => l.loc === 'D-03-01');
    expect(d.skus).toEqual(['BBB001', 'CCC001']);
    expect(d.why).not.toContain('[SKU:');                       // ตารางหน้าเว็บโชว์เหตุผลปกติ
    expect(rows[0][2]).toMatch(/^\[SKU:BBB001,CCC001\] /);
    expect(S.skuScope(rows[0][2])).toEqual(['BBB001', 'CCC001']);
    expect(S.whyPlain(rows[0][2])).toBe(d.why);
    expect(S.skuScope('ขาด 5')).toBeNull();
    const off = round2(E1, { bySku: false });
    expect(off.plan.locs[0].skus, 'ปิดชิป = นับทั้งโลแบบเดิม').toBeNull();
    expect(off.rows[0][2]).not.toContain('[SKU:');
  });

  it('รอบ 2 นับแค่ BBB001: AAA001 ที่ตรงอยู่แล้วใช้ยอดรอบ 1 · CCC001 ที่ไม่ได้กรอก = 0', () => {
    const E2 = [e({ uid: 'f', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5, at: 2000 })];
    const x = round2(E1.concat(E2));
    expect(x.carry).toHaveLength(1);
    expect(x.carry[0]).toMatchObject({ loc: 'D-03-01', sku: 'AAA001', qty: 10, pass: 2, team: 'INV2', who: 'มานะ', type: 'นับ', carry: 1 });
    expect(x.q('AAA001')).toBe(10);
    expect(x.q('BBB001')).toBe(5);
    expect(x.q('CCC001')).toBe(0);
    expect(x.r2.multi, 'แถวที่เติมใช้ชื่อคนนับรอบ 2 ไม่ขึ้นหลายคนนับ').toEqual([]);
    /* ไม่เติม = นับทั้งโลแบบเดิม AAA001 กลายเป็น 0 (ปัญหาที่ผู้ใช้เจอ) */
    const old = S.finalLines(x.r1, S.analyze({ piles: PIL, entries: E1.concat(E2), teams: TEAMS.concat(x.plan.teams), locs: [{ loc: 'D-03-01', group: 'D-03' }], skus: SK, pass: 2, only: ['D-03-01'] }), x.items, {}, null, []);
    expect(old.find((L) => L.sku === 'AAA001').final).toBe(0);
  });

  it('คนนับรอบ 2 กรอก SKU นอกรายการเอง = ใช้ยอดรอบ 2 ของ SKU นั้น · ยังไม่มีใครนับรอบ 2 = ไม่เติม (โลยังค้าง)', () => {
    const E2 = [
      e({ uid: 'f', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5, at: 2000 }),
      e({ uid: 'g', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 9, at: 2000 }),
    ];
    const x = round2(E1.concat(E2));
    expect(x.carry).toEqual([]);
    expect(x.q('AAA001')).toBe(9);
    expect(round2(E1).carry).toEqual([]);
    /* กดว่าง (ไม่เจอ SKU ในรายการเลย) = รายการเป็น 0 SKU อื่นยังใช้รอบ 1 */
    const empty = round2(E1.concat([e({ uid: 'h', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', type: 'ว่าง', qty: 0, at: 2000 })]));
    expect(empty.q('AAA001')).toBe(10);
    expect(empty.q('BBB001')).toBe(0);
  });

  it('นับทั้งโลเสมอ: หลายคนนับ / หัวหน้าเพิ่ม / ยังไม่นับ', () => {
    const multi = round2(E1.concat([e({ uid: 'm', pass: 1, team: 'INV1', who: 'สมหญิง', loc: 'D-03-01', sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 0 })]));
    expect(multi.plan.locs[0].tags).toContain('หลายคนนับ');
    expect(multi.plan.locs[0].skus).toBeNull();
    const add = round2(E1, { add: ['D-03-01'] });
    expect(add.plan.locs[0].skus).toBeNull();
    const left = round2([]);
    expect(left.plan.locs[0].tags).toEqual(['ยังไม่นับ']);
    expect(left.plan.locs[0].skus).toBeNull();
  });

  it('ลิงก์ Audit (lookIndex) ใช้กฎเดียวกัน: SKU นอกรายการใช้รอบ 1 · SKU ในรายการใช้รอบ 2', () => {
    const E2 = [e({ uid: 'f', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5, at: 2000 })];
    const base = { piles: PIL.map((p) => p.slice(0, 6)), rows: E1.concat(E2), skus: SK, plan: ['D-03-01'], round: { pass: 2 } };
    const at = (idx, sku) => idx.find((s) => s.sku === sku).locs.find((l) => l.loc === 'D-03-01');
    const idx = S.lookIndex({ ...base, planSku: { 'D-03-01': ['BBB001', 'CCC001'] } });
    expect(at(idx, 'AAA001')).toMatchObject({ qty: 10, pass: 1 });
    expect(at(idx, 'BBB001')).toMatchObject({ qty: 5, pass: 2 });
    expect(at(idx, 'CCC001')).toMatchObject({ qty: 0, pass: 2 });
    const old = S.lookIndex(base);                               // สคริปต์เก่าไม่ส่งรายการ = ทั้งโล
    expect(at(old, 'AAA001')).toMatchObject({ qty: 0, pass: 2 });
    /* ยังไม่นับรอบ 2: SKU ในรายการขึ้นว่ารอนับซ้ำ SKU นอกรายการไม่ขึ้น */
    const wait = S.lookIndex({ ...base, rows: E1, planSku: { 'D-03-01': ['BBB001', 'CCC001'] } });
    expect(at(wait, 'BBB001').recount).toBe(true);
    expect(at(wait, 'AAA001').recount).toBe(false);
  });

  it('รอบ 3 นับเฉพาะ SKU: ยกยอดจากรอบ 2 (รวมที่รอบ 2 ยกมา) SKU ที่ต่างนับใหม่', () => {
    const E2 = [e({ uid: 'f', pass: 2, team: 'INV2', who: 'มานะ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 3, at: 2000 })];
    const x = round2(E1.concat(E2));
    const T3 = TEAMS.concat([{ pass: 1, id: 'INV3', kind: 'Inventory', name: 'ทีม 3', members: ['ดวงใจ'], zones: [] }]);
    const p3 = S.plan3(x.r1, x.r2, { teams: T3.concat(x.plan.teams), plan2: x.rows });
    const d = p3.locs.find((l) => l.loc === 'D-03-01');
    expect(d.skus, 'รอบ 1 ≠ รอบ 2 เฉพาะ BBB001 (ขาด 5 → 3) กับ CCC001 (4 → 0)').toEqual(['BBB001', 'CCC001']);
    const rows3 = S.planRows(p3).map((r) => ({ loc: r[0], why: r[2], team: r[3] }));
    const E3 = [e({ uid: 'k', pass: 3, team: rows3[0].team, who: 'ดวงใจ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 4, at: 3000 })];
    const all = E1.concat(E2, E3);
    const c3 = S.carryRows(all, rows3, [x.r2, x.r1], 3);
    expect(c3.map((r) => [r.sku, r.qty, r.carry])).toEqual([['AAA001', 10, 2]]);
    const teams3 = T3.concat(x.plan.teams, p3.teams);
    const r3 = S.analyze({ piles: PIL, entries: all.concat(c3), teams: teams3, locs: [{ loc: 'D-03-01', group: 'D-03' }], skus: SK, pass: 3, only: ['D-03-01'] });
    const fin = S.finalLines(x.r1, x.r2, x.items, {}, r3, rows3);
    const q = (sku) => fin.find((L) => L.sku === sku).final;
    expect([q('AAA001'), q('BBB001'), q('CCC001')]).toEqual([10, 4, 0]);
  });
});

describe('index.html / count.html — นับเฉพาะ SKU + ดึงโลวันแรกโซนที่ไม่มั่นใจมานับรอบ 2 วันที่ 2', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const fn = (src, name, next) => src.slice(src.indexOf('function ' + name + '('), src.indexOf('function ' + next + '('));

  it('รอบ 2/3 คิดยอดด้วยแถวที่ยกมา (SKU นอกรายการใช้ยอดรอบก่อน)', () => {
    expect(fn(IDX, 'analysis2', 'analysis3')).toContain('ST.carryRows(S.log, plan, [analysis()], 2)');
    expect(fn(IDX, 'analysis3', 'editKey')).toContain('ST.carryRows(S.log, plan, [analysis2(), analysis()], 3)');
  });

  it('day1Zones: เฉพาะวันที่ 2 · draft = ที่เลือกอยู่ · ไม่ใส่ = รวมที่บันทึกแล้ว · day1Scope ไม่เอาโลวันที่ 2 / โลที่ขยับ', () => {
    const code = IDX.slice(IDX.indexOf('function day1Zones('), IDX.indexOf('const skuOld'));
    const ctx = { ST: S, D2: { zones: ['S', 'A', 'B'], on: true, moved: ['C-01-02'] }, SAVED: { day1: ['D'] }, DRAFT: { day1: ['C'] },
      LOCS: ['C-01-01', 'C-01-02', 'D-01-01', 'R1-01-01', 'A-01-01'].map((loc) => ({ loc })) };
    vm.createContext(ctx);
    vm.runInContext(code + `
      function day2() { return D2; }
      function R() { return { settings: { r2: SAVED } }; }
      function r2Draft() { return { opts: DRAFT }; }
      function countLocsAll() { return LOCS; }`, ctx);
    expect(vm.runInContext('day1Zones(true)', ctx)).toEqual(['C']);
    expect(vm.runInContext('day1Zones()', ctx)).toEqual(['C', 'D']);
    expect(vm.runInContext('day1Scope(["C", "D"])', ctx)).toEqual(['C-01-01', 'D-01-01']);
    expect(vm.runInContext('day1Scope()', ctx)).toEqual(['C-01-01', 'D-01-01', 'R1-01-01']);
    expect(vm.runInContext('day1Scope([])', ctx)).toEqual([]);
    ctx.D2.on = false;
    expect(vm.runInContext('day1Zones()', ctx), 'วันแรกยังไม่มีชิปนี้').toEqual([]);
  });

  it('แผนคิดด้วยโซนที่เลือกอยู่ · ไม่มีสคริปต์รุ่น 11 = นับทั้งโล · ชิปกดได้', () => {
    const pn = fn(IDX, 'planNow', 'planDiff');
    expect(pn).toContain('scopeSet(true)');
    expect(pn).toContain('bySku: o.bySku && !skuOld()');
    expect(fn(IDX, 'plan3Now', 'plan3Diff')).toContain('!skuOld()');
    expect(IDX).toContain('if (d.r2sku)');
    expect(IDX).toContain('if (d.r2d1)');
    expect(IDX).toContain('if (d.r3sku)');
  });

  it('มือถือ: skuOnly อ่านช่องที่ 4 ของแผนเฉพาะรอบตัวเอง · สคริปต์เก่า (ไม่มีช่อง 4) = ทั้งโล', () => {
    const ctx = { ST: S, ME: { pass: 2 }, RD: { plan: [['D-03-01', [], 2, ['BBB001', 'CCC001']], ['D-03-02', [], 2], ['D-03-01', [], 3, ['BBB001']]] } };
    vm.createContext(ctx);
    vm.runInContext(fn(CNT, 'skuOnly', 'doneN'), ctx);
    expect(vm.runInContext('skuOnly("d-03-01")', ctx)).toEqual(['BBB001', 'CCC001']);
    expect(vm.runInContext('skuOnly("D-03-02")', ctx)).toBeNull();
    ctx.ME.pass = 3;
    expect(vm.runInContext('skuOnly("D-03-01")', ctx)).toEqual(['BBB001']);
    ctx.ME.pass = 1;
    expect(vm.runInContext('skuOnly("D-03-01")', ctx)).toBeNull();
    expect(CNT).toContain('โลนี้นับเฉพาะ');
  });
});

describe('แผนรอบ 2 ตัด SKU ที่มั่นใจแล้วออก — ทุกโล / เฉพาะโล · SKU ที่ตัดใช้ยอดรอบ 1 (2026-12-20)', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const TEAMS = [
    { pass: 1, id: 'INV1', kind: 'Inventory', name: 'ทีม 1', members: ['สมชาย'], zones: ['D-03'] },
    { pass: 1, id: 'INV2', kind: 'Inventory', name: 'ทีม 2', members: ['มานะ'], zones: [] },
  ];
  const SK = [['AAA001', 'AAA0000000001', 'ที่นอนสมมติ'], ['BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ'], ['CCC001', 'CCC0000000001', 'หมอนสมมติ']];
  const PIL = [
    ['D-03-01', 'AAA001', 'AAA0000000001', 'ที่นอนสมมติ', '8', '9900000001', 10],
    ['D-03-01', 'BBB001', 'BBB0000000001', 'ท็อปเปอร์สมมติ', '9', '9900000002', 5],
  ];
  const LOC = [{ loc: 'D-03-01', zone: 'D', group: 'D-03' }, { loc: 'D-03-02', zone: 'D', group: 'D-03' }];
  const e = (o) => ({ kind: 'Inventory', type: 'นับ', at: 1000, ...o });
  /* รอบ 1: AAA001 ตรง 10 · BBB001 ไม่เจอ (ขาด 5) · CCC001 เจอ 4 (เกิน) · D-03-02 ว่าง */
  const E1 = [
    e({ uid: 'a', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-01', sku: 'AAA001', long: 'AAA0000000001', lot: '8', po: '9900000001', qty: 10 }),
    e({ uid: 'c', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-01', sku: 'CCC001', long: 'CCC0000000001', lot: '1', po: '9900000009', qty: 4 }),
    e({ uid: 'z', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-02', type: 'ว่าง', qty: 0 }),
  ];
  const res1 = (entries) => S.analyze({ piles: PIL, entries, teams: TEAMS, locs: LOC, skus: SK, pass: 1 });
  const at = (plan, loc) => plan.locs.find((l) => l.loc === loc);

  it('r2Opts.cut: ตัวใหญ่ ตัดช่องว่าง ไม่ซ้ำ · "โล|SKU" = เฉพาะโล · ไม่ครบคู่ทิ้ง · ไม่ใส่ = []', () => {
    expect(S.r2Opts({ cut: [' bbb001 ', 'd-03-01|ccc001', 'D-03-01|', '|X', 'BBB001', ''] }).cut).toEqual(['BBB001', 'D-03-01|CCC001']);
    expect(S.r2Opts({}).cut).toEqual([]);
    expect(S.r2Opts({ cut: 'BBB001' }).cut).toEqual([]);
    expect(S.cutKey(' d-03-01 | ccc001 ')).toBe('D-03-01|CCC001');
  });

  it('ตัดเฉพาะโล: CCC001 ที่ D-03-01 ออก → นับแค่ BBB001 · เหตุผลไม่นับยอดของ SKU ที่ตัด · จำว่าตัดอะไรไป', () => {
    const r1 = res1(E1);
    const full = at(S.plan2(r1, { teams: TEAMS, locs: LOC }), 'D-03-01');
    expect(full.skus).toEqual(['BBB001', 'CCC001']);
    expect(full.cut).toEqual([]);
    expect(full.allCut).toBe(false);
    const p = S.plan2(r1, { teams: TEAMS, locs: LOC, opts: { cut: ['D-03-01|ccc001'] } });
    const d = at(p, 'D-03-01');
    expect(d.skus).toEqual(['BBB001']);
    expect(d.codes).toEqual(['BBB001']);
    expect(d.cut).toEqual(['CCC001']);
    expect(d.drop).toBe(false);
    expect(d.why).toContain('ขาด 5');
    expect(d.why, 'เกิน 4 มาจาก CCC001 ที่ตัดออก').not.toContain('เกิน');
    expect(S.planRows(p)[0][2]).toMatch(/^\[SKU:BBB001\] /);
  });

  it('ตัดทุกโลจนโลไม่เหลือ SKU ให้นับ → ไม่นับซ้ำ (ตัดออก) ไม่อยู่ในแผนที่บันทึก ไม่มีทีม', () => {
    const p = S.plan2(res1(E1), { teams: TEAMS, locs: LOC, opts: { cut: ['BBB001', 'CCC001'] } });
    const d = at(p, 'D-03-01');
    expect(d).toMatchObject({ drop: true, allCut: true, team: '', skus: null, codes: [], cut: ['BBB001', 'CCC001'], tags: [] });
    expect(d.why).toBe('ตัด SKU ออกหมด ใช้ยอดรอบ 1');
    expect(S.planRows(p)).toEqual([]);
    expect(p.counts).toMatchObject({ picked: 0, dropped: 1 });
    expect(S.r2Must(d), 'ไม่มีเรื่องที่ต้องนับ ตัดทั้งโซนได้').toBe(false);
  });

  it('SKU ที่ตัดใช้ยอดรอบ 1 ตอนปิดรอบ (carryRows เติมให้) · SKU ในรายการใช้ยอดรอบ 2', () => {
    const r1 = res1(E1);
    const plan = S.plan2(r1, { teams: TEAMS, locs: LOC, opts: { cut: ['D-03-01|CCC001'] } });
    const items = S.planRows(plan).map((r) => ({ loc: r[0], row: r[1], why: r[2], team: r[3], forbid: r[4], r1team: r[5] }));
    const E2 = [e({ uid: 'f', pass: 2, team: items[0].team, who: 'มานะ', loc: 'D-03-01', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5, at: 2000 })];
    const all = E1.concat(E2);
    const carry = S.carryRows(all, items, [r1], 2);
    expect(carry.map((r) => [r.sku, r.qty]).sort()).toEqual([['AAA001', 10], ['CCC001', 4]]);
    const only = items.map((x) => x.loc);
    const r2 = S.analyze({ piles: PIL, entries: all.concat(carry), teams: TEAMS.concat(plan.teams), locs: only.map((loc) => ({ loc, group: 'D-03' })), skus: SK, pass: 2, only });
    const fin = S.finalLines(r1, r2, items, {}, null, []);
    const q = (sku) => fin.find((L) => L.sku === sku && L.loc === 'D-03-01').final;
    expect([q('AAA001'), q('BBB001'), q('CCC001')]).toEqual([10, 5, 4]);
  });

  it('ไม่สนเรื่องที่ต้องนับทั้งโล: หัวหน้าเพิ่ม / ยังไม่นับ ตัด SKU หมดก็ยังอยู่ในแผน', () => {
    const add = at(S.plan2(res1(E1), { teams: TEAMS, locs: LOC, opts: { add: ['D-03-01'], cut: ['BBB001', 'CCC001'] } }), 'D-03-01');
    expect(add).toMatchObject({ drop: false, allCut: false, skus: null, skuOk: false });
    expect(add.tags).toEqual(['หัวหน้าเพิ่ม']);
    const left = at(S.plan2(res1([]), { teams: TEAMS, locs: LOC, opts: { cut: ['BBB001'] } }), 'D-03-01');
    expect(left).toMatchObject({ drop: false, allCut: false });
    expect(left.tags).toEqual(['ยังไม่นับ']);
  });

  it('วางผิดโล: ตัดที่โลหนึ่ง โลคู่ยังนับ · ตัดทุกโล = ไม่นับทั้งคู่', () => {
    /* BBB001 ล็อตเดียวกันไปเจอที่ D-03-02 แทน D-03-01 */
    const EM = [E1[0], e({ uid: 'm', pass: 1, team: 'INV1', who: 'สมชาย', loc: 'D-03-02', sku: 'BBB001', long: 'BBB0000000001', lot: '9', po: '9900000002', qty: 5 })];
    const r1 = res1(EM);
    const p0 = S.plan2(r1, { teams: TEAMS, locs: LOC });
    expect(at(p0, 'D-03-01').tags.join(' ')).toContain('วางผิดโล');
    expect(at(p0, 'D-03-02').tags.join(' ')).toContain('วางผิดโล');
    const one = S.plan2(r1, { teams: TEAMS, locs: LOC, opts: { cut: ['D-03-01|BBB001'] } });
    expect(at(one, 'D-03-01')).toMatchObject({ allCut: true, drop: true, cut: ['BBB001'] });
    expect(at(one, 'D-03-02')).toMatchObject({ allCut: false, drop: false });
    const both = S.plan2(r1, { teams: TEAMS, locs: LOC, opts: { cut: ['BBB001'] } });
    expect(both.locs.every((l) => l.allCut && l.drop)).toBe(true);
  });

  it('หน้าแผน: SKU เป็นปุ่ม กด = ตัดเฉพาะโล ขีดฆ่า = เอากลับ · โลที่ต้องนับทั้งโลไม่มีปุ่ม', () => {
    const code = IDX.slice(IDX.indexOf('function r2Why('), IDX.indexOf('function todayPlan('));
    const ctx = { ST: S, esc: (s) => String(s), f: (n) => String(n), skuOld: () => false, whyCell: (w, s, whole) => (whole ? 'ทั้งโล ' : '') + S.whyPlain(w) };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    const o = { bySku: true, cut: ['CCC001'] };
    const html = (l) => vm.runInContext('r2Why', ctx)(l, o, false);
    const sku = html({ loc: 'D-03-01', why: 'ขาด 5', skus: ['BBB001'], codes: ['BBB001'], cut: ['CCC001'], skuOk: true, drop: false });
    expect(sku).toContain('เฉพาะ 1 SKU');
    expect(sku).toContain('class="st-skc " data-r2cut="D-03-01|BBB001"');
    expect(sku).toContain('class="st-skc off" data-r2cut="D-03-01|CCC001"');
    expect(sku, 'ตัดทุกโลอยู่ บอกให้เอากลับที่แถบ').toContain('ไม่นับทุกโลอยู่');
    const longList = html({ loc: 'QA', why: 'ขาด 9', skus: null, codes: ['AAA001'], cut: [], skuOk: true, drop: false });
    expect(longList).toContain('รายการยาวเกิน');
    const whole = html({ loc: 'D-03-01', why: 'หัวหน้าเพิ่ม', skus: null, codes: ['BBB001'], cut: [], skuOk: false, drop: false });
    expect(whole).not.toContain('data-r2cut');
    const gone = html({ loc: 'D-03-01', why: 'ตัด SKU ออกหมด ใช้ยอดรอบ 1', skus: null, codes: [], cut: ['BBB001'], skuOk: true, drop: true, allCut: true });
    expect(gone).toContain('st-skc off');
    expect(gone).toContain('ตัด SKU ออกหมด');
  });

  it('r2CutLoc สลับตัด / เอากลับรายโล · SKU ที่ตัดทุกโลกดรายโลไม่ได้ · r2CutAll รับเฉพาะ SKU ในแผน แทนที่รายโลของ SKU เดียวกัน', () => {
    const code = IDX.slice(IDX.indexOf('function r2CutLoc('), IDX.indexOf('function addR2('));
    const ctx = { ST: S, OPTS: { cut: [] }, TOAST: '',
      LOCS: [{ loc: 'D-03-01', codes: ['BBB001'], cut: ['CCC001'] }, { loc: 'D-03-02', codes: ['BBB001'], cut: [] }] };
    vm.createContext(ctx);
    vm.runInContext(code.replace(/\bconst skuList\b/, 'var skuList') + `
      function r2Draft() { return { opts: OPTS }; }
      function r2Set(fn) { fn(OPTS); OPTS = ST.r2Opts(OPTS); }
      function paintBody() {}
      function planNow() { return { locs: LOCS }; }
      function toast() { return TOAST; }`, ctx);
    const run = (js) => vm.runInContext(js, ctx);
    run('r2CutLoc("d-03-01|bbb001")');
    expect(ctx.OPTS.cut).toEqual(['D-03-01|BBB001']);
    run('r2CutLoc("D-03-01|BBB001")');
    expect(ctx.OPTS.cut, 'กดอีกที = เอากลับ').toEqual([]);
    run('r2CutLoc("D-03-01|BBB001"); r2CutAll(["bbb001", "ZZZ999"])');
    expect(ctx.OPTS.cut, 'ตัดทุกโลแล้วไม่เก็บรายโลซ้ำ').toEqual(['BBB001']);
    expect(run('toast()')).toContain('ZZZ999');
    run('r2CutLoc("D-03-02|BBB001")');
    expect(ctx.OPTS.cut).toEqual(['BBB001']);
    expect(run('toast()')).toContain('ไม่นับทุกโลอยู่');
    run('r2CutAll(skuList("CCC001\\r\\nZZZ999\\tAAA"))');
    expect(ctx.OPTS.cut).toEqual(['BBB001', 'CCC001']);
    expect(run('skuList(" A1 , B 2 ;\\nC3 ")')).toEqual(['A1', 'B 2', 'C3']);
  });

  it('หน้าแผน: แถบ ไม่นับ SKU + ช่องพิมพ์/วาง · ปุ่มต่อกับฟังก์ชัน · โลที่ตัด SKU หมด ติ๊กโล/เอากลับทั้งโซนไม่ได้', () => {
    expect(IDX).toContain('${cutBar}');
    expect(IDX).toContain('id="r2Cut"');
    expect(IDX).toContain('if (d.r2cut) { r2CutLoc(d.r2cut); return; }');
    expect(IDX).toContain('if (d.r2cutg)');
    expect(IDX).toContain("if (e.key === 'Enter' && e.target.id === 'r2Cut')");
    expect(IDX).toContain("if (e.target.id === 'r2Cut')");
    expect(IDX).toContain("${closed || l.allCut ? 'disabled' : ''}");
    expect(IDX).toContain('zOff = zIn.filter(l => l.drop && !l.allCut).length');
    expect(IDX.slice(IDX.indexOf('function r2Zone('), IDX.indexOf('function r2CutLoc('))).toContain('l.drop && !l.allCut');
    expect(IDX).toContain('${r2Why(l, o, closed)}');
  });
});

describe('หมายเหตุคนนับ — จดไว้ให้หัวหน้ารีเช็ค แท็บแยก ยอดไม่เปลี่ยน (2026-12-20)', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const note = (o) => ({ uid: o.uid, pass: 1, team: 'INV1', who: 'สมชาย', loc: 'R1-01-01', text: 'กล่องแตก 2 กล่อง', ...o });

  it('st-note เก็บแท็บหมายเหตุคนนับ ไม่แตะแถวบันทึกนับ · ส่งซ้ำไม่เบิ้ล · ตอบหมายเหตุของทีมนั้น', () => {
    const api = loadStocktake();
    const id = ready(api);
    const res = api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, device: 'd1', items: [note({ uid: 'n1' }), note({ uid: 'n2', loc: 'r1-01-02', text: '=ป้าย PO อ่านไม่ออก' })] });
    expect(res).toMatchObject({ saved: 2, dup: 0, rejected: [] });
    expect(res.notes.map((n) => [n[5], n[6], n[7]])).toEqual([['R1-01-01', 'กล่องแตก 2 กล่อง', 'n1'], ['R1-01-02', 'ป้าย PO อ่านไม่ออก', 'n2']]);
    expect(api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [note({ uid: 'n1' })] })).toMatchObject({ saved: 0, dup: 1 });
    expect(api.ss.getSheetByName('หมายเหตุคนนับ').getLastRow()).toBe(3);
    /* ไม่มีแถวในบันทึกนับ = โลยังไม่ถูกนับว่านับแล้ว */
    expect(api.get({ api: 'st-log', round: id, since: 0, t: HEAD }).rows).toEqual([]);
  });

  it('ไม่รับ: ไม่มีข้อความ ทีมที่ไม่มี ไม่มีชื่อ ไม่มีโล · รอบยังไม่เปิดนับ · ข้อความยาวตัดที่ 200', () => {
    const api = loadStocktake();
    const id = ready(api);
    const res = api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [
      note({ uid: 'a', text: '  ' }), note({ uid: 'b', team: 'XX' }), note({ uid: 'c', who: '' }), note({ uid: 'd', loc: '' }), note({ uid: '' }),
      note({ uid: 'e', text: 'ก'.repeat(300) }),
    ] });
    expect(res.rejected.map((r) => r.uid)).toEqual(['a', 'b', 'c', 'd', '']);
    expect(res.saved).toBe(1);
    expect(res.notes[0][6]).toHaveLength(200);
    expect(api.post({ op: 'st-note', round: id, items: new Array(21).fill(0).map((_, i) => note({ uid: 'x' + i })) }).error).toMatch(/ไม่เกิน 20/);
  });

  it('รอบที่ยังไม่เปิดนับ จดไม่ได้', () => {
    const api = loadStocktake();
    const id = ready(api, { start: false });
    expect(api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [note({ uid: 'n1' })] }).error).toMatch(/ยังไม่เปิดนับ/);
  });

  it('มือถือได้เฉพาะหมายเหตุของทีมและรอบนับตัวเอง · หน้าหัวหน้าได้ทั้งหมด (st-head และ st-log) · แก้ = แถวใหม่ชี้แถวเดิม', () => {
    const api = loadStocktake();
    const id = ready(api);
    api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [note({ uid: 'n1' })] });
    api.post({ op: 'st-note', round: id, team: 'INV2', pass: 1, items: [note({ uid: 'n2', team: 'INV2', who: 'มานะ', loc: 'A-01-01', text: 'เจอ SKU นอกรายการ' })] });
    api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [note({ uid: 'n3', ref: 'n1', text: 'กล่องแตก 3 กล่อง' })] });
    const mine = api.get({ api: 'st-mine', round: id, team: 'INV1', since: 0, pass: 1 });
    expect(mine.notes.map((n) => n[7])).toEqual(['n1', 'n3']);
    expect(api.get({ api: 'st-mine', round: id, team: 'INV1', since: 0, pass: 2 }).notes).toEqual([]);
    expect(api.get({ api: 'st-head', round: id, t: HEAD }).notes.map((n) => n[7])).toEqual(['n1', 'n2', 'n3']);
    expect(api.get({ api: 'st-log', round: id, since: 0, t: HEAD }).notes).toHaveLength(3);
    expect(S.notesLive(mine.notes).map((n) => [n.loc, n.text])).toEqual([['R1-01-01', 'กล่องแตก 3 กล่อง']]);
    /* ลบ = ข้อความว่างชี้แถวเดิม */
    api.post({ op: 'st-note', round: id, team: 'INV1', pass: 1, items: [note({ uid: 'n4', ref: 'n3', text: '' })] });
    expect(S.notesLive(api.get({ api: 'st-head', round: id, t: HEAD }).notes).map((n) => n.uid)).toEqual(['n2']);
  });

  it('notesLive / notesSheet: ตัดที่ถูกแก้ ลบ ซ้ำ · Excel บอกสถานะ ใครแก้ เมื่อไร', () => {
    const t0 = Date.UTC(2026, 11, 20, 3, 0);
    const rows = [
      [t0, 1, 'INV1', 'Inventory', 'สมชาย', 'R1-01-01', 'กล่องแตก', 'n1', ''],
      [t0 + 60000, 1, 'INV1', 'Inventory', 'สมชาย', 'R1-01-01', 'กล่องแตก 2', 'n2', 'n1'],
      [t0 + 60000, 1, 'INV1', 'Inventory', 'สมชาย', 'R1-01-01', 'กล่องแตก 2', 'n2', 'n1'],
      [t0 + 120000, 2, 'AUD1', 'Audit', 'วิไล', 'a-01-01', 'ป้ายหลุด', 'n3', ''],
      [t0 + 180000, 2, 'AUD1', 'Audit', 'วิไล', 'A-01-01', '', 'n4', 'n3'],
    ];
    expect(S.notesLive(rows).map((n) => n.uid)).toEqual(['n2']);
    const sh = S.notesSheet(rows, { INV1: 'ทีม 1', AUD1: 'วิไล' });
    expect(sh.name).toBe('หมายเหตุคนนับ');
    expect(sh.aoa.slice(1).map((r) => [r[3], r[4], r[6], r[7], r[8], r[9]])).toEqual([
      ['ทีม 1', 'Inventory', 'R1-01-01', 'กล่องแตก', 'ถูกแก้', 'สมชาย'],
      ['ทีม 1', 'Inventory', 'R1-01-01', 'กล่องแตก 2', 'ใช้อยู่', ''],
      ['วิไล', 'บัญชี', 'A-01-01', 'ป้ายหลุด', 'ถูกลบ', 'วิไล'],
    ]);
    expect(sh.aoa[1].slice(0, 2)).toEqual(['20/12/2026', '10:00:00']);
    expect(sh.cols).toHaveLength(sh.aoa[0].length);
  });

  it('มือถือ: ปุ่มขึ้นเฉพาะสคริปต์รุ่น 12 · เห็นเฉพาะทีม/รอบตัวเอง รวมที่รอส่ง · คิวแยกจากผลนับ', () => {
    const fn = (name, next) => CNT.slice(CNT.indexOf('function ' + name + '('), CNT.indexOf('function ' + next + '('));
    const ctx = { ST: S, ME: { team: 'INV1', pass: 2, who: 'สมหญิง' }, RD: { v: 11 }, BOX: { notes: [{ uid: 'w1', pass: 2, team: 'INV1', who: 'สมหญิง', loc: 'd-03-01', text: 'รอส่ง', at: 3 }] },
      MINE: { team: 'INV1', notes: [[1, 1, 'INV1', 'Inventory', 'สมชาย', 'D-03-01', 'รอบ 1 จด', 'a', ''], [2, 2, 'INV1', 'Inventory', 'สมชาย', 'D-03-01', 'รอบ 2 จด', 'b', '']] } };
    vm.createContext(ctx);
    vm.runInContext(fn('noteOn', 'noteHTML'), ctx);
    expect(vm.runInContext('noteOn()', ctx), 'สคริปต์รุ่น 11 = ไม่มีปุ่ม').toBe(false);
    ctx.RD.v = 12;
    expect(vm.runInContext('noteOn()', ctx)).toBe(true);
    expect(vm.runInContext('notesAt("D-03-01").map(n => [n.text, n.wait])', ctx)).toEqual([['รอบ 2 จด', false], ['รอส่ง', true]]);
    const put = fn('notePut', 'noteSave');
    expect(put).not.toContain('BOX.out');
    expect(put).toContain('BOX.notes.push');
    expect(CNT).toContain("op: 'st-note'");
    expect(CNT).toContain('<div id="locNote" class="ct-notes">${noteHTML()}</div>');
    expect(CNT).toContain("else if (o === 'note') noteClose(true);");
  });

  it('หน้าหัวหน้า: เก็บหมายเหตุจากทุกครั้งที่ดึงผล · ป้าย 📝 ที่โลใน 4 ตาราง · กล่องรายละเอียดโล · Excel แผ่นที่ 2', () => {
    expect(IDX).toContain('if (Array.isArray(r.notes) && S.head) S.head.notes = r.notes;');
    expect(IDX.split('<td class="k">${esc(l.loc)}${noteMark(l.loc)}</td>').length - 1).toBe(4);
    const hist = IDX.slice(IDX.indexOf('function histHtml('), IDX.indexOf('/** Excel ผลนับทั้งหมด'));
    expect(hist.split('notesHtml(loc)').length - 1).toBe(2);
    expect(IDX).toContain('ST.notesSheet(S.head.notes, tn)');
    expect(IDX.split('${notesBox()}').length - 1).toBe(5);
    const code = IDX.slice(IDX.indexOf('let NOTE_C = null;'), IDX.indexOf('function histHtml('));
    const ctx = { ST: S, S: { head: { teams: [{ id: 'INV1', pass: 1, name: 'ทีม 1' }], notes: [[Date.UTC(2026, 11, 20, 3), 1, 'INV1', 'Inventory', 'สมชาย', 'R1-01-01', 'กล่อง <แตก>', 'n1', '']] } },
      OPEN: new Set(), f: (n) => String(n), esc: (v) => String(v).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    expect(vm.runInContext('noteMark("r1-01-01")', ctx)).toContain('📝');
    expect(vm.runInContext('noteMark("R1-01-01")', ctx)).toContain('ทีม 1 รอบ 1: กล่อง &lt;แตก&gt;');
    expect(vm.runInContext('noteMark("R1-01-02")', ctx)).toBe('');
    expect(vm.runInContext('notesBox()', ctx)).toContain('หมายเหตุจากคนนับ <b>1</b>');
    ctx.S.head.notes = [];
    expect(vm.runInContext('notesBox()', ctx), 'ไม่มีหมายเหตุ = ไม่ขึ้นอะไร').toBe('');
  });
});

describe('วันที่ 2 ใช้ผลวันแรก — โลวันแรกที่ขยับ หัวหน้าเลือกไม่นับใหม่ได้รายโล (2026-12-20)', () => {
  const IDX = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/index.html'), 'utf8');
  const CNT = fs.readFileSync(path.resolve(__dirname, '../../public/stocktake/count.html'), 'utf8');
  const D2 = { zones: ['A'], locs: [], openToo: 0 };

  function opened(api) {
    const id = ready(api);
    api.post({ op: 'st-day2', t: HEAD, round: id, day2: D2 });
    api.post({ op: 'st-day2-open', t: HEAD, round: id, moved: ['R1-01-01', 'R1-01-02'], by: 'หัวหน้าสมมติ' });
    return id;
  }

  it('st-day2-keep: ย้ายจากนับใหม่ไปใช้ผลวันแรก · back = กลับไปนับใหม่ · หัวหน้าเท่านั้น · ลงประวัติหัวหน้า', () => {
    const api = loadStocktake();
    const id = opened(api);
    expect(api.post({ op: 'st-day2-keep', round: id, locs: ['R1-01-01'] }).error).toMatch(/รหัสหัวหน้า/);
    const res = api.post({ op: 'st-day2-keep', t: HEAD, round: id, locs: ['r1-01-01'], by: 'หัวหน้าสมมติ' });
    expect(res).toMatchObject({ moved: ['R1-01-02'], kept: ['R1-01-01'] });
    expect(res.round.settings.day2).toMatchObject({ on: 1, moved: ['R1-01-02'], kept: ['R1-01-01'], by: 'หัวหน้าสมมติ' });
    expect(api.post({ op: 'st-day2-keep', t: HEAD, round: id, locs: ['R1-01-01'] }).error, 'ตั้งซ้ำ').toMatch(/ไม่อยู่ในรายการนับใหม่/);
    expect(api.post({ op: 'st-day2-keep', t: HEAD, round: id, locs: [] }).error).toMatch(/ไม่ได้เลือกโล/);
    const view = api.get({ api: 'st-round', round: id });
    expect(view.day2).toMatchObject({ moved: ['R1-01-02'], kept: ['R1-01-01'] });
    expect(view.round.mv).toBe('1:1');
    expect(api.get({ api: 'st-mine', round: id, team: 'INV1', since: 0 }).round.mv).toBe('1:1');
    const back = api.post({ op: 'st-day2-keep', t: HEAD, round: id, locs: ['R1-01-01'], back: 1 });
    expect(back).toMatchObject({ moved: ['R1-01-02', 'R1-01-01'], kept: [] });
    expect(api.get({ api: 'st-round', round: id }).round.mv).toBe('2:0');
    const h = api.get({ api: 'st-hlog', t: HEAD, round: id }).rows.filter((x) => /ผลวันแรก|นับใหม่/.test(x[1]));
    expect(h.map((x) => [x[1], x[3], x[4], x[5]])).toEqual([
      ['ใช้ผลวันแรก', 'R1-01-01', 'นับใหม่วันที่ 2', 'ใช้ผลวันแรก'],
      ['กลับไปนับใหม่', 'R1-01-01', 'ใช้ผลวันแรก', 'นับใหม่วันที่ 2'],
    ]);
  });

  it('ยังไม่เปิดวันที่ 2 ตั้งไม่ได้ · รอบที่ไม่ได้แบ่งวัน mv ว่าง', () => {
    const api = loadStocktake();
    const id = ready(api);
    expect(api.post({ op: 'st-day2-keep', t: HEAD, round: id, locs: ['R1-01-01'] }).error).toMatch(/ยังไม่ได้เปิดนับวันที่ 2/);
    expect(api.get({ api: 'st-round', round: id }).round.mv).toBe('');
  });

  it('voidMoved: โลที่ใช้ผลวันแรก ใช้แถวรอบ 1 ก่อนเปิดวันที่ 2 เท่านั้น · รอบ 2 วันนี้ใช้ตามปกติ · day2Split นับกองแต่ละวัน', () => {
    const at = Date.parse('2026-12-20T09:00:00+07:00');
    const d = S.day2Of({ day2: { ...D2, on: 1, at, moved: ['R1-01-02'], kept: ['r1-01-01'] } });
    expect(d.kept).toEqual(['R1-01-01']);
    const e = (o) => ({ uid: o.uid, pass: 1, loc: 'R1-01-01', type: 'นับ', sku: 'AAA001', at: at - 20 * 3600000, ...o });
    const rows = [
      e({ uid: 'k-day1' }), e({ uid: 'k-day1b', sku: 'BBB001' }),
      e({ uid: 'k-today', at: at + 3600000 }),
      e({ uid: 'k-r2', pass: 2, at: at + 7200000 }),
      e({ uid: 'm-day1', loc: 'R1-01-02' }), e({ uid: 'm-today', loc: 'R1-01-02', at: at + 3600000 }),
      e({ uid: 'other', loc: 'A-01-01', at: at + 3600000 }),
    ];
    expect(S.voidMoved(rows, d).map((x) => x.uid)).toEqual(['k-day1', 'k-day1b', 'k-r2', 'm-today', 'other']);
    expect(S.day2Split(rows, d, 'r1-01-01')).toEqual({ day1: 2, today: 1 });
    expect(S.day2Split(rows, d, 'R1-01-02')).toEqual({ day1: 1, today: 1 });
    /* ประวัติบอกเหตุผลให้ตรง: แถววันนี้ของโลที่ใช้ผลวันแรก = หัวหน้าเลือก */
    const used = S.voidMoved(rows, d);
    const h = S.history(rows, { loc: 'R1-01-01', used, kept: d.kept });
    expect(h.find((x) => x.uid === 'k-today').state).toBe('ไม่ใช้ (หัวหน้าเลือกใช้ผลวันแรก)');
    expect(S.history(rows, { loc: 'R1-01-02', used, kept: d.kept }).find((x) => x.uid === 'm-day1').state).toBe('ไม่ใช้ (โลขยับ นับใหม่วันที่ 2)');
  });

  it('มือถือ: รายการในเครื่องไม่ตรงกับสคริปต์ (mv) = โหลดรายการโลใหม่เอง', () => {
    const fn = (name, next) => CNT.slice(CNT.indexOf('function ' + name + '('), CNT.indexOf('function ' + next + '('));
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(fn('mvSig', 'movedLoc'), ctx);
    expect(vm.runInContext('mvSig({ on: 1, moved: ["A", "B"], kept: ["C"] })', ctx)).toBe('2:1');
    expect(vm.runInContext('mvSig({ on: 1, moved: ["A"] })', ctx), 'สคริปต์รุ่นเก่าไม่มี kept').toBe('1:0');
    expect(vm.runInContext('mvSig({ on: 0, moved: [] })', ctx)).toBe('');
    expect(vm.runInContext('mvSig(null)', ctx)).toBe('');
    expect(fn('got', 'wire')).toContain('RD.round.mv !== mvSig(RD.day2)) setTimeout(loadRound, 0);');
    const GS = fs.readFileSync(path.resolve(__dirname, '../../apps-script/stocktake-api.gs'), 'utf8');
    expect(GS).toContain("function mv_(d) { return d && d.on ? d.moved.length + ':' + d.kept.length : ''; }");
  });

  it('หน้าหัวหน้า: ปุ่มใช้ผลวันแรก / กลับไปนับใหม่ · โลที่ใช้ผลวันแรกอยู่ในแผนรอบ 2 วันนี้เอง ไม่ต้องกดชิปโซน', () => {
    expect(IDX).toContain("if (d.keep) { keepDay1(d.keep, !!d.back); return; }");
    expect(IDX).toContain("await post({ op: 'st-day2-keep', round: R().id, locs: [loc], back: back ? 1 : 0 });");
    expect(IDX).toContain('${mv}${keepBox()}${notesBox()}');
    expect(IDX).toContain('(d.moved || []).map(ST.up), (d.kept || []).map(ST.up)));');
    const code = IDX.slice(IDX.indexOf('function day1Scope('), IDX.indexOf('const skuOld'));
    const ctx = { ST: S, D: S.day2Of({ day2: { zones: ['S'], locs: [], on: 1, at: 1, moved: ['C-01-01'], kept: ['QA'] } }),
      LOCS: ['C-01-01', 'C-01-02', 'QA', 'S-01-01'].map((loc) => ({ loc })) };
    vm.createContext(ctx);
    vm.runInContext(code + `
      function day2() { return D; }
      function countLocsAll() { return LOCS; }`, ctx);
    expect(vm.runInContext('day1Scope()', ctx), 'โลที่ขยับ / ใช้ผลวันแรก ไม่ใช่โลวันแรกที่ต้องกดชิป').toEqual(['C-01-02']);
  });

  it('ชื่อฟังก์ชันไม่ซ้ำ: day1Locs(list) ของช่อง → นับวันแรก ไม่ถูกตัวคิดขอบเขตแผนรอบ 2 ทับ (บั๊กจาก 2ba23cb)', () => {
    const defs = (name) => IDX.split('function ' + name + '(').length - 1;
    expect(defs('day1Locs')).toBe(1);
    expect(defs('day1Scope')).toBe(1);
    expect(IDX).toContain('day1Locs(ST.parseLocList(e.target.value));');
    /* ทุกฟังก์ชันระดับบนสุดในหน้าหัวหน้าและหน้ากรอก มีชื่อเดียว */
    [IDX, CNT].forEach((src) => {
      const names = [...src.matchAll(/^(?:async )?function (\w+)\(/gm)].map((m) => m[1]);
      expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    });
  });
});
