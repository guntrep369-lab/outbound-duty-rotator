/** สรุปรายวัน public/team/daily/ — นับไฟล์ ERP รวมกับออเดอร์ในระบบเรา ลงยอดในสมุดกะ และทำอีเมล (เลขทุกตัวสมมติ) */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { teamPg } from './team-pg.js';

const pub = path.resolve(__dirname, '../../public'), read = (f) => fs.readFileSync(path.join(pub, f), 'utf8'), win = {};
for (const f of ['wms-shifts.js', 'team/team-db.js', 'team/shiftlog/shiftlog.js', 'team/daily/daily-read.js', 'team/daily/daily-core.js', 'team/daily/daily-mail.js', 'team/daily/daily-demo.js']) new Function('window', read(f))(win);
const { DailyRead: R, DailyCore: K, DailyMail: M, DailyDemo: D } = win, DAY = '2030-01-31', H = ['หมายเลขออเดอร์ภายใน', 'บริษัทขนส่ง', 'จำนวน', 'สถานะ', 'สถานะขนส่ง', 'วันที่สร้าง', 'แพลตฟอร์ม', 'หมายเลขคำสั่งซื้อออนไลน์'];
const T0 = Date.parse(DAY + 'T10:00:00Z');                                            // 17:00 เวลาไทย
const row = (id, car, st, cs, o = {}) => [id, car, String(o.q ?? 1), st, cs, (o.d || DAY) + ' 09:00:00', o.ch || 'TikTok', o.on || ''];
const ord = (car, so, st, o = {}) => ({ car, so, st, day: DAY, use: [], trk: [], items: [{ q: 2 }], ...o });

describe('นับไฟล์ ERP', () => {
  const g = [H, row('1', 'Flash', 'ขนส่ง', 'รับสำเร็จแล้ว', { q: 2 }), row('2', 'Flash', 'ขนส่ง', 'รอรับ'), row('3', 'SPX', 'รอดำเนินการ', ''), row('4', 'SPX', 'ยกเลิก', ''), row('5', '', 'จัดส่งแล้ว', 'รอรับ', { ch: 'Shopee' })];
  it('แยกตามขนส่งกับสถานะ · รวมใบที่ยกเลิก · จำนวนชิ้นไม่รวมใบที่ยกเลิก', () => {
    const r = R.count([g]); expect(r).toMatchObject({ rows: 5, n: 5, dup: 0, day: DAY, from: DAY, pcs: 5, ch: { TikTok: 3, Shopee: 1 }, both: [] });
    expect(r.car).toEqual({ Flash: [1, 1, 0, 0], SPX: [0, 0, 1, 1], '': [0, 1, 0, 0] });
  });
  it('คอลัมน์สลับที่ มีแถวหัวเรื่องนำหน้า และสะกดสระอำสองแบบ ก็อ่านได้', () => {
    const f = g.map((r) => r.slice().reverse()); f[0] = f[0].map((x) => x.replace(/ำ/g, 'ํา')); expect(R.count([[['รายงาน'], [], ...f]])).toMatchObject({ n: 5, pcs: 5 });
  });
  it('ยกเลิกแล้วออกใหม่เลขเดิม = ออเดอร์เดียว · วางไฟล์เดิมสองครั้งยอดไม่เพิ่ม · แถวละสินค้าบอกจำนวนชิ้นไม่ได้', () => {
    const r = R.count([[H, row('1', 'Flash', 'ยกเลิก', ''), row('1', 'Flash', 'ขนส่ง', 'รอรับ')]]); expect(r).toMatchObject({ rows: 2, n: 1, dup: 1, pcs: 1 }); expect(r.car).toEqual({ Flash: [0, 1, 0, 0] });
    expect(R.count([g, g])).toMatchObject({ n: 5, car: R.count([g]).car }); expect(R.count([[H, row('1', 'Flash', 'ขนส่ง', 'รอรับ'), row('1', 'Flash', 'ขนส่ง', 'รอรับ')]]).pcs).toBe(null);
  });
  it('ขาดคอลัมน์ที่ต้องใช้ = บอกชื่อเฉพาะคอลัมน์นั้น · ไฟล์อื่น = ไม่ใช่ไฟล์ ERP', () => {
    const cut = (n) => g.map((r) => r.filter((x, i) => i !== n)); expect(R.count([cut(0)])).toEqual({ miss: ['หมายเลขออเดอร์ภายใน'] }); expect(R.count([cut(4)])).toEqual({ miss: ['สถานะขนส่ง'] });
    expect(R.count([cut(2)])).toMatchObject({ n: 5, pcs: null }); expect(R.count([[['SO', 'ชื่อ'], ['1', 'ก']]])).toEqual({ not: true }); expect(R.count([[]])).toEqual({ not: true });
  });
  it('ออเดอร์ของระบบเราที่โผล่ในไฟล์ ERP ถูกจับได้ · วันที่เป็นเลขของ Excel ก็อ่านออก', () => {
    const r = R.count([[H, row('1', 'Kerry Express', 'ขนส่ง', 'รอรับ', { on: 'so-9' }), row('2', 'SPX', 'ขนส่ง', 'รอรับ', { d: '2030-01-28' })]], { known: new Set(['SO-9']) }); expect(r.both).toEqual(['SO-9']); expect(r.from).toBe('2030-01-28');
    expect(R.day('47514.5')).toBe(new Date((47514 - 25569) * 864e5).toISOString().slice(0, 10)); expect(R.day('')).toBe('');
  });
});

describe('ยอดของวัน', () => {
  const list = [ord('KEX', 'A1', 'done'), ord('KEX', 'A2', 'wait'), ord('KEX', 'A3', 'cancel'), ord('KEX', 'A4', 'post'), ord('Best', 'B1', 'hold'), ord('Best', 'B2', 'wait', { ghost: true }), ord('รถบริษัท', 'C1', 'erp'), ord('รถบริษัท', 'C2', 'done', { day: '2030-01-30' }),
    ord('รถบริษัท', 'C3', 'done', { day: '2030-01-29', use: [{ day: '2030-01-29', to_day: DAY }] }), ord('Business Idea', 'D1', 'done')], picks = [{ orders: ['P1', 'p1', 'A1'] }, { orders: ['P2'] }];
  it('นับเฉพาะของวันนั้น · ใบที่เลื่อนมาเป็นของวันใหม่ · ไม่นับ JST กับใบที่แจ้งก่อนไฟล์เข้า · ไม่นับซ้ำกับ ERP', () => {
    const o = K.own(list, picks, DAY, ['D1']); expect(o).toEqual({ car: { KEX: [0, 1, 1, 1, 4], Best: [0, 0, 1, 0, 2], รถบริษัท: [0, 1, 0, 0, 2] }, pick: 2 });
    const e = { erp: { n: 100 } }; expect(K.total(e, o)).toBe(107); expect(K.wait(e, o).map((l) => l.id)).toEqual(['Business Idea']); expect(K.wait({ none: ['Business Idea'] }, o)).toEqual([]);
    expect(K.lines({ got: ['KEX'] }, o)[0].v).toEqual([1, 0, 1, 1, 4]); expect(o.car.KEX).toEqual([0, 1, 1, 1, 4]);
  });
  const c = (o) => ({ date: DAY, shift: 'morning', who: 'ต้น', emp: 'สมชาย ใจดี', now: T0, ...o }), own = { car: { KEX: [0, 4, 0, 1, 9] }, pick: 1 }, erp = { n: 100, pcs: 150, car: { Flash: [60, 40, 0, 0] }, ch: {}, t: T0 };
  it('ลงยอดรวมช่องเดิมของสมุดกะ · มียอดที่พิมพ์ไว้ = แก้ตัวเลข ชื่อคนลงคนแรกอยู่ครบ · ค่าเท่าเดิมไม่เขียนทับ', () => {
    const L = {}; K.save(L, c(), { erp }, own); expect(L['orders-' + DAY]).toEqual({ kind: 'orders', date: DAY, shift: 'morning', orders: 106, pieces: 159, by: 'ต้น', at: T0, acc: 'สมชาย ใจดี' });
    expect(L['daily-' + DAY]).toMatchObject({ kind: 'daily', n: 106, own: own.car, pick: 1, by: 'ต้น', acc: 'สมชาย ใจดี' });
    const was = L['orders-' + DAY]; K.save(L, c({ who: 'ฝน', now: T0 + 5 }), { note: 'x' }, own); expect(L['orders-' + DAY]).toBe(was); expect(L['daily-' + DAY]).toMatchObject({ by: 'ต้น', editedBy: 'ฝน', note: 'x', n: 106 });
    const M2 = { ['orders-' + DAY]: { kind: 'orders', date: DAY, shift: 'evening', orders: 90, pieces: 5, by: 'มะลิ', at: 1, acc: 'มะลิ ดี' } }; K.save(M2, c(), { erp }, own); expect(M2['orders-' + DAY]).toEqual({ kind: 'orders', date: DAY, shift: 'evening', orders: 106, pieces: 159, by: 'มะลิ', at: 1, acc: 'มะลิ ดี', editedBy: 'ต้น', editedAt: T0 });
    const N = {}; K.save(N, c(), { none: ['KEX'] }, own); expect(N['orders-' + DAY]).toBeUndefined();                                     // ยังไม่มีไฟล์ ERP = ยังไม่ลงยอด
    expect(win.ShiftLog.openItems(L, win.WmsShifts.DEFAULTS)).toEqual([]); expect(JSON.stringify(win.ShiftLog.month(L, DAY.slice(0, 7), win.WmsShifts.DEFAULTS))).not.toContain('daily');                                                                                                // ไม่ขึ้นเป็นงานค้าง
  });
  it('อีเมลผู้รับกับลิงก์สคริปต์', () => {
    expect(K.mails(' A@x.co, b@x.co;a@x.co\n')).toEqual(['a@x.co', 'b@x.co']); expect(['a@x.co', 'a@x', 'a b@x.co', '<a@x.co>'].map(K.isMail)).toEqual([true, false, false, false]);
    const id = 'AKfy' + 'x'.repeat(40); expect(['https://script.google.com/macros/s/' + id + '/exec', 'https://script.google.com/a/macros/x.co/s/' + id + '/exec'].every(K.isUrl)).toBe(true);
    for (const u of ['http://script.google.com/macros/s/' + id + '/exec', 'https://script.google.com.evil.co/macros/s/' + id + '/exec', 'https://script.google.com/macros/s/' + id + '/dev', 'https://evil.co/?https://script.google.com/macros/s/' + id + '/exec', '']) expect(K.isUrl(u), u).toBe(false);
  });
});

describe('อีเมล', () => {
  const erp = { ...R.count([D.sheet(DAY)]), t: T0 }, own = { car: { KEX: [0, 100, 2, 2, 130], Best: [0, 30, 0, 0, 40] }, pick: 1 }, log = {}; for (let i = 1; i < 8; i++) log['orders-' + K.shift(DAY, -i)] = { kind: 'orders', date: K.shift(DAY, -i), orders: 1500 + i };
  const e = { erp, note: 'รถเข้า <18:00>' }, d = K.mail(e, own, log, DAY, { now: T0 });
  it('แถวขนส่งรวมกันเท่ากับยอดรวม · ขนส่งชื่อเดียวกันของสองระบบเป็นแถวเดียว · ขนส่งที่ไฟล์ยังไม่มาถูกบอก', () => {
    const s = d.car.reduce((a, c) => a + c.h + c.w + c.p + c.x, 0); expect(s).toBe(K.total(e, own)); expect(s).toBe(erp.n + 135); expect(d.car.filter((c) => c.n === 'Kerry Express')).toHaveLength(1); expect(d.miss).toEqual(['Business Idea', 'Lunio']); expect(d.src.map((x) => x[1]).reduce((a, b) => a + b)).toBe(s); expect(d.hist).toHaveLength(7);
  });
  it.each(['en', 'th'])('ภาษา %s: ยอดรวมอยู่ในหัวข้อและเนื้อ · ข้อความจากคนถูกกันแล้ว · ขนาดไม่เกินที่ Gmail ตัด', (l) => {
    const h = M.page(d, l, { logo: 'cid:logo' }), n = K.total(e, own).toLocaleString('en-US'); expect(h).toContain(n); expect(M.subject(d, l)).toContain(n); expect(h).toContain('&lt;18:00&gt;'); expect(h).not.toContain('<18:00>'); expect(Buffer.byteLength(h)).toBeLessThan(90000);
    expect(h).not.toMatch(/undefined|NaN|\{\w\}|<script|\son\w+=/); expect(h).toContain('17:00'); expect(M.text(d, l)).toContain(n); expect(M.preheader(d, l).length).toBeGreaterThan(5);
  });
  it('ไม่มียอดเมื่อวาน = ไม่เทียบ · ไม่มีของค้าง ไม่มียอดย้อนหลัง ก็ไม่พัง', () => {
    const x = K.mail({ erp: { n: 2, car: { Flash: [2, 0, 0, 0] }, ch: {}, pcs: null, t: T0 }, none: K.SRC.map((s) => s.id) }, { car: {}, pick: 0 }, {}, DAY, { now: T0 }); expect(x.miss).toEqual([]); const h = M.page(x, 'en', { logo: 'x' }); expect(h).not.toMatch(/undefined|NaN|Infinity/); expect(h).not.toMatch(/yesterday/i);
    const all = K.mail({ erp: { n: 1, car: { Flash: [0, 0, 0, 1] }, ch: {}, pcs: null, t: T0 } }, { car: {}, pick: 0 }, {}, DAY, { now: T0 }); expect(M.page(all, 'th', { logo: 'x' })).not.toMatch(/undefined|NaN|Infinity/);
  });
});

/* สคริปต์ในกล่องเมล: จำลองของ Google แล้วรันไฟล์จริง */
describe('apps-script/daily-mail.gs', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../apps-script/daily-mail.gs'), 'utf8'), TOK = 'aaa.bbb.ccc';
  function box({ role = 'staff', cfg = { to: ['A@x.co', 'bad'], cc: ['a@x.co', 'c@x.co'] }, code = 200 } = {}) {
    const props = {}, sent = [], asked = []; const P = { getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, getProperties: () => ({ ...props }), getKeys: () => Object.keys(props), deleteProperty: (k) => { delete props[k]; } };
    const G = { Session: { getEffectiveUser: () => ({ getEmail: () => 'box@x.co' }) }, MailApp: { sendEmail: (m) => sent.push(m), getRemainingDailyQuota: () => 50 }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, PropertiesService: { getScriptProperties: () => P },
      Utilities: { formatDate: (t) => t.toISOString().slice(0, 10), newBlob: (b, t, n) => ({ n }), base64Decode: () => [] }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ setMimeType: () => t }) }, Logger: { log() {} },
      UrlFetchApp: { fetch: (u, o) => { asked.push([u, o]); return { getResponseCode: () => code, getContentText: () => JSON.stringify(u.includes('team_role') ? role : [{ v: cfg }]) }; } } };
    const post = new Function(...Object.keys(G), src + '\nreturn doPost;')(...Object.values(G)); return { sent, asked, props, call: (q) => JSON.parse(post({ postData: { contents: JSON.stringify({ token: TOK, ...q }) } })) };
  }
  const L = { op: 'send', id: DAY + ':1', date: DAY, subject: 'หัวข้อ\r\nBcc: z@x.co', html: M.page(K.mail({ erp: { ...R.count([D.sheet(DAY)]), t: T0 } }, { car: {}, pick: 0 }, {}, DAY, { now: T0 }), 'en', { logo: 'cid:logo' }), text: 'x', logo: 'iVBORw0' };
  it('ส่งไปหาผู้รับที่หัวหน้าตั้งไว้เท่านั้น · คนกดส่งรายชื่อมาเองไม่มีผล · ส่งซ้ำเลขเดิมไม่ออกอีก', () => {
    const b = box(); expect(b.call({ ...L, to: ['evil@x.co'] })).toMatchObject({ ok: true, to: 2 }); expect(b.sent).toHaveLength(1); expect(b.sent[0]).toMatchObject({ to: 'a@x.co', cc: 'c@x.co', name: 'HORIZON Outbound' }); expect(b.sent[0].subject).not.toMatch(/[\r\n]/); expect(b.sent[0].inlineImages.logo.n).toBe('logo.png');
    expect(b.call(L)).toMatchObject({ ok: true, dup: true }); expect(b.sent).toHaveLength(1); expect(b.call({ ...L, id: DAY + ':2' }).ok).toBe(true); expect(b.sent).toHaveLength(2);
    expect(b.asked.every(([u, o]) => u.startsWith('https://plqwgpjdjfscywqeimel.supabase.co/rest/v1/') && o.headers.Authorization === 'Bearer ' + TOK)).toBe(true);
  });
  it('คนนอกทีม ผู้ดู โลจิส บัตรหมดอายุ = ไม่ส่ง · ทดสอบได้เฉพาะหัวหน้า ส่งเข้ากล่องตัวเอง', () => {
    for (const role of [null, 'viewer', 'logis', '']) { const b = box({ role }); expect(b.call(L).ok, role).toBe(false); expect(b.sent).toHaveLength(0); }
    expect(box({ code: 401 }).call(L).error).toContain('ล็อกอินหมดอายุ'); expect(box().call({ ...L, token: 'x' }).ok).toBe(false);
    expect(box().call({ ...L, test: true }).ok).toBe(false); expect(box().call({ op: 'ping' }).ok).toBe(false); const h = box({ role: 'head' }); expect(h.call({ op: 'ping' })).toMatchObject({ ok: true, from: 'box@x.co' }); expect(h.call({ ...L, test: true }).ok).toBe(true); expect(h.sent[0].to).toBe('box@x.co');
  });
  it('เนื้ออีเมลแปลกปลอม ไม่มีผู้รับ หรือส่งเกินต่อวัน = ไม่ส่ง · ข้อความธรรมดาที่มีเครื่องหมาย = ไม่ถูกกันผิด', () => {
    const pad = 'x'.repeat(300); for (const html of ['<script>1</script>' + pad, '<img src=x onerror=a()>' + pad, '<a href="javascript:a()">' + pad, '<iframe>' + pad, 'สั้น']) { const b = box(); expect(b.call({ ...L, html }).ok, html.slice(0, 30)).toBe(false); expect(b.sent).toHaveLength(0); }
    expect(box().call({ ...L, html: '<p>รอบ on time = 18:00</p>' + pad }).ok).toBe(true); expect(box({ cfg: { to: [] } }).call(L).error).toContain('ผู้รับ'); expect(box().call({ ...L, id: 'x' }).ok).toBe(false);
    const b = box(); for (let i = 1; i < 13; i++) expect(b.call({ ...L, id: DAY + ':' + i }).ok).toBe(true); expect(b.call({ ...L, id: DAY + ':13' }).ok).toBe(false); expect(b.sent).toHaveLength(12);
  });
  it('กุญแจในไฟล์เป็นค่าสาธารณะเดียวกับ team-config.js · ไม่มีอีเมลของใครในไฟล์', () => {
    const cfg = read('team/team-config.js'); for (const k of ['TEAM_URL', 'TEAM_KEY']) expect(cfg).toContain(new RegExp(k + " = '([^']+)'").exec(src)[1]); expect(src).not.toMatch(/service_role|sb_secret|[\w.]+@[\w-]+\.\w+/);
  });
});

/* ผู้รับและลิงก์สคริปต์ตั้งได้เฉพาะหัวหน้า — โหมดซ้อมกับ Postgres จริงต้องตรงกัน */
describe('สิทธิ์ของก้อน daily/cfg', () => {
  const U = (n) => '00000000-0000-0000-0000-00000000000' + n, WHO = [['head', U(1), 'หัวหน้า'], ['lead', U(2), 'ฝน'], ['viewer', U(3), 'ผู้ดู'], ['staff', U(4), 'ต้น']], EMP = [{ name: 'สมชาย ใจดี', nick: 'ต้น' }], KEY = 'daily/cfg';
  const story = async (save, get) => { const out = {}; for (const [r] of WHO) { try { out[r + ' บันทึก'] = await save(r); } catch (x) { out[r + ' บันทึก'] = 'ERR ' + x.message; } } for (const [r] of WHO) out[r + ' เห็น'] = await get(r); return out; };
  let a, b;
  beforeAll(async () => {
    const st = new Map(), m = win.TeamDB.mem({ getItem: (k) => st.get(k) ?? null, setItem: (k, v) => st.set(k, v) }), as = (r) => m.signIn(r + '@t.test', 'pass123');
    for (const [r, , nm] of WHO) { await m.signUp(r + '@t.test', 'pass123'); await (r === 'head' ? m.claimHead(nm) : m.request(nm)); } await as('head'); await m.kvSave([{ k: 'roster/employees', v: EMP, base: 0 }]);
    for (const q of await m.requests()) { const r = q.email.split('@')[0]; await m.approve(q.user_id, r, r === 'staff' ? 'สมชาย ใจดี' : undefined); }
    a = await story(async (r) => { await as(r); await m.kvSave([{ k: KEY, v: { by: r }, base: 0 }]); return 'ok'; }, async (r) => { await as(r); return (await m.kvGet([KEY])).map((x) => x.v); });
    const pg = await teamPg(WHO.map(([r, id]) => [id, r + '@t.test'])); await pg.as(U(1)); await pg.q("select public.team_claim_first_head('หัวหน้า')"); await pg.q('select public.kv_save($1::jsonb)', [JSON.stringify([{ k: 'roster/employees', v: EMP, base: 0 }])]);
    for (const [r, id, nm] of WHO.slice(1)) { await pg.as(id); await pg.q('select public.team_request($1)', [nm]); await pg.as(U(1)); await pg.q('select public.team_approve($1, $2, $3)', [id, r, r === 'staff' ? 'สมชาย ใจดี' : null]); }
    b = await story(async (r) => { await pg.as(WHO.find((x) => x[0] === r)[1]); try { await pg.q('select public.kv_save($1::jsonb, $2) r', [JSON.stringify([{ k: KEY, v: { by: r }, base: 0 }]), '']); } catch (x) { throw new Error(win.TeamDB.thai(x)); } return 'ok'; }, async (r) => { await pg.as(WHO.find((x) => x[0] === r)[1]); return (await pg.q('select v from public.team_kv where k = $1', [KEY])).map((x) => x.v); });
  }, 60000);
  it('โหมดซ้อมกับฐานจริงตรงกัน · หัวหน้าบันทึกได้คนเดียว · ทุกคนในทีมเห็น (หน้าสรุปบอกว่าส่งถึงใคร)', () => {
    expect(a).toEqual(b); expect(a['หัวหน้า บันทึก'] ?? a['head บันทึก']).toBe('ok'); for (const r of ['lead', 'viewer', 'staff']) { expect(a[r + ' บันทึก'], r).toMatch(/^ERR/); expect(a[r + ' เห็น'], r).toEqual([{ by: 'head' }]); } expect(a['lead บันทึก']).toContain('เฉพาะหัวหน้า');
  });
});

describe('หน้าเว็บ', () => {
  const dir = path.join(pub, 'team/daily'), html = read('team/daily/index.html'), app = read('team/daily/daily-app.js'), all = app + read('team/orders/ord-base.js');
  it('ไฟล์ที่โหลดมีจริง · ผ่านประตูล็อกอิน · ทุก id และทุกปุ่มมีตัวรับ', () => {
    for (const m of html.matchAll(/(?:src|href)="(?!https?:)([^"#?]+\.(?:js|css|webp|png))"/g)) expect(fs.existsSync(path.join(dir, m[1])), m[1]).toBe(true);
    expect(html).toContain('data-page="daily"'); const ids = new Set([...(html + app).matchAll(/\bid="([\w-]+)"|\bf\('([\w-]+)'/g)].map((m) => m[1] || m[2])); for (const m of app.matchAll(/\$\('([\w-]+)'\)|A\.put\('([\w-]+)'/g)) expect(ids.has(m[1] || m[2]), m[1] || m[2]).toBe(true);
    const ACT = app.slice(app.indexOf('const ACT = {')); for (const m of (html + app).matchAll(/data-a="(\w+)"|\bbtn\((?:[^,()']*\? )?'(\w+)'/g)) expect(ACT, m[1] || m[2]).toMatch(new RegExp('\\b' + (m[1] || m[2]) + ':'));
  });
  it('ไม่มีกล่องเด้งของเบราว์เซอร์ ไม่มีกุญแจหรืออีเมลจริง ไม่ใช้คำสั่งที่เครื่องเก่าไม่รู้จัก', () => {
    for (const f of fs.readdirSync(dir).filter((x) => /\.(js|html|css)$/.test(x))) { const s = read('team/daily/' + f); expect(s, f).not.toMatch(/\b(alert|confirm|prompt)\(|supabase\.co|sb_publishable|\?\.[a-z(\[]|\?\?/); for (const m of s.matchAll(/[\w.]+@[\w-]+\.\w+/g)) expect(m[0], f).toMatch(/@(example|company)\.com$/); }
  });
  it('เปิดจากเมนู สมุดกะ และหน้าวันนี้ได้', () => {
    expect(read('team/shiftlog/index.html')).toContain('../daily/'); expect(read('team/index.html')).toContain("['daily/', 'วางไฟล์ ERP ให้แอปนับให้ ›']"); expect(read('team/team-shell.js')).toContain("page: 'daily/'");
  });
});
