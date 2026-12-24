/**
 * @file team-wait.js — ก้อน "รอคุณ" บนสุดของหน้าวันนี้ สำหรับหัวหน้า / หัวหน้ากะ บนมือถือ (index.html headHome)
 *
 * รวมทุกเรื่องที่รอคนนี้กดไว้ที่เดียว แถวละเรื่อง กดจบได้เลย ไม่ต้องไล่เปิดทีละหน้า:
 *   ขอเข้าทีม · วันนี้ไม่มีใครไปเติมน้ำมัน · รอตรวจเติมน้ำมัน · รูปส่งมอบด่วนยังไม่ครบ · ขอแลกของ · ของหมด / ใบสั่งส่งช้า / อุปกรณ์ไม่คืน
 *   ออเดอร์ค้างข้ามวัน · ยังไม่ตอบส่งผิด · ส่งใบเติมน้ำมันให้ HR · งานหัวหน้า
 * ไฟล์นี้คิดอย่างเดียว ไม่อ่านฐาน ไม่บันทึก — หน้าส่งข้อมูลเข้ามา แล้วผูกปุ่มเอง
 *
 *   build(c) → {n, rows, more}
 *     n     จำนวนเรื่องทั้งหมด (= แถวที่เห็น + ที่พับไว้ใน more)
 *     rows  [{k, ic, t, s, tone, href, btn, ok, do, key}]   k = ชนิด · do = 'fuel' | 'give' | 'tick' (กดจบในหน้านี้) · ไม่มี do = ปุ่มพาไป href
 *     more  [{t, href}]                    ชนิดเดียวกันเกิน 2 แถว (งานหัวหน้า 1 แถว) — ที่เหลือเป็นลิงก์ท้ายก้อน
 *   storeOf(D, today) → {out, low, po, eq}  จาก StoreDB.load — ชื่อของที่หมด / ใกล้หมด (ไม่นับที่สั่งแล้วกำลังมา) · ใบสั่งที่เลยกำหนด · อุปกรณ์ที่ยังไม่คืน
 *   flag(r, list) → 'ถึงปั๊ม 08:12 เกินเวลา'
 */
(function (G) {
  'use strict';
  var MAX = 2;
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  function dm(s) { var p = String(s || '').split('-'); return p.length === 3 ? +p[2] + ' ' + MON[+p[1] - 1] : String(s || ''); }
  function n0(v) { return Number(v).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }
  function days(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  /** บรรทัดของใบสั่งที่ควรมาถึงก่อนวันนี้แต่ยังไม่ครบ → {due, left} · ไม่ค้าง = null (กฎเดียวกับ store_po_late) */
  function lateLine(p, x, t) {
    var got = x.got || 0, plan = arr(x.plan);
    if (!plan.length) return x.qty > got && p.due && p.due < t ? { due: p.due, left: x.qty - got } : null;
    var sum = 0, due = '';
    plan.slice().sort(function (a, b) { return a.due < b.due ? -1 : 1; }).forEach(function (r) {
      if (r.due >= t) return;
      sum += r.qty;
      if (!due && sum > got) due = r.due;
    });
    return sum > got ? { due: due, left: sum - got } : null;
  }

  function storeOf(D, t) {
    var name = {}, on = {}, out = [], low = [], po = [];
    arr(D.items).forEach(function (i) { name[i.id] = i.name; });
    arr(D.po).filter(function (p) { return p.status === 'open' || p.status === 'part'; }).forEach(function (p) {
      var late = [], first = '';
      arr(p.lines).forEach(function (x) {
        on[x.item] = (on[x.item] || 0) + Math.max(0, x.qty - (x.got || 0));
        var l = lateLine(p, x, t);
        if (!l) return;
        late.push((name[x.item] || x.item) + ' ' + n0(l.left));
        if (!first || l.due < first) first = l.due;
      });
      if (late.length) po.push({ id: p.id, sup: p.sup || 'ใบสั่ง', days: days(first, t), what: late });
    });
    arr(D.items).forEach(function (i) {
      if (!i.active) return;
      if (i.qty <= 0) out.push(i.name);
      else if (i.min_qty > 0 && i.qty <= i.min_qty && i.qty + (on[i.id] || 0) <= i.min_qty) low.push(i.name);
    });
    var eq = arr(D.equip).filter(function (e) { return e.status === 'use' && e.due && e.due < t; })
      .map(function (e) { return { name: e.name || e.id, holder: e.holder || '', due: e.due }; });
    po.sort(function (a, b) { return b.days - a.days; });
    return { out: out, low: low, po: po, eq: eq };
  }

  /** ทำไมรายการเติมน้ำมันนี้ต้องตรวจ — ป้ายแรกของรายการ พร้อมเวลา · list = TeamFuel.flagList(r) */
  function flag(r, list) {
    var f = arr(list).filter(function (x) { return x.code !== 'edited' && x.code !== 'boss'; })[0];
    if (!f) return r.ret_at ? 'รอตรวจ' : 'ยังไม่ได้กดกลับคลัง';
    if (f.code === 'late_arr') return 'ถึงปั๊ม ' + r.arr_at + ' เกินเวลา';
    if (f.code === 'late_ret') return 'กลับคลัง ' + r.ret_at + ' เกินเวลา';
    return f.t;
  }

  /** "บับเบิ้ล 65 ซม. หมด และอีก 2 อย่าง" */
  function names(list, word) { return list[0] + ' ' + word + (list.length > 1 ? ' และอีก ' + (list.length - 1) + ' อย่าง' : ''); }

  function build(c) {
    c = c || {};
    var rows = [], more = [], n = 0;
    function add(r) { rows.push(r); n++; }
    /** หลายแถวชนิดเดียวกัน — เห็น max แถวแรก (ค่าเริ่มต้น MAX) ที่เหลือนับไว้ท้ายก้อน */
    function many(list, row, text, href, max) {
      max = max || MAX;
      list.slice(0, max).forEach(function (x) { add(row(x)); });
      var rest = list.length - max;
      if (rest > 0) { n += rest; more.push({ t: text + 'อีก ' + rest, href: href }); }
    }

    var rq = arr(c.requests), F = c.fuel, S = c.store, t = c.t;
    if (rq.length) add({ k: 'join', ic: 'ic-team', t: rq.length === 1 && rq[0].name ? rq[0].name + ' ขอเข้าทีม' : 'มีคนขอเข้าทีม ' + rq.length + ' คน', s: 'อนุมัติแล้วถึงเข้าใช้แอปได้', href: '#team', btn: 'ดู' });

    if (F && F.nobody) add({ k: 'fuel0', ic: 'ic-fuel', tone: 'bad', t: 'วันนี้ไม่มีใครไปเติมน้ำมัน', s: 'คนในรายชื่อหยุดหรือลา — จัดคนแทน', href: 'fuel/', btn: 'จัดคน' });
    else if (F && F.quiet) add({ k: 'fuel0', ic: 'ic-fuel', tone: 'warn', t: 'เลย ' + F.quiet + ' ยังไม่มีใครกดเติมน้ำมัน', s: F.goes ? 'ตามตารางกะ: ' + F.goes : 'ไม่มีชื่อในตารางกะ', href: 'fuel/', btn: 'ดู' });
    many(arr(F && F.wait), function (r) {
      var why = [r.arr_why, r.ret_why].filter(Boolean).join(' · ');
      return { k: 'fuel', ic: 'ic-fuel', t: r.nick + ' ' + r.why, s: dm(r.day) + (why ? ' · เหตุผล: ' + why : ' · ไม่ได้ใส่เหตุผล'), href: 'fuel/', btn: '✓ ตรวจ', ok: true, do: 'fuel', key: r.day + '|' + r.emp };
    }, 'รอตรวจเติมน้ำมัน', 'fuel/');

    // 🚚 ส่งมอบด่วนที่รูปยังไม่ขึ้น — รูปอยู่ในมือถือคนบันทึกเท่านั้น · mine = ค้างในเครื่องนี้ (เปิดหน้าแล้วส่งเอง)
    //    wait = ของเครื่องอื่น [{nick, day}] เก่าก่อน (บนฐาน ไม่นับที่อยู่ในเครื่องนี้) — ตามให้เจ้าของเครื่องเปิดหน้า
    var PK = c.pick, pw = arr(PK && PK.wait);
    if (PK && PK.mine) add({ k: 'pickme', ic: 'ic-pickup', tone: 'warn', t: 'ส่งรูปส่งมอบด่วน ' + PK.mine + ' คัน', s: 'รูปยังอยู่ในมือถือนี้ · เปิดแล้วแอปส่งเอง', href: 'pickup/', btn: 'ส่ง' });
    if (pw.length) {
      var who = [];
      pw.forEach(function (r) { if (r.nick && who.indexOf(r.nick) < 0) who.push(r.nick); });
      add({ k: 'pick', ic: 'ic-pickup', tone: 'warn', t: 'รูปส่งมอบด่วนยังไม่ครบ ' + pw.length + ' คัน',
        s: (who.length ? who.slice(0, 3).join(' · ') + (who.length > 3 ? ' +' + (who.length - 3) : '') + ' · ' : '') + 'เก่าสุด ' + dm(pw[0].day) + ' · ให้เจ้าของมือถือเปิดหน้าส่งมอบด่วน',
        href: 'pickup/#wait', btn: 'ดู' });
    }

    many(arr(c.reqs), function (q) {
      var low = typeof q.have === 'number' && q.have < q.cost, can = typeof q.have === 'number' && !low;
      return { k: 'give', ic: q.ic || 'tab-gift', t: q.nick + ' ขอแลก' + q.name, s: low ? 'แต้มไม่พอ — มี ' + n0(q.have) + ' ใช้ ' + n0(q.cost) : 'ใช้ ' + n0(q.cost) + ' แต้ม' + (can ? ' · มี ' + n0(q.have) : ''),
        href: 'skill/#reward', btn: can ? 'ให้แล้ว' : 'ดู', ok: can, do: can ? 'give' : '', key: String(q.id) };
    }, 'คำขอแลกของ', 'skill/#reward');

    if (S) {
      var out = arr(S.out), low = arr(S.low), no = out.length || S.nOut || 0, nl = S.out || S.low ? low.length : S.nLow || 0;
      if (no || nl) add({ k: 'order', ic: S.ic || 'st-reorder', tone: no ? 'bad' : 'warn',
        t: out.length ? names(out, 'หมด') : low.length ? names(low, 'ใกล้หมด') : no ? 'ของหมด ' + no + ' อย่าง' : 'ของใกล้หมด ' + nl + ' อย่าง',
        s: no && nl ? 'ใกล้หมดอีก ' + nl + ' อย่าง' : no ? 'ยังไม่มีของใกล้หมดเพิ่ม' : 'ต่ำกว่าจุดสั่งแล้ว', href: 'store/#order', btn: c.head ? 'สั่งของ' : 'ดู' });
      if (arr(S.po).length) many(S.po, function (p) {
        return { k: 'po', ic: 'st-delivery', tone: 'warn', t: p.sup + ' ส่งช้า ' + p.days + ' วัน', s: p.what.join(' · '), href: 'store/#order/recv', btn: 'รับของ' };
      }, 'ใบสั่งส่งช้า', 'store/#order/recv');
      else if (S.nPo) add({ k: 'po', ic: 'st-delivery', tone: 'warn', t: 'ใบสั่งเลยกำหนดส่ง ' + S.nPo + ' ใบ', s: 'ของยังมาไม่ครบ', href: 'store/#order/recv', btn: 'รับของ' });
      var eq = arr(S.eq), ne = eq.length || S.nEq || 0;
      if (ne) add({ k: 'eq', ic: 'tab-tools', tone: 'warn', t: eq.length === 1 ? eq[0].name + ' ยังไม่คืน' : 'อุปกรณ์เลยกำหนดคืน ' + ne + ' ชิ้น',
        s: eq.length === 1 ? (eq[0].holder ? eq[0].holder + 'ยืม · ' : '') + 'ครบกำหนด ' + dm(eq[0].due) : eq.length ? eq.slice(0, 3).map(function (e) { return e.name; }).join(' · ') : 'ตามคนยืมให้คืน', href: 'store/#eq', btn: 'ดู' });
    }

    if (t && t.open && t.open.old) add({ k: 'open', ic: 'ic-shiftlog', tone: 'warn', t: 'ออเดอร์ค้างข้ามวัน ' + t.open.old, s: 'เก่าสุด ' + dm(t.open.oldest), href: 'shiftlog/', btn: 'ดู' });
    if (t && t.err && t.err.unanswered) add({ k: 'err', ic: 'tab-target', t: 'ยังไม่ตอบส่งผิด ' + t.err.unanswered + ' กะ', s: 'จับได้ว่าหยิบผิด / แพ็คผิดไหม', href: 'shiftlog/#err', btn: 'ตอบ' });
    if (F && F.hr) add({ k: 'hr', ic: 'tab-print', t: 'ส่งใบเติมน้ำมันให้ HR ใน ' + F.hr, s: 'ส่งแล้วไม่ต้องทำอะไร แถวนี้หายเองเมื่อเลยกำหนด', href: 'fuel/#doc', btn: 'พิมพ์' });

    many(arr(c.tasks), function (o) {
      return { k: 'task', ic: o.ic || 'btn-pin', tone: o.state === 'late' ? 'bad' : '', t: o.name, s: o.po ? o.when + ' · 🛒 ' + o.po : 'งานหัวหน้า · ' + o.when, href: '#tasks', do: 'tick', key: o.key };
    }, 'งานหัวหน้า', '#tasks', 1);        // ติ๊กแล้วงานถัดไปขึ้นมาแทน — กะวันนี้จะได้ไม่ถูกดันลงไปไกล
    return { n: n, rows: rows, more: more };
  }

  G.TeamWait = { MAX: MAX, build: build, storeOf: storeOf, flag: flag, dm: dm };
})(typeof window !== 'undefined' ? window : globalThis);
