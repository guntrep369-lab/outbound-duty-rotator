/**
 * @file ord-peek.js — แตะเห็นของ: ชี้ชื่อสินค้าในตาราง หรือแตะรูปในแผ่นรายละเอียด = การ์ดรูปสินค้า รหัส และวันนั้นยังต้องใช้อีกกี่ชิ้น
 *
 * OrdPeek.need(ออเดอร์, รหัส) → {n: ชิ้น, o: ออเดอร์} ที่ยังไม่ได้ใส่กล่อง นับทุกขนส่ง · ของเบิก QA / Return นับแยกจากของใหม่
 * OrdPeek.create(A, {list() ออเดอร์ของวันที่เปิดดู, day() คำเรียกวัน, paint()}) → {start(), load(), thumb(รหัส, ชื่อ) → ปุ่มรูป, tap(ปุ่ม), sync() หลังวาดจอใหม่}
 *   รูปชุดเดียวกับจอยิงตรวจ (scan-pic.js) โหลดครั้งเดียวต่อเครื่อง ไม่มีรูป = รูปวาดกับไซซ์ · โลจิสเห็นรูปวาด เพราะฐานยังไม่ส่งรหัสรูปให้บัญชีโลจิส
 * OrdPeek.beside(ท้ายชื่อที่ชี้, [ท้ายชื่อของแถวข้าง ๆ], การ์ดกว้าง, ช่องจำนวน {left, right} | null) → การ์ดเริ่มต่อจากตรงไหน: ติดท้ายชื่อ ขยับแค่พ้นชื่อยาวของแถวข้าง ๆ · จะไปบังช่องจำนวน = ไปอยู่หลังช่องจำนวนแทน
 *   เมาส์เท่านั้นที่ชี้แล้วขึ้น นิ้วแตะแถวยังเปิดรายละเอียดเหมือนเดิม
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, D = G.document, FAR = 160, GAP = 12;

  function need(list, s) {
    const r = { n: 0, o: 0 }; list.forEach((x) => { if (!x.live || !x.left) return; const u = x.use.filter(C.todo), q = u.length ? u.reduce((a, v) => a + Math.max(0, C.rem(v, s)), 0) : x.use.length ? 0 : x.items.reduce((a, i) => a + (i.s === s ? i.q || 0 : 0), 0); if (q) { r.n += q; r.o++; } }); return r;
  }

  function beside(a, near, w, qty) { const x = Math.min(near.reduce((m, v) => Math.max(m, v), a), a + FAR); return qty && x + GAP + w > qty.left ? qty.right : x; }

  function create(A, o) {
    const V = G.ScanView, esc = A.esc, box = A.$('o-peek'), seen = new Map(); let P = null, tm = 0, el = null, pin = null, sku = '';
    const known = (s) => A.db.P[C.plain(s)], name = (s) => { const p = known(s); if (p && p.n) return p.n; let n = ''; o.list().some((x) => x.items.some((i) => i.s === s && (n = i.n))); return n || C.plain(s); };
    /** รูปจำไว้จนกว่ารูปหรือชื่อเปลี่ยน แผ่นรายละเอียดจะได้ไม่วาดใหม่ทุกนาที · รหัสที่ยังไม่มีในรายการสินค้าไม่ถูกเพิ่มเข้าไปเอง */
    function art(s, n) {
      const p = known(s), g = n + '|' + (P && p && p.pic ? P.url(p.pic) : ''), c = seen.get(s); if (c && c[0] === g) return c[1];
      const h = p ? V.pic(A.db, s) : V.glyph({ P: { [C.plain(s)]: Object.assign({ n, bars: [] }, C.parts(n)) } }, s); seen.set(s, [g, h]); return h;
    }
    const thumb = (s, n) => '<button type="button" class="th" data-a="pic" data-k="' + esc(s) + '" aria-label="ดูรูป ' + esc(n) + '">' + art(s, name(s)) + '</button>';
    function card(s) {
      const n = name(s), c = C.plain(s), r = need(o.list(), s), w = C.src(s) ? 'ของ ' + C.srcn(s) + ' ' : '';
      return '<div class="pi">' + art(s, n) + '</div><div class="pt"><b>' + esc(n) + '</b>' + (c && !C.bare(s) ? '<small class="c">' + V.cd(c) + '</small>' : '<small>ไม่มีรหัสสินค้า</small>') + '<p>' + (r.n ? o.day() + 'ยังต้องใช้ ' + w + '<b>' + r.n + ' ชิ้น</b> <span class="ns">ใน ' + r.o + ' ออเดอร์</span>' : o.day() + 'ไม่ต้องหยิบเพิ่มแล้ว') + '</p></div>';
    }
    function hide() { clearTimeout(tm); tm = 0; el = pin = null; sku = ''; box.hidden = true; }
    /** ขอบขวาของตัวหนังสือ (ช่องอาจกว้างกว่านั้นมาก) · แบบย่อจำนวนอยู่ติดชื่อ นับรวมด้วย */
    const end = (t) => { const n = t.nextElementSibling; if (n && /\bqn\b/.test(n.className)) return n.getBoundingClientRect().right; const g = D.createRange(); g.selectNodeContents(t); return g.getBoundingClientRect().right; };
    /** ในแผ่นรายละเอียดออกไปทางซ้าย ไม่บังรายการในแผ่น · ในตารางอยู่ข้างชื่อที่ชี้ */
    function side(t, w, y, h) {
      const n = t.nextElementSibling, near = []; D.querySelectorAll('#o-list [data-p]').forEach((e) => { const r = e.getBoundingClientRect(); if (e !== t && r.bottom > y && r.top < y + h) near.push(end(e)); });
      return beside(end(t), near, w, n && /\bqt\b/.test(n.className) ? n.getBoundingClientRect() : null) + GAP;
    }
    function show(t) {
      el = t; sku = t.dataset.p || t.dataset.k; box.innerHTML = card(sku); box.hidden = false; const r = t.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, W = D.documentElement.clientWidth, H = G.innerHeight - (W < 1024 ? 76 : 8), th = t.classList.contains('th');
      let l = th && r.left - w - 12 > 8 ? r.left - w - 12 : side(t, w, Math.max(8, Math.min(r.top - 34, H - h)), h), y = r.top - 34; if (W < 760) { l = (W - w) / 2; y = r.bottom + 8 + h > H ? r.top - h - 8 : r.bottom + 8; } else if (l + w > W - 8) l = r.left - w - 12; if (l < 8) { l = Math.min(Math.max(8, r.left), W - w - 8); y = r.bottom + 8 + h > H ? r.top - h - 8 : r.bottom + 8; }
      box.style.left = Math.round(l) + 'px'; box.style.top = Math.round(Math.max(8, Math.min(y, H - h))) + 'px';
    }
    D.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || pin) return; const t = e.target.closest && e.target.closest('#o-list [data-p],#o-dr [data-p],#o-dr .th'); if (t === el && !tm) return; clearTimeout(tm); tm = 0;
      if (!t) { if (!box.hidden) tm = setTimeout(hide, 90); return; } if (t === el) return; tm = setTimeout(() => { tm = 0; if (t.isConnected) show(t); }, box.hidden ? 260 : 60);
    });
    D.addEventListener('pointerdown', (e) => { if (!(e.target.closest && e.target.closest('.th'))) hide(); }); D.addEventListener('scroll', () => { if (!box.hidden || tm) hide(); }, { capture: true, passive: true });
    D.addEventListener('keydown', (e) => { if (box.hidden || e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') return; if (e.key === 'Escape') e.stopPropagation(); hide(); }, true);
    return {
      thumb, tap(b) { if (pin === b) { hide(); return; } clearTimeout(tm); tm = 0; show(b); pin = b; }, sync() { if (el && !el.isConnected) hide(); }, load() { if (P) P.load(); },
      async start() { if (!A.own || !G.ScanPic) return; P = G.ScanPic.open({ api: A.api, box: await G.ScanBox.open('wms-team-pic' + (A.demo ? '-demo' : '')), db: A.db, change: o.paint }); P.load(); },
    };
  }

  G.OrdPeek = { need, beside, create };
})(typeof window !== 'undefined' ? window : globalThis);
