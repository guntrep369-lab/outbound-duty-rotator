/**
 * @file truck-docs.js — หน้าตาใบของรถบริษัท: ป้ายติดของ 150×100 / 100×150 · ใบงานคนรถ A4 · ใบเซ็นรับสินค้า A4
 *
 * TruckDocs.label(ป้าย, {day, cars: {key: คัน}, qr, no: ใบที่เท่าไรของชุดที่พิมพ์}) · job(คัน, {day, team}) · sign(คัน, {day, logo}) → HTML (ข้อมูลมาจาก truck-read.js)
 * TruckDocs.qr(ข้อความ) → SVG ของ QR (ต้องโหลด QRCode แล้ว) · TruckDocs.fit(กล่อง) ย่อตัวหนังสือในป้ายให้พอดีใบ ไม่มีรายการไหนถูกตัดหาย
 *
 * ป้าย: หน้าตาเหมือน Picklist ของแอปเดิม (transport-docs/) น้องหยิบมาชินแล้ว ทุกอย่างอยู่ที่เดิม · QR = เลขออเดอร์ (จอยิงตรวจเลือกใบจากของชิ้นแรกเอง)
 *   ต่างจากเดิมแค่: ตัวหนังสือของรายการใหญ่จนเต็มใบ · เลขชิ้นนับทั้งออเดอร์ · บอกจุดส่งกับใบอื่นของออเดอร์เดียวกัน · ที่อยู่ไม่ถูกตัด · ของที่ต้องเบิกจาก QA / Return (qa: true / 'RT') มีป้ายในแถวและแถบดำท้ายใบ
 * ใบงานคนรถ: 1 คัน 1 ชุด หัวใบซ้ำทุกแผ่น แผ่นหลุดก็ยังรู้ว่าของคันไหน · ชื่อทีมเป็นกรอบหนา ไม่ใช่พื้นดำ (พื้นดำหายเมื่อไม่ได้ติ๊กพิมพ์พื้นหลัง)
 * ใบเซ็นรับ: ไม่มีเบอร์กับที่อยู่ เพราะลูกค้าทุกบ้านเห็นใบเดียวกันตอนเซ็น
 */
(function (G) {
  'use strict';

  const T = () => G.TruckRead, esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const CO = { n: 'บริษัท ฮอริซอน กรุ๊ป (ประเทศไทย) จำกัด', ok: 'ข้าพเจ้ายินยอมให้ภาพถ่ายที่ทางบริษัทฯได้บันทึกไว้ เป็นลิขสิทธิ์ของทางบริษัทฯในการนำไปใช้ต่อใดๆก็ได้' };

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

  /* ══ ใบงานคนรถ ══ */
  function top(t, o, title) {
    return '<thead><tr><td>' + (o.team ? '<div class="team">ใบของทีม <b>' + esc(o.team) + '</b></div>' : '') + '<div class="hd"><div><b>' + title + '</b><span>ส่ง' + esc(T().say(o.day)) + ' · ' + t.stops.length + ' จุด</span></div><strong>' + esc(t.say) + '</strong><em>' + esc(t.who) + '</em></div></td></tr></thead>';
  }
  function job(t, o) {
    const R = T(), edc = R.machines(t), door = R.spots(t, (s) => s.door), box = (h, v) => '<div><small>' + h + '</small><b>' + v + '</b></div>';
    const rows = (s) => { let n = 0; const all = s.orders.reduce((a, u) => a.concat(u.beds.map((x) => ({ x, u })), u.gifts.map((x) => ({ x, u, g: true }))), []);
      return all.map((r) => '<tr' + (r.g ? ' class="g"' : '') + '><td class="r">' + (++n) + '</td><td class="c">' + esc(r.u.so) + '</td><td class="c">' + esc(r.x.s || '–') + '</td><td>' + (r.g ? 'แถม ' : '') + esc(r.x.n) + (r.x.qa ? ' <b class="qa">เบิก ' + from(r.x.qa) + '</b>' : '') + '</td><td class="q">' + (r.x.q || '?') + '</td><td class="k"><i></i></td><td class="k"><i></i></td></tr>').join(''); };
    return '<table class="tk-a4">' + top(t, o, 'ใบงานคนรถ') + '<tbody><tr><td><div class="sum">' + box('สินค้า', R.total(t.stops, 'beds') + ' ชิ้น') + box('ของแถม', R.total(t.stops, 'gifts') + ' ชิ้น') + box('เก็บเงินหน้าบ้าน', door.length ? 'จุด ' + door.join(', ') : 'ไม่มี') + box('เบิกเครื่องรูดบัตร', edc.length ? edc.map((x) => esc(x.c) + ' (จุด ' + x.at.join(', ') + ')').join(' · ') : 'ไม่มี') + '</div></td></tr>' +
      t.stops.map((s) => '<tr class="st"><td><div class="sh"><i>' + s.no + '</i><b>' + esc(s.cust) + '</b><strong>' + (s.at ? esc(s.at) + ' น.' : 'ไม่มีเวลานัด') + '</strong></div>' + (s.joint.length ? '<p class="jt">ไปด้วยกันกับ ' + esc(s.joint.join(', ')) + '</p>' : '') +
        '<p class="ph">โทร <b>' + (esc(s.phones.join('  /  ')) || 'ไม่มีเบอร์') + '</b></p><p>' + (esc(s.addr) || 'ไม่มีที่อยู่') + '</p>' +
        '<table class="gd"><tr><th></th><th>Order</th><th>SKU</th><th>รายการ</th><th>จำนวน</th><th>ขึ้นรถ</th><th>ส่ง</th></tr>' + rows(s) + '</table>' +
        (s.pays.length || s.cards.length ? '<div class="pay' + (s.door ? ' on' : '') + '"><b>' + (s.door ? 'เก็บเงิน' : 'เงิน') + '</b><span>' + s.pays.map(esc).join('<br>') + '</span>' + (s.cards.length ? '<em>เครื่อง ' + esc(s.cards.join(', ')) + '</em>' : '') + '</div>' : '') +
        (s.notes.length ? '<div class="nt"><b>หมายเหตุ</b><span>' + s.notes.map(esc).join('<br>') + '</span></div>' : '') + '</td></tr>').join('') + '</tbody></table>';
  }

  function sign(t, o) {
    return '<table class="tk-a4 sg">' + top(t, o, 'ใบเซ็นรับสินค้า') + '<tbody><tr><td><div class="co">' + G.TeamLogo.svg() + '<b>' + CO.n + '</b></div>' +
      '<table class="gd"><tr><th></th><th>Order</th><th>ลูกค้า</th><th>เวลานัด</th><th>เวลาส่งจริง</th><th>ผู้รับเซ็น</th><th>หมายเหตุ</th></tr>' +
      t.stops.map((s) => '<tr><td class="r">' + s.no + '</td><td class="c">' + s.orders.map((u) => esc(u.so) + (u.plat ? '<br><small>' + esc(u.plat) + '</small>' : '')).join('<br>') + '</td><td><b>' + esc(s.cust) + '</b></td><td class="q">' + esc(s.at || '–') + '</td><td></td><td></td><td></td></tr>').join('') + '</table><p class="agr">' + CO.ok + '</p></td></tr></tbody></table>';
  }

  /** ลายจุดของ QR เป็นเส้นคม ๆ ไม่ใช่รูป พิมพ์เล็กก็ยังยิงติด */
  function qr(text) {
    const q = new G.QRCode(G.document.createElement('div'), { text: String(text), width: 64, height: 64, correctLevel: G.QRCode.CorrectLevel.M })._oQRCode, n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) { let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += 'M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z'; x += w; }
    return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges" role="img" aria-label="QR ' + esc(text) + '"><path d="' + d + '"/></svg>';
  }

  G.TruckDocs = { label, band, job, sign, qr, fit, sized, esc, CO: CO.n };
})(typeof window !== 'undefined' ? window : globalThis);
