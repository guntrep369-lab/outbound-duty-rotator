/**
 * @file kpi-proof-draw.js — วาดแท็บ "ผลของแอป" กับใบ A4 ส่งเจ้านาย (ตัวเลข kpi-proof.js · ปุ่มกับข้อมูล kpi-app.js · สีและขนาด kpi.css ส่วน .pf)
 *
 * page(R, cfg, u, o) → HTML ของแท็บ · R = ผลของ TeamKpiProof.make (null = ยังไม่ถึงวันเริ่ม)
 *   u = {ev หลักฐานที่เปิดอยู่ hit scan esc late baht, f ตัวกรอง {k: t ชนิด | d วัน | h ชั่วโมง | p คู่, v} หรือ null, all ดูทั้งหมด, go ให้กล่องหล่นครั้งแรก}
 *   o = {W กว้างกี่จุด, phone, head หัวหน้า, trial {n, scan}}
 * paper(R, cfg, u, demo) → HTML ใบ A4 · u.baht = ใส่เรื่องเงิน (ได้เมื่อหัวหน้าตั้งค่าเองแล้ว)
 * fixBox(pair) → ตัวเลือกของปุ่ม "แก้แล้ว"
 *
 * กล่องส้ม 1 กล่อง = 1 ออเดอร์ที่ส่งผิดไปแล้วถ้าไม่ได้ยิง — มากเกินจะวาดทีละกล่อง ค่อยให้ 1 กล่องแทนหลายออเดอร์และบอกไว้
 * โหลดเป็น classic script หลัง kpi-draw.js kpi-proof.js เปิดเป็น window.TeamKpiProofDraw
 */
(function (G) {
  'use strict';

  var P = G.TeamKpiProof, V = G.TeamKpiDraw, C = G.TeamKpi, nf = P.nf, esc = V.esc, rich = V.rich;
  var ART = { size: 'et-size', item: 'et-item', slot: 'et-label', dead: 'rs-carrier', truck: 'ew-load', look: 'mascot-empty' };
  function art(k) { return G.TeamArt ? G.TeamArt.url(ART[k]) : '../art/' + ART[k] + '.webp'; }
  var fid = 0;                                                   // พื้นหลังรูปรถไม่ใสสนิท (ดำ 1%) ตัดทิ้งไม่ให้เห็นกรอบบนกระดาษขาว
  function hr(h) { return h + ':00–' + (h + 1) + ':00'; }

  /* ══ ชิ้นส่วน ══ */
  function svg(W, H, o, l) { return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="height:' + H + 'px"' + (l ? ' role="img" aria-label="' + esc(l) + '"' : '') + '>' + o + '</svg>'; }
  function bx(x, y, s, c, e) { return '<g><rect x="' + x + '" y="' + y + '" width="' + s + '" height="' + s + '" rx="' + s * 0.2 + '" fill="' + c + '"' + (e ? ' stroke="var(--ghost)" stroke-width="1.5" stroke-dasharray="4 3"' : '') + '/>' + (e ? '' : '<rect x="' + (x + s * 0.4) + '" y="' + y + '" width="' + s * 0.2 + '" height="' + s + '" fill="#fff" opacity=".5"/>') + '</g>'; }
  function bar(x, y, w, h) { var r = Math.max(0, Math.min(4, h, w / 2)); return 'M' + x + ' ' + (y + h) + 'V' + (y + r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'H' + (x + w - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'V' + (y + h) + 'Z'; }
  function base(x1, x2, y) { return '<line x1="' + x1 + '" x2="' + x2 + '" y1="' + y + '" y2="' + y + '" stroke="var(--bd2)" stroke-width="1.5"/>'; }
  function hit(x, w, H, d, tip) { return '<rect class="hit" ' + d + ' x="' + x + '" y="0" width="' + w + '" height="' + H + '" data-tip="' + esc(tip[0]) + '|' + esc(tip[1]) + '"/>'; }
  function match(c, f) { return !f || (f.k === 't' ? c.k === f.v : f.k === 'd' ? c.d === f.v : f.k === 'h' ? c.h === f.v : c.ps.indexOf(f.v) >= 0); }
  function fname(R, f) { var p = R.P.filter(function (x) { return x.k === f.v; })[0]; return f.k === 't' ? P.TN[f.v] : f.k === 'd' ? P.dd(f.v) : f.k === 'h' ? hr(f.v) : p ? p.a + ' กับ ' + p.b : ''; }

  /* ══ สายพาน: ซ้ายเข้าเครื่องยิง ของผิดตกลงถัง ขวาขึ้นรถ ══ */
  function belt(R, W) {
    var m = W < 560, g = m ? W * 0.36 : W * 0.4, H = m ? 112 : 134, y = m ? 76 : 92, s = m ? 20 : 26, st = m ? 34 : 44, o = '', x, e = !R || R.st === 'zero', lx = m ? 6 : 16;
    o += '<path d="M' + (g - 26) + ' ' + y + 'L' + (g - 34) + ' ' + H + 'H' + (g + 34) + 'L' + (g + 26) + ' ' + y + 'Z" fill="var(--hotb)"/><g class="rl">';
    for (x = g - 50 - s; x > (m ? 4 : 14); x -= st) o += bx(x, y - s, s, e ? 'none' : 'var(--ghost)', e);
    for (x = g + 44; x < W - (m ? 96 : 150); x += st) o += bx(x, y - s, s, e ? 'none' : 'var(--pri)', e);
    o += '</g><rect x="0" y="' + y + '" width="' + (g - 28) + '" height="9" rx="4.5" fill="var(--belt)"/><rect x="' + (g + 28) + '" y="' + y + '" width="' + (W - g - 28 - (m ? 70 : 96)) + '" height="9" rx="4.5" fill="var(--belt)"/>';
    for (x = 14; x < W - (m ? 80 : 110); x += 26) if (Math.abs(x - g) > 36) o += '<circle cx="' + x + '" cy="' + (y + 4.5) + '" r="2.6" fill="var(--sf)"/>';
    o += '<path d="M' + (g - 30) + ' ' + (y + 12) + 'V' + (y - 46) + 'a14 14 0 0 1 14-14h32a14 14 0 0 1 14 14V' + (y + 12) + 'h-10V' + (y - 40) + 'h-40V' + (y + 12) + 'Z" fill="#4338CA"/><rect x="' + (g - 20) + '" y="' + (y - 20) + '" width="40" height="3" rx="1.5" fill="#F43F5E"/>';
    if (!e && R.C.length) o += bx(g - s / 2, H - s + 3, s, 'var(--hot)');
    o += '<filter id="pfa' + (++fid) + '" x="0" y="0" width="1" height="1"><feComponentTransfer><feFuncA type="linear" slope="1.02" intercept="-.02"/></feComponentTransfer></filter><image filter="url(#pfa' + fid + ')" href="' + art('truck') + '" x="' + (W - (m ? 84 : 116)) + '" y="' + (y - (m ? 66 : 88)) + '" width="' + (m ? 80 : 106) + '" height="' + (m ? 80 : 106) + '"/>';
    if (!e) o += '<text x="' + lx + '" y="20" class="n">' + nf(R.scan) + '</text><text x="' + lx + '" y="38">ยิงตรวจจริง</text><text x="' + (g + 44) + '" y="20" class="n">' + nf(R.scan - R.esc.all) + '</text><text x="' + (g + 44) + '" y="38">ส่งออกถูกต้อง</text>';
    return svg(W, H, o, 'ออเดอร์ผ่านเครื่องยิง ของผิดถูกหยุดไว้ที่ด่าน ที่เหลือขึ้นรถ');
  }
  /** ถังส้ม 4 ใบ · u = null ไม่ให้กด (ใบ A4) · กล่องเยอะเกิน 1 กล่องแทนหลายออเดอร์ */
  function unit(R, cap) { return Math.max(1, Math.ceil(Math.max.apply(null, P.TY.map(function (t) { return R ? R.T[t[0]] : 0; })) / cap)); }
  function bins(R, u, cap) {
    var i = 0, q = unit(R, cap), f = u && u.f;
    return '<div class="bins">' + P.TY.map(function (t) {
      var n = R ? R.T[t[0]] : 0, on = R ? R.C.filter(function (c) { return c.k === t[0] && match(c, f); }).length : 0, b = '';
      for (var j = 0; j < Math.ceil(n / q); j++) b += '<i' + (j * q < on ? '' : ' class="off"') + ' style="--i:' + Math.min(i++, 40) + '"></i>';
      return '<button type="button" class="bin" data-pf="t" data-pv="' + t[0] + '" aria-pressed="' + !!(f && f.k === 't' && f.v === t[0]) + '"' + (n && u ? '' : ' disabled') + '><span class="t"><img src="' + art(t[0]) + '" alt="" width="34" height="34">' + t[1] + '<b>' + (R ? nf(n) : '–') + '</b></span><span class="bxs">' + (b || '<span class="nt">' + (R ? 'ไม่มี' : '') + '</span>') + '</span></button>';
    }).join('') + '</div>';
  }

  /* ══ กราฟ ══ */
  function lab(D, i) { return D.length < 9 || i === 0 || P.wd(D[i].d) === 1; }
  function dlab(D, i) { return D.length < 9 ? P.dd(D[i].d) : +D[i].d.slice(8); }
  function days(R, f, W, H) {
    var b = H - 24, D = R.D, w = W / D.length, s = Math.min(18, w - 5), mx = Math.max.apply(null, D.map(function (x) { return x.c; })), tall = mx * (s + 3) > b - 4, o = '';
    D.forEach(function (x, i) {
      var X = i * w + w / 2, a = R.C.filter(function (c) { return c.d === x.d; }); o += base(i * w + 2, (i + 1) * w - 2, b);
      if (tall) { var t = a.length / mx * (b - 20), on = a.filter(function (c) { return match(c, f); }).length / mx * (b - 20); if (t) o += '<path d="' + bar(X - s / 2, b - t, s, t) + '" fill="' + (on < t ? 'var(--ghost)' : 'var(--hot)') + '"/>' + (on && on < t ? '<path d="' + bar(X - s / 2, b - on, s, on) + '" fill="var(--hot)"/>' : '') + (a.length === mx ? '<text class="h" x="' + X + '" y="' + (b - t - 6) + '" text-anchor="middle">' + mx + '</text>' : ''); }
      else a.slice().sort(function (p, q) { return match(q, f) - match(p, f); }).forEach(function (c, j) { o += bx(X - s / 2, b - (j + 1) * (s + 3), s, match(c, f) ? 'var(--hot)' : 'var(--ghost)'); });
      if (lab(D, i)) o += '<text x="' + X + '" y="' + (H - 6) + '" text-anchor="middle"' + (f && f.k === 'd' && f.v === x.d ? ' class="v"' : '') + '>' + dlab(D, i) + '</text>';
      o += hit(i * w, w, H, 'data-pf="d" data-pv="' + x.d + '"', [P.dd(x.d), x.scan || a.length ? 'หยุดไว้ ' + a.length + ' ออเดอร์ ยิงเสร็จ ' + nf(x.scan) : 'ไม่มีงาน']);
    });
    return svg(W, H, o, 'จำนวนออเดอร์ที่หยุดไว้แต่ละวัน');
  }
  /** จอแคบใช้ปฏิทินแทนกราฟวัน นิ้วกดได้ */
  function cal(R, f) {
    var o = '<div class="cl">' + P.DW.map(function (x) { return '<span>' + x + '</span>'; }).join(''), i; for (i = 0; i < P.wd(R.D[0].d); i++) o += '<span></span>';
    return o + R.D.map(function (x) { return '<button type="button" data-pf="d" data-pv="' + x.d + '"' + (x.c ? '' : ' class="z"') + ' aria-pressed="' + !!(f && f.k === 'd' && f.v === x.d) + '" aria-label="' + P.dd(x.d) + ' หยุดไว้ ' + x.c + '">' + +x.d.slice(8) + '<b>' + (x.c || '') + '</b></button>'; }).join('') + '</div>';
  }
  /** แท่งรายชั่วโมง ตั้งแต่ชั่วโมงแรกที่มีงานถึงชั่วโมงสุดท้าย (หลังเที่ยงคืนต่อท้าย) */
  function hours(R, get, say, W, H, f, pick) {
    var k = function (h) { return h < 5 ? h + 24 : h; }, all = Object.keys(R.H).map(Number).concat(R.C.map(function (c) { return c.h; })).map(k), a = Math.min.apply(null, all.concat([12])), z = Math.max.apply(null, all.concat([17])), hs = []; for (; a <= z; a++) hs.push(a % 24);
    var b = H - 24, v = hs.map(get), mx = Math.max.apply(null, v.concat([1])), w = W / hs.length, o = base(0, W, b), top = false, ev = w < 24 ? 3 : 2;
    hs.forEach(function (h, i) {
      var t = v[i] / mx * (b - 26), on = !f || f.k !== 'h' || f.v === h; if (v[i]) o += '<path d="' + bar(i * w + 2, b - t, w - 4, t) + '" fill="' + (on ? 'var(--hot)' : 'var(--ghost)') + '"/>';
      if (v[i] === mx && v[i] && !top) { top = true; o += '<text class="h" x="' + (i * w + w / 2) + '" y="' + (b - t - 7) + '" text-anchor="middle">' + nf(mx) + '</text>'; }
      if (i % ev === 0) o += '<text x="' + (i * w + w / 2) + '" y="' + (H - 6) + '" text-anchor="' + (i ? 'middle' : 'start') + '"' + (i ? '' : ' dx="' + -(w / 2 - 2) + '"') + '>' + h + ':00</text>'; o += hit(i * w, w, H, pick ? 'data-pf="h" data-pv="' + h + '"' : '', [hr(h), say + ' ' + nf(v[i]) + ' ออเดอร์']);
    });
    return svg(W, H, o, 'จำนวนออเดอร์ต่อชั่วโมง');
  }
  function cover(R, W) {
    var H = 188, b = H - 24, D = R.D, mx = Math.max.apply(null, D.map(function (x) { return x.n; }).concat([1])), w = W / D.length, o = base(0, W, b);
    D.forEach(function (x, i) {
      var k = (b - 14) / mx, a = x.scan * k, p = (x.pass + x.left) * k, g = Math.min(w - 3, 26), X = i * w + (w - g) / 2;
      o += '<rect x="' + X + '" y="' + (b - a) + '" width="' + g + '" height="' + a + '" fill="var(--pri)"/>' + (p > 0.5 ? '<path d="' + bar(X, b - a - p - (a ? 2 : 0), g, p) + '" fill="var(--hot)"/>' : '');
      if (lab(D, i)) o += '<text x="' + (i * w + w / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + dlab(D, i) + '</text>';
      o += hit(i * w, w, H, '', [P.dd(x.d), x.n ? 'ยิงจริง ' + nf(x.scan) + (x.pass ? ', กดผ่าน ' + nf(x.pass) : '') + (x.left ? ', ไม่มีใครยิง ' + nf(x.left) : '') : 'ไม่มีงาน']);
    });
    return svg(W, H, o, 'ออเดอร์ที่ยิงจริงกับไม่ได้ยิงแต่ละวัน');
  }
  function tb(head, rows) { return '<table class="cmp">' + (head ? '<thead><tr>' + head.map(function (x) { return '<th scope="col">' + x + '</th>'; }).join('') + '</tr></thead>' : '') + '<tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th>' + r.slice(1).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; }
  function hot(v, t) { return '<b' + (v ? ' class="hot"' : '') + '>' + t + '</b>'; }
  function say(t, h) { return '<p class="say' + (h ? ' hot' : '') + '">' + t + '</p>'; }

  /* ══ หลักฐานของตัวเลขที่เลือก ══ */
  function one(n, e) { return e ? '1 ในทุก ' + nf(n / e) + ' ใบ' : '0'; }
  function evid(R, cfg, u, o) {
    var W = o.W - (o.phone ? 28 : 36), n = W < 824, L = n ? W : (W - 26) * 1.75 / 2.75, Q = n ? W : (W - 26) / 2.75, f = u.f;
    if (u.ev === 'hit') {
      var sh = P.shift(R), sm = L < 480, mine = function (h) { return R.C.filter(function (c) { return c.h === h; }).length; }; if (!R.C.length) return '<div class="full"><h3>ยังไม่เจอของผิด</h3><p class="nt">พอเครื่องหยุดของผิดได้ จะเห็นว่าเกิดวันไหน ช่วงไหน และคู่ไหนสลับบ่อย</p></div>';
      return '<div><h3>หยุดได้วันไหนบ้าง</h3><p class="nt">' + (sm ? 'เลขส้มคือจำนวนออเดอร์' : '1 กล่องคือ 1 ออเดอร์') + ' กดวันเพื่อดูรายการ</p>' + (sm ? cal(R, f) : '<div class="ch">' + days(R, f, L, 146) + '</div>') + '</div><div><h3>พลาดช่วงไหนของวัน</h3><p class="nt">จำนวนออเดอร์ที่หยุดได้ต่อชั่วโมง</p><div class="ch">' + hours(R, mine, 'หยุดไว้', Q, 146, f, true) + '</div></div>' +
        (sh ? '<div class="full">' + say(sh.p + '% ของที่ผิดเกิด' + sh.t + ' ทั้งที่ออเดอร์ช่วงนั้นมีแค่ ' + sh.q + '% ให้คนตรวจซ้ำช่วงนี้คุ้มกว่าตรวจทั้งวัน') + '</div>' : '');
    }
    if (u.ev === 'scan') {
      var h = P.peak(R), need = Math.max(0, Math.ceil(R.N * P.GOAL / 100) - R.scan);
      return '<div><h3>ยิงจริงครบทุกวันไหม</h3><p class="nt">จำนวนออเดอร์ต่อวัน</p><div class="ch">' + cover(R, L) + '</div><div class="cap"><span><i style="background:var(--pri)"></i>ยิงจริง</span><span><i style="background:var(--hot)"></i>ไม่ได้ยิงครบ</span></div></div><div><h3>กดผ่านช่วงไหน</h3><p class="nt">กดผ่าน ' + nf(R.pass) + ' ออเดอร์' + (R.left ? ' และไม่มีใครยิงเลย ' + nf(R.left) + ' ออเดอร์' : '') + '</p>' + (h === null ? '' : '<div class="ch">' + hours(R, function (x) { return (R.H[x] || [0, 0])[1]; }, 'กดผ่าน', Q, 150) + '</div>') +
        say(R.cov >= P.GOAL ? 'เกินเป้า ' + P.GOAL + '% แล้ว' : 'ขาดอีก ' + nf(need) + ' ออเดอร์จะถึงเป้า ' + P.GOAL + '%' + (h === null ? '' : ' กดผ่านมากสุดช่วง ' + hr(h)), R.cov < P.SAFE) + '</div>';
    }
    if (u.ev === 'esc') {
      var e = R.esc, r = [['ยิงครบ', nf(R.scan), hot(e.all, e.all), one(R.scan, e.all)], ['ไม่ได้ยิงครบ', nf(R.no), hot(e.not, e.not), one(R.no, e.not)]]; if (e.un) r.push(['ไม่รู้ว่ายิงไหม', '', hot(true, e.un), '']);
      return '<div><h3>ใบที่ยิง เทียบกับใบที่ไม่ได้ยิง</h3><p class="nt">เดือนเดียวกัน ทีมเดียวกัน ต่างแค่ยิงหรือไม่ยิง</p>' + tb(['', 'ออเดอร์', 'หลุดผิดถึงลูกค้า', 'เท่ากับ'], r) + (e.n && e.n < 5 ? '<p class="nt">ที่หลุดมีแค่ ' + e.n + ' ใบ ยังน้อย ให้ดูเป็นแนวโน้มก่อน</p>' : '') + (e.un ? '<p class="nt">ใส่เลขออเดอร์ตอนจดส่งผิด แอปจะรู้เองว่าใบนั้นได้ยิงไหม</p>' : '') + '</div>' +
        '<div><h3>เทียบกับ' + (R.was ? ' ' + C.name(R.was.m) + ' ' : 'เดือนก่อนมีแอป') + 'ไม่ได้</h3><p class="mut">' + (R.was && R.was.n !== null ? C.name(R.was.m) + ' จดว่าหยิบผิดไว้ ' + R.was.n + ' ครั้ง ตอนนั้นไม่มีเครื่องช่วยจับ ' : 'ตอนนั้นไม่มีเครื่องช่วยจับ ') + 'ตัวเลขที่มากขึ้นแปลว่า<b>มองเห็นมากขึ้น ไม่ใช่ผิดมากขึ้น</b></p><p class="nt">ที่หลุดถึงลูกค้ามาจากแท็บส่งผิดในสมุดกะ จดตอนโลจิสแจ้ง</p></div>';
    }
    if (u.ev === 'late') {
      if (!R.cars.length) return '<div class="full"><h3>ยังไม่มีออเดอร์ที่ยิงครบ</h3><p class="nt">เวลาที่แพ็กเสร็จรู้จากการยิงใบสุดท้าย</p></div>'; var miss = R.D.filter(function (x) { return x.miss; }).sort(function (a, b) { return b.miss - a.miss || (a.d < b.d ? -1 : 1); }).slice(0, 5);
      return '<div><h3>แพ็กเสร็จก่อนรถออก</h3><p class="nt">เทียบเวลายิงใบสุดท้ายกับเวลารถของแต่ละเจ้า คิดเฉพาะใบที่ยิงครบ</p>' + tb(['', 'รถออก', 'ออเดอร์', 'ไม่ทัน', 'ทันรถ'], R.cars.map(function (c) { if (c.bad === null) return [esc(c.car), 'ยังไม่ตั้ง', nf(c.all), '–', '–']; var p = (1 - c.bad / c.n) * 100; return [esc(c.car), (c.t ? esc(c.t) + (c.t < '12:00' ? '<small>เช้าวันส่ง</small>' : '') : '–'), nf(c.n), nf(c.bad), hot(p < 99, nf(p, 1) + '%')]; })) + '</div>' +
        '<div><h3>วันที่ไม่ทัน</h3>' + (miss.length ? tb(null, miss.map(function (x) { return [P.dd(x.d), '<b>ไม่ทัน ' + nf(x.miss) + '</b>']; })) : '<p class="mut">' + (R.ln ? 'ทันทุกวัน' : 'ตั้งเวลารถออกก่อน ถึงจะรู้ว่าทันไหม') + '</p>') + '</div>';
    }
    var st = function (k, v, t) { return o.head ? '<span class="stp"><button type="button" data-pfs="' + k + '" data-n="-1" aria-label="ลด">−</button><output>' + v + '</output><button type="button" data-pfs="' + k + '" data-n="1" aria-label="เพิ่ม">+</button></span>' : '<b>' + v + '</b>'; };
    return '<div><h3>ถ้าหลุดไป จะเสียเท่าไร</h3><p class="nt">' + (cfg.set ? 'หัวหน้าตั้งเอง' : 'ตอนนี้เป็นตัวเลขตัวอย่าง ตั้งให้ตรงกับของจริงก่อนใช้') + '</p><div class="fr"><span>ส่งผิด 1 ออเดอร์ เสียประมาณ<small>ค่ารับกลับ ค่าส่งใหม่ ค่าแพ็กซ้ำ</small></span>' + st('cost', '฿' + nf(cfg.cost)) + '</div><div class="fr"><span>น้องน่าจะเห็นเองอยู่แล้ว<small>ต่อให้ไม่มีเครื่อง ก็คงจับได้บางส่วน</small></span>' + st('self', cfg.self + '%') + '</div></div>' +
      '<div><h3>กันเงินไว้ได้ประมาณ</h3><p class="sum">฿' + nf(P.money(R, cfg)) + '</p><p class="mut">' + nf(R.C.length) + ' ออเดอร์ × ฿' + nf(cfg.cost) + ' หักที่น้องเห็นเอง ' + cfg.self + '%</p><p class="nt">เป็นการประเมิน ไม่ใช่เงินที่วัดได้จริง ใบส่งเจ้านายไม่ใส่ให้เองถ้าไม่ติ๊ก</p></div>';
  }

  var SC = [['hit', 'เจอของผิด', 'กี่ใบจากที่ยิงทั้งหมด'], ['scan', 'ยิงจริง', 'เป้า ' + P.GOAL + '%'], ['esc', 'หลุดถึงลูกค้า', 'จากแท็บส่งผิดในสมุดกะ'], ['late', 'ทันรถ', 'เทียบกับเวลารถแต่ละเจ้า'], ['baht', 'กันเงินไว้ได้', 'หัวหน้าใส่ค่าเสียหายต่อใบเอง']];
  function score(R, cfg, u) {
    var c = R && R.C.length, e = R && R.esc, p = R && P.pct(R), rate = R && R.scan >= P.MANY && R.cov >= P.SAFE;
    var v = !R ? {} : {
      hit: [rate && c ? '1 ใน ' + nf(R.scan / c) : nf(c), rate ? nf(c) + ' จาก ' + nf(R.scan) + ' ใบ' : 'ออเดอร์', 0],
      scan: [R.N ? R.cov + '%' : '–', R.cov < P.SAFE && R.N ? 'ต่ำกว่าเป้า ' + P.GOAL + '%' : 'เป้า ' + P.GOAL + '%', R.N && R.cov < P.SAFE],
      esc: [nf(e.n), !e.n ? 'ยังไม่มีแจ้ง' : e.all ? 'ยิงครบแล้ว ' + e.all + ' ใบ' : e.un ? 'ไม่รู้ว่ายิงไหม ' + e.un + ' ใบ' : 'ทุกใบไม่ได้ยิงครบ', e.all || e.n > 1],
      late: p === null ? ['–', R.cars.length ? 'ยังไม่ตั้งเวลารถ' : 'ยังไม่มีใบที่ยิงครบ', 0] : [nf(p, 1) + '%', 'ไม่ทัน ' + nf(R.lb) + ' ออเดอร์', p < 98],
      baht: ['~฿' + nf(P.money(R, cfg)), cfg.set ? 'ประเมิน แก้ได้' : 'ตัวอย่าง ยังไม่ได้ตั้ง', 0] };
    return '<div class="pfs">' + SC.map(function (x) { var y = v[x[0]]; return '<button type="button" data-pfe="' + x[0] + '" aria-pressed="' + !!(R && u.ev === x[0]) + '"' + (y && y[2] ? ' class="hot"' : '') + (R ? '' : ' disabled') + '><span>' + x[1] + '</span><b>' + (y ? y[0] : '–') + '</b><small>' + (y ? y[1] : x[2]) + '</small></button>'; }).join('') + '</div>';
  }

  /* ══ รายการ + คู่ที่สลับ ══ */
  function when(c) { return P.dd(c.d) + ' ' + c.hm; }
  function rows(L) { return '<table class="ls"><thead><tr><th scope="col">ออเดอร์</th><th scope="col">เวลา</th><th scope="col">หยิบมา</th><th scope="col">ที่ถูก</th></tr></thead><tbody>' + L.map(function (c) { return '<tr><td class="w"><b>' + esc(c.o) + '</b></td><td class="w">' + when(c) + '</td><td data-l="หยิบมา" class="hotx">' + esc(c.got) + '</td><td data-l="ที่ถูก">' + esc(c.want) + '</td></tr>'; }).join('') + '</tbody></table>'; }
  function list(R, u) {
    var a = R.C.filter(function (c) { return match(c, u.f); }), s = u.all ? a : a.slice(0, 8);
    return '<div class="ph"><h3>' + (u.f ? 'ที่หยุดไว้ ' + nf(a.length) + ' ออเดอร์' : 'ที่หยุดไว้ล่าสุด') + '</h3>' + (u.f ? '<button type="button" class="chip" data-pfc><span>' + esc(fname(R, u.f)) + '</span> ✕</button>' : '') + '</div>' + (a.length ? rows(s) + (a.length > s.length ? '<button type="button" class="btn sm" data-pfa>ดูทั้งหมด ' + nf(a.length) + '</button>' : '') : '<p class="mut">' + (u.f ? 'ไม่มีในช่วงนี้' : 'ยังไม่มี') + '</p>');
  }
  function fixSay(p) { return esc(p.fix.w) + ' ' + P.dd(p.fix.d) + (p.nd ? (p.wd ? ': ก่อน ' + p.was + ' ครั้งใน ' + p.wd + ' วัน' : ':') + ' หลัง ' + p.now + ' ครั้งใน ' + p.nd + ' วัน' : ' จะนับต่อให้เองว่าดีขึ้นไหม'); }
  function pairs(R, u, head) {
    if (!R.P.length) return '<div class="ph"><h3>คู่ที่หยิบสลับบ่อย</h3></div><p class="mut">ยังไม่มีคู่ที่สลับกัน</p>'; var L = u.more ? R.P : R.P.slice(0, 6);
    return '<div class="ph"><h3>คู่ที่หยิบสลับบ่อย</h3></div><ul class="pr">' + L.map(function (p) {
      return '<li><div class="r"><button type="button" data-pf="p" data-pv="' + esc(p.k) + '"' + (p.n ? '' : ' disabled') + '><b>' + esc(p.a) + '</b>' + esc(p.b) + '</button><span class="n' + (p.n ? '' : ' z') + '">' + p.n + '</span>' + (p.fix || !head ? '' : '<button type="button" class="btn sm" data-pfx="' + esc(p.k) + '">แก้แล้ว</button>') + '</div>' +
        (p.fix ? (head ? '<button type="button" class="fx" data-pfx="' + esc(p.k) + '">' + fixSay(p) + '</button>' : '<p class="fx">' + fixSay(p) + '</p>') : '') + '</li>';
    }).join('') + '</ul>' + (R.P.length > L.length ? '<button type="button" class="btn sm" data-pfm>ดูอีก ' + (R.P.length - L.length) + ' คู่</button>' : '') + (head ? '<p class="nt">ติดป้ายหรือย้ายที่เก็บแล้วกด “แก้แล้ว” หน้านี้จะนับก่อนกับหลังให้</p>' : '');
  }
  function fixBox(p) { return '<p class="mut">' + esc(p.a) + ' กับ ' + esc(p.b) + '</p><div class="pf-opt">' + P.HOW.map(function (x) { return '<button type="button" class="btn" data-a="pfFix" data-k="' + esc(p.k) + '" data-w="' + x + '">' + x + '</button>'; }).join('') + (p.fix ? '<button type="button" class="btn" data-a="pfFix" data-k="' + esc(p.k) + '" data-w="">ยังไม่ได้แก้ เอาออก</button>' : '') + '</div>'; }

  /* ══ ทั้งแท็บ ══ */
  function notes(R, cap) {
    var q = unit(R, cap), o = []; if (!R || R.st === 'zero') return 'พอเริ่มแล้ว ของผิดที่เครื่องหยุดไว้จะตกลงมาในช่องข้างบน กดดูได้ทีละช่อง';
    if (q > 1) o.push('1 กล่องคือ ' + q + ' ออเดอร์'); if (R.over || R.loose) o.push('ไม่นับรวม' + (R.over ? ' ยิงเกินจำนวน ' + nf(R.over) + ' ครั้ง เพราะอาจแค่ยิงซ้ำ' : '') + (R.loose ? (R.over ? ' และ' : ' ') + 'ของที่ไม่มีใบไหนใช้ ' + nf(R.loose) + ' ครั้ง' : ''));
    if (R.hand) o.push('มี ' + nf(R.hand) + ' ออเดอร์ที่กดนับเองบางชิ้น เพราะบาร์โค้ดยิงไม่ติด'); return o.join('<br>') || '1 กล่องคือ 1 ออเดอร์';
  }
  function page(R, cfg, u, o) {
    var v = P.verdict(R, cfg), e = !R || R.st === 'zero', cap = o.phone ? 30 : 60;
    var h = '<section class="pan hero' + (u.go ? ' go' : '') + '"><div class="top"><div><h2 class="ver">' + rich(v.h) + '</h2><p class="lead">' + rich(v.p) + '</p></div>' + (e ? '<img src="' + art('look') + '" alt="" width="84" height="84">' : '') + '</div><div class="belt">' + belt(R, o.W) + '</div>' + bins(e ? null : R, u, cap) + '<p class="ft nt">' + notes(R, cap) + '</p></section>';
    if (e) return h + '<section class="pan">' + score(null, cfg, u) + (o.trial ? '<p class="pd mut">ช่วงทดลองปิดไป ' + nf(o.trial.n) + ' ออเดอร์ ยิงครบจริง ' + nf(o.trial.scan) + ' ออเดอร์ ไม่เอามานับ</p>' : '') + '</section>';
    return h + '<section class="pan">' + score(R, cfg, u) + '<div class="evd">' + evid(R, cfg, u, o) + '</div></section><div class="tw"><section class="pan pd" id="pf-list">' + list(R, u) + '</section><section class="pan pd">' + pairs(R, u, o.head) + '</section></div>';
  }

  /* ══ ใบ A4 ══ */
  function paper(R, cfg, u, demo) {
    var v = P.verdict(R, cfg), p = P.pct(R), e = R.esc, m = u.baht && cfg.set, ex = R.C.filter(function (c) { return c.k === 'size' || c.k === 'item'; }).concat(R.C.filter(function (c) { return c.k === 'slot'; })).slice(0, 3), fx = R.P.filter(function (x) { return x.fix && x.nd; }).slice(0, 3), ps = v.p.filter(function (x) { return x[0] !== ' กดดูที่ หลุดถึงลูกค้า'; });
    var f3 = [['ยิงจริง', R.cov + '%', 'จาก ' + nf(R.N) + ' ออเดอร์'], p === null ? ['ออเดอร์ที่ยิงครบ', nf(R.scan), 'ยังไม่ได้ตั้งเวลารถ'] : ['แพ็กทันรถ', nf(p, 1) + '%', 'ไม่ทัน ' + nf(R.lb) + ' ออเดอร์'], m ? ['กันเงินไว้ได้ประมาณ', '฿' + nf(P.money(R, cfg)), 'คิดที่ ฿' + nf(cfg.cost) + ' ต่อออเดอร์ หัก ' + cfg.self + '%'] : ['หลุดผิดถึงลูกค้า', nf(e.n), !e.n ? 'ยังไม่มีแจ้ง' : e.all ? 'ยิงครบแล้ว ' + e.all + ' ใบ' : e.un ? 'ไม่รู้ว่ายิงไหม ' + e.un + ' ใบ' : 'ทุกใบไม่ได้ยิงครบ']];
    var er = [['ยิงครบ', nf(R.scan), hot(e.all, e.all)], ['ไม่ได้ยิงครบ', nf(R.no), hot(e.not, e.not)]]; if (e.un) er.push(['ไม่รู้ว่ายิงไหม', '', hot(true, e.un)]);
    return '<div class="a4 pf"><div class="pt1"><b>ผลของระบบยิงตรวจ ทีม Outbound' + (demo ? ' (ตัวเลขสมมติ)' : '') + '</b><span>' + P.range(R) + ' ' + (+R.m.slice(0, 4) + 543) + '</span></div><div><h2 class="ver">' + rich(v.h) + '</h2><p class="lead">' + rich(ps) + '</p></div>' +
      '<div><div class="belt">' + belt(R, 690) + '</div>' + bins(R, null, 24) + '</div><div class="f3">' + f3.map(function (x) { return '<div>' + x[0] + '<b>' + x[1] + '</b><span class="nt">' + x[2] + '</span></div>'; }).join('') + '</div>' +
      '<div class="g2"><div><h3>ยิงกับไม่ยิง ต่างกันแค่ไหน</h3>' + tb(['', 'ออเดอร์', 'หลุดผิด'], er) + '</div><div><h3>แก้ที่ต้นเหตุแล้ว</h3>' + (fx.length ? fx.map(function (x) { return '<p class="fxp"><b>' + esc(x.a) + ' กับ ' + esc(x.b) + '</b>' + esc(x.fix.w) + ' ' + C.dn(x.fix.d) + '<br>' + (x.wd ? 'ก่อน ' + x.was + ' ครั้งใน ' + x.wd + ' วัน ' : '') + 'หลัง ' + x.now + ' ครั้งใน ' + x.nd + ' วัน</p>'; }).join('') : '<p class="mut">ยังไม่มี</p>') + '<h3 class="nx">จะทำต่อ</h3><p>' + esc(P.todo(R)) + '</p></div></div>' +
      '<div><h3>หยุดได้วันไหนบ้าง <span class="nt">จำนวนออเดอร์ต่อวัน' + (unit(R, 24) > 1 ? ' ช่องข้างบน 1 กล่องคือ ' + unit(R, 24) + ' ออเดอร์' : '') + '</span></h3><div class="ch">' + days(R, null, 690, 106) + '</div></div>' + (ex.length ? '<div><h3>ตัวอย่างที่หยุดไว้</h3>' + rows(ex) + '</div>' : '') +
      '<div class="ft">นับเฉพาะออเดอร์ที่ผ่านระบบของทีม ไม่รวมออเดอร์จาก JST ใบที่หัวหน้ากดผ่านและใบที่ไม่มีใครยิงนับแยกว่าไม่ได้ยิง ยิงเกินจำนวนไม่นับ เพราะอาจแค่ยิงซ้ำ จำนวนที่หยุดได้มากขึ้นแปลว่ามองเห็นมากขึ้น ไม่ได้แปลว่าผิดมากขึ้น</div></div>';
  }
  /** เตือนก่อนส่งเจ้านาย */
  function warn(R) { return R.cov < P.SAFE ? say('ยิงจริงแค่ ' + R.cov + '% ส่งไปตอนนี้เจ้านายอาจถามกลับได้ รอให้เกิน ' + P.SAFE + '% ก่อนดีกว่า', true) : R.scan < P.MANY ? say('ยังไม่ถึง ' + P.MANY + ' ออเดอร์ ส่งได้ แต่ยังบอกไม่ได้ว่าผิดบ่อยแค่ไหน') : ''; }

  G.TeamKpiProofDraw = { page: page, paper: paper, warn: warn, fixBox: fixBox };
})(typeof window !== 'undefined' ? window : globalThis);
