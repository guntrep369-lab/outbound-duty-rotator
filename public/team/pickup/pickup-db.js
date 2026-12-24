/**
 * @file pickup-db.js — ที่เก็บข้อมูลของหน้าส่งมอบด่วน
 *
 * ของจริง = ฟังก์ชัน pickup_* ใน supabase/team.sql (TeamDB.rpc) + Storage bucket 'pickup' (TeamDB.storage)
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกัน เก็บในเครื่องนี้:
 *   รายการใน localStorage wms:team:demo:pickup · รูปใน IndexedDB (PickupBox — ส่ง files มาเอง)
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกัน (src/data/team-pickup-db.test.js)
 *
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความไทยพร้อมแสดง (e.team)
 *   list(before?, limit?) → [rec]                 ใหม่ก่อน · before = เก่ากว่าเวลานี้
 *   save(p) → rec                                  บันทึกส่งมอบ (ส่ง id เดิมซ้ำ = ได้ของเดิม)
 *   fix(p) → rec                                   ✏️ แก้หลังบันทึก p = {id, base, why, ช่องที่แก้…} (TeamPickup.fixPayload)
 *   upload(id, ไฟล์, blob) → true                  ส่งรูป · มีไฟล์นี้แล้ว = ผ่าน (ส่งซ้ำได้)
 *   upDone(id) → {ok, missing}                     รูปขึ้นครบไหม
 *   url(id, ไฟล์) → ลิงก์ดูรูป (ของจริง = signed URL 1 ชม.) · blob(id, ไฟล์) → Blob
 *   due() → [{id, files}] · remove([path]) → n · gone(id) → rec      ลบรูปอายุครบ 1 ปี
 *   exportRows() → [ก้อน]                       ตัวหนังสือทุกรายการสำหรับไฟล์สำรอง (ปุ่ม ⬇ ในแอปทีม) — รูปเดียวกับ pickup_rows ที่สคริปต์ Drive ได้
 *   ptsRows() → [{id, at, acc, ord}]           คันที่ได้แต้มลงข้อมูลได้ (รูปขึ้นครบ + มีชื่อในตารางกะ) 500 คันล่าสุด — skill/pts.js
 *   waitRows() → [{id, at, by, acc, ord}]      คันที่รูปยังขึ้นไม่ครบ (บันทึกเกิน 15 นาที · ยังส่งได้ = ไม่เกิน 30 วัน) เก่าก่อน — ก้อน "รอคุณ" หน้าวันนี้
 *   monthRows(ym) → [rec]                       ทุกคันของเดือน ('2026-12' ตามเวลาของเครื่อง) — 📊 สรุปเดือน
 * PickupDB.ptsOf(rows) · PickupDB.waitOf(rows, now) · PickupDB.monthAll(api, ym)   ตัวกรองเดียวกัน ใช้กับ list ที่อ่านมาแล้ว (หน้าแอปทีมอ่านครั้งเดียวใช้สองอย่าง)
 *   onChange(fn) → หยุดฟัง
 * rec = {id, kind, app, orders, boxes, plate, link, plate_ok, bad, bad_note, receiver, files, up_ok, dev_at, at, by, gone_at, acc, fixes, mine}
 *   fixes = ประวัติการแก้ [{at, by, why, old, new}] · mine = บัญชีนี้เป็นคนบันทึก (ไม่อยู่ในไฟล์สำรอง)
 *   acc = ชื่อในตารางกะของบัญชีที่บันทึก (ฐานใส่ให้ตอนบันทึก · บัญชีไม่ผูกชื่อ = null)
 *
 * โหลดเป็น classic script ต่อจาก pickup.js เปิดเป็น window.PickupDB
 * (หน้าแอปทีมโหลดไฟล์นี้ไฟล์เดียวพอสำหรับ exportRows — list ไม่ใช้ pickup.js)
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:pickup';
  var BUCKET = 'pickup';
  var MAX_BYTES = 1048576;
  var TYPES = { jpg: 'image/jpeg', png: 'image/png' };
  var DENY = 'ไม่มีสิทธิ์ส่งรูปนี้ — ส่งได้เฉพาะเครื่องที่บันทึก ภายใน 30 วัน';

  function P() { return G.TeamPickup; }
  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function typeOf(name) { return TYPES[String(name).split('.').pop()] || 'application/octet-stream'; }
  function pathOf(id, name) { return id + '/' + name; }
  var PATH_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([a-z0-9.]{1,20})$/;

  /** ข้อความจาก Storage (อังกฤษ) → ไทย */
  function storageThai(e) {
    var m = String((e && (e.message || e.error)) || e || '');
    if (/row-level security|unauthorized|not allowed|403/i.test(m)) return DENY;
    if (/too large|maximum allowed size|413/i.test(m)) return 'รูปใหญ่เกิน 1 MB';
    if (/mime type|not supported/i.test(m)) return 'ชนิดไฟล์นี้ส่งไม่ได้ (รับแค่ JPEG / PNG)';
    if (/not found|404/i.test(m)) return 'ไม่พบรูปนี้ (อาจลบแล้วเมื่อครบ 1 ปี)';
    return G.TeamDB ? G.TeamDB.thai(e) : m || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง';
  }
  function dupErr(e) {
    var m = String((e && (e.message || e.error)) || ''), c = String((e && (e.statusCode || e.status)) || '');
    return c === '409' || /already exists|duplicate/i.test(m);
  }

  /* ══ ไฟล์สำรอง ══
   * ก้อน pickup/rec/ปปปป-ดด ตามเดือนไทยของเวลาบันทึก · ในก้อนเรียงเวลาแล้ว id · ไม่มี uid ไม่มีรูป
   * = pickup_rows() ใน supabase/team.sql (เทสต์เทียบสองทางใน team-pickup-db.test.js) */
  function monthOf(at) { var t = Date.parse(at); return isFinite(t) ? new Date(t + 7 * 3600000).toISOString().slice(0, 7) : '0000-00'; }
  function byAt(a, b) {
    var x = Date.parse(a.at) - Date.parse(b.at);
    if (x) return x;
    var s = String(a.at), t = String(b.at);
    return s < t ? -1 : s > t ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }
  function chunks(recs) {
    var g = {};
    (recs || []).forEach(function (r) {
      if (!r || !r.id) return;
      var o = clone(r); delete o.uid; delete o.mine;
      (g[monthOf(r.at)] = g[monthOf(r.at)] || []).push(o);
    });
    return Object.keys(g).sort().map(function (m) {
      var v = g[m].sort(byAt);
      return { k: 'pickup/rec/' + m, v: v, rev: 0, at: v[v.length - 1].at, by: '' };
    });
  }
  /** อ่านทุกรายการทีละ 500 (ใหม่ก่อน) แล้วจัดเป็นก้อน · คนนอกทีม = ว่าง */
  async function exportAll(api) {
    var all = [], seen = {}, before = null;
    for (var i = 0; i < 400; i++) {
      var page = await api.list(before, 500) || [];
      page.forEach(function (r) { if (r && r.id && !seen[r.id]) { seen[r.id] = 1; all.push(r); } });
      if (page.length < 500) break;
      before = page[page.length - 1].at;
    }
    return chunks(all);
  }
  /** คันที่ให้แต้มได้ — รูป + ลายเซ็นขึ้นครบ (up_ok) และรู้ชื่อในตารางกะของคนบันทึก (acc) */
  function ptsOf(rows) {
    return (rows || []).filter(function (r) { return r && r.id && r.up_ok && typeof r.acc === 'string' && r.acc; })
      .map(function (r) { return { id: r.id, at: r.at, acc: r.acc, ord: (r.orders || [])[0] || '' }; });
  }
  async function ptsAll(api) { return ptsOf(await api.list(null, 500)); }
  /**
   * คันที่รูปยังขึ้นไม่ครบ — รูปอยู่ในมือถือคนบันทึกเท่านั้น ต้องให้เครื่องนั้นเปิดหน้าส่งมอบด่วน
   * ไม่นับ: เพิ่งบันทึกไม่ถึง 15 นาที (กำลังส่งอยู่) · เกิน 30 วัน (ฐานไม่รับรูปแล้ว ตามไปก็ส่งไม่ได้) · ลบรูปแล้ว
   */
  var WAIT_MIN = 15, UP_DAYS = 30;
  function waitOf(rows, now) {
    var ms = now instanceof Date ? now.getTime() : Number(now) || Date.now();
    return (rows || []).filter(function (r) {
      var t = r && Date.parse(r.at);
      return r && r.id && !r.up_ok && !r.gone_at && isFinite(t) && t <= ms - WAIT_MIN * 60000 && t > ms - UP_DAYS * 86400000;
    }).map(function (r) { return { id: r.id, at: r.at, by: r.by || '', acc: r.acc || '', ord: (r.orders || [])[0] || '' }; })
      .sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
  }
  /** ทุกคันของเดือน — อ่านย้อนจากต้นเดือนถัดไปทีละ 500 จนเลยต้นเดือน (เดือนละ 10–20 คัน อ่านรอบเดียวจบ) */
  async function monthAll(api, ym) {
    var p = String(ym || '').split('-'), a = new Date(+p[0], +p[1] - 1, 1).getTime(), b = new Date(+p[0], +p[1], 1).getTime();
    if (!isFinite(a) || !isFinite(b)) throw fail('เดือนไม่ถูกต้อง');
    var before = new Date(b).toISOString(), out = [], seen = {};
    for (var i = 0; i < 100; i++) {
      var page = await api.list(before, 500) || [], past = false;
      page.forEach(function (r) {
        if (!r || !r.id || seen[r.id]) return;
        seen[r.id] = 1;
        var t = Date.parse(r.at);
        if (t < a) past = true; else if (t < b) out.push(r);
      });
      if (past || page.length < 500) break;
      before = page[page.length - 1].at;
    }
    return out;
  }
  function withExport(api) {
    api.monthRows = function (ym) { return monthAll(api, ym); };
    api.exportRows = function () { return exportAll(api); };
    api.ptsRows = function () { return ptsAll(api); };
    api.waitRows = async function () { return waitOf(await api.list(null, 500), Date.now()); };
    return api;
  }

  /* ══ ของจริง — Supabase ══ */
  function supa(team) {
    function rpc(n, a) { return team.rpc(n, a || {}); }
    function bucket() {
      if (!team.storage) throw fail('ตัวเชื่อมแอปทีมรุ่นเก่า — รีเฟรชหน้านี้');
      return team.storage.from(BUCKET);
    }
    return withExport({
      mode: 'live',
      list: function (before, limit) { return rpc('pickup_list', { p_before: before || null, p_limit: limit || 300 }); },
      save: function (p) { return rpc('pickup_save', { p: p || {} }); },
      fix: function (p) { return rpc('pickup_fix', { p: p || {} }); },
      upload: async function (id, name, blob) {
        var r = await bucket().upload(pathOf(id, name), blob, { contentType: typeOf(name), upsert: false, cacheControl: '31536000' });
        if (r.error && !dupErr(r.error)) throw fail(storageThai(r.error));
        return true;
      },
      upDone: function (id) { return rpc('pickup_up_done', { p_id: id }); },
      url: async function (id, name) {
        var r = await bucket().createSignedUrl(pathOf(id, name), 3600);
        if (r.error) throw fail(storageThai(r.error));
        return r.data.signedUrl;
      },
      blob: async function (id, name) {
        var r = await bucket().download(pathOf(id, name));
        if (r.error) throw fail(storageThai(r.error));
        return r.data;
      },
      due: function () { return rpc('pickup_due'); },
      remove: async function (paths) {
        if (!paths || !paths.length) return 0;
        var r = await bucket().remove(paths);
        if (r.error) throw fail(storageThai(r.error));
        return (r.data || []).length;
      },
      gone: function (id) { return rpc('pickup_gone', { p_id: id }); },
      onChange: function (fn) { return team.onTables ? team.onTables(['pickup_rec'], fn) : function () {}; },
    });
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ pickup_* ใน supabase/team.sql ══
   * files = ที่เก็บรูป {get(path), put(path, blob), del(path), keys()} (PickupBox.files หรือ Map ในเทสต์)
   * opts.now() = นาฬิกา (เทสต์เลื่อนเวลาได้) */
  function mem(team, store, files, opts) {
    opts = opts || {};
    var key = opts.key || KEY, clock = opts.now || function () { return new Date(); }, subs = [];
    function load() {
      try { var s = JSON.parse((store && store.getItem(key)) || 'null'); if (s && Array.isArray(s.rec)) return s; } catch (e) {}
      return { rec: [] };
    }
    var S = load();
    function keep() { try { if (store) store.setItem(key, JSON.stringify(S)); } catch (e) {} }
    function fire() { subs.slice().forEach(function (fn) { try { fn('pickup_rec'); } catch (e) {} }); }
    function now() { return +clock(); }
    function out(r, uid) {
      var o = clone(r);
      if (!Array.isArray(o.fixes)) o.fixes = [];            // รายการซ้อมเก่าก่อนมีประวัติการแก้
      o.mine = !!uid && r.uid === uid; delete o.uid;
      return o;
    }
    function find(id) { return S.rec.filter(function (r) { return r.id === id; })[0] || null; }
    async function member() { try { var m = (await team.me()).member; return m && m.active ? m : null; } catch (e) { return null; } }
    async function uidNow() { try { var s = await team.session(); return s ? s.uid : null; } catch (e) { return null; } }
    async function writer() {
      var m = await member();
      if (!m || ['head', 'lead', 'staff'].indexOf(m.role) < 0) throw fail('ไม่มีสิทธิ์บันทึกส่งมอบ');
      return m;
    }
    async function anyone() { var m = await member(); if (!m) throw fail('ไม่มีสิทธิ์'); return m; }
    function older(r, ms) { return Date.parse(r.at) < now() - ms; }
    async function canUpload(path) {
      var m = PATH_RE.exec(path), r = m && find(m[1]), me = await member();
      return !!(r && me && ['head', 'lead', 'staff'].indexOf(me.role) >= 0 && r.uid === me.user_id && r.files.indexOf(m[2]) >= 0 &&
        !r.gone_at && !older(r, 30 * 86400000));
    }
    async function canDelete(path) { var m = PATH_RE.exec(path), r = m && find(m[1]); return !!(r && await member() && older(r, P().KEEP_MS)); }

    return withExport({
      mode: 'demo',
      list: async function (before, limit) {
        var m = await member();
        if (!m) return [];
        var lim = Math.min(Math.max(limit || 300, 1), 500);
        return S.rec.filter(function (r) { return !before || r.at < new Date(before).toISOString(); })
          .sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; }).slice(0, lim).map(function (r) { return out(r, m.user_id); });
      },
      save: async function (p) {
        var m = await writer();
        if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(p.id || ''))) throw fail('รหัสรายการไม่ถูกต้อง');
        var had = find(p.id);
        if (had) { if (had.uid !== m.user_id) throw fail('รหัสรายการซ้ำกับของคนอื่น'); return out(had, m.user_id); }
        var c = P().clean(p, new Date(now()));
        var r = Object.assign(c, { up_ok: false, at: new Date(now()).toISOString(), by: m.name || ({ head: 'หัวหน้า', lead: 'หัวหน้ากะ' }[m.role] || 'พนักงาน'),
          uid: m.user_id, gone_at: null, acc: m.emp || null, fixes: [] });
        S.rec.push(r); keep(); fire();
        return out(r, m.user_id);
      },
      fix: async function (p) {
        var m = await member();
        if (!m || ['head', 'lead', 'staff'].indexOf(m.role) < 0) throw fail('ไม่มีสิทธิ์แก้รายการส่งมอบ');
        if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(p.id || ''))) throw fail('รหัสรายการไม่ถูกต้อง');
        var r = find(p.id);
        if (!r) throw fail('ไม่พบรายการส่งมอบนี้');
        if (m.role === 'staff' && (r.uid !== m.user_id || older(r, P().FIX_HOURS * 3600000))) throw fail('แก้ได้เฉพาะรายการของตัวเอง ภายใน 24 ชม. — ให้หัวหน้าแก้ให้');
        var fx = Array.isArray(r.fixes) ? r.fixes : [];
        if (typeof p.base !== 'number' || p.base !== fx.length) throw fail('มีคนแก้รายการนี้ไปก่อนแล้ว — ปิดแล้วเปิดใหม่');
        var why = String(p.why == null ? '' : p.why).replace(/\s+/g, ' ').trim();
        if (!why) throw fail('ใส่เหตุผลที่แก้');
        if (Array.from(why).length > P().WHY_MAX) throw fail('เหตุผลยาวเกิน 100 ตัว');
        if (fx.length >= P().FIX_MAX) throw fail('แก้รายการนี้ครบ 20 ครั้งแล้ว');
        var d = P().fixDiff(r, p);
        Object.assign(r, d.set);
        r.fixes = fx.concat([{ at: new Date(now()).toISOString(), by: m.name || ({ head: 'หัวหน้า', lead: 'หัวหน้ากะ' }[m.role] || 'พนักงาน'), why: why, old: d.old, new: d.new }]);
        keep(); fire();
        return out(r, m.user_id);
      },
      upload: async function (id, name, blob) {
        var path = pathOf(id, name);
        if (!await canUpload(path)) throw fail(DENY);         // RLS ตรวจก่อน แบบ Postgres
        if (await files.get(path)) return true;               // มีแล้ว = ส่งซ้ำ ผ่าน (ไม่ทับ)
        if (blob && blob.size > MAX_BYTES) throw fail('รูปใหญ่เกิน 1 MB');
        // ชนิดไฟล์ตามชื่อ (.jpg / .png) แบบของจริงที่ส่ง contentType จากชื่อ — ชื่อผ่านกฎแล้วจึงเป็น JPEG / PNG เสมอ
        await files.put(path, blob);
        return true;
      },
      upDone: async function (id) {
        await anyone();
        var r = find(id);
        if (!r) throw fail('ไม่พบรายการส่งมอบนี้');
        if (r.up_ok || r.gone_at) return { ok: true, missing: [] };
        var miss = [];
        for (var i = 0; i < r.files.length; i++) if (!await files.get(pathOf(id, r.files[i]))) miss.push(r.files[i]);
        miss.sort();
        if (!miss.length) { r.up_ok = true; keep(); fire(); }
        return { ok: !miss.length, missing: miss };
      },
      url: async function (id, name) {
        var b = await this.blob(id, name);
        return G.URL && G.URL.createObjectURL ? G.URL.createObjectURL(b) : '';
      },
      blob: async function (id, name) {
        if (!await member()) throw fail(storageThai('not found'));
        var b = await files.get(pathOf(id, name));
        if (!b) throw fail(storageThai('not found'));
        return b;
      },
      due: async function () {
        if (!await member()) return [];
        return S.rec.filter(function (r) { return !r.gone_at && older(r, P().KEEP_MS); })
          .sort(function (a, b) { return a.at < b.at ? -1 : 1; }).slice(0, 50).map(function (r) { return { id: r.id, files: r.files.slice() }; });
      },
      remove: async function (paths) {
        var n = 0;
        for (var i = 0; i < (paths || []).length; i++) {
          if (await canDelete(paths[i]) && await files.get(paths[i])) { await files.del(paths[i]); n++; }
        }
        return n;
      },
      gone: async function (id) {
        var me = await anyone();
        var r = find(id);
        if (!r) throw fail('ไม่พบรายการส่งมอบนี้');
        if (r.gone_at) return out(r, me.user_id);
        if (!older(r, P().KEEP_MS)) throw fail('รายการนี้ยังไม่ครบ 1 ปี — ลบรูปไม่ได้');
        var left = 0;
        for (var i = 0; i < r.files.length; i++) if (await files.get(pathOf(id, r.files[i]))) left++;
        if (left) throw fail('ยังลบรูปไม่หมด (เหลือ ' + left + ' ไฟล์)');
        r.gone_at = new Date(now()).toISOString(); keep(); fire();
        return out(r, me.user_id);
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      /** เทสต์ / ปุ่มล้างโหมดซ้อม */
      reset: function () { S = { rec: [] }; keep(); },
      /** เทสต์: เลื่อนเวลารายการ (แทน update at ของ SQL) */
      _age: function (id, days) { var r = find(id); if (r) { r.at = new Date(now() - days * 86400000).toISOString(); keep(); } },
      _uid: uidNow,
    });
  }

  /** เปิดคู่กับ TeamDB: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store, files) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage, files);
    return supa(team);
  }

  G.PickupDB = { open: open, mem: mem, supa: supa, chunks: chunks, ptsOf: ptsOf, waitOf: waitOf, monthAll: monthAll, WAIT_MIN: WAIT_MIN, UP_DAYS: UP_DAYS, KEY: KEY, BUCKET: BUCKET, storageThai: storageThai };
})(typeof window !== 'undefined' ? window : globalThis);
