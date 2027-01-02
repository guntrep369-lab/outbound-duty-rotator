/**
 * @file dash-app.js — หน้าภาพรวมงานส่งของ: ต่อข้อมูล วาดหน้า จอผนัง · ดูอย่างเดียว ไม่บันทึกอะไรขึ้นระบบ
 *
 * ข้อมูลสด: ออเดอร์กับการยิงแพ็ก จาก OrdBase (ชุดเดียวกับหน้าออเดอร์ รับของใหม่เอง) · วันละครั้ง: สมุดกะกับตารางกะ จาก TeamSync · ส่งมอบด่วน จาก PickupDB · ของผิดที่จับได้ จาก TeamScan
 * จอผนังเปิดด้วยปุ่ม หรือลิงก์ลงท้าย #wall · กันจอดับ และโหลดหน้าใหม่เองตอนขึ้นวันใหม่ จะได้รุ่นล่าสุดโดยไม่ต้องมีคนไปกด
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, K = G.DashCore, D = G.document, gate = G.TeamGate, RK = 'wms:team:roster', $ = (id) => D.getElementById(id), esc = G.OrdBase.esc, ic = G.DashYard.ic, nf = K.nf, hm = K.hm, dur = K.dur;
  const S = { y: false, tab: false, wall: false }, KIND = ['รถรับแล้ว', 'แพ็กแล้วรอรถ', 'ยังไม่แพ็ก'], bold = (t) => t.replace(/([\d,]+ )?ออเดอร์/g, '<span class="y-nb">$&</span>').replace(/(เลยเวลารถ|อาจไม่ทันรถ) \d\d:\d\d/, '<span class="y-nb">$&</span>');
  let A, db, m, roster = null, demo = null, picks = null, hits = {}, scan = null, yard, wyard, lock = null, born = '', tick = '';

  const read = () => { try { const o = JSON.parse(G.localStorage.getItem(RK) || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  const book = () => { if (!A.demo) return roster || {}; const k = A.today(); if (!demo || demo.k !== k || demo.r !== roster) demo = { k, r: roster, o: G.DashDemo.fill(roster, k, A.now()) }; return demo.o; };
  const day = () => (S.y ? K.plus(A.today(), -1) : A.today()), q = () => gate.q(), url = (p, h) => '../' + p + '/' + q() + (h || ''), staff = () => A.can.act;
  /** ปุ่มและแถวพาไปหน้าที่แก้เรื่องนั้นได้ · คนที่เข้าหน้านั้นไม่ได้ = ไม่มีปุ่ม */
  function to(k, v) {
    switch (k) {
      case 'files': return A.can.send ? url('files') : ''; case 'left': return url('orders', '#left' + (v ? '=' + encodeURIComponent(v) : '')); case 'need': return url('orders', '#need'); case 'day': return url('orders', '#day=' + day()); case 'car': return url('orders', '#car=' + encodeURIComponent(v));
      case 'cut': return A.head ? url('setup', '#ship') : ''; case 'err': return url('shiftlog', '#err'); case 'shift': return url('shiftlog', '#day'); case 'roster': return url('roster'); case 'pickup': return url('pickup'); case 'daily': return url('daily') + (q() ? '&' : '?') + 'day=' + day(); default: return '';
    }
  }
  const link = (k, v, t, c) => { const h = to(k, v); return h ? '<a class="btn ' + (c || '') + '" href="' + esc(h) + '">' + t + '</a>' : ''; };
  /** วาดเฉพาะที่เปลี่ยน ลิงก์ที่โฟกัสอยู่ไม่หลุด */
  function put(id, h) { const e = $(id), f = D.activeElement, i = f && f !== e && e.contains(f) ? Array.from(e.querySelectorAll('a,button')).indexOf(f) : -1; if (!A.put(id, h) || i < 0) return; const n = e.querySelectorAll('a,button')[i]; if (n) n.focus({ preventScroll: true }); }

  /* ══ ส่วนต่าง ๆ ของหน้า ══ */
  function warns() {
    const s = A.y.st(), w = [], add = (i, t, b) => w.push('<div class="y-warn" role="status">' + ic(i) + '<span>' + t + '</span>' + (b || '') + '</div>');
    if (s.net === 'auth') add('alert', esc(s.msg || 'บัญชีนี้ดูข้อมูลไม่ได้')); else if (s.net !== 'on') add('off', 'เน็ตหลุด ตัวเลขทั้งหน้าเป็นของ ' + C.hm(A.at) + ' เน็ตกลับมาแล้วจะต่อเอง', '<button type="button" class="btn" data-a="pull">ลองอีกครั้ง</button>');
    if (S.y) return w.join(''); const ib = s.inbox || [];
    if (ib.length) add('up', 'โลจิสส่งไฟล์มาแล้ว ' + nf(ib.reduce((a, b) => a + (+b.n || 0), 0)) + ' ใบ ยังไม่ได้รับเข้าระบบ', link('files', '', 'ไปรับไฟล์'));
    if (m.n && s.acks) C.noFile(A.db, O.CARS, (s.conf || {}).cuts, A.now(), s.acks, ib.length, (s.conf || {}).trucks).forEach((x) => add('up', 'ยังไม่มีไฟล์ ' + esc(x.car) + (x.eve ? ' ของพรุ่งนี้' : ' ของวันนี้') + (x.cut ? ' ตัดรอบ ' + x.cut : ''), link('files', '', 'วางไฟล์')));
    m.lanes.filter((l) => l.cut === null && l.left).forEach((l) => add('clock', esc(l.car) + ' ยังไม่ตั้งเวลารถ เลยบอกไม่ได้ว่าทันไหม', link('cut', '', 'ตั้งเวลา'))); return w.join('');
  }
  const caught = () => { const h = hits[day()]; return h === undefined ? null : h; };
  function numbers() {
    const top = Math.max(m.pace, m.need, 1) * 1.12, em = (t, hot) => '<em' + (hot ? ' class="y-hot"' : '') + '>' + t + '</em>', c = caught(), who = ['คลัง', 'โลจิส'].filter((w) => m.k[w]).map((w) => w + ' ' + nf(m.k[w])).join('  ');
    const n = (h, a, b, e) => (h ? '<a class="y-num" href="' + esc(h) + '">' : '<button type="button" class="y-num" data-a="pace">') + '<span>' + a + '</span><b>' + b + '</b>' + e + (h ? '</a>' : '</button>');
    return n(S.y ? to('day') : to('left'), S.y ? 'ยังค้าง' : 'เหลือแพ็ก', nf(m.left), em(m.n ? 'จาก ' + nf(m.n) + ' ออเดอร์' : 'ยังไม่มีออเดอร์')) +
      n('', 'ความเร็วทีม', m.y || !m.pace || !m.left ? '–' : nf(m.pace) + '<small>ใบต่อชม.</small>', m.pace && m.need ? '<div class="y-meter' + (m.low ? ' y-low' : '') + '"><i style="width:' + (m.pace / top * 100).toFixed(0) + '%"></i><u style="left:' + (m.need / top * 100).toFixed(0) + '%"></u></div>' + em('ต้องได้ ' + nf(m.need), m.low) : em(m.need ? 'ต้องได้ ' + nf(m.need) : m.y ? 'ดูเฉพาะวันนี้' : m.left ? 'ยังไม่มีเวลารถให้เทียบ' : 'ไม่มีงานค้าง')) +
      n(S.y ? to('day') : to('need'), 'ติดอยู่', nf(m.nStuck), em(m.nStuck ? who || 'รอแก้' : 'ไม่มีเรื่องรอแก้', m.nStuck > 0)) + n(to('err'), 'เจอของผิดก่อนส่ง', c === null ? '–' : nf(c), em('กล่อง ' + (m.y ? 'เมื่อวาน' : 'วันนี้')));
  }
  function table() {
    return '<table class="y-tb"><thead><tr><th>ขนส่ง</th><th>เวลารถ</th><th>ทั้งหมด</th><th>แพ็กแล้ว</th><th>เหลือ</th><th>ติดอยู่</th><th>' + (m.y ? 'เสร็จ' : 'คาดว่าเสร็จ') + '</th><th>ผล</th></tr></thead><tbody>' + m.lanes.map((l) => { const v = K.verdict(l, m); return '<tr><td>' + esc(l.car) + '</td><td>' + (l.cut === null ? 'ไม่ได้ตั้ง' : hm(l.cut)) + '</td><td>' + nf(l.n) + '</td><td>' + nf(l.ok) + '</td><td>' + nf(l.left) + '</td><td>' + nf(l.held) + '</td><td>' + (l.left ? (l.fin ? hm(l.fin) : '–') : l.n && l.last >= 0 ? '<span class="y-wd">เสร็จ </span>' + hm(l.last) : '–') + '</td><td' + (v.c === 'hot' ? ' class="y-hot"' : '') + '>' + v.t + (v.s && l.st !== 'done' ? ' <span class="y-wd">' + v.s + '</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  const row = (h, a, b, c) => '<li><' + (h ? 'a href="' + esc(h) + '"' : 'div class="y-row"') + '><span>' + a + '</span><em>' + b + '</em><b>' + c + '</b></' + (h ? 'a' : 'div') + '></li>';
  function stuckHtml() {
    if (!m.stuck.length) return '<div class="y-pn-h"><h3>ติดอยู่</h3></div><div class="y-none"><b>ไม่มีออเดอร์ติด</b>' + (S.y ? 'เมื่อวานไม่มีเรื่องที่ต้องแก้' : m.n ? 'ทุกใบแพ็กต่อได้เลย' : 'ยังไม่มีออเดอร์เข้ามา') + '</div>'; const L = m.stuck.slice(0, 6), more = m.stuck.slice(6).reduce((a, g) => a + g.n, 0), h = S.y ? to('day') : to('need');
    return '<div class="y-pn-h"><h3>ติดอยู่ ' + nf(m.nStuck) + ' ออเดอร์</h3><span class="y-stamp">แพ็กต่อไม่ได้จนกว่าจะแก้</span></div><ul class="y-rows">' + L.map((g) => row(h, esc(g.t), esc(g.w || 'คลัง') + 'ต้องแก้' + (g.cars.length ? ' อยู่ใน ' + g.cars.map(esc).join(', ') : ''), nf(g.n))).join('') + (more ? row(h, 'เรื่องอื่น ๆ', 'ดูทั้งหมดในหน้าออเดอร์', nf(more)) : '') + '</ul>';
  }
  function moreHtml(x) {
    const r = [], p = x.ppl, k = x.pick, a = x.acc, f = x.fin;
    if (!S.y) { const t = A.today(), d = C.nextDay(t); A.cars().filter((c) => c.eve).forEach((c) => { const v = O.tile(A.view().list.filter((o) => O.on(o, d, t)), c.car); if (v.all) r.push(row(url('orders', '#day=' + d), esc(c.car) + 'พรุ่งนี้เช้า', 'รถออก ' + esc(c.t) + ' แพ็กแล้ว ' + nf(v.done) + ' จาก ' + nf(v.all), v.left ? '<small>เหลือ</small> ' + nf(v.left) : 'ครบ')); }); }
    if (p) r.push(row(to('roster'), 'คนตามตารางกะ', (p.hol ? esc(p.hol) + ' ' : '') + p.s.map((s) => esc(s[0]) + ' ' + nf(s[1])).join(' ') + (p.os ? ' (เป็น OS ' + nf(p.os) + ')' : '') + ' เป็นแผน ไม่ใช่คนที่มาจริง', nf(p.n) + ' <small>คน</small>'));
    if (k) r.push(row(to('pickup'), 'ส่งมอบด่วน', k.wait ? 'รอรูป ' + nf(k.wait) + ' คัน' : k.n ? 'รูปครบทุกคัน' : 'ยังไม่มีรถมารับ', nf(k.n) + ' <small>คัน</small>'));
    if (a) r.push(row(to('err'), a.ym === day().slice(0, 7) ? 'ส่งถูกเดือนนี้' : 'ส่งถูกเดือนที่แล้ว', 'ส่งผิด ' + nf(a.bad) + ' จาก ' + nf(a.orders) + ' ออเดอร์' + (a.part ? ' ยังกรอกไม่ครบทุกกะ' : ''), a.pct.toFixed(2) + '<small>%</small>'));
    r.push(row(to('shift'), S.y ? 'เลิกงาน' : 'เลิกงานเมื่อวาน', !f ? 'ยังไม่มีใครปิดกะ' : f.open.length ? 'ยังไม่ปิด ' + f.open.map(esc).join(' ') : 'จากสมุดกะ ปิดกะครบทุกกะ', f ? esc(f.t) : '–'));
    return '<div class="y-pn-h"><h3>เรื่องอื่นของ' + (S.y ? 'เมื่อวาน' : 'วันนี้') + '</h3></div><ul class="y-rows">' + r.join('') + '</ul>';
  }
  function allHtml(x) {
    const j = x.jst, sum = (a) => a[0] + a[1] + a[2], L = j ? j.rows : [], mx = Math.max(1, sum(x.own), ...L.map((r) => sum(r.slice(1)))), mine = x.total - (j ? j.n : 0), cx = x.own[3] + L.reduce((a, r) => a + r[4], 0), old = j && !S.y && A.now() - j.t > 72e5;
    const bar = (n, a, c) => '<div class="y-cr' + (c ? ' y-own' : '') + '" title="' + esc(n) + ' ' + KIND.map((k, i) => k + ' ' + nf(a[i])).join(' ') + '"><span>' + esc(n) + '</span><div class="y-st">' + [0, 1, 2].map((i) => (a[i] ? '<i class="y-s' + (i + 1) + '" style="width:' + (a[i] / mx * 100).toFixed(1) + '%"></i>' : '')).join('') + '</div><b>' + nf(sum(a)) + '</b></div>';
    return '<div class="y-pn-h"><h3>ทั้งวันรวม JST</h3><span class="y-stamp y-r' + (old ? ' y-hot' : '') + '">' + (j ? 'JST จากไฟล์ ' + (C.dayOf(j.t) === A.today() ? '' : C.dm(C.dayOf(j.t)) + ' ') + C.hm(j.t) + ' ไม่ใช่ข้อมูลสด' : 'JST ยังไม่มีไฟล์') + '</span></div><div class="y-day"><div class="y-day-t">' + nf(x.total) + '<small>ออเดอร์' + (j ? ' ของเรา ' + nf(mine) + ' และ JST ' + nf(j.n) : ' นับเฉพาะของเรา') + (cx ? ' <span class="y-nb">(ยกเลิก ' + nf(cx) + ')</span>' : '') + '</small></div><div class="y-lg">' + KIND.map((k, i) => '<span><i class="y-s' + (i + 1) + '"></i>' + k + '</span>').join('') + (cx ? '<span>แถบไม่รวมใบยกเลิก</span>' : '') + '</div>' + bar('ของเรา', x.own, true) +
      (j ? L.map((r) => bar(r[0], r.slice(1))).join('') : '<div class="y-none" style="padding:6px 0 4px"><b>ยังไม่มียอด JST ของ' + (S.y ? 'เมื่อวาน' : 'วันนี้') + '</b>วางไฟล์ ERP ในหน้าสรุปรายวันแล้วแอปจะนับให้<br>' + (staff() ? link('daily', '', 'วางไฟล์ ERP') : '') + '</div>') + '</div>';
  }
  function histHtml(x) {
    const T = '<div class="y-pn-h"><h3>14 วันที่ผ่านมา</h3><span class="y-stamp">ออเดอร์ทั้งวันรวม JST</span></div>', L = x.hist, has = L.filter((h) => h.n !== null); if (!has.length) return T + '<div class="y-none"><b>ยังไม่มียอดย้อนหลัง</b>ยอดของแต่ละวันมาจากสมุดกะ</div>';
    const mx = Math.max(...has.map((h) => h.n)) * 1.06, av = Math.round(has.reduce((a, h) => a + h.n, 0) / has.length), ask = L.some((h) => h.n !== null && h.miss === null), dd = (h) => +h.d.slice(8);
    return T + '<div class="y-hs"><div class="y-hs-g"><span class="y-lb y-lb0"></span>' + L.map((h) => '<div class="y-hs-c" data-tip="' + C.dm(h.d) + (h.n === null ? ' ไม่มียอด' : ' ' + nf(h.n) + ' ออเดอร์') + '">' + (h.n === null ? '' : '<i style="height:' + (h.n / mx * 100).toFixed(1) + '%"></i>') + '</div>').join('') + '<span class="y-lb y-lb0">วันที่</span>' + L.map((h) => '<span>' + dd(h) + '</span>').join('') +
      '<span class="y-lb">ส่งไม่ทัน</span>' + L.map((h) => '<span' + (h.miss ? ' class="y-ms"' : '') + '>' + (h.miss !== null ? nf(h.miss) : h.n === null ? '' : '?') + '</span>').join('') + '</div><div class="y-hs-av" style="top:' + (2 + 112 - av / mx * 112).toFixed(0) + 'px"><span>เฉลี่ย ' + nf(av) + '</span></div><div class="y-tip" aria-hidden="true"></div></div>' + (ask ? '<div class="y-none" style="padding-top:0;font-size:12.5px">? คือยังไม่มีใครตอบตอนปิดกะ</div>' : '');
  }

  /* ══ วาดทั้งหน้า ══ */
  function draw(o) {
    if (!A || !yard) return; A.state(); if (A.missing() || !A.ready()) { $('o-load').hidden = false; $('y-app').hidden = $('y-wall').hidden = true; $('o-load').innerHTML = A.missing() ? 'ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า' : 'โหลดข้อมูลไม่ได้ เช็กเน็ตก่อน <button type="button" class="btn sm" data-a="pull">ลองอีกครั้ง</button>'; return; }
    const s = A.y.st(), skew = A.now() - Date.now(); $('o-load').hidden = true; $('y-app').hidden = S.wall; $('y-wall').hidden = !S.wall; tick = C.hm(A.now()); fetchHits();
    m = K.look({ list: A.view().list, db: A.db, cars: A.cars(), acks: s.acks, now: A.now(), at: A.at + skew, off: s.net !== 'on', today: A.today(), day: day() }); const w = K.talk(m);
    if (S.wall) {
      $('y-wall').classList.toggle('y-old', m.off); const b = (a, v, u, hot) => '<div' + (hot ? ' class="y-hot"' : '') + '><span>' + a + '</span><b>' + v + '<small>' + u + '</small></b></div>', c = caught();
      put('y-wck', C.hm(A.now())); put('y-wsay', '<div class="y-w-t"><h2>' + bold(esc(w.h)) + '</h2><p>' + esc(w.p || '') + '</p></div>');
      const foot = () => put('y-wbot', b('เหลือแพ็ก', nf(m.left), 'จาก ' + nf(m.n)) + b('ความเร็วทีม', (m.left && m.pace) || '–', m.need ? 'ต้องได้ ' + nf(m.need) + ' ใบต่อชม.' : 'ใบต่อชม.', m.low) + b('ติดอยู่', nf(m.nStuck), 'ออเดอร์', m.nStuck) + b('เจอของผิดก่อนส่ง', c === null ? '–' : nf(c), 'กล่อง') +
        '<span class="y-live' + (s.net === 'on' ? '' : ' y-bad') + '">' + (wyard.k > 1 ? '<em>1 กล่อง = ' + wyard.k + ' ออเดอร์</em>' : '') + '<i></i>' + (s.net === 'on' ? 'ข้อมูลถึง ' : s.net === 'auth' ? 'ต้องล็อกอินใหม่ ข้อมูลถึง ' : 'เน็ตหลุด ข้อมูลถึง ') + C.hm(A.at) + '</span>'); foot(); wyard.draw(m, o); foot(); return;
    }
    $('y-app').classList.toggle('y-old', m.off); put('y-warn', warns()); put('y-h', '<h2>' + bold(esc(w.h)) + '</h2>'); const g = w.b ? w.b[1].split(':') : []; put('y-p', (w.p ? '<p>' + esc(w.p) + '</p>' : '') + (w.b ? link(g[0], g[1], w.b[0], 'pri') : ''));
    put('y-nums', numbers()); put('y-t', 'ลานแพ็ก' + (S.y ? 'เมื่อวาน' : 'วันนี้')); put('y-tabb', S.tab ? 'ดูเป็นภาพ' : 'ดูเป็นตาราง'); $('y-dock').hidden = S.tab; $('y-tbl').hidden = !S.tab; if (S.tab) put('y-tbl', table()); else yard.draw(m, o);
    const lg = (c, t) => '<span><i class="y-bx y-' + c + '"></i>' + t + '</span>'; put('y-lg', S.tab ? '' : lg('p', 'แพ็กแล้ว') + (m.y ? '' : lg('h', 'คาดว่าจะแพ็ก')) + (m.held && !m.y ? lg('k', 'ติดอยู่') : '') + lg('l', m.y ? 'ยังค้าง' : 'ไม่ทันรถ') + '<span>1 กล่อง = ' + yard.k + ' ออเดอร์</span>');
    const x = K.side({ day: day(), today: A.today(), now: A.now(), log: book().shiftLog, roster: book(), list: A.view().list, picks }); put('y-stuck', stuckHtml()); put('y-more', moreHtml(x)); put('y-all', allHtml(x)); put('y-hist', histHtml(x));
    D.querySelectorAll('.y-seg [data-a=day]').forEach((b) => b.setAttribute('aria-pressed', String(!!b.dataset.k === S.y)));
  }
  /** ของผิดที่จอยิงตรวจจับได้ (จำไว้ 1 นาทีในตัว) · อ่านไม่ได้ = ขึ้น – ไม่ใช่ 0 */
  function fetchHits() {
    if (!scan) return; const t = A.today(), y = K.plus(t, -1); scan.day(y, t).then((r) => { const n = {}; [y, t].forEach((d) => { const h = G.TeamScan.hits(r, d); n[d] = h ? h.n : 0; }); if (n[y] !== hits[y] || n[t] !== hits[t]) { hits = n; draw(); } }, () => {});
  }
  const loadPicks = async () => { try { picks = await G.PickupDB.open(db).list(null, 200); } catch (e) { /* ใช้ของเดิม */ } };

  /* ══ หน้าต่างรายละเอียด ══ */
  const dt = (a, s, b, hot) => '<dt>' + a + (s ? '<small>' + s + '</small>' : '') + '</dt><dd' + (hot ? ' class="y-hot"' : '') + '>' + b + '</dd>';
  function laneDlg(car) {
    const l = m.lanes.find((x) => x.car === car); if (!l) return; const v = K.verdict(l, m), said = { risk: () => 'เร็วเท่านี้จะเสร็จราว ' + hm(l.fin) + ' ช้ากว่ารถ ' + dur(l.fin - l.cut) + ' ทั้งทีมต้องได้ ' + nf(l.nd) + ' ใบต่อชั่วโมงถึงจะทันคันนี้', ok: () => 'เร็วเท่านี้จะเสร็จราว ' + hm(l.fin) + ' ก่อนรถ ' + dur(l.cut - l.fin), done: () => (l.last >= 0 ? 'แพ็กครบ ' + hm(l.last) : 'แพ็กครบตั้งแต่ก่อนวันนี้') };
    A.dlg(esc(car) + (l.cut === null ? '' : ' รถ ' + hm(l.cut)), '<p>' + (said[l.st] ? said[l.st]() : v.t + (v.s ? ' ' + v.s : '')) + '</p>' + (l.n ? '<dl>' + dt('แพ็กแล้ว', '', nf(l.ok)) + dt('พร้อมแพ็ก', 'แพ็กต่อได้เลย', nf(l.left - l.held)) + dt('ติดอยู่', 'ต้องมีคนแก้ก่อน', nf(l.held), l.held) + (l.old ? dt('ค้างจากวันก่อน', 'รวมอยู่ในที่เหลือแล้ว', nf(l.old), true) : '') + l.vans.map((x) => dt(esc(x.t), '', nf(x.ok) + ' จาก ' + nf(x.n))).join('') + '</dl>' : '') + '<div class="y-dlg-f">' + (S.y ? link('day', '', 'เปิดหน้าออเดอร์', 'pri') : link(l.left ? 'left' : 'car', car, 'เปิดหน้าออเดอร์', 'pri')) + '</div>');
  }
  function paceDlg() {
    A.dlg('จะทันรถไหม', '<p>' + (m.y ? 'ความเร็วดูได้เฉพาะวันนี้' : m.pace ? 'ชั่วโมงที่ผ่านมาแพ็กได้ ' + nf(m.pace) + ' ใบ' + (m.need ? ' ต้องได้ ' + nf(m.need) + ' ต่อชั่วโมงถึงจะทันทุกคัน' : '') : 'ยังไม่มีความเร็วของตอนนี้ แพ็กได้ 5 ใบในหนึ่งชั่วโมงแล้วจะเริ่มคาดให้') + '</p><dl>' + m.lanes.filter((l) => l.n).map((l) => { const v = K.verdict(l, m); return dt(esc(l.car) + (l.cut === null ? '' : ' ' + hm(l.cut)), 'เหลือ ' + nf(l.left), v.t + (v.s ? '<br><small style="font-weight:400">' + v.s + '</small>' : ''), v.c === 'hot'); }).join('') + '</dl><div class="y-dlg-f">' + link(S.y ? 'day' : 'left', '', 'เปิดหน้าออเดอร์', 'pri') + '</div>');
  }

  /* ══ จอผนัง ══ */
  async function awake() { if (!S.wall || lock || D.hidden || !G.navigator.wakeLock) return; try { lock = await G.navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!S.wall) { lock.release(); } } catch (e) { lock = null; } }
  function wall(on) {
    if (on === S.wall) return; S.wall = on; if (on) { S.y = false; A.shut(); wyard.reset(); } else { yard.reset(); if (lock) lock.release(); if (D.fullscreenElement) D.exitFullscreen().catch(() => {}); }
    D.documentElement.style.overflow = on ? 'hidden' : ''; draw(); awake(); $(on ? 'y-wall' : 'y-wallb').focus({ preventScroll: true });
  }
  const route = () => wall(G.location.hash === '#wall');
  const act = {
    day: (d) => { const y = !!d.k; if (y === S.y) return; S.y = y; yard.reset(); draw(); }, tab: () => { S.tab = !S.tab; yard.reset(); draw({ still: true }); }, lane: (d) => { if (!S.wall) laneDlg(d.k); }, pace: paceDlg, dx: () => A.shut(), undo: () => A.undo(), pull: () => A.y.pull(),
    wall: () => { G.location.hash = 'wall'; const e = $('y-wall'); wall(true); if (e.requestFullscreen) e.requestFullscreen().catch(() => {}); }, unwall: () => { G.history.replaceState(null, '', G.location.pathname + G.location.search); wall(false); },
    fs: () => { const e = $('y-wall'); if (D.fullscreenElement) D.exitFullscreen(); else if (e.requestFullscreen) e.requestFullscreen().catch(() => {}); },
  };
  function wire() {
    $('y-main').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && act[b.dataset.a]) act[b.dataset.a](b.dataset, b); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.wall && !D.fullscreenElement) act.unwall(); }); G.addEventListener('hashchange', route);
    /* จอผนัง: ปุ่มกับลูกศรเมาส์โผล่ตอนขยับเมาส์ แล้วซ่อนเอง */
    let h = 0; const show = () => { $('y-wall').classList.add('y-show'); G.clearTimeout(h); h = G.setTimeout(() => $('y-wall').classList.remove('y-show'), 3000); }; ['pointermove', 'pointerdown'].forEach((k) => $('y-wall').addEventListener(k, show));
    let w = 0; if (G.ResizeObserver) { const r = new G.ResizeObserver(() => { G.cancelAnimationFrame(w); w = G.requestAnimationFrame(() => draw({ still: true })); }); r.observe($('y-dock')); r.observe($('y-wdock')); }
    const H = $('y-hist'), tip = () => H.querySelector('.y-tip'); H.addEventListener('pointermove', (e) => { const c = e.target.closest('.y-hs-c'), t = tip(); if (!t) return; if (!c) return void t.classList.remove('y-on'); t.textContent = c.dataset.tip; const P = t.parentNode.getBoundingClientRect(), R = c.getBoundingClientRect(); t.classList.add('y-on'); t.style.transform = 'translate(' + Math.max(4, Math.min(P.width - t.offsetWidth - 6, R.left - P.left + R.width / 2 - t.offsetWidth / 2)).toFixed(0) + 'px,-26px)'; }); H.addEventListener('pointerleave', () => { const t = tip(); if (t) t.classList.remove('y-on'); });
  }
  /** นาฬิกาเดิน: นาทีเปลี่ยนค่อยวาดใหม่ · จอผนังขึ้นวันใหม่ = โหลดหน้าใหม่ (เฉพาะตอนต่อเน็ตได้) */
  function beat() { if (D.hidden || C.hm(A.now()) === tick) return; if (S.wall && A.today() !== born && A.y.st().net === 'on') { born = A.today(); G.location.reload(); return; } draw(); }

  async function boot(x) {
    if (x.role === 'logis') { G.location.replace('../orders/' + gate.q()); return; } db = x.db;
    A = await G.OrdBase.open(x, { change: () => draw() }); roster = read(); born = A.today(); scan = G.TeamScan.open(db);
    const sync = G.TeamSync.create({ ready: gate.ready, project: () => (gate.demo() ? 'demo' : (G.TEAM_CONFIG && G.TEAM_CONFIG.url) || ''), key: G.TeamSync.STATE, me: () => gate.name(), get: () => read() || {}, ask: () => false, canApply: () => true,
      store: { getItem: (k) => { try { return G.localStorage.getItem(k); } catch (e) { return null; } }, setItem: (k, v) => { try { G.localStorage.setItem(k, v); } catch (e) { /* เต็ม */ } } },
      put: (d) => { const o = Object.assign(JSON.parse(JSON.stringify(d || {})), { savedAt: Date.now() }); try { G.localStorage.setItem(RK, JSON.stringify(o)); } catch (e) { /* เต็ม */ } roster = o; draw(); return {}; }, status: () => {} });
    sync.start(); G.addEventListener('storage', (e) => { if (e.key === RK) { roster = read(); draw(); } }); await Promise.all([A.y.pull(), loadPicks()]);
    yard = new G.DashYard($('y-dock'), O.CARS); wyard = new G.DashYard($('y-wdock'), O.CARS); wire(); S.wall = G.location.hash === '#wall'; if (S.wall) D.documentElement.style.overflow = 'hidden'; $('y-app').hidden = $('y-wall').hidden = false; draw(); awake();
    D.addEventListener('visibilitychange', () => { if (D.hidden) return; sync.poll(); awake(); loadPicks().then(() => draw()); }); G.setInterval(beat, 5000); G.setInterval(() => { if (!D.hidden) loadPicks().then(() => draw()); }, 3e5);
  }
  gate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
