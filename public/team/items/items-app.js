/**
 * @file items-app.js — หน้าสินค้า: รายชื่อสินค้ากลางของทีม (หัวหน้าและหัวหน้ากะ)
 *
 * บนลงล่าง: กันรหัสอยู่ไหม · ไฟล์ ERP ที่เพิ่งวาง (ดูก่อนเอาเข้า) · รหัสใหม่จากไฟล์งานที่รอกดเพิ่ม · รายชื่อทั้งหมด แก้ในช่องได้เลย
 * กติกาอ่านไฟล์อยู่ item-read.js · การกันรหัสและปล่อยออเดอร์ที่รออยู่ ../orders/ord-item.js
 * รูปสินค้า (ช่องหน้ารหัส + ชุดรูป) อยู่ item-pic.js · โหลดและเก็บรูปในเครื่อง ../scan/scan-pic.js
 * วางไฟล์ ERP ครั้งแรก = เริ่มกันรหัสให้เลย · เริ่มจากรหัสที่เคยเข้ามาในไฟล์งาน = หัวหน้ากดเปิดกันเอง (รายการอาจยังไม่ครบ)
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = G.ScanRead, I = G.ItemRead, D = G.document, $ = (id) => D.getElementById(id), PAGE = 200, BATCH = 1000, MAX = 10000;
  let A = null, f = null, busy = '', err = '', done = '', chip = 'all', q = '', top = PAGE, all = null, open = '', Pc = null, pics = null;
  const esc = (s) => A.esc(s), btn = (a, t, x, c) => A.btn(a, t, x, c), code = (s) => '<span class="c">' + esc(s) + '</span>', num = (n) => Number(n).toLocaleString('en-US'), KIND = { big: 'ที่นอน', small: 'ของชิ้นเล็ก' }, it = () => G.OrdItem.of(A);
  const kindOf = (s, n, k) => G.ScanPick.kindOf(s, n, k), nameOf = (s) => { const p = A.db.P[s]; return p && p.n !== s ? p.n : ''; };

  /** สินค้าในรายการ (จำไว้จนกว่าข้อมูลเปลี่ยน) → {l: [{s, n, k, sure, h, b: [บาร์โค้ด], f: ข้อความไว้ค้น}], dup: ชื่อที่ซ้ำ} */
  function rows() {
    const rev = A.y.st().rev; if (all && all.rev === rev) return all;
    const P = A.db.P, by = {}, bars = {}; (A.y.st().bars || []).forEach((b) => { if (b.sku) (bars[b.sku] = bars[b.sku] || []).push(b.code); });
    const use = new Set(); A.db.L.forEach((u) => u.items.forEach((i) => use.add(C.plain(i.s))));
    const l = Object.keys(P).filter((s) => P[s].t === 'ok').sort().map((s) => { const n = nameOf(s), k = kindOf(s, n, P[s].k), b = (bars[s] || []).sort(); if (n) by[n] = (by[n] || 0) + 1; return { s, n, k: k.k, sure: k.sure, h: P[s].h, p: P[s].pic, u: use.has(s), b, f: (s + ' ' + n + ' ' + b.join(' ')).toLowerCase() }; });
    return (all = { rev, l, dup: by });
  }
  const CHIP = [['all', 'ทั้งหมด', () => true], ['big', 'ที่นอน', (x) => x.k === 'big'], ['small', 'ของชิ้นเล็ก', (x) => x.k === 'small'], ['kind', 'ไม่แน่ใจชนิด', (x) => !x.sure], ['none', 'ยังไม่มีชื่อ', (x) => !x.n], ['pic', 'อยู่ในออเดอร์ ยังไม่มีรูป', (x) => x.u && !x.p], ['dup', 'ชื่อซ้ำหลายรหัส', (x) => all.dup[x.n] > 1]];

  /* ══ กันรหัสอยู่ไหม ══ */
  function strip() {
    const t = it(), say = done ? '<div class="strip ok" role="status"><span><b>' + esc(done) + '</b></span></div>' : '', bad = err ? '<div class="strip bad" role="alert"><span>' + esc(err) + '</span></div>' : '', demo = A.demo && !f ? '<div class="strip no"><span>โหมดซ้อม ข้อมูลสมมติทั้งหมด</span>' + btn('demo', 'ลองวางไฟล์ตัวอย่าง') + '</div>' : '';
    if (!t.n) return demo + bad + (f ? '' : '<button type="button" class="dz" data-a="pick">' + A.ic('up') + '<b>' + (busy ? 'กำลังอ่าน ' + esc(busy) : 'วางไฟล์รายชื่อสินค้าจาก ERP') + '</b><span class="mu">ขอแค่มีคอลัมน์รหัสกับชื่อ คอลัมน์อื่นไม่ต้องลบ<br>คัดลอกจาก Excel แล้วกด Ctrl+V ก็ได้</span></button>');
    const g = t.on ? '<div class="strip ok"><span><b>กันรหัสนอกรายการอยู่</b> ออเดอร์ที่มีรหัสแปลกจะรอให้ดูก่อน</span>' + btn('stop', 'หยุดกัน') + '</div>'
      : '<div class="strip wr"><span><b>ยังไม่ได้กันรหัส</b> รหัสแปลกในไฟล์งานเข้าระบบได้เลย เปิดเมื่อรายชื่อครบแล้ว</span>' + btn('start', 'เปิดกันรหัส', '', 'sm pri') + '</div>';
    return demo + bad + say + g;
  }

  /* ══ ไฟล์จาก ERP ══ */
  const COLN = { code: 'รหัสสินค้า', name: 'ชื่อสินค้า', spec: 'ขนาด / สี ต่อท้ายชื่อ', bar: 'บาร์โค้ด', kind: 'ประเภท' };
  function calc() { const x = f.sheets[f.at]; f.r = I.rows(x.mx, x.at, x.col, f.sets); f.d = I.diff(f.r.items, A.db.P, (c) => A.db.bar.get(c), kindOf); f.p = I.pack(f.d, f.over); f.rev = A.y.st().rev; const has = new Set(f.r.items.map((y) => y.s)); f.lost = it().seen.filter((s) => !has.has(s)); }
  const few = (l, g) => l.slice(0, 200).map(g).join('') + (l.length > 200 ? '<div class="mu">และอีก ' + num(l.length - 200) + '</div>' : ''), two = (x) => '<div>' + code(x.s) + '<span>' + esc(x.n || '(ไม่มีชื่อ)') + '</span></div>', was = (x) => '<div>' + code(x.s) + '<span><s class="mu">' + esc(x.old || '(ไม่มีชื่อ)') + '</s><br>' + esc(x.n) + '</span></div>';
  function parts() {
    const d = f.d, r = f.r, P = A.db.P, one = (s) => ({ s, n: nameOf(s) });
    return [['add', 'ใหม่', d.add, 'ok', two], ['chg', 'ชื่อเปลี่ยน', d.chg, 'wr', was], ['hand', 'ชื่อที่แก้เองไว้ ไม่ทับ', d.hand, 'wr', was], ['bars', 'บาร์โค้ดเพิ่ม', d.bars, 'ok', (x) => '<div>' + code(x.s) + '<span>' + esc(x.b.join(', ')) + '</span></div>'], ['kinds', 'ชนิดเปลี่ยน', d.kinds, 'ok', (x) => '<div>' + code(x.s) + '<span>' + esc(nameOf(x.s)) + ' เป็น ' + KIND[x.k] + '</span></div>'],
      ['twice', 'รหัสซ้ำแต่ชื่อไม่เหมือนกัน ใช้แถวล่างสุด', r.twice.map((s) => r.items.find((x) => x.s === s)), 'wr', two], ['clash', 'บาร์โค้ดซ้ำสองสินค้า ไม่เอา', r.clash.map((s) => ({ s, n: ' ' })), 'wr', two], ['skip', 'แถวที่ข้าม', r.skip, 'wr', (x) => '<div><span class="mu">แถว ' + x.line + '</span><span>' + esc(x.why) + ' ' + esc(x.v) + '</span></div>'],
      ['sets', f.sets ? 'รหัสชุด เอาเข้าด้วย' : 'รหัสชุด ไม่เอาเข้า', r.sets, 'wr', two], ['lost', 'เคยอยู่ในไฟล์งาน แต่ไม่มีในไฟล์นี้', f.lost.map(one), 'wr', two], ['off', 'เคยเอาออกแล้ว ไม่เพิ่มกลับ', d.off.map(one), '', two], ['gone', 'มีในระบบแต่ไม่มีในไฟล์ คงไว้', d.gone.map(one), '', two]].filter((x) => x[2].length && (x[0] !== 'gone' || Object.keys(P).length));
  }
  function file() {
    if (!f) return ''; if (f.rev !== A.y.st().rev && !busy) calc(); const x = f.sheets[f.at], n = f.p.length, L = parts(), o = L.find((y) => y[0] === open), first = !it().n && A.conf().guard === undefined;
    const sel = (k) => '<label class="f">' + COLN[k] + '<select class="inp" data-c="' + k + '">' + (k === 'code' ? '' : '<option value="-1">ไม่มี</option>') + x.heads.map((h, i) => '<option value="' + i + '"' + (x.col[k] === i ? ' selected' : '') + '>' + esc(h) + '</option>').join('') + '</select></label>';
    return '<div class="pan im fx"><div class="hh"><b>' + esc(f.name) + '</b>' + (f.sheets.length > 1 ? '<select class="inp" style="width:auto" data-c="sheet" aria-label="ชีต">' + f.sheets.map((s, i) => '<option value="' + i + '"' + (i === f.at ? ' selected' : '') + '>' + esc(s.name) + ' (' + num(s.n) + ')</option>').join('') + '</select>' : '') + '<span class="mu">อ่านได้ ' + num(f.r.items.length) + ' สินค้า</span><span class="sp"></span>' + btn('cancel', 'เอาไฟล์ออก') + '</div>' +
      '<div class="pad cols">' + I.KEYS.map(sel).join('') + '</div><table class="mini"><tbody>' + f.r.items.slice(0, 3).map((y) => '<tr><td>' + code(y.s) + '</td><td>' + esc(y.n || '(ไม่มีชื่อ)') + '</td><td class="tk">' + esc(y.b.join(', ')) + '</td><td class="mu">' + (y.k ? KIND[y.k] : '') + '</td></tr>').join('') + '</tbody></table>' +
      '<div class="pad row chips">' + L.map((y) => '<button type="button" class="btn sm" data-a="open" data-k="' + y[0] + '" aria-pressed="' + (open === y[0]) + '"><span class="' + y[3] + '">' + esc(y[1]) + '</span> ' + num(y[2].length) + '</button>').join('') + (f.d.same ? '<span class="mu">เหมือนเดิม ' + num(f.d.same) + '</span>' : '') + '</div>' +
      (o ? '<div class="pad det">' + few(o[2], o[4]) + '</div>' : '') + (f.r.sets.length ? '<label class="pad row"><input type="checkbox" data-c="sets"' + (f.sets ? ' checked' : '') + '> เอารหัสชุด ' + num(f.r.sets.length) + ' รหัสเข้าด้วย (หลายชิ้นในรหัสเดียว ยิงที่ของจริงไม่ได้)</label>' : '') + (f.d.hand.length ? '<label class="pad row"><input type="checkbox" data-c="over"' + (f.over ? ' checked' : '') + '> ใช้ชื่อจากไฟล์แทนชื่อที่แก้เองไว้</label>' : '') +
      '<div class="ft"><button type="button" class="btn big pri" data-a="load"' + (n && !busy ? '' : ' disabled') + '>' + (busy ? esc(busy) : n ? 'เอาเข้า ' + num(n) + ' สินค้า' : 'ไม่มีอะไรเปลี่ยน') + '</button><span class="mu">' + (first && n ? 'เอาเข้าแล้วเริ่มกันรหัสนอกรายการให้เลย หยุดได้ทุกเมื่อ' : 'ไม่ลบของเดิม') + '</span></div></div>';
  }
  async function take(name, grids) {
    err = ''; done = ''; open = '';
    try {
      const mx = typeof grids === 'function' ? await grids() : grids, o = I.open(mx, A.db.P); if (o.order) throw new Error('ไฟล์นี้เป็นไฟล์ออเดอร์ ไปวางที่หน้าวางไฟล์'); if (!o.sheets.length) throw new Error('หาคอลัมน์รหัสกับชื่อสินค้าไม่เจอ เช็กว่าไฟล์มีหัวตาราง');
      f = { name, sheets: o.sheets, at: 0, over: false, sets: false }; calc();
    } catch (e) { f = null; err = (e && e.message) || 'อ่านไฟล์ไม่ได้'; }
    busy = ''; paint(); G.scrollTo(0, 0);
  }
  async function load() {
    if (!f || busy) return; const l = f.p.slice(), first = !it().n && A.conf().guard === undefined, no = []; if (it().n + f.d.add.length > MAX) { err = 'เก็บได้ไม่เกิน ' + num(MAX) + ' สินค้า ไฟล์นี้จะทำให้เกิน คัดเฉพาะที่ยังขายอยู่แล้ววางใหม่'; paint(); return; }
    err = ''; let n = 0;
    try {
      for (let i = 0; i < l.length; i += BATCH) { busy = 'กำลังเอาเข้า ' + num(i) + ' / ' + num(l.length); paint(); const r = await A.y.run((api, rev) => api.item({ op: 'put', l: l.slice(i, i + BATCH) }, rev)); n = Math.min(l.length, i + BATCH); no.push.apply(no, (r.sum && r.sum.clash) || []); }
      if (first) await A.y.run((api, rev) => api.item({ op: 'guard', on: true }, rev));
      f = null; busy = ''; const z = await G.OrdItem.settle(A); done = 'เอาเข้าแล้ว ' + num(n) + ' สินค้า' + (z ? ' เริ่มงานได้ ' + z + ' ออเดอร์' : '') + (no.length ? ' · บาร์โค้ดที่มีคนใช้อยู่แล้ว ไม่ได้เอา ' + no.length + ': ' + no.slice(0, 5).join(', ') : '');
    } catch (e) { busy = ''; err = A.fail(e) + (n ? ' เข้าแล้ว ' + num(n) + ' กดเอาเข้าอีกครั้งเพื่อทำต่อ' : ''); }
    paint(); G.scrollTo(0, 0);
  }

  /* ══ รหัสใหม่จากไฟล์งาน ══ */
  function fresh() {
    if (f) return ''; const w = G.OrdItem.waits(A), wait = new Set(w.map((x) => x.s)), seen = it().seen.filter((s) => !wait.has(s)), known = it().known, cut = seen.slice(0, 100);
    const row = (x, t, near) => '<tr class="q"><td class="f1">' + code(x.s) + '</td><td>' + esc(x.n || '(ไม่มีชื่อ)') + (near ? '<small>คล้าย ' + code(near) + ' ' + esc(known[near]) + ' อาจพิมพ์รหัสผิด</small>' : '') + '</td><td>' + t + '</td><td class="n"><div class="row end">' + btn('add', 'เพิ่มเป็นสินค้า', ' data-s="' + esc(x.s) + '"', 'sm pri') + (x.so ? '<a class="btn sm" href="../orders/' + G.TeamGate.q() + '#need">แก้รหัส</a>' : btn('off', 'ไม่ใช่สินค้า', ' data-s="' + esc(x.s) + '"')) + '</div></td></tr>';
    const box = (t, d, b, r) => '<div class="pan tb im fx"><div class="hh"><b>' + t + '</b><span class="mu">' + d + '</span><span class="sp"></span>' + b + '</div><table><tbody>' + r + '</tbody></table></div>';
    return (w.length ? box('รหัสใหม่ รอกดเพิ่ม ' + w.length, 'ออเดอร์พวกนี้หยุดรออยู่', w.length > 1 ? btn('addw', 'เพิ่มทั้งหมด ' + w.length) : '', w.map((x) => row(x, '<span class="wr">รอ ' + x.so.length + ' ออเดอร์</span>', G.ScanFile.near(x.n, known)[0])).join('')) : '') +
      (seen.length ? box('รหัสที่เคยเข้ามาในไฟล์งาน ' + num(seen.length), 'ยังไม่อยู่ในรายการ', btn('addall', 'เพิ่มทั้งหมด ' + num(seen.length)), cut.map((s) => row({ s, n: nameOf(s) }, '')).join('') + (seen.length > cut.length ? '<tr><td class="f1 mu" colspan="4">และอีก ' + num(seen.length - cut.length) + '</td></tr>' : '')) : '');
  }

  /* ══ รายชื่อทั้งหมด ══ */
  function found() { const t = CHIP.find((c) => c[0] === chip)[2], w = q.toLowerCase().split(/\s+/).filter(Boolean); return rows().l.filter((x) => t(x) && w.every((y) => x.f.includes(y))); }
  function list() {
    const a = rows(), l = found(), s = ' data-s="'; $('i-list').hidden = !a.l.length || !!f || Pc.on(); if ($('i-list').hidden) return;
    A.put('i-views', CHIP.map((c) => { const n = c[0] === 'all' ? a.l.length : a.l.filter(c[2]).length; return n || c[0] === chip ? '<button type="button" class="v" data-a="chip" data-k="' + c[0] + '" aria-pressed="' + (chip === c[0]) + '">' + c[1] + ' <b>' + num(n) + '</b></button>' : ''; }).join(''));
    $('i-n').textContent = q || chip !== 'all' ? 'เจอ ' + num(l.length) : '';
    A.put('i-rows', !l.length ? '<div class="emp">ไม่เจอสินค้าที่ค้นหา</div>' : '<table><thead><tr><th style="padding-left:14px;width:auto">รหัส</th><th>ชื่อ</th><th>ชนิด</th><th>บาร์โค้ดอื่น</th><th></th></tr></thead><tbody>' + l.slice(0, top).map((x) => { const k = s + esc(x.s) + '"'; return '<tr class="q"><td class="f1">' + Pc.cell(x) + code(x.s) + '</td><td class="nm"><input class="inp" data-n="' + esc(x.s) + '" value="' + esc(x.n) + '" maxlength="160" placeholder="ใส่ชื่อ" aria-label="ชื่อของ ' + esc(x.s) + '"' + (x.h ? ' title="แก้ชื่อเองไว้ ไฟล์ ERP ไม่ทับ"' : '') + '></td><td><span class="seg' + (x.sure ? '' : ' unsure') + '">' + ['big', 'small'].map((y) => '<button type="button" data-a="kind"' + k + ' data-v="' + y + '" aria-pressed="' + (x.sure && x.k === y) + '">' + (y === 'big' ? 'ที่นอน' : 'ชิ้นเล็ก') + '</button>').join('') + '</span></td><td><div class="row bars">' + x.b.map((c) => '<span class="t">' + esc(c) + '<button type="button" data-a="unbar" data-v="' + esc(c) + '" aria-label="เอาบาร์โค้ด ' + esc(c) + ' ออก">' + A.ic('x') + '</button></span>').join('') + btn('bar', 'เพิ่ม', k) + '</div></td><td class="n">' + btn('off', 'เอาออก', k) + '</td></tr>'; }).join('') + '</tbody></table>' + (l.length > top ? '<div class="pad">' + btn('more', 'แสดงเพิ่ม เหลืออีก ' + num(l.length - top)) + '</div>' : ''));
  }

  function paint() {
    A.state(); if (A.missing()) { $('i-main').innerHTML = '<div class="strip bad" role="alert"><span>ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า</span></div>'; return; } if (!A.ready() || !Pc || !$('i-strip')) return;
    /* กำลังพิมพ์ในตาราง: ของใหม่เข้ามาไม่วาดทับ */
    const a = D.activeElement, typing = a && a.dataset && a.dataset.n && a.value !== a.defaultValue;
    A.put('i-strip', strip()); A.put('i-file', Pc.panel() || file()); A.put('i-new', Pc.on() ? '' : fresh()); if (!typing) list(); ['i-strip', 'i-file', 'i-new'].forEach((k) => { $(k).hidden = !$(k).innerHTML; });
  }

  /* ══ ทำงาน ══ */
  const put1 = (l, hand, t) => A.run((api, rev) => api.item({ op: 'put', l, hand: !!hand }, rev), t);
  async function addMany(l) { const n = l.length; for (let i = 0; i < n; i += BATCH) if (!await put1(l.slice(i, i + BATCH))) return; const z = await G.OrdItem.settle(A); A.toast('เพิ่ม ' + num(n) + ' สินค้าแล้ว' + (z ? ' เริ่มงานได้ ' + z + ' ออเดอร์' : '')); paint(); }
  const field = (t, id, x) => '<label class="f">' + t + '<input class="inp" id="' + id + '" autocomplete="off" ' + (x || '') + '></label>', fixed = (v) => C.up(G.ScanKey.fixTh(String(v || '').trim()));
  const bad = (t) => { $('i-bad').textContent = t; };
  const ACT = {
    pick: () => $('i-in').click(), cancel: () => { f = null; err = ''; paint(); }, load, open: (d) => { open = open === d.k ? '' : d.k; paint(); }, dx: () => A.shut(), undo: () => A.undo(),
    demo: () => take('สินค้า-ตัวอย่าง.xlsx', [G.ItemDemo.sheet(A.db)]), more: () => { top += PAGE; paint(); }, chip: (d) => { chip = d.k; top = PAGE; paint(); },
    start: async () => { if (await A.run((api, rev) => api.item({ op: 'guard', on: true }, rev), 'เริ่มกันรหัสแล้ว')) { done = ''; paint(); } },
    stop: (d, b) => A.sure(b, async () => { if (!await A.run((api, rev) => api.item({ op: 'guard', on: false }, rev))) return; const z = await G.OrdItem.settle(A); done = ''; A.toast('หยุดกันรหัสแล้ว' + (z ? ' เริ่มงานได้ ' + z + ' ออเดอร์' : '')); paint(); }),
    add: async (d, b) => { b.disabled = true; const w = G.OrdItem.waits(A).find((x) => x.s === d.s); await G.OrdItem.add(A, [w || { s: d.s, n: nameOf(d.s) }]); paint(); }, addw: (d, b) => A.sure(b, () => addMany(G.OrdItem.waits(A).map((x) => ({ s: x.s, n: x.n })))),
    addall: (d, b) => A.sure(b, () => addMany(it().seen.map((s) => ({ s, n: nameOf(s) })))),
    off: (d, b) => A.sure(b, async () => { const was = A.db.P[d.s].t === 'ok'; if (await A.run((api, rev) => api.item({ op: 'off', s: d.s }, rev))) { paint(); A.toast('เอา ' + d.s + ' ออกแล้ว', was ? () => put1([{ s: d.s }]).then(paint) : null); } }),
    kind: async (d) => { await put1([{ s: d.s, k: d.v }]); paint(); }, unbar: (d, b) => A.sure(b, async () => { if (await A.run((api, rev) => api.match(d.v, '', rev), 'เอาบาร์โค้ดออกแล้ว')) paint(); }),
    bar: (d) => { A.dlg('บาร์โค้ดของ ' + esc(nameOf(d.s) || d.s), field('ยิงหรือพิมพ์บาร์โค้ด', 'i-bar', 'data-s="' + esc(d.s) + '"') + '<p id="i-bad" class="bad" role="alert"></p><div class="row" style="margin-top:14px">' + btn('dobar', 'เพิ่มบาร์โค้ด', '', 'big pri') + '</div>'); $('i-bar').focus(); },
    dobar: async () => { const e = $('i-bar'), s = e.dataset.s, c = fixed(e.value); if (!c) return bad('ใส่บาร์โค้ดก่อน'); const r = await put1([{ s, b: [c] }]); if (!r) return; if (r.sum.clash.length) return bad(A.db.bar.has(c) ? 'บาร์โค้ดนี้เป็นของ ' + (nameOf(A.db.bar.get(c)) || A.db.bar.get(c)) + ' อยู่แล้ว' : 'เลขนี้เป็นเลขใบปะหน้า ใช้เป็นบาร์โค้ดสินค้าไม่ได้'); A.shut(); A.toast('เพิ่มบาร์โค้ดแล้ว'); paint(); },
    new: () => { A.dlg('เพิ่มสินค้า', field('รหัสสินค้า', 'i-s') + field('ชื่อสินค้า', 'i-nm', 'maxlength="160"') + field('บาร์โค้ดอื่น ถ้ามี', 'i-b') + '<p id="i-bad" class="bad" role="alert"></p><div class="row" style="margin-top:14px">' + btn('donew', 'เพิ่มสินค้า', '', 'big pri') + '</div>'); $('i-s').focus(); },
    donew: async () => { const s = fixed($('i-s').value), n = $('i-nm').value.trim(), b = fixed($('i-b').value); if (!s || !n) return bad('ใส่รหัสกับชื่อให้ครบ'); if ((A.db.P[s] || {}).t === 'ok') return bad('มีรหัสนี้อยู่แล้ว: ' + (nameOf(s) || s)); const r = await put1([b ? { s, n, b: [b] } : { s, n }], true); if (!r) return; const z = await G.OrdItem.settle(A); A.shut(); A.toast('เพิ่ม ' + n + ' แล้ว' + (r.sum.clash.length ? ' แต่บาร์โค้ดมีคนใช้อยู่แล้ว' : '') + (z ? ' เริ่มงานได้ ' + z + ' ออเดอร์' : '')); paint(); },
    excel: async () => { try { const X = await G.ScanFile.xlsx(), w = X.utils.book_new(), ws = X.utils.aoa_to_sheet([['รหัสสินค้า', 'ชื่อสินค้า', 'ประเภท', 'บาร์โค้ด']].concat(rows().l.map((x) => [x.s, x.n, x.sure ? KIND[x.k] : '', x.b.join(', ')]))); ws['!cols'] = [18, 60, 14, 34].map((n) => ({ wch: n })); X.utils.book_append_sheet(w, ws, 'สินค้า'); X.writeFile(w, 'รายชื่อสินค้า-' + A.today() + '.xlsx'); } catch (e) { A.toast(A.fail(e), null, true); } },
  };
  D.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-a]'); if (b && A && ACT[b.dataset.a]) ACT[b.dataset.a](b.dataset, b); });
  D.addEventListener('change', async (e) => {
    const t = e.target, d = t.dataset || {}; if (!A) return;
    if (t.id === 'i-in') { const l = t.files[0]; t.value = ''; if (l) read(l); return; }
    if (d.c === 'sheet') { f.at = +t.value; calc(); paint(); } else if (d.c === 'over' || d.c === 'sets') { f[d.c] = t.checked; calc(); paint(); } else if (d.c) { const c = f.sheets[f.at].col; I.KEYS.forEach((k) => { if (k !== d.c && c[k] === +t.value) c[k] = -1; }); c[d.c] = +t.value; if (c.code < 0) c.code = 0; calc(); paint(); }
    else if (d.n) { const v = t.value.trim(); if (!v || v === t.defaultValue) { t.value = t.defaultValue; return; } if (await put1([{ s: d.n, n: v }], true, 'แก้ชื่อแล้ว')) t.defaultValue = v; paint(); }
  });
  D.addEventListener('input', (e) => { if (e.target.id !== 'i-q') return; q = e.target.value.trim(); top = PAGE; list(); });
  D.addEventListener('keydown', (e) => { const t = e.target; if (e.key !== 'Enter' || t.tagName !== 'INPUT') return; if (t.id === 'i-bar') ACT.dobar(); else if (['i-s', 'i-nm', 'i-b'].includes(t.id)) ACT.donew(); else if (t.dataset.n) t.blur(); else if (t.id === 'i-q') { t.value = q = fixed(t.value).toLowerCase() || q; t.select(); list(); } });
  function read(file1) {
    if (busy) return; if (Pc.up()) { Pc.take(file1); return; } if (/\.json$/i.test(file1.name)) { file1.text().then((t) => { Pc.load(t, file1.name); f = null; err = ''; done = ''; paint(); G.scrollTo(0, 0); }).catch((e) => { err = (e && e.message) || 'อ่านไฟล์ไม่ได้'; paint(); }); return; }
    if (/^image\//.test(file1.type || '')) { A.toast('แตะช่องรูปหน้ารหัสสินค้าก่อน แล้วค่อยวางรูป', null, true); return; } if (!/\.(xlsx|xls|xlsm|csv|tsv|txt)$/i.test(file1.name)) { err = file1.name + ' ไม่ใช่ไฟล์ Excel'; paint(); return; } busy = file1.name; paint(); take(file1.name, () => G.ScanFile.grids(file1)); }
  const over = (v) => { const e = D.querySelector('.dz'); if (e) e.classList.toggle('in', v); };
  D.addEventListener('dragover', (e) => { e.preventDefault(); over(true); }); D.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); });
  D.addEventListener('drop', (e) => { e.preventDefault(); over(false); const l = (e.dataTransfer && e.dataTransfer.files) || []; if (A && l.length) read(l[0]); });
  D.addEventListener('paste', (e) => { const c = e.clipboardData, t = (c && c.getData('text/plain')) || ''; if (!A || !c || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (c.files.length) { e.preventDefault(); read(c.files[0]); } else if (t.includes('\t')) { e.preventDefault(); take('วางจาก Excel', [R.paste(t)]); } });

  async function boot(x) {
    if (x.role !== 'head' && x.role !== 'lead') { $('o-load').textContent = 'หน้านี้เฉพาะหัวหน้าและหัวหน้ากะ'; D.querySelectorAll('.od-headrow .btn').forEach((b) => { b.hidden = true; }); return; }
    A = await G.OrdBase.open(x, { change: (w) => { if (w === 'net') A.state(); else { if (pics) pics.load(); paint(); } } });
    pics = G.ScanPic.open({ api: A.api, box: await G.ScanBox.open('wms-team-pic' + (A.demo ? '-demo' : '')), db: A.db, change: () => paint() }); Pc = G.ItemPic.open(A, { pics, paint }); Object.assign(ACT, Pc.ACT);
    $('o-load').hidden = true; $('i-main').hidden = false; await A.y.pull(); pics.load(); paint();
    if (!A.ready() && !A.missing()) A.put('i-strip', '<div class="strip bad" role="alert"><span>ต่อฐานข้อมูลไม่ได้ เช็กเน็ตแล้วรอสักครู่ ลองให้เองเรื่อย ๆ</span></div>');
  }
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('o-load').hidden = false; $('o-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
