/**
 * @file ord-app.js — หน้าออเดอร์: ทุกขนส่ง ทุกสถานะ หน้าเดียว ทีมคลังกับโลจิสใช้ร่วมกัน เห็นข้อมูลเดียวกันทันที
 *
 * บนลงล่าง: ขนส่ง 4 เจ้า เหลือกี่ออเดอร์ รถมากี่โมง แพ็กนำหรือตามรถอยู่ (ord-race.js) → ทางเดินงาน (1 ออเดอร์อยู่ช่องเดียว รวมกันตรงยอดทั้งหมด) → ตาราง 1 ออเดอร์ 1 แถว: ถึงไหนแล้ว รอใคร เวลารถ (ord-track.js)
 * ออเดอร์ที่เพิ่งแพ็กครบ กล่องในแถวปิดให้เห็นก่อนย้ายไปรวมกับที่เสร็จแล้ว · ชี้ชื่อสินค้าเห็นรูป (ord-peek.js)
 * แถบน้องกล่องใต้ขนส่ง: ตอนนี้ควรทำอะไรก่อน บอกทีละเรื่อง (ord-guide.js) · ยิงใบปะหน้าตอนเปิดหน้านี้อยู่ = เด้งไปเปิดออเดอร์นั้น ไม่นับเป็นการตรวจ (ord-jump.js) · แพ็กครบทุกเจ้า = การ์ดสรุปวัน ก๊อปส่ง LINE (ord-day.js)
 * กดแถว = แผ่นรายละเอียด · ติ๊กหลายแถว = แถบทำทีเดียว · หมุด = อยู่บนสุดเสมอ จำเฉพาะเครื่องนี้ · กดเจ้าที่อาจไม่ทันรถ = เห็นเฉพาะที่ยังเหลือของเจ้านั้น
 * ช่องค้นหารับทั้งเลขเดียว ชื่อ เบอร์ และวางข้อความแชททั้งก้อน (จับเลขเอง ติ๊กให้ ทำข้อความตอบให้) · ไม่มีใครต้องพิมพ์เลขออเดอร์เอง
 * ช่อง ติดอยู่: เรื่องของฝั่งตัวเองขึ้นก่อน ปุ่มอยู่ในแถว · คลังทำแทนโลจิสได้ทุกเรื่อง (ไม่ต้องรอใคร)
 * จบงาน: ปุ่ม ส่ง Inventory = ไฟล์ตัดสต๊อก (ord-inv.js) · หัวหน้าให้ออเดอร์ผ่านโดยไม่ยิงได้ (ผ่านเลย)
 * ลิงก์: #need · #inv · #find=เลข · #in=เวลาที่ไฟล์เข้า · #car=ขนส่ง
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, N = G.OrdTrack, S1 = G.OrdLine, E = G.OrdEdit, V = G.ScanView, R1 = G.OrdRace, Gd = G.OrdGuide, Jp = G.OrdJump, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase, STEP = 60, LOOK = 'wms:team:odLook';
  const st = { day: '', car: '', view: 'all', q: '', sel: new Set(), more: STEP, open: '', from: '', sort: '', full: false, menu: '', his: false };
  let A = null, P = null, W = null, Fm = null, Iv = null, Lk = null, fx = null, job = null, tale = null, found = null, qt = 0, pin = null, FT = {}, seq = [], spot = 0, main = '', Pk = null, shown = '', stm = 0, Dy = null, gk = '', kt = 0;      // seq = ออเดอร์ตามที่เรียงบนจอ · spot = ที่ของแถวที่เปิดอยู่ · main = ปุ่มทึบปุ่มเดียวของจอ

  const seal = R1.sealer(), at1 = (s) => ' data-p="' + esc(s) + '"';
  const tag = (c, t) => '<span class="t ' + c + '">' + t + '</span>', files = (h) => '../files/' + G.TeamGate.q() + (h || ''), by = (k) => A.view().by.get(k), dm = (d) => (d ? C.dm(d) : 'ยังไม่รู้วัน'), left = (m) => (m >= 60 ? Math.floor(m / 60) + ' ชม. ' : '') + (m % 60 || m < 60 ? (m % 60) + ' นาที' : '');
  const qa = (s) => (C.src(s) ? '<em class="qa">เบิก ' + C.srcn(s) + '</em> ' : ''), day = () => st.day || A.today(), isVan = () => st.car === O.VAN && !st.q && !st.from && A.can.see, ISO = (o, iso) => { const t = Date.parse(iso); return Date.parse(o.in_at) === t || (!!o.hold && Math.abs(Date.parse(o.at0) - t) < 2000); };
  /* ชื่อหลักกับขนาดตัวหนา ยี่ห้อกับรุ่นตัวปกติ · 2 ชิ้นขึ้นไปมีพื้น เห็นก่อนหยิบ */
  const nm = (i) => '<b>' + esc(i.h) + '</b>' + (i.r ? ' <span>' + esc(i.r) + '</span>' : ''), one1 = (n) => nm(S1.name(n)), gift = '<em class="gf">แถม</em>', qn = (q) => '<span class="qn' + (q > 1 ? ' m' : '') + '">×' + (q || '?') + '</span>';
  function lines(items, max) {
    const p = S1.pack(items, max), f = p.free.slice(0, 12); return (p.main.length ? '<div class="lns">' + p.main.map((i) => '<span class="nm"' + at1(i.s) + '>' + qa(i.s) + nm(i) + '</span>' + qn(i.q)).join('') + '</div>' : '') + (p.more ? '<div class="fr">อีก ' + p.more + ' รายการ</div>' : '') +
      (f.length ? '<div class="fr">' + gift + f.map((i) => '<span' + at1(i.s) + '>' + qa(i.s) + esc(i.h) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '') + '</span>').join(' · ') + (p.free.length > f.length ? ' อีก ' + (p.free.length - f.length) : '') + '</div>' : '');
  }
  const base = () => { const t = A.today(); return A.view().list.filter((o) => (st.from ? ISO(o, st.from) : O.on(o, day(), t))); }, inCar = (o) => !st.car || o.car === st.car || (!!o.ghost && !st.car);
  /** เรื่องที่ไม่ใช่ออเดอร์: ไฟล์ยังไม่มา · ไฟล์จากลิงก์รอรับ · เลขงานหาย · ยิงของหรือใบที่ระบบไม่รู้จัก → [{a, t, d, w, h}] */
  function extra() {
    if (!A.own || day() !== A.today() || st.from || st.q) return []; const s = A.y.st(), L = [], ib = s.inbox || [], k = (x) => ' data-k="' + esc(x) + '"', on = (car) => !st.car || st.car === car, go = '<a class="btn sm" href="' + files() + '">', say = (m) => (m === 999 ? '' : m > 0 ? ' อีก ' + left(m) : m === 0 ? ' ถึงเวลาแล้ว' : ' เลยมา ' + left(-m));
    if (A.can.act && s.acks) C.noFile(A.db, O.CARS, s.conf.cuts, A.now(), s.acks, ib.length, s.conf.trucks).filter((x) => on(x.car)).forEach((x) => L.push({ a: x.car, t: 'ยังไม่มีไฟล์' + (x.eve ? 'ของพรุ่งนี้' : 'วันนี้'), d: 'ตัดรอบ ' + x.cut + say(x.m), w: 'โลจิส', h: btn('nofc', 'คัดลอกไปทวง', k(x.car) + ' data-t="' + esc(x.cut) + '" data-n="' + (x.eve ? 'พรุ่งนี้' : 'วันนี้') + '"') + (A.lead ? btn('nofk', (x.eve ? 'พรุ่งนี้' : 'วันนี้') + 'ไม่มี', k(x.car) + ' data-d="' + x.day + '"') : '') }));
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
    /* ใบที่เพิ่งแพ็กครบอยู่ที่เดิมครู่หนึ่ง เฉพาะตอนดูจอเดิมค้างไว้ */
    const same = shown === look2(), hold = (x, own) => (same ? seal.keep(x, seq, by, own) : x), v = N.VIEWS.find((x) => x[0] === st.view) || N.VIEWS[0], l0 = sort(base().filter(inCar).filter(v[2]), st.view), l = st.view === 'need' ? l0 : hold(l0); if (st.from) return { f: null, l, p: [] };
    if (st.view === 'need') return { f: null, l: l.filter((o) => pin.has(o.k)).concat(l.filter((o) => !pin.has(o.k))), p: [] }; return { f: null, l, p: hold(sort(pin.list().map(by).filter((o) => o && (!st.car || o.car === st.car)), ''), true) };
  }
  const look2 = () => [day(), st.from, st.view, st.car, st.q, st.sort].join('|');

  /* ══ ถึงไหนแล้ว ══ */
  const wh = (t) => (C.dayOf(t) === A.today() ? '' : C.dm(C.dayOf(t)) + ' ') + C.hm(t);
  const by1 = (o) => (o.st === 'post' || o.st === 'cancel' ? o.who || '' : o.st === 'done' && !o.need.length ? o.pwhy || '' : ''), late = (o) => (o.over ? '<em class="wr">ค้างจาก ' + C.dm(o.day) + '</em>' : '');
  const label = (o) => { const k = S1.look(o); return '<b class="' + k[0] + '">' + S1.icon(k[1]) + '<span>' + esc(N.say(o).t) + '</span></b>'; };
  /** บรรทัดเล็กใต้สถานะ: รอใคร · เวลา · ค้างจากวันไหน */
  function under(o) { const s = N.say(o); return [s.w ? 'รอ' + s.w : esc(by1(o)), time(o), late(o), edited(o) ? '<em>แก้แล้ว</em>' : ''].filter(Boolean).map((x) => '<span class="ns">' + x + '</span>').join(' · '); }
  /** แพ็กแล้ว = เวลาแพ็ก · ยังไม่แพ็ก = เวลานัด หรือรถออกกี่โมง (เลยเวลาเติมทีหลังใน clock ตารางจะได้ไม่วาดใหม่ทุกนาที) */
  function time(o) {
    if (o.st === 'done') return (o.need.length ? 'แพ็ก ' : '') + wh(o.at); if (o.st === 'erp') return o.appt ? 'นัด ' + esc(o.appt) : ''; if (!o.live) return o.when ? 'แจ้ง ' + o.when : '';
    if (o.day > A.today()) return 'ส่ง ' + C.dm(o.day); if (o.appt) return 'นัด ' + esc(o.appt); const f = FT[o.car]; return f && f.t ? '<span data-mm="' + o.car + '">รถ ' + f.t + '</span>' : '';
  }
  /** ใกล้เวลารถเตือนที่การ์ดขนส่งที่เดียว · ในแถวเป็นตัวเทา เลยเวลารถแล้วถึงเป็นสีเหลือง */
  function clock() { D.querySelectorAll('#o-list [data-mm]').forEach((e) => { const f = FT[e.dataset.mm]; if (f && f.m !== null && f.m < 0) { e.className = 'wr'; e.textContent = 'เลยเวลารถ ' + f.t; } }); }
  /** แผ่นรายละเอียด: 3 ขั้นพร้อมเวลา */
  function track(o) {
    const s = N.steps(o); if (!s) return ''; const red = S1.look(o)[0] === 'bad', u = o.use.map((x) => x.in_at).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] || o.in_at, f = FT[o.car];
    const t = [u ? wh(u) : '', o.lab.k === 'ok' ? wh(o.lab.at) : o.lab.k === 'web' ? 'จากเว็บ KEX' : s[1].k === 'ok' || s[1].k === 'skip' ? '' : o.lab.k === 'pdf' ? 'รอ PDF' : o.lab.k === 'old' ? 'พิมพ์ใหม่' : 'ยังไม่พิมพ์', o.st === 'done' ? wh(o.at) : o.n > 1 && o.ok ? o.ok + '/' + o.n + ' กล่อง' : o.appt && o.day <= A.today() ? 'นัด ' + esc(o.appt) : f && f.t && o.day <= A.today() ? 'รถ ' + f.t : ''];
    return '<ol class="way">' + ['ไฟล์เข้า', 'พิมพ์ใบ', 'แพ็ก'].map((w, i) => '<li class="' + (s[i].k === 'bad' && !red ? 'wr' : i === 1 && o.lab.k === 'pdf' ? 'yet' : s[i].k || 'yet') + '">' + w + ' <span>' + t[i] + '</span></li>').join('') + '</ol>';
  }
  /** ข้อความตอบคนที่ถามในแชท */
  const reply = (l, miss) => N.answer(l, { now: A.now(), cars: A.cars(), miss });

  /* ══ จอ ══ */
  function tiles(l) {
    const one = (car) => {
      const t = O.tile(l, car), c = FT[car], soon = c && c.soon && t.left > 0, late1 = c && c.late && t.left > 0, v = c && c.v, no = c && c.short > 0, warn = no || soon || late1, full = t.all > 0 && !t.left;
      const rc = R1.run(car ? l.filter((o) => o.car === car) : l, { now: A.now(), day: day(), today: A.today(), t: c ? c.t : '', ok: !!(v && v.ok) }), k = warn || (rc.k === 'wr' && !full) ? 'wr' : full || rc.k === 'ok' ? 'ok' : '', two = (n) => String(Math.floor(n)).padStart(2, '0');
      return '<button type="button" class="car" data-a="car" data-k="' + car + '" aria-pressed="' + (st.car === car) + '" title="แพ็กแล้ว ' + t.done + ' จาก ' + t.all + (v && v.ok && !full ? ' ความเร็วตอนนี้ เสร็จราว ' + two(v.at / 60 % 24) + ':' + two(v.at % 60) : '') + '"><span class="a"><b>' + (car || 'ทุกขนส่ง') + '</b>' + (c && c.t ? '<span>รถ ' + c.t + '</span>' : '') + '</span><span class="b">เหลือ <b>' + t.left + '</b><span class="r' + (k ? ' ' + k : '') + '">' +
        (warn ? S1.icon('warn') : '') + (no ? 'อาจไม่ทัน ' + v.short : soon ? 'อีก ' + left(c.m) : late1 ? 'เลยเวลารถ' : full ? 'ครบ' : rc.say || 'แพ็ก ' + t.done + '/' + t.all) + '</span></span>' + R1.html(rc, full, k === 'wr') + '</button>';
    }; return '<div class="cars">' + one('') + O.CARS.map(one).join('') + '</div>';
  }
  /** รถที่ออกเช้า: ของพรุ่งนี้ต้องแพ็กตั้งแต่เย็นนี้ บอกไว้ในหน้าวันนี้ กดแล้วไปดูของวันนั้น */
  function eve() {
    const t = A.today(), d = C.nextDay(t); if (day() !== t) return '';
    return A.cars().filter((c) => c.eve && (!st.car || st.car === c.car)).map((c) => { const x = O.tile(A.view().list.filter((o) => O.on(o, d, t)), c.car); return x.all ? '<div class="strip' + (x.left ? '' : ' ok') + '"><span><b>' + c.car + 'พรุ่งนี้เช้า</b> รถออก ' + c.t + ' ' + (x.left ? 'เหลือแพ็ก <b>' + x.left + '</b> จาก ' + x.all + ' ออเดอร์' : 'แพ็กครบ ' + x.all + ' ออเดอร์แล้ว') + '</span>' + btn('eve', 'เปิดดู', ' data-k="' + c.car + '" data-d="' + d + '"') + '</div>' : ''; }).join('');
  }
  /** ของรถที่ออกพรุ่งนี้เช้า ต้องแพ็กให้เสร็จก่อนกลับเย็นนี้ */
  const dawn = () => { const t = A.today(), d = C.nextDay(t), go = A.cars().filter((c) => c.eve).map((c) => c.car); return A.view().list.filter((o) => o.live && o.day > t && go.includes(o.car) && O.on(o, d, t)); };
  /** น้องกล่องบอกจังหวะ: ดูจากงานวันนี้ทั้งหมดเท่านั้น กรองอะไรอยู่ = ไม่บอก */
  function guide() {
    if (day() !== A.today() || st.from || st.q || st.car) return null; const l = base();
    return Gd.next({ own: A.own, list: l, eve: dawn(), extra: extra(), fate: FT, cars: A.cars(), now: A.now(), lab: (o) => (o.car === O.VAN ? A.can.van : A.can.best), lag: (car) => R1.run(l.filter((o) => o.car === car), { now: A.now(), day: day(), today: A.today(), t: (FT[car] || {}).t || '', ok: !!((FT[car] || {}).v || {}).ok }) });
  }
  /** ท่าเปลี่ยนเฉพาะตอนเรื่องเปลี่ยน ตัวเลขขยับเฉย ๆ ไม่เด้ง */
  function say1(g, inv) { const was = gk; gk = g ? g.k + g.car : ''; put('o-guide', g ? Gd.html(g, { inv, pri: main === 'inv' }) : ''); if (g && was && was !== gk) { const e = $('o-guide').querySelector('.gd'); if (e) e.classList.add('pop'); } }
  function notes(r, g) {
    let h = P.last(); const f = r.f;
    if (st.from) { const x = A.hist.find((y) => Date.parse((y.n || {}).in) === Date.parse(st.from)); h += '<div class="strip ok"><span>ดูเฉพาะที่เพิ่งเข้า ' + C.hm(st.from) + (x ? ' จาก ' + esc(x.name) : '') + '</span>' + btn('unfrom', 'ดูทั้งหมด') + '</div>'; }
    if (!st.q && !st.from && !(g && g.k === 'eve')) h += eve();
    if (st.view === 'left' && !st.q && !st.from) { const c = FT[st.car]; h += '<div class="strip wr"><span><b>' + (st.car || 'ทุกขนส่ง') + ' เหลือ ' + r.l.length + ' ออเดอร์</b>' + (c && c.t ? ' รถออก ' + c.t + (c.late ? ' เลยเวลารถแล้ว' : c.short ? ' อาจไม่ทัน ' + c.short + ' ใบ' : '') : '') + '</span>' + btn('view', 'ดูทุกสถานะ', ' data-k="all"') + '</div>'; }
    if (st.view === 'lab' && !st.q && A.can.best) { const n = r.l.filter((o) => o.lab.k === 'pdf').length; if (n) h += '<div class="strip no"><span>รอ PDF จาก ' + O.pdfCars(r.l) + ' ' + n + ' ออเดอร์ วางไฟล์แล้วพิมพ์ได้เลย</span><a class="btn sm" href="' + files() + '">ไปวางไฟล์</a></div>'; }
    if (f && f.many) { const n = f.miss.length; h += '<div class="strip ' + (n ? 'wr' : 'ok') + '"><span>วางมา ' + f.n + ' เลข เจอ ' + (f.n - n) + (n ? ' · ไม่มีในระบบ ' + n + ' <b class="c" style="white-space:normal">' + f.miss.slice(0, 12).map(esc).join(' ') + (n > 12 ? ' …' : '') + '</b>' : ' ติ๊กไว้ให้แล้ว') + '</span>' + btn('ans', ic('chat') + 'คัดลอกคำตอบ', ' data-n="1"', main === 'ans' ? 'sm pri' : 'sm') + (n && A.can.tell ? btn('later', 'จำไว้ ยกเลิกตอนไฟล์เข้า', ' data-k="cancel"') + btn('later', 'จำไว้ เลื่อนตอนไฟล์เข้า', ' data-k="post"') : '') + btn('unq', 'ล้างช่องค้นหา') + '<pre class="msg ans" tabindex="0" aria-label="ข้อความตอบ">' + esc(reply(f.hit, f.miss)) + '</pre></div>'; }
    else if (f && !f.hit.length && A.own) h += '<div class="strip wr"><span>ไม่พบ ' + esc(st.q) + ' ในงานช่วงนี้</span>' + btn('older', 'หาในออเดอร์เก่า 30 วัน') + '</div>';
    if (found) h += '<div class="pan tb od-old"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์เก่า</th><th>ขนส่ง</th><th>วันส่ง</th><th>ของ</th><th></th></tr></thead><tbody>' + (found.map((u) => '<tr class="q"><td class="f1 c">' + esc(u.so) + (u.code !== u.so ? '<small>' + esc(u.code) + '</small>' : '') + '</td><td>' + esc(u.car) + '</td><td>' + C.dm(u.day) + '</td><td>' + lines(u.items.map((i) => ({ s: i.s, n: V.nm(A.db, C.plain(i.s)), q: i.q })), 6) + '</td><td><a class="btn sm" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(u.id) + '">ดูประวัติ</a></td></tr>').join('') || '<tr><td class="emp" colspan="5">ไม่พบใน 30 วันล่าสุด</td></tr>') + '</tbody></table></div>';
    return h;
  }
  const unprinted = (l) => l.filter((o) => O.print(o) && o.left && (o.car === O.VAN ? A.can.van : A.can.best));
  function list(r) {
    const l = base().filter(inCar), s = extra(), nl = unprinted(l), slip = st.car === O.BI && A.can.bi && !st.q, full = wide();
    const n = {}; l.forEach((o) => { const k = N.stage(o); n[k] = (n[k] || 0) + 1; }); n.all = l.length; const inn = st.view === 'left' && !st.q, stop = l.some((o) => S1.look(o)[0] === 'bad');
    const cell = (k) => { const v = N.VIEWS.find((x) => x[0] === k), hot = k === 'need' && (n.need || s.length); return '<button type="button" class="fw' + (hot ? (stop ? ' hot bad' : ' hot') : '') + (inn && N.TODO.includes(k) ? ' in' : '') + '" data-a="view" data-k="' + k + '" aria-pressed="' + (st.view === k && !st.q) + '"><span>' + v[1] + '</span><b>' + (n[k] || 0) + '</b>' + (k === 'need' && s.length ? '<small>+' + s.length + '<span> เรื่องอื่น</span></small>' : '') + '</button>'; }, set = (c, w, ks) => '<div class="fg ' + c + '" role="group" aria-label="' + w + '">' + ks.map(cell).join('') + '</div>';
    const need1 = st.view === 'need' && !st.q, two = (k, t) => '<button type="button" data-a="look1" data-k="' + k + '" aria-pressed="' + (full === (k === 'full')) + '">' + t + '</button>'; seq = [];
    if (found && !r.l.length) return ''; return '<div class="pan tb"><div class="flow">' + set('a', 'ภาพรวม', ['all', 'need']) + set('go', 'ทางเดินงาน', ['lab', 'wait', 'done']) + set('z', 'ไม่ส่งวันนี้', ['post', 'off'].concat(n.erp ? ['erp'] : [])) + '<div class="fa">' + (need1 ? '' : '<span class="seg two" role="group" aria-label="แบบตาราง">' + two('', 'ย่อ') + two('full', 'ครบทุกรายการ') + '</span>') + (!st.q ? (slip ? btn('slip', ic('print') + 'ใบส่งมอบ A4' + (P.slip() ? ' <span class="ok">' + P.slip() + '</span>' : ''), '', '') : '') + (nl.length ? btn('print', ic('print') + 'พิมพ์ใบที่ยังไม่พิมพ์ ' + nl.length, ' data-k="new"', main === 'print' ? 'pri' : '') : '') : '') + '</div></div>' + (need1 ? need(r.l, s) : table(r.l, r.p, full)) + '</div>';
  }
  const edited = (o) => (o.live || o.st === 'erp') && E.tagged(o) && !o.need.some((n) => n.k === 'chg'), car1 = (o) => A.can.fix && E.can(o).truck, wide = () => st.full && !phone();
  const ck = (o) => (o.st === 'erp' && !(isVan() && car1(o)) ? '' : '<input type="checkbox" data-c="' + esc(o.k) + '" aria-label="เลือก ' + esc(o.so) + '"' + (st.sel.has(o.k) ? ' checked' : '') + '>'), so = (o) => '<button type="button" class="c so1" data-a="open" data-k="' + esc(o.k) + '">' + esc(o.so) + '</button>';
  const pinb = (o) => (pin.has(o.k) ? '<button type="button" class="pin" data-a="pin" data-k="' + esc(o.k) + '" aria-pressed="true" title="เอาหมุดออก" aria-label="เอาหมุดออก ' + esc(o.so) + '">' + ic('pin') + '</button>' : '');
  const cls = (o) => (st.sel.has(o.k) ? ' on' : '') + (o.live ? '' : ' off') + (st.open === o.k ? ' cur' : '') + (seal.has(o.k) ? ' seal' : '') + (o.st === 'erp' ? ' erp' : '') + (o.st === 'cancel' ? ' cx' : ''), carOf = (o) => (st.car && !st.q ? '' : esc(o.car || 'ไฟล์ยังไม่เข้า')) + (o.car === O.VAN && o.truck && !isVan() ? (st.car ? '' : ' ') + esc(G.TruckRead.carsOf(o.truck).map((c) => c.say).join(' / ')) : '');
  const sum = (o) => '<b>' + (S1.qty(o) || '?') + '</b> ชิ้น', nbx = (o) => (o.n > 1 ? o.n + ' กล่อง' : '');
  function line(o) {
    seq.push(o.k); const t = o.trk, u = under(o), c = carOf(o);
    return '<tr class="o' + cls(o) + '" data-o="' + esc(o.k) + '"><td class="k">' + ck(o) + pinb(o) + '</td><td class="id">' + so(o) + (c ? '<small class="cr">' + c + '</small>' : '') + (t.length ? '<small class="tk1 c">' + esc(t[0]) + (t.length > 1 ? ' +' + (t.length - 1) : '') + '</small>' : '') + '</td><td class="trk c">' + t.slice(0, 4).map((x) => '<span>' + esc(x) + '</span>').join('') + (t.length > 4 ? '<span>อีก ' + (t.length - 4) + '</span>' : '') + '</td><td class="it">' + lines(o.items, o.st === 'erp' ? 3 : 8) + '<small class="mo">' + [c, sum(o) + (o.n > 1 ? ' ' + nbx(o) : ''), u].filter(Boolean).join(' · ') + '</small></td><td class="tot">' + sum(o) + (o.n > 1 ? '<small>' + nbx(o) + '</small>' : '') + '</td><td class="st">' + label(o) + (u ? '<small>' + u + '</small>' : '') + '</td></tr>';
  }
  /** ครบทุกรายการ: 1 สินค้า 1 แถว แยกตามกล่อง มีรหัสสินค้า */
  function whole(o) {
    seq.push(o.k); const G1 = o.bx.length ? o.bx.map((b) => ({ t: b.t, c: o.trk.includes(b.u.code) ? b.u.code : '', l: b.items })) : [{ t: '', c: o.trk[0] || '', l: o.items }], g = G1.filter((x) => x.l.length), n = g.reduce((a, x) => a + x.l.length, 0) || 1, at = ' rowspan="' + n + '"', c = carOf(o), u = under(o); let i = 0; if (!g.length) g.push({ t: '', c: '', l: [null] });
    return '<tbody class="o' + cls(o) + '" data-o="' + esc(o.k) + '">' + g.map((x) => x.l.map((y, j) => { const z = y && S1.name(y.n); return '<tr>' + (i++ ? '' : '<td class="k"' + at + '>' + ck(o) + pinb(o) + '</td><td class="id"' + at + '>' + so(o) + (c ? '<small class="cr">' + c + '</small>' : '') + '</td>') + (j ? '' : '<td class="trk" rowspan="' + x.l.length + '">' + (x.c ? '<span class="c">' + esc(x.c) + '</span> ' : '') + (x.t ? '<small>' + esc(x.t) + '</small>' : '') + '</td>') + (y ? '<td class="cd c">' + esc(C.plain(y.s) ? V.cd(y.s) : '') + '</td><td class="nm"' + at1(y.s) + '>' + qa(y.s) + (z.g ? gift : '') + nm(z) + '</td><td class="qt">' + qn(y.q) + '</td>' : '<td></td><td></td><td></td>') + (i > 1 ? '' : '<td class="st"' + at + '>' + label(o) + (u ? '<small>' + u + '</small>' : '') + '</td>') + '</tr>'; }).join('')).join('') + '</tbody>';
  }
  function table(R, pins, full) {
    const none = R.length ? '' : '<div class="emp">' + (st.q ? 'ไม่มีออเดอร์ที่ตรงกับที่ค้น' : A.view().list.length ? 'ไม่มีออเดอร์ในกลุ่มนี้' : 'ยังไม่มีออเดอร์<br><a class="btn pri" style="margin-top:12px" href="' + files() + '">วางไฟล์</a>') + '</div>'; if (none && !pins.length) return none;
    const van = isVan(), can = R.filter((o) => o.st !== 'erp'), all = can.length > 0 && can.every((o) => st.sel.has(o.k)), up = new Set(pins), rest = S1.sort(van ? R : R.filter((o) => !up.has(o)), van ? '' : st.sort), row = full ? whole : line, wrap = (h) => (full ? '<tbody>' + h + '</tbody>' : h), span = full ? 7 : 6; let body;
    const top = pins.length ? wrap('<tr class="g"><td colspan="' + span + '"><div class="row">' + ic('pin') + '<b>ปักหมุดไว้ ' + pins.length + '</b><span class="sp"></span><button type="button" class="lk mu" data-a="unpin">เอาหมุดออกทั้งหมด</button></div></td></tr>') + pins.map(row).join('') : '';
    if (van) { const T = P.vans(); body = O.vans(R).map((g) => wrap(truck(g, T[g.key], span)) + S1.sort(g.list, st.sort).map(row).join('')).join(''); } else { body = rest.slice(0, st.more).map(row).join(''); rest.slice(st.more).forEach((o) => seq.push(o.k)); }
    const gap = top && body && !van ? wrap('<tr class="g gap"><td colspan="' + span + '"></td></tr>') : '', by2 = (k, t, c) => { const on = st.sort === k; return '<th' + (c ? ' class="' + c + '"' : '') + (on ? ' aria-sort="' + (k === 'q' ? 'descending' : 'ascending') + '"' : '') + '><button type="button" class="by" data-a="by" data-k="' + k + '" title="' + (on ? 'กลับไปเรียงตามงาน' : 'เรียงตามช่องนี้') + '">' + t + '<i aria-hidden="true">' + (on ? (k === 'q' ? '▾' : '▴') : '') + '</i></button></th>'; };
    return '<table class="' + (full ? 'fu' : R.concat(pins).some((o) => o.trk.length) ? 'sh' : 'sh nt') + '"><thead><tr><th class="k"><input type="checkbox" data-all aria-label="เลือกทั้งหมด"' + (all ? ' checked' : '') + (R.length ? '' : ' disabled') + '></th>' + by2('so', 'ออเดอร์', 'id') + '<th class="trk">Tracking' + (full ? ' / กล่อง' : '') + '</th>' + (full ? '<th class="cd">รหัสสินค้า</th>' + by2('n', 'สินค้า') + '<th class="qt">จำนวน</th>' : by2('n', 'ของ') + by2('q', 'รวม', 'tot')) + '<th class="st">สถานะ</th></tr></thead>' + (full ? '' : '<tbody>') + top + gap + body + (full ? '' : '</tbody>') + '</table>' + none + (!van && rest.length > st.more ? '<div class="pad">' + btn('more', 'ดูอีก ' + (rest.length - st.more) + ' ออเดอร์') + '</div>' : '');
  }
  /** หัวกลุ่มของรถแต่ละคัน: ใบคุม + ข้อความแจ้งคนรถ */
  function truck(g, t, span) {
    let h = '<tr class="g"><td colspan="' + span + '"><div class="row">' + (t ? '<button type="button" class="lk" data-a="van" data-k="' + esc(g.key) + '"><b>' + esc(g.say) + '</b></button>' : '<b>' + esc(g.say) + '</b>') + '<span class="mu">' + g.n + ' จุด' + (g.first ? ' นัดแรก ' + esc(g.first) : '') + '</span>' + (A.can.fix && g.list.some(car1) ? btn('car2', 'เปลี่ยนรถ', ' data-k="' + esc(g.key) + '"') : '');
    if (t && A.can.van) {
      const T = G.TruckRead, w = P.van(t), door = T.spots(t, (s) => s.door), edc = T.machines(t), k = ' data-k="' + esc(g.key) + '"'; h += (door.length ? tag('wr', 'เก็บเงินจุด ' + door.join(', ')) : '') + (edc.length ? tag('wr', 'เครื่องรูดบัตร ' + esc(edc.map((x) => x.c).join(', '))) : '') + '<span class="sp"></span>' +
        (w.job && w.job[1] ? '<span class="ok">พิมพ์ใบคุมแล้ว ' + w.job[0] + '</span>' : w.job ? '<b class="wr" title="ข้อมูลเปลี่ยนหลังพิมพ์ใบคุม">พิมพ์ใหม่</b>' : '') + btn('vjob', ic('print') + 'ใบคุม A4', k) + (w.line && w.line[1] ? '<span class="ok">แจ้งคนรถแล้ว ' + w.line[0] + '</span>' + btn('vline', 'คัดลอกอีกครั้ง', k) : (w.line ? '<b class="wr" title="ข้อมูลเปลี่ยนหลังแจ้งคนรถ">แจ้งใหม่</b>' : '') + btn('vline', ic('copy') + 'คัดลอกข้อความแจ้งคนรถ', k));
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
    const me = A.own ? 'คลัง' : 'โลจิส'; if (!R.length && !s.length) return '<div class="emp">ไม่มีเรื่องค้าง</div>'; R.forEach((o) => seq.push(o.k));
    const what = (red, t, d) => '<td class="wh"><b class="' + (red ? 'bad' : 'wr') + '">' + S1.icon(red ? 'stop' : 'warn') + '</b><div><b>' + t + '</b><small>' + d + '</small></div></td>', w1 = (w) => '<td class="wo">' + (w === me ? '<b>' + w + '</b>' : '<span class="mu">' + w + '</span>') + '</td>';
    return '<table class="nd"><thead><tr><th class="f1">ออเดอร์</th><th>เรื่อง</th><th>ใครทำ</th><th>จัดการ</th></tr></thead><tbody>' + R.map((o) => (o.need.length ? o.need : [{ k: '', w: 'โลจิส', t: N.say(o).t, d: '' }]).map((n, i) => '<tr class="q' + (st.open === o.k ? ' cur' : '') + '" data-o="' + esc(o.k) + '"><td class="f1">' + so(o) + (i ? '' : '<small>' + esc(o.car) + '</small>') + '</td>' + what(S1.red(n), esc(n.t), esc(n.d)) + w1(n.w) + '<td><div class="row">' + doit(o, n) + '</div></td></tr>').join('')).join('') +
      s.map((x) => '<tr class="q"><td class="f1">' + x.a + '</td>' + what(false, x.t, x.d) + w1(x.w) + '<td><div class="row">' + x.h + '</div></td></tr>').join('') + '</tbody></table>';
  }

  /* ══ แถบเมื่อเลือก ══ */
  const chosen = () => Array.from(st.sel).map(by).filter(Boolean);
  /** ปุ่ม อื่น ๆ: [[ปุ่ม, คำ, data-…, สี]] · '-' = เส้นคั่น */
  const menu = (id, l) => { const on = st.menu === id; return '<span class="mn"><button type="button" class="btn sm" data-a="menu" data-k="' + id + '" aria-haspopup="menu" aria-expanded="' + on + '">อื่น ๆ</button>' + (on ? '<span class="menu" role="menu">' + l.filter((x, i) => x && (x !== '-' || (i && l.slice(i + 1).some(Boolean)))).map((x) => (x === '-' ? '<hr>' : '<button type="button" role="menuitem" data-a="' + x[0] + '"' + (x[2] || '') + (x[3] ? ' class="' + x[3] + '"' : '') + '>' + x[1] + '</button>')).join('') + '</span>' : '') + '</span>'; };
  function pick() {
    const s = chosen(); if (!s.length) return ''; const n = (f) => s.filter(f).length, t = (w, k) => w + (k < s.length ? ' ' + k : ''), np = A.can.print ? n((o) => o.live && o.lab.k && o.lab.k !== 'web') : 0, tl = A.can.tell, npost = tl ? n(canPost) : 0, nc = tl ? n(canCancel) : 0, nb = tl ? n(canBack) : 0, nt1 = A.can.fix ? n(car1) : 0, nps = n(canPass), wb = A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', show = nb && nb === s.length;
    return '<div class="pick" role="region" aria-label="ออเดอร์ที่เลือก"><b>เลือก ' + s.length + '</b>' + (np ? btn('print', ic('print') + t('พิมพ์', np), '', main === 'pick' ? 'sm pri' : 'sm') : '') + btn('ans', 'คัดลอกคำตอบ') + (show ? btn('back', wb) : '') + (npost && !show ? btn('post', t('เลื่อนส่ง', npost)) : '') +
      menu('pick', [nb && !show && ['back', t(wb, nb)], show && npost && ['post', t('เลื่อนส่ง', npost)], nt1 && ['car2', t('เปลี่ยนรถ', nt1)], ['copy', 'คัดลอกเลข'], ['pin', 'ปักหมุด'], nps && ['pass', t('ผ่านเลย', nps)]]) + (nc ? '<hr>' + btn('cancel', t('ยกเลิก', nc), '', 'sm dan') : '') + '<button type="button" class="x" data-a="clear" aria-label="เลิกเลือก">' + ic('x') + '</button></div>';
  }
  const canPost = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost && o.st !== 'stop', canCancel = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost, canBack = (o) => (o.st === 'cancel' || o.st === 'post') && (A.own || !o.need.some((n) => n.k === 'ask')), canPass = (o) => A.head && o.left && o.st !== 'stop' && o.st !== 'data';

  /* ══ แผ่นรายละเอียด ══ */
  const next = (n) => { const i = seq.indexOf(st.open); return i >= 0 ? seq[i + n] : seq[n > 0 ? spot : spot - 1]; };      // แถวที่เพิ่งเคลียร์หลุดไปแล้ว ↓ = ตัวที่ขึ้นมาแทน
  const canLab = (o) => o.live && ['no', 'old', 'ok'].includes(o.lab.k) && (o.car === O.VAN ? A.can.van : A.can.best);
  function drawer() {
    const o = st.open && by(st.open); if (!o) return ''; if (Fm.on(o.k)) return Fm.html(); const k = ' data-k="' + esc(o.k) + '"', c = A.can.see ? O.cust(o) : [], old = o.L.filter((u) => !o.use.includes(u) && !(u.st === 'cancel' && o.use.some((v) => v.code === u.code))), done = o.L.some((u) => u.st === 'done'), tl = story(o), ce = E.can(o), log = ((o.ed && o.ed.log) || []).slice().reverse(), n = S1.qty(o);
    const thing = (x) => { const z = S1.name(x.n); return '<p>' + Pk.thumb(x.s, x.n) + '<span class="nm">' + qa(x.s) + (z.g ? gift : '') + nm(z) + (C.plain(x.s) ? '<small class="c">' + esc(V.cd(x.s)) + '</small>' : '') + '</span>' + qn(x.q) + '</p>'; }, code = (t) => '<button type="button" class="tk c" data-a="copy1" data-k="' + esc(t) + '" title="คัดลอก Tracking">' + esc(t) + '</button>', nx = (d, t, w) => '<button type="button" class="ib" data-a="step" data-n="' + d + '" aria-label="' + w + '"' + (next(d) ? '' : ' disabled') + '>' + t + '</button>';
    const box = (b) => '<div class="bx"><div class="hb"><b>' + (b.t ? esc(b.t) : (b.pn || 1) + ' กล่อง') + '</b>' + (b.z ? tag('', 'ใส่กล่อง ' + esc(b.z)) : '') + (b.u.st === 'done' ? '<span class="ok">' + (A.own && C.passed(b.u) ? 'ผ่าน ไม่ได้ยิง ' : 'แพ็กแล้ว ') + C.hm(b.u.at) + '</span>' : b.u.open ? '<span class="mu">กำลังแพ็ก</span>' : '') + (b.u.carton ? '<span class="mu">ใช้กล่อง ' + esc(b.u.carton) + '</span>' : '') + (o.trk.includes(b.u.code) ? code(b.u.code) : '') + '</div>' + b.items.map(thing).join('') + '</div>';
    const car = [o.car, o.truck && (E.show(G.TruckRead.carsOf(o.truck)) || o.truck)].filter(Boolean).join(' '), pr = canLab(o), tl1 = A.can.tell, cp = tl1 && canPost(o), cc = tl1 && canCancel(o), bk = tl1 && canBack(o), seen = tl.map((e) => '<li><time>' + (C.dayOf(e.t) === A.today() ? '' : C.dm(C.dayOf(e.t)) + ' ') + C.hm(e.t) + '</time><span>' + e.h + '</span></li>').join('');
    return '<aside class="dr dv" aria-label="ออเดอร์ ' + esc(o.so) + '"><header><div class="r1"><span class="c">' + esc(o.so) + '</span><button type="button" class="ib" data-a="copy1" data-k="' + esc(o.so) + '" aria-label="คัดลอกเลขออเดอร์">คัดลอก</button><span class="sp"></span>' + nx(-1, '↑', 'ออเดอร์ก่อนหน้า') + nx(1, '↓', 'ออเดอร์ถัดไป') + '<button type="button" class="ib" data-a="shut" aria-label="ปิด">' + ic('x') + '</button></div>' +
      '<div class="r2">' + label(o) + '<span class="mu">' + [esc(car), 'ส่ง ' + C.dm(o.day), o.appt && 'นัด ' + esc(o.appt)].filter(Boolean).join(' · ') + '</span>' + late(o) + (edited(o) ? tag('', 'แก้แล้ว') : '') + '</div>' + track(o) + '</header><div class="mid" data-m="' + esc(o.k) + '">' +
      o.need.map((x) => { const red = S1.red(x), d = doit(o, x); return '<section class="ask' + (red ? ' red' : '') + '"><b class="' + (red ? 'bad' : 'wr') + '">' + esc(x.t) + '</b> ' + esc(x.d) + (x.w !== (A.own ? 'คลัง' : 'โลจิส') && !/^<span class="mu">รอ/.test(d) ? ' <span class="mu">รอ' + x.w + '</span>' : '') + '<div class="row">' + d + '</div></section>'; }).join('') + (by1(o) ? '<section>' + (o.st === 'done' ? '' : by1(o) === 'ในไฟล์' ? (o.st === 'cancel' ? 'ยกเลิก' : 'เลื่อน') : 'แจ้งโดย ') + esc(by1(o)) + (o.when ? ' แจ้ง ' + o.when : '') + '</section>' : '') +
      (o.items.length ? '<section><h3><b>' + n + ' ชิ้น' + (o.n > 1 ? ' ' + o.n + ' กล่อง' : '') + '</b>' + (o.n > 1 ? ' ต้องไปด้วยกัน' : '') + '</h3>' + (o.bx.length ? o.bx.map(box).join('') : '<div class="bx">' + (o.trk.length ? '<div class="hb"><b>ยังไม่แบ่งกล่อง</b>' + code(o.trk[0]) + '</div>' : '') + o.items.map(thing).join('') + '</div>') + '</section>' : '') +
      (c.length ? '<section><h3>ผู้รับ</h3>' + c.map((x) => '<p class="to"><b>' + esc(x.cust || 'ไม่มีชื่อ') + '</b> ' + x.phones.map((t) => '<a href="tel:' + esc(t.replace(/[^\d+]/g, '')) + '">' + esc(t) + '</a>').join(' ') + '<br>' + esc(x.addr || 'ไม่มีที่อยู่') + (x.at ? '<br>นัด ' + esc(x.at) : '') + (x.cod ? '<br><b class="cod">เก็บเงินปลายทาง ' + x.cod.toLocaleString('en-US') + ' บาท</b>' : '') + x.pays.concat(x.notes).map((t) => '<br>' + (/^ปลายทาง/.test(t) ? '<b class="cod">' + esc(t) + '</b>' : esc(t))).join('') + '</p>').join('') + '</section>' : '') +
      (old.length ? '<section><h3>ใบก่อนหน้า</h3>' + old.map((u) => '<p class="to"><span class="c">' + esc(u.code) + '</span> ' + (u.at ? 'แพ็กแล้ว ' + C.dm(C.dayOf(u.at)) + ' ' + C.hm(u.at) : V.status(u)[1]) + '</p>').join('') + '</section>' : '') + W.html(o, tale) +
      '<section class="his"><details' + (st.his ? ' open' : '') + '><summary>เรื่องที่เกิดขึ้น ' + (tl.length + log.length) + '</summary>' + (log.length ? '<h3>ประวัติการแก้</h3><ul class="tl">' + log.map((x) => '<li><time>' + (C.dayOf(x.at) === A.today() ? '' : C.dm(C.dayOf(x.at)) + ' ') + C.hm(x.at) + '</time><span>' + esc((x.own ? '' : 'โลจิส ') + String(x.by || '').replace(/^โลจิส\s*/, '')) + '<br>' + esc(x.t) + '</span></li>').join('') + '</ul>' : '') + '<ul class="tl">' + seen + '</ul>' + (o.con ? '<p class="mu">เลขงาน <span class="c">' + esc(o.con) + '</span></p>' : '') + '</details>' +
      (!A.clips && A.own && tale && tale.k === o.k && tale.clip ? '<a class="btn sm" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(tale.clip) + '">ดูวิดีโอตอนแพ็ก</a> ' : '') + (A.own && done ? '<a class="btn sm" href="../shiftlog/' + G.TeamGate.q() + '#err=' + encodeURIComponent(o.so) + '">ลูกค้าได้ของผิด จดลงสมุดกะ</a>' : '') + '</section></div>' +
      '<div class="foot">' + (pr ? btn('print1', ic('print') + (o.lab.k === 'ok' ? 'พิมพ์ซ้ำ' : 'พิมพ์ใบ'), k, main === 'dr' ? 'sm pri' : 'sm') : '') + (bk ? (o.ghost ? (A.own ? btn('unghost', 'ไม่ต้องจำแล้ว', k) : '') : btn('back', A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', k)) : '') + (A.can.fix && (ce.items || ce.who || ce.truck) ? btn('edit', 'แก้ไข', k) : '') + (o.st === 'erp' ? '' : btn('ans', 'คัดลอกคำตอบ', k)) +
      menu('dr', [pr && ['look', 'ดูใบปะหน้า', k], ['pin', pin.has(o.k) ? 'เอาหมุดออก' : 'ปักหมุดไว้บนสุด', k], A.lead && o.live && (o.part || o.st === 'done') && ['reset', 'ให้ตรวจใหม่', k], canPass(o) && ['pass', 'ผ่านเลย ไม่ต้องยิง', k], (cp || cc) && '-', cp && ['post', 'เลื่อนส่ง', k], cc && ['cancel', 'ยกเลิกออเดอร์', k, 'bad']]) + '</div></aside>';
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
    try { await new Promise((ok) => setTimeout(ok, 220)); if (!tale || tale.sg !== sg) return;      // กด ↑ ↓ ไล่เร็ว ๆ ไม่ถามฐานทุกแถวที่ผ่าน
      const l = await Promise.all(o.L.slice(0, 8).map((u) => A.api.story(u.id).then((r) => r.ev.map((e) => Object.assign({ l: u.id }, e))))); if (!tale || tale.sg !== sg) return; tale.ev = l.reduce((a, b) => a.concat(b), []).sort((a, b) => Date.parse(a.t) - Date.parse(b.t)); const c = tale.ev.find((e) => e.k === 'clip'); tale.clip = c ? c.l : ''; put('o-dr', drawer()); W.mount(); Fm.mount(); } catch (e) { /* เน็ตหลุด: โชว์เท่าที่รู้ */ }
  }

  /* ══ วาด ══ */
  const WHO = ['a', 'c', 'k', 'z', 'n', 'f', 'all'];
  /** วาดใหม่แล้ว ปุ่มที่กำลังโฟกัสกับที่เลื่อนค้างไว้ในแผ่นรายละเอียดอยู่ที่เดิม */
  function put(id, h) {
    const e = $(id), f = D.activeElement, d = f && f !== e && e.contains(f) ? Object.assign({}, f.dataset) : null, m = e.querySelector('.mid'), k = m && m.dataset.m, y = m ? m.scrollTop : 0; if (!A.put(id, h)) return; e.hidden = !h;
    if (m) { const n = e.querySelector('.mid'); if (n && n.dataset.m === k) n.scrollTop = y; }
    if (d && WHO.some((x) => x in d)) { const n = Array.from(e.querySelectorAll('button,input,a')).find((b) => WHO.every((x) => b.dataset[x] === d[x])); if (n) n.focus({ preventScroll: true }); }
  }
  /** ปุ่มทึบมีได้ทีละปุ่ม = สิ่งที่น่าทำต่อที่สุดตอนนี้ */
  function solid() {
    const o = st.open && by(st.open), f = st.q ? O.find(A.view().list, st.q) : null; if (o && Fm.on(o.k)) return 'form'; if (f && f.many) return 'ans'; if (st.sel.size) return 'pick'; if (o && canLab(o) && o.lab.k !== 'ok' && o.left) return 'dr';
    if (!st.q && unprinted(base().filter(inCar)).length) return 'print'; return A.view().list.length ? 'file' : 'none';
  }
  function days() {
    const t = A.today(), s = new Set([t]); A.view().list.forEach((o) => o.days.forEach((d) => s.add(d))); const next = C.dayOf(Date.parse(t + 'T12:00:00+07:00') + 864e5);
    const h = Array.from(s).filter((d) => d >= C.dayOf(A.now() - 7 * 864e5)).sort().reverse().map((d) => '<option value="' + d + '"' + (d === day() ? ' selected' : '') + '>' + (d === t ? 'วันนี้ ' : d === next ? 'พรุ่งนี้ ' : '') + C.dm(d) + '</option>').join(''); A.put('o-day', h);
  }
  function paint() {
    A.state(); if (A.missing()) { put('o-list', '<div class="strip bad" role="alert"><span>ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า</span></div>'); return; } if (!A.ready()) return;
    st.sel.forEach((k) => { if (!by(k)) st.sel.delete(k); }); if (st.menu === 'pick' && !st.sel.size) st.menu = ''; FT = fate(); main = solid(); seal.see(base(), day() + st.from, Date.now(), D.hidden); const r = rows(), inv1 = st.from || st.q || day() !== A.today() ? '' : Iv.strip(); if (inv1 && main === 'file') main = 'inv'; const g0 = guide(), g = st.view === 'all' ? g0 : null, inv2 = g && ['done', 'full'].includes(g.k) ? '' : inv1; days(); R1.put($('o-tiles'), () => put('o-tiles', tiles(base())), day() + st.from); say1(g, !!inv1); put('o-note', notes(r, g) + (main === 'inv' ? inv2 : inv2.replace('btn sm pri', 'btn sm')) + vanAsk()); put('o-list', list(r)); shown = look2(); sealed(); clock(); { const i = seq.indexOf(st.open); if (i >= 0) spot = i; } put('o-pick', pick()); put('o-dr', drawer()); $('o-duo').className = 'duo' + (st.open && by(st.open) ? ' two' : ''); if (st.open) fit(); W.mount(); Fm.mount(); const o = st.open && by(st.open); if (o && !Fm.on(o.k)) tell(o); $('o-send').hidden = !A.can.send && !A.can.best; $('o-send').className = main === 'file' ? 'btn pri' : 'btn'; $('o-inv').hidden = !A.can.act; $('o-link').hidden = $('o-link2').hidden = !Lk.can; P.draw(); Pk.sync(); if (day() === A.today() && !st.from && !st.q && !st.car) Dy.check(!!g0 && g0.k === 'done');
  }
  /** จอวาดใหม่กลางคัน กล่องปิดต่อจากเดิม ไม่เริ่มใหม่ · ครบเวลาแล้ววาดอีกครั้งให้แถวย้ายไปที่ของมัน */
  function sealed() {
    const now = Date.now(), n = seal.next(now); D.querySelectorAll('#o-list .seal').forEach((e) => { if (e.dataset.sd) return; e.dataset.sd = '1'; e.style.setProperty('--sd', -seal.age(e.dataset.o, now) + 'ms'); });
    clearTimeout(stm); if (n) stm = setTimeout(paint, n + 20);
  }
  function vanAsk() { if (!isVan()) return ''; const l = P.issues().filter((x) => x.l.length && !['phone', 'addr'].includes(x.k)); return l.length ? '<details class="strip wr"><summary><b>รถบริษัท เรื่องที่ควรดู ' + l.length + '</b></summary>' + l.map((x) => '<p>' + esc(x.t) + ' <span class="c" style="white-space:normal">' + x.l.slice(0, 12).map(esc).join(' ') + (x.l.length > 12 ? ' …' : '') + '</span></p>').join('') + '</details>' : ''; }

  /* ══ เลื่อน ยกเลิก กลับมาส่ง ══ */
  const packed = (l) => { const n = l.filter((o) => o.ok > 0 || o.L.some((u) => C.have(u) > 0)).length; return n ? '<p class="bad"><b>แพ็กแล้ว ' + n + ' ออเดอร์</b> คลังต้องดึงกล่องออก</p>' : ''; }, codes = (l) => '<p class="c" style="margin:4px 0 12px;white-space:normal;line-height:1.9">' + l.slice(0, 14).map((o) => esc(o.so)).join(' &nbsp; ') + (l.length > 14 ? ' และอีก ' + (l.length - 14) : '') + '</p>';
  const plus = (n) => C.dayOf(Date.parse(A.today() + 'T12:00:00+07:00') + n * 864e5);
  function askPost(l, miss) { job = { l, miss: miss || null }; const n = miss ? miss.length : l.length; A.dlg((miss ? 'จำไว้ เลื่อนส่ง ' + n + ' เลข' : 'เลื่อนส่ง ' + n + ' ออเดอร์'), (miss ? '' : codes(l) + packed(l)) + '<div class="row">' + [['พรุ่งนี้ ' + C.dm(plus(1)), plus(1)], ['มะรืน ' + C.dm(plus(2)), plus(2)], ['ยังไม่รู้วัน', '']].map((x) => btn('dopost', x[0], ' data-t="' + x[1] + '"', 'big')).join('') + '</div><label class="row mu" style="margin-top:14px">วันอื่น <input type="date" class="inp" id="o-to" min="' + plus(1) + '" max="' + plus(90) + '"></label>'); }
  function askCancel(l) { job = { l, miss: null }; const n = l.length; A.dlg('ยกเลิก ' + (n > 1 ? n + ' ออเดอร์' : esc(l[0].so)) + ' ใช่ไหม', (n > 1 ? codes(l) : '') + packed(l) + '<p>น้องจะยิงตรวจไม่ได้ กด กลับมาส่ง ทีหลังได้</p><div class="row end">' + btn('dx', 'เก็บไว้', '', 'big') + btn('docancel', n > 1 ? 'ยกเลิก ' + n + ' ออเดอร์' : 'ยกเลิกออเดอร์นี้', '', 'big red') + '</div>'); const b = $('dlg').querySelector('.b [data-a=dx]'); if (b) b.focus(); }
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
  function vanDlg(k) { const t = P.vans()[k]; if (!t) return; const w = P.van(t); A.dlg(esc(t.say + ' ' + t.who), (w.line && !w.line[1] ? '<p class="bad"><b>ข้อมูลเปลี่ยนหลังแจ้งเมื่อ ' + w.line[0] + ' ต้องแจ้งใหม่</b></p>' : '') + '<pre class="msg" tabindex="0">' + esc(P.line(t)) + '</pre><div class="row" style="margin-top:12px">' + btn('vline', ic('copy') + 'คัดลอก แล้วไปคันถัดไป', ' data-k="' + esc(k) + '" data-n="1"', 'pri') + btn('vsee', 'ดูใบคุม', ' data-k="' + esc(k) + '"', ' ') + '</div>', true); }

  /* ══ ปุ่ม ══ */
  const of = (d) => (d.k ? [by(d.k)].filter(Boolean) : chosen()), sure = (f) => Object.assign((d, b) => A.sure(b, () => f(d, b)), { ask: true }), lite = () => { put('o-pick', pick()); put('o-dr', drawer()); W.mount(); };
  const ACT = {
    eve: (d) => { st.day = d.d; st.car = d.k; st.view = 'all'; st.from = ''; q0(); }, car: (d) => { const f = FT[d.k], hot = f && (f.late || f.short) && O.tile(base(), d.k).left > 0; st.car = d.k; st.view = hot ? 'left' : st.view === 'left' ? 'all' : st.view; q0(); }, view: (d) => { st.view = d.k; q0(); }, more: () => { st.more += 120; paint(); }, clear: () => { st.sel.clear(); paint(); }, open: (d) => show(st.open === d.k ? '' : d.k), shut: () => show(''), step: (d) => { const k = next(+d.n); if (k) show(k, true); }, menu: (d) => { st.menu = st.menu === d.k ? '' : d.k; lite(); }, by: (d) => { st.sort = st.sort === d.k ? '' : d.k; paint(); }, look1: (d) => { st.full = d.k === 'full'; try { G.localStorage.setItem(LOOK, d.k); } catch (e) { /* เครื่องเต็ม: จำแค่จนปิดหน้า */ } paint(); }, dx: () => A.shut(), undo: () => A.undo(), unfrom: () => { st.from = ''; G.history.replaceState(null, '', G.location.pathname + G.location.search); paint(); }, unq: () => q0(),
    print: (d) => P.ask(d.k === 'new' ? base().filter(inCar).filter((o) => O.print(o) && o.left) : chosen(), d.k === 'new'), print1: (d) => P.ask(of(d)), look: (d) => { const o = by(d.k); if (o) P.look(o); }, slip: () => P.ask(base().filter((o) => o.car === O.BI)),
    vjob: (d) => { const t = P.vans()[d.k]; if (!t) return; const s = new Set(t.stops.reduce((a, x) => a.concat(x.orders.map((u) => C.up(u.so))), [])); P.ask(base().filter((o) => o.car === O.VAN && s.has(o.so))); }, vline: async (d) => { const M = P.vans(), t = M[d.k]; if (!t || !await P.told(t)) return; paint(); if (!d.n) return; const n = Object.keys(M).find((k) => k !== d.k && !(P.van(M[k]).line || [])[1]); if (n) vanDlg(n); else A.shut(); }, van: (d) => vanDlg(d.k), vsee: (d) => { const t = P.vans()[d.k]; if (t) P.paper(t); },
    pic: (d, b) => Pk.tap(b),
    nudge: (d) => { if (d.v === 'day') { Dy.open(); return; } if (d.v === 'eve') { ACT.eve({ k: d.k, d: C.nextDay(A.today()) }); return; } st.car = d.k; st.view = d.v; q0(); const e = D.querySelector('#o-list [data-a=view][data-k=' + d.v + ']'); if (e) e.focus({ preventScroll: true }); },
    copy: () => { const l = chosen(); A.copy(l.map((o) => o.so + (o.trk.length ? '\t' + o.trk.join(' ') : '')).join('\n'), 'คัดลอก ' + l.length + ' เลขแล้ว'); }, copy1: (d) => A.copy(d.k, 'คัดลอก ' + d.k + ' แล้ว'),
    /** วางแชท (n) = ตอบทุกเลขที่วางมา รวมเลขที่ไม่มีในระบบ · แถวเดียว (k) · ที่ติ๊กไว้ = เปิดให้ดูข้อความที่คัดลอกไปแล้วด้วย */
    ans: async (d) => { const f = st.q && !d.k ? O.find(A.view().list, st.q) : null, m = f && f.many ? f : null, one = d.k && by(d.k), t = reply(one ? [one] : d.n && m ? m.hit : chosen(), m ? m.miss : []), ok = await A.copy(t, 'คัดลอกคำตอบแล้ว วางในแชทได้เลย'); if (!one && !d.n) A.dlg(ok ? 'คัดลอกแล้ว วางในแชทได้เลย' : 'กดค้างที่ข้อความเพื่อคัดลอก', '<pre class="msg" tabindex="0">' + esc(t) + '</pre>'); },
    pin: (d) => { if (!d.k) { const l = chosen().filter((o) => !pin.has(o.k)).map((o) => pin.flip(o.k)); st.sel.clear(); paint(); A.toast('ปักหมุด ' + l.length + ' ออเดอร์แล้ว อยู่บนสุด เฉพาะเครื่องนี้'); return; } const on = pin.flip(d.k); paint(); if (on) A.toast('ปักหมุดแล้ว อยู่บนสุด เฉพาะเครื่องนี้'); }, unpin: () => { const l = pin.list(); pin.set([]); paint(); A.toast('เอาหมุดออกแล้ว ' + l.length, () => { pin.set(l); paint(); }); },
    post: (d) => { const l = of(d).filter(canPost); if (l.length) askPost(l); }, cancel: (d) => { const l = of(d).filter(canCancel); if (l.length) askCancel(l); }, back: (d) => back(of(d).filter(canBack)), dopost: (d) => change('post', job.l, d.t, job.miss), docancel: () => change('cancel', job.l, ''),
    pass: (d) => { const s = of(d), l = s.filter(canPass); if (l.length) askPass(l, s.filter((o) => o.live && (o.st === 'stop' || o.st === 'data')).length); }, dopass: (d) => pass(job.l, d.w),
    later: (d) => { const f = O.find(A.view().list, st.q), l = f ? f.miss.filter((c) => /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c)) : []; if (!l.length) return; if (d.k === 'post') askPost([], l); else change('cancel', [], '', l); },
    unghost: (d) => { const n = by(d.k).ghost; note({ op: 'undo', b: n.b, c: n.c }, 'ลบแล้ว ไม่หยุดออเดอร์นี้').then(() => { st.open = ''; A.stale(); paint(); }); },
    car2: (d) => { const g = d.k ? O.vans(base().filter((o) => o.car === O.VAN && (o.live || o.st === 'erp'))).find((x) => x.key === d.k) : null; Fm.askMove((g ? g.list : chosen()).filter(car1), d.k); },
    size: (d) => { const o = by(d.k); if (o) Fm.size(o, d.z); }, fill: (d) => openFix(by(d.k)), fixok: async () => { const F = fx, z = F.z, o = F.o, me = (x) => O.key(x.car, x.so) === o.k, x0 = z.ords.find(me), ed = E.filled(o, x0), ords = x0 ? z.ords.map((x) => (x === x0 ? Object.assign({}, x, { ed }) : x)) : z.ords.concat({ car: o.car, so: o.so, day: (z.labels[0] || {}).day || o.day, ed }); const add = A.lead ? z.add : [], r = await save({ labels: z.labels, names: z.names, ords, add }, z.labels.length ? o.so + ' ครบแล้ว เข้าระบบแล้ว' : 'บันทึกแล้ว'); if (!r) return; A.shut(); if (add.length) { await G.OrdItem.settle(A); paint(); } }, addnew: async (d, b) => { const o = by(d.k), l = o.need.reduce((a, n) => a.concat(n.nw || []), []); b.disabled = true; if (l.length) await G.OrdItem.add(A, l); else await G.OrdItem.settle(A); A.stale(); paint(); }, drophold: sure((d) => { const o = by(d.k); save({ ords: [{ car: o.car, so: o.so, day: o.day, hold: null }] }, 'ใช้ของเดิมต่อ'); }),
    dupyes: sure((d) => { const o = by(d.k); if (!A.own) { ring('back', [o.so]); return; } emit(about(o, 'dup').concat(about(o, 'two')).map((u) => ['restore', u.id]), o.so + ' ส่งอีกครั้ง'); }), dupno: sure((d) => { const o = by(d.k), two = about(o, 'two'); if (!A.own) { ring('cancel', two.length ? two.map((u) => u.code) : [o.so]); return; } emit(about(o, 'dup').concat(two).map((u) => ['set-cancel', u.id]), two.length ? 'ใช้ใบเดิม' : o.so + ' ไม่ส่ง'); }),
    swap: sure((d) => { const o = by(d.k), L = []; about(o, 'two').forEach((u) => { const x = u.re && C.byId(A.db, u.re.l); if (x && C.todo(x)) L.push(['set-cancel', x.id]); L.push(['restore', u.id]); }); emit(L, 'ใช้ใบใหม่แทน'); }), take: sure((d) => { const n = nt(by(d.k)); note({ op: 'take', b: n.b, c: n.c }, 'รับแล้ว กลับมาส่ง').then(paint); }), drop: sure((d) => { const n = nt(by(d.k)); note({ op: 'drop', b: n.b, c: n.c }, 'จดแล้วว่าไม่รับ').then(paint); }),
    pulled: (d) => { const o = by(d.k); emit(about(o, 'pull').map((u) => ['pulled', u.id]), 'จดแล้ว ดึงกล่อง ' + o.so + ' ออกแล้ว'); }, keep: sure((d) => emit(about(by(d.k), 'chg').map((u) => ['keep', u.id]), 'ใช้กล่องเดิม')), reset: sure((d) => { const o = by(d.k), l = d.n ? about(o, d.n) : o.use.filter((u) => u.at || C.have(u)); emit(l.map((u) => ['reset', u.id]), o.so + ' ให้ตรวจใหม่'); }),
    diffok: (d) => A.run((api, rev) => api.omark(about(by(d.k), 'diff').map((u) => ({ k: 'diff:' + u.id, s: '1' })), rev), 'จดแล้ว พิมพ์ได้').then(() => { A.stale(); paint(); }), stray: sure((d) => A.run((api, rev) => api.match(d.k, '', rev), 'จดแล้ว ไม่เตือนอีก').then(paint)), nofc: (d) => A.copy('คลังยังไม่ได้รับไฟล์ ' + d.k + ' ของ' + d.n + ' ตัดรอบ ' + d.t + ' รบกวนส่งให้หน่อย ถ้า' + d.n + 'ไม่มีงานช่วยบอกด้วย'), nofk: sure((d) => A.run((api, rev) => api.ok('cut:' + d.k + ':' + d.d, '', rev), 'จดแล้ว ไม่เตือนอีก').then(paint)),
    match: (d) => askMatch(d.k), domatch: async (d) => { if (await A.run((api, rev) => api.match(d.k, d.s, rev), 'จับคู่แล้ว ยิงใหม่ได้เลย')) { A.shut(); paint(); } }, older: async () => { try { found = await A.api.find(st.q); } catch (e) { A.toast(A.fail(e), null, true); return; } paint(); },
  };
  const phone = () => { try { return G.matchMedia('(max-width:760px)').matches; } catch (e) { return false; } }, rowOf = (k) => Array.from(D.querySelectorAll('#o-list [data-o]')).find((e) => e.dataset.o === k);
  /** เปิด ปิด หรือเลื่อนไปออเดอร์ถัดไป · ตารางแคบลงตอนแผ่นเปิด แถวที่กดยังอยู่ที่เดิมบนจอ */
  function show(k, go) {
    if (!Fm.leave()) return; const was = st.open, r0 = rowOf(k || was), y = r0 && r0.getBoundingClientRect().top; if (go && !rowOf(k)) st.more += 120; st.open = k; st.menu = ''; tale = null; paint(); const r = rowOf(k || was); if (!r || phone()) return;
    if (go) r.scrollIntoView({ block: 'nearest' }); else if (y !== null && y !== undefined) G.scrollBy(0, r.getBoundingClientRect().top - y);
  }
  /** ยิงใบปะหน้า: ล้างตัวกรอง ไปที่แถวนั้น เปิดรายละเอียดให้ · เลขที่ไม่เจอไปอยู่ในช่องค้นหา (มีปุ่มหาในออเดอร์เก่า) */
  function jump(raw) {
    const r = Jp.at(A.db, A.view().list, raw), o = r.o, t = A.today(); if (!o && !r.q) { if (r.t) A.toast(r.t, null, true); return; } if (Fm.on(st.open) && !Fm.leave()) return;
    clearTimeout(qt); st.view = 'all'; st.car = st.from = ''; if (!o) { $('o-q').value = r.q; search(r.q, false); if (r.t) A.toast(r.t); return; }
    if (!O.on(o, day(), t)) st.day = O.on(o, t, t) ? '' : o.day; q0(); const i = seq.indexOf(o.k); if (i >= st.more) st.more = i + 20; show(o.k, true); const e = rowOf(o.k); if (!e) return; if (!phone()) e.scrollIntoView({ block: 'center' }); e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 2200);
  }
  function q0() { st.q = ''; $('o-q').value = ''; st.more = STEP; found = null; paint(); }
  /** วางหลายเลข = ติ๊กที่เจอให้เลย */
  function search(v, tick) { st.q = v.trim(); st.more = STEP; found = null; if (!st.q) { paint(); return; } const f = O.find(A.view().list, st.q); if (tick && f && f.many) { st.sel.clear(); f.hit.forEach((o) => { if (o.st !== 'erp') st.sel.add(o.k); }); } paint(); }
  function events() {
    D.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-a]'), m = e.target.closest && e.target.closest('.menu'); if (b) { const f = ACT[b.dataset.a] || Fm.act[b.dataset.a] || P.act[b.dataset.a] || W.act[b.dataset.a] || Iv.act[b.dataset.a] || Lk.act[b.dataset.a], d = Object.assign({}, b.dataset); if (st.menu && d.a !== 'menu' && !(m && f && f.ask && !b.dataset.on)) { st.menu = ''; if (!f || !f.ask) lite(); } if (f && b.type !== 'checkbox') f(d, b); return; }
      if (st.menu && !m) { st.menu = ''; lite(); }
      const r = e.target.closest && e.target.closest('[data-o]'); if (r && e.target.type !== 'checkbox' && !(e.target.closest('td.k')) && !String(G.getSelection() || '')) ACT.open({ k: r.dataset.o }); else if (r && e.target.closest('td.k') && e.target.type !== 'checkbox') { const c = r.querySelector('input'); if (c) c.click(); }
    });
    D.addEventListener('change', (e) => {
      const t = e.target; if (Fm.change(t)) return; if (t.dataset.c) { if (t.checked) st.sel.add(t.dataset.c); else st.sel.delete(t.dataset.c); paint(); } else if ('all' in t.dataset) { rows().l.forEach((o) => { if (o.st === 'erp' && t.checked) return; if (t.checked) st.sel.add(o.k); else st.sel.delete(o.k); }); paint(); } else if (t.id === 'o-day') { st.day = t.value === A.today() ? '' : t.value; st.from = ''; q0(); }
      else if (t.dataset.a === 'pck') P.act.pck(t.dataset); else if (t.id === 'o-to' && t.value) ACT.dopost({ t: t.value }); else if (t.dataset.f && t.closest('#dlg') && fx) setTimeout(() => { if (t.isConnected) fx.X.put(t); }, 0);
    });
    $('o-dr').addEventListener('toggle', (e) => { if (e.target.closest('.his')) st.his = e.target.open; }, true); try { G.matchMedia('(max-width:760px)').addEventListener('change', () => { if (st.full) paint(); }); } catch (e) { /* เบราว์เซอร์เก่า */ }
    $('o-dr').addEventListener('input', Fm.input); $('o-dr').addEventListener('keydown', (e) => { if (e.key === 'Enter') Fm.enter(e); });
    $('dlg').addEventListener('input', (e) => { if (e.target.id === 'o-mq') $('o-ml').innerHTML = matches(e.target.dataset.code, e.target.value); });
    /* เครื่องยิงตอนเคอร์เซอร์อยู่ในช่องค้นหา: เลขตรงกับออเดอร์เดียว = เด้งไปเหมือนกัน */
    $('o-q').addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.isComposing) return; const v = e.target.value.trim(); if (v && !/\s/.test(v) && Jp.at(A.db, A.view().list, v).o) { e.preventDefault(); jump(v); } });
    $('o-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => search(e.target.value, false), 160); });
    /* ช่องบรรทัดเดียวทิ้งการขึ้นบรรทัดใหม่ เลขจะติดกัน: แปลงเป็นเว้นวรรคก่อน */
    $('o-q').addEventListener('paste', (e) => { const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (!t) return; e.preventDefault(); clearTimeout(qt); e.target.value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search(e.target.value, true); });
    D.addEventListener('paste', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || $('dlg').open) return; const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (e.clipboardData && e.clipboardData.files.length) { A.toast('ไฟล์วางที่หน้าวางไฟล์', null, true); return; } if (!t) return; e.preventDefault(); $('o-q').value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search($('o-q').value, true); });
    D.addEventListener('submit', (e) => { e.preventDefault(); Fm.submit(e.target); });
    D.addEventListener('keydown', (e) => { const mid = e.timeStamp - kt < 80; kt = e.timeStamp; if (e.key === 'Escape' && !$('dlg').open && !$('o-see').open) { if (st.menu) { st.menu = ''; lite(); } else if (st.open) ACT.shut(); else if (st.q && D.activeElement === $('o-q')) q0(); } if (/^Arrow(Up|Down)$/.test(e.key) && st.open && !st.menu && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !$('dlg').open && !$('o-see').open && !Fm.on(st.open) && (e.target.type === 'checkbox' || !/^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(e.target.tagName))) { e.preventDefault(); ACT.step({ n: e.key === 'ArrowUp' ? -1 : 1 }); } if (e.key === '/' && !mid && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !$('dlg').open) { e.preventDefault(); $('o-q').focus(); } if (e.key === 'Enter' && e.target.closest && e.target.closest('#dlg') && e.target.dataset.f) { e.preventDefault(); e.target.blur(); } });
  }
  function route() {
    const h = G.location.hash, m = /^#(find|in|car|left|day)=(.+)$/.exec(h); if (h === '#left') { st.view = 'left'; st.from = st.car = ''; } if (h === '#need') { st.view = 'need'; st.from = ''; } if (h === '#inv' && A.can.act) Iv.open(); if (!m) return; const v = decodeURIComponent(m[2]);
    if (m[1] === 'find') { $('o-q').value = v; st.q = v; const f = O.find(A.view().list, v); if (f && f.hit.length === 1) st.open = f.hit[0].k; } else if (m[1] === 'in' && !isNaN(Date.parse(v))) { st.from = v; st.view = 'all'; } else if (m[1] === 'car' && O.CARS.includes(v)) st.car = v; else if (m[1] === 'left' && O.CARS.includes(v)) { st.car = v; st.view = 'left'; st.from = ''; } else if (m[1] === 'day' && /^\d{4}-\d\d-\d\d$/.test(v)) { st.day = v; st.view = 'all'; st.from = ''; }
  }

  /** หัวเพจสูงเท่าไร (--hh) หัวตารางเกาะใต้หัวเพจพอดี · แผ่นรายละเอียดเริ่มตรงไหนของจอ (--dt) ปุ่มล่างสุดจะได้ไม่หลุดจอ */
  const fit = () => { const y = $('o-duo').getBoundingClientRect().top, hh = D.querySelector('.mod-head').offsetHeight; D.documentElement.style.setProperty('--dt', Math.round(Math.max(hh + 12, y)) + 'px'); };
  function head() {
    const h = D.querySelector('.mod-head'), set = () => { D.documentElement.style.setProperty('--hh', h.offsetHeight + 'px'); fit(); }; let t = 0; set(); if (G.ResizeObserver) { const w = new G.ResizeObserver(set); w.observe(h); w.observe($('o-note')); w.observe($('o-tiles')); }
    G.addEventListener('scroll', () => { if (!t && st.open) t = requestAnimationFrame(() => { t = 0; fit(); }); }, { passive: true });
  }
  async function boot(x) {
    head(); try { st.full = G.localStorage.getItem(LOOK) === 'full'; } catch (e) { /* อ่านไม่ได้ = แบบย่อ */ }
    pin = N.pins(() => (A && A.now ? A.now() : Date.now())); A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else if (P) { if (Pk) Pk.load(); paint(); } } }); P = G.OrdDocs.create(A, { day, list: () => { const t = A.today(); return A.view().list.filter((o) => O.on(o, day(), t)); }, done: () => { A.stale(); paint(); } });
    Fm = G.OrdForm.create(A, { by, dOf: P.dOf, list: () => A.view().list, paint: (all) => { if (all) st.sel.clear(); A.stale(); paint(); }, show: (k) => { st.open = k; paint(); } });
    { const n = (k) => { const t = A.today(); return O.tile(A.view().list.filter((o) => O.on(o, t, t)), '')[k]; }; Iv = G.OrdInv.create(A, { left: () => n('left'), done: () => n('done'), paint }); }
    Pk = G.OrdPeek.create(A, { list: () => { const t = A.today(); return A.view().list.filter((o) => O.on(o, day(), t)); }, day: () => (day() === A.today() ? 'วันนี้' : 'วันที่ ' + C.dm(day()) + ' '), paint });
    Dy = G.OrdDay.create(A, { lists: () => { const t = A.today(); return [A.view().list.filter((o) => O.on(o, t, t)), dawn()]; }, busy: () => !!(st.open || st.sel.size || st.menu || seal.next(Date.now()) || D.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test((D.activeElement || {}).tagName || '')) }); Object.assign(ACT, Dy.act);
    Lk = G.OrdLink.create(A); W = G.OrdClip.create(A, { paint, open: (k) => { st.open = k; tale = null; paint(); } }); if (A.can.act) setTimeout(() => G.ScanClip.sweep(A.api), 6000);
    $('o-load').hidden = true; $('o-main').hidden = false; $('o-send').href = files(); events(); await A.y.pull(); route(); paint(); Pk.start(); Jp.listen({ live: () => A.ready() && !D.hidden && !D.querySelector('dialog[open]'), on: jump }); G.addEventListener('hashchange', () => { route(); paint(); });
    if (!A.ready() && !A.missing()) put('o-list', '<div class="strip bad" role="alert"><span>ต่อฐานข้อมูลไม่ได้ เช็กเน็ตแล้วรอสักครู่ ลองให้เองเรื่อย ๆ</span></div>');
    setInterval(() => { if (!D.hidden) paint(); }, 60000);
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
