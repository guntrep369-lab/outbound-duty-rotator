/**
 * @file fuel-doc.js — ใบลงเวลาเติมน้ำมัน A4 (1 คน 1 หน้า) ใช้ร่วมกัน: หน้าเติมน้ำมันของหัวหน้า (team/fuel/) กับหน้า HR (team/fuel/hr.html)
 *
 * window.FuelDoc
 *   css()  ใส่สไตล์เอกสารในหน้า (ครั้งเดียว) — ดูบนจอใน .fd-prev · พิมพ์จาก #print-area
 *   html(o) → HTML หน้าเดียว
 *     o = {emp, person:{fname, code, pos}, recs, cyc, cfg, holidays, log, nick(emp), when, logo}
 *     recs = รายการทั้งหมด (คัดเฉพาะของคนนี้ที่นับวันในรอบให้เอง) · log = ประวัติแก้ (ไม่มี = เขียนแค่ "หัวหน้าแก้")
 *   print(pages) พิมพ์หลายหน้าในครั้งเดียว (ต้องมี <div id="print-area"> ในหน้า)
 * ต้องโหลด fuel.js ก่อน
 */
(function (G) {
  'use strict';

  var F = G.TeamFuel, doc = G.document;
  var CSS = '' +
    '.fd{background:#fff;color:#0F172A;font-family:var(--wms-font,"Noto Sans Thai",sans-serif);font-size:10.5pt;line-height:1.45;padding:12mm 14mm;width:210mm;min-height:296mm;position:relative;box-sizing:border-box;margin:0 auto}' +
    '.fd-prev{background:var(--wms-bg,#F1F5F9);border:1px solid var(--wms-border,#E2E8F0);border-radius:10px;padding:10px;overflow:auto;max-height:70vh}' +
    '.fd-prev .fd{box-shadow:0 6px 22px rgba(15,23,42,.18);zoom:.62}' +
    '.fd-top{display:flex;align-items:center;gap:4mm}' +
    '.fd-top img{height:11mm}' +
    '.fd-top .ttl{flex:1}' +
    '.fd-top h1{margin:0;font-size:17pt;line-height:1.2}' +
    '.fd-top small{color:#64748B;font-size:9pt}' +
    '.fd-cy{text-align:right;font-size:9pt;color:#64748B}' +
    '.fd-cy b{display:block;color:#0F172A;font-size:11pt}' +
    '.fd-line{height:1mm;border-radius:1mm;background:#4F46E5;margin:3mm 0 4mm}' +
    '.fd-who{display:grid;grid-template-columns:1fr 1fr;gap:1.5mm 8mm;margin-bottom:4mm}' +
    '.fd-who div{display:flex;gap:2mm;border-bottom:1px dotted #CBD5E1;padding-bottom:1mm}' +
    '.fd-who span{color:#64748B;flex:none;width:24mm}' +
    '.fd-who b{font-weight:600}' +
    '.fd table{width:100%;border-collapse:collapse;table-layout:fixed}' +
    '.fd th{background:#EEF2FF;color:#3730A3;font-weight:700;padding:1.6mm 2mm;text-align:left;font-size:9.5pt}' +
    '.fd td{padding:1.3mm 2mm;border-bottom:1px solid #E2E8F0;font-size:10pt;vertical-align:top}' +
    '.fd td.n{text-align:center;color:#64748B}' +
    '.fd td.tm{font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '.fd td .st{color:#BE123C;font-weight:700}' +
    '.fd td.nt{font-size:9pt;color:#334155;line-height:1.3}' +
    // รอบยาว ไปเกือบทุกวัน — บีบแถวให้ลายเซ็นยังอยู่หน้าเดียวกัน (ทั้งรอบ 31 วันพอดี A4 แผ่นเดียว)
    '.fd.dense td{padding:.7mm 2mm;line-height:1.3}' +
    '.fd.tight td{padding:.3mm 2mm;line-height:1.2;font-size:9.5pt}.fd.tight td.nt{font-size:8.5pt;line-height:1.15}.fd.tight th{padding:1.2mm 2mm}' +
    '.fd.tight .fd-signs{margin-top:7mm}.fd.tight .fd-foot{margin-top:5mm}.fd.tight .fd-who{margin-bottom:3mm}.fd.tight .fd-line{margin:2mm 0 3mm}' +
    '.fd-tot{display:flex;justify-content:flex-end;gap:5mm;align-items:baseline;margin-top:3mm;padding:2mm 3mm;background:#F8FAFC;border-radius:2mm}' +
    '.fd-tot b{font-size:15pt;color:#4F46E5}' +
    '.fd-signs{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;margin-top:10mm;break-inside:avoid}' +
    '.fd-sign{text-align:center;font-size:9.5pt;color:#64748B}' +
    '.fd-sign i{display:block;height:13mm;border-bottom:1px solid #334155;margin-bottom:1.5mm}' +   // ที่เซ็น แล้วเส้น แล้ว (ชื่อ)
    '.fd-sign b{display:block;color:#0F172A;font-size:10.5pt;margin-top:1mm}' +
    '.fd-foot{margin-top:9mm;display:flex;justify-content:space-between;gap:6mm;font-size:8.5pt;color:#94A3B8}' +
    '#print-area{display:none}' +
    '@page{size:A4;margin:0}' +
    '@media print{body *{visibility:hidden}#print-area,#print-area *{visibility:visible}#print-area{display:block;position:absolute;left:0;top:0;width:100%}' +
    '#print-area .fd{break-after:page;margin:0}#print-area .fd:last-child{break-after:auto}dialog::backdrop{background:transparent}}';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function css() { if (doc.getElementById('fd-css')) return; var s = doc.createElement('style'); s.id = 'fd-css'; s.textContent = CSS; doc.head.appendChild(s); }
  /** "21 ธ.ค. 2569" */
  function full(s) { var p = String(s).split('-'); return (+p[2]) + ' ' + F.MON[+p[1] - 1] + ' ' + (+p[0] + 543); }

  function html(o) {
    var p = o.person || {}, cfg = o.cfg || {}, c = o.cyc, emp = o.emp, name = p.fname || emp, due = F.dueOf(c, cfg, o.holidays);
    var list = F.countedIn(o.recs, c).filter(function (r) { return r.emp === emp; }), n = list.length, m = F.money(n, cfg.rate);
    var rows = list.length ? list.map(function (r, i) {
      var x = F.docNote(r, cfg, o.log, o.nick);
      return '<tr><td class="n">' + (i + 1) + '</td><td class="tm">' + esc(F.dmy(r.day)) + '</td><td>' + esc(F.TD[F.dow(r.day)]) + '</td>' +
        '<td class="tm">' + esc(x.arr) + (x.star.arr ? ' <span class="st">*</span>' : '') + '</td>' +
        '<td class="tm">' + esc(x.ret || '—') + (x.star.ret && x.ret ? ' <span class="st">*</span>' : '') + '</td><td class="nt">' + esc(x.note) + '</td></tr>';
    }).join('') : '<tr><td colspan="6" style="text-align:center;color:#94A3B8;padding:6mm">รอบนี้ไม่มีวันที่ไป</td></tr>';
    function sign(who, role) { return '<div class="fd-sign"><i></i>(' + esc(who || '..............................') + ')<b>' + role + '</b>วันที่ ..../..../....</div>'; }
    return '<div class="fd' + (n > 24 ? ' tight' : n > 16 ? ' dense' : '') + '"><div class="fd-top">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="" onerror="this.remove()">' : '') +
      '<div class="ttl"><h1>ใบลงเวลาเติมน้ำมัน</h1><small>ใช้ประกอบการเบิกค่าเดินทาง' + (cfg.company ? ' · ' + esc(cfg.company) : '') + '</small></div>' +
      '<div class="fd-cy">รอบวันที่<b>' + esc(full(c.start)) + ' – ' + esc(full(c.end)) + '</b></div></div><div class="fd-line"></div>' +
      '<div class="fd-who"><div><span>ชื่อ-สกุล</span><b>' + esc(name) + '</b></div><div><span>รหัสพนักงาน</span><b>' + esc(p.code || '—') + '</b></div>' +
      '<div><span>ตำแหน่ง</span><b>' + esc(p.pos || '—') + '</b></div><div><span>สถานที่</span><b>' + esc(cfg.station || '—') + '</b></div></div>' +
      '<table><colgroup><col style="width:11mm"><col style="width:20mm"><col style="width:11mm"><col style="width:20mm"><col style="width:24mm"><col></colgroup><thead><tr><th>ลำดับ</th><th>วันที่</th><th>วัน</th><th>ถึงปั๊ม</th><th>กลับถึงคลัง</th><th>หมายเหตุ</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="fd-tot">รวม <b>' + n + '</b> วัน' + (m !== null ? ' × ' + esc(F.baht(Number(cfg.rate))) + ' บาท = <b>' + esc(F.baht(m)) + '</b> บาท' : '') + '</div>' +
      '<div class="fd-signs">' + sign(name, 'ผู้ไปเติมน้ำมัน') + sign(cfg.head_ob, 'หัวหน้า Outbound') + sign(cfg.head_tp, 'หัวหน้า Transport') + '</div>' +
      '<div class="fd-foot"><span>ส่ง HR พร้อมลายเซ็นครบ 3 ช่อง ภายใน ' + esc(F.dayText(due.day)) + ' ' + (+due.day.slice(0, 4) + 543) + ' ก่อน ' + esc(due.time) + ' น. · ' +
      '<span style="color:#BE123C">*</span> = หัวหน้าแก้ / บันทึกแทน</span><span>พิมพ์จากแอป Outbound Team ' + esc(o.when || '') + '</span></div></div>';
  }
  function print(pages) {
    var pa = doc.getElementById('print-area');
    pa.innerHTML = pages.join('');
    setTimeout(function () { G.print(); }, 120);
  }

  G.FuelDoc = { css: css, html: html, print: print, full: full };
})(window);
