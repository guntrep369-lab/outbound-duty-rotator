// น้องกล่องโตตามแต้ม (team-grow.js) + การ์ดขอบคุณส่ง LINE (announce/card.js) · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

await import('../../public/team/team-grow.js');
await import('../../public/team/announce/card.js');
const GW = globalThis.TeamGrow, TC = globalThis.TeamCard;
const PUB = path.resolve(__dirname, '../../public/team');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const has = (n) => fs.existsSync(path.join(PUB, 'art', n + '.webp'));
const mem = () => { const o = {}; return { o, getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); } }; };

describe('น้องกล่อง 10 ขั้น', () => {
  it('ขั้นไล่ขึ้น เริ่มที่ 0 · มีรูปครบทุกขั้น', () => {
    expect(GW.STEPS).toHaveLength(10);
    expect(GW.STEPS[0].at).toBe(0);
    GW.STEPS.forEach((s, k) => { if (k) expect(s.at).toBeGreaterThan(GW.STEPS[k - 1].at); expect(has(GW.art(k + 1)), GW.art(k + 1)).toBe(true); });
    expect([GW.art(1), GW.art(10)]).toEqual(['gr-01', 'gr-10']);
  });
  it('แต้ม → ขั้น · อีกกี่แต้ม · ขั้นสุดท้ายไม่มีขั้นต่อไป', () => {
    expect(GW.of(0)).toMatchObject({ i: 1, left: 10, pct: 0 });
    expect(GW.of(9)).toMatchObject({ i: 1, left: 1, pct: 90 });
    expect(GW.of(10)).toMatchObject({ i: 2, left: 15, pct: 0 });
    expect(GW.of(39)).toMatchObject({ i: 3, left: 11 });
    expect(GW.of(599)).toMatchObject({ i: 9, left: 1, pct: 99 });
    expect(GW.of(600)).toMatchObject({ i: 10, next: null, left: 0, pct: 100 });
    expect(GW.of(99999).i).toBe(10);
    for (const bad of [-5, null, undefined, 'x', NaN]) expect(GW.of(bad).i).toBe(1);
  });
  it('แถบกับหน้าต่าง: บอกขั้น อีกกี่แต้ม · ขั้นที่ยังไม่ถึงเป็นเงา · ไม่มีชื่อคนอื่น', () => {
    expect(GW.row(39)).toContain('ขั้น 3 · วันแรกที่คลัง');
    expect(GW.row(39)).toContain('อีก 11 แต้ม');
    expect(GW.row(700)).toContain('โตเต็มที่แล้ว');
    const h = GW.listHtml(39);
    expect(h.match(/class="gw-s/g)).toHaveLength(10);
    expect(h.match(/class="gw-s no"/g)).toHaveLength(7);
    expect(h.match(/aria-current="step"/g)).toHaveLength(1);
    expect(h).toContain('แลกของแล้วขั้นไม่ลด');
  });
  it('ฉลองครั้งเดียวตอนโต · ครั้งแรกของเครื่องไม่ฉลอง · ขั้นถอยแล้วขึ้นใหม่ไม่ฉลองซ้ำ · แยกคนในเครื่องเดียวกัน', () => {
    const s = mem();
    expect(GW.up(s, 'เอ', 30)).toBe(0);
    expect(GW.up(s, 'เอ', 49)).toBe(0);
    expect(GW.up(s, 'เอ', 50)).toBe(4);
    expect(GW.up(s, 'เอ', 50)).toBe(4);          // ยังไม่แตะดู = ยังขึ้นอยู่
    GW.keep(s, 'เอ', 4);
    expect(GW.up(s, 'เอ', 50)).toBe(0);
    expect(GW.up(s, 'เอ', 20)).toBe(0);
    expect(GW.up(s, 'เอ', 55)).toBe(0);
    expect(GW.up(s, 'บี', 300)).toBe(0);
    expect(GW.up(s, '', 300)).toBe(0);
    s.setItem(GW.KEY, '{พัง');
    expect(GW.up(s, 'เอ', 55)).toBe(0);
  });
  it('ใช้แต้มที่เคยได้ทั้งหมด (earned) ทั้งหน้าวันนี้และการ์ดแต้ม · หน้าที่ใช้โหลดไฟล์แล้ว', () => {
    expect(read('index.html')).toContain('got = row ? row.earned : null;');
    expect(read('index.html')).toContain('<script src="team-grow.js"></script>');
    expect(read('skill/pts-ui.js')).toContain('G.TeamGrow.row(row.earned)');
    expect(read('skill/shop.html')).toContain('<script src="../team-grow.js"></script>');
  });
});

describe('การ์ดส่ง LINE', () => {
  const m = (t) => Array.from(t).length * 10;      // ตัวละ 10 px
  it('12 แบบ มีรูปครบ มีหัวการ์ดกับข้อความตั้งต้น · ข้อความตั้งต้นไม่ยาวเกินช่อง', () => {
    expect(TC.KINDS).toHaveLength(12);
    expect(new Set(TC.KINDS.map((k) => k.id)).size).toBe(12);
    for (const k of TC.KINDS) {
      expect(has('cd-' + k.id), k.id).toBe(true);
      expect(k.name && k.title && k.msg).toBeTruthy();
      expect(Array.from(k.title).length).toBeLessThanOrEqual(40); expect(Array.from(k.msg).length).toBeLessThanOrEqual(160);
    }
  });
  it('ตัดบรรทัดไม่ผ่ากลางคำไทย · ไม่เกินความกว้าง · ไม้ยมกไม่ขึ้นต้นบรรทัด', () => {
    const t = 'ขอให้มีความสุขมาก ๆ สุขภาพแข็งแรง เฮงตลอดปี', L = TC.wrap(m, t, 160);
    expect(L.length).toBeGreaterThan(1);
    expect(L.join('').replace(/\s/g, '')).toBe(t.replace(/\s/g, ''));
    const W = new Set(TC.words(t));
    for (const x of L) { expect(x).not.toMatch(/^[ๆ\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/); expect(W.has(TC.words(x)[0])).toBe(true); }
    expect(TC.wrap(m, 'ก'.repeat(50), 100).every((x) => m(x) <= 100)).toBe(true);
    expect(TC.wrap(m, 'บรรทัดแรก\nบรรทัดสอง', 900)).toEqual(['บรรทัดแรก', 'บรรทัดสอง']);
    expect(TC.wrap(m, '', 100)).toEqual([]);
  });
  it('บรรทัดยาวใกล้กัน จำนวนบรรทัดเท่าเดิม', () => {
    const t = 'ขอบคุณสำหรับทุกวันที่ทำงานด้วยกัน แวะมาหากันบ้างนะ', a = TC.wrap(m, t, 470), b = TC.balance(m, t, 470);
    expect(b).toHaveLength(a.length);
    const gap = (L) => Math.max(...L.map(m)) - Math.min(...L.map(m));
    expect(gap(b)).toBeLessThan(gap(a));
  });
  it('ข้อความยาวการ์ดยืดตาม ไม่ล้น · ช่องว่างไม่ทิ้งบรรทัดเปล่า', () => {
    const mm = (t, st) => Array.from(t).length * st.s * 0.5;
    const s = TC.layout(mm, { title: 'หัว', to: '', msg: 'สั้น', from: '', date: '24 ธ.ค. 2569' });
    expect(s.rows.map((r) => r.k)).toEqual(['title', 'msg', 'foot']);
    expect(s).toMatchObject({ w: 1080, h: 1200 });
    const l = TC.layout(mm, { title: 'หัวการ์ด '.repeat(4), to: 'ทุกคน', msg: 'ขอบคุณมากนะทุกคน '.repeat(9), from: 'หัวหน้า', date: '24 ธ.ค. 2569' });
    expect(l.h).toBeGreaterThan(1200);
    expect(l.rows.at(-1).y + 23).toBeLessThan(l.h);
    for (let i = 1; i < l.rows.length; i++) expect(l.rows[i].y).toBeGreaterThan(l.rows[i - 1].y);
  });
  it('อยู่ในหน้าประกาศของหัวหน้า ไม่บันทึกขึ้นระบบ', () => {
    const page = read('announce/index.html'), src = read('announce/card.js');
    expect(page).toContain('<script src="card.js"></script>');
    expect(page.indexOf('id="b-card"')).toBeGreaterThan(page.indexOf('id="head" hidden'));
    expect(src).not.toMatch(/TeamDB|supabase|fetch\(|\.rpc\(/);
  });
});
