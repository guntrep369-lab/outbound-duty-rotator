/**
 * @file pickup-box.js — ที่เก็บในเครื่องของหน้าส่งมอบด่วน (IndexedDB 'wms-team-pickup')
 *
 * เก็บรูปเป็น Blob ได้ (localStorage เก็บไม่ไหว) · ไม่มี IndexedDB (เทสต์ / โหมดส่วนตัวบางเครื่อง) = เก็บในหน่วยความจำ
 *   out    ของที่บันทึกแล้วแต่ยังส่งขึ้นไม่ครบ (เน็ตอ่อน) — {id, uid, mode, p, blobs, done, saved, rec, err, tries}
 *   draft  ฟอร์มที่กรอกค้าง ต่อบัญชี (มือถือปิดแท็บตอนเปิดกล้อง / เผลอรีเฟรช แล้วกลับมาทำต่อได้)
 *   files  รูปของโหมดซ้อม (แทน Storage)
 *
 * window.PickupBox.open() → Promise<box>
 *   box.outAll() outPut(item) outDel(id) · draftGet(k) draftPut(k, d) draftDel(k)
 *   box.files = {get(path), put(path, blob), del(path), keys()} · box.wipe() ล้างทั้งหมด (ปุ่มล้างโหมดซ้อม)
 *   box.mem = true ถ้าเก็บในหน่วยความจำ (ปิดหน้าแล้วหาย — หน้าเตือนคน)
 */
(function (G) {
  'use strict';

  var NAME = 'wms-team-pickup', VER = 1, STORES = ['out', 'draft', 'files'];

  function memBox() {
    var M = { out: new Map(), draft: new Map(), files: new Map() };
    return mk({
      get: async function (s, k) { return M[s].get(k); },
      put: async function (s, k, v) { M[s].set(k, v); },
      del: async function (s, k) { M[s].delete(k); },
      all: async function (s) { return Array.from(M[s].values()); },
      keys: async function (s) { return Array.from(M[s].keys()); },
      wipe: async function () { STORES.forEach(function (s) { M[s].clear(); }); },
    }, true);
  }

  function req(r) { return new Promise(function (ok, bad) { r.onsuccess = function () { ok(r.result); }; r.onerror = function () { bad(r.error); }; }); }
  function idbBox(db) {
    function tx(s, mode) { return db.transaction(s, mode).objectStore(s); }
    return mk({
      get: function (s, k) { return req(tx(s, 'readonly').get(k)); },
      put: function (s, k, v) { return req(tx(s, 'readwrite').put(v, k)); },
      del: function (s, k) { return req(tx(s, 'readwrite').delete(k)); },
      all: function (s) { return req(tx(s, 'readonly').getAll()); },
      keys: function (s) { return req(tx(s, 'readonly').getAllKeys()); },
      wipe: async function () { for (var i = 0; i < STORES.length; i++) await req(tx(STORES[i], 'readwrite').clear()); },
    }, false);
  }

  function mk(io, mem) {
    return {
      mem: mem,
      outAll: function () { return io.all('out'); },
      outPut: function (it) { return io.put('out', it.id, it); },
      outDel: function (id) { return io.del('out', id); },
      draftGet: function (k) { return io.get('draft', k); },
      draftPut: function (k, d) { return io.put('draft', k, d); },
      draftDel: function (k) { return io.del('draft', k); },
      files: {
        get: function (p) { return io.get('files', p); },
        put: function (p, b) { return io.put('files', p, b); },
        del: function (p) { return io.del('files', p); },
        keys: function () { return io.keys('files'); },
      },
      wipe: function () { return io.wipe(); },
    };
  }

  var opened = null;
  function open() {
    if (opened) return opened;
    opened = new Promise(function (ok) {
      var idb = null;
      try { idb = G.indexedDB; } catch (e) { idb = null; }
      if (!idb) return ok(memBox());
      var r;
      try { r = idb.open(NAME, VER); } catch (e) { return ok(memBox()); }
      r.onupgradeneeded = function () { var db = r.result; STORES.forEach(function (s) { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); }); };
      r.onsuccess = function () { ok(idbBox(r.result)); };
      r.onerror = function () { ok(memBox()); };
      r.onblocked = function () { ok(memBox()); };
    });
    return opened;
  }

  G.PickupBox = { open: open, memBox: memBox, NAME: NAME };
})(typeof window !== 'undefined' ? window : globalThis);
