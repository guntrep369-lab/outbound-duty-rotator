/**
 * @file pickup-draw.js — ส่งมอบด่วน: งานวาดบน canvas (ต้องมีเบราว์เซอร์)
 *
 * window.PickupDraw
 *   shrink(file, max?) → {blob, w, h, t}     รูปจากกล้อง → ด้านยาวไม่เกิน 1280 · JPEG 0.85 (ยังไม่พิมพ์ตัวหนังสือ)
 *   stamp(blob, lines) → Blob                 พิมพ์เลขออเดอร์ · วันเวลา · ชื่อคนถ่าย ลงแถบล่างของรูป แล้วบีบ JPEG ~150 KB (0.7 → 0.5)
 *   pad(canvas, onChange) → {clear, empty, blob}   ช่องเซ็นด้วยนิ้ว (เก็บเส้นแบบสัดส่วน หมุนจอ / ย่อจอแล้วไม่หาย)
 *   card(o) → canvas                          การ์ดสรุปส่ง LINE: รูป ออเดอร์ เวลา ประเภท ทะเบียน กล่อง ผู้รับ ลายเซ็น
 *   monthCard(s, p) → canvas                  📊 รูปสรุปเดือนส่ง LINE (s = TeamPickup.monthSum · p = เดือนก่อน) กราฟจาก TeamChart
 *   fonts()                                   โหลดฟอนต์ไทยก่อนวาด (ไม่มีก็วาดด้วยฟอนต์เครื่อง)
 */
(function (G) {
  'use strict';

  var FONT = "'Inter','Noto Sans Thai',sans-serif";
  function P() { return G.TeamPickup; }
  function canvas(w, h) { var c = G.document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function toBlob(cv, type, q) { return new Promise(function (ok) { cv.toBlob(ok, type, q); }); }

  async function fonts() {
    try { await Promise.all([500, 700].map(function (w) { return G.document.fonts.load(w + ' 16px ' + FONT, 'กขค ABC 123'); })); } catch (e) { /* ฟอนต์เครื่อง */ }
  }
  /** Blob → รูปที่วาดได้ · หมุนตาม EXIF ของกล้อง */
  async function decode(blob) {
    if (G.createImageBitmap) {
      try { return await G.createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* ลองแบบ <img> */ }
    }
    return new Promise(function (ok, bad) {
      var u = G.URL.createObjectURL(blob), im = new G.Image();
      im.onload = function () { ok(im); setTimeout(function () { G.URL.revokeObjectURL(u); }, 2000); };
      im.onerror = function () { G.URL.revokeObjectURL(u); bad(P().fail('เปิดรูปนี้ไม่ได้ — ถ่ายใหม่อีกครั้ง')); };
      im.src = u;
    });
  }
  function dims(img) { return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }; }

  async function shrink(file, max) {
    var img = await decode(file), d = dims(img), s = P().fitSize(d.w, d.h, max || 1280), cv = canvas(s.w, s.h);
    cv.getContext('2d').drawImage(img, 0, 0, s.w, s.h);
    if (img.close) img.close();
    var b = await toBlob(cv, 'image/jpeg', 0.85);
    if (!b) throw P().fail('ทำรูปไม่ได้ — ถ่ายใหม่อีกครั้ง');
    return { blob: b, w: s.w, h: s.h, t: Date.now() };
  }

  /** ตัดข้อความให้พอดีความกว้าง (ต่อท้าย …) */
  function fit(x, t, w) {
    if (x.measureText(t).width <= w) return t;
    var a = Array.from(t);
    while (a.length > 1 && x.measureText(a.join('') + '…').width > w) a.pop();
    return a.join('') + '…';
  }
  async function stamp(src, lines) {
    var img = await decode(src), d = dims(img), cv = canvas(d.w, d.h), x = cv.getContext('2d');
    x.drawImage(img, 0, 0, d.w, d.h);
    if (img.close) img.close();
    var fs = Math.max(18, Math.round(Math.min(d.w, d.h) * 0.036)), pad = Math.round(fs * 0.6), lh = Math.round(fs * 1.35);
    var bh = pad * 2 + lh * lines.length;
    x.fillStyle = 'rgba(15,23,42,.62)'; x.fillRect(0, d.h - bh, d.w, bh);
    x.fillStyle = '#fff'; x.textBaseline = 'top';
    lines.forEach(function (t, i) {
      x.font = (i ? '500 ' : '700 ') + (i ? Math.round(fs * 0.86) : fs) + 'px ' + FONT;
      x.fillText(fit(x, t, d.w - pad * 2), pad, d.h - bh + pad + i * lh);
    });
    var q = P().Q_STEPS[0], b = await toBlob(cv, 'image/jpeg', q), n;
    while (b && (n = P().nextQuality(b.size, q)) !== null) { q = n; b = await toBlob(cv, 'image/jpeg', q); }
    if (!b) throw P().fail('ทำรูปไม่ได้ ลองใหม่อีกครั้ง');
    return b;
  }

  /* ── ช่องเซ็นด้วยนิ้ว ── */
  function pad(cv, onChange) {
    var strokes = [], cur = null, dpr = 1, x = null;
    function size() {
      var r = cv.getBoundingClientRect();
      if (!r.width) return;
      dpr = Math.min(G.devicePixelRatio || 1, 3);
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      x = cv.getContext('2d'); redraw();
    }
    function line(ctx, w, h, s, lw) {
      ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0F172A';
      ctx.beginPath();
      s.forEach(function (p, i) { if (i) ctx.lineTo(p[0] * w, p[1] * h); else ctx.moveTo(p[0] * w, p[1] * h); });
      if (s.length === 1) ctx.lineTo(s[0][0] * w + 0.1, s[0][1] * h);
      ctx.stroke();
    }
    function redraw() {
      if (!x) return;
      x.clearRect(0, 0, cv.width, cv.height);
      strokes.forEach(function (s) { line(x, cv.width, cv.height, s, 2.8 * dpr); });
    }
    function pt(e) { var r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; }
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (er) {}
      cur = [pt(e)]; strokes.push(cur); redraw();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!cur) return;
      e.preventDefault();
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (evs.length ? evs : [e]).forEach(function (ev) { cur.push(pt(ev)); });
      redraw();
    });
    function up() { if (cur) { cur = null; if (onChange) onChange(); } }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('lostpointercapture', up);
    if (G.ResizeObserver) new G.ResizeObserver(size).observe(cv); else G.addEventListener('resize', size);
    size();
    return {
      clear: function () { strokes = []; cur = null; redraw(); if (onChange) onChange(); },
      /** เส้นสั้นเกินไป (แตะจุดเดียว) = ยังไม่ได้เซ็น */
      empty: function () { return strokes.reduce(function (n, s) { return n + s.length; }, 0) < 6; },
      blob: async function () {
        var r = cv.getBoundingClientRect(), w = 720, h = Math.round(w * (r.height / (r.width || 1))) || 260, c2 = canvas(w, h), y = c2.getContext('2d');
        y.fillStyle = '#fff'; y.fillRect(0, 0, w, h);
        strokes.forEach(function (s) { line(y, w, h, s, 4); });
        return toBlob(c2, 'image/png');
      },
      size: size,
    };
  }

  /* ── การ์ดสรุปส่ง LINE ── */
  function wrap(x, t, w) {
    var out = [], lineS = '';
    var parts = String(t).split(/(\s+|,\s*)/).filter(function (s) { return s !== ''; });
    parts.forEach(function (p) {
      if (x.measureText(lineS + p).width <= w) { lineS += p; return; }
      if (lineS.trim()) out.push(lineS.trim());
      lineS = '';
      Array.from(p.replace(/^\s+/, '')).forEach(function (ch) {
        if (x.measureText(lineS + ch).width > w && lineS) { out.push(lineS); lineS = ''; }
        lineS += ch;
      });
    });
    if (lineS.trim()) out.push(lineS.trim());
    return out.length ? out : [''];
  }
  function rr(x, X, Y, W, H, r) {
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
    x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
  }
  function cover(x, img, X, Y, W, H) {
    var d = dims(img), k = Math.max(W / d.w, H / d.h), sw = W / k, sh = H / k;
    x.save(); rr(x, X, Y, W, H, 14); x.clip();
    x.drawImage(img, (d.w - sw) / 2, (d.h - sh) / 2, sw, sh, X, Y, W, H);
    x.restore();
  }
  function contain(x, img, X, Y, W, H) {
    var d = dims(img), k = Math.min(W / d.w, H / d.h), w = d.w * k, h = d.h * k;
    x.drawImage(img, X + (W - w) / 2, Y + (H - h) / 2, w, h);
  }
  /**
   * o = {orders, kind, app, boxes, plate, link, plate_ok, bad, bad_note, receiver, by, at (เวลาเซิร์ฟเวอร์ | null), dev_at,
   *      shots: [Blob รถ, Blob กล่อง, Blob บนรถ], extra: [Blob], sign: Blob, local: ยังไม่ส่งขึ้น}
   */
  async function card(o) {
    await fonts();
    var W = 1080, M = 44, cv = canvas(W, 3000), x = cv.getContext('2d'), y = 0;
    x.fillStyle = '#F8FAFC'; x.fillRect(0, 0, W, 3000);
    // หัว
    x.fillStyle = '#0F172A'; x.fillRect(0, 0, W, 132);
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.font = '700 46px ' + FONT;
    x.fillText('ส่งมอบด่วน', M, 66);
    var tt = P().typeText(o); x.font = '700 30px ' + FONT;
    var tw = x.measureText(tt).width + 44;
    x.fillStyle = o.kind === 'self' ? '#0E7490' : '#4F46E5'; rr(x, W - M - tw, 40, tw, 52, 26); x.fill();
    x.fillStyle = '#fff'; x.fillText(tt, W - M - tw + 22, 67);
    y = 132 + 34;
    // ออเดอร์
    x.textBaseline = 'top'; x.fillStyle = '#64748B'; x.font = '600 26px ' + FONT; x.fillText('ออเดอร์', M, y); y += 38;
    x.fillStyle = '#0F172A'; x.font = '700 40px ' + FONT;
    wrap(x, (o.orders || []).join(', '), W - M * 2).forEach(function (l) { x.fillText(l, M, y); y += 52; });
    y += 14;
    // รูปบังคับ 3 ใบ
    var gap = 16, tw3 = Math.floor((W - M * 2 - gap * 2) / 3), th3 = Math.round(tw3 * 0.78);
    var labels = P().SLOTS.map(function (s) { return s.label; });
    for (var i = 0; i < 3; i++) {
      var X = M + i * (tw3 + gap);
      x.fillStyle = '#E2E8F0'; rr(x, X, y, tw3, th3, 14); x.fill();
      if (o.shots && o.shots[i]) { try { var im = await decode(o.shots[i]); cover(x, im, X, y, tw3, th3); if (im.close) im.close(); } catch (e) {} }
      x.fillStyle = '#334155'; x.font = '600 24px ' + FONT; x.fillText(labels[i], X + 4, y + th3 + 8);
    }
    y += th3 + 50;
    var ex = (o.extra || []).filter(Boolean);
    if (ex.length) {
      var ew = Math.floor((W - M * 2 - gap * 5) / 6), eh = Math.round(ew * 0.78);
      for (var j = 0; j < ex.length && j < 6; j++) {
        var EX = M + j * (ew + gap);
        x.fillStyle = '#E2E8F0'; rr(x, EX, y, ew, eh, 12); x.fill();
        try { var ei = await decode(ex[j]); cover(x, ei, EX, y, ew, eh); if (ei.close) ei.close(); } catch (e) {}
      }
      y += eh + 24;
    }
    // รายละเอียด
    var at = o.at || o.dev_at, rows = [
      ['เวลา', (at ? P().whenText(at) : '') + (o.at ? '' : ' (เวลาเครื่อง)')],
      ['ประเภท', o.kind === 'self' ? 'ลูกค้ามารับเอง' : 'ไรเดอร์ ' + (o.app || 'แอปขนส่ง')],
      ['ทะเบียน', (o.plate || '—') + (o.link ? (o.plate_ok ? ' · ตรงกับลิงก์ ✓' : ' · ยังไม่ได้เทียบกับลิงก์') : '')],
      ['จำนวน', (o.boxes || 0) + ' กล่อง'],
      ['ผู้รับ', o.receiver || '—'],
      ['ผู้ส่งมอบ', o.by || '—'],
    ];
    x.fillStyle = '#fff'; var bh = rows.length * 54 + 28; rr(x, M, y, W - M * 2, bh, 18); x.fill();
    x.strokeStyle = '#E2E8F0'; x.lineWidth = 2; x.stroke();
    var ry = y + 18;
    rows.forEach(function (r) {
      x.fillStyle = '#64748B'; x.font = '600 28px ' + FONT; x.fillText(r[0], M + 24, ry + 6);
      x.fillStyle = '#0F172A'; x.font = '700 30px ' + FONT; x.fillText(fit(x, r[1], W - M * 2 - 230), M + 210, ry + 4);
      ry += 54;
    });
    y += bh + 20;
    if (o.bad) {
      x.font = '700 28px ' + FONT;
      var bl = wrap(x, '⚠ กล่องมีปัญหา' + (o.bad_note ? ': ' + o.bad_note : ''), W - M * 2 - 48), bb = bl.length * 40 + 28;
      x.fillStyle = '#FFF1F2'; rr(x, M, y, W - M * 2, bb, 16); x.fill();
      x.fillStyle = '#BE123C'; bl.forEach(function (l, k) { x.fillText(l, M + 24, y + 16 + k * 40); });
      y += bb + 20;
    }
    // แก้หลังบันทึก — บอกตรง ๆ ว่าแก้อะไร ใคร เมื่อไหร่ (ข้อความรับรองข้างล่างคงเป็นของตอนส่งมอบ)
    var fx = o.fixes || [];
    if (fx.length) {
      var lf = fx[fx.length - 1];
      x.font = '600 26px ' + FONT;
      var fl = wrap(x, '✏️ แก้ไขหลังบันทึก ' + fx.length + ' ครั้ง · ล่าสุด ' + P().whenText(lf.at) + ' โดย ' + (lf.by || '') + ' — ' + (lf.why || ''), W - M * 2 - 48);
      P().fixLines(lf).slice(0, 4).forEach(function (t) { wrap(x, '· ' + t, W - M * 2 - 48).forEach(function (l) { fl.push(l); }); });
      var fb = fl.length * 38 + 28;
      x.fillStyle = '#FFFBEB'; rr(x, M, y, W - M * 2, fb, 16); x.fill();
      x.fillStyle = '#B45309'; fl.forEach(function (l, k) { x.fillText(l, M + 24, y + 16 + k * 38); });
      y += fb + 20;
    }
    // ข้อความรับรอง + ลายเซ็น (แก้แล้ว = ข้อความตอนส่งมอบ ที่ผู้รับเซ็นจริง)
    x.fillStyle = '#334155'; x.font = '500 26px ' + FONT;
    wrap(x, (fx.length ? 'ตอนส่งมอบ ผู้รับเซ็น: ' : '') + P().statement(fx.length ? P().origOf(o) : o), W - M * 2).forEach(function (l) { x.fillText(l, M, y); y += 36; });
    y += 10;
    var sh = 230;
    x.fillStyle = '#fff'; rr(x, M, y, W - M * 2, sh, 18); x.fill(); x.strokeStyle = '#CBD5E1'; x.stroke();
    if (o.sign) { try { var si = await decode(o.sign); contain(x, si, M + 20, y + 10, W - M * 2 - 40, sh - 20); if (si.close) si.close(); } catch (e) {} }
    y += sh + 10;
    x.fillStyle = '#0F172A'; x.font = '700 28px ' + FONT; x.fillText('ลายเซ็นผู้รับ: ' + (o.receiver || ''), M, y); y += 50;
    // ท้าย
    x.fillStyle = '#94A3B8'; x.font = '500 22px ' + FONT;
    x.fillText('Outbound Team · ส่งมอบด่วน' + (o.local ? ' · ยังไม่ส่งขึ้นระบบ' : ''), M, y); y += 44;
    var out = canvas(W, y), ox = out.getContext('2d');
    ox.drawImage(cv, 0, 0, W, y, 0, 0, W, y);
    return out;
  }

  /**
   * 📊 รูปสรุปเดือนส่ง LINE — กว้าง 1080 วาดคูณ 2 (ตัวหนังสือคม) · ช่องตัวเลข 4 ช่อง · ใครมารับ · ช่วงเวลาที่รถมา · รายวัน · กล่องมีปัญหา
   * กราฟ = TeamChart (SVG → รูป) ไม่มีก็ข้าม · หัว = แถบรูปประจำเดือน (TeamArt line-month) ไม่มี = หัวสีเข้ม
   */
  async function monthCard(s, p) {
    await fonts();
    var TP = P(), TC = G.TeamChart, TA = G.TeamArt, Wd = 1080, M = 32, S = 2, CW = Wd - M * 2, HW = (CW - 16) / 2, T = TC ? TC.theme(false) : null;
    var hrs = [];
    for (var h = s.span[0]; h <= s.span[1]; h++) hrs.push({ label: String(h), v: s.hours[h] });
    var im = await Promise.all([
      TC ? TC.image(TC.hbars({ w: HW, items: s.types.map(function (t) { return { id: t.label, label: t.label, n: t.n, pct: t.pct }; }), max: 6, label: '' }, T)) : null,
      TC ? TC.image(TC.bars({ w: HW, h: 190, data: hrs, label: '' }, T)) : null,
      TC ? TC.image(TC.bars({ w: CW, h: 180, data: s.days.map(function (v, i) { return { label: String(i + 1), v: v }; }), label: '' }, T)) : null,
      TA && TA.load && TA.url ? TA.load(TA.url('line-month')) : null,
    ]);
    var bad = s.badRows.slice(0, 5), BH = im[3] ? 110 : 0;
    var th = im[0] ? Math.min(240, im[0].height * HW / im[0].width) : 0, RH = Math.max(190, th);   // แถวกราฟคู่ = สูงตามกราฟที่สูงกว่า
    var Hd = (BH ? BH + 24 : 96) + 96 + 22 + 18 + RH + 30 + 30 + 186 + (bad.length ? 30 + bad.length * 30 + (s.bad > bad.length ? 26 : 0) : 0) + 20 + 40;
    var cv = canvas(Wd * S, Hd * S), c = cv.getContext('2d');
    c.scale(S, S); c.fillStyle = '#fff'; c.fillRect(0, 0, Wd, Hd); c.textBaseline = 'middle';
    function tx(t, x, y, px, w, col, al) { c.font = (w || 500) + ' ' + px + 'px ' + FONT; c.fillStyle = col || '#0F172A'; c.textAlign = al || 'left'; c.fillText(String(t), x, y); return c.measureText(String(t)).width; }
    var title = 'ส่งมอบด่วน · สรุป' + TP.monthText(s.ym, true), sub = 'ทีม Outbound · วันที่มีรถมา ' + s.active + ' วัน · เฉลี่ย ' + s.perDay + ' คัน / วัน', y;
    if (im[3]) {
      var aw = TA.band(c, im[3], 0, 0, Wd, BH);
      tx(title, Math.round(aw * 0.34), BH / 2 - 12, 26, 700, '#fff'); tx(sub, Math.round(aw * 0.34), BH / 2 + 18, 15, 500, 'rgba(255,255,255,.92)');
      y = BH + 24;
    } else {
      c.fillStyle = '#0F172A'; c.fillRect(0, 0, Wd, 80);
      tx(title, M, 30, 26, 700, '#fff'); tx(sub, M, 58, 15, 500, '#CBD5E1');
      y = 96;
    }
    // ช่องตัวเลข 4 ช่อง — มุมขวาบน = เทียบเดือนก่อน
    function cmp(k) {
      if (!p || !(p.n || s.n)) return ['', ''];
      var d = s[k] - p[k];
      return d ? [(d > 0 ? '▲ ' : '▼ ') + Math.abs(d), '#64748B'] : ['เท่าเดือนก่อน', '#94A3B8'];
    }
    var tiles = [
      ['รถ', s.n + ' คัน', 'แอป ' + s.app + ' · รับเอง ' + s.self, cmp('n')],
      ['ออเดอร์', String(s.orders), s.dup ? 'ส่งซ้ำ ' + s.dup + ' เลข' : 'ไม่นับเลขซ้ำ', cmp('orders')],
      ['กล่อง', String(s.boxes), 'เฉลี่ย ' + s.perCar + ' กล่อง / คัน', cmp('boxes')],
      ['กล่องมีปัญหา', s.bad + ' คัน', s.wait ? 'รูปยังไม่ครบ ' + s.wait + ' คัน' : 'รูปครบทุกคัน', ['', '']],
    ], tw = (CW - 36) / 4;
    tiles.forEach(function (t, i) {
      var x = M + i * (tw + 12), warn = i === 3 && s.bad > 0;
      c.fillStyle = warn ? '#FFF1F2' : '#F8FAFC'; c.fillRect(x, y, tw, 84); c.fillStyle = warn ? '#E11D48' : '#E2E8F0'; c.fillRect(x, y, 3, 84);
      tx(t[0], x + 14, y + 16, 13, 600, '#64748B'); tx(t[1], x + 14, y + 44, 26, 700, warn ? '#BE123C' : '#0F172A'); tx(t[2], x + 14, y + 70, 12, 500, '#64748B');
      if (t[3][0]) tx(t[3][0], x + tw - 10, y + 16, 12, 700, t[3][1], 'right');
    });
    y += 96 + 22;
    tx('ใครมารับ', M, y, 15, 700);
    tx('ช่วงเวลาที่รถมา' + (s.peak.n ? ' · บ่อยสุด ' + TP.hourText(s.peak.h) + ' (' + s.peak.n + ' คัน)' : ''), M + HW + 16, y, 15, 700);
    if (im[0]) c.drawImage(im[0], M, y + 18, HW, th);
    if (im[1]) c.drawImage(im[1], M + HW + 16, y + 18, HW, 190);
    if (!s.n) tx('เดือนนี้ยังไม่มีรถมารับ', M, y + 50, 14, 500, '#94A3B8');
    y += 18 + RH + 30;
    tx('รายวัน (คัน)' + (s.dpeak.n > 1 ? ' · มากสุดวันที่ ' + s.dpeak.d + ' (' + s.dpeak.n + ' คัน)' : ''), M, y, 15, 700);
    if (im[2]) c.drawImage(im[2], M, y + 16, CW, 180);
    y += 30 + 186;
    if (bad.length) {
      tx('⚠ กล่องมีปัญหา', M, y, 15, 700, '#BE123C'); y += 30;
      bad.forEach(function (r) {
        var line = TP.whenText(r.at || r.dev_at) + ' · ' + (r.orders || []).join(', ') + ' · ' + TP.typeText(r) + (r.bad_note ? ' · ' + r.bad_note : '');
        c.font = '500 14px ' + FONT; tx(fit(c, line, CW - 10), M, y, 14, 500, '#334155'); y += 30;
      });
      if (s.bad > bad.length) { tx('และอีก ' + (s.bad - bad.length) + ' คัน — ดูใน Excel', M, y - 4, 13, 500, '#64748B'); y += 26; }
    }
    y += 20;
    tx('Outbound Team · ส่งมอบด่วน · ออกรายงาน ' + TP.whenText(new Date()), M, y, 12, 500, '#94A3B8');
    return cv;
  }

  G.PickupDraw = { shrink: shrink, stamp: stamp, pad: pad, card: card, monthCard: monthCard, fonts: fonts, decode: decode, toBlob: toBlob, FONT: FONT };
})(window);
