// กันหน้าแอปทีมพังตอนเพิ่งขึ้นเว็บรุ่นใหม่ (src/dev/fresh-files.js): ไฟล์ใหม่ปนไฟล์เก่าที่เบราว์เซอร์จำไว้ = โหลดใหม่ให้เอง 1 ครั้ง
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { freshen } from '../dev/fresh-files.js';

const PUB = path.resolve('public'), read = (f) => { const p = path.join(PUB, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const pages = {}; fs.readdirSync(path.join(PUB, 'team'), { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => f.endsWith('.html')).forEach((f) => { pages['team/' + f] = read('team/' + f); });
const tail = (html) => html.slice(html.lastIndexOf('<script>(function check'), html.lastIndexOf('</script>')).replace('<script>', '');
const wants = (html) => JSON.parse(tail(html).match(/\)\((\{[^{}]*\})\)$/)[1]);

describe('ประทับเลขรุ่นตอน build', () => {
  it('หน้าเดียว: ไฟล์ที่หน้าเรียกได้เลขรุ่นตรงกับรายการท้ายหน้า ไฟล์ที่ไม่มีและที่อยู่ในคอมเมนต์ไม่นับ', () => {
    const js = { 'team/a/x.js': 'var X=1 // จบด้วยคอมเมนต์', 'w.js': 'var W=1' };
    const out = freshen({ 'team/a/index.html': '<body><!-- <script src="old.js"></script> --><script src="x.js" data-page="a"></script><script src="../../w.js"></script><script src="no.js"></script><script src="https://cdn.test/y.js"></script></body>' }, (f) => (f in js ? js[f] : null));
    const w = wants(out['team/a/index.html']); expect(Object.keys(w)).toEqual(['team/a/x.js', 'w.js']);
    const g = { }; g.window = g; vm.runInNewContext(out['team/a/x.js'] + out['w.js'], g); expect(g.X + g.W).toBe(2); expect({ ...g.__wv }).toEqual(w);
    js['team/a/x.js'] += ' '; expect(wants(freshen({ 'team/a/index.html': '<body><script src="x.js"></script></body>' }, (f) => js[f] || null)['team/a/index.html'])['team/a/x.js']).not.toBe(w['team/a/x.js']);
  });
  it('ทุกหน้าจริงของแอปทีม: มีตัวตรวจ ไฟล์ครบ และไฟล์ที่ประทับแล้วยังอ่านเป็นโค้ดได้', () => {
    const out = freshen(pages, read), js = Object.keys(out).filter((f) => f.endsWith('.js')); expect(js.length).toBeGreaterThan(100);
    js.forEach((f) => { expect(out[f].startsWith(read(f)), f).toBe(true); new vm.Script(out[f], { filename: f }); });
    Object.keys(pages).filter((p) => /<script src="[^":]+\.js"/.test(pages[p])).forEach((p) => {
      const w = wants(out[p]); expect(Object.keys(w).length, p).toBeGreaterThan(0); new vm.Script(tail(out[p]));
      Object.keys(w).filter((f) => f.endsWith('.js')).forEach((f) => expect(out[f].endsWith('[' + JSON.stringify(f) + ']="' + w[f] + '";\n'), p + ' ' + f).toBe(true));
      expect(out[p].lastIndexOf('<script src=')).toBeLessThan(out[p].lastIndexOf('(function check'));
    });
  });
  it('ไฟล์หน้าตา: ได้เลขรุ่นท้ายไฟล์ เนื้อเดิมครบ · ที่ใช้เฉพาะตอนพิมพ์หรืออยู่เว็บอื่นไม่นับ', () => {
    const css = { 'team/a/a.css': '.x{color:red}', 't.css': '.y{top:0}', 'team/a/p.css': '.z{left:0}' };
    const out = freshen({ 'team/a/index.html': '<head><link rel="stylesheet" href="../../t.css"><link rel="stylesheet" href="a.css"><link rel="stylesheet" href="p.css" media="print"><link rel="stylesheet" href="https://f.test/f.css"></head><body></body>' }, (f) => css[f] || null), w = wants(out['team/a/index.html']);
    expect(Object.keys(w)).toEqual(['t.css', 'team/a/a.css']); expect(out['team/a/a.css']).toBe('.x{color:red}\n:root{--wv-team-a-a-css:"' + w['team/a/a.css'] + '"}\n'); expect(out['team/a/p.css']).toBe(undefined);
  });
  it('ทุกหน้าจริง: ไฟล์หน้าตาของเราถูกตรวจครบ ปิดวงเล็บครบก่อนประทับ และชื่อตัวแปรไม่ซ้ำกัน', () => {
    const out = freshen(pages, read), all = Object.keys(out).filter((f) => f.endsWith('.css')); expect(all.length).toBeGreaterThan(12); expect(new Set(all.map((f) => f.replace(/\W/g, '-'))).size).toBe(all.length);
    all.forEach((f) => { const t = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, ''); expect(out[f].startsWith(read(f)), f).toBe(true); expect(t.includes('/*'), f).toBe(false); expect(t.split('{').length, f).toBe(t.split('}').length); });
    Object.keys(pages).forEach((p) => { const n = new Set([...pages[p].replace(/<!--[\s\S]*?-->/g, '').matchAll(/<link[^>]*stylesheet[^>]*>/g)].map((m) => m[0]).filter((x) => !x.includes('https://')).map((x) => /href="([^"]+)"/.exec(x)[1])); if (n.size) expect(Object.keys(wants(out[p])).filter((f) => f.endsWith('.css')).length, p).toBe(n.size); });
  });
  it('ต่ออยู่ใน build จริง', () => { expect(fs.readFileSync('vite.config.js', 'utf8')).toContain('demoApi(), freshFiles()]'); });
});

describe('ตอนเปิดหน้า', () => {
  const code = tail(freshen({ 'team/a/index.html': '<link rel="stylesheet" href="a.css"><body><script src="x.js"></script></body>' }, () => 'var X=1')['team/a/index.html']), all = JSON.parse(code.match(/\)\((\{[^{}]*\})\)$/)[1]), good = { 'team/a/x.js': all['team/a/x.js'] }, look = all['team/a/a.css'];
  const open = (o = {}) => {
    const S = o.store || {}, log = [], boxes = [];
    const g = { __wv: o.have, Date: { now: () => o.at || 1e12 }, navigator: { onLine: !o.off }, setTimeout: () => 1, clearTimeout: () => {}, location: { pathname: '/team/a/', origin: 'https://w.test', reload: () => log.push('reload') },
      sessionStorage: { getItem: (k) => (k in S ? S[k] : null), setItem: (k, v) => { if (o.full) throw new Error('เต็ม'); S[k] = v; } },
      fetch: async (u, x) => { log.push(u.split('/').pop() + ' ' + x.cache); return { ok: !o.bad, arrayBuffer: async () => 0 }; },
      document: { documentElement: { classList: { contains: () => false } }, body: { appendChild: (b) => boxes.push(b) }, createElement: () => ({ style: {}, setAttribute() {}, remove() { boxes.pop(); } }), querySelectorAll: () => [{ src: 'https://w.test/team/a/x.js' }, { src: 'https://cdn.test/y.js' }, { href: 'https://w.test/team/a/a.css' }, { src: 'https://w.test/team/a/x.js' }] } };
    g.getComputedStyle = () => ({ getPropertyValue: (n) => (n === '--wv-team-a-a-css' && o.css !== '' ? ' "' + (o.css || look) + '"' : '') });
    g.window = g; vm.runInNewContext(code, g); return new Promise((r) => setTimeout(() => r({ log, boxes, S }), 5));
  };
  const old = { 'team/a/x.js': 'เก่า' }, did = ['x.js no-cache', 'a.css no-cache', 'reload'];
  it('รุ่นตรงกัน = ไม่ทำอะไร', async () => { expect((await open({ have: good })).log).toEqual([]); });
  it('ไฟล์เก่าค้าง หรือไฟล์ที่ยังไม่มีเลขรุ่น = โหลดใหม่ทั้งหน้า แล้วเปิดใหม่ 1 ครั้ง ระหว่างนั้นมีป้ายบังไว้', async () => { const a = await open({ have: old }); expect(a.log).toEqual(did); expect(a.boxes.length).toBe(1); expect((await open({})).log).toEqual(did); });
  it('ไฟล์คำสั่งใหม่แล้วแต่ไฟล์หน้าตายังเก่า หรือยังไม่มีเลขรุ่น = โหลดใหม่ 1 ครั้งเหมือนกัน', async () => { expect((await open({ have: good, css: 'เก่า' })).log).toEqual(did); const a = await open({ have: good, css: '' }); expect(a.log).toEqual(did); expect((await open({ have: good, css: '', store: a.S, at: 1e12 + 30000 })).log).toEqual([]); });
  it('ยังไม่ตรงอีกภายใน 1 นาที = ไม่วนซ้ำ พ้นแล้วลองใหม่ได้', async () => { const a = await open({ have: old }); expect((await open({ have: old, store: a.S, at: 1e12 + 30000 })).log).toEqual([]); expect((await open({ have: old, store: a.S, at: 1e12 + 61000 })).log).toEqual(did); });
  it('ไม่มีเน็ต จำเวลาไม่ได้ = ไม่แตะ · โหลดไม่ได้ = เอาป้ายออกแล้วใช้ต่อ', async () => { expect((await open({ have: old, off: true })).log).toEqual([]); expect((await open({ have: old, full: true })).log).toEqual([]); const b = await open({ have: old, bad: true }); expect(b.log).not.toContain('reload'); expect(b.boxes.length).toBe(0); });
});
