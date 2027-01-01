/**
 * @file stats-stage.js — ภูเขากล่องสามมิติของหน้าสถิติยอดส่ง (วาดบน canvas ไม่ใช้ไลบรารี) เปิดเป็น window.StatsStage
 *
 * แถวหน้า = ปีเก่าสุด แถวหลัง = ปีล่าสุด · ความสูงเทียบกันตรง ๆ ได้ (ไม่มีเปอร์สเปกทีฟ)
 * M = {ys, v[y][i] = {v, part, ghost}, hl ปีที่เป็นกล่องจริง, pick เดือนที่เลือก, box ออเดอร์ต่อกล่อง, max, lab(i), flag ธงบนยอดสูงสุด}
 */
(function (G) {
  'use strict';
  var F = "Inter,'Noto Sans Thai',system-ui,sans-serif", BG = [20, 27, 66];
  // สีปีเก่า → ใหม่ (โทนเดียว เข้มไปสว่าง) · ปีที่เลือกเป็นสีกล่องกระดาษจริง
  var RAMP = [[58, 69, 138], [74, 88, 168], [93, 109, 196], [118, 135, 221], [152, 168, 240], [190, 202, 252]], KRAFT = [219, 168, 104], ZG = 1.3, MZ = (1 - .78 / ZG) / 2; // ZG = ระยะห่างระหว่างแถวปี
  function rgb(c, a) { return a === undefined ? 'rgb(' + c.map(Math.round).join() + ')' : 'rgba(' + c.map(Math.round).join() + ',' + a + ')'; }
  function mix(a, b, t) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * t; }); }
  function sh(c, k) { return k > 1 ? mix(c, [255, 255, 255], k - 1) : c.map(function (x) { return x * k; }); }
  function ramp(i, n) { var p = n < 2 ? 3 : i / (n - 1) * (RAMP.length - 1), a = Math.floor(p), b = Math.min(RAMP.length - 1, a + 1); return mix(RAMP[a], RAMP[b], p - a); }
  function nf(x) { return Math.round(x).toLocaleString('en-US'); }

  /** วางกล้อง — คืนตัวแปลงจากพิกัดพื้น (เดือน, ปี, สูง px) เป็นจอ */
  function cam(W, H, n, yaw, tilt, o) {
    var c = Math.cos(yaw), s = Math.sin(yaw), st = Math.sin(tilt), pad = o.pad, nd = (n + .9) * ZG, wf = 12.9 * Math.abs(c) + nd * Math.abs(s), df = 12.9 * Math.abs(s) + nd * Math.abs(c);
    var aw = W - pad[1] - pad[3], ah = H - pad[0] - pad[2], hm = ah * o.hk, u = Math.min(aw / wf, (ah - hm) / (df * st)); if (o.umax) u = Math.min(u, o.umax);
    hm = Math.min(ah - df * st * u, u * (o.cap || 6.2)); var cx = pad[3] + aw / 2, cy = H - pad[2] - df * st * u / 2 - Math.max(0, ah - hm - df * st * u) * .42;
    var f = function (x, z, h) { var dx = x - 6, dz = (z - n / 2) * ZG; return [cx + (dx * c - dz * s) * u, cy - (dx * s + dz * c) * st * u - (h || 0)]; };
    f.u = u; f.hm = hm; f.row = c * st * u * ZG; f.c = c; f.s = s; f.far = function (x, z) { return (x - 6) * s + (z - n / 2) * c; }; return f;
  }
  function poly(g, p, fill, line) { g.beginPath(); p.forEach(function (q, i) { i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.stroke(); } }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

  /** กล่องหนึ่งกอง สูง h (px) เริ่มที่ b · tape = กล่องจริง · wire = ยังไม่มีของ */
  function tower(g, f, x, z, b, h, bh, col, o) {
    var m = .11, x0 = x + m, x1 = x + 1 - m, z0 = z + MZ, z1 = z + 1 - MZ, nz = f.c >= 0 ? z0 : z1, nx = f.s >= 0 ? x0 : x1;
    var A = [x0, nz], B = [x1, nz], C = [nx, z0], D = [nx, z1], P = function (q, hh) { return f(q[0], q[1], hh); };
    var fr = [P(A, b), P(B, b), P(B, b + h), P(A, b + h)], sd = [P(C, b), P(D, b), P(D, b + h), P(C, b + h)], tp = [f(x0, z0, b + h), f(x1, z0, b + h), f(x1, z1, b + h), f(x0, z1, b + h)];
    if (o.wire) { if (!o.solid) { g.setLineDash([3, 3]); g.lineWidth = 1; } [fr, sd, tp].forEach(function (q, j) { poly(g, q, rgb(col, o.solid ? (j === 2 ? .5 : .17) : .07), rgb(col, o.solid ? .85 : .55)); }); g.setLineDash([]); return [fr, sd, tp]; }
    var gr = g.createLinearGradient(0, fr[2][1], 0, Math.max(fr[0][1], fr[1][1]) + .01); gr.addColorStop(0, rgb(sh(col, 1))); gr.addColorStop(1, rgb(sh(col, .8)));
    g.lineWidth = .6; poly(g, sd, rgb(sh(col, .66)), rgb(sh(col, .66))); poly(g, fr, gr, rgb(sh(col, .9))); poly(g, tp, rgb(sh(col, 1.24)), rgb(sh(col, 1.24)));
    if (o.tape) { // เทปกาวพาดกลางกล่อง หน้ากับฝา
      var tc = [248, 226, 190], t0 = .41, t1 = .59;
      if (f.c > .2) poly(g, [lerp(fr[0], fr[1], t0), lerp(fr[0], fr[1], t1), lerp(fr[3], fr[2], t1), lerp(fr[3], fr[2], t0)], rgb(tc, .5));
      poly(g, [lerp(tp[0], tp[1], t0), lerp(tp[0], tp[1], t1), lerp(tp[3], tp[2], t1), lerp(tp[3], tp[2], t0)], rgb(tc, .78));
    }
    if (bh > 2.6) { g.lineWidth = bh > 9 ? 1.2 : .8; for (var k = Math.ceil((b + .01) / bh) * bh; k < b + h - .8; k += bh) { var a1 = P(A, k), b1 = P(B, k), c1 = P(C, k), d1 = P(D, k); g.strokeStyle = rgb(sh(col, .44), o.tape ? .75 : .6); g.beginPath(); g.moveTo(a1[0], a1[1]); g.lineTo(b1[0], b1[1]); g.moveTo(c1[0], c1[1]); g.lineTo(d1[0], d1[1]); g.stroke(); } }
    return [fr, sd, tp];
  }
  function text(g, t, x, y, px, col, al, w) { g.font = (w || 600) + ' ' + px + 'px ' + F; g.textAlign = al || 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, x, y); }
  function pill(g, t, x, y, px, bg, fg, W) { g.font = '700 ' + px + 'px ' + F; var w = g.measureText(t).width + px * .95, h = px * 1.55, l = Math.max(3, Math.min(W - w - 3, x - w / 2)); g.beginPath(); g.roundRect(l, y - h / 2, w, h, h * .32); g.fillStyle = bg; g.fill(); text(g, t, l + w / 2, y + px * .06, px, fg, 'center', 700); return { l: l, r: l + w, t: y - h / 2, b: y + h / 2 }; }

  /** วาดทั้งฉาก · T(y, i) = สัดส่วนที่ขึ้นแล้ว 0..1 (แอนิเมชัน) · คืนรายการรูปไว้หาว่านิ้วชี้กองไหน */
  function draw(g, W, H, M, V) {
    var n = M.ys.length, f = cam(W, H, n, V.yaw, V.tilt, V), px = V.px, hit = [], K = f.hm / M.max, bh = M.box * K;
    if (!V.nobg) { var bg = g.createRadialGradient(W * .54, H * .56, 10, W * .54, H * .56, Math.max(W, H) * .72); bg.addColorStop(0, '#2B3676'); bg.addColorStop(.55, '#1A2250'); bg.addColorStop(1, '#10163A'); g.fillStyle = bg; g.fillRect(0, 0, W, H); }
    // พื้นคลัง
    var e = .45, fl = [f(-e, -e), f(12 + e, -e), f(12 + e, n + e), f(-e, n + e)]; poly(g, fl, 'rgba(160,178,255,.075)', 'rgba(170,186,255,.2)');
    g.lineWidth = 1; g.strokeStyle = 'rgba(170,186,255,.1)'; g.beginPath(); for (var i = 0; i <= 12; i++) { var a = f(i, 0), b = f(i, n); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } for (i = 0; i <= n; i++) { a = f(0, i); b = f(12, i); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke();
    if (M.pick !== null) { var p0 = [f(M.pick, -e), f(M.pick + 1, -e), f(M.pick + 1, n + e), f(M.pick, n + e)]; poly(g, p0, 'rgba(255,226,180,.17)', 'rgba(255,226,180,.42)'); }
    // เงาใต้กอง
    M.ys.forEach(function (y, z) { for (var i = 0; i < 12; i++) if (M.v[y][i] && M.v[y][i].v) { var q = [f(i + .02, z + .02), f(i + 1.16, z + .02), f(i + 1.16, z + .98), f(i + .02, z + .98)]; poly(g, q, 'rgba(6,9,30,.34)'); } });
    var zs = M.ys.map(function (y, i) { return i; }), xs = Array.from({ length: 12 }, function (q, i) { return i; }); if (f.c >= 0) zs.reverse(); if (f.s >= 0) xs.reverse();
    var tags = [], flag = null;
    zs.forEach(function (z) { var y = M.ys[z]; xs.forEach(function (x) {
      var c = M.v[y][x]; if (!c) return; var T = V.grow ? V.grow(z, x) : 1, hl = y === M.hl, on = M.pick === x, col = hl ? KRAFT : ramp(z, n); if (M.pick !== null && !on) col = mix(col, BG, hl ? .34 : .46); if (V.hov && V.hov[0] === y && V.hov[1] === x) col = mix(col, [255, 255, 255], .16);
      var h = (c.v || 0) * K, out = []; if (c.ghost) out = tower(g, f, x, z, 0, c.ghost * K * T, bh, hl ? KRAFT : col, { wire: 1 });
      if (h > 0) {
        var got = h * T, nb = Math.max(1, Math.ceil(h / bh)), sol = V.fall ? Math.floor(nb * T) * bh : got; if (T >= 1) sol = h;
        if (sol > .4) out = tower(g, f, x, z, 0, Math.min(h, sol), bh, col, { tape: hl });
        if (V.fall && T < 1) { var fr = nb * T - Math.floor(nb * T), top = Math.min(h, sol), dh = Math.min(bh, h - top); if (dh > .5) tower(g, f, x, z, top + (1 - fr * fr) * f.hm * .55, dh, 1e9, col, { tape: hl }); }
      }
      if (out.length) hit.push({ y: y, i: x, p: out });
      var tt = f(x + .5, z + .5, Math.max(h, c.ghost && T >= 1 ? c.ghost * K : 0) * T); if (on && T >= .98 && (c.v || c.ghost)) tags.push({ t: c.v ? nf(c.v) + (c.part ? ' ' + c.part : '') : 'คาด ' + nf(c.ghost), x: tt[0], y: tt[1], hl: hl, v: c.v });
      if (M.flag && M.flag.y === y && M.flag.i === x && T >= .98) flag = tt;
    }); });
    // ปีที่เลือกหลบหลังกองที่สูงกว่า — ลากเส้นขอบให้เห็นทะลุ
    var zh = M.ys.indexOf(M.hl), hv = function (z, x) { var c = z >= 0 && z < n && M.v[M.ys[z]][x]; return c ? (c.v || 0) * K * (V.grow ? V.grow(z, x) : 1) : 0; };
    if (zh >= 0) for (i = 0; i < 12; i++) { var h0 = hv(zh, i); if (h0 < 1 || (M.pick !== null && M.pick !== i) || (M.pick === null && M.v[M.hl][i].ghost)) continue; var hid = false; for (var d = f.c >= 0 ? -1 : 1, q2 = zh + d, st2 = 1; q2 >= 0 && q2 < n; q2 += d, st2++) if (hv(q2, i) - h0 > st2 * Math.abs(f.row) + 2) hid = true; if (hid) { g.save(); g.lineWidth = V.px / 9; g.lineJoin = 'round'; tower(g, f, i, zh, 0, h0, 1e9, [246, 205, 146], { wire: 1, solid: 1 }); g.restore(); } }
    // ธงบนยอดสูงสุด
    if (flag && !(M.pick === M.flag.i)) { var fh = px * 2.5; g.strokeStyle = '#F8E2BE'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(flag[0], flag[1]); g.lineTo(flag[0], flag[1] - fh); g.stroke(); g.font = '700 ' + px + 'px ' + F; var ft = M.flag.t, fw = g.measureText(ft).width + px * 1.5, rt = flag[0] + fw > W - 4 ? -1 : 1, fy = flag[1] - fh, hh = px * 1.6; g.beginPath(); g.moveTo(flag[0], fy); g.lineTo(flag[0] + rt * fw, fy); g.lineTo(flag[0] + rt * (fw - px * .45), fy + hh / 2); g.lineTo(flag[0] + rt * fw, fy + hh); g.lineTo(flag[0], fy + hh); g.closePath(); g.fillStyle = '#F8E2BE'; g.fill(); text(g, ft, flag[0] + rt * (fw / 2 - px * .18), fy + hh / 2 + px * .05, px, '#3A2A10', 'center', 700); }
    // ชื่อเดือน ชื่อปี
    var fz = f.c >= 0 ? -e : n + e, lx = f.s >= 0 ? -e : 12 + e; M.axis = [];
    for (i = 0; i < 12; i++) { var q = f(i + .5, fz), on = M.pick === i; if (on || W >= 350 || i % 2 === 0) text(g, M.lab(i), q[0], q[1] + px * 1.05, on ? px * 1.1 : px, on ? '#FFE9C6' : 'rgba(214,222,255,.8)', 'center', on ? 700 : 500); M.axis.push([q[0], q[1] + px]); }
    M.ys.forEach(function (y, z) { var q = f(lx, z + .5), hl = y === M.hl; if (M.ys[0] > 9) text(g, V.yy ? String(y).slice(2) : String(y), q[0] - px * .5 * Math.sign(f.s || 1) * 1, q[1], px, hl ? '#FFE0AE' : 'rgba(214,222,255,.72)', f.s >= 0 ? 'right' : 'left', hl ? 700 : 500); });
    // ตัวเลขของเดือนที่เลือก — ดันหลบกันขึ้นบน
    tags.sort(function (a, b) { return b.y - a.y; }); var put = []; tags.forEach(function (t) { var y = t.y - px * 1.25, w = px * 4.2, k = 0; while (k++ < 12 && put.some(function (r) { return Math.abs(r.x - t.x) < w && Math.abs(r.y - y) < px * 1.68; })) y -= px * .5; put.push({ x: t.x, y: y }); pill(g, t.t, t.x, y, px * 1.04, t.hl ? '#F3C98B' : 'rgba(11,16,46,.86)', t.hl ? '#2E1F08' : '#E4E9FF', W); });
    return hit;
  }
  function inside(p, x, y) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
  function find(hit, x, y) { for (var i = hit.length - 1; i >= 0; i--) if (hit[i].p.some(function (p) { return inside(p, x, y); })) return hit[i]; return null; }
  G.StatsStage = { draw: draw, find: find, ramp: ramp, rgb: rgb, KRAFT: KRAFT, mix: mix };
})(typeof window !== 'undefined' ? window : globalThis);
