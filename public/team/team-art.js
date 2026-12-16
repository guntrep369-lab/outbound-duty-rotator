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
  ];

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
      '@media print{.ta-empty-art,.ta-medal{display:none}}';
    doc.head.appendChild(css);
  }

  G.TeamArt = { NAMES: NAMES, MEDALS: MEDALS, url: url, img: img, empty: empty, medal: medal, medalImg: medalImg, load: load, band: band };
})(typeof window !== 'undefined' ? window : globalThis);
