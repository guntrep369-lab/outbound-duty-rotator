// คลังของใช้ทีม — โหมดซ้อม (StoreDB.mem) ต้องทำตามกฎชุดเดียวกับฟังก์ชัน store_* ใน supabase/team.sql
// เดินเรื่องเดียวกันกับสองที่: โหมดซ้อม กับ SQL จริงบน PGlite (ผ่าน StoreDB.supa ตัวเดียวกับของจริง) ผลต้องเหมือนกันทุกขั้น
// ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect, beforeAll } from 'vitest';
import { teamPg } from './team-pg.js';

await import('../../public/team/team-db.js');
await import('../../public/team/store/store-db.js');
const T = globalThis.TeamDB;
const SD = globalThis.StoreDB;

const U = (n) => '00000000-0000-0000-0000-00000000000' + n;
// [uid, อีเมล, ชื่อในทีม, บทบาท, ชื่อในตารางกะ] — พนักงาน (staff) ต้องผูกคนในตารางกะ ชื่อในทีม = ชื่อเล่น
const PEOPLE = { a: [U(1), 'a@t.test', 'หัวหน้า ก', 'head'], b: [U(2), 'b@t.test', 'บี', 'lead'], c: [U(3), 'c@t.test', 'ซี', 'viewer'], x: [U(4), 'x@t.test', '', null],
  s: [U(5), 's@t.test', 'เอส', 'staff', 'นายเอส สมมติ'] };
const EMPLOYEES = [{ name: 'นายเอส สมมติ', nick: 'เอส', group: 'A', dayOff: 0 }];
const TODAY = SD.today();
const D = (n) => SD.addDays(TODAY, n);

/** StoreDB.supa คุยกับ PGlite ในฐานะคนที่ล็อกอินอยู่ — แบบเดียวกับ TeamDB.rpc ของจริง */
async function pgSide() {
  const pg = await teamPg(Object.values(PEOPLE).map((p) => [p[0], p[1]]));
  await pg.as('owner');
  for (const [uid, email, name, role, emp] of Object.values(PEOPLE)) {
    if (role) await pg.q('insert into public.team_members (user_id, email, name, role, by, emp) values ($1, $2, $3, $4, $5, $6)', [uid, email, name, role, 'เทสต์', emp || null]);
  }
  let cur = null;
  const team = {
    mode: 'pg',
    async rpc(name, args) {
      await pg.as(cur);
      const keys = Object.keys(args || {});
      const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`;
      const vals = keys.map((k) => { const v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
      try { return (await pg.db.query(sql, vals)).rows[0].r; } catch (e) { throw new Error(T.thai(e)); }
    },
    onTables: () => () => {},
  };
  return { api: SD.supa(team), login: async (who) => { cur = PEOPLE[who][0]; }, pg };
}

/** โหมดซ้อมเต็มทาง: TeamDB.mem (สมัคร / ขอเข้าทีม / อนุมัติ) + StoreDB.mem */
async function demoSide() {
  const team = T.mem(null);
  for (const k of ['a', 'b', 'c', 'x', 's']) await team.signUp(PEOPLE[k][1], 'pass123');
  await team.signIn(PEOPLE.a[1], 'pass123'); await team.claimHead(PEOPLE.a[2]);
  await team.kvSave([{ k: 'roster/employees', v: EMPLOYEES, base: 0 }], 'เทสต์');
  for (const k of ['b', 'c', 's']) { await team.signIn(PEOPLE[k][1], 'pass123'); await team.request(PEOPLE[k][2]); }
  await team.signIn(PEOPLE.a[1], 'pass123');
  for (const r of await team.requests()) {
    const k = Object.keys(PEOPLE).find((x) => PEOPLE[x][1] === r.email);
    await team.approve(r.user_id, PEOPLE[k][3], PEOPLE[k][4]);
  }
  return { api: SD.mem(team, null), login: (who) => team.signIn(PEOPLE[who][1], 'pass123') };
}

const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => {
  if (k === 'uid') return undefined;
  if (k === 'at' || k === 'closed') return x ? 'T' : x;
  return x;
}));

async function story({ api, login }) {
  const out = [];
  const step = async (label, fn) => {
    try { out.push([label, norm(await fn())]); } catch (e) { out.push([label, 'ERR ' + e.message]); }
  };
  const yymm = TODAY.slice(2, 4) + TODAY.slice(5, 7);

  // ── รายการของ ──
  await login('x');
  await step('X ไม่อยู่ในทีม บันทึก', () => api.saveItems([{ name: 'ของ' }]));
  await step('X ไม่อยู่ในทีม อ่าน', () => api.load(D(-30), TODAY));
  await login('c');
  await step('C คนดู บันทึกของ', () => api.saveItems([{ name: 'ของ' }]));
  await login('b');
  await step('B หัวหน้ากะ แก้รายการของ', () => api.saveItems([{ name: 'ของ' }]));
  await login('a');
  await step('A ส่งว่าง', () => api.saveItems([]));
  await step('A ไม่มีชื่อ', () => api.saveItems([{ name: '   ', unit: 'ชิ้น' }]));
  await step('A ตัวเลขผิด', () => api.saveItems([{ name: 'ของ', min_qty: -1 }]));
  await step('A วันรอของไม่เต็ม', () => api.saveItems([{ name: 'ของ', lead_days: 2.5 }]));
  await step('A ชื่อซ้ำในชุด (ไม่บันทึกสักตัว)', () => api.saveItems([{ name: 'ซ้ำ สมมติ' }, { name: ' ซ้ำ สมมติ' }]));
  await step('A เพิ่มของ 3 รายการ', () => api.saveItems([
    { name: ' กล่อง A สมมติ ', unit: 'กล่อง', cat: 'กล่อง', size: '30x40', place: 'ชั้น 1', barcode: 'AAA001', min_qty: 20, price: 12.5, lead_days: 5, qty: 50 },
    { name: 'เทปใส สมมติ', unit: 'ม้วน', cat: 'เทป', min_qty: 10, price: 35, qty: 0 },
    { name: 'ถุงมือ สมมติ', unit: 'คู่', min_qty: 5, price: 8.255, qty: 3.5, note: 'ไซซ์ M', per0: 12.345 },
  ]));
  await step('A บาร์โค้ดซ้ำ', () => api.saveItems([{ name: 'ของใหม่ สมมติ', barcode: 'AAA001' }]));
  await step('A แก้บางช่อง', () => api.saveItems([{ id: 'S0002', place: 'ชั้น 2', unit: '' }]));
  await step('A แก้รหัสที่ไม่มี', () => api.saveItems([{ id: 'S0099', name: 'x' }]));
  // ใช้ต่อ 100 ออเดอร์ (เตรียมของวันโปร): ตัวเลข / 0 = ไม่เกี่ยวกับออเดอร์ / ว่าง = ให้แอปคิด · แก้ช่องอื่นไม่แตะ
  await step('A ใช้ต่อ 100 ออเดอร์', () => api.saveItems([{ id: 'S0001', per100: 2.505 }, { id: 'S0002', per100: 0 }]));
  await step('A ใช้ต่อ 100 ติดลบ', () => api.saveItems([{ id: 'S0001', per100: -1 }]));
  await step('A ใช้ต่อ 100 เป็นข้อความ', () => api.saveItems([{ id: 'S0001', per100: '3' }]));
  await step('A ใช้ต่อ 100 เกิน', () => api.saveItems([{ id: 'S0001', per100: 100001 }]));
  await step('A แก้ช่องอื่น ใช้ต่อ 100 อยู่เดิม', () => api.saveItems([{ id: 'S0001', note: 'สมมติ' }]));
  await step('A ล้างใช้ต่อ 100', () => api.saveItems([{ id: 'S0002', per100: '' }, { id: 'S0003', per100: null }]));
  // ใช้/วัน ตั้งต้น (ยอดจากระบบเดิม): ตัวเลข + วันที่ตั้ง · ว่าง / 0 = ไม่มี
  await step('A ตั้งต้น', () => api.saveItems([{ id: 'S0001', per0: 77.456 }, { id: 'S0002', per0: 0 }, { id: 'S0003', per0: 0.001 }]));
  await step('A ตั้งต้นติดลบ', () => api.saveItems([{ id: 'S0001', per0: -1 }]));
  await step('A ตั้งต้นเป็นข้อความ', () => api.saveItems([{ id: 'S0001', per0: '3' }]));
  await step('A ตั้งต้นเกิน', () => api.saveItems([{ id: 'S0001', per0: 100001 }]));
  await step('A แก้ช่องอื่น ตั้งต้นอยู่เดิม', () => api.saveItems([{ id: 'S0001', note: 'สมมติ' }]));
  await step('A ล้างตั้งต้น', () => api.saveItems([{ id: 'S0001', per0: '' }, { id: 'S0002', per0: null }]));

  // ── เบิก รับ คืน นับ ──
  await login('c');
  await step('C เบิก', () => api.post('out', TODAY, [{ item: 'S0001', qty: 1 }], 'ใครก็ได้', '', ''));
  await login('b');
  await step('B เบิกไม่มีชื่อ', () => api.post('out', TODAY, [{ item: 'S0001', qty: 1 }], '  ', '', ''));
  await step('B ลงล่วงหน้า', () => api.post('out', D(1), [{ item: 'S0001', qty: 1 }], 'สมมติ หนึ่ง', '', ''));
  await step('B ย้อนหลังเกิน', () => api.post('out', D(-63), [{ item: 'S0001', qty: 1 }], 'สมมติ หนึ่ง', '', ''));
  await step('B วันที่ผิด', () => api.post('out', '2026-02-30', [{ item: 'S0001', qty: 1 }], 'สมมติ หนึ่ง', '', ''));
  await step('B เบิกเกิน', () => api.post('out', TODAY, [{ item: 'S0003', qty: 1 }, { item: 'S0001', qty: 51 }], 'สมมติ หนึ่ง', '', ''));
  await step('B บรรทัดซ้ำ', () => api.post('out', TODAY, [{ item: 'S0001', qty: 1 }, { item: 'S0001', qty: 2 }], 'สมมติ หนึ่ง', '', ''));
  await step('B ของไม่มี', () => api.post('out', TODAY, [{ item: 'S0404', qty: 1 }], 'สมมติ หนึ่ง', '', ''));
  await step('B จำนวน 0', () => api.post('in', TODAY, [{ item: 'S0002', qty: 0 }], '', '', ''));
  await step('B รายการแปลก', () => api.post('boom', TODAY, [{ item: 'S0002', qty: 1 }], '', '', ''));
  await step('B ไม่มีบรรทัด', () => api.post('in', TODAY, [], '', '', ''));
  await step('B เบิก 2 บรรทัด', () => api.post('out', D(-3), [{ item: 'S0001', qty: 12 }, { item: 'S0003', qty: 1.25, note: 'แพ็คด่วน' }], ' สมมติ หนึ่ง ', 'REQ-1', 'ใช้แพ็ค'));
  await step('B คืน', () => api.post('ret', D(-2), [{ item: 'S0001', qty: 2 }], 'สมมติ หนึ่ง', '', ''));
  await step('B รับเข้า + ราคาใหม่', () => api.post('in', TODAY, [{ item: 'S0002', qty: 24, price: 36.5 }], 'ร้านสมมติ', 'INV-9', ''));
  await step('B นับ (ต่างแค่บรรทัดเดียว)', () => api.post('count', TODAY, [{ item: 'S0001', qty: 39 }, { item: 'S0002', qty: 24 }, { item: 'S0003', qty: 2.25 }], 'บี', '', 'นับสิ้นวัน'));
  await step('B นับตรงหมด', () => api.post('count', TODAY, [{ item: 'S0001', qty: 39 }], '', '', ''));

  // ── กลับรายการ ──
  await step('B กลับรายการ', () => api.undo(3, ''));
  await login('a');
  await step('A กลับรายการเบิก', () => api.undo(3, 'ลงผิด'));
  await step('A กลับซ้ำ', () => api.undo(3, ''));
  await step('A กลับแถวกลับ', () => api.undo(8, ''));
  await step('A กลับรายการที่ไม่มี', () => api.undo(999, ''));
  await login('b');
  await step('B เบิกเทป 20', () => api.post('out', TODAY, [{ item: 'S0002', qty: 20 }], 'สมมติ สาม', '', ''));
  await login('a');
  await step('A กลับรับเข้าแล้วติดลบ', () => api.undo(6, ''));

  // ── เลิกใช้ ──
  await step('A เลิกใช้ของที่ยังเหลือ', () => api.saveItems([{ id: 'S0003', active: false }]));
  await login('b');
  await step('B นับถุงมือเหลือ 0', () => api.post('count', TODAY, [{ item: 'S0003', qty: 0 }], '', '', ''));
  await login('a');
  await step('A เลิกใช้ได้', () => api.saveItems([{ id: 'S0003', active: false }]));
  await step('A ชื่อเดิมใช้ซ้ำได้หลังเลิกใช้', () => api.saveItems([{ name: 'ถุงมือ สมมติ', unit: 'คู่', price: 9 }]));
  await login('b');
  await step('B เบิกของที่เลิกใช้', () => api.post('out', TODAY, [{ item: 'S0003', qty: 1 }], 'สมมติ หนึ่ง', '', ''));

  // ── ใบสั่งซื้อ ──
  await step('B สร้างใบสั่ง', () => api.savePO({ sup: 'ร้านสมมติ', lines: [{ item: 'S0001', qty: 1 }] }));
  await login('a');
  await step('A ใบไม่มีของ', () => api.savePO({ sup: 'ร้านสมมติ', lines: [] }));
  await step('A วันเข้าก่อนวันสั่ง', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, due: D(-1), lines: [{ item: 'S0001', qty: 1 }] }));
  await step('A ใบสั่ง 2 บรรทัด', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, due: D(7), note: 'ด่วน', lines: [{ item: 'S0001', qty: 100 }, { item: 'S0002', qty: 48, price: 34 }] }));
  await step('A เลขใบซ้ำ (ตัวเล็ก)', () => api.savePO({ no: `po-${yymm}-01`, sup: 'อีกร้าน', lines: [{ item: 'S0002', qty: 1 }] }));
  await step('A ใบที่สอง เลขถัดไป', () => api.savePO({ sup: 'อีกร้าน', day: TODAY, lines: [{ item: 'S0004', qty: 10 }] }));
  await login('b');
  await step('B รับบางส่วน', () => api.receivePO(1, TODAY, [{ item: 'S0001', qty: 60 }], '', ''));
  await step('B รับเกิน', () => api.receivePO(1, TODAY, [{ item: 'S0001', qty: 41 }], '', ''));
  await step('B รับของนอกใบ', () => api.receivePO(1, TODAY, [{ item: 'S0004', qty: 1 }], '', ''));
  await login('a');
  await step('A แก้ใบ สั่งน้อยกว่าที่รับ', () => api.savePO({ id: 1, lines: [{ item: 'S0001', qty: 50 }, { item: 'S0002', qty: 48 }] }));
  await step('A แก้ใบ ลบบรรทัดที่รับแล้ว', () => api.savePO({ id: 1, lines: [{ item: 'S0002', qty: 48 }] }));
  await step('A แก้ใบ', () => api.savePO({ id: 1, note: 'แก้จำนวน', lines: [{ item: 'S0001', qty: 80 }, { item: 'S0002', qty: 48, price: 34 }] }));
  await login('b');
  await step('B รับที่เหลือครบ', () => api.receivePO(1, TODAY, [{ item: 'S0001', qty: 20 }, { item: 'S0002', qty: 48, note: 'ครบ' }], 'DO-77', ''));
  await step('B รับใบที่ครบแล้ว', () => api.receivePO(1, TODAY, [{ item: 'S0001', qty: 1 }], '', ''));
  await login('a');
  const lastIn = 13;   // แถวรับเทป 48 ม้วนของใบ 1
  await step('A กลับรายการรับตามใบ', () => api.undo(lastIn, 'เทปผิดสี'));
  await step('A ยกเลิกใบ', () => api.cancelPO(1, 'ร้านส่งไม่ได้'));
  await step('A ยกเลิกซ้ำ', () => api.cancelPO(1, ''));
  await step('A แก้ใบที่ยกเลิก', () => api.savePO({ id: 1, lines: [{ item: 'S0001', qty: 80 }] }));
  await step('A ใบที่ไม่มี', () => api.receivePO(77, TODAY, [{ item: 'S0001', qty: 1 }], '', ''));
  // ใบสั่งทั้งเดือน แบ่งส่งเป็นงวด (plan) — รวมต้องเท่าจำนวนสั่ง · วันไม่ซ้ำ ไม่ก่อนวันสั่ง · กำหนดเข้า = งวดสุดท้าย
  const L1 = (plan) => [{ item: 'S0001', qty: 100, plan }];
  await step('A แบ่งงวด รวมไม่เท่า', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ due: D(3), qty: 40 }, { due: D(10), qty: 50 }]) }));
  await step('A แบ่งงวด วันซ้ำ', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ due: D(3), qty: 50 }, { due: D(3), qty: 50 }]) }));
  await step('A แบ่งงวด ก่อนวันสั่ง', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ due: D(-1), qty: 100 }]) }));
  await step('A แบ่งงวด ไม่ใส่วัน', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ qty: 100 }]) }));
  await step('A แบ่งงวด จำนวน 0', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ due: D(3), qty: 0 }, { due: D(10), qty: 100 }]) }));
  await step('A แบ่งงวด เกิน 12', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1(Array.from({ length: 13 }, (_, k) => ({ due: D(k), qty: k ? 8 : 4 }))) }));
  await step('A แบ่งงวด วันผิดรูป', () => api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: L1([{ due: '2026-02-30', qty: 100 }]) }));
  await step('A ใบทั้งเดือน แบ่งงวด', () => api.savePO({ sup: 'ร้านผลิตสมมติ', day: TODAY, due: '', note: 'ทั้งเดือน', lines: [
    { item: 'S0001', qty: 100.5, plan: [{ due: D(14), qty: 30 }, { due: D(7), qty: 70.5 }] },
    { item: 'S0002', qty: 20, price: 30, plan: [{ due: D(7), qty: 20 }] },
    { item: 'S0004', qty: 5, plan: [] },
  ] }));
  await login('b');
  await step('B รับงวดแรก (งวดยังอยู่)', () => api.receivePO(3, TODAY, [{ item: 'S0001', qty: 70.5 }], '', ''));
  await login('a');
  await step('A แก้ใบแบ่งงวด ย้ายงวด', () => api.savePO({ id: 3, lines: [
    { item: 'S0001', qty: 100.5, plan: [{ due: D(7), qty: 70.5 }, { due: D(21), qty: 30 }] },
    { item: 'S0002', qty: 20, price: 30 },
    { item: 'S0004', qty: 5 },
  ] }));
  await step('A ใบแบ่งงวด งวดแรกเลยแล้ว', () => api.savePO({ sup: 'ร้านผลิตสมมติ', day: D(-10), lines: [{ item: 'S0002', qty: 20, plan: [{ due: D(-3), qty: 10 }, { due: D(5), qty: 10 }] }] }));
  await step('A สรุป ใบเลยงวด', () => api.summary());
  const s2 = (plan, short) => api.savePO({ id: 4, lines: [{ item: 'S0002', qty: 20, plan, ...(short === undefined ? {} : { short }) }] });
  await step('A ย้ายที่ขาด จดไว้', () => s2([{ due: D(5), qty: 20 }], [{ due: D(-3), qty: 10 }]));
  await step('A แก้ใบที่จดขาด ไม่ส่ง short = เก็บเดิม', () => s2([{ due: D(5), qty: 15 }, { due: D(6), qty: 5 }]));
  await step('A จดขาด วันว่าง', () => s2([{ due: D(5), qty: 20 }], [{ due: '', qty: 5 }]));
  await step('A จดขาด ไม่ใช่รายการ', () => s2([{ due: D(5), qty: 20 }], 5));
  await step('A จดขาด จำนวน 0', () => s2([{ due: D(5), qty: 20 }], [{ due: D(-3), qty: 0 }]));
  await step('A จดขาด ไม่ใช่ก้อน', () => s2([{ due: D(5), qty: 20 }], ['x']));
  await step('A ล้างที่จดขาด', () => s2([{ due: D(5), qty: 20 }], []));
  await step('A ยกเลิกใบแบ่งงวด', () => api.cancelPO(3, ''));
  await step('A ยกเลิกใบเลยงวด', () => api.cancelPO(4, ''));

  // ── อุปกรณ์ ──
  await login('b');
  await step('B เพิ่มอุปกรณ์', () => api.saveEquip([{ type: 'PDA', name: 'x' }]));
  await login('a');
  await step('A ประเภทผิด', () => api.saveEquip([{ type: 'P1', name: 'เครื่องสแกน สมมติ' }]));
  await step('A เพิ่มอุปกรณ์ 3 เครื่อง', () => api.saveEquip([
    { type: 'pda', name: 'เครื่องสแกน สมมติ', model: 'M1', serial: 'SN-AAA001', place: 'ตู้ 1', price: 15000, bought: '2026-01-15' },
    { type: 'PDA', name: 'เครื่องสแกน สมมติ 2', serial: 'SN-AAA002' },
    { id: 'prt-010', type: 'PRT', name: 'เครื่องพิมพ์ สมมติ' },
  ]));
  await step('A S/N ซ้ำ', () => api.saveEquip([{ type: 'PDA', name: 'เครื่องสแกน สมมติ 3', serial: 'SN-AAA001' }]));
  await step('A รหัสใช้ไม่ได้', () => api.saveEquip([{ id: ' -x ', type: 'PDA', name: 'เครื่องสแกน สมมติ 3' }]));
  await step('A วันซื้อผิด', () => api.saveEquip([{ type: 'PDA', name: 'เครื่องสแกน สมมติ 3', bought: '2026-13-01' }]));
  await step('A แก้อุปกรณ์', () => api.saveEquip([{ id: 'PDA-002', place: 'ตู้ 2', note: 'จอร้าว' }]));
  await step('A แก้แต่ไม่เปลี่ยน', () => api.saveEquip([{ id: 'pda-002', place: 'ตู้ 2' }]));
  await login('c');
  await step('C ยืม', () => api.eqAct('PDA-001', 'borrow', { who: 'สมมติ สอง' }));
  await login('b');
  await step('B ยืมไม่มีชื่อ', () => api.eqAct('PDA-001', 'borrow', {}));
  await step('B คืนก่อนยืม', () => api.eqAct('PDA-001', 'borrow', { who: 'สมมติ สอง', day: D(-2), due: D(-3) }));
  await step('B ยืม', () => api.eqAct('pda-001', 'borrow', { who: 'สมมติ สอง', day: D(-2), due: D(-1) }));
  await step('B ยืมซ้ำ', () => api.eqAct('PDA-001', 'borrow', { who: 'สมมติ สี่' }));
  await step('สรุประหว่างยืม', () => api.summary());
  await step('B คืนเครื่องที่ไม่ได้ยืม', () => api.eqAct('PDA-002', 'return', {}));
  await step('B คืนเสียไม่บอกอาการ', () => api.eqAct('PDA-001', 'return', { cond: 'bad' }));
  await step('B คืนเสีย', () => api.eqAct('PDA-001', 'return', { cond: 'bad', note: 'จอแตก' }));
  await step('B ส่งซ่อม', () => api.eqAct('PDA-001', 'fix', { step: 'send', shop: 'ร้านซ่อมสมมติ' }));
  await step('B ส่งซ่อมซ้ำ', () => api.eqAct('PDA-001', 'fix', { step: 'send' }));
  await step('B ซ่อมเสร็จ', () => api.eqAct('PDA-001', 'fix', { step: 'done', cost: 450.5, note: 'เปลี่ยนจอ' }));
  await step('B แจ้งซ่อมไม่บอกอาการ', () => api.eqAct('PDA-002', 'repair', {}));
  await step('B ตรวจรอบ', () => api.eqCheck(TODAY, [{ id: 'PDA-001', ok: true }, { id: 'pda-002', ok: false, note: 'แบตเสื่อม' }, { id: 'PRT-010', ok: true }]));
  await step('B ตรวจซ้ำเครื่อง', () => api.eqCheck(TODAY, [{ id: 'PDA-001', ok: true }, { id: 'PDA-001', ok: true }]));
  await step('B ตรวจไม่เลือก', () => api.eqCheck(TODAY, [{ id: 'PDA-001', ok: true }, { id: 'PRT-010' }]));
  await step('B เปลี่ยนสถานะ', () => api.eqAct('PRT-010', 'status', { status: 'lost', note: 'x' }));
  await login('a');
  await step('A เปลี่ยนสถานะไม่บอกเหตุผล', () => api.eqAct('PRT-010', 'status', { status: 'lost' }));
  await step('A แจ้งหาย', () => api.eqAct('PRT-010', 'status', { status: 'lost', note: 'หาไม่เจอ' }));
  await login('b');
  await step('B ยืมเครื่องหาย', () => api.eqAct('PRT-010', 'borrow', { who: 'สมมติ หนึ่ง' }));
  await step('B ตรวจเครื่องหาย', () => api.eqCheck(TODAY, [{ id: 'PRT-010', ok: true }]));
  await login('a');
  await step('A ปลดระวาง', () => api.eqAct('PRT-010', 'status', { status: 'off', note: 'เลิกใช้' }));
  await login('b');
  await step('B แจ้งซ่อมเครื่องปลดระวาง', () => api.eqAct('PRT-010', 'repair', { note: 'x' }));
  await step('B อุปกรณ์ที่ไม่มี', () => api.eqAct('XYZ-1', 'repair', { note: 'x' }));
  await step('B รายการแปลก', () => api.eqAct('PDA-001', 'fly', {}));

  // ── อ่าน ──
  await login('c');
  const L = await api.load(D(-30), TODAY);
  out.push(['C อ่าน 30 วัน', norm(L)]);
  await step('C สรุป', () => api.summary());
  await step('C ช่วงวันกลับหัว', () => api.load(TODAY, D(-1)));
  await step('C ช่วงยาวเกิน', () => api.load(D(-401), TODAY));
  await step('C อ่านแค่ 2 วัน (ยอดยกมา)', async () => { const r = await api.load(D(-1), TODAY); return { open: r.open, moves: r.moves.map((m) => m.id) }; });

  // ── สำรอง / กู้ ──
  await login('b');
  await step('B ดึงก้อนสำรอง', () => api.exportRows());
  await login('a');
  const rows = await api.exportRows();
  out.push(['A ก้อนสำรอง', norm(rows)]);
  await step('A กู้จากไฟล์ที่ไม่มีคลัง', () => api.restore([{ k: 'roster/employees', v: [] }]));
  await step('A กู้จากไฟล์', () => api.restore(rows));
  await login('c');
  await step('หลังกู้ข้อมูลเท่าเดิม', async () => JSON.stringify(norm(await api.load(D(-30), TODAY))) === JSON.stringify(norm(L)));

  // ── นับตัดเบิก (team_v9) — ทุกบรรทัดเป็นแถว cnt · ขาด = ใช้ไป (out) · เกิน = ปรับ (adj) · ตรง = แถว 0 ไว้เป็นหลักรอบนับ ──
  await login('b');
  const Q = Object.fromEntries((await api.load(TODAY, TODAY)).items.map((i) => [i.id, i.qty]));
  out.push(['ยอดก่อนนับตัดเบิก', Q]);
  await step('B นับตัดเบิก ไม่มีชื่อ', () => api.post('cut', D(-1), [{ item: 'S0001', qty: 1 }], '', '', ''));
  await step('B นับตัดเบิก ติดลบ', () => api.post('cut', D(-1), [{ item: 'S0001', qty: -1 }], 'บี', '', ''));
  await step('B นับตัดเบิก', () => api.post('cut', D(-1), [{ item: 'S0001', qty: Q.S0001 - 2 }, { item: 'S0002', qty: Q.S0002 }, { item: 'S0004', qty: Q.S0004 + 1.5 }], 'บี', '', 'นับประจำสัปดาห์'));
  await login('a');
  const cutRows = (await api.load(D(-1), D(-1))).moves.filter((m) => m.cnt != null);
  await step('A กลับรายการนับตรง (ยกเลิกรอบนับ)', () => api.undo(cutRows.find((m) => m.qty === 0).id, 'นับผิดวัน'));
  await step('A กลับรายการที่ตัดเบิก', () => api.undo(cutRows.find((m) => m.kind === 'out').id, ''));
  await login('c');
  await step('C อ่านแถวนับตัดเบิก', async () => (await api.load(D(-1), D(-1))).moves.filter((m) => m.cnt != null || m.kind === 'undo').map((m) => [m.item, m.kind, m.qty, m.cnt, m.who, m.note]));
  // 🛡 จุดสั่งแนะนำ: ส่งแค่ min_qty หลายรายการ ช่องอื่นอยู่เดิม · คนดูตั้งไม่ได้
  await step('C ตั้งจุดสั่ง', () => api.saveItems([{ id: 'S0001', min_qty: 26 }]));
  await login('a');
  await step('A ตั้งจุดสั่งจากค่าแนะนำ', async () => (await api.saveItems([{ id: 'S0001', min_qty: 26 }, { id: 'S0002', min_qty: 5 }])).items
    .filter((i) => i.id === 'S0001' || i.id === 'S0002').map((i) => [i.id, i.name, i.unit, i.min_qty, i.price, i.lead_days]));
  // พนักงาน (staff) หน้างาน: เบิก / คืน (ชื่อคนเบิกล็อกเป็นชื่อตัวเอง) / รับเข้า / รับตามใบ ได้ · นับ ปรับ กลับรายการ ใบสั่ง ของ ไม่ได้
  const sPO = (await api.savePO({ sup: 'ร้านสมมติ', day: TODAY, lines: [{ item: 'S0002', qty: 5 }] })).id;
  await login('s');
  const mvs = (r) => r.moves.map((m) => [m.item, m.kind, m.qty, m.who, m.by, m.po == null ? null : 'PO']);
  await step('S พนักงานเบิก ใส่ชื่อคนอื่น', async () => mvs(await api.post('out', TODAY, [{ item: 'S0002', qty: 1 }], 'คนอื่น สมมติ', '', '')));
  await step('S พนักงานเบิก ไม่ใส่ชื่อ', async () => mvs(await api.post('out', TODAY, [{ item: 'S0002', qty: 1 }], '', '', '')));
  await step('S พนักงานคืน', async () => mvs(await api.post('ret', TODAY, [{ item: 'S0002', qty: 1 }], 'คนอื่น สมมติ', '', '')));
  await step('S พนักงานรับเข้า', async () => mvs(await api.post('in', TODAY, [{ item: 'S0002', qty: 2, price: 99 }], 'ร้านสมมติ', '', '')));
  await step('S พนักงานรับตามใบ', async () => { const r = await api.receivePO(sPO, TODAY, [{ item: 'S0002', qty: 2 }], '', ''); return [mvs(r), r.po.status, r.po.lines[0].got]; });
  await step('S พนักงานนับ', () => api.post('count', TODAY, [{ item: 'S0002', qty: 1 }], '', '', ''));
  await step('S พนักงานนับตัดเบิก', () => api.post('cut', TODAY, [{ item: 'S0002', qty: 1 }], 'เอส', '', ''));
  await step('S พนักงานกลับรายการ', async () => api.undo((await api.load(TODAY, TODAY)).moves.slice(-1)[0].id, ''));
  await step('S พนักงานแก้ของ', () => api.saveItems([{ id: 'S0002', min_qty: 1 }]));
  await step('S พนักงานสร้างใบสั่ง', () => api.savePO({ sup: 'ร้านสมมติ', lines: [{ item: 'S0002', qty: 1 }] }));
  await step('S พนักงานยกเลิกใบ', () => api.cancelPO(sPO, ''));
  await login('c');
  await step('C คนดูเบิก', () => api.post('out', TODAY, [{ item: 'S0002', qty: 1 }], 'ซี', '', ''));
  await step('C คนดูรับตามใบ', () => api.receivePO(sPO, TODAY, [{ item: 'S0002', qty: 1 }], '', ''));
  // 🔗 ผูกรับเข้าเดิม (ไม่ได้ผูกใบ) กับใบสั่ง: หัวหน้าเท่านั้น · สต๊อกไม่เปลี่ยน · ตัดค้างรับ · ร้าน / เลขใบ / ราคา ตามใบ
  const todayMv = async () => (await api.load(TODAY, TODAY)).moves;
  const loose = (await todayMv()).find((m) => m.kind === 'in' && m.po == null && m.by === 'เอส').id;   // พนักงานรับ S0002 +2 ไม่ผูกใบ
  const lk = (r) => [r.moves.map((m) => [m.item, m.kind, m.qty, m.who, m.doc === r.po.no, m.note, m.po === r.po.id, m.by]), r.items, r.po.status, r.po.lines.map((l) => [l.item, l.got])];
  await login('s');
  await step('S พนักงานผูกใบ', () => api.linkPO(loose, sPO));
  await login('b');
  await step('B หัวหน้ากะผูกใบ', () => api.linkPO(loose, sPO));
  await login('a');
  await step('A ผูกใบไม่มีจริง', () => api.linkPO(loose, 99999));
  await step('A ผูกแถวไม่มีจริง', () => api.linkPO(99999, sPO));
  await step('A ผูกแถวเบิก', async () => api.linkPO((await todayMv()).find((m) => m.kind === 'out').id, sPO));
  await step('A ผูกใบ', async () => lk(await api.linkPO(loose, sPO)));
  await step('A ผูกซ้ำ', () => api.linkPO(loose, sPO));
  const big = (await api.post('in', TODAY, [{ item: 'S0002', qty: 5 }], 'ร้านสมมติ', '', 'ล็อตใหญ่')).moves[0].id;
  await step('A ผูกเกินค้าง', () => api.linkPO(big, sPO));
  const other = (await api.post('in', TODAY, [{ item: 'S0004', qty: 1 }], '', '', '')).moves[0].id;
  await step('A ผูกของที่ไม่อยู่ในใบ', () => api.linkPO(other, sPO));
  const early = (await api.post('in', D(-1), [{ item: 'S0002', qty: 1 }], '', 'DOC-1', 'มีหมายเหตุ')).moves[0].id;
  await step('A ผูกรับก่อนวันสั่ง', () => api.linkPO(early, sPO));
  const late = (await api.savePO({ sup: 'ร้านสอง', day: D(-1), lines: [{ item: 'S0002', qty: 3, price: 12.5 }] })).id;
  await step('A ผูกเก็บเลขเอกสารเดิม ต่อหมายเหตุ', async () => lk(await api.linkPO(early, late)));
  await step('A กลับแถวที่ผูกแล้ว คืนค้างรับ', async () => { await api.undo(loose, 'ลองกลับ'); const p = (await api.load(TODAY, TODAY)).po.find((x) => x.id === sPO); return [p.status, p.lines[0].got]; });
  await api.undo(big, 'ลองกลับ');
  await step('A ผูกแถวที่กลับแล้ว', () => api.linkPO(big, sPO));
  await api.cancelPO(late, 'ลอง');
  await step('A ผูกใบยกเลิก', () => api.linkPO(other, late));
  return out;
}

let real, demo, pgs;
beforeAll(async () => {
  pgs = await pgSide();
  real = await story(pgs);
  demo = await story(await demoSide());
}, 120000);

describe('คลังของใช้ — โหมดซ้อมเท่ากับ SQL จริงทุกขั้น', () => {
  it('เรื่องเดียวกัน ผลเดียวกัน', () => {
    expect(demo.length).toBe(real.length);
    for (let i = 0; i < real.length; i++) expect([i, ...demo[i]]).toEqual([i, ...real[i]]);
  });

  it('จุดสำคัญของเรื่อง (กันสองฝั่งผิดเหมือนกัน)', () => {
    const at = (l) => { const r = real.find((x) => x[0] === l); if (!r) throw new Error('ไม่มีขั้น ' + l); return r[1]; };
    const yymm = TODAY.slice(2, 4) + TODAY.slice(5, 7);
    expect(at('X ไม่อยู่ในทีม บันทึก')).toBe('ERR ไม่มีสิทธิ์บันทึก');
    expect(at('X ไม่อยู่ในทีม อ่าน')).toBe('ERR ยังไม่ได้อยู่ในทีม');
    expect(at('C คนดู บันทึกของ')).toBe('ERR ไม่มีสิทธิ์บันทึก');
    expect(at('B หัวหน้ากะ แก้รายการของ')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A ชื่อซ้ำในชุด (ไม่บันทึกสักตัว)')).toBe('ERR ชื่อ "ซ้ำ สมมติ" มีอยู่แล้ว');
    const add = at('A เพิ่มของ 3 รายการ');
    expect(add.items.map((i) => [i.id, i.name, i.unit, i.qty, i.price, i.sort])).toEqual([
      ['S0001', 'กล่อง A สมมติ', 'กล่อง', 50, 12.5, 0], ['S0002', 'เทปใส สมมติ', 'ม้วน', 0, 35, 1], ['S0003', 'ถุงมือ สมมติ', 'คู่', 3.5, 8.26, 2]]);
    expect(add.moves.map((m) => [m.id, m.item, m.kind, m.qty, m.note, m.batch, m.day])).toEqual([
      [1, 'S0001', 'adj', 50, 'ยอดตั้งต้น', 1, TODAY], [2, 'S0003', 'adj', 3.5, 'ยอดตั้งต้น', 1, TODAY]]);
    expect(at('A แก้บางช่อง').items[0]).toMatchObject({ id: 'S0002', name: 'เทปใส สมมติ', place: 'ชั้น 2', unit: 'ชิ้น', cat: 'เทป', price: 35 });
    expect(at('A ใช้ต่อ 100 ออเดอร์').items.map((i) => [i.id, i.per100])).toEqual([['S0001', 2.51], ['S0002', 0]]);
    expect(at('A ใช้ต่อ 100 ติดลบ')).toBe('ERR ใช้ต่อ 100 ออเดอร์ไม่ถูกต้อง: กล่อง A สมมติ');
    expect(at('A ใช้ต่อ 100 เป็นข้อความ')).toBe('ERR ใช้ต่อ 100 ออเดอร์ไม่ถูกต้อง: กล่อง A สมมติ');
    expect(at('A ใช้ต่อ 100 เกิน')).toBe('ERR ใช้ต่อ 100 ออเดอร์ไม่ถูกต้อง: กล่อง A สมมติ');
    expect(at('A แก้ช่องอื่น ใช้ต่อ 100 อยู่เดิม').items[0]).toMatchObject({ id: 'S0001', note: 'สมมติ', per100: 2.51 });
    expect(at('A ล้างใช้ต่อ 100').items.map((i) => [i.id, i.per100])).toEqual([['S0002', null], ['S0003', null]]);
    expect(add.items.map((i) => [i.per0, i.per0_day])).toEqual([[null, null], [null, null], [12.35, TODAY]]);   // ของใหม่ใส่ตั้งต้นมาเลย
    expect(at('A ตั้งต้น').items.map((i) => [i.id, i.per0, i.per0_day])).toEqual([['S0001', 77.46, TODAY], ['S0002', null, null], ['S0003', null, null]]);
    ['A ตั้งต้นติดลบ', 'A ตั้งต้นเป็นข้อความ', 'A ตั้งต้นเกิน'].forEach((k) => expect(at(k), k).toBe('ERR ใช้/วัน ตั้งต้นไม่ถูกต้อง: กล่อง A สมมติ'));
    expect(at('A แก้ช่องอื่น ตั้งต้นอยู่เดิม').items[0]).toMatchObject({ per0: 77.46, per0_day: TODAY });
    expect(at('A ล้างตั้งต้น').items.map((i) => [i.id, i.per0, i.per0_day])).toEqual([['S0001', null, null], ['S0002', null, null]]);
    expect(at('B ลงล่วงหน้า')).toBe('ERR ลงวันที่ล่วงหน้าไม่ได้');
    expect(at('B ย้อนหลังเกิน')).toBe('ERR ลงย้อนหลังได้ไม่เกิน 62 วัน');
    expect(at('B วันที่ผิด')).toBe('ERR วันที่ไม่ถูกต้อง: 2026-02-30');
    expect(at('B เบิกเกิน')).toBe('ERR ของไม่พอ: กล่อง A สมมติ เหลือ 50 กล่อง');
    expect(at('B บรรทัดซ้ำ')).toBe('ERR กล่อง A สมมติ ซ้ำในใบเดียวกัน');
    const out2 = at('B เบิก 2 บรรทัด');
    expect(out2.items).toEqual([{ id: 'S0001', qty: 38 }, { id: 'S0003', qty: 2.25 }]);
    expect(out2.moves.map((m) => [m.id, m.kind, m.qty, m.who, m.doc, m.note, m.batch, m.day])).toEqual([
      [3, 'out', -12, 'สมมติ หนึ่ง', 'REQ-1', 'ใช้แพ็ค', 3, D(-3)], [4, 'out', -1.25, 'สมมติ หนึ่ง', 'REQ-1', 'แพ็คด่วน', 3, D(-3)]]);
    expect(at('B นับ (ต่างแค่บรรทัดเดียว)').moves.map((m) => [m.id, m.item, m.kind, m.qty])).toEqual([[7, 'S0001', 'adj', -1]]);
    expect(at('B นับตรงหมด')).toEqual({ batch: null, moves: [], items: [] });
    expect(at('B กลับรายการ')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('A กลับรายการเบิก').moves[0]).toMatchObject({ id: 8, kind: 'undo', qty: 12, undo: 3, day: D(-3), note: 'ลงผิด', by: 'หัวหน้า ก' });
    expect(at('A กลับซ้ำ')).toBe('ERR รายการนี้กลับรายการไปแล้ว');
    expect(at('A กลับแถวกลับ')).toBe('ERR รายการนี้เป็นการกลับรายการอยู่แล้ว');
    expect(at('A กลับรับเข้าแล้วติดลบ')).toBe('ERR กลับรายการไม่ได้ — เทปใส สมมติ จะติดลบ (เหลือ 4 ชิ้น)');
    expect(at('A เลิกใช้ของที่ยังเหลือ')).toBe('ERR ถุงมือ สมมติ ยังมีของ 2.25 คู่ — เบิกออกหรือนับให้เหลือ 0 ก่อนเลิกใช้');
    expect(at('A ชื่อเดิมใช้ซ้ำได้หลังเลิกใช้').items[0]).toMatchObject({ id: 'S0004', name: 'ถุงมือ สมมติ', active: true });
    expect(at('B เบิกของที่เลิกใช้')).toBe('ERR ถุงมือ สมมติ เลิกใช้แล้ว');
    const po = at('A ใบสั่ง 2 บรรทัด');
    expect(po).toMatchObject({ id: 1, no: `PO-${yymm}-01`, status: 'open', due: D(7), closed: null,
      lines: [{ item: 'S0001', qty: 100, price: 12.5, got: 0 }, { item: 'S0002', qty: 48, price: 34, got: 0 }] });
    expect(at('A เลขใบซ้ำ (ตัวเล็ก)')).toBe(`ERR เลขใบสั่ง po-${yymm}-01 มีอยู่แล้ว`);
    expect(at('A ใบที่สอง เลขถัดไป').no).toBe(`PO-${yymm}-02`);
    const r1 = at('B รับบางส่วน');
    expect(r1.moves[0]).toMatchObject({ kind: 'in', qty: 60, who: 'ร้านสมมติ', doc: `PO-${yymm}-01`, po: 1 });
    expect(r1.po.status).toBe('part');
    expect(at('B รับเกิน')).toBe('ERR รับเกินใบสั่ง: กล่อง A สมมติ ค้างรับ 40 กล่อง');
    expect(at('B รับของนอกใบ')).toBe('ERR ถุงมือ สมมติ ไม่อยู่ในใบสั่งนี้');
    expect(at('A แก้ใบ สั่งน้อยกว่าที่รับ')).toBe('ERR กล่อง A สมมติ รับแล้ว 60 กล่อง สั่งน้อยกว่านี้ไม่ได้');
    expect(at('A แก้ใบ ลบบรรทัดที่รับแล้ว')).toBe('ERR กล่อง A สมมติ รับแล้ว ลบออกจากใบไม่ได้');
    const r2 = at('B รับที่เหลือครบ');
    expect(r2.po).toMatchObject({ status: 'done', closed: 'T' });
    expect(r2.moves.map((m) => [m.id, m.doc, m.note])).toEqual([[12, 'DO-77', ''], [13, 'DO-77', 'ครบ']]);
    expect(at('B รับใบที่ครบแล้ว')).toBe('ERR ใบนี้รับครบแล้ว');
    expect(at('A กลับรายการรับตามใบ').moves[0]).toMatchObject({ kind: 'undo', qty: -48, po: 1, undo: 13 });
    expect(at('A แบ่งงวด รวมไม่เท่า')).toBe('ERR งวดส่งของ กล่อง A สมมติ รวม 90 ไม่เท่าจำนวนสั่ง 100');
    expect(at('A แบ่งงวด วันซ้ำ')).toBe('ERR กล่อง A สมมติ มีงวดส่งวันเดียวกันซ้ำ');
    expect(at('A แบ่งงวด ก่อนวันสั่ง')).toBe('ERR งวดส่งของ กล่อง A สมมติ ต้องไม่ก่อนวันสั่ง');
    expect(at('A แบ่งงวด ไม่ใส่วัน')).toBe('ERR งวดส่งของ กล่อง A สมมติ ใส่วันที่ด้วย');
    expect(at('A แบ่งงวด จำนวน 0')).toBe('ERR จำนวนงวดส่งของ กล่อง A สมมติ ไม่ถูกต้อง');
    expect(at('A แบ่งงวด เกิน 12')).toBe('ERR กล่อง A สมมติ แบ่งส่งได้ไม่เกิน 12 งวด');
    expect(at('A แบ่งงวด วันผิดรูป')).toBe('ERR วันที่ไม่ถูกต้อง: 2026-02-30');
    expect(at('A ใบทั้งเดือน แบ่งงวด')).toMatchObject({ id: 3, status: 'open', day: TODAY, due: D(14), note: 'ทั้งเดือน', lines: [
      { item: 'S0001', qty: 100.5, got: 0, plan: [{ due: D(7), qty: 70.5 }, { due: D(14), qty: 30 }] },
      { item: 'S0002', qty: 20, price: 30, got: 0, plan: [{ due: D(7), qty: 20 }] },
      { item: 'S0004', qty: 5, got: 0 },
    ] });
    expect(at('A ใบทั้งเดือน แบ่งงวด').lines[2].plan).toBe(undefined);
    expect(at('B รับงวดแรก (งวดยังอยู่)').po).toMatchObject({ status: 'part', lines: [{ item: 'S0001', got: 70.5, plan: [{ due: D(7), qty: 70.5 }, { due: D(14), qty: 30 }] }, {}, {}] });
    expect(at('A ใบแบ่งงวด งวดแรกเลยแล้ว')).toMatchObject({ id: 4, due: D(5), status: 'open' });
    expect(at('A สรุป ใบเลยงวด')).toMatchObject({ po: 3, po_late: 1 });   // ใบ 2 ไม่มีกำหนด · ใบ 3 งวดยังไม่ถึง · ใบ 4 งวดแรกเลยแล้ว (กำหนดใบยังไม่ถึง)
    expect(at('A ย้ายที่ขาด จดไว้').lines[0]).toEqual({ item: 'S0002', qty: 20, price: 34, got: 0, plan: [{ due: D(5), qty: 20 }], short: [{ due: D(-3), qty: 10 }] });
    expect(at('A แก้ใบที่จดขาด ไม่ส่ง short = เก็บเดิม').lines[0].short).toEqual([{ due: D(-3), qty: 10 }]);
    ['A จดขาด วันว่าง', 'A จดขาด ไม่ใช่รายการ', 'A จดขาด จำนวน 0', 'A จดขาด ไม่ใช่ก้อน'].forEach((k) => expect(at(k)).toBe('ERR ข้อมูลไม่ถูกต้อง'));
    expect(at('A ล้างที่จดขาด').lines[0].short).toBe(undefined);
    const ed = at('A แก้ใบแบ่งงวด ย้ายงวด');
    expect([ed.due, ed.lines[0].plan, ed.lines[0].got, ed.lines[1].plan]).toEqual([D(21), [{ due: D(7), qty: 70.5 }, { due: D(21), qty: 30 }], 70.5, undefined]);
    expect(at('A ยกเลิกใบ')).toMatchObject({ status: 'cancel', note: 'ยกเลิก: ร้านส่งไม่ได้ · แก้จำนวน',
      lines: [{ item: 'S0001', qty: 80, got: 80 }, { item: 'S0002', qty: 48, got: 0 }] });
    expect(at('A แก้ใบที่ยกเลิก')).toBe('ERR ใบนี้ปิดแล้ว แก้ไม่ได้');
    expect(at('A เพิ่มอุปกรณ์ 3 เครื่อง').equip.map((e) => [e.id, e.type, e.status, e.bought])).toEqual([
      ['PDA-001', 'PDA', 'ok', '2026-01-15'], ['PDA-002', 'PDA', 'ok', null], ['PRT-010', 'PRT', 'ok', null]]);
    expect(at('A S/N ซ้ำ')).toBe('ERR S/N SN-AAA001 ซ้ำกับ PDA-001');
    expect(at('A รหัสใช้ไม่ได้')).toBe('ERR รหัสอุปกรณ์ -X ใช้ไม่ได้ — ใช้อักษรอังกฤษ ตัวเลข - _');
    expect(at('A วันซื้อผิด')).toBe('ERR วันที่ไม่ถูกต้อง: 2026-13-01');
    expect(at('B ยืม')).toMatchObject({ id: 'PDA-001', status: 'use', holder: 'สมมติ สอง', due: D(-1), out_day: D(-2) });
    expect(at('B ยืมซ้ำ')).toBe('ERR PDA-001 ไม่ว่าง (ยืมอยู่)');
    expect(at('สรุประหว่างยืม')).toMatchObject({ late: 1, eq: 3, eq_ok: 2 });
    expect(at('B คืนเสีย')).toMatchObject({ status: 'wait', holder: '', due: null });
    expect(at('B ซ่อมเสร็จ')).toMatchObject({ status: 'ok' });
    expect(at('B ตรวจรอบ').equip.map((e) => [e.id, e.status, e.checked, e.check_ok])).toEqual([
      ['PDA-001', 'ok', TODAY, true], ['PDA-002', 'wait', TODAY, false], ['PRT-010', 'ok', TODAY, true]]);
    expect(at('B ตรวจซ้ำเครื่อง')).toBe('ERR PDA-001 ซ้ำ');
    expect(at('B ตรวจไม่เลือก')).toBe('ERR เลือก ผ่าน / ไม่ผ่าน ของ PRT-010');
    expect(at('B เปลี่ยนสถานะ')).toBe('ERR เฉพาะหัวหน้า');
    expect(at('B ยืมเครื่องหาย')).toBe('ERR PRT-010 ไม่ว่าง (หาย)');
    expect(at('B แจ้งซ่อมเครื่องปลดระวาง')).toBe('ERR PRT-010 ปลดระวางแล้ว');
    expect(at('B อุปกรณ์ที่ไม่มี')).toBe('ERR ไม่พบอุปกรณ์ XYZ-1');

    const L = at('C อ่าน 30 วัน');
    expect(L).toMatchObject({ today: TODAY, from: D(-30), to: TODAY, role: 'viewer', name: 'ซี' });
    expect(L.items.map((i) => [i.id, i.qty, i.active])).toEqual([['S0001', 201.5, true], ['S0002', 4, true], ['S0003', 0, false], ['S0004', 0, true]]);
    expect(L.open).toEqual({ S0001: 0, S0002: 0, S0003: 0, S0004: 0 });
    expect(L.moves.map((m) => m.id)).toEqual([3, 4, 8, 5, 1, 2, 6, 7, 9, 10, 11, 12, 13, 14, 15]);
    expect(L.po.map((p) => [p.no, p.status])).toEqual([[`PO-${yymm}-01`, 'cancel'], [`PO-${yymm}-02`, 'open'], [`PO-${yymm}-03`, 'cancel'], [at('A ใบแบ่งงวด งวดแรกเลยแล้ว').no, 'cancel']]);
    expect(L.elog.map((l) => [l.equip, l.kind, l.st])).toEqual([
      ['PDA-001', 'add', 'ok'], ['PDA-002', 'add', 'ok'], ['PRT-010', 'add', 'ok'], ['PDA-002', 'edit', 'ok'],
      ['PDA-001', 'borrow', 'use'], ['PDA-001', 'return', 'wait'], ['PDA-001', 'fix', 'fix'], ['PDA-001', 'fix', 'ok'],
      ['PDA-001', 'check', 'ok'], ['PDA-002', 'check', 'wait'], ['PRT-010', 'check', 'ok'], ['PRT-010', 'status', 'lost'], ['PRT-010', 'status', 'off']]);
    expect(L.elog[3].info).toEqual({ f: ['note', 'place'] });
    expect(L.elog[5]).toMatchObject({ who: 'สมมติ สอง', note: 'จอแตก', info: { cond: 'bad', late: true } });
    expect(L.elog[6].info).toEqual({ step: 'send', shop: 'ร้านซ่อมสมมติ' });
    expect(L.elog[7].info).toEqual({ step: 'done', cost: 450.5 });
    expect(at('C สรุป')).toEqual({ items: 3, out: 1, low: 1, eq: 2, eq_ok: 1, late: 0, fix: 1, po: 1, po_late: 0 });
    // ยอดตั้งต้นลงวันนี้ แต่เบิกย้อนหลังไป 3 วัน — ยอดยกมาตามวันจึงติดลบได้ (ยอดตอนนี้ไม่ติดลบ)
    expect(at('C อ่านแค่ 2 วัน (ยอดยกมา)')).toEqual({ open: { S0001: 2, S0002: 0, S0003: -1.25, S0004: 0 }, moves: [1, 2, 6, 7, 9, 10, 11, 12, 13, 14, 15] });
    expect(at('B ดึงก้อนสำรอง')).toBe('ERR เฉพาะหัวหน้า');
    const months = (pre, ds) => [...new Set(ds.map((d) => pre + d.slice(0, 7)))];
    expect(at('A ก้อนสำรอง').map((r) => r.k)).toEqual([...months('store/elog/', [D(-2), TODAY]), 'store/equip', 'store/items',
      ...months('store/moves/', [D(-3), D(-2), TODAY]), 'store/po'].sort());
    expect(at('A กู้จากไฟล์ที่ไม่มีคลัง')).toBe('ERR ไฟล์นี้ไม่มีข้อมูลคลังของใช้');
    expect(at('A กู้จากไฟล์')).toEqual({ items: 4, po: 4, equip: 3, moves: 15, elog: 13 });
    expect(at('หลังกู้ข้อมูลเท่าเดิม')).toBe(true);
    const Q = at('ยอดก่อนนับตัดเบิก');
    expect(at('B นับตัดเบิก ไม่มีชื่อ')).toBe('ERR ใส่ชื่อคนนับ');
    expect(at('B นับตัดเบิก ติดลบ')).toBe('ERR จำนวนของ กล่อง A สมมติ ไม่ถูกต้อง');
    expect(at('B นับตัดเบิก').moves.map((m) => [m.item, m.kind, m.qty, m.cnt, m.who, m.note, m.day])).toEqual([
      ['S0001', 'out', -2, Q.S0001 - 2, 'บี', 'นับประจำสัปดาห์', D(-1)],
      ['S0002', 'adj', 0, Q.S0002, 'บี', 'นับประจำสัปดาห์', D(-1)],
      ['S0004', 'adj', 1.5, Q.S0004 + 1.5, 'บี', 'นับประจำสัปดาห์', D(-1)],
    ]);
    expect(at('B นับตัดเบิก').items).toEqual([{ id: 'S0001', qty: Q.S0001 - 2 }, { id: 'S0002', qty: Q.S0002 }, { id: 'S0004', qty: Q.S0004 + 1.5 }]);
    expect(at('A กลับรายการนับตรง (ยกเลิกรอบนับ)').moves[0]).toMatchObject({ kind: 'undo', qty: 0, cnt: Q.S0002, note: 'นับผิดวัน' });
    expect(at('A กลับรายการที่ตัดเบิก').items).toEqual([{ id: 'S0001', qty: Q.S0001 }]);
    expect(at('C อ่านแถวนับตัดเบิก').map((r) => r.slice(0, 4))).toEqual([
      ['S0001', 'out', -2, Q.S0001 - 2], ['S0002', 'adj', 0, Q.S0002], ['S0004', 'adj', 1.5, Q.S0004 + 1.5],
      ['S0002', 'undo', 0, Q.S0002], ['S0001', 'undo', 2, Q.S0001 - 2],
    ]);
    expect(at('C ตั้งจุดสั่ง')).toMatch(/^ERR /);
    // พนักงาน: เบิก / คืน ในชื่อตัวเอง · รับเข้าเก็บชื่อร้านตามที่ใส่ · ผู้บันทึก = ชื่อบัญชี
    expect(at('S พนักงานเบิก ใส่ชื่อคนอื่น')).toEqual([['S0002', 'out', -1, 'เอส', 'เอส', null]]);
    expect(at('S พนักงานเบิก ไม่ใส่ชื่อ')).toEqual([['S0002', 'out', -1, 'เอส', 'เอส', null]]);
    expect(at('S พนักงานคืน')).toEqual([['S0002', 'ret', 1, 'เอส', 'เอส', null]]);
    expect(at('S พนักงานรับเข้า')).toEqual([['S0002', 'in', 2, 'ร้านสมมติ', 'เอส', null]]);
    expect(at('S พนักงานรับตามใบ')).toEqual([[['S0002', 'in', 2, 'ร้านสมมติ', 'เอส', 'PO']], 'part', 2]);
    // 🔗 ผูกใบ: สต๊อกไม่เปลี่ยน (S0002 คงเดิม) · ค้างรับในใบลด · ร้านตามใบ · หมายเหตุบอกใครผูก
    const linked = at('A ผูกใบ');
    expect(linked[0]).toEqual([['S0002', 'in', 2, 'ร้านสมมติ', true, 'ผูกใบ ' + linked[0][0][5].split(' ')[1] + ' โดย หัวหน้า ก', true, 'เอส']]);
    expect(linked[2]).toBe('part');
    expect(linked[3]).toEqual([['S0002', 4]]);
    expect(at('A ผูกเก็บเลขเอกสารเดิม ต่อหมายเหตุ')[0][0].slice(0, 6)).toEqual(['S0002', 'in', 1, 'ร้านสอง', false, expect.stringMatching(/^ผูกใบ .+ โดย หัวหน้า ก · มีหมายเหตุ$/)]);
    expect(at('A กลับแถวที่ผูกแล้ว คืนค้างรับ')).toEqual(['part', 2]);
    for (const [k, re] of [['S พนักงานผูกใบ', /^ERR ไม่มีสิทธิ์บันทึก/], ['B หัวหน้ากะผูกใบ', /^ERR เฉพาะหัวหน้า/], ['A ผูกใบไม่มีจริง', /^ERR ไม่พบใบสั่งซื้อนี้/],
      ['A ผูกแถวไม่มีจริง', /^ERR ไม่พบรายการนี้/], ['A ผูกแถวเบิก', /^ERR ผูกใบสั่งได้เฉพาะรายการรับเข้า/], ['A ผูกซ้ำ', /^ERR รายการนี้ผูกใบสั่งอยู่แล้ว/],
      ['A ผูกเกินค้าง', /^ERR รับเกินใบสั่ง: .+ ค้างรับ 1 /], ['A ผูกของที่ไม่อยู่ในใบ', /^ERR .+ ไม่อยู่ในใบสั่งนี้/], ['A ผูกรับก่อนวันสั่ง', /^ERR รับเข้าก่อนวันสั่งของใบนี้/],
      ['A ผูกแถวที่กลับแล้ว', /^ERR รายการนี้กลับรายการไปแล้ว/], ['A ผูกใบยกเลิก', /^ERR ใบนี้ยกเลิกแล้ว/]]) {
      expect([k, at(k)]).toEqual([k, expect.stringMatching(re)]);
    }
    for (const k of ['S พนักงานนับ', 'S พนักงานนับตัดเบิก', 'S พนักงานกลับรายการ', 'S พนักงานแก้ของ', 'S พนักงานสร้างใบสั่ง', 'S พนักงานยกเลิกใบ', 'C คนดูเบิก', 'C คนดูรับตามใบ']) {
      expect([k, at(k)]).toEqual([k, expect.stringMatching(/^ERR (ไม่มีสิทธิ์บันทึก|เฉพาะหัวหน้า)/)]);
    }
    expect(at('A ตั้งจุดสั่งจากค่าแนะนำ')).toEqual([['S0001', 'กล่อง A สมมติ', 'กล่อง', 26, 12.5, 5], ['S0002', 'เทปใส สมมติ', 'ชิ้น', 5, 34, 7]]);
  });
});

describe('คลังของใช้ — กันคนนอก / กันเขียนตรง (SQL จริง)', () => {
  it('คนนอกเรียกฟังก์ชัน store_* ไม่ได้สักตัว · ตัวช่วยภายในไม่มีใครเรียกตรงได้', async () => {
    const { pg } = pgs;
    await pg.as('owner');
    const rows = await pg.q(`select p.proname f, has_function_privilege('anon', p.oid, 'execute') anon,
      has_function_privilege('authenticated', p.oid, 'execute') auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'store\\_%' order by 1`);
    expect(rows.filter((r) => r.anon)).toEqual([]);
    expect(rows.filter((r) => !r.auth).map((r) => r.f)).toEqual(['store_date', 'store_day', 'store_eq_do', 'store_num', 'store_po_fix',
      'store_po_late', 'store_rows', 'store_st', 'store_str', 'store_today', 'store_txt', 'store_who', 'store_who_mv']);
  });

  it('เขียนตารางตรง ๆ ไม่ได้แม้เป็นหัวหน้า · คนนอกทีมอ่านไม่ได้ · คนไม่ล็อกอินไม่เห็นตาราง', async () => {
    const { pg } = pgs;
    await pg.as(U(1));
    expect(await pg.err("update public.store_items set qty = 999 where id = 'S0001'")).toMatch(/permission denied/);
    expect(await pg.err("insert into public.store_moves (id, day, item, kind, qty, batch) values (999, current_date, 'S0001', 'in', 1, 999)")).toMatch(/permission denied/);
    expect(await pg.err('delete from public.store_equip')).toMatch(/permission denied/);
    expect((await pg.q('select count(*)::int n from public.store_items'))[0].n).toBe(4);
    await pg.as(U(4));
    expect(await pg.q('select * from public.store_items')).toEqual([]);
    expect(await pg.q('select * from public.store_moves')).toEqual([]);
    await pg.as('anon');
    expect(await pg.err('select * from public.store_items')).toMatch(/permission denied/);
    expect(await pg.err('select public.store_summary()')).toMatch(/permission denied/);
  });

  it('สคริปต์สำรอง Drive (team_backup) ได้ก้อนของคลังด้วย เรียงชื่อก้อน', async () => {
    const { pg } = pgs;
    await pg.as(U(1));
    const CODE = 'Abcd2345Efgh6789Jkmn2345Pqrs6789';
    await pg.q('select public.team_set_share($1, $2)', ['backup', CODE]);
    await pg.as('anon');
    const b = (await pg.q('select public.team_backup($1) r', [CODE]))[0].r;
    const ks = b.rows.map((r) => r.k);
    expect(ks).toContain('store/items');
    expect(ks).toEqual([...ks].sort());
    expect(b.rows.find((r) => r.k === 'store/items').v.map((i) => i.id)).toEqual(['S0001', 'S0002', 'S0003', 'S0004']);
    expect(JSON.stringify(b)).not.toMatch(/"uid"/);
  });
});
