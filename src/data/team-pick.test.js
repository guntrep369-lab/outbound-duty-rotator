// หน้าหยิบของ public/team/pick/ — กติกาจุดพิมพ์ (ใบไหนพิมพ์ ใบไหนไม่ออก ต้องคืนอะไร) และของที่ห้ามหลุดในหน้าเว็บ
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
for (const f of ['wms-phone', 'wms-truck', 'wms-pick', 'team/scan/scan-core', 'team/scan/scan-read', 'team/scan/scan-pick', 'team/truck/truck-read', 'team/orders/ord-core', 'team/pick/pick-core']) await import('../../public/' + f + '.js');

const C = globalThis.ScanCore, P = globalThis.ScanPick, O = globalThis.OrdCore, K = globalThis.PickCore, BI = 'Business Idea', VAN = 'รถบริษัท', T = '2026-12-26';
const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8').replace(/\r\n/g, '\n');
const html = read('pick/index.html'), css = read('pick/pick.css'), sheet = read('pick/pick-sheet.js'), ed = read('pick/pick-edit.js'), desk = read('pick/pick-desk.js'), app = read('pick/pick-app.js'), core = read('pick/pick-core.js'), src = sheet + ed + desk + app + core + read('pick/pick-strat.js');
const ITEMS = { BED6: 'ที่นอน รุ่น A 6 ฟุต', BED5: 'ที่นอน รุ่น A 5 ฟุต', PIL: 'หมอน รุ่น B', BOL: 'หมอนข้าง รุ่น C' };
const U = (id, car, i, o) => ({ id, code: id, so: id, car, day: T, st: 'wait', items: Object.entries(i).map(([s, q]) => ({ s, q })), ...o });
const PDF = (codes) => [{ id: 'f1', at: T + 'T01:00:00Z', pages: codes.map((c, i) => ({ n: i + 1, c, s: ['BED6'], ...(c[0] === 'K' ? { k: 'KEX', i: 1, o: 1 } : {}) })) }];
const PEOPLE = { cust: 'คุณ ก', phones: ['081-111-1111'], addr: '1/2 ม.3 ต.ก อ.ข กรุงเทพ 10110' };
/** ระบบหนึ่งชุด: ใบปะหน้า L · PDF ที่เข้าแล้ว · ใบหยิบ sheets [{kind, labs}] */
function make(L, o) {
  o = o || {}; const db = C.create({ products: Object.fromEntries(Object.keys(ITEMS).map((s) => [s, { n: ITEMS[s] }])), labels: L }); const picks = (o.sheets || []).map((s, i) => ({ id: 'p' + (i + 1), day: T, no: i + 1, at: T + 'T02:00:00Z', x: { cars: [], trucks: [], day: T, g: '' }, ...s }));
  picks.filter((p) => !p.off).forEach((p) => Object.keys(p.labs).forEach((id) => { const u = C.byId(db, id); if (u) { u.pk = u.pk || {}; Object.keys(p.labs[id]).forEach((s) => { u.pk[s] = (u.pk[s] || 0) + p.labs[id][s]; }); } }));
  const ords = new Map(L.filter((u) => u.car === BI || u.car === VAN).map((u) => [u.car + '|' + u.so, { k: u.car + '|' + u.so, car: u.car, so: u.so, day: T, at: T, d: o.bare ? undefined : u.car === VAN ? { p: [{ n: [], s: PEOPLE }] } : PEOPLE }])), prints = new Map();
  return { db, picks, prints, cust: o.cust !== false, today: T, me: 'me', view: O.build({ db, ords, prints, pdfs: PDF(o.pdf || []), notes: [], own: true, cust: o.cust !== false, today: T }) };
}
const by = (r) => Object.fromEntries(r.rows.map((x) => [x.id, x.k]));
/** พิมพ์แล้ว: จดลายนิ้วมือของใบเหมือนที่หน้าจอทำ */
const printed = (S, r) => r.rows.filter((x) => x.k === 'go').forEach((x) => S.prints.set('lab:' + x.id, { s: O.sig(x.o, x.b, x.i), at: T + 'T03:00:00Z' }));

describe('ใบหยิบหนึ่งใบมีใบปะหน้าอะไรบ้าง', () => {
  const L = () => [U('B1', 'Best', { BED6: 1 }), U('B2', 'Best', { BED6: 1 }), U('K1', 'KEX', { BED5: 1 }), U('V1', VAN, { BED6: 1 }, { truck: 'รถ 1', lab: 'T' }), U('I1', BI, { BED6: 1 }, { note: 'ใส่กล่อง M' })];
  const all = { kind: 'big', labs: { B1: { BED6: 1 }, B2: { BED6: 1 }, K1: { BED5: 1 }, V1: { BED6: 1 }, I1: { BED6: 1 } } };
  it('ออกเฉพาะใบของใบหยิบนั้น · KEX กับ Best ที่ PDF ยังไม่มารอก่อน · เรียงตามขนส่งแบบเดียวกับที่พิมพ์ออกมา', () => {
    const S = make([...L(), U('B9', 'Best', { BED6: 1 })], { pdf: ['B1', 'B9'], sheets: [all] }), r = K.read(S, S.picks[0]);
    expect(by(r)).toEqual({ I1: 'go', V1: 'go', B1: 'go', B2: 'pdf', K1: 'pdf' }); expect(r.rows.map((x) => x.u.car)).toEqual([BI, VAN, 'KEX', 'Best', 'Best']); expect(r).toMatchObject({ all: 5, out: 0, more: [], back: [] }); expect(r.rows.find((x) => x.id === 'K1').t).toBe('รอ PDF จาก KEX');
  });
  it('ยิงซ้ำไม่พิมพ์ซ้ำ · PDF มาทีหลังออกเฉพาะใบที่ขาด · แก้ออเดอร์หลังพิมพ์ = ใบเก่า ไม่พิมพ์ทับเอง', () => {
    const S = make(L(), { pdf: ['B1'], sheets: [all] }); printed(S, K.read(S, S.picks[0])); let r = K.read(S, S.picks[0]); expect(r.n).toMatchObject({ go: 0, same: 3, pdf: 2 }); expect(r.out).toBe(3);
    const N = make(L(), { pdf: ['B1', 'B2', 'K1'], sheets: [all] }); S.prints.forEach((v, k) => N.prints.set(k, v)); r = K.read(N, N.picks[0]); expect(r.rows.filter((x) => x.k === 'go').map((x) => x.id).sort()).toEqual(['B2', 'K1']);
  });
  it('ยกเลิก / เลื่อนหลังออกใบ: ใบนั้นไม่ออก บอกว่าต้องคืนอะไร · ของเพิ่มในออเดอร์ บอกว่าต้องหยิบเพิ่ม', () => {
    const S = make([U('V1', VAN, { BED6: 1 }, { st: 'cancel', truck: 'รถ 1' }), U('V2', VAN, { BED6: 1 }, { st: 'post', to_day: '2026-12-28', truck: 'รถ 1' }), U('V3', VAN, { BED6: 3 }, { truck: 'รถ 1' })], { sheets: [{ kind: 'big', labs: { V1: { BED6: 1 }, V2: { BED6: 1 }, V3: { BED6: 1 } } }] }), r = K.read(S, S.picks[0]);
    expect(by(r)).toEqual({ V1: 'off', V2: 'off', V3: 'go' }); expect(r.back).toEqual([{ s: 'BED6', q: 2, why: ['V1', 'V2'] }]); expect(r.more).toEqual([{ s: 'BED6', q: 2 }]); expect(r.all).toBe(1);
  });
  it('ใบปะหน้าที่มีทั้งที่นอนและของชิ้นเล็ก ออกครั้งเดียวที่ใบหยิบที่นอน · ใบหยิบที่นอนถูกยกเลิก ของเล็กพิมพ์เองได้', () => {
    const mk = (off) => { const S = make([U('V1', VAN, { BED6: 1, PIL: 2 }, { truck: 'รถ 1' })], { sheets: [{ kind: 'big', labs: { V1: { BED6: 1 } }, off }, { kind: 'small', labs: { V1: { PIL: 2 } } }] }); return [S, K.read(S, S.picks[0]), K.read(S, S.picks[1])]; };
    const [, a, b] = mk(false); expect(by(a)).toEqual({ V1: 'go' }); expect(b.rows[0]).toMatchObject({ k: 'with' }); expect(P.num(b.rows[0].m)).toBe('PK2612-01'); expect(b.all).toBe(0); expect(by(mk(true)[2])).toEqual({ V1: 'go' });
  });
  it('ใบแบบใหม่ (mix) ถือทั้งกล่อง: ของเพิ่มทุกชนิดบอกให้หยิบเพิ่ม · กล่องที่ใบแบบเก่าถือของเล็กไว้ ออกที่ใบใหม่ใบเดียว', () => {
    const S = make([U('V1', VAN, { BED6: 1, PIL: 2, BOL: 1 }, { truck: 'รถ 1' })], { sheets: [{ kind: 'small', labs: { V1: { PIL: 1 } } }, { kind: 'mix', labs: { V1: { BED6: 1, PIL: 1 } } }] }), a = K.read(S, S.picks[0]), b = K.read(S, S.picks[1]);
    expect([by(a), by(b)]).toEqual([{ V1: 'with' }, { V1: 'go' }]); expect(b.more).toEqual([{ s: 'BOL', q: 1 }]); expect(b.rows[0].items).toEqual([{ s: 'BED6', q: 1 }, { s: 'PIL', q: 1 }]);
  });
  it('ที่อยู่ลูกค้าหาย หรือยังไม่บอกขนาดกล่อง ไม่ออกเองเงียบ ๆ · กดพิมพ์ด้วยแล้วออก', () => {
    const S = make([U('V1', VAN, { BED6: 1 }, { truck: 'รถ 1' }), U('I1', BI, { PIL: 2 })], { bare: true, sheets: [{ kind: 'big', labs: { V1: { BED6: 1 } } }, { kind: 'small', labs: { I1: { PIL: 2 } } }] });
    expect(K.read(S, S.picks[0]).rows[0]).toMatchObject({ k: 'poor', t: 'ไม่มีที่อยู่ลูกค้า' }); expect(K.read(S, S.picks[1]).rows[0]).toMatchObject({ k: 'poor', t: 'ยังไม่มีขนาดกล่อง' }); expect(by(K.read(S, S.picks[0], { poor: true }))).toEqual({ V1: 'go' });
  });
  it('แพ็กไปแล้วไม่ออกซ้ำ · ใบที่หาไม่เจอในระบบไม่ล้ม', () => {
    const S = make([U('V1', VAN, { BED6: 1 }, { st: 'done', at: T + 'T03:00:00Z', truck: 'รถ 1' })], { sheets: [{ kind: 'big', labs: { V1: { BED6: 1 }, หาย: { BED6: 1 } } }] }), r = K.read(S, S.picks[0]); expect(by(r)).toEqual({ V1: 'done', หาย: 'off' });
  });
});

describe('ยิงของ 1 ชิ้น ออก 1 ใบ', () => {
  const S = make([U('B1', 'Best', { BED6: 1 }), U('B2', 'Best', { BED6: 1 }, { open: 'โต๊ะอื่น' }), U('B3', 'Best', { BED6: 1 }), U('B4', 'Best', { BED6: 1, PIL: 1 }), U('B5', 'Best', { 'BED6#QA': 1 })], { pdf: ['B1', 'B2', 'B3', 'B4', 'B5'], sheets: [{ kind: 'big', labs: { B1: { BED6: 1 }, B2: { BED6: 1 }, B3: { BED6: 1 }, B4: { BED6: 1 }, B5: { 'BED6#QA': 1 } } }] }), rows = K.read(S, S.picks[0]).rows, held = new Set();
  it('ได้ใบละ 1 ชิ้นไม่ซ้ำกัน · ข้ามใบที่โต๊ะอื่นเปิดอยู่ กล่องที่มีหลายชิ้น และของที่เบิกจาก QA (บาร์โค้ดเหมือนของใหม่)', () => {
    const got = []; for (let i = 0; i < 5; i++) { const x = K.next(S, rows, 'BED6', held); if (!x) break; held.add(x.id); got.push(x.id); } expect(got.sort()).toEqual(['B1', 'B3']); expect(K.next(S, rows, 'PIL', new Set())).toBe(null);
    expect(rows.filter((r) => K.one(S, r)).map((r) => r.id).sort()).toEqual(['B1', 'B2', 'B3']);
  });
  it('พิมพ์ก่อน แล้วค่อยจดว่าตรวจ ชื่อเครื่องคือจุดพิมพ์ · เหตุการณ์แบบเดียวกับโต๊ะตรวจ ฐานรับได้', () => {
    const st = C.station('p-1', 'จุดพิมพ์'), no = ['open', 'ok', 'done'].map((k) => C.emit(S.db, st, Date.now(), k, 'B1', k === 'ok' ? { s: 'BED6', n: 1 } : {}).no).filter(Boolean); expect(no).toEqual([]); expect(C.byId(S.db, 'B1')).toMatchObject({ st: 'done', sn: 'จุดพิมพ์' });
    expect(desk.indexOf("if (!z.done.has(x.id))")).toBeGreaterThan(0); expect(desk.indexOf("if (!z.done.has(x.id))")).toBeLessThan(desk.indexOf("['open', 'ok', 'done']")); expect(desk).toContain('ไม่มีวิดีโอของใบนั้น');
  });
});

describe('หน้าเว็บ', () => {
  const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), ids = new Set([...(html + sheet + ed + desk).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  it('ไฟล์ที่โหลดมีจริง ไม่ซ้ำ ตัวกติกามาก่อนตัวหน้า · ผ่านประตูล็อกอินของหน้านี้ · ของที่เปิดต้องมีในแคช', () => {
    list.forEach((f) => expect(fs.existsSync(path.join(team, 'pick', f)), f).toBe(true)); expect(new Set(list).size).toBe(list.length); expect(list.slice(-6)).toEqual(['pick-strat.js', 'pick-core.js', 'pick-edit.js', 'pick-sheet.js', 'pick-desk.js', 'pick-app.js']); expect(html).toContain('data-page="pick"></script>'); [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].forEach((m) => expect(/^https?:/.test(m[1]) || fs.existsSync(path.join(team, 'pick', m[1])), m[1]).toBe(true));
    for (const f of ['ord-base', 'ord-docs', 'ord-core', 'scan-pick', 'scan-snd', 'scan-key']) expect(list.some((x) => x.includes(f)), f).toBe(true);
  });
  it('ทุก id และทุกปุ่มที่โค้ดเรียกมีจริง', () => {
    const used = [...(sheet + ed + desk + app).matchAll(/\$\('([\w-]+)'\)|\bput\('([\w-]+)'/g)].map((m) => m[1] || m[2]); expect(used.length).toBeGreaterThan(20); expect([...new Set(used)].filter((i) => !ids.has(i) && !['v-', 'pk-', 'dlg', 'toast'].includes(i))).toEqual([]);
    const acts = new Set([...(sheet + ed + desk).matchAll(/data-a="([a-z0-9]+)"|\b(?:btn|chip)\((?:\w+ \? )?'([a-z0-9]+)'/g)].map((m) => m[1] || m[2])); expect(acts.size).toBeGreaterThan(45); expect([...acts].filter((a) => !new RegExp('\\b' + a + '(: |,)').test(src))).toEqual([]);
  });
  it('ติ๊กงานได้สามทางและนับรวมกัน · เลือกขนส่งได้ทุกเจ้า หลายเจ้าพร้อมกัน · ที่ติ๊กกับตัวกรองไม่จำข้ามรอบเปิดหน้า กันออกใบผิดงาน · งานที่หายไปถูกเอาออกจากที่ติ๊ก', () => {
    expect(sheet).toContain("WAY = { st: 'กลยุทธ์', set: 'ระบุสินค้า', ord: 'ระบุออเดอร์' }"); expect(sheet).toContain("set = { paper: 'a4', way: 'st', split: 'one' }"); expect(sheet).toContain('O.CARS.concat('); expect(O.CARS.slice().sort()).toEqual(['Best', BI, 'KEX', VAN].sort()); expect(sheet).not.toMatch(/keep\([^)]*sel\b/); expect(sheet).toContain('if (!live.has(i)) sel.delete(i)'); expect(sheet).toContain("h.can.car || h.can.van ? group('ขนส่ง'");
  });
  it('แก้กลยุทธ์ได้เฉพาะหัวหน้ากับหัวหน้ากะ และเมื่อฐานเปิดให้แล้ว · บันทึกทีละอันบนรายการล่าสุด ส่งของเดิมไปเทียบ · มีคนแก้ตัดหน้าดึงใหม่ก่อน', () => {
    expect(sheet.match(/can = A\.lead && rec\(\)/g)).toHaveLength(2); expect(ed).toContain("api.pick({ op: 'strat', l, was: s ? s.l : null }, rev)"); expect(ed).toContain("e.code !== 'P0409'"); expect(ed).toContain('edel: (x, b) => A.sure(b,'); expect(ed).not.toMatch(/localStorage/); expect(css).not.toMatch(/\.pk\{|\.pick\{/);
  });
  it('กดออกใบซ้ำเพราะเน็ตหลุดใช้เลขเดิม · ยกเลิกใบ คืนของ พิมพ์ซ้ำทั้งใบ ต้องกดยืนยัน · ฐานไม่ส่งใบหยิบมา ออกใบไม่ได้แต่ดูยอดได้', () => {
    expect(sheet).toContain('if (!last || last.key !== key)'); expect(sheet).toContain('koff: (x, b) => A.sure('); expect(sheet).toContain('kback: (x, b) => A.sure('); expect(desk).toContain('dall: (x, b) => A.sure('); expect(sheet).toContain("go ? 'kgo' : 'kraw'"); expect(sheet).toContain('rec = () => !!picks()'); expect(sheet).toContain('l.length > S.TOP) return');
  });
  it('ใบหยิบบนกระดาษ: บาร์โค้ดเลขใบที่หัว หัวซ้ำทุกหน้า ใบใหม่ขึ้นหน้าใหม่ · พิมพ์เสร็จคืนขนาดกระดาษ ไม่ไปทับขนาดของใบปะหน้า', () => {
    expect(sheet).toContain('G.ScanKey.bar(no)'); expect(css).toContain('.pk-pp thead{display:table-header-group}'); expect(css).toContain('.pk-pp+.pk-pp{break-before:page}'); expect(css).toContain('html[data-sheet=pick] body>*:not(.pk-print){display:none!important}'); expect(sheet).toContain("$('k-page').textContent = ''"); expect(html.indexOf('id="k-print"')).toBeGreaterThan(html.indexOf('id="toast"'));
  });
  it('ไม่มีกล่องเด้งของเบราว์เซอร์ · ไวยากรณ์ที่เครื่องเก่าเปิดได้ · จำในเครื่องแค่วิธีแบ่งใบกับที่ติ๊ก ไม่มีข้อมูลลูกค้า · ไม่มีตัวเลขรายคน', () => {
    const bare = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''); expect(src).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(bare(src)).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/); expect(src + html).not.toMatch(/service_role|sb_secret|eyJ[A-Za-z0-9_-]{20}|@gmail/); expect(css).not.toMatch(/transition:\s*all/); expect(bare(src)).not.toMatch(/อันดับ|เร็วที่สุด|ใบต่อชั่วโมง/);
    expect([...sheet.matchAll(/keep\((\w+), (\w+)\)/g)].map((m) => m[1] + ':' + m[2]).sort()).toEqual(['KEY:set', 'KEY:set', 'KEY:set', 'TICK:ticks']); expect(src.match(/setItem\(/g)).toHaveLength(2); expect(src).not.toMatch(/fetch\(|XMLHttp|sendBeacon/);
  });
  it('ช่องพิมพ์บอกตัวรับเครื่องยิง · จุดพิมพ์เป็นของคลัง โลจิสไม่เห็นแท็บ · เช็กออเดอร์ล่าสุดก่อนพิมพ์ทุกครั้ง', () => {
    (html + sheet + ed).match(/<(?:input|textarea)[^>]*>/g).filter((t) => !/pk-trap|checkbox/.test(t)).forEach((t) => expect(t).toContain('data-typed')); expect(app).toContain("$('pk-tabs').hidden = !A.own"); expect(app).toContain("tab = A.own && t === 'print' ? 'print' : 'sheet'"); expect(desk).toMatch(/try \{ await pull\(\); \} finally/);
  });
  it('มีในเมนูทั้งทีมคลังและโลจิส · หน้าเดียวกัน', () => { const sh = read('team-shell.js'); expect(sh.match(/id: 'pick', label: 'หยิบของ'/g)).toHaveLength(2); expect(read('team-gate.js')).toContain("pick: ['pick']"); expect(read('team-db.js')).toContain("{ ids: ['pick'], label: 'ออกใบหยิบ' }"); });
});
