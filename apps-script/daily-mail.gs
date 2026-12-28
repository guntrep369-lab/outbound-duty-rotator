/**
 * daily-mail.gs — ส่งอีเมลสรุปงานส่งออกประจำวันจากกล่องเมลของ Outbound
 *
 * น้องตรวจแล้วกดส่งในแอปทีม (หน้าสรุปรายวัน) แอปส่งหน้าอีเมลมาให้สคริปต์นี้ สคริปต์ถามแอปทีมก่อนว่าคนกดอยู่ในทีมจริงไหม
 * แล้วส่งไปหาผู้รับที่หัวหน้าตั้งไว้ในแอปเท่านั้น (คนกดเปลี่ยนผู้รับไม่ได้) · ไม่มีรหัสลับอยู่ในไฟล์นี้
 *
 * ── ตั้งครั้งเดียว (ประมาณ 5 นาที) ──
 *  1. เปิด Chrome ที่ล็อกอินกล่องเมล Outbound อยู่ → script.google.com → โปรเจกต์ใหม่ → ลบโค้ดตัวอย่าง → วางไฟล์นี้ทั้งไฟล์ → กด 💾
 *  2. แถบบนเลือกฟังก์ชัน testMail → กด ▶ เรียกใช้ → อนุญาตสิทธิ์ (ส่งอีเมล + ต่อเว็บภายนอก) → ต้องมีเมลทดสอบเข้ากล่องตัวเอง
 *  3. ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป
 *       ดำเนินการในฐานะ = ฉัน · ผู้มีสิทธิ์เข้าถึง = ทุกคน → ทำให้ใช้งานได้ → คัดลอก URL ที่ลงท้าย /exec
 *  4. แอปทีม → สรุปรายวัน → ตั้งค่าอีเมล → วาง URL + ใส่ผู้รับ → กดทดสอบ → บันทึก
 *  แก้ไฟล์นี้ทีหลัง: การทำให้ใช้งานได้ → จัดการ → ✏️ → เวอร์ชันใหม่ (URL เดิมใช้ต่อได้)
 *
 * ── กันพลาด ──
 *  ส่งซ้ำ: แต่ละฉบับมีเลขของตัวเอง กดซ้ำ เน็ตหลุดแล้วกดใหม่ หรือสองคนกดพร้อมกัน ส่งจริงครั้งเดียว
 *  ส่งเกิน: วันหนึ่งไม่เกิน MAX_PER_DAY ฉบับ · Google จำกัดผู้รับต่อวันอยู่แล้ว (กล่องทั่วไปประมาณ 100 คน)
 *  เลิกใช้: การทำให้ใช้งานได้ → จัดการ → เก็บถาวร
 */

var TEAM_URL = 'https://plqwgpjdjfscywqeimel.supabase.co';                 // ที่อยู่ของแอปทีม (อยู่ในหน้าเว็บอยู่แล้ว ไม่ใช่ความลับ)
var TEAM_KEY = 'sb_publishable_SvYScjRggOwJjP21n9gXCA_iP0Jyx8M';           // publishable key ค่าเดียวกับ team-config.js
var FROM_NAME = 'HORIZON Outbound';                                        // ชื่อผู้ส่งที่คนรับเห็น
var MAX_PER_DAY = 12;
var TZ = 'Asia/Bangkok';

/** เปิดลิงก์ด้วยเบราว์เซอร์ = เห็นว่าสคริปต์ทำงานอยู่ */
function doGet() { return out_({ ok: true, app: 'daily-mail', v: 1 }); }

function doPost(e) {
  try { return out_(handle_(JSON.parse(e && e.postData && e.postData.contents || '{}'))); }
  catch (err) { return out_({ ok: false, error: String(err && err.message || err) }); }
}

/** q = {op: 'ping' | 'send', token, id, date, subject, html, text, logo: png base64, test: ส่งเข้ากล่องตัวเอง} */
function handle_(q) {
  var role = team_('rpc/team_role', q.token, {});
  if (['head', 'lead', 'staff'].indexOf(role) < 0) throw new Error('บัญชีนี้ส่งอีเมลสรุปไม่ได้');
  if (q.op === 'ping') {
    if (role !== 'head') throw new Error('เฉพาะหัวหน้า');
    return { ok: true, from: Session.getEffectiveUser().getEmail(), left: MailApp.getRemainingDailyQuota() };
  }
  if (q.op !== 'send') throw new Error('คำสั่งไม่ถูกต้อง');
  var m = letter_(q), to, cc = [];
  if (q.test) {
    if (role !== 'head') throw new Error('เฉพาะหัวหน้าส่งทดสอบได้');
    to = [Session.getEffectiveUser().getEmail()];
  } else {
    var rows = team_('team_kv?select=v&k=eq.' + encodeURIComponent('daily/cfg'), q.token), c = rows && rows[0] && rows[0].v || {};
    to = mails_(c.to); cc = mails_(c.cc).filter(function (x) { return to.indexOf(x) < 0; });
    if (!to.length) throw new Error('หัวหน้ายังไม่ได้ใส่ผู้รับ');
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('มีคนกำลังส่งอยู่ รอสักครู่แล้วลองใหม่');
  try {
    var props = PropertiesService.getScriptProperties(), day = 'd:' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), log = JSON.parse(props.getProperty(day) || '[]');
    var seen = q.test ? null : before_(props, q.id);
    if (seen) return { ok: true, dup: true, at: seen.at, to: seen.n };
    if (log.length >= MAX_PER_DAY) throw new Error('วันนี้ส่งครบ ' + MAX_PER_DAY + ' ฉบับแล้ว');
    if (MailApp.getRemainingDailyQuota() < to.length + cc.length) throw new Error('โควตาส่งเมลของ Google วันนี้หมดแล้ว ใช้ปุ่มคัดลอกไปวางใน Gmail แทน');
    MailApp.sendEmail({ to: to.join(','), cc: cc.join(','), subject: (q.test ? '[ทดสอบ] ' : '') + m.subject, htmlBody: m.html, body: m.text, name: FROM_NAME, inlineImages: m.logo ? { logo: m.logo } : {} });
    var r = { id: q.test ? 'test' : q.id, at: Date.now(), n: to.length + cc.length };
    log.push(r); props.setProperty(day, JSON.stringify(log)); sweep_(props);
    return { ok: true, at: r.at, to: r.n, left: MailApp.getRemainingDailyQuota() };
  } finally { lock.releaseLock(); }
}

/** ฉบับเลขนี้ส่งไปแล้วหรือยัง (จำไว้ 14 วัน) */
function before_(props, id) {
  var all = props.getProperties(), hit = null;
  Object.keys(all).forEach(function (k) { if (k.indexOf('d:') === 0) JSON.parse(all[k]).forEach(function (r) { if (r.id === id) hit = r; }); });
  return hit;
}
function sweep_(props) {
  var old = 'd:' + Utilities.formatDate(new Date(Date.now() - 14 * 864e5), TZ, 'yyyy-MM-dd');
  props.getKeys().forEach(function (k) { if (k.indexOf('d:') === 0 && k < old) props.deleteProperty(k); });
}

/** ตรวจของที่ส่งมา: เป็นหน้าอีเมลเฉย ๆ ไม่มีสคริปต์ ฟอร์ม หรือหน้าอื่นซ้อน */
function letter_(q) {
  var s = String(q.subject || '').replace(/[\r\n]+/g, ' ').trim(), h = String(q.html || '');
  if (!q.test && !/^\d{4}-\d\d-\d\d:\d{1,3}$/.test(String(q.id || ''))) throw new Error('เลขฉบับไม่ถูกต้อง');
  if (!s || s.length > 200) throw new Error('หัวข้ออีเมลไม่ถูกต้อง');
  if (h.length < 200 || h.length > 200000) throw new Error('เนื้ออีเมลไม่ถูกต้อง');
  if (/<\s*(script|iframe|form|object|embed|input|link|base)\b|<[^>]*(javascript:|\son\w+\s*=)/i.test(h)) throw new Error('เนื้ออีเมลมีของที่ส่งไม่ได้');
  var logo = null, b = String(q.logo || '');
  if (b && b.length < 60000 && b.indexOf('iVBOR') === 0) logo = Utilities.newBlob(Utilities.base64Decode(b), 'image/png', 'logo.png');
  return { subject: s, html: h, text: String(q.text || '').slice(0, 20000), logo: logo };
}

/** ถามแอปทีมด้วยบัตรผ่านของคนกด · body = เรียกฟังก์ชัน ไม่มี = อ่านตาราง */
function team_(path, token, body) {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(String(token || ''))) throw new Error('ล็อกอินหมดอายุ รีเฟรชแอปแล้วลองใหม่');
  var o = { method: body ? 'post' : 'get', headers: { apikey: TEAM_KEY, Authorization: 'Bearer ' + token }, muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch(TEAM_URL + '/rest/v1/' + path, o), code = res.getResponseCode();
  if (code === 401 || code === 403) throw new Error('ล็อกอินหมดอายุ รีเฟรชแอปแล้วลองใหม่');
  if (code !== 200) throw new Error('ต่อแอปทีมไม่ได้ (' + code + ')');
  return JSON.parse(res.getContentText() || 'null');
}

function mails_(l) {
  return (Array.isArray(l) ? l : []).map(function (x) { return String(x).trim().toLowerCase(); })
    .filter(function (x, i, a) { return /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z]{2,}$/.test(x) && a.indexOf(x) === i; }).slice(0, 30);
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** กดเรียกใช้ครั้งแรกเพื่ออนุญาตสิทธิ์ · ส่งเมลสั้น ๆ เข้ากล่องตัวเอง และลองต่อแอปทีม */
function testMail() {
  var me = Session.getEffectiveUser().getEmail(), code = UrlFetchApp.fetch(TEAM_URL + '/rest/v1/rpc/team_ping', { method: 'post', contentType: 'application/json', payload: '{}', headers: { apikey: TEAM_KEY }, muteHttpExceptions: true }).getResponseCode();
  MailApp.sendEmail({ to: me, subject: 'ทดสอบอีเมลสรุปรายวัน', body: 'สคริปต์ส่งอีเมลได้แล้ว · ต่อแอปทีม' + (code === 200 ? 'ได้' : 'ไม่ได้ (' + code + ')') + '\nขั้นต่อไป: ทำให้ใช้งานได้ → เว็บแอป แล้วเอา URL ไปวางในหน้าสรุปรายวัน', name: FROM_NAME });
  Logger.log('ส่งเมลทดสอบเข้า ' + me + ' แล้ว · แอปทีมตอบ ' + code);
}
