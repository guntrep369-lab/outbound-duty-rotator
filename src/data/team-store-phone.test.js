/**
 * public/team/store/store-phone.js — คลังของใช้บนมือถือ: แถวแบบเดียวกันทุกหน้า · ของที่ต้องทำขึ้นก่อน · สิทธิ์เท่าเดิม · จอคอมไม่เปลี่ยน
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/store/store.js');
await import('../../public/team/store/store-phone.js');
const TS = globalThis.TeamStore, html = read('team/store/index.html');
const T = '2026-12-24';

const ITEMS = {
  S1: { id: 'S1', name: 'กล่องสมมติ', size: '20×30', unit: 'ใบ', cat: 'กล่อง', qty: 60, min_qty: 100, price: 6 },
  S2: { id: 'S2', name: 'เทปสมมติ <b>', size: '', unit: 'ม้วน', cat: '', qty: 0, min_qty: 24, price: 28 },
  S3: { id: 'S3', name: 'ฟิล์มสมมติ', size: '', unit: 'ม้วน', cat: '', qty: 66, min_qty: 5, price: 90 },
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** ผู้ใช้จำลอง: head สั่งของได้ · lead รับของ / ยืมคืนได้ · staff ดูอย่างเดียว */
const phone = (role, open = {}) => globalThis.StorePhone({
  esc, f: TS.fmt, tag: (k, t) => `<span class="tag ${k}">${t}</span>`, pic: (n, k) => (k ? `<img alt="${k}">` : ''), item: (id) => ITEMS[id],
  today: () => T, hhmm: () => '08:15', isHead: () => role === 'head', canMove: () => role !== 'view',
  quickAct: (e, pri) => (role === 'staff' ? '' : `<button class="btn ${pri ? 'pri' : 'sm'}" data-act="${e.status}" data-id="${e.id}">x</button>`),
  poDActs: () => '', eqOf: () => null,
  ST_TAG: { out: ['bad', 'หมด'], low: ['warn', 'ใกล้หมด'], order: ['warn', 'ควรสั่ง'], wait: ['info', 'กำลังมา'], ok: ['ok', 'พอ'] },
  EQ_TAG: { ok: 'ok', use: 'info', wait: 'warn', fix: 'warn', lost: 'bad', off: 'mute' }, PO_TAG: { open: ['info', 'รอของ'], part: ['warn', 'มาบางส่วน'], done: ['ok', 'ครบแล้ว'], cancel: ['mute', 'ยกเลิก'] },
  open: (k, id) => !!open[id], itemDetail: (i) => `<p>รายละเอียด ${i.id}</p>`,
});
const row = (id, status, o = {}) => ({ id, item: ITEMS[id], status, qty: ITEMS[id].qty, book: ITEMS[id].qty, per: 0, left: null, onOrder: 0, suggest: 0, ...o });
const PO = (id, o) => ({ id, no: 'PO-' + id, sup: 'ร้านสมมติ ' + id, status: 'open', day: '2026-12-15', due: '', by: 'บอย', note: '', lines: [{ item: 'S1', qty: 100, got: 0, price: 6 }], ...o });
const attrs = (h, a) => [...h.matchAll(new RegExp(a + '="([^"]*)"', 'g'))].map((m) => m[1]);

describe('ตัวคิดของหน้ามือถือ (store.js)', () => {
  it('urgent: หมด → ใกล้หมด → ควรสั่ง → กำลังมา → พอ · กลุ่มเดียวกันลำดับเดิม · ไม่แก้ลิสต์เดิม', () => {
    const list = ['ok', 'wait', 'out', 'order', 'ok', 'low', 'out'].map((status, k) => ({ status, k }));
    expect(TS.urgent(list).map((r) => r.k)).toEqual([2, 6, 5, 3, 1, 0, 4]);
    expect(list.map((r) => r.k)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(TS.urgent(null)).toEqual([]);
  });
  it('dueIn: วันที่ใกล้ที่สุดของใบที่ยังรับไม่ครบ · ใบเสร็จ / ยกเลิก / รับครบแล้วไม่นับ · ใบไม่ใส่วันไม่ทับใบที่มีวัน', () => {
    const l = (item, o) => ({ item, qty: 10, got: 0, price: 1, ...o });
    expect(TS.dueIn([
      PO(1, { due: '2026-12-29', lines: [l('S1'), l('S2')] }), PO(2, { due: '2026-12-26', lines: [l('S1')] }), PO(3, { due: '', lines: [l('S1'), l('S3')] }),
      PO(4, { due: '2026-12-01', status: 'done', lines: [l('S1')] }), PO(5, { due: '2026-12-01', status: 'cancel', lines: [l('S2')] }), PO(6, { due: '2026-12-02', status: 'part', lines: [l('S2', { got: 10 })] }),
    ], T)).toEqual({ S1: '2026-12-26', S2: '2026-12-29', S3: '' });
    // แบ่งงวด = งวดที่ยังมาไม่ครบ ไม่ใช่วันท้ายใบ
    expect(TS.dueIn([PO(7, { due: '2027-01-25', lines: [l('S1', { got: 4, plan: [{ due: '2026-12-20', qty: 4 }, { due: '2026-12-28', qty: 6 }] })] })], T)).toEqual({ S1: '2026-12-28' });
  });
  it('stepQty: ก้าวใหญ่ขึ้นตามจำนวน ลงตัวเสมอ · กดขึ้นแล้วลงไม่ติดลบ', () => {
    expect([0, 18, 19, 20, 62, 95, 480, 500, 1230, 2000].map((v) => TS.stepQty(v, 1))).toEqual([1, 19, 20, 25, 65, 100, 490, 550, 1250, 2100]);
    expect([2100, 550, 500, 100, 65, 20, 19, 1, 0].map((v) => TS.stepQty(v, -1))).toEqual([2000, 500, 490, 95, 60, 19, 18, 0, 0]);
    expect([TS.stepQty('', 1), TS.stepQty(0.5, -1), TS.stepQty('abc', -1)]).toEqual([1, 0, 0]);
  });
});

describe('สต๊อก', () => {
  it('หมดขึ้นก่อน · 1 แถว = ปุ่มเดียวแตะเปิดรายละเอียด · ชื่อถูก escape · เปิดเฉพาะแถวที่กาง', () => {
    const h = phone('head', { S2: 1 }).stock([row('S3', 'ok', { per: 0.8, left: 80 }), row('S1', 'wait', { onOrder: 500 }), row('S2', 'out')], [PO(1, { due: '2026-12-23' })]);
    expect(attrs(h, 'data-open')).toEqual(['S2', 'S1', 'S3']);
    expect(attrs(h, 'aria-expanded')).toEqual(['true', 'false', 'false']);
    expect(h).toContain('เทปสมมติ &lt;b&gt;');
    expect((h.match(/รายละเอียด/g) || []).length).toBe(1);
    expect(h).toContain('จุดสั่ง 24');
    expect(h).toContain('ใช้วันละ 0.8 · พอเกิน 60 วัน');
  });
  it('ของกำลังมา: บอกวัน · เลยวันแล้ว = ของมาช้า สีแดง · ไม่ใส่วัน = บอกแค่จำนวน', () => {
    const one = (due) => phone('head').stock([row('S1', 'wait', { onOrder: 500 })], [PO(1, { due })]);
    expect(one('2026-12-23')).toContain('<small class="bad">ของมาช้า 1 วัน · 500 ใบ</small>');
    expect(one('2026-12-25')).toContain('<small>ของเข้าพรุ่งนี้ · 500 ใบ</small>');
    expect(one('')).toContain('<small>กำลังมา 500 ใบ</small>');
  });
  it('ของที่ยังไม่มีรูปมีช่องสัญลักษณ์ ชื่อทุกแถวตรงแนวกัน', () => {
    const h = phone('head').stock([row('S1', 'ok'), row('S3', 'ok')], []);
    expect([(h.match(/<img alt=/g) || []).length, (h.match(/class="mm-ic"/g) || []).length]).toEqual([1, 1]);
  });
});

describe('สั่งซื้อ', () => {
  const rows = [row('S1', 'order', { suggest: 300 }), row('S2', 'out', { suggest: 48 })];
  it('หัวหน้า: ติ๊ก + − จำนวน ＋ · เลขที่แก้เองไม่หาย', () => {
    const h = phone('head').plan(rows, { pick: { S1: 1 }, sug: { S1: '350' } });
    expect(attrs(h, 'data-pick')).toEqual(['S2', 'S1']);
    expect(h).toMatch(/data-sug="S1" value="350"/);
    expect(h).toMatch(/data-sug="S2" value="48"/);
    expect((h.match(/ checked/g) || []).length).toBe(1);
    expect(attrs(h, 'data-step')).toEqual(['-1', '1', '-1', '1']);
  });
  it('คนอื่น: เห็นจำนวนแนะนำ แต่ติ๊ก / แก้ไม่ได้', () => {
    const h = phone('lead').plan(rows, { pick: {}, sug: {} });
    expect(h).not.toMatch(/<input|data-step|data-pick/);
    expect(h).toContain('แนะนำสั่ง');
  });
  it('แถบล่าง: ติ๊กแล้ว = ปุ่มสร้างใบ · ยังไม่ติ๊ก = ติ๊กทั้งหมด · ไม่มีของต้องสั่ง = ไม่มีปุ่ม', () => {
    const P = phone('head');
    expect(P.foot(2, 9809, 3, 'mk')).toMatch(/<b>2 รายการ<\/b><small>ราว 9,809[^<]* บาท<\/small>.*data-pha="mk">/);
    expect(P.foot(0, 0, 3, 'mk')).toContain('data-pha="mkall">ติ๊กทั้งหมด 3<');
    expect(P.foot(0, 0, 0, 'mk')).not.toContain('<button');
  });
  it('ใบสั่ง: เลยกำหนดขึ้นก่อน ไม่ใส่วันอยู่ท้าย · ปุ่มรับของเด่นเฉพาะใบที่ช้า', () => {
    const list = phone('head').poSort([PO(1, { due: '' }), PO(2, { due: '2026-12-29' }), PO(3, { due: '2026-12-23' })], T);
    expect(list.map((p) => p.id)).toEqual([3, 2, 1]);
    const h = phone('lead').pos(list, []);
    expect([...h.matchAll(/class="(btn[^"]*)" data-po="recv" data-id="(\d)"/g)].map((m) => [m[2], m[1]])).toEqual([['3', 'btn pri'], ['2', 'btn'], ['1', 'btn']]);
    expect(h).toContain('เลยกำหนด 1 วัน · 1 รายการ');
    expect(h).toContain('ไม่ได้ใส่วันของเข้า');
  });
  it('กางใบ: แก้ / ยกเลิกมีเฉพาะหัวหน้า · ใบที่จบแล้วไม่มีปุ่มรับของ · บัญชีดูอย่างเดียวรับไม่ได้', () => {
    const p = [PO(1, { due: '2026-12-29' })], acts = (h) => attrs(h, 'data-po');
    expect(acts(phone('head', { 1: 1 }).pos(p, []))).toEqual(['recv', 'doc', 'edit', 'cancel']);
    expect(acts(phone('lead', { 1: 1 }).pos(p, []))).toEqual(['recv', 'doc']);
    expect(acts(phone('view').pos(p, []))).toEqual([]);
    expect(acts(phone('head').pos([PO(2, { status: 'done' }), PO(3, { status: 'cancel' })], []))).toEqual([]);
  });
});

describe('อุปกรณ์ · ประวัติ', () => {
  const EQ = (id, status, o) => ({ id, type: 'PDA', name: 'เครื่องสแกนสมมติ', model: '', status, place: 'ตู้ 1', holder: '', due: '', ...o });
  it('เลยกำหนดคืนขึ้นก่อน + ปุ่มเด่น · พนักงานไม่มีปุ่มยืม / คืน แต่เปิดบัตรได้', () => {
    const list = [EQ('A1', 'ok'), EQ('A2', 'use', { holder: 'มะลิ', due: '2026-12-27' }), EQ('A3', 'use', { holder: 'ก้อง', due: '2026-12-22' })];
    const h = phone('lead').equip(list);
    expect(attrs(h, 'data-card')).toEqual(['A3', 'A1', 'A2']);
    expect([...h.matchAll(/class="btn (\w+)" data-act="\w+" data-id="(\w+)"/g)].map((m) => [m[2], m[1]])).toEqual([['A3', 'pri'], ['A1', 'sm'], ['A2', 'sm']]);
    expect(h).toContain('ก้อง · เลยกำหนด 2 วัน');
    const s = phone('staff').equip(list);
    expect(s).not.toContain('data-act');
    expect(attrs(s, 'data-card').length).toBe(3);
  });
  it('ประวัติ: แบ่งตามวัน · โชว์ทีละชุด เหลือเท่าไรบอก · กลับรายการได้เฉพาะหัวหน้า และแถวที่ยังไม่ถูกกลับ', () => {
    const mv = (id, day, o) => ({ id, day, at: day + 'T01:15:00Z', item: 'S1', kind: 'out', qty: -5, who: 'ก้อง', doc: '', note: '', by: 'บอย', po: null, undo: null, batch: id, ...o });
    const list = [mv(5, T), mv(4, T), mv(3, '2026-12-23'), mv(2, '2026-12-20'), mv(1, '2026-12-20')], o = { undone: { 4: 9 }, run: { 5: 60, 4: 65, 3: 70, 2: 75, 1: 80 }, po: [] };
    const h = phone('head').moves(list, 3, o);
    expect([...h.matchAll(/<div class="mm-day">([^<]+)/g)].map((m) => m[1].split(' · ')[0])).toEqual(['วันนี้', 'เมื่อวาน']);
    expect(h).toContain('เหลืออีก 2 รายการ');
    expect(attrs(h, 'data-undo')).toEqual(['5', '3']);
    expect(phone('staff').moves(list, 9, o)).not.toMatch(/data-undo|data-link|data-pha/);
    expect(phone('head').moves([], 9, o)).toContain('ไม่มีประวัติในช่วงนี้');
  });
});

describe('ต่อเข้าหน้า store/index.html', () => {
  it('โหลดหลัง store.js · จอคอมยังใช้ตารางเดิม (เรียก PH เฉพาะ isMob / จอเล็ก)', () => {
    expect(html.indexOf('src="store.js"')).toBeGreaterThan(0);
    expect(html.indexOf('src="store-phone.js"')).toBeGreaterThan(html.indexOf('src="store.js"'));
    expect(html).toContain("if (ph) { $('e-body').innerHTML = PH.equip(list); return; }");
    expect(html).toContain('.ph-only[hidden]{display:none!important}');
  });
  it('ปุ่ม ⋯ รวมเครื่องมือของแท็บ · ปุ่มตัวจริงอยู่ในกล่อง data-tools ทุกแท็บ', () => {
    for (const id of ['s-btns', 'e-btns', 'o-tools', 'l-tools', 'mo-tools']) expect(html, id).toMatch(new RegExp(`id="${id}"[^>]*data-tools`));
    expect(html).toContain('id="st-dots"');
  });
  it('ปุ่มของมือถือ (data-pha) ไม่ชนกับปุ่มแบ่งงวดในฟอร์มใบสั่ง (data-ph)', () => {
    expect([...html.matchAll(/data-ph="(\w+)"/g)].map((m) => m[1])).toEqual(['use', 'even']);
    expect(read('team/store/store-phone.js')).not.toMatch(/data-ph[="]/);
  });
  it('#order/recv = เปิดที่รอรับ · แถวใบส่งช้าในก้อนรอคุณพามาที่นี่', () => {
    expect(html).toContain("if (tab === 'order' && p[1] === 'recv') UI.o.view = 'recv';");
    expect((read('team/team-wait.js').match(/'store\/#order\/recv'/g) || []).length).toBe(3);
  });
  it('ช่อง "สั่งภายใน" ว่างบนคอมเหมือนเดิม ขีดมีเฉพาะมือถือ', () => { expect(html).toContain("(by || (isMob() ? '—' : ''))"); });
});

describe('สรุปเดือน', () => {
  const PM = phone('head'), it0 = (id, o = {}) => ({ item: { ...ITEMS[id], active: true }, open: 0, in: 0, out: 0, ret: 0, adj: 0, close: 0, outValue: 0, ...o });
  it('รายของ: ที่ขยับขึ้นก่อน เรียงมูลค่าเบิก · ที่ไม่ขยับพับไว้ · บอกเฉพาะช่องที่มีเลข', () => {
    const h = PM.items([it0('S1', { open: 100, out: 40, outValue: 240, close: 60 }), it0('S2', { open: 5, close: 5 }), it0('S3', { open: 70, in: 6, out: 10, adj: -1, outValue: 900, close: 65 })]);
    expect(h.indexOf('ฟิล์มสมมติ')).toBeLessThan(h.indexOf('กล่องสมมติ'));
    expect(h.indexOf('เทปสมมติ')).toBeGreaterThan(h.indexOf('<details')); expect(h).toContain('ไม่ขยับเดือนนี้ 1 รายการ');
    expect(h).toContain('ยกมา 100 · เบิก 40 (240 ฿)<'); expect(h).toContain('รับ 6 · เบิก 10 (900 ฿) · ปรับ -1<'); expect(h).toContain('เทปสมมติ &lt;b&gt;');
    expect(PM.items([it0('S1')])).toContain('เดือนนี้ยังไม่มีของขยับ');
  });
  it('ค่าของใช้ต่อออเดอร์: สัปดาห์ละแถว · นับครั้งแรกยังไม่คิด · วันที่ไม่กรอกบอกไว้', () => {
    const h = PM.cost([{ lab: '1 – 6 ธ.ค.', days: 6, value: '1,480', orders: '2,390', per: '0.62', miss: 1 }, { lab: '30 พ.ย.', first: true }]);
    expect(h).toContain('ใช้ไป 1,480 ฿ ÷ 2,390 ออเดอร์ · 6 วัน · กะเช้าไม่กรอก 1 วัน'); expect(h).toContain('<b>0.62</b>');
    expect(h).toContain('ยังไม่คิด'); expect(h.match(/mm-qt/g)).toHaveLength(1);
  });
});
