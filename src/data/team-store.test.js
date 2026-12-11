// คลังของใช้ทีม — ตัวคิด (store.js) + หน้า store/index.html ต่อกับแอปทีมถูกที่ · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/store/store.js');
const TS = globalThis.TeamStore;

const T = '2026-12-11';
const item = (id, o) => ({ id, name: 'ของสมมติ ' + id, unit: 'ชิ้น', cat: '', size: '', place: '', barcode: '', min_qty: 0, price: 0, lead_days: 7, sort: 0, note: '', active: true, qty: 0, ...o });
let seq = 0;
const mv = (day, it, kind, qty, o) => ({ id: ++seq, day, at: day + 'T03:00:00Z', item: it, kind, qty, who: '', doc: '', note: '', po: null, undo: null, batch: seq, by: 'บี', ...o });

describe('store.js — ตัวคิดคลังของใช้', () => {
  it('live: แถวที่กลับรายการแล้ว + แถวกลับ ไม่นับ · undone บอกว่าแถวไหนถูกกลับ', () => {
    seq = 0;
    const ms = [mv(T, 'S0001', 'out', -5), mv(T, 'S0001', 'out', -3), mv(T, 'S0001', 'undo', 3, { undo: 2 })];
    const L = TS.live(ms);
    expect(L.list.map((m) => m.id)).toEqual([1]);
    expect(L.undone).toEqual({ 2: 3 });
  });

  it('plan: ใช้ต่อวันจากเบิก − คืน · อย่างน้อย 7 วัน · ค้างรับในใบสั่งหักจากที่แนะนำ · สถานะ หมด / ใกล้หมด / ควรสั่ง / กำลังมา', () => {
    seq = 0;
    const items = [
      item('S0001', { qty: 40, min_qty: 20, lead_days: 5 }),   // ใช้ 10/วัน เหลือ 4 วัน → ควรสั่ง
      item('S0002', { qty: 0, min_qty: 5 }),                    // หมด
      item('S0003', { qty: 3, min_qty: 5 }),                    // ใกล้หมด แต่มีของกำลังมา 10
      item('S0004', { qty: 100 }),                              // ไม่มีจุดสั่ง ไม่ได้ใช้ → พอ
      item('S0005', { qty: 9, active: false }),                 // เลิกใช้ → ไม่อยู่ในแผน
    ];
    const moves = [];
    for (let d = 0; d < 10; d++) moves.push(mv(TS.addDays(T, -d), 'S0001', 'out', -11));
    moves.push(mv(TS.addDays(T, -1), 'S0001', 'ret', 10));      // คืน 10 → ใช้จริง 100 ใน 10 วัน
    const po = [{ id: 1, status: 'part', lines: [{ item: 'S0003', qty: 15, got: 5, price: 1 }] }, { id: 2, status: 'cancel', lines: [{ item: 'S0004', qty: 9, got: 0, price: 1 }] }];
    const P = TS.plan(items, moves, po, { today: T, from: TS.addDays(T, -60), days: 30, cover: 30 });
    const by = Object.fromEntries(P.map((r) => [r.id, r]));
    expect(Object.keys(by)).toEqual(['S0001', 'S0002', 'S0003', 'S0004']);
    expect(by.S0001).toMatchObject({ per: 10, left: 4, onOrder: 0, status: 'order', suggest: 330, span: 10 });   // 10×(5+30)+20−40
    expect(by.S0001.by).toBe(TS.addDays(T, -3));                 // ถึงจุดสั่งใน 2 วัน − รอของ 5 วัน = เลยมา 3 วัน
    expect(by.S0002).toMatchObject({ status: 'out', per: 0, left: null, suggest: 10 });          // ไม่มีประวัติใช้ → จุดสั่ง × 2
    expect(by.S0003).toMatchObject({ status: 'wait', onOrder: 10, suggest: 0 });
    expect(by.S0004).toMatchObject({ status: 'ok', suggest: 0 });
    expect(P.filter(TS.needsOrder).map((r) => r.id)).toEqual(['S0001', 'S0002']);
    // หมดแต่สั่งไว้พอแล้ว (ค้างรับ ≥ ที่ต้องการ) = ไม่ต้องสั่งซ้ำ · หมดและยังไม่ได้สั่ง = ต้องสั่ง
    expect(TS.needsOrder({ status: 'out', suggest: 0, onOrder: 12 })).toBe(false);
    expect(TS.needsOrder({ status: 'out', suggest: 0, onOrder: 0 })).toBe(true);
    // ข้อมูลน้อยกว่า 7 วัน หารด้วย 7 กันตกใจ
    const P2 = TS.plan([item('S0001', { qty: 50 })], [mv(T, 'S0001', 'out', -14)], [], { today: T, days: 30 });
    expect(P2[0]).toMatchObject({ per: 2, span: 7, left: 25 });
  });

  it('month + running: ยกมา รับ เบิก คืน ปรับ คงเหลือ มูลค่า · คงเหลือหลังแต่ละแถว · รายการที่กลับแล้วไม่นับ', () => {
    seq = 0;
    const items = [item('S0001', { price: 2, qty: 75 }), item('S0002', { price: 10, qty: 0, active: false })];
    const from = '2026-11-01';
    const moves = [
      mv('2026-11-20', 'S0001', 'in', 100),
      mv('2026-12-02', 'S0001', 'out', -20, { who: 'สมมติ หนึ่ง' }),
      mv('2026-12-03', 'S0001', 'out', -10, { who: 'สมมติ สอง' }),
      mv('2026-12-03', 'S0001', 'undo', 10, { undo: 3 }),
      mv('2026-12-05', 'S0001', 'ret', 2),
      mv('2026-12-06', 'S0001', 'adj', -7),
    ];
    const open = { S0001: 0, S0002: 0 };
    const M = TS.month(items, open, moves, { from, start: '2026-12-01', end: T });
    expect(M.rows).toHaveLength(1);                               // เลิกใช้ + ไม่มีความเคลื่อนไหว = ไม่ขึ้น
    expect(M.rows[0]).toMatchObject({ open: 100, in: 0, out: 20, ret: 2, adj: -7, close: 75, outValue: 40 });
    expect(M.outValue).toBe(40);
    expect(M.outCount).toBe(1);
    expect(M.who).toEqual([{ who: 'สมมติ หนึ่ง', value: 40, n: 1 }]);
    expect(M.days).toHaveLength(11);
    expect(M.days[1]).toEqual({ day: '2026-12-02', out: 40, in: 0 });
    expect(TS.running(open, moves)).toEqual({ 1: 100, 2: 80, 3: 70, 4: 80, 5: 82, 6: 75 });
  });

  it('parseTSV (วางจาก Excel) · parseNum · matchItem (บาร์โค้ด → รหัส → ชื่อ → คำในชื่อที่เจออันเดียว)', () => {
    expect(TS.parseTSV('กล่อง A\t10\r\nเทป\t2\n\n')).toEqual([['กล่อง A', '10'], ['เทป', '2']]);
    expect(TS.parseTSV('"ชื่อ\nสองบรรทัด"\t3\t"มี ""คำพูด"""')).toEqual([['ชื่อ\nสองบรรทัด', '3', 'มี "คำพูด"']]);
    expect(TS.parseTSV(' เดี่ยว ')).toEqual([['เดี่ยว']]);
    expect(TS.parseTSV('')).toEqual([]);
    expect([TS.parseNum('1,200'), TS.parseNum('฿35.5'), TS.parseNum('12 บาท'), TS.parseNum(''), TS.parseNum('สิบ'), TS.parseNum(-2)]).toEqual([1200, 35.5, 12, null, null, -2]);
    const items = [item('S0001', { name: 'กล่องเบอร์ A สมมติ', barcode: 'AAA001' }), item('S0002', { name: 'กล่องเบอร์ C สมมติ' }), item('S0003', { name: 'เทปใส สมมติ', active: false })];
    expect(TS.matchItem(items, 'AAA001').id).toBe('S0001');
    expect(TS.matchItem(items, 's0002').id).toBe('S0002');
    expect(TS.matchItem(items, 'กล่องเบอร์ c สมมติ').id).toBe('S0002');
    expect(TS.matchItem(items, 'เบอร์ A').id).toBe('S0001');
    expect(TS.matchItem(items, 'กล่อง')).toBe(null);             // เจอสองอัน ไม่เดา
    expect(TS.matchItem(items, 'เทปใส')).toBe(null);             // เลิกใช้แล้ว
  });

  it('csv มี BOM ให้ Excel อ่านไทยได้ · ช่องที่มีจุลภาค / คำพูด / ขึ้นบรรทัด ใส่เครื่องหมายคำพูด', () => {
    expect(TS.csv([['ก', 'a,b'], ['"x"', 'บรรทัด\nสอง', null]])).toBe('﻿ก,"a,b"\r\n"""x""","บรรทัด\nสอง",');
  });

  it('วันที่ไทย · อุปกรณ์เลยกำหนดคืน / ถึงรอบตรวจ', () => {
    expect(TS.thDay('2026-12-11', T)).toBe('11 ธ.ค.');
    expect(TS.thDay('2025-01-02', T)).toBe('2 ม.ค. 68');
    expect(TS.thMonth('2026-12')).toBe('ธันวาคม 2569');
    expect(TS.eqLate({ status: 'use', due: '2026-12-10' }, T)).toBe(true);
    expect(TS.eqLate({ status: 'use', due: T }, T)).toBe(false);
    expect(TS.eqLate({ status: 'use', due: null }, T)).toBe(false);
    expect(TS.eqCheckDue({ status: 'ok', checked: null }, T)).toBe(true);
    expect(TS.eqCheckDue({ status: 'ok', checked: '2026-11-20' }, T)).toBe(false);
    expect(TS.eqCheckDue({ status: 'off', checked: null }, T)).toBe(false);
  });
});

describe('หน้า store/index.html — อยู่ในแอปทีม หน้าตาเดียวกับตารางกะ / สมุดกะ', () => {
  const html = read('team/store/index.html');
  const head = html.slice(0, html.indexOf('</head>'));

  it('เข้าด้วยบัญชีทีม (team-gate data-page="store") · โครง .wms-shell > เมนู + .wms-main · ที่อยู่ไฟล์สองชั้นขึ้นไป', () => {
    expect(head).toMatch(/<script src="\.\.\/team-shell\.js"><\/script>\s*<script src="\.\.\/team-config\.js"><\/script>\s*<script src="\.\.\/team-db\.js"><\/script>\s*<script src="\.\.\/team-gate\.js" data-page="store"><\/script>/);
    expect(head).toMatch(/<script src="store-db\.js"><\/script>\s*<script src="store\.js"><\/script>/);
    expect(html).toContain('<div class="wms-shell">\n<div data-team-bar></div>\n<div class="wms-main">');
    expect(html).toContain('</div><!-- /.wms-main -->\n</div><!-- /.wms-shell -->');
    expect(html).toContain("mountMotion(document, '../../')");
    expect(html).not.toMatch(/wms-gate\.(js|css)|wms-shell\.js|data-wms-shell/);
    expect(html).not.toMatch(/(src|href)="\.\.\/(team\/|wms-|icons\/)|'\.\.\/team\/'/);
    expect(html).toContain('TeamShell.refresh()');
  });

  it('แท็บทุกแท็บมี data-page + หน้าของมัน · ลิงก์ #order #eq จากงานหัวหน้าเปิดได้', () => {
    for (const t of ['stock', 'move', 'eq', 'order', 'log', 'month']) {
      expect(html).toContain(`class="mod-tab${t === 'stock' ? ' active' : ''}" data-page="${t}"`);
      expect(html).toContain(`<section id="p-${t}" class="page`);
    }
    expect(html).toContain("['stock', 'move', 'eq', 'order', 'log', 'month'].indexOf(p[0])");
  });

  it('ไม่ต่อ Firebase / ไม่มีกุญแจของใคร · ของตัวอย่างในโหมดซ้อมเป็นของสมมติ', () => {
    for (const f of ['team/store/index.html', 'team/store/store.js', 'team/store/store-db.js']) {
      const s = read(f);
      expect(s, f).not.toMatch(/firebase|apiKey|AIza[0-9A-Za-z_-]{10}|service_role/i);
      expect(s, f).not.toMatch(/[\u0E80-\u0EFF]/);   // ไม่มีตัวอักษรลาวปน
    }
    const seed = html.slice(html.indexOf('async function seedDemo'), html.indexOf('$(\'s-q\')'));
    for (const m of seed.matchAll(/name: '([^']+)'/g)) expect(m[1]).toMatch(/สมมติ/);
    expect(seed).toContain('if (!G.demo()) return;');
    expect(html).toContain("(G.demo() ? '<br><br><button type=\"button\" class=\"btn\" data-s=\"seed\">");
  });

  it('เลขบนเมนู + การ์ดหน้าวันนี้ใช้ตัวเลขชุดเดียวกับ store_summary (จำใน wms:team:store:sum)', () => {
    expect(html).toContain("SUM_KEY = 'wms:team:store:sum'");
    expect(read('team/team-shell.js')).toContain("var STORE_KEY = 'wms:team:store:sum';");
    const home = read('team/index.html');
    expect(home).toContain("var STORE_SUM = 'wms:team:store:sum'");
    expect(home).toContain('<script src="store/store-db.js"></script>');
    for (const k of ['items', 'out', 'low', 'eq', 'fix', 'po', 'po_late', 'late']) {
      expect(html, k).toMatch(new RegExp(`[{ ,]${k}: `));
      expect(read('../supabase/team.sql'), k).toContain(`'${k}', (select count(*)`);
    }
  });

  it('ไฟล์สำรองในหน้าตั้งค่ารวมคลังของใช้ด้วย · หน้าคลังกู้จากไฟล์สำรองเดียวกันได้ (เอาแต่ก้อน store/)', () => {
    const home = read('team/index.html');
    expect(home).toContain('st = await StoreDB.open(db).exportRows();');
    expect(home).toContain("TS.backupFile(rows.concat(st || []), 'browser')");
    expect(html).toContain("j.rows.filter(function (r) { return r && /^store\\//.test(r.k); })");
    expect(html).toContain("kind: 'outbound-team-backup', v: 1");
  });

  it('ช่องเลือกใช้รายการของแอปเอง (data-ac) ไม่ใช้ datalist ของเบราว์เซอร์ · ทุกชนิดมีที่มา · มือถือตัวอักษร 16px (iPhone ไม่ซูม)', () => {
    expect(html).not.toMatch(/<datalist|\slist="/);
    const kinds = new Set([...html.matchAll(/data-ac="([a-z]+)"/g)].map((m) => m[1]));
    expect([...kinds].sort()).toEqual(['items', 'people', 'place', 'sup', 'types']);
    expect(html).toContain("' data-ac=\"' + c[0] + '\" autocomplete=\"off\"'");   // หน่วย / หมวด / ที่เก็บ ในตารางแก้รายการ
    for (const k of ['items', 'sup', 'types', 'unit', 'cat', 'place', 'who']) expect(html).toContain('LISTS.' + k + ' =');
    expect(html).toContain("kind === 'people' ? uniqList(people().concat(LISTS.who || []))");
    expect(html).toContain("$('m-who').setAttribute('data-ac', MV.kind === 'in' ? 'sup' : 'people');");
    // เลือกตอนปล่อยนิ้ว / เมาส์ ไม่ใช่ตอนกด — ไม่งั้นคลิกทะลุไปปิดหน้าต่าง
    expect(html).toContain("AC.el.addEventListener('mousedown', function (e) { e.preventDefault(); });");
    expect(html).toMatch(/AC\.el\.addEventListener\('click', function \(e\) \{ e\.stopPropagation\(\); var o = e\.target\.closest\('\[data-i\]'\); if \(o\) acPick/);
    expect(html).toMatch(/@media\(max-width:1023px\)\{\s*\.inp,\.srch,\.t input\.cell,\.t select\.cell\{font-size:16px\}/);
  });
});
