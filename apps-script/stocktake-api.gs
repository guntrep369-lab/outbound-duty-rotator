/**
 * stocktake-api.gs — นับสต๊อกใหญ่ (นับทั้งคลังเป็นรอบ ๆ) ใช้กับหน้า public/stocktake/
 *
 * ผูกกับไฟล์ Google Sheet ใหม่ที่สร้างไว้เก็บผลนับโดยเฉพาะ ไม่ใช่ไฟล์ Transaction
 * สคริปต์นี้ไม่รู้จักสมุด Transaction เลย ยอดตั้งต้นมาจากหน้าเว็บของหัวหน้า ซึ่งดึงจาก tx-api.gs อีกที
 * แล้วส่งมาเก็บไว้ที่นี่ สมุดจริงจึงไม่มีทางถูกแตะจากสคริปต์นี้
 *
 * แท็บที่สคริปต์สร้างเองตอนใช้ครั้งแรก (ไม่ต้องสร้างเอง)
 *   รอบนับ        หนึ่งแถวต่อหนึ่งรอบ ชื่อ วันที่ เวลาตัดยอด สถานะ
 *   ทีมและโซน     ทีม Inventory / คน Audit ของแต่ละรอบนับ และแถวที่ได้ไปนับ
 *   Location      Location ทั้งหมดที่ต้องนับในรอบนั้น พร้อมโซนกับแถว
 *   ยอดตั้งต้น    ยอดในสมุด ณ ตอนตัดยอด ราย Location × SKU × LOT × PO ดึงใหม่ได้ ชุดเก่าไม่ถูกลบ
 *   รายการสินค้า  SKU ทั้งคลังกับ PO → Supplier ให้ช่องพิมพ์ของคนนับมีรายการให้เลือก
 *   บันทึกนับ     ทุกกองที่คนนับกรอก ต่อท้ายอย่างเดียว แก้ = แถวใหม่ที่ชี้แถวเดิม ไม่ลบไม่ทับ
 *   ผลสรุป        ยอดราย Location × SKU × LOT × PO ตอนกดบันทึกผล และยอดสุดท้ายที่อนุมัติตอนปิดรอบ
 *   แผนนับรอบ 2   โลที่ต้องนับซ้ำ เหตุผล ทีมที่ไปนับ และคนที่ห้ามนับ (คนที่นับโลนั้นในรอบ 1)
 *   สาเหตุส่วนต่าง SKU ที่ยอดนับไม่ตรง TRcloud: สาเหตุ จำนวนที่อธิบายได้ หมายเหตุ ต่อท้ายอย่างเดียว ลบ = แถวใหม่ชี้แถวเดิม
 *   ประวัติหัวหน้า ทุกครั้งที่หัวหน้ากดบันทึก ใคร เมื่อไร ทำอะไร ค่าเดิม ค่าใหม่ ต่อท้ายอย่างเดียว ไม่ลบไม่ทับ
 *                 ตัวเลขที่หัวหน้าแก้ในช่องยอดสุดท้ายก็อยู่ที่นี่ (ทุกเครื่องเห็นตรงกัน) ลบรอบก็ไม่ลบประวัติ
 *
 * รหัส
 *   HEAD_TOKEN  หัวหน้า: ตั้งรอบ ส่งยอดตั้งต้น แบ่งทีม ดูความคืบหน้า — ต้องตั้งก่อนใช้
 *   COUNT_TOKEN คนนับ: อ่านรายการ Location / SKU กับส่งผลนับ — ว่างไว้ได้ (ใช้แค่ URL)
 *               หน้าหัวหน้าได้รหัสนี้จากสคริปต์เอง แล้วใส่ในลิงก์ที่ส่งให้คนนับ
 *   คนนับไม่เคยได้ยอดในสมุด ต่อให้เปิดดูคำตอบของสคริปต์เอง และแต่ละทีมได้แค่แถวของทีมตัวเอง
 *   รหัสลิงก์เจ้านาย (รอบเช็คความเสี่ยง MFG) สคริปต์สุ่มให้ทีละรอบ เก็บในค่าตั้งของรอบ ไม่ต้องตั้งเอง
 *               ทำได้แค่ดูรายงานของรอบนั้นกับเลือกคำตัดสิน · หัวหน้าทำลิงก์ใหม่ = ลิงก์เก่าใช้ไม่ได้
 *   รหัสลิงก์ Audit (ทีม Audit ที่นับแยกเอง ไม่ได้ใช้แอป) สุ่มให้ทีละรอบแบบเดียวกัน ทำได้แค่ดูผลนับของ Inventory
 *               ไม่มียอดในสมุด ไม่มีชื่อคนนับ ไม่มีผลของทีมบัญชี · หัวหน้าทำลิงก์ใหม่ = ลิงก์เก่าใช้ไม่ได้
 *
 * ?api=st-rounds&t=…             รายการรอบนับทั้งหมด (หัวหน้า)
 * ?api=st-head&round=…&t=…       ทุกอย่างของรอบ รวมยอดตั้งต้น (หัวหน้า)
 * ?api=st-log&round=…&since=…&t=…   แถวบันทึกนับหลังแถวที่ since ทุกทีม (หัวหน้า)
 * ?api=st-hlog&round=…&t=…      ประวัติหัวหน้าของรอบ ทุกครั้งที่กดบันทึก (หัวหน้า)
 * ?api=st-round&round=…&k=…      รอบ ทีม Location SKU PO สำหรับหน้ากรอก ไม่มียอดในสมุด (คนนับ)
 * ?api=st-mine&round=…&team=…&since=…&k=…   แถวบันทึกนับของทีมเดียว (คนนับ)
 * ?api=st-boss&round=…&b=…       รายงาน MFG ให้เจ้านาย: ยอดตั้งต้น ผลนับ คำตัดสิน + รอบเดือนก่อน (ลิงก์เจ้านาย)
 * ?api=st-look&round=…&a=…&since=…   ผลนับของ Inventory ให้ทีม Audit ค้นราย SKU ไม่มียอดในสมุด (ลิงก์ Audit)
 * POST {op:'st-round-save'}  สร้าง / แก้รอบ (หัวหน้า)
 * POST {op:'st-baseline'}    เก็บยอดตั้งต้นชุดใหม่ (หัวหน้า)
 * POST {op:'st-teams'}       บันทึกทีม / โซน / Location ของรอบ (หัวหน้า)
 * POST {op:'st-status'}      เปลี่ยนสถานะรอบ: ตั้งค่า ↔ นับรอบ 1 ↔ วิเคราะห์ ↔ นับรอบ 2 / นับรอบ 3 (หัวหน้า)
 * POST {op:'st-summary'}     เขียนผลวิเคราะห์ลงแท็บผลสรุป แทนชุดเดิมของรอบ (หัวหน้า)
 * POST {op:'st-plan'}        บันทึกแผนนับรอบ 2 หรือ 3 (pass) และทีมของรอบนับนั้น (หัวหน้า)
 * POST {op:'st-close'}       อนุมัติยอดสุดท้ายและปิดรอบ เก็บชื่อคนอนุมัติกับเวลา ปิดแล้วแก้อะไรไม่ได้อีก (หัวหน้า)
 * POST {op:'st-round-del'}   ลบรอบ (รอบทดลอง / ตั้งผิด) ต้องพิมพ์ชื่อรอบยืนยัน ลบแถวของรอบออกจากทุกแท็บ (หัวหน้า)
 * POST {op:'st-day2'}        ตั้ง / ยกเลิกการแบ่งนับ 2 วัน: โซนกับโลเปิดที่นับวันที่ 2 (หัวหน้า)
 * POST {op:'st-day2-open'}   เปิดนับวันที่ 2 พร้อมรายการโลวันแรกที่ขยับ ต้องนับใหม่ (หัวหน้า)
 * POST {op:'st-day2-keep'}   โลวันแรกที่ขยับ: ใช้ผลนับวันแรก (back = กลับไปนับใหม่) (หัวหน้า)
 * POST {op:'st-count'}       ส่งผลนับเป็นชุด ส่งซ้ำได้ แถวที่เคยรับแล้วไม่ถูกเขียนซ้ำ (คนนับ)
 * POST {op:'st-open'}        เครื่องนี้เปิดโลไหนอยู่ ตอบว่ามีใครในงานเดียวกันเปิดโลนั้นอยู่ (คนนับ ไม่ลงชีต)
 * POST {op:'st-boss-key'}    ทำลิงก์เจ้านายของรอบ MFG รหัสใหม่ทุกครั้ง ลิงก์เก่าใช้ไม่ได้ (หัวหน้า)
 * POST {op:'st-look-key'}    ทำลิงก์ Audit ของรอบ รหัสใหม่ทุกครั้ง ลิงก์เก่าใช้ไม่ได้ (หัวหน้า)
 * POST {op:'st-decide'}      บันทึกคำตัดสินราย SKU ลงค่าตั้งของรอบ (ลิงก์เจ้านาย หรือรหัสหัวหน้า) + Remark ทีม (รหัสหัวหน้า)
 * POST {op:'st-edit'}        หัวหน้าแก้ยอดสุดท้ายหนึ่งแถว (หรือกลับไปใช้ค่าระบบ) ลงประวัติหัวหน้า (หัวหน้า)
 * POST {op:'st-why'}         สาเหตุที่ยอดนับไม่ตรง TRcloud ราย SKU: ใส่ (add) / ลบ (del) ใส่ได้ทั้งก่อนและหลังปิดรอบ (หัวหน้า)
 * POST {op:'st-fix'}         แก้หลังปิดรอบ: เปลี่ยนยอดสุดท้าย / เพิ่มแถวในผลสรุปที่อนุมัติแล้ว ทุกแถวต้องมีเหตุผล (หัวหน้า)
 * ไม่ใส่ api                 บอกแค่ว่าเป็นสคริปต์นี้ ให้หน้าเว็บเช็คว่าใส่ URL ถูกตัว
 *
 * ทุกคำตอบมี v = รุ่นของสคริปต์ หน้าเว็บเทียบกับรุ่นที่ต้องใช้ ลืม Deploy เวอร์ชันใหม่จะขึ้นแถบแดงบอก
 */

/* เพิ่มทีละ 1 ทุกครั้งที่หน้าเว็บต้องใช้ของใหม่จากสคริปต์ (ต้องตรงกับ API_V ใน public/wms-stocktake.js)
   คำใบ้ SKU ของรอบ MFG (hint ใน st-round) ไม่เพิ่มรุ่น: หน้าคนนับดูว่ามีช่อง hint ไหมเอง นับสต๊อกใหญ่จะได้ไม่ขึ้นแถบให้ Deploy
   ลิงก์ Audit (st-look รุ่น 8) ไม่เพิ่ม API_V ในหน้าเว็บ: ปุ่มลิงก์ Audit บอกให้ Deploy เองตอนกด งานนับอย่างอื่นไม่ต้องรอ
   รุ่น 9 นับได้ถึงรอบ 3 และนับ 2 วันมีรอบ 2/3 ของแต่ละวัน: ไม่เพิ่ม API_V ปุ่มรอบ 3 / ปิดรับรอบ 1 วันแรก บอกให้ Deploy เอง
   รุ่น 10 ประวัติหัวหน้า + st-edit / st-hlog: ไม่เพิ่ม API_V สคริปต์รุ่นเก่ายังนับได้ หน้าเว็บบอกให้ Deploy ตรงที่ใช้
   รุ่น 11 รอบ 2/3 นับเฉพาะ SKU: ส่งรายการ SKU ให้มือถือ (แผน [โล, ห้ามนับ, รอบ, SKU]) และลิงก์ Audit (planSku)
     ไม่เพิ่ม API_V สคริปต์เก่า = หน้าหัวหน้าปิดชิปนับเฉพาะ SKU เอง ทุกโลนับทั้งโลแบบเดิม
   รุ่น 12 หมายเหตุคนนับ (st-note แท็บหมายเหตุคนนับ แยกจากบันทึกนับ ยอดไม่เปลี่ยน)
     ไม่เพิ่ม API_V สคริปต์เก่า = มือถือไม่ขึ้นปุ่มจดหมายเหตุ
   รุ่น 13 ใช้ผลวันแรก (st-day2-keep: หัวหน้าเอาโลวันแรกที่ขยับออกจากรายการนับใหม่ ใช้ผลนับวันแรกแทน หรือกลับไปนับใหม่)
     หน้ากรอกได้ mv ในข้อมูลรอบ รายการเปลี่ยน = โหลดรายการโลใหม่เอง · ไม่เพิ่ม API_V
   รุ่น 14 ตามหา diff (st-why แท็บสาเหตุส่วนต่าง: สาเหตุที่ยอดนับไม่ตรง TRcloud ราย SKU) st-head มี why
   รุ่น 15 แก้หลังปิดรอบ (st-fix: แก้ยอดสุดท้าย / เพิ่มแถวในผลสรุปของรอบที่ปิดแล้ว ต้องใส่เหตุผล ลงประวัติหัวหน้า) st-head มี fixes
     ไม่เพิ่ม API_V สคริปต์เก่า = หน้าหัวหน้าเก็บสาเหตุในเครื่องไว้ก่อน Deploy แล้วค่อยกดส่งขึ้นชีต */
var VERSION = 15;

// รหัสหัวหน้า ตั้งเป็นคำที่เดายาก เช่น 'stock-หัวหน้า-2569' แล้วใส่คำเดียวกันในหน้านับสต๊อกใหญ่
var HEAD_TOKEN = '';
// รหัสในลิงก์ของคนนับ ว่างไว้ได้ ถ้าตั้ง คนที่มีแค่ URL สคริปต์จะส่งผลนับไม่ได้
var COUNT_TOKEN = '';

var T_ROUND = 'รอบนับ';
var T_TEAM = 'ทีมและโซน';
var T_LOC = 'Location';
var T_BASE = 'ยอดตั้งต้น';
var T_MASTER = 'รายการสินค้า';
var T_LOG = 'บันทึกนับ';
var T_SUM = 'ผลสรุป';
var T_PLAN = 'แผนนับรอบ 2';
var T_PLAN3 = 'แผนนับรอบ 3';   // หน้าตาเดียวกับแผนรอบ 2 (โลที่รอบ 1 กับรอบ 2 นับไม่ตรงกัน)
var T_HLOG = 'ประวัติหัวหน้า';  // ต่อท้ายอย่างเดียว ไม่มีคำสั่งไหนลบหรือเขียนทับ
var T_NOTE = 'หมายเหตุคนนับ';   // ต่อท้ายอย่างเดียว แก้ = แถวใหม่ชี้แถวเดิม ลบ = แถวใหม่ข้อความว่าง
var T_WHY = 'สาเหตุส่วนต่าง';   // ต่อท้ายอย่างเดียว ลบ = แถวใหม่ที่ช่องลบแถวชี้แถวเดิม

/* หัวตาราง และคอลัมน์ที่ต้องเก็บเป็นข้อความ (เลขเริ่ม 1) ไม่งั้นชีตแปลงเอง: LOT 08 กลายเป็น 8 วันที่กลายเป็นอย่างอื่น */
var TABS = {};
TABS[T_ROUND] = {
  head: ['รหัสรอบ', 'ชื่อรอบ', 'วันที่นับ', 'เวลาตัดยอด', 'สถานะ', 'รอบนับที่เปิด', 'ยอดตั้งต้นชุดที่', 'ดึงยอดเมื่อ',
    'แถวสุดท้ายในสมุด', 'วันขายล่าสุดในสมุด', 'ตั้งค่า', 'สร้างโดย', 'สร้างเมื่อ', 'แก้ล่าสุดโดย', 'แก้ล่าสุดเมื่อ', 'อนุมัติโดย', 'อนุมัติเมื่อ'],
  text: [1, 2, 3, 4, 5, 8, 10, 11, 12, 13, 14, 15, 16, 17],
};
TABS[T_TEAM] = {
  head: ['รหัสรอบ', 'รอบนับ', 'รหัสทีม', 'ประเภท', 'ชื่อทีม', 'คนนับ', 'โซน', 'จำนวนโล', 'บันทึกโดย', 'บันทึกเมื่อ'],
  text: [1, 3, 4, 5, 6, 7, 9, 10],
};
TABS[T_LOC] = {
  head: ['รหัสรอบ', 'Location', 'โซน', 'แถว', 'ที่มา'],
  text: [1, 2, 3, 4, 5],
};
TABS[T_BASE] = {
  head: ['รหัสรอบ', 'ชุดที่', 'Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'ยอดในสมุด', 'เปิดขาย'],
  text: [1, 3, 4, 5, 6, 7, 8, 10],
};
/* แถว PO มี SKU กับ LOT ที่ PO นั้นเคยรับในสมุด (ไม่มียอด) หน้ากรอกใช้เตือนตอน PO / LOT ไม่เข้ากับ SKU */
TABS[T_MASTER] = {
  head: ['รหัสรอบ', 'ชนิด', 'รหัส', 'รหัสเต็ม / Supplier', 'ชื่อสินค้า / วันรับแรกของ PO', 'SKU ที่เคยรับ', 'LOT ที่เคยรับ'],
  text: [1, 2, 3, 4, 5, 6, 7],
};
TABS[T_LOG] = {
  head: ['บันทึกเมื่อ', 'รหัสรอบ', 'รอบนับ', 'รหัสทีม', 'ประเภท', 'คนนับ', 'Location', 'SKU', 'SKU เต็ม', 'LOT', 'PO',
    'จำนวน', 'ชนิด', 'แทนแถว', 'รหัสแถว', 'เครื่อง', 'เวลานับในเครื่อง'],
  text: [2, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17],
};
TABS[T_SUM] = {
  head: ['รหัสรอบ', 'Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'ยอดในสมุด', 'Inventory นับได้', 'Audit นับได้',
    'รอบ 2 นับได้', 'ยอดสุดท้าย', 'ต่าง', 'กลุ่มปัญหา', 'เหตุผล', 'ทีม', 'คนนับ'],
  text: [1, 2, 3, 4, 5, 6, 7, 14, 15, 16, 17],
};
TABS[T_PLAN] = {
  head: ['รหัสรอบ', 'Location', 'แถว', 'เหตุผล', 'ทีมที่ไปนับ', 'ห้ามคนนับ', 'ทีมรอบ 1', 'บันทึกเมื่อ'],
  text: [1, 2, 3, 4, 5, 6, 7, 8],
};
TABS[T_PLAN3] = TABS[T_PLAN];
/* รายการ = สิ่งที่ถูกแก้ (แก้ยอดสุดท้าย: Location|SKU|LOT|PO ของแถว) · ค่าเดิม / ค่าใหม่ เป็นข้อความอ่านง่าย */
TABS[T_HLOG] = {
  head: ['บันทึกเมื่อ', 'รหัสรอบ', 'ชื่อรอบ', 'ทำอะไร', 'โดย', 'รายการ', 'ค่าเดิม', 'ค่าใหม่', 'รายละเอียด'],
  text: [1, 2, 3, 4, 5, 6, 7, 8, 9],
};
/* หมายเหตุที่คนนับจดไว้ให้หัวหน้ารีเช็ค (ไม่ใช่ผลนับ ไม่มีผลกับยอด) */
TABS[T_NOTE] = {
  head: ['บันทึกเมื่อ', 'รหัสรอบ', 'รอบนับ', 'รหัสทีม', 'ประเภท', 'คนจด', 'Location', 'หมายเหตุ', 'รหัสแถว', 'แทนแถว', 'เครื่อง'],
  text: [2, 4, 5, 6, 7, 8, 9, 10, 11],
};
/* สาเหตุที่ยอดนับไม่ตรง TRcloud ราย SKU (แท็บตามหา diff) ไม่มีผลกับยอดนับหรือยอดที่อนุมัติ */
TABS[T_WHY] = {
  head: ['บันทึกเมื่อ', 'รหัสรอบ', 'SKU', 'ชื่อสินค้า', 'สาเหตุ', 'จำนวน', 'หมายเหตุ / เลขเอกสาร', 'โดย', 'รหัสแถว', 'ลบแถว'],
  text: [2, 3, 4, 5, 7, 8, 9, 10],
};

var STATUS_SETUP = 'ตั้งค่า';
var STATUS_COUNT1 = 'นับรอบ 1';
var STATUS_ANALYZE = 'วิเคราะห์';
var STATUS_COUNT2 = 'นับรอบ 2';
var STATUS_COUNT3 = 'นับรอบ 3';
var STATUS_CLOSED = 'ปิดแล้ว';
var STATUSES = [STATUS_SETUP, STATUS_COUNT1, STATUS_ANALYZE, STATUS_COUNT2, STATUS_COUNT3, STATUS_CLOSED];
/* รอบที่หัวหน้าลบแล้ว (st-round-del) ไม่อยู่ใน STATUSES ตั้งผ่าน st-status ไม่ได้ · แถวรอบยังอยู่ รหัสรอบจะได้ไม่ถูกใช้ซ้ำ */
var STATUS_DELETED = 'ลบแล้ว';
var KINDS = ['Inventory', 'Audit'];
var TYPES = ['นับ', 'ว่าง', 'ยกเลิก'];   // แก้กอง = แถวนับใหม่ที่ชี้แถวเดิมในช่องแทนแถว ลบกอง = ยกเลิก
var BATCH_MAX = 200;                     // แถวต่อหนึ่งครั้งที่ส่ง หน้ากรอกส่งทีละไม่เกิน 40 อยู่แล้ว
var NOTE_BATCH = 20;                     // หมายเหตุต่อหนึ่งครั้งที่ส่ง
var NOTE_MAX = 200;                      // ตัวอักษรต่อหมายเหตุ
var PILES_MAX = 40000;                   // กองในยอดตั้งต้น เกินนี้น่าจะส่งผิดของมา
var PLAN_MAX = 20000;                    // โลในแผนนับรอบ 2
var LOCK_MS = 30000;

/* ── ทางเข้า ─────────────────────────────────────────────────────────────── */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.api === 'st-rounds') { head_(p.t); return out_(rounds_()); }
    if (p.api === 'st-head') { head_(p.t); return out_(headView_(String(p.round || ''))); }
    if (p.api === 'st-log') {
      head_(p.t);
      var lv = logView_(String(p.round || ''), +p.since || 0, '');
      lv.devices = devices_(lv.round.id);   // มือถือที่ยังค้างส่ง (ห้องควบคุม / ก่อนปิดรับนับ)
      lv.notes = notesOf_(lv.round.id, '', 0);   // หมายเหตุคนนับทั้งหมด (น้อย ส่งทั้งชุดทุกครั้ง)
      return out_(lv);
    }
    if (p.api === 'st-hlog') { head_(p.t); return out_(hlogView_(String(p.round || ''))); }
    if (p.api === 'st-round') { counter_(p.k); return out_(countView_(String(p.round || ''))); }
    if (p.api === 'st-mine') {
      counter_(p.k);
      if (!p.team) return out_({ error: 'ไม่ได้บอกทีม' });
      var mv = logView_(String(p.round || ''), +p.since || 0, String(p.team));
      mv.notes = notesOf_(mv.round.id, String(p.team), +p.pass || 0);   // เฉพาะทีมและรอบนับของคนถาม (รอบ 2 ไม่เห็นที่รอบ 1 จด)
      seen_(p, 0);
      return out_(mv);
    }
    if (p.api === 'st-boss') return out_(bossView_(String(p.round || ''), p.b));
    if (p.api === 'st-look') return out_(lookView_(String(p.round || ''), p.a, +p.since || 0));
  } catch (err) {
    return out_({ error: String(err && err.message || err) });
  }
  return out_({ app: 'stocktake' });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.op === 'st-count') {
      counter_(req.k);
      var cr = count_(req);
      seen_(req, cr.error ? 0 : (req.items || []).length);   // แถวที่เพิ่งรับไม่ค้างในเครื่องแล้ว
      return out_(cr);
    }
    if (req.op === 'st-open') { counter_(req.k); var op = open_(req); seen_(req, 0); return out_(op); }
    if (req.op === 'st-note') { counter_(req.k); var nt = note_(req); seen_(req, 0); return out_(nt); }
    if (req.op === 'st-round-save') { head_(req.t); return out_(roundSave_(req)); }
    if (req.op === 'st-baseline') { head_(req.t); return out_(baseline_(req)); }
    if (req.op === 'st-teams') { head_(req.t); return out_(teams_(req)); }
    if (req.op === 'st-status') { head_(req.t); return out_(status_(req)); }
    if (req.op === 'st-summary') { head_(req.t); return out_(summary_(req)); }
    if (req.op === 'st-plan') { head_(req.t); return out_(plan_(req)); }
    if (req.op === 'st-close') { head_(req.t); var cl = close_(req); if (!cl.error) devicesClear_(text_(req.round)); return out_(cl); }
    if (req.op === 'st-round-del') { head_(req.t); var rd = roundDel_(req); if (!rd.error) devicesClear_(text_(req.round)); return out_(rd); }
    if (req.op === 'st-day2') { head_(req.t); return out_(day2Set_(req)); }
    if (req.op === 'st-day2-open') { head_(req.t); return out_(day2Open_(req)); }
    if (req.op === 'st-day2-keep') { head_(req.t); return out_(day2Keep_(req)); }
    if (req.op === 'st-boss-key') { head_(req.t); return out_(bossKey_(req)); }
    if (req.op === 'st-look-key') { head_(req.t); return out_(lookKey_(req)); }
    if (req.op === 'st-edit') { head_(req.t); return out_(edit_(req)); }
    if (req.op === 'st-why') { head_(req.t); return out_(why_(req)); }
    if (req.op === 'st-fix') { head_(req.t); return out_(fix_(req)); }
    if (req.op === 'st-decide') return out_(decide_(req));   // ตรวจรหัสหัวหน้าหรือรหัสลิงก์เจ้านายข้างใน (รหัสลิงก์อยู่ในค่าตั้งของรอบ)
    return out_({ error: 'ไม่รู้จักคำสั่งนี้' });
  } catch (err) {
    return out_({ error: String(err && err.message || err) });
  }
}

function out_(o) {
  if (o && typeof o === 'object' && !Array.isArray(o)) o.v = VERSION;
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function now_() { return Date.now(); }

/** หัวหน้าต้องมีรหัสเสมอ ไม่มีรหัสแปลว่าใครมี URL ก็เห็นยอดในสมุดก่อนนับ */
function head_(t) {
  if (!HEAD_TOKEN) throw new Error('ยังไม่ได้ตั้ง HEAD_TOKEN ใน Apps Script');
  if (String(t || '') !== HEAD_TOKEN) throw new Error('รหัสหัวหน้าไม่ถูก');
}

function counter_(k) {
  if (HEAD_TOKEN && String(k || '') === HEAD_TOKEN) return;
  if (COUNT_TOKEN && String(k || '') !== COUNT_TOKEN) throw new Error('ลิงก์นับไม่ถูก ขอลิงก์ใหม่จากหัวหน้า');
}

/* ── แท็บ ────────────────────────────────────────────────────────────────── */

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

/** แท็บที่ยังไม่มีสร้างให้พร้อมหัวตาราง แท็บผลสรุปกับแผนรอบ 2 สร้างไว้เลยให้คนเปิดไฟล์เห็นครบ */
function tab_(name) {
  var ss = ss_();
  var sheet = ss.getSheetByName(name);
  if (sheet) return sheet;
  sheet = ss.insertSheet(name, ss.getSheets().length);
  var head = TABS[name].head;
  sheet.getRange(1, 1, 1, head.length).setValues([head]);
  sheet.setFrozenRows(1);
  return sheet;
}

function setup_() {
  [T_ROUND, T_TEAM, T_LOC, T_BASE, T_MASTER, T_LOG, T_SUM, T_PLAN, T_PLAN3, T_HLOG, T_NOTE, T_WHY].forEach(tab_);
}

/** แถวข้อมูลทั้งแท็บ (ไม่รวมหัว) ไม่มีแถวได้ [] */
function rows_(name) {
  var sheet = tab_(name);
  var n = sheet.getLastRow() - 1;
  if (n < 1) return [];
  return sheet.getRange(2, 1, n, TABS[name].head.length).getValues();
}

/**
 * เขียนต่อท้าย ตั้งคอลัมน์ข้อความเป็นข้อความก่อนเขียน
 * แถวไม่พอให้เพิ่มก่อน เขียนเกินขอบแท็บแล้ว Apps Script ไม่ขยายให้เอง
 */
function append_(name, list) {
  if (!list.length) return;
  var sheet = tab_(name);
  var cols = TABS[name].head.length;
  var at = sheet.getLastRow() + 1;
  var short = at + list.length - 1 - sheet.getMaxRows();
  if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
  TABS[name].text.forEach(function (c) { sheet.getRange(at, c, list.length, 1).setNumberFormat('@'); });
  sheet.getRange(at, 1, list.length, cols).setValues(list);
}

/**
 * แทนแถวของรอบนี้ทั้งชุด (ทีม / Location / รายการสินค้า เป็นค่าตั้ง ไม่ใช่บันทึก)
 * keep(row) = แถวของรอบนี้ที่ต้องเก็บไว้ เช่น ทีมของรอบนับอื่น
 * เขียนทั้งแท็บใหม่ภายใต้ล็อก แถวของรอบอื่นอยู่ครบตามเดิม
 */
function replace_(name, roundId, list, keep) {
  var sheet = tab_(name);
  var cols = TABS[name].head.length;
  var old = rows_(name);
  var stay = old.filter(function (r) { return text_(r[0]) !== roundId || (keep && keep(r)); });
  var all = stay.concat(list);
  if (old.length) sheet.getRange(2, 1, old.length, cols).clearContent();
  if (!all.length) return;
  var short = all.length + 1 - sheet.getMaxRows();
  if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
  TABS[name].text.forEach(function (c) { sheet.getRange(2, c, all.length, 1).setNumberFormat('@'); });
  sheet.getRange(2, 1, all.length, cols).setValues(all);
}

function text_(v) { return v === null || v === undefined ? '' : String(v).trim(); }

/** ข้อความจากเว็บต้องไม่กลายเป็นสูตรในชีต */
function plain_(v, max) {
  return String(v === null || v === undefined ? '' : v).replace(/^[=+\-@'\s]+/, '').slice(0, max).trim();
}

/** รหัสทีม / Location / SKU / LOT / PO ตัดช่องว่างหัวท้าย ตัวพิมพ์ใหญ่ ห้ามขึ้นต้นด้วยเครื่องหมายสูตร */
function code_(v, max) { return plain_(v, max).toUpperCase(); }

function num_(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

/** วันที่ yyyy-mm-dd จากช่องที่เป็นข้อความหรือวันที่จริงก็ได้ อ่านไม่ได้ = '' */
function day_(v) {
  if (v && typeof v.getTime === 'function') {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, ss_().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  }
  var s = text_(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function ms_(v) { return v && typeof v.getTime === 'function' ? v.getTime() : (typeof v === 'number' ? v : 0); }

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(LOCK_MS);
  try {
    var out = fn();
    SpreadsheetApp.flush();   // เขียนให้เสร็จก่อนปล่อยล็อก เครื่องถัดไปจะได้เห็นแถวครบ
    return out;
  } finally {
    lock.releaseLock();
  }
}

/* ── ประวัติหัวหน้า ─────────────────────────────────────────────────────────
 * ทุกคำสั่งของหัวหน้าเขียนแถวที่นี่ใต้ล็อกเดียวกับที่บันทึกของจริง ไม่มีทางที่ของเปลี่ยนแต่ประวัติไม่ขึ้น
 * ชื่อคน = ชื่อที่ตั้งไว้ในเครื่องหัวหน้า (หน้าตั้งค่า) ไม่ได้ล็อกอิน · บันทึกแล้วไม่มีอะไรเปลี่ยน = ไม่ลงแถว
 */
var HLOG_CELL = 40000;   // ช่องหนึ่งในชีตรับได้ 50,000 ตัวอักษร
var EDIT_WHAT = 'แก้ยอดสุดท้าย';
var EDIT_SYS = 'ใช้ค่าระบบ';

/** ค่าที่ลงช่องประวัติ: ข้อความอ่านง่าย ยาวเกินตัดท้าย ห้ามขึ้นต้นเป็นสูตร (ตัวเลขติดลบยังอยู่) */
function cell_(v) {
  if (v === null || v === undefined) return '';
  var s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : JSON.stringify(v);
  s = s.replace(/^(?:[=+@]|-(?![\d.]))+/, '');
  return s.length > HLOG_CELL ? s.slice(0, HLOG_CELL) + ' …(ยาวเกิน ตัดท้าย)' : s;
}

/** list = [[ทำอะไร, รายการ, ค่าเดิม, ค่าใหม่, รายละเอียด]] ของรอบ r · เวลาเดียวกันทั้งชุด */
function hlog_(r, by, list) {
  if (!list.length) return '';
  var at = stamp_();
  var who = plain_(by, 60) || 'หัวหน้า';
  append_(T_HLOG, list.map(function (x) {
    return [at, r.id, r.name, x[0], who, cell_(x[1]), cell_(x[2]), cell_(x[3]), cell_(x[4])];
  }));
  return at;
}

/** ค่าที่ต่างกันระหว่างสองชุด → [รายการที่เปลี่ยน, ค่าเดิม, ค่าใหม่] หรือ null ถ้าเหมือนเดิม */
var HLOG_LABEL = {
  name: 'ชื่อรอบ', date: 'วันที่นับ', cutoff: 'เวลาตัดยอด', auditMin: 'บัญชีสุ่มนับขั้นต่ำ %', skip: 'แถวไม่นับ',
  r2: 'ค่าตั้งแผนรอบ 2', r3: 'ค่าตั้งแผนรอบ 3', decide: 'คำตัดสิน', list: 'รายการ SKU', ym: 'เดือน', kind: 'ชนิดรอบ',
};
function diff_(a, b) {
  var keys = [], seen = {};
  Object.keys(a).concat(Object.keys(b)).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } });
  var show = function (v) { return v === undefined ? '(ไม่มี)' : typeof v === 'string' ? v : JSON.stringify(v); };
  var item = [], before = [], after = [];
  keys.forEach(function (k) {
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) return;
    var l = HLOG_LABEL[k] || k;
    item.push(l);
    before.push(l + ': ' + show(a[k]));
    after.push(l + ': ' + show(b[k]));
  });
  return item.length ? [item.join(', '), before.join(' · '), after.join(' · ')] : null;
}

/** a + ทุกช่องของ b (b ไม่ใช่ object = a เฉย ๆ) */
function with_(a, b) {
  if (b && typeof b === 'object') Object.keys(b).forEach(function (k) { a[k] = b[k]; });
  return a;
}

function teamText_(list) {
  if (!list.length) return '(ไม่มีทีม)';
  return list.map(function (t) {
    return t.name + (t.name !== t.id ? ' [' + t.id + ']' : '') + ' ' + t.kind + ' · คน: ' + (t.members.join(', ') || '—') + ' · โซน: ' + (t.zones.join(', ') || '—');
  }).join(' | ');
}

function day2Text_(d) {
  if (!d) return 'ไม่แบ่ง (นับวันเดียว)';
  return 'วันที่ 2: โซน ' + (d.zones.join(', ') || '—') + (d.locs.length ? ' · โลเปิด ' + d.locs.length + ' โล' : '') + (d.openToo ? ' · โลเปิดขายทุกโล' : '');
}

/** ยอดสุดท้ายที่หัวหน้าแก้ของรอบ จากประวัติ แถวหลังสุดของแต่ละแถวชนะ → {แถว: [ยอด หรือ null = ใช้ค่าระบบ, โดย, เมื่อ, ค่าเดิม]} */
function edits_(id) {
  var out = {};
  rows_(T_HLOG).forEach(function (h) {
    if (text_(h[1]) !== id || text_(h[3]) !== EDIT_WHAT) return;
    var a = text_(h[7]);
    var v = a === '' || a.indexOf(EDIT_SYS) === 0 ? null : Number(a);
    out[text_(h[5])] = [v !== null && isFinite(v) ? v : null, text_(h[4]), text_(h[0]), text_(h[6])];
  });
  return out;
}

/**
 * หัวหน้าแก้ยอดสุดท้ายหนึ่งแถวในแท็บปิดรอบ (value ว่าง = กลับไปใช้ค่าระบบ) เก็บในชีตทันที ทุกเครื่องเห็นตรงกัน
 * id = แถว (Location|SKU|LOT|PO) · auto = ยอดที่ระบบคิดได้ตอนกด · info = ข้อความอ่านง่ายของแถวนั้น
 */
function edit_(req) {
  var item = text_(req.id).slice(0, 300);
  if (!item) return { error: 'ไม่ได้บอกแถวที่แก้' };
  var blank = req.value === null || req.value === undefined || req.value === '';
  var v = blank ? null : num_(req.value);
  if (!blank && (v === null || v < 0)) return { error: 'ยอดสุดท้ายต้องเป็นตัวเลขไม่ติดลบ' };
  var auto = num_(req.auto);
  var sys = EDIT_SYS + (auto === null ? '' : ' ' + auto);
  var info = plain_(req.info, 300);
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว แก้ยอดไม่ได้' };
    var prev = edits_(r.id)[item];
    var before = prev && prev[0] !== null ? String(prev[0]) : sys;
    var after = v === null ? sys : String(v);
    if (prev ? prev[0] === v : v === null) return { app: 'stocktake', edit: prev || null, same: 1 };
    var at = hlog_(r, req.by, [[EDIT_WHAT, item, before, after, info]]);
    return { app: 'stocktake', edit: [v, plain_(req.by, 60) || 'หัวหน้า', at, before] };
  });
}

/** ประวัติหัวหน้าของรอบ เก่า → ใหม่ [[เมื่อ, ทำอะไร, โดย, รายการ, ค่าเดิม, ค่าใหม่, รายละเอียด]] */
function hlogView_(id) {
  setup_();
  var r = round_(id);
  var rows = rows_(T_HLOG).filter(function (h) { return text_(h[1]) === r.id; }).map(function (h) {
    return [text_(h[0]), text_(h[3]), text_(h[4]), text_(h[5]), text_(h[6]), text_(h[7]), text_(h[8])];
  });
  return { app: 'stocktake', round: { id: r.id, name: r.name }, rows: rows };
}

/* ── แก้หลังปิดรอบ ───────────────────────────────────────────────────────────
 * ปิดรอบแล้วไปเดินตรวจเจอยอดผิด: หัวหน้าแก้ยอดสุดท้ายของแถวในผลสรุป หรือเพิ่มแถวที่ไม่มี (โล + SKU + LOT + PO)
 * รอบยังปิดอยู่ ผู้อนุมัติเดิมยังอยู่ · ทุกแถวต้องมีเหตุผล ลงประวัติหัวหน้า (ค่าเดิม → ค่าใหม่) ใต้ล็อกเดียวกับที่แก้
 * ยอดรวมของรอบ (closeTotals) คิดใหม่จากผลสรุปทุกครั้ง · ไม่แตะบันทึกนับ สมุด หรือ TRcloud
 */
var FIX_WHAT = 'แก้หลังปิดรอบ';
var FIX_ADD = 'เพิ่มแถวหลังปิดรอบ';
var FIX_BATCH = 200;
var FIX_NONE = '(ไม่มีแถว)';

/** ประวัติแก้หลังปิดรอบ เก่า → ใหม่ [เมื่อ, โดย, รายการ (โล|SKU|LOT|PO), ค่าเดิม, ค่าใหม่, เหตุผล, เพิ่มแถว 1/0] */
function fixesOf_(id) {
  return rows_(T_HLOG).filter(function (h) {
    return text_(h[1]) === id && (text_(h[3]) === FIX_WHAT || text_(h[3]) === FIX_ADD);
  }).map(function (h) {
    return [text_(h[0]), text_(h[4]), text_(h[5]), text_(h[6]), text_(h[7]), text_(h[8]), text_(h[3]) === FIX_ADD ? 1 : 0];
  });
}

/** รหัสแถวของผลสรุป = Location|SKU|LOT|PO (SKU ว่างใช้ SKU เต็ม) */
function fixKey_(loc, sku, long, lot, po) { return [loc, sku || long, lot, po].join('|'); }

function fix_(req) {
  var list = Array.isArray(req.fixes) ? req.fixes : [];
  if (!list.length) return { error: 'ไม่มีแถวที่แก้' };
  if (list.length > FIX_BATCH) return { error: 'แก้ได้ครั้งละไม่เกิน ' + FIX_BATCH + ' แถว' };
  var who = plain_(req.by, 60) || 'หัวหน้า';
  var r3 = function (n) { return Math.round(n * 1000) / 1000; };
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status !== STATUS_CLOSED) return { error: 'แก้หลังปิดรอบได้เฉพาะรอบที่ปิดแล้ว (ยังไม่ปิด แก้ในช่องยอดสุดท้ายได้เลย)' };
    var sheet = tab_(T_SUM);
    var all = rows_(T_SUM);
    var at = {};   // รหัสแถว → ลำดับใน all ของรอบนี้
    all.forEach(function (s, i) {
      if (text_(s[0]) === r.id) at[fixKey_(text_(s[1]), text_(s[2]), text_(s[3]), text_(s[5]), text_(s[6]))] = i;
    });
    var logs = [], adds = [], rejected = [], same = 0, saved = 0;
    list.forEach(function (x, n) {
      x = x && typeof x === 'object' ? x : {};
      var loc = code_(x.loc, 40), sku = plain_(x.sku, 60), long = plain_(x.long, 60), lot = plain_(x.lot, 30), po = plain_(x.po, 40);
      var v = num_(x.value), why = plain_(x.reason, 200);
      var key = fixKey_(loc, sku, long, lot, po);
      if (!loc || !(sku || long)) { rejected.push({ i: n, why: 'ต้องมี Location และ SKU' }); return; }
      if (v === null || v < 0) { rejected.push({ i: n, key: key, why: 'ยอดใหม่ต้องเป็นตัวเลขไม่ติดลบ' }); return; }
      if (!why) { rejected.push({ i: n, key: key, why: 'ใส่เหตุผลที่แก้ก่อน' }); return; }
      v = r3(v);
      var i = at[key];
      if (i !== undefined) {
        var row = all[i];
        var old = num_(row[11]) === null ? 0 : row[11], book = num_(row[7]) === null ? 0 : row[7];
        if (old === v) { same++; return; }
        var note = (text_(row[14]) + ' · แก้หลังปิด ' + old + '→' + v + ': ' + why).slice(0, 300);
        row[11] = v; row[12] = r3(v - book); row[14] = note;
        sheet.getRange(i + 2, 12, 1, 4).setValues([[v, row[12], row[13], note]]);
        logs.push([FIX_WHAT, key, String(old), String(v), why]);
        saved++;
        return;
      }
      if (!x.add) { rejected.push({ i: n, key: key, why: 'ไม่เจอแถวนี้ในผลสรุป (ถ้าเป็นของที่เจอเพิ่ม ใช้เพิ่มแถว)' }); return; }
      if (v <= 0) { rejected.push({ i: n, key: key, why: 'เพิ่มแถวต้องมียอดมากกว่า 0' }); return; }
      var bk = num_(x.book) === null || x.book < 0 ? 0 : r3(x.book);
      var nrow = [r.id, loc, sku, long, plain_(x.name, 120), lot, po, bk, '', '', '', v, r3(v - bk), 'เพิ่มหลังปิด',
        ('เพิ่มหลังปิดรอบ: ' + why).slice(0, 300), '', who];
      adds.push(nrow);
      at[key] = all.length;
      all.push(nrow);
      logs.push([FIX_ADD, key, FIX_NONE, String(v), why]);
      saved++;
    });
    if (adds.length) append_(T_SUM, adds);
    if (logs.length) {
      /* ยอดรวมของรอบคิดใหม่จากผลสรุปทั้งรอบ (หน้าปิดรอบ รายงาน Excel ใช้ชุดนี้) */
      var t = { lines: 0, adjLines: 0, book: 0, final: 0, plus: 0, minus: 0, net: 0 };
      all.forEach(function (s) {
        if (text_(s[0]) !== r.id) return;
        var b = num_(s[7]) === null ? 0 : s[7], f = num_(s[11]) === null ? 0 : s[11], d = r3(f - b);
        t.lines++; t.book = r3(t.book + b); t.final = r3(t.final + f);
        if (d > 0) t.plus = r3(t.plus + d);
        if (d < 0) t.minus = r3(t.minus - d);
        if (d) t.adjLines++;
      });
      t.net = r3(t.final - t.book);
      r.settings = r.settings || {};
      r.settings.closeTotals = t;
      r.settings.summaryRows = t.lines;
      r.settings.fixAt = stamp_();
      r.settings.fixBy = who;
      r.editBy = who; r.editAt = r.settings.fixAt;
      writeRound_(r);
      hlog_(r, who, logs);
    }
    return { app: 'stocktake', saved: saved, same: same, rejected: rejected, round: public_(r), sum: sumOf_(r.id), fixes: fixesOf_(r.id) };
  });
}

/* ── สาเหตุส่วนต่าง (ตามหา diff) ─────────────────────────────────────────────
 * หัวหน้าไล่หาว่าทำไมยอดนับไม่ตรง TRcloud แล้วใส่สาเหตุกับจำนวนที่อธิบายได้ทีละ SKU (หลายสาเหตุต่อ SKU ได้)
 * ไม่แตะยอดนับ ยอดที่อนุมัติ หรือ TRcloud · ปิดรอบแล้วก็ใส่ได้ (งานนี้ทำหลังปิดรอบ)
 * ทุกครั้งที่ใส่ / ลบ ลงประวัติหัวหน้าด้วย
 */
var WHY_KINDS = ['เอกสารค้างลง TRcloud', 'เบิก/ขายผิดรหัส', 'สลับสี/ไซซ์', 'นับผิด', 'หาย/เกินจริง', 'อื่น ๆ'];
var WHY_BATCH = 300;
var WHY_ADD = 'ใส่สาเหตุส่วนต่าง';
var WHY_DEL = 'ลบสาเหตุส่วนต่าง';

/** สาเหตุที่ยังใช้อยู่ของรอบ [รหัสแถว, เวลา ms, SKU, ชื่อ, สาเหตุ, จำนวน, หมายเหตุ, โดย] เก่า → ใหม่ */
function whyOf_(id) {
  var all = rows_(T_WHY).filter(function (w) { return text_(w[1]) === id && text_(w[8]); });
  var gone = {};
  all.forEach(function (w) { if (text_(w[9])) gone[text_(w[9])] = 1; });
  return all.filter(function (w) { return !text_(w[9]) && !gone[text_(w[8])] && text_(w[4]); }).map(function (w) {
    return [text_(w[8]), ms_(w[0]), text_(w[2]), text_(w[3]), text_(w[4]), num_(w[5]) === null ? 0 : w[5], text_(w[6]), text_(w[7])];
  });
}

/**
 * add = [{uid, sku, name, kind, qty, note}] ส่งซ้ำได้ (ตัดด้วยรหัสแถว) · del = [รหัสแถว] ที่จะลบ
 * ตอบ why = สาเหตุทั้งรอบหลังบันทึก ทุกเครื่องเห็นตรงกัน
 */
function why_(req) {
  var add = Array.isArray(req.add) ? req.add : [], del = Array.isArray(req.del) ? req.del : [];
  if (add.length + del.length > WHY_BATCH) return { error: 'ส่งได้ครั้งละไม่เกิน ' + WHY_BATCH + ' รายการ' };
  if (!add.length && !del.length) return { error: 'ไม่มีอะไรให้บันทึก' };
  return withLock_(function () {
    var r = round_(text_(req.round));
    var have = {}, gone = {};
    rows_(T_WHY).forEach(function (w) {
      if (text_(w[1]) !== r.id || !text_(w[8])) return;
      have[text_(w[8])] = w;
      if (text_(w[9])) gone[text_(w[9])] = 1;
    });
    var now = new Date(), by = plain_(req.by, 60) || 'หัวหน้า';
    var rows = [], log = [], rejected = [], dup = 0;
    add.forEach(function (i) {
      i = i || {};
      var uid = plain_(i.uid, 60);
      function no(why) { rejected.push({ uid: uid, why: why }); }
      if (!uid) return no('ไม่มีรหัสแถว');
      if (have[uid]) { dup++; return; }
      var sku = code_(i.sku, 40), kind = plain_(i.kind, 40), qty = num_(i.qty);
      if (!sku) return no('ไม่มี SKU');
      if (WHY_KINDS.indexOf(kind) < 0) return no('ไม่รู้จักสาเหตุ ' + kind);
      if (qty === null || qty <= 0) return no('จำนวนต้องมากกว่า 0');
      var note = plain_(i.note, 300), name = plain_(i.name, 120);
      have[uid] = 1;
      rows.push([now, r.id, sku, name, kind, qty, note, by, uid, '']);
      log.push([WHY_ADD, sku, '', kind + ' ' + qty, note]);
    });
    del.forEach(function (u) {
      var uid = plain_(u, 60), w = have[uid];
      if (!uid || !w || w === 1) { rejected.push({ uid: uid, why: 'ไม่เจอแถวนี้' }); return; }
      if (gone[uid]) { dup++; return; }
      gone[uid] = 1;
      rows.push([now, r.id, text_(w[2]), text_(w[3]), '', '', '', by, 'ลบ-' + uid, uid]);
      log.push([WHY_DEL, text_(w[2]), text_(w[4]) + ' ' + text_(w[5]), '(ลบ)', text_(w[6])]);
    });
    append_(T_WHY, rows);
    hlog_(r, req.by, log);
    return { app: 'stocktake', saved: rows.length, dup: dup, rejected: rejected, why: whyOf_(r.id) };
  });
}

/* ── รอบนับ ──────────────────────────────────────────────────────────────── */

function roundOf_(r, i) {
  var settings = {};
  try { settings = JSON.parse(text_(r[10]) || '{}') || {}; } catch (e) { settings = {}; }
  return {
    row: i + 2,
    id: text_(r[0]), name: text_(r[1]), date: text_(r[2]), cutoff: text_(r[3]),
    status: text_(r[4]) || STATUS_SETUP, pass: +r[5] || 0,
    set: +r[6] || 0, pulledAt: text_(r[7]), lastRow: +r[8] || 0, lastDate: text_(r[9]),
    settings: settings,
    by: text_(r[11]), at: text_(r[12]), editBy: text_(r[13]), editAt: text_(r[14]),
    approvedBy: text_(r[15]), approvedAt: text_(r[16]),
  };
}

function allRounds_() {
  return rows_(T_ROUND).map(roundOf_).filter(function (r) { return r.id; });
}

function round_(id) {
  if (!id) throw new Error('ไม่ได้บอกรอบนับ');
  var hit = allRounds_().filter(function (r) { return r.id === id; })[0];
  if (!hit) throw new Error('ไม่พบรอบนับ ' + id);
  if (hit.status === STATUS_DELETED) throw new Error('รอบนับ ' + id + ' ถูกหัวหน้าลบแล้ว ขอลิงก์ใหม่จากหัวหน้า');
  return hit;
}

function roundRow_(r) {
  return [r.id, r.name, r.date, r.cutoff, r.status, r.pass, r.set, r.pulledAt, r.lastRow, r.lastDate,
    JSON.stringify(r.settings || {}), r.by, r.at, r.editBy, r.editAt, r.approvedBy, r.approvedAt];
}

function writeRound_(r) {
  var sheet = tab_(T_ROUND);
  TABS[T_ROUND].text.forEach(function (c) { sheet.getRange(r.row, c, 1, 1).setNumberFormat('@'); });
  sheet.getRange(r.row, 1, 1, TABS[T_ROUND].head.length).setValues([roundRow_(r)]);
}

function stamp_() {
  var ss = ss_();
  return Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

function public_(r) {
  return {
    id: r.id, name: r.name, date: r.date, cutoff: r.cutoff, status: r.status, pass: r.pass,
    set: r.set, pulledAt: r.pulledAt, lastRow: r.lastRow, lastDate: r.lastDate, settings: r.settings,
    by: r.by, at: r.at, editBy: r.editBy, editAt: r.editAt, approvedBy: r.approvedBy, approvedAt: r.approvedAt,
  };
}

function rounds_() {
  setup_();
  return { app: 'stocktake', rounds: allRounds_().filter(function (r) { return r.status !== STATUS_DELETED; }).map(public_).reverse() };
}

/**
 * ลบรอบ (รอบทดลอง / ตั้งผิด) หัวหน้าต้องส่งชื่อรอบมาตรงทุกตัว กันลบผิดรอบจากหน้าที่เปิดค้างไว้
 *   ทีมและโซน Location ยอดตั้งต้น รายการสินค้า ผลสรุป แผนรอบ 2: เอาแถวของรอบนี้ออก แถวรอบอื่นอยู่ครบ
 *   บันทึกนับ: ดู clearLog_
 *   แถวในแท็บรอบนับเหลือไว้ สถานะ "ลบแล้ว" — รหัสรอบมาจากวันที่สร้าง + ลำดับ ถ้าเอาแถวออก รอบที่สร้างวันเดียวกันจะได้รหัสเดิม
 *   แล้วมือถือที่เคยเปิดลิงก์เก่า (จำกองที่นับตามรหัสรอบ) จะเห็นกองของรอบที่ลบไปแล้ว
 */
function roundDel_(req) {
  var id = text_(req.round);
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(id);
    if (text_(req.confirm) !== r.name) return { error: 'ชื่อรอบที่พิมพ์ไม่ตรง ต้องพิมพ์ "' + r.name + '" ให้ตรงทุกตัว' };
    var rows = {};
    [T_TEAM, T_LOC, T_BASE, T_MASTER, T_SUM, T_PLAN, T_PLAN3].forEach(function (name) {
      var n = rows_(name).filter(function (x) { return text_(x[0]) === r.id; }).length;
      if (n) replace_(name, r.id, []);
      rows[name] = n;
    });
    var busy = allRounds_().some(function (o) {
      return o.id !== r.id && o.status !== STATUS_CLOSED && o.status !== STATUS_DELETED;
    });
    rows[T_LOG] = clearLog_(r.id, busy);
    var was = r.status;
    hlog_(r, who, [['ลบรอบ', r.name, was, STATUS_DELETED, 'ลบออกจากชีต: ' + Object.keys(rows).map(function (k) { return k + ' ' + rows[k] + ' แถว'; }).join(' · ') + ' · ประวัติหัวหน้าเก็บไว้']]);
    r.status = STATUS_DELETED;
    r.settings = {};
    r.editBy = who;
    r.editAt = stamp_();
    writeRound_(r);
    return { app: 'stocktake', deleted: r.id, rows: rows, inPlace: busy };
  });
}

/**
 * แถวบันทึกนับของรอบที่ลบ หน้ากรอกกับหน้าหัวหน้าอ่านต่อจากเลขแถวสุดท้ายที่เคยเห็น (since)
 *   มีรอบอื่นยังไม่ปิด: ล้างแถวในที่เดิม เหลือคำว่า "ลบแล้ว" ช่องแรก เลขแถวของรอบอื่นไม่ขยับ แถวท้ายไม่หาย
 *   ไม่มีรอบไหนเปิดอยู่: เอาแถวออกจริง แท็บสะอาด
 * คืนจำนวนแถวของรอบนี้
 */
function clearLog_(id, inPlace) {
  var sheet = tab_(T_LOG);
  var cols = TABS[T_LOG].head.length;
  var old = rows_(T_LOG);
  var mine = function (c) { return text_(c[1]) === id; };
  var n = old.filter(mine).length;
  if (!n) return 0;
  var all;
  if (inPlace) {
    all = old.map(function (c) {
      if (!mine(c)) return c;
      var blank = c.map(function () { return ''; });
      blank[0] = STATUS_DELETED;
      return blank;
    });
  } else {
    all = old.filter(function (c) { return !mine(c); });
  }
  sheet.getRange(2, 1, old.length, cols).clearContent();
  if (!all.length) return n;
  TABS[T_LOG].text.forEach(function (c) { sheet.getRange(2, c, all.length, 1).setNumberFormat('@'); });
  sheet.getRange(2, 1, all.length, cols).setValues(all);
  return n;
}

var SETTINGS_MAX = 30000;   // ค่าตั้งของรอบเป็น JSON ในช่องเดียว (ช่องหนึ่งรับได้ 50,000 ตัวอักษร) แผนรอบ 2 อยู่ในนี้ด้วย
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var CUTOFF_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/;

/**
 * สร้างรอบใหม่ หรือแก้รอบเดิม (ส่ง id มา)
 * วันที่กับเวลาตัดยอดแก้ได้ตอนยังตั้งค่าอยู่เท่านั้น พอเริ่มนับแล้วยอดตั้งต้นผูกกับเวลานั้นไปแล้ว
 */
function roundSave_(req) {
  var x = req.round || {};
  var name = plain_(x.name, 80);
  if (!name) return { error: 'ตั้งชื่อรอบก่อน' };
  var date = text_(x.date), cutoff = text_(x.cutoff).replace('T', ' ');
  if (!DATE_RE.test(date)) return { error: 'วันที่นับต้องเป็นแบบ ปปปป-ดด-วว' };
  if (!CUTOFF_RE.test(cutoff)) return { error: 'เวลาตัดยอดต้องมีทั้งวันที่และเวลา' };
  var settings = x.settings && typeof x.settings === 'object' ? x.settings : {};
  if (JSON.stringify(settings).length > SETTINGS_MAX) return { error: 'ค่าตั้งยาวเกินไป' };
  var who = plain_(req.by, 60);

  return withLock_(function () {
    var now = stamp_();
    if (x.id) {
      var r = round_(text_(x.id));
      if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว แก้ไม่ได้' };
      if (r.status !== STATUS_SETUP && (date !== r.date || cutoff !== r.cutoff)) {
        return { error: 'เริ่มนับแล้ว เปลี่ยนวันที่หรือเวลาตัดยอดไม่ได้' };
      }
      /* การแบ่งนับ 2 วันแก้ผ่าน st-day2 เท่านั้น หน้าตั้งรอบที่เปิดค้างไว้ (ค่าตั้งชุดเก่า) ต้องไม่ทับ */
      var keep = r.settings && r.settings.day2;
      if (keep) settings.day2 = keep; else delete settings.day2;
      /* รหัสลิงก์เจ้านายเปลี่ยนผ่าน st-boss-key เท่านั้น หน้าเว็บส่งค่าตั้งชุดเก่ามาก็ไม่ทับ และตั้งรหัสเองไม่ได้ */
      var boss = r.settings && r.settings.boss;
      if (boss) settings.boss = boss; else delete settings.boss;
      var look = r.settings && r.settings.look;   // รหัสลิงก์ Audit เหมือนกัน เปลี่ยนผ่าน st-look-key เท่านั้น
      if (look) settings.look = look; else delete settings.look;
      /* Remark ทีมแก้ผ่าน st-decide เท่านั้น (รวมใต้ล็อก) หน้าที่เปิดค้างส่งชุดเก่ามาก็ไม่ทับ */
      var remark = r.settings && r.settings.remark;
      if (remark) settings.remark = remark; else delete settings.remark;
      /* รอบนับที่กำลังนับ (cur) กับรอบสูงสุดของวันนี้ (top) สคริปต์ตั้งเองตอนเปลี่ยนสถานะ / เปิดวันที่ 2 */
      ['cur', 'top'].forEach(function (k) { if (r.settings && r.settings[k]) settings[k] = r.settings[k]; else delete settings[k]; });
      var ch = diff_(with_({ name: r.name, date: r.date, cutoff: r.cutoff }, r.settings),
        with_({ name: name, date: date, cutoff: cutoff }, settings));
      r.name = name; r.date = date; r.cutoff = cutoff; r.settings = settings;
      r.editBy = who; r.editAt = now;
      writeRound_(r);
      if (ch) hlog_(r, who, [['แก้ค่าตั้งรอบ', ch[0], ch[1], ch[2], '']]);
      return { app: 'stocktake', round: public_(r) };
    }
    setup_();   // ไฟล์ใหม่: แท็บเรียงตามลำดับ (ประวัติหัวหน้าอยู่ท้าย ไม่ใช่ถูกสร้างก่อนเพราะลงแถวแรก)
    var tz = ss_().getSpreadsheetTimeZone();
    var base = Utilities.formatDate(new Date(), tz, 'yyMMdd');
    var taken = {};
    allRounds_().forEach(function (o) { taken[o.id] = 1; });
    var n = 1;
    while (taken['ST' + base + '-' + n]) n++;
    var fresh = {
      id: 'ST' + base + '-' + n, name: name, date: date, cutoff: cutoff, status: STATUS_SETUP, pass: 0,
      set: 0, pulledAt: '', lastRow: 0, lastDate: '', settings: settings,
      by: who, at: now, editBy: '', editAt: '', approvedBy: '', approvedAt: '',
    };
    append_(T_ROUND, [roundRow_(fresh)]);
    hlog_(fresh, who, [['สร้างรอบ', name, '', 'วันที่นับ ' + date + ' · ตัดยอด ' + cutoff, settings.kind ? 'ชนิด ' + settings.kind : '']]);
    return { app: 'stocktake', round: public_(fresh) };
  });
}

/* ── ยอดตั้งต้น ─────────────────────────────────────────────────────────── */

/**
 * เก็บยอดตั้งต้นชุดใหม่ ชุดเก่าอยู่ในแท็บต่อไป (ใช้ย้อนดูว่าเคยดึงไปกี่รอบ ได้ตัวเลขอะไร)
 * piles = [[Location, SKU, SKU เต็ม, ชื่อสินค้า, LOT, PO, ยอด, เปิดขาย 0/1]] คิดจากสมุดโดยหน้าเว็บ (WmsStocktake.baseline)
 * skus = [[SKU, SKU เต็ม, ชื่อ]] pos = [[PO, Supplier, [SKU เต็มที่เคยรับ], [LOT ที่เคยรับ], วันรับแรก]] แทนรายการเดิมของรอบนี้ทั้งชุด
 *   วันรับแรก (yyyy-mm-dd) ใช้บอกปีของ LOT เก็บในช่องชื่อของแถว PO ที่ว่างอยู่ ไม่ต้องเพิ่มคอลัมน์
 * ปิดรอบแล้วดึงใหม่ไม่ได้ ยอดที่อนุมัติไปแล้วต้องเทียบกับชุดเดิม
 */
function baseline_(req) {
  var piles = Array.isArray(req.piles) ? req.piles : null;
  if (!piles) return { error: 'ไม่มียอดตั้งต้น' };
  if (piles.length > PILES_MAX) return { error: 'ยอดตั้งต้นเกิน ' + PILES_MAX + ' กอง' };
  var bad = piles.filter(function (p) { return !Array.isArray(p) || num_(p[6]) === null || !text_(p[0]) || !text_(p[2]); }).length;
  if (bad) return { error: 'ยอดตั้งต้นมี ' + bad + ' กองที่ข้อมูลไม่ครบ' };
  var skus = Array.isArray(req.skus) ? req.skus : [];
  var pos = Array.isArray(req.pos) ? req.pos : [];
  var who = plain_(req.by, 60);

  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว ดึงยอดใหม่ไม่ได้' };
    var set = r.set + 1;
    append_(T_BASE, piles.map(function (p) {
      return [r.id, set, code_(p[0], 40), plain_(p[1], 60), plain_(p[2], 60), plain_(p[3], 200),
        plain_(p[4], 30), plain_(p[5], 40), p[6], p[7] ? 'เปิด' : ''];
    }));
    var master = [];
    skus.forEach(function (s) {
      if (Array.isArray(s) && text_(s[1])) master.push([r.id, 'SKU', plain_(s[0], 60), plain_(s[1], 60), plain_(s[2], 200), '', '']);
    });
    var list = function (v) {
      return (Array.isArray(v) ? v : []).map(function (x) { return plain_(x, 60).replace(/,/g, ' '); }).filter(function (x) { return x; }).join(',').slice(0, 20000);
    };
    pos.forEach(function (p) {
      if (Array.isArray(p) && text_(p[0])) {
        var day = day_(p[4]);
        master.push([r.id, 'PO', plain_(p[0], 40), plain_(p[1], 80), day, list(p[2]), list(p[3])]);
      }
    });
    /* ไฟล์ที่สร้างก่อนมีสองช่องหลัง หัวตารางยังไม่มี เขียนหัวใหม่ให้ครบ */
    tab_(T_MASTER).getRange(1, 1, 1, TABS[T_MASTER].head.length).setValues([TABS[T_MASTER].head]);
    replace_(T_MASTER, r.id, master);
    var was = r.set ? 'ชุด ' + r.set + ' ดึงเมื่อ ' + r.pulledAt + ' · สมุดถึงแถว ' + r.lastRow + (r.lastDate ? ' (' + r.lastDate + ')' : '') : 'ยังไม่เคยดึง';
    r.set = set;
    r.pulledAt = stamp_();
    r.lastRow = +req.lastRow || 0;
    r.lastDate = plain_(req.lastDate, 20);
    r.editBy = who; r.editAt = r.pulledAt;
    writeRound_(r);
    var total = piles.reduce(function (s, p) { return s + p[6]; }, 0);
    hlog_(r, who, [['ดึงยอดตั้งต้น', 'ชุด ' + set, was,
      'ชุด ' + set + ' · ' + piles.length + ' กอง · ยอดรวม ' + Math.round(total * 1000) / 1000 + ' · สมุดถึงแถว ' + r.lastRow + (r.lastDate ? ' (' + r.lastDate + ')' : ''),
      'SKU ' + master.filter(function (m) { return m[1] === 'SKU'; }).length + ' · PO ' + master.filter(function (m) { return m[1] === 'PO'; }).length]]);
    return { app: 'stocktake', round: public_(r), piles: piles.length };
  });
}

function baseRows_(r) {
  return rows_(T_BASE).filter(function (b) { return text_(b[0]) === r.id && +b[1] === r.set; }).map(function (b) {
    return [text_(b[2]), text_(b[3]), text_(b[4]), text_(b[5]), text_(b[6]), text_(b[7]), +b[8] || 0, text_(b[9]) === 'เปิด' ? 1 : 0];
  });
}

function master_(id) {
  var out = { skus: [], pos: [] };
  rows_(T_MASTER).forEach(function (m) {
    if (text_(m[0]) !== id) return;
    if (text_(m[1]) === 'SKU') out.skus.push([text_(m[2]), text_(m[3]), text_(m[4])]);
    else if (text_(m[1]) === 'PO') out.pos.push([text_(m[2]), text_(m[3]), split_(m[5]), split_(m[6]), day_(m[4])]);
  });
  return out;
}

/* ── ทีม โซน Location ────────────────────────────────────────────────────── */

function split_(v) {
  return text_(v).split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s; });
}

function teamsOf_(id) {
  return rows_(T_TEAM).filter(function (t) { return text_(t[0]) === id; }).map(function (t) {
    return {
      pass: +t[1] || 1, id: text_(t[2]), kind: text_(t[3]), name: text_(t[4]),
      members: split_(t[5]), zones: split_(t[6]), locs: +t[7] || 0, by: text_(t[8]), at: text_(t[9]),
    };
  });
}

function locsOf_(id) {
  return rows_(T_LOC).filter(function (l) { return text_(l[0]) === id; }).map(function (l) {
    return [text_(l[1]), text_(l[2]), text_(l[3]), text_(l[4])];
  });
}

/**
 * บันทึกทีมของรอบนับหนึ่ง (pass) แทนชุดเดิมของรอบนับนั้น ทีมของรอบนับอื่นอยู่ครบ
 * teams = [{id, kind: Inventory|Audit, name, members:[ชื่อ], zones:[แถว], locs: จำนวนโล}]
 * locs = [[Location, โซน, แถว, ที่มา]] ส่งมาเมื่อรายการ Location เปลี่ยน ไม่ส่ง = ใช้ชุดเดิม
 * skip = แถวที่ไม่นับรอบนี้ (เช่น DOCKLOAD) เก็บในค่าตั้งของรอบ โลยังอยู่ในแท็บ Location เปลี่ยนใจทีหลังได้
 * แก้ระหว่างนับได้ (ย้ายแถวให้อีกทีม) แถวบันทึกนับเดิมยังผูกกับรหัสทีมเดิม
 */
function teams_(req) {
  var pass = +req.pass || 1;
  var list = Array.isArray(req.teams) ? req.teams : [];
  var seen = {};
  var clean = [];
  for (var i = 0; i < list.length; i++) {
    var t = list[i] || {};
    var id = code_(t.id, 20);
    if (!id) return { error: 'ทีมที่ ' + (i + 1) + ' ไม่มีรหัส' };
    if (seen[id]) return { error: 'รหัสทีม ' + id + ' ซ้ำ' };
    seen[id] = 1;
    if (KINDS.indexOf(t.kind) < 0) return { error: 'ทีม ' + id + ' ต้องเป็น Inventory หรือ Audit' };
    clean.push({
      id: id, kind: t.kind, name: plain_(t.name, 60) || id,
      members: (Array.isArray(t.members) ? t.members : []).map(function (m) { return plain_(m, 40).replace(/,/g, ' '); }).filter(function (m) { return m; }),
      zones: (Array.isArray(t.zones) ? t.zones : []).map(function (z) { return code_(z, 30).replace(/,/g, ' '); }).filter(function (z) { return z; }),
      locs: +t.locs || 0,
    });
  }
  var locs = Array.isArray(req.locs) ? req.locs : null;
  var skip = Array.isArray(req.skip) ? req.skip.map(function (z) { return code_(z, 30); }).filter(function (z) { return z; }) : null;
  var who = plain_(req.by, 60);

  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว' };
    var now = stamp_();
    var log = [];
    var oldSkip = (r.settings && r.settings.skip) || [];
    if (skip && JSON.stringify(oldSkip) !== JSON.stringify(skip)) {
      log.push(['ตั้งแถวไม่นับ', 'แถวไม่นับ', oldSkip.join(', ') || '(นับทุกแถว)', skip.join(', ') || '(นับทุกแถว)', '']);
    }
    if (skip) {
      r.settings = r.settings || {};
      r.settings.skip = skip;
      r.editBy = who; r.editAt = now;
      writeRound_(r);
    }
    var tWas = teamText_(teamsOf_(r.id).filter(function (t) { return t.pass === pass; }));
    var tNow = teamText_(clean);
    var nWas = locs ? locsOf_(r.id).length : 0;
    replace_(T_TEAM, r.id, clean.map(function (t) {
      return [r.id, pass, t.id, t.kind, t.name, t.members.join(', '), t.zones.join(', '), t.locs, who, now];
    }), function (row) { return +row[1] !== pass; });
    if (tWas !== tNow) log.push(['แบ่งทีม', 'รอบนับ ' + pass, tWas, tNow, clean.length + ' ทีม']);
    if (locs) {
      var dup = {};
      replace_(T_LOC, r.id, locs.filter(function (l) {
        var k = Array.isArray(l) ? code_(l[0], 40) : '';
        if (!k || dup[k]) return false;
        dup[k] = 1;
        return true;
      }).map(function (l) { return [r.id, code_(l[0], 40), code_(l[1], 20), code_(l[2], 30), plain_(l[3], 30)]; }));
    }
    var nNow = locsOf_(r.id).length;
    if (locs && nWas !== nNow) log.push(['รายการ Location', 'Location', nWas + ' โล', nNow + ' โล', '']);
    hlog_(r, who, log);
    return { app: 'stocktake', round: public_(r), teams: teamsOf_(r.id), locs: nNow };
  });
}

/**
 * เปลี่ยนสถานะรอบ
 *   ตั้งค่า → นับรอบ 1   ต้องมียอดตั้งต้น ทีม Inventory ของรอบ 1 และรายการ Location
 *   นับรอบ 1 → ตั้งค่า   พักไว้ก่อน (แก้ทีม / ดึงยอดใหม่) ผลนับที่ส่งแล้วอยู่ครบ
 *   นับรอบ 1 ↔ วิเคราะห์ ปิดรับนับรอบ 1 แล้วดูผล ย้อนกลับไปนับต่อได้ (จนกว่าจะเปิดรอบ 2)
 *   วิเคราะห์ ↔ นับรอบ 2 ต้องบันทึกแผนรอบ 2 ก่อน (มีทีมของรอบนับ 2) ปิดรับรอบ 2 แล้วกลับมาดูผลได้
 * ระหว่างวิเคราะห์ เครื่องที่ยังค้างส่ง (เน็ตหลุด) ส่งผลเข้ามาได้อยู่ ไม่ให้ของหาย
 * ปิดรอบไม่ใช้คำสั่งนี้ ต้องใช้ st-close ที่มีชื่อคนอนุมัติกับยอดสุดท้าย
 */
var NEXT_ = {};
NEXT_[STATUS_SETUP] = [STATUS_COUNT1];
NEXT_[STATUS_COUNT1] = [STATUS_SETUP, STATUS_ANALYZE];
NEXT_[STATUS_ANALYZE] = [STATUS_COUNT1, STATUS_COUNT2, STATUS_COUNT3];
NEXT_[STATUS_COUNT2] = [STATUS_ANALYZE];
NEXT_[STATUS_COUNT3] = [STATUS_ANALYZE];

/*
 * รอบนับ (ผู้ใช้สั่ง 2026-12-03): นับได้ถึงรอบ 3 · นับ 2 วัน = วันแรกรอบ 1 → 2 → 3 ของโลวันแรก แล้วเปิดวันที่ 2 เริ่มรอบ 1 ของโลวันที่ 2 ใหม่
 *   r.pass        = รอบนับสูงสุดที่เคยเปิด (ไม่ลด) แถวนับของรอบที่ไม่เกินนี้ยังส่งเข้ามาได้ (เครื่องที่ค้างส่ง)
 *   settings.cur  = รอบที่เปิดนับล่าสุด มือถือเลือกทีมของรอบนี้
 *   settings.top  = รอบสูงสุดที่เปิดในวันนี้ (เปิดวันที่ 2 เริ่มที่ 1 ใหม่) เปิดรอบ 2 ของวันนี้แล้วกลับไปนับรอบ 1 ไม่ได้
 * รอบเก่าที่ไม่มี cur / top = r.pass แบบเดิม
 */
function curPass_(r) { return +(r.settings && r.settings.cur) || r.pass; }
function topPass_(r) { return +(r.settings && r.settings.top) || r.pass; }

function status_(req) {
  var to = text_(req.status);
  if (!NEXT_[to]) return { error: 'ยังเปลี่ยนเป็น ' + to + ' ไม่ได้' };
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว' };
    if (r.status !== to && (NEXT_[r.status] || []).indexOf(to) < 0) return { error: 'จาก ' + r.status + ' เปลี่ยนเป็น ' + to + ' ไม่ได้' };
    if (to === STATUS_COUNT1 && topPass_(r) >= 2) return { error: 'เปิดนับรอบ 2 ของวันนี้ไปแล้ว กลับไปนับรอบ 1 ไม่ได้' };
    if (to === STATUS_COUNT2 || to === STATUS_COUNT3) {
      var n = to === STATUS_COUNT3 ? 3 : 2;
      var tn = teamsOf_(r.id).filter(function (t) { return t.pass === n && t.zones.length; });
      if (!tn.length) return { error: 'ยังไม่ได้บันทึกแผนนับรอบ ' + n };
      if (n === 3 && topPass_(r) < 2) return { error: 'ต้องนับรอบ 2 ของวันนี้ก่อน ถึงเปิดนับรอบ 3 ได้' };
      r.pass = Math.max(r.pass, n);
      r.settings = r.settings || {};
      r.settings.cur = n;
      r.settings.top = Math.max(topPass_(r), n);
    }
    if (to === STATUS_COUNT1) {
      if (!r.set) return { error: 'ยังไม่ได้ดึงยอดตั้งต้น' };
      var inv = teamsOf_(r.id).filter(function (t) { return t.pass === 1 && t.kind === 'Inventory'; });
      if (!inv.length) return { error: 'ยังไม่มีทีม Inventory ของรอบ 1' };
      if (!locsOf_(r.id).length) return { error: 'ยังไม่ได้บันทึกรายการ Location' };
      r.pass = Math.max(r.pass, 1);
      r.settings = r.settings || {};
      r.settings.cur = 1;
      r.settings.top = Math.max(+r.settings.top || 0, 1);
      /* นับ 2 วัน: จำแถวสุดท้ายในสมุดตอนเริ่มวันแรก แถวหลังจากนี้ที่แตะโลวันแรก = โลนั้นขยับ ต้องนับใหม่ */
      if (r.settings && r.settings.day2 && !r.settings.day2.row1) r.settings.day2.row1 = r.lastRow;
    }
    /* นับ 2 วัน: ปิดรับรอบ 1 วันแรกได้ (ทำรอบ 2/3 ของโลวันแรกต่อ) แต่ปิดรอบ (st-close) ต้องเปิดวันที่ 2 ก่อน */
    var was = r.status;
    r.status = to;
    r.editBy = who; r.editAt = stamp_();
    writeRound_(r);
    if (was !== to) hlog_(r, who, [['เปลี่ยนสถานะ', 'สถานะ', was, to, '']]);
    return { app: 'stocktake', round: public_(r) };
  });
}

/**
 * ผลวิเคราะห์ (หน้าหัวหน้าคิดจากยอดตั้งต้น + บันทึกนับ) เขียนลงแท็บผลสรุป แทนชุดเดิมของรอบนี้
 * lines = [[Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, สมุด, Inventory, Audit, รอบ 2, ยอดสุดท้าย, ต่าง, กลุ่ม, เหตุผล, ทีม, คนนับ]]
 * ช่องตัวเลขเป็นตัวเลขหรือว่าง ข้อความทุกช่องตัดเครื่องหมายสูตรนำหน้า
 * แท็บนี้เป็นภาพตอนกดบันทึก ตัวเลขจริงยังคิดจากบันทึกนับเสมอ ไม่มีใครต้องแก้แท็บนี้มือ
 */
var SUM_NUM = [6, 7, 8, 9, 10, 11];

/* ── นับ 2 วัน ──────────────────────────────────────────────────────────────
 * วันแรกนับโลที่ไม่มีของขายออก (R กับโลปิด) Outbound ยังส่งของจากโลเปิดได้ · วันที่ 2 นับโลที่ยังขายอยู่ในวันแรก
 * ตัดยอดเช้าวันที่ 2 ครั้งเดียว ผลนับวันแรกเทียบกับยอดนั้นได้ถ้าโลนั้นไม่มีรายการในสมุดหลังเริ่มนับ (หน้าหัวหน้าเช็คจากสมุดตอนเปิดวันที่ 2)
 * ค่าตั้งของรอบ settings.day2 = { zones: [โซนที่นับวันที่ 2 ทั้งโซน], locs: [โลเปิดในโซนอื่น], openToo, row1: แถวสุดท้ายในสมุดตอนเริ่มวันแรก,
 *   on: 1 = เปิดนับวันที่ 2 แล้ว, at: เวลาที่เปิด (ms), moved: [โลวันแรกที่ขยับ นับใหม่วันที่ 2],
 *   kept: [โลที่ขยับแต่หัวหน้าเลือกใช้ผลนับวันแรก] }
 */
var DAY2_ZONES_MAX = 40;
var DAY2_LOCS_MAX = 3000;

function codes_(v, max) {
  var seen = {}, out = [];
  (Array.isArray(v) ? v : []).forEach(function (x) {
    var c = code_(x, max);
    if (c && !seen[c]) { seen[c] = 1; out.push(c); }
  });
  return out;
}

/** ค่าแบ่งวันของรอบ ไม่ได้แบ่ง = null */
function day2_(r) {
  var d = r.settings && r.settings.day2;
  if (!d || typeof d !== 'object') return null;
  var zones = codes_(d.zones, 20), locs = codes_(d.locs, 40);
  if (!zones.length && !locs.length && !d.openToo) return null;
  return { zones: zones, locs: locs, openToo: d.openToo ? 1 : 0, row1: +d.row1 || 0, on: d.on ? 1 : 0, at: +d.at || 0, moved: codes_(d.moved, 40), kept: codes_(d.kept, 40) };
}

/** ลายเซ็นรายการนับใหม่ / ใช้ผลวันแรก หน้ากรอกเห็นเปลี่ยน = โหลดรายการโลใหม่ */
function mv_(d) { return d && d.on ? d.moved.length + ':' + d.kept.length : ''; }

/** โลในรายการของรอบที่ยังนับไม่ได้ (รอวันที่ 2) → {โล: 1} เปิดวันที่ 2 แล้ว หรือไม่ได้แบ่งวัน = ว่าง */
function day2Wait_(r, d, locs) {
  var out = {};
  if (!d || d.on) return out;
  var z = {};
  d.zones.forEach(function (x) { z[x] = 1; });
  d.locs.forEach(function (l) { out[l] = 1; });
  (locs || locsOf_(r.id)).forEach(function (l) { if (z[l[1]]) out[l[0]] = 1; });
  return out;
}

/** สิ่งที่หน้ากรอกต้องรู้ทุกครั้งที่คุยกับสคริปต์: สถานะ รอบนับ และวันนับ (0 = นับวันเดียว) วันเปลี่ยน = โหลดรายการโลใหม่ */
function lite_(r) {
  var d = day2_(r);
  return { id: r.id, status: r.status, pass: r.pass, cur: curPass_(r), day: d ? (d.on ? 2 : 1) : 0, mv: mv_(d) };
}

/** ตั้ง / ยกเลิก (day2 ว่าง) การแบ่งนับ 2 วัน ได้ตอนตั้งค่าหรือระหว่างนับรอบ 1 ก่อนเปิดวันที่ 2 */
function day2Set_(req) {
  var x = req.day2 && typeof req.day2 === 'object' ? req.day2 : null;
  var zones = x ? codes_(x.zones, 20) : [], locs = x ? codes_(x.locs, 40) : [];
  if (zones.length > DAY2_ZONES_MAX || locs.length > DAY2_LOCS_MAX) return { error: 'รายการนับวันที่ 2 ยาวเกินไป' };
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status !== STATUS_SETUP && r.status !== STATUS_COUNT1) return { error: 'ตั้งแบ่งวันนับได้ตอนตั้งค่าหรือระหว่างนับรอบ 1 เท่านั้น' };
    var old = day2_(r);
    if (old && old.on) return { error: 'เปิดนับวันที่ 2 ไปแล้ว เปลี่ยนการแบ่งวันไม่ได้' };
    r.settings = r.settings || {};
    if (!x || (!zones.length && !locs.length && !x.openToo)) {
      delete r.settings.day2;
    } else {
      r.settings.day2 = {
        zones: zones, locs: locs, openToo: x.openToo ? 1 : 0,
        row1: (old && old.row1) || (r.status === STATUS_COUNT1 ? r.lastRow : 0),
      };
      if (JSON.stringify(r.settings).length > SETTINGS_MAX) return { error: 'โลเปิดที่ต้องนับวันที่ 2 เยอะเกินจะเก็บได้ ให้เลือกทั้งโซนแทน' };
    }
    r.editBy = who; r.editAt = stamp_();
    writeRound_(r);
    var dWas = day2Text_(old), dNow = day2Text_(day2_(r));
    if (dWas !== dNow) hlog_(r, who, [['ตั้งนับ 2 วัน', 'แบ่งวันนับ', dWas, dNow, '']]);
    return { app: 'stocktake', round: public_(r) };
  });
}

/**
 * เปิดนับวันที่ 2 หน้าหัวหน้าดึงยอดสมุดชุดใหม่ (st-baseline) ก่อน แล้วส่งรายการโลวันแรกที่มีรายการในสมุดหลังเริ่มนับมา
 * โลพวกนั้นนับใหม่วันที่ 2 ผลนับวันแรกของโลนั้นหน้าเว็บไม่ใช้ (แถวในชีตอยู่ครบ) เปิดแล้วย้อนกลับไม่ได้
 */
function day2Open_(req) {
  var moved = codes_(req.moved, 40);
  if (moved.length > DAY2_LOCS_MAX) return { error: 'โลที่ขยับเยอะเกินไป (' + moved.length + ' โล) ตรวจว่าดึงสมุดถูกไฟล์' };
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    var d = day2_(r);
    if (!d) return { error: 'รอบนี้ไม่ได้แบ่งนับ 2 วัน' };
    if (d.on) return { error: 'เปิดนับวันที่ 2 ไปแล้ว' };
    if (r.status === STATUS_SETUP) return { error: 'เปิดนับวันที่ 2 ได้หลังเริ่มนับรอบ 1 ของวันแรกแล้ว' };
    if (r.status !== STATUS_COUNT1 && r.status !== STATUS_ANALYZE) return { error: 'ปิดรับ' + r.status + 'ของวันแรกก่อน แล้วค่อยเปิดนับวันที่ 2' };
    var now = stamp_();
    r.settings.day2 = { zones: d.zones, locs: d.locs, openToo: d.openToo, row1: d.row1, on: 1, at: now_(), moved: moved, by: who, when: now };
    /* วันที่ 2 เริ่มรอบ 1 ใหม่ของโลวันที่ 2 (และโลวันแรกที่ขยับ) · ผลรอบ 2/3 ของวันแรกอยู่ครบ */
    r.status = STATUS_COUNT1;
    r.pass = Math.max(r.pass, 1);
    r.settings.cur = 1;
    r.settings.top = 1;
    if (JSON.stringify(r.settings).length > SETTINGS_MAX) return { error: 'โลที่ขยับเยอะเกินจะเก็บได้ (' + moved.length + ' โล)' };
    r.editBy = who; r.editAt = now;
    writeRound_(r);
    hlog_(r, who, [['เปิดนับวันที่ 2', 'วันนับ', 'วันแรก', 'วันที่ 2 (เริ่มรอบ 1 ใหม่)',
      'โลวันแรกที่ขยับ นับใหม่ ' + moved.length + ' โล' + (moved.length ? ': ' + moved.join(', ') : '')]]);
    return { app: 'stocktake', round: public_(r), moved: moved.length };
  });
}

/**
 * โลวันแรกที่ขยับ (นับใหม่วันที่ 2): หัวหน้าเลือกใช้ผลนับวันแรกแทน (ย้ายจาก moved ไป kept) · back = กลับไปนับใหม่
 * แถวบันทึกนับไม่ถูกแตะ หน้าเว็บเลือกเองว่าใช้แถววันไหน (kept = แถวรอบ 1 ก่อนเปิดวันที่ 2 · moved = แถวหลังเปิด)
 */
function day2Keep_(req) {
  var locs = codes_(req.locs, 40), back = !!req.back;
  if (!locs.length) return { error: 'ไม่ได้เลือกโล' };
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    var d = day2_(r);
    if (!d || !d.on) return { error: 'ยังไม่ได้เปิดนับวันที่ 2' };
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว' };
    var moved = d.moved.slice(), kept = d.kept.slice(), done = [];
    locs.forEach(function (l) {
      var from = back ? kept : moved, to = back ? moved : kept, i = from.indexOf(l);
      if (i < 0) return;
      from.splice(i, 1);
      if (to.indexOf(l) < 0) to.push(l);
      done.push(l);
    });
    if (!done.length) return { error: back ? 'โลนี้ไม่ได้ตั้งใช้ผลวันแรกไว้' : 'โลนี้ไม่อยู่ในรายการนับใหม่วันที่ 2' };
    r.settings.day2.moved = moved;
    r.settings.day2.kept = kept;
    r.editBy = who; r.editAt = stamp_();
    writeRound_(r);
    hlog_(r, who, [[back ? 'กลับไปนับใหม่' : 'ใช้ผลวันแรก', done.join(', '), back ? 'ใช้ผลวันแรก' : 'นับใหม่วันที่ 2',
      back ? 'นับใหม่วันที่ 2' : 'ใช้ผลวันแรก', 'นับใหม่ ' + moved.length + ' โล · ใช้ผลวันแรก ' + kept.length + ' โล']]);
    return { app: 'stocktake', round: public_(r), moved: moved, kept: kept };
  });
}

/** ตรวจและทำความสะอาดแถวผลสรุป 16 ช่อง → {rows} หรือ {error} ใช้ทั้งบันทึกผลและปิดรอบ */
function sumClean_(lines, id) {
  if (!Array.isArray(lines)) return { error: 'ไม่มีแถวผลสรุป' };
  if (lines.length > PILES_MAX * 2) return { error: 'แถวผลสรุปเยอะเกินไป' };
  var clean = [];
  var n = function (v) { return v === null ? '' : v; };
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (!Array.isArray(l) || l.length !== 16) return { error: 'แถวผลสรุปที่ ' + (i + 1) + ' ไม่ครบ 16 ช่อง' };
    for (var j = 0; j < SUM_NUM.length; j++) {
      var v = l[SUM_NUM[j]];
      if (v !== '' && v !== null && num_(v) === null) return { error: 'แถวผลสรุปที่ ' + (i + 1) + ' ช่องตัวเลขไม่ใช่ตัวเลข' };
    }
    clean.push([id, code_(l[0], 40), plain_(l[1], 60), plain_(l[2], 60), plain_(l[3], 120), plain_(l[4], 30), plain_(l[5], 40),
      n(l[6]), n(l[7]), n(l[8]), n(l[9]), n(l[10]), n(l[11]), plain_(l[12], 30), plain_(l[13], 300), plain_(l[14], 60), plain_(l[15], 200)]);
  }
  return { rows: clean };
}

function summary_(req) {
  var id = text_(req.round);
  var who = plain_(req.by, 60);
  var c = sumClean_(Array.isArray(req.lines) ? req.lines : [], id);
  if (c.error) return c;
  var clean = c.rows;
  return withLock_(function () {
    var r = round_(id);
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว' };
    if (!r.pass) return { error: 'ยังไม่เริ่มนับ ยังไม่มีอะไรให้สรุป' };
    replace_(T_SUM, r.id, clean);
    r.settings = r.settings || {};
    var was = r.settings.summaryAt ? r.settings.summaryRows + ' แถว (' + r.settings.summaryAt + ' โดย ' + (r.settings.summaryBy || '—') + ')' : 'ยังไม่เคยบันทึก';
    r.settings.summaryAt = stamp_();
    r.settings.summaryBy = who;
    r.settings.summaryRows = clean.length;
    writeRound_(r);
    hlog_(r, who, [['บันทึกผลสรุป', 'ผลสรุป', was, clean.length + ' แถว', 'สถานะ ' + r.status]]);
    return { app: 'stocktake', saved: clean.length, round: public_(r) };
  });
}

/* ── นับรอบ 2 และปิดรอบ ────────────────────────────────────────────────── */

/** แผนรอบ 2 (pass 3 = แผนรอบ 3) ของรอบนี้ → [[Location, แถว, เหตุผล, ทีม, [ห้ามคนนับ], ทีมรอบ 1]] */
/** รายการ SKU ที่รอบ 2/3 นับเฉพาะ จากหน้าเหตุผลในแผน "[SKU:A,B] ขาด 5" → ['A','B'] · ไม่มี = [] (นับทั้งโล) */
function skuOf_(why) {
  var m = /^\[SKU:([^\]]*)\]/.exec(String(why || ''));
  return m ? m[1].split(',').map(function (x) { return code_(x, 60); }).filter(function (x) { return x; }) : [];
}
/** {โล: [SKU]} เฉพาะโลที่นับเฉพาะ SKU (ลิงก์ Audit คิดยอดแบบเดียวกับหน้าหัวหน้า) */
function skuMap_(plan) {
  var out = {};
  plan.forEach(function (p) { var l = skuOf_(p[2]); if (l.length) out[p[0]] = l; });
  return out;
}

function planOf_(id, pass) {
  return rows_(+pass === 3 ? T_PLAN3 : T_PLAN).filter(function (p) { return text_(p[0]) === id && text_(p[1]); }).map(function (p) {
    return [text_(p[1]), text_(p[2]), text_(p[3]), text_(p[4]), split_(p[5]), text_(p[6])];
  });
}

/**
 * บันทึกแผนนับรอบ 2 (หน้าหัวหน้าคิดจากผลวิเคราะห์ WmsStocktake.plan2) แทนแผนเดิมของรอบทั้งชุด
 * plan = [[Location, แถว, เหตุผล, ทีม, [ห้ามคนนับ], ทีมรอบ 1, โซน]]  opts = ค่าตั้งที่ใช้คิด (เก็บไว้ในรอบ)
 * ทีมของรอบนับ 2 = ทีม Inventory ของรอบ 1 ชุดเดิม (รหัส ชื่อ คนเดิม) ได้รายการโลแทนแถว
 * โลในแผนที่ยังไม่มีในแท็บ Location (เช่น โลที่คนนับเจอของนอกรายการ) เพิ่มให้ ที่มา = รอบ 2
 * แก้แผนระหว่างนับรอบ 2 ได้ แถวที่นับไปแล้วยังผูกกับรหัสทีมเดิม
 */
function plan_(req) {
  var pass = +req.pass === 3 ? 3 : 2;
  var list = Array.isArray(req.plan) ? req.plan : null;
  if (!list) return { error: 'ไม่มีแผนนับรอบ ' + pass };
  if (list.length > PLAN_MAX) return { error: 'แผนรอบ ' + pass + ' เกิน ' + PLAN_MAX + ' โล' };
  var opts = req.opts && typeof req.opts === 'object' ? req.opts : {};
  if (JSON.stringify(opts).length > SETTINGS_MAX / 2) return { error: 'ค่าตั้งรอบ ' + pass + ' ยาวเกินไป ตัดโลที่เพิ่ม/ตัดออกเองให้น้อยลง' };
  var who = plain_(req.by, 60);

  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว' };
    if (pass === 2 && r.status !== STATUS_ANALYZE && r.status !== STATUS_COUNT2) return { error: 'ทำแผนรอบ 2 ได้หลังปิดรับนับรอบ 1 แล้วเท่านั้น' };
    if (pass === 3 && (r.status !== STATUS_ANALYZE && r.status !== STATUS_COUNT3 || topPass_(r) < 2)) return { error: 'ทำแผนรอบ 3 ได้หลังปิดรับนับรอบ 2 ของวันนี้แล้วเท่านั้น' };
    var inv = {};
    teamsOf_(r.id).forEach(function (t) { if (t.pass === 1 && t.kind === 'Inventory') inv[t.id] = t; });
    var now = stamp_();
    var seen = {}, rows = [], zones = {}, order = [], newLocs = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!Array.isArray(p)) return { error: 'แผนแถวที่ ' + (i + 1) + ' ไม่ถูกรูปแบบ' };
      var loc = code_(p[0], 40);
      if (!loc) return { error: 'แผนแถวที่ ' + (i + 1) + ' ไม่มี Location' };
      if (seen[loc]) return { error: 'Location ' + loc + ' ซ้ำในแผน' };
      seen[loc] = 1;
      var team = code_(p[3], 20);
      if (!inv[team]) return { error: loc + ': ไม่มีทีม Inventory ' + (team || '(ว่าง)') + ' ในรอบ 1' };
      var forbid = (Array.isArray(p[4]) ? p[4] : split_(p[4])).map(function (m) { return plain_(m, 40).replace(/,/g, ' '); }).filter(function (m) { return m; });
      rows.push([r.id, loc, code_(p[1], 30), plain_(p[2], 300), team, forbid.join(', '), code_(p[5], 20), now]);
      if (!zones[team]) { zones[team] = []; order.push(team); }
      zones[team].push(loc);
      newLocs.push([loc, code_(p[6], 20), code_(p[1], 30)]);
    }
    var pWas = planOf_(r.id, pass).map(function (p) { return p[0] + '→' + p[3]; });
    var pNow = rows.map(function (p) { return p[1] + '→' + p[4]; });
    replace_(pass === 3 ? T_PLAN3 : T_PLAN, r.id, rows);
    replace_(T_TEAM, r.id, order.map(function (id) {
      var t = inv[id];
      return [r.id, pass, t.id, 'Inventory', t.name, t.members.join(', '), zones[id].join(', '), zones[id].length, who, now];
    }), function (row) { return +row[1] !== pass; });
    var have = {};
    locsOf_(r.id).forEach(function (l) { have[l[0]] = 1; });
    var add = newLocs.filter(function (l) { return !have[l[0]]; }).map(function (l) { return [r.id, l[0], l[1], l[2], 'รอบ ' + pass]; });
    append_(T_LOC, add);
    r.settings = r.settings || {};
    var k = pass === 3 ? 'plan3' : 'plan';
    r.settings[pass === 3 ? 'r3' : 'r2'] = opts;
    r.settings[k + 'At'] = now;
    r.settings[k + 'By'] = who;
    r.settings[k + 'Rows'] = rows.length;
    r.editBy = who; r.editAt = now;
    writeRound_(r);
    if (pWas.join() !== pNow.join()) {
      var pText = function (l) { return l.length ? l.length + ' โล: ' + l.join(', ') : '(ไม่มีแผน)'; };
      hlog_(r, who, [['แผนรอบ ' + pass, 'แผนนับรอบ ' + pass, pText(pWas), pText(pNow),
        (add.length ? 'โลใหม่เข้ารายการ ' + add.length + ' โล · ' : '') + 'ค่าตั้ง ' + JSON.stringify(opts)]]);
    }
    return { app: 'stocktake', round: public_(r), plan: planOf_(r.id, pass), teams: teamsOf_(r.id), added: add.length };
  });
}

/**
 * อนุมัติยอดสุดท้ายแล้วปิดรอบ หัวหน้าคนเดียวอนุมัติ ชื่อกับเวลาเก็บในแถวรอบ
 * lines = ยอดสุดท้าย 16 ช่อง (WmsStocktake.closeRows) แทนแท็บผลสรุปของรอบ เป็นตัวเลขที่อนุมัติ
 * ปิดแล้ว: ส่งผลนับ แก้ทีม แผน สถานะ ดึงยอดใหม่ไม่ได้อีก ไฟล์ปรับยอดสร้างจากแท็บผลสรุปนี้
 * สคริปต์นี้ไม่แตะสมุด Transaction คนลงสมุดปรับยอดตามไฟล์ Excel เอง
 */
function close_(req) {
  var approver = plain_(req.approver, 60);
  if (!approver) return { error: 'ใส่ชื่อคนอนุมัติก่อน' };
  var id = text_(req.round);
  var c = sumClean_(req.lines, id);
  if (c.error) return c;
  if (!c.rows.length) return { error: 'ไม่มียอดสุดท้ายให้อนุมัติ' };
  var t = req.totals && typeof req.totals === 'object' ? req.totals : {};
  var totals = {};
  ['lines', 'adjLines', 'book', 'final', 'plus', 'minus', 'net'].forEach(function (k) { totals[k] = num_(t[k]) === null ? 0 : t[k]; });
  var who = plain_(req.by, 60);

  return withLock_(function () {
    var r = round_(id);
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว อนุมัติโดย ' + r.approvedBy + ' เมื่อ ' + r.approvedAt };
    if (r.status !== STATUS_ANALYZE && r.status !== STATUS_COUNT2 && r.status !== STATUS_COUNT3) return { error: 'ปิดรอบได้หลังปิดรับนับรอบ 1 แล้วเท่านั้น' };
    var d2 = day2_(r);
    if (d2 && !d2.on) return { error: 'ยังไม่ได้เปิดนับวันที่ 2 (โลวันที่ 2 ยังไม่ได้นับ) ปิดรอบไม่ได้' };
    replace_(T_SUM, r.id, c.rows);
    var now = stamp_();
    var was = r.status;
    r.status = STATUS_CLOSED;
    r.approvedBy = approver;
    r.approvedAt = now;
    r.settings = r.settings || {};
    r.settings.closeTotals = totals;
    r.settings.summaryAt = now;
    r.settings.summaryBy = who;
    r.settings.summaryRows = c.rows.length;
    r.editBy = who; r.editAt = now;
    writeRound_(r);
    var hand = c.rows.filter(function (x) { return x[13] === 'หัวหน้าแก้'; }).length;
    hlog_(r, who, [['อนุมัติปิดรอบ', 'ผู้อนุมัติ ' + approver, was, STATUS_CLOSED + ' · ' + c.rows.length + ' รายการ · ต้องปรับ ' + totals.adjLines +
      ' · เพิ่ม +' + totals.plus + ' · ลด −' + totals.minus + ' · สุทธิ ' + totals.net, 'หัวหน้าแก้ยอดเอง ' + hand + ' รายการ']]);
    return { app: 'stocktake', round: public_(r), saved: c.rows.length };
  });
}

/** ผลสรุปของรอบ (16 ช่อง ไม่มีรหัสรอบ) ให้หน้าหัวหน้าหลังปิดรอบ ใช้สร้างไฟล์ปรับยอดได้ทุกเครื่อง */
function sumOf_(id) {
  return rows_(T_SUM).filter(function (s) { return text_(s[0]) === id; }).map(function (s) {
    var out = s.slice(1);
    return out.map(function (v, i) { return SUM_NUM.indexOf(i) >= 0 ? (num_(v) === null ? '' : v) : text_(v); });
  });
}

/* ── มุมมอง ─────────────────────────────────────────────────────────────── */

/** ทุกอย่างของรอบให้หน้าหัวหน้า บันทึกนับดึงแยกด้วย st-log เพราะดึงเพิ่มทีละนิดได้ */
function headView_(id) {
  setup_();
  var r = round_(id);
  var m = master_(r.id);
  return {
    app: 'stocktake', round: public_(r), countKey: COUNT_TOKEN,
    teams: teamsOf_(r.id), locs: locsOf_(r.id), piles: baseRows_(r), skus: m.skus, pos: m.pos,
    plan: planOf_(r.id), plan3: planOf_(r.id, 3), sum: r.status === STATUS_CLOSED ? sumOf_(r.id) : null,
    edits: edits_(r.id),   // ยอดสุดท้ายที่หัวหน้าแก้ (จากประวัติหัวหน้า) ทุกเครื่องเห็นตรงกัน
    notes: notesOf_(r.id, '', 0),   // หมายเหตุคนนับ (รุ่น 12)
    why: whyOf_(r.id),   // สาเหตุส่วนต่างกับ TRcloud (รุ่น 14)
    fixes: fixesOf_(r.id),   // แก้หลังปิดรอบ (รุ่น 15)
  };
}

/** หน้ากรอกของคนนับ ไม่มียอดในสมุดแม้แต่ช่องเดียว นับแบบไม่รู้ยอดจึงเป็นจริงไม่ว่าใครเปิดดูคำตอบ */
function countView_(id) {
  setup_();
  var r = round_(id);
  var m = master_(r.id);
  /* นับ 2 วัน: วันแรกรายการโลไม่มีโลที่รอวันที่ 2 (ยังขายของออกอยู่ นับตอนนี้ตัวเลขใช้ไม่ได้) ส่งแยกไว้ให้หน้ากรอกกันคนเพิ่มโลพวกนี้เอง */
  var d = day2_(r);
  var all = locsOf_(r.id);
  var wait = day2Wait_(r, d, all);
  return {
    app: 'stocktake',
    round: { id: r.id, name: r.name, date: r.date, status: r.status, pass: r.pass, cur: curPass_(r), auditMin: +(r.settings && r.settings.auditMin) || 0, day: d ? (d.on ? 2 : 1) : 0, mv: mv_(d) },
    teams: teamsOf_(r.id).map(function (t) { return { pass: t.pass, id: t.id, kind: t.kind, name: t.name, members: t.members, zones: t.zones }; }),
    locs: all.filter(function (l) { return !wait[l[0]]; }).map(function (l) { return [l[0], l[2]]; }),
    wait: all.filter(function (l) { return wait[l[0]]; }).map(function (l) { return [l[0], l[2]]; }),
    day2: d ? { zones: d.zones, on: d.on, at: d.at, moved: d.moved, kept: d.kept } : null,
    skus: m.skus, pos: m.pos,
    /* รอบ 2: โล + คนที่ห้ามนับซ้ำ (ไม่มีเหตุผล ไม่มีตัวเลข คนนับไม่รู้ว่าโลนี้ผิดอะไร)
       + รายการ SKU ที่นับเฉพาะ (ตัดมาจากหน้าเหตุผลแค่ [SKU:...] ส่วนที่มีตัวเลขไม่ส่ง) ว่าง = นับทั้งโล */
    plan: planOf_(r.id).map(function (p) { return [p[0], p[4], 2, skuOf_(p[2])]; }).concat(planOf_(r.id, 3).map(function (p) { return [p[0], p[4], 3, skuOf_(p[2])]; })),
    /* รอบ MFG เท่านั้น: โลไหนควรมี SKU อะไร (ไม่มียอด ไม่มี LOT) · นับสต๊อกใหญ่ = null ยังนับแบบไม่รู้อะไรเลย */
    hint: r.settings && r.settings.kind === 'mfg' ? hint_(r) : null,
  };
}

/**
 * คำใบ้ของรอบ MFG = {Location: [SKU, ...]} จากยอดตั้งต้น เฉพาะกองที่ยอดในสมุดมากกว่า 0
 * ส่งแค่รหัส SKU ไม่ส่งยอด ไม่ส่ง LOT: คนนับรู้ว่าต้องหารุ่นไหน แต่ LOT กับจำนวนยังต้องอ่านจากป้ายและนับเอง
 */
function hint_(r) {
  var out = {};
  baseRows_(r).forEach(function (b) {
    var loc = text_(b[0]).toUpperCase(), sku = b[1] || b[2];
    if (!loc || !sku || !(b[6] > 0)) return;
    var a = out[loc] || (out[loc] = []);
    if (a.indexOf(sku) < 0) a.push(sku);
  });
  return out;
}

/**
 * แถวบันทึกนับหลังแถวที่ since (เลขแถวในชีต) ของรอบนี้ team ว่าง = ทุกทีม
 * แถวในชีตต่อท้ายอย่างเดียว เลขแถวจึงใช้เป็นจุดอ่านต่อได้ หน้าเว็บขอเฉพาะของใหม่ทุกครั้ง
 * แถว = [เลขแถว, บันทึกเมื่อ (ms), รอบนับ, ทีม, ประเภท, คนนับ, Location, SKU, SKU เต็ม, LOT, PO, จำนวน, ชนิด, แทนแถว, รหัสแถว, เวลานับในเครื่อง]
 */
function logView_(id, since, team) {
  setup_();
  return withLock_(function () {
    var r = round_(id);
    return { app: 'stocktake', round: lite_(r), rows: logRows_(r.id, since, team), last: tab_(T_LOG).getLastRow() };
  });
}

function logRows_(id, since, team) {
  var sheet = tab_(T_LOG);
  var last = sheet.getLastRow();
  var from = Math.max(2, (since || 0) + 1);
  if (last < from) return [];
  var cols = TABS[T_LOG].head.length;
  return sheet.getRange(from, 1, last - from + 1, cols).getValues().map(function (c, i) {
    return { row: from + i, c: c };
  }).filter(function (x) {
    return text_(x.c[1]) === id && (!team || text_(x.c[3]) === team) && text_(x.c[14]);
  }).map(function (x) {
    var c = x.c;
    return [x.row, ms_(c[0]), +c[2] || 1, text_(c[3]), text_(c[4]), text_(c[5]), text_(c[6]), text_(c[7]), text_(c[8]),
      text_(c[9]), text_(c[10]), num_(c[11]), text_(c[12]), text_(c[13]), text_(c[14]), text_(c[16])];
  });
}

/* ── ลิงก์ Audit (ทีม Audit นับแยกเอง ค้นราย SKU ว่า Inventory นับครบไหม นับได้เท่าไหร่) ───── */

function look_(r, a) {
  var key = r.settings && r.settings.look;
  if (!key) throw new Error('รอบนี้ยังไม่มีลิงก์ Audit ขอลิงก์จากหัวหน้า');
  if (String(a || '') !== key) throw new Error('ลิงก์นี้ใช้ไม่ได้แล้ว ขอลิงก์ใหม่จากหัวหน้า');
}

/** หัวหน้าทำลิงก์ Audit: สุ่มรหัสใหม่ทุกครั้ง ลิงก์ที่เคยส่งไปใช้ไม่ได้อีก */
function lookKey_(req) {
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    r.settings = r.settings || {};
    var had = !!r.settings.look;
    r.settings.look = Utilities.getUuid().replace(/-/g, '');
    r.editBy = who; r.editAt = stamp_();
    writeRound_(r);
    hlog_(r, who, [['ทำลิงก์ Audit', 'ลิงก์ Audit', had ? 'มีลิงก์เดิม (ใช้ไม่ได้แล้ว)' : 'ยังไม่มี', 'ลิงก์ใหม่', '']]);
    return { app: 'stocktake', round: public_(r), key: r.settings.look };
  });
}

/**
 * หน้าลิงก์ Audit: แถวบันทึกนับของ Inventory เท่านั้น ไม่มีชื่อคนนับ ไม่มีรหัสทีม ไม่มีแถวของทีมบัญชี
 * since = แถวสุดท้ายที่หน้าเว็บมีแล้ว (ดึงเพิ่มทีละนิด) · since = 0 ส่งกองในสมุดไปด้วย แต่ไม่มียอด (บอกแค่ว่าโลไหนควรมี SKU อะไร)
 * upto = แถวสุดท้ายของแท็บตอนอ่าน ครั้งหน้าส่ง since เท่านี้ แถวของรอบอื่น / ทีมบัญชีจะได้ไม่ถูกอ่านซ้ำ
 */
function lookView_(id, a, since) {
  setup_();
  var r = round_(id);
  look_(r, a);
  var d = day2_(r);
  var upto = tab_(T_LOG).getLastRow();
  var rows = logRows_(r.id, since, '').filter(function (x) { return x[4] !== 'Audit'; }).map(function (x) {
    x[3] = ''; x[5] = '';
    return x;
  });
  var out = {
    app: 'stocktake', upto: upto, rows: rows,
    round: { id: r.id, name: r.name, date: r.date, status: r.status, pass: r.pass, day: d ? (d.on ? 2 : 1) : 0 },
  };
  if (since) return out;
  var seen = {};
  out.piles = baseRows_(r).filter(function (b) {
    var k = [b[0], b[1], b[2], b[4], b[5]].join('|');
    if (!(b[6] > 0) || seen[k]) return false;
    seen[k] = 1;
    return true;
  }).map(function (b) { return [b[0], b[1], b[2], b[3], b[4], b[5]]; });
  out.skus = master_(r.id).skus;
  out.skip = (r.settings && r.settings.skip) || [];
  out.day2 = d ? { zones: d.zones, locs: d.locs, on: d.on, at: d.at, moved: d.moved, kept: d.kept } : null;
  var p2 = planOf_(r.id), p3 = planOf_(r.id, 3);
  out.plan = p2.map(function (p) { return p[0]; });
  out.plan3 = p3.map(function (p) { return p[0]; });
  out.planSku = skuMap_(p2);
  out.plan3Sku = skuMap_(p3);
  return out;
}

/* ── ลิงก์เจ้านาย (รอบเช็คความเสี่ยง MFG) ──────────────────────────────────── */

var DECIDE_CODES = { open: 1, sell: 1, wait: 1, other: 1 };   // แกะ ขายด่วน รอเดือนหน้า อื่นๆ (เหมือน WmsMfg.DECIDE)
var DECIDE_MAX = 500;                                          // SKU ต่อครั้งที่ส่ง
var REMARK_MAX = 80;                                           // Remark ทีม Inventory ต่อ SKU (เหมือน WmsMfg.REMARK_MAX)

/** รหัสในลิงก์ต้องตรงกับของรอบ ไม่ตรง = ลิงก์เก่า (หัวหน้าทำลิงก์ใหม่แล้ว) หรือพิมพ์มาเอง */
function boss_(r, b) {
  var key = r.settings && r.settings.boss;
  if (!key) throw new Error('รอบนี้ยังไม่มีลิงก์เจ้านาย ขอลิงก์จากหัวหน้า');
  if (String(b || '') !== key) throw new Error('ลิงก์นี้ใช้ไม่ได้แล้ว ขอลิงก์ใหม่จากหัวหน้า');
}

/** หัวหน้าทำลิงก์เจ้านาย: สุ่มรหัสใหม่ทุกครั้ง ลิงก์ที่เคยส่งไปใช้ไม่ได้อีก · ใช้กับรอบ MFG เท่านั้น */
function bossKey_(req) {
  var who = plain_(req.by, 60);
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (!r.settings || r.settings.kind !== 'mfg') return { error: 'ลิงก์เจ้านายใช้ได้กับรอบเช็คความเสี่ยง MFG เท่านั้น' };
    var had = !!r.settings.boss;
    r.settings.boss = Utilities.getUuid().replace(/-/g, '');
    r.editBy = who; r.editAt = stamp_();
    writeRound_(r);
    hlog_(r, who, [['ทำลิงก์เจ้านาย', 'ลิงก์เจ้านาย', had ? 'มีลิงก์เดิม (ใช้ไม่ได้แล้ว)' : 'ยังไม่มี', 'ลิงก์ใหม่', '']]);
    return { app: 'stocktake', round: public_(r), key: r.settings.boss };
  });
}

/** รอบที่ส่งให้หน้าเจ้านาย: ไม่มีรหัสลิงก์ ไม่มีค่าตั้งอื่น */
function bossRound_(r) {
  var s = r.settings || {};
  return { id: r.id, name: r.name, date: r.date, status: r.status, at: r.at,
    settings: { kind: s.kind, ym: s.ym, list: s.list || [], decide: s.decide || {}, remark: s.remark || {} } };
}

function bossData_(r) {
  var m = master_(r.id);
  /* PO ส่งแค่วันรับแรก ใช้บอกปีของ LOT (รายการ SKU / LOT ของ PO หน้าเจ้านายไม่ใช้) */
  var pos = m.pos.filter(function (p) { return p[4]; }).map(function (p) { return [p[0], '', [], [], p[4]]; });
  return { round: bossRound_(r), piles: baseRows_(r), skus: m.skus, pos: pos, locs: locsOf_(r.id), rows: logRows_(r.id, 0, '') };
}

/** รอบ MFG เดือนก่อนที่ใกล้ที่สุด เดือนเดียวกันหลายรอบเอารอบที่สร้างทีหลัง (เหมือน WmsMfg.prevRound) */
function bossPrev_(r) {
  var ym = r.settings && r.settings.ym;
  if (!ym) return null;
  var best = null;
  var later = function (a, b) { return String(a.at || a.date || a.id) > String(b.at || b.date || b.id); };
  allRounds_().forEach(function (o) {
    var y = o.settings && o.settings.kind === 'mfg' ? o.settings.ym : '';
    if (!y || o.id === r.id || o.status === STATUS_DELETED || y >= ym) return;
    if (!best || y > best.settings.ym || (y === best.settings.ym && later(o, best))) best = o;
  });
  return best;
}

/**
 * หน้าเจ้านาย: ของรอบนี้กับรอบเดือนก่อน (ยอดตั้งต้น ผลนับทุกแถว รายชื่อ SKU คำตัดสิน) หน้าเว็บคิดรายงานเองด้วย WmsMfg
 * ไม่มีรหัสหัวหน้า / คนนับ / ลิงก์ ไม่มีทีมกับแผนรอบ 2
 */
function bossView_(id, b) {
  setup_();
  return withLock_(function () {
    var r = round_(id);
    boss_(r, b);
    var p = bossPrev_(r);
    var out = bossData_(r);
    out.app = 'stocktake';
    out.prev = p ? bossData_(p) : null;
    return out;
  });
}

/**
 * เลือกคำตัดสิน changes = { SKU เต็ม: [code, หมายเหตุ] | null (ล้าง) } เจ้านายส่งรหัสลิงก์ (b) หัวหน้าส่งรหัสหัวหน้า (t)
 * รวมกับของเดิมในค่าตั้งของรอบใต้ล็อก สองคนบันทึก SKU อื่นพร้อมกันก็ไม่ทับกัน · รับเฉพาะ SKU ในรายชื่อของรอบ
 * กติกาเดียวกับ WmsMfg.applyDecide: ใส่แต่หมายเหตุ = อื่นๆ · ไม่มีทั้งคู่ = ลบ · หมายเหตุไม่เกิน 60 ตัว
 * remarks = { SKU เต็ม: ข้อความ | '' (ลบ) } Remark ของทีม Inventory ให้เจ้านายอ่าน ส่งได้เฉพาะรหัสหัวหน้า
 *   เก็บใน settings.remark = { SKU: [ข้อความ, ใคร, เมื่อไหร่] } ไม่เกิน 80 ตัว
 */
function decide_(req) {
  var obj = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; };
  var ch = obj(req.changes), rm = obj(req.remarks);
  if (!ch && !rm) return { error: 'ไม่มีคำตัดสินที่ส่งมา' };
  var keys = ch ? Object.keys(ch) : [], rkeys = rm ? Object.keys(rm) : [];
  if (keys.length > DECIDE_MAX || rkeys.length > DECIDE_MAX) return { error: 'ส่งทีละไม่เกิน ' + DECIDE_MAX + ' SKU' };
  var head = !!(HEAD_TOKEN && String(req.t || '') === HEAD_TOKEN);
  if (rm && !head) return { error: 'Remark ทีมแก้ได้จากหน้ารายงาน MFG เท่านั้น' };
  var who = plain_(req.by, 40) || (head ? 'หัวหน้า' : 'เจ้านาย');
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (!head) boss_(r, req.b);
    var want = {};
    (r.settings.list || []).forEach(function (x) { if (Array.isArray(x)) want[code_(x[0], 40)] = 1; });
    var dec = r.settings.decide && typeof r.settings.decide === 'object' ? r.settings.decide : {};
    var at = Utilities.formatDate(new Date(), ss_().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
    var skipped = [];
    var log = [];
    var dText = function (x) { return x ? (x[0] + (x[1] ? ' · ' + x[1] : '')) : '(ไม่มี)'; };
    var what = head ? 'คำตัดสิน (หัวหน้าใส่)' : 'คำตัดสิน (ลิงก์เจ้านาย)';
    keys.forEach(function (k) {
      var sku = code_(k, 40);
      if (!want[sku]) { skipped.push(sku); return; }
      var v = Array.isArray(ch[k]) ? ch[k] : null;
      /* อยู่ใน JSON ช่องเดียวที่ขึ้นต้นด้วย { ไม่กลายเป็นสูตร ตัดแค่ช่องว่างซ้ำกับความยาว */
      var note = v ? String(v[1] === null || v[1] === undefined ? '' : v[1]).replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      var code = v && DECIDE_CODES[v[0]] ? String(v[0]) : note ? 'other' : '';
      var was = dec[sku];
      if (!code) {
        if (was) log.push([what, sku, dText(was), '(ลบ)', '']);
        delete dec[sku];
        return;
      }
      if (!was || was[0] !== code || was[1] !== note) log.push([what, sku, dText(was), dText([code, note]), '']);
      dec[sku] = [code, note, who, at];
    });
    var rem = r.settings.remark && typeof r.settings.remark === 'object' ? r.settings.remark : {};
    rkeys.forEach(function (k) {
      var sku = code_(k, 40);
      if (!want[sku]) { skipped.push(sku); return; }
      var t = String(rm[k] === null || rm[k] === undefined ? '' : rm[k]).replace(/\s+/g, ' ').trim().slice(0, REMARK_MAX);
      var was = rem[sku] ? rem[sku][0] : '';
      if (was !== t) log.push(['Remark ทีม', sku, was || '(ไม่มี)', t || '(ลบ)', '']);
      if (!t) { delete rem[sku]; return; }
      rem[sku] = [t, who, at];
    });
    r.settings.decide = dec;
    if (Object.keys(rem).length) r.settings.remark = rem; else delete r.settings.remark;
    if (JSON.stringify(r.settings).length > SETTINGS_MAX) return { error: 'คำตัดสิน หมายเหตุ กับ Remark ยาวเกินที่ชีตเก็บได้ ลดข้อความลง' };
    writeRound_(r);
    hlog_(r, who, log);
    return { app: 'stocktake', decide: dec, remark: rem, skipped: skipped };
  });
}

/* ── ส่งผลนับ ───────────────────────────────────────────────────────────── */

/**
 * รับผลนับเป็นชุดจากเครื่องคนนับ (เก็บในเครื่องก่อน ส่งเมื่อมีเน็ต)
 * item = {uid, pass, team, who, loc, sku, long, lot, po, qty, type: นับ|ว่าง|ยกเลิก, ref, at}
 * uid คือรหัสที่เครื่องตั้งให้แต่ละแถว ส่งซ้ำ (เน็ตหลุดก่อนได้คำตอบ) แถวเดิมจะไม่ถูกเขียนซ้ำ
 * 15 เครื่องส่งพร้อมกันได้ ทุกครั้งเขียนภายใต้ล็อกเดียว แถวไม่ทับกัน
 * คำตอบมีแถวของทีมนี้ที่ใหม่กว่า since ด้วย เครื่องของเพื่อนในทีมจะเห็นกันโดยไม่ต้องถามแยก
 */
/**
 * หมายเหตุคนนับ: items = [{uid, pass, team, who, loc, text, ref, at}] ส่งซ้ำได้ (ตัดด้วยรหัสแถว)
 * ref = รหัสหมายเหตุเดิมที่แก้ / ลบ (ข้อความว่าง = ลบ) · ไม่แตะแท็บบันทึกนับ
 * ตอบ notes = หมายเหตุของทีมและรอบนับที่ส่งมา ให้มือถือเห็นของเพื่อนในทีม
 */
function note_(req) {
  var items = Array.isArray(req.items) ? req.items : [];
  if (items.length > NOTE_BATCH) return { error: 'ส่งหมายเหตุได้ครั้งละไม่เกิน ' + NOTE_BATCH + ' รายการ' };
  var device = plain_(req.device, 40);
  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว จดหมายเหตุไม่ได้' };
    if (!r.pass) return { error: 'รอบนี้ยังไม่เปิดนับ' };
    var teams = {};
    teamsOf_(r.id).forEach(function (t) { teams[t.pass + '|' + t.id] = t; });
    var have = {};
    rows_(T_NOTE).forEach(function (c) { if (text_(c[8])) have[text_(c[8])] = 1; });
    var now = new Date(), rows = [], rejected = [], dup = 0;
    items.forEach(function (i) {
      i = i || {};
      var uid = plain_(i.uid, 60);
      function no(why) { rejected.push({ uid: uid, why: why }); }
      if (!uid) return no('ไม่มีรหัสแถว');
      if (have[uid]) { dup++; return; }
      var pass = +i.pass || 1;
      var team = teams[pass + '|' + text_(i.team)];
      if (!team) return no('ไม่มีทีม ' + text_(i.team) + ' ในรอบนับ ' + pass);
      var who = plain_(i.who, 40);
      if (!who) return no('ไม่มีชื่อคนจด');
      var loc = code_(i.loc, 30);
      if (!loc) return no('ไม่มี Location');
      var text = plain_(i.text, NOTE_MAX), ref = plain_(i.ref, 60);
      if (!text && !ref) return no('ไม่มีข้อความ');
      have[uid] = 1;
      rows.push([now, r.id, pass, team.id, team.kind, who, loc, text, uid, ref, device]);
    });
    append_(T_NOTE, rows);
    return { app: 'stocktake', saved: rows.length, dup: dup, rejected: rejected, notes: notesOf_(r.id, text_(req.team), +req.pass || 0) };
  });
}

/** หมายเหตุของรอบ [เวลา ms, รอบนับ, ทีม, ประเภท, คนจด, โล, ข้อความ, รหัส, แทนแถว] · team ว่าง = ทุกทีม (หัวหน้า) · ใส่ team ต้องใส่ pass ด้วย */
function notesOf_(id, team, pass) {
  return rows_(T_NOTE).filter(function (c) {
    return text_(c[1]) === id && text_(c[8]) && (!team || (text_(c[3]) === team && (+c[2] || 1) === pass));
  }).map(function (c) {
    return [ms_(c[0]), +c[2] || 1, text_(c[3]), text_(c[4]), text_(c[5]), text_(c[6]), text_(c[7]), text_(c[8]), text_(c[9])];
  });
}

function count_(req) {
  var items = Array.isArray(req.items) ? req.items : [];
  if (items.length > BATCH_MAX) return { error: 'ส่งได้ครั้งละไม่เกิน ' + BATCH_MAX + ' แถว' };
  var device = plain_(req.device, 40);

  return withLock_(function () {
    var r = round_(text_(req.round));
    if (r.status === STATUS_CLOSED) return { error: 'รอบนี้ปิดแล้ว ส่งผลนับไม่ได้' };
    if (!r.pass) return { error: 'รอบนี้ยังไม่เปิดนับ' };
    var teams = {};
    teamsOf_(r.id).forEach(function (t) { teams[t.pass + '|' + t.id] = t; });
    /* รอบ 2: คนที่นับโลนั้นในรอบ 1 ห้ามนับซ้ำ · รอบ 3: คนที่นับโลนั้นในรอบ 1 หรือ 2 ห้ามนับ · อ่านแผนของรอบนั้นครั้งเดียวต่อชุด */
    var forbid = {};
    function banned(loc, who, pass) {
      if (!forbid[pass]) {
        forbid[pass] = {};
        planOf_(r.id, pass).forEach(function (p) { forbid[pass][p[0]] = p[4].map(function (w) { return w.toUpperCase(); }); });
      }
      return (forbid[pass][loc] || []).indexOf(String(who).toUpperCase()) >= 0;
    }

    /* นับ 2 วัน: โลที่รอวันที่ 2 ยังขายของออกอยู่ ผลนับวันแรกของโลพวกนี้ใช้ไม่ได้ ไม่รับ (อ่านรายการโลเมื่อเจอแถวแรกที่ต้องเช็คเท่านั้น) */
    var d2 = day2_(r), wait = null;
    function waiting(loc) {
      if (!d2 || d2.on) return false;
      if (!wait) wait = day2Wait_(r, d2);
      return !!wait[loc];
    }

    var sheet = tab_(T_LOG);
    var n = sheet.getLastRow() - 1;
    var have = {};
    if (n > 0) sheet.getRange(2, 15, n, 1).getValues().forEach(function (v) { if (text_(v[0])) have[text_(v[0])] = 1; });

    var now = new Date();
    var rows = [], rejected = [], dup = 0;
    items.forEach(function (i) {
      i = i || {};
      var uid = plain_(i.uid, 60);
      function no(why) { rejected.push({ uid: uid, why: why }); }
      if (!uid) return no('ไม่มีรหัสแถว');
      if (have[uid]) { dup++; return; }
      var pass = +i.pass || 1;
      if (pass > r.pass) return no('รอบนับ ' + pass + ' ยังไม่เปิด');
      var team = teams[pass + '|' + code_(i.team, 20)];
      if (!team) return no('ไม่มีทีม ' + i.team + ' ในรอบนับ ' + pass);
      var type = TYPES.indexOf(i.type) >= 0 ? i.type : '';
      if (!type) return no('ชนิดแถวไม่ถูก');
      var loc = code_(i.loc, 40);
      if (!loc) return no('ไม่มี Location');
      var who = plain_(i.who, 40).replace(/,/g, ' ');
      if (pass >= 2 && type !== 'ยกเลิก' && banned(loc, who, pass)) return no(who + ' นับโล ' + loc + (pass === 2 ? ' ในรอบ 1' : ' ในรอบ 1 หรือ 2') + ' แล้ว ให้คนอื่นนับ');
      if (pass === 1 && type !== 'ยกเลิก' && waiting(loc)) return no('โล ' + loc + ' นับวันที่ 2 ยังไม่เปิดให้นับ');
      var ref = plain_(i.ref, 60);
      var qty = '';
      var sku = '', long = '', lot = '', po = '';
      if (type === 'นับ') {
        qty = num_(i.qty);
        if (qty === null || qty < 0) return no('จำนวนต้องเป็นตัวเลขไม่ติดลบ');
        sku = plain_(i.sku, 60); long = plain_(i.long, 60) || sku;
        if (!long) return no('ไม่มี SKU');
        lot = plain_(i.lot, 30); po = plain_(i.po, 40);
      } else if (type === 'ว่าง') {
        qty = 0;
      } else if (!ref) {
        return no('ยกเลิกต้องบอกแถวที่ยกเลิก');
      }
      have[uid] = 1;
      rows.push([now, r.id, pass, team.id, team.kind, who, loc, sku, long, lot, po, qty, type, ref, uid, device, plain_(i.at, 30)]);
    });
    append_(T_LOG, rows);
    var since = +req.since || 0;
    return {
      app: 'stocktake', saved: rows.length, dup: dup, rejected: rejected,
      round: lite_(r),
      rows: req.team ? logRows_(r.id, since, code_(req.team, 20)) : [],
      last: sheet.getLastRow(),
    };
  });
}

/* ── ใครเปิดโลไหนอยู่ ─────────────────────────────────────────────────── */

var OPEN_MIN = 15;   // เปิดโลค้างไว้นานกว่านี้ถือว่าออกไปแล้ว

/**
 * เครื่องคนนับบอกว่าเปิดโลไหนอยู่ (loc ว่าง = ออกจากโลแล้ว) ตอบว่ามีใครในงานเดียวกัน
 * (รอบนับเดียวกัน ประเภทเดียวกัน Inventory / Audit) เปิดโลนี้อยู่บ้าง
 * กันสองคนในทีมนับโลเดียวกันโดยไม่รู้ตัว ยอดจะซ้ำเป็นสองเท่า
 * เก็บใน CacheService ไม่ลงชีต ไม่อ่านชีต ไม่ล็อก ตอบเร็ว · ชนกันพอดีแค่ทำให้เตือนพลาดหนึ่งครั้ง ไม่กระทบผลนับ
 * req = {round, pass, kind, who, device, loc}
 */
/* ── มือถือที่ยังค้างส่ง ────────────────────────────────────────────────────
   ผลนับที่ค้างในมือถือ หัวหน้ามองไม่เห็น ปิดรับนับไปแล้วโลนั้นขึ้นว่ายังไม่นับ
   ทุกครั้งที่มือถือติดต่อ (ดึงแถว ส่งผลนับ เปิดโล) มันบอกว่ายังค้างส่งกี่แถว เก็บใน Script Properties ต่อเครื่อง
   อยู่ข้ามคืน (นับ 2 วันก็ยังเห็น) ไม่ลงชีต ไม่ล็อก · ปิดรอบ / ลบรอบแล้วลบทิ้ง ── */

var SEEN_PRE = 'stv|';
var SEEN_MIN = 3;   // ค่าเดิมไม่เปลี่ยน เขียนซ้ำอย่างมากทุกกี่นาที (โควตาอ่านเขียน Properties ต่อวันจะได้ไม่หมด)

/**
 * บันทึกสถานะเครื่อง: pend = แถวในเครื่องก่อนคำขอนี้ ลบด้วย sent = แถวที่สคริปต์เพิ่งรับในคำขอนี้
 * จำค่าที่เขียนล่าสุดไว้ใน Cache ค่าเหมือนเดิมและเพิ่งเขียนไม่ถึง SEEN_MIN นาที ไม่เขียนซ้ำ
 * มือถือที่เปิดหน้ารุ่นเก่า (ไม่ส่ง pend) ไม่ถูกบันทึก · พังก็ไม่กระทบผลนับ
 */
function seen_(req, sent) {
  try {
    if (req.pend === undefined || req.pend === null || req.pend === '') return;
    var round = code_(req.round, 40), dev = plain_(req.device, 40);
    if (!round || !dev) return;
    var key = SEEN_PRE + round + '|' + dev;
    var cache = CacheService.getScriptCache();
    var prev = {};
    try { prev = JSON.parse(cache.get(key) || '{}') || {}; } catch (e) { prev = {}; }
    var pend = Math.max(0, Math.floor(+req.pend || 0) - (sent || 0));
    var v = {
      device: dev, who: plain_(req.who, 40) || prev.who || '', team: code_(req.team, 20) || prev.team || '',
      pass: +req.pass || prev.pass || 1, pend: pend, old: pend ? Math.max(0, Math.floor(+req.old || 0)) : 0, at: now_(),
    };
    if (prev.at && prev.who === v.who && prev.team === v.team && prev.pass === v.pass && prev.pend === v.pend &&
        v.at - prev.at < SEEN_MIN * 60000) return;
    PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(v));
    cache.put(key, JSON.stringify(v), 21600);
  } catch (e) { /* ไม่กระทบผลนับ */ }
}

/** มือถือทุกเครื่องของรอบนี้ → [{device, who, team, pass, pend, old, at}] · อ่านไม่ได้ส่ง null (หน้าหัวหน้าถือว่าไม่รู้) */
function devices_(round) {
  try {
    var all = PropertiesService.getScriptProperties().getProperties();
    var pre = SEEN_PRE + code_(round, 40) + '|', out = [];
    Object.keys(all).forEach(function (k) {
      if (k.indexOf(pre) !== 0) return;
      try { out.push(JSON.parse(all[k])); } catch (e) { /* ค่าเสีย ข้าม */ }
    });
    return out;
  } catch (e) { return null; }
}

function devicesClear_(round) {
  try {
    var p = PropertiesService.getScriptProperties();
    var pre = SEEN_PRE + code_(round, 40) + '|';
    p.getKeys().forEach(function (k) { if (k.indexOf(pre) === 0) p.deleteProperty(k); });
  } catch (e) { /* เหลือค่าเก่าไว้ก็ไม่เป็นไร */ }
}

function open_(req) {
  var round = code_(req.round, 40), dev = plain_(req.device, 40);
  if (!round || !dev) return { error: 'ไม่ได้บอกรอบหรือเครื่อง' };
  var kind = KINDS.indexOf(req.kind) >= 0 ? req.kind : KINDS[0];
  var who = plain_(req.who, 40);
  var loc = code_(req.loc, 40);
  var cache = CacheService.getScriptCache();
  var now = now_(), ttl = OPEN_MIN * 60;
  var key = loc ? ['op', round, +req.pass || 1, kind, loc].join('|') : '';
  var mine = 'od|' + round + '|' + dev;

  function list(k) { try { return JSON.parse(cache.get(k) || '[]') || []; } catch (e) { return []; } }
  /* คนอื่นที่ยังเปิดอยู่ ตัดเครื่องนี้ออก ตัดที่เกินเวลาออก */
  function fresh(k) { return list(k).filter(function (x) { return x && x.d !== dev && now - x.t < ttl * 1000; }); }

  var prev = cache.get(mine) || '';
  if (prev && prev !== key) cache.put(prev, JSON.stringify(fresh(prev)), ttl);
  if (!key) { cache.remove(mine); return { app: 'stocktake', others: [] }; }
  var others = fresh(key);
  cache.put(key, JSON.stringify(others.concat([{ d: dev, w: who, t: now }]).slice(-6)), ttl);
  cache.put(mine, key, ttl);
  var me = who.toUpperCase();
  return {
    app: 'stocktake',
    others: others.filter(function (x) { return String(x.w).toUpperCase() !== me; })
      .map(function (x) { return { who: x.w, ago: Math.max(0, Math.round((now - x.t) / 60000)) }; }),
  };
}
