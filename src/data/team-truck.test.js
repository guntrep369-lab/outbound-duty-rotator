/** public/team/truck/ — ใบงานรถบริษัท: อ่านเทมเพลต ป้ายติดของ ใบงานคนรถ ข้อความแจ้งงาน · ข้อมูลแต่งขึ้นทั้งหมด */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
globalThis.window = globalThis;
await import('../../public/wms-phone.js'); await import('../../public/wms-truck.js'); await import('../../public/team/scan/scan-core.js'); await import('../../public/team/scan/scan-read.js');
await import('../../public/team/truck/truck-read.js'); await import('../../public/team/truck/truck-docs.js'); await import('../../public/team/truck/truck-demo.js');

const R = globalThis.TruckRead, P = globalThis.TruckDocs, D = '2026-12-26', o = { today: D }, team = path.resolve(__dirname, '../../public/team'), file = (f) => fs.readFileSync(path.join(team, f), 'utf8');
const demo = () => globalThis.TruckDemo.sheet(D), read = (mx) => R.read(mx, o), HEAD = demo()[0];
/** แถวเดียวจากชื่อคอลัมน์ (จำนวนมีสองช่อง: q ของสินค้า gq ของของแถม) */
const row = (v) => { const r = HEAD.map(() => ''); r[1] = D; Object.keys(v).forEach((k) => { r[k === 'q' ? 6 : k === 'gq' ? 8 : HEAD.indexOf(k)] = v[k]; }); return r; };
const base = { ชื่อรถ: 'คัน7 .ก', Sup: 'Lunio', เลขOrder: 'A1', แบรนด์: 'ที่นอน ตัวอย่าง A 6FT (LNO9990000201)', q: 1, ชื่อลูกค้า: 'ลูกค้าตัวอย่าง', 'Phone 1': '0800000001', ที่อยู่: '1 ถ.สมมติ', เวลานัด: '09.00น' };
const of = (...l) => read([HEAD].concat(l.map((v) => row({ ...base, ...v })))), ks = (r) => r.issues.map((x) => x.k + ':' + x.l.join('+'));

describe('อ่านเทมเพลต', () => {
  it('แยกคัน แยกจุด นับของ · งานใหญ่ช่องเดียวหลายคันได้ใบงานทุกคัน แต่ของนับครั้งเดียว', () => {
    const r = read(demo()); expect(r.sum).toEqual({ trucks: 5, stops: 6, orders: 6, jst: 3, beds: 19, gifts: 14, door: 3 }); expect(r.day).toBe(D);
    expect(r.trucks.map((t) => [t.say, t.who, t.team, t.stops.length])).toEqual([['คัน 5', 'สมชาย-สมปอง', 'own', 3], ['คัน 24', 'รถเสริม ตัวอย่าง', 'extra', 2], ['คัน 31', 'ก + ข', 'extra', 1], ['คัน 32', 'ค + ง', 'extra', 1], ['คัน 33', 'จ + ฉ', 'extra', 1]]);
    expect(r.trucks[2].stops[0].joint).toEqual(['คัน 32', 'คัน 33']); expect(r.trucks[0].stops[1].phones).toEqual(['080-0000002', '080-0000012']);
  });
  it('ข้อความเงิน เครื่องรูดบัตร หมายเหตุ อยู่แถวไหนของจุดนั้นก็เก็บครบ (ใบเดิมพิมพ์แค่แถวแรก)', () => {
    const s = read(demo()).trucks[0].stops[1]; expect(s.pays).toEqual(['มัดจำแล้ว', 'ปลายทางรูดเต็ม 12,900 บาท']); expect(s.cards).toEqual(['SCB']); expect(s.notes).toHaveLength(2); expect(s.door).toBe(true);
    expect(read(demo()).trucks[0].stops[0].door).toBe(false);
  });
  it('หาคอลัมน์จากชื่อหัว: สลับหรือแทรกคอลัมน์แล้วผลเหมือนเดิม', () => {
    const mx = demo(), flip = mx.map((r) => ['x'].concat(r.slice(9), r.slice(0, 9))); expect(read(flip).trucks).toEqual(read(mx).trucks);
    expect(read([['a', 'b', 'c', 'd'], [1, 2, 3, 4]]).err).toMatch(/ไม่ใช่เทมเพลตรถบริษัท/); expect(read([HEAD]).err).toMatch(/มีแต่หัวตาราง/); expect(read(demo().map((r) => r.filter((v, i) => i !== 12))).err).toMatch(/ที่อยู่/);
  });
  it('ช่องเดียวหลายบรรทัด จำนวนไม่เท่ากัน = ไม่เดา บอกให้ดู', () => {
    const g = 'แถม - หมอน (FRE9990000031)\nแถม - ผ้านวม (FRE9990000032)', ok = of({ ของแถม: g, gq: '2\n1' }), no = of({ ของแถม: g, gq: 2 });
    expect(ok.trucks[0].stops[0].orders[0].gifts.map((x) => [x.s, x.n, x.q])).toEqual([['FRE9990000031', 'หมอน', 2], ['FRE9990000032', 'ผ้านวม', 1]]); expect(ks(ok)).toEqual([]); expect(ks(no)).toEqual(['qty:A1']);
  });
  it('เตือนก่อนพิมพ์: ไม่มีรถ เบอร์ ที่อยู่ ของ เวลา · รูดบัตรแต่ไม่บอกเครื่อง · ออเดอร์อยู่สองคัน · เวลานัดไม่เรียง', () => {
    expect(ks(of({ ชื่อรถ: '' }))).toEqual(['car:A1']); expect(ks(of({ 'Phone 1': '' }))).toEqual(['phone:A1']); expect(ks(of({ ที่อยู่: '' }))).toEqual(['addr:A1']); expect(ks(of({ แบรนด์: '', q: '' }))).toEqual(['none:A1']); expect(ks(of({ เวลานัด: '' }))).toEqual(['time:A1']);
    expect(ks(of({ การเงิน: 'ปลายทางรูดเต็ม' }))).toEqual(['edc:A1']); expect(ks(of({ การเงิน: 'ปลายทางรูดเต็ม', เครื่องรูดบัตร: 'KTC' }))).toEqual([]); expect(ks(of({ การเงิน: 'รูดหน้าร้านแล้ว', เครื่องรูดบัตร: '' }))).toEqual(['edc:A1']);
    expect(ks(of({}, { ชื่อรถ: 'คัน8 .ข' }))).toEqual(['two:A1']); expect(ks(of({ เวลานัด: '13.00น' }, { เลขOrder: 'A2', ที่อยู่: '2 ถ.สมมติ' }))).toEqual(['sort:คัน 7']);
  });
  it('หลายวันในไฟล์: เลือกวันนี้หรือวันถัดไปก่อน สลับวันได้', () => {
    const l = [{}, { Date: '2026-12-27', เลขOrder: 'A2' }, { Date: '2026-12-25', เลขOrder: 'A0' }].map((v) => row({ ...base, ...v })), mx = [HEAD].concat(l); expect(read(mx).days).toHaveLength(3); expect(read(mx).day).toBe(D);
    expect(R.read(mx, { today: D, day: '2026-12-27' }).trucks[0].stops[0].orders[0].so).toBe('A2'); expect(R.read(mx, { today: '2026-12-30' }).day).toBe('2026-12-27');
  });
});

describe('ป้ายติดของ', () => {
  it('สินค้าชิ้นละใบ ของแถมทั้งออเดอร์ใบเดียว · ไม่รวม JST นอกจากกดเอง · งานหลายคันไม่พิมพ์ซ้ำ', () => {
    const r = read(demo()), n = (l) => l.filter((x) => x.kind === 'bed').length + '+' + l.filter((x) => x.kind === 'gift').length; expect(n(R.labels(r.groups))).toBe('16+2'); expect(n(R.labels(r.groups, { jst: true }))).toBe('19+5');
    expect(R.labels(r.groups).filter((x) => x.so === 'XX-90001').map((x) => x.kind + x.i + '/' + x.n)).toEqual(['bed1/3', 'bed2/3', 'bed3/3', 'gift1/1']);
  });
  it('หน้ายิงตรวจอ่านไฟล์ที่ส่งต่อได้ใบเท่ากับป้ายที่พิมพ์ และไม่มีข้อมูลลูกค้าติดไป', () => {
    const mx = demo(); mx.hide = [3]; const b = R.bare(mx), lab = (m) => globalThis.ScanRead.read(m, { today: D, cars: globalThis.ScanRead.CARS, known: {}, boss: true }).labels; expect(b.hide).toEqual([3]); expect(b).toHaveLength(mx.length);
    expect(lab(b).length).toBe(R.labels(read(mx).groups).length); expect(lab(b)).toEqual(lab(mx)); expect(JSON.stringify(b)).not.toMatch(/ลูกค้าตัวอย่าง|โรงแรม|0800000|800000002|สมมติ|บาท|มัดจำ|SCB|900001/);
  });
  it('รหัส ชื่อ จำนวน ครบทุกรายการ · บอกว่ายังมีใบอื่นของออเดอร์เดียวกัน · ตัวอักษรแปลก ๆ ไม่กลายเป็นคำสั่ง', () => {
    const r = read(demo()), cars = Object.fromEntries(r.trucks.map((t) => [t.key, t])), L = R.labels(r.groups), h = (l) => P.label(l, { day: D, cars, qr: (s) => '<svg data-q="' + s + '"></svg>' }), g = h(L.find((x) => x.kind === 'gift')), b = h(L[0]);
    expect(g).toContain('<code>FRE9990000031</code></td><td><p>หมอน ตัวอย่าง B</p></td><td>4</td>'); expect(g).toContain('มีสินค้าอีก 3 ชิ้น'); expect(g).toContain('data-q="XX-90001"'); expect(b).toContain('<strong>5<small>ฟุต</small></strong>'); expect(b).toContain('ชิ้น 1/3'); expect(b).toContain('มีของแถมอีกใบ'); expect(b).toContain('จุด <strong>2</strong>/3');
    expect(h(L.find((x) => x.cars.length > 1))).toContain('3 คันไปด้วยกัน');
    const x = of({ ชื่อลูกค้า: '<img src=x onerror=1>', แบรนด์: 'ที่นอน <b>x</b> (LNO9990000201)', การเงิน: '<script>', หมายเหตุ: '"><i>' }), t = x.trucks[0]; [P.label(R.labels(x.groups)[0], { day: D, cars: { [t.key]: t } }), P.job(t, { day: D, team: '' }), P.sign(t, { day: D, logo: '"><i>' })].forEach((s) => expect(s).not.toMatch(/<img src=x|<b>x<|<script>|"><i>"/));
  });
});

describe('ใบงานคนรถ ใบเซ็นรับ และข้อความแจ้งงาน', () => {
  const t = read(demo()).trucks[0];
  it('ใบงานมีเบอร์ทุกเบอร์ เงินทุกบรรทัด เครื่องที่ต้องเบิก ช่องติ๊กทุกรายการ · หัวใบซ้ำทุกแผ่น', () => {
    const h = P.job(t, { day: D, team: 'Checker' }); ['080-0000002  /  080-0000012', 'มัดจำแล้ว<br>ปลายทางรูดเต็ม 12,900 บาท', 'SCB (จุด 2)', 'จุด 2, 3', 'ใบของทีม <b>Checker</b>', 'เก็บที่นอนเก่า 1 หลัง'].forEach((x) => expect(h).toContain(x));
    expect(h.match(/<i><\/i>/g)).toHaveLength(2 * t.stops.reduce((a, s) => a + s.orders.reduce((b, u) => b + u.beds.length + u.gifts.length, 0), 0)); expect(h).toMatch(/^<table class="tk-a4"><thead>/); expect(P.job(t, { day: D })).not.toContain('ใบของทีม');
  });
  it('ใบเซ็นรับไม่มีเบอร์ ที่อยู่ หรือเรื่องเงินของบ้านอื่น', () => { const h = P.sign(t, { day: D, logo: '' }); expect(h).toContain('ลูกค้าตัวอย่าง 3'); expect(h).toContain('ข้าพเจ้ายินยอม'); expect(h).not.toMatch(/080-|สมมติ|บาท|มัดจำ/); });
  it('ข้อความ LINE: สรุปอยู่บน แล้วไล่ทีละจุด', () => {
    const l = R.line(t, D).split('\n'); expect(l.slice(0, 4)).toEqual(['🚚 คัน 5 สมชาย-สมปอง', 'ส่งวันเสาร์ 26 ธ.ค. · 3 จุด · สินค้า 5 · ของแถม 10', '💳 เบิกเครื่องรูดบัตร: SCB (จุด 2)', '💰 เก็บเงินหน้าบ้าน: จุด 2, 3']);
    expect(l).toContain('เงิน: จ่ายแล้ว'); expect(l).toContain('💰 ปลายทางรูดเต็ม 12,900 บาท'); expect(R.line(read(demo()).trucks[2], D)).toContain('ไปด้วยกัน: คัน 32, คัน 33');
  });
  it('ลายนิ้วมือเปลี่ยนเฉพาะคันที่ข้อมูลเปลี่ยน', () => { const a = read(demo()).trucks, b = read(globalThis.TruckDemo.next(D)).trucks; expect(a.map((x, i) => R.sig(R.line(x, D)) === R.sig(R.line(b[i], D)))).toEqual([false, true, true, true, true]); expect(R.sig(a[0])).toMatch(/^[a-z0-9]{6,16}$/); });
});

describe('หน้า', () => {
  const html = file('truck/index.html'), app = file('truck/truck-app.js'), docs = file('truck/truck-docs.js'), css = file('scan/scan.css'), own = file('truck/truck.css');
  it('ไฟล์ที่โหลดมีจริง กติกามาก่อนจอ · id ปุ่ม และคลาสที่ใช้มีจริง', () => {
    const list = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); list.forEach((f) => expect(fs.existsSync(path.join(team, 'truck', f)), f).toBe(true)); expect(list[list.length - 1]).toBe('truck-app.js'); expect(html).toContain('<script src="../team-gate.js" data-page="truck"></script>');
    const ids = new Set([...(html + app).matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])), used = new Set([...app.matchAll(/\$\('([\w-]+)'\)|\bput\('([\w-]+)'/g)].map((m) => m[1] || m[2])); expect(used.size).toBeGreaterThan(12); expect([...used].filter((i) => !ids.has(i))).toEqual([]);
    const acts = new Set([...(html + app).matchAll(/data-act="([a-z]+)"|\b(?:btn|chip)\('([a-z]+)'/g)].map((m) => m[1] || m[2])); expect(acts.size).toBeGreaterThan(15); expect([...acts].filter((k) => !new RegExp('\\b' + k + ': (async )?\\(').test(app))).toEqual([]);
    const cls = new Set(); (html + app + docs).replace(/class\s*=\s*\\?["']([^"'<>+]*)/g, (m, c) => { c.split(/\s+/).forEach((x) => { if (/^(sc|tk)-[\w-]*\w$/.test(x)) cls.add(x); }); return m; }); expect([...cls].filter((c) => !(css + own).includes('.' + c))).toEqual([]);
  });
  it('ข้อมูลลูกค้าไม่ขึ้นฐาน ไม่จดลงเครื่องถาวร ส่งต่อให้ยิงตรวจแบบตัดออกแล้วเท่านั้น', () => {
    expect(app).not.toMatch(/ScanDB|\.rpc\(|supabase|fetch\(/i); expect([...app.matchAll(/keep\(G\.localStorage, (\w+)/g)].map((m) => m[1]).sort()).toEqual(['DONE', 'DONE', 'SET']); expect(app).toContain('G.ScanFile.hand(R.bare(file.mx), file.name)'); expect(app).not.toMatch(/hand\(file\.mx/);
    expect(app + docs + file('truck/truck-read.js')).not.toMatch(/(^|[^.\w])(alert|confirm|prompt)\(|\?\.[a-z(\[]|\?\?/m);
  });
  it('กระดาษไม่ใช้สีพื้น (พิมพ์แล้วหายถ้าไม่ได้ติ๊กพื้นหลัง)', () => { own.split('\n').filter((l) => /^\.tk-(lb|a4)|^\.tall/.test(l)).forEach((l) => expect(l).not.toMatch(/background:(?!#fff)/)); });
  it('หน้ายิงตรวจกับหน้าส่งไฟล์หยิบไฟล์ที่ฝากมา หยิบแล้วลบ', () => {
    expect(file('scan/scan-app.js')).toContain("A.view === 'file') A.y.flush().catch(() => {}).then(head.hand)"); expect(file('scan/send.html')).toContain('const f = me && F.hand(); if (f) take('); const s = file('scan/scan-file.js'); expect(s).toContain('G.sessionStorage.removeItem(HAND)'); expect(s).toContain('f.mx.hide = f.hide');
  });
});
