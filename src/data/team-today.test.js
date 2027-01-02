/**
 * public/team/team-today.js — หน้า "วันนี้" ของแอปทีม (ใครเข้ากะ ใครลา งานค้าง ออเดอร์)
 * คิดจากข้อมูลตารางกะชุดเดียวกับหน้าตารางกะ / สมุดกะ — ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/roster/roster-people.js'))(win);
new Function('window', read('team/roster/roster-calc.js'))(win);
new Function('window', read('team/team-today.js'))(win);
const TD = win.TeamToday;

// คาบเริ่ม 15 พ.ย. กลุ่ม A กะเช้า · วันที่ใช้ทดสอบ 8 ธ.ค. 2026 (อังคาร)
const DATA = {
  periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }],
  holidays: [{ date: '2026-12-05', name: 'วันพ่อแห่งชาติ' }],
  employees: [
    { name: 'นายสมชาย ใจดี', nick: 'ชาย', group: 'A', dayOff: 0 },
    { name: 'นางสาววิภา สมมติ', group: 'A', dayOff: 0 },
    { name: 'นายมานพ ทดสอบ', group: 'A', dayOff: 2 },          // หยุดอังคาร — ไม่ขึ้นทั้งคนมาและคนลา
    { name: 'นายก้อง บ่ายดี', group: 'B', dayOff: 0 },
  ],
  outsource: [{ name: 'OS เอ', group: 'A' }],
  overrides: { '2026-12-08|นางสาววิภา สมมติ': 'SL' },
  late: { '2026-12-08|นายก้อง บ่ายดี': 15 },
  osExtra: { '2026-12-08|morning': { req: 3 } },
  shiftLog: {
    a: { kind: 'order', open: true, date: '2026-12-06' },
    b: { kind: 'handover', open: true, date: '2026-12-08' },
    c: { kind: 'order', open: false, date: '2026-12-01' },
    'ack-2026-12-08-morning': { kind: 'ack', open: true, date: '2026-12-08' },
    'orders-2026-12-08': { kind: 'orders', date: '2026-12-08', shift: 'morning', orders: 1240, pieces: 1890, by: 'ชาย' },
    'done-2026-12-07-morning': { kind: 'done', date: '2026-12-07', shift: 'morning', time: '15:50', by: 'ชาย' },
    'done-2026-12-07-evening': { kind: 'done', date: '2026-12-07', shift: 'evening', time: '23:40', by: 'ก้อง' },
  },
};
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);

describe('หน้าวันนี้ — คนเข้ากะ / ลา / สาย', () => {
  const t = TD.build(DATA, at(8, 10, 30));

  it('การ์ดกะเรียงตามเวลาเข้า · 10:30 = กะเช้ากำลังทำงาน', () => {
    expect(t.date).toBe('2026-12-08');
    expect(t.shifts.map((s) => [s.id, s.name, s.time, s.now, s.ended])).toEqual([
      ['morning', 'กะเช้า', '07:00-16:00', true, false],
      ['evening', 'กะบ่าย', '16:00-24:00', false, false],
    ]);
    expect(t.shifts.map((s) => s.art)).toEqual(['morning', 'evening']);
  });

  it('นับแบบแถว "มาทำงาน" ของตารางกะ: พนักงาน + OS ประจำ + OS เสริม (ยังไม่กรอกมาจริง = ตามที่ขอ)', () => {
    const m = t.shifts[0];
    expect(m.people.map((p) => p.name)).toEqual(['นายสมชาย ใจดี', 'OS เอ']);
    expect(m.people[1].os).toBe(true);
    expect([m.staff, m.os, m.extra, m.extraReq, m.total]).toEqual([1, 1, 3, true, 5]);
    expect(t.shifts[1].people.map((p) => p.name)).toEqual(['นายก้อง บ่ายดี']);
  });

  it('ลา / ขาด แยกออกมา (คนหยุดประจำไม่ขึ้น) · สายบอกนาที', () => {
    expect(t.leave).toEqual([{ name: 'นางสาววิภา สมมติ', nick: '', label: 'ลาป่วย', shift: 'morning' }]);
    expect(t.late).toEqual([{ name: 'นายก้อง บ่ายดี', nick: '', min: 15, shift: 'evening' }]);
    // คนหยุดประจำไม่ใช่ลา / ขาด / มาทำงาน — อยู่ใน off ของกะตัวเองที่เดียว (มือถือหัวหน้า "หยุด …")
    expect(t.shifts.map((s) => s.off.map((p) => p.name))).toEqual([['นายมานพ ทดสอบ'], []]);
    t.shifts.forEach((s) => { delete s.off; });
    expect(JSON.stringify(t)).not.toContain('มานพ');
  });
});

describe('หน้าวันนี้ — สมุดกะ / ออเดอร์', () => {
  it('งานค้าง: ไม่นับ ack / ที่ปิดแล้ว · ค้างข้ามวันแยกให้เห็น', () => {
    expect(TD.build(DATA, at(8, 10)).open).toEqual({ n: 2, old: 1, oldest: '2026-12-06' });
  });

  it('ออเดอร์วันนี้ที่กะเช้ากรอก · เมื่อวานกะสุดท้ายเสร็จกี่โมง', () => {
    const o = TD.build(DATA, at(8, 10)).orders;
    expect(o.today).toEqual({ orders: 1240, pieces: 1890, by: 'ชาย' });
    expect(o.yDone).toEqual({ time: '23:40', name: 'กะบ่าย' });
    expect(TD.build(DATA, at(9, 10)).orders.today).toBeNull();
  });

  it('17:00 กะเช้าเลยเวลาเลิกแล้วยังไม่กด 🏁 = เตือน · กดแล้วเห็นเวลา', () => {
    const t = TD.build(DATA, at(8, 17));
    expect(t.shifts.map((s) => [s.now, s.ended, s.done])).toEqual([[false, true, null], [true, false, null]]);
    const d2 = { ...DATA, shiftLog: { ...DATA.shiftLog, 'done-2026-12-08-morning': { kind: 'done', time: '16:20', by: 'ชาย' } } };
    expect(TD.build(d2, at(8, 17)).shifts[0].done).toEqual({ time: '16:20', by: 'ชาย' });
  });

  it('กะทับเวลากัน (07–16 กับ 10–19): กะเช้าไม่ขึ้นว่าเลยเวลาตั้งแต่กะสายเข้า — เลิก 16:00 ถึงเตือน', () => {
    const d = { ...DATA, shiftDefs: [{ from: '2026-12-01', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }] };
    const st = (h, m) => TD.build(d, at(8, h, m)).shifts.map((s) => [s.now, s.ended]);
    expect(st(9)).toEqual([[true, false], [false, false]]);
    expect(st(10)).toEqual([[true, false], [true, false]]);
    expect(st(15, 59)).toEqual([[true, false], [true, false]]);
    expect(st(16)).toEqual([[false, true], [true, false]]);
    expect(st(19).map((x) => x[1])).toEqual([true, true]);
  });

  it('ตี 6 ก่อนกะแรกเข้า — ยังไม่มีกะไหนของวันนี้เริ่ม', () => {
    expect(TD.build(DATA, at(9, 6)).shifts.map((s) => [s.now, s.ended])).toEqual([[false, false], [false, false]]);
  });
});

describe('หน้าวันนี้ — กรณีข้อมูลไม่ครบ / ข้อความ', () => {
  it('วันหยุดพิเศษขึ้นชื่อวัน · ทุกคนหยุด = ไม่มีคนเข้ากะ ไม่มีคนลา', () => {
    const t = TD.build(DATA, at(5, 9));
    expect(t.holiday).toBe('วันพ่อแห่งชาติ');
    expect(t.shifts.every((s) => s.people.length === 0)).toBe(true);
    expect(t.leave).toEqual([]);
  });

  it('ยังไม่มีคาบ / ข้อมูลว่าง — ไม่พัง ได้การ์ดกะเปล่า', () => {
    for (const d of [{}, { employees: [] }, null]) {
      const t = TD.build(d, at(8, 10));
      expect(t.noPeriod).toBe(true);
      expect(t.shifts).toHaveLength(2);
      expect(t.shifts.every((s) => s.total === 0 && s.people.length === 0)).toBe(true);
      expect(t.open).toEqual({ n: 0, old: 0, oldest: '' });
    }
  });

  it('ชื่อในการ์ด: ชื่อเล่นก่อน ไม่มีใช้ชื่อแรก (ตัดคำนำหน้า)', () => {
    expect(TD.short({ name: 'นายสมชาย ใจดี', nick: 'ชาย' })).toBe('ชาย');
    expect(TD.short({ name: 'นางสาววิภา สมมติ' })).toBe('วิภา');
    expect(TD.short({ name: 'OS เอ' })).toBe('OS');
    expect(TD.short({ name: 'OS เอ', os: true })).toBe('OS เอ');
  });

  it('วันที่ไทย · คำทักตามเวลา · รูปประจำกะตามเวลาเข้า', () => {
    expect(TD.dateText(at(5, 9))).toBe('เสาร์ 5 ธ.ค. 2569');
    expect([4, 8, 13, 19].map((h) => TD.greet(at(8, h)))).toEqual(['ดึกแล้ว ทำงานกะดึกอยู่', 'สวัสดีตอนเช้า', 'สวัสดีตอนบ่าย', 'สวัสดีตอนเย็น']);
    expect(['07:00', '10:00', '16:00', '22:00'].map(TD.art)).toEqual(['morning', 'morning', 'evening', 'night']);
  });

  it('ฉากหน้าเข้าสู่ระบบตามเวลา: ตี 5–บ่าย 3 กว่า เช้า · 4 โมงเย็น–1 ทุ่ม เย็น · นอกนั้นกลางคืน', () => {
    const at5 = (h, m = 0) => TD.scene(at(5, h, m));
    expect([0, 4, 5, 9, 15].map((h) => at5(h))).toEqual(['night', 'night', 'morning', 'morning', 'morning']);
    expect([at5(15, 59), at5(16), at5(18, 59), at5(19), at5(23, 59)]).toEqual(['morning', 'evening', 'evening', 'night', 'night']);
  });
});

describe('หน้าเข้าสู่ระบบแอปทีม', () => {
  const PAGE = read('team/index.html');
  const art = (n) => path.resolve(__dirname, '../../public/team/art', n);

  it('ฉากโกดังซ้ายมีครบ 3 ช่วงเวลา (+ ชุดปีใหม่) · ไม่มีไฟล์ = ซ่อนรูป เหลือพื้นกรมท่า', () => {
    for (const s of ['morning', 'evening', 'night']) {
      expect(fs.existsSync(art(`login-${s}.webp`)), `ไม่มี login-${s}.webp`).toBe(true);
      expect(fs.existsSync(art(`login-${s}-ny.webp`)), `ไม่มี login-${s}-ny.webp`).toBe(true);
    }
    expect(PAGE).toContain("plain = 'art/login-' + sc + '.webp', src = window.TeamArt ? TeamArt.url('login-' + sc, t) : plain");
    expect(PAGE).toMatch(/<img class="tm-scene" id="scene"[^>]*onerror="this\.classList\.add\('img-gone'\)"/);
  });

  it('น้องกล่องขยับ แต่หยุดเมื่อเครื่องตั้งลดการเคลื่อนไหว · ซ่อนอยู่ก็ไม่หน่วงการเข้า', () => {
    expect(PAGE).toContain('@media (prefers-reduced-motion:reduce){ .tm-hero *,.tm-hero::after{animation:none!important} }');
    expect(PAGE).toContain("if (!h || !h.offsetParent || (REDUCE && REDUCE.matches)) return Promise.resolve();");
    expect(PAGE).toContain('id="hero" aria-hidden="true"');
  });

  it('การ์ด: ปุ่มเข้าเด่นปุ่มเดียว สมัครเป็นลิงก์ · 👁 บอกสถานะให้โปรแกรมอ่านจอ · จำแค่อีเมล ไม่จำรหัส', () => {
    expect(PAGE).toContain('<button type="submit" class="btn pri au-go" id="a-in">');
    expect(PAGE).toContain('<button type="button" class="btn link" id="a-up">สมัครใหม่</button>');
    expect(PAGE).toContain("b.setAttribute('aria-pressed', String(open)); b.setAttribute('aria-label', label);");
    expect(PAGE).toContain("EMAIL_KEY = 'wms:team:email'");
    expect(PAGE).not.toMatch(/localStorage\.setItem\([^)]*a-pw/);
    expect(PAGE).toContain('aria-controls="au-help"');
  });
});

describe('หน้าวันนี้ — วันนี้ / พรุ่งนี้มีอะไร', () => {
  const D = { ...DATA, extraPro: [],
    events: [{ id: 'e1', from: '2026-12-07', to: '2026-12-10', name: 'ลดสมมติ', kind: 'promo' }, { id: 'e2', from: '2026-12-09', name: 'นับสต๊อก', kind: 'event' }] };
  it('8 ธ.ค.: วันนี้มีโปรบริษัท · พรุ่งนี้กิจกรรม (โปรเดิมไม่ขึ้นซ้ำ)', () => {
    const t = TD.build(D, at(8, 9));
    expect(t.notes.today.map((n) => [n.kind, n.name])).toEqual([['promo', 'ลดสมมติ']]);
    expect(t.notes.tomorrow.map((n) => [n.kind, n.name])).toEqual([['event', 'นับสต๊อก']]);
  });
  it('11 ธ.ค.: พรุ่งนี้ 12.12 วันโปรฯ + วันสุดท้ายคาบ · 4 ธ.ค.: พรุ่งนี้วันหยุด (วันนี้ไม่ขึ้นวันหยุดซ้ำกับป้าย)', () => {
    expect(TD.build(D, at(11, 9)).notes.tomorrow.map((n) => n.kind)).toEqual(['pro', 'last']);
    expect(TD.build(D, at(4, 9)).notes.tomorrow.map((n) => [n.kind, n.name])).toEqual([['hol', 'วันพ่อแห่งชาติ']]);
    expect(TD.build(D, at(5, 9)).notes.today).toEqual([]);   // วันหยุด 5 ธ.ค. ขึ้นที่ holiday · วันพ่อไม่ขึ้นซ้ำ
  });
});

describe('หน้าแรกแอปทีมใช้หน้าวันนี้', () => {
  const PAGE = read('team/index.html'), LOG = read('team/shiftlog/index.html'), SHELL = read('team/team-shell.js');

  it('โหลดตัวคิดกฎช่องตัวเดียวกับหน้าตารางกะ แล้วค่อย team-today.js', () => {
    const order = ['../wms-shifts.js', 'roster/roster-people.js', 'roster/roster-calc.js', 'team-today.js'].map((s) => PAGE.indexOf('<script src="' + s + '">'));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const id of ['td-greet', 'td-date', 'td-sync', 'td-body', 'td-head']) expect(PAGE).toContain(`id="${id}"`);
  });

  it('เมนูแรกชื่อ "วันนี้" · ปุ่มเพิ่มออเดอร์เปิดฟอร์มในสมุดกะ (#add) แล้วล้าง #', () => {
    expect(SHELL).toContain("{ id: 'home', label: 'วันนี้', icon: 'sun'");
    expect(PAGE).toContain('data-go="shiftlog" data-h="#add"');
    expect(LOG).toContain("if(location.hash==='#add'){history.replaceState(null,'',location.pathname+location.search);openForm('order');}");
  });

  it('รูปใน art/ ทุกรูปซ่อนตัวเองถ้าไม่มีไฟล์ (ไม่ขึ้นไอคอนรูปแตก)', () => {
    for (const src of [PAGE, LOG]) {
      const tags = src.match(/<img[^>]*art\/[^>]*>/g) || [];
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) expect(tag).toMatch(/onerror=/);
    }
    expect(PAGE).toContain("onerror=\"this.classList.add(\\'img-gone\\')\"");
  });

  it('น้องกล่องทุกท่าที่หน้าแอปทีมชี้ไปมีไฟล์ใน team/art/ (รูปประจำกะยังไม่มีได้ — ขึ้นสีพื้นแทน)', () => {
    const names = new Set([...PAGE.matchAll(/art\/(mascot-[a-z]+)\.webp/g), ...PAGE.matchAll(/img\('(mascot-[a-z]+)'\)/g), ...LOG.matchAll(/art\/(mascot-[a-z]+)\.webp/g)].map((m) => m[1]));
    expect(names.size).toBeGreaterThan(3);
    for (const n of names) expect(fs.existsSync(path.resolve(__dirname, '../../public/team/art', n + '.webp')), `ไม่มีไฟล์ team/art/${n}.webp`).toBe(true);
  });

  it('ดึงของล่าสุดจากแอปทีมเฉพาะตอนแท็บวันนี้ / งานหัวหน้าเปิดอยู่ (ตัวซิงก์เดียวกับสองหน้า)', () => {
    // + แท็บทีมของหัวหน้า (ต้องมีรายชื่อในตารางกะไว้ผูกบัญชีพนักงาน)
    expect(PAGE).toContain("if (homeBusy || !db || $('v-app').hidden || (tab !== 'home' && tab !== 'tasks' && !(tab === 'team' && isHead())) || !myMember()) return;");
    expect(PAGE).toContain('status: syncStatus,');
  });
});

describe('🎯 ส่งถูกเดือนนี้ — มีสมุดกะโหลดอยู่ถึงคิด', () => {
  const w2 = {};
  ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/team-today.js']
    .forEach((f) => new Function('window', read(f))(w2));
  const at = new Date(2026, 11, 8, 10);

  it('ไม่มี shiftlog.js — ไม่มีช่องนี้', () => {
    expect(TD.build(DATA, at).err).toBe(null);
  });

  it('ความแม่นยำจากออเดอร์ที่กรอก · กะที่มีคนทำงานแต่ยังไม่ตอบนับเป็นยังไม่ตอบ', () => {
    const shiftLog = {
      'orders-2026-12-07': { kind: 'orders', date: '2026-12-07', shift: 'morning', orders: 400, by: 'ชาย', at: 1 },
      'err-a': { kind: 'err', date: '2026-12-07', shift: 'morning', found: 'after', type: 'item', by: 'ชาย', at: 2 },
      'err-b': { kind: 'err', date: '2026-12-07', shift: 'evening', found: 'before', type: 'qty', by: 'ชาย', at: 3 },
      'errq-2026-12-01-morning': { kind: 'errq', date: '2026-12-01', shift: 'morning', ans: 'none', by: 'ชาย', at: 4 },
    };
    const e = w2.TeamToday.build({ ...DATA, shiftLog }, at).err;
    expect(e).toMatchObject({ accuracy: 99.75, oneIn: 400, escaped: 1, caught: 1, partial: true });
    expect(e.unanswered).toBeGreaterThan(0);   // วันก่อน ๆ ของเดือนที่มีคนเข้ากะ แต่ยังไม่มีใครตอบ
  });

  it('หน้าแอปทีมโหลด shiftlog.js ก่อน team-today.js · ช่องกดไปแท็บ 🎯 ส่งผิด', () => {
    const page = read('team/index.html');
    expect(page.indexOf('<script src="shiftlog/shiftlog.js">')).toBeGreaterThan(0);
    expect(page.indexOf('<script src="shiftlog/shiftlog.js">')).toBeLessThan(page.indexOf('<script src="team-today.js">'));
    expect(page).toContain("href=\"shiftlog/' + Q + '#err\"");
  });
});

describe('ต้อนรับครั้งแรกของวัน — คลิปน้องกล่องตามเวลา', () => {
  const PAGE = read('team/index.html');
  const art = (n) => path.resolve(__dirname, '../../public/team/art', n);
  const CODE = /\n  var INTRO_KEY[\s\S]*?timers\.push\(setTimeout\(close, 9000\)\);\n  \}/.exec(PAGE)[0];

  /** ฟังก์ชัน intro() จากหน้าจริง รันบนหน้าปลอม — คืนของที่ใช้ตรวจ */
  function load({ search = '', reduce = false, saveData = false, play = 'ok', store = {} } = {}) {
    const timers = [];
    const listeners = {};
    const vid = { muted: false, currentTime: 0, duration: 5, on: {}, addEventListener(k, f) { this.on[k] = f; }, play() { return play === 'ok' ? Promise.resolve() : Promise.reject(new Error('blocked')); } };
    const el = (id) => ({ id, hidden: id === 'intro', innerHTML: '', textContent: '', style: { width: '', props: {}, setProperty(k, v) { this.props[k] = v; } },
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); } },
      querySelector() { return /<video/.test(this.innerHTML) ? vid : null; }, focus() {} });
    const els = {}; ['intro', 'intro-v', 'intro-bar', 'intro-bar-w', 'intro-hi', 'intro-date'].forEach((k) => { els[k] = el(k); });
    const ls = { ...store, getItem(k) { return k in this ? this[k] : null; }, setItem(k, v) { this[k] = String(v); } };
    const doc = { addEventListener(k, f) { listeners[k] = f; }, removeEventListener(k) { delete listeners[k]; } };
    const g = {
      $: (id) => els[id], localStorage: ls, document: doc, location: { search },
      navigator: { connection: saveData ? { saveData: true } : undefined },
      matchMedia: () => ({ matches: reduce }),
      setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (i) => { if (timers[i - 1]) timers[i - 1].f = () => {}; },
      TeamToday: TD, TeamArt: { season: (t) => ((t.getMonth() === 11 && t.getDate() >= 25) || (t.getMonth() === 0 && t.getDate() <= 5) ? 'ny' : t.getMonth() === 3 && t.getDate() === 13 ? 'songkran' : '') },
    };
    g.window = g;
    const run = new Function(...Object.keys(g), CODE + '\nreturn { intro: intro, introClip: introClip, ymd: ymd };');
    const api = run(...Object.values(g));
    const fire = (ms) => timers.filter((x) => x.ms === ms).forEach((x) => x.f());
    return { ...api, els, vid, ls, timers, listeners, fire };
  }

  it('มีคลิป + ภาพแรกครบ เช้า / เย็น / กลางคืน / ปีใหม่ · ไฟล์เล็กพอโหลดบนมือถือ', () => {
    for (const n of ['morning', 'evening', 'night', 'morning-2', 'evening-2', 'night-2', 'morning-3', 'evening-3', 'night-3', 'ny', 'cny', 'songkran', 'loy']) {
      expect(fs.existsSync(art(`intro-${n}.mp4`)), `ไม่มี intro-${n}.mp4`).toBe(true);
      expect(fs.existsSync(art(`intro-${n}.webp`)), `ไม่มี intro-${n}.webp`).toBe(true);
      expect(fs.statSync(art(`intro-${n}.mp4`)).size, `intro-${n}.mp4 ใหญ่เกิน`).toBeLessThan(900 * 1024);
    }
  });

  it('เลือกคลิปตามเวลา · 25 ธ.ค. – 5 ม.ค. ใช้ชุดปีใหม่', () => {
    const { introClip } = load();
    // วันปกติหมุนสามชุดทีละวัน — ทั้งวันใช้ชุดเดียวกัน ข้ามเดือนก็ยังหมุนต่อ
    const clip = (d, h) => introClip(new Date(2026, 5, d, h)), base = (d, h) => 'intro-' + TD.scene(new Date(2026, 5, d, h));
    const set = (d, h) => { expect(clip(d, h).startsWith(base(d, h))).toBe(true); return clip(d, h).slice(base(d, h).length); };
    for (const d of [10, 11, 12, 29, 30, 31, 32]) for (const h of [18, 22]) expect(set(d, h)).toBe(set(d, 8));
    expect([10, 11, 12].map((d) => set(d, 8)).sort()).toEqual(['', '-2', '-3']);
    for (const d of [10, 20, 29, 30, 31]) expect(set(d + 3, 8)).toBe(set(d, 8));
    for (const d of [28, 29, 30, 31]) expect(set(d + 1, 8)).not.toBe(set(d, 8));
    expect(introClip(new Date(2026, 11, 31, 21))).toBe('intro-ny');
    expect(introClip(new Date(2027, 0, 5, 9))).toBe('intro-ny');
    expect(introClip(new Date(2027, 0, 6, 9))).not.toBe('intro-ny');
    expect(introClip(new Date(2027, 3, 13, 9))).toBe('intro-songkran');
  });

  it('ขึ้นวันละครั้งต่อเครื่อง: ครั้งแรกเล่นคลิปเงียบ ทักชื่อ · เปิดซ้ำวันเดียวกันไม่ขึ้น', () => {
    const x = load();
    x.intro({ name: 'บอย' });
    expect(x.els.intro.hidden).toBe(false);
    expect(x.els['intro-v'].innerHTML).toMatch(/<video muted playsinline autoplay[^>]*poster="art\/intro-[\w-]+\.webp"[\s\S]*src="art\/intro-[\w-]+\.mp4"/);
    expect(x.vid.muted).toBe(true);
    expect(x.els['intro-hi'].textContent).toMatch(/ บอย$/);
    expect(x.ls['wms:team:intro']).toBe(x.ymd(new Date()));
    // จบคลิป = เข้าแอป
    x.vid.on.ended(); x.fire(450);
    expect(x.els.intro.hidden).toBe(true);
    expect(x.els['intro-v'].innerHTML).toBe('');
    // วันเดียวกันเปิดอีก
    x.intro({ name: 'บอย' });
    expect(x.els.intro.hidden).toBe(true);
  });

  it('เมื่อวานเคยเห็น = วันนี้ขึ้นอีก · ?nointro = ไม่ขึ้น', () => {
    const y = load({ store: { 'wms:team:intro': '2000-01-01' } });
    y.intro(null);
    expect(y.els.intro.hidden).toBe(false);
    expect(y.els['intro-hi'].textContent).toBe(TD.greet(new Date()));
    const n = load({ search: '?nointro' });
    n.intro(null);
    expect(n.els.intro.hidden).toBe(true);
  });

  it('แตะ / กดปุ่มใดก็เข้า · กดปุ่มแล้วไม่ไปทำงานในหน้า', () => {
    const x = load();
    x.intro(null);
    x.els.intro.onclick(); x.fire(450);
    expect(x.els.intro.hidden).toBe(true);
    const k = load();
    k.intro(null);
    const ev = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    k.listeners.keydown(ev); k.fire(450);
    expect(ev.prevented && ev.stopped).toBe(true);
    expect(k.els.intro.hidden).toBe(true);
    expect(k.listeners.keydown).toBeUndefined();
  });

  it('ลดการเคลื่อนไหว / ประหยัดเน็ต = ภาพนิ่ง 1.6 วิ ไม่โหลดคลิป', () => {
    for (const o of [{ reduce: true }, { saveData: true }]) {
      const x = load(o);
      x.intro(null);
      expect(x.els['intro-v'].innerHTML).toMatch(/^<img src="art\/intro-\w+\.webp"/);   // ภาพนิ่งใช้ชุดแรกเสมอ (ไม่มี -2 / -3)
      expect(x.els['intro-bar-w'].hidden).toBe(true);
      x.fire(1600); x.fire(450);
      expect(x.els.intro.hidden).toBe(true);
    }
  });

  it('ไม่มีไฟล์ / เน็ตช้า / เครื่องไม่ให้เล่นเอง — ไม่ค้าง เข้าแอปเอง', async () => {
    const e = load(); e.intro(null); e.vid.on.error(); e.fire(450);
    expect(e.els.intro.hidden).toBe(true);
    const slow = load(); slow.intro(null); slow.fire(3500); slow.fire(450);
    expect(slow.els.intro.hidden).toBe(true);
    const moving = load(); moving.intro(null); moving.vid.currentTime = 1.2; moving.fire(3500);
    expect(moving.els.intro.hidden).toBe(false);   // คลิปเล่นอยู่ ไม่ตัด
    moving.fire(9000); moving.fire(450);
    expect(moving.els.intro.hidden).toBe(true);
    const blocked = load({ play: 'no' }); blocked.intro(null);
    await Promise.resolve(); await Promise.resolve();
    expect(blocked.timers.some((t) => t.ms === 1600)).toBe(true);
  });

  it('หน้าแอปเรียกตอนเข้าแอปเท่านั้น (ไม่ใช่ตอนพาไปหน้าอื่นด้วย ?next=) · ซ้อนบนทุกอย่าง · พิมพ์ไม่ติด', () => {
    expect(PAGE).toContain("show('app'); if (!filmHash() && !annWant) { if (filmDue()) film(); else intro(myMember()); } return openTab(tabFromHash());");
    expect(PAGE.indexOf("if (nx) { location.replace(")).toBeLessThan(PAGE.indexOf('intro(myMember())'));
    expect(PAGE).toContain('<div class="tm-intro" id="intro" hidden role="dialog"');
    expect(PAGE).toContain('.tm-intro{position:fixed;inset:0;z-index:5000;');
    expect(PAGE).toContain('@media print{ .tm-intro{display:none!important} }');
  });
});
