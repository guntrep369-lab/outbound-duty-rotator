/**
 * @file daily-app.js — หน้าสรุปรายวัน: วางไฟล์ ERP → เห็นยอดรวม → ตรวจอีเมล → ส่ง
 *
 * ยอดของระบบเรามาจากหน้าออเดอร์ (OrdBase) กับส่งมอบด่วน (PickupDB) · เก็บลงสมุดกะผ่าน TeamSync (DailyCore.save) · หน้าตาอีเมลอยู่ใน daily-mail.js
 * 3 วันล่าสุดใช้ยอดสดของระบบเรา เก่ากว่านั้นใช้ยอดที่จำไว้ตอนบันทึก (หน้าออเดอร์เก็บของเสร็จไว้ไม่กี่วัน)
 */
(function (G) {
  'use strict';

  const D = G.document, $ = (id) => D.getElementById(id), C = G.ScanCore, K = G.DailyCore, M = G.DailyMail, gate = G.TeamGate, RK = 'wms:team:roster', CFG = 'daily/cfg', KEEP = 2;
  const n0 = M.n0, S = { day: '', lang: '', dev: 'pc', note: null, info: null, rev: false, busy: '' };
  let A = null, db = null, sync = null, roster = null, cfg = {}, cfgRev = 0, picks = [], logo = '', off = '', cut = '';
  const esc = (t) => G.OrdBase.esc(t), btn = (a, t, x, c) => G.OrdBase.btn(a, t, x, c), read = () => { try { return JSON.parse(G.localStorage.getItem(RK) || 'null'); } catch (e) { return null; } };
  const log = () => (roster && roster.shiftLog) || {}, dm = (d) => M.dt(d, 'th', { day: 'numeric', month: 'short' }), can = () => A.can.act, th = (id) => (id === K.PICK ? 'ลูกค้ามารับที่คลัง' : id);
  const SEND = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/></svg>';

  /* ══ ยอดของวันที่เลือก ══ */
  const entry = () => K.of(log(), S.day), old = () => S.day < K.shift(A.today(), -KEEP);
  function own(e) {
    if (old() && e && e.own) return { car: e.own, pick: e.pick || 0 };
    return K.own(A.view().list, picks.filter((r) => C.dayOf(Date.parse(r.at)) === S.day), S.day, e && e.erp && e.erp.both);
  }
  const ready = () => { const u = cfg.url && (A.demo || K.isUrl(cfg.url)); return !!u && (cfg.to || []).length > 0; };
  const note = (e) => (S.note === null ? (e && e.note) || '' : S.note);
  function letter(e, o) { const h = K.hist(log(), S.day); return K.mail(Object.assign({}, e, { note: note(e) }), o, log(), S.day, { now: A.now(), rev: S.rev, hist: A.demo && h.length < 3 ? G.DailyDemo.hist(S.day) : h }); }

  /* ══ ซ้าย ══ */
  function drop(e) {
    if (!can()) return ''; const hot = !(e && e.erp);
    return '<button type="button" class="dz' + (hot ? ' hot' : '') + '" data-a="pick">' + A.ic('up') + '<span><b>' + (S.busy || (hot ? 'วางไฟล์ ERP ของวันนี้' : 'วางไฟล์ใหม่ทับ')) + '</b><small>' + (hot ? 'ลากมาวาง หรือกดเลือกไฟล์ .xlsx' : 'วางไฟล์เดิมซ้ำ ยอดไม่เพิ่ม') + '</small></span></button>' +
      (A.demo && hot ? '<p style="margin-top:8px">' + btn('demo', 'ลองไฟล์ตัวอย่าง') + '</p>' : '');
  }
  function table(e, o) {
    const none = (e && e.none) || [], got = (e && e.got) || [], x = e && e.erp;
    const row = (l) => {
      const w = l.v[2] ? '<small class="wr">ยังไม่แพ็ก ' + n0(l.v[2]) + '</small>' : l.id === K.PICK ? '<small>จากหน้าส่งมอบด่วน</small>' : l.v[3] ? '<small>ยกเลิก ' + n0(l.v[3]) + '</small>' : '', k = ' data-k="' + esc(l.id) + '" aria-pressed="', is = none.includes(l.id), g = got.includes(l.id);
      const act = l.id === K.PICK ? (l.n ? '<span class="t ok">รับไปแล้ว</span>' : '<span class="t">ไม่มี</span>') : !l.n ? (can() ? btn('none', 'วันนี้ไม่มี', k + is + '"') : '<span class="t">' + (is ? 'ไม่มี' : 'ยังไม่มีไฟล์') + '</span>') : !l.v[1] && !g ? '<span class="t wr">กำลังแพ็ก</span>' : can() ? btn('got', 'รถรับแล้ว', k + g + '"') : '<span class="t' + (g ? ' ok">รถรับแล้ว' : ' wr">รอรถ') + '</span>';
      return '<tr><td>' + th(l.id) + w + '</td><td class="n">' + (l.n || is ? n0(l.n) : '') + '</td><td class="do">' + act + '</td></tr>';
    };
    const s = x ? Object.keys(x.car).reduce((a, k) => a.map((v, i) => v + x.car[k][i]), [0, 0, 0, 0]) : null;
    return '<table class="src"><tbody><tr><td><b>ERP (JST)</b>' + (s ? '<small' + (s[2] ? ' class="wr">ยังไม่แพ็ก ' + n0(s[2]) : '>ไฟล์เมื่อ ' + M.tm(x.t, S.day, 'th')) + '</small>' : '<small>ร้านออนไลน์ทั้งหมด</small>') + '</td><td class="n">' + (x ? n0(x.n) : '') + '</td><td class="do">' + (x ? '<span class="t ok">ได้แล้ว</span>' : '<span class="t wr">รอไฟล์</span>') + '</td></tr>' + K.lines(e, o).map(row).join('') + '</tbody></table>';
  }
  function sums(e, o) {
    const n = K.total(e, o), t = K.typed(log(), S.day), x = e && e.erp;
    const say = !x ? (t ? '<span class="t cu">กรอกเองไว้ ' + n0(t.orders) + '</span>' : '<span class="t wr">ยังไม่ครบ</span>') : t && t.orders === n ? '<span class="t ok">ลงสมุดกะแล้ว</span>' : can() ? btn('up', 'ลงสมุดกะ') : '';
    return '<div class="pan"><div class="tot"><div><small>ออเดอร์ทั้งหมด</small><strong>' + n0(n) + '</strong>' + (x && t && t.orders !== n ? '<small>ในสมุดกะเป็น ' + n0(t.orders) + '</small>' : '') + '</div>' + say + '</div>' + table(e, o) + '</div>';
  }
  function says() {
    const i = S.info, m = (c, t, r) => '<div class="msg ' + c + '"' + (c === 'bad' ? ' role="alert"' : '') + '><b>' + t + '</b>' + (r || []).filter(Boolean).map((x) => '<span>' + x + '</span>').join('') + '</div>'; if (!i) return cut || off ? m('bad', cut || off) : '';
    if (i.err) return m('bad', i.err, [i.more]);
    return m('ok', 'อ่านได้ ' + n0(i.rows) + ' แถว เป็น ' + n0(i.n) + ' ออเดอร์', [i.dup ? 'แถวที่ซ้ำ ' + n0(i.dup) + ' แถว (ยกเลิกแล้วออกใหม่) นับครั้งเดียว' : '', i.both.length ? n0(i.both.length) + ' ออเดอร์มีในระบบเราด้วย นับครั้งเดียว' : '']) +
      (i.moved ? m('wr', 'ไฟล์นี้เป็นงานของวันที่ ' + dm(i.day) + ' เลยลงเป็นของวันนั้นให้', [btn('stay', 'ไม่ใช่ เป็นของ ' + dm(i.moved))]) : '') +
      (i.wide ? m('wr', 'ในไฟล์มีออเดอร์ตั้งแต่ ' + dm(i.from), ['ถ้าเลือกวันกว้างไปตอน export ยอดจะเกิน']) : '') + (i.less ? m('wr', 'ไฟล์ก่อนหน้ามี ' + n0(i.less) + ' ออเดอร์ มากกว่าไฟล์นี้', ['เช็กว่าเลือกไฟล์ถูกไหม']) : '');
  }
  function acts(e) {
    if (!(e && e.erp) || !can()) return ''; const l = (e.sent || [])[(e.sent || []).length - 1], ok = ready();
    if (l && !S.rev) return '<div class="msg ok"><b>' + (l.how === 'hand' ? 'ส่งเองแล้ว ' : 'ส่งแล้ว ') + M.tm(l.at, S.day, 'th') + ' น. ' + esc(l.by) + '</b><span>ตัวเลขเปลี่ยน วางไฟล์ใหม่แล้วส่งฉบับแก้ไขได้</span></div>' + btn('rev', 'ทำฉบับแก้ไข', '', 'big');
    return (ok ? btn('send', SEND + (S.rev ? 'ส่งฉบับแก้ไข' : 'ตรวจแล้ว ส่งอีเมล'), '', 'pri big') : '') + btn('copy', A.ic('copy') + 'คัดลอกไปวางใน Gmail', '', ok ? 'nm' : 'pri big') + (S.rev ? btn('norev', 'ไม่แก้แล้ว', '', 'nm') : '') + (!ok && A.head ? '<p class="mu">ตั้งครั้งเดียว ต่อไปน้องกดส่งจากแอปได้เลย <button type="button" class="lk" data-a="cfg"><b>ตั้งค่าอีเมล</b></button></p>' : '');
  }
  function memo(e) {
    if (!(e && e.erp)) return ''; const to = (cfg.to || []).concat(cfg.cc || []);
    return '<div class="pan nt"><label class="f">หมายเหตุในอีเมล (ไม่ใส่ก็ได้)<textarea class="inp" id="d-memo" rows="2" maxlength="600"' + (can() ? '' : ' readonly') + ' placeholder="เช่น Flash เข้ารับรอบสองประมาณ 18:00">' + esc(note(e)) + '</textarea></label>' + (to.length ? '<div class="to">ส่งถึง ' + to.map((x) => '<span>' + esc(x) + '</span>').join('') + '</div>' : '') + '</div>';
  }

  /* ══ ขวา: อีเมลฉบับจริง ══ */
  const seg = (k, l, v, c) => '<div class="seg ' + (c || '') + '" role="group" aria-label="' + (k === 'lang' ? 'ภาษา' : 'ขนาดจอ') + '">' + l.map((x) => '<button type="button" data-a="' + k + '" data-k="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + x[1] + '</button>').join('') + '</div>';
  let shown = '';
  function mail(e, o) {
    const has = !!(e && e.erp), ph = S.dev === 'ph'; A.put('d-bar', has ? seg('lang', [['en', 'English'], ['th', 'ไทย']], S.lang) + '<span class="sp"></span>' + seg('dev', [['pc', 'จอคอม'], ['ph', 'จอมือถือ']], S.dev, 'dev') : '');
    $('d-box').className = 'box' + (ph ? ' ph' : ''); $('d-fr').hidden = !has; $('d-wait').hidden = has; if (!has) { $('d-subj').textContent = 'อีเมลจะขึ้นตรงนี้'; $('d-pre').textContent = ''; $('d-wait').textContent = can() ? 'วางไฟล์แล้วอีเมลจะขึ้นมาให้ตรวจทันที' : 'วันนี้ยังไม่มีใครวางไฟล์'; return; }
    const d = letter(e, o); $('d-subj').textContent = M.subject(d, S.lang); $('d-pre').textContent = M.preheader(d, S.lang);
    const h = M.page(d, S.lang, { logo, pad: ph || G.innerWidth <= 860 ? 0 : 24 }); if (h !== shown) { shown = h; $('d-fr').srcdoc = h; } else size();
  }
  function size() { const f = $('d-fr'), b = f.contentDocument && f.contentDocument.body; if (b && b.firstElementChild) { f.style.height = 'auto'; f.style.height = Math.ceil(b.getBoundingClientRect().height) + 'px'; } }

  function draw() {
    if (!A || !S.day) return; A.state(); const e = entry(), o = own(e), has = !!(e && e.erp), typing = D.activeElement && D.activeElement.id === 'd-memo';
    if ($('d-day').value !== S.day) $('d-day').value = S.day; $('d-day').max = A.today();
    A.put('d-hot', has ? '' : drop(e)); A.put('d-sum', sums(e, o)); A.put('d-msg', says()); A.put('d-drop', has ? drop(e) : ''); if (!typing) A.put('d-note', memo(e)); A.put('d-acts', acts(e)); mail(e, o);
  }

  /* ══ บันทึกลงสมุดกะ ══ */
  function keep(f) {
    if (cut) { A.toast(cut, null, true); return false; }
    if (!A.demo && (!sync || !sync.state().synced)) { A.toast('ยังซิงก์สมุดกะไม่เสร็จ รอสักครู่แล้วลองใหม่', null, true); return false; }
    const d = read() || {}, was = JSON.stringify(d.shiftLog || {}); d.shiftLog = d.shiftLog || {}; f(d.shiftLog); d.savedAt = Date.now();
    try { G.localStorage.setItem(RK, JSON.stringify(d)); } catch (e) { A.toast('พื้นที่ในเบราว์เซอร์เต็ม บันทึกไม่ได้', null, true); return false; }
    roster = d; sync.changed(); draw(); return JSON.parse(was);
  }
  const ctx = (day) => ({ date: day, shift: G.WmsShifts.order((roster || {}).shiftDefs, day)[0], who: A.name, emp: gate.emp(), now: A.now() });
  /** แก้รายการของวัน + ลงยอดรวม → {back()} | false */
  function put(patch) {
    const day = S.day, was = keep((L) => { const e = K.of(L, day), v = typeof patch === 'function' ? patch(e || {}) : patch; K.save(L, ctx(day), v, own(Object.assign({}, e, v))); }); if (!was) return false;
    return { back: () => keep((L) => { [K.id(day), 'orders-' + day].forEach((k) => { if (was[k]) L[k] = was[k]; else delete L[k]; }); }) };
  }
  const flip = (k, id) => put((e) => { const l = e[k] || []; return { [k]: l.includes(id) ? l.filter((x) => x !== id) : l.concat(id) }; });

  /* ══ วางไฟล์ ══ */
  async function take(files) {
    const l = Array.from(files || []); if (!l.length || !can() || S.busy) return; S.info = null; S.busy = 'กำลังอ่านไฟล์…'; draw();
    try {
      if (l.some((f) => !/\.xlsx$/i.test(f.name))) throw new Error('วางได้เฉพาะไฟล์ .xlsx ที่ export จาก ERP');
      const g = []; for (const f of l) g.push(await G.DailyRead.grid(f)); accept(g, Math.max.apply(null, l.map((f) => f.lastModified || 0)));
    } catch (e) { S.info = { err: 'อ่านไฟล์ไม่ได้', more: esc((e && e.message) || '') }; }
    S.busy = ''; draw();
  }
  let last = null;
  /** t = เวลาของไฟล์: ใช้เวลาที่ export ถ้าไม่เกินวันเดียว ไม่งั้นใช้เวลาตอนนี้ */
  function accept(grids, t, stay) {
    const V = A.view().list, known = new Set(); V.forEach((o) => { if (o.st !== 'erp' && !o.ghost) known.add(o.so); }); picks.forEach((r) => (r.orders || []).forEach((x) => known.add(String(x).trim().toUpperCase()))); known.delete('');
    const r = G.DailyRead.count(grids, { known }), now = A.now();
    if (r.not) { S.info = { err: 'ไฟล์นี้ไม่ใช่ไฟล์ออเดอร์จาก ERP', more: 'ไฟล์ของ KEX Best Business Idea รถบริษัท วางที่ <a href="../files/' + gate.q() + '">หน้าวางไฟล์</a>' }; return; }
    if (r.miss) { S.info = { err: 'ไฟล์นี้ขาดคอลัมน์ ' + r.miss.map(esc).join(', '), more: 'เปิดคอลัมน์นี้ใน ERP แล้ว export ใหม่' }; return; }
    if (!r.n) { S.info = { err: 'ไฟล์นี้ไม่มีออเดอร์' }; return; }
    if (r.day > A.today()) { S.info = { err: 'วันที่ในไฟล์เลยวันนี้ไป', more: 'วันที่สร้างล่าสุดในไฟล์คือ ' + dm(r.day) }; return; }
    const from = S.day, day = stay || r.day || from; S.day = day; S.note = null; S.rev = false; const e = entry(), was = e && e.erp;
    const erp = { rows: r.rows, n: r.n, dup: r.dup, day: r.day, from: r.from, car: r.car, ch: r.ch, pcs: r.pcs, both: r.both, t: t > now - 864e5 && t <= now ? t : now, by: A.name }, u = put({ erp });
    if (!u) { S.info = { err: 'ยังบันทึกไม่ได้', more: 'รอให้หน้านี้โหลดเสร็จแล้ววางใหม่' }; return; }
    last = { grids, t, back: u.back }; S.info = Object.assign({}, r, { moved: day !== from && !stay ? from : '', wide: r.from && r.from < K.shift(r.day, -2), less: was && was.n * 0.9 > r.n ? was.n : 0 });
    A.toast('ลงสมุดกะแล้ว ' + n0(entry().n) + ' ออเดอร์', () => { u.back(); S.day = from; S.info = null; draw(); });
  }

  /* ══ ส่ง ══ */
  const dl = (l) => '<dl>' + l.map((x) => '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>').join('') + '</dl>';
  const to = () => (cfg.to || []).concat(cfg.cc || []).map(esc).join(', ');
  /** ไฟล์ยังไม่ครบ ถามก่อนว่าไม่มีจริงหรือยังไม่มา → ทำต่อ */
  function gaps(next, go) {
    const e = entry(), m = K.wait(e, own(e)); if (!m.length) return next();
    A.dlg('ยังไม่มีออเดอร์ของ ' + m.map((l) => th(l.id)).join(', '), '<p>ถ้าวันนี้ไม่มีงานจริง อีเมลจะไม่พูดถึง ถ้าไฟล์ยังไม่มา อีเมลจะบอกว่ายังไม่รวม</p><div class="end"><a class="btn" href="../files/' + gate.q() + '">ไปวางไฟล์</a>' + btn(go, 'ไฟล์ยังไม่มา ' + (go === 'send2' ? 'ส่งก่อน' : 'ทำต่อ'), '', 'nm') + btn('nogap', 'วันนี้ไม่มีจริง', ' data-go="' + go + '"', 'pri') + '</div>');
  }
  function ask() {
    const e = entry(), o = own(e), d = letter(e, o);
    A.dlg(S.rev ? 'ส่งฉบับแก้ไข' : 'ส่งอีเมลฉบับนี้', dl([['ถึง', to()], ['หัวข้อ', esc(M.subject(d, S.lang))], ['ออเดอร์', n0(K.total(e, o)) + ' ใบ']]) + '<p class="er" id="d-er" role="alert"></p><div class="end">' + btn('dx', 'ยังไม่ส่ง', '', 'nm') + btn('yes', SEND + 'ส่งเลย', '', 'pri') + '</div>');
  }
  const sentBy = (how, n, at) => put((e) => ({ note: note(e), sent: (e.sent || []).concat({ at: at || A.now(), by: A.name, n: n || 0, how }) }));
  async function send(b) {
    const e = entry(), o = own(e), d = letter(e, o), id = S.day + ':' + ((e.sent || []).length + 1); b.disabled = true; b.textContent = 'กำลังส่ง…'; $('d-er').textContent = '';
    try {
      const r = await G.DailySend.call(cfg.url, { op: 'send', token: await db.token(), id, date: S.day, subject: M.subject(d, S.lang), html: M.page(d, S.lang, { logo: 'cid:logo' }), text: M.text(d, S.lang), logo: await G.DailySend.b64(logo) }, { demo: A.demo });
      sentBy('mail', r.to, r.at); S.rev = false; S.note = null; A.shut(); draw(); A.toast(A.demo ? 'โหมดซ้อม ไม่ได้ส่งอีเมลจริง' : r.dup ? 'ฉบับนี้มีคนส่งไปแล้ว ไม่ได้ส่งซ้ำ' : 'ส่งแล้ว ถึง ' + n0(r.to) + ' คน');
    } catch (x) { if ($('d-er')) $('d-er').textContent = (x && x.message) || 'ส่งไม่สำเร็จ'; b.disabled = false; b.innerHTML = SEND + 'ส่งอีกครั้ง'; }
  }
  const gmail = (d) => 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent((cfg.to || []).join(',')) + ((cfg.cc || []).length ? '&cc=' + encodeURIComponent(cfg.cc.join(',')) : '') + '&su=' + encodeURIComponent(M.subject(d, S.lang));
  async function copy() {
    const e = entry(), d = letter(e, own(e)), h = M.html(d, S.lang, { logo, pad: 0 }); let ok = false;
    try { await G.navigator.clipboard.write([new G.ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([M.text(d, S.lang)], { type: 'text/plain' }) })]); ok = true; } catch (x) { ok = false; }
    if (!ok) { const put2 = (x) => { x.clipboardData.setData('text/html', h); x.clipboardData.setData('text/plain', M.text(d, S.lang)); x.preventDefault(); }; D.addEventListener('copy', put2); try { ok = D.execCommand('copy'); } catch (x) { ok = false; } D.removeEventListener('copy', put2); }      // เบราว์เซอร์ไม่ให้สิทธิ์คลิปบอร์ดแบบใหม่
    if (!ok) { A.toast('คัดลอกไม่ได้ ลองเปิดหน้านี้ใน Chrome', null, true); return; }
    A.dlg('คัดลอกเนื้ออีเมลแล้ว', '<ol><li><a class="btn sm" target="_blank" rel="noopener" href="' + esc(gmail(d)) + '">เปิด Gmail</a> หัวข้อ' + ((cfg.to || []).length ? 'กับผู้รับ' : '') + 'ใส่ให้แล้ว</li><li>คลิกในช่องเนื้อหา แล้วกด Ctrl + V</li><li>ตรวจแล้วกดส่งใน Gmail</li></ol><div class="end">' + btn('copyh', 'คัดลอกหัวข้อ', '', 'nm') + btn('hand', 'ส่งใน Gmail แล้ว', '', 'pri') + '</div>');
  }

  /* ══ ตั้งค่าอีเมล (หัวหน้า) ══ */
  function setup() {
    const f = (id, t, v, p) => '<label class="f">' + t + '<input class="inp" id="' + id + '" value="' + esc(v) + '" placeholder="' + p + '" autocomplete="off" spellcheck="false"></label>', l = cfg.lang || 'en';
    A.dlg('ตั้งค่าอีเมล', f('c-to', 'ส่งถึง', (cfg.to || []).join(', '), 'name@company.com, ใส่หลายคนคั่นด้วยจุลภาค') + f('c-cc', 'สำเนา (ไม่ใส่ก็ได้)', (cfg.cc || []).join(', '), '') + '<label class="f">ภาษาของอีเมล<select class="inp" id="c-lang"><option value="en">English</option><option value="th"' + (l === 'th' ? ' selected' : '') + '>ไทย</option></select></label>' +
      f('c-url', 'ลิงก์สคริปต์ในกล่องเมล Outbound', cfg.url || '', 'https://script.google.com/macros/s/…/exec') + '<p class="mu">ไม่ใส่ลิงก์ก็ใช้ได้ ปุ่มส่งจะเป็นคัดลอกไปวางใน Gmail · วิธีตั้งอยู่บนหัวไฟล์ daily-mail.gs</p><p class="er" id="c-er" role="alert"></p><p class="ok" id="c-ok" role="status"></p><div class="end">' + btn('ctest', 'ส่งทดสอบเข้ากล่อง Outbound', '', 'nm') + btn('csave', 'บันทึก', '', 'pri') + '</div>');
  }
  function form() {
    const v = { v: 1, to: K.mails($('c-to').value), cc: K.mails($('c-cc').value), lang: $('c-lang').value, url: $('c-url').value.trim(), at: Date.now(), by: A.name }, bad = v.to.concat(v.cc).filter((x) => !K.isMail(x)); $('c-er').textContent = $('c-ok').textContent = '';
    if (bad.length) { $('c-er').textContent = 'อีเมลนี้ไม่ถูกต้อง ' + bad.join(', '); return null; } if (v.url && !A.demo && !K.isUrl(v.url)) { $('c-er').textContent = 'ลิงก์ต้องขึ้นต้น https://script.google.com/ และลงท้าย /exec'; return null; } return v;
  }
  async function busy(b, f) { b.disabled = true; try { await f(); } catch (e) { const x = $('c-er'); if (x) x.textContent = (e && e.message) || 'ทำไม่สำเร็จ'; else A.toast(A.fail(e), null, true); } finally { b.disabled = false; } }
  const store = async (v) => { const r = await db.kvSave([{ k: CFG, v, base: cfgRev }], A.name); if (r.conflict) { gotCfg(r.conflict[0]); throw new Error('มีคนแก้ไปก่อน ปิดแล้วเปิดใหม่อีกครั้ง'); } cfg = v; cfgRev = r.revs[CFG]; };
  const gotCfg = (r) => { if (!r || r.k !== CFG) return; cfg = r.v || {}; cfgRev = r.rev || 0; if (!S.lang) S.lang = cfg.lang === 'th' ? 'th' : 'en'; };
  async function test() {
    const v = form(); if (!v) return; if (!v.url) { $('c-er').textContent = 'ใส่ลิงก์สคริปต์ก่อน'; return; } const o = { demo: A.demo }, p = await G.DailySend.call(v.url, { op: 'ping', token: await db.token() }, o); $('c-ok').textContent = 'ต่อได้แล้ว จะส่งจาก ' + p.from;
    const e = entry(); if (!(e && e.erp)) { $('c-ok').textContent += ' · วางไฟล์ก่อนถึงจะส่งฉบับทดสอบได้'; return; } const d = letter(e, own(e));
    await G.DailySend.call(v.url, { op: 'send', test: true, token: await db.token(), date: S.day, subject: M.subject(d, v.lang), html: M.page(d, v.lang, { logo: 'cid:logo' }), text: M.text(d, v.lang), logo: await G.DailySend.b64(logo) }, o); $('c-ok').textContent = 'ส่งฉบับทดสอบเข้า ' + p.from + ' แล้ว เปิดดูในกล่องเมลได้เลย';
  }

  /* ══ ปุ่ม ══ */
  const ACT = {
    pick: () => $('d-in').click(), demo: () => { S.info = null; accept([G.DailyDemo.sheet(A.today())], A.now()); draw(); }, stay: () => { const d = S.info.moved, l = last; if (!l.back()) return; S.day = d; accept(l.grids, l.t, d); draw(); },
    none: (d) => flip('none', d.k), got: (d) => flip('got', d.k), up: () => { if (put({})) A.toast('ลงสมุดกะแล้ว ' + n0(entry().n) + ' ออเดอร์'); },
    lang: (d) => { S.lang = d.k; draw(); }, dev: (d) => { S.dev = d.k; draw(); setTimeout(size, 260); }, rev: () => { S.rev = true; draw(); }, norev: () => { S.rev = false; draw(); },
    send: () => gaps(ask, 'send2'), send2: () => ask(), copy: () => gaps(copy, 'copy2'), copy2: () => copy(), nogap: (d) => { const e = entry(), m = K.wait(e, own(e)).map((l) => l.id); if (!put((x) => ({ none: (x.none || []).concat(m) }))) return; if (d.go === 'send2') ask(); else copy(); },
    yes: (d, b) => send(b), hand: () => { if (!sentBy('hand')) return; S.rev = false; S.note = null; A.shut(); draw(); A.toast('จดไว้แล้วว่าส่งแล้ว'); }, copyh: () => { const e = entry(); A.copy(M.subject(letter(e, own(e)), S.lang), 'คัดลอกหัวข้อแล้ว'); },
    cfg: setup, csave: (d, b) => busy(b, async () => { const v = form(); if (!v) return; await store(v); S.lang = v.lang; A.shut(); draw(); A.toast('บันทึกแล้ว'); }), ctest: (d, b) => busy(b, test), dx: () => A.shut(), undo: () => A.undo(),
  };
  D.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-a]'); if (b && A && ACT[b.dataset.a]) ACT[b.dataset.a](b.dataset, b); });
  let tick = 0;
  D.addEventListener('input', (e) => { if (e.target.id !== 'd-memo') return; S.note = e.target.value; clearTimeout(tick); tick = setTimeout(draw, 250); });
  D.addEventListener('change', (e) => {
    const t = e.target; if (t.id === 'd-in') { const l = Array.from(t.files); t.value = ''; take(l); }
    if (t.id === 'd-day' && /^\d{4}-\d\d-\d\d$/.test(t.value) && t.value <= A.today()) { Object.assign(S, { day: t.value, note: null, info: null, rev: false }); draw(); }
    if (t.id === 'd-memo' && can() && S.note !== null && S.note !== ((entry() || {}).note || '')) { const v = S.note.trim(); if (put({ note: v })) S.note = null; }
  });
  const over = (v) => $('d-main').classList.toggle('over', v);
  D.addEventListener('dragover', (e) => { e.preventDefault(); over(true); }); D.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); });
  D.addEventListener('drop', (e) => { e.preventDefault(); over(false); if (A) take(e.dataTransfer && e.dataTransfer.files); });
  $('d-fr').addEventListener('load', () => { size(); setTimeout(size, 150); }); let rz = 0; G.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(draw, 160); });

  /* ══ เริ่ม ══ */
  async function boot(x) {
    if (x.role === 'logis') { G.location.replace('../orders/' + gate.q()); return; } db = x.db; logo = new URL('mail-logo.png', G.location.href).href;
    A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else draw(); } }); roster = read();
    try { (await db.kvGet([CFG])).forEach(gotCfg); } catch (e) { cfg = {}; } if (A.demo && !cfg.url) cfg = G.DailyDemo.CFG; S.lang = S.lang || 'en';
    sync = G.TeamSync.create({ ready: gate.ready, project: () => (gate.demo() ? 'demo' : (G.TEAM_CONFIG && G.TEAM_CONFIG.url) || ''), key: G.TeamSync.STATE, me: () => gate.name(), get: () => read() || {}, ask: () => false, canApply: () => true,
      store: { getItem: (k) => { try { return G.localStorage.getItem(k); } catch (e) { return null; } }, setItem: (k, v) => { try { G.localStorage.setItem(k, v); } catch (e) { /* เต็ม */ } } },
      put: (d) => { const o = Object.assign(JSON.parse(JSON.stringify(d || {})), { savedAt: Date.now() }); try { G.localStorage.setItem(RK, JSON.stringify(o)); } catch (e) { /* เต็ม */ } roster = o; draw(); return {}; },
      status: (st, i) => { off = ['offline', 'error', 'login'].includes(st) ? (i && i.error) || 'ต่อเน็ตไม่ได้ ยังไม่ได้บันทึกขึ้นระบบ' : ''; draw(); } });
    sync.start(); D.addEventListener('visibilitychange', () => { if (!D.hidden) sync.poll(); }); db.onChange((r) => { if (r && r.k === CFG) { gotCfg(r); draw(); } }); G.addEventListener('storage', (e) => { if (e.key === RK) { roster = read(); draw(); } });
    await A.y.pull(); try { picks = await G.PickupDB.open(db).list(null, 200); } catch (e) { picks = []; }
    const q = /[?&]day=(\d{4}-\d\d-\d\d)/.exec(G.location.search); S.day = q && q[1] <= A.today() ? q[1] : A.today();
    $('o-load').hidden = true; $('d-body').hidden = $('d-day').hidden = false; $('d-set').hidden = !A.head;
    if (!A.ready()) cut = 'โหลดออเดอร์ของ KEX Best Business Idea รถบริษัทไม่ได้ เช็กเน็ตแล้วรีเฟรช'; draw();
  }
  gate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
