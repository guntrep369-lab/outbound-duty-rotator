/**
 * @file item-pic.js — รูปสินค้าในหน้าสินค้า: ใส่ทีละตัว (วาง ลาก เลือก ถ่าย แล้วตัดกรอบ) หรือวางชุดรูปทีเดียว
 *
 * รูปย่อในเครื่องก่อนส่ง (จัตุรัส 360 พื้นขาว ไม่เกิน 40 KB) · รูปเดียวใช้กับรุ่นเดียวกันทุกไซซ์ จอยิงเติมป้ายไซซ์ให้เอง
 * ชุดรูป = ไฟล์ .json {v: 1, pics: [{s: [รหัส], d: data URL, m: ชื่อรุ่น, q: 1 ชื่อไม่ตรงเป๊ะ ให้คนดูก่อน}]} · เปิดดูทุกรูปก่อนเอาเข้า เอาติ๊กออกได้ทีละรูป
 * ItemPic.pack(ข้อความ) → ชุดรูป (ผิดแบบ = throw) · same(P, รหัส) → [รหัสรุ่นเดียวกัน] · open(A, {pics: ScanPic, paint, stop(f) เลิกงานอื่น}) → {cell(x), panel(), take(ไฟล์), load(ข้อความ, ชื่อ), on(), ACT}
 */
(function (G) {
  'use strict';

  const SIDE = 360, MAX = 40000, SEND = 15, OK = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+=*$/;

  function pack(t) {
    let j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
    if (!j || j.v !== 1 || !Array.isArray(j.pics) || !j.pics.length) throw new Error('ไฟล์นี้ไม่ใช่ชุดรูปสินค้า');
    const l = j.pics.map((p) => ({ s: (Array.isArray(p.s) ? p.s : []).map((s) => G.ScanCore.up(s)).filter(Boolean).slice(0, 500), d: String(p.d || ''), m: String(p.m || ''), q: p.q ? 1 : 0, on: true })).filter((p) => p.s.length && OK.test(p.d) && p.d.length <= 60000);
    if (!l.length) throw new Error('อ่านรูปในไฟล์ไม่ได้'); return l.sort((a, b) => b.q - a.q);
  }
  /** รุ่นเดียวกันคนละไซซ์ (ไม่รวมตัวเอง) เล็กไปใหญ่ */
  function same(P, s) { const p = P[s]; return !p || !p.size ? [] : Object.keys(P).filter((k) => k !== s && P[k].t === 'ok' && P[k].size && P[k].base === p.base && P[k].n !== k).sort((a, b) => P[a].size - P[b].size || (a < b ? -1 : 1)); }

  function open(A, o) {
    const esc = A.esc, btn = A.btn, D = G.document, $ = (id) => D.getElementById(id), P = () => A.db.P, nameOf = (s) => (P()[s] && P()[s].n !== s ? P()[s].n : '');
    let e = null, pk = null, busy = '';
    const put = (l) => A.y.run((api, rev) => api.item({ op: 'pic', l }, rev));

    /** ช่องรูปในตาราง */
    function cell(x) { const p = P()[x.s], u = p && p.pic && o.pics.url(p.pic); return '<button type="button" class="ph" data-a="pic" data-s="' + esc(x.s) + '" aria-label="รูปของ ' + esc(x.n || x.s) + (p && p.pic ? '' : ' ยังไม่มี') + '">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy">' : '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>') + '</button>'; }

    /* ══ ทีละตัว ══ */
    function dlg() {
      const p = P()[e.s], u = p.pic && o.pics.url(p.pic), l = e.l;
      const top = e.im ? '<canvas id="ip-c" class="ip-c" aria-label="ลากกรอบเฉพาะส่วนที่ต้องการ"></canvas><div class="row"><span class="mu">มีอย่างอื่นติดมา ลากกรอบรอบสินค้า</span><span class="sp"></span>' + btn('picpick', 'เปลี่ยนรูป') + '</div>'
        : '<button type="button" class="dz few ip-dz" data-a="picpick">' + (u ? '<img src="' + esc(u) + '" alt="">' : A.ic('up')) + '<span><b>' + (u ? 'เปลี่ยนรูป' : 'เลือกรูปหรือถ่ายรูป') + '</b><br><span class="mu">คัดลอกรูปแล้วกด Ctrl+V ก็ได้</span></span></button>';
      A.dlg('รูปสินค้า', '<p class="ip-n"><span class="c">' + esc(e.s) + '</span> ' + esc(nameOf(e.s)) + '</p>' + top + (l.length ? '<fieldset class="ip-l"><legend>ใช้รูปนี้กับไซซ์อื่นของรุ่นนี้ด้วย</legend>' + l.map((s) => '<label><input type="checkbox" data-ip="' + esc(s) + '"' + (e.on.has(s) ? ' checked' : '') + '> ' + P()[s].size + ' ' + esc(P()[s].unit) + ' <span class="c">' + esc(s) + '</span>' + (P()[s].pic && P()[s].pic !== p.pic ? ' <span class="mu">มีรูปอื่นอยู่</span>' : '') + '</label>').join('') + '</fieldset>' : '') +
        '<p id="i-bad" class="bad" role="alert"></p><div class="row" style="margin-top:14px">' + btn('picsave', 'บันทึก', e.im || (p.pic && l.length) ? '' : ' disabled', 'big pri') + (p.pic && !e.im ? btn('picoff', 'เอารูปออก', '', 'big') : '') + '</div>');
      if (e.im) crop();
    }
    function show(s) { const pic = P()[s].pic; e = { s, l: same(P(), s), on: new Set(), im: null, r: null }; e.l.forEach((k) => { if (!P()[k].pic || P()[k].pic === pic) e.on.add(k); }); dlg(); }
    async function take(file) {
      const f = String(file.type || '').indexOf('image/') === 0; if (!f || !e) return; const u = G.URL.createObjectURL(file), im = new G.Image();
      im.onload = () => { if (!e) return; e.im = im; e.r = null; dlg(); }; im.onerror = () => { const b = $('i-bad'); if (b) b.textContent = 'เปิดรูปนี้ไม่ได้ ลองรูปอื่น'; }; im.src = u;
    }
    /** ลากกรอบบนรูป · แตะเฉย ๆ = เอาทั้งรูป */
    function crop() {
      const c = $('ip-c'), im = e.im, box = Math.min(480, c.parentElement.clientWidth || 320), k = Math.min(box / im.naturalWidth, 340 / im.naturalHeight), W = Math.round(im.naturalWidth * k), H = Math.round(im.naturalHeight * k), x = c.getContext('2d'); let a = null;
      c.width = W; c.height = H; c.style.width = W + 'px';
      const draw = () => { x.clearRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H); const r = e.r; if (!r) return; x.fillStyle = 'rgba(15,23,42,.55)'; x.fillRect(0, 0, W, r.y); x.fillRect(0, r.y + r.h, W, H); x.fillRect(0, r.y, r.x, r.h); x.fillRect(r.x + r.w, r.y, W, r.h); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(r.x, r.y, r.w, r.h); };
      const at = (v) => { const b = c.getBoundingClientRect(); return [Math.max(0, Math.min(W, (v.clientX - b.left) * W / b.width)), Math.max(0, Math.min(H, (v.clientY - b.top) * H / b.height))]; };
      c.onpointerdown = (v) => { a = at(v); c.setPointerCapture(v.pointerId); }; c.onpointermove = (v) => { if (!a) return; const b = at(v); e.r = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]), k }; draw(); };
      c.onpointerup = c.onpointercancel = () => { a = null; if (e.r && (e.r.w < 16 || e.r.h < 16)) { e.r = null; draw(); } }; draw();
    }
    /** ส่วนที่เลือก → จัตุรัสพื้นขาว ย่อจนไม่เกิน MAX */
    function shrink(im, r) {
      const s = r ? { x: r.x / r.k, y: r.y / r.k, w: r.w / r.k, h: r.h / r.k } : { x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight }, c = D.createElement('canvas'), x = c.getContext('2d');
      for (const z of [SIDE, 280, 200]) for (const q of [0.84, 0.7, 0.55]) {
        c.width = c.height = z; x.fillStyle = '#fff'; x.fillRect(0, 0, z, z); x.imageSmoothingQuality = 'high'; const k = z * 0.96 / Math.max(s.w, s.h), w = s.w * k, h = s.h * k; x.drawImage(im, s.x, s.y, s.w, s.h, (z - w) / 2, (z - h) / 2, w, h);
        let d = c.toDataURL('image/webp', q); if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/jpeg', q); if (d.length <= MAX) return d;
      }
      return '';
    }
    async function save() {
      if (!e || busy) return; const p = P()[e.s], l = [e.s].concat(e.l.filter((s) => e.on.has(s))), d = e.im ? shrink(e.im, e.r) : ''; if (e.im && !d) { $('i-bad').textContent = 'ย่อรูปนี้ไม่ได้ ลองรูปอื่น'; return; }
      busy = '1'; try { await put([d ? { s: l, d } : { s: l, id: p.pic }]); } catch (x) { $('i-bad').textContent = A.fail(x); return; } finally { busy = ''; }
      e = null; A.shut(); A.toast('บันทึกรูปแล้ว ขึ้นจอยิงให้เอง' + (l.length > 1 ? ' ' + l.length + ' ไซซ์' : '')); o.pics.load(); o.paint();
    }
    async function off() {
      if (!e || busy) return; const s = e.s, id = P()[s].pic, d = await o.pics.data(id).catch(() => ''); if (!await A.run((api, rev) => api.item({ op: 'pic', l: [{ s: [s] }] }, rev))) return;
      e = null; A.shut(); A.toast('เอารูปออกแล้ว', d ? () => put([{ s: [s], d }]).then(() => { o.pics.load(); o.paint(); }).catch((x) => A.toast(A.fail(x), null, true)) : null); o.paint();
    }

    /* ══ ทั้งชุด ══ */
    function load(t, name) { const l = pack(t); l.forEach((p) => { p.has = p.s.filter((s) => P()[s] && P()[s].t === 'ok'); p.old = p.has.filter((s) => P()[s].pic).length; }); pk = { name, l: l.filter((p) => p.has.length), no: l.filter((p) => !p.has.length).length, u: new Map() }; pk.l.forEach((p, i) => pk.u.set(i, G.ScanPic.link(p.d))); if (!pk.l.length) { pk = null; throw new Error('รหัสในชุดรูปนี้ไม่อยู่ในรายการสินค้าเลย'); } }
    function panel() {
      if (!pk) return ''; const on = pk.l.filter((p) => p.on), q = pk.l.filter((p) => p.q).length, n = new Set(on.reduce((a, p) => a.concat(p.has), [])).size;
      return '<div class="pan im fx"><div class="hh"><b>' + esc(pk.name) + '</b><span class="mu">' + pk.l.length + ' รูป' + (pk.no ? ' · อีก ' + pk.no + ' รูป รหัสไม่อยู่ในรายการ' : '') + '</span><span class="sp"></span>' + btn('pkno', 'เอาไฟล์ออก') + '</div>' +
        '<p class="pad">' + (q ? '<b class="wr">' + q + ' รูปแรก ชื่อในรูปไม่ตรงกับชื่อสินค้าเป๊ะ ดูก่อน</b> ' : '') + 'รูปไหนไม่ใช่ แตะเอาติ๊กออก</p>' +
        '<div class="ip-g">' + pk.l.map((p, i) => '<button type="button" class="ip-p' + (p.q ? ' q' : '') + '" data-a="pktick" data-i="' + i + '" aria-pressed="' + p.on + '"><img src="' + esc(pk.u.get(i)) + '" alt="" loading="lazy"><span>' + esc(p.m || nameOf(p.has[0]) || p.has[0]) + '<small>' + p.has.length + ' รหัส' + (p.old ? ' · แทนรูปเดิม ' + p.old : '') + '</small></span></button>').join('') + '</div>' +
        '<div class="ft"><button type="button" class="btn big pri" data-a="pkgo"' + (on.length && !busy ? '' : ' disabled') + '>' + (busy ? esc(busy) : 'เอาเข้า ' + on.length + ' รูป') + '</button><span class="mu">ขึ้นจอยิงของ ' + n + ' รหัส</span></div></div>';
    }
    async function go() {
      if (!pk || busy) return; const l = pk.l.filter((p) => p.on); let n = 0, k = 0;
      try { for (let i = 0; i < l.length; i += SEND) { busy = 'กำลังเอาเข้า ' + i + ' / ' + l.length; o.paint(); const r = await put(l.slice(i, i + SEND).map((p) => ({ s: p.has, d: p.d }))); n += r.sum.n; k = Math.min(l.length, i + SEND); l.slice(i, k).forEach((p) => { p.on = false; }); } } catch (x) { busy = ''; A.toast(A.fail(x) + (k ? ' เข้าแล้ว ' + k + ' รูป กดเอาเข้าอีกครั้งเพื่อทำต่อ' : ''), null, true); o.paint(); return; }
      busy = ''; pk = null; A.toast('เอาเข้า ' + l.length + ' รูปแล้ว ขึ้นจอยิง ' + n + ' รหัส'); o.pics.load(); o.paint();
    }
    D.addEventListener('change', (v) => { const s = v.target.dataset && v.target.dataset.ip; if (s && e) { if (v.target.checked) e.on.add(s); else e.on.delete(s); } if (v.target.id === 'ip-in') { const f = v.target.files[0]; v.target.value = ''; if (f) take(f); } });

    return { cell, panel, take, load, on: () => !!pk, up: () => !!e && $('dlg').open,
      ACT: { pic: (d) => show(d.s), picpick: () => $('ip-in').click(), picsave: save, picoff: (d, b) => A.sure(b, off), pkgo: go, pkno: () => { pk = null; o.paint(); }, pktick: (d) => { if (!busy) { const p = pk.l[+d.i]; p.on = !p.on; o.paint(); } } } };
  }

  G.ItemPic = { open, pack, same };
})(typeof window !== 'undefined' ? window : globalThis);
