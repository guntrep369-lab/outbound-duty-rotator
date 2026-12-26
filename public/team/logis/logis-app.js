/**
 * @file logis-app.js — หน้างานโลจิส: ใบปะหน้า Best (#tag) · ใบปะหน้า Business Idea (#bi) · สถานะออเดอร์ (#stat)
 *
 * ข้อมูลมาจาก ScanDB.logis ทางเดียว (ฐาน: logis_data) อ่านอย่างเดียว ถามเฉพาะที่เปลี่ยนทุก 1 นาทีตอนเปิดหน้าอยู่
 *   ใบในไฟล์ที่ส่งแล้วแต่คลังยังไม่กดรับ (inbox) โชว์ด้วย ติดป้าย รอคลังรับไฟล์ — พิมพ์ใบปะหน้าได้เลย ไม่ต้องรอ
 *   ไม่มีชื่อคนในทีม ชื่อเครื่อง หรือความเร็ว ในหน้านี้และในข้อมูลที่ส่งมา
 * บัญชีโลจิสเห็นเฉพาะเมนูที่หัวหน้าติ๊ก (TeamGate.menus · tag = ใบปะหน้าทั้ง Best และ Business Idea) · คนในทีมเห็นทุกแท็บ คนที่ดูได้อย่างเดียวเห็นสถานะ
 * แท็บ Business Idea (bi-tab.js) ใช้ไฟล์ที่วางในเครื่อง ต่อเน็ตไม่ได้ก็เปิดได้
 * ในเครื่อง: IndexedDB wms-team-logis จำเลขใบที่พิมพ์แล้ว 3 วัน (scan-tagtab.js)
 */
(function (G) {
  'use strict';

  const D = G.document, C = G.ScanCore, V = G.ScanView, esc = V.esc, $ = (id) => D.getElementById(id), EVERY = 60000, PAGE = 200;
  const CARS = G.ScanRead.CARS, NAME = { tag: 'ใบปะหน้า Best', bi: 'ใบปะหน้า Business Idea', stat: 'สถานะออเดอร์' };
  const L = new Map(), P = {}, box = new Map();                                        // ใบในระบบ · ชื่อสินค้า · ไฟล์ที่คลังยังไม่รับ
  const A = { view: '', db: C.create({}), demo: false, tem: '', send: '', got: () => !!got, $, esc, now: () => Date.now() + skew, today: () => C.dayOf(A.now()) };
  let api = null, tag = null, bi = null, can = [], own = false, rev = 0, skew = 0, got = 0, busy = false, off = null, shut = false, tm = 0;
  let car = '', chip = '', q = '', day = '', more = PAGE;

  /* ══ เล็ก ๆ ══ */
  const put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };
  A.toast = function (t, bad) { const e = $('sc-toast'); e.textContent = t; e.className = 'sc-toast on' + (bad ? ' bad' : ''); clearTimeout(tm); tm = setTimeout(() => { e.className = 'sc-toast'; }, 4000); };
  A.dlg = function (title, html) { const d = $('sc-dlg'); d.innerHTML = '<div class="sc-dh"><h2 id="sc-dt">' + title + '</h2><button type="button" class="sc-x" data-close aria-label="ปิด">✕</button></div><div class="sc-din">' + html + '</div>'; if (!d.open) d.showModal(); return d; };
  A.close = function () { const d = $('sc-dlg'); if (d.open) d.close(); };
  /** ปุ่มที่ย้อนไม่ได้: กดครั้งแรกเปลี่ยนเป็นคำถาม กดซ้ำใน 4 วิ ถึงทำ */
  A.sure = function (b, f) {
    if (b.dataset.sure) { clearTimeout(b.tm); delete b.dataset.sure; f(); return; }
    const was = b.innerHTML; b.dataset.sure = '1'; b.textContent = 'กดอีกครั้งเพื่อยืนยัน'; b.tm = setTimeout(() => { delete b.dataset.sure; b.innerHTML = was; }, 4000);
  };
  A.copy = async function (t, ok) { try { await G.navigator.clipboard.writeText(t); A.toast(ok || 'คัดลอกแล้ว'); } catch (e) { A.toast('คัดลอกไม่ได้', true); } };

  /* ══ ข้อมูล ══ */
  function build() {
    const seen = new Set(L.keys()), all = Array.from(L.values());
    box.forEach((b) => b.labels.forEach((u) => { if (!seen.has(u.id)) { seen.add(u.id); all.push(Object.assign({ box: true }, u)); } }));
    const names = Object.assign({}, P); box.forEach((b) => Object.keys(b.names || {}).forEach((k) => { if (!names[k]) names[k] = { n: b.names[k] }; }));
    A.db = C.create({ labels: all.map((u) => Object.assign({ code: u.id }, u)), products: names });
  }
  async function pull() {
    if (busy || !api || shut) return; busy = true; state();
    try {
      const r = await api.logis(rev, Array.from(box.keys())), on = new Set(r.inbox.map((b) => b.id));
      if (r.full) L.clear();
      r.labels.forEach((u) => L.set(u.id, u)); r.items.forEach((i) => { P[i.s] = { n: i.n }; });
      Array.from(box.keys()).forEach((k) => { if (!on.has(k)) box.delete(k); }); r.inbox.forEach((b) => { if (b.labels) box.set(b.id, b); });
      rev = r.rev; skew = Date.parse(r.now) - Date.now(); got = Date.now(); off = null; build();
    } catch (e) { shut = e.code === '42501'; off = shut ? 'หัวหน้าทีม Outbound ปิดเมนูนี้แล้ว' : e.message || 'ต่อเน็ตไม่ได้'; }
    busy = false; paint();
  }

  /* ══ สถานะออเดอร์ ══ */
  /** สถานะที่โลจิสเห็น → [หมวด, สี, คำ] */
  function see(u) {
    if (u.st === 'cancel') return ['off', u.re ? 'warn' : 'bad', u.pull ? 'ยกเลิก คลังกำลังดึงกล่องออก' : u.re ? 'ออเดอร์ซ้ำ รอคลังเช็ก' : 'ยกเลิก'];
    if (u.st === 'post') return ['post', 'warn', u.to_day ? 'เลื่อนไป ' + C.dm(u.to_day) : 'เลื่อน ยังไม่มีวัน'];
    if (u.box) return ['box', 'warn', 'รอคลังรับไฟล์'];
    if (u.st === 'done') return ['done', 'ok', 'แพ็กแล้ว'];
    if (u.st === 'hold') return ['hold', 'bad', u.why || 'พักไว้ก่อน'];
    return ['wait', '', 'ยังไม่แพ็ก'];
  }
  const CHIPS = { hold: 'ติดปัญหา', wait: 'ยังไม่แพ็ก', box: 'รอคลังรับไฟล์', done: 'แพ็กแล้ว', post: 'เลื่อน', off: 'ยกเลิก' }, RANK = Object.keys(CHIPS);
  /** ใบนี้เป็นของวันไหนบ้าง: แพ็กแล้ว = วันที่แพ็ก · ค้างจากวันก่อน = วันนี้ · เลื่อน = เห็นทั้งวันเดิมและวันใหม่ */
  function days(u) {
    const t = A.today(); if (u.st === 'done') return [C.dayOf(u.at)]; if (u.st === 'cancel') return [u.day]; if (u.st === 'post') return [u.day, u.to_day].filter(Boolean);
    return [u.day && u.day > t ? u.day : t];
  }
  const mine = (u) => !car || u.car === car;
  /** วางหลายเลข = หาตรงตัวทุกเลข · พิมพ์บางส่วน = หาที่มีคำนั้น */
  function found() {
    const w = q.split(/[\s,]+/).map(C.up).filter(Boolean), miss = []; if (!w.length) return { rows: [], miss };
    if (w.length === 1) return { rows: A.db.L.filter((u) => C.up(u.code).includes(w[0]) || C.up(u.so).includes(w[0])), miss };
    const hit = new Set(); w.forEach((c) => { const l = A.db.code.get(c); if (l) l.forEach((u) => hit.add(u)); else miss.push(c); }); return { rows: Array.from(hit), miss };
  }
  const sort = (l) => l.map((u) => [RANK.indexOf(see(u)[0]), u]).sort((a, b) => a[0] - b[0] || (a[1].st === 'done' ? C.ms(b[1].at) - C.ms(a[1].at) : a[1].id < b[1].id ? -1 : 1)).map((x) => x[1]);
  function rows() { if (q) { const f = found(); return { rows: sort(f.rows), miss: f.miss }; } return { rows: sort(A.db.L.filter((u) => mine(u) && days(u).includes(day) && (!chip || see(u)[0] === chip))), miss: [] }; }
  const when = (t) => (t ? (C.dayOf(t) === A.today() ? '' : C.dm(C.dayOf(t)) + ' ') + C.hm(t) : '');
  function stat() {
    const t = A.today(), all = new Set([t]); A.db.L.forEach((u) => days(u).forEach((d) => { if (d) all.add(d); })); if (!all.has(day)) day = t;
    put('o-day', Array.from(all).sort().reverse().map((d) => '<option value="' + d + '">' + (d === t ? 'วันนี้ ' : '') + C.dm(d) + '</option>').join('')); $('o-day').value = day;
    const on = A.db.L.filter((u) => days(u).includes(day)), num = (l, k) => l.filter((u) => see(u)[0] === k).length, has = CARS.filter((c) => on.some((u) => u.car === c)); if (car && !has.includes(car)) car = '';
    const line = (c, l) => { const n = {}; RANK.forEach((k) => { n[k] = num(l, k); }); const must = n.done + n.wait + n.hold + n.box, z = (v, k, w) => '<td class="n' + (w ? ' w' : '') + (v && k ? ' ' + k : '') + '">' + (v || '') + '</td>';
      return '<tr' + (c === car && !q ? ' class="on"' : '') + '><td>' + '<button type="button" class="sc-lk" data-act="ocar" data-k="' + esc(c) + '" aria-pressed="' + (c === car && !q) + '">' + (c || 'ทุกขนส่ง') + '</button></td><td class="n"><b>' + must + '</b></td>' + z(n.done, 'ok') + z(must - n.done, '') + z(n.hold, 'bad') + z(n.box, 'warn', 1) + z(n.post, '', 1) + z(n.off, '', 1) + '</tr>'; };
    put('o-sum', !on.length ? '' : '<table class="sc-t sc-o"><thead><tr><th>ขนส่ง</th><th class="n">ต้องส่ง</th><th class="n">แพ็กแล้ว</th><th class="n">เหลือ</th><th class="n">ติดปัญหา</th><th class="n w">รอรับไฟล์</th><th class="n w">เลื่อน</th><th class="n w">ยกเลิก</th></tr></thead><tbody>' + (has.length > 1 ? line('', on) : '') + has.map((c) => line(c, on.filter((u) => u.car === c))).join('') + '</tbody></table>');
    const pool = on.filter(mine), btn = (k, s, n) => '<button type="button" class="chip' + (k === chip && !q ? ' on' : '') + '" data-act="ochip" data-k="' + k + '" aria-pressed="' + (k === chip && !q) + '">' + s + ' <b>' + n + '</b></button>';
    put('o-chips', btn('', 'ทั้งหมด', pool.length) + RANK.map((k) => { const n = num(pool, k); return n || k === chip ? btn(k, CHIPS[k], n) : ''; }).join(''));
    const r = rows(), hit = r.rows.slice(0, more);
    put('o-miss', r.miss.length ? '<div class="sc-strip bad"><span>ไม่มีในระบบ ' + r.miss.length + ' เลข<small class="sc-code">' + r.miss.slice(0, 20).map(esc).join(' &nbsp; ') + (r.miss.length > 20 ? ' …' : '') + '</small></span></div>' : '');
    put('o-rows', hit.map((u) => { const s = see(u); return '<tr><td><span class="sc-code">' + esc(u.code === u.id ? C.say(u.id) : u.code) + '</span><small>' + esc([u.car, u.lab ? 'กล่อง ' + u.lab : '', u.so !== u.code ? u.so : ''].filter(Boolean).join(' · ')) + '</small></td><td class="w">' + esc(u.car) + '</td><td class="so sc-code">' + esc(u.so) + '</td><td class="w num">' + esc(u.lab) + '</td><td><span class="sc-tag ' + s[1] + '">' + esc(s[2]) + '</span>' + (u.at ? '<small>' + when(u.at) + '</small>' : '') + '</td><td class="w num">' + when(u.at) + '</td></tr>'; }).join('') ||
      '<tr><td colspan="6" class="muted">' + (q ? 'ไม่พบเลขนี้ ลองพิมพ์แค่ท้าย ๆ' : !A.db.L.length ? 'ยังไม่มีออเดอร์ในระบบ' : 'ไม่มีในกลุ่มนี้') + '</td></tr>');
    $('o-n').textContent = q && r.rows.length ? 'เจอ ' + r.rows.length + ' ใบ' : ''; $('o-more').hidden = r.rows.length <= more; $('o-more').textContent = 'ดูอีก ' + (r.rows.length - more) + ' ใบ';
  }

  /* ══ จอ ══ */
  function state() {
    if (shut) { $('l-state').textContent = ''; $('l-state').className = 'sc-state'; D.querySelector('[data-act=pull]').hidden = true; return; }
    const e = $('l-state'), old = got && Date.now() - got > 3 * EVERY; e.className = 'sc-state ' + (busy && !got ? '' : off ? 'bad' : old ? 'warn' : 'ok');
    e.textContent = !got ? (off ? 'ต่อไม่ได้' : 'กำลังโหลด') : (off ? 'ต่อไม่ได้ ข้อมูลเมื่อ ' : 'ข้อมูลเมื่อ ') + C.hm(got + skew);
  }
  function paint() {
    state(); $('sc-load').hidden = !!got || !!off || A.view === 'bi'; put('l-off', off ? '<div class="sc-strip bad"><span>' + esc(off) + (shut ? '' : '<small>' + (got ? 'ที่เห็นอยู่คือข้อมูลล่าสุดที่ได้มา' : 'กดอัปเดตเพื่อลองใหม่') + '</small>') + '</span></div>' : '');
    ['tag', 'bi', 'stat'].forEach((v) => { $('v-' + v).hidden = v !== A.view || shut || (!got && v !== 'bi'); }); if (A.view === 'bi' && !shut) bi.paint(); if (!got || shut || A.view === 'bi') return;
    if (A.view === 'stat') stat(); else tag.paint();
  }
  function go(v) {
    if (!can.includes(v)) v = can[0]; const h = '#' + v; if (G.location.hash !== h) G.history.replaceState(null, '', G.location.pathname + G.location.search + h);
    A.view = v; A.close(); G.TeamGate.at(v === 'bi' ? 'tag' : v); D.querySelector('.mod-title h2').textContent = own ? 'งานโลจิส' : NAME[v]; D.title = NAME[v] + ' — Outbound Team';
    D.querySelectorAll('#tabs [data-page]').forEach((b) => { const on = b.dataset.page === v; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    paint();
  }

  const table = () => [['Tracking', 'ขนส่ง', 'ออเดอร์', 'กล่อง', 'สถานะ', 'แพ็กเมื่อ']].concat(rows().rows.map((u) => [u.code, u.car, u.so, u.lab, see(u)[2], u.at ? C.dm(C.dayOf(u.at)) + ' ' + C.hm(u.at) : ''])).map((r) => r.join('\t')).join('\n');
  const clear = () => { q = ''; $('o-q').value = ''; more = PAGE; };
  const ACT = {
    pull: () => pull(), ocar: (b) => { clear(); car = b.dataset.k; stat(); }, ochip: (b) => { clear(); chip = b.dataset.k; stat(); }, omore: () => { more += PAGE; stat(); }, ocopy: () => A.copy(table(), 'คัดลอกแล้ว วางใน Excel ได้เลย'),
  };
  D.addEventListener('click', (e) => {
    const t = e.target, b = t.closest && t.closest('button'); if (t.id === 'sc-dlg') { A.close(); return; } if (!b) return; const d = b.dataset;
    if ('close' in d) A.close(); else if (d.page && b.closest('#tabs')) go(d.page); else if (d.act && ACT[d.act]) ACT[d.act](b); else if (d.act && tag && !tag.act(d.act, b)) bi.act(d.act, b);
  });
  $('o-find').addEventListener('submit', (e) => e.preventDefault());
  $('o-q').addEventListener('input', () => { q = $('o-q').value.trim(); more = PAGE; stat(); });
  /* วางทั้งคอลัมน์จาก Excel: ช่องบรรทัดเดียวทิ้งการขึ้นบรรทัด เลขจะติดกัน */
  $('o-q').addEventListener('paste', (e) => { const x = e.clipboardData && e.clipboardData.getData('text/plain'); if (!x || !/[\r\n\t]/.test(x.trim())) return; e.preventDefault(); $('o-q').value = q = x.trim().split(/[\s,]+/).slice(0, 300).join(' '); more = PAGE; stat(); });
  $('o-day').addEventListener('change', () => { clear(); chip = ''; day = $('o-day').value; stat(); });

  async function boot(x) {
    own = x.role !== 'logis'; A.demo = x.db.mode !== 'live';
    can = own ? (x.role === 'viewer' ? ['stat'] : ['tag', 'bi', 'stat']) : ['tag', 'bi', 'stat'].filter((m) => G.TeamGate.menus().includes(m === 'bi' ? 'tag' : m));
    A.tem = own ? '../scan/' + G.TeamGate.q() + '#file' : G.TeamGate.menus().includes('send') ? '../scan/send.html' + G.TeamGate.q() : '';
    A.send = own ? '../scan/' + G.TeamGate.q() + '#file' : A.tem;
    $('tabs').hidden = can.length < 2; D.querySelectorAll('#tabs [data-page]').forEach((b) => { b.hidden = !can.includes(b.dataset.page); }); D.querySelectorAll('#tabs [data-to]').forEach((a) => { a.hidden = !own; a.href = '../scan/' + G.TeamGate.q() + a.dataset.to; });
    const me = await x.db.session().catch(() => null); A.uid = (me && me.uid) || '';
    A.box = await G.ScanBox.open('wms-team-logis' + (A.demo ? '-demo' : ''));
    tag = G.ScanTagTab.create(A); bi = G.BiTab.create(A); api = G.ScanDB.open(x.db, undefined, A.demo ? { seed: () => G.ScanDemo.seed() } : {}); day = A.today();
    go(G.location.hash.slice(1)); G.addEventListener('hashchange', () => go(G.location.hash.slice(1)));
    const live = () => { if (!D.hidden && Date.now() - got > 15000) pull(); };
    D.addEventListener('visibilitychange', live); G.addEventListener('focus', live); G.addEventListener('online', () => pull()); setInterval(() => { if (!D.hidden) pull(); }, EVERY);
    await pull();
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('sc-load').hidden = false; $('sc-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
