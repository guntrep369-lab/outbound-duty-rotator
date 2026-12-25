/**
 * @file scan-view.js — วาดจอยิง (คืนข้อความ HTML อย่างเดียว ไม่จับปุ่ม ไม่จำอะไร) ใช้ทั้งคอมและ PDA ต่างกันที่ CSS
 *
 * ทั้งจอบอกเรื่องเดียว: แถบคำสั่งบนสุด (ScanCore view) → ของในใบเป็นรูปไซซ์ + ช่องติ๊ก → เลขใบกับปุ่ม
 *   รูปไซซ์กว้างตามฟุตจริง 6 = ทึบ · 5 = ขาว · 3.5 = ลาย ให้เห็นต่างกันโดยไม่ต้องอ่าน
 * ScanView.stage(db, st, {pop, role, holds}) · glyph(db, รหัส) · ST สถานะใบ · EV ชื่อเหตุการณ์
 */
(function (G) {
  'use strict';

  const C = G.ScanCore;
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const EV = { open: 'เปิดใบ', resume: 'ทำต่อ', take: 'เอามาทำต่อ', close: 'ปิดใบ ยังไม่ได้ยิง', ok: 'ถูก', hand: 'นับเอง', done: 'ครบ', hold: 'พักไว้', redo: 'เริ่มใหม่', carton: 'กล่อง', newbox: 'ขึ้นกล่องใหม่', due: 'ถึงวันส่งแล้ว', pulled: 'ดึงกล่องออกแล้ว',
    'set-cancel': 'ยกเลิก', 'set-post': 'เลื่อนส่ง', restore: 'กลับมาส่ง', reset: 'ให้ตรวจใหม่', keep: 'ใช้กล่องเดิม', items: 'ของในใบเปลี่ยน', late: 'ของในใบเปลี่ยนหลังตรวจ',
    size: 'ผิดไซซ์', item: 'ผิดชิ้น', over: 'เกินจำนวน', cancel: 'ยิงใบที่ยกเลิก', post: 'ยิงใบที่เลื่อน', slotbad: 'ผิดช่อง', changed: 'ของเปลี่ยนตอนกำลังตรวจ', unlock: 'เอาออกแล้ว', unknown: 'บาร์โค้ดไม่รู้จัก', nolabel: 'ใบไม่อยู่ในไฟล์', clip: 'วิดีโอ' };
  const NO = { cancel: 'ใบยกเลิกแล้ว', post: 'ใบเลื่อนแล้ว', done: 'ใบตรวจจบแล้ว', held: 'เครื่องอื่นถืออยู่', over: 'เกิน', short: 'ของเปลี่ยน ยังไม่ครบ', role: 'ไม่มีสิทธิ์', live: 'ใบปกติอยู่แล้ว', bad: 'ข้อมูลเสีย' };
  /** สถานะใบ → [สี, คำ] */
  function status(u) {
    if (u.st === 'cancel') return ['bad', 'ยกเลิก'];
    if (u.st === 'post') return ['warn', 'เลื่อน ' + (C.dm(u.to_day) || 'รอวัน')];
    if (u.st === 'done') return ['ok', 'ตรวจแล้ว'];
    if (u.st === 'hold') return ['warn', 'พักไว้'];
    return u.open ? ['cu', 'กำลังตรวจ'] : ['', 'รอตรวจ'];
  }

  let gid = 0;
  function glyph(db, sku) {
    const p = C.prod(db, sku);
    if (!p.size) {
      return /หมอน/.test(p.n)
        ? '<svg viewBox="0 0 120 124" aria-hidden="true"><path d="M14 40q46-12 92 0 8 22 0 44-46 12-92 0-8-22 0-44z" fill="#fff" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"/><path d="M26 50q34-7 68 0" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/></svg>'
        : '<svg viewBox="0 0 120 124" aria-hidden="true" fill="#fff" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"><path d="M60 14l46 22v52l-46 22-46-22V36z"/><path d="M14 36l46 22 46-22M60 58v52" fill="none"/></svg>';
    }
    const ft = p.unit === 'นิ้ว' ? p.size / 12 : /ซม/.test(p.unit) ? p.size / 30.5 : p.size, w = Math.max(50, Math.min(112, ft * 18)), x = 60 - w / 2, dark = ft >= 5.9, hatch = ft < 4.6, bed = /ที่นอน|ท็อปเปอร์|topper/i.test(p.n), id = 'sg' + (++gid);
    const fill = dark ? '#1E293B' : hatch ? 'url(#' + id + ')' : '#fff', ink = dark ? '#fff' : '#1E293B', big = String(p.size).length > 2 ? 34 : 54;
    return '<svg viewBox="0 0 120 124" role="img" aria-label="' + p.size + ' ' + esc(p.unit) + '">' + (hatch ? '<defs><pattern id="' + id + '" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#fff"/><rect width="3" height="9" fill="#94A3B8"/></pattern></defs>' : '') +
      '<rect x="' + (x + 2.5) + '" y="4.5" width="' + (w - 5) + '" height="115" rx="' + (bed ? 9 : 3) + '" fill="' + fill + '" stroke="#1E293B" stroke-width="5"' + (bed ? '' : ' stroke-dasharray="9 5"') + '/>' + (hatch ? '<rect x="38" y="42" width="44" height="42" rx="5" fill="#fff"/>' : '') +
      '<text x="60" y="' + (hatch ? 73 : big === 34 ? 74 : 81) + '" text-anchor="middle" font-size="' + (hatch ? 29 : big) + '" font-weight="700" fill="' + ink + '" font-family="inherit">' + p.size + '</text></svg>';
  }
  const I = { ok: '<path d="M5 13l5 5L19 7"/>', box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>' };
  const ic = (k) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg>';
  const LABEL = '<svg viewBox="0 0 300 200" fill="none" stroke="currentColor" stroke-width="5" aria-hidden="true"><rect x="4" y="4" width="292" height="192" rx="12"/><path d="M4 58h292"/><path d="M24 32h110M230 32h46" stroke-width="9" stroke-linecap="round"/>' +
    [28, 38, 54, 62, 76, 88, 96, 112, 122, 138, 146, 160, 174, 182, 198, 208, 222, 232, 246, 258, 268].map((x, i) => '<path d="M' + x + ' 80v72" stroke-width="' + (i % 3 ? 4 : 8) + '"/>').join('') + '<path d="M70 174h160" stroke-width="8" stroke-linecap="round"/></svg>';

  /* ชื่อซ้ำหลายรหัส (ไฟล์ไม่บอกไซซ์) ต่อเลขท้ายรหัสให้แยกออก */
  const tail = (db, sku) => { const z = C.twin(db, sku); return z ? '…' + z : ''; };
  const nm = (db, sku) => { const z = tail(db, sku); return C.prod(db, sku).n + (z ? ' ' + z : ''); };
  const name2 = (db, sku) => { const p = C.prod(db, sku); return '<b>' + esc(p.base || p.n) + '</b>' + (p.size ? ' <i>' + p.size + ' ' + esc(p.unit) + '</i>' : '') + (tail(db, sku) ? ' <i class="sc-code">' + esc(tail(db, sku)) + '</i>' : ''); };
  const two = (db, sku) => { const p = C.prod(db, sku); return esc(p.base || p.n) + (p.size ? '<br>' + p.size + ' ' + esc(p.unit) : '') + (tail(db, sku) ? '<br><b class="sc-code">' + esc(tail(db, sku)) + '</b>' : ''); };
  const cut = (n) => (n > 6);

  function items(db, u, last, pop) {
    const n = u.items.length;
    return '<div class="sc-its' + (n === 3 ? ' n3' : '') + '">' + u.items.slice().sort((a, b) => (n > 4 ? (C.rem(u, a.s) === 0) - (C.rem(u, b.s) === 0) : 0)).map((i) => {
      const g = u.got[i.s] || 0, dn = g >= i.q;
      const q = cut(i.q) ? '<div class="sc-cnt">' + g + '<small> / ' + i.q + '</small></div>' : '<div class="sc-pips" role="img" aria-label="ยิงแล้ว ' + g + ' จาก ' + i.q + '">' +
        Array.from({ length: i.q }, (_, k) => '<span class="sc-pip' + (k < g ? ' on' : '') + (last === i.s && k === g - 1 && pop === 'ok' ? ' new' : '') + '">' + ic('ok') + '</span>').join('') + '</div>';
      return '<div class="sc-itm' + (dn ? ' dn' : '') + (n > 3 ? ' many' : '') + '"><div class="sc-gl">' + glyph(db, i.s) + '</div><div class="sc-nm">' + name2(db, i.s) + '</div>' + q + '</div>';
    }).join('') + '</div>';
  }
  /** ของตัวเดียวกันเยอะ ยิงไปแล้วอย่างน้อย 1 ชิ้น → นับเองที่เหลือได้ */
  const bulk = (u) => u.items.find((i) => i.q >= 5 && (u.got[i.s] || 0) > 0 && C.rem(u, i.s) > 0) || null;

  function ticket(db, u) {
    const s = C.sibs(db, u);
    return '<div class="sc-tk"><span class="sc-car">' + esc(u.car) + '</span><span class="sc-code">' + esc(u.code) + '</span><span class="sc-so">' + (u.so && u.so !== u.code ? esc(u.so) + ' ' : '') + esc(u.lab) + '</span>' +
      (u.multi && u.boxes && u.boxes.length > 1 ? '<span class="sc-tag">กล่องที่ ' + u.boxes.length + '</span>' : '') +
      s.slice(0, 4).map((x) => '<span class="sc-tag sib ' + (x.st === 'done' ? 'ok' : x.st === 'cancel' ? 'bad' : '') + '">' + esc(x.lab || 'ใบ ' + x.code.slice(-7)) + ' ' + status(x)[1] + '</span>').join('') + '</div>';
  }

  function body(db, st, v, o) {
    const u = C.cur(db, st), x = v.label && C.byId(db, v.label);
    if (v.k === 'bad') {
      if (v.want) return '<div class="sc-body"><div class="sc-cmp"><div class="no"><em>ในมือ</em><span class="x">' + glyph(db, v.got) + '</span><p>' + two(db, v.got) + '</p></div><div class="yes"><em>ต้องใช้</em>' + glyph(db, v.want) + '<p>' + two(db, v.want) + '</p></div></div></div>';
      if (v.got) return '<div class="sc-body"><div class="sc-cmp one"><div class="no"><em>ในมือ</em><span class="x">' + glyph(db, v.got) + '</span><p>' + esc(nm(db, v.got)) + '</p></div></div></div>';
      return '<div class="sc-body"><div class="sc-lbl">' + LABEL + '<p class="sc-code">' + esc(x ? x.code : '') + '</p>' + (x && x.so && x.so !== x.code ? '<p>' + esc(x.so) + '</p>' : '') + '</div></div>';
    }
    if (v.k === 'done' && x) {
      return '<div class="sc-body"><div class="sc-fin">' + ic('box') + '<ul>' + x.items.map((i) => '<li>' + esc(nm(db, i.s)) + ' <b>×' + i.q + '</b></li>').join('') + '</ul></div></div>' +
        '<div class="sc-ctn"><span>กล่อง</span>' + Object.keys(db.cartons).map((k) => '<button type="button" data-scan="' + esc(k) + '" aria-pressed="' + (x.carton === db.cartons[k]) + '">' + esc(db.cartons[k]) + '</button>').join('') + '<span class="opt">ไม่กดก็ได้ ยิงใบถัดไปได้เลย</span></div>';
    }
    if (u) return (u.note ? '<div class="sc-note">' + esc(u.note) + '</div>' : '') + '<div class="sc-body">' + items(db, u, v.last, o.pop) + '</div>';
    if (st.hand.length) {
      const m = {}; st.hand.forEach((k) => { m[k] = (m[k] || 0) + 1; });
      return '<div class="sc-body"><div class="sc-its">' + Object.keys(m).map((k) => '<div class="sc-itm"><div class="sc-gl">' + glyph(db, k) + '</div><div class="sc-nm">' + name2(db, k) + '</div><div class="sc-cnt">' + m[k] + '<small> ในมือ</small></div></div>').join('') + '</div></div>';
    }
    if (v.got) return '<div class="sc-body"><div class="sc-cmp one"><div><span class="x0">' + glyph(db, v.got) + '</span><p>' + esc(nm(db, v.got)) + '</p></div></div></div>';
    return '<div class="sc-body"><div class="sc-lbl">' + LABEL + (x ? '<p class="sc-code">' + esc(x.code) + '</p>' : '') + '</div></div>';
  }

  /** ปุ่มล่างจอ — ตอนผิดเหลือปุ่มเดียวใหญ่ ๆ */
  function buttons(db, st, v, o) {
    const u = C.cur(db, st), b = [], btn = (a, t, c) => b.push('<button type="button" class="btn big' + (c ? ' ' + c : '') + '" ' + a + '>' + t + '</button>');
    if (st.lock) return '<div class="sc-btns"><button type="button" class="sc-go" data-scan="CMD-GO">เอาออกแล้ว</button></div>';
    if (v.take) btn('data-act="take" data-id="' + esc(v.take) + '"', 'เอามาทำต่อที่นี่', 'pri');
    if (v.code && o.role !== 'staff') btn('data-act="match" data-code="' + esc(v.code) + '"', 'จับคู่บาร์โค้ดนี้', 'pri');
    if (u) {
      const k = bulk(u);
      if (k) btn('data-act="many" data-k="' + esc(k.s) + '"', 'นับเอง');
      if (u.multi) btn('data-scan="CMD-BOX"', 'กล่องใหม่');
      btn('data-act="redo"', 'เริ่มใบนี้ใหม่'); btn('data-act="hold"', 'พักไว้');
    } else if (st.hand.length) btn('data-act="drop"', 'วางของคืน เริ่มใหม่');
    else { if (o.holds) btn('data-act="holds"', 'ใบที่พักไว้ ' + o.holds); btn('data-act="type"', 'พิมพ์เลขเอง'); }
    return '<div class="sc-btns">' + b.join('') + '</div>';
  }

  function stage(db, st, o) {
    const v = st.view || C.base(db, st), u = C.cur(db, st), lk = !!st.lock, x = u || (v.label && C.byId(db, v.label));
    return '<div class="sc-stage k-' + v.k + (o.pop === 'bad' ? ' pop' : '') + '"><div class="sc-cmd"><div><b>' + esc(v.t) + '</b>' + (v.s ? '<span>' + esc(v.s) + '</span>' : '') + '</div>' +
      (lk ? '<div class="sc-goin"><button type="button" class="sc-go" data-scan="CMD-GO">เอาออกแล้ว</button><small>หรือยิงตัวเดิมซ้ำ</small></div>' : '') + '</div>' + body(db, st, v, o) + (x && v.k !== 'bad' ? ticket(db, x) : '') + buttons(db, st, v, o) + '</div>';
  }

  G.ScanView = { esc, stage, glyph, name2, status, bulk, ic, LABEL, EV, NO, nm };
})(typeof window !== 'undefined' ? window : globalThis);
