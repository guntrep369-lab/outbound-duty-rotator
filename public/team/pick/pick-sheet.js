/**
 * @file pick-sheet.js — แท็บใบหยิบ: เลือกขนส่งเอง แบ่งเป็นใบย่อย ออกใบ พิมพ์ หรือติ๊กในจอ · ของเกินที่ต้องคืน (กติกาแบ่งใบอยู่ใน ../scan/scan-pick.js)
 *
 * ที่นอนกับของชิ้นเล็กเป็นคนละการ์ด แต่ละการ์ดจิ้มชื่อขนส่งเองได้หลายเจ้า ไม่เกี่ยวกัน · ขนส่งที่เลือกไว้ไม่จำข้ามรอบเปิดหน้า กันของขนส่งอื่นหายไปเงียบ ๆ
 * ออกใบแล้วฐานจำไว้ งานที่มาเพิ่มจึงขึ้นเฉพาะส่วนที่ยังไม่ออก · ฐานไม่ส่งใบหยิบมา (picks = null) = ดูกับพิมพ์ยอดได้ แต่ออกใบไม่ได้
 * ในเครื่อง: wms:team:pick {paper, big, small: {part, by, max}} วิธีแบ่งใบล่าสุด · wms:team:pick:tick {ใบหยิบ: {รหัส: 1}} ที่ติ๊กไว้ในเครื่องนี้
 * PickSheet.create(A, {core(): ข้อมูลที่ PickCore ใช้}) → {paint(), act: {ปุ่ม: f(data, ปุ่ม)}, change(ช่อง) → รับไหม, input(ช่อง), look(เลขที่ยิง) → รับไหม, closed(), print([id])}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, V = G.ScanView, K = G.PickCore, Snd = G.ScanSnd, O = G.OrdCore, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase;
  const KEY = 'wms:team:pick', TICK = KEY + ':tick', NAME = { big: 'ที่นอน', small: 'ของชิ้นเล็ก' }, MAX = { big: [[4, 8, 20, 0], 'ชิ้น'], small: [[6, 12, 30, 0], 'กล่อง'] }, PART = { big: ['แยกไซซ์', 'รวมทุกไซซ์', 'ไซซ์'], small: ['แยกกล่องละชิ้นกับหลายชิ้น', 'รวมกัน', 'กล่อง'] };
  const PAPER = { a4: ['A4', '210mm 297mm', 10], tall: ['ป้าย 100×150', '100mm 150mm', 4], wide: ['ป้าย 150×100', '150mm 100mm', 4] };

  function create(A, o) {
    const db = () => A.db, root = D.documentElement, d = (k, v) => ' data-' + k + '="' + esc(v) + '"', chip = (a, on, t, x, off) => '<button type="button" class="btn sm" data-a="' + a + '" aria-pressed="' + !!on + '"' + (x || '') + (off ? ' disabled' : '') + '>' + t + '</button>', group = (t, h) => '<div class="pk-rl" role="group" aria-label="' + t + '"><span>' + t + '</span><div>' + h + '</div></div>';
    const set = { paper: 'a4', big: { part: true, by: 'one', max: 8 }, small: { part: true, by: 'one', max: 12 } }, sel = { big: { cars: [], vans: [] }, small: { cars: [], vans: [] } }, sum = { big: false, small: false };
    let day = '', skip = new Set(), whole = false, last = null, ticks = {}, on = '', find = '', old = false, work = { big: [], small: [] };
    const load = (k) => { try { return JSON.parse(G.localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } }, keep = (k, v) => { try { G.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } };
    { const s = load(KEY); if (PAPER[s.paper]) set.paper = s.paper; ['big', 'small'].forEach((k) => { const x = s[k] || {}; if (typeof x.part === 'boolean') set[k].part = x.part; if (['one', 'car', 'van'].includes(x.by)) set[k].by = x.by; if (MAX[k][0].includes(x.max)) set[k].max = x.max; }); ticks = load(TICK); }

    const name = (s) => { const n = C.prod(db(), s).n; return n === C.plain(s) ? 'ไม่มีชื่อในไฟล์' : n; }, picks = () => (A.can.pick ? A.y.st().picks : null), when = (x) => (x === A.today() ? 'วันนี้' : C.dm(x));
    /** งานวันที่เลือก · ไม่ส่ง k = ทุกขนส่ง */
    function jobs(k, x) { const today = A.today(); if (!P.days(db(), today).includes(day)) day = today; return P.scope(db(), Object.assign({ day, today, all: whole, skip }, k ? { cars: sel[k].cars, trucks: sel[k].vans } : {}, x)); }
    const mine = (l, k) => l.filter((x) => x.items.some((i) => P.kind(db(), i.s).k === k));
    /** แบ่งใบแบบไหนจริง ๆ (เหลือเจ้าเดียวหรือไม่มีรถ ตัวเลือกบางตัวไม่มีความหมาย) */
    function how(k, l) { const cars = new Set(l.map((x) => x.u.car)), vans = new Set(l.map((x) => x.u.truck).filter(Boolean)), by = set[k].by, can = { car: cars.size > 1, van: vans.size > 1 || (vans.size > 0 && cars.size > 1) }; return { can, by: by === 'van' ? (can.van ? 'van' : can.car ? 'car' : 'one') : by === 'car' && can.car ? 'car' : 'one' }; }
    const split = (k, l) => P.plan(db(), l, k, { part: set[k].part, by: how(k, l).by, max: set[k].max, cars: A.order(), day });

    /* ══ จอ ══ */
    const zone = (z) => (z.from ? z.zone + ' <em>ไปรับที่' + (z.from === 'QA' ? 'ทีม ' : 'กอง ') + z.from + '</em>' : z.zone);
    const whoQa = (z, labs, r) => { if (!z.from) return ''; const l = P.orders(db(), labs, r.s); return '<small class="so">ออเดอร์ ' + l.slice(0, 12).map(esc).join(', ') + (l.length > 12 ? ' และอีก ' + (l.length - 12) : '') + '</small>'; };
    const byText = (r, l) => l.filter((c) => r.by[c]).map((c) => esc(c) + ' <b>' + r.by[c] + '</b>').join(' · ');
    const whose = (p) => (p.x.cars || []).map((c) => esc(c) + (c === O.VAN && (p.x.trucks || []).length ? ' (' + esc(p.x.trucks.length > 3 ? p.x.trucks.length + ' คัน' : p.x.trucks.join(', ')) + ')' : '')).join(' + ');
    /** ของในใบแบบสั้น: สองตัวที่มากสุด */
    const brief = (rows) => { const l = rows.slice().sort((a, b) => b.q - a.q); return l.slice(0, 2).map((r) => esc(name(r.s)) + (C.src(r.s) ? ' (เบิก ' + C.srcn(r.s) + ')' : '') + ' ×' + r.q).join(' · ') + (l.length > 2 ? ' และอีก ' + (l.length - 2) + ' รายการ' : ''); };
    function bar() {
      const today = A.today(), days = P.days(db(), today); if (!days.includes(day)) day = today;
      A.put('pk-bar', (days.length > 1 ? group('ส่ง', days.map((x) => chip('kday', x === day, when(x), d('k', x))).join('')) : '') + group('ดู', chip('kall', !whole, 'ยังไม่ออกใบ', d('k', '')) + chip('kall', whole, 'ทั้งวัน', d('k', '1'))) +
        btn('kskip', skip.size ? 'เว้นอยู่ ' + skip.size + ' ออเดอร์' : 'เลือกออเดอร์') + '<span class="sp"></span><label class="pk-ps">กระดาษใบหยิบ <select id="k-paper" class="day">' + Object.keys(PAPER).map((k) => '<option value="' + k + '"' + (k === set.paper ? ' selected' : '') + '>' + PAPER[k][0] + '</option>').join('') + '</select></label>');
    }
    /** สินค้าที่ชื่อไม่บอกว่าเป็นที่นอนหรือของชิ้นเล็ก ถามครั้งเดียว ฐานจำไว้ */
    function asks(list) {
      const l = picks() ? P.unsure(db(), list) : [];
      A.put('pk-ask', !l.length ? '' : '<section class="pan pk-l"><h3>ชื่อไม่บอกว่าเป็นที่นอนหรือของชิ้นเล็ก <b>' + l.length + '</b><small>' + (A.lead ? 'เลือกครั้งเดียว จำไว้ให้ · ' : 'ให้หัวหน้าเลือก · ') + 'ตอนนี้อยู่ในใบที่นอน</small></h3>' + l.map((s) => '<div class="pk-r"><span><b>' + esc(name(s)) + '</b> <span class="tk">' + esc(s) + '</span></span>' + (A.lead ? btn('kkind', 'ที่นอน', d('s', s) + d('k', 'big')) + btn('kkind', 'ของชิ้นเล็ก', d('s', s) + d('k', 'small')) : '') + '</div>').join('') + '</section>');
    }
    function table(k, t, l) {
      const many = l.length > 1, n = 2 + (many ? l.length : 0), g = (c, h, q) => '<tr class="' + c + '"><td colspan="' + n + '">' + h + ' <span>' + q + ' ชิ้น</span></td></tr>';
      return '<table class="pk-t"><thead><tr><th>สินค้า</th>' + (many ? l.map((c) => '<th class="n w">' + esc(c) + '</th>').join('') : '') + '<th class="n">รวม</th></tr></thead><tbody>' + P.layout(db(), t.rows, k).map((z) => (z.zone ? g('z' + (z.from ? ' qa' : ''), zone(z), z.q) : '') + z.cats.map((c) => c.sizes.map((s) => g('g', esc(c.t) + (s.t ? ' ' + s.t : ''), s.q) + s.rows.map((r) =>
        '<tr><td><button type="button" class="lk" data-a="ksku"' + d('s', r.s) + '>' + esc(name(r.s)) + '</button><small class="tk">' + esc(V.cd(r.s)) + '</small>' + whoQa(z, t.labs, r) + (many ? '<small class="by">' + byText(r, l) + '</small>' : '') + '</td>' + (many ? l.map((x) => '<td class="n w">' + (r.by[x] || '') + '</td>').join('') : '') + '<td class="n q">' + r.q + '</td></tr>').join('')).join('')).join('')).join('') + '</tbody></table>';
    }
    /** ใบที่ PDF ยังไม่มา จะยังพิมพ์ใบปะหน้าไม่ได้ ออกใบไปหยิบก่อนได้ */
    const pdfs = (labs, W) => Object.keys(labs).filter((id) => { const f = W.get(id); return f && (f.o.car === 'KEX' || f.o.car === 'Best') && !O.sheets(A.view().page.get(C.up(f.b.u.code))); }).length;
    function card(k) {
      const all = mine(jobs(null), k), n = {}; all.forEach((x) => { n[x.u.car] = (n[x.u.car] || 0) + 1; }); const S = sel[k]; S.cars = S.cars.filter((c) => n[c]);
      const vn = Array.from(new Set(all.filter((x) => x.u.truck && (!S.cars.length || S.cars.includes(x.u.car))).map((x) => x.u.truck))).sort(P.vanSort); S.vans = S.cars.includes(O.VAN) ? S.vans.filter((v) => vn.includes(v)) : [];
      const l = mine(jobs(k), k), t = P.tally(db(), l, k), h = how(k, l), rec = !whole && !!picks(), x = d('k', k), sh = work[k] = t.q ? split(k, l) : [], W = K.where(A.view()), cars = O.CARS.concat(Object.keys(n).filter((c) => !O.CARS.includes(c)));
      if (!all.length) { A.put('pk-' + k, '<h3>' + NAME[k] + '</h3><p class="emp">' + (skip.size ? 'ออเดอร์ที่เหลือถูกเว้นไว้ทั้งหมด' : whole ? 'วันที่เลือกไม่มีของชุดนี้' : db().L.some((u) => u.day >= A.today()) ? 'ไม่มีของรอออกใบ ไฟล์ใหม่เข้ามาจะขึ้นที่นี่เอง' : 'ยังไม่มีงานวันนี้' + (A.can.send ? ' <a class="btn sm" href="../files/' + G.TeamGate.q() + '">วางไฟล์</a>' : '')) + '</p>'); return; }
      A.put('pk-' + k, '<h3>' + NAME[k] + ' <b>' + t.q + ' ชิ้น</b><small>จาก ' + t.n + ' ใบปะหน้า</small></h3><div class="pk-set">' +
        group('ขนส่ง', chip('kcar', !S.cars.length, 'ทุกขนส่ง', x + d('v', '')) + cars.map((c) => chip('kcar', S.cars.includes(c), esc(c) + ' <b>' + (n[c] || 0) + '</b>', x + d('v', c), !n[c])).join('')) +
        (vn.length > 1 && S.cars.includes(O.VAN) ? group('คันรถ', chip('kvan', !S.vans.length, 'ทุกคัน', x + d('v', '')) + vn.map((v) => chip('kvan', S.vans.includes(v), esc(v), x + d('v', v))).join('')) : '') +
        (h.can.car || h.can.van ? group('ใบหยิบ', chip('kby', h.by === 'one', h.can.car ? 'รวมใบเดียวกัน' : 'รวมทุกคัน', x + d('v', 'one')) + (h.can.car ? chip('kby', h.by === 'car', 'แยกใบตามขนส่ง', x + d('v', 'car')) : '') + (h.can.van ? chip('kby', h.by === 'van', 'แยกทีละคัน', x + d('v', 'van')) : '')) : '') +
        group(PART[k][2], [true, false].map((v) => chip('kpart', set[k].part === v, PART[k][v ? 0 : 1], x + d('v', v ? 1 : ''))).join('')) + group('ใบละไม่เกิน', MAX[k][0].map((v) => chip('kmax', set[k].max === v, v ? v + ' ' + MAX[k][1] : 'ไม่จำกัด', x + d('v', v))).join('')) + '</div>' +
        '<table class="pk-s"><tbody>' + sh.map((s, i) => { const rows = P.rowsOf(db(), s), w = pdfs(s.labs, W); return '<tr><td><b>' + esc(s.x.g) + '</b><small>' + brief(rows) + '</small><small class="by">' + whose(s) + '</small>' + (w ? '<small class="wr">รอ PDF ' + w + ' ใบ</small>' : '') + '</td><td class="w">' + whose(s) + '</td><td class="n"><b>' + P.sumOf(rows) + '</b> ชิ้น<small>' + Object.keys(s.labs).length + ' ใบปะหน้า</small></td>' + (rec ? '<td class="n ac">' + btn('kgo', 'ออกใบนี้', x + d('i', i)) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table>' +
        '<div class="ft">' + btn(rec ? 'kgo' : 'kraw', (rec ? 'ออกใบหยิบ ' : 'พิมพ์ยอด ') + sh.length + ' ใบ', x, 'pri') + '<span class="sp"></span><button type="button" class="lk" data-a="ksum"' + x + ' aria-expanded="' + sum[k] + '">' + (sum[k] ? 'ซ่อนยอดตามสินค้า' : 'ยอดตามสินค้า') + '</button>' + (sum[k] ? btn('kcopy', 'คัดลอกตาราง', x) : '') + '</div>' + (sum[k] ? table(k, t, A.order().filter((c) => t.by[c])) : ''));
    }
    const got = (p, rows) => { const t = ticks[p.id] || {}; return rows.filter((r) => t[r.s]).length; };
    function made() {
      const today = A.today(), all = (picks() || []).filter((p) => p.kind !== 'back'), l = all.filter((p) => old || C.dayOf(p.at) === today), more = all.length - all.filter((p) => C.dayOf(p.at) === today).length, S = all.length ? o.core() : null;
      A.put('pk-made', !all.length ? '' : '<section class="pan pk-l"><h3>ออกใบแล้ว' + (more ? '<span class="sp"></span><button type="button" class="lk" data-a="kold">' + (old ? 'ดูเฉพาะวันนี้' : 'ใบของวันก่อน ' + more + ' ใบ') + '</button>' : '') + '</h3>' + (!l.length ? '<p class="emp">วันนี้ยังไม่ได้ออกใบหยิบ</p>' : '<table class="pk-m"><thead><tr><th>เลขใบหยิบ</th><th>รายการ</th><th>ขนส่ง</th><th class="n">ชิ้น</th><th>ใบปะหน้า</th><th>ออกเมื่อ</th><th></th></tr></thead><tbody>' + l.map((p) => {
        const at = C.dayOf(p.at), id = d('id', p.id), time = (at === today ? '' : C.dm(at) + ' ') + C.hm(p.at); if (p.off) return '<tr class="off"><td class="c">' + P.num(p) + '</td><td>' + esc(P.title(p)) + '</td><td>' + whose(p) + '</td><td></td><td>ยกเลิกใบแล้ว</td><td>' + time + '</td><td></td></tr>';
        const rows = P.rowsOf(db(), p), n = got(p, rows), r = K.read(S, p);
        return '<tr><td class="c">' + P.num(p) + '</td><td class="ti">' + esc(P.title(p)) + '<small>' + brief(rows) + '</small></td><td class="ca">' + whose(p) + '</td><td class="n">' + P.sumOf(rows) + '</td><td class="la">' + (!r.all ? '<span class="t">ไม่มีใบให้พิมพ์</span>' : '<span class="t' + (r.out === r.all ? ' ok' : r.out ? ' cu' : '') + '">พิมพ์แล้ว ' + r.out + '/' + r.all + '</span>') + (r.n.pdf ? ' <span class="t wr">รอ PDF ' + r.n.pdf + '</span>' : '') + (r.n.poor ? ' <span class="t wr">ข้อมูลไม่ครบ ' + r.n.poor + '</span>' : '') + (r.n.off ? ' <span class="t bad">ยกเลิก ' + r.n.off + '</span>' : '') + '</td><td class="at">' + time + (p.by && A.own ? '<small>' + esc(p.by) + '</small>' : '') + '</td><td class="ac"><div class="row">' +
          (A.own ? btn('kopen', n ? (n === rows.length ? 'หยิบครบแล้ว' : 'หยิบแล้ว ' + n + '/' + rows.length) : 'ติ๊กในจอ', id) : '') + btn('kprint', 'พิมพ์', id) + (A.own || p.by !== 'คลัง' ? btn('koff', 'ยกเลิกใบ', id) : '') + '</div></td></tr>';
      }).join('') + '</tbody></table>') + '</section>');
    }
    const ST = { cancel: 'ยกเลิก', post: 'เลื่อน', chg: 'ของเปลี่ยน' };
    function backs() {
      const l = A.own && picks() ? P.spares(db()) : [];
      A.put('pk-back', !l.length ? '' : '<section class="pan pk-l"><h3>ของเกิน คืนที่เก็บ <b>' + l.length + '</b><small>ออกใบหยิบไปแล้ว แต่ใบไม่ใช้</small></h3>' + l.map((r) => '<div class="pk-r"><b class="num">' + r.q + ' ชิ้น</b><span>' + esc(name(r.s)) + (C.src(r.s) ? ' <b class="t bad">คืน' + (C.src(r.s) === 'QA' ? 'ทีม ' : 'กอง ') + C.srcn(r.s) + '</b>' : '') + '<small class="mu">' + r.why.slice(0, 4).map((w) => { const u = C.byId(db(), w.id); return ST[w.st] + ' ' + esc(u.so || u.code); }).join(' · ') + (r.why.length > 4 ? ' และอีก ' + (r.why.length - 4) + ' ใบ' : '') + '</small></span>' + btn('kback', 'คืนแล้ว', d('s', r.s)) + '</div>').join('') + '</section>');
    }
    function paint() { bar(); asks(jobs(null)); card('big'); card('small'); made(); backs(); }

    /* ══ พิมพ์ใบหยิบ ══ */
    /** ใบปะหน้าที่ต้องรอแพ็กรวมกับที่นอน (ใบเดียวมีทั้งสองชุด) → เลขออเดอร์ */
    const pair = (p) => (p.no ? Array.from(new Set(Object.keys(p.labs).filter((id) => K.mate(picks(), p, id)).map((id) => { const u = C.byId(db(), id); return u ? u.so || u.code : id; }))) : []);
    /** ใบหยิบหนึ่งใบบนกระดาษ · บาร์โค้ดเลขใบหยิบมุมขวา ยิงที่จุดพิมพ์ · หัวตารางพิมพ์ซ้ำทุกหน้า */
    function page(p) {
      const rows = P.rowsOf(db(), p), l = p.x.cars || [], cols = l.length > 1 && set.paper !== 'tall', w = 4 + (cols ? l.length : 0), all = {}, no = P.num(p), mix = pair(p); rows.forEach((r) => l.forEach((c) => { all[c] = (all[c] || 0) + (r.by[c] || 0); }));
      const g = (c, h, q) => '<tr class="' + c + '"><td colspan="' + w + '">' + h + ' <span>' + q + '</span></td></tr>';
      return '<table class="pk-pp"><thead><tr class="t"><td colspan="' + w + '"><div><div><b>' + esc(P.title(p)) + '</b><strong>' + (whose(p) || '–') + '</strong><p>ส่ง ' + C.dm(p.x.day) + ' · <b>' + P.sumOf(rows) + ' ชิ้น</b> · ' + Object.keys(p.labs).length + ' ใบปะหน้า' + (l.length > 1 ? ' · ' + l.map((c) => esc(c) + ' ' + all[c]).join(' · ') : '') + (p.at ? ' · ออกใบ ' + C.hm(p.at) : '') + '</p></div>' + (no ? '<figure>' + G.ScanKey.bar(no) + '<figcaption>' + no + '</figcaption></figure>' : '<em>ยอดรวม</em>') + '</div></td></tr>' +
        '<tr class="h"><th></th><th>รหัส</th><th>สินค้า</th>' + (cols ? l.map((c) => '<th class="q1">' + esc(c) + '</th>').join('') : '') + '<th class="q">รวม</th></tr></thead><tbody>' +
        P.layout(db(), rows, p.kind).map((z) => (z.zone ? g('z' + (z.from ? ' qa' : ''), zone(z), z.q) : '') + z.cats.map((c) => c.sizes.map((s) => g('g', esc(c.t) + (s.t ? ' ' + s.t : ''), s.q) + s.rows.map((r) => '<tr><td class="bx"><i></i></td><td class="cd">' + esc(V.cd(r.s)) + '</td><td>' + esc(name(r.s)) + whoQa(z, p.labs, r) + (l.length > 1 && !cols ? '<small>' + byText(r, l) + '</small>' : '') + '</td>' + (cols ? l.map((x) => '<td class="q1">' + (r.by[x] || '') + '</td>').join('') : '') + '<td class="q">' + r.q + '</td></tr>').join('')).join('')).join('')).join('') +
        (mix.length ? '<tr class="nt"><td colspan="' + w + '">ไปแพ็กรวมกับที่นอน ใบปะหน้าออกที่ใบหยิบที่นอน: ' + mix.map(esc).join(', ') + '</td></tr>' : '') + (no ? '<tr class="nt"><td colspan="' + w + '">หยิบครบแล้ว ยิงบาร์โค้ดมุมบนที่จุดพิมพ์ ใบปะหน้าจะออกมาเอง</td></tr>' : '') + '</tbody></table>';
    }
    function print(list) {
      if (!list.length) return; const p = PAPER[set.paper], e = $('k-print'); $('k-page').textContent = '@media print{@page{size:' + p[1] + ';margin:' + p[2] + 'mm;' + (list.length > 1 ? '' : '@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font-size:' + (p[2] > 5 ? 9 : 6) + 'pt}') + '}}'; e.className = 'pk-print ' + set.paper; e.innerHTML = list.map(page).join(''); root.dataset.sheet = 'pick';
      let live = true; const end = () => { if (!live) return; live = false; G.removeEventListener('afterprint', end); if (root.dataset.sheet === 'pick') delete root.dataset.sheet; $('k-page').textContent = ''; }; G.addEventListener('afterprint', end); setTimeout(end, 12e4); G.print();
    }

    /* ══ กล่อง ══ */
    const byIds = (ids) => (picks() || []).filter((p) => ids.includes(p.id) && !p.off).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.no - b.no));
    async function issue(x, b) {
      const all = split(x.k, mine(jobs(x.k), x.k)), list = x.i === undefined ? all : work[x.k][x.i] ? [work[x.k][x.i]] : []; if (!list.length) return; const key = JSON.stringify(list);
      if (!last || last.key !== key) last = { key, sheets: list.map((s) => Object.assign({ id: C.uid() }, s)) };      // เน็ตหลุดตอนรอ กดซ้ำใช้เลขเดิม ไม่ออกซ้อน
      b.disabled = true; const r = await A.run((api, rev) => api.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: last.sheets }, rev)); b.disabled = false; if (!r) { A.y.flush(); return; }
      const l = byIds(last.sheets.map((s) => s.id)); last = null; A.stale(); paint(); if (!l.length) return;
      A.dlg('ออกใบ' + NAME[x.k] + 'แล้ว' + (l.length > 1 ? ' ' + l.length + ' ใบ' : ''), '<div class="pk-sc">' + l.map((p) => { const rows = P.rowsOf(db(), p); return '<div class="pk-r"><span class="c">' + P.num(p) + '</span><span>' + esc(P.title(p)) + '<small class="mu">' + whose(p) + ' · ' + P.sumOf(rows) + ' ชิ้น</small></span>' + (A.own ? btn('kopen', 'ติ๊กในจอ', d('id', p.id)) : '') + '</div>'; }).join('') + '</div><div class="row pk-go">' + btn('kprint', 'พิมพ์ใบหยิบ' + (l.length > 1 ? 'ทั้ง ' + l.length + ' ใบ' : ''), d('id', l.map((p) => p.id).join(' ')), 'pri big') + '</div>');
    }
    const tickHead = (p, rows) => { const n = got(p, rows); return n === rows.length ? '<b class="ok">หยิบครบแล้ว</b> เอา ' + P.num(p) + ' ไปยิงที่จุดพิมพ์' : 'หยิบแล้ว <b>' + n + '</b> จาก ' + rows.length + ' รายการ'; };
    /** ใบหยิบในจอ: แตะแถว หรือยิงสินค้า = ติ๊กว่าหยิบแล้ว */
    function open(id) {
      const p = byIds([id])[0]; if (!p) return false; const rows = P.rowsOf(db(), p), l = p.x.cars || [], t = ticks[id] || {}, mix = pair(p);
      A.dlg('<span class="c">' + P.num(p) + '</span> ' + esc(P.title(p)) + ' <small class="mu">' + whose(p) + '</small>', '<div class="pk-kh" id="k-n" role="status">' + tickHead(p, rows) + '</div>' + P.layout(db(), rows, p.kind).map((z) => (z.zone ? '<h3 class="pk-z' + (z.from ? ' qa' : '') + '">' + zone(z) + '</h3>' : '') + z.cats.map((c) => c.sizes.map((s) => '<h4 class="pk-g">' + esc(c.t) + (s.t ? ' ' + s.t : '') + '</h4>' + s.rows.map((r) =>
        '<button type="button" class="pk-k" data-a="ktick"' + d('s', r.s) + ' aria-pressed="' + !!t[r.s] + '"><i></i><span><b>' + esc(name(r.s)) + '</b><small class="tk">' + esc(V.cd(r.s)) + '</small>' + whoQa(z, p.labs, r) + (l.length > 1 ? '<small>' + byText(r, l) + '</small>' : '') + '</span><em>' + r.q + '</em></button>').join('')).join('')).join('')).join('') + (mix.length ? '<p class="mu">ไปแพ็กรวมกับที่นอน: ' + mix.map(esc).join(', ') + '</p>' : '') + '<div class="row pk-go">' + btn('kprint', 'พิมพ์ใบหยิบ', d('id', id)) + '</div>', true);
      on = id; return true;
    }
    function tick(s, v) {
      const p = byIds([on])[0]; if (!p) return; const t = ticks[on] = ticks[on] || {}, b = Array.from($('dlg').querySelectorAll('.pk-k')).find((x) => x.dataset.s === s); if (v) t[s] = 1; else delete t[s];
      if (b) { b.setAttribute('aria-pressed', !!v); if (v) b.scrollIntoView({ block: 'nearest' }); } $('k-n').innerHTML = tickHead(p, P.rowsOf(db(), p)); const live = (picks() || []).map((x) => x.id); Object.keys(ticks).forEach((i) => { if (!live.includes(i)) delete ticks[i]; }); keep(TICK, ticks);
    }
    /** ยิงตอนอยู่แท็บนี้: เลขใบหยิบ = เปิดมาติ๊ก · เปิดอยู่แล้วยิงของ = ติ๊กแถวนั้น */
    function look(code) {
      const s = P.seek(picks(), code); if (s !== undefined) { if (!s || s.off || !open(s.id)) { Snd.play('warn'); A.toast(s ? 'ใบหยิบนี้ยกเลิกแล้ว' : 'ไม่พบใบหยิบนี้', null, true); } else Snd.play('open'); return true; }
      if (!on || !$('k-n')) return false; const r = C.resolve(db(), code), p = byIds([on])[0], rows = p ? P.rowsOf(db(), p) : [], row = r.type === 'item' && rows.find((x) => x.s === r.key), own = !row && r.type === 'item' ? rows.filter((x) => C.src(x.s) && C.plain(x.s) === r.key).map((x) => C.srcn(x.s)) : [];
      if (own.length) { Snd.play('warn'); A.toast('ตัวนี้ต้องเบิกจาก ' + own.join(' และ ') + ' รับของแล้วแตะติ๊กที่แถวเอง', null, true); return true; }      // บาร์โค้ดเหมือนของใหม่ การยิงบอกไม่ได้ว่ามาจากไหน
      if (row) { const was = (ticks[on] || {})[r.key]; tick(r.key, true); Snd.play('ok', 0); A.toast((was ? 'ติ๊กไว้แล้ว ' : 'หยิบ ' + row.q + ' ชิ้น ') + name(r.key)); } else { Snd.play('warn'); A.toast(r.type === 'item' ? 'ไม่อยู่ในใบนี้: ' + name(r.key) : 'ไม่ใช่สินค้าในใบนี้', null, true); }
      return true;
    }
    /** สินค้านี้มาจากใบไหนบ้าง + ย้ายไปอีกการ์ด */
    function askSku(s) {
      const l = jobs(null).filter((x) => x.items.some((i) => i.s === s)), k = P.kind(db(), s).k;
      A.dlg(esc(name(s)) + (C.src(s) ? ' (เบิก ' + C.srcn(s) + ')' : ''), '<p class="tk">' + esc(V.cd(s)) + '</p>' + (A.lead && picks() ? group('อยู่ในใบ', ['big', 'small'].map((y) => chip('kkind', y === k, NAME[y], d('s', C.plain(s)) + d('k', y))).join('')) : '') +
        '<div class="pk-sc">' + l.slice(0, 80).map((x) => '<div class="pk-r"><span class="c">' + esc(x.u.so || x.u.code) + (x.u.lab ? ' ' + esc(x.u.lab) : '') + '</span><span class="mu">' + esc(x.u.car) + (x.u.truck ? ' ' + esc(x.u.truck) : '') + '</span><b class="num">' + x.items.find((i) => i.s === s).q + '</b></div>').join('') + (l.length > 80 ? '<p class="mu">และอีก ' + (l.length - 80) + ' ใบ</p>' : '') + '</div>');
    }
    /** ออเดอร์ทั้งหมดของวันที่เลือก (ไม่สนว่าเว้นไว้ไหม) → [{so, car, i: ของในออเดอร์}] */
    function orders() { const M = new Map(); jobs(null, { skip: null }).forEach((x) => { const so = P.ordOf(x.u); if (!M.has(so)) M.set(so, { so, car: x.u.truck || x.u.car, i: {} }); x.items.forEach((i) => { const m = M.get(so).i; m[i.s] = (m[i.s] || 0) + i.q; }); }); return Array.from(M.values()).sort((a, b) => P.vanSort(a.car, b.car) || P.vanSort(a.so, b.so)); }
    const skipN = (all) => { $('k-sn').textContent = 'หยิบ ' + all.filter((x) => !skip.has(x.so)).length + ' จาก ' + all.length + ' ออเดอร์'; };
    function drawSkip() {
      const s = C.up(find), all = orders(), l = !s ? all : all.filter((x) => C.up(x.so).includes(s) || C.up(x.car).includes(s) || Object.keys(x.i).some((i) => i.includes(s) || C.up(name(i)).includes(s))); skipN(all);
      $('k-sl').innerHTML = l.slice(0, 120).map((x) => '<label class="pk-r"><input type="checkbox" data-kso="' + esc(x.so) + '"' + (skip.has(x.so) ? '' : ' checked') + '><span><span class="c">' + esc(x.so) + '</span> ' + esc(x.car) + '<small class="mu">' + Object.keys(x.i).map((i) => esc(name(i)) + (C.src(i) ? ' (เบิก ' + C.srcn(i) + ')' : '') + ' ×' + x.i[i]).join(' · ') + '</small></span></label>').join('') + (l.length > 120 ? '<p class="mu">แสดง 120 จาก ' + l.length + ' พิมพ์หาเพื่อดูตัวที่เหลือ</p>' : l.length ? '' : '<p class="mu">ไม่พบ</p>');
    }
    function askSkip() { find = ''; A.dlg('หยิบออเดอร์ไหนบ้าง', '<input class="day pk-q" id="k-sq" data-typed type="search" autocomplete="off" placeholder="หาเลขออเดอร์ คันรถ หรือสินค้า" aria-label="หาออเดอร์"><div class="row"><span id="k-sn" role="status"></span><span class="sp"></span>' + btn('kevery', 'เอาทั้งหมด') + btn('knone', 'ไม่เอาเลย') + '</div><div class="pk-sc" id="k-sl"></div><div class="row pk-go">' + btn('dx', 'เสร็จ', '', 'pri') + '</div>', true); drawSkip(); }
    function copy(k) {
      const t = P.tally(db(), jobs(k), k), l = A.order().filter((c) => t.by[c]), many = l.length > 1, flat = (a, f) => a.reduce((z, x) => z.concat(f(x)), []);
      A.copy([['หมวด', 'ไซซ์', 'รหัส', 'สินค้า'].concat(many ? l : [], 'รวม')].concat(flat(P.layout(db(), t.rows, k), (z) => flat(z.cats, (c) => flat(c.sizes, (s) => s.rows.map((r) => [(z.zone ? z.zone + ' ' : '') + c.t, s.t, V.cd(r.s), name(r.s)].concat(many ? l.map((x) => r.by[x] || '') : [], r.q)))))).map((r) => r.join('\t')).join('\n'), 'คัดลอกแล้ว วางใน Excel ได้เลย');
    }

    const flip = (l, v) => (!v ? [] : l.includes(v) ? l.filter((x) => x !== v) : l.concat(v)), save = () => { keep(KEY, set); paint(); };
    const act = {
      kcar: (x) => { sel[x.k].cars = flip(sel[x.k].cars, x.v); paint(); }, kvan: (x) => { sel[x.k].vans = flip(sel[x.k].vans, x.v); paint(); }, kday: (x) => { day = x.k; ['big', 'small'].forEach((k) => { sel[k] = { cars: [], vans: [] }; }); paint(); }, kall: (x) => { whole = !!x.k; paint(); },
      kby: (x) => { set[x.k].by = x.v; save(); }, kpart: (x) => { set[x.k].part = !!x.v; save(); }, kmax: (x) => { set[x.k].max = +x.v; save(); }, ksum: (x) => { sum[x.k] = !sum[x.k]; paint(); }, kold: () => { old = !old; paint(); },
      kgo: issue, kraw: (x) => print(split(x.k, mine(jobs(x.k), x.k))), kopen: (x) => open(x.id), ktick: (x, b) => tick(x.s, b.getAttribute('aria-pressed') !== 'true'), kprint: (x) => print(byIds(x.id.split(' '))), ksku: (x) => askSku(x.s), kcopy: (x) => copy(x.k),
      koff: (x, b) => A.sure(b, async () => { if (await A.run((api, rev) => api.pick({ op: 'off', id: x.id }, rev), 'ยกเลิกใบแล้ว ของกลับไปรอออกใบ')) paint(); }),
      kkind: async (x) => { A.shut(); if (await A.run((api, rev) => api.pick({ op: 'kind', s: x.s, k: x.k }, rev), 'จำไว้แล้ว อยู่ใบ' + NAME[x.k])) paint(); },
      kback: (x, b) => A.sure(b, async () => { const r = P.spares(db()).find((y) => y.s === x.s); if (r && await A.run((api, rev) => api.pick({ op: 'new', sn: 'หน้าหยิบของ', sheets: [{ id: C.uid(), kind: 'back', x: {}, labs: r.labs }] }, rev), 'จดว่าคืนแล้ว ' + r.q + ' ชิ้น')) paint(); }),
      kskip: askSkip, kevery: () => { orders().forEach((x) => skip.delete(x.so)); drawSkip(); paint(); }, knone: () => { orders().forEach((x) => skip.add(x.so)); drawSkip(); paint(); },
    };
    const change = (t) => { if (t.id === 'k-paper') { set.paper = t.value; keep(KEY, set); return true; } if (t.dataset && t.dataset.kso !== undefined) { if (t.checked) skip.delete(t.dataset.kso); else skip.add(t.dataset.kso); skipN(orders()); paint(); return true; } return false; };
    return { paint, act, change, input: (t) => { if (t.id === 'k-sq') { find = t.value.trim(); drawSkip(); } }, look, closed: () => { if (on) { on = ''; paint(); } }, print: (ids) => print(byIds(ids)) };
  }

  G.PickSheet = { create };
})(window);
