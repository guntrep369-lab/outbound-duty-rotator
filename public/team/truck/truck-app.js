/**
 * @file truck-app.js — หน้าใบงานรถบริษัท: วางเทมเพลตครั้งเดียว ได้ป้ายติดของ · ใบงานคนรถ · ข้อความแจ้งงาน · ส่งต่อให้ยิงตรวจ
 *
 * ไฟล์มีชื่อ เบอร์ ที่อยู่ลูกค้า อยู่ในแท็บนี้เท่านั้น (sessionStorage ปิดแท็บแล้วหาย · คนใหม่ล็อกอินในแท็บเดิมไม่เห็นไฟล์ของคนก่อน) ไม่ส่งขึ้นฐาน
 * ที่จดลงเครื่อง (localStorage): wms:team:truck:set = ตัวเลือกพิมพ์ · wms:team:truck:done = ลายนิ้วมือของใบที่ทำแล้ว 3 วัน ไม่มีชื่อใคร
 *   ไฟล์รอบใหม่ทำให้ใบของคันไหนไม่เหมือนที่พิมพ์ / แจ้งไปแล้ว → ตารางขึ้นว่าเปลี่ยน ต้องทำใหม่
 */
(function (G) {
  'use strict';

  const D = G.document, R = G.TruckRead, P = G.TruckDocs, esc = P.esc, $ = (id) => D.getElementById(id), root = D.documentElement;
  const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
  const FILE = 'wms:team:truck:file', SET = 'wms:team:truck:set', DONE = 'wms:team:truck:done', TEAMS = ['Checker', 'Outbound', 'Transport'], KEEP = 3 * 864e5;
  const PAPER = { wide: ['150×100', '150mm 100mm', 0], tall: ['100×150', '100mm 150mm', 0], a4: ['A4', 'A4', 9] };
  let set = { paper: 'wide', bed: true, gift: true, jst: false, teams: TEAMS.slice(), sign: true }, done = {}, file = null, r = null, day = '', off = new Set(), show = '', last = null, busy = '', tm = 0, demo = false, uid = '', to = '', on = '', tab = 'line';

  /* ══ เล็ก ๆ ══ */
  const json = (s, k) => { try { return JSON.parse(s.getItem(k) || 'null'); } catch (e) { return null; } }, keep = (s, k, v) => { try { if (v === null) s.removeItem(k); else s.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const today = () => G.ScanCore.dayOf(Date.now()), hm = (t) => G.ScanCore.hm(t), put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };
  const btn = (act, t, x, c) => '<button type="button" class="btn ' + (c || 'sm') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>';
  const chip = (act, k, on1, t) => '<button type="button" class="chip' + (on1 ? ' on' : '') + '" data-act="' + act + '" data-k="' + k + '" aria-pressed="' + !!on1 + '">' + t + '</button>';
  function toast(t, bad) { const e = $('sc-toast'); e.textContent = t; e.className = 'sc-toast on' + (bad ? ' bad' : ''); clearTimeout(tm); tm = setTimeout(() => { e.className = 'sc-toast'; }, 4000); }
  function dlg(title, html) { const d = $('sc-dlg'); d.innerHTML = '<div class="sc-dh"><h2 id="sc-dt">' + title + '</h2><button type="button" class="sc-x" data-close aria-label="ปิด">✕</button></div><div class="sc-din">' + html + '</div>'; if (!d.open) d.showModal(); }
  const shut = () => { const d = $('sc-dlg'); if (d.open) d.close(); on = ''; };
  async function copy(t, ok) { try { await G.navigator.clipboard.writeText(t); toast(ok || 'คัดลอกแล้ว'); return true; } catch (e) { toast('คัดลอกไม่ได้ กดค้างที่ข้อความแล้วคัดลอกเอง', true); return false; } }

  /* ══ ทำแล้วหรือยัง ══ */
  const id = (t) => R.sig(t.key), cars = () => { const m = {}; r.trucks.forEach((t) => { m[t.key] = t; }); return m; };
  const kinds = (l) => l.filter((x) => set[x.kind]), all = () => R.labels(r.groups, { jst: set.jst }), tags = (t, l) => (l || all()).filter((x) => x.cars.includes(t.key));
  /** ป้ายจดแยกสินค้า / ของแถม และจดด้วยว่าตอนพิมพ์รวม JST ไหม: พิมพ์แต่ของแถม ตารางต้องไม่บอกว่าพิมพ์ครบ */
  const some = (kind) => (t, jst) => { const l = R.labels(r.groups, { jst }).filter((x) => x.kind === kind && x.cars.includes(t.key)); return R.sig([l, l.length ? t.stops.map((s) => s.orders.map((u) => u.so)) : 0]); };
  const WHAT = { bed: some('bed'), gift: some('gift'), doc: (t) => R.sig(t.stops), line: (t) => R.sig(R.line(t, r.day)) }, KINDS = Object.keys(WHAT), jst = (t) => t.stops.some((s) => s.orders.some((u) => u.jst));
  /** '' ยังไม่ทำ · [เวลา, ข้อมูลยังเหมือนเดิมไหม] */
  function was(t, k) { const x = ((done[r.day] || {})[id(t)] || {})[k]; return !x || (set.jst && x[2] === 0 && jst(t)) ? '' : [x[1], x[0] === WHAT[k](t, !!x[2])]; }
  function mark(list, ks, at) { const d = done[r.day] = done[r.day] || {}; list.forEach((t) => { const x = d[id(t)] = d[id(t)] || {}; ks.forEach((k) => { x[k] = [WHAT[k](t, set.jst), at, k === 'bed' || k === 'gift' ? +set.jst : 1]; }); }); keep(G.localStorage, DONE, done); }
  const fresh = (t, k) => { const w = was(t, k); return !w || !w[1]; }, stale = (t) => KINDS.some((k) => { const w = was(t, k); return w && !w[1]; });

  const seen = () => r.trucks.filter((t) => !show || (show === 'todo' ? fresh(t, 'line') : show === 'chg' ? stale(t) : t.team === show)), mine = () => seen().filter((t) => !off.has(t.key));

  /* ══ จอ ══ */
  function top() {
    if (!r) { put('t-top', busy ? '<div class="sc-strip"><span>' + busy + '</span></div>' : ''); return; }
    const s = r.sum, late = r.day < today(), n = (v, t) => '<span><b>' + v + '</b> ' + t + '</span>';
    put('t-top', '<div class="tk-top"><b>' + R.say(r.day) + '</b>' + n(s.trucks, 'คัน') + n(s.stops, 'จุด') + n(s.orders, 'ออเดอร์') + n(s.beds, 'สินค้า') + n(s.gifts, 'ของแถม') + n(s.door, 'จุดเก็บเงินหน้าบ้าน') + '<span class="sp"></span>' + (to ? btn('hand', 'ส่งออเดอร์เข้ายิงตรวจ') : '') + btn('clear', 'เอาไฟล์ออก') + '</div>' +
      (r.days.length > 1 ? '<div class="tk-bar"><span>ไฟล์มีหลายวัน</span>' + r.days.map((d) => chip('day', d, d === r.day, R.say(d).replace(/^วัน/, ''))).join('') + '</div>' : '') + (late ? '<div class="sc-strip bad"><span>ไฟล์นี้เป็นงานของวันที่ผ่านไปแล้ว เช็กว่าหยิบไฟล์ถูกไหม</span></div>' : '') +
      '<div class="tk-do"><div>' + tagCard() + '</div><div>' + docCard() + '</div><div>' + lineCard() + '</div></div>' + (last ? '<div class="sc-strip ok"><span>' + last.t + '</span>' + btn('undo', 'ยังไม่ได้พิมพ์') + '</div>' : ''));
  }
  function tagCard() {
    const L = kinds(all()), my = new Set(mine().map((t) => t.key)), n = L.filter((x) => x.cars.some((c) => my.has(c))).length, j = r.sum.jst;
    return '<h3>1 ป้ายติดของ <span>' + n + ' ใบ</span></h3><div class="chips">' + chip('paper', 'wide', set.paper === 'wide', '150×100') + chip('paper', 'tall', set.paper === 'tall', '100×150') + chip('kind', 'bed', set.bed, 'สินค้า') + chip('kind', 'gift', set.gift, 'ของแถม') + (j ? chip('kind', 'jst', set.jst, 'รวม JST ' + j + ' ออเดอร์') : '') + '</div>' + btn('gotag', busy || 'พิมพ์ป้าย ' + n + ' ใบ', n && !busy ? '' : ' disabled', 'pri');
  }
  function docCard() {
    const n = mine().length, k = set.teams.length || 1;
    return '<h3>2 ใบงานคนรถ <span>' + n + ' คัน' + (k > 1 ? ' คันละ ' + k + ' ชุด' : '') + (set.sign ? ' + ใบเซ็นรับ 1 ใบ' : '') + '</span></h3><div class="chips">' + TEAMS.map((x) => chip('team', x, set.teams.includes(x), x)).join('') + chip('kind', 'sign', set.sign, 'ใบเซ็นรับ') + '</div>' + btn('godoc', busy || 'พิมพ์ใบงาน ' + n + ' คัน', n && !busy ? '' : ' disabled', 'pri');
  }
  function lineCard() {
    const l = mine().filter((t) => fresh(t, 'line')), n = mine().length;
    return '<h3>3 แจ้งงานคนรถ <span>' + (n - l.length) + '/' + n + ' คัน</span></h3><p>กดคัดลอก แล้ววางใน LINE ทีละคัน</p>' + btn('next', l.length ? 'แจ้งคันถัดไป เหลือ ' + l.length : 'แจ้งครบแล้ว', l.length ? '' : ' disabled', 'pri');
  }
  function asks() {
    const l = r ? r.issues : []; put('t-ask', l.length ? '<h3>ต้องดูก่อน</h3>' + l.map((x) => '<div class="sc-gh ' + (x.bad ? 'bad' : 'free') + '">' + (x.l.length ? '<b>' + x.l.length + '</b>' : '') + '<div>' + esc(x.t) + (x.l.length ? '<span class="sc-code">' + x.l.slice(0, 12).map(esc).join(' &nbsp; ') + (x.l.length > 12 ? ' …' : '') + '</span>' : '') + '</div>' + (x.l.length ? btn('copy', 'คัดลอกเลข', ' data-t="' + esc(x.l.join('\n')) + '"') : '') + '</div>').join('') : '');
  }
  function list() {
    if (!r) { put('t-list', ''); return; }
    const L = all(), rows = seen(), a = (k) => r.trucks.filter((t) => t.team === k).length, chg = r.trucks.filter(stale).length, todo = r.trucks.filter((t) => fresh(t, 'line')).length;
    const st = (t, ks) => { const w = ks.map((k) => was(t, k)), y = w.filter(Boolean), no = ks.filter((k, i) => !w[i]); return !y.length ? '' : y.some((x) => !x[1]) ? '<b class="bad">เปลี่ยน พิมพ์ใหม่</b>' : no.length ? '<b>ยังขาด' + (no[0] === 'bed' ? 'ป้ายสินค้า' : 'ป้ายของแถม') + '</b>' : '<span class="ok">พิมพ์แล้ว ' + hm(Math.max.apply(null, y.map((x) => x[0]))) + '</span>'; }, c = (t, h, v, z) => '<td class="' + h + (v ? '' : ' h0') + '" data-l="' + t + '">' + (!v ? '' : z === undefined ? v : z) + '</td>';
    put('t-list', '<div class="tk-bar">' + chip('show', '', !show, 'ทุกคัน ' + r.trucks.length) + (a('own') ? chip('show', 'own', show === 'own', 'รถบริษัท ' + a('own')) : '') + (a('extra') ? chip('show', 'extra', show === 'extra', 'รถเสริม ' + a('extra')) : '') + (todo && todo < r.trucks.length ? chip('show', 'todo', show === 'todo', 'ยังไม่แจ้งงาน ' + todo) : '') + (chg ? chip('show', 'chg', show === 'chg', 'ข้อมูลเปลี่ยน ' + chg) : '') + '</div>' +
      '<table class="sc-t tk-t"><thead><tr><th><input type="checkbox" data-all aria-label="เลือกทุกคัน"' + (rows.length && mine().length === rows.length ? ' checked' : '') + '></th><th>คัน</th><th class="n">จุด</th><th class="n">สินค้า</th><th class="n">ของแถม</th><th>เวลานัด</th><th>เก็บเงิน</th><th>เครื่องรูดบัตร</th><th>ป้ายติดของ</th><th>ใบงาน</th><th>แจ้งงาน</th></tr></thead><tbody>' +
      rows.map((t) => {
        const at = t.stops.map((s) => s.at).filter(Boolean), door = R.spots(t, (s) => s.door), w = was(t, 'line'), l = tags(t, L), n = kinds(l).length, has = ['bed', 'gift'].filter((k) => l.some((x) => x.kind === k)), joint = t.stops.some((s) => s.joint.length);
        return '<tr' + (off.has(t.key) ? ' class="off"' : '') + '><td><input type="checkbox" data-c="' + esc(t.key) + '" aria-label="เลือก ' + esc(t.say) + '"' + (off.has(t.key) ? '' : ' checked') + '></td><td class="car"><button type="button" class="sc-lk" data-act="open" data-k="' + esc(t.key) + '">' + esc(t.say) + '</button><small>' + esc(t.who) + (joint ? ' <span class="sc-tag">ไปหลายคัน</span>' : '') + '</small></td>' +
          c('จุด', 'n', t.stops.length) + c('สินค้า', 'n', R.total(t.stops, 'beds')) + c('ของแถม', 'n', R.total(t.stops, 'gifts')) + c('นัด', 's', at.length, at.length ? esc(at[0]) + (at.length > 1 ? '–' + esc(at[at.length - 1]) : '') : '') + c('เก็บเงิน', 's', door.length, 'จุด ' + door.join(', ')) + c('เครื่อง', '', R.machines(t).length, R.machines(t).map((x) => esc(x.c)).join(', ')) +
          c('ป้าย', 's', l.length, (n ? n + ' ใบ ' : '') + st(t, has)) + c('ใบงาน', 's', was(t, 'doc'), st(t, ['doc'])) + '<td>' + btn('line', !w ? 'คัดลอก' : w[1] ? '<span class="ok">แจ้งแล้ว ' + hm(w[0]) + '</span>' : '<span class="bad">เปลี่ยน แจ้งใหม่</span>', ' data-k="' + esc(t.key) + '"') + '</td></tr>';
      }).join('') + '</tbody></table>');
  }
  function paint() { $('t-drop').classList.toggle('few', !!r); $('t-help').hidden = !!r; $('t-demo').hidden = !demo; $('t-again').hidden = !r; top(); asks(); list(); }

  /** กล่องของคันเดียว: ข้อความ · ใบงาน · ป้าย ดูก่อนพิมพ์ได้ */
  async function open(k, v) {
    const t = r.trucks.find((x) => x.key === k); if (!t) return; on = k; tab = v || tab; const L = kinds(tags(t)), rest = mine().filter((x) => x !== t && fresh(x, 'line')), w = was(t, 'line');
    const tabs = '<div class="chips">' + chip('tab', 'line', tab === 'line', 'ข้อความแจ้งงาน') + chip('tab', 'doc', tab === 'doc', 'ใบงานคนรถ') + chip('tab', 'tag', tab === 'tag', 'ป้าย ' + L.length + ' ใบ') + '</div>';
    if (tab === 'line') { dlg(esc(t.say + ' ' + t.who), tabs + (w && !w[1] ? '<p class="bad"><b>ข้อมูลเปลี่ยนหลังแจ้งเมื่อ ' + hm(w[0]) + ' ต้องแจ้งใหม่</b></p>' : '') + '<pre class="tk-msg" tabindex="0">' + esc(R.line(t, r.day)) + '</pre><div class="sc-row">' + btn('say', 'คัดลอก' + (rest.length ? ' แล้วไปคันถัดไป' : ''), ' data-k="' + esc(k) + '"', 'pri big') + (rest.length ? '<span class="muted">เหลืออีก ' + rest.length + ' คัน</span>' : '') + '</div>'); return; }
    if (tab === 'doc') { dlg(esc(t.say + ' ' + t.who), tabs + '<div class="tk-see"><div class="pg">' + P.job(t, { day: r.day, team: '' }) + '</div>' + (set.sign ? '<div class="pg">' + P.sign(t, { day: r.day, logo: logo() }) + '</div>' : '') + '</div><div class="sc-row">' + btn('onedoc', 'พิมพ์คันนี้', ' data-k="' + esc(k) + '"', 'pri big') + '</div>'); return; }
    try { await lib(); } catch (e) { toast(e.message, true); return; } if (on !== k || tab !== 'tag') return;
    const m = cars(); dlg(esc(t.say + ' ' + t.who), tabs + (L.length ? '<div class="tk-see ' + set.paper + '" id="t-see">' + L.map((x) => P.label(x, { day: r.day, cars: m, qr: qr() })).join('') + '</div><div class="sc-row">' + btn('onetag', 'พิมพ์คันนี้ ' + L.length + ' ใบ', ' data-k="' + esc(k) + '"', 'pri big') + '</div>' : '<p class="muted">คันนี้ไม่มีป้ายที่ต้องพิมพ์' + (set.jst ? '' : ' มีแต่ออเดอร์ JST') + '</p>')); if ($('t-see')) P.fit($('t-see'));
  }

  /* ══ ไฟล์ ══ */
  function use(f, d) { const x = R.read(f.mx, { today: today(), day: d }); if (x.err) throw new Error(x.err); file = f; r = x; day = x.day; }
  async function take(get, name) {
    if (busy) return; busy = 'กำลังอ่านไฟล์'; $('t-err').innerHTML = ''; top();
    try {
      const l = await get(), hit = l.map((mx) => ({ mx, x: R.read(mx, { today: today() }) })), ok = hit.find((h) => !h.x.err); if (!ok) throw new Error((hit[0] && hit[0].x.err) || 'อ่านไฟล์ไม่ได้');
      use({ name, mx: ok.mx }, ''); off = new Set(); show = ''; last = null; keep(G.sessionStorage, FILE, { uid, name, mx: ok.mx, hide: ok.mx.hide || [] });
    } catch (e) { $('t-err').innerHTML = '<div class="sc-strip bad"><span>' + esc(e.message || 'อ่านไฟล์ไม่ได้') + '</span></div>'; }
    busy = ''; $('t-name').textContent = file ? file.name : ''; paint();
  }
  const pick = (f) => { if (!f) return; if (!/\.(xlsx?|csv|tsv|txt)$/i.test(f.name)) { toast('ต้องเป็นไฟล์ Excel', true); return; } take(() => G.ScanFile.grids(f), f.name); };

  /* ══ พิมพ์ ══ */
  let got = null;
  function lib() { return got || (got = new Promise((ok, no) => { if (G.QRCode) { ok(); return; } const s = D.createElement('script'); s.src = QR_LIB; s.crossOrigin = 'anonymous'; s.onload = () => ok(); s.onerror = () => { got = null; no(new Error('โหลดตัวทำ QR ไม่ได้ เช็กเน็ตแล้วลองใหม่')); }; D.head.append(s); })); }
  function qr() { const m = {}; return (so) => m[so] || (m[so] = P.qr(so)); }
  /** โลโก้ที่เคยใส่ไว้ในหน้าใบนำส่งเดิมของเครื่องนี้ */
  const logo = () => { try { const v = G.localStorage.getItem('wms:transport:logo') || ''; return /^data:image\//.test(v) ? v : ''; } catch (e) { return ''; } };
  function send(html, paper) {
    const p = PAPER[paper], e = $('t-print'); $('t-page').textContent = '@media print{@page{size:' + p[1] + ';margin:' + p[2] + 'mm}}'; e.className = 'tk-print tk-fit ' + paper; e.innerHTML = html; P.fit(e); e.className = 'tk-print ' + paper; root.dataset.sheet = 'tk'; G.print();
  }
  async function printTags(ts) {
    if (busy) return; busy = 'กำลังทำป้าย'; top(); const my = new Set(ts.map((t) => t.key)), L = kinds(all()).filter((x) => x.cars.some((c) => my.has(c))), m = cars();
    try { await lib(); const h = qr(), html = L.map((x) => P.label(x, { day: r.day, cars: m, qr: h })).join(''); busy = ''; send(html, set.paper); const hit = ts.filter((t) => L.some((x) => x.cars.includes(t.key))); after(hit, ['bed', 'gift'].filter((k) => set[k]), 'ส่งไปหน้าพิมพ์ ป้าย ' + L.length + ' ใบ กระดาษ ' + PAPER[set.paper][0]); } catch (e) { busy = ''; toast(e.message || 'ทำป้ายไม่สำเร็จ', true); }
    paint();
  }
  /** ทีมละปึก: วนทีมชั้นนอก คันชั้นใน หยิบจากถาดแล้วแจกได้เลย · ใบเซ็นรับไปกับคนรถ ปึกเดียวพอ */
  function printDocs(ts) {
    const g = set.teams.length ? set.teams : [''], o = { day: r.day, logo: logo() }; send(g.map((team) => ts.map((t) => P.job(t, { day: r.day, team })).join('')).join('') + (set.sign ? ts.map((t) => P.sign(t, o)).join('') : ''), 'a4');
    after(ts, ['doc'], 'ส่งไปหน้าพิมพ์ ใบงาน ' + ts.length + ' คัน กระดาษ A4'); paint();
  }
  function after(ts, ks, t) { const d = done[r.day] || {}; last = { t, old: [] }; ts.forEach((x) => ks.forEach((k) => last.old.push([id(x), k, (d[id(x)] || {})[k]]))); mark(ts, ks, Date.now()); }
  function unprint() { delete root.dataset.sheet; $('t-page').textContent = ''; }

  async function say(t) { if (!await copy(R.line(t, r.day), 'คัดลอก ' + t.say + ' แล้ว วางใน LINE ได้เลย')) return false; mark([t], ['line'], Date.now()); paint(); return true; }
  const find = (b) => r.trucks.find((t) => t.key === b.dataset.k), save = () => { keep(G.localStorage, SET, set); paint(); };

  const ACT = {
    clear: () => { file = null; r = null; last = null; keep(G.sessionStorage, FILE, null); $('t-name').textContent = ''; $('t-print').innerHTML = ''; paint(); },
    hand: () => { if (G.ScanFile.hand(R.bare(file.mx), file.name)) G.location.href = to; else toast('ส่งต่อไม่ได้ โหลดไฟล์ที่หน้ายิงตรวจแทน', true); },
    day: (b) => { use(file, b.dataset.k); off = new Set(); last = null; paint(); }, paper: (b) => { set.paper = b.dataset.k; save(); }, kind: (b) => { const k = b.dataset.k; set[k] = !set[k]; if (!set.bed && !set.gift) set[k === 'bed' ? 'gift' : 'bed'] = true; save(); },
    team: (b) => { const k = b.dataset.k; set.teams = TEAMS.filter((x) => (x === k) !== set.teams.includes(x)); save(); }, show: (b) => { show = b.dataset.k; paint(); },
    gotag: () => printTags(mine()), godoc: () => printDocs(mine()), onetag: (b) => { const t = find(b); shut(); printTags([t]); }, onedoc: (b) => { const t = find(b); shut(); printDocs([t]); },
    undo: () => { const d = done[r.day] || {}; last.old.forEach((x) => { if (x[2]) d[x[0]][x[1]] = x[2]; else if (d[x[0]]) delete d[x[0]][x[1]]; }); keep(G.localStorage, DONE, done); last = null; paint(); },
    next: () => { const t = mine().find((x) => fresh(x, 'line')); if (t) open(t.key, 'line'); }, open: (b) => open(b.dataset.k), tab: (b) => open(on, b.dataset.k), line: (b) => say(find(b)),
    say: async (b) => { if (!await say(find(b))) return; const n = mine().find((x) => fresh(x, 'line')); if (n) open(n.key, 'line'); else { shut(); toast('แจ้งครบทุกคันแล้ว'); } },
    copy: (b) => copy(b.dataset.t), demo: () => take(async () => [G.TruckDemo.sheet(today())], 'เทมเพลต-ตัวอย่าง.xlsx'), again: () => take(async () => [G.TruckDemo.next(today())], 'เทมเพลต-ตัวอย่าง-รอบสอง.xlsx'),
  };
  D.addEventListener('click', (e) => { const t = e.target, b = t.closest && t.closest('button'); if (t.id === 'sc-dlg') { shut(); return; } if (!b) return; if ('close' in b.dataset) shut(); else if (b.dataset.act && ACT[b.dataset.act]) ACT[b.dataset.act](b); });
  $('sc-dlg').addEventListener('close', () => { on = ''; });
  $('t-list').addEventListener('change', (e) => {
    const i = e.target, k = i.dataset.c; if (k !== undefined) { if (i.checked) off.delete(k); else off.add(k); } else if ('all' in i.dataset) seen().forEach((t) => { if (i.checked) off.delete(t.key); else off.add(t.key); }); else return;
    paint(); const z = Array.from($('t-list').querySelectorAll('input')).find((x) => (k !== undefined ? x.dataset.c === k : 'all' in x.dataset)); if (z) z.focus();
  });
  $('t-in').addEventListener('change', () => { const f = $('t-in').files[0]; $('t-in').value = ''; pick(f); });
  ['dragover', 'dragleave', 'drop'].forEach((k) => $('t-main').addEventListener(k, (e) => { e.preventDefault(); $('t-drop').classList.toggle('ov', k === 'dragover'); if (k === 'drop') pick(e.dataTransfer.files[0]); }));
  D.addEventListener('paste', (e) => { const c = e.clipboardData, f = c && c.files && c.files[0], t = c && c.getData('text/plain'); if (f) pick(f); else if (t && t.includes('\t')) { e.preventDefault(); take(async () => [G.ScanRead.paste(t)], 'วางจาก Excel'); } });
  G.addEventListener('afterprint', unprint);

  G.TeamGate.ready.then(async (x) => {
    const me = await x.db.session().catch(() => null); uid = (me && me.uid) || '';
    demo = x.db.mode !== 'live'; const m = G.TeamGate.menus(), q = G.TeamGate.q();
    to = x.role === 'logis' ? (m.includes('send') ? '../scan/send.html' + q : '') : ['head', 'lead', 'staff'].includes(x.role) ? '../scan/' + q + '#file' : '';
    set = Object.assign(set, json(G.localStorage, SET) || {}); done = json(G.localStorage, DONE) || {}; Object.keys(done).forEach((d) => { if (Date.parse(d) < Date.now() - KEEP) delete done[d]; });
    const f = json(G.sessionStorage, FILE); if (f && (!uid || f.uid !== uid)) keep(G.sessionStorage, FILE, null); else if (f && f.mx) { f.mx.hide = f.hide; try { use({ name: f.name, mx: f.mx }, ''); $('t-name').textContent = f.name; } catch (e) { keep(G.sessionStorage, FILE, null); } }
    $('sc-load').hidden = true; $('t-main').hidden = false; paint();
  }).catch((e) => { $('sc-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); });
})(window);
