/**
 * @file wms-modules.js — the ONE list of top-level modules in the system.
 *
 * Read by wms-shell.js, which renders the sidebar on every page.
 *
 * Adding a module means editing this file only. It lives in public/ because the
 * pages load it directly over HTTP.
 *
 * `path` is relative to the SITE ROOT, so every consumer just prefixes its own
 * way back up ('./' from the root page, '../../' from /transport-docs/kex/).
 */

/**
 * หมวดของโมดูล เรียงตามลำดับที่อยากให้ขึ้นในเมนู
 *
 * เก้าโมดูลเรียงยาวเป็นแถวเดียวโดยลำดับมาจากการทยอยสร้าง ไม่ได้มาจากการใช้งาน
 * คนเปิดมาต้องอ่านทั้งเก้าอันเพื่อหาอันที่ต้องการ การจับกลุ่มทำให้กวาดตาหาได้
 * ทีละหมวดแทน
 *
 * โมดูลที่ไม่มี group จะอยู่บนสุดโดยไม่มีหัวข้อ — ตอนนี้คือสรุปเช้า ซึ่งเป็นหน้า
 * ที่เปิดเป็นอันแรกของวันและพาไปที่อื่นต่อ จึงไม่ควรถูกยัดอยู่ในหมวดใดหมวดหนึ่ง
 * กับสมุดกะ ซึ่งมีเลขงานค้างติดอยู่ (wms-badges.js) — ถ้าอยู่ท้ายหมวดทีมและระบบ
 * จอโน้ตบุ๊กต้องเลื่อนเมนูลงถึงจะเห็นเลข และแถบบนมือถือก็ต้องปัดไปจนสุด
 *
 * `hidden: true` เอาออกจากเมนูแต่หน้ายังอยู่ เปิดตามลิงก์ได้ และพอเปิดอยู่เมนูก็ยังโชว์
 * ว่าอยู่หน้าไหน — ลบ hidden ออกเมื่ออยากให้กลับมาในเมนู
 *
 * เมนูเรียบ (พ.ย. 2026) — เมนูเดิมลายตาเพราะทุกบรรทัดมีทั้งไทย อังกฤษ และไอคอน
 * ชื่อยาวขึ้นสองบรรทัด ตอนนี้จึง:
 *   - `label` ขึ้นเมนูบรรทัดเดียว ตั้งให้สั้นพอไม่ตัดบรรทัดในเมนูกว้าง 240px
 *   - `labelEn` ไม่ขึ้นบนจอแล้ว เหลือเป็นคำอธิบายตอนเอาเมาส์ชี้
 *   - ไอคอนอยู่ที่หัวหมวด (GROUPS.icon) หน้าที่อยู่ในหมวดเป็นตัวหนังสือล้วน
 *     `icon` ของโมดูลใช้เฉพาะหน้าที่ไม่มีหมวด (สมุดกะ, นับสต๊อกใหญ่)
 */
export const GROUPS = [
  { id: 'order',     label: 'ออเดอร์',     labelEn: 'Orders',        icon: 'clipboardList' },
  { id: 'warehouse', label: 'คลังสินค้า',  labelEn: 'Warehouse',     icon: 'warehouse' },
  { id: 'inventory', label: 'สินค้าคงคลัง', labelEn: 'Inventory',     icon: 'layers' },
  { id: 'transport', label: 'ขนส่ง',       labelEn: 'Transport',     icon: 'truck' },
  { id: 'system',    label: 'ทีมและระบบ',  labelEn: 'Team & System', icon: 'settings' },
];

export const MODULES = [
  /* สรุปเช้ามาก่อนทุกอย่าง เพราะเป็นหน้าที่ตอบว่า "วันนี้ต้องดูอะไรก่อน" — พอมี
     เก้าโมดูล การเปิดมาแล้วต้องไล่กดดูทีละอันเพื่อหาว่ามีอะไรผิดปกติคือภาระที่
     ระบบควรรับไปเอง */
  /* สรุปเช้ากับย้อนหลังยังไม่ได้ใช้ในงานจริง ซ่อนไว้ก่อนให้เมนูสั้นลง */
  { id: 'summary', label: 'สรุปเช้า', labelEn: 'Morning Brief', path: 'summary/', icon: 'sunrise', hidden: true },
  { id: 'shiftlog', label: 'สมุดกะ', labelEn: 'Shift Log', path: 'shiftlog/', icon: 'notebook' },
  /* นับสต๊อกใหญ่อยู่นอกหมวด (ผู้ใช้ขอ พ.ย. 2026) — เป็นงานใหญ่ทั้งคลังที่ทุกทีมเข้ามาช่วงนับ
     ไม่ใช่หน้าที่เปิดดูประจำแบบหน้าอื่นในสินค้าคงคลัง ให้กดเข้าได้ทันทีไม่ต้องกางหมวดก่อน */
  { id: 'stocktake', label: 'นับสต๊อกใหญ่', labelEn: 'Stocktake', path: 'stocktake/', icon: 'listChecks' },
  /* สมุดสต๊อกแทนชีต Transaction (ผู้ใช้ขอ 2026-11-18) · เมนูเดี่ยวนอกหมวด (ผู้ใช้ขอ 2026-11-21): เป็นแอปของทีม Inventory
     ใช้ทั้งวัน ระบบใหม่เปิดแล้วหน้านี้มีเมนูของตัวเอง (วันนี้ ขาเข้า ขาออก คุมยอด เอกสาร) ไม่ต้องกางหมวด
     ซ่อน 4 ธ.ค. 2569: หยุดระบบใหม่ บริษัทจะเขียนระบบเอง ยังไม่มีใครใช้หน้านี้ทำงานจริง (หน้ายังอยู่ เปิดตามลิงก์ได้) */
  { id: 'book', label: 'สมุดสต๊อก', labelEn: 'Stock Book', path: 'book/', icon: 'bookOpen', hidden: true },
  { id: 'history', label: 'ย้อนหลัง', labelEn: 'History', path: 'history/', icon: 'history', hidden: true },
  { id: 'order', label: 'เทียบ Order', labelEn: 'Order Compare', path: 'order-compare/', icon: 'clipboard', group: 'order' },
  { id: 'lookup', label: 'ค้นหาออเดอร์', labelEn: 'Order Lookup', path: 'order-lookup/', icon: 'search', group: 'order' },
  { id: 'stock', label: 'สต๊อกคงเหลือ', labelEn: 'Stock on Hand', path: 'stock/', icon: 'package', group: 'warehouse' },
  { id: 'picking', label: 'สรุปหยิบของ', labelEn: 'Picking Sheet', path: 'picking/', icon: 'clipboardList', group: 'warehouse' },
  { id: 'reqpick', label: 'เบิกตามออเดอร์', labelEn: 'Order Requisition', path: 'order-sheet/', icon: 'listChecks', group: 'warehouse' },
  { id: 'warehouse', label: 'เอกสารคลัง', labelEn: 'Warehouse Forms', path: 'warehouse-forms/', icon: 'boxes', group: 'warehouse' },
  /* แพลนรับเข้าของวันนั้น → ควรเก็บโลเคชั่นไหน ใช้สต๊อกชุดเดียวกับหน้า FIFO สต๊อก */
  { id: 'putaway', label: 'จัดที่เก็บ', labelEn: 'Putaway', path: 'putaway/', icon: 'arrowDown', group: 'warehouse' },
  /* ภาพรวมอยู่หัวหมวด หัวหน้าเปิดหน้านี้ก่อนแล้วกดต่อไปหน้าที่มีเรื่องต้องดู */
  { id: 'dashboard', label: 'ภาพรวมสต๊อก', labelEn: 'Stock Overview', path: 'dashboard/', icon: 'gauge', group: 'inventory' },
  { id: 'txstock', label: 'สต๊อกราย Location', labelEn: 'Stock by Location', path: 'stock-location/', icon: 'mapPin', group: 'inventory' },
  { id: 'cutcheck', label: 'เช็คตัดสต๊อก', labelEn: 'Stock Cut Check', path: 'cut-check/', icon: 'scale', group: 'inventory' },
  { id: 'lotpo', label: 'LOT/PO ขายออก', labelEn: 'Lot & PO Out', path: 'lot-po/', icon: 'sheet', group: 'inventory' },
  /* ต่อจาก LOT / PO เพราะใช้ไฟล์ที่โหลดจากหน้านั้นมาจับคู่กับเลขที่เอกสารของบัญชี */
  { id: 'invmatch', label: 'จับคู่ Invoice', labelEn: 'Invoice Match', path: 'invoice-match/', icon: 'receipt', group: 'inventory' },
  { id: 'fifo', label: 'FIFO สต๊อก', labelEn: 'FIFO Stock', path: 'fifo/', icon: 'layers', group: 'inventory' },
  { id: 'balance', label: 'คงเหลือ ณ วันที่', labelEn: 'Stock as of Date', path: 'balance/', icon: 'archive', group: 'inventory' },
  /* นับของบีบสูญญากาศ LOT เก่าทุกเดือน ใช้เครื่องนับของนับสต๊อกใหญ่ (ผู้ใช้ขอ 2026-11-16) */
  { id: 'mfg', label: 'ความเสี่ยง MFG', labelEn: 'MFG Risk Count', path: 'mfg/', icon: 'package', group: 'inventory' },
  /* ประเภทงานรถกับผังงานรถวันนี้ยังไม่ได้ใช้ในงานจริง ซ่อนไว้เหมือนสรุปเช้า */
  { id: 'jobs', label: 'ประเภทงานรถ', labelEn: 'Job Types', path: 'jobs/', icon: 'compass', group: 'transport', hidden: true },
  { id: 'loadplan', label: 'ผังงานรถวันนี้', labelEn: 'Load Plan', path: 'loadplan/', icon: 'map', group: 'transport', hidden: true },
  { id: 'transport', label: 'ทำใบงานขนส่ง', labelEn: 'Transport Docs', path: 'transport-docs/', icon: 'truck', group: 'transport' },
  { id: 'forms', label: 'เอกสารขนส่ง', labelEn: 'Transport Forms', path: 'transport-forms/', icon: 'file', group: 'transport' },
  { id: 'roster', label: 'ตารางกะ', labelEn: 'Shift Schedule', path: 'roster/', icon: 'calendar', group: 'system' },
  { id: 'settings', label: 'ตั้งค่า', labelEn: 'Settings', path: 'settings/', icon: 'settings', group: 'system' },
];

/** Brand text — kept here so the six pages can never drift apart again. */
export const BRAND = {
  // หัวเมนูเหลือบรรทัดเดียว ชื่อเต็มกับคำอธิบายขึ้นตอนเอาเมาส์ชี้
  name: 'WMS',
  full: 'WMS Management',
  by: 'by Gun',
  sub: 'ระบบบริหารคลังสินค้า',
  // Relative to the site root. The same picture is the tab icon (wms-icon-32.png) and the
  // home-screen icon (wms-icon-180.png), linked from every page's <head>.
  logo: 'wms-logo.png',
};

/**
 * Inner markup of the lucide icons used by the sidebar, so the pages render
 * them without pulling in a library.
 * Source: node_modules/lucide-react (calendar-range, clipboard-check, truck, …).
 */
export const ICON_PATHS = {
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  warehouse:
    '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><rect width="12" height="12" x="6" y="10"/>',
  calendar:
    '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M8 2v4"/><path d="M17 14h-6"/><path d="M13 18H7"/><path d="M7 14h.01"/><path d="M17 18h.01"/>',
  clipboard:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  truck:
    '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  file:
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  map:
    '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  mapPin:
    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  search:
    '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  listChecks:
    '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  clipboardList:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  compass:
    '<path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/><circle cx="12" cy="12" r="10"/>',
  sunrise:
    '<path d="M12 2v8"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m8 6 4-4 4 4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
  arrowDown:
    '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  package:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  boxes:
    '<path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z"/><path d="m7 16.5-4.74-2.85"/><path d="m7 16.5 5-3"/><path d="M7 16.5v5.17"/><path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z"/><path d="m17 16.5-5-3"/><path d="m17 16.5 4.74-2.85"/><path d="M17 16.5v5.17"/><path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z"/><path d="M12 8 7.26 5.15"/><path d="m12 8 4.74-2.85"/><path d="M12 13.5V8"/>',
  scale:
    '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  gauge:
    '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  archive:
    '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  layers:
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
  sheet:
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
  receipt:
    '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  bookOpen:
    '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  notebook:
    '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
};
