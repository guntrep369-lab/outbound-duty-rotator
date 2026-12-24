/**
 * @file pts-ui.js — การ์ด "แต้มของฉัน" (แต้มลงข้อมูล + พาสปอร์ต) ใช้ทั้งหน้าวันนี้ (team/index.html) และร้านแลกแต้ม (skill/shop.html)
 *   TeamPtsUI.card(o) → HTML · o = {w: TeamPts.wallet(…), cfg, emp, R (ตารางกะในเครื่อง), now, base ('' | '../'), q ('?team=demo'), shop: true = มีปุ่มไปร้าน}
 *   แต้มใหญ่ = ใช้ได้ (แต้มทั้งหมด − ที่จองรอหัวหน้า) · วันนี้ได้อะไร / ยังได้อะไรอีก (แตะไปสมุดกะ) · แต้มลงข้อมูลเดือนนี้เทียบเพดาน · ของชิ้นถัดไป
 * มี team-grow.js = แถบน้องกล่องโตตามแต้ม · ไม่มีลำดับ ไม่เทียบกับคนอื่น · โหลดต่อจาก pts.js (+ team-art.js ถ้ามี — รูปของรางวัล)
 */
(function (G) {
  'use strict';
  var doc = G.document;
  var CSS = '' +
    '.pc{border:1px solid var(--wms-border);border-radius:14px;background:var(--wms-surface);padding:12px 14px;margin-bottom:12px}' +
    '.pc-top{display:flex;align-items:center;gap:12px}' +
    '.pc-n{flex:none;min-width:86px;text-align:center;border-radius:12px;padding:6px 10px;background:#3C3489;color:#fff}' +
    '.pc-n b{display:block;font-size:28px;line-height:1.1;font-variant-numeric:tabular-nums}' +
    '.pc-n small{font-size:11px;opacity:.9}' +
    '.pc-r{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:var(--wms-muted)}' +
    '.pc-r b{color:var(--wms-text)}' +
    '.pc-nx{display:flex;align-items:center;gap:6px;color:var(--wms-text);font-size:13px}' +
    '.pc-nx img{width:28px;height:28px;object-fit:contain;flex:none}' +
    '.pc-bar{height:8px;border-radius:999px;background:var(--wms-surface2,#EEF2F7);overflow:hidden;margin-top:2px}' +
    '.pc-bar i{display:block;height:100%;border-radius:999px;background:#7F77DD}' +
    '.pc-bar.full i{background:#047857}' +
    '.pc-day{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center;font-size:12px;color:var(--wms-muted)}' +
    '.pc-c{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:4px 10px;font-size:12.5px;font-weight:600;text-decoration:none;white-space:nowrap}' +
    '.pc-c.got{background:#ECFDF5;color:#047857}' +
    '.pc-c.zero{background:var(--wms-surface2,#F1F5F9);color:var(--wms-muted);font-weight:500}' +
    '.pc-c.left{border:1.5px dashed #7F77DD;color:#3C3489;background:transparent;min-height:32px}' +
    'a.pc-c.left:active,a.pc-c.left:hover{background:#EEEDFE}' +
    '.pc-go{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:10px;min-height:44px;border-radius:10px;background:var(--wms-primary);color:#fff;font-weight:700;font-size:14px;text-decoration:none}' +
    'html.tm-dark .pc-n{background:#4F46E5}' +
    'html.tm-dark .pc-c.got{background:#12302B;color:#34D399}' +
    'html.tm-dark .pc-c.left{color:#CECBF6;border-color:#AFA9EC}' +
    'html.tm-dark a.pc-c.left:active,html.tm-dark a.pc-c.left:hover{background:#26215C}' +
    'html.tm-dark .pc-go{background:#4F46E5}';

  function css() {
    if (!doc || doc.getElementById('pc-css')) return;
    var s = doc.createElement('style'); s.id = 'pc-css'; s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function art(id) {
    var TA = G.TeamArt, n = TA && TA.rewardArt ? TA.rewardArt(id) : '';
    return n ? '<img src="' + esc(TA.url(n)) + '" alt="" decoding="async" onerror="this.remove()">' : '🎁';
  }

  /** ชิ้นถัดไปที่ยังแลกไม่ได้ (ถูกสุด) · ไม่มี = แลกได้ทุกอย่าง */
  function nextItem(cfg, use) {
    return cfg.rewards.filter(function (r) { return r.on && r.cost > use; }).sort(function (a, b) { return a.cost - b.cost; })[0] || null;
  }

  function card(o) {
    css();
    var P = G.TeamPts, cfg = o.cfg, A = cfg.auto, now = o.now || new Date(), base = o.base || '', q = o.q || '';
    var row = o.w.st.people.filter(function (r) { return r.name === o.emp; })[0];
    if (!row) return '';
    var t = P.today(cfg, o.w.ev, o.R && o.R.shiftLog, o.emp, P.mine(o.R, o.emp, now), o.w.defs, now, P.mine(o.R, o.emp, now, 1));
    var nx = nextItem(cfg, row.use), ok = cfg.rewards.filter(function (r) { return r.on && r.cost <= row.use; }).sort(function (a, b) { return b.cost - a.cost; })[0];
    var log = base + 'shiftlog/' + q;
    var got = t.got.map(function (s) {
      var lab = P.KINDS[s.k] || s.k;
      return s.pts ? '<span class="pc-c got">' + esc(lab) + ' +' + s.pts + '</span>'
        : '<span class="pc-c zero">' + esc(lab) + ' · ' + (s.why === 'late' ? 'ลงช้า 0' : s.why === 'void' ? 'ยกเลิก' : 'เต็มเดือน') + '</span>';
    }).join('');
    var left = t.left.map(function (x) {
      var ic = x.k === 'close' ? '🏁 ' : x.k === 'orders' ? '📦 ' : '⏱ ';
      return '<a class="pc-c left" href="' + esc(log + (x.k === 'ot' ? '#ot' : '')) + '">' + ic + esc(x.label) + ' +' + x.pts + '</a>';
    }).join('');
    var cap = A.cap > 0 ? Math.min(100, Math.round(t.month / A.cap * 100)) : 0;
    return '<div class="pc" aria-label="แต้มของฉัน">' +
      '<div class="pc-top"><div class="pc-n"><b>' + row.use + '</b><small>แต้มใช้ได้</small></div><div class="pc-r">' +
        (row.hold ? '<span>มี <b>' + row.pts + '</b> · จองรอหัวหน้า <b>' + row.hold + '</b></span>' : '') +
        (nx ? '<span class="pc-nx">' + art(nx.id) + '<span>อีก <b>' + (nx.cost - row.use) + '</b> แต้ม ได้' + esc(nx.name) + '</span></span>' : '') +
        (ok ? '<span class="pc-nx">' + art(ok.id) + '<span>แลก<b>' + esc(ok.name) + '</b>ได้แล้ว</span></span>' : '') +
        (A.cap > 0 ? '<span>แต้มลงข้อมูลเดือนนี้ <b>' + t.month + ' / ' + A.cap + '</b>' + (t.full ? ' · เต็มแล้ว 🎉' : '') + '</span>' +
          '<span class="pc-bar' + (t.full ? ' full' : '') + '" role="progressbar" aria-label="แต้มลงข้อมูลเดือนนี้" aria-valuemin="0" aria-valuemax="' + A.cap + '" aria-valuenow="' + Math.min(t.month, A.cap) + '"><i style="width:' + cap + '%"></i></span>' : '') +
      '</div></div>' +
      (got || left ? '<div class="pc-day">' + (got ? '<span>วันนี้</span>' + got : '') + (left ? '<span>ยังได้อีก</span>' + left : '') + '</div>' : '') +
      (G.TeamGrow ? G.TeamGrow.row(row.earned) : '') +
      (o.shop ? '<a class="pc-go" href="' + esc(base + 'skill/shop.html' + q) + '">🛒 ร้านแลกแต้ม</a>' : '') +
      '</div>';
  }

  G.TeamPtsUI = { card: card, css: css, nextItem: nextItem };
})(typeof window !== 'undefined' ? window : globalThis);
