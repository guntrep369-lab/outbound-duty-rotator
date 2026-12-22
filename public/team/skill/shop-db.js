/**
 * @file shop-db.js — คำขอแลกของ (ร้านแลกแต้ม) · ของจริง = ตาราง team_redeem ผ่านฟังก์ชันใน supabase/team.sql (team_v16_points)
 * โหมดซ้อม (?team=demo) เก็บในเครื่องนี้ ทำตามกฎชุดเดียวกับ SQL — tests เทียบสองแบบ (src/data/team-points.test.js)
 *
 *   TeamShop.open(db) → api
 *     list(since)          คำขอที่เห็นได้: ที่ยังรอทั้งหมด + ตั้งแต่วัน since ('YYYY-MM-DD') · พนักงานเห็นของตัวเอง หัวหน้าเห็นทั้งหมด
 *     ask(rw)              ขอแลกของ id rw (ของตัวเอง) → คำขอ {id, emp, rw, name, cost, baht, st:'wait', at, mine:true}
 *     cancel(id)           ยกเลิกคำขอของตัวเองที่ยังรอ
 *     decide(id, ok, note) หัวหน้า: ให้ของแล้ว (ลงรายการ redeem ในสมุดแต้ม) / ไม่อนุมัติ
 *     onChange(fn)         มีคำขอเปลี่ยน (ของจริงฟัง Realtime · ซ้อมฟังในเครื่อง) → หยุดฟัง
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ภาษาไทย
 */
(function (G) {
  'use strict';

  var DEMO_KEY = 'wms:team:shopDemo';
  var MAX_WAIT = 3;

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function intIn(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v === Math.round(v) && v >= lo && v <= hi ? v : null; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  /** วันที่ / เดือนตามเวลาไทย (ฐานใช้ team_private.bkk) */
  function bkk(t) { var d = new Date(t + 7 * 3600000); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }

  /* ══ ของจริง ══ */
  function live(db) {
    return {
      mode: 'live',
      list: function (since) { return db.rpc('team_redeem_list', { p_since: since || '' }); },
      ask: function (rw) { return db.rpc('team_redeem_ask', { p_rw: String(rw || '') }); },
      cancel: function (id) { return db.rpc('team_redeem_cancel', { p_id: +id }); },
      decide: function (id, ok, note) { return db.rpc('team_redeem_decide', { p_id: +id, p_ok: !!ok, p_note: String(note || '') }); },
      onChange: function (fn) { return db.onTables ? db.onTables(['team_redeem'], function () { fn(); }) : function () {}; },
    };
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
    return {
      mode: 'demo',
      list: async function (since) {
        var m = await who(), S = load(), s = /^\d{4}-\d\d-\d\d$/.test(since || '') ? since : bkk(now() - 400 * 864e5);
        return S.rows.filter(function (q) { return (q.st === 'wait' || bkk(Date.parse(q.at)) >= s) && (q.user_id === m.user_id || m.role === 'head'); })
          .sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at) || b.id - a.id; }).map(function (q) { return out(q, m.user_id); });
      },
      ask: async function (rw) {
        var m = await who();
        if (m.role === 'viewer') throw fail('บัญชีดูอย่างเดียวแลกของไม่ได้');
        if (!m.emp) throw fail('บัญชีนี้ยังไม่ได้ผูกกับชื่อในตารางกะ — บอกหัวหน้า');
        var c = await cfgRaw();
        if (!isObj(c) || !isObj(c.auto) || c.auto.on !== true) throw fail('ร้านแลกแต้มยังปิดอยู่ — รอหัวหน้าเปิด');
        if (Array.isArray(c.hide) && c.hide.indexOf(m.emp) >= 0) throw fail('คุณไม่ได้อยู่ในพาสปอร์ตทักษะ — บอกหัวหน้า');
        var r = (Array.isArray(c.rewards) ? c.rewards : []).filter(function (x) { return isObj(x) && x.id === rw && x.on !== false; })[0];
        var cost = r ? intIn(r.cost, 1, 9999) : null, nm = r && typeof r.name === 'string' ? r.name.trim() : '';
        if (!r || cost === null || !nm || !/^[A-Za-z][A-Za-z0-9]{0,11}$/.test(String(rw || ''))) throw fail('ไม่พบของรางวัลนี้');
        var baht = intIn(r.baht, 0, 99999) || 0, lim = intIn(r.lim, 0, 99) || 0, S = load(), t = now();
        if (S.rows.filter(function (q) { return q.user_id === m.user_id && q.st === 'wait'; }).length >= MAX_WAIT) throw fail('มีคำขอรอหัวหน้าอยู่ ' + MAX_WAIT + ' รายการแล้ว — รอหัวหน้าให้ของก่อน');
        if (lim > 0) {
          var k = 'skill/log/' + bkk(t).slice(0, 7), ch = (await db.kvGet([k]))[0], used = 0;
          if (ch && isObj(ch.v)) Object.keys(ch.v).forEach(function (id) { var e = ch.v[id]; if (isObj(e) && e.t === 'redeem' && e.p === m.emp && e.s === rw && !('void' in e)) used++; });
          used += S.rows.filter(function (q) { return q.user_id === m.user_id && q.rw === rw && q.st === 'wait'; }).length;
          if (used >= lim) throw fail('เดือนนี้แลก' + nm.slice(0, 40) + ' ครบ ' + lim + ' ครั้งแล้ว');
        }
        var q = { id: ++S.seq, user_id: m.user_id, emp: m.emp, rw: rw, name: nm.slice(0, 40), cost: cost, baht: baht, st: 'wait',
          at: new Date(t).toISOString(), dec_at: null, dec_by: '', note: '' };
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
            v['q' + q.id] = { d: d, at: t, p: q.emp, t: 'redeem', s: q.rw, why: q.name, pts: -q.cost, baht: q.baht, rq: q.id, by: by };
            var res = await db.kvSave([{ k: k, v: v, base: cur ? cur.rev : 0 }], by);
            if (res && !res.conflict) break;
            if (i > 3) throw fail('มีคนบันทึกพร้อมกันหลายครั้ง — ลองใหม่อีกครั้ง');
          }
        }
        q.st = ok ? 'given' : 'no'; q.dec_at = new Date(t).toISOString(); q.dec_by = by; q.note = String(note || '').trim().slice(0, 120);
        keep(S);
        return out(q, m.user_id);
      },
      onChange: function (fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
      reset: function () { try { store.removeItem(DEMO_KEY); } catch (e) {} },
    };
  }

  function open(db, opt) { return db && db.mode === 'live' ? live(db) : demo(db, opt && opt.store, opt && opt.now); }

  G.TeamShop = { open: open, live: live, demo: demo, DEMO_KEY: DEMO_KEY, MAX_WAIT: MAX_WAIT, bkk: bkk };
})(typeof window !== 'undefined' ? window : globalThis);
