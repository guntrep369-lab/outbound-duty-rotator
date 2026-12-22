/**
 * team-art.js — รูปของแอปทีม (public/team/art/*.webp · ทำจาก Higgsfield ใช้น้องกล่องตัวเดิมเป็นแบบ)
 *
 * ทุกรูปเป็นของประดับ — โหลดไม่ขึ้นก็ซ่อนตัวเอง (หรือใช้รูปเดิมแทน) หน้ายังใช้ได้เหมือนเดิม
 * หน้าทำงานยังแน่นแบบ Excel: รูปอยู่ที่หน้าว่าง หัวหน้า สถานะ หน้าคนนอก และรูปส่ง LINE เท่านั้น
 *
 * TeamArt.url(name)              ที่อยู่รูป art/<name>.webp (นับจากที่อยู่ของไฟล์นี้ ใช้ได้ทุกหน้า)
 * TeamArt.img(name, cls, fb)     <img> — fb = รูปเดิมถ้าโหลดไม่ขึ้น ไม่ส่งก็ลบตัวเองทิ้ง
 * TeamArt.empty(name, html)      กล่องหน้าว่าง: รูปน้องกล่อง + ข้อความ
 * TeamArt.medal(acc, partial)    เหรียญความแม่นยำ (ส่งถูก) — ข้อมูลยังไม่ครบไม่ได้เหรียญ
 * TeamArt.load(src)              โหลดรูปไว้วาดลง canvas (ไม่ขึ้นใน 4 วิ = null)
 * TeamArt.band(c, im, x, y, w, h) แถบหัวรูปส่ง LINE — คืนความกว้างของรูปที่วาด
 * TeamArt.tabIcons(doc, page)    รูปหน้าชื่อแท็บแทน emoji (TABS) — โหลดไฟล์นี้แล้วทำเอง
 */
(function (G) {
  var doc = G.document;
  var script = doc && doc.currentScript;
  var BASE = script && script.src ? new URL('art/', script.src).href : 'art/';

  /** รูปทั้งหมดของแอป — เทสต์เช็คว่าไฟล์มีจริงทุกชื่อ */
  var NAMES = [
    'ic-roster', 'ic-shiftlog', 'ic-today', 'ic-team', 'ic-setup',
    'empty-periods', 'empty-people', 'empty-holidays', 'empty-log', 'empty-month', 'empty-ot', 'empty-problem', 'err-clean',
    'st-saved', 'st-offline', 'st-sync', 'st-locked',
    'badge-gold', 'badge-silver', 'badge-bronze',
    'hr-banner', 'logis-banner', 'line-week', 'line-month',
    // คลังของใช้ (store/)
    'ic-store', 'st-count', 'st-counted', 'st-delivery', 'st-reorder', 'st-promo', 'st-cpo-wait', 'empty-shelf', 'empty-tools', 'empty-po',
    // ไอคอนแท็บ (TABS ด้านล่าง)
    'tab-leave', 'tab-cycle', 'tab-clock', 'tab-holiday', 'tab-kpi', 'tab-day', 'tab-chart', 'tab-target', 'tab-report', 'tab-megaphone',
    'tab-move', 'tab-tools', 'tab-cart', 'tab-history', 'tab-medal', 'tab-points', 'tab-gift', 'tab-week', 'tab-fuel', 'tab-list', 'tab-print', 'tab-people',
  ];

  /* ไอคอนแท็บ — แทน emoji หน้าชื่อแท็บ (.mod-tab[data-page]) ทุกหน้าของแอปทีม
     หน้า = data-page ของ <script team-gate.js> · ชื่อแท็บ = data-page ของปุ่ม
     รูปโหลดไม่ขึ้นก็คืน emoji เดิม หน้าตาเหมือนก่อนเปลี่ยน */
  var TABS = {
    roster:   { schedule: 'ic-roster', employees: 'tab-people', leave: 'tab-leave', periods: 'tab-cycle', shifts: 'tab-clock', holidays: 'tab-holiday', kpi: 'tab-kpi' },
    shiftlog: { log: 'ic-shiftlog', day: 'tab-day', month: 'tab-chart', err: 'tab-target', rep: 'tab-report', req: 'tab-megaphone' },
    store:    { stock: 'ic-store', move: 'tab-move', eq: 'tab-tools', order: 'tab-cart', log: 'tab-history', month: 'tab-chart' },
    skill:    { grid: 'tab-medal', log: 'tab-points', reward: 'tab-gift', week: 'tab-week', setup: 'ic-setup' },
    fuel:     { over: 'tab-fuel', list: 'tab-list', doc: 'tab-print', set: 'ic-setup', log: 'tab-history' },
  };
  /** emoji / สัญลักษณ์หน้าชื่อแท็บ (ตัดจนถึงตัวอักษรหรือตัวเลขตัวแรก) */
  var LEAD = /^\s*[^\s\p{L}\p{N}]+\s*/u;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function url(name) { return BASE + name + '.webp'; }

  function img(name, cls, fallback) {
    var err = fallback ? "this.onerror=null;this.src='" + esc(fallback) + "'" : 'this.remove()';
    return '<img' + (cls ? ' class="' + esc(cls) + '"' : '') + ' src="' + esc(url(name)) + '" alt="" decoding="async" onerror="' + err + '">';
  }

  /** html = ข้อความที่หน้าเตรียมเอง (escape แล้ว) — บรรทัดแรกตัวหนาถ้าใส่ <b> */
  function empty(name, html, cls) {
    return '<div class="ta-empty' + (cls ? ' ' + esc(cls) : '') + '">' + img(name, 'ta-empty-art') + '<div class="ta-empty-t">' + html + '</div></div>';
  }

  /* เหรียญ: ส่งถูก ≥ 99.9% ทอง · ≥ 99.5% เงิน · ≥ 99% ทองแดง
     partial (ยังมีกะไม่ตอบ / วันไม่กรอกออเดอร์) ไม่ได้เหรียญ — ไปเติมช่องเหลืองก่อน ตัวเลขถึงเชื่อได้ */
  var MEDALS = [['gold', 99.9, 'ทอง'], ['silver', 99.5, 'เงิน'], ['bronze', 99, 'ทองแดง']];
  function medal(acc, partial) {
    if (typeof acc !== 'number' || isNaN(acc) || partial) return null;
    for (var i = 0; i < MEDALS.length; i++) {
      if (acc >= MEDALS[i][1]) return { id: MEDALS[i][0], min: MEDALS[i][1], label: MEDALS[i][2], img: 'badge-' + MEDALS[i][0] };
    }
    return null;
  }
  /** <img> เหรียญ + title บอกเกณฑ์ · ไม่ได้เหรียญ = '' */
  function medalImg(acc, partial, cls) {
    var m = medal(acc, partial);
    if (!m) return '';
    return img(m.img, cls || 'ta-medal').replace('<img ', '<img title="เหรียญ' + m.label + ' — ส่งถูก ' + m.min + '% ขึ้นไป" ');
  }

  function load(src, ms) {
    return new Promise(function (ok) {
      if (typeof G.Image !== 'function') return ok(null);
      var im = new G.Image(), t = setTimeout(function () { ok(null); }, ms || 4000);
      im.onload = function () { clearTimeout(t); ok(im.naturalWidth || im.width ? im : null); };
      im.onerror = function () { clearTimeout(t); ok(null); };
      im.src = src;
    });
  }

  /* แถบหัวรูป: รูปสูงเท่าแถบชิดซ้าย (น้องกล่องอยู่ซ้ายของรูป) ที่เหลือยืดคอลัมน์ขวาสุดของรูปต่อจนเต็ม
     — รูปมีพื้นไล่สีเรียบ ๆ ทางขวา ยืดต่อแล้วไม่เห็นรอยต่อ ไม่ต้องอ่านสีพิกเซล */
  function band(c, im, x, y, w, h) {
    var iw = Math.min(w, Math.round(h * im.width / im.height));
    c.drawImage(im, x, y, iw, h);
    if (w > iw) c.drawImage(im, im.width - 2, 0, 2, im.height, x + iw - 1, y, w - iw + 1, h);
    return iw;
  }

  // หน้าตากลาง — ใช้ตัวแปร --wms-* ที่ทุกหน้าโหลด (โหมดมืดตามเอง)
  if (doc && doc.head && !doc.getElementById('ta-css')) {
    var css = doc.createElement('style');
    css.id = 'ta-css';
    css.textContent =
      '.ta-empty{display:flex;align-items:center;gap:14px;padding:12px 14px;color:var(--wms-muted,#64748B);font-size:13px;line-height:1.55;text-align:left;white-space:normal}' +
      '.ta-empty-art{width:92px;height:92px;object-fit:contain;flex-shrink:0}' +
      '.ta-empty-t b{display:block;font-size:14px;color:var(--wms-text,#0F172A)}' +
      '.ta-empty.sm .ta-empty-art{width:64px;height:64px}' +
      '.ta-medal{width:30px;height:30px;object-fit:contain;vertical-align:middle;margin-left:6px}' +
      // 24px ยังไม่ทำให้แถบสูงขึ้น (ลบขอบบนล่างออก 4px) · มือถือ 20px
      '.ta-tab{width:24px;height:24px;object-fit:contain;flex-shrink:0;margin:-4px 0;transition:transform .15s}' +
      '.mod-tab:hover .ta-tab{transform:translateY(-1px) scale(1.06)}' +
      '@media (max-width:640px){.ta-tab{width:20px;height:20px;margin:-2px 0}}' +
      '@media (prefers-reduced-motion:reduce){.ta-tab{transition:none}.mod-tab:hover .ta-tab{transform:none}}' +
      '@media print{.ta-empty-art,.ta-medal,.ta-tab{display:none}}';
    doc.head.appendChild(css);
  }

  function pageOf(d) {
    var s = d.querySelector('script[data-page]');
    return s ? s.getAttribute('data-page') : '';
  }

  /** ใส่รูปหน้าแท็บแทน emoji — เรียกซ้ำได้ (แท็บที่มีรูปแล้วข้าม) · คืนจำนวนแท็บที่ใส่รูปรอบนี้ */
  function tabIcons(d, page) {
    d = d || doc;
    if (!d || typeof d.querySelectorAll !== 'function') return 0;
    var map = TABS[page || pageOf(d)];
    if (!map) return 0;
    var n = 0;
    [].forEach.call(d.querySelectorAll('.mod-tab[data-page]'), function (b) {
      var name = map[b.getAttribute('data-page')], t = b.firstChild;
      if (!name || b.querySelector('.ta-tab') || !t || t.nodeType !== 3) return;
      var m = t.nodeValue.match(LEAD), emo = m ? m[0].trim() : '';
      if (m) t.nodeValue = t.nodeValue.slice(m[0].length);
      var im = d.createElement('img');
      im.className = 'ta-tab';
      im.alt = '';
      im.decoding = 'async';
      im.onerror = function () { im.onerror = null; if (im.parentNode) im.parentNode.replaceChild(d.createTextNode(emo), im); };
      im.src = url(name);
      b.insertBefore(im, t);
      n++;
    });
    return n;
  }

  // แท็บอยู่ก่อนสคริปต์นี้ (ตารางกะ / สมุดกะ) ใส่เลย · สคริปต์อยู่ใน <head> (คลังของใช้ ฯลฯ) รอหน้าโหลดเสร็จ
  if (doc && typeof doc.querySelectorAll === 'function') {
    tabIcons(doc);
    if (doc.readyState === 'loading' && doc.addEventListener) doc.addEventListener('DOMContentLoaded', function () { tabIcons(doc); });
  }

  G.TeamArt = { NAMES: NAMES, MEDALS: MEDALS, TABS: TABS, url: url, img: img, empty: empty, medal: medal, medalImg: medalImg, load: load, band: band, tabIcons: tabIcons };
})(typeof window !== 'undefined' ? window : globalThis);
