/**
 * ของที่ต้องเบิกจากทีม QA: รหัสและบาร์โค้ดเดียวกับของใหม่ ระบบเก็บเป็น รหัส#QA
 * ไฟล์ที่มีคำว่า QA → ป้ายทุกแบบ ใบหยิบของ จอยิงตรวจ หน้าออเดอร์ ไฟล์ Inventory · ข้อมูลสมมติทั้งหมด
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
  it('สุ่ม 400 ใบ: ของใหม่ไม่เคยถูกนับเป็นของ QA ของ QA ไม่เคยถูกนับเป็นของใหม่ ปิดใบได้เมื่อครบทั้งสองกองเท่านั้น', () => {
    let s = 11; const Z = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), sku = ['BED', 'PIL', 'DUV'];
    for (let i = 0; i < 400; i++) {
      const need = {}; for (let j = 0; j < 1 + Z(4); j++) { const k = sku[Z(3)] + (Z(2) ? '#QA' : ''); need[k] = (need[k] || 0) + 1 + Z(2); }
      const x = mk(['K1', need]), real = {}, put = (k) => { real[k] = (real[k] || 0) + 1; }; run(x, 'K1');
      for (let n = 0; n < 60 && x.u('K1').st !== 'done'; n++) {
        const k = sku[Z(3)], qa = !!Z(2), r = run(x, k);
        if (r.view.k === 'ask') { const o = qa ? run(x, 'CMD-QA') : C.answer(x.db, x.st, false, t += 1000); if (o.view.k === 'bad') run(x, 'CMD-GO'); else put(k + (qa ? '#QA' : '')); } else if (x.st.lock) run(x, 'CMD-GO'); else put(k);
      }
      const u = x.u('K1'); expect(u.got || {}, i + '').toEqual(real); Object.keys(u.got || {}).forEach((k) => expect(u.got[k], i + k).toBeLessThanOrEqual(need[k] || 0)); if (u.st === 'done') expect(u.got).toEqual(need);
    }
  });
});

describe('ใบหยิบของ', () => {
  const P = G.ScanPick, db = C.create({ products: { [PIL]: { n: N[PIL] }, [BED]: { n: N[BED] } }, labels: [['K1', { [PIL]: 2 }], ['K2', { [PIL]: 1, [PIL + '#QA']: 1 }], ['K3', { [PIL + '#QA']: 2 }]].map(([id, it]) => ({ id, code: id, so: 'S-' + id, car: 'KEX', day: D, items: Object.entries(it).map(([s, q]) => ({ s, q })) })) });
  it('ของ QA อยู่ช่องของตัวเองบนสุด ไม่รวมยอดกับของใหม่ · บอกเลขออเดอร์', () => {
    const z = P.layout(db, [{ s: PIL, q: 3, by: { KEX: 3 } }, { s: PIL + '#QA', q: 3, by: { KEX: 3 } }], 'small'); expect(z.map((x) => [x.zone, !!x.qa, x.cats.flatMap((c) => c.sizes.flatMap((g) => g.rows.map((r) => r.s + '×' + r.q)))])).toEqual([['เบิกจาก QA', true, [PIL + '#QA×3']], ['ของปกติ', false, [PIL + '×3']]]);
    const labs = Object.fromEntries(db.L.map((l) => [l.id, Object.fromEntries(l.items.map((i) => [i.s, i.q]))])); expect(P.orders(db, labs, PIL + '#QA')).toEqual(['S-K2', 'S-K3']); expect(P.kindOf(BED + '#QA', N[BED]).k).toBe(P.kindOf(BED, N[BED]).k);
  });
});

describe('ป้าย', () => {
  it('Business Idea: แถบดำบนหัวตาราง ของ QA มาก่อน แล้วค่อยของปกติ · ออเดอร์ที่ไม่มีของ QA หน้าตาเดิม', () => {
    const H = G.BiDemo.HEAD, L = (o) => H.map((h) => ({ วันที่ส่ง: 46384, เลขออเดอร์: 'XX-1', ชื่อผู้รับ: 'ลูกค้าตัวอย่าง', เบอร์โทร: '0800000001', ที่อยู่: '88/1 ถ.สมมติ', จำนวน: 1, ...o })[h] ?? ''), of = (...l) => { const u = B.read([H, ...l], { today: D }).orders[0]; return { u, p: B.pack(u) }; };
    const G1 = { รหัสสินค้า: PIL, ชื่อสินค้า: 'แถม - ' + N[PIL], กล่องที่: 1 }, a = of(L(G1), L({ ...G1, หมายเหตุ: 'QA' })), h = G.BiDocs.label(a.u, a.p, 1, { day: D, qr: () => '' }), s = txt(h); expect(a.p.box.flat().map((x) => [x.s, !!x.qa, x.q])).toEqual([[PIL, false, 1], [PIL, true, 1]]);
    expect(s).toContain('เบิกจาก QA'); expect(s).toContain('อย่าหยิบของใหม่'); expect(s.indexOf('เบิกจาก QA')).toBeLessThan(s.indexOf('ของปกติ')); expect(s).not.toContain('#QA');
    const b = of(L(G1)); expect(txt(G.BiDocs.label(b.u, b.p, 1, { day: D, qr: () => '' }))).not.toMatch(/QA|ของปกติ|ของใหม่/);
    expect(R.read(B.grid([a]), { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items.map((x) => x.s).sort()).toEqual([PIL, PIL + '#QA'].sort());
  });
  it('รถบริษัท: ชิ้นที่ต้องเบิก QA มีป้ายในแถวและแถบล่าง ใบอื่นไม่มี · ลำดับชิ้นนับทั้งออเดอร์', () => {
    const T = G.TruckRead, H = G.TruckDemo.HEAD, row = (v) => { const r = H.map(() => ''); r[1] = D; Object.keys(v).forEach((k) => { r[k === 'q' ? 6 : k === 'gq' ? 8 : H.indexOf(k)] = v[k]; }); return r; }, bed = 'ที่นอน ตัวอย่าง A 6FT (' + BED + ')', base = { ชื่อรถ: 'คัน7 .ก', Sup: 'Lunio', เลขOrder: 'A1', q: 1, ชื่อลูกค้า: 'ลูกค้าตัวอย่าง', 'Phone 1': '0800000001', ที่อยู่: '1 ถ.สมมติ ตึก QA', เวลานัด: '09.00น' };
    const r = T.read([H, row({ ...base, แบรนด์: bed }), row({ ...base, แบรนด์: bed, หมายเหตุ: 'ติดต่อ QA', ของแถม: '' })], { today: D }), L = T.labels(r.groups), cars = Object.fromEntries(r.trucks.map((t) => [t.key, t])), h = L.map((x) => txt(G.TruckDocs.label(x, { day: D, cars, qr: () => '' })));
    expect(L).toHaveLength(2); const q = h.filter((x) => /อย่าหยิบของใหม่/.test(x)); expect(q).toHaveLength(1); expect(q[0]).toContain('เบิก QA'); expect(h.map((x) => (x.match(/[12]\/2/) || [])[0]).sort()).toEqual(['1/2', '2/2']); expect(txt(G.TruckDocs.job(r.trucks[0], { day: D }))).toContain('เบิก QA');
    const bare = T.bare([H, row({ ...base, แบรนด์: bed, หมายเหตุ: 'โทรหา คุณสมมติ ติดต่อ QA' })]); expect(JSON.stringify(bare)).not.toMatch(/สมมติ|0800/); expect(R.read(bare, { today: D, cars: R.CARS, known: {}, boss: true }).labels[0].items[0].s).toBe(BED + '#QA');
  });
});

describe('หน้าออเดอร์และไฟล์ Inventory', () => {
  const E = G.OrdEdit, H = { name: (s) => (N[C.plain(s)] || s) + (C.qa(s) ? ' (ของ QA)' : '') }, F = (l) => ({ L: l.map(([s, q]) => ({ s, q, b: 1, pc: '', n: H.name(s) })) }), sum = (f) => f.L.map((x) => x.s + '×' + x.q);
  it('กด เบิกจาก QA = สลับแถวนั้น · มีแถวแบบเดียวกันอยู่แล้ว = รวมกัน · กดอีกครั้งกลับเป็นของใหม่', () => {
    const f = F([[PIL, 2], [BED, 1]]); E.flip(f, 0, H); expect(sum(f)).toEqual([PIL + '#QA×2', BED + '×1']); E.flip(f, 0, H); expect(sum(f)).toEqual([PIL + '×2', BED + '×1']); expect(f.L[0].n).toBe(N[PIL]);
    const g = F([[PIL, 2], [PIL + '#QA', 1]]); E.flip(g, 0, H); expect(sum(g)).toEqual([PIL + '#QA×3']); E.flip(g, 9, H); expect(sum(g)).toEqual([PIL + '#QA×3']);
    const h = F([[PIL, 3], [BED, 1]]); E.flip(h, 0, H, true); expect(sum(h)).toEqual([PIL + '×2', PIL + '#QA×1', BED + '×1']); E.flip(h, 0, H, true); expect(sum(h)).toEqual([PIL + '×1', PIL + '#QA×2', BED + '×1']); E.flip(h, 0, H, true); expect(sum(h)).toEqual([PIL + '#QA×3', BED + '×1']);
  });
  it('ไฟล์ Inventory บอกว่าเบิกจาก QA', () => {
    const r = { d: D, c: 'KEX', o: 'A', s: PIL, n: N[PIL], q: 1 }, s = G.OrdInv.sheets({ day: D, no: 1, list: [r, { ...r, a: 'QA' }], fix: [] })[0].rows; expect(s[0][6]).toBe('เบิกจาก'); expect(s.slice(1).map((x) => (x[6] && x[6].t ? x[6].v : x[6]))).toEqual(['', 'QA']); expect(G.OrdInv.sum([r, { ...r, a: 'QA' }]).qa).toBe(1);
  });
});
