/**
 * @file store-phone.js — รายการของคลังของใช้บนมือถือ (จอ ≤ 600px) · จอใหญ่ใช้ตารางใน index.html เหมือนเดิม
 *
 * ทุกหน้าใช้แบบเดียวกัน: 1 อย่าง = 1 แถว · ชื่อตัวหนา + บรรทัดเล็กบรรทัดเดียว · เลขหรือปุ่มอยู่ขวามือ · ไม่ต้องเลื่อนข้าง
 *   stock   ของที่ต้องสั่งขึ้นก่อน (หมด → ใกล้หมด → ควรสั่ง → กำลังมา → พอ) แตะแถว = รายละเอียด + เบิก / รับเข้า
 *   plan    ติ๊ก → − จำนวน ＋ → แถบล่าง (กี่รายการ ราวกี่บาท) กดสร้างใบ
 *   pos     ใบที่รอรับ เลยกำหนดขึ้นก่อน กดรับของจากแถวเลย · แตะแถว = ของในใบ + ปุ่มอื่น
 *   equip   อุปกรณ์ เลยกำหนดคืนขึ้นก่อน ปุ่มยืม / คืนขวามือ · แตะแถว = บัตรอุปกรณ์
 *   moves   ประวัติของใช้ แบ่งตามวัน · elog ประวัติอุปกรณ์
 *   cost    ค่าของใช้ต่อออเดอร์รายสัปดาห์ · items รายของของเดือน (ที่ไม่ขยับพับไว้)
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ — ปุ่มใช้ data-* ชุดเดียวกับตารางบนคอม (ตัวฟังคลิกตัวเดียวกัน) สิทธิ์จึงเท่ากันทุกจอ
 *
 *   var PH = StorePhone({ esc, f, tag, pic, item, … })   ตัวช่วยของหน้า index.html · tests: src/data/team-store-phone.test.js
 */
(function (G) {
  'use strict';
  var TS = G.TeamStore;
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

  function make(C) {
    var esc = C.esc, f = C.f, tag = C.tag;

    function nm(name, sub, bad) { return '<span class="mm-nm"><b>' + name + '</b>' + (sub ? '<small' + (bad ? ' class="bad"' : '') + '>' + sub + '</small>' : '') + '</span>'; }
    /** รูปของ — ชนิดที่ยังไม่มีรูปใช้ช่องสัญลักษณ์แทน ชื่อทุกแถวตรงแนวกัน */
    function pic(name, kind, ic) { return C.pic(name, kind, 'lg') || '<span class="mm-ic" aria-hidden="true">' + ic + '</span>'; }
    function none(img, t) { return '<div class="empty"><img src="../art/' + img + '.webp" alt="" onerror="this.remove()">' + t + '</div>'; }
    /** วันของเข้าแบบพูด: วันนี้ / พรุ่งนี้ / ส. 26 ธ.ค. · เลยแล้ว = เลยกำหนด n วัน */
    function dueTxt(d, t) {
      if (!d) return 'ไม่ได้ใส่วันของเข้า';
      var n = TS.dayDiff(t, d);
      return n < 0 ? 'เลยกำหนด ' + -n + ' วัน' : 'ของเข้า' + (n === 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : ' ' + TS.dowTh(d) + ' ' + TS.thDay(d, t));
    }
    function useTxt(r) {
      if (!r.per) return '';
      return 'ใช้วันละ ' + f(r.per) + (r.left == null ? '' : r.left > 60 ? ' · พอเกิน 60 วัน' : ' · พอ ' + r.left + ' วัน');
    }

    /* ── สต๊อก ── */
    function stock(rows, po) {
      if (!rows.length) return none('empty-shelf', 'ไม่มีของที่ตรงกับที่เลือก');
      var t = C.today(), D = TS.dueIn(po, t);
      return '<div class="mm-list">' + TS.urgent(rows).map(function (r) {
        var i = r.item, id = esc(i.id), open = C.open('stock', i.id), need = r.status === 'out' || r.status === 'low', late = r.onOrder > 0 && !!D[i.id] && D[i.id] < t;
        var sub = r.onOrder ? (late ? 'ของมาช้า ' + TS.dayDiff(D[i.id], t) + ' วัน · ' : D[i.id] ? dueTxt(D[i.id], t) + ' · ' : 'กำลังมา ') + f(r.onOrder) + ' ' + esc(i.unit) : need ? (i.min_qty ? 'จุดสั่ง ' + f(i.min_qty) : 'ยังไม่ได้ตั้งจุดสั่ง') : useTxt(r) || esc(i.place || i.cat);
        return '<div class="mm-it"><button type="button" class="mm-tap" data-open="' + id + '" aria-expanded="' + open + '">' + pic(i.name, i.cat, '📦') +
          nm(esc(i.name) + (i.size ? ' <i>' + esc(i.size) + '</i>' : ''), sub, late) +
          '<span class="mm-qt"><span' + (r.status === 'out' ? ' class="neg"' : '') + '><b>' + f(i.qty) + '</b> ' + esc(i.unit) + '</span>' + (r.status === 'ok' ? '' : tag(C.ST_TAG[r.status][0], C.ST_TAG[r.status][1])) + '</span>' + GO + '</button>' +
          (open ? '<div class="mm-det">' + C.itemDetail(i, r) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }

    /* ── สั่งซื้อ: ของที่ควรสั่ง ── */
    function plan(rows, o) {
      var h = '<div class="mm-list">' + TS.urgent(rows).map(function (r) {
        var i = r.item, id = esc(i.id), v = o.sug[i.id] != null ? o.sug[i.id] : String(r.suggest), on = !!o.pick[i.id], guess = r.last && r.qty !== r.book;
        var in_ = pic(i.name, i.cat, '📦') + nm(esc(i.name) + (i.size ? ' <i>' + esc(i.size) + '</i>' : ''),
          (r.status === 'ok' ? '' : tag(C.ST_TAG[r.status][0], C.ST_TAG[r.status][1]) + ' ') + 'เหลือ' + (guess ? 'ราว ' : ' ') + f(r.qty) + ' ' + esc(i.unit) + (r.onOrder ? ' · กำลังมา ' + f(r.onOrder) : ''));
        if (!C.isHead()) return '<div class="mm-it"><div class="mm-tap">' + in_ + '<span class="mm-qt"><small>แนะนำสั่ง</small><span><b>' + f(r.suggest) + '</b> ' + esc(i.unit) + '</span></span></div></div>';
        return '<div class="mm-it' + (on ? ' on' : '') + '"><label class="mm-tap"><input type="checkbox" data-pick="' + id + '"' + (on ? ' checked' : '') + ' aria-label="เลือก ' + esc(i.name) + '">' + in_ + '</label>' +
          '<div class="mm-step sm"><button type="button" data-step="-1" data-id="' + id + '" aria-label="ลด ' + esc(i.name) + '">−</button><input inputmode="decimal" data-sug="' + id + '" value="' + esc(v) + '" aria-label="จำนวนสั่ง ' + esc(i.name) + '">' +
          '<button type="button" data-step="1" data-id="' + id + '" aria-label="เพิ่ม ' + esc(i.name) + '">＋</button></div></div>';
      }).join('') + '</div>';
      return h;
    }
    /** แถบสร้างใบ ติดล่างเหนือเมนู — ยังไม่ติ๊ก = ปุ่มติ๊กทั้งหมด */
    function foot(n, baht, all, key) {
      return '<div class="foot sticky-foot ph-foot"><span class="ph-sum"><b>' + (n ? n + ' รายการ' : 'ติ๊กของที่จะสั่ง') + '</b>' + (n ? '<small>ราว ' + TS.money(baht) + ' บาท</small>' : '') + '</span>' +
        (n ? '<button type="button" class="btn pri" data-pha="' + key + '">🛒 สร้างใบสั่ง</button>' : all ? '<button type="button" class="btn" data-pha="' + key + 'all">ติ๊กทั้งหมด ' + all + '</button>' : '') + '</div>';
    }

    /* ── สั่งซื้อ: ใบสั่ง ── */
    function poDue(p, t) { var nr = TS.nextRound(p, t); return nr ? nr.due : p.due || ''; }
    /** รอรับ: เลยกำหนดขึ้นก่อน แล้วตามวันของเข้า (ไม่ใส่วันอยู่ท้าย) */
    function poSort(list, t) {
      return list.slice().sort(function (a, b) {
        var x = poDue(a, t) || '9999', y = poDue(b, t) || '9999';
        return x < y ? -1 : x > y ? 1 : a.id - b.id;
      });
    }
    function pos(list, moves) {
      var t = C.today();
      return '<div class="mm-list">' + list.map(function (p) {
        var wait = p.status === 'open' || p.status === 'part', late = TS.poLate(p, t), nr = TS.nextRound(p, t), q = 0, g = 0, open = C.open('po', p.id), st = C.PO_TAG[p.status];
        p.lines.forEach(function (l) { q += l.qty; g += Math.min(l.got, l.qty); });
        var sub = (wait ? dueTxt(poDue(p, t), t) + (nr && nr.n > 1 ? ' · งวด ' + nr.k + '/' + nr.n : '') : 'สั่ง ' + TS.thDay(p.day, t)) + ' · ' + p.lines.length + ' รายการ' + (wait && g > 0 ? ' · รับแล้ว ' + Math.round(g / q * 100) + '%' : '');
        return '<div class="mm-it' + (p.status === 'cancel' ? ' off' : '') + '"><button type="button" class="mm-tap" data-poopen="' + p.id + '" aria-expanded="' + open + '">' +
          nm(esc(p.sup || p.no) + (wait && TS.looseIn(p, moves).length ? ' ' + tag('warn', 'อาจรับซ้ำ') : ''), sub, late) + (wait ? '' : '<span class="mm-qt">' + tag(st[0], st[1]) + '</span>') + GO + '</button>' +
          (wait && C.canMove() ? '<button type="button" class="btn' + (late ? ' pri' : '') + '" data-po="recv" data-id="' + p.id + '">รับของ</button>' : '') +
          (open ? '<div class="mm-det">' + poDetail(p, t, wait, nr, late) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }
    function poDetail(p, t, wait, nr, late) {
      var v = 0, has = !!nr || TS.poRounds(p).length > 0;
      var h = p.lines.map(function (l) {
        var i = C.item(l.item), left = Math.max(0, TS.r2(l.qty - l.got));
        v += l.qty * l.price;
        var rs = !has ? '' : TS.rounds(l).map(function (r) {
          return '<span class="po-rd ' + (r.left <= 0 ? 'pos' : r.due < t ? 'neg' : '') + '">' + TS.thDay(r.due, t) + ' ' + (r.left <= 0 ? '✓ ' + f(r.qty) : f(r.got) + '/' + f(r.qty)) + '</span>';
        }).join(' · ') + (l.short || []).map(function (x) { return '<div class="po-sub">งวด ' + TS.thDay(x.due, t) + ' ขาด ' + f(x.qty) + ' ย้ายไปงวดหน้าแล้ว</div>'; }).join('');
        return '<li><span>' + esc(i ? i.name : l.item) + (rs ? '<small>' + rs + '</small>' : '') + '</span><b>' + (left ? (l.got ? f(l.got) + ' / ' : '') + f(l.qty) : '✓ ' + f(l.qty)) + ' ' + esc(i ? i.unit : '') + '</b></li>';
      }).join('');
      return '<ul class="mm-ln">' + h + '</ul><div class="note">' + esc(p.no) + ' · สั่ง ' + TS.thDay(p.day, t) + ' · ' + TS.money(v) + ' บาท · โดย ' + esc(p.by) + (p.note ? '<br>หมายเหตุ: ' + esc(p.note) : '') + '</div>' +
        '<div class="acts"><button type="button" class="btn" data-po="doc" data-id="' + p.id + '">📄 พิมพ์ / ส่ง LINE</button>' +
        (wait && C.isHead() ? '<button type="button" class="btn" data-po="edit" data-id="' + p.id + '">✏ แก้ใบ</button><button type="button" class="btn danger" data-po="cancel" data-id="' + p.id + '">ยกเลิกใบ</button>' : '') + '</div>' + C.poDActs(p, has, t);
    }

    /* ── อุปกรณ์ ── */
    function equip(list) {
      if (!list.length) return none('empty-tools', 'ไม่มีอุปกรณ์ที่ตรงกับที่เลือก');
      var t = C.today(), late = list.filter(function (e) { return TS.eqLate(e, t); });
      return '<div class="mm-list">' + late.concat(list.filter(function (e) { return late.indexOf(e) < 0; })).map(function (e) {
        var bad = TS.eqLate(e, t), act = C.quickAct(e, bad);
        var sub = e.status === 'use' ? esc(e.holder) + ' · ' + (e.due ? (bad ? 'เลยกำหนด ' + TS.dayDiff(e.due, t) + ' วัน' : 'คืน ' + TS.thDay(e.due, t)) : 'ไม่กำหนดวันคืน')
          : (e.status === 'ok' ? '' : tag(C.EQ_TAG[e.status], TS.EQ_ST[e.status]) + ' ') + esc(e.place || (e.status === 'ok' ? 'พร้อมใช้' : ''));
        return '<div class="mm-it' + (e.status === 'off' ? ' off' : '') + '"><button type="button" class="mm-tap" data-card="' + esc(e.id) + '" aria-label="บัตรอุปกรณ์ ' + esc(e.id + ' ' + e.name) + '">' + pic(e.name, e.type, '🔧') +
          nm(esc(e.id) + ' <i>' + esc([e.name, e.model].filter(Boolean).join(' · ')) + '</i>', sub, bad) + (act ? '' : GO) + '</button>' + act + '</div>';
      }).join('') + '</div>';
    }

    /* ── ประวัติ ── */
    /** แบ่งตามวัน · โชว์ทีละ max แถว ที่เหลือกดดูเพิ่ม (ช่วงยาว ๆ มีเป็นพันแถว) */
    function byDay(list, max, row) {
      if (!list.length) return none('empty-log', 'ไม่มีประวัติในช่วงนี้');
      var t = C.today(), day = '', h = '';
      list.slice(0, max).forEach(function (m) {
        if (m.day !== day) {
          h += (day ? '</div>' : '') + '<div class="mm-day">' + (m.day === t ? 'วันนี้ · ' : TS.dayDiff(m.day, t) === 1 ? 'เมื่อวาน · ' : '') + TS.dowTh(m.day) + ' ' + TS.thDay(m.day, t) + '</div><div class="mm-list">';
          day = m.day;
        }
        h += row(m, t);
      });
      var left = list.length - max;
      return h + '</div>' + (left > 0 ? '<button type="button" class="btn ph-more" data-pha="more">ดูเพิ่ม (เหลืออีก ' + f(left) + ' รายการ)</button>' : '<div class="note">' + f(list.length) + ' รายการ</div>');
    }
    function moves(list, max, o) {
      return byDay(list, max, function (m) {
        var i = C.item(m.item), gone = !!o.undone[m.id], lnk = !gone && TS.linkFor(m, o.po).length > 0, can = C.isHead() && !gone && m.kind !== 'undo';
        var sub = '<em class="k-' + m.kind + '">' + esc(TS.kindOf(m)) + '</em>' + [gone ? 'กลับแล้ว' : '', esc(m.who), C.hhmm(m.at), esc(m.doc), esc(m.note)].filter(Boolean).map(function (x) { return ' · ' + x; }).join('') + (lnk ? ' <span class="mm-warn">· ยังไม่ผูกใบ</span>' : '');
        return '<div class="mm-it' + (gone ? ' gone' : '') + '"><div class="mm-tap">' + nm(esc(i ? i.name : m.item), sub) +
          '<span class="mm-qt"><span class="' + (m.qty > 0 ? 'pos' : m.qty < 0 ? 'neg' : '') + '"><b>' + (m.qty > 0 ? '+' : '') + f(m.qty) + '</b></span><small>เหลือ ' + f(o.run[m.id]) + '</small></span></div>' +
          (can && lnk ? '<button type="button" class="btn" data-link="' + m.id + '" aria-label="ผูกกับใบสั่ง">🔗</button>' : '') +
          (can ? '<button type="button" class="btn" data-undo="' + m.id + '" aria-label="กลับรายการที่ลงผิด">↶</button>' : '') + '</div>';
      });
    }
    function elog(list, max, text) {
      return byDay(list, max, function (l) {
        var e = C.eqOf(l.equip);
        return '<div class="mm-it"><div class="mm-tap">' + nm(esc(l.equip) + ' <i>' + esc(e ? e.name : '') + '</i>', '<em>' + esc(TS.EQ_KIND[l.kind]) + '</em>' + [text(l), C.hhmm(l.at), 'บันทึกโดย ' + esc(l.by)].filter(Boolean).map(function (x) { return ' · ' + x; }).join('')) +
          '<span class="mm-qt">' + tag(C.EQ_TAG[l.st] || 'mute', TS.EQ_ST[l.st] || l.st) + '</span></div></div>';
      });
    }

    /* ── สรุปเดือน ── weeks = [{lab, days, value, orders, per, miss, first}] ข้อความพร้อมแสดง */
    function cost(weeks) {
      return '<div class="mm-list">' + weeks.map(function (w) {
        return '<div class="mm-it">' + nm(w.lab, w.first ? 'นับครั้งแรก = จุดเริ่ม ยังไม่คิด' : 'ใช้ไป ' + w.value + ' ฿ ÷ ' + w.orders + ' ออเดอร์ · ' + w.days + ' วัน' + (w.miss ? ' · กะเช้าไม่กรอก ' + w.miss + ' วัน (ใช้ค่ากลาง)' : '')) +
          (w.first ? '' : '<span class="mm-qt"><b>' + w.per + '</b><small>฿ / ออเดอร์</small></span>') + '</div>';
      }).join('') + '</div>';
    }
    /** ของที่ขยับเดือนนี้ก่อน (มูลค่าเบิกมากสุดบน) · ที่ไม่ขยับพับไว้ */
    function items(rows) {
      function one(r) {
        var p = ['ยกมา ' + f(r.open), r.in ? 'รับ ' + f(r.in) : '', r.out ? 'เบิก ' + f(r.out) + (r.outValue ? ' (' + TS.money(r.outValue) + ' ฿)' : '') : '', r.ret ? 'คืน ' + f(r.ret) : '', r.adj ? 'ปรับ ' + (r.adj > 0 ? '+' : '') + f(r.adj) : ''];
        return '<div class="mm-it' + (r.item.active ? '' : ' off') + '">' + nm(esc(r.item.name), p.filter(Boolean).join(' · ')) + '<span class="mm-qt"><b>' + f(r.close) + '</b><small>' + esc(r.item.unit) + '</small></span></div>';
      }
      var mv = rows.filter(function (r) { return r.in || r.out || r.ret || r.adj; }), st = rows.filter(function (r) { return mv.indexOf(r) < 0; });
      mv.sort(function (a, b) { return (b.outValue || 0) - (a.outValue || 0); });
      return (mv.length ? '<div class="mm-list">' + mv.map(one).join('') + '</div>' : '<div class="empty">เดือนนี้ยังไม่มีของขยับ</div>') +
        (st.length ? '<details class="mo-still"><summary>ไม่ขยับเดือนนี้ ' + st.length + ' รายการ</summary><div class="mm-list">' + st.map(one).join('') + '</div></details>' : '');
    }

    return { cost: cost, items: items, stock: stock, plan: plan, foot: foot, pos: pos, poSort: poSort, equip: equip, moves: moves, elog: elog, dueTxt: dueTxt };
  }

  G.StorePhone = make;
})(typeof window !== 'undefined' ? window : globalThis);
