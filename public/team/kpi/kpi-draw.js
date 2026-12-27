/**
 * @file kpi-draw.js — ข้อความ ตาราง และกราฟของหน้า KPI ทีม (ไม่แตะฐาน ไม่เก็บสถานะ) — ตัวเลขจาก kpi.js
 *
 * ทุกฟังก์ชันรับ c = สถานะของหน้า (kpi-app.js):
 *   {D วัน, MS เดือน, R {เดือน: สรุป}, E {เดือน: ส่งถูก}, t เป้า, m เดือนที่ดู, k แถวที่เลือก, cut, auto cut ระบบเดา, base, sim, phone, head, old มีไฟล์เดิม, today,
 *    cost {เดือน: {v, t}}, safe [เหตุ], q ต่อท้ายลิงก์ (?team=demo)}
 * ข้อความที่มีตัวหนา / สีส้มเก็บเป็นท่อน [[ข้อความ, '' | 'b' | 'h'], …] ใช้ได้ทั้งบนหน้า (rich) และรูป LINE (kpi-pic.js)
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamKpiDraw
 */
(function (G) {
  'use strict';

  var C = G.TeamKpi;
  function nf(v, d) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function hr(v) { return nf(v, v % 1 ? 1 : 0); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (x) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]; }); }
  function dur(m) { m = Math.abs(Math.round(m)); var h = Math.floor(m / 60), n = m % 60; return h ? h + ' ชม.' + (n ? ' ' + n + ' นาที' : '') : n + ' นาที'; }
  function rich(a) { return a.map(function (x) { return x[1] === 'h' ? '<em>' + esc(x[0]) + '</em>' : x[1] === 'b' ? '<b>' + esc(x[0]) + '</b>' : esc(x[0]); }).join(''); }

  /* ══ ตัวชี้วัด ══ */
  var KP = [{ k: 'fit', n: 'วันที่คนพอดีกับงาน', u: '% ของวัน', max: 100 }, { k: 'load', n: 'ออเดอร์ต่อคน', u: 'ต่อวัน', max: 160 },
    { k: 'fin', n: 'กะสุดท้ายเลิกตรงเวลา', u: '% ของคืน', max: 100 }, { k: 'ot', n: 'OT ต่อวัน', u: 'ชม. ทั้งทีม', max: 16, dp: 1 }];
  var K2 = [{ k: 'ont', n: 'ส่งออกทันวัน', u: '%', max: 100, min: 90, dp: 1 }, { k: 'acc', n: 'ส่งถูก', u: '%', max: 100, min: 98, dp: 2 }];
  var LOW = { fit: 'ต่ำไป', fin: 'ต่ำไป', ot: 'เกินเป้า', ont: 'ต่ำไป', acc: 'ต่ำไป' };
  function val(c, k, m) {
    var r = c.R[m]; if (!r) return null;
    if (k !== 'acc') return r[k];
    var e = c.E[m]; return e && e.acc !== null && e.slots >= 10 && e.answered >= 0.8 * e.slots ? e.acc : null;
  }
  /** ส่งทันวัน / ส่งถูก ขึ้นเป็นแถวเมื่อเดือนนั้นตอบครบพอจะตัดสิน — ไม่งั้นอยู่ในช่อง "กำลังเก็บ" */
  function rows(c, m) { return KP.concat(K2.filter(function (q) { return val(c, q.k, m || c.m) !== null; })); }
  function any2(c) { return K2.filter(function (q) { return c.MS.some(function (m) { return val(c, q.k, m) !== null; }); }); }
  function zone(c, k, m) { var t = C.tg(c.t, k, m); return k === 'load' ? [t.lo, t.hi] : k === 'ot' ? [0, t.v] : [t.v, 100]; }
  function pass(c, k, m) { var v = val(c, k, m), z = zone(c, k, m); return v === null ? null : v >= z[0] - 1e-9 && v <= z[1] + 1e-9; }
  function goal(c, k, m) { var t = C.tg(c.t, k, m); return k === 'load' ? t.lo + '–' + t.hi : k === 'ot' ? 'ไม่เกิน ' + t.v : t.v + ' ขึ้นไป'; }

  /** คำตอบของเดือน {h, p} เป็นท่อนข้อความ */
  function verdict(c, m) {
    var r = c.R[m], t = C.tg(c.t, 'load', m), n = C.name(m), h, p = [], br = ['\n', ''];
    if (r.diag === 'none') h = [[n + (r.n ? ' มีข้อมูลแค่ ' + r.n + ' วัน ยังตัดสินไม่ได้' : ' ยังไม่มีข้อมูล'), '']];
    if (r.diag === 'short') { h = [[n + ' ', ''], ['คนไม่พอ', 'h'], [' ขาดอย่างน้อย ' + nf(r.gap) + ' คน-วัน', '']]; p = [['ใช้คนจริง ', ''], [nf(r.used), 'b'], [' คน-วัน ใน ' + r.n + ' วันที่นับได้ ถ้าให้คนละไม่เกิน ' + t.hi + ' ออเดอร์ ต้องมีอย่างน้อย ', ''], [nf(r.min), 'b']]; }
    if (r.diag === 'over') { h = [[n + ' ', ''], ['คนเกินงาน', 'h'], [' อยู่ ' + nf(r.gap) + ' คน-วัน', '']]; p = [['ใช้คนจริง ', ''], [nf(r.used), 'b'], [' คน-วัน ใน ' + r.n + ' วันที่นับได้ ถ้าให้คนละอย่างน้อย ' + t.lo + ' ออเดอร์ ใช้ได้มากสุด ', ''], [nf(r.max), 'b']]; }
    if (r.diag === 'mis') { h = [[n + ' คนพอ แต่', ''], ['วางไม่ตรงวัน', 'h']]; p = [['คนรวมทั้งเดือนพอกับงาน แต่พอดีจริงแค่ ', ''], [r.ok + ' จาก ' + r.n + ' วัน', 'b'], [' งานเกินคน ' + r.hot + ' วัน คนเกินงาน ' + r.low + ' วัน', '']]; }
    if (r.diag === 'ok') { h = [[n + ' คนพอดีกับงาน', '']]; p = [['พอดี ', ''], [r.ok + ' จาก ' + r.n + ' วัน', 'b'], [' งานเกินคน ' + r.hot + ' วัน คนเกินงาน ' + r.low + ' วัน', '']]; }
    if (r.nf) {
      if (p.length) p.push(br);
      p.push(['เดือนเดียวกัน กะสุดท้ายเลิกช้า ', ''], [r.late + ' จาก ' + r.nf + ' คืน', 'b']);
      if (r.no) p.push([' และมี OT รวม ', ''], [hr(r.otsum) + ' ชม.', 'b']);
    }
    return { h: h, p: p };
  }
  /** ป้ายสั้นใต้เดือน [ส้มไหม, ข้อความ] */
  function badge(r) { return r.diag === 'short' ? [1, 'ขาด ' + r.gap] : r.diag === 'over' ? [1, 'เกิน ' + r.gap] : r.diag === 'mis' ? [1, 'ไม่ตรงวัน'] : r.diag === 'ok' ? [0, 'พอดี'] : [0, '–']; }

  /* ══ กราฟ ══ */
  function svg(w, h, g, l) { return '<svg viewBox="0 0 ' + r1(w) + ' ' + h + '" style="height:' + h + 'px"' + (l ? ' role="img" aria-label="' + esc(l) + '"' : ' aria-hidden="true"') + '>' + g + '</svg>'; }
  function tx(x, y, s, a, c) { return '<text x="' + r1(x) + '" y="' + r1(y) + '"' + (a ? ' text-anchor="' + a + '"' : '') + (c ? ' class="' + c + '"' : '') + '>' + s + '</text>'; }
  function ln(x1, y1, x2, y2, c, o) { return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + c + '" ' + (o || '') + '/>'; }
  function box(x, y, w, h, r, f, o) { return '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" rx="' + r1(r) + '" fill="' + f + '"' + (o || '') + '/>'; }
  function nice(v) { if (!(v > 0)) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 2.5, 5, 10].map(function (x) { return x * p; }).filter(function (x) { return x >= v - 1e-9; })[0]; }
  function minOf(a) { return Math.min.apply(null, a); } function maxOf(a) { return Math.max.apply(null, a); }

  /** แกนกับค่าของกราฟคนต่อวันรายเดือน — ใช้ร่วมกับรูป LINE · null = ยังไม่มีเดือนที่ข้อมูลพอ */
  function monthScale(c, ms) {
    var q = ms.map(function (m) { var r = c.R[m]; return r.n >= C.FEW ? { m: m, u: r.used / r.n, a: r.min / r.n, b: r.max / r.n, d: r.diag } : { m: m }; }), v = [];
    q.forEach(function (x) { if (x.u) v.push(x.u, x.a, x.b); });
    if (!v.length) return null;
    var st = nice((maxOf(v) - minOf(v) + 3) / 4); if (st < 2) st = 2;
    var lo = Math.max(0, Math.floor((minOf(v) - 1) / st) * st), hi = Math.ceil((maxOf(v) + 0.5) / st) * st, z = [];
    for (var i = lo; i <= hi + 1e-9; i += st) z.push(i);
    return { q: q, lo: lo, hi: hi, z: z };
  }
  /** แถบ = คนที่งานต้องการ · ขีด = คนที่ใช้จริง */
  function monthChart(c, W, H, ms) {
    var s = monthScale(c, ms), L = 30, g = '';
    if (!s) return '';
    var y = function (z) { return 8 + (H - 14) * (1 - (z - s.lo) / (s.hi - s.lo)); }, cw = (W - L) / s.q.length;
    s.z.forEach(function (z) { g += ln(L, y(z), W, y(z), 'var(--grid)') + tx(L - 8, y(z) + 4, z, 'end'); });
    s.q.forEach(function (x, i) {
      if (!x.u) return;
      var cx = L + cw * (i + 0.5), b = Math.min(58, cw * 0.52), hot = x.d === 'short' || x.d === 'over';
      g += box(cx - b / 2, y(x.b), b, Math.max(3, y(x.a) - y(x.b)), 6, 'var(--zone)') + box(cx - b / 2 - 5, y(x.u) - 2, b + 10, 4, 2, 'var(' + (hot ? '--hot' : '--ok') + ')') +
        tx(cx, x.d === 'short' ? y(x.u) + 17 : y(x.u) - 7, nf(x.u, 1), 'middle', hot ? 'h' : 'v');
    });
    return svg(W, H, g, 'คนต่อวันที่ใช้จริง เทียบกับที่งานต้องการ รายเดือน');
  }
  function hero(c, W) {
    var v = verdict(c, c.m), ms = c.MS.slice(-8);
    return '<h2 class="ver">' + rich(v.h) + '</h2>' + (v.p.length ? '<p class="lead">' + rich(v.p).replace(/\n/g, '<br>') + '</p>' : '') +
      '<div class="cap" style="margin:14px 0 4px"><b>คนต่อวัน</b><span><i style="background:var(--zone)"></i>ที่งานต้องการ</span><span><i class="ln" style="background:var(--ok)"></i>ที่ใช้จริง</span><span><i class="ln" style="background:var(--hot)"></i>ไม่พอ หรือเกิน</span></div>' +
      '<div class="ch">' + monthChart(c, W, c.phone ? 170 : 176, ms) + '</div><div class="ms" style="grid-template-columns:repeat(' + ms.length + ',minmax(0,1fr))">' + ms.map(function (m) {
        var d = badge(c.R[m]);
        return '<button type="button" data-mo="' + m + '" aria-pressed="' + (m === c.m) + '"><b>' + C.name(m) + '</b><span' + (d[0] ? ' class="hot"' : '') + '>' + d[1] + '</span></button>';
      }).join('') + '</div>';
  }

  /** พื้นเข้ม = เป้า · ปลายแท่งอยู่ในพื้นเข้ม = ถึงเป้า */
  function bullet(c, q, W) {
    var v = val(c, q.k, c.m), z = zone(c, q.k, c.m), a = q.min || 0, b = Math.max(q.max, (v || 0) * 1.04, q.k === 'load' || q.k === 'ot' ? z[1] * 1.25 : 0);
    var X = function (n) { return Math.max(0, Math.min(W, (n - a) / (b - a) * W)); };
    return svg(W, 22, box(0, 0, W, 22, 5, 'var(--sf2)', ' stroke="var(--bd)"') + box(X(z[0]), 0, X(z[1]) - X(z[0]), 22, 4, 'var(--zone)') +
      (v === null ? '' : box(0, 7, Math.max(3, X(v)), 8, 2, 'var(' + (pass(c, q.k, c.m) ? '--ok' : '--hot') + ')')));
  }
  function spark(c, q) {
    var W = 128, H = 34, n = 6, a = c.MS.slice(0, c.MS.indexOf(c.m) + 1).slice(-n), st = W / n, v = a.map(function (m) { return val(c, q.k, m); }), z = zone(c, q.k, c.m);
    var has = v.filter(function (x) { return x !== null; }), lo = minOf(has.concat([z[0]])), hi = maxOf(has.concat([z[1]])), g = '', pt = '';
    var y = function (x) { return 5 + (H - 10) * (1 - (x - lo) / (hi - lo || 1)); }, X = function (i) { return st * (i + n - a.length + 0.5); };
    g = box(0, y(z[1]), W, Math.max(1, y(z[0]) - y(z[1])), 3, 'var(--zone)', ' opacity=".55"');
    v.forEach(function (x, i) {
      if (x === null) { g += ln(X(i) - 3, H / 2, X(i) + 3, H / 2, 'var(--ghost)', 'stroke-width="2"'); return; }
      pt += (pt && v[i - 1] !== null ? 'L' : 'M') + r1(X(i)) + ' ' + r1(y(x));
    });
    g += '<path d="' + pt + '" fill="none" stroke="var(--fa)" stroke-width="1.5"/>';
    v.forEach(function (x, i) {
      if (x === null) return;
      var on = a[i] === c.m;
      g += '<circle cx="' + r1(X(i)) + '" cy="' + r1(y(x)) + '" r="' + (on ? 4.5 : 2.6) + '" fill="var(' + (pass(c, q.k, a[i]) ? '--ok' : '--hot') + ')"' + (on ? ' stroke="var(--sf)" stroke-width="2"' : '') + '/>';
    });
    return svg(W, H, g, q.n + ' ย้อนหลัง: ' + a.map(function (m, i) { return C.name(m) + ' ' + (v[i] === null ? 'ไม่มี' : nf(v[i], q.dp)); }).join(', '));
  }
  function delta(c, q) {
    var i = c.MS.indexOf(c.m), v = val(c, q.k, c.m), p = i > 0 ? val(c, q.k, c.MS[i - 1]) : null;
    if (v === null) return '';
    if (p === null) return i === 0 || c.MS.slice(0, i).every(function (m) { return val(c, q.k, m) === null; }) ? 'เดือนแรกที่เก็บ' : '';
    var d = v - p;
    return (Math.abs(d) < (q.dp === 2 ? 0.005 : 0.05) ? 'เท่าเดิม' : (d > 0 ? '+' : '−') + nf(Math.abs(d), q.dp)) + ' จาก ' + C.name(c.MS[i - 1]);
  }
  function tag(c, q) {
    var p = pass(c, q.k, c.m), v = val(c, q.k, c.m);
    if (p === null) return '<span class="tag no">ยังไม่เก็บ</span>';
    if ((q.k === 'fit' || q.k === 'load') && c.R[c.m].n < C.FEW) return '<span class="tag no">ข้อมูลยังน้อย</span>';
    return p ? '<span class="tag"><i></i>ถึงเป้า</span>' : '<span class="tag hot"><i></i>' + (q.k === 'load' ? (v > zone(c, 'load', c.m)[1] ? 'งานเกินคน' : 'คนเกินงาน') : LOW[q.k]) + '</span>';
  }
  /** ช่องที่ยังตัดสินไม่ได้ — บอกว่าเก็บถึงไหนแล้ว */
  function waits(c) {
    var m = c.m, r = c.R[m], e = c.E[m], out = [], co = c.cost[m], sf = c.safe.filter(function (x) { return x.d.slice(0, 7) === m; }).length;
    var gap = C.sum((c.old && c.old[m]) || [], function (x) { return x; });
    if (val(c, 'ont', m) === null) out.push(['ont', 'ส่งออกทันวัน', r.ontN ? 'กะสุดท้ายตอบแล้ว ' + r.ontN + ' จาก ' + r.ontOf + ' วัน' : gap ? 'ไฟล์เดิมมีส่วนต่าง ' + nf(gap) + ' ออเดอร์ ยังไม่รู้ว่าคืออะไร' : 'เดือนนี้ยังไม่มีใครตอบ']);
    if (val(c, 'acc', m) === null) out.push(['acc', 'ส่งถูก', e && e.slots ? 'ตอบแล้ว ' + e.answered + ' จาก ' + e.slots + ' กะ จดไว้ ' + (e.escaped + e.caught) + ' ออเดอร์' : 'เดือนนี้ไม่ได้เก็บ']);
    out.push(['cost', 'ค่าของใช้ต่อออเดอร์', co ? co.t : 'กำลังโหลด…'], ['safe', 'อุบัติเหตุ', sf ? 'จดไว้ ' + sf + ' ครั้ง' : 'ไม่มีจดไว้']);
    return out;
  }
  function score(c, W) {
    var w = waits(c), un = w.length > 2 || !(c.cost[c.m] && c.cost[c.m].v !== null);
    return '<table><thead><tr><th>ตัวชี้วัด</th><th>' + C.name(c.m) + '</th><th>เทียบเป้า (พื้นเข้ม = เป้า)</th><th>เป้า</th><th>ย้อนหลัง</th><th></th><th>ผล</th></tr></thead><tbody>' + rows(c).map(function (q) {
      var v = val(c, q.k, c.m), on = q.k === c.k;
      return '<tr data-row="' + q.k + '"' + (on ? ' class="on"' : '') + '><th scope="row"><button type="button" aria-pressed="' + on + '">' + q.n + '</button></th><td class="rs"><span class="big">' + (v === null ? '–' : nf(v, q.dp)) + '<small>' + q.u + '</small></span></td><td class="bc"><div class="bul">' +
        bullet(c, q, W) + '</div></td><td class="h-m mut">' + goal(c, q.k, c.m) + '</td><td class="h-m"><div class="spk">' + spark(c, q) + '</div></td><td class="h-m mut">' + delta(c, q) + '</td><td class="h-m">' + tag(c, q) + '</td><td class="go"></td></tr>';
    }).join('') + '</tbody></table><div class="wt">' + (un ? 'กำลังเก็บ ยังตัดสินไม่ได้' : 'อื่น ๆ') + '</div><div class="wait"' + (c.phone ? '' : ' style="grid-template-columns:repeat(' + w.length + ',minmax(0,1fr))"') + '>' + w.map(function (x) {
      return '<button type="button" data-wait="' + x[0] + '"><b>' + x[1] + '</b><span>' + esc(x[2]) + '</span></button>';
    }).join('') + '</div>';
  }

  /* ══ หลักฐานของแถวที่เลือก ══ */
  /** กล่องตัวเลขตามเมาส์ / นิ้ว · find(x, y) → {h, x, y} | null */
  function tipOn(el, find) {
    var t = document.createElement('div'); t.className = 'tip'; t.hidden = true; el.appendChild(t);
    var mv = function (e) {
      var b = el.getBoundingClientRect(), h = find(e.clientX - b.left, e.clientY - b.top);
      if (!h) { t.hidden = true; return; }
      t.innerHTML = h.h; t.hidden = false;
      var w = t.offsetWidth, hh = t.offsetHeight, x = Math.max(0, Math.min(b.width - w, h.x - w / 2)), y = h.y - hh - 12;
      if (y < -30) y = h.y + 14;
      t.style.left = x + 'px'; t.style.top = y + 'px';
    };
    el.onpointermove = mv; el.onpointerdown = mv; el.onpointerleave = function () { t.hidden = true; };
  }
  function mapSvg(c, W, H) {
    var w = c.D.filter(C.ok), t = C.tg(c.t, 'load', c.m), sim = c.sim, L = 34, B = 34, T0 = 24, Rr = 6, g = '';
    var need = function (x) { return Math.max(c.base, Math.ceil(x.s / t.hi)); };
    var sx = nice(maxOf(w.map(function (x) { return x.s; })) / 5), xm = Math.ceil(maxOf(w.map(function (x) { return x.s; })) * 1.05 / sx * 2) / 2 * sx;
    var pm = maxOf(w.map(function (x) { return Math.max(x.p, sim ? need(x) : 0); })), sy = nice(pm / 3.2), ym = Math.ceil(pm * 1.08 / sy * 2) / 2 * sy, mid = (t.lo + t.hi) / 2;
    var X = function (v) { return L + (W - L - Rr) * v / xm; }, Y = function (v) { return T0 + (H - T0 - B) * (1 - v / ym); };
    for (var z = 0; z <= ym + 1e-9; z += sy) g += ln(L, Y(z), W - Rr, Y(z), 'var(--grid)') + tx(L - 8, Y(z) + 4, nf(z), 'end');
    for (z = 0; z <= xm * 0.97; z += sx) g += tx(X(z), H - 15, nf(z), 'middle');
    g += tx(W - Rr, H - 1, 'ออเดอร์ต่อวัน', 'end') + tx(L - 8, 10, 'คน', 'end');
    var edge = function (r) { return xm / r <= ym ? [xm, xm / r] : [ym * r, ym]; }, e1 = edge(t.lo), e2 = edge(t.hi);
    g += '<path d="M' + r1(X(0)) + ' ' + r1(Y(0)) + 'L' + r1(X(e1[0])) + ' ' + r1(Y(e1[1])) + (e1[0] < xm && e2[0] >= xm ? 'L' + r1(X(xm)) + ' ' + r1(Y(ym)) : '') + 'L' + r1(X(e2[0])) + ' ' + r1(Y(e2[1])) + 'Z" fill="var(--zone)" opacity=".75"/>';
    var fx = Math.min(xm * 0.95, ym * 0.92 * mid);
    g += tx(X(xm * 0.27), Y(ym * 0.76), 'คนเกินงาน', 'middle') + tx(X(xm * 0.84), Y(ym * 0.05), 'งานเกินคน', 'middle') + tx(X(fx), Y(fx / mid), 'พอดี', 'middle', 'v');
    var pts = w.map(function (x) { var p = sim ? need(x) : x.p; return { x: x, p: p, on: sim || x.d.slice(0, 7) === c.m, s: C.state({ s: x.s, p: p }, t), px: X(x.s), py: Y(p) }; }).sort(function (a, b) { return a.on - b.on; });
    if (sim) g += ln(L, Y(c.base), W - Rr, Y(c.base), 'var(--mu)', 'stroke-dasharray="5 4"') + tx(W - Rr, Y(c.base) - 6, 'ยืนพื้น ' + c.base + ' คน', 'end', 'v bk');
    pts.forEach(function (o) {
      g += '<g class="pt" data-d="' + o.x.d + '" style="transform:translate(' + r1(o.px) + 'px,' + r1(o.py) + 'px)">' + (!o.on ? '<circle r="3.2" fill="var(--ghost)"/>' :
        o.s === 'hot' ? '<rect x="-5" y="-5" width="10" height="10" rx="1.5" transform="rotate(45)" fill="var(--hot)" stroke="var(--sf)" stroke-width="1.5"/>' :
        o.s === 'low' ? '<circle r="4.6" fill="var(--sf)" stroke="var(--ok)" stroke-width="2"/>' : '<circle r="5.2" fill="var(--ok)" stroke="var(--sf)" stroke-width="1.5"/>') + '</g>';
    });
    if (!sim) {
      var used = [];
      pts.filter(function (o) { return o.on && o.s === 'hot'; }).sort(function (a, b) { return b.x.s / b.p - a.x.s / a.p; }).slice(0, 3).forEach(function (o) {
        var b = [o.px + 9, o.py + 13], far = b[0] > W - 60;
        if (used.some(function (u) { return Math.abs(u[0] - b[0]) < 52 && Math.abs(u[1] - b[1]) < 15; })) return;
        used.push(b); g += tx(far ? o.px + 6 : b[0], b[1] + (far ? 7 : 0), C.dn(o.x.d), far ? 'end' : '', 'h bk');
      });
    }
    return { svg: svg(W, H, g, 'ออเดอร์กับจำนวนคน จุดละวัน ดูตัวเลขได้ในมุมมองตาราง'), pts: pts };
  }
  function bandName(b) { return !b[0] ? 'ไม่เกิน ' + nf(b[1]) : b[1] === Infinity ? 'เกิน ' + nf(b[0]) : nf(b[0]) + '–' + nf(b[1]); }
  /** ตารางก่อน–หลังลดคน {h หัวข้อ, has มีช่วงที่เทียบได้กี่ช่วง, rows, star} */
  function like(c) {
    var L = c.cut ? C.like(c.D, c.cut) : [], hv = L.filter(function (x) { return x.a && x.z; }), dn = hv.filter(function (x) { return x.z.p < x.a.p; }).length;
    return { h: !hv.length ? '' : dn === hv.length ? 'ออเดอร์เท่ากัน แต่ใช้คนน้อยลงทุกช่วง' : dn ? 'ออเดอร์เท่ากัน ใช้คนน้อยลง ' + dn + ' จาก ' + hv.length + ' ช่วง' : 'ออเดอร์เท่ากัน ใช้คนไม่น้อยกว่าเดิม',
      has: hv.length, rows: L.map(function (x) { return { n: bandName(x.b), a: x.a, z: x.z }; }), star: L.some(function (x) { return x.z && x.z.n < 5; }) };
  }
  function likeHtml(c, l) {
    var hi = C.tg(c.t, 'load', c.m).hi;
    return '<table class="cmp"><thead><tr><th>ออเดอร์ต่อวัน</th><th>คนก่อน</th><th>คนหลัง</th><th>ต่อคน</th></tr></thead><tbody>' + l.rows.map(function (x) {
      return '<tr><td>' + x.n + '</td><td' + (x.a ? ' title="' + x.a.n + ' วัน"' : '') + '>' + (x.a ? nf(x.a.p, 1) : '–') + '</td><td' + (x.z ? ' title="' + x.z.n + ' วัน"' : '') + '>' + (x.z ? '<b>' + nf(x.z.p, 1) + '</b>' + (x.z.n < 5 ? '<span class="lo">*</span>' : '') : '–') + '</td><td>' +
        (x.a ? nf(x.a.l) : '–') + (x.z ? ' → <b' + (x.z.l > hi ? ' class="hot"' : '') + '>' + nf(x.z.l) + '</b>' : '') + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function planRows(c) {
    var t = C.tg(c.t, 'load', c.m), a = C.plan(c.D, c.base, t), b = C.plan(c.R[c.m].days, c.base, t);
    return { n: a.n, hi: t.hi, rows: [['วันงานเกินคน', a.hot0, 0], ['วันคนเกินงาน', a.low0, a.low1], ['คนรวม (คน-วัน)', nf(a.was), nf(a.now)], ['เฉพาะ ' + C.name(c.m), nf(b.was), nf(b.now)], ['วันที่ต้องเรียก OS', '', a.call]] };
  }
  function tb(head, body) { return '<table class="cmp"><thead><tr>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + body.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; }
  function planHtml(p, only) { return tb([(only ? 'คิดย้อนหลัง ' : '') + p.n + (only ? ' วัน' : ' วันที่ผ่านมา'), 'ของจริง', 'จัดแบบนี้'], p.rows.filter(function (x, i) { return !only || i === 0 || i === 2 || i === 3; }).map(function (x) { return [x[0], x[1], '<b>' + x[2] + '</b>']; })); }
  function lateBox(c) {
    var t = C.tg(c.t, 'load', c.m), l = C.late(c.D, c.m, t);
    return { n: l.n, h: l.of && l.late === l.of ? 'เกิน ' + t.hi + ' ออเดอร์ต่อคน เลิกช้าทุกคืน' : 'งานต่อคน กับเวลาเลิก',
      t: tb(['ออเดอร์ต่อคน', 'เลิกช้า', 'จาก', 'ช้าเฉลี่ย'], l.rows.map(function (b) { return [b.n, '<b' + (b.of && b.late / b.of > 0.5 ? ' class="hot"' : '') + '>' + b.late + '</b>', b.of + ' คืน', b.late ? dur(b.avg) : '–']; })) + '<p class="nt">นับเฉพาะ ' + l.n + ' คืนที่มีทั้งยอดออเดอร์และเวลาเลิก</p>' };
  }
  function bars(c, el, k) {
    var t = C.tg(c.t, 'load', c.m), ds = c.R[c.m].all, f = { load: function (x) { return C.ok(x) ? C.load(x) : null; }, fin: function (x) { return x.over; }, ot: function (x) { return x.ot; }, ont: function (x) { return x.miss; } }[k];
    var W = el.clientWidth, H = c.phone ? 210 : 250, L = k === 'fin' ? 48 : 38, B = 22, T0 = 18, n = C.lastDay(c.m), vs = ds.map(f).filter(function (v) { return v !== null; }), g = '';
    var lim = k === 'load' ? t.hi : k === 'ot' ? C.tg(c.t, 'ot', c.m).v : null, mx = maxOf(vs.concat(lim || [], 0)), mn = k === 'fin' ? minOf(vs.concat(0)) : 0;
    var st = k === 'fin' ? [15, 30, 60, 120].filter(function (z) { return z >= (mx - mn) / 4.5; })[0] || 120 : Math.max(1, nice((mx - mn) / 4 || 1)), top = Math.max(1, Math.ceil(mx / st)) * st, bot = Math.floor(mn / st) * st;
    var y = function (v) { return T0 + (H - T0 - B) * (1 - (v - bot) / (top - bot)); }, s = (W - L) / n, bw = Math.min(22, s - 3), by = {}, pk = null;
    for (var z = bot; z <= top + 1e-9; z += st) g += ln(L, y(z), W, y(z), z === 0 && bot < 0 ? 'var(--fa)' : 'var(--grid)') + tx(L - 7, y(z) + 4, k === 'fin' && st >= 60 ? nf(z / 60) + (z ? ' ชม.' : '') : nf(z), 'end');
    if (k === 'load') g += box(L, y(t.hi), W - L, y(t.lo) - y(t.hi), 0, 'var(--zone)', ' opacity=".75"');
    if (k === 'ot') g += ln(L, y(lim), W, y(lim), 'var(--mu)', 'stroke-dasharray="5 4"');
    ds.forEach(function (x) { var v = f(x), d = +x.d.slice(8); by[d] = x; if (v !== null && (!pk || v > pk.v)) pk = { v: v, d: d }; });
    for (var d = 1; d <= n; d++) {
      var v = by[d] ? f(by[d]) : null, cx = L + s * (d - 0.5);
      if (v !== null) {
        var hot = k === 'load' ? v > t.hi : k === 'ot' ? v > lim : v > 0, low = k === 'load' && v < t.lo;
        g += box(cx - bw / 2, Math.min(y(0), y(v)) - (v === 0 ? 2 : 0), bw, Math.max(2, Math.abs(y(0) - y(v))), Math.min(4, bw / 2), 'var(' + (hot ? '--hot' : low ? '--sf' : '--ok') + ')', low ? ' stroke="var(--ok)" stroke-width="1.5"' : '');
        if (pk.d === d && v > 0) g += tx(cx, y(v) - 5, k === 'fin' ? dur(v) : hr(k === 'ot' ? v : Math.round(v)), d > n - 3 ? 'end' : 'middle', 'h bk');
      }
      if (d === 1 || d % 5 === 0) g += tx(cx, H - 4, d, 'middle');
    }
    el.innerHTML = svg(W, H, g, 'รายวัน ' + C.name(c.m) + ' ดูตัวเลขได้ในมุมมองตาราง');
    tipOn(el, function (px) {
      var d = Math.ceil((px - L) / s); if (d < 1 || d > n) return null;
      var x = by[d], v = x ? f(x) : null, a = [];
      if (x) {
        if (x.hol) a.push('วันหยุด');
        if (C.ok(x)) a.push(nf(x.s) + ' ออเดอร์ ' + x.p + ' คน', 'คนละ ' + nf(C.load(x))); else if (x.p) a.push(x.p + ' คน ' + (x.odd !== null ? 'ยอด ' + nf(x.odd) + ' น่าจะพิมพ์ผิด' : 'ไม่มียอดออเดอร์'));
        if (x.over !== null) a.push(x.over > 0 ? 'เลิกช้า ' + dur(x.over) : x.over < 0 ? 'เลิกก่อน ' + dur(x.over) : 'เลิกตรงเวลา');
        if (x.ot !== null) a.push('OT ' + x.ot + ' ชม.');
        if (x.miss !== null) a.push('ส่งไม่ทัน ' + nf(x.miss));
      }
      return { h: '<b>' + d + ' ' + C.name(c.m) + '</b>' + (a.length ? a.join('<br>') : 'ไม่มีข้อมูล'), x: L + s * (d - 0.5), y: v === null ? H / 2 : Math.min(y(v), y(0)) };
    });
  }
  function weekly(c, el) {
    var w = C.weeks(c.D, c.cut);
    if (!w.ok) { el.innerHTML = '<div class="empty"><b>ต้องมีข้อมูลอย่างน้อย 8 สัปดาห์' + (c.cut ? 'ก่อนลดคน' : '') + '</b>' + (c.old || !c.head ? 'ครบเมื่อไรขึ้นให้เอง' : 'วางไฟล์ KPI เดิมแล้วเห็นได้เลย') + '</div>'; return w; }
    var W = el.clientWidth, H = c.phone ? 220 : 260, L = 34, B = 24, T0 = 14, a = w.a.slice(-40), l = a.map(function (x) { return x.l; }), lo = minOf(l.concat(w.lo)), hi = maxOf(l.concat(w.hi)), st = nice((hi - lo) / 4), b0 = Math.floor(lo / st) * st, b1 = Math.ceil((hi + st * 0.2) / st) * st, g = '', pm = '';
    var y = function (v) { return T0 + (H - T0 - B) * (1 - (v - b0) / (b1 - b0)); }, s = (W - L - 8) / a.length, X = function (i) { return L + s * (i + 0.5); };
    for (var z = b0; z <= b1 + 1e-9; z += st) g += ln(L, y(z), W, y(z), 'var(--grid)') + tx(L - 7, y(z) + 4, nf(z), 'end');
    g += box(L, y(w.hi), W - L, y(w.lo) - y(w.hi), 0, 'var(--zone)', ' opacity=".6"') + ln(L, y(w.mean), W, y(w.mean), 'var(--mu)', 'stroke-dasharray="5 4"') + tx(L + 8, y(w.hi) - 6, 'ช่วงที่แกว่งปกติ', '', 'bk') + tx(W - 6, y(w.mean) + 15, 'เฉลี่ยเดิม ' + nf(w.mean), 'end', 'bk');
    g += '<path d="' + a.map(function (x, i) { return (i ? 'L' : 'M') + r1(X(i)) + ' ' + r1(y(x.l)); }).join('') + '" fill="none" stroke="var(--ok)" stroke-width="2"/>';
    a.forEach(function (x, i) {
      /* เลขหลบเส้น: ก้นหลุมลงล่าง ทางขึ้นไปซ้าย ทางลงไปขวา */
      var o = x.l > w.hi || x.l < w.lo, m = x.e.slice(0, 7), up = i && a[i - 1].l > x.l, dn = i < a.length - 1 && a[i + 1].l > x.l, sd = up === dn ? 0 : dn ? -1 : i < a.length - 1 ? 1 : 0;
      g += o ? '<rect x="-6" y="-6" width="12" height="12" rx="1.5" transform="translate(' + r1(X(i)) + ' ' + r1(y(x.l)) + ') rotate(45)" fill="var(--hot)" stroke="var(--sf)" stroke-width="1.5"/>' + tx(X(i) + sd * 11, y(x.l) + (up && dn ? 23 : sd ? -4 : -13), nf(x.l), sd < 0 ? 'end' : sd ? '' : 'middle', 'h bk') : '<circle cx="' + r1(X(i)) + '" cy="' + r1(y(x.l)) + '" r="4" fill="var(--ok)" stroke="var(--sf)" stroke-width="1.5"/>';
      if (m !== pm && i < a.length - 1) { g += tx(X(i), H - 5, C.name(m), 'middle'); pm = m; }
    });
    el.innerHTML = svg(W, H, g, 'ออเดอร์ต่อคนรายสัปดาห์');
    tipOn(el, function (px) { var i = Math.floor((px - L) / s), x = a[i]; return x ? { h: '<b>' + C.dn(x.w) + ' – ' + C.dn(x.e) + '</b>คนละ ' + nf(x.l) + ' ต่อวัน<br>' + nf(x.s) + ' ออเดอร์ต่อวัน<br>' + nf(x.p, 1) + ' คนต่อวัน', x: X(i), y: y(x.l) } : null; });
    return w;
  }
  function first(c, k) { var x = c.D.filter(function (d) { return d[k] !== null; })[0]; return x ? C.dn(x.d) : ''; }
  function none(a, b) { return '<div class="pan pd"><div class="empty"><b>' + a + '</b>' + b + '</div></div>'; }
  function impBtn(c) { return c.head && !c.old ? '<div class="act"><button type="button" class="btn" data-imp>วางไฟล์เดิม</button></div>' : ''; }
  function dayPan(h, cap) { return '<div class="pan pd"><h2>' + h + '</h2><div class="cap" style="margin:2px 0 4px">' + cap + '</div><div class="ch" data-d></div></div>'; }
  var HOT = '<i style="background:var(--hot)"></i>', OKI = '<i style="background:var(--ok)"></i>';

  function evidence(c, el) {
    var k = c.k, m = c.m, r = c.R[m], n = C.name(m), t = C.tg(c.t, 'load', m), day = function () { return el.querySelector('[data-d]'); };
    if (k === 'fit') {
      var l = like(c), p = planRows(c), cutBox = '<div class="act nt"><label for="k-cut">เริ่มลดคนวันที่</label><input class="fld" type="date" id="k-cut" value="' + c.cut + '" min="' + C.addDays(c.D[0].d, 1) + '" max="' + c.D[c.D.length - 1].d + '">' + (c.auto && c.cut ? '<span>ระบบเดาจากจำนวนคน' + (c.head ? '</span><button type="button" class="btn sm" data-a="cut">ใช่วันนี้</button>' : '</span>') : '') + '</div>';
      el.innerHTML = '<div class="two"><div class="pan pd"><div class="evh"><h2>' + (c.sim ? 'จัดคนตามยอด ไม่มีวันที่งานเกินคน' : 'ออเดอร์กับคน จุดละวัน') + '</h2></div><div class="cap" style="margin-bottom:6px"><span><i class="c" style="background:var(--ok)"></i>พอดี</span><span><i class="d" style="background:var(--hot)"></i>งานเกินคน</span><span><i class="c" style="border:2px solid var(--ok)"></i>คนเกินงาน</span>' +
        (c.sim || c.MS.length < 2 ? '' : '<span><i class="c" style="background:var(--ghost)"></i>เดือนอื่น</span>') + '</div><div class="ch" data-map></div></div><div class="pan pd"><div class="evh"><div class="seg"><button type="button" data-sim="0" aria-pressed="' + !c.sim + '">ก่อน–หลังลดคน</button><button type="button" data-sim="1" aria-pressed="' + !!c.sim + '">ลองจัดคนใหม่</button></div></div>' +
        (c.sim ? '<div class="act" style="justify-content:space-between"><span>คนยืนพื้นต่อวัน</span><span class="stp"><button type="button" data-b="-1" aria-label="ลดหนึ่งคน">−</button><output>' + c.base + ' คน</output><button type="button" data-b="1" aria-label="เพิ่มหนึ่งคน">+</button></span></div><div class="rule">ออเดอร์เกิน ' + nf(c.base * p.hi) + ' เติม OS 1 คน ทุก ' + p.hi + ' ออเดอร์ที่เกิน</div>' + planHtml(p) + '<p class="nt">คิดย้อนหลังจากยอดจริง ของจริงต้องรู้ยอดก่อนพอเรียก OS ทัน</p>'
          : l.has ? '<h2>' + l.h + '</h2>' + likeHtml(c, l) + cutBox + (l.star ? '<p class="nt">* มีไม่ถึง 5 วัน</p>' : '')
          : '<div class="empty"><b>' + (c.cut ? 'ยังไม่มีวันที่ออเดอร์ใกล้กันให้เทียบ' : 'ยังไม่เห็นช่วงที่คนลดลง') + '</b>' + (c.old ? 'ใส่วันที่เริ่มลดคนเองได้' : 'ต้องมีข้อมูลก่อนและหลังลดคน') + impBtn(c) + '</div>' + cutBox) + '</div></div>';
      var mp = el.querySelector('[data-map]'), o = mapSvg(c, mp.clientWidth, c.phone ? 300 : 372);
      mp.innerHTML = o.svg;
      tipOn(mp, function (x, y) {
        var b = null, bd = 26 * 26;
        o.pts.forEach(function (q) { var d = (q.px - x) * (q.px - x) + (q.py - y) * (q.py - y) - (q.on ? 60 : 0); if (d < bd) { bd = d; b = q; } });
        return b ? { h: '<b>' + C.dn(b.x.d) + '</b>' + nf(b.x.s) + ' ออเดอร์<br>' + (b.p !== b.x.p ? 'คน ' + b.x.p + ' → ' : '') + b.p + ' คน<br>คนละ ' + nf(b.x.s / b.p) + (b.x.over !== null ? '<br>' + (b.x.over > 0 ? 'เลิกช้า ' + dur(b.x.over) : 'เลิกทันเวลา') : ''), x: b.px, y: b.py } : null;
      });
      return;
    }
    if (k === 'load') {
      el.innerHTML = '<div class="two"><div class="pan pd"><h2 data-wh></h2><p class="nt t0" data-wp></p><div class="ch" data-w></div></div>' + dayPan('รายวัน ' + n, '<span><i style="background:var(--zone)"></i>เป้า ' + t.lo + '–' + t.hi + '</span><span>' + HOT + 'งานเกินคน</span>') + '</div>';
      var w = weekly(c, el.querySelector('[data-w]')), out = w.ok ? w.a.filter(function (x) { return x.l > w.hi; }) : [], lx = out[out.length - 1], ru = c.cut ? C.run(c.D, c.cut) : null;
      el.querySelector('[data-wh]').textContent = !w.ok ? 'แกว่งปกติ หรือหนักผิดปกติ' : !lx ? 'ยังแกว่งอยู่ในช่วงปกติ' : lx === w.a[w.a.length - 1] ? 'สัปดาห์ล่าสุดหนักผิดปกติ ไม่ใช่แค่แกว่ง' : 'มี ' + out.length + ' สัปดาห์หนักผิดปกติ ตอนนี้กลับมาในช่วงเดิม';
      el.querySelector('[data-wp]').textContent = !w.ok ? '' : (lx ? 'สัปดาห์ ' + C.dn(lx.w) + ' คนละ ' + nf(lx.l) + ' หลุดช่วงปกติ ' + nf(w.lo) + '–' + nf(w.hi) + ' ' : '') + (ru ? 'ช่วง ' + C.dn(ru.from) + ' – ' + C.dn(ru.to) + ' สูงกว่าเฉลี่ยก่อนลดคน ' + ru.n + ' วันติด' : '');
      bars(c, day(), 'load'); return;
    }
    if (k === 'fin') {
      if (!r.nf) { el.innerHTML = none('ไม่มีเวลาเลิกของ ' + n, first(c, 'over') ? 'แอปเริ่มเก็บ ' + first(c, 'over') + ' จากปุ่มปิดกะ' : 'เก็บจากปุ่มปิดกะในสมุดกะ'); return; }
      var lb = lateBox(c);
      el.innerHTML = '<div class="two">' + dayPan('เลิกช้า ' + r.late + ' จาก ' + r.nf + ' คืน' + (r.worst && r.worst.over > 0 ? ' ช้าสุดวันที่ ' + C.dn(r.worst.d) : ''), '<span>' + HOT + 'เลิกช้า</span><span>' + OKI + 'เลิกก่อนเวลา</span>') + '<div class="pan pd"><h2>' + lb.h + '</h2>' + lb.t + '</div></div>';
      bars(c, day(), 'fin'); return;
    }
    if (k === 'ot') {
      if (!r.no) { el.innerHTML = none('ไม่มี OT ของ ' + n, first(c, 'ot') ? 'แอปเริ่มเก็บ ' + first(c, 'ot') : 'เก็บจาก OT ที่น้องกดในสมุดกะ'); return; }
      var tp = r.all.filter(function (x) { return x.ot > 0; }).sort(function (a, b) { return b.ot - a.ot; }).slice(0, 4);
      el.innerHTML = '<div class="two">' + dayPan('OT รวม ' + hr(r.otsum) + ' ชม. ใน ' + r.no + ' วัน', '<span><i class="ds"></i>เป้า ' + C.tg(c.t, 'ot', m).v + ' ชม.</span><span>' + HOT + 'เกินเป้า</span>') + '<div class="pan pd"><h2>OT ทั้งเดือน เท่ากับคนเพิ่ม ' + nf(r.otsum / 8) + ' คน-วัน</h2><p class="nt t0">คิดวันละ 8 ชม.' + (r.diag === 'short' ? ' ขณะที่เดือนนี้คนขาดอย่างน้อย ' + r.gap + ' คน-วัน' : '') + '</p>' +
        (tp.length ? tb(['OT มากสุด', 'ชม.', 'ต่อคน', 'เลิกช้า'], tp.map(function (x) { return [C.dn(x.d), '<b>' + x.ot + '</b>', C.ok(x) ? nf(C.load(x)) : '–', x.over > 0 ? dur(x.over) : x.over === null ? '–' : 'ทันเวลา']; })) : '') + '</div></div>';
      bars(c, day(), 'ot'); return;
    }
    if (k === 'ont') { el.innerHTML = dayPan('ส่งไม่ทันรวม ' + nf(r.missed) + ' ออเดอร์ ใน ' + r.ontN + ' วันที่ตอบ', '<span>' + HOT + 'ส่งไม่ทัน (ออเดอร์)</span>'); bars(c, day(), 'ont'); return; }
    var e = c.E[m];
    el.innerHTML = '<div class="pan pd"><h2>ลูกค้าเจอของผิด ' + nf(e.escaped) + ' ออเดอร์ จับได้ก่อนส่ง ' + nf(e.caught) + '</h2><p class="nt">ตอบแล้ว ' + e.answered + ' จาก ' + e.slots + ' กะ</p><div class="act" style="margin-top:10px"><a class="btn" href="../shiftlog/' + c.q + '#err">ดูรายการ</a></div></div>';
  }

  /* ══ มุมมองตาราง ══ */
  function monthRows(c) {
    var g = function (f) { return function (m) { var r = c.R[m]; return r.n ? f(r) : null; }; };
    return [['ออเดอร์ต่อวัน', g(function (r) { return nf(r.ord / r.n); })], ['คนต่อวัน', g(function (r) { return nf(r.used / r.n, 1); })], ['คนที่งานต้องการต่อวัน', g(function (r) { return nf(r.min / r.n, 1) + '–' + nf(r.max / r.n, 1); })],
      ['วันงานเกินคน', g(function (r) { return r.hot + ' / ' + r.n; })], ['วันคนเกินงาน', g(function (r) { return r.low + ' / ' + r.n; })]];
  }
  function kpis(c) { return KP.concat(any2(c)); }
  function table(c) {
    var r = c.R[c.m], t = C.tg(c.t, 'load', c.m), ms = c.MS.slice(-12), sel = function (m) { return m === c.m ? 'sel ' : ''; };
    return '<section class="pan"><div class="grid"><table><thead><tr><th>ทุกเดือน</th><th>เป้า</th>' + ms.map(function (m) { return '<th class="' + sel(m) + '">' + C.name(m) + '</th>'; }).join('') + '</tr></thead><tbody>' + monthRows(c).map(function (x) {
      return '<tr><th scope="row">' + x[0] + '</th><td></td>' + ms.map(function (m) { var v = x[1](m); return '<td class="' + sel(m) + (v === null ? 'lo' : '') + '">' + (v === null ? '–' : v) + '</td>'; }).join('') + '</tr>';
    }).join('') + kpis(c).map(function (x) {
      return '<tr><th scope="row">' + x.n + '</th><td>' + goal(c, x.k, c.m) + '</td>' + ms.map(function (m) { var v = val(c, x.k, m), p = pass(c, x.k, m); return '<td class="' + sel(m) + (p === false ? 'hot' : v === null ? 'lo' : '') + '">' + (v === null ? '–' : (p ? '' : '◆ ') + nf(v, x.dp)) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div></section><section class="pan ev"><div class="evh pd" style="margin:0;padding-bottom:12px"><h2>รายวัน ' + C.name(c.m) + '</h2><select class="fld" id="k-ts" aria-label="เลือกเดือน">' + c.MS.map(function (m) { return '<option value="' + m + '"' + (m === c.m ? ' selected' : '') + '>' + C.name(m) + ' ' + (+m.slice(0, 4) + 543) + '</option>'; }).join('') +
      '</select><button type="button" class="btn" data-a="xl">ดาวน์โหลด Excel</button></div><div class="grid"><table><thead><tr>' + ['วันที่', 'ออเดอร์', 'คน', 'ต้องการ', 'ต่อคน', 'ผล', 'เลิกเกิน', 'OT ชม.', 'ส่งไม่ทัน'].map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + r.all.map(function (x) {
      var o = C.ok(x), s = o ? C.state(x, t) : '';
      return '<tr><th scope="row">' + C.dn(x.d) + '</th><td' + (x.p && !o ? ' class="hot"' : '') + '>' + (x.odd !== null ? '? ' + nf(x.odd) : x.s ? nf(x.s) : x.p ? 'ไม่มียอด' : '–') + '</td><td>' + (x.p || (x.hol ? 'หยุด' : '–')) + '</td><td>' + (o ? Math.ceil(x.s / t.hi) + '–' + Math.floor(x.s / t.lo) : '–') + '</td><td>' + (o ? nf(C.load(x)) : '–') + '</td><td' + (s === 'hot' ? ' class="hot"' : '') + '>' +
        (s === 'hot' ? '◆ งานเกินคน' : s === 'low' ? '○ คนเกินงาน' : o ? '● พอดี' : '') + '</td><td' + (x.over > 0 ? ' class="hot"' : '') + '>' + (x.over === null ? '–' : x.over > 0 ? dur(x.over) : 'ทันเวลา') + '</td><td>' + (x.ot === null ? '–' : x.ot) + '</td><td>' + (x.miss === null ? '–' : nf(x.miss)) + '</td></tr>';
    }).join('') + '</tbody></table></div></section>';
  }
  /** สองแผ่นของไฟล์ Excel (แถวเป็น array) */
  function sheets(c) {
    var up = function (k, m) { var v = val(c, k, m); return v === null ? '' : Math.round(v * 100) / 100; };
    var a = [['เดือน', 'วันที่นับได้', 'ออเดอร์รวม', 'คน-วันที่ใช้', 'คน-วันน้อยสุดที่ต้องมี', 'คน-วันมากสุดที่ใช้ได้', 'ผล', 'วันงานเกินคน', 'วันคนเกินงาน', 'วันพอดี'].concat(kpis(c).map(function (x) { return x.n + (x.k === 'load' ? '' : x.k === 'ot' ? ' (ชม.)' : ' (%)'); }))];
    c.MS.forEach(function (m) { var r = c.R[m]; a.push([C.name(m) + ' ' + (+m.slice(0, 4) + 543), r.n, r.ord, r.used, r.min, r.max, { short: 'คนไม่พอ ' + r.gap, over: 'คนเกินงาน ' + r.gap, mis: 'วางไม่ตรงวัน', ok: 'พอดี', none: 'ข้อมูลยังน้อย' }[r.diag], r.hot, r.low, r.ok].concat(kpis(c).map(function (x) { return up(x.k, m); }))); });
    var b = [['วันที่', 'ออเดอร์', 'คน', 'ต้องการน้อยสุด', 'ใช้ได้มากสุด', 'ต่อคน', 'ผล', 'เลิกเกิน (นาที)', 'OT (ชม.)', 'ส่งไม่ทัน', 'ที่มา']];
    c.D.forEach(function (x) {
      var t = C.tg(c.t, 'load', x.d.slice(0, 7)), o = C.ok(x), v = function (z) { return z === null ? '' : z; };
      b.push([x.d, x.s || (x.odd !== null ? x.odd : ''), x.p || '', o ? Math.ceil(x.s / t.hi) : '', o ? Math.floor(x.s / t.lo) : '', o ? Math.round(C.load(x) * 10) / 10 : '', x.hol ? 'หยุด' : x.odd !== null ? 'ยอดน่าจะพิมพ์ผิด ไม่นับ' : !o ? 'ไม่มียอด ไม่นับ' : { hot: 'งานเกินคน', low: 'คนเกินงาน', ok: 'พอดี' }[C.state(x, t)], v(x.over), v(x.ot), v(x.miss), x.old ? 'ไฟล์ KPI เดิม' : 'แอปทีม']);
    });
    return [['รายเดือน', a], ['รายวัน', b]];
  }

  /* ══ ใบส่งเจ้านาย A4 ══ */
  /** ท้ายใบ · pic = รูป LINE (ไม่มีตารางตัวชี้วัด จึงไม่ต้องอธิบายเครื่องหมาย) */
  function foot(c, ms, pic) {
    var t = C.tg(c.t, 'load', c.m), src = function (f) { var a = ms.filter(function (m) { return c.R[m].days.some(function (x) { return x.old === f; }); }); return !a.length ? '' : (a.length > 1 ? C.name(a[0]) + '–' + C.name(a[a.length - 1]) : C.name(a[0])); }, o = src(true), n = src(false);
    return '1 คน-วัน = 1 คนทำงาน 1 วัน รวม OS · คนพอดีกับงาน = คนละ ' + t.lo + '–' + t.hi + ' ออเดอร์ต่อวัน · ' + (pic ? '' : '◆ ไม่ถึงเป้า · – ยังไม่ได้เก็บ · ') + (o ? o + ' จากไฟล์ KPI เดิม ' : '') + (n ? n + ' จากแอปทีม ' : '') + 'นับเฉพาะวันที่มีทั้งยอดและคน';
  }
  function askHtml(c) { var p = planRows(c); return '<div class="ask"><h3>ขอจัดคนตามยอด</h3><p>คนยืนพื้นวันละ ' + c.base + ' คน วันที่ออเดอร์เกิน ' + nf(c.base * p.hi) + ' เติม OS 1 คน ทุก ' + p.hi + ' ออเดอร์ที่เกิน</p>' + planHtml(p, true) + '</div>'; }
  function paper(c, ask) {
    var v = verdict(c, c.m), ms = c.MS.slice(0, c.MS.indexOf(c.m) + 1).slice(-6), l = like(c), lb = c.R[c.m].nf ? lateBox(c) : null, a = ask ? askHtml(c) : '';
    var chart = function (W) { return '<div><h3>คนต่อวัน เทียบกับที่งานต้องการ</h3><div class="cap"><span><i style="background:var(--zone)"></i>ที่งานต้องการ</span><span><i class="ln" style="background:var(--ok)"></i>ที่ใช้จริง</span><span><i class="ln" style="background:var(--hot)"></i>ไม่พอ หรือเกิน</span></div>' + monthChart(c, W, 190, ms) + '<div class="ms" style="grid-template-columns:repeat(' + ms.length + ',minmax(0,1fr))">' + ms.map(function (m) { var d = badge(c.R[m]); return '<div><b>' + C.name(m) + '</b><span' + (d[0] ? ' class="hot"' : '') + '>' + d[1] + '</span></div>'; }).join('') + '</div></div>'; };
    return '<div class="a4"><div class="pt1"><b>KPI ทีม Outbound' + (c.demo ? ' (ตัวเลขสมมติ)' : '') + '</b><span>' + C.full(c.m) + '</span></div><div><h2 class="ver">' + rich(v.h) + '</h2><p class="lead">' + rich(v.p).replace(/\n/g, '<br>') + '</p></div>' +
      (l.has ? '<div class="g2">' + chart(342) + '<div><h3>' + l.h + '</h3>' + likeHtml(c, l) + '<p class="nt">ก่อน = ก่อน ' + C.dn(c.cut) + (l.star ? ' · * ไม่ถึง 5 วัน' : '') + '</p></div></div>' : chart(690)) +
      '<div><h3>ตัวชี้วัด</h3>' + tb(['ตัวชี้วัด', 'เป้า'].concat(ms.map(C.name)), monthRows(c).slice(0, 2).map(function (x) { return [x[0], ''].concat(ms.map(function (m) { return x[1](m) || '–'; })); }).concat(kpis(c).map(function (q) {
        return [q.n + (q.k === 'load' ? '' : q.k === 'ot' ? ' (ชม.)' : ' (%)'), goal(c, q.k, c.m)].concat(ms.map(function (m) { var x = val(c, q.k, m), p = pass(c, q.k, m); return x === null ? '<span class="lo">–</span>' : p ? nf(x, q.dp) : '<span class="hot">◆ ' + nf(x, q.dp) + '</span>'; }));
      }))) + '</div>' + (lb ? '<div class="g2"><div><h3>' + lb.h + '</h3>' + lb.t + '</div>' + a + '</div>' : a) + '<div class="ft">' + foot(c, ms) + '</div></div>';
  }

  G.TeamKpiDraw = { nf: nf, hr: hr, esc: esc, dur: dur, rich: rich, KP: KP, K2: K2, val: val, rows: rows, pass: pass, goal: goal, verdict: verdict, badge: badge, monthScale: monthScale, hero: hero, score: score, evidence: evidence, waits: waits,
    like: like, planRows: planRows, table: table, sheets: sheets, paper: paper, foot: foot };
})(typeof window !== 'undefined' ? window : globalThis);
