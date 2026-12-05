/**
 * team-backup.gs — สำรองข้อมูลแอปทีม Outbound (Supabase) ลง Google Drive ทุกคืน
 *
 * แอปทีมอยู่บน Supabase แผนฟรี ซึ่งไม่มีสำรองอัตโนมัติให้ สคริปต์นี้ขอข้อมูลทั้งชุดผ่านฟังก์ชัน team_backup
 * (supabase/team.sql) ด้วยรหัสสำรองที่หัวหน้าสร้างในแอปทีม แล้วเก็บเป็นไฟล์ .json ในโฟลเดอร์ของ Drive คนที่ตั้ง
 * ไม่ใช้ Google Sheet · ไม่แก้ข้อมูลทีม (ฐานจำแค่เวลาสำรองล่าสุด ให้หัวหน้าเห็นในแอปทีม)
 *
 * ── ตั้งครั้งเดียว (หัวหน้า ประมาณ 5 นาที) ──
 *  1. script.google.com → โปรเจกต์ใหม่ (ไม่ผูกกับชีต) → ลบโค้ดตัวอย่าง → วางไฟล์นี้ทั้งไฟล์ → ตั้งชื่อโปรเจกต์ "Outbound Team สำรอง"
 *  2. แอปทีม → ตั้งค่า → สำรองไป Google Drive → กด "สร้างรหัส" → กด "คัดลอก 3 บรรทัด"
 *     → เลือก 3 บรรทัด TEAM_URL / TEAM_KEY / BACKUP_CODE ข้างล่าง แล้ววางทับ → กด 💾 บันทึก
 *  3. แถบบนเลือกฟังก์ชัน installBackup → กด ▶ เรียกใช้ → อนุญาตสิทธิ์ (Google Drive + ต่อเว็บภายนอก)
 *     ได้ตั้งเวลาทุกคืนตี 2 (เวลาไทย) + สำรองครั้งแรกทันที
 *  4. กลับไปแอปทีม → ตั้งค่า → กด ↻ โหลดใหม่ ต้องขึ้น "✓ สำรองล่าสุด …"
 *
 * ── แต่ละคืน ──
 *  ได้ไฟล์ outbound-team-ปี-เดือน-วัน-เวลา.json ในโฟลเดอร์ BACKUP_FOLDER (ชื่อเวลาเป็นเวลาไทย)
 *  เก็บ KEEP_DAYS วัน เก่ากว่านั้นย้ายไปถังขยะ (เหลือไฟล์ล่าสุดอย่างน้อย KEEP_MIN ไฟล์เสมอ · ไฟล์อื่นในโฟลเดอร์ไม่แตะ)
 *  สำรองไม่ได้ (เน็ต / รหัสถูกเปลี่ยน) = สคริปต์ล้ม Google ส่งอีเมลแจ้งเจ้าของสคริปต์เอง และแอปทีมขึ้น ⚠ เกิน 1 วัน
 *  อยากได้ไฟล์ตอนนี้: เลือก backupNow → เรียกใช้ (หรือกด ⬇ ดาวน์โหลด ในแอปทีม ได้ไฟล์รูปเดียวกัน)
 *
 * ── กู้คืน ──
 *  Drive → โฟลเดอร์ BACKUP_FOLDER → ดาวน์โหลดไฟล์วันที่ต้องการ → แอปทีม → ตั้งค่า → ยกข้อมูล → "เลือกไฟล์…"
 *  ของในแอปทีมถูกแทนทั้งชุดด้วยไฟล์นั้น (มีหน้าต่างบอกวันที่ของไฟล์ให้ยืนยันก่อน)
 *
 * ── รหัสหลุด / เปลี่ยนคนดูแล ──
 *  แอปทีม → ตั้งค่า → "สร้างรหัสใหม่" (รหัสเดิมใช้ไม่ได้ทันที) → วาง 3 บรรทัดใหม่ที่นี่ → เรียกใช้ backupNow ลองหนึ่งครั้ง
 *  เลิกสำรอง: เลือก stopBackup → เรียกใช้ (ไฟล์เดิมยังอยู่) แล้วกด "ปิด" ในแอปทีม
 *
 * ไฟล์สำรองมีชื่อพนักงาน วันลา สาย OT สมุดกะ ทั้งหมด (ไม่มีอีเมล รหัสผ่าน หรือคีย์) เก็บโฟลเดอร์ไว้ในที่ที่คนนอกเข้าไม่ได้
 * BACKUP_CODE เป็นความลับ อ่านข้อมูลทีมได้ทั้งชุด — ห้ามส่งให้ใคร ห้ามแชร์โปรเจกต์สคริปต์นี้
 */

var TEAM_URL = '';      // Project URL ของแอปทีม เช่น https://abcdefghijklmnop.supabase.co
var TEAM_KEY = '';      // publishable key (sb_publishable_…) หรือ anon key — ค่าที่อยู่ในหน้าเว็บได้ ไม่ใช่ความลับ
var BACKUP_CODE = '';   // รหัสสำรองจากแอปทีม (ตั้งค่า → สร้างรหัส) — ความลับ
var BACKUP_FOLDER = 'Outbound Team สำรอง';
var BACKUP_HOUR = 2;    // ตี 2 ทุกคืน
var KEEP_DAYS = 60;     // เก็บไฟล์กี่วัน
var KEEP_MIN = 14;      // เหลือไฟล์ล่าสุดอย่างน้อยเท่านี้เสมอ แม้เก่ากว่า KEEP_DAYS (สคริปต์เคยหยุดไปนาน)
var TZ = 'Asia/Bangkok';

var KIND = 'outbound-team-backup';
var NAME_RE = /^outbound-team-\d{4}-\d\d-\d\d-\d{4}\.json$/;

/* ── ตั้งเวลา ─────────────────────────────────────────────────────────── */

/** ตั้งเวลาสำรองทุกคืน แล้วสำรองครั้งแรกทันที */
function installBackup() {
  check_();
  stopBackup();
  ScriptApp.newTrigger('backupNightly').timeBased().atHour(BACKUP_HOUR).everyDays(1).inTimezone(TZ).create();
  log_('ตั้งเวลาสำรองทุกคืน ' + BACKUP_HOUR + ':00 (เวลาไทย) แล้ว');
  return backupNightly();
}

/** เลิกสำรองอัตโนมัติ (ไฟล์เดิมใน Drive ยังอยู่) */
function stopBackup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupNightly') ScriptApp.deleteTrigger(t);
  });
}

/** สำรองตอนนี้หนึ่งครั้ง (ลองหลังวางรหัสใหม่) */
function backupNow() {
  return backupNightly();
}

/* ── สำรอง ───────────────────────────────────────────────────────────── */

function backupNightly() {
  check_();
  var b = fetch_();
  if (!b.rows.length) {
    log_('แอปทีมยังไม่มีข้อมูล (หัวหน้ายังไม่ได้ยกข้อมูลขึ้น) — ไม่สร้างไฟล์ว่าง');
    return { empty: true };
  }
  b.from = 'drive';
  var name = 'outbound-team-' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd-HHmm') + '.json';
  var folder = folder_(true);
  folder.createFile(name, JSON.stringify(b), 'application/json');
  var gone = prune_(folder, Date.now());
  log_('สำรอง ' + name + ' · ' + b.rows.length + ' ก้อน' + (gone ? ' · ไฟล์เก่าเกิน ' + KEEP_DAYS + ' วันย้ายไปถังขยะ ' + gone + ' ไฟล์' : ''));
  return { name: name, rows: b.rows.length, trashed: gone };
}

/** ขอข้อมูลทั้งชุดจากแอปทีม — ไม่ได้ = throw (Google ส่งอีเมลแจ้งเจ้าของสคริปต์) */
function fetch_() {
  var res = UrlFetchApp.fetch(TEAM_URL.replace(/\/+$/, '') + '/rest/v1/rpc/team_backup', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: TEAM_KEY },
    payload: JSON.stringify({ p_token: BACKUP_CODE }),
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode(), text = res.getContentText(), body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  if (code !== 200) {
    throw new Error('สำรองไม่สำเร็จ (' + code + '): ' + ((body && (body.message || body.msg || body.error)) || String(text).slice(0, 200)));
  }
  if (!body || body.kind !== KIND || !Array.isArray(body.rows)) throw new Error('แอปทีมตอบมาไม่ใช่ข้อมูลสำรอง — ตรวจ TEAM_URL');
  return body;
}

/** ไฟล์สำรองเก่าเกิน KEEP_DAYS → ถังขยะ (Drive ลบจากถังเองใน 30 วัน) · เหลือล่าสุด KEEP_MIN ไฟล์เสมอ */
function prune_(folder, now) {
  var files = [], it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (NAME_RE.test(f.getName()) && !f.isTrashed()) files.push(f);
  }
  files.sort(function (a, b) { return a.getName() < b.getName() ? 1 : a.getName() > b.getName() ? -1 : 0; });   // ใหม่สุดก่อน
  var cut = now - KEEP_DAYS * 86400000, n = 0;
  files.slice(KEEP_MIN).forEach(function (f) {
    if (f.getDateCreated().getTime() < cut) { f.setTrashed(true); n++; }
  });
  return n;
}

/* ── อื่น ๆ ──────────────────────────────────────────────────────────── */

function check_() {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(TEAM_URL)) throw new Error('ใส่ TEAM_URL ก่อน — แอปทีม → ตั้งค่า → สร้างรหัส → คัดลอก 3 บรรทัดมาวางทับข้างบน');
  if (!/^(sb_publishable_|eyJ)/.test(TEAM_KEY)) throw new Error('ใส่ TEAM_KEY ก่อน — ใช้ 3 บรรทัดจากปุ่ม "สร้างรหัส" ในแอปทีม (ห้ามใส่ secret / service_role key)');
  if (String(BACKUP_CODE).length < 24) throw new Error('ใส่ BACKUP_CODE ก่อน — ใช้ 3 บรรทัดจากปุ่ม "สร้างรหัส" ในแอปทีม');
}

/** โฟลเดอร์สำรอง (จำรหัสไว้ ชื่อซ้ำก็ไม่หลง) · make = สร้างถ้ายังไม่มี */
function folder_(make) {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('tb.folder');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  var folder = it.hasNext() ? it.next() : make ? DriveApp.createFolder(BACKUP_FOLDER) : null;
  if (folder) props.setProperty('tb.folder', folder.getId());
  return folder;
}

function log_(s) {
  Logger.log(s);
}
