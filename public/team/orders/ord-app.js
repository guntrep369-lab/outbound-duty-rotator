/**
 * @file ord-app.js — หน้าออเดอร์: ทุกขนส่ง ทุกสถานะ หน้าเดียว ทีมคลังกับโลจิสใช้ร่วมกัน เห็นข้อมูลเดียวกันทันที
 *
 * บนลงล่าง: ขนส่ง 4 เจ้า เหลือกี่ออเดอร์ รถมากี่โมง → ทางเดินงาน (1 ออเดอร์อยู่ช่องเดียว รวมกันตรงยอดทั้งหมด) → ตาราง 1 ออเดอร์ 1 แถว: ถึงไหนแล้ว รอใคร เวลารถ (ord-track.js)
 * กดแถว = แผ่นรายละเอียด · ติ๊กหลายแถว = แถบทำทีเดียว · หมุด = อยู่บนสุดเสมอ จำเฉพาะเครื่องนี้ · กดเจ้าที่อาจไม่ทันรถ = เห็นเฉพาะที่ยังเหลือของเจ้านั้น
 * ช่องค้นหารับทั้งเลขเดียว ชื่อ เบอร์ และวางข้อความแชททั้งก้อน (จับเลขเอง ติ๊กให้ ทำข้อความตอบให้) · ไม่มีใครต้องพิมพ์เลขออเดอร์เอง
 * ช่อง ติดอยู่: เรื่องของฝั่งตัวเองขึ้นก่อน ปุ่มอยู่ในแถว · คลังทำแทนโลจิสได้ทุกเรื่อง (ไม่ต้องรอใคร)
 * จบงาน: ปุ่ม ส่ง Inventory = ไฟล์ตัดสต๊อก (ord-inv.js) · หัวหน้าให้ออเดอร์ผ่านโดยไม่ยิงได้ (ผ่านเลย)
 * ลิงก์: #need · #inv · #find=เลข · #in=เวลาที่ไฟล์เข้า · #car=ขนส่ง
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, N = G.OrdTrack, E = G.OrdEdit, V = G.ScanView, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase, STEP = 60;
  const st = { day: '', car: '', view: 'all', q: '', sel: new Set(), more: STEP, open: '', from: '' };
  let A = null, P = null, W = null, Fm = null, Iv = null, fx = null, job = null, tale = null, found = null, qt = 0, pin = null, FT = {};

  const tag = (c, t) => '<span class="t ' + c + '">' + t + '</span>', files = (h) => '../files/' + G.TeamGate.q() + (h || ''), by = (k) => A.view().by.get(k), dm = (d) => (d ? C.dm(d) : 'ยังไม่รู้วัน'), left = (m) => (m >= 60 ? Math.floor(m / 60) + ' ชม. ' : '') + (m % 60 || m < 60 ? (m % 60) + ' นาที' : '');
  const qa = (s) => (C.qa(s) ? ' <em class="qa">เบิก QA</em>' : ''), its = (l) => l.slice().sort((a, b) => C.qa(b.s) - C.qa(a.s)).map((i) => (C.qa(i.s) ? qa(i.s).trim() + ' ' : '') + esc(i.n) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '')).join(' · '), day = () => st.day || A.today(), isVan = () => st.car === O.VAN && !st.q && !st.from && A.can.see, ISO = (o, iso) => { const t = Date.parse(iso); return Date.parse(o.in_at) === t || (!!o.hold && Math.abs(Date.parse(o.at0) - t) < 2000); };
  const base = () => { const t = A.today(); return A.view().list.filter((o) => (st.from ? ISO(o, st.from) : O.on(o, day(), t))); }, inCar = (o) => !st.car || o.car === st.car || (!!o.ghost && !st.car);
  /** เรื่องที่ไม่ใช่ออเดอร์: ไฟล์ยังไม่มา · ไฟล์จากลิงก์รอรับ · เลขงานหาย · ยิงของหรือใบที่ระบบไม่รู้จัก → [{a, t, d, w, h}] */
  function extra() {
    if (!A.own || day() !== A.today() || st.from || st.q) return []; const s = A.y.st(), L = [], ib = s.inbox || [], k = (x) => ' data-k="' + esc(x) + '"', on = (car) => !st.car || st.car === car, go = '<a class="btn sm" href="' + files() + '">', say = (m) => (m === 999 ? '' : m > 0 ? ' อีก ' + left(m) : m === 0 ? ' ถึงเวลาแล้ว' : ' เลยมา ' + left(-m));
    if (A.can.act && s.acks) C.noFile(A.db, O.CARS, s.conf.cuts, A.now(), s.acks, ib.length).filter((x) => on(x.car)).forEach((x) => L.push({ a: x.car, t: 'ยังไม่มีไฟล์วันนี้', d: 'ตัดรอบ ' + x.cut + say(x.m), w: 'โลจิส', h: btn('nofc', 'คัดลอกไปทวง', k(x.car) + ' data-t="' + esc(x.cut) + '"') + (A.lead ? btn('nofk', 'วันนี้ไม่มี', k(x.car)) : '') }));
    if (st.car) return L; if (ib.length && A.can.send) L.push({ a: ib.reduce((n, b) => n + b.n, 0) + ' ใบ', t: 'ไฟล์จากลิงก์ ยังไม่ได้รับ', d: ib.map((b) => esc(b.who || '3PL') + ' ' + C.hm(b.at)).join(' · '), w: 'คลัง', h: go + 'ไปรับ</a>' });
    if (s.acks && !ib.length && A.can.send) { const o = {}; Object.keys(s.acks).forEach((x) => { if (x.indexOf('con:') === 0) o[x.slice(4)] = s.acks[x]; }); const R = G.ScanRead, old = A.now() - 3 * 864e5, g = R.gaps(A.db.L.filter((u) => u.con && C.ms(u.in_at) > old).map((u) => u.con), {}, o).filter((x) => x.miss.length); if (g.length) L.push({ a: g.reduce((n, x) => n + x.miss.length, 0) + ' งาน', t: 'เลขงานขาด อาจมีไฟล์ตก', d: '<span class="c">' + g.map((x) => esc(R.spell(x.k, x.miss))).join(' · ') + '</span>', w: 'โลจิส', h: go + 'ไปดู</a>' }); }
    (s.bars || []).filter((b) => !b.sku && !b.skip).forEach((b) => { const l = b.kind === 'label'; L.push({ a: '<span class="c">' + esc(b.code) + '</span>', t: (l ? 'ยิงใบที่ไม่อยู่ในระบบ' : 'ยิงของที่ไม่รู้จัก') + (b.n > 1 ? ' ' + b.n + ' ครั้ง' : ''), d: esc(b.sn || '') + ' ' + C.hm(b.at) + (l ? ' ไฟล์อาจตกออเดอร์นี้' : ''), w: 'คลัง', h: btn('copy1', 'คัดลอกเลข', k(b.code)) + (A.lead ? (l ? '' : btn('match', 'จับคู่สินค้า', k(b.code))) + btn('stray', l ? 'ไม่ใช่ของเรา' : 'ไม่ใช่สินค้า', k(b.code)) : '') }); });
    return L;
  }
  /** จะทันรถไหม: ความเร็วทั้งทีมชั่วโมงล่าสุด ทำเจ้าที่รถมาก่อนให้หมดก่อน → {ขนส่ง: {ok, at, short}} · ยังตรวจไม่ถึง 5 ใบ = ยังไม่บอก */
  function pace() {
    const o = {}; if (!A.own || day() !== A.today()) return o; const T = A.y.st().conf.trucks || {}, d = new Date(A.now()), now = d.getHours() * 60 + d.getMinutes(), cut = {}, p = C.pace(A.db.L, A.now()); if (!p.hour) return o;
    const go = C.byTruck(C.lanes(A.db, O.CARS, A.today()), T).filter((l) => { const m = C.mins(T[l.car]); if (m === null || !l.left || m <= now) return false; cut[l.car] = m; return true; }); C.queue(go, p.each, p.st, now, cut).rows.forEach((x) => { o[x.car] = x; }); return o;
  }
  /** แต่ละเจ้าจะทันรถไหม → {ขนส่ง: {t: เวลารถ, m: เหลือกี่นาที, v: ผลของ pace, late: เลยเวลารถแล้ว, short: อาจไม่ทันกี่ใบ, soon}} */
  function fate() { const P1 = pace(), o = {}, now = day() === A.today(); A.cars().forEach((c) => { const v = P1[c.car], late = now && c.m !== null && c.m < 0; o[c.car] = { t: c.t, m: c.m, v, late, short: v && !v.ok && !late ? v.short : 0, soon: c.m !== null && c.m >= 0 && c.m <= 60 }; }); return o; }
  /** f = ผลค้นหา · l = ออเดอร์ของช่องที่เลือก · p = ที่ปักหมุดไว้ ขึ้นบนสุดทุกช่อง (ติ๊กทั้งหมดไม่รวม ถ้าไม่ได้อยู่ในช่องนั้น) */
  function rows() {
    const sort = (l, view) => O.sort(l, { cars: A.order(), view, me: A.own ? 'คลัง' : 'โลจิส' }); if (st.q) { const f = O.find(A.view().list, st.q); return { f, l: sort(f ? f.hit : [], ''), p: [] }; }
    const v = N.VIEWS.find((x) => x[0] === st.view) || N.VIEWS[0], l = sort(base().filter(inCar).filter(v[2]), st.view); if (st.from) return { f: null, l, p: [] };
    if (st.view === 'need') return { f: null, l: l.filter((o) => pin.has(o.k)).concat(l.filter((o) => !pin.has(o.k))), p: [] }; return { f: null, l, p: sort(pin.list().map(by).filter((o) => o && (!st.car || o.car === st.car)), '') };
  }

  /* ══ ถึงไหนแล้ว ══ */
  const wh = (t) => (C.dayOf(t) === A.today() ? '' : C.dm(C.dayOf(t)) + ' ') + C.hm(t), tint = (o) => { const k = N.stage(o); return k === 'wait' ? (o.part || o.busy ? 'cu' : '') : k === 'lab' ? (o.lab.k === 'old' ? 'wr' : '') : { need: 'bad', done: 'ok', post: 'wr' }[k] || ''; };
  const by1 = (o) => (o.st === 'post' || o.st === 'cancel' ? o.who || '' : o.st === 'done' && !o.need.length ? o.pwhy || '' : ''), who = (o, s) => (s.w ? '<small class="w">รอ' + s.w + '</small>' : by1(o) ? '<small class="w">' + esc(by1(o)) + '</small>' : ''), late = (o) => (o.over ? tag('wr', 'ค้างจาก ' + C.dm(o.day)) : '');
  const road = (o) => { const s = N.steps(o); return '<span class="rd" aria-hidden="true">' + (s || [{ k: 'no' }, { k: 'no' }, { k: 'no' }]).map((x) => '<i' + (x.k ? ' class="' + x.k + '"' : '') + '>' + (x.k === 'part' ? '<u style="width:' + Math.max(18, Math.round(x.v * 100)) + '%"></u>' : '') + '</i>').join('') + '</span>'; };
  function way(o) { const s = N.say(o); return '<div class="wy">' + road(o) + '<span class="wt"><b class="' + tint(o) + '" title="' + esc(s.t) + '">' + esc(s.t) + '</b>' + who(o, s) + late(o) + (edited(o) ? tag('', 'แก้แล้ว') : '') + '</span></div>'; }
  /** แพ็กแล้ว = เวลาแพ็ก · ยังไม่แพ็ก = เวลานัด หรือรถออกกี่โมง (เหลือกี่นาที เติมทีหลังใน clock ตารางจะได้ไม่วาดใหม่ทุกนาที) */
  function time(o) {
    if (o.st === 'done') return '<span class="mu">แพ็ก ' + wh(o.at) + '</span>'; if (o.st === 'erp') return o.appt ? 'นัด ' + esc(o.appt) : ''; if (!o.live) return o.when ? '<span class="mu">แจ้ง ' + o.when + '</span>' : '';
    if (o.day > A.today()) return 'ส่ง ' + C.dm(o.day); if (o.appt) return 'นัด ' + esc(o.appt); const f = FT[o.car]; return f && f.t ? '<span data-mm="' + o.car + '">รถ ' + f.t + '<small></small></span>' : '';
  }
  function clock() { D.querySelectorAll('#o-list [data-mm]').forEach((e) => { const f = FT[e.dataset.mm]; if (!f || f.m === null) return; e.className = f.late || f.short ? 'bad' : f.soon ? 'wr' : ''; e.lastElementChild.textContent = f.m < 0 ? 'เลยเวลารถ' : 'อีก ' + left(f.m); }); }
  /** แผ่นรายละเอียด: 3 ขั้นพร้อมเวลา */
  function track(o) {
    const s = N.steps(o); if (!s) return ''; const u = o.use.map((x) => x.in_at).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] || o.in_at, f = FT[o.car], t = [u ? wh(u) : '', o.lab.k === 'ok' ? wh(o.lab.at) : o.car === 'KEX' ? 'ใบจากเว็บ KEX' : '', o.st === 'done' ? wh(o.at) : o.n > 1 && o.ok ? o.ok + '/' + o.n + ' กล่อง' : f && f.t && o.day <= A.today() ? 'รถ ' + f.t : ''];
    return '<ol class="tr3">' + ['ไฟล์เข้า', 'พิมพ์ใบ', 'แพ็ก'].map((w, i) => '<li class="' + (s[i].k || 'yet') + '"><b>' + (i + 1) + '</b><span>' + w + '<small>' + t[i] + '</small></span></li>').join('') + '</ol>';
  }
  /** ข้อความตอบคนที่ถามในแชท */
  const reply = (l, miss) => N.answer(l, { now: A.now(), cars: A.cars(), miss });

  /* ══ จอ ══ */
  function tiles(l) {
    const one = (car) => {
      const t = O.tile(l, car), c = FT[car], soon = c && c.soon && t.left > 0, late = c && c.late && t.left > 0, v = c && c.v, no = c && c.short > 0;
      return '<button type="button" class="car" data-a="car" data-k="' + car + '" aria-pressed="' + (st.car === car) + '"><span class="a"><b>' + (car || 'ทุกขนส่ง') + '</b>' + (c && c.t ? '<span>รถ ' + c.t + '</span>' : '') + '</span><span class="b">เหลือ <b>' + t.left + '</b><span class="r' + (no ? ' bad' : soon || late ? ' wr' : '') + '"' + (v && v.ok ? ' title="ความเร็วตอนนี้ เสร็จราว ' + String(Math.floor(v.at / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(v.at) % 60).padStart(2, '0') + '"' : '') + '>' + (no ? 'อาจไม่ทัน ' + v.short : soon ? 'อีก ' + left(c.m) : late ? 'เลยเวลารถ' : 'แพ็ก ' + t.done + '/' + t.all) + '</span></span><i><u style="width:' + (t.all ? Math.round(t.done / t.all * 100) : 0) + '%"></u></i></button>';
    }; return '<div class="cars">' + one('') + O.CARS.map(one).join('') + '</div>';
  }
  function notes(r) {
    let h = P.last(); const f = r.f;
    if (st.from) { const x = A.hist.find((y) => Date.parse((y.n || {}).in) === Date.parse(st.from)); h += '<div class="strip ok"><span>ดูเฉพาะที่เพิ่งเข้า ' + C.hm(st.from) + (x ? ' จาก ' + esc(x.name) : '') + '</span>' + btn('unfrom', 'ดูทั้งหมด') + '</div>'; }
    if (st.view === 'left' && !st.q && !st.from) { const c = FT[st.car]; h += '<div class="strip wr"><span><b>' + (st.car || 'ทุกขนส่ง') + ' เหลือ ' + r.l.length + ' ออเดอร์</b>' + (c && c.t ? ' รถออก ' + c.t + (c.late ? ' เลยเวลารถแล้ว' : c.short ? ' อาจไม่ทัน ' + c.short + ' ใบ' : '') : '') + '</span>' + btn('view', 'ดูทุกสถานะ', ' data-k="all"') + '</div>'; }
    if (st.view === 'lab' && !st.q && A.can.best) { const n = r.l.filter((o) => o.lab.k === 'pdf').length; if (n) h += '<div class="strip no"><span>รอ PDF จาก Best ' + n + ' ออเดอร์ วางไฟล์แล้วพิมพ์ได้เลย</span><a class="btn sm" href="' + files() + '">ไปวางไฟล์</a></div>'; }
    if (f && f.many) { const n = f.miss.length; h += '<div class="strip ' + (n ? 'wr' : 'ok') + '"><span>วางมา ' + f.n + ' เลข เจอ ' + (f.n - n) + (n ? ' · ไม่มีในระบบ ' + n + ' <b class="c" style="white-space:normal">' + f.miss.slice(0, 12).map(esc).join(' ') + (n > 12 ? ' …' : '') + '</b>' : ' ติ๊กไว้ให้แล้ว') + '</span>' + btn('ans', ic('chat') + 'คัดลอกคำตอบ', ' data-n="1"', 'sm pri') + (n && A.can.tell ? btn('later', 'จำไว้ ยกเลิกตอนไฟล์เข้า', ' data-k="cancel"') + btn('later', 'จำไว้ เลื่อนตอนไฟล์เข้า', ' data-k="post"') : '') + btn('unq', 'ล้างช่องค้นหา') + '<pre class="msg ans" tabindex="0" aria-label="ข้อความตอบ">' + esc(reply(f.hit, f.miss)) + '</pre></div>'; }
    else if (f && !f.hit.length && A.own) h += '<div class="strip wr"><span>ไม่พบ ' + esc(st.q) + ' ในงานช่วงนี้</span>' + btn('older', 'หาในออเดอร์เก่า 30 วัน') + '</div>';
    if (found) h += '<div class="pan tb"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์เก่า</th><th>ขนส่ง</th><th>วันส่ง</th><th>ของ</th><th></th></tr></thead><tbody>' + (found.map((u) => '<tr class="q"><td class="f1 c">' + esc(u.so) + (u.code !== u.so ? '<small>' + esc(u.code) + '</small>' : '') + '</td><td>' + esc(u.car) + '</td><td>' + C.dm(u.day) + '</td><td>' + its(u.items.map((i) => ({ s: i.s, n: V.nm(A.db, C.plain(i.s)), q: i.q }))) + '</td><td><a class="btn sm" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(u.id) + '">ดูประวัติ</a></td></tr>').join('') || '<tr><td class="emp" colspan="5">ไม่พบใน 30 วันล่าสุด</td></tr>') + '</tbody></table></div>';
    return h;
  }
  function list(r) {
    const l = base().filter(inCar), s = extra(), nl = l.filter((o) => O.print(o) && o.left && (o.car === O.VAN ? A.can.van : A.can.best)), slip = st.car === O.BI && A.can.bi && !st.q;
    const n = {}; l.forEach((o) => { const k = N.stage(o); n[k] = (n[k] || 0) + 1; }); n.all = l.length; const inn = st.view === 'left' && !st.q;
    const cell = (k) => { const v = N.VIEWS.find((x) => x[0] === k), hot = k === 'need' && (n.need || s.length); return '<button type="button" class="fw' + (hot ? ' hot' : '') + (inn && N.TODO.includes(k) ? ' in' : '') + '" data-a="view" data-k="' + k + '" aria-pressed="' + (st.view === k && !st.q) + '"><span>' + v[1] + '</span><b>' + (n[k] || 0) + '</b>' + (k === 'need' && s.length ? '<small>+' + s.length + '<span> เรื่องอื่น</span></small>' : '') + '</button>'; }, set = (c, w, ks) => '<div class="fg ' + c + '" role="group" aria-label="' + w + '">' + ks.map(cell).join('') + '</div>';
    if (found && !r.l.length) return ''; return '<div class="pan tb"><div class="flow">' + set('a', 'ภาพรวม', ['all', 'need']) + set('go', 'ทางเดินงาน', ['lab', 'wait', 'done']) + set('z', 'ไม่ส่งวันนี้', ['post', 'off'].concat(n.erp ? ['erp'] : [])) + (!st.q && (slip || nl.length) ? '<div class="fa">' + (slip ? btn('slip', ic('print') + 'ใบส่งมอบ A4' + (P.slip() ? ' <span class="ok">' + P.slip() + '</span>' : '')) : '') + (nl.length ? btn('print', ic('print') + 'พิมพ์ใบที่ยังไม่พิมพ์ ' + nl.length, ' data-k="new"', 'sm pri') : '') + '</div>' : '') + '</div>' + (st.view === 'need' && !st.q ? need(r.l, s) : table(r.l, r.p)) + '</div>';
  }
  const edited = (o) => (o.live || o.st === 'erp') && E.tagged(o) && !o.need.some((n) => n.k === 'chg'), car1 = (o) => A.can.fix && E.can(o).truck;
  const ck = (o) => (o.st === 'erp' && !(isVan() && car1(o)) ? '' : '<input type="checkbox" data-c="' + esc(o.k) + '" aria-label="เลือก ' + esc(o.so) + '"' + (st.sel.has(o.k) ? ' checked' : '') + '>'), so = (o) => '<button type="button" class="c so1" data-a="open" data-k="' + esc(o.k) + '">' + esc(o.so) + '</button>';
  const pinb = (o) => '<button type="button" class="pin" data-a="pin" data-k="' + esc(o.k) + '" aria-pressed="' + pin.has(o.k) + '" title="' + (pin.has(o.k) ? 'เอาหมุดออก' : 'ปักหมุดไว้บนสุด') + '" aria-label="ปักหมุด ' + esc(o.so) + '">' + ic('pin') + '</button>';
  function line(o) {
    const sub = [st.car && !st.q ? '' : esc(o.car || 'ไฟล์ยังไม่เข้า'), o.trk.length ? '<span class="tk">' + esc(o.trk[0]) + (o.trk.length > 1 ? ' +' + (o.trk.length - 1) : '') + '</span>' : '', o.n > 1 && o.trk.length < 2 ? o.n + ' กล่อง' : ''].filter(Boolean).join(' · ');
    return '<tr class="o' + (st.sel.has(o.k) ? ' on' : '') + (o.live ? '' : ' off') + (st.open === o.k ? ' cur' : '') + (o.st === 'erp' ? ' erp' : '') + '" data-o="' + esc(o.k) + '"><td class="k">' + ck(o) + pinb(o) + '</td><td class="id">' + so(o) + (sub ? '<small>' + sub + '</small>' : '') + '</td><td class="it">' + its(o.items) + '</td><td class="st">' + way(o) + '</td><td class="tm">' + time(o) + '</td></tr>';
  }
  function table(R, pins) {
    const none = R.length ? '' : '<div class="emp">' + (st.q ? 'ไม่มีออเดอร์ที่ตรงกับที่ค้น' : A.view().list.length ? 'ไม่มีออเดอร์ในกลุ่มนี้' : 'ยังไม่มีออเดอร์<br><a class="btn pri" style="margin-top:12px" href="' + files() + '">วางไฟล์</a>') + '</div>'; if (none && !pins.length) return none;
    const van = isVan(), can = R.filter((o) => o.st !== 'erp'), all = can.length > 0 && can.every((o) => st.sel.has(o.k)), up = new Set(pins), rest = van ? R : R.filter((o) => !up.has(o)); let body;
    if (van) { const T = P.vans(); body = O.vans(R).map((g) => truck(g, T[g.key]) + g.list.map(line).join('')).join(''); } else body = rest.slice(0, st.more).map(line).join('');
    const top = pins.length ? '<tr class="g"><td colspan="5"><div class="row">' + ic('pin') + '<b>ปักหมุดไว้ ' + pins.length + '</b><span class="sp"></span><button type="button" class="lk mu" data-a="unpin">เอาหมุดออกทั้งหมด</button></div></td></tr>' + pins.map(line).join('') + (body && !van ? '<tr class="g gap"><td colspan="5"></td></tr>' : '') : '';
    return '<table><thead><tr><th><input type="checkbox" data-all aria-label="เลือกทั้งหมด"' + (all ? ' checked' : '') + (R.length ? '' : ' disabled') + '></th><th>ออเดอร์</th><th>ของ</th><th><span class="rd hd" aria-hidden="true"><em>ไฟล์</em><em>พิมพ์</em><em>แพ็ก</em></span>ถึงไหนแล้ว</th><th>เวลา</th></tr></thead><tbody>' + top + body + '</tbody></table>' + none + (!van && rest.length > st.more ? '<div class="pad">' + btn('more', 'ดูอีก ' + (rest.length - st.more) + ' ออเดอร์') + '</div>' : '');
  }
  /** หัวกลุ่มของรถแต่ละคัน: ใบงาน + ข้อความแจ้งคนรถ */
  function truck(g, t) {
    let h = '<tr class="g"><td colspan="5"><div class="row">' + (t ? '<button type="button" class="lk" data-a="van" data-k="' + esc(g.key) + '"><b>' + esc(g.say) + '</b></button>' : '<b>' + esc(g.say) + '</b>') + '<span class="mu">' + g.n + ' จุด' + (g.first ? ' นัดแรก ' + esc(g.first) : '') + '</span>' + (A.can.fix && g.list.some(car1) ? btn('car2', 'เปลี่ยนรถ', ' data-k="' + esc(g.key) + '"') : '');
    if (t && A.can.van) {
      const T = G.TruckRead, w = P.van(t), door = T.spots(t, (s) => s.door), edc = T.machines(t), k = ' data-k="' + esc(g.key) + '"'; h += (door.length ? tag('wr', 'เก็บเงินจุด ' + door.join(', ')) : '') + (edc.length ? tag('wr', 'เครื่องรูดบัตร ' + esc(edc.map((x) => x.c).join(', '))) : '') + '<span class="sp"></span>' +
        (w.job && w.job[1] ? '<span class="ok">พิมพ์ใบงานแล้ว ' + w.job[0] + '</span>' : w.job ? '<b class="bad" title="ข้อมูลเปลี่ยนหลังพิมพ์ใบงาน">พิมพ์ใหม่</b>' : '') + btn('vjob', ic('print') + 'ใบงาน A4', k) + (w.line && w.line[1] ? '<span class="ok">แจ้งคนรถแล้ว ' + w.line[0] + '</span>' + btn('vline', 'คัดลอกอีกครั้ง', k) : (w.line ? '<b class="bad" title="ข้อมูลเปลี่ยนหลังแจ้งคนรถ">แจ้งใหม่</b>' : '') + btn('vline', ic('copy') + 'คัดลอกข้อความแจ้งคนรถ', k));
    }
    return h + '</div></td></tr>';
  }

  /* ══ ติดอยู่ ══ */
  const seg = (o) => '<span class="seg zz" role="group" aria-label="ขนาดกล่อง">' + A.cartons().map((z) => '<button type="button" data-a="size" data-k="' + esc(o.k) + '" data-z="' + esc(z) + '">' + esc(z) + '</button>').join('') + '</span>';
  function doit(o, n) {
    const k = ' data-k="' + esc(o.k) + '"', b = (a, t, x) => btn(a, t, k + (x || '')), wait = '<span class="mu">รอคลัง</span>', head = A.lead ? '' : A.own ? '<span class="mu">รอหัวหน้า</span>' : wait, say = A.can.tell;
    switch (n.k) {
      case 'data': case 'stale': { const w = !A.can.fix ? '' : n.full ? b('addnew', 'เริ่มงาน') : !n.nw ? b('fill', 'ใส่ให้ครบ') : (A.lead ? b('addnew', 'เพิ่มเป็นสินค้า') : '') + b('fill', 'แก้รหัส') + (A.lead ? '' : '<span class="mu">หรือรอหัวหน้ากดเพิ่ม</span>'); return w && n.k === 'stale' ? w + b('drophold', 'ใช้ของเดิม') : w; }
      case 'size': return !A.can.fix ? '' : o.bx.filter((x) => x.soft && !x.z).length > 1 ? b('edit', 'เลือกขนาดกล่อง', ' data-f="z"') : seg(o); case 'addr': case 'tel': return A.can.fix ? b('edit', n.k === 'tel' ? 'ใส่เบอร์โทร' : 'ใส่ที่อยู่', ' data-f="' + (n.k === 'tel' ? 'phones' : 'addr') + '"') : '';
      case 'dup': return say ? b('dupyes', 'ส่งอีกครั้ง') + b('dupno', 'ไม่ส่ง') : head; case 'two': return A.lead ? b('swap', 'ใช้ใบใหม่') + b('dupno', 'ใช้ใบเดิม') + b('dupyes', 'ส่งทั้งสองใบ') : say ? b('dupno', 'ใช้ใบเดิม') + b('dupyes', 'ส่งทั้งสองใบ') : head;
      case 'ask': return A.lead ? b('take', 'รับ กลับมาส่ง') + b('drop', 'ไม่รับ') : head; case 'pull': return A.can.act ? b('pulled', 'ดึงออกแล้ว') : wait; case 'chg': return A.lead ? b('reset', 'ตรวจใหม่', ' data-n="chg"') + b('keep', 'ใช้กล่องเดิม') : head;
      case 'again': return A.lead ? b('reset', 'ส่งใหม่ ให้ตรวจ', ' data-n="again"') : head; case 'hold': return A.lead ? b('reset', 'เจอของแล้ว ตรวจใหม่', ' data-n="hold"') + b('post', 'เลื่อนส่ง') : head; case 'diff': return A.can.best ? b('look', 'ดูใบ') + b('diffok', 'ดูแล้ว ใบถูก') : wait;
    }
    return '';
  }
  function need(R, s) {
    const me = A.own ? 'คลัง' : 'โลจิส'; if (!R.length && !s.length) return '<div class="emp">ไม่มีเรื่องค้าง</div>';
    return '<table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์</th><th>เรื่อง</th><th>ใครทำ</th><th>จัดการ</th></tr></thead><tbody>' + R.map((o) => (o.need.length ? o.need : [{ k: '', w: 'โลจิส', t: N.say(o).t, d: '' }]).map((n, i) => '<tr class="q"><td class="f1">' + so(o) + (i ? '' : '<small>' + esc(o.car) + '</small>') + '</td><td><b style="font-weight:600">' + esc(n.t) + '</b><small>' + esc(n.d) + '</small></td><td>' + tag(n.w === me ? 'cu' : '', n.w) + '</td><td><div class="row">' + doit(o, n) + '</div></td></tr>').join('')).join('') +
      s.map((x) => '<tr class="q"><td class="f1">' + x.a + '</td><td><b style="font-weight:600">' + x.t + '</b><small>' + x.d + '</small></td><td>' + tag(x.w === me ? 'cu' : '', x.w) + '</td><td><div class="row">' + x.h + '</div></td></tr>').join('') + '</tbody></table>';
  }

  /* ══ แถบเมื่อเลือก ══ */
  const chosen = () => Array.from(st.sel).map(by).filter(Boolean);
  function pick() {
    const s = chosen(); if (!s.length) return ''; const b = (a, t, n, c) => (n ? btn(a, t + (n < s.length ? ' ' + n : ''), '', 'sm' + (c || '')) : '');
    return '<div class="pick" role="region" aria-label="ออเดอร์ที่เลือก"><b>เลือก ' + s.length + ' ออเดอร์</b>' + (A.can.print ? b('print', ic('print') + 'พิมพ์', s.filter((o) => o.live && o.car !== 'KEX' && o.lab.k).length, ' pri') : '') + (A.can.tell ? b('post', 'เลื่อนส่ง', s.filter(canPost).length) + b('cancel', 'ยกเลิก', s.filter(canCancel).length) + b('back', A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', s.filter(canBack).length) : '') + (A.can.fix ? b('car2', 'เปลี่ยนรถ', s.filter(car1).length) : '') + b('pass', 'ผ่านเลย', s.filter(canPass).length) + btn('ans', ic('chat') + 'คัดลอกคำตอบ') + btn('copy', 'คัดลอกเลข') + '<button type="button" class="x" data-a="clear" aria-label="เลิกเลือก">' + ic('x') + '</button></div>';
  }
  const canPost = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost && o.st !== 'stop', canCancel = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost, canBack = (o) => (o.st === 'cancel' || o.st === 'post') && (A.own || !o.need.some((n) => n.k === 'ask')), canPass = (o) => A.head && o.left && o.st !== 'stop' && o.st !== 'data';

  /* ══ แผ่นรายละเอียด ══ */
  function drawer() {
    const o = st.open && by(st.open); if (!o) return ''; if (Fm.on(o.k)) return Fm.html(); const s = N.say(o), k = ' data-k="' + esc(o.k) + '"', c = A.can.see ? O.cust(o) : [], old = o.L.filter((u) => !o.use.includes(u) && !(u.st === 'cancel' && o.use.some((v) => v.code === u.code))), done = o.L.some((u) => u.st === 'done'), tl = story(o), ce = E.can(o), log = ((o.ed && o.ed.log) || []).slice().reverse();
    const box = (b, i) => '<div class="bx"><div class="row"><b style="font-weight:600">' + (b.t ? esc(b.t) : '1 กล่อง') + '</b><span class="mu">' + (b.z ? 'ใส่กล่อง ' + esc(b.z) : '') + (b.u.st === 'done' ? ' <span class="ok">' + (A.own && C.passed(b.u) ? 'ผ่าน ไม่ได้ยิง ' : 'แพ็กแล้ว ') + C.hm(b.u.at) + '</span>' : b.u.open ? ' กำลังแพ็ก' : '') + (b.u.carton ? ' ใช้กล่อง ' + esc(b.u.carton) : '') + '</span></div>' + b.items.map((x) => '<p><span>' + esc(x.n) + qa(x.s) + '<small class="mu c">' + esc(V.cd(x.s)) + '</small></span><b>×' + x.q + '</b></p>').join('') + (o.trk.length > 1 ? '<small class="mu c">' + esc(b.u.code) + '</small>' : '') + '</div>';
    return '<div class="dr" role="dialog" aria-label="ออเดอร์ ' + esc(o.so) + '"><header><div><span class="c">' + esc(o.so) + '</span><br>' + tag(tint(o), esc(s.t)) + (s.w ? ' <span class="mu">รอ' + s.w + ' ·</span>' : '') + late(o) + (edited(o) ? ' ' + tag('', 'แก้แล้ว') : '') + ' <span class="mu">' + esc([o.car, o.truck && (E.show(G.TruckRead.carsOf(o.truck)) || o.truck), o.day !== A.today() && 'ส่ง ' + C.dm(o.day)].filter(Boolean).join(' · ')) + (o.trk.length ? '<br><span class="c">' + esc(o.trk.slice(0, 3).join(' ')) + (o.trk.length > 3 ? ' …' : '') + '</span>' : '') + (o.con ? '<br>เลขงาน ' + esc(o.con) : '') + '</span></div>' + pinb(o) + '<button type="button" class="x" data-a="shut" aria-label="ปิด">' + ic('x') + '</button></header>' +
      track(o) + '<div class="act row">' + (o.live && ['no', 'old', 'ok'].includes(o.lab.k) && (o.car === O.VAN ? A.can.van : A.can.best) ? btn('print1', ic('print') + 'พิมพ์ใบปะหน้า', k, 'sm pri') + btn('look', 'ดูใบ', k) : '') + (A.can.fix && (ce.items || ce.who || ce.truck) ? btn('edit', 'แก้ไข', k) : '') + (A.can.tell ? (canPost(o) ? btn('post', 'เลื่อนส่ง', k) : '') + (canCancel(o) ? btn('cancel', 'ยกเลิก', k) : '') + (canBack(o) ? (o.ghost ? (A.own ? btn('unghost', 'ไม่ต้องจำแล้ว', k) : '') : btn('back', A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', k)) : '') : '') + (A.lead && o.live && (o.part || o.st === 'done') ? btn('reset', 'ให้ตรวจใหม่', k) : '') + (canPass(o) ? btn('pass', 'ผ่านเลย', k) : '') + '</div>' +
      o.need.map((n) => '<section class="ask"><b class="bad">' + esc(n.t) + '</b><br>' + esc(n.d) + '<div class="row" style="margin-top:8px">' + doit(o, n) + '</div></section>').join('') + (by1(o) ? '<section>' + esc(by1(o)) + (o.when ? ' แจ้ง ' + o.when : '') + '</section>' : '') +
      (o.st === 'erp' ? '' : '<section class="an"><p>' + esc(reply([o])) + '</p>' + btn('ans', ic('chat') + 'คัดลอกคำตอบ', k) + '</section>') +
      (o.bx.length ? '<section><h3>' + (o.bx.length > 1 ? o.bx.length + ' กล่อง ต้องไปด้วยกัน' : 'ของในกล่อง') + '</h3>' + o.bx.map(box).join('') + '</section>' : o.items.length ? '<section><h3>ของ</h3><div class="bx">' + o.items.map((x) => '<p><span>' + esc(x.n) + qa(x.s) + (C.plain(x.s) ? '<small class="mu c">' + esc(V.cd(x.s)) + '</small>' : '') + '</span><b>' + (x.q ? '×' + x.q : '?') + '</b></p>').join('') + '</div></section>' : '') +
      (c.length ? '<section><h3>ผู้รับ</h3>' + c.map((x) => '<p class="to"><b>' + esc(x.cust || 'ไม่มีชื่อ') + '</b> ' + x.phones.map((t) => '<a href="tel:' + esc(t.replace(/[^\d+]/g, '')) + '">' + esc(t) + '</a>').join(' ') + '<br>' + esc(x.addr || 'ไม่มีที่อยู่') + (x.at ? '<br>นัด ' + esc(x.at) : '') + (x.cod ? '<br><b>เก็บเงินปลายทาง ' + x.cod.toLocaleString('en-US') + ' บาท</b>' : '') + x.pays.concat(x.notes).map((t) => '<br>' + esc(t)).join('') + '</p>').join('') + '</section>' : '') +
      (old.length ? '<section><h3>ใบก่อนหน้า</h3>' + old.map((u) => '<p class="to"><span class="c">' + esc(u.code) + '</span> ' + (u.at ? 'แพ็กแล้ว ' + C.dm(C.dayOf(u.at)) + ' ' + C.hm(u.at) : V.status(u)[1]) + '</p>').join('') + '</section>' : '') +
      (log.length ? '<section><h3>ประวัติการแก้</h3><ul class="tl">' + log.map((x) => '<li><time>' + (C.dayOf(x.at) === A.today() ? '' : C.dm(C.dayOf(x.at)) + ' ') + C.hm(x.at) + '</time><span>' + esc((x.own ? '' : 'โลจิส ') + String(x.by || '').replace(/^โลจิส\s*/, '')) + '<br>' + esc(x.t) + '</span></li>').join('') + '</ul></section>' : '') + W.html(o, tale) +
      '<section style="border:0">' + (tl.length ? '<h3>เรื่องที่เกิดขึ้น</h3>' : '') + '<ul class="tl">' + tl.map((e) => '<li><time>' + (C.dayOf(e.t) === A.today() ? '' : C.dm(C.dayOf(e.t)) + ' ') + C.hm(e.t) + '</time><span>' + e.h + '</span></li>').join('') + '</ul>' + (!A.clips && A.own && tale && tale.k === o.k && tale.clip ? '<a class="btn sm" style="margin-top:10px" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(tale.clip) + '">ดูวิดีโอตอนแพ็ก</a> ' : '') + (A.own && done ? '<a class="btn sm" style="margin-top:10px" href="../shiftlog/' + G.TeamGate.q() + '#err=' + encodeURIComponent(o.so) + '">ลูกค้าได้ของผิด จดลงสมุดกะ</a>' : '') + '</section></div>';
  }
  /** ไฟล์เข้า พิมพ์ใบ แจ้งยกเลิก แพ็ก · คลังเห็นทุกครั้งที่ยิง โลจิสเห็นแค่แพ็กเสร็จ ไม่มีชื่อน้อง */
  function story(o) {
    const l = [], add = (t, h) => { if (t) l.push({ t, h }); }, at = o.use.length ? o.use.map((u) => u.in_at).sort((a, b) => Date.parse(a) - Date.parse(b))[0] : o.in_at, h = A.hist.find((x) => x.n && Date.parse(x.n.in) === Date.parse(at)), mine = tale && tale.k === o.k && tale.ev;
    if (!o.ghost) add(at, 'เข้าจากไฟล์' + (h ? ' ' + esc(h.name) + (h.by ? ' ' + esc(h.by) : '') : '')); if (o.lab.k === 'ok') add(o.lab.at, 'พิมพ์ใบปะหน้าแล้ว' + (A.own && o.lab.by ? ' ' + esc(o.lab.by) : ''));
    (o.notes || []).forEach((n) => { if (mine && n.ids.length && n.act !== 'back') return; add(n.at, esc(n.own ? (A.own && n.who !== 'คลัง' ? n.who : 'คลัง') : 'โลจิส ' + n.who.replace(/^โลจิส\s*/, '')) + ' แจ้ง' + ({ cancel: 'ยกเลิก', post: 'เลื่อนไป ' + dm(n.to), back: 'ขอกลับมาส่ง' }[n.act] || '') + (n.ids.length ? '' : n.act === 'back' ? '' : ' ก่อนไฟล์เข้า')); });
    if (mine) { let p = null; mine.forEach((e) => { if (e.k === 'clip' || e.k === 'close' || (e.x && e.x.src === 'edit')) return; if (p && e.k === 'ok' && !e.no && p.k === 'ok' && !p.no && p.s === e.s && p.st === e.st) { p.n += e.n || 1; p.o.h = p.w + ' ×' + p.n; return; } const w = V.what(e) + (e.s && e.k !== 'nolabel' ? ' ' + esc(e.k === 'unknown' ? e.s : V.nm(A.db, e.s)) : '') + (e.x && e.x.to ? ' ' + dm(e.x.to) : '') + (e.k === 'pass' && e.x && e.x.why ? ' ' + esc(e.x.why) : '') + (e.sn ? ' <span class="mu">' + esc(e.sn) + '</span>' : ''), x = { t: e.t, h: w }; l.push(x); p = { k: e.k, s: e.s, st: e.st, no: e.no, n: e.n || 1, w, o: x }; }); }
    else o.use.forEach((u, i) => { if (u.st === 'done' && u.at) add(u.at, 'แพ็กเสร็จ' + (o.n > 1 ? ' กล่อง ' + (i + 1) + '/' + o.n : '')); });
    return l.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  }
  async function tell(o) {
    const sg = [o.k, o.ok, o.st, o.L.length, o.in_at, o.items.map((i) => i.s + i.q)].join('|'); if (!A.own || !o.L.length || (tale && tale.sg === sg)) return; tale = { k: o.k, sg, ev: null, clip: '' };
    try { const l = await Promise.all(o.L.slice(0, 8).map((u) => A.api.story(u.id).then((r) => r.ev.map((e) => Object.assign({ l: u.id }, e))))); if (!tale || tale.sg !== sg) return; tale.ev = l.reduce((a, b) => a.concat(b), []).sort((a, b) => Date.parse(a.t) - Date.parse(b.t)); const c = tale.ev.find((e) => e.k === 'clip'); tale.clip = c ? c.l : ''; put('o-dr', drawer()); W.mount(); Fm.mount(); } catch (e) { /* เน็ตหลุด: โชว์เท่าที่รู้ */ }
  }

  /* ══ วาด ══ */
  const put = (id, h) => { if (A.put(id, h)) $(id).hidden = !h; };
  function days() {
    const t = A.today(), s = new Set([t]); A.view().list.forEach((o) => o.days.forEach((d) => s.add(d))); const next = C.dayOf(Date.parse(t + 'T12:00:00+07:00') + 864e5);
    const h = Array.from(s).filter((d) => d >= C.dayOf(A.now() - 7 * 864e5)).sort().reverse().map((d) => '<option value="' + d + '"' + (d === day() ? ' selected' : '') + '>' + (d === t ? 'วันนี้ ' : d === next ? 'พรุ่งนี้ ' : '') + C.dm(d) + '</option>').join(''); A.put('o-day', h);
  }
  function paint() {
    A.state(); if (A.missing()) { put('o-list', '<div class="strip bad" role="alert"><span>ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า</span></div>'); return; } if (!A.ready()) return;
    st.sel.forEach((k) => { if (!by(k)) st.sel.delete(k); }); FT = fate(); const r = rows(); days(); put('o-tiles', tiles(base())); put('o-note', notes(r) + (st.from || st.q || day() !== A.today() ? '' : Iv.strip()) + vanAsk()); put('o-list', list(r)); clock(); put('o-pick', pick()); put('o-dr', drawer()); W.mount(); Fm.mount(); const o = st.open && by(st.open); if (o && !Fm.on(o.k)) tell(o); $('o-send').hidden = !A.can.send && !A.can.best; $('o-inv').hidden = !A.can.act; P.draw();
  }
  function vanAsk() { if (!isVan()) return ''; const l = P.issues().filter((x) => x.l.length && !['phone', 'addr'].includes(x.k)); return l.length ? '<details class="strip wr"><summary><b>รถบริษัท เรื่องที่ควรดู ' + l.length + '</b></summary>' + l.map((x) => '<p>' + esc(x.t) + ' <span class="c" style="white-space:normal">' + x.l.slice(0, 12).map(esc).join(' ') + (x.l.length > 12 ? ' …' : '') + '</span></p>').join('') + '</details>' : ''; }

  /* ══ เลื่อน ยกเลิก กลับมาส่ง ══ */
  const packed = (l) => { const n = l.filter((o) => o.ok > 0 || o.L.some((u) => C.have(u) > 0)).length; return n ? '<p class="bad"><b>แพ็กแล้ว ' + n + ' ออเดอร์</b> คลังต้องดึงกล่องออก</p>' : ''; }, codes = (l) => '<p class="c" style="margin:4px 0 12px;white-space:normal;line-height:1.9">' + l.slice(0, 14).map((o) => esc(o.so)).join(' &nbsp; ') + (l.length > 14 ? ' และอีก ' + (l.length - 14) : '') + '</p>';
  const plus = (n) => C.dayOf(Date.parse(A.today() + 'T12:00:00+07:00') + n * 864e5);
  function askPost(l, miss) { job = { l, miss: miss || null }; const n = miss ? miss.length : l.length; A.dlg((miss ? 'จำไว้ เลื่อนส่ง ' + n + ' เลข' : 'เลื่อนส่ง ' + n + ' ออเดอร์'), (miss ? '' : codes(l) + packed(l)) + '<div class="row">' + [['พรุ่งนี้ ' + C.dm(plus(1)), plus(1)], ['มะรืน ' + C.dm(plus(2)), plus(2)], ['ยังไม่รู้วัน', '']].map((x) => btn('dopost', x[0], ' data-t="' + x[1] + '"', 'big')).join('') + '</div><label class="row mu" style="margin-top:14px">วันอื่น <input type="date" class="inp" id="o-to" min="' + plus(1) + '" max="' + plus(90) + '"></label>'); }
  function askCancel(l) { job = { l, miss: null }; A.dlg('ยกเลิก ' + l.length + ' ออเดอร์', codes(l) + packed(l) + '<div class="row">' + btn('docancel', 'ยืนยันยกเลิก', '', 'big pri') + btn('dx', 'ไม่ยกเลิก', '', 'big') + '</div>'); }
  /** หัวหน้าให้ผ่านโดยไม่ยิง · เหตุผลแรก (ทดลองระบบ) ไม่เข้าไฟล์ส่ง Inventory */
  function askPass(l, skip) {
    job = { l }; const h = l.filter((o) => o.st === 'hold').length;
    A.dlg('ให้ผ่าน ' + l.length + ' ออเดอร์ โดยไม่ยิงตรวจ', codes(l) + (h ? '<p class="bad"><b>พักไว้อยู่ ' + h + ' ออเดอร์</b> เช็กว่าของครบแล้ว</p>' : '') + (skip ? '<p class="mu">อีก ' + skip + ' ออเดอร์ข้อมูลยังไม่ครบ หรือรอเลือกใบ ผ่านไม่ได้</p>' : '') + '<p>ขึ้นเป็นแพ็กแล้ว ทุกเครื่องเลิกรอยิง เลือกเหตุผล</p><div class="pl">' + C.PASS.map((w, i) => '<button type="button" class="btn" data-a="dopass" data-w="' + w + '"><span>' + w + '</span><small class="mu">' + (i ? 'อยู่ในไฟล์ส่ง Inventory' : 'ไม่อยู่ในไฟล์ส่ง Inventory') + '</small></button>').join('') + '</div>');
  }
  function pass(l, w) {
    A.shut(); const L = [], back = [];
    l.forEach((o) => o.use.filter((u) => u.st !== 'done' && u.st !== 'cancel').forEach((u) => { if (u.st === 'post') L.push(['due', u.id]); L.push(['pass', u.id, { x: { why: w } }]); back.push(['reset', u.id]); if (u.st === 'post') back.push(was(u)); if (u.st === 'hold') back.push(['open', u.id], ['hold', u.id, { x: { why: u.why } }]); }));
    return emit(L, 'ให้ผ่าน ' + l.length + ' ออเดอร์แล้ว', back);
  }
  const chunk = async (l, f) => { for (let i = 0; i < l.length; i += 100) if (!await f(l.slice(i, i + 100))) return false; return true; };
  const SAID = { stop: 'หยุดทัน', pull: 'แพ็กแล้ว คลังต้องดึงกล่องออก', wait: 'จำไว้ หยุดให้ตอนไฟล์เข้า', ask: 'ขอกลับมาส่งแล้ว รอคลังรับ', same: 'แจ้งไว้แล้ว', sent: 'ส่งไปแล้ว ยกเลิกไม่ทัน', live: 'ยังส่งตามปกติอยู่แล้ว', none: 'ไม่มีในระบบ' };
  /** โลจิสแจ้ง: ฐานตอบทีละเลขว่าหยุดทันไหม */
  async function ring(act, list, to) {
    const got = {}; const ok = await chunk(list, async (c) => { try { const r = await A.box.tell(Object.assign({ id: C.uid(), act, codes: c }, to ? { to } : {})); (r.res || []).forEach((x) => { (got[x.r] = got[x.r] || []).push(x.c); }); return true; } catch (e) { A.toast(A.fail(e), null, true); return false; } });
    if (!ok) return; st.sel.clear(); await A.y.pull(); A.stale(); paint(); const k = Object.keys(got); if (k.some((x) => ['pull', 'sent', 'none'].includes(x))) A.dlg('แจ้งแล้ว', k.map((x) => '<p><b class="' + (['pull', 'sent', 'none'].includes(x) ? 'bad' : 'ok') + '">' + (SAID[x] || x) + ' ' + got[x].length + '</b> <span class="c" style="white-space:normal">' + got[x].map(esc).join(' ') + '</span></p>').join('')); else A.toast((k.length === 1 && k[0] === 'ask' ? '' : 'แจ้งคลังแล้ว ') + k.map((x) => SAID[x] + ' ' + got[x].length).join(' · '));
  }
  async function emit(L, t, back) { L.forEach((x) => A.emit(x[0], x[1], x[2])); A.stale(); st.sel.clear(); paint(); if (await A.sent()) A.toast(t, typeof back === 'function' ? back : back && back.length ? () => emit(back, 'คืนแล้ว') : null); }
  const was = (u) => (u.st === 'post' ? ['set-post', u.id, u.to_day ? { x: { to: u.to_day } } : {}] : u.st === 'cancel' ? ['set-cancel', u.id] : ['restore', u.id]), note = (p, t) => A.run((api, rev) => api.note(Object.assign({ st: A.st.id, sn: A.st.name }, p), rev), t);
  async function change(act, l, to, miss) {
    A.shut(); const w = act === 'post' ? 'เลื่อน' : 'ยกเลิก'; if (!A.own) { ring(act, miss || l.map((o) => o.so), to); return; }
    const L = [], back = [], bare = miss ? miss.slice() : [];
    l.forEach((o) => { if (!o.L.length) { bare.push(o.so); return; } o.use.filter((u) => u.re || !C.dead(u) || u.st === 'post').forEach((u) => { L.push(['set-' + act, u.id, to ? { x: { to } } : {}]); if (!u.re) back.push(was(u)); }); });
    const told = []; if (bare.length && !await chunk(bare, (c) => { const id = C.uid(); c.forEach((x) => told.push({ op: 'undo', b: id, c: x })); return note({ op: 'add', id, act, to: to || undefined, codes: c }, L.length || !miss ? '' : 'จำ ' + bare.length + ' เลขไว้แล้ว หยุดให้ตอนไฟล์เข้า'); })) return;
    const undo = async () => { for (const n of told) if (!await note(n)) return; if (back.length) await emit(back, 'คืนแล้ว'); else { A.stale(); paint(); A.toast('คืนแล้ว'); } };
    if (L.length) await emit(L, w + ' ' + l.length + ' ออเดอร์แล้ว', back.length || told.length ? undo : null); else { st.sel.clear(); A.stale(); paint(); if (!miss) A.toast(w + ' ' + l.length + ' ออเดอร์แล้ว', undo); }
  }
  async function back(l) {
    if (!A.own) { ring('back', l.map((o) => o.so)); return; } const L = [], old = [];
    for (const o of l) { const n = o.notes.find((x) => x.act !== 'back' && x.st === 'on' && !x.ids.length); if (!o.L.length) { if (n && !await note({ op: 'undo', b: n.b, c: n.c })) return; continue; } o.use.filter(C.dead).forEach((u) => { L.push(['restore', u.id]); old.push(was(u)); }); }
    if (L.length) await emit(L, 'กลับมาส่ง ' + l.length + ' ออเดอร์แล้ว', old); else { st.sel.clear(); A.stale(); paint(); }
  }
  /** ปุ่มในแถวติดอยู่: ใบที่เรื่องนั้นพูดถึง */
  const about = (o, k) => { const n = o.need.find((x) => x.k === k); return (n && n.u) || []; }, nt = (o) => (o.need.find((x) => x.k === 'ask') || {}).n;

  /* ══ แก้ข้อมูลออเดอร์ ══ */
  const save = (p, t) => A.run((api, rev) => api.oload(Object.assign({ edit: true, id: C.uid(), name: 'แก้ที่หน้าออเดอร์', labels: [], names: {}, ords: [] }, p), rev), t).then((r) => { A.stale(); paint(); return r; });
  function openFix(o) {
    const S = G.OrdItem.reader(A); S.hold(o.hold);
    const F = { o, S, z: null, X: null, again() { F.z = S.out(); const n = F.z.issues.filter((i) => !i.ok && !i.off).length; A.dlg('ออเดอร์ ' + esc(o.so), '<div class="tb"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์</th><th>รายการ</th><th>ขาดอะไร</th><th>เติมตรงนี้</th></tr></thead><tbody>' + F.z.issues.map(F.X.row).join('') + '</tbody></table></div>' + F.X.fresh(F.z.add) + '<div class="row" style="margin-top:14px"><button type="button" class="btn big pri" data-a="fixok">' + (n ? 'บันทึก ยังเหลือ ' + n + ' จุด' : 'บันทึก เริ่มงานได้') + '</button></div>', true); } };
    F.X = G.OrdFix.create({ A, S, list: () => F.z.issues, again: () => F.again(), keep: true }); fx = F; Object.assign(ACT, F.X.act); ACT.size = (d) => { const o1 = d.z && by(d.k); if (o1) Fm.size(o1, d.z); else F.X.act.size(d); }; F.again();
  }
  /** บาร์โค้ดนี้คือสินค้าตัวไหน: ของในใบที่ยิงตอนนั้นขึ้นก่อน */
  function matches(code, q) {
    const b = A.y.st().bars.find((x) => x.code === code), u = b && b.label && C.byId(A.db, b.label), first = u ? u.items.map((i) => C.plain(i.s)) : [], s = C.up(q); const l = Object.keys(A.db.P).filter((k) => !s || k.includes(s) || C.up(A.db.P[k].n).includes(s)).sort((x, y) => first.includes(y) - first.includes(x) || (A.db.P[x].n < A.db.P[y].n ? -1 : 1));
    return l.slice(0, 40).map((k) => '<button type="button" class="btn" data-a="domatch" data-k="' + esc(code) + '" data-s="' + esc(k) + '"><span>' + esc(A.db.P[k].n) + '</span><small class="c mu">' + esc(k) + '</small></button>').join('') || '<p class="mu">ไม่พบสินค้านี้</p>';
  }
  function askMatch(code) { A.dlg('บาร์โค้ด <span class="c">' + esc(code) + '</span> คือสินค้าตัวไหน', '<input class="inp" id="o-mq" type="search" data-code="' + esc(code) + '" autocomplete="off" placeholder="ชื่อหรือรหัสสินค้า" aria-label="ค้นหาสินค้า" style="width:100%"><div class="pl" id="o-ml">' + matches(code, '') + '</div>'); }
  function vanDlg(k) { const t = P.vans()[k]; if (!t) return; const w = P.van(t); A.dlg(esc(t.say + ' ' + t.who), (w.line && !w.line[1] ? '<p class="bad"><b>ข้อมูลเปลี่ยนหลังแจ้งเมื่อ ' + w.line[0] + ' ต้องแจ้งใหม่</b></p>' : '') + '<pre class="msg" tabindex="0">' + esc(P.line(t)) + '</pre><div class="row" style="margin-top:12px">' + btn('vline', ic('copy') + 'คัดลอก แล้วไปคันถัดไป', ' data-k="' + esc(k) + '" data-n="1"', 'pri') + btn('vsee', 'ดูใบงาน', ' data-k="' + esc(k) + '"', ' ') + '</div>', true); }

  /* ══ ปุ่ม ══ */
  const of = (d) => (d.k ? [by(d.k)].filter(Boolean) : chosen()), sure = (f) => (d, b) => A.sure(b, () => f(d, b));
  const ACT = {
    car: (d) => { const f = FT[d.k], hot = f && (f.late || f.short) && O.tile(base(), d.k).left > 0; st.car = d.k; st.view = hot ? 'left' : st.view === 'left' ? 'all' : st.view; q0(); }, view: (d) => { st.view = d.k; q0(); }, more: () => { st.more += 120; paint(); }, clear: () => { st.sel.clear(); paint(); }, open: (d) => { if (!Fm.leave()) return; st.open = st.open === d.k ? '' : d.k; tale = null; paint(); }, shut: () => { if (!Fm.leave()) return; st.open = ''; paint(); }, dx: () => A.shut(), undo: () => A.undo(), unfrom: () => { st.from = ''; G.history.replaceState(null, '', G.location.pathname + G.location.search); paint(); }, unq: () => q0(),
    print: (d) => P.ask(d.k === 'new' ? base().filter(inCar).filter((o) => O.print(o) && o.left) : chosen(), d.k === 'new'), print1: (d) => P.ask(of(d)), look: (d) => { const o = by(d.k); if (o) P.look(o); }, slip: () => P.ask(base().filter((o) => o.car === O.BI)),
    vjob: (d) => { const t = P.vans()[d.k]; if (!t) return; const s = new Set(t.stops.reduce((a, x) => a.concat(x.orders.map((u) => C.up(u.so))), [])); P.ask(base().filter((o) => o.car === O.VAN && s.has(o.so))); }, vline: async (d) => { const M = P.vans(), t = M[d.k]; if (!t || !await P.told(t)) return; paint(); if (!d.n) return; const n = Object.keys(M).find((k) => k !== d.k && !(P.van(M[k]).line || [])[1]); if (n) vanDlg(n); else A.shut(); }, van: (d) => vanDlg(d.k), vsee: (d) => { const t = P.vans()[d.k]; if (t) P.paper(t); },
    copy: () => { const l = chosen(); A.copy(l.map((o) => o.so + (o.trk.length ? '\t' + o.trk.join(' ') : '')).join('\n'), 'คัดลอก ' + l.length + ' เลขแล้ว'); }, copy1: (d) => A.copy(d.k),
    /** วางแชท (n) = ตอบทุกเลขที่วางมา รวมเลขที่ไม่มีในระบบ · แถวเดียว (k) · ที่ติ๊กไว้ = เปิดให้ดูข้อความที่คัดลอกไปแล้วด้วย */
    ans: async (d) => { const f = st.q && !d.k ? O.find(A.view().list, st.q) : null, m = f && f.many ? f : null, one = d.k && by(d.k), t = reply(one ? [one] : d.n && m ? m.hit : chosen(), m ? m.miss : []), ok = await A.copy(t, 'คัดลอกคำตอบแล้ว วางในแชทได้เลย'); if (!one && !d.n) A.dlg(ok ? 'คัดลอกแล้ว วางในแชทได้เลย' : 'กดค้างที่ข้อความเพื่อคัดลอก', '<pre class="msg" tabindex="0">' + esc(t) + '</pre>'); },
    pin: (d) => { const on = pin.flip(d.k); paint(); if (on) A.toast('ปักหมุดแล้ว อยู่บนสุด เฉพาะเครื่องนี้'); }, unpin: () => { const l = pin.list(); pin.set([]); paint(); A.toast('เอาหมุดออกแล้ว ' + l.length, () => { pin.set(l); paint(); }); },
    post: (d) => { const l = of(d).filter(canPost); if (l.length) askPost(l); }, cancel: (d) => { const l = of(d).filter(canCancel); if (l.length) askCancel(l); }, back: (d) => back(of(d).filter(canBack)), dopost: (d) => change('post', job.l, d.t, job.miss), docancel: () => change('cancel', job.l, ''),
    pass: (d) => { const s = of(d), l = s.filter(canPass); if (l.length) askPass(l, s.filter((o) => o.live && (o.st === 'stop' || o.st === 'data')).length); }, dopass: (d) => pass(job.l, d.w),
    later: (d) => { const f = O.find(A.view().list, st.q), l = f ? f.miss.filter((c) => /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c)) : []; if (!l.length) return; if (d.k === 'post') askPost([], l); else change('cancel', [], '', l); },
    unghost: (d) => { const n = by(d.k).ghost; note({ op: 'undo', b: n.b, c: n.c }, 'ลบแล้ว ไม่หยุดออเดอร์นี้').then(() => { st.open = ''; A.stale(); paint(); }); },
    car2: (d) => { const g = d.k ? O.vans(base().filter((o) => o.car === O.VAN && (o.live || o.st === 'erp'))).find((x) => x.key === d.k) : null; Fm.askMove((g ? g.list : chosen()).filter(car1), d.k); },
    size: (d) => { const o = by(d.k); if (o) Fm.size(o, d.z); }, fill: (d) => openFix(by(d.k)), fixok: async () => { const F = fx, z = F.z, o = F.o, me = (x) => O.key(x.car, x.so) === o.k, x0 = z.ords.find(me), ed = E.filled(o, x0), ords = x0 ? z.ords.map((x) => (x === x0 ? Object.assign({}, x, { ed }) : x)) : z.ords.concat({ car: o.car, so: o.so, day: (z.labels[0] || {}).day || o.day, ed }); const add = A.lead ? z.add : [], r = await save({ labels: z.labels, names: z.names, ords, add }, z.labels.length ? o.so + ' ครบแล้ว เข้าระบบแล้ว' : 'บันทึกแล้ว'); if (!r) return; A.shut(); if (add.length) { await G.OrdItem.settle(A); paint(); } }, addnew: async (d, b) => { const o = by(d.k), l = o.need.reduce((a, n) => a.concat(n.nw || []), []); b.disabled = true; if (l.length) await G.OrdItem.add(A, l); else await G.OrdItem.settle(A); A.stale(); paint(); }, drophold: sure((d) => { const o = by(d.k); save({ ords: [{ car: o.car, so: o.so, day: o.day, hold: null }] }, 'ใช้ของเดิมต่อ'); }),
    dupyes: sure((d) => { const o = by(d.k); if (!A.own) { ring('back', [o.so]); return; } emit(about(o, 'dup').concat(about(o, 'two')).map((u) => ['restore', u.id]), o.so + ' ส่งอีกครั้ง'); }), dupno: sure((d) => { const o = by(d.k), two = about(o, 'two'); if (!A.own) { ring('cancel', two.length ? two.map((u) => u.code) : [o.so]); return; } emit(about(o, 'dup').concat(two).map((u) => ['set-cancel', u.id]), two.length ? 'ใช้ใบเดิม' : o.so + ' ไม่ส่ง'); }),
    swap: sure((d) => { const o = by(d.k), L = []; about(o, 'two').forEach((u) => { const x = u.re && C.byId(A.db, u.re.l); if (x && C.todo(x)) L.push(['set-cancel', x.id]); L.push(['restore', u.id]); }); emit(L, 'ใช้ใบใหม่แทน'); }), take: sure((d) => { const n = nt(by(d.k)); note({ op: 'take', b: n.b, c: n.c }, 'รับแล้ว กลับมาส่ง').then(paint); }), drop: sure((d) => { const n = nt(by(d.k)); note({ op: 'drop', b: n.b, c: n.c }, 'จดแล้วว่าไม่รับ').then(paint); }),
    pulled: (d) => { const o = by(d.k); emit(about(o, 'pull').map((u) => ['pulled', u.id]), 'จดแล้ว ดึงกล่อง ' + o.so + ' ออกแล้ว'); }, keep: sure((d) => emit(about(by(d.k), 'chg').map((u) => ['keep', u.id]), 'ใช้กล่องเดิม')), reset: sure((d) => { const o = by(d.k), l = d.n ? about(o, d.n) : o.use.filter((u) => u.at || C.have(u)); emit(l.map((u) => ['reset', u.id]), o.so + ' ให้ตรวจใหม่'); }),
    diffok: (d) => A.run((api, rev) => api.omark(about(by(d.k), 'diff').map((u) => ({ k: 'diff:' + u.id, s: '1' })), rev), 'จดแล้ว พิมพ์ได้').then(() => { A.stale(); paint(); }), stray: sure((d) => A.run((api, rev) => api.match(d.k, '', rev), 'จดแล้ว ไม่เตือนอีก').then(paint)), nofc: (d) => A.copy('คลังยังไม่ได้รับไฟล์ ' + d.k + ' ของวันนี้ ตัดรอบ ' + d.t + ' รบกวนส่งให้หน่อย ถ้าวันนี้ไม่มีงานช่วยบอกด้วย'), nofk: sure((d) => A.run((api, rev) => api.ok('cut:' + d.k + ':' + A.today(), '', rev), 'จดแล้ว วันนี้ไม่เตือนอีก').then(paint)),
    match: (d) => askMatch(d.k), domatch: async (d) => { if (await A.run((api, rev) => api.match(d.k, d.s, rev), 'จับคู่แล้ว ยิงใหม่ได้เลย')) { A.shut(); paint(); } }, older: async () => { try { found = await A.api.find(st.q); } catch (e) { A.toast(A.fail(e), null, true); return; } paint(); },
  };
  function q0() { st.q = ''; $('o-q').value = ''; st.more = STEP; found = null; paint(); }
  /** วางหลายเลข = ติ๊กที่เจอให้เลย */
  function search(v, tick) { st.q = v.trim(); st.more = STEP; found = null; if (!st.q) { paint(); return; } const f = O.find(A.view().list, st.q); if (tick && f && f.many) { st.sel.clear(); f.hit.forEach((o) => { if (o.st !== 'erp') st.sel.add(o.k); }); } paint(); }
  function events() {
    D.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-a]'); if (b) { const f = ACT[b.dataset.a] || Fm.act[b.dataset.a] || P.act[b.dataset.a] || W.act[b.dataset.a] || Iv.act[b.dataset.a]; if (f && b.type !== 'checkbox') f(b.dataset, b); return; }
      const r = e.target.closest && e.target.closest('tr[data-o]'); if (r && e.target.type !== 'checkbox' && !(e.target.closest('td.k')) && !String(G.getSelection() || '')) ACT.open({ k: r.dataset.o }); else if (r && e.target.closest('td.k') && e.target.type !== 'checkbox') { const c = r.querySelector('input'); if (c) c.click(); }
    });
    D.addEventListener('change', (e) => {
      const t = e.target; if (Fm.change(t)) return; if (t.dataset.c) { if (t.checked) st.sel.add(t.dataset.c); else st.sel.delete(t.dataset.c); paint(); } else if ('all' in t.dataset) { rows().l.forEach((o) => { if (o.st === 'erp' && t.checked) return; if (t.checked) st.sel.add(o.k); else st.sel.delete(o.k); }); paint(); } else if (t.id === 'o-day') { st.day = t.value === A.today() ? '' : t.value; st.from = ''; q0(); }
      else if (t.dataset.a === 'pck') P.act.pck(t.dataset); else if (t.id === 'o-to' && t.value) ACT.dopost({ t: t.value }); else if (t.dataset.f && t.closest('#dlg') && fx) setTimeout(() => { if (t.isConnected) fx.X.put(t); }, 0);
    });
    $('o-dr').addEventListener('input', Fm.input); $('o-dr').addEventListener('keydown', (e) => { if (e.key === 'Enter') Fm.enter(e); });
    $('dlg').addEventListener('input', (e) => { if (e.target.id === 'o-mq') $('o-ml').innerHTML = matches(e.target.dataset.code, e.target.value); });
    $('o-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => search(e.target.value, false), 160); });
    /* ช่องบรรทัดเดียวทิ้งการขึ้นบรรทัดใหม่ เลขจะติดกัน: แปลงเป็นเว้นวรรคก่อน */
    $('o-q').addEventListener('paste', (e) => { const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (!t) return; e.preventDefault(); clearTimeout(qt); e.target.value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search(e.target.value, true); });
    D.addEventListener('paste', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || $('dlg').open) return; const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (e.clipboardData && e.clipboardData.files.length) { A.toast('ไฟล์วางที่หน้าวางไฟล์', null, true); return; } if (!t) return; e.preventDefault(); $('o-q').value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search($('o-q').value, true); });
    D.addEventListener('submit', (e) => { e.preventDefault(); Fm.submit(e.target); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('dlg').open && !$('o-see').open) { if (st.open) ACT.shut(); else if (st.q && D.activeElement === $('o-q')) q0(); } if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !$('dlg').open) { e.preventDefault(); $('o-q').focus(); } if (e.key === 'Enter' && e.target.closest && e.target.closest('#dlg') && e.target.dataset.f) { e.preventDefault(); e.target.blur(); } });
  }
  function route() {
    const h = G.location.hash, m = /^#(find|in|car)=(.+)$/.exec(h); if (h === '#need') { st.view = 'need'; st.from = ''; } if (h === '#inv' && A.can.act) Iv.open(); if (!m) return; const v = decodeURIComponent(m[2]);
    if (m[1] === 'find') { $('o-q').value = v; st.q = v; const f = O.find(A.view().list, v); if (f && f.hit.length === 1) st.open = f.hit[0].k; } else if (m[1] === 'in' && !isNaN(Date.parse(v))) { st.from = v; st.view = 'all'; } else if (m[1] === 'car' && O.CARS.includes(v)) st.car = v;
  }

  async function boot(x) {
    pin = N.pins(() => (A && A.now ? A.now() : Date.now())); A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else if (P) paint(); } }); P = G.OrdDocs.create(A, { day, list: () => { const t = A.today(); return A.view().list.filter((o) => O.on(o, day(), t)); }, done: () => { A.stale(); paint(); } });
    Fm = G.OrdForm.create(A, { by, dOf: P.dOf, list: () => A.view().list, paint: (all) => { if (all) st.sel.clear(); A.stale(); paint(); }, show: (k) => { st.open = k; paint(); } });
    { const n = (k) => { const t = A.today(); return O.tile(A.view().list.filter((o) => O.on(o, t, t)), '')[k]; }; Iv = G.OrdInv.create(A, { left: () => n('left'), done: () => n('done'), paint }); }
    W = G.OrdClip.create(A, { paint, open: (k) => { st.open = k; tale = null; paint(); } }); if (A.can.act) setTimeout(() => G.ScanClip.sweep(A.api), 6000);
    $('o-load').hidden = true; $('o-main').hidden = false; $('o-send').href = files(); events(); await A.y.pull(); route(); paint(); G.addEventListener('hashchange', () => { route(); paint(); });
    if (!A.ready() && !A.missing()) put('o-list', '<div class="strip bad" role="alert"><span>ต่อฐานข้อมูลไม่ได้ เช็กเน็ตแล้วรอสักครู่ ลองให้เองเรื่อย ๆ</span></div>');
    setInterval(() => { if (!D.hidden) paint(); }, 60000);
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
