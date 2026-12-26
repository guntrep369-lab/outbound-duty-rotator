/**
 * @file bi-tab.js — แท็บ Business Idea ในหน้างานโลจิส: วางไฟล์ → แยกกล่อง ใส่ขนาดกล่องของแถม → พิมพ์ป้าย / ใบส่งมอบ → ส่งต่อให้ยิงตรวจ
 *
 * ไฟล์มีชื่อ เบอร์ ที่อยู่ลูกค้า อยู่ในแท็บนี้เท่านั้น (sessionStorage ปิดแท็บแล้วหาย · คนใหม่ล็อกอินในแท็บเดิมไม่เห็นไฟล์ของคนก่อน) ไม่ส่งขึ้นฐาน · ที่ส่งต่อให้ยิงตรวจไม่มีข้อมูลลูกค้า (BiRead.grid)
 * พิมพ์แล้วจำไว้ในเครื่อง 3 วัน (IndexedDB ของหน้างานโลจิส: เลขใบ + ลายนิ้วมือ) ไฟล์รอบใหม่ที่ข้อมูลใบเดิมเปลี่ยน = ขึ้นว่าเปลี่ยน ต้องพิมพ์ใหม่
 * เทียบกับใบในระบบ (A.db): ยกเลิก / เลื่อนไปแล้ว = ไม่พิมพ์ · จำนวนกล่องไม่ตรงกับที่ส่งเข้ายิงตรวจ = บอกให้ส่งใหม่ · ต่อเน็ตไม่ได้ก็ยังพิมพ์ได้ แค่ไม่มีช่องนี้
 */
(function (G) {
  'use strict';

  const D = G.document, B = G.BiRead, P = G.BiDocs, C = G.ScanCore, root = D.documentElement, FILE = 'wms:team:bi:file', KEEP = 3 * 864e5, SIZES = ['S', 'M', 'L', 'XL'];
  const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';

  function create(A) {
    const $ = A.$, esc = A.esc, put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };
    const btn = (act, t, x, c) => '<button type="button" class="btn ' + (c || 'sm') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>';
    let file = null, r = null, day = '', ed = {}, people = {}, tick = {}, printed = {}, last = null, busy = '', lib = null;
    A.box.get('bi').then((t) => { const old = A.now() - KEEP; Object.keys(t || {}).forEach((k) => { if (t[k][1] > old && !printed[k]) printed[k] = t[k]; }); if (A.view === 'bi') paint(); }, () => {});
    const keep = () => { A.box.set('bi', printed).catch(() => {}); };
    const save = () => { try { if (file) G.sessionStorage.setItem(FILE, JSON.stringify({ uid: A.uid, name: file.name, mx: file.mx, hide: file.mx.hide || [], ed, people, day })); else G.sessionStorage.removeItem(FILE); } catch (e) { /* ไฟล์ใหญ่เกิน: รีเฟรชแล้ววางใหม่ */ } };

    /* ══ ข้อมูล ══ */
    /** ใบนี้ในระบบเป็นอย่างไร → [หมวด, สี, คำ] */
    function sys(u, p) {
      if (u.st) return [u.st, 'bad', u.st === 'cancel' ? 'ยกเลิกในไฟล์' : 'เลื่อนส่ง' + (u.to ? 'ไป ' + C.dm(u.to) : '')];
      if (!A.got()) return ['', '', '']; const L = (A.db.code.get(u.so) || []).filter((x) => x.car === B.NAME && C.up(x.code) === u.so), on = L.filter((x) => x.st !== 'cancel'), ids = p.box.map((l, i) => B.id(u.so, i + 1)), done = on.filter((x) => x.st === 'done').length;
      if (!L.length) return ['new', 'warn', 'ยังไม่ส่งเข้ายิงตรวจ']; if (!on.length) return ['cancel', 'bad', 'ยกเลิกแล้ว']; if (on.some((x) => x.st === 'post')) return ['post', 'bad', 'เลื่อนส่งแล้ว'];
      if (on.length !== ids.length || on.some((x) => !ids.includes(x.id))) return ['chg', 'warn', 'กล่องไม่ตรงกับยิงตรวจ ส่งใหม่'];
      return done === on.length ? ['done', 'ok', 'แพ็กแล้ว'] : ['ok', '', on.some((x) => x.box) ? 'รอคลังรับไฟล์' : 'รอแพ็ก' + (done ? ' เสร็จ ' + done + '/' + on.length : '')];
    }
    const mark = (u, p, n) => B.sig([u.con, u.day, n, p.n, p.z[n - 1], p.box[n - 1], u.cust, u.phones, u.addr, u.cod, u.notes]);
    /** พิมพ์แล้วหรือยัง → null | {at, same} */
    function was(u, p) { const l = p.box.map((x, i) => [printed[B.id(u.so, i + 1)], mark(u, p, i + 1)]), y = l.filter((x) => x[0]); return y.length ? { at: Math.max.apply(null, y.map((x) => x[0][1])), same: y.length === l.length && l.every((x) => x[0][0] === x[1]) } : null; }
    function now() {
      const rows = !r ? [] : r.orders.filter((u) => u.day === day).map((x) => { const u = B.fill(x, people), p = B.pack(u, ed[u.so]), s = sys(u, p), w = was(u, p), can = p.n > 0 && s[0] !== 'cancel' && s[0] !== 'post'; return { u, p, s, w, can, on: can && (u.so in tick ? tick[u.so] : !(w && w.same)) }; });
      const live = rows.filter((x) => x.can), on = live.filter((x) => x.on); return { rows, live, on, n: on.reduce((a, x) => a + x.p.n, 0), all: live.reduce((a, x) => a + x.p.n, 0) };
    }
    const find = (so) => now().rows.find((x) => x.u.so === so);

    /* ══ จอ ══ */
    function top(m) {
      if (!r) { put('b-top', busy ? '<div class="sc-strip"><span>' + busy + '</span></div>' : ''); return; }
      const o = Object.keys(r.other), dis = (x) => (busy || !x ? ' disabled' : ''), t = A.today();
      put('b-top', '<div class="sc-gtop"><div><b class="num">' + m.n + '</b> ป้ายพร้อมพิมพ์ <span class="muted">' + G.TruckRead.say(day) + ' มี ' + m.live.length + ' ออเดอร์ ' + m.all + ' กล่อง' + (o.length ? ' · ขนส่งอื่นในไฟล์ไม่เอามา: ' + o.map((c) => esc(c) + ' ' + r.other[c] + ' แถว').join(', ') : '') + (r.hid ? ' · มีแถวที่ซ่อนอยู่ใน Excel ' + r.hid + ' แถว อ่านมาด้วย' : '') + '</span></div>' +
        btn('biclr', 'เอาไฟล์ออก', busy ? ' disabled' : '') + btn('bislip', 'พิมพ์ใบส่งมอบ', dis(m.live.length)) + (A.send ? btn('bihand', 'ส่งเข้ายิงตรวจ', dis(m.rows.length)) : '') + btn('bigo', busy || 'พิมพ์ป้าย ' + m.n + ' ใบ', dis(m.n), 'pri big') + '</div>' +
        (r.days.length > 1 ? '<div class="tk-bar"><span>ไฟล์มีหลายวัน</span>' + r.days.map((d) => '<button type="button" class="chip' + (d === day ? ' on' : '') + '" data-act="biday" data-k="' + d + '" aria-pressed="' + (d === day) + '">' + G.TruckRead.say(d).replace(/^วัน/, '') + '</button>').join('') + '</div>' : '') +
        (day < t ? '<div class="sc-strip bad"><span>ไฟล์นี้เป็นงานของวันที่ผ่านไปแล้ว เช็กว่าหยิบไฟล์ถูกไหม</span></div>' : '') +
        (last ? '<div class="sc-strip ok"><span>' + last.t + '<small>' + last.s + '</small></span>' + (last.old ? btn('biundo', 'ยังไม่ได้พิมพ์') : '') + '</div>' : ''));
    }
    function asks(m) {
      const l = r ? B.issues(m.live, r.lost, r.orders.map((u) => u.con).filter(Boolean)) : [];
      put('b-ask', l.length ? '<h3>ต้องดูก่อน</h3>' + l.map((x) => '<div class="sc-gh ' + (x.bad ? 'bad' : 'free') + '">' + (x.l.length && x.k !== 'con' ? '<b>' + x.l.length + '</b>' : '') + '<div>' + esc(x.t) + (x.l.length ? '<span class="sc-code">' + x.l.slice(0, 12).map(esc).join(' &nbsp; ') + (x.l.length > 12 ? ' …' : '') + '</span>' : '') + '</div>' + (x.l.length ? btn('bicopy', 'คัดลอก', ' data-t="' + esc(x.t + '\n' + x.l.join('\n')) + '"') : '') + '</div>').join('') : '');
    }
    /** กล่องของออเดอร์: ขนาดกล่องพิมพ์แก้ได้ · รายการย้ายกล่องได้ */
    function boxes(x) {
      const { u, p, can } = x, so = esc(u.so), ro = can ? '' : ' disabled';
      return Array.from({ length: p.n }, (_, b) => {
        const l = p.L.map((i, k) => [i, k]).filter((i) => i[0].b === b + 1), soft = B.soft(p.box[b]);
        return '<div class="bi-bx"><b>' + (p.n > 1 ? 'กล่อง ' + (b + 1) + '/' + p.n : 'กล่องเดียว') + '</b>' + (!soft && !p.z[b] ? '<span class="bi-n">ที่นอน</span>' : '<input class="inp bi-z' + (soft && !p.z[b] && can ? ' need' : '') + '" list="b-sizes" maxlength="12" autocomplete="off" value="' + esc(p.z[b]) + '" placeholder="ขนาด?" data-f="z' + b + so + '" data-z="' + (b + 1) + '" data-so="' + so + '" aria-label="ขนาดกล่องของกล่อง ' + (b + 1) + ' ออเดอร์ ' + so + '"' + ro + '>') + '<div>' +
          l.map(([i, k]) => '<div class="bi-i"><span>' + (i.s ? '<code>' + esc(i.s) + '</code>' : '<span class="warn">ไม่มีรหัส </span>') + esc(i.n) + '</span><strong' + (i.q ? '' : ' class="bad"') + '>×' + (i.q || '?') + '</strong>' + (p.L.length > 1 || i.q > 1 ? '<select class="inp" data-f="m' + k + so + '" data-mv="' + k + '" data-so="' + so + '" aria-label="ย้าย ' + esc(i.n) + ' ไปกล่อง"' + ro + '>' + Array.from({ length: Math.min(p.n + 1, 20) }, (_, z) => '<option value="' + (z + 1) + '"' + (z === b ? ' selected' : '') + '>' + (z < p.n ? 'กล่อง ' + (z + 1) : 'กล่องใหม่') + '</option>').join('') + (i.q > 1 && i.q <= 40 ? '<option value="each">แยกทีละชิ้น</option>' : '') + '</select>' : '<i></i>') + '</div>').join('') + '</div></div>';
      }).join('') || '<span class="bad">ไม่มีของ</span>';
    }
    function list(m) {
      if (!r) { put('b-list', ''); return; } const all = m.live.length && m.live.every((x) => x.on);
      put('b-list', '<table class="sc-t bi-t"><thead><tr><th><input type="checkbox" data-all aria-label="เลือกทุกออเดอร์"' + (all ? ' checked' : '') + (m.live.length ? '' : ' disabled') + '></th><th>ออเดอร์</th><th>ผู้รับ</th><th>กล่อง · ขนาดกล่อง · ของ</th><th>สถานะ</th><th></th></tr></thead><tbody>' + m.rows.map((x) => {
        const { u, p, s, w, can } = x, so = esc(u.so);
        return '<tr' + (can ? '' : ' class="no"') + '><td>' + (can ? '<input type="checkbox" data-f="c' + so + '" data-c="' + so + '" aria-label="พิมพ์ป้ายออเดอร์ ' + so + '"' + (x.on ? ' checked' : '') + '>' : '') + '</td><td class="so"><b class="sc-code">' + so + '</b><span class="sb sc-code">' + esc(u.con) + '</span>' + (u.cod ? '<span class="sb">เก็บเงิน ' + u.cod.toLocaleString('en-US') + '</span>' : '') + '</td>' +
          '<td class="to">' + (!u.cust && !u.addr && !u.phones.length ? '<span class="muted">ไม่มีในไฟล์</span></td>' : (esc(u.cust) || '<span class="muted">ไม่มีชื่อ</span>') + '<span class="sb">' + (esc(u.phones.join(' / ')) || 'ไม่มีเบอร์') + '</span><span class="sb ad" title="' + esc(u.addr) + '">' + (esc(u.addr) || 'ไม่มีที่อยู่') + '</span></td>') + '<td class="bs">' + boxes(x) + '</td>' +
          '<td class="st">' + (w ? (w.same ? '<span class="ok">พิมพ์แล้ว ' + C.hm(w.at) + '</span>' : '<b class="bad">เปลี่ยน พิมพ์ใหม่</b>') + '<br>' : '') + '<span class="' + s[1] + '">' + esc(s[2]) + '</span></td><td>' + (p.n ? btn('bilook', 'ดูป้าย', ' data-k="' + so + '"') : '') + '</td></tr>';
      }).join('') + '</tbody></table><datalist id="b-sizes">' + Array.from(new Set(SIZES.concat([].concat.apply([], m.rows.map((x) => x.p.z)).filter(Boolean)))).map((z) => '<option value="' + esc(z) + '">').join('') + '</datalist>');
    }
    function paint() { const m = now(); $('b-drop').classList.toggle('few', !!r); $('b-help').hidden = !!r; $('b-demo').hidden = !A.demo || !!r; $('b-name').textContent = file ? file.name : ''; top(m); asks(m); list(m); }
    /** วาดใหม่แล้วเคอร์เซอร์ต้องอยู่ช่องเดิม */
    function again(f) { paint(); const e = f && Array.from($('b-list').querySelectorAll('[data-f]')).find((x) => x.dataset.f === f); if (e) e.focus(); }

    /* ══ ไฟล์ ══ */
    const load = (f, d) => { const x = B.read(f.mx, { today: A.today() }); if (x.err || x.only) throw new Error(x.err || 'ไฟล์นี้มีแต่ที่อยู่'); file = f; r = x; day = x.days.includes(d) ? d : x.days.find((v) => v >= A.today()) || x.days[x.days.length - 1]; };
    const more = (p) => { let n = 0; Object.keys(p).forEach((k) => { const a = people[k] || { cust: '', addr: '', phones: [], cod: 0 }, b = p[k]; people[k] = { cust: b.cust || a.cust, addr: b.addr || a.addr, phones: b.phones.length ? b.phones : a.phones, cod: b.cod || a.cod }; if (r && r.orders.some((u) => u.so === k)) n++; }); return n; };
    async function take(get, name) {
      if (busy) return; busy = 'กำลังอ่านไฟล์'; $('b-err').innerHTML = ''; top(now());
      try {
        const l = (await get()).map((mx) => ({ mx, x: B.read(mx, { today: A.today() }) })), hit = l.find((h) => !h.x.err && !h.x.only) || l.find((h) => !h.x.err); if (!hit) throw new Error((l[0] && l[0].x.err) || 'อ่านไฟล์ไม่ได้');
        const x = hit.x, had = new Set(r ? r.orders.map((u) => u.so) : []), poor = r && r.orders.some((u) => { const v = B.fill(u, people); return !v.addr || !v.phones.length; }), rich = Object.keys(x.people).some((k) => x.people[k].addr || x.people[k].phones.length);
        if (x.only || (poor && rich && x.orders.every((u) => had.has(u.so)))) {                       // ไฟล์ที่อยู่: เติมให้ออเดอร์ที่เปิดอยู่ ไม่ทับรายการของ
          const n = more(x.people); if (!r) throw new Error('ไฟล์นี้มีแต่ที่อยู่ จำไว้แล้ว วางไฟล์ที่มีรายการของเพิ่มได้เลย'); A.toast(n ? 'เติมชื่อ เบอร์ ที่อยู่ ให้ ' + n + ' ออเดอร์' : 'ไม่มีเลขออเดอร์ที่ตรงกัน', !n);
        } else { load({ name, mx: hit.mx }, ''); more(x.people); tick = {}; last = null; }
        save();
      } catch (e) { $('b-err').innerHTML = '<div class="sc-strip bad"><span>' + esc(e.message || 'อ่านไฟล์ไม่ได้') + '</span></div>'; }
      busy = ''; paint();
    }
    async function pick(fs) { for (const f of Array.from(fs || []).filter(Boolean)) { if (!/\.(xlsx?|csv|tsv|txt)$/i.test(f.name)) A.toast('ต้องเป็นไฟล์ Excel', true); else await take(() => G.ScanFile.grids(f), f.name); } }

    /* ══ พิมพ์ ══ */
    const qrs = () => lib || (lib = new Promise((ok, no) => { if (G.QRCode) { ok(); return; } const s = D.createElement('script'); s.src = QR_LIB; s.crossOrigin = 'anonymous'; s.onload = () => ok(); s.onerror = () => { lib = null; no(new Error('โหลดตัวทำ QR ไม่ได้ เช็กเน็ตแล้วลองใหม่')); }; D.head.append(s); }));
    const labels = (l) => l.map(({ u, p }) => p.box.map((x, i) => P.label(u, p, i + 1, { day: u.day, qr: G.TruckDocs.qr })).join('')).join('');
    function send(html, a4) {
      const e = $('b-print'); $('b-page').textContent = '@media print{@page{size:' + (a4 ? 'A4;margin:10mm' : '100mm 150mm;margin:0') + '}}'; e.className = 'tk-print tk-fit tall'; e.innerHTML = html; const n = P.fit(e); e.className = 'tk-print tall'; root.dataset.sheet = 'tk'; G.print(); return n;
    }
    async function go(l) {
      if (busy || !l.length) return; busy = 'กำลังทำป้าย'; top(now());
      try {
        await qrs(); const html = labels(l), n = l.reduce((a, x) => a + x.p.n, 0), at = A.now(), old = []; busy = ''; const pg = send(html, false);
        l.forEach(({ u, p }) => { p.box.forEach((x, i) => { const k = B.id(u.so, i + 1); old.push([k, printed[k]]); printed[k] = [mark(u, p, i + 1), at]; }); delete tick[u.so]; }); keep(); last = { t: 'ส่งไปหน้าพิมพ์ ป้าย ' + n + ' ใบ' + (pg > n ? ' รวม ' + pg + ' แผ่น' : ''), s: 'กระดาษ 100×150 · พิมพ์ซ้ำทีละออเดอร์ กด ดูป้าย ในตาราง', old };
      } catch (e) { busy = ''; A.toast(e.message || 'ทำป้ายไม่สำเร็จ', true); }
      paint();
    }
    async function look(so) {
      let x = find(so); if (!x) return; try { await qrs(); } catch (e) { A.toast(e.message, true); return; } x = find(so); if (!x || A.view !== 'bi') return;
      A.dlg('ป้าย ' + esc(so), '<div class="sc-row">' + (x.can ? btn('bione', (x.w ? 'พิมพ์ซ้ำ ' : 'พิมพ์ ') + x.p.n + ' ใบ', ' data-k="' + esc(so) + '"', 'pri big') : '<b class="bad">' + esc(x.s[2]) + ' ไม่ต้องส่ง</b>') + '</div><div class="tk-see tall" id="b-see">' + labels([x]) + '</div>'); P.fit($('b-see'));
    }
    G.addEventListener('afterprint', () => { delete root.dataset.sheet; $('b-page').textContent = ''; });

    const ACT = {
      bigo: () => go(now().on), bilook: (b) => look(b.dataset.k), bione: (b) => { const x = find(b.dataset.k); A.close(); if (x && x.can) go([x]); },
      bislip: () => { const m = now(); if (!m.live.length) return; send(P.slip(m.live, { day }), true); last = { t: 'ส่งไปหน้าพิมพ์ ใบส่งมอบ ' + m.live.length + ' ออเดอร์ ' + m.all + ' กล่อง', s: 'กระดาษ A4' }; paint(); },
      bihand: () => { const l = r.orders.map((u) => ({ u, p: B.pack(u, ed[u.so]) })); if (G.ScanFile.hand(B.grid(l), file.name)) G.location.href = A.send; else A.toast('ส่งต่อไม่ได้ ลองใหม่อีกครั้ง', true); },
      biundo: () => { if (!last || !last.old) return; last.old.forEach((x) => { if (x[1]) printed[x[0]] = x[1]; else delete printed[x[0]]; }); last = null; keep(); paint(); },
      biclr: (b) => A.sure(b, () => { file = r = last = null; ed = {}; people = {}; tick = {}; $('b-print').innerHTML = ''; $('b-err').innerHTML = ''; save(); paint(); }),
      biday: (b) => { day = b.dataset.k; tick = {}; last = null; save(); paint(); }, bicopy: (b) => A.copy(b.dataset.t, 'คัดลอกแล้ว'),
      bidemo: () => take(async () => [G.BiDemo.sheet(A.today())], 'เทมเพลต-ตัวอย่าง.xlsx'),
    };
    $('b-list').addEventListener('change', (e) => {
      const i = e.target, d = i.dataset, x = d.so && find(d.so);
      if (d.c) tick[d.c] = i.checked; else if ('all' in d) now().live.forEach((v) => { tick[v.u.so] = i.checked; }); else if (x && d.mv) ed[d.so] = B.move(x.u, x.p, +d.mv, i.value); else if (x && d.z) ed[d.so] = B.size(x.u, x.p, +d.z, i.value); else return;
      last = null; save(); again(d.f); if ('all' in d) { const z = $('b-list').querySelector('[data-all]'); if (z) z.focus(); }
    });
    $('b-in').addEventListener('change', () => { const l = Array.from($('b-in').files); $('b-in').value = ''; pick(l); });
    ['dragover', 'dragleave', 'drop'].forEach((k) => $('v-bi').addEventListener(k, (e) => { e.preventDefault(); $('b-drop').classList.toggle('ov', k === 'dragover'); if (k === 'drop') pick(e.dataTransfer.files); }));
    D.addEventListener('paste', (e) => {
      if (A.view !== 'bi' || (e.target.matches && e.target.matches('input:not([type=checkbox]):not([type=file])'))) return; const c = e.clipboardData, t = c ? c.getData('text/plain') : '';
      if (c && c.files.length) pick(c.files); else if (t.includes('\t')) { e.preventDefault(); take(async () => [G.ScanRead.paste(t)], 'วางจาก Excel'); }
    });
    try { const f = JSON.parse(G.sessionStorage.getItem(FILE) || 'null'); if (f && (!A.uid || f.uid !== A.uid)) save(); else if (f && f.mx) { f.mx.hide = f.hide; ed = f.ed || {}; people = f.people || {}; load({ name: f.name, mx: f.mx }, f.day); } } catch (e) { file = r = null; save(); }
    return { paint, act: (n, b) => { if (!ACT[n]) return false; ACT[n](b); return true; } };
  }

  G.BiTab = { create };
})(window);
