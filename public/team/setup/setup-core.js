/**
 * @file setup-core.js — หน้าตั้งค่ารวม: รู้ว่ามีช่องอะไรบ้าง อยู่หมวดไหน เก็บที่ไหน ใส่ได้เท่าไร (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * ค่าจริงยังเก็บที่เดิมทุกตัว หน้านี้เป็นแค่ที่แก้ที่เดียว โมดูลอ่านจากที่เดิมไม่ต้องรู้จักหน้านี้
 * เพิ่มช่องใหม่ = เพิ่มหนึ่งบรรทัดใน FIELDS + อ่านใน read + เขียนกลับใน pack · หน้าจอ ค้นหา ต้องดู แถบบันทึก ได้เองหมด
 *
 * ที่มาของค่า (ชื่อ src)
 *   scan   conf ของยิงตรวจ (ScanDB.conf)              mail   team_kv daily/cfg
 *   remind team_remind_get/set   task team_task_get/set   fuel   fuel_cfg
 *   ppl    fuel_people (ใครไปเติม)   boss fuel_boss (คนตรวจ)   skill  team_kv skill/cfg (แต้ม + คนที่ไม่เข้าร่วม)
 *   proof  team_kv kpi/proof (แท็บผลของแอปในหน้า KPI ทีม · รูปก้อนอยู่ที่ kpi/kpi-proof.js)
 *   kpi    team_kv kpi/cfg          dev    เครื่องนี้ (localStorage) มีผลทันที ไม่ผ่านปุ่มบันทึก
 *
 * SetupCore.fields(D) → {F: {คีย์: ช่อง}, ORD} · read(D) → {คีย์: ค่า} · check(k, C, M) → '' | ข้อความ · needs · sum · hits · what
 *   pack(src, คีย์ที่แก้, C, ของล่าสุดของ src) → ก้อนที่ส่งไปบันทึก
 * D = {scan, mail, remind, task, fuel, skill, kpi, proof, kpiFrom, dev, members, who, roster, links, backup, bars, today, demo}
 *   ก้อนที่ยังไม่โหลด = undefined (ช่องของก้อนนั้นยังไม่ขึ้น) · โหลดไม่ได้ = {err: ข้อความ}
 */
(function (G) {
  'use strict';

  var CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];
  var SEC = [['', [['need', 'ต้องดู']]], ['งาน', [['ship', 'งานส่งของ'], ['shift', 'กะและวันหยุด'], ['fuel', 'เติมน้ำมัน'], ['mail', 'อีเมลสรุปรายวัน']]],
    ['คน', [['people', 'คนและหน้าที่'], ['alert', 'เตือนบนมือถือ'], ['pts', 'แต้มและรางวัล'], ['goal', 'เป้าและค่าแรง']]],
    ['ระบบ', [['link', 'ลิงก์ให้คนนอก'], ['dev', 'เครื่องนี้'], ['back', 'สำรองข้อมูล']]]], NAME = {};
  SEC.forEach(function (g) { g[1].forEach(function (s) { NAME[s[0]] = s[1]; }); });
  /** แต่ละหมวดรอก้อนไหนบ้าง */
  var USES = { need: ['scan', 'mail', 'remind', 'fuel', 'backup'], ship: ['scan'], shift: [], fuel: ['fuel'], mail: ['mail'], people: ['members', 'fuel', 'skill'], alert: ['remind', 'task', 'fuel'], pts: ['skill'], goal: ['kpi', 'proof'], link: ['links'], dev: [], back: ['backup'] };

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'], HM = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d\d-\d\d$/;
  var ROLE = { head: 'หัวหน้า', lead: 'หัวหน้ากะ', staff: 'พนักงาน', viewer: 'ดูอย่างเดียว' }, RANK = ['head', 'lead', 'staff', 'viewer'];
  var isObj = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); }, arr = function (x) { return Array.isArray(x) ? x : []; }, ok = function (x) { return x !== undefined && x !== null && !(isObj(x) && x.err); };
  var str = function (x) { return x === undefined || x === null ? '' : String(x); }, nf = function (n) { return Number(n).toLocaleString('en-US'); };
  function dd(d) { return DATE.test(d || '') ? +d.slice(8) + ' ' + MON[+d.slice(5, 7) - 1] : ''; }
  function dth(d) { return DATE.test(d || '') ? dd(d) + ' ' + (+d.slice(0, 4) + 543) : 'ยังไม่ตั้ง'; }
  function mth(m) { return MON[+m.slice(5, 7) - 1] + ' ' + (+m.slice(0, 4) + 543); }
  function nextM(m) { var y = +m.slice(0, 4), n = +m.slice(5, 7); return n === 12 ? y + 1 + '-01' : y + '-' + (n < 9 ? '0' : '') + (n + 1); }

  /* ══ ช่องทั้งหมด ══ [คีย์, หมวด, ก้อน, ชนิด, ชื่อ, อื่น ๆ]
     ชนิด time เวลา · num เลข (lo–hi, dec = มีทศนิยมได้) · text · gps · date · sel เลือก · seg เลือกแบบปุ่ม · sw เปิดปิด
     h = คำอธิบาย · kw = คำค้นเพิ่ม · u = หน่วย · blank = เว้นว่างได้ · hide = ไม่ขึ้นในผลค้นหา (มีแถวแม่แทน) */
  var MIN = { u: 'นาที', lo: 1, hi: 240 }, al = function (who, pre, g, kw, x) { return Object.assign({ who: who, pre: pre, g: g, kw: 'เตือน push แจ้งเตือน ' + kw }, x || {}); };
  var FIELDS = [
    ['cart', 'ship', 'scan', 'text', 'ขนาดกล่อง', { h: 'คั่นด้วยเว้นวรรค ไม่เกิน 12 ขนาด', kw: 'ไซซ์ carton size ยิงตรวจ' }],
    ['keep', 'ship', 'scan', 'sel', 'เก็บประวัติยิงตรวจ', { opt: [[30, '30 วัน'], [60, '60 วัน'], [90, '90 วัน'], [120, '120 วัน'], [180, '180 วัน']], kw: 'ลบ เก่า วัน' }],
    ['mto', 'mail', 'mail', 'text', 'ส่งถึง', { h: 'หลายคนคั่นด้วยจุลภาค', ph: 'name@company.com', kw: 'email เมล ผู้รับ สรุปรายวัน' }],
    ['mcc', 'mail', 'mail', 'text', 'สำเนา', { h: 'ไม่ใส่ก็ได้', ph: 'name@company.com', kw: 'email เมล cc สรุปรายวัน' }],
    ['mlang', 'mail', 'mail', 'sel', 'ภาษาของอีเมล', { opt: [['en', 'English'], ['th', 'ไทย']], kw: 'email อังกฤษ' }],
    ['murl', 'mail', 'mail', 'text', 'ลิงก์สคริปต์ในกล่องเมล', { h: 'ไม่ใส่ก็ได้ ปุ่มส่งจะเป็นคัดลอกไปวางใน Gmail', ph: 'https://script.google.com/…/exec', kw: 'email apps script' }],
    ['a.end', 'alert', 'remind', 'num', 'ใกล้เลิกกะ ยังไม่มีใครปิดกะ', al('ทุกคนในกะ', 'ก่อนเลิก', 'ปิดกะ', 'สมุดกะ', { u: 'นาที', lo: 1, hi: 120 })],
    ['a.late', 'alert', 'remind', 'num', 'เลิกกะแล้ว ยังไม่ปิดกะ', al('หัวหน้ากะ', 'หลังเลิก', 'ปิดกะ', 'สมุดกะ', MIN)],
    ['a.ot', 'alert', 'remind', 'num', 'ถามว่าวันนี้มี OT ไหม', al('คนที่ยังไม่ตอบ', 'หลังเลิก', 'ปิดกะ', 'โอที', MIN)],
    ['a.task', 'alert', 'task', 'time', 'งานหัวหน้าถึงกำหนด', al('หัวหน้า', 'เวลา', 'งานหัวหน้า', '')],
    ['a.arr', 'alert', 'fuel', 'time', 'เวรยังไม่ถึงปั๊ม', al('คนเติมน้ำมันที่เข้ากะ', 'เวลา', 'เติมน้ำมัน', 'รถ')],
    ['a.ret', 'alert', 'fuel', 'time', 'ยังไม่กดกลับคลัง', al('คนที่ไปเติม', 'เวลา', 'เติมน้ำมัน', '')],
    ['a.none', 'alert', 'fuel', 'time', 'ยังไม่มีใครไปเติม', al('หัวหน้ากะ และหัวหน้า', 'เวลา', 'เติมน้ำมัน', '')],
    ['a.hr', 'alert', 'fuel', 'time', 'พรุ่งนี้ต้องส่งใบให้ HR', al('หัวหน้า และคนตรวจ', 'เวลา', 'เติมน้ำมัน', '')],
    ['f.name', 'fuel', 'fuel', 'text', 'ชื่อปั๊ม', { h: 'ขึ้นบนเอกสาร', max: 80 }],
    ['f.st', 'fuel', 'fuel', 'gps', 'พิกัดปั๊ม', { h: 'เว้นว่างไว้ แอปจะไม่เช็กระยะ', kw: 'ตำแหน่ง gps แผนที่' }],
    ['f.wh', 'fuel', 'fuel', 'gps', 'พิกัดคลัง', { kw: 'ตำแหน่ง gps แผนที่' }],
    ['f.rad', 'fuel', 'fuel', 'num', 'ห่างเกินนี้ถือว่านอกพื้นที่', { u: 'เมตร', lo: 10, hi: 5000 }],
    ['f.open', 'fuel', 'fuel', 'time', 'เริ่มกดถึงปั๊มได้', {}], ['f.lt', 'fuel', 'fuel', 'time', 'ถึงปั๊มช้าเกิน', { h: 'เลยแล้วน้องต้องบอกเหตุผล' }], ['f.bk', 'fuel', 'fuel', 'time', 'กลับคลังช้าเกิน', { h: 'เลยแล้วน้องต้องบอกเหตุผล' }],
    ['f.end', 'fuel', 'fuel', 'num', 'ปิดรอบทุกวันที่', { lo: 1, hi: 28 }], ['f.due', 'fuel', 'fuel', 'num', 'ส่ง HR ทุกวันที่', { lo: 1, hi: 28 }], ['f.dueat', 'fuel', 'fuel', 'time', 'ส่ง HR ก่อนเวลา', {}],
    ['f.hol', 'fuel', 'fuel', 'sel', 'ถ้าวันส่งตรงวันหยุด', { opt: [['next', 'เลื่อนไปวันทำการถัดไป'], ['prev', 'ส่งก่อนวันหยุด']] }],
    ['f.co', 'fuel', 'fuel', 'text', 'ชื่อบริษัทบนใบ', { max: 120 }], ['f.s1', 'fuel', 'fuel', 'text', 'หัวหน้า Outbound ที่เซ็น', { kw: 'ลายเซ็น', max: 80 }], ['f.s2', 'fuel', 'fuel', 'text', 'หัวหน้า Transport ที่เซ็น', { kw: 'ลายเซ็น', max: 80 }],
    ['f.rate', 'fuel', 'fuel', 'num', 'ค่าเดินทางต่อวัน', { u: 'บาท', lo: 0, hi: 100000, dec: 1, blank: 1, h: 'เว้นว่างไว้ ใบจะแสดงแค่จำนวนวัน', kw: 'เงิน' }],
    ['p.on', 'pts', 'skill', 'sw', 'เปิดแต้มและร้านแลกแต้ม', { h: 'ปิดแล้วไม่มีแต้มใหม่ แต้มเดิมยังอยู่ คำขอที่ค้างยังกดให้ของได้', kw: 'ร้าน ของรางวัล' }],
    ['p.start', 'pts', 'skill', 'date', 'เริ่มนับตั้งแต่', { blank: 1 }],
    ['p.close', 'pts', 'skill', 'num', 'ปิดกะตรงเวลา', { u: 'แต้ม', lo: 0, hi: 20 }], ['p.closeH', 'pts', 'skill', 'num', 'ปิดกะภายในกี่ชั่วโมงหลังเลิก', { u: 'ชม.', lo: 0, hi: 12, h: 'ช้ากว่านี้ไม่ได้แต้ม' }],
    ['p.orders', 'pts', 'skill', 'num', 'ลงออเดอร์ในวันเดียวกัน', { u: 'แต้ม', lo: 0, hi: 20 }], ['p.ot', 'pts', 'skill', 'num', 'ตอบ OT ของตัวเอง', { u: 'แต้ม', lo: 0, hi: 20, h: 'มีหรือไม่มีได้เท่ากัน ตอบได้ถึงสิ้นวันพรุ่งนี้', kw: 'โอที' }],
    ['p.pick', 'pts', 'skill', 'num', 'ส่งมอบด่วน คันละ', { u: 'แต้ม', lo: 0, hi: 50, h: 'รูปกับลายเซ็นขึ้นครบ' }],
    ['p.cap', 'pts', 'skill', 'num', 'ได้มากสุดต่อคนต่อเดือน', { u: 'แต้ม', lo: 0, hi: 999, h: '0 คือไม่จำกัด' }], ['p.budget', 'pts', 'skill', 'num', 'งบของรางวัลต่อเดือน', { u: 'บาท', lo: 0, hi: 999999, kw: 'เงิน' }],
    ['p.team', 'pts', 'skill', 'sw', 'โบนัสทั้งทีมรายสัปดาห์', { h: 'ทั้งทีมปิดกะและลงออเดอร์ตรงเวลาครบตามเกณฑ์ ทุกคนที่มีส่วนได้เพิ่ม' }],
    ['p.tpts', 'pts', 'skill', 'num', 'โบนัสทีมคนละ', { u: 'แต้ม', lo: 0, hi: 50, on: 'p.team' }], ['p.tpct', 'pts', 'skill', 'num', 'เกณฑ์ตรงเวลา', { u: '%', lo: 50, hi: 100, on: 'p.team' }],
    ['g.fit', 'goal', 'kpi', 'num', 'วันที่คนพอดีกับงาน', { u: '% ขึ้นไป', lo: 0, hi: 100, dec: 1, kw: 'kpi เป้า' }],
    ['g.lo', 'goal', 'kpi', 'num', 'ออเดอร์ต่อคนต่อวัน ต่ำสุด', { u: 'ออเดอร์', lo: 1, hi: 9999, dec: 1, kw: 'kpi เป้า' }], ['g.hi', 'goal', 'kpi', 'num', 'ออเดอร์ต่อคนต่อวัน สูงสุด', { u: 'ออเดอร์', lo: 1, hi: 9999, dec: 1, kw: 'kpi เป้า' }],
    ['g.fin', 'goal', 'kpi', 'num', 'กะสุดท้ายเลิกตรงเวลา', { u: '% ขึ้นไป', lo: 0, hi: 100, dec: 1, kw: 'kpi เป้า' }], ['g.ot', 'goal', 'kpi', 'num', 'OT ต่อวัน', { u: 'ชม. ไม่เกิน', lo: 0, hi: 9999, dec: 1, h: '8 ชม. เท่ากับ 1 คนทำงาน 1 วัน', kw: 'kpi เป้า โอที' }],
    ['g.ont', 'goal', 'kpi', 'num', 'ส่งออกทันวัน', { u: '% ขึ้นไป', lo: 0, hi: 100, dec: 1, h: 'คลังกลุ่มบนสุด 20% ทำได้ 99.5', kw: 'kpi เป้า' }], ['g.acc', 'goal', 'kpi', 'num', 'ส่งถูก', { u: '% ขึ้นไป', lo: 0, hi: 100, dec: 1, h: 'คลังกลุ่มบนสุด 20% ทำได้ 99.7', kw: 'kpi เป้า ส่งผิด' }],
    ['g.cost', 'goal', 'kpi', 'num', 'ค่าของใช้ต่อออเดอร์', { u: 'บาท ไม่เกิน', lo: 0, hi: 9999, dec: 1, blank: 1, h: 'ตั้งหลังเก็บครบ 1 เดือน', kw: 'kpi เป้า เงิน' }],
    ['g.cut', 'goal', 'kpi', 'date', 'วันที่เริ่มลดคน', { h: 'หน้า KPI ทีมใช้เทียบก่อนกับหลัง', blank: 1, kw: 'kpi ภาระงาน' }],
    ['v.cost', 'goal', 'proof', 'num', 'ส่งผิด 1 ออเดอร์ เสียประมาณ', { u: 'บาท', lo: 0, hi: 100000, dec: 1, blank: 1, h: 'ค่ารับกลับ ค่าส่งใหม่ ค่าแพ็กซ้ำ ยังไม่ใส่ เงินจะไม่ขึ้นในใบส่งเจ้านาย', kw: 'ผลของแอป เงิน ค่าเสียหาย kpi' }],
    ['v.self', 'goal', 'proof', 'num', 'น้องน่าจะเห็นเองอยู่แล้ว', { u: '%', lo: 0, hi: 100, h: 'ต่อให้ไม่มีเครื่อง ก็คงจับได้บางส่วน', kw: 'ผลของแอป เงิน kpi' }],
    ['v.from', 'goal', 'proof', 'date', 'เริ่มนับผลของแอปตั้งแต่', { h: 'ก่อนหน้านี้คือช่วงทดลอง ไม่นับ', kw: 'ยิงตรวจ ทดลอง kpi' }],
    ['dev.os', 'goal', 'dev', 'num', 'ค่า OS ต่อคนต่อวัน', { u: 'บาท', lo: 0, hi: 99999, dec: 1, blank: 1, kw: 'ค่าแรง เงิน ขอคน' }], ['dev.otr', 'goal', 'dev', 'num', 'ค่า OT ต่อชั่วโมง', { u: 'บาท', lo: 0, hi: 99999, dec: 1, blank: 1, kw: 'ค่าแรง เงิน โอที ขอคน' }],
    ['dev.theme', 'dev', 'dev', 'seg', 'สีหน้าจอ', { opt: [['auto', 'ตามเครื่อง'], ['light', 'สว่าง'], ['dark', 'มืด']], kw: 'โหมดมืด dark ธีม' }],
    ['dev.push', 'dev', 'dev', 'sw', 'รับเตือนบนเครื่องนี้', { kw: 'push เด้ง มือถือ แจ้งเตือน' }],
    ['dev.name', 'dev', 'dev', 'text', 'ชื่อเครื่อง', { h: 'ขึ้นในประวัติการยิง', ph: 'โต๊ะ 1', max: 20, blank: 1, kw: 'ยิงตรวจ คอม' }],
    ['dev.snd', 'dev', 'dev', 'sw', 'เสียงตอนยิงถูก', { h: 'เสียงเตือนตอนผิดดังเสมอ', kw: 'ยิงตรวจ' }], ['dev.vox', 'dev', 'dev', 'sw', 'เสียงพูด', { kw: 'ยิงตรวจ' }],
    ['dev.gun', 'dev', 'dev', 'sw', 'ใช้ยิงอย่างเดียว', { h: 'เปิดแอปแล้วเข้าหน้ายิงเลย ไม่มีเมนูอื่น', kw: 'pda ยิงตรวจ' }],
    ['dev.print', 'dev', 'dev', 'seg', 'พิมพ์ใบปะหน้า', { opt: [['all', 'ทั้งใบหยิบทีเดียว'], ['one', 'ยิง 1 ชิ้น ออก 1 ใบ']], kw: 'เครื่องพิมพ์ หยิบของ' }],
    ['dev.cam', 'dev', 'dev', 'sw', 'อัดวิดีโอตอนแพ็ก', { h: 'เก็บในคอมเครื่องนี้ ไม่อัดเสียง เลือกกล้องกับโฟลเดอร์ที่หน้ายิงตรวจ', kw: 'กล้อง ยิงตรวจ' }],
    ['dev.days', 'dev', 'dev', 'sel', 'เก็บวิดีโอ', { opt: [[30, '30 วัน'], [45, '45 วัน'], [60, '60 วัน'], [90, '90 วัน'], [120, '120 วัน']], on: 'dev.cam', kw: 'กล้อง' }],
  ];
  var AL = FIELDS.filter(function (f) { return f[0].slice(0, 2) === 'a.'; }).map(function (f) { return f[0]; });
  /** เตือนที่ปิดไว้ เปิดแล้วเริ่มที่ค่านี้ (ตัวเดียวกับค่าเริ่มต้นของแต่ละหน้า) */
  var AL0 = { 'a.end': '15', 'a.late': '15', 'a.ot': '5', 'a.task': '09:00', 'a.arr': '07:30', 'a.ret': '09:30', 'a.none': '08:00', 'a.hr': '09:00' };
  var REM = { 'a.end': 'before_end', 'a.late': 'lead_after', 'a.ot': 'ot_after' }, RM = { 'a.arr': 'rm_arr', 'a.ret': 'rm_ret', 'a.none': 'rm_none', 'a.hr': 'rm_hr' };
  var FU = { 'f.name': 'station', 'f.rad': 'radius', 'f.open': 'open_at', 'f.lt': 'late_at', 'f.bk': 'back_at', 'f.end': 'end_day', 'f.due': 'due_day', 'f.dueat': 'due_at', 'f.hol': 'due_shift', 'f.co': 'company', 'f.s1': 'head_ob', 'f.s2': 'head_tp', 'f.rate': 'rate' };
  var PTS = { 'p.close': 'close', 'p.closeH': 'closeH', 'p.orders': 'orders', 'p.ot': 'ot', 'p.pick': 'pick', 'p.cap': 'cap', 'p.budget': 'budget' }, GO = ['fit', 'fin', 'ot', 'ont', 'acc', 'cost'];

  /* ══ ลิงก์ให้คนนอก ══ api = ตั้งรหัสที่ไหน · keep = ที่จำรหัสในเครื่องที่สร้าง (ฐานเก็บแต่ค่าแฮช) */
  var LINKS = [
    { k: 'hr', t: 'HR ดูตารางกะและใบเติมน้ำมัน', s: 'ไม่เห็น KPI และสมุดกะ', api: 'share', page: 'roster/hr.html', keep: 'hrCode' },
    { k: 'logis', t: 'โลจิสดูออเดอร์ติดปัญหา', s: 'ไม่เห็นตารางกะ', api: 'share', page: 'shiftlog/logis.html', keep: 'logisCode' },
    { k: 'tell', t: 'โลจิสแจ้งยกเลิกหรือเลื่อน', s: 'มีผลทันทีที่เขากด', api: 'tellLink', page: 'scan/tell.html', keep: 'scan:tell' },
    { k: 'send', t: '3PL ส่งไฟล์ออเดอร์', s: 'เข้าระบบเมื่อทีมเรากดรับ', api: 'link', page: 'scan/send.html', keep: 'scan:link' },
    { k: 'see', t: 'เซลเช็กสถานะออเดอร์', s: 'ไม่เห็นชื่อและที่อยู่ลูกค้า', api: 'seeLink', page: 'orders/check.html', keep: '' },
    { k: 'skill', t: 'น้องดูพาสปอร์ตทักษะ', s: 'เห็นระดับและแต้มของทุกคน', api: 'share', page: 'skill/view.html', keep: 'skillCode' },
  ];

  /* ══ คน ══ รายชื่อในตารางกะ + คนในทีมที่ไม่ได้ผูกชื่อ */
  function people(D) {
    var ms = ok(D.members) ? arr(D.members).filter(function (m) { return m && m.active && ROLE[m.role]; }) : [], who = isObj(D.who) ? D.who : null, used = {}, R = isObj(D.roster) ? D.roster : {};
    var row = function (e, m) { return { id: e ? e.name : m.user_id, emp: e ? e.name : '', name: e ? e.nick || e.name : m.name || m.email || '', full: e ? e.name : m.email || '', uid: m ? m.user_id : '', role: m ? m.role : '', push: m && who ? !!who[m.user_id] : null }; };
    var em = arr(R.employees).filter(function (e) { return e && typeof e.name === 'string' && e.name && !e.left; }), same = function (a, b) { return !!a && !!b && norm(a).trim() === norm(b).trim(); };
    // บัญชีพนักงานผูกชื่อในตารางกะไว้แล้ว (emp) · หัวหน้าไม่ได้ผูก เทียบจากชื่อ ต้องตรงคนเดียวจริง ๆ ไม่งั้นแยกเป็นคนละแถว
    var byName = function (e) { var a = ms.filter(function (x) { return !x.emp && (same(x.name, e.nick) || same(x.name, e.name)); }); return a.length === 1 && em.filter(function (y) { return same(a[0].name, y.nick) || same(a[0].name, y.name); }).length === 1 ? a[0] : undefined; };
    var out = em.map(function (e) { var m = ms.filter(function (x) { return x.emp === e.name; })[0] || byName(e); if (m) used[m.user_id] = 1; return row(e, m); });
    ms.forEach(function (m) { if (!used[m.user_id]) out.push(row(null, m)); });
    var rank = function (p) { var i = RANK.indexOf(p.role); return i < 0 ? 9 : i; };
    return out.map(function (p, i) { return [p, i]; }).sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
  }

  /* ══ ช่องที่มีตอนนี้ ══ ขนส่งกับคนเพิ่มตามข้อมูลจริง */
  function fields(D) {
    var F = {}, ORD = [], put = function (k, sec, src, ty, t, o) { F[k] = Object.assign({ k: k, sec: sec, src: src, ty: ty, t: t }, o || {}); ORD.push(k); };
    CARS.forEach(function (c, i) { put('cut.' + i, 'ship', 'scan', 'time', c + ' ตัดรอบรับไฟล์', { blank: 1, kw: 'เวลา ขนส่ง cut off ไฟล์' }); put('car.' + i, 'ship', 'scan', 'time', c + ' รถออก', { blank: 1, kw: 'เวลา ขนส่ง รถมา truck' }); });
    FIELDS.forEach(function (f) { put.apply(null, f); });
    AL.forEach(function (k) { put('on.' + k, 'alert', F[k].src, 'sw', F[k].t, { hide: 1 }); });
    people(D).forEach(function (p) {
      if (p.emp) { put('w.fuel.' + p.id, 'people', 'ppl', 'sel', p.name + ' ไปเติมน้ำมัน', { opt: [['', 'ไม่ไป'], ['main', 'ประจำ'], ['spare', 'สำรอง']], hide: 1 }); put('w.pts.' + p.id, 'people', 'skill', 'sw', p.name + ' เก็บแต้ม', { hide: 1 }); }
      if (p.uid && (p.role === 'lead' || p.role === 'viewer')) put('w.chk.' + p.id, 'people', 'boss', 'sw', p.name + ' ตรวจใบน้ำมัน', { hide: 1 });
    });
    return { F: F, ORD: ORD };
  }

  /* ══ อ่านค่า ══ ทุกช่องเป็นข้อความ ยกเว้นสวิตช์เป็น true / false · ก้อนที่ยังไม่มาไม่มีคีย์ */
  function gps(a, b) { return a === null || a === undefined || b === null || b === undefined ? '' : a + ', ' + b; }
  function read(D) {
    var o = {}, K = G.TeamKpi;
    if (ok(D.scan)) { var c = D.scan; CARS.forEach(function (x, i) { o['cut.' + i] = str(isObj(c.cuts) && c.cuts[x]); o['car.' + i] = str(isObj(c.trucks) && c.trucks[x]); if (o['cut.' + i] === 'false') o['cut.' + i] = ''; if (o['car.' + i] === 'false') o['car.' + i] = ''; }); o.cart = (arr(c.cartons).length ? c.cartons : (G.ScanCore && G.ScanCore.CARTONS) || []).join(' '); o.keep = str(c.keep || 90); }
    if (ok(D.mail)) { var m = D.mail; o.mto = arr(m.to).join(', '); o.mcc = arr(m.cc).join(', '); o.mlang = m.lang === 'th' ? 'th' : 'en'; o.murl = str(m.url); }
    var alarm = function (k, v, off) { o['on.' + k] = !off; o[k] = off ? AL0[k] : str(v); };
    if (D.remind !== undefined && !(isObj(D.remind) && D.remind.err)) AL.forEach(function (k) { if (REM[k]) { var v = D.remind ? D.remind[REM[k]] : 0; if (D.remind && (v === undefined || v === null)) v = AL0[k]; alarm(k, v, !+v); } });      // ไม่เคยบันทึก = ยังไม่เตือนเลย
    if (ok(D.task)) alarm('a.task', D.task.rm_at, !D.task.rm_at);
    if (ok(D.fuel)) {
      var f = D.fuel.cfg || {}; Object.keys(FU).forEach(function (k) { o[k] = str(f[FU[k]]); }); o['f.st'] = gps(f.st_lat, f.st_lng); o['f.wh'] = gps(f.wh_lat, f.wh_lng); if (o['f.hol'] !== 'prev') o['f.hol'] = 'next';
      Object.keys(RM).forEach(function (k) { alarm(k, f[RM[k]], !f[RM[k]]); });
    }
    if (ok(D.skill)) { var a = D.skill.auto; o['p.on'] = !!a.on; o['p.start'] = str(a.start); Object.keys(PTS).forEach(function (k) { o[k] = str(a[PTS[k]]); }); o['p.team'] = !!a.team.on; o['p.tpts'] = str(a.team.pts); o['p.tpct'] = str(a.team.pct); }
    if (ok(D.kpi) && K) { var t = D.kpi.t, n = D.kpiFrom; GO.forEach(function (k) { o['g.' + k] = str(K.tg(t, k, n).v); }); o['g.lo'] = str(K.tg(t, 'load', n).lo); o['g.hi'] = str(K.tg(t, 'load', n).hi); o['g.cut'] = str(D.kpi.cut); }
    if (ok(D.proof) && G.TeamKpiProof) { var w = G.TeamKpiProof.cfgOf(D.proof); o['v.cost'] = w.set ? str(w.cost) : ''; o['v.self'] = str(w.self); o['v.from'] = w.from; }
    people(D).forEach(function (p) {
      if (p.emp && ok(D.fuel)) { var q = arr(D.fuel.people).filter(function (x) { return x.emp === p.emp; })[0]; o['w.fuel.' + p.id] = q && q.active !== false ? (q.kind === 'spare' ? 'spare' : 'main') : ''; }
      if (p.emp && ok(D.skill)) o['w.pts.' + p.id] = arr(D.skill.hide).indexOf(p.emp) < 0;
      if (p.uid && (p.role === 'lead' || p.role === 'viewer') && ok(D.fuel)) o['w.chk.' + p.id] = arr(D.fuel.boss).some(function (b) { return b.user_id === p.uid; });
    });
    if (isObj(D.dev)) Object.keys(D.dev).forEach(function (k) { o['dev.' + k] = D.dev[k]; });
    return o;
  }

  /* ══ ตรวจก่อนบันทึก ══ คืนข้อความที่บอกว่าต้องใส่ยังไง · '' = ใช้ได้ */
  function mails(s) { return G.DailyCore ? G.DailyCore.mails(s) : arr(String(s).split(/[\s,;]+/)).filter(Boolean); }
  function carts(s) { return String(s || '').toUpperCase().split(/[\s,]+/).filter(Boolean); }
  function pt(s) { var m = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s || ''); return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? [+m[1], +m[2]] : null; }
  function num(v) { var s = String(v).replace(/,/g, '').trim(); return /^\d+(\.\d+)?$/.test(s) ? +s : NaN; }
  function check(k, C, F, demo) {
    var x = F[k], v = C[k]; if (!x || typeof v === 'boolean') return ''; v = String(v === undefined ? '' : v).trim();
    if (AL.indexOf(k) >= 0 && !C['on.' + k]) return ''; if (x.on && !C[x.on]) return '';
    if (k === 'v.from') return /^\d{4}-\d\d-\d\d$/.test(v) ? '' : 'ใส่วันที่เริ่มนับ';
    if (k === 'p.start') return !v && C['p.on'] ? 'ใส่วันที่เริ่มนับ' : '';
    if (x.ty === 'num') {
      if (!v) return x.blank ? '' : 'ใส่ตัวเลข'; var n = num(v); if (!(n >= x.lo && n <= x.hi)) return 'ใส่ได้ ' + x.lo + ' ถึง ' + nf(x.hi); if (!x.dec && n % 1) return 'ใส่เป็นเลขเต็ม';
      if (k === 'g.lo' || k === 'g.hi') return num(C['g.lo']) >= num(C['g.hi']) ? 'ต่ำสุดต้องน้อยกว่าสูงสุด' : ''; return '';
    }
    if (x.ty === 'time') { if (!v) return x.blank ? '' : 'ใส่เวลา'; if (!HM.test(v)) return 'ใส่เวลาแบบ 13:00'; if (k === 'f.lt' && C['f.open'] && v < C['f.open']) return 'ต้องไม่ก่อนเวลาเริ่มกด ' + C['f.open']; return ''; }
    if (x.ty === 'gps') return !v || pt(v) ? '' : 'ใส่แบบ 13.7000, 100.6000';
    if (k === 'mto' || k === 'mcc') { var bad = mails(v).filter(function (m) { return G.DailyCore && !G.DailyCore.isMail(m); }); return bad.length ? 'อีเมลนี้ยังไม่ถูก ' + bad.join(', ') : ''; }
    if (k === 'murl') return !v || demo || !G.DailyCore || G.DailyCore.isUrl(v) ? '' : 'ต้องขึ้นต้น https://script.google.com/ และลงท้าย /exec';
    if (k === 'cart') { var c = carts(v); return !c.length ? 'ใส่อย่างน้อย 1 ขนาด' : c.length > 12 || c.some(function (q) { return !/^[A-Z0-9]{1,6}$/.test(q); }) ? 'ใช้ตัวอังกฤษหรือเลข ไม่เกิน 12 ขนาด' : ''; }
    if (x.max && Array.from(v).length > x.max) return 'ยาวได้ไม่เกิน ' + x.max + ' ตัว'; return '';
  }

  /* ══ เขียนกลับ ══ ks = คีย์ที่แก้ของก้อนนี้ · now = ของล่าสุดจากฐาน แก้เฉพาะช่องนั้น ที่เหลือคงเดิม */
  function pack(src, ks, C, now, D) {
    var has = function (k) { return ks.indexOf(k) >= 0; }, o = {}, v = function (k) { return String(C[k] === undefined ? '' : C[k]).trim(); };
    if (src === 'scan') {
      ['cut', 'car'].forEach(function (w) {
        if (!ks.some(function (k) { return k.indexOf(w + '.') === 0; })) return; var f = w === 'cut' ? 'cuts' : 'trucks', m = Object.assign({}, isObj(now[f]) ? now[f] : {});
        CARS.forEach(function (c, i) { if (!has(w + '.' + i)) return; if (v(w + '.' + i)) m[c] = v(w + '.' + i); else delete m[c]; }); o[f] = m;
      });
      if (has('cart')) o.cartons = carts(C.cart); if (has('keep')) o.keep = +C.keep; return o;
    }
    if (src === 'mail') return { v: 1, to: has('mto') ? mails(C.mto) : arr(now.to), cc: has('mcc') ? mails(C.mcc) : arr(now.cc), lang: has('mlang') ? C.mlang : now.lang === 'th' ? 'th' : 'en', url: has('murl') ? v('murl') : str(now.url) };
    if (src === 'remind') { AL.forEach(function (k) { if (!REM[k]) return; var t = has(k) || has('on.' + k), was = now ? now[REM[k]] : 0; o[REM[k]] = t ? (C['on.' + k] ? num(C[k]) : 0) : was === undefined || was === null ? +AL0[k] : +was; }); return o; }
    if (src === 'task') return { rm_at: C['on.a.task'] ? v('a.task') : '' };
    if (src === 'fuel') {
      ks.forEach(function (k) {
        var b = k.replace(/^on\./, ''); if (RM[b]) { o[RM[b]] = C['on.' + b] ? v(b) : ''; return; } if (k === 'f.st' || k === 'f.wh') { var p = pt(v(k)), w = k === 'f.st' ? 'st' : 'wh'; o[w + '_lat'] = p ? p[0] : null; o[w + '_lng'] = p ? p[1] : null; return; }
        if (k === 'f.rate') o.rate = v(k) ? num(v(k)) : null; else if (/^f\.(rad|end|due)$/.test(k)) o[FU[k]] = num(v(k)); else if (FU[k]) o[FU[k]] = v(k);
      }); return o;
    }
    if (src === 'ppl') {                                     // คนที่ไม่ไปแล้ว = ปิดใช้งาน ไม่ลบ ชื่อบนเอกสารกับรายการเดิมยังอยู่
      var L = arr(now.people).map(function (p) { return { emp: p.emp, kind: p.kind, fname: str(p.fname), code: str(p.code), pos: str(p.pos), active: p.active !== false }; });
      ks.forEach(function (k) { var e = k.slice(7), p = L.filter(function (x) { return x.emp === e; })[0]; if (!C[k]) { if (p) p.active = false; return; } if (!p) L.push(p = { emp: e, kind: '', fname: '', code: '', pos: '' }); p.kind = C[k]; p.active = true; }); return L;
    }
    if (src === 'boss') {
      var ids = arr(now.boss).map(function (b) { return b.user_id; }), P = people(D || {});
      ks.forEach(function (k) { var p = P.filter(function (x) { return x.id === k.slice(6); })[0]; if (!p) return; ids = ids.filter(function (x) { return x !== p.uid; }); if (C[k]) ids.push(p.uid); }); return ids;
    }
    if (src === 'skill') {                                   // now = ก้อนดิบ ทักษะกับของรางวัลในก้อนเดียวกันต้องไม่หาย
      var s = JSON.parse(JSON.stringify(now)), a = s.auto, hide = arr(s.hide).slice();
      ks.forEach(function (k) { if (k === 'p.on') a.on = C[k]; else if (k === 'p.start') a.start = v(k); else if (PTS[k]) a[PTS[k]] = num(C[k]); else if (k === 'p.team') a.team.on = C[k]; else if (k === 'p.tpts') a.team.pts = num(C[k]); else if (k === 'p.tpct') a.team.pct = num(C[k]); else if (k.indexOf('w.pts.') === 0) { var e = k.slice(6); hide = hide.filter(function (x) { return x !== e; }); if (!C[k]) hide.push(e); } });
      s.hide = hide; return s;
    }
    if (src === 'proof') return G.TeamKpiProof.packOf(now, ks.reduce(function (p, k) { p[k.slice(2)] = k === 'v.from' ? v(k) : v(k) === '' ? null : num(v(k)); return p; }, {}));      // เรื่องที่กดแก้แล้วในก้อนเดียวกันต้องไม่หาย
    if (src === 'kpi') {
      var K = G.TeamKpi, N = {}, x = K.cfgOf(now), r = { t: x.t, cut: has('g.cut') ? v('g.cut') : x.cut, added: x.added }, f = D.kpiFrom, goal = ks.some(function (k) { return k !== 'g.cut'; });
      if (goal) { Object.keys(x.t).forEach(function (q) { var c = K.tg(x.t, q, f); N[q] = q === 'load' ? { lo: has('g.lo') ? num(C['g.lo']) : c.lo, hi: has('g.hi') ? num(C['g.hi']) : c.hi } : { v: has('g.' + q) ? (v('g.' + q) === '' ? null : num(C['g.' + q])) : c.v }; }); r.t = K.setGoals(x.t, f, N); }
      if (x.base) r.base = x.base; return r;
    }
    return null;
  }

  /* ══ อ่านเป็นคำ ══ */
  function say(k, C, F) {
    var x = F[k], v = C[k]; if (!x || v === undefined) return ''; if (x.ty === 'sw') return v ? 'เปิด' : 'ปิด';
    if (x.ty === 'sel' || x.ty === 'seg') return str((x.opt.filter(function (o) { return String(o[0]) === String(v); })[0] || ['', str(v)])[1]);
    if (AL.indexOf(k) >= 0) return C['on.' + k] ? x.pre + ' ' + v + (x.u ? ' ' + x.u : '') : 'ปิด'; if (v === '') return 'ยังไม่ตั้ง';
    if (x.ty === 'date') return dth(v); return (x.ty === 'num' && !isNaN(num(v)) ? nf(num(v)) : v) + (x.u ? ' ' + x.u : '');
  }
  /** แก้อะไรเป็นอะไร — ใช้ทั้งแถบบันทึกและรายการแก้ล่าสุด · short = ไม่ใส่เนื้อของช่องข้อความยาว (อีเมล ลิงก์ พิกัด) */
  function what(k, S, C, F, short) {
    var x = F[k]; if (!x) return ''; if (k.slice(0, 3) === 'on.') return 'เตือน ' + x.t + ' ' + (C[k] ? 'เปิด' : 'ปิด'); if (x.ty === 'sw') return x.t + ' ' + (C[k] ? 'เปิด' : 'ปิด'); if (short && (x.ty === 'text' || x.ty === 'gps')) return NAME[x.sec] + ' แก้' + x.t;
    var p = function (B) { var v = B[k]; return v === '' && x.ty !== 'sel' ? 'ว่าง' : x.ty === 'sel' || x.ty === 'date' ? say(k, B, F) : str(v); }; return x.t + ' ' + p(S) + ' เป็น ' + p(C);
  }
  /** รถออกเช้าแต่รับไฟล์ถึงบ่าย = ของที่รับวันนี้ไปกับรถพรุ่งนี้เช้า ไม่ใช่ตั้งผิด (กติกาเดียวกับ ScanCore.eve) */
  function eve(a, b) { return !!a && !!b && b < '12:00' && b < a; }
  function carSt(i, C) { var a = C['cut.' + i], b = C['car.' + i]; return !b ? ['w', 'ยังไม่ตั้งเวลารถ'] : eve(a, b) ? ['g', 'ไปกับรถพรุ่งนี้เช้า'] : a && a >= b ? ['w', 'ตัดรอบหลังรถออก'] : !a ? ['', 'ไม่เตือนเรื่องไฟล์'] : ['g', 'ใช้ได้']; }

  /* ══ ต้องดู ══ [ช่องที่ต้องไปแก้, หัวข้อ, ผลของมัน, ปุ่ม, หมวด] — ขึ้นเมื่อขาดหรือขัดกันจริง ดูจากค่าที่กำลังแก้ด้วย แก้แล้วหายทันที */
  var STALE = 36 * 36e5;
  function needs(D, C, now) {
    var o = [], n = now || Date.now();
    if (C['car.0'] !== undefined) CARS.forEach(function (c, i) { var a = C['cut.' + i], b = C['car.' + i]; if (!b) o.push(['car.' + i, c + ' ยังไม่ตั้งเวลารถออก', 'ภาพรวมเลยบอกไม่ได้ว่าจะทันรถไหม', 'ตั้งเวลา', 'ship']); else if (a && a >= b && !eve(a, b)) o.push(['cut.' + i, c + ' ตัดรอบ ' + a + ' แต่รถออก ' + b, 'เตือนไฟล์ยังไม่มาจะดังหลังรถออกไปแล้ว', 'แก้เวลา', 'ship']); });
    if (D.remind === null && !C['on.a.end'] && !C['on.a.late'] && !C['on.a.ot']) o.push(['a.end', 'เตือนปิดกะยังไม่เปิดใช้', 'ลืมปิดกะแล้วไม่มีใครรู้', 'เปิดเตือน', 'alert']);
    if (C.mto !== undefined && !C.mto.trim()) o.push(['mto', 'อีเมลสรุปรายวันยังไม่มีผู้รับ', 'ตอนนี้ต้องพิมพ์ผู้รับเองทุกวัน', 'ใส่อีเมล', 'mail']);
    if (ok(D.fuel) && arr(D.fuel.people).some(function (p) { return p.active !== false; })) { var miss = [['f.name', 'ชื่อปั๊ม'], ['f.s1', 'หัวหน้า Outbound'], ['f.s2', 'หัวหน้า Transport']].filter(function (x) { return !str(C[x[0]]).trim(); }); if (miss.length) o.push([miss[0][0], 'ใบเติมน้ำมันยังขาด' + miss.map(function (x) { return ' ' + x[1]; }).join(''), 'ใบที่พิมพ์ส่ง HR จะเว้นว่างตรงนั้น', 'ใส่ชื่อ', 'fuel']); }
    if (D.backup !== undefined && !(isObj(D.backup) && D.backup.err)) { var b = D.backup; if (!b || !b.used) o.push(['act.1', 'ยังไม่ได้สำรองข้อมูลทุกคืน', 'ถ้าข้อมูลหายจะกู้กลับไม่ได้', 'ดู', 'back']); else if (n - Date.parse(b.used) > STALE) o.push(['act.1', 'สำรองข้อมูลทุกคืนหยุดไปแล้ว', 'ครั้งล่าสุด ' + when(b.used, n), 'ดู', 'back']); }
    return o;
  }
  /** วันนี้ 08:12 · เมื่อวาน 15:40 · 30 ธ.ค. (เวลาไทย) */
  function when(t, now) {
    var a = Date.parse(t); if (typeof t === 'number') a = t; if (isNaN(a)) return ''; var day = function (ms) { return new Date(ms + 7 * 36e5).toISOString().slice(0, 10); }, n = now || Date.now(), d = day(a), hm = new Date(a + 7 * 36e5).toISOString().slice(11, 16);
    return d === day(n) ? 'วันนี้ ' + hm : d === day(n - 864e5) ? 'เมื่อวาน ' + hm : d.slice(0, 4) === day(n).slice(0, 4) || n - a < 180 * 864e5 ? dd(d) : dth(d);
  }

  /* ══ เรื่องที่แก้ในหน้าของมันเอง ══ บอกค่าปัจจุบัน แล้วมีปุ่มเปิดไปตรงนั้น */
  function away(D) {
    var R = isObj(D.roster) ? D.roster : {}, W = G.WmsShifts, Q = G.RosterCalc, t = D.today, sh = '', per = null;
    try { sh = W.order(R.shiftDefs, t).map(function (id) { var s = W.shift(R.shiftDefs, t, id); return s.name.replace(/^กะ/, '') + ' ' + s.start + '–' + s.end; }).join(' '); } catch (e) { /* ยังไม่มีข้อมูลกะ */ }
    try { per = Array.isArray(R.periods) ? Q.perAt(R, t) : null; } catch (e) { per = null; }
    var nx = function (list, a, z) { return arr(list).filter(function (x) { return x && DATE.test(x[a] || '') && (x[z] || x[a]) >= t; }).sort(function (x, y) { return x[a] < y[a] ? -1 : 1; })[0]; }, h = nx(R.holidays, 'date', 'date'), p = nx(R.events, 'from', 'to');
    var s = ok(D.skill) ? D.skill : null, on = function (l) { return arr(l).filter(function (x) { return x.on !== false; }).length; }, team = ok(D.members) ? arr(D.members).filter(function (m) { return m.active; }).length : 0;
    return [
      { id: 'go.time', sec: 'shift', t: 'เวลาเข้า-เลิกกะ', v: sh, to: 'roster/#shifts', at: 'ตารางกะ', kw: 'shift กะเช้า กะบ่าย เวลางาน' }, { id: 'go.per', sec: 'shift', t: 'คาบเปลี่ยนกะ', v: per ? 'คาบนี้ถึง ' + dd(per.endS) : '', to: 'roster/#periods', at: 'ตารางกะ', kw: 'กลุ่ม A B สลับกะ' },
      { id: 'go.hol', sec: 'shift', t: 'วันหยุดพิเศษ', v: h ? 'ถัดไป ' + dd(h.date) + (h.name ? ' ' + h.name : '') : 'ยังไม่มีวันหยุดข้างหน้า', to: 'roster/#holidays', at: 'ตารางกะ', kw: 'นักขัตฤกษ์ หยุด' }, { id: 'go.ev', sec: 'shift', t: 'โปรและกิจกรรมบริษัท', v: p ? 'ถัดไป ' + dd(p.from) + ' ' + str(p.name) : 'ยังไม่มีข้างหน้า', to: 'roster/', at: 'ตารางกะ', kw: 'promo โปรโมชั่น' },
      { id: 'go.why', sec: 'shift', t: 'ตัวเลือกช่องเหตุผลในชีต HR', v: arr(R.hrWhy).length + ' ตัวเลือก', to: 'roster/', at: 'ตารางกะ', kw: 'hr' },
      { id: 'go.team', sec: 'people', t: 'เพิ่มคน อนุมัติ รีเซ็ตรหัส', v: team ? 'ในทีม ' + team + ' คน' : '', to: '#team', at: 'สมาชิกทีม', kw: 'สิทธิ์ สมัคร รหัสผ่าน password โลจิส เมนู' }, { id: 'go.doc', sec: 'people', t: 'ชื่อและรหัสบนใบเติมน้ำมัน', v: 'ชื่อ-สกุล รหัส ตำแหน่ง', to: 'fuel/#set', at: 'เติมน้ำมัน', kw: 'คนเติมน้ำมัน พนักงาน เอกสาร' },
      { id: 'go.shop', sec: 'pts', t: 'ของรางวัล', v: s ? on(s.rewards) + ' อย่าง' : '', to: 'skill/shop.html#manage', at: 'ร้านแลกแต้ม', kw: 'shop รูป ราคา จำนวน' }, { id: 'go.skill', sec: 'pts', t: 'ทักษะและเช็กลิสต์', v: s ? on(s.skills) + ' ทักษะ' : '', to: 'skill/#setup', at: 'พาสปอร์ตทักษะ', kw: 'skill แต้มต่อระดับ แต้มพิเศษ แสตมป์ เป้าทีม' },
      { id: 'go.bar', sec: 'ship', t: 'บาร์โค้ดที่จับคู่แล้ว', v: D.bars === undefined ? '' : D.bars + ' ตัว', to: 'scan/#set', at: 'ยิงตรวจสินค้า', kw: 'barcode' }, { id: 'go.item', sec: 'ship', t: 'รายชื่อสินค้า', v: 'วางไฟล์จาก ERP กันรหัสผิดในไฟล์งาน', to: 'items/', at: 'สินค้า', kw: 'sku master' }, { id: 'go.pick', sec: 'ship', t: 'กลยุทธ์หยิบของ', v: 'สินค้ากลุ่มไหนออกใบหยิบด้วยกัน', to: 'pick/', at: 'หยิบของ', kw: 'ใบหยิบ ตัวกรอง filter wave' },
    ];
  }
  var ACTS = [['act.1', 'สำรองไป Google Drive ทุกคืน', 'backup สำรอง drive'], ['act.0', 'ดาวน์โหลดไฟล์สำรอง', 'backup สำรอง โหลด'], ['act.2', 'กู้ข้อมูลและของที่ทำครั้งเดียว', 'กู้ restore ยกข้อมูล รหัสสำรอง']];

  /** ข้อความเล็กใต้ชื่อหมวด */
  function sum(id, D, C, now) {
    var n, g;
    switch (id) {
      case 'need': n = needs(D, C, now).length; return n ? n + ' เรื่อง' : 'ตั้งครบแล้ว';
      case 'ship': return 'เวลารถ กล่อง ประวัติ';
      case 'shift': g = away(D)[0].v; return g ? g.replace(/–\d\d:\d\d/g, '') : 'เวลากะ คาบ วันหยุด';
      case 'fuel': if (C['f.due'] === undefined) return ''; n = Object.keys(C).filter(function (k) { return k.indexOf('w.fuel.') === 0 && C[k]; }).length; return n + ' คน ส่ง HR วันที่ ' + C['f.due'];
      case 'mail': if (C.mto === undefined) return ''; n = mails(C.mto).length; return n ? 'ถึง ' + n + ' คน' : 'ยังไม่มีผู้รับ';
      case 'people': n = people(D).length; return n ? n + ' คน' : '';
      case 'alert': g = AL.filter(function (k) { return C['on.' + k] !== undefined; }); return g.length ? 'เปิด ' + g.filter(function (k) { return C['on.' + k]; }).length + ' จาก ' + AL.length + ' เรื่อง' : '';
      case 'pts': return C['p.on'] === undefined ? '' : C['p.on'] ? 'เปิดอยู่ งบ ' + nf(num(C['p.budget']) || 0) + ' บาท' : 'ปิดอยู่';
      case 'goal': return C['g.lo'] === undefined ? '' : 'วันละ ' + C['g.lo'] + '–' + C['g.hi'] + ' ต่อคน';
      case 'link': return ok(D.links) ? 'เปิด ' + LINKS.filter(function (l) { return ok(D.links[l.k]) && D.links[l.k].at; }).length + ' จาก ' + LINKS.length + ' ลิงก์' : '';
      case 'dev': return C['dev.name'] || 'สีหน้าจอ เสียง เตือน';
      case 'back': return ok(D.backup) && D.backup.used ? 'ล่าสุด ' + when(D.backup.used, now) : D.backup === null ? 'ยังไม่ได้ตั้ง' : '';
    }
    return '';
  }

  /* ══ หา ══ ตรงชื่อมาก่อนตรงคำค้นเพิ่ม · row = ไปที่แถวไหน */
  function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ' ').trim(); }
  function hits(q, D, C, M) {
    var w = norm(q).split(' ').filter(Boolean), o = []; if (!w.length) return o;
    var add = function (t, s, v, sec, row) { var a = norm(t), b = norm([t, s, NAME[sec]].join(' ')); if (w.every(function (x) { return b.indexOf(x) >= 0; })) o.push({ t: t, v: str(v), sec: sec, row: row, r: w.every(function (x) { return a.indexOf(x) >= 0; }) ? 0 : 1 }); };
    M.ORD.forEach(function (k) { var x = M.F[k]; if (!x.hide && C[k] !== undefined && !(x.on && !C[x.on])) add(x.t, [x.kw, x.h, x.who, x.g].join(' '), say(k, C, M.F), x.sec, k); });
    LINKS.forEach(function (l) { var s = ok(D.links) && D.links[l.k]; add(l.t, 'ลิงก์ link แชร์ คนนอก ' + l.s, ok(D.links) ? (ok(s) && s.at ? 'เปิด' : 'ปิด') : '', 'link', 'lk.' + l.k); });
    away(D).forEach(function (g) { add(g.t, g.v + ' ' + g.at + ' ' + g.kw, g.v, g.sec, g.id); });
    people(D).forEach(function (p) { add(p.name, p.full + ' ' + (ROLE[p.role] || '') + ' คน แต้ม น้ำมัน', ROLE[p.role] || 'ยังไม่มีบัญชี', 'people', 'w.' + p.id); });
    ACTS.forEach(function (a) { add(a[1], a[2], '', 'back', a[0]); });
    return o.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0].r - b[0].r || a[1] - b[1]; }).map(function (x) { return x[0]; }).slice(0, 14);
  }

  G.SetupCore = { CARS: CARS, SEC: SEC, NAME: NAME, USES: USES, AL: AL, LINKS: LINKS, ROLE: ROLE, ok: ok, fields: fields, read: read, people: people, check: check, pack: pack, say: say, what: what, carSt: carSt, eve: eve, needs: needs, sum: sum, hits: hits, away: away, when: when, norm: norm, mth: mth, nextM: nextM, dd: dd, dth: dth, nf: nf };
})(typeof window !== 'undefined' ? window : globalThis);
