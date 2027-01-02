/** หน้าตั้งค่ารวม public/team/setup/ — ช่องของทุกหน้า ตรวจก่อนบันทึก ต้องดู ค้นหา · บันทึกกลับที่เดิมโดยไม่ทับของคนอื่น · ปุ่มตั้งค่าในหน้าเดิมพามาที่นี่ (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const pub = path.resolve(__dirname, '../../public'), read = (f) => fs.readFileSync(path.join(pub, f), 'utf8');
const page = read('team/setup/index.html'), DAY = '2030-01-15';
/** ไฟล์ที่หน้าโหลดจริง ตามลำดับจริง — ขาดไฟล์ไหนในหน้า เทสต์ก็พังด้วย */
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => path.posix.join('team/setup', m[1]));
const SRC = ['team/team-db.js', ...scripts.filter((f) => !/team-(shell|config|db|gate|tasks|ui)\.js$|wms-phone|setup-app/.test(f))].map((f) => [f, read(f)]);

function box() {
  const m = new Map(), ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const win = { localStorage: ls, crypto: globalThis.crypto, URL, location: { href: 'https://x.github.io/app/team/setup/?team=demo#ship', search: '?team=demo', hash: '' }, navigator: { userAgent: 'test' }, setTimeout, clearTimeout, btoa, atob, addEventListener() {} };
  for (const [, s] of SRC) new Function('window', s)(win);
  return { win, ls, C: win.SetupCore };
}
const roster = { employees: [{ name: 'สมมติ หนึ่ง', nick: 'เอ' }, { name: 'สมมติ สอง', nick: 'บี' }, { name: 'สมมติ สาม', nick: 'ซี', left: '2029-12-01' }] };
async function open() {
  const b = box(), db = b.win.TeamDB.mem(b.ls); await db.signUp('head@example.com', 'demo1234'); await db.claimHead('เอ');
  const make = (by = 'เอ') => b.win.SetupIo.create({ db, demo: true, me: () => by, today: DAY, roster: () => roster, changed() {} });
  return { ...b, db, make };
}
const state = (C, io) => ({ S: C.read(io.D), M: C.fields(io.D) });

const core = {}; new Function('window', read('team/scan/scan-core.js'))(core); const SC = core.ScanCore;

describe('ช่องตั้งค่า', () => {
  const { C } = box(), D = { today: DAY, roster, members: [{ user_id: 'u1', name: 'เอ', role: 'head', active: true }, { user_id: 'u2', name: 'ดี', role: 'lead', active: true }, { user_id: 'u3', name: 'อี', role: 'staff', active: false }] };
  const M = C.fields(D);
  it('คีย์ไม่ซ้ำ ทุกช่องมีชื่อไทยและอยู่ในหมวดที่มีจริง', () => {
    expect(new Set(M.ORD).size).toBe(M.ORD.length);
    for (const k of M.ORD) { const x = M.F[k]; expect(C.NAME[x.sec], k).toBeTruthy(); expect(x.t, k).toMatch(/[ก-๙]|OT|KEX|Best/); }
  });
  it('คนในตารางกะกับบัญชีชื่อเดียวกัน = แถวเดียว · คนที่ออกและบัญชีที่ปิดไม่ขึ้น · ชื่อซ้ำไม่จับคู่ให้เอง', () => {
    expect(C.people(D).map((p) => [p.name, p.role, p.emp])).toEqual([['เอ', 'head', 'สมมติ หนึ่ง'], ['ดี', 'lead', ''], ['บี', '', 'สมมติ สอง']]);
    const two = { ...D, roster: { employees: [{ name: 'ก', nick: 'เอ' }, { name: 'ข', nick: 'เอ' }] } };
    expect(C.people(two).filter((p) => p.uid === 'u1')).toMatchObject([{ emp: '' }]);
  });
  it('ตรวจก่อนบันทึก: เวลา ตัวเลข อีเมล ลิงก์สคริปต์ ขนาดกล่อง พิกัด · เตือนที่ปิดไว้ไม่ต้องตรวจ', () => {
    const c = (k, v, more = {}) => C.check(k, { [k]: v, ...more }, M.F, false);
    expect(c('car.0', '17:00')).toBe(''); expect(c('car.0', '')).toBe(''); expect(c('car.0', '25:00')).toContain('13:00');
    expect(c('a.end', '', { 'on.a.end': false })).toBe(''); expect(c('a.end', '', { 'on.a.end': true })).not.toBe(''); expect(c('a.end', '0', { 'on.a.end': true })).not.toBe('');
    expect(c('mto', 'a@example.com, b@example.com')).toBe(''); expect(c('mto', 'a@example')).toContain('a@example');
    expect(c('murl', 'https://example.com/x')).not.toBe(''); expect(c('murl', '')).toBe('');
    expect(c('cart', 'S M L')).toBe(''); expect(c('cart', '')).not.toBe(''); expect(c('f.st', '13.7, 100.6')).toBe(''); expect(c('f.st', 'แถวบางนา')).not.toBe('');
    expect(c('g.lo', '120', { 'g.hi': '110' })).not.toBe(''); expect(c('p.start', '', { 'p.on': true })).not.toBe(''); expect(c('p.close', '1.5')).not.toBe('');
  });
  it('บันทึกเฉพาะช่องที่แก้ ของเดิมในก้อนเดียวกันไม่หาย', () => {
    expect(C.pack('scan', ['car.0'], { 'car.0': '17:00' }, { trucks: { Best: '18:00' }, cuts: { KEX: '16:00' }, cartons: ['S'] }, D)).toEqual({ trucks: { Best: '18:00', KEX: '17:00' } });
    expect(C.pack('scan', ['car.1'], { 'car.1': '' }, { trucks: { Best: '18:00', KEX: '17:00' } }, D)).toEqual({ trucks: { KEX: '17:00' } });
    expect(C.pack('mail', ['mlang'], { mlang: 'th' }, { to: ['a@example.com'], cc: [], lang: 'en', url: 'u' }, D)).toEqual({ v: 1, to: ['a@example.com'], cc: [], lang: 'th', url: 'u' });
    expect(C.pack('ppl', ['w.fuel.สมมติ สอง'], { 'w.fuel.สมมติ สอง': '' }, { people: [{ emp: 'สมมติ สอง', kind: 'main', code: '01' }] }, D)).toEqual([{ emp: 'สมมติ สอง', kind: 'main', fname: '', code: '01', pos: '', active: false }]);
  });
  it('รถออกเช้าที่รับไฟล์ถึงเย็น ไม่ใช่ตั้งผิด · กติกาเดียวกับหน้ายิงตรวจ', () => {
    const t = { 'cut.3': '17:00', 'car.3': '08:00' }; expect(C.carSt(3, t)).toEqual(['g', 'ไปกับรถพรุ่งนี้เช้า']); expect(C.carSt(3, { 'cut.3': '17:00', 'car.3': '16:00' })[0]).toBe('w');
    const ok = { 'car.0': '16:00', 'cut.0': '14:00', 'car.1': '16:00', 'cut.1': '14:00', 'car.2': '15:00', 'cut.2': '14:00', ...t }; expect(C.needs({ today: DAY }, ok).filter((x) => x[4] === 'ship')).toEqual([]);
    expect(C.needs({ today: DAY }, { ...ok, 'cut.0': '17:00' }).map((x) => x[0])).toEqual(['cut.0']);
    [['17:00', '08:00'], ['17:00', '16:00'], ['14:00', '16:00'], ['12:30', '11:59'], ['12:30', '12:00'], ['08:00', '08:00'], ['', '08:00'], ['17:00', '']].forEach(([a, b]) => expect(C.eve(a, b), a + '/' + b).toBe(SC.eve(a, b)));
  });
  it('ต้องดู: เวลารถที่ยังไม่ตั้ง ตัดรอบหลังรถออก ไม่มีผู้รับ ไม่ได้สำรอง · แก้ครบแล้วหาย', () => {
    const bad = { 'car.0': '', 'cut.0': '', 'car.1': '17:00', 'cut.1': '18:00', 'car.2': '17:00', 'cut.2': '16:00', 'car.3': '17:00', 'cut.3': '', mto: '' };
    expect(C.needs({ today: DAY, backup: null }, bad).map((x) => x[0])).toEqual(['car.0', 'cut.1', 'mto', 'act.1']);
    const now = Date.parse(DAY + 'T05:00:00Z');
    expect(C.needs({ today: DAY, backup: { used: DAY + 'T00:00:00Z' } }, { ...bad, 'car.0': '17:00', 'cut.1': '16:00', mto: 'a@example.com' }, now)).toEqual([]);
    expect(C.needs({ today: DAY, backup: { used: '2030-01-12T00:00:00Z' } }, {}, now)).toHaveLength(1);
  });
  it('ค้นหา: คำไทย คำอังกฤษ ชื่อคน ลิงก์ และเรื่องที่แก้ในหน้าอื่น', () => {
    const V = Object.assign({}, ...M.ORD.map((k) => ({ [k]: '' }))), at = (q) => C.hits(q, D, V, M).map((x) => x.row);
    expect(at('kex รถ')[0]).toBe('car.0'); expect(at('email')).toContain('mto'); expect(at('บี')).toContain('w.สมมติ สอง'); expect(at('ลิงก์ hr')).toContain('lk.hr'); expect(at('วันหยุดพิเศษ')[0]).toBe('go.hol'); expect(at('ไม่มีคำนี้แน่')).toEqual([]);
  });
  it('รายการแก้ล่าสุดไม่มีเนื้ออีเมล ลิงก์ หรือพิกัด', () => {
    for (const k of ['mto', 'murl', 'f.st']) { const t = C.what(k, { [k]: '' }, { [k]: 'ความลับ@example.com' }, M.F, true); expect(t).not.toContain('example'); expect(t).toContain('แก้'); }
    expect(C.what('car.0', { 'car.0': '' }, { 'car.0': '17:00' }, M.F, true)).toBe('KEX รถออก ว่าง เป็น 17:00');
  });
});

describe('โหลดและบันทึก (โหมดซ้อม)', () => {
  let x; beforeEach(async () => { x = await open(); });
  it('โหลดครบทุกก้อน ไม่มีก้อนไหนพัง', async () => {
    const io = x.make(); await io.load();
    for (const k of ['scan', 'mail', 'kpi', 'skill', 'task', 'fuel', 'members', 'links']) expect(x.C.ok(io.D[k]), k + ' ' + JSON.stringify(io.D[k] && io.D[k].err)).toBe(true);
    for (const l of x.C.LINKS) expect(io.D.links[l.k].err, l.k).toBeUndefined();
  });
  it('แก้หลายหน้าพร้อมกัน บันทึกครั้งเดียว เปิดใหม่ค่ายังอยู่ และจดว่าใครแก้อะไร', async () => {
    const io = x.make(); await io.load(); const { S, M } = state(x.C, io);
    const ch = { 'car.0': '17:00', 'cut.0': '15:30', mto: 'a@example.com', 'on.a.task': true, 'a.task': '09:30', 'p.close': '3', 'g.lo': '90', 'g.hi': '120', 'f.name': 'ปั๊มสมมติ' }, ks = Object.keys(ch).filter((k) => S[k] !== ch[k]);
    const r = await io.save(ks, S, { ...S, ...ch }, M); expect(r.bad).toEqual([]); expect(r.clash).toEqual([]); expect(r.ok.sort()).toEqual(ks.sort());
    const io2 = x.make(); await io2.load(); expect(x.C.read(io2.D)).toMatchObject(ch);
    expect(io2.log().length).toBeGreaterThan(4); expect(io2.log()[0].by).toBe('เอ'); expect(JSON.stringify(io2.log())).not.toContain('example.com');
  });
  it('คนอื่นแก้ช่องเดียวกันไปก่อน = ไม่ทับ บอกว่าชน · ช่องอื่นบันทึกได้ และของคนอื่นยังอยู่', async () => {
    const a = x.make(), b = x.make('บี'); await a.load(); await b.load(); const A = state(x.C, a), B = state(x.C, b);
    await b.save(['mto', 'car.1'], B.S, { ...B.S, mto: 'b@example.com', 'car.1': '18:00' }, B.M);
    const r = await a.save(['mto', 'mcc', 'car.0'], A.S, { ...A.S, mto: 'a@example.com', mcc: 'c@example.com', 'car.0': '17:00' }, A.M);
    expect(r.clash).toEqual(['mto']); expect(r.ok.sort()).toEqual(['car.0', 'mcc']);
    const z = x.make(); await z.load(); expect(x.C.read(z.D)).toMatchObject({ mto: 'b@example.com', mcc: 'c@example.com', 'car.0': '17:00', 'car.1': '18:00' });
  });
  it('บันทึกแต้มหรือเป้า ไม่ทำทักษะ ของรางวัล หรือค่าอื่นในก้อนเดียวกันหาย', async () => {
    const c = x.win.TeamSkill.cfgOf(null); c.rewards = [{ id: 'r9', name: 'น้ำสมมติ', cost: 5, on: true }];
    await x.db.kvSave([{ k: 'skill/cfg', v: c, base: 0 }, { k: 'kpi/cfg', v: { t: {}, cut: '2029-11-25', added: { q: 't1' } }, base: 0 }], 'เอ');
    const io = x.make(); await io.load(); const { S, M } = state(x.C, io); await io.save(['p.cap', 'g.ot'], S, { ...S, 'p.cap': '40', 'g.ot': '9' }, M);
    const rows = await x.db.kvGet(['skill/cfg', 'kpi/cfg']), v = (k) => rows.find((r) => r.k === k).v;
    expect(v('skill/cfg').rewards).toMatchObject([{ id: 'r9', name: 'น้ำสมมติ' }]); expect(v('skill/cfg').skills).toHaveLength(c.skills.length); expect(v('skill/cfg').auto.cap).toBe(40);
    expect(v('kpi/cfg').cut).toBe('2029-11-25'); expect(v('kpi/cfg').added).toEqual({ q: 't1' });
  });
  it('ค่าเสียหายต่อใบของแท็บผลของแอป: ยังไม่ตั้ง = ว่าง ไม่ใช่ 500 · บันทึกแล้วเรื่องที่กดแก้แล้วไม่หาย · ลบแล้วกลับไปยังไม่ตั้ง', async () => {
    const fix = { 'A|B': { w: 'ติดป้ายเตือน', d: '2030-01-05', n: ['เอ', 'บี'] } }; await x.db.kvSave([{ k: 'kpi/proof', v: { fix }, base: 0 }], 'เอ');
    const io = x.make(); await io.load(); const { S, M } = state(x.C, io); expect([S['v.cost'], S['v.self'], S['v.from']]).toEqual(['', '50', '2027-01-04']); expect(x.C.check('v.from', { 'v.from': '' }, M.F)).not.toBe('');
    const now = { ...S, 'v.cost': '350', 'v.from': '2030-01-07' }; expect(await io.save(['v.cost', 'v.from'], S, now, M)).toMatchObject({ bad: [], clash: [] });
    const get = async () => (await x.db.kvGet(['kpi/proof']))[0].v; expect(await get()).toEqual({ fix, cost: 350, from: '2030-01-07' }); await io.save(['v.cost'], now, { ...now, 'v.cost': '' }, M); expect(await get()).toEqual({ fix, from: '2030-01-07' });
  });
  it('ลิงก์ให้คนนอก: เปิดแล้วได้ลิงก์ · เปลี่ยนแล้วรหัสไม่ซ้ำเดิม · ปิดแล้วลิงก์หาย · รายการแก้ล่าสุดไม่มีรหัส', async () => {
    const io = x.make(); await io.load();
    for (const l of x.C.LINKS) {
      await io.link.set(l.k, 'on'); const u = io.link.url(l.k); expect(u, l.k).toContain('/team/' + l.page + '?team=demo#k='); expect(fs.existsSync(path.join(pub, 'team', l.page)), l.page).toBe(true);
      await io.link.set(l.k, 'on'); const u2 = io.link.url(l.k); expect(u2, l.k).not.toBe(u); expect(JSON.stringify(io.log())).not.toContain(u2.split('#k=')[1]);
      await io.link.set(l.k, 'off'); expect(io.link.url(l.k), l.k).toBe('');
    }
  });
  it('ก้อนหนึ่งโหลดไม่ได้ เสียแค่ก้อนนั้น', async () => {
    const kv = x.db.members; x.db.members = async () => { throw new Error('failed to fetch'); };
    const io = x.make(); await io.load(); expect(io.D.members.err).toContain('เน็ต'); expect(x.C.ok(io.D.scan)).toBe(true);
    x.db.members = kv; await io.reload('members'); expect(io.D.members).toHaveLength(1);
  });
  it('ไฟล์สำรองมีครบ และบอกส่วนที่ดึงไม่ได้', async () => {
    const io = x.make(); await io.load(); const { S, M } = state(x.C, io); await io.save(['mlang'], S, { ...S, mlang: S.mlang === 'th' ? 'en' : 'th' }, M);
    const f = await io.file(); expect(f.name).toBe('outbound-team-' + DAY + '.json'); expect(f.miss).toEqual([]); expect(f.text).toContain('daily/cfg');
    x.win.StoreDB = { open: () => ({ exportRows: async () => { throw new Error('x'); } }) }; expect((await io.file()).miss).toEqual(['คลังของใช้']);
  });
});

describe('หน้าเดิมพามาที่หน้าตั้งค่า', () => {
  const ids = [...read('team/setup/setup-core.js').matchAll(/\['(need|ship|shift|fuel|mail|people|alert|pts|goal|link|dev|back)', '/g)].map((m) => m[1]);
  it('ทุกลิงก์ setup/#… ชี้ไปหมวดที่มีจริง', () => {
    let n = 0;
    for (const f of ['index.html', 'scan/scan-head.js', 'dash/dash-app.js', 'fuel/index.html', 'skill/index.html', 'skill/shop.html', 'remind/index.html', 'daily/daily-app.js', 'kpi/kpi-app.js']) {
      const s = read('team/' + f), at = [...s.matchAll(/setup(?:\/|', ')[^\n]{0,50}?#([a-z]+)/g)].map((m) => m[1]); expect(at.length, f).toBeGreaterThan(0);
      for (const a of at) { n++; expect(ids, f + ' #' + a).toContain(a); }
    }
    expect(n).toBeGreaterThan(12);
  });
  it('ช่องกรอกเดิมไม่เหลือสองที่', () => {
    expect(read('team/remind/index.html')).not.toMatch(/id="s-(before|lead|ot|save)"/); expect(read('team/remind/index.html')).toContain('<script src="../team-push.js"></script>');
    expect(read('team/daily/daily-app.js')).not.toContain('csave'); expect(read('team/kpi/kpi-app.js')).not.toContain('goalRead');
    expect(read('team/skill/index.html')).not.toMatch(/id="s-(auto|hide)"/); expect(read('team/scan/index.html')).not.toMatch(/id="s-(link|tell)"/); expect(read('team/index.html')).not.toContain('share-tb');
  });
  it('เปิดได้เฉพาะหัวหน้า และไม่โหลดไฟล์ที่ไม่มีอยู่', () => {
    expect(page).toContain('data-page="setup"'); expect(read('team/setup/setup-app.js')).toMatch(/isHead|role === 'head'|role !== 'head'/);
    for (const f of scripts) expect(fs.existsSync(path.join(pub, f)), f).toBe(true);
  });
});
