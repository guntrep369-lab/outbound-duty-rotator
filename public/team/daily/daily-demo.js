/** @file daily-demo.js — ของโหมดซ้อม (?team=demo): ไฟล์ ERP สมมติกับยอดย้อนหลังสมมติ เลขทุกตัวแต่งขึ้น */
(function (G) {
  'use strict';
  const H = ['หมายเลขลายน้ำ', 'หมายเลขออเดอร์ภายใน', 'บริษัทขนส่ง', 'หมายเลขพัสดุ', 'จำนวน', 'สถานะ', 'สถานะขนส่ง', 'ที่อยู่ผู้รับ', 'วันที่สร้าง', 'แพลตฟอร์ม'];
  /* ขนส่ง, รับแล้ว, รอรับ, ยังแพ็กไม่เสร็จ, ยกเลิก */
  const MIX = [['Flash Express Thailand', 520, 140, 0, 21], ['SPX Express', 160, 90, 0, 9], ['J&T Express', 0, 180, 0, 3], ['Best Express', 0, 150, 0, 4], ['Flash Express Bulky', 88, 30, 0, 2], ['Kerry Express', 0, 40, 0, 1], ['Lunio', 0, 22, 0, 0]], CH = ['TikTok', 'TikTok', 'TikTok', 'Shopee', 'Shopee', 'Lazada', 'MiniShop'];
  const ST = [['ขนส่ง', 'รับสำเร็จแล้ว'], ['ขนส่ง', 'รอรับ'], ['รอดำเนินการ', ''], ['ยกเลิก', '']];
  /** ตารางเดียวกับที่อ่านได้จากไฟล์จริง · day = วันของงาน */
  function sheet(day) {
    const out = [H]; let i = 0;
    MIX.forEach((m) => [0, 1, 2, 3].forEach((k) => { for (let n = 0; n < m[k + 1]; n++) { i++; out.push([String(i), String(7000000 + i), m[0], 'DEMO' + i, String(i % 3 ? 1 : 2), ST[k][0], ST[k][1], 'ที่อยู่สมมติ', day + ' 0' + (i % 9) + ':15:00', CH[i % CH.length]]); } }));
    const a = out[1].slice(); a[5] = 'ยกเลิก'; a[6] = ''; out.push(a); return out;      // ยกเลิกแล้วออกใหม่ 1 ใบ
  }
  const hist = (d) => [1830, 2240, 1610, 1475, 1590, 1720, 1685].map((n, i) => [G.DailyCore.shift(d, i - 7), n]);
  const CFG = { url: 'demo', to: ['data@example.com', 'outbound@example.com'], cc: [], lang: 'en' };
  G.DailyDemo = { sheet, hist, CFG };
})(typeof window !== 'undefined' ? window : globalThis);
