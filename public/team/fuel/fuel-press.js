/**
 * @file fuel-press.js — การ์ด "เติมน้ำมันเช้านี้" + ปุ่มกด ถึงปั๊ม / กลับถึงคลัง ใช้ร่วมกันสองที่:
 *   หน้าวันนี้ของแอปทีม (team/index.html) และหน้าเติมน้ำมัน (team/fuel/)
 *
 * กดแล้ว: เอาตำแหน่งล่าสุด (หาไว้ตั้งแต่การ์ดขึ้น · ยังไม่ได้ก็รอไม่เกิน 8 วินาที · ไม่ได้ก็ส่งแบบไม่มีตำแหน่ง ระบบติดป้ายรอตรวจ)
 *   → ส่งฐานข้อมูล → ถ้าต้องเลือกคนที่ไปแทน / ใส่เหตุผลเกินเวลา ถามรวดเดียวในแผ่นจากล่าง → บันทึกแล้วขึ้นจอ "บันทึกแล้ว" เวลาของเซิร์ฟเวอร์
 * กติกาจริงอยู่ที่ฐานข้อมูล (fuel_arrive / fuel_return) — ตัวนี้แค่ถามให้ครบในครั้งเดียว
 *
 * window.FuelPress
 *   cardHtml(o) → HTML การ์ด · o = {kind:'big'|'small'|'menu', rec, cfg, duty, me, base, now}
 *   wire(root, ctx) ผูกปุ่มในการ์ด · ctx = {api, cfg, rec, subs:[{emp, nick, label}], sub, base, count, onSaved(rec), toast(msg, bad)}
 *   stop()  หยุดหาตำแหน่ง (ออกจากหน้า / ไม่มีอะไรต้องกดแล้ว)
 * ต้องโหลด fuel.js ก่อน
 */
(function (G) {
  'use strict';

  var doc = G.document, F = G.TeamFuel;
  var CSS = '' +
    '.fp-card{position:relative;border-radius:16px;padding:14px 14px 12px;margin:0 0 12px;color:#fff;background:linear-gradient(135deg,#4F46E5 0%,#6366F1 55%,#818CF8 100%);box-shadow:0 10px 24px rgba(79,70,229,.25);overflow:hidden}' +
    '.fp-card.done{background:linear-gradient(135deg,#047857,#10B981)}' +
    '.fp-card .fp-h{display:flex;align-items:center;gap:8px;font-weight:700;font-size:15px}' +
    '.fp-card .fp-h>span{white-space:nowrap}' +
    '.fp-card .fp-st{font-size:12px;opacity:.85;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.fp-card .fp-chip{margin-left:auto;background:rgba(255,255,255,.2);border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:600;white-space:nowrap}' +
    '.fp-card .fp-hi{font-size:13px;opacity:.92;margin:4px 0 10px}' +
    '.fp-card .fp-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}' +
    '.fp-card .fp-t{background:rgba(255,255,255,.14);border-radius:10px;padding:7px 10px;font-size:12px}' +
    '.fp-card .fp-t b{display:block;font-size:20px;font-variant-numeric:tabular-nums;letter-spacing:.5px}' +
    '.fp-card .fp-t.ok b::after{content:" ✓";font-size:14px}' +
    '.fp-card .fp-go{font:inherit;width:100%;border:0;border-radius:12px;background:#fff;color:#3730A3;font-size:17px;font-weight:700;padding:13px 10px;cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,.18)}' +
    '.fp-card .fp-go:disabled{background:rgba(255,255,255,.35);color:rgba(255,255,255,.9);box-shadow:none;cursor:default}' +
    '.fp-card .fp-gps{font-size:12px;margin-top:7px;opacity:.95;display:flex;align-items:center;gap:6px}' +
    '.fp-card .fp-gps i{width:8px;height:8px;border-radius:50%;background:#FCD34D;flex:none}' +
    '.fp-card .fp-gps.ok i{background:#34D399} .fp-card .fp-gps.bad i{background:#FCA5A5}' +
    '.fp-card .fp-tag{display:inline-block;background:rgba(255,255,255,.22);border-radius:999px;padding:1px 8px;font-size:11px;margin:0 4px 4px 0}' +
    '.fp-card a{color:#fff}' +
    '.fp-card .fp-link{display:inline-block;margin-top:8px;font-size:12.5px;opacity:.95}' +
    '.fp-small{display:flex;gap:10px;align-items:center;flex-wrap:wrap;border:1px dashed #A5B4FC;background:#EEF2FF;color:#3730A3;border-radius:14px;padding:10px 12px;margin:0 0 12px;font-size:13.5px}' +
    '.fp-small .fp-ic{width:40px;height:40px;object-fit:contain;flex:none}' +
    '.fp-small b{flex:1;min-width:200px;font-weight:600}' +
    '.fp-small button{font:inherit;border:0;border-radius:10px;background:#4F46E5;color:#fff;font-weight:700;padding:9px 14px;cursor:pointer;white-space:nowrap}' +
    'html.tm-dark .fp-small{background:#1E1B4B;border-color:#4338CA;color:#C7D2FE}' +
    /* แผ่นจากล่าง */
    '.fp-sheet{position:fixed;inset:0;z-index:3000;display:flex;align-items:flex-end;justify-content:center;font-family:var(--wms-font,sans-serif)}' +
    '.fp-sheet[hidden]{display:none}' +
    '.fp-bg{position:absolute;inset:0;background:rgba(15,23,42,.5)}' +
    '.fp-pane{position:relative;width:min(520px,100%);max-height:92vh;overflow:auto;background:var(--wms-surface,#fff);color:var(--wms-text,#0F172A);border-radius:18px 18px 0 0;padding:10px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px rgba(15,23,42,.25)}' +
    '@media(min-width:700px){.fp-sheet{align-items:center}.fp-pane{border-radius:18px}}' +
    '.fp-grab{width:40px;height:4px;border-radius:4px;background:#CBD5E1;margin:0 auto 10px}' +
    '.fp-pane h3{font-size:16px;margin:6px 0 4px}' +
    '.fp-pane .fp-note{font-size:12.5px;color:var(--wms-muted,#64748B);margin:0 0 8px}' +
    '.fp-subs{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}' +
    '.fp-sub{display:flex;align-items:center;gap:10px;border:1.5px solid var(--wms-border,#E2E8F0);border-radius:12px;padding:9px 10px;cursor:pointer;font-size:14px;background:var(--wms-surface,#fff);color:inherit;text-align:left;font-family:inherit}' +
    '.fp-sub .av{width:32px;height:32px;border-radius:50%;background:#E0E7FF;color:#3730A3;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}' +
    '.fp-sub small{display:block;color:var(--wms-muted,#64748B);font-size:12px}' +
    '.fp-sub.on{border-color:#4F46E5;background:#EEF2FF} html.tm-dark .fp-sub.on{background:#1E1B4B}' +
    '.fp-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px}' +
    '.fp-chips button{font:inherit;font-size:13px;border:1px solid var(--wms-border2,#CBD5E1);background:var(--wms-surface,#fff);color:inherit;border-radius:999px;padding:6px 12px;cursor:pointer}' +
    '.fp-chips button.on{background:#4F46E5;border-color:#4F46E5;color:#fff}' +
    '.fp-why{font:inherit;font-size:16px;width:100%;box-sizing:border-box;border:1px solid var(--fld-bd,#BFC9D9);background:var(--fld-bg,#fff);color:inherit;border-radius:10px;padding:9px 11px}' +
    '.fp-err{color:#E11D48;font-size:13px;font-weight:600;min-height:18px;margin:6px 0}' +
    '.fp-ok{font:inherit;width:100%;border:0;border-radius:12px;background:#4F46E5;color:#fff;font-size:16px;font-weight:700;padding:13px;cursor:pointer}' +
    '.fp-ok:disabled{opacity:.6;cursor:default}' +
    '.fp-no{font:inherit;width:100%;border:0;background:none;color:var(--wms-muted,#64748B);padding:10px;cursor:pointer;font-size:14px}' +
    /* จอบันทึกแล้ว */
    '.fp-done{position:fixed;inset:0;z-index:3100;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;font-family:var(--wms-font,sans-serif)}' +
    '.fp-dcard{background:var(--wms-surface,#fff);color:var(--wms-text,#0F172A);border-radius:20px;padding:18px 18px 14px;width:min(360px,100%);text-align:center;box-shadow:0 20px 50px rgba(15,23,42,.35)}' +
    '.fp-dcard img{width:120px;height:120px;object-fit:contain;display:block;margin:0 auto}' +
    '.fp-dcard .fp-dt{font-weight:700;font-size:16px;color:#047857}' +
    '.fp-dcard .fp-big{font-size:46px;font-weight:800;letter-spacing:1px;font-variant-numeric:tabular-nums;line-height:1.1;margin:2px 0 4px}' +
    '.fp-dcard p{margin:4px 0;font-size:14px}' +
    '.fp-dcard small{display:block;color:var(--wms-muted,#64748B);font-size:12px;margin-top:4px}' +
    '.fp-dcard button{font:inherit;margin-top:12px;width:100%;border:0;border-radius:12px;background:#4F46E5;color:#fff;font-weight:700;padding:11px;cursor:pointer}' +
    '.fp-dcard.bad .fp-dt{color:#BE123C}';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function css() { if (doc.getElementById('fp-css')) return; var s = doc.createElement('style'); s.id = 'fp-css'; s.textContent = CSS; doc.head.appendChild(s); }
  function errText(e) { return e && e.team ? e.message : G.TeamDB ? G.TeamDB.thai(e) : String((e && e.message) || e); }
  function img(base, name, cls) { return '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="' + base + 'art/' + name + '.webp" alt="" onerror="this.remove()">'; }

  /* ── ตำแหน่ง: หาไว้ตั้งแต่การ์ดขึ้น · ขอสิทธิ์ครั้งแรกตอนนั้นเลย ── */
  var watch = null, fix = null, gpsErr = '', listeners = [];
  function gpsStart() {
    if (watch !== null || !G.navigator || !G.navigator.geolocation) { if (!G.navigator || !G.navigator.geolocation) gpsErr = 'เครื่องนี้หาตำแหน่งไม่ได้'; return; }
    watch = G.navigator.geolocation.watchPosition(function (p) {
      fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; gpsErr = ''; tell();
    }, function (e) {
      gpsErr = e && e.code === 1 ? 'ไม่ได้อนุญาตให้ใช้ตำแหน่ง' : 'ยังหาตำแหน่งไม่ได้'; tell();
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  }
  function stop() { if (watch !== null && G.navigator.geolocation) G.navigator.geolocation.clearWatch(watch); watch = null; }
  function tell() { listeners.forEach(function (fn) { try { fn(); } catch (e) {} }); }
  /** ตำแหน่งที่จะส่ง — ใหม่ไม่เกิน 1 นาที · ไม่มีก็รอสูงสุด 8 วินาที · ไม่ได้ = null (ส่งแบบไม่มีตำแหน่ง) */
  function fixNow() {
    if (fix && Date.now() - fix.at < 60000) return Promise.resolve(fix);
    if (!G.navigator || !G.navigator.geolocation) return Promise.resolve(null);
    gpsStart();
    return new Promise(function (ok) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; ok(fix && Date.now() - fix.at < 300000 ? fix : null); } }, 8000);
      G.navigator.geolocation.getCurrentPosition(function (p) {
        if (done) return; done = true; clearTimeout(t);
        fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; tell(); ok(fix);
      }, function () { if (done) return; done = true; clearTimeout(t); ok(null); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 7500 });
    });
  }
  function far(lat1, lng1, lat2, lng2) {
    var R = Math.PI / 180, a = Math.pow(Math.sin((lat2 - lat1) * R / 2), 2) + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.pow(Math.sin((lng2 - lng1) * R / 2), 2);
    return Math.round(2 * 6371000 * Math.asin(Math.sqrt(a)));
  }
  function mText(m) { return m >= 1000 ? (m / 1000).toFixed(1) + ' กม.' : m + ' ม.'; }
  /** บรรทัดสถานะตำแหน่งใต้ปุ่ม — to = 'st' ปั๊ม / 'wh' คลัง */
  function gpsLine(cfg, to) {
    if (gpsErr && !fix) return { cls: 'bad', t: gpsErr + ' — กดได้ แต่หัวหน้าจะต้องตรวจรายการนี้' };
    if (!fix) return { cls: '', t: 'กำลังหาตำแหน่ง… กดได้เลย ไม่ต้องรอ' };
    var lat = cfg && cfg[to + '_lat'], lng = cfg && cfg[to + '_lng'], where = to === 'st' ? 'ปั๊ม' : 'คลัง';
    if (lat == null || lng == null) return { cls: 'ok', t: 'ตำแหน่งพร้อม · ±' + Math.round(fix.acc) + ' ม.' };
    var d = far(lat, lng, fix.lat, fix.lng), r = (cfg && cfg.radius) || 300;
    return { cls: d > r ? 'bad' : 'ok', t: (d > r ? 'ยังอยู่นอกพื้นที่' + where + ' · ห่างราว ' : 'ตำแหน่งพร้อม · ห่าง' + where + 'ราว ') + mText(d) };
  }

  /* ── การ์ด ── */
  /**
   * o.kind: big = คนประจำวันนี้ · small = คนสำรองวันที่ประจำไม่มา · menu = เปิดจากเมนู (ไม่ใช่เวรวันนี้) · rec = รายการของฉันวันนี้
   */
  function cardHtml(o) {
    css();
    var cfg = o.cfg || {}, r = o.rec, me = o.me || {}, D = o.duty, hm = o.now || F.hmNow(), base = o.base || '../';
    var sh = D && D.shift ? D.shift.name : '';
    if (o.kind === 'small' && !r) {
      var a = o.sub;
      return '<div class="fp-small" data-fp-card><img class="fp-ic" src="' + base + 'art/ic-fuel.webp" alt="" width="40" height="40" onerror="this.replaceWith(\'⛽\')"><b>' + (a ? 'วันนี้' + esc(a.nick) + esc(a.label) + ' ไม่มีคนประจำใน' + esc(sh) + ' — ไปเติมแทนได้ไหม?' : 'วันนี้ไม่มีคนประจำใน' + esc(sh) + ' — ไปเติมแทนได้ไหม?') + '</b>' +
        '<button type="button" data-fp="arrive">' + (a ? 'ฉันไปแทน' + esc(a.nick) : 'ฉันไปเติมแทน') + '</button></div>';
    }
    var done = r && r.ret_at, chip = me.kind ? F.KIND[me.kind] + (sh && o.kind !== 'menu' ? ' · ' + sh : '') : '';
    var h = '<div class="fp-card' + (done ? ' done' : '') + '" data-fp-card><div class="fp-h"><span>⛽ ' + (o.kind === 'menu' && !r ? 'เติมน้ำมัน' : 'เติมน้ำมันเช้านี้') + '</span>' +
      (chip ? '<span class="fp-chip">' + esc(chip) + '</span>' : '') + '</div>' + (cfg.station ? '<div class="fp-st">📍 ' + esc(cfg.station) + '</div>' : '');
    var hi = done ? 'วันนี้ครบแล้ว ขอบคุณครับ 🙏' : r ? 'ถึงปั๊มแล้ว — เติมเสร็จกลับมาคลังแล้วกดอีกครั้ง'
      : o.kind === 'menu' ? 'วันนี้ไม่ใช่เวรของคุณตามตารางกะ · กดได้ถ้าหัวหน้าให้ไป' : o.kind === 'small' ? 'วันนี้คุณไปแทนคนประจำ' : 'ถึงตาคุณไปเติมวันนี้';
    if (r && r.sub) {   // ไปแทนคนประจำ — บอกชื่อเล่นจากรายชื่อวันนี้ (ไม่มีก็ใช้ชื่อในตารางกะ)
      var sw = o.duty && (o.duty.list || []).filter(function (x) { return x.emp === r.sub; })[0];
      hi += ' · ไปแทน' + esc(sw ? sw.nick : r.sub);
    }
    h += '<div class="fp-hi">' + hi + '</div>';
    h += '<div class="fp-row"><div class="fp-t' + (r ? ' ok' : '') + '">ถึงปั๊ม<b>' + (r ? esc(r.arr_at) : '--:--') + '</b></div>' +
      '<div class="fp-t' + (done ? ' ok' : '') + '">กลับถึงคลัง<b>' + (done ? esc(r.ret_at) : '--:--') + '</b></div></div>';
    if (r && r.flags && r.flags.length) h += '<div>' + F.flagList(r).map(function (f) { return '<span class="fp-tag">' + esc(f.t) + '</span>'; }).join('') + '</div>';
    if (!done) {
      var act = r ? 'back' : 'arrive', early = !r && cfg.open_at && hm < cfg.open_at;
      h += '<button type="button" class="fp-go" data-fp="' + act + '"' + (early ? ' disabled' : '') + '>' +
        (early ? 'เปิดให้กด ' + esc(cfg.open_at) + ' น.' : r ? 'กลับถึงคลังแล้ว' : 'ถึงปั๊มแล้ว') + '</button>';
      h += '<div class="fp-gps" data-fp-gps data-to="' + (r ? 'wh' : 'st') + '"><i></i><span></span></div>';
    }
    if (o.link) h += '<a class="fp-link" href="' + esc(o.link) + '">ดูวันที่ไปรอบนี้ ›</a>';
    return h + '</div>';
  }

  /* ── แผ่นถาม (ไปแทนใคร / เหตุผลเกินเวลา) ── */
  var sheetEl = null;
  function sheet(o) {
    css();
    return new Promise(function (done) {
      if (!sheetEl) { sheetEl = doc.createElement('div'); sheetEl.className = 'fp-sheet'; sheetEl.setAttribute('role', 'dialog'); sheetEl.setAttribute('aria-modal', 'true'); doc.body.appendChild(sheetEl); }
      var pick = o.sub || (o.subs && o.subs[0] ? o.subs[0].emp : ''), why = '';
      var h = '<div class="fp-bg" data-x></div><div class="fp-pane"><div class="fp-grab"></div>';
      if (o.askSub) {
        h += '<h3>วันนี้ไปแทนใคร?</h3><p class="fp-note">ค่าเดินทางวันนี้เป็นของคุณ (คนที่ไปจริง) · ชื่อที่เลือกไว้ให้ = คนที่ลา / หยุดวันนี้ในตารางกะ</p><div class="fp-subs">' +
          (o.subs || []).map(function (s) {
            return '<button type="button" class="fp-sub' + (s.emp === pick ? ' on' : '') + '" data-sub="' + esc(s.emp) + '"><span class="av">' + esc(String(s.nick).charAt(0)) + '</span><span><b>' + esc(s.nick) + '</b>' +
              (s.label ? '<small>' + esc(s.label) + '</small>' : '') + '</span></button>';
          }).join('') + (o.subs && o.subs.length ? '' : '<p class="fp-note">ยังไม่มีคนประจำในรายชื่อ — แจ้งหัวหน้า</p>') + '</div>';
      }
      if (o.askWhy) {
        h += '<h3>' + esc(o.whyTitle) + ' — บอกเหตุผลสั้นๆ</h3><div class="fp-chips">' +
          F.WHY.concat(['อื่นๆ']).map(function (c) { return '<button type="button" data-chip="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
          '<input class="fp-why" maxlength="200" placeholder="พิมพ์เพิ่มได้" autocomplete="off">';
      }
      h += '<div class="fp-err"></div><button type="button" class="fp-ok">' + esc(o.ok) + '</button><button type="button" class="fp-no" data-x>ยกเลิก</button></div>';
      sheetEl.innerHTML = h; sheetEl.hidden = false;
      var inp = sheetEl.querySelector('.fp-why');
      function close(v) { sheetEl.hidden = true; sheetEl.onclick = null; done(v); }
      sheetEl.onclick = function (e) {
        if (e.target.closest('[data-x]')) return close(null);
        var s = e.target.closest('[data-sub]');
        if (s) { pick = s.getAttribute('data-sub'); [].forEach.call(sheetEl.querySelectorAll('.fp-sub'), function (b) { b.classList.toggle('on', b === s); }); return; }
        var c = e.target.closest('[data-chip]');
        if (c) {
          var v = c.getAttribute('data-chip');
          [].forEach.call(sheetEl.querySelectorAll('[data-chip]'), function (b) { b.classList.toggle('on', b === c); });
          if (v === 'อื่นๆ') { inp.value = ''; inp.focus(); } else { inp.value = v + (inp.value && inp.value.indexOf(v) !== 0 ? ' ' + inp.value : ''); inp.focus(); }
          return;
        }
        if (e.target.closest('.fp-ok')) {
          why = inp ? inp.value.trim() : '';
          var err = o.askSub && !pick ? 'เลือกคนที่ไปแทน' : o.askWhy && !why ? 'บอกเหตุผลก่อน (กดชิป หรือพิมพ์)' : '';
          if (err) { sheetEl.querySelector('.fp-err').textContent = '⚠ ' + err; return; }
          close({ sub: pick, why: why });
        }
      };
    });
  }

  /* ── จอบันทึกแล้ว ── */
  function doneScreen(o) {
    css();
    var el = doc.createElement('div'), t = 0;
    el.className = 'fp-done';
    el.innerHTML = '<div class="fp-dcard">' + img(o.base, o.art || 'mascot-ok') + '<div class="fp-dt">' + esc(o.title) + '</div><div class="fp-big">' + esc(o.time) + '</div>' +
      (o.line ? '<p>' + esc(o.line) + '</p>' : '') + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') +
      '<button type="button">ปิด <span data-n>(ปิดเองใน 4 วินาที)</span></button><small>✓ บันทึกแล้ว · เวลาเซิร์ฟเวอร์</small></div>';
    doc.body.appendChild(el);
    try { if (G.navigator.vibrate) G.navigator.vibrate(60); } catch (e) {}
    var n = 4, tick = setInterval(function () { n--; var s = el.querySelector('[data-n]'); if (s) s.textContent = '(ปิดเองใน ' + n + ' วินาที)'; if (n <= 0) close(); }, 1000);
    function close() { clearInterval(tick); clearTimeout(t); el.remove(); }
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('button')) close(); });
  }
  function failScreen(base, msg, retry) {
    css();
    var el = doc.createElement('div');
    el.className = 'fp-done';
    el.innerHTML = '<div class="fp-dcard bad">' + img(base, 'mascot-wait') + '<div class="fp-dt">ยังไม่ได้บันทึก</div><p>' + esc(msg) + '</p>' +
      '<button type="button" data-again>ลองอีกครั้ง</button><button type="button" data-close style="background:none;color:var(--wms-muted,#64748B)">ปิด</button></div>';
    doc.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-again]')) { el.remove(); retry(); } else if (e.target === el || e.target.closest('[data-close]')) el.remove();
    });
  }

  /* ── ผูกการ์ด ── */
  var busy = false;
  function wire(root, ctx) {
    var gl = root.querySelector('[data-fp-gps]');
    if (gl) {
      gpsStart();
      var paint = function () {
        if (!root.contains(gl)) return;
        var l = gpsLine(ctx.cfg, gl.getAttribute('data-to'));
        gl.className = 'fp-gps ' + l.cls; gl.querySelector('span').textContent = l.t;
      };
      listeners = [paint]; paint();
    }
    [].forEach.call(root.querySelectorAll('[data-fp]'), function (b) {
      b.onclick = function () { press(b.getAttribute('data-fp'), ctx, b); };
    });
  }
  async function press(kind, ctx, btn) {
    if (busy) return;
    var cfg = ctx.cfg || {}, base = ctx.base || '../', api = ctx.api, sub = ctx.sub || '', why = '';
    var hm = F.hmNow(), late = kind === 'arrive' ? cfg.late_at && hm > cfg.late_at : cfg.back_at && hm > cfg.back_at;
    var spare = kind === 'arrive' && ctx.kind === 'spare';
    // ถามรวดเดียว: สำรองต้องเลือกคนที่ไปแทน + เกินเวลาต้องมีเหตุผล (เวลาเครื่องนี้ · เซิร์ฟเวอร์ถามซ้ำถ้าไม่ตรง)
    if (spare || late) {
      var a = await sheet({ askSub: spare, subs: ctx.subs, sub: sub, askWhy: !!late, whyTitle: (kind === 'arrive' ? 'ถึงปั๊มหลัง ' + cfg.late_at : 'กลับคลังหลัง ' + cfg.back_at),
        ok: kind === 'arrive' ? 'ถึงปั๊มแล้ว · ' + hm : 'กลับถึงคลังแล้ว · ' + hm });
      if (!a) return;
      sub = a.sub || sub; why = a.why || '';
    }
    busy = true;
    var old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'กำลังบันทึก…'; }
    try {
      for (var round = 0; round < 3; round++) {
        var p = await fixNow(), r = kind === 'arrive'
          ? await api.arrive(p ? p.lat : null, p ? p.lng : null, p ? p.acc : null, sub, why)
          : await api.back(p ? p.lat : null, p ? p.lng : null, p ? p.acc : null, why);
        if (r && r.rec) {
          stop();
          var rec = r.rec, n = ctx.count ? ctx.count(rec) : null;
          doneScreen({ base: base, art: kind === 'arrive' ? 'fuel-at' : 'fuel-back', title: kind === 'arrive' ? 'ถึงปั๊มแล้ว' : 'กลับถึงคลังแล้ว', time: kind === 'arrive' ? rec.arr_at : rec.ret_at,
            line: kind === 'arrive' ? 'เติมเสร็จกลับถึงคลังแล้วกดอีกครั้งนะ' : 'วันนี้ครบแล้ว ขอบคุณครับ 🙏',
            sub: 'ถึงปั๊ม ' + rec.arr_at + (rec.ret_at ? ' · กลับคลัง ' + rec.ret_at : '') + (n !== null ? ' · รอบนี้ไปแล้ว ' + n + ' วัน' : '') });
          if (ctx.onSaved) ctx.onSaved(rec);
          return;
        }
        if (!r || !r.need) throw new Error('ระบบตอบกลับไม่ถูกต้อง');
        var b = await sheet({ askSub: r.need === 'sub', subs: ctx.subs, sub: sub, askWhy: r.need === 'why',
          whyTitle: (kind === 'arrive' ? 'ถึงปั๊มหลัง ' : 'กลับคลังหลัง ') + (r.after || ''), ok: 'บันทึก' });
        if (!b) return;
        if (r.need === 'sub') sub = b.sub; else why = b.why;
      }
    } catch (e) {
      var msg = errText(e);
      if (/บันทึก.*ไปแล้ว/.test(msg)) { if (ctx.toast) ctx.toast(msg, true); if (ctx.onSaved) ctx.onSaved(null); }
      else failScreen(base, msg, function () { press(kind, ctx, btn); });
    } finally {
      busy = false;
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = old; }
    }
  }

  G.FuelPress = { cardHtml: cardHtml, wire: wire, stop: stop, press: press, sheet: sheet, gpsLine: gpsLine };
})(window);
