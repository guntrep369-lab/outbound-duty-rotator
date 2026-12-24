/**
 * @file team-tabs.js — แถบแท็บกับปุ่ม ⋯ ของหัวเพจบนมือถือ (จอ ≤ 640px) · จอใหญ่เห็นแท็บครบทุกตัวเหมือนเดิม
 *
 * เดิมแถบแท็บเลื่อนข้างได้ เห็นแค่ 3 ตัวแรก ที่เหลือไม่มีใครรู้ว่ามี — ตอนนี้ทุกแท็บอยู่ในจอเดียว ไม่ต้องปัด
 *   แท็บที่ใช้บ่อย + ปุ่ม "อื่นๆ ▾" (แท็บที่ใส่ data-more ในหน้า) → กดแล้วแผ่นเลือกหน้าเลื่อนขึ้นจากล่าง
 *   เปิดหน้าที่อยู่ในอื่นๆ อยู่ = ปุ่มขึ้นชื่อหน้านั้นแทนคำว่าอื่นๆ รู้ตลอดว่าอยู่หน้าไหน
 *   คนนี้เห็นไม่เกิน 4 แท็บ (พนักงานในคลังของใช้ ฯลฯ) = โชว์ครบ ไม่มีปุ่มอื่นๆ
 * หน้าไม่ต้องแก้การสลับแท็บ: กดช่องในแผ่น = กดแท็บตัวจริง · แท็บไหนเปิด / ซ่อน ดูจาก class active, hidden, display ของแท็บเอง
 *
 *   <nav class="mod-subnav"><button class="mod-tab" data-page="kpi" data-more>…
 *   TeamTabs.tools(box, title)   แผ่นรวมปุ่มใน box (ปุ่ม ⋯ ของหัวเพจ: ส่งออก / พิมพ์ / ลิงก์ …) — กดแล้วปิดแผ่นก่อน ค่อยกดปุ่มตัวจริง
 *   TeamTabs.plan(list)   list = [{id, more, off, on}] → {fold, more:[…], cur}
 */
(function (G) {
  'use strict';
  var doc = G.document, MAX = 4;
  var DOWN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /** ต้องพับไหม · แท็บไหนไปอยู่ในอื่นๆ · ตอนนี้อยู่หน้าที่พับไว้หรือเปล่า */
  function plan(list) {
    var see = list.filter(function (t) { return !t.off; }), more = see.filter(function (t) { return t.more; });
    var fold = see.length > MAX && more.length > 0;
    return { fold: fold, more: fold ? more : [], cur: fold ? more.filter(function (t) { return t.on; })[0] || null : null };
  }

  function isOff(b) { return b.hidden || b.style.display === 'none'; }
  /** ชื่อปุ่ม ไม่เอา emoji นำหน้า (มีรูปแทนแล้ว) — ปุ่มที่มีแต่สัญลักษณ์ (↻) ใช้ aria-label */
  function nameOf(b) {
    var t = (b.textContent || '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim();
    return t || b.getAttribute('aria-label') || (b.textContent || '').trim();
  }
  /** รูปของปุ่ม (TeamArt ใส่ไว้แล้ว) — ปุ่มที่ไม่มีรูปใช้สัญลักษณ์นำหน้าตัวเดิม ให้ชื่อทุกปุ่มตรงแนวกัน */
  function picOf(b) {
    var im = b.querySelector('img');
    if (im) return '<img src="' + esc(im.getAttribute('src')) + '" alt="">';
    var m = /^\s*([^\p{L}\p{N}\s]+)/u.exec(b.textContent || '');
    return m ? '<i aria-hidden="true">' + esc(m[1]) + '</i>' : '';
  }

  /* ── แผ่นเลือก เลื่อนขึ้นจากล่าง (ใช้ร่วมกันทั้งแท็บและปุ่ม ⋯) ── */
  var dlg = null, picks = [];
  function sheet(title, list, cls, cur) {
    if (!dlg) {
      dlg = doc.createElement('dialog');
      dlg.addEventListener('click', function (e) {
        if (e.target === dlg || e.target.closest('[data-mt-x]')) return dlg.close();
        var t = e.target.closest('[data-mt]');
        if (!t) return;
        var b = picks[+t.getAttribute('data-mt')];
        dlg.close();
        if (b) b.click();
      });
      doc.body.appendChild(dlg);
    }
    picks = list;
    dlg.className = 'mt-sheet no-print' + (cls ? ' ' + cls : '');
    dlg.setAttribute('aria-label', title);
    dlg.innerHTML = '<div class="mt-h"><b>' + esc(title) + '</b><button type="button" class="mt-x" data-mt-x aria-label="ปิด">✕</button></div>' +
      '<div class="mt-g">' + list.map(function (b, i) {
        return '<button type="button" class="mt-c" data-mt="' + i + '"' + (b === cur ? ' aria-current="page"' : '') + '>' + picOf(b) + '<span>' + esc(nameOf(b)) + '</span></button>';
      }).join('') + '</div>';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function titleOf(el) { var h = el.closest('.mod-head'), t = h && h.querySelector('h2'); return t ? t.textContent.trim() : ''; }

  /* ── แถบแท็บ ── */
  function fold(nav) {
    if (nav.__mt) return;
    nav.__mt = true;
    var more = doc.createElement('button'), sig = '';
    more.type = 'button'; more.className = 'mt-more'; more.hidden = true;
    more.setAttribute('aria-haspopup', 'dialog');
    nav.appendChild(more);
    function tabs() { return [].slice.call(nav.querySelectorAll('.mod-tab[data-page]')); }
    function look() {
      return plan(tabs().map(function (b) {
        return { id: b.getAttribute('data-page'), b: b, more: b.hasAttribute('data-more'), off: isOff(b), on: b.classList.contains('active') };
      }));
    }
    function sync() {
      var p = look(), name = p.cur ? nameOf(p.cur.b) : 'อื่นๆ', s = [p.fold, name, !!p.cur].join('|');
      if (s === sig) return;                 // ตัวเฝ้าเห็นการแก้ของตัวเองด้วย — เหมือนเดิมต้องไม่แตะอะไร
      sig = s;
      nav.classList.toggle('mt-fold', p.fold);
      more.hidden = !p.fold;
      more.classList.toggle('on', !!p.cur);
      more.innerHTML = '<span>' + esc(name) + '</span>' + DOWN;
      more.setAttribute('aria-label', p.cur ? name + ' — เปลี่ยนไปหน้าอื่น' : 'หน้าอื่นๆ');
    }
    more.addEventListener('click', function () {
      var p = look(), t = titleOf(nav);
      sheet((t ? t + ' · ' : '') + 'อื่นๆ', p.more.map(function (x) { return x.b; }), '', p.cur && p.cur.b);
    });
    sync();
    if (G.MutationObserver) new G.MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  }

  /** ปุ่ม ⋯ ของหัวเพจ — box = กล่องที่ปุ่มตัวจริงอยู่ (ปุ่ม ⋯ เองกับช่องเลือกไฟล์ไม่นับ) */
  function tools(box, title) {
    var list = [].filter.call(box.querySelectorAll('button,a'), function (b) { return !isOff(b) && !b.classList.contains('mt-dots'); });
    var t = title || titleOf(box);
    if (list.length) sheet(t || 'ตัวเลือก', list, 'mt-list');
  }

  var css = doc.createElement('style');
  css.textContent =
    '.mt-more,.mt-dots{display:none}' +
    // แท็บที่หน้าซ่อนไว้ตามสิทธิ์ต้องหายจริงทุกจอ — .mod-tab / .mod-subnav ตั้ง display:flex ไว้ ทับ hidden ของเบราว์เซอร์ (เติมน้ำมัน: พนักงานเคยเห็นแท็บหัวหน้าที่กดไม่ไป)
    '.mod-subnav[hidden],.mod-tab[hidden]{display:none!important}' +
    '.mod-head:has(>.mod-subnav[hidden]){padding-bottom:10px}' +
    '@media screen and (max-width:640px){' +
      // แท็บกว้างตามชื่อ แล้วแบ่งที่ว่างเท่าๆ กันจนเต็มจอ · มือถือไม่มีรูป (รูปอยู่ในแผ่นอื่นๆ)
      '.mod-head .mod-subnav{gap:0;margin:2px -12px 0;padding:0 4px;overflow-x:hidden}' +
      '.mod-head .mod-tab,.mod-head .mt-more{flex:1 1 auto;justify-content:center;min-width:0;min-height:44px;padding:0 5px;font-size:14px}' +
      '.mod-head .mod-tab .ta-tab{display:none}' +
      '.mod-subnav.mt-fold .mod-tab[data-more]{display:none}' +
      '.mt-more:not([hidden]){display:inline-flex;align-items:center;gap:3px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;' +
        'color:var(--wms-muted);font-family:var(--wms-font);font-weight:500;white-space:nowrap;cursor:pointer}' +
      '.mt-more span{overflow:hidden;text-overflow:ellipsis}.mt-more svg{flex-shrink:0}' +
      '.mt-more.on,.mod-head .mod-tab.active{color:var(--wms-primary-dark);font-weight:700}.mt-more.on{border-bottom-color:var(--wms-primary)}' +
      'html .mt-dots{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:44px;height:44px;margin-right:-8px;padding:0;border:0;border-radius:12px;' +
        'background:none;color:var(--wms-text);font:700 20px/1 var(--wms-font);cursor:pointer}' +
      '[data-tools]>:is(button,a,input):not(.mt-dots){display:none!important}' +
    '}' +
    '.mt-more:focus-visible,.mt-dots:focus-visible,.mt-c:focus-visible,.mt-x:focus-visible{outline:2px solid var(--wms-primary);outline-offset:-2px}' +
    '.mt-sheet{position:fixed;inset:auto 0 0 0;width:100%;max-width:520px;max-height:82vh;margin:0 auto;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;border:0;border-radius:20px 20px 0 0;' +
      'padding:10px 14px calc(18px + env(safe-area-inset-bottom));background:var(--wms-surface);color:var(--wms-text);font-family:var(--wms-font);box-shadow:0 -10px 40px rgba(15,23,42,.25)}' +
    '.mt-sheet[open]{animation:mt-up .22s cubic-bezier(.2,.9,.3,1)}' +
    '.mt-sheet::backdrop{background:rgba(15,23,42,.5)}' +
    '.mt-h{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;font-size:15px}' +
    '.mt-x{width:44px;height:44px;margin-right:-8px;border:0;border-radius:12px;background:none;color:var(--wms-muted);font-size:16px;cursor:pointer}' +
    '.mt-g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px}' +
    '.mt-c{display:flex;align-items:center;gap:10px;min-height:60px;padding:8px 12px;border:1.5px solid transparent;border-radius:14px;background:var(--wms-surface2);color:var(--wms-text);' +
      'font:600 14.5px/1.35 var(--wms-font);text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.mt-c:hover,.mt-c:active{border-color:var(--wms-border2)}' +
    '.mt-c[aria-current]{border-color:var(--wms-primary);background:var(--wms-primary-light);color:var(--wms-primary-dark)}' +
    '.mt-c img,.mt-c i{width:34px;height:34px;object-fit:contain;flex-shrink:0}' +
    '.mt-c i{display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:19px}' +
    // ⋯ = รายการปุ่มเต็มแถว
    '.mt-list .mt-g{grid-template-columns:1fr;gap:6px}.mt-list .mt-c{min-height:52px;font-size:15px}.mt-list .mt-c img,.mt-list .mt-c i{width:26px;height:26px}' +
    '@keyframes mt-up{from{transform:translateY(100%)}to{transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.mt-sheet[open]{animation:none}}' +
    '@media print{.mt-sheet{display:none!important}}';
  (doc.head || doc.documentElement).appendChild(css);

  function start() {
    [].forEach.call(doc.querySelectorAll('.mod-head .mod-subnav'), fold);
    // หมุนจอ / ขยายหน้าต่างจนเป็นจอใหญ่ — แผ่นที่เปิดค้างอยู่ปิดไปด้วย
    var mq = G.matchMedia && G.matchMedia('(min-width:1024px)');
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (mq.matches && dlg && dlg.open) dlg.close(); });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();

  G.TeamTabs = { plan: plan, tools: tools, fold: fold, MAX: MAX };
})(window);
