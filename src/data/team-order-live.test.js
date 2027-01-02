/** public/team/orders/ord-race.js + ord-peek.js — แข่งกับรถ กล่องปิดเอง แตะเห็นของ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
await import('../../public/team/scan/scan-core.js'); await import('../../public/team/orders/ord-race.js'); await import('../../public/team/orders/ord-peek.js');

const R = globalThis.OrdRace, K = globalThis.OrdPeek, D = '2027-01-04', at = (h) => Date.parse(D + 'T' + h + ':00+07:00'), iso = (h) => new Date(at(h)).toISOString();
const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8'), css = read('orders/orders.css'), app = read('orders/ord-app.js');
const orders = (all, done, o) => Array.from({ length: all }, (_, i) => ({ k: 'K' + i, live: true, st: i < done ? 'done' : 'wait', need: [], in_at: iso('09:00'), ...o }));
const run = (all, done, now, o) => R.run(orders(all, done), { now: at(now), day: D, today: D, t: '15:00', ok: false, ...o });

describe('แข่งกับรถ', () => {
  it('น้องกล่อง = แพ็กไปกี่ส่วน รถ = เวลาผ่านไปกี่ส่วน นับจากไฟล์เข้าถึงรถออก', () => { const r = run(100, 40, '12:00'); expect(r.g).toBe(0.4); expect(r.f).toBe(0.5); expect(r.lag).toBe(10); expect(r).toMatchObject({ say: 'ช้ากว่ารถ 10 ใบ', k: 'wr' }); });
  it('แพ็กนำรถ = เขียว · ไล่เลี่ยกันไม่ต้องบอก · ครึ่งแรกของเวลายังไม่เป็นสีเตือน', () => { expect(run(100, 70, '12:00')).toMatchObject({ say: 'เร็วกว่ารถ 20 ใบ', k: 'ok' }); expect(run(100, 49, '12:00').say).toBe(''); expect(run(100, 45, '12:00').say).toBe(''); expect(run(100, 0, '11:00')).toMatchObject({ say: 'ช้ากว่ารถ 33 ใบ', k: 'no' }); });
  it('ความเร็วตอนนี้ทันอยู่แล้ว ไม่ขึ้นว่าช้า (ไม่พูดขัดกับคำเตือนเดิม)', () => expect(run(100, 10, '12:00', { ok: true })).toMatchObject({ say: '', k: 'no', f: 0.5 }));
  it('ไม่ตั้งเวลารถ วันเก่า ไม่มีออเดอร์ = ไม่มีรถ ไม่พัง', () => { expect(run(10, 3, '12:00', { t: '' })).toMatchObject({ g: 0.3, f: null, say: '' }); expect(run(10, 3, '12:00', { today: '2027-01-05' }).f).toBe(null); expect(run(0, 0, '12:00')).toMatchObject({ g: 0, f: null, say: '' }); });
  it('แพ็กครบหรือเลยเวลารถแล้ว ไม่มีคำช้าเร็ว', () => { expect(run(10, 10, '12:00').say).toBe(''); expect(run(10, 2, '16:00')).toMatchObject({ f: 1, say: '' }); });
  it('ยกเลิก เลื่อน ไม่นับ', () => { const l = orders(10, 5).concat(orders(30, 0, { live: false, st: 'cancel' })); expect(R.run(l, { now: at('12:00'), day: D, today: D, t: '15:00' }).g).toBe(0.5); });
  it('ไฟล์เข้าตั้งแต่เมื่อวาน รถเย็นนับจาก 08:00 · ไม่รู้เวลาไฟล์ก็นับจาก 08:00', () => { const o = { now: at('11:30'), day: D, today: D, t: '15:00' }; expect(R.run(orders(4, 0, { in_at: '2027-01-03T09:00:00Z' }), o).f).toBe(0.5); expect(R.run(orders(4, 0, { in_at: '' }), o).f).toBe(0.5); });
  it('รถที่ออกพรุ่งนี้เช้า นับข้ามคืนจากตอนไฟล์เข้า', () => { const r = R.run(orders(10, 2, { in_at: iso('16:00') }), { now: Date.parse('2027-01-05T00:00:00+07:00'), day: '2027-01-05', today: '2027-01-05', t: '08:00' }); expect(r.f).toBe(0.5); expect(r.say).toBe('ช้ากว่ารถ 3 ใบ'); });
  it('เส้นแข่งเป็นภาพอย่างเดียว โปรแกรมอ่านจอข้าม · ไม่มีเวลารถก็ไม่มีรูปรถ', () => { const h = R.html(run(100, 40, '12:00'), false, true); expect(h).toContain('aria-hidden="true"'); expect(h).toContain('--g:0.4;--f:0.5'); expect(h).toContain('<svg'); expect(h).toContain('rc wr'); expect(R.html(run(10, 3, '12:00', { t: '' }), false, false)).not.toContain('<svg'); });
});

describe('กล่องปิดเอง', () => {
  const l = (...done) => ['A', 'B', 'C', 'D'].map((k) => ({ k, st: done.includes(k) ? 'done' : 'wait', need: [] })), by = (x) => (k) => x.find((o) => o.k === k), ks = (x) => x.map((o) => o.k).join('');
  it('เปิดหน้าครั้งแรกไม่เล่น · ใบที่เพิ่งครบเล่นใบเดียว ครบเวลาแล้วจบเอง', () => { const s = R.sealer(); s.see(l('A'), 'd', 0); expect(s.has('A')).toBe(false); s.see(l('A', 'B'), 'd', 100); expect([s.has('A'), s.has('B')]).toEqual([false, true]); expect(s.age('B', 400)).toBe(300); expect(s.next(100)).toBe(R.HOLD); s.see(l('A', 'B'), 'd', 100 + R.HOLD); expect(s.has('B')).toBe(false); expect(s.next(5000)).toBe(0); });
  it('แถวอยู่ที่เดิมตอนเล่น ทั้งช่องที่กรองออกและช่องที่ย้ายลงล่าง', () => { const s = R.sealer(), n = l('B'); s.see(l(), 'd', 0); s.see(n, 'd', 10); expect(ks(s.keep([n[0], n[2], n[3]], ['A', 'B', 'C', 'D'], by(n)))).toBe('ABCD'); expect(ks(s.keep([n[0], n[2], n[3], n[1]], ['A', 'B', 'C', 'D'], by(n)))).toBe('ABCD'); });
  it('กลุ่มที่ปักหมุดไม่รับใบที่ไม่ได้ปักไว้เข้ามา', () => { const s = R.sealer(), n = l('B', 'C'); s.see(l(), 'd', 0); s.see(n, 'd', 10); const seq = ['C', 'A', 'B', 'D']; expect(ks(s.keep([], seq, by(n), true))).toBe(''); expect(ks(s.keep([n[2]], seq, by(n), true))).toBe('C'); });
  it('ใบสุดท้ายของรายการ และสองใบติดกัน ก็ไม่หลุดที่', () => { const s = R.sealer(), n = l('C', 'D'); s.see(l(), 'd', 0); s.see(n, 'd', 10); expect(ks(s.keep([n[0], n[1]], ['A', 'B', 'C', 'D'], by(n)))).toBe('ABCD'); });
  it('เปลี่ยนวัน จอไม่ได้เปิดดู มาทีเดียวหลายใบ หัวหน้ากดให้ผ่าน ยังมีเรื่องค้าง = ไม่เล่น', () => {
    let s = R.sealer(); s.see(l(), 'd1', 0); s.see(l('A'), 'd2', 10); expect(s.has('A')).toBe(false); s = R.sealer(); s.see(l(), 'd', 0); s.see(l('A'), 'd', 10, true); expect(s.has('A')).toBe(false);
    const many = (st) => Array.from({ length: R.MANY + 1 }, (_, i) => ({ k: 'K' + i, st, need: [] })); s = R.sealer(); s.see(many('wait'), 'd', 0); s.see(many('done'), 'd', 10); expect(s.next(10)).toBe(0);
    s = R.sealer(); s.see(l(), 'd', 0); s.see(l('A', 'B').map((o) => (o.k === 'A' ? { ...o, pass: true } : o.k === 'B' ? { ...o, need: [{ k: 'chg' }] } : o)), 'd', 10); expect(s.next(10)).toBe(0);
  });
  it('ถอยกลับมาไม่เสร็จ = หยุดทันที', () => { const s = R.sealer(); s.see(l(), 'd', 0); s.see(l('A'), 'd', 10); s.see(l(), 'd', 20); expect(s.has('A')).toBe(false); });
});

describe('แตะเห็นของ', () => {
  it('การ์ดติดท้ายชื่อที่ชี้ แม้ช่องจำนวนอยู่ไกลสุดจอ · พ้นชื่อยาวของแถวข้าง ๆ แต่ไม่ไกลเกิน · จะบังจำนวน = ไปหลังช่องจำนวน', () => { const q = { left: 1500, right: 1560 }; expect(K.beside(900, [850, 700], 224, q)).toBe(900); expect(K.beside(900, [980], 224, q)).toBe(980); expect(K.beside(900, [1300], 224, q)).toBe(1060); expect(K.beside(900, [980], 224, { left: 1100, right: 1160 })).toBe(1160); expect(K.beside(900, [], 224, null)).toBe(900); });
  const u = (items, got, st) => ({ st: st || 'wait', items, got: got || {} }), o = (use, x) => ({ live: true, left: true, use, items: [], ...x });
  it('นับเฉพาะชิ้นที่ยังไม่ได้ใส่กล่อง ทุกขนส่ง', () => { const l = [o([u([{ s: 'P', q: 2 }]), u([{ s: 'P', q: 1 }], {}, 'done')]), o([u([{ s: 'P', q: 4 }], { P: 3 }, 'hold')]), o([u([{ s: 'P', q: 9 }], {}, 'done')], { left: false }), o([u([{ s: 'P', q: 9 }], {}, 'cancel')], { live: false }), o([u([{ s: 'X', q: 5 }])])]; expect(K.need(l, 'P')).toEqual({ n: 3, o: 2 }); });
  it('ออเดอร์ที่ยังไม่มีใบ นับจากรายการ · จำนวนที่ยังไม่รู้ไม่ทำให้พัง', () => { expect(K.need([o([], { items: [{ s: 'P', q: 2 }, { s: 'Q' }] })], 'P')).toEqual({ n: 2, o: 1 }); expect(K.need([o([], { items: [{ s: 'Q' }] })], 'Q')).toEqual({ n: 0, o: 0 }); });
  it('ของเบิก QA นับแยกจากของใหม่', () => { const l = [o([u([{ s: 'P#QA', q: 1 }, { s: 'P', q: 2 }])])]; expect(K.need(l, 'P#QA').n).toBe(1); expect(K.need(l, 'P').n).toBe(2); });
});

describe('ในหน้า', () => {
  it('ลดการเคลื่อนไหวแล้วทุกอย่างนิ่ง · การ์ดรูปไม่บังการกด · มือถือแตะแถวยังเปิดรายละเอียด', () => { const m = css.split('@media (prefers-reduced-motion:reduce)').pop(); expect(m).toMatch(/\.rc \*/); expect(m).toMatch(/\.seal/); expect(css).toMatch(/\.oo \.pv\{[^}]*pointer-events:none/); expect(read('orders/ord-peek.js')).toContain("e.pointerType !== 'mouse'"); });
  it('ชื่อชิ้นส่วนของกล่องไม่ชนกับคลาสอื่นในหน้า (.fr คือของแถม เคยทำฝากล่องเป็นสีเทา)', () => { const line = read('orders/ord-line.js'), used = [...line.match(/done: '[^\n]*?', warn/)[0].matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')).filter((c) => c !== 'f'); expect([...new Set(used)]).toEqual(['bxl', 'bxr', 'bxt']); used.forEach((c) => css.split('}').filter((r) => new RegExp('\\.' + c + '\\b').test(r)).forEach((r) => expect(r).toMatch(/\.(si|seal) \.bx/))); });
  it('คำเตือนเดิมมาก่อนคำว่าช้าเร็ว', () => { const i = (s) => app.indexOf(s); expect(i("'อาจไม่ทัน ' + v.short")).toBeLessThan(i('rc.say')); expect(i("'เลยเวลารถ' :")).toBeLessThan(i('rc.say')); });
});
