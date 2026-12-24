/**
 * @file pts.js — แต้มลงข้อมูล + ร้านแลกแต้ม (หัวหน้าตกลง 22 ธ.ค. 2569) · กระเป๋าเดียวกับพาสปอร์ตทักษะ (skill.js)
 *
 * แต้มไม่ได้เก็บเป็นตัวเลข — คิดจากสมุดกะ (shiftLog) ทุกครั้ง น้องแก้เองไม่ได้:
 *   🏁 ปิดกะ      done-<วัน>-<กะ>  {kind:'done'}    กะละ 1 ช่อง · ตรงเวลา = ไม่เกิน closeH ชม. หลังเลิกกะ   +close
 *   📦 ลงออเดอร์  orders-<วัน>     {kind:'orders'}  วันละ 1 ช่อง · ตรงเวลา = วันเดียวกัน                    +orders
 *   ⏱ ตอบ OT     otans-<วัน>-<ชื่อ> {kind:'otans'}  คนละ 1 ช่องต่อวัน · ตอบ "ไม่มี" ก็ได้ (ให้แต้มที่ตอบ ไม่ใช่ที่มี OT)  +ot
 *                ตอบได้ถึง "วันเดียวกัน" ของวันถัดไป (24 ธ.ค. 2569: น้องไม่มี OT เลยลืมกด — ลืมวันเดียวยังตามกดพรุ่งนี้ได้)
 *   "วันเดียวกัน" = ถึงเที่ยงคืน หรือถึงเลิกกะสุดท้ายของวันนั้น + closeH ชม. (กะดึก) แล้วแต่อันไหนช้ากว่า
 *   🚚 ส่งมอบด่วน pick|<id รายการ>  (ตาราง pickup_rec — PickupDB.ptsRows)  คันละ 1 ช่อง · รูป + ลายเซ็นขึ้นครบ · ไม่มีลงช้า  +pick (0 = ไม่นับ)
 *     acc = ชื่อในตารางกะของบัญชีที่บันทึก (ฐานใส่ตอนบันทึก) · วัน = วันที่บันทึก (เวลาเครื่องนี้)
 * ได้แต้มเฉพาะรายการที่มี acc = ชื่อในตารางกะของบัญชีที่กด (ฐานข้อมูลใส่ให้เอง — team_private.kv_stamp ใน supabase/team.sql)
 *   เครื่องกลางที่เลือกชื่อเล่น / บัญชีที่ไม่ผูกชื่อ = ไม่มี acc = ไม่ได้แต้ม · เวลาใช้ sat (เวลาเซิร์ฟเวอร์) ไม่มีใช้ at
 * ลงช้า = บันทึกไว้ได้ แต่ 0 แต้ม (ประวัติขึ้น "ลงช้า 0") · เพดาน cap แต้มต่อคนต่อเดือน (เกินแล้ว 0 "เต็มเดือน")
 * หัวหน้ายกเลิกแต้มช่องไหน = รายการ nopt ในสมุดแต้ม (ref = รหัสช่อง) · ยกเลิก nopt = แต้มกลับมา
 * ไม่หักแต้มเพราะทำผิด · ไม่มีลำดับใครได้เยอะ (หน้าน้อง) · OS ไม่มีบัญชีจึงไม่เข้าร่วม
 *
 * คำขอแลก (ตาราง team_redeem — shop-db.js) {id, emp, rw, name, cost, baht, st:'wait'|'given'|'no'|'cancel', at, dec_at?, dec_by?, note?}
 *   รอหัวหน้า = จองแต้ม · ให้ของแล้ว = ฐานลงรายการ redeem (rq = id) ในสมุดแต้ม · ไม่อนุมัติ / ยกเลิก = แต้มคืน
 *
 * โหลดเป็น classic script ต่อจาก wms-shifts.js + skill.js (+ roster-calc.js + team-today.js ถ้าใช้ wallet / mine) เปิดเป็น window.TeamPts
 */
(function (G) {
  'use strict';

  var KINDS = { close: '🏁 ปิดกะ', orders: '📦 ลงออเดอร์', ot: '⏱ ตอบ OT', pick: '🚚 ส่งมอบด่วน', team: '🤝 โบนัสทีม' };
  var ST_TEXT = { wait: 'รอหัวหน้า', given: 'ได้ของแล้ว', no: 'ไม่อนุมัติ', cancel: 'ยกเลิกแล้ว' };
  var H = 3600000, DAY = 86400000;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(t) { return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  function pd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = pd(s); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); }
  function mins(t) { var p = String(t).split(':'); return +p[0] * 60 + +p[1]; }
  function num(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; }
  function WS() { return G.WmsShifts; }

  /* ── เวลา ── */
  /** เวลาเลิกกะ (ms) — กะข้ามเที่ยงคืน / 24:00 = วันถัดไป */
  function endAt(defs, date, id) {
    var s = WS().shift(defs, date, id), st = mins(s.start), en = mins(s.end);
    if (en <= st) en += 1440;
    return pd(date).getTime() + en * 60000;
  }
  /** ปิดกะได้แต้มถึงเมื่อไร */
  function closeDue(A, defs, date, id) { return endAt(defs, date, id) + A.closeH * H; }
  /** ออเดอร์ / OT "วันเดียวกัน" ถึงเมื่อไร — เที่ยงคืน หรือเลิกกะสุดท้าย + closeH (กะดึก) อันที่ช้ากว่า */
  function dayDue(A, defs, date) {
    var mid = pd(addDays(date, 1)).getTime(), last = 0;
    WS().order(defs, date).forEach(function (id) { last = Math.max(last, closeDue(A, defs, date, id)); });
    return Math.max(mid, last);
  }
  /** ตอบ OT ของวัน date ได้แต้มถึงเมื่อไร — "วันเดียวกัน" ของวันถัดไป */
  function otDue(A, defs, date) { return dayDue(A, defs, addDays(date, 1)); }
  /** วันทำงานของตอนนี้ — หลังเที่ยงคืนก่อนกะแรกเข้ายังเป็นของเมื่อวาน */
  function workDay(defs, now) {
    var c = WS() && WS().now ? WS().now(defs, now) : null;
    return c && c.date ? c.date : ymd(now);
  }

  /* ── ช่องแต้ม ── */
  /** รายการในสมุดกะ → ช่องแต้ม {id, k, d, sh?, p, at, due} หรือ null (ไม่ใช่ / ไม่มีบัญชี) */
  function slotOf(A, defs, e) {
    if (!isObj(e) || typeof e.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(e.date)) return null;
    var acc = typeof e.acc === 'string' ? e.acc : '', at = num(e.sat) || num(e.at);
    if (!acc || !at) return null;
    if (e.kind === 'done' && /^\d{1,2}:\d{2}$/.test(e.time || '') && typeof e.shift === 'string')
      return { id: 'close|' + e.date + '|' + e.shift, k: 'close', d: e.date, sh: e.shift, p: acc, at: at, due: closeDue(A, defs, e.date, e.shift) };
    if (e.kind === 'orders' && typeof e.orders === 'number')
      return { id: 'orders|' + e.date, k: 'orders', d: e.date, p: acc, at: at, due: dayDue(A, defs, e.date) };
    if (e.kind === 'otans' && e.name === acc)
      return { id: 'ot|' + e.date + '|' + acc, k: 'ot', d: e.date, p: acc, at: at, due: otDue(A, defs, e.date) };
    return null;
  }
  /** คันส่งมอบด่วน {id, at, acc, ord} (PickupDB.ptsRows) → ช่องแต้ม หรือ null · ไม่มีเวลาส่ง = ไม่มีลงช้า */
  function pickSlot(r) {
    if (!isObj(r) || typeof r.id !== 'string' || !r.id || typeof r.acc !== 'string' || !r.acc) return null;
    var at = Date.parse(r.at);
    if (!isFinite(at)) return null;
    return { id: 'pick|' + r.id, k: 'pick', d: ymd(new Date(at)), p: r.acc, at: at, due: Infinity, ord: typeof r.ord === 'string' ? r.ord : '' };
  }
  /** ช่องที่หัวหน้ายกเลิก (nopt ที่ยังไม่ถูกยกเลิก) จากรายการสมุดแต้ม */
  function voidsOf(list) {
    var v = {};
    (list || []).forEach(function (e) { if (e && e.t === 'nopt' && !e.void && typeof e.ref === 'string') v[e.ref] = e; });
    return v;
  }

  /**
   * แต้มลงข้อมูลทั้งหมด (ทุกคน ทุกเดือนตั้งแต่ start)
   * @param log    shiftLog ทั้งชุด {id: รายการ}
   * @param cfg    TeamSkill.cfgOf(…) (ใช้ cfg.auto · cfg.hide)
   * @param o      {defs, list (สมุดแต้มทุกรายการ), people? [ชื่อที่เข้าร่วม], now?, worked?(วัน, กะ) — โบนัสทีม, picks? [คันส่งมอบด่วน]}
   * @returns [{id, k, d, sh?, ord?, p, at, due, base, pts, why:''|'late'|'cap'|'void', nopt?}] เรียงตามเวลา
   */
  function events(log, cfg, o) {
    o = o || {};
    var A = cfg.auto, out = [];
    if (!A || !A.on || !A.start) return out;
    var ok = null, hide = {};
    (cfg.hide || []).forEach(function (n) { hide[n] = 1; });
    if (Array.isArray(o.people)) { ok = {}; o.people.forEach(function (n) { ok[n] = 1; }); }
    var base = { close: A.close, orders: A.orders, ot: A.ot }, nv = voidsOf(o.list);
    Object.keys(isObj(log) ? log : {}).forEach(function (id) {
      var s = slotOf(A, o.defs, log[id]);
      if (!s || s.d < A.start || hide[s.p] || (ok && !ok[s.p])) return;
      s.base = base[s.k]; out.push(s);
    });
    if (A.pick > 0) (Array.isArray(o.picks) ? o.picks : []).forEach(function (r) {
      var s = pickSlot(r);
      if (!s || s.d < A.start || hide[s.p] || (ok && !ok[s.p])) return;
      s.base = A.pick; out.push(s);
    });
    if (A.team.on && A.team.pts > 0) teamBonus(A, log, o, out).forEach(function (s) { if (!hide[s.p] && (!ok || ok[s.p])) out.push(s); });
    out.sort(function (a, b) { return a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    var used = {};
    out.forEach(function (s) {
      s.pts = 0; s.why = '';
      if (nv[s.id]) { s.why = 'void'; s.nopt = nv[s.id]; return; }
      if (s.k !== 'team' && s.at > s.due) { s.why = 'late'; return; }
      var key = s.p + '|' + s.d.slice(0, 7), room = Math.max(0, A.cap - (used[key] || 0));
      s.pts = Math.min(s.base, room);
      used[key] = (used[key] || 0) + s.pts;
      if (s.pts < s.base) s.why = 'cap';
    });
    return out;
  }

  /**
   * ตัวเลขทีม ช่วงวัน a..b (รวมหัวท้าย) — กะที่มีคนทำงาน ปิดตรงเวลากี่กะ · วันที่มีคนทำงาน ลงออเดอร์วันเดียวกันกี่วัน
   * นับทุกคนที่กด (ไม่ดูบัญชี) — ใช้เทียบก่อน / หลังเริ่มให้แต้ม · worked(วัน, กะ) ไม่ส่ง = ทุกกะ
   */
  function rate(log, A, defs, a, b, worked) {
    var r = { shifts: 0, closed: 0, days: 0, ordered: 0, closePct: null, ordPct: null, from: a, to: b };
    if (!a || !b || a > b) return r;
    log = isObj(log) ? log : {};
    for (var d = a, i = 0; d <= b && i < 400; d = addDays(d, 1), i++) {
      var any = false;
      WS().order(defs, d).forEach(function (id) {
        if (worked && !worked(d, id)) return;
        any = true; r.shifts++;
        var e = log['done-' + d + '-' + id], t = isObj(e) && e.kind === 'done' ? num(e.sat) || num(e.at) : 0;
        if (t && t <= closeDue(A, defs, d, id)) r.closed++;
      });
      if (!any) continue;
      r.days++;
      var o = log['orders-' + d], to = isObj(o) && o.kind === 'orders' && typeof o.orders === 'number' ? num(o.sat) || num(o.at) : 0;
      if (to && to <= dayDue(A, defs, d)) r.ordered++;
    }
    r.closePct = r.shifts ? Math.round(r.closed / r.shifts * 100) : null;
    r.ordPct = r.days ? Math.round(r.ordered / r.days * 100) : null;
    return r;
  }
  /** ช่วงทดลอง: ก่อนเริ่ม = 30 วันก่อน start · หลังเริ่ม = start ถึงเมื่อวาน (ไม่เกิน 30 วัน) */
  function trial(log, A, defs, today, worked) {
    if (!A.start) return null;
    var y = addDays(today, -1), end = addDays(A.start, 29);
    return {
      before: rate(log, A, defs, addDays(A.start, -30), addDays(A.start, -1), worked),
      after: rate(log, A, defs, A.start, y < end ? y : end, worked),
    };
  }

  /** โบนัสทีมรายสัปดาห์ (จันทร์–อาทิตย์ที่จบแล้ว ตั้งแต่ start) — ปิดไว้ตามที่หัวหน้าตกลง เปิดในตั้งค่าได้ภายหลัง */
  function teamBonus(A, log, o, evs) {
    var out = [], now = o.now ? o.now.getTime() : Date.now(), d0 = pd(A.start);
    var mon = addDays(A.start, -((d0.getDay() + 6) % 7));
    for (var i = 0; i < 60; i++, mon = addDays(mon, 7)) {
      var sun = addDays(mon, 6);
      if (dayDue(A, o.defs, sun) > now) break;
      var a = mon < A.start ? A.start : mon, r = rate(log, A, o.defs, a, sun, o.worked);
      if (!r.shifts || r.closePct < A.team.pct || r.ordPct < A.team.pct) continue;
      var who = {};
      evs.forEach(function (s) { if (s.d >= a && s.d <= sun && s.at <= s.due) who[s.p] = 1; });
      Object.keys(who).forEach(function (p) {
        out.push({ id: 'team|' + mon + '|' + p, k: 'team', d: sun, p: p, at: dayDue(A, o.defs, sun), due: Infinity, base: A.team.pts });
      });
    }
    return out;
  }

  /* ── กระเป๋า ── */
  /** แต้มลงข้อมูลรวมต่อคน {ชื่อ: แต้ม} */
  function autoSum(evs) { var m = {}; (evs || []).forEach(function (s) { if (s.pts) m[s.p] = (m[s.p] || 0) + s.pts; }); return m; }
  /** แต้มที่คำขอรอหัวหน้าจองไว้ต่อคน {ชื่อ: แต้ม} */
  function holdSum(reqs) { var m = {}; (reqs || []).forEach(function (q) { if (q && q.st === 'wait') m[q.emp] = (m[q.emp] || 0) + (+q.cost || 0); }); return m; }
  /** แต้มลงข้อมูลเดือน ym ของคนนี้ (นับเพดาน) */
  function monthUsed(evs, p, ym) { var n = 0; (evs || []).forEach(function (s) { if (s.p === p && s.d.slice(0, 7) === ym) n += s.pts; }); return n; }

  /**
   * ร้านของคนนี้ — {pts, hold, use, wait, items:[{id, name, cost, baht, lim, used, wait, img, desc, left, sold, max, state, short}]}
   * row = แถวคนนี้จาก TeamSkill.build(…, {auto, hold}) · used = ชิ้นที่แลกเดือนนี้แล้ว + รอหัวหน้า · wait = คำขอที่รออยู่ (รายการ)
   * stock = TeamShop left() {id: {have, wait}} — left = แลกได้อีกกี่ชิ้น (null = ไม่นับจำนวน) · sold = ชิ้นที่ทีมแลกไปแล้วทั้งหมด
   * max = เลือกได้สูงสุดกี่ชิ้นตอนนี้ (0–5) · state: 'ok' | 'short' แต้มไม่พอ | 'limit' ครบเดือน | 'out' ของหมด
   */
  function shop(cfg, st, p, reqs, ym, stock) {
    var row = st.people.filter(function (r) { return r.name === p; })[0];
    var pts = row ? row.pts : st.pts(p), hold = row ? row.hold : 0, use = pts - hold;
    var waits = {}, nWait = 0, sold = {}, K = G.TeamSkill;
    (reqs || []).forEach(function (q) { if (q.st === 'wait' && q.emp === p) { waits[q.rw] = (waits[q.rw] || 0) + (+q.qty || 1); nWait++; } });
    (st.list || []).forEach(function (e) { if (e.t === 'redeem') sold[e.s] = (sold[e.s] || 0) + K.nOf(e); });
    var items = cfg.rewards.filter(function (r) { return r.on; }).map(function (r) {
      var used = K.usedOf(st, p, r.id, ym, waits[r.id]);
      var sk = stock && stock[r.id], left = typeof r.stock === 'number' ? Math.max(0, sk ? (+sk.have || 0) - (+sk.wait || 0) : r.stock) : null;
      var max = Math.min(5, Math.floor(9999 / r.cost), Math.max(0, Math.floor(use / r.cost)));
      if (left !== null) max = Math.min(max, left);
      if (r.lim) max = Math.min(max, Math.max(0, r.lim - used));
      var state = left === 0 ? 'out' : r.lim && used >= r.lim ? 'limit' : use >= r.cost ? 'ok' : 'short';
      return { id: r.id, name: r.name, cost: r.cost, baht: r.baht || 0, lim: r.lim || 0, used: used, wait: waits[r.id] || 0,
        img: r.img || '', desc: r.desc || '', left: left, sold: sold[r.id] || 0, max: state === 'ok' ? Math.max(1, max) : 0, state: state, short: Math.max(0, r.cost - use) };
    });
    return { pts: pts, hold: hold, use: use, wait: nWait, items: items };
  }

  /**
   * ประวัติของคนนี้ รวมทุกอย่างในรายการเดียว ใหม่สุดก่อน
   * [{at, d, kind:'skill'|'auto'|'req', text, pts, note, cls}] — แลกจากร้านขึ้นเป็นแถวคำขอ (ไม่ขึ้นซ้ำจากสมุดแต้ม)
   */
  function history(cfg, st, evs, reqs, p, names) {
    var out = [], skName = function (id) { var s = G.TeamSkill.skillOf(cfg, id); return s ? s.name : id || ''; };
    var nm = names || {};
    st.all.forEach(function (e) {
      if (e.p !== p || e.void || e.t === 'nopt' || e.t === 'base' || (e.t === 'redeem' && e.rq)) return;
      var text = e.t === 'stamp' ? '🎖 ผ่าน ' + skName(e.s) + ' ระดับ ' + e.lv
        : e.t === 'teach' ? '🤝 สอนจนผ่าน ' + skName(e.s) : e.t === 'redeem' ? '🎁 แลก ' + (e.why || '') : '⭐ ' + (e.why || 'แต้มพิเศษ');
      out.push({ at: e.at || pd(e.d).getTime(), d: e.d, kind: 'skill', text: text, pts: e.pts, note: '', cls: e.pts < 0 ? 'neg' : 'pos' });
    });
    (evs || []).forEach(function (s) {
      if (s.p !== p) return;
      var text = KINDS[s.k] + (s.sh ? ' ' + (nm[s.d + '|' + s.sh] || '') : '') + (s.ord ? ' ' + s.ord : '');
      out.push({ at: s.at, d: s.d, kind: 'auto', text: text.trim(), pts: s.pts,
        note: s.why === 'late' ? 'ลงช้า' : s.why === 'cap' ? (s.pts ? 'ชนเพดานเดือน' : 'เต็มเดือน') : s.why === 'void' ? 'หัวหน้ายกเลิก' : '',
        cls: s.pts > 0 ? 'pos' : 'zero' });
    });
    (reqs || []).forEach(function (q) {
      if (q.emp !== p) return;
      var at = Date.parse(q.at) || 0;
      out.push({ at: at, d: ymd(new Date(at)), kind: 'req', text: '🛒 แลก ' + q.name, pts: q.st === 'given' || q.st === 'wait' ? -q.cost : 0,
        note: ST_TEXT[q.st] || q.st, cls: q.st === 'given' ? 'neg' : q.st === 'wait' ? 'wait' : 'zero', st: q.st, id: q.id });
    });
    return out.sort(function (a, b) { return b.at - a.at; });
  }

  /**
   * วันนี้ของคนนี้ — {date, got:[ช่องที่ได้แล้ววันนี้], left:[{k, pts, sh?, d?, label}], month, cap, full}
   * left = ยังทำได้วันนี้ (ยังไม่มีใครกด / ยังไม่ตอบ · ยังไม่เลยเวลา) · mine = กะของฉันวันนี้ [รหัสกะ] (ทำงาน)
   * prev = กะของฉันเมื่อวาน [รหัสกะ] (ไม่ส่ง = ไม่ดู) — OT เมื่อวานที่ยังไม่ตอบ ยังตอบได้แต้ม (d = วันนั้น)
   */
  function today(cfg, evs, log, p, mine, defs, now, prev) {
    var A = cfg.auto, d = workDay(defs, now), ym = d.slice(0, 7), t = now.getTime(), used = monthUsed(evs, p, ym), y = addDays(d, -1);
    var out = { date: d, got: (evs || []).filter(function (s) { return s.p === p && s.d === d; }), left: [], month: used, cap: A.cap, full: A.cap > 0 && used >= A.cap };
    if (!A.on || !A.start || d < A.start || out.full) return out;
    log = isObj(log) ? log : {};
    if ((prev || []).length && A.ot > 0 && y >= A.start && !log['otans-' + y + '-' + p] && t <= otDue(A, defs, y))
      out.left.push({ k: 'ot', d: y, pts: A.ot, label: 'ตอบ OT เมื่อวาน' });
    (mine || []).forEach(function (id) {
      if (A.close > 0 && !log['done-' + d + '-' + id] && t <= closeDue(A, defs, d, id))
        out.left.push({ k: 'close', sh: id, pts: A.close, label: 'ปิด' + WS().name(defs, d, id) });
    });
    if ((mine || []).length) {
      var due = dayDue(A, defs, d);
      if (A.orders > 0 && !log['orders-' + d] && t <= due) out.left.push({ k: 'orders', pts: A.orders, label: 'ลงออเดอร์' });
      if (A.ot > 0 && !log['otans-' + d + '-' + p] && t <= otDue(A, defs, d)) out.left.push({ k: 'ot', pts: A.ot, label: 'ตอบ OT' });
    }
    return out;
  }

  /* ── หัวหน้า ── */
  /**
   * งบของรางวัลเดือน ym — {cap, used, wait, n, items:{id:{name, n, baht}}} · used = บาทของที่ให้ไปแล้ว (สมุดแต้ม redeem ไม่ยกเลิก)
   * รายการเก่าไม่มี baht ใช้ราคาปัจจุบันของของชิ้นนั้น
   */
  function budget(cfg, list, reqs, ym) {
    var price = {}, out = { cap: cfg.auto.budget, used: 0, wait: 0, n: 0, items: {} };
    cfg.rewards.forEach(function (r) { price[r.id] = r; });
    (list || []).forEach(function (e) {
      if (!e || e.void || e.t !== 'redeem' || String(e.d).slice(0, 7) !== ym) return;
      var r = price[e.s] || {}, b = typeof e.baht === 'number' ? e.baht : r.baht || 0, it = out.items[e.s] = out.items[e.s] || { name: e.why || r.name || e.s, n: 0, baht: 0 };
      var n = G.TeamSkill.nOf(e);
      out.used += b; out.n += n; it.n += n; it.baht += b;
    });
    (reqs || []).forEach(function (q) { if (q && q.st === 'wait') out.wait += +q.baht || 0; });
    return out;
  }
  /** สรุปเดือนรายคน (หัวหน้า) — เรียงตามชื่อ ไม่จัดอันดับ · {p: {close, orders, ot, pick, team, late, pts}} */
  function monthBy(evs, ym) {
    var m = {};
    (evs || []).forEach(function (s) {
      if (s.d.slice(0, 7) !== ym) return;
      var x = m[s.p] = m[s.p] || { close: 0, orders: 0, ot: 0, pick: 0, team: 0, late: 0, pts: 0 };
      if (s.why === 'late') x.late++; else if (s.why !== 'void') x[s.k]++;
      x.pts += s.pts;
    });
    return m;
  }

  /* ── ชุดที่ทุกหน้าใช้ (หน้าวันนี้ · ร้าน · หน้าหัวหน้า) — ต้องมี TeamToday + RosterCalc ถึงรู้ว่าวันไหนกะไหนมีคนทำงาน ── */
  function rosterOf(R) { return isObj(R) ? R : {}; }
  function noon(d) { var t = pd(d); t.setHours(12); return t; }
  /** worked(วัน, กะ) — กะนั้นมีคนเข้า (ตารางกะ) · ไม่มี TeamToday = ทุกกะ */
  function workedOf(R) {
    var TD = G.TeamToday, memo = {};
    if (!TD || !TD.build || !G.RosterCalc) return null;
    R = rosterOf(R);
    return function (d, id) {
      if (!(d in memo)) {
        memo[d] = null;
        try { var b = TD.build(R, noon(d)), m = {}; b.shifts.forEach(function (s) { if (s.people.length) m[s.id] = 1; }); memo[d] = m; } catch (e) {}
      }
      return memo[d] ? !!memo[d][id] : true;
    };
  }
  /** กะของคนนี้ในวันทำงานของตอนนี้ [รหัสกะ] — ลาไม่นับ · back = ย้อนกี่วัน (1 = เมื่อวาน) */
  function mine(R, p, now, back) {
    var TD = G.TeamToday; R = rosterOf(R);
    if (!TD || !TD.build || !p) return [];
    try {
      return TD.build(R, noon(addDays(workDay(R.shiftDefs, now), -(back || 0)))).shifts
        .filter(function (s) { return s.people.some(function (x) { return x.name === p; }); }).map(function (s) { return s.id; });
    } catch (e) { return []; }
  }
  /**
   * กระเป๋าทั้งทีม — d = TeamSkill.store().load() · R = ตารางกะในเครื่อง (wms:team:roster) · reqs = คำขอ (shop-db.js)
   * picks = คันส่งมอบด่วน (PickupDB.ptsRows · ไม่ส่ง = ไม่นับส่งมอบ)
   * → {ev, st, names{'วัน|กะ': ชื่อกะ}, defs, worked} · st = TeamSkill.build(…) ที่รวมแต้มลงข้อมูล + จองแล้ว
   */
  function wallet(d, R, reqs, now, people, picks) {
    R = rosterOf(R); now = now || new Date();
    var defs = R.shiftDefs, worked = workedOf(R);
    var ppl = people || (Array.isArray(R.employees) ? R.employees.filter(function (x) { return x && typeof x.name === 'string' && x.name; }) : []);
    var ev = events(R.shiftLog, d.cfg, { defs: defs, list: d.list, now: now, worked: worked, picks: picks });
    var st = G.TeamSkill.build(d.cfg, d.list, ppl, ymd(now), { auto: autoSum(ev), hold: holdSum(reqs) });
    var names = {};
    ev.forEach(function (s) { if (s.sh && !names[s.d + '|' + s.sh]) { try { names[s.d + '|' + s.sh] = WS().name(defs, s.d, s.sh); } catch (e) {} } });
    return { ev: ev, st: st, names: names, defs: defs, worked: worked };
  }

  G.TeamPts = {
    KINDS: KINDS, ST_TEXT: ST_TEXT, wallet: wallet, mine: mine, workedOf: workedOf,
    endAt: endAt, closeDue: closeDue, dayDue: dayDue, otDue: otDue, workDay: workDay, slotOf: slotOf, pickSlot: pickSlot, voidsOf: voidsOf,
    events: events, rate: rate, trial: trial, autoSum: autoSum, holdSum: holdSum, monthUsed: monthUsed,
    shop: shop, history: history, today: today, budget: budget, monthBy: monthBy, addDays: addDays, ymd: ymd,
  };
})(typeof window !== 'undefined' ? window : globalThis);
