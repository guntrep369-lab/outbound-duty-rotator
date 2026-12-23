/**
 * สมุดกะ — การ์ดงานค้างแบบสั้นบนจอแคบ (3 บรรทัด แตะแล้วกาง) + เลิกทำ หลังกดส่งแล้ว
 * จอกว้างยังเป็นตารางเดิม · รันฟังก์ชันจริงจาก shiftlog/index.html · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('team/shiftlog/index.html');
const fn = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n}\n', a) + 2); };
const one = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n', a)); };

const DEFS = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }];
const order = (more) => ({ id: 'a1', kind: 'order', date: '2026-12-22', shift: 'evening', order: 'CR-102', reason: 'split', logis: true, open: true, by: 'ติ', at: 1,
  text: 'ใช้ 2 กล่อง', items: [{ sku: 'T-A', product: 'ที่นอน ตัวอย่าง A', size: '5FT', qty: 2 }], ...more });

function page(log) {
  const win = {}, box = {}, drawn = [], clock = { t: 1e12 };
  for (const f of ['wms-shifts.js', 'team/shiftlog/shiftlog.js']) new Function('window', read(f))(win);
  const el = (id) => (box[id] = box[id] || { innerHTML: '' });
  const src = ['esc', 'jsAttr', 'flat', 'shName', 'shortDay', 'ocAge', 'ocNote', 'ocDay', 'reopenEntry', 'undoHide'].map(one).join('\n') +
    ['reasonHtml', 'updatesHtml', 'byHtml', 'itemsHtml', 'ocSum', 'orderRow', 'closeEntry', 'undoShow', 'undoClose'].map(fn).join('\n');
  const api = new Function('L', 'log', 'defs', 'el', 'changed', 'author', 'clock', `var _ocOpen='',_undoAt=0,_undoTimer=0,_editId=null;
    var Date=function(){};Date.now=function(){return clock.t;};function setTimeout(){return 1;}function clearTimeout(){}
    function stamp(){return '22 ธ.ค. 21:25';}function stockTag(){return '';}function actsHtml(){return 'ปุ่ม';}function closeForm(){}
    ${src}
    return {sum:ocSum,row:orderRow,close:closeEntry,undo:undoClose,open:function(id){_ocOpen=id;}};`)(
    win.ShiftLog, () => log, () => DEFS, el, () => drawn.push(1), () => 'ชาย', clock);
  return { ...api, el, drawn, clock, L: win.ShiftLog };
}

describe('การ์ดสั้น — 3 บรรทัด', () => {
  const p = page({}), text = (e, today = '2026-12-23') => p.sum(e, today).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  it('เลขออเดอร์ + ค้างกี่วัน / สินค้า / เหตุผล + หมายเหตุ · ปุ่มส่งแล้วกดได้โดยไม่ต้องกาง', () => {
    expect(text(order())).toBe('|CR-102|ค้าง 1 วัน|ที่นอน ตัวอย่าง A 5FT ×2|แจ้งแตกล็อต|Logis|ใช้ 2 กล่อง|✓ ส่งแล้ว|');
    const h = p.sum(order(), '2026-12-23');
    expect(h).toContain('aria-expanded="false" onclick="ocTog(&quot;a1&quot;)"');
    expect(h).toContain('class="btn-s done oc-go no-print" onclick="closeEntry(&quot;a1&quot;)"');
    expect(h.indexOf('</button><button')).toBeGreaterThan(0);        // ปุ่มไม่ซ้อนในปุ่ม
  });
  it('มีอัปเดตแล้วโชว์อันล่าสุดแทนหมายเหตุ · หลายสินค้าบอกว่าอีกกี่รายการ · ไม่มีสินค้าไม่เว้นบรรทัดว่าง', () => {
    expect(text(order({ updates: [{ text: 'เก่า' }, { text: 'ของมาแล้ว\nรอแพ็ค' }] }))).toContain('|ของมาแล้ว รอแพ็ค|✓');
    expect(text(order({ items: [{ product: 'ก' }, { product: 'ข' }, { product: 'ค' }] }))).toContain('|ก|+2 รายการ|');
    expect(p.sum(order({ items: [] }), '2026-12-23')).not.toContain('oc-2');
  });
  it('วันนี้ไม่มีสี · 1 วันสีส้ม · 2 วันขึ้นไปสีแดง (แถวเก่าในตารางเหมือนเดิม)', () => {
    const c = (t) => /class="oc-age([^"]*)"/.exec(p.sum(order(), t))[1];
    expect([c('2026-12-22'), c('2026-12-23'), c('2026-12-24'), c('2026-12-30')]).toEqual(['', ' d1', ' d2', ' d2']);
    expect(p.row(order(), '2026-12-24')).toContain('class="old"');
  });
  it('เรื่องอื่น: ข้อความเป็นหัวการ์ด ไม่ซ้ำเป็นหมายเหตุ · ปุ่มเป็น เสร็จแล้ว', () => {
    expect(text({ id: 'h', kind: 'handover', date: '2026-12-22', shift: 'evening', text: 'รถยังไม่มา', open: true })).toBe('|รถยังไม่มา|ค้าง 1 วัน|✓ เสร็จแล้ว|');
  });
  it('ข้อความจากคนกรอกถูก escape ทั้งเลขออเดอร์ สินค้า หมายเหตุ', () => {
    const bad = '<img src=x>', h = p.sum(order({ order: bad, sup: bad, text: bad, items: [{ product: bad, size: bad }] }), '2026-12-23') +
      p.sum({ id: 'h', kind: 'handover', date: '2026-12-22', shift: 'evening', text: bad, open: true }, '2026-12-23');
    expect(h).not.toContain('<img');
  });
  it('กางแล้วยังกางอยู่ตอนของใหม่เข้ามาวาดใหม่ · บรรทัดคนบันทึกบอกกะกับวันที่ด้วย', () => {
    p.open('a1');
    const r = p.row(order(), '2026-12-23');
    expect(r).toContain('<tr data-oc="a1" class=" on">');
    expect(r).toContain('aria-expanded="true"');
    expect(r).toContain('<span class="oc-d">กะสาย อ. 22 ธ.ค. · </span>บันทึกโดย ติ');
    expect(p.row(order({ id: 'b' }), '2026-12-23')).toContain('class=""');
  });
});

describe('จอกว้าง / พิมพ์ ยังเป็นแบบเดิม', () => {
  it('ช่องการ์ดสั้นซ่อนไว้ก่อน แสดงเฉพาะบนจอที่กล่องแคบ · เลขออเดอร์ยาวไม่โดนตัด', () => {
    expect(html).toContain('.c-sum,.oc-e > .c-sum,.oc-d{display:none}');
    const css = html.slice(html.indexOf('@media screen{@container (max-width:860px){'), html.indexOf('.undo{position:fixed'));
    expect(css).toContain('.otbl td.c-sum,.oc-e > .c-sum{display:flex');
    expect(css).toContain('.otbl tr:not(.on) > td:not(.c-sum),.oc-e:not(.on) > .ent{display:none}');
    expect(css).toContain('.oc-1{flex-wrap:wrap');
    expect(css).toMatch(/\.oc-1 \.oid\{font-size:15px\}/);
    expect(css).toContain('.btn-s.oc-go{flex:none;min-height:44px');
    expect(html).toContain('<thead><tr><th>ค้าง</th><th>ออเดอร์</th><th>สินค้า</th>');   // หัวตารางไม่มีช่องเพิ่ม
  });
});

describe('เลิกทำ หลังกดส่งแล้ว', () => {
  const start = () => { const a = order(), b = order({ order: 'CR-103' }); delete a.id; delete b.id; const log = { a1: a, b1: b }; return { log, p: page(log) }; };
  it('กดส่งแล้ว → ขึ้นแถบเลิกทำ · กดเลิกทำ รายการกลับมาเหมือนเดิมทุกช่อง', () => {
    const { log, p } = start(), before = JSON.stringify(log.a1);
    p.close('a1');
    expect([log.a1.open, log.a1.result, log.a1.closedBy]).toEqual([false, 'shipped', 'ชาย']);
    expect(p.el('undo').innerHTML).toContain('✓ CR-102 ส่งแล้ว');
    expect(p.el('undo').innerHTML).toContain('onclick="undoClose(&quot;a1&quot;,' + log.a1.closedAt + ')"');   // รหัสมาจากปุ่ม ไม่ใช่จากตัวรายการ (ในสมุดไม่มีช่อง id)
    p.undo('a1', log.a1.closedAt);
    expect(JSON.parse(before)).toEqual(log.a1);
    expect(p.el('undo').innerHTML).toBe('');
    expect(p.drawn.length).toBe(2);
  });
  it('กดรัว — ใบถัดไปที่เลื่อนขึ้นมาแทนไม่โดนปิดไปด้วย · เว้นครึ่งวินาทีแล้วกดใบต่อไปได้', () => {
    const { log, p } = start();
    p.close('a1'); p.clock.t += 200; p.close('b1');
    expect(log.b1.open).toBe(true);
    p.clock.t += 400; p.close('b1');
    expect(log.b1.open).toBe(false);
  });
  it('ระหว่างนั้นเครื่องอื่นเปิดแล้วปิดใหม่ / ลบไปแล้ว — เลิกทำไม่ไปทับ', () => {
    const { log, p } = start();
    p.close('a1'); log.a1.closedAt = 5; log.a1.result = 'cancelled';
    p.undo('a1', 1e12);
    expect([log.a1.open, log.a1.result]).toEqual([false, 'cancelled']);
    delete log.a1;
    expect(() => p.undo('a1', 1e12)).not.toThrow();
  });
  it('แถบเลิกทำอยู่ในหน้า อ่านออกเสียงได้ ไม่ติดไปตอนพิมพ์', () => {
    expect(html).toContain('<div class="undo no-print" id="undo" role="status"></div>');
    expect(html).toContain('.undo:not(:has(button)){display:none}');
  });
});
