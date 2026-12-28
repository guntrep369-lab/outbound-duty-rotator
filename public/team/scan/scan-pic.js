/**
 * @file scan-pic.js — รูปสินค้า (หัวหน้าใส่ที่หน้า ../items/) ให้คนตรวจดูว่าหยิบถูกตัว โดยไม่ต้องอ่านชื่อ
 *
 *   โหลดจากฐานครั้งเดียวต่อรูป แล้วเก็บไว้ในเครื่อง (IndexedDB wms-team-pic) เปิดตอนไม่มีเน็ตก็ขึ้น · รูปเดียวใช้ได้หลายรหัส
 *   ยังไม่มีรูป หรือรูปเสีย = จอใช้รูปวาดเดิม (ScanView.glyph) · ถูกหรือผิดตัดสินจากบาร์โค้ดเท่านั้น รูปไม่มีผล
 * ScanPic.open({api, box, db, change()}) → {load() เรียกซ้ำได้ ทำเฉพาะที่ยังขาด, url(รหัสรูป) → ที่อยู่ | '', data(รหัสรูป) → data URL, st() → {want, have}}
 * ScanPic.img(db, รหัสสินค้า) → HTML รูป + ป้ายไซซ์ | '' · size(p) → ป้ายไซซ์ · differ(ชื่อ, ชื่อ) → [HTML, HTML] ขีดเฉพาะคำที่ต่าง | null
 */
(function (G) {
  'use strict';

  const URLS = new Map(), BAD = new Set(), ONCE = 20;
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let cur = null;

  /** data URL → ที่อยู่รูปในเครื่อง สั้นกว่ามาก จอวาดใหม่ทุกครั้งที่ยิงจะได้ไม่หนัก · ใช้ไม่ได้ = '' */
  function link(d) {
    const m = /^data:(image\/(?:webp|jpeg|svg\+xml));base64,([A-Za-z0-9+/]+=*)$/.exec(d || ''); if (!m) return '';
    try { const s = G.atob(m[2]), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return G.URL.createObjectURL(new G.Blob([b], { type: m[1] })); } catch (e) { return ''; }
  }
  const put = (id, d) => { const u = URLS.has(id) ? '' : link(d); if (u) URLS.set(id, u); else if (!URLS.has(id)) BAD.add(id); };

  function open(o) {
    const db = o.db, box = o.box; let busy = null, again = false, known = null;
    /** รูปที่ต้องมี: ของที่อยู่ในใบก่อน แล้วค่อยที่เหลือ */
    function want() {
      const first = new Set(), rest = new Set(); db.L.forEach((u) => { if (u.st === 'wait' || u.st === 'hold') u.items.forEach((i) => { const p = db.P[G.ScanCore.plain(i.s)]; if (p && p.pic) first.add(p.pic); }); });
      Object.keys(db.P).forEach((s) => { const p = db.P[s].pic; if (p && !first.has(p)) rest.add(p); }); return Array.from(first).concat(Array.from(rest));
    }
    async function round() {
      const all = want(); let miss = all.filter((id) => !URLS.has(id) && !BAD.has(id)); if (!miss.length) return;
      const own = await Promise.all(miss.map((id) => box.get('p:' + id).catch(() => ''))); miss.forEach((id, i) => { if (own[i]) put(id, own[i]); });
      if (own.some(Boolean)) o.change(); miss = miss.filter((id) => !URLS.has(id) && !BAD.has(id));
      for (let i = 0; i < miss.length; i += ONCE) {
        const l = miss.slice(i, i + ONCE), r = await o.api.pics(l);
        for (const id of l) { if (!r[id]) continue; put(id, r[id]); if (URLS.has(id)) await box.set('p:' + id, r[id]).catch(() => {}); }
        o.change();
      }
      /* รูปที่ไม่มีสินค้าไหนใช้แล้ว ไม่ต้องเก็บ */
      known = known || await box.get('ids').catch(() => null) || []; const now = new Set(all); if (box.drop) for (const id of known) if (!now.has(id)) await box.drop('p:' + id).catch(() => {});
      known = all; await box.set('ids', all).catch(() => {});
    }
    /** เน็ตหลุดกลางทาง = ค้างไว้ เรียกใหม่ตอนมีของเปลี่ยนหรือเน็ตกลับมา */
    function load() {
      if (busy) { again = true; return busy; }
      busy = (async () => { try { do { again = false; await round(); } while (again); } catch (e) { /* ลองใหม่รอบหน้า */ } finally { busy = null; } })(); return busy;
    }
    const me = { load, url: (id) => URLS.get(id) || '', data: async (id) => (await box.get('p:' + id).catch(() => '')) || (await o.api.pics([id]))[id] || '', st: () => { const l = want(); return { want: l.length, have: l.filter((id) => URLS.has(id)).length }; } };
    cur = o; return me;
  }

  /** ป้ายไซซ์มุมรูป: กล่องรุ่นเดียวกันหน้าตาเหมือนกันทุกไซซ์ ต้องดูเลขนี้ · 6 ทึบ 5 ขาว 3.5 ลาย ให้เหมือนรูปวาด */
  function size(p) {
    if (!p.size) return ''; const ft = p.unit === 'นิ้ว' ? p.size / 12 : /ซม/.test(p.unit) ? p.size / 30.5 : p.size;
    return '<i class="sc-z' + (ft >= 5.9 ? ' z6' : ft < 4.6 ? ' z3' : '') + (String(p.size).length > 2 ? ' lg' : '') + '">' + p.size + '</i>';
  }
  function img(db, s) {
    const p = G.ScanCore.prod(db, s), u = p.pic && URLS.get(p.pic); if (!u) return '';
    return '<span class="sc-im' + (p.size ? ' z' : '') + '"><img src="' + esc(u) + '" alt="" data-pic="' + esc(p.pic) + '" decoding="sync" draggable="false">' + size(p) + '</span>';
  }

  /** รุ่นชื่อคล้ายกัน: คำไหนไม่เหมือนกัน · คนละของกันเลย หรือชื่อเดียวกัน = null */
  function differ(a, b) {
    const L = [a, b].map((x) => String(x || '').split(/\s+/).filter(Boolean)), [A, B] = L.map((l) => l.map((w) => w.toLowerCase())), n = A.length, m = B.length, t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = A[i] === B[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    const c = t[0][0]; if (c < 2 || c * 2 < Math.min(n, m) || (c === n && c === m)) return null;
    const keep = [new Set(), new Set()]; for (let i = 0, j = 0; i < n && j < m;) if (A[i] === B[j]) { keep[0].add(i++); keep[1].add(j++); } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
    return L.map((l, k) => l.map((w, i) => (keep[k].has(i) ? esc(w) : '<mark>' + esc(w) + '</mark>')).join(' '));
  }

  /* รูปเปิดไม่ขึ้น = กลับไปใช้รูปวาด */
  if (G.document) G.document.addEventListener('error', (e) => { const id = e.target && e.target.dataset && e.target.dataset.pic; if (!id || !URLS.has(id)) return; URLS.delete(id); BAD.add(id); if (cur) cur.change(); }, true);

  G.ScanPic = { open, img, size, differ, link };
})(typeof window !== 'undefined' ? window : globalThis);
