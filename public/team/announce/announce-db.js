/**
 * @file announce-db.js — ที่เก็บข้อมูลของประกาศทีม
 *
 * ของจริง = ฟังก์ชัน team_ann_* ใน supabase/team.sql (TeamDB.rpc) + Storage bucket 'announce' (TeamDB.storage)
 * โหมดซ้อม (?team=demo / ยังไม่ตั้ง Supabase) = กฎชุดเดียวกัน เก็บในเครื่องนี้ (wms:team:demo:ann · ไม่ส่งเตือนจริง)
 * — tests เดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกัน (src/data/team-announce-db.test.js)
 *
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความไทยพร้อมแสดง (e.team)
 *   หัวหน้า: send(p) → {ann, push} · list(before?, limit?) → [ann] ใหม่ก่อน · remind(id) → {ann, push, tell} · off(id) → ann
 *           upload(id, ไฟล์, blob) ส่งรูปก่อนส่งประกาศ (มีแล้ว = ผ่าน) · drop(id, ไฟล์) ลบรูปของที่ถอน / ยังไม่ส่ง
 *   คนอ่าน: mine() → [{id, body, aud, aud_name, until, pic, at, can, read_at}] · ack(id) → เวลาที่อ่าน
 *   ทุกคนที่เห็นประกาศ: url(id, ไฟล์) → ลิงก์ดูรูป (ของจริง = signed URL 1 ชม.)
 * ann = {id, body, aud, aud_name, until, pic, at, by, off_at, remind_n, remind_at, live, wait: อีกกี่วินาทีเตือนซ้ำได้,
 *        to: [{name, emp, read_at, push: เปิดรับเตือนไหม}]}
 *
 * โหลดเป็น classic script ต่อจาก announce.js เปิดเป็น window.TeamAnnDB
 */
(function (G) {
  'use strict';

  var KEY = 'wms:team:demo:ann', PIC = 'wms:team:demo:ann:pic:', SUBS = 'wms:team:demo:remind';
  var BUCKET = 'announce', MAX_BYTES = 1048576, ID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  function A() { return G.TeamAnn; }
  function fail(m) { return A().fail(m); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  /** ข้อความจาก Storage (อังกฤษ) → ไทย */
  function storageThai(e) {
    var m = String((e && (e.message || e.error)) || e || '');
    if (/row-level security|unauthorized|not allowed|403/i.test(m)) return 'ไม่มีสิทธิ์กับรูปนี้';
    if (/too large|maximum allowed size|413/i.test(m)) return 'รูปใหญ่เกิน 1 MB';
    if (/mime type|not supported/i.test(m)) return 'รูปนี้ใช้ไม่ได้ ลองรูปอื่น';
    if (/not found|404/i.test(m)) return 'ไม่พบรูปนี้';
    return G.TeamDB ? G.TeamDB.thai(e) : m || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง';
  }
  function dupErr(e) {
    var m = String((e && (e.message || e.error)) || ''), c = String((e && (e.statusCode || e.status)) || '');
    return c === '409' || /already exists|duplicate/i.test(m);
  }

  /* ══ ของจริง — Supabase ══ */
  function supa(team) {
    function bucket() {
      if (!team.storage) throw fail('ตัวเชื่อมแอปทีมรุ่นเก่า — รีเฟรชหน้านี้');
      return team.storage.from(BUCKET);
    }
    return {
      mode: 'live',
      send: function (p) { return team.rpc('team_ann_send', { p: p || {} }); },
      list: function (before, limit) { return team.rpc('team_ann_list', { p_before: before || null, p_limit: limit || 20 }); },
      remind: function (id) { return team.rpc('team_ann_remind', { p_id: id }); },
      off: function (id) { return team.rpc('team_ann_off', { p_id: id }); },
      mine: function () { return team.rpc('team_ann_mine'); },
      ack: function (id) { return team.rpc('team_ann_ack', { p_id: id }); },
      upload: async function (id, name, blob) {
        var r = await bucket().upload(id + '/' + name, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
        if (r.error && !dupErr(r.error)) throw fail(storageThai(r.error));
        return true;
      },
      drop: async function (id, name) {
        var r = await bucket().remove([id + '/' + name]);
        if (r.error) throw fail(storageThai(r.error));
        return (r.data || []).length;
      },
      url: async function (id, name) {
        var r = await bucket().createSignedUrl(id + '/' + name, 3600);
        if (r.error) throw fail(storageThai(r.error));
        return r.data.signedUrl;
      },
    };
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ team_ann_* ใน supabase/team.sql ══
   * opts.now() = นาฬิกา · opts.subs() → {user_id: จำนวนเครื่องที่รับเตือน} (ไม่ส่งมา = จากหน้าเตือนปิดกะโหมดซ้อม) */
  function mem(team, store, opts) {
    opts = opts || {};
    function now() { return opts.now ? +opts.now() : Date.now(); }
    function load() {
      try { var s = JSON.parse((store && store.getItem(KEY)) || 'null'); if (s && Array.isArray(s.ann)) return s; } catch (e) {}
      return { ann: [] };
    }
    function keep(S) { try { if (store) store.setItem(KEY, JSON.stringify(S)); } catch (e) { throw fail('พื้นที่ในเครื่องเต็ม'); } }
    function subs() {
      if (opts.subs) return opts.subs() || {};
      try { return (JSON.parse((store && store.getItem(SUBS)) || 'null') || {}).subs || {}; } catch (e) { return {}; }
    }
    function find(S, id) { return S.ann.filter(function (a) { return a.id === id; })[0] || null; }
    async function member() { try { var m = (await team.me()).member; return m && m.active ? m : null; } catch (e) { return null; } }
    async function head() { var m = await member(); if (!m || m.role !== 'head') throw fail('เฉพาะหัวหน้า'); return m; }
    function shared(m) { return m.role === 'lead' && !m.emp; }
    function live(a) { return !a.off_at && a.until >= A().bkk(now()); }
    function mine(a, m) { return a.to.filter(function (t) { return t.user_id === m.user_id; })[0] || null; }
    /** ann_head — ที่หัวหน้าเห็น · m.active: ปิดบัญชีแล้ว = เตือนไม่ได้ */
    async function out(a) {
      var sb = subs(), on = {};
      (await team.members()).forEach(function (m) { if (m.active) on[m.user_id] = 1; });
      return clone({ id: a.id, body: a.body, aud: a.aud, aud_name: a.aud_name, until: a.until, pic: a.pic, at: a.at, by: a.by,
        off_at: a.off_at, remind_n: a.remind_n, remind_at: a.remind_at, live: live(a),
        wait: Math.max(0, Math.ceil((Date.parse(a.remind_at || a.at) + A().GAP - now()) / 1000)),
        to: a.to.map(function (t) { return { name: t.name, emp: t.emp, read_at: t.read_at, push: !!(on[t.user_id] && sb[t.user_id]) }; })
          .sort(function (x, y) { return (x.read_at ? 1 : 0) - (y.read_at ? 1 : 0) || (x.name < y.name ? -1 : x.name > y.name ? 1 : x.emp < y.emp ? -1 : 1); }) });
    }
    function split(id, name) { return ID_OK.test(String(id)) && A().PIC_RE.test(String(name)) ? PIC + id + '/' + name : ''; }

    return {
      mode: 'demo',
      send: async function (p) {
        var h = await head(), c = A().clean(p), S = load(), until = A().untilOf(now(), c.days), had = find(S, c.id);
        if (had) {
          if (had.uid !== h.user_id || had.body !== c.body || had.aud !== c.aud || had.pic !== c.pic || had.until !== until) throw fail('ประกาศนี้ส่งไปแล้ว — โหลดหน้าใหม่');
          return { ann: await out(had), push: 0 };
        }
        if (c.pic && !(store && store.getItem(split(c.id, c.pic)))) throw fail('รูปยังขึ้นไม่ครบ ลองส่งใหม่');
        var to = (await team.members()).filter(function (m) { return A().reader(m) && (!c.emps || c.emps.indexOf(m.emp) >= 0); });
        if (!to.length) throw fail(c.aud === 'all' ? 'ยังไม่มีใครในทีมให้ส่งถึง' : 'กะนี้ยังไม่มีใครมีบัญชี — ส่งถึงทุกคนแทน');
        var a = { id: c.id, body: c.body, aud: c.aud, aud_name: c.aud_name, until: until, pic: c.pic, at: new Date(now()).toISOString(), by: h.name || 'หัวหน้า',
          uid: h.user_id, off_at: null, remind_n: 0, remind_at: null,
          to: to.map(function (m) { return { user_id: m.user_id, name: m.name || m.emp, emp: m.emp, read_at: null }; }) };
        S.ann.push(a); keep(S);
        var o = await out(a);
        return { ann: o, push: A().tally(o).can };
      },
      list: async function (before, limit) {
        await head();
        var L = load().ann.filter(function (a) { return !before || Date.parse(a.at) < Date.parse(before); })
          .sort(function (x, y) { return x.at < y.at ? 1 : -1; }).slice(0, Math.min(Math.max(limit || 20, 1), 50)), r = [];
        for (var i = 0; i < L.length; i++) r.push(await out(L[i]));
        return r;
      },
      remind: async function (id) {
        await head();
        var S = load(), a = find(S, id);
        if (!a) throw fail('ไม่พบประกาศนี้');
        if (a.off_at) throw fail('ถอนประกาศนี้ไปแล้ว');
        if (!live(a)) throw fail('ประกาศนี้หมดเวลาแล้ว');
        var o = await out(a), t = A().tally(o);
        if (t.can) {
          if (a.remind_n >= A().TIMES) throw fail('เตือนครบ 5 ครั้งแล้ว — ที่เหลือบอกเองดีกว่า');
          if (o.wait > 0) throw fail('เพิ่งเตือนไป รออีก ' + Math.ceil(o.wait / 60) + ' นาที');
          a.remind_n++; a.remind_at = new Date(now()).toISOString(); keep(S);
          o = await out(a);
        }
        return { ann: o, push: t.can, tell: t.tell.length };
      },
      off: async function (id) {
        await head();
        var S = load(), a = find(S, id);
        if (!a) throw fail('ไม่พบประกาศนี้');
        if (!a.off_at) { a.off_at = new Date(now()).toISOString(); keep(S); }
        return out(a);
      },
      mine: async function () {
        var m = await member();
        if (!m) return [];
        return load().ann.filter(function (a) { return live(a) && (mine(a, m) || shared(m)); })
          .map(function (a) {
            var t = mine(a, m);
            return { id: a.id, body: a.body, aud: a.aud, aud_name: a.aud_name, until: a.until, pic: a.pic, at: a.at, can: !!t, read_at: t ? t.read_at : null };
          }).sort(function (x, y) { return (x.read_at ? 1 : 0) - (y.read_at ? 1 : 0) || (x.at < y.at ? 1 : -1); });
      },
      ack: async function (id) {
        var m = await member();
        if (!m) throw fail('ไม่ได้อยู่ในทีม');
        var S = load(), a = find(S, id), t = a && mine(a, m);
        if (!t) throw fail(shared(m) ? 'บัญชีกลางกดรับทราบไม่ได้ — เข้าด้วยบัญชีของตัวเอง' : 'ประกาศนี้ไม่ได้ส่งถึงคุณ');
        if (a.off_at) throw fail('หัวหน้าถอนประกาศนี้แล้ว');
        if (!t.read_at) { t.read_at = new Date(now()).toISOString(); keep(S); }
        return t.read_at;
      },
      upload: async function (id, name, blob) {
        var m = await member(), k = split(id, name);
        if (!m || m.role !== 'head' || !k || find(load(), id)) throw fail(storageThai('403'));
        if (store.getItem(k)) return true;
        if (blob.size > MAX_BYTES) throw fail('รูปใหญ่เกิน 1 MB');
        var b = new Uint8Array(await blob.arrayBuffer()), s = '';
        for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
        try { store.setItem(k, 'data:image/jpeg;base64,' + G.btoa(s)); } catch (e) { throw fail('พื้นที่ในเครื่องเต็ม'); }
        return true;
      },
      drop: async function (id, name) {
        var m = await member(), k = split(id, name), a = find(load(), id);
        if (!m || m.role !== 'head' || !k || (a && !a.off_at) || !store.getItem(k)) return 0;
        store.removeItem(k);
        return 1;
      },
      url: async function (id, name) {
        var m = await member(), k = split(id, name), a = find(load(), id);
        var ok = m && k && (m.role === 'head' || (a && a.pic === name && live(a) && (mine(a, m) || shared(m))));
        var v = ok && store.getItem(k);
        if (!v) throw fail('ไม่พบรูปนี้');
        return v;
      },
    };
  }

  /** เปิดคู่กับ TeamDB: โหมดซ้อม = เก็บในเครื่องนี้ · ของจริง = Supabase */
  function open(team, store) {
    if (team && team.mode === 'demo') return mem(team, store !== undefined ? store : G.localStorage);
    return supa(team);
  }

  G.TeamAnnDB = { open: open, mem: mem, supa: supa, KEY: KEY, PIC: PIC, BUCKET: BUCKET, storageThai: storageThai };
})(typeof window !== 'undefined' ? window : globalThis);
