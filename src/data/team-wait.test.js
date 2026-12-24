/**
 * public/team/team-wait.js — ก้อน "รอคุณ" ของหัวหน้าบนมือถือ · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
const win = {};
for (const f of ['team-wait.js', 'store/store.js']) new Function('window', read(f))(win);
const W = win.TeamWait, html = read('index.html');
const T = '2026-12-23';
const day = { open: { n: 0, old: 0, oldest: '' }, err: { unanswered: 0 } };
const see = (c) => W.build(c).rows.map((r) => [r.k, r.t, r.s, r.btn || '✓']);

describe('แถวในก้อนรอคุณ', () => {
  it('ไม่มีอะไรรอ = 0 แถว · ไม่มีข้อมูลเลยก็ไม่พัง', () => {
    expect(W.build({ t: day, head: true, requests: [], tasks: [], reqs: [], fuel: null, store: null })).toEqual({ n: 0, rows: [], more: [] });
    expect(W.build()).toEqual({ n: 0, rows: [], more: [] });
  });
  it('ครบทุกเรื่อง เรียงตามที่ต้องทำก่อน · เลขรวม = แถวที่เห็น + ที่พับไว้', () => {
    const wait = [1, 2, 3, 4].map((d) => ({ day: '2026-12-0' + d, emp: 'นายบอล', nick: 'บอล', why: 'ถึงปั๊ม 07:15 เกินเวลา', arr_why: d === 1 ? 'รอคิวเติม' : '' }));
    const r = W.build({
      t: { open: { n: 7, old: 5, oldest: '2026-12-20' }, err: { unanswered: 2 } }, head: true, requests: [{ name: 'ปลา' }],
      fuel: { nobody: false, quiet: '08:00', goes: 'ชาย', hr: '5 ชม.', wait },
      reqs: [{ id: 3, name: 'น้ำ 1 ขวด', cost: 10, nick: 'วิภา', have: 12 }],
      store: { nOut: 1, nLow: 3, nPo: 1, nEq: 1, out: ['บับเบิ้ล'], low: ['ถุงมือ'], po: [{ sup: 'ร้านกล่อง', days: 1, what: ['กล่องกลาง 600', 'กล่องใหญ่ 400'] }], eq: [{ name: 'เครื่องสแกน 1', holder: 'ก้อง', due: '2026-12-20' }] },
      tasks: [{ key: 'a', name: 'สั่งกล่อง', state: 'late', when: 'เลย 3 วัน' }, { key: 'b', name: 'สรุป KPI', state: 'soon', when: 'อีก 2 วัน' }],
    });
    expect(r.rows.map((x) => x.k)).toEqual(['join', 'fuel0', 'fuel', 'fuel', 'give', 'order', 'po', 'eq', 'open', 'err', 'hr', 'task']);
    expect(r.more).toEqual([{ t: 'รอตรวจเติมน้ำมันอีก 2', href: 'fuel/' }, { t: 'งานหัวหน้าอีก 1', href: '#tasks' }]);
    expect(r.n).toBe(12 + 2 + 1);
    const by = Object.fromEntries(r.rows.map((x) => [x.k, x]));
    expect([r.rows[2].t, r.rows[2].s, r.rows[2].do, r.rows[2].key]).toEqual(['บอล ถึงปั๊ม 07:15 เกินเวลา', '1 ธ.ค. · เหตุผล: รอคิวเติม', 'fuel', '2026-12-01|นายบอล']);
    expect(by.fuel.s).toContain('ไม่ได้ใส่เหตุผล');
    expect([by.order.t, by.order.s, by.order.btn]).toEqual(['บับเบิ้ล หมด', 'ใกล้หมดอีก 1 อย่าง', 'สั่งของ']);
    expect([by.po.t, by.po.s]).toEqual(['ร้านกล่อง ส่งช้า 1 วัน', 'กล่องกลาง 600 · กล่องใหญ่ 400']);
    expect([by.eq.t, by.eq.s]).toEqual(['เครื่องสแกน 1 ยังไม่คืน', 'ก้องยืม · ครบกำหนด 20 ธ.ค.']);
    expect([by.task.do, by.task.tone, by.task.key]).toEqual(['tick', 'bad', 'a']);
    // ทุกแถวกดแล้วไปไหนสักที่ · แถวที่กดจบในหน้านี้มี key ให้รู้ว่ารายการไหน
    r.rows.forEach((x) => { expect(x.href, x.k).toBeTruthy(); expect(x.ic, x.k).toBeTruthy(); if (x.do) expect(x.key, x.k).toBeTruthy(); });
  });
  it('งานสั่งของที่เจอใบสั่งแล้ว บอกต่อท้าย (ไปกดยืนยันในหน้างานหัวหน้า)', () => {
    const s = (o) => W.build({ tasks: [{ key: 'a', name: 'สั่งอุปกรณ์', state: 'late', when: 'เลย 4 วัน', ...o }] }).rows[0].s;
    expect(s({})).toBe('งานหัวหน้า · เลย 4 วัน');
    expect(s({ po: 'มีใบสั่ง 14 ธ.ค.' })).toBe('เลย 4 วัน · 🛒 มีใบสั่ง 14 ธ.ค.');   // สั้นพอดีบรรทัดเดียวบนมือถือ
  });
  it('แลกของ: แต้มพอ = กดให้ได้เลย · ไม่พอหรือยังไม่รู้แต้ม = พาไปหน้าพาสปอร์ต', () => {
    const q = (have) => W.build({ reqs: [{ id: 1, name: 'ขนม', cost: 15, nick: 'ชาย', have }] }).rows[0];
    expect([q(15).do, q(15).btn, q(15).s]).toEqual(['give', 'ให้แล้ว', 'ใช้ 15 แต้ม · มี 15']);
    expect([q(14).do, q(14).btn, q(14).s]).toEqual(['', 'ดู', 'แต้มไม่พอ — มี 14 ใช้ 15']);
    expect([q(undefined).do, q(undefined).btn]).toEqual(['', 'ดู']);
  });
  it('คลัง: ยังอ่านชื่อไม่ได้ ใช้จำนวน · หัวหน้ากะสั่งของไม่ได้ ปุ่มเป็น ดู', () => {
    expect(see({ store: { nOut: 2, nLow: 1, nPo: 2, nEq: 3 } })).toEqual([['order', 'ของหมด 2 อย่าง', 'ใกล้หมดอีก 1 อย่าง', 'ดู'], ['po', 'ใบสั่งเลยกำหนดส่ง 2 ใบ', 'ของยังมาไม่ครบ', 'รับของ'], ['eq', 'อุปกรณ์เลยกำหนดคืน 3 ชิ้น', 'ตามคนยืมให้คืน', 'ดู']]);
    // ใกล้หมดแต่สั่งไว้แล้วกำลังมา — สรุปบอก 3 แต่ไม่มีอะไรต้องทำ = ไม่ขึ้นแถว
    expect(see({ store: { nOut: 0, nLow: 3, nPo: 0, nEq: 0, out: [], low: [], po: [], eq: [] } })).toEqual([]);
  });
  it('วันนี้ไม่มีคนไปเติมน้ำมัน แทนที่แถว "ยังไม่มีใครกด"', () => {
    expect(see({ fuel: { nobody: true, quiet: '08:00', goes: '', wait: [] } })).toEqual([['fuel0', 'วันนี้ไม่มีใครไปเติมน้ำมัน', 'คนในรายชื่อหยุดหรือลา — จัดคนแทน', 'จัดคน']]);
  });
  it('ทำไมต้องตรวจ — ไม่เอาป้าย "หัวหน้าแก้"', () => {
    const r = { arr_at: '08:12', ret_at: '09:40' };
    expect(W.flag(r, [{ code: 'edited', t: 'หัวหน้าแก้' }, { code: 'late_arr', t: 'ถึงปั๊มเกินเวลา' }])).toBe('ถึงปั๊ม 08:12 เกินเวลา');
    expect(W.flag(r, [{ code: 'late_ret', t: '' }])).toBe('กลับคลัง 09:40 เกินเวลา');
    expect(W.flag(r, [{ code: 'out_st', t: 'นอกพื้นที่ปั๊ม' }])).toBe('นอกพื้นที่ปั๊ม');
    expect(W.flag({ arr_at: '08:12', ret_at: '' }, [])).toBe('ยังไม่ได้กดกลับคลัง');
  });
});

describe('ชื่อของจากคลัง (storeOf)', () => {
  const items = [{ id: 'A', name: 'กล่อง', active: true, qty: 0, min_qty: 5 }, { id: 'B', name: 'เทป', active: true, qty: 3, min_qty: 5 }, { id: 'C', name: 'ฟิล์ม', active: true, qty: 2, min_qty: 5 }, { id: 'D', name: 'เลิกใช้', active: false, qty: 0, min_qty: 5 }, { id: 'E', name: 'พอ', active: true, qty: 9, min_qty: 5 }];
  const po = [
    { id: 1, sup: 'ก', status: 'open', due: '2026-12-22', lines: [{ item: 'C', qty: 20, got: 5 }] },
    { id: 2, sup: 'ข', status: 'part', due: '2026-12-30', lines: [{ item: 'E', qty: 30, got: 10, plan: [{ due: '2026-12-10', qty: 10 }, { due: '2026-12-20', qty: 10 }, { due: '2026-12-30', qty: 10 }] }] },
    { id: 3, sup: 'ค', status: 'open', due: T, lines: [{ item: 'E', qty: 10, got: 0 }] },
    { id: 4, sup: 'ง', status: 'cancel', due: '2026-12-01', lines: [{ item: 'B', qty: 10, got: 0 }] },
    { id: 5, sup: 'จ', status: 'open', due: null, lines: [{ item: 'E', qty: 10, got: 0 }] },
  ];
  const v = W.storeOf({ items, po, equip: [{ id: 'HH-1', name: 'สแกน', status: 'use', due: '2026-12-22', holder: 'ก้อง' }, { id: 'HH-2', name: 'สแกน 2', status: 'use', due: T }, { id: 'HH-3', name: 'สแกน 3', status: 'ok' }] }, T);
  it('หมด / ใกล้หมดที่ยังไม่ได้สั่ง · ของที่กำลังมาไม่นับ · ของเลิกใช้ไม่นับ', () => {
    expect([v.out, v.low]).toEqual([['กล่อง'], ['เทป']]);
  });
  it('ใบที่เลยกำหนด: นับงวดที่ควรมาแล้ว · ถึงกำหนดวันนี้ยังไม่ช้า · ช้าสุดขึ้นก่อน · ตรงกับกฎ poLate ของหน้าคลัง', () => {
    expect(v.po).toEqual([{ id: 2, sup: 'ข', days: 3, what: ['พอ 10'] }, { id: 1, sup: 'ก', days: 1, what: ['ฟิล์ม 15'] }]);
    expect(po.filter((p) => win.TeamStore.poLate(p, T)).map((p) => p.id)).toEqual([1, 2]);
  });
  it('อุปกรณ์ที่ครบกำหนดคืนแล้วยังไม่คืน', () => { expect(v.eq).toEqual([{ name: 'สแกน', holder: 'ก้อง', due: '2026-12-22' }]); });
});

describe('หน้าวันนี้ (index.html)', () => {
  it('ใช้เฉพาะมือถือของคนที่ไม่ใช่พนักงาน · จอใหญ่ / พนักงานใช้หน้าเดิม · หมุนจอแล้ววาดใหม่', () => {
    expect(html).toMatch(/\$\('td-body'\)\.innerHTML = t && staff \? staffHome\(t, d, now\)\s*: t && headPh\(\) \? headHome\(t, d, now\)\s*: t \? fuelCard\(d\)/);
    expect(html).toContain("window.matchMedia('(max-width:640px)')");
    expect(html).toContain('return !!(PHQ && PHQ.matches && window.TeamWait && myMember() && !isStaff());');
    expect(html).toContain("PHQ.addEventListener('change'");
    expect(html.match(/<script src="team-wait\.js">/g)).toHaveLength(1);
  });
  it('กล่องงานหัวหน้าเดิมไม่ขึ้นซ้ำบนมือถือ · ให้ของต้องยืนยันก่อน · ผิดพลาดบอกบนจอ', () => {
    expect(html).toMatch(/if \(headPh\(\)\) \{ box\.hidden = true; return; \}/);
    const h = html.slice(html.indexOf('function headHome('), html.indexOf('/** พนักงาน: กะของฉันวันนี้'));
    expect(h).toContain("if (!q || !confirm(");
    expect(h.match(/qkSay\('⚠ ' \+ errText\(e\)\)/g)).toHaveLength(2);
  });
  it('หัวเพจกับปุ่มโหลดใหม่ของมือถืออยู่ในบล็อก @media 640px — จอใหญ่ไม่มีปุ่มเพิ่ม', () => {
    expect(html).toContain('.hw-re,.hw-nts{display:none}');
    const m = html.slice(html.indexOf('  .hw-on .mod-head{display:none}') - 60, html.indexOf('  .hw-on .mod-head{display:none}'));
    expect(m).toContain('@media screen and (max-width:640px){');
  });
});

describe('🚚 รูปส่งมอบด่วนยังไม่ครบ', () => {
  it('ค้างในเครื่องนี้ = กดส่ง · ของเครื่องอื่น = ชื่อ (ไม่ซ้ำ ไม่เกิน 3) + เก่าสุด → หน้าส่งมอบชิปยังไม่ขึ้นครบ', () => {
    const wait = [{ nick: 'บอล', day: '2026-12-20' }, { nick: 'ปลา', day: '2026-12-21' }, { nick: 'บอล', day: '2026-12-22' }, { nick: 'ก้อง', day: '2026-12-22' }, { nick: 'มด', day: '2026-12-23' }];
    const r = W.build({ t: day, pick: { mine: 2, wait } });
    expect(see({ t: day, pick: { mine: 2, wait } })).toEqual([
      ['pickme', 'ส่งรูปส่งมอบด่วน 2 คัน', 'รูปยังอยู่ในมือถือนี้ · เปิดแล้วแอปส่งเอง', 'ส่ง'],
      ['pick', 'รูปส่งมอบด่วนยังไม่ครบ 5 คัน', 'บอล · ปลา · ก้อง +1 · เก่าสุด 20 ธ.ค. · ให้เจ้าของมือถือเปิดหน้าส่งมอบด่วน', 'ดู'],
    ]);
    expect(r.rows.map((x) => [x.href, x.ic, x.tone])).toEqual([['pickup/', 'ic-pickup', 'warn'], ['pickup/#wait', 'ic-pickup', 'warn']]);
    expect(r.n).toBe(2);
  });
  it('ไม่มีของค้าง = ไม่ขึ้น · ไม่รู้ชื่อก็ยังบอกจำนวน', () => {
    expect(W.build({ t: day, pick: { mine: 0, wait: [] } }).rows).toEqual([]);
    expect(see({ t: day, pick: { mine: 0, wait: [{ nick: '', day: '2026-12-23' }] } })).toEqual([
      ['pick', 'รูปส่งมอบด่วนยังไม่ครบ 1 คัน', 'เก่าสุด 23 ธ.ค. · ให้เจ้าของมือถือเปิดหน้าส่งมอบด่วน', 'ดู']]);
  });
  it('หน้าวันนี้: อ่านบนฐานเฉพาะหัวหน้า / หัวหน้ากะ · ไม่นับคันที่อยู่ในเครื่องนี้ · ใช้ก้อนอ่านเดียวกับแต้ม · คอมขึ้นเป็นช่อง', () => {
    expect(html).toContain('if (myMember() && !isStaff()) { try { wait = PickupDB.waitOf(await pkList(), Date.now()); }');
    expect(html).toContain('return PK.wait.filter(function (r) { return PK.mine.indexOf(r.id) < 0; })');
    expect(html).toContain('if (PK.mine.length || pw.length) c.pick = { mine: PK.mine.length, wait: pw };');
    expect(html).toContain('picks = PickupDB.ptsOf(await pkList());');
    expect(html).not.toContain('PickupDB.open(db).ptsRows()');
    expect(html).toContain("fuelTile(t) + storeTile() + pickTile() + '</div>'");
  });
});
