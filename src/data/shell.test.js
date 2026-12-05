/**
 * public/wms-shell.js — เมนูข้าง: โมดูลที่ซ่อนไว้ และหมวดที่พับเก็บได้
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

let sidebarHTML;
let MODULES;
beforeAll(async () => {
  // wms-shell.js วาดเมนูทันทีที่โหลด — ให้หน้าว่าง ๆ ไว้ก่อน
  vi.useFakeTimers();
  globalThis.document = { querySelectorAll: () => [], addEventListener: () => {} };
  globalThis.window = { addEventListener: () => {} };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  ({ sidebarHTML } = await import('../../public/wms-shell.js'));
  ({ MODULES } = await import('../../public/wms-modules.js'));
  vi.useRealTimers();
});

const mods = (html) => [...html.matchAll(/data-mod="([^"]+)"/g)].map((m) => m[1]);

describe('ไม่มีหน้าเข้าระบบ — เปิดลิงก์แล้วใช้ได้เลย ชื่อ "บันทึกโดย" มาจากหน้าตั้งค่า', () => {
  const pub = join(__dirname, '../../public');
  const pages = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []);

  it('ไม่มีหน้าไหนโหลดหน้าเข้าระบบเดิม และไฟล์ของมันไม่อยู่แล้ว', () => {
    const all = pages(pub);
    expect(all.length).toBeGreaterThan(40);
    for (const p of all) expect(readFileSync(p, 'utf8'), p).not.toMatch(/wms-gate\.(js|css)|wmsGate|WMS_GATE_OFF/);
    expect(readdirSync(pub).filter((f) => f.startsWith('wms-gate'))).toEqual([]);
  });

  it('หน้าที่บันทึกชื่อคนทำ ใช้ชื่อในหน้าตั้งค่า ไม่อ่านชื่อจากหน้าเข้าระบบ (wms:session) แล้ว', () => {
    for (const f of ['wms-shared.js', 'wms-tx.js', 'cut-check/index.html', 'mfg/index.html', 'stocktake/index.html']) {
      const s = readFileSync(join(pub, f), 'utf8');
      expect(s, f).not.toContain("getItem('wms:session')");
      expect(s, f).toContain('WmsSettings.me()');
    }
  });

  it('ล่างเมนูเป็นชื่อในหน้าตั้งค่า กดแล้วไปแก้ · ยังไม่ตั้งก็ชวนให้ตั้ง · ไม่มีปุ่มออกจากระบบ', () => {
    const names = { 'wms:me': 'ก้อง <b>' };
    globalThis.localStorage = { getItem: (k) => names[k] ?? null, setItem: () => {} };
    try {
      const html = sidebarHTML('stock', '../');
      expect(html).toContain('<a class="sysbar-user-name" href="../settings/"');
      expect(html).toContain('👤 ก้อง &lt;b&gt;');
      expect(html).not.toMatch(/sysbar-signout|data-wms-signout|ออกจากระบบ/);
      delete names['wms:me'];
      expect(sidebarHTML('stock', '../')).toContain('<a class="sysbar-user-name none" href="../settings/"');
      expect(sidebarHTML('stock', '../')).toContain('ยังไม่ได้ตั้งชื่อ');
    } finally {
      globalThis.localStorage = { getItem: () => null, setItem: () => {} };
    }
  });

  it('หน้าตั้งค่า: ไม่มีการ์ดผู้ใช้ / รหัสเข้าระบบ มีการ์ดชื่อคุณที่บันทึกได้เอง', () => {
    const s = readFileSync(join(pub, 'settings/index.html'), 'utf8');
    expect(s).not.toMatch(/ผู้ใช้และรหัสเข้าระบบ|addUser|removeUser|id="userList"/);
    expect(s).toContain('<h3>👤 ชื่อคุณบนเครื่องนี้</h3>');
    expect(s).toContain('onclick="saveMe()"');
    expect(s.match(/id="meName"/g)).toHaveLength(1);
  });
});

describe('เมนูข้าง', () => {
  it('สรุปเช้ากับย้อนหลังไม่ขึ้นในเมนู · สมุดกะกับตารางกะย้ายไปแอปทีม ไม่อยู่ในเมนู WMS', () => {
    const ids = mods(sidebarHTML('stock', '../'));
    expect(ids).not.toContain('summary');
    expect(ids).not.toContain('history');
    expect(ids).not.toContain('shiftlog');
    expect(ids).not.toContain('roster');
    expect(MODULES.map((m) => m.path)).not.toContain('shiftlog/');
    expect(MODULES.map((m) => m.path)).not.toContain('roster/');
    expect(ids[0]).toBe('stocktake');
    expect(ids).toContain('settings');
  });

  it('นับสต๊อกใหญ่เป็นเมนูเดี่ยวนอกหมวด อยู่บนสุด มีไอคอนของตัวเอง', () => {
    const html = sidebarHTML('stock', '../');
    expect(mods(html)[0]).toBe('stocktake');
    expect(html).toMatch(/data-mod="stocktake"[^>]*><svg class="sysmod-ic"/);
    const inGroups = [...html.matchAll(/<div class="sysgrp-items"[^>]*>(.*?)<\/div>/g)].map((m) => m[1]).join('');
    expect(inGroups).not.toContain('data-mod="stocktake"');
  });

  it('สมุดสต๊อกซ่อนจากเมนู (หยุดระบบใหม่) แต่เปิดหน้าตรง ๆ แล้วเมนูยังโชว์เป็นเมนูเดี่ยว ไอคอนไม่ซ้ำสมุดกะ', () => {
    expect(mods(sidebarHTML('stock', '../'))).not.toContain('book');
    const html = sidebarHTML('book', '../');
    expect(mods(html).slice(0, 2)).toEqual(['stocktake', 'book']);
    expect(html).toMatch(/data-mod="book"[^>]*><svg class="sysmod-ic"/);
    const inGroups = [...html.matchAll(/<div class="sysgrp-items"[^>]*>(.*?)<\/div>/g)].map((m) => m[1]).join('');
    expect(inGroups).not.toContain('data-mod="book"');
    const book = MODULES.find((m) => m.id === 'book');
    expect(book.icon).not.toBe('notebook');   // ไอคอนของสมุดกะ (แอปทีม)
    expect(book.hidden).toBe(true);
  });

  it('เปิดหน้าที่ซ่อนอยู่ — เมนูยังโชว์หน้านั้นเป็นหน้าปัจจุบัน', () => {
    const html = sidebarHTML('summary', '../');
    expect(mods(html)).toContain('summary');
    expect(mods(html)).not.toContain('history');
    expect(html).toMatch(/class="sysmod active" aria-current="page" data-mod="summary"/);
  });
});

/** หมวดในเมนู: { หมวด: { open, here, n, items, hidden } } */
function groups(html) {
  const out = {};
  for (const m of html.matchAll(/<div class="sysgrp([^"]*)" data-grp="([^"]+)">(.*?)<\/div><\/div>/g)) {
    const [, cls, id, body] = m;
    out[id] = {
      open: cls.includes('open'),
      here: cls.includes('here'),
      expanded: /aria-expanded="true"/.test(body),
      hidden: /class="sysgrp-items"[^>]* hidden>/.test(body),
      n: mods(body).length,
      items: mods(body),
    };
  }
  return out;
}

describe('หมวดในเมนูพับเก็บได้', () => {
  it('เปิดเฉพาะหมวดของหน้าที่อยู่ หมวดอื่นพับไว้ แต่ทุกหน้ายังอยู่ในเมนู', () => {
    const html = sidebarHTML('fifo', '../');
    const g = groups(html);
    expect(Object.keys(g)).toEqual(['order', 'warehouse', 'inventory', 'transport', 'system']);
    expect(g.inventory).toMatchObject({ open: true, here: true, expanded: true, hidden: false });
    expect(g.inventory.items).toEqual(['dashboard', 'txstock', 'cutcheck', 'lotpo', 'invmatch', 'fifo', 'balance', 'mfg']);
    for (const id of ['order', 'warehouse', 'transport', 'system']) {
      expect(g[id], id).toMatchObject({ open: false, here: false, expanded: false, hidden: true });
    }
    const all = MODULES.filter((m) => !m.hidden).map((m) => m.id);
    expect(mods(html).sort()).toEqual(all.sort());
  });

  it('หมวดมีเฉพาะหน้าที่ไม่ได้ซ่อน และหัวหมวดไม่มีเลขนับแล้ว', () => {
    const html = sidebarHTML('stock', '../');
    const g = groups(html);
    expect(g.transport.n).toBe(2);
    expect(g.transport.items).toEqual(['transport', 'forms']);
    expect(g.warehouse.n).toBe(5);
    expect(html).not.toContain('sysgrp-n');
  });

  it('เปิดหน้าที่ซ่อนในหมวด — หมวดนั้นเปิดและมีหน้านั้นเพิ่มมา', () => {
    const g = groups(sidebarHTML('jobs', '../'));
    expect(g.transport).toMatchObject({ open: true, here: true, n: 3 });
    expect(g.transport.items[0]).toBe('jobs');
  });

  it('หน้าที่ไม่มีหมวด (นับสต๊อกใหญ่) เปิดหมวดเดิมจากหน้าก่อน ไม่มีก็พับหมด', () => {
    const kept = groups(sidebarHTML('stocktake', '../', 'transport'));
    expect(kept.transport).toMatchObject({ open: true, here: false });
    expect(Object.values(kept).filter((x) => x.open)).toHaveLength(1);
    const none = groups(sidebarHTML('stocktake', '../'));
    expect(Object.values(none).some((x) => x.open)).toBe(false);
  });

  it('หน้าที่มีหมวด เปิดหมวดของตัวเองเสมอ ไม่สนหมวดที่ค้างจากหน้าก่อน', () => {
    const g = groups(sidebarHTML('order', '../', 'transport'));
    expect(g.order.open).toBe(true);
    expect(g.transport.open).toBe(false);
  });

  it('หัวหมวดเป็นปุ่มที่ชี้ไปกล่องของหมวดตัวเอง', () => {
    const html = sidebarHTML('fifo', '../');
    for (const id of ['order', 'inventory']) {
      expect(html).toMatch(new RegExp(`<button type="button" class="sysgrp-head" aria-expanded="(true|false)" aria-controls="sysgrp-${id}"[^>]*>`));
      expect(html).toContain(`<div class="sysgrp-items" id="sysgrp-${id}"`);
    }
  });
});

describe('เมนูเรียบ', () => {
  it('ชื่อไทยบรรทัดเดียว ชื่ออังกฤษเหลือเป็นคำอธิบายตอนชี้', () => {
    const html = sidebarHTML('fifo', '../');
    expect(html).not.toMatch(/<em>/);
    expect(html).toMatch(/data-mod="fifo" title="FIFO Stock"><span>FIFO สต๊อก<\/span><\/a>/);
    expect(html).toMatch(/aria-controls="sysgrp-inventory" title="Inventory">/);
  });

  it('ไอคอนอยู่ที่หัวหมวดกับหน้าที่ไม่มีหมวด หน้าในหมวดเป็นตัวหนังสือล้วน', () => {
    const html = sidebarHTML('fifo', '../');
    expect(html.match(/class="sysgrp-gi"/g)).toHaveLength(5);
    expect(html).toMatch(/data-mod="stocktake"[^>]*><svg class="sysmod-ic"/);
    const inGroups = [...html.matchAll(/<div class="sysgrp-items"[^>]*>(.*?)<\/div>/g)].map((m) => m[1]).join('');
    expect(inGroups).toContain('data-mod="fifo"');
    expect(inGroups).not.toContain('sysmod-ic');
  });

  it('ชื่อในเมนูสั้นพอขึ้นบรรทัดเดียว', () => {
    for (const m of MODULES) expect(m.label.length, m.id).toBeLessThanOrEqual(17);
  });

  it('หัวเมนูบรรทัดเดียว ชื่อเต็มอยู่ในคำอธิบายตอนชี้', () => {
    const html = sidebarHTML('stock', '../');
    expect(html).not.toContain('sysbar-sub');
    expect(html).toMatch(/class="sysbar-brand" title="WMS Management — ระบบบริหารคลังสินค้า"/);
  });
});

/** ทุกไฟล์ใน public/ ที่มีหัวหน้า (.mod-title) — หน้า html กับสคริปต์ที่วาดหัวเอง */
function headFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js)$/.test(e.name)) {
        const text = readFileSync(p, 'utf8');
        if (text.includes('class="mod-title"')) out.push([p, text]);
      }
    }
  };
  walk('public');
  return out;
}

describe('หัวหน้าเรียบ', () => {
  const files = headFiles();

  it('เจอหัวหน้าครบทุกหน้า', () => {
    expect(files.length).toBeGreaterThanOrEqual(23);
  });

  it('ชื่อหน้าเป็นภาษาไทยบรรทัดเดียว ไม่มีชื่ออังกฤษต่อท้าย', () => {
    for (const [p, text] of files) {
      const h = text.match(/class="mod-title"[\s\S]*?<h([12])>([\s\S]*?)<\/h\1>/);
      expect(h, p).toBeTruthy();
      expect(h[2], p).not.toMatch(/ · [A-Za-z]/);
      expect(h[2], p).not.toContain('class="en"');
    }
  });

  it('มีคำอธิบายต้องมีปุ่ม i อยู่ระหว่างชื่อกับคำอธิบาย', () => {
    for (const [p, text] of files) {
      expect(text, p).toMatch(
        /<\/h[12]>\s*<button type="button" class="mod-info" aria-expanded="false" aria-label="[^"]+">i<\/button>\s*(<p>|<div class="sub">)/,
      );
    }
  });
});
