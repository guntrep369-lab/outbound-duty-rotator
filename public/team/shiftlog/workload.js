/**
 * @file workload.js — ⚖️ ภาระงาน (แท็บในสมุดกะ เห็นเฉพาะหัวหน้า) กระดาษ A4 หนึ่งแผ่นไว้คุยกับเจ้านายว่าคนพอดีกับงานไหม
 *
 * คิดจากของที่ทีมกรอกอยู่แล้ว (doneMonth: ออเดอร์ของวัน คนทำงานทุกกะ เวลาเลิก OT) + ออเดอร์ส่งไม่ทันที่ตอบตอนปิดกะสุดท้าย (missOf)
 *   ภาระ = ออเดอร์ของวัน ÷ คนทำงานทุกกะของวันนั้น · เลิกช้า = กะสุดท้ายของวันเลิกเกินเวลากะ
 *   edge = ภาระเท่าไรที่แยกวันเลิกช้ากับวันเลิกทันได้ชัดสุด (ทีละ 10) · ค่าตั้งต้น วันเบา lo = edge − 10 · วันหนัก hi = edge + 10
 * ทางเลือกให้เจ้านายติ๊ก: ก แบบเดิม · ข ย้ายคนให้ภาระอยู่ระหว่าง lo–hi · ค ออเดอร์ ÷ lo = จำนวนคน
 *   คิดย้อนหลังกับทุกวันของเดือน ไม่ให้ต่ำกว่าคนขั้นต่ำในตารางกะ (floor) · หน่วยเป็น คน-วัน ของ OS เสริม
 * วันที่ไม่นับ: ไม่ได้กรอกออเดอร์ · ยอดน่าจะพิมพ์ผิด (oddDates) · ไม่มีคนทำงาน · วันนี้ที่ยังไม่ปิดกะสุดท้าย
 * ค่าแรง / คนออก / ก่อนลดคน หน้าเก็บในเครื่องนี้ ไม่ส่งขึ้นแอปทีม
 *
 * ไฟล์นี้คิดกับประกอบข้อความ (HTML / SVG) อย่างเดียว ไม่แตะหน้า · โหลดต่อจาก request.js · เปิดเป็น window.ShiftLoad
 */
(function (G) {
  'use strict';

  var MIN_DAYS = 5, LO = 100, HI = 120, WEEKS = 21, OT_MIN = 15;   // OT_MIN = เลิกเกินกี่นาทีขึ้นไปถึงควรมี OT
  var OK = '#257de0', LATE = '#f47230', INK = '#17203A', SUB = '#55607A', GRID = '#E3E7F0';
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  function Q() { return G.ShiftRequest; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sum(a, f) { return a.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function num(v, dp) { var p = Math.pow(10, dp || 0); return (Math.round(v * p) / p).toLocaleString('en-US'); }
  function dText(d) { return +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1]; }
  /** วันที่หลายวันในเดือนเดียวกัน → "2, 3, 14 ธ.ค." */
  function dList(a) { return a.length ? a.map(function (d) { return +d.slice(8); }).join(', ') + ' ' + MON[+a[0].slice(5, 7) - 1] : ''; }
  function dur(m) { m = Math.round(m); return m < 60 ? m + ' นาที' : Math.floor(m / 60) + ' ชม.' + (m % 60 ? ' ' + m % 60 + ' นาที' : ''); }
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; var h = Math.floor(m / 60), n = m % 60; return (h < 10 ? '0' : '') + h + ':' + (n < 10 ? '0' : '') + n; }

  /**
   * วันละแถว พร้อมกะสุดท้าย — rows = แถวของ doneMonth · opt: {from, to, today, last(d) → รหัสกะสุดท้าย, miss(d) → จำนวน | null}
   * why = เหตุที่ไม่นับ: '' นับ · 'none' ไม่ได้กรอกออเดอร์ · 'odd' ยอดน่าจะพิมพ์ผิด · 'wait' วันนี้ยังไม่จบ / ไม่มีคนทำงาน
   */
  function daily(rows, opt) {
    var ds = Q().past(rows, opt.from, opt.to), odd = Q().oddDates(ds), fin = {};
    (rows || []).forEach(function (r) { if (opt.last(r.date) === r.shift) fin[r.date] = r; });
    return ds.map(function (d) {
      var f = fin[d.date], x = { date: d.date, orders: d.orders, people: d.people, extra: d.extra, ot: d.ot,
        time: f ? f.time : '', over: f && f.over !== undefined ? f.over : null, finish: f ? f.finish : null, end: f ? f.end : '', name: f ? f.name : '',
        lateOt: d.shifts.some(function (s) { return s.over >= OT_MIN; }), miss: opt.miss ? opt.miss(d.date) : null };
      x.why = !(d.people > 0) || (d.date === opt.today && x.over === null) ? 'wait' : !(d.orders > 0) ? 'none' : odd.indexOf(d.date) >= 0 ? 'odd' : '';
      x.load = x.why ? null : d.orders / d.people;
      return x;
    });
  }

  /** เส้นแบ่งภาระ — วันเลิกช้าอยู่เหนือเส้นมากสุด วันเลิกทันอยู่เหนือเส้นน้อยสุด · ข้อมูลน้อย / แยกไม่ชัด = null */
  function edgeOf(days) {
    var ds = days.filter(function (d) { return d.over !== null; }), late = ds.filter(function (d) { return d.over > 0; }).length, ok = ds.length - late, best = null;
    if (late < 3 || ok < 3) return null;
    var top = Math.max.apply(null, ds.map(function (d) { return d.load; }));
    for (var v = 10; v < top; v += 10) {
      var up = ds.filter(function (d) { return d.load > v; }), ul = up.filter(function (d) { return d.over > 0; }).length;
      if (up.length < 3 || ds.length - up.length < 3) continue;
      var j = ul / late - (up.length - ul) / ok;
      if (!best || j > best.j + 1e-9) best = { at: v, n: up.length, late: ul, j: j };
    }
    return best && best.j >= 0.4 ? best : null;
  }

  /** คนที่ต้องมี − คนที่มา ถ้าให้คนละ rate ออเดอร์ (ไม่ต่ำกว่า floor) — บวก = ขาด ลบ = เกิน */
  function gap(d, rate, floor) { return Math.max(floor || 0, Math.round(d.orders / rate)) - d.people; }
  /** ทาง ข: วันเบากว่า lo ลดคน · วันหนักกว่า hi เพิ่มคน · ระหว่างนั้นไม่แตะ */
  function gapMix(d, lo, hi, floor) { var a = gap(d, lo, floor), b = gap(d, hi, floor); return a < 0 ? a : b > 0 ? b : 0; }
  function plan(days, f) {
    var p = { up: 0, dn: 0, net: 0 };
    days.forEach(function (d) { var g = f(d); if (g > 0) p.up += g; else p.dn -= g; });
    p.net = p.up - p.dn;
    return p;
  }

  /**
   * สองวันที่งานใกล้กัน (ออเดอร์ต่างไม่เกิน 10%) แต่คนต่างกันอย่างน้อย 20% และวันคนน้อยเลิกช้ากว่า
   * เอาคู่ที่เลิกต่างกันมากสุด โดยวันงานเยอะสำคัญกว่า · คืน {few, many} | null
   */
  function pairOf(days) {
    var ds = days.filter(function (d) { return d.over !== null; }), best = null;
    ds.forEach(function (a) {
      ds.forEach(function (b) {
        if (a.people * 1.2 > b.people || Math.abs(a.orders - b.orders) > Math.max(a.orders, b.orders) * 0.1 || a.over <= b.over) return;
        var s = (a.over - b.over) * a.orders;
        if (!best || s > best.s) best = { s: s, few: a, many: b };
      });
    });
    return best ? { few: best.few, many: best.many } : null;
  }

  /**
   * ก่อน / หลังวันที่เริ่มลดคน ฝั่งละ 3 สัปดาห์ — เฉลี่ยต่อวันที่มีคนทำงาน · typed = {people, orders} ของก่อนลดคนที่หัวหน้าพิมพ์เอง
   * คืน {a: ก่อน, b: หลัง} แต่ละฝั่ง {from, to, n, extra, people, orders, load} (null = ไม่มีข้อมูล)
   */
  function around(rows, cut, today, typed) {
    var A = Q().addDays, last = A(today, -1), odd = Q().oddDates(Q().past(rows, A(cut, -WEEKS), A(cut, WEEKS - 1)));
    var side = function (from, to) {
      if (to > last) to = last;
      var ds = from > to ? [] : Q().past(rows, from, to).filter(function (d) { return d.people > 0; }), od = ds.filter(function (d) { return d.orders > 0 && odd.indexOf(d.date) < 0; });
      return { from: from, to: to, n: ds.length, extra: ds.length ? r1(sum(ds, function (d) { return d.extra; }) / ds.length) : null,
        people: ds.length ? r1(sum(ds, function (d) { return d.people; }) / ds.length) : null,
        orders: od.length ? Math.round(sum(od, function (d) { return d.orders; }) / od.length) : null };
    };
    var a = side(A(cut, -WEEKS), A(cut, -1)), b = side(cut, A(cut, WEEKS - 1));
    if (typed && typed.people > 0) a.people = typed.people;
    if (typed && typed.orders > 0) a.orders = typed.orders;
    [a, b].forEach(function (s) { s.load = s.people && s.orders ? Math.round(s.orders / s.people) : null; });
    return { a: a, b: b };
  }

  /**
   * ทั้งหมดของกระดาษ — opt: ของ daily() + {floor, lo, hi (ว่าง = คิดให้), osRate, otRate, left, pair: [วันคนน้อย, วันคนมาก], around}
   */
  function model(rows, opt) {
    var all = daily(rows, opt), use = all.filter(function (d) { return !d.why; }), fl = opt.floor || 0, e = edgeOf(use);
    var lo = opt.lo > 0 ? opt.lo : e ? e.at - 10 : LO, hi = opt.hi > 0 ? opt.hi : e ? e.at + 10 : HI;
    if (hi <= lo) hi = lo + 10;
    use.forEach(function (d) { d.gap = gapMix(d, lo, hi, fl); });
    var end = use.filter(function (d) { return d.over !== null; }), late = end.filter(function (d) { return d.over > 0; });
    var fits = function (d) { return Math.round(d.orders / lo) <= d.people; };
    var heavy = use.filter(function (d) { return !fits(d); }), hm = heavy.filter(function (d) { return d.miss !== null; });
    var mid = end.filter(function (d) { return !fits(d) && Math.round(d.orders / hi) <= d.people; }), easy = end.filter(fits);
    var one = function (k) { var v = end.map(function (d) { return d[k]; }); return v.length && v.every(function (x) { return x === v[0]; }) ? v[0] : ''; };
    var by = function (d) { return use.filter(function (x) { return x.date === d; })[0]; };
    var pk = opt.pair && by(opt.pair[0]) && by(opt.pair[1]) ? { few: by(opt.pair[0]), many: by(opt.pair[1]) } : null;
    return {
      all: all, days: use, none: all.filter(function (d) { return d.why === 'none'; }), odd: all.filter(function (d) { return d.why === 'odd'; }),
      nobody: all.filter(function (d) { return !(d.people > 0) && d.orders > 0 && d.date !== opt.today; }),
      ready: use.length >= MIN_DAYS && end.length >= MIN_DAYS, min: MIN_DAYS,
      orders: sum(use, function (d) { return d.orders; }), extra: sum(use, function (d) { return d.extra; }),
      name: one('name') || 'กะสุดท้าย', end: one('end'), edge: e, lo: lo, hi: hi, auto: !(opt.lo > 0) && !(opt.hi > 0), floor: fl,
      late: { n: late.length, of: end.length, worst: late.slice().sort(function (a, b) { return b.over - a.over; })[0] || null },
      mix: plan(use, function (d) { return d.gap; }), full: plan(use, function (d) { return gap(d, lo, fl); }),
      heavy: { n: heavy.length, short: sum(heavy, function (d) { return Math.max(0, gap(d, lo, fl)); }), ot: r1(sum(heavy, function (d) { return d.ot; })),
        noOt: heavy.filter(function (d) { return d.lateOt && !d.ot; }).map(function (d) { return d.date; }),
        night: heavy.filter(function (d) { return d.finish > 1440; }).length,
        miss: hm.length ? sum(hm, function (d) { return d.miss; }) : null, missDays: hm.length },
      expMix: mid.length ? { n: mid.length, avg: Math.max(0, sum(mid, function (d) { return d.over; }) / mid.length) } : null,
      expFull: easy.length ? { n: easy.length, ok: easy.filter(function (d) { return d.over <= 0; }).length } : null,
      pair: pk || pairOf(use), osRate: opt.osRate > 0 ? opt.osRate : 0, otRate: opt.otRate > 0 ? opt.otRate : 0,
      left: typeof opt.left === 'number' && opt.left >= 0 ? opt.left : null, around: opt.around || null,
    };
  }

  /* ── กราฟ (SVG) ── */
  function txt(x, y, s, o) { return '<text x="' + r1(x) + '" y="' + r1(y) + '" font-size="' + ((o && o.px) || 11.5) + '" fill="' + ((o && o.c) || SUB) + '"' + (o && o.a ? ' text-anchor="' + o.a + '"' : '') + '>' + esc(s) + '</text>'; }
  function ln(x1, y1, x2, y2, c, more) { return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + c + '"' + (more || '') + '/>'; }
  /** จุดละวัน: ภาระ × เลิกเกินกี่นาที · กลมฟ้า = เลิกทัน ข้าวหลามตัดส้ม = เลิกช้า · ph = จอมือถือ */
  function dots(m, ph) {
    var ds = m.days.filter(function (d) { return d.over !== null; }), W = ph ? 358 : 690, H = ph ? 250 : 212, L = ph ? 40 : 46, R = ph ? 8 : 12, T = 10, B = 34;
    if (!ds.length) return '';
    var xs = ds.map(function (d) { return d.load; }), ys = ds.map(function (d) { return d.over; });
    var x0 = Math.floor(Math.min.apply(null, xs) / 10) * 10 - 4, x1 = Math.max.apply(null, xs) + 6;
    var y0 = Math.min(0, Math.min.apply(null, ys)) - 15, y1 = Math.max(60, Math.max.apply(null, ys)) + 15;
    var X = function (v) { return L + (v - x0) / (x1 - x0) * (W - L - R); }, Y = function (v) { return T + (y1 - v) / (y1 - y0) * (H - T - B); }, s = '';
    var e = m.end ? +m.end.slice(0, 2) * 60 + +m.end.slice(3) : null, step = y1 - y0 > 480 ? 120 : 60;
    if (m.edge) s += '<rect x="' + r1(X(m.edge.at)) + '" y="' + T + '" width="' + r1(W - R - X(m.edge.at)) + '" height="' + (H - T - B) + '" fill="' + LATE + '" opacity=".08"/>';
    for (var v = Math.ceil(y0 / step) * step; v <= y1; v += step) {
      s += ln(L, Y(v), W - R, Y(v), v ? GRID : SUB, v ? '' : ' stroke-width="1.4" stroke-dasharray="6 4"') + txt(L - 6, Y(v) + 4, e !== null ? clock(e + v) : v ? (v > 0 ? '+' : '−') + Math.abs(v) / 60 + ' ชม.' : 'ตามกะ', { a: 'end' });
    }
    s += txt(W - R - 4, Y(0) + 15, 'เวลาเลิกตามกะ', { a: 'end' });
    var xs2 = x1 - x0 > (ph ? 70 : 160) ? (ph && x1 - x0 > 130 ? 40 : 20) : 10;
    for (v = Math.ceil(x0 / xs2) * xs2; v <= x1; v += xs2) s += txt(X(v), H - B + 16, v, { a: 'middle' });
    s += txt((L + W - R) / 2, H - 3, 'ออเดอร์ต่อคนต่อวัน', { a: 'middle' });
    ds.forEach(function (d) {
      var x = r1(X(d.load)), y = r1(Y(d.over)), tip = '<title>' + esc(dText(d.date) + ' · ' + num(d.orders) + ' ออเดอร์ · ' + d.people + ' คน · เลิก ' + d.time) + '</title>';
      s += d.over > 0 ? '<rect x="' + r1(x - 5) + '" y="' + r1(y - 5) + '" width="10" height="10" transform="rotate(45 ' + x + ' ' + y + ')" fill="' + LATE + '" stroke="#fff" stroke-width="1.5">' + tip + '</rect>'
        : '<circle cx="' + x + '" cy="' + y + '" r="5.6" fill="' + OK + '" stroke="#fff" stroke-width="1.5">' + tip + '</circle>';
    });
    // ป้ายชื่อ: วันที่ใช้เทียบ → เลิกช้าสุด → เลิกเร็วสุด → ออเดอร์เยอะสุด · ชนจุดหรือป้ายอื่น ไม่ใส่
    var box = ds.map(function (d) { return [X(d.load) - 7, Y(d.over) - 7, X(d.load) + 7, Y(d.over) + 7, d.date]; }), done = {};
    var top = function (f) { return ds.slice().sort(function (a, b) { return f(b) - f(a); })[0]; };
    [m.pair && m.pair.few, m.pair && m.pair.many, top(function (d) { return d.over; }), top(function (d) { return -d.over; }), top(function (d) { return d.orders; }), top(function (d) { return d.load; })].forEach(function (d) {
      if (!d || d.over === null || done[d.date]) return;
      var t = dText(d.date) + ' · ' + d.people + ' คน', w = t.length * 6, x = X(d.load), y = Y(d.over);
      [[x + 10, 'start'], [x - 10, 'end']].some(function (p) {
        var a = p[1] === 'start' ? p[0] : p[0] - w, b = [a, y - 8, a + w, y + 8, d.date];
        if (a < L || a + w > W - 2 || box.some(function (o) { return o[4] !== d.date && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; })) return false;
        box.push([b[0], b[1], b[2], b[3], '']); done[d.date] = 1;
        s += txt(p[0], y + 4, t, { a: p[1], c: INK });
        return true;
      });
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc('ออเดอร์ต่อคนของแต่ละวัน เทียบกับเวลาเลิก' + m.name + ' — ' + edgeText(m)) + '">' + s + '</svg>';
  }
  /** แท่งละวัน: เกิน (ขึ้น ฟ้า) / ขาด (ลง ส้ม) กี่คน ตามทาง ข */
  function bars(m) {
    var ds = m.days, W = 360, w = (W - 4) / ds.length, hi = Math.max.apply(null, ds.map(function (d) { return Math.max(0, -d.gap); })), lo = Math.max.apply(null, ds.map(function (d) { return Math.max(0, d.gap); }));
    var k = Math.min(7, 66 / Math.max(1, hi + lo)), mid = 16 + hi * k, H = mid + lo * k + 32, s = ln(2, mid, W - 2, mid, SUB), px = ds.length > 22 ? 8.5 : 10;
    ds.forEach(function (d, i) {
      var x = 2 + i * w + w * 0.1, bw = w * 0.8, h = Math.abs(d.gap) * k, c = x + bw / 2;
      if (d.gap) s += '<rect x="' + r1(x) + '" y="' + r1(d.gap > 0 ? mid + 1 : mid - 1 - h) + '" width="' + r1(bw) + '" height="' + r1(h) + '" rx="1.5" fill="' + (d.gap > 0 ? LATE : OK) + '"/>' + txt(c, d.gap > 0 ? mid + h + 12 : mid - h - 5, Math.abs(d.gap), { a: 'middle', c: INK, px: px });
      s += txt(c, H - 2, +d.date.slice(8), { a: 'middle', px: px });
    });
    return '<svg viewBox="0 0 ' + W + ' ' + r1(H) + '" role="img" aria-label="' + esc('วันเบาคนเกินรวม ' + m.mix.dn + ' คน-วัน วันหนักคนขาดรวม ' + m.mix.up + ' คน-วัน') + '">' + s + '</svg>';
  }

  /* ── ข้อความ ── */
  function edgeText(m) {
    var e = m.edge;
    if (!e) return m.late.n ? m.name + 'เลิกเกินเวลา ' + m.late.n + ' ใน ' + m.late.of + ' วัน' : m.name + 'เลิกทันเวลาทุกวัน (' + m.late.of + ' วัน)';
    return 'เกิน ' + e.at + ' ออเดอร์ต่อคน ' + m.name + 'เลิกเกินเวลา' + (e.late === e.n ? 'ทุกวัน' : '') + ' (' + e.late + ' ใน ' + e.n + ' วัน)';
  }
  function head(m) {
    var p = m.mix;
    return p.up && p.dn ? ['ขอจัดคนตามยอดออเดอร์:', 'ลดวันเบา เพิ่มวันหนัก'] : p.up ? ['ขอเพิ่มคนในวันที่ออเดอร์เยอะ'] : p.dn ? ['วันเบามีคนเกิน', 'วันหนักคนพอ'] : ['เดือนนี้คนพอดีกับงาน'];
  }
  function lead(m) {
    var p = m.mix, b = function (n) { return '<b>' + num(n) + '</b> คน-วัน'; }, s = 'ใน ' + m.days.length + ' วันที่มีข้อมูล ';
    if (!p.up && !p.dn) return s + 'ภาระอยู่ระหว่าง ' + m.lo + '–' + m.hi + ' ออเดอร์ต่อคนทุกวัน';
    s += [p.dn ? 'วันเบามีคนเกิน ' + b(p.dn) : '', p.up ? 'วันหนักคนขาด ' + b(p.up) : ''].filter(Boolean).join(' ');
    if (p.up && m.late.worst) s += ' เลิกช้าสุด ' + esc(m.late.worst.time) + ' น.';
    s += p.up && p.dn ? ' ถ้าย้ายคนให้ถูกวัน จะใช้ OS ' : ' ถ้าปรับตามยอด จะใช้ OS ';
    return s + (p.net > 0 ? 'เพิ่ม ' + b(p.net) : p.net < 0 ? 'น้อยลง ' + b(-p.net) : 'เท่าเดิม') + (m.extra ? ' จากที่ใช้อยู่ ' + b(m.extra) : '');
  }
  /** คน-วัน × ค่า OS ÷ ออเดอร์ — ไม่ได้ใส่ค่าแรง = null */
  function perOrder(m, net) { return m.osRate && m.orders ? net * m.osRate / m.orders : null; }

  var WAIT = '<span class="wl-wait">รอตัวเลข</span>';
  function row(l, v, wait) { return '<tr' + (wait ? ' class="wl-w"' : '') + '><td>' + l + '</td><td>' + v + '</td></tr>'; }
  function bad(s) { return '<b class="l">' + s + '</b>'; }

  /**
   * กระดาษทั้งแผ่น (HTML) — บนจอกับตอนพิมพ์เป็นชิ้นเดียวกัน · ช่องที่ยังไม่มีตัวเลขขึ้น "รอตัวเลข" บนจอ แต่ไม่พิมพ์ออกมา (.wl-w)
   * o = {title: 'ธันวาคม 2569', span: '1–23 ธ.ค.', made: 'วันที่ทำ', skip: ข้อความวันที่ไม่นับ}
   */
  function sheet(m, o) {
    if (!m.ready) return '<div class="wl-few">ยังทำกระดาษไม่ได้ — ต้องมีวันที่กรอกออเดอร์และกดปิดกะสุดท้ายแล้วอย่างน้อย ' + m.min + ' วัน (เดือนนี้ ' + m.days.filter(function (d) { return d.over !== null; }).length + ' วัน)</div>';
    var h = m.heavy, P = m.pair, A = m.around, money = m.osRate > 0, s = '';
    s += '<div class="wl-top"><span>ทีม Outbound · ' + esc(o.title) + '</span><span>' + esc(o.made) + '</span></div>' +
      '<h3 class="wl-h1">' + head(m).map(function (t) { return '<span>' + t + '</span>'; }).join(' ') + '</h3><p class="wl-lead">' + lead(m) + '</p>';
    s += '<section><h4>' + esc(edgeText(m)) + '</h4><div class="wl-key"><span><i></i>เลิกทัน</span><span><i class="l"></i>เลิกเกินเวลา</span><span>จุดละ 1 วัน</span></div>' +
      '<div class="wl-wide">' + dots(m) + '</div><div class="wl-ph">' + dots(m, true) + '</div></section>';
    s += '<section class="wl-two"><div><h4>คนเกินในวันเบา ขาดในวันหนัก</h4><div class="wl-key"><span><i class="b"></i>เกิน (ต่ำกว่า ' + m.lo + ' ต่อคน)</span><span><i class="b l"></i>ขาด (เกิน ' + m.hi + ' ต่อคน)</span></div>' + bars(m) + '</div>';
    if (P) {
      var td = function (k) { return '<td>' + k(P.many) + '</td><td>' + bad(k(P.few)) + '</td>'; };
      s += '<div><h4>งานใกล้กัน คนน้อยกว่า เลิกดึกกว่า</h4><table><thead><tr><th></th><th>' + dText(P.many.date) + '</th><th>' + dText(P.few.date) + '</th></tr></thead><tbody>' +
        '<tr><td>ออเดอร์</td><td>' + num(P.many.orders) + '</td><td>' + num(P.few.orders) + '</td></tr>' +
        '<tr><td>คนทำงาน</td>' + td(function (d) { return d.people; }) + '</tr>' +
        '<tr><td>' + esc(m.name) + 'เลิก' + (m.end ? ' (ตามกะ ' + esc(m.end) + ')' : '') + '</td>' + td(function (d) { return esc(d.time) || '—'; }) + '</tr>' +
        '<tr><td>OT (ชม.)</td>' + td(function (d) { return d.ot ? num(d.ot, 1) : 'ไม่ได้ลง'; }) + '</tr></tbody></table></div>';
    }
    s += '</section><section class="wl-two">';
    s += '<div><h4>' + h.n + ' วันที่เกิน ' + m.lo + ' ออเดอร์ต่อคน แลกกับอะไรไป</h4><table><tbody>' +
      row('ประหยัด OS (เทียบ ' + m.lo + ' ต่อคน)', num(h.short) + ' คน-วัน' + (money ? ' · ' + num(h.short * m.osRate) + ' บาท' : '')) +
      row('จ่าย OT' + (h.noOt.length ? ' <small>(ยังขาด ' + h.noOt.length + ' วันที่ไม่ได้ลง)</small>' : ''), num(h.ot, 1) + ' ชม.' + (m.otRate ? ' · ' + num(h.ot * m.otRate) + ' บาท' : '')) +
      row(esc(m.name) + 'เลิกหลังเที่ยงคืน', h.night ? bad(h.night + ' คืน') : '0 คืน') +
      row('ออเดอร์ที่ส่งไม่ทัน' + (h.miss !== null && h.missDays < h.n ? ' <small>(ตอบแล้ว ' + h.missDays + ' ใน ' + h.n + ' วัน)</small>' : ''), h.miss === null ? WAIT : h.miss ? bad(num(h.miss) + ' ออเดอร์') : '0 ออเดอร์', h.miss === null) +
      row('คนลาออกหรือย้ายตั้งแต่ลดคน', m.left === null ? WAIT : m.left ? bad(num(m.left) + ' คน') : '0 คน', m.left === null) + '</tbody></table></div>';
    if (A) {
      var sp = function (x) { return dText(x.from) + '–' + dText(x.to); };
      var ab = function (l, k, dp, up) { var a = A.a[k], b = A.b[k], w = a === null || b === null; return '<tr' + (w ? ' class="wl-w"' : '') + '><td>' + l + '</td><td>' + (a === null ? WAIT : num(a, dp)) + '</td><td>' + (b === null ? WAIT : !w && (up ? b > a : b < a) ? bad(num(b, dp)) : num(b, dp)) + '</td></tr>'; };
      s += '<div><h4>ก่อนและหลังลดคน</h4><table><thead><tr><th>เฉลี่ยต่อวัน</th><th>' + sp(A.a) + '</th><th>' + sp(A.b) + '</th></tr></thead><tbody>' +
        ab('OS เสริมที่มา', 'extra', 1) + ab('คนทั้งหมด', 'people', 1) + ab('ออเดอร์', 'orders', 0, true) + ab('ออเดอร์ต่อคน', 'load', 0, true) + '</tbody></table></div>';
    }
    s += '</section><section><h4>ทางเลือก</h4><div class="wl-sx"><table class="wl-opt"><thead><tr><th>เลือก</th><th>วิธีจัดคน</th><th>OS เทียบที่ใช้จริง</th>' + (money ? '<th>ค่า OS ต่อออเดอร์</th>' : '') + '<th>ผลที่ต้องรับได้</th></tr></thead><tbody>';
    var sg = function (n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n)); };
    var opt = function (ch, name, how, net, res, pick) {
      var c = perOrder(m, net);
      return '<tr' + (pick ? ' class="pick"' : '') + '><td><span class="wl-box"></span>' + ch + '</td><td><b>' + name + '</b><small>' + how + '</small></td><td>' + (net ? sg(net) + ' คน-วัน' : 'เท่าเดิม') + '</td>' +
        (money ? '<td>' + (net ? (c > 0 ? '+' : '−') + Math.abs(c).toFixed(2) + ' บาท' : '0') + '</td>' : '') + '<td>' + res + '</td></tr>';
    };
    var fl = m.floor ? ' ไม่ต่ำกว่า ' + m.floor + ' คน' : '';
    s += opt('ก', 'แบบเดิม', 'จำนวน OS แล้วแต่ที่ได้', 0, m.late.n ? 'เลิกเกินเวลา ' + m.late.n + ' ใน ' + m.late.of + ' วัน ช้าสุด ' + esc(m.late.worst.time) : 'เลิกทันทุกวัน') +
      opt('ข', 'ย้ายคนตามยอด', m.lo + '–' + m.hi + ' ออเดอร์ต่อคน' + fl, m.mix.net, m.expMix ? (m.expMix.avg > 0 ? 'วันหนักยังเลิกเกินเฉลี่ย ' + dur(m.expMix.avg) : 'วันหนักเลิกทัน') + ' <small>ดูจาก ' + m.expMix.n + ' วันจริง</small>' : 'ยังไม่มีวันจริงให้เทียบ', true) +
      opt('ค', 'เพิ่มคนให้เลิกทัน', 'ออเดอร์ ÷ ' + m.lo + ' = จำนวนคน' + fl, m.full.net, m.expFull ? 'เคยเลิกทัน ' + m.expFull.ok + ' ใน ' + m.expFull.n + ' วัน' : 'ยังไม่มีวันจริงให้เทียบ');
    s += '</tbody></table></div></section>' +
      '<div class="wl-ask"><p><b>ขอทดลองทาง ข 1 เดือน</b> แล้วรายงานผลทุกสัปดาห์: คนที่ใช้ เวลาเลิก OT และออเดอร์ที่ส่งไม่ทัน</p><div class="wl-sign">ผู้อนุมัติ ______________________<br>วันที่ _________________________</div></div>' +
      '<p class="wl-foot">ที่มา: สมุดกะและตารางกะของทีม นับ ' + m.days.length + ' วัน (' + esc(o.span) + ')' + (o.skip ? ' ' + esc(o.skip) : '') +
      ' · คน = พนักงาน + OS ประจำ + OS เสริมที่มาจริง ทุกกะ · ทาง ข และ ค คิดย้อนหลังจากยอดจริง ใช้จริงต้องคาดยอดล่วงหน้า' + (money ? ' · ค่า OS ' + num(m.osRate) + ' บาท/คน/วัน' : '') + (m.otRate ? ' · OT ' + num(m.otRate) + ' บาท/ชม.' : '') + '</p>';
    return s;
  }

  G.ShiftLoad = {
    MIN_DAYS: MIN_DAYS, WEEKS: WEEKS, daily: daily, edgeOf: edgeOf, gap: gap, gapMix: gapMix, pairOf: pairOf, around: around, model: model,
    dots: dots, bars: bars, edgeText: edgeText, head: head, lead: lead, perOrder: perOrder, sheet: sheet, dText: dText, dList: dList,
  };
})(typeof window !== 'undefined' ? window : this);
