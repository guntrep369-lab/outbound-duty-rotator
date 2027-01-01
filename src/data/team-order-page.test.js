// หน้าออเดอร์ public/team/orders/ กับหน้าวางไฟล์ public/team/files/ — ของที่ห้ามหลุด: ปุ่มทุกปุ่มมีตัวรับ id มีจริง สิทธิ์ ข้อมูลลูกค้าไม่ลงเครื่อง และข้อห้ามในไฟล์สาธารณะ
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8'), bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const base = read('orders/ord-base.js'), fix = read('orders/ord-fix.js'), docs = read('orders/ord-docs.js'), css = read('orders/orders.css'), form = read('orders/ord-form.js'), inv = read('orders/ord-inv.js') + read('orders/ord-link.js'), way = read('orders/ord-track.js'), line = read('orders/ord-line.js');
const PAGE = {
  orders: { html: read('orders/index.html'), js: read('orders/ord-app.js') + form + inv, all: base + fix + docs + form + inv + read('orders/ord-app.js'), last: 'ord-app.js', first: '../scan/scan-core.js' },
  files: { html: read('files/index.html'), js: read('files/files-app.js'), all: base + fix + read('files/files-app.js'), last: 'files-app.js', first: '../scan/scan-core.js' },
};
const every = Object.keys(PAGE), src = base + fix + docs + PAGE.orders.js + PAGE.files.js + read('orders/ord-core.js') + way + line + read('orders/ord-edit.js') + read('files/ord-read.js');

describe.each(every)('หน้า %s', (k) => {
  const p = PAGE[k];
  it('ไฟล์ที่โหลดมีจริงทุกไฟล์ ตัวกติกามาก่อนตัวหน้า · ผ่านประตูล็อกอินของหน้าตัวเอง · ไม่โหลดซ้ำ', () => {
    const list = [...p.html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); list.forEach((f) => expect(fs.existsSync(path.join(team, k, f)), f).toBe(true)); expect(new Set(list).size).toBe(list.length); expect(list[list.length - 1]).toBe(p.last); expect(list.indexOf('../scan/scan-core.js')).toBeLessThan(list.findIndex((f) => /ord-core/.test(f)));
    expect(p.html).toContain('<script src="../team-gate.js" data-page="' + k + '"></script>'); [...p.html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].forEach((m) => expect(/^https?:/.test(m[1]) || fs.existsSync(path.join(team, k, m[1])), m[1]).toBe(true));
  });
  it('ทุก id ที่โค้ดเรียกมีจริง', () => {
    const ids = new Set([...(p.html + p.all).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]).concat((/PARTS = \[([^\]]*)\]/.exec(p.all) || ['', ''])[1].split(',').map((x) => 'f-' + x.trim().replace(/'/g, '')))), used = [...p.all.matchAll(/\$\('([\w-]+)'\)|\bput\('([\w-]+)'/g)].map((m) => m[1] || m[2]); expect(used.length).toBeGreaterThan(10); expect([...new Set(used)].filter((i) => !ids.has(i))).toEqual([]);
  });
  it('ทุกปุ่มมีตัวรับ', () => {
    const acts = new Set([...(p.html + p.all).matchAll(/data-a="([a-z0-9]+)"|\bbtn\((?:[^,()']* \? )?'([a-z0-9]+)'/g)].map((m) => m[1] || m[2])); expect(acts.size).toBeGreaterThan(15);
    const own = p.js + docs + fix; expect([...acts].filter((a) => !new RegExp('\\b' + a + ': (async |A\\.sure|sure)?\\(|\\b' + a + ': sure|[{,] ' + a + '[,}]|ACT\\.' + a + ' =|dataset\\.a === \'' + a + '\'|data-a=' + a + '\\]|\\b' + a + ':').test(own))).toEqual([]);
  });
});

describe('ทั้งสองหน้า', () => {
  it('ไม่มีกล่องเด้งของเบราว์เซอร์ ไม่ใช้คำสั่งที่เครื่องเก่าไม่รู้จัก ไม่มีกุญแจ', () => {
    expect(src).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(bare(src)).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/); expect(src + PAGE.orders.html + PAGE.files.html).not.toMatch(/service_role|sb_secret|eyJ[A-Za-z0-9_-]{20}|@gmail|https:\/\/[a-z]+\.supabase\.co/);
  });
  it('ชื่อ เบอร์ ที่อยู่ลูกค้าไม่ถูกจดลงเครื่อง: ที่จำในเครื่องมีแค่ตั้งค่าการพิมพ์ แบบของรายการ กับเลขออเดอร์ที่ปักหมุด', () => {
    const w = [...src.matchAll(/(local|session)Storage\.setItem\((\w+)/g)].map((m) => m[1] + ':' + m[2]); expect(w).toEqual(['local:SET', 'local:LOOK', 'local:PIN']); expect(PAGE.orders.js).toContain("LOOK = 'wms:team:odLook'"); expect(docs).toMatch(/SET = 'wms:team:/); expect(way).toMatch(/PIN = 'wms:team:/); expect(way).toContain('G.localStorage.setItem(PIN, JSON.stringify(m))'); expect(PAGE.orders.js).toContain('pin.flip(d.k)'); expect(src).not.toMatch(/fetch\(|XMLHttp|sendBeacon/);
  });
  it('ชื่อเมนูที่หัวหน้าติ๊กคุมสิทธิ์ตรงกับประตู · คลังทำได้เองทุกอย่างโดยไม่ต้องรอโลจิส · คนดูอย่างเดียวทำอะไรไม่ได้', () => {
    expect(base).toContain("send: own ? staff : has('send')"); expect(base).toContain("van: own ? staff : has('truck')"); expect(base).toContain("tell: own ? A.lead : has('tell')"); expect(base).toContain('act: own && staff'); expect(base).toContain("clip: own ? staff : has('clip')");
    const gate = read('team-gate.js'), db = read('team-db.js'), ids = [...db.match(/LOGIS_IDS = \[[^\]]*\];/)[0].matchAll(/'([a-z]+)'/g)].map((m) => m[1]); expect(ids.sort()).toEqual(['clip', 'pick', 'send', 'stat', 'tag', 'tell', 'truck']); ids.forEach((m) => expect(gate, m).toContain("'" + m + "'"));
  });
  it('ไม่มีตัวเลขแยกรายคน · เตือนไม่ทันรถนับทั้งทีม', () => { expect(bare(src)).not.toMatch(/อันดับ|เร็วที่สุด|ใบต่อชั่วโมง|ใบ\/ชม/); expect(PAGE.orders.js).toContain('p = C.pace(A.db.L, A.now()); if (!p.hour) return o;'); });
});

describe('ติดอยู่: เรื่องที่ไม่ใช่ออเดอร์', () => {
  const js = PAGE.orders.js;
  it('ไฟล์ยังไม่มา ไฟล์จากลิงก์ เลขงานขาด ยิงของที่ไม่รู้จัก ย้ายมาอยู่หน้านี้ครบ · วันนี้ไม่มี / จับคู่ / ไม่ใช่สินค้า เฉพาะหัวหน้ากับหัวหน้ากะ', () => {
    ['C.noFile(', 's.inbox', 'R.gaps(', 's.bars'].forEach((x) => expect(js, x).toContain(x)); expect(js).toContain("(A.lead ? btn('nofk'"); expect(js).toContain("(A.lead ? (l ? '' : btn('match'"); expect(js).toContain('if (!A.own || day() !== A.today() || st.from || st.q) return [];');
  });
  it('พิมพ์เองกับวางแชทใช้ช่องเดียว · เลื่อน / ยกเลิกมีหน้ายืนยันก่อนเสมอ', () => { expect(js).toMatch(/docancel: /); expect(js).toMatch(/dopost: /); expect(js).toContain("btn('docancel', n > 1 ? 'ยกเลิก ' + n + ' ออเดอร์' : 'ยกเลิกออเดอร์นี้'"); expect(js).toContain('เก็บไว้'); });
});

describe('แก้ออเดอร์ในหน้าเดียว (ord-form.js)', () => {
  const app = read('orders/ord-app.js');
  it('แก้ได้เฉพาะคนที่มีสิทธิ์ · ของ ผู้รับ รถ อยู่ฟอร์มเดียว ไม่มีฟอร์มเก่าเหลือ · แก้ค้างอยู่ปิดไม่ได้โดยไม่รู้ตัว', () => {
    expect(form).toContain('if (!x || !A.can.fix) return;'); expect(app).toContain("A.can.fix && (ce.items || ce.who || ce.truck) ? btn('edit', 'แก้ไข', k)"); expect(app).not.toMatch(/addrForm|saveAddr|drawBoxes|O\.rebox/);
    expect(app.match(/if \(!Fm\.leave\(\)\) return;/g)).toHaveLength(1); expect(app).toMatch(/function show\([^)]*\) \{\s*if \(!Fm\.leave\(\)\) return;/); expect(app).toContain('if (st.open) ACT.shut();'); expect(form).toContain("G.addEventListener('beforeunload'");
  });
  it('คำที่ตกลงกับผู้ใช้ไว้ · แก้ชนกันดึงของใหม่แล้วลองให้เอง ทั้งหน้าออเดอร์และหน้าวางไฟล์', () => {
    ['ยังไม่ได้เปลี่ยนอะไร', 'ไม่มีในรายการสินค้า', 'บันทึกแล้ว น้องคลังเห็นของใหม่ทันที', 'บันทึกแล้ว ใบเก่าใช้ไม่ได้ ต้องพิมพ์ใหม่', 'บันทึกแล้ว เรื่องไปรอที่ ติดอยู่ ของหัวหน้าคลัง', 'ไม่แก้แล้ว', 'เอากลับ', 'พิมพ์ชื่อหรือรหัส', 'จะเปลี่ยน: '].forEach((t) => expect(form, t).toContain(t)); expect(app).toContain('ประวัติการแก้');
    expect(form).toContain("e.code !== 'P0409'"); expect(PAGE.files.js).toContain("e.code !== 'P0409'"); expect(PAGE.files.js).toContain("['kept', 'เคยแก้ที่หน้าออเดอร์ คงตามที่แก้', 'ok']");
  });
});

describe('จอและกระดาษ', () => {
  it('คลาสของทั้งสองหน้าอยู่ใต้ .od (หน้าออเดอร์ .oo) ไม่ไปทับหน้าอื่นหรือกระดาษ', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(media|page|container)[^{]*\{/g, '').split('}').map((x) => x.split('{')[0].trim()).filter(Boolean); const loose = rules.flatMap((x) => x.split(',')).map((x) => x.trim()).filter((x) => x && !/^(\[hidden\]$|\.od|\.oo |html|:root|body|#[pv]-|\.od-|#o-|#f-|@)/.test(x)); expect(loose).toEqual([]);
  });
  it('สองหน้าชิดขอบจอ มีชื่อหน้า ปุ่มข้ามคีย์บอร์ดมองเห็น', () => { every.forEach((k) => { expect(PAGE[k].html).toMatch(/<title>[^<]+— Outbound Team<\/title>/); expect(PAGE[k].html).toMatch(/lang="th"/); }); expect(css).toMatch(/:focus-visible/); });
  it('จอโน้ตบุ๊กเล็ก (เมนูล่างขึ้นตั้งแต่ 1023 ลงมา) แถบปุ่มลอยเหนือเมนู ไม่โดนบัง', () => {
    const m = read('orders/orders.css').split('@media (min-width:761px) and (max-width:1023px){')[1].split('\n}')[0]; ['.od .pk{bottom:calc(84px', '.od .ft{bottom:calc(68px', '.od .toast{bottom:calc(92px'].forEach((s) => expect(m).toContain(s));
  });
});
