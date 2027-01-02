/**
 * @file pick-sheet.js — แท็บใบหยิบ: ติ๊กงานเองได้สามทาง เห็นใบก่อนออก ออกใบ พิมพ์ หรือติ๊กในจอ · ของเกินที่ต้องคืน (กติกาเลือกงานและแบ่งใบอยู่ใน pick-strat.js · ตั้งกลยุทธ์อยู่ใน pick-edit.js)
 *
 * งานหนึ่งอัน = ใบปะหน้าหนึ่งใบ (กล่อง) · ติ๊กจากทางไหนก็นับรวมกัน: กลยุทธ์ / ระบุสินค้า / ระบุออเดอร์ · ที่ติ๊กไว้ไม่จำข้ามรอบเปิดหน้า
 * ออกใบแล้วฐานจำไว้ งานที่มาเพิ่มจึงขึ้นเฉพาะส่วนที่ยังไม่ออก · ฐานไม่ส่งใบหยิบมา (picks = null) = ดูกับพิมพ์ยอดได้ แต่ออกใบไม่ได้
 * ในเครื่อง: wms:team:pick {paper, way, split} · wms:team:pick:tick {ใบหยิบ: {แถว: 1}} ที่ติ๊กไว้ในเครื่องนี้
 * PickSheet.create(A, {core(): ข้อมูลที่ PickCore ใช้}) → {paint(), act: {ปุ่ม: f(data, ปุ่ม)}, change(ช่อง) → รับไหม, input(ช่อง), look(เลขที่ยิง) → รับไหม, closed(), print([id])}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, S = G.PickStrat, E = G.PickEdit, V = G.ScanView, K = G.PickCore, Snd = G.ScanSnd, O = G.OrdCore, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase;
  const KEY = 'wms:team:pick', TICK = KEY + ':tick', ROWS = { set: 120, ord: 60 }, WAY = { st: 'กลยุทธ์', set: 'ระบุสินค้า', ord: 'ระบุออเดอร์' }, BY = { st: 'ตามกลยุทธ์', set: 'ตามชุดสินค้า', ord: 'รวมใบเดียว' };
  const PAPER = { a4: ['A4', '210mm 297mm', 10], tall: ['ป้าย 100×150', '100mm 150mm', 4], wide: ['ป้าย 150×100', '150mm 100mm', 4] };

  function create(A, o) {
    const db = () => A.db, root = D.documentElement, d = (k, v) => ' data-' + k + '="' + esc(v) + '"', chip = (a, on, t, x, off) => '<button type="button" class="btn sm" data-a="' + a + '" aria-pressed="' + !!on + '"' + (x || '') + (off ? ' disabled' : '') + '>' + t + '</button>', group = (t, h) => '<div class="pk-rl" role="group" aria-label="' + t + '"><span>' + t + '</span><div>' + h + '</div></div>';
    const set = { paper: 'a4', way: 'st', split: 'one' }, sel = new Set(), open1 = new Set(), keys = new Map();
    let day = '', cars = [], vans = [], late = false, q = '', has = false, many = '', min = 1, sort = 'n', by = 'st', max = -1, view = false, last = null, ticks = {}, on = '', old = false, memo = null;
    const load = (k) => { try { return JSON.parse(G.localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } }, keep = (k, v) => { try { G.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } };
    { const s = load(KEY); if (PAPER[s.paper]) set.paper = s.paper; if (WAY[s.way]) { set.way = s.way; by = s.way; } if (['one', 'car', 'van'].includes(s.split)) set.split = s.split; ticks = load(TICK); }

    const name = (s) => { const n = C.prod(db(), s).n; return n === C.plain(s) ? 'ไม่มีชื่อในไฟล์' : n; }, full = (s) => esc(name(s)) + (C.src(s) ? ' (เบิก ' + C.srcn(s) + ')' : ''), picks = () => (A.can.pick ? A.y.st().picks : null), rec = () => !!picks(), when = (x) => (x === A.today() ? 'วันนี้' : C.dm(x)), uniq = (l) => Array.from(new Set(l)), flat = (l, f) => l.reduce((a, x) => a.concat(f(x)), []);
    /** กลยุทธ์ตามลำดับที่ใช้อยู่ (ระหว่างจัดลำดับ = ลำดับที่กำลังจัด) */
    const list = () => { const r = Ed.ranked(); if (r) return r; const s = A.y.st().strat, k = s ? s.rev : 0; if (!memo || memo.k !== k) memo = { k, l: S.read(s ? s.l : null) }; return memo.l; };
    /** งานรอออกใบของวันที่เลือก ทุกขนส่ง · all = รวมที่ออกใบและตรวจแล้ว */
    function jobs(all) { const today = A.today(); if (!P.days(db(), today).includes(day)) { day = today; sel.clear(); } return P.scope(db(), { day, today, all: !!all }); }
    const behind = (x) => day === A.today() && x.u.day < day, seen = () => jobs().filter((x) => (!cars.length || cars.includes(x.u.car)) && (!vans.length || x.u.car !== O.VAN || vans.includes(x.u.truck)) && (!late || behind(x)));
    const taken = () => jobs().filter((x) => sel.has(x.u.id)), plan = (l, b, m, s) => S.plan(db(), list(), l, { by: b, max: m, split: s, cars: A.order(), day });
    /** แยกใบแบบไหนได้จริง (เหลือเจ้าเดียวหรือไม่มีรถ ตัวเลือกบางตัวไม่มีความหมาย) */
    function how(l) { const c = new Set(l.map((x) => x.u.car)), v = new Set(l.map((x) => x.u.truck).filter(Boolean)), can = { car: c.size > 1, van: v.size > 1 || (v.size > 0 && c.size > 1) }; return { can, by: set.split === 'van' ? (can.van ? 'van' : can.car ? 'car' : 'one') : set.split === 'car' && can.car ? 'car' : 'one' }; }
    const sheets = () => { const l = taken(); return l.length ? plan(l, by, max, how(l).by) : []; };
    const Ed = E.create(A, { list, jobs: () => jobs(), none: () => S.sort(db(), list(), seen()).get('') || [], paint: () => paint() });

    /* ══ ชิ้นส่วนบนจอ ══ */
    const zone = (z) => (z.from ? z.zone + ' <em>ไปรับที่' + (z.from === 'QA' ? 'ทีม ' : 'กอง ') + z.from + '</em>' : z.zone);
    const whoQa = (from, labs, r) => { if (!from) return ''; const l = P.orders(db(), labs, r.s); return '<small class="so">ออเดอร์ ' + l.slice(0, 12).map(esc).join(', ') + (l.length > 12 ? ' และอีก ' + (l.length - 12) : '') + '</small>'; };
    const byText = (r, l) => l.filter((c) => r.by[c]).map((c) => esc(c) + ' <b>' + r.by[c] + '</b>').join(' · ');
    const whose = (p) => (p.x.cars || []).map((c) => esc(c) + (c === O.VAN && (p.x.trucks || []).length ? ' (' + esc(p.x.trucks.length > 3 ? p.x.trucks.length + ' คัน' : p.x.trucks.join(', ')) + ')' : '')).join(' + ');
    /** ของแบบสั้น: สองตัวที่มากสุด */
    const brief = (rows) => { const l = rows.slice().sort((a, b) => b.q - a.q); return l.slice(0, 2).map((r) => full(r.s) + ' ×' + r.q).join(' · ') + (l.length > 2 ? ' และอีก ' + (l.length - 2) + ' รายการ' : ''); };
    const things = (it) => it.map((i) => '<span class="it">' + esc(name(i.s)) + ' <b>×' + i.q + '</b>' + (C.src(i.s) ? ' <span class="t qa">เบิก ' + C.srcn(i.s) + '</span>' : '') + ' <i>' + esc(V.cd(i.s)) + '</i></span>').join('');
    const byCar = (l) => A.order().concat('').map((c) => [c, l.filter((x) => (c ? x.u.car === c : !A.order().includes(x.u.car))).length]).filter((x) => x[1]).map((x) => esc(x[0] || 'อื่น ๆ') + ' ' + x[1]).join(' · ');
    const state = (l) => { const n = l.filter((x) => sel.has(x.u.id)).length; return !n ? 0 : n === l.length ? 2 : 1; }, tr = (l, c) => '<tr class="' + (state(l) === 2 ? 'sel ' : '') + (c || '') + '">';
    /** ช่องติ๊กของงานกลุ่มหนึ่ง · ติ๊กบางส่วน = ขีด */
    const ck = (k, l, t) => { const s = state(l); keys.set(k, l.map((x) => x.u.id)); return '<td class="xx"><label><input type="checkbox" class="ck" data-ck="' + esc(k) + '"' + (s === 2 ? ' checked' : '') + (s === 1 ? ' data-half="1"' : '') + (l.length ? '' : ' disabled') + ' aria-label="เลือก ' + esc(t) + '"></label></td>'; };
    const head = (k, l, t, h) => '<table class="pt"><thead><tr>' + ck(k, l, t).replace(/^<td/, '<th').replace(/td>$/, 'th>') + h + '</tr></thead><tbody>';

    function bar() {
      const l = jobs(), today = A.today(), days = P.days(db(), today), n = (c) => l.filter((x) => x.u.car === c).length, all = O.CARS.concat(uniq(l.map((x) => x.u.car)).filter((c) => !O.CARS.includes(c))); cars = cars.filter(n); if (!cars.includes(O.VAN)) vans = [];
      const v = uniq(l.map((x) => x.u.truck).filter(Boolean)).sort(P.vanSort), b = l.filter(behind).length; vans = vans.filter((x) => v.includes(x)); if (!b) late = false;
      A.put('pk-bar', (days.length > 1 ? group('ส่ง', days.map((x) => chip('kday', x === day, when(x), d('v', x))).join('')) : '') + group('ขนส่ง', chip('kcar', !cars.length, 'ทุกขนส่ง', d('v', '')) + all.map((c) => chip('kcar', cars.includes(c), esc(c) + ' <b>' + n(c) + '</b>', d('v', c), !n(c))).join('')) +
        (v.length > 1 && cars.includes(O.VAN) ? group('คันรถ', chip('kvan', !vans.length, 'ทุกคัน', d('v', '')) + v.map((x) => chip('kvan', vans.includes(x), esc(x), d('v', x))).join('')) : '') + (b ? chip('klate', late, 'ค้างจากวันก่อน <b>' + b + '</b>') : '') +
        '<span class="sp"></span>' + btn('ktot', 'ยอดทั้งวัน') + '<label class="pk-ps">กระดาษ <select id="k-paper" class="day" aria-label="ขนาดกระดาษ">' + Object.keys(PAPER).map((k) => '<option value="' + k + '"' + (k === set.paper ? ' selected' : '') + '>' + PAPER[k][0] + '</option>').join('') + '</select></label>');
    }

    /* ══ สามทางเลือกงาน ══ */
    const inner = (k, x) => S.sets(x).sort((a, b) => b.l.length - a.l.length).map((y) => tr(y.l, 'in') + ck('in|' + k + '|' + y.k, y.l, name(y.it[0].s)) + '<td>' + things(y.it) + '</td><td class="n nw"><b>' + y.l.length + '</b></td><td class="n hid">' + S.qty(y.l) + '</td><td class="w2" colspan="2"><small>' + byCar(y.l) + '</small></td></tr>').join('');
    function drawSt(l) {
      const L = list(), g = S.sort(db(), L, l), none = g.get('') || [], rank = !!Ed.ranked(), can = A.lead && rec(), exp = (k) => 'data-a="kexp"' + d('v', k) + ' aria-expanded="' + open1.has(k) + '"';
      return head('all', l, 'งานทั้งหมดที่เห็นอยู่', '<th>กลยุทธ์</th><th class="n">กล่อง</th><th class="n">ชิ้น</th><th class="n">จะได้</th><th></th>') + L.map((s, i) => {
        const x = g.get(s.id) || []; if (!x.length && !can) return ''; return tr(x, (x.length ? '' : 'zero ') + (open1.has(s.id) || rank ? 'op' : '')) + ck('st|' + s.id, x, s.n) + '<td><button type="button" class="ex" ' + exp(s.id) + '><b class="nm">' + esc(s.n) + '</b><small>' + esc(S.say(s)) + '</small></button></td><td class="n nw"><b>' + x.length + '</b></td><td class="n hid">' + (S.qty(x) || '') + '</td><td class="n nw hid">' + (x.length ? plan(x, 'st', -1, 'one').length + ' ใบ' : '') + '</td><td class="ac">' +
          (!can ? '' : rank ? '<button type="button" class="btn sm" data-a="kup"' + d('v', i) + ' aria-label="เลื่อน ' + esc(s.n) + ' ขึ้น"' + (i ? '' : ' disabled') + '>↑</button> <button type="button" class="btn sm" data-a="kdown"' + d('v', i) + ' aria-label="เลื่อน ' + esc(s.n) + ' ลง"' + (i < L.length - 1 ? '' : ' disabled') + '>↓</button>' : '<button type="button" class="lk" data-a="eedit"' + d('v', s.id) + '>แก้ไข</button><button type="button" class="lk" data-a="edup"' + d('v', s.id) + '>คัดลอก</button>') + '</td></tr>' + (open1.has(s.id) && x.length ? inner(s.id, x) : '');
      }).join('') + (none.length ? tr(none, 'none op') + ck('st|', none, S.NONE) + '<td><button type="button" class="ex" ' + exp('') + '><b class="nm">' + S.NONE + '</b><small>' + brief(S.sum(none)) + '</small></button></td><td class="n nw"><b>' + none.length + '</b></td><td class="n hid">' + S.qty(none) + '</td><td class="n nw hid">' + plan(none, 'st', -1, 'one').length + ' ใบ</td><td class="ac">' + (can && !rank ? '<button type="button" class="lk" data-a="eput">ใส่ในกลยุทธ์</button>' : '') + '</td></tr>' + (open1.has('') ? inner('', none) : '') : '') + '</tbody></table>';
    }
    const hit = (t) => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return (!w.length || w.every((x) => t.toLowerCase().includes(x))); }, text = (it) => it.map((i) => C.plain(i.s) + ' ' + name(i.s)).join(' ');
    const rest = (n, w) => (n > ROWS[w] ? '<p class="emp">แสดง ' + ROWS[w] + ' จาก ' + n + ' ค้นหาเพื่อดูตัวที่เหลือ</p>' : '');
    function drawSet(l) {
      const x = (has ? S.skus(l) : S.sets(l)).filter((y) => y.l.length >= min && (has || !many || (P.sumOf(y.it) === 1) === (many === '1')) && hit(text(y.it))).sort((a, b) => (sort === 'n' ? b.l.length - a.l.length : 0) || name(a.it[0].s).localeCompare(name(b.it[0].s), 'th', { numeric: true })), so = (v, t, c) => '<th' + (c ? ' class="n"' : '') + '><button type="button" data-a="ksort"' + d('v', v) + ' aria-pressed="' + (sort === v) + '">' + t + '</button></th>';
      if (!x.length) return '<p class="emp">ไม่พบ ลองเปลี่ยนคำค้นหรือตัวกรอง</p>'; return head('all', uniq(flat(x, (y) => y.l)), 'ทุกแถวที่ค้นเจอ', so('c', 'สินค้าในกล่อง') + so('n', 'กล่อง', 1) + '<th class="n">ชิ้น</th><th>ขนส่ง</th>') +
        x.slice(0, ROWS.set).map((y) => tr(y.l) + ck((has ? 'sku|' : 'set|') + y.k, y.l, name(y.it[0].s)) + '<td>' + things(has ? [{ s: y.it[0].s, q: y.it[0].q }] : y.it) + '</td><td class="n nw"><b>' + y.l.length + '</b>' + (y.l.length >= 10 ? ' <span class="t ok hid">เยอะ</span>' : '') + '</td><td class="n hid">' + (has ? y.it[0].q : S.qty(y.l)) + '</td><td class="w2"><small>' + byCar(y.l) + '</small></td></tr>').join('') + '</tbody></table>' + rest(x.length, 'set');
    }
    function drawOrd(l) {
      const L = list(), x = S.ords(l).filter((y) => hit(y.k + ' ' + text(y.it))); if (!x.length) return '<p class="emp">ไม่พบออเดอร์นี้ในงานที่รอออกใบ</p>';
      return head('all', flat(x, (y) => y.l), 'ทุกออเดอร์ที่ค้นเจอ', '<th>ออเดอร์</th><th>ของทั้งออเดอร์</th><th class="n">กล่อง</th><th>กลยุทธ์</th>') + x.slice(0, ROWS.ord).map((y) => tr(y.l) + ck('ord|' + y.k, y.l, y.k) + '<td class="nw"><span class="c">' + esc(y.k) + '</span><small>' + esc(y.l[0].u.car) + (y.l[0].u.truck ? ' ' + esc(y.l[0].u.truck) : '') + (y.l.some(behind) ? ' <span class="t wr">ค้าง</span>' : '') + (y.l.some((z) => z.u.pk) ? ' <span class="t">หยิบเพิ่ม</span>' : '') + '</small></td><td class="w2">' + things(y.it) + '</td><td class="n nw hid"><b>' + y.l.length + '</b></td><td class="hid"><small>' + uniq(y.l.map((z) => (S.home(db(), L, z) || { n: S.NONE }).n)).map(esc).join('<br>') + '</small></td></tr>').join('') + '</tbody></table>' + rest(x.length, 'ord');
    }
    function tool() {
      const w = set.way, can = A.lead && rec(), find = '<label class="find">' + ic('find') + '<input id="k-q" data-typed type="search" autocomplete="off" placeholder="' + (w === 'ord' ? 'หาเลขออเดอร์ หรือสินค้า' : 'หาชื่อหรือรหัสสินค้า') + '" aria-label="ค้นหา"></label>';
      const h = w === 'st' ? '<span class="mu">กล่องที่เข้าหลายกลยุทธ์ อยู่กับอันบนสุด</span><span class="sp"></span>' + (!can ? '' : Ed.ranked() ? btn('krno', 'ยกเลิก', '', 'sm') + btn('krsave', 'บันทึกลำดับ', '', 'sm pri') : btn('krank', 'จัดลำดับ', '', 'sm') + btn('enew', '+ สร้างกลยุทธ์', '', 'sm')) :
        w === 'set' ? find + group('แถวละ', chip('khas', !has, 'ชุดที่เหมือนกันทุกชิ้น', d('v', '')) + chip('khas', has, 'ทุกออเดอร์ที่มีสินค้านี้', d('v', 1))) + (has ? '' : group('ในกล่อง', [['', 'ทั้งหมด'], ['1', 'ชิ้นเดียว'], ['2', 'หลายชิ้น']].map((v) => chip('kmany', many === v[0], v[1], d('v', v[0]))).join(''))) + group('ซ้ำตั้งแต่', [1, 5, 10].map((v) => chip('kmin', min === v, v, d('v', v))).join('')) : find + btn('kpaste', 'วางหลายเลข', '', 'sm');
      if (A.put('pk-tool', h) && $('k-q')) $('k-q').value = q;
    }
    function left() {
      const l = seen(), w = set.way, n = { st: uniq(Array.from(S.sort(db(), list(), l).keys())).filter(Boolean).length + ' กลุ่มมีงาน', set: S.sets(l).length + ' แบบ', ord: S.ords(l).length + ' ออเดอร์' }; keys.clear();
      A.put('pk-ways', Object.keys(WAY).map((k) => '<button type="button" data-a="kway"' + d('v', k) + ' aria-pressed="' + (k === w) + '"><b>' + WAY[k] + '</b><small>' + n[k] + '</small></button>').join('')); $('pk-tool').hidden = !l.length && w !== 'st'; E.hold($('pk-tool'), tool);
      const all = jobs().length, no = all ? 'ไม่มีงานรอออกใบตามตัวกรองนี้' : db().L.some((u) => u.day >= A.today()) ? 'ไม่มีของรอออกใบ ไฟล์ใหม่เข้ามาจะขึ้นที่นี่เอง' : 'ยังไม่มีงานวันนี้' + (A.can.send ? ' <a class="btn sm" href="../files/' + G.TeamGate.q() + '">วางไฟล์</a>' : '');
      const h = !l.length && !(w === 'st' && A.lead && rec()) ? '<p class="emp">' + no + '</p>' : (l.length ? '' : '<p class="emp">' + no + '</p>') + (w === 'st' ? drawSt(l) : w === 'set' ? drawSet(l) : drawOrd(l));
      E.hold($('pk-list'), () => { if (A.put('pk-list', h)) $('pk-list').querySelectorAll('[data-half]').forEach((c) => { c.indeterminate = true; }); });
    }

    /* ══ ใบที่จะออก ══ */
    /** ใบที่ PDF ยังไม่มา จะยังพิมพ์ใบปะหน้าไม่ได้ ออกใบไปหยิบก่อนได้ */
    const pdfs = (labs, W) => Object.keys(labs).filter((id) => { const f = W.get(id); return f && (f.o.car === 'KEX' || f.o.car === 'Best') && !O.sheets(A.view().page.get(C.up(f.b.u.code))); }).length;
    function side() {
      const l = taken(), s = sheets(), h = how(l), W = l.length ? K.where(A.view()) : null, go = rec(), over = s.length > S.TOP, q1 = S.qty(l);
      const html = !l.length ? '<p class="emp">ติ๊กงานทางซ้าย ใบหยิบจะขึ้นให้ดูตรงนี้ก่อนออกจริง ติ๊กข้ามแท็บกันได้</p>' : '<div class="pk-set">' + group('แบ่งใบ', Object.keys(BY).map((k) => chip('kby', by === k, BY[k], d('v', k))).join('')) +
        group('ใบละไม่เกิน (กล่อง)', [[-1, by === 'st' ? 'ตามที่ตั้ง' : by === 'set' ? '30' : 'ไม่จำกัด'], [6, '6'], [12, '12'], [20, '20']].map((v) => chip('kmax', max === v[0], v[1], d('v', v[0]))).join('')) +
        (h.can.car || h.can.van ? group('ขนส่ง', chip('ksplit', h.by === 'one', 'รวมกันได้', d('v', 'one')) + (h.can.car ? chip('ksplit', h.by === 'car', 'แยกใบ', d('v', 'car')) : '') + (h.can.van ? chip('ksplit', h.by === 'van', 'แยกทีละคัน', d('v', 'van')) : '')) : '') + '</div>' +
        '<div class="pk-shs">' + s.map((x, i) => { const w = pdfs(x.labs, W); return '<button type="button" class="pk-sh" data-a="ksee"' + d('v', i) + '><b>' + esc(x.x.g) + '</b><small>' + brief(P.rowsOf(db(), x)) + '</small><small>' + whose(x) + (w ? ' · <span class="wr">รอ PDF ' + w + '</span>' : '') + '</small><em><b>' + Object.keys(x.labs).length + '</b>กล่อง</em></button>'; }).join('') + '</div>' +
        '<div class="pk-gof"><p><span>' + l.length + ' กล่อง</span><span>' + q1 + ' ชิ้น</span></p>' + (over ? '<p class="wr">ออกได้ครั้งละไม่เกิน ' + S.TOP + ' ใบ เพิ่มจำนวนกล่องต่อใบ หรือติ๊กให้น้อยลง</p>' : '') + btn(go ? 'kgo' : 'kraw', (go ? 'ออกใบหยิบ ' : 'พิมพ์ยอด ') + s.length + ' ใบ', over ? ' disabled' : '', 'pri big') + '</div>';
      const clear = l.length ? '<button type="button" class="lk" data-a="kclear">ล้างที่ติ๊ก</button>' : ''; E.hold($('pk-side'), () => { A.put('pk-side', '<h3>ใบที่จะออก<span class="sp"></span>' + clear + '</h3>' + html); });
      if (view) { if (l.length) E.hold($('dlg'), () => A.dlg('ใบที่จะออก', '<div class="pk-vw">' + html + '</div>')); else { view = false; A.shut(); } }
      $('pk-dock').hidden = !l.length; A.put('pk-dock', l.length ? '<span><b>' + l.length + ' กล่อง</b> ได้ ' + s.length + ' ใบ<small>' + q1 + ' ชิ้น</small></span>' + btn('kview', 'ดูใบ', '', 'big') + btn(go ? 'kgo' : 'kraw', go ? 'ออกใบ' : 'พิมพ์ยอด', over ? ' disabled' : '', 'pri big') : '');
    }

    /* ══ ออกใบแล้ว · ของเกิน ══ */
    /** แถวบนใบ แบ่งเป็นช่วงตามที่เดินหยิบ → [{z: โซน | null, from, t: หัวช่วง, sub, q, rows: [{key, s, q, by}]}] · key = ตัวที่ติ๊ก (ใบตามออเดอร์ สินค้าเดียวกันมีได้หลายแถว) */
    function lines(p) {
      const r = S.byOrd(db(), p); if (r) return r.map((x) => ({ z: null, from: '', t: x.so, sub: x.car + (x.truck ? ' ' + x.truck : '') + ' · ' + x.n + ' กล่อง', q: P.sumOf(x.rows), rows: x.rows.map((y) => Object.assign({ key: x.so + ' ' + y.s }, y)) })); const out = [];
      P.layout(db(), P.rowsOf(db(), p), p.kind).forEach((z) => { let z1 = z.zone ? z : null; z.cats.forEach((c) => c.sizes.forEach((s) => { out.push({ z: z1, from: z.from || '', t: c.t + (s.t ? ' ' + s.t : ''), sub: '', q: s.q, rows: s.rows.map((y) => Object.assign({ key: y.s }, y)) }); z1 = null; })); }); return out;
    }
    const rowsOf = (p) => flat(lines(p), (x) => x.rows), got = (p, l) => { const t = ticks[p.id] || {}; return l.filter((r) => t[r.key]).length; };
    const sameText = (p) => { const e = S.same(p); return e ? ['<b>' + e.n + ' กล่อง เหมือนกันทุกกล่อง</b>', 'ใส่กล่องละ: ' + e.it.map((i) => full(i.s) + ' ×' + i.q).join(' + ')] : null; };
    function made() {
      const today = A.today(), all = (picks() || []).filter((p) => p.kind !== 'back'), l = all.filter((p) => old || C.dayOf(p.at) === today), more = all.length - all.filter((p) => C.dayOf(p.at) === today).length, core = all.length ? o.core() : null;
      A.put('pk-made', !all.length ? '' : '<section class="pan pk-l"><h3>ออกใบแล้ว' + (more ? '<span class="sp"></span><button type="button" class="lk" data-a="kold">' + (old ? 'ดูเฉพาะวันนี้' : 'ใบของวันก่อน ' + more + ' ใบ') + '</button>' : '') + '</h3>' + (!l.length ? '<p class="emp">วันนี้ยังไม่ได้ออกใบหยิบ</p>' : '<table class="pk-m"><thead><tr><th>เลขใบหยิบ</th><th>รายการ</th><th>ขนส่ง</th><th class="n">ชิ้น</th><th>ใบปะหน้า</th><th>ออกเมื่อ</th><th></th></tr></thead><tbody>' + l.map((p) => {
        const at = C.dayOf(p.at), id = d('id', p.id), time = (at === today ? '' : C.dm(at) + ' ') + C.hm(p.at); if (p.off) return '<tr class="off"><td class="c">' + P.num(p) + '</td><td>' + esc(P.title(p)) + '</td><td>' + whose(p) + '</td><td></td><td>ยกเลิกใบแล้ว</td><td>' + time + '</td><td></td></tr>';
        const rows = P.rowsOf(db(), p), li = rowsOf(p), n = got(p, li), r = K.read(core, p);
        return '<tr><td class="c">' + P.num(p) + '</td><td class="ti">' + esc(P.title(p)) + '<small>' + brief(rows) + '</small></td><td class="ca">' + whose(p) + '</td><td class="n">' + P.sumOf(rows) + '</td><td class="la">' + (!r.all ? '<span class="t">ไม่มีใบให้พิมพ์</span>' : '<span class="t' + (r.out === r.all ? ' ok' : r.out ? ' cu' : '') + '">พิมพ์แล้ว ' + r.out + '/' + r.all + '</span>') + (r.n.pdf ? ' <span class="t wr">รอ PDF ' + r.n.pdf + '</span>' : '') + (r.n.poor ? ' <span class="t wr">ข้อมูลไม่ครบ ' + r.n.poor + '</span>' : '') + (r.n.off ? ' <span class="t bad">ยกเลิก ' + r.n.off + '</span>' : '') + '</td><td class="at">' + time + (p.by && A.own ? '<small>' + esc(p.by) + '</small>' : '') + '</td><td class="ac"><div class="row">' +
          (A.own ? btn('kopen', n ? (n === li.length ? 'หยิบครบแล้ว' : 'หยิบแล้ว ' + n + '/' + li.length) : 'ติ๊กในจอ', id) : '') + btn('kprint', 'พิมพ์', id) + (A.own || p.by !== 'คลัง' ? btn('koff', 'ยกเลิกใบ', id) : '') + '</div></td></tr>';
      }).join('') + '</tbody></table>') + '</section>');
    }
    const ST = { cancel: 'ยกเลิก', post: 'เลื่อน', chg: 'ของเปลี่ยน' };
    function backs() {
      const l = A.own && picks() ? P.spares(db()) : [];
      A.put('pk-back', !l.length ? '' : '<section class="pan pk-l"><h3>ของเกิน คืนที่เก็บ <b>' + l.length + '</b><small>ออกใบหยิบไปแล้ว แต่ใบไม่ใช้</small></h3>' + l.map((r) => '<div class="pk-r"><b class="num">' + r.q + ' ชิ้น</b><span>' + esc(name(r.s)) + (C.src(r.s) ? ' <b class="t bad">คืน' + (C.src(r.s) === 'QA' ? 'ทีม ' : 'กอง ') + C.srcn(r.s) + '</b>' : '') + '<small class="mu">' + r.why.slice(0, 4).map((w) => { const u = C.byId(db(), w.id); return ST[w.st] + ' ' + esc(u.so || u.code); }).join(' · ') + (r.why.length > 4 ? ' และอีก ' + (r.why.length - 4) + ' ใบ' : '') + '</small></span>' + btn('kback', 'คืนแล้ว', d('s', r.s)) + '</div>').join('') + '</section>');
    }
    function paint() { const live = new Set(jobs().map((x) => x.u.id)); Array.from(sel).forEach((i) => { if (!live.has(i)) sel.delete(i); }); bar(); left(); side(); made(); backs(); }

    /* ══ พิมพ์ใบหยิบ ══ */
    /** ใบแบบเก่า: ใบปะหน้าที่ออกกับใบหยิบใบอื่น → เลขออเดอร์ */
    const pair = (p) => (p.no ? uniq(Object.keys(p.labs).filter((id) => K.mate(picks(), p, id)).map((id) => { const u = C.byId(db(), id); return u ? u.so || u.code : id; })) : []);
    /** ใบหยิบหนึ่งใบบนกระดาษ · บาร์โค้ดเลขใบหยิบมุมขวา ยิงที่จุดพิมพ์ · หัวตารางพิมพ์ซ้ำทุกหน้า */
    function page(p) {
      const rows = P.rowsOf(db(), p), eq = sameText(p), one = p.x.by === 'ord' || !!eq, l = p.x.cars || [], cols = l.length > 1 && !one && set.paper !== 'tall', w = 4 + (cols ? l.length : 0), all = {}, no = P.num(p), mix = pair(p); rows.forEach((r) => l.forEach((c) => { all[c] = (all[c] || 0) + (r.by[c] || 0); }));
      const g = (c, h, t) => '<tr class="' + c + '"><td colspan="' + w + '">' + h + (t ? ' <span>' + t + '</span>' : '') + '</td></tr>';
      return '<table class="pk-pp"><thead><tr class="t"><td colspan="' + w + '"><div><div><b>' + esc(P.title(p)) + '</b><strong>' + (whose(p) || '–') + '</strong><p>ส่ง ' + C.dm(p.x.day) + ' · <b>' + P.sumOf(rows) + ' ชิ้น</b> · ' + Object.keys(p.labs).length + ' กล่อง' + (l.length > 1 ? ' · ' + l.map((c) => esc(c) + ' ' + all[c]).join(' · ') : '') + (p.at ? ' · ออกใบ ' + C.hm(p.at) : '') + '</p></div>' + (no ? '<figure>' + G.ScanKey.bar(no) + '<figcaption>' + no + '</figcaption></figure>' : '<em>' + (p.draft ? 'บาร์โค้ดขึ้นหลังออกใบ' : 'ยอดรวม') + '</em>') + '</div></td></tr>' +
        '<tr class="h"><th></th><th>รหัส</th><th>สินค้า</th>' + (cols ? l.map((c) => '<th class="q1">' + esc(c) + '</th>').join('') : '') + '<th class="q">รวม</th></tr></thead><tbody>' + (eq ? g('eq', eq[0] + '<br>' + eq[1]) : '') +
        lines(p).map((x) => (x.z ? g('z' + (x.from ? ' qa' : ''), zone(x.z), 'รวม ' + x.z.q) : '') + g('g', esc(x.t), x.sub ? esc(x.sub) : 'รวม ' + x.q) + x.rows.map((r) => '<tr><td class="bx"><i></i></td><td class="cd">' + esc(V.cd(r.s)) + '</td><td>' + esc(name(r.s)) + (x.sub && C.src(r.s) ? '<small class="so">เบิกจาก ' + C.srcn(r.s) + '</small>' : '') + whoQa(x.from, p.labs, r) + (l.length > 1 && !cols && !one ? '<small>' + byText(r, l) + '</small>' : '') + '</td>' + (cols ? l.map((c) => '<td class="q1">' + (r.by[c] || '') + '</td>').join('') : '') + '<td class="q">' + r.q + '</td></tr>').join('')).join('') +
        (mix.length ? '<tr class="nt"><td colspan="' + w + '">แพ็กรวมกับใบหยิบอื่น ใบปะหน้าออกที่ใบนั้น: ' + mix.map(esc).join(', ') + '</td></tr>' : '') + (no || p.draft ? '<tr class="nt"><td colspan="' + w + '">หยิบครบแล้ว ยิงบาร์โค้ดมุมบนที่จุดพิมพ์ ใบปะหน้าจะออกมาเอง</td></tr>' : '') + '</tbody></table>';
    }
    function print(l) {
      if (!l.length) return; const p = PAPER[set.paper], e = $('k-print'); $('k-page').textContent = '@media print{@page{size:' + p[1] + ';margin:' + p[2] + 'mm;' + (l.length > 1 ? '' : '@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font-size:' + (p[2] > 5 ? 9 : 6) + 'pt}') + '}}'; e.className = 'pk-print ' + set.paper; e.innerHTML = l.map(page).join(''); root.dataset.sheet = 'pick';
      let live = true; const end = () => { if (!live) return; live = false; G.removeEventListener('afterprint', end); if (root.dataset.sheet === 'pick') delete root.dataset.sheet; $('k-page').textContent = ''; }; G.addEventListener('afterprint', end); setTimeout(end, 12e4); G.print();
    }

    /* ══ กล่อง ══ */
    const byIds = (ids) => (picks() || []).filter((p) => ids.includes(p.id) && !p.off).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.no - b.no)), clear = () => { sel.clear(); by = set.way; max = -1; view = false; };
    async function issue(x, b) {
      const l = sheets(); if (!l.length || l.length > S.TOP) return; const key = JSON.stringify(l);
      if (!last || last.key !== key) last = { key, sheets: l.map((s) => Object.assign({ id: C.uid() }, s)) };      // เน็ตหลุดตอนรอ กดซ้ำใช้เลขเดิม ไม่ออกซ้อน
      b.disabled = true; const r = await A.run((api, rev) => api.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: last.sheets }, rev)); b.disabled = false; if (!r) { A.y.flush(); return; }
      const done = byIds(last.sheets.map((s) => s.id)); last = null; clear(); A.stale(); paint(); if (!done.length) { A.shut(); return; }
      A.dlg('ออกใบหยิบแล้ว ' + done.length + ' ใบ', '<div class="pk-sc">' + done.map((p) => '<div class="pk-r"><span class="c">' + P.num(p) + '</span><span>' + esc(P.title(p)) + '<small class="mu">' + whose(p) + ' · ' + Object.keys(p.labs).length + ' กล่อง</small></span>' + (A.own ? btn('kopen', 'ติ๊กในจอ', d('id', p.id)) : '') + '</div>').join('') + '</div><div class="row pk-go">' + btn('kprint', 'พิมพ์ใบหยิบ' + (done.length > 1 ? 'ทั้ง ' + done.length + ' ใบ' : ''), d('id', done.map((p) => p.id).join(' ')), 'pri big') + '</div>');
    }
    /** ดูใบก่อนออก หน้าตาเดียวกับที่พิมพ์ */
    function see(i) { const p = sheets()[i], back = view; if (!p) return; view = false; A.dlg('ใบหยิบก่อนออก', '<div class="pk-pv">' + page(Object.assign({ draft: true }, p)) + '</div>' + (back ? '<div class="row pk-go">' + btn('kview', 'กลับ') + '</div>' : ''), true); }
    const tickHead = (p, l) => { const n = got(p, l); return n === l.length ? '<b class="ok">หยิบครบแล้ว</b> เอา ' + P.num(p) + ' ไปยิงที่จุดพิมพ์' : 'หยิบแล้ว <b>' + n + '</b> จาก ' + l.length + ' รายการ'; };
    /** ใบหยิบในจอ: แตะแถว หรือยิงสินค้า = ติ๊กว่าหยิบแล้ว */
    function open(id) {
      const p = byIds([id])[0]; if (!p) return false; const l = p.x.cars || [], t = ticks[id] || {}, mix = pair(p), eq = sameText(p); view = false;
      A.dlg('<span class="c">' + P.num(p) + '</span> ' + esc(P.title(p)) + ' <small class="mu">' + whose(p) + '</small>', '<div class="pk-kh" id="k-n" role="status">' + tickHead(p, rowsOf(p)) + '</div>' + (eq ? '<p class="pk-eq">' + eq[0] + '<br>' + eq[1] + '</p>' : '') + lines(p).map((x) => (x.z ? '<h3 class="pk-z' + (x.from ? ' qa' : '') + '">' + zone(x.z) + '</h3>' : '') + '<h4 class="pk-g">' + esc(x.t) + (x.sub ? ' <span>' + esc(x.sub) + '</span>' : '') + '</h4>' + x.rows.map((r) =>
        '<button type="button" class="pk-k" data-a="ktick"' + d('s', r.key) + ' aria-pressed="' + !!t[r.key] + '"><i></i><span><b>' + (x.sub ? full(r.s) : esc(name(r.s))) + '</b><small class="tk">' + esc(V.cd(r.s)) + '</small>' + whoQa(x.from, p.labs, r) + (l.length > 1 && !x.sub ? '<small>' + byText(r, l) + '</small>' : '') + '</span><em>' + r.q + '</em></button>').join('')).join('') + (mix.length ? '<p class="mu">แพ็กรวมกับใบหยิบอื่น: ' + mix.map(esc).join(', ') + '</p>' : '') + '<div class="row pk-go">' + btn('kprint', 'พิมพ์ใบหยิบ', d('id', id)) + '</div>', true);
      on = id; return true;
    }
    function tick(s, v) {
      const p = byIds([on])[0]; if (!p) return; const t = ticks[on] = ticks[on] || {}, b = Array.from($('dlg').querySelectorAll('.pk-k')).find((x) => x.dataset.s === s); if (v) t[s] = 1; else delete t[s];
      if (b) { b.setAttribute('aria-pressed', !!v); if (v) b.scrollIntoView({ block: 'nearest' }); } $('k-n').innerHTML = tickHead(p, rowsOf(p)); const live = (picks() || []).map((x) => x.id); Object.keys(ticks).forEach((i) => { if (!live.includes(i)) delete ticks[i]; }); keep(TICK, ticks);
    }
    /** ยิงตอนอยู่แท็บนี้: เลขใบหยิบ = เปิดมาติ๊ก · เปิดอยู่แล้วยิงของ = ติ๊กแถวแรกที่ยังไม่ติ๊ก */
    function look(code) {
      const s = P.seek(picks(), code); if (s !== undefined) { if (!s || s.off || !open(s.id)) { Snd.play('warn'); A.toast(s ? 'ใบหยิบนี้ยกเลิกแล้ว' : 'ไม่พบใบหยิบนี้', null, true); } else Snd.play('open'); return true; }
      if (!on || !$('k-n')) return false; const r = C.resolve(db(), code), p = byIds([on])[0], t = ticks[on] || {}, rows = p ? rowsOf(p) : [], l = r.type === 'item' ? rows.filter((x) => x.s === r.key) : [], row = l.find((x) => !t[x.key]) || l[0], own = !row && r.type === 'item' ? uniq(rows.filter((x) => C.src(x.s) && C.plain(x.s) === r.key).map((x) => C.srcn(x.s))) : [];
      if (own.length) { Snd.play('warn'); A.toast('ตัวนี้ต้องเบิกจาก ' + own.join(' และ ') + ' รับของแล้วแตะติ๊กที่แถวเอง', null, true); return true; }      // บาร์โค้ดเหมือนของใหม่ การยิงบอกไม่ได้ว่ามาจากไหน
      if (row) { const was = t[row.key], so = row.key === row.s ? '' : row.key.slice(0, -row.s.length - 1) + ' '; tick(row.key, true); Snd.play('ok', 0); A.toast(so + (was ? 'ติ๊กไว้แล้ว ' : 'หยิบ ' + row.q + ' ชิ้น ') + name(r.key)); } else { Snd.play('warn'); A.toast(r.type === 'item' ? 'ไม่อยู่ในใบนี้: ' + name(r.key) : 'ไม่ใช่สินค้าในใบนี้', null, true); }
      return true;
    }
    /** ยอดของทั้งวัน รวมที่ออกใบและตรวจแล้ว */
    const total = () => P.tally(db(), jobs(true), 'mix');
    function askDay() {
      const t = total(), l = A.order().filter((c) => t.by[c]), many = l.length > 1, n = 2 + (many ? l.length : 0), g = (c, h, v) => '<tr class="' + c + '"><td colspan="' + n + '">' + h + ' <span>' + v + ' ชิ้น</span></td></tr>';
      A.dlg('ยอดทั้งวัน ' + when(day), !t.q ? '<p class="mu">วันนี้ยังไม่มีงาน</p>' : '<p class="mu">' + t.q + ' ชิ้น ' + t.n + ' กล่อง รวมที่ออกใบและตรวจแล้ว</p><div class="pk-sc"><table class="pk-t"><thead><tr><th>สินค้า</th>' + (many ? l.map((c) => '<th class="n w">' + esc(c) + '</th>').join('') : '') + '<th class="n">รวม</th></tr></thead><tbody>' + P.layout(db(), t.rows, 'mix').map((z) => (z.zone ? g('z' + (z.from ? ' qa' : ''), zone(z), z.q) : '') + z.cats.map((c) => c.sizes.map((s) => g('g', esc(c.t) + (s.t ? ' ' + s.t : ''), s.q) + s.rows.map((r) =>
        '<tr><td>' + esc(name(r.s)) + '<small class="tk">' + esc(V.cd(r.s)) + '</small>' + whoQa(z.from, t.labs, r) + (many ? '<small class="by">' + byText(r, l) + '</small>' : '') + '</td>' + (many ? l.map((x) => '<td class="n w">' + (r.by[x] || '') + '</td>').join('') : '') + '<td class="n q">' + r.q + '</td></tr>').join('')).join('')).join('')).join('') + '</tbody></table></div><div class="row pk-go">' + btn('kcopy', 'คัดลอกตาราง') + btn('ktotp', 'พิมพ์ยอด') + '</div>', true);
    }
    function copy() {
      const t = total(), l = A.order().filter((c) => t.by[c]), many = l.length > 1;
      A.copy([['หมวด', 'ไซซ์', 'รหัส', 'สินค้า'].concat(many ? l : [], 'รวม')].concat(flat(P.layout(db(), t.rows, 'mix'), (z) => flat(z.cats, (c) => flat(c.sizes, (s) => s.rows.map((r) => [(z.zone ? z.zone + ' ' : '') + c.t, s.t, V.cd(r.s), name(r.s)].concat(many ? l.map((x) => r.by[x] || '') : [], r.q)))))).map((r) => r.join('\t')).join('\n'), 'คัดลอกแล้ว วางใน Excel ได้เลย');
    }
    /** เลขที่วางมาทำไมติ๊กไม่ได้ */
    function why(so) { const l = db().L.filter((u) => P.ordOf(u) === so || C.up(u.code) === so); return !l.length ? 'ไม่มีในระบบ' : l.every((u) => C.dead(u)) ? 'ยกเลิกหรือเลื่อน' : l.every((u) => C.dead(u) || u.st === 'done') ? 'ตรวจแล้ว' : l.every((u) => C.dead(u) || !P.open(u).length) ? 'ออกใบแล้ว' : 'ส่งวันอื่น'; }
    function paste() { A.dlg('วางเลขออเดอร์', '<textarea class="pk-tx" id="k-pa" data-typed placeholder="วางจาก Excel หรือแชทได้ บรรทัดละเลข หรือคั่นด้วยเว้นวรรค" aria-label="เลขออเดอร์"></textarea><div id="k-pm" role="status"></div><div class="row pk-go">' + btn('ktake', 'ติ๊กออเดอร์เหล่านี้', '', 'pri big') + '</div>'); $('k-pa').focus(); }
    function take() {
      const l = uniq(C.up($('k-pa').value).split(/[\s,;]+/).filter(Boolean)), m = new Map(); if (!l.length) { $('k-pa').focus(); return; } jobs().forEach((x) => uniq([P.ordOf(x.u), C.up(x.u.code)]).forEach((k) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x.u.id); }));
      const ok = l.filter((k) => m.has(k)), no = l.filter((k) => !m.has(k)); if (ok.length && !sel.size) { by = 'ord'; max = -1; } ok.forEach((k) => m.get(k).forEach((i) => sel.add(i))); paint(); if (!no.length) { A.shut(); A.toast('ติ๊กแล้ว ' + ok.length + ' ออเดอร์'); return; }
      $('k-pa').value = no.join('\n'); $('k-pm').innerHTML = (ok.length ? '<b class="ok">ติ๊กแล้ว ' + ok.length + ' ออเดอร์</b> · ' : '') + '<b class="bad">ติ๊กไม่ได้ ' + no.length + '</b><ul class="pk-wy">' + no.slice(0, 12).map((k) => '<li><span class="c">' + esc(k) + '</span> ' + why(k) + '</li>').join('') + '</ul>' + (no.length > 12 ? '<small class="mu">และอีก ' + (no.length - 12) + '</small>' : '');
    }

    const flip = (l, v) => (!v ? [] : l.includes(v) ? l.filter((x) => x !== v) : l.concat(v)), put = (f) => (x) => { f(x); paint(); };
    const act = Object.assign({
      kday: put((x) => { day = x.v; clear(); cars = []; vans = []; late = false; }), kcar: put((x) => { cars = flip(cars, x.v); }), kvan: put((x) => { vans = flip(vans, x.v); }), klate: put(() => { late = !late; }),
      kway: put((x) => { set.way = x.v; q = ''; if (!sel.size) { by = x.v; max = -1; } A.redo('pk-tool'); keep(KEY, set); }), kexp: put((x) => { if (open1.has(x.v)) open1.delete(x.v); else open1.add(x.v); }), khas: put((x) => { has = !!x.v; }), kmany: put((x) => { many = x.v; }), kmin: put((x) => { min = +x.v; }), ksort: put((x) => { sort = x.v; }),
      kby: (x) => { by = x.v; max = -1; side(); }, kmax: (x) => { max = +x.v; side(); }, ksplit: (x) => { set.split = x.v; keep(KEY, set); side(); }, kclear: put(clear), kview: () => { view = true; side(); }, ksee: (x) => see(+x.v),
      kgo: issue, kraw: () => print(sheets()), ktot: askDay, ktotp: () => { const t = total(); print([{ kind: 'mix', x: { cars: A.order().filter((c) => t.by[c]), trucks: [], day, g: 'ยอดทั้งวัน' }, labs: t.labs }]); }, kcopy: copy, kpaste: paste, ktake: take, kold: put(() => { old = !old; }),
      kopen: (x) => open(x.id), ktick: (x, b) => tick(x.s, b.getAttribute('aria-pressed') !== 'true'), kprint: (x) => print(byIds(x.id.split(' '))),
      koff: (x, b) => A.sure(b, async () => { if (await A.run((api, rev) => api.pick({ op: 'off', id: x.id }, rev), 'ยกเลิกใบแล้ว ของกลับไปรอออกใบ')) paint(); }),
      kback: (x, b) => A.sure(b, async () => { const r = P.spares(db()).find((y) => y.s === x.s); if (r && await A.run((api, rev) => api.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: [{ id: C.uid(), kind: 'back', x: {}, labs: r.labs }] }, rev), 'จดว่าคืนแล้ว ' + r.q + ' ชิ้น')) paint(); }),
    }, Ed.act);
    function change(t) {
      if (t.id === 'k-paper') { set.paper = t.value; keep(KEY, set); return true; } if (Ed.change(t)) return true; const k = t.dataset && t.dataset.ck; if (k === undefined || !keys.has(k)) return false;
      const was = sel.size; keys.get(k).forEach((i) => { if (t.checked) sel.add(i); else sel.delete(i); }); if (!was) { by = set.way; max = -1; } paint(); return true;
    }
    return { paint, act, change, input: (t) => { if (t.id === 'k-q') { q = t.value.trim(); left(); } else Ed.input(t); }, look, closed: () => { Ed.closed(); view = false; if (on) { on = ''; paint(); } }, print: (ids) => print(byIds(ids)) };
  }

  G.PickSheet = { create };
})(window);
