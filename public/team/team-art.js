/**
 * team-art.js — รูปของแอปทีม (public/team/art/*.webp · ทำจาก Higgsfield ใช้น้องกล่องตัวเดิมเป็นแบบ)
 *
 * ทุกรูปเป็นของประดับ — โหลดไม่ขึ้นก็ซ่อนตัวเอง (หรือใช้รูปเดิมแทน) หน้ายังใช้ได้เหมือนเดิม
 * หน้าทำงานยังแน่นแบบ Excel: รูปอยู่ที่หน้าว่าง หัวหน้า สถานะ หน้าคนนอก และรูปส่ง LINE เท่านั้น
 *
 * TeamArt.url(name)              ที่อยู่รูป art/<name>.webp (นับจากที่อยู่ของไฟล์นี้ ใช้ได้ทุกหน้า)
 * TeamArt.img(name, cls, fb)     <img> — fb = รูปเดิมถ้าโหลดไม่ขึ้น ไม่ส่งก็ลบตัวเองทิ้ง
 * TeamArt.empty(name, html)      กล่องหน้าว่าง: รูปน้องกล่อง + ข้อความ
 * TeamArt.medal(acc, partial)    เหรียญความแม่นยำ (ส่งถูก) — ข้อมูลยังไม่ครบไม่ได้เหรียญ
 * TeamArt.load(src)              โหลดรูปไว้วาดลง canvas (ไม่ขึ้นใน 4 วิ = null)
 * TeamArt.band(c, im, x, y, w, h) แถบหัวรูปส่ง LINE — คืนความกว้างของรูปที่วาด
 * TeamArt.tabIcons(doc, page)    รูปหน้าชื่อแท็บแทน emoji (TABS) — โหลดไฟล์นี้แล้วทำเอง
 * TeamArt.btnIcons(root)         รูปหน้าปุ่มแทน emoji (BTNS) — ปุ่มที่หน้าวาดใหม่ก็ได้รูปเอง
 * TeamArt.itemImg(name, kind)    รูปของในคลังของใช้ตามชนิด · skillArt(id) / rewardArt(id) แสตมป์ทักษะ / ของรางวัล
 * TeamArt.pickImg(kind, id)     รูปบนปุ่มเลือก — kind: rs ติดเพราะ · et ผิดแบบไหน · ew เกิดตอน · lv ลา / ขาด / สาย / OT
 * TeamArt.taskArt(t) / taskImg(t) รูปงานหัวหน้าแทน emoji (หัวหน้าเปลี่ยน emoji เอง = ใช้ของหัวหน้า)
 * TeamArt.mineImg(av, pose)      น้องกล่องของฉันตาม avatar ที่เลือก — pose: hello / party / sleep · mascot(im, av) = เปลี่ยนรูปทักทายที่อยู่ในหน้าแล้ว
 * TeamArt.season(t)              ช่วงเทศกาล 'ny' | 'cny' | 'songkran' | 'loy' ('' = วันปกติ) — url() / seasonImgs() ใช้รูปชุดนั้นเอง
 */
(function (G) {
  var doc = G.document;
  var script = doc && doc.currentScript;
  var BASE = script && script.src ? new URL('art/', script.src).href : 'art/';

  /** รูปทั้งหมดของแอป — เทสต์เช็คว่าไฟล์มีจริงทุกชื่อ */
  var NAMES = [
    'ic-roster', 'ic-shiftlog', 'ic-today', 'ic-team', 'ic-setup',
    'empty-periods', 'empty-people', 'empty-holidays', 'empty-log', 'empty-month', 'empty-ot', 'empty-problem', 'err-clean',
    'st-saved', 'st-offline', 'st-sync', 'st-locked',
    'badge-gold', 'badge-silver', 'badge-bronze',
    'hr-banner', 'logis-banner', 'line-week', 'line-month',
    // คลังของใช้ (store/)
    'ic-store', 'st-count', 'st-counted', 'st-delivery', 'st-reorder', 'st-promo', 'st-cpo-wait', 'empty-shelf', 'empty-tools', 'empty-po',
    // ไอคอนแท็บ (TABS ด้านล่าง)
    'tab-leave', 'tab-cycle', 'tab-clock', 'tab-holiday', 'tab-kpi', 'tab-day', 'tab-chart', 'tab-target', 'tab-report', 'tab-megaphone',
    'tab-move', 'tab-tools', 'tab-cart', 'tab-history', 'tab-medal', 'tab-points', 'tab-gift', 'tab-week', 'tab-fuel', 'tab-list', 'tab-print', 'tab-people',
    // ไอคอนปุ่ม (BTNS ด้านล่าง)
    'btn-camera', 'btn-copy', 'btn-finish', 'btn-bell', 'btn-link', 'btn-shield', 'btn-ot', 'btn-share', 'btn-eye', 'btn-box',
    'btn-write', 'btn-cloud', 'btn-pin', 'btn-key', 'btn-location', 'btn-palette', 'btn-auto', 'btn-calc', 'btn-qr',
    // คลังของใช้ — รูปตามชนิดของ (itemArt)
    'item-bag', 'item-bubble', 'item-tape', 'item-film', 'item-label', 'item-strap',
    'eq-cctv', 'eq-pc', 'eq-monitor', 'eq-pda', 'eq-scanner',
    // พาสปอร์ตทักษะ — แสตมป์ทักษะ (sk-<id>) + ของรางวัล (rw-<id>)
    'sk-pick', 'sk-packL', 'sk-packS', 'sk-qcS', 'sk-qcL', 'sk-key', 'sk-check', 'sk-print',
    'rw-water', 'rw-snack', 'rw-meal',
    // แสตมป์ความสำเร็จของทีม (แท็บรายงาน · หน้าวันนี้ของพนักงาน · พาสปอร์ตทักษะ)
    'ach-acc7', 'ach-acc30', 'ach-acc100', 'ach-closeall', 'ach-record', 'ach-ontime', 'ach-clear', 'ach-skill',
    // ส่งมอบด่วน (pickup/): ตัวอย่างรูปที่ต้องถ่าย pk-<ช่องรูป> · แอปขนส่ง / ลูกค้ารับเอง · เซ็นบนจอ — เติมน้ำมัน (fuel/): ถึงปั๊ม · กลับถึงคลัง
    'ic-pickup', 'pk-car', 'pk-boxes', 'pk-load', 'pk-rider', 'pk-self', 'pk-sign', 'ic-fuel', 'fuel-at', 'fuel-back',
    // น้องกล่องบอกสถานะ
    'mood-offline', 'mood-error', 'mood-notfound', 'mood-party', 'mood-sleep', 'mood-search',
    // น้องกล่องโตตามแต้ม 10 ขั้น (team-grow.js)
    'gr-01', 'gr-02', 'gr-03', 'gr-04', 'gr-05', 'gr-06', 'gr-07', 'gr-08', 'gr-09', 'gr-10',
    // การ์ดขอบคุณส่ง LINE cd-<แบบ> (announce/card.js) · รูปหัวประกาศ an-<เรื่อง> (announce/announce.js HEADS)
    'cd-promo', 'cd-birthday', 'cd-welcome', 'cd-accurate', 'cd-ot', 'cd-fast', 'cd-help', 'cd-star', 'cd-farewell', 'cd-getwell', 'cd-rest', 'cd-congrats',
    'an-promo', 'an-meeting', 'an-shift', 'an-holiday', 'an-wrong', 'an-safety', 'an-train', 'an-urgent', 'an-count', 'an-clean', 'an-party', 'an-system',
  ];

  /* น้องกล่องของฉัน: avatar ที่เลือก (av-01 … av-16 · team-shell.js) แทนน้องกล่องสีม่วงในหน้าวันนี้
     ทักทาย = รูป avatar เอง · ฉลอง / นอน = av-xx-party / av-xx-sleep · ยังไม่เลือก = ชุดเดิม (แต่งตัวตามเดือน / เทศกาล) */
  var POSES = { hello: 'mascot-hello', party: 'mood-party', sleep: 'mood-sleep' };
  function avOk(a) { return typeof a === 'string' && /^av-(0[1-9]|1[0-6])$/.test(a); }
  function mine(avatar, pose) { return !avOk(avatar) ? POSES[pose] || '' : pose === 'hello' ? avatar : POSES[pose] ? avatar + '-' + pose : ''; }
  for (var av = 1; av <= 16; av++) ['party', 'sleep'].forEach(function (p) { NAMES.push(mine('av-' + ('0' + av).slice(-2), p)); });

  /* ปุ่มเลือกในสมุดกะ / หน้าวันนี้ + ช่องสรุปการลา — รูป = <ชนิด>-<รหัสตัวเลือก> (at_in → rs-at-in)
     รหัสที่ไม่อยู่ในรายการ (อื่น ๆ / ไม่รู้ / ที่เพิ่มทีหลัง) = มีแต่ตัวหนังสือเหมือนเดิม */
  var PICK = {
    rs: ['out', 'reserved', 'damaged', 'nosku', 'convert', 'at_in', 'at_qa', 'at_acc', 'at_return', 'split', 'box', 'item', 'gift', 'nolabel', 'carrier'],
    et: ['item', 'size', 'qty', 'label', 'pack'],
    ew: ['pick', 'pack', 'label', 'load', 'data'],
    lv: ['SL', 'PL', 'VL', 'AB', 'late', 'ot'],
  };
  function pickArt(kind, id) { return PICK[kind] && PICK[kind].indexOf(id) >= 0 ? kind + '-' + id.toLowerCase().replace(/_/g, '-') : ''; }
  Object.keys(PICK).forEach(function (k) { PICK[k].forEach(function (id) { NAMES.push(pickArt(k, id)); }); });

  /* งานหัวหน้า — id + emoji ที่ตั้งไว้แต่แรก (team-tasks.js DEFAULTS) · หัวหน้าเปลี่ยน emoji แล้ว = ใช้ emoji นั้น */
  var TASKS = { ship: '📦', kpi: '📊', box: '📅', supply: '🧰', party: '🎉', period: '🔄', food: '🍱', brief: '📣', fuelspot: '🎲', fuelhr: '⛽' };
  Object.keys(TASKS).forEach(function (id) { NAMES.push('tk-' + id); });
  function taskArt(t) { return t && Object.prototype.hasOwnProperty.call(TASKS, t.id) && t.icon === TASKS[t.id] ? 'tk-' + t.id : ''; }

  /* เทศกาล: รูปในรายการนี้ใช้ชุดของเทศกาล (<ชื่อ>-<รหัส>) แทนเอง ไม่ต้องแก้หน้าไหน
     — url() ให้ที่อยู่รูปของเทศกาล · <img src=".../art/mascot-hello.webp"> ที่เขียนไว้ในหน้า seasonImgs() เปลี่ยนให้
     รูปเทศกาลโหลดไม่ขึ้น = กลับไปรูปเดิม · คลิปต้อนรับ intro-<รหัส> อยู่ที่ introClip() ในหน้าแรก */
  var SEASON = ['login-morning', 'login-evening', 'login-night', 'line-week', 'line-month', 'mascot-hello'];
  var SEASONS = ['ny', 'cny', 'songkran', 'loy'];
  SEASONS.forEach(function (k) { SEASON.forEach(function (n) { NAMES.push(n + '-' + k); }); });
  var SEASON_RE = /(?:^|\/)art\/(login-morning|login-evening|login-night|line-week|line-month|mascot-hello)\.webp$/;
  /* ตรุษจีน (วันเที่ยว) กับลอยกระทง เลื่อนทุกปี — ใช้ 3 วันก่อนถึง 1 วันหลัง · ปีที่ไม่มีในตาราง = ไม่เปลี่ยนรูป (เติมปีต่อไปที่นี่)
     ลอยกระทงบางปฏิทินคลาดกันวันเดียว (2027: 13 / 14 พ.ย. · 2030: 10 / 11 พ.ย.) ช่วงนี้ครอบทั้งสองวัน */
  var MOVING = {
    cny: ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23'],
    loy: ['2027-11-13', '2028-11-02', '2029-11-21', '2030-11-10'],
  };
  function newYear(t) {
    t = t || new Date();
    var m = t.getMonth(), d = t.getDate();
    return (m === 11 && d >= 25) || (m === 0 && d <= 5);
  }
  /** ปีใหม่ 25 ธ.ค.–5 ม.ค. · สงกรานต์ 10–16 เม.ย. · ตรุษจีน / ลอยกระทง ตาม MOVING */
  function season(t) {
    t = t || new Date();
    if (newYear(t)) return 'ny';
    if (t.getMonth() === 3 && t.getDate() >= 10 && t.getDate() <= 16) return 'songkran';
    var day = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
    for (var k in MOVING) for (var i = 0; i < MOVING[k].length; i++) {
      var n = (day - Date.parse(MOVING[k][i])) / 864e5;
      if (n >= -3 && n <= 1) return k;
    }
    return '';
  }
  /* ภาพประจำเดือน <ชื่อ>-m01 … -m12 (น้องกล่องแต่งตัวตามเดือน) — ช่วงเทศกาลใช้ชุดเทศกาลก่อน */
  var MONTHLY = ['mascot-hello', 'line-month'];
  function mon(t) { return 'm' + ('0' + ((t || new Date()).getMonth() + 1)).slice(-2); }
  MONTHLY.forEach(function (n) { for (var i = 0; i < 12; i++) NAMES.push(n + '-' + mon(new Date(2027, i, 1))); });
  function seasonal(name, t) {
    var k = SEASON.indexOf(name) >= 0 ? season(t) || (MONTHLY.indexOf(name) >= 0 ? mon(t) : '') : '';
    return k ? name + '-' + k : name;
  }

  /* คลังของใช้ — รูปตามชนิดของ: อุปกรณ์ดูรหัสชนิด (store.js EQ_TYPES) ของใช้ดูคำในชื่อ / หมวด
     ของใหม่ที่ชื่อเข้าชนิดก็ได้รูปเอง · ไม่เข้าชนิดไหน (แท็บเล็ต วิทยุ รถเข็น ฯลฯ) = ไม่มีรูป */
  var EQ_ART = { CAM: 'eq-cctv', COM: 'eq-pc', MON: 'eq-monitor', PDA: 'eq-pda', PRT: 'tab-print', SCN: 'eq-scanner' };
  var ITEM_ART = [
    [/bubble|บับเบิ้ล|บั๊บเบิ้ล|กันกระแทก/i, 'item-bubble'],
    [/stretch|strecth|ฟิล์ม|film/i, 'item-film'],
    [/tape|เทป/i, 'item-tape'],
    [/label|ลาเบล|สติ๊?กเกอร์|ฉลาก/i, 'item-label'],
    [/สายรัด|strap/i, 'item-strap'],
    [/ถุง|ซอง|\bbags?\b/i, 'item-bag'],
    [/cctv|กล้อง/i, 'eq-cctv'],
    [/\bpda\b/i, 'eq-pda'],
    [/สแกน|scanner/i, 'eq-scanner'],
    [/เครื่องพิมพ์|ปริ้น|printer/i, 'tab-print'],
    [/จอ|monitor/i, 'eq-monitor'],
    [/คอมพิวเตอร์|computer/i, 'eq-pc'],
    [/กล่อง|บรรจุภัณฑ์|carton|\bbox/i, 'btn-box'],
  ];
  /** ชื่อรูปของของในคลัง · kind = รหัสชนิดอุปกรณ์ หรือหมวดของใช้ · ไม่มีรูป = '' */
  function itemArt(name, kind) {
    if (kind && EQ_ART[kind]) return EQ_ART[kind];
    var s = (name || '') + ' ' + (kind || '');
    for (var i = 0; i < ITEM_ART.length; i++) if (ITEM_ART[i][0].test(s)) return ITEM_ART[i][1];
    return '';
  }

  /* พาสปอร์ตทักษะ — id ทักษะ / ของรางวัลที่หัวหน้าตกลงไว้ (skill.js DEFAULTS) · ทักษะ / ของที่เพิ่มเอง = ไม่มีรูป */
  var SKILL_ART = ['pick', 'packL', 'packS', 'qcS', 'qcL', 'key', 'check', 'print'];
  var REWARD_ART = ['water', 'snack', 'meal'];
  function skillArt(id) { return SKILL_ART.indexOf(id) >= 0 ? 'sk-' + id : ''; }
  function rewardArt(id) { return REWARD_ART.indexOf(id) >= 0 ? 'rw-' + id : ''; }

  /* ไอคอนปุ่ม — emoji ตัวแรกของปุ่ม / ลิงก์ → รูป (emoji เดียวกันได้รูปเดียวกันทุกหน้า)
     ไม่อยู่ในรายการ = คงเป็นตัวอักษร: เครื่องหมาย ✕ ✓ ⬇ ✎ และ 🎉 🔢 🔒 (รูปเดิมเป็นน้องกล่องทั้งตัว เล็กแล้วดูไม่ออก) */
  var BTNS = {
    '📷': 'btn-camera', '📋': 'btn-copy', '🏁': 'btn-finish', '🔔': 'btn-bell', '🔗': 'btn-link', '🛡': 'btn-shield',
    '⏱': 'btn-ot', '📤': 'btn-share', '👁': 'btn-eye', '📦': 'btn-box', '📝': 'btn-write', '☁': 'btn-cloud',
    '📌': 'btn-pin', '🔑': 'btn-key', '📍': 'btn-location', '🎨': 'btn-palette', '⚡': 'btn-auto', '🧮': 'btn-calc', '🏷': 'btn-qr',
    // ใช้รูปแท็บ / รูปหน้าที่มีอยู่
    '🖨': 'tab-print', '🔄': 'tab-cycle', '🛒': 'tab-cart', '🎯': 'tab-target', '📊': 'tab-chart', '📄': 'tab-report',
    '🏅': 'tab-medal', '🎖': 'tab-medal', '⚙': 'ic-setup', '🕘': 'tab-history', '♻': 'tab-history', '📥': 'tab-move',
    '📅': 'ic-roster', '👥': 'tab-people', '🎁': 'tab-gift', '⏰': 'tab-clock', '🏖': 'tab-holiday', '📓': 'ic-shiftlog',
    '📣': 'tab-megaphone', '📒': 'tab-points', '🔧': 'tab-tools', '🛵': 'pk-rider',
  };

  /* ไอคอนแท็บ — แทน emoji หน้าชื่อแท็บ (.mod-tab[data-page]) ทุกหน้าของแอปทีม
     หน้า = data-page ของ <script team-gate.js> · ชื่อแท็บ = data-page ของปุ่ม
     รูปโหลดไม่ขึ้นก็คืน emoji เดิม หน้าตาเหมือนก่อนเปลี่ยน */
  var TABS = {
    roster:   { schedule: 'ic-roster', employees: 'tab-people', leave: 'tab-leave', periods: 'tab-cycle', shifts: 'tab-clock', holidays: 'tab-holiday', kpi: 'tab-kpi' },
    shiftlog: { log: 'ic-shiftlog', day: 'tab-day', month: 'tab-chart', err: 'tab-target', rep: 'tab-report', req: 'tab-megaphone', load: 'tab-people' },
    store:    { stock: 'ic-store', move: 'tab-move', eq: 'tab-tools', order: 'tab-cart', log: 'tab-history', month: 'tab-chart' },
    skill:    { grid: 'tab-medal', log: 'tab-points', reward: 'tab-gift', week: 'tab-week', setup: 'ic-setup' },
    fuel:     { over: 'tab-fuel', list: 'tab-list', doc: 'tab-print', set: 'ic-setup', log: 'tab-history' },
  };
  /** emoji / สัญลักษณ์หน้าชื่อแท็บ (ตัดจนถึงตัวอักษรหรือตัวเลขตัวแรก) */
  var LEAD = /^\s*[^\s\p{L}\p{N}]+\s*/u;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /** t = วันที่ใช้ดูเทศกาล / เดือน (ไม่ส่ง = ตอนนี้) */
  function url(name, t) { return BASE + seasonal(name, t) + '.webp'; }

  /** <img> รูปของในคลัง (ไม่มีรูป = '') · cls 'lg' = รูปใหญ่ในรายการเบิกบนมือถือ */
  function itemImg(name, kind, cls) {
    var a = itemArt(name, kind);
    return a ? img(a, 'ta-item' + (cls ? ' ' + cls : '')) : '';
  }

  function img(name, cls, fallback) {
    var err = fallback ? "this.onerror=null;this.src='" + esc(fallback) + "'" : 'this.remove()';
    return '<img' + (cls ? ' class="' + esc(cls) + '"' : '') + ' src="' + esc(url(name)) + '" alt="" decoding="async" onerror="' + err + '">';
  }

  /** <img> น้องกล่องของฉันในท่านั้น — รูปของ avatar โหลดไม่ขึ้น = กลับเป็นน้องกล่องเดิม */
  function mineImg(avatar, pose, cls) { return img(mine(avatar, pose), cls, avOk(avatar) ? url(POSES[pose]) : ''); }

  /** รูปทักทายที่อยู่ในหน้าแล้ว → avatar ของฉัน ('' = น้องกล่องเดิมตามเดือน / เทศกาล)
   *  เปลี่ยนเป็น <img> ตัวใหม่ (onerror ของหน้ากลับมาครบ) · เหมือนเดิมอยู่แล้วไม่แตะ · คืน <img> ที่อยู่ในหน้าตอนนี้ */
  function mascot(im, avatar, t) {
    var a = avOk(avatar) ? avatar : '';
    if (!im || !im.parentNode || (im.getAttribute('data-av') || '') === a) return im;
    var n = im.cloneNode(false);
    n.classList.remove('img-gone');
    n.setAttribute('data-av', a);
    n.setAttribute('src', BASE + (a || POSES.hello) + '.webp');
    if (a) {
      var old = n.onerror;
      n.onerror = function () { n.onerror = old; n.src = url(POSES.hello, t); };
    } else seasonImgs(n, t);
    im.parentNode.replaceChild(n, im);
    return n;
  }

  /** <img> บนปุ่มเลือก (ไม่มีรูป = '') — ข้อความบนปุ่มยังอยู่ครบ รูปโหลดไม่ขึ้นก็แค่หายไป */
  function pickImg(kind, id) { var a = pickArt(kind, id); return a ? img(a, 'ta-pick') : ''; }

  /** ไอคอนงานหัวหน้า: รูป (โหลดไม่ขึ้น = กลับเป็น emoji เดิม) หรือ emoji ที่หัวหน้าตั้งเอง */
  function taskImg(t) {
    var a = taskArt(t);
    return a ? '<img class="ta-task" src="' + esc(url(a)) + '" alt="" decoding="async" onerror="this.replaceWith(\'' + TASKS[t.id] + '\')">' : esc(t && t.icon);
  }

  /** html = ข้อความที่หน้าเตรียมเอง (escape แล้ว) — บรรทัดแรกตัวหนาถ้าใส่ <b> */
  function empty(name, html, cls) {
    return '<div class="ta-empty' + (cls ? ' ' + esc(cls) : '') + '">' + img(name, 'ta-empty-art') + '<div class="ta-empty-t">' + html + '</div></div>';
  }

  /* เหรียญ: ส่งถูก ≥ 99.9% ทอง · ≥ 99.5% เงิน · ≥ 99% ทองแดง
     partial (ยังมีกะไม่ตอบ / วันไม่กรอกออเดอร์) ไม่ได้เหรียญ — ไปเติมช่องเหลืองก่อน ตัวเลขถึงเชื่อได้ */
  var MEDALS = [['gold', 99.9, 'ทอง'], ['silver', 99.5, 'เงิน'], ['bronze', 99, 'ทองแดง']];
  function medal(acc, partial) {
    if (typeof acc !== 'number' || isNaN(acc) || partial) return null;
    for (var i = 0; i < MEDALS.length; i++) {
      if (acc >= MEDALS[i][1]) return { id: MEDALS[i][0], min: MEDALS[i][1], label: MEDALS[i][2], img: 'badge-' + MEDALS[i][0] };
    }
    return null;
  }
  /** <img> เหรียญ + title บอกเกณฑ์ · ไม่ได้เหรียญ = '' */
  function medalImg(acc, partial, cls) {
    var m = medal(acc, partial);
    if (!m) return '';
    return img(m.img, cls || 'ta-medal').replace('<img ', '<img title="เหรียญ' + m.label + ' — ส่งถูก ' + m.min + '% ขึ้นไป" ');
  }

  function load(src, ms) {
    return new Promise(function (ok) {
      if (typeof G.Image !== 'function') return ok(null);
      var im = new G.Image(), t = setTimeout(function () { ok(null); }, ms || 4000);
      im.onload = function () { clearTimeout(t); ok(im.naturalWidth || im.width ? im : null); };
      im.onerror = function () { clearTimeout(t); ok(null); };
      im.src = src;
    });
  }

  /* แถบหัวรูป: รูปสูงเท่าแถบชิดซ้าย (น้องกล่องอยู่ซ้ายของรูป) ที่เหลือยืดคอลัมน์ขวาสุดของรูปต่อจนเต็ม
     — รูปมีพื้นไล่สีเรียบ ๆ ทางขวา ยืดต่อแล้วไม่เห็นรอยต่อ ไม่ต้องอ่านสีพิกเซล */
  function band(c, im, x, y, w, h) {
    var iw = Math.min(w, Math.round(h * im.width / im.height));
    c.drawImage(im, x, y, iw, h);
    if (w > iw) c.drawImage(im, im.width - 2, 0, 2, im.height, x + iw - 1, y, w - iw + 1, h);
    return iw;
  }

  // หน้าตากลาง — ใช้ตัวแปร --wms-* ที่ทุกหน้าโหลด (โหมดมืดตามเอง)
  if (doc && doc.head && !doc.getElementById('ta-css')) {
    var css = doc.createElement('style');
    css.id = 'ta-css';
    css.textContent =
      '.ta-empty{display:flex;align-items:center;gap:14px;padding:12px 14px;color:var(--wms-muted,#64748B);font-size:13px;line-height:1.55;text-align:left;white-space:normal}' +
      '.ta-empty-art{width:92px;height:92px;object-fit:contain;flex-shrink:0}' +
      '.ta-empty-t b{display:block;font-size:14px;color:var(--wms-text,#0F172A)}' +
      '.ta-empty.sm .ta-empty-art{width:64px;height:64px}' +
      '.ta-medal{width:30px;height:30px;object-fit:contain;vertical-align:middle;margin-left:6px}' +
      // 24px ยังไม่ทำให้แถบสูงขึ้น (ลบขอบบนล่างออก 4px) · มือถือ 20px
      '.ta-tab{width:24px;height:24px;object-fit:contain;flex-shrink:0;margin:-4px 0;transition:transform .15s}' +
      '.mod-tab:hover .ta-tab{transform:translateY(-1px) scale(1.06)}' +
      '@media (max-width:640px){.ta-tab{width:20px;height:20px;margin:-2px 0}}' +
      '@media (prefers-reduced-motion:reduce){.ta-tab{transition:none}.mod-tab:hover .ta-tab{transform:none}}' +
      // ปุ่ม: ขนาดตามตัวหนังสือของปุ่ม ไม่ดันปุ่มสูงขึ้น · ขอบขาวบาง ๆ ให้เห็นบนปุ่มสีม่วง
      '.ta-btn{width:1.3em;height:1.3em;object-fit:contain;vertical-align:-.3em;flex-shrink:0;margin:-.1em 0;filter:drop-shadow(0 0 1px rgba(255,255,255,.85))}' +
      // ของในคลัง: ลอยซ้ายของชื่อ (ชื่อ + บรรทัดรองอยู่ข้างรูป) · lg = รายการเบิกบนมือถือ
      '.ta-item{float:left;width:24px;height:24px;object-fit:contain;margin:-2px 7px -2px 0}' +
      '.ta-item.lg{float:none;width:40px;height:40px;margin:0;flex-shrink:0}' +
      // ปุ่มเลือก: ลบขอบบนล่างออก ปุ่มสูงเท่าเดิม · งานหัวหน้า: ขนาดตามตัวหนังสือรอบ ๆ (emoji เดิม)
      '.ta-pick{width:24px;height:24px;object-fit:contain;vertical-align:middle;flex-shrink:0;margin:-6px 6px -6px -6px}' +
      '.ta-task{width:22px;height:22px;object-fit:contain;vertical-align:middle;flex-shrink:0}' +
      '@media print{.ta-empty-art,.ta-medal,.ta-tab,.ta-btn,.ta-item,.ta-pick{display:none}}';
    doc.head.appendChild(css);
  }

  function pageOf(d) {
    var s = d.querySelector('script[data-page]');
    return s ? s.getAttribute('data-page') : '';
  }

  /* รูปที่โหลดไม่ขึ้นแล้ว (ไฟล์หาย / เน็ตหลุด) — ไม่ลองซ้ำ ไม่งั้นหน้าที่วาดปุ่มใหม่ (watch) จะใส่รูปพังวนไม่จบ */
  var FAILED = {};

  /** เอา emoji หน้าข้อความ t ออก ใส่รูปแทน · รูปไม่ขึ้น = คืน emoji เข้าข้อความเดิม แล้วจำว่ารูปนี้ใช้ไม่ได้ */
  function swap(d, b, t, lead, name, cls, gap) {
    var emo = lead.trim();
    t.nodeValue = (gap ? ' ' : '') + t.nodeValue.slice(lead.length);
    var im = d.createElement('img');
    im.className = cls;
    im.alt = '';
    im.decoding = 'async';
    im.onerror = function () {
      im.onerror = null;
      FAILED[name] = 1;
      if (t.parentNode) t.nodeValue = emo + (gap ? '' : ' ') + t.nodeValue;
      if (im.parentNode) im.parentNode.removeChild(im);
    };
    im.src = url(name);
    b.insertBefore(im, t);
    return 1;
  }

  /** ใส่รูปหน้าแท็บแทน emoji — เรียกซ้ำได้ (แท็บที่มีรูปแล้วข้าม) · คืนจำนวนแท็บที่ใส่รูปรอบนี้ */
  function tabIcons(d, page) {
    d = d || doc;
    if (!d || typeof d.querySelectorAll !== 'function') return 0;
    var map = TABS[page || pageOf(d)];
    if (!map) return 0;
    var n = 0;
    [].forEach.call(d.querySelectorAll('.mod-tab[data-page]'), function (b) {
      var name = map[b.getAttribute('data-page')], t = b.firstChild;
      if (!name || FAILED[name] || b.querySelector('.ta-tab') || !t || t.nodeType !== 3) return;
      var m = t.nodeValue.match(LEAD);
      if (m) n += swap(d, b, t, m[0], name, 'ta-tab', false);   // แท็บเป็น flex มี gap อยู่แล้ว
    });
    return n;
  }

  /** ปุ่ม / ลิงก์หนึ่งตัว: emoji ตัวแรกอยู่ใน BTNS → รูป · ปุ่มที่มีแต่ emoji (ชื่อปุ่มคือ emoji) และแท็บ ข้าม */
  function btnIcon(d, b) {
    if (b.classList && b.classList.contains('mod-tab')) return 0;
    if (b.querySelector('.ta-btn')) return 0;
    var t = b.firstChild;
    if (!t || t.nodeType !== 3) return 0;
    var m = t.nodeValue.match(LEAD);
    if (!m) return 0;
    var name = BTNS[Array.from(m[0].trim())[0]];
    if (!name || FAILED[name]) return 0;
    if (!t.nodeValue.slice(m[0].length).trim() && !t.nextSibling) return 0;
    // เว้นวรรคหลังรูป (ปุ่มแบบ flex ตัดช่องว่างหน้าข้อความทิ้งเอง ใช้ gap แทน)
    return swap(d, b, t, m[0], name, 'ta-btn', true);
  }

  var BTN_SEL = 'button, a';
  /** ใส่รูปปุ่มทั้งก้อน (root เองถ้าเป็นปุ่ม + ปุ่มข้างใน) · คืนจำนวนที่ใส่รอบนี้ */
  function btnIcons(root) {
    root = root || doc;
    if (!root || typeof root.querySelectorAll !== 'function') return 0;
    var d = root.ownerDocument || root, n = 0;
    if (root.matches && root.matches(BTN_SEL)) n += btnIcon(d, root);
    [].forEach.call(root.querySelectorAll(BTN_SEL), function (b) { n += btnIcon(d, b); });
    return n;
  }

  /** <img data-month> = รูปนี้เปลี่ยนตามเดือนด้วย (รูปประจำตัวเล็ก ๆ ไม่ใส่ คงหน้าเดิม)
   *  <img> รูปเดิมที่เขียนไว้ในหน้า (เช่น art/mascot-hello.webp) → รูปของเทศกาลช่วงนั้น · รูปเทศกาลไม่ขึ้น = กลับรูปเดิม (onerror เดิมทำงานต่อถ้ารูปเดิมก็ไม่ขึ้น) */
  function seasonImgs(root, t) {
    var k = season(t);
    if (!root || typeof root.querySelectorAll !== 'function') return 0;
    var n = 0, all = [].slice.call(root.querySelectorAll('img'));
    if (root.tagName === 'IMG') all.push(root);
    all.forEach(function (im) {
      var src = im.getAttribute('src') || '', m = src.match(SEASON_RE);
      if (!m || im.__taOrig) return;
      var x = k || (MONTHLY.indexOf(m[1]) >= 0 && im.hasAttribute && im.hasAttribute('data-month') ? mon(t) : '');
      if (!x) return;
      var old = im.onerror;
      im.__taOrig = src;
      im.onerror = function () { im.onerror = old; im.src = src; };
      im.src = src.slice(0, -5) + '-' + x + '.webp';
      n++;
    });
    return n;
  }

  /* หน้าวาดปุ่มใหม่ตลอด (innerHTML / textContent) — ดูการเปลี่ยนแล้วใส่รูปก่อนจอวาด (MutationObserver ทำงานก่อนวาดเฟรม ไม่เห็น emoji กระพริบ) */
  function watch(d) {
    if (!G.MutationObserver || !d.body || d.body.__taWatch) return;
    d.body.__taWatch = true;
    new G.MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) if (ms[i].target.nodeType === 1) { btnIcons(ms[i].target); seasonImgs(ms[i].target); }
    }).observe(d.body, { childList: true, subtree: true });
  }

  function start() { tabIcons(doc); btnIcons(doc); seasonImgs(doc); watch(doc); }
  // แท็บอยู่ก่อนสคริปต์นี้ (ตารางกะ / สมุดกะ) ใส่เลย · สคริปต์อยู่ใน <head> (คลังของใช้ ฯลฯ) รอหน้าโหลดเสร็จ
  if (doc && typeof doc.querySelectorAll === 'function') {
    tabIcons(doc);
    if (doc.readyState === 'loading' && doc.addEventListener) doc.addEventListener('DOMContentLoaded', start);
    else start();
  }

  G.TeamArt = { NAMES: NAMES, POSES: POSES, mine: mine, mineImg: mineImg, mascot: mascot, MEDALS: MEDALS, TABS: TABS, BTNS: BTNS, url: url, img: img, empty: empty, medal: medal, medalImg: medalImg, load: load, band: band, tabIcons: tabIcons, btnIcons: btnIcons,
    SEASON: SEASON, SEASONS: SEASONS, MOVING: MOVING, season: season, newYear: newYear, seasonal: seasonal, seasonImgs: seasonImgs, MONTHLY: MONTHLY, PICK: PICK, TASKS: TASKS, pickArt: pickArt, pickImg: pickImg, taskArt: taskArt, taskImg: taskImg, itemArt: itemArt, itemImg: itemImg, skillArt: skillArt, rewardArt: rewardArt };
})(typeof window !== 'undefined' ? window : globalThis);
