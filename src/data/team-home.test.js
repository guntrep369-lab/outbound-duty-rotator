/**
 * public/team/team-home.js — หน้า "วันนี้" ของพนักงาน: ต้องทำวันนี้ · กะของฉัน · พรุ่งนี้ · สัปดาห์ของฉัน · ข่าวดี
 * ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const win = {};
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/team-today.js',
  'team/skill/skill.js', 'team/skill/pts.js', 'team/team-home.js']) new Function('window', read(f))(win);
const H = win.TeamHome, P = win.TeamPts, K = win.TeamSkill;

const CHAI = 'นายสมชาย ใจดี', WIPA = 'นางสาววิภา สมมติ', MANOP = 'นายมานพ ทดสอบ', KONG = 'นายก้อง บ่ายดี';
// คาบเริ่ม 15 พ.ย. กลุ่ม A กะเช้า (คาบถัดไป 13 ธ.ค. สลับ) · วันที่ทดสอบ อังคาร 8 ธ.ค. 2026 (กะเช้า 07–16 · กะบ่าย 16–24)
const base = () => ({
  periods: [{ id: 'p1', start: '2026-11-15', groupA: 'morning' }, { id: 'p2', start: '2026-12-13', groupA: 'evening' }],
  holidays: [],
  employees: [
    { name: CHAI, nick: 'ชาย', group: 'A', dayOff: 0 },
    { name: WIPA, nick: 'วิภา', group: 'A', dayOff: 0 },
    { name: MANOP, nick: 'นพ', group: 'A', dayOff: 2 },
    { name: KONG, nick: 'ก้อง', group: 'B', dayOff: 0 },
  ],
  outsource: [{ name: 'OS เอ', group: 'A' }],
  overrides: {},
  // OT ของเมื่อวาน (จ. 7) ตอบครบแล้ว — แถว "OT เมื่อวาน" ทดสอบแยกในหัวข้อของมัน (ไม่มี acc = ไม่มีแต้ม)
  shiftLog: Object.fromEntries([CHAI, WIPA, MANOP, KONG].map((n) => [`otans-2026-12-07-${n}`, { kind: 'otans', date: '2026-12-07', name: n, h: 0, by: 'x', at: 1 }])),
  ot: {},
});
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
const todoOf = (R, emp, now, extra = {}) => H.todo({ R, emp, now, my: H.myDay(R, emp, now), ...extra });

describe('วันของฉัน — กะ กับใคร กะอื่น · หลังเที่ยงคืน', () => {
  it('กะเช้า 10:30 — ตอนนี้ · กับคนอื่นในกะ (พนักงานก่อน OS) · กะบ่ายบรรทัดเดียว', () => {
    const my = H.myDay(base(), CHAI, at(8, 10, 30));
    expect(my.day).toBe('2026-12-08');
    expect(my.shifts.map((s) => [s.id, s.name, s.end, s.now, s.ended, s.with])).toEqual([['morning', 'กะเช้า', '16:00', true, false, ['วิภา', 'OS เอ']]]);
    expect(my.others.map((s) => [s.id, s.name, s.n])).toEqual([['evening', 'กะบ่าย', 1]]);
    expect([my.leave, my.off, my.first]).toEqual([null, false, 'morning']);
  });
  it('ลา = วันนี้คุณลา · วันหยุดประจำ = หยุด', () => {
    const R = base();
    R.overrides[`2026-12-08|${WIPA}`] = 'SL';
    expect(H.myDay(R, WIPA, at(8, 10)).leave).toEqual({ label: 'ลาป่วย', shift: 'morning' });
    const off = H.myDay(R, MANOP, at(8, 10));
    expect([off.shifts.length, off.leave, off.off]).toEqual([0, null, true]);
  });
  it('ตี 1 ยังเป็นวันของเมื่อวาน — แต่ถ้าเมื่อวานไม่ได้เข้ากะ ใช้วันนี้', () => {
    const R = base();
    expect(H.myDay(R, KONG, at(9, 1)).day).toBe('2026-12-08');
    expect(H.myDay(R, MANOP, at(9, 1)).day).toBe('2026-12-09');
  });
});

describe('ต้องทำวันนี้', () => {
  it('ระหว่างกะ: ปิดกะ (อีกกี่ชั่วโมง) · ลง OT · ลงยอดออเดอร์ (กะแรกของวัน) · ไม่มีแต้มเมื่อร้านปิด', () => {
    const x = todoOf(base(), CHAI, at(8, 13, 30));
    expect(x.rows.map((r) => [r.k, r.label, r.hint, r.pts, r.done, r.due, r.href])).toEqual([
      ['close', 'ปิดกะเช้า', 'หลัง 16:00 · อีก 2 ชม. 30 นาที', 0, false, false, 'shiftlog/'],
      ['ot', 'ลง OT วันนี้', 'ไม่มีก็กด ไม่มี', 0, false, false, 'shiftlog/#ot'],
      ['orders', 'ลงยอดออเดอร์', 'กรอกหลังจัดงานรอบ cutoff สุดท้าย', 0, false, false, 'shiftlog/'],
    ]);
    expect([x.left, x.allDone]).toEqual([3, false]);
  });
  it('ชั่วโมงสุดท้ายของกะ = เหลือง · เลยเวลา = "เลยเวลาเลิกแล้ว" · กะบ่ายไม่มีแถวออเดอร์', () => {
    expect(todoOf(base(), CHAI, at(8, 15, 10)).rows[0]).toMatchObject({ due: true, hint: 'หลัง 16:00 · อีก 50 นาที' });
    expect(todoOf(base(), CHAI, at(8, 16, 30)).rows[0]).toMatchObject({ due: true, hint: 'เลยเวลาเลิกแล้ว' });
    expect(todoOf(base(), KONG, at(8, 17)).rows.map((r) => r.k)).toEqual(['close', 'ot']);
  });
  it('คนอื่นปิดกะ / ลงออเดอร์แล้ว = เสร็จ ไม่มีแต้ม · เสร็จแล้วจมลงล่าง', () => {
    const R = base();
    R.shiftLog['done-2026-12-08-morning'] = { kind: 'done', date: '2026-12-08', shift: 'morning', time: '15:50', by: 'วิภา', acc: WIPA, at: at(8, 15, 50).getTime() };
    R.shiftLog['orders-2026-12-08'] = { kind: 'orders', date: '2026-12-08', shift: 'morning', orders: 1240, by: 'วิภา', acc: WIPA, at: at(8, 12).getTime() };
    const x = todoOf(R, CHAI, at(8, 16, 5));
    expect(x.rows.map((r) => [r.k, r.done, r.hint])).toEqual([
      ['ot', false, 'ไม่มีก็กด ไม่มี'],
      ['close', true, 'วิภา ปิดแล้ว 15:50'],
      ['orders', true, 'วิภา ลงแล้ว · 1,240 ออเดอร์'],
    ]);
    expect(x.left).toBe(1);
  });
  it('ตอบ OT แล้ว (ไม่มี / มี ชม.) · ชวนเปิดเตือนไม่นับใน "เหลือ" · เวรเติมน้ำมัน', () => {
    const R = base();
    R.shiftLog[`otans-2026-12-08-${CHAI}`] = { kind: 'otans', date: '2026-12-08', name: CHAI, h: 0, acc: CHAI, at: 1 };
    let x = todoOf(R, CHAI, at(8, 10), { rm: true, fuel: { done: false, hint: 'ประจำวันนี้ · กดถึงปั๊ม' } });
    expect(x.rows.map((r) => [r.k, r.done])).toEqual([['close', false], ['orders', false], ['fuel', false], ['rm', false], ['ot', true]]);
    expect(x.rows.find((r) => r.k === 'ot').hint).toBe('ตอบแล้ว · ไม่มี OT');
    expect([x.left, x.allDone]).toEqual([3, false]);
    const y = todoOf(R, MANOP, at(8, 10), { rm: true });
    expect([y.rows.map((r) => r.k), y.left, y.allDone]).toEqual([['rm'], 0, false]);
    R.ot[`2026-12-08|${WIPA}`] = 2;
    x = todoOf(R, WIPA, at(8, 10));
    expect(x.rows.find((r) => r.k === 'ot')).toMatchObject({ done: true, hint: 'ตอบแล้ว · 2 ชม.' });
  });
  it('ร้านเปิด: แถวบอกแต้มที่ยังได้ · ทำเองแล้วได้แต้ม · ครบทุกอย่าง = เสร็จหมด +แต้มวันนี้', () => {
    const R = base(), cfg = K.cfgOf({ auto: { on: true, start: '2026-12-01' } });
    let evs = P.events(R.shiftLog, cfg, { defs: R.shiftDefs, list: [], now: at(8, 13) }).filter((s) => s.p === CHAI);
    let x = todoOf(R, CHAI, at(8, 13), { A: cfg.auto, evs });
    expect(x.rows.map((r) => [r.k, r.pts])).toEqual([['close', 2], ['ot', 1], ['orders', 1]]);
    const t0 = at(8, 15, 55).getTime();
    R.shiftLog['done-2026-12-08-morning'] = { kind: 'done', date: '2026-12-08', shift: 'morning', time: '15:55', by: 'ชาย', acc: CHAI, sat: t0, at: t0 };
    R.shiftLog['orders-2026-12-08'] = { kind: 'orders', date: '2026-12-08', shift: 'morning', orders: 900, by: 'ชาย', acc: CHAI, sat: t0, at: t0 };
    R.shiftLog[`otans-2026-12-08-${CHAI}`] = { kind: 'otans', date: '2026-12-08', name: CHAI, h: 1, acc: CHAI, sat: t0, at: t0 };
    evs = P.events(R.shiftLog, cfg, { defs: R.shiftDefs, list: [], now: at(8, 16, 10) }).filter((s) => s.p === CHAI);
    x = todoOf(R, CHAI, at(8, 16, 10), { A: cfg.auto, evs });
    expect(x.rows.map((r) => [r.k, r.done, r.got, r.pts])).toEqual([['close', true, 2, 0], ['ot', true, 1, 0], ['orders', true, 1, 0]]);
    expect(x.rows[0].hint).toBe('ปิดแล้ว 15:55');
    expect([x.allDone, x.left, x.earned]).toEqual([true, 0, 4]);
  });
  it('เลยเวลาได้แต้ม (2 ชม. หลังเลิกกะ) = ไม่โชว์แต้ม · วันหยุด = ไม่มีงานของกะ', () => {
    const R = base(), cfg = K.cfgOf({ auto: { on: true, start: '2026-12-01' } });
    const x = todoOf(R, CHAI, at(8, 18, 30), { A: cfg.auto, evs: [] });
    expect(x.rows.find((r) => r.k === 'close')).toMatchObject({ pts: 0, hint: 'เลยเวลาเลิกแล้ว' });
    expect(todoOf(R, CHAI, at(8, 17), { A: cfg.auto, evs: [] }).rows[0].hint).toBe('เลยเวลาเลิกแล้ว · ได้แต้มถึง 18:00');
    expect(todoOf(R, MANOP, at(8, 10)).rows).toEqual([]);
  });
});

describe('OT เมื่อวานที่ลืมตอบ · ปุ่ม "ไม่มี" ในแถว', () => {
  const noY = () => { const R = base(); for (const k of Object.keys(R.shiftLog)) if (k.startsWith('otans-2026-12-07-')) delete R.shiftLog[k]; return R; };
  it('เมื่อวานเข้ากะ ยังไม่ตอบ → ขึ้นบนสุด เหลือง มีปุ่มไม่มี · นับใน "เหลือ"', () => {
    const x = todoOf(noY(), CHAI, at(8, 10));
    expect(x.rows[0]).toMatchObject({ k: 'ot', y: true, day: '2026-12-07', sh: 'morning', label: 'ลง OT เมื่อวาน', hint: 'จ. 7 ธ.ค. · ยังไม่ได้ตอบ', due: true, none: true, done: false });
    expect(x.rows.map((r) => r.k)).toEqual(['ot', 'close', 'ot', 'orders']);
    expect(x.left).toBe(4);
  });
  it('ตอบแล้ว (ไม่มี / มีชั่วโมงในตารางกะ) = ไม่ขึ้น · เมื่อวานหยุด = ไม่ขึ้น · วันนี้หยุดแต่เมื่อวานเข้า = ขึ้น', () => {
    const R = noY();
    R.shiftLog[`otans-2026-12-07-${CHAI}`] = { kind: 'otans', date: '2026-12-07', name: CHAI, h: 0, by: 'ชาย', at: 1 };
    R.ot[`2026-12-07|${WIPA}`] = 1.5;
    expect(todoOf(R, CHAI, at(8, 10)).rows.some((r) => r.y)).toBe(false);
    expect(todoOf(R, WIPA, at(8, 10)).rows.some((r) => r.y)).toBe(false);
    expect(todoOf(R, MANOP, at(8, 10)).rows.map((r) => [r.k, r.y, r.day])).toEqual([['ot', true, '2026-12-07']]);   // อ. หยุด · จ. เข้ากะ
    expect(todoOf(R, MANOP, at(9, 10)).rows.some((r) => r.y)).toBe(false);                                         // พ. ดู อ. ที่หยุด
  });
  it('ร้านเปิด: ได้ +1 จนตีสองคืนนี้ (สิ้นวันถัดไป) · เลยแล้วแถวหาย · ตอบเช้านี้ได้แต้มจริง', () => {
    const R = noY(), cfg = K.cfgOf({ auto: { on: true, start: '2026-12-01' } });
    expect(todoOf(R, CHAI, at(8, 10), { A: cfg.auto, evs: [] }).rows[0]).toMatchObject({ y: true, pts: 1 });
    // ตี 1:59 ของวันที่ 9 ยังเป็นวันทำงานที่ 8 · OT ของวันที่ 7 ได้แต้มถึงตี 2 (กะบ่ายวันที่ 8 เลิก 24:00 + 2 ชม.)
    expect(todoOf(R, CHAI, at(9, 1, 59), { A: cfg.auto, evs: [] }).rows[0]).toMatchObject({ y: true, day: '2026-12-07', pts: 1 });
    expect(todoOf(R, CHAI, at(9, 2, 1), { A: cfg.auto, evs: [] }).rows.filter((r) => r.y)).toEqual([]);
    expect(todoOf(R, CHAI, at(9, 2, 1)).rows.filter((r) => r.y).length).toBe(1);   // ร้านปิด = ขึ้นทั้งวันทำงาน (ข้อมูลยังมีประโยชน์)
    const t0 = at(8, 9).getTime();
    R.shiftLog[`otans-2026-12-07-${CHAI}`] = { kind: 'otans', date: '2026-12-07', name: CHAI, h: 0, by: 'ชาย', acc: CHAI, sat: t0, at: t0 };
    expect(P.events(R.shiftLog, cfg, { defs: R.shiftDefs, list: [] }).map((s) => [s.id, s.pts, s.why])).toEqual([[`ot|2026-12-07|${CHAI}`, 1, '']]);
  });
  it('ปุ่ม "ไม่มี" ของวันนี้ขึ้นชั่วโมงสุดท้ายของกะ · ตอบแล้วหาย', () => {
    const R = base();
    expect(todoOf(R, CHAI, at(8, 13, 30)).rows.find((r) => r.k === 'ot')).toMatchObject({ day: '2026-12-08', none: false });
    expect(todoOf(R, CHAI, at(8, 15, 10)).rows.find((r) => r.k === 'ot')).toMatchObject({ none: true, due: false });
    R.shiftLog[`otans-2026-12-08-${CHAI}`] = { kind: 'otans', date: '2026-12-08', name: CHAI, h: 0, by: 'ชาย', at: 1 };
    expect(todoOf(R, CHAI, at(8, 16, 30)).rows.find((r) => r.k === 'ot')).toMatchObject({ done: true, none: false });
  });
  it('หน้าวันนี้: แถว OT มีปุ่ม ไม่มี กดแล้วบันทึกเลย · OT เมื่อวานเปิดฟอร์มของวันนั้น', () => {
    const html = read('team/index.html');
    expect(html).toContain(`class="hm-no" data-qk-none="' + esc(key) + '"`);
    expect(html).toContain("function qkNone(key) { if (!qkMy) return; qkNew(key); qk.f.h = 0; qkSave(); }");
    expect(html).toContain("if (a('data-qk-none')) return qkNone(a('data-qk-none'));");
    expect(html).toContain("r.k === 'ot' && r.y ? 'oty|' + r.sh + '|' + r.day");
    expect(html).toContain("day: y ? p[2] : qkMy.day");
  });
});

describe('พรุ่งนี้ · สัปดาห์ของฉัน', () => {
  it('พรุ่งนี้เข้ากะไหน กับใคร · พรุ่งนี้หยุด · หลังเที่ยงคืน = "วันนี้"', () => {
    const R = base();
    expect(H.next(R, CHAI, '2026-12-08', at(8, 17))).toMatchObject({ date: '2026-12-09', label: 'พรุ่งนี้', text: 'พ. 9 ธ.ค.',
      shift: { name: 'กะเช้า', start: '07:00', with: ['วิภา', 'นพ', 'OS เอ'] } });
    expect(H.next(R, CHAI, '2026-12-12', at(12, 17))).toMatchObject({ date: '2026-12-13', shift: null, off: true });
    expect(H.next(R, KONG, '2026-12-08', at(9, 1)).label).toBe('วันนี้');
  });
  it('จ.–อา. · ชื่อกะสั้น / หยุด / ลา · วันนี้ · ผ่านไปแล้ว · วันโปร 12.12', () => {
    const R = base();
    R.overrides[`2026-12-10|${CHAI}`] = 'PL';
    const w = H.week(R, CHAI, '2026-12-08');
    expect(w.map((c) => [c.dow, c.dnum, c.label, c.kind])).toEqual([
      ['จ.', 7, 'เช้า', 'work'], ['อ.', 8, 'เช้า', 'work'], ['พ.', 9, 'เช้า', 'work'], ['พฤ.', 10, 'ลก', 'leave'],
      ['ศ.', 11, 'เช้า', 'work'], ['ส.', 12, 'เช้า', 'work'], ['อา.', 13, 'หยุด', 'off'],
    ]);
    expect(w.map((c) => (c.today ? 'T' : c.past ? 'P' : '-')).join('')).toBe('PT-----');
    expect(w[5]).toMatchObject({ mark: 'pro' });
    expect(w[3].title).toContain('ลากิจ');
  });
});

describe('ข่าวดี — ทีมส่งถูกติดกัน', () => {
  it('นับจากวันถัดจากหลุดถึงลูกค้าครั้งล่าสุด · ก่อนเริ่มลงออเดอร์ไม่นับ', () => {
    const log = {
      o1: { kind: 'orders', date: '2026-11-01', orders: 1 },
      e1: { kind: 'err', date: '2026-11-20', found: 'after' },
      e2: { kind: 'err', date: '2026-11-25', found: 'before' },
    };
    expect(H.streak(log, '2026-12-05')).toBe(14);
    expect(H.streak({ o1: log.o1 }, '2026-11-08')).toBe(7);
    expect(H.streak({}, '2026-12-05')).toBe(0);
    expect(H.streak({ ...log, e3: { kind: 'err', date: '2026-12-05', found: 'after' } }, '2026-12-05')).toBe(0);
  });
  it('โชว์ 3 วันนับจากวันที่ครบ 7 / 14 / 30 / 60 …', () => {
    expect([6, 7, 9, 10, 14, 16, 17, 30, 61, 63].map(H.milestone)).toEqual([0, 7, 7, 0, 14, 14, 0, 30, 60, 0]);
  });
});

describe('หน้าวันนี้ (index.html) — พนักงานเห็นแบบสั้น หัวหน้าเห็นแบบเดิม', () => {
  const html = read('team/index.html');
  it('โหลด team-home.js หลัง team-today.js', () => {
    expect(html.indexOf('<script src="team-home.js"></script>')).toBeGreaterThan(html.indexOf('<script src="team-today.js"></script>'));
  });
  it('พนักงาน (isStaff) ใช้ staffHome · คนอื่นยังเป็นการ์ดเดิม + ลา / ขาด / สาย', () => {
    expect(html).toContain("staff = isStaff() && !!window.TeamHome");
    expect(html).toContain('t && staff ? staffHome(t, d, now)');
    expect(html).toContain('fuelCard(d) + (isStaff() ? myCard(t, d, now) : \'\') + ptsCard(d, now) + shiftCards(t) + todayTiles(t)');
    expect(html).toContain('<small>ลา / ขาด วันนี้</small>');
    const sh = html.slice(html.indexOf('function staffHome('), html.indexOf('function hmWire('));
    expect(sh).not.toContain('todayTiles(');
    expect(sh).not.toContain('shiftCards(');
    expect(sh).not.toContain('t.late');
  });
  it('พนักงานเหลือปุ่มล่างปุ่มเดียว · ดูเพิ่มจำในเครื่อง · แต้มเฉพาะร้านเปิด', () => {
    expect(html.match(/data-lead data-go=/g)).toHaveLength(2);
    expect(html).toContain('＋ ออเดอร์ติดปัญหา');
    expect(html).toContain("var HM_MORE = 'wms:team:homeMore'");
    expect(html).toContain('if (ptsOn()) {');
  });
  it('แต้มสะสม ⭐ อยู่ขวาบนข้างคำทัก ไม่อยู่ท้ายการ์ดแล้ว', () => {
    const hello = html.slice(html.indexOf('<div class="td-hello">'), html.indexOf('id="home-data"'));
    expect(hello).toContain('<a class="td-star" id="td-star" hidden></a>');
    expect(hello).toContain('id="td-sync"');
    expect(html).toContain("hmStar = bal !== null ? { h: 'skill/shop.html', n: bal }");
    const ft = html.slice(html.indexOf("var ft = '<div class=\"hm-ft\">"));
    expect(ft.slice(0, ft.indexOf('</div>'))).not.toContain('⭐');
  });
});

describe('🚚 ส่งมอบด่วนที่รูปยังค้างในมือถือ', () => {
  it('ขึ้นบนสุด สีเหลือง · กดแล้วไปหน้าส่งมอบ (แอปส่งเอง) · ร้านปิด = ไม่มีแต้ม · ไม่มีของค้าง = ไม่ขึ้น', () => {
    const x = todoOf(base(), CHAI, at(8, 13, 30), { pick: { n: 2 } });
    expect(x.rows[0]).toMatchObject({ k: 'pick', label: 'ส่งรูปส่งมอบด่วน 2 คัน', hint: 'รูปยังอยู่ในมือถือนี้ · กดแล้วแอปส่งเอง', pts: 0, done: false, due: true, href: 'pickup/' });
    expect(x.left).toBe(4);
    expect(todoOf(base(), CHAI, at(8, 13, 30), { pick: { n: 0 } }).rows.map((r) => r.k)).not.toContain('pick');
    expect(todoOf(base(), CHAI, at(8, 13, 30), { pick: null }).rows.map((r) => r.k)).not.toContain('pick');
  });
  it('ร้านเปิด: คันละ +5 (ตามที่ตั้ง) · เต็มเพดานเดือน = ไม่โชว์แต้ม · วันหยุดก็ยังขึ้น', () => {
    const cfg = K.cfgOf({ auto: { on: true, start: '2026-12-01' } });
    expect(todoOf(base(), CHAI, at(8, 13), { A: cfg.auto, evs: [], pick: { n: 3 } }).rows[0].pts).toBe(15);
    expect(todoOf(base(), CHAI, at(8, 13), { A: cfg.auto, evs: [], pick: { n: 3 }, full: true }).rows[0].pts).toBe(0);
    const off = K.cfgOf({ auto: { on: true, start: '2026-12-01', pick: 0 } });
    expect(todoOf(base(), CHAI, at(8, 13), { A: off.auto, evs: [], pick: { n: 1 } }).rows[0].pts).toBe(0);
    expect(todoOf(base(), MANOP, at(8, 13), { pick: { n: 1 } }).rows.map((r) => r.k)).toEqual(['pick']);   // นพหยุดวันอังคาร
  });
  it('หน้าวันนี้: อ่านของค้างในเครื่อง (PickupBox) ส่งให้แถว · โหลดสคริปต์ก่อน pickup-db.js', () => {
    const html = read('team/index.html');
    expect(html.indexOf('<script src="pickup/pickup-box.js">')).toBeGreaterThan(0);
    expect(html.indexOf('<script src="pickup/pickup-box.js">')).toBeLessThan(html.indexOf('<script src="pickup/pickup-db.js">'));
    expect(html).toContain("pick: PK.mine.length ? { n: PK.mine.length } : null");
    expect(html).toContain('return i.uid === uid && i.mode === db.mode;');
    expect(html).toMatch(/storeSum\(\); loadPts\(\); rmLoad\(\); fuelLoad\(\);( annLoad\(\);)? pkLoad\(\);/);
  });
});
