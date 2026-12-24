/**
 * @file team-grow.js — น้องกล่องโตตามแต้ม 10 ขั้น (รูป art/gr-01 … gr-10)
 *
 * window.TeamGrow
 *   STEPS                    [{at: แต้มสะสมที่ถึงขั้นนี้, name}] · ขั้นที่ 1 เริ่มที่ 0
 *   of(earned)               → {i: 1–10, name, at, next: {i, name, at} | null, left: อีกกี่แต้ม, pct: ไปถึงไหนของขั้นนี้ 0–100}
 *   img(i, cls)              <img> ของขั้น (โหลดไม่ขึ้น = หายไป)
 *   row(earned)              แถบ "น้องกล่องของฉัน" (ปุ่ม — แตะแล้วเปิดดูครบ 10 ขั้น)
 *   up(store, emp, earned)   ขั้นที่เพิ่งโต (ยังไม่ได้กดดู) · 0 = ไม่มีอะไรใหม่ · เครื่องที่เพิ่งเห็นครั้งแรก = จำไว้เฉย ๆ
 *   upHtml(i)                แถบ "โตแล้ว" บนสุดของหน้าวันนี้ — แตะ = เปิดดู แล้วไม่ขึ้นอีก
 *   open(earned)             หน้าต่าง 10 ขั้น
 *
 * earned = แต้มที่เคยได้ทั้งหมด (TeamSkill.build → people[].earned: พาสปอร์ตทักษะ + แต้มลงข้อมูล) — แลกของแล้วขั้นไม่ลด
 * ไม่มีลำดับ ไม่เทียบกับคนอื่น ไม่ใช้งบ · เกณฑ์: ลงข้อมูลอย่างเดียว (30 แต้ม/เดือน) ถึงขั้น 4 ในสองเดือน · รวมทักษะด้วยถึงขั้น 10 ราวหนึ่งปี
 */
(function (G) {
  'use strict';
  var doc = G.document;
  var STEPS = [
    { at: 0, name: 'กล่องแรกเกิด' },
    { at: 10, name: 'กล่องหัดเดิน' },
    { at: 25, name: 'วันแรกที่คลัง' },
    { at: 50, name: 'เด็กฝึกงาน' },
    { at: 90, name: 'มือสแกน' },
    { at: 140, name: 'มือลากพาเลท' },
    { at: 210, name: 'ซูเปอร์กล่อง' },
    { at: 300, name: 'กล่องเงิน' },
    { at: 420, name: 'กล่องทอง' },
    { at: 600, name: 'ตำนานคลัง' },
  ];
  var KEY = 'wms:team:grow';
  var CSS = '' +
    '.gw{display:flex;align-items:center;gap:12px;width:100%;padding:9px 14px;border:1px solid var(--wms-border);border-radius:12px;background:var(--wms-surface);color:var(--wms-text);font:inherit;text-align:left;cursor:pointer}' +
    '.gw:hover{border-color:var(--wms-primary)}' +
    '.gw:focus-visible,.gw-up:focus-visible,.gw-x:focus-visible{outline:2px solid var(--wms-primary);outline-offset:2px}' +
    '.gw>img{width:60px;height:60px;object-fit:contain;flex-shrink:0}' +
    '.gw-t{flex:1;min-width:0;display:block;font-size:13px;line-height:1.45;color:var(--wms-muted)}' +
    '.gw-t b{display:block;font-size:15.5px;color:var(--wms-text)}' +
    '.gw-bar{display:block;height:8px;margin:5px 0 3px;border-radius:999px;background:var(--wms-surface2,#EEF2F7);overflow:hidden}' +
    '.gw-bar i{display:block;height:100%;border-radius:999px;background:#7F77DD}' +
    '.gw-go{color:var(--wms-faint);font-size:20px}' +
    '.pc .gw{margin-top:10px;padding:7px 10px}.pc .gw>img{width:48px;height:48px}' +
    '.gw-up{display:flex;align-items:center;gap:12px;width:100%;padding:10px 14px;border:1px solid #FCD34D;border-radius:12px;background:#FFFBEB;color:#92400E;font:inherit;font-size:14px;text-align:left;cursor:pointer}' +
    '.gw-up img{width:64px;height:64px;object-fit:contain;flex-shrink:0;animation:gw-pop .7s cubic-bezier(.2,1.6,.4,1) both}' +
    '.gw-up span{flex:1;min-width:0}.gw-up b{display:block;font-size:16.5px}' +
    '@keyframes gw-pop{from{transform:scale(.4) rotate(-12deg);opacity:0}}' +
    '.gw-dlg{width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 32px);margin:auto;padding:16px;border:0;border-radius:16px;background:var(--wms-surface);color:var(--wms-text);font-family:var(--wms-font);overflow:auto}' +
    '.gw-dlg::backdrop{background:rgba(15,23,42,.55)}' +
    '.gw-h{display:flex;align-items:center;gap:10px}.gw-h b{flex:1;font-size:17px}' +
    '.gw-x{width:44px;height:44px;margin:-8px -8px -8px 0;border:0;border-radius:10px;background:none;color:var(--wms-muted);font-size:20px;cursor:pointer}' +
    '.gw-g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none}' +
    '.gw-s{padding:8px 4px;border:1px solid var(--wms-border);border-radius:12px;text-align:center;font-size:12.5px;line-height:1.35}' +
    '.gw-s img{display:block;width:100%;max-width:84px;aspect-ratio:1;margin:0 auto 4px;object-fit:contain}' +
    '.gw-s b{display:block}.gw-s small{color:var(--wms-muted);font-size:12px;font-variant-numeric:tabular-nums}' +
    '.gw-s.no img{filter:brightness(0);opacity:.16}.gw-s.no b{color:var(--wms-muted);font-weight:500}' +
    '.gw-s.now{border-color:var(--wms-primary);background:var(--wms-primary-light)}' +
    '.gw-n{margin:12px 0 0;font-size:13px;line-height:1.55;color:var(--wms-muted)}' +
    '@media(max-width:480px){.gw-g{grid-template-columns:repeat(3,minmax(0,1fr))}.gw-s:last-child{grid-column:1/-1}}' +
    'html.tm-dark .gw-up{background:#332E29;border-color:#7C5A1C;color:#FBBF24}' +
    'html.tm-dark .gw-s.no img{filter:brightness(0) invert(1);opacity:.14}' +
    '@media(prefers-reduced-motion:reduce){.gw-up img{animation:none}}';

  function css() {
    if (!doc || doc.getElementById('gw-css')) return;
    var s = doc.createElement('style'); s.id = 'gw-css'; s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n0(v) { return Number(v).toLocaleString('th-TH'); }
  function num(v) { v = +v; return isFinite(v) && v > 0 ? v : 0; }

  function of(earned) {
    var e = num(earned), k = 0;
    while (k + 1 < STEPS.length && e >= STEPS[k + 1].at) k++;
    var s = STEPS[k], x = STEPS[k + 1];
    return { i: k + 1, name: s.name, at: s.at, next: x ? { i: k + 2, name: x.name, at: x.at } : null,
      left: x ? x.at - e : 0, pct: x ? Math.floor((e - s.at) / (x.at - s.at) * 100) : 100 };
  }
  function art(i) { return 'gr-' + (i < 10 ? '0' : '') + i; }
  function img(i, cls) { return G.TeamArt ? G.TeamArt.img(art(i), cls || '') : ''; }

  function row(earned) {
    css();
    var g = of(earned);
    return '<button type="button" class="gw" data-grow="' + num(earned) + '" aria-haspopup="dialog">' + img(g.i) +
      '<span class="gw-t"><b>ขั้น ' + g.i + ' · ' + esc(g.name) + '</b><span class="gw-bar"><i style="width:' + g.pct + '%"></i></span>' +
      (g.next ? 'อีก ' + n0(g.left) + ' แต้ม น้องกล่องโตเป็น' + esc(g.next.name) : 'โตเต็มที่แล้ว สุดยอดมาก') + '</span><span class="gw-go" aria-hidden="true">›</span></button>';
  }

  /* ── เพิ่งโต ── จำขั้นที่เห็นแล้วต่อคนในเครื่อง {ชื่อในตารางกะ: ขั้น} */
  function seen(store) { try { var o = JSON.parse(store.getItem(KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function keep(store, emp, i) { var o = seen(store); o[emp] = i; try { store.setItem(KEY, JSON.stringify(o)); } catch (e) { /* เต็ม / ปิดไว้ — รอบหน้าขึ้นอีก */ } }
  function up(store, emp, earned) {
    if (!emp) return 0;
    var i = of(earned).i, o = seen(store), was = Object.prototype.hasOwnProperty.call(o, emp) ? +o[emp] || 0 : 0;
    if (was && i > was) return i;
    if (!was) keep(store, emp, i);           // ครั้งแรกของเครื่อง · ขั้นถอย (หัวหน้ายกเลิกแต้ม / อ่านแต้มมาไม่ครบ) = จำขั้นสูงสุดไว้ ไม่ฉลองซ้ำ
    return 0;
  }
  function upHtml(i, earned, emp) {
    css();
    return '<button type="button" class="gw-up" data-grow="' + num(earned) + '" data-grow-up="' + esc(emp) + '" aria-haspopup="dialog">' + img(i) +
      '<span><b>น้องกล่องโตแล้ว 🎉</b>ขั้น ' + i + ' · ' + esc(STEPS[i - 1].name) + ' — แตะดู</span></button>';
  }

  /* ── หน้าต่าง 10 ขั้น ── */
  function listHtml(earned) {
    var g = of(earned);
    return '<div class="gw-h"><b id="gw-t">น้องกล่องของฉัน</b><button type="button" class="gw-x" data-gw-x aria-label="ปิด">✕</button></div>' +
      '<ol class="gw-g">' + STEPS.map(function (s, k) {
        var i = k + 1, st = i === g.i ? ' now' : i > g.i ? ' no' : '';
        return '<li class="gw-s' + st + '"' + (st === ' now' ? ' aria-current="step"' : '') + '>' + img(i) + '<b>' + esc(s.name) + '</b><small>' +
          (st === ' now' ? 'ตอนนี้' : st ? n0(s.at) + ' แต้ม' : 'ผ่านแล้ว') + '</small></li>';
      }).join('') + '</ol><p class="gw-n">ได้มาแล้วทั้งหมด ' + n0(num(earned)) + ' แต้ม · นับแต้มที่เคยได้ แลกของแล้วขั้นไม่ลด</p>';
  }
  var dlg = null;
  function open(earned) {
    if (!doc) return;
    css();
    if (!dlg) {
      dlg = doc.createElement('dialog'); dlg.className = 'gw-dlg'; dlg.setAttribute('aria-labelledby', 'gw-t');
      dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('[data-gw-x]')) dlg.close(); });
      doc.body.appendChild(dlg);
    }
    dlg.innerHTML = listHtml(earned);
    if (!dlg.open) dlg.showModal();
  }
  if (doc && doc.addEventListener) doc.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-grow]') : null;
    if (!b) return;
    var emp = b.getAttribute('data-grow-up'), n = +b.getAttribute('data-grow');
    if (emp) { keep(G.localStorage, emp, of(n).i); b.remove(); }
    open(n);
  });

  G.TeamGrow = { STEPS: STEPS, KEY: KEY, of: of, art: art, img: img, row: row, up: up, keep: keep, upHtml: upHtml, listHtml: listHtml, open: open };
})(typeof window !== 'undefined' ? window : globalThis);
