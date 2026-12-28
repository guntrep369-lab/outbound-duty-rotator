/**
 * @file scan-pad.js — แป้น "ยิงไม่ติด": บาร์โค้ดขาด / เลอะ พิมพ์ 4 ตัวท้ายจากป้ายแทนการยิง ใช้นิ้วโป้งข้างเดียวบน PDA
 *
 *   ของ  ตัวเดียวแน่ → โชว์รูปกับชื่อ กดใช่แล้วนับ · 4 ตัวท้ายซ้ำกับสินค้าอื่น → เลือกตัวหน้าที่เห็นบนป้าย (เลือกผิดตัว = จอแดงเหมือนยิงผิด) · ไม่มีในใบ → แดง
 *   ใบ   ขึ้นใบที่ลงท้ายตรงกัน แตะเลือก
 *   ป้ายอ่านไม่ออกเลย = พักใบไว้ ไม่มีปุ่มนับผ่าน
 * หาตัวเลือกด้วย ScanCore.tailItem / tailLabel แล้วส่งรหัสเต็มเข้า A.typed = เดินทางเดียวกับการยิงทุกอย่าง (กติกา เสียง ประวัติ)
 * ScanPad.create(A) → {open(), on() เปิดอยู่ไหม, eat(เลขที่เครื่องยิงได้) → true ถ้าเป็นคนกดแป้นคีย์บอร์ด ไม่ใช่การยิง}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, V = G.ScanView, Snd = G.ScanSnd, esc = V.esc, N = 4;

  function create(A) {
    const $ = A.$, D = G.document; let kind = 'item', d = '', got = null, hush = 0;
    const on = () => { const e = $('sc-dlg'); return e.open && !!e.querySelector('.sc-pad'); };
    const btn = (k, v, t, c) => '<button type="button" class="btn big' + (c ? ' ' + c : '') + '" data-pad="' + k + '" data-v="' + esc(v) + '">' + t + '</button>';
    const code4 = (s) => (/\d{4}$/.test(s) ? esc(s.slice(0, -N)) + '<var>' + esc(s.slice(-N)) + '</var>' : esc(s));

    function open() {
      const u = C.cur(A.db, A.st), wall = A.st.mode === 'wall' && A.st.wall.some((id) => { const x = C.byId(A.db, id); return x && C.left(x); });
      kind = u || wall ? 'item' : 'label'; d = ''; got = null;
      const e = A.dlg('ยิงไม่ติด', '<div class="sc-pad" tabindex="-1">' + (u ? '' : '<div class="sc-seg" id="p-seg"></div>') + '<div class="sc-p4" id="p-box"></div><div id="p-body" role="status"></div></div>');
      draw(); e.querySelector('.sc-pad').focus({ preventScroll: true });
    }

    function draw() {
      const seg = $('p-seg'), body = $('p-body'); if (!body) return;
      if (seg) seg.innerHTML = [['label', 'ใบปะหน้า'], ['item', 'สินค้า']].map((x) => '<button type="button" data-pad="kind" data-v="' + x[0] + '" aria-pressed="' + (kind === x[0]) + '">' + x[1] + '</button>').join('');
      $('p-box').innerHTML = '<span>4 ตัวท้ายของ' + (kind === 'item' ? ' SKU บนป้าย' : 'เลขบนใบ') + '</span><b aria-label="' + (d ? 'พิมพ์แล้ว ' + d : 'ยังไม่ได้พิมพ์') + '">' + Array.from({ length: N }, (_, i) => '<i class="' + (d[i] ? 'on' : i === d.length ? 'at' : '') + '">' + (d[i] || '') + '</i>').join('') + '</b>';
      body.innerHTML = got ? answer() : keys();
    }
    function keys() {
      return '<div class="sc-num">' + '123456789'.split('').map((n) => btn('n', n, n)).join('') + btn('clear', '', 'ล้าง', 'x') + btn('n', '0', '0') + '<button type="button" class="btn big x" data-pad="back" aria-label="ลบทีละตัว">⌫</button></div>' +
        '<div class="sc-pf">' + (kind === 'item' && C.cur(A.db, A.st) ? '<button type="button" class="btn" data-why="ป้ายอ่านไม่ออก">ป้ายอ่านไม่ออก<br>พักใบไว้</button>' : '') + '<button type="button" class="btn" data-act="type">พิมพ์ทั้งเลข</button></div>';
    }
    const again = () => btn('again', '', 'พิมพ์ใหม่'), red = (t, s, c) => '<div class="sc-pr ' + (c || 'bad') + '"><b>' + t + '</b><span>' + s + '</span></div>';
    /** ไม่ใช่ของที่ต้องใช้ — คำตามที่ที่ยืนอยู่ */
    const nope = () => (C.cur(A.db, A.st) ? 'ไม่ใช่ของใบนี้' : A.st.mode === 'wall' ? 'ไม่มีช่องไหนต้องใช้ตัวนี้' : 'ไม่มีใบที่รอตัวนี้');
    function answer() {
      if (kind === 'label') {
        const l = got; if (!l.length) return red('ไม่มีใบลงท้าย ' + d, 'ดูเลขบนใบอีกที ถ้าเลขถูก แยกใบไว้ แจ้งหัวหน้า', 'warn') + '<div class="sc-pb">' + again() + '</div>';
        return '<p class="sc-pq">' + (l.length > 1 ? 'เทียบทั้งเลข แล้วแตะใบที่ตรง' : 'เทียบทั้งเลข ถ้าตรงแตะเลย') + '</p><div class="sc-pl">' + l.slice(0, 12).map((x) => { const s = V.status(x.u); return '<button type="button" data-pad="go" data-v="' + esc(x.code) + '"><code class="sc-sku">' + code4(x.code) + '</code><small>' + esc([x.u.car, x.u.so !== x.code && x.u.so, x.n > 1 && x.n + ' ใบ'].filter(Boolean).join(' · ')) + '</small><span class="sc-tag ' + s[0] + '">' + esc(s[1]) + '</span></button>'; }).join('') + '</div><div class="sc-pb">' + again() + '</div>';
      }
      if (got.k === 'one') return '<div class="sc-many"><div class="sc-gl">' + V.glyph(A.db, got.sku) + '</div><div>' + V.sku(got.sku) + '<b>' + esc(V.nm(A.db, got.sku)) + '</b></div></div><div class="sc-pb">' + again() + btn('go', got.sku, C.cur(A.db, A.st) ? 'ใช่ นับ 1 ชิ้น' : 'ใช่ ตัวนี้', 'pri') + '</div>';
      if (got.k === 'ask') return '<p class="sc-pq">มีสินค้าอื่นลงท้ายเหมือนกัน<b>บนป้ายขึ้นต้นด้วยอะไร</b></p><div class="sc-ph' + (got.list.some((x) => x.t.length > 6) ? ' long' : '') + '">' + got.list.map((x) => btn('go', x.sku, esc(x.t))).join('') + btn('nope', '', 'ไม่มีในนี้', 'x') + '</div><div class="sc-pb">' + again() + '</div>';
      return (got.k === 'none' ? red('ไม่มีรหัสลงท้าย ' + d, 'ดูเลขบนป้ายอีกที', 'warn') : red(nope(), 'เอาชิ้นนี้ออก ถ้าพิมพ์ผิดกด พิมพ์ใหม่')) + '<div class="sc-pb">' + again() + (got.k === 'none' ? '' : '<button type="button" class="btn big" data-close>เอาออกแล้ว</button>') + '</div>';
    }
    function find() {
      got = kind === 'item' ? C.tailItem(A.db, A.st, d) : C.tailLabel(A.db, A.st, d);
      /* รอนิดเดียว: เครื่องยิงที่อ่านติดพอดีก็ส่งตัวเลขมาเป็นชุดเหมือนกัน ไม่ให้ร้องเตือนกลางทาง */
      clearTimeout(hush); hush = setTimeout(() => { if (!on() || !got) return; if (got.k === 'bad') { Snd.play('bad'); Snd.say(nope()); } else if (got.k === 'none' || (kind === 'label' && !got.length)) Snd.play('warn'); }, 180);
    }

    const ACT = {
      n: (v) => { if (d.length >= N) d = ''; d += v; got = null; if (d.length === N) find(); draw(); },
      back: () => { d = d.slice(0, -1); got = null; draw(); }, clear: () => { d = ''; got = null; draw(); }, again: () => ACT.clear(),
      kind: (v) => { kind = v; ACT.clear(); }, nope: () => { got = { k: 'bad' }; Snd.play('bad'); Snd.say(nope()); draw(); },
      go: (v) => { clearTimeout(hush); A.close(); A.typed(v); },
    };
    /** ปุ่มเดียวที่ชัดเจน: กด Enter แทนได้ */
    const main = () => { const e = $('p-body'), l = got ? e.querySelectorAll('[data-pad=go]') : []; return l.length === 1 ? l[0] : null; };

    D.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-pad]'); if (b && on()) ACT[b.dataset.pad](b.dataset.v); });
    /* กดแป้นบนจอแล้วโฟกัสไม่ย้ายไปที่ปุ่ม คีย์บอร์ดของคอมจึงพิมพ์ต่อได้เลย */
    D.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('.sc-num,.sc-seg')) e.preventDefault(); });
    D.addEventListener('keydown', (e) => {
      if (!on() || e.ctrlKey || e.altKey || e.metaKey) return; const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '') || /^(\d)$/.exec(e.key || '');
      if (m) ACT.n(m[1]); else if (e.key === 'Backspace') { e.preventDefault(); ACT.back(); } else if (e.key === 'Enter') { const t = e.target, b = main(); if (b && !(t.matches && t.matches('button:focus-visible'))) { e.preventDefault(); b.click(); } }
    });
    return { open, on, eat: (code) => on() && /^\d{1,6}$/.test(code) };
  }

  G.ScanPad = { create };
})(typeof window !== 'undefined' ? window : globalThis);
