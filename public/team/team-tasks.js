/**
 * @file team-tasks.js — งานหัวหน้า: งานประจำที่มีกำหนด (สรุปเดือน สั่งกล่อง บรีฟก่อนวันโปร …) กันลืม
 *
 * ข้อมูลอยู่ในตารางกะชุดเดียวกับหน้าอื่น (wms:team:roster ซิงก์ผ่าน team-sync.js):
 *   headTasks  รายการงาน (รายการทั้งก้อน · ไม่มี = ใช้ DEFAULTS ที่หัวหน้าตกลงไว้)
 *   headDone   ติ๊กแล้ว {"<รอบ>|<id งาน>": {by, at, skip?}}
 *              รอบ = เดือนของกำหนด "2026-12" (งานรายเดือน — ขึ้นเดือนใหม่ได้ช่องใหม่ จึงเริ่มใหม่เอง)
 *                  = วันที่ "2026-12-12" (วันโปร / วันเริ่มคาบ / งานทุก N วัน / งานครั้งเดียว — วันกำหนดของรอบนั้น)
 *              ขึ้นต้นด้วยปี-เดือน → team-sync เก็บเป็นก้อนรายเดือน roster/headDone/2026-12
 *              auto: 'spot' = แอปติ๊กให้ · po: 'PO-2612-03' = ยืนยันจากใบสั่งใบนั้น
 *              no: true = ยังไม่เสร็จ แอปห้ามติ๊กรอบนี้ให้อีก (nopo = id ใบสั่งที่ตอบว่าไม่ใช่) — นับเป็นยังไม่ติ๊ก
 *
 * ติ๊กให้เอง (แอปรู้อยู่แล้วว่าทำเสร็จ):
 *   คาบ        มีคาบนั้นในตารางกะแล้ว = เสร็จ (คิดสด ไม่เก็บ — ลบคาบออก งานกลับมาเอง)
 *   เทียบสลิป   รอบเติมน้ำมันที่ปิดใกล้กำหนดที่สุด เทียบครบ 3 วัน (วันที่ไม่ตรงต้องแก้เวลาแล้ว) = ติ๊กให้ (spotTicks)
 *   สั่งของ     เจอใบสั่งในคลังของใช้ที่ของตรงชนิด = ถามก่อน "ใช่งานนี้ไหม" ไม่ติ๊กเอง (poHints)
 *
 * กติกากำหนด (rule):
 *   month   วันที่ day ทุก every เดือน นับจากเดือน start (every 3 = ทุกไตรมาส · 12 = ปีละครั้ง) · วันที่เกินเดือน = วันสุดท้าย
 *   days    ทุก every วัน นับจากวัน start (7 = ทุกสัปดาห์)
 *   pro     ก่อนวันโปร before วัน · set double = วันเลขเบิ้ล 2.2–12.12 · all = ทุกวันโปรในตารางกะ (+15 25 28)
 *           ทั้งสองแบบรวมวันโปรที่เพิ่มเองในตารางกะ (extraPro)
 *   period  ก่อนคาบตารางกะใหม่เริ่ม before วัน (คาบจากตารางกะ · หลังคาบสุดท้ายคิดต่อทีละ 28 วัน)
 *   once    ครั้งเดียว กำหนดวัน date — หัวหน้าพิมพ์เพิ่มจากหน้ารายการ (addOnce) ไม่อยู่ในตารางแก้รายการประจำ
 *           ไม่ติ๊กก็ตามขึ้นไปเรื่อย ๆ (ไม่จำกัด LOOKBACK) · ติ๊กแล้วอยู่ในเดือนของกำหนด ขึ้นเดือนใหม่หายเอง
 * since = เริ่มนับวันไหน (รอบที่กำหนดก่อนนั้นไม่ขึ้น) · warn = เหลือกี่วันขึ้นเหลือง · on = ใช้อยู่
 *
 * สถานะ: late เลยกำหนด (แดง) · today วันนี้ · soon เหลือ ≤ warn วัน (เหลือง) · later ยังไม่ถึง · done ติ๊กแล้ว · skip ข้ามรอบนี้
 * งานที่เลยกำหนดแล้วยังไม่ติ๊ก ตามขึ้นเดือนถัดไปด้วย (ย้อนดูได้ไม่เกิน LOOKBACK วัน)
 *
 * ต้องโหลด wms-shifts.js + roster-calc.js ก่อน (ไม่มีก็ใช้ได้ แค่ไม่มีจำนวนคนวันโปร) · เปิดเป็น window.TeamTasks
 */
(function (G) {
  'use strict';

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var MON_F = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var DAY_S = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var DAY_F = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  var RULES = ['month', 'days', 'pro', 'period', 'once'];
  var EVERY_M = [1, 2, 3, 4, 6, 12];
  var SINCE = '2026-12-01';   // เดือนที่เริ่มใช้หน้านี้ — งานค่าเริ่มต้นนับตั้งแต่เดือนนี้
  var WARN = 3;
  var LOOKBACK = 92;          // งานเลยกำหนดที่ยังไม่ติ๊ก ย้อนตามได้ไม่เกินนี้ (วัน)
  var PLAN_AHEAD = 150, PLAN_MAX = 400;   // กำหนดที่ส่งให้ตัวเตือนล่วงหน้า (วัน / รอบ) — ไม่ได้เปิดแอปนาน ๆ ก็ยังเตือน
  var PER_DAYS = 28;
  var ONCE_KEEP = 400;        // งานครั้งเดียวที่ติ๊กแล้ว เก็บไว้ย้อนดูกี่วัน
  var SPOT_N = 3;             // เทียบสลิปครบกี่วันถือว่าเสร็จ (ตรงกับที่หน้าเติมน้ำมันสุ่มให้)
  var PO_BEFORE = 14;         // ใบสั่งที่ออกก่อนกำหนดไม่เกินกี่วัน นับเป็นของรอบนั้น

  /** หน้าในแอปทีมที่ผูกกับงานได้ — ลิงก์อื่นต้องเป็น http(s) เท่านั้น */
  var LINKS = [
    ['shiftlog/#month', '📊 สมุดกะ · สรุปเดือน'],
    ['shiftlog/#rep', '📄 สมุดกะ · รายงาน'],
    ['shiftlog/#err', '🎯 สมุดกะ · ส่งผิด'],
    ['shiftlog/#req', '📣 สมุดกะ · ขอคน'],
    ['shiftlog/', '📓 สมุดกะ'],
    ['kpi/', '🎯 KPI ทีม'],
    ['roster/#periods', '🔄 ตารางกะ · คาบเปลี่ยนกะ'],
    ['roster/', '📅 ตารางกะ'],
    ['store/#order', '🛒 คลังของใช้ · สั่งซื้อ'],
    ['store/#eq', '🔧 คลังของใช้ · อุปกรณ์'],
    ['store/', '🧰 คลังของใช้'],
    ['fuel/#over', '🎲 เติมน้ำมัน · เทียบสลิป'],
    ['fuel/#doc', '🖨 เติมน้ำมัน · เอกสารส่ง HR'],
  ];

  /** รายการที่หัวหน้าตกลงไว้ (10 ธ.ค. 2569) — id ห้ามเปลี่ยน ติ๊กที่ทำไว้ผูกกับ id */
  var DEFAULTS = [
    { id: 'ship', icon: '📦', name: 'สรุปยอดส่งออกเดือนที่แล้ว', rule: 'month', day: 3, link: 'shiftlog/#month',
      how: 'สมุดกะ → 📊 สรุปเดือน เลือกเดือนที่แล้ว · ยอดออเดอร์ / ชิ้น ทั้งเดือน ส่งนาย' },
    { id: 'kpi', icon: '📊', name: 'สรุป KPI ทีมเดือนที่แล้ว', rule: 'month', day: 5, link: 'shiftlog/#rep',
      how: 'สมุดกะ → 📄 รายงาน: ส่งถูก % · ออเดอร์ต่อคน-ชม. · งานเสร็จกี่โมง · กรอก 3 กล่องหัวหน้า แล้วส่ง A4 / รูป LINE' },
    { id: 'box', icon: '📅', name: 'สั่งกล่อง Pack', rule: 'month', day: 20, link: 'store/#order',
      how: 'คลังของใช้ → 🛒 สั่งซื้อ: ดูช่องแนะนำสั่ง (คิดจากที่ใช้จริงต่อวัน) ติ๊กแล้วสร้างใบสั่ง · ไม่แน่ใจยอด กด 🔢 นับสต๊อกก่อน' },
    { id: 'supply', icon: '🧰', name: 'สั่งอุปกรณ์ทั่วไปของทีม', rule: 'month', day: 20, link: 'store/#order',
      how: 'เทป · ใบมีด · ถุงมือ · ปากกา ฯลฯ — คลังของใช้ → 🛒 สั่งซื้อ ติ๊กของที่ควรสั่ง · ถามหัวหน้ากะว่าขาดอะไรที่ยังไม่มีในรายการ' },
    { id: 'party', icon: '🎉', name: 'เบิกเงินกินเลี้ยง (ไตรมาส)', rule: 'month', every: 3, start: '2026-03', day: 25,
      how: 'เบิกงบกินเลี้ยงของไตรมาสนี้' },
    { id: 'period', icon: '🔄', name: 'ตั้งคาบตารางกะถัดไป', rule: 'period', before: 7, link: 'roster/#periods',
      how: 'ตารางกะ → 🔄 คาบเปลี่ยนกะ: มีคาบถัดไปแล้วไหม · ลา / วันหยุดของคาบใหม่ · ส่งรูปตารางให้ทีม' },
    { id: 'food', icon: '🍱', name: 'สั่งข้าววันโปร', rule: 'pro', set: 'double', before: 3, link: 'roster/',
      how: 'ดูคนเข้ากะวันโปร (รวม OS) จากตารางกะ แล้วสั่งข้าวให้ทีม' },
    { id: 'brief', icon: '📣', name: 'ประชุม / บรีฟทีมก่อนวันโปร', rule: 'pro', set: 'double', before: 2,
      how: 'ยอดที่คาด · คนเข้ากะ · OT · รอบรถ · ใครทำอะไร' },
    // เติมน้ำมัน (เพิ่ม ม.ค. 2570 · เริ่มรอบแรกในแอปทีม 21 ม.ค. 2570) — วันที่ตามค่าตั้งต้นรอบ 21–20 ส่ง HR 22
    { id: 'fuelspot', icon: '🎲', name: 'เทียบสลิปเติมน้ำมัน 3 วัน', rule: 'month', day: 21, since: '2027-01-21', warn: 0, link: 'fuel/#over',
      how: 'เติมน้ำมัน → 📅 ภาพรวม: กล่อง "สุ่มเทียบสลิป" ของรอบที่เพิ่งปิด (กด ‹ ย้อนรอบ) · เอาสลิปจากปั๊มมาเทียบเวลาถึงปั๊ม · ไม่ตรง = แก้เวลาตามสลิป' },
    { id: 'fuelhr', icon: '⛽', name: 'พิมพ์ใบเติมน้ำมัน เซ็น ส่ง HR', rule: 'month', day: 22, since: '2027-01-21', warn: 1, link: 'fuel/#doc',
      how: 'เติมน้ำมัน → 🖨 เอกสารส่ง HR (รอบที่เพิ่งปิด): ตรวจรายการรอตรวจให้หมด · 🖨 ทุกคน · น้อง + หัวหน้า Outbound + หัวหน้า Transport เซ็น · ส่ง HR ก่อน 12:00 (ตรงวันหยุดเลื่อนวันทำการถัดไป)' },
  ];

  /* ── วันที่ (สตริง YYYY-MM-DD ตามเวลาในเครื่อง) ── */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); }
  function fd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function addD(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return fd(d); }
  function diff(a, b) { return Math.round((pd(b) - pd(a)) / 86400000); }   // b − a (วัน)
  function lastDay(y, m) { return new Date(y, m, 0).getDate(); }            // m = 1..12
  function ymAdd(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; return (y + Math.floor(m / 12)) + '-' + p2(((m % 12) + 12) % 12 + 1); }
  function ymDiff(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s); }
  /** วันที่มีจริงในปฏิทิน (ไม่ใช่ 31 ก.พ.) — ฐานเตือนรับวันที่จริงเท่านั้น วันเพี้ยนรายการเดียวตีกลับทั้งชุด */
  function realDate(s) { return isDate(s) && fd(pd(s)) === s; }
  function isMonth(s) { return typeof s === 'string' && /^\d{4}-\d\d$/.test(s); }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function str(v, n) { return typeof v === 'string' ? v.trim().slice(0, n) : ''; }
  function int(v, lo, hi, def) { var n = Math.round(Number(v)); return isFinite(n) && v !== '' && v !== null && n >= lo && n <= hi ? n : def; }

  /** "ศ. 12 ธ.ค." */
  function dText(s) { var d = pd(s); return DAY_S[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
  /** "ธันวาคม 2569" */
  function monthText(ym) { return MON_F[+ym.slice(5, 7) - 1] + ' ' + (+ym.slice(0, 4) + 543); }

  function okLink(v) { return typeof v === 'string' && (LINKS.some(function (l) { return l[0] === v; }) || /^https?:\/\/[^\s"'<>]+$/.test(v)); }

  /** งานหนึ่งรายการ ให้อยู่ในรูปที่ใช้ได้เสมอ (ค่าแปลก = ค่าเริ่มต้นของช่องนั้น) */
  function norm(t) {
    t = asObj(t);
    var r = RULES.indexOf(t.rule) >= 0 ? t.rule : 'month';
    var o = {
      id: str(t.id, 40), icon: str(t.icon, 8), name: str(t.name, 80) || 'งานไม่มีชื่อ', rule: r,
      how: str(t.how, 400), link: okLink(t.link) ? t.link : '', warn: int(t.warn, 0, 60, WARN),
      since: isDate(t.since) ? t.since : SINCE, on: t.on !== false,
    };
    if (r === 'month') {
      o.day = int(t.day, 1, 31, 1);
      o.every = EVERY_M.indexOf(+t.every) >= 0 ? +t.every : 1;
      o.start = isMonth(t.start) ? t.start : o.since.slice(0, 7);
    } else if (r === 'days') {
      o.every = int(t.every, 1, 366, 7);
      o.start = isDate(t.start) ? t.start : o.since;
    } else if (r === 'pro') {
      o.before = int(t.before, 0, 60, 2);
      o.set = t.set === 'all' ? 'all' : 'double';
    } else if (r === 'once') {
      o.date = realDate(t.date) ? t.date : o.since;
    } else {
      o.before = int(t.before, 0, 60, 7);
    }
    return o;
  }

  /** รายการงานของทีม — ยังไม่เคยแก้ = ค่าเริ่มต้น · id ซ้ำ / ว่าง ได้ id ใหม่ (ติ๊กไม่ไปตีกัน) */
  function list(data) {
    data = asObj(data);
    var src = Array.isArray(data.headTasks) ? data.headTasks : DEFAULTS, seen = {};
    return src.map(function (t, i) {
      var o = norm(t);
      if (!o.id || seen[o.id]) o.id = (o.id || 't') + '-' + (i + 1);
      seen[o.id] = 1;
      return o;
    });
  }
  /** งานประจำ (ตารางแก้รายการ) — ไม่รวมงานครั้งเดียว */
  function regular(L) { return L.filter(function (t) { return t.rule !== 'once'; }); }
  function custom(data) { return Array.isArray(asObj(data).headTasks); }

  /** อธิบายกำหนดสั้น ๆ — "ทุกวันที่ 20" · "วันที่ 25 ทุก 3 เดือน (มี.ค. มิ.ย. ก.ย. ธ.ค.)" · "3 วันก่อนวันโปร (เลขเบิ้ล)" */
  function ruleText(t) {
    if (t.rule === 'month') {
      var d = t.day >= 29 ? (t.day === 31 ? 'วันสุดท้าย' : 'วันที่ ' + t.day) : 'วันที่ ' + t.day;
      if (t.every === 1) return 'ทุก' + d + (t.day === 31 ? 'ของเดือน' : '');
      if (t.every === 12) return d.replace('วันที่ ', '') + ' ' + MON[+t.start.slice(5, 7) - 1] + ' ทุกปี';
      var ms = [];
      for (var i = 0; i < 12; i += t.every) ms.push(MON[(+t.start.slice(5, 7) - 1 + i) % 12]);
      return d + ' ทุก ' + t.every + ' เดือน (' + ms.join(' ') + ')';
    }
    if (t.rule === 'days') return t.every === 7 ? 'ทุกวัน' + DAY_F[pd(t.start).getDay()] : 'ทุก ' + t.every + ' วัน';
    if (t.rule === 'pro') return (t.before ? t.before + ' วันก่อน' : '') + 'วันโปร' + (t.set === 'all' ? ' (ทุกวันโปร)' : ' (เลขเบิ้ล)');
    if (t.rule === 'once') return 'ครั้งเดียว';
    return (t.before ? t.before + ' วันก่อน' : 'วันที่') + 'คาบตารางกะใหม่เริ่ม';
  }

  /* ── วันโปร / คาบ ── */
  function RC() { return G.RosterCalc; }
  /** วันโปรของงานนี้ไหม → ป้าย ("12.12" · "วันโปร 25" · ชื่อวันโปรที่เพิ่มเอง) หรือ '' */
  function proLabel(data, s, set) {
    var x = (Array.isArray(data.extraPro) ? data.extraPro : []).filter(function (p) { return p && p.date === s; })[0];
    var d = pd(s), day = d.getDate(), m = d.getMonth() + 1;
    if (day === m && m >= 2) return m + '.' + m;
    if (x) return x.name || x.label || 'วันโปรเพิ่ม';
    if (set === 'all' && (RC() ? RC().isPro(s) : (day === 15 || day === 25 || day === 28))) return 'วันโปร ' + day;
    return '';
  }
  /** วันเริ่มคาบทั้งหมดตั้งแต่คาบแรกถึง to — คาบในตารางกะ แล้วคิดต่อทีละ 28 วันหลังคาบสุดท้าย */
  function periodStarts(data, to) {
    var sp = (Array.isArray(data.periods) ? data.periods : []).filter(function (p) { return p && isDate(p.start); })
      .slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    if (!sp.length) return [];
    var out = sp.map(function (p) { return { start: p.start, set: true }; }), last = sp[sp.length - 1];
    var end = last.end && isDate(last.end) ? last.end : addD(last.start, PER_DAYS - 1);
    for (var s = addD(end, 1); s <= to && out.length < 400; s = addD(s, PER_DAYS)) out.push({ start: s, set: false });
    return out;
  }
  /** คนเข้ากะวันนั้นทั้งหมด (พนักงาน + OS ประจำ + OS เสริม) — ไม่มีคาบ / ไม่ได้โหลด roster-calc = null */
  function headcount(data, s) {
    var R = RC(), SH = G.WmsShifts;
    if (!R || !SH || !R.perAt || !R.perAt(data, s)) return null;
    var n = 0;
    SH.at(data.shiftDefs, s).order.forEach(function (id) { var h = R.headcount(data, s, id); if (h) n += h.total; });
    return n;
  }

  /**
   * รอบของงาน t ที่กำหนดตกในช่วง [from, to] → [{key, due, anchor, label, hint}]
   * รอบที่กำหนดก่อน since ไม่เอา (งานครั้งเดียวขึ้นเสมอ)
   */
  function occ(data, t, from, to) {
    var out = [];
    if (t.rule === 'once') return t.date >= from && t.date <= to ? [{ key: t.date + '|' + t.id, due: t.date, anchor: t.date, label: '', hint: '' }] : out;
    if (from < t.since) from = t.since;
    if (from > to) return out;
    if (t.rule === 'month') {
      for (var ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = ymAdd(ym, 1)) {
        if (((ymDiff(t.start, ym) % t.every) + t.every) % t.every) continue;
        var due = ym + '-' + p2(Math.min(t.day, lastDay(+ym.slice(0, 4), +ym.slice(5, 7))));
        if (due >= from && due <= to) out.push({ key: ym + '|' + t.id, due: due, anchor: ym, label: '', hint: '' });
      }
    } else if (t.rule === 'days') {
      var k = Math.max(0, Math.ceil(diff(t.start, from) / t.every));
      for (var d = addD(t.start, k * t.every); d <= to; d = addD(d, t.every)) if (d >= from) out.push({ key: d + '|' + t.id, due: d, anchor: d, label: '', hint: '' });
    } else if (t.rule === 'pro') {
      for (var a = addD(from, t.before); a <= addD(to, t.before); a = addD(a, 1)) {
        var lb = proLabel(data, a, t.set);
        if (!lb) continue;
        var hc = headcount(data, a);
        out.push({ key: a + '|' + t.id, due: addD(a, -t.before), anchor: a, label: lb,
          hint: lb + ' (' + dText(a) + ')' + (hc ? ' · เข้ากะ ' + hc + ' คน' : '') });
      }
    } else {
      periodStarts(data, addD(to, t.before)).forEach(function (p) {
        var due = addD(p.start, -t.before);
        if (due < from || due > to) return;
        out.push({ key: p.start + '|' + t.id, due: due, anchor: p.start, label: 'คาบ ' + dText(p.start).replace(/^\S+ /, ''),
          hint: 'คาบใหม่เริ่ม ' + dText(p.start) + (p.set ? ' · ✓ มีในตารางกะแล้ว' : ' · ยังไม่ได้เพิ่มในตารางกะ'), unset: !p.set });
      });
    }
    return out;
  }

  function stateOf(due, today, warn, rec) {
    if (rec) return rec.skip ? 'skip' : 'done';
    var d = diff(today, due);
    return d < 0 ? 'late' : d === 0 ? 'today' : d <= warn ? 'soon' : 'later';
  }
  function recOf(data, key) {
    var r = asObj(data.headDone)[key];
    if (!r || typeof r !== 'object' || r.no) return null;
    var o = { by: typeof r.by === 'string' ? r.by : '', at: r.at || null, skip: !!r.skip };
    if (r.auto) o.auto = String(r.auto);
    if (r.po) o.po = str(r.po, 40);
    return o;
  }
  /** บันทึกดิบของรอบนั้น รวมที่ตอบว่ายังไม่เสร็จ (no) */
  function rawOf(data, key) { var r = asObj(data.headDone)[key]; return r && typeof r === 'object' ? r : null; }
  /** งานคาบที่มีคาบนั้นในตารางกะแล้ว = เสร็จเอง (ยกเว้นหัวหน้าบอกว่ายังไม่เสร็จ) */
  function periodRec(data, t, o) { return t.rule === 'period' && !o.unset && !rawOf(data, o.key) ? { by: '', at: null, skip: false, auto: 'period' } : null; }

  /** ทุกรอบของทุกงานที่ใช้อยู่ ที่กำหนดตกใน [from, to] เรียงตามกำหนด แล้วตามลำดับงาน · all = งานครั้งเดียวย้อนไม่จำกัด (ไม่มีรอบใหม่มาแทน หลุดแล้วหายเงียบ) */
  function scan(data, today, from, to, all) {
    data = asObj(data);
    var rows = [];
    list(data).forEach(function (t, i) {
      if (!t.on) return;
      occ(data, t, all && t.rule === 'once' ? '' : from, to).forEach(function (o) {
        var rec = recOf(data, o.key) || periodRec(data, t, o);
        o.task = t; o.order = i; o.rec = rec; o.days = diff(today, o.due);
        o.state = stateOf(o.due, today, t.warn, rec);
        rows.push(o);
      });
    });
    return rows.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : a.order - b.order; });
  }

  function ymd(now) { return fd(now || new Date()); }

  /**
   * ตารางของเดือน ym (ไม่ให้ = เดือนนี้)
   * เดือนนี้: + งานเดือนก่อน ๆ ที่เลยกำหนดแล้วยังไม่ติ๊ก (carry) · งานคาบที่ยังไม่มีคาบในตารางกะเลย = แถว nodata
   * @returns {{month, today, current, rows, counts:{late, today, soon, done, skip, later, total}}}
   */
  function build(data, now, ym) {
    data = asObj(data);
    var today = ymd(now), cur = today.slice(0, 7);
    ym = isMonth(ym) ? ym : cur;
    var mFrom = ym + '-01', mTo = ym + '-' + p2(lastDay(+ym.slice(0, 4), +ym.slice(5, 7))), current = ym === cur;
    var rows = scan(data, today, current ? addD(today, -LOOKBACK) : mFrom, mTo, current).filter(function (o) {
      if (o.due >= mFrom) return true;
      o.carry = true;
      return o.state === 'late';
    });
    if (current && !(Array.isArray(data.periods) && data.periods.length)) {
      list(data).forEach(function (t, i) {
        if (t.on && t.rule === 'period') rows.push({ task: t, order: i, key: '', due: '', nodata: true, state: 'nodata', rec: null, hint: 'ยังไม่มีคาบในตารางกะ — ตั้งคาบแรกก่อน', label: '' });
      });
    }
    var counts = { late: 0, today: 0, soon: 0, done: 0, skip: 0, later: 0, nodata: 0, total: rows.length };
    rows.forEach(function (o) { counts[o.state]++; });
    return { month: ym, today: today, current: current, rows: rows, counts: counts };
  }

  /** ที่ต้องรีบทำ (หน้าวันนี้ / เลขบนเมนู): เลยกำหนด · วันนี้ · ใกล้ถึง (เหลือ ≤ warn วัน ข้ามเดือนได้) */
  function pending(data, now) {
    var today = ymd(now);
    var rows = scan(data, today, addD(today, -LOOKBACK), addD(today, 62), true).filter(function (o) { return o.state === 'late' || o.state === 'today' || o.state === 'soon'; });
    return { rows: rows, late: rows.filter(function (o) { return o.state === 'late'; }).length,
      today: rows.filter(function (o) { return o.state === 'today'; }).length, soon: rows.filter(function (o) { return o.state === 'soon'; }).length };
  }
  /** รอบถัดไปที่ยังไม่ถึง (ไว้บอก "ถัดไป …" ตอนไม่มีงานรีบ) */
  function next(data, now) {
    var today = ymd(now);
    return scan(data, today, addD(today, 1), addD(today, 400)).filter(function (o) { return o.state === 'later'; })[0] || null;
  }

  /**
   * กำหนดที่ยังไม่ติ๊ก ส่งให้ตัวเตือนบนมือถือ (ตาราง team_task_due — TeamRemind.syncTasks): ที่เลยกำหนด ถึงอีก PLAN_AHEAD วัน
   * → [{key, due, title}] เรียงตามกำหนดแล้วตามลำดับในรายการ · ฐานเตือนรวมวันละครั้ง (เลยกำหนด / วันนี้ / พรุ่งนี้)
   */
  function plan(data, now) {
    var today = ymd(now);
    return scan(data, today, addD(today, -LOOKBACK), addD(today, PLAN_AHEAD)).filter(function (o) { return !o.rec; }).slice(0, PLAN_MAX)
      .map(function (o) { return { key: o.key, due: o.due, title: o.task.name + (o.label ? ' (' + o.label + ')' : '') }; });
  }

  /* ── ติ๊ก (แก้ data ตรง ๆ แล้วหน้าเก็บลงเครื่อง + ส่งขึ้นแอปทีม) ── */
  function mark(data, key, by, at, skip) {
    if (!key) return data;
    if (!data.headDone || typeof data.headDone !== 'object' || Array.isArray(data.headDone)) data.headDone = {};
    var r = { by: String(by || '').slice(0, 60), at: at || Date.now() };
    if (skip) r.skip = true;
    data.headDone[key] = r;
    return data;
  }
  function unmark(data, key) { if (data && data.headDone && typeof data.headDone === 'object') delete data.headDone[key]; return data; }
  /** ยังไม่เสร็จ — แอปห้ามติ๊กรอบนี้ให้อีก (หัวหน้าติ๊กเองได้ตามปกติ) */
  function deny(data, key, by, at) { mark(data, key, by, at); data.headDone[key].no = true; return data; }
  /**
   * ยกเลิกติ๊ก / ข้าม · รอบที่แอปติ๊กให้ (หรือจะติ๊กให้ทันทีเพราะหลักฐานยังอยู่) จดว่ายังไม่เสร็จแทนการลบ ไม่งั้นเด้งกลับมาเอง
   * @param {object} fuel  ของหน้าเติมน้ำมันที่โหลดอยู่ (ไม่มี = null)
   */
  function undo(data, key, by, at, fuel) {
    var r = rawOf(data, key), id = String(key).slice(String(key).indexOf('|') + 1), t = list(data).filter(function (x) { return x.id === id; })[0];
    var due = String(key).slice(0, 10), ym = due.slice(0, 7), set = false;
    if (t && t.rule === 'period') set = periodStarts(data, due).some(function (p) { return p.set && p.start === due; });
    else if (t && isSpot(t)) set = occ(data, t, ym + '-01', ym + '-31').some(function (o) { return o.key === key && spotOk(o.due, fuel); });
    return (r && r.auto) || set ? deny(data, key, by, at) : unmark(data, key);
  }

  /* ── ติ๊กให้เอง: เทียบสลิปเติมน้ำมัน ── */
  function isSpot(t) { return t.rule === 'month' && /เทียบสลิป/.test(t.name); }
  /** รอบเติมน้ำมันของกำหนดนี้ (ปิดใกล้กำหนดที่สุด) เทียบครบหรือยัง — ไม่ตรงสลิปนับเมื่อแก้เวลาแล้ว */
  function spotOk(due, fuel) {
    var F = G.TeamFuel;
    if (!F || !fuel || !Array.isArray(fuel.recs)) return false;
    var c = F.cycleOf(due, fuel.cfg), p = F.cycleStep(c, -1, fuel.cfg);
    if (diff(p.end, due) <= diff(due, c.end)) c = p;
    return F.countedIn(fuel.recs, c).filter(function (r) {
      var fl = Array.isArray(r.flags) ? r.flags : [];
      return r.spot === 'ok' || (r.spot === 'diff' && (fl.indexOf('edited') >= 0 || (fl.indexOf('boss') >= 0 && r.ed_at !== r.at)));
    }).length >= SPOT_N;
  }
  /** ติ๊กงานเทียบสลิปที่ครบแล้ว (แก้ data ตรง ๆ) → ชื่องานที่เพิ่งติ๊กให้ · เทียบก่อนกำหนดได้ล่วงหน้า 1 รอบ */
  function spotTicks(data, fuel, now) {
    var today = ymd(now), out = [];
    list(data).forEach(function (t) {
      if (!t.on || !isSpot(t)) return;
      occ(data, t, addD(today, -LOOKBACK), addD(today, 31)).forEach(function (o) {
        if (rawOf(data, o.key) || !spotOk(o.due, fuel)) return;
        mark(data, o.key, '', (now || new Date()).getTime());
        data.headDone[o.key].auto = 'spot';
        out.push(t.name);
      });
    });
    return out;
  }

  /* ── สั่งของ: เจอใบสั่งในคลังของใช้แล้วถาม ── */
  var KINDS = ['bag', 'box', 'gear'];
  /** ชนิดของที่งานนี้ต้องสั่ง — ไม่ใช่งานสั่งของในคลัง (เช่น สั่งข้าว) = [] */
  function buyKinds(t) {
    var n = t.name.replace(/ถุงมือ/g, 'อุปกรณ์'), out = [];
    if (t.rule === 'period' || !(/สั่ง|ซื้อ/.test(n) || t.link === 'store/#order')) return out;
    if (/ถุง|ซอง/.test(n)) out.push('bag');
    if (/กล่อง|box/i.test(n)) out.push('box');
    if (/อุปกรณ์|ของใช้|วัสดุ|เทป|ฟิล์ม|สติกเกอร์/.test(n)) out.push('gear');
    return out.length || t.link !== 'store/#order' ? out : KINDS.slice();
  }
  function itemKind(i) {
    var n = String(i.name || ''), s = String(i.cat || '') + ' ' + n;
    if (/ถุงมือ|เทป|tape|ฟิล์ม|film|bubble|สติกเกอร์|label|สายรัด/i.test(n)) return 'gear';
    return /ถุง|ซอง/.test(s) ? 'bag' : /กล่อง|บรรจุภัณฑ์|box/i.test(s) ? 'box' : 'gear';
  }
  /** รอบของงานสั่งของแถว ๆ วันนี้ (รวมที่ติ๊กแล้ว) + from = เริ่มนับใบสั่งวันไหน */
  function buyRounds(data, now) {
    var today = ymd(now);
    return scan(data, today, addD(today, -LOOKBACK), addD(today, PO_BEFORE), true).filter(function (o) {
      if (!buyKinds(o.task).length) return false;
      var t = o.task;
      o.from = t.rule === 'once' ? t.since : addD(o.due, -(t.rule === 'days' ? Math.min(PO_BEFORE, t.every - 1) : PO_BEFORE));
      if (o.from < t.since) o.from = t.since;
      return o.from <= today;
    });
  }
  /** ต้องอ่านใบสั่งตั้งแต่วันไหน ('' = ไม่มีงานสั่งของที่ค้าง ไม่ต้องอ่าน) */
  function buyFrom(data, now) {
    return buyRounds(asObj(data), now).filter(function (o) { return !o.rec; }).map(function (o) { return o.from; }).sort()[0] || '';
  }
  /**
   * ใบสั่งที่น่าจะเป็นของงานที่ยังไม่ติ๊ก → {key: [{id, no, day, text}]} ใบใหม่ก่อน
   * ใบหนึ่งเป็นของรอบเดียวในงานเดียวกัน (รอบล่าสุดที่เริ่มนับแล้ว) · ใบที่ยกเลิก / เคยตอบว่าไม่ใช่ ไม่เอา
   * @param {{items, po}} store  จาก StoreDB.load
   */
  function poHints(data, store, now) {
    data = asObj(data);
    var out = {}, item = {}, today = ymd(now), rounds = buyRounds(data, now);
    (store && Array.isArray(store.items) ? store.items : []).forEach(function (i) { item[i.id] = i; });
    (store && Array.isArray(store.po) ? store.po : []).forEach(function (p) {
      if (!p || p.status === 'cancel' || !isDate(p.day) || p.day > today) return;
      var mine = {};
      rounds.forEach(function (o) { if (o.from <= p.day && (!mine[o.task.id] || mine[o.task.id].from <= o.from)) mine[o.task.id] = o; });
      Object.keys(mine).forEach(function (id) {
        var o = mine[id], k = buyKinds(o.task), raw = rawOf(data, o.key), no = raw && Array.isArray(raw.nopo) ? raw.nopo : [];
        if (o.rec || no.indexOf(p.id) >= 0) return;
        var L = (Array.isArray(p.lines) ? p.lines : []).filter(function (x) { return item[x.item] && k.indexOf(itemKind(item[x.item])) >= 0; });
        if (!L.length) return;
        (out[o.key] = out[o.key] || []).push({ id: p.id, no: str(p.no, 40), day: p.day,
          text: L.slice(0, 2).map(function (x) { return item[x.item].name + ' ×' + Number(x.qty || 0).toLocaleString('th-TH'); }).join(' · ') + (L.length > 2 ? ' · อีก ' + (L.length - 2) + ' อย่าง' : '') });
      });
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : b.id - a.id; }); });
    return out;
  }
  /** ใช่ — ติ๊กชื่อหัวหน้า พร้อมเลขใบสั่ง */
  function markPo(data, key, po, by, at) { mark(data, key, by, at); if (po && po.no) data.headDone[key].po = str(po.no, 40); return data; }
  /** ไม่ใช่ — งานยังค้าง ใบนี้ไม่ถามอีก (ใบใหม่ยังถาม) */
  function denyPo(data, key, id, by, at) {
    var r = rawOf(data, key), old = r && r.no && Array.isArray(r.nopo) ? r.nopo : [];
    deny(data, key, by, at);
    data.headDone[key].nopo = old.concat(old.indexOf(id) < 0 ? [id] : []);
    return data;
  }

  /** งานใหม่ในหน้าแก้รายการ — เริ่มนับวันนี้ (รอบที่กำหนดก่อนวันนี้ไม่ขึ้นเป็นเลยกำหนด) */
  function blank(now, i) {
    var today = ymd(now);
    return norm({ id: 'u' + (now || new Date()).getTime().toString(36) + (i || ''), icon: '📌', name: 'งานใหม่', rule: 'month', day: +today.slice(8, 10), since: today });
  }

  /* ── งานครั้งเดียว ── */
  function findOnce(L, id) { return L.filter(function (t) { return t.id === id && t.rule === 'once'; })[0] || null; }
  /** เพิ่มงานครั้งเดียว → key ของงาน ('' = ชื่อว่าง / วันไม่ถูก ไม่เพิ่ม) · ที่ติ๊กแล้วเกิน ONCE_KEEP วันเอาออกจากรายการไปด้วย */
  function addOnce(data, name, date, now) {
    var nm = str(name, 80), today = ymd(now);
    if (!nm || !realDate(date)) return '';
    var L = list(data).filter(function (t) { return !(t.rule === 'once' && diff(t.date, today) > ONCE_KEEP && recOf(data, t.date + '|' + t.id)); });
    var t = norm({ id: 'o' + (now || new Date()).getTime().toString(36), icon: '📌', name: nm, rule: 'once', date: date, since: today });
    while (L.some(function (x) { return x.id === t.id; })) t.id += 'x';
    L.push(t);
    data.headTasks = L;
    return t.date + '|' + t.id;
  }
  /** แก้ชื่อ / เลื่อนวัน → key ใหม่ ('' = ไม่แก้) */
  function setOnce(data, id, name, date) {
    var nm = str(name, 80), L = list(data), t = findOnce(L, id);
    if (!t || !nm || !realDate(date)) return '';
    t.name = nm; t.date = date;
    data.headTasks = L;
    return t.date + '|' + t.id;
  }
  function delOnce(data, id) {
    var L = list(data);
    if (!findOnce(L, id)) return false;
    data.headTasks = L.filter(function (t) { return t.id !== id; });
    return true;
  }

  /* ── ลงปฏิทิน (.ics) — นำเข้า Google Calendar / ปฏิทินมือถือ ได้แจ้งเตือนจริง ── */
  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  /** บรรทัดยาวเกิน 75 ไบต์ตัดขึ้นบรรทัดใหม่ขึ้นต้นด้วยช่องว่าง (ภาษาไทย 3 ไบต์ต่อตัว ไม่ตัดกลางตัวอักษร) */
  function fold(line) {
    var out = [], cur = '', n = 0;
    for (var i = 0; i < line.length; i++) {
      var c = line[i], code = line.charCodeAt(i), b = code < 0x80 ? 1 : code < 0x800 ? 2 : (code >= 0xD800 && code <= 0xDBFF) ? 4 : 3;
      if (b === 4) { c += line[++i]; }
      if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
      cur += c; n += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function icsDate(s, hm) { return s.replace(/-/g, '') + 'T' + hm + '00'; }
  function stamp(now) { var d = now || new Date(); return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + p2(d.getUTCSeconds()) + 'Z'; }

  /**
   * ไฟล์ปฏิทินของงานที่ใช้อยู่ — นัด 09:00–09:15 เตือนก่อน 1 วัน + ตอนถึงเวลา
   * งานรายเดือน / ทุก N วัน = นัดซ้ำไม่มีวันจบ · วันโปร / คาบที่ยังไม่ได้ตั้ง = นัดทีละรอบล่วงหน้า 1 ปี (ปีหน้ากดลงใหม่) · งานครั้งเดียวที่ยังไม่ติ๊ก = นัดเดียว
   * UID คงที่ต่อรอบ — นำเข้าซ้ำ ปฏิทินอัปเดตนัดเดิม ไม่เบิ้ล
   * @param {string} url  ลิงก์แท็บงานหัวหน้าในแอปทีม (ใส่ในรายละเอียดนัด)
   */
  function ics(data, now, url) {
    data = asObj(data);
    now = now || new Date();
    var today = ymd(now), L = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Outbound Team//Head tasks//TH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:งานหัวหน้า Outbound', 'X-WR-TIMEZONE:Asia/Bangkok',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Bangkok', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0700', 'TZOFFSETTO:+0700', 'TZNAME:+07', 'END:STANDARD', 'END:VTIMEZONE',
    ], n = 0;
    function ev(t, uid, due, title, rrule) {
      var desc = (t.how ? t.how + '\n' : '') + 'กำหนด: ' + ruleText(t) + (url ? '\nทำแล้วติ๊กในแอปทีม: ' + url : '');
      L.push('BEGIN:VEVENT', 'UID:' + uid + '@outbound-team', 'DTSTAMP:' + stamp(now),
        'DTSTART;TZID=Asia/Bangkok:' + icsDate(due, '0900'), 'DTEND;TZID=Asia/Bangkok:' + icsDate(due, '0915'));
      if (rrule) L.push('RRULE:' + rrule);
      L.push('SUMMARY:' + icsText(title), 'DESCRIPTION:' + icsText(desc), 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(title), 'TRIGGER:-P1D', 'END:VALARM',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(title), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
      n++;
    }
    function uidOf(s) { return String(s).replace(/[^A-Za-z0-9-]/g, '-'); }
    list(data).forEach(function (t) {
      if (!t.on) return;
      var title = (t.icon ? t.icon + ' ' : '') + t.name;
      if (t.rule === 'month' || t.rule === 'days') {
        var first = occ(data, t, today, addD(today, 400))[0];
        if (!first) return;
        var rr = t.rule === 'days' ? 'FREQ=DAILY;INTERVAL=' + t.every
          : 'FREQ=MONTHLY;INTERVAL=' + t.every + ';' + (t.day <= 28 ? 'BYMONTHDAY=' + t.day
            : 'BYMONTHDAY=' + [28, 29, 30, 31].filter(function (x) { return x <= t.day; }).join(',') + ';BYSETPOS=-1');
        ev(t, uidOf(t.id), first.due, title, rr);
      } else {
        var one = t.rule === 'once';   // UID ไม่มีวันที่ — เลื่อนวันแล้วลงใหม่ นัดเดิมย้ายตาม
        occ(data, t, today, addD(today, 365)).forEach(function (o) {
          if (!(one ? recOf(data, o.key) : periodRec(data, t, o))) ev(t, uidOf(one ? t.id : t.id + '-' + o.anchor), o.due, title + (o.label ? ' · ' + o.label : ''));
        });
      }
    });
    L.push('END:VCALENDAR');
    return { text: L.map(fold).join('\r\n') + '\r\n', events: n };
  }

  G.TeamTasks = {
    DEFAULTS: DEFAULTS, LINKS: LINKS, RULES: RULES, EVERY_M: EVERY_M, SINCE: SINCE, WARN: WARN, LOOKBACK: LOOKBACK,
    norm: norm, list: list, custom: custom, ruleText: ruleText, okLink: okLink, occ: occ, scan: scan,
    build: build, pending: pending, next: next, plan: plan, mark: mark, unmark: unmark, blank: blank, ics: ics,
    undo: undo, spotTicks: spotTicks, buyFrom: buyFrom, poHints: poHints, markPo: markPo, denyPo: denyPo, buyKinds: buyKinds, itemKind: itemKind,
    regular: regular, addOnce: addOnce, setOnce: setOnce, delOnce: delOnce,
    proLabel: proLabel, periodStarts: periodStarts, dText: dText, monthText: monthText, ymAdd: ymAdd, addD: addD, diff: diff,
  };
})(typeof window !== 'undefined' ? window : globalThis);
