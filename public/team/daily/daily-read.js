/**
 * @file daily-read.js — อ่านไฟล์ export ของ ERP บริษัท (JST) ในเครื่องนี้ แล้วเก็บแค่ยอดนับ
 *
 * DailyRead.grid(File) → [[ช่อง, …], …]            แกะ .xlsx เอง ไม่ผ่าน SheetJS: ไฟล์ของ JST เขียนขอบตารางไว้แค่ A1 SheetJS เลยเห็นแถวเดียว
 * DailyRead.count([grid, …], {known: Set เลขออเดอร์ที่ระบบเรามีแล้ว}) → หลายไฟล์ที่วางพร้อมกันนับรวม ออเดอร์ซ้ำข้ามไฟล์นับครั้งเดียว
 *   อ่านไม่ได้ = {not: true} ไม่ใช่ไฟล์ ERP · {miss: ['ชื่อคอลัมน์', …]} ขาดคอลัมน์ที่ต้องใช้
 *   อ่านได้ = {rows, n: ออเดอร์, dup: แถวที่ซ้ำ, day: วันสร้างล่าสุด = วันของงาน, from: วันสร้างแรกสุด, car: {ขนส่ง: [h, w, p, x]}, ch: {ช่องทาง: ออเดอร์}, pcs | null, both: [เลขที่ซ้ำกับระบบเรา]}
 *   h ขนส่งรับไปแล้ว · w แพ็กแล้วรอรถ · p ยังแพ็กไม่เสร็จ · x ยกเลิก
 * หาคอลัมน์จากชื่อหัว ไม่ใช่ลำดับ: แต่ละคนตั้งคอลัมน์ใน ERP ไม่เหมือนกัน · ชื่อ เบอร์ ที่อยู่ลูกค้าในไฟล์ไม่ถูกเก็บหรือส่งไปไหน
 */
(function (G) {
  'use strict';

  const COL = { id: ['หมายเลขออเดอร์ภายใน', 'เลขออเดอร์ภายใน'], car: ['บริษัทขนส่ง'], st: ['สถานะ'], cs: ['สถานะขนส่ง'], at: ['วันที่สร้าง'], ch: ['แพลตฟอร์ม'], q: ['จำนวน'] };
  const NEED = ['id', 'car', 'st', 'cs', 'at'], K = 'hwpx', RANK = { h: 3, w: 2, p: 1, x: 0 };
  const norm = (s) => String(s === null || s === undefined ? '' : s).replace(/ํา/g, 'ำ').replace(/\s+/g, ' ').trim();      // JST สะกดสระอำสองแบบ
  const ALL = Object.keys(COL).reduce((a, k) => a.concat(COL[k]), []);

  /* ══ แกะ .xlsx ══ */
  function unzip(buf) {
    const v = new DataView(buf), u = new Uint8Array(buf), out = {}, td = new TextDecoder(); let e = buf.byteLength - 22; const low = Math.max(0, e - 65535);
    while (e >= low && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < low) throw new Error('ไฟล์นี้ไม่ใช่ Excel แบบ .xlsx');
    let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const s = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u.subarray(s, s + size);
      out[td.decode(u.subarray(p + 46, p + 46 + nl))] = async () => td.decode(how ? await new Response(new Blob([raw]).stream().pipeThrough(new G.DecompressionStream('deflate-raw'))).arrayBuffer() : raw);
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  const tags = (n, t) => Array.from(n.getElementsByTagNameNS('*', t));
  /** ข้อความของช่อง · คำอ่าน (rPh) ไม่นับ */
  const text = (n) => tags(n, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
  const colOf = (r) => { let n = 0; for (let i = 0; i < r.length; i++) { const k = r.charCodeAt(i) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };
  async function grid(file) {
    if (!G.DecompressionStream) throw new Error('เบราว์เซอร์นี้เก่าไป เปิดด้วย Chrome รุ่นล่าสุด');
    const z = unzip(await file.arrayBuffer()), P = new G.DOMParser(), xml = async (k) => P.parseFromString(await z[k](), 'text/xml');
    const key = Object.keys(z).filter((k) => /worksheets\/sheet\d*\.xml$/.test(k)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0]; if (!key) throw new Error('ไม่เจอตารางในไฟล์นี้');
    const ss = z['xl/sharedStrings.xml'] ? tags(await xml('xl/sharedStrings.xml'), 'si').map(text) : [];
    return tags(await xml(key), 'row').map((r) => {
      const a = []; tags(r, 'c').forEach((c, i) => { const t = c.getAttribute('t'), v = tags(c, 'v')[0], x = t === 'inlineStr' ? text(c) : v ? (t === 's' ? ss[+v.textContent] : v.textContent) : ''; a[c.getAttribute('r') ? colOf(c.getAttribute('r')) : i] = String(x || '').trim(); }); return a;
    });
  }

  /* ══ นับ ══ */
  /** ช่องวันที่ของ Excel เป็นเลขวัน หรือเป็นข้อความ 2030-01-31 10:20 → 2030-01-31 */
  const day = (s) => { s = String(s || ''); if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Math.floor(+s - 25569) * 864e5).toISOString().slice(0, 10); const m = /^(\d{4})[-/](\d\d?)[-/](\d\d?)/.exec(s); return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : ''; };
  function kind(st, cs) {
    if (/ลบ|โมฆะ|ยกเลิก/.test(st)) return 'x';
    if (/รับสำเร็จ|จัดส่งแล้ว/.test(cs)) return 'h';
    return /จัดส่งแล้ว|ขนส่ง/.test(st) ? 'w' : 'p';
  }
  function heads(g) {
    let at = -1, best = 1; g.slice(0, 15).forEach((r, i) => { const n = Array.from(r || []).filter((c) => ALL.includes(norm(c))).length; if (n > best) { best = n; at = i; } });
    const H = at < 0 ? [] : Array.from(g[at]).map(norm), ix = {}; Object.keys(COL).forEach((k) => { ix[k] = H.findIndex((h) => COL[k].includes(h)); }); return { at, ix };
  }
  function count(grids, o) {
    const known = (o && o.known) || new Set(), by = new Map(), both = new Set(); let rows = 0, last = '', first = '', twice = 0, noq = false;
    for (const g of grids) {
      const { at, ix } = heads(g); if (at < 0 || (ix.id < 0 && ix.car < 0)) return { not: true };
      const miss = NEED.filter((k) => ix[k] < 0).map((k) => COL[k][0]); if (miss.length) return { miss };
      if (ix.q < 0) noq = true;
      g.slice(at + 1).forEach((r) => {
        const id = r[ix.id]; if (!id) return; rows++;
        const v = { car: norm(r[ix.car]), k: kind(r[ix.st] || '', r[ix.cs] || ''), ch: ix.ch < 0 ? '' : norm(r[ix.ch]), q: +r[ix.q] || 0 }, d = day(r[ix.at]), was = by.get(id);
        if (d) { if (d > last) last = d; if (!first || d < first) first = d; }
        if (known.size) r.forEach((c) => { const u = String(c || '').toUpperCase(); if (known.has(u)) both.add(u); });
        if (was && was.k !== 'x' && v.k !== 'x') twice++;                          // แถวละสินค้า ไม่ใช่แถวละออเดอร์ = บอกจำนวนชิ้นไม่ได้
        if (!was || RANK[v.k] > RANK[was.k]) by.set(id, v);                        // ยกเลิกแล้วออกใหม่ = ออเดอร์เดียว
      });
    }
    const car = {}, ch = {}; let pcs = 0;
    by.forEach((v) => { const c = car[v.car] = car[v.car] || [0, 0, 0, 0]; c[K.indexOf(v.k)]++; if (v.k === 'x') return; pcs += v.q; if (v.ch) ch[v.ch] = (ch[v.ch] || 0) + 1; });
    return { rows, n: by.size, dup: rows - by.size, day: last, from: first, car, ch, pcs: noq || twice ? null : pcs, both: Array.from(both) };
  }

  G.DailyRead = { grid, count, kind, day, COL };
})(typeof window !== 'undefined' ? window : globalThis);
