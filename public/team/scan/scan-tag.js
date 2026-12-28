/**
 * @file scan-tag.js — ใบปะหน้า Best ที่มีรายการของอยู่ในใบเดียวกัน (กติกา + ตัวทำ PDF · จออยู่ใน scan-tagtab.js)
 *
 * เดิมใบ Tracking กับใบรายการเป็นคนละแผ่น น้องจับคู่เอง แปะสลับ ของไปผิดบ้าน — ที่นี่เอาใบจริงของ Best มาทั้งใบ (ไม่วาดใหม่ รหัสคัดแยกออกจาก Best)
 * แล้วพิมพ์ตาราง SKU · ชื่อ · จำนวน ในที่ว่างด้านล่าง · เลข Tracking อ่านจากหน้านั้นเอง ของดึงจากใบในระบบที่เลขเดียวกัน จึงสลับกันไม่ได้
 * ของเยอะ: บีบแถวจนถึงตัวเล็กสุดที่ยังอ่านออก (F0) แล้วค่อยขึ้นแผ่น 2/2 — แผ่น 2 มีเลข Tracking ตัวใหญ่ แต่ไม่มีบาร์โค้ด ขนส่งจะได้ไม่ยิงเป็นอีกชิ้น
 * ของที่ต้องเบิกจาก QA / Return (qa: true / 'RT') อยู่บนสุดของตาราง ช่อง SKU พื้นดำ เขียน เบิก QA / เบิก Return
 * ไฟล์ PDF มีชื่อที่อยู่ลูกค้า: อ่านในเครื่องนี้เท่านั้น ไม่ส่งไปไหน ไม่เก็บลงเครื่อง
 *
 * read(ตัวหนังสือบนหน้า, กว้าง, สูง, มีเลขนี้ในระบบไหม) → {code, sku: [รหัสที่ Best พิมพ์ไว้ ใบตัดเหลือ 2 บรรทัด อาจไม่ครบ], u, x, y, right, cut, top} | {bad: เหตุผล}   หน่วย pt วัดจากบนลงล่าง
 * match(หน้า, db, พิมพ์แล้ว, วันนี้) → {rows: [{k, page, code, u, on}], miss: [ใบ]} · plan(ของ, ที่แผ่นแรก, ที่แผ่นต่อไป, นับบรรทัด) → [{items, h}]
 * open(ไบต์, มีเลขนี้ไหม) → หน้า · sheets(งาน) → กี่แผ่น · make([งาน], บอกความคืบหน้า) → {bytes, sheets} · show(ไบต์, กว้าง) → [canvas]
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, D = G.document, BASE = D && D.currentScript ? D.currentScript.src : '', MM = 72 / 25.4;
  const PW = 100, PH = 150;                                                          // สติกเกอร์ มม.
  const W = 98, V1 = 27, V2 = W - 13, X = V1 + 1.6, NW = V2 - 1.4 - X;               // ตาราง: เส้นคั่นช่อง SKU | ชื่อ | จำนวน
  const TOP = 5.7, FOOT = 5.4, LINE = 0.25, F0 = 2.05, F1 = 3.6, HMAX = 12;          // หัวตาราง แถบมีต่อ เส้น (2 จุดของหัวพิมพ์) ตัวเล็กสุด ตัวใหญ่สุด แถวสูงสุด
  const ON = { ok: 1, hold: 1 };                                                     // สถานะที่ติ๊กพิมพ์ให้เอง

  /* ══ อ่านหน้าใบของ Best ══
   * หน้าเว็บของ Best วางใบไว้มุมบนซ้าย ขนาดเปลี่ยนตามกระดาษที่เลือกตอนบันทึก PDF → วัดจากบรรทัด www.best-inc.co.th (ตัว 12px ห่างขอบใบ 3.77, 54 px) */
  function lines(T) {
    const L = []; T.forEach((t) => { if (!t.s.trim()) return; const l = L.find((z) => Math.abs(z.y - t.y) < 2); if (l) l.t.push(t); else L.push({ y: t.y, t: [t] }); });
    return L.map((l) => { let s = '', end = null; l.t.sort((a, b) => a.x - b.x).forEach((t) => { s += (end !== null && t.x - end > 1.5 ? ' ' : '') + t.s; end = t.x + t.w; }); return { y: l.y, s: s.trim() }; });
  }
  function read(T, pw, ph, has) {
    const mark = T.filter((t) => /best-inc/i.test(t.s)); if (!mark.length) return { bad: T.some((t) => t.s.trim()) ? 'ไม่ใช่ใบปะหน้าของ Best' : 'หน้านี้เป็นรูป อ่านเลขไม่ได้' };
    if (mark.length > 1) return { bad: 'หน้าเดียวมีหลายใบ บันทึก PDF ใหม่ให้หน้าละใบ' };
    const u = mark[0].h / 12, x = Math.max(0, mark[0].x - 3.766 * u), y = Math.max(0, mark[0].y - 54 * u), words = []; lines(T).forEach((l) => { words.push(l.s); }); T.forEach((t) => words.push(t.s.trim()));
    const codes = Array.from(new Set(words.filter((s) => /^\d{12,16}$/.test(s) || (/^[A-Z0-9-]{8,30}$/i.test(s) && has && has(C.up(s)))).map((s) => C.up(s))));
    if (codes.length !== 1) return { bad: codes.length ? 'หน้านี้มีเลขมากกว่า 1 เลข' : 'หาเลข Tracking ไม่เจอ' };
    const low = Math.max.apply(null, T.filter((t) => t.s.trim()).map((t) => t.y)), top = T.filter((t) => t.x - x > 320 * u && t.y - y < 60 * u && t.s.trim()).map((t) => t.s.trim()).join(' ');
    const sku = Array.from(new Set((lines(T).map((l) => l.s).join('').replace(/\s+/g, '').match(/sku:[A-Z0-9-]{6,}(?=\[)/gi) || []).map((s) => C.up(s.slice(4)))));
    return { code: codes[0], sku, u, x, y, right: Math.min(pw, x + 382.2 * u), cut: Math.min(ph, Math.max(low + 6.2 * u, y + 402 * u)), top };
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
  const need = (n) => Math.max(4.4, Math.min(3, n) * F0 * 1.2 + 0.9);                 // ความสูงน้อยสุดของแถวที่ชื่อยาว n บรรทัด
  /** ยืดแถวให้เต็มที่ โดยแถวเตี้ยโตก่อน จนเท่ากันหรือถึงเพดาน */
  function stretch(h, room) { let a = 0, b = HMAX; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (h.reduce((s, v) => s + Math.max(v, m), 0) <= room) a = m; else b = m; } return h.map((v) => Math.max(v, a)); }
  const qaRow = 7.6, say = (i) => (i.qa ? i.n + ' (อย่าหยิบของใหม่)' : i.n), qaTop = (l) => [true, 'RT'].reduce((a, k) => a.concat(l.filter((i) => i.qa === k)), []).concat(l.filter((i) => !i.qa));
  function plan(items, first, next, count) {
    items = qaTop(items); const h = items.map((i) => Math.max(need(count(say(i), F0)), i.qa ? qaRow : 0)), out = [], sum = (a) => a.reduce((s, v) => s + v, 0); let i = 0;
    do {
      const room = (out.length ? next : first) - TOP - LINE; let j = i;
      if (sum(h.slice(i)) <= room) j = items.length; else { let s = 0; while (j < items.length && s + h[j] <= room - FOOT) s += h[j++]; if (j === i && out.length) j++; if (j === items.length) j--; }
      out.push({ items: items.slice(i, j), h: stretch(h.slice(i, j), j < items.length ? room - FOOT : room), more: items.length - j }); i = j;
    } while (i < items.length);
    return out;
  }

  /* ══ วาด (หน่วยมิลลิเมตร · 16 จุดต่อมม. = 2 เท่าของหัวพิมพ์ 203 dpi) ══ */
  function pen(w, h) {
    const k = 16, c = D.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.textBaseline = 'alphabetic';
    const font = (f, b) => { x.font = (b ? '700 ' : '400 ') + f * k + 'px Tahoma,"Noto Sans Thai",sans-serif'; }, p = {
      box: (l, t, a, b, white) => { x.fillStyle = white ? '#fff' : '#000'; x.fillRect(Math.round(l * k), Math.round(t * k), Math.max(1, Math.round(a * k)), Math.max(1, Math.round(b * k))); },
      wd: (s, f, b) => { font(f, b); return x.measureText(s).width / k; },
      text: (s, l, y, f, b, white) => { font(f, b); x.fillStyle = white ? '#fff' : '#000'; x.fillText(s, l * k, y * k); },
      fit: (s, a, f, b) => { while (f > 1 && p.wd(s, f, b) > a) f -= 0.1; return f; },
      /** ขาวดำล้วน 1 บิตต่อจุด: เครื่องความร้อนพิมพ์สีเทาไม่ได้ ตัวหนังสือจะเป็นเม็ด · ไฟล์เล็กกว่าภาพสีมาก */
      bits: () => { const d = x.getImageData(0, 0, c.width, c.height).data, n = Math.ceil(c.width / 8), o = new Uint8Array(n * c.height); for (let i = 0, y = 0; y < c.height; y++) for (let q = 0; q < c.width; q++, i += 4) if (d[i] > 140) o[y * n + (q >> 3)] |= 128 >> (q & 7); return { w: c.width, h: c.height, o }; } };
    return p;
  }
  const mid = (p, s, l, r, y, f, b, white) => p.text(s, (l + r - p.wd(s, f, b)) / 2, y, f, b, white);
  const count = (p) => (n, f) => wrap(n, NW, (s) => p.wd(s, f, true)).length;
  function table(p, y0, s, note, foot) {
    p.box(0, y0, W, TOP); p.text('SKU', 2, y0 + 4, 3.1, true, true); p.text('รายการ', X, y0 + 4, 3.1, true, true); mid(p, 'จำนวน', V2, W, y0 + 4, 3.1, true, true); p.box(V1, y0 + 0.8, LINE, TOP - 1.6, true); p.box(V2, y0 + 0.8, LINE, TOP - 1.6, true);
    const at = X + p.wd('รายการ', 3.1, true) + 2.5; p.text(note, at, y0 + 3.9, p.fit(note, V2 - 1 - at, 2.6), false, true);
    let y = y0 + TOP; const low = Math.min.apply(null, s.h), end = y + s.h.reduce((a, v) => a + v, 0); if (s.items.length) [0, V1, V2, W - LINE].forEach((l) => p.box(l, y, LINE, end - y));
    s.items.forEach((i, j) => {
      const h = s.h[j], m = y + h / 2; let f = Math.min(F1, h * 0.6), l = null;
      for (; f > F0; f -= 0.1) { l = wrap(say(i), NW, (t) => p.wd(t, f, true)); if (l.length <= 3 && l.length * f * 1.2 + 0.9 <= h) break; l = null; }
      if (!l) { f = F0; l = wrap(say(i), NW, (t) => p.wd(t, f, true), Math.max(1, Math.floor((h - 0.8) / (F0 * 1.2)))); }
      const sf = p.fit(i.s, V1 - 3, Math.min(2.8, low * 0.5), true), qf = p.fit(String(i.q), 10, Math.min(6, low * 0.76), true);
      if (i.qa) { p.box(0, y, V1, h); const w = 'เบิก ' + G.ScanRead.sayOf(i.qa); mid(p, w, 0, V1, m - 0.3, p.fit(w, V1 - 2, 3.9, true), true, true); mid(p, i.s, 0, V1, m + 2.9, Math.min(sf, 2.5), true, true); } else p.text(i.s, 2, m + sf * 0.36, sf, true); mid(p, String(i.q), V2, W, m + qf * 0.36, qf, true);
      let ty = m - l.length * f * 0.6 + f * 0.93; l.forEach((t) => { p.text(t, X, ty, f, true); ty += f * 1.2; }); y += h; p.box(0, y - LINE, W, LINE);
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
        const p = await d.getPage(n), v = p.view, t = (await p.getTextContent()).items.filter((i) => i.str).map((i) => ({ s: i.str, x: i.transform[4] - v[0], y: v[3] - i.transform[5], w: i.width, h: i.height || Math.hypot(i.transform[2], i.transform[3]) }));
        out.push(Object.assign({ n }, p.rotate ? { bad: 'หน้านี้หมุนอยู่ บันทึก PDF ใหม่เป็นแนวตั้ง' } : read(t, v[2] - v[0], v[3] - v[1], has))); p.cleanup();
      }
    } finally { d.destroy(); }
    return out;
  }
  const room1 = (g) => PH - (g.cut - g.y) * PW / (g.right - g.x) - 2.5, room2 = PH - 3 - 38;   // ที่ว่างใต้ใบของ Best (มม.) · ที่ว่างแผ่นต่อไป
  let ruler = null;
  const lay = (j) => { if (!ruler) ruler = pen(1, 1); return plan(j.items, room1(j.page), room2, count(ruler)); };
  /** วางภาพขาวดำ (มม.จากขอบบน) */
  function lay1(L, out, p, z, x, y, w, h) {
    const b = z.bits(), k = p.node.newXObject('Tag', out.context.register(out.context.flateStream(b.o, { Type: 'XObject', Subtype: 'Image', Width: b.w, Height: b.h, ColorSpace: 'DeviceGray', BitsPerComponent: 1 })));
    p.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(w * MM, 0, 0, h * MM, x * MM, (PH - y - h) * MM), L.drawObject(k), L.popGraphicsState());
  }
  /** งาน = [{bytes (ไฟล์), page, items: [{s, n, q, qa}], so, sum}] เรียงตามที่จะพิมพ์ */
  async function make(jobs, tell) {
    const { L } = await lib(), out = await L.PDFDocument.create(), bold = await out.embedFont(L.StandardFonts.HelveticaBold), files = Array.from(new Set(jobs.map((j) => j.bytes))), art = new Map(); let sheets = 0;
    for (const b of files) {
      const src = await L.PDFDocument.load(b), mine = jobs.filter((j) => j.bytes === b), pg = mine.map((j) => src.getPage(j.page.n - 1));
      const emb = await out.embedPages(pg, mine.map((j, i) => { const m = pg[i].getMediaBox(), t = m.y + m.height; return { left: m.x + j.page.x, right: m.x + j.page.right, top: t - j.page.y, bottom: t - j.page.cut }; })); mine.forEach((j, i) => art.set(j, emb[i]));
    }
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], g = j.page, k = PW * MM / (g.right - g.x), h = (g.cut - g.y) * k, room = room1(g), S = lay(j), H = PH * MM, p = out.addPage([PW * MM, H]), note = 'รวม ' + j.sum + ' ชิ้น' + (j.so ? ' · ' + j.so : '');
      p.drawPage(art.get(j), { x: 0, y: H - h, xScale: k, yScale: k });
      /* ช่องดำมุมขวาบน: Chrome ไม่พิมพ์สีพื้นถ้าไม่ได้ติ๊ก กราฟิกพื้นหลัง ตัวหนังสือจะจาง → วาดกล่องดำทับให้เหมือนใบเดิม */
      if (g.top && /^[\x20-\x7e]{1,6}$/.test(g.top)) { const u = g.u * k, x = 340.5 * u, w = PW * MM - x, bh = 58.5 * u; p.drawRectangle({ x, y: H - bh, width: w, height: bh, color: L.rgb(0, 0, 0) }); const s = Math.min(15 * u, (w - 6) / bold.widthOfTextAtSize(g.top, 1)); p.drawText(g.top, { x: x + 3.5 * u, y: H - bh / 2 - s * 0.36, size: s, font: bold, color: L.rgb(1, 1, 1) }); }
      const of = S.length, a = pen(W, room); table(a, 0, S[0], note, S[0].more ? 'ยังมีอีก ' + S[0].more + ' รายการ ดูแผ่น 2/' + of : ''); lay1(L, out, p, a, 1, PH - 1.5 - room, W, room);
      for (let z = 1; z < of; z++) {
        const q = pen(W, PH - 3), pg = 'แผ่น ' + (z + 1) + '/' + of, f = q.fit(g.code, W - 4, 11, true); q.box(0, 0, W, 13); q.text(pg, 3, 9.4, 8, true, true); const w1 = 'ใบต่อ ไม่ใช่พัสดุอีกชิ้น'; q.text(w1, W - 3 - q.wd(w1, 3.4, true), 7.7, 3.4, true, true);
        mid(q, g.code, 0, W, 25.5, f, true); const w2 = (j.so ? 'ออเดอร์ ' + j.so + ' · ' : '') + 'แปะกล่องเดียวกับแผ่น 1'; mid(q, w2, 0, W, 33, q.fit(w2, W - 4, 3.8, true), true);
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

  G.ScanTag = { read, match, wrap, plan, open, make, show, sheets: (j) => lay(j).length, lib, NW, F0 };
})(typeof window !== 'undefined' ? window : globalThis);
