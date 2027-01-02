/**
 * เติมน้ำมัน — หน้าต่าง ๆ ต่อกันครบ (หน้าวันนี้ · เมนู · หน้า HR · การ์ดกด · ใบ A4)
 * ตัวคิด (fuel.js) อยู่ใน team-fuel.test.js · กติกาฐานอยู่ใน team-fuel-sql.test.js / team-fuel-db.test.js
 * ข้อมูลสมมติทั้งหมด — ชุดเดียวกับ team-fuel.test.js (ต้น / นัท กลุ่ม B · บอล / เอก กลุ่ม A)
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');

// ── ตัวคิด + การ์ด + ใบ A4 ในหน้าต่างปลอม (ไม่ต้องมีจอ) ──
const stubDoc = { getElementById: () => null, createElement: () => ({ setAttribute() {} }), head: { appendChild() {} }, body: { appendChild() {} } };
const win = { document: stubDoc };
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/roster/roster-people.js'))(win);
new Function('window', read('team/roster/roster-calc.js'))(win);
new Function('window', read('team/fuel/fuel.js'))(win);
new Function('window', read('team/fuel/fuel-press.js'))(win);
new Function('window', read('team/team-logo.js'))(win); new Function('window', read('team/fuel/fuel-doc.js'))(win);
const F = win.TeamFuel, FP = win.FuelPress, FDOC = win.FuelDoc;

const TON = 'นายต้น ตัวอย่าง', NAT = 'นายนัท ตัวอย่าง', BALL = 'นายบอล ตัวอย่าง', EK = 'นายเอก ตัวอย่าง';
// 22 ธ.ค. 69: คาบนี้กลุ่ม A กะเช้า (ไปเติม) · บอล (ประจำ A) ลาพักร้อน → เอก (สำรอง A) ไปแทน
const ROSTER = {
  periods: [{ id: 'p1', start: '2026-12-07', groupA: 'morning' }, { id: 'p2', start: '2027-01-04', groupA: 'evening' }],
  holidays: [],
  employees: [
    { name: TON, nick: 'ต้น', group: 'B', dayOff: 0 }, { name: NAT, nick: 'นัท', group: 'B', dayOff: 3 },
    { name: BALL, nick: 'บอล', group: 'A', dayOff: 0 }, { name: EK, nick: 'เอก', group: 'A', dayOff: 3 },
  ],
  overrides: { [`2026-12-22|${BALL}`]: 'VL' },
};
const PEOPLE = [
  { emp: TON, kind: 'main', active: true }, { emp: BALL, kind: 'main', active: true },
  { emp: NAT, kind: 'spare', active: true }, { emp: EK, kind: 'spare', active: true },
];
const CFG = { station: 'ปั๊มตัวอย่าง', company: 'บริษัทตัวอย่าง', head_ob: 'หัวหน้า ก', head_tp: 'หัวหน้า ข', end_day: 20, due_day: 22, due_at: '12:00', due_shift: 'next',
  open_at: '06:00', late_at: '08:00', back_at: '10:00', rate: 60 };
const rec = (day, emp, o) => ({ day, emp, sub: null, arr_at: '06:45', ret_at: '09:40', flags: [], review: 'none', counted: true, spot: null, src: 'app', ...o });

describe('หน้าวันนี้ (team/index.html) — การ์ดน้อง + ช่องหัวหน้า', () => {
  const html = read('team/index.html');
  it('โหลดตัวคิด / ฐาน / การ์ด เติมน้ำมัน · การ์ดอยู่บนสุดของหน้าวันนี้ · ช่องเติมน้ำมันอยู่ในแถวตัวเลข', () => {
    expect(html).toMatch(/<script src="fuel\/fuel\.js"><\/script>\s*<script src="fuel\/fuel-db\.js"><\/script>\s*<script src="fuel\/fuel-press\.js"><\/script>/);
    // หัวหน้า: การ์ดบนสุด · พนักงาน: หน้าแบบสั้น (staffHome) — วันที่เป็นเวรมีแถวในต้องทำวันนี้ และการ์ดต่อท้ายรายการจนกว่าจะกดกลับคลัง
    expect(html).toContain("$('td-body').innerHTML = t && staff ? staffHome(t, d, now)");
    expect(html).toContain(": t ? fuelCard(d) + (isStaff() ? myCard(t, d, now) : '')");
    expect(html).toContain('if (fuelRow && !fuelRow.done) todo += fc;');
    expect(html).toContain('errTile(t.err) + fuelTile(t) + storeTile()');
    expect(html).toContain('storeSum(); loadPts(); rmLoad(); fuelLoad();');
  });
  it('ถามฐานไม่เกินนาทีละครั้ง · จำในเครื่องให้เมนูรู้ (อยู่ในรายชื่อไหม · คนตรวจ · รอตรวจ) · ไม่มีคนไป = ช่องแดง', () => {
    expect(html).toContain("var FUEL_ME = 'wms:team:fuel:me'");
    expect(html).toContain('Date.now() - fuelAt < 60000');
    // ปิดใช้งานในรายชื่อ = ไม่นับว่าอยู่ในรายชื่อ (ไม่เห็นเมนู) · ยังไม่มีใครเปิดใช้งาน = ไม่มีช่องหัวหน้า (ช่วงเตรียมก่อนเปิดใช้)
    expect(html).toMatch(/localStorage\.setItem\(FUEL_ME, JSON\.stringify\(\{ listed: !!\(r\.me\.fuel && r\.me\.fuel\.active\), boss: !!r\.me\.boss, wait:/);
    expect(html).toContain("if (isStaff() || !fuel || !fuel.people.some(function (p) { return p.active; })) return '';");
    expect(html).toContain("head = 'วันนี้ยังไม่มีคนไปเติม — จัดคน'; cls = ' bad';");
    expect(html).toMatch(/\.td-tile\.bad\{/);
    // การ์ดขึ้นเฉพาะวันที่เป็นเวร (การ์ดใหญ่ / เล็ก) หรือกดไปแล้ววันนี้ · ไม่ใช่เวร = ไปกดที่เมนูเติมน้ำมัน
    expect(html).toContain("if (!rec && c.card !== 'big' && c.card !== 'small') return '';");
  });
  it('ไฟล์สำรอง ⬇ รวมเติมน้ำมัน · ?next= พากลับหน้าเติมน้ำมันได้', () => {
    expect(html).toContain('fu = await FuelDB.open(db).exportRows();');
    expect(html).toContain('/[?&]next=(roster|shiftlog|skill|remind|fuel|store|announce|scan|pick|orders|files|dash|daily|items|stats|kpi|logis|truck|setup|send|tell)(?:&|$)/');
  });
});

describe('เมนู (team-shell.js) — เติมน้ำมัน', () => {
  function shell(fuelMe) {
    const store = new Map(fuelMe ? [['wms:team:fuel:me', JSON.stringify(fuelMe)]] : []);
    const w = { location: { pathname: '/app/team/', search: '' }, navigator: {},
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: () => {}, removeItem: () => {} },
      matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
      document: { head: { appendChild() {} }, documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
        createElement: () => ({}), querySelectorAll: () => [], addEventListener() {} } };
    new Function('window', read('team/team-shell.js'))(w);
    return w.TeamShell;
  }
  const B = 'https://x.test/team/';
  it('น้องที่ไม่อยู่ในรายชื่อคนเติม ไม่เห็นเมนู · น้องในรายชื่อเห็น · หัวหน้าเห็นพร้อมเลขรอตรวจ', () => {
    expect(shell(null).html({ base: B, role: 'staff', active: 'home' })).not.toContain('data-mod="fuel"');
    expect(shell({ listed: false }).html({ base: B, role: 'staff', active: 'home' })).not.toContain('data-mod="fuel"');
    expect(shell({ listed: true }).html({ base: B, role: 'staff', active: 'home' })).toContain('data-mod="fuel"');
    const head = shell({ listed: false, boss: true, wait: 3 }).html({ base: B, head: true, role: 'head', active: 'home' });
    expect(head).toMatch(/data-mod="fuel"[^>]*>.*เติมน้ำมัน<\/span><b class="sysmod-badge[^"]*"[^>]*>3<\/b>/);
    expect(shell({ listed: false, boss: true, wait: 2 }).sheetHtml({ base: B, head: true, role: 'head' })).toContain('เติมน้ำมัน');
  });
});

describe('หน้า HR เติมน้ำมัน (fuel/hr.html + team-share.js)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('ส่งรหัส HR + ช่วงวันไปที่ fuel_share_hr', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ now: 'x', people: [], recs: [] }) }));
    vi.stubGlobal('fetch', fetch);
    const w = { TEAM_CONFIG: { url: 'https://abcd.supabase.co', anonKey: 'sb_publishable_test' }, location: { search: '' } };
    new Function('window', 'globalThis', read('team/team-db.js'))(w, w);
    new Function('window', read('team/team-share.js'))(w);
    await w.TeamShare.call('fuel', 'รหัส-hr', { args: { p_from: '2026-11-21', p_to: '2026-12-20' } });
    const [url, opt] = fetch.mock.calls[0];
    expect(url).toBe('https://abcd.supabase.co/rest/v1/rpc/fuel_share_hr');
    expect(JSON.parse(opt.body)).toEqual({ p_token: 'รหัส-hr', p_from: '2026-11-21', p_to: '2026-12-20' });
  });
  it('ใช้รหัส HR ชุดเดียวกับหน้า HR ตารางกะ · ลิงก์ #k= ใช้ได้แล้วลบออกจากแถบที่อยู่ · ไม่ใช้ชีต', () => {
    const hr = read('team/fuel/hr.html');
    expect(hr).toContain("CFG_KEY = 'wms:team:hrView'");
    expect(read('team/roster/hr.html')).toContain("'wms:team:hrView'");
    expect(hr).toContain("TeamShare.call('fuel', code,");
    expect(hr).toContain("new URLSearchParams(location.hash.slice(1)).get('k')");
    expect(hr).toContain("history.replaceState(null, '', location.pathname + location.search)");
    expect(hr).not.toMatch(/wms-gas\.js|WmsGas|script\.google\.com/);
    expect(hr).toContain('<script src="../team-logo.js"></script>\n<script src="fuel-doc.js"></script>');
  });
});

describe('หน้าเติมน้ำมัน (fuel/index.html)', () => {
  const html = read('team/fuel/index.html');
  it('เข้าด้วยบัญชีทีม · กู้จากไฟล์สำรองเอาแต่ก้อน fuel/ · ลิงก์ HR ในโหมดซ้อมพาไปหน้า HR ซ้อม', () => {
    expect(html).toMatch(/<script src="\.\.\/team-config\.js"><\/script>\s*<script src="\.\.\/team-db\.js"><\/script>\s*<script src="\.\.\/team-gate\.js" data-page="fuel">/);
    expect(html).toContain('<div data-team-bar></div>');
    expect(html).toContain("return r && /^fuel\\//.test(r.k);");
    expect(html).toContain("(G.demo() ? '?team=demo' : '')");
    expect(html).toContain('listed: !!(L.me.fuel && L.me.fuel.active), boss: !!L.me.boss');
  });
  it('ยกจากชีตเดิม: อ่านเป็นไบต์ (UTF-8 / ภาษาไทยแบบเก่า) · ตรวจทุกแถวด้วย TeamFuel.oldImport · ผิด = บอกแถว ไม่ส่ง · บอกว่าไม่ต้องเปิดใน Excel', () => {
    expect(html).toContain('rd.readAsArrayBuffer(file);');
    expect(html).toContain('F.oldImport(F.csvText(new Uint8Array(rd.result)), L.people, today(), nick)');
    expect(html).toMatch(/if \(x\.err\) return toast\('⚠ ' \+ x\.err, true\);\s*if \(x\.bad\.length\) return alert\('⚠ ยังยกไม่ได้ — ยังไม่ได้ยกสักแถว/);
    expect(html).toContain("แล้วเลือกไฟล์ใหม่\\n\\n' + x.badText);");
    expect(html).not.toContain('function parseCsv');
    expect(html).toContain('<b>ไม่ต้องเปิดใน Excel</b>');
    expect(html).toContain('<b>ใส่รหัสให้ครบทุกคน</b>');
  });
  it('ค่าตั้งค่า คนตรวจ เวลาเตือน ย้ายไปหน้าตั้งค่า — หน้านี้มีแต่ลิงก์ · รายชื่อบนเอกสาร ยกข้อมูล สำรอง ยังอยู่ที่นี่', () => {
    for (const k of ['#fuel', '#people', '#alert']) expect(html).toContain('href="../setup/\' + esc(location.search) + \'' + k + '"');
    for (const gone of ['CFG_KEYS', 'bossHtml', 'pushWho', 'data-here', 'data-s="cfg"', 'data-s="boss"']) expect(html, gone).not.toContain(gone);
    for (const keep of ['data-s="people"', 'data-s="import"', 'data-s="export"', 'data-s="restore"']) expect(html, keep).toContain(keep);
  });
  it('เตือนบนมือถือ: น้องในรายชื่อที่ยังไม่เปิดรับเตือน ชวนเปิดจากหน้านี้', () => {
    expect(html).toContain('<script src="../team-remind.js"></script>');
    // ชวนเฉพาะคนในรายชื่อที่ใช้งานอยู่ และเครื่องนี้ยังไม่เปิดรับ · ลิงก์ไปหน้าเตือน (คงโหมดซ้อม)
    expect(html).toContain("if (p && p.active && (sup === 'ok' || sup === 'ios-install')) ask = !(await RM.device(demo, '../'));");
    expect(html).toContain('<a class="rm-ask" href="../remind/\' + esc(location.search) + \'">🔔 เปิดเตือนบนมือถือ');
    expect(html).toContain("base: '../' }) + pushAsk();");
    expect(read('team/remind/index.html')).toContain('คนเติมน้ำมันได้เตือนเมื่อยังไม่กดถึงปั๊ม / กลับคลังด้วย');
  });
});

describe('การ์ดกด (fuel-press.js)', () => {
  const D = F.duty(ROSTER, PEOPLE, '2026-12-22');
  it('สำรองวันที่ประจำลา: การ์ดเล็ก บอกว่าใครไม่มา · ปุ่ม "ฉันไปแทน<ชื่อเล่น>"', () => {
    const c = F.cardFor(D, EK);
    expect(c.card).toBe('small');
    const h = FP.cardHtml({ kind: 'small', rec: null, cfg: CFG, duty: D, me: c.me, sub: c.sub, now: '06:30' });
    expect(h).toContain('วันนี้บอลพักร้อน ไม่มีคนประจำในกะเช้า');
    expect(h).toContain('>ฉันไปแทนบอล</button>');
  });
  it('กดแล้ว: การ์ดใหญ่บอกว่าไปแทนใคร · ชื่อปั๊มอยู่บรรทัดของตัวเอง (หัวการ์ดไม่ตัดคำบนมือถือ) · ครบสองครั้ง = การ์ดเขียว', () => {
    const r = rec('2026-12-22', EK, { sub: BALL, ret_at: null });
    const h = FP.cardHtml({ kind: 'big', rec: r, cfg: CFG, duty: D, me: { kind: 'spare' }, now: '07:00' });
    expect(h).toContain('ถึงปั๊มแล้ว — เติมเสร็จกลับมาคลังแล้วกดอีกครั้ง · ไปแทนบอล');
    expect(h).toContain('<div class="fp-st">📍 ปั๊มตัวอย่าง</div>');
    expect(h).toContain('<div class="fp-h"><span>⛽ เติมน้ำมันเช้านี้</span>');
    const done = FP.cardHtml({ kind: 'big', rec: rec('2026-12-22', EK), cfg: CFG, duty: D, me: { kind: 'spare' }, now: '09:50' });
    expect(done).toContain('class="fp-card done"');
    expect(done).toContain('วันนี้ครบแล้ว');
  });
});

describe('ใบ A4 (fuel-doc.js) — 1 คน 1 แผ่นเสมอ', () => {
  const cyc = F.cycleOf('2026-12-25', CFG);
  const days = F.cycleDays(cyc);
  const page = (n, cfg = CFG) => FDOC.html({ emp: EK, person: { fname: 'นายเอก ตัวอย่าง', code: '0032', pos: 'พนักงาน' }, cyc, cfg, holidays: [],
    recs: days.slice(0, n).map((d) => rec(d, EK)), log: null, nick: (e) => e, when: 'x' });
  it('ไปเยอะ = บีบแถว (เกิน 16 วัน dense · เกิน 24 วัน tight) ให้ลายเซ็นยังอยู่แผ่นเดียวกัน · คอลัมน์กว้างคงที่', () => {
    expect(days.length).toBe(31);
    expect(page(10)).toMatch(/^<div class="fd">/);
    expect(page(17)).toMatch(/^<div class="fd dense">/);
    expect(page(31)).toMatch(/^<div class="fd tight">/);
    expect(page(31)).toContain('<colgroup>');
    expect(page(31)).toContain('รวม <b>31</b> วัน × 60 บาท = <b>1,860</b> บาท');
  });
  it('ลายเซ็น 3 ช่อง (มีที่เซ็นเหนือเส้น) · ยังไม่ใส่ค่าเดินทาง = บอกแค่จำนวนวัน · ไม่มีวันที่ไป = ขึ้นว่าไม่มี', () => {
    const h = page(3);
    expect(h.match(/<div class="fd-sign"><i><\/i>/g)).toHaveLength(3);
    expect(h).toContain('(นายเอก ตัวอย่าง)<b>ผู้ไปเติมน้ำมัน</b>');
    expect(h).toContain('(หัวหน้า ก)<b>หัวหน้า Outbound</b>');
    expect(h).toContain('(หัวหน้า ข)<b>หัวหน้า Transport</b>');
    const noRate = page(3, { ...CFG, rate: null });
    expect(noRate).toContain('รวม <b>3</b> วัน</div>');
    expect(noRate).not.toContain('บาท =');
    expect(page(0)).toContain('รอบนี้ไม่มีวันที่ไป');
  });
});
