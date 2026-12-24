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
    expect(added[0].textContent).toContain('@media print{.ta-empty-art,.ta-medal,.ta-tab,.ta-btn,.ta-item,.ta-pick{display:none}}');
    expect(added[0].textContent).toContain('var(--wms-muted');   // โหมดมืดตามตัวแปรของหน้า
  });

  it('ทุกชื่อใน NAMES มีไฟล์ใน public/team/art/', () => {
    expect(A.NAMES).toHaveLength(276);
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
      for (const m of s.matchAll(/(?:artEmpty|artIcon|loadArt|TeamArt\.(?:url|img|empty))\('([a-z-]*[a-z])'\s*[,)]/g)) names.add(m[1]);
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
    expect(SRC['team/team-gate.js']).toContain("ART + (!again ? 'st-sync' : (G.navigator || {}).onLine === false || /เน็ต|ตัวเชื่อม/.test(msg.split(' — ')[0]) ? 'mood-offline' : 'mood-error') + '.webp\" alt=\"\" onerror=\"this.onerror=null;this.className=&quot;&quot;;this.src=&quot;' + LOGO + '&quot;\"");
  });
});

describe('ไอคอนแท็บ (TABS) — รูปแทน emoji หน้าชื่อแท็บ', () => {
  const PAGES = { roster: 'team/roster/index.html', shiftlog: 'team/shiftlog/index.html', store: 'team/store/index.html', skill: 'team/skill/index.html', fuel: 'team/fuel/index.html' };
  const tabsOf = (html) => [...html.matchAll(/<button[^>]*class="mod-tab[^"]*"[^>]*data-page="([a-z]+)"/g)].map((m) => m[1]);

  it('ทุกแท็บของ 5 หน้ามีรูป · รูปอยู่ใน NAMES และมีไฟล์จริง', () => {
    expect(Object.keys(A.TABS).sort()).toEqual(Object.keys(PAGES).sort());
    let n = 0;
    for (const [page, f] of Object.entries(PAGES)) {
      const html = read(f);
      expect(html, f).toContain(`data-page="${page}"></script>`);   // หน้าอ่านชื่อจาก <script team-gate.js>
      for (const t of tabsOf(html)) {
        const name = A.TABS[page][t];
        expect(name, `${page} แท็บ ${t} ยังไม่มีรูป`).toBeTruthy();
        expect(A.NAMES).toContain(name);
        expect(has(name), `ไม่มีไฟล์ team/art/${name}.webp`).toBe(true);
        n++;
      }
    }
    expect(n).toBe(30);
  });

  it('ทุกหน้าที่มีแท็บโหลด team-art.js', () => {
    for (const f of Object.values(PAGES)) expect(read(f), f).toMatch(/<script src="\.\.\/team-art\.js"><\/script>/);
  });

  // DOM จำลองพอให้ tabIcons ทำงาน: ปุ่มมีข้อความเป็นลูกตัวแรก
  function fakeDoc(page, tabs) {
    const text = (v) => ({ nodeType: 3, nodeValue: v });
    const btns = tabs.map(([key, label]) => {
      const b = { key, kids: [text(label)], attr: { 'data-page': key } };
      b.kids[0].parentNode = b;
      b.getAttribute = (k) => b.attr[k];
      b.querySelector = () => b.kids.find((k) => k.className === 'ta-tab') || null;
      b.insertBefore = (n, ref) => { n.parentNode = b; b.kids.splice(b.kids.indexOf(ref), 0, n); };
      b.removeChild = (n) => { b.kids.splice(b.kids.indexOf(n), 1); };
      Object.defineProperty(b, 'firstChild', { get: () => b.kids[0] });
      return b;
    });
    return {
      btns,
      querySelector: (q) => (q === 'script[data-page]' ? { getAttribute: () => page } : null),
      querySelectorAll: (q) => (q === '.mod-tab[data-page]' ? btns : []),
      createElement: () => ({}),
      createTextNode: text,
    };
  }
  const label = (b) => b.kids.map((k) => (k.nodeType === 3 ? k.nodeValue : '[' + k.src.split('/').pop() + ']')).join('');

  it('ตัด emoji หน้าชื่อออก ใส่รูปแทน · เรียกซ้ำไม่ใส่ซ้อน', () => {
    const d = fakeDoc('roster', [['schedule', '📅 ตารางกะ'], ['holidays', '🏖️ วันหยุด'], ['kpi', '📊 KPI'], ['x', '❓ ไม่มีในรายการ']]);
    expect(A.tabIcons(d)).toBe(3);
    expect(d.btns.map(label)).toEqual(['[ic-roster.webp]ตารางกะ', '[tab-holiday.webp]วันหยุด', '[tab-kpi.webp]KPI', '❓ ไม่มีในรายการ']);
    expect(d.btns[0].kids[0].className).toBe('ta-tab');
    expect(d.btns[0].kids[0].alt).toBe('');
    expect(A.tabIcons(d)).toBe(0);
  });

  it('ชื่อแท็บที่ขึ้นด้วยตัวเลข / สัญลักษณ์ลูกศร ตัดถูกที่', () => {
    const d = fakeDoc('skill', [['week', '📅 7 วันข้างหน้า'], ['setup', '⚙ ตั้งค่า']]);
    const s = fakeDoc('store', [['move', '⇄ เบิก / รับ']]);
    A.tabIcons(d); A.tabIcons(s);
    expect(d.btns.map(label)).toEqual(['[tab-week.webp]7 วันข้างหน้า', '[ic-setup.webp]ตั้งค่า']);
    expect(label(s.btns[0])).toBe('[tab-move.webp]เบิก / รับ');
  });

  it('รูปโหลดไม่ขึ้น = คืน emoji เดิม · หน้าที่ไม่รู้จัก / ไม่มี DOM = ไม่ทำอะไร', () => {
    const d = fakeDoc('fuel', [['over', '📅 ภาพรวม']]);
    A.tabIcons(d);
    d.btns[0].kids[0].onerror();
    expect(label(d.btns[0])).toBe('📅 ภาพรวม');
    expect(A.tabIcons(d)).toBe(0);   // รูปพังแล้วไม่ลองซ้ำ
    expect(A.tabIcons(fakeDoc('other', [['over', '📅 ภาพรวม']]))).toBe(0);
    expect(A.tabIcons({})).toBe(0);
  });
});

describe('ไอคอนปุ่ม (BTNS) — emoji ตัวแรกของปุ่ม → รูป', () => {
  it('ทุกรูปใน BTNS อยู่ใน NAMES และมีไฟล์จริง · เครื่องหมาย / รูปน้องกล่องทั้งตัว ไม่อยู่ในรายการ', () => {
    expect(Object.keys(A.BTNS).length).toBeGreaterThan(35);
    for (const [e, n] of Object.entries(A.BTNS)) {
      expect(Array.from(e), `คีย์ ${e} ต้องเป็น emoji ตัวเดียว`).toHaveLength(1);
      expect(A.NAMES).toContain(n);
      expect(has(n), `ไม่มีไฟล์ team/art/${n}.webp`).toBe(true);
    }
    for (const e of ['✕', '✓', '⬇', '⬆', '✎', '✏', '🎉', '🔢', '🔒']) expect(A.BTNS[e]).toBeUndefined();
  });

  it('ทุกหน้าที่มีปุ่ม emoji ในรายการโหลด team-art.js', () => {
    for (const f of ['team/index.html', 'team/roster/index.html', 'team/shiftlog/index.html', 'team/store/index.html', 'team/skill/index.html', 'team/fuel/index.html', 'team/remind/index.html']) {
      expect(read(f), f).toMatch(/<script src="(\.\.\/)?team-art\.js"><\/script>/);
    }
  });

  // DOM จำลอง: ปุ่มมีข้อความเป็นลูกตัวแรก (บางปุ่มมีลูกต่อ)
  const text = (v) => ({ nodeType: 3, nodeValue: v });
  function btn(label, cls = '', more = []) {
    const b = { kids: [text(label), ...more], classList: { contains: (c) => cls.split(' ').includes(c) } };
    b.kids.forEach((k) => { k.parentNode = b; });
    b.querySelector = (q) => (q === '.ta-btn' ? b.kids.find((k) => k.className === 'ta-btn') || null : null);
    b.insertBefore = (n, ref) => { n.parentNode = b; b.kids.splice(b.kids.indexOf(ref), 0, n); };
    b.removeChild = (n) => { b.kids.splice(b.kids.indexOf(n), 1); };
    Object.defineProperty(b, 'firstChild', { get: () => b.kids[0] });
    b.kids.forEach((k, i) => Object.defineProperty(k, 'nextSibling', { get: () => b.kids[b.kids.indexOf(k) + 1] || null, configurable: true }));
    return b;
  }
  function root(btns) {
    const d = { createElement: () => ({}), createTextNode: text };
    return { btns, ownerDocument: d, querySelectorAll: (q) => (q === 'button, a' ? btns : []) };
  }
  const label = (b) => b.kids.map((k) => (k.nodeType === 3 ? k.nodeValue : k.className === 'ta-btn' ? '[' + k.src.split('/').pop() + ']' : '<el>')).join('');

  it('emoji ในรายการ → รูป + เว้นวรรค · emoji มีตัวแปร (FE0F) ก็จับได้ · เรียกซ้ำไม่ซ้อน', () => {
    const r = root([btn('📷 รูปส่ง LINE'), btn('🛡️ จุดสั่ง'), btn('🖨 พิมพ์ A4'), btn('🏁 งานเสร็จ · 📦 ออเดอร์')]);
    expect(A.btnIcons(r)).toBe(4);
    expect(r.btns.map(label)).toEqual(['[btn-camera.webp] รูปส่ง LINE', '[btn-shield.webp] จุดสั่ง', '[tab-print.webp] พิมพ์ A4', '[btn-finish.webp] งานเสร็จ · 📦 ออเดอร์']);
    expect(r.btns[0].kids[0].alt).toBe('');
    expect(A.btnIcons(r)).toBe(0);
  });

  it('ข้าม: เครื่องหมาย ✕ ✓ · emoji นอกรายการ · ปุ่มที่มีแต่ emoji · แท็บ (.mod-tab) · ไม่มี emoji', () => {
    const r = root([btn('✕ ยกเลิก'), btn('✓ ตรวจแล้ว'), btn('🎉 วันโปร'), btn('📍'), btn('📍 ', '', [{ nodeType: 1 }]), btn('📅 ตารางกะ', 'mod-tab'), btn('บันทึก')]);
    expect(A.btnIcons(r)).toBe(1);   // '📍 ' + ลูกอีกตัว (มีอย่างอื่นในปุ่ม) ใส่รูปได้
    expect(r.btns.map(label)).toEqual(['✕ ยกเลิก', '✓ ตรวจแล้ว', '🎉 วันโปร', '📍', '[btn-location.webp] <el>', '📅 ตารางกะ', 'บันทึก']);
  });

  it('รูปโหลดไม่ขึ้น = คืน emoji เดิม แล้วไม่ลองซ้ำ (หน้าวาดปุ่มใหม่ก็ไม่วนโหลดรูปพัง) · ไม่มี DOM = ไม่ทำอะไร', () => {
    const r = root([btn('🔔 เปิดรับเตือน')]);
    A.btnIcons(r);
    r.btns[0].kids[0].onerror();
    expect(label(r.btns[0])).toBe('🔔 เปิดรับเตือน');
    expect(r.btns[0].kids).toHaveLength(1);
    expect(A.btnIcons(r)).toBe(0);
    expect(A.btnIcons(root([btn('🔔 ลองส่งหาตัวเอง')]))).toBe(0);
    expect(A.btnIcons({})).toBe(0);
  });
});

describe('ปีใหม่ (SEASON) — 25 ธ.ค. – 5 ม.ค. ใช้รูปชุดปีใหม่เอง', () => {
  const day = (m, d) => new Date(2026, m - 1, d, 9, 0);
  it('ช่วงปีใหม่: 25 ธ.ค. ถึง 5 ม.ค. (รวมทั้งสองวัน)', () => {
    expect(A.newYear(day(12, 24))).toBe(false);
    expect(A.newYear(day(12, 25))).toBe(true);
    expect(A.newYear(day(12, 31))).toBe(true);
    expect(A.newYear(day(1, 1))).toBe(true);
    expect(A.newYear(day(1, 5))).toBe(true);
    expect(A.newYear(day(1, 6))).toBe(false);
    expect(A.newYear(day(7, 1))).toBe(false);
  });
  it('ทุกรูปในรายการมีรูปปีใหม่ (<ชื่อ>-ny) อยู่ใน NAMES และมีไฟล์จริง', () => {
    expect(A.SEASON).toEqual(['login-morning', 'login-evening', 'login-night', 'line-week', 'line-month', 'mascot-hello']);
    for (const n of A.SEASON) {
      expect(A.NAMES).toContain(n + '-ny');
      expect(has(n + '-ny'), `ไม่มีไฟล์ team/art/${n}-ny.webp`).toBe(true);
    }
  });
  it('เทศกาลอื่น: สงกรานต์ 10–16 เม.ย. ทุกปี · ตรุษจีน / ลอยกระทง 3 วันก่อนถึง 1 วันหลัง · ปีที่ไม่มีในตาราง = วันปกติ', () => {
    const at = (y, m, d) => A.season(new Date(y, m - 1, d, 23, 50));
    expect([at(2027, 4, 9), at(2027, 4, 10), at(2027, 4, 16), at(2027, 4, 17)]).toEqual(['', 'songkran', 'songkran', '']);
    expect([at(2027, 2, 2), at(2027, 2, 3), at(2027, 2, 6), at(2027, 2, 7), at(2027, 2, 8)]).toEqual(['', 'cny', 'cny', 'cny', '']);
    // 2027 บางปฏิทินว่า 13 บางปฏิทินว่า 14 พ.ย. — ขึ้นทั้งสองวัน
    expect([at(2027, 11, 9), at(2027, 11, 10), at(2027, 11, 13), at(2027, 11, 14), at(2027, 11, 15)]).toEqual(['', 'loy', 'loy', 'loy', '']);
    expect([at(2028, 1, 5), at(2028, 1, 22), at(2028, 1, 23), at(2028, 1, 27)]).toEqual(['ny', '', 'cny', 'cny']);
    expect(at(2050, 11, 13)).toBe('');
    expect(at(2027, 7, 1)).toBe('');
    // วันที่ในตารางอยู่ในช่วงที่เป็นไปได้ และไม่ชนช่วงปีใหม่
    A.MOVING.cny.forEach((d) => expect(d.slice(5) >= '01-21' && d.slice(5) <= '02-20', d).toBe(true));
    A.MOVING.loy.forEach((d) => expect(d.slice(5) >= '10-28' && d.slice(5) <= '11-30', d).toBe(true));
  });
  it('ทุกเทศกาลมีรูปครบทุกใบ + คลิปต้อนรับ', () => {
    expect(A.SEASONS).toEqual(['ny', 'cny', 'songkran', 'loy']);
    for (const k of A.SEASONS) {
      for (const n of A.SEASON) { expect(A.NAMES).toContain(`${n}-${k}`); expect(has(`${n}-${k}`), `ไม่มี ${n}-${k}.webp`).toBe(true); }
      expect(has('intro-' + k), `ไม่มี intro-${k}.webp`).toBe(true);
    }
    expect(A.url('login-night', new Date(2027, 10, 13, 20))).toBe('https://x.test/team/art/login-night-loy.webp');
    const im = { tagName: 'IMG', getAttribute: () => 'art/mascot-hello.webp', src: 'art/mascot-hello.webp', onerror: null };
    expect(A.seasonImgs({ querySelectorAll: () => [im] }, new Date(2027, 3, 13))).toBe(1);
    expect(im.src).toBe('art/mascot-hello-songkran.webp');
  });
  it('น้องกล่องของฉัน: ทักทาย = avatar เอง · ฉลอง / นอน = av-xx-<ท่า> มีไฟล์ครบ 16 แบบ · ไม่เลือก / ค่าแปลก = น้องกล่องเดิม', () => {
    for (let i = 1; i <= 16; i++) {
      const a = 'av-' + String(i).padStart(2, '0');
      expect(A.mine(a, 'hello')).toBe(a);
      for (const p of ['hello', 'party', 'sleep']) expect(has(A.mine(a, p)), `ไม่มี ${A.mine(a, p)}.webp`).toBe(true);
    }
    for (const bad of ['', undefined, null, 'av-17', 'av-00', 'av-1', '../x', 4]) {
      expect(['hello', 'party', 'sleep'].map((p) => A.mine(bad, p))).toEqual(['mascot-hello', 'mood-party', 'mood-sleep']);
    }
    expect(A.mine('av-04', 'dance')).toBe('');
    expect(A.mineImg('av-04', 'party')).toContain('art/av-04-party.webp');
    expect(A.mineImg('av-04', 'party')).toContain('https://x.test/team/art/mood-party.webp');   // โหลดไม่ขึ้น = รูปเดิม
    expect(A.mineImg('', 'sleep')).toBe(A.img('mood-sleep', ''));                                                          // ยังไม่เลือก = เหมือนก่อนหน้านี้ทุกตัวอักษร
  });
  it('mascot(): รูปทักทายเปลี่ยนตาม avatar แม้ช่วงเทศกาล · เลิกเลือกกลับเป็นรูปเดือน / เทศกาล · รูปไม่ขึ้นกลับน้องกล่องเดิม · ซ้ำไม่แตะ', () => {
    const mk = (at) => {
      const im = {
        tagName: 'IMG', attrs: { ...at }, onerror: 'inline', classList: { remove() {} }, querySelectorAll: () => [],
        getAttribute(k) { return k in im.attrs ? im.attrs[k] : null; }, hasAttribute: (k) => k in im.attrs, setAttribute(k, v) { im.attrs[k] = v; },
        get src() { return im.attrs.src; }, set src(v) { im.attrs.src = v; }, cloneNode: () => mk(im.attrs),
      };
      return im;
    };
    const box = { im: null, put(n) { n.parentNode = box; box.im = n; return n; }, replaceChild(n, o) { expect(o).toBe(box.im); box.put(n); } };
    const first = box.put(mk({ src: 'art/mascot-hello.webp', 'data-month': '' }));
    const ny = day(12, 28);
    expect(A.mascot(first, '', ny)).toBe(first);                    // ยังไม่เลือก = ไม่แตะ
    const mine = A.mascot(first, 'av-04', ny);
    expect(box.im).toBe(mine);
    expect(mine.src).toBe('https://x.test/team/art/av-04.webp');
    expect(A.mascot(mine, 'av-04', ny)).toBe(mine);                 // วาดหน้าใหม่ทุกนาที ไม่กะพริบ
    const back = A.mascot(mine, '', ny);
    expect(back.src).toBe('https://x.test/team/art/mascot-hello-ny.webp');
    const bad = A.mascot(back, 'av-16', day(6, 1));
    bad.onerror();
    expect(bad.src).toBe('https://x.test/team/art/mascot-hello-m06.webp');
    expect(bad.onerror).toBe('inline');
    expect(A.mascot(null, 'av-01')).toBe(null);
  });
  it('หน้าวันนี้ใช้น้องกล่องของฉันครบ 3 ท่า · เลือกรูปใหม่แล้ววาดหน้าใหม่ทันที', () => {
    const h = read('team/index.html');
    expect(h).toContain("TeamArt.mascot(document.querySelector('.td-mascot'), myAv())");
    expect(h.match(/TeamArt\.mineImg\(myAv\(\), 'party'\)/g)).toHaveLength(2);
    expect(h).toContain("TeamArt.mineImg(myAv(), 'sleep')");
    expect(h).not.toMatch(/TeamArt\.img\('mood-(party|sleep)'/);
  });
  it('url(): ช่วงปีใหม่ให้รูปปีใหม่ · นอกช่วง / รูปที่ไม่อยู่ในรายการ = รูปเดิม', () => {
    expect(A.url('line-week', day(12, 28))).toBe('https://x.test/team/art/line-week-ny.webp');
    expect(A.url('line-week', day(2, 1))).toBe('https://x.test/team/art/line-week.webp');
    expect(A.url('ic-roster', day(12, 28))).toBe('https://x.test/team/art/ic-roster.webp');
    expect(A.seasonal('mascot-hello', day(1, 3))).toBe('mascot-hello-ny');
  });
  it('seasonImgs(): <img> รูปเดิมในหน้า → รูปปีใหม่ · โหลดไม่ขึ้นกลับรูปเดิม แล้ว onerror เดิมทำงานต่อ · นอกช่วงไม่แตะ', () => {
    const mk = (src) => { const im = { tagName: 'IMG', getAttribute: () => src, src, onerror: null }; return im; };
    const old = () => 'old';
    const a = mk('art/mascot-hello.webp'), b = mk('../art/ic-roster.webp'), c = mk('https://x.test/team/art/login-night.webp');
    a.onerror = old;
    const root = { querySelectorAll: () => [a, b, c] };
    expect(A.seasonImgs(root, day(6, 1))).toBe(0);
    expect(a.src).toBe('art/mascot-hello.webp');
    expect(A.seasonImgs(root, day(12, 31))).toBe(2);
    expect(a.src).toBe('art/mascot-hello-ny.webp');
    expect(c.src).toBe('https://x.test/team/art/login-night-ny.webp');
    expect(b.src).toBe('../art/ic-roster.webp');
    a.onerror();
    expect(a.src).toBe('art/mascot-hello.webp');
    expect(a.onerror).toBe(old);
    expect(A.seasonImgs(root, day(12, 31))).toBe(0);   // ทำแล้วไม่ทำซ้ำ
  });
  it('หน้าเข้าสู่ระบบ: ฉากตามเวลาผ่าน TeamArt.url (ช่วงปีใหม่ได้ฉากปีใหม่) · ฉากปีใหม่ไม่ขึ้นกลับฉากเดิม', () => {
    const s = read('team/index.html');
    expect(s).toContain("src = window.TeamArt ? TeamArt.url('login-' + sc, t) : plain");
    expect(s).toContain("img.onerror = function () { if (img.getAttribute('src') !== plain) img.src = plain; else img.classList.add('img-gone'); };");
  });
});

describe('ภาพประจำเดือน (mascot-hello / line-month)', () => {
  const at = (y, m, d) => new Date(y, m - 1, d, 12);
  it('วันปกติ = รูปของเดือนนั้น · ช่วงเทศกาลใช้ชุดเทศกาลก่อน · รูปอื่นในชุดเทศกาลไม่มีรายเดือน', () => {
    expect(A.MONTHLY).toEqual(['mascot-hello', 'line-month']);
    expect(A.seasonal('mascot-hello', at(2027, 6, 15))).toBe('mascot-hello-m06');
    expect(A.url('line-month', at(2027, 12, 24))).toBe('https://x.test/team/art/line-month-m12.webp');
    expect(A.seasonal('line-month', at(2027, 12, 25))).toBe('line-month-ny');
    expect(A.seasonal('mascot-hello', at(2027, 1, 5))).toBe('mascot-hello-ny');
    expect(A.seasonal('mascot-hello', at(2027, 1, 6))).toBe('mascot-hello-m01');
    expect(A.seasonal('mascot-hello', at(2027, 4, 13))).toBe('mascot-hello-songkran');
    expect(A.seasonal('line-week', at(2027, 6, 15))).toBe('line-week');
    expect(A.seasonal('login-night', at(2027, 6, 15))).toBe('login-night');
  });
  it('ครบ 12 เดือนทั้งสองรูป อยู่ใน NAMES และมีไฟล์จริง · แถบหัวกว้างเท่ารูปเดิม ไฟล์เล็ก', () => {
    for (const n of A.MONTHLY) for (let m = 1; m <= 12; m++) {
      const f = `${n}-m${String(m).padStart(2, '0')}`;
      expect(A.seasonal(n, at(2027, m, 20)), f).toBe(f);
      expect(A.NAMES).toContain(f);
      expect(has(f), `ไม่มี ${f}.webp`).toBe(true);
    }
  });
  it('seasonImgs(): เปลี่ยนตามเดือนเฉพาะ <img data-month> · รูปประจำตัวเล็กคงหน้าเดิม · รูปไม่ขึ้นกลับรูปเดิม', () => {
    const mk = (month) => ({ tagName: 'IMG', src: 'art/mascot-hello.webp', onerror: null, getAttribute: () => 'art/mascot-hello.webp', hasAttribute: (k) => month && k === 'data-month' });
    const a = mk(true), b = mk(false);
    expect(A.seasonImgs({ querySelectorAll: () => [a, b] }, at(2027, 7, 1))).toBe(1);
    expect(a.src).toBe('art/mascot-hello-m07.webp');
    expect(b.src).toBe('art/mascot-hello.webp');
    a.onerror();
    expect(a.src).toBe('art/mascot-hello.webp');
    const c = mk(true);
    A.seasonImgs({ querySelectorAll: () => [c] }, at(2027, 12, 31));
    expect(c.src).toBe('art/mascot-hello-ny.webp');
    expect(read('team/index.html')).toContain('<img class="td-mascot" data-month src="art/mascot-hello.webp"');
  });
});

describe('รูปบนปุ่มเลือก (pickImg) + งานหัวหน้า (taskImg)', () => {
  const lib = (f) => { const g = {}; g.window = g; g.globalThis = g; new Function('window', 'globalThis', read(f))(g, g); return g; };
  it('ตัวเลือกในสมุดกะมีรูปครบทุกข้อ ยกเว้น อื่น ๆ / ไม่รู้', () => {
    const L = Object.values(lib('team/shiftlog/shiftlog.js')).find((x) => x && x.REASONS);
    const none = (k, list) => list.filter((x) => !A.pickArt(k, x.id)).map((x) => x.id);
    expect(none('rs', L.REASONS)).toEqual(['other']);
    expect(none('et', L.ERR_TYPES)).toEqual(['other']);
    expect(none('ew', L.ERR_WHERE)).toEqual(['unknown']);
    // ทุกรหัสในรายการรูปมีตัวเลือกจริง (ไม่มีรูปค้างของข้อที่เลิกใช้)
    expect(A.PICK.rs.filter((id) => !L.REASONS.some((r) => r.id === id))).toEqual([]);
    expect(A.PICK.et.filter((id) => !L.ERR_TYPES.some((r) => r.id === id))).toEqual([]);
    expect(A.PICK.ew.filter((id) => !L.ERR_WHERE.some((r) => r.id === id))).toEqual([]);
  });
  it('pickImg(): <img> ลบตัวเองถ้าโหลดไม่ขึ้น · ชนิด / รหัสที่ไม่รู้จัก = ว่าง', () => {
    expect(A.pickImg('rs', 'at_in')).toBe('<img class="ta-pick" src="https://x.test/team/art/rs-at-in.webp" alt="" decoding="async" onerror="this.remove()">');
    expect(A.pickArt('lv', 'SL')).toBe('lv-sl');
    expect(A.pickImg('rs', 'other')).toBe('');
    expect(A.pickImg('zz', 'out')).toBe('');
  });
  it('งานหัวหน้าทุกงานตั้งต้นมีรูป · หัวหน้าเปลี่ยน emoji / งานที่เพิ่มเอง = ใช้ emoji ของหัวหน้า (escape แล้ว)', () => {
    const TK = Object.values(lib('team/team-tasks.js')).find((x) => x && x.DEFAULTS);
    expect(TK.DEFAULTS.map((t) => A.taskArt(t))).toEqual(TK.DEFAULTS.map((t) => 'tk-' + t.id));
    expect(Object.keys(A.TASKS).sort()).toEqual(TK.DEFAULTS.map((t) => t.id).sort());
    expect(A.taskImg({ id: 'ship', icon: '📦' })).toContain("onerror=\"this.replaceWith('📦')\"");
    expect(A.taskImg({ id: 'ship', icon: '🚚' })).toBe('🚚');
    expect(A.taskImg({ id: 'u1', icon: '<b>' })).toBe('&lt;b&gt;');
    expect(A.taskImg({ id: 'constructor', icon: '' })).toBe('');
  });
  it('หน้าที่ใช้: สมุดกะ (ติดเพราะ / ผิดแบบไหน / เกิดตอน) · หน้าวันนี้ · ช่องสรุปการลา', () => {
    const s = read('team/shiftlog/index.html'), r = read('team/roster/index.html'), h = read('team/index.html');
    expect(s).toContain("pickImg('rs',r.id)+esc(r.label)");
    expect(s).toContain("errChips('er-type',L.ERR_TYPES,'er','et');");
    expect(s).toContain("errChips('er-where',L.ERR_WHERE,'er','ew');");
    expect(r).toContain("TeamArt.pickImg('lv',ic)");
    expect(h.split('tkIco(').length - 1).toBe(4);   // ฟังก์ชัน + แถบวัน + ตาราง + กล่องหน้าวันนี้
    expect(h.indexOf('<script src="team-art.js">')).toBeLessThan(h.indexOf('<script src="team-quick.js">'));
  });
});

describe('คลังของใช้ — รูปตามชนิดของ (itemArt)', () => {
  it('ของใช้ในคลังจริง: ดูคำในชื่อ / หมวด', () => {
    expect(A.itemArt('ถุงกลาง ขนาด 45x60', 'ถุง')).toBe('item-bag');
    expect(A.itemArt('AIR BUBBLE เล็ก', 'อุปกรณ์')).toBe('item-bubble');
    expect(A.itemArt('OPP Tape เทปใส แกน3นิ้ว', 'อุปกรณ์')).toBe('item-tape');
    expect(A.itemArt('STRECTH FILM สีดำ', 'อุปกรณ์')).toBe('item-film');
    expect(A.itemArt('สติกเกอร์ Label', 'อุปกรณ์')).toBe('item-label');
    expect(A.itemArt('สายรัด', 'อุปกรณ์')).toBe('item-strap');
    expect(A.itemArt('Drems Town L-1', 'บรรจุภัณฑ์')).toBe('btn-box');
    expect(A.itemArt('ไม้กวาด', 'ทำความสะอาด')).toBe('');
  });
  it('อุปกรณ์: ดูรหัสชนิดก่อนชื่อ · ชนิดที่ไม่มีรูป (แท็บเล็ต วิทยุ รถเข็น) = ไม่มีรูป', () => {
    expect(A.itemArt('กล้อง CCTV-Station1', 'CAM')).toBe('eq-cctv');
    expect(A.itemArt('คอมพิวเตอร์-เครื่องกลาง', 'COM')).toBe('eq-pc');
    expect(A.itemArt('จอมอนิเตอร์-Station1', 'MON')).toBe('eq-monitor');
    expect(A.itemArt('เครื่อง PDA-1', 'PDA')).toBe('eq-pda');
    expect(A.itemArt('เครื่องพิมพ์-1', 'PRT')).toBe('tab-print');
    expect(A.itemArt('เครื่องสแกนบาร์โค้ด-Station1', 'SCN')).toBe('eq-scanner');
    expect(A.itemArt('วิทยุ 1', 'RAD')).toBe('');
    expect(A.itemArt('รถเข็น 2', 'CRT')).toBe('');
  });
  it('ทุกรูปที่ itemArt ให้ได้อยู่ใน NAMES · <img> ลบตัวเองถ้าโหลดไม่ขึ้น · ไม่มีรูป = ว่าง', () => {
    const src = read('team/team-art.js');
    for (const m of src.matchAll(/'((?:item|eq)-[a-z]+)'/g)) { expect(A.NAMES).toContain(m[1]); expect(has(m[1])).toBe(true); }
    expect(A.itemImg('สายรัด', 'อุปกรณ์', 'lg')).toBe('<img class="ta-item lg" src="https://x.test/team/art/item-strap.webp" alt="" decoding="async" onerror="this.remove()">');
    expect(A.itemImg('ไม้กวาด', '')).toBe('');
  });
  it('หน้าคลังของใช้: รูปข้างชื่อในตารางคลัง รายการเบิกบนมือถือ และตารางอุปกรณ์ · ไม่มี TeamArt = ไม่มีรูป', () => {
    const s = read('team/store/index.html');
    expect(s).toContain("function pic(name, kind, cls) { return window.TeamArt && TeamArt.itemImg ? TeamArt.itemImg(name, kind, cls) : ''; }");
    expect(s).toContain("'<tr><td>' + pic(i.name, i.cat) + '<span class=\"nm\">'");
    expect(s).toContain("pic(i.name, i.cat, 'lg') + '<div class=\"mm-nm\">");
    expect(s.split('pic(e.name, e.type)').length - 1).toBe(2);
  });
});

describe('พาสปอร์ตทักษะ — แสตมป์ทักษะ / รูปของรางวัล', () => {
  it('ทักษะ + ของรางวัลที่หัวหน้าตกลงไว้ (skill.js DEFAULTS) มีรูปครบทุก id · id ที่เพิ่มเอง = ไม่มีรูป', () => {
    const ids = [...read('team/skill/skill.js').matchAll(/\{ id: '(\w+)', name: /g)].map((m) => m[1]);
    expect(ids.length).toBe(11);
    for (const id of ids) {
      const a = A.skillArt(id) || A.rewardArt(id);
      expect(a, id).not.toBe('');
      expect(A.NAMES).toContain(a);
      expect(has(a), a).toBe(true);
    }
    expect(A.skillArt('forklift')).toBe('');
    expect(A.rewardArt('movie')).toBe('');
  });
  it('หน้าหัวหน้าและหน้าพนักงาน: แสตมป์ถึงระดับทำเองได้ (GOOD) สีเต็ม ยังไม่ถึงสีเทา · ไม่มีรูปใช้วงกลมเลขเดิม', () => {
    for (const p of ['team/skill/index.html', 'team/skill/view.html']) {
      const s = read(p);
      expect(s).toContain("(v >= K.GOOD ? ' got' : '')");
      expect(s).toContain("if (!a) return '<span class=\"dot l' + v + '\"");
      expect(s).toContain('onerror="this.remove()"');
      expect(s).toMatch(/\.sp\.got img\{filter:none;opacity:1\}/);
    }
    expect(read('team/skill/view.html')).toMatch(/<script src="skill\.js"><\/script>\s*<script src="\.\.\/team-art\.js"><\/script>/);
  });
});
