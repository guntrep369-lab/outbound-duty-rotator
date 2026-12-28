/**
 * @file ord-fix.js — ช่องเติมข้อมูลที่ขาด 1 จุด ใช้ทั้งตารางต้องแก้ (หน้าวางไฟล์) และหน้าต่างใส่ให้ครบ (หน้าออเดอร์)
 *
 * OrdFix.create({A, S: OrdRead, list: () => จุดที่ต้องแก้, again: () => อ่านใหม่แล้ววาด}) → {cell(จุด, ลำดับ) → html, row(จุด, ลำดับ) → <tr>, fresh(z.add) → html, act: {ชื่อปุ่ม: f}, put(ช่องกรอก)}
 * รหัสนอกรายการสินค้า: หัวหน้ากด เพิ่มเป็นสินค้า ครั้งเดียวผ่านทุกออเดอร์ที่มีรหัสนี้ · คนอื่นแก้รหัสหรือรอหัวหน้า
 * ปุ่มเดารหัสให้ก่อน · พิมพ์รหัสเองได้ (แป้นไทยค้างก็แปลงให้) · ของพิเศษไม่มีรหัสบอกได้เลย ไม่ต้องใส่เลขมั่ว
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = G.ScanRead, O = G.OrdCore, esc = G.OrdBase.esc, btn = G.OrdBase.btn;

  function create(o) {
    const { A, S } = o, tag = (c, t) => '<span class="t ' + c + '">' + t + '</span>';
    const seg = (n, a, l, v) => '<span class="seg' + (a === 'size' ? ' zz' : '') + '" role="group">' + l.map((q) => '<button type="button" data-a="' + a + '" data-i="' + n + '" data-v="' + esc(q) + '"' + (String(v) === String(q) ? ' aria-pressed="true"' : '') + '>' + esc(q) + '</button>').join('') + '</span>';
    const inp = (n, f, w, t, v) => '<input class="inp' + (f === 'q' ? ' num' : ' c') + '" style="width:' + w + 'px" data-i="' + n + '" data-f="' + f + '" value="' + esc(v || '') + '" placeholder="' + t + '" aria-label="' + t + '" autocomplete="off" spellcheck="false"' + (f === 'q' ? ' inputmode="numeric"' : '') + '>';
    function cell(i, n) {
      if (i.k === 'size') return seg(n, 'size', A.cartons());
      if (i.k === 'box') return '<span class="mu">กล่องที่</span>' + seg(n, 'boxat', Array.from({ length: Math.min(i.n + 1, 9) }, (_, x) => x + 1), '');
      if (i.off) return btn('offx', 'เอากลับ', ' data-i="' + n + '"');
      if (i.ok) return '<b class="ok">' + (i.sp ? 'ของพิเศษ ไม่มีรหัส' : [i.need.s && i.s, i.need.q && 'จำนวน ' + i.q, i.need.t && i.t, i.need.c && i.c, i.need.b && 'กล่องที่ ' + i.b].filter(Boolean).map(esc).join(' ')) + '</b>' + btn('unfix', 'แก้', ' data-i="' + n + '"');
      let h = '';
      if (i.need.c) h += seg(n, 'setc', O.CARS); if (i.need.t) h += inp(n, 't', 190, R.BYSO.includes(i.car) ? 'เลขออเดอร์' : 'Tracking', '');
      const nw = !i.nw ? '' : A.lead ? btn('nw', 'เพิ่มเป็นสินค้า', ' data-i="' + n + '"', i.hints.length ? 'sm' : 'sm pri') : '<span class="mu">ของใหม่จริง รอหัวหน้าคลังกดเพิ่ม</span>';
      if (i.need.s) h += (i.hints.length ? '' : nw) + i.hints.map((x) => '<button type="button" class="sg" data-a="sku" data-i="' + n + '" data-v="' + esc(x.s) + '"><span class="c">' + esc(x.s) + '</span><small>' + (x.n && x.n !== i.name ? esc(x.n) : x.yes ? 'ยืนยัน ใช้ตามนี้' : 'ชื่อตรงกัน') + '</small></button>').join('') + inp(n, 's', 170, i.hints.length || nw ? 'หรือใส่รหัสเอง' : 'ใส่รหัสสินค้า', i.no ? i.s : '') + (i.hints.length ? nw : '') + (i.can ? btn('sp', 'ของพิเศษ ไม่มีรหัส', ' data-i="' + n + '"') : '');
      if (i.need.q) h += seg(n, 'qty', [1, 2, 3, 4]) + inp(n, 'q', 64, 'อื่น ๆ', ''); if (i.need.b) h += '<span class="mu">กล่องที่</span>' + seg(n, 'setb', [1, 2, 3, 4]);
      return h + (o.keep ? '' : '<button type="button" class="lk mu" data-a="offx" data-i="' + n + '">ตัดออก</button>');
    }
    const row = (i, x) => '<tr class="q' + (i.ok ? ' don' : '') + (i.off ? ' off' : '') + '"><td class="f1"><span class="c">' + esc(i.so[0] || 'แถว ' + i.line) + '</span><small>' + (i.so.length > 1 ? 'และอีก ' + (i.so.length - 1) + ' ออเดอร์ · ' : '') + esc(i.cars.filter(Boolean).join(', ')) + (i.line && i.ids.length < 2 && i.part !== 'b' && !o.keep ? ' แถว ' + i.line : '') + '</small></td><td>' + esc(i.name || '(ไม่มีชื่อ)') + (i.of > 1 ? '<small>กล่อง ' + i.box + '/' + i.of + '</small>' : '') + '</td><td>' + (i.off ? tag('', 'ตัดออก') : i.ok ? tag('ok', 'เติมแล้ว') : tag(i.k === 'fix' ? 'bad' : 'wr', esc(i.no || i.why))) + (i.nw && !i.ok ? '<small>รหัส <span class="c">' + esc(i.nw) + '</span></small>' : '') + (i.raw && !i.ok ? '<small>ในไฟล์: ' + esc(i.raw) + '</small>' : '') + '</td><td><div class="row">' + cell(i, x) + '</div></td></tr>';

    const clean = (v) => { const c = G.ScanKey.fixTh(String(v || '').trim()), r = C.resolve(A.db, c); return r.type === 'item' ? r.key : C.up(c); };
    const fix = (n, v) => { const i = o.list()[n]; if (!i) return; S.fix(i.ids, v); o.again(); };
    const act = {
      nw: (d) => { const i = o.list()[d.i]; if (!i || !i.nw) return; S.item(i.nw, true); o.again(); }, nonew: (d) => { S.item(d.k, false); o.again(); },
      sku: (d) => fix(d.i, { s: d.v, y: d.v }), sp: (d) => fix(d.i, { sp: true, s: '', y: '' }), qty: (d) => fix(d.i, { q: d.v }), setc: (d) => fix(d.i, { c: d.v }), setb: (d) => fix(d.i, { b: d.v }), offx: (d) => fix(d.i, { off: !o.list()[d.i].off }), unfix: (d) => fix(d.i, { s: '', y: '', q: '', t: '', c: '', b: '', sp: false }),
      size: (d) => { const i = o.list()[d.i]; S.size(i.so[0], i.box, d.v); o.again(); }, boxat: (d) => { const i = o.list()[d.i]; S.move(i.so[0], i.i, +d.v); o.again(); },
    };
    /** รหัสที่ระบบไม่คุ้น: พิมพ์ซ้ำอีกครั้ง = ยืนยันว่าถูกแล้ว */
    function put(e) { const d = e.dataset, v = e.value.trim(); if (!d.f || !v) return; if (d.f === 's') { const s = clean(v), i = o.list()[d.i]; fix(d.i, i.no && i.s === s && i.y ? { s, y: s } : { s }); } else fix(d.i, d.f === 't' ? { t: C.up(G.ScanKey.fixTh(v)) } : { [d.f]: v }); }
    /** สินค้าใหม่ที่กดเพิ่มไว้ ยังไม่ลงจนกว่าจะบันทึก */
    const fresh = (l) => (l && l.length ? '<div class="pad"><b>สินค้าใหม่ ' + l.length + '</b> <span class="mu">เข้ารายการสินค้าตอนบันทึก กดที่ชื่อถ้าไม่เพิ่มแล้ว</span><div class="row" style="margin-top:6px">' + l.map((x) => btn('nonew', '<span class="c">' + esc(x.s) + '</span> ' + esc(x.n), ' data-k="' + esc(x.s) + '"')).join('') + '</div></div>' : '');
    return { cell, row, act, put, fresh };
  }

  G.OrdFix = { create };
})(window);
