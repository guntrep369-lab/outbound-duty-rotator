/**
 * @file scan-read.js — อ่านไฟล์ออเดอร์ (แบบฟอร์มของเรา · ตารางโลจิส · tem เดิมของ 3PL) → ใบที่ต้องตรวจ + จุดที่ต้องแก้
 *
 * ScanRead.read(ตาราง [[ช่อง…]…], {today: 'YYYY-MM-DD', cars: ['KEX'], fix: {จุด: {s, q, t, c, b, off}}, known: {รหัส: ชื่อ}})
 *     fix.y = รหัสที่คนกดยืนยันแล้ว · fix.sp = ของพิเศษ ไม่มีรหัส · boss = หน้าหัวหน้า (ยืนยันรหัสหน้าตาแปลกได้) · ask = {รหัสแทน: 1} ของพิเศษที่สั่งให้กลับมาถามรหัส
 *     list = {รหัส: 1} รายชื่อสินค้า (เปิดกันรหัสแล้ว): รหัสนอกรายการติดด่านทุกตัว แม้หน้าตาเหมือนรหัสจริง · u.nw = รหัสใหม่ที่หัวหน้ากดเพิ่มเป็นสินค้าได้ · ไม่ส่ง = ดูแค่หน้าตารหัสเหมือนเดิม
 *     hold = true: ออเดอร์ที่ยังติดแม้แถวเดียว พักทั้งออเดอร์ ได้ใน held (ดู keep) · odd = [รหัสที่หน้าตาแปลกในไฟล์ใหญ่] ตารางย่อของออเดอร์เดียวเทียบเองไม่ได้
 *   → {labels, names, issues, bad, warn, other, sum, rows, drop, days, cons, fresh, hid, held}  หรือ {err}
 *   cons = [{c: เลขงาน, car}] ทุกเลขที่อ่านเจอ แม้ใบยังไม่ผ่าน · fresh = แถวที่ส่งวันนี้หรือวันหลัง · hid = แถวที่ Excel ซ่อนไว้ (fix ส่ง hide: [ลำดับแถว])
 *   labels = [{id, code, so, car, lab, truck, day, items: [{s, q}], multi, st, to, note, con}] — รูปเดียวกับที่ scan_load รับ
 *   held = [{car, so, day, st, to, con, truck, hold: {mx: ตารางย่อ 1 แถว 1 รายการ, fix, odd, raw}}] อ่านต่อได้ด้วย ScanRead.again(hold, o) · ไม่มีข้อมูลลูกค้าในนี้
 * ScanRead.back(ใบของออเดอร์เดียว, names) → held 1 ก้อน (ใบที่อ่านผ่านมาแล้วแต่ต้องกลับไปรอ เช่น ไฟล์จากลิงก์ที่มีรหัสนอกรายการ)
 * ScanRead.fit(labels, ใบที่มีในระบบ) → labels ที่ใบรถบริษัทใช้เลขใบเดิมของชิ้นเดิม + ใบที่ไฟล์ใหม่ไม่มีของชิ้นนั้นแล้ว (ยกเลิก)
 *   issues = [{key, line, need: {s|q|t|c|b}, why, s, q, t, c, b, so, car, name, raw, two, on, ok}] ทุกจุดที่ติด (ทุกขนส่ง) · ok = แก้แล้ว (มาจาก fix)
 *     ใบที่ยังมีจุดติดแม้จุดเดียวไม่เอาเข้าทั้งใบ (ไม่งั้นของขาดแล้วจอบอกว่าครบ) · bad = ข้อความของจุดที่ยังติด เฉพาะขนส่งที่เปิดใช้
 *   other = {ขนส่งอื่น: จำนวนแถว} ยังไม่เปิดใช้ ไม่เก็บ · sum = {ขนส่ง: {l: ใบ, q: ชิ้น, w: ใบที่ยังติด}} · drop = หัวคอลัมน์ที่ไม่เอาเข้า
 *
 * ScanRead.gaps(เลขงาน, ที่มีอยู่แล้ว, เช็กแล้วถึง) → เลขงานที่หายไป (จับออเดอร์ตกหล่นโดยไม่ต้องให้ใครพิมพ์จำนวน)
 *
 * เลขใบ: KEX / Best = Tracking · KEX 1 ออเดอร์มี Tracking เดียวแต่ส่งได้หลายกล่อง (multi) ของซ้ำหลายแถวเป็นเรื่องปกติ · Business Idea กับรถบริษัทไม่มี Tracking = เลขออเดอร์ (ช่อง Tracking มีเลขก็ใช้เลขนั้น)
 *   Business Idea ออเดอร์เดียวหลายกล่องแยกด้วยคอลัมน์ กล่องที่ → id ของกล่อง 1 = เลขใบ กล่องถัดไป = เลขใบ#2 (บาร์โค้ดบนใบเป็นเลขเดียวกัน จอยิงเลือกกล่องจากของที่หยิบ)
 *   รถบริษัท: เหมือนใบที่พิมพ์จากหน้าใบงานขนส่ง — ที่นอน (สินค้าที่ขาย) ชิ้นละใบ id = เลข#T1, #T2 · ของแถมทั้งออเดอร์รวมใบเดียว id = เลข#TG (multi = แบ่งหลายกล่องได้)
 *     QR บนใบเป็นเลขออเดอร์เหมือนกันหมด จอยิงเลือกใบจากของชิ้นแรก · ของแถม = คอลัมน์ ของแถม / ประเภท · ไม่บอก = รหัสขึ้นต้น FRE หรือชื่อขึ้นต้น แถม
 *
 * ของไม่มีรหัส: สินค้าจริงต้องมีรหัส ไม่มี = ติดด่าน · ของพิเศษ (ถุงคลุม ใบเบิก) คนกดบอกว่าไม่มีรหัสจริง ๆ → ได้รหัสแทน NOSKU-… จากชื่อ (ชื่อเดิม = รหัสเดิม)
 *   เคยรับเข้าระบบแล้ว ครั้งหน้าผ่านเอง · จอยิงให้กด ใส่แล้ว แทนการยิง · ที่นอน / ท็อปเปอร์ใช้ทางนี้ไม่ได้ (ยกเว้นหัวหน้า)
 * กันเลขมั่ว: รหัสที่พิมพ์เองต้องหน้าตาเหมือนรหัสจริง และถ้าเป็นรหัสที่รู้จัก ชื่อต้องไปทางเดียวกับของในแถว ไม่งั้นต้องกดยืนยัน + บอกคลัง
 *
 * ชีตรถบริษัทของโลจิส: ชื่อรถ · แบรนด์ + ขนาด + จำนวน 1 = ที่นอน · ของแถม + จำนวน (หลังช่องของแถม) · ช่อง Sup ในชีตนี้คือยี่ห้อ ไม่ใช่ขนส่ง · หมายเหตุเป็นเรื่องของคนรถ ไม่เก็บ
 * tem เดิม: รหัสอยู่ในวงเล็บท้ายชื่อ (คอลัมน์ Item) · ของหลายอย่างอยู่ช่องเดียวกันคนละบรรทัด จำนวนก็คนละบรรทัด · คอลัมน์ Name คือชื่อลูกค้า
 * เทมเพลต Business Idea (logis/bi-template.xlsx): มีช่อง ขนาดกล่อง ไม่มีช่องขนส่ง = Business Idea ทั้งไฟล์ · ขนาดกล่องของแถมไปอยู่ในหมายเหตุของใบ 'ใส่กล่อง M' น้องเห็นตอนยิง (ScanCore.wants)
 * ของที่ต้องเบิกจากทีม QA หรือกอง Return (รหัสเดียวกับของใหม่): ไฟล์มีคำว่า QA / Return ในแถวนั้น ช่องไหนก็ได้ที่ไม่ใช่ช่องลูกค้า → รหัสในใบต่อท้าย #QA / #RT (ScanCore.src) ส่วน names กับการกันรหัสใช้รหัสเดิม
 *   คำอยู่ที่ชื่อหรือขนาดของชิ้นไหน = ชิ้นนั้น · อยู่ช่องอื่นของแถว = ทุกอย่างในแถว · มีช่อง เบิกจาก และใส่ค่าไว้ = เชื่อช่องนั้นช่องเดียว (QA / Return / อย่างอื่น = ของปกติ)
 * ชื่อ เบอร์ ที่อยู่ลูกค้า ตัดทิ้งตรงนี้ ในเบราว์เซอร์ ก่อนส่งไปไหนทั้งนั้น: หยิบเฉพาะคอลัมน์ใน COL และลบเบอร์โทรที่ปนในหมายเหตุ
 */
(function (G) {
  'use strict';

  /* หัวตารางที่รู้จัก (ตัดช่องว่าง จุด ขีด แล้วเทียบ) — ตรงทั้งคำก่อน ค่อยหาที่มีคำนั้นอยู่ข้างใน · เรียงตามที่ต้องจับก่อน */
  const COL = {
    trk: ['tracking', 'trackingno', 'trackingnumber', 'เลขพัสดุ', 'เลขแทรคกิ้ง', 'แทรค'], to: ['เลื่อนไปวันที่', 'เลื่อนไป'], day: ['วันที่ส่ง', 'วันที่', 'date', 'orderdate'],
    car: ['ขนส่ง', 'supขนส่ง', 'sup', 'courier'], so: ['เลขออเดอร์', 'orderid', 'orderno', 'เลขorder', 'order', 'ออเดอร์'], sku: ['รหัสสินค้า', 'sku', 'รหัสsku', 'skuid', 'productcode', 'itemcode'],
    qty: ['จำนวน', 'qty', 'sumof', 'จน'], name: ['ชื่อสินค้า', 'แบรนด์', 'item', 'items', 'รายการสินค้า', 'รายการ', 'สินค้า', 'productname', 'product'], carton: ['ขนาดกล่อง', 'ไซส์กล่อง', 'ไซซ์กล่อง', 'กล่องไซส์', 'กล่องไซซ์', 'boxsize', 'cartonsize'], size: ['ขนาด', 'size', 'ไซซ์', 'ไซส์'], st: ['สถานะ', 'status'],
    from: ['เบิกจาก', 'เบิกของจาก'], box: ['กล่องที่'], type: ['ประเภท'], truck: ['ชื่อรถ', 'truck', 'รถ'], gift: ['ของแถม'], con: ['consign', 'consignno', 'เลขงาน'], note: ['หมายเหตุ', 'note', 'remark'],
  };
  const HEAD = ['วันที่ส่ง', 'ขนส่ง', 'เลขออเดอร์', 'Tracking', 'รหัสสินค้า', 'จำนวน', 'ชื่อสินค้า', 'สถานะ', 'เลื่อนไปวันที่', 'กล่องที่', 'ประเภท', 'ชื่อรถ', 'หมายเหตุ'];
  /* คำสั้น / คำกว้าง ต้องตรงทั้งหัว (ไม่งั้น 'เลขรายการ' กลายเป็นชื่อสินค้า) */
  const WHOLE = ['item', 'items', 'รายการ', 'สินค้า', 'product'];
  const QTY = /^(sumof)?(จำนวน|qty|จน)/;
  const PEOPLE = /ลูกค้า|ผู้รับ|โทร|เบอร์|ที่อยู่|customer|phone|tel|address|email|อีเมล|ไลน์|line/i;

  const S = (v) => String(v === null || v === undefined ? '' : v).trim();
  const U = (v) => S(v).toUpperCase();
  const flat = (v) => S(v).toLowerCase().replace(/[\s_.\/\-()]/g, '');
  const pad = (n) => String(n).padStart(2, '0');
  /** ไม่บอกปี = ปีที่ใกล้วันนี้ที่สุด (ไฟล์ปลายธันวาส่งต้นมกรา) */
  const nearY = (m, d, today) => { const y = +today.slice(0, 4), T = Date.parse(today); return [y, y - 1, y + 1].map((x) => iso(x, m, d)).filter(Boolean).sort((a, b) => Math.abs(Date.parse(a) - T) - Math.abs(Date.parse(b) - T))[0] || ''; };
  const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : ''; };

  const MON = [/^(jan|ม\.?ค|มกรา)/i, /^(feb|ก\.?พ|กุมภา)/i, /^(mar|มี\.?ค|มีนา)/i, /^(apr|เม\.?ย|เมษา)/i, /^(may|พ\.?ค|พฤษภา)/i, /^(jun|มิ\.?ย|มิถุนา)/i, /^(jul|ก\.?ค|กรกฎา)/i, /^(aug|ส\.?ค|สิงหา)/i, /^(sep|ก\.?ย|กันยา)/i, /^(oct|ต\.?ค|ตุลา)/i, /^(nov|พ\.?ย|พฤศจิกา)/i, /^(dec|ธ\.?ค|ธันวา)/i];
  /** วันที่จาก Excel (เลขลำดับวัน / Date) หรือข้อความ 27/12/2026 · 27/12/2569 · 27/12 · 2026-12-27 · 25 Dec 2026 · 25 ธ.ค. 69 · Fri, Dec 25 → 'YYYY-MM-DD' ('' = อ่านไม่ออก) */
  function dayOf(v, today) {
    if (v === '' || v === null || v === undefined) return '';
    if (v instanceof Date) return isNaN(v) ? '' : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') { if (v < 40000 || v > 80000) return ''; const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return d.toISOString().slice(0, 10); }
    const s = S(v), year = (y) => (y > 2400 ? y - 543 : y < 60 ? 2000 + y : y < 100 ? 1957 + y : y);
    let m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s); if (m) return iso(year(+m[1]), +m[2], +m[3]);
    m = /^(?:[A-Za-z]{3,9}\.?,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/.exec(s);
    if (m) { const k = MON.findIndex((x) => x.test(m[1])); return k < 0 ? '' : m[3] ? iso(year(+m[3]), k + 1, +m[2]) : nearY(k + 1, +m[2], today); }
    m = /^(\d{1,2})[\s\-\/.]*([A-Za-z\u0E01-\u0E4E][A-Za-z.\u0E01-\u0E4E]*)[\s\-\/.,]*(\d{2,4})?/.exec(s);
    if (m) { const k = MON.findIndex((x) => x.test(m[2])); return k < 0 ? '' : m[3] ? iso(year(+m[3]), k + 1, +m[1]) : nearY(k + 1, +m[1], today); }
    m = /^(\d{1,2})[-\/.](\d{1,2})(?:[-\/.](\d{2,4}))?/.exec(s); if (!m) return '';
    return m[3] ? iso(year(+m[3]), +m[2], +m[1]) : nearY(+m[2], +m[1], today);
  }
  const TRUCK = 'รถบริษัท';
  /** ขนส่งในไฟล์เขียนได้หลายแบบ → ชื่อเดียว · ไม่รู้จัก = คืนคำเดิม (ไม่เดาว่าเป็นรถบริษัท) */
  function carOf(v) { const t = U(v); return !t ? '' : /KEX|KERRY/.test(t) ? 'KEX' : /BEST/.test(t) ? 'Best' : /BUSINESS|^BI$/.test(t) ? 'Business Idea' : /รถ|บริษัท|TRUCK/.test(t) ? TRUCK : S(v).replace(/\s+/g, ' ').slice(0, 30); }
  const noPhone = (v) => S(v).replace(/(?:\+?66|0)[ \-]?\d(?:[ \-]?\d){6,9}(?!\d)/g, '').replace(/\s{2,}/g, ' ').trim();
  const hasSize = (n) => /\d(?:\.\d+)?\s*(ฟุต|ft|นิ้ว|ซม)/i.test(n);

  /** หาแถวหัวตาราง (ไม่จำเป็นต้องเป็นแถวแรก) → {at: แถว, col: {ช่อง: ลำดับคอลัมน์}, drop} · ไม่เจอ = null */
  function head(mx) {
    for (let r = 0; r < Math.min(mx.length, 30); r++) {
      const H = (mx[r] || []).map(flat), col = {}, used = new Set();
      if (H.filter(Boolean).length < 4) continue;
      Object.keys(COL).forEach((k) => { const j = COL[k].map((a) => H.findIndex((h, i) => !used.has(i) && h === a)).find((i) => i >= 0); if (j !== undefined) { col[k] = j; used.add(j); } });
      Object.keys(COL).forEach((k) => {
        if (col[k] !== undefined) return;
        const j = COL[k].map((a) => H.findIndex((h, i) => !used.has(i) && a.length > 3 && !WHOLE.includes(a) && h.includes(a) && !PEOPLE.test(h) && !(k === 'gift' && QTY.test(h)))).find((i) => i >= 0);
        if (j !== undefined) { col[k] = j; used.add(j); }
      });
      /* มีช่องของแถม = มีจำนวนสองช่อง: ช่องหน้าของแถมคือของสินค้า ช่องหลังคือของแถม */
      if (col.gift !== undefined) {
        const q = H.map((h, i) => (QTY.test(h) ? i : -1)).filter((i) => i >= 0), a = q.filter((i) => i < col.gift), b = q.filter((i) => i > col.gift);
        used.delete(col.qty); delete col.qty; if (a.length) { col.qty = a[a.length - 1]; used.add(col.qty); } if (b.length) { col.gqty = b[0]; used.add(col.gqty); }
        if (col.truck !== undefined && col.note !== undefined) { used.delete(col.note); delete col.note; }      // ยังดูแค่ว่ามีคำว่า QA / Return ไหม (side)
      }
      if (col.so === undefined || (col.sku === undefined && col.name === undefined && col.gift === undefined)) continue;
      return { at: r, col, side: sideOf(mx[r], used), drop: mx[r].map(S).filter((h, i) => h && !used.has(i)) };
    }
    return null;
  }

  /* ══ ของที่ต้องเบิกจากทีม QA หรือกอง Return ══
   * ธง qa ของแต่ละชิ้น: ไม่มี = ของปกติ · true = QA · 'RT' = Return (ใบที่เก็บไว้ก่อนมี Return ใช้ true อยู่แล้ว จึงไม่เปลี่ยนชื่อธง) */
  const SAY = { QA: 'QA', RT: 'Return' }, keyOf = (f) => (f === true ? 'QA' : f || ''), sayOf = (f) => SAY[keyOf(f)] || '', tail = (f) => (f ? '#' + keyOf(f) : '');
  const RTN = '(?:return(?:s|ed)?|rtn|รี(?:เทิร์น|เทิน|เทริน)|เบิก\\s*(?:จาก|ที่)?\\s*(?:กอง|ทีม|ของ|สินค้า)+\\s*คืน(?!นี้|วัน|เงิน|ก่อน))', END = '(?![A-Za-z0-9]|-\\d', CUT = 'ติดต่อ|เบิก|รับ|หยิบ|เอา|ใช้|ของ|จาก|ที่|กับ|ทีม|แผนก|ฝ่าย|ต้อง|ให้|สินค้า|งาน';
  const word = (w, more, lead) => ({ has: new RegExp('(^|[^A-Za-z0-9])' + w + END + more, 'i'), no: new RegExp('ไม่[^\\n]{0,14}' + w, 'i'), cut: new RegExp('(?:(?:' + CUT + lead + ')\\s*)+' + w + END + more + '|(^|[^A-Za-z0-9])' + w + END + more, 'gi') });
  const WQ = word('Q\\.?A\\.?', ')', ''), WR = word(RTN, '|\\s*(?:to|address|date|no|label|policy)\\b)', '|กอง|โซน|ฝั่ง');
  /** 'รับ Return กลับ' = คนรถไปรับของคืนจากลูกค้า ไม่ใช่เบิกมาส่ง · 'รับที่ Return' = เบิกมาส่ง */
  const BACK = new RegExp('(?:รับ|เก็บ)(?![^\\n]{0,10}(?:จาก|ที่))[^\\n]{0,14}' + RTN + '|' + RTN + '[^\\n]{0,14}(?:กลับ|ลูกค้า)', 'i'), DRAW = /เบิก[^\n]{0,14}(?:return|rtn|รี(?:เทิร์น|เทิน|เทริน))/i, back1 = (t) => BACK.test(t) && !DRAW.test(t), on1 = (W, t) => W.has.test(t) && !W.no.test(t);
  /** ข้อความ → false | true (QA) | 'RT' (Return) */
  const whence = (v) => { const t = S(v); return on1(WQ, t) || (on1(WR, t) && !back1(t) ? 'RT' : false); };
  /** ช่อง เบิกจาก: เขียนสั้นได้ (ของคืน / RT) เพราะหัวบอกอยู่แล้ว */
  const fromOf = (v) => { const t = S(v); return on1(WQ, t) || (on1(WR, t) || (/คืน|^r\.?t\.?$/i.test(t) && !/ไม่/.test(t)) ? 'RT' : false); };
  /** ข้อความที่เดาไม่ได้ว่าให้เบิกจากไหน → เหตุผลที่บอกคน · อ่านออก = '' */
  const unsure = (v) => { const t = S(v), r = on1(WR, t); return !r ? '' : on1(WQ, t) ? 'มีทั้งคำว่า QA และ Return นับเป็นของ QA' : back1(t) ? 'เขียนเรื่องรับของ Return กลับ ไม่ได้นับว่าต้องเบิกจาก Return' : ''; };
  /** คำเดียวที่เหลือไว้แทนข้อความทั้งช่อง (ไฟล์รถตัดข้อมูลลูกค้าก่อนส่งต่อ) อ่านซ้ำแล้วได้ความหมายเดิม */
  const hint = (v) => (unsure(v) ? (whence(v) ? 'QA / Return' : 'รับ Return กลับ') : sayOf(whence(v)));
  /** ท้ายรหัสในใบ → ธง (รหัส#QA → true · รหัส#RT → 'RT') */
  const flagOf = (s) => { const k = /#(QA|RT)$/.exec(S(s)); return !k ? false : k[1] === 'QA' ? true : k[1]; };
  /** ข้อความ → {qa: ธง, t: ข้อความที่ตัดคำว่า เบิกจาก QA / Return ออกแล้ว} */
  function qaOf(v) { const t = S(v), f = whence(t); return !f ? { qa: false, t } : { qa: f, t: t.replace((f === true ? WQ : WR).cut, (m, a) => a || ' ').replace(/[(\[]\s*[)\]]/g, ' ').replace(/^[\s\-–,/:*·]+|[\s\-–,/:*·]+$/g, '').replace(/ {2,}/g, ' ') }; }
  /** ช่องที่เหลือในตาราง (ไม่มีหัวก็นับ คนชอบจดข้าง ๆ ตาราง) ไว้ดูว่ามีคำว่า QA / Return ไหมเท่านั้น ไม่เก็บ · ช่องลูกค้าไม่ดู → [{i, qa: หัวคือ QA / Return}] */
  const headOf = (v) => { const w = whence(v); return w === 'RT' && !/^(?:เบิก|เบิกจาก|ของ)?(?:returns?|รีเทิร์น)$/i.test(flat(v)) ? false : w; };
  const sideOf = (row, used) => Array.from({ length: Math.max((row || []).length, 1) + 4 }, (_, i) => i).filter((i) => !used.has(i) && !PEOPLE.test(flat(row[i]))).map((i) => ({ i, qa: headOf(row[i]) }));
  const sideQa = (r, side) => (side || []).reduce((a, c) => { const t = S(r[c.i]); return a || (!t || t.length > 200 ? false : whence(t) || (c.qa && !/^([-–—0]+|no?|ไม่.*)$/i.test(t) ? c.qa : false)); }, false);
  /** ทั้งแถวเบิกจากไหน: ดูช่อง keys แล้วค่อยช่องที่เหลือ · ช่องสถานะที่เขียน Return = ของตีกลับ ไม่ใช่ที่เบิก */
  const rowQa = (g, r, side, keys) => keys.reduce((a, k) => a || ((w) => (k === 'st' && w === 'RT' ? false : w))(whence(g(r, k))), false) || sideQa(r, side);
  /** ใส่ธงให้ของในแถว: from = ช่อง เบิกจาก (ใส่ค่าไว้ = เชื่อช่องนี้) · more = ธงจากช่องอื่นของแถว → จำนวนของที่ได้จากคำที่ไม่บอกว่าชิ้นไหน */
  function pull(items, from, more) { const all = S(from) ? false : more; if (S(from) || all) items.forEach((x) => { const f = all || fromOf(from); if (f) x.qa = f; else delete x.qa; }); return all ? items.length : 0; }

  const CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];
  /* เจ้าที่ใช้เลขออเดอร์เป็นเลขใบ */
  const BYSO = ['Business Idea', TRUCK];
  const arab = (v) => S(v).replace(/[๐-๙]/g, (c) => '๐๑๒๓๔๕๖๗๘๙'.indexOf(c));
  /** กล่องที่: 2 · '2/3' · 'กล่อง 2' → 2 · อ่านไม่ได้ = 0 */
  function boxOf(v) { const m = /^(?:กล่อง(?:ที่)?|box)?\s*#?(\d{1,2})(?:\s*(?:\/|จาก|of)\s*\d{1,2})?$/i.exec(arab(v)); return m ? +m[1] : 0; }
  /** ขนาดกล่องที่ไฟล์บังคับ: 'กล่อง M' / 'ไซส์ m' → 'M' */
  const cartonOf = (v) => S(v).replace(/^(?:ใส่|ใช้)?\s*(?:กล่อง)?\s*(?:ไซส์|ไซซ์|ขนาด|size)?\s*/i, '').replace(/[\s\/]+/g, ' ').trim().toUpperCase().slice(0, 12);
  const isCode = (c) => c.length >= 4 && /\d/.test(c) && !/^\d+(\.\d+)?(X\d+(\.\d+)?)+(CM|MM|FT)?$/.test(c) && !/^\d{1,7}$/.test(c) && !/^\d+(PCS|PC|FT|CM|MM|KG|G|IN)$/.test(c);
  /** รหัสสินค้าที่ปนอยู่ในชื่อ → [{c: รหัส, x: ข้อความที่ต้องตัดออก}] · แบบ LNO9990000215 อยู่ตรงไหนก็ได้ · แบบอื่นต้องอยู่ในวงเล็บ */
  function codes(name) {
    const out = [], add = (c, x) => { c = c.replace(/\s+/g, '').toUpperCase(); if (!out.some((o) => o.c === c)) out.push({ c, x }); };
    name.replace(/(^|[^A-Za-z0-9])([A-Za-z]{2,5}\s?\d{7,12})(?![A-Za-z0-9])/g, (m, a, c) => { add(c, c); return m; });
    if (!out.length) name.replace(/\[\s*([A-Za-z0-9][A-Za-z0-9_-]{3,})\s*\]|\(\s*([A-Za-z0-9][A-Za-z0-9_-]{3,})\s*\)/g, (m, a, b) => { if (a || isCode(b.toUpperCase())) add(a || b, m); return m; });
    return out;
  }
  /** ชื่อสะอาด: ตัดรหัสออก เว้นวรรคเดียว ขนาดกลางชื่อ (5FT) ไปไว้ท้ายเป็น '5 ฟุต' — จอยิงใช้ขนาดท้ายชื่อวาดรูปไซซ์และเตือนผิดไซซ์ */
  function tidy(name, cut, size) {
    let n = S(name); (cut || []).forEach((x) => { n = n.replace(x, ' '); });
    n = n.replace(/[(\[]\s*[)\]]/g, ' ').replace(/[(\[]\s*$/, '').replace(/\s+/g, ' ').trim();
    size = S(size).replace(/\s+/g, ' '); size = { KING: '6', QUEEN: '5', SINGLE: '3.5', TWIN: '3.5' }[size.toUpperCase()] || size; if (/^\d+(\.\d+)?$/.test(size) && +size <= 12) size += ' ฟุต';
    if (size && n && !hasSize(n) && !n.toLowerCase().includes(size.toLowerCase())) n += ' ' + size;
    const m = n.match(/(^|[\s(])\d+(\.\d+)?\s*(ฟุต|ft\.?|นิ้ว)(?=[\s)]|$)/ig);
    if (m && m.length === 1) { const z = /(\d+(?:\.\d+)?)\s*(ฟุต|ft|นิ้ว)/i.exec(m[0]); n = n.replace(m[0], ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim() + ' ' + z[1] + ' ' + (/ft/i.test(z[2]) ? 'ฟุต' : z[2]); }
    return n.slice(0, 160);
  }
  const shape = (s) => s.replace(/[A-Z]/g, 'A').replace(/\d/g, '9');
  /* ══ ของไม่มีรหัส / เลขมั่ว ══ */
  /** รหัสแทนของพิเศษ (กติกาเดียวกับ ScanCore.bare) */
  const bare = (s) => S(s).indexOf('NOSKU-') === 0;
  /** รหัสของที่เบิกจาก QA / Return → รหัสเดิม · whose = ชื่อกองที่คนอ่าน (กติกาเดียวกับ ScanCore.plain / srcn) */
  const base = (s) => (/#(QA|RT)$/.test(S(s)) ? S(s).slice(0, -3) : s), whose = (s) => (base(s) === s ? '' : SAY[S(s).slice(-2)]);
  function bareCode(name) {
    const t = flat(S(name).replace(/^แถม\s*-?\s*/, '')); let a = 2166136261, b = 5381; if (!t) return '';
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; }
    return 'NOSKU-' + ((a >>> 0).toString(36).padStart(7, '0') + (b >>> 0).toString(36).padStart(7, '0')).toUpperCase();
  }
  const bits1 = (n) => Array.from(new Set(S(n).toLowerCase().replace(/แถม\s*-?/g, ' ').replace(/[()[\]"'.,/_-]+/g, ' ').split(/\s+/).filter(Boolean)));
  /* ชื่อเดิมถูกถามซ้ำทุกครั้งที่วาดหน้า (รายชื่อสินค้ามีเป็นพัน) ตัดคำครั้งเดียวพอ */
  const cutw = new Map(), words = (n) => { let w = cutw.get(n); if (!w) { if (cutw.size > 30000) cutw.clear(); w = bits1(n); cutw.set(n, w); } return w; };
  /** ชื่อไปทางเดียวกันแค่ไหน 0–1 */
  const like = (x, y) => { const a = words(x), b = words(y); return a.length && b.length ? 2 * a.filter((w) => b.includes(w)).length / (a.length + b.length) : 0; };
  /** ที่นอน / ท็อปเปอร์มีรหัสทุกตัว ไม่นับถุงหรือผ้าคลุมที่นอน */
  const mustCode = (n) => (/^(แถม\s*-?\s*)?ที่นอน/.test(S(n)) || /ท[๊็]?อปเปอร์|topper|mattress/i.test(n)) && !/ถุง|ปลอก|ผ้า|คลุม|เบาะ|กันเปื้อน|cover|protector|bag|sheet/i.test(n);
  /** เลขที่ไม่มีทางเป็นรหัสสินค้า: 1 · 123 · 0000000000 · ไม่มี · - */
  const fake = (s) => bare(s) || s.length < 4 || !/^[A-Z0-9][A-Z0-9._\/-]*$/.test(s) || !/\d/.test(s) || /^\d{1,7}$/.test(s) || /^(.)\1+$/.test(s);
  const LOOK = /^[A-Z]{2,5}\d{7,12}$/;
  const NOCODE = 'ขาดรหัสสินค้า', NOLIST = 'ไม่อยู่ในรายการสินค้า';
  const lines = (v) => S(v).split(/\r\n|\r|\n/).map((x) => x.trim());
  /** '1 ชิ้น' → 1 · อ่านไม่ได้ / 0 / มีเศษ = 0 */
  function num(v) { const n = +arab(v).replace(/,/g, '').replace(/\s*(ชิ้น|pcs?\.?|ea)$/i, '') || 0; return n > 0 && n < 1000 && n % 1 === 0 ? n : 0; }

  /** ของในแถว: ช่องเดียวมีได้หลายบรรทัด → [{n: ชื่อ, s: รหัส, q, why, need, raw, two}] · จำนวนบรรทัดไม่เท่ากับของ = ไม่เดา ให้คนใส่ */
  function split(get) {
    /* บรรทัดที่มีแต่คำว่า เบิก QA / Return = ของชิ้นบน ไม่ใช่ของอีกชิ้น · อยู่บรรทัดแรก = ทั้งช่อง */
    const tag = (k) => lines(get(k)).filter(Boolean).reduce((a, v) => { const x = qaOf(v); if (x.t) a.push(x); else if (a.length) a[a.length - 1].qa = x.qa; else a.qa = x.qa; return a; }, []), first = (l) => l.reduce((f, x) => f || x.qa, false);
    const A = tag('sku'), Q0 = lines(get('qty')).map(qaOf), Q = Q0.map((x) => x.t), F = Q.filter(Boolean), raw = F.join(' / '), Z = qaOf(get('size')), one = (l) => ({ t: l.map((x) => x.t).join(' '), qa: first(l) });
    let N = tag('name'); const every = Z.qa || A.qa || N.qa;
    if (A.length <= 1 && (A.length || !N.length)) N = [one(N)];
    else if (!A.length) {                                                     // บรรทัดที่มีแต่รหัส = รหัสของบรรทัดบน
      N = N.reduce((a, x) => { const c = codes(x.t); if (a.length && c.length === 1 && !tidy(x.t, [c[0].x]) && !codes(a[a.length - 1].t).length) a.push(one([a.pop(), x])); else a.push(x); return a; }, []);
    }
    const n = Math.max(A.length, A.length > 1 ? 0 : N.length, 1), pos = Q.length === n ? Q : F.length === n ? F : null, size = n === 1 ? Z.t : '';
    return Array.from({ length: n }, (_, i) => {
      const m = A.length > 1 && N.length !== n ? null : N[i], name = m ? m.t : '', c = A.length ? [] : codes(name), s = A.length ? U(A[i].t) : c.length === 1 ? c[0].c : '', q = pos ? num(pos[i]) : 0, why = [], need = {};
      if (!s) { need.s = 1; why.push(c.length > 1 ? 'มี ' + c.length + ' รหัสในบรรทัดเดียว' : NOCODE); }
      if (!q) { need.q = 1; why.push(!F.length ? 'ไม่มีจำนวน' : pos ? 'จำนวนไม่ถูกต้อง' : 'ของ ' + n + ' อย่าง แต่มีจำนวน ' + F.length + ' ตัว'); }
      const f = every || (m && m.qa) || (A[i] && A[i].qa) || (Q0.length === n ? Q0[i].qa : first(Q0));
      return Object.assign({ n: tidy(name, c.map((x) => x.x), size), s, q, why, need, raw: need.q ? raw : '', two: c.length > 1 ? c.map((x) => x.c) : null }, f ? { qa: f } : {});
    });
  }
  /** ของทั้งแถว · ชีตที่มีช่องของแถมแยก: ได้ของแถมต่อท้าย (gift: true) ช่องว่างหรือขีด = ไม่มี */
  function itemsOf(g, r, col) {
    if (col.gift === undefined) return split((k) => g(r, k));
    const v = (k) => { const x = g(r, k); return /^[-–—]+$/.test(S(x)) ? '' : x; }, out = [];
    if (S(v('name')) || S(v('sku'))) out.push.apply(out, split(v));
    if (S(v('gift'))) split((k) => (k === 'name' ? v('gift') : k === 'qty' ? v('gqty') : '')).forEach((x) => out.push(Object.assign(x, { gift: true })));
    return out;
  }
  const SOFT = /หมอน|ผ้า|ปลอก|ถุง|ชุดเครื่องนอน|pillow|blanket|duvet|protector|sheet/i;
  /** ออเดอร์รถบริษัท 1 ออเดอร์ → ที่นอนชิ้นละใบ + ของแถมใบเดียว */
  function carve(u, names) {
    const out = [], add = (n, lab, items, multi) => out.push(Object.assign({}, u, { id: u.code + '#T' + n, lab, items, multi })), strip = (x, q) => ({ s: x.s, q });
    let n = 0; u.items.filter((x) => !x.g).forEach((x) => { for (let k = 0; k < x.q; k++) add(++n, bare(x.s) || SOFT.test(names[base(x.s)]) ? 'สินค้า' : 'ที่นอน', [strip(x, 1)], false); });
    const f = u.items.filter((x) => x.g); if (f.length) add('G', 'ของแถม', f.map((x) => strip(x, x.q)), true);
    return out;
  }
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.s === b[i].s && x.q === b[i].q);
  /** Business Idea ที่แยกกล่องไว้แล้ว: ไฟล์ใหม่ไม่บอกกล่อง (tem) และของรวมเท่าเดิม = คงกล่องเดิม · ของเปลี่ยน หรือไฟล์ใหม่แบ่งกล่องน้อยลง = ใบที่เกินยกเลิก ไม่งั้นน้องต้องหยิบของซ้ำ */
  function boxes(labels, old) {
    const BI = 'Business Idea', by = (l) => { const m = new Map(); l.forEach((u) => { if (u.car === BI) { if (m.has(u.code)) m.get(u.code).push(u); else m.set(u.code, [u]); } }); return m; }, H = by(old.filter((u) => u.st !== 'cancel')), F = by(labels), out = [];
    const all = (l) => { const m = {}; l.forEach((u) => u.items.forEach((i) => { m[i.s] = (m[i.s] || 0) + i.q; })); return Object.keys(m).sort().map((k) => k + '×' + m[k]).join('|'); }, no = (u) => (u.id === u.code ? 1 : +u.id.slice(u.code.length + 1));
    labels.forEach((u) => {
      const h = u.car === BI ? H.get(u.code) || [] : [], f = h.length ? F.get(u.code) : null; if (!f) { out.push(u); return; }
      if (h.length > 1 && f.length === 1 && u.id === u.code && all(h) === all([u])) { h.forEach((x) => out.push(Object.assign({}, u, { id: x.id, lab: x.lab, items: x.items, note: x.note || u.note }))); return; }
      out.push(u); if (u !== f[0] || Math.max.apply(null, f.map(no)) !== f.length) return;
      h.forEach((x) => { if (!f.some((y) => y.id === x.id)) out.push({ id: x.id, code: x.code, so: x.so, car: x.car, lab: x.lab, truck: x.truck, day: x.day, items: x.items, multi: x.multi, st: 'cancel', to: '', note: x.note, cut: true }); });
    });
    return out;
  }
  /** ชิ้นเดิมต้องได้เลขใบเดิม แม้ไฟล์ใหม่สลับแถวหรือเพิ่มชิ้น (ไม่งั้นใบที่ตรวจแล้วกลายเป็นของเปลี่ยน)
   * ออเดอร์ที่อยู่ในไฟล์แต่ของชิ้นนั้นหายไป = ยกเลิกใบนั้น (ไม่งั้นใบค้างให้ยิงผ่านได้ทั้งที่ไม่ต้องส่ง) · ออเดอร์ที่ไม่อยู่ในไฟล์ไม่แตะ */
  function fit(labels, old) { labels = boxes(labels, old);
    const out = [], by = new Map(), had = new Map(), rank = (u) => (u.st === 'done' ? 0 : u.st === 'cancel' ? 3 : u.open ? 1 : 2);
    labels.forEach((u) => {
      /* ไฟล์ที่มาทางลิงก์ 3PL ฐานไม่ได้เก็บ multi ไว้ */
      if (u.car !== TRUCK) { out.push(u.car === 'KEX' ? Object.assign({}, u, { multi: true }) : u); return; }
      u = Object.assign({}, u, { multi: /#TG$/.test(u.id) });
      if (by.has(u.code)) by.get(u.code).push(u); else by.set(u.code, [u]);
    });
    old.forEach((u) => { if (u.car === TRUCK && by.has(u.code)) { if (had.has(u.code)) had.get(u.code).push(u); else had.set(u.code, [u]); } });
    by.forEach((L, code) => {
      const H = (had.get(code) || []).slice().sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1)), used = new Set(), at = new Map();
      const take = (u, x) => { at.set(u, x.id); used.add(x.id); }, one = (id) => /#T\d+$/.test(id), P = L.filter((u) => one(u.id));
      L.forEach((u) => { if (!one(u.id)) { at.set(u, u.id); used.add(u.id); } });
      P.forEach((u) => { const x = H.find((h) => one(h.id) && !used.has(h.id) && same(h.items, u.items)); if (x) take(u, x); });
      P.forEach((u) => { if (at.has(u)) return; const x = H.find((h) => one(h.id) && !used.has(h.id) && h.st !== 'cancel'); if (x) take(u, x); });
      let n = 0; P.forEach((u) => { if (at.has(u)) return; do { n++; } while (used.has(code + '#T' + n) || H.some((h) => h.id === code + '#T' + n)); at.set(u, code + '#T' + n); used.add(code + '#T' + n); });
      L.forEach((u) => out.push(at.get(u) === u.id ? u : Object.assign({}, u, { id: at.get(u) })));
      H.forEach((h) => { if (!used.has(h.id) && h.st !== 'cancel') out.push({ id: h.id, code: h.code, so: h.so, car: h.car, lab: h.lab, truck: h.truck, day: h.day, items: h.items, multi: h.multi, st: 'cancel', to: '', note: h.note, cut: true }); });
    });
    return out;
  }
  /** เลขงานในไฟล์ 3PL (Consign) = คำนำหน้าของขนส่ง + วันเดือนปี + 4 ตัวท้ายที่วิ่งจาก 0001 ใหม่ทุกวัน · 1 เลข = 1 ออเดอร์ */
  const conOf = (v) => U(S(v).replace(/\s+/g, ' ')).slice(0, 60);
  const RUN = /^(.*?)(\d{4})$/, DATED = /(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])\d{2}$/;
  /** เลขหาย = อาจตกไปทั้งออเดอร์ · known = {คำนำหน้า: [เลขที่เคยส่งมาแล้ว]} นับรวมกับไฟล์นี้ (ไม่ส่ง = ไม่รู้ว่าเคยส่งอะไร ไฟล์ที่เริ่มกลางทางไม่เตือน)
   * seen = {คำนำหน้า: เช็กแล้วถึงเลขไหน} ไม่ทวงซ้ำ · → [{k, lo, hi, miss: [เลขที่ต้องทวง], gone: ขาดทั้งหมดกี่เลข}] เฉพาะชุดที่วิ่งต่อกันจริง */
  function gaps(list, known, seen) {
    const m = {}, out = [];
    list.forEach((v) => { const x = RUN.exec(conOf(v)); if (x) (m[x[1]] = m[x[1]] || new Set()).add(+x[2]); });
    Object.keys(m).sort().forEach((k) => {
      const all = m[k]; ((known && known[k]) || []).forEach((n) => all.add(+n));
      const a = Array.from(all).sort((x, y) => x - y), day = !!known && DATED.test(k), lo = day || a[0] <= 5 ? Math.min(1, a[0]) : a[0], hi = a[a.length - 1], len = hi - lo + 1, miss = []; let gone = 0;
      if (!(a.length >= 3 && len <= a.length * 1.5) && !(day && len - a.length <= 100)) return;
      for (let i = lo; i <= hi; i++) if (!all.has(i)) { gone++; if (i > +((seen && seen[k]) || 0)) miss.push(i); }
      out.push({ k, lo, hi, miss, gone });
    });
    return out;
  }
  const four = (n) => String(n).padStart(4, '0');
  /** [7, 51, 52, 53] → 'BEST HRZ 2512690007, 0051–0053' */
  function spell(k, miss) {
    const a = []; miss.forEach((n) => { const z = a[a.length - 1]; if (z && z[1] === n - 1) z[1] = n; else a.push([n, n]); });
    return k + a.slice(0, 12).map((z) => four(z[0]) + (z[1] > z[0] ? '–' + four(z[1]) : '')).join(', ') + (a.length > 12 ? ' …' : '');
  }
  /** เลขงานที่รู้จัก → {คำนำหน้า: [เลข]} */
  function runs(list) { const m = {}; list.forEach((c) => { const x = RUN.exec(conOf(c)); if (x) (m[x[1]] = m[x[1]] || []).push(+x[2]); }); return m; }

  function read(mx, o) {
    const today = o.today, cars = o.cars || ['KEX'], h = head(mx || []), fix = o.fix || {}, known = o.known || {}, list = o.list || null, ours = (s) => !!list && !!list[s], weird = new Set(o.odd || []);
    if (!h) return { err: 'หาหัวตารางไม่เจอ ต้องมีอย่างน้อย ขนส่ง เลขออเดอร์ Tracking รหัสสินค้า (หรือ Item) จำนวน' };
    const bi = h.col.carton !== undefined && h.col.car === undefined && h.col.trk === undefined;      // เทมเพลต Business Idea
    if (h.col.trk === undefined && h.col.car === undefined && !bi) return { err: 'ไฟล์นี้ไม่มีคอลัมน์ Tracking' };
    const log = h.col.gift !== undefined && h.col.truck !== undefined;           // ชีตรถบริษัทของโลจิส
    const g = (r, k) => (h.col[k] === undefined ? '' : r[h.col[k]]), m = new Map(), none = [], loose = new Set(), broken = new Set(), names = {}, other = {}, issues = [], warn = [], days = {}, R = [], sum = {}, lost = [], many = new Set(), group = new Map(), cons = new Map(), hide = new Set(o.hide || []);
    let fresh = 0, hid = 0;

    /* ── รอบแรก: แต่ละแถวมีอะไร ── */
    mx.slice(h.at + 1).forEach((r, i) => {
      if (!r || !['so', 'trk', 'sku', 'name', 'gift'].some((k) => S(g(r, k)))) return;
      const line = h.at + 2 + i, raw = g(r, 'trk'), trk = U(raw).replace(/\s+/g, ''), cell = g(r, 'day'), day = dayOf(cell, today);
      if (S(cell) && !day) lost.push(line);
      const truck = S(g(r, 'truck')).replace(/\s+/g, ' ').replace(/^[-–—]+$/, '').slice(0, 60), sup = carOf(g(r, 'car')), items = itemsOf(g, r, h.col);
      const car = CARS.includes(sup) || U(sup) === 'JST' ? sup : truck || log ? TRUCK : bi ? 'Business Idea' : h.col.car === undefined ? cars[0] : sup, crt = cartonOf(g(r, 'carton')).replace(/^[-–—]+$/, '');
      if (!items.length) { none.push(line); return; }
      const f = rowQa(g, r, h.side, ['note', 'st', 'type']), od = S(g(r, 'from')) ? '' : ['name', 'gift', 'size', 'note', 'type'].map((k) => g(r, k)).concat(h.side.map((c) => r[c.i])).map(unsure).find(Boolean);
      if (pull(items, g(r, 'from'), f) > 1) warn.push('แถว ' + line + ' บอกว่าเบิก ' + sayOf(f) + ' แต่มีของหลายอย่าง นับเป็นของ ' + sayOf(f) + ' ทุกอย่าง ไม่ใช่ทั้งหมด แก้ได้ที่หน้าออเดอร์');
      if (od) warn.push('แถว ' + line + ' ' + od + ' ถ้าไม่ตรง แก้ได้ที่หน้าออเดอร์');
      if ((day || today) >= today) fresh++; if (hide.has(h.at + 1 + i)) hid++;
      R.push({ line, so: U(g(r, 'so')), trk, car, truck, gift: S(g(r, 'type')), day: day || (o.def ? '' : today), st: S(g(r, 'st')), to: dayOf(g(r, 'to'), today), crt, say: noPhone(g(r, 'note')), note: [crt && 'ใส่กล่อง ' + crt, noPhone(g(r, 'note'))].filter(Boolean).join(' / '), con: conOf(g(r, 'con')), box: S(g(r, 'box')),
        lost: (typeof raw === 'number' && raw > 999999999999999) || /^\d(\.\d+)?E\+\d+$/.test(trk), items });
    });
    if (!R.length) return { err: 'ชีตนี้ยังว่างอยู่' };
    /* แถวที่ไม่ลงวันที่: ตามแถวอื่นของออเดอร์เดียวกัน · ทั้งไฟล์ลงไว้วันเดียวและยังไม่ผ่าน = วันนั้น · ไม่มีเลย = ให้คนเรียกบอก (def) */
    if (R.some((r) => !r.day)) {
      const by = new Map(), ds = new Set(), k = (r) => r.so || r.trk; R.forEach((r) => { if (!r.day) return; ds.add(r.day); if (r.day > (by.get(k(r)) || '')) by.set(k(r), r.day); }); const one = ds.size === 1 ? Array.from(ds)[0] : '';
      R.forEach((r) => { if (!r.day) r.day = by.get(k(r)) || (one >= today ? one : '') || o.def(r.car, k(r)); });
    }
    R.forEach((r) => { if (boxOf(r.box) > 1 && (!r.car || r.car === 'Business Idea')) many.add(r.so || r.trk); });

    /* ── รหัสหน้าตาไม่เหมือนตัวอื่นทั้งไฟล์ = น่าจะพิมพ์ตกหรือเกิน ── */
    const cnt = {}; let all = 0; R.forEach((r) => r.items.forEach((x) => { if (x.s) { all++; cnt[shape(x.s)] = (cnt[shape(x.s)] || 0) + 1; } }));
    const std = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], strict = all >= 5 && cnt[std] >= all * 0.8;
    /* รหัสที่รู้จัก = ในระบบ + ในไฟล์นี้ที่หน้าตาปกติ · ของพิเศษที่เคยรับแล้วหรือเพิ่งกดในไฟล์นี้ = ชื่อเดียวกันผ่านหมด */
    const dict = {}, shapes = new Set(), sp = new Set(), real = new Set(), off = o.ask || {}, odd2 = [];
    R.forEach((r) => r.items.forEach((x, i) => { if (x.s && !fake(x.s) && (list ? ours(x.s) : !weird.has(x.s) && (!strict || shape(x.s) === std)) && !dict[x.s]) dict[x.s] = x.n; }));
    Object.keys(known).forEach((s) => { if (bare(s)) return; dict[s] = known[s]; shapes.add(shape(s)); real.add(bareCode(known[s])); });
    /* ปุ่มของพิเศษ: ที่นอน / ท็อปเปอร์ และชื่อที่มีรหัสอยู่แล้ว กดข้ามไม่ได้ ยกเว้นหัวหน้า หรือคลังเคยรับชื่อนี้เป็นของพิเศษแล้ว */
    const named = new Set(Object.keys(dict).map((s) => bareCode(dict[s]))), had = (n) => named.has(bareCode(n)) && known[bareCode(n)] === undefined, free = (n) => !!n && (!!o.boss || (!mustCode(n) && !had(n)));
    R.forEach((r) => r.items.forEach((x, i) => { if ((!x.s || (fake(x.s) && !ours(x.s))) && (fix[r.line + '.' + i] || {}).sp && free(x.n)) sp.add(bareCode(x.n)); }));
    const special = (n) => { const c = bareCode(n); return c && !off[c] && (sp.has(c) || (known[c] !== undefined && !real.has(c))) ? c : ''; };
    const twoSize = (a, b) => { const f = (n) => (/(\d+(?:\.\d+)?)\s*(?:ฟุต|ft)/i.exec(n) || [])[1], x = f(a), y = f(b); return !!x && !!y && +x !== +y; };
    const apart = (n, s) => !!n && !!dict[s] && (like(n, dict[s]) < 0.34 || twoSize(n, dict[s]));
    /** รหัสที่คนพิมพ์: ใช้ได้ไหม → {no: เหตุผลที่ยังไม่รับ ('' = รับ), y: กดยืนยันได้} */
    const judge = (s, n, yes) => {
      if (fake(s) && !ours(s)) return { no: '“' + s.slice(0, 20) + '” ไม่ใช่รหัสสินค้า' };
      if (list && !ours(s)) return { no: NOLIST };
      if (dict[s] !== undefined) return apart(n, s) && !yes ? { no: 'รหัสนี้คือ ' + dict[s] + ' ไม่ตรงกับของในแถว', y: true } : { no: '' };
      if (list) return { no: '' };
      const good = LOOK.test(s) || shapes.has(shape(s)) || (strict && shape(s) === std); if (!good && !o.boss) return { no: '“' + s.slice(0, 20) + '” ไม่ใช่รหัสสินค้า' };
      return (!good || weird.has(s) || (strict && shape(s) !== std && !shapes.has(shape(s)))) && !yes ? { no: 'หน้าตาไม่เหมือนรหัสอื่น อาจพิมพ์ตก', y: true } : { no: '' };
    };

    /* ── รอบสอง: เอาที่คนแก้มาใส่ แล้วรวมเป็นใบ ── */
    const ask = (r, key, need, why, x) => {
      const f = fix[key] || {}, u = Object.assign({ key, line: r.line, need, why, s: '', q: 0, t: r.lost ? '' : r.trk, c: r.car, b: 0, so: r.so, car: r.car, name: '', raw: '', two: null, off: !!f.off, no: '', y: false, sp: false, nw: '' }, x);
      if (need.s) {
        u.f = u.s; u.can = !u.two && free(u.name); u.had = had(u.name);
        if (f.sp && u.can) { u.s = bareCode(u.name); u.sp = true; } else if (f.s) { u.s = U(f.s).replace(/\s+/g, ''); Object.assign(u, judge(u.s, u.name, f.y === u.s)); }
        u.nw = list && !u.sp && u.s && !fake(u.s) && !ours(u.s) ? u.s : '';
      } if (f.q && need.q) u.q = num(f.q); if (f.t && need.t) u.t = U(f.t).replace(/\s+/g, ''); if (f.c && need.c) u.c = f.c; if (f.b && need.b) u.b = boxOf(f.b);
      u.ok = u.off || Object.keys(need).every((k) => (k === 's' ? u.sp || (f.s && !u.no) : k === 'q' ? u.q : k === 'b' ? u.b : k === 't' ? f.t && u.t.length >= 3 && u.t.length <= 60 : CARS.includes(u.c)));
      issues.push(u); return u;
    };
    R.forEach((r) => { if (r.con && !cons.has(r.con) && (!r.car || CARS.includes(r.car))) cons.set(r.con, r.car); });
    const stuck = new Set(), clashed = new Set(), done = [], ok1 = (car, r, trk) => car + '|' + (r.so || trk);
    const tally = (car) => sum[car] || (sum[car] = { l: 0, q: 0, w: 0 });
    R.forEach((r) => {
      let car = r.car, trk = r.trk, stop = false;
      if (!car) { const u = ask(r, r.line + '.c', { c: 1 }, 'ขาดขนส่ง'); if (u.off) return; if (u.ok) car = u.c; else stop = true; }
      if (car && !CARS.includes(car)) { other[car] = (other[car] || 0) + 1; return; }
      const co = car === TRUCK;
      const first = (r.items.find((x) => x.n) || {}).n || '', bySo = BYSO.includes(car);
      if (bySo && (!trk || r.lost)) trk = r.so;
      if (!trk || (r.lost && !bySo)) { const u = ask(r, r.line + '.t', { t: 1 }, bySo ? 'ขาดเลขออเดอร์' : trk ? 'Tracking เพี้ยน (Excel ตัดเลขท้าย)' : 'ขาด Tracking', { car, name: first }); if (u.off) return; if (u.ok) trk = u.t; else { stop = true; trk = ''; } }
      /* เลขเดียวหลายกล่อง: ไม่รู้ว่าแถวนี้อยู่กล่องไหน = ทุกกล่องของออเดอร์นี้ยังไม่ผ่าน */
      let box = 0;
      if (bySo && !co && trk && (r.box || many.has(r.so || r.trk))) {
        box = boxOf(r.box);
        if (!box) { const u = ask(r, r.line + '.b', { b: 1 }, r.box ? 'เลขกล่องอ่านไม่ออก' : 'ออเดอร์นี้มีหลายกล่อง แถวนี้ไม่บอกว่ากล่องไหน', { car, t: trk, name: first, raw: r.box }); if (u.off) return; if (u.ok) box = u.b; else { stop = true; broken.add(trk + '*'); } }
      }
      /* ออเดอร์เดียวแบ่งส่งทั้ง Business Idea และรถบริษัท เลขใบต้องไม่ชนกัน */
      const ids = (c) => c + (co ? '#T' : '') + (box > 1 ? '#' + box : '');
      let id = trk && ids(trk), L = trk && m.get(id);
      const clash = (l) => !!l && ((r.so && l.so && l.so !== r.so) || (car && l.car && l.car !== car));
      if (clash(L)) {
        const u = ask(r, r.line + '.t', { t: 1 }, L.so !== r.so ? 'Tracking ซ้ำกับออเดอร์ ' + L.so : 'Tracking เดียวกันแต่คนละขนส่ง (' + L.car + ')', { car, name: first }); if (u.off) return;
        if (u.ok && u.t !== trk) { trk = u.t; id = ids(trk); L = m.get(id); if (clash(L)) { u.ok = false; broken.add(id); clashed.add(trk); stop = true; } } else { u.ok = false; broken.add(id); clashed.add(trk); stop = true; }
      }
      const got = [], now = { r, car, trk, box, L: [] }; if (car && (r.so || trk)) done.push(now);
      r.items.forEach((x, i) => {
        const need = Object.assign({}, x.need), key = r.line + '.' + i, sure = (fix[key] || {}).sp; let why = x.why.slice(), s = x.s, q = x.q;
        const junk = !!s && !known[s] && !ours(s) && fake(s), odd1 = !!s && ((strict && shape(s) !== std) || weird.has(s)) && !known[s];
        if ((need.s || junk) && !x.two && !sure && special(x.n)) { s = special(x.n); delete need.s; why = why.filter((w) => w !== NOCODE); }
        else if (junk) { need.s = 1; why.unshift('“' + s.slice(0, 20) + '” ไม่ใช่รหัสสินค้า'); }
        else if (s && list && !ours(s) && !/ยกเลิก|cancel/i.test(r.st)) { need.s = 1; why.push(NOLIST); }      // ยกเลิก = ไม่ต้องรอรหัส
        else if (odd1 && !list) { need.s = 1; why.push('รหัสไม่เหมือนตัวอื่น อาจพิมพ์ตก'); }
        else if (s && known[s] && x.n && like(x.n, known[s]) < 0.2) odd2.push(s + '\n' + x.n);
        if (why.length) {
          const u = ask(r, key, need, why.join(' · '), { car, t: trk, s, q, name: x.n, raw: x.raw, two: x.two }); if (u.off) return; now.L.push({ x, u, odd: odd1 && !junk && !!need.s }); if (!u.ok) { stop = true; return; }
          if (need.s && !u.sp) { if (dict[u.s] === undefined) warn.push('แถว ' + r.line + ' พิมพ์รหัสเอง ' + u.s + ' ' + x.n + ' ยังไม่เคยมีในระบบ เช็กว่าพิมพ์ถูก'); else if (apart(x.n, u.s)) warn.push('แถว ' + r.line + ' ' + x.n + ' ใส่รหัส ' + u.s + ' ซึ่งในระบบคือ ' + dict[u.s]); }
          s = u.s; q = u.q;
        } else now.L.push({ x, s, q });
        if (bare(s)) { if (!names[s]) names[s] = noPhone(x.n); } else if (x.n) { if (!names[s] || (/^แถม/.test(names[s]) && !/^แถม/.test(x.n))) names[s] = x.n; } else if (!names[s]) names[s] = '';
        got.push({ s: s + tail(x.qa), q, g: co && (x.gift || (r.gift ? /แถม|gift|free/i.test(r.gift) : /^FRE/.test(s) || /^แถม/.test(x.n))) });
      });
      if (trk && stop) broken.add(id); if (stop && car && (r.so || trk)) stuck.add(ok1(car, r, trk));
      if (car && !cars.includes(car)) other[car] = (other[car] || 0) + 1;
      if (!trk) { if (car) tally(car).w++; return; }
      if (!L) { L = { id, code: trk, so: r.so || (bySo ? trk : ''), car, lab: '', truck: '', day: r.day, items: [], multi: car === 'KEX', st: 'wait', to: '', note: '', con: '', n: 0, off: 0, line: r.line }; m.set(id, L); }
      if (r.con && !L.con) L.con = r.con;
      if (box) { const k = car + '|' + trk, G2 = group.get(k) || new Map(); G2.set(box, L); group.set(k, G2); }
      if (co) { if (!r.truck) loose.add(trk); else if (!L.truck) L.truck = r.truck; else if (L.truck !== r.truck) warn.push('ออเดอร์ ' + trk + ' อยู่สองรถ: ' + L.truck + ', ' + r.truck + ' ใช้ ' + L.truck); }
      got.forEach((x) => { const it = L.items.find((y) => y.s === x.s && y.g === x.g); if (it) { it.q += x.q; if (car !== 'KEX') warn.push('ใบ ' + id.replace(/#T$/, '') + ' มี ' + (names[base(x.s)] || base(x.s)) + ' ซ้ำ นับรวมเป็น ' + it.q); } else L.items.push(x); });
      if (r.note && !L.note.includes(r.note)) L.note = (L.note ? L.note + ' / ' : '') + r.note;
      L.n++; if (r.day > L.day) L.day = r.day;
      if (/ยกเลิก|cancel/i.test(r.st)) { L.st = 'cancel'; L.off++; } else if (/เลื่อน|postpone/i.test(r.st)) { if (L.st !== 'cancel') L.st = 'post'; L.to = r.to || L.to; L.off++; }
    });

    group.forEach((g2, k) => {
      const a = Array.from(g2.keys()).sort((x, y) => x - y), hi = a[a.length - 1]; if (hi < 2) return;
      g2.forEach((u, n) => { u.lab = 'กล่อง ' + n + (hi === a.length ? '/' + hi : ''); });
      if (hi !== a.length) warn.push('ออเดอร์ ' + k.split('|')[1] + ' มีกล่อง ' + a.join(', ') + ' เช็กว่ากล่องอื่นตกไปไหม');
    });
    m.forEach((u) => { if (broken.has(u.id) || broken.has(u.code + '*')) stuck.add(u.car + '|' + (u.so || u.code)); });
    const labels = [];
    m.forEach((u) => {
      const on = cars.includes(u.car), t = tally(u.car);
      if (broken.has(u.id) || broken.has(u.code + '*')) { t.w++; return; }
      if (!u.items.length) return;                                            // ตัดออกหมดทุกบรรทัด
      if (o.hold && stuck.has(u.car + '|' + (u.so || u.code))) return;
      const co = u.car === TRUCK, tx = co ? u.code : u.id;
      if (u.off && u.off < u.n) warn.push((co ? 'ออเดอร์ ' : 'ใบ ') + tx + ' แจ้ง' + (u.st === 'cancel' ? 'ยกเลิก' : 'เลื่อน') + 'ไม่ครบทุกแถว ถือว่าทั้ง' + (co ? 'ออเดอร์' : 'ใบ'));
      const bed = co ? u.items.reduce((a, x) => a + (x.g ? 0 : x.q), 0) : 0;
      if (!co) u.items.forEach((x) => { delete x.g; }); u.items.sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));
      u.note = u.note.slice(0, 200); if (u.st !== 'post') u.to = '';
      if (u.items.length > 60 || bed > 40 || u.items.some((x) => x.q > 999)) { issues.push({ key: u.line + '.x', line: u.line, need: {}, why: 'ของเยอะผิดปกติ', t: tx, c: u.car, car: u.car, so: u.so, name: '', raw: '', two: null, s: '', q: 0, ok: false, off: false }); t.w++; return; }
      u.items.forEach((x) => { if (x.q >= 20) warn.push('ใบ ' + tx + ' มี ' + (names[base(x.s)] || base(x.s)) + ' ถึง ' + x.q + ' ชิ้น เช็กว่าถูกไหม'); });
      t.q += u.items.reduce((a, x) => a + x.q, 0); delete u.n; delete u.off; delete u.line;
      const L = co ? carve(u, names) : [u]; t.l += L.length;
      if (!on) return;
      days[u.day] = (days[u.day] || 0) + L.length; labels.push.apply(labels, L);
    });
    issues.forEach((u) => { u.on = !u.car || cars.includes(u.car); });
    Array.from(new Set(odd2)).slice(0, 5).forEach((x) => { const a = x.split('\n'); warn.push('รหัส ' + a[0] + ' ในไฟล์เขียน ' + a[1] + ' แต่ในระบบคือ ' + known[a[0]] + ' เช็กว่าใส่รหัสถูก'); });
    const odd = Object.keys(other).filter((c) => !CARS.includes(c)); if (odd.length) warn.push('ไม่ใช่ขนส่งที่ตรวจที่หน้านี้ ไม่โหลด: ' + odd.map((c) => c + ' ' + other[c] + ' แถว').join(', '));
    if (loose.size && cars.includes(TRUCK)) warn.push('ยังไม่บอกชื่อรถ ' + loose.size + ' ออเดอร์: ' + Array.from(loose).slice(0, 6).join(', ') + (loose.size > 6 ? ' …' : ''));
    if (none.length) warn.push('ไม่มีของในแถว ' + none.slice(0, 8).join(', ') + (none.length > 8 ? ' …' : '') + ' ข้ามไป');
    if (hid) warn.unshift('มีแถวที่ซ่อนอยู่ใน Excel ' + hid + ' แถว อ่านเข้ามาด้วย เช็กว่าตั้งใจส่ง');
    if (lost.length) warn.unshift('อ่านวันที่ไม่ออก ' + lost.length + ' แถว ถือเป็นวันนี้');
    const text = (u) => 'แถว ' + u.line + ' ' + u.why + (u.t ? ' ใบ ' + u.t : u.so ? ' ออเดอร์ ' + u.so : '');
    return { labels, names, issues, bad: issues.filter((u) => u.on && !u.ok).map(text), warn, other, sum, rows: R.length, drop: h.drop, days, cons: Array.from(cons, (x) => ({ c: x[0], car: x[1] })), fresh, hid, held: o.hold ? keep(done.filter((n) => cars.includes(n.car) && stuck.has(ok1(n.car, n.r, n.trk))), ok1, clashed) : [] };
  }

  /** ใบที่อ่านผ่านมาแล้ว → ก้อนเดียวกับ held · หลายกล่อง / รถบริษัทรวมกลับเป็นแถว แล้วอ่านใหม่ได้ใบเดิม */
  function back(L, names) {
    const a = L[0], co = a.car === TRUCK, M = new Map(), mx = [HEAD.concat('เลขงาน', 'ขนาดกล่อง', 'เบิกจาก')], fix = {}, cr = /^ใส่กล่อง ([^/]{1,12}?)(?: \/ |$)/;
    L.forEach((u) => {
      const bi = u.car === 'Business Idea', box = bi && u.id !== u.code ? +u.id.slice(u.code.length + 1) || '' : bi && L.length > 1 ? 1 : '', gift = co && /#TG$/.test(u.id), z = (cr.exec(u.note || '') || [])[1] || '', say = S(u.note).replace(cr, '');
      u.items.forEach((i) => { const k = [u.code, box, gift, i.s].join('|'); if (M.has(k)) M.get(k).q += i.q; else M.set(k, { u, s: i.s, q: i.q, box, gift, z, say }); });
    });
    M.forEach(({ u, s, q, box, gift, z, say }) => {
      const st = u.st === 'cancel' ? 'ยกเลิก' : u.st === 'post' ? 'เลื่อน' : '', sp = bare(s); if (sp) fix[mx.length + 1 + '.0'] = { sp: true };
      mx.push([u.day || '', u.car, u.so || '', u.code === u.so ? '' : u.code, sp ? '' : base(s), q, names[base(s)] || '', st, u.to || '', box, gift ? 'ของแถม' : co ? 'สินค้า' : '', u.truck || '', say, u.con || '', z, whose(s) || '-']);
    });
    return { car: a.car, so: a.so || a.code, day: L.reduce((d, u) => ((u.day || '') > d ? u.day : d), ''), st: a.st === 'wait' ? '' : a.st || '', to: a.to || '', con: a.con || '', truck: a.truck || '', hold: { mx, fix, odd: [], raw: {} } };
  }

  /** ออเดอร์ที่ยังขาดข้อมูล → ตารางย่อหัวเดียวกับแบบฟอร์มของเรา 1 แถว 1 รายการ ที่แก้ไปแล้วใส่ให้ ไม่ต้องแก้ซ้ำ · ชื่อที่มีหลายรหัสคงรหัสไว้ให้เลือก */
  function keep(list, key, clashed) {
    const M = new Map(); list.forEach((n) => { const k = key(n.car, n.r, n.trk); if (M.has(k)) M.get(k).push(n); else M.set(k, [n]); });
    return Array.from(M, ([k, l]) => {
      const mx = [HEAD.concat('เลขงาน', 'ขนาดกล่อง', 'เบิกจาก')], fix = {}, odd = [], raw = {}, a = l[0], f = (g) => (l.map(g).find(Boolean) || '');
      l.forEach(({ r, car, trk, box, L }) => L.forEach(({ x, u, s, q, odd: od }) => {
        const line = mx.length + 1, sp = u ? u.sp : bare(s), n = u ? u.q : q, code = sp ? '' : u ? (u.need.s ? x.s : u.s) : s;
        mx.push([r.day, car, r.so, trk === r.so || clashed.has(trk) ? '' : trk, code, n || '', x.two ? x.n + ' ' + x.two.map((c) => '[' + c + ']').join(' ') : x.n, r.st, r.to, box || r.box, x.gift ? 'ของแถม' : r.gift, r.truck, r.say, r.con, r.crt, sayOf(x.qa) || '-']);
        if (sp) fix[line + '.0'] = { sp: true }; else if (u && u.need.s && u.s && u.s !== u.f && !u.no) fix[line + '.0'] = { s: u.s, y: u.s };
        if (od && !odd.includes(x.s)) odd.push(x.s); if (u && !n && u.raw) raw[line] = u.raw;
      }));
      const st = f((n) => (/ยกเลิก|cancel/i.test(n.r.st) ? 'cancel' : '')) || f((n) => (/เลื่อน|postpone/i.test(n.r.st) ? 'post' : ''));
      return { car: a.car, so: k.slice(a.car.length + 1), day: l.reduce((d, n) => (n.r.day > d ? n.r.day : d), ''), st, to: f((n) => n.r.to), con: f((n) => n.r.con), truck: f((n) => n.r.truck), hold: { mx, fix, odd, raw } };
    });
  }
  /** อ่านออเดอร์ที่พักไว้ต่อ พร้อมที่คนแก้เพิ่ม (fix = {แถว.0: {s, q, sp, y, b, t, off}}) */
  function again(hold, o) {
    const f = Object.assign({}, hold.fix); Object.keys(o.fix || {}).forEach((k) => { f[k] = Object.assign({}, f[k], o.fix[k]); });
    const r = read(hold.mx, Object.assign({}, o, { fix: f, odd: hold.odd, hold: true, cars: CARS })); if (!r.err) r.issues.forEach((u) => { if (!u.raw && hold.raw && hold.raw[u.line]) u.raw = hold.raw[u.line]; }); return r;
  }

  /** ข้อความที่ก๊อปจาก Excel / Google Sheet (คั่นด้วย tab) → ตาราง · รองรับช่องที่มีขึ้นบรรทัดใหม่ในเครื่องหมายคำพูด */
  function paste(text) {
    const out = [[]]; let c = '', q = false; const t = String(text || '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"' && !c) q = true;
      else if (ch === '\t') { out[out.length - 1].push(c); c = ''; }
      else if (ch === '\n') { out[out.length - 1].push(c); c = ''; out.push([]); }
      else c += ch;
    }
    out[out.length - 1].push(c);
    return out.filter((r) => r.some((x) => x.trim()));
  }

  G.ScanRead = { items: itemsOf, SOFT, read, again, back, fit, gaps, spell, runs, conOf, head, paste, dayOf, carOf, noPhone, codes, tidy, split, bed: mustCode, hasSize, boxOf, cartonOf, bare, bareCode, base, SAY, sayOf, tail, flagOf, whence, fromOf, unsure, hint, qaOf, sideOf, sideQa, rowQa, pull, like, HEAD, PEOPLE, CARS, BYSO, TRUCK, NOLIST };
})(typeof window !== 'undefined' ? window : globalThis);
