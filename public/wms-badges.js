/**
 * @file wms-badges.js — ตัวเลขแจ้งเตือนบนเมนูข้าง: สมุดกะมีงานค้างกี่รายการ
 *
 * ทุกหน้าที่มีเมนูข้างเห็นเลขนี้ คนที่มาเข้ากะจะรู้ทันทีว่ากะก่อนส่งงานต่อไว้ โดยไม่ต้องเปิดสมุดกะเอง
 *
 * นับจากสองที่ แล้วใช้ที่ใหม่กว่า
 * - ข้อมูลในเครื่อง (wms:roster) — หน้าสมุดกะ / ตารางกะบันทึกไว้ เห็นทันทีไม่ต้องรอเน็ต
 * - ชีตส่วนกลาง — เช็คฉบับ (rev) ทุก 3 นาที ถ้าอีกกะเพิ่งบันทึกจากเครื่องอื่น ค่อยโหลดมานับ
 *   แล้วเก็บแค่ตัวเลขไว้ (wms:shiftlog:badge) ไม่เขียนทับข้อมูลตารางกะในเครื่อง
 *
 * wms-shell.js เรียก mountBadges() หลังวาดเมนู
 */

import './wms-shifts.js';

// ไฟล์นั้นเป็น classic script ที่หน้าอื่นโหลดตรง ๆ ด้วย จึงไม่มี export — หยิบจากที่มันวางไว้
const Shifts = (typeof window !== 'undefined' && window.WmsShifts) || globalThis.WmsShifts;

const LOG_KEY = 'wms:roster';
const SYNC_KEY = 'wms:roster:sync';
const CACHE_KEY = 'wms:shiftlog:badge';
const FRESH_MS = 3 * 60 * 1000;
// สองหน้านี้ดึงชีตเองทุกนาทีอยู่แล้ว ข้อมูลในเครื่องจึงใหม่สุด ไม่ต้องเช็คซ้ำ
const SELF_SYNCED = ['shiftlog', 'roster'];

const pd =(s) => { const p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };

/* กะไหนเข้ากี่โมง และกะไหนต้องรับทราบงานต่อ มาจากค่าตั้งกะ (wms-shifts.js) ที่หัวหน้าแก้ได้ในหน้าตารางกะ
   defs = shiftDefs ของข้อมูลตารางกะชุดที่กำลังนับ ไม่มี = ค่าเริ่มต้น (กะเช้า 07:00 กะบ่าย 16:00) */

/** กะตอนนี้ — กะที่เข้างานล่าสุด ก่อนกะแรกเข้ายังเป็นกะสุดท้ายของเมื่อวาน (แบบเดียวกับ ShiftLog.shiftAt) */
export function shiftNow(now, defs) { return Shifts.now(defs, now); }
export function shiftDay(now, defs) { return shiftNow(now, defs).date; }

/**
 * กะที่ต้องรับยังไม่มีใครกดรับทราบงานที่กะก่อนส่งต่อมา — กฎเดียวกับ ShiftLog.handover() ในหน้าสมุดกะ
 * งานส่งต่อ = งานค้างที่บันทึกในกะก่อน ๆ · มีงานเข้ามาหลังกดรับทราบแล้ว นับว่ายังไม่ได้รับ
 */
export function needsAck(log, now, defs) {
  const cur = Shifts.receiver(defs, now);
  if (!cur) return false;
  const ack = (log || {})['ack-' + cur.date + '-' + cur.shift];
  const ackAt = ack && ack.kind === 'ack' ? ack.at || 0 : -1;
  const cmp = Shifts.sorter(defs);
  for (const id in log || {}) {
    const e = log[id];
    if (!e || typeof e !== 'object' || !e.open || e.kind === 'ack') continue;
    if (cmp(e, cur) < 0 && (ackAt < 0 || (e.at || 0) > ackAt)) return true;
  }
  return false;
}
/** กะที่ต้องรับงานต่อตอนนี้ — เลขที่เช็คไว้ใช้ได้เฉพาะกะนี้ เปลี่ยนกะแล้วต้องดูใหม่ */
const shiftKey = (now, defs) => { const s = Shifts.receiver(defs, now) || Shifts.now(defs, now); return s.date + '-' + s.shift; };

/** งานที่ยังเปิดอยู่กี่รายการ กับวันที่ของรายการที่เก่าสุด */
export function countOpen(log) {
  let n = 0, oldest = '';
  for (const id in log || {}) {
    const e = log[id];
    if (!e || typeof e !== 'object' || !e.open) continue;
    n++;
    if (e.date && (!oldest || e.date < oldest)) oldest = String(e.date);
  }
  return { n, oldest };
}

/** ค้างมากี่วันแล้ว นับถึงวันของกะตอนนี้ */
export function ageDays(oldest, today) {
  if (!oldest) return 0;
  return Math.max(0, Math.round((pd(today) - pd(oldest)) / 86400000));
}

/**
 * เลขที่จะโชว์ — ข้อมูลในเครื่อง หรือตัวเลขจากชีต ถ้าชีตมีฉบับที่ใหม่กว่าที่เครื่องนี้มี
 * เครื่องนี้แก้ค้างไว้ยังไม่ได้ส่งขึ้นชีต (dirty) ใช้ของในเครื่อง — มีงานที่เพิ่งบันทึกอยู่ในนั้น
 * @param {{log:object, sync:object|null, defs?:Array}} local
 * @param {{url, rev, n, oldest, shift, needs, defs?}|null} cache — needs ใช้ได้เฉพาะกะที่เช็คไว้ (shift)
 *   defs = ค่าตั้งกะของชีตฉบับนั้น เครื่องนี้อาจยังไม่เคยได้ค่าตั้งใหม่ จึงใช้ชุดที่มากับเลข
 * @param {string} url ชีตตารางกะที่ตั้งไว้ตอนนี้
 * @returns {{n, oldest, needs, defs}}
 */
export function pickCount(local, cache, url, now = new Date()) {
  const s = local.sync || {};
  const localRev = s.url === url ? Number(s.rev) || 0 : 0;
  if (cache && url && cache.url === url && !s.dirty && Number(cache.rev) > localRev) {
    return { n: Number(cache.n) || 0, oldest: cache.oldest || '', needs: cache.shift === shiftKey(now, cache.defs) && !!cache.needs, defs: cache.defs };
  }
  return { ...countOpen(local.log), needs: needsAck(local.log, now, local.defs), defs: local.defs };
}

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* เต็มหรือโหมดส่วนตัว — แค่ไม่มีเลขจากชีต */ }
}
function readLocal() {
  const d = readJSON(LOG_KEY);
  return { log: (d && d.shiftLog) || {}, sync: readJSON(SYNC_KEY), defs: (d && d.shiftDefs) || undefined };
}
function settings() {
  const S = window.WmsSettings;
  return S ? { url: S.rosterUrl(), token: S.rosterToken() } : { url: '', token: '' };
}

let drawn = false;

/**
 * วาดเลขบนเมนูสมุดกะ — 0 ไม่โชว์ · ค้าง 2 วันขึ้นไปเป็นสีแดงเหมือนในรายการค้าง
 * กะนี้ยังไม่มีใครกดรับทราบงานต่อ เลขจะกะพริบ (class ask) จนกว่าจะมีคนกดในหน้าสมุดกะ
 * เลขเปลี่ยนระหว่างเปิดหน้าอยู่ เลขเด้งหนึ่งที (wms-motion.js) ตอนเปิดหน้าครั้งแรกไม่เด้ง
 */
export function renderBadge(doc = document, now = new Date()) {
  const links = doc.querySelectorAll('.sysmod[data-mod="shiftlog"]');
  if (!links.length) return;
  const cache = readJSON(CACHE_KEY);
  // หน้าที่ไม่ได้โหลด wms-settings.js (ย้อนหลัง, เอกสารขนส่ง) ไม่รู้ว่าตั้งชีตไหนไว้ — ใช้ชีตที่เช็คล่าสุด
  const url = window.WmsSettings ? settings().url : (cache && cache.url) || '';
  const { n, oldest, needs, defs } = pickCount(readLocal(), cache, url, now);
  const age = ageDays(oldest, shiftDay(now, defs));
  links.forEach((a) => {
    let b = a.querySelector('.sysmod-badge');
    if (!n) { if (b) b.remove(); a.removeAttribute('title'); return; }
    if (!b) { b = doc.createElement('b'); b.className = 'sysmod-badge'; a.appendChild(b); }
    const text = n > 99 ? '99+' : String(n);
    const changed = b.textContent !== text;
    b.textContent = text;
    b.classList.toggle('old', age >= 2);
    b.classList.toggle('ask', needs);
    if (drawn && changed) window.WmsMotion?.bump(b);
    a.title = 'งานค้างในสมุดกะ ' + n + ' รายการ' + (age ? ' · เก่าสุดค้างมา ' + age + ' วัน' : '') +
      (needs ? ' · กะนี้ยังไม่มีใครกดรับทราบงานต่อ' : '');
  });
  drawn = true;
}

let busy = false;
/** เช็คชีตว่ามีฉบับใหม่ไหม — มีก็โหลดมานับ ไม่มีก็จบที่คำขอเล็ก ๆ ครั้งเดียว */
export async function refreshFromSheet(force) {
  const { url, token } = settings();
  if (busy || !url || !token || !window.WmsGas) return;
  const cache = readJSON(CACHE_KEY);
  if (!force && cache && cache.url === url && Date.now() - (cache.at || 0) < FRESH_MS) return;
  busy = true;
  try {
    const r = await window.WmsGas.post(url, { op: 'rev', token }, { timeoutMs: 30000 });
    if (!r || r.app !== 'roster' || r.error) return;
    const local = readLocal(), s = local.sync || {}, now = new Date();
    // นับด้วยค่าตั้งกะของข้อมูลชุดเดียวกับสมุดกะที่นับ — ชีตอาจเพิ่งเปลี่ยนกะโดยเครื่องนี้ยังไม่รู้
    const count = (log, defs) => ({ ...countOpen(log), needs: needsAck(log, now, defs), shift: shiftKey(now, defs), defs });
    let c;
    if (s.url === url && Number(s.rev) === Number(r.rev) && !s.dirty) c = count(local.log, local.defs);
    // ฉบับเดิม กะเดิม — ใช้ที่นับไว้ · เปลี่ยนกะแล้วต้องโหลดมาดูใหม่ว่ากะนี้มีงานส่งต่อมาไหม
    else if (cache && cache.url === url && Number(cache.rev) === Number(r.rev) && cache.shift === shiftKey(now, cache.defs)) c = cache;
    else {
      const full = await window.WmsGas.post(url, { op: 'load', token }, { timeoutMs: 60000 });
      if (!full || full.app !== 'roster' || full.error) return;
      c = count((full.data && full.data.shiftLog) || {}, (full.data && full.data.shiftDefs) || undefined);
    }
    writeJSON(CACHE_KEY, { url, rev: Number(r.rev) || 0, n: c.n, oldest: c.oldest, shift: c.shift, needs: !!c.needs,
      defs: c.defs && c.defs.length ? c.defs : undefined, at: Date.now() });
    renderBadge();
  } catch (e) {
    // เน็ตหลุดหรือชีตช้า — ใช้เลขเดิมไปก่อน รอบหน้าค่อยลองใหม่
  } finally {
    busy = false;
  }
}

/**
 * เรียกครั้งเดียวหลังวาดเมนู
 * หน้าสมุดกะบันทึกแล้วส่ง 'wms:shiftlog' มาให้วาดใหม่ แท็บอื่นบันทึกก็รู้จาก storage event
 */
export function mountBadges(activeId) {
  // สมุดกะย้ายไปแอปทีมแล้ว (ไม่อยู่ในเมนู WMS) — ไม่มีลิงก์ให้ติดเลข ก็ไม่ต้องเช็คชีตเดิมทุก 3 นาที
  if (!document.querySelectorAll('.sysmod[data-mod="shiftlog"]').length) return;
  renderBadge();
  window.addEventListener('wms:shiftlog', () => renderBadge());
  window.addEventListener('storage', (e) => {
    if (e.key === LOG_KEY || e.key === SYNC_KEY || e.key === CACHE_KEY) renderBadge();
  });
  // วาดใหม่เป็นระยะด้วย — เปิดค้างไว้ข้ามเวลาเปลี่ยนกะ เลขต้องกะพริบให้กะใหม่เอง
  const self = SELF_SYNCED.includes(activeId);
  const tick = () => { if (document.hidden) return; renderBadge(); if (!self) refreshFromSheet(); };
  if (!self) refreshFromSheet();
  setInterval(tick, FRESH_MS);
  document.addEventListener('visibilitychange', tick);
}
