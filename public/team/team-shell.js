/**
 * @file team-shell.js — เมนูข้างซ้ายของแอปทีม หน้าตาเดียวกับเมนู WMS (.sysbar ใน wms-theme.css)
 *
 * แอปทีมเป็นแอปแยกจาก WMS จึงไม่ใช้ wms-shell.js / wms-modules.js (เมนูนั้นคือหน้าของ WMS)
 * แต่ใช้ CSS ชุดเดียวกัน: จอคอมเป็นแถบน้ำเงินเข้มกว้าง 240px สูงเต็มจอ
 * จอมือถือ (แคบกว่า 1024px): แถบบนเหลือแค่ชื่อแอป + เมนูล่าง 3 ปุ่ม วันนี้ · เมนู (ปุ่มกลมใหญ่ตรงกลาง) · สมุดกะ
 *   "เมนู" เปิดแผ่นจากล่าง: ชื่อ / รูปของฉัน · ช่องรูปให้เลือกหน้า (ทุกหน้าที่ไม่อยู่ในแถบล่าง) · สีหน้าจอ · ดูหนัง (น้องกล่อง) · ติดตั้งแอป · ออกจากระบบ
 *   ตารางกะอยู่ในแผ่นเมนู ไม่อยู่แถบล่าง — หัวหน้าใช้เป็นหลัก น้องเห็นกะตัวเองในหน้าวันนี้อยู่แล้ว
 * เมนูแบ่งเป็นหมวด (GROUPS) ใช้ชุดเดียวกันทั้งเมนูข้างกับแผ่นเมนู: งานกะ · งานส่งของ · ของใช้และรถ · ทีม · หัวหน้า — หมวดที่คนนั้นไม่มีเมนูเลยไม่ขึ้นหัวข้อ
 * บัญชีโลจิส (role = 'logis'): เห็นแค่ ออเดอร์ กับ วางไฟล์ ตามสิทธิ์ที่หัวหน้าติ๊กให้ (opts.menus) มือถืออยู่ในแถบล่างครบ · ไม่เห็นหน้าอื่นของทีมเลย
 *   ติดตั้งแอป: Chrome / Android ใช้หน้าต่างติดตั้งของเบราว์เซอร์ (beforeinstallprompt) · iPhone บอกวิธีกดแชร์
 * สีหน้าจอ อัตโนมัติ / สว่าง / มืด: มือถืออยู่ในแผ่นเมนู (กดวนทีละแบบ) · จอคอมอยู่ท้ายเมนูข้าง (ปุ่มรูปเล็ก 3 ปุ่ม)
 *   เก็บใน wms:team:theme ของเครื่องนี้ (ไม่มี = อัตโนมัติ ตามที่ตั้งในเครื่อง) · สีอยู่ใน team-dark.css
 *   แต่ละหน้ามีสคริปต์บรรทัดเดียวใน <head> ตั้งคลาส tm-dark ก่อนหน้าขึ้น ตัวนี้คอยสลับตอนกดปุ่ม / เครื่องเปลี่ยนเอง (เช่นตั้งมืดตอนกลางคืน)
 *
 * หน้าในแอปทีมวางโครงแบบเดียวกับหน้า WMS:
 *   <div class="wms-shell"><div data-team-bar></div><div class="wms-main">…</div></div>
 * แล้วเรียก TeamShell.mount({...}) — team-gate.js เรียกให้ในหน้าตารางกะ / สมุดกะ
 * หน้าแรกแอปทีม (team/index.html) เรียกเองเพราะไม่ได้ใช้ team-gate.js
 *
 * window.TeamShell
 *   mount(opts)  วาดเมนูลงทุก [data-team-bar] (เรียกซ้ำได้ เช่นเปลี่ยนแท็บ / รู้ชื่อคนแล้ว)
 *     opts.base     ที่อยู่โฟลเดอร์แอปทีม (…/team/) ลิงก์ทุกตัวคิดจากตรงนี้
 *     opts.q        '?team=demo' ในโหมดซ้อม ไว้ต่อท้ายลิงก์
 *     opts.active   home | roster | shiftlog | remind | store | fuel | pickup | scan | pick | orders | files | daily | skill | kpi | tasks | announce | team | setup · โลจิส: orders | files | pick
 *     opts.name / opts.roleLabel / opts.role   คนที่ล็อกอิน (ว่าง = ยังไม่รู้ ไม่ขึ้นแถวล่าง)
 *     opts.menus    บัญชีโลจิส: สิทธิ์ที่เปิดให้ ['send', 'tag', 'truck', 'tell', 'stat', 'clip', 'pick']
 *     opts.head     หัวหน้า → มีเมนูงานหัวหน้า (เลข = เลยกำหนด + ถึงวันนี้ จาก team-tasks.js ถ้าหน้าโหลดไว้) + ตั้งค่า
 *     opts.demo / opts.offline   ป้ายใต้ชื่อ
 *     opts.requests จำนวนคำขอเข้าทีมที่รออนุมัติ (ตัวเลขบนเมนูทีม)
 *     opts.onSignOut  กดปุ่ม "ออก"
 *     opts.avatar / opts.onAvatar(id)  รูปประจำตัว ('av-01' … 'av-16' · '' = น้องกล่องเดิม) · กดเลือกแล้วเรียก onAvatar (คืน Promise)
 *       มือถือกดรูปในแผ่นเมนู · จอคอมกดรูปหน้าชื่อท้ายเมนูข้าง · ไม่ส่ง onAvatar = เลือกไม่ได้
 *     opts.inPage   หน้าแรกแอปทีม: เมนูวันนี้ / งานหัวหน้า / ทีม เป็นแท็บในหน้า (#home #tasks #team) ไม่โหลดหน้าใหม่
 *   refresh()    วาดใหม่ถ้าเลขงานค้างในสมุดกะ / งานหัวหน้าเปลี่ยน — หน้าตารางกะ / สมุดกะ เรียกหลังเก็บข้อมูลในเครื่อง
 *   hide()       ซ่อนเมนูล่างมือถือ (หน้าแรกแอปทีมเรียกตอนกลับไปหน้าเข้าสู่ระบบ) — mount ครั้งถัดไปเปิดเอง
 *   openCount(raw?)  งานค้างในสมุดกะจากข้อมูลในเครื่อง {n, oldest}
 *   taskCount(raw?)  งานหัวหน้าที่ต้องทำแล้ว {n: เลยกำหนด + วันนี้, late} — ไม่ได้โหลด team-tasks.js = 0
 *   icon(name, cls)  ไอคอนเส้น (lucide) ชุดเดียวกับเมนู ไว้ใช้หัวหน้า
 *   theme() / setTheme('auto'|'light'|'dark') / dark()   สีหน้าจอที่เลือก · เปลี่ยน · ตอนนี้มืดอยู่ไหม
 */
(function (G) {
  'use strict';

  var doc = G.document;
  var ICON = {
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M8 2v4"/><path d="M17 14h-6"/><path d="M13 18H7"/><path d="M7 14h.01"/><path d="M17 18h.01"/>',
    notebook: '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    logout: '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    film: '<rect width="18" height="18" x="3" y="3" rx="3"/><path d="m10 8.5 5 3.5-5 3.5z"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
    check: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    award: '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    fuel: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
    truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 7v10"/><path d="M12 7v10"/><path d="M17 7v10"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    horn: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    clip: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    cart: '<path d="M3 4h2.4l2.2 11h10.6l2-8H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
    up: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    bolt: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    bars: '<path d="M2 21h20"/><path d="M5 21V11"/><path d="M12 21V4"/><path d="M19 21v-7"/>',
    box: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="m7.5 4.27 9 5.15"/>',
  };
  // วันนี้อยู่บนสุดไม่มีหัวข้อ ที่เหลือแบ่งหมวดตามเรื่องที่ทำ
  var GROUPS = [{ name: '', items: [
    { id: 'home', label: 'วันนี้', icon: 'sun', tip: 'ใครเข้ากะ · ใครลา · งานค้าง · ออเดอร์วันนี้' },
  ] }, { name: 'งานกะ', items: [
    { id: 'roster', label: 'ตารางกะ', icon: 'calendar', page: 'roster/', tip: 'กะ · คาบ · วันลา · OS เสริม · KPI' },
    { id: 'shiftlog', label: 'สมุดกะ', icon: 'notebook', page: 'shiftlog/', tip: 'งานค้าง · ส่งต่อกะ · งานเสร็จ · OT' },
    { id: 'remind', label: 'เตือนปิดกะ', icon: 'bell', page: 'remind/', tip: 'มือถือเด้งเตือนเมื่อใกล้เลิกกะแต่ยังไม่มีใครปิดกะ' },
  ] }, { name: 'งานส่งของ', items: [
    { id: 'dash', label: 'ภาพรวม', icon: 'gauge', page: 'dash/', tip: 'ลานแพ็กสด · จะทันรถไหม · ติดอยู่กี่ออเดอร์ · จอผนัง' },
    { id: 'orders', label: 'ออเดอร์', icon: 'clip', page: 'orders/', tip: 'ทุกขนส่งหน้าเดียว · พิมพ์ใบ · เลื่อน / ยกเลิก · หาออเดอร์' },
    { id: 'files', label: 'วางไฟล์', icon: 'up', page: 'files/', noView: true, tip: 'KEX · Best · Business Idea · รถบริษัท และ PDF ใบปะหน้า วางรวมกันได้ทุกไฟล์' },
    { id: 'pick', label: 'หยิบของ', icon: 'cart', page: 'pick/', noView: true, tip: 'เลือกขนส่ง ออกใบหยิบ · ยิงใบหยิบ ใบปะหน้าออกเอง' },
    { id: 'scan', label: 'ยิงตรวจสินค้า', icon: 'scan', page: 'scan/', noView: true, tip: 'ยิงใบปะหน้า + ของก่อนปิดกล่อง · แยกช่อง · วิดีโอโต๊ะแพ็ก' },
    { id: 'daily', label: 'สรุปรายวัน', icon: 'mail', page: 'daily/', tip: 'วางไฟล์ ERP แอปนับออเดอร์ให้ · ส่งอีเมลสรุปของวัน' },
    { id: 'pickup', label: 'ส่งมอบด่วน', icon: 'bolt', page: 'pickup/', tip: 'ไรเดอร์แอป / ลูกค้ามารับ · รูป 3 ใบ · ผู้รับเซ็น' },
    { id: 'items', label: 'สินค้า', icon: 'tag', page: 'items/', noStaff: true, noView: true, tip: 'รายชื่อสินค้าจาก ERP · กันรหัสผิดในไฟล์งาน' },
  ] }, { name: 'ของใช้และรถ', items: [
    { id: 'store', label: 'คลังของใช้', icon: 'box', page: 'store/', tip: 'วัสดุสิ้นเปลือง · อุปกรณ์ · เบิก / รับ · สั่งซื้อ' },
    { id: 'fuel', label: 'เติมน้ำมัน', icon: 'fuel', page: 'fuel/', fuel: true, tip: 'น้องกดถึงปั๊ม / กลับคลัง · ตรวจ · เทียบสลิป · เอกสารส่ง HR' },
  ] }, { name: 'ทีม', items: [
    { id: 'skill', label: 'พาสปอร์ตทักษะ', icon: 'award', page: 'skill/', tip: 'ใครทำงานไหนเป็น · แสตมป์ · แต้มแลกของ' },
    { id: 'announce', label: 'ประกาศทีม', icon: 'horn', page: 'announce/', head: true, tip: 'เขียนประกาศ · ใครอ่านแล้ว · เตือนซ้ำ' },
    { id: 'team', label: 'สมาชิกทีม', icon: 'users', hash: '#team', noStaff: true, tip: 'อนุมัติคนเข้าทีม · สิทธิ์' },
  ] }, { name: 'หัวหน้า', items: [
    { id: 'stats', label: 'สถิติยอดส่ง', icon: 'bars', page: 'stats/', noStaff: true, tip: 'ยอดส่งทุกเดือนทุกปี · โปรไหนหนักแค่ไหน · โปรที่กำลังมา' },
    { id: 'kpi', label: 'KPI ทีม', icon: 'target', page: 'kpi/', noStaff: true, tip: 'คนพอกับงานไหม · วางตรงวันไหม · ใบส่งเจ้านาย' },
    { id: 'tasks', label: 'งานหัวหน้า', icon: 'check', hash: '#tasks', head: true, tip: 'งานประจำที่มีกำหนด · อันไหนยังไม่ได้ทำ' },
    { id: 'setup', label: 'ตั้งค่า', icon: 'settings', page: 'setup/', head: true, tip: 'ตั้งค่าของทุกหน้า อยู่ที่นี่ที่เดียว' },
  ] }];
  // บัญชีโลจิส — for = สิทธิ์ที่หัวหน้าติ๊กให้ (team-db.js LOGIS) มีข้อใดข้อหนึ่งก็เห็นเมนูนี้ · ใช้หน้าเดียวกับทีมคลัง
  var LOGIS = [{ name: 'งานส่งของ', items: [
    { id: 'orders', label: 'ออเดอร์', icon: 'clip', page: 'orders/', 'for': ['stat', 'send', 'tag', 'truck', 'tell', 'clip'], tip: 'ใบไหนแพ็กแล้ว · เลื่อน / ยกเลิก · พิมพ์ใบ' },
    { id: 'files', label: 'วางไฟล์', icon: 'up', page: 'files/', 'for': ['send', 'tag'], tip: 'วางไฟล์ให้คลัง ข้อมูลขาดตรงไหนบอกทันที' },
    { id: 'pick', label: 'หยิบของ', icon: 'cart', page: 'pick/', 'for': ['pick'], tip: 'เลือกขนส่ง แล้วออกใบหยิบให้คลัง' },
  ] }];
  var ITEMS = GROUPS.reduce(function (a, g) { return a.concat(g.items); }, []);
  // รูปในช่องของแผ่นเมนู (มือถือ) — ชุดเดียวกับหัวหน้าของแต่ละหน้า · โหลดไม่ได้ = ไอคอนเส้นของเมนูนั้น
  var PICS = { roster: 'ic-roster', pickup: 'ic-pickup', scan: 'eq-scanner', pick: 'sk-pick', dash: 'ew-load', orders: 'ew-label', files: 'rs-box', daily: 'tab-report', items: 'pk-boxes', remind: 'btn-bell', store: 'ic-store', fuel: 'ic-fuel', skill: 'tab-medal', stats: 'tab-chart', kpi: 'tab-target', tasks: 'tab-list', announce: 'tab-megaphone', team: 'ic-team', setup: 'ic-setup' };
  var DATA_KEY = 'wms:team:roster';
  var FUEL_KEY = 'wms:team:fuel:me';      // หน้าเติมน้ำมัน / หน้าวันนี้จำไว้: {listed: อยู่ในรายชื่อคนเติม, boss: คนตรวจ, wait: รายการรอตรวจ}
  var SETUP_KEY = 'wms:team:setup:n';     // หน้าตั้งค่าจำไว้: กี่เรื่องที่ต้องดู (โหมดซ้อม wms:team:demo:setup:n)
  var STORE_KEY = 'wms:team:store:sum';   // หน้าคลังของใช้จำไว้ทุกครั้งที่โหลด: {n: ของหมด + ใกล้หมด + อุปกรณ์เลยกำหนดคืน, late}

  /* ── สีหน้าจอ ── */
  var THEME_KEY = 'wms:team:theme';
  var THEMES = [
    { id: 'auto', label: 'อัตโนมัติ', icon: 'contrast', tip: 'ตามที่ตั้งในเครื่อง (มือถือตั้งมืดตอนกลางคืน แอปก็มืดตาม)' },
    { id: 'light', label: 'สว่าง', icon: 'sun', tip: 'สว่างตลอด' },
    { id: 'dark', label: 'มืด', icon: 'moon', tip: 'มืดตลอด — สบายตากะดึก' },
  ];
  var darkMQ = null;
  try { darkMQ = G.matchMedia('(prefers-color-scheme: dark)'); } catch (e) {}
  function theme() {
    try { var t = G.localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'light' ? t : 'auto'; } catch (e) { return 'auto'; }
  }
  function dark(t) { t = t || theme(); return t === 'dark' || (t === 'auto' && !!(darkMQ && darkMQ.matches)); }
  /** ใส่ / เอาคลาส tm-dark ตามที่เลือก แล้วเปลี่ยนปุ่มที่โชว์อยู่ให้ตรงกัน (เมนูข้าง + แผ่นเมนู) */
  function applyTheme() {
    var t = theme(), root = doc.documentElement;
    if (root && root.classList) root.classList.toggle('tm-dark', dark(t));
    [].forEach.call(doc.querySelectorAll('[data-tsh-theme]'), function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-tsh-theme') === t)); });
    var b = sheetEl && sheetEl.querySelector('[data-tsh="theme"]');
    if (b) { b.innerHTML = themeCell(); b.setAttribute('aria-label', themeSay()); }
  }
  function setTheme(t) {
    try { if (t === 'dark' || t === 'light') G.localStorage.setItem(THEME_KEY, t); else G.localStorage.removeItem(THEME_KEY); } catch (e) {}
    applyTheme();
  }
  /** ปุ่ม 3 ทางในเมนูข้างแคบ — รูปอย่างเดียว ชื่ออยู่ใน title */
  function themeSeg() {
    var t = theme();
    return '<div class="tsh-seg" role="radiogroup" aria-label="สีหน้าจอ">' + THEMES.map(function (m) {
      return '<button type="button" role="radio" aria-checked="' + (m.id === t) + '" data-tsh-theme="' + m.id + '" title="' + esc(m.label + ' — ' + m.tip) + '" aria-label="' + esc(m.label) + '">' + icon(m.icon, '') + '</button>';
    }).join('') + '</div>';
  }
  /** แผ่นเมนู (มือถือ): ปุ่มเดียว กดแล้ววน อัตโนมัติ → สว่าง → มืด */
  function themeNow() { var t = theme(); return THEMES.filter(function (m) { return m.id === t; })[0]; }
  function themeCell() { var m = themeNow(); return icon(m.icon, '') + '<span>สีหน้าจอ</span><small>' + esc(m.label) + '</small>'; }
  function themeSay() { return 'สีหน้าจอ ' + themeNow().label + ' — กดเพื่อเปลี่ยน'; }
  function themeNext() { setTheme(THEMES[(THEMES.indexOf(themeNow()) + 1) % THEMES.length].id); }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(name, cls) {
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || '') + '</svg>';
  }
  function pd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  /** ลิงก์ของเมนู — หน้าแรกแอปทีม: วันนี้ / ทีม เป็นแท็บในหน้า สลับด้วย # ไม่โหลดหน้าใหม่ */
  function hrefOf(o, it) {
    var base = o.base || './', q = o.q || '';
    return it.page ? base + it.page + q + (it.hash || '') : o.inPage ? '#' + it.id : base + q + (it.hash || '');
  }

  /** หนังน้องกล่อง (team-film.js) เปิดที่หน้าแรกของแอป — โลจิสไม่มีหน้าแรก จึงไม่มีปุ่มนี้ */
  function filmHref(o) { return o.inPage ? '#film' : (o.base || './') + (o.q || '') + '#film'; }

  /** งานค้างในสมุดกะ — นับจากข้อมูลในเครื่อง (หน้าตารางกะ / สมุดกะเก็บไว้ทุกครั้งที่ซิงก์) */
  function openCount(raw) {
    var n = 0, oldest = '';
    try {
      var d = JSON.parse(raw !== undefined ? raw : G.localStorage.getItem(DATA_KEY) || 'null');
      var log = (d && d.shiftLog) || {};
      for (var id in log) {
        var e = log[id];
        if (!e || typeof e !== 'object' || !e.open || e.kind === 'ack') continue;
        n++;
        if (e.date && (!oldest || e.date < oldest)) oldest = String(e.date);
      }
    } catch (x) {}
    return { n: n, oldest: oldest };
  }
  /** งานหัวหน้าที่ต้องทำแล้ว (เลยกำหนด + ถึงวันนี้) — คิดด้วย team-tasks.js จากข้อมูลในเครื่อง · หน้าไม่ได้โหลด = 0 */
  var tcMemo = { raw: null, day: '', v: null };
  function taskCount(raw) {
    if (!G.TeamTasks) return { n: 0, late: 0 };
    try {
      var r = raw !== undefined ? raw : G.localStorage.getItem(DATA_KEY), now = new Date(), day = now.toDateString();
      // วาดเมนูครั้งหนึ่งเรียกหลายที่ (เมนูข้าง · เมนูล่าง · แผ่นเมนู) — ข้อมูลกับวันเดิม ใช้ผลเดิม
      if (tcMemo.v && tcMemo.raw === r && tcMemo.day === day) return tcMemo.v;
      var d = JSON.parse(r || 'null'), v = { n: 0, late: 0 };
      if (d && typeof d === 'object') { var p = G.TeamTasks.pending(d, now); v = { n: p.late + p.today, late: p.late }; }
      tcMemo = { raw: r, day: day, v: v };
      return v;
    } catch (x) { return { n: 0, late: 0 }; }
  }
  /** ของหมด / ใกล้หมด / อุปกรณ์เลยกำหนดคืน — จากที่หน้าคลังของใช้จำไว้ในเครื่อง */
  function storeCount() {
    try { var s = JSON.parse(G.localStorage.getItem(STORE_KEY) || 'null'); return s && s.n > 0 ? { n: +s.n, late: +s.late || 0 } : { n: 0, late: 0 }; } catch (e) { return { n: 0, late: 0 }; }
  }
  /** ตั้งค่าที่ต้องดู — จากที่หน้าตั้งค่าจำไว้ในเครื่อง (ไม่รวมในเลขปุ่มเมนู: ไม่ใช่งานด่วนของวันนี้) */
  function setupCount(o) {
    try { return +G.localStorage.getItem(o && o.demo ? SETUP_KEY.replace('team:', 'team:demo:') : SETUP_KEY) || 0; } catch (e) { return 0; }
  }
  /** เติมน้ำมัน: คนนี้อยู่ในรายชื่อไหม · รอตรวจกี่รายการ (คนตรวจ) — จากที่หน้าเติมน้ำมัน / หน้าวันนี้จำไว้ในเครื่อง */
  function fuelMe() {
    try { var f = JSON.parse(G.localStorage.getItem(FUEL_KEY) || 'null'); return f && typeof f === 'object' ? { listed: !!f.listed, boss: !!f.boss, wait: f.boss ? +f.wait || 0 : 0 } : { listed: false, boss: false, wait: 0 }; }
    catch (e) { return { listed: false, boss: false, wait: 0 }; }
  }
  function ageDays(oldest, now) {
    if (!oldest) return 0;
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((t - pd(oldest)) / 86400000));
  }

  function badge(n, cls, tip) {
    return n ? '<b class="sysmod-badge' + (cls ? ' ' + cls : '') + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + (n > 99 ? '99+' : n) + '</b>' : '';
  }

  /** เมนูนี้คนนี้เห็นไหม — ประกาศทีม / งานหัวหน้า / ตั้งค่า เฉพาะหัวหน้า · พนักงานไม่เห็นคลังของใช้กับสมาชิกทีม · เติมน้ำมัน พนักงานเห็นเฉพาะคนในรายชื่อ */
  function shown(it, o) {
    if (o.role === 'logis') return it['for'].some(function (m) { return (o.menus || []).indexOf(m) >= 0; });
    return (!it.head || o.head) && !(it.noStaff && o.role === 'staff') && !(it.noView && o.role === 'viewer') && !(it.fuel && o.role === 'staff' && !fuelMe().listed);
  }
  /** หมวดที่คนนี้เห็น พร้อมเมนูในหมวด — หมวดว่างตัดทิ้ง */
  function groupsOf(o) {
    return (o.role === 'logis' ? LOGIS : GROUPS).map(function (g) { return { name: g.name, items: g.items.filter(function (it) { return shown(it, o); }) }; })
      .filter(function (g) { return g.items.length; });
  }
  function html(o) {
    var base = o.base || './', q = o.q || '', logo = o.logo || new URL('../wms-logo.png', base).href;
    var oc = openCount(), age = ageDays(oc.oldest, new Date()), tc = o.head ? taskCount() : { n: 0, late: 0 };
    drawn = sig(o);
    var row = function (it) {
      // หน้าแรกแอปทีม: วันนี้ / ทีม เป็นแท็บในหน้า สลับด้วย # ไม่โหลดหน้าใหม่
      var href = hrefOf(o, it);
      var b = it.id === 'team' ? badge(o.head ? o.requests : 0, '', 'รออนุมัติเข้าทีม') :
        it.id === 'tasks' ? badge(tc.n, tc.late ? 'old' : '', 'งานหัวหน้า' + (tc.late ? ' เลยกำหนด ' + tc.late : '') + (tc.n - tc.late ? ' · ถึงวันนี้ ' + (tc.n - tc.late) : '')) :
        it.id === 'shiftlog' ? badge(oc.n, age >= 2 ? 'old' : '', 'งานค้างในสมุดกะ ' + oc.n + ' รายการ' + (age ? ' · เก่าสุดค้างมา ' + age + ' วัน' : '')) :
        it.id === 'setup' ? badge(o.head ? setupCount(o) : 0, '', 'ตั้งค่าที่ต้องดู') :
        it.id === 'store' ? (function (sc) { return badge(sc.n, sc.late ? 'old' : '', 'ของหมด / ใกล้หมด' + (sc.late ? ' · อุปกรณ์เลยกำหนดคืน ' + sc.late : '')); })(storeCount()) :
        it.id === 'fuel' ? badge(fuelMe().wait, '', 'เติมน้ำมัน รอตรวจ') : '';
      var on = it.id === o.active;
      var attrs = on ? 'class="sysmod active" aria-current="page"' : 'class="sysmod" href="' + esc(href) + '"';
      return '<a ' + attrs + ' data-mod="' + it.id + '" title="' + esc(it.tip) + '">' + icon(it.icon, 'sysmod-ic') + '<span>' + esc(it.label) + '</span>' + b + '</a>';
    };
    var rows = groupsOf(o).map(function (g) { return (g.name ? '<div class="tsh-h">' + g.name + '</div>' : '') + g.items.map(row).join(''); }).join('');
    var chips = (o.demo ? '<span class="tsh-chip" title="ข้อมูลอยู่ในเครื่องนี้เท่านั้น">ซ้อม</span>' : '') +
      (o.offline ? '<span class="tsh-chip off" title="ใช้สิทธิ์ที่จำไว้ในเครื่องนี้ แก้แล้วเก็บในเครื่อง ต่อเน็ตได้แล้วส่งขึ้นเอง">ออฟไลน์</span>' : '') +
      (o.role === 'viewer' ? '<span class="tsh-chip ro">ดูอย่างเดียว</span>' : '');
    var who = o.name ? (o.name + (o.roleLabel ? ' · ' + o.roleLabel : '')) : '';
    return '<div class="sysbar-brand" title="Outbound Team — แอปของทีม Outbound">' +
        '<img class="sysbar-logo" src="' + esc(logo) + '" alt="" width="26" height="26">' +
        '<div class="sysbar-title">Outbound <span class="sysbar-by">Team</span></div></div>' +
      '<nav class="sysbar-mods">' + rows + '</nav>' +
      '<div class="tsh-theme"><span>สีหน้าจอ</span>' + themeSeg() + (o.role === 'logis' ? '' : '<a class="tsh-film" href="' + esc(filmHref(o)) + '" title="ดูหนังน้องกล่อง 41 วินาที" aria-label="ดูหนังน้องกล่อง">' + icon('film', '') + '</a>') + '</div>' +
      (who || chips ? '<div class="sysbar-user">' + (who && o.onAvatar ? '<button type="button" class="tsh-av-b" data-tsh="avatar" title="เลือกรูปของฉัน" aria-label="เลือกรูปของฉัน">' +
        '<img src="' + esc(avSrc(o) || base + 'art/mascot-hello.webp') + '" alt="" width="28" height="28" onerror="this.parentNode.remove()"></button>' : '') + '<span class="sysbar-user-name" title="' + esc(who) + '">' + esc(who) + '</span>' + chips +
        (o.onSignOut ? '<button type="button" class="sysbar-signout" data-tsh="out">ออก</button>' : '') + '</div>' : '');
  }

  /* ── รูปประจำตัว 16 แบบ (art/av-01 … av-16.webp) — เลือกเอง จำไว้กับบัญชี เห็นเฉพาะเจ้าตัว ── */
  var AVATARS = ['หมวกนิรภัย', 'หูฟังมีไมค์', 'แว่นกลม', 'หมวกแก๊ป', 'โบว์แดง', 'หมวกไหมพรม', 'เสื้อสะท้อนแสง', 'ผ้าพันคอ',
    'ดอกชบา', 'เครื่องสแกน', 'แผ่นเช็ค', 'กาแฟ', 'แว่นดาว', 'หูฟังม่วง', 'กัปตัน', 'ผ้าคาดหัว']
    .map(function (n, i) { return { id: 'av-' + (i < 9 ? '0' : '') + (i + 1), name: n }; });
  function avOk(id) { return AVATARS.some(function (a) { return a.id === id; }); }
  /** ที่อยู่รูปของคนนี้ — ยังไม่เลือก = '' */
  function avSrc(o) { return avOk(o.avatar) ? (o.base || './') + 'art/' + o.avatar + '.webp' : ''; }
  var avEl = null;
  function avHtml(o) {
    var base = o.base || './', cur = avOk(o.avatar) ? o.avatar : '';
    function cell(id, name, src) {
      return '<button type="button" class="tsh-av-c" role="radio" aria-checked="' + (cur === id) + '" data-av="' + id + '" title="' + esc(name) + '" aria-label="' + esc(name) + '">' +
        '<img src="' + esc(src) + '" alt="" width="64" height="64" decoding="async"></button>';
    }
    return '<div class="tsh-av-h"><b id="tsh-av-t">เลือกรูปของฉัน</b><button type="button" class="tsh-av-x" data-av-x aria-label="ปิด">✕</button></div>' +
      '<p class="tsh-av-s">น้องกล่องในหน้าวันนี้จะเปลี่ยนตามรูปที่เลือก</p>' +
      '<div class="tsh-av-g" role="radiogroup" aria-labelledby="tsh-av-t">' + AVATARS.map(function (a) { return cell(a.id, a.name, base + 'art/' + a.id + '.webp'); }).join('') + '</div>' +
      '<button type="button" class="tsh-av-0" data-av="">' + (cur ? 'กลับเป็นน้องกล่องเดิม' : 'ใช้น้องกล่องเดิม') + '</button>' +
      '<p class="tsh-av-m" role="status"></p>';
  }
  function avOpen() {
    var o = last;
    if (!o || !o.onAvatar || !doc.body) return;
    if (!avEl) {
      avEl = doc.createElement('dialog');
      avEl.className = 'tsh-av no-print';
      avEl.setAttribute('aria-labelledby', 'tsh-av-t');
      doc.body.appendChild(avEl);
      avEl.addEventListener('click', function (e) {
        if (e.target === avEl || e.target.closest('[data-av-x]')) return avEl.close();
        var b = e.target.closest('[data-av]');
        if (b) avPick(b.getAttribute('data-av'));
      });
    }
    avEl.innerHTML = avHtml(o);
    if (avEl.showModal) avEl.showModal(); else avEl.setAttribute('open', '');
  }
  /** กดเลือก — ขึ้นรูปใหม่ทันที · บันทึกไม่ผ่านกลับเป็นรูปเดิม แล้วบอกในหน้าต่าง */
  function avPick(id) {
    var o = last, old = o && o.avatar;
    if (!o || !o.onAvatar || avEl.getAttribute('aria-busy') === 'true') return;
    if ((avOk(old) ? old : '') === id) return avEl.close();
    avEl.setAttribute('aria-busy', 'true');
    [].forEach.call(avEl.querySelectorAll('.tsh-av-c'), function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-av') === id)); });
    return Promise.resolve().then(function () { return o.onAvatar(id); }).then(function () {
      last.avatar = id; mount(); avEl.close();
    }, function (e) {
      avEl.innerHTML = avHtml(last);
      avEl.querySelector('.tsh-av-m').textContent = '⚠ ' + ((e && e.message) || 'บันทึกไม่ได้ ลองใหม่');
    }).then(function () { avEl.removeAttribute('aria-busy'); });
  }

  /* ── มือถือ: เมนูล่าง 3 ปุ่ม + แผ่นเมนู (จอคอมซ่อนทั้งคู่ ใช้เมนูข้างเหมือนเดิม) ── */
  function item(id) { return ITEMS.filter(function (it) { return it.id === id; })[0]; }
  var TABS = [item('home'), item('shiftlog')];
  /** ปุ่มในแถบล่าง — ทีม: วันนี้ + สมุดกะ (เมนูอยู่กลาง) · โลจิส: เมนูของเขาทั้งหมด (เมนูอยู่ท้าย) */
  function tabsOf(o) { return o.role === 'logis' ? LOGIS[0].items.filter(function (it) { return shown(it, o); }) : TABS; }
  var HOW_IOS = 'ใน Safari กดปุ่มแชร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น) → เลื่อนหา "เพิ่มไปยังหน้าจอโฮม" → กด "เพิ่ม"';
  var HOW_OTHER = 'กดเมนู ⋮ ของเบราว์เซอร์ (มุมขวาบน) → เลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"';
  var tabsEl = null, sheetEl = null, sheetOpen = false, installEvt = null;

  /** เปิดจากไอคอนบนหน้าจอแล้ว (ติดตั้งแล้ว) — ไม่ต้องชวนติดตั้งอีก */
  function standalone() {
    try { return G.matchMedia('(display-mode: standalone)').matches || G.navigator.standalone === true; } catch (e) { return false; }
  }
  function canInstall() { return !!installEvt && !standalone(); }
  function isIOS() { var n = G.navigator || {}; return /iPhone|iPad|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1); }

  function tbadge(n, old) { return n ? '<b class="tsh-badge' + (old ? ' old' : '') + '">' + (n > 99 ? '99+' : n) + '</b>' : ''; }
  /** เลขเตือนของแต่ละช่องในแผ่นเมนู {n, late} — late > 0 = เลขแดง */
  function countOf(it, o) {
    return it.id === 'team' ? { n: o.head ? o.requests || 0 : 0, late: 0 } : it.id === 'tasks' ? (o.head ? taskCount() : { n: 0, late: 0 }) :
      it.id === 'store' ? storeCount() : it.id === 'setup' ? { n: o.head ? setupCount(o) : 0, late: 0 } : it.id === 'fuel' ? { n: fuelMe().wait, late: 0 } : { n: 0, late: 0 };
  }
  /** เลขรวมบนปุ่มเมนู — ของใกล้หมดนับเฉพาะหัวหน้า (คนอื่นสั่งซื้อไม่ได้ เลขจะค้างอยู่ตลอด) · งานค้างมีเลขที่ปุ่มสมุดกะแล้ว */
  function menuCount(o) {
    if (o.role === 'logis') return { n: 0, late: 0 };
    return ITEMS.reduce(function (a, it) {
      if (!shown(it, o) || it.id === 'setup' || (it.id === 'store' && !o.head)) return a;
      var c = countOf(it, o);
      return { n: a.n + c.n, late: a.late + c.late };
    }, { n: 0, late: 0 });
  }
  function tabHtml(o, it) {
    var on = it.id === o.active, oc = it.id === 'shiftlog' ? openCount() : { n: 0, oldest: '' };
    return '<a class="tsh-tab' + (on ? ' on' : '') + '"' + (on ? ' aria-current="page"' : '') + ' href="' + esc(hrefOf(o, it)) + '" data-tab="' + it.id + '">' +
      '<i class="tsh-pill">' + icon(it.icon, '') + '</i><span>' + esc(it.short || it.label) + '</span>' + tbadge(oc.n, ageDays(oc.oldest, new Date()) >= 2) + '</a>';
  }
  function tabsHtml(o) {
    if (o.role === 'logis') return tabsOf(o).map(function (it) { return tabHtml(o, it); }).join('') +
      '<button type="button" class="tsh-tab" data-tsh="menu" aria-haspopup="dialog" aria-expanded="' + sheetOpen + '"><i class="tsh-pill">' + icon('grid', '') + '</i><span>เมนู</span></button>';
    var mc = menuCount(o), on = !!o.active && !TABS.some(function (it) { return it.id === o.active; });
    return tabHtml(o, TABS[0]) +
      '<button type="button" class="tsh-tab tsh-mid' + (on ? ' on' : '') + '" data-tsh="menu" aria-haspopup="dialog" aria-expanded="' + sheetOpen + '">' +
      '<i class="tsh-disc">' + icon('grid', 'tsh-g') + icon('x', 'tsh-x') + '</i><span>เมนู</span>' +
      (mc.n ? tbadge(mc.n, !!mc.late) : canInstall() ? '<i class="tsh-dot" title="ติดตั้งเป็นแอปบนมือถือได้"></i>' : '') + '</button>' +
      tabHtml(o, TABS[1]);
  }
  function tileHtml(o, it) {
    var c = countOf(it, o);
    return '<a class="tsh-tile" href="' + esc(hrefOf(o, it)) + '" data-tsh="go"' + (it.id === o.active ? ' aria-current="page"' : '') + '>' +
      '<i class="tsh-ic"><img src="' + esc((o.base || './') + 'art/' + PICS[it.id] + '.webp') + '" alt="" width="44" height="44" loading="lazy" decoding="async" onerror="this.remove()">' + icon(it.icon, '') + '</i>' +
      '<span>' + esc(it.label) + '</span>' + tbadge(c.n, !!c.late) + '</a>';
  }
  function gridHtml(o, title, list) {
    return '<div class="tsh-gh">' + title + '</div><div class="tsh-grid">' + list.map(function (it) { return tileHtml(o, it); }).join('') + '</div>';
  }
  function sheetHtml(o) {
    var base = o.base || './';
    var chips = (o.demo ? '<span class="tsh-chip">โหมดซ้อม</span>' : '') + (o.offline ? '<span class="tsh-chip off">ออฟไลน์</span>' : '') +
      (o.role === 'viewer' ? '<span class="tsh-chip ro">ดูอย่างเดียว</span>' : '');
    // หมวดเดียวกับเมนูข้าง — ทีม: ไม่ซ้ำกับปุ่มในแถบล่าง (วันนี้ / สมุดกะ)
    var pages = groupsOf(o).map(function (g) {
      var l = o.role === 'logis' ? g.items : g.items.filter(function (it) { return TABS.indexOf(it) < 0; });
      return l.length ? gridHtml(o, g.name, l) : '';
    }).join('');
    var inst = !standalone();
    return '<div class="tsh-sheet-bg" data-tsh="close"></div>' +
      '<div class="tsh-sheet-card"><div class="tsh-grab" aria-hidden="true"></div>' +
      '<div class="tsh-me">' + (o.onAvatar ? '<button type="button" class="tsh-me-av" data-tsh="avatar" aria-label="เลือกรูปของฉัน">' : '') +
      '<img src="' + esc(avSrc(o) || base + 'art/mascot-hello.webp') + '" alt="" width="48" height="48" onerror="this.remove()">' + (o.onAvatar ? '<span>เปลี่ยนรูป</span></button>' : '') +
      '<div><b>' + esc(o.name || 'บัญชีนี้') + '</b><small>' + esc(o.roleLabel || '') + '</small>' + (chips ? '<span class="tsh-chips">' + chips + '</span>' : '') + '</div>' +
      '<button type="button" class="tsh-close" data-tsh="close" aria-label="ปิดเมนู">' + icon('x', '') + '</button></div>' +
      pages +
      '<div class="tsh-acts">' +
      '<button type="button" class="tsh-act" data-tsh="theme" aria-label="' + esc(themeSay()) + '">' + themeCell() + '</button>' +
      (o.role === 'logis' ? '' : '<a class="tsh-act" href="' + esc(filmHref(o)) + '" data-tsh="go">' + icon('film', '') + '<span>ดูหนัง</span></a>') +
      (inst ? '<button type="button" class="tsh-act" data-tsh="install">' + icon('phone', '') + '<span>ติดตั้งแอป</span>' + (canInstall() ? '<small class="tsh-ok">กดได้เลย</small>' : '') + '</button>' : '') +
      (o.onSignOut ? '<button type="button" class="tsh-act out" data-tsh="out">' + icon('logout', '') + '<span>ออกจากระบบ</span></button>' : '') + '</div>' +
      (inst ? '<p class="tsh-how" data-tsh-how role="status" hidden></p>' : '') + '</div>';
  }

  function drawTabs() {
    var o = last;
    if (!o || !doc.body) return;
    if (!tabsEl) {
      tabsEl = doc.createElement('nav');
      tabsEl.className = 'tsh-tabs no-print';
      tabsEl.setAttribute('aria-label', 'เมนูหลัก');
      sheetEl = doc.createElement('div');
      sheetEl.className = 'tsh-sheet no-print';
      sheetEl.hidden = true;
      sheetEl.setAttribute('role', 'dialog'); sheetEl.setAttribute('aria-modal', 'true'); sheetEl.setAttribute('aria-label', 'เมนู');
      doc.body.appendChild(tabsEl); doc.body.appendChild(sheetEl);
      tabsEl.addEventListener('click', function (e) { if (e.target.closest('[data-tsh="menu"]')) sheet(!sheetOpen); });
      sheetEl.addEventListener('click', onSheet);
    }
    doc.documentElement.classList.add('tsh-on');
    tabsEl.innerHTML = tabsHtml(o);
    tabsEl.style.gridTemplateColumns = o.role === 'logis' ? 'repeat(' + (tabsOf(o).length + 1) + ',1fr)' : '';
    sheetEl.innerHTML = sheetHtml(o);
  }
  /** เปิด / ปิดแผ่นเมนู — แถบล่างอยู่เหนือแผ่น กดปุ่มเมนูซ้ำ = ปิด · เปิดแล้วโฟกัสช่องแรก ปิดแล้วโฟกัสกลับปุ่มเมนู */
  function sheet(open) {
    if (!sheetEl) return;
    var was = sheetOpen;
    sheetOpen = !!open;
    sheetEl.hidden = !sheetOpen;
    tabsEl.classList.toggle('open', sheetOpen);
    var btn = tabsEl.querySelector('[data-tsh="menu"]');
    if (btn) btn.setAttribute('aria-expanded', String(sheetOpen));
    if (sheetOpen) { var f = sheetEl.querySelector('.tsh-tile'); if (f) f.focus({ preventScroll: true }); }
    else if (was && btn && doc.activeElement && sheetEl.contains(doc.activeElement)) btn.focus();
  }
  function onSheet(e) {
    var t = e.target.closest('[data-tsh]');
    if (!t) return;
    var k = t.getAttribute('data-tsh');
    if (k === 'close' || k === 'go') return sheet(false);   // go = ลิงก์ ปล่อยให้ไปหน้านั้น / สลับแท็บด้วย #
    if (k === 'out') { sheet(false); if (last && last.onSignOut) last.onSignOut(); return; }
    if (k === 'avatar') { sheet(false); avOpen(); return; }
    if (k === 'theme') return themeNext();
    if (k === 'install') install();
  }
  /** ติดตั้งแอป: มีหน้าต่างติดตั้งของเบราว์เซอร์ก็เปิดเลย · ไม่มี (iPhone / เบราว์เซอร์อื่น) บอกวิธีกดเอง */
  function install() {
    if (installEvt) {
      var ev = installEvt;
      installEvt = null;
      ev.prompt();
      Promise.resolve(ev.userChoice).then(drawTabs, drawTabs);
      return;
    }
    var how = sheetEl.querySelector('[data-tsh-how]');
    if (how) { how.textContent = isIOS() ? HOW_IOS : HOW_OTHER; how.hidden = false; if (how.scrollIntoView) how.scrollIntoView({ block: 'nearest' }); }
  }
  function hide() { doc.documentElement.classList.remove('tsh-on'); sheet(false); }

  // Chrome / Edge / Android: เก็บหน้าต่างติดตั้งไว้ให้ปุ่มในแผ่นเมนู (ไม่ให้แถบเด้งเองกลางงาน) · ติดตั้งแล้วจุดเขียวหาย
  G.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (last) drawTabs(); });
  G.addEventListener('appinstalled', function () { installEvt = null; if (last) drawTabs(); });
  doc.addEventListener('keydown', function (e) { if (sheetOpen && e.key === 'Escape') sheet(false); });
  // ปุ่มสีหน้าจอในเมนูข้าง · เครื่องสลับมืด/สว่างเอง (ตอนเลือกอัตโนมัติ) · อีกแท็บเปลี่ยน → ตามทันทุกแท็บ
  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tsh-theme]');
    if (b) setTheme(b.getAttribute('data-tsh-theme'));
  });
  if (darkMQ) { if (darkMQ.addEventListener) darkMQ.addEventListener('change', applyTheme); else if (darkMQ.addListener) darkMQ.addListener(applyTheme); }
  G.addEventListener('storage', function (e) { if (e.key === THEME_KEY) applyTheme(); });
  applyTheme();

  var css = doc.createElement('style');
  css.textContent =
    // ที่ว่างของเมนูก่อนวาด — ขนาดเดียวกับ [data-wms-shell] เนื้อหาจะได้ไม่กระตุกตอนเมนูขึ้น
    // วาดแล้ว (.sysbar) ใช้ขนาดของเมนูเอง — มือถือเมนูสูงกว่า 52px (ชื่อ + แถบเมนูสองแถว) ถ้าล็อกไว้จะทับเนื้อหา
    '[data-team-bar]{view-transition-name:wms-menu}' +
    '[data-team-bar]:not(.sysbar){background:#0F172A;flex-shrink:0;height:44px}' +
    // หัวข้อหมวดในเมนูข้าง (มือถือซ่อนเมนูข้างทั้งแถบ หมวดอยู่ในแผ่นเมนูแทน)
    '.tsh-h{padding:11px 10px 3px;font-size:11.5px;line-height:1.4;color:#94A3B8}' +
    '@media (min-width:1024px){[data-team-bar]:not(.sysbar){width:240px;height:100vh}}' +
    // จอโน้ตบุ๊กเตี้ย: บีบแถวให้หัวหน้าเห็นครบทุกหมวดโดยไม่ต้องเลื่อน
    '@media (min-width:1024px) and (max-height:740px){.sysbar .sysbar-brand{padding:10px 20px 4px}.sysbar .sysmod{padding-top:3.5px;padding-bottom:3.5px}.sysbar .tsh-h{padding:5px 10px 1px;font-size:11px}.sysbar .tsh-theme{padding-top:2px;padding-bottom:4px}}' +
    '.tsh-chip{flex-shrink:0;border-radius:999px;padding:1px 7px;font-size:11px;font-weight:600;background:#FEF3C7;color:#92400E!important}' +
    '.tsh-chip.off{background:#7F1D1D;color:#FEE2E2!important}' +
    '.tsh-chip.ro{background:#334155;color:#E2E8F0!important}' +
    // มือถือ: แถบบนเหลือชื่อแอป (+ป้ายซ้อม/ออฟไลน์) เมนูย้ายไปล่าง · เนื้อหาเว้นที่ล่างไม่ให้เมนูบัง · ป้ายรอ/สำเร็จยกขึ้นเหนือเมนู
    '.tsh-tabs{display:none}' +
    '@media (max-width:1023px){' +
      '[data-team-bar].sysbar .sysbar-mods,[data-team-bar].sysbar .sysbar-user-name,[data-team-bar].sysbar .sysbar-signout{display:none}' +
      'html.tsh-on body{padding-bottom:calc(80px + env(safe-area-inset-bottom))}' +
      'html.tsh-on .wms-busy,html.tsh-on .wms-cheer{bottom:calc(88px + env(safe-area-inset-bottom))}' +
      'html.tsh-on .tsh-tabs{display:grid}' +
    '}' +
    '.tsh-tabs{position:fixed;left:0;right:0;bottom:0;z-index:60;grid-template-columns:repeat(3,1fr);gap:2px;' +
      'padding:4px 6px calc(4px + env(safe-area-inset-bottom));background:rgba(15,23,42,.97);border-top:1px solid #1E293B;' +
      'box-shadow:0 -6px 20px rgba(15,23,42,.18);font-family:var(--wms-font)}' +
    '.tsh-tab{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:58px;padding:4px 0;' +
      'border:0;border-radius:14px;background:none;color:#94A3B8;font:500 12px/1.2 var(--wms-font);text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.tsh-tab:active{background:#172135}' +
    '.tsh-tab:focus-visible{outline:2px solid #A5B4FC;outline-offset:-2px}' +
    '.tsh-pill{display:flex;align-items:center;justify-content:center;width:58px;height:32px;border-radius:16px;transition:background .15s}' +
    '.tsh-pill svg{width:23px;height:23px}' +
    '.tsh-tab.on{color:#fff;font-weight:600}' +
    '.tsh-tab.on .tsh-pill{background:#312E81;color:#C7D2FE}' +
    // ปุ่มเมนู: วงกลมใหญ่โผล่พ้นแถบนิดเดียว (~12px) ไม่ทับปุ่มที่ติดล่างของแต่ละหน้า · เปิดอยู่ = รูปกากบาท
    '.tsh-mid{justify-content:flex-end}.tsh-mid:active{background:none}' +
    '.tsh-disc{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:54px;height:54px;margin-top:-21px;border:3px solid #0F172A;border-radius:50%;background:#4F46E5;color:#fff;transition:background .15s}' +
    '.tsh-disc svg{width:24px;height:24px}.tsh-disc .tsh-x,.tsh-mid[aria-expanded=true] .tsh-g{display:none}.tsh-mid[aria-expanded=true] .tsh-x{display:block}' +
    '.tsh-mid:active .tsh-disc,.tsh-mid[aria-expanded=true] .tsh-disc{background:#3730A3}' +
    '.tsh-mid[aria-expanded=true]{color:#fff}' +
    '.tsh-badge{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#F59E0B;color:#1C1917;font:700 10.5px/18px var(--wms-font);text-align:center;font-variant-numeric:tabular-nums}' +
    '.tsh-badge.old{background:#EF4444;color:#fff}' +
    '.tsh-tab .tsh-badge{position:absolute;top:3px;left:calc(50% + 8px);box-shadow:0 0 0 2px #0F172A}' +
    '.tsh-dot{position:absolute;top:7px;left:calc(50% + 10px);width:10px;height:10px;border-radius:50%;background:#34D399;box-shadow:0 0 0 2px #0F172A}' +
    '.tsh-mid .tsh-badge{top:-13px;left:calc(50% + 11px)}.tsh-mid .tsh-dot{top:-11px;left:calc(50% + 13px)}' +
    // แผ่นเมนู เลื่อนขึ้นจากล่าง — จบเหนือแถบล่าง ปุ่มเมนูยังกดปิดได้
    '.tsh-tabs.open{z-index:901}' +
    '.tsh-sheet{position:fixed;inset:0;z-index:900;display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box;padding-bottom:calc(66px + env(safe-area-inset-bottom))}' +
    '.tsh-sheet[hidden]{display:none}' +
    '.tsh-sheet-bg{position:absolute;inset:0;background:rgba(15,23,42,.5);touch-action:none;animation:tsh-fade .2s ease}' +
    '.tsh-sheet-card{position:relative;width:100%;max-width:520px;max-height:calc(100% - 28px);box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;background:var(--wms-surface,#fff);color:var(--wms-text,#0F172A);' +
      'border-radius:20px 20px 0 0;padding:8px 14px 24px;box-shadow:0 -10px 40px rgba(15,23,42,.25);' +
      'font-family:var(--wms-font);animation:tsh-up .25s cubic-bezier(.2,.9,.3,1)}' +
    '.tsh-grab{width:40px;height:4px;border-radius:2px;background:var(--wms-border2,#CBD5E1);margin:0 auto 4px}' +
    '.tsh-me{display:flex;align-items:center;gap:12px;padding:2px 0 8px;border-bottom:1px solid var(--wms-border,#E2E8F0)}' +
    '.tsh-me img{width:48px;height:48px;object-fit:contain;flex-shrink:0}.tsh-me>div{flex:1;min-width:0}' +
    '.tsh-me b{display:block;font-size:16px;line-height:1.35}' +
    '.tsh-me small{display:block;font-size:12.5px;color:var(--wms-muted,#64748B)}' +
    '.tsh-chips{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}' +
    // ช่องเลือกหน้า: รูป + ชื่อ แถวละ 3
    '.tsh-gh{margin:9px 2px 4px;font-size:12.5px;line-height:1.35;color:var(--wms-muted,#64748B)}' +
    '.tsh-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}' +
    '.tsh-tile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:76px;padding:6px 4px;box-sizing:border-box;border:1.5px solid transparent;border-radius:14px;' +
      'background:var(--wms-surface2,#F1F5F9);color:var(--wms-text,#0F172A);font:500 13px/1.3 var(--wms-font);text-align:center;text-decoration:none;-webkit-tap-highlight-color:transparent}' +
    '.tsh-tile:hover,.tsh-tile:active{border-color:var(--wms-border2,#CBD5E1)}' +
    '.tsh-tile[aria-current]{border-color:var(--wms-primary,#4F46E5);background:var(--wms-primary-light,#EEF2FF)}' +
    '.tsh-ic{display:flex;align-items:center;justify-content:center;width:44px;height:44px;color:var(--wms-primary,#4F46E5)}' +
    '.tsh-ic img{width:44px;height:44px;object-fit:contain}.tsh-ic svg{width:28px;height:28px}.tsh-ic img+svg{display:none}' +
    '.tsh-tile .tsh-badge{position:absolute;top:6px;right:8px}' +
    // แถวท้าย: สีหน้าจอ · ดูหนัง · ติดตั้งแอป · ออกจากระบบ
    '.tsh-acts{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px;margin-top:12px}' +
    '.tsh-act{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:60px;padding:6px 4px;border:1px solid var(--wms-border2,#CBD5E1);border-radius:12px;background:none;text-decoration:none;text-align:center;box-sizing:border-box;' +
      'color:var(--wms-text,#0F172A);font:500 12.5px/1.3 var(--wms-font);cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.tsh-act:hover,.tsh-act:active{background:var(--wms-surface2,#F1F5F9)}' +
    '.tsh-act svg{width:19px;height:19px;color:var(--wms-primary,#4F46E5)}' +
    '.tsh-act small{font-size:11.5px;font-weight:400;color:var(--wms-muted,#64748B)}.tsh-act small.tsh-ok{color:#047857}' +
    '.tsh-act.out,.tsh-act.out svg{color:#B91C1C}' +
    '.tsh-tile:focus-visible,.tsh-act:focus-visible,.tsh-close:focus-visible{outline:2px solid var(--wms-primary,#4F46E5);outline-offset:1px}' +
    '.tsh-how{margin:8px 0 0;padding:8px 12px;border-radius:10px;background:#F5F3FF;border:1px solid #DDD6FE;color:#5B21B6;font-size:13px;line-height:1.6}' +
    '.tsh-close{display:flex;align-items:center;justify-content:center;flex-shrink:0;align-self:flex-start;width:44px;height:44px;border:0;border-radius:12px;background:none;color:var(--wms-muted,#64748B);cursor:pointer}' +
    '.tsh-close svg{width:20px;height:20px}' +
    // สีหน้าจอ: จอคอม = แถวเล็กท้ายเมนูข้าง (มือถือซ่อน ไปอยู่ในแผ่นเมนู) · ปุ่มที่เลือกอยู่พื้นเข้มขึ้น
    '.tsh-theme{display:none}' +
    '@media (min-width:1024px){.tsh-theme{display:flex;align-items:center;gap:8px;padding:6px 14px 8px 20px;font-size:12px;color:#94A3B8}}' +
    '.tsh-theme>span{flex:1}' +
    '.tsh-film{display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;background:#1E293B;color:#94A3B8}.tsh-film svg{width:16px;height:16px}.tsh-film:hover{color:#fff}.tsh-film:focus-visible{outline:2px solid #A5B4FC;outline-offset:1px}' +
    '.tsh-seg{display:inline-flex;gap:2px;padding:2px;border-radius:9px;background:#1E293B}' +
    '.tsh-seg button{display:flex;align-items:center;justify-content:center;gap:6px;width:30px;height:26px;padding:0;border:0;border-radius:7px;background:none;color:#94A3B8;cursor:pointer;font-family:var(--wms-font)}' +
    '.tsh-seg button svg{width:15px;height:15px;flex-shrink:0}' +
    '.tsh-seg button:hover{color:#fff}' +
    '.tsh-seg button[aria-checked=true]{background:#334155;color:#fff}' +
    '.tsh-seg button:focus-visible{outline:2px solid #A5B4FC;outline-offset:-2px}' +
    // รูปประจำตัว: ปุ่มในแผ่นเมนู · หน้าชื่อท้ายเมนูข้าง (จอคอม) · หน้าต่างเลือก
    '.tsh-me-av{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:64px;padding:2px 4px;border:0;border-radius:12px;background:none;color:var(--wms-primary,#4F46E5);font:600 11.5px/1.3 var(--wms-font);cursor:pointer}' +
    '.tsh-av-b{display:none}' +
    '@media (min-width:1024px){.tsh-av-b{display:flex;flex-shrink:0;padding:2px;border:0;border-radius:9px;background:#1E293B;cursor:pointer}.tsh-av-b:hover{background:#334155}.tsh-av-b img{width:28px;height:28px;object-fit:contain;display:block}}' +
    '.tsh-me-av:focus-visible,.tsh-av button:focus-visible{outline:2px solid var(--wms-primary,#4F46E5);outline-offset:1px}' +
    '.tsh-av-b:focus-visible{outline:2px solid #A5B4FC;outline-offset:1px}' +
    '.tsh-av{width:min(94vw,372px);max-height:90vh;margin:auto;padding:12px 14px 14px;border:0;border-radius:18px;background:var(--wms-surface,#fff);color:var(--wms-text,#0F172A);font-family:var(--wms-font);box-shadow:0 20px 60px rgba(15,23,42,.35)}' +
    '.tsh-av::backdrop{background:rgba(15,23,42,.55)}' +
    '.tsh-av-h{display:flex;align-items:center;justify-content:space-between;font-size:16px;margin-bottom:6px}' +
    '.tsh-av-s{margin:-2px 0 8px;font-size:13px;color:var(--wms-muted,#64748B)}' +
    '.tsh-av-x{width:40px;height:40px;border:0;border-radius:10px;background:none;color:var(--wms-muted,#64748B);font-size:16px;cursor:pointer}' +
    '.tsh-av-g{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}' +
    '.tsh-av-c{display:flex;align-items:center;justify-content:center;aspect-ratio:1;padding:4px;border:2px solid transparent;border-radius:14px;background:var(--wms-surface2,#F1F5F9);cursor:pointer}' +
    '.tsh-av-c img{width:100%;height:100%;object-fit:contain}' +
    '.tsh-av-c:hover{border-color:var(--wms-border2,#CBD5E1)}' +
    '.tsh-av-c[aria-checked=true]{border-color:var(--wms-primary,#4F46E5);background:var(--wms-primary-light,#EEF2FF)}' +
    '.tsh-av[aria-busy=true] .tsh-av-g{opacity:.6;pointer-events:none}' +
    '.tsh-av-0{display:block;width:100%;min-height:44px;margin-top:10px;border:1px solid var(--wms-border2,#CBD5E1);border-radius:12px;background:none;color:inherit;font:600 13.5px var(--wms-font);cursor:pointer}' +
    '.tsh-av-m{margin:0;font-size:13px;color:#B91C1C;text-align:center}.tsh-av-m:not(:empty){margin-top:8px}' +
    '@keyframes tsh-up{from{transform:translateY(100%)}to{transform:none}}' +
    '@keyframes tsh-fade{from{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){.tsh-sheet-card,.tsh-sheet-bg{animation:none}}' +
    '@media (min-width:1024px){.tsh-tabs,.tsh-sheet{display:none!important}}' +
    '@media print{[data-team-bar],.tsh-tabs,.tsh-sheet,.tsh-av,.tsh-skip{display:none!important}}' +
    // ข้ามไปเนื้อหา — คนใช้คีย์บอร์ดกด Tab ครั้งแรกเห็นปุ่มนี้ ไม่ต้องไล่ผ่านเมนูทุกครั้ง
    '.tsh-skip{position:fixed;left:8px;top:-60px;z-index:4000;background:#4F46E5;color:#fff;font-weight:600;font-size:14px;line-height:1.2;font-family:inherit;padding:10px 14px;border-radius:8px;text-decoration:none;box-shadow:0 6px 18px rgba(0,0,0,.25)}' +
    '.tsh-skip:focus{top:8px;outline:2px solid #fff;outline-offset:-4px}' +
    '[data-main]:focus{outline:none}';
  (doc.head || doc.documentElement).appendChild(css);

  var last = null, drawn = '';
  /** เลขงานค้างเปลี่ยนไหม — เปลี่ยนค่อยวาดเมนูใหม่ (หน้าตารางกะ / สมุดกะ เรียกทุกครั้งที่เก็บข้อมูลในเครื่อง) */
  /** เลขบนเมนูตอนวาด — เปลี่ยนเมื่อไรค่อยวาดใหม่ (refresh) */
  function sig(o) {
    var oc = openCount(), tc = o && o.head ? taskCount() : { n: 0, late: 0 };
    var sc = storeCount(), fm = fuelMe();
    return oc.n + '/' + (ageDays(oc.oldest, new Date()) >= 2) + '/' + tc.n + '/' + tc.late + '/' + sc.n + '/' + sc.late + '/' + fm.listed + '/' + fm.wait + '/' + (o && o.head ? setupCount(o) : 0);
  }
  function refresh() {
    if (!last) return;
    if (sig(last) !== drawn) mount();
  }
  /** ปุ่ม ข้ามไปเนื้อหา — ตัวแรกในหน้า ชี้ไปที่ [data-main] ของหน้านั้น (ไม่เปลี่ยน # ในที่อยู่เว็บ หน้าแรกใช้ # เป็นหน้า) */
  function skipLink() {
    if (!doc.querySelector || !doc.body) return;
    var m = doc.querySelector('[data-main]');
    if (!m || doc.querySelector('.tsh-skip')) return;
    if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');
    var a = doc.createElement('a');
    a.className = 'tsh-skip no-print'; a.href = '#'; a.textContent = 'ข้ามไปเนื้อหา';
    a.addEventListener('click', function (e) { e.preventDefault(); var t = doc.querySelector('[data-main]'); if (t) { t.focus(); if (t.scrollIntoView) t.scrollIntoView({ block: 'start' }); } });
    doc.body.insertBefore(a, doc.body.firstChild);
  }
  function mount(o) {
    last = o = o || last || {};
    skipLink();
    [].forEach.call(doc.querySelectorAll('[data-team-bar]'), function (slot) {
      slot.className = 'sysbar no-print';
      slot.setAttribute('role', 'complementary');
      slot.innerHTML = html(o);
      // มือถือเมนูเป็นแถบเลื่อนข้าง — หน้าที่อยู่ต้องเห็น (สมาชิกทีม / ตั้งค่า อยู่ท้ายแถบ)
      var on = slot.querySelector('.sysmod.active');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      var out = slot.querySelector('[data-tsh=out]');
      var av = slot.querySelector('[data-tsh=avatar]');
      if (av) av.onclick = avOpen;
      if (out) out.onclick = function () { out.disabled = true; Promise.resolve(o.onSignOut()).then(function () { out.disabled = false; }, function () { out.disabled = false; }); };
    });
    drawTabs();
  }

  // ⓘ ข้างชื่อหน้า (wms-theme.css) — ใน WMS wms-shell.js เป็นคนเปิด/ปิด แอปทีมไม่ได้โหลดตัวนั้น
  doc.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.mod-info');
    var head = btn && btn.closest('.mod-title');
    if (!head) return;
    btn.setAttribute('aria-expanded', String(head.classList.toggle('info-open')));
  });
  // หน้าตารางกะ / สมุดกะ บันทึกข้อมูล (งานค้างเปลี่ยน) หรืออีกแท็บบันทึก → เลขบนเมนูตามทัน
  G.addEventListener('storage', function (e) { if (e.key === DATA_KEY || e.key === FUEL_KEY) refresh(); });

  G.TeamShell = { mount: mount, refresh: refresh, hide: hide, openCount: openCount, taskCount: taskCount, html: html, icon: icon, tabsHtml: tabsHtml, sheetHtml: sheetHtml,
    theme: theme, setTheme: setTheme, dark: dark, AVATARS: AVATARS, avSrc: avSrc, avHtml: avHtml };
})(window);
