/**
 * @file scan-sheet.js — แท็บหยิบของ: ขนส่งไหนต้องหยิบอะไรกี่ชิ้น · ออกใบ พิมพ์ หรือติ๊กในจอ · ของเกินที่ต้องคืน (กติกาอยู่ใน scan-pick.js)
 *
 * ที่นอนกับของชิ้นเล็กแยกใบเสมอ แต่ละชุดเลือกเองว่ารวมทุกขนส่ง แยกขนส่ง หรือแยกทีละคัน · เลือกขนส่ง คันรถ วันส่ง และเว้นออเดอร์ได้
 * ออกใบแล้วฐานจำไว้ งานที่มาเพิ่มจึงขึ้นเฉพาะส่วนที่ยังไม่ออก · ฐานรุ่นเก่ายังไม่มีส่วนนี้ (picks = null) ดูกับพิมพ์ได้ แต่ไม่จำ
 * ในเครื่อง: wms:team:scan:pick {mode, paper} วิธีแบ่งใบกับกระดาษที่ใช้ล่าสุด · ที่ติ๊กไว้อยู่ในเครื่องที่ติ๊ก (A.box 'ticks')
 * ScanSheet.create(A) → {paint(), act(ชื่อ, ปุ่ม) → รับไหม, look(เลขที่ยิง) → รับไหม, news() → กี่เรื่องใหม่หลังออกใบ, closed(), off()}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, V = G.ScanView, Snd = G.ScanSnd, esc = V.esc;
  const KEY = 'wms:team:scan:pick', NAME = { big: 'ที่นอน', small: 'ของชิ้นเล็ก', back: 'คืนของ' }, MODE = { one: 'รวมใบเดียว', car: 'แยกขนส่ง', van: 'แยกทีละคัน' };
  const PAPER = { a4: ['A4', '210mm 297mm', 10], tall: ['ป้าย 100×150', '100mm 150mm', 4], wide: ['ป้าย 150×100', '150mm 100mm', 4] };

  function create(A) {
    const D = G.document, $ = A.$, db = () => A.db, root = D.documentElement;
    const btn = (act, t, x, c) => '<button type="button" class="btn ' + (c || 'sm') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>', chip = (act, on, t, x) => '<button type="button" class="chip' + (on ? ' on' : '') + '" data-act="' + act + '" aria-pressed="' + !!on + '"' + (x || '') + '>' + t + '</button>';
    const put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };
    const set = { mode: { big: 'car', small: 'one' }, paper: 'a4' };
    let day = '', cars = [], vans = [], skip = new Set(), whole = false, last = null, ticks = null, on = '', find = '';
    try { const s = JSON.parse(G.localStorage.getItem(KEY) || 'null') || {}; ['big', 'small'].forEach((k) => { if (s.mode && MODE[s.mode[k]]) set.mode[k] = s.mode[k]; }); if (PAPER[s.paper]) set.paper = s.paper; } catch (e) { /* ใช้ค่าเริ่มต้น */ }
    const save = () => { try { G.localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } };
    A.box.get('ticks').then((t) => { ticks = t || {}; }, () => { ticks = {}; });

    const name = (s) => { const n = C.prod(db(), s).n; return n === C.plain(s) ? 'ไม่มีชื่อในไฟล์' : n; }, picks = () => A.y.st().picks;
    const order = () => C.byTruck(C.lanes(db(), A.CARS, A.today()), A.y.st().conf.trucks).map((l) => l.car);
    const when = (d) => (d === A.today() ? 'วันนี้' : C.dm(d));
    /** เงื่อนไขที่เลือกอยู่ (ตัดตัวที่ไม่มีงานแล้วออกเอง) */
    function now(x) {
      const today = A.today(), days = P.days(db(), today); if (!days.includes(day)) day = today;
      return Object.assign({ day, today, all: whole, cars, trucks: vans, skip }, x);
    }
    const mode = (k, list) => (set.mode[k] === 'van' && !list.some((x) => x.u.truck) ? 'car' : set.mode[k]);
    /** หัวโซนบนใบ · ของเบิกจาก QA / Return บอกด้วยว่าไปรับที่ไหน และแต่ละแถวเป็นของออเดอร์ไหน */
    const zone = (z) => (z.from ? z.zone + ' <em>ไปรับที่' + (z.from === 'QA' ? 'ทีม ' : 'กอง ') + z.from + '</em>' : z.zone), whoQa = (z, labs, r) => (!z.from ? '' : ((l) => '<small class="so">ออเดอร์ ' + l.slice(0, 12).map(esc).join(', ') + (l.length > 12 ? ' และอีก ' + (l.length - 12) : '') + '</small>')(P.orders(db(), labs, r.s)));
    const byText = (r, l) => l.filter((c) => r.by[c]).map((c) => '<span class="sc-so">' + esc(c) + ' <b>' + r.by[c] + '</b></span>').join(' · ');

    /* ══ จอ ══ */
    function bar() {
      const today = A.today(), days = P.days(db(), today), o = now(), any = P.scope(db(), Object.assign({}, o, { cars: [], trucks: [], skip: null })), n = {}; any.forEach((x) => { n[x.u.car] = (n[x.u.car] || 0) + 1; });
      cars = cars.filter((c) => n[c]); const van = any.filter((x) => x.u.truck && (!cars.length || cars.includes(x.u.car))), vn = Array.from(new Set(van.map((x) => x.u.truck))).sort(P.vanSort); vans = vans.filter((v) => vn.includes(v));
      const has = order().filter((c) => n[c]);
      put('k-bar', '<div class="sc-bar"><div class="chips" role="group" aria-label="ขนส่ง เลือกได้หลายเจ้า">' + (has.length > 1 ? chip('kcar', !cars.length, 'ทุกขนส่ง', ' data-k=""') : '') + has.map((c) => chip('kcar', cars.includes(c) || has.length === 1, esc(c) + ' <b>' + n[c] + '</b>', ' data-k="' + esc(c) + '"')).join('') + '</div>' +
        '<span class="sp"></span><div class="chips">' + chip('kall', !whole, 'ยังไม่ออกใบ', ' data-k=""') + chip('kall', whole, 'ทั้งวัน', ' data-k="1"') + '</div>' + btn('kskip', skip.size ? 'เว้นอยู่ ' + skip.size + ' ออเดอร์' : 'เลือกออเดอร์') +
        '<label class="sc-kp1">กระดาษ <select class="inp" id="k-paper">' + Object.keys(PAPER).map((k) => '<option value="' + k + '"' + (k === set.paper ? ' selected' : '') + '>' + PAPER[k][0] + '</option>').join('') + '</select></label></div>' +
        (days.length > 1 || vn.length > 1 ? '<div class="sc-bar">' + (days.length > 1 ? '<div class="chips" role="group" aria-label="วันส่ง">' + days.map((d) => chip('kday', d === o.day, 'ส่ง' + when(d), ' data-k="' + d + '"')).join('') + '</div>' : '') +
          (vn.length > 1 ? '<div class="chips" role="group" aria-label="คันรถ">' + chip('kvan', !vans.length, 'ทุกคัน', ' data-k=""') + vn.map((v) => chip('kvan', vans.includes(v), esc(v), ' data-k="' + esc(v) + '"')).join('') + '</div>' : '') + '</div>' : ''));
    }
    /** สินค้าที่ชื่อไม่บอกว่าเป็นที่นอนหรือของชิ้นเล็ก ถามครั้งเดียว ฐานจำไว้ */
    function asks(list) {
      const l = P.unsure(db(), list); if (!l.length || !picks()) { put('k-ask', ''); return; }
      put('k-ask', '<h3>ชื่อไม่บอกว่าเป็นที่นอนหรือของชิ้นเล็ก <b>' + l.length + '</b> <span>' + (A.lead ? 'เลือกครั้งเดียว จำไว้ให้ · ' : 'ให้หัวหน้าเลือก · ') + 'ตอนนี้อยู่ในใบที่นอน</span></h3>' + l.map((s) => '<div class="sc-rw"><span class="tx"><b>' + esc(name(s)) + '</b> <span class="sc-code muted">' + esc(s) + '</span></span>' + (A.lead ? '<span class="r">' + btn('kkind', 'ที่นอน', ' data-s="' + esc(s) + '" data-k="big"') + btn('kkind', 'ของชิ้นเล็ก', ' data-s="' + esc(s) + '" data-k="small"') + '</span>' : '') + '</div>').join(''));
    }
    function table(k, t, l) {
      const many = l.length > 1, n = 2 + (many ? l.length : 0), g = (c, h, q) => '<tr class="' + c + '"><td colspan="' + n + '">' + h + ' <span>' + q + ' ชิ้น</span></td></tr>';
      return '<table class="sc-t sc-k"><thead><tr><th>สินค้า</th>' + (many ? l.map((c) => '<th class="w q1">' + esc(c) + '</th>').join('') : '') + '<th class="q">รวม</th></tr></thead><tbody>' + P.layout(db(), t.rows, k).map((z) => (z.zone ? g('z' + (z.from ? ' qa' : ''), zone(z), z.q) : '') + z.cats.map((c) => c.sizes.map((s) => g('g', esc(c.t) + (s.t ? ' ' + s.t : ''), s.q) + s.rows.map((r) =>
        '<tr><td><button type="button" class="sc-kn" data-act="ksku" data-s="' + esc(r.s) + '">' + esc(name(r.s)) + '</button><small class="sc-code">' + esc(V.cd(r.s)) + '</small>' + whoQa(z, t.labs, r) + (many ? '<small class="by">' + byText(r, l) + '</small>' : '') + '</td>' + (many ? l.map((x) => '<td class="w q1">' + (r.by[x] || '') + '</td>').join('') : '') + '<td class="q">' + r.q + '</td></tr>').join('')).join('')).join('')).join('') + '</tbody></table>';
    }
    function card(k, list) {
      if (!list.length) { put('k-' + k, k === 'big' ? '<p class="muted pad">' + (skip.size ? 'ออเดอร์ที่เหลือถูกเว้นไว้ทั้งหมด' : whole ? 'ไม่มีงานวันที่เลือก' : db().L.some((u) => u.day >= A.today()) ? 'ไม่มีของรอออกใบแล้ว ไฟล์ใหม่เข้ามาจะขึ้นที่นี่เอง' : 'ยังไม่มีงานวันนี้ <a class="btn sm" href="../files/' + G.TeamGate.q() + '">วางไฟล์</a>') + '</p>' : ''); return; }
      const t = P.tally(db(), list, k), m = mode(k, list), n = t.q ? P.split(db(), list, k, m, order(), day).length : 0, van = list.some((x) => x.u.truck), rec = !whole && picks(), x = ' data-k="' + k + '"';
      put('k-' + k, '<h3>' + NAME[k] + (t.q ? ' <b>' + t.q + ' ชิ้น</b> <span>จาก ' + t.n + ' ใบปะหน้า</span>' + btn('kcopy', 'คัดลอกตาราง', x, 'sm sc-kcp') : '') + '</h3>' + (!t.q ? '<p class="muted pad">' + (whole ? 'ไม่มีของชุดนี้' : 'ไม่มีของรอออกใบ') + '</p>' :
        '<div class="sc-ktop"><div class="chips" role="group" aria-label="แบ่งใบ' + NAME[k] + '">' + ['one', 'car'].concat(van ? ['van'] : []).map((y) => chip('kmode', y === m, MODE[y], x + ' data-m="' + y + '"')).join('') + '</div>' + btn(rec ? 'kgo' : 'kraw', (rec ? 'ออกใบหยิบ' : 'พิมพ์ยอด') + (n > 1 ? ' ' + n + ' ใบ' : ''), x, 'pri big') + '</div>' + table(k, t, order().filter((c) => t.by[c]))));
    }
    const title = (p) => (p.no ? 'ใบที่ ' + p.no + ' ' : '') + NAME[p.kind], whose = (p) => (p.x.cars || []).map((c) => esc(c) + (c === 'รถบริษัท' && (p.x.trucks || []).length ? ' (' + esc(p.x.trucks.join(', ')) + ')' : '')).join(' + ');
    const got = (p, rows) => { const t = (ticks || {})[p.id] || {}; return rows.filter((r) => t[r.s]).length; };
    function made() {
      const l = (picks() || []).filter((p) => p.kind !== 'back'), today = A.today();
      put('k-done', !l.length ? '' : '<h3>ออกใบแล้ว <span>3 วันล่าสุด</span></h3>' + l.map((p) => { const d = C.dayOf(p.at), rows = p.off ? [] : P.rowsOf(db(), p), n = got(p, rows), id = ' data-id="' + p.id + '"';
        return '<div class="sc-rw' + (p.off ? ' sc-koff' : '') + '"><span class="tx"><b>' + title(p) + '</b> ' + whose(p) + '<small>' + (d === today ? '' : C.dm(d) + ' ') + C.hm(p.at) + (p.sn ? ' ' + esc(p.sn) : '') + (p.off ? ' ยกเลิกแล้ว' : ' · ' + P.sumOf(rows) + ' ชิ้น') + '</small></span>' + (p.off ? '' : '<span class="r">' + btn('kopen', n ? n === rows.length ? 'ติ๊กครบแล้ว' : 'ติ๊กแล้ว ' + n + '/' + rows.length : 'ติ๊กในจอ', id) + btn('kprint', 'พิมพ์', id) + btn('koff', 'ยกเลิกใบ', id) + '</span>') + '</div>'; }).join(''));
    }
    const ST = { cancel: 'ยกเลิก', post: 'เลื่อน', chg: 'ของเปลี่ยน' };
    function backs() {
      const l = picks() ? P.spares(db()) : [];
      put('k-back', !l.length ? '' : '<h3>ของเกิน คืนที่เก็บ <b>' + l.length + '</b> <span>ออกใบหยิบไปแล้ว แต่ใบไม่ใช้</span></h3>' + l.map((r) => '<div class="sc-rw"><b class="num">' + r.q + ' ชิ้น</b><span class="tx">' + esc(name(r.s)) + (C.src(r.s) ? ' <b class="sc-qa">คืน' + (C.src(r.s) === 'QA' ? 'ทีม ' : 'กอง ') + C.srcn(r.s) + '</b>' : '') + '<small>' + r.why.slice(0, 4).map((w) => { const u = C.byId(db(), w.id); return ST[w.st] + ' <button type="button" class="sc-lk sc-code" data-story="' + esc(w.id) + '">' + esc(u.code) + '</button>'; }).join(' · ') + (r.why.length > 4 ? ' และอีก ' + (r.why.length - 4) + ' ใบ' : '') + '</small></span><span class="r">' + btn('kback', 'คืนแล้ว', ' data-s="' + esc(r.s) + '"') + '</span></div>').join(''));
    }
    function paint() { bar(); const l = P.scope(db(), now()); asks(l); card('big', l); card('small', l); made(); backs(); }

    /** ใบใหม่ / ของเพิ่มที่มาหลังออกใบครั้งล่าสุดของวันนี้ + ของเกินที่ยังไม่คืน */
    function news() {
      const today = A.today(), p = (picks() || []).filter((x) => !x.off && x.kind !== 'back' && C.dayOf(x.at) === today); if (!p.length) return 0; const t = Math.max.apply(null, p.map((x) => C.ms(x.at)));
      return db().L.filter((u) => (u.day <= today && ((u.in_at && C.ms(u.in_at) > t) || u.items.some((i) => u.pk && u.pk[i.s] && i.q > u.pk[i.s])) && P.open(u).length) || P.spare(u).length).length;
    }

    /* ══ พิมพ์ ══ */
    /** ใบหยิบหนึ่งใบบนกระดาษ · หัวตารางพิมพ์ซ้ำทุกหน้าที่ใบนั้นยาวไป */
    function page(p, rows, n) {
      const l = p.x.cars || [], cols = l.length > 1 && set.paper !== 'tall', w = 4 + (cols ? l.length : 0), all = {}; rows.forEach((r) => l.forEach((c) => { all[c] = (all[c] || 0) + (r.by[c] || 0); }));
      const g = (c, h, q) => '<tr class="' + c + '"><td colspan="' + w + '">' + h + ' <span>' + q + '</span></td></tr>';
      return '<table class="sc-pp"><thead><tr class="t"><td colspan="' + w + '"><div><b>' + NAME[p.kind] + '</b><strong>' + (whose(p) || '–') + '</strong><em>' + (p.no ? 'ใบที่ ' + p.no : 'ยอดรวม') + '</em></div><p>ส่ง ' + C.dm(p.x.day) + ' · <b>' + P.sumOf(rows) + ' ชิ้น</b> · ' + n + ' ใบปะหน้า' + (l.length > 1 ? ' · ' + l.map((c) => esc(c) + ' ' + all[c]).join(' · ') : '') + (p.at ? ' · ออกใบ ' + C.hm(p.at) : '') + '</p></td></tr>' +
        '<tr class="h"><th></th><th>รหัส</th><th>สินค้า</th>' + (cols ? l.map((c) => '<th class="q1">' + esc(c) + '</th>').join('') : '') + '<th class="q">รวม</th></tr></thead><tbody>' +
        P.layout(db(), rows, p.kind).map((z) => (z.zone ? g('z' + (z.from ? ' qa' : ''), zone(z), z.q) : '') + z.cats.map((c) => c.sizes.map((s) => g('g', esc(c.t) + (s.t ? ' ' + s.t : ''), s.q) + s.rows.map((r) => '<tr><td class="bx"><i></i></td><td class="cd">' + esc(V.cd(r.s)) + '</td><td>' + esc(name(r.s)) + whoQa(z, p.labs, r) + (l.length > 1 && !cols ? '<small>' + byText(r, l) + '</small>' : '') + '</td>' + (cols ? l.map((x) => '<td class="q1">' + (r.by[x] || '') + '</td>').join('') : '') + '<td class="q">' + r.q + '</td></tr>').join('')).join('')).join('')).join('') + '</tbody></table>';
    }
    function print(list) {
      const p = PAPER[set.paper]; $('k-page').textContent = '@media print{@page{size:' + p[1] + ';margin:' + p[2] + 'mm;@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font-size:' + (p[2] > 5 ? 9 : 6) + 'pt}}}'; $('k-print').className = 'sc-print ' + set.paper; $('k-print').innerHTML = list.map((x) => page(x, P.rowsOf(db(), x), Object.keys(x.labs).length)).join(''); root.dataset.sheet = 'pick'; G.print();
    }
    /** ออกจากหน้านี้ Ctrl+P ของหน้าอื่นต้องกลับเป็นปกติ */
    function off() { if (root.dataset.sheet === 'pick') delete root.dataset.sheet; $('k-page').textContent = ''; }

    /* ══ กล่อง ══ */
    const byIds = (ids) => (picks() || []).filter((p) => ids.includes(p.id) && !p.off).sort((a, b) => a.no - b.no);
    async function issue(b) {
      const list = P.scope(db(), now()), k = b.dataset.k, sheets = P.split(db(), list, k, mode(k, list), order(), day), sum = JSON.stringify(sheets); if (!sheets.length) return;
      if (!last || last.sum !== sum) last = { sum, sheets: sheets.map((s) => Object.assign({ id: C.uid() }, s)) };      // เน็ตหลุดตอนรอ กดซ้ำใช้เลขเดิม ไม่ออกซ้อน
      b.disabled = true; const r = await A.run((api, rev) => api.pick({ op: 'new', sn: A.st.name, sheets: last.sheets }, rev)); b.disabled = false; if (!r) { A.y.flush(); return; }
      const l = byIds(last.sheets.map((s) => s.id)); last = null; A.paint(); if (!l.length) return;
      A.dlg('ออกใบ' + NAME[k] + 'แล้ว' + (l.length > 1 ? ' ' + l.length + ' ใบ' : ''), '<div class="sc-list">' + l.map((p) => '<div class="sc-rw"><span class="tx"><b>ใบที่ ' + p.no + '</b> ' + whose(p) + '<small>' + P.sumOf(P.rowsOf(db(), p)) + ' ชิ้น</small></span><span class="r">' + btn('kopen', 'ติ๊กในจอ', ' data-id="' + p.id + '"') + '</span></div>').join('') + '</div><div class="sc-row">' + btn('kprint', 'พิมพ์' + (l.length > 1 ? 'ทั้ง ' + l.length + ' ใบ' : ''), ' data-id="' + l.map((p) => p.id).join(' ') + '"', 'pri big') + '</div>');
    }
    const tickHead = (p, rows) => { const n = got(p, rows); return n === rows.length ? '<b class="ok">หยิบครบแล้ว</b>' : 'หยิบแล้ว <b>' + n + '</b> จาก ' + rows.length + ' รายการ'; };
    /** ใบหยิบในจอ: แตะแถว หรือยิงสินค้า = ติ๊กว่าหยิบแล้ว */
    function open(id) {
      const p = byIds([id])[0]; if (!p) return; const rows = P.rowsOf(db(), p), l = p.x.cars || [], t = (ticks || {})[id] || {};
      A.dlg(title(p) + ' <small>' + whose(p) + '</small>', '<div class="sc-kh" id="k-n" role="status">' + tickHead(p, rows) + '</div>' + P.layout(db(), rows, p.kind).map((z) => (z.zone ? '<h3 class="sc-kz' + (z.from ? ' qa' : '') + '">' + zone(z) + '</h3>' : '') + z.cats.map((c) => c.sizes.map((s) => '<h4 class="sc-kg">' + esc(c.t) + (s.t ? ' ' + s.t : '') + '</h4>' + s.rows.map((r) =>
        '<button type="button" class="sc-kr" data-act="ktick" data-s="' + esc(r.s) + '" aria-pressed="' + !!t[r.s] + '"><i></i><span><b>' + esc(name(r.s)) + '</b><small class="sc-code">' + esc(V.cd(r.s)) + '</small>' + whoQa(z, p.labs, r) + (l.length > 1 ? '<small>' + byText(r, l) + '</small>' : '') + '</span><em>' + r.q + '</em></button>').join('')).join('')).join('')).join('') + '<div class="sc-row">' + btn('kprint', 'พิมพ์', ' data-id="' + id + '"') + '</div>', true);
      on = id;
    }
    function tick(s, v) {
      if (!ticks) ticks = {}; const p = byIds([on])[0]; if (!p) return; const t = ticks[on] = ticks[on] || {}, b = Array.from($('sc-dlg').querySelectorAll('.sc-kr')).find((x) => x.dataset.s === s); if (v) t[s] = 1; else delete t[s];
      if (b) { b.setAttribute('aria-pressed', !!v); if (v) b.scrollIntoView({ block: 'nearest' }); } $('k-n').innerHTML = tickHead(p, P.rowsOf(db(), p));
      const live = (picks() || []).map((x) => x.id); Object.keys(ticks).forEach((i) => { if (!live.includes(i)) delete ticks[i]; }); A.box.set('ticks', ticks).catch(() => {});
    }
    function look(code) {
      if (!on || !$('k-n')) return false; const r = C.resolve(db(), code), p = byIds([on])[0], row = p && r.type === 'item' && P.rowsOf(db(), p).find((x) => x.s === r.key), own = p && !row && r.type === 'item' ? P.rowsOf(db(), p).filter((x) => C.src(x.s) && C.plain(x.s) === r.key).map((x) => C.srcn(x.s)) : [];
      if (own.length) { Snd.play('warn'); A.toast('ตัวนี้ต้องเบิกจาก ' + own.join(' และ ') + ' รับของแล้วแตะติ๊กที่แถวเอง', true); return true; }      // บาร์โค้ดเหมือนของใหม่ การยิงบอกไม่ได้ว่ามาจากไหน
      if (row) { const was = (ticks[on] || {})[r.key]; tick(r.key, true); Snd.play('ok', 0); A.toast((was ? 'ติ๊กไว้แล้ว ' : 'หยิบ ' + row.q + ' ชิ้น ') + name(r.key)); } else { Snd.play('warn'); A.toast(r.type === 'item' ? 'ไม่อยู่ในใบนี้: ' + name(r.key) : 'ไม่ใช่สินค้าในใบนี้', true); }
      return true;
    }
    /** สินค้านี้มาจากใบไหนบ้าง + ย้ายใบ */
    function askSku(s) {
      const l = P.scope(db(), now()).filter((x) => x.items.some((i) => i.s === s)), k = P.kind(db(), s).k;
      A.dlg(esc(name(s)) + (C.src(s) ? ' ' + V.qt(s) : ''), '<p class="sc-code muted">' + esc(V.cd(s)) + '</p>' + (A.lead && picks() ? '<div class="sc-row"><span>อยู่ในใบ</span><div class="chips">' + ['big', 'small'].map((y) => chip('kkind', y === k, NAME[y], ' data-s="' + esc(C.plain(s)) + '" data-k="' + y + '"')).join('') + '</div></div>' : '') +
        '<div class="sc-list">' + l.slice(0, 80).map((x) => '<div class="sc-rw"><button type="button" class="sc-lk sc-code" data-story="' + esc(x.u.id) + '">' + esc(x.u.code) + (x.u.lab ? ' ' + esc(x.u.lab) : '') + '</button><span class="tx">' + esc(x.u.car) + (x.u.truck ? ' ' + esc(x.u.truck) : '') + '</span><b class="num">' + x.items.find((i) => i.s === s).q + '</b></div>').join('') + (l.length > 80 ? '<p class="muted">และอีก ' + (l.length - 80) + ' ใบ</p>' : '') + '</div>');
    }
    /** ออเดอร์ในชุดที่เลือกอยู่ (ไม่สนว่าเว้นไว้ไหม) → [{so, car, t: ของในออเดอร์}] */
    function orders() { const M = new Map(); P.scope(db(), now({ skip: null })).forEach((x) => { const so = P.ordOf(x.u); if (!M.has(so)) M.set(so, { so, car: x.u.truck || x.u.car, i: {} }); x.items.forEach((i) => { const m = M.get(so).i; m[i.s] = (m[i.s] || 0) + i.q; }); }); return Array.from(M.values()).sort((a, b) => P.vanSort(a.car, b.car) || P.vanSort(a.so, b.so)); }
    function drawSkip() {
      const s = C.up(find), all = orders(), l = !s ? all : all.filter((o) => C.up(o.so).includes(s) || C.up(o.car).includes(s) || Object.keys(o.i).some((i) => i.includes(s) || C.up(name(i)).includes(s)));
      $('k-sn').textContent = 'หยิบ ' + all.filter((o) => !skip.has(o.so)).length + ' จาก ' + all.length + ' ออเดอร์';
      $('k-sl').innerHTML = l.slice(0, 120).map((o) => '<label class="sc-ck"><input type="checkbox" data-kso="' + esc(o.so) + '"' + (skip.has(o.so) ? '' : ' checked') + '><span><span class="sc-code">' + esc(o.so) + '</span> ' + esc(o.car) + '<small>' + Object.keys(o.i).map((i) => esc(name(i)) + (C.src(i) ? ' (เบิก ' + C.srcn(i) + ')' : '') + ' ' + o.i[i]).join(' · ') + '</small></span></label>').join('') + (l.length > 120 ? '<p class="muted">แสดง 120 จาก ' + l.length + ' พิมพ์หาเพื่อดูตัวที่เหลือ</p>' : l.length ? '' : '<p class="muted">ไม่พบ</p>');
    }
    function askSkip() {
      find = ''; A.dlg('หยิบออเดอร์ไหนบ้าง', '<input class="inp" id="k-sq" data-typed type="search" autocomplete="off" placeholder="หาเลขออเดอร์ คันรถ หรือสินค้า" aria-label="หาออเดอร์"><div class="sc-row"><span id="k-sn" role="status"></span><span class="sp"></span>' + btn('kevery', 'เอาทั้งหมด') + btn('knone', 'ไม่เอาเลย') + '</div><div class="sc-list" id="k-sl"></div><div class="sc-row"><button type="button" class="btn pri big" data-close>เสร็จ</button></div>', true); drawSkip();
    }
    function copy(k) {
      const list = P.scope(db(), now()), t = P.tally(db(), list, k), l = order().filter((c) => t.by[c]), many = l.length > 1;
      A.copy([['หมวด', 'ไซซ์', 'รหัส', 'สินค้า'].concat(many ? l : [], 'รวม')].concat([].concat.apply([], P.layout(db(), t.rows, k).map((z) => [].concat.apply([], z.cats.map((c) => [].concat.apply([], c.sizes.map((s) => s.rows.map((r) => [(z.zone ? z.zone + ' ' : '') + c.t, s.t, V.cd(r.s), name(r.s)].concat(many ? l.map((x) => r.by[x] || '') : [], r.q)))))))))
        .map((r) => r.join('\t')).join('\n'), 'คัดลอกแล้ว วางใน Excel ได้เลย');
    }

    const flip = (l, v) => (!v ? [] : l.includes(v) ? l.filter((x) => x !== v) : l.concat(v));
    const ACT = {
      kcar: (b) => { cars = flip(cars, b.dataset.k); vans = []; A.paint(); }, kvan: (b) => { vans = flip(vans, b.dataset.k); A.paint(); }, kday: (b) => { day = b.dataset.k; cars = []; vans = []; A.paint(); }, kall: (b) => { whole = !!b.dataset.k; A.paint(); },
      kmode: (b) => { set.mode[b.dataset.k] = b.dataset.m; save(); A.paint(); }, kgo: issue, kraw: (b) => { const l = P.scope(db(), now()), k = b.dataset.k; print(P.split(db(), l, k, mode(k, l), order(), day)); },
      kopen: (b) => open(b.dataset.id), ktick: (b) => tick(b.dataset.s, b.getAttribute('aria-pressed') !== 'true'), kprint: (b) => print(byIds(b.dataset.id.split(' '))), ksku: (b) => askSku(b.dataset.s), kcopy: (b) => copy(b.dataset.k),
      koff: (b) => A.sure(b, async () => { if (await A.run((api, rev) => api.pick({ op: 'off', id: b.dataset.id }, rev), 'ยกเลิกใบแล้ว ของกลับไปรอออกใบ')) A.paint(); }),
      kkind: async (b) => { const d = b.dataset; A.close(); if (await A.run((api, rev) => api.pick({ op: 'kind', s: d.s, k: d.k }, rev), 'จำไว้แล้ว อยู่ใบ' + NAME[d.k])) A.paint(); },
      kback: (b) => A.sure(b, async () => { const r = P.spares(db()).find((x) => x.s === b.dataset.s); if (r && await A.run((api, rev) => api.pick({ op: 'new', sn: A.st.name, sheets: [{ id: C.uid(), kind: 'back', x: {}, labs: r.labs }] }, rev), 'จดว่าคืนแล้ว ' + r.q + ' ชิ้น')) A.paint(); }),
      kskip: askSkip, kevery: () => { orders().forEach((o) => skip.delete(o.so)); drawSkip(); A.paint(); }, knone: () => { orders().forEach((o) => skip.add(o.so)); drawSkip(); A.paint(); },
    };
    D.addEventListener('change', (e) => { const t = e.target; if (t.id === 'k-paper') { set.paper = t.value; save(); } else if (t.dataset && t.dataset.kso !== undefined) { if (t.checked) skip.delete(t.dataset.kso); else skip.add(t.dataset.kso); $('k-sn').textContent = 'หยิบ ' + orders().filter((o) => !skip.has(o.so)).length + ' จาก ' + orders().length + ' ออเดอร์'; A.paint(); } });
    D.addEventListener('input', (e) => { if (e.target.id === 'k-sq') { find = e.target.value.trim(); drawSkip(); } });

    return { paint, look, news, off, closed: () => { on = ''; if (A.view === 'pick') A.paint(); }, act: (k, b) => { if (!ACT[k]) return false; ACT[k](b); return true; } };
  }

  G.ScanSheet = { create };
})(window);
