/**
 * @file store.js — ตัวคิดของคลังของใช้ทีม (ไม่แตะหน้าจอ ไม่แตะฐาน) — tests: src/data/team-store.test.js
 *
 * ทุกตัวรับข้อมูลรูปเดียวกับ StoreDB.load() คืน (items / open / moves / po / equip)
 *   kindOf(m)                         ชื่อรายการของแถว (แถวนับตัดเบิก = นับตัดเบิก / นับเกิน / นับตรง)
 *   live(moves)                       แถวที่ยังนับ — ตัดคู่ "กลับรายการ" ออก (แถวเดิม + แถวกลับ ลงวันเดียวกันจึงหักล้างกันพอดี)
 *   onOrder(po)                       {id: ค้างรับ} จากใบสั่งที่ยังเปิด
 *   poOpenFor(po, id)                 [{po, line, left}] ใบที่ยังค้างรับของนี้ เก่าสุดก่อน
 *   looseIn(p, moves)                 รับเข้าไม่ผูกใบ ของในใบนี้ ตั้งแต่วันสั่ง (อาจรับซ้ำ)
 *   plan(items, moves, po, o)         ควรสั่งอะไร เท่าไร ภายในวันไหน · o = {today, from, days, cover}
 *                                     ของที่นับตัดเบิก: ใช้ต่อวันคิดตามรอบนับ (หลังวันนับก่อน .. วันนับล่าสุด) · qty = คงเหลือคาดวันนี้ (book = ในระบบ · last = วันนับล่าสุด)
 *
 * ใช้/วัน ตั้งต้น (item.per0 + per0_day วันที่ตั้ง) — ยอดจากระบบเดิม ใช้ระหว่างที่แอปยังมีข้อมูลน้อย
 *   startOf(item, C, U, today)        {per, day, from, n, need, on} · C = cutDays · U = useDays · on = ยังใช้ยอดตั้งต้นอยู่
 *                                     n = วันที่มีของจริงหลังวันที่ตั้ง: นับตัดเบิก = นับครั้งแรก..ล่าสุด · ลงเบิก = เบิกครั้งแรก..วันนี้
 *                                     ครบ 28 วัน (4 สัปดาห์) = เปลี่ยนไปใช้ยอดจริงเอง
 *   readRates(text, items)            ตาราง Excel ที่คัดลอกมา → {hits:[{id, name, per}], miss:[ชื่อ], bad:[ชื่อ], err} จับคู่ด้วยชื่อ / รหัส
 *
 * นับตัดเบิก (นับสต๊อกแล้วตัดส่วนที่ขาดเป็นใช้ไป — แถวที่มี cnt)
 *   cutDays(moves)                    {id: [วันนับ เรียง]} จากแถวที่ยังไม่ถูกกลับรายการ
 *   cutWin(days, end, lookback)       รอบคิดยอดใช้ {s, e}: e = วันนับล่าสุด ≤ end · s = วันนับแรกที่ไม่เก่ากว่า e − lookback (ไม่มีใช้ครั้งก่อนหน้า) · นับครั้งเดียว s = null
 *   useDays(moves)                    {id: {วัน: ใช้ไป (เบิก − คืน)}} · sumUse(map, a, b) รวมวัน a..b
 *   costPerOrder(items, moves, orders, o)  ค่าของใช้ต่อออเดอร์ตามรอบนับ (ไม่มีการนับ = สัปดาห์ จ.–อา.) · o = {start, end, today, hol}
 *   needsOrder(row)                   แถวของ plan ที่ต้องสั่งจริง (ของที่สั่งไว้แล้วพอ ไม่นับ)
 *   month(items, open, moves, o)      สรุปเดือน: ยกมา รับ เบิก คืน ปรับ คงเหลือ มูลค่า รายวัน ใครเบิก · o = {from (วันแรกที่โหลด), start, end}
 *   running(open, moves)              {moveId: คงเหลือหลังแถวนั้น} เรียงตามวันแล้วตามเลข
 *   parseTSV(text) · parseNum(s) · matchItem(items, q) · csv(rows) · fmt(n) · thDay(s)
 *   labelUrl(page, id, demo, qty) · readLabel(text) · labelQty(v)   ป้าย QR ติดชั้น: ลิงก์หน้าเบิกที่เลือกของชิ้นนั้นไว้ / อ่านกลับ {item} | {eq} | null
 *   eqLate(e, today) · eqCheckDue(e, today, days)
 *
 * เตรียมของก่อนวันโปร (แท็บสั่งซื้อ › 🎉 วันโปร)
 *   proKind(day, extra)               'double' วันเลขเบิ้ล 2.2–12.12 · 'mid' 15 / 25 / 28 · 'extra' วันโปรที่เพิ่มเองในตารางกะ · null
 *   promoDays(today, extra, n)        วันโปร n วันข้างหน้า (นับวันนี้) [{date, kind, label}] — กฎเดียวกับ RosterCalc.isPro
 *   ordersOf(log)                     {orders: {วัน: ออเดอร์}, fcast: {วัน: ยอดคาด}} จาก shiftLog ของสมุดกะ (orders-<วัน> · fcast-<วัน>)
 *   orderStats(orders, today, extra)  ออเดอร์วันธรรมดาเฉลี่ย 30 วัน + วันโปรแบบเดียวกันครั้งก่อน (guess(day))
 *   rates(items, moves, orders, o)    ใช้ต่อ 100 ออเดอร์จากของจริง = (เบิก − คืน) ÷ ออเดอร์ในช่วงเดียวกัน × 100 · o = {today, days, hol}
 *                                     ของที่นับตัดเบิก = ช่วงตามรอบนับ (by[id].win = {start, end, orders})
 *   promoPlan(items, moves, po, o)    วันโปรวันหนึ่งต้องใช้เท่าไร เหลือพอไหม ต้องสั่งเท่าไร ภายในวันไหน
 *                                     o = {today, day, orders, others:[{date, orders}], rates, from, days}
 *
 * ใบสั่งซื้อ A4 / รูปส่ง LINE
 *   bahtText(n)                       จำนวนเงินเป็นตัวหนังสือ (แบบ BAHTTEXT ของ Excel) 10701.5 → หนึ่งหมื่นเจ็ดร้อยเอ็ดบาทห้าสิบสตางค์
 *   thFull(day)                       '2026-12-12' → '12 ธันวาคม 2569'
 *   poDoc(po, items)                  ข้อมูลใบสั่งพร้อมพิมพ์ {no, sup, day, due, note, status, by, lines:[{n, id, name, size, unit, qty, price, amount, got}], total, words, got,
 *                                     sched: null | {dates, rows:[{n, name, unit, q:[ต่องวด], total}]}}
 *
 * แบ่งส่งรายสัปดาห์ (ใบสั่งทั้งเดือน) — บรรทัดใบสั่งมี plan = [{due, qty}] ได้ (รวมทุกงวด = จำนวนสั่ง) · ที่รับแล้ว (got) นับเข้างวดแรก ๆ ก่อน
 *   monthEnd(ym) · dowTh(day) 'จ.' · weekdays(from, to, dow)   วันในสัปดาห์ dow (0 อา … 6 ส) ทุกวันในช่วง
 *   split(qty, weights)               แบ่งเป็นจำนวนเต็ม รวมเท่าเดิม (เศษไปงวดที่เศษเยอะสุด · ทศนิยมไปงวดแรกที่มีน้ำหนัก) · น้ำหนักรวม 0 = เท่ากัน
 *   roundUse(dates, end, use)         น้ำหนักต่องวด = ใช้ตั้งแต่วันงวดนั้นถึงก่อนงวดถัดไป (งวดสุดท้ายถึง end) · use(day)
 *   rounds(line)                      [{due, qty, got, left}] · dueNow(line, today) ควรรับวันนี้ {qty, due, late}
 *   poRounds(po) · nextRound(po, today)  วันส่งทุกงวดของใบ · งวดค้างที่เร็วสุด {due, k, n, late} (ไม่แบ่งงวด = null)
 *   poLate(po, today)                 เลยกำหนด (กฎเดียวกับ store_po_late): บรรทัดแบ่งงวด = ที่ควรมาก่อนวันนี้ยังไม่ครบ · ไม่แบ่ง = ค้างและเลยกำหนด
 *   arrivals(po, items, skipId)       ของที่จะเข้า [{po, item, at, qty}] — แบ่งงวด = งวดที่ค้าง · ไม่แบ่ง = กำหนดส่ง ไม่มีใช้วันสั่ง + วันรอของ
 *   useModel(items, moves, po, o)     use(id, day) ใช้ต่อวันคาด — ใช้ต่อ 100 ออเดอร์ × ออเดอร์คาดของวันนั้น (วันโปรมากกว่า) · ไม่รู้ = ใช้ต่อวันปกติ
 *                                     o = {today, from, days, rates, orders(day) → ออเดอร์คาด | null}
 *   project(item, dates, qtys, o)     คาดคงเหลือตอนของแต่ละงวดจะมา [{due, before, after}] · o = {today, use, arr}
 *   monthNeed(item, from, end, o)     ควรสั่งทั้งช่วง from..end ให้เหลือราวจุดสั่งตอนจบ · o = {today, use, arr}
 *                                     ของขาดก่อน from (งวดแรก) ไม่นับรวม — งวดในช่วงนี้แก้ไม่ทันอยู่แล้ว (หน้าฟอร์มเตือนแยก)
 *   nextMonth(po)                     ทำใบเดือนหน้าจากใบนี้ {ym, wd} — เดือนที่มีงวดมากสุด (เท่ากันเอาเดือนหลัง) + 1 · วันส่งที่ใช้บ่อยสุด · ไม่แบ่งงวด = null
 *   moveShort(po, today)              ย้ายที่ขาดของงวดที่ถึงแล้ว (วันงวด ≤ วันนี้) ไปงวดถัดไป → {lines, moved:[{item, short, from:[วัน], to, add}]} | null
 *                                     งวดที่ถึงแล้วเหลือเท่าที่รับ (รับ 0 = ตัดงวดออก) · ไม่มีงวดหลังวันนี้ = เพิ่มงวดใหม่วันเดิมของสัปดาห์ · จำนวนรวมเท่าเดิม
 *                                     ที่ขาดจดไว้ในบรรทัด short:[{due, qty}] (งวดเดิมขาดเท่าไร) — คะแนนร้านยังเห็นว่างวดนั้นส่งไม่ครบ
 *   supScore(po, moves, from, today)  คะแนนร้าน {rows, bad} — งวดที่ถึงกำหนดช่วง from..เมื่อวาน (วันนี้ยังส่งได้ ไม่นับ)
 *                                     งวด = ใบ + วันส่ง · ตรงวันครบ = ทุกรายการได้ครบภายในวันงวด และไม่มีที่ขาดย้ายออก
 *                                     ส่งครบ % = เฉลี่ยแต่ละรายการแต่ละงวด (ได้ภายในวันงวด ÷ ที่ขอ) · ช้าเฉลี่ย = วันที่ได้ครบ − วันงวด (เฉพาะที่มาช้า)
 *                                     ค้างอยู่ = งวดที่เลยแล้วยังมาไม่ครบ · ใบยกเลิกนับเฉพาะงวดก่อนวันยกเลิก · ไม่แบ่งงวด = 1 งวดที่วันของเข้า (ไม่มีวัน = ไม่นับ)
 *                                     ของเข้า = เบิก/รับ kind in + กลับรายการ undo ที่ผูกใบ (รับก่อนช่วงที่โหลด = ถือว่ามาทัน)
 *                                     items = {ของ: {n งวด, late งวดที่ไม่ครบในวันงวด, days วันที่ช้ารวม}} — ย้ายที่ขาดไปงวดหน้า = ช้าถึงงวดถัดไป
 *   safety(items, moves, po, o)       🛡 จุดสั่งแนะนำ (ของกันขาด) ต่อรายการ · o = {today, from, rows: plan()} — ดูกฎที่ตัวฟังก์ชัน
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamStore
 */
(function (G) {
  'use strict';

  var KIND = { in: 'รับเข้า', out: 'เบิก', ret: 'คืน', adj: 'นับ / ปรับ', undo: 'กลับรายการ' };
  var EQ_ST = { ok: 'พร้อมใช้', use: 'ยืมอยู่', wait: 'รอซ่อม', fix: 'ส่งซ่อม', bad: 'เสีย', lost: 'หาย', off: 'ปลดระวาง' };
  var EQ_KIND = { add: 'เพิ่มเข้า', edit: 'แก้ข้อมูล', borrow: 'ยืม', return: 'คืน', repair: 'แจ้งซ่อม', fix: 'ซ่อม', check: 'ตรวจ', status: 'เปลี่ยนสถานะ' };
  // ประเภทที่เสนอให้เลือก (พิมพ์ประเภทอื่นได้ อักษรอังกฤษ 2–5 ตัว)
  var EQ_TYPES = [['PDA', 'เครื่องสแกนมือถือ'], ['SCN', 'เครื่องสแกน'], ['PRT', 'เครื่องพิมพ์'], ['COM', 'คอมพิวเตอร์'], ['MON', 'จอ'],
    ['TAB', 'แท็บเล็ต'], ['RAD', 'วิทยุสื่อสาร'], ['CRT', 'รถเข็น / แฮนด์ลิฟต์'], ['CAM', 'กล้อง'], ['ETC', 'อื่น ๆ']];
  var TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var TH_MONTH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  function r2(x) { var v = Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100; return v === 0 ? 0 : v; }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayDiff(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function byDay(a, b) { return cmp(a.day, b.day) || a.id - b.id; }

  /** ชื่อรายการของแถว — แถวจากนับตัดเบิก: นับตัดเบิก / นับเกิน / นับตรง */
  function kindOf(m) {
    if (m.cnt != null && m.kind !== 'undo') return m.kind === 'out' ? 'นับตัดเบิก' : m.qty > 0 ? 'นับเกิน' : 'นับตรง';
    return KIND[m.kind] || m.kind;
  }
  /** แถวที่ยังนับ (ตัดแถวที่ถูกกลับรายการ + แถวกลับรายการ) · undone = เลขแถวที่ถูกกลับแล้ว */
  function live(moves) {
    var undone = {};
    (moves || []).forEach(function (m) { if (m.kind === 'undo' && m.undo != null) undone[m.undo] = m.id; });
    return { list: (moves || []).filter(function (m) { return m.kind !== 'undo' && !undone[m.id]; }), undone: undone };
  }

  /** ค้างรับต่อของ จากใบสั่งที่ยังเปิด / รับบางส่วน */
  function onOrder(po) {
    var o = {};
    (po || []).forEach(function (p) {
      if (p.status !== 'open' && p.status !== 'part') return;
      (p.lines || []).forEach(function (l) { var left = r2(l.qty - l.got); if (left > 0) o[l.item] = r2((o[l.item] || 0) + left); });
    });
    return o;
  }

  /** ใบสั่งที่ยังค้างรับของนี้ เก่าสุดก่อน (วันสั่ง แล้วเลขใบ) — [{ po, line, left }] · หน้าเบิก/รับ ผูกรับเข้ากับใบแรกให้เอง */
  function poOpenFor(po, id) {
    var out = [];
    (po || []).forEach(function (p) {
      if (p.status !== 'open' && p.status !== 'part') return;
      (p.lines || []).forEach(function (l) { var left = r2(l.qty - l.got); if (l.item === id && left > 0) out.push({ po: p, line: l, left: left }); });
    });
    return out.sort(function (a, b) { return a.po.day < b.po.day ? -1 : a.po.day > b.po.day ? 1 : a.po.id - b.po.id; });
  }
  /** 🔗 ใบสั่งที่ผูกแถวรับเข้านี้ได้ (= store_po_link): แถวรับเข้าที่ยังไม่ผูก · ใบเปิดอยู่ มีของนี้ ค้าง ≥ จำนวน · สั่งไม่หลังวันรับ — เก่าสุดก่อน
   *  (ยังไม่กลับรายการ หน้าเว็บเช็คเอง) */
  function linkFor(m, po) {
    if (!m || m.kind !== 'in' || m.po != null) return [];
    return poOpenFor(po, m.item).filter(function (x) { return x.left >= m.qty && x.po.day <= m.day; });
  }
  /** รับเข้าที่ไม่ผูกใบสั่ง (ยังไม่กลับรายการ) ของที่อยู่ในใบนี้ ตั้งแต่วันสั่ง — อาจเป็นของใบนี้ที่รับผ่านหน้าเบิก/รับไปแล้ว (กดรับตามใบอีก = เบิ้ล) */
  function looseIn(p, moves) {
    var ids = {};
    (p && p.lines || []).forEach(function (l) { ids[l.item] = 1; });
    return live(moves).list.filter(function (m) { return m.kind === 'in' && !m.po && ids[m.item] && m.day >= p.day; });
  }

  /** ใช้ไปเท่าไรต่อของในช่วงวัน (เบิก − คืน) */
  function used(moves, start, end) {
    var u = {};
    live(moves).list.forEach(function (m) {
      if (m.day < start || m.day > end) return;
      if (m.kind === 'out') u[m.item] = r2((u[m.item] || 0) - m.qty);
      else if (m.kind === 'ret') u[m.item] = r2((u[m.item] || 0) - m.qty);
    });
    return u;
  }

  /** วันนับตัดเบิกของแต่ละของ (แถวที่มี cnt และยังไม่ถูกกลับรายการ) {id: [วัน เรียง]} */
  function cutDays(moves) {
    var c = {};
    live(moves).list.forEach(function (m) {
      if (m.cnt == null) return;
      var a = c[m.item] = c[m.item] || [];
      if (a.indexOf(m.day) < 0) a.push(m.day);
    });
    Object.keys(c).forEach(function (k) { c[k].sort(); });
    return c;
  }
  /** รอบคิดยอดใช้ของของที่นับตัดเบิก {s (ไม่รวมวันนี้), e} · e = วันนับล่าสุด ≤ end · นับครั้งเดียว = s null · ไม่เคยนับ = null */
  function cutWin(days, end, lookback) {
    var a = (days || []).filter(function (d) { return d <= end; });
    if (!a.length) return null;
    var e = a[a.length - 1], lim = addDays(e, -(lookback || 30)), s = null;
    for (var k = 0; k < a.length - 1; k++) if (a[k] >= lim) { s = a[k]; break; }
    if (s == null && a.length > 1) s = a[a.length - 2];   // รอบเดียวยาวกว่า lookback — ใช้รอบนั้นทั้งรอบ
    return { s: s, e: e };
  }
  /** ใช้ไปต่อของต่อวัน (เบิก − คืน รวมที่นับตัด) {id: {วัน: จำนวน}} */
  function useDays(moves) {
    var u = {};
    live(moves).list.forEach(function (m) {
      if (m.kind !== 'out' && m.kind !== 'ret') return;
      var x = u[m.item] = u[m.item] || {};
      x[m.day] = r2((x[m.day] || 0) - m.qty);
    });
    return u;
  }
  function sumUse(map, a, b) {
    var t = 0;
    Object.keys(map || {}).forEach(function (d) { if (d >= a && d <= b) t += map[d]; });
    return r2(t);
  }

  /**
   * ควรสั่ง: ใช้ต่อวันจาก o.days วันล่าสุด (ไม่ก่อนวันแรกที่มีข้อมูล · อย่างน้อย 7 วันกันวันเดียวเบิกเยอะแล้วตกใจ)
   * พอใช้อีกกี่วัน · สั่งภายในวันไหน (ก่อนของจะต่ำกว่าจุดสั่ง − วันรอของ) · แนะนำสั่ง = ใช้ต่อวัน × (วันรอของ + เผื่อ) + จุดสั่ง − คงเหลือ − ค้างรับ
   * status: out หมด · low ต่ำกว่าจุดสั่ง · order ถึงเวลาสั่ง · ok
   */
  var START_DAYS = 28;
  function startOf(i, C, U, today) {
    if (i.per0 == null || !(+i.per0 > 0)) return null;
    var d0 = i.per0_day || '', cut = (C || {})[i.id], f = null, e = null, u = (U || {})[i.id] || {};
    var ok = function (d) { return d >= d0 && d <= today; };
    if (cut && cut.length) { var a = cut.filter(ok); f = a[0] || null; e = a[a.length - 1] || null; }
    else { f = Object.keys(u).filter(function (d) { return u[d] > 0 && ok(d); }).sort()[0] || null; e = f && today; }
    var n = f ? dayDiff(f, e) : 0;
    return { per: +i.per0, day: i.per0_day || null, from: f, n: n, need: START_DAYS, on: n < START_DAYS };
  }
  function hasStart(items) { return (items || []).some(function (i) { return i.active && i.per0 > 0; }); }
  function plan(items, moves, po, o) {
    o = o || {};
    var today = o.today, days = o.days || 30, cover = o.cover == null ? 30 : o.cover;
    var first = (moves || []).reduce(function (m, x) { return !m || x.day < m ? x.day : m; }, null);
    var start = addDays(today, -(days - 1));
    if (o.from && o.from > start) start = o.from;
    if (first && first > start) start = first;
    var span = Math.max(7, dayDiff(start, today) + 1);
    var u = used(moves, start, today), oo = onOrder(po), C = cutDays(moves), U = hasStart(items) ? useDays(moves) : null;
    var a0 = o.from && first && o.from > first ? o.from : (first || start);   // นับครั้งเดียว: ยอดที่ตัดครั้งแรกนับตั้งแต่มีข้อมูล
    return (items || []).filter(function (i) { return i.active; }).map(function (i) {
      var per = r2(Math.max(0, u[i.id] || 0) / span), sp = span, q = i.qty, w = cutWin(C[i.id], today, days), real = per, S0 = startOf(i, C, U, today);
      if (w) {   // นับตัดเบิก — ใช้ต่อวันตามรอบนับ · คงเหลือคาด = ในระบบ − ที่คาดว่าใช้ไปหลังวันนับ (ส่วนที่ยังไม่ได้ลงเบิก)
        U = U || useDays(moves);
        var a = w.s ? addDays(w.s, 1) : a0;
        sp = w.s ? dayDiff(w.s, w.e) : Math.max(7, dayDiff(a, w.e) + 1);
        per = real = r2(Math.max(0, sumUse(U[i.id], a, w.e)) / sp);
        if (S0 && S0.on) per = S0.per;
        var rec = Math.max(0, sumUse(U[i.id], addDays(w.e, 1), today));
        q = r2(Math.min(i.qty, Math.max(0, i.qty - Math.max(0, per * dayDiff(w.e, today) - rec))));
      } else if (S0 && S0.on) per = S0.per;
      var on = oo[i.id] || 0, min = i.min_qty || 0, lead = i.lead_days || 0;
      var left = per > 0 ? q / per : null;
      var toMin = per > 0 ? (q + on - min) / per : null;
      var by = toMin == null ? null : addDays(today, Math.floor(toMin - lead));
      var target = per > 0 ? per * (lead + cover) + min : (min > 0 ? min * 2 : 0);
      var sug = Math.max(0, Math.ceil(r2(target - q - on)));
      var st = q <= 0 ? 'out' : min > 0 && q <= min ? 'low' : (by && by <= today && sug > 0) ? 'order' : 'ok';
      if ((st === 'low' || st === 'out') && q + on > min && on > 0) st = st === 'out' ? 'out' : 'wait';   // ของกำลังมา
      return { id: i.id, item: i, qty: q, book: i.qty, last: w ? w.e : null, per: per, left: left == null ? null : Math.floor(left), onOrder: on, by: by, suggest: sug, status: st, span: sp,
        real: real, start: S0, src: S0 && S0.on ? 'start' : per > 0 ? 'real' : null };
    });
  }

  /** แถวจาก plan() ที่ต้องสั่งจริง: หมด / ใกล้หมด / ถึงเวลาสั่ง — ยกเว้นที่ของในใบสั่งที่ค้างรับพอแล้ว (แนะนำสั่ง 0) */
  function needsOrder(r) { return (r.status === 'out' || r.status === 'low' || r.status === 'order') && (r.suggest > 0 || !r.onOrder); }

  /** คงเหลือตอนเริ่มวัน day ของทุกของ จากยอดยกมา ณ from */
  function openAt(open, moves, from, day) {
    var b = {};
    Object.keys(open || {}).forEach(function (k) { b[k] = open[k]; });
    (moves || []).forEach(function (m) { if (m.day >= from && m.day < day) b[m.item] = r2((b[m.item] || 0) + m.qty); });
    return b;
  }

  /** สรุปเดือน · o = {from: วันแรกของข้อมูลที่โหลด, start, end} */
  function month(items, open, moves, o) {
    var ob = openAt(open, moves, o.from, o.start), L = live((moves || []).filter(function (m) { return m.day >= o.start && m.day <= o.end; })).list;
    var price = {}, rows = {}, daily = {}, who = {}, nOut = 0;
    (items || []).forEach(function (i) {
      price[i.id] = i.price || 0;
      rows[i.id] = { id: i.id, item: i, open: ob[i.id] || 0, in: 0, out: 0, ret: 0, adj: 0, close: 0, outValue: 0, inValue: 0 };
    });
    var batches = {};
    L.forEach(function (m) {
      var r = rows[m.item]; if (!r) return;
      var d = daily[m.day] = daily[m.day] || { day: m.day, out: 0, in: 0 };
      if (m.kind === 'in') { r.in = r2(r.in + m.qty); r.inValue = r2(r.inValue + m.qty * price[m.item]); d.in = r2(d.in + m.qty * price[m.item]); }
      else if (m.kind === 'out') {
        r.out = r2(r.out - m.qty); r.outValue = r2(r.outValue - m.qty * price[m.item]); d.out = r2(d.out - m.qty * price[m.item]);
        var w = m.cnt != null ? '🔢 นับตัดเบิก' : m.who || '—'; who[w] = who[w] || { who: w, value: 0, n: 0 }; who[w].value = r2(who[w].value - m.qty * price[m.item]);
        if (!batches[m.batch]) { batches[m.batch] = 1; if (m.cnt == null) nOut++; who[w].n++; }
      } else if (m.kind === 'ret') r.ret = r2(r.ret + m.qty);
      else if (m.kind === 'adj') r.adj = r2(r.adj + m.qty);
    });
    var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.close = r2(r.open + r.in - r.out + r.ret + r.adj); return r; })
      .filter(function (r) { return r.item.active || r.open || r.in || r.out || r.ret || r.adj; });
    var days = [];
    for (var d = o.start; d <= o.end; d = addDays(d, 1)) days.push(daily[d] || { day: d, out: 0, in: 0 });
    var tot = list.reduce(function (a, r) { a.out = r2(a.out + r.outValue); a.in = r2(a.in + r.inValue); return a; }, { out: 0, in: 0 });
    return {
      rows: list, days: days, outValue: tot.out, inValue: tot.in, outCount: nOut,
      top: list.filter(function (r) { return r.outValue > 0 || r.out > 0; }).sort(function (a, b) { return b.outValue - a.outValue || b.out - a.out; }).slice(0, 5),
      who: Object.keys(who).map(function (k) { return who[k]; }).sort(function (a, b) { return b.value - a.value || b.n - a.n; }),
    };
  }

  /** คงเหลือหลังแต่ละแถว เรียงวัน → เลข · เริ่มจากยอดยกมา ณ วันแรกที่โหลด */
  function running(open, moves) {
    var b = {}, out = {};
    Object.keys(open || {}).forEach(function (k) { b[k] = open[k]; });
    (moves || []).slice().sort(byDay).forEach(function (m) { b[m.item] = r2((b[m.item] || 0) + m.qty); out[m.id] = b[m.item]; });
    return out;
  }

  /** ข้อความที่คัดลอกจาก Excel / Google Sheets (แท็บคั่น · ช่องที่มีขึ้นบรรทัดอยู่ในเครื่องหมายคำพูด) → แถว × ช่อง */
  function parseTSV(text) {
    var s = String(text == null ? '' : text).replace(/\r\n?/g, '\n'), rows = [], row = [], cell = '', q = false;
    if (s.indexOf('\t') < 0 && s.indexOf('\n') < 0) return s.trim() ? [[s.trim()]] : [];
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) {
        if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(function (r) { return r.map(function (x) { return x.trim(); }); }).filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }

  /** "1,200" "12.50 บาท" "฿35" → ตัวเลข · ว่าง / อ่านไม่ได้ = null */
  function parseNum(s) {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    var t = String(s == null ? '' : s).replace(/[,\s฿]|บาท/g, '');
    if (!t || !/^-?\d*\.?\d+$/.test(t)) return null;
    return Number(t);
  }

  /**
   * ใช้/วัน จากตาราง Excel ที่คัดลอกมา — จับคู่ด้วยรหัสหรือชื่อ (ไม่สนตัวเล็กใหญ่ / เว้นวรรคซ้ำ) ลำดับแถวไม่ต้องตรงกับแอป
   * ช่องตัวเลข: หัวตารางที่เขียน ใช้/วัน (ช่องแรกที่เจอ) · ไม่มีหัว = ต้องมีช่องตัวเลขช่องเดียว
   */
  function readRates(text, items) {
    var rows = parseTSV(text), out = { hits: [], miss: [], bad: [], err: '' }, by = {}, seen = {}, col = -1, h = -1;
    var key = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); };
    (items || []).forEach(function (i) { if (i.active) { by[key(i.name)] = i; by[key(i.id)] = i; } });
    if (!rows.length) { out.err = 'ยังไม่ได้วางตาราง'; return out; }
    rows.some(function (r, k) {
      var c = r.findIndex(function (x) { return /ใช้\s*(\/|ต่อ)\s*วัน/.test(x) && x.length <= 40; });
      if (c < 0 || r.filter(function (x) { return x !== ''; }).length < 2) return false;
      col = c; h = k; return true;
    });
    var body = rows.slice(h + 1).filter(function (r) { return r.length > 1; });
    if (col < 0) {
      var nums = {};
      body.forEach(function (r) { r.forEach(function (x, c) { if (!by[key(x)] && parseNum(x) != null) nums[c] = 1; }); });
      var ks = Object.keys(nums);
      if (ks.length !== 1) { out.err = ks.length ? 'มีช่องตัวเลขหลายช่อง — คัดลอกหัวตารางที่เขียนว่า ใช้/วัน มาด้วย หรือวางแค่ชื่อกับใช้/วัน' : 'ไม่เจอช่องใช้/วัน — คัดลอกชื่อของกับช่องใช้/วัน มาด้วยกัน'; return out; }
      col = +ks[0];
    }
    body.forEach(function (r) {
      var it = null, nm = '';
      r.forEach(function (x, c) { if (c === col) return; if (!it && by[key(x)]) it = by[key(x)]; if (!nm && x !== '' && parseNum(x) == null) nm = x; });
      var raw = r[col] == null ? '' : r[col], v = parseNum(raw);
      if (!it) { if (nm && v != null && !/^(รวม|ทั้งหมด|total)/i.test(nm)) out.miss.push(nm); return; }
      if (raw === '' || raw === '-' || v === 0) return;   // ไม่มียอด = ไม่ตั้งต้น
      if (v == null || v < 0 || v > 100000) { out.bad.push(it.name); return; }
      if (seen[it.id]) { if (seen[it.id].per !== r2(v)) out.bad.push(it.name + ' (มี 2 ยอด)'); return; }
      out.hits.push(seen[it.id] = { id: it.id, name: it.name, per: r2(v) });
    });
    if (!out.hits.length && !out.err) out.err = 'ไม่มีชื่อที่ตรงกับของในคลัง';
    return out;
  }

  /** จำนวนบนป้าย QR: มากกว่า 0 ไม่เกิน 1,000,000 ทศนิยมไม่เกิน 2 ตำแหน่ง · ว่าง / ผิดรูป = null */
  function labelQty(v) {
    var s = String(v == null ? '' : v).replace(/,/g, '').trim();
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
    var n = Number(s);
    return n > 0 && n <= 1e6 ? n : null;
  }
  /** ลิงก์บนป้าย QR ติดชั้น — ส่องด้วยกล้องมือถือแล้วเปิดหน้าเบิกที่เลือกของไว้ให้ · qty = จำนวนต่อการยิง 1 ครั้ง (ไม่ใส่ = พิมพ์จำนวนเอง)
   *  openExternalBrowser=1: ส่องด้วย LINE ก็เปิดใน Chrome / Safari (ที่ล็อกอินไว้แล้ว) ไม่ใช่เบราว์เซอร์ใน LINE */
  function labelUrl(page, id, demo, qty) {
    return String(page).replace(/[?#].*$/, '') + '?' + (demo ? 'team=demo&' : '') + 'openExternalBrowser=1#move/out/' + encodeURIComponent(id) + (labelQty(qty) ? '/' + labelQty(qty) : '');
  }
  /** อ่านป้าย QR ของแอปเรา: ป้ายของใช้ {item: รหัส, qty: จำนวน (ถ้ามี)} · บัตรอุปกรณ์ {eq: รหัส} · อย่างอื่น null */
  function readLabel(text) {
    var m = /^https?:\/\/[^#]*#(move\/(?:out|in|ret)|eq)\/([^\/?#]+)(?:\/([^\/?#]+))?$/.exec(String(text == null ? '' : text).trim()), id, n;
    if (!m) return null;
    if (m[3] != null && (m[1] === 'eq' || !(n = labelQty(m[3])))) return null;
    try { id = decodeURIComponent(m[2]).toUpperCase(); } catch (e) { return null; }
    return m[1] === 'eq' ? { eq: id } : n ? { item: id, qty: n } : { item: id };
  }

  /** หาของจากคำที่พิมพ์ / สแกน: ป้าย QR ของแอป → บาร์โค้ด → รหัส → ชื่อตรง → ชื่อมีคำนี้ (ต้องเจออันเดียว) · เลิกใช้แล้วไม่นับ */
  function matchItem(items, q) {
    var lb = readLabel(q), t = String(lb ? lb.item || '' : q == null ? '' : q).trim(), lt = t.toLowerCase();
    if (!t) return null;
    var a = (items || []).filter(function (i) { return i.active; });
    return a.filter(function (i) { return i.barcode && i.barcode === t; })[0] ||
      a.filter(function (i) { return i.id === t.toUpperCase(); })[0] ||
      a.filter(function (i) { return i.name.toLowerCase() === lt; })[0] ||
      (function () { var m = a.filter(function (i) { return i.name.toLowerCase().indexOf(lt) >= 0; }); return m.length === 1 ? m[0] : null; })();
  }

  /** CSV ที่ Excel เปิดภาษาไทยได้ (มี BOM) */
  function csv(rows) {
    return '﻿' + rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  function fmt(n, dec) {
    if (n == null || !isFinite(n)) return '';
    return Number(n).toLocaleString('en-US', { maximumFractionDigits: dec == null ? 2 : dec, minimumFractionDigits: 0 });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  /** '2026-12-11' → '11 ธ.ค.' (ปีอื่น → '11 ธ.ค. 68') */
  function thDay(s, thisYear) {
    if (!s) return '';
    var p = String(s).slice(0, 10).split('-');
    var y = +p[0] + 543, cur = thisYear ? +String(thisYear).slice(0, 4) + 543 : y;
    return +p[2] + ' ' + TH_MON[+p[1] - 1] + (y !== cur ? ' ' + String(y).slice(2) : '');
  }
  function thMonth(ym) { var p = String(ym).split('-'); return TH_MONTH[+p[1] - 1] + ' ' + (+p[0] + 543); }

  function eqLate(e, today) { return e.status === 'use' && !!e.due && e.due < today; }
  function eqCheckDue(e, today, days) { return e.status !== 'off' && e.status !== 'lost' && (!e.checked || dayDiff(e.checked, today) > (days || 30)); }

  /* ══ เตรียมของก่อนวันโปร ══ */
  var PRO_MID = [15, 25, 28];
  function median(a) {
    if (!a.length) return null;
    var x = a.slice().sort(function (p, q) { return p - q; }), h = x.length >> 1;
    return x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2;
  }
  /** ชนิดวันโปร — กฎเดียวกับ RosterCalc.isPro (+ วันที่เพิ่มเอง extra = [{date}]) */
  function proKind(s, extra) {
    var m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (d === m && m >= 2) return 'double';
    if ((extra || []).some(function (p) { return p && p.date === s; })) return 'extra';
    return PRO_MID.indexOf(d) >= 0 ? 'mid' : null;
  }
  function proLabel(s, kind) {
    var m = +s.slice(5, 7), d = +s.slice(8, 10);
    return kind === 'double' ? m + '.' + m : d + ' ' + TH_MON[m - 1];
  }
  /** วันโปร n วันข้างหน้า นับวันนี้ด้วย */
  function promoDays(today, extra, n) {
    var out = [];
    for (var i = 0; i < (n || 45); i++) {
      var d = addDays(today, i), k = proKind(d, extra);
      if (k) out.push({ date: d, kind: k, label: proLabel(d, k) });
    }
    return out;
  }
  /** ออเดอร์ของวัน + ยอดคาด จาก shiftLog (map รหัส → รายการ) */
  function ordersOf(log) {
    var o = {}, f = {};
    Object.keys(log || {}).forEach(function (k) {
      var e = log[k];
      if (!e || typeof e.date !== 'string') return;
      if (e.kind === 'orders' && typeof e.orders === 'number' && e.orders >= 0 && k === 'orders-' + e.date) o[e.date] = e.orders;
      else if (e.kind === 'fcast' && typeof e.orders === 'number' && e.orders > 0 && k === 'fcast-' + e.date) f[e.date] = e.orders;
    });
    return { orders: o, fcast: f };
  }
  /**
   * วันธรรมดา = ไม่ใช่วันโปร 30 วันก่อนวันนี้ (เฉลี่ย) · guess(day) = วันโปรแบบเดียวกัน 3 ครั้งล่าสุดก่อนวันนี้ (เฉลี่ย)
   * เลขเบิ้ลเทียบเลขเบิ้ล · 15 / 25 / 28 เทียบกันเอง · วันที่เพิ่มเองเทียบกันเอง
   */
  function orderStats(orders, today, extra) {
    var from = addDays(today, -30), norm = [], days = Object.keys(orders || {}).filter(function (d) { return d < today; }).sort();
    days.forEach(function (d) { if (d >= from && !proKind(d, extra)) norm.push(orders[d]); });
    var avg = norm.length ? Math.round(norm.reduce(function (a, v) { return a + v; }, 0) / norm.length) : null;
    return {
      normal: avg, normalDays: norm.length,
      guess: function (day) {
        var k = proKind(day, extra), last = days.filter(function (d) { return proKind(d, extra) === k; }).slice(-3).reverse()
          .map(function (d) { return { date: d, orders: orders[d] }; });
        return { kind: k, last: last, orders: last.length ? Math.round(last.reduce(function (a, x) { return a + x.orders; }, 0) / last.length) : null };
      },
    };
  }
  /**
   * ใช้ต่อ 100 ออเดอร์จากของจริง — ช่วง: o.days วันก่อนวันนี้ (ถึงเมื่อวาน) ไม่ก่อนวันแรกที่มีข้อมูลคลัง / ออเดอร์
   * ออเดอร์ = ที่กะเช้ากรอก + วันที่ลืมกรอก (ไม่ใช่วันหยุด o.hol) ใช้ค่ากลางของวันที่กรอกแทน
   * ok = ข้อมูลพอ: ช่วงอย่างน้อย 14 วัน และกรอกออเดอร์อย่างน้อย 7 วัน — ไม่พอ rate = null
   * คืน {start, end, span, have, missing, orders, ok, by: {id: {used, rate}}}
   */
  function rates(items, moves, orders, o) {
    o = o || {};
    var end = addDays(o.today, -1), start = addDays(o.today, -(o.days || 90));
    var fm = (moves || []).reduce(function (m, x) { return !m || x.day < m ? x.day : m; }, null);
    var fo = Object.keys(orders || {}).sort()[0] || null;
    if (fm && fm > start) start = fm;
    if (fo && fo > start) start = fo;
    var hol = {}, rec = [], miss = 0, span = 0;
    (o.hol || []).forEach(function (h) { hol[h && h.date ? h.date : h] = 1; });
    for (var d = start; d <= end; d = addDays(d, 1)) {
      span++;
      if (orders && orders[d] != null) rec.push(orders[d]); else if (!hol[d]) miss++;
    }
    var med = median(rec) || 0, tot = r2(rec.reduce(function (a, v) { return a + v; }, 0) + med * miss);
    var ok = !!fm && !!fo && span >= 14 && rec.length >= 7 && tot > 0;
    var S1 = hasStart(items), u = ok ? used(moves, start, end) : {}, by = {}, C = ok || S1 ? cutDays(moves) : {}, U = S1 ? useDays(moves) : null;
    /** ออเดอร์เฉลี่ยต่อวัน (นับวันหยุดด้วย) 30 วันถึงวัน e — กรอกไม่ถึง 7 วัน = null */
    function dayAvg(e) {
      if (e > end) e = end;
      var s = addDays(e, -29), a = [], ms = 0, n = 0;
      if (!fo || fo > e) return null;
      if (fo > s) s = fo;
      for (var d = s; d <= e; d = addDays(d, 1)) { n++; if (orders[d] != null) a.push(orders[d]); else if (!hol[d]) ms++; }
      var m = median(a) || 0, sum = a.reduce(function (x, v) { return x + v; }, 0) + m * ms;
      return a.length >= 7 && sum > 0 ? sum / n : null;
    }
    (items || []).forEach(function (i) {
      var S0 = startOf(i, C, U, o.today);
      if (S0 && S0.on) {   // ยังใช้ยอดตั้งต้น — เทียบกับออเดอร์เฉลี่ยต่อวันช่วงเดียวกับที่ยอดนั้นมาจาก (30 วันก่อนวันที่ตั้ง)
        var av = dayAvg(S0.day ? addDays(S0.day, -1) : end) || dayAvg(end);
        by[i.id] = { used: r2(Math.max(0, u[i.id] || 0)), rate: av ? r2(S0.per / av * 100) : null, start: true };
        return;
      }
      var x = Math.max(0, u[i.id] || 0), w = ok ? cutWin(C[i.id], end, o.days || 90) : null;
      if (!w) { by[i.id] = { used: r2(x), rate: ok ? r2(x / tot * 100) : null }; return; }
      // นับตัดเบิก — ยอดใช้กับออเดอร์ช่วงเดียวกันตามรอบนับ (ถึงวันนับล่าสุด ไม่ใช่ถึงเมื่อวาน)
      U = U || useDays(moves);
      var a = w.s ? addDays(w.s, 1) : start, n = 0, od = 0;
      for (var d2 = a; d2 <= w.e; d2 = addDays(d2, 1)) { n++; if (orders && orders[d2] != null) od += orders[d2]; else if (!hol[d2]) od += med; }
      x = Math.max(0, sumUse(U[i.id], a, w.e));
      by[i.id] = { used: r2(x), rate: n >= 7 && od > 0 ? r2(x / od * 100) : null, win: { start: a, end: w.e, orders: r2(od) } };
    });
    return { start: start, end: end, span: span, have: rec.length, missing: miss, orders: tot, ok: ok, by: by };
  }
  /**
   * วันโปร o.day ต้องใช้เท่าไร — ใช้ต่อ 100 ออเดอร์: หัวหน้าใส่เอง (item.per100) ก่อน ไม่ใส่ใช้ o.rates (จาก rates()) · 0 = ไม่เกี่ยวกับออเดอร์
   * เหลือก่อนวันโปร = คงเหลือ − ใช้ต่อวัน (ช่วงปกติ) × วันที่เหลือ − ส่วนที่วันโปรก่อนหน้า (o.others) ใช้เกินวันปกติ + ใบสั่งที่จะมาถึงก่อนวันโปร
   *   ใบสั่งมาถึง = กำหนดส่ง ไม่มีใช้วันสั่ง + วันรอของ · แบ่งงวด = วันส่งแต่ละงวด — ถึงก่อนวันโปรอย่างน้อย 1 วันจึงนับ
   * วันโปรใช้ = ใช้ต่อ 100 × ออเดอร์คาด ÷ 100 · ควรสั่ง = วันโปรใช้ + จุดสั่ง − เหลือก่อนวันโปร (หลังโปรยังไม่ต่ำกว่าจุดสั่ง)
   * สั่งภายใน = วันโปร − วันรอของ − 1 (ของถึงก่อนวันโปร 1 วัน) · เลยแล้ว = late
   * status: skip ไม่เกี่ยว · norate ยังไม่รู้ใช้ต่อ 100 · noord ยังไม่มีออเดอร์คาด · late ไม่ทันแล้ว · short ต้องสั่ง · ok พอ
   */
  function promoPlan(items, moves, po, o) {
    var today = o.today, day = o.day, n = Math.max(0, dayDiff(today, day)), R = o.rates || {};
    var base = {};
    plan(items, moves, po, { today: today, from: o.from, days: o.days, cover: 0 }).forEach(function (r) { base[r.id] = r; });
    var inc = {};
    arrivals(po, items).forEach(function (a) { if (a.at < day) inc[a.item] = r2((inc[a.item] || 0) + a.qty); });   // แบ่งงวด = นับเฉพาะงวดที่มาก่อนวันโปร
    var others = (o.others || []).filter(function (x) { return x.date >= today && x.date < day && x.orders > 0; });
    return (items || []).filter(function (i) { return i.active; }).map(function (i) {
      var set = i.per100 != null && i.per100 !== '', rate = set ? +i.per100 : (R[i.id] == null ? null : R[i.id]);
      var b = base[i.id] || { per: 0 }, per = b.per || 0, min = i.min_qty || 0;
      var r = { id: i.id, item: i, rate: rate, src: set ? 'set' : rate == null ? null : b.src === 'start' ? 'start' : 'auto', per: per, days: n, incoming: inc[i.id] || 0, extra: 0,
        before: null, need: null, after: null, short: null, by: addDays(day, -(i.lead_days || 0) - 1), late: false, status: 'norate' };
      r.late = r.by < today;
      if (rate === 0) { r.status = 'skip'; return r; }
      if (rate != null) others.forEach(function (x) { r.extra = r2(r.extra + Math.max(0, rate * x.orders / 100 - per)); });
      r.before = r2((b.qty == null ? i.qty : b.qty) - per * n - r.extra + r.incoming);   // คงเหลือคาด (นับตัดเบิก)
      if (rate == null) return r;
      if (!(o.orders > 0)) { r.status = 'noord'; return r; }
      r.need = r2(rate * o.orders / 100);
      r.after = r2(r.before - r.need);
      r.short = Math.max(0, Math.ceil(r2(r.need + min - r.before)));
      r.status = r.short > 0 ? (r.late ? 'late' : 'short') : 'ok';
      return r;
    });
  }

  /* ══ ใบสั่งซื้อ A4 / รูปส่ง LINE ══ */
  var TH_D = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'], TH_P = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  /** ตัวเลขเต็ม (สตริงหลัก) → คำอ่าน · หลักหน่วยเป็น 1 ในเลขที่ยาวกว่าหนึ่งหลัก = เอ็ด */
  function thWords(s) {
    s = String(s).replace(/^0+/, '');
    if (!s) return '';
    if (s.length > 6) return thWords(s.slice(0, -6)) + 'ล้าน' + thSix(s.slice(-6), true);
    return thSix(s, s.length > 1);
  }
  function thSix(s, big) {
    var out = '', n = s.length;
    for (var i = 0; i < n; i++) {
      var d = +s[i], p = n - i - 1;
      if (!d) continue;
      if (p === 0 && d === 1 && big) out += 'เอ็ด';
      else if (p === 1 && d === 2) out += 'ยี่สิบ';
      else if (p === 1 && d === 1) out += 'สิบ';
      else out += TH_D[d] + TH_P[p];
    }
    return out;
  }
  function bahtText(n) {
    var x = Math.round(Math.abs(Number(n) || 0) * 100), b = Math.floor(x / 100), st = x % 100;
    if (!x) return 'ศูนย์บาทถ้วน';
    return (n < 0 ? 'ลบ' : '') + (b ? thWords(String(b)) + 'บาท' : '') + (st ? thWords(String(st)) + 'สตางค์' : 'ถ้วน');
  }
  function thFull(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return +p[2] + ' ' + TH_MONTH[+p[1] - 1] + ' ' + (+p[0] + 543); }
  /** ใบสั่งพร้อมพิมพ์ — ชื่อ / ขนาด / หน่วยจากรายการของ (ของที่ลบไปแล้วใช้รหัสแทนชื่อ) */
  function poDoc(p, items) {
    var by = {};
    (items || []).forEach(function (i) { by[i.id] = i; });
    var lines = (p.lines || []).map(function (l, k) {
      var i = by[l.item] || {}, pr = l.price || 0;
      return { n: k + 1, id: l.item, name: i.name || l.item, size: i.size || '', unit: i.unit || '', qty: l.qty, price: pr, amount: r2(l.qty * pr), got: l.got || 0 };
    });
    var total = r2(lines.reduce(function (a, l) { return a + l.amount; }, 0)), dates = poRounds(p), sched = null;
    if (dates.length) {
      sched = { dates: dates, rows: (p.lines || []).map(function (l, k) {
        var by2 = {};
        (l.plan || []).forEach(function (r) { by2[r.due] = r.qty; });
        return { n: k + 1, name: lines[k].name, unit: lines[k].unit, q: dates.map(function (d) { return by2[d] || 0; }), total: l.qty, plan: !!(l.plan && l.plan.length) };
      }) };
    }
    return { no: p.no, sup: p.sup || '', day: p.day, due: p.due || '', note: p.note || '', status: p.status, by: p.by || '',
      lines: lines, total: total, words: bahtText(total), got: lines.some(function (l) { return l.got > 0; }), sched: sched };
  }

  /* ══ แบ่งส่งรายสัปดาห์ ══ */
  var TH_DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  function dow(s) { return new Date(s + 'T00:00:00Z').getUTCDay(); }
  function dowTh(s) { return TH_DOW[dow(s)]; }
  function monthEnd(ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
  function weekdays(from, to, wd) {
    var out = [], d = from;
    while (d <= to && out.length < 400) { if (dow(d) === wd) { out.push(d); d = addDays(d, 7); } else d = addDays(d, 1); }
    return out;
  }
  function split(qty, w) {
    var n = (w || []).length;
    if (!n) return [];
    var tot = w.reduce(function (a, x) { return a + Math.max(0, x || 0); }, 0);
    var ws = tot > 0 ? w.map(function (x) { return Math.max(0, x || 0); }) : w.map(function () { return 1; }), T = tot > 0 ? tot : n;
    var whole = Math.floor(qty + 1e-9), frac = r2(qty - whole);
    var raw = ws.map(function (x) { return whole * x / T; }), out = raw.map(function (x) { return Math.floor(x + 1e-9); });
    var left = whole - out.reduce(function (a, x) { return a + x; }, 0);
    raw.map(function (x, k) { return [x - out[k], k]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; })
      .slice(0, left).forEach(function (x) { out[x[1]]++; });
    if (frac) { var f0 = ws.findIndex(function (x) { return x > 0; }); out[f0] = r2(out[f0] + frac); }
    return out;
  }
  function roundUse(dates, end, use) {
    return dates.map(function (d, k) {
      var to = k + 1 < dates.length ? addDays(dates[k + 1], -1) : end, s = 0;
      for (var x = d; x <= to; x = addDays(x, 1)) s += use(x) || 0;
      return r2(s);
    });
  }
  function rounds(l) {
    var g = l.got || 0;
    return (l.plan || []).map(function (r) { var take = Math.min(g, r.qty); g = r2(g - take); return { due: r.due, qty: r.qty, got: take, left: r2(r.qty - take) }; });
  }
  function dueNow(l, today) {
    var R = rounds(l), left = r2(l.qty - (l.got || 0));
    if (!R.length) return { qty: Math.max(0, left), due: null, late: false };
    var past = R.filter(function (r) { return r.due <= today && r.left > 0; }), q = r2(past.reduce(function (a, r) { return a + r.left; }, 0));
    if (q > 0) return { qty: q, due: past[past.length - 1].due, late: past[0].due < today };
    var nx = R.filter(function (r) { return r.left > 0; })[0];
    return nx ? { qty: nx.left, due: nx.due, late: false } : { qty: 0, due: null, late: false };
  }
  function poRounds(p) {
    var s = {};
    (p.lines || []).forEach(function (l) { (l.plan || []).forEach(function (r) { s[r.due] = 1; }); });
    return Object.keys(s).sort();
  }
  function nextRound(p, today) {
    var ds = poRounds(p);
    if (!ds.length) return null;
    var open = {};
    (p.lines || []).forEach(function (l) { rounds(l).forEach(function (r) { if (r.left > 0) open[r.due] = 1; }); });
    var nx = ds.filter(function (d) { return open[d]; })[0];
    return nx ? { due: nx, k: ds.indexOf(nx) + 1, n: ds.length, late: nx < today } : null;
  }
  function poLate(p, t) {
    return (p.status === 'open' || p.status === 'part') && (p.lines || []).some(function (x) {
      if (x.plan && x.plan.length) return x.plan.reduce(function (a, r) { return r.due < t ? a + r.qty : a; }, 0) > (x.got || 0);
      return x.qty > (x.got || 0) && !!p.due && p.due < t;
    });
  }
  function nextMonth(p) {
    var ds = poRounds(p);
    if (!ds.length) return null;
    var byM = {}, byW = {};
    ds.forEach(function (d) { byM[d.slice(0, 7)] = (byM[d.slice(0, 7)] || 0) + 1; byW[dow(d)] = (byW[dow(d)] || 0) + 1; });
    var ym = Object.keys(byM).sort().reduce(function (a, m) { return byM[m] >= byM[a] ? m : a; });
    var wd = Object.keys(byW).reduce(function (a, w) { return byW[w] > byW[a] ? w : a; });
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
    return { ym: m === 12 ? (y + 1) + '-01' : y + '-' + (m < 9 ? '0' : '') + (m + 1), wd: +wd };
  }
  function moveShort(p, t) {
    var moved = [];
    var lines = (p.lines || []).map(function (l) {
      var o = { item: l.item, qty: l.qty, price: l.price };
      if (!(l.plan && l.plan.length)) return o;
      var R = rounds(l), past = R.filter(function (r) { return r.due <= t; }), short = r2(past.reduce(function (a, r) { return a + r.left; }, 0));
      if (!(short > 0)) { o.plan = l.plan.map(function (r) { return { due: r.due, qty: r.qty }; }); if (l.short && l.short.length) o.short = l.short.slice(); return o; }
      var keep = past.filter(function (r) { return r.got > 0; }).map(function (r) { return { due: r.due, qty: r.got }; });
      var rest = R.filter(function (r) { return r.due > t; }).map(function (r) { return { due: r.due, qty: r.qty }; }), add = !rest.length;
      if (add) {   // ไม่มีงวดหลังวันนี้ → งวดใหม่ วันเดิมของสัปดาห์ (ถัดจากงวดสุดท้าย) หลังวันนี้
        var d = R[R.length - 1].due;
        while (d <= t) d = addDays(d, 7);
        rest.push({ due: d, qty: 0 });
      }
      rest[0].qty = r2(rest[0].qty + short);
      o.plan = keep.concat(rest);
      var sh = {};   // จดที่ขาดต่องวด (รวมของเดิม) ให้คะแนนร้านยังเห็น
      (l.short || []).concat(past.filter(function (r) { return r.left > 0; }).map(function (r) { return { due: r.due, qty: r.left }; }))
        .forEach(function (x) { sh[x.due] = r2((sh[x.due] || 0) + x.qty); });
      o.short = Object.keys(sh).sort().map(function (d) { return { due: d, qty: sh[d] }; });
      moved.push({ item: l.item, short: short, from: past.filter(function (r) { return r.left > 0; }).map(function (r) { return r.due; }), to: rest[0].due, add: add });
      return o;
    });
    return moved.length ? { lines: lines, moved: moved } : null;
  }
  function bkkDay(iso) { var x = Date.parse(iso); return isNaN(x) ? '' : new Date(x + 7 * 3600e3).toISOString().slice(0, 10); }
  function supScore(po, moves, from, t) {
    var rec = {};   // ใบ|ของ → {วัน: รับสุทธิ}
    (moves || []).forEach(function (m) {
      if (m.po == null || (m.kind !== 'in' && m.kind !== 'undo')) return;
      var o = rec[m.po + '|' + m.item] || (rec[m.po + '|' + m.item] = {});
      o[m.day] = r2((o[m.day] || 0) + m.qty);
    });
    var S = {}, bad = [], IT = {};
    (po || []).forEach(function (p) {
      var stop = p.status === 'cancel' ? bkkDay(p.closed) || p.day : '', sup = String(p.sup || '').trim() || 'ไม่ระบุร้าน';
      (p.lines || []).forEach(function (l) {
        var R = [];
        if (l.plan && l.plan.length) {
          var by = {}, at0 = function (d) { return by[d] || (by[d] = { due: d, qty: 0, cut: 0 }); };
          l.plan.forEach(function (r) { at0(r.due).qty = r2(at0(r.due).qty + r.qty); });
          (l.short || []).forEach(function (r) { at0(r.due).cut = r2(at0(r.due).cut + r.qty); });
          R = Object.keys(by).sort().map(function (d) { return by[d]; });
        } else if (p.due) R = [{ due: p.due, qty: l.qty, cut: 0 }];
        if (!R.length) return;
        var days = rec[p.id + '|' + l.item] || {}, ds = Object.keys(days).sort();
        var pre = Math.max(0, r2((l.got || 0) - ds.reduce(function (a, d) { return a + days[d]; }, 0)));
        var cum = function (d) { var s = pre; ds.forEach(function (x) { if (x <= d) s += days[x]; }); return r2(s); };
        var fin = function (need) { var s = pre; if (s >= need) return ''; for (var j = 0; j < ds.length; j++) { s = r2(s + days[ds[j]]); if (s >= need) return ds[j]; } return null; };
        var C = 0;
        R.forEach(function (r, ri) {
          var prev = C; C = r2(C + r.qty);
          if (r.due < from || r.due >= t || (stop && r.due >= stop)) return;
          var ask = r2(r.qty + r.cut), got = Math.min(r.qty, Math.max(0, r2(cum(r.due) - prev))), end = r.qty > 0 ? fin(C) : null;
          var st = !r.cut && r.qty > 0 && got >= r.qty ? 'ok' : r.cut ? 'moved' : end != null ? 'late' : stop ? 'cancel' : 'open';
          var late = st === 'late' ? dayDiff(r.due, end) : st === 'open' ? dayDiff(r.due, t) : 0;
          var A = S[sup] || (S[sup] = { sup: sup, pos: {}, del: {}, rs: 0, nl: 0, lates: [] });
          A.pos[p.id] = 1;
          var dk = p.id + '|' + r.due, d0 = A.del[dk] || (A.del[dk] = { ok: true, open: false });
          if (st !== 'ok') d0.ok = false;
          if (st === 'open') d0.open = true;
          if (ask > 0) { A.rs += got / ask; A.nl++; }
          if (st === 'late') A.lates.push(late);
          if (st !== 'ok') bad.push({ sup: sup, po: p.id, no: p.no, item: l.item, due: r.due, ask: ask, got: got, cut: r.cut, st: st, late: late, done: st === 'late' ? end : '' });
          if (st !== 'cancel') {   // ต่อของ — ใช้เผื่อร้านส่งช้าในจุดสั่งแนะนำ
            var I = IT[l.item] || (IT[l.item] = { n: 0, late: 0, days: 0 });
            I.n++;
            var ld = st === 'moved' ? (R[ri + 1] ? dayDiff(r.due, R[ri + 1].due) : 7) : late;
            if (st !== 'ok' && ld > 0) { I.late++; I.days += ld; }
          }
        });
      });
    });
    var rows = Object.keys(S).map(function (k) {
      var A = S[k], dl = Object.keys(A.del).map(function (x) { return A.del[x]; }), ok = dl.filter(function (x) { return x.ok; }).length;
      return { sup: A.sup, po: Object.keys(A.pos).length, n: dl.length, ok: ok, okPct: dl.length ? Math.round(ok / dl.length * 100) : 0,
        fill: A.nl ? Math.round(A.rs / A.nl * 100) : 0, late: A.lates.length ? r2(A.lates.reduce(function (a, x) { return a + x; }, 0) / A.lates.length) : null,
        open: dl.filter(function (x) { return x.open; }).length };
    }).sort(function (a, b) { return a.okPct - b.okPct || b.n - a.n || (a.sup < b.sup ? -1 : 1); });
    bad.sort(function (a, b) { return a.due < b.due ? 1 : a.due > b.due ? -1 : a.no < b.no ? -1 : 1; });
    return { rows: rows, bad: bad, items: IT };
  }

  /**
   * 🛡 จุดสั่งแนะนำ = ของกันขาด — plan() สั่งเมื่อ คงเหลือ + ค้างรับ ≤ ใช้ต่อวัน × วันรอของ + จุดสั่ง
   * ยอดใช้ต่อสัปดาห์: นับตัดเบิก ≥ 2 ครั้ง = ช่วงระหว่างวันนับ (3–21 วัน ปรับเป็นต่อ 7 วัน)
   *                   ไม่งั้น = สัปดาห์ จ.–อา. ที่จบก่อนวันนี้ ตั้งแต่ของเริ่มมีข้อมูล · เอา 12 สัปดาห์ล่าสุด
   * มี ≥ 4 สัปดาห์: กันยอดแกว่ง = 1.65 × SD ต่อสัปดาห์ × √(ช่วงเสี่ยง ÷ 7) — ไม่ขาด 19 จาก 20 รอบ
   *                 ช่วงเสี่ยง = วันรอของ (+ 7 ถ้านับตัดเบิก เพราะเห็นของจริงสัปดาห์ละครั้ง)
   *                 + กันร้านส่งช้า = ใช้ต่อวัน × ช้าเฉลี่ย (เฉพาะของที่ช้า ≥ 1 ใน 10 งวด ช่วง 6 เดือน) · อย่างน้อยใช้ 2 วัน
   * ไม่ถึง 4 สัปดาห์: ชั่วคราว — กล่อง / เทป / หมวดบรรจุภัณฑ์ ใช้ 7 วัน · อื่น ๆ 3 วัน · ยังไม่มียอดใช้ = ไม่แนะนำ
   * วันโปรไม่รวม (แท็บวันโปรคิดเพิ่มให้แยก) · flag: zero ยังเป็น 0 · low ต่ำกว่าแนะนำเกิน 30% · high พอใช้ ≥ 21 วัน และเกินแนะนำ 1.5 เท่า · ok · none
   */
  var SAFE_Z = 1.65, SAFE_N = 4, SAFE_W = 12;
  function weekStart(d) { var x = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, -((x + 6) % 7)); }
  function sdev(a) {
    var m = a.reduce(function (s, x) { return s + x; }, 0) / a.length;
    return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1));
  }
  function safety(items, moves, po, o) {
    o = o || {};
    var t = o.today, U = useDays(moves), C = cutDays(moves), per = {}, src = {}, f0 = {};
    (o.rows || []).forEach(function (r) { per[r.id] = r.per || 0; src[r.id] = r.src || null; });
    // เริ่มนับสัปดาห์ตั้งแต่วันแรกที่มีเบิก — ก่อนหน้านั้นลงแค่รับเข้า ยังไม่ได้ลงเบิก ไม่ใช่สัปดาห์ที่ใช้ 0
    Object.keys(U).forEach(function (k) { f0[k] = Object.keys(U[k]).sort()[0]; });
    var L = supScore(po, moves, addDays(t, -182), t).items;
    return (items || []).filter(function (i) { return i.active; }).map(function (i) {
      var p = per[i.id] || 0, lead = i.lead_days || 0, smp = [], mode = 'week';
      var cd = (C[i.id] || []).filter(function (d) { return d <= t && (!o.from || d >= o.from); });
      if (cd.length >= 2) {
        mode = 'cut';
        for (var k = 1; k < cd.length; k++) {
          var len = dayDiff(cd[k - 1], cd[k]);
          if (len >= 3 && len <= 21) smp.push(r2(Math.max(0, sumUse(U[i.id], addDays(cd[k - 1], 1), cd[k])) / len * 7));
        }
      } else if (f0[i.id]) {
        var a = o.from && o.from > f0[i.id] ? o.from : f0[i.id], ws = weekStart(a);
        if (ws < a && a !== f0[i.id]) ws = addDays(ws, 7);   // ช่วงที่โหลดตัดกลางสัปดาห์ = ไม่ครบ ข้าม · สัปดาห์ที่เบิกครั้งแรกนับ
        for (; addDays(ws, 6) < t; ws = addDays(ws, 7)) smp.push(Math.max(0, sumUse(U[i.id], ws, addDays(ws, 6))));
      }
      smp = smp.slice(-SAFE_W);
      var exp = lead + (mode === 'cut' ? 7 : 0), S = L[i.id] || { n: 0, late: 0, days: 0 };
      var late = S.late && S.late / S.n >= 0.1 ? r2(S.days / S.late) : 0;
      var how = 'none', ss = null, sd = null, swing = 0, rule = null;
      if (smp.length >= SAFE_N && smp.some(function (x) { return x > 0; })) {
        how = 'stat'; sd = r2(sdev(smp)); swing = r2(SAFE_Z * sd * Math.sqrt(exp / 7));
        ss = Math.ceil(r2(Math.max(swing + p * late, p * 2)));
      } else if (p > 0) {
        how = 'rule'; rule = /กล่อง|เทป|บรรจุภัณฑ์|box|tape/i.test((i.cat || '') + ' ' + (i.name || '')) ? 7 : 3;
        ss = Math.ceil(r2(p * rule));
      }
      if (ss != null && ss <= 0) { how = 'none'; ss = null; }
      var cur = i.min_qty || 0;
      var flag = ss == null ? 'none' : cur <= 0 ? 'zero' : cur < ss * 0.7 ? 'low' : p > 0 && cur / p >= 21 && cur > ss * 1.5 ? 'high' : 'ok';
      return { id: i.id, item: i, per: p, src: src[i.id] || null, lead: lead, mode: mode, exp: exp, weeks: smp, sd: sd, swing: swing, late: late, lateN: S.late, lateOf: S.n,
        rule: rule, how: how, ss: ss, ssDays: ss != null && p > 0 ? r2(ss / p) : null, cur: cur, curDays: p > 0 ? r2(cur / p) : null, flag: flag };
    });
  }

  function arrivals(po, items, skip) {
    var lead = {}, out = [];
    (items || []).forEach(function (i) { lead[i.id] = i.lead_days || 0; });
    (po || []).forEach(function (p) {
      if ((p.status !== 'open' && p.status !== 'part') || (skip != null && p.id === skip)) return;
      (p.lines || []).forEach(function (l) {
        if (l.plan && l.plan.length) rounds(l).forEach(function (r) { if (r.left > 0) out.push({ po: p.id, item: l.item, at: r.due, qty: r.left }); });
        else { var left = r2(l.qty - l.got); if (left > 0) out.push({ po: p.id, item: l.item, at: p.due || addDays(p.day, lead[l.item] || 0), qty: left }); }
      });
    });
    return out;
  }
  function useModel(items, moves, po, o) {
    var per = {}, rate = {}, R = o.rates || {}, memo = {};
    plan(items, moves, po, { today: o.today, from: o.from, days: o.days, cover: 0 }).forEach(function (r) { per[r.id] = r.per || 0; });
    (items || []).forEach(function (i) {
      var set = i.per100 != null && i.per100 !== '';
      rate[i.id] = set ? +i.per100 : (R[i.id] == null ? null : R[i.id]);
    });
    return function (id, d) {
      var r = rate[id];
      if (r === 0) return per[id] || 0;   // ไม่เกี่ยวกับออเดอร์ → ใช้ต่อวันปกติ
      if (r == null || !o.orders) return per[id] || 0;
      var k = id + '|' + d;
      if (!(k in memo)) { var n = o.orders(d); memo[k] = n > 0 ? r2(r * n / 100) : (per[id] || 0); }
      return memo[k];
    };
  }
  /** คงเหลือตอนนี้ — o.have = {id: คงเหลือคาด} จาก plan() (ของที่นับตัดเบิก) ไม่มีใช้ในระบบ */
  function haveNow(i, o) { return o.have && o.have[i.id] != null ? o.have[i.id] : i.qty; }
  function useSum(use, id, from, to) { var s = 0; for (var x = from; x <= to; x = addDays(x, 1)) s += use(id, x) || 0; return s; }
  function project(i, dates, qtys, o) {
    var arr = (o.arr || []).filter(function (a) { return a.item === i.id; }), t = o.today, out = [];
    dates.forEach(function (d, k) {
      var mine = 0;
      for (var j = 0; j < k; j++) mine += qtys[j] || 0;
      var other = arr.reduce(function (a, x) { return x.at < d ? a + x.qty : a; }, 0);
      var before = r2(haveNow(i, o) - (d > t ? useSum(o.use, i.id, t, addDays(d, -1)) : 0) + other + mine);
      out.push({ due: d, before: before, after: r2(before + (qtys[k] || 0)) });
    });
    return out;
  }
  function monthNeed(i, from, end, o) {
    var arr = (o.arr || []).filter(function (a) { return a.item === i.id && a.at <= end; }), t = o.today, s = from > t ? from : t;
    var have0 = haveNow(i, o) - (from > t ? useSum(o.use, i.id, t, addDays(from, -1)) : 0) + arr.reduce(function (a, x) { return x.at < from ? a + x.qty : a; }, 0);
    var have = Math.max(0, have0) + arr.reduce(function (a, x) { return x.at >= from ? a + x.qty : a; }, 0);
    return Math.max(0, Math.ceil(r2(useSum(o.use, i.id, s, end) + (i.min_qty || 0) - have)));
  }

  /**
   * ค่าของใช้ต่อออเดอร์ — รอบ = วันที่มีการนับตัดเบิก (ของใดก็ได้) · รอบแรกยังไม่รู้ว่าเริ่มเมื่อไร (first) ไม่คิด
   *   ไม่มีการนับเลย = สัปดาห์ จ.–อา. ในเดือน ถึงเมื่อวาน (mode 'week')
   * แต่ละรอบ (หลังวันนับก่อน .. วันนับนี้]: ใช้ไป (เบิก − คืน รวมที่นับตัด) × ราคาต่อหน่วยปัจจุบัน ÷ ออเดอร์วันเดียวกัน
   *   วันที่กะเช้าไม่กรอกออเดอร์ (ไม่ใช่วันหยุด) ใช้ค่ากลาง → miss บอกว่ากี่วัน
   * รอบนับเป็นของเดือนที่วันนับอยู่ · o = {start, end, today, hol}
   * คืน {mode, weeks:[{start, e, days, value, orders, have, miss, per, first}], value, orders, miss, per}
   */
  function costPerOrder(items, moves, orders, o) {
    var price = {}, hol = {}, U = useDays(moves), rd = {}, y = addDays(o.today, -1);
    (items || []).forEach(function (i) { price[i.id] = i.price || 0; });
    (o.hol || []).forEach(function (h) { hol[h && h.date ? h.date : h] = 1; });
    live(moves).list.forEach(function (m) { if (m.cnt != null) rd[m.day] = 1; });
    var R = Object.keys(rd).sort(), mode = R.length ? 'cut' : 'week', wins = [];
    if (mode === 'cut') R.forEach(function (e, k) { if (e >= o.start && e <= o.end) wins.push({ s: k ? R[k - 1] : null, e: e }); });
    else {
      var last = o.end < y ? o.end : y;
      for (var a = o.start; a <= last;) {
        var b = addDays(a, (7 - new Date(a + 'T00:00:00Z').getUTCDay()) % 7);
        if (b > last) b = last;
        wins.push({ s: addDays(a, -1), e: b });
        a = addDays(b, 1);
      }
    }
    var rec = Object.keys(orders || {}).filter(function (d) { return d <= o.today; }).map(function (d) { return orders[d]; });
    var med = median(rec) || 0, T = { value: 0, orders: 0, miss: 0 };
    var weeks = wins.map(function (w) {
      var r = { start: w.s ? addDays(w.s, 1) : null, e: w.e, days: w.s ? dayDiff(w.s, w.e) : null, value: 0, orders: 0, have: 0, miss: 0, per: null, first: !w.s };
      if (r.first) return r;
      Object.keys(U).forEach(function (id) { r.value += Math.max(0, sumUse(U[id], r.start, w.e)) * (price[id] || 0); });
      for (var d = r.start; d <= w.e; d = addDays(d, 1)) {
        if (orders && orders[d] != null) { r.orders += orders[d]; r.have++; } else if (!hol[d]) { r.orders += med; r.miss++; }
      }
      r.value = r2(r.value); r.orders = Math.round(r.orders);
      r.per = r.orders > 0 ? r2(r.value / r.orders) : null;
      T.value += r.value; T.orders += r.orders; T.miss += r.miss;
      return r;
    });
    return { mode: mode, weeks: weeks, value: r2(T.value), orders: T.orders, miss: T.miss, per: T.orders > 0 ? r2(T.value / T.orders) : null };
  }

  /* ── รายการบนมือถือ (store-phone.js) ── */
  var URGENT = { out: 0, low: 1, order: 2, wait: 3, ok: 4 };
  /** เรียงตามที่ต้องทำก่อน: หมด → ใกล้หมด → ควรสั่ง → กำลังมา → พอ · กลุ่มเดียวกันคงลำดับเดิม */
  function urgent(rows) {
    return (rows || []).map(function (r, k) { return { r: r, k: k }; }).sort(function (a, b) { return URGENT[a.r.status] - URGENT[b.r.status] || a.k - b.k; }).map(function (x) { return x.r; });
  }
  /** ของแต่ละอย่างจะเข้าวันไหน (งวด / ใบที่ใกล้ที่สุดที่ยังรับไม่ครบ) → {id: วัน} · ใบไม่ใส่วัน = '' */
  function dueIn(po, today) {
    var out = {};
    (po || []).forEach(function (p) {
      if (p.status !== 'open' && p.status !== 'part') return;
      (p.lines || []).forEach(function (l) {
        if (r2(l.qty - (l.got || 0)) <= 0) return;
        var d = (l.plan && l.plan.length ? dueNow(l, today).due : p.due) || '';
        if (!out[l.item] || (d && d < out[l.item])) out[l.item] = d;
      });
    });
    return out;
  }
  /** ปุ่ม − / ＋ ของจำนวนสั่ง: จำนวนยิ่งมากก้าวยิ่งใหญ่ และลงตัวเสมอ (18 → 19 · 62 → 65 · 480 → 490 · 1,230 → 1,250) */
  function stepQty(v, dir) {
    v = Math.max(0, Number(v) || 0);
    var x = dir < 0 ? v - 0.001 : v, s = x < 20 ? 1 : x < 100 ? 5 : x < 500 ? 10 : x < 2000 ? 50 : 100;
    return dir < 0 ? Math.max(0, Math.ceil(r2(v / s)) * s - s) : Math.floor(r2(v / s)) * s + s;
  }

  G.TeamStore = {
    URGENT: URGENT, urgent: urgent, dueIn: dueIn, stepQty: stepQty,
    KIND: KIND, EQ_ST: EQ_ST, EQ_KIND: EQ_KIND, EQ_TYPES: EQ_TYPES,
    r2: r2, addDays: addDays, dayDiff: dayDiff, live: live, onOrder: onOrder, poOpenFor: poOpenFor, linkFor: linkFor, looseIn: looseIn, used: used, plan: plan, needsOrder: needsOrder, openAt: openAt, month: month, running: running,
    parseTSV: parseTSV, readRates: readRates, startOf: startOf, parseNum: parseNum, labelUrl: labelUrl, readLabel: readLabel, labelQty: labelQty, matchItem: matchItem, csv: csv, fmt: fmt, money: money, thDay: thDay, thMonth: thMonth,
    eqLate: eqLate, eqCheckDue: eqCheckDue,
    proKind: proKind, promoDays: promoDays, ordersOf: ordersOf, orderStats: orderStats, rates: rates, promoPlan: promoPlan,
    bahtText: bahtText, thFull: thFull, poDoc: poDoc,
    monthEnd: monthEnd, dowTh: dowTh, weekdays: weekdays, split: split, roundUse: roundUse, rounds: rounds, dueNow: dueNow,
    poRounds: poRounds, nextRound: nextRound, poLate: poLate, arrivals: arrivals, useModel: useModel, project: project, monthNeed: monthNeed,
    nextMonth: nextMonth, moveShort: moveShort, supScore: supScore,
    kindOf: kindOf, cutDays: cutDays, cutWin: cutWin, useDays: useDays, sumUse: sumUse, costPerOrder: costPerOrder, safety: safety, weekStart: weekStart,
  };
})(typeof window !== 'undefined' ? window : globalThis);
