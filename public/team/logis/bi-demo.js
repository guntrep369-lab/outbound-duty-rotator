/**
 * @file bi-demo.js — ไฟล์ Business Idea ตัวอย่าง (แต่งขึ้นทั้งหมด) หัวตารางเหมือน bi-template.xlsx
 * BiDemo.sheet(วัน) → ตาราง: กล่องเดียว · ที่นอน + ของแถม · 3 กล่อง · ไม่บอกขนาดกล่อง · ไม่มีที่อยู่ · ยกเลิก · เลขงานข้าม
 * BiDemo.pick(วัน) → [ชีตที่นอน, ชีตของแถม, Box Nim, ชีตบิล] หน้าตาเหมือนไฟล์ Pick List BI ของโลจิส
 */
(function (G) {
  'use strict';
  const HEAD = ['วันที่ส่ง', 'เลขออเดอร์', 'เลขงาน', 'ชื่อผู้รับ', 'เบอร์โทร', 'ที่อยู่', 'รหัสสินค้า', 'ชื่อสินค้า', 'จำนวน', 'ขนาดกล่อง', 'กล่องที่', 'เก็บเงินปลายทาง', 'หมายเหตุ', 'สถานะ'];
  const BED = (z) => ['BED999000002' + { 6: 2, 5: 1, 3.5: 3 }[z], 'ที่นอน ตัวอย่าง A ' + z + ' ฟุต'], PIL = ['FRE9990000039', 'แถม - หมอน ตัวอย่าง B'], DUV = ['FRE9990000046', 'แถม - ผ้านวม ตัวอย่าง C 6 ฟุต'], PRO = ['FRE9990000053', 'แถม - ผ้ารองกันเปื้อน ตัวอย่าง D 5 ฟุต'];
  function sheet(day) {
    const p = day.split('-'), con = (n) => 'BI HRZ ' + p[2] + p[1] + p[0].slice(2) + String(n).padStart(4, '0');
    const who = (n, tel, addr) => ['ลูกค้าตัวอย่าง ' + n, tel, addr], r = (so, n, w, it, q, z, o) => [day, so, con(n)].concat(w, it, [q, z || '', '', (o && o.cod) || '', (o && o.note) || '', (o && o.st) || '']);
    const a = who(1, '0800000001', '88/1 หมู่บ้านสมมติ ถ.ตัวอย่าง ต.สมมติ อ.เมือง เชียงใหม่ 50000'), b = who(2, '0800000002', '88/2 ถ.สมมติ 5 ต.ตัวอย่าง อ.หาดสมมติ สงขลา 90000'), c = who(3, 800000003, '88/3 หมู่ 4 ซ.ตัวอย่าง 12 ถ.เลียบคลองสมมติ ต.ตัวอย่างใหญ่ อ.เมือง ขอนแก่น 40000'), d = who(4, '0800000004', ''), e = who(5, '0800000005', '88/5 ถ.สมมติ อ.เมือง ระยอง 21000');
    return [HEAD, r('XX-70001', 1, a, BED(6), 1), r('XX-70002', 2, b, BED(6), 1), r('XX-70002', 2, b, PIL, 2, 'M'),
      r('XX-70010', 3, c, BED(5), 2, '', { cod: 12900, note: 'โทรก่อนส่ง 1 วัน' }), r('XX-70010', 3, c, PIL, 4, 'L'), r('XX-70010', 3, c, DUV, 1, 'L'), r('XX-70010', 3, c, PRO, 2, 'L'),
      r('XX-70011', 5, d, PIL, 2), r('XX-70011', 5, d, DUV, 1), r('XX-70003', 6, e, BED(3.5), 1, '', { st: 'ยกเลิก' })];
  }
  const PICK = ['No.', '', ' Date', 'Sup', 'Order ID', 'เลข consign', 'Invoice', 'แบรนด์', 'ขนาด', 'จำนวน', 'ของแถม', 'จำนวน', 'ชื่อลูกค้า', 'ที่อยู่'];
  function pick(day) {
    const d = 'Mon, ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+day.slice(5, 7) - 1] + ' ' + +day.slice(8), who = (n) => ['ลูกค้าตัวอย่าง ' + n, '88/' + n + ' ถ.สมมติ อ.เมือง ระยอง 21000'];
    const r = (i, so, bed, gift, n, z) => [i, i + so, so ? d : '', so ? 'Business Idea HRZ' : '', so, so ? 'BI HRZ ' + day.slice(8) + day.slice(5, 7) + day.slice(2, 4) + String(n).padStart(4, '0') : '', '', bed ? bed[0] : '', bed ? bed[1] : '', bed ? bed[2] : '', gift ? gift[0] : '', gift ? gift[1] : ''].concat(so ? who(n) : ['', ''], z === undefined ? [] : [z]), no = (i, z) => r(i, '', null, null, 0, z);
    const a = [PICK, r(1, 'XX-70101', ['Sample A Mattress (BED9990000022)', 'King', 1], null, 1), r(2, 'XX-70102', ['Sample A Mattress (BED9990000023)', 'Single', 1], null, 2), no(3), no(4)], b = [PICK.concat('Phone 1'), r(1, 'XX-70102', null, ['แถม - หมอน ตัวอย่าง B (FRE9990000039)', 2], 2, 'SS'), r(2, 'XX-70103', null, ['Sample Leg Massager (FRE9990000060)', 1], 3, 'L3'), r(3, 'XX-70104', null, ['แถม - ผ้านวม ตัวอย่าง C 6 ฟุต (FRE9990000046)', 1], 4, '#N/A'), no(4, '#N/A')];
    const c = [['เลขออเดอร์', 'เลข consign', 'แบรนด์', 'ขนาด', 'จำนวน', 'ของแถม', 'จำนวน', 'กล่อง', 'ขื่อลูกค้า', 'ที่อยู่ลูกค้า']], e = [['Pick List', '*XX-70101*'], ['XX-70101', 'BI HRZ'], ['รายการ :', 'Sample A Mattress'], ['ขนาด :', 'King']];
    a.sheet = 'ออเดอร์ที่นอน'; b.sheet = 'ออเดอร์ของแถม'; c.sheet = 'Box Nim '; e.sheet = 'บิลรายการที่นอน'; return [a, b, c, e];
  }
  G.BiDemo = { sheet, pick, HEAD };
})(typeof window !== 'undefined' ? window : globalThis);
