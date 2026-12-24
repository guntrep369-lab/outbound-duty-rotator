/** พาสปอร์ตทักษะบนมือถือ (public/team/skill/skill-phone.js) — แถวรายการ + กติกาที่หน้าใช้ */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve('public/team', f), 'utf8');
let P, K, head = true;
const skills = [{ id: 'pick', name: 'หยิบ' }, { id: 'pack', name: 'แพ็ค' }, { id: 'key', name: 'คีย์' }];
const row = (name, lv, o = {}) => ({ name, short: name, shift: 'กะเช้า', lv: { pick: lv[0], pack: lv[1], key: lv[2] }, pts: 30, use: 20, hold: 0, ...o });
const make = () => P({ esc: (s) => String(s).replace(/</g, '&lt;').replace(/"/g, '&quot;'), art: (id) => `<img data-id="${id}">`, isHead: () => head, short: (n) => n, day: (d) => 'วัน ' + d });

beforeAll(() => {
  const g = {};
  new Function('window', 'globalThis', read('skill/skill.js'))(g, g);
  new Function('window', 'globalThis', read('skill/skill-phone.js'))(g, g);
  P = g.SkillPhone; K = g.TeamSkill;
});

describe('แถวรายชื่อ', () => {
  it('ทุกงาน: บอกว่าทำเองได้กี่งาน (ระดับ 3 ขึ้นไป) + แต้ม แตะ = แผ่นของคนนั้น', () => {
    const h = make().people([row('ชาย', [4, 3, 2])], { skills, pick: null });
    expect(h).toContain('ทำเองได้ 2 จาก 3 งาน · กะเช้า');
    expect(h).toContain('data-who="ชาย"');
    expect(h).toContain('<b>30</b> แต้ม');
    expect(h).not.toContain('data-s=');
  });
  it('เลือกดูงานเดียว: คนทำเป็นขึ้นก่อน + ปุ่มทดสอบ · ระดับ 4 = ครบ', () => {
    const h = make().people([row('ชาย', [1, 0, 0]), row('นา', [4, 0, 0])], { skills, pick: skills[0] });
    expect(h.indexOf('data-who="นา"')).toBeLessThan(h.indexOf('data-who="ชาย"'));
    expect(h).toContain('data-p="ชาย" data-s="pick"');
    expect(h).not.toContain('data-p="นา"');
    expect(h).toContain('ครบ');
  });
  it('ไม่ใช่หัวหน้า = ไม่มีปุ่มทดสอบ / แลก', () => {
    head = false;
    expect(make().people([row('ชาย', [1, 0, 0])], { skills, pick: skills[0] })).not.toContain('data-s=');
    expect(make().skills(row('ชาย', [1, 0, 0]), skills, false)).not.toContain('data-s=');
    expect(make().redeem([row('ชาย', [1, 0, 0])], [{ id: 'w', name: 'น้ำ', cost: 10 }])).not.toContain('data-rg');
    head = true;
  });
  it('ชื่อที่มี < ถูกหนีเสมอ', () => {
    expect(make().people([row('<b>', [0, 0, 0])], { skills, pick: null })).not.toContain('<b><b>');
  });
});

describe('งานที่คนทำเป็นน้อย', () => {
  it('ไม่ถึง 2 คน น้อยก่อน', () => {
    const l = P.fewOf([row('ก', [3, 3, 0]), row('ข', [3, 0, 0])], skills);
    expect(l.map((x) => [x.s.id, x.n])).toEqual([['key', 0], ['pack', 1]]);
    expect(make().few([row('ก', [3, 3, 0]), row('ข', [3, 0, 0])], skills)).toContain('data-few="key"');
  });
  it('เพิ่งเริ่มใช้ ยังไม่มีใครทำเป็นสักงาน = ไม่เตือน', () => { expect(P.fewOf([row('ก', [0, 1, 2])], skills)).toEqual([]); });
});

describe('แผ่นของคนหนึ่ง', () => {
  it('ขีดระดับเต็มตามระดับ + ปุ่มทดสอบ · โหมดตั้งต้น = ตั้งระดับได้ทุกงานแม้เต็มแล้ว', () => {
    const r = row('ชาย', [4, 2, 0]), h = make().skills(r, skills, false), b = make().skills(r, skills, true);
    expect(h.match(/class="on"/g).length).toBe(6);
    expect(h.match(/data-s=/g).length).toBe(2);
    expect(b.match(/data-s=/g).length).toBe(3);
    expect(b).toContain('ตั้งระดับ');
  });
});

describe('สมุดแต้ม · แลกของ · แต้มรายเดือน · 7 วัน', () => {
  it('แบ่งตามวัน โชว์ทีละ max แล้วบอกว่าเหลืออีกเท่าไหร่', () => {
    const e = (d, i) => ({ d, who: 'ชาย', text: 'ผ่าน ' + i, sub: '08:00', pts: '+10', gone: i === 1, act: '' });
    const h = make().log([e('2026-12-24', 0), e('2026-12-24', 1), e('2026-12-23', 2), e('2026-12-22', 3)], 3);
    expect(h.match(/mm-day/g).length).toBe(2);
    expect(h.match(/ gone/g).length).toBe(1);
    expect(h).toContain('เหลืออีก 1 รายการ');
    expect((h.match(/<div/g) || []).length).toBe((h.match(/<\/div>/g) || []).length);
  });
  it('แลกของ: แต้มพอ = ปุ่มแลก · ไม่พอ = บอกว่าขาดเท่าไหร่', () => {
    const h = make().redeem([row('ชาย', [0, 0, 0]), row('นา', [0, 0, 0], { use: 4 })], [{ id: 'w', name: 'น้ำ', cost: 10, on: true }]);
    expect(h).toContain('data-rg="ชาย"');
    expect(h).not.toContain('data-rg="นา"');
    expect(h).toContain('อีก 6 แต้ม แลกน้ำได้');
  });
  it('แต้มลงข้อมูล: คนที่ยังไม่มีแต้มรวมเป็นบรรทัดเดียว', () => {
    const h = make().month([{ short: 'ชาย', x: { close: 2, ot: 1, pts: 5 } }, { short: 'นา', x: {} }], [['close', 'ปิดกะ'], ['ot', 'ตอบ OT']], 30);
    expect(h).toContain('ปิดกะ 2 · ตอบ OT 1');
    expect(h).toContain('ยังไม่มีแต้มเดือนนี้: นา');
  });
  it('7 วัน: บอกเฉพาะงานที่ไม่มีคน / มีคนเดียว', () => {
    const c = (id, n, who) => ({ date: '2026-12-24', id, name: 'กะ' + id, staff: 3, n, who });
    const h = make().week([c('a', { pick: 2, pack: 1, key: 0 }, { pack: ['นา'] }), c('b', { pick: 2, pack: 2, key: 2 }, {})], skills, () => ({}));
    expect(h).toContain('ไม่มีคนทำเป็น</em> คีย์');
    expect(h).toContain('มีคนเดียว</em> แพ็ค (นา)');
    expect(h).toContain('✓ ครบทุกงาน');
  });
});

describe('หน้า skill/index.html', () => {
  const h = read('skill/index.html');
  it('โหลด skill-phone หลัง skill.js · สไตล์แถวก่อน <style> ของหน้า', () => {
    expect(h.indexOf('src="skill.js"')).toBeLessThan(h.indexOf('src="skill-phone.js"'));
    expect(h.indexOf('../team-rows.css')).toBeLessThan(h.indexOf('<style>'));
  });
  it('แถวมือถือใช้เฉพาะจอ ≤ 600px', () => {
    expect(h).toContain("matchMedia('(max-width:600px)').matches");
    expect(h).toContain('if (isMob()) return phGrid(show, sk);');
  });
  it('หน้าต่างแลกของไม่สะสมตัวฟังคลิก (เปิดของคนที่สอง ต้องไม่ถามของคนแรกซ้ำ)', () => {
    const f = h.slice(h.indexOf('function openRedeem'), h.indexOf('function openRedeem') + 1600);
    expect(f).toContain("$('dlg-b').onclick = function");
    expect(f).not.toContain("$('dlg-b').addEventListener");
    expect(h).toContain("$('dlg-b').onclick = $('dlg-f').onclick = null;");
  });
  it('ร้านแลกแต้ม: ขนาดรูปใหญ่ใช้กับรูปของข้อความเท่านั้น ไม่โดนไอคอนในปุ่ม', () => {
    expect(read('skill/shop.html')).toContain('.msg>img{width:110px');
    expect(read('skill/shop.html')).not.toMatch(/\.msg img\{/);
  });
  it('ระดับที่ถือว่าทำเองได้ = 3', () => { expect(K.GOOD).toBe(3); expect(P.LV.length).toBe(K.MAX + 1); });
});
