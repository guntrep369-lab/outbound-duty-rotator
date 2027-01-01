/**
 * @file scan-tag.js — ใบปะหน้า Best และ KEX ที่มีรายการของอยู่ในใบเดียวกัน (กติกา + ตัวทำ PDF)
 *
 * เดิมใบ Tracking กับใบรายการเป็นคนละแผ่น น้องจับคู่เอง แปะสลับ ของไปผิดบ้าน — ที่นี่เอาใบจริงของ Best มาทั้งใบ (ไม่วาดใหม่ รหัสคัดแยกออกจาก Best)
 * แล้วพิมพ์ตาราง SKU · ชื่อ · จำนวน ในที่ว่างด้านล่าง · เลข Tracking อ่านจากหน้านั้นเอง ของดึงจากใบในระบบที่เลขเดียวกัน จึงสลับกันไม่ได้
 * KEX: ใบเล็ก 75×105 → ขยายเท่ากันทุกด้านจนเต็มกว้าง 100 มม. ผ่าตรงช่องว่างใต้ หมายเหตุ แล้วยืดช่องนั้นให้ใบสูงครบ 150 ตารางอยู่ในช่อง ของที่ KEX พิมพ์อยู่ครบ
 *   ก่อนวางตารางส่องช่องนั้นจริงทุกใบ (ink) มีอะไรพิมพ์อยู่ก็เลื่อนตารางหลบ · 1 Tracking มีหลายใบ (1 Of 2) แบ่งของให้ทีละกล่องด้วย split
 * ของเยอะ: บีบแถวจนถึงตัวเล็กสุดที่ยังอ่านออก (F0) แล้วค่อยขึ้นแผ่น 2/2 — แผ่น 2 มีเลข Tracking ตัวใหญ่ แต่ไม่มีบาร์โค้ด ขนส่งจะได้ไม่ยิงเป็นอีกชิ้น
 * ของที่ต้องเบิกจาก QA / Return (qa: true / 'RT') อยู่บนสุดของตาราง ช่อง SKU พื้นดำ เขียน เบิก QA / เบิก Return
 * ไฟล์ PDF มีชื่อที่อยู่ลูกค้า: อ่านในเครื่องนี้เท่านั้น ไม่ส่งไปไหน ไม่เก็บลงเครื่อง
 *
 * read(ตัวหนังสือบนหน้า, กว้าง, สูง, มีเลขนี้ในระบบไหม (เลข, ขนส่ง)) → {code, sku: [รหัสที่ Best พิมพ์ไว้ ใบตัดเหลือ 2 บรรทัด อาจไม่ครบ], u, x, y, right, cut, top} | {bad: เหตุผล}   หน่วย pt วัดจากบนลงล่าง
 *   ใบ KEX: {code, car: 'KEX', i: กล่องที่, of: กี่กล่อง, sku: [], u, x, y, right, cut, gap: [เริ่ม, จบ] ช่องว่างเป็นมม.ของใบเดิม}
 * split(ของ, กี่กล่อง, เป็นที่นอนไหม) → [ของแต่ละกล่อง] | null = แบ่งให้ไม่ได้ พิมพ์รายการทั้งหมดทุกใบ · band([แถวนี้มีหมึกไหม]) → [เริ่ม, จบ] ช่วงว่างที่ยาวสุด
 * match(หน้า, db, พิมพ์แล้ว, วันนี้) → {rows: [{k, page, code, u, on}], miss: [ใบ]} · plan(ของ, ที่แผ่นแรก, ที่แผ่นต่อไป, นับบรรทัด) → [{items, h}]
 * open(ไบต์, มีเลขนี้ไหม) → หน้า · sheets(งาน) → กี่แผ่น · make([งาน], บอกความคืบหน้า) → {bytes, sheets} · show(ไบต์, กว้าง) → [canvas]
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, D = G.document, BASE = D && D.currentScript ? D.currentScript.src : '', MM = 72 / 25.4;
  const PW = 100, PH = 150;                                                          // สติกเกอร์ มม.
  const FOOT = 5.4, LINE = 0.25;                                                     // แถบมีต่อ · เส้น (2 จุดของหัวพิมพ์)
  /* ตาราง: กว้าง W เส้นคั่นช่อง SKU V1 | ชื่อ | จำนวน กว้าง Q · หัวตาราง TOP ตัว HF · ชื่อตัวเล็กสุด F0 ใหญ่สุด F1 · แถวสูงสุด HMAX · จำนวนตัวใหญ่สุด QF · ของเยอะบีบชื่อแคบลงได้ถึง sq */
  const kit = (z) => { z.V2 = z.W - z.Q; z.X = z.V1 + 1.6; z.NW = z.V2 - 1.4 - z.X; return z; };
  const BEST = kit({ W: 98, V1: 27, Q: 13, TOP: 5.7, HY: 4, HF: 3.1, F0: 2.05, F1: 3.6, HMAX: 12, QF: 6, sq: 1 }), INK = kit({ W: 89.1, V1: 26.5, Q: 12.5, TOP: 5, HY: 3.55, HF: 2.9, F0: 2.1, F1: 5, HMAX: 19, QF: 10.5, sq: 0.84 }), W = BEST.W;
  /* ใบ KEX (มม.ของใบเดิม): กว้าง สูง · ช่องว่าง Y1–Y2 · เส้นกรอบซ้าย ขวา หนา BW */
  const KW = 75.847, KH = 105.128, Y1 = 76.3, Y2 = 98.45, BL = 3.175, BR = 71.975, BW = 0.35, KS = PW / KW;
  const ON = { ok: 1, hold: 1 };                                                     // สถานะที่ติ๊กพิมพ์ให้เอง

  /* ══ อ่านหน้าใบของ Best ══
   * หน้าเว็บของ Best วางใบไว้มุมบนซ้าย ขนาดเปลี่ยนตามกระดาษที่เลือกตอนบันทึก PDF → วัดจากบรรทัด www.best-inc.co.th (ตัว 12px ห่างขอบใบ 3.77, 54 px) */
  function lines(T) {
    const L = []; T.forEach((t) => { if (!t.s.trim()) return; const l = L.find((z) => Math.abs(z.y - t.y) < 2); if (l) l.t.push(t); else L.push({ y: t.y, t: [t] }); });
    return L.map((l) => { let s = '', end = null; l.t.sort((a, b) => a.x - b.x).forEach((t) => { s += (end !== null && t.x - end > 1.5 ? ' ' : '') + t.s; end = t.x + t.w; }); return { y: l.y, s: s.trim() }; });
  }
  function read(T, pw, ph, has) {
    const mark = T.filter((t) => /best-inc/i.test(t.s)); if (!mark.length) return kex(T, pw, ph, has) || { bad: T.some((t) => t.s.trim()) ? 'ไม่ใช่ใบปะหน้าของ Best หรือ KEX' : 'หน้านี้เป็นรูป อ่านเลขไม่ได้' };
    if (mark.length > 1) return { bad: 'หน้าเดียวมีหลายใบ บันทึก PDF ใหม่ให้หน้าละใบ' };
    const u = mark[0].h / 12, x = Math.max(0, mark[0].x - 3.766 * u), y = Math.max(0, mark[0].y - 54 * u), words = []; lines(T).forEach((l) => { words.push(l.s); }); T.forEach((t) => words.push(t.s.trim()));
    const codes = Array.from(new Set(words.filter((s) => /^\d{12,16}$/.test(s) || (/^[A-Z0-9-]{8,30}$/i.test(s) && has && has(C.up(s)))).map((s) => C.up(s))));
    if (codes.length !== 1) return { bad: codes.length ? 'หน้านี้มีเลขมากกว่า 1 เลข' : 'หาเลข Tracking ไม่เจอ' };
    const low = Math.max.apply(null, T.filter((t) => t.s.trim()).map((t) => t.y)), top = T.filter((t) => t.x - x > 320 * u && t.y - y < 60 * u && t.s.trim()).map((t) => t.s.trim()).join(' ');
    const sku = Array.from(new Set((lines(T).map((l) => l.s).join('').replace(/\s+/g, '').match(/sku:[A-Z0-9-]{6,}(?=\[)/gi) || []).map((s) => C.up(s.slice(4)))));
    return { code: codes[0], sku, u, x, y, right: Math.min(pw, x + 382.2 * u), cut: Math.min(ph, Math.max(low + 6.2 * u, y + 402 * u)), top };
  }
  /* ══ อ่านหน้าใบของ KEX ══
   * หาขนาดกับมุมใบจากเลข Tracking ตัวใหญ่ใต้บาร์โค้ด กับคำ Act. Wt: แล้วเช็กกับ Customer Portal บรรทัดล่างสุด ไม่ตรง = หน้าตาใบเปลี่ยน ไม่ฝืนทำ */
  function kex(T, pw, ph, has) {
    const act = T.filter((t) => /^act\.?\s*wt/i.test(t.s.trim())), ids = T.filter((t) => { const s = C.up(t.s); return /^KEX\d{8,14}$/.test(s) || (act.length && /^[A-Z0-9-]{8,30}$/.test(s) && has && has(s, 'KEX')); }), codes = Array.from(new Set(ids.map((t) => C.up(t.s)))), odd1 = { bad: 'หน้าตาใบ KEX ไม่เหมือนที่เคยใช้ ยังใส่รายการให้ไม่ได้' };
    if (!act.length) return codes.length ? odd1 : null; if (act.length > 1) return { bad: 'หน้าเดียวมีหลายใบ บันทึก PDF ใหม่ให้หน้าละใบ' }; if (codes.length !== 1) return { bad: codes.length ? 'หน้านี้มีเลขมากกว่า 1 เลข' : 'หาเลข Tracking ไม่เจอ' };
    const big = ids.filter((t) => !t.r).sort((a, b) => b.h - a.h)[0], low = T.find((t) => /^customer portal/i.test(t.s.trim())); if (!big || !low) return odd1;
    const u = (act[0].y - big.y) / (73.731 - 24.649), x = act[0].x - 18.926 * u, y = big.y - 24.649 * u, slack = 1.2 * u;
    if (!(u > 0.5) || Math.abs(low.y - y - 101.247 * u) > slack || Math.abs(low.x - x - 4.586 * u) > slack || x < -slack || y < -slack || x + KW * u > pw + slack || y + KH * u > ph + slack) return odd1;
    const n = T.map((t) => /^(\d{1,2})\s*of\s*(\d{1,2})$/i.exec(t.s.trim())).find(Boolean), i = n ? +n[1] : 1, of = n ? +n[2] : 1; if (!i || i > of) return odd1;
    return { code: codes[0], car: 'KEX', i, of, sku: [], u, x, y, right: x + KW * u, cut: y + KH * u, gap: [Y1, Y2] };
  }
  /** ช่วงว่างที่ยาวสุด */
  function band(rows) { let best = [0, 0], a = 0; for (let i = 0; i <= rows.length; i++) if (i === rows.length || rows[i]) { if (i - a > best[1] - best[0]) best = [a, i]; a = i + 1; } return best; }
  /** ของหลายกล่อง: กล่องเท่าจำนวนชิ้น = กล่องละชิ้น · ที่นอนกล่องละหลัง ของเล็กรวมกล่องสุดท้าย · นอกจากนี้ไม่เดา */
  function split(items, n, bed) {
    if (n < 2) return null; const one = (l) => l.reduce((a, i) => a.concat(Array.from({ length: i.q }, () => [Object.assign({}, i, { q: 1 })])), []), big = items.filter(bed), small = items.filter((i) => !bed(i)), all = one(big.concat(small)), b = one(big);
    return all.length === n ? all : small.length && b.length === n - 1 ? b.concat([small]) : null;
  }

  /* ══ จับคู่กับใบในระบบ ══ */
  /** ใบของ Best บอกรหัสสินค้าไว้ แต่ออเดอร์ในระบบไม่มีตัวนั้น = Tracking กับออเดอร์อาจสลับกันมาแต่แรก */
  const odd = (p, u) => !!u && C.todo(u) && (p.sku || []).some((s) => !u.items.some((i) => C.up(C.plain(i.s)) === s));
  const kind = (u) => (!u ? 'none' : u.st === 'wait' ? 'ok' : u.st);                  // ok · hold · done · cancel · post · none (+ dup · diff · bad)
  function match(pages, db, printed, today) {
    const seen = new Set(), rows = pages.map((p) => {
      if (p.bad) return { k: 'bad', page: p, code: '', u: null, on: false };
      const same = seen.has(p.code), l = (db.code.get(p.code) || []).filter((x) => x.code === p.code), u = l.find((x) => x.car === 'Best') || l[0] || null, k = same ? 'dup' : odd(p, u) ? 'diff' : kind(u); seen.add(p.code);
      return { k, page: p, code: p.code, u, on: !!ON[k] && !printed[p.code] };
    });
    return { rows, miss: db.L.filter((u) => u.car === 'Best' && C.todo(u) && u.day <= today && !seen.has(u.code) && !printed[u.code]) };
  }

  /* ══ จัดแถว ══ */
  function cutWords(t) {
    if (G.Intl && G.Intl.Segmenter) return Array.from(new G.Intl.Segmenter('th', { granularity: 'word' }).segment(t), (z) => z.segment);
    return t.match(/\s+|[A-Za-z0-9.,/()-]+|[^\s][\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/g) || [];
  }
  const tidy = (s) => s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+$/, '');
  /** ตัดบรรทัดตามคำ · เกินจำนวนบรรทัด = บรรทัดสุดท้ายลงท้าย … */
  function wrap(t, w, wd, max) {
    const out = []; let l = ''; const q = cutWords(String(t).replace(/\s+/g, ' ').trim());
    while (q.length) {
      const g = q.shift(); if (wd(l + g) <= w || (!l && g.length < 2)) { l += g; continue; }
      if (l.trim()) { out.push(l.trim()); l = ''; if (g.trim()) q.unshift(g); continue; }
      let n = g.length - 1; while (n > 1 && wd(g.slice(0, n)) > w) n--; out.push(g.slice(0, n)); q.unshift(g.slice(n));
    }
    if (l.trim()) out.push(l.trim());
    if (max && out.length > max) { let z = out.slice(max - 1).join(' '); while (z && wd(z + '…') > w) z = z.slice(0, -1); return out.slice(0, max - 1).concat(tidy(z).trim() + '…'); }
    return out.length ? out : [''];
  }
  const need = (n, z) => Math.max(4.4, Math.min(3, n) * z.F0 * 1.2 + 0.9);            // ความสูงน้อยสุดของแถวที่ชื่อยาว n บรรทัด
  /** ยืดแถวให้เต็มที่ โดยแถวเตี้ยโตก่อน จนเท่ากันหรือถึงเพดาน */
  function stretch(h, room, max) { let a = 0, b = max; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (h.reduce((s, v) => s + Math.max(v, m), 0) <= room) a = m; else b = m; } return h.map((v) => Math.max(v, a)); }
  const qaRow = 7.6, say = (i) => (i.qa ? i.n + ' (อย่าหยิบของใหม่)' : i.n), qaTop = (l) => [true, 'RT'].reduce((a, k) => a.concat(l.filter((i) => i.qa === k)), []).concat(l.filter((i) => !i.qa));
  /** z = แบบตารางของแผ่นแรก (แผ่นต่อไปใช้แบบเต็มกว้างเสมอ นับบรรทัดด้วย count2) */
  function plan(items, first, next, count, z, count2) {
    items = qaTop(items); const tall = (k, c) => items.map((i) => Math.max(need(c(say(i), k.F0), k), i.qa ? qaRow : 0)), h1 = tall(z || BEST, count), h2 = z ? tall(BEST, count2) : h1, out = [], sum = (a) => a.reduce((s, v) => s + v, 0); let i = 0;
    do {
      const k = out.length ? BEST : z || BEST, h = out.length ? h2 : h1, room = (out.length ? next : first) - k.TOP - LINE; let j = i;
      if (sum(h.slice(i)) <= room) j = items.length; else { let s = 0; while (j < items.length && s + h[j] <= room - FOOT) s += h[j++]; if (j === i && out.length) j++; if (j === items.length) j--; }
      out.push({ items: items.slice(i, j), h: stretch(h.slice(i, j), j < items.length ? room - FOOT : room, k.HMAX), more: items.length - j }); i = j;
    } while (i < items.length);
    return out;
  }

  /* ══ วาด (หน่วยมิลลิเมตร · 16 จุดต่อมม. = 2 เท่าของหัวพิมพ์ 203 dpi) ══ */
  function pen(w, h) {
    const k = 16, c = D.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.textBaseline = 'alphabetic';
    const font = (f, b) => { x.font = (b ? '700 ' : '400 ') + f * k + 'px Tahoma,"Noto Sans Thai",sans-serif'; }, p = {
      box: (l, t, a, b, white) => { x.fillStyle = white ? '#fff' : '#000'; x.fillRect(Math.round(l * k), Math.round(t * k), Math.max(1, Math.round(a * k)), Math.max(1, Math.round(b * k))); },
      wd: (s, f, b) => { font(f, b); return x.measureText(s).width / k; },
      /** sq = บีบตัวหนังสือให้แคบลง (1 = ไม่บีบ) */
      text: (s, l, y, f, b, white, sq) => { font(f, b); x.fillStyle = white ? '#fff' : '#000'; if (!sq || sq === 1) { x.fillText(s, l * k, y * k); return; } x.save(); x.translate(l * k, y * k); x.scale(sq, 1); x.fillText(s, 0, 0); x.restore(); },
      fit: (s, a, f, b) => { while (f > 1 && p.wd(s, f, b) > a) f -= 0.1; return f; },
      /** ขาวดำล้วน 1 บิตต่อจุด: เครื่องความร้อนพิมพ์สีเทาไม่ได้ ตัวหนังสือจะเป็นเม็ด · ไฟล์เล็กกว่าภาพสีมาก */
      bits: () => { const d = x.getImageData(0, 0, c.width, c.height).data, n = Math.ceil(c.width / 8), o = new Uint8Array(n * c.height); for (let i = 0, y = 0; y < c.height; y++) for (let q = 0; q < c.width; q++, i += 4) if (d[i] > 140) o[y * n + (q >> 3)] |= 128 >> (q & 7); return { w: c.width, h: c.height, o }; } };
    return p;
  }
  const mid = (p, s, l, r, y, f, b, white) => p.text(s, (l + r - p.wd(s, f, b)) / 2, y, f, b, white);
  const count = (p, z, sq) => (n, f) => wrap(n, z.NW, (s) => p.wd(s, f, true) * (sq || 1)).length;
  function table(p, y0, s, note, foot, z) {
    const { W, V1, V2, X, NW, TOP, HY, HF, F0, F1, QF } = z || BEST, sq = s.sq || 1, wd = (f) => (t) => p.wd(t, f, true) * sq;
    p.box(0, y0, W, TOP); p.text('SKU', 2, y0 + HY, HF, true, true); p.text('รายการ', X, y0 + HY, HF, true, true); mid(p, 'จำนวน', V2, W, y0 + HY, HF, true, true); p.box(V1, y0 + 0.8, LINE, TOP - 1.6, true); p.box(V2, y0 + 0.8, LINE, TOP - 1.6, true);
    const at = X + p.wd('รายการ', HF, true) + 2.5; p.text(note, at, y0 + HY - 0.1, p.fit(note, V2 - 1 - at, 2.6), false, true);
    let y = y0 + TOP; const low = Math.min.apply(null, s.h), end = y + s.h.reduce((a, v) => a + v, 0); if (s.items.length) [0, V1, V2, W - LINE].forEach((l) => p.box(l, y, LINE, end - y));
    s.items.forEach((i, j) => {
      const h = s.h[j], m = y + h / 2; let f = Math.min(F1, h * 0.6), l = null;
      for (; f > F0; f -= 0.1) { l = wrap(say(i), NW, wd(f)); if (l.length <= 3 && l.length * f * 1.2 + 0.9 <= h) break; l = null; }
      if (!l) { f = F0; l = wrap(say(i), NW, wd(f), Math.max(1, Math.floor((h - 0.8) / (F0 * 1.2)))); }
      const sf = p.fit(i.s, V1 - 3, Math.min(2.8, low * 0.5), true), qf = p.fit(String(i.q), W - V2 - 3, Math.min(QF, low * 0.76), true);
      if (i.qa) { p.box(0, y, V1, h); const w = 'เบิก ' + G.ScanRead.sayOf(i.qa); mid(p, w, 0, V1, m - 0.3, p.fit(w, V1 - 2, 3.9, true), true, true); mid(p, i.s, 0, V1, m + 2.9, Math.min(sf, 2.5), true, true); } else p.text(i.s, 2, m + sf * 0.36, sf, true); mid(p, String(i.q), V2, W, m + qf * 0.36, qf, true);
      let ty = m - l.length * f * 0.6 + f * 0.93; l.forEach((t) => { p.text(t, X, ty, f, true, false, sq); ty += f * 1.2; }); y += h; p.box(0, y - LINE, W, LINE);
    });
    if (foot) { p.box(0, y + 0.5, W, FOOT - 0.5); mid(p, foot, 0, W, y + 0.5 + (FOOT - 0.5) / 2 + 1.25, 3.4, true, true); }
  }

  /* ══ PDF ══ */
  let libs = null;
  const at = (f) => new G.URL('lib/' + f, BASE || G.location.href).href;
  function lib() {
    return libs || (libs = (async () => {
      const pdf = await import(at('pdf.min.js')); pdf.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.js');
      if (!G.PDFLib) await new Promise((ok, no) => { const s = D.createElement('script'); s.src = at('pdf-lib.min.js'); s.onload = ok; s.onerror = no; D.head.append(s); });
      return { pdf, L: G.PDFLib };
    })().catch(() => { libs = null; throw new Error('โหลดตัวอ่าน PDF ไม่ได้ เช็กเน็ตแล้วลองใหม่'); }));
  }
  async function open(bytes, has) {
    const { pdf } = await lib(); let d;
    try { d = await pdf.getDocument({ data: bytes.slice(0), isEvalSupported: false, disableFontFace: true }).promise; } catch (e) { throw new Error(e && e.name === 'PasswordException' ? 'ไฟล์นี้ล็อกรหัสไว้ เปิดไม่ได้' : 'เปิดไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ PDF'); }
    const out = [];
    try {
      for (let n = 1; n <= d.numPages; n++) {
        const p = await d.getPage(n), v = p.view, t = (await p.getTextContent()).items.filter((i) => i.str).map((i) => ({ s: i.str, x: i.transform[4] - v[0], y: v[3] - i.transform[5], w: i.width, h: i.height || Math.hypot(i.transform[2], i.transform[3]), r: Math.abs(i.transform[1]) > 0.01 }));
        out.push(Object.assign({ n }, p.rotate ? { bad: 'หน้านี้หมุนอยู่ บันทึก PDF ใหม่เป็นแนวตั้ง' } : read(t, v[2] - v[0], v[3] - v[1], has))); p.cleanup();
      }
    } finally { d.destroy(); }
    return out;
  }
  const room1 = (g) => PH - (g.cut - g.y) * PW / (g.right - g.x) - 2.5, room2 = PH - 3 - 38;   // ที่ว่างใต้ใบของ Best (มม.) · ที่ว่างแผ่นต่อไป
  const roomK = (g) => PH - (g.gap[0] + KH - g.gap[1]) * KS - 0.7;                             // ช่องของ KEX หลังยืดแล้ว
  let ruler = null;
  function lay(j) {
    if (!ruler) ruler = pen(1, 1); const g = j.page, last = count(ruler, BEST); if (g.car !== 'KEX') return plan(j.items, room1(g), room2, last);
    const go = (sq) => plan(j.items, roomK(g), room2, count(ruler, INK, sq), INK, last), a = go(1); for (let sq = 0.96, s = a; s.length > 1 && sq > INK.sq - 0.01; sq -= 0.04) { s = go(sq); if (s.length === 1) { s[0].sq = sq; return s; } } return a;
  }
  /** ส่องช่องว่างของใบ KEX ทีละใบก่อนวางตาราง: มีอะไรพิมพ์อยู่ (หมายเหตุยาว โลโก้ใหม่) ตารางย้ายไปอยู่ช่วงที่ว่างจริง */
  async function ink(bytes, pages) {
    const { pdf } = await lib(), d = await pdf.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise, K = 6;
    try {
      for (const g of pages) {
        const p = await d.getPage(g.n), s = K / g.u, v = p.getViewport({ scale: s, offsetX: -(g.x + (BL + 0.6) * g.u) * s, offsetY: -(g.y + Y1 * g.u) * s }), c = D.createElement('canvas'); c.width = Math.round((BR - BL - 0.9) * K); c.height = Math.round((Y2 - Y1) * K); const x = c.getContext('2d', { willReadFrequently: true });
        await p.render({ canvasContext: x, viewport: v, background: '#fff' }).promise; const z = x.getImageData(0, 0, c.width, c.height).data, rows = []; for (let y = 0; y < c.height; y++) { let on = false; for (let i = y * c.width * 4, e = i + c.width * 4; i < e; i += 4) if (z[i] < 200 || z[i + 1] < 200 || z[i + 2] < 200) { on = true; break; } rows.push(on); }
        const b = band(rows); g.gap = [Y1 + (b[0] ? b[0] / K + 0.4 : 0), b[1] === c.height ? Y2 : Y1 + b[1] / K - 0.4]; if (g.gap[1] < g.gap[0]) g.gap[1] = g.gap[0]; p.cleanup();
      }
    } finally { d.destroy(); }
  }
  /** วางภาพขาวดำ (มม.จากขอบบน) */
  function lay1(L, out, p, z, x, y, w, h) {
    const b = z.bits(), k = p.node.newXObject('Tag', out.context.register(out.context.flateStream(b.o, { Type: 'XObject', Subtype: 'Image', Width: b.w, Height: b.h, ColorSpace: 'DeviceGray', BitsPerComponent: 1 })));
    p.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(w * MM, 0, 0, h * MM, x * MM, (PH - y - h) * MM), L.drawObject(k), L.popGraphicsState());
  }
  /** ใบ KEX เป็นชิ้น ๆ [ซ้าย, ขวา, บน, ล่าง, เลื่อนลง] มม.ของใบเดิม: หัวใบ · ส่วนที่มีหมึกในช่อง · เลข Tracking แนวตั้งสองข้าง (ไว้กลางช่องที่ยืด) · ท้ายใบ */
  function parts(g) {
    const more = PH / KS - KH, a = g.gap[0], b = g.gap[1], l = [[0, KW, 0, Y1, 0], [0, BL - 0.05, Y1, Y2, more / 2], [BR + BW + 0.05, KW, Y1, Y2, more / 2], [0, KW, Y2, KH, more]];
    if (a > Y1) l.push([BL, BR + BW, Y1, a, 0]); if (b < Y2) l.push([BL, BR + BW, b, Y2, more]); return l;
  }
  /** หัวตารางใบ KEX · หลายกล่องข้อความยาว เลขออเดอร์ลงไปอยู่ใต้ตารางถ้ามีที่ (under) ตัวจะได้ไม่เล็ก */
  const noteK = (j, under) => (j.page.of < 2 ? 'รวม ' : 'กล่อง ' + j.page.i + '/' + j.page.of + ' · ' + (j.part ? 'ทั้งออเดอร์ ' : 'รวมทุกกล่อง ')) + j.sum + ' ชิ้น' + (j.so && !under ? ' · ' + j.so : '');
  /** งาน = [{bytes (ไฟล์), page, items: [{s, n, q, qa}], so, sum, part: ของในใบนี้เป็นของกล่องนี้กล่องเดียว}] เรียงตามที่จะพิมพ์ */
  async function make(jobs, tell) {
    const { L } = await lib(), out = await L.PDFDocument.create(), bold = await out.embedFont(L.StandardFonts.HelveticaBold), files = Array.from(new Set(jobs.map((j) => j.bytes))), art = new Map(); let sheets = 0;
    for (const b of files) {
      const src = await L.PDFDocument.load(b), ks = jobs.filter((j) => j.bytes === b && j.page.car === 'KEX'), mine = jobs.filter((j) => j.bytes === b && j.page.car !== 'KEX'), pg = mine.map((j) => src.getPage(j.page.n - 1));
      if (ks.length) {
        await ink(b, ks.map((j) => j.page)); const cut = []; ks.forEach((j) => { const p = src.getPage(j.page.n - 1), m = p.getMediaBox(), g = j.page, u = g.u, t = m.y + m.height - g.y; parts(g).forEach((z) => cut.push({ j, z, p, b: { left: m.x + g.x + z[0] * u, right: m.x + g.x + z[1] * u, top: t - z[2] * u, bottom: t - z[3] * u } })); });
        const e = await out.embedPages(cut.map((x) => x.p), cut.map((x) => x.b)); ks.forEach((j) => art.set(j, [])); cut.forEach((x, i) => art.get(x.j).push([e[i], x.z]));
      }
      if (!mine.length) continue;
      const emb = await out.embedPages(pg, mine.map((j, i) => { const m = pg[i].getMediaBox(), t = m.y + m.height; return { left: m.x + j.page.x, right: m.x + j.page.right, top: t - j.page.y, bottom: t - j.page.cut }; })); mine.forEach((j, i) => art.set(j, emb[i]));
    }
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], g = j.page, kx = g.car === 'KEX', k = PW * MM / (g.right - g.x), h = (g.cut - g.y) * k, room = kx ? roomK(g) : room1(g), S = lay(j), H = PH * MM, p = out.addPage([PW * MM, H]), end = kx ? INK.TOP + S[0].h.reduce((a, v) => a + v, 0) : 0, under = kx && g.of > 1 && !!j.so && !S[0].more && room - end > 4.8, note = kx ? noteK(j, under) : 'รวม ' + j.sum + ' ชิ้น' + (j.so ? ' · ' + j.so : '');
      if (kx) { const s = KS * MM; art.get(j).forEach((x) => { const z = x[1]; p.drawPage(x[0], { x: z[0] * s, y: H - (z[3] + z[4]) * s, xScale: k, yScale: k }); }); [BL, BR].forEach((x) => p.drawRectangle({ x: x * s, y: (KH - Y2 - 0.1) * s, width: BW * s, height: H - (Y1 + KH - Y2 - 0.2) * s, color: L.rgb(0, 0, 0) })); } else p.drawPage(art.get(j), { x: 0, y: H - h, xScale: k, yScale: k });
      /* ช่องดำมุมขวาบน: Chrome ไม่พิมพ์สีพื้นถ้าไม่ได้ติ๊ก กราฟิกพื้นหลัง ตัวหนังสือจะจาง → วาดกล่องดำทับให้เหมือนใบเดิม */
      if (g.top && /^[\x20-\x7e]{1,6}$/.test(g.top)) { const u = g.u * k, x = 340.5 * u, w = PW * MM - x, bh = 58.5 * u; p.drawRectangle({ x, y: H - bh, width: w, height: bh, color: L.rgb(0, 0, 0) }); const s = Math.min(15 * u, (w - 6) / bold.widthOfTextAtSize(g.top, 1)); p.drawText(g.top, { x: x + 3.5 * u, y: H - bh / 2 - s * 0.36, size: s, font: bold, color: L.rgb(1, 1, 1) }); }
      const of = S.length, more = S[0].more ? 'ยังมีอีก ' + S[0].more + ' รายการ ดูแผ่น 2/' + of : '', a = pen(kx ? INK.W : W, room); table(a, 0, S[0], note, more, kx ? INK : BEST); if (under) a.text('ออเดอร์ ' + j.so, 2, end + 3.9, 3.1, true); if (kx) lay1(L, out, p, a, (PW - (KW - BR - BW - BL) * KS - INK.W) / 2, g.gap[0] * KS + 0.1, INK.W, room); else lay1(L, out, p, a, 1, PH - 1.5 - room, W, room);
      for (let z = 1; z < of; z++) {
        const q = pen(W, PH - 3), pg = 'แผ่น ' + (z + 1) + '/' + of, f = q.fit(g.code, W - 4, 11, true); q.box(0, 0, W, 13); q.text(pg, 3, 9.4, 8, true, true); const w1 = 'ใบต่อ ไม่ใช่พัสดุอีกชิ้น'; q.text(w1, W - 3 - q.wd(w1, 3.4, true), 7.7, 3.4, true, true);
        mid(q, g.code, 0, W, 25.5, f, true); const w2 = (j.so ? 'ออเดอร์ ' + j.so + ' · ' : '') + (kx && g.of > 1 ? 'กล่อง ' + g.i + '/' + g.of + ' · ' : '') + 'แปะกล่องเดียวกับแผ่น 1'; mid(q, w2, 0, W, 33, q.fit(w2, W - 4, 3.8, true), true);
        table(q, 38, S[z], 'รวมทั้งใบ ' + j.sum + ' ชิ้น', S[z].more ? 'ยังมีอีก ' + S[z].more + ' รายการ ดูแผ่น ' + (z + 2) + '/' + of : ''); lay1(L, out, out.addPage([PW * MM, H]), q, 1, 1.5, W, PH - 3);
      }
      sheets += of; if (tell) tell(i + 1, jobs.length); if (i % 4 === 3) await new Promise((ok) => setTimeout(ok, 0));
    }
    return { bytes: await out.save(), sheets };
  }

  /** วาดหน้าของ PDF ลงจอ (ดูก่อนพิมพ์) → [canvas] */
  async function show(bytes, wide) {
    const { pdf } = await lib(), d = await pdf.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise, out = [];
    try { for (let n = 1; n <= d.numPages; n++) { const p = await d.getPage(n), v = p.getViewport({ scale: wide / p.view[2] }), c = D.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; out.push(c); } } finally { d.destroy(); }
    return out;
  }

  G.ScanTag = { read, match, wrap, plan, split, band, parts, open, make, show, sheets: (j) => lay(j).length, lib, NW: BEST.NW, F0: BEST.F0, KEX: { W: KW, H: KH, S: KS, Y1, Y2, room: roomK, note: noteK } };
})(typeof window !== 'undefined' ? window : globalThis);
