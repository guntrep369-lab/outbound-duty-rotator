/**
 * @file truck-read.js — อ่านเทมเพลตรถบริษัทของโลจิส → คันรถ · จุดส่ง · ป้ายติดของ · จุดที่ต้องดูก่อน
 *
 * มีชื่อ เบอร์ ที่อยู่ลูกค้า: ไม่จดลงเครื่อง · เก็บในฐาน (scan_ord.d) ลบเอง 7 วันหลังวันส่ง เปิดได้เฉพาะคนล็อกอิน
 *
 * TruckRead.read(ตาราง [[ช่อง…]…], {today: 'YYYY-MM-DD', day: 'YYYY-MM-DD'}) → {day, days, trucks, groups, issues, sum}  หรือ {err}
 *   groups = งานตามช่อง ชื่อรถ ในไฟล์ [{names, stops: [จุดส่ง]}] · จุดส่ง = {cust, addr, phones, times, pays, cards, notes, door, orders: [ออเดอร์]}
 *     ออเดอร์ = {so, sup, jst, plat, beds: [{s, n, q, qa: true = เบิกจาก QA, 'RT' = จาก Return}], gifts: [เหมือนกัน]}
 *   trucks = [{key, no, say: 'คัน 24', who, team: own | extra | '', stops: [{no, at, joint: [คันอื่นที่ไปงานเดียวกัน]} + จุดส่ง]}] เรียงตามเลขคัน
 *   issues = [{k, bad, t: ข้อความ, l: [เลขออเดอร์ / ชื่อคัน]}] ต้องดูก่อนพิมพ์
 * TruckRead.build(groups, {day, days, W, hid}) → ผลเดียวกับ read จากงานที่แยกไว้แล้ว
 * TruckRead.flat(groups) → [{so, d: {p: [{n: คัน, i: ลำดับในไฟล์, s: จุดส่ง, u: ออเดอร์}]}}] ออเดอร์ละก้อน เก็บลงฐานได้ · join([d]) → groups (จุดเดียวกันรวมกลับ เรียงตามเวลานัด)
 * TruckRead.labels(groups, {jst}) → [{kind: 'bed' | 'gift', so, at, …}] ที่นอนชิ้นละใบ ของแถมทั้งออเดอร์รวมใบเดียว (เหมือนที่จอยิงรอรับ ดู ScanRead carve)
 * TruckRead.line(คัน, วัน) → ข้อความแจ้งงานคนรถ · TruckRead.sig(ค่า) → ลายนิ้วมือ ไว้บอกว่าข้อมูลเปลี่ยนหลังพิมพ์ / ส่งแล้ว
 * TruckRead.bare(ตาราง) → ตารางเดิมที่ตัดข้อมูลลูกค้าออกแล้ว ไว้ส่งต่อให้หน้ายิงตรวจ (หมายเหตุที่บอกให้เบิก QA / Return เหลือแค่คำนั้น)
 *
 * หาคอลัมน์จากชื่อหัว ไม่ใช่ลำดับ: โลจิสแทรกคอลัมน์แล้วที่อยู่ไม่เลื่อนไปผิดช่อง
 * ออเดอร์เดียวมีหลายแถว ข้อความการเงิน เครื่องรูดบัตร หมายเหตุ อาจอยู่แถวไหนก็ได้ → เก็บทุกแถว (ใบเดิมพิมพ์แค่แถวแรก)
 */
(function (G) {
  'use strict';

  const COL = {
    truck: ['ชื่อรถ', 'คันรถ', 'truck', 'รถ'], day: ['date', 'วันที่ส่ง', 'วันที่จัดส่ง', 'วันที่'], sup: ['sup', 'supplier'], so: ['เลขorder', 'เลขออเดอร์', 'orderid', 'orderno', 'order', 'ออเดอร์'],
    bed: ['แบรนด์', 'brand', 'ชื่อสินค้า', 'สินค้า'], size: ['ขนาด', 'size', 'ไซซ์', 'ไซส์'], gift: ['ของแถม', 'gift'], cust: ['ชื่อลูกค้า', 'ลูกค้า', 'ผู้รับ', 'customer'],
    p1: ['phone1', 'เบอร์1', 'เบอร์โทร1', 'phone', 'เบอร์โทร', 'เบอร์'], p2: ['phone2', 'เบอร์2', 'เบอร์โทร2'], addr: ['ที่อยู่', 'address'], time: ['เวลานัด', 'เวลา', 'time'],
    pay: ['การเงิน', 'payment', 'การชำระเงิน'], note: ['หมายเหตุ', 'remark', 'note'], plat: ['platformorder', 'platform'], card: ['เครื่องรูดบัตร', 'เครื่องรูด', 'edc'],
  };
  const MUST = { truck: 'ชื่อรถ', so: 'เลข Order', cust: 'ชื่อลูกค้า', addr: 'ที่อยู่' };
  const QTY = /^(จำนวน|qty)/, NOCAR = 'ยังไม่ระบุรถ', MAXG = 8;
  /** ช่องที่หน้ายิงตรวจไม่ต้องใช้ */
  const PRIVATE = ['cust', 'p1', 'p2', 'addr', 'time', 'pay', 'note', 'plat', 'card'];

  const S = (v) => String(v === null || v === undefined ? '' : v).replace(/\u00a0/g, ' ').trim();
  const flatKey = (v) => S(v).toLowerCase().replace(/[\s_.\/\-()]/g, '');
  const one = (v) => S(v).replace(/\s+/g, ' ');
  const lines = (v) => S(v).split(/\r\n|\r|\n/).map((x) => x.trim()).filter((x) => x && !/^[-–—]+$/.test(x));
  const push = (a, v) => { if (v && !a.includes(v)) a.push(v); };
  const num = (v) => { const n = +S(v).replace(/,/g, '').replace(/\s*(ชิ้น|pcs?\.?|ea)$/i, '') || 0; return n > 0 && n < 1000 && n % 1 === 0 ? n : 0; };

  function head(mx) {
    for (let r = 0; r < Math.min(mx.length, 30); r++) {
      const H = (mx[r] || []).map(flatKey), col = {}, used = new Set(); if (H.filter(Boolean).length < 4) continue;
      const hit = (f) => Object.keys(COL).forEach((k) => { if (col[k] !== undefined) return; const j = COL[k].map((a) => H.findIndex((h, i) => h && !used.has(i) && f(h, a))).find((i) => i >= 0); if (j !== undefined) { col[k] = j; used.add(j); } });
      hit((h, a) => h === a); hit((h, a) => a.length > 3 && !QTY.test(h) && h.includes(a));
      if (col.so === undefined || (col.truck === undefined && col.cust === undefined)) continue;
      const q = H.map((h, i) => (QTY.test(h) ? i : -1)).filter((i) => i >= 0);
      if (col.gift === undefined) { if (q.length) col.qty = q[0]; } else { const a = q.filter((i) => i < col.gift), b = q.filter((i) => i > col.gift); if (a.length) col.qty = a[a.length - 1]; if (b.length) col.gqty = b[0]; }
      return { at: r, col };
    }
    return null;
  }

  /** ช่องเดียวมีของได้หลายบรรทัด จำนวนต้องมีเท่ากัน ไม่เท่า = q 0 ให้คนดู ไม่เดา */
  function items(v, q, size, all) {
    /* บรรทัดที่มีแต่คำว่า เบิก QA / Return = ของชิ้นบน · อยู่บรรทัดแรกหรือช่องขนาด = ทั้งช่อง (กติกาเดียวกับ ScanRead) */
    const R = G.ScanRead, Z = R.qaOf(size); let every = all || Z.qa;
    const N = lines(v).map(R.qaOf).reduce((a, x) => { const p = a[a.length - 1]; if (!x.t) { if (p) p.qa = x.qa; else every = x.qa; return a; } const c = R.codes(x.t); if (p && c.length === 1 && !R.tidy(x.t, [c[0].x]) && !R.codes(p.t).length) { p.t += ' ' + x.t; p.qa = p.qa || x.qa; } else a.push(x); return a; }, []), Q = lines(q);
    return N.map((l, i) => { const x = l.t, c = R.codes(x), n = R.tidy(x, c.map((y) => y.x), N.length === 1 ? Z.t : ''); return Object.assign({ s: c.length ? c[0].c : '', n: n.replace(/^แถม\s*[-–]?\s*/, '') || x, q: Q.length === N.length ? num(Q[i]) : 0 }, every || l.qa ? { qa: every || l.qa } : {}); });
  }
  const add = (list, x) => { const y = list.find((i) => i.s === x.s && i.n === x.n && (i.qa || '') === (x.qa || '')); if (y) { y.q += x.q; if (!x.q) y.odd = true; } else list.push(x.q ? x : Object.assign(x, { odd: true })); };

  /** 'คัน24 .ก-ข' → {no: 24, say: 'คัน 24', who: 'ก-ข'} · งานใหญ่ช่องเดียวหลายคันคั่นด้วย / → หลายคัน */
  function carsOf(v) {
    const t = one(v), p = t.split(/\s*[\/\n]\s*/).filter(Boolean), l = p.length > 1 && p.every((x) => /^คัน\s*\d+/.test(x)) ? p : [t];
    return l.map((x) => { const m = /^คัน\s*(\d+)\s*(.*)$/.exec(x), who = m ? m[2].replace(/^[.\s:\-]+/, '').trim() : ''; return m ? { no: +m[1], say: 'คัน ' + (+m[1]), who, key: +m[1] + '|' + flatKey(who) } : { no: null, say: x || NOCAR, who: '', key: x || NOCAR }; });
  }
  const minutes = (t) => { const m = /(\d{1,2})[.:](\d{2})/.exec(t); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const clock = (t) => { const m = minutes(t); return m === null ? one(t) : String(Math.floor(m / 60)).padStart(2, '0') + '.' + String(m % 60).padStart(2, '0'); };
  /** ต้องเก็บเงินที่หน้าบ้าน: บอกว่าปลายทาง / รูด หรือมีเครื่องรูดบัตรระบุไว้ */
  const DOOR = /ปลายทาง|รูด|เก็บสด|\bCOD\b/i, SWIPE = /รูด|ผ่อน|บัตร/;

  function read(mx, o) {
    const h = head(mx || []); if (!h) return { err: 'ไฟล์นี้ไม่ใช่เทมเพลตรถบริษัท ต้องมีคอลัมน์ ชื่อรถ เลข Order ชื่อลูกค้า ที่อยู่' };
    const lack = Object.keys(MUST).filter((k) => h.col[k] === undefined).map((k) => MUST[k]); if (h.col.bed === undefined && h.col.gift === undefined) lack.push('แบรนด์'); if (lack.length) return { err: 'ไม่เจอคอลัมน์ ' + lack.join(', ') + ' เช็กหัวตารางในไฟล์' };
    const g = (r, k) => (h.col[k] === undefined ? '' : r[h.col[k]]), body = mx.slice(h.at + 1).filter((r) => r && S(g(r, 'so')) + S(g(r, 'cust')) + S(g(r, 'bed')) + S(g(r, 'gift')));
    if (!body.length) return { err: 'ไฟล์นี้มีแต่หัวตาราง ยังไม่มีออเดอร์' };
    const dayOf = (r) => G.ScanRead.dayOf(g(r, 'day'), o.today) || '', days = Array.from(new Set(body.map(dayOf).filter(Boolean))).sort();
    const day = days.includes(o.day) ? o.day : days.find((d) => d >= o.today) || days[days.length - 1] || o.today;

    const side = G.ScanRead.sideOf(mx[h.at], new Set(Object.keys(h.col).filter((k) => !['time', 'pay', 'note', 'plat', 'card'].includes(k)).map((k) => h.col[k])));
    const cells = new Map(), W = { car: [], phone: [], addr: [], time: [], qty: [], none: [], edc: [], two: [], sort: [] }, where = new Map();
    body.forEach((r, i) => {
      if ((dayOf(r) || day) !== day) return;
      const names = carsOf(g(r, 'truck')), ck = names.map((x) => x.key).join('/'), so = one(g(r, 'so')) || 'ไม่มีเลข', cust = one(g(r, 'cust')), addr = one(g(r, 'addr')), sup = one(g(r, 'sup'));
      let c = cells.get(ck); if (!c) cells.set(ck, c = { names, stops: new Map() });
      const sk = (cust || so) + '|' + flatKey(addr); let st = c.stops.get(sk); if (!st) c.stops.set(sk, st = { i, cust: cust || 'ไม่มีชื่อ', addr, phones: [], times: [], pays: [], cards: [], notes: [], orders: [] });
      ['p1', 'p2'].forEach((k) => push(st.phones, G.WmsPhone.format(g(r, k)))); push(st.times, clock(S(g(r, 'time'))));
      lines(g(r, 'pay')).forEach((x) => push(st.pays, one(x))); push(st.cards, one(g(r, 'card')));
      const nt = g(r, 'note'); push(st.notes, typeof nt === 'number' ? G.ScanRead.dayOf(nt, o.today) || S(nt) : one(nt));
      let u = st.orders.find((x) => x.so === so); if (!u) st.orders.push(u = { so, sup, jst: sup.toUpperCase() === 'JST', plat: '', beds: [], gifts: [] });
      if (!u.plat) u.plat = one(g(r, 'plat')).replace(/[,\s]+$/, '');
      const qa = G.ScanRead.sideQa(r, side); items(g(r, 'bed'), g(r, 'qty'), S(g(r, 'size')), qa).forEach((x) => add(u.beds, x)); items(g(r, 'gift'), g(r, 'gqty'), '', qa).forEach((x) => add(u.gifts, x));
      if (where.has(so) && where.get(so) !== ck) push(W.two, so); else where.set(so, ck); if (names[0].say === NOCAR) push(W.car, so);
    });

    return build(Array.from(cells.values()).map((c) => ({ names: c.names, stops: Array.from(c.stops.values()) })), { day, days, W, hid: (mx.hide || []).filter((i) => i > h.at && mx[i] && mx[i].some((x) => S(x))).length });
  }

  /* ══ งานตามช่องชื่อรถ → คันรถ + จุดที่ต้องดูก่อน ══ */
  function build(groups, o) {
    const day = o.day, days = o.days || [day], W = o.W || { car: [], phone: [], addr: [], time: [], qty: [], none: [], edc: [], two: [], sort: [] }, T = new Map();
    groups.forEach((c) => c.stops.forEach((st) => {
      st.door = st.cards.length > 0 || st.pays.some((x) => DOOR.test(x)); st.at = st.times[0] || '';
      const id = st.orders.map((u) => u.so).join(', ');
      if (!st.phones.length) W.phone.push(id); if (!st.addr) W.addr.push(id); if (!st.at) W.time.push(id);
      if (!st.cards.length && st.pays.some((x) => DOOR.test(x) && SWIPE.test(x))) W.edc.push(id);
      st.orders.forEach((u) => { if (!u.beds.length && !u.gifts.length) W.none.push(u.so); if (u.beds.concat(u.gifts).some((x) => x.odd)) W.qty.push(u.so); });
      c.names.forEach((n) => { let t = T.get(n.key); if (!t) T.set(n.key, t = { key: n.key, no: n.no, say: n.say, who: n.who, team: (G.WmsTruck.teamOf('คัน' + n.no) || { id: '' }).id, stops: [] }); t.stops.push(Object.assign({}, st, { no: t.stops.length + 1, joint: c.names.filter((x) => x !== n).map((x) => x.say) })); });
    }));
    const trucks = Array.from(T.values()).sort((a, b) => (a.no === null) - (b.no === null) || a.no - b.no || a.say.localeCompare(b.say, 'th', { numeric: true }));
    trucks.forEach((t) => { const m = t.stops.map((s) => minutes(s.at)).filter((x) => x !== null); if (m.some((x, i) => i && x < m[i - 1])) W.sort.push(t.say); });

    const hid = o.hid || 0, issues = [];
    const say = (k, bad, t, l) => { if (l.length) issues.push({ k, bad, t, l }); };
    say('car', true, 'ยังไม่ระบุรถ', W.car); say('phone', true, 'ไม่มีเบอร์โทร คนรถโทรหาลูกค้าไม่ได้', W.phone); say('addr', true, 'ไม่มีที่อยู่', W.addr); say('qty', true, 'จำนวนของไม่มี หรือไม่ตรงกับจำนวนบรรทัด', W.qty); say('none', true, 'ไม่มีของในออเดอร์', W.none);
    say('edc', false, 'ต้องรูดบัตรหน้าบ้าน แต่ไฟล์ไม่บอกว่าเอาเครื่องของธนาคารไหน', W.edc); say('two', false, 'ออเดอร์เดียวอยู่สองคัน เช็กว่าแบ่งส่งจริงไหม', W.two); say('time', false, 'ไม่มีเวลานัด', W.time); say('sort', false, 'เวลานัดไม่เรียงจากเช้าไปเย็น เช็กลำดับจุดส่งในไฟล์', W.sort);
    if (hid) issues.push({ k: 'hide', bad: false, t: 'มีแถวที่ซ่อนอยู่ใน Excel ' + hid + ' แถว อ่านเข้ามาด้วย', l: [] });

    const S1 = groups.reduce((a, c) => a.concat(c.stops), []), U1 = S1.reduce((a, s) => a.concat(s.orders), []);
    return { day, days, trucks, groups, issues, sum: { trucks: trucks.length, stops: S1.length, orders: U1.length, jst: U1.filter((u) => u.jst).length, beds: count(U1, 'beds'), gifts: count(U1, 'gifts'), door: S1.filter((s) => s.door).length } };
  }
  /* ══ เก็บเป็นรายออเดอร์ ↔ ประกอบกลับเป็นคันรถ ══ */
  const CUST = ['cust', 'addr', 'phones', 'times', 'pays', 'cards', 'notes'];
  function flat(groups) {
    const M = new Map();
    groups.forEach((c) => c.stops.forEach((st) => st.orders.forEach((u) => { const s = {}; CUST.forEach((k) => { s[k] = st[k]; }); if (!M.has(u.so)) M.set(u.so, []); M.get(u.so).push({ n: c.names, i: st.i || 0, s, u }); })));
    return Array.from(M, (x) => ({ so: x[0], d: { p: x[1] } }));
  }
  function join(list) {
    const C1 = new Map(), put = (a, l) => l.forEach((v) => push(a, v));
    list.reduce((a, d) => a.concat(d.p || []), []).sort((a, b) => a.i - b.i).forEach((p) => {
      const ck = p.n.map((x) => x.key).join('/'); let c = C1.get(ck); if (!c) C1.set(ck, c = { names: p.n, stops: new Map() });
      const sk = p.s.cust + '|' + flatKey(p.s.addr); let st = c.stops.get(sk); if (!st) c.stops.set(sk, st = { i: p.i, cust: p.s.cust, addr: p.s.addr, phones: [], times: [], pays: [], cards: [], notes: [], orders: [] });
      ['phones', 'times', 'pays', 'cards', 'notes'].forEach((k) => put(st[k], p.s[k] || [])); st.orders.push(p.u);
    });
    return Array.from(C1.values()).map((c) => { const l = Array.from(c.stops.values()), m = l.map((s) => minutes(s.times[0] || '')); return { names: c.names, stops: m.some((x) => x === null) ? l : l.map((s, i) => [m[i], s.i, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]) }; });
  }
  const count = (orders, k) => orders.reduce((a, u) => a + u[k].reduce((b, x) => b + x.q, 0), 0);
  const total = (stops, k) => stops.reduce((a, s) => a + count(s.orders, k), 0);

  /* ══ ป้ายติดของ ══ */
  function labels(groups, o) {
    const out = [];
    groups.forEach((c) => c.stops.forEach((s) => s.orders.forEach((u) => {
      if (u.jst && !(o && o.jst)) return;
      const n = u.beds.reduce((a, x) => a + (x.q || 1), 0), base = { cars: c.names.map((x) => x.key), so: u.so, sup: u.sup, cust: s.cust, addr: s.addr, at: s.at, beds: n, gifts: u.gifts.length };
      let i = 0; u.beds.forEach((x) => { for (let q = 0; q < (x.q || 1); q++) out.push(Object.assign({ kind: 'bed', i: ++i, n, item: x }, base)); });
      for (let k = 0; k < u.gifts.length; k += MAXG) out.push(Object.assign({ kind: 'gift', i: k / MAXG + 1, n: Math.ceil(u.gifts.length / MAXG), items: u.gifts.slice(k, k + MAXG) }, base));
    })));
    return out;
  }

  /* ══ แจ้งงานคนรถ ══ */
  const spots = (t, f) => t.stops.filter(f).map((s) => s.no);
  /** เครื่องรูดบัตรที่ต้องเบิก → [{c: ธนาคาร, at: [จุด]}] */
  function machines(t) { const m = new Map(); t.stops.forEach((s) => s.cards.forEach((c) => { if (!m.has(c)) m.set(c, []); m.get(c).push(s.no); })); return Array.from(m, (x) => ({ c: x[0], at: x[1] })); }
  const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'], WD = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
  const say = (d) => { const p = d.split('-'); return 'วัน' + WD[new Date(d + 'T00:00:00Z').getUTCDay()] + ' ' + +p[2] + ' ' + MON[+p[1] - 1]; };
  function line(t, day) {
    const door = spots(t, (s) => s.door), edc = machines(t), out = ['🚚 ' + t.say + (t.who ? ' ' + t.who : ''), 'ส่ง' + say(day) + ' · ' + t.stops.length + ' จุด · สินค้า ' + total(t.stops, 'beds') + ' · ของแถม ' + total(t.stops, 'gifts')];
    if (edc.length) out.push('💳 เบิกเครื่องรูดบัตร: ' + edc.map((x) => x.c + ' (จุด ' + x.at.join(', ') + ')').join(' · ')); if (door.length) out.push('💰 เก็บเงินหน้าบ้าน: จุด ' + door.join(', '));
    t.stops.forEach((s) => {
      out.push('', '━━━━━━━━━━', 'จุด ' + s.no + (s.at ? ' · ' + s.at + ' น.' : '') + ' · ' + s.cust); if (s.joint.length) out.push('ไปด้วยกัน: ' + s.joint.join(', '));
      out.push('📞 ' + (s.phones.join(' / ') || 'ไม่มีเบอร์'), '📍 ' + (s.addr || 'ไม่มีที่อยู่'));
      s.orders.forEach((u) => u.beds.forEach((x) => out.push('• ' + x.n + ' ×' + (x.q || '?')))); const g = count(s.orders, 'gifts'); if (g) out.push('• ของแถม ' + g + ' ชิ้น');
      s.pays.forEach((x) => out.push((s.door ? '💰 ' : 'เงิน: ') + x)); if (s.cards.length) out.push('💳 เครื่อง ' + s.cards.join(', ')); s.notes.forEach((x) => out.push('⚠️ ' + x)); out.push('Order ' + s.orders.map((u) => u.so).join(', '));
    });
    return out.join('\n');
  }

  function sig(v) { const t = JSON.stringify(v); let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

  function bare(mx) {
    const h = head(mx); if (!h) return mx; const off = new Set(PRIVATE.map((k) => h.col[k]).filter((i) => i !== undefined));
    const who = ['cust', 'p1', 'p2', 'addr'].map((k) => h.col[k]);
    const out = mx.map((r, i) => (i <= h.at ? r : r.map((v, j) => (!off.has(j) ? v : !who.includes(j) ? G.ScanRead.hint(v) : '')))); out.hide = mx.hide || []; return out;
  }

  G.TruckRead = { read, build, flat, join, labels, line, machines, spots, total, count, carsOf, sig, bare, say, NOCAR };
})(typeof window !== 'undefined' ? window : globalThis);
