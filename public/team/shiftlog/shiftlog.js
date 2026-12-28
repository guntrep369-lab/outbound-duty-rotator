/**
 * @file shiftlog.js — สมุดกะ: ออเดอร์ที่ติดปัญหาส่งต่อให้กะถัดไป กับเรื่องอื่นที่ต้องตามต่อ
 *
 * แทนชีตต่องานที่ทีมใช้อยู่ (วันที่ · Sup · Order ID · เลข consign · สินค้า · ขนาด · จำนวน ·
 * SKU · stock · หมายเหตุ) แถวละหนึ่งออเดอร์ที่ส่งตามปกติไม่ได้ ค้างไว้จนกะไหนสักกะส่งออกได้
 *
 * รายการเก็บใน shiftLog ของข้อมูลตารางกะ (localStorage wms:roster) เป็น { รหัส: รายการ }
 * อยู่ชุดเดียวกับตารางกะ จึงใช้ชีตส่วนกลางตัวเดิมได้เลย และสองเครื่องเพิ่มรายการพร้อมกัน
 * รวมกันได้ทีละรายการโดยไม่ต้องถาม (roster-sync.js รวม shiftLog ทีละช่อง)
 *
 * รายการ: { date, shift: 'morning'|'evening' (กะที่ 1 / กะที่ 2), kind: 'order'|'handover', text?,
 *           — kind 'order': sup?, order, consign?, items?: [{product?, size?, qty?, sku?}],
 *           reason, logis,
 *           open, result?: 'shipped'|'postponed'|'cancelled', postponeTo?: 'YYYY-MM-DD', updates?: [{by, at, text}],
 *           by, at, closedBy?, closedAt?, editedBy?, editedAt? }
 * - order: ออเดอร์ติดปัญหา — เปิดค้างจนจบ: ส่งออกแล้ว · เลื่อนส่ง (ลูกค้า / Logis เลื่อนวัน ไม่ต้องตามต่อในสมุด)
 *   · ยกเลิกออเดอร์ — เลื่อน / ยกเลิกมีเหตุผลต่อท้าย updates (closeAs) หน้า Logis เห็นในหมายเหตุ
 *   items คือสินค้าที่ติดในออเดอร์นั้น คนติ๊กเองว่าตัวไหน ไม่ระบุก็ได้ (ติดทั้งออเดอร์ เช่น ไม่มีใบปะหน้า)
 *   รายการรุ่นแรกเก็บสินค้าตัวเดียวเป็น product/size/qty/sku ที่ตัวรายการ — อ่านผ่าน itemsOf()
 * - handover: เรื่องอื่นที่ไม่ใช่ออเดอร์ (รถไม่มา คนไม่พอ) — เปิดค้างจนกดเสร็จ
 * - logis: ต้องให้ทีม Logis ทำอะไรต่อ (แก้บิล ออกใบปะหน้าใหม่) — ขึ้นก่อนในหน้าดูของ Logis
 *
 * รับทราบงานต่อ: { kind: 'ack', date, shift, by, at } รหัส ack-<วันที่>-<กะ> กะละหนึ่งรายการ
 * คนเข้ากะกดหลังอ่านงานที่กะก่อนส่งต่อมา อยู่ใน shiftLog ด้วยกัน จึงไปกับชีตส่วนกลางโดยไม่ต้อง
 * แก้หน้าตารางกะ — ไม่ใช่งาน จึงไม่ขึ้นในรายการค้าง รายวัน หรือสรุปเดือน (rows() ข้ามไว้)
 *
 * งานเสร็จ: { kind: 'done', date, shift, time: 'HH:MM', by, at, reason?, editedBy?, editedAt? }
 * รหัส done-<วันที่>-<กะ> — หัวหน้าแต่ละกะกดตอนงานชิ้นสุดท้ายของกะเสร็จ ไว้ดูว่าคนกับงานพอดีกันไหม
 * (เจ้านายขอ 2026-12-04) ไม่ใช่งานค้างเหมือน ack · สรุปรายวันด้วย doneMonth()
 *
 * ออเดอร์ของวัน: { kind: 'orders', date, shift, orders, pieces?, by, at, editedBy?, editedAt? }
 * รหัส orders-<วันที่> วันละหนึ่งรายการ — กะแรกของวัน (กะเช้า) กรอก เพราะเป็นคนจัดงานรอบ cutoff
 * รอบสุดท้ายของวัน รู้ยอดทั้งวันก่อนใคร · doneMonth() เอาไปหารคนทำงานทุกกะของวันนั้น
 *
 * ส่งผิด / หยิบผิด: { kind: 'err', date, shift, found: 'before'|'after', type, where?, cause?, n, order?, sku?,
 *           text?, fix?, src?, by, at, editedBy?, editedAt? } รหัส err-<สุ่ม>
 * บันทึกเฉพาะตอนเกิด (ไม่ต้องอัปโหลดรีพอร์ต) — before = จับได้ก่อนส่ง · after = หลุดถึงลูกค้า (ลูกค้า / ขนส่งแจ้ง)
 * n = กี่ออเดอร์ · src = รหัสออเดอร์ติดปัญหาที่กด "นับเป็นส่งผิด" มา · ไม่มีชื่อคนผิด (ดูที่ขั้นตอน ไม่ใช่โทษคน)
 * หลุดถึงลูกค้ารู้ทีหลังหลายวันจาก Logis — หัวหน้าบันทึกตอนได้ยินเรื่อง ไม่รู้กะได้ (ไม่มี shift)
 * ความแม่นยำ = (ออเดอร์ของเดือน − ที่หลุดถึงลูกค้า) ÷ ออเดอร์ของเดือน ใช้ออเดอร์ที่กะเช้ากรอกอยู่แล้วทุกวัน
 *
 * ตอบแล้วว่ากะนี้จับไม่ได้ว่าหยิบผิด / แพ็คผิด: { kind: 'errq', date, shift, ans: 'none', by, at } รหัส errq-<วันที่>-<กะ>
 * กดตอนปิดกะ ทีเดียวจบ — ถามเฉพาะที่จับได้ก่อนส่ง (ตอนปิดกะยังไม่มีใครรู้ว่าอะไรหลุดถึงลูกค้า)
 * แยก "ไม่มีจริง" ออกจาก "ลืมกรอก" ได้ · กะที่มีรายการจับได้ก่อนส่งนับว่าตอบแล้ว (errMonth)
 *
 * 📄 รายงานเดือน (report.js): โน้ตของวัน { kind: 'rnote', date, text, by, at } รหัส rnote-<วันที่> — ขึ้นเป็นธงบนกราฟ
 * สามช่องหัวหน้าเขียน { kind: 'mrep', date: 'YYYY-MM-01', good, issue, plan, by, at } รหัส mrep-<เดือน>
 * ทั้งสองไม่ใช่งาน (อยู่ใน NOT_ROWS) · หน้า Logis ไม่เห็น (ส่งออกเฉพาะ order)
 *
 * ส่งไม่ทันของวัน: { kind: 'miss', date, shift, n, by, at, editedBy?, editedAt? } รหัส miss-<วันที่> วันละหนึ่งรายการ
 * n = ออเดอร์ที่ต้องออกวันนั้นแต่ยกไปวันถัดไป (0 = ไม่มี) · ถามตอนปิดกะสุดท้ายของวัน ใช้ใน ⚖️ ภาระงาน (workload.js)
 *
 * 📣 ใบขอคน (request.js): ยอดออเดอร์ที่คาด { kind: 'fcast', date, orders, by, at } รหัส fcast-<วันที่> — ไม่ใช่งาน (NOT_ROWS)
 *
 * ✉️ สรุปรายวัน (../daily/daily-core.js): ยอดที่นับจากไฟล์ ERP + ออเดอร์ในระบบเรา { kind: 'daily', date, … } รหัส daily-<วันที่> — ไม่ใช่งาน (NOT_ROWS)
 *
 * ตอบ OT ของตัวเองแล้ว: { kind: 'otans', date, name, h (0 = ไม่มี OT), by, at, acc?, sat?, editedAt? } รหัส otans-<วันที่>-<ชื่อ>
 * (แต้มลงข้อมูล skill/pts.js) · ไม่ใช่งาน (NOT_ROWS) · ชั่วโมงจริงยังอยู่ที่ ot['วัน|ชื่อ'] เหมือนเดิม
 * acc / sat (ทุกชนิด): ชื่อในตารางกะของบัญชีที่กด + เวลาเซิร์ฟเวอร์ — ฐานใส่ให้เอง ใช้คิดแต้มลงข้อมูล
 *
 * OT (ไม่ได้อยู่ใน shiftLog): หัวหน้ากะกรอกในแถบ ⏱ OT — พนักงาน / OS ประจำลง ot['วัน|ชื่อ'] ช่องเดียวกับ
 * หน้าตารางกะ · OS เสริมลง osExtra['วัน|กะ'].ot = [{n, h}] (ไม่มีชื่อ จึงเก็บเป็นกลุ่มคน × ชั่วโมง)
 * คิดรวมด้วย RosterCalc.otOf · otDays() บอกว่ากรอกของวันไหนกะไหนได้
 *
 * ชื่อกะ เวลาเข้า-ออก และกะไหนต้องรับทราบงานต่อ มาจากค่าตั้งกะ (wms-shifts.js) ที่หัวหน้าแก้ได้
 * ในหน้าตารางกะ — ที่นี่ไม่มีชื่อหรือเวลากะฝังไว้ ฟังก์ชันที่ต้องรู้เรื่องกะรับ defs (shiftDefs ของ
 * ข้อมูลตารางกะ) ไม่ส่งมา = ใช้ของที่อยู่ในเครื่องนี้
 *
 * โหลดเป็น classic script ต่อจาก wms-shifts.js เปิดเป็น window.ShiftLog
 */
(function () {
  'use strict';

  /* หมายเหตุในชีตเดิมมี 20 กว่าตัวเลือกเรียงปนกัน ทั้งสาเหตุ ที่ที่ต้องไปรับของ และเรื่องที่ต้องแจ้ง
     Logis คนเลือกจึงต้องไล่อ่านทั้งรายการ (จนมีตัวเลือก "ไม่รู้ๆ") และสิ้นเดือนนับอะไรไม่ได้
     ที่นี่ใช้คำเดิมของทีมเกือบทั้งหมดให้จำได้ แต่จัดเป็นหมวด และรวมคู่ที่เป็นเรื่องเดียวกัน */
  var GROUPS = [
    { id: 'stock', label: 'ของ / สต๊อก' },
    { id: 'fetch', label: 'ต้องไปรับของ' },
    { id: 'logis', label: 'ต้องแจ้ง Logis' },
    { id: 'other', label: 'อื่น ๆ' },
  ];
  var REASONS = [
    { id: 'out', label: 'หมด / รอเติม', group: 'stock' },
    { id: 'reserved', label: 'สินค้าจอง', group: 'stock' },
    { id: 'damaged', label: 'เสียหาย', group: 'stock' },
    { id: 'nosku', label: 'ไม่มี SKU', group: 'stock' },
    { id: 'convert', label: 'แปลงสินค้า', group: 'stock' },
    { id: 'at_in', label: 'รับที่ IN', group: 'fetch' },
    { id: 'at_qa', label: 'รับที่ QA', group: 'fetch' },
    { id: 'at_acc', label: 'รับที่บัญชี', group: 'fetch' },
    { id: 'at_return', label: 'รับสินค้าจาก return', group: 'fetch' },
    // บิลมา 1 กล่อง แต่แพ็คจริงต้องใช้ 2 กล่อง — กะถัดไปต้องแจ้ง Logis ให้แก้บิล
    { id: 'split', label: 'แจ้งแตกล็อต', group: 'logis', logis: true },
    { id: 'box', label: 'เพิ่ม / เปลี่ยนกล่อง', group: 'logis', logis: true },
    { id: 'item', label: 'เพิ่ม / เปลี่ยนสินค้า', group: 'logis', logis: true },
    { id: 'gift', label: 'ยกเลิกของแถม', group: 'logis', logis: true },
    { id: 'nolabel', label: 'ไม่มีใบปะหน้า', group: 'logis', logis: true },
    { id: 'carrier', label: 'ขนส่งแจ้งยกเลิก', group: 'logis', logis: true },
    { id: 'other', label: 'อื่น ๆ', group: 'other' },
  ];
  var RESULTS = { shipped: 'ส่งออกแล้ว', postponed: 'เลื่อนส่ง', cancelled: 'ยกเลิกออเดอร์' };
  /** ปิดแบบไม่ได้ส่ง — เหตุผลที่กดเลือกเร็ว ๆ ได้ (พิมพ์เพิ่มเองได้) */
  var CLOSE_WHY = {
    postponed: ['ลูกค้าขอเลื่อน', 'รอของเข้า', 'รอรถ / ขนส่ง', 'Logis ขอเลื่อน'],
    cancelled: ['ลูกค้ายกเลิก', 'Logis สั่งยกเลิก', 'ไม่มีของ', 'ออเดอร์ซ้ำ'],
  };

  function reasonOf(id) {
    for (var i = 0; i < REASONS.length; i++) if (REASONS[i].id === id) return REASONS[i];
    return REASONS[REASONS.length - 1];
  }
  function reasonLabel(id) { return reasonOf(id).label; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  function W() { return window.WmsShifts; }
  function use(defs) { return defs === undefined ? W().local() : defs; }

  /**
   * กะของเวลานี้ — กะที่เข้างานล่าสุดตามค่าตั้งกะ (ค่าเริ่มต้น: กะเช้า 07:00 กะบ่าย 16:00)
   * ก่อนกะแรกเข้ายังเป็นคนกะสุดท้ายของเมื่อวานที่กำลังปิดงาน จึงนับเป็นของเมื่อวาน
   */
  function shiftAt(now, defs) { return W().now(use(defs), now); }
  /**
   * กะที่ลงให้รายการใหม่ — กะของคนบันทึก (mine = กะของเขาวันนี้จากตารางกะ · '' = ไม่รู้ว่าใคร ใช้กะตอนนี้)
   * กะสายทับกะเช้า 10:00–16:00: "กะตอนนี้" คือกะสาย แต่คนกะเช้ายังทำงานอยู่ ของที่เขาบันทึกต้องเป็นของกะเช้า
   * คนกะเช้าอยู่ต่อหลังเลิกกะก็ยังเป็นกะเช้า · กะของเขายังไม่เข้า (มาก่อนเวลา) หรือหลังเที่ยงคืน = กะตอนนี้
   */
  function entryShift(now, defs, mine) {
    var D = use(defs), cur = W().now(D, now);
    if (!mine || W().IDS.indexOf(mine) < 0 || mine === cur.shift || cur.date !== ymd(now)) return cur;
    var own = { date: cur.date, shift: mine };
    return W().before(D, own, cur) ? own : cur;
  }

  /** ชื่อกะของรายการ — ชื่อที่ใช้ ณ วันของรายการนั้น รายการเก่าจึงยังเป็นชื่อเดิมหลังเปลี่ยนกะ */
  function shiftName(e, defs) { return W().name(use(defs), e.date, e.shift); }
  /** กะของวันนั้น เรียงตามเวลาเข้า — [{id, name, short, start, end}] */
  function shiftsOn(date, defs) {
    var d = W().at(use(defs), date);
    return d.order.map(function (id) { return d.shifts[id]; });
  }

  var DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  /** 'YYYY-MM-DD' → "ส. 24 ต.ค. 2569" */
  function dayText(s) {
    var d = pd(s);
    return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + (d.getFullYear() + 543);
  }

  /**
   * ปิดรายการ — ออเดอร์: result = shipped | postponed | cancelled · เรื่องอื่น: เสร็จ (ไม่มี result)
   * opt: {by, at, to: วันส่งใหม่ 'YYYY-MM-DD' (เลื่อนส่ง ถ้ารู้), why: เหตุผล}
   * เลื่อน / ยกเลิก ต่อบรรทัด "📅 เลื่อนส่งเป็น … · เหตุผล" ท้าย updates ด้วย — หน้า Logis เห็นในหมายเหตุ
   * (ฐานส่งให้ Logis เฉพาะช่องที่อนุญาต ไม่มี postponeTo จึงไม่ต้องแก้ฐาน)
   */
  function closeAs(e, result, opt) {
    opt = opt || {};
    e.open = false; e.closedBy = opt.by || ''; e.closedAt = opt.at || Date.now();
    delete e.postponeTo;
    if (e.kind !== 'order') { delete e.result; return e; }
    e.result = RESULTS[result] ? result : 'shipped';
    if (e.result === 'shipped') return e;
    if (e.result === 'postponed' && /^\d{4}-\d{2}-\d{2}$/.test(opt.to || '')) e.postponeTo = opt.to;
    var why = String(opt.why || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    var t = e.result === 'postponed' ? '📅 เลื่อนส่ง' + (e.postponeTo ? 'เป็น ' + dayText(e.postponeTo) : '') : '✕ ยกเลิกออเดอร์';
    e.updates = (Array.isArray(e.updates) ? e.updates : []).concat([{ by: e.closedBy, at: e.closedAt, text: t + (why ? ' · ' + why : '') }]);
    return e;
  }
  /** เปิดกลับมาค้าง — บรรทัดเลื่อน / ยกเลิกใน updates เก็บไว้เป็นประวัติ */
  function reopen(e) { e.open = true; delete e.closedBy; delete e.closedAt; delete e.result; delete e.postponeTo; return e; }
  /** ผลของออเดอร์ที่ปิดแล้ว — {id, label} ของเก่าที่ไม่มี result = ส่งออกแล้ว */
  function resultOf(e) {
    var id = e && RESULTS[e.result] ? e.result : 'shipped';
    return { id: id, label: RESULTS[id] };
  }

  /** ค้างมากี่วันแล้ว นับจากวันที่ของรายการถึงวันของกะตอนนี้ */
  function age(e, today) { return Math.max(0, Math.round((pd(today) - pd(e.date)) / 86400000)); }

  /** รหัสรายการ — เวลาบวกเลขสุ่ม สองเครื่องกดบันทึกวินาทีเดียวกันก็ไม่ชนกัน */
  function newId(now, rnd) {
    return now.getTime().toString(36) + Math.floor((rnd === undefined ? Math.random() : rnd) * 1e6).toString(36);
  }

  // ไม่ใช่งานที่ต้องตาม — ไม่ขึ้นในรายการค้าง รายวัน หรือสรุปเดือนของออเดอร์ติดปัญหา
  var NOT_ROWS = { ack: 1, done: 1, orders: 1, err: 1, errq: 1, rnote: 1, mrep: 1, fcast: 1, otans: 1, miss: 1, daily: 1 };   // rnote / mrep = โน้ตของรายงานเดือน (report.js) · fcast = ยอดคาดของใบขอคน (request.js)
  function rows(log) {
    var out = [];
    for (var id in log) {
      var e = log[id];
      if (!e || typeof e !== 'object' || NOT_ROWS[e.kind]) continue;
      var r = { id: id };
      for (var k in e) r[k] = e[k];
      out.push(r);
    }
    return out;
  }
  /** เรียงตามวัน กะที่เข้าก่อนขึ้นก่อน แล้วตามเวลาที่บันทึก */
  function byWhen(defs) {
    var cmp = W().sorter(use(defs));
    return function (a, b) { return cmp(a, b) || (a.at || 0) - (b.at || 0); };
  }

  /** เรื่องที่ยังค้าง ทุกวัน — เก่าสุดขึ้นก่อน ค้างนานต้องเห็นก่อน */
  function openItems(log, defs) {
    return rows(log).filter(function (e) { return e.open; }).sort(byWhen(defs));
  }

  /** รายการของวันหนึ่ง แยกตามรหัสกะ (ลำดับที่จะแสดงดูจาก shiftsOn) */
  function day(log, date, defs) {
    var out = { morning: [], evening: [] };
    rows(log).filter(function (e) { return e.date === date; }).sort(byWhen(defs)).forEach(function (e) {
      (out[e.shift] || out.evening).push(e);
    });
    return out;
  }

  function ackId(date, shift) { return 'ack-' + date + '-' + shift; }
  function ackOf(log, date, shift) {
    var a = log && log[ackId(date, shift)];
    return a && a.kind === 'ack' ? a : null;
  }
  /**
   * งานที่ส่งต่อมาถึงกะที่ต้องรับ — งานค้างที่บันทึกไว้ในกะก่อน ๆ กับว่ามีคนรับทราบแล้วหรือยัง
   * กะที่ต้องรับคือกะล่าสุดที่เข้างานมาแล้วไม่เจอใคร (WmsShifts.receiver) — กะเช้า/กะบ่ายที่ต่อกัน
   * ต้องรับทั้งคู่ · กะสายที่เข้ามาตอนกะเช้ายังอยู่ไม่ต้องรับ วันนั้นทั้งวันจึงเป็นกะเช้าที่ต้องกด
   * needs: มีงานส่งต่อมาแต่ยังไม่มีใครกดรับทราบ หรือมีงานเข้ามาหลังกดไปแล้ว (อีกเครื่องเพิ่งส่งขึ้นชีต)
   * กฎเดียวกับ wms-badges.js ที่ใช้วาดเลขบนเมนู
   */
  function handover(log, now, defs) {
    var D = use(defs), cur = W().receiver(D, now);
    // ตั้งไว้ว่าไม่มีกะไหนต้องรับ — ไม่มีอะไรให้กด
    if (!cur) { var n = W().now(D, now); return { date: n.date, shift: n.shift, items: [], ack: null, needs: false }; }
    var items = openItems(log, D).filter(function (e) { return W().before(D, e, cur); });
    var ack = ackOf(log, cur.date, cur.shift);
    var needs = items.length > 0 && (!ack || items.some(function (e) { return (e.at || 0) > (ack.at || 0); }));
    return { date: cur.date, shift: cur.shift, items: items, ack: ack, needs: needs };
  }

  /**
   * ช่อง OS เสริม "มาจริง" ที่หัวหน้ากะควรกรอก — osExtra ของข้อมูลตารางกะ คีย์ 'YYYY-MM-DD|กะ' = {req, got}
   * วันทำงานของตอนนี้ (หลังเที่ยงคืนก่อนกะแรกเข้ายังเป็นเมื่อวาน) — ทุกกะที่เข้างานแล้ว:
   *   กะตอนนี้แสดงเสมอ (ไม่ได้ขอก็ใส่ได้ ถ้ามีคนเสริมมา) · กะอื่นของวันนี้แสดงเมื่อมีขอหรือกรอกแล้ว
   * ย้อนหลัง back วันก่อนหน้า: แสดงเฉพาะกะที่ขอไว้แล้วยังไม่มีใครกรอก (ลืมกรอก)
   * กะสายที่ทับกะเช้า: เข้างานแล้วทั้งคู่ จึงเห็นทั้งสองกะ หัวหน้าแต่ละกะกรอกของกะตัวเอง
   * คืน [{date, shift, req, got, by, at, cur, today, missing}] ลืมกรอกเก่าสุดขึ้นก่อน แล้วกะของวันนี้ตามเวลาเข้า
   */
  function oxSlots(osExtra, now, defs, back) {
    var D = use(defs), cur = W().now(D, now), map = osExtra && typeof osExtra === 'object' ? osExtra : {};
    if (!cur) return [];
    var n = back === undefined ? 2 : back, c = pd(cur.date), out = [];
    for (var i = n; i >= 0; i--) {
      var d = ymd(new Date(c.getFullYear(), c.getMonth(), c.getDate() - i));
      W().order(D, d).forEach(function (id) {
        var s = { date: d, shift: id };
        if (W().before(D, cur, s)) return;   // ยังไม่ถึงเวลาเข้า
        var e = map[d + '|' + id] || {}, req = typeof e.req === 'number' ? e.req : null, got = typeof e.got === 'number' ? e.got : null;
        var isCur = d === cur.date && id === cur.shift, today = d === cur.date, missing = req > 0 && got === null;
        if (isCur || (today && (req !== null || got !== null)) || (!today && missing)) {
          out.push({ date: d, shift: id, req: req, got: got, by: e.gotBy || '', at: e.gotAt || 0, cur: isCur, today: today, missing: missing });
        }
      });
    }
    return out;
  }

  /* ── งานเสร็จกี่โมง — ทุกกะกด (หัวหน้ากะกดตอนงานชิ้นสุดท้ายของกะตัวเองเสร็จ) ── */
  var DONE_REASONS = [
    { id: 'orders', label: 'ออเดอร์เยอะ' },
    { id: 'stock', label: 'รอของ / รอเติม' },
    { id: 'truck', label: 'รถมาช้า' },
    { id: 'people', label: 'คนน้อย' },
    { id: 'other', label: 'อื่น ๆ' },
  ];
  function doneReason(id) { for (var i = 0; i < DONE_REASONS.length; i++) if (DONE_REASONS[i].id === id) return DONE_REASONS[i].label; return ''; }
  function doneId(date, shift) { return 'done-' + date + '-' + shift; }
  function doneOf(log, date, shift) {
    var e = log && log[doneId(date, shift)];
    return e && e.kind === 'done' && /^\d{1,2}:\d{2}$/.test(e.time || '') ? e : null;
  }
  function mins(t) { var p = String(t).split(':'); return +p[0] * 60 + +p[1]; }
  /** นาทีนับจากเที่ยงคืนของวันกะ — เวลาก่อนเวลาเข้ากะคือหลังเที่ยงคืน (+1440) เช่นกะบ่ายเสร็จ 00:30 = 1470 */
  function finishMin(time, sh) { var m = mins(time); return m < mins(sh.start) ? m + 1440 : m; }
  /** เวลาเลิกของกะเป็นนาที — 24:00 = 1440 · กะข้ามคืน (เลิกก่อนเข้า) บวกหนึ่งวัน */
  function endMin(sh) { var e = mins(sh.end); return e <= mins(sh.start) ? e + 1440 : e; }
  /** เสร็จเลยเวลาเลิกกะกี่นาที (ติดลบ = เสร็จก่อน) */
  function overMin(time, sh) { return finishMin(time, sh) - endMin(sh); }
  /** นาที → "HH:MM" · ข้ามเที่ยงคืนต่อท้าย (+1) */
  function clock(m) {
    var r = Math.round(m), d = r >= 1440 ? ' (+1)' : '', x = ((r % 1440) + 1440) % 1440;
    return pad(Math.floor(x / 60)) + ':' + pad(x % 60) + d;
  }

  /**
   * แถบ "งานเสร็จ" ในหน้าต่องาน — ทุกกะของวันทำงานตอนนี้ที่เข้างานแล้ว (cur: กดได้ กดแล้วยังแก้ได้)
   * กับกะของวันก่อน ๆ ที่ไม่มีใครกด ย้อน back วัน (ลืมกด) · worked(date, shift) = กะนั้นวันนั้นมีคนทำงานไหม
   * ไม่มีคน (วันหยุดบริษัท) ไม่ถามหา · หลังเที่ยงคืนก่อนกะแรกเข้ายังเป็นวันทำงานของเมื่อวาน
   * คืน [{date, shift, rec, cur, missing}] ลืมกดเก่าสุดขึ้นก่อน แล้วกะของวันนี้ตามเวลาเข้า
   */
  function doneSlots(log, now, defs, back, worked) {
    var D = use(defs), cur = W().now(D, now);
    if (!cur) return [];
    var n = back === undefined ? 2 : back, c = pd(cur.date), out = [];
    for (var i = n; i >= 0; i--) {
      var d = ymd(new Date(c.getFullYear(), c.getMonth(), c.getDate() - i));
      W().order(D, d).forEach(function (id) {
        if (W().before(D, cur, { date: d, shift: id })) return;   // ยังไม่ถึงเวลาเข้า
        var rec = doneOf(log, d, id);
        if (d === cur.date) out.push({ date: d, shift: id, rec: rec, cur: true, missing: false });
        else if (!rec && (!worked || worked(d, id))) out.push({ date: d, shift: id, rec: null, cur: false, missing: true });
      });
    }
    return out;
  }

  /**
   * แถบ ⏱ OT — วันทำงานของตอนนี้ (กะที่เข้างานแล้ว) กับเมื่อวาน (ทุกกะ เผื่อมายืนยันชั่วโมงวันรุ่งขึ้น)
   * คืน {today:{date, shifts:[รหัสกะ]}, yday:{date, shifts}} กะเรียงตามเวลาเข้า
   */
  function otDays(now, defs) {
    var D = use(defs), cur = W().now(D, now), c = pd(cur.date), y = ymd(new Date(c.getFullYear(), c.getMonth(), c.getDate() - 1));
    return {
      today: { date: cur.date, shifts: W().order(D, cur.date).filter(function (id) { return !W().before(D, cur, { date: cur.date, shift: id }); }) },
      yday: { date: y, shifts: W().order(D, y).slice() },
    };
  }

  /* ── ออเดอร์ของวัน — กะแรกของวัน (กะเช้า) กรอกหลังจัดงานรอบ cutoff สุดท้าย ── */
  function ordersId(date) { return 'orders-' + date; }
  function ordersOf(log, date) {
    var e = log && log[ordersId(date)];
    return e && e.kind === 'orders' && typeof e.orders === 'number' ? e : null;
  }
  /**
   * แถบ "ออเดอร์วันนี้" ในหน้าต่องาน — วันทำงานของตอนนี้ (ตั้งแต่กะแรกของวันเข้างาน ถึงก่อนกะแรกของพรุ่งนี้)
   * กับวันที่ผ่านไปแล้วไม่มีใครกรอก ย้อน back วัน (ลืมกรอก) · worked(date) = กะแรกวันนั้นมีคนทำงานไหม
   * คืน [{date, shift, rec, today, missing}] ลืมกรอกเก่าสุดขึ้นก่อน วันนี้ท้ายสุด
   */
  function ordersSlots(log, now, defs, back, worked) {
    var D = use(defs), cur = W().now(D, now);
    if (!cur) return [];
    var n = back === undefined ? 2 : back, c = pd(cur.date), out = [];
    for (var i = n; i >= 0; i--) {
      var d = ymd(new Date(c.getFullYear(), c.getMonth(), c.getDate() - i)), first = W().order(D, d)[0];
      if (!first || W().before(D, cur, { date: d, shift: first })) continue;   // กะแรกยังไม่เข้า
      var rec = ordersOf(log, d);
      if (d === cur.date) out.push({ date: d, shift: first, rec: rec, today: true, missing: false });
      else if (!rec && (!worked || worked(d))) out.push({ date: d, shift: first, rec: null, today: false, missing: true });
    }
    return out;
  }

  /**
   * ตารางเลิกงานของเดือน ym สำหรับเจ้านาย — วันละหนึ่งแถวต่อกะ (กะที่มีคนทำงาน กดแล้ว หรือมี OT) ถึงวันทำงานตอนนี้
   * opt.head(date, shift) = คนมาทำงาน {total, ...} หรือ null (RosterCalc.headcount) · opt.today = วันทำงานตอนนี้
   * opt.ot(date, shift) = OT ของกะ {total, staffH, os:{hours}} (RosterCalc.otOf) — ot = ชั่วโมงรวม (0 = ไม่มี OT)
   * กะที่มีคนแต่ไม่ได้กดแสดงเป็นไม่ได้กด · วันที่ไม่มีแถวของกะไหนเลยข้าม
   * ออเดอร์ / ชิ้นเป็นของทั้งวัน (กะเช้ากรอก ordersOf) — อยู่ในทุกแถวของวัน first = แถวแรกของวัน span = กี่แถว
   * ออเดอร์ต่อคน = ออเดอร์ ÷ คนทำงานทุกกะของวันนั้น · ออเดอร์ต่อคนต่อชั่วโมง = ออเดอร์ ÷ ชั่วโมงคน (คน × ชั่วโมงกะ + OT)
   * hours = ชั่วโมงของกะ · dayDone = ทุกกะของวันกดแล้ว · dayLate = มีกะของวันเลิกเกินเวลา
   * คืน {rows:[{date, shift, name, end, hours, time, finish, over, head, people, ot, otStaff, otOs, reason, by, rec,
   *             orders, pieces, ordersBy, dayPeople, perHead, manHours, perHour, dayDone, dayLate, first, span}],
   *      sum:{days, done, missing, perHeadAvg, perHourAvg, otHours,
   *           shifts:[{id, names:[ชื่อกะ], rows, done, missing, over, overAvg, finishAvg, otHours, otDays}]}}
   */
  function doneMonth(log, ym, defs, opt) {
    opt = opt || {};
    var D = use(defs), today = opt.today || '9999-12-31', rows = [], days = 0;
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), last = new Date(y, m, 0).getDate();
    var r1 = function (v) { return Math.round(v * 10) / 10; }, r2 = function (v) { return Math.round(v * 100) / 100; };
    for (var k = 1; k <= last; k++) {
      var d = ym + '-' + pad(k);
      if (d > today) break;
      var od = ordersOf(log, d), day = [];
      W().order(D, d).forEach(function (id) {
        var sh = W().shift(D, d, id), rec = doneOf(log, d, id), head = opt.head ? opt.head(d, id) : null;
        var people = head ? head.total : null, ot = opt.ot ? opt.ot(d, id) : null;
        if (!rec && !people && !(ot && ot.total)) return;
        var r = { date: d, shift: id, name: sh.name, end: sh.end, rec: rec, head: head, people: people, time: '', finish: null, over: null,
          reason: '', by: '', ot: ot ? ot.total : null, otStaff: ot ? ot.staffH : null, otOs: ot ? ot.os.hours : null,
          hours: r2((endMin(sh) - mins(sh.start)) / 60) };
        if (rec) {
          r.time = rec.time; r.finish = finishMin(rec.time, sh); r.over = overMin(rec.time, sh);
          r.reason = doneReason(rec.reason); r.by = rec.by || '';
        }
        day.push(r);
      });
      if (!day.length) continue;
      days++;
      var dp = day.reduce(function (a, r) { return a + (r.people || 0); }, 0);
      // ชั่วโมงคนของวัน = คน × ชั่วโมงกะ ทุกกะ + OT — วันที่มีคนทำ OT ทำงานนานกว่าปกติ หารด้วยชั่วโมงจริงถึงเทียบกันได้
      var mh = dp ? day.reduce(function (a, r) { return a + (r.people || 0) * r.hours + (r.ot || 0); }, 0) : 0;
      var o = od ? od.orders : null, ph = o !== null && dp ? r1(o / dp) : null, pr = o !== null && mh ? r1(o / mh) : null;
      var dDone = day.every(function (r) { return r.rec; }), dLate = day.some(function (r) { return r.over > 0; });
      day.forEach(function (r, i) {
        r.orders = o; r.pieces = od && typeof od.pieces === 'number' ? od.pieces : null; r.ordersBy = od ? od.by || '' : '';
        r.dayPeople = dp || null; r.perHead = ph; r.manHours = mh ? r1(mh) : null; r.perHour = pr;
        r.dayDone = dDone; r.dayLate = dLate; r.first = i === 0; r.span = day.length;
        rows.push(r);
      });
    }
    var avg = function (a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; };
    var ids = W().IDS.filter(function (id) { return rows.some(function (r) { return r.shift === id; }); });
    var shifts = ids.map(function (id) {
      var rs = rows.filter(function (r) { return r.shift === id; }), dn = rs.filter(function (r) { return r.rec; }), ov = dn.filter(function (r) { return r.over > 0; });
      return { id: id, names: rs.map(function (r) { return r.name; }).filter(function (n, i, a) { return a.indexOf(n) === i; }),
        rows: rs.length, done: dn.length, missing: rs.length - dn.length, over: ov.length,
        overAvg: ov.length ? Math.round(avg(ov.map(function (r) { return r.over; }))) : 0,
        finishAvg: dn.length ? Math.round(avg(dn.map(function (r) { return r.finish; }))) : null,
        otHours: r2(rs.reduce(function (a, r) { return a + (r.ot || 0); }, 0)), otDays: rs.filter(function (r) { return r.ot > 0; }).length };
    });
    var ph = rows.filter(function (r) { return r.first && r.perHead !== null; }).map(function (r) { return r.perHead; });
    var pr = rows.filter(function (r) { return r.first && r.perHour !== null; }).map(function (r) { return r.perHour; });
    var done = rows.filter(function (r) { return r.rec; }).length;
    return { rows: rows, sum: {
      days: days, done: done, missing: rows.length - done, perHeadAvg: ph.length ? r1(avg(ph)) : null,
      perHourAvg: pr.length ? r1(avg(pr)) : null,
      otHours: r2(rows.reduce(function (a, r) { return a + (r.ot || 0); }, 0)), shifts: shifts,
    } };
  }

  /**
   * ออเดอร์เท่านี้ใช้คนเท่าไร — คิดจากทั้งเดือน ทั้งวันทุกกะรวม (ส่ง doneMonth ตัวเต็ม ไม่ใช่ตัวที่กรองกะ)
   * ใช้วันที่มีออเดอร์ (> 0) กับคนทำงาน · อัตรา = ออเดอร์ ÷ ชั่วโมงคน (คน × ชั่วโมงกะ + OT)
   * วันที่เลิกทัน = ทุกกะกดแล้ว ไม่มีกะไหนเลิกเกินเวลา · วันที่เลิกช้า = มีกะเลิกเกินเวลา
   * mid = ค่ากลางของวันที่เลิกทัน (คนแบบสบาย) · max = วันหนักสุดที่ยังเลิกทัน (คนขั้นต่ำ) · late = เฉลี่ยวันที่เลิกช้า
   * hours = ชั่วโมงกะเฉลี่ยต่อคน · people = คนทำงานเฉลี่ยต่อวัน · shifts[].share = สัดส่วนคนของกะในเดือน
   * วันที่เลิกทันไม่ถึง PLAN_MIN วัน → ready:false (ยังไม่พอจะบอก)
   */
  var PLAN_MIN = 3;
  function donePlan(dm) {
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    var days = dm.rows.filter(function (r) { return r.first && r.orders > 0 && r.manHours; });
    var rate = function (r) { return r.orders / r.manHours; };
    var ok = days.filter(function (r) { return r.dayDone && !r.dayLate; }), late = days.filter(function (r) { return r.dayLate; });
    var withP = dm.rows.filter(function (r) { return r.people > 0; });
    var pSum = withP.reduce(function (a, r) { return a + r.people; }, 0);
    var hours = pSum ? withP.reduce(function (a, r) { return a + r.people * r.hours; }, 0) / pSum : 0;
    var dayP = dm.rows.filter(function (r) { return r.first && r.dayPeople; });
    var seen = days.map(function (r) { return r.orders; });
    var p = { ready: false, min: PLAN_MIN, okDays: ok.length, lateDays: late.length, hours: r1(hours), hoursR: hours,
      people: dayP.length ? r1(dayP.reduce(function (a, r) { return a + r.dayPeople; }, 0) / dayP.length) : null,
      mid: null, max: null, maxDate: null, late: null, midR: 0, maxR: 0,
      lo: seen.length ? Math.min.apply(null, seen) : null, hi: seen.length ? Math.max.apply(null, seen) : null,
      shifts: dm.sum.shifts.map(function (x) {
        var n = withP.filter(function (r) { return r.shift === x.id; }).reduce(function (a, r) { return a + r.people; }, 0);
        return { id: x.id, names: x.names, share: pSum ? n / pSum : 0 };
      }) };
    if (late.length) p.late = r1(late.reduce(function (a, r) { return a + rate(r); }, 0) / late.length);
    if (ok.length) {
      var s = ok.map(rate).sort(function (a, b) { return a - b; }), h = s.length >> 1;
      p.midR = s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
      var top = ok.reduce(function (a, r) { return rate(r) > rate(a) ? r : a; });
      p.maxR = rate(top); p.maxDate = top.date; p.mid = r1(p.midR); p.max = r1(p.maxR);
    }
    p.ready = ok.length >= PLAN_MIN && hours > 0 && p.midR > 0;
    return p;
  }
  /** แบ่ง total คนตามสัดส่วนกะ ให้รวมกันได้ total พอดี (ปัดเศษที่เหลือให้กะที่เศษมากสุด) */
  function splitBy(total, shares) {
    var raw = shares.map(function (s) { return total * s; }), out = raw.map(Math.floor);
    var left = total - out.reduce(function (a, v) { return a + v; }, 0);
    raw.map(function (v, i) { return { i: i, f: v - Math.floor(v) }; }).sort(function (a, b) { return b.f - a.f || a.i - b.i; })
      .slice(0, left).forEach(function (x) { out[x.i]++; });
    return out;
  }
  /** ออเดอร์ n ต้องใช้คนกี่คน — {min (เท่าวันหนักสุดที่ยังเลิกทัน), ok (เท่าวันปกติที่เลิกทัน), shifts:[{id, names, min, ok}]} */
  function planNeed(p, n) {
    if (!p || !p.ready || !(n > 0)) return null;
    var up = function (v) { return Math.max(1, Math.ceil(v - 1e-9)); };
    var ok = up(n / (p.midR * p.hoursR)), min = Math.min(ok, up(n / (p.maxR * p.hoursR)));
    var sh = p.shifts.map(function (x) { return x.share; }), a = splitBy(min, sh), b = splitBy(ok, sh);
    return { min: min, ok: ok, shifts: p.shifts.map(function (x, i) { return { id: x.id, names: x.names, min: a[i], ok: b[i] }; }) };
  }
  /** ยอดออเดอร์ที่ใส่ในตารางวางแผน — ครอบยอดต่ำสุดถึงสูงกว่ายอดสูงสุดของเดือนหนึ่งขั้น ไม่เกิน 8 แถว */
  function planLevels(p) {
    if (!p || !p.ready || p.hi === null) return [];
    var step = p.hi > 1500 ? 200 : p.hi > 600 ? 100 : 50, a, b;
    for (;;) {
      a = Math.max(step, Math.floor(p.lo / step) * step); b = (Math.floor(p.hi / step) + 1) * step;
      if ((b - a) / step + 1 <= 8) break;
      step *= 2;
    }
    var out = [];
    for (var v = a; v <= b; v += step) out.push(v);
    return out;
  }

  /**
   * ตัวเลขของเดือนไว้เทียบเดือนก่อน — ใช้ได้ทั้งตัวเต็มและตัวที่กรองกะ (doneFilter)
   * ต่อวัน = หารด้วยวันที่มีในตาราง เดือนที่ยังไม่จบก็เทียบได้
   * peopleDay = คนในแถวที่เห็น ÷ วัน (กรองกะ = คนของกะนั้น) · ออเดอร์ / ออเดอร์ต่อคน / ต่อคนต่อชม. เป็นของทั้งวัน
   * shifts[].overPct = กะที่เลิกเกินเวลา % ของกะที่กด · overMean = เลิกเทียบเวลากะเฉลี่ย (นาที ติดลบ = ก่อนเวลา)
   *   เทียบเป็นนาทีจากเวลาเลิกของกะ ไม่ใช่นาฬิกา — เปลี่ยนเวลากะ (กะบ่าย → กะสาย) ก็ยังเทียบกันได้
   * ไม่มีแถว → null
   */
  function doneStats(dm) {
    if (!dm || !dm.rows.length) return null;
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    var byDate = {};
    dm.rows.forEach(function (r) { if (!byDate[r.date]) byDate[r.date] = r; });
    var dates = Object.keys(byDate), days = dates.length;
    var ord = dates.map(function (d) { return byDate[d].orders; }).filter(function (v) { return v !== null; });
    var ppl = dm.rows.reduce(function (a, r) { return a + (r.people || 0); }, 0);
    var ot = dm.rows.reduce(function (a, r) { return a + (r.ot || 0); }, 0);
    return {
      days: days,
      ordersDay: ord.length ? r1(ord.reduce(function (a, v) { return a + v; }, 0) / ord.length) : null,
      peopleDay: ppl ? r1(ppl / days) : null,
      perHead: dm.sum.perHeadAvg, perHour: dm.sum.perHourAvg === undefined ? null : dm.sum.perHourAvg,
      otDay: r1(ot / days),
      shifts: dm.sum.shifts.map(function (x) {
        var dn = dm.rows.filter(function (r) { return r.shift === x.id && r.rec; });
        var ov = dn.filter(function (r) { return r.over > 0; }).length;
        return { id: x.id, names: x.names, done: dn.length, over: ov,
          overPct: dn.length ? Math.round(ov / dn.length * 100) : null,
          overMean: dn.length ? Math.round(dn.reduce(function (a, r) { return a + r.over; }, 0) / dn.length) : null };
      }),
    };
  }
  /**
   * เดือนนี้เทียบเดือนก่อน — แถวละตัวเลข {key, label, unit, prev, cur, diff, pct, tone}
   * diff = เดือนนี้ − เดือนก่อน · pct = เปลี่ยนกี่ % (ตัวเลขที่ไม่มีหน่วย) · ฝั่งไหนไม่มีค่า diff = null
   * tone: 'bad' / 'good' เฉพาะตัวที่มากขึ้นแปลว่าแย่ (OT ต่อวัน, เลิกเกินเวลา, เลิกช้ากว่าเวลากะ) · ตัวอื่นไม่ตัดสิน ''
   * กะเรียงตามเดือนนี้ แล้วต่อด้วยกะที่มีแค่เดือนก่อน
   */
  function doneCompare(cur, prev) {
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    var c = cur || { shifts: [] }, p = prev || { shifts: [] }, out = [];
    var row = function (key, label, unit, a, b, worseUp) {
      a = a === undefined ? null : a; b = b === undefined ? null : b;
      var d = a !== null && b !== null ? r1(b - a) : null;
      out.push({ key: key, label: label, unit: unit, prev: a, cur: b, diff: d,
        pct: d !== null && !unit && a ? Math.round(d / a * 100) : null,
        tone: worseUp && d ? (d > 0 ? 'bad' : 'good') : '' });
    };
    row('ordersDay', 'ออเดอร์ต่อวัน', '', p.ordersDay, c.ordersDay);
    row('peopleDay', 'คนทำงานต่อวัน', '', p.peopleDay, c.peopleDay);
    row('perHead', 'ออเดอร์ต่อคน', '', p.perHead, c.perHead);
    row('perHour', 'ออเดอร์/คน/ชม.', '', p.perHour, c.perHour);
    row('otDay', 'OT ชม. ต่อวัน', 'ชม.', p.otDay, c.otDay, true);
    var ids = c.shifts.map(function (x) { return x.id; });
    p.shifts.forEach(function (x) { if (ids.indexOf(x.id) < 0) ids.push(x.id); });
    ids.forEach(function (id) {
      var a = p.shifts.filter(function (x) { return x.id === id; })[0] || {}, b = c.shifts.filter(function (x) { return x.id === id; })[0] || {};
      var nm = (b.names || []).concat(a.names || []).filter(function (n, i, l) { return l.indexOf(n) === i; }).join(' / ');
      row('overPct:' + id, nm + ' เลิกเกินเวลา', '%', a.overPct, b.overPct, true);
      row('overMean:' + id, nm + ' เลิกเทียบเวลากะ', 'นาที', a.overMean, b.overMean, true);
    });
    return out;
  }
  /**
   * OT รายคนของเดือน — list = [{date, shift, name (ชื่อกะ), people:[{name, nick, os, h}], osH, osN, osNames}] หนึ่งรายการต่อวันต่อกะ
   *   (people จาก RosterCalc.otOf — คนหนึ่งเป็นของกะเดียวต่อวัน) · osH / osN = OS เสริม ชั่วโมงรวม / คน-ครั้ง
   *   osNames = OS เสริมที่ใส่ชื่อ [{name, h}] (รวมอยู่ใน osH แล้ว — แยกไว้ดูรายชื่อ)
   * คืน {people:[{name, nick, os, hours, days, streak, week, weekStart, share, shifts:[ชื่อกะ]}] ชั่วโมงมากสุดก่อน,
   *      staffH, os:{hours, days, people, names:[{name, hours, days}]}, total, top3, over:[ชื่อ]}
   * streak = ทำ OT ติดกันกี่วันมากสุด · week = สัปดาห์ (จันทร์–อาทิตย์) ที่ OT รวมมากสุด นับเฉพาะวันในรายการ
   * share = % ของ OT รายคน · top3 = % ที่ 3 คนแรกทำ (มีมากกว่า 3 คน) · over = คนที่สัปดาห์ไหนเกิน OT_WEEK_MAX
   */
  var OT_WEEK_MAX = 36;   // กฎหมายแรงงาน: OT + OT วันหยุด รวมไม่เกินสัปดาห์ละ 36 ชม.
  function otMonth(list) {
    var r2 = function (v) { return Math.round(v * 100) / 100; }, P = {}, N = {}, os = { hours: 0, days: {}, people: 0 };
    (list || []).forEach(function (x) {
      (x.people || []).forEach(function (p) {
        if (!(p.h > 0)) return;
        var o = P[p.name] || (P[p.name] = { name: p.name, nick: p.nick || '', os: !!p.os, byDate: {}, shifts: [] });
        o.byDate[x.date] = (o.byDate[x.date] || 0) + p.h;
        if (o.shifts.indexOf(x.name) < 0) o.shifts.push(x.name);
      });
      if (x.osH > 0) { os.hours += x.osH; os.days[x.date] = 1; os.people += x.osN || 0; }
      (x.osNames || []).forEach(function (p) {
        if (!p || !(p.h > 0) || typeof p.name !== 'string') return;
        var o = N[p.name] || (N[p.name] = { name: p.name, hours: 0, d: {} });
        o.hours += p.h; o.d[x.date] = 1;
      });
    });
    var names = Object.keys(N).map(function (k) { return { name: k, hours: r2(N[k].hours), days: Object.keys(N[k].d).length }; })
      .sort(function (a, b) { return b.hours - a.hours || b.days - a.days || (a.name < b.name ? -1 : 1); });
    var people = Object.keys(P).map(function (k) {
      var o = P[k], ds = Object.keys(o.byDate).sort(), wk = {}, run = 0, best = 0, prev = null;
      ds.forEach(function (d) {
        var t = pd(d), mon = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (t.getDay() + 6) % 7));
        wk[mon] = (wk[mon] || 0) + o.byDate[d];
        run = prev && Math.round((t - pd(prev)) / 864e5) === 1 ? run + 1 : 1;
        if (run > best) best = run;
        prev = d;
      });
      var ws = Object.keys(wk).sort().reduce(function (a, w) { return a === null || wk[w] > wk[a] ? w : a; }, null);
      return { name: o.name, nick: o.nick, os: o.os, shifts: o.shifts, days: ds.length, streak: best,
        hours: r2(ds.reduce(function (a, d) { return a + o.byDate[d]; }, 0)), week: ws ? r2(wk[ws]) : 0, weekStart: ws };
    }).sort(function (a, b) { return b.hours - a.hours || b.days - a.days || (a.name < b.name ? -1 : 1); });
    var staffH = r2(people.reduce(function (a, p) { return a + p.hours; }, 0));
    people.forEach(function (p) { p.share = staffH ? Math.round(p.hours / staffH * 100) : 0; });
    var top = people.slice(0, 3).reduce(function (a, p) { return a + p.hours; }, 0);
    return { people: people, staffH: staffH, os: { hours: r2(os.hours), days: Object.keys(os.days).length, people: os.people, names: names },
      total: r2(staffH + os.hours), top3: people.length > 3 && staffH ? Math.round(top / staffH * 100) : null,
      over: people.filter(function (p) { return p.week > OT_WEEK_MAX; }).map(function (p) { return p.name; }) };
  }

  /** เดือนก่อนของ 'YYYY-MM' */
  function prevMonth(ym) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1;
    if (!m) { y--; m = 12; }
    return y + '-' + pad(m);
  }

  /**
   * ตารางเลิกงานเฉพาะกะ id (ปุ่มเลือกกะ — ทำรูป / Excel แยกกะ) · id ว่าง = ทุกกะ คืนตัวเดิม
   * แถวละวัน (first, span คิดใหม่) · ออเดอร์ต่อคนยังเป็นของทั้งวัน (ออเดอร์ ÷ คนทุกกะ) · สรุปเหลือกะนั้นกะเดียว
   */
  function doneFilter(dm, id) {
    if (!id) return dm;
    var rows = dm.rows.filter(function (r) { return r.shift === id; }).map(function (r) {
      var o = {};
      for (var k in r) o[k] = r[k];
      o.first = true; o.span = 1;
      return o;
    });
    var done = rows.filter(function (r) { return r.rec; }).length;
    var ph = rows.filter(function (r) { return r.perHead !== null; }).map(function (r) { return r.perHead; });
    var pr = rows.filter(function (r) { return r.perHour !== null; }).map(function (r) { return r.perHour; });
    var av = function (a) { return a.length ? Math.round(a.reduce(function (s, v) { return s + v; }, 0) / a.length * 10) / 10 : null; };
    return { rows: rows, sum: {
      days: rows.length, done: done, missing: rows.length - done,
      perHeadAvg: av(ph), perHourAvg: av(pr),
      otHours: Math.round(rows.reduce(function (a, r) { return a + (r.ot || 0); }, 0) * 100) / 100,
      shifts: dm.sum.shifts.filter(function (x) { return x.id === id; }),
    } };
  }

  var ITEM_FIELDS = ['product', 'size', 'qty', 'sku'];
  function hasItem(i) { return !!i && ITEM_FIELDS.some(function (k) { return i[k] != null && i[k] !== ''; }); }
  /** สินค้าที่ติดของรายการนี้ — รายการรุ่นแรกที่มีสินค้าตัวเดียวก็ได้เป็นรายการเดียว */
  function itemsOf(e) {
    if (!e) return [];
    if (Array.isArray(e.items)) return e.items.filter(hasItem);
    if (!hasItem(e)) return [];
    var one = {};
    ITEM_FIELDS.forEach(function (k) { if (e[k] != null && e[k] !== '') one[k] = e[k]; });
    return [one];
  }

  function bump(o, k) { o[k] = (o[k] || 0) + 1; }

  /**
   * สรุปเดือน ym ('YYYY-MM') — นับเฉพาะออเดอร์ติดปัญหา เรื่องอื่นนับแค่จำนวน
   * open: ออเดอร์ที่ยังไม่ได้ส่ง · openOther: เรื่องอื่นที่ยังค้าง
   * closeDays: ออเดอร์ที่ปิดแล้วใช้เวลากี่วันจนส่งออก/ยกเลิก (วันเดียวกัน = 0)
   * products: สินค้าที่ติดบ่อยสุดก่อน — ใช้ SKU ถ้ามี ไม่มีก็ใช้ชื่อสินค้า
   *   นับเป็นจำนวนออเดอร์ — ตัวเดียวกันซ้ำในออเดอร์เดียวนับครั้งเดียว
   * byShift นับตามรหัสกะ · byName นับตามชื่อกะของวันนั้น [{name, n}] — เดือนที่เปลี่ยนกะกลางเดือน
   *   กะบ่ายกับกะสายใช้รหัสเดียวกันแต่เป็นคนละกะ ต้องเห็นแยกกัน
   */
  function month(log, ym, defs) {
    var D = use(defs);
    var s = {
      orders: 0, handovers: 0, open: 0, openOther: 0, shipped: 0, postponed: 0, cancelled: 0,
      byReason: {}, byGroup: {}, bySup: {}, byShift: { morning: 0, evening: 0 }, byName: [],
      products: [], closeDays: { n: 0, avg: 0 }, list: [],
    };
    var prod = {}, days = 0, named = {};
    W().names(D, ym + '-01', ym + '-31').forEach(function (n) { named[n] = { name: n, n: 0 }; s.byName.push(named[n]); });
    rows(log).filter(function (e) { return String(e.date).slice(0, 7) === ym; }).sort(byWhen(D)).forEach(function (e) {
      if (e.kind !== 'order') { s.handovers++; if (e.open) s.openOther++; return; }
      if (e.open) s.open++;
      var r = reasonOf(e.reason);
      s.orders++;
      bump(s.byReason, r.id);
      bump(s.byGroup, r.group);
      bump(s.bySup, e.sup || '—');
      if (s.byShift[e.shift] !== undefined) s.byShift[e.shift]++;
      var nm = shiftName(e, D);
      if (named[nm]) named[nm].n++;
      if (!e.open) s[resultOf(e).id]++;
      var counted = {};
      itemsOf(e).forEach(function (i) {
        var key = i.sku || i.product;
        if (!key || counted[key]) return;
        counted[key] = 1;
        var p = prod[key] || (prod[key] = { key: key, sku: i.sku || '', product: i.product || '', n: 0 });
        p.n++;
        if (!p.product && i.product) p.product = i.product;
      });
      if (!e.open && e.closedAt) {
        s.closeDays.n++;
        days += age(e, ymd(new Date(e.closedAt)));
      }
      s.list.push(e);
    });
    s.products = Object.keys(prod).map(function (k) { return prod[k]; })
      .sort(function (a, b) { return b.n - a.n || (a.key < b.key ? -1 : 1); });
    if (s.closeDays.n) s.closeDays.avg = Math.round(days / s.closeDays.n * 10) / 10;
    return s;
  }

  /**
   * สินค้าของออเดอร์นี้จากข้อมูลออเดอร์ที่ดึงมาแล้ว (OrderIndex.get().rows) — ใส่เลขออเดอร์
   * แล้วได้ Sup เลข consign สินค้า ขนาด จำนวน โดยไม่ต้องพิมพ์ซ้ำจากชีตออเดอร์
   * ออเดอร์หนึ่งมีหลายสินค้าได้ คนติ๊กเองว่าตัวไหนติด (ได้หลายตัว)
   * SKU อยู่ในวงเล็บท้ายชื่อสินค้า (ใช้ตัวแยกของ wms-pick.js ถ้าโหลดไว้)
   * @returns {Array<{sup, consign, product, size, qty, sku}>}
   */
  function orderLines(idxRows, id) {
    var want = String(id || '').trim().toUpperCase();
    if (!want) return [];
    var skuOf = window.WmsPick && window.WmsPick.extractSKU;
    var out = [], seen = {};
    (idxRows || []).forEach(function (r) {
      if (String(r.orderID || '').trim().toUpperCase() !== want) return;
      var line = {
        sup: r.sup || '', consign: r.consign || '', product: r.brand || '', size: r.size || '',
        qty: r.qty1 != null && r.qty1 !== '' ? Number(r.qty1) || r.qty1 : '',
        sku: (skuOf && skuOf(r.brand)) || '',
      };
      var k = JSON.stringify(line);
      if (seen[k]) return;
      seen[k] = 1;
      out.push(line);
    });
    return out;
  }

  /* ── ส่งผิด / หยิบผิด — บันทึกตอนเกิด · ความแม่นยำคิดจากออเดอร์ที่กรอกอยู่แล้วทุกวัน ── */
  var ERR_FOUND = [
    { id: 'before', label: 'จับได้ก่อนส่ง' },
    { id: 'after', label: 'หลุดถึงลูกค้า' },
  ];
  var ERR_TYPES = [
    { id: 'item', label: 'ผิดสินค้า' },
    { id: 'size', label: 'ผิดขนาด / สี' },
    { id: 'qty', label: 'จำนวนผิด / ไม่ครบ' },
    { id: 'label', label: 'สลับใบปะหน้า / สลับกล่อง' },
    { id: 'pack', label: 'แพ็คไม่ดี / เสียหาย' },
    { id: 'other', label: 'อื่น ๆ' },
  ];
  var ERR_WHERE = [
    { id: 'pick', label: 'หยิบ' },
    { id: 'pack', label: 'แพ็ค' },
    { id: 'label', label: 'ติดใบปะหน้า' },
    { id: 'load', label: 'โหลดขึ้นรถ' },
    { id: 'data', label: 'ระบบ / ข้อมูล' },
    { id: 'unknown', label: 'ยังไม่รู้' },
  ];
  var ERR_CAUSES = [
    { id: 'alike', label: 'สินค้าคล้ายกัน / รหัสใกล้กัน' },
    { id: 'loc', label: 'ของวางผิดโล / โลไม่ชัด' },
    { id: 'rush', label: 'รีบ / งานเร่ง' },
    { id: 'new', label: 'คนใหม่ / ยังไม่คล่อง' },
    { id: 'doc', label: 'ใบงาน / ข้อมูลผิด' },
    { id: 'nocheck', label: 'ไม่ได้สแกน / ไม่ได้เช็คซ้ำ' },
    { id: 'unknown', label: 'อื่น ๆ / ยังไม่รู้' },
  ];
  function pick(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function errLabel(list, id) { var x = pick(list, id); return x ? x.label : ''; }
  /* ── ส่งไม่ทันของวัน ── */
  function missId(date) { return 'miss-' + date; }
  /** คำตอบของวัน — ยังไม่ตอบ = null (n = 0 คือตอบว่าไม่มี) */
  function missOf(log, date) {
    var e = log && log[missId(date)];
    return e && e.kind === 'miss' && typeof e.n === 'number' && e.n >= 0 ? e : null;
  }
  /** กะนี้ต้องตอบไหม — กะที่เข้างานท้ายสุดของวัน (รู้ว่าทั้งวันส่งครบหรือเปล่า) */
  function missAsk(defs, date, shift) { var o = W().order(use(defs), date); return o[o.length - 1] === shift; }
  /** เขียนคำตอบ — คนแรกที่ตอบคงไว้ แก้ทีหลังจดว่าใครแก้ · เหมือนเดิมไม่แตะ */
  function setMiss(log, date, shift, n, who, at) {
    var e = missOf(log, date);
    if (!e) log[missId(date)] = { kind: 'miss', date: date, shift: shift, n: n, by: who, at: at };
    else if (e.n !== n) { e.n = n; e.editedAt = at; if (who) e.editedBy = who; }
  }

  function errqId(date, shift) { return 'errq-' + date + '-' + shift; }
  function isErr(e) { return !!e && typeof e === 'object' && e.kind === 'err' && typeof e.date === 'string'; }
  /** กี่ออเดอร์ — ไม่ใส่ = 1 */
  function errN(e) { var n = Math.floor(Number(e.n)); return n > 0 ? n : 1; }
  /** รายการส่งผิดทั้งหมด (มี id) เรียงวันที่ กะ เวลาบันทึก · ym ('YYYY-MM') = เฉพาะเดือนนั้น */
  function errList(log, ym, defs) {
    var out = [];
    for (var id in log) {
      var e = log[id];
      if (!isErr(e) || (ym && e.date.slice(0, 7) !== ym)) continue;
      var r = { id: id };
      for (var k in e) r[k] = e[k];
      out.push(r);
    }
    return out.sort(byWhen(use(defs)));
  }
  /** รายการส่งผิดของกะนั้นวันนั้น */
  function errOf(log, date, shift, found) {
    var out = [];
    for (var id in log) {
      var e = log[id];
      if (isErr(e) && e.date === date && e.shift === shift && (!found || errFound(e) === found)) out.push(e);
    }
    return out.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
  }
  /** before / after — ไม่ระบุนับเป็นจับได้ก่อนส่ง */
  function errFound(e) { return e && e.found === 'after' ? 'after' : 'before'; }
  /**
   * กะนี้ตอบคำถามปิดกะแล้วไหม (จับได้ว่าหยิบผิด / แพ็คผิดไหม) — 'none' (กดว่าไม่มี) · 'yes' (มีรายการจับได้ก่อนส่ง)
   * · '' (ยังไม่ตอบ) — รายการหลุดถึงลูกค้าที่ลงวันที่กะนี้ไม่นับ เพราะรู้ทีหลัง ไม่ใช่คำตอบของกะ
   */
  function errAnswer(log, date, shift) {
    if (errOf(log, date, shift, 'before').length) return 'yes';
    var q = log && log[errqId(date, shift)];
    return q && q.kind === 'errq' ? 'none' : '';
  }

  /** วันแรกที่มีคนกด "ไม่มีส่งผิด" — ก่อนหน้านั้นยังไม่มีปุ่มให้ตอบ ไม่นับว่าลืม · ยังไม่มีใครกด = ยังไม่เริ่มนับ */
  function errSince(log) {
    var min = '';
    for (var id in log) {
      var q = log[id];
      if (q && q.kind === 'errq' && typeof q.date === 'string' && (!min || q.date < min)) min = q.date;
    }
    return min || '9999-12-31';
  }

  /** วันแรกที่มีคนกรอกออเดอร์ของวัน — ก่อนนั้นยังไม่มีช่องให้กรอก ไม่นับว่าลืม */
  function ordersSince(log) {
    var min = '';
    for (var id in log) {
      var o = log[id];
      if (o && o.kind === 'orders' && typeof o.date === 'string' && (!min || o.date < min)) min = o.date;
    }
    return min || '9999-12-31';
  }

  /** เลขออเดอร์ในข้อความที่วางมาจาก LINE เช่น "ออเดอร์ cr-94576 ลูกค้าได้ 6FT" → 'CR-94576' · ไม่เจอ = '' */
  function errOrderId(text) {
    var m = /(^|[^A-Za-z0-9])([A-Za-z]{2,4}-\d{4,})(?![0-9])/.exec(String(text || ''));
    return m ? m[2].toUpperCase() : '';
  }

  /** เรื่องหลุดถึงลูกค้ามาช้า — สิ้นเดือนแล้วรออีกกี่วันก่อนถือว่าตัวเลขของเดือนนิ่ง */
  var ERR_WAIT = 7;
  var ERR_NO_SHIFT = 'ไม่รู้กะ';

  /**
   * ส่งผิดของเดือน ym — opt.today = วันทำงานตอนนี้ · opt.worked(date, shift) = กะนั้นมีคนทำงานไหม
   * (ไม่ส่งมา = กะที่กดงานเสร็จแล้ว) — วันก่อนวันนี้ กะที่ทำงานต้องตอบ · วันนี้นับเฉพาะกะที่ตอบแล้ว
   * opt.since = เริ่มถามตั้งแต่วันไหน (ไม่ส่ง = errSince) — ก่อนนั้นนับเฉพาะกะที่ตอบแล้ว
   * noOrders = วันที่มีคนทำงานแต่ไม่ได้กรอกออเดอร์ นับตั้งแต่วันแรกที่มีคนกรอก (opt.ordersSince / ordersSince)
   * ความแม่นยำ = (ออเดอร์ − หลุดถึงลูกค้า) ÷ ออเดอร์ นับเฉพาะวันที่มีออเดอร์ (กะเช้ากรอก)
   *   หลุดในวันที่ไม่มีออเดอร์ = uncounted (ไม่เอามาหาร เพราะตัวหารขาดวันนั้น) · ตัวเลขยังไม่ครบ = partial
   * oneIn = ผิด 1 ในกี่ออเดอร์ · catchRate = ที่ผิดทั้งหมด จับได้ก่อนส่งกี่ % (ด่านตรวจทำงานไหม)
   * settling = เดือนจบแล้วแต่ยังรอเรื่องหลุดถึงลูกค้า (ยังไม่เลยสิ้นเดือน + ERR_WAIT วัน) · waitUntil = วันที่ตัวเลขนิ่ง
   *   เดือนที่ยังไม่จบไม่ติดป้าย — รู้กันอยู่แล้วว่ายังขยับ
   * byType / byWhere / byCause / byShift = Pareto [{id, label, n, after, pct, cum}] มากสุดก่อน (นับเป็นออเดอร์)
   * คืน {orders, orderDays, workDays, noOrders:[วันที่], escaped, caught, uncounted, accuracy, oneIn, catchRate,
   *      slots, answered, unanswered:[{date, shift, name}], partial, settling, waitUntil, byType, byWhere, byCause, byShift, list}
   */
  function errMonth(log, ym, defs, opt) {
    opt = opt || {};
    var D = use(defs), today = opt.today || '9999-12-31', list = errList(log, ym, D);
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), last = new Date(y, m, 0).getDate();
    var worked = opt.worked || function (d, id) { return !!doneOf(log, d, id); }, since = opt.since || errSince(log);
    var oSince = opt.ordersSince || ordersSince(log);
    var s = { orders: 0, orderDays: 0, workDays: 0, noOrders: [], escaped: 0, caught: 0, uncounted: 0,
      accuracy: null, oneIn: null, catchRate: null, slots: 0, answered: 0, unanswered: [], partial: false, list: list,
      waitUntil: ymd(new Date(y, m - 1, last + ERR_WAIT)) };
    s.settling = today > ym + '-' + pad(last) && today <= s.waitUntil;
    var hasOrders = {};
    for (var k = 1; k <= last; k++) {
      var d = ym + '-' + pad(k);
      if (d > today) break;
      var od = ordersOf(log, d), work = false, need = false;
      if (od) { s.orders += od.orders; s.orderDays++; hasOrders[d] = 1; }
      W().order(D, d).forEach(function (id) {
        var ans = errAnswer(log, d, id), w = d < today && worked(d, id);
        if (w && d >= oSince) need = true;
        if (!ans && (d < since || !w)) return;
        work = true; s.slots++;
        if (ans) s.answered++;
        else s.unanswered.push({ date: d, shift: id, name: W().name(D, d, id) });
      });
      if (work || od || need) s.workDays++;
      if (need && !od) s.noOrders.push(d);
    }
    list.forEach(function (e) {
      var n = errN(e);
      if (errFound(e) === 'after') { s.escaped += n; if (!hasOrders[e.date]) s.uncounted += n; }
      else s.caught += n;
    });
    var esc = s.escaped - s.uncounted;
    if (s.orders) {
      s.accuracy = Math.round(Math.max(0, s.orders - esc) / s.orders * 10000) / 100;
      s.oneIn = esc ? Math.round(s.orders / esc) : null;
    }
    if (s.caught + s.escaped) s.catchRate = Math.round(s.caught / (s.caught + s.escaped) * 100);
    s.partial = s.unanswered.length > 0 || s.noOrders.length > 0 || s.uncounted > 0;
    var total = s.caught + s.escaped;
    function pareto(keyOf, labelOf) {
      var by = {};
      list.forEach(function (e) {
        var k = keyOf(e), b = by[k] || (by[k] = { id: k, label: labelOf(k, e), n: 0, after: 0 });
        b.n += errN(e);
        if (errFound(e) === 'after') b.after += errN(e);
      });
      var cum = 0;
      return Object.keys(by).map(function (k) { return by[k]; })
        .sort(function (a, b) { return b.n - a.n || b.after - a.after || (a.label < b.label ? -1 : 1); })
        .map(function (b) { cum += b.n; b.pct = total ? Math.round(b.n / total * 100) : 0; b.cum = total ? Math.round(cum / total * 100) : 0; return b; });
    }
    s.byType = pareto(function (e) { return pick(ERR_TYPES, e.type) ? e.type : 'other'; }, function (k) { return errLabel(ERR_TYPES, k); });
    s.byWhere = pareto(function (e) { return pick(ERR_WHERE, e.where) ? e.where : 'unknown'; }, function (k) { return errLabel(ERR_WHERE, k); });
    s.byCause = pareto(function (e) { return pick(ERR_CAUSES, e.cause) ? e.cause : 'unknown'; }, function (k) { return errLabel(ERR_CAUSES, k); });
    // กะบ่ายกับกะสายใช้รหัสเดียวกันแต่คนละกะ — แยกตามชื่อกะของวันนั้น
    s.byShift = pareto(function (e) { return e.shift ? W().name(D, e.date, e.shift) : ERR_NO_SHIFT; }, function (k) { return k; });
    return s;
  }

  /** ย้อนหลัง k เดือนถึงเดือน ym (เก่าสุดก่อน) — [{ym, orders, escaped, caught, accuracy, oneIn, catchRate, slots, answered, partial, settling}] */
  function errTrend(log, ym, k, defs, opt) {
    var out = [], cur = ym;
    for (var i = 0; i < (k || 6); i++) {
      var s = errMonth(log, cur, defs, opt);
      out.unshift({ ym: cur, orders: s.orders, escaped: s.escaped, caught: s.caught, accuracy: s.accuracy, oneIn: s.oneIn,
        catchRate: s.catchRate, slots: s.slots, answered: s.answered, partial: s.partial, settling: s.settling, waitUntil: s.waitUntil });
      cur = prevMonth(cur);
    }
    return out;
  }

  window.ShiftLog = {
    GROUPS: GROUPS, REASONS: REASONS, RESULTS: RESULTS, CLOSE_WHY: CLOSE_WHY, closeAs: closeAs, reopen: reopen, resultOf: resultOf,
    reasonOf: reasonOf, reasonLabel: reasonLabel,
    shiftAt: shiftAt, entryShift: entryShift, shiftName: shiftName, shiftsOn: shiftsOn, byWhen: byWhen,
    age: age, dayText: dayText, newId: newId,
    ITEM_FIELDS: ITEM_FIELDS, itemsOf: itemsOf,
    openItems: openItems, day: day, month: month, orderLines: orderLines,
    ackId: ackId, ackOf: ackOf, handover: handover, oxSlots: oxSlots,
    DONE_REASONS: DONE_REASONS, doneReason: doneReason, doneId: doneId, doneOf: doneOf,
    finishMin: finishMin, overMin: overMin, clock: clock, doneSlots: doneSlots, doneMonth: doneMonth, doneFilter: doneFilter,
    PLAN_MIN: PLAN_MIN, donePlan: donePlan, planNeed: planNeed, planLevels: planLevels,
    doneStats: doneStats, doneCompare: doneCompare, prevMonth: prevMonth, OT_WEEK_MAX: OT_WEEK_MAX, otMonth: otMonth,
    ordersId: ordersId, ordersOf: ordersOf, ordersSlots: ordersSlots, otDays: otDays,
    ERR_FOUND: ERR_FOUND, ERR_TYPES: ERR_TYPES, ERR_WHERE: ERR_WHERE, ERR_CAUSES: ERR_CAUSES, errLabel: errLabel,
    ERR_WAIT: ERR_WAIT, ERR_NO_SHIFT: ERR_NO_SHIFT, errFound: errFound, errOrderId: errOrderId,
    missId: missId, missOf: missOf, missAsk: missAsk, setMiss: setMiss,
    errqId: errqId, errN: errN, errSince: errSince, errList: errList, errOf: errOf, errAnswer: errAnswer, errMonth: errMonth, errTrend: errTrend,
  };
})();
