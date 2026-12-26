/**
 * @file scan-tagtab.js — ใบปะหน้า Best ในหน้างานโลจิส (../logis/): วาง PDF ของ Best → จับคู่กับใบในระบบ → พิมพ์ใบรวมทั้งชุด (กติกากับตัวทำ PDF อยู่ใน scan-tag.js)
 *
 * พิมพ์ให้เฉพาะใบที่มีในระบบและยังต้องส่ง · ยกเลิก / เลื่อน / ไม่มีในระบบ / ซ้ำ = ไม่พิมพ์ บอกเลขไว้ข้างบน · ใบ Best ที่ยังไม่มีใน PDF ก็บอก
 * รหัสที่ Best พิมพ์บนใบไม่มีในออเดอร์ = ไม่ติ๊กให้ ต้องดูก่อน · ส่ง tem เพิ่ม (เปิดแท็บใหม่) แล้วกลับมา จับคู่ให้ใหม่เอง ไม่ต้องวางไฟล์ซ้ำ
 * พิมพ์แล้วจำไว้ในเครื่องนี้ 3 วัน (เฉพาะเลข) วาง PDF ที่มีใบเดิมปนมาจะไม่พิมพ์ซ้ำ · ตัวไฟล์ PDF อยู่ในแรมเท่านั้น รีเฟรชแล้วหาย
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, V = G.ScanView, T = G.ScanTag, D = G.document;
  const CAN = { ok: 1, hold: 1, done: 1, diff: 1 };                                    // ติ๊กพิมพ์ได้
  const WHY = { diff: ['bad', 'ของไม่ตรงกับที่ Best พิมพ์บนใบ ดูก่อน'], none: ['bad', 'ไม่มีในระบบ ไม่พิมพ์ให้'], cancel: ['bad', 'ยกเลิกแล้ว ไม่พิมพ์ให้'], post: ['free', 'เลื่อนส่ง ไม่พิมพ์ให้'], dup: ['free', 'ซ้ำกับใบก่อนหน้า พิมพ์ใบเดียว'], bad: ['bad', 'อ่านไม่ได้'] };
  const SAY = { ok: 'รอตรวจ', hold: 'พักไว้', done: 'ตรวจแล้ว', cancel: 'ยกเลิก', post: 'เลื่อนส่ง', none: 'ไม่มีในระบบ', dup: 'ซ้ำ', diff: 'ของไม่ตรง', bad: 'อ่านไม่ได้' };

  function create(A) {
    const $ = A.$, esc = A.esc, db = () => A.db;
    const btn = (act, t, x, c) => '<button type="button" class="btn ' + (c || 'sm') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>';
    const put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };
    let files = [], pages = [], tick = {}, printed = {}, busy = '', last = null, view = '', frame = null;
    const size = new Map();
    A.box.get('tags').then((t) => { const old = A.now() - 3 * 864e5; Object.keys(t || {}).forEach((k) => { if (t[k] > old) printed[k] = t[k]; }); if (A.view === 'tag') paint(); }, () => {});
    const keep = () => { A.box.set('tags', printed).catch(() => {}); };

    /* ══ ข้อมูล ══ */
    const has = (c) => (db().code.get(c) || []).some((u) => u.code === c && u.car === 'Best');
    const name = (s) => { const n = C.prod(db(), s).n; return n === s ? 'ไม่มีชื่อในไฟล์' : n; };
    const job = (r) => ({ bytes: r.page.file, page: r.page, items: r.u.items.map((i) => ({ s: V.cd(i.s), n: name(i.s), q: i.q })), so: r.u.so !== r.u.code ? r.u.so : '', sum: C.need(r.u) });
    /** ใบนี้กี่แผ่น · จำไว้ เพราะต้องวัดความกว้างตัวหนังสือ */
    function sheets(r) { const k = r.code + '|' + C.sig(r.u.items) + '|' + r.u.items.map((i) => C.prod(db(), i.s).n.length).join(); if (!size.has(k)) size.set(k, T.sheets(job(r))); return size.get(k); }
    function now() {
      const m = T.match(pages, db(), printed, A.today());
      m.rows.forEach((r) => { r.can = !!CAN[r.k]; if (r.can && r.code in tick) r.on = tick[r.code]; }); m.on = m.rows.filter((r) => r.on); return m;
    }

    /** ใบที่ช่อง เลือกทั้งหมด คุม · ใบที่ของไม่ตรงหรือตรวจไปแล้วต้องติ๊กเองทีละใบ */
    const easy = (r) => (r.k === 'ok' || r.k === 'hold') && !printed[r.code];

    /* ══ จอ ══ */
    function top(m) {
      const n = m.on.length, p = n ? m.on.reduce((a, r) => a + sheets(r), 0) : 0, was = m.rows.filter((r) => r.can && printed[r.code] && !r.on).length;
      put('g-top', !pages.length ? (busy ? '<div class="sc-strip"><span>' + busy + '</span></div>' : '') :
        '<div class="sc-gtop"><div><b class="num">' + n + '</b> ใบพร้อมพิมพ์' + (p > n ? ' <span class="muted">' + p + ' แผ่น มี ' + m.on.filter((r) => sheets(r) > 1).length + ' ใบของเยอะ ใช้แผ่น 2 ด้วย</span>' : '') + (was ? ' <span class="muted">พิมพ์ไปแล้ว ' + was + ' ใบ</span>' : '') + '</div>' +
        btn('lbclr', 'เอาไฟล์ออก', busy ? ' disabled' : '') + btn('lbgo', busy || 'พิมพ์ ' + n + ' ใบ', busy || !n ? ' disabled' : '', 'pri big') + '</div>' +
        (last ? '<div class="sc-strip ok"><span>ส่งไปหน้าพิมพ์ ' + last.codes.length + ' ใบ ' + last.sheets + ' แผ่น<small>เลือกเครื่อง Gprinter กระดาษ 100×150 · พิมพ์ซ้ำทีละใบ กด ดูใบ ในตาราง</small></span>' + btn('lbagain', 'เปิดหน้าพิมพ์อีกครั้ง') + '<a class="btn sm" href="' + last.url + '" target="_blank" rel="noopener">เปิด PDF</a>' + (last.at ? btn('lbundo', 'ยังไม่ได้พิมพ์') : '') + '</div>' : ''));
    }
    function asks(m) {
      const by = {}; m.rows.forEach((r) => { if (WHY[r.k]) (by[r.k] = by[r.k] || []).push(r.k === 'bad' ? (files.length > 1 ? r.page.of + ' ' : '') + 'หน้า ' + r.page.n + ' ' + r.page.bad : r.code); });
      const line = (c, l, t, x) => '<div class="sc-gh ' + c + '"><b>' + l.length + '</b><div>' + t + '<span class="sc-code">' + l.slice(0, 12).map(esc).join(' &nbsp; ') + (l.length > 12 ? ' …' : '') + '</span></div>' + (x || '') + btn('lbcopy', 'คัดลอกเลข', ' data-t="' + esc(l.join('\n')) + '"') + '</div>';
      const miss = pages.length ? m.miss.map((u) => u.code) : [];
      const h = Object.keys(WHY).filter((k) => by[k]).map((k) => line(WHY[k][0], by[k], WHY[k][1], k === 'none' && A.tem ? '<a class="btn sm" href="' + esc(A.tem) + '" target="_blank">ส่ง tem</a>' : k === 'diff' ? btn('lbdiff', 'ดูแล้ว พิมพ์ด้วย') : '')).join('') +
        (miss.length ? line('free', miss, 'มีในระบบ แต่ยังไม่มีใน PDF กลับไปบันทึกใบเหล่านี้จากเว็บ Best เพิ่ม') : '');
      put('g-ask', h ? '<h3>ต้องดูก่อน</h3>' + h : '');
    }
    function list(m) {
      const all = m.rows.filter(easy), on = all.length && all.every((r) => r.on);
      put('g-list', !pages.length ? '' : '<table class="sc-t sc-tg"><thead><tr><th><input type="checkbox" data-all aria-label="เลือกทุกใบที่ยังไม่ได้พิมพ์"' + (on ? ' checked' : '') + (all.length ? '' : ' disabled') + '></th><th>Tracking</th><th class="so">ออเดอร์</th><th>ของในใบ</th><th class="w">แผ่น</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
        m.rows.map((r) => {
          const u = r.u, t = printed[r.code], bad = !r.can || r.k === 'diff';
          return '<tr' + (bad ? ' class="no"' : '') + '><td>' + (r.can ? '<input type="checkbox" data-c="' + esc(r.code) + '" aria-label="พิมพ์ใบ ' + esc(r.code) + '"' + (r.on ? ' checked' : '') + '>' : '') + '</td><td class="sc-code">' + (esc(r.code) || 'หน้า ' + r.page.n) + '</td><td class="so sc-code">' + (u ? esc(u.so) : '') + '</td><td>' +
            (u ? u.items.map((i) => esc(V.nm(db(), i.s)) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '')).join(' · ') : '') + '</td><td class="w num">' + (r.can ? sheets(r) : '') + '</td><td>' + (bad ? '<b class="bad">' + SAY[r.k] + '</b>' : u && u.box ? 'รอคลังรับไฟล์' : SAY[r.k]) + (t && r.k !== 'dup' ? '<br><span class="ok">พิมพ์แล้ว ' + C.hm(t) + '</span>' : '') + '</td><td>' + (r.can ? btn('lblook', 'ดูใบ', ' data-c="' + esc(r.code) + '"') : '') + '</td></tr>';
        }).join('') + '</tbody></table>');
    }
    function paint() { const m = now(); $('g-drop').classList.toggle('few', !!pages.length); $('g-demo').hidden = !A.demo || !!pages.length; top(m); asks(m); list(m); }

    /* ══ ไฟล์ ══ */
    async function take(l) {
      l = Array.from(l).filter(Boolean); if (busy || !l.length) return; let n = 0;
      for (const f of l) {
        if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { A.toast('ต้องเป็นไฟล์ PDF จากเว็บ Best', true); continue; }
        if (files.some((x) => x.name === f.name && x.size === f.size)) { A.toast('ไฟล์นี้วางแล้ว'); continue; }
        busy = 'กำลังอ่าน ' + esc(f.name); paint();
        try { const b = await f.arrayBuffer(), p = await T.open(b, has); p.forEach((x) => { x.file = b; x.of = f.name; }); files.push({ name: f.name, size: f.size }); pages = pages.concat(p); n += p.length; } catch (e) { A.toast(e.message || 'เปิดไฟล์ไม่ได้', true); }
        busy = '';
      }
      if (n) drop(); paint();
    }
    const drop = () => { if (last) G.URL.revokeObjectURL(last.url); last = null; };

    /* ══ พิมพ์ ══ */
    async function make(rows, tell) { return T.make(rows.map(job), tell); }
    function out() {
      if (frame) frame.remove(); const f = frame = D.createElement('iframe'); f.className = 'sc-frame'; f.title = 'ใบที่จะพิมพ์'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
      f.onload = () => setTimeout(() => { if (frame !== f) return; try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { A.toast('เปิดหน้าพิมพ์ไม่ได้ กด เปิด PDF แล้วพิมพ์จากหน้านั้น', true); } }, 400);
      f.src = last.url; D.body.append(f);
    }
    async function go(rows) {
      if (busy || !rows.length) return; busy = 'กำลังทำใบ 0/' + rows.length; paint();
      try {
        const r = await make(rows, (n, all) => { busy = 'กำลังทำใบ ' + n + '/' + all; top(now()); }), at = A.now(); drop();
        last = { url: G.URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' })), codes: rows.map((x) => x.code), sheets: r.sheets, at };
        last.codes.forEach((c) => { printed[c] = at; delete tick[c]; }); keep(); out();
      } catch (e) { A.toast(e.message || 'ทำใบไม่สำเร็จ', true); }
      busy = ''; paint();
    }
    /** ดูใบก่อนพิมพ์ / พิมพ์ซ้ำใบเดียว */
    async function look(c) {
      const r = now().rows.find((x) => x.code === c && x.can); if (!r) return; view = c;
      const odd = r.k === 'diff' ? '<p class="bad"><b>Best พิมพ์บนใบว่า ' + esc(r.page.sku.join(', ')) + '</b><br>แต่ออเดอร์นี้ในระบบไม่มีตัวนั้น เช็ก Tracking กับ tem ก่อนพิมพ์</p>' : '';
      const d = A.dlg('ใบ ' + esc(c), odd + '<div class="sc-row">' + btn('lbone', printed[c] ? 'พิมพ์ซ้ำใบนี้' : 'พิมพ์ใบนี้', ' data-c="' + esc(c) + '"', 'pri big') + '</div><div class="sc-tagv" id="g-view">กำลังวาดใบ</div>');
      try { const p = await T.show((await make([r])).bytes, 760); if (view !== c || !d.open || !$('g-view')) return; $('g-view').textContent = ''; p.forEach((x, i) => { x.setAttribute('role', 'img'); x.setAttribute('aria-label', 'แผ่น ' + (i + 1)); $('g-view').append(x); }); } catch (e) { if ($('g-view')) $('g-view').textContent = e.message || 'วาดใบไม่ได้'; }
    }

    const ACT = {
      lbgo: () => go(now().on), lbagain: () => { if (last) out(); }, lblook: (b) => look(b.dataset.c), lbone: (b) => { const r = now().rows.find((x) => x.code === b.dataset.c && x.can); A.close(); if (r) go([r]); },
      lbdiff: () => { now().rows.forEach((r) => { if (r.k === 'diff') tick[r.code] = true; }); paint(); },
      lbundo: () => { if (!last) return; last.codes.forEach((c) => { if (printed[c] === last.at) delete printed[c]; }); drop(); keep(); paint(); },
      lbclr: (b) => A.sure(b, () => { files = []; pages = []; tick = {}; drop(); if (frame) frame.remove(); frame = null; paint(); }),
      lbcopy: (b) => A.copy(b.dataset.t, 'คัดลอกแล้ว'), lbdemo: async () => { const { L } = await T.lib(), b = await G.ScanDemo.tags(db(), L); take([new File([b], 'ใบปะหน้า-ตัวอย่าง.pdf', { type: 'application/pdf' })]); },
    };
    $('g-in').addEventListener('change', () => { const l = Array.from($('g-in').files); $('g-in').value = ''; take(l); });
    ['dragover', 'dragleave', 'drop'].forEach((k) => $('v-tag').addEventListener(k, (e) => { e.preventDefault(); $('g-drop').classList.toggle('ov', k === 'dragover'); if (k === 'drop') take(e.dataTransfer.files); }));
    D.addEventListener('paste', (e) => { if (A.view === 'tag' && e.clipboardData && e.clipboardData.files.length) take(e.clipboardData.files); });
    $('g-list').addEventListener('change', (e) => {
      const i = e.target, c = i.dataset.c; if (c) tick[c] = i.checked; else if ('all' in i.dataset) now().rows.forEach((r) => { if (easy(r)) tick[r.code] = i.checked; }); else return;
      paint(); const z = Array.from($('g-list').querySelectorAll('input')).find((x) => (c ? x.dataset.c === c : 'all' in x.dataset)); if (z) z.focus();
    });
    return { paint, act: (n, b) => { if (!ACT[n]) return false; ACT[n](b); return true; } };
  }

  G.ScanTagTab = { create };
})(window);
