/**
 * @file team-shell.js — เมนูข้างซ้ายของแอปทีม หน้าตาเดียวกับเมนู WMS (.sysbar ใน wms-theme.css)
 *
 * แอปทีมเป็นแอปแยกจาก WMS จึงไม่ใช้ wms-shell.js / wms-modules.js (เมนูนั้นคือหน้าของ WMS)
 * แต่ใช้ CSS ชุดเดียวกัน: จอคอมเป็นแถบน้ำเงินเข้มกว้าง 240px สูงเต็มจอ จอมือถือกลายเป็นแถบบน
 *
 * หน้าในแอปทีมวางโครงแบบเดียวกับหน้า WMS:
 *   <div class="wms-shell"><div data-team-bar></div><div class="wms-main">…</div></div>
 * แล้วเรียก TeamShell.mount({...}) — team-gate.js เรียกให้ในหน้าตารางกะ / สมุดกะ
 * หน้าแรกแอปทีม (team/index.html) เรียกเองเพราะไม่ได้ใช้ team-gate.js
 *
 * window.TeamShell
 *   mount(opts)  วาดเมนูลงทุก [data-team-bar] (เรียกซ้ำได้ เช่นเปลี่ยนแท็บ / รู้ชื่อคนแล้ว)
 *     opts.base     ที่อยู่โฟลเดอร์แอปทีม (…/team/) ลิงก์ทุกตัวคิดจากตรงนี้
 *     opts.q        '?team=demo' ในโหมดซ้อม ไว้ต่อท้ายลิงก์
 *     opts.active   home | roster | shiftlog | team | setup
 *     opts.name / opts.roleLabel / opts.role   คนที่ล็อกอิน (ว่าง = ยังไม่รู้ ไม่ขึ้นแถวล่าง)
 *     opts.head     หัวหน้า → มีเมนูตั้งค่า
 *     opts.demo / opts.offline   ป้ายใต้ชื่อ
 *     opts.requests จำนวนคำขอเข้าทีมที่รออนุมัติ (ตัวเลขบนเมนูทีม)
 *     opts.onSignOut  กดปุ่ม "ออก"
 *     opts.inPage   หน้าแรกแอปทีม: เมนูวันนี้ / ทีม / ตั้งค่า เป็นแท็บในหน้า (#home #team #setup) ไม่โหลดหน้าใหม่
 *   refresh()    วาดใหม่ถ้าเลขงานค้างในสมุดกะเปลี่ยน — หน้าตารางกะ / สมุดกะ เรียกหลังเก็บข้อมูลในเครื่อง
 *   openCount(raw?)  งานค้างในสมุดกะจากข้อมูลในเครื่อง {n, oldest}
 *   icon(name, cls)  ไอคอนเส้น (lucide) ชุดเดียวกับเมนู ไว้ใช้หัวหน้า
 */
(function (G) {
  'use strict';

  var doc = G.document;
  var ICON = {
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M8 2v4"/><path d="M17 14h-6"/><path d="M13 18H7"/><path d="M7 14h.01"/><path d="M17 18h.01"/>',
    notebook: '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  };
  // งาน (หน้า) ขึ้นก่อน แล้วค่อยเรื่องของทีม — เส้นคั่นระหว่างสองกลุ่ม
  var ITEMS = [
    { id: 'home', label: 'วันนี้', icon: 'sun', tip: 'ใครเข้ากะ · ใครลา · งานค้าง · ออเดอร์วันนี้' },
    { id: 'roster', label: 'ตารางกะ', icon: 'calendar', page: 'roster/', tip: 'กะ · คาบ · วันลา · OS เสริม · KPI' },
    { id: 'shiftlog', label: 'สมุดกะ', icon: 'notebook', page: 'shiftlog/', tip: 'งานค้าง · ส่งต่อกะ · งานเสร็จ · OT' },
    { sep: true },
    { id: 'team', label: 'สมาชิกทีม', icon: 'users', hash: '#team', tip: 'อนุมัติคนเข้าทีม · สิทธิ์' },
    { id: 'setup', label: 'ตั้งค่า', icon: 'settings', hash: '#setup', head: true, tip: 'ยกข้อมูลเดิม · รหัสหน้า HR / Logis' },
  ];
  var DATA_KEY = 'wms:team:roster';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(name, cls) {
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || '') + '</svg>';
  }
  function pd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  /** งานค้างในสมุดกะ — นับจากข้อมูลในเครื่อง (หน้าตารางกะ / สมุดกะเก็บไว้ทุกครั้งที่ซิงก์) */
  function openCount(raw) {
    var n = 0, oldest = '';
    try {
      var d = JSON.parse(raw !== undefined ? raw : G.localStorage.getItem(DATA_KEY) || 'null');
      var log = (d && d.shiftLog) || {};
      for (var id in log) {
        var e = log[id];
        if (!e || typeof e !== 'object' || !e.open || e.kind === 'ack') continue;
        n++;
        if (e.date && (!oldest || e.date < oldest)) oldest = String(e.date);
      }
    } catch (x) {}
    return { n: n, oldest: oldest };
  }
  function ageDays(oldest, now) {
    if (!oldest) return 0;
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((t - pd(oldest)) / 86400000));
  }

  function badge(n, cls, tip) {
    return n ? '<b class="sysmod-badge' + (cls ? ' ' + cls : '') + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + (n > 99 ? '99+' : n) + '</b>' : '';
  }

  function html(o) {
    var base = o.base || './', q = o.q || '', logo = o.logo || new URL('../wms-logo.png', base).href;
    var oc = openCount(), age = ageDays(oc.oldest, new Date());
    drawn = oc.n + '/' + (age >= 2);
    var rows = ITEMS.map(function (it) {
      if (it.sep) return '<div class="tsh-sep" role="separator"></div>';
      if (it.head && !o.head) return '';
      // หน้าแรกแอปทีม: วันนี้ / ทีม / ตั้งค่า เป็นแท็บในหน้า สลับด้วย # ไม่โหลดหน้าใหม่
      var href = it.page ? base + it.page + q : o.inPage ? '#' + it.id : base + q + (it.hash || '');
      var b = it.id === 'team' ? badge(o.head ? o.requests : 0, '', 'รออนุมัติเข้าทีม') :
        it.id === 'shiftlog' ? badge(oc.n, age >= 2 ? 'old' : '', 'งานค้างในสมุดกะ ' + oc.n + ' รายการ' + (age ? ' · เก่าสุดค้างมา ' + age + ' วัน' : '')) : '';
      var on = it.id === o.active;
      var attrs = on ? 'class="sysmod active" aria-current="page"' : 'class="sysmod" href="' + esc(href) + '"';
      return '<a ' + attrs + ' data-mod="' + it.id + '" title="' + esc(it.tip) + '">' + icon(it.icon, 'sysmod-ic') + '<span>' + esc(it.label) + '</span>' + b + '</a>';
    }).join('');
    var chips = (o.demo ? '<span class="tsh-chip" title="ข้อมูลอยู่ในเครื่องนี้เท่านั้น">ซ้อม</span>' : '') +
      (o.offline ? '<span class="tsh-chip off" title="ใช้สิทธิ์ที่จำไว้ในเครื่องนี้ แก้แล้วเก็บในเครื่อง ต่อเน็ตได้แล้วส่งขึ้นเอง">ออฟไลน์</span>' : '') +
      (o.role === 'viewer' ? '<span class="tsh-chip ro">ดูอย่างเดียว</span>' : '');
    var who = o.name ? (o.name + (o.roleLabel ? ' · ' + o.roleLabel : '')) : '';
    return '<div class="sysbar-brand" title="Outbound Team — แอปของทีม Outbound">' +
        '<img class="sysbar-logo" src="' + esc(logo) + '" alt="" width="26" height="26">' +
        '<div class="sysbar-title">Outbound <span class="sysbar-by">Team</span></div></div>' +
      '<nav class="sysbar-mods">' + rows + '</nav>' +
      (who || chips ? '<div class="sysbar-user"><span class="sysbar-user-name" title="' + esc(who) + '">' + esc(who) + '</span>' + chips +
        (o.onSignOut ? '<button type="button" class="sysbar-signout" data-tsh="out">ออก</button>' : '') + '</div>' : '');
  }

  var css = doc.createElement('style');
  css.textContent =
    // ที่ว่างของเมนูก่อนวาด — ขนาดเดียวกับ [data-wms-shell] เนื้อหาจะได้ไม่กระตุกตอนเมนูขึ้น
    // วาดแล้ว (.sysbar) ใช้ขนาดของเมนูเอง — มือถือเมนูสูงกว่า 52px (ชื่อ + แถบเมนูสองแถว) ถ้าล็อกไว้จะทับเนื้อหา
    '[data-team-bar]{view-transition-name:wms-menu}' +
    '[data-team-bar]:not(.sysbar){background:#0F172A;flex-shrink:0;height:52px}' +
    // เส้นคั่น: มือถือเป็นเส้นตั้งในแถบเมนู จอคอมเป็นเส้นนอนในเมนูข้าง
    '.tsh-sep{flex-shrink:0;width:1px;align-self:stretch;background:#1E293B;margin:4px}' +
    '@media (min-width:1024px){[data-team-bar]:not(.sysbar){width:240px;height:100vh}.tsh-sep{width:auto;height:1px;align-self:auto;margin:8px 10px}}' +
    '.tsh-chip{flex-shrink:0;border-radius:999px;padding:1px 7px;font-size:11px;font-weight:600;background:#FEF3C7;color:#92400E!important}' +
    '.tsh-chip.off{background:#7F1D1D;color:#FEE2E2!important}' +
    '.tsh-chip.ro{background:#334155;color:#E2E8F0!important}' +
    '@media print{[data-team-bar]{display:none!important}}';
  (doc.head || doc.documentElement).appendChild(css);

  var last = null, drawn = '';
  /** เลขงานค้างเปลี่ยนไหม — เปลี่ยนค่อยวาดเมนูใหม่ (หน้าตารางกะ / สมุดกะ เรียกทุกครั้งที่เก็บข้อมูลในเครื่อง) */
  function refresh() {
    if (!last) return;
    var oc = openCount();
    if (oc.n + '/' + (ageDays(oc.oldest, new Date()) >= 2) !== drawn) mount();
  }
  function mount(o) {
    last = o = o || last || {};
    [].forEach.call(doc.querySelectorAll('[data-team-bar]'), function (slot) {
      slot.className = 'sysbar no-print';
      slot.setAttribute('role', 'complementary');
      slot.innerHTML = html(o);
      // มือถือเมนูเป็นแถบเลื่อนข้าง — หน้าที่อยู่ต้องเห็น (สมาชิกทีม / ตั้งค่า อยู่ท้ายแถบ)
      var on = slot.querySelector('.sysmod.active');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      var out = slot.querySelector('[data-tsh=out]');
      if (out) out.onclick = function () { out.disabled = true; Promise.resolve(o.onSignOut()).then(function () { out.disabled = false; }, function () { out.disabled = false; }); };
    });
  }

  // ⓘ ข้างชื่อหน้า (wms-theme.css) — ใน WMS wms-shell.js เป็นคนเปิด/ปิด แอปทีมไม่ได้โหลดตัวนั้น
  doc.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.mod-info');
    var head = btn && btn.closest('.mod-title');
    if (!head) return;
    btn.setAttribute('aria-expanded', String(head.classList.toggle('info-open')));
  });
  // หน้าตารางกะ / สมุดกะ บันทึกข้อมูล (งานค้างเปลี่ยน) หรืออีกแท็บบันทึก → เลขบนเมนูตามทัน
  G.addEventListener('storage', function (e) { if (e.key === DATA_KEY) refresh(); });

  G.TeamShell = { mount: mount, refresh: refresh, openCount: openCount, html: html, icon: icon };
})(window);
