/**
 * @file scan-demo.js — ของโหมดซ้อม (?team=demo) เท่านั้น: ข้อมูลสมมติ ปุ่มแทนการยิง เน็ตหลุดจำลอง ภาพกล้องจำลอง
 * ชื่อสินค้า เลขใบ เลขออเดอร์ แต่งขึ้นทั้งหมด · เปิดสองแท็บด้วย ?stn=2 = สองเครื่องใช้ข้อมูลเดียวกัน
 */
(function (G) {
  'use strict';

  const C = G.ScanCore;
  const B3 = 'BED9990000008', B5 = 'BED9990000015', B6 = 'BED9990000022', PW = 'FRE9990000039', D5 = 'FRE9990000077', D6 = 'FRE9990000046', P5 = 'FRE9990000053', P6 = 'FRE9990000060';
  const PR = { [B3]: 'ที่นอน ตัวอย่าง A 3.5 ฟุต', [B5]: 'ที่นอน ตัวอย่าง A 5 ฟุต', [B6]: 'ที่นอน ตัวอย่าง A 6 ฟุต', [PW]: 'หมอน ตัวอย่าง B', [D5]: 'ผ้านวม ตัวอย่าง C 5 ฟุต', [D6]: 'ผ้านวม ตัวอย่าง C 6 ฟุต', [P5]: 'ผ้ารองกันเปื้อน ตัวอย่าง D 5 ฟุต', [P6]: 'ผ้ารองกันเปื้อน ตัวอย่าง D 6 ฟุต' };
  const BAG = 'ถุงพลาสติกคลุมที่นอน ตัวอย่าง', bag = () => G.ScanRead.bareCode(BAG);      // ของพิเศษ ไม่มีรหัส
  const it = (...a) => a.map((x) => ({ s: x[0], q: x[1] })).sort((a, b) => (a.s < b.s ? -1 : 1));

  /** รูปสมมติ วาดเอง ไม่ใช่สินค้าจริง: กล่องที่นอน ผ้านวมม้วน หมอน · ผ้ารองกันเปื้อนไม่มีรูป ไว้ดูว่าใช้รูปวาดแทนได้ */
  const DRAW = {
    aaaa0000aaaa0000aaa1: [[B3, B5, B6], '<path d="M104 26h112v268H104z" fill="#D9B88F"/><path d="M104 26h112v44H104z" fill="#1F6F8B"/><path d="M104 70h112v8H104z" fill="#F2C14E"/><circle cx="160" cy="160" r="34" fill="#1F6F8B"/><path d="M146 160h28M160 146v28" stroke="#fff" stroke-width="8"/><path d="M124 232h72M124 250h50" stroke="#8A6A45" stroke-width="7"/>'],
    aaaa0000aaaa0000aaa2: [[D5, D6], '<path d="M58 104q102-34 204 0v112q-102 34-204 0z" fill="#CFE3EC"/><path d="M98 95v130M222 95v130" stroke="#1F6F8B" stroke-width="12"/><path d="M58 160q102 30 204 0" fill="none" stroke="#9FBFCD" stroke-width="5"/>'],
    aaaa0000aaaa0000aaa3: [[PW], '<path d="M42 92q118-30 236 0 18 68 0 136-118 30-236 0-18-68 0-136z" fill="#F4F1EA" stroke="#C9C1B0" stroke-width="6"/><path d="M66 112q94-20 188 0" fill="none" stroke="#C9C1B0" stroke-width="5"/>'],
  };
  const art = (h) => 'data:image/svg+xml;base64,' + G.btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">' + h + '</svg>');

  /** เลขงานแบบไฟล์จริง: คำนำหน้า + วันเดือนปี พ.ศ. + เลขวิ่ง */
  const con = (k, today, n) => k + today.slice(8, 10) + today.slice(5, 7) + String((+today.slice(0, 4) + 543) % 100).padStart(2, '0') + String(n).padStart(4, '0');

  function seed(now) {
    now = now || Date.now();
    let s = 41; const R = (n) => Math.floor((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648 * n), pick = (a) => a[R(a.length)];
    const today = C.dayOf(now), day = (n) => C.dayOf(now + n * 864e5), iso = (t) => new Date(t).toISOString(), L = {}, ev = [];
    const put = (id, items, o) => { L[id] = Object.assign(C.mk({ id, code: id, so: 'SO-' + id.slice(-5), car: 'KEX', day: today, items, multi: !o || !o.car || o.car === 'KEX' }), { who: '', chg_no: null, rev: 1, up_at: iso(now - 36e5) }, o); return L[id]; };
    const e = (k, l, t, o) => ev.push(Object.assign({ id: C.uid(), l, k, s: null, n: null, x: null, st: 'demo-9', sn: 'โต๊ะ 2', by: 'ตัวอย่าง', t: iso(t), at: iso(t), no: null }, o));
    put('TEST0001001', it([PW, 2], [P5, 1]), { so: 'SO-9001' }); put('TEST0001002', it([B5, 1]), { so: 'SO-9001' });
    put('TEST0001003', it([B5, 1]), { st: 'cancel', src: 'file' }); put('TEST0001004', it([PW, 1]), { st: 'post', to_day: day(2), src: 'file' });
    put('TEST0001006', it([P5, 1]), { open: 'demo-9', open_by: 'PDA 3' }); e('open', 'TEST0001006', now - 3e5, { sn: 'PDA 3' });
    put('TEST0001007', it([D6, 1], [PW, 2]), { st: 'hold', why: 'ของหมด', got: { [PW]: 2 }, boxes: [{ [PW]: 2 }] }); e('open', 'TEST0001007', now - 15e5); e('ok', 'TEST0001007', now - 1495e3, { s: PW, n: 1 }); e('ok', 'TEST0001007', now - 149e4, { s: PW, n: 1 }); e('hold', 'TEST0001007', now - 148e4, { x: { why: 'ของหมด' } });
    put('TEST0001009', it([D5, 1], [PW, 2]), { note: 'ใส่ใบรับประกันในกล่อง' }); put('TEST0001010', it([PW, 8], [P6, 1]));
    put('TEST0001011', it([B5, 1], [PW, 2], [bag(), 1]), { so: 'SO-9011' });
    put('TEST0000901', it([B6, 1]), { day: day(-1) }); put('TEST0000902', it([D5, 1]), { day: day(-1) });
    const mix = () => { const z = pick([0, 1]); return pick([it([[B5, B6][z], 1]), it([pick([B3, B5, B6]), 1]), it([PW, 2]), it([PW, 2], [[P5, P6][z], 1]), it([[D5, D6][z], 1], [PW, 2]), it([[P5, P6][z], 1]), it([[D5, D6][z], 1], [[P5, P6][z], 1], [PW, 2])]); };
    const names = ['โต๊ะ 1', 'โต๊ะ 2', 'PDA 1', 'PDA 2'], back = Math.max(6e5, Math.min(108e5, now - Date.parse(today + 'T00:30:00+07:00')));
    for (let j = 0; j < 110; j++) {
      const id = 'TEST01' + (10001 + j), u = put(id, mix());
      if (j >= 46) continue;
      const t = now - back + back / 48 * (j + 1), sn = names[j % 4], o = { sn, st: 'demo-' + (20 + j % 4) };
      e('open', id, t - 6e4, o);
      if (j % 9 === 4) { const w = u.items.find((x) => x.s === B5 || x.s === P6); if (w) { e('size', id, t - 4e4, Object.assign({ s: w.s === B5 ? B6 : P5, x: { want: w.s } }, o)); e('unlock', id, t - 36e3, Object.assign({ x: { kind: 'size' } }, o)); } }
      u.items.forEach((i) => { for (let m = 0; m < i.q; m++) e('ok', id, t - 3e4 + ev.length % 9 * 1000, Object.assign({ s: i.s, n: 1 }, o)); u.got[i.s] = i.q; });
      u.boxes = j % 5 === 2 && u.items.length > 1 ? u.items.map((i) => ({ [i.s]: i.q })) : [Object.assign({}, u.got)];
      e('done', id, t, o); Object.assign(u, { st: 'done', at: iso(t), sn, who: 'ตัวอย่าง', carton: pick(['S', 'M', 'M', 'L', '']), up_at: iso(t) });
    }
    Object.assign(L.TEST0110003, { st: 'cancel', pull: true, src: 'file' }); e('set-cancel', 'TEST0110003', now - 9e5, { st: '', sn: '', x: { src: 'file' } });
    Object.assign(L.TEST0110007, { chg: it([B6, 1], [PW, 2]) }); e('late', 'TEST0110007', now - 8e5, { st: '', sn: '', x: { src: 'file' } });
    /* Best: ออเดอร์เดียวหลาย Tracking · Business Idea: เลขใบ = เลขออเดอร์ บางออเดอร์ 2 กล่อง (บาร์โค้ดเดียวกัน) */
    const fin = (u, t, sn) => { const o = { sn, st: 'demo-' + sn.slice(-1) }; e('open', u.id, t - 6e4, o); u.items.forEach((i) => { for (let m = 0; m < i.q; m++) e('ok', u.id, t - 3e4, Object.assign({ s: i.s, n: 1 }, o)); u.got[i.s] = i.q; }); e('done', u.id, t, o); Object.assign(u, { st: 'done', at: iso(t), sn, who: 'ตัวอย่าง', up_at: iso(t) }); };
    for (let j = 0, so = 0, n = 0; j < 34; j++) { if (!n) { so++; n = so % 4 === 0 ? 3 : 1; } n--; const u = put(String(99000000010001 + j), it([pick([B3, B5, B6, B6]), 1]), { car: 'Best', so: 'XX-8' + String(so).padStart(4, '0'), con: con('BEST HRZ ', today, so + (so > 8 ? 1 : 0)), in_at: iso(now - 36e5) }); if (j >= 26) fin(u, now - (j - 25) * 24e4, names[j % 4]); }
    for (let j = 1; j <= 7; j++) put('XX-7000' + j, j === 2 ? it([B6, 1]) : mix(), { car: 'Business Idea', so: 'XX-7000' + j, lab: j === 2 ? 'กล่อง 1/2' : '' });
    put('XX-70002#2', it([D6, 1], [PW, 2]), { car: 'Business Idea', code: 'XX-70002', so: 'XX-70002', lab: 'กล่อง 2/2' });
    put('99000000010090', it([B5, 1], [B6, 1], [PW, 4], [D5, 1], [D6, 1], [P5, 1], [P6, 2], [B3, 1], [bag(), 1]), { car: 'Best', so: 'XX-80090' });      // ของเยอะ ใบปะหน้าต้องมีแผ่น 2
    L['XX-70003'].items = it([PW, 2], [D6 + '#QA', 1]); L['XX-70004'].items = it([PW, 1], [D6 + '#RT', 1]); L['XX-70006'].items = it([D6, 1], [D6 + '#QA', 1], [D6 + '#RT', 1]);      // ของที่ต้องเบิกจาก QA / Return บาร์โค้ดเดียวกับของใหม่
    /* รถบริษัท: QR = เลขออเดอร์ ที่นอนชิ้นละใบ ของแถมทั้งออเดอร์ใบเดียว */
    [['XX-60001', 'รถ 1', [B6, B5], [[PW, 4], [D6, 1], [P6, 1]]], ['XX-60002', 'รถ 1', [B5], [[PW, 2]]], ['XX-60003', 'รถ 1', [B6], []], ['XX-60004', 'รถ 2', [B3], [[PW, 1], [D5, 1]]], ['XX-60005', 'รถ 2', [B6, B6], [[PW, 4], [P6, 2]]], ['XX-60006', 'รถ 3', [B5], []], ['XX-60007', 'รถ 3', [B6], [[PW, 2], [D6, 1]]]].forEach((x) => {
      const o = { car: 'รถบริษัท', code: x[0], so: x[0], truck: x[1] }; x[2].forEach((b, i) => put(x[0] + '#T' + (i + 1), it([b, 1]), Object.assign({ lab: 'ที่นอน' }, o))); if (x[3].length) put(x[0] + '#TG', it(...x[3]), Object.assign({ lab: 'ของแถม', multi: true, boxes: [{}] }, o));
    });
    L['XX-60002#T1'].items = it([B5 + '#QA', 1]); L['XX-60003#T1'].items = it([B6 + '#RT', 1]);
    ['XX-60006#T1', 'XX-60007#T1', 'XX-60007#TG'].forEach((k, j) => { fin(L[k], now - (3 - j) * 3e5, names[j]); if (L[k].multi) L[k].boxes = [Object.assign({}, L[k].got)]; });
    /* ดักไฟล์โลจิส: เลขงาน 0009 ของ Best หายไป (ข้างบน) · ออเดอร์ที่ส่งไปแล้วกลับมาใน Tracking ใหม่ · ใบเดิมยังรอ แต่มีใบใหม่ของเหมือนกัน · มาหลังตัดรอบ */
    [['TEST0009901', 'TEST0110005'], ['TEST0009902', 'TEST0110060']].forEach((x) => { const o = L[x[1]], z = { l: o.id, c: o.code, st: o.st, same: true }; if (o.at) z.at = o.at; put(x[0], o.items.map((i) => Object.assign({}, i)), { so: o.so, st: 'cancel', src: 'hand', re: z, in_at: iso(now - 6e5) }); e('again', x[0], now - 6e5, { st: '', sn: '', x: { src: 'file', l: o.id } }); });
    ['TEST0110108', 'TEST0110109', 'TEST0110110'].forEach((k) => { Object.assign(L[k], { late_min: 25, in_at: iso(now - 5 * 6e4) }); });
    fin(L['XX-70005'], now - 7 * 864e5, 'โต๊ะ 1'); L['XX-70005'].up_at = iso(now - 36e5);
    const at = (h) => { const d = new Date(Math.min(now + h * 36e5, Date.parse(today + 'T23:50:00+07:00'))); return C.hm(Math.ceil(d.getTime() / 6e5) * 6e5 - (d.getHours() === 23 && d.getMinutes() >= 50 ? 6e5 : 0)); };
    ev.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
    const I = {}, B = { 8850000000001: { code: '8850000000001', kind: 'item', sku: null, skip: false, n: 3, label: 'TEST0110020', sn: 'โต๊ะ 2', by: 'ตัวอย่าง', at: iso(now - 24e5), rev: 1 } };
    Object.keys(PR).forEach((k) => { I[k] = { sku: k, name: PR[k], rev: 1 }; }); I[bag()] = { sku: bag(), name: BAG, rev: 1 };
    const PX = {}; Object.keys(DRAW).forEach((id) => { PX[id] = { d: art(DRAW[id][1]), by: 'ตัวอย่าง', at: iso(now) }; DRAW[id][0].forEach((k) => { I[k].pic = id; }); });
    /* หน้าออเดอร์: ผู้รับ (แต่งขึ้น) · ออเดอร์ที่ข้อมูลไม่ครบ 2 ใบ · JST มีป้ายของระบบบริษัทแล้ว */
    const O = {}, ord = (car, so, d, hold) => { O[car + '|' + so] = { k: car + '|' + so, car, so, day: today, at: iso(now - 36e5), d: d || null, hold: hold || null, by: 'ตัวอย่าง', rev: 1 }; }, who = (n) => ({ cust: 'ลูกค้าตัวอย่าง ' + n, phones: ['080-000-000' + n % 10], addr: '88/' + n + ' หมู่บ้านสมมติ ถ.ตัวอย่าง ต.สมมติ อ.เมือง เชียงใหม่ 50000' });
    for (let j = 1; j <= 7; j++) if (j !== 6) ord('Business Idea', 'XX-7000' + j, Object.assign(who(j), { cod: j === 3 ? 12900 : 0, notes: j === 3 ? ['โทรก่อนส่ง 1 วัน'] : [], two: false }));
    for (let j = 1; j <= 7; j++) { const c = 'รถ ' + (j < 4 ? 1 : j < 6 ? 2 : 3), W = who(j), p = (id) => ({ s: id, n: PR[id], q: 1 }); ord('รถบริษัท', 'XX-6000' + j, { p: [{ n: [{ no: null, say: c, who: '', key: c }], i: j, s: Object.assign({ times: [String(8 + j).padStart(2, '0') + '.00'], pays: [j % 2 ? 'จ่ายแล้ว' : 'ปลายทาง รูดบัตร 9,900 บาท'], cards: j % 2 ? [] : ['KBANK'], notes: [] }, W), u: { so: 'XX-6000' + j, sup: 'Lunio', jst: false, plat: '', beds: [p(B6)], gifts: j % 3 ? [Object.assign(p(PW), { q: 2 })] : [] } }] }); }
    ord('รถบริษัท', '9000001', { p: [{ n: [{ no: null, say: 'รถ 3', who: '', key: 'รถ 3' }], i: 9, s: Object.assign({ times: ['16.30'], pays: ['จ่ายแล้ว'], cards: [], notes: [] }, who(9)), u: { so: '9000001', sup: 'JST', jst: true, plat: '900001', beds: [{ s: B5, n: PR[B5], q: 1 }], gifts: [] } }] });
    if (G.ScanRead) [['KEX', 'XX-90020', 'TEST0009920', PR[PW], '', 2], ['Best', 'XX-90021', '99000000010099', PR[D6], D6, '']].forEach((x) => { const H = G.ScanRead.HEAD.concat('เลขงาน', 'ขนาดกล่อง'), v = { วันที่ส่ง: today, ขนส่ง: x[0], เลขออเดอร์: x[1], Tracking: x[2], ชื่อสินค้า: x[3], รหัสสินค้า: x[4], จำนวน: x[5] }; ord(x[0], x[1], null, { mx: [H, H.map((h) => (v[h] === undefined ? '' : v[h]))], fix: {}, odd: [], raw: {} }); });
    return { rev: 1, conf: { trucks: { KEX: at(2.5), Best: at(0.8), รถบริษัท: at(4) }, cuts: { KEX: C.hm(now - 30 * 6e4), Best: C.hm(now + 20 * 6e4) }, cartons: C.CARTONS.slice() }, L, I, PX, B, ev, O, F: [{ id: C.uid(), at: iso(now - 144e5), by: 'ตัวอย่าง', name: 'ออเดอร์-ตัวอย่าง.xlsx', n: {}, rev: 1 }], prune: today };
  }

  /** ไฟล์ตัวอย่างรอบสอง: เพิ่ม 2 ยกเลิก 1 เลื่อน 1 ของเปลี่ยน 1 ใบที่ตรวจแล้วของเปลี่ยน 1 — มีคอลัมน์ลูกค้าให้เห็นว่าไม่เก็บ */
  function sheet(L, today, next) {
    const H = G.ScanRead.HEAD.concat(['ชื่อลูกค้า', 'เบอร์โทร']), at = (n) => H.findIndex((h) => h === n), rows = [H];
    const add = (u, items, o) => items.forEach((i) => { const r = H.map(() => ''); r[at('วันที่ส่ง')] = u.day || today; r[at('ขนส่ง')] = u.car || 'KEX'; r[at('เลขออเดอร์')] = u.so; r[at('Tracking')] = u.code === u.so ? '' : u.code; r[at('กล่องที่')] = (/กล่อง (\d+)/.exec(u.lab) || [])[1] || ''; r[at('รหัสสินค้า')] = C.bare(i.s) ? '' : C.plain(i.s); r[at('ชื่อสินค้า')] = (PR[C.plain(i.s)] || BAG) + (C.src(i.s) ? ' เบิก ' + C.srcn(i.s) : ''); r[at('จำนวน')] = i.q; r[at('หมายเหตุ')] = u.note || ''; if (u.truck) { r[at('ชื่อรถ')] = u.truck; r[at('ประเภท')] = u.multi ? 'ของแถม' : 'สินค้า'; } r[at('ชื่อลูกค้า')] = 'ลูกค้าสมมติ'; r[at('เบอร์โทร')] = '0800000000'; Object.keys(o || {}).forEach((k) => { r[at(k)] = o[k]; }); rows.push(r); });
    const wait = L.filter((u) => u.st === 'wait' && !u.open && u.day === today && u.car === 'KEX'), done = L.find((u) => u.st === 'done' && !u.chg);
    L.filter((u) => u.st !== 'cancel' && u.st !== 'post').forEach((u) => {
      if (u === wait[4]) add(u, u.items, { สถานะ: 'ยกเลิก' }); else if (u === wait[5]) add(u, u.items, { สถานะ: 'เลื่อน', เลื่อนไปวันที่: next }); else if (u === wait[6] || u === done) add(u, it([B3, 1], [PW, 1])); else if (u !== wait[7]) add(u, u.items);
    });
    const n = String(Date.now()).slice(-5); add({ so: 'SO-NEW1', code: 'TEST09' + n + '1' }, it([B5, 1], [PW, 2])); add({ so: 'SO-NEW2', code: 'TEST09' + n + '2' }, it([D6, 1]));
    return rows;
  }

  /** tem แบบที่ 3PL ใช้ (แต่งขึ้น): รหัสอยู่ท้ายชื่อ หลายอย่างในช่องเดียว + จุดพลาดที่เจอบ่อย — ไม่มีรหัส จำนวนไม่ครบ รหัสพิมพ์ตก Tracking หาย เลขงานข้าม */
  function tem(today) {
    const p = today.split('-'), M = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), d = +p[2] + ' ' + M[+p[1] - 1] + ' ' + p[0], Z = '(' + B5 + ')';
    const r = (sup, so, con, item, q, t) => [d, sup, so, con, 'ลูกค้าสมมติ', item, q, '', t], K = 'KEX HRZ', B = 'Best Express Bulky', I = 'Business Idea HRZ', c = (k, n) => con(k, today, n);
    return [['Date', 'Sup', 'Order ID', 'Consign', 'Name', 'Item', 'Qty', '', 'Tracking'],
      r(K, 'XX-90001', c('KEX', 1), 'ที่นอน ตัวอย่าง A 5FT ' + Z, '1', 'KEX9900000001'), r(K, 'XX-90001', c('KEX', 1), 'แถม - หมอน ตัวอย่าง B (' + PW + ')', '2', 'KEX9900000001'),
      r(K, 'XX-90002', c('KEX', 2), 'หมอน ตัวอย่าง B', '1', 'KEX9900000002'), r(K, 'XX-90003', c('KEX', 3), 'ผ้านวม 6FT ตัวอย่าง C (' + D6 + ')\nหมอน ตัวอย่าง B (' + PW + ')', '1', 'KEX9900000003'),
      r(K, 'XX-90004', c('KEX', 4), 'ผ้านวม 5FT ตัวอย่าง C (' + D5 + ')', '0', 'KEX9900000004'), r(K, 'XX-90005', c('KEX', 6), 'ที่นอน ตัวอย่าง A 6FT (' + B6.slice(0, -1) + ')', '1', 'KEX9900000006'),
      r(K, 'XX-90006', c('KEX', 7), 'ที่นอน ตัวอย่าง E (BED9990000101)', '1', 'KEX9900000007'), r(K, 'XX-90007', c('KEX', 8), 'ที่นอน ตัวอย่าง E (BED9990000102)', '1', 'KEX9900000008'),
      r(K, 'XX-90009', c('KEX', 10), 'หมอน ตัวอย่าง B (' + PW + ')', '1', 'KEX9900000010'), r(K, 'XX-90009', c('KEX', 10), 'หมอน ตัวอย่าง B (' + PW + ')', '1', 'KEX9900000010'), r(K, 'XX-90009', c('KEX', 10), BAG, '1', 'KEX9900000010'),
      r(K, 'XX-90008', c('KEX', 9), 'ผ้ารองกันเปื้อน 5FT ตัวอย่าง D (' + P5 + ')', '1', ''), [], [],
      r(B, 'XX-90010', c('Best HRZ ', 1), 'หมอน ตัวอย่าง B (' + PW + ')', '1', '99000000000001'), r(B, 'XX-90011', c('Best HRZ ', 2), 'ถุงคลุมที่นอน ตัวอย่าง', '2', '99000000000002'), [],
      r(I, 'XX-90020', c('BI HRZ ', 1), 'ที่นอน ตัวอย่าง A 6FT (' + B6 + ')', '1', 'XX-90020'), r(I, 'XX-90021', c('BI HRZ ', 2), 'หมอน ตัวอย่าง B (' + PW + ')', '2', '')];
  }

  /** ชีตรถบริษัทแบบที่โลจิสใช้ (แต่งขึ้น): ที่นอน 1 แถว ของแถมรวมช่องเดียวหลายบรรทัด จำนวนมีสองช่อง · ช่อง Sup คือยี่ห้อ */
  function van(today) {
    const z = (n, s) => n + ' (' + s + ')', r = (car, so, bed, size, q, gift, gq) => [car, today, 'แบรนด์ A', so, bed, size, q, gift, gq, 'ลูกค้าสมมติ', '0800000000', '', 'ที่อยู่สมมติ', '13.00น', '', 'โทรก่อนส่ง', ''];
    return [['ชื่อรถ', 'Date', 'Sup', 'Order ID', 'แบรนด์', 'ขนาด', 'จำนวน 1', 'ของแถม', 'จำนวน', 'ชื่อลูกค้า', 'Phone 1', 'Phone 2', 'ที่อยู่', 'เวลานัด', 'การเงิน', 'หมายเหตุ', 'Platform_Order'],
      r('รถ 4', 'XX-60101', z('ที่นอน ตัวอย่าง A', B6), '6', 1, z('แถม - หมอน ตัวอย่าง B', PW) + '\n' + z('แถม - ผ้านวม ตัวอย่าง C 6 ฟุต', D6), '2\n1'), r('รถ 4', 'XX-60101', z('ที่นอน ตัวอย่าง A', B3), '3.5', 1, '-', ''),
      r('รถ 4', 'XX-60102', z('ที่นอน ตัวอย่าง A', B5), '5', 2, '', ''), r('รถ 5', 'XX-60103', '', '', '', z('แถม - หมอน ตัวอย่าง B', PW), '2'), r('รถ 5', 'XX-60104', 'ที่นอน ตัวอย่าง A', '6', 1, '', '')];
  }

  /** ปุ่มแทนการยิง เปลี่ยนตามว่าตอนนี้ทำอะไรอยู่ */
  function sims(db, st) {
    const u = C.cur(db, st), b = [], free = (id) => { const x = C.byId(db, id); return x && C.todo(x) && !x.open; };
    const nm = (k) => 'ยิง ' + C.prod(db, k).n;
    if (st.ask) return st.ask.view.src.map((k) => ['ของ ' + C.SRC[k], 'CMD-' + k]).concat([['ไม่ใช่ เอาออก', 'CMD-GO']]);
    if (st.lock && st.lock.pend) return [['ย้ายไปช่องที่ถูก ยิงป้ายช่อง ' + st.lock.pend.slot, 'SLOT-' + st.lock.pend.slot], ['ฝืนยิงของต่อ', PW]];
    if (st.mode === 'wall' && !st.lock) {
      if (st.pend) return [['ยืนยัน ป้ายช่อง ' + st.pend.slot, 'SLOT-' + st.pend.slot], ['วางผิดช่อง', 'SLOT-' + (st.pend.slot % C.SLOTS + 1)], ['ลืมยืนยัน ยิงชิ้นต่อไป', PW]];
      const W = st.wall.map((id) => C.byId(db, id)), f = W.findIndex((x) => x && !C.left(x)), nx = db.L.find((x) => x.st === 'wait' && !x.open && x.day === C.dayOf(Date.now()) && C.need(x) > 1 && C.need(x) < 6), vn = db.L.find((x) => x.multi && x.id !== x.code && x.st === 'wait' && !x.open), one = db.L.find((x) => x.st === 'wait' && !x.open && C.need(x) === 1);
      if (f >= 0) b.push(['ยิงใบช่อง ' + (f + 1) + ' ปิดกล่อง', W[f].code]); if (nx && W.includes(null)) b.push(['ยิงใบเข้าช่อง', nx.code]); if (vn && W.includes(null)) b.push(['ของแถมรถบริษัท', vn.code]);
      const its = Array.from(new Set([].concat.apply([], W.filter(Boolean).map((x) => x.items.filter((i) => C.rem(x, i.s)).map((i) => C.plain(i.s)))))); its.filter((k) => !C.bare(k)).slice(0, 3).forEach((k) => b.push([nm(k), k])); if (its.length && !its.includes(B3)) b.push(['ของที่ไม่มีช่องใช้', B3]); if (one) b.push(['ใบชิ้นเดียว', one.code]);
      return b;
    }
    if (st.lock) return [['ยิงตัวเดิมซ้ำ (เอาออก)', st.lock.key], ['ฝืนยิงตัวอื่นต่อ', PW === st.lock.key ? B5 : PW]];
    if (u) {
      if (st.view && st.view.pick) return Array.from(new Set([].concat.apply([], st.view.pick.map((id) => C.byId(db, id).items.map((i) => C.plain(i.s)))))).slice(0, 5).map((k) => [nm(k), k]);
      const r = u.items.filter((i) => C.rem(u, i.s) > 0); r.slice(0, 3).forEach((i) => b.push(C.bare(i.s) ? ['กด ใส่แล้ว', 'CMD-TICK'] : ['ยิง ' + C.prod(db, i.s).n + (C.src(i.s) ? ' (ของ ' + C.srcn(i.s) + ')' : ''), C.plain(i.s)]));
      const w = r.map((i) => Object.keys(PR).find((k) => C.prod(db, k).base === C.prod(db, i.s).base && C.prod(db, k).size !== C.prod(db, i.s).size)).find(Boolean); if (w) b.push(['หยิบผิดไซซ์', w]);
      const o = [B3, D5, PW].find((k) => !u.items.some((i) => C.plain(i.s) === k || C.prod(db, i.s).base === C.prod(db, k).base)); if (o) b.push(['ของที่ไม่มีในใบ', o]);
      const f = u.items.find((i) => !C.bare(i.s) && u.items.every((x) => C.plain(x.s) !== C.plain(i.s) || !C.rem(u, x.s))); if (f) b.push(['ยิงเกิน', C.plain(f.s)]);
      if (u.multi && C.have(u)) b.push(u.id === u.code ? ['กล่องถัดไป ยิงใบเดิม', u.code] : ['ขึ้นกล่องใหม่', 'CMD-BOX']); return b.concat([['บาร์โค้ดไม่รู้จัก', '8850000000002'], ['อ่านไม่ครบ', B5.slice(0, 9)]]);
    }
    if (st.hand.length) { const m = C.fits(db, st)[0], n = db.L.find((x) => C.todo(x) && !x.open && !x.items.some((i) => C.plain(i.s) === st.hand[0])); if (m) b.push(['ยิงใบที่ตรง', m.code]); if (n) b.push(['ยิงใบที่ไม่ตรง', n.code]); return b; }
    [['ใบ 3 ชิ้น', 'TEST0001001'], ['ใบมีของพิเศษ', 'TEST0001011'], ['ใบของเยอะ', 'TEST0001010'], ['ใบมีหมายเหตุ', 'TEST0001009'], ['ใบ Best', '99000000010001'], ['Business Idea 2 กล่อง', 'XX-70002'], ['ใบมีของ QA', 'XX-70003'], ['ใบมีของ Return', 'XX-70004'], ['ใบมีทั้ง QA และ Return', 'XX-70006'], ['รถบริษัท', 'XX-60001']].forEach((x) => { if (free(x[1]) || free(x[1] + '#2') || free(x[1] + '#T1') || free(x[1] + '#TG')) b.push(x); });
    const nx = db.L.find((x) => x.st === 'wait' && !x.open && x.id.startsWith('TEST011')); if (nx) b.push(['ใบถัดไป', nx.code]);
    return b.concat([['ยิงของก่อน', B5], ['ใบที่ยกเลิก', 'TEST0001003'], ['ใบเลื่อนส่ง', 'TEST0001004'], ['ใบที่เครื่องอื่นถือ', 'TEST0001006'], ['ใบที่พักไว้', 'TEST0001007'], ['ใบไม่อยู่ในไฟล์', 'TEST0199999']]);
  }

  /** เน็ตหลุดจำลอง: ทุกคำสั่งไปไม่ถึงฐาน */
  function wire(api) {
    const o = Object.assign({}, api, { off: false });
    ['sync', 'load', 'match', 'conf', 'story', 'find', 'link', 'inbox', 'clipUp', 'pics'].forEach((k) => { o[k] = async function () { if (o.off) throw Object.assign(new Error('ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง'), { code: '' }); return api[k].apply(null, arguments); }; });
    return o;
  }

  /* ── ภาพกล้องจำลอง: กล่องเปิดอยู่ ของลงทีละชิ้น ครบแล้วปิดฝา ── */
  function scene() {
    const S = { it: [], bad: null, lid: 0, code: '' }; let P = null;
    const now = () => performance.now();
    function feed(ev, st, o) {
      P = o.size;
      if (st.mode === 'wall') { ev.filter((e) => e.k === 'done').forEach((e) => { const u = o.label(e.l), a = []; u.items.forEach((i) => { for (let n = 0; n < i.q; n++) a.push({ k: i.s, t: now() }); }); Object.assign(S, { it: a, bad: null, lid: now() + 4000, code: u.code }); }); return; }
      if (st.hand.length && !ev.length) { if (st.hand.length === 1) Object.assign(S, { it: [], bad: null, lid: 0, code: '' }); S.it.push({ k: st.hand[st.hand.length - 1], t: now() }); }
      ev.forEach((e) => {
        const u = e.l && o.label(e.l);
        if (e.k === 'open' || e.k === 'resume' || e.k === 'take') { S.it = []; Object.keys(u.got).forEach((k) => { for (let i = 0; i < u.got[k]; i++) S.it.push({ k, t: 0 }); }); S.bad = null; S.lid = 0; S.code = u.code; }
        if (e.k === 'ok' || e.k === 'hand') { if (S.it.length < 40 && !(u && C.have(u) < S.it.length + 1)) for (let i = 0; i < (e.n || 1); i++) S.it.push({ k: e.s, t: now() }); }
        if (C.BAD.includes(e.k) && e.s) S.bad = e.s; if (e.k === 'unlock') S.bad = null; if (e.k === 'redo') S.it = []; if (e.k === 'done') S.lid = now();
      });
    }
    function draw(g, W, H, k) {
      const bx = 330 * k, by = 105 * k, bw = 620 * k, bh = 500 * k, t = now();
      g.fillStyle = '#D8DEE6'; g.fillRect(0, 0, W, H); g.fillStyle = '#B98A58'; g.fillRect(bx - 70 * k, by, 70 * k, bh); g.fillRect(bx + bw, by, 70 * k, bh); g.fillStyle = '#C99A66'; g.fillRect(bx, by - 42 * k, bw, 42 * k); g.fillRect(bx, by + bh, bw, 42 * k); g.fillStyle = '#9A7044'; g.fillRect(bx, by, bw, bh); g.fillStyle = '#A87C4D'; g.fillRect(bx + 14 * k, by + 14 * k, bw - 28 * k, bh - 28 * k);
      const pc = (sku, x, y, a) => { const z = P ? P(sku) : 0, w = (z ? z * 23 : 128) * k, h = (z ? 158 : 82) * k; g.save(); g.globalAlpha = a; g.translate(x, y); g.fillStyle = z >= 6 ? '#1E293B' : '#fff'; g.strokeStyle = '#1E293B'; g.lineWidth = 6 * k; g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke(); if (z) { g.fillStyle = z >= 6 ? '#fff' : '#1E293B'; g.font = '700 ' + 72 * k + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(z, 0, 4 * k); } g.restore(); };
      S.it.slice(-9).forEach((i, n) => { const q = Math.min(1, (t - i.t) / 350), e = 1 - (1 - q) * (1 - q); pc(i.k, bx + (115 + (n % 3) * 195) * k, by + (105 + Math.floor(n / 3) * 148) * k - (1 - e) * 240 * k, Math.min(1, 0.25 + e)); });
      if (S.bad) { const j = Math.sin(t / 70) * 5 * k; pc(S.bad, 160 * k + j, 390 * k, 1); g.strokeStyle = '#BE123C'; g.lineWidth = 12 * k; g.strokeRect(60 * k + j, 285 * k, 200 * k, 210 * k); }
      if (S.lid) { const q = Math.min(1, Math.max(0, (t - S.lid - 1200) / 900)); g.fillStyle = '#C99A66'; g.fillRect(bx, by, bw / 2 * q, bh); g.fillRect(bx + bw - bw / 2 * q, by, bw / 2 * q, bh); if (q === 1) { g.fillStyle = '#E8D3B0'; g.fillRect(bx + bw / 2 - 22 * k, by, 44 * k, bh); g.fillStyle = '#fff'; g.fillRect(bx + 60 * k, by + 130 * k, 210 * k, 120 * k); g.fillStyle = '#1E293B'; g.font = '700 ' + 21 * k + 'px Consolas,monospace'; g.textAlign = 'center'; g.fillText(S.code, bx + 165 * k, by + 190 * k); } }
      g.fillStyle = '#64748B'; g.font = '600 ' + 22 * k + 'px "Leelawadee UI",Tahoma,sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('ภาพจำลอง ไม่ใช่กล้องจริง', W - 20 * k, 86 * k);
    }
    return { feed, draw };
  }
  /** โฟลเดอร์จำลองในที่เก็บของเบราว์เซอร์ ไม่แตะไฟล์ในเครื่อง */
  const dir = async () => (await G.navigator.storage.getDirectory()).getDirectoryHandle('scan-demo', { create: true });

  /** PDF ใบปะหน้าสมมติ หน้าตาคร่าว ๆ พอให้ตัวอ่านทำงานเหมือนไฟล์จริง: ขาด 2 ใบ เกิน 1 ใบ ของไม่ตรง 1 ใบ */
  async function tags(db, L) {
    const d = await L.PDFDocument.create(), f = await d.embedFont(L.StandardFonts.Helvetica), b = await d.embedFont(L.StandardFonts.HelveticaBold), u = 0.975, H = 842, black = L.rgb(0, 0, 0);
    const l = db.L.filter((x) => x.car === 'Best'), big = l.filter((x) => x.items.length > 6), w = l.filter((x) => x.st === 'wait' && x.items.length < 7), use = big.concat(w.slice(2), l.filter((x) => x.st === 'done').slice(0, 1)).map((x, i) => [x.code, i === 3 ? 'FRE9990000099' : x.items.filter((z) => !C.bare(z.s))[0].s]).concat([['99000000019999', B5]]);
    use.forEach((x) => {
      const p = d.addPage([595, H]), t = (s, a, y, z, k) => p.drawText(s, { x: a * u, y: H - y * u, size: z * u, font: k || f }), line = (y, a) => p.drawRectangle({ x: (a || 4) * u, y: H - y * u, width: (380 - (a || 4)) * u, height: 1.5 * u, color: black });
      t('SAMPLE', 4, 34, 26, b); t('www.best-inc.co.th', 3.766, 54, 12, b); t('DR0', 344, 36, 15, b); line(59); t('TEST-X999-000-' + x[0].slice(-3), 22, 97, 30, b); line(114); t('SAMPLE NAME  0800000000', 46, 130, 13); t('1/1 SAMPLE ROAD, BANGKOK 10000', 46, 147, 13); line(191); t('SAMPLE SENDER', 46, 207, 13); line(239);
      G.ScanKey.bar(x[0]).replace(/<rect x="(\d+)" width="(\d)"/g, (m, a, n) => { p.drawRectangle({ x: (88 + (a - 10) * 1.05) * u, y: H - 300 * u, width: n * 1.05 * u, height: 56 * u, color: black }); });
      t(x[0], 146, 315, 12); line(320); t('sku:' + x[1] + '[null]|', 8, 352, 12); t('SAMPLE ONLY', 8, 396, 12);
    });
    return d.save();
  }

  /** PDF ใบ KEX สมมติ วางตำแหน่งเหมือนใบจริง (75×105 มม.) ไม่มีโลโก้ · ใบของไฟล์ tem ตัวอย่าง 2 เลข + เลขที่ไม่มีในระบบ 1 เลข + ใบที่รอแพ็กในเครื่อง เว้นไว้ 1 ใบให้เห็นว่าขาด */
  async function kex(db, L) {
    const d = await L.PDFDocument.create(), f = await d.embedFont(L.StandardFonts.Helvetica), b = await d.embedFont(L.StandardFonts.HelveticaBold), M = 72 / 25.4, H = 298, black = L.rgb(0, 0, 0), bed = (s) => G.ScanRead.bed((db.P[s] || {}).n || ''), many = (l) => l.reduce((a, x) => a + x.q, 0);
    const mine = db.L.filter((u) => u.car === 'KEX' && u.st === 'wait' && u.day === C.dayOf(Date.now())).map((u) => { const n = many(u.items.filter((x) => bed(x.s))), soft = u.items.some((x) => !bed(x.s)); return [u.code, Math.max(1, n + (n && soft ? 1 : 0))]; });
    [['KEX9900000001', 2], ['KEX9900000010', 1], ['KEX9900000099', 1]].concat(mine.slice(0, -1)).forEach((x) => { for (let i = 1; i <= x[1]; i++) {
      const p = d.addPage([215, H]), t = (s, a, y, z, k, r) => p.drawText(s, { x: a * M, y: H - y * M, size: z, font: k || f, rotate: L.degrees(r || 0) }), box = (a, y, w, h) => p.drawRectangle({ x: a * M, y: H - (y + h) * M, width: w * M, height: h * M, color: black });
      t('SAMPLE', 4, 7, 15, b); t('INTL', 50.1, 6, 10, b); box(3.2, 9.3, 69, 0.35); G.ScanKey.bar(x[0]).replace(/<rect x="(\d+)" width="(\d)"/g, (m, a, n) => { box(8 + (a - 10) * 0.34, 10, n * 0.34, 11); });
      t(x[0], 24, 24.649, 11); box(3.2, 26.6, 69, 0.35); t('TST', 16, 31, 13, b); t('TST000', 32, 31, 13, b); t(i + ' Of ' + x[1], 58.727, 30.579, 8, b); box(3.2, 32.4, 69, 0.35); t('SAMPLE NAME 0800000000', 4, 37, 6); t('1/1 SAMPLE ROAD [10000]', 4, 40, 6); box(48, 37, 18, 18);
      box(3.2, 60.6, 69, 0.35); t('T00*X0-T00', 8, 68.5, 22, b); box(3.2, 70.3, 69, 0.35); t('Act. Wt:', 18.926, 73.731, 6); t('Dim:', 33.141, 73.731, 6); t('Customer Portal SAMPLE ONLY', 4.586, 101.247, 8); box(3.175, 32.4, 0.35, 71); box(71.975, 32.4, 0.35, 71); box(3.175, 103, 69.15, 0.35);
      t(x[0], 2.745, 95.821, 7, f, 90); t(x[0], 72.75, 78.098, 7, f, -90);
    } });
    return d.save();
  }

  G.ScanDemo = { seed, sheet, tem, van, sims, wire, scene, dir, PR, tags, kex };
})(typeof window !== 'undefined' ? window : globalThis);
