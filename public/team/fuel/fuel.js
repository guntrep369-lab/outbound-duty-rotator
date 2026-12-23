/**
 * @file fuel.js — ตัวคิดของหน้าเติมน้ำมัน (ไม่มีข้อมูลของตัวเอง ไม่บันทึกอะไร)
 *
 * รอบเบิก: ปิดรอบวันที่ cfg.end_day (ค่าเริ่ม 20) → รอบ 21 ธ.ค. – 20 ม.ค. มีรหัส "2027-01" (ปี ค.ศ.-เดือนที่ปิดรอบ)
 * ส่ง HR: วันที่ cfg.due_day ของเดือนที่ปิดรอบ (ถ้าวันส่ง ≤ วันปิดรอบ = เดือนถัดไป) ก่อน cfg.due_at
 *         ตรงเสาร์ / อาทิตย์ / วันหยุดในตารางกะ → เลื่อนไปวันทำการถัดไป (due_shift 'next') หรือก่อนหน้า ('prev')
 * ใครต้องไปวันนี้: กะที่ไปเติม = กะที่เข้างานเร็วสุดของวันนั้น (WmsShifts order[0])
 *   ประจำ  เห็นการ์ดใหญ่วันที่ตัวเองเข้ากะนั้น ไม่ลา ไม่ใช่วันหยุด
 *   สำรอง  เห็นการ์ดเล็กเฉพาะวันที่คนประจำในกะนั้นไม่มาสักคน และตัวเองเข้ากะนั้น
 *   ไม่มีใครเลย → กล่องหัวหน้าขึ้นแดง · ระบบแค่ซ่อน / โชว์การ์ด ไม่ห้ามกด (ฐานข้อมูลไม่ดูตารางกะ)
 * เวลา: ใช้เวลาไทย (UTC+7 ไม่มีเวลาออมแสง) ไม่ขึ้นกับเขตเวลาของเครื่อง
 *
 * ต้องโหลด wms-shifts.js roster-people.js roster-calc.js ก่อน (เฉพาะ duty / dayGroup) · เปิดเป็น window.TeamFuel
 */
(function (G) {
  'use strict';

  var TD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var BKK = 7 * 3600000;
  /* ป้ายของรายการ — tone ใช้สีป้ายแบบเดียวกับหน้าอื่น (bad แดง · warn ส้ม · info น้ำเงิน · mute เทา)
     need = หัวหน้าต้องดู (ตรงกับ fuel_review_of ใน SQL: ทุกป้ายยกเว้น edited / boss) */
  var FLAG = {
    late_arr: { t: 'ถึงปั๊มเกินเวลา', short: 'เกินเวลา', tone: 'bad', need: true },
    late_ret: { t: 'กลับคลังเกินเวลา', short: 'กลับช้า', tone: 'bad', need: true },
    out_st: { t: 'นอกพื้นที่ปั๊ม', short: 'นอกพื้นที่', tone: 'warn', need: true },
    out_wh: { t: 'นอกพื้นที่คลัง', short: 'นอกพื้นที่', tone: 'warn', need: true },
    nogps_st: { t: 'ไม่มีตำแหน่งที่ปั๊ม', short: 'ไม่มีตำแหน่ง', tone: 'warn', need: true },
    nogps_wh: { t: 'ไม่มีตำแหน่งที่คลัง', short: 'ไม่มีตำแหน่ง', tone: 'warn', need: true },
    holiday: { t: 'วันหยุด', short: 'วันหยุด', tone: 'info', need: true },
    edited: { t: 'หัวหน้าแก้', short: 'หัวหน้าแก้', tone: 'mute', need: false },
    boss: { t: 'หัวหน้าบันทึกแทน', short: 'บันทึกแทน', tone: 'mute', need: false },
  };
  var KIND = { main: 'ประจำ', spare: 'สำรอง' };
  var WHY = ['รถติด', 'รอคิวเติม', 'รถเสีย', 'หัวหน้าสั่งงานก่อน'];          // ชิปเหตุผลเกินเวลา (น้อง)
  var FIX = ['เทียบสลิปแล้ว', 'น้องลืมกด', 'มือถือเสีย', 'GPS คลาด'];        // ชิปเหตุผลแก้รายการ (หัวหน้า)

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function asObj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  /** 'YYYY-MM-DD' ↔ เลขวัน (นับจาก 1970 แบบ UTC — ไม่มีเขตเวลามาเกี่ยว) */
  function dn(s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; }
  function ds(n) { var d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function addDays(s, n) { return ds(dn(s) + n); }
  function dow(s) { return new Date(dn(s) * 86400000).getUTCDay(); }
  function ymd(y, m, d) { return ds(Date.UTC(y, m - 1, d) / 86400000); }
  function okDay(s) { return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && ds(dn(s)) === s; }

  /** วัน / เวลาไทยตอนนี้ */
  function today(now) { return new Date((now ? +now : Date.now()) + BKK).toISOString().slice(0, 10); }
  function hmNow(now) { return new Date((now ? +now : Date.now()) + BKK).toISOString().slice(11, 16); }
  /** 'YYYY-MM-DD' + 'HH:MM' เวลาไทย → เลขเวลา (ms) */
  function at(day, hm) { return dn(day) * 86400000 + mins(hm) * 60000 - BKK; }
  function mins(hm) { var p = String(hm || '0:0').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }

  /** "ศ. 15 ม.ค." · year=true → "ศ. 15 ม.ค. 2570" */
  function dayText(s, year) {
    var p = s.split('-');
    return TD[dow(s)] + ' ' + (+p[2]) + ' ' + MON[+p[1] - 1] + (year ? ' ' + (+p[0] + 543) : '');
  }
  /** "15 ม.ค." / "15 ม.ค. 70" */
  function dm(s, yy) { var p = s.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1] + (yy ? ' ' + String(+p[0] + 543).slice(2) : ''); }
  /** "15/01/70" (เอกสาร) */
  function dmy(s) { var p = s.split('-'); return p[2] + '/' + p[1] + '/' + String(+p[0] + 543).slice(2); }
  /** 06:05 → 6:05 (ช่องเล็กในตารางทีม) */
  function hmShort(hm) { return String(hm || '').replace(/^0(\d)/, '$1'); }

  /* ── รอบเบิก ── */
  function endDayOf(cfg) { var n = +asObj(cfg).end_day; return n >= 1 && n <= 28 ? n : 20; }
  function make(y, m, end) {
    var e = ymd(y, m, end), s = addDays(m === 1 ? ymd(y - 1, 12, end) : ymd(y, m - 1, end), 1);
    return { id: y + '-' + p2(m), start: s, end: e, label: label(s, e) };
  }
  /** "21 ธ.ค. 69 – 20 ม.ค. 70" · ปีเดียวกัน "21 ต.ค. – 20 พ.ย. 69" */
  function label(s, e) { return s.slice(0, 4) === e.slice(0, 4) ? dm(s) + ' – ' + dm(e, true) : dm(s, true) + ' – ' + dm(e, true); }
  /** รอบที่วัน day อยู่ */
  function cycleOf(day, cfg) {
    var end = endDayOf(cfg), p = day.split('-'), y = +p[0], m = +p[1];
    if (+p[2] > end) { m++; if (m > 12) { m = 1; y++; } }
    return make(y, m, end);
  }
  /** รอบจากรหัส "2027-01" · ผิดรูป = null */
  function cycleById(id, cfg) {
    var m = /^(\d{4})-(\d\d)$/.exec(String(id || ''));
    return m && +m[2] >= 1 && +m[2] <= 12 ? make(+m[1], +m[2], endDayOf(cfg)) : null;
  }
  /** รอบก่อนหน้า / ถัดไป */
  function cycleStep(c, n, cfg) { return cycleOf(addDays(n < 0 ? c.start : c.end, n < 0 ? -1 : 1), cfg); }
  /** รายการรอบ ตั้งแต่รอบของ day ย้อนหลัง n รอบ (ใหม่ก่อน) */
  function cycleList(day, n, cfg) {
    var out = [], c = cycleOf(day, cfg);
    for (var i = 0; i < n; i++) { out.push(c); c = cycleStep(c, -1, cfg); }
    return out;
  }
  function inCycle(day, c) { return day >= c.start && day <= c.end; }
  /** ทุกวันในรอบ */
  function cycleDays(c) { var out = []; for (var d = c.start; d <= c.end; d = addDays(d, 1)) out.push(d); return out; }

  /* ── วันส่ง HR ── */
  function holSet(hols) { var o = {}; arr(hols).forEach(function (h) { if (h && okDay(h.date)) o[h.date] = h.name || 'วันหยุด'; }); return o; }
  /** วันทำการของ HR: จันทร์–ศุกร์ ที่ไม่ใช่วันหยุดในตารางกะ */
  function workday(day, hs) { var w = dow(day); return w !== 0 && w !== 6 && !hs[day]; }
  /**
   * วันส่ง HR ของรอบ c → {nominal, day, shifted, time, ms}
   * nominal = วันส่งตามปกติ · day = วันส่งจริง · ms = เส้นตาย (เวลาไทย time ของวัน day)
   */
  function dueOf(c, cfg, hols) {
    cfg = asObj(cfg);
    var dd = +cfg.due_day >= 1 && +cfg.due_day <= 28 ? +cfg.due_day : 22, p = c.end.split('-'), y = +p[0], m = +p[1];
    if (dd <= endDayOf(cfg)) { m++; if (m > 12) { m = 1; y++; } }
    var nominal = ymd(y, m, dd), step = cfg.due_shift === 'prev' ? -1 : 1, hs = holSet(hols), day = nominal;
    for (var i = 0; !workday(day, hs) && i < 31; i++) day = addDays(day, step);
    var time = /^\d\d:\d\d$/.test(cfg.due_at) ? cfg.due_at : '12:00';
    return { nominal: nominal, day: day, shifted: day !== nominal, time: time, ms: at(day, time) };
  }
  /** นับถอยหลังถึง ms → {late, d, h, m, text} · text เช่น "7 วัน 3 ชม." "5 ชม. 20 นาที" "เลยกำหนด 2 ชม." */
  function left(ms, now) {
    var diff = ms - (now ? +now : Date.now()), late = diff < 0, t = Math.floor(Math.abs(diff) / 60000);
    var d = Math.floor(t / 1440), h = Math.floor((t % 1440) / 60), m = t % 60;
    var text = d ? d + ' วัน' + (h ? ' ' + h + ' ชม.' : '') : h ? h + ' ชม.' + (m ? ' ' + m + ' นาที' : '') : m + ' นาที';
    return { late: late, d: d, h: h, m: m, text: late ? 'เลยกำหนด ' + text : text };
  }

  /* ── รายการ ── */
  function flagsOf(r) { return arr(r && r.flags); }
  function has(r, f) { return flagsOf(r).indexOf(f) >= 0; }
  function isLate(r) { return has(r, 'late_arr') || has(r, 'late_ret'); }
  /** ป้ายของรายการ (เรียงตาม FLAG) → [{code, t, short, tone}] */
  function flagList(r) {
    var f = flagsOf(r);
    return Object.keys(FLAG).filter(function (k) { return f.indexOf(k) >= 0; })
      .map(function (k) { return { code: k, t: FLAG[k].t, short: FLAG[k].short, tone: FLAG[k].tone }; });
  }
  /** สีช่องในตารางทีม / จุดในหน้าน้อง: nc ไม่นับ · wait รอตรวจ · boss หัวหน้าแก้ / บันทึกแทน · late เกินเวลา · go ปกติ */
  function tone(r) {
    if (r.counted === false) return 'nc';
    if (r.review === 'wait') return 'wait';
    if (has(r, 'edited') || has(r, 'boss')) return 'boss';
    return isLate(r) ? 'late' : 'go';
  }
  /** คำสั้นของสถานะรายการ (หน้าน้อง) */
  function toneText(r) {
    var t = tone(r);
    return t === 'nc' ? 'ไม่นับ' : t === 'wait' ? 'รอหัวหน้าตรวจ' : t === 'boss' ? 'หัวหน้าแก้' : t === 'late' ? 'เกินเวลา' : 'ปกติ';
  }
  /** รายการที่นับวัน ในรอบ c (เรียงวัน แล้วชื่อ) */
  function countedIn(recs, c) {
    return arr(recs).filter(function (r) { return r && r.counted !== false && inCycle(r.day, c); })
      .sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.emp < b.emp ? -1 : a.emp > b.emp ? 1 : 0; });
  }
  /**
   * ยอดของรอบ c → {total, nc, wait, by: {emp: n}, list: [{emp, kind, active, n}]}
   * list = คนในรายชื่อตามลำดับ แล้วคนที่มีรายการแต่ไม่อยู่ในรายชื่อแล้ว
   */
  function tally(recs, people, c) {
    var by = {}, nc = 0, wait = 0, total = 0;
    arr(recs).forEach(function (r) {
      if (!r || !inCycle(r.day, c)) return;
      if (r.review === 'wait') wait++;
      if (r.counted === false) { nc++; return; }
      total++; by[r.emp] = (by[r.emp] || 0) + 1;
    });
    var seen = {}, list = arr(people).map(function (p) { seen[p.emp] = 1; return { emp: p.emp, kind: p.kind, active: p.active !== false, n: by[p.emp] || 0 }; });
    Object.keys(by).sort().forEach(function (e) { if (!seen[e]) list.push({ emp: e, kind: '', active: false, n: by[e] }); });
    return { total: total, nc: nc, wait: wait, by: by, list: list };
  }
  /** เงินของ n วัน (rate ว่าง = null) */
  function money(n, rate) { var r = Number(rate); return rate === null || rate === undefined || rate === '' || !(r >= 0) ? null : Math.round(n * r * 100) / 100; }
  function baht(v) { return v === null ? '' : Number(v).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }

  /**
   * หมายเหตุของแถวในเอกสาร — เกินเวลา + เหตุผล · ไปแทนใคร · หัวหน้าแก้จากค่าเดิม (ถ้ามีประวัติ)
   * log = ประวัติของรายการนี้ (fuel_log_list) ไม่ส่ง = ไม่รู้ค่าเดิม เขียนแค่ "หัวหน้าแก้"
   * cfg ใช้ late_at / back_at · nick(emp) = ชื่อที่ใช้เรียก
   * คืน {arr, ret, star, note} — star = ช่องเวลาที่หัวหน้าแก้ / บันทึกแทน (ติด * แดง)
   */
  function docNote(r, cfg, log, nick) {
    cfg = asObj(cfg); nick = nick || function (e) { return e; };
    var notes = [], star = { arr: false, ret: false }, la = cfg.late_at || '08:00', lb = cfg.back_at || '10:00';
    // เกินเวลา: ปกติตามป้ายตอนกด · หัวหน้าแก้เวลาแล้ว = ดูจากเวลาที่แก้ (แก้ตามสลิปเป็น 07:52 จะไม่ขึ้น "ถึงหลัง 08:00" ค้าง)
    var ed = has(r, 'edited') || has(r, 'boss');
    var lateA = ed ? !!r.arr_at && r.arr_at > la : has(r, 'late_arr'), lateR = ed ? !!r.ret_at && r.ret_at > lb : has(r, 'late_ret');
    if (lateA) notes.push('ถึงปั๊มหลัง ' + la + (r.arr_why && has(r, 'late_arr') ? ': ' + r.arr_why : ''));
    if (lateR) notes.push('กลับคลังหลัง ' + lb + (r.ret_why && has(r, 'late_ret') ? ': ' + r.ret_why : ''));
    if (r.sub) notes.push('ไปแทน' + nick(r.sub));
    if (has(r, 'boss')) { star.arr = star.ret = true; notes.push('* หัวหน้าบันทึกแทน'); }
    else if (has(r, 'edited')) {
      var L = arr(log).filter(function (l) { return l && l.act === 'edit' && l.day === r.day && l.emp === r.emp && (l.field === 'arr' || l.field === 'ret'); })
        .sort(function (a, b) { return (+a.id || 0) - (+b.id || 0); });   // ประวัติมาใหม่สุดก่อน → เรียงเก่าไปใหม่
      if (L.length) {
        // ถึงปั๊มก่อนกลับคลัง · ช่องเดียวแก้หลายครั้ง = เอาเวลาแรกสุด (ก่อนแก้ครั้งแรก) · ช่องว่างเดิม = "หัวหน้าใส่"
        var first = {};
        L.forEach(function (l) { if (!first[l.field]) first[l.field] = l; else if (l.why) first[l.field] = { field: l.field, old: first[l.field].old, why: l.why }; });
        ['arr', 'ret'].forEach(function (k) {
          var l = first[k]; if (!l) return;
          var what = k === 'arr' ? 'เวลาถึงปั๊ม' : 'เวลากลับคลัง';
          star[k] = true;
          notes.push('* หัวหน้า' + (l.old ? 'แก้' + what + 'จาก ' + l.old : 'ใส่' + what) + (l.why ? ': ' + l.why : ''));
        });
      } else { star.arr = true; notes.push('* หัวหน้าแก้'); }
    }
    return { arr: r.arr_at || '', ret: r.ret_at || '', star: star, note: notes.join(' · ') };
  }

  /* ── สุ่มเทียบสลิป ── */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  /**
   * วันที่ให้เทียบสลิปในรอบ c — สุ่มแบบคงที่ (รอบเดิมได้วันเดิมทุกเครื่องทุกครั้ง) จากรายการที่นับวัน
   * ที่เทียบไปแล้ว (spot) อยู่ในรายการเสมอ แล้วเติมจากที่ยังไม่เทียบจนครบ n · เรียงตามวัน
   */
  function spotPick(recs, c, n) {
    n = n || 3;
    var L = countedIn(recs, c), done = L.filter(function (r) { return r.spot; });
    var rest = L.filter(function (r) { return !r.spot; })
      .sort(function (a, b) { return hash(c.id + a.day + a.emp) - hash(c.id + b.day + b.emp) || (a.day < b.day ? -1 : 1); });
    return done.concat(rest.slice(0, Math.max(0, n - done.length)))
      .sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.emp < b.emp ? -1 : 1; });
  }

  /* ── ใครต้องไปวันนี้ (อ่านตารางกะ) ── */
  function rosterP(data, emp) {
    var e = arr(data.employees).filter(function (x) { return x && x.name === emp; })[0];
    if (e) return { p: e, os: false };
    var o = arr(data.outsource).filter(function (x) { return x && x.name === emp; })[0];
    return o ? { p: o, os: true } : null;
  }
  /** ชื่อที่ใช้เรียก — ชื่อเล่นในตารางกะ ไม่มีก็ชื่อต้นไม่มีคำนำหน้า */
  function nick(data, emp) {
    var f = rosterP(asObj(data), emp), p = f ? f.p : { name: emp };
    if (p.nick) return p.nick;
    var n = String(p.name || emp || '').replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/, '').trim();
    return n.split(/\s+/)[0] || String(emp || '');
  }
  /** กะที่ไปเติมของวัน day → {id, name, start, end} · ยังไม่ตั้งคาบ = กะแรกของค่าตั้งกะ */
  function fuelShift(data, day) {
    var SH = G.WmsShifts, RC = G.RosterCalc, pa = RC.perAt(data, day), def = pa ? pa.def : SH.at(data.shiftDefs, day);
    var id = def.order[0], s = def.shifts[id];
    return { id: id, name: s.name, start: s.start, end: s.end };
  }
  /**
   * คน emp วัน day อยู่ตรงไหน เทียบกับกะที่ไปเติม
   *   state: work (เข้ากะที่ไปเติม) · leave (ลา / ขาด) · off (วันหยุด) · other (อยู่อีกกะ) · gone (ไม่มีในตารางกะ) · none (ยังไม่ตั้งคาบ)
   *   label: คำบอก เช่น "ลาป่วย" "วันหยุด" "คาบนี้อยู่กะบ่าย" · group: กลุ่มของคนนี้วันนั้น
   */
  function where(data, emp, day, sh) {
    var RC = G.RosterCalc, f = rosterP(data, emp);
    if (!f) return { state: 'gone', label: 'ไม่พบชื่อในตารางกะ', group: '' };
    var pa = RC.perAt(data, day);
    if (!pa) return { state: 'none', label: 'ยังไม่ได้ตั้งคาบในตารางกะ', group: '' };
    sh = sh || fuelShift(data, day);
    var g = RC.groupOf(pa.p, sh.id), c = RC.cell(data, f.p, day, sh.id, pa.endS, pa.def, g, f.os);
    if (c.out) {
      var o = pa.def.shifts[RC.shiftOf(pa.p, c.group)];
      return { state: 'other', label: 'คาบนี้อยู่' + (o ? o.name : 'อีกกะ'), group: c.group };
    }
    if (c.work) return { state: 'work', label: sh.name, group: g };
    if (c.leave) return { state: 'leave', label: c.text, group: g };
    return { state: 'off', label: RC.isHol(data.holidays, day) ? (RC.holName(data.holidays, day) || 'วันหยุด') : 'วันหยุด', group: g };
  }
  /**
   * วันนี้ใครต้องไปเติม
   * data = ตารางกะ (wms:team:roster) · people = fuel_people · day = 'YYYY-MM-DD'
   * → {day, shift, list:[{emp, nick, kind, state, label, group}], mains, spares (เข้ากะ), goes (คนที่ควรไป), nobody, absent (ประจำในกะนั้นที่ไม่มา)}
   */
  function duty(data, people, day) {
    data = asObj(data);
    var sh = fuelShift(data, day);
    var list = arr(people).filter(function (p) { return p && p.active !== false; }).map(function (p) {
      var w = where(data, p.emp, day, sh);
      return { emp: p.emp, nick: nick(data, p.emp), kind: p.kind, state: w.state, label: w.label, group: w.group };
    });
    var mains = list.filter(function (x) { return x.kind === 'main' && x.state === 'work'; });
    var spares = list.filter(function (x) { return x.kind === 'spare' && x.state === 'work'; });
    var absent = list.filter(function (x) { return x.kind === 'main' && (x.state === 'leave' || x.state === 'off'); });
    var goes = mains.length ? mains : spares;
    return { day: day, shift: sh, list: list, mains: mains, spares: spares, goes: goes, absent: absent, nobody: !goes.length };
  }
  /**
   * การ์ดในหน้าวันนี้ของ emp
   *   big   = ประจำที่เข้ากะไปเติม
   *   small = สำรองที่เข้ากะไปเติม วันที่ประจำไม่มาสักคน · sub = ประจำที่ไปแทน (คนแรกที่ลา / หยุด ในกะนั้น)
   *   none  = อยู่ในรายชื่อแต่วันนี้ไม่ใช่เวร (กดได้จากเมนู → เติมน้ำมัน) · out = ไม่อยู่ในรายชื่อ
   * → {card, me, sub, why}
   */
  function cardFor(D, emp) {
    var me = D.list.filter(function (x) { return x.emp === emp; })[0];
    if (!me) return { card: 'out', me: null, sub: null, why: '' };
    if (me.kind === 'main' && me.state === 'work') return { card: 'big', me: me, sub: null, why: '' };
    if (me.kind === 'spare' && me.state === 'work' && !D.mains.length) {
      var a = D.absent[0] || null;
      return { card: 'small', me: me, sub: a, why: a ? a.label : '' };
    }
    return { card: 'none', me: me, sub: null, why: me.label };
  }
  /** คนประจำที่สำรองเลือกไปแทนได้ — เรียง: คนที่ลา / หยุดวันนี้ในกะที่ไปเติมก่อน แล้วคนอื่น */
  function subChoices(D, people) {
    var first = D.absent.map(function (x) { return x.emp; });
    var mains = arr(people).filter(function (p) { return p && p.kind === 'main' && p.active !== false; });
    return mains.slice().sort(function (a, b) { return (first.indexOf(a.emp) < 0) - (first.indexOf(b.emp) < 0); })
      .map(function (p) { var x = D.list.filter(function (y) { return y.emp === p.emp; })[0]; return { emp: p.emp, nick: x ? x.nick : p.emp, label: x ? x.label : '' }; });
  }
  /** คน emp อยู่กะที่ไปเติมวัน day ไหม (ไม่ดูลา / หยุด) — ใช้ทำช่องจาง "อยู่อีกกะ" */
  function onFuelShift(data, emp, day) { var w = where(asObj(data), emp, day); return w.state !== 'other' && w.state !== 'gone'; }
  /** แถบคาบในตารางทีม: [{start, end, group, shift}] ของวันในรอบ (ช่วงที่กะไปเติมเป็นกลุ่มเดียวกันติดกัน) */
  function bands(data, days) {
    data = asObj(data);
    var RC = G.RosterCalc, out = [];
    days.forEach(function (d) {
      var pa = RC.perAt(data, d), sh = fuelShift(data, d), g = pa ? RC.groupOf(pa.p, sh.id) : '', last = out[out.length - 1];
      if (last && last.group === g && last.shift === sh.name && last.p === (pa ? pa.p.start : '')) { last.end = d; last.n++; }
      else out.push({ start: d, end: d, n: 1, group: g, shift: sh.name, p: pa ? pa.p.start : '' });
    });
    return out;
  }

  /* ── ยกข้อมูลจากชีตเดิม (CSV แท็บ CheckIns ของแอปเติมน้ำมันรุ่นแรก) ─────────────────────────────
     ไฟล์ที่ดาวน์โหลดจาก Google Sheet = UTF-8 · ไฟล์ที่ Excel บันทึกเอง = ภาษาไทยแบบเก่า (windows-874) — อ่านได้ทั้งสองแบบ
     ไฟล์ที่ Excel เปิดผิดภาษาแล้วกดบันทึก ตัวอักษรเพี้ยนถาวร ("เธฃเธซ…") → บอกให้ดาวน์โหลดใหม่ ไม่ยก
     ตรวจทุกแถวที่นี่ก่อนส่ง (ฐานตรวจซ้ำ แต่ผิดแถวเดียวฐานไม่ยกสักแถว และบอกแถวไม่ตรงกับไฟล์) */
  var OLD_FLAG = { 'เกินเวลาถึงปั๊ม': 'late_arr', 'เกินเวลากลับคลัง': 'late_ret', 'นอกพื้นที่ปั๊ม': 'out_st', 'นอกพื้นที่คลัง': 'out_wh', 'ไม่มีตำแหน่งที่ปั๊ม': 'nogps_st',
    'ไม่มีตำแหน่งที่คลัง': 'nogps_wh', 'วันหยุด': 'holiday', 'หัวหน้าแก้': 'edited', 'หัวหน้าบันทึกแทน': 'boss' };
  var BROKEN = 'ภาษาไทยในไฟล์นี้เพี้ยน (ไฟล์ถูกเปิดแล้วกดบันทึกใน Excel) — ดาวน์โหลด CSV ใหม่จาก Google Sheet แล้วเลือกไฟล์นั้นเลย ไม่ต้องเปิดใน Excel';
  /** ไบต์ของไฟล์ → ข้อความ (UTF-8 ก่อน · อ่านไม่ออก = ลอง windows-874) */
  function csvText(bytes) {
    var u = new TextDecoder('utf-8').decode(bytes);
    if (u.indexOf('\ufffd') < 0) return u;
    try { return new TextDecoder('windows-874').decode(bytes); } catch (e) { return u; }
  }
  function parseCsv(text) {
    var rows = [], row = [], v = '', q = false;
    text = String(text).replace(/^\ufeff/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(v); v = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(v); rows.push(row); row = []; v = ''; }
      else v += c;
    }
    if (v !== '' || row.length) { row.push(v); rows.push(row); }
    return rows;
  }
  /** '21/10/2026' · '21/10/2569' · '2026-10-21' → '2026-10-21' (อ่านไม่ออก = คืนตามเดิม) */
  function oldDay(s) {
    s = String(s || '').trim();
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) { var y = +m[3]; if (y > 2400) y -= 543; return y + '-' + p2(+m[2]) + '-' + p2(+m[1]); }
    m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
    return m ? (+m[1] > 2400 ? (+m[1] - 543) : m[1]) + '-' + m[2] + '-' + m[3] : s;
  }
  /** '7:05' · '07:05:00' → '07:05' · ว่าง / อ่านไม่ออก = '' */
  function oldHm(s) { var m = String(s || '').match(/(\d{1,2}):(\d\d)/); return m && +m[1] < 24 && +m[2] < 60 ? p2(+m[1]) + ':' + m[2] : ''; }
  /**
   * ข้อความไฟล์ → รายการที่จะส่งให้ฐาน (FuelDB importRows)
   * people = รายชื่อคนเติม (จับคู่ด้วยรหัส แล้วค่อยชื่อ-สกุล / ชื่อในตารางกะ · คอลัมน์ "ไปแทน" ของชีตเดิมเป็นรหัส)
   * day = วันนี้ (ห้ามวันล่วงหน้า) · nk(emp) = ชื่อเล่นไว้เขียนข้อความ
   * → {err} ไฟล์ใช้ไม่ได้ · หรือ {rows, miss: ชื่อที่จับคู่ไม่ได้ (ข้าม), bad: [{msg, lines}], badText}
   *   มี bad = ห้ามส่ง · lines = แถวในชีต (หัวตาราง = แถว 1)
   */
  function oldImport(text, people, day, nk) {
    nk = typeof nk === 'function' ? nk : function (e) { return e; };
    text = String(text || '');
    var t = parseCsv(text), lines = [], h;
    t = t.filter(function (r, i) { var keep = r.some(function (x) { return String(x).trim() !== ''; }); if (keep) lines.push(i + 1); return keep; });
    h = (t.shift() || []).map(function (x) { return String(x).trim(); }); lines.shift();
    var col = function (n) { return h.indexOf(n); };
    if (col('วันที่') < 0 || col('เวลาถึงปั๊ม') < 0) {
      return { err: /\ufffd|เธ|เน/.test(h.join(',')) ? BROKEN : 'ไฟล์นี้ไม่ใช่แท็บ CheckIns ของชีตเดิม (ไม่มีหัว "วันที่" / "เวลาถึงปั๊ม")' };
    }
    if (text.indexOf('\ufffd') >= 0) return { err: BROKEN };
    var pp = arr(people);
    function by(v, keys) { v = String(v || '').trim(); if (!v) return null; return pp.filter(function (p) { return p && keys.some(function (k) { return String(p[k] || '').trim() === v; }); })[0] || null; }
    var rows = [], miss = {}, bad = {}, order = [], nb = 0;
    function oops(line, msg) { if (!bad[msg]) { bad[msg] = []; order.push(msg); } bad[msg].push(line); nb++; }
    t.forEach(function (r, ix) {
      var line = lines[ix], g = function (n) { var i = col(n); return i < 0 ? '' : String(r[i] || '').trim(); };
      var p = by(g('รหัสพนักงาน'), ['code']) || by(g('ชื่อ-สกุล'), ['fname', 'emp']);
      if (!p) { miss[g('ชื่อ-สกุล') || g('รหัสพนักงาน') || '?'] = 1; return; }
      var who = nk(p.emp), s = g('ไปแทน'), sp = s ? (by(s, ['code']) || by(s, ['fname', 'emp'])) : null, b0 = nb;
      var d = oldDay(g('วันที่')), a = oldHm(g('เวลาถึงปั๊ม')), b = oldHm(g('เวลากลับคลัง'));
      if (!okDay(d)) oops(line, 'วันที่ "' + g('วันที่') + '" อ่านไม่ออก — ใช้แบบ 21/10/2026');
      else if (day && d > day) oops(line, 'วันที่ ' + dmy(d) + ' ยังไม่ถึง');
      if (!a) oops(line, g('เวลาถึงปั๊ม') ? 'เวลาถึงปั๊ม "' + g('เวลาถึงปั๊ม') + '" อ่านไม่ออก — ใช้แบบ 06:45' : 'ไม่มีเวลาถึงปั๊ม');
      if (g('เวลากลับคลัง') && !b) oops(line, 'เวลากลับคลัง "' + g('เวลากลับคลัง') + '" อ่านไม่ออก — ใช้แบบ 09:30');
      if (a && b && b < a) oops(line, 'เวลากลับคลังก่อนเวลาถึงปั๊ม');
      if (s && !sp) oops(line, 'ไม่พบคนที่ไปแทน (' + s + ') ในรายชื่อ — ใส่รหัสพนักงานของคนนั้นในรายชื่อก่อน');
      else if (sp && sp.emp === p.emp) oops(line, who + ' ไปแทนตัวเอง');
      else if (sp && p.kind !== 'spare') oops(line, who + ' ไปแทน' + nk(sp.emp) + ' แต่ในรายชื่อเป็นคนประจำ — ตั้ง' + who + 'เป็นคนสำรอง');
      else if (sp && sp.kind !== 'main') oops(line, who + ' ไปแทน' + nk(sp.emp) + ' แต่' + nk(sp.emp) + 'ไม่ใช่คนประจำ — คนที่ถูกไปแทนต้องเป็นคนประจำ');
      else if (!sp && p.kind === 'spare') oops(line, who + ' เป็นคนสำรอง แต่ในไฟล์ไม่ได้บอกว่าไปแทนใคร — ถ้า' + who + 'ไปเป็นประจำ ให้ตั้งเป็นคนประจำ');
      if (nb > b0) return;
      var aw = '', rw = '';
      g('เหตุผลเกินเวลา').split(' / ').forEach(function (w) {
        if (/^ถึงปั๊ม:\s*/.test(w)) aw = w.replace(/^ถึงปั๊ม:\s*/, ''); else if (/^กลับคลัง:\s*/.test(w)) rw = w.replace(/^กลับคลัง:\s*/, ''); else if (w) aw = aw || w;
      });
      var st = g('สถานะตรวจ');
      rows.push({ day: d, emp: p.emp, sub: sp ? sp.emp : '', arr: a, ret: b,
        flags: g('ป้าย').split(/\s*,\s*/).map(function (x) { return OLD_FLAG[x]; }).filter(Boolean), arr_why: aw, ret_why: rw,
        review: st === 'รอตรวจ' ? 'wait' : st === 'ไม่ต้องตรวจ' ? 'none' : 'done', counted: g('นับวัน') !== 'ไม่', nc_why: g('เหตุผลไม่นับ') });
    });
    var list = order.map(function (m) { return { msg: m, lines: bad[m] }; });
    return { rows: rows, miss: Object.keys(miss), bad: list,
      badText: list.slice(0, 6).map(function (x) { return '• ' + x.msg + ' (แถว ' + x.lines.slice(0, 5).join(', ') + (x.lines.length > 5 ? ' …อีก ' + (x.lines.length - 5) + ' แถว' : '') + ')'; }).join('\n') +
        (list.length > 6 ? '\n• …อีก ' + (list.length - 6) + ' เรื่อง' : '') };
  }

  G.TeamFuel = {
    FLAG: FLAG, KIND: KIND, WHY: WHY, FIX: FIX, TD: TD, MON: MON,
    addDays: addDays, dow: dow, okDay: okDay, today: today, hmNow: hmNow, at: at, mins: mins,
    dayText: dayText, dm: dm, dmy: dmy, hmShort: hmShort,
    cycleOf: cycleOf, cycleById: cycleById, cycleStep: cycleStep, cycleList: cycleList, cycleDays: cycleDays, inCycle: inCycle,
    holSet: holSet, workday: workday, dueOf: dueOf, left: left,
    has: has, isLate: isLate, flagList: flagList, tone: tone, toneText: toneText, countedIn: countedIn, tally: tally, money: money, baht: baht,
    docNote: docNote, spotPick: spotPick, csvText: csvText, parseCsv: parseCsv, oldDay: oldDay, oldHm: oldHm, oldImport: oldImport,
    nick: nick, fuelShift: fuelShift, where: where, duty: duty, cardFor: cardFor, subChoices: subChoices, onFuelShift: onFuelShift, bands: bands,
  };
})(typeof window !== 'undefined' ? window : globalThis);
