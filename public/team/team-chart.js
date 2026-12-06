/**
 * @file team-chart.js — กราฟของแอปทีม: วาดเป็น SVG ไม่ใช้ไลบรารีนอก (เปิดไม่มีเน็ตก็ขึ้น)
 *
 * แต่ละกราฟเป็นฟังก์ชันคืน "ข้อความ SVG" (เทสต์ได้ เอาไปทำรูปส่ง LINE ได้) + mount() ใส่การกดให้:
 *   ชี้ = ป้ายตัวเลข · กด = เลือกจุด (หน้าเอาไปกรองกราฟอื่น / เปิดรายละเอียด) · ลาก = เลือกช่วง
 *   แป้นลูกศร ซ้าย/ขวา เลื่อนจุดที่เลือก · Esc = เลิกเลือก
 *
 * TeamChart.bars(opt, T)   แท่งรายวัน — opt.data[{label, v, prev?, late?, anom?, note?}] avg sel range hl dp
 * TeamChart.lines(opt, T)  เส้นหลายชุด แกนกลางศูนย์ (เช่น เลิกเกิน/ก่อนเวลากะ) — opt.series[{name, color, pts}]
 * TeamChart.trend(opt, T)  เส้นย้อนหลังรายเดือน + เส้นเป้า — opt.vals opt.labels opt.targets
 * TeamChart.hbars(opt, T)  แท่งแนวนอน มากสุดก่อน (Pareto) — opt.items[{id, label, n, pct}]
 * TeamChart.mount(el, kind, opt, on)  on.pick(i) on.range(a, b) on.clear() opt.tip(i) = HTML ป้าย
 * TeamChart.theme(dark)    สีของกราฟ (โหมดมืดเลือกสีของตัวเอง ไม่ใช่กลับสีเอา)
 * TeamChart.image(svg)     Promise<Image|null> — วาดลง canvas ของรูปส่ง LINE
 *
 * สีชุดข้อมูล: ฟ้า #257de0 / ส้ม #f47230 (มืด #338ced / #e76624) — ผ่านเช็คตาบอดสีของชุดสีอ้างอิงแล้ว
 * ตัวหนังสือใช้สีตัวหนังสือเสมอ ไม่ใช้สีของชุดข้อมูล · แกนเดียว ไม่มีกราฟสองแกน
 */
(function (G) {
  'use strict';

  var FONT = "'Inter','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif";

  function theme(dark) {
    return dark
      ? { bg: '#131C2E', text: '#E2E8F0', muted: '#94A3B8', grid: '#334155', s1: '#338ced', s2: '#e76624', bad: '#F87171', flag: '#FBBF24', sel: '#818CF8' }
      : { bg: '#FFFFFF', text: '#0F172A', muted: '#64748B', grid: '#E2E8F0', s1: '#257de0', s2: '#f47230', bad: '#DC2626', flag: '#D97706', sel: '#4F46E5' };
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f1(v) { return Math.round(v * 10) / 10; }
  function num(v, dp) { if (v === null || v === undefined || isNaN(v)) return '—'; var p = Math.pow(10, dp || 0); return (Math.round(v * p) / p).toLocaleString('en-US'); }
  /** ขอบบนของแกนที่เป็นเลขกลม ๆ (1, 2, 2.5, 5 × 10ⁿ) */
  function nice(v) {
    if (!(v > 0)) return 1;
    var e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
  }
  function svgOpen(w, h, label, extra) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + esc(label || '') +
      '" font-family="' + esc(FONT) + '" font-size="11"' + (extra || '') + '>';
  }
  function t(x, y, s, fill, a, more) { return '<text x="' + f1(x) + '" y="' + f1(y) + '" fill="' + fill + '"' + (a ? ' text-anchor="' + a + '"' : '') + (more || '') + '>' + esc(s) + '</text>'; }
  function line(x1, y1, x2, y2, c, w, dash) { return '<line x1="' + f1(x1) + '" y1="' + f1(y1) + '" x2="' + f1(x2) + '" y2="' + f1(y2) + '" stroke="' + c + '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>'; }
  /** แท่งมุมบนมน ฐานตรง (ปลายข้อมูลมน ติดเส้นฐาน) */
  function bar(x, y, w, h, fill, op) {
    var r = Math.min(3, w / 2, h);
    return '<path d="M' + f1(x) + ' ' + f1(y + h) + 'V' + f1(y + r) + 'Q' + f1(x) + ' ' + f1(y) + ' ' + f1(x + r) + ' ' + f1(y) + 'H' + f1(x + w - r) +
      'Q' + f1(x + w) + ' ' + f1(y) + ' ' + f1(x + w) + ' ' + f1(y + r) + 'V' + f1(y + h) + 'Z" fill="' + fill + '"' + (op < 1 ? ' fill-opacity="' + op + '"' : '') + '/>';
  }
  function path(pts, c, w, dash) {
    var d = '', on = false;
    pts.forEach(function (p) { if (!p) { on = false; return; } d += (on ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1]); on = true; });
    return d ? '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 2) + '" stroke-linejoin="round" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>' : '';
  }
  /** ที่กดได้ของแต่ละจุด — ใหญ่กว่าตัวกราฟ (ทั้งความสูง) กดง่ายบนมือถือ */
  function hits(x0, bw, n, top, h) {
    var s = '';
    for (var i = 0; i < n; i++) s += '<rect class="tc-hit" data-i="' + i + '" x="' + f1(x0 + i * bw) + '" y="' + top + '" width="' + f1(bw) + '" height="' + h + '" fill="transparent"/>';
    return s;
  }
  function halo(T) { return ' stroke="' + T.bg + '" stroke-width="3" stroke-linejoin="round" paint-order="stroke"'; }
  function inSel(i, o) { return o.range ? i >= o.range[0] && i <= o.range[1] : true; }
  function geo(o, L, R) { var n = Math.max(1, o.n); return { x0: L, bw: (o.w - L - R) / n, n: n }; }
  function meta(g, top, h) { return ' data-x0="' + f1(g.x0) + '" data-bw="' + f1(g.bw) + '" data-n="' + g.n + '" data-top="' + top + '" data-h="' + h + '"'; }

  /** แท่งรายวัน — prev = เส้นประช่วงเดียวกันเดือนก่อน · late = ขีดบนแท่ง · anom = วงแดง · note = ธง */
  function bars(o, T) {
    T = T || theme(false);
    var w = o.w || 680, h = o.h || 200, L = 44, R = 10, top = 22, bot = 22, d = o.data || [], n = d.length;
    var g = geo({ w: w, n: n }, L, R), ph = h - top - bot;
    var mx = 0;
    d.forEach(function (p) { if (p.v > mx) mx = p.v; if (o.prev && p.prev > mx) mx = p.prev; });
    if (o.avg > mx) mx = o.avg;
    mx = nice(mx * 1.05);
    var y = function (v) { return top + ph - (v / mx) * ph; };
    var dim = o.sel >= 0 || o.range || (o.hl && o.hl.length);
    var hl = {};
    (o.hl || []).forEach(function (k) { hl[k] = 1; });
    var s = svgOpen(w, h, o.label, meta(g, top, ph));
    if (o.range) s += '<rect x="' + f1(g.x0 + o.range[0] * g.bw) + '" y="' + top + '" width="' + f1((o.range[1] - o.range[0] + 1) * g.bw) + '" height="' + ph + '" fill="' + T.sel + '" fill-opacity="0.1"/>';
    [0, mx / 2, mx].forEach(function (v) { s += line(L, y(v), w - R, y(v), T.grid, v ? 0.6 : 1) + t(L - 6, y(v) + 4, num(v, mx < 10 ? 1 : 0), T.muted, 'end'); });
    var step = n > 20 ? 5 : n > 10 ? 2 : 1, bw = Math.max(2, g.bw - (g.bw > 8 ? 3 : 1));
    d.forEach(function (p, i) {
      var x = g.x0 + i * g.bw + (g.bw - bw) / 2, on = !dim || i === o.sel || (o.range && inSel(i, o)) || (o.hl && hl[p.key]);
      if (o.range && !inSel(i, o)) on = false;
      if (p.v !== null && p.v !== undefined && p.v > 0) {
        s += bar(x, y(p.v), bw, top + ph - y(p.v), T.s1, on ? 1 : 0.3);
        if (p.late) s += '<rect x="' + f1(x) + '" y="' + f1(y(p.v) - 5) + '" width="' + f1(bw) + '" height="3" rx="1" fill="' + T.text + '"' + (on ? '' : ' fill-opacity="0.3"') + '/>';
        if (p.anom) s += '<circle cx="' + f1(x + bw / 2) + '" cy="' + f1(y(p.v) - (p.late ? 11 : 7)) + '" r="3.5" fill="none" stroke="' + T.bad + '" stroke-width="2"/>';
      } else if (p.v === 0) s += line(x, top + ph - 0.5, x + bw, top + ph - 0.5, T.muted, 1);
      if (p.note) s += '<path d="M' + f1(x + bw / 2) + ' 16V4l7 3-7 3" fill="' + T.flag + '" stroke="' + T.flag + '" stroke-width="1.5" stroke-linejoin="round"/>';
      if (i === o.sel) s += '<rect x="' + f1(g.x0 + i * g.bw + 0.5) + '" y="' + (top - 2) + '" width="' + f1(g.bw - 1) + '" height="' + (ph + 2) + '" fill="none" stroke="' + T.sel + '" stroke-width="1.5" rx="3"/>';
      if (i % step === 0 || i === n - 1) s += t(g.x0 + i * g.bw + g.bw / 2, h - 6, p.label, i === o.sel ? T.text : T.muted, 'middle', i === o.sel ? ' font-weight="700"' : '');
    });
    if (o.prev) s += path(d.map(function (p, i) { return p.prev === null || p.prev === undefined ? null : [g.x0 + i * g.bw + g.bw / 2, y(p.prev)]; }), T.muted, 1.5, '3 3');
    // ป้ายเฉลี่ยมีขอบสีพื้น อ่านออกแม้ทับแท่ง
    if (o.avg > 0) s += line(L, y(o.avg), w - R, y(o.avg), T.text, 1, '5 4') + t(w - R, y(o.avg) - 4, 'เฉลี่ย ' + num(o.avg, o.dp), T.text, 'end', ' font-weight="600"' + halo(T));
    s += hits(g.x0, g.bw, n, 0, h);
    return s + '</svg>';
  }

  /** เส้นหลายชุดรอบเส้นศูนย์ — pts[i] = ค่า หรือ null (วันนั้นไม่มี) · zeroLabel = ชื่อเส้นศูนย์ */
  function lines(o, T) {
    T = T || theme(false);
    var w = o.w || 340, h = o.h || 190, L = 40, R = 30, top = 12, bot = 22, n = o.n || (o.labels || []).length;
    var g = geo({ w: w, n: n }, L, R), ph = h - top - bot, lo = 0, hi = 0;
    (o.series || []).forEach(function (sr) { sr.pts.forEach(function (v) { if (v !== null && v !== undefined) { if (v < lo) lo = v; if (v > hi) hi = v; } }); });
    var stp = o.step || 15;
    lo = Math.floor(Math.min(lo, -stp) / stp) * stp; hi = Math.ceil(Math.max(hi, stp) / stp) * stp;
    var y = function (v) { return top + (hi - v) / (hi - lo) * ph; }, cx = function (i) { return g.x0 + i * g.bw + g.bw / 2; };
    var s = svgOpen(w, h, o.label, meta(g, top, ph));
    if (o.range) s += '<rect x="' + f1(g.x0 + o.range[0] * g.bw) + '" y="' + top + '" width="' + f1((o.range[1] - o.range[0] + 1) * g.bw) + '" height="' + ph + '" fill="' + T.sel + '" fill-opacity="0.1"/>';
    if (o.sel >= 0) s += '<rect x="' + f1(g.x0 + o.sel * g.bw) + '" y="' + top + '" width="' + f1(g.bw) + '" height="' + ph + '" fill="' + T.sel + '" fill-opacity="0.16"/>';
    [lo, 0, hi].forEach(function (v) { s += line(L, y(v), w - R, y(v), v ? T.grid : T.muted, v ? 0.6 : 1) + t(L - 5, y(v) + 4, v > 0 ? '+' + v : String(v), T.muted, 'end'); });
    if (o.zeroLabel) s += t(L + 3, y(0) - 4, o.zeroLabel, T.muted);
    var step = n > 20 ? 5 : n > 10 ? 2 : 1;
    (o.labels || []).forEach(function (lb, i) { if (i % step === 0 || i === n - 1) s += t(cx(i), h - 6, lb, i === o.sel ? T.text : T.muted, 'middle', i === o.sel ? ' font-weight="700"' : ''); });
    var ends = [];
    (o.series || []).forEach(function (sr) {
      s += path(sr.pts.map(function (v, i) { return v === null || v === undefined ? null : [cx(i), y(v)]; }), sr.color, 2);
      var last = -1;
      sr.pts.forEach(function (v, i) {
        if (v === null || v === undefined) return;
        last = i;
        var on = !o.range || inSel(i, o);
        s += '<circle cx="' + f1(cx(i)) + '" cy="' + f1(y(v)) + '" r="' + (i === o.sel ? 4.5 : 3) + '" fill="' + sr.color + '" stroke="' + T.bg + '" stroke-width="1.5"' + (on ? '' : ' fill-opacity="0.3"') + '/>';
      });
      if (last >= 0) ends.push({ x: cx(last) + 6, y: y(sr.pts[last]) + 4, s: sr.short || sr.name });
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    ends.forEach(function (e, i) { if (i && e.y - ends[i - 1].y < 12) e.y = ends[i - 1].y + 12; s += t(e.x, e.y, e.s, T.text, '', halo(T)); });
    s += hits(g.x0, g.bw, n, 0, h);
    return s + '</svg>';
  }

  /** ย้อนหลังรายเดือน — targets[{v, label}] เส้นประ · sel = เดือนที่เปิดอยู่ */
  function trend(o, T) {
    T = T || theme(false);
    var w = o.w || 340, h = o.h || 190, L = 44, R = 46, top = 14, bot = 22, vals = o.vals || [], n = vals.length;
    var g = geo({ w: w, n: n }, L, R), ph = h - top - bot;
    var vs = vals.filter(function (v) { return v !== null && v !== undefined; }).concat((o.targets || []).map(function (x) { return x.v; }));
    var lo = o.min !== undefined ? o.min : Math.min.apply(null, vs.length ? vs : [0]), hi = o.max !== undefined ? o.max : Math.max.apply(null, vs.length ? vs : [1]);
    if (hi - lo < 0.2) { lo -= 0.1; hi += 0.1; }
    var y = function (v) { return top + (hi - v) / (hi - lo) * ph; }, cx = function (i) { return g.x0 + i * g.bw + g.bw / 2; };
    var s = svgOpen(w, h, o.label, meta(g, top, ph));
    if (o.sel >= 0) s += '<rect x="' + f1(g.x0 + o.sel * g.bw) + '" y="' + top + '" width="' + f1(g.bw) + '" height="' + ph + '" fill="' + T.sel + '" fill-opacity="0.12" rx="3"/>';
    [lo, (lo + hi) / 2, hi].forEach(function (v) { s += line(L, y(v), w - R, y(v), T.grid, 0.6) + t(L - 5, y(v) + 4, num(v, o.dp === undefined ? 1 : o.dp), T.muted, 'end'); });
    (o.targets || []).forEach(function (x) { s += line(L, y(x.v), w - R, y(x.v), T.muted, 1, '4 3') + t(w - R + 4, y(x.v) + 4, x.label, T.muted); });
    s += path(vals.map(function (v, i) { return v === null || v === undefined ? null : [cx(i), y(v)]; }), T.s1, 2);
    vals.forEach(function (v, i) {
      if (v !== null && v !== undefined) s += '<circle cx="' + f1(cx(i)) + '" cy="' + f1(y(v)) + '" r="' + (i === o.sel ? 5 : 4) + '" fill="' + T.s1 + '" stroke="' + T.bg + '" stroke-width="2"/>';
      s += t(cx(i), h - 6, (o.labels || [])[i] || '', i === o.sel ? T.text : T.muted, 'middle', i === o.sel ? ' font-weight="700"' : '');
    });
    var li = -1;
    vals.forEach(function (v, i) { if (v !== null && v !== undefined) li = i; });
    // ป้ายค่าล่าสุด — ชิดขอบบนก็ย้ายไปใต้จุด ไม่ให้ตกขอบ
    if (li >= 0) { var ly = y(vals[li]) - 9; if (ly < 11) ly = y(vals[li]) + 17; s += t(cx(li), ly, num(vals[li], o.dp === undefined ? 2 : o.dp) + (o.unit || ''), T.text, 'middle', ' font-weight="700"'); }
    s += hits(g.x0, g.bw, n, 0, h);
    return s + '</svg>';
  }

  /** แท่งแนวนอน มากสุดก่อน — ชื่อซ้าย ตัวเลขขวา · sel = id ที่เลือก */
  function hbars(o, T) {
    T = T || theme(false);
    var items = (o.items || []).slice(0, o.max || 6), w = o.w || 340, RH = 26, top = 4, LW = Math.min(150, w * 0.42), RW = 64;
    var h = o.h || top * 2 + Math.max(1, items.length) * RH, mx = 0;
    items.forEach(function (it) { if (it.n > mx) mx = it.n; });
    var bwMax = w - LW - RW - 8;
    var s = svgOpen(w, h, o.label, ' data-rows="' + items.length + '" data-rh="' + RH + '" data-top="' + top + '"');
    if (!items.length) s += t(8, 20, o.empty || 'ยังไม่มีข้อมูล', T.muted);
    items.forEach(function (it, i) {
      var y = top + i * RH, on = !o.sel || o.sel === it.id, bw = mx ? Math.max(3, it.n / mx * bwMax) : 0;
      var lb = String(it.label || ''); if (lb.length > 22) lb = lb.slice(0, 21) + '…';
      s += t(LW - 6, y + RH / 2 + 4, lb, on ? T.text : T.muted, 'end', o.sel === it.id ? ' font-weight="700"' : '');
      s += '<rect x="' + LW + '" y="' + (y + 6) + '" width="' + f1(bw) + '" height="' + (RH - 12) + '" rx="3" fill="' + T.s1 + '"' + (on ? '' : ' fill-opacity="0.3"') + '/>';
      s += t(LW + bw + 6, y + RH / 2 + 4, it.n + (it.pct !== undefined ? ' · ' + it.pct + '%' : ''), T.text);
      s += '<rect class="tc-hit" data-id="' + esc(it.id) + '" data-i="' + i + '" x="0" y="' + y + '" width="' + w + '" height="' + RH + '" fill="transparent"/>';
    });
    return s + '</svg>';
  }

  var KINDS = { bars: bars, lines: lines, trend: trend, hbars: hbars };
  var focusId = null;   // กดลูกศรแล้วหน้าวาดกราฟใหม่ — โฟกัสกลับมาที่กราฟเดิม กดต่อได้เลย

  /**
   * ใส่กราฟลง el พร้อมการกด — วาดใหม่ทั้งก้อนเมื่อหน้าเรียกซ้ำ (ง่ายกว่าแก้ทีละจุด กราฟเล็ก เร็วพอ)
   * on.pick(i, id) · on.range(a, b) (เฉพาะกราฟที่ส่ง on.range มา) · on.clear() · opt.tip(i) → HTML ป้าย
   */
  function mount(el, kind, opt, on) {
    if (!el) return;
    on = on || {};
    var dark = G.document && G.document.documentElement.classList.contains('tm-dark');
    var T = theme(dark);
    var o = {};
    for (var k in opt) o[k] = opt[k];
    o.w = Math.max(280, Math.round(el.clientWidth || o.w || 600));
    el.innerHTML = '<div class="tc-wrap" tabindex="0">' + KINDS[kind](o, T).replace('<svg ', '<svg class="tc-svg" ') + '<div class="tc-tip" hidden></div></div>';
    var wrap = el.firstChild, svg = wrap.firstChild, tip = wrap.lastChild;
    svg.removeAttribute('width'); svg.removeAttribute('height');
    svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block';
    var drag = null;
    function idxAt(ev) {
      if (kind === 'hbars') { var h = ev.target.closest && ev.target.closest('.tc-hit'); return h ? +h.getAttribute('data-i') : -1; }
      var r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, sx = vb.width / r.width;
      var x = (ev.clientX - r.left) * sx, x0 = +svg.getAttribute('data-x0'), bw = +svg.getAttribute('data-bw'), n = +svg.getAttribute('data-n');
      var i = Math.floor((x - x0) / bw);
      return i < 0 ? -1 : i >= n ? -1 : i;
    }
    function showTip(ev, i) {
      var html = i >= 0 && o.tip ? o.tip(i) : '';
      if (!html) { tip.hidden = true; return; }
      tip.innerHTML = html; tip.hidden = false;
      var r = wrap.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = Math.max(0, Math.min(r.width - tw, x + 12 + tw > r.width ? x - tw - 12 : x + 12)) + 'px';
      tip.style.top = Math.max(0, y - th - 10) + 'px';
    }
    function brush(a, b) {
      var old = svg.querySelector('.tc-brush'); if (old) old.remove();
      if (a < 0 || b < 0) return;
      var x0 = +svg.getAttribute('data-x0'), bw = +svg.getAttribute('data-bw'), lo = Math.min(a, b), hi = Math.max(a, b);
      var r = G.document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('class', 'tc-brush'); r.setAttribute('x', x0 + lo * bw); r.setAttribute('y', svg.getAttribute('data-top'));
      r.setAttribute('width', (hi - lo + 1) * bw); r.setAttribute('height', svg.getAttribute('data-h'));
      r.setAttribute('fill', T.sel); r.setAttribute('fill-opacity', '0.18'); r.setAttribute('pointer-events', 'none');
      svg.appendChild(r);
    }
    svg.addEventListener('pointermove', function (ev) {
      var i = idxAt(ev);
      if (drag) { if (i >= 0) { drag.b = i; brush(drag.a, drag.b); } }
      showTip(ev, i);
    });
    svg.addEventListener('pointerleave', function () { if (!drag) tip.hidden = true; });
    svg.addEventListener('pointerdown', function (ev) {
      var i = idxAt(ev);
      if (i < 0) return;
      drag = { a: i, b: i };
      if (on.range && svg.setPointerCapture) try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ไม่มีก็ลากไม่ข้ามขอบ */ }
    });
    svg.addEventListener('pointerup', function (ev) {
      if (!drag) return;
      var d = drag; drag = null;
      tip.hidden = true;
      if (on.range && d.a !== d.b) on.range(Math.min(d.a, d.b), Math.max(d.a, d.b));
      else if (on.pick) {
        var h = kind === 'hbars' && ev.target.closest ? ev.target.closest('.tc-hit') : null;
        on.pick(d.a, h ? h.getAttribute('data-id') : undefined);
      }
    });
    svg.addEventListener('pointercancel', function () { drag = null; brush(-1, -1); });
    wrap.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && on.clear) { focusId = el.id; on.clear(); ev.preventDefault(); return; }
      if (!on.pick || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
      var n = kind === 'hbars' ? +svg.getAttribute('data-rows') : +svg.getAttribute('data-n'), cur = o.sel >= 0 ? o.sel : -1;
      if (kind === 'hbars') return;
      var nx = ev.key === 'ArrowLeft' ? (cur < 0 ? n - 1 : cur - 1) : cur + 1;
      if (nx >= 0 && nx < n) { focusId = el.id; on.pick(nx); ev.preventDefault(); }
    });
    if (on.focus || (focusId && focusId === el.id)) { focusId = null; wrap.focus({ preventScroll: true }); }
  }

  /** ข้อความ SVG → รูป (ไว้วาดลง canvas) — ไม่ขึ้นใน 4 วิ = null */
  function image(svg) {
    return new Promise(function (ok) {
      if (typeof G.Image !== 'function' || typeof G.Blob !== 'function') return ok(null);
      var u = G.URL.createObjectURL(new G.Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      var im = new G.Image(), tm = setTimeout(function () { ok(null); }, 4000);
      im.onload = function () { clearTimeout(tm); G.URL.revokeObjectURL(u); ok(im); };
      im.onerror = function () { clearTimeout(tm); G.URL.revokeObjectURL(u); ok(null); };
      im.src = u;
    });
  }

  if (G.document && G.document.head && !G.document.getElementById('tc-css')) {
    var css = G.document.createElement('style');
    css.id = 'tc-css';
    css.textContent =
      '.tc-wrap{position:relative;outline:none;touch-action:pan-y;user-select:none;-webkit-user-select:none}' +
      '.tc-wrap:focus-visible{box-shadow:0 0 0 2px var(--wms-primary,#4F46E5);border-radius:6px}' +
      '.tc-svg .tc-hit{cursor:pointer}' +
      '.tc-tip{position:absolute;z-index:5;pointer-events:none;background:var(--wms-surface,#fff);color:var(--wms-text,#0F172A);border:1px solid var(--wms-border,#E2E8F0);' +
      'border-radius:8px;padding:6px 9px;font-size:12px;line-height:1.5;box-shadow:0 4px 14px rgba(15,23,42,.14);white-space:nowrap}' +
      '.tc-tip b{font-weight:700}.tc-tip .m{color:var(--wms-muted,#64748B)}';
    G.document.head.appendChild(css);
  }

  G.TeamChart = { FONT: FONT, theme: theme, nice: nice, bars: bars, lines: lines, trend: trend, hbars: hbars, mount: mount, image: image };
})(typeof window !== 'undefined' ? window : globalThis);
