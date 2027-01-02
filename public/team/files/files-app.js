/**
 * @file files-app.js — หน้าวางไฟล์: วางได้ทุกไฟล์พร้อมกัน แก้จุดที่ขาดตรงนั้น แล้วเอาเข้าระบบครั้งเดียว (คลังกับโลจิสใช้หน้าเดียวกัน)
 *
 * บนลงล่าง: แต่ละขนส่งได้ไฟล์หรือยัง → ช่องวางไฟล์ → ไฟล์ที่อ่านแล้ว + จุดที่ต้องแก้ + ปุ่มเอาเข้าระบบ → ไฟล์ที่วางแล้ว
 * อ่านไฟล์: ord-read.js · ถามฐานก่อนเสมอว่าเอาเข้าแล้วจะเกิดอะไร (oload dry) · ออเดอร์ที่ยังขาดข้อมูลเข้าไปรอที่หน้าออเดอร์ ยังพิมพ์และยิงไม่ได้
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = G.ScanRead, O = G.OrdCore, D = G.document, $ = (id) => D.getElementById(id), esc = G.OrdBase.esc, btn = G.OrdBase.btn, ic = G.OrdBase.ic;
  const MAX = 8 * 1024 * 1024;
  const PARTS = ['need', 'done', 'strip', 'drop', 'rev', 'hist'];
  let A = null, S = null, X = null, z = null, sum = null, turn = 0, busy = '', done = null, asked = 0, err = '';

  const K = (o) => Object.keys(o), many = (l, n) => l.slice(0, n).join(', ') + (l.length > n ? ' …' : ''), tag = (c, t) => '<span class="t ' + c + '">' + t + '</span>', to = (h) => '../orders/' + G.TeamGate.q() + (h || '');
  const seenRuns = () => { const o = {}, a = A.y.st().acks || {}; K(a).forEach((k) => { if (k.indexOf('con:') === 0) o[k.slice(4)] = a[k]; }); return o; };
  /** เลขงานที่เข้าระบบใน 3 วันล่าสุด */
  const cons = () => { const old = A.now() - 3 * 864e5; return A.db.L.filter((u) => u.con && C.ms(u.in_at) > old).map((u) => u.con); };
  const lost = () => (A.y.st().acks && !A.y.st().inbox.length ? R.gaps(cons(), {}, seenRuns()).filter((g) => g.miss.length) : []);
  const left = (m) => (m === null ? '' : m > 0 ? 'อีก ' + (m >= 60 ? Math.floor(m / 60) + ' ชม. ' : '') + (m % 60 ? m % 60 + ' นาที' : '') : 'เลยเวลาแล้ว'), when = (at) => (C.dayOf(at) === A.today() ? '' : C.dm(C.dayOf(at)) + ' ') + C.hm(at);

  /* ══ แต่ละขนส่งได้ไฟล์หรือยัง ══ */
  function cards() {
    const today = A.today(), V = A.view(), acks = A.y.st().acks || {}, cars = A.cars();
    return '<div class="need">' + O.CARS.map((car) => {
      const c = cars.find((x) => x.car === car), day = c.eve ? C.nextDay(today) : today, dn = c.eve ? 'พรุ่งนี้' : 'วันนี้', list = V.list.filter((o) => O.on(o, day, today)), l = list.filter((o) => o.car === car && o.live && !o.over), at = l.reduce((a, o) => (o.in_at > a ? o.in_at : a), ''), m = C.mins(c.cut) === null ? null : C.mins(c.cut) - C.mins(C.hm(A.now())), pdf = list.filter((o) => o.car === car && o.lab.k === 'pdf'), skip = ('cut:' + car + ':' + day) in acks, late = !l.length && !skip && m !== null && m <= 30;
      const bad = late || pdf.length > 0;
      return '<div' + (bad ? ' class="no"' : '') + '><b>' + car + '</b>' + (l.length ? (pdf.length ? '<span class="wr">ขาด PDF ใบปะหน้า ' + pdf.length + ' ใบ</span>' : '<span class="ok">' + (c.eve ? 'ของพรุ่งนี้' : '') + 'ได้แล้ว ' + (at ? when(at) : '') + '</span>') : '<span class="' + (late ? 'wr' : 'mu') + '">' + (skip ? dn + 'ไม่มี' : 'ยังไม่ได้ไฟล์ของ' + dn) + '</span>') +
        '<span class="mu">' + (l.length ? l.length + ' ออเดอร์' + (car === O.VAN ? ' ' + O.vans(l).length + ' คัน' : '') : c.cut && !skip ? 'ตัดรอบ ' + c.cut + ' ' + left(m) : '') + '</span>' +
        (pdf.length ? '<div class="row">' + btn('askpdf', A.own ? 'คัดลอกเลขไปทวง' : 'คัดลอกเลข', ' data-k="' + car + '"') + '</div>' : late ? '<div class="row">' + btn('askcar', 'คัดลอกข้อความทวง', ' data-k="' + car + '" data-t="' + c.cut + '" data-n="' + dn + '"') + (A.lead ? btn('nocar', dn + 'ไม่มี', ' data-k="' + car + '" data-d="' + day + '"') : '') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function strips() {
    const g = z ? [] : lost(), n = g.reduce((a, x) => a + x.miss.length, 0), ib = A.own ? A.y.st().inbox || [] : [];
    return (g.length ? '<div class="strip wr"><span><b>เลขงานขาด ' + n + ' งาน</b> ' + g.map((x) => esc(R.spell(x.k, x.miss))).join(' · ') + '<br>อาจมีออเดอร์ตกหล่นจากไฟล์</span>' + btn('gap', A.own ? 'คัดลอกไปทวง' : 'คัดลอกเลข') + (A.lead ? btn('gapok', 'เช็กแล้ว ไม่มีจริง') : '') + '</div>' : '') +
      ib.map((b) => '<div class="strip wr"><span><b>มีไฟล์ส่งมาทางลิงก์ ' + b.n + ' ใบ</b> ' + esc(b.name) + (b.who ? ' · ' + esc(b.who) : '') + ' ' + when(b.at) + (b.old ? ' ส่งก่อนไฟล์ที่รับล่าสุด' : '') + '</span>' + btn('box', 'เปิดดูแล้วรับ', ' data-k="' + esc(b.id) + '"', 'sm pri') + (A.lead ? btn('boxno', 'ลบทิ้ง', ' data-k="' + esc(b.id) + '"') : '') + '</div>').join('');
  }

  /* ══ ช่องวางไฟล์ ══ */
  function drop() {
    const few = !!z || !!busy, demo = A.demo && !few ? '<div class="strip no"><span>โหมดซ้อม ข้อมูลสมมติทั้งหมด</span>' + btn('demo', 'ลองวางไฟล์ตัวอย่าง') + '</div>' : '';
    return demo + '<div class="' + (few ? '' : 'up') + '"><button type="button" class="dz' + (few ? ' few' : '') + '" data-a="pick">' + ic('up') + '<b>' + (busy ? 'กำลังอ่าน ' + esc(busy) : few ? 'วางไฟล์เพิ่ม' : 'วางไฟล์ตรงนี้') + '</b>' + (few ? '' : '<span class="mu">' + (A.can.send ? 'หลายไฟล์พร้อมกันได้ ระบบดูเองว่าเป็นไฟล์ของขนส่งไหน<br>คัดลอกจาก Excel แล้วกด Ctrl+V ก็ได้' : 'บัญชีนี้วางได้เฉพาะ PDF ใบปะหน้าของ KEX กับ Best') + '</span><span class="btn pri">เลือกไฟล์</span>') + '</button>' +
      (few || !A.can.send ? '' : '<div class="pan tp"><h3>เทมเพลตเปล่า</h3><a href="../scan/template.xlsx" download>' + ic('down') + 'KEX และ Best</a><a href="../logis/bi-template.xlsx" download>' + ic('down') + 'Business Idea</a><a href="#" data-a="vantem">' + ic('down') + 'รถบริษัท</a><p class="mu" style="margin:8px 0 0;font-size:13px">tem เดิม เทมเพลตรถบริษัทเดิม และไฟล์ Pick List BI ใช้ต่อได้</p><p class="mu" style="margin:6px 0 0;font-size:13px">ของที่ต้องเบิกจากทีม QA หรือกอง Return พิมพ์คำว่า <b>QA</b> หรือ <b>Return</b> ในแถวนั้น ป้ายจะบอกน้องเอง</p></div>') + '</div>' +
      (err ? '<div class="strip bad" role="alert" style="margin-top:12px"><span>' + esc(err) + '</span></div>' : '');
  }

  /* ══ ไฟล์ที่อ่านแล้ว ══ */
  const DO = [['pull', 'แพ็กแล้วถูกยกเลิก / เลื่อน ต้องดึงกล่องออก', 'bad'], ['late', 'แพ็กแล้วแต่ของเปลี่ยน', 'bad'], ['re', 'เคยส่งหรือมีใบเดิมอยู่ หยุดไว้ให้เลือก', 'bad'], ['bad', 'ระบบไม่รับ', 'bad'], ['add', 'ใหม่', 'ok'], ['chg', 'ของเปลี่ยน', 'wr'], ['can', 'ยกเลิก', 'wr'], ['post', 'เลื่อน', 'wr'], ['back', 'กลับมาส่ง', 'ok'], ['told', 'แจ้งยกเลิก / เลื่อนไว้ก่อนแล้ว หยุดให้ตามนั้น', 'wr'], ['hand', 'ยกเลิก / เลื่อนไว้แล้ว คงตามเดิม', ''], ['slow', 'มาหลังตัดรอบ', 'wr'], ['kept', 'เคยแก้ที่หน้าออเดอร์ คงตามที่แก้', 'ok'], ['fresh', 'เคยแก้ไว้ แต่ไฟล์มีข้อมูลใหม่กว่า ใช้ตามไฟล์', 'wr']];
  /** เลขใบ → เลขออเดอร์ ไม่ซ้ำ */
  const orders = (ids) => { const by = {}; (z ? z.labels : []).forEach((l) => { by[l.id] = l.so || l.code; }); return Array.from(new Set((ids || []).map((i) => by[i] || (C.byId(A.db, i) || {}).so || i))); };
  const said = (k) => (k === 'kept' || k === 'fresh' ? z[k] : orders((sum || {})[k]));
  const todo = () => z.issues.filter((i) => !i.ok && !i.off), all = () => z.n + z.wait;
  const FIXN = { fix: (i) => i.ids.length, size: () => 1, box: () => 1 };

  /** KEX 13 ใบ 10 ออเดอร์ · Best 24 ใบ — l = หน้าใน PDF {c: เลข, k: KEX} */
  function tagsOf(l) { return ['KEX', 'Best'].map((car) => { const m = l.filter((p) => (p.k || 'Best') === car), n = new Set(m.map((p) => p.c)).size; return m.length ? car + ' ' + m.length + ' ใบ' + (n < m.length ? ' ' + n + ' ออเดอร์' : '') : ''; }).filter(Boolean).join(' · ') || '0 ใบ'; }
  /** KEX บอกว่ามี 2 กล่อง แต่ในไฟล์มีใบเดียว → ['เลข ขาดกล่อง 2/2'] */
  function gone(l) { const m = {}; l.forEach((p) => { if (p.k) (m[p.c] = m[p.c] || { o: p.o, h: {} }).h[p.i] = 1; }); return K(m).reduce((a, c) => { const x = []; for (let i = 1; i <= m[c].o; i++) if (!m[c].h[i]) x.push(i); return x.length ? a.concat(c + ' ขาดกล่อง ' + x.join(', ') + '/' + m[c].o) : a; }, []); }

  function files() {
    return S.files().map((f) => {
      const p = f.pdf, w = (u) => z.issues.filter((i) => !i.ok && !i.off && (i.ids.length ? i.ids.some((x) => x.indexOf(u.id) === 0) : u.has.has(O.key(O.BI, i.so[0])))).length, x = '<button type="button" class="x" data-a="drop1" data-k="' + f.id + '" aria-label="เอาไฟล์ ' + esc(f.name) + ' ออก">' + ic('x') + '</button>';
      const row = (name, t, s, act) => '<tr><td class="f1" style="width:34%">' + name + '</td><td>' + t + '</td><td class="n"><div class="row" style="justify-content:flex-end">' + s + act + '</div></td></tr>', nm = '<b style="font-weight:600">' + esc(f.name) + '</b>';
      if (f.err) return row(nm, '<span class="bad">' + esc(f.err) + '</span>', tag('bad', 'อ่านไม่ได้'), x);
      if (p) { const v = z.pdfs.find((y) => y.id === f.id), lost1 = gone(v.pages); return row(nm, 'ใบปะหน้า ' + tagsOf(v.pages) + (lost1.length ? ' <span class="wr">' + many(lost1, 3) + '</span>' : '') + (v.none.length ? ' <span class="wr">' + v.none.length + ' ใบยังไม่มีออเดอร์ในระบบ ' + many(v.none, 3) + '</span>' : ' จับคู่กับออเดอร์ครบ') + (v.bad.length ? ' <span class="bad">อ่านไม่ออกหน้า ' + many(v.bad, 6) + '</span>' : ''), v.bad.length || v.none.length || lost1.length ? tag('wr', 'ดูก่อน') : tag('ok', 'ครบ'), x); }
      return f.units.map((u, i) => {
        const cars = K(u.sum).map((c) => c + ' ' + u.sum[c]), n = w(u), t = u.off ? '<span class="mu">ไม่เอาชีตนี้</span>' : [cars.length ? cars.join(' · ') + ' ออเดอร์' : '', u.jst ? 'JST ' + u.jst + ' ออเดอร์ ขึ้นใบคุมรถอย่างเดียว' : '', u.kind === 'addr' ? 'ที่อยู่ลูกค้า ' + u.addr + ' ออเดอร์' + (z.addr.hit < z.addr.n ? ' ตรงกับออเดอร์ที่มี ' + z.addr.hit : '') : '', u.oldN ? '<span class="mu">ข้ามของวันก่อน ' + u.oldN + ' ออเดอร์</span>' : ''].filter(Boolean).join(' · ') || '<span class="mu">ไม่มีออเดอร์ใหม่</span>';
        return row((i ? '' : nm) + (f.units.length > 1 ? '<small>' + esc(u.sheet) + '</small>' : ''), t, u.off || u.kind === 'addr' ? '' : n ? tag('bad', 'ต้องแก้ ' + n) : cars.length ? tag('ok', 'ครบ') : '', (u.oldN ? btn('old', 'เอาของวันก่อนด้วย', ' data-k="' + u.id + '"') : '') + (f.units.length > 1 ? btn('off', u.off ? 'เอาชีตนี้' : 'ไม่เอาชีตนี้', ' data-k="' + u.id + '"') : '') + (i ? '' : x));
      }).join('');
    }).join('');
  }

  function fixes() {
    const l = z.issues, n = todo().reduce((a, i) => a + FIXN[i.k](i), 0); if (!l.length) return '';
    return '<div class="hh" style="border-top:1px solid var(--wms-border);background:var(--wms-surface2)"><b>' + (n ? 'ต้องแก้ ' + n + ' จุด' : '<span class="ok">ครบทุกจุดแล้ว</span>') + '</b><span class="mu">โชว์เฉพาะแถวที่มีปัญหา ของชื่อเดียวกันแก้ครั้งเดียว</span><span class="sp"></span>' + (n ? btn('say', 'คัดลอกส่งให้คนทำไฟล์แก้') : '') + '</div><div class="tb"><table><thead><tr><th style="padding-left:14px;width:auto">ออเดอร์</th><th>รายการ</th><th>ขาดอะไร</th><th>เติมตรงนี้</th></tr></thead><tbody>' +
      l.slice(0, 150).map(X.row).join('') + '</tbody></table>' + (l.length > 150 ? '<p class="mu pad">โชว์ 150 แถวแรก แก้แล้วแถวถัดไปขึ้นมาเอง</p>' : '') + '</div>';
  }
  function gaps() {
    const g = z.gaps, n = g.reduce((a, x) => a + x.miss.length, 0), days = K(z.days).sort(), far = days.filter((d) => d !== A.today()), mv = z.moved;
    return (g.length ? '<div class="pad wr"><b>เลขงานขาด ' + n + ' งาน</b> ' + g.map((x) => esc(R.spell(x.k, x.miss))).join(' · ') + ' อาจมีออเดอร์ตกหล่น ' + btn('gapz', A.own ? 'คัดลอกไปทวง' : 'คัดลอกเลข') + '</div>' : '') + (far.length ? '<p class="pad wr">ไม่ใช่ของวันนี้: ' + far.map((d) => 'ส่ง ' + C.dm(d) + ' ' + z.days[d] + ' ออเดอร์').join(', ') + '</p>' : '') +
      (mv.n ? '<div class="pad wr">ไฟล์ไม่ได้ลงวันที่ ' + mv.n + ' ออเดอร์ ' + (mv.now ? 'ลงเป็นของวันนี้ ' + btn('today1', 'เป็นของพรุ่งนี้', ' data-k="0"') : 'รับไม่ทันรถวันนี้แล้ว เลยลงเป็นของพรุ่งนี้ ' + C.dm(mv.day) + ' ' + btn('today1', 'เป็นของวันนี้', ' data-k="1"')) + '</div>' : '');
  }
  function extra() {
    const w = z.warn;
    return X.fresh(z.add) + (z.free.length ? '<div class="pad"><b>ของพิเศษ ไม่มีรหัส</b> <span class="mu">ตอนแพ็กน้องกด ใส่แล้ว แทนการยิง ถ้าจริง ๆ มีรหัส กดที่ชื่อ</span><div class="row" style="margin-top:6px">' + z.free.map((x) => btn('hascode', esc(x.n) + ' ×' + x.q, ' data-k="' + esc(x.s) + '"')).join('') + '</div></div>' : '') +
      (z.same.length ? '<details class="pad"><summary><b>' + z.same.length + ' ชื่อ</b> ใช้ซ้ำหลายรหัส ไฟล์ไม่บอกไซซ์ ใส่ครั้งเดียวจำตลอด ไม่ใส่ก็ได้</summary>' + z.same.map((x, i) => '<div style="padding:8px 0"><b style="font-weight:600">' + esc(x.n) + '</b>' + x.l.map((y, j) => '<div class="row" style="margin-top:5px"><span class="c">' + esc(y.s) + '</span><span class="seg">' + ['3.5 ฟุต', '5 ฟุต', '6 ฟุต'].map((v) => '<button type="button" data-a="nm" data-i="' + i + '" data-j="' + j + '" data-v="' + v + '" aria-pressed="' + (y.v === v) + '">' + v.replace(' ฟุต', '') + '</button>').join('') + '</span><input class="inp" style="width:150px" data-nm data-i="' + i + '" data-j="' + j + '" maxlength="30" placeholder="อื่น ๆ เช่น สี" aria-label="คำต่อท้ายของ ' + esc(y.s) + '" value="' + esc(/^(3\.5|5|6) ฟุต$/.test(y.v) ? '' : y.v) + '"></div>').join('') + '</div>').join('') + '</details>' : '') +
      (w.length ? '<details class="pad"' + (w.length < 4 ? ' open' : '') + '><summary><b>เรื่องที่ควรดู ' + w.length + '</b></summary>' + w.slice(0, 60).map((x) => '<p style="margin-top:4px">' + esc(x.t) + (S.files().length > 1 ? ' <span class="mu">' + esc(x.f) + '</span>' : '') + '</p>').join('') + '</details>' : '');
  }
  function foot() {
    const s = sum || {}, l = DO.map((d) => [d, said(d[0])]).filter((x) => x[1].length), n = all(), pg = z.pdfs.reduce((a, f) => a + f.pages.length, 0), adr = !n && z.ords.length;
    if (!n && !z.ords.length && !pg && !z.labels.length) return '<div class="ft"><span class="mu">ยังไม่มีอะไรให้เอาเข้าระบบ</span><span class="sp"></span>' + btn('no', 'ไม่เอาแล้ว') + '</div>';
    const t = n ? 'เอาเข้าระบบ ' + n + ' ออเดอร์' : z.labels.length ? 'เอาเข้าระบบ ยกเลิก ' + orders(z.labels.map((x) => x.id)).length + ' ออเดอร์' : adr ? 'เอาเข้าระบบ ' + z.ords.length + ' ออเดอร์' : 'เก็บใบปะหน้า ' + pg + ' ใบ';
    return '<div class="ft"><div class="sum">' + (sum || !z.labels.length ? l.map(([d, x]) => '<button type="button" class="lk" data-a="who" data-k="' + d[0] + '"><b class="' + d[2] + '">' + x.length + '</b> ' + d[1] + '</button>').join('') + (s.same ? '<span class="mu"><b>' + s.same + '</b> เหมือนเดิม</span>' : '') : '<span class="mu">กำลังเทียบกับของในระบบ…</span>') + '</div><span class="sp"></span>' + (z.wait ? '<span class="mu">' + z.wait + ' ออเดอร์ที่ยังไม่ครบ แก้ทีหลังได้</span>' : '') + '<button type="button" class="btn big pri" data-a="load"' + (busy || (z.labels.length && !sum) ? ' disabled' : '') + '>' + t + '</button></div>';
  }
  function review() {
    if (!z) return ''; const f = S.files();
    return '<div class="pan fx"><div class="hh"><b>' + (f[0].box ? 'ไฟล์จากลิงก์' : 'เพิ่งวาง ' + f.length + ' ไฟล์') + '</b><span class="mu">อ่านแล้ว ยังไม่เข้าระบบ</span><span class="sp"></span>' + btn('no', 'ไม่เอาแล้ว') + '</div><table class="fl"><tbody>' + files() + '</tbody></table>' + gaps() + fixes() + extra() + foot() + '</div>';
  }
  function after() {
    if (!done) return ''; const s = done.s, x = (k) => (s[k] || []).length, l = [[x('re'), 'หยุดรอเลือก'], [x('pull'), 'ต้องดึงกล่องออก'], [x('late'), 'แพ็กแล้วแต่ของเปลี่ยน'], [done.w, 'ข้อมูลยังไม่ครบ']].filter((y) => y[0]);
    return '<div class="strip ' + (l.length ? 'wr' : 'ok') + '"><span><b>' + (done.n ? 'เข้าระบบแล้ว ' + done.n + ' ออเดอร์' : done.pg ? 'เก็บใบปะหน้าแล้ว ' + done.pg + ' ใบ' : 'เข้าระบบแล้ว') + '</b>' + (done.add ? ' เพิ่มสินค้าใหม่ ' + done.add : '') + (l.length ? ' ' + l.map((y) => y[1] + ' ' + y[0]).join(' · ') + ' รออยู่ที่ ติดอยู่' : '') + '</span>' + (l.length ? '<a class="btn sm" href="' + to('#need') + '">ไปที่ติดอยู่</a>' : '') + (done.at ? '<a class="btn sm pri" href="' + to('#in=' + done.at) + '">ดูออเดอร์ที่เพิ่งเข้า</a>' : '<a class="btn sm pri" href="' + to() + '">ไปหน้าออเดอร์</a>') + '</div>';
  }

  /* ══ ไฟล์ที่วางแล้ว ══ */
  function history() {
    const V = A.view().list, l = A.hist.map((h) => ({ at: h.at, by: h.by, name: h.name, n: h.n || {}, id: h.id })).concat(A.pdfs.map((p) => ({ at: p.at, by: p.by, name: p.name, pdf: p }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 40);
    if (!l.length) return ''; let last = '';
    return '<div class="pan tb hs"><div class="hh" style="padding:11px 14px;border-bottom:1px solid var(--wms-border)"><b style="font-weight:600;font-size:15px">ไฟล์ที่วางแล้ว</b></div><table><thead><tr><th style="padding-left:14px;width:auto">เวลา</th><th>ไฟล์</th><th>ในไฟล์</th><th>ใครวาง</th><th>ผล</th><th></th></tr></thead><tbody>' + l.map((h) => {
      const d = C.dayOf(h.at), g = d === last ? '' : '<tr class="g"><td colspan="6"><b>' + (d === A.today() ? 'วันนี้' : 'วันที่ ' + C.dm(d)) + '</b></td></tr>'; last = d; const at = Date.parse(h.n && h.n.in), in1 = h.pdf ? [] : V.filter((o) => Date.parse(o.in_at) === at || (o.hold && Math.abs(Date.parse(o.at0) - Date.parse(h.at)) < 2000)), bad = in1.filter((o) => o.need.length).length, none = h.pdf ? new Set((h.pdf.pages || []).filter((p) => p.c && !(A.db.code.get(p.c) || []).length).map((p) => p.c)).size : 0;
      return g + '<tr class="hrow"><td style="padding-left:14px" class="num">' + C.hm(h.at) + '</td><td><b style="font-weight:600">' + esc(h.name) + '</b></td><td>' + (h.pdf ? 'ใบปะหน้า ' + tagsOf(h.pdf.pages || []) : esc(h.n.t || '')) + '</td><td>' + esc(h.by || '') + '</td><td>' + (h.pdf ? (none ? '<span class="wr">' + none + ' ใบยังไม่มีออเดอร์</span>' : '<span class="ok">จับคู่ครบ</span>') : '<span class="ok">เข้าแล้ว</span>' + (bad ? ' <span class="bad">ติดอยู่ ' + bad + '</span>' : '')) + '</td><td class="n">' + (h.pdf ? (A.can.best || A.can.send ? btn('pdfno', 'ลบ', ' data-k="' + h.pdf.id + '"') : '') : in1.length ? '<a class="btn sm" href="' + to('#in=' + h.n.in) + '">' + (bad ? 'ไปแก้' : 'ดูออเดอร์') + '</a>' : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }

  function paint() {
    A.state(); if (A.missing()) { A.put('f-main', '<div class="strip bad" role="alert"><span>ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า</span></div>'); return; } if (!A.ready()) return;
    if (!$('f-need')) { $('f-main').innerHTML = PARTS.map((k) => '<div id="f-' + k + '"></div>').join(''); PARTS.forEach((k) => A.redo('f-' + k)); }
    A.put('f-need', cards()); A.put('f-strip', strips()); A.put('f-drop', drop()); A.put('f-done', after()); A.put('f-hist', history()); PARTS.forEach((k) => { $('f-' + k).hidden = !$('f-' + k).innerHTML; });
  }
  function draw() {
    const a = D.activeElement, was = a && a.closest && a.closest('#f-rev') ? { i: a.dataset.i, f: a.dataset.f } : null; paint(); if (!$('f-rev')) return; if (!A.put('f-rev', review())) return; $('f-rev').hidden = !z;
    if (was) { const e = Array.from($('f-rev').querySelectorAll('.tb tr.q:not(.don):not(.off) button, .tb tr.q:not(.don):not(.off) input'))[0]; if (e) e.focus({ preventScroll: true }); }
  }

  /* ══ อ่าน แก้ ถามฐาน ══ */
  function count() { z = S.files().length ? S.out() : null; if (!z) sum = null; }
  /** ถามฐาน / เอาเข้าระบบ · มีคนแก้ออเดอร์เดียวกันที่หน้าออเดอร์พอดี (P0409) = ดึงของใหม่ รวมกับไฟล์อีกรอบ แล้วส่งใหม่ให้เอง */
  async function put1(dry) { for (let i = 0; ; i++) { try { return await A.y.run((api, rev) => api.oload(load1(dry), rev)); } catch (e) { if (!e || e.code !== 'P0409' || i === 3) throw e; await A.y.pull(); A.stale(); count(); } } }
  async function again() {
    count(); const me = ++turn; if (!z || !z.labels.length) { sum = null; draw(); return; } draw();
    clearTimeout(asked); asked = setTimeout(async () => { try { const r = await put1(true); if (me === turn) { sum = r.sum; err = ''; draw(); } } catch (e) { if (me === turn) { err = A.fail(e); draw(); } } }, sum ? 350 : 0);
  }
  const base = () => S.files().filter((f) => !f.err && !f.pdf).map((f) => f.name).join(' + ').slice(0, 110);
  const load1 = (dry) => Object.assign({ id: z.box || C.uid(), name: base() || 'วางจาก Excel', labels: z.labels, names: z.names, ords: dry ? [] : z.ords, add: dry || !A.lead ? [] : z.add, n: { t: K(z.sum).filter((c) => z.sum[c].o + z.sum[c].w).map((c) => c + ' ' + (z.sum[c].o + z.sum[c].w)).concat(z.jst ? ['JST ' + z.jst] : [], z.addr.n ? ['ที่อยู่ ' + z.addr.n] : []).join(' · ').slice(0, 300) } }, dry ? { dry: true } : {});

  async function take(list) {
    if (busy) return; err = ''; done = null; if (S.files().some((f) => f.box)) S.clear();
    for (const f of list) {
      busy = f.name || 'ที่วาง'; paint();
      try {
        if (f.mx) S.add(f.name, [f.mx]);
        else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { const b = new Uint8Array(await f.arrayBuffer()); if (b.length > MAX) throw new Error(f.name + ' ใหญ่เกิน 8 MB แบ่งเป็นสองไฟล์แล้ววางใหม่'); S.pdf(f.name, await G.ScanTag.open(b.slice(), (c, car) => (A.db.code.get(c) || []).some((u) => u.car === (car || 'Best'))), b); }
        else if (!A.can.send) throw new Error('บัญชีนี้วางได้เฉพาะ PDF ใบปะหน้าของ KEX กับ Best');
        else if (/\.(xlsx|xls|xlsm|csv|tsv|txt)$/i.test(f.name)) S.add(f.name, await G.ScanFile.grids(f)); else throw new Error(f.name + ' ไม่ใช่ไฟล์ Excel หรือ PDF');
      } catch (e) { err = (e && e.message) || 'อ่านไฟล์ไม่ได้'; }
    }
    busy = ''; again();
  }
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return G.btoa(s); };
  async function load() {
    if (busy || !z) return; busy = 'เข้าระบบ'; draw(); const n = all(), w = z.wait, pg = z.pdfs.reduce((a, f) => a + f.pages.length, 0); let s = {}, at = '';
    try {
      if (z.labels.length || z.ords.length) { const r = await put1(false); s = r.sum || {}; at = s.in || ''; const fine = (f) => f.pdf || f.err; S.files().filter((f) => !fine(f)).forEach((f) => S.drop(f.id)); }
      for (const f of z.pdfs) { await A.y.run((api, rev) => api.opdf({ op: 'put', id: C.uid(), name: f.name, pages: f.pages, b: b64(f.bytes) }, rev)); S.drop(f.id); }
      const add = A.lead && z.add.length; S.clear(); if (add) await G.OrdItem.settle(A);      // ออเดอร์เก่าที่รอรหัสเดียวกันเริ่มงานได้ด้วย
      done = { n, w, pg, s, at: n ? at : '', add }; err = '';
    } catch (e) { err = A.fail(e) + (S.files().length && at ? ' ออเดอร์เข้าแล้ว เหลือใบปะหน้า กดเก็บอีกครั้ง' : ''); }
    busy = ''; sum = null; count(); draw(); if (z) again(); else G.scrollTo(0, 0);
  }

  const say = () => ['ไฟล์ ' + base() + ' มี ' + todo().length + ' จุดที่ข้อมูลไม่ครบ'].concat(todo().map((i, n) => (n + 1) + ') ' + i.so.slice(0, 8).join(', ') + (i.so.length > 8 ? ' และอีก ' + (i.so.length - 8) + ' ออเดอร์' : '') + '\n    ' + (i.name || '(ไม่มีชื่อ)') + '\n    ' + i.why + (i.nw ? ' ' + i.nw : '') + (i.raw ? ' (ในไฟล์: ' + i.raw + ')' : '')), ['ช่วยส่งข้อมูลที่ถูกกลับมา หรือแก้ในไฟล์แล้วส่งใหม่', 'ของพิเศษที่ไม่มีรหัสจริง ๆ บอกว่าไม่มีรหัสได้เลย อย่าใส่เลขแทน']).join('\n');
  const ACT = {
    pick: () => $('f-in').click(), load, no: () => { S.clear(); err = ''; again(); }, drop1: (d) => { S.drop(d.k); again(); }, off: (d) => { const u = S.files().reduce((a, f) => a || f.units.find((x) => x.id === d.k), null); S.off(d.k, !u.off); again(); }, old: (d) => { S.old(d.k, true); again(); },
    nm: (d) => { const x = z.same[d.i], y = x.l[d.j]; S.name(y.s, x.n, y.v === d.v ? '' : d.v); again(); }, hascode: (d) => { S.ask(d.k); again(); },
    say: () => A.copy(say()), gapz: () => A.copy(G.ScanFile.claim(z.gaps)), gap: () => A.copy(G.ScanFile.claim(lost())), gapok: (d, b) => A.sure(b, async () => { for (const g of lost()) if (!await A.run((api, rev) => api.ok('con:' + g.k, String(g.miss[g.miss.length - 1]).padStart(4, '0'), rev))) return; A.toast('จดแล้ว'); }),
    who: (d) => { const x = DO.find((y) => y[0] === d.k), l = said(d.k); A.dlg(x[1] + ' ' + l.length + ' ออเดอร์', '<p class="c" style="white-space:normal;line-height:2">' + l.slice(0, 400).map(esc).join(' &nbsp; ') + '</p><div class="row" style="margin-top:14px">' + btn('codes', 'คัดลอกเลข', ' data-k="' + d.k + '"') + '</div>'); }, codes: (d) => A.copy(said(d.k).join('\n')),
    askpdf: (d) => { const t = A.today(); A.copy(O.ask(A.view().list.filter((o) => o.car === d.k && o.lab.k === 'pdf' && O.on(o, t, t)))); }, askcar: (d) => A.copy('คลังยังไม่ได้รับไฟล์ ' + d.k + ' ของ' + d.n + ' ตัดรอบ ' + d.t + ' รบกวนส่งให้ด้วย'), nocar: (d, b) => A.sure(b, () => A.run((api, rev) => api.ok('cut:' + d.k + ':' + d.d, '', rev), 'จดแล้ว ไม่เตือนอีก')), today1: (d) => { S.now(d.k === '1'); again(); },
    box: async (d) => { try { S.box(await A.api.inbox(d.k)); err = ''; again(); $('f-rev').scrollIntoView({ block: 'start' }); } catch (e) { err = A.fail(e); draw(); } }, boxno: (d, b) => A.sure(b, async () => { try { await A.api.inbox(d.k, true); await A.y.pull(); A.toast('ลบแล้ว'); } catch (e) { A.toast(A.fail(e), null, true); } }),
    pdfno: (d, b) => A.sure(b, () => A.run((api, rev) => api.opdf({ op: 'drop', id: d.k }, rev), 'ลบใบปะหน้าแล้ว')), dx: () => A.shut(), undo: () => A.undo(),
    vantem: async () => { try { const X = await G.ScanFile.xlsx(), w = X.utils.book_new(), ws = X.utils.aoa_to_sheet([G.TruckDemo.HEAD]); ws['!cols'] = G.TruckDemo.HEAD.map((h) => ({ wch: /ที่อยู่|แบรนด์|แถม/.test(h) ? 40 : 14 })); X.utils.book_append_sheet(w, ws, 'รถบริษัท'); X.writeFile(w, 'รถบริษัท-เทมเพลต.xlsx'); } catch (e) { A.toast(A.fail(e), null, true); } },
    demo: async () => { const t = A.today(), { L } = await G.ScanTag.lib(), b = await G.ScanDemo.tags(A.db, L), kx = await G.ScanDemo.kex(A.db, L); take([{ name: 'tem-ตัวอย่าง.xlsx', mx: G.ScanDemo.tem(t) }, { name: 'BI-ตัวอย่าง.xlsx', mx: G.BiDemo.sheet(t) }, { name: 'รถบริษัท-ตัวอย่าง.xlsx', mx: G.TruckDemo.sheet(t) }, new File([kx], 'ใบ KEX-ตัวอย่าง.pdf', { type: 'application/pdf' }), new File([b], 'ใบปะหน้า-ตัวอย่าง.pdf', { type: 'application/pdf' })]); },
  };
  D.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-a]'); if (!b || !A || !ACT[b.dataset.a]) return; if (b.tagName === 'A') e.preventDefault(); ACT[b.dataset.a](b.dataset, b); });
  function put(e) { const d = e.dataset; if ('nm' in d) { const x = z.same[d.i]; S.name(x.l[d.j].s, x.n, e.value.trim()); again(); return; } X.put(e); }
  D.addEventListener('change', (e) => { const t = e.target; if (t.id === 'f-in') { const l = Array.from(t.files); t.value = ''; if (l.length) take(l); return; } if (t.closest && t.closest('#f-rev') && t.tagName === 'INPUT') setTimeout(() => { if (z && t.isConnected) put(t); }, 0); });
  D.addEventListener('keydown', (e) => { const t = e.target; if (e.key === 'Enter' && t.closest && t.closest('#f-rev') && t.tagName === 'INPUT') { e.preventDefault(); t.blur(); } });
  /* วางได้ทั้งหน้า */
  const over = (v) => { const e = D.querySelector('.dz'); if (e) e.classList.toggle('in', v); };
  D.addEventListener('dragover', (e) => { e.preventDefault(); over(true); }); D.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); });
  D.addEventListener('drop', (e) => { e.preventDefault(); over(false); const l = Array.from((e.dataTransfer && e.dataTransfer.files) || []); if (A && l.length) take(l); });
  D.addEventListener('paste', (e) => { const c = e.clipboardData, t = (c && c.getData('text/plain')) || ''; if (!A || !c || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (c.files.length) { e.preventDefault(); take(Array.from(c.files)); } else if (t.includes('\t')) { e.preventDefault(); if (A.can.send) take([{ name: 'วางจาก Excel', mx: R.paste(t) }]); } else if (t.trim()) A.toast('วางเป็นตารางจาก Excel หรือไฟล์ เท่านั้น จะหาเลขออเดอร์ให้วางที่หน้าออเดอร์', null, true); });

  async function boot(x) {
    A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else paint(); } }); if (!A.can.send && !A.can.best) { G.location.replace(to()); return; } S = G.OrdItem.reader(A, { runs: () => (A.y.st().acks ? { known: R.runs(cons()), seen: seenRuns() } : null) }); X = G.OrdFix.create({ A, S, list: () => z.issues, again }); Object.assign(ACT, X.act);
    $('o-load').hidden = true; $('f-main').hidden = false; $('f-go').href = to(); $('f-go').hidden = !A.own && !G.TeamGate.menus().length; await A.y.pull(); paint();
    if (!A.ready() && !A.missing()) A.put('f-main', '<div class="strip bad" role="alert"><span>ต่อฐานข้อมูลไม่ได้ เช็กเน็ตแล้วรอสักครู่ ลองให้เองเรื่อย ๆ</span></div>');
    setInterval(() => { if (!D.hidden && !z) paint(); }, 60000);
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
