/**
 * @file kpi-pic.js — รูปสรุป KPI ทีมส่งใน LINE (วาดบน canvas พื้นขาวเสมอ) — ข้อความกับตัวเลขชุดเดียวกับหน้า (kpi-draw.js)
 *
 * draw(c, ask) → Promise<canvas> กว้าง 1080 จุด (540 × 2) · c = สถานะแบบเดียวกับ kpi-draw.js · ask = ใส่ข้อเสนอจัดคน
 * file(canvas, ชื่อ) → Promise<File> · canShare() มือถือเปิดแผ่นแชร์รูปได้ไหม
 * send(File, share) → 'share' แชร์แล้ว | '' ปิดแผ่นแชร์ | 'copy' คัดลอกแล้ว | 'file' โหลดเป็นไฟล์แทน
 *
 * โหลดเป็น classic script เปิดเป็น window.TeamKpiPic
 */
(function (G) {
  'use strict';

  var F = "'Inter','Noto Sans Thai',sans-serif", W = 540, P = 28, S = 2;
  var INK = '#1E293B', MU = '#56657C', HOT = '#B4430A', HOTL = '#D9580D', OK = '#4F46E5', ZONE = '#DDE3F8', GRID = '#E9EEF5', LINE = '#E2E8F0';

  async function draw(c, ask) {
    var C = G.TeamKpi, V = G.TeamKpiDraw, nf = V.nf;
    try { await Promise.all([400, 600, 700].map(function (w) { return document.fonts.load(w + ' 14px ' + F, 'กขค 123'); })); } catch (e) {}
    var cv = document.createElement('canvas'), x = cv.getContext('2d'), seg = null;
    try { seg = new Intl.Segmenter('th', { granularity: 'word' }); } catch (e) {}
    var font = function (px, w) { x.font = (w || 400) + ' ' + px + 'px ' + F; };
    var tx = function (s, X, Y, px, w, col, al) { font(px, w); x.fillStyle = col || INK; x.textAlign = al || 'left'; x.fillText(String(s), X, Y); return x.measureText(String(s)).width; };
    var hl = function (Y, col, h) { x.fillStyle = col || LINE; x.fillRect(P, Y, W - P * 2, h || 1); };
    var rr = function (X, Y, w, h, r, col) { x.fillStyle = col; x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); x.fill(); };
    /** ตัดบรรทัดข้อความที่มีหลายแบบ → [[{s, w, tone, W}…]…] */
    var wrap = function (a, px, base, width) {
      var out = [[]], at = 0;
      a.forEach(function (p) {
        String(p[0]).split('\n').forEach(function (part, i) {
          if (i) { out.push([]); at = 0; }
          (seg ? Array.from(seg.segment(part), function (q) { return q.segment; }) : part.split(/( )/)).forEach(function (s) {
            var wt = p[1] === 'b' ? 600 : base; font(px, wt); var w = x.measureText(s).width;
            if (at + w > width && s !== ' ' && at) { out.push([]); at = 0; }
            if (!at && s === ' ') return;
            out[out.length - 1].push({ s: s, w: w, W: wt, tone: p[1] }); at += w;
          });
        });
      });
      return out;
    };
    var put = function (lines, Y, px, lh, col) { lines.forEach(function (l) { var X = P; l.forEach(function (t) { tx(t.s, X, Y + lh / 2, px, t.W, t.tone === 'h' ? HOT : t.tone === 'b' ? INK : col); X += t.w; }); Y += lh; }); return Y; };

    var v = V.verdict(c, c.m), ms = c.MS.slice(0, c.MS.indexOf(c.m) + 1).slice(-6), l = V.like(c), s = V.monthScale(c, ms), p = V.planRows(c), CW = W - P * 2;
    var h1 = wrap(v.h, 26, 700, CW), h2 = v.p.length ? wrap(v.p, 15, 400, CW) : [], CH = 170, RH = 31;
    var askT = wrap([['คนยืนพื้นวันละ ' + c.base + ' คน วันที่ออเดอร์เกิน ' + nf(c.base * p.hi) + ' เติม OS 1 คน ทุก ' + p.hi + ' ออเดอร์ที่เกิน', '']], 14, 400, CW - 32), pr = [p.rows[0], p.rows[2], p.rows[3]];
    var ft = wrap([[V.foot(c, ms, true), '']], 11, 400, CW);
    var H = P + 34 + h1.length * 35 + 6 + h2.length * 23 + 20 + (s ? 26 + 22 + CH + 44 + 18 : 0) + (l.has ? 28 + (l.rows.length + 1) * RH + 26 + 16 : 0) + (ask ? 44 + askT.length * 21 + 4 * RH + 34 : 0) + 14 + ft.length * 17 + P - 8;
    cv.width = W * S; cv.height = Math.ceil(H) * S; x.scale(S, S); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textBaseline = 'middle';

    var y = P;
    tx('KPI ทีม Outbound' + (c.demo ? ' (ตัวเลขสมมติ)' : ''), P, y + 8, 13, 600); tx(C.full(c.m), W - P, y + 8, 13, 400, MU, 'right'); hl(y + 21, INK, 2); y += 34;
    y = put(h1, y, 26, 35, INK) + 6; y = put(h2, y, 15, 23, MU) + 20;

    if (s) {
      tx('คนต่อวัน เทียบกับที่งานต้องการ', P, y + 9, 15, 700); y += 26;
      rr(P, y + 3, 11, 11, 3, ZONE); var lw = tx('ที่งานต้องการ', P + 17, y + 9, 12.5, 400, MU); rr(P + lw + 35, y + 7, 18, 4, 2, OK); lw += tx('ที่ใช้จริง', P + lw + 59, y + 9, 12.5, 400, MU); rr(P + lw + 77, y + 7, 18, 4, 2, HOTL); tx('ไม่พอ หรือเกิน', P + lw + 101, y + 9, 12.5, 400, MU); y += 22;
      var L = P + 30, w = (W - P - L) / s.q.length, Y = function (z) { return y + 10 + (CH - 16) * (1 - (z - s.lo) / (s.hi - s.lo)); };
      s.z.forEach(function (z) { x.fillStyle = GRID; x.fillRect(L, Y(z), W - P - L, 1); tx(z, L - 8, Y(z), 12, 400, MU, 'right'); });
      s.q.forEach(function (q, i) {
        var X = L + w * (i + 0.5), b = Math.min(58, w * 0.52), hot = q.d === 'short' || q.d === 'over', d = V.badge(c.R[q.m]);
        tx(C.name(q.m), X, y + CH + 12, 14, 600, INK, 'center'); tx(d[1], X, y + CH + 31, 12.5, d[0] ? 600 : 400, d[0] ? HOT : MU, 'center');
        if (!q.u) return;
        rr(X - b / 2, Y(q.b), b, Math.max(3, Y(q.a) - Y(q.b)), 6, ZONE); rr(X - b / 2 - 5, Y(q.u) - 2, b + 10, 4, 2, hot ? HOTL : OK);
        tx(nf(q.u, 1), X, q.d === 'short' ? Y(q.u) + 13 : Y(q.u) - 11, 12.5, 600, hot ? HOT : INK, 'center');
      });
      y += CH + 44 + 18;
    }
    var row = function (cs, xs, head, col0) { cs.forEach(function (t, i) { var a = Array.isArray(t) ? t : [t]; tx(a[0], xs[i], y + RH / 2, head ? 12.5 : 14, head ? 600 : a[1] ? 600 : 400, head ? MU : a[2] || INK, i ? 'right' : 'left'); }); y += RH; };
    if (l.has) {
      var hi = C.tg(c.t, 'load', c.m).hi, xs = [P, P + CW * 0.5, P + CW * 0.7, W - P];
      tx(l.h, P, y + 10, 15, 700); y += 28; row(['ออเดอร์ต่อวัน', 'คนก่อน', 'คนหลัง', 'ต่อคน ก่อน → หลัง'], xs, true);
      l.rows.forEach(function (r) { hl(y); row([r.n, r.a ? nf(r.a.p, 1) : '–', r.z ? [nf(r.z.p, 1) + (r.z.n < 5 ? '*' : ''), 1] : '–', [(r.a ? nf(r.a.l) : '–') + ' → ' + (r.z ? nf(r.z.l) : '–'), r.z && r.z.l > hi, r.z && r.z.l > hi ? HOT : INK]], xs); });
      tx('ก่อน = ก่อน ' + C.dn(c.cut) + (l.star ? ' · * ไม่ถึง 5 วัน' : ''), P, y + 13, 12, 400, MU); y += 42;
    }
    if (ask) {
      var top = y, bh = 44 + askT.length * 21 + 4 * RH + 12, x2 = [P + 16, P + CW * 0.68, W - P - 16];
      x.strokeStyle = INK; x.lineWidth = 2; x.beginPath(); if (x.roundRect) x.roundRect(P + 1, top + 1, CW - 2, bh - 2, 10); else x.rect(P + 1, top + 1, CW - 2, bh - 2); x.stroke();
      tx('ขอจัดคนตามยอด', P + 16, y + 22, 15, 700); y += 38;
      askT.forEach(function (t) { var X = P + 16; t.forEach(function (q) { tx(q.s, X, y + 10, 14, 400, INK); X += q.w; }); y += 21; });
      row(['คิดย้อนหลัง ' + p.n + ' วัน', 'ของจริง', 'จัดแบบนี้'], x2, true);
      pr.forEach(function (r) { x.fillStyle = LINE; x.fillRect(P + 16, y, CW - 32, 1); row([r[0], String(r[1]), [String(r[2]), 1]], x2); });
      y = top + bh + 22;
    }
    hl(y); y += 12; put(ft, y, 11, 17, MU);
    return cv;
  }

  /** รูปเป็นไฟล์ — ทำไว้ก่อนกด เพราะมือถือให้แชร์ / คัดลอกได้เฉพาะตอนที่กดจริง ๆ */
  async function file(cv, name) {
    var b = await new Promise(function (r) { cv.toBlob(r, 'image/png'); });
    if (!b) throw new Error('ทำรูปไม่ได้ ลองใหม่อีกครั้ง');
    return new File([b], name, { type: 'image/png' });
  }
  function canShare() { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } }
  async function send(f, share) {
    if (share) { try { await navigator.share({ files: [f] }); return 'share'; } catch (e) { if (e && e.name === 'AbortError') return ''; } }
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': f })]); return 'copy'; } catch (e) {}
    var a = document.createElement('a'), u = URL.createObjectURL(f);
    a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
    return 'file';
  }

  G.TeamKpiPic = { draw: draw, file: file, canShare: canShare, send: send };
})(typeof window !== 'undefined' ? window : globalThis);
