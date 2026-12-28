/**
 * ของที่ต้องเบิกจากทีม QA หรือกอง Return: รหัสและบาร์โค้ดเดียวกับของใหม่ ระบบเก็บเป็น รหัส#QA / รหัส#RT
 * ไฟล์ที่มีคำว่า QA / Return → ป้ายทุกแบบ ใบหยิบของ จอยิงตรวจ หน้าออเดอร์ ไฟล์ Inventory · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';

globalThis.window = globalThis;
for (const f of ['wms-phone.js', 'wms-truck.js', 'wms-pick.js', 'team/team-logo.js', 'team/scan/scan-core.js', 'team/scan/scan-read.js', 'team/scan/scan-pick.js', 'team/scan/scan-tag.js', 'team/scan/scan-view.js', 'team/truck/truck-read.js', 'team/truck/truck-docs.js', 'team/truck/truck-demo.js', 'team/logis/bi-read.js', 'team/logis/bi-docs.js', 'team/logis/bi-demo.js', 'team/orders/ord-core.js', 'team/orders/ord-edit.js', 'team/orders/ord-inv.js', 'team/scan/scan-file.js', 'team/files/ord-read.js']) await import('../../public/' + f);
const G = globalThis, C = G.ScanCore, R = G.ScanRead, B = G.BiRead, D = '2026-12-28', txt = (s) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const BED = 'BED9990000022', PIL = 'FRE9990000039', N = { [BED]: 'ที่นอน ตัวอย่าง A 6 ฟุต', [PIL]: 'หมอน ตัวอย่าง B' };

describe('อ่านคำว่า QA จากไฟล์', () => {
  const H = R.HEAD, K = (o, x) => H.map((h) => ({ วันที่ส่ง: D, ขนส่ง: 'KEX', เลขออเดอร์: 'S1', Tracking: 'TRK1', รหัสสินค้า: PIL, ชื่อสินค้า: N[PIL], จำนวน: 1, ...o })[h] ?? '').concat(x || []), rd = (rows, head) => R.read([H.concat(head || []), ...rows], { today: D, cars: R.CARS, known: {}, boss: true });
  const got = (r) => r.labels.flatMap((l) => l.items.map((i) => i.s + '×' + i.q));
  it('เขียนแบบไหนก็รู้: ในชื่อ หมายเหตุ ไซซ์ หรือช่องที่ไม่มีหัว · คำอื่นที่มีตัว qa ไม่นับ', () => {
    for (const o of [{ ชื่อสินค้า: N[PIL] + ' (เบิกจาก QA)' }, { ชื่อสินค้า: 'QA ' + N[PIL] }, { หมายเหตุ: 'ของอยู่ทีมQA' }, { หมายเหตุ: 'Q.A.' }]) expect(got(rd([K(o)])), JSON.stringify(o)).toEqual([PIL + '#QA×1']);
    for (const o of [{}, { หมายเหตุ: 'ไม่ต้องเบิก QA' }, { หมายเหตุ: 'aqua' }, { ชื่อสินค้า: N[PIL] + ' LQA12' }, { หมายเหตุ: 'QA-1234' }]) expect(got(rd([K(o)])), JSON.stringify(o)).toEqual([PIL + '×1']);
    expect(got(rd([K({}, ['ติดต่อ QA'])], ['']))).toEqual([PIL + '#QA×1']); expect(rd([K({ ชื่อสินค้า: N[PIL] + ' QA' })]).names).toEqual({ [PIL]: N[PIL] });
  });
  it('รหัสเดียวกันในใบเดียว ของใหม่กับของ QA ไม่รวมกัน · ช่อง เบิกจาก ชนะคำในหมายเหตุ', () => {
    expect(got(rd([K({ จำนวน: 2 }), K({ หมายเหตุ: 'QA' })]))).toEqual([PIL + '×2', PIL + '#QA×1']);
    expect(got(rd([K({ หมายเหตุ: 'QA' }, ['คลัง']), K({ รหัสสินค้า: BED, ชื่อสินค้า: N[BED] }, ['QA'])], ['เบิกจาก']))).toEqual([BED + '#QA×1', PIL + '×1']);
  });
});

describe('อ่านคำว่า Return จากไฟล์', () => {
  const H = R.HEAD, K = (o, x) => H.map((h) => ({ วันที่ส่ง: D, ขนส่ง: 'KEX', เลขออเดอร์: 'S1', Tracking: 'TRK1', รหัสสินค้า: PIL, ชื่อสินค้า: N[PIL], จำนวน: 1, ...o })[h] ?? '').concat(x || []), rd = (rows, head) => R.read([H.concat(head || []), ...rows], { today: D, cars: R.CARS, known: {}, boss: true });
  const got = (r) => r.labels.flatMap((l) => l.items.map((i) => i.s + '×' + i.q)), note = (t) => rd([K({ หมายเหตุ: t })]);
  it('เขียนไทยหรืออังกฤษก็รู้ · ชื่อสินค้าไม่มีคำว่า Return ติดไป', () => {
    for (const t of ['Return', 'RETURN', 'เบิก return', 'เบิกจาก Return', 'รับที่ Return', 'ติดต่อ Return', 'ของรีเทิร์น', 'เบิกรีเทิน', 'เบิกของคืน', 'เบิกจากกอง Return ให้ลูกค้า']) { const r = note(t); expect(got(r), t).toEqual([PIL + '#RT×1']); expect(r.warn, t).toEqual([]); }
    for (const n of [N[PIL] + ' (เบิกจาก Return)', 'Return ' + N[PIL], N[PIL] + ' รีเทิร์น']) { const r = rd([K({ ชื่อสินค้า: n })]); expect([got(r), r.names], n).toEqual([[PIL + '#RT×1'], { [PIL]: N[PIL] }]); }
    expect(got(rd([K({}, ['Return'])], ['']))).toEqual([PIL + '#RT×1']); expect(got(rd([K({}, ['x'])], ['Return']))).toEqual([PIL + '#RT×1']);
  });
  it('อาจหมายถึงไปรับของคืนจากลูกค้า = ไม่เดา เตือนให้คนเลือกเอง · คำอื่นที่คล้ายกันไม่นับและไม่เตือน', () => {
    for (const t of ['รับ Return กลับ', 'รับ return', 'เก็บของ Return จากลูกค้า', 'Return จากลูกค้า', 'เบิกของคืนลูกค้า']) { const r = note(t); expect(got(r), t).toEqual([PIL + '×1']); expect(r.warn.join(), t).toMatch(/^แถว 2 .*แก้ได้ที่หน้าออเดอร์$/); }
    for (const t of ['ไม่ต้องเบิก Return', 'ไม่ใช่ของรีเทิร์น', 'returning', 'Return Policy', 'เบิกของคืนนี้', 'รับของคืน', 'RETURN-12']) { const r = note(t); expect([got(r), r.warn], t).toEqual([[PIL + '×1'], []]); }
  });
  it('ช่อง เบิกจาก เขียนสั้นได้ และชนะคำในหมายเหตุ · สถานะ Return (ของตีกลับ) ไม่ใช่ที่เบิก · เขียนทั้งสองคำ = QA แล้วเตือน', () => {
    for (const t of ['Return', 'รีเทิร์น', 'ของคืน', 'RT']) expect(got(rd([K({}, [t])], ['เบิกจาก'])), t).toEqual([PIL + '#RT×1']); expect(got(rd([K({ หมายเหตุ: 'Return' }, ['คลัง'])], ['เบิกจาก']))).toEqual([PIL + '×1']); expect(got(rd([K({ สถานะ: 'Return' })]))).toEqual([PIL + '×1']);
    const r = note('เบิก QA / Return'); expect(got(r)).toEqual([PIL + '#QA×1']); expect(r.warn).toHaveLength(1);
  });
  it('รหัสเดียวกันสามกองในใบเดียวไม่รวมกัน · แถวที่มีของหลายอย่างบอกว่านับทุกอย่าง · ไฟล์ที่โหลดกลับไปแก้แล้ววางใหม่ได้ผลเดิม', () => {
    expect(got(rd([K({ จำนวน: 2 }), K({ หมายเหตุ: 'QA' }), K({ หมายเหตุ: 'Return', จำนวน: 3 })])).sort()).toEqual([PIL + '×2', PIL + '#QA×1', PIL + '#RT×3'].sort());
    const T1 = ['Order Date', 'ขนส่ง', 'Order Number', 'Tracking', 'Item', 'Qty', 'หมายเหตุ'], r = R.read([T1, [D, 'KEX', 'S1', 'TRK1', N[PIL] + ' (' + PIL + ')\n' + N[BED] + ' (' + BED + ')', '1\n2', 'เบิก Return']], { today: D, cars: R.CARS, known: {}, boss: true }); expect(got(r).sort()).toEqual([PIL + '#RT×1', BED + '#RT×2'].sort()); expect(r.warn.join()).toContain('นับเป็นของ Return ทุกอย่าง');
  });
  it('คำที่เหลือไว้แทนข้อความลูกค้า อ่านซ้ำได้ความหมายเดิม · ธงกับท้ายรหัสแปลงไปกลับตรงกัน', () => {
    for (const t of ['', 'โทรก่อน', 'ติดต่อ QA', 'เบิก Return', 'รับ Return กลับ', 'QA กับ Return']) { const h = R.hint(t); expect([R.whence(h), R.unsure(h)], t).toEqual([R.whence(t), R.unsure(t)]); expect(R.hint(h), t).toBe(h); }
    for (const f of [false, true, 'RT']) expect(R.flagOf(PIL + R.tail(f))).toBe(f); expect([R.base(PIL + '#RT'), C.plain(PIL + '#RT'), C.srcn(PIL + '#RT'), C.src(PIL), C.tag(PIL + '#QA', 'RT'), C.tag(PIL + '#QA', '')]).toEqual([PIL, PIL, 'Return', '', PIL + '#RT', PIL]);
  });
});

describe('หน้าวางไฟล์', () => {
  it('มีรายการสินค้ากลางแล้ว ของ QA ในไฟล์จากลิงก์ 3PL และไฟล์ที่วาง ไม่ขึ้นว่าสินค้าไม่รู้จัก', () => {
    const list = { [PIL]: true, [BED]: true }, S = () => G.OrdRead.create({ today: () => D, known: () => N, labels: () => [], ords: () => new Map(), list: () => list, boss: true }), it2 = [{ s: BED, q: 1 }, { s: PIL + '#QA', q: 2 }];
    let s = S(); s.box({ id: 'b1', name: 'tem', who: 'นิด', labels: [{ id: 'T1', code: 'T1', so: 'S1', car: 'KEX', day: D, items: it2, st: 'wait' }], names: N, warn: [] }); let z = s.out(); expect([z.issues, z.wait, z.labels[0].items]).toEqual([[], 0, it2]);
    const H = R.HEAD, r = (o) => H.map((h) => ({ วันที่ส่ง: D, ขนส่ง: 'KEX', เลขออเดอร์: 'S1', Tracking: 'TRK1', จำนวน: 1, ...o })[h] ?? ''); s = S(); s.add('a.xlsx', [[H, r({ รหัสสินค้า: BED, ชื่อสินค้า: N[BED], หมายเหตุ: 'ติดต่อ QA' }), r({ รหัสสินค้า: PIL, ชื่อสินค้า: N[PIL] })]]); z = s.out(); expect([z.issues, z.labels[0].items.map((x) => x.s), Object.keys(z.names).sort()]).toEqual([[], [BED + '#QA', PIL], [BED, PIL]]);
  });
});

describe('จอยิงตรวจ: ถามทุกครั้งที่ใบนั้นต้องใช้ของ QA', () => {
  let t = Date.parse('2026-12-28T03:00:00Z'); const P = { BED: { n: 'ที่นอน 6 ฟุต', bars: ['2000000000022'] }, PIL: { n: 'หมอน', bars: ['2000000000039'] }, DUV: { n: 'ผ้านวม', bars: ['2000000000046'] } };
  const mk = (...L) => { const db = C.create({ products: P, labels: L.map(([code, items, o]) => ({ code, id: code, so: 'S-' + code, car: 'KEX', items: Object.entries(items).map(([s, q]) => ({ s, q })), ...o })), cartons: ['S'] }), st = C.station('a', 'โต๊ะ 1'); st.wall = Array(3).fill(null); return { db, st, u: (i) => C.byId(db, i) }; };
  const run = (x, ...k) => { let r; k.forEach((c) => { r = C.scan(x.db, x.st, c, t += 1000); }); return r; };
  it('ยิง → ถาม → ใช่ = นับเป็นของ QA · ยิงซ้ำไม่ใช่คำตอบ · ครบใบปิดเอง', () => {
    const x = mk(['K1', { 'PIL#QA': 1, DUV: 1 }]); run(x, 'K1'); let r = run(x, '2000000000039'); expect(r.view).toMatchObject({ k: 'ask', t: 'ชิ้นนี้ของ QA ใช่ไหม', s: 'บาร์โค้ดเหมือนของใหม่ ดูที่ตัวของ' }); expect(C.have(x.u('K1'))).toBe(0);
    r = run(x, '2000000000039'); expect(r.view.k).toBe('ask'); expect(C.have(x.u('K1'))).toBe(0); run(x, 'CMD-QA'); expect(x.u('K1').got).toEqual({ 'PIL#QA': 1 }); expect(x.st.ask).toBe(null); expect(run(x, 'DUV').view.k).toBe('done'); expect(x.u('K1').st).toBe('done');
  });
  it('ไม่ใช่ = จอแดง ไปเบิกที่ QA ไม่นับ · กดเอาออกแล้วยิงของ QA จริงได้ต่อ', () => {
    const x = mk(['K1', { 'PIL#QA': 1, DUV: 1 }]); run(x, 'K1', 'PIL'); const r = C.answer(x.db, x.st, false, t += 1000); expect([r.view.k, r.view.t, r.loop]).toEqual(['bad', 'เอาออก ไปเบิกที่ QA', true]); expect(C.have(x.u('K1'))).toBe(0);
    expect(run(x, 'DUV').view.k).toBe('bad'); run(x, 'CMD-GO'); expect(x.st.lock).toBe(null); run(x, 'PIL', 'CMD-QA', 'DUV'); expect(x.u('K1').st).toBe('done'); expect(x.db.ev.filter((e) => e.k === 'item')).toHaveLength(1);
  });
  it('ใบเดียวใช้ทั้งของใหม่และของ QA: ตอบว่าไม่ใช่ = นับเป็นของใหม่ · ของ QA ครบแล้วไม่ถามอีก', () => {
    const x = mk(['K1', { PIL: 2, 'PIL#QA': 1 }]); run(x, 'K1', 'PIL'); C.answer(x.db, x.st, false, t += 1000); expect(x.u('K1').got).toEqual({ PIL: 1 }); run(x, 'PIL', 'CMD-QA'); expect(run(x, 'PIL').view.k).toBe('done'); expect(x.u('K1').got).toEqual({ PIL: 2, 'PIL#QA': 1 });
  });
  it('ใบที่ไม่มีของ QA ไม่ถามเลย · ยิงของก่อนยิงใบก็ถามตอนยิงใบ', () => {
    const x = mk(['K1', { PIL: 1, DUV: 1 }], ['K2', { 'PIL#QA': 1, DUV: 1 }]); expect(run(x, 'K1', 'PIL').view.k).not.toBe('ask'); run(x, 'DUV'); expect(x.u('K1').st).toBe('done'); run(x, 'PIL'); expect(x.st.ask).toBe(null); const r = run(x, 'K2'); expect(r.view.k).toBe('ask'); run(x, 'CMD-QA', 'DUV'); expect(x.u('K2').st).toBe('done');
  });
  it('แยกช่อง: ถามก่อนบอกช่อง · ของใหม่ไปช่องที่ใช้ของใหม่', () => {
    const x = mk(['K1', { 'PIL#QA': 1, DUV: 1 }], ['K2', { PIL: 1, DUV: 1 }]); x.st.mode = 'wall'; run(x, 'K1', 'K2'); expect(run(x, 'PIL').view.k).toBe('ask'); expect(run(x, 'CMD-QA').view.t).toBe('ช่อง 1'); run(x, 'SLOT-01'); expect(x.u('K1').got).toEqual({ 'PIL#QA': 1 }); expect(run(x, 'PIL').view.t).toBe('ช่อง 2');
  });
  it('Return: ถามเหมือน QA · การ์ดของกองที่ไม่ได้ถามไม่ใช่คำตอบ · ไม่ใช่ = ไปเบิกที่ Return', () => {
    const x = mk(['K1', { 'PIL#RT': 1, DUV: 1 }]); let r = run(x, 'K1', 'PIL'); expect([r.view.t, r.view.src, r.view.got]).toEqual(['ชิ้นนี้ของ Return ใช่ไหม', ['RT'], 'PIL#RT']); r = run(x, 'CMD-QA'); expect([r.view.k, C.have(x.u('K1'))]).toEqual(['ask', 0]);
    r = C.answer(x.db, x.st, false, t += 1000); expect([r.view.t, r.view.want]).toEqual(['เอาออก ไปเบิกที่ Return', 'PIL#RT']); run(x, 'CMD-GO', 'PIL', 'CMD-RT', 'DUV'); expect(x.u('K1')).toMatchObject({ st: 'done', got: { 'PIL#RT': 1, DUV: 1 } });
  });
  it('ใบเดียวใช้ทั้ง QA และ Return: ให้เลือกกอง ตอบแค่ว่าใช่ไม่ได้ · กองหนึ่งครบแล้วถามเฉพาะกองที่เหลือ', () => {
    const x = mk(['K1', { 'PIL#QA': 1, 'PIL#RT': 1, DUV: 1 }]); let r = run(x, 'K1', 'PIL'); expect(r.view).toMatchObject({ t: 'ชิ้นนี้มาจากไหน', src: ['QA', 'RT'], mix: false, got: 'PIL' }); expect(C.answer(x.db, x.st, true, t += 1000).view.k).toBe('ask'); expect(C.have(x.u('K1'))).toBe(0);
    r = C.answer(x.db, x.st, false, t += 1000); expect(r.view.t).toBe('เอาออก ไปเบิกที่ QA หรือ Return'); run(x, 'CMD-GO', 'PIL'); C.answer(x.db, x.st, 'RT', t += 1000); expect(x.u('K1').got).toEqual({ 'PIL#RT': 1 }); expect(run(x, 'PIL').view).toMatchObject({ t: 'ชิ้นนี้ของ QA ใช่ไหม', src: ['QA'] }); run(x, 'CMD-QA', 'DUV'); expect(x.u('K1').st).toBe('done');
  });
  it('แยกช่อง: ใบของ QA กับใบของ Return คนละช่อง ตอบแล้วไปถูกช่อง · เอาใบออกระหว่างถาม คำถามเปลี่ยนตาม', () => {
    const x = mk(['K1', { 'PIL#QA': 1, DUV: 1 }], ['K2', { 'PIL#RT': 1, DUV: 1 }]); x.st.mode = 'wall'; run(x, 'K1', 'K2'); expect(run(x, 'PIL').view.src).toEqual(['QA', 'RT']); expect(run(x, 'CMD-RT').view.t).toBe('ช่อง 2'); run(x, 'SLOT-02'); expect(x.u('K2').got).toEqual({ 'PIL#RT': 1 });
    const y = mk(['K1', { 'PIL#QA': 1, DUV: 1 }], ['K2', { 'PIL#RT': 1, DUV: 1 }]); y.st.mode = 'wall'; run(y, 'K1', 'K2', 'PIL'); C.lift(y.db, y.st, 1, 'ลอง', t += 1000); expect(y.st.ask.view).toMatchObject({ t: 'ชิ้นนี้ของ Return ใช่ไหม', src: ['RT'] }); C.lift(y.db, y.st, 2, 'ลอง', t += 1000); expect(y.st.ask).toBe(null);
  });
  it('จอถาม: กองเดียวปุ่ม ใช่ / ไม่ใช่ · สองกองปุ่มละกอง · ไม่โชว์รหัสที่มีเครื่องหมาย #', () => {
    const V = G.ScanView, b = (need) => { const x = mk(['K1', need]); run(x, 'K1', 'PIL'); const h = V.stage(x.db, x.st, { role: 'staff' }); expect(h).not.toContain('#RT<'); return txt('<' + h.slice(h.indexOf('sc-btns'))).trim(); }; expect(b({ 'PIL#RT': 1 })).toBe('ใช่ ของ Return ไม่ใช่ หยิบผิด'); expect(b({ 'PIL#RT': 1, PIL: 1 })).toBe('ใช่ ของ Return ไม่ใช่ เป็นของใหม่'); expect(b({ 'PIL#RT': 1, 'PIL#QA': 1 })).toBe('ของ QA ของ Return ไม่ใช่ทั้งสอง หยิบผิด'); expect(b({ 'PIL#RT': 1, 'PIL#QA': 1, PIL: 1 })).toBe('ของ QA ของ Return ของใหม่');
  });
  it('สุ่ม 400 ใบ: ของใหม่ ของ QA ของ Return ไม่เคยถูกนับสลับกัน ปิดใบได้เมื่อครบทุกกองเท่านั้น', () => {
    let s = 11; const Z = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), sku = ['BED', 'PIL', 'DUV'], src = ['', 'QA', 'RT'], both = [];
    for (let i = 0; i < 400; i++) {
      const need = {}; for (let j = 0; j < 1 + Z(4); j++) { const k = C.tag(sku[Z(3)], src[Z(3)]); need[k] = (need[k] || 0) + 1 + Z(2); }
      const x = mk(['K1', need]), real = {}, put = (k) => { real[k] = (real[k] || 0) + 1; }; run(x, 'K1');
      for (let n = 0; n < 90 && x.u('K1').st !== 'done'; n++) {
        const k = sku[Z(3)], from = src[Z(3)], r = run(x, k);
        if (r.view.k === 'ask') { if (r.view.src.length > 1) both.push(i); if (from && !r.view.src.includes(from)) { expect(run(x, 'CMD-' + from).view.k).toBe('ask'); C.answer(x.db, x.st, false, t += 1000); if (x.st.lock) run(x, 'CMD-GO'); else put(k); continue; } const o = from ? run(x, 'CMD-' + from) : C.answer(x.db, x.st, false, t += 1000); if (o.view.k === 'bad') run(x, 'CMD-GO'); else put(C.tag(k, from)); } else if (x.st.lock) run(x, 'CMD-GO'); else put(k);
      }
      const u = x.u('K1'); expect(u.got || {}, i + '').toEqual(real); Object.keys(u.got || {}).forEach((k) => expect(u.got[k], i + k).toBeLessThanOrEqual(need[k] || 0)); if (u.st === 'done') expect(u.got).toEqual(need);
    }
    expect(both.length).toBeGreaterThan(20);
  });
});

describe('ใบหยิบของ', () => {
  const P = G.ScanPick, db = C.create({ products: { [PIL]: { n: N[PIL] }, [BED]: { n: N[BED] } }, labels: [['K1', { [PIL]: 2 }], ['K2', { [PIL]: 1, [PIL + '#QA']: 1 }], ['K3', { [PIL + '#QA']: 2, [PIL + '#RT']: 1 }]].map(([id, it]) => ({ id, code: id, so: 'S-' + id, car: 'KEX', day: D, items: Object.entries(it).map(([s, q]) => ({ s, q })) })) });
  it('ของ QA และ Return อยู่ช่องของตัวเองบนสุด ไม่รวมยอดกับของใหม่ · บอกเลขออเดอร์', () => {
    const z = P.layout(db, [{ s: PIL, q: 3, by: { KEX: 3 } }, { s: PIL + '#RT', q: 1, by: { KEX: 1 } }, { s: PIL + '#QA', q: 3, by: { KEX: 3 } }], 'small'); expect(z.map((x) => [x.zone, x.from || '', x.cats.flatMap((c) => c.sizes.flatMap((g) => g.rows.map((r) => r.s + '×' + r.q)))])).toEqual([['เบิกจาก QA', 'QA', [PIL + '#QA×3']], ['เบิกจาก Return', 'Return', [PIL + '#RT×1']], ['ของปกติ', '', [PIL + '×3']]]);
    const labs = Object.fromEntries(db.L.map((l) => [l.id, Object.fromEntries(l.items.map((i) => [i.s, i.q]))])); expect(P.orders(db, labs, PIL + '#QA')).toEqual(['S-K2', 'S-K3']); expect(P.orders(db, labs, PIL + '#RT')).toEqual(['S-K3']); expect(P.kindOf(BED + '#QA', N[BED]).k).toBe(P.kindOf(BED, N[BED]).k);
  });
});

describe('ป้าย', () => {
  it('Business Idea: แถบดำบนหัวตาราง ของ QA มาก่อน แล้วค่อยของปกติ · ออเดอร์ที่ไม่มีของ QA หน้าตาเดิม', () => {
    const H = G.BiDemo.HEAD, L = (o) => H.map((h) => ({ วันที่ส่ง: 46384, เลขออเดอร์: 'XX-1', ชื่อผู้รับ: 'ลูกค้าตัวอย่าง', เบอร์โทร: '0800000001', ที่อยู่: '88/1 ถ.สมมติ', จำนวน: 1, ...o })[h] ?? ''), of = (...l) => { const u = B.read([H, ...l], { today: D }).orders[0]; return { u, p: B.pack(u) }; };
    const G1 = { รหัสสินค้า: PIL, ชื่อสินค้า: 'แถม - ' + N[PIL], กล่องที่: 1 }, a = of(L(G1), L({ ...G1, หมายเหตุ: 'QA' })), h = G.BiDocs.label(a.u, a.p, 1, { day: D, qr: () => '' }), s = txt(h); expect(a.p.box.flat().map((x) => [x.s, !!x.qa, x.q])).toEqual([[PIL, false, 1], [PIL, true, 1]]);
    expect(s).toContain('เบิกจาก QA'); expect(s).toContain('อย่าหยิบของใหม่'); expect(s.indexOf('เบิกจาก QA')).toBeLessThan(s.indexOf('ของปกติ')); expect(s).not.toContain('#QA');
    const c = of(L(G1), L({ ...G1, หมายเหตุ: 'เบิก Return' }), L({ ...G1, หมายเหตุ: 'QA' })), w = txt(G.BiDocs.label(c.u, c.p, 1, { day: D, qr: () => '' })), pos = ['เบิกจาก QA', 'เบิกจาก Return', 'ของปกติ'].map((k) => w.indexOf(k)); expect(pos[0]).toBeGreaterThan(0); expect(pos.slice().sort((x, y) => x - y)).toEqual(pos); expect(w).not.toMatch(/#|true/); expect(R.read(B.grid([c]), { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items.map((x) => x.s).sort()).toEqual([PIL, PIL + '#QA', PIL + '#RT'].sort());
    expect(B.read([H, L({ ...G1, หมายเหตุ: 'รับ Return กลับ' })], { today: D }).unsure).toEqual([{ t: expect.stringContaining('Return'), l: ['XX-1'] }]);
    const b = of(L(G1)); expect(txt(G.BiDocs.label(b.u, b.p, 1, { day: D, qr: () => '' }))).not.toMatch(/QA|Return|ของปกติ|ของใหม่/);
    expect(R.read(B.grid([a]), { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items.map((x) => x.s).sort()).toEqual([PIL, PIL + '#QA'].sort());
  });
  it('รถบริษัท: ชิ้นที่ต้องเบิก QA มีป้ายในแถวและแถบล่าง ใบอื่นไม่มี · ลำดับชิ้นนับทั้งออเดอร์', () => {
    const T = G.TruckRead, H = G.TruckDemo.HEAD, row = (v) => { const r = H.map(() => ''); r[1] = D; Object.keys(v).forEach((k) => { r[k === 'q' ? 6 : k === 'gq' ? 8 : H.indexOf(k)] = v[k]; }); return r; }, bed = 'ที่นอน ตัวอย่าง A 6FT (' + BED + ')', base = { ชื่อรถ: 'คัน7 .ก', Sup: 'Lunio', เลขOrder: 'A1', q: 1, ชื่อลูกค้า: 'ลูกค้าตัวอย่าง', 'Phone 1': '0800000001', ที่อยู่: '1 ถ.สมมติ ตึก QA', เวลานัด: '09.00น' };
    const r = T.read([H, row({ ...base, แบรนด์: bed }), row({ ...base, แบรนด์: bed, หมายเหตุ: 'ติดต่อ QA', ของแถม: '' })], { today: D }), L = T.labels(r.groups), cars = Object.fromEntries(r.trucks.map((t) => [t.key, t])), h = L.map((x) => txt(G.TruckDocs.label(x, { day: D, cars, qr: () => '' })));
    expect(L).toHaveLength(2); const q = h.filter((x) => /อย่าหยิบของใหม่/.test(x)); expect(q).toHaveLength(1); expect(q[0]).toContain('เบิก QA'); expect(h.map((x) => (x.match(/[12]\/2/) || [])[0]).sort()).toEqual(['1/2', '2/2']); expect(txt(G.TruckDocs.job(r.trucks[0], { day: D }))).toContain('เบิก QA');
    const m = T.read([H, row({ ...base, แบรนด์: bed, ของแถม: N[PIL] + ' (' + PIL + ')\n' + N[PIL] + ' (' + PIL + ') QA', gq: '1\n1', หมายเหตุ: '' }), row({ ...base, แบรนด์: bed, หมายเหตุ: 'เบิก Return' })], { today: D }), M = T.labels(m.groups).map((x) => txt(G.TruckDocs.label(x, { day: D, cars, qr: () => '' }))); expect(M.filter((x) => x.includes('มีของเบิกจาก Return'))).toHaveLength(1); expect(M.filter((x) => x.includes('มีของเบิกจาก QA'))).toHaveLength(1); expect(txt(G.TruckDocs.label({ ...T.labels(m.groups).find((x) => x.items), items: [{ s: PIL, n: 'ก', q: 1, qa: 'RT' }, { s: PIL, n: 'ก', q: 1, qa: true }] }, { day: D, cars, qr: () => '' }))).toContain('มีของเบิกจาก QA และ Return'); expect(txt(G.TruckDocs.job(m.trucks[0], { day: D }))).toContain('เบิก Return');
    const rt = T.bare([H, row({ ...base, แบรนด์: bed, หมายเหตุ: 'โทรหา คุณสมมติ เบิก Return' })]); expect(JSON.stringify(rt)).not.toMatch(/สมมติ/); expect(R.read(rt, { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items[0].s).toBe(BED + '#RT');
    const bare = T.bare([H, row({ ...base, แบรนด์: bed, หมายเหตุ: 'โทรหา คุณสมมติ ติดต่อ QA' })]); expect(JSON.stringify(bare)).not.toMatch(/สมมติ|0800/); expect(R.read(bare, { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items[0].s).toBe(BED + '#QA');
  });
});

describe('หน้าออเดอร์และไฟล์ Inventory', () => {
  const E = G.OrdEdit, H = { name: (s) => (N[C.plain(s)] || s) + (C.src(s) ? ' (ของ ' + C.srcn(s) + ')' : '') }, F = (l) => ({ L: l.map(([s, q]) => ({ s, q, b: 1, pc: '', n: H.name(s) })) }), sum = (f) => f.L.map((x) => x.s + '×' + x.q);
  it('เลือกว่าเบิกจากไหน = เปลี่ยนแถวนั้น · มีแถวแบบเดียวกันอยู่แล้ว = รวมกัน · แค่ 1 ชิ้น = ที่เหลือกลับเป็นของใหม่', () => {
    const f = F([[PIL, 2], [BED, 1]]); E.from(f, 0, H, 'QA'); expect(sum(f)).toEqual([PIL + '#QA×2', BED + '×1']); E.from(f, 0, H, 'RT'); expect(sum(f)).toEqual([PIL + '#RT×2', BED + '×1']); expect(f.L[0].n).toBe(N[PIL] + ' (ของ Return)'); E.from(f, 0, H, 'RT'); expect(sum(f)[0]).toBe(PIL + '#RT×2'); E.from(f, 0, H, ''); expect(sum(f)).toEqual([PIL + '×2', BED + '×1']); expect(f.L[0].n).toBe(N[PIL]);
    const g = F([[PIL, 2], [PIL + '#QA', 1]]); E.from(g, 0, H, 'QA'); expect(sum(g)).toEqual([PIL + '#QA×3']); E.from(g, 9, H, 'QA'); expect(sum(g)).toEqual([PIL + '#QA×3']);
    const h = F([[PIL, 3], [BED, 1]]); E.only(h, 0, H); expect(sum(h)).toEqual([PIL + '×3', BED + '×1']); E.from(h, 0, H, 'QA'); E.only(h, 0, H); expect(sum(h)).toEqual([PIL + '#QA×1', PIL + '×2', BED + '×1']); E.from(h, 1, H, 'RT'); E.only(h, 1, H); expect(sum(h)).toEqual([PIL + '#QA×1', PIL + '#RT×1', PIL + '×1', BED + '×1']); E.only(h, 0, H); expect(sum(h)).toHaveLength(4);
  });
  it('ไฟล์ Inventory บอกว่าเบิกจาก QA หรือ Return', () => {
    const r = { d: D, c: 'KEX', o: 'A', s: PIL, n: N[PIL], q: 1 }, s = G.OrdInv.sheets({ day: D, no: 1, list: [{ ...r, a: 'Return' }, r, { ...r, a: 'QA' }], fix: [] })[0].rows; expect(s[0][6]).toBe('เบิกจาก'); expect(s.slice(1).map((x) => (x[6] && x[6].t ? x[6].v : x[6]))).toEqual(['', 'QA', 'Return']); expect(G.OrdInv.sum([r, { ...r, a: 'QA' }, { ...r, a: 'Return', q: 2 }]).from).toEqual([['QA', 1], ['Return', 2]]); expect(G.OrdInv.sum([r]).from).toEqual([]);
  });
});
