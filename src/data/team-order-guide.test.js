/** public/team/orders/ord-guide.js + ord-jump.js + ord-day.js — น้องกล่องบอกจังหวะ ยิงแล้วเด้งไปหา ปิดวัน (ข้อมูลสมมติทั้งหมด) */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
/* ท่อนวาดรูปของ ord-day.js ต้องมีหน้าเว็บ ที่นี่ใช้ตัวแทนเปล่า ๆ */
const page = { hidden: false, querySelector: () => null, fonts: { load: async () => [] }, createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }), toBlob: (f) => f(null) }) }; globalThis.Image = class { set src(v) { this.onerror(); } };
for (const f of ['wms-phone', 'wms-truck', 'team/scan/scan-core', 'team/scan/scan-read', 'team/scan/scan-key', 'team/truck/truck-read', 'team/orders/ord-core', 'team/orders/ord-track', 'team/orders/ord-line', 'team/orders/ord-base', 'team/orders/ord-race', 'team/orders/ord-guide', 'team/orders/ord-jump', 'team/orders/ord-day']) { if (/ord-day/.test(f)) globalThis.document = page; await import('../../public/' + f + '.js'); }

const C = globalThis.ScanCore, Gd = globalThis.OrdGuide, J = globalThis.OrdJump, Dy = globalThis.OrdDay, T = '2027-01-04', at = (h) => Date.parse(T + 'T' + h + ':00+07:00'), iso = (h, d) => new Date(Date.parse((d || T) + 'T' + h + ':00+07:00')).toISOString();
const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8'), app = read('orders/ord-app.js'), src = ['guide', 'jump', 'day'].map((f) => read('orders/ord-' + f + '.js')), css = read('orders/orders.css');
const CARS = [{ car: 'KEX', t: '15:00', cut: '14:00', m: 180 }, { car: 'Best', t: '16:00', cut: '14:00', m: 240 }, { car: 'รถบริษัท', t: '08:00', cut: '17:00', m: -240, eve: true }];
let n = 0; const o = (x) => { const st = (x && x.st) || 'wait', live = !['cancel', 'post', 'erp'].includes(st); return { k: 'K' + ++n, so: 'SO' + n, car: 'KEX', st, live, left: live && st !== 'done', need: [], lab: { k: 'ok' }, L: [], items: [{ s: 'A', q: 2 }], day: T, at: st === 'done' ? iso('11:00') : '', ...x }; };
const need = (k, w, t) => ({ need: [{ k, w, t }] }), many = (c, x) => Array.from({ length: c }, () => o(x));
const ask = (list, x) => Gd.next({ own: true, list, eve: [], extra: [], fate: {}, lag: () => ({ k: 'no', say: '' }), cars: CARS, lab: () => true, now: at('12:00'), ...x });

describe('น้องกล่องบอกจังหวะ', () => {
  it('กล่องที่ห้ามออกมาก่อนทุกเรื่อง แม้มีเจ้าที่ไม่ทันรถ', () => { const r = ask([o({ st: 'done', ...need('pull', 'คลัง', 'ยกเลิกหลังแพ็กแล้ว') }), o()], { fate: { KEX: { short: 9 } } }); expect(r).toMatchObject({ k: 'stop', t: 'หยุดก่อน 1 ออเดอร์', s: 'ยกเลิกหลังแพ็กแล้ว', c: 'bad', v: 'need' }); });
  it('หลายเรื่องปนกัน บอกว่าเป็นตัวอย่าง', () => expect(ask([o(need('hold', 'คลัง', 'พักไว้')), o(need('hold', 'คลัง', 'พักไว้')), o(need('diff', 'คลัง', 'ใบไม่ตรง'))])).toMatchObject({ t: 'รอคลังกด 3 ออเดอร์', s: 'เช่น พักไว้' }));
  it('อาจไม่ทัน = พาไปใบที่ยังไม่พิมพ์ก่อน · พิมพ์หมดแล้ว = พาไปที่เหลือของเจ้านั้น', () => {
    const l = many(3).concat(many(2, { lab: { k: 'no' } })), f = { fate: { KEX: { short: 4 } } }; expect(ask(l, f)).toMatchObject({ k: 'race', t: 'KEX อาจไม่ทัน 4 ใบ', s: 'เริ่มจาก 2 ออเดอร์ที่ยังไม่ได้พิมพ์ใบ', b: 'ดู 2 ออเดอร์นี้', v: 'lab', car: 'KEX' });
    expect(ask(many(3), f)).toMatchObject({ s: 'เหลือแพ็กอีก 3 ออเดอร์', v: 'left', car: 'KEX' });
  });
  it('ช้ากว่ารถ พูดเฉพาะตอนการ์ดขนส่งขึ้นสีเตือนเหมือนกัน · รถที่มาก่อนขึ้นก่อน', () => {
    const l = [o(), o({ car: 'Best' })]; expect(ask(l, { lag: (c) => ({ k: 'wr', say: 'ช้ากว่ารถ 5 ใบ ' + c }) })).toMatchObject({ k: 'race', car: 'KEX' }); expect(ask(l, { lag: () => ({ k: 'no', say: 'ช้ากว่ารถ 5 ใบ' }) }).k).toBe('go'); expect(app).toContain("t: (FT[car] || {}).t || '', ok: !!((FT[car] || {}).v || {}).ok })");
  });
  it('เลยเวลารถแล้ว แก้ไม่ทันแล้ว จึงมาหลังเรื่องที่ยังกดได้', () => { const f = { fate: { KEX: { late: true } } }; expect(ask([o()], f)).toMatchObject({ k: 'late', t: 'KEX เลยเวลารถแล้ว' }); expect(ask([o(), o(need('hold', 'คลัง', 'พักไว้'))], f)).toMatchObject({ k: 'mine', t: 'รอคลังกด 1 ออเดอร์', s: 'พักไว้' }); });
  it('โลจิสเห็นเรื่องของตัวเอง ไม่เห็นคำเตือนความเร็วของคลัง', () => { const l = [o(need('data', 'โลจิส', 'ไม่มีจำนวน')), o()], f = { fate: { KEX: { short: 4 } } }; expect(ask(l, { ...f, own: false })).toMatchObject({ k: 'mine', t: 'รอโลจิสกด 1 ออเดอร์' }); expect(ask(l)).toMatchObject({ k: 'wait', t: 'รอโลจิส 1 ออเดอร์' }); });
  it('เรื่องที่ไม่ใช่ออเดอร์: ยังไม่มีไฟล์ บอกชื่อขนส่งด้วย · ยังไม่มีไฟล์ = ยังไม่ใช่แพ็กครบ', () => expect(ask(many(2, { st: 'done' }), { now: at('18:00'), extra: [{ a: 'Best', t: 'ยังไม่มีไฟล์วันนี้' }] })).toMatchObject({ k: 'mine', t: 'มี 1 เรื่องรอดู', s: 'Best ยังไม่มีไฟล์วันนี้' }));
  it('พิมพ์ใบไม่ได้ = ไม่ชวนพิมพ์ · รอ PDF ทั้งหมด = บอกให้วาง PDF', () => { const l = many(2, { lab: { k: 'pdf' } }); expect(ask(l)).toMatchObject({ k: 'lab', s: 'วาง PDF ก่อน แล้วพิมพ์ได้เลย', v: 'lab' }); expect(ask(l, { lab: () => false }).k).toBe('go'); });
  it('บอกว่าทุกเจ้าทันรถ ต่อเมื่อรู้ความเร็วครบทุกเจ้าที่ยังเหลือ', () => { const l = [o(), o({ car: 'Best' })]; expect(ask(l, { fate: { KEX: { v: { ok: true } } } }).t).toBe('ไม่มีเรื่องค้าง'); expect(ask(l, { fate: { KEX: { v: { ok: true } }, Best: { v: { ok: true } } } }).t).toBe('ทุกเจ้าทันรถ'); });
  it('ครบก่อนตัดรอบ = ครบที่มี · ครบหลังตัดรอบทุกเจ้า = ปิดวัน', () => {
    const l = many(4, { st: 'done' }); expect(ask(l)).toMatchObject({ k: 'full', s: 'อาจมีไฟล์เพิ่มก่อนตัดรอบ 14:00', b: '' }); expect(ask(l, { now: at('15:00') })).toMatchObject({ k: 'full', s: 'อาจมีไฟล์เพิ่มก่อนตัดรอบ 17:00', b: 'ดูสรุปวัน', v: 'day' }); expect(ask(l, { now: at('17:30') })).toMatchObject({ k: 'done', t: 'แพ็กครบทุกเจ้าแล้ว 4 ออเดอร์', c: 'ok', v: 'day' });
  });
  it('ของรถพรุ่งนี้เช้ายังไม่ครบ = ยังไม่ปิดวัน · แพ็กครบแล้วไม่ต้องรอตัดรอบของรถนั้น', () => {
    const l = many(4, { st: 'done' }), e = (st) => [o({ car: 'รถบริษัท', day: '2027-01-05', st })]; expect(ask(l, { now: at('15:00'), eve: e('wait') })).toMatchObject({ k: 'eve', t: 'งานวันนี้แพ็กครบแล้ว', s: 'เหลือรถบริษัทพรุ่งนี้เช้าอีก 1 ออเดอร์', v: 'eve', car: 'รถบริษัท' }); expect(ask(l, { now: at('15:00'), eve: e('done') }).k).toBe('done');
  });
  it('ยังไม่มีไฟล์ = หลับ · มีแต่ยกเลิกหรือเลื่อน = ไม่ต้องพูด', () => { expect(ask([])).toMatchObject({ k: 'none', m: 'zz', t: 'ยังไม่มีไฟล์เข้า', b: '' }); expect(ask(many(2, { st: 'cancel' }))).toBe(null); });
  it('แถบมีรูปที่มีจริงทุกท่า ปุ่มในแถบไม่ทึบ เว้นแต่ปุ่มส่ง Inventory ที่เป็นปุ่มหลักของจอตอนนั้น', () => {
    [...src[0].matchAll(/'(\.\.\/[^']+\.(?:png|webp))'/g)].forEach((m) => expect(fs.existsSync(path.join(team, 'orders', m[1])), m[1]).toBe(true));
    const d = ask(many(1, { st: 'done' }), { now: at('18:00') }); expect(Gd.html(d, { inv: true, pri: true }).match(/\bpri\b/g)).toHaveLength(1); expect(Gd.html(d, {})).not.toContain('data-a="inv"'); expect(Gd.html(d, {})).not.toMatch(/\bpri\b/); expect(Gd.html(ask([o()]), { inv: true })).not.toContain('data-a="inv"'); expect(Gd.html(null)).toBe('');
  });
  it('อยู่เฉพาะตอนดูงานวันนี้ทั้งหมด ไม่ซ้ำกับแถบเดิม', () => { expect(app).toContain('if (day() !== A.today() || st.from || st.q || st.car) return null;'); expect(app).toContain("g = st.view === 'all' ? g0 : null"); expect(app).toContain("!(g && g.k === 'eve')) h += eve();"); });
});

describe('ยิงแล้วเด้งไปหา', () => {
  const P = { BED9990000022: { n: 'ที่นอน ตัวอย่าง A 6 ฟุต' }, FRE9990000039: { n: 'หมอน ตัวอย่าง B' } }, L = (id, x) => ({ id, code: id, so: id, car: 'KEX', day: T, items: [{ s: 'FRE9990000039', q: 1 }], in_at: iso('09:00'), ...x });
  const labels = [L('TRKEX0000001', { so: 'SO-1001' }), L('TRBEST000001', { so: 'SO-1002', car: 'Best' }), L('TRBEST000002', { so: 'SO-1002', car: 'Best' }), L('BI-7001', { car: 'Business Idea' }), L('BI-7001#2', { code: 'BI-7001', so: 'BI-7001', car: 'Business Idea' })], db = C.create({ products: P, labels });
  const list = globalThis.OrdCore.build({ db, ords: new Map(), prints: new Map(), pdfs: [], notes: [], today: T, own: true, cust: true }).list, go = (c, l) => J.at(db, l || list, c);
  it('ยิง Tracking เลขออเดอร์ หรือ QR ต่อกล่อง ไปถึงออเดอร์เดียวกัน · ตัวพิมพ์เล็กก็ได้', () => { expect(go('TRKEX0000001').o.so).toBe('SO-1001'); expect(go('so-1001').o.so).toBe('SO-1001'); expect(go('TRBEST000002').o.so).toBe('SO-1002'); expect(go('BI-7001-B2').o.so).toBe('BI-7001'); });
  it('เลขเดียวสองออเดอร์: เอาใบที่ยังต้องส่ง · เหลือมากกว่าหนึ่งให้เลือกเอง', () => { const a = { ...list[0], so: 'DUP-1', L: [], live: false }, b = { ...a, k: 'b', live: true }, c = { ...a, k: 'c', live: true }; expect(go('DUP-1', [a, b]).o.k).toBe('b'); expect(go('DUP-1', [b, c])).toEqual({ q: 'DUP-1', t: 'เลขนี้มี 2 ออเดอร์' }); expect(go('DUP-1', [a]).o).toBe(a); });
  it('บาร์โค้ดสินค้า = ออเดอร์ที่มีของชิ้นนั้น · ไม่มีใครใช้ก็บอก', () => { expect(go('FRE9990000039')).toEqual({ q: 'FRE9990000039', t: 'ออเดอร์ที่มี หมอน ตัวอย่าง B' }); expect(go('BED9990000022')).toEqual({ t: 'ที่นอน ตัวอย่าง A 6 ฟุต ไม่มีออเดอร์ไหนใช้' }); });
  it('ไม่รู้จัก = ใส่ช่องค้นหาให้ (มีปุ่มหาในออเดอร์เก่า) · อ่านไม่ครบ หรือสั้นเกิน ไม่ทำอะไรมั่ว', () => { expect(go('ZZ99887766')).toEqual({ q: 'ZZ99887766', t: '' }); expect(go('TRKEX0000')).toEqual({ t: 'อ่านเลขไม่ครบ ยิงใหม่อีกครั้ง' }); expect(go('AB')).toEqual({}); });
  it('คนพิมพ์เองไม่เด้ง เครื่องยิงเด้ง · จอสัมผัสไม่แย่งช่องรับ', () => {
    let f = null; const keep = globalThis.ScanKey, dk = globalThis.document, on = vi.fn(); globalThis.ScanKey = { listen: (x) => { f = x; return {}; } }; globalThis.document = { createElement: () => ({}) }; J.listen({ live: () => true, on });
    f.on('SO-1001', { ms: 2100 }); expect(on).not.toHaveBeenCalled(); f.on('SO-1001', { ms: 90 }); expect(on).toHaveBeenCalledWith('SO-1001'); expect(f.grab()).toBe(false); globalThis.matchMedia = () => ({ matches: true }); expect(J.listen({ live: () => true, on })).toBe(null); delete globalThis.matchMedia; globalThis.ScanKey = keep; globalThis.document = dk;
  });
  it('ดูอย่างเดียว: ไม่ส่งอะไรเข้าฐาน · กล่องถามเปิดอยู่ไม่ทำงาน · แก้ค้างอยู่ไม่ทิ้ง', () => { const b = app.slice(app.indexOf('function jump('), app.indexOf('function q0()')); expect(b).not.toMatch(/emit|A\.run|A\.box/); expect(b).toContain('if (Fm.on(st.open) && !Fm.leave()) return;'); expect(app).toContain("Jp.listen({ live: () => A.ready() && !D.hidden && !D.querySelector('dialog[open]'), on: jump })"); });
});

describe('ปิดวัน', () => {
  const sum = (l, e, t) => Dy.sum(l, e || [], { today: t || T, cars: CARS });
  it('แต่ละเจ้าครบกี่โมง ก่อนรถเท่าไร · เลยเวลารถก็บอกตามจริง', () => { const r = sum([...many(2, { st: 'done', at: iso('13:10') }), o({ st: 'done', car: 'Best', at: iso('16:20') })]); expect(r).toMatchObject({ n: 3, q: 6, ok: true }); expect(r.rows).toEqual([{ c: 'KEX', n: 2, late: false, s: 'ครบ 13:10 ก่อนรถ 1 ชม. 50 นาที' }, { c: 'Best', n: 1, late: true, s: 'ครบ 16:20 หลังเวลารถ 20 นาที' }]); });
  it('รถที่ออกพรุ่งนี้เช้าเป็นแถวของตัวเอง ไม่รวมในยอดวันนี้ · รอบเช้านี้ที่แพ็กเมื่อวานไม่เทียบเวลารถ', () => {
    const e = (st) => [o({ car: 'รถบริษัท', day: '2027-01-05', st })], van = o({ car: 'รถบริษัท', st: 'done', at: iso('17:30', '2027-01-03') }); expect(sum([van], e('done')).rows).toEqual([{ c: 'รถบริษัท', n: 1, late: false, s: 'ครบ ' + C.dm('2027-01-03') + ' 17:30' }, { c: 'รถบริษัทพรุ่งนี้', n: 1, late: false, s: 'พร้อมขึ้นรถ 08:00' }]); expect(sum([van], e('done')).n).toBe(1);
    const w = sum([van], e('wait')); expect(w.ok).toBe(false); expect(w.rows[1].s).toBe('เหลือแพ็ก 1');
  });
  it('ยกเลิก เลื่อน นับแยก ไม่รวมเลขที่ไฟล์ยังไม่เข้า', () => expect(sum([o({ st: 'done' }), o({ st: 'cancel' }), o({ st: 'post' }), o({ st: 'cancel', ghost: {} })])).toMatchObject({ n: 1, post: 1, off: 1 }));
  it('คำบอกเวลา', () => { expect([0, 5, 60, 95].map(Dy.span)).toEqual(['0 นาที', '5 นาที', '1 ชม.', '1 ชม. 35 นาที']); });
  it('เด้งเองครั้งเดียว เฉพาะตอนที่เพิ่งครบต่อหน้า · เปิดหน้ามาครบอยู่แล้วไม่เด้ง · กำลังทำอย่างอื่นรอก่อน', () => {
    const run = (steps, own = true) => { let busy = false; const dlg = vi.fn(), A = { own, can: {}, today: () => T, cars: () => CARS, dlg, esc: (s) => s, btn: () => '' }, d = Dy.create(A, { lists: () => [[], []], busy: () => busy }), out = []; steps.forEach(([full, b]) => { busy = !!b; d.check(full); out.push(dlg.mock.calls.length); }); return out; };
    page.hidden = true; expect(run([[false], [true]])).toEqual([0, 0]); page.hidden = false;
    expect(run([[true], [true]])).toEqual([0, 0]); expect(run([[false], [true], [true], [false], [true]])).toEqual([0, 1, 1, 1, 1]); expect(run([[false], [true, true], [true, true], [true]])).toEqual([0, 0, 0, 1]); expect(run([[false], [true, true], [false], [false]])).toEqual([0, 0, 0, 0]); expect(run([[false], [true]], false)).toEqual([0, 0]);
  });
});

describe('ข้อห้ามร่วม', () => {
  it('ไม่มีชื่อคน อันดับ ความเร็วต่อคน · ไม่จดอะไรลงเครื่อง ไม่ส่งไปไหน · เครื่องเก่าอ่านได้', () => src.forEach((s) => { const b = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); expect(b).not.toMatch(/อันดับ|เร็วที่สุด|\.sn\b|\.who\b|localStorage|sessionStorage|fetch\(|sendBeacon/); expect(b).not.toMatch(/[\w)\]]\?\.[a-zA-Z[(]|\?\?/); expect(b).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(/m); expect(s).not.toContain('\r'); }));
  it('ปุ่มมีตัวรับ · คลาสใหม่อยู่ใต้ .oo และหยุดขยับเมื่อเครื่องตั้งลดการเคลื่อนไหว', () => { expect(app).toContain('nudge: (d) =>'); expect(app).toContain('Object.assign(ACT, Dy.act)'); expect(src[2]).toContain('act: { dayimg: give }'); ['gd', 'hit', 'dyp', 'dyr'].forEach((c) => { expect(css).toContain('.oo .' + c); expect(css).not.toMatch(new RegExp('(^|[},])\\.' + c + '\\b', 'm')); }); expect(css.slice(css.lastIndexOf('@media (prefers-reduced-motion'))).toContain('.oo .gd.pop img,.oo .hit,.oo .dyp{animation:none}.oo .dyr{display:none}'); });
});
