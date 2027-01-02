// หน้ายิงตรวจบน PDA: ใช้ยิงอย่างเดียว · เปิดได้แม้ไม่มีเน็ต (scan-dev.js + sw.js) · จอดับเองตอนพัก · เช็กเครื่อง · ของเยอะไม่หลุดจอ
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-view.js';
import '../../public/team/scan/scan-sync.js';
import '../../public/team/scan/scan-dev.js';
import '../../public/team/team-db.js';

const pub = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(pub, f), 'utf8'), Dev = globalThis.ScanDev, C = globalThis.ScanCore;
const css = read('scan/scan.css'), app = read('scan/scan-app.js');
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('ไฟล์ที่เก็บไว้เปิดตอนไม่มีเน็ต', () => {
  const page = 'https://x.test/app/team/scan/?stn=1#set', SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js', font = 'https://fonts.googleapis.com/css2?family=Inter';
  const l = Dev.files(['https://x.test/app/wms-theme.css', 'https://x.test/app/team/art/eq.webp?v=2', SDK, font, 'https://ref.supabase.co/rest/v1/rpc/scan_sync', 'https://x.test/app/team/sw.js', 'https://x.test/app/team/scan/template.xlsx', 'https://x.test/other/a.js', 'https://fonts.gstatic.com/s/a.woff2'], page, SDK, '<script src="scan-core.js"></script><link href="../team-dark.css"><a href="#x"></a><a href="https://y.test/z.js">');
  it('มีหน้า ไฟล์ที่เขียนในหน้า รูปที่โหลดจริง ตัวล็อกอิน ฟอนต์', () => { expect(l.sort()).toEqual(['https://x.test/app/team/scan/', 'https://x.test/app/team/scan/scan-core.js', 'https://x.test/app/team/team-dark.css', 'https://x.test/app/wms-theme.css', 'https://x.test/app/team/art/eq.webp', SDK, font].sort()); });
  it('ข้อมูลจากฐาน ไฟล์ Excel และเว็บอื่นไม่ถูกเก็บ · เปิดด้วย index.html ก็ได้ที่อยู่เดียวกัน', () => { expect(l.join()).not.toMatch(/supabase\.co|xlsx|sw\.js|other|y\.test/); expect(Dev.files([], 'https://x.test/app/team/scan/index.html', SDK)).toEqual(['https://x.test/app/team/scan/']); });
  it('เก็บทั้งชุดหรือไม่เก็บเลย · ขอของล่าสุดเสมอ', () => { const s = read('scan/scan-dev.js'); expect(s).toContain("{ cache: 'no-cache', credentials: 'omit' }"); expect(s.indexOf('return false;\n      const c = await')).toBeGreaterThan(0); });
});

describe('sw.js ตอนเน็ตมีปัญหา', () => {
  const HOME = 'https://x.test/app/team/', SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/x.js';
  function worker(kept, net) {
    const on = {}, seen = []; const caches = { open: async () => ({ match: async (k) => (kept[k] ? { body: kept[k], status: 200 } : undefined) }) };
    const R = class { constructor(b, o) { this.body = b; this.status = (o || {}).status || 200; } }; R.redirect = (u) => ({ to: u, status: 302 });
    new Function('self', 'fetch', 'Response', 'Date', read('sw.js'))({ addEventListener: (k, f) => { on[k] = f; }, registration: { scope: HOME }, caches }, (r) => { seen.push(r.url); return net(r); }, R, Date);
    return { seen, ask: (url, o) => { let p = null; on.fetch({ request: { method: 'GET', mode: 'no-cors', cache: 'default', referrer: HOME + 'scan/?x=1', url, ...o }, respondWith: (x) => { p = x; } }); return p; } };
  }
  const nav = { mode: 'navigate', cache: 'no-cache', referrer: '' }, all = { [HOME + 'scan/']: 'หน้าเก่า', [HOME + 'scan/scan-app.js']: 'โค้ดเก่า', [SDK]: 'ตัวล็อกอิน', [HOME + 'scan/gun']: '1' }, up = async () => ({ body: 'ใหม่', status: 200 }), dead = async () => { throw new Error('ขาด'); };
  it('มีเน็ต = ของใหม่จากเน็ตเสมอ', async () => { const w = worker(all, up); expect((await w.ask(HOME + 'scan/', nav)).body).toBe('ใหม่'); expect((await w.ask(HOME + 'scan/scan-app.js')).body).toBe('ใหม่'); expect((await w.ask(HOME, nav)).body).toBe('ใหม่'); });
  it('เน็ตหลุด / เว็บล่ม = ใช้ชุดในเครื่อง แล้วไม่เสียเวลาลองเน็ตทีละไฟล์', async () => {
    const w = worker(all, dead); expect((await w.ask(HOME + 'scan/?team=x', nav)).body).toBe('หน้าเก่า'); expect((await w.ask(HOME + 'scan/scan-app.js')).body).toBe('โค้ดเก่า'); expect(w.seen.length).toBe(1);
    expect((await worker(all, async () => ({ status: 503 })).ask(HOME + 'scan/', nav)).body).toBe('หน้าเก่า');
  });
  it('ต่อติดแต่เงียบ = รอ 3 วิ แล้วใช้ชุดในเครื่อง', async () => { vi.useFakeTimers(); const p = worker(all, () => new Promise(() => {})).ask(HOME + 'scan/', nav); let r = null; p.then((x) => { r = x; }); await vi.advanceTimersByTimeAsync(2900); expect(r).toBe(null); await vi.advanceTimersByTimeAsync(200); expect(r.body).toBe('หน้าเก่า'); });
  it('ไอคอนแอปตอนไม่มีเน็ต: เครื่องยิงไปหน้ายิง · เครื่องอื่นบอกว่าไม่มีเน็ต และกดลองใหม่แล้วลองจริง', async () => {
    expect((await worker(all, dead).ask(HOME, nav)).to).toBe(HOME + 'scan/'); const w = worker({}, dead), r = await w.ask(HOME, nav); expect(r.status).toBe(503); expect(r.body).toContain('ไม่มีเน็ต'); await w.ask(HOME, nav); expect(w.seen.length).toBe(2);
  });
  it('หน้าอื่น ฐานข้อมูล และการส่งข้อมูล ไม่ผ่านตัวนี้ · ตัวล็อกอินใช้ของในเครื่องได้เลย', async () => {
    const w = worker(all, up); for (const [u, o] of [[HOME + 'roster/', nav], [HOME + 'orders/', nav], [HOME + 'scan/send.html', nav], [HOME + 'team-ui.js', { referrer: HOME + 'roster/' }], ['https://ref.supabase.co/rest/v1/x', {}], [HOME + 'scan/', { method: 'POST' }], [HOME + 'scan/scan-app.js', { cache: 'no-cache' }]]) expect(w.ask(u, o), u).toBe(null);
    expect((await w.ask(SDK)).body).toBe('ตัวล็อกอิน'); expect(w.seen).toEqual([]);
  });
});

describe('ใช้ยิงอย่างเดียว', () => {
  const inline = (f, sign) => read(f).match(/<script>\(function\(\)\{try\{[\s\S]*?<\/script>/g).find((s) => s.includes(sign)).replace(/<\/?script>/g, '');
  const start = (search, hash, store) => { let to = ''; new Function('location', 'localStorage', inline('index.html', 'scan:gun'))({ search, hash, replace: (u) => { to = u; } }, { getItem: (k) => store[k] || null }); return to; };
  it('เปิดแอปเฉย ๆ เท่านั้นที่พาไปหน้ายิง · มีจุดหมายหรือต้องล็อกอินอยู่แล้วไม่แย่ง · โหมดซ้อมจำแยก', () => {
    const on = { 'wms:team:scan:gun': '1' }; expect(start('', '', on)).toBe('scan/'); expect(start('', '#home', on)).toBe(''); expect(start('?next=scan', '', on)).toBe(''); expect(start('', '', { 'wms:team:scan:gun': '0' })).toBe(''); expect(start('', '', {})).toBe('');
    expect(start('?team=demo', '', on)).toBe(''); expect(start('?team=demo', '', { 'wms:team:demo:scan:gun': '1' })).toBe('scan/?team=demo'); expect(read('scan/scan-dev.js')).toContain("'wms:team:' + (demo ? 'demo:' : '') + 'scan:gun'"); expect(inline('scan/index.html', 'scan:gun')).toContain("classList.add('sc-gun')");
  });
  it('ไม่มีเมนูของแอปแล้ว ยังเปลี่ยนกลับและออกจากระบบได้ในหน้าตั้งค่า · ล็อกอินใหม่ไม่วนกลับ', () => {
    expect(css).toContain('html.sc-gun [data-team-bar],html.sc-gun .tsh-tabs,html.sc-gun .tsh-sheet{display:none!important}'); const h = read('scan/scan-head.js'); expect(h).toContain("chk('s-gun'"); expect(h).toContain("btn('bye', 'ออกจากระบบ')"); expect(app).toContain("'next=scan\">ล็อกอินใหม่</a>'");
  });
});

describe('PDA มีแค่หน้าตรวจ', () => {
  it('เลือกชื่อ PDA บนจอเล็ก = ยิงอย่างเดียวเลยไม่ต้องถาม · ชื่ออื่นยังถาม · เครื่องที่ตอบไว้แล้วไม่ถูกเปลี่ยนเอง', () => {
    const re = new RegExp(/PDA = \/(.+?)\/i/.exec(app)[1], 'i'); for (const n of ['PDA 1', 'pda2', 'PDA-3', 'PDA']) expect(re.test(n), n).toBe(true); for (const n of ['โต๊ะ 1', 'มือถือ ก', 'เครื่อง PDA', 'pdabc']) expect(re.test(n), n).toBe(false);
    expect(app).toContain('picked && Dev.small() && PDA.test(n) && !Dev.gun()'); expect(app).toContain('!A.fixed && Dev.small() && PDA.test(A.st.name) && !Dev.asked()'); expect(app).toContain('if (picked && Dev.small() && !Dev.asked()) askGun()');
  });
  it('ไม่มีหัวเพจกับแท็บ · แยกช่อง ลองเครื่องยิง ตั้งค่า อยู่หลังปุ่มเดียว · หน้าอื่นมีปุ่มกลับไปยิง', () => {
    expect(css).toContain('html.sc-gun .sysbar,html.sc-gun .mod-head{display:none!important}'); expect(css).toContain('html.sc-busy .sc-mini,html.sc-gun .sc-mini{display:flex'); expect(css.indexOf('html.sc-gun .mod-head')).toBeGreaterThan(css.indexOf('@media (max-width:1023px){'));
    const f = app.slice(app.indexOf('function askTools'), app.indexOf('function askGun')); for (const v of ["b('scan'", "b('wall'", "b('set'", "b('test'"]) expect(f).toContain(v); expect(app).toContain('data-go="scan">กลับไปยิง'); expect(app).toContain("Dev.gun() ? '' : '<a class=\"btn sm\" href=\"' + ORD()");
  });
});

describe('ล็อกอินตอนไม่มีเน็ต', () => {
  const db = (r) => globalThis.TeamDB.supa({ auth: { getSession: async () => r } });
  it('ต่ออายุไม่ได้เพราะเน็ตหลุด ≠ ยังไม่ล็อกอิน (เฉพาะคนที่ถามแบบเข้ม)', async () => {
    const r = { data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' } }; await expect(db(r).session(true)).rejects.toThrow('ต่อเน็ตไม่ได้'); expect(await db(r).session()).toBe(null);
    expect(await db({ data: { session: null }, error: { name: 'AuthApiError', message: 'Invalid Refresh Token' } }).session(true)).toBe(null); expect(await db({ data: { session: null } }).session(true)).toBe(null);
  });
  it('หน้ายิงไม่รอเช็คบัญชีนาน หน้าอื่นเหมือนเดิม', () => { expect(read('scan/index.html')).toContain('data-page="scan" data-quick'); ['orders', 'files', 'roster', 'shiftlog', 'store'].forEach((p) => expect(read(p + '/index.html'), p).not.toContain('data-quick')); expect(read('team-gate.js')).toContain('if (!quick || done || !who || who.mode !== mode) return p;'); });
});

describe('เน็ตเงียบกลางทาง', () => {
  it('ไม่ตอบใน 25 วิ = เน็ตหลุด งานยังอยู่ในเครื่อง ลองใหม่เองแล้วส่งครบ', async () => {
    const timers = []; let n = 0; const S = globalThis.ScanSync, box = globalThis.ScanBox.mem(), sent = [];
    const y = await S.open({ box, poll: 0, timer: (f, ms) => { timers.push({ f, ms }); return timers.length; }, change: () => {}, api: { sync: (rev, ev) => (n++ ? Promise.resolve().then(() => { sent.push(...ev); return { rev: 1, full: true, labels: [], res: ev.map((e) => ({ id: e.id })) }; }) : new Promise(() => {})) } });
    y.db.on({ id: 'e1', k: 'open', l: 'x', t: new Date().toISOString() }); const p = y.flush(); await Promise.resolve(); expect(y.st().net).toBe('on'); timers.find((t) => t.ms === 25000).f(); await p; expect(y.st()).toMatchObject({ net: 'off', wait: 1 });
    await y.flush(); expect(sent.map((e) => e.id)).toEqual(['e1']); expect(y.st()).toMatchObject({ net: 'on', wait: 0 }); y.stop();
  });
});

describe('จอดับเองตอนพัก', () => {
  it('3 นาที · มีใบเปิดค้าง 10 นาที · จอแดงกับอัดวิดีโอไม่ปล่อย', () => { expect(Dev.rest(2.9, {})).toBe(false); expect(Dev.rest(3, {})).toBe(true); expect(Dev.rest(9, { open: true })).toBe(false); expect(Dev.rest(10, { open: true })).toBe(true); expect(Dev.rest(60, { lock: true })).toBe(false); expect(Dev.rest(60, { rec: true })).toBe(false); });
  it('แตะรัว ๆ ขอครั้งเดียว · ปล่อยแล้วยิงใหม่ขอใหม่ · เครื่องที่ทำไม่ได้ไม่พัง', async () => {
    vi.useFakeTimers(); let asks = 0, frees = 0; const doc = globalThis.document; vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('CSS', { supports: () => true });
    vi.stubGlobal('navigator', { wakeLock: { request: async () => { asks++; let f = null; return { addEventListener: (k, g) => { f = g; }, release: async () => { frees++; f(); } }; } } });
    vi.resetModules(); await import('../../public/team/scan/scan-dev.js?again'); const l = globalThis.ScanDev.awake({ can: () => true, now: () => ({}) });
    l.hit(); l.hit(); await vi.advanceTimersByTimeAsync(10); l.hit(); expect([asks, l.on()]).toEqual([1, true]); await vi.advanceTimersByTimeAsync(179000); l.tick(); expect(frees).toBe(0); await vi.advanceTimersByTimeAsync(2000); l.tick(); l.tick(); expect([frees, l.on()]).toEqual([1, false]);
    l.hit(); await vi.advanceTimersByTimeAsync(10); expect([asks, l.on()]).toEqual([2, true]); vi.stubGlobal('navigator', {}); const no = globalThis.ScanDev.awake({ can: () => true, now: () => ({}) }); no.hit(); no.tick(); expect(no.on()).toBe(false); if (doc) vi.stubGlobal('document', doc);
  });
});

describe('เช็กเครื่อง', () => {
  const good = { snd: true, net: 'on', ms: 200, idb: true, kept: true, dlg: true, fit: true, ver: 120, lock: true, small: true, icon: true }, of = (o) => { const l = Dev.check({ ...good, ...o }); return [Dev.tell(l), l.filter((x) => x[0] !== 'ok')]; };
  it('ดีหมด = พร้อมใช้ · คอมไม่ถามเรื่องไอคอน', () => { expect(of({})).toEqual([['ok', 'เครื่องนี้พร้อมใช้'], []]); expect(Dev.check({ ...good, small: false, icon: false }).map((x) => x[1])).not.toContain('ไอคอนบนหน้าจอ'); });
  it('ทุกข้อที่ไม่ผ่านบอกวิธีแก้หรือบอกว่ายังใช้ได้', () => {
    for (const [o, k, t] of [[{ snd: false }, 'bad', 'เสียง'], [{ net: 'auth' }, 'bad', 'เน็ต'], [{ net: 'off' }, 'warn', 'เน็ต'], [{ ms: 4200 }, 'warn', 'เน็ต'], [{ idb: false }, 'bad', 'เก็บงานในเครื่อง'], [{ kept: false }, 'warn', 'เปิดตอนไม่มีเน็ต'], [{ dlg: false }, 'bad', 'เบราว์เซอร์'], [{ fit: false, ver: 96 }, 'warn', 'เบราว์เซอร์'], [{ lock: false }, 'warn', 'จอไม่ดับตอนยิง'], [{ icon: false }, 'warn', 'ไอคอนบนหน้าจอ']]) {
      const [v, l] = of(o); expect(l.length, t).toBe(1); expect([l[0][0], l[0][1]]).toEqual([k, t]); expect(l[0][2]).toMatch(/แล้ว|ใหม่|ยิงได้|ห้าม|อัปเดต|ตั้งเวลา/); expect(v[0]).toBe(k);
    }
    expect(of({ fit: false, ver: 96 })[1][0][2]).toContain('Chrome 96');
  });
});

describe('ใบที่มีของหลายรายการบนจอเล็ก', () => {
  const V = globalThis.ScanView, K = ['A', 'B', 'C', 'D', 'E', 'F'];
  const draw = (n, last, got) => { const db = C.create({}); K.forEach((k) => C.addProduct(db, k, { n: 'ของ ' + k })); const u = C.mk({ id: 'T1', code: 'T1', car: 'KEX', st: 'open', got: got || {}, items: K.slice(0, n).map((s) => ({ s, q: 2 })) }); db.L.push(u); C.index(db); const st = C.station('s', 'PDA'); st.cur = 'T1'; const h = V.stage(db, st, { pop: 'ok' }), v = st.view; st.view = Object.assign({ k: 'ok', t: 'x', s: '' }, v, { last }); const H = V.stage(db, st, { pop: 'ok' }); return [H.match(/ของ [A-F]/g).map((x) => x.slice(-1)).join(''), H, h]; };
  it('เกิน 4 รายการ: ตัวที่เพิ่งยิงอยู่บนสุด ต่อด้วยตัวที่ยังขาด ครบแล้วอยู่ท้าย · ไม่เกิน 4 อยู่ที่เดิม', () => { expect(draw(6, 'E', { E: 1, B: 2 })[0]).toBe('EACDFB'); expect(draw(6, 'F', { F: 2 })[0]).toBe('FABCDE'); expect(draw(4, 'D', { D: 1 })[0]).toBe('ABCD'); expect(draw(6, 'E', { E: 1 })[1].match(/ now"/g).length).toBe(1); });
  /* น้องเสริมไม่รู้จักชื่อของ เทียบเลขกับป้ายบนของแทน */
  const kit = (items, note) => { const db = C.create({ cartons: C.CARTONS }); C.addProduct(db, 'FRE9990000053', { n: 'ผ้ารองกันเปื้อน 5 ฟุต' }); C.addProduct(db, 'FRE9990000060', { n: 'ผ้ารองกันเปื้อน 6 ฟุต' }); C.addProduct(db, 'NOSKU-ABC', { n: 'ถุงคลุม' }); const u = C.mk({ id: 'T1', code: 'T1', car: 'Business Idea', note: note || '', items }); db.L.push(u); C.index(db); const st = C.station('s', 'PDA'); return { db, st, u, go: (...l) => { l.forEach((c) => C.scan(db, st, c, Date.now())); return V.stage(db, st, {}); } }; };
  const SK = (a, b) => '<code class="sc-sku">' + a + '<var>' + b + '</var></code>';
  it('ทุกจอที่ขึ้นรายการมีรหัสสินค้า: รายการในใบ ของในมือ ผิดไซซ์ ของเกิน ปิดกล่อง · ของพิเศษไม่โชว์รหัสแทน', () => {
    const x = kit([{ s: 'FRE9990000053', q: 1 }, { s: 'NOSKU-ABC', q: 1 }]), A = SK('FRE999000', '0053'), Z = SK('FRE999000', '0060'); expect([V.sku('NOSKU-ABC'), V.sku(''), V.sku('AB12', ' ')]).toEqual(['', '', SK('', 'AB12') + ' ']);
    let h = x.go('FRE9990000060'); expect(h).toContain(Z); x.st.hand = []; x.st.view = null; h = x.go('T1'); expect(h).toContain(A + '<b>'); expect(h).not.toContain('NOSKU-ABC</'); expect(h).not.toContain('>NOSKU');
    h = x.go('FRE9990000060'); expect(h).toContain('ในมือ'); expect(h.indexOf(Z)).toBeLessThan(h.indexOf(A)); h = x.go('CMD-GO', 'FRE9990000053', 'FRE9990000053'); expect(h).toContain('<p>' + A);
    C.scan(x.db, x.st, 'CMD-GO', Date.now()); C.tick(x.db, x.st, 'T1', 'NOSKU-ABC', Date.now()); h = V.stage(x.db, x.st, {}); expect(h).toContain('<li>' + A + ' ผ้ารองกันเปื้อน 5 ฟุต');
  });
  it('ขนาดกล่อง 9 ขนาดเรียงเล็กไปใหญ่ · ไฟล์บังคับขนาด เหลือปุ่มขนาดนั้นปุ่มเดียว · ขนาดที่ไม่มีในรายการบอกเป็นตัวหนังสือ', () => {
    const b = (h) => [...h.split('sc-ctn')[1].matchAll(/data-scan="BOX-([A-Z0-9]+)"/g)].map((m) => m[1]), P = [{ s: 'FRE9990000053', q: 1 }]; expect(C.CARTONS).toEqual(['XS', 'S', 'M', 'L', 'L1', 'L2', 'L3', 'XL', 'XL1']);
    expect(b(kit(P).go('T1', 'FRE9990000053'))).toEqual(C.CARTONS); const x = kit(P, 'ใส่กล่อง L1 / โทรก่อน'), h = x.go('T1', 'FRE9990000053'); expect(b(h)).toEqual(['L1']); expect(h).toContain('<b>ต้องใช้กล่อง</b>'); x.go('BOX-L'); expect(x.u.carton || '').toBe(''); x.go('BOX-L1'); expect(x.u.carton).toBe('L1');
    const y = kit(P, 'ใส่กล่อง XXL').go('T1', 'FRE9990000053'); expect(b(y)).toEqual([]); expect(y).toContain('ต้องใช้กล่อง XXL');
  });
  it('เลื่อนเฉพาะรายการ ปุ่มล่างอยู่กับที่ · Chrome เก่าที่ไม่รู้จัก dvh ก็พอดีจอ · วาดใหม่ไม่เด้งกลับบน', () => {
    expect(css).toContain('html[data-sc-view=scan] .wms-main{min-height:0}'); css.split('\n').filter((l) => l.includes('100dvh')).forEach((l) => expect(l).toMatch(/100vh/)); expect(read('scan/scan-dev.js')).toContain("setProperty('--sc-h'"); expect(app).toContain('seat(y)');
  });
  it('ยิงตอนกล่องถามเปิดอยู่ ช่องรับย้ายเข้าไปในกล่อง (จอสัมผัส)', () => { const k = read('scan/scan-key.js'); expect(k).toContain('if (trap.parentNode !== d) d.append(trap);'); expect(k).toContain('home.append(trap)'); });
});
