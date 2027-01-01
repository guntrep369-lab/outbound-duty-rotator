/** public/team/scan/scan-snd.js — เสียงเตือนกับเสียงพูดต้องไม่ทับกัน ไม่งั้นคนฟังไม่ออก */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../public/team/scan/scan-core.js';

const code = readFileSync('public/team/scan/scan-snd.js', 'utf8');
let log, talk, S, t0;
/** เครื่องจำลอง: จดว่าไซเรนดังตอนไหน พูดอะไรตอนไหน · พูดหนึ่งประโยคใช้เวลา len ms (0 = เครื่องไม่เคยบอกว่าพูดจบ) */
function mk(len, lang) {
  const at = () => Date.now() - t0, param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }), node = () => ({ connect: (x) => x, gain: param(), frequency: param(), threshold: param(), ratio: param(), attack: param(), release: param(), start() {}, stop() {} });
  const w = {
    localStorage: { getItem: () => null, setItem() {} }, navigator: {},
    AudioContext: class { constructor() { this.state = 'running'; this.currentTime = 0; } createOscillator() { const o = node(); o.start = () => { const l = log[log.length - 1]; if (!l || l[0] !== 'beep' || l[1] !== at()) log.push(['beep', at()]); }; return o; } createGain() { return node(); } createDynamicsCompressor() { return node(); } },
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    speechSynthesis: { getVoices: () => (lang ? [{ lang }] : []), cancel() { if (talk) { clearTimeout(talk); talk = 0; log.push(['cut', at()]); } }, speak(u) { log.push(['say', at(), u.text, u.rate]); if (len) talk = setTimeout(() => { talk = 0; log.push(['end', at()]); u.onend(); }, len); } },
  };
  new Function('window', code)(w); return w.ScanSnd;
}
const kinds = () => log.map((l) => l[0]).join(' '), times = (k) => log.filter((l) => l[0] === k).map((l) => l[1]);
beforeEach(() => { vi.useFakeTimers(); t0 = Date.now(); log = []; talk = 0; });
afterEach(() => { vi.useRealTimers(); });

describe('เสียงพูดกับเสียงเตือนไม่ทับกัน', () => {
  it('ผิด: ไซเรนจบก่อนแล้วค่อยพูด · ไซเรนรอบถัดไปรอให้พูดจบ แล้ววนต่อจนกว่าจะเอาออก', () => {
    S = mk(2000, 'th-TH'); let lock = true; S.play('bad'); S.say('ผิดไซซ์ ต้อง 6 ฟุต'); S.siren(() => lock);
    vi.advanceTimersByTime(8000); const [say] = times('say'), [end] = times('end'), b = times('beep');
    expect(say).toBeGreaterThanOrEqual(720); expect(say).toBeLessThan(900); expect(b.filter((x) => x > 0 && x < end)).toEqual([]); expect(b.length).toBeGreaterThanOrEqual(4);
    expect(b[1] - end).toBeLessThan(300); expect(b[3] - b[2]).toBeGreaterThanOrEqual(1400); expect(b[3] - b[2]).toBeLessThan(1700);
    lock = false; vi.advanceTimersByTime(300); const n = log.length; vi.advanceTimersByTime(5000); expect(log.length).toBe(n);
  });
  it('เครื่องที่ไม่บอกว่าพูดจบ ไซเรนก็กลับมาเอง · เครื่องที่ไม่มีเสียงไทย ไซเรนวนตามปกติ', () => {
    S = mk(0, 'th-TH'); S.play('bad'); S.say('เกินจำนวน'); S.siren(() => true); vi.advanceTimersByTime(7000); expect(times('beep')[1]).toBeLessThan(5100); expect(times('beep').length).toBeGreaterThanOrEqual(2); S.hush();
    log = []; t0 = Date.now(); S = mk(0, 'en-US'); S.play('bad'); S.say('เกินจำนวน'); S.siren(() => true); vi.advanceTimersByTime(4700); expect(kinds()).toBe('beep beep beep beep'); S.hush();
  });
  it('ยิงตัวใหม่ก่อนพูด = ไม่พูดของเก่า · ยิงระหว่างพูด = ตัดไปพูดของใหม่', () => {
    S = mk(900, 'th-TH'); S.play('ok', 1); S.say('5'); vi.advanceTimersByTime(80); S.play('ok', 2); S.say('4'); vi.advanceTimersByTime(300); expect(log.filter((l) => l[0] === 'say').map((l) => l[2])).toEqual(['4']);
    S.play('done'); S.say('ครบ'); vi.advanceTimersByTime(2000); expect(kinds()).toMatch(/say cut beep.* say end$/); expect(log.filter((l) => l[0] === 'say').map((l) => l[2])).toEqual(['4', 'ครบ']);
  });
  it('ยิงถูก พูดแค่เลขที่เหลือทั้งใบ ตรงกับเลขใหญ่บนจอ นับถอยหลังจนครบ', () => {
    const C = globalThis.ScanCore, db = C.create({ products: { PIL: { n: 'หมอน' }, BED5: { n: 'ที่นอน 5' } }, cartons: [], labels: [{ id: 'K1', code: 'K1', so: 'SO-1', car: 'KEX', day: '2026-12-28', items: [{ s: 'PIL', q: 2 }, { s: 'BED5', q: 1 }] }] }), st = C.station('a', 'โต๊ะ 1');
    let t = Date.parse('2026-12-28T03:00:00Z'); const r = ['K1', 'PIL', 'PIL', 'BED5'].map((k) => C.scan(db, st, k, t += 1000));
    expect(r.map((x) => x.say)).toEqual(['3 ชิ้น', '2', '1', 'ครบ']); expect(r.slice(1, 3).map((x) => x.view.t)).toEqual(['อีก 2 ชิ้น', 'อีก 1 ชิ้น']);
  });
  it('พูดช้ากว่าปกติ ไม่เร่ง · ปิดเสียงพูดแล้วเงียบ แต่ไซเรนยังดัง', () => {
    S = mk(500, 'th-TH'); S.play('warn'); S.say('ยิงใบก่อน'); vi.advanceTimersByTime(1000); expect(log.find((l) => l[0] === 'say')[3]).toBeLessThan(1);
    log = []; S.set({ vox: false }); S.play('bad'); S.say('ผิด'); vi.advanceTimersByTime(2000); expect(kinds()).toBe('beep');
  });
});
