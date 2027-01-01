/**
 * @file truck-docs.js — หน้าตาใบของรถบริษัท: ป้ายติดของ 150×100 / 100×150 · ใบคุม A4 (ใบนำส่งสินค้า + ใบเซ็นรับสินค้า)
 *
 * TruckDocs.label(ป้าย, {day, cars: {key: คัน}, qr, no: ใบที่เท่าไรของชุดที่พิมพ์}) · job(คัน, {day, team}) · sign(คัน, {day}) → HTML (ข้อมูลมาจาก truck-read.js)
 * TruckDocs.qr(ข้อความ) → SVG ของ QR (ต้องโหลด QRCode แล้ว) · TruckDocs.fit(กล่อง) ย่อตัวหนังสือในป้ายให้พอดีใบ ไม่มีรายการไหนถูกตัดหาย
 *
 * ป้าย: หน้าตาเหมือน Picklist ของแอปเดิม (transport-docs/) น้องหยิบมาชินแล้ว ทุกอย่างอยู่ที่เดิม · QR = เลขออเดอร์ (จอยิงตรวจเลือกใบจากของชิ้นแรกเอง)
 *   ต่างจากเดิมแค่: ตัวหนังสือของรายการใหญ่จนเต็มใบ · เลขชิ้นนับทั้งออเดอร์ · บอกจุดส่งกับใบอื่นของออเดอร์เดียวกัน · ที่อยู่ไม่ถูกตัด · ของที่ต้องเบิกจาก QA / Return (qa: true / 'RT') มีป้ายในแถวและแถบดำท้ายใบ
 * ใบคุม: หน้าตาเหมือนใบของแอปเดิม (transport-docs/delivery/) ช่องเดิมที่เดิม
 *   ต่างจากเดิมแค่: เงินกับเครื่องรูดบัตรครบทุกบรรทัด (ใบเดิมพิมพ์แค่แถวแรกของจุด) · รวมจำนวนชิ้นกับจุดที่ต้องเก็บเงินไว้ใต้หัว · เก็บเงินหน้าบ้านมีกรอบหนา · ของเบิกจาก QA / Return มีป้ายดำ · ท้ายทุกแผ่นบอกคัน วัน ทีม · ตัวหนังสือใหญ่ขึ้นนิดหนึ่ง
 * ใบเซ็นรับ: ไม่มีเบอร์กับที่อยู่ เพราะลูกค้าทุกบ้านเห็นใบเดียวกันตอนเซ็น
 */
(function (G) {
  'use strict';

  const T = () => G.TruckRead, esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const CO = { n: 'บริษัท ฮอริซอน กรุ๊ป (ประเทศไทย) จำกัด', a: 'เลขที่ 540 อาคารเมอร์คิวรี่ ทาวเวอร์ ห้องเลขที่ 401 ชั้น 4 ถนนเพลินจิต แขวงลุมพินี เขตปทุมวัน กรุงเทพมหานคร 10330 | เลขผู้เสียภาษี 0105560110328', ok: 'ข้าพเจ้ายินยอมให้ภาพถ่ายที่ทางบริษัทฯได้บันทึกไว้ เป็นลิขสิทธิ์ของทางบริษัทฯในการนำไปใช้ต่อใดๆก็ได้' };

  /** 'ที่นอน … 6 ฟุต' → {n: 'ที่นอน …', z: '6'} */
  function sized(n) { const m = /^(.*?)\s*(\d+(?:\.\d+)?)\s*ฟุต$/.exec(n); return m && m[1] ? { n: m[1], z: m[2] } : { n, z: '' }; }
  const isBed = (n) => /^ที่นอน|mattress|ท[๊็]?อปเปอร์|topper/i.test(n) && !/ถุง|คลุม|ปลอก/.test(n);

  /** ชื่อรถเขียนเหมือนในไฟล์ของโลจิส: คัน5 .ชื่อคนขับ */
  const carText = (c) => (c.no === null ? c.say : 'คัน' + c.no + (c.who ? ' .' + c.who : '')), dmy = (d) => d.split('-').reverse().join('/');
  const from = (f) => G.ScanRead.sayOf(f);
  /** แถบดำท้ายป้าย: รหัสกับบาร์โค้ดของ QA / Return เหมือนของใหม่ทุกตัว ป้ายต้องบอกเอง */
  const band = (L) => '<div class="qb"><b>มีของเบิกจาก ' + [true, 'RT'].filter((k) => L.some((x) => x.qa === k)).map(from).join(' และ ') + '</b><span>อย่าหยิบของใหม่</span></div>';

  function label(l, o) {
    const cars = l.cars.map((k) => o.cars[k]).filter(Boolean), t = cars[0], stop = cars.length === 1 ? t.stops.find((s) => s.orders.some((u) => u.so === l.so)) : null, bed = l.kind === 'bed', L = bed ? [l.item] : l.items;
    const kind = !bed ? 'ของแถม' : isBed(l.item.n) ? 'ที่นอน' : 'สินค้า', more = [cars.length > 1 && cars.length + ' คันไปด้วยกัน', stop && 'จุดส่ง ' + stop.no + '/' + t.stops.length, bed ? l.gifts && 'มีของแถมอีกใบ' : l.beds && 'มีสินค้าอีก ' + l.beds + ' ชิ้น'].filter(Boolean);
    const row = (x) => { const z = bed ? sized(x.n) : { n: x.n, z: '' }; return '<div class="r"><p><span>' + esc(z.n) + '</span>' + (x.s ? ' <code>(' + esc(x.s) + ')</code>' : '') + (z.z ? ' <em>' + z.z + ' ฟุต</em>' : '') + '</p>' + (x.qa ? '<i>เบิก ' + from(x.qa) + '</i>' : '') + '<b>×' + (bed ? 1 : x.q || '?') + '</b></div>'; };
    return '<section class="tk-lb pl ' + l.kind + '"><div class="tp"><div class="nm"><small>Picklist ' + kind + '</small><b>' + esc(cars.length ? cars.map(carText).join(' / ') : 'ไม่ระบุรถ') + '</b></div><em>' + (bed ? 'BED' : 'GIFT') + '</em><div class="qr">' + (o.qr ? o.qr(l.so) : '') + '</div>' +
      '<div class="so"><b>Order: ' + esc(l.so) + '</b>' + (l.n > 1 ? '<i>' + l.i + '/' + l.n + '</i>' : '') + '<strong>' + esc(l.at) + (/^\d{2}\.\d{2}$/.test(l.at) ? 'น' : '') + '</strong></div><div class="sb">' + dmy(o.day) + (l.sup ? ' | Sup: ' + esc(l.sup) : '') + more.map((x) => ' <b>' + esc(x) + '</b>').join('') + '</div></div>' +
      '<div class="cu"><div><span>ลูกค้า</span><b>' + esc(l.cust) + '</b></div><div><span>ที่อยู่</span><b>' + esc(l.addr) + '</b></div></div>' +
      '<div class="it' + (bed ? ' one' : '') + '"><small>' + (bed ? 'รายการสินค้า' : 'ของแถม') + '</small>' + L.map(row).join('') + '</div>' + (L.some((x) => x.qa) ? band(L) : '') + (o.no ? '<div class="no">#' + String(o.no).padStart(4, '0') + '</div>' : '') + '</section>';
  }

  /** ของน้อยตัวใหญ่ ของเยอะย่อทีละนิดจนพอดี ถึงขนาดที่ยังอ่านออกแล้วยังล้น ให้ชื่อเหลือบรรทัดเดียว รหัสกับจำนวนอยู่ครบเสมอ */
  function fit(root) {
    const tall = root.classList.contains('tall');
    root.querySelectorAll('.tk-lb.pl').forEach((s) => {
      const e = s.querySelector('.it'), cu = s.querySelector('.cu'), one = e.classList.contains('one'), P = Array.from(e.querySelectorAll('p')), over = () => e.scrollHeight > e.clientHeight + 1 || (!e.classList.contains('cut') && P.some((p) => p.scrollWidth > p.clientWidth + 1)), to = (x, z, min) => { x.style.fontSize = z + 'pt'; while (over() && z > min) { z -= 0.5; x.style.fontSize = z + 'pt'; } };
      e.classList.remove('cut'); cu.style.fontSize = ''; to(e, one ? 24 : tall ? 13 : 16, one ? 12 : 8.5); if (!over()) return; to(cu, 9, 6); if (!over()) return; e.classList.add('cut'); to(e, 8.5, 6);
    });
  }

  /* ══ ใบคุม A4 ══ */
  const BANK = [[/kbank|กสิกร|kasikorn/i, 'KBank (กสิกร)'], [/krungsri|กรุงศรี/i, 'Krungsri (กรุงศรี)'], [/ktb|กรุงไทย/i, 'KTB (กรุงไทย)'], [/bbl|กรุงเทพ/i, 'BBL (กรุงเทพ)'], [/scb|ไทยพาณิชย์/i, 'SCB (ไทยพาณิชย์)'], [/ttb|ทหารไทย/i, 'TTB (ทหารไทย)'], [/aeon|อิออน/i, 'AEON (อิออน)']];
  const bank = (c, at) => '<span class="bk">🏧 ' + esc((BANK.find((x) => x[0].test(c)) || [0, c])[1]) + (at ? ' จุด ' + at.join(', ') : '') + '</span>', hr = (v) => esc(v) + (/^\d{2}\.\d{2}$/.test(v) ? 'น' : '');
  /** หัวใบ: กรอบเดียวกับแอปเดิม โลโก้ + ชื่อบริษัทซ้าย ชื่อรถตัวใหญ่ขวา */
  const top = (t, o, th, en) => '<div class="dh"><div class="l"><div class="lg">' + G.TeamLogo.svg() + '<p><b>' + CO.n + '</b>' + CO.a + '</p></div><div class="mt"><p><b>' + th + '</b>' + en + '</p><span>📅 ' + dmy(o.day) + '</span><span>📍 ' + t.stops.length + ' จุดส่ง</span></div></div><div class="tr"><small>รถ / TRUCK</small><b>' + esc(carText(t)) + '</b></div></div>';
  /** บรรทัดเล็กท้ายทุกแผ่น: แผ่นหลุดจากชุดก็ยังรู้ว่าของคันไหน วันไหน ทีมไหน */
  const tail = (t, o, n) => '<tfoot><tr><td' + (n ? ' colspan="' + n + '"' : '') + '><p class="ft">' + esc(carText(t)) + ' · ' + dmy(o.day) + (o.team ? ' · ' + esc(o.team) : '') + '</p></td></tr></tfoot>';

  function job(t, o) {
    const R = T(), edc = R.machines(t), door = R.spots(t, (s) => s.door), name = (x) => (x.s ? ' <code>(' + esc(x.s) + ')</code>' : '') + (x.qa ? ' <i class="qa">เบิก ' + from(x.qa) + '</i>' : '');
    /* ออเดอร์ที่มีที่นอนอันเดียว ของแถมเริ่มบรรทัดเดียวกับที่นอนเหมือนใบเดิม · มีหลายอัน ของแถมลงต่อท้าย ไม่ให้เข้าใจผิดว่าเป็นของที่นอนอันไหน · ทุกบรรทัดมีช่องติ๊ก */
    const rows = (s) => { let n = 0; return s.orders.map((u) => { const at = u.beds.length > 1 ? u.beds.length : 0; return Array.from({ length: Math.max(u.beds.length, at + u.gifts.length, 1) }, (_, i) => { const b = u.beds[i], g = u.gifts[i - at], z = b ? sized(b.n.replace(/(\d)\s*ft$/i, '$1 ฟุต')) : null;
      return '<tr><td class="n">' + (++n) + '</td><td>' + esc(u.sup) + '</td><td>' + esc(u.so) + '</td><td>' + (b ? '<b>' + esc(z.n) + '</b>' + name(b) : '') + '</td><td>' + (z && z.z ? z.z + ' ฟุต' : '') + '</td><td class="q">' + (b ? b.q || '?' : '') + '</td><td>' + (g ? esc(g.n.replace(/^(แ|เเ)ถม\s*[-–]\s*/, '')) + name(g) : '') + '</td><td class="q">' + (g ? g.q || '?' : '') + '</td><td class="k"><i></i></td></tr>'; }).join(''); }).join(''); };
    const stop = (s) => '<tr class="stp"><td><div class="stop"><div class="sh"><i>' + s.no + '</i><div><b>' + esc(s.cust) + '</b>' + s.orders.map((u) => u.plat).filter(Boolean).map((x) => '<span class="pf">🛒 ' + esc(x) + '</span>').join('') + s.cards.map((c) => bank(c)).join('') + '</div><strong>' + (s.at ? '🕐 ' + hr(s.at) : 'ไม่มีเวลานัด') + '</strong></div>' +
      '<div class="sa"><span>📍 ' + (esc(s.addr) || 'ไม่มีที่อยู่') + '</span>' + (s.phones.length ? s.phones : ['ไม่มีเบอร์']).map((x) => '<span class="ph">📞 ' + esc(x) + '</span>').join('') + (s.joint.length ? '<span>🚚 ไปด้วยกันกับ ' + esc(s.joint.join(', ')) + '</span>' : '') + '</div>' +
      '<table class="it"><tr><th>#</th><th>Sup</th><th>Order</th><th>แบรนด์</th><th>ขนาด</th><th>จำนวน</th><th>ของแถม</th><th>จน.แถม</th><th>✓</th></tr>' + rows(s) + '</table>' +
      '<div class="sf"><div><i>⚠️</i><span>' + (s.notes.map(esc).join('<br>') || '<em>ไม่มีหมายเหตุ</em>') + '</span></div><div' + (s.door ? ' class="on"' : '') + '><i>💰</i><span>' + (s.pays.map(esc).join('<br>') || '<em>ไม่มีข้อมูล</em>') + '</span></div></div></div></td></tr>';
    return '<table class="tk-a4 dn"><tbody><tr><td>' + (o.team ? '<div class="tm"><span>เอกสารสำหรับทีม / FOR TEAM</span><b>' + esc(o.team) + '</b></div>' : '') + top(t, o, 'ใบนำส่งสินค้า', 'DELIVERY ORDER') +
      '<div class="bx"><span>สินค้า <b>' + R.total(t.stops, 'beds') + ' ชิ้น</b></span><span>ของแถม <b>' + R.total(t.stops, 'gifts') + ' ชิ้น</b></span><span>เก็บเงินหน้าบ้าน <b>' + (door.length ? 'จุด ' + door.join(', ') : 'ไม่มี') + '</b></span><span>เครื่องรูดบัตรที่ต้องเบิก ' + (edc.map((x) => bank(x.c, x.at)).join(' ') || '<b>ไม่มี</b>') + '</span></div></td></tr>' + t.stops.map(stop).join('') + '</tbody>' + tail(t, o) + '</table>';
  }

  function sign(t, o) {
    const br = (s, f) => s.orders.map(f).filter(Boolean).map(esc).join('<br>') || '-', line = '<td class="w"><i></i></td>';
    return '<div class="tk-a4 dn">' + top(t, o, 'ใบเซ็นรับสินค้า', 'PROOF OF DELIVERY') + '<table class="pod"><thead><tr><th>#</th><th>Order</th><th>Platform ID</th><th>ชื่อลูกค้า</th><th>เวลานัด</th><th>เวลาจัดส่งจริง / ลายเซ็นส่ง</th><th>ลายเซ็นผู้รับ</th><th>หมายเหตุ</th></tr></thead><tbody>' +
      t.stops.map((s) => '<tr><td>' + s.no + '</td><td>' + br(s, (u) => u.so) + '</td><td>' + br(s, (u) => u.plat) + '</td><td>' + esc(s.cust) + '</td><td>' + (hr(s.at) || '-') + '</td>' + line + line + '<td></td></tr>').join('') + '</tbody>' + tail(t, o, 8) + '</table><p class="agr">' + CO.ok + '</p></div>';
  }

  /** ลายจุดของ QR เป็นเส้นคม ๆ ไม่ใช่รูป พิมพ์เล็กก็ยังยิงติด */
  function qr(text) {
    const q = new G.QRCode(G.document.createElement('div'), { text: String(text), width: 64, height: 64, correctLevel: G.QRCode.CorrectLevel.M })._oQRCode, n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) { let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += 'M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z'; x += w; }
    return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges" role="img" aria-label="QR ' + esc(text) + '"><path d="' + d + '"/></svg>';
  }

  G.TruckDocs = { label, band, job, sign, qr, fit, sized, esc, CO: CO.n };
})(typeof window !== 'undefined' ? window : globalThis);
