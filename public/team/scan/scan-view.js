/**
 * @file scan-view.js — วาดจอยิง (คืนข้อความ HTML อย่างเดียว ไม่จับปุ่ม ไม่จำอะไร) ใช้ทั้งคอมและ PDA ต่างกันที่ CSS
 *
 * ทั้งจอบอกเรื่องเดียว: แถบคำสั่งบนสุด (ScanCore view) → ของในใบเป็นรูปไซซ์ + ช่องติ๊ก → เลขใบกับปุ่ม
 *   แยกช่อง: เลขช่องตัวใหญ่ + ผนัง 12 ช่อง ช่องที่ต้องวางขึ้นกรอบ
 *   รูปไซซ์กว้างตามฟุตจริง 6 = ทึบ · 5 = ขาว · 3.5 = ลาย ให้เห็นต่างกันโดยไม่ต้องอ่าน
 *   มีรูปจริงของสินค้า (scan-pic.js) ใช้รูปจริง + ป้ายไซซ์แทน · จอแดงขีดเฉพาะคำที่ต่างของรุ่นชื่อคล้ายกัน
 * ScanView.stage(db, st, {pop, role, holds}) · glyph(db, รหัส) รูปวาด · pic(db, รหัส) รูปจริงถ้ามี · ST สถานะใบ · EV ชื่อเหตุการณ์
 */
(function (G) {
  'use strict';

  const C = G.ScanCore;
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const EV = { open: 'เปิดใบ', resume: 'ทำต่อ', take: 'เอามาทำต่อ', close: 'ปิดใบ ยังไม่ได้ยิง', ok: 'ถูก', hand: 'นับเอง', done: 'ครบ', hold: 'พักไว้', redo: 'เริ่มใหม่', carton: 'กล่อง', newbox: 'ขึ้นกล่องใหม่', due: 'ถึงวันส่งแล้ว', pulled: 'ดึงกล่องออกแล้ว',
    'set-cancel': 'ยกเลิก', 'set-post': 'เลื่อนส่ง', restore: 'กลับมาส่ง', reset: 'ให้ตรวจใหม่', keep: 'ใช้กล่องเดิม', pass: 'หัวหน้าให้ผ่าน ไม่ได้ยิง', items: 'ของในใบเปลี่ยน', late: 'ของในใบเปลี่ยนหลังตรวจ', again: 'หยุดไว้ ออเดอร์ซ้ำกับใบเดิม',
    size: 'ผิดไซซ์', item: 'ผิดชิ้น', over: 'เกินจำนวน', cancel: 'ยิงใบที่ยกเลิก', post: 'ยิงใบที่เลื่อน', slotbad: 'ผิดช่อง', changed: 'ของเปลี่ยนตอนกำลังตรวจ', unlock: 'เอาออกแล้ว', unknown: 'บาร์โค้ดไม่รู้จัก', nolabel: 'ใบไม่อยู่ในไฟล์', clip: 'วิดีโอ' };
  const NO = { cancel: 'ใบยกเลิกแล้ว', post: 'ใบเลื่อนแล้ว', done: 'ใบตรวจจบแล้ว', held: 'เครื่องอื่นถืออยู่', over: 'เกิน', short: 'ของเปลี่ยน ยังไม่ครบ', role: 'ไม่มีสิทธิ์', live: 'ใบปกติอยู่แล้ว', bad: 'ข้อมูลเสีย' };
  /** สถานะใบ → [สี, คำ] */
  function status(u) {
    if (u.re && u.st === 'cancel') return ['warn', 'รอหัวหน้าเช็ก'];
    if (u.st === 'cancel') return ['bad', 'ยกเลิก'];
    if (u.st === 'post') return ['warn', 'เลื่อน ' + (C.dm(u.to_day) || 'รอวัน')];
    if (u.st === 'done') return ['ok', C.passed(u) ? 'หัวหน้าให้ผ่าน' : 'ตรวจแล้ว'];
    if (u.st === 'hold') return ['warn', 'พักไว้'];
    return u.open ? ['cu', 'กำลังตรวจ'] : ['', 'รอตรวจ'];
  }

  let gid = 0, gp = 'sg';
  function glyph(db, sku) {
    const p = C.prod(db, sku);
    if (!p.size) {
      if (C.bare(sku)) return '<svg viewBox="0 0 120 124" aria-hidden="true" fill="#fff" stroke="#1E293B" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><rect x="14" y="24" width="92" height="84" rx="8" stroke-dasharray="9 7"/><path d="M38 67l16 16 30-33" fill="none" stroke-width="8"/></svg>';
      return /หมอน/.test(p.n)
        ? '<svg viewBox="0 0 120 124" aria-hidden="true"><path d="M14 40q46-12 92 0 8 22 0 44-46 12-92 0-8-22 0-44z" fill="#fff" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"/><path d="M26 50q34-7 68 0" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/></svg>'
        : '<svg viewBox="0 0 120 124" aria-hidden="true" fill="#fff" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"><path d="M60 14l46 22v52l-46 22-46-22V36z"/><path d="M14 36l46 22 46-22M60 58v52" fill="none"/></svg>';
    }
    const ft = p.unit === 'นิ้ว' ? p.size / 12 : /ซม/.test(p.unit) ? p.size / 30.5 : p.size, w = Math.max(50, Math.min(112, ft * 18)), x = 60 - w / 2, dark = ft >= 5.9, hatch = ft < 4.6, bed = /ที่นอน|ท็อปเปอร์|topper/i.test(p.n), id = gp + (++gid);
    const fill = dark ? '#1E293B' : hatch ? 'url(#' + id + ')' : '#fff', ink = dark ? '#fff' : '#1E293B', big = String(p.size).length > 2 ? 34 : 54;
    return '<svg viewBox="0 0 120 124" role="img" aria-label="' + p.size + ' ' + esc(p.unit) + '">' + (hatch ? '<defs><pattern id="' + id + '" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#fff"/><rect width="3" height="9" fill="#94A3B8"/></pattern></defs>' : '') +
      '<rect x="' + (x + 2.5) + '" y="4.5" width="' + (w - 5) + '" height="115" rx="' + (bed ? 9 : 3) + '" fill="' + fill + '" stroke="#1E293B" stroke-width="5"' + (bed ? '' : ' stroke-dasharray="9 5"') + '/>' + (hatch ? '<rect x="38" y="42" width="44" height="42" rx="5" fill="#fff"/>' : '') +
      '<text x="60" y="' + (hatch ? 73 : big === 34 ? 74 : 81) + '" text-anchor="middle" font-size="' + (hatch ? 29 : big) + '" font-weight="700" fill="' + ink + '" font-family="inherit">' + p.size + '</text></svg>';
  }
  /** รูปจริงถ้ามี ไม่มีใช้รูปวาด (ช่องเล็กบนผนังใช้รูปวาดเสมอ เลขไซซ์อ่านง่ายกว่า) */
  const pic = (db, s) => (G.ScanPic && G.ScanPic.img(db, s)) || glyph(db, s);
  const I = { ok: '<path d="M5 13l5 5L19 7"/>', box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>' };
  const ic = (k) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg>';
  const LABEL = '<svg viewBox="0 0 300 200" fill="none" stroke="currentColor" stroke-width="5" aria-hidden="true"><rect x="4" y="4" width="292" height="192" rx="12"/><path d="M4 58h292"/><path d="M24 32h110M230 32h46" stroke-width="9" stroke-linecap="round"/>' +
    [28, 38, 54, 62, 76, 88, 96, 112, 122, 138, 146, 160, 174, 182, 198, 208, 222, 232, 246, 258, 268].map((x, i) => '<path d="M' + x + ' 80v72" stroke-width="' + (i % 3 ? 4 : 8) + '"/>').join('') + '<path d="M70 174h160" stroke-width="8" stroke-linecap="round"/></svg>';

  /* ชื่อซ้ำหลายรหัส (ไฟล์ไม่บอกไซซ์) ต่อเลขท้ายรหัสให้แยกออก */
  const tail = (db, sku) => { const z = C.twin(db, sku); return z ? '…' + z : ''; };
  const nm = (db, sku) => { const z = tail(db, sku); return C.prod(db, sku).n + (z ? ' ' + z : '') + (C.src(sku) ? ' (ของ ' + C.srcn(sku) + ')' : ''); };
  /** ของที่ต้องเบิกจากทีม QA / กอง Return บาร์โค้ดเหมือนของใหม่ จึงติดป้ายไว้ทุกที่ที่ขึ้นชื่อ */
  const qt = (s) => (C.src(s) ? '<em class="sc-qa">ของ ' + C.srcn(s) + '</em>' : '');
  /** รหัสสินค้าไว้เทียบกับป้ายบนของ 4 ตัวท้ายตัวหนา · ของพิเศษไม่มีรหัส = '' · x = ต่อท้ายเมื่อมีรหัส */
  const sku = (s, x) => { s = s && C.plain(s); return !s || C.bare(s) ? '' : '<code class="sc-sku">' + esc(s.slice(0, -4)) + '<var>' + esc(s.slice(-4)) + '</var></code>' + (x || ''); };
  const name2 = (db, s) => { const p = C.prod(db, s); return sku(s) + '<b>' + esc(p.base || p.n) + '</b>' + (p.size ? ' <i>' + p.size + ' ' + esc(p.unit) + '</i>' : '') + (C.src(s) ? ' ' + qt(s) : ''); };
  const two = (db, s) => { const p = C.prod(db, s); return sku(s) + esc(p.base || p.n) + (p.size ? '<br>' + p.size + ' ' + esc(p.unit) : '') + (C.src(s) ? '<br>' + qt(s) : ''); };
  /** จอแดง สองตัวเทียบกัน: ชื่อคล้ายกันขีดคำที่ต่าง · รุ่นเดียวกันคนละไซซ์ขีดไซซ์ → [ในมือ, ต้องใช้] */
  function versus(db, a, b) {
    const x = C.prod(db, a), y = C.prod(db, b), w = G.ScanPic && x.base !== y.base ? G.ScanPic.differ(x.base || x.n, y.base || y.n) : null, z = x.size !== y.size;
    return [[a, x], [b, y]].map((l, k) => { const p = l[1], s = l[0]; return sku(s) + (w ? w[k] : esc(p.base || p.n)) + (p.size ? '<br>' + (z ? '<mark>' : '') + p.size + ' ' + esc(p.unit) + (z ? '</mark>' : '') : '') + (C.src(s) ? '<br>' + qt(s) : ''); });
  }
  const cut = (n) => (n > 6);

  /** ของไม่มีบาร์โค้ด กดแทนการยิง · หลายชิ้นในใบที่แบ่งกล่องได้ ถามก่อนว่าลงกล่องนี้กี่ชิ้น */
  const put = (u, s, r, ask) => '<button type="button" class="btn pri big sc-put" data-act="' + (ask ? 'many' : 'tick') + '" data-id="' + esc(u.id) + '" data-k="' + esc(s) + '">ใส่แล้ว' + (r > 1 ? ' ' + r + ' ชิ้น' : '') + '</button>';
  /** รายการยาว: ตัวที่เพิ่งยิงอยู่บนสุด ต่อด้วยตัวที่ยังขาด ครบแล้วอยู่ท้าย — จอ PDA ไม่ต้องเลื่อนหา */
  function items(db, u, last, pop) {
    const n = u.items.length;
    return '<div class="sc-its' + (n === 3 ? ' n3' : '') + '">' + u.items.slice().sort((a, b) => (n > 4 ? (b.s === last) - (a.s === last) || (C.rem(u, a.s) === 0) - (C.rem(u, b.s) === 0) : 0)).map((i) => {
      const g = u.got[i.s] || 0, dn = g >= i.q, by = C.bare(i.s), r = i.q - g;
      const q = by && !dn ? put(u, i.s, r, u.multi && r > 1) : cut(i.q) ? '<div class="sc-cnt">' + g + '<small> / ' + i.q + '</small></div>' : '<div class="sc-pips" role="img" aria-label="ยิงแล้ว ' + g + ' จาก ' + i.q + '">' +
        Array.from({ length: i.q }, (_, k) => '<span class="sc-pip' + (k < g ? ' on' : '') + (last === i.s && k === g - 1 && pop === 'ok' ? ' new' : '') + '">' + ic('ok') + '</span>').join('') + '</div>';
      return '<div class="sc-itm' + (dn ? ' dn' : '') + (n > 3 ? ' many' : '') + (last === i.s ? ' now' : '') + '"><div class="sc-gl">' + pic(db, i.s) + '</div><div class="sc-nm">' + name2(db, i.s) + (by ? '<small>ไม่มีบาร์โค้ด</small>' : '') + '</div>' + q + '</div>';
    }).join('') + '</div>';
  }
  /** ของตัวเดียวกันเยอะ ยิงไปแล้วอย่างน้อย 1 ชิ้น → นับเองที่เหลือได้ */
  const bulk = (u) => u.items.find((i) => !C.bare(i.s) && i.q >= 5 && (u.got[i.s] || 0) > 0 && C.rem(u, i.s) > 0) || null;

  /** ใบอื่นของออเดอร์เดียวกัน รวมใบที่เหมือนกันเป็นป้ายเดียว: ที่นอน รอตรวจ ×2 */
  function kin(db, u) {
    const m = new Map(); C.sibs(db, u).forEach((x) => { const k = (x.lab || 'ใบ ' + x.code.slice(-7)) + ' ' + status(x)[1], z = m.get(k); if (z) z.n++; else m.set(k, { n: 1, st: x.st }); });
    return Array.from(m).slice(0, 4).map((z) => '<span class="sc-tag sib ' + (z[1].st === 'done' ? 'ok' : z[1].st === 'cancel' ? 'bad' : '') + '">' + esc(z[0]) + (z[1].n > 1 ? ' ×' + z[1].n : '') + '</span>').join('');
  }
  function ticket(db, u) {
    return '<div class="sc-tk"><span class="sc-car">' + esc(u.truck || u.car) + '</span><span class="sc-code">' + esc(u.code) + '</span><span class="sc-so">' + (u.so && u.so !== u.code ? esc(u.so) + ' ' : '') + esc(u.lab) + '</span>' +
      (u.multi && u.boxes && u.boxes.length > 1 ? '<span class="sc-tag">กล่องที่ ' + u.boxes.length + '</span>' : '') +
      kin(db, u) + '</div>';
  }
  /** เลขเดียวหลายใบ ยังไม่รู้ว่าใบไหน: ให้เห็นว่ามีใบอะไรบ้าง ยิงของแล้วจอเลือกเอง หรือแตะเลือกก็ได้ */
  function choices(db, ids) {
    const m = new Map(); ids.map((id) => C.byId(db, id)).filter(Boolean).forEach((u) => { const k = u.lab + C.sig(u.items), z = m.get(k); if (z) z.n++; else m.set(k, { u, n: 1 }); });
    return '<div class="sc-pks">' + Array.from(m.values()).map((z) => '<button type="button" class="sc-pk" data-act="pick" data-id="' + esc(z.u.id) + '"><span class="sc-pg">' + z.u.items.slice(0, 3).map((i) => pic(db, i.s)).join('') + '</span><span><b>' + esc(z.u.lab || 'ใบ') + (z.n > 1 ? ' ' + z.n + ' ใบ' : '') + '</b>' + z.u.items.slice(0, 4).map((i) => sku(i.s) + esc(nm(db, i.s)) + (i.q > 1 ? ' ×' + i.q : '')).join('<br>') + (z.u.items.length > 4 ? '<br>และอีก ' + (z.u.items.length - 4) + ' อย่าง' : '') + '</span></button>').join('') + '</div>';
  }
  /** ผนังช่อง: ชิ้นที่ยังขาดเห็นชัด ชิ้นที่ลงแล้วจาง · แตะช่อง = ดูของในช่อง / เอาใบออก */
  function wall(db, st, v) {
    return '<div class="sc-wall">' + st.wall.map((id, k) => {
      const u = C.byId(db, id), n = k + 1, on = v.slot === n && ['slot', 'put', 'full', 'warn'].includes(v.k) ? ' t' : ''; if (!u) return '<div class="sc-sl e' + on + '"><div class="h"><b>' + n + '</b></div></div>';
      const l = C.left(u), all = C.need(u), bits = all <= 8 ? u.items.map((i) => Array.from({ length: i.q }, (_, j) => '<i class="' + (j < (u.got[i.s] || 0) ? 'dn' : '') + '">' + glyph(db, i.s) + '</i>').join('')).join('') : u.items.slice(0, 4).map((i) => '<i class="' + (C.rem(u, i.s) ? '' : 'dn') + '">' + glyph(db, i.s) + '</i>').join('') + '<em>' + (all - l) + '/' + all + '</em>';
      return '<button type="button" class="sc-sl' + (l ? '' : ' f') + on + '" data-act="slot" data-n="' + n + '" aria-label="ช่อง ' + n + ' ' + (l ? 'ขาด ' + l + ' ชิ้น' : 'ครบแล้ว') + '"><span class="h"><b>' + n + '</b><span>' + esc(u.code.slice(-8)) + '</span></span><span class="m">' + bits + '</span></button>';
    }).join('') + '</div>';
  }

  function body(db, st, v, o) {
    const u = C.cur(db, st), x = v.label && C.byId(db, v.label), note = (t) => (t ? '<div class="sc-note">' + esc(t) + '</div>' : '');
    if (v.k === 'bad') {
      if (v.slotGot) return '<div class="sc-body"><div class="sc-cmp"><div class="no"><em>ยิงป้ายช่อง</em><span class="sc-bign">' + v.slotGot + '</span></div><div class="yes"><em>ต้องวางช่อง</em><span class="sc-bign">' + v.slot + '</span></div></div></div>';
      if (v.want) { const w = versus(db, v.got, v.want); return '<div class="sc-body"><div class="sc-cmp"><div class="no"><em>ในมือ</em><span class="x">' + pic(db, v.got) + '</span><p>' + w[0] + '</p></div><div class="yes"><em>ต้องใช้</em>' + pic(db, v.want) + '<p>' + w[1] + '</p></div></div></div>'; }
      if (v.got) return '<div class="sc-body"><div class="sc-cmp one"><div class="no"><em>ในมือ</em><span class="x">' + pic(db, v.got) + '</span><p>' + two(db, v.got) + '</p></div></div></div>';
      return '<div class="sc-body"><div class="sc-lbl">' + LABEL + '<p class="sc-code">' + esc(x ? x.code : '') + '</p>' + (x && x.so && x.so !== x.code ? '<p>' + esc(x.so) + '</p>' : '') + '</div></div>';
    }
    if (v.k === 'done' && x) {
      const N = C.boxes(x), li = N > 1 ? x.boxes.map((b, k) => '<li><b class="bx">กล่อง ' + (k + 1) + '/' + N + '</b> ' + Object.keys(b).map((s) => sku(s, ' ') + esc(nm(db, s)) + ' <b>×' + b[s] + '</b>').join(', ') + '</li>') : x.items.map((i) => '<li>' + sku(i.s, ' ') + esc(nm(db, i.s)) + ' <b>×' + i.q + '</b></li>');
      const W = C.wants(x), cs = Object.keys(db.cartons).filter((k) => !W || db.cartons[k] === W);                  // ไฟล์บังคับขนาด = เหลือปุ่มขนาดนั้นปุ่มเดียว
      return (st.mode === 'wall' ? note(x.note) : '') + '<div class="sc-body"><div class="sc-fin">' + ic('box') + '<ul>' + li.join('') + '</ul></div></div>' +
        '<div class="sc-ctn"><span>' + (W ? '<b>ต้องใช้กล่อง' + (cs.length ? '' : ' ' + esc(W)) + '</b>' : 'กล่อง') + '</span>' + cs.map((k) => '<button type="button" data-scan="' + esc(k) + '" aria-pressed="' + (x.carton === db.cartons[k]) + '">' + esc(db.cartons[k]) + '</button>').join('') + '<span class="opt">ไม่กดก็ได้ ยิงใบถัดไปได้เลย</span></div>';
    }
    if (v.k === 'ask') return '<div class="sc-body"><div class="sc-cmp one"><div><span class="x0">' + pic(db, v.got) + '</span><p>' + two(db, C.plain(v.got)) + '</p></div></div></div>';
    if (st.mode === 'wall') { const z = v.slot && C.byId(db, st.wall[v.slot - 1]); return note(z && z.note) + '<div class="sc-body">' + wall(db, st, v) + '</div>'; }
    if (u && v.pick) return '<div class="sc-body">' + choices(db, v.pick) + '</div>';
    if (u) return note(u.note) + '<div class="sc-body">' + items(db, u, v.last, o.pop) + '</div>';
    if (st.hand.length) {
      const m = {}; st.hand.forEach((k) => { m[k] = (m[k] || 0) + 1; });
      return '<div class="sc-body"><div class="sc-its">' + Object.keys(m).map((k) => '<div class="sc-itm"><div class="sc-gl">' + pic(db, k) + '</div><div class="sc-nm">' + name2(db, k) + '</div><div class="sc-cnt">' + m[k] + '<small> ในมือ</small></div></div>').join('') + '</div></div>';
    }
    if (v.got) return '<div class="sc-body"><div class="sc-cmp one"><div><span class="x0">' + pic(db, v.got) + '</span><p>' + two(db, v.got) + '</p></div></div></div>';
    return '<div class="sc-body"><div class="sc-lbl">' + LABEL + (x ? '<p class="sc-code">' + esc(x.code) + '</p>' : '') + '</div></div>';
  }

  /** ปุ่มล่างจอ — ตอนผิดเหลือปุ่มเดียวใหญ่ ๆ */
  function buttons(db, st, v, o) {
    const u = C.cur(db, st), b = [], btn = (a, t, c) => b.push('<button type="button" class="btn big' + (c ? ' ' + c : '') + '" ' + a + '>' + t + '</button>');
    if (st.lock) return '<div class="sc-btns"><button type="button" class="sc-go" data-scan="CMD-GO">เอาออกแล้ว</button></div>';
    if (v.k === 'ask') { const two = v.src.length > 1; return '<div class="sc-btns ask' + (two ? ' t3' : '') + '">' + v.src.map((k) => '<button type="button" class="sc-go" data-act="qa" data-v="' + k + '">' + (two ? '' : 'ใช่ ') + 'ของ ' + C.SRC[k] + '</button>').join('') + '<button type="button" class="sc-go no' + (v.mix ? ' nw' : '') + '" data-act="qa">' + (v.mix ? (two ? 'ของใหม่' : 'ไม่ใช่ เป็นของใหม่') : two ? 'ไม่ใช่ทั้งสอง หยิบผิด' : 'ไม่ใช่ หยิบผิด') + '</button></div>'; }
    if (st.pend) { btn('data-scan="CMD-GO"', 'ไม่วางแล้ว'); return '<div class="sc-btns">' + b.join('') + '</div>'; }
    if (v.take) btn('data-act="take" data-id="' + esc(v.take) + '"', 'เอามาทำต่อที่นี่', 'pri');
    if (v.tick) btn('data-act="tick" data-id="' + esc(v.tick) + '"', 'ใส่แล้ว ปิดกล่อง', 'pri');
    if (v.one) btn('data-act="one" data-id="' + esc(v.one) + '"', 'ตรวจใบนี้เลย', 'pri');
    if (v.code && o.role !== 'staff') btn('data-act="match" data-code="' + esc(v.code) + '"', 'จับคู่บาร์โค้ดนี้', 'pri');
    const miss = () => btn('data-act="miss"', 'ยิงไม่ติด', v.miss && !(v.code && o.role !== 'staff') ? 'pri' : '');
    if (u && v.pick) { if (!b.length) return ''; }
    else if (u) {
      const k = !v.miss && bulk(u); if (!C.tail(u).length) miss();
      if (k) btn('data-act="many" data-k="' + esc(k.s) + '"', 'นับเอง');
      if (!v.miss && u.multi && C.need(u) > 1) btn('data-scan="CMD-BOX"', 'กล่องใหม่');
      if (!v.miss) btn('data-act="redo"', 'เริ่มใบนี้ใหม่'); btn('data-act="hold"', 'พักไว้');
    } else if (st.hand.length) { miss(); btn('data-act="drop"', 'วางของคืน เริ่มใหม่'); }
    else { if (st.mode === 'wall' && v.k === 'done') btn('data-scan="CMD-GO"', 'ดูช่อง'); if (o.holds) btn('data-act="holds"', 'ใบที่พักไว้ ' + o.holds); miss(); }
    return '<div class="sc-btns">' + b.join('') + '</div>';
  }

  function stage(db, st, o) {
    const was = gid; gid = 0; gp = 'st';                                       // เลขลายซ้ำเดิมทุกครั้ง จอที่ไม่เปลี่ยนจะได้ไม่ถูกวาดใหม่
    const v = st.view || C.base(db, st), u = C.cur(db, st), lk = !!st.lock, x = u || (v.label && C.byId(db, v.label)), w = st.mode === 'wall', big = w && v.slot && ['slot', 'put', 'full'].includes(v.k);
    const t = !big ? v.t : v.k === 'slot' ? 'วางช่องนี้' : v.t.replace(/ช่อง \d+ ?/, 'ช่องนี้');
    const h = '<div class="sc-stage k-' + v.k + (w ? ' w' : '') + (o.pop === 'bad' ? ' pop' : '') + '"><div class="sc-cmd">' + (big ? '<div class="sc-bign">' + v.slot + '</div>' : '') + '<div><b>' + esc(t) + '</b>' + (v.s ? '<span>' + esc(v.s) + '</span>' : '') + '</div>' +
      (v.k === 'slot' ? '<div class="sc-it2">' + pic(db, v.got) + '<div>' + two(db, v.got) + '</div></div>' : '') +
      (lk ? '<div class="sc-goin"><button type="button" class="sc-go" data-scan="CMD-GO">เอาออกแล้ว</button><small>' + (v.slotGot ? 'หรือยิงป้ายช่อง ' + v.slot : 'หรือยิงตัวเดิมซ้ำ') + '</small></div>' : '') + '</div>' + body(db, st, v, o) + (x && v.k !== 'bad' && !v.pick ? ticket(db, x) : '') + buttons(db, st, v, o) + '</div>';
    gid = was; gp = 'sg'; return h;
  }

  /** รหัสที่เอาไปโชว์คน: ของพิเศษไม่โชว์รหัสแทน */
  const cd = (s) => (C.bare(s) ? 'ไม่มีรหัส' : C.plain(s));
  const what = (e) => (e.k === 'hand' && C.bare(e.s) ? 'กดใส่แล้ว' : e.k === 'newbox' && e.n ? 'ขึ้นกล่องที่ ' + e.n : EV[e.k] || e.k);

  G.ScanView = { esc, stage, glyph, pic, name2, sku, qt, status, bulk, put, cd, what, ic, LABEL, EV, NO, nm };
})(typeof window !== 'undefined' ? window : globalThis);
