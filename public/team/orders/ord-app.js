/**
 * @file ord-app.js — หน้าออเดอร์: ทุกขนส่ง ทุกสถานะ หน้าเดียว ทีมคลังกับโลจิสใช้ร่วมกัน เห็นข้อมูลเดียวกันทันที
 *
 * บนลงล่าง: ขนส่ง 4 เจ้า เหลือกี่ออเดอร์ รถมากี่โมง → แท็บตามสถานะ → ตาราง 1 ออเดอร์ 1 แถว · กดแถว = แผ่นรายละเอียด · ติ๊กหลายแถว = แถบทำทีเดียว
 * ช่องค้นหารับทั้งเลขเดียว ชื่อ เบอร์ และวางข้อความแชททั้งก้อน (จับเลขเอง ติ๊กให้) · ไม่มีใครต้องพิมพ์เลขออเดอร์เอง
 * แท็บ ต้องจัดการ: เรื่องของฝั่งตัวเองขึ้นก่อน ปุ่มอยู่ในแถว · คลังทำแทนโลจิสได้ทุกเรื่อง (ไม่ต้องรอใคร)
 * ลิงก์: #need · #find=เลข · #in=เวลาที่ไฟล์เข้า · #car=ขนส่ง
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, V = G.ScanView, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase, STEP = 60;
  const st = { day: '', car: '', view: 'all', q: '', sel: new Set(), more: STEP, open: '', from: '' };
  let A = null, P = null, W = null, fx = null, job = null, tale = null, found = null, boxed = null, qt = 0;

  const tag = (c, t) => '<span class="t ' + c + '">' + t + '</span>', files = (h) => '../files/' + G.TeamGate.q() + (h || ''), by = (k) => A.view().by.get(k), dm = (d) => (d ? C.dm(d) : 'ยังไม่รู้วัน'), left = (m) => (m >= 60 ? Math.floor(m / 60) + ' ชม. ' : '') + (m % 60 || m < 60 ? (m % 60) + ' นาที' : '');
  const its = (l) => l.map((i) => esc(i.n) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '')).join(' · '), day = () => st.day || A.today(), isVan = () => st.car === O.VAN && !st.q && !st.from && A.can.see, ISO = (o, iso) => { const t = Date.parse(iso); return Date.parse(o.in_at) === t || (!!o.hold && Math.abs(Date.parse(o.at0) - t) < 2000); };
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
  function rows() {
    if (st.q) { const f = O.find(A.view().list, st.q); return { f, l: O.sort(f ? f.hit : [], { cars: A.order(), view: '', me: A.own ? 'คลัง' : 'โลจิส' }) }; }
    const v = O.VIEWS.find((x) => x[0] === st.view) || O.VIEWS[0]; return { f: null, l: O.sort(base().filter(inCar).filter(v[2]), { cars: A.order(), view: st.view, me: A.own ? 'คลัง' : 'โลจิส' }) };
  }

  /* ══ สถานะ ══ */
  function stat(o) {
    const why = o.need.length && o.live ? o.need[0].t : '', w = o.who ? o.who + (o.when ? ' ' + o.when : '') : '';
    switch (o.st) {
      case 'done': return ['ok', 'แพ็กแล้ว ' + (C.dayOf(o.at) === A.today() ? '' : C.dm(C.dayOf(o.at)) + ' ') + C.hm(o.at), why]; case 'cancel': return [o.need.some((n) => n.k === 'pull') ? 'bad' : '', o.ghost ? 'แจ้งยกเลิกไว้ก่อน' : 'ยกเลิก', w]; case 'post': return ['wr', (o.ghost ? 'แจ้งเลื่อนไว้ก่อน ' : 'เลื่อนไป ') + dm(o.to), w];
      case 'hold': return ['bad', 'พักไว้', why]; case 'stop': return ['bad', 'หยุดรอเลือก', why]; case 'data': return ['bad', 'ข้อมูลไม่ครบ', o.need.length ? o.need[0].t : '']; case 'erp': return ['', 'JST', 'ขึ้นใบงานคนรถ'];
      default: return o.part ? ['cu', 'แพ็กแล้ว ' + o.ok + '/' + o.n, why] : o.busy ? ['cu', 'กำลังแพ็ก', why] : o.over ? ['wr', 'ค้างจาก ' + C.dm(o.day), why] : ['', 'ยังไม่แพ็ก', why];
    }
  }
  const lab = (o) => { const m = '<span class="mu">'; if (o.st === 'erp') return m + 'ป้าย ERP</span>'; if (o.st === 'stop' || o.st === 'data') return m + 'หยุดไว้</span>'; if (o.st === 'done' && o.lab.k !== 'ok') return ''; return { web: m + 'เว็บ KEX</span>', ok: '<span class="ok">พิมพ์แล้ว ' + C.hm(o.lab.at) + '</span>', no: 'ยังไม่พิมพ์', old: '<span class="bad">ของเปลี่ยน พิมพ์ใหม่</span>', pdf: '<span class="wr">รอ PDF จาก Best</span>', size: '<span class="bad">ขาดขนาดกล่อง</span>', addr: '<span class="bad">ขาดที่อยู่</span>' }[o.lab.k] || ''; };

  /* ══ จอ ══ */
  function tiles(l) {
    const cars = A.cars(), P1 = pace(), one = (car) => {
      const t = O.tile(l, car), c = cars.find((x) => x.car === car), soon = c && c.m !== null && c.m >= 0 && c.m <= 60 && t.left > 0, late = c && c.m !== null && c.m < 0 && t.left > 0 && day() === A.today(), v = P1[car], no = v && !v.ok && !late;
      return '<button type="button" class="car" data-a="car" data-k="' + car + '" aria-pressed="' + (st.car === car) + '"><span class="a"><b>' + (car || 'ทุกขนส่ง') + '</b>' + (c && c.t ? '<span>รถ ' + c.t + '</span>' : '') + '</span><span class="b">เหลือ <b>' + t.left + '</b><span class="r' + (no ? ' bad' : soon || late ? ' wr' : '') + '"' + (v && v.ok ? ' title="ความเร็วตอนนี้ เสร็จราว ' + String(Math.floor(v.at / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(v.at) % 60).padStart(2, '0') + '"' : '') + '>' + (no ? 'อาจไม่ทัน ' + v.short + ' ใบ' : soon ? 'อีก ' + left(c.m) : late ? 'เลยเวลารถ' : 'แพ็ก ' + t.done + '/' + t.all) + '</span></span><i><u style="width:' + (t.all ? Math.round(t.done / t.all * 100) : 0) + '%"></u></i></button>';
    }; return '<div class="cars">' + one('') + O.CARS.map(one).join('') + '</div>';
  }
  function notes(r) {
    let h = P.last(); const f = r.f;
    if (st.from) { const x = A.hist.find((y) => Date.parse((y.n || {}).in) === Date.parse(st.from)); h += '<div class="strip ok"><span>ดูเฉพาะที่เพิ่งเข้า ' + C.hm(st.from) + (x ? ' จาก ' + esc(x.name) : '') + '</span>' + btn('unfrom', 'ดูทั้งหมด') + '</div>'; }
    if (f && f.many) { const n = f.miss.length; h += '<div class="strip ' + (n ? 'wr' : 'ok') + '"><span>วางมา ' + f.n + ' เลข เจอ ' + (f.n - n) + (n ? ' · ไม่มีในระบบ ' + n + ' <b class="c" style="white-space:normal">' + f.miss.slice(0, 12).map(esc).join(' ') + (n > 12 ? ' …' : '') + '</b>' : ' ติ๊กไว้ให้แล้ว') + '</span>' + (n && A.can.tell ? btn('later', 'จำไว้ ยกเลิกตอนไฟล์เข้า', ' data-k="cancel"') + btn('later', 'จำไว้ เลื่อนตอนไฟล์เข้า', ' data-k="post"') : '') + btn('unq', 'ล้างช่องค้นหา') + '</div>'; }
    else if (f && !f.hit.length && A.own) h += '<div class="strip wr"><span>ไม่พบ ' + esc(st.q) + ' ในงานช่วงนี้</span>' + btn('older', 'หาในออเดอร์เก่า 30 วัน') + '</div>';
    if (found) h += '<div class="pan tb"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์เก่า</th><th>ขนส่ง</th><th>วันส่ง</th><th>ของ</th><th></th></tr></thead><tbody>' + (found.map((u) => '<tr class="q"><td class="f1 c">' + esc(u.so) + (u.code !== u.so ? '<small>' + esc(u.code) + '</small>' : '') + '</td><td>' + esc(u.car) + '</td><td>' + C.dm(u.day) + '</td><td>' + its(u.items.map((i) => ({ n: V.nm(A.db, i.s), q: i.q }))) + '</td><td><a class="btn sm" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(u.id) + '">ดูประวัติ</a></td></tr>').join('') || '<tr><td class="emp" colspan="5">ไม่พบใน 30 วันล่าสุด</td></tr>') + '</tbody></table></div>';
    return h;
  }
  function list(r) {
    const l = base().filter(inCar), s = extra(), nl = l.filter((o) => O.print(o) && o.left && (o.car === O.VAN ? A.can.van : A.can.best)), slip = st.car === O.BI && A.can.bi && !st.q;
    const views = O.VIEWS.filter((v) => v[0] !== 'lab' || A.can.print).map((v) => { const n = l.filter(v[2]).length + (v[0] === 'need' ? s.length : 0); return '<button type="button" class="v' + (v[0] === 'need' && n ? ' hot' : '') + '" data-a="view" data-k="' + v[0] + '" aria-pressed="' + (st.view === v[0] && !st.q) + '">' + v[1] + ' <b>' + n + '</b></button>'; }).join('');
    if (found && !r.l.length) return ''; return '<div class="pan tb"><div class="views">' + views + '<span class="sp"></span>' + (slip ? btn('slip', ic('print') + 'ใบส่งมอบ A4' + (P.slip() ? ' <span class="ok">' + P.slip() + '</span>' : '')) + '&nbsp;' : '') + (nl.length && !st.q ? btn('print', ic('print') + 'พิมพ์ใบที่ยังไม่พิมพ์ ' + nl.length, ' data-k="new"', 'sm pri') : '') + '</div>' + (st.view === 'need' && !st.q ? need(r.l, s) : table(r.l)) + '</div>';
  }
  const ck = (o) => (o.st === 'erp' ? '' : '<input type="checkbox" data-c="' + esc(o.k) + '" aria-label="เลือก ' + esc(o.so) + '"' + (st.sel.has(o.k) ? ' checked' : '') + '>'), so = (o) => '<button type="button" class="c so1" data-a="open" data-k="' + esc(o.k) + '">' + esc(o.so) + '</button>';
  function line(o) {
    const s = stat(o), van = isVan(), n = o.n; return '<tr class="o' + (st.sel.has(o.k) ? ' on' : '') + (o.live ? '' : ' off') + (st.open === o.k ? ' cur' : '') + (o.st === 'erp' ? ' erp' : '') + '" data-o="' + esc(o.k) + '"><td class="k">' + ck(o) + '</td><td>' + so(o) + '<small class="mob">' + esc(o.car) + (o.trk.length ? ' ' + esc(o.trk[0]) : o.appt ? ' นัด ' + esc(o.appt) : '') + '</small></td>' +
      (van ? '<td class="cc num">' + esc(o.appt) + '</td>' : '<td class="cc tk">' + esc(o.trk[0] || '') + (o.trk.length > 1 ? ' +' + (o.trk.length - 1) : '') + '</td>' + (st.car && !st.q ? '' : '<td class="cc">' + esc(o.car || 'ยังไม่เข้า') + '</td>')) + '<td class="it">' + its(o.items) + '</td><td class="n bxn">' + (n > 1 ? n : '') + '</td><td class="lb">' + lab(o) + '</td><td class="st">' + tag(s[0], esc(s[1])) + (s[2] ? ' <span class="why">' + esc(s[2]) + '</span>' : '') + '</td></tr>';
  }
  function table(R) {
    if (!R.length) return '<div class="emp">' + (st.q ? 'ไม่มีออเดอร์ที่ตรงกับที่ค้น' : A.view().list.length ? 'ไม่มีออเดอร์ในกลุ่มนี้' : 'ยังไม่มีออเดอร์<br><a class="btn pri" style="margin-top:12px" href="' + files() + '">วางไฟล์</a>') + '</div>';
    const van = isVan(), can = R.filter((o) => o.st !== 'erp'), all = can.length > 0 && can.every((o) => st.sel.has(o.k)); let body;
    if (van) { const T = P.vans(); body = O.vans(R).map((g) => truck(g, T[g.key]) + g.list.map(line).join('')).join(''); } else body = R.slice(0, st.more).map(line).join('');
    return '<table><thead><tr><th><input type="checkbox" data-all aria-label="เลือกทั้งหมด"' + (all ? ' checked' : '') + '></th><th>ออเดอร์</th>' + (van ? '<th>นัด</th>' : '<th class="tk">Tracking</th>' + (st.car && !st.q ? '' : '<th>ขนส่ง</th>')) + '<th>ของ</th><th class="n">กล่อง</th><th>ใบปะหน้า</th><th>สถานะ</th></tr></thead><tbody>' + body + '</tbody></table>' + (!van && R.length > st.more ? '<div class="pad">' + btn('more', 'ดูอีก ' + (R.length - st.more) + ' ออเดอร์') + '</div>' : '');
  }
  /** หัวกลุ่มของรถแต่ละคัน: ใบงาน + ข้อความแจ้งคนรถ */
  function truck(g, t) {
    let h = '<tr class="g"><td colspan="7"><div class="row">' + (t ? '<button type="button" class="lk" data-a="van" data-k="' + esc(g.key) + '"><b>' + esc(g.say) + '</b></button>' : '<b>' + esc(g.say) + '</b>') + '<span class="mu">' + g.n + ' จุด' + (g.first ? ' นัดแรก ' + esc(g.first) : '') + '</span>';
    if (t && A.can.van) {
      const T = G.TruckRead, w = P.van(t), door = T.spots(t, (s) => s.door), edc = T.machines(t), k = ' data-k="' + esc(g.key) + '"'; h += (door.length ? tag('wr', 'เก็บเงินจุด ' + door.join(', ')) : '') + (edc.length ? tag('wr', 'เครื่องรูดบัตร ' + esc(edc.map((x) => x.c).join(', '))) : '') + '<span class="sp"></span>' +
        (w.job && w.job[1] ? '<span class="ok">พิมพ์ใบงานแล้ว ' + w.job[0] + '</span>' : w.job ? '<b class="bad" title="ข้อมูลเปลี่ยนหลังพิมพ์ใบงาน">พิมพ์ใหม่</b>' : '') + btn('vjob', ic('print') + 'ใบงาน A4', k) + (w.line && w.line[1] ? '<span class="ok">แจ้งคนรถแล้ว ' + w.line[0] + '</span>' + btn('vline', 'คัดลอกอีกครั้ง', k) : (w.line ? '<b class="bad" title="ข้อมูลเปลี่ยนหลังแจ้งคนรถ">แจ้งใหม่</b>' : '') + btn('vline', ic('copy') + 'คัดลอกข้อความแจ้งคนรถ', k));
    }
    return h + '</div></td></tr>';
  }

  /* ══ ต้องจัดการ ══ */
  const seg = (o) => '<span class="seg" role="group" aria-label="ขนาดกล่อง">' + A.cartons().map((z) => '<button type="button" data-a="size" data-k="' + esc(o.k) + '" data-z="' + esc(z) + '">' + esc(z) + '</button>').join('') + '</span>';
  function doit(o, n) {
    const k = ' data-k="' + esc(o.k) + '"', b = (a, t, x) => btn(a, t, k + (x || '')), wait = '<span class="mu">รอคลัง</span>', head = A.lead ? '' : A.own ? '<span class="mu">รอหัวหน้า</span>' : wait, say = A.can.tell;
    switch (n.k) {
      case 'data': case 'stale': { const w = !A.can.fix ? '' : n.full ? b('addnew', 'เริ่มงาน') : !n.nw ? b('fill', 'ใส่ให้ครบ') : (A.lead ? b('addnew', 'เพิ่มเป็นสินค้า') : '') + b('fill', 'แก้รหัส') + (A.lead ? '' : '<span class="mu">หรือรอหัวหน้ากดเพิ่ม</span>'); return w && n.k === 'stale' ? w + b('drophold', 'ใช้ของเดิม') : w; }
      case 'size': return !A.can.fix ? '' : o.bx.filter((x) => x.soft && !x.z).length > 1 ? b('rebox', 'เลือกขนาดกล่อง') : seg(o); case 'addr': case 'tel': return A.can.fix ? b('addr', n.k === 'tel' ? 'ใส่เบอร์โทร' : 'ใส่ที่อยู่') : '';
      case 'dup': return say ? b('dupyes', 'ส่งอีกครั้ง') + b('dupno', 'ไม่ส่ง') : head; case 'two': return A.lead ? b('swap', 'ใช้ใบใหม่') + b('dupno', 'ใช้ใบเดิม') + b('dupyes', 'ส่งทั้งสองใบ') : say ? b('dupno', 'ใช้ใบเดิม') + b('dupyes', 'ส่งทั้งสองใบ') : head;
      case 'ask': return A.lead ? b('take', 'รับ กลับมาส่ง') + b('drop', 'ไม่รับ') : head; case 'pull': return A.can.act ? b('pulled', 'ดึงออกแล้ว') : wait; case 'chg': return A.lead ? b('reset', 'ตรวจใหม่', ' data-n="chg"') + b('keep', 'ใช้กล่องเดิม') : head;
      case 'again': return A.lead ? b('reset', 'ส่งใหม่ ให้ตรวจ', ' data-n="again"') : head; case 'hold': return A.lead ? b('reset', 'เจอของแล้ว ตรวจใหม่', ' data-n="hold"') + b('post', 'เลื่อนส่ง') : head; case 'diff': return A.can.best ? b('look', 'ดูใบ') + b('diffok', 'ดูแล้ว ใบถูก') : wait;
    }
    return '';
  }
  function need(R, s) {
    const me = A.own ? 'คลัง' : 'โลจิส'; if (!R.length && !s.length) return '<div class="emp">ไม่มีเรื่องค้าง</div>';
    return '<table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์</th><th>เรื่อง</th><th>ใครทำ</th><th>จัดการ</th></tr></thead><tbody>' + R.map((o) => o.need.map((n, i) => '<tr class="q"><td class="f1">' + so(o) + (i ? '' : '<small>' + esc(o.car) + '</small>') + '</td><td><b style="font-weight:600">' + esc(n.t) + '</b><small>' + esc(n.d) + '</small></td><td>' + tag(n.w === me ? 'cu' : '', n.w) + '</td><td><div class="row">' + doit(o, n) + '</div></td></tr>').join('')).join('') +
      s.map((x) => '<tr class="q"><td class="f1">' + x.a + '</td><td><b style="font-weight:600">' + x.t + '</b><small>' + x.d + '</small></td><td>' + tag(x.w === me ? 'cu' : '', x.w) + '</td><td><div class="row">' + x.h + '</div></td></tr>').join('') + '</tbody></table>';
  }

  /* ══ แถบเมื่อเลือก ══ */
  const chosen = () => Array.from(st.sel).map(by).filter(Boolean);
  function pick() {
    const s = chosen(); if (!s.length) return ''; const b = (a, t, n, c) => (n ? btn(a, t + (n < s.length ? ' ' + n : ''), '', 'sm' + (c || '')) : '');
    return '<div class="pick" role="region" aria-label="ออเดอร์ที่เลือก"><b>เลือก ' + s.length + ' ออเดอร์</b>' + (A.can.print ? b('print', ic('print') + 'พิมพ์', s.filter((o) => o.live && o.car !== 'KEX' && o.lab.k).length, ' pri') : '') + (A.can.tell ? b('post', 'เลื่อนส่ง', s.filter(canPost).length) + b('cancel', 'ยกเลิก', s.filter(canCancel).length) + b('back', A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', s.filter(canBack).length) : '') + btn('copy', 'คัดลอกเลข') + '<button type="button" class="x" data-a="clear" aria-label="เลิกเลือก">' + ic('x') + '</button></div>';
  }
  const canPost = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost && o.st !== 'stop', canCancel = (o) => o.st !== 'cancel' && o.st !== 'erp' && !o.ghost, canBack = (o) => (o.st === 'cancel' || o.st === 'post') && (A.own || !o.need.some((n) => n.k === 'ask'));

  /* ══ แผ่นรายละเอียด ══ */
  function drawer() {
    const o = st.open && by(st.open); if (!o) return ''; const s = stat(o), k = ' data-k="' + esc(o.k) + '"', c = A.can.see ? O.cust(o) : [], old = o.L.filter((u) => !o.use.includes(u)), done = o.L.some((u) => u.st === 'done'), tl = story(o);
    const box = (b, i) => '<div class="bx"><div class="row"><b style="font-weight:600">' + (b.t ? esc(b.t) : '1 กล่อง') + '</b><span class="mu">' + (b.z ? 'ใส่กล่อง ' + esc(b.z) : '') + (b.u.st === 'done' ? ' <span class="ok">แพ็กแล้ว ' + C.hm(b.u.at) + '</span>' : b.u.open ? ' กำลังแพ็ก' : '') + (b.u.carton ? ' ใช้กล่อง ' + esc(b.u.carton) : '') + '</span></div>' + b.items.map((x) => '<p><span>' + esc(x.n) + '<small class="mu c">' + esc(V.cd(x.s)) + '</small></span><b>×' + x.q + '</b></p>').join('') + (o.trk.length > 1 ? '<small class="mu c">' + esc(b.u.code) + '</small>' : '') + '</div>';
    return '<div class="dr" role="dialog" aria-label="ออเดอร์ ' + esc(o.so) + '"><header><div><span class="c">' + esc(o.so) + '</span><br>' + tag(s[0], esc(s[1])) + ' <span class="mu">' + esc([o.car, o.truck, o.day !== A.today() && 'ส่ง ' + C.dm(o.day)].filter(Boolean).join(' · ')) + (o.trk.length ? '<br><span class="c">' + esc(o.trk.slice(0, 3).join(' ')) + (o.trk.length > 3 ? ' …' : '') + '</span>' : '') + (o.con ? '<br>เลขงาน ' + esc(o.con) : '') + '</span></div><button type="button" class="x" data-a="shut" aria-label="ปิด">' + ic('x') + '</button></header>' +
      '<div class="act row">' + (o.live && ['no', 'old', 'ok'].includes(o.lab.k) && (o.car === O.VAN ? A.can.van : A.can.best) ? btn('print1', ic('print') + 'พิมพ์ใบปะหน้า', k, 'sm pri') + btn('look', 'ดูใบ', k) : '') + (A.can.tell ? (canPost(o) ? btn('post', 'เลื่อนส่ง', k) : '') + (canCancel(o) ? btn('cancel', 'ยกเลิก', k) : '') + (canBack(o) ? (o.ghost ? (A.own ? btn('unghost', 'ไม่ต้องจำแล้ว', k) : '') : btn('back', A.own ? 'กลับมาส่ง' : 'ขอกลับมาส่ง', k)) : '') : '') + (A.lead && o.live && (o.part || o.st === 'done') ? btn('reset', 'ให้ตรวจใหม่', k) : '') + '</div>' +
      o.need.map((n) => '<section class="ask"><b class="bad">' + esc(n.t) + '</b><br>' + esc(n.d) + '<div class="row" style="margin-top:8px">' + doit(o, n) + '</div></section>').join('') + (s[2] && !o.need.length ? '<section>' + esc(s[2]) + '</section>' : '') +
      (o.bx.length ? '<section><h3>' + (o.bx.length > 1 ? o.bx.length + ' กล่อง ต้องไปด้วยกัน' : 'ของในกล่อง') + '</h3>' + o.bx.map(box).join('') + (o.car === O.BI && A.can.fix && o.left && !o.ok && !o.busy ? btn('rebox', 'จัดกล่องใหม่', k) : '') + '</section>' : o.items.length ? '<section><h3>ของ</h3><div class="bx">' + o.items.map((x) => '<p><span>' + esc(x.n) + (x.s ? '<small class="mu c">' + esc(V.cd(x.s)) + '</small>' : '') + '</span><b>' + (x.q ? '×' + x.q : '?') + '</b></p>').join('') + '</div></section>' : '') +
      (c.length ? '<section><h3>ผู้รับ</h3>' + c.map((x) => '<p class="to"><b>' + esc(x.cust || 'ไม่มีชื่อ') + '</b> ' + x.phones.map((t) => '<a href="tel:' + esc(t.replace(/[^\d+]/g, '')) + '">' + esc(t) + '</a>').join(' ') + '<br>' + esc(x.addr || 'ไม่มีที่อยู่') + (x.at ? '<br>นัด ' + esc(x.at) : '') + (x.cod ? '<br><b>เก็บเงินปลายทาง ' + x.cod.toLocaleString('en-US') + ' บาท</b>' : '') + x.pays.concat(x.notes).map((t) => '<br>' + esc(t)).join('') + '</p>').join('') + (A.can.fix && o.live && o.L.length ? btn('addr', 'แก้ผู้รับ', k) : '') + '</section>' : '') +
      (old.length ? '<section><h3>ใบก่อนหน้า</h3>' + old.map((u) => '<p class="to"><span class="c">' + esc(u.code) + '</span> ' + (u.at ? 'แพ็กแล้ว ' + C.dm(C.dayOf(u.at)) + ' ' + C.hm(u.at) : V.status(u)[1]) + '</p>').join('') + '</section>' : '') +
      W.html(o, tale) +
      '<section style="border:0">' + (tl.length ? '<h3>เรื่องที่เกิดขึ้น</h3>' : '') + '<ul class="tl">' + tl.map((e) => '<li><time>' + (C.dayOf(e.t) === A.today() ? '' : C.dm(C.dayOf(e.t)) + ' ') + C.hm(e.t) + '</time><span>' + e.h + '</span></li>').join('') + '</ul>' + (!A.clips && A.own && tale && tale.k === o.k && tale.clip ? '<a class="btn sm" style="margin-top:10px" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(tale.clip) + '">ดูวิดีโอตอนแพ็ก</a> ' : '') + (A.own && done ? '<a class="btn sm" style="margin-top:10px" href="../shiftlog/' + G.TeamGate.q() + '#err=' + encodeURIComponent(o.so) + '">ลูกค้าได้ของผิด จดลงสมุดกะ</a>' : '') + '</section></div>';
  }
  /** ไฟล์เข้า พิมพ์ใบ แจ้งยกเลิก แพ็ก · คลังเห็นทุกครั้งที่ยิง โลจิสเห็นแค่แพ็กเสร็จ ไม่มีชื่อน้อง */
  function story(o) {
    const l = [], add = (t, h) => { if (t) l.push({ t, h }); }, at = o.use.length ? o.use.map((u) => u.in_at).sort((a, b) => Date.parse(a) - Date.parse(b))[0] : o.in_at, h = A.hist.find((x) => x.n && Date.parse(x.n.in) === Date.parse(at)), mine = tale && tale.k === o.k && tale.ev;
    if (!o.ghost) add(at, 'เข้าจากไฟล์' + (h ? ' ' + esc(h.name) + (h.by ? ' ' + esc(h.by) : '') : '')); if (o.lab.k === 'ok') add(o.lab.at, 'พิมพ์ใบปะหน้าแล้ว' + (A.own && o.lab.by ? ' ' + esc(o.lab.by) : ''));
    (o.notes || []).forEach((n) => { if (mine && n.ids.length && n.act !== 'back') return; add(n.at, esc(n.own ? (A.own && n.who !== 'คลัง' ? n.who : 'คลัง') : 'โลจิส ' + n.who.replace(/^โลจิส\s*/, '')) + ' แจ้ง' + ({ cancel: 'ยกเลิก', post: 'เลื่อนไป ' + dm(n.to), back: 'ขอกลับมาส่ง' }[n.act] || '') + (n.ids.length ? '' : n.act === 'back' ? '' : ' ก่อนไฟล์เข้า')); });
    if (mine) { let p = null; mine.forEach((e) => { if (e.k === 'clip' || e.k === 'close') return; if (p && e.k === 'ok' && !e.no && p.k === 'ok' && !p.no && p.s === e.s && p.st === e.st) { p.n += e.n || 1; p.o.h = p.w + ' ×' + p.n; return; } const w = V.what(e) + (e.s && e.k !== 'nolabel' ? ' ' + esc(e.k === 'unknown' ? e.s : V.nm(A.db, e.s)) : '') + (e.x && e.x.to ? ' ' + dm(e.x.to) : '') + (e.sn ? ' <span class="mu">' + esc(e.sn) + '</span>' : ''), x = { t: e.t, h: w }; l.push(x); p = { k: e.k, s: e.s, st: e.st, no: e.no, n: e.n || 1, w, o: x }; }); }
    else o.use.forEach((u, i) => { if (u.st === 'done' && u.at) add(u.at, 'แพ็กเสร็จ' + (o.n > 1 ? ' กล่อง ' + (i + 1) + '/' + o.n : '')); });
    return l.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  }
  async function tell(o) {
    const sg = [o.k, o.ok, o.st, o.L.length, o.in_at].join('|'); if (!A.own || !o.L.length || (tale && tale.sg === sg)) return; tale = { k: o.k, sg, ev: null, clip: '' };
    try { const l = await Promise.all(o.L.slice(0, 8).map((u) => A.api.story(u.id).then((r) => r.ev.map((e) => Object.assign({ l: u.id }, e))))); if (!tale || tale.sg !== sg) return; tale.ev = l.reduce((a, b) => a.concat(b), []).sort((a, b) => Date.parse(a.t) - Date.parse(b.t)); const c = tale.ev.find((e) => e.k === 'clip'); tale.clip = c ? c.l : ''; put('o-dr', drawer()); W.mount(); } catch (e) { /* เน็ตหลุด: โชว์เท่าที่รู้ */ }
  }

  /* ══ วาด ══ */
  const put = (id, h) => { if (A.put(id, h)) $(id).hidden = !h; };
  function days() {
    const t = A.today(), s = new Set([t]); A.view().list.forEach((o) => o.days.forEach((d) => s.add(d))); const next = C.dayOf(Date.parse(t + 'T12:00:00+07:00') + 864e5);
    const h = Array.from(s).filter((d) => d >= C.dayOf(A.now() - 7 * 864e5)).sort().reverse().map((d) => '<option value="' + d + '"' + (d === day() ? ' selected' : '') + '>' + (d === t ? 'วันนี้ ' : d === next ? 'พรุ่งนี้ ' : '') + C.dm(d) + '</option>').join(''); A.put('o-day', h);
  }
  function paint() {
    A.state(); if (A.missing()) { put('o-list', '<div class="strip bad" role="alert"><span>ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า</span></div>'); return; } if (!A.ready()) return;
    st.sel.forEach((k) => { if (!by(k)) st.sel.delete(k); }); const r = rows(); days(); put('o-tiles', tiles(base())); put('o-note', notes(r) + vanAsk()); put('o-list', list(r)); put('o-pick', pick()); put('o-dr', drawer()); W.mount(); const o = st.open && by(st.open); if (o) tell(o); $('o-send').hidden = !A.can.send && !A.can.best; P.draw();
  }
  function vanAsk() { if (!isVan()) return ''; const l = P.issues().filter((x) => x.l.length && !['phone', 'addr'].includes(x.k)); return l.length ? '<details class="strip wr"><summary><b>รถบริษัท เรื่องที่ควรดู ' + l.length + '</b></summary>' + l.map((x) => '<p>' + esc(x.t) + ' <span class="c" style="white-space:normal">' + x.l.slice(0, 12).map(esc).join(' ') + (x.l.length > 12 ? ' …' : '') + '</span></p>').join('') + '</details>' : ''; }

  /* ══ เลื่อน ยกเลิก กลับมาส่ง ══ */
  const packed = (l) => { const n = l.filter((o) => o.ok > 0 || o.L.some((u) => C.have(u) > 0)).length; return n ? '<p class="bad"><b>แพ็กแล้ว ' + n + ' ออเดอร์</b> คลังต้องดึงกล่องออก</p>' : ''; }, codes = (l) => '<p class="c" style="margin:4px 0 12px;white-space:normal;line-height:1.9">' + l.slice(0, 14).map((o) => esc(o.so)).join(' &nbsp; ') + (l.length > 14 ? ' และอีก ' + (l.length - 14) : '') + '</p>';
  const plus = (n) => C.dayOf(Date.parse(A.today() + 'T12:00:00+07:00') + n * 864e5);
  function askPost(l, miss) { job = { l, miss: miss || null }; const n = miss ? miss.length : l.length; A.dlg((miss ? 'จำไว้ เลื่อนส่ง ' + n + ' เลข' : 'เลื่อนส่ง ' + n + ' ออเดอร์'), (miss ? '' : codes(l) + packed(l)) + '<div class="row">' + [['พรุ่งนี้ ' + C.dm(plus(1)), plus(1)], ['มะรืน ' + C.dm(plus(2)), plus(2)], ['ยังไม่รู้วัน', '']].map((x) => btn('dopost', x[0], ' data-t="' + x[1] + '"', 'big')).join('') + '</div><label class="row mu" style="margin-top:14px">วันอื่น <input type="date" class="inp" id="o-to" min="' + plus(1) + '" max="' + plus(90) + '"></label>'); }
  function askCancel(l) { job = { l, miss: null }; A.dlg('ยกเลิก ' + l.length + ' ออเดอร์', codes(l) + packed(l) + '<div class="row">' + btn('docancel', 'ยืนยันยกเลิก', '', 'big pri') + btn('dx', 'ไม่ยกเลิก', '', 'big') + '</div>'); }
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
  /** ปุ่มในแถวต้องจัดการ: ใบที่เรื่องนั้นพูดถึง */
  const about = (o, k) => { const n = o.need.find((x) => x.k === k); return (n && n.u) || []; }, nt = (o) => (o.need.find((x) => x.k === 'ask') || {}).n;

  /* ══ แก้ข้อมูลออเดอร์ ══ */
  const save = (p, t) => A.run((api, rev) => api.oload(Object.assign({ edit: true, id: C.uid(), name: 'แก้ที่หน้าออเดอร์', labels: [], names: {}, ords: [] }, p), rev), t).then((r) => { A.stale(); paint(); return r; });
  function openFix(o) {
    const S = G.OrdItem.reader(A); S.hold(o.hold);
    const F = { o, S, z: null, X: null, again() { F.z = S.out(); const n = F.z.issues.filter((i) => !i.ok && !i.off).length; A.dlg('ออเดอร์ ' + esc(o.so), '<div class="tb"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์</th><th>รายการ</th><th>ขาดอะไร</th><th>เติมตรงนี้</th></tr></thead><tbody>' + F.z.issues.map(F.X.row).join('') + '</tbody></table></div>' + F.X.fresh(F.z.add) + '<div class="row" style="margin-top:14px"><button type="button" class="btn big pri" data-a="fixok">' + (n ? 'บันทึก ยังเหลือ ' + n + ' จุด' : 'บันทึก เริ่มงานได้') + '</button></div>', true); } };
    F.X = G.OrdFix.create({ A, S, list: () => F.z.issues, again: () => F.again(), keep: true }); fx = F; Object.assign(ACT, F.X.act); ACT.size = (d) => (d.z ? size(d) : F.X.act.size(d)); F.again();
  }
  /** บาร์โค้ดนี้คือสินค้าตัวไหน: ของในใบที่ยิงตอนนั้นขึ้นก่อน */
  function matches(code, q) {
    const b = A.y.st().bars.find((x) => x.code === code), u = b && b.label && C.byId(A.db, b.label), first = u ? u.items.map((i) => i.s) : [], s = C.up(q); const l = Object.keys(A.db.P).filter((k) => !s || k.includes(s) || C.up(A.db.P[k].n).includes(s)).sort((x, y) => first.includes(y) - first.includes(x) || (A.db.P[x].n < A.db.P[y].n ? -1 : 1));
    return l.slice(0, 40).map((k) => '<button type="button" class="btn" data-a="domatch" data-k="' + esc(code) + '" data-s="' + esc(k) + '"><span>' + esc(A.db.P[k].n) + '</span><small class="c mu">' + esc(k) + '</small></button>').join('') || '<p class="mu">ไม่พบสินค้านี้</p>';
  }
  function askMatch(code) { A.dlg('บาร์โค้ด <span class="c">' + esc(code) + '</span> คือสินค้าตัวไหน', '<input class="inp" id="o-mq" type="search" data-code="' + esc(code) + '" autocomplete="off" placeholder="ชื่อหรือรหัสสินค้า" aria-label="ค้นหาสินค้า" style="width:100%"><div class="pl" id="o-ml">' + matches(code, '') + '</div>'); }
  /** Business Idea: ใส่ขนาดกล่องของแถม แล้วป้ายพิมพ์ได้ทันที */
  async function size(d) { const o = by(d.k); if (!o) return; if (await save({ labels: O.rebox(o, o.bx.map((b) => ({ items: b.items, z: b.soft && !b.z ? d.z : b.z }))) }, o.so + ' ใส่กล่อง ' + d.z)) paint(); }
  function drawBoxes() {
    const b = boxed, o = b.o, n = Math.max.apply(null, b.L.map((x) => x.b)), num = (x, i) => Array.from({ length: Math.min(n + 1, 12) }, (_, j) => '<option value="' + (j + 1) + '"' + (x.b === j + 1 ? ' selected' : '') + '>กล่อง ' + (j + 1) + '</option>').join('');
    A.dlg('จัดกล่อง ' + esc(o.so), '<div class="rb">' + b.L.map((x, i) => '<div class="row"><span style="flex:1;min-width:0">' + esc(x.n) + ' <b>×' + x.q + '</b></span>' + (x.q > 1 ? btn('rbcut', 'แยก 1 ชิ้น', ' data-i="' + i + '"') : '') + '<select class="inp" data-rb="' + i + '" aria-label="กล่องของ ' + esc(x.n) + '">' + num(x, i) + '</select></div>').join('') + '</div><h3 style="font-size:14px;margin:16px 0 6px">ขนาดกล่อง</h3>' + Array.from({ length: n }, (_, j) => { const l = b.L.filter((x) => x.b === j + 1); return !l.length ? '' : '<div class="row" style="margin-bottom:6px"><b style="min-width:64px">กล่อง ' + (j + 1) + '</b>' + (l.some((x) => !G.ScanRead.bed(x.n)) ? '<span class="seg">' + A.cartons().map((z) => '<button type="button" data-a="rbz" data-i="' + j + '" data-v="' + esc(z) + '" aria-pressed="' + (b.z[j] === z) + '">' + esc(z) + '</button>').join('') + '</span>' : '<span class="mu">ที่นอน ไม่ต้องใส่กล่อง</span>') + '</div>'; }).join('') + '<div class="row" style="margin-top:14px">' + btn('rbok', 'บันทึก', '', 'big pri') + '</div>');
  }
  function addrForm(o) {
    const d = o.d ? JSON.parse(JSON.stringify(o.d)) : o.car === O.BI ? { cust: '', phones: [], addr: '', cod: 0, notes: [], two: false } : P.dOf(o), l = d.p ? d.p.map((p) => p.s) : [d]; job = { o, d };
    const f = (i, k, t, v, x) => '<label class="f"><span>' + t + '</span>' + (x === 'area' ? '<textarea class="inp" rows="3" data-ad="' + i + '" data-f="' + k + '">' + esc(v) + '</textarea>' : '<input class="inp" data-ad="' + i + '" data-f="' + k + '" value="' + esc(v) + '"' + (x || '') + '>') + '</label>';
    A.dlg('ผู้รับ ' + esc(o.so), '<form id="o-addr" autocomplete="off">' + l.map((s, i) => (l.length > 1 ? '<h3>จุดที่ ' + (i + 1) + '</h3>' : '') + f(i, 'cust', 'ชื่อลูกค้า', s.cust || '') + f(i, 'phones', 'เบอร์โทร หลายเบอร์คั่นด้วย /', (s.phones || []).join(' / '), ' inputmode="tel"') + f(i, 'addr', 'ที่อยู่', s.addr || '', 'area') + (d.p ? f(i, 'times', 'เวลานัด', (s.times || [])[0] || '') : f(i, 'cod', 'เก็บเงินปลายทาง บาท', s.cod || '', ' inputmode="numeric"')) + f(i, 'notes', 'หมายเหตุ', (s.notes || []).join(' / '))).join('') + '<div class="row" style="margin-top:12px"><button type="submit" class="btn big pri">บันทึก</button><b class="bad" id="o-aerr" role="alert" hidden>ใส่ที่อยู่ก่อน</b></div></form>');
  }
  async function saveAddr() {
    const { o, d } = job, l = d.p ? d.p.map((p) => p.s) : [d], cut = (v) => v.split(/\s*\/\s*|\n/).map((x) => x.trim()).filter(Boolean);
    D.querySelectorAll('#o-addr [data-ad]').forEach((e) => { const s = l[+e.dataset.ad], k = e.dataset.f, v = e.value.trim(); if (k === 'phones' || k === 'notes') s[k] = cut(v); else if (k === 'times') s.times = v ? [v] : []; else if (k === 'cod') s.cod = +v.replace(/[^\d.]/g, '') || 0; else s[k] = v; });
    if (!l[0].addr) { const e = D.querySelector('#o-addr [data-f=addr]'); $('o-aerr').hidden = false; e.setAttribute('aria-invalid', 'true'); e.focus(); return; } if (await save({ ords: [{ car: o.car, so: o.so, day: o.day, d }] }, 'บันทึกผู้รับ ' + o.so + ' แล้ว')) A.shut();
  }
  function vanDlg(k) { const t = P.vans()[k]; if (!t) return; const w = P.van(t); A.dlg(esc(t.say + ' ' + t.who), (w.line && !w.line[1] ? '<p class="bad"><b>ข้อมูลเปลี่ยนหลังแจ้งเมื่อ ' + w.line[0] + ' ต้องแจ้งใหม่</b></p>' : '') + '<pre class="msg" tabindex="0">' + esc(P.line(t)) + '</pre><div class="row" style="margin-top:12px">' + btn('vline', ic('copy') + 'คัดลอก แล้วไปคันถัดไป', ' data-k="' + esc(k) + '" data-n="1"', 'pri') + btn('vsee', 'ดูใบงาน', ' data-k="' + esc(k) + '"', ' ') + '</div>', true); }

  /* ══ ปุ่ม ══ */
  const of = (d) => (d.k ? [by(d.k)].filter(Boolean) : chosen()), sure = (f) => (d, b) => A.sure(b, () => f(d, b));
  const ACT = {
    car: (d) => { st.car = d.k; q0(); }, view: (d) => { st.view = d.k; q0(); }, more: () => { st.more += 120; paint(); }, clear: () => { st.sel.clear(); paint(); }, open: (d) => { st.open = st.open === d.k ? '' : d.k; tale = null; paint(); }, shut: () => { st.open = ''; paint(); }, dx: () => A.shut(), undo: () => A.undo(), unfrom: () => { st.from = ''; G.history.replaceState(null, '', G.location.pathname + G.location.search); paint(); }, unq: () => q0(),
    print: (d) => P.ask(d.k === 'new' ? base().filter(inCar).filter((o) => O.print(o) && o.left) : chosen(), d.k === 'new'), print1: (d) => P.ask(of(d)), look: (d) => { const o = by(d.k); if (o) P.look(o); }, slip: () => P.ask(base().filter((o) => o.car === O.BI)),
    vjob: (d) => { const t = P.vans()[d.k]; if (!t) return; const s = new Set(t.stops.reduce((a, x) => a.concat(x.orders.map((u) => C.up(u.so))), [])); P.ask(base().filter((o) => o.car === O.VAN && s.has(o.so))); }, vline: async (d) => { const M = P.vans(), t = M[d.k]; if (!t || !await P.told(t)) return; paint(); if (!d.n) return; const n = Object.keys(M).find((k) => k !== d.k && !(P.van(M[k]).line || [])[1]); if (n) vanDlg(n); else A.shut(); }, van: (d) => vanDlg(d.k), vsee: (d) => { const t = P.vans()[d.k]; if (t) P.paper(t); },
    copy: () => { const l = chosen(); A.copy(l.map((o) => o.so + (o.trk.length ? '\t' + o.trk.join(' ') : '')).join('\n'), 'คัดลอก ' + l.length + ' เลขแล้ว'); }, copy1: (d) => A.copy(d.k),
    post: (d) => { const l = of(d).filter(canPost); if (l.length) askPost(l); }, cancel: (d) => { const l = of(d).filter(canCancel); if (l.length) askCancel(l); }, back: (d) => back(of(d).filter(canBack)), dopost: (d) => change('post', job.l, d.t, job.miss), docancel: () => change('cancel', job.l, ''),
    later: (d) => { const f = O.find(A.view().list, st.q), l = f ? f.miss.filter((c) => /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c)) : []; if (!l.length) return; if (d.k === 'post') askPost([], l); else change('cancel', [], '', l); },
    unghost: (d) => { const n = by(d.k).ghost; note({ op: 'undo', b: n.b, c: n.c }, 'ลบแล้ว ไม่หยุดออเดอร์นี้').then(() => { st.open = ''; A.stale(); paint(); }); },
    size, fill: (d) => openFix(by(d.k)), fixok: async () => { const F = fx, z = F.z, o = F.o; const add = A.lead ? z.add : [], r = await save({ labels: z.labels, names: z.names, ords: z.ords, add }, z.labels.length ? o.so + ' ครบแล้ว เข้าระบบแล้ว' : 'บันทึกแล้ว'); if (!r) return; A.shut(); if (add.length) { await G.OrdItem.settle(A); paint(); } }, addnew: async (d, b) => { const o = by(d.k), l = o.need.reduce((a, n) => a.concat(n.nw || []), []); b.disabled = true; if (l.length) await G.OrdItem.add(A, l); else await G.OrdItem.settle(A); A.stale(); paint(); }, drophold: sure((d) => { const o = by(d.k); save({ ords: [{ car: o.car, so: o.so, day: o.day, hold: null }] }, 'ใช้ของเดิมต่อ'); }), addr: (d) => addrForm(by(d.k)),
    rebox: (d) => { const o = by(d.k); boxed = { o, L: o.bx.reduce((a, b, i) => a.concat(b.items.map((x) => ({ s: x.s, n: x.n, q: x.q, b: i + 1 }))), []), z: o.bx.map((b) => b.z || '') }; drawBoxes(); }, rbcut: (d) => { const x = boxed.L[d.i]; x.q--; boxed.L.splice(+d.i + 1, 0, Object.assign({}, x, { q: 1 })); drawBoxes(); }, rbz: (d) => { boxed.z[d.i] = boxed.z[d.i] === d.v ? '' : d.v; drawBoxes(); },
    rbok: async () => { const b = boxed, m = []; b.L.forEach((x) => { const k = x.b - 1, y = m[k] || (m[k] = { items: [], z: b.z[k] || '' }), e = y.items.find((i) => i.s === x.s); if (e) e.q += x.q; else y.items.push({ s: x.s, q: x.q }); }); const l = m.filter(Boolean); l.forEach((y) => { if (y.items.every((i) => G.ScanRead.bed(V.nm(A.db, i.s)))) y.z = ''; }); if (await save({ labels: O.rebox(b.o, l) }, 'จัดกล่องใหม่แล้ว ' + l.length + ' กล่อง พิมพ์ป้ายใหม่ด้วย')) A.shut(); },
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
      const b = e.target.closest && e.target.closest('[data-a]'); if (b) { const f = ACT[b.dataset.a] || P.act[b.dataset.a] || W.act[b.dataset.a]; if (f && b.type !== 'checkbox') f(b.dataset, b); return; }
      const r = e.target.closest && e.target.closest('tr[data-o]'); if (r && e.target.type !== 'checkbox' && !(e.target.closest('td.k')) && !String(G.getSelection() || '')) ACT.open({ k: r.dataset.o }); else if (r && e.target.closest('td.k') && e.target.type !== 'checkbox') { const c = r.querySelector('input'); if (c) c.click(); }
    });
    D.addEventListener('change', (e) => {
      const t = e.target; if (t.dataset.c) { if (t.checked) st.sel.add(t.dataset.c); else st.sel.delete(t.dataset.c); paint(); } else if ('all' in t.dataset) { rows().l.forEach((o) => { if (o.st === 'erp') return; if (t.checked) st.sel.add(o.k); else st.sel.delete(o.k); }); paint(); } else if (t.id === 'o-day') { st.day = t.value === A.today() ? '' : t.value; st.from = ''; q0(); }
      else if (t.dataset.a === 'pck') P.act.pck(t.dataset); else if (t.dataset.rb) { boxed.L[t.dataset.rb].b = +t.value; drawBoxes(); } else if (t.id === 'o-to' && t.value) ACT.dopost({ t: t.value }); else if (t.dataset.f && t.closest('#dlg') && !t.dataset.ad && fx) setTimeout(() => { if (t.isConnected) fx.X.put(t); }, 0);
    });
    $('dlg').addEventListener('input', (e) => { if (e.target.id === 'o-mq') $('o-ml').innerHTML = matches(e.target.dataset.code, e.target.value); });
    $('o-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => search(e.target.value, false), 160); });
    /* ช่องบรรทัดเดียวทิ้งการขึ้นบรรทัดใหม่ เลขจะติดกัน: แปลงเป็นเว้นวรรคก่อน */
    $('o-q').addEventListener('paste', (e) => { const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (!t) return; e.preventDefault(); clearTimeout(qt); e.target.value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search(e.target.value, true); });
    D.addEventListener('paste', (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || $('dlg').open) return; const t = (e.clipboardData || { getData: () => '' }).getData('text/plain'); if (e.clipboardData && e.clipboardData.files.length) { A.toast('ไฟล์วางที่หน้าวางไฟล์', null, true); return; } if (!t) return; e.preventDefault(); $('o-q').value = t.replace(/\s+/g, ' ').trim().slice(0, 20000); search($('o-q').value, true); });
    D.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'o-addr') saveAddr(); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('dlg').open && !$('o-see').open) { if (st.open) { st.open = ''; paint(); } else if (st.q && D.activeElement === $('o-q')) q0(); } if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !$('dlg').open) { e.preventDefault(); $('o-q').focus(); } if (e.key === 'Enter' && e.target.closest && e.target.closest('#dlg') && e.target.dataset.f && !e.target.dataset.ad) { e.preventDefault(); e.target.blur(); } });
  }
  function route() {
    const h = G.location.hash, m = /^#(find|in|car)=(.+)$/.exec(h); if (h === '#need') { st.view = 'need'; st.from = ''; } if (!m) return; const v = decodeURIComponent(m[2]);
    if (m[1] === 'find') { $('o-q').value = v; st.q = v; const f = O.find(A.view().list, v); if (f && f.hit.length === 1) st.open = f.hit[0].k; } else if (m[1] === 'in' && !isNaN(Date.parse(v))) { st.from = v; st.view = 'all'; } else if (m[1] === 'car' && O.CARS.includes(v)) st.car = v;
  }

  async function boot(x) {
    A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else if (P) paint(); } }); P = G.OrdDocs.create(A, { day, list: () => { const t = A.today(); return A.view().list.filter((o) => O.on(o, day(), t)); }, done: () => { A.stale(); paint(); } });
    W = G.OrdClip.create(A, { paint, open: (k) => { st.open = k; tale = null; paint(); } }); if (A.can.act) setTimeout(() => G.ScanClip.sweep(A.api), 6000);
    $('o-load').hidden = true; $('o-main').hidden = false; $('o-send').href = files(); events(); await A.y.pull(); route(); paint(); G.addEventListener('hashchange', () => { route(); paint(); });
    if (!A.ready() && !A.missing()) put('o-list', '<div class="strip bad" role="alert"><span>ต่อฐานข้อมูลไม่ได้ เช็กเน็ตแล้วรอสักครู่ ลองให้เองเรื่อย ๆ</span></div>');
    setInterval(() => { if (!D.hidden) paint(); }, 60000);
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
