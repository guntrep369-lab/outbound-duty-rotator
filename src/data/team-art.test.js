/**
 * public/team/team-art.js — รูปน้องกล่องของแอปทีม (หน้าว่าง หัวหน้า สถานะ เหรียญ รูปส่ง LINE)
 * รูปเป็นของประดับ: ทุกรูปต้องมีไฟล์จริง และโหลดไม่ขึ้นแล้วหน้ายังใช้ได้ (onerror ทุกตัว)
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.resolve(__dirname, '../../public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const has = (n) => fs.existsSync(path.join(PUB, 'team/art', n + '.webp'));

function load(win = {}) {
  const added = [];
  win.document = win.document || {
    currentScript: { src: 'https://x.test/team/team-art.js' },
    head: { appendChild: (n) => added.push(n) },
    getElementById: () => null,
    createElement: () => ({}),
  };
  new Function('window', 'globalThis', read('team/team-art.js'))(win, win);
  return { A: win.TeamArt, added };
}
const { A, added } = load();

describe('team-art.js — ที่อยู่รูป + หน้าตากลาง', () => {
  it('ที่อยู่รูปนับจากไฟล์ team-art.js เอง ใช้ได้ทุกชั้นของหน้า', () => {
    expect(A.url('ic-roster')).toBe('https://x.test/team/art/ic-roster.webp');
  });

  it('ใส่ CSS กลาง (#ta-css) ครั้งเดียว · พิมพ์แล้วไม่มีรูป', () => {
    expect(added).toHaveLength(1);
    expect(added[0].id).toBe('ta-css');
    expect(added[0].textContent).toContain('@media print{.ta-empty-art,.ta-medal{display:none}}');
    expect(added[0].textContent).toContain('var(--wms-muted');   // โหมดมืดตามตัวแปรของหน้า
  });

  it('ทุกชื่อใน NAMES มีไฟล์ใน public/team/art/', () => {
    expect(A.NAMES).toHaveLength(34);
    for (const n of A.NAMES) expect(has(n), `ไม่มีไฟล์ team/art/${n}.webp`).toBe(true);
  });

  it('คลังของใช้: รูปที่หน้า store/ เรียก (../art/*.webp) มีไฟล์ครบ อยู่ใน NAMES และโหลดไม่ขึ้นก็ไม่ค้างกรอบเปล่า', () => {
    const page = read('team/store/index.html');
    const used = [...new Set([...page.matchAll(/\.\.\/art\/([a-z0-9-]+)\.webp/g)].map((m) => m[1]))];
    for (const n of ['ic-store', 'st-count', 'st-cpo-wait', 'empty-shelf', 'empty-tools', 'st-promo']) expect(used).toContain(n);
    // รูปข้างข้อความแจ้งผล: นับเสร็จ / รับของเข้า
    expect(page).toContain("MV.kind === 'in' ? 'st-delivery' : ''");
    expect(page).toContain("(res.po.status === 'done' ? ' · ครบทั้งใบ' : ''), false, 'st-delivery');");
    expect(page).toContain("(nn ? 'st-reorder' : 'empty-po')");
    for (const n of used) expect(has(n), `ไม่มีไฟล์ team/art/${n}.webp`).toBe(true);
    for (const n of ['ic-store', 'st-count', 'st-counted', 'st-delivery', 'st-reorder', 'st-promo', 'st-cpo-wait', 'empty-shelf', 'empty-tools', 'empty-po']) expect(A.NAMES).toContain(n);
    expect(page).toContain("toast(cut ? '✓ นับตัดเบิก '");
    expect(page).toContain("false, 'st-counted');");
    expect(page).toContain("'<img src=\"../art/' + art + '.webp\" alt=\"\" onerror=\"this.remove()\">'");
  });
});

describe('img / empty — โหลดไม่ขึ้นไม่เห็นรูปแตก', () => {
  it('ไม่ส่งรูปเดิม = ลบตัวเองทิ้ง', () => {
    expect(A.img('st-saved', 'oxr-art')).toBe('<img class="oxr-art" src="https://x.test/team/art/st-saved.webp" alt="" decoding="async" onerror="this.remove()">');
  });
  it('ส่งรูปเดิม = สลับไปรูปเดิมครั้งเดียว · ชื่อคลาส / ที่อยู่ escape แล้ว', () => {
    const h = A.img('ic-roster', 'a"b', '../x\'.png');
    expect(h).toContain('class="a&quot;b"');
    expect(h).toContain("onerror=\"this.onerror=null;this.src='../x&#39;.png'\"");
  });
  it('กล่องหน้าว่าง = รูป + ข้อความที่หน้าเตรียมเอง · ขนาดเล็กด้วยคลาส sm', () => {
    const h = A.empty('empty-log', '<b>ยังไม่มีบันทึก</b>ข้อความ', 'sm');
    expect(h.startsWith('<div class="ta-empty sm">')).toBe(true);
    expect(h).toContain('class="ta-empty-art" src="https://x.test/team/art/empty-log.webp"');
    expect(h).toContain('<div class="ta-empty-t"><b>ยังไม่มีบันทึก</b>ข้อความ</div>');
  });
});

describe('เหรียญความแม่นยำ (ส่งถูก)', () => {
  it.each([
    [100, 'gold'], [99.95, 'gold'], [99.9, 'gold'], [99.89, 'silver'], [99.5, 'silver'],
    [99.49, 'bronze'], [99, 'bronze'], [98.99, null], [80, null],
  ])('%s%% → %s', (acc, id) => {
    const m = A.medal(acc, false);
    expect(m ? m.id : null).toBe(id);
    if (m) expect(has(m.img)).toBe(true);
  });
  it('ข้อมูลยังไม่ครบ (partial) / ยังไม่มีตัวเลข = ไม่ได้เหรียญ', () => {
    expect(A.medal(100, true)).toBe(null);
    expect(A.medal(null, false)).toBe(null);
    expect(A.medal(NaN, false)).toBe(null);
    expect(A.medal('99.9', false)).toBe(null);
  });
  it('รูปเหรียญมี title บอกเกณฑ์ · ไม่ได้เหรียญ = ว่าง', () => {
    const h = A.medalImg(99.6, false);
    expect(h).toContain('title="เหรียญเงิน — ส่งถูก 99.5% ขึ้นไป"');
    expect(h).toContain('class="ta-medal"');
    expect(h).toContain('badge-silver.webp');
    expect(A.medalImg(99.6, true)).toBe('');
    expect(A.medalImg(90, false)).toBe('');
  });
});

describe('band — แถบหัวรูปส่ง LINE', () => {
  const ctx = () => { const calls = []; return { calls, drawImage: (...a) => calls.push(a) }; };
  const im = { width: 1200, height: 514 };

  it('รูปสูงเท่าแถบชิดซ้าย แล้วยืดคอลัมน์ขวาสุด 2px ต่อจนเต็ม (ทับกัน 1px ไม่เห็นรอย)', () => {
    const c = ctx();
    expect(A.band(c, im, 0, 0, 600, 104)).toBe(243);
    expect(c.calls).toEqual([[im, 0, 0, 243, 104], [im, 1198, 0, 2, 514, 242, 0, 358, 104]]);
  });
  it('แถบแคบกว่ารูป = วาดรูปเดียว ไม่ยืด', () => {
    const c = ctx();
    expect(A.band(c, im, 10, 5, 200, 104)).toBe(200);
    expect(c.calls).toEqual([[im, 10, 5, 200, 104]]);
  });
});

describe('load — รูปลง canvas ไม่ขึ้นก็ไปต่อด้วยหัวเดิม', () => {
  it('ไม่มี Image (ไม่ใช่เบราว์เซอร์) = null', async () => {
    await expect(A.load('x')).resolves.toBe(null);
  });
  it('โหลดได้ = รูป · ผิด = null · ช้าเกินกำหนด = null', async () => {
    let mode = 'ok';
    class Img { set src(v) { this._s = v; if (mode === 'ok') { this.naturalWidth = 10; setTimeout(() => this.onload(), 0); } else if (mode === 'err') setTimeout(() => this.onerror(), 0); } }
    const { A: B } = load({ Image: Img });
    const im = await B.load('a.webp');
    expect(im && im._s).toBe('a.webp');
    mode = 'err';
    await expect(B.load('b.webp')).resolves.toBe(null);
    mode = 'hang';
    await expect(B.load('c.webp', 5)).resolves.toBe(null);
  });
});

describe('หน้าในแอปทีมใช้รูปจาก team-art.js', () => {
  const PAGES = ['team/index.html', 'team/roster/index.html', 'team/roster/hr.html', 'team/shiftlog/index.html', 'team/shiftlog/logis.html', 'team/team-gate.js', 'team/roster/roster-week.js'];
  const SRC = Object.fromEntries(PAGES.map((p) => [p, read(p)]));

  it('ทุกชื่อรูปที่หน้าเรียก (art/*.webp, artEmpty, TeamArt.url/img) มีไฟล์จริง', () => {
    const names = new Set();
    for (const s of Object.values(SRC)) {
      for (const m of s.matchAll(/art\/([a-z]+-[a-z-]+)\.webp/g)) names.add(m[1]);
      for (const m of s.matchAll(/(?:artEmpty|artIcon|loadArt|TeamArt\.(?:url|img|empty))\('([a-z-]+)'/g)) names.add(m[1]);
      for (const m of s.matchAll(/'((?:st|ic)-[a-z]+)'/g)) names.add(m[1]);
    }
    expect(names.size).toBeGreaterThan(20);
    for (const n of names) expect(has(n), `ไม่มีไฟล์ team/art/${n}.webp`).toBe(true);
  });

  it('ทุก <img> ที่ชี้ไป art/ มี onerror (รูปไม่ขึ้น = ซ่อน หรือกลับไปไอคอนเดิม)', () => {
    let n = 0;
    for (const s of Object.values(SRC)) {
      for (const tag of s.match(/<img[^>]*art\/[^>]*>/g) || []) { n++; expect(tag).toMatch(/onerror=/); }
    }
    expect(n).toBeGreaterThan(8);
  });

  it('หน้าที่เรียก TeamArt โหลด team-art.js ก่อนสคริปต์ที่ใช้ · ทุกจุดเช็คว่ามี TeamArt ก่อน', () => {
    expect(SRC['team/index.html']).toMatch(/<script src="team-shell\.js"><\/script>\s*<script src="team-art\.js"><\/script>/);
    expect(SRC['team/roster/index.html']).toMatch(/<script src="\.\.\/team-art\.js"><\/script>\s*<script src="roster-week\.js"><\/script>/);
    expect(SRC['team/roster/hr.html']).toMatch(/<script src="\.\.\/team-art\.js"><\/script>\s*<script src="roster-week\.js"><\/script>/);
    expect(SRC['team/shiftlog/index.html']).toMatch(/<script src="\.\.\/team-art\.js"><\/script>\s*<script src="shiftlog\.js"><\/script>/);
    for (const p of ['team/roster/index.html', 'team/shiftlog/index.html']) {
      expect(SRC[p]).toContain("function artEmpty(n,h,c){return window.TeamArt?TeamArt.empty(n,h,c):'<p class=\"empty\">'+h+'</p>';}");
    }
    expect(SRC['team/roster/roster-week.js']).toContain("var art = G.TeamArt ? await G.TeamArt.load(G.TeamArt.url('line-week')) : null;");
    expect(SRC['team/shiftlog/index.html']).toContain("var art=window.TeamArt?await TeamArt.load(TeamArt.url('line-month')):null,BH=art?104:0;");
  });

  it('เหรียญขึ้นข้างตัวเลขส่งถูก ทั้งหน้าวันนี้และแท็บส่งผิด', () => {
    expect(SRC['team/index.html']).toContain('var md = window.TeamArt ? TeamArt.medalImg(e.accuracy, e.partial) : \'\';');
    expect(SRC['team/shiftlog/index.html']).toContain('(window.TeamArt?TeamArt.medalImg(s.accuracy,s.partial):\'\')');
  });

  it('หน้าคนนอก (HR / Logis): รูปหัวหน้าซ่อนบนมือถือและตอนพิมพ์', () => {
    for (const p of ['team/roster/hr.html', 'team/shiftlog/logis.html']) {
      expect(SRC[p]).toContain('@media(max-width:760px){.ext-art{display:none}}');
      expect(SRC[p]).toContain('@media print{.ext-art{display:none}}');
      expect(SRC[p]).toMatch(/<img class="ext-art" src="\.\.\/art\/(hr|logis)-banner\.webp" alt="" onerror="this\.remove\(\)">/);
    }
  });

  it('หน้าเช็คบัญชี (team-gate.js): รูปไม่ขึ้นกลับเป็นโลโก้', () => {
    expect(SRC['team/team-gate.js']).toContain("ART + (again ? 'st-offline' : 'st-sync') + '.webp\" alt=\"\" onerror=\"this.onerror=null;this.className=&quot;&quot;;this.src=&quot;' + LOGO + '&quot;\"");
  });
});
