/**
 * หน้าในแอปทีม (ตารางกะ สมุดกะ) และหน้าให้คนนอก (HR / Logis) — ต่อกับแอปทีม ไม่ใช่ชีต / ประตู WMS
 * team-share.js: หน้าคนนอกเรียกฟังก์ชันในฐานด้วยรหัส ได้ข้อความไทยเมื่อผิด
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const CFG = { url: 'https://abcd.supabase.co', anonKey: 'sb_publishable_test' };

function load(search = '', cfg = CFG) {
  const win = { TEAM_CONFIG: cfg, location: { search } };
  new Function('window', 'globalThis', read('team/team-db.js'))(win, win);
  new Function('window', read('team/team-share.js'))(win);
  return win;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('team-share.js — หน้าคนนอกอ่านจากแอปทีม', () => {
  it('ส่งรหัสไปฟังก์ชันของหน้านั้น ด้วย publishable key ในหัว apikey เท่านั้น (ไม่มี Bearer)', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ app: 'roster', hr: true, data: {} }) }));
    vi.stubGlobal('fetch', fetch);
    const w = load();
    expect(w.TeamShare.ready()).toBe(true);
    await expect(w.TeamShare.call('hr', 'รหัส-hr-1')).resolves.toEqual({ app: 'roster', hr: true, data: {} });
    const [url, opt] = fetch.mock.calls[0];
    expect(url).toBe('https://abcd.supabase.co/rest/v1/rpc/team_share_hr');
    expect(opt.method).toBe('POST');
    expect(opt.headers).toEqual({ apikey: 'sb_publishable_test', 'Content-Type': 'application/json' });
    expect(JSON.parse(opt.body)).toEqual({ p_token: 'รหัส-hr-1' });
    await w.TeamShare.call('logis', 'x');
    expect(fetch.mock.calls[1][0]).toBe('https://abcd.supabase.co/rest/v1/rpc/team_share_logis');
  });

  it('รหัสผิด / ยังไม่เปิดหน้า — ข้อความจากฐาน (ไทย) ผ่านตรง', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 400, json: async () => ({ code: 'P0001', message: 'รหัส HR ไม่ถูกต้อง' }) }));
    await expect(load().TeamShare.call('hr', 'ผิด')).rejects.toThrow('รหัส HR ไม่ถูกต้อง');
  });

  it('เน็ตหลุด · คำตอบไม่ใช่ JSON · โหมดซ้อม · หน้าแปลก', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(load().TeamShare.call('hr', 'a')).rejects.toThrow('ต่อเน็ตไม่ได้');
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => { throw new Error('html'); } }));
    await expect(load().TeamShare.call('hr', 'a')).rejects.toThrow('แอปทีมไม่ตอบ (503)');
    const demo = load('?team=demo');
    expect(demo.TeamShare.ready()).toBe(false);
    await expect(demo.TeamShare.call('hr', 'a')).rejects.toThrow('โหมดซ้อม');
    await expect(load('', { url: '', anonKey: '' }).TeamShare.call('hr', 'a')).rejects.toThrow('โหมดซ้อม');
    await expect(load().TeamShare.call('stock', 'a')).rejects.toThrow('ไม่รู้จักหน้านี้');
  });
});

describe('หน้าในแอปทีม', () => {
  it.each([['team/roster/index.html', 'roster'], ['team/shiftlog/index.html', 'shiftlog']])('%s เข้าด้วยบัญชีทีม ไม่ใช่ประตู WMS / ชีต', (f, page) => {
    const html = read(f);
    const head = html.slice(0, html.indexOf('</head>'));
    // ตัวกั้นอยู่ใน <head> ต่อจากค่าตั้ง + ตัวเชื่อมฐาน ปิดหน้าก่อนวาด
    expect(head).toMatch(new RegExp('<script src="\\.\\./team-config\\.js"></script>\\s*<script src="\\.\\./team-db\\.js"></script>\\s*<script src="\\.\\./team-gate\\.js" data-page="' + page + '">'));
    expect(html).not.toMatch(/wms-gate\.(js|css)|wms-shell\.js|data-wms-shell/);
    expect(html).toContain('<div data-team-bar></div>');
    expect(html).toContain('TeamSync.create({');
    expect(html).not.toMatch(/RosterSync\.create|rosterUrl|rosterToken/);
    expect(html).toContain("key:'wms:team:sync'");
    expect(html).toMatch(/<script src="(\.\.\/roster\/)?roster-sync\.js"><\/script>\s*<script src="\.\.\/team-sync\.js">/);
    // หน้าอยู่ใน team/<หน้า>/ — ไฟล์กลางของเว็บอยู่สองชั้นขึ้นไป ไม่เหลือที่อยู่แบบหน้าเดิม (../team/ ../wms-…)
    expect(html).not.toMatch(/(src|href)="\.\.\/(team\/|wms-|icons\/)|'\.\.\/team\/'/);
    expect(html).toContain("mountMotion(document, '../../')");
  });

  it.each([['team/roster/hr.html', 'hr'], ['team/shiftlog/logis.html', 'logis']])('%s อ่านจากแอปทีมด้วยรหัส · ลิงก์เดิม #u=&k= ยังใช้ได้', (f, kind) => {
    const html = read(f);
    expect(html).toContain('<script src="../team-share.js"></script>');
    expect(html).not.toMatch(/(src|href)="\.\.\/(team\/|wms-|icons\/)/);
    expect(html).toContain(`TeamShare.call('${kind}',c.code`);
    expect(html).not.toMatch(/wms-gas\.js|WmsGas|s-url|script\.google\.com\/\//);
    expect(html).toContain("new URLSearchParams(location.hash.slice(1)).get('k')");
  });

  it('ปุ่ม 🔗 เช็ครหัสกับฐานก่อนคัดลอกลิงก์ แบบ #k= (ไม่มี URL ชีตแล้ว)', () => {
    const roster = read('team/roster/index.html'), log = read('team/shiftlog/index.html');
    expect(roster).toContain("r.db.shareCheck('hr',code)");
    expect(roster).toContain("'hr.html')+TeamGate.q()+'#k='");
    expect(log).toContain("r.db.shareCheck('logis',code)");
    expect(log).toContain("'logis.html')+TeamGate.q()+'#k='");
  });

  it('แอปทีมพากลับหน้าที่มา (?next=) เฉพาะหน้าในแอปทีม (ตารางกะ สมุดกะ พาสปอร์ตทักษะ เช็คอิน) · มีแท็บตั้งค่า ยกข้อมูล + รหัสหน้าคนนอก', () => {
    const html = read('team/index.html');
    expect(html).toContain('/[?&]next=(roster|shiftlog|skill|remind|fuel|store|announce|scan|pick|orders|files|dash|daily|items|stats|kpi|logis|truck|setup|send|tell)(?:&|$)/');
    expect(html).toContain('id="t-setup"');
    expect(html).toContain("op: 'load', token: sh.token");
    expect(html).toContain('teamSync().importData(data');
    // ลิงก์ให้คนนอกย้ายไปหน้าตั้งค่า — หน้านี้อ่านสถานะอย่างเดียว
    expect(html).not.toContain('id="share-tb"'); expect(html).toContain('db.shareState()'); expect(read('team/setup/setup-io.js')).toContain('shareSet(');
    for (const f of ['team-config.js', 'team-db.js', '../wms-settings.js', '../wms-gas.js', 'roster/roster-sync.js', 'team-sync.js']) {
      expect(html).toContain(`<script src="${f}"></script>`);
    }
    // ตารางกะ / สมุดกะ / HR / Logis อยู่ในโฟลเดอร์ของแอปนี้ ไม่ออกไปหน้าเดิมของ WMS
    expect(html).toContain('data-go="roster" href="roster/"');
    expect(html).toContain('data-go="shiftlog" href="shiftlog/"');
    expect(html).toContain("({ send: 'files', tell: 'orders', logis: 'orders', truck: 'orders' }[nx[1]] || nx[1]) + '/' + Q + at");
    const links = read('team/setup/setup-core.js'); expect(links).toContain("page: 'roster/hr.html'"); expect(links).toContain("page: 'shiftlog/logis.html'");
    expect(html).not.toMatch(/['"]\.\.\/(roster|shiftlog)\//);
  });
});

describe('ตารางกะ / สมุดกะ แยกเป็นแอปใหม่ — เอาออกจาก WMS หน้าอื่นของ WMS ใช้เหมือนเดิม', () => {
  /** รันสคริปต์ของหน้าส่งต่อ แล้วดูว่าพาไปไหน */
  function forward(f, search, hash) {
    const js = [...read(f).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const to = [];
    const link = { href: '' };
    const location = { search, hash, replace: (u) => to.push(u) };
    const document = { getElementById: () => link };
    for (const code of js) new Function('location', 'document', code)(location, document);
    return { to, link: link.href };
  }

  it.each([
    ['roster/index.html', '../team/roster/'],
    ['roster/hr.html', '../team/roster/hr.html'],
    ['shiftlog/index.html', '../team/shiftlog/'],
    ['shiftlog/logis.html', '../team/shiftlog/logis.html'],
  ])('ที่อยู่เดิม %s เหลือแค่ส่งต่อ → %s', (f, dest) => {
    expect(forward(f, '', '')).toEqual({ to: [dest], link: dest });
    // ลิงก์ HR / Logis รุ่นเก่า (#u=&k=) และโหมดซ้อม ไปถึงหน้าใหม่พร้อมรหัส
    const old = forward(f, '?team=demo', '#u=https%3A%2F%2Fx&k=abc');
    expect(old.to).toEqual([dest + '?team=demo#u=https%3A%2F%2Fx&k=abc']);
    expect(old.link).toBe(old.to[0]);
    // ไม่มีอะไรของหน้าเดิมเหลือ
    expect(read(f)).not.toMatch(/team-gate|team-db|wms-gate|wms-shell|RosterSync|roster-|shiftlog\.js|WmsGas/);
  });

  it('โฟลเดอร์เดิมไม่มีไฟล์ของแอปเหลือ (ตัวแปร / สคริปต์อยู่ใน team/ อย่างเดียว)', () => {
    const pub = path.resolve(__dirname, '../../public');
    expect(fs.readdirSync(path.join(pub, 'roster')).sort()).toEqual(['hr.html', 'index.html']);
    expect(fs.readdirSync(path.join(pub, 'shiftlog')).sort()).toEqual(['index.html', 'logis.html']);
  });

  it('หน้าแรกของเว็บพาเข้า WMS (โมดูลแรกในเมนูที่ไม่ซ่อน) ไม่ใช่ตารางกะ · เมนู WMS ไม่มีตารางกะ / สมุดกะ', async () => {
    const { MODULES } = await import('../../public/wms-modules.js');
    const first = MODULES.find((m) => !m.hidden);
    const root = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
    expect(root).toContain(`location.replace('./${first.path}')`);
    expect(root).toContain(`url=./${first.path}"`);
    expect(root).not.toMatch(/\.\/(roster|shiftlog)\//);
    const paths = MODULES.map((m) => m.path);
    for (const p of ['roster/', 'shiftlog/', 'team/']) expect(paths).not.toContain(p);
  });

  it.each(['team/roster/index.html', 'team/shiftlog/index.html'])('แอปทีม %s เก็บในเครื่องใต้ wms:team:* ไม่แตะ wms:roster ของ WMS', (f) => {
    const html = read(f);
    expect(html).toContain("var STORE_KEY='wms:team:roster';window.WMS_ROSTER_KEY=STORE_KEY;");
    // ย้ายของเครื่องที่ใช้แอปทีมก่อนแยกคีย์ ก่อนหน้าอ่านข้อมูลในเครื่อง
    const at = html.indexOf('TeamSync.adopt(localStorage)');
    expect(at).toBeGreaterThan(html.indexOf("var STORE_KEY='wms:team:roster'"));
    expect(at).toBeLessThan(html.indexOf('localStorage.getItem(STORE_KEY)'));
    expect(html).toContain("key:'wms:team:sync'");
    // ใช้ชื่อคีย์ของ WMS ได้ที่เดียว: อ่านไฟล์สำรอง WMS ตอนนำเข้า
    const code = html.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    const old = code.match(/'wms:(roster|shiftlog|hrView|logisView)[^']*'/g) || [];
    expect(old.every((k) => k === "'wms:roster'")).toBe(true);
    expect(old.length).toBeLessThanOrEqual(2);
  });

  it('แอปทีม: รหัสในเครื่องของหน้า HR / Logis และปุ่ม 🔗 ใช้คีย์ของแอปทีมเอง', () => {
    expect(read('team/roster/hr.html')).toContain("var CFG_KEY='wms:team:hrView';window.WMS_ROSTER_KEY='wms:team:roster';");
    expect(read('team/shiftlog/logis.html')).toContain("var CFG_KEY='wms:team:logisView';window.WMS_ROSTER_KEY='wms:team:roster';");
    expect(read('team/roster/index.html')).toContain("var HR_KEY='wms:team:hrCode';");
    expect(read('team/shiftlog/index.html')).toContain("var VIEW_KEY='wms:team:logisCode';");
    const app = read('team/index.html');
    // ลิงก์ให้คนนอกสร้างที่หน้าตั้งค่า เก็บรหัสใต้คีย์เดียวกับที่ปุ่ม 🔗 อ่าน
    const core = read('team/setup/setup-core.js');
    for (const k of ['hrCode', 'logisCode', 'skillCode']) expect(core).toContain("'" + k + "'");
    // ยกจาก "เครื่องนี้" = ตารางกะที่ WMS เดิมเก็บในเครื่อง · ยกเสร็จเก็บลงที่ของแอปทีม
    expect(app).toContain("var STORE_KEY = 'wms:team:roster', OLD_KEY = 'wms:roster'");
    expect(app).toContain('function localData() { return readKey(OLD_KEY); }');
    expect(app).toContain('get: function () { return readKey(STORE_KEY) || {}; }');
    expect(app).toContain('localStorage.setItem(STORE_KEY, JSON.stringify(o))');
  });

  it('wms-shifts.js อ่านค่าตั้งกะจากที่ของแอปที่เปิดอยู่ (WMS_ROSTER_KEY) — ไม่ตั้ง = ของ WMS', () => {
    const store = new Map([
      ['wms:roster', JSON.stringify({ shiftDefs: [{ from: '2026-01-01', shifts: { old: 1 } }] })],
      ['wms:team:roster', JSON.stringify({ shiftDefs: [{ from: '2026-02-01', shifts: { team: 1 } }] })],
    ]);
    const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null) };
    const oldWin = { localStorage: ls };
    new Function('window', read('wms-shifts.js'))(oldWin);
    expect(oldWin.WmsShifts.local()[0].from).toBe('2026-01-01');
    const teamWin = { localStorage: ls, WMS_ROSTER_KEY: 'wms:team:roster' };
    new Function('window', read('wms-shifts.js'))(teamWin);
    expect(teamWin.WmsShifts.local()[0].from).toBe('2026-02-01');
  });

  it('team-gate.js คิดลิงก์จากที่อยู่ของไฟล์ตัวเอง — ยังไม่ล็อกอินก็ไปหน้าแรกแอปทีม (team/) แล้วกลับมา', async () => {
    const src = read('team/team-gate.js');
    expect(src).not.toMatch(/'\.\.\/team\/|"\.\.\/wms-logo|'\.\.\/' \+ p\[0\]/);
    const replaced = [];
    const doc = {
      currentScript: { src: 'https://x.github.io/app/team/team-gate.js', getAttribute: () => 'shiftlog' },
      documentElement: { classList: { add() {}, remove() {}, contains: () => false } },
      head: { appendChild() {} },
      readyState: 'complete',
      createElement: () => ({}),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      body: { appendChild() {} },
    };
    const win = {
      document: doc,
      location: { search: '?team=demo', href: 'https://x.github.io/app/team/shiftlog/?team=demo', replace: (u) => replaced.push(u) },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      addEventListener() {},
      TEAM_CONFIG: {},
      TeamDB: { pickMode: () => 'demo', thai: String, ROLE_LABEL: {}, open: async () => ({ session: async () => null }) },
      TeamShell: { mount: (o) => mounts.push(o) },
    };
    const mounts = [];
    new Function('window', src)(win);
    await new Promise((r) => setTimeout(r, 0));
    expect(replaced).toEqual(['https://x.github.io/app/team/?team=demo&next=shiftlog']);
    // มาจากลิงก์ที่มี # (ป้าย QR ของใช้) — พกไปด้วย ล็อกอินแล้วกลับไปตรงเดิม
    win.location.hash = '#move/out/S0001';
    new Function('window', src)(win);
    await new Promise((r) => setTimeout(r, 0));
    expect(replaced[1]).toBe('https://x.github.io/app/team/?team=demo&next=shiftlog&at=move%2Fout%2FS0001');
    // เมนูข้างขึ้นก่อนเช็คบัญชีเสร็จ — ยังไม่รู้ว่าใคร ไม่มีชื่อ ไม่มีปุ่มออก
    expect(mounts[0]).toMatchObject({ base: 'https://x.github.io/app/team/', q: '?team=demo', active: 'shiftlog', name: '', head: false, demo: true, onSignOut: null });
  });
});

/** โหลด team-shell.js ในหน้าจำลอง — opt.theme = สีที่เลือกไว้ · opt.sysDark = เครื่องตั้งมืด */
function shell(data, opt = {}) {
  const store = new Map(data ? [['wms:team:roster', JSON.stringify(data)]] : []);
  if (opt.theme) store.set('wms:team:theme', opt.theme);
  const slot = { setAttribute() {}, querySelector: () => null };
  const listeners = {}, docListeners = {};
  const cls = new Set();
  const mq = { matches: !!opt.sysDark, addEventListener: (t, f) => { mq.onchange = f; } };
  const btns = ['auto', 'light', 'dark'].map((id) => ({ id, checked: null, getAttribute: () => id, setAttribute(k, v) { if (k === 'aria-checked') this.checked = v; } }));
  const win = {
    location: { pathname: '/app/team/', search: '' },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    matchMedia: (q) => { expect(q).toBe('(prefers-color-scheme: dark)'); return mq; },
    // หลายตัวฟังเหตุการณ์เดียวกันได้ (storage: เลขงานค้าง + สีหน้าจอ) — เรียกครบทุกตัว
    addEventListener: (t, f) => { const prev = listeners[t]; listeners[t] = prev ? (e) => { prev(e); f(e); } : f; },
    document: {
      head: { appendChild() {} },
      documentElement: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), add: (c) => cls.add(c), remove: (c) => cls.delete(c) } },
      createElement: () => ({}),
      querySelectorAll: (sel) => (sel === '[data-team-bar]' ? [slot] : sel === '[data-tsh-theme]' ? btns : []),
      addEventListener: (t, f) => { (docListeners[t] = docListeners[t] || []).push(f); },
    },
  };
  new Function('window', read('team/team-shell.js'))(win);
  return { S: win.TeamShell, slot, store, listeners, docListeners, cls, mq, btns };
}

describe('หน้าตาแบบโปรแกรมบนคอม เหมือน WMS — เมนูข้างซ้าย (team-shell.js) เนื้อหาเต็มจอ', () => {
  const DAY = 86400000;
  const iso = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const BASE = 'https://x.github.io/app/team/';

  it('ตารางกะ / สมุดกะ อยู่ในโครงเดียวกับหน้า WMS: .wms-shell > เมนู + .wms-main', () => {
    for (const [f, page] of [['team/roster/index.html', 'roster'], ['team/shiftlog/index.html', 'shiftlog']]) {
      const html = read(f);
      const head = html.slice(0, html.indexOf('</head>'));
      expect(head).toMatch(new RegExp('<script src="\\.\\./team-shell\\.js"></script>[\\s\\S]*<script src="\\.\\./team-gate\\.js" data-page="' + page + '">'));
      expect(html).toContain('<div class="wms-shell">\n<div data-team-bar></div>\n<div class="wms-main">');
      expect(html).toContain('</div><!-- /.wms-main -->\n</div><!-- /.wms-shell -->');
      // เก็บข้อมูลในเครื่องแล้วเลขงานค้างบนเมนูตาม
      expect(html).toContain('TeamShell.refresh()');
    }
  });

  it('หน้าแรกแอปทีม: ไม่มีแถบบนแบบแอปมือถือแล้ว · ในแอป = เมนูข้าง + หัวหน้าแบบ WMS · แท็บสลับด้วย #', () => {
    const html = read('team/index.html');
    expect(html).not.toMatch(/class="tm-head"|class="tm-tabs"|max-width:980px/);
    expect(html).toMatch(/<div class="wms-shell" id="v-app" hidden>\s*<div data-team-bar><\/div>\s*<div class="wms-main" role="main" data-main>/);
    expect(html).toContain('<div class="mod-head">');
    expect(html).toContain('<script src="team-shell.js"></script>');
    expect(html).toContain('inPage: true');
    expect(html).toContain("window.addEventListener('hashchange'");
    expect(html).toContain("h === '#setup' || h === '#import'");
    expect(html).toContain('<div class="tm-gate" id="gate">');
  });

  it('พนักงาน (staff): เมนูมีคลังของใช้ (เบิก / รับ หน้างาน) · ไม่มีสมาชิกทีม / งานหัวหน้า / ตั้งค่า', () => {
    const { S } = shell();
    const h = S.html({ base: BASE, q: '', active: 'home', role: 'staff', roleLabel: 'พนักงาน' });
    ['team', 'tasks', 'setup'].forEach((m) => expect(h, m).not.toContain('data-mod="' + m + '"'));
    ['home', 'roster', 'shiftlog', 'skill', 'store'].forEach((m) => expect(h, m).toContain('data-mod="' + m + '"'));
    expect(h).toContain('>คลังของใช้</span>');
    expect(h).not.toContain('>สมาชิกทีม</span>');
    const lead = S.html({ base: BASE, q: '', active: 'home', role: 'lead' });
    expect(lead).toContain('data-mod="store"');
    expect(lead).toContain('data-mod="team"');
  });

  it('หน้าแรกแอปทีม: พนักงานมีการ์ดของฉัน · ตั้งรหัสใหม่ก่อนเข้า · หัวหน้าผูกคนในตารางกะ + รีเซ็ตรหัส', () => {
    const html = read('team/index.html');
    expect(html).toContain("var VIEWS = ['load', 'auth', 'first', 'join', 'wait', 'off', 'pw', 'app'];");
    expect(html).toContain('if ((me.member && me.member.active && me.member.pw_temp) || (lg && lg.active && lg.pw_temp)) {');
    expect(html).toContain('try { await db.setPassword(a); await db.pwDone(); }');
    expect(html).toContain("(isStaff() ? myCard(t, d, now) : '')");
    expect(html).toContain("await db.approve(u, tr.querySelector('[data-f=role]').value, tr.querySelector('[data-f=emp]').value);");
    expect(html).toContain('await db.setMember(u, role, active, name, emp);');
    expect(html).toContain('var code = await db.resetPw(u);');
    expect(html).toContain("if (t !== 'team') hidePw();");
    expect(html).toContain('<script src="skill/skill.js"></script>');
    expect(html).toContain("roleSelect(lgs ? 'logis' : 'staff', 'data-f=\"role\"', !!lists.logis)");
    // gate: ต้องตั้งรหัสใหม่ = กลับไปหน้าแอปทีม
    expect(read('team/team-gate.js')).toContain('if (m.pw_temp) return toTeam();');
  });

  it('เมนู: หน้าที่เปิดอยู่ไม่ใช่ลิงก์ · ลิงก์คิดจากโฟลเดอร์แอปทีม · ตั้งค่าเฉพาะหัวหน้า', () => {
    const { S } = shell();
    const h = S.html({ base: BASE, q: '?team=demo', active: 'roster' });
    expect(h).toContain('<a class="sysmod active" aria-current="page" data-mod="roster"');
    expect(h).not.toContain('href="' + BASE + 'roster/');
    expect(h).toContain('href="' + BASE + 'shiftlog/?team=demo"');
    expect(h).toContain('href="' + BASE + '?team=demo" data-mod="home"');
    expect(h).toContain('href="' + BASE + '?team=demo#team" data-mod="team"');
    expect(h).not.toContain('data-mod="setup"');
    expect(h).not.toContain('sysbar-user');
    const head = S.html({ base: BASE, q: '', active: 'shiftlog', head: true });
    expect(head).toContain('href="' + BASE + 'setup/" data-mod="setup"');
  });

  it('หน้าแรกแอปทีม: ภาพรวม / ทีม เป็นแท็บในหน้า (#) ตารางกะ / สมุดกะ / ตั้งค่า เป็นหน้าใหม่', () => {
    const { S } = shell();
    const h = S.html({ base: BASE, q: '?team=demo', active: 'team', inPage: true, head: true });
    expect(h).toContain('href="#home" data-mod="home"');
    expect(h).toContain('href="' + BASE + 'setup/?team=demo" data-mod="setup"');
    expect(h).toContain('<a class="sysmod active" aria-current="page" data-mod="team"');
    expect(h).toContain('href="' + BASE + 'roster/?team=demo"');
  });

  it('ชื่อ · สิทธิ์ · ป้าย · ปุ่มออก อยู่ล่างเมนู — ชื่อแปลก ๆ ไม่กลายเป็น HTML', () => {
    const { S } = shell();
    const h = S.html({ base: BASE, active: 'roster', name: 'ก้อง<b>', roleLabel: 'ดูอย่างเดียว', role: 'viewer', demo: true, offline: true, onSignOut() {} });
    expect(h).toContain('ก้อง&lt;b&gt; · ดูอย่างเดียว');
    expect(h).not.toContain('ก้อง<b>');
    expect(h).toContain('>ซ้อม</span>');
    expect(h).toContain('>ออฟไลน์</span>');
    expect(h).toContain('class="tsh-chip ro"');
    expect(h).toContain('data-tsh="out"');
  });

  it('เลขบนเมนู: คำขอเข้าทีม (หัวหน้าเห็น) · งานค้างในสมุดกะจากข้อมูลในเครื่อง ค้าง 2 วันขึ้นไปเป็นสีแดง', () => {
    const now = Date.now();
    const log = {
      a: { open: true, date: iso(now - 3 * DAY) },
      b: { open: true, date: iso(now) },
      c: { open: false, date: iso(now - 9 * DAY) },
      'ack-x': { open: true, kind: 'ack', date: iso(now - 9 * DAY) },
    };
    const { S } = shell({ employees: [], shiftLog: log });
    expect(S.openCount()).toEqual({ n: 2, oldest: iso(now - 3 * DAY) });
    const h = S.html({ base: BASE, active: 'home', head: true, requests: 3 });
    expect(h).toMatch(/data-mod="team"[^>]*>.*?<b class="sysmod-badge" title="รออนุมัติเข้าทีม">3<\/b>/);
    expect(h).toMatch(/data-mod="shiftlog"[^>]*>.*?<b class="sysmod-badge old"[^>]*>2<\/b>/);
    // ไม่ใช่หัวหน้า ไม่เห็นเลขคำขอ · ไม่มีงานค้าง ไม่มีเลข
    expect(S.html({ base: BASE, active: 'home', head: false, requests: 3 })).not.toContain('รออนุมัติเข้าทีม">');
    expect(shell({ employees: [], shiftLog: {} }).S.html({ base: BASE, active: 'home' })).not.toContain('sysmod-badge');
    expect(shell().S.openCount()).toEqual({ n: 0, oldest: '' });
  });

  it('วาดใหม่เฉพาะตอนเลขงานค้างเปลี่ยน (หน้าตารางกะ / สมุดกะ เรียก refresh ทุกครั้งที่เก็บข้อมูล)', () => {
    const { S, slot, store, listeners } = shell({ employees: [], shiftLog: {} });
    S.refresh();
    expect(slot.innerHTML).toBeUndefined();               // ยังไม่เคย mount — ไม่วาดเอง
    S.mount({ base: BASE, active: 'shiftlog' });
    expect(slot.className).toBe('sysbar no-print');
    slot.innerHTML = 'เดิม';
    S.refresh();
    expect(slot.innerHTML).toBe('เดิม');                   // เลขเท่าเดิม ไม่วาดซ้ำ
    store.set('wms:team:roster', JSON.stringify({ employees: [], shiftLog: { a: { open: true, date: iso(Date.now()) } } }));
    S.refresh();
    expect(slot.innerHTML).toMatch(/data-mod="shiftlog"[^>]*>.*?<b class="sysmod-badge"[^>]*>1<\/b>/);
    // อีกแท็บบันทึก (storage event) ก็ตามทัน
    slot.innerHTML = 'เดิม';
    store.set('wms:team:roster', JSON.stringify({ employees: [], shiftLog: {} }));
    listeners.storage({ key: 'wms:team:roster' });
    expect(slot.innerHTML).not.toContain('sysmod-badge');
  });

  it('มือถือ: เมนูล่าง 3 ปุ่ม วันนี้ · เมนู · สมุดกะ — ตารางกะไม่อยู่แถบล่าง · เลขงานค้างอยู่ที่สมุดกะ', () => {
    const { S } = shell({ employees: [], shiftLog: { a: { open: true, date: iso(Date.now() - 3 * DAY) } } });
    const t = S.tabsHtml({ base: BASE, q: '?team=demo', active: 'shiftlog' });
    expect([...t.matchAll(/class="tsh-tab[^"]*"/g)]).toHaveLength(3);
    expect([...t.matchAll(/data-tab="(\w+)"|data-tsh="(\w+)"/g)].map((m) => m[1] || m[2])).toEqual(['home', 'menu', 'shiftlog']);
    expect(t).toContain('<a class="tsh-tab on" aria-current="page" href="' + BASE + 'shiftlog/?team=demo" data-tab="shiftlog">');
    expect(t).toContain('href="' + BASE + '?team=demo" data-tab="home"');
    expect(t).not.toContain('roster/');
    expect(t).toMatch(/data-tab="shiftlog">.*?<b class="tsh-badge old">1<\/b><\/a>/);
    expect(t).toContain('class="tsh-tab tsh-mid" data-tsh="menu" aria-haspopup="dialog" aria-expanded="false"');
    // อยู่หน้าไหนก็ตามที่เข้าจากเมนู = ปุ่มเมนูติดไฟ (รวมตารางกะ / เติมน้ำมัน / พาสปอร์ต)
    for (const active of ['roster', 'pickup', 'scan', 'pick', 'dash', 'orders', 'files', 'daily', 'items', 'remind', 'store', 'fuel', 'skill', 'announce', 'stats', 'kpi', 'tasks', 'team', 'setup']) {
      expect(S.tabsHtml({ base: BASE, active }), active).toContain('class="tsh-tab tsh-mid on"');
    }
    expect(S.tabsHtml({ base: BASE, active: 'home' })).not.toContain('tsh-mid on');
    // หน้าแรกแอปทีม: วันนี้เป็นแท็บในหน้า · หัวหน้าเห็นเลขคำขอที่ปุ่มเมนู
    const home = S.tabsHtml({ base: BASE, q: '', active: 'team', inPage: true, head: true, requests: 2 });
    expect(home).toContain('href="#home" data-tab="home"');
    expect(home).toMatch(/data-tsh="menu"[^>]*>.*<b class="tsh-badge">2<\/b><\/button>/);
    expect(S.tabsHtml({ base: BASE, active: 'home', head: false, requests: 2 })).not.toContain('tsh-badge">2');
  });

  it('เลขบนปุ่มเมนู = รวมเลขทุกช่อง · ของใกล้หมดนับเฉพาะหัวหน้า · เลขของช่องที่คนนั้นไม่เห็นไม่นับ', () => {
    const { S, store } = shell({ employees: [], shiftLog: {} });
    store.set('wms:team:store:sum', JSON.stringify({ n: 3, late: 1 }));
    store.set('wms:team:fuel:me', JSON.stringify({ listed: false, boss: true, wait: 2 }));
    const n = (o) => (S.tabsHtml({ base: BASE, active: 'home', ...o }).match(/data-tsh="menu".*?<b class="(tsh-badge[^"]*)">(\d+)<\/b><\/button>/) || []).slice(1);
    expect(n({ head: true, role: 'head', requests: 4 })).toEqual(['tsh-badge old', '9']);   // 4 คำขอ + 3 ของใกล้หมด (มีเลยกำหนดคืน = แดง) + 2 รอตรวจ
    expect(n({ role: 'lead', requests: 4 })).toEqual(['tsh-badge', '2']);
    expect(n({ role: 'staff', requests: 4 })).toEqual([]);                                  // ไม่อยู่ในรายชื่อคนเติม = ไม่เห็นช่อง ไม่นับ
    // เลขของแต่ละช่องยังดูได้ในแผ่น
    expect(S.sheetHtml({ base: BASE, role: 'staff' })).toMatch(/store\/"[^>]*>.*?คลังของใช้<\/span><b class="tsh-badge old">3<\/b><\/a>/);
  });

  it('แผ่นเมนู: ชื่อ (กันโค้ดแปลก) · ช่องเลือกหน้า · สมาชิกทีม · ตั้งค่าเฉพาะหัวหน้า · ติดตั้งแอป · ออกจากระบบ', () => {
    const { S } = shell();
    const s = S.sheetHtml({ base: BASE, q: '', active: 'home', inPage: true, name: 'ก้อง<b>', roleLabel: 'หัวหน้ากะ', role: 'lead', demo: true, onSignOut() {} });
    expect(s).toContain('<b>ก้อง&lt;b&gt;</b><small>หัวหน้ากะ</small>');
    expect(s).toContain('href="#team" data-tsh="go"');
    expect(s).not.toContain('setup/');
    expect(s).toContain('data-tsh="install"');
    expect(s).toContain('data-tsh="out"');
    expect(s).toContain('>โหมดซ้อม</span>');
    expect(s).toContain('aria-label="ปิดเมนู"');
    const head = S.sheetHtml({ base: BASE, q: '?team=demo', active: 'roster', head: true, requests: 4 });
    expect(head).toContain('href="' + BASE + 'setup/?team=demo" data-tsh="go"');
    expect(head).toMatch(/#team" data-tsh="go">.*?<b class="tsh-badge">4<\/b><\/a>/);
    expect(head).toContain('href="' + BASE + 'roster/?team=demo" data-tsh="go" aria-current="page"');
    expect(head).not.toContain('data-tsh="out"');
  });

  it('เมนูแบ่งหมวด ชุดเดียวกันทั้งเมนูข้างกับแผ่นเมนู · แต่ละบทบาทเห็นเฉพาะของตัวเอง หมวดว่างไม่ขึ้นหัวข้อ · ทุกหน้าในเมนูข้างมีทางไปบนมือถือ', () => {
    const { S } = shell();
    const names = (o) => [...S.sheetHtml({ base: BASE, ...o }).matchAll(/<\/i><span>([^<]+)<\/span>/g)].map((m) => m[1]);
    const sheetHeads = (o) => [...S.sheetHtml({ base: BASE, ...o }).matchAll(/class="tsh-gh">([^<]+)</g)].map((m) => m[1]);
    const sideHeads = (o) => [...S.html({ base: BASE, ...o }).matchAll(/class="tsh-h">([^<]+)</g)].map((m) => m[1]);
    const boss = { role: 'head', head: true }, five = ['งานกะ', 'งานส่งของ', 'ของใช้และรถ', 'ทีม', 'หัวหน้า'];
    expect(names({ role: 'staff' })).toEqual(['ตารางกะ', 'เตือนปิดกะ', 'ภาพรวม', 'ออเดอร์', 'วางไฟล์', 'หยิบของ', 'ยิงตรวจสินค้า', 'สรุปรายวัน', 'ส่งมอบด่วน', 'คลังของใช้', 'พาสปอร์ตทักษะ']);
    // KPI ทีม: หัวหน้า หัวหน้ากะ ดูอย่างเดียว เห็น · พนักงานไม่เห็น
    for (const role of ['lead', 'viewer']) { expect(names({ role }), role).toContain('KPI ทีม'); expect(names({ role }), role).toContain('สถิติยอดส่ง'); }
    expect(names({ role: 'viewer' })).toContain('ออเดอร์'); expect(names({ role: 'viewer' })).not.toContain('วางไฟล์'); expect(names({ role: 'viewer' })).not.toContain('ยิงตรวจสินค้า'); expect(names({ role: 'viewer' })).not.toContain('หยิบของ');
    expect(names(boss)).toEqual(['ตารางกะ', 'เตือนปิดกะ', 'ภาพรวม', 'ออเดอร์', 'วางไฟล์', 'หยิบของ', 'ยิงตรวจสินค้า', 'สรุปรายวัน', 'ส่งมอบด่วน', 'สินค้า', 'คลังของใช้', 'เติมน้ำมัน', 'พาสปอร์ตทักษะ', 'ประกาศทีม', 'สมาชิกทีม', 'สถิติยอดส่ง', 'KPI ทีม', 'งานหัวหน้า', 'ตั้งค่า']);
    expect(sheetHeads(boss)).toEqual(five); expect(sideHeads(boss)).toEqual(five);
    expect(sheetHeads({ role: 'staff' })).toEqual(five.slice(0, 4)); expect(sideHeads({ role: 'staff' })).toEqual(five.slice(0, 4));
    const side = [...S.html({ base: BASE, ...boss }).matchAll(/data-mod="(\w+)"/g)].map((m) => m[1]);
    expect(side).toEqual(['home', 'roster', 'shiftlog', 'remind', 'dash', 'orders', 'files', 'pick', 'scan', 'daily', 'pickup', 'items', 'store', 'fuel', 'skill', 'announce', 'team', 'stats', 'kpi', 'tasks', 'setup']);
    const head = S.sheetHtml({ base: BASE, ...boss }), phone = head + S.tabsHtml({ base: BASE, ...boss });
    for (const id of side) expect(phone, id).toMatch(id === 'home' ? /data-tab="home"/ : new RegExp(id + '/"|#' + id + '"'));
    // รูปในช่องมีไฟล์จริงทุกช่อง
    for (const m of head.matchAll(/class="tsh-ic"><img src="[^"]*\/art\/([^"]+)"/g)) expect(fs.existsSync(path.resolve(__dirname, '../../public/team/art', m[1])), m[1]).toBe(true);
  });

  it('บัญชีโลจิส: เห็นเฉพาะเมนูที่หัวหน้าติ๊ก ทั้งเมนูข้าง แถบล่าง และแผ่นเมนู · ไม่มีเมนูของทีมหลุดมา ไม่มีเลขเตือนของทีม', () => {
    const { S, store } = shell({ employees: [], shiftLog: { a: { open: true, date: '2026-01-01' } } }); store.set('wms:team:store:sum', JSON.stringify({ n: 3, late: 1 }));
    const o = { base: BASE, q: '?team=demo', role: 'logis', menus: ['stat', 'send'], active: '', name: 'โลจิส ก', onSignOut() {} };
    const side = S.html(o), tabs = S.tabsHtml(o), sheet = S.sheetHtml(o), mods = (menus) => [...S.html({ ...o, menus }).matchAll(/data-mod="(\w+)"/g)].map((m) => m[1]);
    expect(mods(o.menus)).toEqual(['orders', 'files']);
    expect([...tabs.matchAll(/data-tab="(\w+)"|data-tsh="(\w+)"/g)].map((m) => m[1] || m[2])).toEqual(['orders', 'files', 'menu']);
    expect([...sheet.matchAll(/<\/i><span>([^<]+)<\/span>/g)].map((m) => m[1])).toEqual(['ออเดอร์', 'วางไฟล์']);
    for (const h of [side, tabs, sheet]) {
      expect(h).toContain('href="' + BASE + 'orders/?team=demo"'); expect(h).toContain('href="' + BASE + 'files/?team=demo"');
      expect(h).not.toMatch(/scan\/|roster\/|shiftlog\/|store\/|fuel\/|skill\/|pickup\/|remind\/|announce\/|setup\/|#team|#setup|#tasks|tsh-badge/);
    }
    expect(mods([])).toEqual([]); expect(mods(['stat'])).toEqual(['orders']); expect(mods(['tell'])).toEqual(['orders']); expect(mods(['truck'])).toEqual(['orders']); expect(mods(['tag'])).toEqual(['orders', 'files']); expect(mods(['pick'])).toEqual(['pick']); expect(mods(['stat', 'send', 'pick'])).toEqual(['orders', 'files', 'pick']);
    for (const m of S.sheetHtml({ ...o, menus: ['send', 'tag', 'truck', 'tell', 'stat', 'pick'] }).matchAll(/class="tsh-ic"><img src="[^"]*\/art\/([^"]+)"/g)) expect(fs.existsSync(path.resolve(__dirname, '../../public/team/art', m[1])), m[1]).toBe(true);
  });

  it('ติดตั้งแอป: เก็บหน้าต่างติดตั้งของเบราว์เซอร์ไว้ (ไม่เด้งเอง) แล้วขึ้นจุดเขียวที่ปุ่มเมนู จนกว่าจะติดตั้ง', () => {
    const { S, listeners } = shell();
    expect(S.tabsHtml({ base: BASE, active: 'home' })).not.toContain('tsh-dot');
    let stopped = false;
    listeners.beforeinstallprompt({ preventDefault() { stopped = true; } });
    expect(stopped).toBe(true);
    expect(S.tabsHtml({ base: BASE, active: 'home' })).toContain('class="tsh-dot"');
    listeners.appinstalled();
    expect(S.tabsHtml({ base: BASE, active: 'home' })).not.toContain('tsh-dot');
  });

  it('เมนูล่าง / แผ่นเมนู มีแค่บนจอแคบ · จอคอมใช้เมนูข้างเหมือนเดิม · หน้าเข้าสู่ระบบซ่อนเมนูล่าง', () => {
    const src = read('team/team-shell.js');
    expect(src).toContain("'@media (min-width:1024px){.tsh-tabs,.tsh-sheet{display:none!important}}'");
    expect(src).toContain("'html.tsh-on body{padding-bottom:calc(80px + env(safe-area-inset-bottom))}'");
    expect(src).toContain('@media (prefers-reduced-motion:reduce){.tsh-sheet-card,.tsh-sheet-bg{animation:none}}');
    expect(read('team/index.html')).toContain("if (v !== 'app' && window.TeamShell && TeamShell.hide) TeamShell.hide();");
  });

  it('ติดตั้งเป็นแอปได้: manifest ชี้ไอคอนที่ขนาดตรงจริง · ทุกหน้าของแอปทีมลิงก์ manifest + สีแถบบน + เว้นขอบล่าง iPhone', () => {
    const man = JSON.parse(read('team/manifest.webmanifest'));
    expect([man.name, man.short_name, man.start_url, man.scope, man.display]).toEqual(['Outbound Team', 'Outbound', './', './', 'standalone']);
    const sizes = new Set();
    for (const ic of man.icons) {
      const png = fs.readFileSync(path.resolve(__dirname, '../../public/team', ic.src));
      const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      expect(`${w}x${h}`, ic.src).toBe(ic.sizes);
      sizes.add(ic.sizes + ' ' + ic.purpose);
    }
    expect([...sizes].sort()).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    for (const [f, up] of [['team/index.html', ''], ['team/roster/index.html', '../'], ['team/shiftlog/index.html', '../'], ['team/store/index.html', '../'], ['team/skill/index.html', '../'], ['team/remind/index.html', '../']]) {
      const head = read(f).split('</head>')[0];
      expect(head).toContain(`<link rel="manifest" href="${up}manifest.webmanifest">`);
      expect(head).toContain('<meta name="theme-color" content="#0F172A">');
      expect(head).toContain('viewport-fit=cover');
      expect(head).toContain(`<link rel="apple-touch-icon" href="${up}app-icon-180.png">`);
    }
  });
});

describe('โหมดมืด — อัตโนมัติ / สว่าง / มืด (team-dark.css + team-shell.js)', () => {
  const PAGES = [['team/index.html', ''], ['team/roster/index.html', '../'], ['team/shiftlog/index.html', '../'], ['team/store/index.html', '../'], ['team/skill/index.html', '../'], ['team/remind/index.html', '../']];
  const BASE = 'https://x.github.io/app/team/';
  /** แยกตัวเลือกด้วยจุลภาคชั้นนอก (ไม่แยกจุลภาคใน :is(…) / :not(…)) */
  function splitTop(sel) {
    const out = []; let depth = 0, cur = '';
    for (const ch of sel) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && !depth) { out.push(cur); cur = ''; } else cur += ch;
    }
    return out.concat(cur);
  }
  /** รันสคริปต์บรรทัดเดียวใน <head> ของหน้า — คืนว่าใส่คลาส tm-dark ไหม */
  function headScript(file, stored, sysDark, broken) {
    const m = read(file).split('</head>')[0].match(/<script>(\(function\(\)\{try\{var t=localStorage[\s\S]*?)<\/script>/);
    expect(m, file + ' ไม่มีสคริปต์ตั้งโหมดมืดใน <head>').not.toBe(null);
    const cls = new Set();
    const localStorage = { getItem: (k) => { if (broken) throw new Error('blocked'); return k === 'wms:team:theme' ? stored : null; } };
    const matchMedia = (q) => ({ matches: q === '(prefers-color-scheme: dark)' && sysDark });
    const document = { documentElement: { classList: { add: (c) => cls.add(c) } } };
    new Function('localStorage', 'matchMedia', 'document', m[1])(localStorage, matchMedia, document);
    return cls.has('tm-dark');
  }

  it('ทุกหน้าตั้งคลาสก่อนหน้าขึ้น (ก่อน CSS ตัวแรก ไม่กระพริบขาว) และลิงก์ team-dark.css หลังสไตล์ของหน้า', () => {
    for (const [f, up] of PAGES) {
      const html = read(f), head = html.split('</head>')[0];
      const at = head.indexOf("localStorage.getItem('wms:team:theme')");
      expect(at, f).toBeGreaterThan(0);
      expect(at, f + ' สคริปต์ต้องมาก่อนสไตล์ตัวแรก').toBeLessThan(head.indexOf('<link rel="stylesheet"'));
      const link = head.indexOf(`<link rel="stylesheet" href="${up}team-dark.css">`);
      expect(link, f).toBeGreaterThan(head.lastIndexOf('</style>'));
    }
  });

  it('สคริปต์ใน <head>: เลือกมืด = มืด · เลือกสว่าง = สว่างแม้เครื่องตั้งมืด · ไม่ได้เลือก = ตามเครื่อง · เครื่องกันที่เก็บข้อมูล = ไม่พัง', () => {
    for (const [f] of PAGES) {
      expect(headScript(f, 'dark', false)).toBe(true);
      expect(headScript(f, 'light', true)).toBe(false);
      expect(headScript(f, null, true)).toBe(true);
      expect(headScript(f, null, false)).toBe(false);
      expect(headScript(f, null, true, true)).toBe(false);
    }
  });

  it('team-shell.js: ปุ่ม 3 ทางในเมนูข้าง (รูป) + แผ่น "ฉัน" (มีตัวหนังสือ) ติ๊กตามที่เลือกไว้', () => {
    const { S } = shell(null, { theme: 'dark' });
    const side = S.html({ base: BASE, active: 'home' });
    expect(side).toContain('<div class="tsh-theme"><span>สีหน้าจอ</span><div class="tsh-seg" role="radiogroup" aria-label="สีหน้าจอ">');
    expect(side).toMatch(/aria-checked="true" data-tsh-theme="dark"[^>]*aria-label="มืด"/);
    expect(side).toMatch(/aria-checked="false" data-tsh-theme="auto"/);
    const sheet = S.sheetHtml({ base: BASE, active: 'home', name: 'ก้อง' });
    // มือถือ: ปุ่มเดียวในแผ่นเมนู บอกแบบที่ใช้อยู่ กดแล้ววนไปแบบถัดไป
    expect(sheet).toMatch(/data-tsh="theme" aria-label="สีหน้าจอ มืด — กดเพื่อเปลี่ยน">.*?<span>สีหน้าจอ<\/span><small>มืด<\/small><\/button>/);
    // ไม่เคยเลือก = อัตโนมัติ
    expect(shell().S.sheetHtml({ base: BASE, active: 'home' })).toContain('<small>อัตโนมัติ</small>');
  });

  it('กดปุ่ม → เก็บในเครื่อง + สลับคลาสทันที · อัตโนมัติ = ลบค่าทิ้ง แล้วตามเครื่อง (เครื่องสลับเองก็ตาม) · อีกแท็บเปลี่ยนก็ตาม', () => {
    const { S, store, cls, mq, btns, docListeners, listeners } = shell(null, { sysDark: false });
    expect(cls.has('tm-dark')).toBe(false);
    const click = (id) => docListeners.click.forEach((f) => f({ target: { closest: (q) => (q === '[data-tsh-theme]' ? btns.find((b) => b.id === id) : null) } }));
    click('dark');
    expect(store.get('wms:team:theme')).toBe('dark');
    expect(cls.has('tm-dark')).toBe(true);
    expect(btns.map((b) => b.checked)).toEqual(['false', 'false', 'true']);
    click('auto');
    expect(store.has('wms:team:theme')).toBe(false);
    expect(cls.has('tm-dark')).toBe(false);
    mq.matches = true; mq.onchange();                        // มือถือเข้าโหมดกลางคืนเอง
    expect(cls.has('tm-dark')).toBe(true);
    S.setTheme('light');
    expect(cls.has('tm-dark')).toBe(false);
    mq.onchange();                                           // เลือกสว่างไว้ — เครื่องมืดก็ไม่ตาม
    expect(cls.has('tm-dark')).toBe(false);
    store.set('wms:team:theme', 'dark');
    listeners.storage({ key: 'wms:team:theme' });            // อีกแท็บเลือกมืด
    expect(cls.has('tm-dark')).toBe(true);
    expect(S.theme()).toBe('dark');
  });

  it('team-dark.css: ทุกกฎขึ้นต้นด้วย html.tm-dark (โหมดสว่างไม่โดนเลย) · ช่องในตารางกะใช้สีทึบ (ชื่อที่ล็อกซ้ายเลื่อนทับไม่เห็นทะลุ)', () => {
    const css = read('team/team-dark.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(80);
    for (const [, sel, body] of rules) {
      for (const one of splitTop(sel)) expect(one.trim(), one).toMatch(/^html\.tm-dark\b/);
      if (/td|\.c[A-Z]/.test(sel) && /background:/.test(body)) expect(body, sel).not.toMatch(/background:rgba/);
    }
    // ใช้แค่ 20 หน้าของแอปทีม (ตั้งค่า สถิติยอดส่ง ภาพรวม ออเดอร์ วางไฟล์ หยิบของ ประกาศทีม หน้าแรก ตารางกะ สมุดกะ คลังของใช้ พาสปอร์ตทักษะ ร้านแลกแต้ม เตือนปิดกะ เติมน้ำมัน ส่งมอบด่วน ยิงตรวจสินค้า) — หน้า WMS / HR / Logis / หน้าน้อง ไม่โหลด
    const used = [];
    for (const f of fs.readdirSync(path.resolve(__dirname, '../../public/team'), { recursive: true })) {
      if (String(f).endsWith('.html') && read('team/' + String(f).replace(/\\/g, '/')).includes('team-dark.css')) used.push(String(f).replace(/\\/g, '/'));
    }
    expect(used.sort()).toEqual(['announce/index.html', 'daily/index.html', 'dash/index.html', 'files/index.html', 'fuel/index.html', 'index.html', 'items/index.html', 'kpi/index.html', 'orders/index.html', 'pick/index.html', 'pickup/index.html', 'remind/index.html', 'roster/index.html', 'scan/index.html', 'setup/index.html', 'shiftlog/index.html', 'skill/index.html', 'skill/shop.html', 'stats/index.html', 'store/index.html']);
  });

  it('จุดสีในคำอธิบายตารางกะใช้คลาสเดียวกับช่อง (ไม่มีสีตายตัว) — โหมดมืดเปลี่ยนตามช่อง', () => {
    const legend = read('team/roster/index.html').match(/<div class="legend">[\s\S]*?<\/div>/)[0];
    expect(legend).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(legend).toContain('<span class="leg-dot cW"></span>ช่องว่าง = ทำงาน');
    expect(legend).toContain('<span class="leg-dot q-off"></span>หยุด');
    expect(legend).toContain('<span class="leg-dot low"></span>');
  });
});

describe('ตารางกะบนมือถือ — คอลัมน์ชื่อเล่นช่องเดียว เห็นวันที่หลายวัน', () => {
  const html = read('team/roster/index.html');
  const fn = (name) => {
    const i = html.indexOf('function ' + name + '(');
    let d = 0, j = html.indexOf('{', i);
    for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && !--d) break; }
    return html.slice(i, j + 1);
  };

  it('CSS กับ JS ใช้เส้นแบ่งจอเดียวกัน (640px) · หมุนจอข้ามเส้นแล้ววาดใหม่', () => {
    expect(html).toContain('@media(max-width:640px){');
    expect(html).toContain("window.matchMedia('(max-width:640px)')");
    expect(html).toMatch(/PHQ\.addEventListener\('change',_phCh\)/);
  });

  it('ตารางไม่มี colspan ตายตัว — คอมมีคอลัมน์ซ้ายสองช่อง (ชื่อ · หยุด) มือถือช่องเดียว (NC) หัวตารางไม่เลื่อนเพี้ยน', () => {
    expect(html).not.toContain('colspan="4"');
    expect(fn('buildSection')).toContain('NC=ph?1:2');
    expect(fn('renderSchedule')).toContain('NC=isPh()?1:2');
    expect(fn('renderSchedule')).toContain("colspan=\"'+(NC+dates.length)+'\"");
  });

  it('ช่องชื่อบนมือถือ: ชื่อเล่น (ไม่มีก็คำแรกของชื่อ) + วันหยุด · ชื่อเต็มอยู่ใน title · กันอักษรพิเศษ', () => {
    const phName = new Function(fn('esc') + fn('phName') + 'return phName;')();
    const a = phName({ name: 'นายสมชาย ใจดี', nick: 'ชาย' }, 'อา', 'go()');
    expect(a).toContain('<span class="nm">ชาย</span><span class="off">หยุด อา</span>');
    expect(a).toContain('title="นายสมชาย ใจดี · หยุด อา');
    expect(a).toContain('onclick="go()"');
    expect(phName({ name: 'วิไล <b>', nick: '' }, '-', 'x()')).toContain('<span class="nm">วิไล</span>');
    expect(phName({ name: 'a"b', nick: '' }, '-', 'x()')).not.toContain('a"b');
  });

  it('วาดใหม่แล้วอยู่วันเดิม (จำไว้เป็นวันที่) · เปิดคาบใหม่เลื่อนไปเมื่อวาน · หัววันที่มี data-d', () => {
    expect(fn('renderSchedule')).toMatch(/innerHTML=h;\s*keepScroll\(p\.start\);/);
    expect(fn('keepScroll')).toContain('_schDay=addD(today(),-1)');
    expect(fn('buildSection')).toContain('data-d="\'+d+\'"');
    expect(fn('goDay')).toContain('th.date-hdr[data-d="');
  });

  it('ปุ่มไฟล์ / พิมพ์ / ลิงก์ HR อยู่หลัง ⋯ (ซ่อนปุ่ม ⋯ บนคอม) · คำอธิบายสีกดเปิดทุกจอ', () => {
    expect(html).toMatch(/<div class="rs-actions" data-tools>\s*<span id="save-state" class="rs-saved"><\/span>\s*<button type="button" class="mt-dots" onclick="TeamTabs\.tools\(this\.parentNode\)"/);
    expect(html).toMatch(/<div class="legend">\s*<button type="button" class="leg-tog"/);
    const tabs = read('team/team-tabs.js');
    expect(tabs).toContain("'.mt-more,.mt-dots{display:none}'");                                             // คอมไม่มีปุ่ม ⋯ / อื่นๆ
    expect(tabs).toContain('[data-tools]>:is(button,a,input):not(.mt-dots){display:none!important}');        // มือถือ: เหลือสถานะบันทึกกับ ⋯
    expect(html).toContain('.legend .leg-item,.legend .leg-hint{display:none}');
    const ph = html.slice(html.indexOf('@media(max-width:640px){'));
    expect(ph).toContain('.legend.open .leg-item{display:flex}');
  });
});

describe('ขอบหน้า — ทุกหน้าในแอปทีมชิดขอบจอ', () => {
  it('ทุกหน้า .html ใต้ team/ ตั้ง margin ของ body เป็น 0 (ไม่งั้นเบราว์เซอร์เว้น 8px เมนูข้างเลื่อนลง)', () => {
    const dir = path.resolve(__dirname, '../../public/team');
    const pages = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== 'art') walk(p); } else if (e.name.endsWith('.html')) pages.push(p);
      }
    })(dir);
    expect(pages.length).toBeGreaterThan(8);
    const bad = pages.filter((p) => {
      const css = (fs.readFileSync(p, 'utf8').match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('');
      return !/(^|[}\s])(\*|body)\s*\{[^}]*\bmargin\s*:\s*0\b/m.test(css);
    }).map((p) => path.relative(dir, p));
    expect(bad).toEqual([]);
  });
});
