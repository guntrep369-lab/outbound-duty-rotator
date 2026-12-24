/**
 * @file shop-db.js — คำขอแลกของ (ร้านแลกแต้ม) · ของจริง = ตาราง team_redeem ผ่านฟังก์ชันใน supabase/team.sql (team_v16_points)
 * โหมดซ้อม (?team=demo) เก็บในเครื่องนี้ ทำตามกฎชุดเดียวกับ SQL — tests เทียบสองแบบ (src/data/team-points.test.js)
 *
 *   TeamShop.open(db) → api
 *     list(since)          คำขอที่เห็นได้: ที่ยังรอทั้งหมด + ตั้งแต่วัน since ('YYYY-MM-DD') · พนักงานเห็นของตัวเอง หัวหน้าเห็นทั้งหมด
 *     ask(rw, qty)         ขอแลกของ id rw จำนวน qty ชิ้น (1–5 · ไม่ส่ง = 1 · ของตัวเอง) → คำขอ {id, emp, rw, name, cost, baht, qty, st:'wait', at, mine:true}
 *                          cost / baht = ยอดรวม · name ต่อท้าย ×qty เมื่อเกิน 1 · ของที่นับจำนวนแลกได้ไม่เกินที่เหลือ
 *     cancel(id)           ยกเลิกคำขอของตัวเองที่ยังรอ
 *     decide(id, ok, note) หัวหน้า: ให้ของแล้ว (ลงรายการ redeem ในสมุดแต้ม) / ไม่อนุมัติ
 *     left()               จำนวนของในร้าน {id: {have, wait}} เฉพาะของที่หัวหน้าใส่จำนวน — แลกได้อีก = have − wait
 *     exportRows()         หัวหน้า: คำขอทุกสถานะเป็นก้อน redeem/ปปปป-ดด (เดือนไทยของเวลาขอ) ไว้ใส่ไฟล์สำรอง (ปุ่ม ⬇ ในแอปทีม)
 *                          ไม่มี user_id — รูปเดียวกับ team_private.redeem_rows ที่สคริปต์ Drive ได้ทุกคืน
 *     img.put(rw, blob)    หัวหน้า: ส่งรูปสินค้า (JPEG ≤ 512 KB) → ชื่อไฟล์ 'rw/สุ่ม.jpg' ไว้ใส่ใน rewards[].img
 *     img.urls(paths)      {ชื่อไฟล์: ลิงก์รูป} (ของจริง = signed URL 7 วัน จำไว้ในเครื่อง · ซ้อม = data URL)
 *     img.del(path)        หัวหน้า: ลบรูปเก่า (ไม่พบ = ผ่าน)
 *     onChange(fn)         มีคำขอเปลี่ยน (ของจริงฟัง Realtime · ซ้อมฟังในเครื่อง) → หยุดฟัง
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ภาษาไทย
 */
(function (G) {
  'use strict';

  var DEMO_KEY = 'wms:team:shopDemo';
  var IMG_DEMO = 'wms:team:shopImgDemo';     // โหมดซ้อม: รูปสินค้าเป็น data URL ในเครื่องนี้
  var IMG_CACHE = 'wms:team:shopImg';        // ของจริง: signed URL ที่ขอไว้ {ชื่อไฟล์: [ลิงก์, หมดอายุ ms]}
  var BUCKET = 'shop', MAX_WAIT = 3, MAX_QTY = 5, IMG_MAX = 524288, URL_SEC = 7 * 86400;
  var IMG_RE = /^[A-Za-z][A-Za-z0-9]{0,11}\/[a-z0-9]{6,16}\.jpg$/;

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function intIn(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v === Math.round(v) && v >= lo && v <= hi ? v : null; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  /** วันที่ / เดือนตามเวลาไทย (ฐานใช้ team_private.bkk) */
  function bkk(t) { var d = new Date(t + 7 * 3600000); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
  function qtyOf(v) { return v === undefined || v === null ? 1 : v; }
  function rid() { var s = ''; while (s.length < 10) s += Math.random().toString(36).slice(2); return s.slice(0, 10); }
  /** ข้อความจาก Storage (อังกฤษ) → ไทย */
  function imgThai(e) {
    var m = String((e && (e.message || e.error)) || e || '');
    if (/row-level security|unauthorized|not allowed|403/i.test(m)) return 'เฉพาะหัวหน้าเปลี่ยนรูปสินค้าได้';
    if (/too large|maximum allowed size|413/i.test(m)) return 'รูปใหญ่เกิน 512 KB';
    if (/mime type|not supported/i.test(m)) return 'ชนิดไฟล์นี้ส่งไม่ได้ (รับแค่ JPEG)';
    return G.TeamDB ? G.TeamDB.thai(e) : m || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง';
  }

  /* ══ ของจริง ══ */
  function live(db) {
    return {
      mode: 'live',
      list: function (since) { return db.rpc('team_redeem_list', { p_since: since || '' }); },
      ask: function (rw, qty) { return db.rpc('team_redeem_ask', { p_rw: String(rw || ''), p_qty: qtyOf(qty) }); },
      left: function () { return db.rpc('team_shop_left', {}); },
      exportRows: function () { return db.rpc('team_redeem_export', {}); },
      img: liveImg(db),
      cancel: function (id) { return db.rpc('team_redeem_cancel', { p_id: +id }); },
      decide: function (id, ok, note) { return db.rpc('team_redeem_decide', { p_id: +id, p_ok: !!ok, p_note: String(note || '') }); },
      onChange: function (fn) { return db.onTables ? db.onTables(['team_redeem'], function () { fn(); }) : function () {}; },
    };
  }

  function liveImg(db) {
    function bucket() {
      if (!db.storage) throw fail('ตัวเชื่อมแอปทีมรุ่นเก่า — รีเฟรชหน้านี้');
      return db.storage.from(BUCKET);
    }
    function cache() { try { var c = JSON.parse(G.localStorage.getItem(IMG_CACHE) || '{}'); return isObj(c) ? c : {}; } catch (e) { return {}; } }
    return {
      put: async function (rw, blob) {
        if (!/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(String(rw || ''))) throw fail('รหัสสินค้าไม่ถูกต้อง');
        if (blob && blob.size > IMG_MAX) throw fail('รูปใหญ่เกิน 512 KB');
        var path = rw + '/' + rid() + '.jpg', r = await bucket().upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
        if (r.error) throw fail(imgThai(r.error));
        return path;
      },
      urls: async function (paths) {
        var c = cache(), now = Date.now(), out = {}, need = [];
        (paths || []).forEach(function (p) {
          if (!IMG_RE.test(p) || out[p]) return;
          var x = c[p];
          if (Array.isArray(x) && x[1] - now > 86400000) out[p] = x[0]; else need.push(p);
        });
        if (need.length) {
          var r = await bucket().createSignedUrls(need, URL_SEC);
          if (r.error) throw fail(imgThai(r.error));
          Object.keys(c).forEach(function (k) { if (!Array.isArray(c[k]) || c[k][1] < now) delete c[k]; });
          (r.data || []).forEach(function (x) { if (x && x.signedUrl && !x.error) { out[x.path] = x.signedUrl; c[x.path] = [x.signedUrl, now + URL_SEC * 1000]; } });
          try { G.localStorage.setItem(IMG_CACHE, JSON.stringify(c)); } catch (e) {}
        }
        return out;
      },
      del: async function (path) {
        if (!IMG_RE.test(String(path || ''))) return true;
        var r = await bucket().remove([path]);
        if (r.error) throw fail(imgThai(r.error));
        return true;
      },
    };
  }

  /** ของที่นับจำนวน: มีของตอนนี้ = stock − ชิ้นที่ให้ไปหลัง sat (= team_private.shop_have) · ks = ก้อนสมุดแต้ม {k: v} */
  function haveOf(r, chunks) {
    var stock = intIn(r.stock, 0, 9999);
    if (stock === null) return null;
    var sat = typeof r.sat === 'number' && isFinite(r.sat) && r.sat >= 0 && r.sat <= 4102444800000 ? r.sat : 0, from = 'skill/log/' + bkk(sat - 864e5).slice(0, 7), n = 0;
    Object.keys(chunks).forEach(function (k) {
      var v = chunks[k];
      if (k.indexOf('skill/log/') !== 0 || k < from || !isObj(v)) return;
      Object.keys(v).forEach(function (id) {
        var e = v[id];
        if (isObj(e) && e.t === 'redeem' && e.s === r.id && !('void' in e) && typeof e.at === 'number' && e.at >= sat) n += intIn(e.n, 1, 5) || 1;
      });
    });
    return stock - n;
  }
  /** ก้อนสมุดแต้มตั้งแต่เดือน from ถึงเดือนนี้ (โหมดซ้อม — ฐานจริงอ่านทุกก้อนที่มี) */
  function monthKeys(from, to) {
    var out = [], y = +from.slice(0, 4), m = +from.slice(5, 7);
    if (from < '2026-12') { y = 2026; m = 12; }
    while ((y + '-' + p2(m)) <= to && out.length < 240) { out.push('skill/log/' + y + '-' + p2(m)); if (++m > 12) { m = 1; y++; } }
    return out;
  }

  /** คำขอ → ก้อนไฟล์สำรอง redeem/ปปปป-ดด · ในก้อนเรียงเวลาขอแล้ว id · ไม่มี user_id (= team_private.redeem_rows) */
  function chunksOf(rows) {
    var g = {};
    (rows || []).forEach(function (q) {
      if (!q || !q.id) return;
      var o = clone(q), m = bkk(Date.parse(q.at)).slice(0, 7); delete o.user_id;
      (g[m] = g[m] || []).push(o);
    });
    return Object.keys(g).sort().map(function (m) {
      var v = g[m].sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at) || a.id - b.id; });
      return { k: 'redeem/' + m, v: v, rev: 0, at: v[v.length - 1].at, by: '' };
    });
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ team_redeem_* ══ */
  function demo(db, store, now) {
    store = store || G.localStorage;
    now = now || function () { return Date.now(); };
    var subs = [];
    function load() { try { var s = JSON.parse(store.getItem(DEMO_KEY) || 'null'); if (s && Array.isArray(s.rows)) return s; } catch (e) {} return { rows: [], seq: 0 }; }
    function keep(S) { try { store.setItem(DEMO_KEY, JSON.stringify(S)); } catch (e) {} subs.forEach(function (f) { try { f(); } catch (e) {} }); }
    async function who() {
      var me = await db.me(), m = me && me.member;
      if (!m || !m.active) throw fail('ไม่ได้อยู่ในทีม');
      return m;
    }
    function out(q, uid) { var o = clone(q); delete o.user_id; o.mine = q.user_id === uid; return o; }
    async function cfgRaw() { var r = (await db.kvGet(['skill/cfg']))[0]; return r && r.v; }
    function waitOf(S, rw) { return S.rows.reduce(function (n, q) { return q.rw === rw && q.st === 'wait' ? n + (q.qty || 1) : n; }, 0); }
    async function chunksFrom(r) {
      var sat = typeof r.sat === 'number' && r.sat >= 0 && r.sat <= 4102444800000 ? r.sat : 0, out = {};
      (await db.kvGet(monthKeys(bkk(sat - 864e5).slice(0, 7), bkk(now()).slice(0, 7)))).forEach(function (x) { if (x) out[x.k] = x.v; });
      return out;
    }
    function imgs() { try { var c = JSON.parse(store.getItem(IMG_DEMO) || '{}'); return isObj(c) ? c : {}; } catch (e) { return {}; } }
    return {
      mode: 'demo',
      list: async function (since) {
        var m = await who(), S = load(), s = /^\d{4}-\d\d-\d\d$/.test(since || '') ? since : bkk(now() - 400 * 864e5);
        return S.rows.filter(function (q) { return (q.st === 'wait' || bkk(Date.parse(q.at)) >= s) && (q.user_id === m.user_id || m.role === 'head'); })
          .sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at) || b.id - a.id; }).map(function (q) { return out(q, m.user_id); });
      },
      ask: async function (rw, qty) {
        qty = qtyOf(qty);
        if (intIn(qty, 1, MAX_QTY) === null) throw fail('จำนวนต้องเป็น 1–5 ชิ้น');
        var m = await who();
        if (m.role === 'viewer') throw fail('บัญชีดูอย่างเดียวแลกของไม่ได้');
        if (!m.emp) throw fail('บัญชีนี้ยังไม่ได้ผูกกับชื่อในตารางกะ — บอกหัวหน้า');
        var c = await cfgRaw();
        if (!isObj(c) || !isObj(c.auto) || c.auto.on !== true) throw fail('ร้านแลกแต้มยังปิดอยู่ — รอหัวหน้าเปิด');
        if (Array.isArray(c.hide) && c.hide.indexOf(m.emp) >= 0) throw fail('คุณไม่ได้อยู่ในพาสปอร์ตทักษะ — บอกหัวหน้า');
        var r = (Array.isArray(c.rewards) ? c.rewards : []).filter(function (x) { return isObj(x) && x.id === rw && x.on !== false; })[0];
        var cost = r ? intIn(r.cost, 1, 9999) : null, nm = r && typeof r.name === 'string' ? r.name.trim() : '';
        if (!r || cost === null || !nm || !/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(String(rw || ''))) throw fail('ไม่พบของรางวัลนี้');
        if (cost * qty > 9999) throw fail('แต้มรวมเกิน 9,999 — ลดจำนวนลง');
        var baht = Math.min((intIn(r.baht, 0, 99999) || 0) * qty, 99999), lim = intIn(r.lim, 0, 99) || 0, S = load(), t = now();
        nm = nm.slice(0, 40);
        if (S.rows.filter(function (q) { return q.user_id === m.user_id && q.st === 'wait'; }).length >= MAX_WAIT) throw fail('มีคำขอรอหัวหน้าอยู่ ' + MAX_WAIT + ' รายการแล้ว — รอหัวหน้าให้ของก่อน');
        if (lim > 0) {
          var k = 'skill/log/' + bkk(t).slice(0, 7), ch = (await db.kvGet([k]))[0], used = 0;
          if (ch && isObj(ch.v)) Object.keys(ch.v).forEach(function (id) { var e = ch.v[id]; if (isObj(e) && e.t === 'redeem' && e.p === m.emp && e.s === rw && !('void' in e)) used += intIn(e.n, 1, 5) || 1; });
          S.rows.forEach(function (q) { if (q.user_id === m.user_id && q.rw === rw && q.st === 'wait') used += q.qty || 1; });
          if (used >= lim) throw fail('เดือนนี้แลก' + nm + ' ครบ ' + lim + ' ชิ้นแล้ว');
          if (used + qty > lim) throw fail('เดือนนี้แลก' + nm + 'ได้อีก ' + (lim - used) + ' ชิ้น');
        }
        if (intIn(r.stock, 0, 9999) !== null) {
          var have = haveOf(r, await chunksFrom(r)), left = have - waitOf(S, rw);
          if (left <= 0) throw fail(nm + 'หมดแล้ว — รอหัวหน้าเติมของ');
          if (qty > left) throw fail(nm + 'เหลือแค่ ' + left + ' ชิ้น');
        }
        var q = { id: ++S.seq, user_id: m.user_id, emp: m.emp, rw: rw, name: qty > 1 ? nm.slice(0, 36) + ' ×' + qty : nm, cost: cost * qty, baht: baht, st: 'wait',
          at: new Date(t).toISOString(), dec_at: null, dec_by: '', note: '', qty: qty };
        S.rows.push(q); keep(S);
        return out(q, m.user_id);
      },
      cancel: async function (id) {
        var m = await who(), S = load(), q = S.rows.filter(function (x) { return x.id === +id && x.user_id === m.user_id && x.st === 'wait'; })[0];
        if (!q) throw fail('ยกเลิกได้เฉพาะคำขอของคุณที่ยังรอหัวหน้า');
        q.st = 'cancel'; q.dec_at = new Date(now()).toISOString(); q.dec_by = m.name || ''; keep(S);
        return out(q, m.user_id);
      },
      decide: async function (id, ok, note) {
        var m = await who();
        if (m.role !== 'head') throw fail('เฉพาะหัวหน้า');
        var S = load(), q = S.rows.filter(function (x) { return x.id === +id; })[0], by = m.name || 'หัวหน้า', t = now();
        if (!q) throw fail('ไม่พบคำขอนี้');
        if (q.st !== 'wait') throw fail('คำขอนี้' + (q.st === 'given' ? 'ให้ของ' : q.st === 'no' ? 'ไม่อนุมัติ' : 'ถูกยกเลิก') + 'ไปแล้ว');
        if (ok) {
          var d = bkk(t), k = 'skill/log/' + d.slice(0, 7);
          for (var i = 0; ; i++) {
            var cur = (await db.kvGet([k]))[0], v = cur && isObj(cur.v) ? clone(cur.v) : {};
            v['q' + q.id] = { d: d, at: t, p: q.emp, t: 'redeem', s: q.rw, why: q.name, pts: -q.cost, baht: q.baht, rq: q.id, by: by, n: q.qty || 1 };
            var res = await db.kvSave([{ k: k, v: v, base: cur ? cur.rev : 0 }], by);
            if (res && !res.conflict) break;
            if (i > 3) throw fail('มีคนบันทึกพร้อมกันหลายครั้ง — ลองใหม่อีกครั้ง');
          }
        }
        q.st = ok ? 'given' : 'no'; q.dec_at = new Date(t).toISOString(); q.dec_by = by; q.note = String(note || '').trim().slice(0, 120);
        keep(S);
        return out(q, m.user_id);
      },
      left: async function () {
        await who();
        var c = await cfgRaw(), S = load(), out = {};
        var list = isObj(c) && Array.isArray(c.rewards) ? c.rewards : [];
        for (var i = 0; i < list.length; i++) {
          var r = list[i];
          if (!isObj(r) || !/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(String(r.id || '')) || out[r.id] || intIn(r.stock, 0, 9999) === null) continue;
          out[r.id] = { have: haveOf(r, await chunksFrom(r)), wait: waitOf(S, r.id) };
        }
        return out;
      },
      exportRows: async function () {
        var m = await who();
        if (m.role !== 'head') throw fail('เฉพาะหัวหน้า');
        return chunksOf(load().rows);
      },
      img: {
        put: async function (rw, blob) {
          var m = await who();
          if (m.role !== 'head') throw fail('เฉพาะหัวหน้าเปลี่ยนรูปสินค้าได้');
          if (!/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(String(rw || ''))) throw fail('รหัสสินค้าไม่ถูกต้อง');
          if (blob && blob.size > IMG_MAX) throw fail('รูปใหญ่เกิน 512 KB');
          var a = new Uint8Array(await blob.arrayBuffer()), bin = '';
          for (var i = 0; i < a.length; i += 8192) bin += String.fromCharCode.apply(null, a.subarray(i, i + 8192));
          var u = 'data:image/jpeg;base64,' + G.btoa(bin);
          var path = rw + '/' + rid() + '.jpg', c = imgs();
          c[path] = u;
          try { store.setItem(IMG_DEMO, JSON.stringify(c)); } catch (e) { throw fail('เครื่องนี้เก็บรูปซ้อมเต็มแล้ว — ลบรูปเก่าก่อน'); }
          return path;
        },
        urls: async function (paths) { var c = imgs(), out = {}; (paths || []).forEach(function (p) { if (c[p]) out[p] = c[p]; }); return out; },
        del: async function (path) {
          var m = await who();
          if (m.role !== 'head') throw fail('เฉพาะหัวหน้าเปลี่ยนรูปสินค้าได้');
          var c = imgs(); delete c[path];
          try { store.setItem(IMG_DEMO, JSON.stringify(c)); } catch (e) {}
          return true;
        },
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      reset: function () { try { store.removeItem(DEMO_KEY); store.removeItem(IMG_DEMO); } catch (e) {} },
    };
  }

  function open(db, opt) { return db && db.mode === 'live' ? live(db) : demo(db, opt && opt.store, opt && opt.now); }

  G.TeamShop = { open: open, live: live, demo: demo, DEMO_KEY: DEMO_KEY, MAX_WAIT: MAX_WAIT, MAX_QTY: MAX_QTY, IMG_MAX: IMG_MAX, IMG_RE: IMG_RE, bkk: bkk, haveOf: haveOf, chunksOf: chunksOf };
})(typeof window !== 'undefined' ? window : globalThis);
