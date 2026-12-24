/**
 * public/team/team-tasks.js — งานหัวหน้า: งานประจำที่มีกำหนด ติ๊กว่าทำแล้ว กันลืม
 * + ข้อมูลส่วนใหม่ (headTasks / headDone) ซิงก์ครบ ไม่หายเมื่อหน้าอื่นบันทึก · เมนู / หน้าวันนี้ — ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const win = {};
for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/roster/roster-sync.js', 'team/team-db.js', 'team/team-sync.js', 'team/team-tasks.js']) {
  new Function('window', read(f))(win);
}
const TK = win.TeamTasks, S = win.TeamSync, RS = win.RosterSync;
const clone = (v) => JSON.parse(JSON.stringify(v));
/** เวลาในเครื่อง ณ วันนั้น 10 โมง */
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 10, 0); };

// คาบ 28 วัน เริ่ม 22 พ.ย. (คาบถัดไปเริ่ม 20 ธ.ค.) · คน 3 คน
const DATA = {
  periods: [{ id: 1, start: '2026-11-22', groupA: 'morning' }],
  holidays: [], extraPro: [],
  employees: [
    { name: 'นายเอ ทดสอบ', group: 'A', dayOff: 0 },
    { name: 'นายบี ทดสอบ', group: 'B', dayOff: 0 },
    { name: 'นายซี ทดสอบ', group: 'A', dayOff: 1 },
  ],
  outsource: [],
};

describe('รายการงานที่หัวหน้าตกลงไว้ (ค่าเริ่มต้น)', () => {
  it('10 งาน · id ไม่ซ้ำ · กำหนดตามที่ตกลง', () => {
    const L = TK.list({});
    expect(L.map((t) => t.id)).toEqual(['ship', 'kpi', 'box', 'supply', 'party', 'period', 'food', 'brief', 'fuelspot', 'fuelhr']);
    const by = Object.fromEntries(L.map((t) => [t.id, t]));
    expect([by.ship.day, by.kpi.day, by.box.day, by.supply.day]).toEqual([3, 5, 20, 20]);
    expect(by.party).toMatchObject({ rule: 'month', every: 3, start: '2026-03', day: 25 });
    expect(by.period).toMatchObject({ rule: 'period', before: 7 });
    expect(by.food).toMatchObject({ rule: 'pro', set: 'double', before: 3 });
    expect(by.brief).toMatchObject({ rule: 'pro', set: 'double', before: 2 });
    expect(L.slice(0, 8).every((t) => t.on && t.warn === 3 && t.since === TK.SINCE)).toBe(true);
    // เติมน้ำมัน: เทียบสลิปวันที่ 21 · ส่ง HR วันที่ 22 · เริ่มรอบแรกในแอปทีม 21 ม.ค. 2570 (ก่อนนั้นไม่ขึ้นค้าง)
    expect(by.fuelspot).toMatchObject({ rule: 'month', day: 21, since: '2027-01-21', start: '2027-01', link: 'fuel/#over', on: true });
    expect(by.fuelhr).toMatchObject({ rule: 'month', day: 22, since: '2027-01-21', start: '2027-01', link: 'fuel/#doc', on: true });
    expect(TK.custom({})).toBe(false);
    expect(TK.custom({ headTasks: [] })).toBe(true);
  });

  it('คำอธิบายกำหนดอ่านง่าย', () => {
    const by = Object.fromEntries(TK.list({}).map((t) => [t.id, TK.ruleText(t)]));
    expect(by.box).toBe('ทุกวันที่ 20');
    expect(by.party).toBe('วันที่ 25 ทุก 3 เดือน (มี.ค. มิ.ย. ก.ย. ธ.ค.)');
    expect(by.food).toBe('3 วันก่อนวันโปร (เลขเบิ้ล)');
    expect(by.period).toBe('7 วันก่อนคาบตารางกะใหม่เริ่ม');
    expect(TK.ruleText(TK.norm({ rule: 'days', every: 7, start: '2026-12-11' }))).toBe('ทุกวันศุกร์');
    expect(TK.ruleText(TK.norm({ rule: 'month', day: 31 }))).toBe('ทุกวันสุดท้ายของเดือน');
  });

  it('ค่าแปลกในรายการ = ค่าเริ่มต้นของช่องนั้น · id ซ้ำ / ว่าง ได้ id ใหม่ · ลิงก์รับแค่หน้าในแอปกับ https', () => {
    const L = TK.list({ headTasks: [
      { id: 'a', name: '', rule: 'xx', day: 0, warn: -1, link: 'javascript:alert(1)' },
      { id: 'a', name: 'ซ้ำ', rule: 'days', every: 'x', link: 'https://example.test/x' },
      { name: 'ไม่มี id', rule: 'pro', before: 999, set: 'อะไร', link: 'shiftlog/#rep' },
      { id: 'p', rule: 'period', before: 2, on: false },
    ] });
    expect(L[0]).toMatchObject({ id: 'a', name: 'งานไม่มีชื่อ', rule: 'month', day: 1, every: 1, warn: 3, link: '' });
    expect(L[1]).toMatchObject({ id: 'a-2', rule: 'days', every: 7, link: 'https://example.test/x' });
    expect(L[2]).toMatchObject({ id: 't-3', rule: 'pro', before: 2, set: 'double', link: 'shiftlog/#rep' });
    expect(L[3]).toMatchObject({ rule: 'period', before: 2, on: false });
    expect(TK.okLink('roster/#periods')).toBe(true);
    expect(TK.okLink('http://x.test/a b')).toBe(false);
    expect(TK.okLink('//evil.test')).toBe(false);
  });
});

describe('รอบและวันกำหนด', () => {
  const one = (t, from, to, data = DATA) => TK.occ(data, TK.norm({ id: 'x', since: '2026-01-01', ...t }), from, to);

  it('ทุกเดือน: วันที่เกินเดือน = วันสุดท้าย · รอบ = เดือน (ขึ้นเดือนใหม่ได้ช่องใหม่ → เริ่มใหม่เอง)', () => {
    const o = one({ rule: 'month', day: 31 }, '2027-01-01', '2027-04-30');
    expect(o.map((x) => x.due)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(o.map((x) => x.key)).toEqual(['2027-01|x', '2027-02|x', '2027-03|x', '2027-04|x']);
    // ก้อนของ team-sync = เดือนของรอบ
    expect(S.partOf('headDone', '2027-02|x', {})).toBe('2027-02');
    expect(S.partOf('headDone', '2026-12-12|food', {})).toBe('2026-12');
  });

  it('ทุก 3 เดือนนับจากเดือนเริ่ม (ไตรมาส) · ทุก 12 เดือน = ปีละครั้ง', () => {
    expect(one({ rule: 'month', every: 3, start: '2026-03', day: 25 }, '2026-01-01', '2026-12-31').map((x) => x.due))
      .toEqual(['2026-03-25', '2026-06-25', '2026-09-25', '2026-12-25']);
    expect(one({ rule: 'month', every: 12, start: '2026-12', day: 19 }, '2026-01-01', '2028-12-31').map((x) => x.due))
      .toEqual(['2026-12-19', '2027-12-19', '2028-12-19']);
  });

  it('ทุก N วันจากวันเริ่ม (ไม่มีรอบก่อนวันเริ่ม)', () => {
    expect(one({ rule: 'days', every: 7, start: '2026-12-11' }, '2026-12-01', '2026-12-31').map((x) => x.due))
      .toEqual(['2026-12-11', '2026-12-18', '2026-12-25']);
  });

  it('ก่อนวันโปร: เลขเบิ้ลเท่านั้น (ไม่เอา 15 25 28) + วันโปรที่เพิ่มเอง · รอบ = วันโปร · ข้ามเดือนได้', () => {
    const data = { ...DATA, extraPro: [{ date: '2026-12-18', name: 'โปรพิเศษ' }] };
    const o = one({ rule: 'pro', set: 'double', before: 3 }, '2026-12-01', '2026-12-31', data);
    expect(o.map((x) => [x.anchor, x.due, x.label])).toEqual([['2026-12-12', '2026-12-09', '12.12'], ['2026-12-18', '2026-12-15', 'โปรพิเศษ']]);
    expect(o[0].key).toBe('2026-12-12|x');
    // 2.2 ก่อน 3 วัน = 30 ม.ค. — อยู่ในเดือนมกราคม
    expect(one({ rule: 'pro', before: 3 }, '2027-01-01', '2027-01-31').map((x) => x.due)).toEqual(['2027-01-30']);
    // ทุกวันโปร = เลขเบิ้ล + 15 25 28
    expect(one({ rule: 'pro', set: 'all', before: 0 }, '2026-12-01', '2026-12-31').map((x) => x.anchor))
      .toEqual(['2026-12-12', '2026-12-15', '2026-12-25', '2026-12-28']);
  });

  it('วันโปรบอกจำนวนคนเข้ากะ (ไว้สั่งข้าว) — คิดจากตารางกะ', () => {
    const o = one({ rule: 'pro', before: 3 }, '2026-12-01', '2026-12-31');
    expect(o[0].hint).toMatch(/^12\.12 \(ส\. 12 ธ\.ค\.\) · เข้ากะ \d+ คน$/);
  });

  it('ก่อนคาบใหม่: คาบในตารางกะ แล้วคิดต่อทีละ 28 วัน · บอกว่าเพิ่มคาบในตารางกะแล้วหรือยัง', () => {
    const o = one({ rule: 'period', before: 7 }, '2026-12-01', '2027-01-31');
    expect(o.map((x) => [x.anchor, x.due])).toEqual([['2026-12-20', '2026-12-13'], ['2027-01-17', '2027-01-10']]);
    expect(o[0].hint).toContain('ยังไม่ได้เพิ่มในตารางกะ');
    const set = one({ rule: 'period', before: 7 }, '2026-12-01', '2026-12-31', { ...DATA, periods: [...DATA.periods, { id: 2, start: '2026-12-20', groupA: 'evening' }] });
    expect(set[0].hint).toContain('✓ มีในตารางกะแล้ว');
    expect(TK.periodStarts({}, '2027-01-01')).toEqual([]);
  });

  it('รอบที่กำหนดก่อน since ไม่ขึ้น (งานเพิ่มใหม่ไม่ขึ้นแดงย้อนหลัง)', () => {
    expect(TK.occ(DATA, TK.norm({ id: 'n', rule: 'month', day: 3, since: '2026-12-10' }), '2026-12-01', '2027-01-31').map((x) => x.due)).toEqual(['2027-01-03']);
    const b = TK.blank(at('2026-12-10'));
    expect(b.since).toBe('2026-12-10');
    expect(b.day).toBe(10);
    expect(b.id).toMatch(/^u/);
  });
});

describe('ตารางของเดือน: แดง / เหลือง / ติ๊กแล้ว', () => {
  it('10 ธ.ค.: งานต้นเดือนเลยกำหนด (แดง) · บรีฟ 12.12 วันนี้ · ตั้งคาบอีก 3 วัน (เหลือง) · ปลายเดือนยังไม่ถึง', () => {
    const b = TK.build(DATA, at('2026-12-10'));
    const st = Object.fromEntries(b.rows.map((o) => [o.key, [o.state, o.days]]));
    expect(b.month).toBe('2026-12');
    expect(st['2026-12|ship']).toEqual(['late', -7]);
    expect(st['2026-12|kpi']).toEqual(['late', -5]);
    expect(st['2026-12-12|food']).toEqual(['late', -1]);
    expect(st['2026-12-12|brief']).toEqual(['today', 0]);
    expect(st['2026-12-20|period']).toEqual(['soon', 3]);
    expect(st['2026-12|box']).toEqual(['later', 10]);
    expect(st['2026-12|party']).toEqual(['later', 15]);
    expect(b.counts).toMatchObject({ late: 3, today: 1, soon: 1, done: 0 });
    // เรียงตามกำหนด
    expect(b.rows.map((o) => o.due)).toEqual([...b.rows.map((o) => o.due)].sort());
  });

  it('ติ๊กแล้วจำว่าใคร เมื่อไร · ข้าม = ไม่ค้าง · ยกเลิกได้', () => {
    const d = clone(DATA);
    TK.mark(d, '2026-12|ship', 'หัวหน้าเอ', 1765340000000);
    TK.mark(d, '2026-12-12|food', 'หัวหน้าเอ', 1765340000000, true);
    expect(d.headDone['2026-12|ship']).toEqual({ by: 'หัวหน้าเอ', at: 1765340000000 });
    expect(d.headDone['2026-12-12|food']).toEqual({ by: 'หัวหน้าเอ', at: 1765340000000, skip: true });
    const st = Object.fromEntries(TK.build(d, at('2026-12-10')).rows.map((o) => [o.key, o.state]));
    expect(st['2026-12|ship']).toBe('done');
    expect(st['2026-12-12|food']).toBe('skip');
    TK.unmark(d, '2026-12|ship');
    expect(TK.build(d, at('2026-12-10')).rows.find((o) => o.key === '2026-12|ship').state).toBe('late');
  });

  it('ขึ้นเดือนใหม่: งานรายเดือนเริ่มใหม่ (ติ๊กเดือนก่อนไม่ติดมา) · ที่เลยกำหนดแล้วยังไม่ติ๊กตามขึ้นมาด้วย', () => {
    const d = clone(DATA);
    TK.mark(d, '2026-12|ship', 'เอ', 1);
    const b = TK.build(d, at('2027-01-02'));
    const keys = b.rows.map((o) => o.key);
    expect(keys).toContain('2027-01|ship');
    expect(b.rows.find((o) => o.key === '2027-01|ship').state).toBe('soon');
    expect(keys).not.toContain('2026-12|ship');                 // ติ๊กแล้ว ไม่ตามมา
    const kpi = b.rows.find((o) => o.key === '2026-12|kpi');     // ยังไม่ติ๊ก ตามมา
    expect(kpi).toMatchObject({ state: 'late', carry: true });
    expect(b.rows.find((o) => o.key === '2026-12|box')).toMatchObject({ state: 'late', carry: true });
  });

  it('ย้อนดูเดือนก่อน = เฉพาะของเดือนนั้น ไม่มีงานเดือนอื่นปน · ดูเดือนหน้าได้', () => {
    const prev = TK.build(DATA, at('2027-01-15'), '2026-12');
    expect(prev.current).toBe(false);
    expect(prev.rows.every((o) => o.due.startsWith('2026-12'))).toBe(true);
    const nxt = TK.build(DATA, at('2026-12-10'), '2027-01');
    expect(nxt.rows.every((o) => o.due.startsWith('2027-01') && o.state === 'later')).toBe(true);
    expect(nxt.rows.map((o) => o.task.id)).not.toContain('party');   // ไตรมาสถัดไป มี.ค.
  });

  it('ยังไม่มีคาบในตารางกะเลย = แถว "ยังตั้งไม่ได้" แทนงานตั้งคาบ', () => {
    const b = TK.build({}, at('2026-12-10'));
    const r = b.rows.find((o) => o.task.id === 'period');
    expect(r).toMatchObject({ state: 'nodata', nodata: true });
    expect(b.counts.nodata).toBe(1);
  });

  it('งานที่ปิดไว้ (on = false) ไม่ขึ้น', () => {
    const d = { ...DATA, headTasks: [{ id: 'a', name: 'ก', rule: 'month', day: 1, on: false }, { id: 'b', name: 'ข', rule: 'month', day: 1 }] };
    expect(TK.build(d, at('2026-12-10')).rows.map((o) => o.task.id)).toEqual(['b']);
  });
});

describe('ที่ต้องรีบทำ (หน้าวันนี้ / เลขบนเมนู)', () => {
  it('เลยกำหนด + วันนี้ + ใกล้ถึง (ข้ามไปเดือนหน้าได้) · ไม่มีงานรอ = งานถัดไป', () => {
    const p = TK.pending(DATA, at('2026-12-10'));
    expect(p).toMatchObject({ late: 3, today: 1, soon: 1 });
    expect(p.rows.map((o) => o.task.id)).toEqual(['ship', 'kpi', 'food', 'brief', 'period']);
    // 30 ธ.ค.: ส่งยอด 3 ม.ค. เหลือ 4 วัน ยังไม่เหลือง · 31 ธ.ค. เหลือ 3 วัน = เหลือง
    const done = clone(DATA);
    for (const k of ['2026-12|ship', '2026-12|kpi', '2026-12|box', '2026-12|supply', '2026-12|party', '2026-12-12|food', '2026-12-12|brief', '2026-12-20|period']) TK.mark(done, k, 'เอ', 1);
    expect(TK.pending(done, at('2026-12-30')).rows.map((o) => o.key)).toEqual([]);
    expect(TK.pending(done, at('2026-12-31')).rows.map((o) => o.key)).toEqual(['2027-01|ship']);
    expect(TK.next(done, at('2026-12-21')).key).toBe('2027-01|ship');
  });
});

describe('งานครั้งเดียว', () => {
  const NOW = at('2026-12-24');
  /** งานประจำงานเดียว (ติ๊กแล้ว) + งานครั้งเดียวที่ส่งมา */
  const base = () => ({ headTasks: [{ id: 'ship', name: 'สรุปยอด', rule: 'month', day: 3 }], headDone: { '2026-12|ship': { by: 'เอ', at: 1 } } });
  const keys = (rows) => rows.map((o) => o.key);

  it('เพิ่ม: ชื่อ + วัน ต่อท้ายรายการเดิม · ขึ้นในเดือนของกำหนดเดือนเดียว ครั้งเดียว · ป้ายเหลือง / แดงเหมือนงานอื่น', () => {
    const d = base(), k = TK.addOnce(d, '  ส่งเอกสารให้ HR ', '2026-12-25', NOW);
    expect(k).toMatch(/^2026-12-25\|o[a-z0-9]+$/);
    expect(d.headTasks).toHaveLength(2);
    expect(d.headTasks[1]).toMatchObject({ name: 'ส่งเอกสารให้ HR', rule: 'once', date: '2026-12-25', on: true, icon: '📌' });
    expect(TK.ruleText(d.headTasks[1])).toBe('ครั้งเดียว');
    const row = (day) => TK.build(d, at(day)).rows.find((o) => o.key === k);
    expect([row('2026-12-20').state, row('2026-12-24').state, row('2026-12-25').state, row('2026-12-27').state]).toEqual(['later', 'soon', 'today', 'late']);
    for (const ym of ['2026-11', '2027-01', '2027-12']) expect(keys(TK.build(d, NOW, ym).rows)).not.toContain(k);
    expect(keys(TK.pending(d, NOW).rows)).toEqual([k]);
    expect(TK.next(d, at('2026-12-10')).key).toBe(k);
  });

  it('ชื่อว่าง / วันไม่มีจริง ไม่เพิ่ม และไม่แตะข้อมูล · ยังไม่เคยแก้รายการ = งานประจำค่าเริ่มต้นอยู่ครบ · เพิ่มพร้อมกันไม่ทับกัน', () => {
    const d = base(), before = clone(d);
    for (const [n, v] of [['', '2026-12-25'], ['   ', '2026-12-25'], ['ก', ''], ['ก', '2026-02-31'], ['ก', 'พรุ่งนี้'], ['ก', undefined]]) expect(TK.addOnce(d, n, v, NOW)).toBe('');
    expect(d).toEqual(before);
    const e = {};
    const a = TK.addOnce(e, 'ก', '2026-12-25', NOW), b = TK.addOnce(e, 'ข', '2026-12-25', NOW);
    expect(a).not.toBe(b);
    expect(TK.regular(TK.list(e)).map((t) => t.id)).toEqual(TK.DEFAULTS.map((t) => t.id));
    expect(TK.list(e)).toHaveLength(TK.DEFAULTS.length + 2);
    // วันเพี้ยนที่หลุดเข้ามาในข้อมูล = วันเริ่มใช้ (ฐานเตือนรับเฉพาะวันที่จริง)
    expect(TK.norm({ id: 'x', rule: 'once', date: '2026-02-31', since: '2026-12-24' }).date).toBe('2026-12-24');
  });

  it('ไม่ติ๊กก็ตามไปเรื่อย ๆ แม้เกิน 92 วัน · ติ๊กแล้วอยู่เดือนของกำหนด ขึ้นเดือนใหม่หาย · ยกเลิกติ๊กได้', () => {
    const d = base(), k = TK.addOnce(d, 'ก', '2026-12-25', NOW);
    const late = TK.build(d, at('2027-06-10')).rows.find((o) => o.key === k);
    expect(late).toMatchObject({ state: 'late', carry: true });
    expect(keys(TK.pending(d, at('2027-06-10')).rows)).toContain(k);
    TK.mark(d, k, 'เอ', 5);
    expect(TK.build(d, at('2026-12-28')).rows.find((o) => o.key === k)).toMatchObject({ state: 'done', rec: { by: 'เอ', at: 5 } });
    expect(keys(TK.build(d, at('2027-01-02')).rows)).not.toContain(k);
    expect(keys(TK.pending(d, at('2027-01-02')).rows)).not.toContain(k);
    expect(keys(TK.build(d, at('2027-01-02'), '2026-12').rows)).toContain(k);
    TK.unmark(d, k);
    expect(keys(TK.build(d, at('2027-01-02')).rows)).toContain(k);
  });

  it('แก้ชื่อ / เลื่อนวัน · ลบ — เฉพาะงานครั้งเดียว ไม่แตะงานประจำ', () => {
    const d = base(), k = TK.addOnce(d, 'ก', '2026-12-25', NOW), id = k.slice(11);
    expect(TK.setOnce(d, id, 'ข', '2027-01-08')).toBe('2027-01-08|' + id);
    expect(TK.build(d, NOW, '2027-01').rows.find((o) => o.task.id === id)).toMatchObject({ due: '2027-01-08', task: { name: 'ข' } });
    expect(TK.setOnce(d, id, '', '2027-01-08')).toBe('');
    expect(TK.setOnce(d, id, 'ค', '')).toBe('');
    expect(TK.setOnce(d, 'ship', 'ค', '2027-01-08')).toBe('');
    expect(TK.delOnce(d, 'ship')).toBe(false);
    expect(TK.list(d).find((t) => t.id === id).name).toBe('ข');
    expect(TK.delOnce(d, id)).toBe(true);
    expect(d.headTasks.map((t) => t.id)).toEqual(['ship']);
  });

  it('รายการไม่โตไม่จบ: ที่ติ๊กแล้วเกิน 400 วันเอาออกตอนเพิ่มงานใหม่ · ที่ยังไม่ติ๊กไม่เอาออก', () => {
    const d = base(), a = TK.addOnce(d, 'ติ๊กแล้ว', '2026-12-25', NOW), b = TK.addOnce(d, 'ค้าง', '2026-12-25', at('2026-12-23'));
    TK.mark(d, a, 'เอ', 1);
    TK.addOnce(d, 'ใหม่', '2028-01-20', at('2028-01-15'));
    expect(d.headTasks.map((t) => t.name)).toEqual(['สรุปยอด', 'ติ๊กแล้ว', 'ค้าง', 'ใหม่']);
    TK.addOnce(d, 'ใหม่ 2', '2028-03-20', at('2028-03-01'));
    expect(d.headTasks.map((t) => t.name)).toEqual(['สรุปยอด', 'ค้าง', 'ใหม่', 'ใหม่ 2']);
    expect(b).toBeTruthy();
  });

  it('ลงปฏิทิน = นัดเดียว ไม่ซ้ำ · ติ๊กแล้ว / เลยแล้วไม่ลง · เลื่อนวันแล้วนัดเดิมย้ายตาม (UID เดิม)', () => {
    const d = base(), k = TK.addOnce(d, 'ส่งเอกสาร', '2026-12-25', NOW), id = k.slice(11);
    const ev = (day) => TK.ics(d, at(day), '').text.split('BEGIN:VEVENT').slice(1).filter((e) => e.includes('ส่งเอกสาร'));
    expect(ev('2026-12-24')).toHaveLength(1);
    expect(ev('2026-12-24')[0]).toContain('DTSTART;TZID=Asia/Bangkok:20261225T090000');
    expect(ev('2026-12-24')[0]).toContain('UID:' + id + '@outbound-team');
    expect(ev('2026-12-24')[0]).not.toContain('RRULE');
    expect(ev('2026-12-26')).toHaveLength(0);
    TK.setOnce(d, id, 'ส่งเอกสาร', '2026-12-28');
    expect(ev('2026-12-26')[0]).toContain('UID:' + id + '@outbound-team');
    TK.mark(d, '2026-12-28|' + id, 'เอ', 1);
    expect(ev('2026-12-26')).toHaveLength(0);
  });
});

describe('ลงปฏิทิน (.ics)', () => {
  const out = TK.ics(DATA, at('2026-12-10'), 'https://example.test/team/#tasks');
  const ev = out.text.split('BEGIN:VEVENT').slice(1).map((e) => e.replace(/\r\n /g, ''));

  it('รายเดือน = นัดซ้ำ (เริ่มรอบถัดไป) · ไตรมาสทุก 3 เดือน · วันโปร / คาบ = ทีละรอบ 1 ปี', () => {
    const box = ev.find((e) => e.includes('SUMMARY:📅 สั่งกล่อง Pack'));
    expect(box).toContain('DTSTART;TZID=Asia/Bangkok:20261220T090000');
    expect(box).toContain('DTEND;TZID=Asia/Bangkok:20261220T091500');
    expect(box).toContain('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=20');
    expect(ev.find((e) => e.includes('สรุปยอดส่งออก'))).toContain('DTSTART;TZID=Asia/Bangkok:20270103T090000');
    expect(ev.find((e) => e.includes('เบิกเงินกินเลี้ยง'))).toContain('RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=25');
    const food = ev.filter((e) => e.includes('สั่งข้าววันโปร'));
    expect(food.length).toBe(11);                                         // 12.12 ปีนี้ผ่านไปแล้ว (9 ธ.ค.) — 2.2 … 12.12 ปีหน้า
    expect(food[0]).toContain('SUMMARY:🍱 สั่งข้าววันโปร · 2.2');
    expect(food[0]).toContain('20270130T090000');
    expect(food.every((e) => !e.includes('RRULE'))).toBe(true);
    expect(ev.filter((e) => e.includes('ตั้งคาบตารางกะ')).length).toBe(13);  // ทุก 28 วัน ใน 1 ปี
    expect(out.events).toBe(ev.length);
  });

  it('เตือนก่อน 1 วัน + ตอนถึงเวลา · UID คงที่ (นำเข้าซ้ำไม่เบิ้ล) · ลิงก์แอปในรายละเอียด · ตัวอักษรพิเศษถูกกัน', () => {
    expect(ev.every((e) => e.includes('TRIGGER:-P1D') && e.includes('TRIGGER:PT0M'))).toBe(true);
    expect(ev.find((e) => e.includes('สั่งกล่อง'))).toContain('UID:box@outbound-team');
    expect(ev.find((e) => e.includes('· 12.12'))).toContain('UID:food-2027-12-12@outbound-team');
    expect(ev[0]).toContain('https://example.test/team/#tasks');
    const t = TK.ics({ headTasks: [{ id: 'z', name: 'ก;ข,ค\\ง', rule: 'month', day: 30, how: 'บรรทัด1\nบรรทัด2' }] }, at('2026-12-10'), '');
    expect(t.text).toContain('SUMMARY:ก\\;ข\\,ค\\\\ง');
    expect(t.text).toContain('บรรทัด1\\nบรรทัด2');
    expect(t.text).toContain('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30;BYSETPOS=-1');
  });

  it('ไฟล์ถูกรูปแบบ: CRLF · บรรทัดไม่เกิน 75 ไบต์ (ภาษาไทยไม่ถูกตัดกลางตัว)', () => {
    const lines = out.text.split('\r\n');
    expect(out.text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(out.text.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(out.text.replace(/\r\n/g, '')).not.toContain('\n');
    for (const l of lines) expect(Buffer.byteLength(l, 'utf8')).toBeLessThanOrEqual(75);
    expect(out.text.replace(/\r\n /g, '')).toContain('ทำแล้วติ๊กในแอปทีม');
  });
});

describe('ข้อมูลส่วนใหม่ซิงก์ครบ และไม่หายเพราะหน้าอื่น', () => {
  it('headTasks เป็นรายการทั้งก้อน · headDone แบ่งก้อนรายเดือน · แบ่งแล้วรวมกลับได้ชุดเดิม', () => {
    const d = { ...clone(DATA), headTasks: [{ id: 'a', name: 'ก', rule: 'month', day: 3 }],
      headDone: { '2026-12|a': { by: 'เอ', at: 1 }, '2027-01-12|food': { by: 'เอ', at: 2 } } };
    const b = S.split(d);
    expect(b['roster/headTasks']).toEqual(d.headTasks);
    expect(b['roster/headDone/2026-12']).toEqual({ '2026-12|a': { by: 'เอ', at: 1 } });
    expect(b['roster/headDone/2027-01']).toEqual({ '2027-01-12|food': { by: 'เอ', at: 2 } });
    expect(S.kind('roster/headDone/2026-12')).toBe('map');
    expect(S.kind('roster/headTasks')).toBe('list');
    expect(S.join(b).headDone).toEqual(d.headDone);
    expect(RS.LABEL.headTasks).toBe('รายการงานหัวหน้า');
  });

  it('สองเครื่องติ๊กคนละงานเดือนเดียวกัน — รวมกันได้ ไม่ถามใคร', () => {
    const base = { headDone: {} };
    const r = RS.merge3(base, { headDone: { '2026-12|ship': { by: 'เอ', at: 1 } } }, { headDone: { '2026-12|kpi': { by: 'บี', at: 2 } } });
    expect(Object.keys(r.data.headDone).sort()).toEqual(['2026-12|kpi', '2026-12|ship']);
    expect(r.clash).toEqual([]);
  });

  /** ที่เก็บกลาง + เครื่องหนึ่งเครื่อง (เหมือน team-sync.test.js) */
  async function setup() {
    const db = win.TeamDB.mem(null);
    await db.signUp('head@t.test', 'secret1');
    await db.claimHead('หัวหน้า');
    const store = new Map();
    const dev = { data: clone(DATA) };
    dev.sync = S.create({
      ready: Promise.resolve({ db, role: 'head' }), project: () => 'demo',
      store: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }, key: 'wms:team:sync',
      get: () => clone(dev.data), put: (d) => { dev.data = clone(d); return {}; }, me: () => 'หัวหน้า',
      ask: () => true, canApply: () => true, status: () => {}, later: () => 0,
    });
    await dev.sync.importData(DATA, { from: 'file' });
    return { db, dev };
  }
  const server = async (db) => Object.fromEntries((await db.kvSince(0)).map((r) => [r.k, r.v]));

  it('ติ๊กแล้วส่งขึ้นแอปทีม (เฉพาะก้อนเดือนนั้น)', async () => {
    const { db, dev } = await setup();
    TK.mark(dev.data, '2026-12|ship', 'หัวหน้า', 5);
    dev.data.headTasks = TK.DEFAULTS.map(TK.norm);
    await dev.sync.sync();
    const sv = await server(db);
    expect(sv['roster/headDone/2026-12']).toEqual({ '2026-12|ship': { by: 'หัวหน้า', at: 5 } });
    expect(sv['roster/headTasks'].length).toBe(10);
  });

  it('หน้ารุ่นก่อนที่เปิดค้าง (ไม่รู้จัก headTasks / headDone) บันทึกทับ — ของทั้งทีมไม่ถูกลบ และเครื่องได้คืน', async () => {
    const { db, dev } = await setup();
    TK.mark(dev.data, '2026-12|ship', 'หัวหน้า', 5);
    dev.data.headTasks = [{ id: 'a', name: 'ก', rule: 'month', day: 3 }];
    await dev.sync.sync();
    // หน้ารุ่นเก่าเขียนข้อมูลกลับโดยไม่มีสองส่วนนี้ + แก้ช่องอื่น
    delete dev.data.headTasks; delete dev.data.headDone;
    dev.data.overrides = { '2026-12-11|นายเอ ทดสอบ': 'SL' };
    await dev.sync.sync();
    const sv = await server(db);
    expect(sv['roster/headDone/2026-12']).toEqual({ '2026-12|ship': { by: 'หัวหน้า', at: 5 } });
    expect(sv['roster/headTasks']).toEqual([{ id: 'a', name: 'ก', rule: 'month', day: 3 }]);
    expect(sv['roster/overrides/2026-12']).toEqual({ '2026-12-11|นายเอ ทดสอบ': 'SL' });
    expect(dev.data.headDone).toEqual({ '2026-12|ship': { by: 'หัวหน้า', at: 5 } });
    expect(dev.data.headTasks).toEqual([{ id: 'a', name: 'ก', rule: 'month', day: 3 }]);
  });

  it('ลบติ๊กจริง (ส่วนยังอยู่แต่ว่าง) = ลบบนแอปทีมด้วย', async () => {
    const { db, dev } = await setup();
    TK.mark(dev.data, '2026-12|ship', 'หัวหน้า', 5);
    await dev.sync.sync();
    TK.unmark(dev.data, '2026-12|ship');
    expect(dev.data.headDone).toEqual({});
    await dev.sync.sync();
    expect((await server(db))['roster/headDone/2026-12'] ?? null).toBe(null);
  });

  it('หน้าตารางกะพาสองส่วนนี้ไปด้วยทุกครั้งที่บันทึก และรับของใหม่จากแท็บอื่น', () => {
    const html = read('team/roster/index.html');
    expect(html).toMatch(/function _data\(\)\{return \{[^}]*headTasks:headTasks,headDone:headDone/);
    expect(html).toContain('headTasks=Array.isArray(d.headTasks)?copy(d.headTasks):undefined;headDone=obj(d.headDone);');
    expect(html).toMatch(/addEventListener\('storage'[\s\S]{0,300}headDone=obj\(nd\.headDone\)/);
    // ทุกส่วนที่ซิงก์ หน้าตารางกะต้องเก็บกลับครบ (เพิ่มส่วนใหม่แล้วลืม = ของหาย)
    const body = html.match(/function _data\(\)\{return \{([^}]*)\}/)[1];
    for (const n of S.LISTS.concat(S.MAPS)) expect(body, n).toContain(n + ':');
    // roster-sync.js (กติการวมสองเครื่อง) รู้จักทุกส่วนเดียวกับ team-sync.js — ส่วนที่ไม่รู้จักหายตอนรวม
    const all = Object.fromEntries(S.LISTS.map((n) => [n, [1]]).concat(S.MAPS.map((n) => [n, { k: 1 }])));
    expect(Object.keys(RS.merge3({}, all, {}).data).sort()).toEqual(S.LISTS.concat(S.MAPS).sort());
  });
});

describe('หน้าในแอป', () => {
  const PAGE = read('team/index.html');

  it('แท็บงานหัวหน้า (#tasks) เฉพาะหัวหน้า · โหลด team-tasks.js หลัง roster-calc', () => {
    expect(PAGE).toContain("h === '#tasks' ? 'tasks'");
    expect(PAGE).toContain("if (((t === 'setup' || t === 'tasks') && !isHead()) || (t === 'team' && isStaff())) t = tab = 'home';");
    expect(PAGE).toContain('<div id="t-tasks" hidden>');
    const i = (s) => PAGE.indexOf('<script src="' + s + '">');
    expect(i('roster/roster-calc.js')).toBeGreaterThan(0);
    expect(i('team-tasks.js')).toBeGreaterThan(i('roster/roster-calc.js'));
    for (const f of ['team/roster/index.html', 'team/shiftlog/index.html']) expect(read(f)).toContain('<script src="../team-tasks.js"></script>');
  });

  it('หน้าวันนี้มีกล่องงานหัวหน้า (เฉพาะหัวหน้า) กด ✓ ได้เลย · แถวหัวหน้าบอกงานถัดไป', () => {
    expect(PAGE).toContain('<div class="tk-home" id="td-tasks" hidden></div>');
    expect(PAGE).toMatch(/function renderHomeTasks\(\) \{\s*var box = \$\('td-tasks'\);\s*if \(!TK \|\| !isHead\(\)\) \{ box\.hidden = true; return; \}/);
    expect(PAGE).toContain('tasksChip();');
  });

  it('หน้าตา: แถบเดือน + รายการแยกกลุ่ม · ติ๊กด้วยวงกลม (ทำแล้ว / ยกเลิก / ข้าม) · ไม่มีปุ่มม่วงซ้ำทุกแถว', () => {
    expect(PAGE).toContain('<div class="tk-rail" id="tk-rail"');
    expect(PAGE).toContain('<div class="tk-list" id="tk-tb"></div>');
    expect(PAGE).toMatch(/var TK_GROUPS = \[\s*\{ name: 'ต้องทำ', has: \{ late: 1, today: 1, soon: 1, nodata: 1 \} \},\s*\{ name: 'ยังไม่ถึง', has: \{ later: 1 \} \},\s*\{ name: 'เรียบร้อยแล้ว', has: \{ done: 1, skip: 1 \} \},/);
    for (const a of ['data-tk="done"', 'data-tk="undo"', 'data-tk="skip"', 'data-pin="']) expect(PAGE).toContain(a);
    expect(PAGE).not.toContain('class="btn pri" data-tk="done"');
    // การเคลื่อนไหวปิดได้ (ตั้งค่าเครื่องลดการเคลื่อนไหว) · โหมดมืดมีสีของหมุด / หน้าปฏิทิน
    expect(PAGE).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.tk-row\.flash,\.tk-row\.hl,\.tk-ck\.pop\{animation:none\}/);
    const dark = read('team/team-dark.css');
    for (const c of ['.tk-pin.late', '.tk-date.soon i', '.tk-alldone']) expect(dark).toContain('html.tm-dark ' + c);
  });

  it('งานครั้งเดียว: แถวเพิ่มอยู่เหนือรายการ · แก้ / ลบในแถว ไม่ปนตารางงานประจำ · คืนค่าเริ่มต้นไม่ลบงานครั้งเดียว', () => {
    const i = (x) => PAGE.indexOf(x);
    expect(i('<form class="tk-one" id="tk-one"')).toBeGreaterThan(i('id="tk-rail-w"'));
    expect(i('<form class="tk-one" id="tk-one"')).toBeLessThan(i('id="tk-tb"'));
    for (const a of ['data-tk="one"', 'data-tk="one-x"', 'data-tk="one-del"']) expect(PAGE).toContain(a);
    expect(PAGE).toContain('var L = TK.regular(TK.list(d));');
    expect(PAGE).toContain("TK.DEFAULTS.map(TK.norm).concat(TK.list(d).filter(function (t) { return t.rule === 'once'; }))");
    expect(PAGE.match(/var RULE_LABEL = \{([^}]*)\}/)[1]).not.toContain('once');
    // แก้ในแถวอยู่ ซิงก์รอบนาทีไม่วาดทับ
    expect(PAGE).toContain("!!$('tk-tb').querySelector('form')");
  });

  it('ลิงก์ที่งานชี้ไปเปิดแท็บนั้นได้จริง (#month #req #rep ในสมุดกะ · #periods ในตารางกะ)', () => {
    expect(read('team/shiftlog/index.html')).toContain("if(/^#(day|month|rep|req)$/.test(location.hash))");
    expect(read('team/roster/index.html')).toContain("if(/^#(employees|leave|periods|shifts|holidays|kpi)$/.test(location.hash))showPage(location.hash.slice(1));");
    for (const [l] of TK.LINKS) {
      const [p, h] = l.split('#');
      expect(fs.existsSync(path.resolve(__dirname, '../../public/team', p, 'index.html')), l).toBe(true);
      if (h) expect(read('team/' + p + 'index.html'), l).toMatch(new RegExp(`data-page="${h}"|id="page-${h}"`));
    }
  });
});

describe('เมนู (team-shell.js)', () => {
  function shell(raw) {
    const store = new Map([['wms:team:roster', raw]]);
    const w = { location: { pathname: '/app/team/', search: '' }, TeamTasks: TK, navigator: {},
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: () => {}, removeItem: () => {} },
      matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
      document: { head: { appendChild() {} }, documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
        createElement: () => ({}), querySelectorAll: () => [], addEventListener() {} } };
    new Function('window', read('team/team-shell.js'))(w);
    return w.TeamShell;
  }
  it('หัวหน้าเห็น "งานหัวหน้า" พร้อมเลข (เลยกำหนดเป็นสีแดง) · หัวหน้ากะไม่เห็น', () => {
    const raw = JSON.stringify(DATA);
    const SH = shell(raw);
    const tc = SH.taskCount(raw);
    expect(tc.late).toBeGreaterThan(0);
    const head = SH.html({ base: 'https://x.test/team/', head: true, active: 'home' });
    expect(head).toMatch(/data-mod="tasks"[^>]*>.*งานหัวหน้า<\/span><b class="sysmod-badge old"[^>]*>\d+<\/b>/);
    const lead = SH.html({ base: 'https://x.test/team/', head: false, active: 'home' });
    expect(lead).not.toContain('data-mod="tasks"');
    expect(SH.sheetHtml({ base: 'https://x.test/team/', head: true })).toContain('งานหัวหน้า');
  });
});
