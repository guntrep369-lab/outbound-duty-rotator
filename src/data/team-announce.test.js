// ประกาศทีม — ตัวคิด (announce.js) + การ์ดในหน้าวันนี้ + หน้าของหัวหน้า · ข้อมูลในเทสต์เป็นของสมมติทั้งหมด
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = globalThis;      // roster-people.js เกาะ window ตรง ๆ
await import('../../public/wms-shifts.js');
await import('../../public/team/roster/roster-people.js');
await import('../../public/team/roster/roster-calc.js');
await import('../../public/team/announce/announce.js');
const AN = globalThis.TeamAnn;
const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
const ID = 'aaaaaaaa-1111-4111-8111-111111111111';

// สองกลุ่ม สลับกะวันที่ 5 ม.ค.
const EMP = [['นายเอ สมมติ', 'เอ', 'A'], ['นายบี สมมติ', 'บี', 'A'], ['นายซี สมมติ', 'ซี', 'B'], ['นายดี สมมติ', 'ดี', 'B']].map(([name, nick, group], i) => ({ name, nick, group, dayOff: i }));
const R = { employees: EMP, periods: [{ id: 'p1', start: '2026-12-08', groupA: 'morning' }, { id: 'p2', start: '2027-01-05', groupA: 'evening' }], holidays: [], overrides: {}, ot: {}, shiftDefs: [] };

describe('วัน + ข้อความ', () => {
  it('วันสุดท้ายที่แสดงนับตามเวลาไทย รวมวันนี้', () => {
    const late = Date.parse('2026-12-24T17:30:00Z');       // 00:30 ของวันที่ 25 ในไทย
    expect([1, 2, 7].map((n) => AN.untilOf(late, n))).toEqual(['2026-12-25', '2026-12-26', '2026-12-31']);
    expect(AN.untilText('2026-12-25', '2026-12-25')).toBe('วันนี้');
    expect(AN.untilText('2026-12-26', '2026-12-25')).toBe('พรุ่งนี้');
    expect(AN.untilText('2027-01-01', '2026-12-25')).toBe('ศ. 1 ม.ค.');
    expect(['2026-12-25', '2026-12-26', '2026-12-30', '2026-12-31'].map((d) => AN.tilText(d, '2026-12-25'))).toEqual(['แสดงถึงวันนี้', 'แสดงถึงพรุ่งนี้', 'แสดงถึง พ. 30 ธ.ค.', 'แสดงถึง พฤ. 31 ธ.ค.']);
    expect(AN.whenText('2026-12-24T17:30:00Z')).toBe('25 ธ.ค. 00:30');
  });
  it('นับตัวอักษรแบบเดียวกับฐานข้อมูล (อิโมจิ = 1) · ข้อความว่างส่งไม่ได้', () => {
    expect(AN.len('🎉ก')).toBe(2);
    const p = { id: ID, body: '🎉'.repeat(300), aud: 'all', days: 1 };
    expect(AN.clean(p).body).toHaveLength(600);
    expect(() => AN.clean({ ...p, body: '🎉'.repeat(301) })).toThrow('ข้อความยาวเกิน 300 ตัว');
    expect(() => AN.clean({ ...p, body: ' \n\r\n ' })).toThrow('พิมพ์ข้อความก่อน');
  });
});

describe('ส่งถึงใคร', () => {
  it('ชื่อกะมาจากตารางกะ — ตั้งชื่อใหม่ก็ตามไปเอง', () => {
    expect(AN.shifts(R, '2026-12-24').map((s) => s.id)).toEqual(['morning', 'evening']);
    for (const s of AN.shifts(null, '2026-12-24')) expect(s.name).toBeTruthy();
  });
  it('ทั้งช่วงคนชุดเดียว = ไม่ต้องเลือก · นับคนที่หยุดวันนั้นด้วย', () => {
    expect(AN.spans(R, '2026-12-24', 7, 'morning')).toEqual([{ from: '2026-12-24', to: '2026-12-30', names: ['นายเอ สมมติ', 'นายบี สมมติ'] }]);
  });
  it('สลับกะกลางช่วง = สองชุด ให้หัวหน้าเลือก ไม่เดา · วันสุดท้ายก่อนสลับยังเป็นชุดเดียว', () => {
    expect(AN.spans(R, '2027-01-04', 2, 'morning')).toEqual([
      { from: '2027-01-04', to: '2027-01-04', names: ['นายเอ สมมติ', 'นายบี สมมติ'] }, { from: '2027-01-05', to: '2027-01-05', names: ['นายซี สมมติ', 'นายดี สมมติ'] }]);
    expect(AN.spans(R, '2027-01-04', 1, 'morning')).toHaveLength(1);
  });
  it('ไม่มีคาบของวันนั้น / ไม่มีตารางกะ = ว่าง (ส่งถึงทุกคนแทน)', () => {
    expect(AN.spans(R, '2027-03-01', 7, 'morning')).toEqual([]);
    expect(AN.spans(null, '2026-12-24', 2, 'morning')).toEqual([]);
    expect(AN.spans(R, '2027-01-30', 7, 'morning')).toMatchObject([{ from: '2027-01-30', to: '2027-02-01' }]);       // คาบหมดกลางช่วง ใช้วันที่มี
  });
  it('คนที่ได้รับ = หัวหน้ากะ / พนักงานที่ผูกชื่อ · คนในตารางที่ไม่มีบัญชี / เป็นบัญชีดูอย่างเดียว บอกให้ไปบอกเอง', () => {
    const m = (name, role, emp, active = true) => ({ name, role, emp, active });
    const ms = [m('หัวหน้า', 'head', 'นายดี สมมติ'), m('เอ', 'staff', 'นายเอ สมมติ'), m('Outbound', 'lead', null), m('บี', 'viewer', 'นายบี สมมติ'), m('เก่า', 'staff', 'นายซี สมมติ', false)];
    expect(AN.targets(ms, null, R)).toEqual({ to: ['เอ'], none: ['บี', 'ซี'] });
    expect(AN.targets(ms, ['นายซี สมมติ', 'นายดี สมมติ'], R)).toEqual({ to: [], none: ['ซี'] });
  });
});

describe('ใครอ่านแล้ว', () => {
  const a = { id: ID, body: 'x', to: [{ name: 'เอ', read_at: '2026-12-24T01:00:00Z', push: true }, { name: 'บี', read_at: null, push: false }, { name: 'ซี', read_at: null, push: true }] };
  it('นับ + แยกคนที่เตือนได้กับคนที่ต้องบอกเอง', () => {
    const t = AN.tally(a);
    expect([t.n, t.read, t.left.length, t.can, t.tell.map((x) => x.name)]).toEqual([3, 1, 2, 1, ['บี']]);
    expect(AN.tally({}).n).toBe(0);
  });
  it('ผลเตือนซ้ำพูดตามจริง', () => {
    expect(AN.remindText(2, 1)).toBe('เตือนซ้ำแล้ว 2 คน · อีก 1 คนไม่ได้เปิดรับเตือน ต้องบอกเอง');
    expect(AN.remindText(2, 0)).toBe('เตือนซ้ำแล้ว 2 คน');
    expect(AN.remindText(0, 3)).toBe('อีก 3 คนไม่ได้เปิดรับเตือน ต้องบอกเอง');
    expect(AN.remindText(0, 0)).toBe('อ่านครบทุกคนแล้ว');
  });
  it('คนที่ยังไม่อ่านขึ้นก่อน · 🔕 เฉพาะคนที่ยังไม่อ่านและไม่ได้เปิดรับเตือน', () => {
    const h = AN.whoHtml(a);
    expect([...h.matchAll(/<li[^>]*>(?:<svg.*?<\/svg>)?([^<]+)/g)].map((x) => x[1])).toEqual(['บี ยังไม่อ่าน', 'ซี ยังไม่อ่าน', 'เอ']);
    expect(h.match(/an-off/g)).toHaveLength(1);
    expect(AN.barHtml(AN.tally(a))).toContain('width:33%');
  });
});

describe('การ์ดในหน้าวันนี้', () => {
  const a = { id: ID, body: '<img src=x onerror=alert(1)>\nบรรทัดสอง', aud: 'morning', aud_name: 'กะ<b>เช้า', until: '2026-12-25', pic: '', at: '2026-12-24T01:00:00Z', can: true, read_at: null };
  const o = { today: '2026-12-24' };
  it('ยังไม่อ่าน = ข้อความเต็ม + ปุ่มรับทราบปุ่มเดียว · อักขระพิเศษไม่กลายเป็นโค้ด', () => {
    const h = AN.homeHtml([a], o);
    expect(h.match(/<button/g)).toHaveLength(1);
    expect(h).toContain('data-an-ack="' + ID + '"');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(h).toContain('ส่งถึงกะ&lt;b&gt;เช้า · แสดงถึงพรุ่งนี้');
    expect(h).not.toMatch(/<img src=x|<b>/);
  });
  it('อ่านแล้ว = เหลือบรรทัดเดียว เปิดดูซ้ำได้ ไม่มีปุ่มรับทราบ', () => {
    const r = { ...a, read_at: '2026-12-24T02:00:00Z' };
    const h = AN.homeHtml([r], o), open = AN.homeHtml([r], { ...o, open: { [ID]: true } });
    expect(h).toContain('aria-expanded="false"'); expect(h).not.toContain('data-an-ack'); expect(h).not.toContain('an-more');
    expect(open).toContain('aria-expanded="true"'); expect(open).toContain('รับทราบแล้ว 24 ธ.ค. 09:00');
  });
  it('บัญชีกลางอ่านได้ ไม่มีปุ่ม บอกให้เข้าบัญชีตัวเอง · กดพลาดบอกในการ์ด', () => {
    const h = AN.homeHtml([{ ...a, can: false }], o);
    expect(h).not.toContain('<button'); expect(h).toContain('เข้าด้วยบัญชีของตัวเอง');
    expect(AN.homeHtml([a], { ...o, err: { [ID]: 'ต่อเน็ต<ไม่ได้' } })).toContain('⚠ ต่อเน็ต&lt;ไม่ได้');
    expect(AN.homeHtml([], o)).toBe('');
  });
});

describe('รูปหัวสำเร็จ', () => {
  const o = { today: '2026-12-24' }, a = { id: ID, body: 'พรุ่งนี้วันโปร', aud: 'all', until: '2026-12-25', can: true, read_at: null };
  it('มีไฟล์รูปครบทุกแบบ · ชื่อไฟล์ผ่านกฎเดิมของฐานข้อมูล · ไม่ชนกับรูปที่แนบเอง', () => {
    expect(AN.HEADS).toHaveLength(12);
    for (const h of AN.HEADS) {
      expect(fs.existsSync(path.resolve(__dirname, '../../public/team/art/an-' + h.id + '.webp')), h.id).toBe(true);
      expect('hd' + h.id + '.jpg').toMatch(AN.PIC_RE);
      expect(AN.headOf('hd' + h.id + '.jpg')).toBe(h.id);
    }
    for (const x of ['', null, 'a1b2c3d4e5f6.jpg', 'hdnope.jpg', 'hdpromo.png']) expect(AN.headOf(x)).toBe('');
  });
  it('ขึ้นบนสุดของการ์ดจากไฟล์ของเว็บ ไม่ขอลิงก์รูป · รูปที่แนบเองอยู่ใต้ข้อความเหมือนเดิม', () => {
    const h = AN.homeHtml([{ ...a, pic: 'hdpromo.jpg' }], o);
    expect(h).toContain('src="art/an-promo.webp"'); expect(h).not.toContain('data-an-pic');
    expect(h.indexOf('an-promo')).toBeLessThan(h.indexOf('พรุ่งนี้วันโปร'));
    const p = AN.homeHtml([{ ...a, pic: 'a1b2c3d4e5f6.jpg' }], o);
    expect(p).toContain('data-an-pic'); expect(p).not.toContain('an-top');
    const r = { ...a, pic: 'hdparty.jpg', read_at: '2026-12-24T05:00:00Z' };
    expect(AN.homeHtml([r], o)).not.toContain('an-party');                                 // อ่านแล้ว = บรรทัดเดียว
    expect(AN.homeHtml([r], { ...o, open: { [ID]: true } })).toContain('art/an-party.webp');
    expect(AN.headHtml('hdparty.jpg', '../')).toContain('src="../art/an-party.webp"');
  });
});

describe('หน้าแอป', () => {
  const home = read('index.html'), page = read('announce/index.html'), css = read('announce/announce.css');
  it('การ์ดอยู่บนสุดของหน้าวันนี้ ก่อนงานหัวหน้าและเนื้อหา · แตะเตือน (#ann) ล้าง # แล้วเลื่อนมาหา', () => {
    expect(home.indexOf('id="td-ann"')).toBeGreaterThan(home.indexOf('id="t-home"'));
    expect(home.indexOf('id="td-ann"')).toBeLessThan(home.indexOf('id="td-tasks"'));
    expect(home.indexOf('id="td-ann"')).toBeLessThan(home.indexOf('id="td-body"'));
    expect(home).toContain("addEventListener('hashchange', function () { qkHash(); annHash();");
    expect(home).toMatch(/m\.role === 'head'\) \{ annWant = false;/);        // หัวหน้าดูที่หน้าประกาศทีม
  });
  it('หน้าของหัวหน้า: ช่องพิมพ์จำกัด 300 ตัว 16px · ปุ่มใหญ่ · คนอื่นเปิดมาเจอทางกลับหน้าวันนี้', () => {
    expect(page).toContain('maxlength="300"'); expect(AN.MAX).toBe(300);
    expect(page).toMatch(/\.inp\{[^}]*font-size:16px/);
    expect(page).toMatch(/\.btn\.big\{[^}]*min-height:52px/);
    expect(css).toMatch(/\.an-ok\{[^}]*min-height:52px/);
    expect(page).toContain("if (r.role !== 'head')");
    expect(page).toContain('id="nohead" hidden');
  });
  it('ทุกคลาสที่การ์ดใช้มีสไตล์ · โหมดมืดมีครบ', () => {
    const src = read('announce/announce.js');
    const used = new Set([...src.matchAll(/class="(an-[\w-]+)/g)].map((m) => m[1]));
    for (const c of used) if (c !== 'an-hd') expect(css, c).toContain('.' + c);
    expect(used.size).toBeGreaterThan(10);
    for (const c of ['an-card', 'an-err', 'an-p.ok', 'an-off']) expect(css).toContain('html.tm-dark .' + c);
  });
  it('ไม่แตะคลังของใช้ / แต้ม — ประกาศไม่ให้แต้ม', () => {
    for (const f of ['announce/announce.js', 'announce/announce-db.js', 'announce/index.html']) expect(read(f), f).not.toMatch(/team_pts|team_skill|TeamPoints|store\//);
  });
});
