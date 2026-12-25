/**
 * @file team-quick.js — บันทึกในหน้า "วันนี้" ของพนักงานได้เลย ไม่ต้องข้ามไปสมุดกะ
 *   ปิดกะ · ลง OT ของฉัน · ลงยอดออเดอร์ · ＋ ออเดอร์ติดปัญหา
 *
 * เขียนรายการรูปเดียวกับสมุดกะ (shiftlog/index.html csSave / otSetH / otAns / errSave / saveEntry) ลงข้อมูลตารางกะชุดเดียวกัน
 * แต้ม (skill/pts.js) เตือนปิดกะ รายงานเดือน หน้า HR จึงใช้ต่อได้ — แก้รูปรายการที่นี่ต้องแก้ที่สมุดกะด้วย
 *
 *   init(k, R, c)        ค่าเริ่มต้นของช่องในฟอร์ม
 *   form(k, R, c, f, e)  HTML ในฟอร์ม · e = {err, at} ข้อความผิดกับช่องที่ผิด
 *   save(k, R, c, f)     ตรวจให้ครบก่อนแล้วค่อยเขียนลง R → {ok, msg} หรือ {err, at, gone, dup} (R ไม่ถูกแตะ)
 * k = 'close' | 'ot' | 'orders' | 'prob'
 *   scan(ช่อง, R, c, f)  บรรทัดจาก 📦 ยิงตรวจ ('n' ยอดออเดอร์ · 'wrong' ที่เครื่องจับได้ · 'miss' ยังยิงไม่ครบ) — มาช้ากว่าฟอร์ม หน้าเติมในช่อง data-qk-s เอง
 * c = {day, shift: กะของฉันวันนั้น, who: ชื่อบัญชี, emp: ชื่อในตารางกะ, now: Date, scan: {of, hit} จาก team-scan.js หรือว่าง}
 *
 * ต้องโหลด wms-shifts.js roster-people.js roster-calc.js shiftlog.js ก่อน · เปิดเป็น window.TeamQuick
 */
(function (G) {
  'use strict';

  var OT = [1, 1.5, 2, 3, 4];
  // ที่เจอบ่อยขึ้นก่อน ที่เหลืออยู่หลังปุ่ม "อื่น ๆ อีก"
  var WHY = ['out', 'damaged', 'at_in', 'split', 'nolabel'];

  function L() { return G.ShiftLog; }
  function RC() { return G.RosterCalc; }
  function WS() { return G.WmsShifts; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function map(R, k) { if (!isObj(R[k])) R[k] = {}; return R[k]; }
  function get(R, k) { return isObj(R && R[k]) ? R[k] : {}; }
  function str(v) { return String(v === undefined || v === null ? '' : v).trim(); }
  function esc(s) { return str(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(t) { return p2(t.getHours()) + ':' + p2(t.getMinutes()); }
  function num(n) { return Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }
  function bad(at, err, more) { return Object.assign({ err: err, at: at }, more || {}); }
  function nameOf(R, day, sh) { return L().shiftName({ date: day, shift: sh }, R.shiftDefs); }
  /** รายการใหม่ที่ขอแต้ม — acc = ชื่อในตารางกะของบัญชีนี้ (ฐานข้อมูลตรวจอีกที) */
  function mine(rec, c) { if (c.emp) rec.acc = c.emp; return rec; }

  /** กะของคนนี้วัน d ตามกลุ่มในตารางกะ · ไม่อยู่ในคาบ = '' (groupShift ในสมุดกะ) */
  function groupShift(R, emp, d) {
    var pa = RC().perAt(R, d), src = (Array.isArray(R.employees) ? R.employees : []).filter(function (x) { return x && x.name === emp; })[0];
    return pa && src ? RC().shiftOf(pa.p, G.RosterPeople.at(src, d).group) || '' : '';
  }
  /** OT ของฉันวัน d นับเป็นของกะไหน — กะที่กรอกไว้แล้ว ไม่มีใช้กะของฉัน */
  function otShift(R, c) {
    var X = get(R, 'osExtra'), ids = WS().IDS;
    for (var i = 0; i < ids.length; i++) { var w = (X[c.day + '|' + ids[i]] || {}).otWho; if (w && w[c.emp]) return ids[i]; }
    return c.shift || groupShift(R, c.emp, c.day);
  }
  function otNow(R, c) {
    var a = get(R, 'shiftLog')['otans-' + c.day + '-' + c.emp], h = Number(get(R, 'ot')[c.day + '|' + c.emp]) || 0;
    return { done: !!(a && a.kind === 'otans') || h > 0, h: h };
  }
  function osReq(R, c) { var x = get(R, 'osExtra')[c.day + '|' + c.shift] || {}; return { req: typeof x.req === 'number' ? x.req : 0, got: typeof x.got === 'number' ? x.got : null }; }
  function late(R, c, time) { return /^\d{1,2}:\d{2}$/.test(time) && L().overMin(time, WS().shift(R.shiftDefs, c.day, c.shift)) > 0; }

  /* ── ค่าเริ่มต้น ── */
  function init(k, R, c) {
    var log = get(R, 'shiftLog');
    if (k === 'close') {
      // OS เสริม: ขอไว้ต้องตอบเอง · ไม่ได้ขอตั้งไว้ว่าไม่มี (เหมือนแผ่นปิดกะในสมุดกะ)
      var x = osReq(R, c), ms = L().missOf(log, c.day);
      return { time: hhmm(c.now), why: '', wrong: L().errAnswer(log, c.day, c.shift) === 'none' ? 'no' : '', wtype: '', word: '',
        os: x.got !== null ? (x.got > 0 ? 'yes' : 'no') : x.req > 0 ? '' : 'no', osn: x.got || x.req || '',
        miss: ms ? (ms.n ? 'yes' : 'no') : '', missn: ms && ms.n || '', note: '' };
    }
    if (k === 'orders') { var o = L().ordersOf(log, c.day); return { n: o ? o.orders : '', edit: !!o }; }
    if (k === 'ot') return { more: false, h: '' };
    return { order: '', reason: '', text: '', all: false, again: false };
  }

  /* ── บันทึก: ตรวจครบก่อน แล้วค่อยเขียน ── */
  function saveClose(R, c, f) {
    var log = get(R, 'shiftLog'), at = c.now.getTime(), was = L().doneOf(log, c.day, c.shift), nm = nameOf(R, c.day, c.shift);
    // เปิดฟอร์มค้างไว้ เพื่อนกดปิดไปก่อน — ไม่ทับของเพื่อน
    if (was) return bad('time', (was.by || 'มีคน') + ' ปิด' + nm + 'ไปแล้ว ' + was.time, { gone: true });
    var time = str(f.time), osn = str(f.osn), asked = L().errAnswer(log, c.day, c.shift) !== 'yes';
    if (!/^\d{1,2}:\d{2}$/.test(time)) return bad('time', 'ใส่เวลาที่งานเสร็จ เช่น 16:05');
    if (asked && f.wrong !== 'no' && f.wrong !== 'yes') return bad('wrong', 'หยิบผิด / แพ็คผิด — กด ไม่มี หรือ มี');
    if (asked && f.wrong === 'yes' && !L().ERR_TYPES.some(function (t) { return t.id === f.wtype; })) return bad('wtype', 'เลือกว่าผิดแบบไหน');
    // ส่งไม่ทัน — ถามเฉพาะกะสุดท้ายของวัน
    var last = L().missAsk(R.shiftDefs, c.day, c.shift), mn = str(f.missn);
    if (last && f.miss !== 'no' && f.miss !== 'yes') return bad('miss', 'ส่งไม่ทัน — กด ไม่มี หรือ มี');
    if (last && f.miss === 'yes' && !(/^\d{1,5}$/.test(mn) && +mn > 0)) return bad('missn', 'ใส่ว่าส่งไม่ทันกี่ออเดอร์');
    if (f.os !== 'no' && f.os !== 'yes') return bad('os', 'OS เสริม — กด ไม่มี หรือ มี');
    if (f.os === 'yes' && !(/^\d{1,2}$/.test(osn) && +osn > 0)) return bad('osn', 'ใส่ว่า OS เสริมมากี่คน');

    log = map(R, 'shiftLog');
    var rec = mine({ kind: 'done', date: c.day, shift: c.shift, by: c.who, at: at, time: time }, c);
    if (f.why && late(R, c, time)) rec.reason = f.why;
    log[L().doneId(c.day, c.shift)] = rec;
    if (asked && f.wrong === 'no' && !log[L().errqId(c.day, c.shift)]) {
      log[L().errqId(c.day, c.shift)] = { kind: 'errq', date: c.day, shift: c.shift, ans: 'none', by: c.who, at: at };
    }
    if (asked && f.wrong === 'yes') {
      var e = { kind: 'err', by: c.who, at: at, date: c.day, found: 'before', type: f.wtype, n: 1, shift: c.shift }, od = str(f.word).toUpperCase();
      if (od) e.order = od;
      log['err-' + L().newId(c.now)] = e;
    }
    if (last) L().setMiss(log, c.day, c.shift, f.miss === 'yes' ? +mn : 0, c.who, at);
    // OS เสริมมาจริง — ไม่ได้ขอและไม่มีมา ไม่ต้องเขียน
    var X = map(R, 'osExtra'), k = c.day + '|' + c.shift, x = Object.assign({}, X[k] || {}), n = f.os === 'yes' ? +osn : 0;
    if (x.got !== n && !(n === 0 && !(x.req > 0) && typeof x.got !== 'number')) { x.got = n; x.gotAt = at; x.gotBy = c.who; X[k] = x; }
    if (str(f.note)) log[L().newId(c.now)] = { kind: 'handover', date: c.day, shift: c.shift, text: str(f.note), open: true, by: c.who, at: at };
    return { ok: true, msg: 'ปิด' + nm + 'แล้ว ' + time };
  }

  /** f.h = 0 (ไม่มี) หรือชั่วโมง — ช่อง ot ของตารางกะ + กะที่นับ (osExtra.otWho) + คำตอบในสมุดกะ (otans · แต้มให้ที่ตอบ) */
  function saveOt(R, c, f) {
    var h = f.h === 0 || str(f.h) === '0' ? 0 : parseFloat(str(f.h)), at = c.now.getTime();
    if (!(h >= 0 && h <= 24)) return bad('h', 'ใส่ชั่วโมง OT เช่น 2 หรือ 1.5');
    h = Math.round(h * 100) / 100;
    var sh = otShift(R, c), ot = map(R, 'ot'), X = map(R, 'osExtra'), key = c.day + '|' + c.emp;
    if (h > 0) ot[key] = h; else delete ot[key];
    WS().IDS.forEach(function (id) {
      var k = c.day + '|' + id, x = X[k];
      if (!x || !x.otWho) return;
      delete x.otWho[c.emp];
      if (!Object.keys(x.otWho).length) delete x.otWho;
      if (RC().oxEmpty(x)) delete X[k];
    });
    if (h > 0 && sh) { var k2 = c.day + '|' + sh, y = X[k2] = X[k2] || {}; y.otWho = y.otWho || {}; y.otWho[c.emp] = c.who; }
    var log = map(R, 'shiftLog'), id2 = 'otans-' + c.day + '-' + c.emp, a = log[id2];
    if (a && a.kind === 'otans') { a.h = h; a.editedAt = at; }
    else log[id2] = mine({ kind: 'otans', date: c.day, name: c.emp, h: h, by: c.who, at: at }, c);
    return { ok: true, msg: h > 0 ? 'ลง OT ' + num(h) + ' ชม. แล้ว' : 'บันทึกว่าไม่มี OT แล้ว' };
  }

  function saveOrders(R, c, f) {
    var v = str(f.n), at = c.now.getTime(), o = L().ordersOf(get(R, 'shiftLog'), c.day);
    if (!/^\d{1,6}$/.test(v)) return bad('n', 'ใส่ยอดออเดอร์เป็นตัวเลข');
    if (o && !f.edit) return bad('n', (o.by || 'มีคน') + ' ลงไปแล้ว ' + num(o.orders) + ' ออเดอร์', { gone: true });
    if (!o) map(R, 'shiftLog')[L().ordersId(c.day)] = mine({ kind: 'orders', date: c.day, shift: c.shift, orders: +v, by: c.who, at: at }, c);
    else if (o.orders !== +v) { o.orders = +v; o.editedAt = at; o.editedBy = c.who; }
    return { ok: true, msg: 'ลงยอด ' + num(+v) + ' ออเดอร์แล้ว' };
  }

  function saveProb(R, c, f) {
    var od = str(f.order).toUpperCase(), rs = L().REASONS.filter(function (r) { return r.id === f.reason; })[0], log = get(R, 'shiftLog');
    if (!od) return bad('order', 'ใส่เลขออเดอร์');
    if (!rs) return bad('reason', 'เลือกว่าติดเพราะอะไร');
    var dup = L().openItems(log, R.shiftDefs).filter(function (x) { return x.kind === 'order' && str(x.order).toUpperCase() === od; })[0];
    if (dup && f.again !== od) return bad('order', od + ' ค้างอยู่แล้ว (' + L().reasonLabel(dup.reason) + ') — จะจดเพิ่มอีกรายการ กดบันทึกอีกครั้ง', { dup: od });
    var cur = L().shiftAt(c.now, R.shiftDefs), s = L().entryShift(c.now, R.shiftDefs, groupShift(R, c.emp, cur.date));
    var e = { date: s.date, shift: s.shift, kind: 'order', order: od, reason: rs.id, logis: !!rs.logis, open: true, by: c.who, at: c.now.getTime() };
    if (str(f.text)) e.text = str(f.text);
    map(R, 'shiftLog')[L().newId(c.now)] = e;
    return { ok: true, msg: 'จด ' + od + ' แล้ว · กะถัดไปเห็นเอง' };
  }
  var SAVE = { close: saveClose, ot: saveOt, orders: saveOrders, prob: saveProb };

  /* ── ฟอร์ม ── */
  /** pic = <img> หน้าข้อความ (team-art.js) — ไม่มีก็ตัวหนังสืออย่างเดียว */
  function pic(kind, id) { return G.TeamArt && G.TeamArt.pickImg ? G.TeamArt.pickImg(kind, id) : ''; }
  function chip(f, k, v, label, im) {
    var on = f[k] === v;
    return '<button type="button" class="qk-c' + (on ? ' on' : '') + '" data-qk-c="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + on + '">' + (im || '') + esc(label) + '</button>';
  }
  function group(k, label, inner) { return '<div class="qk-q" id="qk-l-' + k + '">' + label + '</div><div class="qk-cs" role="group" aria-labelledby="qk-l-' + k + '">' + inner + '</div>'; }
  function input(f, k, label, attr) { return '<label class="qk-q" for="qk-' + k + '">' + label + '</label><input class="qk-i" id="qk-' + k + '" data-qk-i="' + k + '" value="' + esc(f[k]) + '" autocomplete="off" ' + attr + '>'; }
  function errLine(e) { return '<p class="qk-e" id="qk-err" role="alert">' + esc(e && e.err) + '</p>'; }
  function go(label) { return '<button type="submit" class="btn pri qk-go">' + esc(label) + '</button>'; }
  var YN = [['no', 'ไม่มี'], ['yes', 'มี']];
  function yn(f, k) { return YN.map(function (x) { return chip(f, k, x[0], x[1]); }).join(''); }

  function formClose(R, c, f, e) {
    var log = get(R, 'shiftLog'), end = WS().shift(R.shiftDefs, c.day, c.shift).end, x = osReq(R, c), had = L().errAnswer(log, c.day, c.shift) === 'yes';
    var types = L().ERR_TYPES.map(function (t) { return chip(f, 'wtype', t.id, t.label, pic('et', t.id)); }).join('');
    return input(f, 'time', 'เสร็จกี่โมง <small>เลิกตามกะ ' + esc(end) + '</small>', 'type="time"') +
      '<div id="qk-why-r"' + (late(R, c, str(f.time)) ? '' : ' hidden') + '><label class="qk-q" for="qk-why">เลิกช้าเพราะ</label><select class="qk-i" id="qk-why" data-qk-i="why"><option value="">—</option>' +
        L().DONE_REASONS.map(function (r) { return '<option value="' + r.id + '"' + (f.why === r.id ? ' selected' : '') + '>' + esc(r.label) + '</option>'; }).join('') + '</select></div>' +
      (had ? '<div class="qk-q">🎯 หยิบผิด / แพ็คผิด จดไว้แล้ว ' + L().errOf(log, c.day, c.shift, 'before').length + ' รายการ</div>'
        : group('wrong', 'จับได้ว่าหยิบผิด / แพ็คผิดไหม', yn(f, 'wrong')) + slot('wrong', R, c, f) +
          (f.wrong === 'yes' ? input(f, 'word', 'เลขออเดอร์ <small>ไม่รู้เว้นได้</small>', 'type="text" maxlength="40" placeholder="CR-"') + group('wtype', 'ผิดแบบไหน', types) : '')) +
      (L().missAsk(R.shiftDefs, c.day, c.shift) ? group('miss', 'วันนี้มีส่งไม่ทันไหม <small>ต้องออกวันนี้ แต่ยกไปพรุ่งนี้</small>', yn(f, 'miss')) + slot('miss', R, c, f) +
        (f.miss === 'yes' ? input(f, 'missn', 'กี่ออเดอร์', 'type="number" inputmode="numeric" min="1" max="99999"') : '') : '') +
      group('os', 'OS เสริมมาไหม' + (x.req > 0 ? ' <small>ขอไว้ ' + x.req + ' คน</small>' : ''), yn(f, 'os')) +
      (f.os === 'yes' ? input(f, 'osn', 'มากี่คน', 'type="number" inputmode="numeric" min="1" max="99"') : '') +
      input(f, 'note', 'ฝากกะถัดไป <small>ไม่มีเว้นได้</small>', 'type="text" maxlength="300"') +
      errLine(e) + go('🏁 ปิด' + nameOf(R, c.day, c.shift));
  }
  function formOt(R, c, f, e) {
    var o = otNow(R, c), cur = o.done ? o.h : null, quick = cur === null || cur === 0 || OT.indexOf(cur) >= 0;
    var b = [0].concat(OT).map(function (h) {
      return '<button type="button" class="qk-c' + (cur === h ? ' on' : '') + '" data-qk-ot="' + h + '" aria-pressed="' + (cur === h) + '">' + (h ? h + ' ชม.' : 'ไม่มี') + '</button>';
    }).join('') + '<button type="button" class="qk-c' + (quick ? '' : ' on') + '" data-qk-more="more" aria-expanded="' + !!f.more + '">' + (quick ? 'อื่น ๆ' : num(cur) + ' ชม.') + '</button>';
    return group('ot', 'กดแล้วบันทึกเลย', b) +
      (f.more ? input(f, 'h', 'กี่ชั่วโมง', 'type="number" inputmode="decimal" min="0" max="24" step="any" placeholder="เช่น 2.5"') + errLine(e) + go('บันทึก OT') : '');
  }
  function formOrders(R, c, f, e) {
    return input(f, 'n', 'ออเดอร์วันนี้ทั้งหมด', 'type="number" inputmode="numeric" min="0" placeholder="เช่น 250"') + slot('n', R, c, f) + errLine(e) + go(f.edit ? 'แก้ยอด' : 'บันทึกยอด');
  }
  function formProb(R, c, f, e) {
    var all = f.all || (f.reason && WHY.indexOf(f.reason) < 0), by = function (id) { return L().REASONS.filter(function (r) { return r.id === id; })[0]; };
    var rest = L().REASONS.filter(function (r) { return WHY.indexOf(r.id) < 0; });
    return input(f, 'order', 'เลขออเดอร์', 'type="text" maxlength="40" placeholder="CR-" autocapitalize="characters"') +
      group('reason', 'ติดเพราะอะไร', WHY.map(function (id) { return chip(f, 'reason', id, by(id).label, pic('rs', id)); }).join('') +
        (all ? rest.map(function (r) { return chip(f, 'reason', r.id, r.label, pic('rs', r.id)); }).join('') : '<button type="button" class="qk-c" data-qk-more="all" aria-expanded="false">อื่น ๆ อีก</button>')) +
      input(f, 'text', 'โน้ต <small>ไม่มีเว้นได้</small>', 'type="text" maxlength="300" placeholder="เช่น ขาด 1 ใบ"') + errLine(e) + go('บันทึก');
  }
  /** ตัวช่วยจากยิงตรวจ — คนกดเอง ไม่ลงยอดแทน · ไม่มีข้อมูล = ว่าง */
  function scan(at, R, c, f) {
    var s = c.scan || {}, o = s.of, h = s.hit;
    if (at === 'n') return o ? chip(f, 'n', String(o.so), '📦 ใช้ยอดยิงตรวจ ' + num(o.so)) : '';
    if (at === 'miss') return o ? '📦 ' + (o.left ? 'ยังยิงตรวจไม่ครบ ' + num(o.left) + ' ออเดอร์' : 'ยิงตรวจครบทุกออเดอร์') : '';
    if (!h || !h.n) return '';
    var had = L().errList(get(R, 'shiftLog'), c.day.slice(0, 7), R.shiftDefs).filter(function (e) { return e.date === c.day && L().errFound(e) === 'before'; })
      .reduce(function (n, e) { return n + L().errN(e); }, 0);
    return '📦 วันนี้เครื่องยิงจับได้ ' + num(h.n) + ' กล่อง (' + esc(h.text) + ')' + (had ? ' · จดไว้แล้ว ' + num(had) : '');
  }
  function slot(at, R, c, f) { return '<div class="qk-s" data-qk-s="' + at + '">' + scan(at, R, c, f) + '</div>'; }
  var FORM = { close: formClose, ot: formOt, orders: formOrders, prob: formProb };

  G.TeamQuick = {
    OT: OT, WHY: WHY, groupShift: groupShift, late: late, init: init, scan: scan,
    form: function (k, R, c, f, e) { return FORM[k](R, c, f, e || null); },
    save: function (k, R, c, f) { return SAVE[k](R, c, f); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
