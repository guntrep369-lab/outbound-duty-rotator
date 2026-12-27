/** @file item-demo.js — ไฟล์รายชื่อสินค้าตัวอย่างของโหมดซ้อม (สมมติทั้งหมด): หัวตารางแบบที่ ERP ส่งออก มีคอลัมน์ที่ไม่ใช้ปน · ขาดรหัสที่อยู่ในไฟล์งานตัวอย่าง 1 ตัว ไว้ลองกดเพิ่ม */
(function (G) {
  'use strict';

  const MISS = 'FRE9990000077';
  function sheet(db) {
    const l = Object.keys(db.P).filter((s) => db.P[s].n && db.P[s].n !== s && !G.ScanRead.bare(s) && s !== MISS).sort().map((s, i) => [s, db.P[s].n, '', i % 3 ? '' : '88599900' + String(1000 + i), /ที่นอน/.test(db.P[s].n) && !/ผ้า|ถุง/.test(db.P[s].n) ? 'ที่นอน' : 'เครื่องนอน', 990 + i, i % 7]);
    const more = []; ['ที่นอน ตัวอย่าง P', 'ที่นอน ตัวอย่าง Q', 'ท็อปเปอร์ ตัวอย่าง R', 'ผ้าปูที่นอน ตัวอย่าง S', 'ปลอกหมอน ตัวอย่าง T'].forEach((n, i) => ['3.5 ฟุต', '5 ฟุต', '6 ฟุต'].forEach((z, j) => more.push(['ERP99900' + String(10100 + i * 10 + j), n, z, '88599910' + (1000 + i * 10 + j), i < 3 ? 'ที่นอน' : 'เครื่องนอน', 1500 + i, j])));
    return [['รายงานสินค้า', '', '', '', '', '', ''], ['SKU', 'Product Name', 'Color & Spec', 'Barcode', 'Category', 'Price', 'Stock']].concat(l, more, [['', '', '', '', 'รวม', 99999, 60]]);
  }
  G.ItemDemo = { sheet, MISS };
})(typeof window !== 'undefined' ? window : globalThis);
