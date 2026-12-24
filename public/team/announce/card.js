/**
 * @file card.js — การ์ดขอบคุณทีมส่ง LINE (หัวหน้า · แถบใต้ช่องเขียนประกาศ announce/index.html)
 *
 * window.TeamCard
 *   KINDS                        [{id, name, title, msg, to}] 12 แบบ · รูป art/cd-<id>.webp
 *   words(text)                  ตัดเป็นคำไทย (Intl.Segmenter) — ไม่มีก็ตัดเป็นตัวอักษรที่สระไม่หลุดจากพยัญชนะ
 *   wrap(measure, text, w)       ข้อความ → บรรทัด · ไม่ตัดกลางคำ เว้นแต่คำเดียวยาวเกินบรรทัด · ขึ้นบรรทัดเองได้
 *   balance(measure, text, w)    แบบ wrap แต่แต่ละบรรทัดยาวใกล้กัน
 *   layout(measure, o)           ตัวหนังสือแต่ละบรรทัดอยู่ตรงไหน + ความสูงรูป (ไม่แตะ canvas — เทสต์ได้)
 *   draw(o, im)  → canvas        o = {kind, title, to, msg, from, date}
 *   open(o)                      หน้าต่างทำการ์ด · o = {base: '../', from: ชื่อหัวหน้า, names: [ชื่อเล่น]}
 *
 * ไม่บันทึกอะไรขึ้นระบบ — ได้รูปแล้วส่งเข้ากลุ่ม LINE เอง · จำแค่ช่อง "จาก" ในเครื่อง
 */
(function (G) {
  'use strict';
  var doc = G.document;
  var ALL = 'ทีม Outbound ทุกคน';
  var KINDS = [
    { id: 'promo', name: 'หลังวันโปร', title: 'ขอบคุณทีมหลังวันโปร', to: ALL, msg: 'ออเดอร์เยอะแค่ไหน เราก็ผ่านมาด้วยกัน ขอบคุณที่สู้เต็มที่' },
    { id: 'birthday', name: 'วันเกิด', title: 'สุขสันต์วันเกิด', to: '', msg: 'ขอให้มีความสุขมาก ๆ สุขภาพแข็งแรง เฮงตลอดปี' },
    { id: 'welcome', name: 'ต้อนรับ', title: 'ยินดีต้อนรับ', to: '', msg: 'ดีใจที่ได้มาอยู่ทีมเดียวกัน มีอะไรถามพี่ ๆ ได้เลย' },
    { id: 'accurate', name: 'ส่งถูก', title: 'ส่งถูกทั้งเดือน', to: ALL, msg: 'ละเอียดทุกกล่อง ลูกค้าได้ของครบ ขอบคุณมาก' },
    { id: 'ot', name: 'ช่วย OT', title: 'ขอบคุณที่ช่วย OT', to: '', msg: 'งานเสร็จทันเพราะอยู่ช่วยกัน กลับบ้านปลอดภัยนะ' },
    { id: 'fast', name: 'งานไว', title: 'งานเสร็จไว', to: ALL, msg: 'วันนี้จบก่อนเวลา เก่งมากทุกคน' },
    { id: 'help', name: 'ช่วยเพื่อน', title: 'ขอบคุณที่ช่วยเพื่อน', to: '', msg: 'มีน้ำใจแบบนี้ ทีมเราถึงไปได้ไกล' },
    { id: 'star', name: 'คนเก่ง', title: 'คนเก่งของทีม', to: '', msg: 'ผลงานเยี่ยม ขอบคุณที่ตั้งใจทุกวัน' },
    { id: 'farewell', name: 'อำลา', title: 'ขอบคุณและโชคดี', to: '', msg: 'ขอบคุณสำหรับทุกวันที่ทำงานด้วยกัน แวะมาหากันบ้างนะ' },
    { id: 'getwell', name: 'หายไว ๆ', title: 'หายไว ๆ นะ', to: '', msg: 'พักให้เต็มที่ ไม่ต้องห่วงงาน ทีมรออยู่' },
    { id: 'rest', name: 'พักผ่อน', title: 'พักผ่อนให้เต็มที่', to: ALL, msg: 'เหนื่อยมาหลายวันแล้ว นอนให้พอ แล้วเจอกันใหม่' },
    { id: 'congrats', name: 'ยินดีด้วย', title: 'ยินดีด้วยนะ', to: '', msg: 'ดีใจด้วยจริง ๆ ทั้งทีมเป็นกำลังใจให้' },
  ];
  var FROM_KEY = 'wms:team:cardFrom', MAXL = { title: 40, to: 40, msg: 160, from: 30 };
  var FONT = "'Inter','Noto Sans Thai',sans-serif", W = 1080, PH = 726, LAP = 44, PAD = 84;
  var ST = {                       // แบบตัวหนังสือ: น้ำหนัก ขนาด ระยะบรรทัด สี
    title: { w: 700, s: 76, lh: 104, c: '#3C3489' }, to: { w: 700, s: 52, lh: 76, c: '#6D28D9' },
    msg: { w: 500, s: 42, lh: 66, c: '#334155' }, foot: { w: 500, s: 32, lh: 46, c: '#64748B' },
  };

  function kind(id) { return KINDS.filter(function (k) { return k.id === id; })[0] || KINDS[0]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cut(s, n) { return Array.from(String(s == null ? '' : s)).slice(0, n).join(''); }

  /* ── ตัดบรรทัดไทย ── */
  function seg(t, g) {
    try { return Array.from(new G.Intl.Segmenter('th', { granularity: g }).segment(t), function (x) { return x.segment; }); } catch (e) { return null; }
  }
  /** ตัวอักษรที่แยกกันได้ — สระ / วรรณยุกต์ติดกับพยัญชนะเสมอ */
  function chars(t) { return seg(t, 'grapheme') || String(t).match(/[\s\S][\u0E31\u0E33-\u0E3A\u0E47-\u0E4E]*/g) || []; }
  function words(t) { return seg(t, 'word') || chars(t); }
  function wrap(measure, text, w) {
    var out = [];
    String(text == null ? '' : text).replace(/\r/g, '').split('\n').forEach(function (para) {
      var cur = '';
      words(para).forEach(function (p) {
        // ไม้ยมก ฯ และวรรคตอนต้องติดกับคำหน้า ไม่ขึ้นต้นบรรทัดใหม่
        if (measure(cur + p) <= w || /^[ๆฯ,.!?)”"']+$/.test(p)) { cur += p; return; }
        if (cur.trim()) out.push(cur.trim());
        cur = '';
        if (!p.trim()) return;
        if (measure(p) <= w) { cur = p; return; }
        chars(p).forEach(function (ch) { if (cur && measure(cur + ch) > w) { out.push(cur); cur = ''; } cur += ch; });
      });
      if (cur.trim()) out.push(cur.trim());
    });
    return out;
  }
  /** บรรทัดยาวใกล้กัน ไม่เหลือคำเดียวโดด ๆ บรรทัดสุดท้าย — หาความกว้างที่แคบสุดที่ยังได้จำนวนบรรทัดเท่าเดิม */
  function balance(measure, text, w) {
    var L = wrap(measure, text, w), lo = w / 2, hi = w;
    if (L.length < 2) return L;
    while (hi - lo > 8) {
      var mid = (lo + hi) / 2, M = wrap(measure, text, mid);
      if (M.length > L.length) lo = mid; else { hi = mid; L = M; }
    }
    return L;
  }
  /** measure(ข้อความ, แบบ) → กว้างกี่ px */
  function layout(measure, o) {
    var w = W - PAD * 2, y = PH - LAP + 64, rows = [];
    function put(k, text, max, gap) {
      if (!String(text || '').trim()) return;
      if (rows.length) y += gap;
      var st = ST[k], L = balance(function (t) { return measure(t, st); }, text, w);
      if (L.length > max) { L = L.slice(0, max); L[max - 1] += '…'; }
      L.forEach(function (t) { rows.push({ k: k, t: t, y: y + st.lh / 2 }); y += st.lh; });
    }
    put('title', o.title, 2, 0);
    put('to', o.to, 2, 4);
    put('msg', o.msg, 6, 22);
    put('foot', [o.from ? 'จาก ' + o.from : '', o.date || ''].filter(Boolean).join('  ·  '), 1, 30);
    return { w: W, h: Math.max(1200, Math.round(y + 60)), rows: rows };
  }

  function dateText(d) { return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function font(st) { return st.w + ' ' + st.s + 'px ' + FONT; }
  function rr(x, X, Y, w, h, r) {
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r);
    x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
  }
  function draw(o, im) {
    var cv = doc.createElement('canvas'), x = cv.getContext('2d');
    var L = layout(function (t, st) { x.font = font(st); return x.measureText(t).width; }, o);
    cv.width = L.w; cv.height = L.h;
    x.fillStyle = '#C4B5FD'; x.fillRect(0, 0, L.w, L.h);
    if (im) {
      var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.max(W / iw, PH / ih);
      x.drawImage(im, (iw - W / k) / 2, (ih - PH / k) / 2, W / k, PH / k, 0, 0, W, PH);
    }
    var g = x.createLinearGradient(0, PH, 0, L.h); g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#F5F3FF');
    x.fillStyle = g; rr(x, 0, PH - LAP, W, L.h, 56); x.fill();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // เนื้อหาสั้นกว่าการ์ด = จัดกลางแผ่นขาว
    var last = L.rows[L.rows.length - 1], free = last ? Math.max(0, (L.h - 60 - (last.y + ST[last.k].lh / 2)) / 2) : 0;
    L.rows.forEach(function (r) { x.font = font(ST[r.k]); x.fillStyle = ST[r.k].c; x.fillText(r.t, W / 2, r.y + free); });
    return cv;
  }

  /* ── หน้าต่าง ── */
  var CSS = '' +
    '.tc{width:min(860px,calc(100vw - 24px));max-height:calc(100dvh - 24px);margin:auto;padding:0;border:0;border-radius:16px;background:var(--wms-surface);color:var(--wms-text);font-family:var(--wms-font);overflow:auto}' +
    '.tc::backdrop{background:rgba(15,23,42,.55)}' +
    '.tc [hidden]{display:none!important}' +
    '.tc-h{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:8px;padding:10px 8px 10px 16px;background:var(--wms-surface);border-bottom:1px solid var(--wms-border)}' +
    '.tc-h b{flex:1;font-size:17px}' +
    '.tc-x{width:44px;height:44px;border:0;border-radius:10px;background:none;color:var(--wms-muted);font-size:20px;cursor:pointer}' +
    '.tc-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:14px 16px 18px}' +
    '.tc-k{padding:0 0 8px;border:1px solid var(--wms-border);border-radius:12px;background:var(--wms-surface);color:var(--wms-text);font:600 14px var(--wms-font);overflow:hidden;cursor:pointer}' +
    '.tc-k:hover{border-color:var(--wms-primary)}' +
    '.tc-k img{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;margin-bottom:7px;background:#DDD6FE}' +
    '.tc :is(button,input,textarea):focus-visible{outline:2px solid var(--wms-primary);outline-offset:2px}' +
    '.tc-e{display:grid;grid-template-columns:minmax(0,360px) minmax(0,1fr);gap:18px;padding:14px 16px 18px;align-items:start}' +
    '.tc-e canvas{display:block;width:100%;border-radius:12px;border:1px solid var(--wms-border)}' +
    '.tc-f label{display:block;margin:0 0 10px;font-size:13.5px;font-weight:600;color:var(--wms-muted)}' +
    '.tc-f :is(input,textarea){display:block;width:100%;box-sizing:border-box;margin-top:4px;min-height:44px;padding:9px 12px;border:1px solid var(--wms-border2);border-radius:10px;background:var(--wms-surface);color:var(--wms-text);font:400 16px/1.5 var(--wms-font);resize:vertical}' +
    '.tc-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}' +
    '.tc-b button{flex:1 1 130px;min-height:48px;padding:6px 12px;border:1px solid var(--wms-border2);border-radius:12px;background:var(--wms-surface);color:var(--wms-text);font:600 15px var(--wms-font);cursor:pointer}' +
    '.tc-b .pri{flex-basis:100%;border-color:transparent;background:#4F46E5;color:#fff;font-size:17px}' +
    '.tc-s{min-height:20px;margin:10px 0 0;font-size:13.5px;color:var(--wms-muted)}' +
    '.tc-s.bad{color:var(--wms-danger);font-weight:600}' +
    '@media(max-width:640px){.tc-g{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px}' +
      '.tc-e{grid-template-columns:minmax(0,1fr);gap:12px;padding:12px}.tc-e canvas{width:min(100%,250px);margin:0 auto}}';
  function css() {
    if (doc.getElementById('tc-css')) return;
    var s = doc.createElement('style'); s.id = 'tc-css'; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s);
  }
  function load(src) {
    return new Promise(function (ok) {
      var im = new G.Image();
      im.onload = function () { ok(im); }; im.onerror = function () { ok(null); };
      im.src = src;
    });
  }
  async function fonts() {
    try { await Promise.all([500, 700].map(function (w) { return doc.fonts.load(w + ' 40px ' + FONT, 'กขค ABC 123'); })); } catch (e) { /* ไม่มีฟอนต์ = วาดด้วยฟอนต์เครื่อง */ }
  }
  function toBlob(cv, type, q) { return new Promise(function (ok) { cv.toBlob(ok, type, q); }); }
  function mem(v) { try { if (v === undefined) return G.localStorage.getItem(FROM_KEY); G.localStorage.setItem(FROM_KEY, v); } catch (e) { return null; } }

  var dlg = null, cur = null, im = null, cv = null, file = null, seq = 0, opt = {}, timer = 0, making = null;   // making = รูปที่กำลังทำเป็นไฟล์
  function $(s) { return dlg.querySelector(s); }
  function say(t, bad) { var s = $('.tc-s'); s.textContent = t; s.className = 'tc-s' + (bad ? ' bad' : ''); }
  function vals() { return { kind: cur.id, title: $('[name=title]').value.trim(), to: $('[name=to]').value.trim(), msg: $('[name=msg]').value.trim(), from: $('[name=from]').value.trim(), date: dateText(new Date()) }; }
  /** วาดตัวอย่าง + เตรียมไฟล์ไว้ก่อน (กดแชร์แล้วต้องส่งทันที มือถือถึงจะยอมเปิดหน้าแชร์) */
  function paint() { clearTimeout(timer); timer = 0; making = make(); return making; }
  async function make() {
    var me = ++seq, v = vals(), c = draw(v, im), box = $('.tc-e canvas');
    box.width = c.width; box.height = c.height; box.getContext('2d').drawImage(c, 0, 0);
    box.setAttribute('aria-label', 'ตัวอย่างการ์ด: ' + [v.title, v.to, v.msg].filter(Boolean).join(' · '));
    cv = c; file = null;
    var b = await toBlob(c, 'image/jpeg', 0.9);
    if (me !== seq || !b) return;
    file = new G.File([b], ('การ์ด ' + cur.name + (v.to && v.to !== ALL ? ' ' + v.to : '')).replace(/[\\/:*?"<>|]/g, '') + '.jpg', { type: 'image/jpeg' });
    var can = false;
    try { can = !!(G.navigator.canShare && G.navigator.canShare({ files: [file] })); } catch (e) { can = false; }
    var phone = !!(G.matchMedia && G.matchMedia('(pointer:coarse)').matches);
    $('[data-tc=share]').hidden = !can;
    $('[data-tc=copy]').hidden = !(G.ClipboardItem && G.navigator.clipboard && G.navigator.clipboard.write) || (can && phone);
    $('[data-tc=copy]').className = can ? '' : 'pri';
  }
  async function pick(id) {
    cur = kind(id); im = null;
    $('.tc-g').hidden = true; $('.tc-e').hidden = false; $('[data-tc=back]').hidden = false; $('#tc-t').textContent = 'การ์ด' + cur.name;
    $('[name=title]').value = cur.title; $('[name=to]').value = cur.to; $('[name=msg]').value = cur.msg;
    say(''); dlg.scrollTop = 0;
    var me = ++seq, r = await Promise.all([load(opt.base + 'art/cd-' + cur.id + '.webp'), fonts()]);
    if (me !== seq || !dlg.open) return;
    im = r[0];
    if (!im) say('⚠ โหลดรูปไม่ขึ้น — เช็คเน็ตแล้วเลือกการ์ดใหม่', true);
    paint();
  }
  function back() {
    seq++; cur = null;
    $('.tc-g').hidden = false; $('.tc-e').hidden = true; $('[data-tc=back]').hidden = true; $('#tc-t').textContent = 'เลือกการ์ด';
  }
  function field(name, label, tag) {
    return '<label>' + label + (tag === 'area' ? '<textarea name="' + name + '" rows="3" maxlength="' + MAXL[name] + '"></textarea>'
      : '<input name="' + name + '" maxlength="' + MAXL[name] + '" autocomplete="off"' + (name === 'to' ? ' list="tc-names" placeholder="ชื่อเล่น หรือทั้งทีม"' : '') + '>') + '</label>';
  }
  function html() {
    return '<div class="tc-h"><button type="button" class="tc-x" data-tc="back" aria-label="เลือกการ์ดใหม่" hidden>‹</button><b id="tc-t">เลือกการ์ด</b><button type="button" class="tc-x" data-tc="x" aria-label="ปิด">✕</button></div>' +
      '<div class="tc-g">' + KINDS.map(function (k) {
        return '<button type="button" class="tc-k" data-kind="' + k.id + '"><img src="' + esc(opt.base) + 'art/cd-' + k.id + '.webp" alt="" loading="lazy" decoding="async" onerror="this.remove()">' + esc(k.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="tc-e" hidden><canvas role="img" width="1080" height="1200"></canvas><div class="tc-f">' +
        field('to', 'ถึง') + field('title', 'หัวการ์ด') + field('msg', 'ข้อความ', 'area') + field('from', 'จาก') +
        '<datalist id="tc-names">' + [ALL].concat(opt.names || []).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
        '<div class="tc-b"><button type="button" class="pri" data-tc="share" hidden>ส่งเข้า LINE</button><button type="button" data-tc="copy" hidden>คัดลอกรูป</button><button type="button" data-tc="dl">⬇ โหลดรูป</button></div>' +
        '<p class="tc-s" role="status"></p></div></div>';
  }
  async function act(k) {
    if (k === 'x') return dlg.close();
    if (k === 'back') { var id = cur && cur.id; back(); var b = id && $('[data-kind="' + id + '"]'); if (b) b.focus(); return; }
    if (!cv) return;
    if (timer) paint();                    // เพิ่งพิมพ์ ยังไม่ทันวาด — วาดคำล่าสุดก่อน
    try {
      if (k === 'share') {
        if (!file) { say('กำลังทำรูป…'); await making; }
        await G.navigator.share({ files: [file] }); say('✓ ส่งแล้ว');
      } else if (k === 'copy') {
        await G.navigator.clipboard.write([new G.ClipboardItem({ 'image/png': toBlob(cv, 'image/png') })]);
        say('✓ คัดลอกแล้ว ไปกด Ctrl+V ในแชท LINE ได้เลย');
      } else if (k === 'dl') {
        var f = file || new G.File([await toBlob(cv, 'image/jpeg', 0.9)], 'การ์ด.jpg', { type: 'image/jpeg' });
        var a = doc.createElement('a'), u = G.URL.createObjectURL(f);
        a.href = u; a.download = f.name; doc.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { G.URL.revokeObjectURL(u); }, 5000); say('✓ โหลดรูปแล้ว');
      }
    } catch (e) { if (!e || e.name !== 'AbortError') say(k !== 'share' ? 'คัดลอกไม่ได้ — กด ⬇ โหลดรูป แทน' : e && e.name === 'NotAllowedError' ? 'รูปพร้อมแล้ว กดส่งอีกครั้ง' : 'ส่งไม่ได้ — กด ⬇ โหลดรูป แทน', true); }
  }
  function open(o) {
    css(); opt = Object.assign({ base: '', from: '', names: [] }, o || {});
    if (!dlg) {
      dlg = doc.createElement('dialog'); dlg.className = 'tc'; dlg.setAttribute('aria-labelledby', 'tc-t');
      doc.body.appendChild(dlg);
      dlg.addEventListener('click', function (ev) {
        if (ev.target === dlg) return dlg.close();
        var b = ev.target.closest('button'); if (!b) return;
        if (b.getAttribute('data-kind')) { pick(b.getAttribute('data-kind')); $('[data-tc=back]').focus({ preventScroll: true }); }
        else if (b.getAttribute('data-tc')) act(b.getAttribute('data-tc'));
      });
      dlg.addEventListener('input', function (ev) {
        if (ev.target.name === 'from') mem(cut(ev.target.value, MAXL.from));
        clearTimeout(timer); say(''); file = null;
        timer = setTimeout(function () { timer = 0; if (cur && dlg.open) paint(); }, 150);
      });
    }
    dlg.innerHTML = html(); cur = null; cv = null; file = null; seq++;
    var m = mem(); $('[name=from]').value = m !== null && m !== undefined ? m : cut(opt.from, MAXL.from);
    if (!dlg.open) dlg.showModal();
  }

  G.TeamCard = { KINDS: KINDS, ALL: ALL, FROM_KEY: FROM_KEY, words: words, wrap: wrap, balance: balance, layout: layout, draw: draw, open: open };
})(typeof window !== 'undefined' ? window : globalThis);
