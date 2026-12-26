/** public/team/scan/scan-key.js + scan-view.js — เครื่องยิงทุกแบบ บาร์โค้ดที่พิมพ์เอง และจอที่วาด */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-key.js';
import '../../public/team/scan/scan-view.js';

const K = globalThis.ScanKey, C = globalThis.ScanCore, V = globalThis.ScanView;

/** นาฬิกาจำลอง: เดินเวลาแล้วตัวตั้งเวลาทำงานตามลำดับ */
function rig() {
  let t = 0, q = [], id = 0; const got = [];
  const m = K.machine({ done: (c, i) => got.push([c, i.end, i.th]), now: () => t, timer: (f, ms) => { q.push({ id: ++id, at: t + ms, f }); return id; }, clear: (x) => { q = q.filter((y) => y.id !== x); } });
  const go = (ms) => { const end = t + ms; for (;;) { const n = q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!n) break; q = q.filter((x) => x !== n); t = n.at; n.f(); } t = end; };
  const keys = (s, ms) => Array.from(s).forEach((c) => { go(ms); m.push(c, c, 'ปุ่ม'); });
  return { m, go, keys, got };
}

describe('ตัวรวมตัวอักษร', () => {
  it('มี Enter ปิดท้าย', () => { const r = rig(); r.keys('KEX000123', 8); r.m.end('Enter'); r.go(500); expect(r.got).toEqual([['KEX000123', 'Enter', false]]); });
  it('ไม่มี Enter: หยุดนิ่งแล้วจบเอง ยิงติดกันสองครั้งแยกถูก', () => { const r = rig(); r.keys('KEX000123', 8); r.go(200); r.keys('BED9990000015', 8); r.go(200); expect(r.got.map((x) => x[0])).toEqual(['KEX000123', 'BED9990000015']); });
  it('คนพิมพ์มือช้า ๆ ไม่ถือว่ายิง และไม่ค้างไปปนกับครั้งถัดไป', () => { const r = rig(); r.keys('ABC123', 200); r.go(600); expect(r.got).toEqual([]); r.keys('KEX000123', 8); r.m.end('Enter'); expect(r.got.map((x) => x[0])).toEqual(['KEX000123']); });
  it('Android ส่งทั้งก้อน / ส่งแบบยังพิมพ์ไม่จบ', () => {
    const r = rig(); r.m.push('TEST01', 'TEST01', 'ข้อความ'); r.go(200); 'T,TE,TEST0,TEST02'.split(',').forEach((s) => { r.go(10); r.m.set(s, 'ข้อความ'); }); r.go(200);
    expect(r.got.map((x) => x[0])).toEqual(['TEST01', 'TEST02']);
  });
  it('แป้นเครื่องเป็นไทย แปลงกลับ', () => { const r = rig(); r.keys('ธำหะ', 5); r.m.end('Enter'); expect(r.got).toEqual([['TEST', 'Enter', true]]); });
});

describe('ปุ่มจริงที่กด', () => {
  const k = (code, key, shift) => K.fromKey({ code, key, shiftKey: !!shift, getModifierState: () => false });
  it('อ่านจากตำแหน่งปุ่ม ไม่สนว่าแป้นภาษาอะไร', () => {
    expect([k('KeyA', 'ฟ'), k('KeyA', 'ฤ', true), k('Digit1', 'ๅ'), k('Digit1', '+', true), k('Digit5', 'ุ', true), k('Minus', 'ข'), k('Slash', 'ฝ'), k('Numpad7', '7')]).toEqual(['a', 'A', '1', '+', '5', '-', '/', '7']);
    expect(k('F5', 'F5')).toBe(null); expect(k('ArrowUp', 'ArrowUp')).toBe(null);
  });
  it('ตาราง Thai → Latin ครบทุกตัวอักษรและตัวเลขที่บาร์โค้ดใช้', () => { const low = K.fixTh('ฟิแกำดเ้รา่สทืนยๆพหะีอไป' + 'ัผ'); expect(new Set(low)).toEqual(new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZ')); expect(K.fixTh('ๅ/-ภถุึคตจ')).toBe('1234567890'); expect(K.fixTh('AB-12/3')).toBe('AB-12/3'); });
});

it('ชนิดของเลขที่ยิงได้', () => { expect([K.kindOf('8850999320021'), K.kindOf('1234'), K.kindOf('AB-1'), K.kindOf('https://x.y'), K.kindOf('ก1')].map((x) => x.split(' ')[0])).toEqual([K.ean('8850999320021') ? 'บาร์โค้ดสากล' : 'ตัวเลข', 'ตัวเลข', 'ตัวอักษรผสม', 'QR', 'อ่านเพี้ยน']); });

it('บาร์โค้ด Code 128: เลขตรวจถูก ความกว้างทุกตัวเท่ากัน', () => {
  const v = K.code128('CMD-GO'); expect(v[0]).toBe(104); expect(v[v.length - 1]).toBe(106); expect(v[v.length - 2]).toBe((104 + v.slice(1, -2).reduce((a, x, i) => a + x * (i + 1), 0)) % 103);
  expect(K.code128('ไทย')).toBe(null); expect(K.bar('ไทย')).toBe(''); expect(K.bar('TEST0001')).toContain('viewBox="0 0 ' + (20 + 11 * 10 + 13) + ' 50"');
});

describe('จอที่วาด', () => {
  const P = { B5: { n: 'ที่นอน A 5 ฟุต' }, B6: { n: 'ที่นอน A 6 ฟุต' }, PW: { n: 'หมอน B' }, BAD: { n: '<img src=x onerror=alert(1)>' } };
  const lab = (id, it, o) => ({ id, code: id, so: 'SO1', car: 'KEX', items: Object.entries(it).map(([s, q]) => ({ s, q })), ...o });
  const db = () => C.create({ products: P, cartons: ['S', 'M'], labels: [lab('T0001', { B5: 1, PW: 6 }, { note: '<b>x</b>' }), lab('T0002', { BAD: 1 }), lab('T0003', { PW: 1 }, { open: 'z', open_by: 'PDA 9' })] });
  it('ผิดไซซ์: เทียบสองรูป ปุ่มเดียว', () => { const d = db(), s = C.station('a', 'โต๊ะ 1'); C.scan(d, s, 'T0001', 1e12); C.scan(d, s, 'B6', 1e12); const h = V.stage(d, s, { role: 'staff' }); expect(h).toContain('k-bad'); expect(h).toContain('ต้องใช้'); expect(h.match(/data-scan="CMD-GO"/g)).toHaveLength(2); expect(h).not.toContain('พักไว้'); });
  it('นับเองขึ้นหลังยิงไปแล้ว 1 ชิ้น', () => { const d = db(), s = C.station('a', 'โต๊ะ 1'); C.scan(d, s, 'T0001', 1e12); expect(V.stage(d, s, {})).not.toContain('นับเอง'); C.scan(d, s, 'PW', 1e12); expect(V.stage(d, s, {})).toContain('data-act="many" data-k="PW"'); });
  it('ปุ่มเอามาทำต่อ · จับคู่ได้เฉพาะหัวหน้า', () => { const d = db(), s = C.station('a', 'โต๊ะ 1'); C.scan(d, s, 'T0003', 1e12); expect(V.stage(d, s, { role: 'staff' })).toContain('data-act="take" data-id="T0003"'); C.scan(d, s, '88500001', 1e12); expect(V.stage(d, s, { role: 'staff' })).not.toContain('data-act="match"'); expect(V.stage(d, s, { role: 'lead' })).toContain('data-code="88500001"'); });
  it('ข้อความจากไฟล์ไม่กลายเป็นโค้ดหน้าเว็บ', () => { const d = db(), s = C.station('a', 'โต๊ะ 1'); C.scan(d, s, 'T0002', 1e12); const a = V.stage(d, s, {}); C.scan(d, s, 'BAD', 1e12); C.scan(d, s, 'T0001', 1e12); const all = a + V.stage(d, s, {}); expect(all).not.toContain('<img'); expect(all).not.toContain('<b>x</b>'); });
  it('แยกช่อง: เลขช่องตัวใหญ่ ช่องที่ต้องวางขึ้นกรอบ · ผิดช่องเทียบสองเลข · แตะช่องที่มีใบได้ ช่องว่างแตะไม่ได้ · หมายเหตุในใบขึ้นให้เห็น', () => {
    const d = db(), s = C.station('a', 'โต๊ะ 1'); C.mode(d, s, 'wall', 1e12); let h = V.stage(d, s, {}); expect(h.match(/sc-sl e/g)).toHaveLength(12); expect(h).not.toContain('data-act="slot"');
    C.scan(d, s, 'T0001', 1e12); h = V.stage(d, s, {}); expect(h).toContain('<div class="sc-bign">1</div>'); expect(h).toContain('วางใบลงช่องนี้'); expect(h).toContain('&lt;b&gt;x&lt;/b&gt;'); expect(h.match(/data-act="slot"/g)).toHaveLength(1);
    C.scan(d, s, 'PW', 1e12); h = V.stage(d, s, {}); expect(h).toContain('วางช่องนี้'); expect(h).toContain('sc-sl t"'); expect(h).toContain('ไม่วางแล้ว'); expect(h).not.toContain('พิมพ์เลขเอง'); expect(V.stage(d, s, {})).toBe(h);
    C.scan(d, s, 'SLOT-05', 1e12); h = V.stage(d, s, {}); expect(h).toContain('หรือยิงป้ายช่อง 1'); expect(h.match(/sc-bign/g)).toHaveLength(2);
  });
  it('เลขเดียวหลายใบ: เห็นว่ามีใบอะไรบ้าง ใบเหมือนกันรวมเป็นปุ่มเดียว · แบ่งกล่องแล้วจอจบบอกของทีละกล่อง', () => {
    const T = (id, it, o) => lab(id, it, { code: 'XX-1', so: 'XX-1', car: 'รถบริษัท', truck: 'รถ 1', lab: 'ที่นอน', ...o }), d = C.create({ products: P, labels: [T('XX-1#T1', { B5: 1 }), T('XX-1#T2', { B5: 1 }), T('XX-1#TG', { PW: 2 }, { lab: 'ของแถม', multi: true })] }), s = C.station('a', 'โต๊ะ 1');
    C.scan(d, s, 'XX-1', 1e12); let h = V.stage(d, s, {}); expect(h.match(/data-act="pick"/g)).toHaveLength(2); expect(h).toContain('ที่นอน 2 ใบ'); expect(h).not.toContain('พักไว้');
    C.scan(d, s, 'PW', 1e12); h = V.stage(d, s, {}); expect(h).toContain('กล่องใหม่'); expect(h).toContain('ที่นอน รอตรวจ ×2'); expect(h).toContain('<span class="sc-car">รถ 1</span>'); C.scan(d, s, 'CMD-BOX', 1e12); C.scan(d, s, 'PW', 1e12); h = V.stage(d, s, {}); expect(h).toContain('กล่อง 1/2'); expect(h).toContain('กล่อง 2/2'); expect(h).toContain('2 กล่อง เขียนเลขกล่องด้วย');
  });
  it('ทุกเหตุการณ์มีชื่อไทย', () => { C.KINDS.concat(['items', 'late']).forEach((k) => expect(V.EV[k], k).toMatch(/[ก-๙]/)); });
});

it('ประวัติใบ: ขึ้นกล่องบอกว่ากล่องที่เท่าไร ไม่ใช่จำนวนชิ้น · ของพิเศษบอกว่าคนกดเอง', () => {
  const w = globalThis.ScanView.what; expect([w({ k: 'newbox', n: 2 }), w({ k: 'newbox' }), w({ k: 'hand', s: 'NOSKU-ABC', n: 2 }), w({ k: 'hand', s: 'BED1', n: 2 })]).toEqual(['ขึ้นกล่องที่ 2', 'ขึ้นกล่องใหม่', 'กดใส่แล้ว', 'นับเอง']);
  expect(readFileSync('public/team/scan/scan-head.js', 'utf8')).toContain("e.n > 1 && e.k !== 'newbox'");
});
