/**
 * @file ord-line.js — 1 ออเดอร์อ่านยังไงให้เร็ว: ชื่อสินค้าแบ่งเป็นชื่อหลักกับยี่ห้อ · ของแถมแยกบรรทัด · สีกับรูปของแต่ละสถานะ · เรียงตามหัวตาราง (ไม่ยุ่งกับหน้าจอ)
 *
 * OrdLine.name(ชื่อสินค้า) → {g: เป็นของแถมไหม, h: ชื่อหลัก + ขนาด (ตัวหนา), r: ยี่ห้อ รุ่น สี}   'แถม - ผ้านวม 6FT ตัวอย่าง Cloud' → {g: true, h: 'ผ้านวม 6FT', r: 'ตัวอย่าง Cloud'}
 * OrdLine.pack(รายการ [{s, n, q}], สูงสุดกี่บรรทัด) → {main, free, more: ซ่อนไปกี่รายการ} ของที่ต้องเบิกจาก QA / Return ขึ้นก่อน
 * OrdLine.qty(ออเดอร์) → รวมกี่ชิ้น
 * OrdLine.look(ออเดอร์) → [สี, รูป] · 1 สี = 1 ความหมาย และทุกสถานะมีรูปของตัวเอง คนตาบอดสีก็แยกได้
 *   no เทา งานปกติ · wr เหลือง ต้องเติมข้อมูลหรือต้องดู · bad แดง หยุดก่อน ห้ามส่งออก · ok เขียว เสร็จ · gy จาง ไม่ส่งวันนี้   (ม่วง = กดได้ หรือกำลังเลือก ห้ามใช้บอกสถานะ)
 * OrdLine.icon(รูป) → svg · สีอยู่ใน orders.css (.si) โหมดมืดเปลี่ยนตามเอง
 * OrdLine.sort(รายการ, so | n | q) → เรียงตามเลข ชื่อของ หรือจำนวนมากก่อน
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, N = G.OrdTrack, GIFT = /^[แเ]{1,2}ถม\s*-?\s*/, SIZE = /^.*?\d+(?:\.\d+)?(?:x\d+)*\s?(?:FT|CM|ฟุต)(?![A-Za-z])/i, THAI = /^[\u0E00-\u0E7F][^A-Za-z(]*/, ORD = Object.keys(C.SRC).concat(''), rank = (i) => ORD.indexOf(C.src(i.s));

  function name(n) {
    const t = String(n || '').trim(), s = t.replace(GIFT, ''), z = SIZE.exec(s), w = THAI.exec(s), h = z && z[0].length < 45 ? z[0] : w ? w[0] : s;
    return { g: s !== t, h: h.trim(), r: s.slice(h.length).trim() };
  }
  function pack(items, max) {
    const l = items.map((i) => Object.assign({}, i, name(i.n))).sort((a, b) => rank(a) - rank(b)), all = l.filter((i) => !i.g), main = max ? all.slice(0, max) : all, free = l.filter((i) => i.g);
    return { main, free, more: all.length - main.length };
  }
  const qty = (o) => o.items.reduce((a, i) => a + (i.q || 0), 0);

  /** เรื่องที่ห้ามปล่อยของออกจนกว่าจะเคลียร์: ยกเลิกหลังแพ็ก · ของในกล่องไม่ตรงแล้ว · อาจส่งซ้ำ */
  const RED = ['pull', 'chg', 'dup', 'two'], red = (n) => RED.includes(n.k);
  function look(o) {
    const k = N.stage(o); if (k === 'need') return o.st === 'stop' || o.need.some(red) ? ['bad', 'stop'] : ['wr', 'warn'];
    if (k === 'lab') return o.lab.k === 'old' ? ['wr', 'warn'] : ['no', 'lab']; if (k === 'wait') return ['no', o.part || o.busy ? 'half' : 'wait'];
    return { done: ['ok', 'done'], post: ['gy', 'post'], off: ['gy', 'off'], erp: ['gy', 'erp'] }[k];
  }
  const LID = '<path class="l" d="M4 7.5 1.2 3.9M16 7.5l2.8-3.6"/>', BOX = ['wait', 'lab', 'half', 'done'], IC = {
    /* งานปกติเป็นกล่อง: เส้นประ ยังไม่พิมพ์ใบ · เปิดฝา รอแพ็ก · เปิดฝามีของครึ่งกล่อง แพ็กบางส่วน · ปิดฝาติดเทป เสร็จ (ฝา 2 ข้างกับเทปขยับได้ ดู .seal ใน orders.css) */
    wait: LID + '<path class="l" d="M4 7.5h12v8.7H4z"/>', lab: LID + '<path class="l" d="M4 7.5h12v8.7H4z" stroke-dasharray="2.6 1.9"/>', half: LID + '<path class="l" d="M4 7.5h12v8.7H4z"/><path class="f" d="M4 11.8h12v4.4H4z"/>',
    done: '<path class="f" d="M3 7.4h14v8.4a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 15.8z"/><path class="f bxl" d="M3 3.6h7v3H3z"/><path class="f bxr" d="M10 3.6h7v3h-7z"/><path class="bxt" d="M8.7 3.6h2.6v7.2H8.7z"/>', warn: '<path class="tri" d="M8 1.8 14.8 14H1.2z"/><path class="tm1" d="M8 6v3.6M8 11v1.5"/>', stop: '<path class="f" d="M5 .8h6L15.2 5v6L11 15.2H5L.8 11V5z"/><path class="w" d="M8 4v5M8 10.7v1.6"/>',
    off: '<path class="l" d="m3.5 3.5 9 9m0-9-9 9"/>', post: '<circle class="l" cx="8" cy="8" r="5.8"/><path class="l" d="M8 4.8V8l2.2 1.6"/>', erp: '<path class="l" d="M3 8h10"/>',
  };
  const icon = (k) => '<svg class="si' + (BOX.includes(k) ? ' sb" viewBox="0 0 20 18' : '" viewBox="0 0 16 16') + '" aria-hidden="true">' + IC[k] + '</svg>';

  const first = (o) => { const p = pack(o.items); return (p.main[0] || p.free[0] || { n: '' }).n.replace(GIFT, ''); }, BY = { so: (a, b) => a.so.localeCompare(b.so, 'en', { numeric: true }), n: (a, b) => first(a).localeCompare(first(b), 'th', { numeric: true }), q: (a, b) => qty(b) - qty(a) };
  const sort = (l, k) => (BY[k] ? l.map((o, i) => [o, i]).sort((a, b) => BY[k](a[0], b[0]) || a[1] - b[1]).map((x) => x[0]) : l);

  G.OrdLine = { name, pack, qty, look, red, icon, sort };
})(typeof window !== 'undefined' ? window : globalThis);
