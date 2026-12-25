/**
 * public/team/team-tabs.js — แท็บบนมือถือ: 3 ตัวที่ใช้บ่อย + อื่นๆ · ปุ่ม ⋯ ของหัวเพจ · หัวเพจแถวเดียว / ปุ่มใหญ่พอให้นิ้วกด (team-ui.js)
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public/team', f), 'utf8');
const src = read('team-tabs.js'), ui = read('team-ui.js');
const ROOMS = ['roster', 'shiftlog', 'store', 'skill', 'fuel'];
const page = Object.fromEntries(ROOMS.map((r) => [r, read(r + '/index.html')]));
/** แท็บในหน้า → [{id, more}] ตามลำดับ */
const tabsOf = (h) => [...h.matchAll(/<button type="button"( data-more)? class="mod-tab(?: active)?" data-page="(\w+)"/g)].map((m) => ({ id: m[2], more: !!m[1] }));

/** หน้าเว็บจำลองเท่าที่ไฟล์นี้ใช้ */
function load(tabs) {
  const mkEl = (tag, o = {}) => {
    const cl = new Set((o.className || '').split(' ').filter(Boolean)), attrs = { ...(o.attrs || {}) };
    const e = { tag, hidden: false, style: { display: '' }, children: [], html: '', textContent: o.text || '', clicked: 0, on: {}, ...o,
      getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, hasAttribute: (k) => k in attrs,
      appendChild(c) { this.children.push(c); return c; }, addEventListener(k, f) { this.on[k] = f; }, click() { this.clicked++; },
      querySelector: (q) => (q === 'img' ? o.img || null : null),
      classList: { contains: (c) => cl.has(c), add: (c) => cl.add(c), toggle: (c, v) => { if (v ?? !cl.has(c)) cl.add(c); else cl.delete(c); } } };
    Object.defineProperty(e, 'className', { get: () => [...cl].join(' '), set: (v) => { cl.clear(); v.split(' ').forEach((c) => cl.add(c)); } });
    Object.defineProperty(e, 'innerHTML', { get: () => e.html, set: (v) => { e.html = v; e.textContent = v.replace(/<[^>]*>/g, ''); } });
    return e;
  };
  const T = tabs.map((t) => mkEl('button', { text: t.text, className: 'mod-tab' + (t.on ? ' active' : ''), img: t.img ? { getAttribute: () => t.img } : null,
    attrs: { 'data-page': t.id, ...(t.more ? { 'data-more': '' } : {}), ...(t.aria ? { 'aria-label': t.aria } : {}) } }));
  tabs.forEach((t, i) => { if (t.off) T[i].hidden = true; if (t.none) T[i].style.display = 'none'; });
  const nav = mkEl('nav'), body = mkEl('body'), head = { querySelector: () => ({ textContent: ' คลังของใช้ ' }) };
  nav.querySelectorAll = () => T; nav.closest = () => head;
  let watch;
  const win = { MutationObserver: class { constructor(f) { watch = f; } observe() {} },
    document: { readyState: 'complete', body, head: mkEl('head'), addEventListener() {}, querySelectorAll: () => [nav],
      createElement: (t) => mkEl(t, t === 'dialog' ? { open: false, showModal() { this.open = true; }, close() { this.open = false; } } : {}) } };
  new Function('window', src)(win);
  return { win, nav, T, more: nav.children[0], dlg: () => body.children[0], poke: () => watch(), mkEl };
}
const STORE = [{ id: 'stock', text: '📦 สต๊อก', on: true }, { id: 'move', text: '⇄ เบิก / รับ' }, { id: 'eq', text: '🔧 อุปกรณ์', more: true, img: 'art/tab-tools.webp' },
  { id: 'order', text: '🛒 สั่งซื้อ' }, { id: 'log', text: '🕘 ประวัติ', more: true }, { id: 'month', text: '📊 สรุปเดือน', more: true }];

describe('แท็บไหนพับ', () => {
  it('ทุกห้อง: เห็น 3 ตัว + อื่นๆ — แท็บแรก (หน้าที่เปิดมาเจอ) ไม่ถูกพับ', () => {
    const show = Object.fromEntries(ROOMS.map((r) => [r, tabsOf(page[r]).filter((t) => !t.more).map((t) => t.id)]));
    expect(show).toEqual({ roster: ['schedule', 'employees', 'leave'], shiftlog: ['log', 'day', 'err'], store: ['stock', 'move', 'order'], skill: ['grid', 'log', 'reward'], fuel: ['over', 'list', 'doc'] });
    for (const r of ROOMS) {
      expect(tabsOf(page[r])[0].more, r).toBe(false);
      expect(page[r], r).toContain('<script src="../team-tabs.js"></script>');
    }
  });
  it('หัวหน้าในคลัง 6 แท็บ — ปุ่มอื่นๆ ขึ้น · เปิดประวัติอยู่ ปุ่มขึ้นชื่อประวัติ (ไม่มี emoji) และเป็นสีของแท็บที่เปิด', () => {
    const p = load(STORE);
    expect([p.nav.classList.contains('mt-fold'), p.more.hidden, p.more.textContent, p.more.classList.contains('on')]).toEqual([true, false, 'อื่นๆ', false]);
    p.T[0].classList.toggle('active', false); p.T[4].classList.toggle('active', true); p.poke();
    expect([p.more.textContent, p.more.classList.contains('on'), p.more.getAttribute('aria-label')]).toEqual(['ประวัติ', true, 'ประวัติ — เปลี่ยนไปหน้าอื่น']);
  });
  it('พนักงานเห็นไม่เกิน 4 แท็บ (ซ่อนด้วย hidden หรือ display:none) — โชว์ครบ ไม่มีปุ่มอื่นๆ', () => {
    const p = load(STORE.map((t) => ({ ...t, none: t.id === 'stock' || t.id === 'month' })));
    expect([p.nav.classList.contains('mt-fold'), p.more.hidden]).toEqual([false, true]);
    // สิทธิ์มาทีหลัง (โหลดเสร็จแล้วซ่อน / โชว์) — ตัวเฝ้าคิดใหม่เอง
    p.T.forEach((b) => { b.style.display = ''; }); p.poke();
    expect([p.nav.classList.contains('mt-fold'), p.more.hidden]).toEqual([true, false]);
    p.T[4].hidden = p.T[5].hidden = true; p.poke();
    expect(p.nav.classList.contains('mt-fold')).toBe(false);
  });
});

describe('แผ่นอื่นๆ', () => {
  it('มีเฉพาะแท็บที่พับและคนนี้เห็น · มีรูป · แท็บที่เปิดอยู่ถูกทำเครื่องหมาย · กดช่อง = กดแท็บตัวจริง แล้วปิดแผ่น', () => {
    const p = load(STORE.map((t) => ({ ...t, on: t.id === 'log' })).map((t) => (t.id === 'month' ? { ...t } : t)));
    p.more.on.click();
    const d = p.dlg();
    expect(d.open).toBe(true);
    expect(d.getAttribute('aria-label')).toBe('คลังของใช้ · อื่นๆ');
    expect([...d.innerHTML.matchAll(/<span>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(['อุปกรณ์', 'ประวัติ', 'สรุปเดือน']);
    expect(d.innerHTML).toContain('<img src="art/tab-tools.webp" alt=""><span>อุปกรณ์</span>');
    expect(d.innerHTML).toMatch(/data-mt="1" aria-current="page">/);
    expect(d.innerHTML.match(/aria-current/g)).toHaveLength(1);
    const tile = { getAttribute: () => '2' };
    d.on.click({ target: { closest: (q) => (q === '[data-mt]' ? tile : null) } });
    expect([d.open, p.T.map((b) => b.clicked)]).toEqual([false, [0, 0, 0, 0, 0, 1]]);
  });
  it('แตะนอกแผ่น / ✕ = ปิดเฉย ๆ', () => {
    const p = load(STORE);
    p.more.on.click();
    p.dlg().on.click({ target: p.dlg() });
    expect(p.dlg().open).toBe(false);
    p.more.on.click();
    p.dlg().on.click({ target: { closest: (q) => (q === '[data-mt-x]' ? {} : null) } });
    expect([p.dlg().open, p.T.every((b) => b.clicked === 0)]).toEqual([false, true]);
  });
  it('ปุ่ม ⋯: ไม่นับตัวเองกับปุ่มที่ซ่อน · ปุ่มที่มีแต่สัญลักษณ์ใช้ aria-label · ไม่มีรูปใช้สัญลักษณ์เดิม', () => {
    const p = load(STORE), B = (text, o = {}) => p.mkEl('button', { text, ...o });
    const list = [B('⋯', { className: 'mt-dots' }), B('🛒 ร้านแลกแต้ม', { hidden: true }), B('⬇ ส่งออกไฟล์'), B('↻', { attrs: { 'aria-label': 'โหลดใหม่' } }), B('<b>')];
    p.win.TeamTabs.tools({ querySelectorAll: () => list, closest: () => null });
    const h = p.dlg().innerHTML;
    expect([...h.matchAll(/<i aria-hidden="true">([^<]*)<\/i><span>([^<]*)<\/span>/g)].map((m) => [m[1], m[2]])).toEqual([['⬇', 'ส่งออกไฟล์'], ['↻', 'โหลดใหม่'], ['&lt;', 'b&gt;']]);
    expect(p.dlg().className).toContain('mt-list');
  });
  it('ปุ่ม ⋯: หน้าส่งชื่อแผ่นมาเองได้ (คลังของใช้ใช้ปุ่มเดียวทุกแท็บ)', () => {
    const p = load(STORE);
    p.win.TeamTabs.tools({ querySelectorAll: () => [p.mkEl('button', { text: '⬇ Excel' })], closest: () => null }, 'สั่งซื้อ');
    expect(p.dlg().innerHTML).toContain('สั่งซื้อ');
  });
});

describe('จอใหญ่ / พิมพ์ เหมือนเดิม', () => {
  it('ทุกกติกาของมือถืออยู่ใน @media screen 640px · แผ่นไม่ถูกพิมพ์ · ปิดการขยับได้', () => {
    expect(src).toContain("'.mt-more,.mt-dots{display:none}'");
    expect(src).toContain('.mod-subnav.mt-fold .mod-tab[data-more]{display:none}');
    expect(src.indexOf("'@media screen and (max-width:640px){'")).toBeLessThan(src.indexOf('.mod-subnav.mt-fold'));
    expect(src).toContain('@media print{.mt-sheet{display:none!important}}');
    expect(src).toContain('@media (prefers-reduced-motion:reduce){.mt-sheet[open]{animation:none}}');
  });
  it('แท็บที่ซ่อนตามสิทธิ์หายจริงทุกจอ (เติมน้ำมันของพนักงาน)', () => {
    expect(src).toContain('.mod-subnav[hidden],.mod-tab[hidden]{display:none!important}');
  });
  it('หัวเพจแถวเดียว · สถานะผิดพลาดขึ้นเต็มข้อความ · ปุ่มสูงอย่างน้อย 40 ชิป 36', () => {
    const ph = ui.slice(ui.lastIndexOf("'@media screen and (max-width:640px){'"));
    expect(ph).toContain('[class$="-headrow"]{flex-wrap:nowrap;');
    expect(ph).toMatch(/\[class\$="-headrow"\] \.err\{[^}]*white-space:normal/);
    expect(ph).toMatch(/html :is\(\.btn,[^)]*\)\{min-height:40px\}/);
    expect(ph).toMatch(/html :is\(\.chip,[^{]*\{min-height:36px\}/);
    // ทุกห้องตั้งชื่อแถวหัวเพจลงท้าย -headrow ให้กติกานี้จับได้
    for (const f of ['index.html', 'pickup/index.html', 'remind/index.html', 'scan/index.html', ...ROOMS.map((r) => r + '/index.html')]) expect(read(f), f).toMatch(/<div class="mod-head">\s*<div class="\w+-headrow">/);
  });
});
