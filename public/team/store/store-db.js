/**
 * @file store-db.js — ที่เก็บข้อมูลของคลังของใช้ทีม (วัสดุสิ้นเปลือง + อุปกรณ์)
 *
 * ของจริง = ฟังก์ชัน store_* ใน supabase/team.sql เรียกผ่าน TeamDB.rpc
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกันทุกข้อ เก็บในเครื่องนี้ (wms:team:demo:store)
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกันทุกขั้น (src/data/team-store-db.test.js)
 *
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความภาษาไทยพร้อมแสดง
 *   load(from, to) → {today, from, to, role, name, items, open:{id: ยอดก่อน from}, moves, po, equip, elog}
 *   summary() → {items, out, low, eq, eq_ok, late, fix, po, po_late}
 *   saveItems([{id?, name, unit, cat, size, place, barcode, min_qty, price, lead_days, per100, per0, sort, note, active, qty?}]) → {items, moves}   หัวหน้า
 *     per100 = ใช้ต่อ 100 ออเดอร์ (null / "" = ให้แอปคิด · 0 = ไม่เกี่ยวกับออเดอร์)
 *     per0 = ใช้/วัน ตั้งต้น (null / "" / 0 = ไม่มี) · เลขเปลี่ยน = per0_day เป็นวันนี้
 *   post(kind 'in'|'out'|'ret'|'count'|'cut', day, [{item, qty, note?, price?}], who, doc, note) → {batch, moves, items:[{id, qty}]}
 *     cut = นับตัดเบิก: ทุกบรรทัดเป็นแถว cnt = ยอดที่นับ · ขาด → out · เกิน → adj · ตรง → adj 0 (หลักรอบนับ) · ต้องมีชื่อคนนับ
 *   undo(moveId, note) → {batch, moves, items}                                                                 หัวหน้า
 *   savePO({id?, no?, sup, day, due, note, lines:[{item, qty, price?, plan?:[{due, qty}]}]}) → po                หัวหน้า · plan = แบ่งส่งเป็นงวด
 *                                     short?:[{due, qty}] = ที่ขาดย้ายไปงวดหน้า (ไม่ส่งมาตอนแก้ = เก็บของเดิม)
 *   receivePO(id, day, [{item, qty, note?}], doc, note) → {batch, moves, items, po}       พนักงานรับได้ด้วย
 *   linkPO(moveId, poId) → {moves, items, po}   🔗 ผูกรับเข้าเดิม (ไม่ได้ผูกใบ) กับใบสั่ง · สต๊อกไม่เปลี่ยน ตัดค้างรับ  หัวหน้า
 *   cancelPO(id, note) → po                                                                                      หัวหน้า
 *   saveEquip([{id?, type, name, model, serial, place, price, bought, note}]) → {equip}                          หัวหน้า
 *   eqAct(id, kind 'borrow'|'return'|'repair'|'fix'|'check'|'status', p) → equip   (status = หัวหน้า)
 *   eqCheck(day, [{id, ok, note}]) → {equip}
 *   exportRows() → [{k, v, rev, at, by}] ก้อนของคลังในไฟล์สำรอง · restore(rows) → {items, po, equip, moves, elog}   หัวหน้า
 *   onChange(fn) → หยุดฟัง (มีคนบันทึก — เครื่องนี้หรือเครื่องอื่น)
 *
 * โหลดเป็น classic script เปิดเป็น window.StoreDB
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:store';
  var TABLES = ['store_items', 'store_moves', 'store_po', 'store_equip', 'store_elog'];
  var ST = { ok: 'พร้อมใช้', use: 'ยืมอยู่', wait: 'รอซ่อม', fix: 'ส่งซ่อม', bad: 'เสีย', lost: 'หาย', off: 'ปลดระวาง' };

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function now() { return new Date().toISOString(); }
  /** วันนี้ตามเวลาไทย 'YYYY-MM-DD' — แบบเดียวกับ store_today() */
  function today() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  function addDays(s, n) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /** ปัดสองตำแหน่งแบบ round(numeric, 2) */
  function r2(x) {
    var s = String(x);
    if (/e/i.test(s)) return Math.round(x * 100) / 100;
    var v = Number(Math.round(Number(s + 'e2')) + 'e-2');
    return v === 0 ? 0 : v;
  }
  function num(v) { return typeof v === 'number' && isFinite(v) ? r2(v) : null; }           // store_num
  function cut(s, n) { return Array.from(s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')).slice(0, n).join(''); }
  function txt(v, n) { return typeof v === 'string' ? cut(v, n) : ''; }                       // store_txt
  function str(v, n) { return cut(v == null ? '' : String(v), n); }                          // store_str
  function jtext(v) { return v == null ? null : typeof v === 'string' ? v : JSON.stringify(v); }   // p ->> 'x'
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function fmt(x) { return String(r2(x)); }                                                  // trim_scale
  function low(s) { return String(s).toLowerCase(); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function nextId(list) { return list.reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /** store_po_late: บรรทัดแบ่งงวด = ของที่ควรมาก่อนวันนี้ยังมาไม่ครบ · บรรทัดไม่แบ่ง = ยังค้างและเลยกำหนดของเข้า */
  function poLate(p, t) {
    return (p.status === 'open' || p.status === 'part') && p.lines.some(function (x) {
      if (Array.isArray(x.plan) && x.plan.length) return x.plan.reduce(function (a, r) { return r.due < t ? a + r.qty : a; }, 0) > x.got;
      return x.qty > x.got && p.due != null && p.due < t;
    });
  }
  /** store_date: 'YYYY-MM-DD' (ปี 20xx) · ว่าง = null · ผิดรูป = แจ้ง */
  function date(s) {
    if (s == null || s === '') return null;
    var ok = /^20\d\d-\d\d-\d\d$/.test(s), d = ok ? new Date(s + 'T00:00:00Z') : null;
    if (!ok || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw fail('วันที่ไม่ถูกต้อง: ' + s);
    return s;
  }
  /** store_day: ว่าง = วันนี้ · ล่วงหน้าไม่ได้ · ย้อนหลังไม่เกิน 62 วัน */
  function day(s) {
    var d = date(s), t = today();
    if (d == null) return t;
    if (d > t) throw fail('ลงวันที่ล่วงหน้าไม่ได้');
    if (d < addDays(t, -62)) throw fail('ลงย้อนหลังได้ไม่เกิน 62 วัน');
    return d;
  }
  function lines(v, max, empty) {
    if (!Array.isArray(v) || !v.length) throw fail(empty || 'ไม่มีรายการ');
    if (v.length > max) throw fail('ส่งทีละไม่เกิน ' + max + ' รายการ');
    return v;
  }
  function po2(p) {                                 // store_po_fix
    if (p.status === 'cancel') return p;
    var all = p.lines.length, full = p.lines.filter(function (x) { return x.got >= x.qty; }).length,
      got = p.lines.filter(function (x) { return x.got > 0; }).length;
    p.status = full === all ? 'done' : got > 0 ? 'part' : 'open';
    p.closed = full === all ? (p.closed || now()) : null;
    return p;
  }
  function moveOut(m) { var o = clone(m); delete o.uid; return o; }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ store_* ใน supabase/team.sql ══ */
  function mem(team, store, key) {
    key = key || KEY;
    var S = load(), subs = [];
    function blank() { return { items: [], moves: [], po: [], equip: [], elog: [] }; }
    function load() {
      try { var s = JSON.parse((store && store.getItem(key)) || 'null'); if (s && Array.isArray(s.items)) return s; } catch (e) {}
      return blank();
    }
    function keep() { try { if (store) store.setItem(key, JSON.stringify(S)); } catch (e) {} }
    function commit(D) { S = D; keep(); subs.slice().forEach(function (fn) { try { fn('store'); } catch (e) {} }); }
    async function member() { try { var m = (await team.me()).member; return m && m.active ? m : null; } catch (e) { return null; } }
    /** store_who */
    async function who(head) {
      var m = await member();
      if (!m || (m.role !== 'head' && m.role !== 'lead')) throw fail('ไม่มีสิทธิ์บันทึก');
      if (head && m.role !== 'head') throw fail('เฉพาะหัวหน้า');
      return m.name || (m.role === 'head' ? 'หัวหน้า' : 'หัวหน้ากะ');
    }
    /** เบิก / คืน / รับเข้า — พนักงานทำได้ด้วย (= store_who_mv) · {who, staff} */
    async function whoMv() {
      var m = await member();
      if (!m || (m.role !== 'head' && m.role !== 'lead' && m.role !== 'staff')) throw fail('ไม่มีสิทธิ์บันทึก');
      return { who: m.name || (m.role === 'head' ? 'หัวหน้า' : m.role === 'lead' ? 'หัวหน้ากะ' : 'พนักงาน'), staff: m.role === 'staff' };
    }
    function newMove(D, o, by) {
      var m = { id: nextId(D.moves), day: o.day, at: now(), item: o.item, kind: o.kind, qty: o.qty, who: o.who || '', doc: o.doc || '',
        note: o.note || '', po: o.po == null ? null : o.po, undo: o.undo == null ? null : o.undo, batch: 0, by: by, cnt: o.cnt == null ? null : o.cnt };
      m.batch = o.batch == null ? m.id : o.batch;
      D.moves.push(m);
      return m;
    }
    function newLog(D, o, by) {
      var l = { id: nextId(D.elog), equip: o.equip, kind: o.kind, day: o.day, at: now(), st: o.st, who: o.who || '', note: o.note || '',
        info: o.info || {}, by: by };
      D.elog.push(l);
      return l;
    }

    /** store_eq_do */
    function eqDo(D, by, id, kind, p, d) {
      var e = byId(D.equip, str(id, 20).toUpperCase());
      if (!e) throw fail('ไม่พบอุปกรณ์ ' + (id == null ? '' : String(id)));
      if (!isObj(p)) p = {};
      var vw = txt(p.who, 60), vn = txt(p.note, 120), st, info = {}, s;
      if (e.status === 'off' && kind !== 'status') throw fail(e.id + ' ปลดระวางแล้ว');
      if (kind === 'borrow') {
        if (e.status !== 'ok') throw fail(e.id + ' ไม่ว่าง (' + ST[e.status] + ')');
        if (!vw) throw fail('ใส่ชื่อคนยืม');
        var due = date(jtext(p.due));
        if (due != null && due < d) throw fail('วันคืนต้องไม่ก่อนวันยืม');
        st = 'use'; info = { due: due };
        e.status = st; e.holder = vw; e.due = due; e.out_day = d;
      } else if (kind === 'return') {
        if (e.status !== 'use') throw fail(e.id + ' ไม่ได้ถูกยืมอยู่');
        var c = txt(p.cond, 10) || 'ok';
        if (['ok', 'bad', 'lost'].indexOf(c) < 0) throw fail('สภาพตอนคืนไม่ถูกต้อง');
        if (c !== 'ok' && !vn) throw fail('บอกอาการเสีย / ที่หายด้วย');
        st = c === 'ok' ? 'ok' : c === 'bad' ? 'wait' : 'lost';
        info = { cond: c, late: e.due != null && d > e.due };
        if (!vw) vw = e.holder;
        e.status = st; e.holder = ''; e.due = null; e.out_day = null;
      } else if (kind === 'repair') {
        if (e.status !== 'ok' && e.status !== 'bad') throw fail(e.id + ' แจ้งซ่อมไม่ได้ (' + ST[e.status] + ')');
        if (!vn) throw fail('บอกอาการเสียด้วย');
        st = 'wait'; e.status = st;
      } else if (kind === 'fix') {
        s = txt(p.step, 10);
        if (['send', 'done', 'cannot'].indexOf(s) < 0) throw fail('ขั้นซ่อมไม่ถูกต้อง');
        if (s === 'send' && e.status !== 'wait') throw fail(e.id + ' ไม่ได้รอซ่อม');
        if (s !== 'send' && e.status !== 'wait' && e.status !== 'fix') throw fail(e.id + ' ไม่ได้อยู่ระหว่างซ่อม');
        var cost = has(p, 'cost') ? num(p.cost) : 0;
        if (cost == null || cost < 0 || cost > 1e9) throw fail('ค่าซ่อมไม่ถูกต้อง');
        st = s === 'send' ? 'fix' : s === 'done' ? 'ok' : 'bad';
        info = { step: s };
        if (s === 'send') info.shop = txt(p.shop, 60);
        if (cost > 0) info.cost = cost;
        e.status = st;
      } else if (kind === 'check') {
        if (e.status === 'lost') throw fail(e.id + ' หายอยู่ — เจอแล้วให้หัวหน้าเปลี่ยนสถานะก่อน');
        if (typeof p.ok !== 'boolean') throw fail('เลือก ผ่าน / ไม่ผ่าน ของ ' + e.id);
        if (!p.ok && !vn) throw fail('บอกว่า ' + e.id + ' ไม่ผ่านเพราะอะไร');
        st = !p.ok && e.status === 'ok' ? 'wait' : e.status;
        info = { ok: p.ok };
        e.status = st; e.checked = d; e.check_ok = p.ok;
      } else if (kind === 'status') {
        s = txt(p.status, 10);
        if (['ok', 'wait', 'bad', 'lost', 'off'].indexOf(s) < 0) throw fail('สถานะไม่ถูกต้อง');
        if (!vn) throw fail('บอกเหตุผลที่เปลี่ยนสถานะ');
        st = s; info = { from: e.status };
        e.status = st; e.holder = ''; e.due = null; e.out_day = null;
      } else throw fail('ไม่รู้จักรายการนี้');
      e.at = now(); e.by = by;
      newLog(D, { equip: e.id, kind: kind, day: d, st: st, who: vw, note: vn, info: info }, by);
      return e;
    }

    var api = {
      mode: 'demo',
      load: async function (from, to) {
        var m = await member();
        if (!m) throw fail('ยังไม่ได้อยู่ในทีม');
        var f = date(jtext(from)) || addDays(today(), -90), t = date(jtext(to)) || today();
        if (f > t) throw fail('ช่วงวันไม่ถูกต้อง');
        if ((Date.parse(t) - Date.parse(f)) / 864e5 > 400) throw fail('ดูได้ครั้งละไม่เกิน 400 วัน');
        var open = {};
        S.items.forEach(function (i) {
          open[i.id] = r2(S.moves.reduce(function (a, x) { return x.item === i.id && x.day >= f ? r2(a + x.qty) : a; }, 0) * -1 + i.qty);
        });
        return clone({
          today: today(), from: f, to: t, role: m.role, name: m.name,
          items: S.items.slice().sort(function (a, b) { return a.sort - b.sort || cmp(a.id, b.id); }),
          open: open,
          moves: S.moves.filter(function (x) { return x.day >= f && x.day <= t; }).sort(function (a, b) { return cmp(a.day, b.day) || a.id - b.id; }).map(moveOut),
          po: S.po.filter(function (p) { return p.status === 'open' || p.status === 'part' || p.day >= f; }).sort(function (a, b) { return a.id - b.id; }),
          equip: S.equip.slice().sort(function (a, b) { return cmp(a.id, b.id); }),
          elog: S.elog.filter(function (x) { return x.day >= f && x.day <= t; }).sort(function (a, b) { return a.id - b.id; }).map(moveOut),
        });
      },
      summary: async function () {
        if (!(await member())) throw fail('ยังไม่ได้อยู่ในทีม');
        var t = today(), a = S.items.filter(function (i) { return i.active; }), e = S.equip, open = S.po.filter(function (p) { return p.status === 'open' || p.status === 'part'; });
        return {
          items: a.length, out: a.filter(function (i) { return i.qty === 0; }).length,
          low: a.filter(function (i) { return i.qty > 0 && i.qty <= i.min_qty; }).length,
          eq: e.filter(function (x) { return x.status !== 'off'; }).length, eq_ok: e.filter(function (x) { return x.status === 'ok'; }).length,
          late: e.filter(function (x) { return x.status === 'use' && x.due != null && x.due < t; }).length,
          fix: e.filter(function (x) { return x.status === 'wait' || x.status === 'fix'; }).length,
          po: open.length, po_late: open.filter(function (p) { return poLate(p, t); }).length,
        };
      },
      saveItems: async function (rows) {
        var by = await who(true);
        rows = clone(rows);
        lines(rows, 500);
        var D = clone(S), outI = [], outM = [], bat = null, t = today();
        rows.forEach(function (it) {
          if (!isObj(it)) throw fail('ข้อมูลไม่ถูกต้อง');
          var id = txt(it.id, 20), cur = null;
          if (id) { cur = byId(D.items, id); if (!cur) throw fail('ไม่พบของรหัส ' + id); }
          var hit = !!cur;
          var name = has(it, 'name') ? txt(it.name, 80) : hit ? cur.name : '';
          if (!name) throw fail('ใส่ชื่อของ');
          var mn = has(it, 'min_qty') ? num(it.min_qty) : hit ? cur.min_qty : 0,
            pr = has(it, 'price') ? num(it.price) : hit ? cur.price : 0,
            ld = has(it, 'lead_days') ? num(it.lead_days) : hit ? cur.lead_days : 7,
            so = has(it, 'sort') ? num(it.sort) : hit ? cur.sort : 0;
          if (mn == null || mn < 0 || mn > 1e9 || pr == null || pr < 0 || pr > 1e9 ||
              ld == null || ld !== Math.trunc(ld) || ld < 0 || ld > 365 || so == null || so !== Math.trunc(so) || so < 0 || so > 99999) {
            throw fail('ตัวเลขไม่ถูกต้อง: ' + name);
          }
          var p100;
          if (has(it, 'per100') && it.per100 !== null && it.per100 !== '') {
            p100 = num(it.per100);
            if (p100 == null || p100 < 0 || p100 > 100000) throw fail('ใช้ต่อ 100 ออเดอร์ไม่ถูกต้อง: ' + name);
          } else p100 = has(it, 'per100') ? null : hit && cur.per100 != null ? cur.per100 : null;
          var p0;
          if (has(it, 'per0') && it.per0 !== null && it.per0 !== '') {
            p0 = num(it.per0);
            if (p0 == null || p0 < 0 || p0 > 100000) throw fail('ใช้/วัน ตั้งต้นไม่ถูกต้อง: ' + name);
            if (p0 === 0) p0 = null;
          } else p0 = has(it, 'per0') ? null : hit && cur.per0 != null ? cur.per0 : null;
          var p0d = p0 == null ? null : hit && cur.per0 === p0 && cur.per0_day ? cur.per0_day : t;
          if (!hit && !has(it, 'sort')) so = D.items.reduce(function (m, x) { return Math.max(m, x.sort); }, -1) + 1;
          var act = typeof it.active === 'boolean' ? it.active : hit ? cur.active : true;
          if (hit && cur.active && !act && cur.qty !== 0) throw fail(name + ' ยังมีของ ' + fmt(cur.qty) + ' ' + cur.unit + ' — เบิกออกหรือนับให้เหลือ 0 ก่อนเลิกใช้');
          if (act && D.items.some(function (x) { return x.active && low(x.name) === low(name) && x.id !== id; })) throw fail('ชื่อ "' + name + '" มีอยู่แล้ว');
          var bar = has(it, 'barcode') ? txt(it.barcode, 60) : hit ? cur.barcode : '';
          if (act && bar && D.items.some(function (x) { return x.active && x.barcode === bar && x.id !== id; })) throw fail('บาร์โค้ด ' + bar + ' ซ้ำกับของอื่น');
          var q = 0;
          if (!hit && has(it, 'qty')) {
            q = num(it.qty);
            if (q == null || q < 0 || q > 1e9) throw fail('ยอดตั้งต้นของ ' + name + ' ไม่ถูกต้อง');
          }
          if (hit) {
            cur.name = name;
            if (has(it, 'unit')) cur.unit = txt(it.unit, 20) || 'ชิ้น';
            ['cat', 'size', 'place'].forEach(function (f) { if (has(it, f)) cur[f] = txt(it[f], 40); });
            cur.barcode = bar; cur.min_qty = mn; cur.price = pr; cur.lead_days = ld; cur.sort = so; cur.per100 = p100; cur.per0 = p0; cur.per0_day = p0d;
            if (has(it, 'note')) cur.note = txt(it.note, 120);
            cur.active = act; cur.at = now(); cur.by = by;
          } else {
            var n = D.items.reduce(function (m, x) { return Math.max(m, parseInt(x.id.slice(1), 10)); }, 0) + 1;
            id = 'S' + (n < 10000 ? String(n).padStart(4, '0') : String(n));
            cur = { id: id, name: name, unit: txt(it.unit, 20) || 'ชิ้น', cat: txt(it.cat, 40), size: txt(it.size, 40), place: txt(it.place, 40),
              barcode: bar, min_qty: mn, price: pr, lead_days: ld, sort: so, note: txt(it.note, 120), active: act, qty: q, at: now(), by: by, per100: p100, per0: p0, per0_day: p0d };
            D.items.push(cur);
            if (q > 0) {
              var mv = newMove(D, { day: t, item: id, kind: 'adj', qty: q, note: 'ยอดตั้งต้น', batch: bat }, by);
              if (bat == null) bat = mv.id;
              outM.push(moveOut(mv));
            }
          }
          outI.push(clone(cur));
        });
        commit(D);
        return { items: outI, moves: outM };
      },
      post: async function (kind, d0, ls, w, doc, note) {
        var mvk = kind === 'in' || kind === 'out' || kind === 'ret', W = mvk ? await whoMv() : { who: await who(false), staff: false }, by = W.who;
        ls = clone(ls);
        if (['in', 'out', 'ret', 'count', 'cut'].indexOf(kind) < 0) throw fail('ไม่รู้จักรายการนี้');
        var d = day(d0 == null ? null : String(d0)), vw = W.staff && kind !== 'in' ? by : str(w, 60), vd = str(doc, 40), vn = str(note, 120);   // พนักงานเบิก / คืน ในชื่อตัวเอง
        lines(ls, 100);
        if (kind === 'out' && !vw) throw fail('ใส่ชื่อคนเบิก');
        if (kind === 'ret' && !vw) throw fail('ใส่ชื่อคนคืน');
        if (kind === 'cut' && !vw) throw fail('ใส่ชื่อคนนับ');
        var D = clone(S), seen = {}, cnt = kind === 'count' || kind === 'cut';
        ls.forEach(function (l) {
          if (!isObj(l)) throw fail('ข้อมูลไม่ถูกต้อง');
          var id = txt(l.item, 20), i = byId(D.items, id);
          if (!i) throw fail('ไม่พบของรหัส ' + id);
          if (!i.active) throw fail(i.name + ' เลิกใช้แล้ว');
          if (seen[id]) throw fail(i.name + ' ซ้ำในใบเดียวกัน');
          seen[id] = 1;
          var q = num(l.qty);
          if (q == null || q > 1e9 || (cnt && q < 0) || (!cnt && q <= 0)) throw fail('จำนวนของ ' + i.name + ' ไม่ถูกต้อง');
          if (kind === 'out' && q > i.qty) throw fail('ของไม่พอ: ' + i.name + ' เหลือ ' + fmt(i.qty) + ' ' + i.unit);
        });
        var bat = null, outM = [], outI = [];
        ls.forEach(function (l) {
          var i = byId(D.items, txt(l.item, 20)), q = num(l.qty);
          var dq = kind === 'out' ? -q : cnt ? r2(q - i.qty) : q;
          if (dq === 0 && kind !== 'cut') return;
          var k2 = kind === 'count' ? 'adj' : kind === 'cut' ? (dq < 0 ? 'out' : 'adj') : kind;
          var mv = newMove(D, { day: d, item: i.id, kind: k2, qty: dq, who: vw, doc: vd, note: txt(l.note, 120) || vn, batch: bat, cnt: kind === 'cut' ? q : null }, by);
          if (bat == null) bat = mv.id;
          var pr = kind === 'in' ? num(l.price) : null;
          i.qty = r2(i.qty + dq);
          if (pr != null && pr > 0 && pr <= 1e9) i.price = pr;
          outM.push(moveOut(mv)); outI.push({ id: i.id, qty: i.qty });
        });
        commit(D);
        return { batch: bat, moves: outM, items: outI };
      },
      undo: async function (id, note) {
        var by = await who(true), D = clone(S);
        var m = byId(D.moves, Number(id));
        if (!m) throw fail('ไม่พบรายการนี้');
        if (m.kind === 'undo') throw fail('รายการนี้เป็นการกลับรายการอยู่แล้ว');
        if (D.moves.some(function (x) { return x.undo === m.id; })) throw fail('รายการนี้กลับรายการไปแล้ว');
        var i = byId(D.items, m.item);
        if (r2(i.qty - m.qty) < 0) throw fail('กลับรายการไม่ได้ — ' + i.name + ' จะติดลบ (เหลือ ' + fmt(i.qty) + ' ' + i.unit + ')');
        var mv = newMove(D, { day: m.day, item: m.item, kind: 'undo', qty: r2(-m.qty), who: m.who, doc: m.doc, note: str(note, 120), po: m.po, undo: m.id, cnt: m.cnt }, by);
        i.qty = r2(i.qty - m.qty);
        if (m.po != null) {
          var p = byId(D.po, m.po);
          p.lines.forEach(function (x) { if (x.item === m.item) x.got = r2(x.got - m.qty); });
          po2(p);
        }
        commit(D);
        return { batch: mv.id, moves: [moveOut(mv)], items: [{ id: i.id, qty: i.qty }] };
      },
      savePO: async function (p) {
        var by = await who(true);
        p = clone(p);
        if (!isObj(p)) throw fail('ข้อมูลไม่ถูกต้อง');
        var D = clone(S), cur = null;
        if (typeof p.id === 'number') {
          cur = byId(D.po, p.id);
          if (!cur) throw fail('ไม่พบใบสั่งซื้อนี้');
          if (cur.status === 'done' || cur.status === 'cancel') throw fail('ใบนี้ปิดแล้ว แก้ไม่ได้');
        }
        var hit = !!cur;
        var vday = (has(p, 'day') ? date(jtext(p.day)) : hit ? cur.day : null) || today();
        var vdue = has(p, 'due') ? date(jtext(p.due)) : hit ? cur.due : null;
        if (vdue != null && vdue < vday) throw fail('วันของเข้าต้องไม่ก่อนวันสั่ง');
        var vno = has(p, 'no') ? txt(p.no, 40) : hit ? cur.no : '';
        if (!Array.isArray(p.lines) || !p.lines.length) throw fail('ใส่ของที่จะสั่งอย่างน้อย 1 รายการ');
        if (p.lines.length > 100) throw fail('ใบเดียวสั่งได้ไม่เกิน 100 รายการ');
        var seen = {}, vl = [], last = null;
        p.lines.forEach(function (l) {
          if (!isObj(l)) throw fail('ข้อมูลไม่ถูกต้อง');
          var id = txt(l.item, 20), i = byId(D.items, id);
          if (!i) throw fail('ไม่พบของรหัส ' + id);
          if (!i.active) throw fail(i.name + ' เลิกใช้แล้ว');
          if (seen[id]) throw fail(i.name + ' ซ้ำในใบเดียวกัน');
          seen[id] = 1;
          var q = num(l.qty);
          if (q == null || q <= 0 || q > 1e9) throw fail('จำนวนของ ' + i.name + ' ไม่ถูกต้อง');
          var pr = has(l, 'price') ? num(l.price) : i.price;
          if (pr == null || pr < 0 || pr > 1e9) throw fail('ราคาของ ' + i.name + ' ไม่ถูกต้อง');
          var g = 0, o = hit ? cur.lines.filter(function (x) { return x.item === id; })[0] : null;
          if (o) g = o.got;
          if (q < g) throw fail(i.name + ' รับแล้ว ' + fmt(g) + ' ' + i.unit + ' สั่งน้อยกว่านี้ไม่ได้');
          var line = { item: id, qty: q, price: pr, got: g };
          if (Array.isArray(l.plan) && l.plan.length) {   // แบ่งส่งเป็นงวด — กฎเดียวกับ store_po_save
            if (l.plan.length > 12) throw fail(i.name + ' แบ่งส่งได้ไม่เกิน 12 งวด');
            var sum = 0, ds = {}, pl = [];
            l.plan.forEach(function (r) {
              if (!isObj(r)) throw fail('ข้อมูลไม่ถูกต้อง');
              var rd = date(jtext(r.due));
              if (rd == null) throw fail('งวดส่งของ ' + i.name + ' ใส่วันที่ด้วย');
              if (rd < vday) throw fail('งวดส่งของ ' + i.name + ' ต้องไม่ก่อนวันสั่ง');
              if (ds[rd]) throw fail(i.name + ' มีงวดส่งวันเดียวกันซ้ำ');
              ds[rd] = 1;
              var rq = num(r.qty);
              if (rq == null || rq <= 0 || rq > 1e9) throw fail('จำนวนงวดส่งของ ' + i.name + ' ไม่ถูกต้อง');
              sum = r2(sum + rq);
              pl.push({ due: rd, qty: rq });
            });
            if (sum !== q) throw fail('งวดส่งของ ' + i.name + ' รวม ' + fmt(sum) + ' ไม่เท่าจำนวนสั่ง ' + fmt(q));
            line.plan = pl.sort(function (a, b) { return cmp(a.due, b.due); });
            pl.forEach(function (r) { if (!last || r.due > last) last = r.due; });
          }
          if (has(l, 'short')) {   // ที่ขาดซึ่งย้ายไปงวดหน้าแล้ว (คะแนนร้าน) — ไม่ส่งมา = เก็บของเดิม
            if (!Array.isArray(l.short) || l.short.length > 24) throw fail('ข้อมูลไม่ถูกต้อง');
            var shs = l.short.map(function (r) {
              var sd = isObj(r) ? date(jtext(r.due)) : null, sq = isObj(r) ? num(r.qty) : null;
              if (sd == null || sq == null || sq <= 0 || sq > 1e9) throw fail('ข้อมูลไม่ถูกต้อง');
              return { due: sd, qty: sq };
            });
            if (shs.length) line.short = shs;
          } else if (o && o.short) line.short = clone(o.short);
          vl.push(line);
        });
        if (last) vdue = last;   // แบ่งงวด → ของเข้าครบ = งวดสุดท้าย
        if (hit) {
          var old = cur.lines.filter(function (x) { return x.got > 0 && !seen[x.item]; })[0];
          if (old) throw fail(byId(D.items, old.item).name + ' รับแล้ว ลบออกจากใบไม่ได้');
        }
        if (!vno) {
          for (var k = 1; ; k++) {
            vno = 'PO-' + vday.slice(2, 4) + vday.slice(5, 7) + '-' + (k < 100 ? String(k).padStart(2, '0') : String(k));
            if (!D.po.some(function (x) { return low(x.no) === low(vno); })) break;
          }
        } else if (D.po.some(function (x) { return low(x.no) === low(vno) && x.id !== (hit ? cur.id : 0); })) {
          throw fail('เลขใบสั่ง ' + vno + ' มีอยู่แล้ว');
        }
        if (hit) {
          cur.no = vno;
          if (has(p, 'sup')) cur.sup = txt(p.sup, 60);
          cur.day = vday; cur.due = vdue;
          if (has(p, 'note')) cur.note = txt(p.note, 120);
          cur.lines = vl; cur.at = now(); cur.by = by;
        } else {
          cur = { id: nextId(D.po), no: vno, sup: txt(p.sup, 60), day: vday, due: vdue, note: txt(p.note, 120), lines: vl,
            status: 'open', at: now(), by: by, closed: null };
          D.po.push(cur);
        }
        po2(cur);
        commit(D);
        return clone(cur);
      },
      receivePO: async function (id, d0, ls, doc, note) {
        var by = (await whoMv()).who, D = clone(S);   // พนักงานรับของตามใบได้ด้วย
        ls = clone(ls);
        var p = byId(D.po, Number(id));
        if (!p) throw fail('ไม่พบใบสั่งซื้อนี้');
        if (p.status === 'done') throw fail('ใบนี้รับครบแล้ว');
        if (p.status === 'cancel') throw fail('ใบนี้ยกเลิกแล้ว');
        var d = day(d0 == null ? null : String(d0));
        lines(ls, 100);
        var seen = {};
        ls.forEach(function (l) {
          if (!isObj(l)) throw fail('ข้อมูลไม่ถูกต้อง');
          var iid = txt(l.item, 20), pl = p.lines.filter(function (x) { return x.item === iid; })[0], i = byId(D.items, iid);
          if (!pl) throw fail((i ? i.name : iid) + ' ไม่อยู่ในใบสั่งนี้');
          if (!i.active) throw fail(i.name + ' เลิกใช้แล้ว');
          if (seen[iid]) throw fail(i.name + ' ซ้ำในใบเดียวกัน');
          seen[iid] = 1;
          var q = num(l.qty);
          if (q == null || q <= 0 || q > 1e9) throw fail('จำนวนของ ' + i.name + ' ไม่ถูกต้อง');
          if (q > r2(pl.qty - pl.got)) throw fail('รับเกินใบสั่ง: ' + i.name + ' ค้างรับ ' + fmt(pl.qty - pl.got) + ' ' + i.unit);
        });
        var vd = str(doc, 40) || p.no, bat = null, outM = [], outI = [];
        ls.forEach(function (l) {
          var iid = txt(l.item, 20), q = num(l.qty), i = byId(D.items, iid), pl = p.lines.filter(function (x) { return x.item === iid; })[0];
          var mv = newMove(D, { day: d, item: iid, kind: 'in', qty: q, who: p.sup, doc: vd, note: txt(l.note, 120) || str(note, 120), po: p.id, batch: bat }, by);
          if (bat == null) bat = mv.id;
          i.qty = r2(i.qty + q);
          if (pl.price > 0) i.price = pl.price;
          pl.got = r2(pl.got + q);
          outM.push(moveOut(mv)); outI.push({ id: i.id, qty: i.qty });
        });
        po2(p);
        commit(D);
        return { batch: bat, moves: outM, items: outI, po: clone(p) };
      },
      linkPO: async function (mid, pid) {
        var by = await who(true), D = clone(S);
        var m = byId(D.moves, Number(mid));
        if (!m) throw fail('ไม่พบรายการนี้');
        if (m.kind !== 'in') throw fail('ผูกใบสั่งได้เฉพาะรายการรับเข้า');
        if (m.po != null) throw fail('รายการนี้ผูกใบสั่งอยู่แล้ว');
        if (D.moves.some(function (x) { return x.undo === m.id; })) throw fail('รายการนี้กลับรายการไปแล้ว');
        var p = byId(D.po, Number(pid));
        if (!p) throw fail('ไม่พบใบสั่งซื้อนี้');
        if (p.status === 'done') throw fail('ใบนี้รับครบแล้ว');
        if (p.status === 'cancel') throw fail('ใบนี้ยกเลิกแล้ว');
        if (m.day < p.day) throw fail('รับเข้าก่อนวันสั่งของใบนี้ — ผูกไม่ได้');
        var i = byId(D.items, m.item), pl = p.lines.filter(function (x) { return x.item === m.item; })[0];
        if (!pl) throw fail(i.name + ' ไม่อยู่ในใบสั่งนี้');
        if (m.qty > r2(pl.qty - pl.got)) throw fail('รับเกินใบสั่ง: ' + i.name + ' ค้างรับ ' + fmt(pl.qty - pl.got) + ' ' + i.unit);
        m.po = p.id; m.who = p.sup; if (m.doc === '') m.doc = p.no;
        m.note = str('ผูกใบ ' + p.no + ' โดย ' + by + (m.note === '' ? '' : ' · ' + m.note), 120);
        if (pl.price > 0) i.price = pl.price;
        pl.got = r2(pl.got + m.qty);
        po2(p);
        commit(D);
        return { moves: [moveOut(m)], items: [{ id: i.id, qty: i.qty }], po: clone(p) };
      },
      cancelPO: async function (id, note) {
        var by = await who(true), D = clone(S), vn = str(note, 120);
        var p = byId(D.po, Number(id));
        if (!p) throw fail('ไม่พบใบสั่งซื้อนี้');
        if (p.status === 'done') throw fail('ใบนี้รับครบแล้ว');
        if (p.status === 'cancel') throw fail('ใบนี้ยกเลิกแล้ว');
        p.status = 'cancel'; p.closed = now(); p.at = now(); p.by = by;
        if (vn) p.note = Array.from('ยกเลิก: ' + vn + (p.note ? ' · ' + p.note : '')).slice(0, 120).join('');
        commit(D);
        return clone(p);
      },
      saveEquip: async function (rows) {
        var by = await who(true);
        rows = clone(rows);
        lines(rows, 300);
        var D = clone(S), out = [], t = today();
        rows.forEach(function (r) {
          if (!isObj(r)) throw fail('ข้อมูลไม่ถูกต้อง');
          var id = txt(r.id, 20).toUpperCase(), cur = id ? byId(D.equip, id) : null, hit = !!cur;
          var name = has(r, 'name') ? txt(r.name, 80) : hit ? cur.name : '';
          if (!name) throw fail('ใส่ชื่ออุปกรณ์');
          var type = has(r, 'type') ? txt(r.type, 10).toUpperCase() : hit ? cur.type : '';
          if (!/^[A-Z]{2,5}$/.test(type)) throw fail('ประเภทของ ' + name + ' ต้องเป็นอักษรอังกฤษ 2–5 ตัว เช่น PDA');
          if (!hit && id && !/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(id)) throw fail('รหัสอุปกรณ์ ' + id + ' ใช้ไม่ได้ — ใช้อักษรอังกฤษ ตัวเลข - _');
          var serial = has(r, 'serial') ? txt(r.serial, 60) : hit ? cur.serial : '';
          var twin = serial ? D.equip.filter(function (x) { return x.serial === serial && x.id !== id; })[0] : null;
          if (twin) throw fail('S/N ' + serial + ' ซ้ำกับ ' + twin.id);
          var price = has(r, 'price') ? num(r.price) : hit ? cur.price : 0;
          if (price == null || price < 0 || price > 1e9) throw fail('ราคาของ ' + name + ' ไม่ถูกต้อง');
          var bought = has(r, 'bought') ? date(jtext(r.bought)) : hit ? cur.bought : null;
          if (hit) {
            var before = clone(cur);
            cur.type = type; cur.name = name;
            if (has(r, 'model')) cur.model = txt(r.model, 60);
            cur.serial = serial;
            if (has(r, 'place')) cur.place = txt(r.place, 40);
            cur.price = price; cur.bought = bought;
            if (has(r, 'note')) cur.note = txt(r.note, 120);
            cur.at = now(); cur.by = by;
            var ch = ['bought', 'model', 'name', 'note', 'place', 'price', 'serial', 'type'].filter(function (f) { return before[f] !== cur[f]; });
            if (ch.length) newLog(D, { equip: id, kind: 'edit', day: t, st: cur.status, info: { f: ch } }, by);
          } else {
            if (!id) {
              var re = new RegExp('^' + type + '-\\d+$');
              var n = D.equip.reduce(function (m, x) { return re.test(x.id) ? Math.max(m, parseInt(x.id.slice(type.length + 1), 10)) : m; }, 0) + 1;
              id = type + '-' + (n < 1000 ? String(n).padStart(3, '0') : String(n));
            }
            cur = { id: id, type: type, name: name, model: txt(r.model, 60), serial: serial, place: txt(r.place, 40), price: price, bought: bought,
              note: txt(r.note, 120), status: 'ok', holder: '', due: null, out_day: null, checked: null, check_ok: null, at: now(), by: by };
            D.equip.push(cur);
            newLog(D, { equip: id, kind: 'add', day: t, st: 'ok' }, by);
          }
          out.push(clone(cur));
        });
        commit(D);
        return { equip: out };
      },
      eqAct: async function (id, kind, p) {
        var by = await who((kind == null ? '' : kind) === 'status');
        p = clone(p);
        var d = day(isObj(p) ? jtext(p.day) : null), D = clone(S);
        var e = eqDo(D, by, id, kind, p, d);
        commit(D);
        return clone(e);
      },
      eqCheck: async function (d0, rows) {
        var by = await who(false), d = day(d0 == null ? null : String(d0));
        rows = clone(rows);
        lines(rows, 300);
        var D = clone(S), seen = {}, out = [];
        rows.forEach(function (r) {
          if (!isObj(r)) throw fail('ข้อมูลไม่ถูกต้อง');
          var id = txt(r.id, 20).toUpperCase();
          if (seen[id]) throw fail(id + ' ซ้ำ');
          seen[id] = 1;
          out.push(clone(eqDo(D, by, id, 'check', r, d)));
        });
        commit(D);
        return { equip: out };
      },
      exportRows: async function () { await who(true); return rowsOf(S); },
      restore: async function (rows) {
        await who(true);
        rows = clone(rows);
        if (!Array.isArray(rows)) throw fail('ไฟล์นี้ไม่มีข้อมูลคลังของใช้');
        var D = blank(), got = false;
        rows.forEach(function (r) {
          if (!isObj(r) || !Array.isArray(r.v)) return;
          if (r.k === 'store/items') { D.items = r.v.map(function (x) { if (isObj(x)) ['per100', 'per0', 'per0_day'].forEach(function (f) { if (!has(x, f)) x[f] = null; }); return x; }); got = true; }   // ไฟล์รุ่นก่อนยังไม่มีช่องนี้
          else if (r.k === 'store/po') D.po = r.v;
          else if (r.k === 'store/equip') { D.equip = r.v; got = true; }
          else if (/^store\/moves\/\d{4}-\d\d$/.test(r.k)) D.moves = D.moves.concat(r.v);
          else if (/^store\/elog\/\d{4}-\d\d$/.test(r.k)) D.elog = D.elog.concat(r.v);
        });
        if (!got) throw fail('ไฟล์นี้ไม่มีข้อมูลคลังของใช้');
        var bad = [D.items, D.po, D.equip, D.moves, D.elog].some(function (l) { return l.some(function (x) { return !isObj(x) || x.id == null; }); });
        if (bad) throw fail('ไฟล์คลังของใช้เสีย กู้ไม่ได้');
        commit(D);
        return { items: D.items.length, po: D.po.length, equip: D.equip.length, moves: D.moves.length, elog: D.elog.length };
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      /** เทสต์ / ปุ่มล้างโหมดซ้อม */
      reset: function () { S = blank(); keep(); },
    };
    return api;
  }

  /** store_rows: ก้อนของคลังในไฟล์สำรอง เรียงตามชื่อก้อน · ตารางว่าง = ไม่มีก้อน */
  function rowsOf(S) {
    var out = [];
    function maxAt(l) { return l.reduce(function (m, x) { return x.at > m ? x.at : m; }, ''); }
    function add(k, l) { if (l.length) out.push({ k: k, v: clone(l), rev: 0, at: maxAt(l), by: '' }); }
    function byMonth(prefix, l) {
      var g = {};
      l.forEach(function (x) { var k = x.day.slice(0, 7); (g[k] = g[k] || []).push(moveOut(x)); });
      Object.keys(g).forEach(function (m) { add(prefix + m, g[m].sort(function (a, b) { return a.id - b.id; })); });
    }
    add('store/items', S.items.slice().sort(function (a, b) { return cmp(a.id, b.id); }));
    add('store/po', S.po.slice().sort(function (a, b) { return a.id - b.id; }));
    add('store/equip', S.equip.slice().sort(function (a, b) { return cmp(a.id, b.id); }));
    byMonth('store/moves/', S.moves);
    byMonth('store/elog/', S.elog);
    return out.sort(function (a, b) { return cmp(a.k, b.k); });
  }

  /* ══ ของจริง — ฟังก์ชัน store_* บน Supabase ผ่าน TeamDB (live) ══ */
  function supa(team) {
    function rpc(name, args) { return team.rpc(name, args); }
    function s(v) { return v == null ? '' : String(v); }
    return {
      mode: 'live',
      load: function (f, t) { return rpc('store_load', { p_from: s(f), p_to: s(t) }); },
      summary: function () { return rpc('store_summary', {}); },
      saveItems: function (rows) { return rpc('store_items_save', { p_items: rows }); },
      post: function (kind, d, ls, w, doc, note) {
        return rpc('store_post', { p_kind: s(kind), p_day: s(d), p_lines: ls, p_who: s(w), p_doc: s(doc), p_note: s(note) });
      },
      undo: function (id, note) { return rpc('store_undo', { p_id: Number(id), p_note: s(note) }); },
      savePO: function (p) { return rpc('store_po_save', { p: p }); },
      receivePO: function (id, d, ls, doc, note) {
        return rpc('store_po_receive', { p_id: Number(id), p_day: s(d), p_lines: ls, p_doc: s(doc), p_note: s(note) });
      },
      linkPO: function (mid, pid) { return rpc('store_po_link', { p_move: Number(mid), p_po: Number(pid) }); },
      cancelPO: function (id, note) { return rpc('store_po_cancel', { p_id: Number(id), p_note: s(note) }); },
      saveEquip: function (rows) { return rpc('store_eq_save', { p_rows: rows }); },
      eqAct: function (id, kind, p) { return rpc('store_eq_act', { p_id: s(id), p_kind: s(kind), p: p || {} }); },
      eqCheck: function (d, rows) { return rpc('store_eq_check', { p_day: s(d), p_rows: rows }); },
      exportRows: function () { return rpc('store_export', {}); },
      restore: function (rows) { return rpc('store_restore', { p_rows: rows }); },
      onChange: function (fn) { return team.onTables ? team.onTables(TABLES, fn) : function () {}; },
    };
  }

  /** เปิดคู่กับ TeamDB ที่ล็อกอินแล้ว: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage);
    return supa(team);
  }

  G.StoreDB = { open: open, mem: mem, supa: supa, today: today, addDays: addDays, r2: r2, ST: ST, TABLES: TABLES, KEY: KEY };
})(typeof window !== 'undefined' ? window : globalThis);
