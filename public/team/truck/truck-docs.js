/**
 * @file truck-docs.js — หน้าตาใบของรถบริษัท: ป้ายติดของ 150×100 / 100×150 · ใบงานคนรถ A4 · ใบเซ็นรับสินค้า A4
 *
 * TruckDocs.label(ป้าย, {day, cars: {key: คัน}, qr}) · job(คัน, {day, team}) · sign(คัน, {day, logo}) → HTML (ข้อมูลมาจาก truck-read.js)
 * TruckDocs.qr(ข้อความ) → SVG ของ QR (ต้องโหลด QRCode แล้ว) · TruckDocs.fit(กล่อง) ย่อตัวหนังสือในป้ายให้พอดีใบ ไม่มีรายการไหนถูกตัดหาย
 *
 * ป้าย: QR = เลขออเดอร์ (จอยิงตรวจเลือกใบจากของชิ้นแรกเอง) · รายการเรียง รหัส ชื่อ จำนวน มีเส้นตาราง เหมือนใบปะหน้า Best
 * ใบงานคนรถ: 1 คัน 1 ชุด หัวใบซ้ำทุกแผ่น แผ่นหลุดก็ยังรู้ว่าของคันไหน · ชื่อทีมเป็นกรอบหนา ไม่ใช่พื้นดำ (พื้นดำหายเมื่อไม่ได้ติ๊กพิมพ์พื้นหลัง)
 * ใบเซ็นรับ: ไม่มีเบอร์กับที่อยู่ เพราะลูกค้าทุกบ้านเห็นใบเดียวกันตอนเซ็น
 */
(function (G) {
  'use strict';

  const T = () => G.TruckRead, esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const CO = { n: 'บริษัท ฮอริซอน กรุ๊ป (ประเทศไทย) จำกัด', ok: 'ข้าพเจ้ายินยอมให้ภาพถ่ายที่ทางบริษัทฯได้บันทึกไว้ เป็นลิขสิทธิ์ของทางบริษัทฯในการนำไปใช้ต่อใดๆก็ได้' };
  const many = (l) => (l.length > 1 ? l.map((c) => c.say.replace('คัน ', '')).join(', ') : l[0].say.replace('คัน ', ''));

  /** 'ที่นอน … 6 ฟุต' → {n: 'ที่นอน …', z: '6'} */
  function sized(n) { const m = /^(.*?)\s*(\d+(?:\.\d+)?)\s*ฟุต$/.exec(n); return m && m[1] ? { n: m[1], z: m[2] } : { n, z: '' }; }
  const isBed = (n) => /^ที่นอน|mattress|ท[๊็]?อปเปอร์|topper/i.test(n) && !/ถุง|คลุม|ปลอก/.test(n);

  function label(l, o) {
    const cars = l.cars.map((k) => o.cars[k]).filter(Boolean), t = cars[0], stop = cars.length === 1 ? t.stops.find((s) => s.orders.some((u) => u.so === l.so)) : null, bed = l.kind === 'bed', it = bed ? sized(l.item.n) : null;
    const more = bed ? [l.n > 1 ? 'ชิ้น ' + l.i + '/' + l.n : '', l.gifts ? 'มีของแถมอีกใบ' : ''] : [l.n > 1 ? 'ใบ ' + l.i + '/' + l.n : '', l.beds ? 'มีสินค้าอีก ' + l.beds + ' ชิ้น' : ''];
    return '<section class="tk-lb ' + l.kind + '"><div class="tp"><div class="car"><small>' + (t && t.no === null ? '' : 'คัน') + '</small><b' + (cars.length > 1 || (t && t.no === null) ? ' class="sm"' : '') + '>' + esc(cars.length ? many(cars) : '–') + '</b><span>' + esc(cars.length === 1 ? t.who : cars.length + ' คันไปด้วยกัน') + '</span></div>' +
      '<div class="at"><b>' + esc(l.at || '–') + '</b><span>' + esc(T().say(o.day).replace(/^วัน/, '')) + '</span>' + (stop ? '<span>จุด <strong>' + stop.no + '</strong>/' + t.stops.length + '</span>' : '') + '</div><div class="qr">' + (o.qr ? o.qr(l.so) : '') + '</div></div>' +
      '<div class="so"><b>' + esc(l.so) + '</b><em>' + (bed ? (isBed(l.item.n) ? 'ที่นอน' : 'สินค้า') : 'ของแถม') + '</em>' + more.filter(Boolean).map((x) => '<span>' + x + '</span>').join('') + '</div>' +
      '<div class="cu"><b>' + esc(l.cust) + '</b> ' + esc(l.addr) + '</div>' +
      (bed ? '<div class="it one"><div><code>' + esc(l.item.s || 'ไม่มีรหัส') + '</code><p>' + esc(it.n) + '</p></div>' + (it.z ? '<strong>' + it.z + '<small>ฟุต</small></strong>' : '') + '</div>'
        : '<div class="it"><table><tr><th>SKU</th><th>รายการ</th><th>จำนวน</th></tr>' + l.items.map((x) => '<tr><td><code>' + esc(x.s || '–') + '</code></td><td><p>' + esc(x.n) + '</p></td><td>' + (x.q || '?') + '</td></tr>').join('') + '</table></div>') + '</section>';
  }

  /** ของน้อยตัวใหญ่ ของเยอะย่อทีละนิดจนพอดี ถึงขนาดที่ยังอ่านออกแล้วยังล้น ให้ชื่อเหลือบรรทัดเดียว รหัสกับจำนวนอยู่ครบเสมอ */
  function fit(root) {
    const tall = root.classList.contains('tall');
    root.querySelectorAll('.tk-lb:not(.bi) .it').forEach((e) => {
      const one = e.classList.contains('one'), over = () => e.scrollHeight > e.clientHeight + 1, to = (min) => { while (over() && z > min) { z -= 0.5; e.style.fontSize = z + 'pt'; } }; let z = one ? 24 : tall ? 13 : 16;
      e.classList.remove('cut'); e.style.fontSize = z + 'pt'; to(one ? 12 : 8.5); if (over()) { e.classList.add('cut'); to(6); }
    });
  }

  /* ══ ใบงานคนรถ ══ */
  function top(t, o, title) {
    return '<thead><tr><td>' + (o.team ? '<div class="team">ใบของทีม <b>' + esc(o.team) + '</b></div>' : '') + '<div class="hd"><div><b>' + title + '</b><span>ส่ง' + esc(T().say(o.day)) + ' · ' + t.stops.length + ' จุด</span></div><strong>' + esc(t.say) + '</strong><em>' + esc(t.who) + '</em></div></td></tr></thead>';
  }
  function job(t, o) {
    const R = T(), edc = R.machines(t), door = R.spots(t, (s) => s.door), box = (h, v) => '<div><small>' + h + '</small><b>' + v + '</b></div>';
    const rows = (s) => { let n = 0; const all = s.orders.reduce((a, u) => a.concat(u.beds.map((x) => ({ x, u })), u.gifts.map((x) => ({ x, u, g: true }))), []);
      return all.map((r) => '<tr' + (r.g ? ' class="g"' : '') + '><td class="r">' + (++n) + '</td><td class="c">' + esc(r.u.so) + '</td><td class="c">' + esc(r.x.s || '–') + '</td><td>' + (r.g ? 'แถม ' : '') + esc(r.x.n) + '</td><td class="q">' + (r.x.q || '?') + '</td><td class="k"><i></i></td><td class="k"><i></i></td></tr>').join(''); };
    return '<table class="tk-a4">' + top(t, o, 'ใบงานคนรถ') + '<tbody><tr><td><div class="sum">' + box('สินค้า', R.total(t.stops, 'beds') + ' ชิ้น') + box('ของแถม', R.total(t.stops, 'gifts') + ' ชิ้น') + box('เก็บเงินหน้าบ้าน', door.length ? 'จุด ' + door.join(', ') : 'ไม่มี') + box('เบิกเครื่องรูดบัตร', edc.length ? edc.map((x) => esc(x.c) + ' (จุด ' + x.at.join(', ') + ')').join(' · ') : 'ไม่มี') + '</div></td></tr>' +
      t.stops.map((s) => '<tr class="st"><td><div class="sh"><i>' + s.no + '</i><b>' + esc(s.cust) + '</b><strong>' + (s.at ? esc(s.at) + ' น.' : 'ไม่มีเวลานัด') + '</strong></div>' + (s.joint.length ? '<p class="jt">ไปด้วยกันกับ ' + esc(s.joint.join(', ')) + '</p>' : '') +
        '<p class="ph">โทร <b>' + (esc(s.phones.join('  /  ')) || 'ไม่มีเบอร์') + '</b></p><p>' + (esc(s.addr) || 'ไม่มีที่อยู่') + '</p>' +
        '<table class="gd"><tr><th></th><th>Order</th><th>SKU</th><th>รายการ</th><th>จำนวน</th><th>ขึ้นรถ</th><th>ส่ง</th></tr>' + rows(s) + '</table>' +
        (s.pays.length || s.cards.length ? '<div class="pay' + (s.door ? ' on' : '') + '"><b>' + (s.door ? 'เก็บเงิน' : 'เงิน') + '</b><span>' + s.pays.map(esc).join('<br>') + '</span>' + (s.cards.length ? '<em>เครื่อง ' + esc(s.cards.join(', ')) + '</em>' : '') + '</div>' : '') +
        (s.notes.length ? '<div class="nt"><b>หมายเหตุ</b><span>' + s.notes.map(esc).join('<br>') + '</span></div>' : '') + '</td></tr>').join('') + '</tbody></table>';
  }

  function sign(t, o) {
    return '<table class="tk-a4 sg">' + top(t, o, 'ใบเซ็นรับสินค้า') + '<tbody><tr><td><div class="co">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="">' : '') + '<b>' + CO.n + '</b></div>' +
      '<table class="gd"><tr><th></th><th>Order</th><th>ลูกค้า</th><th>เวลานัด</th><th>เวลาส่งจริง</th><th>ผู้รับเซ็น</th><th>หมายเหตุ</th></tr>' +
      t.stops.map((s) => '<tr><td class="r">' + s.no + '</td><td class="c">' + s.orders.map((u) => esc(u.so) + (u.plat ? '<br><small>' + esc(u.plat) + '</small>' : '')).join('<br>') + '</td><td><b>' + esc(s.cust) + '</b></td><td class="q">' + esc(s.at || '–') + '</td><td></td><td></td><td></td></tr>').join('') + '</table><p class="agr">' + CO.ok + '</p></td></tr></tbody></table>';
  }

  /** ลายจุดของ QR เป็นเส้นคม ๆ ไม่ใช่รูป พิมพ์เล็กก็ยังยิงติด */
  function qr(text) {
    const q = new G.QRCode(G.document.createElement('div'), { text: String(text), width: 64, height: 64, correctLevel: G.QRCode.CorrectLevel.M })._oQRCode, n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) { let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += 'M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z'; x += w; }
    return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges" role="img" aria-label="QR ' + esc(text) + '"><path d="' + d + '"/></svg>';
  }

  G.TruckDocs = { label, job, sign, qr, fit, sized, esc, CO: CO.n };
})(typeof window !== 'undefined' ? window : globalThis);
