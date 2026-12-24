/* team-ui.js — ของเล็กที่ทุกหน้าในแอปทีมใช้ร่วมกัน (ตามกฎ web-design-guidelines)
 *
 *   fieldErr(t, msg)  กรอกผิด → ข้อความแดงใต้ช่องนั้น แทนกล่องเด้ง alert
 *                     t = ช่อง (element) หรือ selector · โปรแกรมอ่านจออ่านให้ (role=alert)
 *                     ช่องได้กรอบแดง + aria-invalid + เคอร์เซอร์ไปรอที่ช่อง
 *                     พิมพ์ใหม่ / 6 วินาที / fieldErrOff() = หาย · หาช่องไม่เจอ → กล่องเด้งแบบเดิม
 *   fieldSel(el)      selector ของช่อง — ใช้ตอนช่องจะถูกวาดใหม่ก่อนเรียก fieldErr (จำไว้ก่อนวาด)
 *   fieldErrOff()     เอาข้อความแดงออก (เรียกตอนปิดฟอร์ม)
 *
 *   phTg(ปุ่ม)       พับ / กางหัวข้อ [data-sec] บนมือถือ (.ph-tg ใน team-rows.css) — จอใหญ่กับตอนพิมพ์กางตลอด
 *
 *   monthStep(id, n) ปุ่ม ‹ › ข้างช่องเดือน (มือถือ) — เลื่อนไป n เดือน แล้วช่องส่ง change เหมือนคนเลือกเอง
 *
 *   + กดปุ่มรัวๆ บนมือถือไม่ซูม (touch-action:manipulation เฉพาะปุ่ม / ช่องกรอก — สองนิ้วซูมหน้าได้เหมือนเดิม)
 *   + ช่องกรอกบนมือถือตัวหนังสือ 16px ทุกหน้า — เล็กกว่านี้ iPhone ซูมหน้าทั้งหน้าตอนแตะช่อง
 *     (ช่องที่ตั้งใจให้ใหญ่กว่า 16px ยกเว้นไว้ใน :not)
 *   + <table class="pcard"> = บนมือถือแถวละการ์ด ไม่ต้องเลื่อนซ้ายขวา · <td data-l="ป้าย"> = ป้ายเล็กเหนือค่า
 *     หน้านั้นจัดช่องในการ์ดเอง · จอกว้างกว่า 640px และตอนพิมพ์เป็นตารางเดิมทุกอย่าง
 *   + มือถือ (≤ 640px): หัวเพจแถวเดียว ชื่อหน้า + สถานะ + ปุ่ม (…-headrow) — สถานะยาวตัดท้าย … ยกเว้นสถานะผิดพลาด (.err) ขึ้นเต็มข้อความ
 *     ปุ่มสูงอย่างน้อย 40px ชิป / ปุ่มเล็ก 36px ให้นิ้วกดโดน · ปุ่มกลมเล็ก (ⓘ) รูปเท่าเดิม แต่ขยายพื้นที่แตะรอบตัว
 */
(function (G) {
  var doc = G.document;
  var css = doc.createElement('style');
  css.textContent =
    'button,a,label,input,select,textarea,summary,[role=button],[onclick]{touch-action:manipulation}' +
    '.fld-err{position:fixed;z-index:3000;max-width:min(300px,calc(100vw - 16px));background:#dc2626;color:#fff;font-size:12.5px;font-weight:600;line-height:1.45;padding:6px 10px;border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.18);pointer-events:none}' +
    '.is-err{outline:2px solid #dc2626!important;outline-offset:1px;border-color:#dc2626!important}' +
    '@media screen and (max-width:1023px){' +
      'input:not([type=checkbox],[type=radio],[type=range],.stepper .inp,.mm-step input,.kpi-inp-box input),select,textarea{font-size:16px!important}' +
    '}' +
    '@media screen and (max-width:640px){' +
      'table.pcard,table.pcard>tbody{display:block;width:100%;min-width:0}' +
      'table.pcard>thead{display:none}' +
      'table.pcard>tbody>tr{display:grid;gap:4px 10px;align-items:center;padding:10px 2px;border-bottom:1px solid var(--wms-border)}' +
      'table.pcard>tbody>tr:last-child{border-bottom:0}' +
      'table.pcard>tbody>tr>td{display:block;width:auto;height:auto;min-width:0;padding:0;border:0;white-space:normal;overflow-wrap:anywhere}' +
      'table.pcard>tbody>tr>td[colspan]{grid-column:1/-1}' +
      'table.pcard>tbody>tr>td[data-l]::before{content:attr(data-l);display:block;font-size:12px;font-weight:400;line-height:1.35;color:var(--wms-muted)}' +
      '.mod-head{padding:4px 12px 0}' +
      '.mod-head>[class$="-headrow"]{flex-wrap:nowrap;gap:8px;min-height:44px}' +
      '.mod-head>[class$="-headrow"]:has(.info-open,.err){flex-wrap:wrap;justify-content:flex-end}' +
      '.mod-head>[class$="-headrow"] .mod-title{flex:1 0 auto;min-width:0;max-width:100%}' +
      '.mod-head>[class$="-headrow"] .mod-title.info-open{flex:1 0 100%}' +
      '.mod-head h2{font-size:16px;white-space:nowrap}' +
      '.mod-head [class$="-state"],.mod-head .rs-saved,.mod-head .sl-saved{flex:0 1 auto;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}' +
      '.mod-head [class$="-state"]:empty,.mod-head .rs-saved:empty,.mod-head .sl-saved:empty{display:none}' +
      '.mod-head [class$="-headrow"] .err{order:9;flex:1 0 100%;white-space:normal;text-align:left;font-size:13px;padding-bottom:4px}' +
      // html นำหน้า = ชนะขนาดที่หน้านั้นตั้งไว้ (ปุ่มที่หน้าตั้งใจให้ใหญ่กว่านี้ยังใหญ่เท่าเดิม)
      'html :is(.btn,.btn-add,.btn-sec,.btn-nav,.btn-edit,.btn-del,.btn-s,.btn-plan,.btn-clear,.btn-warn,.seg button){min-height:40px}' +
      'html :is(.btn,.btn-nav){min-width:40px}' +
      'html .btn.sm{min-height:36px;min-width:40px}' +
      'html :is(.chip,.dn-chip,.ot-chip,.bd-num,.rp-ins,.er-slot button,.tk-skip,.who,.t .cell){min-height:36px}' +
      'html :is(.er-slot button,.who){min-width:36px}' +
      'html :is(input:not([type=checkbox],[type=radio],[type=range],[type=hidden],[type=file]),select){min-height:36px}' +
      'a.btn:not([hidden]){display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.mod-info,.ib,.dn-i,.tk-i,.sh-i,.tk-ck{position:relative}' +
      '.mod-info::after,.tk-i::after,.sh-i::after{content:"";position:absolute;inset:-12px}' +
      '.ib::after,.dn-i::after,.tk-ck::after,.tk-pin::before{content:"";position:absolute;inset:-7px}' +
    '}';
  (doc.head || doc.documentElement).appendChild(css);

  var fe = null;
  function fieldSel(i) {
    if (i.id) return '#' + i.id;
    var q = i.tagName.toLowerCase();
    for (var k in i.dataset) q += '[data-' + k.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); }) + '="' + String(i.dataset[k]).replace(/["\\]/g, '\\$&') + '"]';
    if (q === i.tagName.toLowerCase() && i.name) q += '[name="' + String(i.name).replace(/["\\]/g, '\\$&') + '"]';
    return q;
  }
  function fieldErrOff() {
    if (!fe) return;
    clearTimeout(fe.timer);
    if (fe.t) { fe.t.classList.remove('is-err'); fe.t.removeAttribute('aria-invalid'); }
    if (fe.box.parentNode) fe.box.remove();
    G.removeEventListener('scroll', place, true); G.removeEventListener('resize', place);
    fe = null;
  }
  function place() {
    if (!fe) return;
    var t = fe.t, b = fe.box;
    if (!t || !t.isConnected || !t.getClientRects().length) { fieldErrOff(); return; }
    var r = t.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, top = r.bottom + 6;
    if (top + h > G.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    b.style.top = top + 'px';
    b.style.left = Math.max(8, Math.min(r.left, G.innerWidth - w - 8)) + 'px';
  }
  function fieldErr(t, msg) {
    fieldErrOff();
    if (typeof t === 'string') { try { t = doc.querySelector(t); } catch (e) { t = null; } }
    if (!t || !t.isConnected || !t.getClientRects().length) { G.alert(msg); return; }   // หาช่องไม่เจอ — กล่องเด้งแบบเดิม
    var b = doc.createElement('div');
    b.className = 'fld-err'; b.setAttribute('role', 'alert'); b.textContent = msg;
    doc.body.appendChild(b);
    t.classList.add('is-err'); t.setAttribute('aria-invalid', 'true');
    fe = { t: t, box: b, timer: setTimeout(fieldErrOff, 6000) };
    var f = t.matches('input,select,textarea') ? t : t.querySelector('input,select,textarea,button');
    if (f && f.focus) f.focus();
    place(); G.requestAnimationFrame(place);
    G.addEventListener('scroll', place, true); G.addEventListener('resize', place);
    t.addEventListener('input', fieldErrOff, { once: true }); t.addEventListener('change', fieldErrOff, { once: true });
  }
  function monthStep(id, n) {
    var i = doc.getElementById(id), m = /^(\d{4})-(\d\d)$/.exec(i ? i.value : '');
    if (!m) return;
    var d = new Date(+m[1], +m[2] - 1 + n, 1), k = d.getMonth() + 1;
    i.value = d.getFullYear() + '-' + (k < 10 ? '0' : '') + k;
    i.dispatchEvent(new G.Event('change', { bubbles: true }));
  }
  function phTg(b, on) {
    var c = b.closest('[data-sec]');
    c.classList.toggle('open', on); b.setAttribute('aria-expanded', String(c.classList.contains('open')));
  }
  G.monthStep = monthStep; G.phTg = phTg;
  G.fieldErr = fieldErr; G.fieldSel = fieldSel; G.fieldErrOff = fieldErrOff;
})(window);
