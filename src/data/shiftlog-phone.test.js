/**
 * public/team/shiftlog/shiftlog-phone.js — สมุดกะบนมือถือ: ส่งผิดเป็นแถว ตอบ มี / ไม่มี จากหน้าเลย · หัวข้อยาวพับไว้
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
await import('../../public/team/shiftlog/shiftlog-phone.js');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PH = globalThis.ShiftPhone({ esc, js: (v) => esc(JSON.stringify(v)) }), html = read('team/shiftlog/index.html');
const text = (h) => h.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

describe('ส่งผิดบนมือถือ', () => {
  const U = (d, shift) => ({ date: '2026-12-0' + d, shift, day: 'วันที่ ' + d, name: shift === 'evening' ? 'กะบ่าย' : 'กะเช้า' });
  it('สามเลขแถวเดียว · ข้อมูลไม่ครบมีดอกจัน · ไม่มีของถึงลูกค้า = ไม่แดง', () => {
    const h = PH.top({ acc: '99.98%', star: true, medal: '', good: false, escaped: 3, caught: 2, notes: ['จาก 8,390 ออเดอร์', 'a<b'] });
    expect(text(h)).toMatch(/ส่งถูก\|99\.98%\|\*[\s\S]*ถึงลูกค้า\|3\|[\s\S]*จับได้ก่อน\|2/);
    expect(h).toContain('ep-t bad'); expect(h).toContain('a&lt;b');
    expect(PH.top({ acc: '100%', star: false, good: true, escaped: 0, caught: 0, notes: [] })).not.toMatch(/bad|<sup/);
  });
  it('กะที่ยังไม่ตอบ: ขึ้น 2 กะแรก ที่เหลือพับ · ปุ่มส่งวันและกะถูก · ตอบครบ = ไม่ขึ้นอะไร', () => {
    const h = PH.ask([U(1, 'morning'), U(2, 'evening'), U(3, 'morning'), U(4, 'morning')]);
    expect(h.slice(0, h.indexOf('<details')).match(/class="ep-no"/g)).toHaveLength(2);
    expect(h).toContain('ยังไม่ตอบอีก 2 กะ');
    expect(h).toContain('errNone(&quot;2026-12-02&quot;,&quot;evening&quot;)');
    expect(h).toContain("errNew(&quot;2026-12-02&quot;,&quot;evening&quot;,{found:'before'})");
    expect(PH.ask([U(1, 'morning')])).not.toContain('<details'); expect(PH.ask([])).toBe('');
  });
  it('1 เรื่อง = 1 แถว แตะแล้วแก้ · จำนวนขึ้นเมื่อเกิน 1 · ตัวอักษรแปลกไม่หลุดเป็นโค้ด', () => {
    const e = { id: 'x"1', dow: 'พ.', d: 9, type: 'จำนวนผิด', order: 'CR-1', n: 1, sub: ['กะเช้า', 'หยิบ'], text: '<img>', found: 'after', foundT: 'ถึงลูกค้า', linked: true };
    const h = PH.list([e, { ...e, id: 'x2', order: '', n: 3, text: '' }]);
    expect(h.match(/class="mm-it"/g)).toHaveLength(2); expect(h).not.toContain('<img>');
    expect(h).toContain('CR-1</em> 🔗 · กะเช้า · หยิบ<'); expect(h).toContain('กะเช้า · หยิบ · 3 ออเดอร์');
  });
  it('ชิปกรองบอกว่าเลือกอันไหน · ย้อนหลังเดือนที่ว่างบอกว่ายังไม่มีข้อมูล', () => {
    const c = PH.chips([['', 'ทั้งหมด', 6], ['after', 'ถึงลูกค้า', 3]], 'after');
    expect(c.match(/aria-pressed="true"/g)).toHaveLength(1); expect(c).toMatch(/on" aria-pressed="true"[^>]*>ถึงลูกค้า 3/);
    const t = PH.trend([{ name: 'ธ.ค.', acc: '99.98%', orders: '8,390', escaped: 3, oneIn: '2,797', caught: 1, rate: 25, answered: 40, slots: 46 },
      { name: 'พ.ย.', acc: '—', orders: 0, escaped: 0, caught: 0, rate: null, answered: 0, slots: 60 }]);
    expect(text(t)).toContain('ถึงลูกค้า 3| (1 ใน 2,797) · จับได้ก่อน 1 (25%) · ตอบ 40/46 กะ'); expect(t).toContain('ยังไม่มีข้อมูล');
  });
});

describe('หน้าสมุดกะ', () => {
  it('โหลดไฟล์แถว + แบบแถว · เครื่องมือนานๆ ใช้อยู่ใน ⋯ ครบ 4 แท็บ', () => {
    expect(html).toContain('src="shiftlog-phone.js"'); expect(html).toContain('team-rows.css');
    for (const p of ['err', 'month', 'rep', 'req']) {
      const a = html.indexOf(`id="page-${p}"`), seg = html.slice(a, html.indexOf('id="page-', a + 10) > 0 ? html.indexOf('id="page-', a + 10) : undefined);
      expect(seg, p).toContain('data-tools'); expect(seg, p).toContain('TeamTabs.tools(this.parentNode)');
    }
  });
  it('หัวข้อพับ ซ่อนเฉพาะจอมือถือ — คอมกับกระดาษกางเสมอ', () => {
    const secs = html.match(/data-sec\b/g).length, tgs = (html.match(/class="ph-tg ph-only no-print"/g) || []).length;
    expect(tgs).toBeGreaterThan(8); expect(secs).toBeGreaterThanOrEqual(tgs);
    const rule = html.search(/\[data-sec\]:not\(\.open\)/);
    expect(rule).toBeGreaterThan(0);
    expect(html.slice(0, rule).lastIndexOf('@media screen and (max-width:600px)')).toBeGreaterThan(html.slice(0, rule).lastIndexOf('@media print'));
  });
});
