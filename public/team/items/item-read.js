/**
 * @file item-read.js — อ่านไฟล์รายชื่อสินค้าจาก ERP (หัวคอลัมน์แบบไหนก็ได้) แล้วเทียบกับที่มีอยู่ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * ItemRead.open([ตารางทุกชีต], P: สินค้าที่ระบบรู้จัก) → {sheets: [{name, mx, at, heads, col, n}], order: เป็นไฟล์ออเดอร์} ชีตที่มีสินค้าเยอะสุดขึ้นก่อน
 *   at = แถวหัวตาราง (-1 = ไม่มีหัว) · heads = ชื่อคอลัมน์ไว้ให้คนเลือกเอง · col = {code, name, spec, bar, kind} ลำดับคอลัมน์ (-1 = ไม่มี)
 *   มีคอลัมน์รหัสสองแบบ (AHM001 กับ AHM0000000001) เลือกแบบที่ระบบรู้จัก ไม่รู้จักเลย = แบบเต็ม · คอลัมน์ขนาดที่มีแค่ ใหญ่ / เล็ก = ชนิด ไม่ใช่ท้ายชื่อ
 * ItemRead.rows(mx, at, col, sets: เอารหัสชุดด้วย) → {items: [{s, n, k: big | small | '', b: [บาร์โค้ด]}], sets: [{s, n}] รหัสชุด (หลายชิ้นในรหัสเดียว ยิงของจริงไม่ได้), skip: [{line, why, v}], twice: [รหัสที่มีสองแถวชื่อไม่เหมือนกัน], clash: [บาร์โค้ดที่ซ้ำสองสินค้า]}
 * ItemRead.diff(items, P: สินค้าใน ScanCore, bar(บาร์โค้ด) → รหัส, kindOf) → {add, chg: [{s, n, old}], hand: [{s, n, old}] ชื่อที่แก้เองไว้ ไม่ทับ, bars: [{s, b}], same, off: [เคยเอาออก ไม่เพิ่มกลับ], gone: [มีในระบบ ไม่มีในไฟล์]}
 * เก็บแค่ รหัส ชื่อ ชนิด บาร์โค้ด · คอลัมน์อื่น (ราคา สต๊อก น้ำหนัก) ไม่อ่าน ไม่ส่งไปไหน
 */
(function (G) {
  'use strict';

  const R = () => G.ScanRead, S = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim(), U = (v) => S(v).toUpperCase(), flat = (v) => S(v).toLowerCase().replace(/[\s_.\/\-()&:*]/g, '');
  /* ตรงทั้งคำก่อน เรียงตามที่ควรเลือก แล้วค่อยหาที่มีคำนั้นอยู่ข้างใน */
  const COL = {
    bar: ['บาร์โค้ด', 'บาร์โค๊ด', 'บาร์โคด', 'barcode', 'รหัสบาร์โค้ด', 'ean', 'ean13', 'gtin', 'upc', '国标码', '条形码', '条码'],
    code: ['รหัสสินค้า', 'sku', 'skuid', 'skucode', 'รหัสsku', 'productcode', 'itemcode', 'productid', 'itemid', 'itemno', 'productno', 'เลขที่สินค้า', '商品编码', 'รหัส', 'code'],
    spec: ['colorspec', 'colourspec', 'สีและขนาด', 'สีขนาด', 'ตัวเลือกสินค้า', 'ตัวเลือก', 'variation', 'variant', 'option', 'spec', '颜色及规格', 'ขนาด', 'size', 'ไซซ์', 'ไซส์', 'คุณสมบัติ'],
    name: ['ชื่อสินค้า', 'productname', 'itemname', 'skuname', '商品名称', 'ชื่อ', 'name', 'รายการสินค้า', 'รายละเอียดสินค้า', 'รายการ', 'description', 'รายละเอียด', 'title', 'item', 'product', 'สินค้า'],
    kind: ['ประเภทสินค้า', 'ประเภท', 'ชนิด', 'หมวดหมู่สินค้า', 'หมวดหมู่', 'หมวด', 'กลุ่มสินค้า', 'กลุ่ม', 'category', 'productgroup', 'type', '分类'],
  }, KEYS = ['code', 'name', 'spec', 'bar', 'kind'];
  const NOT = /ราคา|price|cost|ต้นทุน|จำนวน|qty|stock|สต[๊็]?อก|คงเหลือ|น้ำหนัก|weight|รูป|image|วันที่|date|supplier|ผู้ขาย|vendor|หน่วย|unit/;
  const SMALL = /หมอน|ผ้า|ปลอก|เครื่องนอน|เล็ก|แถม|gift|pillow|bedding|accessor|sheet|blanket|cover|case|protector|duvet|bolster|^small$/i, BIG = /ที่นอน|mattress|ท[๊็]?อปเปอร์|topper|ฟูก|เตียง|โซฟา|sofa|เฟอร์นิเจอร์|furniture|ใหญ่|^big$/i;
  const SIZE = /^(ของ)?(ชิ้น)?(ใหญ่|เล็ก|big|small)$/i, SET = /^set\s*-|-\s*\d*\s*ชิ้น\s*(\/|$)|-\s*\d+\s*ใบ\s*$|\sx\s?(?=[\u0E00-\u0E7F])/i;
  const kind = (v) => (SMALL.test(v) ? 'small' : BIG.test(v) ? 'big' : ''), codeish = (v) => /^[A-Z0-9][A-Z0-9._\/#+-]{3,}$/.test(v) && /\d/.test(v);
  /** Excel เก็บเลขยาวเป็นตัวเลข: เกิน 15 หลักเลขท้ายหาย เอามาใช้ไม่ได้ */
  const broken = (v) => (typeof v === 'number' && Math.abs(v) > 999999999999999) || /^\d(\.\d+)?E\+\d+$/i.test(S(v));

  function headAt(mx) {
    for (let r = 0; r < Math.min(mx.length, 30); r++) {
      const H = (mx[r] || []).map(flat), col = {}, used = new Set(); if (H.filter(Boolean).length < 2) continue;
      const take = (k, f) => { if (col[k] !== undefined) return; const j = COL[k].map((a) => H.findIndex((h, i) => h && !used.has(i) && f(h, a))).find((i) => i >= 0); if (j !== undefined) { col[k] = j; used.add(j); } };
      Object.keys(COL).forEach((k) => take(k, (h, a) => h === a)); Object.keys(COL).forEach((k) => take(k, (h, a) => a.length > 2 && h.includes(a) && !NOT.test(h)));
      if (col.code !== undefined && (col.name !== undefined || col.bar !== undefined)) return { at: r, col };
    }
    return null;
  }
  /** ไม่มีหัวตาราง: คอลัมน์ที่เป็นรหัสไม่ซ้ำกัน = รหัส · คอลัมน์ที่ข้อความยาวสุด = ชื่อ */
  function guess(mx) {
    const l = mx.filter((r) => r && r.some((x) => S(x))).slice(0, 200), w = l.reduce((a, r) => Math.max(a, r.length), 0), at = []; let code = -1, name = -1, best = 0;
    for (let i = 0; i < w; i++) { const v = l.map((r) => U(r[i])).filter(Boolean); at.push(v); if (code < 0 && v.length >= l.length * 0.6 && v.filter(codeish).length >= v.length * 0.8 && new Set(v).size >= v.length * 0.9) code = i; }
    at.forEach((v, i) => { const n = v.reduce((a, x) => a + x.length, 0) / (v.length || 1); if (i !== code && v.length >= l.length * 0.5 && n > best) { best = n; name = i; } });
    return code < 0 ? null : { at: -1, col: { code, name } };
  }

  /** หัวคอลัมน์บอกไม่หมด ดูของข้างในด้วย */
  function tune(mx, h, P) {
    const body = mx.slice(h.at + 1), col = h.col, val = (j) => body.map((r) => (r ? U(r[j]) : '')).filter(Boolean), z = col.spec === undefined ? [] : val(col.spec);
    if (z.length && z.every((x) => SIZE.test(x))) { if (col.kind === undefined) col.kind = col.spec; delete col.spec; }
    if (h.at < 0) return h; const used = KEYS.filter((k) => k !== 'code').map((k) => col[k]);
    const rate = (j) => { const v = val(j), n = v.length || 1; return [v.filter((x) => P[x]).length, v.filter((x) => /[A-Z]/.test(x) && codeish(x)).length > n * 0.8 ? 1 : 0, v.reduce((a, x) => a + x.length, 0) / n]; };
    const l = (mx[h.at] || []).map((x, j) => j).filter((j) => j === col.code || (!used.includes(j) && COL.code.includes(flat(mx[h.at][j])))); if (l.length < 2) return h;
    const more = (a, b) => { const i = a.findIndex((x, k) => x !== b[k]); return i >= 0 && a[i] > b[i]; }; let top = rate(col.code); l.forEach((j) => { const r = rate(j); if (more(r, top)) { top = r; col.code = j; } }); return h;
  }

  function rows(mx, at, col, sets) {
    const M = new Map(), skip = [], twice = new Set(), owner = {}, no = new Set(), g = (r, k) => (col[k] === undefined || col[k] < 0 ? '' : r[col[k]]);
    mx.slice(at + 1).forEach((r, i) => {
      if (!r || !r.some((x) => S(x))) return; const line = at + 2 + i, raw = g(r, 'code'), s = U(raw), spec = S(g(r, 'spec')); let n = S(g(r, 'name'));
      if (!s) { if (n) skip.push({ line, why: 'ไม่มีรหัส', v: n }); return; } if (broken(raw)) { skip.push({ line, why: 'Excel ตัดเลขท้ายของรหัส', v: s }); return; }
      if (s.length > 60 || !/[A-Z0-9]/.test(s) || s.indexOf('NOSKU-') === 0 || /^(รวม|ทั้งหมด|TOTAL|SUM)/.test(s)) { skip.push({ line, why: 'ไม่ใช่รหัสสินค้า', v: s }); return; }
      if (spec && !/^[-–—]+$/.test(spec) && !n.toLowerCase().includes(spec.toLowerCase())) n = S(n + ' ' + spec); n = n.slice(0, 160);
      const bc = g(r, 'bar'), b = broken(bc) ? [] : String(bc === null || bc === undefined ? '' : bc).split(/[\s,;|]+/).map(U).filter((c) => c.length >= 4 && c.length <= 60 && c !== s), was = M.get(s);
      if (was) { if (n && was.n && n !== was.n) twice.add(s); was.n = n || was.n; was.k = kind(S(g(r, 'kind'))) || was.k; b.forEach((c) => { if (!was.b.includes(c)) was.b.push(c); }); } else M.set(s, { s, n, k: kind(S(g(r, 'kind'))), b: Array.from(new Set(b)) });
      b.forEach((c) => { if (owner[c] && owner[c] !== s) no.add(c); owner[c] = s; });
    });
    const all = Array.from(M.values()), pair = all.filter((x) => SET.test(x.n)), items = sets ? all : all.filter((x) => !SET.test(x.n)); items.forEach((x) => { x.b = x.b.filter((c) => !no.has(c) && !M.has(c)); }); return { items, sets: pair.map((x) => ({ s: x.s, n: x.n })), skip, twice: Array.from(twice), clash: Array.from(no) };
  }

  function open(grids, P) {
    const out = []; let order = false;
    grids.forEach((mx, i) => {
      if (!mx || !mx.length) return; const o = R().head(mx); if (o && (o.col.trk !== undefined || o.col.car !== undefined || o.col.truck !== undefined || o.col.qty !== undefined)) { order = true; return; }
      const g = headAt(mx) || guess(mx); if (!g) return; const h = tune(mx, g, P || {}), col = {}; KEYS.forEach((k) => { col[k] = h.col[k] === undefined ? -1 : h.col[k]; });
      const w = mx.slice(0, 50).reduce((a, r) => Math.max(a, (r || []).length), 0), first = mx.slice(h.at + 1).find((r) => r && r.some((x) => S(x))) || [], heads = Array.from({ length: w }, (_, j) => (h.at >= 0 && S(mx[h.at][j])) || 'คอลัมน์ ' + (j + 1) + (S(first[j]) ? ' (' + S(first[j]).slice(0, 24) + ')' : ''));
      const n = rows(mx, h.at, col).items.length; if (n) out.push({ name: mx.sheet || 'ชีต ' + (i + 1), mx, at: h.at, heads, col, n });
    });
    return { sheets: out.sort((a, b) => b.n - a.n), order: order && !out.length };
  }

  function diff(items, P, bar, kindOf) {
    const d = { add: [], chg: [], hand: [], bars: [], kinds: [], same: 0, off: [], gone: [] }, has = new Set(items.map((x) => x.s));
    items.forEach((x) => {
      const p = P[x.s], t = p ? p.t || '' : '', old = p && p.n !== x.s ? p.n : '', g = x.k && !(p && p.k) ? kindOf(x.s, x.n || old, '') : null, k = g && !(g.sure && g.k === x.k) ? x.k : '', b = x.b.filter((c) => bar(c) !== x.s);
      if (t === 'off') { d.off.push(x.s); return; }
      if (t !== 'ok') { const o = { s: x.s, n: x.n || old }; if (k) o.k = k; if (b.length) o.b = b; d.add.push(o); return; }
      let same = true; if (x.n && x.n !== old) { same = false; (p.h ? d.hand : d.chg).push({ s: x.s, n: x.n, old }); } if (b.length) { same = false; d.bars.push({ s: x.s, b }); } if (k) { same = false; d.kinds.push({ s: x.s, k }); } if (same) d.same++;
    });
    d.gone = Object.keys(P).filter((s) => P[s].t === 'ok' && !has.has(s)).sort(); return d;
  }
  /** ก้อนที่ส่งขึ้นฐาน: ของใหม่ + ชื่อที่เปลี่ยน (over = ทับชื่อที่แก้เองด้วย) + บาร์โค้ด + ชนิด รวมเป็นรหัสละแถว */
  function pack(d, over) {
    const M = new Map(), put = (x) => { const o = M.get(x.s) || {}; M.set(x.s, Object.assign(o, { s: x.s }, x)); };
    d.add.forEach(put); d.chg.concat(over ? d.hand : []).forEach((x) => put({ s: x.s, n: x.n })); d.bars.forEach(put); d.kinds.forEach(put); return Array.from(M.values());
  }

  G.ItemRead = { open, rows, diff, pack, kind, KEYS };
})(typeof window !== 'undefined' ? window : globalThis);
