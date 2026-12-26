// หน้างานโลจิส public/team/logis/ + หน้าส่งไฟล์ / แจ้งยกเลิกที่เปิดด้วยบัญชี + ประตูกับหน้าแรกของบัญชีโลจิส
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8');
const html = read('logis/index.html'), app = read('logis/logis-app.js'), into = read('logis/logis-in.js'), bi = read('logis/bi-tab.js'), tab = read('scan/scan-tagtab.js') + bi, css = read('scan/scan.css') + read('logis/bi.css') + read('truck/truck.css'), send = read('scan/send.html'), tell = read('scan/tell.html');

describe('หน้างานโลจิส', () => {
  it('โหลดของครบ ตัวกติกามาก่อน ไฟล์ทุกไฟล์มีจริง', () => {
    const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); list.forEach((f) => expect(fs.existsSync(path.join(team, 'logis', f)), f).toBe(true));
    const own = list.filter((f) => /scan\/|truck\/|logis-|bi-/.test(f)); expect(own[0]).toBe('../scan/scan-core.js'); expect(own[own.length - 1]).toBe('logis-app.js'); ['../scan/scan-tagtab.js', '../scan/scan-file.js', '../truck/truck-read.js', '../truck/truck-docs.js', 'bi-read.js', 'bi-docs.js', 'bi-tab.js'].forEach((f) => expect(own).toContain(f)); expect(own.indexOf('bi-read.js')).toBeLessThan(own.indexOf('bi-tab.js')); expect(fs.existsSync(path.join(team, 'logis/bi-template.xlsx'))).toBe(true); expect(html).toContain('href="bi-template.xlsx"');
    expect(html).toContain('<script src="../team-gate.js" data-page="logis"></script>'); expect(html).toMatch(/<style>\s*body\{margin:0\}\s*<\/style>/);
  });
  it('ทุก id ปุ่ม และคลาสที่ใช้มีจริง', () => {
    const js = app + tab, ids = new Set([...(html + js).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])), used = [...js.matchAll(/\$\('([\w-]+)'\)|\bput\('([\w-]+)'/g)].map((m) => m[1] || m[2]);
    expect(used.length).toBeGreaterThan(20); expect([...new Set(used)].filter((i) => !ids.has(i) && i !== 'v-')).toEqual([]);
    const acts = new Set([...(html + js).matchAll(/data-act="([a-z]+)"|\bbtn\('([a-z]+)'/g)].map((m) => m[1] || m[2])); expect(acts.size).toBeGreaterThan(8); expect([...acts].filter((k) => !new RegExp('\\b' + k + ': (async )?\\(').test(js))).toEqual([]);
    const cls = new Set(); (html + js).replace(/class\s*=\s*\\?["']([^"'<>+]*)/g, (m, c) => { c.split(/\s+/).forEach((x) => { if (/^(sc|bi|tk)-[\w-]*\w$/.test(x)) cls.add(x); }); return m; }); expect([...cls].filter((c) => !css.includes('.' + c))).toEqual([]);
  });
  it('อ่านอย่างเดียว ถามทางเดียว ไม่มีกล่องเด้ง ไม่มีเลขคำสั่งที่เขียนข้อมูล', () => {
    expect(app).toContain('await api.logis(rev, Array.from(box.keys()))'); expect(app).not.toMatch(/api\.(?!logis\b)\w+\(/); expect(app + into + bi).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m);
    expect(app).toContain("own ? (x.role === 'viewer' ? ['stat'] : ['tag', 'bi', 'stat']) : ['tag', 'bi', 'stat'].filter((m) => G.TeamGate.menus().includes(m === 'bi' ? 'tag' : m))");
  });
  it('หัวหน้าปิดเมนูกลางคัน = หยุดถามและซ่อนข้อมูล · เน็ตหลุด = ข้อมูลเดิมยังอยู่พร้อมบอกเวลา', () => {
    expect(app).toContain("shut = e.code === '42501'"); expect(app).toContain("$('v-' + v).hidden = v !== A.view || shut || (!got && v !== 'bi');"); expect(app).toContain('if (busy || !api || shut) return;'); expect(app).toContain("'ต่อไม่ได้ ข้อมูลเมื่อ '");
  });
  it('Business Idea: ชื่อ เบอร์ ที่อยู่อยู่ในแท็บนี้เท่านั้น ไม่มีทางส่งขึ้นฐาน · ที่จำข้ามวันมีแค่เลขใบกับลายนิ้วมือ', () => {
    expect(bi).not.toMatch(/api\.|localStorage|fetch\(|XMLHttp|supabase/i); expect(bi.match(/A\.box\.set\(([^)]*)\)/g)).toEqual(["A.box.set('bi', printed)"]); expect(bi).toContain('printed[k] = [mark(u, p, i + 1), at]'); expect(bi).toContain('G.ScanFile.hand(B.grid(l), file.name)'); expect(read('logis/bi-read.js')).not.toMatch(/Storage|fetch\(/);
    expect(bi).toContain('if (f && (!A.uid || f.uid !== A.uid)) save(); else if (f && f.mx)'); expect(app.indexOf('A.uid = ')).toBeLessThan(app.indexOf('G.BiTab.create(A)')); expect(read('truck/truck-app.js')).toContain('if (f && (!uid || f.uid !== uid)) keep(G.sessionStorage, FILE, null); else if (f && f.mx)');   // คนใหม่ในแท็บเดิมไม่เห็นชื่อลูกค้าของคนก่อน
  });
  it('ลิงก์ใบปะหน้าเดิมในหน้ายิงตรวจยังพาไปถูกที่', () => { const s = read('scan/scan-app.js'); expect(s).toContain("if (G.location.hash === '#tag') { G.location.replace('../logis/' + G.TeamGate.q() + '#tag'); return; }"); expect(read('scan/index.html')).not.toMatch(/v-tag|scan-tag/); });
});

describe('หน้าส่งไฟล์ / แจ้งยกเลิก เปิดได้สองทาง', () => {
  it('มีรหัสในลิงก์ = ไม่ต้องล็อกอินเหมือนเดิม ไม่โหลดอะไรของทีม · ไม่มีรหัส = บัญชีโลจิส', () => {
    [[send, 'send'], [tell, 'tell']].forEach(([s, page]) => {
      expect(s).not.toMatch(/<script src="[^"]*team-(gate|db|shell|ui|tabs)\.js/); expect(s).toContain('<script src="../logis/logis-in.js"></script>');
      expect(s).toContain("const k = token(); let me = null; if (!k) { try { me = await G.LogisIn.open('" + page + "')"); expect(s).toContain("G.LogisIn.lost('" + page + "')"); expect(s).toContain('me ? me.api : G.ScanDB.outside('); expect(s).toContain("$('x-who').value = me.name");
    });
  });
  function run(cache, search = '') {
    const store = new Map(cache ? [['wms:team:me', JSON.stringify(cache)]] : []), made = [];
    const w = { document: { currentScript: { src: 'https://x.test/app/team/logis/logis-in.js' }, createElement: (t) => { made.push(t); throw new Error('แตะหน้า'); }, querySelector: () => { throw new Error('แตะหน้า'); } }, location: { search }, localStorage: { getItem: (k) => store.get(k) || null }, URL, JSON, Promise };
    w.window = w; vm.runInNewContext(into, w); return { L: w.LogisIn, made };
  }
  it('เครื่องที่ไม่เคยล็อกอิน (หรือล็อกอินคนละโหมด) = ไม่โหลดอะไรเลย บอกให้ขอลิงก์หรือเข้าสู่ระบบ', async () => {
    for (const [c, q] of [[null, ''], [{ uid: 'u', mode: 'demo' }, ''], [{ uid: 'u', mode: 'live' }, '?team=demo'], [{ mode: 'live' }, '']]) { const { L, made } = run(c, q); expect(await L.open('send')).toBe(null); expect(made).toEqual([]); }
    await expect(run({ uid: 'u', mode: 'live' }).L.open('send')).rejects.toThrow('แตะหน้า');
    expect(run(null).L.lost('tell')).toContain('href="https://x.test/app/team/?next=tell"'); expect(run(null, '?team=demo').L.lost('send')).toContain('href="https://x.test/app/team/?team=demo&next=send"');
  });
  it('คนในทีมที่หลงมาไปหน้าของตัวเอง', () => { expect(into).toContain("if (x.role !== 'logis') { G.location.replace(TEAM + 'scan/' + Q + (page === 'send' ? '#file' : '#all'))"); });
});

describe('หน้าแรกกับแท็บสมาชิก', () => {
  const s = read('index.html');
  it('บัญชีโลจิสไปเมนูแรกที่ติ๊กไว้ ไม่เห็นหน้าแรกของทีม · ปิดอยู่หรือยังไม่มีเมนูบอกให้ติดต่อหัวหน้า · คนในทีมมาก่อนเสมอ', () => {
    expect(s).toContain('var lg = !(me.member && me.member.active) && me.logis;'); expect(s).toContain('if (lg && lg.active && lg.menus.length) return logisHome(lg);'); expect(s).toContain("lg.active ? 'ยังไม่ได้เปิดเมนูให้' : 'บัญชีนี้ถูกปิดใช้งาน'");
    const fn = s.slice(s.indexOf('  function logisHome(lg) {'), s.indexOf('  /** ตัดสินว่าคนนี้ต้องเห็นหน้าไหน'));
    const go = (menus, search = '') => { let to = '', me = null; vm.runInNewContext(fn + ';logisHome(lg)', { lg: { name: 'ก', menus }, Q: '', sess: { uid: 'u', email: 'a@t.test' }, db: { mode: 'live' }, T: { LOGIS: ['send', 'tag', 'tell', 'stat'].map((id) => ({ id })) }, location: { search, replace: (u) => { to = u; } }, localStorage: { setItem: (k, v) => { me = JSON.parse(v); } }, JSON }); return [to, me]; };
    expect(go(['stat', 'tag'])[0]).toBe('logis/#tag'); expect(go(['tell'])[0]).toBe('scan/tell.html'); expect(go(['send', 'tell'], '?next=tell')[0]).toBe('scan/tell.html'); expect(go(['stat'], '?next=send')[0]).toBe('logis/#stat');
    expect(go(['stat'])[1]).toEqual({ uid: 'u', email: 'a@t.test', name: 'ก', role: 'logis', menus: ['stat'], mode: 'live' });
  });
  it('อนุมัติเป็นโลจิสต้องติ๊กเมนูอย่างน้อย 1 · ไม่ผ่านทางอนุมัติของทีม · เอาออกต้องกดซ้ำ · ฐานยังไม่มีส่วนนี้ = ไม่โชว์', () => {
    expect(s).toContain("if (b.getAttribute('data-act') === 'ok' && lgs && !lgPicked(tr).length) return say("); expect(s).toContain("await db.logisSet(u, '', lgPicked(tr), true)"); expect(s).toContain("else if (b.getAttribute('data-act') === 'ok') { await db.approve(u,");
    expect(s).toContain("if (!b.getAttribute('data-arm'))"); expect(s).toContain('await db.logisDrop(u)'); expect(s).toContain('isHead() ? await db.logisList().catch(function () { return null; }) : null'); expect(s).toContain("$('lg-box').hidden = !isHead() || !lists.logis;"); expect(s).toContain("!!lists.logis) + '</td>'");
  });
});
