/**
 * @file kpi.js — ตัวคิดเลขของหน้า KPI ทีม (ไม่แตะหน้าจอ ไม่แตะฐาน) — tests: src/data/team-kpi.test.js
 *
 * คำถามที่หน้านี้ตอบ: คนที่ใช้ทั้งเดือนพอกับงานไหม และถ้าพอ วางตรงวันไหม — แก้คนละแบบกัน
 * ไม่มีใครต้องกรอกอะไรเพิ่ม: ออเดอร์ / เวลาเลิก / OT / ส่งไม่ทัน / ส่งผิด จากสมุดกะ · คน จากตารางกะ
 * วันก่อนมีแอปเอาจากไฟล์ KPI เดิม (วางครั้งเดียว · kpi-file.js) — วันที่แอปมียอดแล้วใช้ของแอปเสมอ
 *
 * วันหนึ่งวัน = {d, s ออเดอร์ที่ส่งออก (0 = ไม่มียอด), p คนทุกกะรวม OS, over กะสุดท้ายเลิกเกินกี่นาที (null = ไม่ได้กด), ot ชม. (null = ยังไม่เก็บ),
 *               miss ส่งไม่ทัน (null = ยังไม่ตอบ), bad ลูกค้าเจอของผิดกี่ออเดอร์, hol ไม่มีคนเข้ากะจริง (ไม่ใช่ลืมกรอก), odd ยอดที่น่าจะพิมพ์ผิด, old จากไฟล์เดิม}
 * คน-วัน = 1 คนทำงาน 1 วัน
 *
 * appDays(data, today)            วันจากตารางกะ + สมุดกะ (ต้องโหลด wms-shifts, roster-calc, shiftlog, request, workload ก่อน)
 * oldDays(v) · merge(app, old)    วันจากไฟล์เดิม · รวมกันโดยของแอปชนะ
 * cfgOf(v)                        ค่าที่ตั้งไว้ (kpi/cfg) แบบสะอาด {t เป้า, cut วันเริ่มลดคน, base คนยืนพื้น, added งานที่กดเพิ่มไว้}
 * tg(t, k, m)                     เป้าของเดือน m — เป้ามีผลตั้งแต่เดือน f เดือนก่อนหน้าใช้เป้าเดิม
 * month(D, m, load, fit)          สรุปเดือน · min/max = คน-วันที่งานต้องการ (คนละ hi / คนละ lo) · diag short over mis ok none
 * bands · like · guess · plan · base0 · weeks · run · after · nextOff · late   ดูที่ตัวฟังก์ชัน
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamKpi
 */
(function (G) {
  'use strict';

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var MON_F = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var FEW = 5;                    // มีข้อมูลน้อยกว่านี้ (วัน) ยังไม่ตัดสินเดือนนั้น
  var KEYS = { cfg: 'kpi/cfg', old: 'kpi/old', safe: 'kpi/safe' };
  /** เป้าตั้งต้น — หัวหน้าแก้ได้ในหน้า · cost ตั้งเองหลังเก็บครบเดือน */
  var DEF = { fit: { v: 60 }, load: { lo: 80, hi: 110 }, fin: { v: 95 }, ot: { v: 8 }, ont: { v: 98 }, acc: { v: 99.5 }, cost: { v: null } };

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function sum(a, f) { return a.reduce(function (s, x, i) { return s + (f ? f(x, i) : x); }, 0); }
  function med(a) { a = a.slice().sort(function (x, y) { return x - y; }); var n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; }
  function quant(a, q) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : null; }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && addDays(s, 0) === s; }
  function isMonth(s) { return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s); }
  function addDays(s, n) { var t = new Date(s + 'T00:00:00Z'); if (isNaN(t)) return ''; t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function monday(s) { return addDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
  function nextMonth(m) { return addDays(m + '-28', 7).slice(0, 7); }
  function lastDay(m) { return +addDays(nextMonth(m) + '-01', -1).slice(8); }
  function name(m) { return MON[+m.slice(5, 7) - 1]; }
  function full(m) { return MON_F[+m.slice(5, 7) - 1] + ' ' + (+m.slice(0, 4) + 543); }
  function dn(d) { return +d.slice(8) + ' ' + name(d); }
  function ok(x) { return x.p > 0 && x.s > 0; }
  function load(x) { return x.s / x.p; }
  function mk(d, o) { return Object.assign({ d: d, s: 0, p: 0, over: null, ot: null, miss: null, bad: 0, hol: false, odd: null, old: false }, o); }

  /* ══ วันจากแอป ══ */
  /** วันแรกที่มีคนลง OT ในแอป — ก่อนหน้านั้นไม่ใช่ "OT 0 ชม." แต่คือยังไม่ได้เก็บ */
  function otFrom(data) {
    var log = data.shiftLog || {}, r = '';
    var see = function (d) { if (isDate(d) && (!r || d < r)) r = d; };
    Object.keys(data.ot || {}).forEach(function (k) { if (Number(data.ot[k]) > 0) see(k.slice(0, 10)); });
    Object.keys(data.osExtra || {}).forEach(function (k) { var e = data.osExtra[k]; if (e && Array.isArray(e.ot) && e.ot.length) see(k.slice(0, 10)); });
    Object.keys(log).forEach(function (k) { if (log[k] && log[k].kind === 'otans') see(log[k].date); });
    return r;
  }
  /** คนทุกกะของวันนั้นในตารางกะ · null = ไม่อยู่ในคาบไหน (ไม่รู้) */
  function crewOf(data, d) {
    var ids = G.WmsShifts.order(data.shiftDefs, d), n = 0, seen = false;
    ids.forEach(function (id) { var h = G.RosterCalc.headcount(data, d, id); if (h) { seen = true; n += h.total; } });
    return seen ? n : null;
  }
  function appDays(data, today) {
    var L = G.ShiftLog, W = G.ShiftLoad, S = G.WmsShifts, C = G.RosterCalc;
    if (!isObj(data) || !Array.isArray(data.employees)) return [];
    var log = isObj(data.shiftLog) ? data.shiftLog : {}, defs = data.shiftDefs, first = '', from = otFrom(data), out = [];
    Object.keys(log).forEach(function (k) { var e = log[k]; if (e && (e.kind === 'orders' || e.kind === 'done' || e.kind === 'miss') && isDate(e.date) && (!first || e.date < first)) first = e.date; });
    if (!first || first > today) return [];
    for (var m = first.slice(0, 7); m <= today.slice(0, 7); m = nextMonth(m)) {
      var dm = L.doneMonth(log, m, defs, { today: today,
        head: function (d, id) { return C.headcount(data, d, id); }, ot: function (d, id) { return C.otOf(data, d, id); } });
      var by = {}, bad = {};
      W.daily(dm.rows, { from: m + '-01', to: m + '-31', today: today,
        last: function (d) { var o = S.order(defs, d); return o[o.length - 1]; },
        miss: function (d) { var e = L.missOf(log, d); return e ? e.n : null; } }).forEach(function (x) { by[x.date] = x; });
      L.errMonth(log, m, defs, { today: today }).list.forEach(function (e) { if (L.errFound(e) === 'after') bad[e.date] = (bad[e.date] || 0) + L.errN(e); });
      for (var i = 1, n = lastDay(m); i <= n; i++) {
        var d = m + '-' + p2(i), x = by[d];
        if (d > today || (d === today && (!x || x.why === 'wait'))) break;      // วันนี้นับเมื่อกะสุดท้ายปิดแล้ว
        if (!x || !(x.people > 0)) {
          var crew = crewOf(data, d);
          if (crew === 0) out.push(mk(d, { hol: true })); else if (x && x.orders > 0) out.push(mk(d, { s: x.orders, over: x.over }));
          continue;
        }
        out.push(mk(d, { s: x.why === '' ? x.orders : 0, p: x.people, odd: x.why === 'odd' ? x.orders : null, over: x.over,
          ot: from && d >= from ? x.ot : null, miss: x.miss, bad: bad[d] || 0 }));
      }
    }
    return out;
  }
  /** ส่งถูกของเดือน — ตัดสินได้เมื่อกะที่ทำงานตอบครบเกือบหมด · {acc, answered, slots, escaped, caught} */
  function errs(data, m, today) {
    var L = G.ShiftLog, log = isObj(data && data.shiftLog) ? data.shiftLog : {};
    var e = L.errMonth(log, m, data.shiftDefs, { today: today,
      worked: function (d, id) { var h = G.RosterCalc.headcount(data, d, id); return h ? h.total > 0 : !!L.doneOf(log, d, id); } });
    return { acc: e.accuracy, answered: e.answered, slots: e.slots, escaped: e.escaped, caught: e.caught };
  }

  /* ══ วันจากไฟล์เดิม ══ */
  /** kpi/old = {v, file, days: {วัน: [ส่งออก, คน, ยอดเข้า]}} */
  function oldDays(v) {
    var ds = isObj(v) && isObj(v.days) ? v.days : {};
    return Object.keys(ds).filter(isDate).sort().map(function (d) {
      var r = Array.isArray(ds[d]) ? ds[d] : [], s = Number(r[0]) || 0, p = Number(r[1]) || 0;
      return mk(d, p > 0 ? { s: s, p: p, old: true } : { hol: true, old: true });
    });
  }
  /** วันที่แอปมียอดใช้ของแอป · แอปมีแค่คน / เวลาเลิก แต่ไฟล์เดิมมียอด = ใช้ยอดกับคนของไฟล์ เวลาเลิกของแอป */
  function merge(app, old) {
    var by = {};
    (old || []).forEach(function (x) { by[x.d] = x; });
    (app || []).forEach(function (x) {
      var o = by[x.d];
      by[x.d] = o && ok(o) && !ok(x) && x.odd === null ? Object.assign({}, x, { s: o.s, p: o.p, hol: false, old: true }) : x;
    });
    return Object.keys(by).sort().map(function (d) { return by[d]; });
  }

  /* ══ ค่าที่ตั้งไว้ ══ */
  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function goalOk(k, x) {
    if (!isObj(x)) return false;
    if (k === 'load') return num(x.lo, 1, 9999) && num(x.hi, 1, 9999) && x.lo < x.hi;
    if (k === 'cost' && x.v === null) return true;
    return num(x.v, 0, k === 'ot' || k === 'cost' ? 9999 : 100);
  }
  function cfgOf(v) {
    v = isObj(v) ? v : {};
    var t = {};
    Object.keys(DEF).forEach(function (k) {
      t[k] = (isObj(v.t) && Array.isArray(v.t[k]) ? v.t[k] : []).filter(function (x) { return goalOk(k, x) && isMonth(x.f); })
        .map(function (x) { return k === 'load' ? { f: x.f, lo: x.lo, hi: x.hi } : { f: x.f, v: x.v }; }).sort(function (a, b) { return a.f < b.f ? -1 : 1; });
    });
    var added = {};
    if (isObj(v.added)) Object.keys(v.added).forEach(function (k) { if (typeof v.added[k] === 'string') added[k] = v.added[k]; });
    return { t: t, cut: isDate(v.cut) ? v.cut : '', base: num(v.base, 1, 999) ? Math.round(v.base) : null, added: added };
  }
  function tg(t, k, m) { var r = DEF[k]; ((t && t[k]) || []).forEach(function (x) { if (x.f <= m) r = x; }); return r; }
  /** ใช้เป้าชุดใหม่ตั้งแต่เดือน f — เก็บเฉพาะตัวที่ต่างจากเป้าที่มีผลอยู่ · เป้าที่ตั้งไว้ล่วงหน้าหลัง f ไม่แตะ */
  function setGoals(t, f, N) {
    var out = {};
    Object.keys(DEF).forEach(function (k) {
      var L = ((t && t[k]) || []).filter(function (x) { return x.f !== f; }), x = N[k];
      if (x && goalOk(k, x)) {
        var had = {}; had[k] = L; var cur = tg(had, k, f), same = k === 'load' ? cur.lo === x.lo && cur.hi === x.hi : cur.v === x.v;
        if (!same) L = L.concat([Object.assign({ f: f }, k === 'load' ? { lo: x.lo, hi: x.hi } : { v: x.v })]);
      } else L = ((t && t[k]) || []).slice();
      out[k] = L.sort(function (a, b) { return a.f < b.f ? -1 : 1; });
    });
    return out;
  }

  /* ══ คิดเลข ══ */
  /** เดือนที่มียอดกับคนอย่างน้อยหนึ่งวัน ต่อกันไม่ข้ามเดือน (เดือนที่หายกลางทางก็ต้องเห็นว่าหาย) */
  function months(D) {
    var g = D.filter(ok), out = [];
    if (!g.length) return out;
    for (var m = g[0].d.slice(0, 7), z = g[g.length - 1].d.slice(0, 7); m <= z; m = nextMonth(m)) out.push(m);
    return out;
  }
  function state(x, t) { var l = load(x); return l > t.hi ? 'hot' : l < t.lo ? 'low' : 'ok'; }
  function month(D, m, t, fit) {
    var a = D.filter(function (x) { return x.d.slice(0, 7) === m; }), w = a.filter(ok), n = w.length;
    var r = { m: m, n: n, all: a, days: w, used: sum(w, function (x) { return x.p; }), ord: sum(w, function (x) { return x.s; }),
      min: sum(w, function (x) { return Math.ceil(x.s / t.hi); }), max: sum(w, function (x) { return Math.floor(x.s / t.lo); }), hot: 0, low: 0, ok: 0 };
    w.forEach(function (x) { r[state(x, t)]++; });
    r.load = r.used ? r.ord / r.used : null;
    r.fit = n ? 100 * r.ok / n : null;
    r.lack = sum(w, function (x) { return Math.max(0, Math.ceil(x.s / t.hi) - x.p); });      // รวมเฉพาะวันที่ขาด
    r.diag = n < FEW ? 'none' : r.used < r.min ? 'short' : r.used > r.max ? 'over' : r.fit < fit ? 'mis' : 'ok';
    r.gap = r.diag === 'short' ? r.min - r.used : r.diag === 'over' ? r.used - r.max : 0;
    var f = a.filter(function (x) { return x.over !== null; });
    r.nf = f.length; r.late = f.filter(function (x) { return x.over > 0; }).length;
    r.fin = r.nf ? 100 * (r.nf - r.late) / r.nf : null;
    r.worst = f.slice().sort(function (x, y) { return y.over - x.over; })[0] || null;
    var o = a.filter(function (x) { return x.ot !== null; });
    r.no = o.length; r.otsum = Math.round(sum(o, function (x) { return x.ot; }) * 10) / 10; r.ot = r.no ? r.otsum / r.no : null;
    // ส่งทันวัน: ตัดสินเมื่อกะสุดท้ายตอบอย่างน้อย 10 คืน และ 8 ใน 10 ของวันที่ทำงาน
    var q = w.filter(function (x) { return x.miss !== null; });
    r.ontN = a.filter(function (x) { return x.miss !== null; }).length; r.ontOf = a.filter(function (x) { return x.p > 0; }).length;
    r.missed = sum(a, function (x) { return x.miss || 0; });
    r.ont = q.length >= 10 && r.ontN >= 0.8 * r.ontOf ? 100 - 100 * sum(q, function (x) { return x.miss; }) / sum(q, function (x) { return x.s; }) : null;
    r.blank = a.filter(function (x) { return x.p > 0 && !(x.s > 0) && x.odd === null; });      // มีคนทำงานแต่ไม่มียอด
    r.odd = a.filter(function (x) { return x.odd !== null; });
    return r;
  }

  /** ช่วงออเดอร์ 5 ช่วงจากของจริง ปัดเป็นเลขกลม — ช่วงละวันใกล้เคียงกัน ช่วงบนสุดคือวันพีค */
  function bands(D) {
    var s = D.filter(ok).map(function (x) { return x.s; });
    if (s.length < 10) return [];
    var c = [], md = med(s), st = md >= 1000 ? 500 : md >= 200 ? 100 : md >= 40 ? 20 : 5;
    [0.2, 0.55, 0.8, 0.9].forEach(function (q) { var v = Math.round(quant(s, q) / st) * st; if (v > (c[c.length - 1] || 0)) c.push(v); });
    return c.concat([Infinity]).map(function (hi, i) { return [i ? c[i - 1] : 0, hi]; });
  }
  /** ออเดอร์ใกล้กัน ก่อนกับหลังวันที่ลดคน ใช้คนต่างกันไหม */
  function like(D, cut) {
    var g = function (w) { return w.length ? { n: w.length, p: sum(w, function (x) { return x.p; }) / w.length, l: sum(w, function (x) { return x.s; }) / sum(w, function (x) { return x.p; }) } : null; };
    return bands(D).map(function (b) {
      var w = D.filter(function (x) { return ok(x) && x.s >= b[0] && x.s < b[1]; });
      return { b: b, a: cut ? g(w.filter(function (x) { return x.d < cut; })) : null, z: cut ? g(w.filter(function (x) { return x.d >= cut; })) : null };
    });
  }
  /**
   * เดาวันที่เริ่มลดคน: วันที่ "คนเทียบกับออเดอร์ของวันนั้น" หล่นชัดที่สุด (ข้างละ 14–45 วัน) · '' = ไม่ชัด
   * เทียบกับคนที่ควรมีตามออเดอร์ (เส้นตรงจากทุกวัน) ไม่ใช่จำนวนคนเฉย ๆ — ช่วงออเดอร์น้อยคนย่อมน้อยอยู่แล้ว
   */
  function guess(D) {
    var w = D.filter(ok), n = w.length, best = null;
    if (n < 28) return '';
    var ms = sum(w, function (x) { return x.s; }) / n, mp = sum(w, function (x) { return x.p; }) / n;
    var k = sum(w, function (x) { return (x.s - ms) * (x.p - mp); }) / (sum(w, function (x) { return (x.s - ms) * (x.s - ms); }) || 1);
    var r = w.map(function (x) { return x.p - (mp + k * (x.s - ms)); });
    var st = function (a) { var m = sum(a) / a.length; return { m: m, v: sum(a, function (x) { return (x - m) * (x - m); }) / (a.length - 1), n: a.length }; };
    for (var i = 14; i <= n - 14; i++) {
      var a = st(r.slice(Math.max(0, i - 45), i)), b = st(r.slice(i, i + 45)), t = (a.m - b.m) / Math.sqrt(a.v / a.n + b.v / b.n || 1);
      if (a.m - b.m > mp * 0.08 && t > 3 && (!best || t > best.t)) best = { t: t, d: w[i].d };
    }
    return best ? best.d : '';
  }
  /** คนยืนพื้นตั้งต้น: วันธรรมดาที่ค่อนข้างเบา ให้คนละไม่เกิน hi */
  function base0(D, t) { var w = D.filter(ok).slice(-90); return w.length ? Math.max(1, quant(w.map(function (x) { return Math.ceil(x.s / t.hi); }), 0.5)) : 1; }
  /** ถ้ามีคนยืนพื้น base แล้วเติม OS ให้ไม่เกินคนละ hi */
  function plan(D, base, t) {
    var w = D.filter(ok), p = w.map(function (x) { return Math.max(base, Math.ceil(x.s / t.hi)); }), c = function (f) { return w.filter(f).length; };
    return { n: w.length, was: sum(w, function (x) { return x.p; }), now: sum(p), call: p.filter(function (x) { return x > base; }).length,
      hot0: c(function (x) { return state(x, t) === 'hot'; }), low0: c(function (x) { return state(x, t) === 'low'; }), low1: w.filter(function (x, i) { return x.s / p[i] < t.lo; }).length };
  }
  /** รายสัปดาห์ (เริ่มจันทร์) + ช่วงที่แกว่งปกติจากสัปดาห์ก่อน cut: เฉลี่ย ± 2.66 × ช่วงขยับเฉลี่ย (แผนภูมิควบคุม XmR) */
  function weeks(D, cut) {
    var g = {}, k = [];
    D.filter(ok).forEach(function (x) { var w = monday(x.d); if (!g[w]) { g[w] = []; k.push(w); } g[w].push(x); });
    var a = k.map(function (w) {
      var v = g[w], P = sum(v, function (x) { return x.p; }), s = sum(v, function (x) { return x.s; });
      return { w: w, e: v[v.length - 1].d, n: v.length, l: s / P, s: s / v.length, p: P / v.length };
    }).filter(function (x) { return x.n >= 3; });
    var b = cut ? a.filter(function (x) { return x.e < cut; }) : a, r = { a: a, ok: b.length >= 8 };
    if (r.ok) {
      r.mean = sum(b, function (x) { return x.l; }) / b.length;
      var mr = sum(b.slice(1), function (x, i) { return Math.abs(x.l - b[i].l); }) / (b.length - 1);
      r.lo = r.mean - 2.66 * mr; r.hi = r.mean + 2.66 * mr;
    }
    return r;
  }
  /** วันติดกันยาวสุดตั้งแต่ cut ที่ต่อคนสูงกว่าเฉลี่ยก่อน cut (นับเฉพาะวันที่มีข้อมูล) */
  function run(D, cut) {
    var w = D.filter(ok), b = cut ? w.filter(function (x) { return x.d < cut; }) : [];
    if (b.length < 30) return null;
    var base = sum(b, function (x) { return x.s; }) / sum(b, function (x) { return x.p; }), best = null, c = [];
    w.filter(function (x) { return x.d >= cut; }).concat([null]).forEach(function (x) {
      if (x && load(x) > base) { c.push(x); return; }
      if (c.length >= 7 && (!best || c.length > best.n)) best = { n: c.length, from: c[0].d, to: c[c.length - 1].d };
      c = [];
    });
    return best ? { base: base, n: best.n, from: best.from, to: best.to } : null;
  }
  /** วันแรกหลังวันหยุดจริง ออเดอร์เป็นกี่เท่าของวันกลาง ๆ เดือนนั้น */
  function after(D) {
    var r = [];
    D.forEach(function (x, i) {
      var y = D[i + 1];
      if (!x.hol || !y || y.hol || !ok(y) || y.d !== addDays(x.d, 1)) return;
      r.push({ d: y.d, s: y.s, p: y.p, x: y.s / med(D.filter(function (z) { return ok(z) && z.d.slice(0, 7) === y.d.slice(0, 7); }).map(function (z) { return z.s; })) });
    });
    return r;
  }
  /** วันหยุดครั้งหน้าที่ไม่มีใครเข้ากะเลย ภายใน n วัน → {from, to, back วันแรกที่กลับมา, name} | null · ยังไม่มีตารางกะถึงวันนั้น = ดูจากรายการวันหยุด */
  function nextOff(data, today, n) {
    if (!isObj(data)) return null;
    var hs = Array.isArray(data.holidays) ? data.holidays : [], C = G.RosterCalc;
    var off = function (d) { var c = crewOf(data, d); return c === 0 || (c === null && C.isHol(hs, d)); };
    for (var i = 1; i <= n; i++) {
      var d = addDays(today, i);
      if (!off(d)) continue;
      var z = d; while (off(addDays(z, 1)) && z < addDays(d, 14)) z = addDays(z, 1);
      return { from: d, to: z, back: addDays(z, 1), name: C.holName(hs, d) || '' };
    }
    return null;
  }
  /** งานต่อคนกับเวลาเลิกของเดือน 3 ช่วง: ไม่เกินเป้า · เกินไม่ถึง 20 · เกินกว่านั้น */
  function late(D, m, t) {
    var z = D.filter(function (x) { return ok(x) && x.over !== null && (!m || x.d.slice(0, 7) === m); });
    var rows = [['ไม่เกิน ' + t.hi, 0, t.hi], [t.hi + '–' + (t.hi + 20), t.hi, t.hi + 20], ['เกิน ' + (t.hi + 20), t.hi + 20, Infinity]].map(function (b) {
      var q = z.filter(function (x) { return load(x) > b[1] && load(x) <= b[2]; }), g = q.filter(function (x) { return x.over > 0; });
      return { n: b[0], of: q.length, late: g.length, avg: g.length ? sum(g, function (x) { return x.over; }) / g.length : 0 };
    });
    return { n: z.length, rows: rows, late: rows[1].late + rows[2].late, of: rows[1].of + rows[2].of };
  }

  G.TeamKpi = {
    MON: MON, FEW: FEW, KEYS: KEYS, DEF: DEF, isDate: isDate, isMonth: isMonth, addDays: addDays, lastDay: lastDay, nextMonth: nextMonth,
    name: name, full: full, dn: dn, ok: ok, load: load, sum: sum, med: med, mk: mk,
    appDays: appDays, errs: errs, oldDays: oldDays, merge: merge, cfgOf: cfgOf, goalOk: goalOk, tg: tg, setGoals: setGoals,
    months: months, state: state, month: month, bands: bands, like: like, guess: guess, base0: base0, plan: plan, weeks: weeks, run: run, after: after, nextOff: nextOff, late: late,
  };
})(typeof window !== 'undefined' ? window : globalThis);
