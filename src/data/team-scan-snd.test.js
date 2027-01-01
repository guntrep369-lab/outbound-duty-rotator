/** public/team/scan/scan-snd.js — เสียงเตือนกับเสียงพูดต้องไม่ทับกัน ไม่งั้นคนฟังไม่ออก */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-voice.js';
import '../../public/team/scan/scan-dev.js';

const code = readFileSync('public/team/scan/scan-snd.js', 'utf8');
let log, talk, S, t0;
/** เครื่องจำลอง: จดว่าไซเรนดังตอนไหน พูดอะไรตอนไหน · พูดหนึ่งประโยคใช้เวลา len ms (0 = เครื่องไม่เคยบอกว่าพูดจบ) */
function mk(len, lang, rec) {
  const at = () => Date.now() - t0, param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }), node = () => ({ connect: (x) => x, gain: param(), frequency: param(), threshold: param(), ratio: param(), attack: param(), release: param(), start() {}, stop() {} });
  const w = {
    localStorage: { getItem: () => null, setItem() {} }, navigator: {},
    AudioContext: class { constructor() { this.state = 'running'; this.currentTime = 0; } createOscillator() { const o = node(); o.start = () => { const l = log[log.length - 1]; if (!l || l[0] !== 'beep' || l[1] !== at()) log.push(['beep', at()]); }; return o; } createGain() { return node(); } createDynamicsCompressor() { return node(); }
      decodeAudioData(b) { return b === 'เสีย' ? Promise.reject(new Error('x')) : Promise.resolve({ length: 1000, getChannelData: () => [b] }); }
      createBuffer(c, n) { const l = []; return { l, duration: n / 1000, getChannelData: () => ({ set: (x) => l.push(x[0]) }) }; }
      createBufferSource() { let t = 0; const o = { connect() {}, start(s) { const go = () => { log.push(['rec', at(), o.buffer.l.join('+')]); t = setTimeout(() => { t = 0; log.push(['end', at()]); o.onended(); }, o.buffer.duration * 1000); }; t = setTimeout(go, s * 1000); }, stop() { if (t) { clearTimeout(t); t = 0; log.push(['cut', at()]); } } }; return o; } },
    ScanVoice: rec,
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    speechSynthesis: { getVoices: () => (lang ? [{ lang }] : []), cancel() { if (talk) { clearTimeout(talk); talk = 0; log.push(['cut', at()]); } }, speak(u) { log.push(['say', at(), u.text, u.rate]); if (len) talk = setTimeout(() => { talk = 0; log.push(['end', at()]); u.onend(); }, len); } },
  };
  new Function('window', code)(w); return w.ScanSnd;
}
const REC = (o) => Object.assign({ on: () => true, parts: globalThis.ScanVoice.parts, bytes: (k) => Promise.resolve(k), load: () => Promise.resolve() }, o);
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

describe('เสียงพูดที่อัดไว้', () => {
  const V = globalThis.ScanVoice;
  it('รอเสียงเตือนจบแล้วพูด ต่อคำเป็นประโยคเดียว · ไซเรนรอจนพูดจบ แม้เครื่องไม่มีเสียงไทยเลย', async () => {
    S = mk(0, '', REC()); expect(S.talks()).toBe(true); S.play('bad'); S.say('ผิดไซซ์ ต้อง 6 ฟุต'); S.siren(() => true); await vi.advanceTimersByTimeAsync(5000); S.hush();
    const [say] = log.filter((l) => l[0] === 'rec'), [end] = times('end'); expect(say[2]).toBe('ผิดไซซ์+ต้อง 6 ฟุต'); expect(say[1]).toBeGreaterThanOrEqual(750); expect(say[1]).toBeLessThan(900); expect(end - say[1]).toBe(2000); expect(times('beep').filter((x) => x > 0 && x < end)).toEqual([]); expect(times('beep').length).toBeGreaterThanOrEqual(3);
  });
  it('ยิงรัว ๆ ได้ยินแค่ตัวล่าสุด · ยิงระหว่างพูดตัดทันที · ปิดเสียงพูดแล้วเงียบ', async () => {
    S = mk(900, 'th-TH', REC()); S.play('ok', 1); S.say('5'); await vi.advanceTimersByTimeAsync(80); S.play('ok', 2); S.say('4'); await vi.advanceTimersByTimeAsync(400); S.play('done'); S.say('ครบ'); await vi.advanceTimersByTimeAsync(3000);
    expect(log.filter((l) => l[0] === 'rec').map((l) => l[2])).toEqual(['4', 'ครบ']); expect(kinds()).toMatch(/rec cut beep.* rec end$/); expect(times('say')).toEqual([]);
    log = []; S.set({ vox: false }); S.play('ok', 1); S.say('3'); await vi.advanceTimersByTimeAsync(2000); expect(kinds()).toBe('beep');
  });
  it('คำที่ไม่ได้อัด ไฟล์ยังไม่มา หรือคลิปเสีย ใช้เสียงของเครื่องแทน ไม่เงียบ', async () => {
    for (const [rec, t] of [[REC(), 'ต้อง 200 ซม.'], [REC({ on: () => false, load: () => Promise.reject(new Error('x')) }), 'เกินจำนวน'], [REC({ bytes: () => Promise.reject(new Error('x')) }), 'เกินจำนวน'], [REC({ bytes: () => Promise.resolve('เสีย') }), 'เกินจำนวน']]) {
      log = []; S = mk(900, 'th-TH', rec); S.play('warn'); S.say(t); await vi.advanceTimersByTimeAsync(3000); expect(log.filter((l) => l[0] === 'say').map((l) => l[2]), t).toEqual([t]); expect(times('rec')).toEqual([]);
    }
  });
  it('ไฟล์เสียงตรงกับตาราง: ขนาดเท่ากัน ทุกคำเริ่มที่ต้นเฟรม mp3 ไม่หั่นกลางคำ', async () => {
    const b = readFileSync('public/team/scan/' + V.FILE); expect(b.length).toBe(V.SIZE); expect(b.length).toBeLessThan(1.5e6);
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) });
    for (const k of V.keys()) { const x = new Uint8Array(await V.bytes(k)); expect([x[0], x[1] & 0xe0], k).toEqual([0xff, 0xe0]); expect(x.length % 144, k).toBe(0); expect(x.length / 6000, k).toBeGreaterThan(0.3); expect(x.length / 6000, k).toBeLessThan(4); }
  });
  it('ทุกประโยคที่โค้ดสั่งพูด มีเสียงที่อัดไว้', () => {
    const src = (f) => readFileSync('public/team/' + f, 'utf8'), core = src('scan/scan-core.js'), miss = [], need = (t) => { if (!V.parts(t)) miss.push(t); };
    for (let i = 1; i <= 40; i++) [String(i), i + ' ชิ้น', i + ' ใบ', 'กล่องที่ ' + i].forEach(need);
    for (let i = 1; i <= 12; i++) ['ช่อง ' + i, 'ช่อง ' + i + ' ครบ', 'ช่อง ' + i + ' ยังไม่ครบ', 'ช่อง ' + i + ' เหลือของพิเศษ', 'ผิดช่อง ต้องช่อง ' + i].forEach(need);
    ['XS', 'S', 'M', 'L', 'L1', 'L2', 'L3', 'XL', 'XL1'].forEach((b) => ['กล่อง ' + b, 'ต้องใช้กล่อง ' + b].forEach(need)); ['3', '3.5', '4', '5', '6', '7'].forEach((f) => need('ผิดไซซ์ ต้อง ' + f + ' ฟุต'));
    ['QA', 'Return'].forEach((s) => ['เอาออก ไปเบิกที่ ' + s, 'ของ ' + s + ' ใช่ไหม'].forEach(need)); ['เอาออก ไปเบิกที่ QA หรือ Return', 'ยิงของชิ้นแรก', 'ใบนี้เพิ่งยกเลิก', 'ช่อง 3 ใบนี้เพิ่งเลื่อนส่ง'].forEach(need);
    const said = core.split('\n').flatMap((l) => (l.match(/out\(st, '\w+',.*?\}\)?, '([^']+)'[),]/g) || []).map((x) => x.match(/'([^']+)'[),]$/)[1])); expect(said.length).toBeGreaterThan(5); said.filter((t) => !/ $/.test(t)).forEach(need);
    ['scan/scan-pad.js', 'scan/scan-head.js', 'pick/pick-desk.js', 'pick/pick-sheet.js'].forEach((f) => (src(f).match(/(?:Snd\.say\(|beep\('\w+', )'([^']+)'\)/g) || []).forEach((x) => need(x.match(/'([^']+)'\)$/)[1])));
    expect(miss).toEqual([]);
  });
  it('หน้ายิงตรวจเก็บไฟล์เสียงลงเครื่องด้วย เปิดตอนไม่มีเน็ตก็ยังพูด · จุดพิมพ์โหลดเสียงก่อนตัวเล่น', () => {
    const scan = readFileSync('public/team/scan/index.html', 'utf8'), pick = readFileSync('public/team/pick/index.html', 'utf8'), l = globalThis.ScanDev.files([], 'https://x.test/team/scan/', '', scan);
    expect(l).toContain('https://x.test/team/scan/' + V.FILE); expect(l).toContain('https://x.test/team/scan/scan-voice.js');
    for (const h of [scan, pick]) { expect(h.indexOf('scan-voice.js')).toBeGreaterThan(0); expect(h.indexOf('scan-voice.js')).toBeLessThan(h.indexOf('scan-snd.js')); }
  });
});
