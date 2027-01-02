// หนังน้องกล่อง (public/team/team-film.js): ขึ้นเองครั้งเดียวต่อคน · ดูซ้ำจากเมนู
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.resolve(__dirname, '../../public/team');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const PAGE = read('index.html'), FILM = read('team-film.js'), SHELL = read('team-shell.js');

/** รัน team-film.js บนหน้าปลอม */
function load({ store = {}, block = false } = {}) {
  const ls = { getItem(k) { if (block) throw new Error('ปิดไว้'); return k in store ? store[k] : null; }, setItem(k, v) { if (block) throw new Error('ปิดไว้'); store[k] = String(v); } };
  const mk = (tag) => ({ tagName: tag.toUpperCase(), kids: [], hidden: false, textContent: '', innerHTML: '', className: '', setAttribute() {}, appendChild(c) { this.kids.push(c); }, focus() { g.focus = this; } });
  const made = [];
  const doc = {
    body: { appendChild(b) { made.push(b); } },
    createElement(tag) {
      const e = mk(tag);
      if (tag === 'dialog') {
        const parts = {}; ['v', 't', 's', 'go', 'out'].forEach((k) => { parts['#film-' + k] = mk('div'); });
        Object.assign(e, { open: false, parts, querySelector: (q) => parts[q], showModal() { this.open = true; }, close() { this.open = false; if (this.onclose) this.onclose(); } });
      }
      if (tag === 'video') { e.play = () => { e.played = true; return Promise.resolve(); }; g.video = e; }
      return e;
    },
  };
  const g = { document: doc, localStorage: ls };
  new Function('window', FILM)(g);
  const p = (k) => made[0].parts['#film-' + k];
  return { F: g.TeamFilm, g, store, box: () => made[0], p, made };
}

describe('หนังน้องกล่อง', () => {
  it('ไฟล์หนัง + หน้าปกอยู่ครบ · เล็กพอสำหรับมือถือ', () => {
    expect(fs.statSync(path.join(PUB, 'art/film-box.mp4')).size).toBeLessThan(4 * 1024 * 1024);
    expect(fs.statSync(path.join(PUB, 'art/film-box.webp')).size).toBeLessThan(60 * 1024);
  });

  it('ขึ้นครั้งเดียวต่อคน: คนที่ดูแล้วไม่ขึ้นอีก คนอื่นในเครื่องเดียวกันยังได้ดู', () => {
    const x = load();
    expect(x.F.due('a')).toBe(true);
    x.F.open('a'); x.p('out').onclick();
    expect(x.F.due('a')).toBe(false);
    expect(x.F.due('b')).toBe(true);
    expect(x.box().open).toBe(false);
  });

  it('เปิดค้างไว้ยังไม่กดอะไร = ยังไม่นับ · กดดู = นับ · Esc = นับ', () => {
    const x = load(); x.F.open('a'); expect(x.F.due('a')).toBe(true);
    x.p('go').onclick(); expect(x.F.due('a')).toBe(false);
    const y = load(); y.F.open('a'); y.box().close(); expect(y.F.due('a')).toBe(false);
  });

  it('เครื่องจำอะไรไม่ได้ / ไม่รู้ว่าใคร = ไม่ขึ้นเอง (กันขึ้นทุกครั้ง)', () => {
    expect(load({ block: true }).F.due('a')).toBe(false);
    expect(load().F.due('')).toBe(false);
  });

  it('ไม่โหลดไฟล์หนังจนกว่าจะกดดู · เล่นพร้อมเสียง · จบแล้วปุ่มหลักคือเข้าแอป', () => {
    const x = load(); x.F.open('a');
    expect(x.g.video).toBeUndefined();
    expect([x.p('go').textContent, x.p('out').textContent]).toEqual(['ดูเลย', 'ข้าม']);
    x.p('go').onclick();
    expect(x.g.video.src).toBe('art/film-box.mp4'); expect(x.g.video.played).toBe(true); expect(x.g.video.muted).toBeUndefined();
    expect(x.p('go').hidden).toBe(true);
    x.g.video.onended();
    expect(x.p('t').textContent).toBe('กล่องทุกใบ มีคนรออยู่');
    expect([x.p('go').textContent, x.p('go').className, x.p('out').textContent, x.p('out').className]).toEqual(['ดูอีกครั้ง', '', 'เข้าแอป', 'go']);
  });

  it('ปิดกลางเรื่องแล้วตัวหนังหาย เสียงหยุด · เหตุการณ์ที่มาช้าไม่เปลี่ยนหน้า', () => {
    const x = load(); x.F.open('a'); x.p('go').onclick(); const v = x.g.video;
    x.p('v').innerHTML = 'กำลังเล่น'; x.p('out').onclick();
    expect(x.p('v').innerHTML).toBe('');
    v.onended(); v.onerror(); expect(x.p('v').innerHTML).toBe('');
  });

  it('โหลดไม่ได้ = บอก ลองใหม่ได้ เข้าแอปได้ · เปิดจากเมนูใช้คำว่า ปิด · เปิดซ้ำใช้กล่องเดิม', () => {
    const x = load(); x.F.open('a'); x.p('go').onclick(); x.g.video.onerror();
    expect([x.p('t').textContent, x.p('go').textContent, x.p('go').hidden, x.p('out').textContent]).toEqual(['เปิดหนังไม่ได้', 'ลองอีกครั้ง', false, 'เข้าแอป']);
    x.p('out').onclick(); x.F.open('a', true);
    expect(x.p('out').textContent).toBe('ปิด'); expect(x.made.length).toBe(1);
  });

  it('หน้าแรก: แทนคลิปทักทายของวันนั้น ไม่ซ้อนกัน · ไม่ขึ้นเมื่อมาจากเตือนประกาศ / ?nointro', () => {
    expect(PAGE).toContain('if (!filmHash() && !annWant) { if (filmDue()) film(); else intro(myMember()); }');
    expect(PAGE).toMatch(/function filmDue\(\) \{ return !!\(window\.TeamFilm && sess && introDue\(new Date\(\)\) && !\/\[\?&\]nointro/);
    expect(PAGE).toMatch(/function film\(again\) \{\s*try \{ localStorage\.setItem\(INTRO_KEY, ymd\(new Date\(\)\)\)/);
    expect(PAGE).toContain('<script src="team-film.js"></script>');
  });

  it('เมนู → ดูหนัง ทั้งมือถือและจอคอม · โลจิสไม่มี (ไม่มีหน้าแรกให้เปิด)', () => {
    expect(SHELL).toContain("return o.inPage ? '#film' : (o.base || './') + (o.q || '') + '#film';");
    expect((SHELL.match(/o\.role === 'logis' \? '' : '<a class="tsh-(act|film)" href="' \+ esc\(filmHref\(o\)\)/g) || []).length).toBe(2);
  });
});
