/**
 * @file bi-read.js — อ่านไฟล์ Business Idea → ออเดอร์ · กล่อง · ขนาดกล่องของแถม · จุดที่ต้องดูก่อนพิมพ์
 *
 * มีชื่อ เบอร์ ที่อยู่ลูกค้า: ทำในเบราว์เซอร์เครื่องนี้เท่านั้น ไม่ส่งขึ้นฐาน ไม่จดลงเครื่องถาวร
 *
 * BiRead.read(ตาราง [[ช่อง…]…], {today}) → {orders, days, other: {ขนส่งอื่น: แถว}, lost: [แถวที่ไม่มีเลขออเดอร์], people, hid}  หรือ {people, only: true} (ไฟล์มีแต่ที่อยู่)  หรือ {err}
 *   ออเดอร์ = {so, con, day, st: '' | cancel | post, to, cust, phones, addr, cod, notes, two, L: [{s, n, q, b: กล่อง (0 = ไฟล์ไม่บอก), z: ขนาดกล่อง, bed, qa: true = ต้องเบิกจาก QA, 'RT' = จาก Return}], k: ลายนิ้วมือของรายการ}
 * BiRead.pack(ออเดอร์, ที่คนแก้) → {L: [รายการ + กล่อง], n: จำนวนกล่อง, z: [ขนาดกล่องต่อใบ], box: [[ของในกล่อง]], odd, gap, z2}
 * BiRead.move(ออเดอร์, p, ลำดับรายการ, กล่อง | 'each') · size(ออเดอร์, p, กล่อง, ขนาด) → ที่คนแก้ (เก็บคู่กับไฟล์)
 * BiRead.issues(รายการ [{u, p}], lost) → [{k, bad, t, l}] · grid(รายการ) → ตารางที่ส่งต่อให้หน้ายิงตรวจ ไม่มีข้อมูลลูกค้า
 * BiRead.fill(ออเดอร์, people) เติมชื่อ เบอร์ ที่อยู่ ที่ขาด จากไฟล์อื่นที่เลขออเดอร์ตรงกัน
 *
 * Pick List BI (ไฟล์ที่โลจิสใช้ทำใบปะหน้า): ชีตที่นอน กับ ชีตของแถม คนละชีต ออเดอร์เดียวกันอยู่ได้ทั้งสองชีต → ส่งชีตอื่นมาใน mx.more อ่านรวมกัน (ของซ้ำข้ามชีตนับครั้งเดียว ได้ใน dup)
 *   ของแถมอยู่ช่อง ของแถม + จำนวนช่องหลัง · ขนาดกล่องอยู่ใต้หัว Phone 1 จึงดูจากค่าในช่องแทนหัวตาราง · ชีตที่ไม่มีวันที่กับขนส่ง (Box Nim) = ใช้เติมขนาดกล่องอย่างเดียว
 *   none = ออเดอร์ที่อ่านแล้วไม่มีของ ต้องบอกคนเสมอ ห้ามหายเงียบ
 *
 * แยกกล่อง: ไฟล์บอก กล่องที่ = ตามนั้น · ไม่บอก = ที่นอนชิ้นละกล่อง ของอื่นรวมกล่องเดียว (ขนาดกล่องต่างกัน = คนละกล่อง) คนย้ายได้บนจอ
 * QR บนใบ: กล่องเดียว = เลขออเดอร์ · หลายกล่อง = เลขออเดอร์-B2 จอยิงเปิดกล่องนั้นตรงตัว (ScanCore.resolve) ใช้แต่ตัวอักษร เลข ขีด เพราะแป้นไทยไม่ทำเพี้ยน
 */
(function (G) {
  'use strict';

  const R = () => G.ScanRead, NAME = 'Business Idea';
  /* ลำดับสำคัญ: หัวที่มีคำซ้อนกันต้องจับตัวเฉพาะก่อน (ขนาดกล่อง ก่อน ขนาด · ยอดเก็บเงิน ก่อน จำนวน) */
  const COL = {
    to: ['เลื่อนไปวันที่', 'เลื่อนไป'], day: ['วันที่ส่ง', 'วันที่จัดส่ง', 'วันที่', 'date'], car: ['ขนส่ง', 'sup', 'courier'], con: ['เลขงาน', 'consign', 'consignno'], trk: ['tracking', 'trackingno', 'เลขพัสดุ'],
    so: ['เลขออเดอร์', 'orderid', 'orderno', 'เลขorder', 'order', 'ออเดอร์'], addr: ['ที่อยู่', 'ที่อยู่จัดส่ง', 'ที่อยู่ผู้รับ', 'address', 'shippingaddress'], tam: ['ตำบล', 'แขวง', 'ตำบลแขวง'], amp: ['อำเภอ', 'เขต', 'อำเภอเขต'], prov: ['จังหวัด', 'province'], zip: ['รหัสไปรษณีย์', 'zipcode', 'postcode', 'postalcode'],
    p1: ['เบอร์โทร', 'phone1', 'เบอร์1', 'เบอร์โทร1', 'phone', 'เบอร์', 'โทร', 'โทรศัพท์', 'tel', 'mobile'], p2: ['phone2', 'เบอร์2', 'เบอร์โทร2', 'เบอร์สำรอง'], cust: ['ชื่อลูกค้า', 'ชื่อผู้รับ', 'ผู้รับ', 'ลูกค้า', 'customer', 'customername', 'name', 'receiver', 'consignee'],
    carton: ['ขนาดกล่อง', 'ไซส์กล่อง', 'ไซซ์กล่อง', 'กล่องไซส์', 'กล่องไซซ์', 'boxsize', 'cartonsize', 'carton'], box: ['กล่องที่'], cod: ['เก็บเงินปลายทาง', 'ยอดเก็บเงิน', 'cod', 'ยอดcod', 'codamount', 'จำนวนเงิน'],
    sku: ['รหัสสินค้า', 'sku', 'รหัสsku', 'skuid', 'productcode', 'itemcode'], name: ['ชื่อสินค้า', 'แบรนด์', 'item', 'items', 'รายการสินค้า', 'รายการ', 'สินค้า', 'productname', 'product'], size: ['ขนาด', 'size', 'ไซซ์', 'ไซส์'],
    from: ['เบิกจาก', 'เบิกของจาก'], qty: ['จำนวน', 'qty', 'sumof', 'จน'], st: ['สถานะ', 'status'], note: ['หมายเหตุ', 'note', 'remark'], truck: ['ชื่อรถ', 'คันรถ'], gift: ['ของแถม'],
  };
  /** คำสั้น / คำกว้าง ต้องตรงทั้งหัว */
  const WHOLE = ['item', 'items', 'รายการ', 'สินค้า', 'product', 'name', 'โทร', 'เขต', 'date', 'note', 'carton', 'order'];

  /** ค่าที่เป็นขนาดกล่องแน่ ๆ: SS S M L L1 L2 XL XL1 */
  const SIZE = /^(?:X{0,3}S|SS|M|X{0,3}L\d?)$/;

  const S = (v) => String(v === null || v === undefined ? '' : v).replace(/\u00a0/g, ' ').trim();
  const one = (v) => S(v).replace(/\s+/g, ' '), U = (v) => one(v).toUpperCase();
  const flat = (v) => S(v).toLowerCase().replace(/[\s_.\/\-()*]/g, '').replace(/^(ยอด)?cod(บาท|thb)$/, 'cod');
  /** ว่าง หรือสูตรใน Excel ที่หาค่าไม่เจอ (#N/A) */
  const blank = (v) => /^[-–—]*$|^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NULL!|NUM!)$/i.test(S(v));
  /** 'กล่อง M' / 'ไซส์ m' → 'M' */
  const sizeOf = (v) => (blank(v) ? '' : R().cartonOf(v));
  function sig(v) { const t = JSON.stringify(v); let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

  function head(mx) {
    for (let r = 0; r < Math.min(mx.length, 30); r++) {
      const H = (mx[r] || []).map(flat), col = {}, used = new Set(); if (H.filter(Boolean).length < 3) continue;
      const hit = (f) => Object.keys(COL).forEach((k) => { if (col[k] !== undefined) return; const j = COL[k].map((a) => H.findIndex((h, i) => h && !used.has(i) && f(h, a))).find((i) => i >= 0); if (j !== undefined) { col[k] = j; used.add(j); } });
      hit((h, a) => h === a); hit((h, a) => a.length > 3 && !WHOLE.includes(a) && h.includes(a));
      if (col.gift !== undefined) {
        const q = H.map((x, i) => (/^(จำนวน|qty|จน)$/.test(x) ? i : -1)).filter((i) => i >= 0), a = q.filter((i) => i < col.gift), b = q.filter((i) => i > col.gift); delete col.qty; if (a.length) col.qty = a[a.length - 1]; if (b.length) { col.gqty = b[0]; used.add(b[0]); }
        if (col.carton === undefined && col.so !== undefined) {
          const j = (mx[r] || []).findIndex((x, i) => { if (used.has(i) && i !== col.p1 && i !== col.p2) return false; const v = mx.slice(r + 1).filter((l) => l && !blank(l[col.so])).map((l) => l[i]).filter((c) => !blank(c)), ok = v.filter((c) => SIZE.test(sizeOf(c))).length; return ok > 0 && ok * 2 >= v.length && !v.some((c) => /\d{4}/.test(S(c))); });
          if (j >= 0) { col.carton = j; ['p1', 'p2'].forEach((k) => { if (col[k] === j) delete col[k]; }); }
        }
      }
      const goods = col.sku !== undefined || col.name !== undefined || col.gift !== undefined, who = col.addr !== undefined || col.p1 !== undefined;
      if (col.so !== undefined && (goods || who)) return { at: r, col, goods, side: R().sideOf(mx[r], new Set(Array.from(used).concat(Object.values(col)))) };
    }
    return null;
  }

  const dated = (h) => !!h && (h.col.day !== undefined || h.col.car !== undefined);
  /** ชีตแบบ Pick List BI (มีช่องของแถม) → 2 = ชีตออเดอร์ · 1 = ชีตขนาดกล่อง · 0 = ไม่ใช่ */
  const pick = (mx) => { const h = head(mx || []); return !h || h.col.gift === undefined || h.col.truck !== undefined ? 0 : dated(h) ? 2 : 1; };

  function read(mx, o) {
    const P = [mx || []].concat((mx && mx.more) || []).map((m) => ({ m, h: head(m) })).filter((x, i) => !i || x.h), h = P[0].h; if (!h) return { err: 'หาหัวตารางไม่เจอ ต้องมีอย่างน้อย เลขออเดอร์ กับ ชื่อสินค้าหรือรหัสสินค้า' };
    if (P.some(({ h: { col } }) => col.truck !== undefined && (col.gift !== undefined || col.addr !== undefined))) return { err: 'ไฟล์นี้เป็นเทมเพลตรถบริษัท วางที่หน้าวางไฟล์' };
    const M = new Map(), people = {}, other = {}, lost = [], from = new Map(), dup = new Set(), extra = new Set(), odd = new Map(), main = P.filter((x) => dated(x.h)), aux = main.length ? P.filter((x) => !dated(x.h) && P.length > 1) : [];
    let hid = 0, rows = 0;
    P.filter((x) => !aux.includes(x)).forEach((x, no) => sheet(x.m, x.h, no)); aux.forEach((x) => sizes(x.m, x.h));

    /** ชีตที่มีแค่ขนาดกล่องของแต่ละออเดอร์: เติมให้ของแถมที่ยังไม่บอกขนาด ไม่เพิ่มออเดอร์หรือของ */
    function sizes(m, { at, col }) {
      const g = (r, k) => (col[k] === undefined ? '' : r[col[k]]);
      m.slice(at + 1).forEach((r) => { const so = r ? U(g(r, 'so')) : ''; if (!so || blank(so)) return; const u = M.get(so), z = sizeOf(g(r, 'carton')); if (!u) { extra.add(so); return; } if (z) u.L.forEach((x) => { if (!x.bed && !x.z) x.z = z; }); });
    }
    function sheet(m, h, no) { const col = h.col, g = (r, k) => (col[k] === undefined ? '' : r[col[k]]), hide = new Set(m.hide || []), pair = col.gift !== undefined, used = new Set(); let last = null;
    m.slice(h.at + 1).forEach((r, i) => {
      if (!r || !['so', 'trk', 'sku', 'name', 'gift', 'cust', 'addr'].some((k) => !blank(g(r, k)))) return;
      const line = P.length > 1 && m.sheet ? S(m.sheet) + ' ' + (h.at + 2 + i) : h.at + 2 + i, car = h.col.car === undefined ? NAME : R().carOf(g(r, 'car')) || 'ไม่บอกขนส่ง'; if (h.goods && car !== NAME) { other[car] = (other[car] || 0) + 1; last = null; return; }
      let addr = one(g(r, 'addr')); ['tam', 'amp', 'prov', 'zip'].forEach((k) => { const v = one(g(r, k)); if (v && !addr.includes(v)) addr += (addr ? ' ' : '') + v; }); if (blank(addr)) addr = '';
      const cust = blank(g(r, 'cust')) ? '' : one(g(r, 'cust')), con = R().conOf(g(r, 'con')), tel = ['p1', 'p2'].map((k) => G.WmsPhone.format(g(r, k))).filter(Boolean);
      /* ช่องที่ผสานเซลล์ไว้ แถวถัดไปว่าง = ออเดอร์เดิม · มีชื่อหรือที่อยู่แต่ไม่มีเลขออเดอร์ = ไม่เดา */
      let so = U(g(r, 'so')) || U(g(r, 'trk')); if (blank(so)) so = ''; if (!so && last && !cust && !addr && !con && !tel.length) so = last;
      if (!so) { lost.push(line); return; } last = so; rows++; if (hide.has(h.at + 1 + i)) hid++;
      let u = M.get(so); if (!u) M.set(so, u = { so, con: '', day: '', st: '', to: '', cust: '', phones: [], addr: '', cod: 0, notes: [], two: false, L: [] });
      const day = R().dayOf(g(r, 'day'), o.today); if (day > u.day) u.day = day; if (!u.con) u.con = con;
      if (cust && u.cust && cust !== u.cust) u.two = true; if (addr && u.addr && addr !== u.addr) u.two = true; if (!u.cust) u.cust = cust; if (!u.addr) u.addr = addr;
      tel.forEach((t) => { if (!u.phones.includes(t)) u.phones.push(t); });
      const cod = +S(g(r, 'cod')).replace(/[,฿\s]|บาท/g, '') || 0; if (cod > u.cod) u.cod = cod; const note = blank(g(r, 'note')) ? '' : one(g(r, 'note')); if (note && !u.notes.includes(note)) u.notes.push(note);
      const st = S(g(r, 'st')); if (/ยกเลิก|cancel/i.test(st)) u.st = 'cancel'; else if (/เลื่อน|postpone/i.test(st) && u.st !== 'cancel') { u.st = 'post'; u.to = R().dayOf(g(r, 'to'), o.today) || u.to; }
      if (['sku', 'name', 'gift'].some((k) => !blank(g(r, k)))) { const its = R().items(g, r, col), od = S(g(r, 'from')) ? '' : ['name', 'gift', 'size', 'note'].map((k) => g(r, k)).concat(h.side.map((c) => r[c.i])).map(R().unsure).find(Boolean); if (od) { if (!odd.has(od)) odd.set(od, []); if (!odd.get(od).includes(so)) odd.get(od).push(so); } R().pull(its, g(r, 'from'), R().rowQa(g, r, h.side, ['note', 'st'])); its.forEach((x) => {
        const z = sizeOf(g(r, 'carton')), was = no ? u.L.find((y) => from.get(y) !== no && !used.has(y) && (x.s ? y.s === x.s : y.n === x.n) && y.q === x.q && (y.qa || '') === (x.qa || '')) : null; if (was) { used.add(was); if (!was.z && !was.bed) was.z = z; dup.add(so); return; }
        const it = { s: x.s, n: x.n.replace(/^แถม\s*[-–]?\s*/, '') || x.n || x.s, q: x.q, b: R().boxOf(g(r, 'box')), z, bed: R().bed(x.n) || (pair && !x.gift && !R().SOFT.test(x.n)), bad: !blank(g(r, 'box')) && !R().boxOf(g(r, 'box')) }; if (x.qa) it.qa = x.qa; from.set(it, no); u.L.push(it);
      }); }
    }); }
    M.forEach((u) => { if (u.cust || u.addr || u.phones.length) people[u.so] = { cust: u.cust, addr: u.addr, phones: u.phones, cod: u.cod }; });
    if (!h.goods) return M.size ? { people, only: true } : { err: 'ไฟล์นี้ยังไม่มีข้อมูล' };
    const orders = Array.from(M.values()); orders.forEach((u) => { u.day = u.day || (o.def ? o.def('Business Idea', u.so) : o.today); u.k = sig(u.L); });
    if (!orders.length) { const c = Object.keys(other); return { err: c.length ? 'ไฟล์นี้ไม่มีออเดอร์ Business Idea มีแต่ ' + c.map((x) => x + ' ' + other[x] + ' แถว').join(', ') : lost.length ? 'ไม่มีเลขออเดอร์เลยสักแถว' : 'ไฟล์นี้มีแต่หัวตาราง ยังไม่มีออเดอร์' }; }
    return { orders, days: Array.from(new Set(orders.map((u) => u.day))).sort(), other, lost, people, hid, rows, dup: Array.from(dup), extra: Array.from(extra), unsure: Array.from(odd, ([t, l]) => ({ t, l })), none: orders.filter((u) => !u.L.length && u.st !== 'cancel').map((u) => u.so) };
  }
  function fill(u, people) {
    const p = people && people[u.so]; if (!p) return u; const v = Object.assign({}, u);
    if (!v.cust) v.cust = p.cust; if (!v.addr) v.addr = p.addr; if (!v.phones.length) v.phones = p.phones; if (!v.cod) v.cod = p.cod || 0; return v;
  }

  /* ══ กล่อง ══ */
  /** รายการที่แตกเป็นชิ้น (ที่นอนแตกให้เองเมื่อไฟล์ไม่บอกกล่อง · อย่างอื่นแตกเมื่อคนสั่ง) */
  function lines(u, each) {
    const free = !u.L.some((x) => x.b), out = [];
    u.L.forEach((x, i) => { if (x.q > 1 && x.q <= 40 && ((free && x.bed) || each.includes(i))) for (let k = 0; k < x.q; k++) out.push(Object.assign({}, x, { q: 1, at: i })); else out.push(Object.assign({}, x, { at: i })); });
    return out;
  }
  function pack(u, e) {
    const ok = !!e && e.k === u.k, L = lines(u, ok ? e.x : []), mine = ok && e.b.length === L.length, told = u.L.some((x) => x.b); let z = [], odd = false, z2 = false, gap = false;
    if (mine) { L.forEach((x, i) => { x.b = e.b[i]; }); z = e.z.slice(); }
    else {
      if (told) { odd = L.some((x) => !x.b); L.forEach((x) => { x.b = x.b || 1; }); }
      else { let n = 0; const by = {}; L.forEach((x) => { if (x.bed) x.b = ++n; }); const first = (L.find((x) => !x.bed && x.z) || {}).z || ''; L.forEach((x) => { if (!x.bed) { const k = x.z || first; x.b = by[k] || (by[k] = ++n); } }); }
      const a = Array.from(new Set(L.map((x) => x.b))).sort((p, q) => p - q); gap = told && a[a.length - 1] !== a.length; L.forEach((x) => { x.b = a.indexOf(x.b) + 1; });
      a.forEach((b, i) => { const l = Array.from(new Set(L.filter((x) => x.b === i + 1 && x.z).map((x) => x.z))); z[i] = l[0] || ''; if (l.length > 1) z2 = true; });
    }
    const n = L.reduce((m, x) => Math.max(m, x.b), 0), box = Array.from({ length: n }, () => []);
    L.forEach((x) => { const l = box[x.b - 1], y = l.find((i) => i.s === x.s && i.n === x.n && (i.qa || '') === (x.qa || '')); if (y) y.q = y.q && x.q ? y.q + x.q : 0; else l.push(Object.assign({ s: x.s, n: x.n, q: x.q, bed: x.bed }, x.qa ? { qa: x.qa } : {})); });
    return { L, n, z: Array.from({ length: n }, (_, i) => z[i] || ''), box, odd, gap, z2, x: ok ? e.x : [] };
  }
  /** ย้ายรายการ i ไปกล่อง n · n = 'each' แยกรายการนั้นเป็นทีละชิ้นก่อน (ยังอยู่กล่องเดิม) */
  function move(u, p, i, n) {
    let b = p.L.map((x) => x.b), x = p.x.slice(), z = p.z.slice();
    if (n === 'each') { x.push(p.L[i].at); b = p.L.reduce((a, l, k) => a.concat(k === i ? Array(l.q).fill(l.b) : [l.b]), []); return { k: u.k, x, b, z }; }
    const was = b[i]; b[i] = +n; if (!b.includes(was) && !z[n - 1]) z[n - 1] = z[was - 1]; const a = Array.from(new Set(b)).sort((v, w) => v - w); return { k: u.k, x, b: b.map((v) => a.indexOf(v) + 1), z: a.map((v) => z[v - 1] || '') };
  }
  function size(u, p, n, v) { const z = p.z.slice(); z[n - 1] = sizeOf(v); return { k: u.k, x: p.x.slice(), b: p.L.map((x) => x.b), z }; }
  /** กล่องนี้ต้องบอกขนาดไหม: มีของที่ไม่ใช่ที่นอน (ที่นอนม้วนมาในกล่องของตัวเอง) */
  const soft = (l) => l.some((x) => !x.bed);
  const id = (so, n) => so + (n > 1 ? '#' + n : ''), qr = (so, n, of) => so + (of > 1 ? '-B' + n : '');

  /* ══ ต้องดูก่อน ══ */
  function issues(list, lost, cons) {
    const out = [], pick = (f) => list.filter((x) => f(x.u, x.p)).map((x) => x.u.so), say = (k, bad, t, l) => { if (l.length) out.push({ k, bad, t, l }); };
    const addr = pick((u) => !u.addr), tel = pick((u) => !u.phones.length), all = addr.length === list.length && tel.length === list.length && list.length > 0;
    say('so', true, 'แถวที่ไม่มีเลขออเดอร์ ไม่ได้ทำป้ายให้', (lost || []).map((n) => 'แถว ' + n));
    say('none', true, 'ไม่มีของในออเดอร์', pick((u) => !u.L.length)); say('qty', true, 'จำนวนของไม่มี หรืออ่านไม่ออก', pick((u) => u.L.some((x) => !x.q)));
    say('two', true, 'เลขออเดอร์เดียวกัน แต่ชื่อผู้รับหรือที่อยู่ไม่เหมือนกัน', pick((u) => u.two));
    say('box', true, 'มีหลายกล่อง แต่บางแถวไม่บอกว่ากล่องไหน เลือกกล่องในตารางข้างล่าง', pick((u, p) => p.odd));
    say('gap', false, 'เลขกล่องข้าม เช็กว่ามีแถวตกไปไหม', pick((u, p) => p.gap && !p.odd)); say('z2', true, 'กล่องเดียวกัน แต่บอกขนาดกล่องไม่เหมือนกัน', pick((u, p) => p.z2));
    if (all) out.push({ k: 'who', bad: false, t: 'ไฟล์นี้ไม่มีที่อยู่กับเบอร์โทร ถ้ามีอีกไฟล์ ลากมาวางเพิ่มได้ จับคู่ให้ด้วยเลขออเดอร์', l: [] }); else { say('addr', true, 'ไม่มีที่อยู่', addr); say('tel', true, 'ไม่มีเบอร์โทร', tel); }
    say('size', false, 'ของแถมยังไม่บอกขนาดกล่อง ใส่ในตารางข้างล่างได้ ไม่ใส่ ป้ายจะเว้นช่องให้เขียน', pick((u, p) => p.box.some((l, i) => soft(l) && !p.z[i])));
    say('sku', false, 'ของไม่มีรหัสสินค้า ตอนส่งเข้ายิงตรวจจะให้ใส่', pick((u) => u.L.some((x) => !x.s)));
    R().gaps(cons || []).forEach((x) => { if (x.miss.length) out.push({ k: 'con', bad: false, t: 'เลขงานขาด อาจมีออเดอร์ตกหล่น', l: [R().spell(x.k, x.miss)] }); });
    return out;
  }

  /** ตารางที่ส่งต่อให้หน้ายิงตรวจ: หัวเดียวกับแบบฟอร์มของเรา ไม่มีชื่อ เบอร์ ที่อยู่ ยอดเงิน หมายเหตุ */
  function grid(list) {
    const H = ['วันที่ส่ง', 'ขนส่ง', 'เลขออเดอร์', 'เลขงาน', 'รหัสสินค้า', 'จำนวน', 'ชื่อสินค้า', 'สถานะ', 'เลื่อนไปวันที่', 'กล่องที่', 'ขนาดกล่อง', 'เบิกจาก'], out = [H];
    list.forEach(({ u, p }) => p.box.forEach((l, i) => l.forEach((x) => out.push([u.day, NAME, u.so, u.con, x.s, x.q || '', x.n, { cancel: 'ยกเลิก', post: 'เลื่อนส่ง' }[u.st] || '', u.to, p.n > 1 ? i + 1 : '', p.z[i], R().sayOf(x.qa) || '-']))));
    out.hide = []; return out;
  }

  G.BiRead = { read, pick, fill, pack, move, size, soft, id, qr, issues, grid, sig, sizeOf, NAME };
})(typeof window !== 'undefined' ? window : globalThis);
