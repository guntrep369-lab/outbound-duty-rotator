/**
 * @file stats-core.js — ตัวคิดเลขของหน้าสถิติยอดส่ง (ไม่แตะหน้าจอ)
 *
 * V[ชุด][ปี พ.ศ.][0..11] = {v ออเดอร์, src 'file' | 'app', upto นับถึงวันที่ (ยังไม่จบ), miss [วันที่ขาดยอด]} หรือ null
 *   parse(csv)            อ่านไฟล์ report Promotion ของหัวหน้าเดิม → {V, n ช่องที่มีเลข, t จำนวนตาราง}
 *   pack(V) / unpack(s)   แปลงไป-กลับกับที่เก็บใน kpi/promo ({ชุด: {ปี: [เลข 12 ช่อง]}}) — เก็บเฉพาะเลขจากไฟล์ ของแอปคิดใหม่ทุกครั้ง
 *   dayMap(log, old)      ยอดรายวัน {n: {วัน: ออเดอร์}, off: {วัน: 1}} — สมุดกะ (orders-<วัน>) ชนะไฟล์ KPI เดิม (kpi/old)
 *   fill(V, X)            เติมช่องที่ไฟล์ไม่มีจากยอดรายวัน → {V, daily ยอดเดือนไว้เทียบกับไฟล์, norm ออเดอร์ของวันปกติ}
 *   guess(V, ชุด, ปี, ช่อง) คาดยอดครั้งหน้า · odd(V, daily, ok) ช่องที่ควรเช็ก · coming(V, วันนี้, n) โปรที่กำลังมา
 *
 * กติกานับ พิสูจน์กับยอดรายวัน ก.ค.–พ.ย. 2569 แล้ว: นับเฉพาะวันที่มีการส่งของ ข้ามวันหยุด
 *   เลขเบิ้ล 4 วันส่งของนับจากวันโปร (หัวตารางเดิมเขียน 5 วัน แต่เลขตรงกับ 4) · 15–16 = 2 · 25–26 = 2 · 28–30 = 3 และไม่ข้ามเดือน (ก.พ. จึงเหลือ 1–2 วัน)
 *
 * โหลดเป็น classic script เปิดเป็น window.StatsCore
 */
(function (G) {
  'use strict';

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var MONF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var ENG = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // box = กล่องหนึ่งใบบนฉากคือกี่ออเดอร์ · days = กี่วันส่งของ (0 = ทั้งเดือน) · day = เริ่มวันที่เท่าไร (ไม่มี = วันเลขเบิ้ล)
  var SETS = [
    { k: 'm', n: 'ทั้งเดือน', s: 'ทั้งเดือน', box: 5000, days: 0, say: 'ทั้งเดือน', u: 'เดือน', lab: function (i) { return MON[i]; }, full: function (i) { return MONF[i]; } },
    { k: 'd', n: 'โปรเลขเบิ้ล', s: 'เลขเบิ้ล', box: 1000, days: 4, say: 'โปรเลขเบิ้ล', u: 'โปร', lab: function (i) { return (i + 1) + '.' + (i + 1); }, full: function (i) { return 'โปร ' + (i + 1) + '.' + (i + 1); } },
    { k: 'mid', n: 'กลางเดือน 15–16', s: '15–16', box: 500, days: 2, day: 15, say: 'โปรกลางเดือน', u: 'โปร', lab: function (i) { return '15.' + (i + 1); }, full: function (i) { return '15–16 ' + MON[i]; } },
    { k: 'pay', n: 'เงินเดือนออก 25–26', s: '25–26', box: 500, days: 2, day: 25, say: 'โปรเงินเดือนออก 25–26', u: 'โปร', lab: function (i) { return '25.' + (i + 1); }, full: function (i) { return '25–26 ' + MON[i]; } },
    { k: 'end', n: 'ปลายเดือน 28–30', s: '28–30', box: 500, days: 3, day: 28, say: 'โปรปลายเดือน 28–30', u: 'โปร', lab: function (i) { return '28.' + (i + 1); }, full: function (i) { return '28–30 ' + MON[i]; } }];
  var FLOOR = 0.15;      // วันที่ยอดไม่ถึง 15% ของวันกลาง ๆ = วันหยุดที่มียอดหลุดมา ไม่ใช่วันส่งของ
  var LATE = 12;         // โปรที่คร่อมวันหยุดยาว หาวันส่งของต่อได้ไม่เกินกี่วัน

  function S(k) { return SETS.filter(function (s) { return s.k === k; })[0]; }
  function isDate(d) { return typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d); }
  function p2(n) { return ('0' + n).slice(-2); }
  function iso(y, i, d) { return y + '-' + p2(i + 1) + '-' + p2(d); }
  function add(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function lastDay(y, i) { return new Date(Date.UTC(y, i + 1, 0)).getUTCDate(); }
  /** ช่วงของชุด k ช่อง i ปี ค.ศ. y มีกี่วันส่งของ — 28–30 ของ ก.พ. มีวันเดียว (ปีอธิกสุรทินสองวัน) */
  function span(k, y, i) { var s = S(k); return k === 'end' ? Math.min(s.days, lastDay(y, i) - 27) : s.days; }
  function start(k, y, i) { return iso(y, i, S(k).day || i + 1); }

  /* ══ ไฟล์เดิม ══ */
  function csv(t) { var R = [], r = [], c = '', q = false; t = String(t).replace(/^\uFEFF/, '') + '\n'; for (var i = 0; i < t.length; i++) { var h = t[i]; if (h === '"') q = !q; else if (h === ',' && !q) { r.push(c.trim()); c = ''; } else if (h === '\n' && !q) { r.push(c.trim()); R.push(r); r = []; c = ''; } else if (h !== '\r') c += h; } return R; }
  function num(x) { x = String(x || '').replace(/[,\s]/g, ''); return /^\d{1,7}$/.test(x) ? +x : null; }
  /** ตารางละหัว "ตาราง…" หรือ "Pay Day…" · ปีอยู่ที่แถว M/Y หรือ Year · แถวเดือนเขียนเป็นชื่ออังกฤษหรือ "Pro 1.1" */
  function parse(t) {
    var V = {}, cur = null, ys = null, n = 0, tb = 0;
    csv(t).forEach(function (r) {
      var h = r[0] || '';
      if (/^(ตาราง|Pay ?Day)/i.test(h)) { cur = /เบิ้ล/.test(h) ? 'd' : /15/.test(h) ? 'mid' : /25/.test(h) ? 'pay' : /28/.test(h) ? 'end' : /ประจำเดือน/.test(h) ? 'm' : null; ys = null; if (cur) { V[cur] = {}; tb++; } return; }
      if (!cur) return;
      var y = r.slice(1, 12).map(num);
      if (/^(M\/Y|Year)/i.test(h)) { ys = []; for (var i = 0; i < y.length && y[i] > 2500 && y[i] < 2700; i++) ys.push(y[i]); ys.forEach(function (x) { V[cur][x] = Array(12).fill(null); }); return; }
      if (!ys || !h) return;
      var m = /^Pro\s*(\d+)\.(\d+)/i.exec(h), at = m ? +m[2] - 1 : ENG.indexOf(h.slice(0, 3).toLowerCase()); if (at < 0 || at > 11) return;
      ys.forEach(function (x, j) { if (y[j] !== null) { V[cur][x][at] = { v: y[j], src: 'file' }; n++; } });
    });
    for (var k in V) for (var q in V[k]) if (!V[k][q].some(Boolean)) delete V[k][q];
    return { V: V, n: n, t: tb };
  }
  function pack(V) { var o = {}; SETS.forEach(function (s) { years(V, s.k).forEach(function (y) { var a = V[s.k][y].map(function (c) { return c && c.src === 'file' ? c.v : null; }); if (a.some(function (x) { return x !== null; })) (o[s.k] = o[s.k] || {})[y] = a; }); }); return o; }
  function unpack(sets) {
    var V = {}; SETS.forEach(function (s) { var a = sets && sets[s.k]; if (!a || typeof a !== 'object') return; Object.keys(a).forEach(function (y) { if (!/^25\d\d$|^26\d\d$/.test(y) || !Array.isArray(a[y])) return; (V[s.k] = V[s.k] || {})[y] = Array.from({ length: 12 }, function (q, i) { var v = a[y][i]; return typeof v === 'number' && isFinite(v) && v >= 0 ? { v: v, src: 'file' } : null; }); }); });
    return V;
  }

  /* ══ อ่านค่า ══ */
  function years(V, k) { return Object.keys(V[k] || {}).map(Number).sort(function (a, b) { return a - b; }); }
  function at(V, k, y, i) { var a = V[k] && V[k][y]; return (a && a[i]) || null; }
  /** ค่าที่ใช้เทียบได้ — ช่องที่ยังนับไม่จบหรือขาดยอดบางวัน ไม่เอาไปเทียบ */
  function val(V, k, y, i) { var c = at(V, k, y, i); return c && !c.upto && !c.miss ? c.v : null; }
  function row(V, k, y) { var o = []; for (var i = 0; i < 12; i++) o.push(val(V, k, y, i)); return o; }
  function total(a) { return a.reduce(function (t, x) { return t + (x || 0); }, 0); }
  function pct(a, b) { return b ? (a - b) / b * 100 : null; }
  function got(a) { return a.filter(function (x) { return x !== null; }); }
  function med(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : 0; }
  /** ปีนี้เทียบปีก่อน เฉพาะช่องที่มีทั้งสองปี · a ยอดรวม n กี่ช่อง · ca cb cn ส่วนที่เทียบกัน */
  function cmp(V, k, y) { var a = row(V, k, y), b = row(V, k, y - 1), A = 0, B = 0, n = 0; for (var i = 0; i < 12; i++) if (a[i] !== null && b[i] !== null) { A += a[i]; B += b[i]; n++; } return { a: total(a), n: got(a).length, ca: A, cb: B, cn: n, pct: n ? pct(A, B) : null }; }
  function max(V, k) { var b = null; years(V, k).forEach(function (y) { row(V, k, y).forEach(function (v, i) { if (v !== null && (!b || v > b.v)) b = { v: v, y: y, i: i }; }); }); return b; }
  function cum(a) { var t = 0, o = []; for (var i = 0; i < 12; i++) { if (a[i] === null) { if (!got(a.slice(i)).length) break; o.push(t); } else o.push(t += a[i]); } return o; }
  /** ช่องที่ยอดสะสมแซงยอดทั้งปีก่อน · ปีก่อนเลขไม่ครบ = ไม่ตอบ */
  function passed(V, k, y) { var b = row(V, k, y - 1); if (got(b).length < 12) return null; var t = total(b), c = cum(row(V, k, y)); for (var i = 0; i < c.length; i++) if (c[i] > t) return i; return null; }

  /* ══ รวมจากยอดรายวัน ══ */
  function dayMap(log, old) {
    var n = {}, off = {}, d, ds = (old && old.days) || {};
    for (d in ds) if (isDate(d) && Array.isArray(ds[d])) { var v = Number(ds[d][0]) || 0; if (v > 0) n[d] = v; else off[d] = 1; }
    for (var id in log || {}) { var e = log[id]; if (e && e.kind === 'orders' && isDate(e.date) && id === 'orders-' + e.date && typeof e.orders === 'number' && e.orders >= 0) { n[e.date] = e.orders; delete off[e.date]; } }
    return { n: n, off: off };
  }
  /** ไล่หาวันส่งของ n วันจาก from ไม่เกิน stop · วันที่ไม่มียอดและไม่ใช่วันหยุด = ขาดยอด (นับเป็นวันส่งของที่ยังไม่รู้เลข) */
  function win(X, floor, from, n, stop) {
    var r = { v: 0, days: [], miss: [], open: false };
    for (var d = from, k = 0; d <= stop && k < n; d = add(d, 1)) {
      if (d >= X.today) { r.open = true; break; }
      var v = X.n[d];
      if (v === undefined) { if (!X.off(d)) { r.miss.push(d); k++; } } else if (v >= floor) { r.v += v; r.days.push(d); k++; }
    }
    return r;
  }
  function month(X, y, i) {
    var r = { v: 0, days: [], miss: [], open: false };
    for (var j = 1, n = lastDay(y, i); j <= n; j++) { var d = iso(y, i, j), v = X.n[d]; if (d >= X.today) { r.open = true; break; } if (v === undefined) { if (!X.off(d)) r.miss.push(d); } else { r.v += v; r.days.push(d); } }
    return r;
  }
  function stopAt(k, from, y, i) { return k === 'end' ? iso(y, i, lastDay(y, i)) : add(from, LATE); }
  /** X = {n, off(วัน) หยุดไหม, today} · วันนี้ยังไม่นับ เพราะยอดของวันยังเปลี่ยนได้ */
  function fill(V, X) {
    var W = {}, daily = {}, ds = Object.keys(X.n).filter(function (d) { return d < X.today; }).sort(), promo = {};
    SETS.forEach(function (s) { years(V, s.k).forEach(function (y) { (W[s.k] = W[s.k] || {})[y] = V[s.k][y].slice(); }); });
    if (!ds.length) return { V: W, daily: daily, norm: null };
    var floor = med(ds.map(function (d) { return X.n[d]; })) * FLOOR, y = +ds[0].slice(0, 4), i = +ds[0].slice(5, 7) - 1, end = X.today.slice(0, 7);
    for (; iso(y, i, 1).slice(0, 7) <= end; i === 11 ? (y++, i = 0) : i++) SETS.forEach(function (s) {
      var be = y + 543, from = s.days ? start(s.k, y, i) : iso(y, i, 1), n = s.days ? span(s.k, y, i) : 31; if (from >= X.today) return;
      var r = s.days ? win(X, floor, from, n, stopAt(s.k, from, y, i)) : month(X, y, i); if (s.days) r.days.forEach(function (d) { promo[d] = 1; });
      if (s.k === 'm' && !r.open && !r.miss.length) (daily[be] = daily[be] || Array(12).fill(null))[i] = r.v;
      if (at(W, s.k, be, i) || !r.days.length || (s.k === 'm' && !r.open && r.miss.length > 10)) return;      // ไฟล์มีเลขแล้ว · ไม่มียอดเลย · เพิ่งเริ่มจดกลางเดือน
      var c = { v: r.v, src: 'app' }; if (r.open) c.upto = +r.days[r.days.length - 1].slice(8); if (r.miss.length) c.miss = r.miss;
      var a = (W[s.k] = W[s.k] || {}); (a[be] = a[be] || Array(12).fill(null))[i] = c;
    });
    var near = ds.filter(function (d) { return d >= add(X.today, -150) && X.n[d] >= floor && !promo[d]; });
    return { V: W, daily: daily, norm: near.length >= 20 ? med(near.map(function (d) { return X.n[d]; })) : null };
  }

  /* ══ คาดการณ์ ══ */
  /** เฉลี่ยต่อวันของ 3 ครั้งล่าสุด × จำนวนวันของช่วงนั้น · ช่องที่ต่างจากเฉลี่ยนั้นเกิน 20% ไปทางเดียวกันทั้ง 3 ปีหลัง (เช่น 1.1 ปีใหม่) คูณสัดส่วนเฉลี่ย 2 ปีหลัง
   *  off = ลองย้อนหลัง 24 ครั้ง วิธีนี้พลาดปกติกี่ % · sea = ใช้สัดส่วนของช่องนี้ · เลขไม่ถึง 3 ครั้ง = null */
  function guess(V, k, y, i) {
    var ys = years(V, k), A = []; if (!ys.length) return null;
    var w = function (Y, j) { return S(k).days ? span(k, Y - 543, j) : 1; }, here = (y - ys[0]) * 12 + i;
    for (var Y = ys[0]; Y <= y; Y++) for (var q = 0; q < 12; q++) { var v = val(V, k, Y, q); A.push(v === null ? null : v / w(Y, q)); }
    A = A.slice(0, here);
    var m3 = function (j) { var l = got(A.slice(0, j)).slice(-3); return l.length < 3 ? null : total(l) / 3; };
    var g = function (j) { var m = m3(j), r = []; if (!m) return null; for (var z = j - 12; z >= 0 && r.length < 3; z -= 12) if (A[z] !== null && m3(z)) r.push(A[z] / m3(z)); var sea = r.length === 3 && (r.every(function (x) { return x < .8; }) || r.every(function (x) { return x > 1.2; })); return { v: m * (sea ? (r[0] + r[1]) / 2 : 1), sea: sea }; };
    var r0 = g(here), e = []; if (!r0) return null;
    for (var j = here - 1; j >= 0 && e.length < 24; j--) if (A[j]) { var b = g(j); if (b) e.push(Math.abs(b.v - A[j]) / A[j]); }
    return { v: r0.v * w(y, i), off: e.length ? Math.round(med(e) * 100) : null, sea: r0.sea };
  }
  /** โปรที่กำลังมา — run = เริ่มแล้วแต่ยังนับไม่ครบ */
  function coming(V, today, n) {
    var y = +today.slice(0, 4), m = +today.slice(5, 7) - 1, o = [], gap = function (a) { return Math.round((Date.parse(a) - Date.parse(today)) / 864e5); };
    for (var j = -1; j < 4; j++) SETS.forEach(function (s) {
      if (!s.days) return; var q = new Date(Date.UTC(y, m + j, 1)), Y = q.getUTCFullYear(), i = q.getUTCMonth(), st = start(s.k, Y, i), left = gap(st), c = at(V, s.k, Y + 543, i);
      if (left < 0 && ((c && !c.upto) || left < -(s.days + 5) || (s.k === 'end' && j < 0))) return;
      o.push({ k: s.k, i: i, y: Y + 543, left: left, run: left < 0, c: c, days: span(s.k, Y, i) });
    });
    return o.sort(function (a, b) { return a.left - b.left; }).slice(0, n);
  }

  /* ══ ช่องที่ควรเช็ก ══ */
  /** ว่าง · ซ้ำกันเป๊ะในปีเดียว · สูงหรือต่ำผิดปกติ · ไม่ตรงกับยอดรายวัน · ok = ช่องที่หัวหน้าดูแล้วว่าถูก */
  function odd(V, daily, ok) {
    var o = [], put = function (k, y, i, t, w) { if (!(ok && ok[key(k, y, i)])) o.push({ k: k, y: y, i: i, t: t, w: w }); }, nf = function (x) { return Math.round(x).toLocaleString('en-US'); };
    SETS.forEach(function (s) {
      var ys = years(V, s.k);
      ys.forEach(function (y) {
        var a = row(V, s.k, y), f = got(a), m = med(f), first = 12, last = -1; a.forEach(function (x, i) { if (x !== null) { last = i; first = Math.min(first, i); } });
        a.forEach(function (x, i) {
          var c = at(V, s.k, y, i); if (c && c.src === 'app') return;
          if (x === null) { if (i < last && i > first || (i > last && ys.some(function (q) { return q > y && val(V, s.k, q, 0) !== null; }))) put(s.k, y, i, 'blank', 'ไม่มีเลขในไฟล์เดิม'); return; }
          var tw = a.map(function (z, j) { return j !== i && z === x ? j : -1; }).filter(function (j) { return j >= 0; });
          if (tw.length) return put(s.k, y, i, 'same', 'เท่ากับ ' + s.lab(tw[0]) + ' เป๊ะ อาจวางผิดช่อง');
          if (f.length > 5 && x > m * 2.5) return put(s.k, y, i, 'high', 'สูงกว่าครั้งอื่นในปีนั้นราว ' + (x / m).toFixed(1).replace('.0', '') + ' เท่า');
          if (f.length > 5 && x < m * .35 && span(s.k, y - 543, i) === s.days) return put(s.k, y, i, 'low', 'ต่ำกว่าครั้งอื่นในปีนั้นมาก ไม่ถึงครึ่ง');
          var d = s.k === 'm' && daily && daily[y] && daily[y][i]; if (d && Math.abs(d - x) / d > .05) put(s.k, y, i, 'daily', 'บวกยอดรายวันได้ ' + nf(d) + ' ' + (d > x ? 'มากกว่า' : 'น้อยกว่า') + 'เลขนี้ ' + nf(Math.abs(d - x)));
        });
      });
    });
    return o;
  }
  function key(k, y, i) { return k + y + '-' + i; }

  G.StatsCore = { MON: MON, MONF: MONF, SETS: SETS, S: S, K: { promo: 'kpi/promo', old: 'kpi/old' }, parse: parse, pack: pack, unpack: unpack, years: years, at: at, val: val, row: row, total: total, got: got, pct: pct, med: med, cmp: cmp, max: max, cum: cum, passed: passed,
    dayMap: dayMap, fill: fill, guess: guess, coming: coming, odd: odd, key: key, span: span, start: start, add: add };
})(typeof window !== 'undefined' ? window : globalThis);
