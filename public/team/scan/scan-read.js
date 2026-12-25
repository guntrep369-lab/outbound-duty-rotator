/**
 * @file scan-read.js — อ่านไฟล์ออเดอร์ (แบบฟอร์มของเรา หรือตารางที่โลจิสใช้อยู่) → ใบที่ต้องตรวจ
 *
 * ScanRead.read(ตาราง [[ช่อง…]…], {today: 'YYYY-MM-DD', cars: ['KEX']})
 *   → {labels, names, bad, warn, other, rows, drop, days}  หรือ {err}
 *   labels = [{id, code, so, car, lab, truck, day, items: [{s, q}], multi, st, to, note}] — รูปเดียวกับที่ scan_load รับ
 *   bad  = [ข้อความ] แถวที่ข้อมูลไม่ครบ — ใบที่มีแถวเสียแม้แถวเดียวไม่เอาเข้าทั้งใบ (ไม่งั้นของขาดแล้วจอบอกว่าครบ)
 *   other = {ขนส่งอื่น: จำนวนแถว} ยังไม่เปิดใช้ ไม่เก็บ · drop = หัวคอลัมน์ที่ไม่เอาเข้า
 *
 * ชื่อ เบอร์ ที่อยู่ลูกค้า ตัดทิ้งตรงนี้ ในเบราว์เซอร์ ก่อนส่งไปไหนทั้งนั้น: หยิบเฉพาะคอลัมน์ใน COL และลบเบอร์โทรที่ปนในหมายเหตุ
 */
(function (G) {
  'use strict';

  /* หัวตารางที่รู้จัก (ตัดช่องว่าง จุด ขีด แล้วเทียบ) — ตรงทั้งคำก่อน ค่อยหาที่มีคำนั้นอยู่ข้างใน · เรียงตามที่ต้องจับก่อน */
  const COL = {
    trk: ['tracking', 'trackingno', 'trackingnumber', 'เลขพัสดุ', 'เลขแทรคกิ้ง', 'แทรค'], to: ['เลื่อนไปวันที่', 'เลื่อนไป'], day: ['วันที่ส่ง', 'วันที่', 'date', 'orderdate'],
    car: ['ขนส่ง', 'supขนส่ง', 'sup', 'courier'], so: ['เลขออเดอร์', 'orderid', 'orderno', 'เลขorder', 'order', 'ออเดอร์'], sku: ['รหัสสินค้า', 'sku', 'รหัสsku'],
    qty: ['จำนวน', 'qty', 'sumof', 'จน'], name: ['ชื่อสินค้า', 'แบรนด์'], size: ['ขนาด', 'size', 'ไซซ์', 'ไซส์'], st: ['สถานะ', 'status'],
    box: ['กล่องที่'], type: ['ประเภท'], truck: ['ชื่อรถ', 'consign'], note: ['หมายเหตุ', 'note', 'remark'],
  };
  const HEAD = ['วันที่ส่ง', 'ขนส่ง', 'เลขออเดอร์', 'Tracking', 'รหัสสินค้า', 'จำนวน', 'ชื่อสินค้า', 'สถานะ', 'เลื่อนไปวันที่', 'กล่องที่', 'ประเภท', 'ชื่อรถ', 'หมายเหตุ'];
  const PEOPLE = /ลูกค้า|ผู้รับ|โทร|เบอร์|ที่อยู่|customer|phone|tel|address|email|อีเมล|ไลน์|line/i;

  const S = (v) => String(v === null || v === undefined ? '' : v).trim();
  const U = (v) => S(v).toUpperCase();
  const flat = (v) => S(v).toLowerCase().replace(/[\s_.\/\-()]/g, '');
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : ''; };

  /** วันที่จาก Excel (เลขลำดับวัน / Date) หรือข้อความ 27/12/2026 · 27/12/2569 · 27/12 · 2026-12-27 → 'YYYY-MM-DD' ('' = อ่านไม่ออก) */
  function dayOf(v, today) {
    if (v === '' || v === null || v === undefined) return '';
    if (v instanceof Date) return isNaN(v) ? '' : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') { if (v < 40000 || v > 80000) return ''; const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); return d.toISOString().slice(0, 10); }
    const s = S(v), year = (y) => (y > 2400 ? y - 543 : y < 60 ? 2000 + y : y < 100 ? 1957 + y : y);
    let m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s); if (m) return iso(year(+m[1]), +m[2], +m[3]);
    m = /^(\d{1,2})[-\/.](\d{1,2})(?:[-\/.](\d{2,4}))?/.exec(s); if (!m) return '';
    return iso(m[3] ? year(+m[3]) : +today.slice(0, 4), +m[2], +m[1]);
  }
  /** ขนส่งในไฟล์เขียนได้หลายแบบ → ชื่อเดียว · อื่น ๆ = รถบริษัท */
  function carOf(v) { const t = U(v); return !t ? '' : /KEX|KERRY/.test(t) ? 'KEX' : /BEST/.test(t) ? 'Best' : /BUSINESS|^BI$/.test(t) ? 'Business Idea' : 'รถบริษัท'; }
  const noPhone = (v) => S(v).replace(/(?:\+?66|0)[ \-]?\d(?:[ \-]?\d){6,9}(?!\d)/g, '').replace(/\s{2,}/g, ' ').trim();
  const hasSize = (n) => /\d(?:\.\d+)?\s*(ฟุต|ft|นิ้ว|ซม)/i.test(n);

  /** หาแถวหัวตาราง (ไม่จำเป็นต้องเป็นแถวแรก) → {at: แถว, col: {ช่อง: ลำดับคอลัมน์}, drop} · ไม่เจอ = null */
  function head(mx) {
    for (let r = 0; r < Math.min(mx.length, 30); r++) {
      const H = (mx[r] || []).map(flat), col = {}, used = new Set();
      if (H.filter(Boolean).length < 4) continue;
      Object.keys(COL).forEach((k) => { const j = COL[k].map((a) => H.findIndex((h, i) => !used.has(i) && h === a)).find((i) => i >= 0); if (j !== undefined) { col[k] = j; used.add(j); } });
      Object.keys(COL).forEach((k) => {
        if (col[k] !== undefined) return;
        const j = COL[k].map((a) => H.findIndex((h, i) => !used.has(i) && a.length > 3 && h.includes(a) && !PEOPLE.test(h))).find((i) => i >= 0);
        if (j !== undefined) { col[k] = j; used.add(j); }
      });
      if (col.so === undefined || (col.sku === undefined && col.name === undefined)) continue;
      return { at: r, col, drop: mx[r].map(S).filter((h, i) => h && !used.has(i)) };
    }
    return null;
  }

  function read(mx, o) {
    const today = o.today, cars = o.cars || ['KEX'], h = head(mx || []);
    if (!h) return { err: 'หาหัวตารางไม่เจอ ต้องมีอย่างน้อย ขนส่ง เลขออเดอร์ Tracking รหัสสินค้า จำนวน' };
    if (h.col.trk === undefined && h.col.car === undefined) return { err: 'ไฟล์นี้ไม่มีคอลัมน์ Tracking' };
    const g = (r, k) => (h.col[k] === undefined ? '' : r[h.col[k]]), m = new Map(), broken = new Set(), names = {}, other = {}, bad = [], warn = [], days = {};
    let rows = 0, last = {};

    mx.slice(h.at + 1).forEach((r, i) => {
      const line = h.at + 2 + i;
      if (!r || !['so', 'trk', 'sku', 'name'].some((k) => S(g(r, k)))) return;
      rows++;
      let sku = U(g(r, 'sku')), name = S(g(r, 'name')).replace(/\s+/g, ' ');
      if (!sku) { const b = /\[\s*([A-Z0-9][A-Z0-9_-]{3,})\s*\]/i.exec(name) || /\(\s*([A-Z0-9][A-Z0-9_-]*\d[A-Z0-9_-]{2,})\s*\)/i.exec(name); if (b) { sku = b[1].toUpperCase(); name = name.replace(b[0], ' ').replace(/\s+/g, ' ').trim(); } }
      let size = S(g(r, 'size')); if (/^\d+(\.\d+)?$/.test(size) && +size <= 12) size += ' ฟุต';
      if (size && name && !hasSize(name) && !name.toLowerCase().includes(size.toLowerCase())) name += ' ' + size;
      const so = U(g(r, 'so')), rawTrk = g(r, 'trk'), trk = U(rawTrk).replace(/\s+/g, ''), q = +S(g(r, 'qty')).replace(/,/g, '').replace(/\s*ชิ้น$/, ''), st = S(g(r, 'st'));
      const car = h.col.car === undefined ? cars[0] : carOf(g(r, 'car'));
      if (car && !cars.includes(car)) { other[car] = (other[car] || 0) + 1; return; }
      const lost = (typeof rawTrk === 'number' && rawTrk > 999999999999999) || /^\d(\.\d+)?E\+\d+$/.test(trk);
      const miss = !car ? 'ขาดขนส่ง' : !trk ? 'ขาด Tracking' : lost ? 'Tracking เพี้ยน (Excel ตัดเลขท้าย) ให้ตั้งช่องเป็นข้อความ' : !sku ? 'ขาดรหัสสินค้า' : !(q > 0 && q < 1000 && q % 1 === 0) ? 'จำนวนไม่ถูกต้อง' : '';
      if (miss) { bad.push('แถว ' + line + ' ' + miss + (trk && !lost ? ' ใบ ' + trk : so ? ' ออเดอร์ ' + so : '')); if (trk && !lost) broken.add(trk); return; }
      const day = dayOf(g(r, 'day'), today) || today;
      let u = m.get(trk);
      if (!u) { u = { id: trk, code: trk, so, car, lab: '', truck: '', day, items: [], multi: false, st: 'wait', to: '', note: '', n: 0, off: 0 }; m.set(trk, u); }
      else if (so && u.so && u.so !== so) { bad.push('แถว ' + line + ' Tracking ซ้ำกับออเดอร์ ' + u.so + ' ใบ ' + trk); broken.add(trk); return; }
      const it = u.items.find((x) => x.s === sku); if (it) it.q += q; else u.items.push({ s: sku, q });
      if (name) names[sku] = name; else if (!names[sku]) names[sku] = '';
      const note = noPhone(g(r, 'note')); if (note && !u.note.includes(note)) u.note = (u.note ? u.note + ' / ' : '') + note;
      u.n++; if (day > u.day) u.day = day;
      if (/ยกเลิก|cancel/i.test(st)) { u.st = 'cancel'; u.off++; } else if (/เลื่อน|postpone/i.test(st)) { if (u.st !== 'cancel') u.st = 'post'; u.to = dayOf(g(r, 'to'), today) || u.to; u.off++; }
    });

    const labels = [];
    m.forEach((u) => {
      if (broken.has(u.id)) return;
      if (u.off && u.off < u.n) warn.push('ใบ ' + u.id + ' แจ้ง' + (u.st === 'cancel' ? 'ยกเลิก' : 'เลื่อน') + 'ไม่ครบทุกแถว ถือว่าทั้งใบ');
      u.items.sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));
      u.note = u.note.slice(0, 200); if (u.st !== 'post') u.to = '';
      delete u.n; delete u.off;
      if (u.items.length > 60 || u.items.some((x) => x.q > 999)) { bad.push('ใบ ' + u.id + ' ของเยอะผิดปกติ'); return; }
      days[u.day] = (days[u.day] || 0) + 1;
      labels.push(u);
    });
    if (!rows) return { err: 'ชีตนี้ยังว่างอยู่' };
    return { labels, names, bad, warn, other, rows, drop: h.drop, days };
  }

  /** ข้อความที่ก๊อปจาก Excel / Google Sheet (คั่นด้วย tab) → ตาราง · รองรับช่องที่มีขึ้นบรรทัดใหม่ในเครื่องหมายคำพูด */
  function paste(text) {
    const out = [[]]; let c = '', q = false; const t = String(text || '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"' && !c) q = true;
      else if (ch === '\t') { out[out.length - 1].push(c); c = ''; }
      else if (ch === '\n') { out[out.length - 1].push(c); c = ''; out.push([]); }
      else c += ch;
    }
    out[out.length - 1].push(c);
    return out.filter((r) => r.some((x) => x.trim()));
  }

  G.ScanRead = { read, head, paste, dayOf, carOf, noPhone, HEAD, PEOPLE };
})(typeof window !== 'undefined' ? window : globalThis);
