// หน้ายิงตรวจสินค้า public/team/scan/ — ของที่ห้ามหลุด: ปุ่ม id สี คำ โหมดซ้อม และข้อห้ามในไฟล์สาธารณะ
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(__dirname, '../../public/team/scan'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const JS = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !/^scan-tag/.test(f)) /* ใบปะหน้าอยู่หน้า ../logis/ → team-logis-page.test.js */, html = read('index.html'), css = read('scan.css'), app = read('scan-app.js'), head = read('scan-head.js') + read('scan-sheet.js'), all = JS.map(read).join('\n');

describe('หน้าเว็บ', () => {
  it('โหลดสคริปต์ครบทุกไฟล์ ตัวกติกามาก่อนตัวหน้า', () => {
    const list = [...html.matchAll(/<script src="(scan-[\w-]+\.js)"/g)].map((m) => m[1]);
    expect(list.slice().sort()).toEqual(JS.slice().sort()); expect(list[0]).toBe('scan-core.js'); expect(list[list.length - 1]).toBe('scan-app.js');
  });
  it('ทุก id ที่โค้ดเรียกมีจริง', () => {
    const ids = new Set([...(html + all).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
    const used = [...(app + head).matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]).concat([...(app + head).matchAll(/\bput\('([\w-]+)'/g)].map((m) => m[1])).concat([...head.matchAll(/chk\('([\w-]+)'/g)].map((m) => m[1]));
    const made = new Set([...ids, ...[...head.matchAll(/chk\('([\w-]+)'/g)].map((m) => m[1])]);
    expect(used.length).toBeGreaterThan(40); expect([...new Set(used)].filter((i) => !made.has(i) && i !== 'v-' && i !== 'k-')).toEqual([]);
  });
  it('ทุกปุ่ม data-act มีคนรับ', () => {
    const used = new Set([...(html + all).matchAll(/data-act="([a-z]+)"/g)].map((m) => m[1]).concat([...head.matchAll(/\bbtn\('([a-z]+)'/g)].map((m) => m[1])).concat([...read('scan-view.js').matchAll(/\bbtn\('([a-z]+)'/g)].map((m) => m[1])));
    const has = (k) => new RegExp('\\b' + k + ': (async )?\\(|\\b' + k + ': (ask|go|lead|openBox|noteDo\\()').test(app + head);
    expect(used.size).toBeGreaterThan(25); expect([...used].filter((k) => !has(k))).toEqual([]);
  });
  it('ทุกคลาส sc- ที่วาด มีใน scan.css', () => {
    const cls = new Set(); (html + all).replace(/class(?:Name)?\s*=\s*\\?["']([^"'<>+]*)/g, (m, c) => { c.split(/\s+/).forEach((x) => { if (/^sc-[\w-]*\w$/.test(x)) cls.add(x); }); return m; });
    expect(cls.size).toBeGreaterThan(50); expect([...cls].filter((c) => !css.includes('.' + c))).toEqual([]);
  });
  it('ช่องที่คนพิมพ์ทุกช่องบอกตัวรับเครื่องยิงว่าเป็นช่องพิมพ์ (หรืออยู่ในหน้าที่ไม่ได้ฟังเครื่องยิง)', () => {
    (app.match(/<input[^>]*>/g) || []).forEach((t) => expect(t).toContain('data-typed'));
    const scan = html.slice(html.indexOf('id="v-scan"'), html.indexOf('id="v-all"')), test = html.slice(html.indexOf('id="v-test"'), html.indexOf('id="v-set"')); expect(scan + test).not.toMatch(/<(input|textarea|select)/);
  });
  it('ไม่มีกล่องเด้งของเบราว์เซอร์ · ไม่มี transition:all · ไม่ห้ามซูม · body ไม่มีขอบ', () => {
    expect(all).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(css).not.toMatch(/transition:\s*all/); expect(html).not.toMatch(/user-scalable|maximum-scale/); expect(html).toMatch(/<style>\s*body\{margin:0\}\s*<\/style>/);
  });
  it('คนไม่ชอบภาพขยับ: ท่าขยับอยู่ใน prefers-reduced-motion เท่านั้น', () => {
    expect(css.match(/animation:/g).length).toBe(css.match(/@media \(prefers-reduced-motion:no-preference\)\{[^@]*/)[0].match(/animation:/g).length);
  });
  it('เสียงเตือนของผิดปิดไม่ได้ · จอแดงปลดด้วยการยิงซ้ำหรือปุ่มเท่านั้น', () => {
    expect(app).toContain('if (r.loop) Snd.siren(() => !!A.st.lock && mine);'); expect(read('scan-view.js')).toContain('CMD-GO');
  });
  it('วาดหน้าใหม่ไม่ทับปุ่มที่กำลังกดอยู่ แต่ผลยิงขึ้นทันที', () => { expect(app).toContain('if (held && now !== true) { late = true; return; }'); expect(app).toContain('A.paint(true);'); });
});

describe('แยกช่อง', () => {
  it('เป็นแท็บของจอยิงเดียวกัน · รีเฟรชแล้วช่องยังอยู่ · ป้ายช่องพิมพ์แยกแผ่นได้', () => {
    expect(html).toContain('data-page="wall">แยกช่อง</button>'); expect(html).not.toContain('id="v-wall"'); expect(app).toContain("A.box.set('wall'"); expect(app).toContain('C.adopt(A.db, A.st, shelf)');
    expect(html).toContain('id="t-slots"'); expect(css).toContain('html[data-sheet=slot] .sc-p1'); expect(app).toContain("K.bar('SLOT-' + n)");
  });
  it('ยิงใบตอนเปิดหน้าอื่นค้างไว้ กลับมาโหมดเดิม ไม่เด้งไปโหมดตรวจ', () => { expect(app).toContain("if (A.view !== 'scan') A.go(here());"); });
});

describe('หยิบของ', () => {
  const sheet = read('scan-sheet.js');
  it('ใช้กฎหมวดเดียวกับหน้าสรุปหยิบของเดิม ไม่คัดลอกมาเขียนใหม่ · อยู่ถัดจากตรวจกับแยกช่อง', () => {
    expect(html).toContain('<script src="../../wms-pick.js"></script>'); expect(fs.existsSync(path.join(dir, '../../wms-pick.js'))).toBe(true); expect(read('scan-pick.js')).toContain('W().categoryOf('); expect(html.match(/data-page="(\w+)"/g).slice(1, 5).join(' ')).toBe('data-page="scan" data-page="wall" data-page="pick" data-page="all"');
  });
  it('กดออกใบซ้ำเพราะเน็ตหลุดใช้เลขเดิม · ยกเลิกใบ / คืนของต้องกดยืนยัน · ฐานรุ่นเก่าพิมพ์ได้แต่ไม่จำ', () => {
    expect(sheet).toContain('last.sum !== sum'); expect(sheet).toContain('koff: (b) => A.sure('); expect(sheet).toContain('kback: (b) => A.sure('); expect(sheet).toContain('rec = !whole && picks()'); expect(sheet).toContain("rec ? 'kgo' : 'kraw'");
  });
  it('พิมพ์แล้วหัวใบซ้ำทุกหน้า ใบใหม่ขึ้นหน้าใหม่ ไม่ติดเมนูมาด้วย · ออกจากหน้านี้แล้ว Ctrl+P หน้าอื่นปกติ', () => {
    expect(css).toContain('.sc-pp thead{display:table-header-group}'); expect(css).toContain('.sc-pp+.sc-pp{break-before:page}'); expect(css).toContain('html[data-sheet=pick] body>*:not(.sc-print){display:none!important}'); expect(app).toContain("if (v !== 'pick') sheet.off();");
    expect(html.indexOf('id="k-print"')).toBeGreaterThan(html.indexOf('id="sc-toast"'));
  });
});

describe('ดักไฟล์โลจิส', () => {
  it('ภาพรวมบอกเลขงานขาด ยังไม่มีไฟล์ และออเดอร์ซ้ำ · เลือกได้เฉพาะหัวหน้า / หัวหน้ากะ · แดงขึ้นที่แท็บ', () => {
    ['nofc', 'nofk', 'gapc', 'gapk', 'reswap', 'slow'].forEach((a) => expect(head, a).toMatch(new RegExp('\\b' + a + ': \\(b\\) =>')));
    expect(head).toContain("A.lead ? btn('nofk'"); expect(head).toContain("A.lead ? btn('gapk'"); expect(head).toContain("!A.lead ? 'รอหัวหน้า'"); expect(app).toContain('(A.lead ? head.alerts() : 0)');
  });
  it('ไม่มีช่องไหนให้พิมพ์จำนวนออเดอร์ · ฐานรุ่นเก่ายังไม่มีส่วนนี้ หน้าเงียบ ไม่พัง', () => {
    expect(all + html + read('send.html')).not.toMatch(/ทั้งหมดกี่ออเดอร์|จำนวนออเดอร์ทั้งหมด/); expect(head).toContain('const lost = () => (acks() &&'); expect(head).toContain('const noFile = () => (acks() &&');
  });
});

describe('ไฟล์สาธารณะ', () => {
  it('ไม่มีกุญแจ ไม่มีอีเมล ไม่มีเบอร์จริง · ข้อมูลซ้อมเป็นเลข TEST กับ 999 ทั้งหมด', () => {
    expect(all + html).not.toMatch(/service_role|sb_secret|eyJ[A-Za-z0-9_-]{20}|@gmail|https:\/\/[a-z]+\.supabase\.co/);
    const demo = read('scan-demo.js'); expect(demo.match(/\b(BED|FRE)\d{10}\b/g).every((s) => /^(BED|FRE)999/.test(s))).toBe(true); expect([...new Set(demo.match(/\b0[689]\d{8}\b/g))]).toEqual(['0800000000']);
  });
  it('ไม่ใช้คำสั่งที่ Android Chrome เก่าใน PDA ไม่รู้จัก (?. กับ ??)', () => { JS.forEach((f) => expect(read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), f).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/)); });
  it('ไม่มีตัวเลขแยกรายคน', () => { expect(all.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/อันดับ|เร็วที่สุด|ใบต่อชั่วโมง|ใบ\/ชม/); });
  it('เปิดใช้ 4 ขนส่ง ชื่อตรงกับที่ตัวอ่านไฟล์ให้ · ความเร็วโชว์เป็นทั้งทีมเท่านั้น', () => { expect(app).toContain("CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];"); expect(read('scan-read.js')).toContain("const CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];"); expect(head).not.toMatch(/\+ (Math\.\w+\()?p\.each/); });
  it('แบบฟอร์ม Excel อยู่ข้างหน้าเว็บ', () => { expect(fs.statSync(path.join(dir, 'template.xlsx')).size).toBeGreaterThan(20000); expect(html).toContain('href="template.xlsx"'); });
});

describe('หน้าให้ 3PL ส่งไฟล์ (send.html)', () => {
  const s = read('send.html'), js = s.slice(s.lastIndexOf('<script>'));
  it('ทุก id และทุกคลาสที่ใช้มีจริง · สคริปต์ที่โหลดมีไฟล์จริง', () => {
    const ids = new Set([...s.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])); expect([...js.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]).filter((i) => !ids.has(i))).toEqual([]);
    const cls = [...s.matchAll(/class="([^"'<>+]*)/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => /^sc-[\w-]*\w$/.test(c)); expect(cls.length).toBeGreaterThan(8); expect(cls.filter((c) => !css.includes('.' + c))).toEqual([]);
    [...s.matchAll(/<script src="([^"]+)"/g)].forEach((m) => expect(fs.existsSync(path.join(dir, m[1])), m[1]).toBe(true));
  });
  it('ไม่ให้ค้นเจอ ไม่ส่งลิงก์ต่อไปเว็บอื่น รหัสอยู่หลัง # · ไม่โหลดตัวล็อกอินหรือเมนูทีม · ไม่มีกุญแจ', () => {
    expect(s).toContain('name="robots" content="noindex,nofollow"'); expect(s).toContain('name="referrer" content="no-referrer"'); expect(js).toContain('location.hash'); expect(js).not.toMatch(/location\.search\)\.get/);
    expect(s).not.toMatch(/team-(gate|db|shell|ui|tabs)\.js|service_role|sb_secret|eyJ|supabase\.co/); expect(js).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(js).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/);
  });
  it('ปุ่มส่งปิดไว้จนครบทุกจุด · เลขงานข้ามต้องติ๊กเช็กก่อน · บรรทัดที่ตัดออกบอกคลัง', () => {
    expect(js).toContain('s = gate.doubts()'); expect(js).toContain("ready = N && !n && (!s.length || okSkip) && $('x-who').value.trim()"); expect(js).toContain('gate.left().length) return; busy = true'); expect(js).toContain("'ตัดบรรทัดออก: แถว '");
  });
});

describe('หน้าให้โลจิสแจ้งยกเลิก / เลื่อน (tell.html)', () => {
  const s = read('tell.html'), js = s.slice(s.lastIndexOf('<script>'));
  it('ทุก id ทุกคลาส และสคริปต์ที่ใช้มีจริง · คำทุกสถานะมีครบทั้งหน้าเขาและหน้าเรา', () => {
    const ids = new Set([...s.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])); expect([...js.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]).filter((i) => !ids.has(i))).toEqual([]);
    const cls = [...s.matchAll(/class="([^"'<>+]*)/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => /^sc-[\w-]*\w$/.test(c)); expect(cls.length).toBeGreaterThan(8); expect(cls.filter((c) => !css.includes('.' + c))).toEqual([]);
    [...s.matchAll(/<script src="([^"]+)"/g)].forEach((m) => expect(fs.existsSync(path.join(dir, m[1])), m[1]).toBe(true));
    const now = js.match(/const NOW = \{.*\};/)[0], told = head.match(/const TOLD = \{.*\};/)[0]; ['stop', 'pull', 'out', 'wait', 'sent', 'undo', 'ask', 'took', 'no', 'live', 'none'].forEach((k) => { expect(now, k).toContain(k + ': ['); expect(told, k).toContain(k + ': ['); });
  });
  it('ไม่ให้ค้นเจอ รหัสอยู่หลัง # · ไม่โหลดตัวล็อกอินหรือเมนูทีม · ไม่มีกุญแจ · เปิดในมือถือเก่าได้', () => {
    expect(s).toContain('name="robots" content="noindex,nofollow"'); expect(s).toContain('name="referrer" content="no-referrer"'); expect(js).toContain('location.hash'); expect(js).not.toMatch(/location\.search\)\.get/);
    expect(s).not.toMatch(/team-(gate|db|shell|ui|tabs)\.js|service_role|sb_secret|eyJ|supabase\.co/); expect(js).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(js).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/);
  });
  it('เลือกแล้วต้องกดยืนยันอีกที · แพ็กแล้วบอกให้โทร · กดซ้ำเพราะเน็ตหลุดใช้เลขเดิม ไม่แจ้งซ้อน', () => {
    expect(js).toContain("'ยืนยัน' + NAME[act]"); expect(js).toContain('แจ้งแล้วโทรบอกคลังด้วย'); expect(js).toContain('id = id || C.uid();'); expect(js).toContain("if (e.code) id = '';");
  });
});
