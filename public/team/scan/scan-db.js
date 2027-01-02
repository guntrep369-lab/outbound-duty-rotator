/**
 * @file scan-db.js — ที่เก็บข้อมูลของหน้ายิงตรวจสินค้า
 *
 * ของจริง = ฟังก์ชัน scan_* ใน supabase/team.sql (TeamDB.rpc)
 * โหมดซ้อม (?team=demo) = กฎชุดเดียวกัน เก็บใน localStorage wms:team:demo:scan (เปิดสองแท็บ = สองเครื่อง)
 *   — เทสต์สุ่มเดินเรื่องเดียวกันกับสองแบบแล้วผลต้องเหมือนกันทุกช่อง (src/data/team-scan-db.test.js)
 *
 * ทุกคำสั่ง async · ผิดกฎ = throw Error ข้อความไทย (e.team) · e.code ว่าง = เน็ตหลุด (ลองใหม่ได้) · 42501 = ไม่มีสิทธิ์ / หลุดล็อกอิน
 *   sync(rev, [เหตุการณ์]) → delta + {res: [{id, no}]}      ส่งที่ค้าง + รับที่เปลี่ยน (ไม่มีของค้าง = รับอย่างเดียว)
 *   load(p, rev) → {sum} (p.dry = ดูก่อน) หรือ delta + {sum}
 *   match(บาร์โค้ด, รหัส | '', rev) · conf(p, rev) → delta
 *   item({op: put, l: [{s, n, k, b}], hand} | {op: off, s} | {op: guard, on}, rev) → delta + {sum} รายชื่อสินค้า (หน้า team/items/) · items ใน delta: {s, n, k, t: ok | off, h: ชื่อแก้เอง}
 *   item({op: pic, l: [{s: [รหัส], d: data URL รูปใหม่ | id: รูปเดิม | ไม่ส่งทั้งคู่ = เอารูปออก}]}, rev) → delta + {sum: {n, miss}} · items[].p = รหัสรูป · pics([รหัสรูป ไม่เกิน 40]) → {รหัสรูป: data URL} (scan-pic.js เก็บไว้ในเครื่อง)
 *   story(id) → {label, ev} · find(ข้อความ) → [ใบ] · onChange(fn) → หยุดฟัง
 *   pick({op: new, sn, sheets: [{id, kind: mix | big | small | back, x, labs: {ใบ: {รหัส: ชิ้น}}}]} | {op: off, id} | {op: kind, s, k} | {op: strat, l: [กลยุทธ์], was: รายการก่อนแก้ | null}, rev) → delta   ใบหยิบของ (scan-pick.js · pick-strat.js) · code P0409 = มีคนแก้กลยุทธ์ไปก่อน
 *   day(จากวัน, ถึงวัน) → {days: [{d, so, done, qty}], bad: [{t, k, l, so, s, w, n}], names} ให้สมุดกะ / ส่งผิด (../team-scan.js)
 *   proof(จากวัน, ถึงวัน) → {days: [{d, scan, pass, hand, left, h: {ชั่วโมง: [ยิงครบ, ให้ผ่าน]}, car: {ขนส่ง: [ยิงครบ, หลังรถออก]}, bad: [{t, k, o, s, w, n}], over, loose}], names, trucks} ผลของแอป (../kpi · team_v46_proof)
 *   link(รหัส | '' | ไม่ส่ง) → {at, by, used} ลิงก์ให้ 3PL อัปไฟล์ · inbox(id, ทิ้ง) → ไฟล์ที่ 3PL ส่งมา
 *   tellLink(รหัส | '' | ไม่ส่ง) → {at, by, used} ลิงก์ให้โลจิสแจ้งยกเลิก / เลื่อน · note({op: take | drop | undo, b, c} | {op: add, id, act, to, codes}, rev) → delta
 *   logis(rev, [ไฟล์รอรับที่มีเนื้อในแล้ว]) → {rev, full, now, labels, items, inbox: [{id, at, who, name, n, labels, names}]} หน้างานโลจิส (../logis/) อ่านอย่างเดียว ตามเมนูของบัญชี
 *   send(ก้อน | ไม่ส่ง) · tell(ก้อน | ไม่ส่ง) ของบัญชีโลจิสที่ล็อกอินอยู่ = ใช้ api.account() ได้หน้าตาเดียวกับ outside แต่ไม่ต้องมีรหัสลิงก์
 * หน้าออเดอร์ / วางไฟล์ (../orders · ../files · team_v32_orders) คนในทีมหรือบัญชีโลจิสที่ล็อกอิน:
 *   osync(rev, [เหตุการณ์]) → delta + {ords: [{k, car, so, day, at, d, hold, ed: {f, x, log: [{at, by, own, t}]} แก้มือ}], prints: [{k, s, at, by}], pdfs: [{id, at, by, name, pages}], hist: [{id, at, by, name, n}]}
 *   oload({id, name, dry, edit, labels, names, n, ords, add: [{s, n}] สินค้าใหม่}, rev) → delta + {sum} · ords[].ed = {f, x, t} · code P0409 = มีคนเพิ่งเปลี่ยนออเดอร์เดียวกัน · omark([{k, s}], rev) → delta · opdf({op: put | drop | get, id, name, pages, b}, rev) → delta | {id, name, b}
 * ขอคลิปแพ็กของ (scan-clip.js · team_v33_scan_clip):
 *   clipAsk({op: ask | drop, k: ขนส่ง|เลขออเดอร์}, rev) → เหมือน osync · osync มี clips: [{k, id, tok, at, by, exp, seen, c: [{i, l, lab, sn, f, s, t, u: ask | up | miss, url: [ทีละส่วน], why}]} | {k, off}] (โลจิสที่ไม่ได้ติ๊กไม่มีช่องนี้)
 *   inv({op: see | make | get | skip, id}) → ไฟล์ส่ง Inventory ไปตัดสต๊อก (หน้าออเดอร์ · ord-inv.js · ผลดูที่ ord_inv ใน supabase/team.sql) ออเดอร์ที่แพ็กครบเข้าไฟล์ครั้งเดียว
 *   exportRows() → [{k, v, rev, at, by}] ก้อนสำหรับไฟล์สำรอง ไม่มีข้อมูลลูกค้า · restore([ก้อน], ลองดูก่อน) → {item, label, ev, ord, more} เติมเฉพาะที่หายไป · เฉพาะหัวหน้า
 *   clipUp({op: up, id, i, z, url} | {op: miss, id, i, why}, rev) → delta · clipDue() → [ไฟล์ที่ไม่มีใครใช้แล้ว] · clipOpen(รหัสในลิงก์, {seen}) → {car, so, exp, c}
 *   files = ที่เก็บคลิปบนเว็บ {put(ชื่อ, ก้อน, ชนิด), sign(ชื่อ, วินาที) → ลิงก์, drop([ชื่อ])}
 * ScanDB.outside(รหัสในลิงก์) สำหรับหน้าที่ไม่ล็อกอิน → {send(ก้อน | ไม่ส่ง) → {names, sent} (send.html), tell(ก้อน | ไม่ส่ง) → {res: [{c, r, n}], list: [{c, at, who, act, to, s}]} (tell.html)}
 * delta = {rev, full, now, conf, labels, items: [{s, n, k: อยู่ใบหยิบไหน}], picks: [{id, day, no, kind, x, labs, off, at, by, sn}], asks: [{id, c: [{i, st, d, f}]}] คลิปที่รอคอมโต๊ะส่งขึ้น, bars: [{code, kind, sku, skip, n, label, sn, at}], files: [{at, by, name}], inbox: [{id, at, who, name, n, old}],
 *   notes: [{b, c: เลข, at, who, own, act: cancel | post | back, to, ids, r, st: on | ask | off, fin, by}]}  เรื่องที่โลจิสแจ้ง
 */
(function (G) {
  'use strict';

  const KEY = 'wms:team:demo:scan';
  const C = () => G.ScanCore;
  const fail = (m, code) => { const e = new Error(m); e.team = true; e.code = code === undefined ? 'P0001' : code; return e; };
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  /* จดไว้อย่างเดียว / ไม่มีอะไรให้เปลี่ยน = rev ของใบไม่ขยับ */
  const QUIET = ['size', 'item', 'over', 'cancel', 'post', 'changed', 'slotbad', 'unlock', 'unknown', 'nolabel', 'clip', 'due', 'pulled', 'keep'];
  const DAY = /^\d{4}-\d\d-\d\d$/;
  const CLIP = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(\d{1,4})(-[2-5])?\.(mp4|webm)$/, CLIPF = /^SC_[A-Za-z0-9-]{1,60}_\d{6}_\d{1,3}\.(webm|mp4)$/;

  /* ══ ของจริง — Supabase ══ */
  function supa(team) {
    const rpc = (n, a) => team.rpc(n, a), box = () => { if (!team.storage) throw fail('ตัวเชื่อมแอปทีมรุ่นเก่า รีเฟรชหน้านี้'); return team.storage.from('clip'); };
    const bad = (e) => fail(e.message || 'ส่งคลิปไม่สำเร็จ', String(e.statusCode || e.status || ''));
    return {
      mode: 'live',
      peek: () => { if (!team.scanState) throw fail('ตัวเชื่อมแอปทีมรุ่นเก่า รีเฟรชหน้านี้'); return team.scanState(); },
      sync: (rev, ev) => rpc('scan_sync', { p_rev: rev || 0, p_ev: ev || [] }),
      load: (p, rev) => rpc('scan_load', { p, p_rev: rev || 0 }),
      ok: (k, v, rev) => rpc('scan_ok', { p_k: k, p_v: v || '', p_rev: rev || 0 }),
      pick: (p, rev) => rpc('scan_pick_do', { p, p_rev: rev || 0 }),
      match: (code, sku, rev) => rpc('scan_match', { p_code: code, p_sku: sku || null, p_rev: rev || 0 }),
      conf: (p, rev) => rpc('scan_conf', { p, p_rev: rev || 0 }),
      item: (p, rev) => rpc('scan_item_do', { p, p_rev: rev || 0 }),
      pics: (ids) => rpc('scan_pics', { p_ids: ids }),
      story: (id) => rpc('scan_story', { p_id: id }),
      find: (q) => rpc('scan_find', { p_q: q }),
      day: (a, b) => rpc('scan_day', { p_from: a, p_to: b }),
      proof: (a, b) => rpc('scan_proof', { p_from: a, p_to: b }),
      link: (k) => rpc('scan_link_set', k === undefined ? {} : { p_token: k }),
      inbox: (id, drop) => rpc('scan_inbox_get', { p_id: id, p_drop: !!drop }),
      tellLink: (k) => rpc('scan_tell_set', k === undefined ? {} : { p_token: k }),
      seeLink: (k) => rpc('scan_see_set', k === undefined ? {} : { p_token: k }),
      note: (p, rev) => rpc('scan_note_do', { p, p_rev: rev || 0 }),
      logis: (rev, has) => rpc('logis_data', { p_rev: rev || 0, p_in: has || [] }),
      osync: (rev, ev) => rpc('ord_sync', { p_rev: rev || 0, p_ev: ev || [] }),
      oload: (p, rev) => rpc('ord_load', { p, p_rev: rev || 0 }),
      omark: (m, rev) => rpc('ord_mark', { p: { m }, p_rev: rev || 0 }),
      opdf: (p, rev) => rpc('ord_pdf', { p, p_rev: rev || 0 }),
      clipAsk: (p, rev) => rpc('scan_clip_ask', { p, p_rev: rev || 0 }),
      clipUp: (p, rev) => rpc('scan_clip_up', { p, p_rev: rev || 0 }),
      clipDue: () => rpc('scan_clip_due', {}),
      inv: (p) => rpc('ord_inv', { p }),
      exportRows: () => rpc('scan_backup', {}),
      restore: (rows, dry) => rpc('scan_restore', { p: rows, p_dry: !!dry }),
      files: {
        /* ชื่อซ้ำ = รอบก่อนขึ้นไปแล้วแต่เน็ตหลุดก่อนได้คำตอบ */
        put: async (name, blob, type) => { const r = await box().upload(name, blob, { contentType: type, upsert: false, cacheControl: '3600' }); if (r.error && !/exists|duplicate/i.test(r.error.message || '') && String(r.error.statusCode) !== '409') throw bad(r.error); },
        sign: async (name, secs) => { const r = await box().createSignedUrl(name, secs); if (r.error) throw bad(r.error); return r.data.signedUrl; },
        drop: async (names) => { const r = await box().remove(names); if (r.error) throw bad(r.error); },
      },
      account: () => ({ mode: 'live', send: (p) => rpc('scan_send', { p_token: '', p: p || null }), tell: (p) => rpc('scan_tell', { p_token: '', p: p || null }) }),
      onChange: (fn) => (team.onTables ? team.onTables(['scan_state'], fn) : function () {}),
    };
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ scan_* ใน supabase/team.sql ══ opts.now() = นาฬิกา ms · opts.seed() = ข้อมูลตั้งต้น */
  function mem(team, store, opts) {
    opts = opts || {};
    const clock = opts.now || Date.now, subs = [], empty = () => ({ rev: 0, conf: {}, L: {}, I: {}, B: {}, ev: [], F: [], X: [], K: null, T: [], KT: null, A: {}, PK: [], O: {}, PR: {}, PD: [], AS: {}, CF: [], IV: [], IL: {}, PX: {}, SE: null, prune: '' }), pdfs = new Map();
    let S = null;
    function read() {
      if (!store) { S = S || (opts.seed ? opts.seed() : empty()); return S; }
      try { S = JSON.parse(store.getItem(KEY) || 'null'); } catch (e) { S = null; }
      if (!S || !S.L) { S = opts.seed ? opts.seed() : empty(); keep(); }
      return S;
    }
    function keep() { if (S.ev.length > 6000) S.ev = S.ev.slice(-5000); if (store) try { store.setItem(KEY, JSON.stringify(S)); } catch (e) { S.ev = S.ev.slice(-1500); try { store.setItem(KEY, JSON.stringify(S)); } catch (x) { /* ที่เก็บเต็ม */ } } }
    const fire = () => subs.slice().forEach((f) => { try { f('scan_state'); } catch (e) { /* หน้าอื่นปิดไปแล้ว */ } });
    async function me(lead) {
      let m = null; try { m = (await team.me()).member; } catch (e) { m = null; }
      if (!m || !m.active || !['head', 'lead', 'staff'].includes(m.role)) throw fail('ไม่มีสิทธิ์ยิงตรวจสินค้า', '42501');
      if (lead && m.role === 'staff') throw fail('เฉพาะหัวหน้าและหัวหน้ากะ', '42501');
      return { role: m.role, name: m.name || { head: 'หัวหน้า', lead: 'หัวหน้ากะ', staff: 'พนักงาน' }[m.role] };
    }
    async function member() { let m = null; try { m = (await team.me()).member; } catch (e) { m = null; } if (!m || !m.active) throw fail('ยังไม่ได้อยู่ในทีม', '42501'); return m; }
    /** บัญชีโลจิสที่ล็อกอินอยู่ (team_private.logis_door) → ชื่อบัญชี */
    async function door(menu) { let g = null; try { g = (await team.me()).logis; } catch (e) { g = null; } if (!g || !g.active || !g.menus.includes(menu)) throw fail('หัวหน้ายังไม่ได้เปิดเมนูนี้ให้', '42501'); return g.name || 'โลจิส'; }
    const iso = (t) => new Date(t).toISOString();
    const rank = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const push = (o) => { S.ev.push(Object.assign({ at: iso(clock()) }, o)); };
    /** เลขที่วางมา ตัดซ้ำ 1–100 เลข · มีตัวที่ไม่ใช่เลข = null (team_private.scan_codes) */
    const codesOf = (v) => { if (!Array.isArray(v) || !v.length || v.length > 100) return null; const L = v.map((c) => (c === null || c === undefined ? '' : String(c)).trim().toUpperCase()); return L.every((c) => /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c)) ? Array.from(new Set(L)) : null; };

    /** แถวที่ส่งให้หน้าเว็บ: ตัดช่องว่างออกแบบเดียวกับ jsonb_strip_nulls */
    function row(u) { const o = {}; Object.keys(u).forEach((k) => { if (u[k] !== null && u[k] !== undefined && !['up_at', 'chg_no', 'who'].includes(k)) o[k] = u[k]; }); return clone(o); }
    /** ไฟล์จาก 3PL ที่ยังไม่รับทุกไฟล์ เรียงตามที่ส่ง · old = ส่งก่อนอันที่รับล่าสุด (ไม่ซ่อน เพราะอาจมีใบที่ยังไม่เข้า) */
    function waiting(now) {
      const X = S.X || [], took = (b) => S.F.some((f) => f.id === b.id), last = X.filter(took).map((b) => b.at).sort().pop() || '';
      return X.filter((b) => Date.parse(b.at) > now - 3 * 864e5 && !took(b)).slice(0, 20).map((b) => ({ id: b.id, at: b.at, who: b.who, name: b.name, n: b.n, old: b.at < last }));
    }
    /** กลยุทธ์หยิบของ ส่งเฉพาะตอนที่เปลี่ยน */
    const strat = (v) => { const s = S.conf.strat; return s && (!v || s.rev > v) ? { strat: clone(s) } : {}; };
    function delta(rev) {
      const v = rev > S.rev || !(rev > 0) ? 0 : rev, now = clock(), d = C().dayOf(now), back = C().dayOf(now - 14 * 864e5), pick = (o) => Object.keys(o).sort(rank).map((k) => o[k]).filter((x) => x.rev > v);
      const conf = clone(S.conf); delete conf.strat;
      return { ...strat(v), rev: S.rev, full: v === 0, conf, now: iso(now),
        labels: pick(S.L).filter((l) => v || l.pull || l.chg || Date.parse(l.up_at) > now - 4 * 864e5 || (l.st !== 'done' && l.day >= back && d)).map(row),
        items: pick(S.I).map((x) => { const o = { s: x.sku, n: x.name }; if (x.kind) o.k = x.kind; if (x.st) o.t = x.st; if (x.hand) o.h = true; if (x.pic) o.p = x.pic; return o; }),
        picks: picks().filter((k) => k.rev > v && Date.parse(k.at) > now - 3 * 864e5).sort((a, b) => rank(a.at, b.at) || a.no - b.no || rank(a.id, b.id)).map((k) => { const o = clone(k); delete o.rev; if (o.off) delete o.labs; else delete o.off; return o; }),
        asks: asks().filter((a) => a.rev > v).map((a) => ({ id: a.id, c: alive(a) ? a.clips.filter((c) => c.u === 'ask').map((c) => ({ i: c.i, st: c.st, d: c.d, f: c.f })) : [] })).filter((a) => v || a.c.length),
        bars: pick(S.B).filter((b) => v || b.sku || !b.skip).map((b) => { const o = row(b); delete o.rev; return o; }),
        files: S.F.filter((f) => !v || f.rev > v).slice(-5).reverse().map((f) => ({ at: f.at, by: f.by, name: f.name })), inbox: waiting(now),
        notes: newest(notes().filter((n) => n.rev > v && (v || n.st === 'ask' || Date.parse(n.at) > now - 3 * 864e5 || (n.st === 'on' && !n.ids.length)))).slice(0, 200).map((n) => { const o = clone(n); if (!o.to) delete o.to; delete o.rev; return o; }),
        acks: Object.keys(S.A || {}).filter((k) => S.A[k].rev > v && (v || Date.parse(S.A[k].at) > now - 4 * 864e5)).reduce((o, k) => { o[k] = S.A[k].v; return o; }, {}) };
    }
    /* ── ขอคลิปแพ็กของ (กติกาเดียวกับ scan_clip_*) ── */
    const asks = () => { S.AS = S.AS || {}; return Object.keys(S.AS).sort(rank).map((k) => S.AS[k]); }, alive = (a) => !!a && !a.off && Date.parse(a.exp) > clock();
    const clipSize = (l) => Math.round(l.reduce((n, c) => n + (c.u === 'miss' ? 0 : c.z || c.s * 200000), 0));
    /** ไฟล์นี้เป็นของคลิปไหน → ask | up | null (ลบได้) */
    const clipAt = (name) => { const m = CLIP.exec(name), a = m && asks().find((x) => x.id === m[1]), c = alive(a) && a.clips.find((x) => String(x.i) === m[2] && CLIPF.exec(x.f)[1] === m[4]); return c && c.u !== 'miss' ? c.u : null; };
    const clipMore = (v, own) => ({ clips: asks().filter((a) => a.rev > v && (v || alive(a))).map((a) => {
      if (!alive(a)) return { k: a.k, off: true }; const o = { k: a.k, id: a.id, tok: a.tok, at: a.at, exp: a.exp, by: own || lgs(a.by) ? a.by : 'คลัง' }; if (a.used_at) o.seen = a.used_at;
      o.c = a.clips.map((c) => { const x = { i: c.i, l: c.l, s: c.s, t: c.t, u: c.u }; if (c.lab) x.lab = c.lab; if (own) { if (c.sn) x.sn = c.sn; x.f = c.f; } if (c.url) x.url = clone(c.url); if (c.why) x.why = c.why; return x; }); return o;
    }) });
    /** เก็บตัวคลิปของโหมดซ้อมในเครื่องนี้ */
    let shelf = null; const blobs = async () => shelf || (shelf = opts.blobs || (G.ScanBox ? await G.ScanBox.open('wms-team-scan-demo:clips') : { get: async () => null, set: async () => {} }));

    /* ── ใบหยิบของ (กติกาเดียวกับ scan_pick_do) ── */
    const picks = () => (S.PK = S.PK || []);
    /** บวก / ลบ ยอดที่ออกใบหยิบแล้วในใบ */
    function pkAdd(labs, sign, rev) {
      Object.keys(labs).forEach((id) => { const l = S.L[id]; if (!l) return; const o = Object.assign({}, l.pk); Object.keys(labs[id]).forEach((s) => { o[s] = (o[s] || 0) + sign * labs[id][s]; }); Object.keys(o).forEach((s) => { if (!(o[s] > 0)) delete o[s]; }); l.pk = Object.keys(o).length ? o : null; l.rev = rev; });
    }
    const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
    /** เลขงานในไฟล์ 3PL: เว้นวรรคเดียว ตัวใหญ่ */
    const conOf = (v) => C().up(String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ')).slice(0, 60);
    /** มาหลังตัดรอบกี่นาที (null = ทัน / ไม่ได้ตั้งเวลา / เป็นของวันหลัง) */
    function slow(car, day, at) { const c = C().mins((S.conf.cuts || {})[car]); if (c === null || day > C().dayOf(at)) return null; return Math.max(0, Math.floor((Date.parse(iso(at)) + 7 * 36e5) % 864e5 / 6e4) - c) || null; }
    /** ออเดอร์เดิมในเลขใบใหม่: เคยตรวจส่งแล้วมีของซ้ำกัน · ใบเดิมยังรอและของเหมือนกันทุกชิ้น */
    function twice(L, so, code, items, ids, car) {
      const sig = C().sig(items), e = (S.O || {})[car + '|' + so], hand = !!e && !!e.ed && 'i' in e.ed.f, a = !so ? [] : Object.keys(L).map((k) => L[k]).filter((l) => l.so === so && l.code !== code && !ids.has(l.id) && (l.st === 'done' ? l.items.some((i) => items.some((j) => C().plain(j.s) === C().plain(i.s))) : C().todo(l) && (hand || C().sig(l.items) === sig)));
      const l = a.sort((x, y) => (y.st === 'done') - (x.st === 'done') || (Date.parse(y.at) || 0) - (Date.parse(x.at) || 0) || rank(x.id, y.id))[0]; if (!l) return null;
      const o = { l: l.id, c: l.code, st: l.st, same: C().sig(l.items) === sig }; if (l.at) o.at = l.at; return o;
    }
    /* ── เรื่องที่โลจิสแจ้ง (กติกาเดียวกับ scan_tell_do / scan_told) ── */
    const notes = () => (S.T = S.T || []), newest = (a) => a.slice().sort((x, y) => Date.parse(y.at) - Date.parse(x.at) || rank(x.c, y.c));
    const off = (n, fin, rev, who) => { n.st = 'off'; n.fin = fin; n.rev = rev; if (who) n.by = who; }, inside = (a, b) => a.length > 0 && a.every((x) => b.includes(x));
    /** ใบใหม่จากไฟล์ มีคนแจ้งหยุดไว้ก่อนไหม */
    function told(keys, L) {
      const now = clock(), d = C().dayOf(now);
      return newest(notes().filter((n) => n.st === 'on' && n.act !== 'back' && keys.includes(n.c) && Date.parse(n.at) > now - 14 * 864e5 && (!n.to || n.to > d) && (!n.ids.length || n.ids.some((i) => L[i] && C().dead(L[i])))))[0] || null;
    }
    function tellIn(p, dry) {
      const d = C().dayOf(clock()), codes = Array.isArray(p.codes) && p.codes.length && p.codes.length <= 100 ? Array.from(new Set(p.codes.map((c) => C().up(c)))) : [], to = p.act === 'post' && DAY.test(p.to || '') ? p.to : null;
      if (!codes.length || codes.some((c) => !/^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c))) throw fail('ใส่เลขออเดอร์หรือเลขพัสดุ ครั้งละ 1–100 เลข');
      if (!['cancel', 'post', 'back'].includes(p.act) || (!dry && !UUID.test(p.id || ''))) throw fail('ข้อมูลไม่ครบ');
      if (to && (to <= d || Date.parse(to) - Date.parse(d) > 90 * 864e5)) throw fail('วันส่งใหม่ต้องเป็นพรุ่งนี้เป็นต้นไป ไม่เกิน 90 วัน');
      return { codes, to };
    }
    /** ทำตามที่แจ้งทีละเลข · rev ว่าง = ดูก่อน ไม่แตะอะไร */
    function tellDo(bid, who, own, act, to, codes, rev) {
      const now = clock(), d = C().dayOf(now);
      return codes.map((c) => {
        const all = Object.keys(S.L).sort(rank).map((k) => S.L[k]).filter((l) => l.code === c || l.so === c || l.id === c), ids = []; let live = 0, pull = false, fresh = false, st = null, on = null;
        all.forEach((l) => {
          const gone = C().dead(l); if (gone) { st = l.st; on = l.to_day; } else live++;
          if (act === 'back') { if (gone) ids.push(l.id); return; }
          if (l.st === 'done' && l.day < d && C().dayOf(l.at) < d) return;
          ids.push(l.id); if (l.st === act && (l.to_day || null) === to) { if (rev && l.re) { l.re = null; l.rev = rev; l.up_at = iso(now); } return; }
          fresh = true; if (l.pull || l.st === 'done' || C().have(l) > 0) pull = true;
          if (!rev) return;
          C().apply(l, { k: 'set-' + act, x: to ? { to } : {} }); l.rev = rev; l.up_at = iso(now);
          push({ id: C().uid(), l: l.id, k: 'set-' + act, s: null, n: null, x: to ? { src: 'tell', to } : { src: 'tell' }, st: '', sn: (own ? who : 'โลจิส ' + who).slice(0, 30), by: who, t: iso(now), no: null });
        });
        if (!all.length) { const w = newest(notes().filter((n) => n.c === c && n.st === 'on' && n.act !== 'back' && !n.ids.length))[0]; if (w) { st = w.act; on = w.to; } }
        const r = act === 'back' ? (ids.length || (!all.length && st) ? 'ask' : all.length ? 'live' : 'none') : !all.length ? 'wait' : pull ? 'pull' : fresh ? 'stop' : ids.length ? 'same' : 'sent', idle = ['sent', 'live', 'none'].includes(r);
        if (rev) {
          if (!idle) notes().forEach((n) => { if (n.st !== 'off' && (act !== 'back' || n.st === 'ask') && (n.c === c || inside(n.ids, ids))) off(n, 'new', rev); });
          notes().push({ b: bid, c, at: iso(now), who, own, act, to, ids, r, st: idle ? 'off' : act === 'back' ? 'ask' : 'on', fin: '', by: '', rev });
        }
        const o = { c, r, n: all.length }; if (!rev && !live && st) { o.st = st; if (on) o.to = on; } return o;
      });
    }
    const tellGot = (bid, codes) => notes().filter((n) => n.b === bid).sort((a, b) => codes.indexOf(a.c) - codes.indexOf(b.c)).map((n) => ({ c: n.c, r: n.r, n: n.ids.length }));
    function bar(code, o, rev) {
      const b = S.B[code];
      if (b) Object.assign(b, o, { n: b.n + 1, rev }); else S.B[code] = Object.assign({ code, kind: 'item', sku: null, skip: false, n: 1, label: '' }, o, { rev });
    }

    /** เหตุการณ์ 1 ก้อน → เหตุผลที่ไม่นับ (null = นับ) */
    function accept(e, m, rev) {
      const now = clock();
      if (!e || !UUID.test(e.id || '') || !e.st || !C().KINDS.includes(e.k)) return 'bad';
      const n = e.n === undefined || e.n === null ? 1 : e.n; if (n % 1 || n < 1 || n > 999) return 'bad';
      let t = Date.parse(e.t); if (isNaN(t)) { if (e.t) return 'bad'; t = now; } if (t > now + 3e5 || t < now - 7 * 864e5) t = now;
      const s = C().up(e.s) || null, x = e.x && JSON.stringify(e.x).length <= 600 ? clone(e.x) : {}, sn = String(e.sn || '').slice(0, 30), st = String(e.st).slice(0, 40);
      let no = null, l = e.l || null; const u = l ? S.L[l] : null;
      if (l && !u) { no = 'nolabel'; x.l = String(l).slice(0, 60); l = null; }
      const E = { id: e.id, k: e.k, s, n, x, st, sn, t: iso(t) };
      if (!no && !l && (e.k === 'unknown' || e.k === 'nolabel') && s) bar(s, { kind: S.B[s] ? S.B[s].kind : e.k === 'nolabel' ? 'label' : 'item', sn, by: m.name, at: E.t }, rev);
      if (!no && u) {
        if ((C().LEAD.includes(e.k) && m.role === 'staff') || (C().HEAD.includes(e.k) && m.role !== 'head')) no = 'role';
        else {
          const was = JSON.stringify(u), old = u.chg;
          no = C().apply(u, E) || null;
          if ((e.k === 'done' || e.k === 'pass') && !no) u.who = m.name;
          if (e.k === 'pass' && !no) u.why = u.why.slice(0, 60);
          if (!u.at) u.who = '';
          if (e.k === 'keep' && old) u.chg_no = old;
          if (e.k === 'reset' && !no) u.chg_no = null;
          if (no || was !== JSON.stringify(u) || !QUIET.includes(e.k)) { u.rev = rev; u.up_at = iso(now); }
        }
        if (e.k === 'unknown' && s) bar(s, { label: u.id, sn, by: m.name, at: E.t }, rev);
      }
      push({ id: e.id, l, k: e.k, s, n: ['ok', 'hand', 'newbox'].includes(e.k) ? n : null, x: Object.keys(x).length ? x : null, st, sn, by: m.name, t: E.t, no });
      return no;
    }

    /** รายการของในใบ: รวมรหัสซ้ำ เรียงตามรหัส · ผิดรูปแบบ = null */
    function tidy(a) {
      if (!Array.isArray(a) || !a.length || a.length > 60) return null;
      const m = {};
      for (const i of a) { const s = C().up(i && i.s); if (!s || s.length > 60 || !/^[1-9]\d{0,2}$/.test(String(i.q))) return null; m[s] = (m[s] || 0) + +i.q; }
      return Object.keys(m).sort(rank).map((s) => ({ s, q: m[s] }));
    }

    /** ตัวงานของ load / oload (team_private.scan_load_do) · dry = ลองกับสำเนา ไม่ลง · own = คนในทีม → sum */
    function loadDo(p, who, own, dry) {
      const now = clock(), d = C().dayOf(now), Z = dry ? clone(S) : S;
      if (!dry) {
        Object.keys(p.names || {}).forEach((k) => {
          const s = C().up(k), n = String(p.names[k]).trim().slice(0, 160); if (!s || s.length > 60 || C().src(s)) return;
          if (!S.I[s]) S.I[s] = { sku: s, name: n, rev: S.rev }; else if (n && n !== S.I[s].name && (!S.I[s].name || (own && S.I[s].st !== 'ok'))) { S.I[s].name = n; S.I[s].rev = S.rev; }
        });
      }
      const sum = { add: [], can: [], post: [], back: [], chg: [], late: [], pull: [], hand: [], told: [], re: [], slow: [], bad: [], same: 0, gone: [] }, all = new Set(), cars = new Set(), ids = new Set(p.labels.map((x) => C().up(x.id))), sent = (S.X || []).find((b) => b.id === p.id), inAt = sent ? Date.parse(sent.at) : now;
      p.labels.forEach((x) => {
        const id = C().up(x.id), items = tidy(x.items), car = String(x.car || '').trim(), code = C().up(x.code), so = C().up(x.so).slice(0, 60), cut = (k, n) => String(x[k] || '').slice(0, n);
        let st = x.st || 'wait';
        if (!id || id.length > 60 || !code || code.length > 60 || !items || !['wait', 'cancel', 'post'].includes(st) || !car || car.length > 40 || all.has(id)) { sum.bad.push(id); return; }
        const day = DAY.test(x.day || '') ? x.day : d; let to = st === 'post' && DAY.test(x.to || '') ? x.to : null;
        all.add(id); cars.add(car);
        if (!dry) items.forEach((i) => { const s = C().plain(i.s); if (!S.I[s]) S.I[s] = { sku: s, name: '', rev: S.rev }; });
        const o = Z.L[id]; let note = o && x.note === null ? o.note : cut('note', 200);
        if (x.z !== undefined) note = [String(x.z || '').replace(/[/\s]+/g, ' ').slice(0, 12), note.replace(/^ใส่กล่อง [^/]+( \/ )?/, '')].map((v, i) => (v && !i ? 'ใส่กล่อง ' + v : v)).filter(Boolean).join(' / ').slice(0, 200);
        if (!o) {
          const w = st === 'wait' ? told([id, code, so], Z.L) : null;                // แจ้งยกเลิก / เลื่อนไว้ก่อนไฟล์เข้า
          const re = st === 'wait' && !w ? twice(Z.L, so, code, items, ids, car) : null, late = slow(car, day, inAt);
          sum[w ? 'told' : re ? 're' : st === 'cancel' ? 'can' : st === 'post' ? 'post' : 'add'].push(id); if (w) { st = w.act; to = w.to; } else if (re) st = 'cancel'; if (late && st === 'wait') sum.slow.push(id);
          if (w && !dry) { w.ids.push(id); w.rev = S.rev; push({ id: C().uid(), l: id, k: 'set-' + st, s: null, n: null, x: to ? { src: 'tell', to } : { src: 'tell' }, st: '', sn: (w.own ? w.who : 'โลจิส ' + w.who).slice(0, 30), by: w.who, t: w.at, no: null }); }
          if (re && !dry) push({ id: C().uid(), l: id, k: 'again', s: null, n: null, x: { src: 'file', l: re.l }, st: '', sn: '', by: who, t: iso(now), no: null });
          Z.L[id] = Object.assign(C().mk({ id, code, so, car, lab: cut('lab', 40), truck: cut('truck', 60), day, items, multi: !!x.multi, st, to_day: to, src: w || re ? 'hand' : st === 'wait' ? '' : 'file', note, con: conOf(x.con), in_at: iso(inAt), late_min: late, re }), { who: '', chg_no: null, rev: Z.rev, up_at: iso(now) });
          return;
        }
        const was = JSON.stringify([o.items, o.got, o.st, o.to_day, o.src, o.pull, o.chg, o.chg_no, o.day, o.note, o.lab, o.truck, o.con, o.re]), sig = C().sig, clear = () => { o.got = {}; o.boxes = o.multi ? [{}] : null; };
        let k = null, late = false;
        if (st !== 'wait') {
          if (o.st !== st) {
            k = 'set-' + st; sum[st === 'cancel' ? 'can' : 'post'].push(id);
            if (o.st === 'done' || C().have(o) > 0) { sum.pull.push(id); o.pull = true; }
            o.st = st; if (!o.pull || !o.at) o.why = ''; o.open = null; o.open_by = '';
          }
          o.src = 'file'; o.to_day = to; o.re = null;
        } else if (C().dead(o)) {
          if (o.re) sum.re.push(id); else if (o.src === 'hand') sum.hand.push(id);
          else {
            sum.back.push(id); k = 'restore'; o.src = ''; o.to_day = null;
            if (o.pull && o.at) o.st = 'done'; else { o.st = 'wait'; clear(); o.why = ''; o.at = null; o.sn = ''; o.who = ''; o.carton = ''; }
            o.pull = false;
          }
        }
        if (C().dead(o)) { if (!o.at && sig(items) !== sig(o.items)) { o.items = items; clear(); } }
        else if (sig(items) === sig(o.items)) { o.chg = null; o.chg_no = null; }
        else if (o.st === 'done') { if (sig(items) !== sig(o.chg_no) && sig(items) !== sig(o.chg)) { late = true; sum.late.push(id); o.chg = items; } }
        else { sum.chg.push(id); o.items = items; clear(); o.chg = null; o.chg_no = null; k = k || 'items'; if (p.edit && o.st === 'hold') { o.st = 'wait'; o.why = ''; } }
        o.day = day; o.note = note; o.lab = cut('lab', 40); o.truck = cut('truck', 60); o.con = conOf(x.con) || o.con || '';
        if (!k && !late && !sum.hand.includes(id) && !sum.re.includes(id)) sum.same++;
        if (dry) return;
        if (was !== JSON.stringify([o.items, o.got, o.st, o.to_day, o.src, o.pull, o.chg, o.chg_no, o.day, o.note, o.lab, o.truck, o.con, o.re])) { o.rev = S.rev; o.up_at = iso(now); }
        if (k || late) push({ id: C().uid(), l: id, k: k || 'late', s: null, n: null, x: { src: p.edit ? 'edit' : 'file' }, st: '', sn: '', by: who, t: iso(now), no: null });
      });
      const from = C().dayOf(now - 7 * 864e5);
      sum.gone = Object.keys(Z.L).sort(rank).filter((id) => { const l = Z.L[id]; return C().todo(l) && l.day >= from && l.day <= d && cars.has(l.car) && !all.has(id); });
      if (!dry) {
        const codes = new Set(Object.keys(S.L).map((k) => S.L[k].code));
        Object.keys(S.B).forEach((c) => { const b = S.B[c]; if (b.kind === 'label' && !b.skip && codes.has(c)) { b.skip = true; b.rev = S.rev; } });
      }
      return sum;
    }
    /** เพิ่ม / แก้รายชื่อสินค้า (team_private.scan_item_put) */
    /** รูปสินค้า (team_private.scan_pic_put) */
    const mark = async (d) => Array.from(new Uint8Array(await G.crypto.subtle.digest('SHA-256', new TextEncoder().encode(d)))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
    function putPics(list, ids, who) {
      if (!Array.isArray(list) || !list.length || list.length > 40 || list.some((x) => !x || !Array.isArray(x.s) || !x.s.length || x.s.length > 500)) throw fail('ข้อมูลไม่ครบ');
      if (list.some((x) => 'd' in x && !(String(x.d).length >= 100 && String(x.d).length <= 60000 && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(x.d)))) throw fail('รูปนี้ใช้ไม่ได้ ลองรูปอื่น');
      const X = S.PX = S.PX || {}, to = {}, miss = []; let n = 0;
      list.forEach((x, k) => { if ('d' in x && !X[ids[k]]) X[ids[k]] = { d: x.d, by: who, at: iso(clock()) }; });
      list.forEach((x, k) => { const id = 'd' in x ? ids[k] : x.id || null; if (id && !X[id]) throw fail('ไม่พบรูปนี้'); x.s.forEach((s) => { to[C().up(s)] = id; }); });
      Object.keys(to).sort(rank).forEach((s) => { const i = S.I[s]; if (!i) { miss.push(s.slice(0, 60)); return; } if ((i.pic || null) === to[s]) return; if (to[s]) i.pic = to[s]; else delete i.pic; i.rev = S.rev; n++; });
      const used = new Set(Object.keys(S.I).map((s) => S.I[s].pic)); Object.keys(X).forEach((id) => { if (!used.has(id)) delete X[id]; });
      if (Object.keys(X).length > 1000) throw fail('เก็บได้ไม่เกิน 1,000 รูป');
      return { n, miss };
    }
    function putItems(list, who, hand) {
      const B = (x) => (Array.isArray(x.b) ? x.b.map(C().up).filter((c) => c && c.length <= 60) : []);
      if (!Array.isArray(list) || !list.length || list.length > 1000) throw fail('ข้อมูลไม่ครบ');
      if (list.some((x) => { const s = C().up(x && x.s); return !s || s.length > 60 || s.indexOf('NOSKU-') === 0 || !['', 'big', 'small'].includes(x.k || ''); })) throw fail('รหัสสินค้าไม่ถูกต้อง');
      const last = {}, sum = { add: 0, chg: 0, same: 0, bar: 0, clash: [] }, at = iso(clock()), used = {}, no = new Set(); list.forEach((x) => { last[C().up(x.s)] = x; });
      Object.keys(last).forEach((s) => {
        const x = last[s], n = String(x.n === undefined || x.n === null ? '' : x.n).replace(/\s+/g, ' ').trim().slice(0, 160), i = S.I[s], was = i ? { name: i.name, kind: i.kind || '', hand: !!i.hand } : null;
        const to = { name: n || (i ? i.name : ''), kind: x.k === undefined || x.k === null ? (was ? was.kind : '') : x.k, hand: !n || (i && n === i.name) ? !!(was && was.hand) : !!hand }, moved = !was || ['name', 'kind', 'hand'].some((k) => was[k] !== to[k]);
        if (!i || i.st !== 'ok') sum.add++; else if (moved) sum.chg++; else { sum.same++; return; }
        S.I[s] = Object.assign(i || { sku: s }, to, { st: 'ok', by: who, at, rev: S.rev });
      });
      if (Object.keys(S.I).filter((s) => S.I[s].st === 'ok').length > 10000) throw fail('เก็บได้ไม่เกิน 10,000 สินค้า คัดเฉพาะที่ยังขายอยู่');
      Object.keys(last).forEach((s) => { const b = S.B[s]; if (b && b.sku) Object.assign(b, { sku: null, skip: true, by: who, at, rev: S.rev }); });
      list.forEach((x) => B(x).forEach((c) => { const s = C().up(x.s); if (c !== s && !used[c]) used[c] = s; }));
      Object.keys(used).forEach((c) => {
        const s = used[c], b = S.B[c]; if (S.I[c] || Object.keys(S.L).some((k) => S.L[k].code === c) || (b && b.sku && b.sku !== s)) { no.add(c); return; } if (b && b.sku === s) return;
        sum.bar++; S.B[c] = Object.assign({ code: c, kind: 'item', n: 0, label: '', sn: '' }, b, { sku: s, skip: false, by: who, at, rev: S.rev });
      });
      sum.clash = Array.from(no).sort(rank); return sum;
    }
    /** ยอดของแต่ละวันสำหรับผลของแอป (team_private.scan_sum_of) → {วัน: ยอด} */
    function sumOf(a, b) {
      const ms = (d, h) => Date.parse(d + 'T00:00:00Z') + h * 36e5, biz = (t) => C().dayOf(t - 5 * 36e5), today = C().dayOf(clock()), lo = C().dayOf(ms(a, 0) - 7 * 864e5), hi = C().dayOf(ms(b, 0) + 62 * 864e5), G = {}, D = {};
      const day = (d) => (D[d] = D[d] || { scan: 0, pass: 0, hand: 0, left: 0, h: {}, car: {}, bad: [], over: 0, loose: 0 }), on = (d) => d && d >= a && d <= b, pair = (o, k) => (o[k] = o[k] || [0, 0]), byHand = new Set(S.ev.filter((e) => e.k === 'hand' && !e.no).map((e) => e.l));
      Object.keys(S.L).map((k) => S.L[k]).filter((l) => l.day >= lo && l.day <= hi && ['wait', 'hold', 'done'].includes(l.st)).forEach((l) => {
        const k = l.day + '|' + (l.so || l.code), g = G[k] = G[k] || { day: l.day, car: l.car, ok: true, fin: 0, short: false, hand: false };
        if (l.car < g.car) g.car = l.car; if (l.st !== 'done') g.ok = false; g.fin = Math.max(g.fin, Date.parse(l.at) || 0); if (l.items.some((i) => ((l.got || {})[i.s] || 0) < i.q)) g.short = true; if (byHand.has(l.id)) g.hand = true;
      });
      Object.keys(G).map((k) => G[k]).forEach((g) => {
        const f = g.ok && g.fin && biz(g.fin) <= C().dayOf(ms(g.day, 0) + 7 * 864e5) ? biz(g.fin) : null, t = (S.conf.trucks || {})[g.car];
        if (!f) { if (on(g.day) && g.day < today) day(g.day).left++; return; }
        if (on(f)) { const y = day(f); y[g.short ? 'pass' : 'scan']++; if (g.hand && !g.short) y.hand++; pair(y.h, new Date(g.fin + 7 * 36e5).getUTCHours())[g.short ? 1 : 0]++; }
        if (!g.short && on(g.day)) { const c = pair(day(g.day).car, g.car); c[0]++; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t || '')) c[1] = null; else if (g.fin > ms(g.day, -7) + (+t.slice(0, 2) * 60 + +t.slice(3)) * 6e4) c[1]++; }
      });
      S.ev.forEach((e) => {
        const d = C().BAD.includes(e.k) && !e.no && biz(Date.parse(e.t)), l = e.l && S.L[e.l], y = on(d) && day(d); if (!y) return;
        if (e.k === 'over') { y.over++; return; } if (!l) { y.loose++; return; }
        const o = { t: e.t, k: e.k, o: l.so || l.code, s: e.s || undefined, w: (e.x && e.x.want) || undefined, n: 1 }, had = y.bad.find((x) => x.k === o.k && x.o === o.o && x.s === o.s && x.w === o.w); if (had) { had.n++; if (o.t < had.t) had.t = o.t; } else y.bad.push(o);
      });
      Object.keys(D).forEach((d) => D[d].bad.sort((x, y) => rank(x.t, y.t) || rank(x.o, y.o) || rank(x.k, y.k) || rank(x.s || '~', y.s || '~') || rank(x.w || '~', y.w || '~')));
      return clone(D);
    }
    /** เก็บยอดของวันที่ผ่านไป 10 วันแล้ว ก่อนใบถูกลบ (team_private.scan_sum_keep) */
    function sumKeep() {
      const to = C().dayOf(clock() - 10 * 864e5), got = Object.keys(S.SM || {}).sort().pop(), min = Object.keys(S.L).map((k) => S.L[k].day).sort()[0], from = got ? C().nextDay(got) : min && C().dayOf(Date.parse(min + 'T00:00:00Z') - 31 * 864e5); if (!from || from > to) return;
      const D = sumOf(from, to); S.SM = S.SM || {}; Object.keys(D).forEach((d) => { if (!S.SM[d]) S.SM[d] = { d, v: D[d], at: iso(clock()) }; });
    }
    function pruneDay() {
      const now = clock(), d = C().dayOf(now); if (S.prune === d) return; sumKeep(); const cut = now - (S.conf.keep || 90) * 864e5;
      Object.keys(S.L).forEach((k) => { if (Date.parse(S.L[k].up_at) < cut && !S.L[k].pull) { delete S.L[k]; if (S.IL) delete S.IL[k]; S.ev = S.ev.filter((e) => e.l !== k); } });
      S.ev = S.ev.filter((e) => e.l || Date.parse(e.at) >= cut); S.F = S.F.filter((f) => Date.parse(f.at) >= cut);
      Object.keys(S.B).forEach((k) => { if (!S.B[k].sku && Date.parse(S.B[k].at) < now - 30 * 864e5) delete S.B[k]; });
      S.prune = d;
    }

    /** สถานะของเลขเดียวสำหรับคนที่มีลิงก์ (team_private.see_of) */
    function seeOf(code, d) {
      const c = code.replace(/-B\d{1,2}$/, ''), all = Object.keys(S.L).map((i) => S.L[i]), O = S.O || {}, key = (l) => l.car + '|' + (l.so || l.code), G0 = new Map(), put = (k, day) => { if (!(G0.get(k) > day)) G0.set(k, day); };
      all.forEach((l) => { if (l.code === code || l.code === c || l.so === code || l.so === c || l.id === code) put(key(l), l.day); });
      ['KEX', 'Best', 'Business Idea', 'รถบริษัท'].forEach((car) => { const o = O[car + '|' + c]; if (o && (o.hold || (o.d && (o.d.p || []).some((p) => p.u.jst === true)))) put(car + '|' + o.so, o.day); });
      const out = Array.from(G0.keys()).sort((a, b) => rank(G0.get(b), G0.get(a)) || rank(a, b)).slice(0, 5).map((k) => {
        const i = k.indexOf('|'), car = k.slice(0, i), so = k.slice(i + 1), o = O[k] || {}, L = all.filter((l) => key(l) === k), held = (l) => !!l.re && l.st === 'cancel', due = (l) => l.st === 'post' && !!l.to_day && l.to_day <= d, live = (l) => !held(l) && (C().todo(l) || l.st === 'done' || due(l));
        const twin = (l) => { const w = S.L[l.re.l]; return ['wait', 'hold'].includes(l.re.st) && !!w && C().dead(w) && !w.re; }, open = L.filter((l) => live(l) && l.st !== 'done'), last = open.reduce((a, l) => (l.day > a ? l.day : a), ''), stop = !open.length && L.some((l) => held(l) && !twin(l)), use = L.filter((l) => (stop ? held(l) && !twin(l) : live(l) && (!open.length || l.st !== 'done' || l.day >= last || C().dayOf(l.at) >= last)));
        const at = use.reduce((a, l) => (l.st === 'done' && l.at > a ? l.at : a), ''), ok = use.filter((l) => l.st === 'done').length, chg = use.some((l) => l.chg), post = L.filter((l) => l.st === 'post'), trk = Array.from(new Set((use.length ? use : L).map((l) => l.code).filter((x) => x !== so))).sort(rank);
        const t = newest(notes().filter((n) => (n.c === so || trk.includes(n.c)) && ((n.act === 'back' && n.st === 'ask') || (n.act !== 'back' && n.st === 'on')))).sort((a, b) => (b.act === 'back') - (a.act === 'back'))[0] || {}, max = (l) => l.reduce((a, x) => (x > a ? x : a), '');
        const st = !L.length ? (!o.hold ? 'erp' : t.act === 'post' ? 'post' : t.act === 'cancel' ? 'off' : 'data') : stop ? 'stuck' : !use.length ? (post.length ? 'post' : 'off') : chg ? 'stuck' : ok === use.length ? 'done' : use.some((l) => l.st === 'hold') ? 'hold' : 'wait', part = st === 'wait' && ok > 0, why = use.filter((l) => l.st === 'hold' && ['ของหมด', 'หาของไม่เจอ', 'ของชำรุด'].includes(l.why)).map((l) => l.why);
        const appt = ['wait', 'done', 'erp'].includes(st) && car === 'รถบริษัท' && o.d && o.d.p && o.d.p[0] ? (/^\d{2}\.\d{2}$/.exec(((o.d.p[0].s || {}).times || [])[0] || '') || [])[0] : undefined;
        return clone({ so, car, k: st === 'hold' ? 'stuck' : st, day: max((use.length ? use : L).map((l) => (use.length && l.st === 'post' && l.to_day > l.day ? l.to_day : l.day))) || o.day, trk: trk.length ? trk : undefined, at: st === 'done' ? at : undefined, to: st === 'post' ? max(post.map((l) => l.to_day || '')) || t.to || undefined : undefined,
          n: part ? use.length : undefined, ok: part ? ok : undefined, busy: (st === 'wait' && use.some((l) => l.open)) || undefined, why: st === 'hold' ? max(why) || undefined : st === 'stuck' ? (stop ? 'dup' : 'chg') : undefined, ask: (['post', 'off'].includes(st) && t.act === 'back') || undefined, appt });
      });
      if (!out.length) { const t = newest(notes().filter((n) => (n.c === code || n.c === c) && n.st === 'on' && n.act !== 'back' && !n.ids.length))[0]; if (t) out.push(clone({ so: t.c, k: t.act === 'post' ? 'post' : 'off', to: t.to || undefined, pre: true })); }
      return out;
    }

    /* ── หน้าออเดอร์ / วางไฟล์ (กติกาเดียวกับ ord_*) ── */
    const CUST = ['send', 'tag', 'truck'], lgs = (n) => String(n || '').indexOf('โลจิส') === 0;
    const bare = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v, function (k, x) { return x === null && !Array.isArray(this) ? undefined : x; })));
    /** คนในทีม หรือบัญชีโลจิสที่มีเมนูใดเมนูหนึ่ง (team_private.ord_me) */
    async function ordMe(menus) {
      let w = null; try { w = await team.me(); } catch (e) { w = null; }
      if (w && w.member && w.member.active) return { own: true, who: (await me()).name };
      const g = w && w.logis; if (!g || !g.active || !g.menus.some((x) => menus.includes(x))) throw fail('หัวหน้ายังไม่ได้เปิดเมนูนี้ให้', '42501');
      return { own: false, who: ('โลจิส ' + g.name.replace(/^โลจิส\s*/, '')).trim().slice(0, 40) };
    }
    function more(v, own, cust) {
      const now = clock(), O = S.O || {}, P = S.PR || {}, by = (n) => (own || lgs(n) ? n : 'คลัง');
      return { ords: Object.keys(O).sort(rank).map((k) => O[k]).filter((o) => o.rev > v && (v || o.d || o.hold || o.ed)).map((o) => { const x = { k: o.k, car: o.car, so: o.so, day: o.day, at: o.at }; if (cust && o.d) x.d = bare(o.d); if (o.hold) x.hold = bare(o.hold); if (o.ed) { x.ed = clone(o.ed); if (!own) x.ed.log.forEach((l) => { if (l.own) l.by = 'คลัง'; }); } return x; }),
        prints: Object.keys(P).sort(rank).map((k) => P[k]).filter((x) => x.rev > v && Date.parse(x.at) > now - 12 * 864e5).map((x) => (own ? { k: x.k, s: x.s, at: x.at, by: x.by } : { k: x.k, s: x.s, at: x.at })),
        pdfs: (S.PD || []).filter((f) => f.rev > v && (v || !f.gone)).sort((a, b) => rank(a.at, b.at) || rank(a.id, b.id)).map((f) => (f.gone ? { id: f.id, gone: true } : { id: f.id, at: f.at, by: by(f.by), name: f.name, pages: clone(f.pages) })),
        hist: S.F.filter((f) => f.rev > v && Date.parse(f.at) > now - 4 * 864e5).sort((a, b) => rank(b.at, a.at) || rank(a.id, b.id)).slice(0, 60).map((f) => { const n = {}; Object.keys(f.n || {}).forEach((k) => { n[k] = Array.isArray(f.n[k]) ? f.n[k].length : clone(f.n[k]); }); return { id: f.id, at: f.at, by: by(f.by), name: f.name, n }; }) };
    }
    /** ใบที่โลจิสเห็น: ไม่มีชื่อคน เครื่องที่ยิง ของที่ยิงไปแล้ว · หมายเหตุเหลือแค่ขนาดกล่อง */
    const slip = (l) => clone({ id: l.id, code: l.code, so: l.so, car: l.car, lab: l.lab || undefined, truck: l.truck || undefined, day: l.day, items: l.items, multi: l.multi || undefined, st: l.st, at: ((l.st === 'done' || l.pull) && l.at) || undefined, to_day: l.to_day || undefined,
      why: l.st === 'hold' && ['ของหมด', 'หาของไม่เจอ', 'ของชำรุด'].includes(l.why) ? l.why : undefined, pull: l.pull || undefined, chg: l.chg || undefined, note: ((/ใส่กล่อง [^/]{1,12}/.exec(l.note || '') || [''])[0]).trim() || undefined, con: l.con || undefined, in_at: l.in_at, late_min: l.late_min || undefined, re: bare(l.re) || undefined });
    async function odelta(rev) {
      const w = await team.me().catch(() => ({})), g = w.logis;
      if (w.member && w.member.active) { const r = Object.assign(delta(rev), { res: [] }); return Object.assign(r, more(r.full ? 0 : rev, true, true), clipMore(r.full ? 0 : rev, true)); }
      if (!g || !g.active || !g.menus.length) throw fail('หัวหน้ายังไม่ได้เปิดเมนูนี้ให้', '42501');
      const r = delta(rev), o = { rev: r.rev, full: r.full, now: r.now, res: [], conf: {}, acks: r.acks };
      ['trucks', 'cuts', 'cartons', 'guard'].forEach((k) => { if (r.conf[k] !== undefined) o.conf[k] = r.conf[k]; });
      const pk = g.menus.includes('pick'); if (pk && r.strat) o.strat = r.strat; if (pk) o.picks = r.picks.map((k) => { const x = clone(k); delete x.sn; if (!lgs(x.by)) x.by = 'คลัง'; return x; });
      o.labels = r.labels.map((l) => Object.assign(slip(S.L[l.id]), pk && l.pk ? { pk: l.pk } : {})); o.items = r.items.map((x) => Object.assign({ s: x.s, n: x.n }, x.t ? { t: x.t } : {}, pk && x.k ? { k: x.k } : {})); o.inbox = r.inbox.map((b) => ({ id: b.id, at: b.at, who: b.who, name: b.name, n: b.n }));
      o.notes = r.notes.map((n) => { const x = clone(n); delete x.by; if (x.own) x.who = 'คลัง'; return x; });
      return Object.assign(o, more(r.full ? 0 : rev, false, g.menus.some((x) => CUST.includes(x))), g.menus.includes('clip') ? clipMore(r.full ? 0 : rev, false) : {});
    }
    const pdfKey = (id) => KEY + ':pdf:' + id;
    function pdfSave(id, b) { try { if (store) { store.setItem(pdfKey(id), b); return; } } catch (e) { /* ที่เก็บเต็ม จำในแรมแทน */ } pdfs.set(id, b); }
    const pdfLoad = (id) => pdfs.get(id) || (store && store.getItem(pdfKey(id))) || '', pdfDel = (id) => { pdfs.delete(id); if (store && store.removeItem) store.removeItem(pdfKey(id)); };
    /** รวมที่แก้มือเข้ากับของเดิม (team_private.ord_ed) · ผิดรูป = null */
    function edOf(p, was, m) {
      if (!isObj(p)) return null; const f = p.f || {}, x = p.x || [], t = String(p.t || '').trim().slice(0, 240); let l = was ? clone(was.log) : [];
      if (!isObj(f) || !Array.isArray(x) || x.length > 60 || x.some((v) => typeof v !== 'string' || !v || v.length > 60) || Object.keys(f).some((k) => !['i', 't', 'h', 'cust', 'phones', 'addr', 'cod', 'notes', 'times'].includes(k) || typeof f[k] !== 'string' || f[k].length > 40)) return null;
      if (t) l.push({ at: iso(clock()), by: m.who, own: m.own, t }); if (l.length > 15) l = l.slice(1); return { f: clone(f), x: clone(x), log: l };
    }
    /** ข้อมูลลูกค้าอยู่ไม่เกิน 7 วันหลังวันส่ง (team_private.ord_prune) */
    function ordPrune() {
      const now = clock(), old = (x, n) => Date.parse(x.at) < now - n * 864e5, last = C().dayOf(now - 7 * 864e5); S.O = S.O || {}; S.PR = S.PR || {};
      Object.keys(S.O).forEach((k) => {
        const o = S.O[k], to = Object.keys(S.L).map((i) => S.L[i]).filter((l) => l.st === 'post' && l.to_day && l.car === o.car && (l.so === o.so || l.code === o.so)).reduce((a, l) => (l.to_day > a ? l.to_day : a), o.day);
        if (old(o, 30) || to < last) o.d = null; if (!o.d && (!o.hold || old(o, 30)) && old(o, 1) && (!o.ed || o.day < C().dayOf(now - 30 * 864e5))) delete S.O[k];
      });
      S.PD = (S.PD || []).filter((f) => { if (old(f, 7)) { pdfDel(f.id); return false; } return true; }); Object.keys(S.PR).forEach((k) => { if (old(S.PR[k], 30)) delete S.PR[k]; }); asks().forEach((a) => { if (Date.parse(a.exp) < now - 60 * 864e5) delete S.AS[a.k]; }); S.IV = (S.IV || []).filter((f) => !old(f, 60));
    }
    /* ── ไฟล์ส่ง Inventory (กติกาเดียวกับ team_private.inv_list) ── */
    const work = (t) => C().dayOf(t - 5 * 36e5), late = (a, b) => (a > b ? a : b), shift = (d, n) => C().dayOf(Date.parse(d + 'T12:00:00+07:00') + n * 864e5);
    function invList() {
      S.IV = S.IV || []; S.IL = S.IL || {}; const now = clock(), t = work(now), today = C().dayOf(now), from = S.IV.reduce((a, f) => (f.day < a ? f.day : a), S.IV.length ? '9999' : t), no = (l) => l.so || l.code, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), open = {}, hit = new Set();
      const L = Object.keys(S.L).sort(rank).map((k) => S.L[k]); L.forEach((l) => { if (C().todo(l) || (l.st === 'post' && l.to_day && l.to_day <= today)) { const k = l.car + '|' + no(l); open[k] = open[k] && open[k] > l.day ? open[k] : l.day; } });
      const out = L.map((l) => {
        const h = S.IL[l.id]; if (h ? h.day <= shift(t, -45) : l.st !== 'done') return null; const d = l.at ? late(l.day, work(Date.parse(l.at))) : l.day, it = (l.st === 'cancel' || l.st === 'post') && !l.pull ? [] : l.st === 'done' && !l.chg ? l.items : h ? h.items : l.items;
        const fresh = !h || (l.st === 'done' && (!h.items.length || (l.day > h.day && work(Date.parse(l.at)) > h.day && !S.ev.some((e) => e.l === l.id && (e.k === 'set-cancel' || e.k === 'set-post') && !e.no && e.at > h.at)))), x = { id: l.id, car: l.car, so: no(l), d: fresh ? d : h.day, it: clone(fresh ? l.items : it), was: fresh ? [] : clone(h.items) }, k = x.car + '|' + x.so;
        x.k = !fresh ? (same(it, h.items) ? 'same' : 'fix') : d < from || (l.why === C().PASS[0] && d < t) ? 'old' : l.why === C().PASS[0] ? 'test' : l.chg ? 'chg' : d > t ? 'next' : open[k] && d >= open[k] ? 'part' : 'new'; x.g = k + '|' + (h ? h.day : ''); if (x.k === 'fix') hit.add(x.g); return x;
      }).filter(Boolean); return out.filter((x) => x.k !== 'old' && (x.k !== 'same' || hit.has(x.g)));
    }
    /** รวมตามวัน ขนส่ง ออเดอร์ รหัส เรียงแบบเดียวกับฐาน */
    function invSum(L, fix) {
      const M = {}; L.forEach((x) => { const put = (l, f) => l.forEach((i) => { const k = [x.d, x.car, x.so, i.s].join('|'), r = M[k] || (M[k] = Object.assign({ d: x.d, c: x.car, o: x.so, s: C().plain(i.s), n: (S.I[C().plain(i.s)] || {}).name || '', q: 0 }, C().src(i.s) ? { a: C().srcn(i.s) } : {}, fix ? { w: 0 } : {})); r[f] += i.q; }); if (fix) put(x.was, 'w'); put(x.it, 'q'); });
      return Object.keys(M).map((k) => M[k]).filter((r) => !fix || r.w !== r.q).sort((a, b) => rank(a.d, b.d) || rank(a.c, b.c) || rank(a.o, b.o) || rank(a.s, b.s) || rank(a.a || '', b.a || ''));
    }

    const api = {
      mode: 'demo',
      sync: async function (rev, ev) {
        ev = ev || [];
        if (ev.length > 300) throw fail('ส่งได้ครั้งละไม่เกิน 300 รายการ');
        if (!ev.length) { await member(); read(); return Object.assign(delta(rev), { res: [] }); }
        await member(); const m = await me(); read(); S.rev++;
        const res = ev.map((e) => {
          e = e || {}; const had = S.ev.find((x) => x.id === e.id); let no;
          if (had) { no = had.no; if (S.L[e.l]) S.L[e.l].rev = S.rev; } else no = accept(e, m, S.rev);
          return no ? { id: e.id, no } : { id: e.id };
        });
        keep(); fire();
        return Object.assign(delta(rev), { res });
      },
      /* ชื่อก้อนคนละชื่อกับของจริง ไฟล์จากโหมดซ้อมจึงกู้เข้าของจริงไม่ได้ */
      exportRows: async function () {
        const m = await member(); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า'); read(); const o = { conf: clone(S.conf) };
        ['L', 'I', 'B', 'ev', 'F', 'T', 'PK', 'O', 'PR', 'IV', 'IL', 'SM'].forEach((k) => { if (S[k]) o[k] = clone(S[k]); }); Object.keys(o.O || {}).forEach((k) => { o.O[k].d = null; });
        return [{ k: 'scan/demo', v: [o], rev: 0, at: iso(clock()), by: '' }];
      },
      restore: async function (rows, dry) {
        const m = await member(); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า'); const f = (rows || []).find((r) => r && r.k === 'scan/demo'), o = f && f.v && f.v[0]; if (!o) throw fail('ไฟล์นี้เป็นของจริง โหมดซ้อมกู้ไม่ได้');
        read(); const was = clone(S), n = { item: 0, label: 0, ev: 0, ord: 0, more: 0 }, as = { I: 'item', L: 'label', ev: 'ev', O: 'ord' }, id = (x) => x.id || x.b + '|' + x.c; S.rev++;
        ['I', 'B', 'L', 'ev', 'O', 'T', 'PK', 'PR', 'F', 'IV', 'IL', 'SM'].forEach((k) => {
          const a = o[k], add = (x) => { n[as[k] || 'more']++; x = clone(x); if (k !== 'ev' && k !== 'IV' && k !== 'IL' && k !== 'SM') x.rev = S.rev; return x; }; if (!a) return;
          if (Array.isArray(a)) { S[k] = S[k] || []; const on = new Set(S[k].map(id)); a.forEach((x) => { if (!on.has(id(x))) S[k].push(add(x)); }); } else { S[k] = S[k] || {}; Object.keys(a).forEach((x) => { if (!S[k][x]) S[k][x] = add(a[x]); }); }
        });
        S.conf = Object.assign({}, clone(o.conf), S.conf); if (S.conf.strat) S.conf.strat.rev = S.rev; if (dry) { S = was; return n; } keep(); fire(); return n;
      },
      load: async function (p, rev) {
        const m = await me();
        if (!Array.isArray(p.labels) || !p.labels.length || p.labels.length > 3000) throw fail('ไฟล์ต้องมี 1–3000 ใบ');
        read(); if (p.dry) return { sum: loadDo(p, m.name, true, true) }; if (!UUID.test(p.id || '')) throw fail('ข้อมูลไม่ครบ');
        S.rev++; const had = S.F.find((f) => f.id === p.id); if (had) { keep(); return Object.assign(delta(rev), { sum: clone(had.n) }); }
        const sum = loadDo(p, m.name, true, false); S.F.push({ id: p.id, at: iso(clock()), by: m.name, name: String(p.name || '').slice(0, 120), n: sum, rev: S.rev });
        pruneDay(); keep(); fire(); return Object.assign(delta(rev), { sum: clone(sum) });
      },
      osync: async function (rev, ev) {
        const w = await team.me().catch(() => ({})); ev = ev || [];
        if (!ev.length) { read(); return odelta(rev); }
        if (!w.member || !w.member.active) throw fail('หัวหน้ายังไม่ได้เปิดเมนูนี้ให้', '42501');
        const r = await api.sync(rev, ev); return Object.assign(r, more(r.full ? 0 : rev, true, true), clipMore(r.full ? 0 : rev, true));
      },
      oload: async function (p, rev) {
        const m = await ordMe(p.edit ? CUST : ['send']), bad = () => fail('ข้อมูลไม่ครบ'), now = clock(), obj = (v) => v === null || v === undefined || isObj(v); if (!Array.isArray(p.labels) || !Array.isArray(p.ords)) throw bad();
        const nl = p.labels.length; if (nl > 3000 || p.ords.length > 3000 || nl + p.ords.length === 0) throw fail('ไฟล์ต้องมี 1–3000 ใบ');
        read(); if (p.dry) return { sum: nl ? loadDo(p, m.who, m.own, true) : {} }; if (!UUID.test(p.id || '') || (p.n && (!isObj(p.n) || JSON.stringify(p.n).length > 2000))) throw bad();
        const was = clone(S); S.rev++; const had = S.F.find((f) => f.id === p.id); if (had) { keep(); return Object.assign(await odelta(rev), { sum: clone(had.n) }); }
        const r0 = rev || 0, ok = (car, so) => String(car || '').trim() + '|' + C().up(so), hot = (k) => { const o = (S.O || {})[k]; return !!o && o.rev > r0; };
        if (p.ords.some((x) => { if (x.ed === undefined) return false; const k = ok(x.car, x.so), so = C().up(x.so), car = String(x.car || '').trim(); return hot(k) || (!!p.edit && Object.keys(S.L).some((i) => { const l = S.L[i]; return l.car === car && (l.so === so || l.code === so) && l.rev > r0; })); })
          || (!p.edit && p.labels.some((l) => { const k = ok(l.car, C().up(l.so) || l.code); return hot(k) && !!S.O[k].ed; }))) { S = was; throw fail('มีคนเพิ่งเปลี่ยนออเดอร์เดียวกัน ดูอีกครั้งแล้วกดใหม่', 'P0409'); }
        if (Array.isArray(p.add) && p.add.length) { let r = ''; try { r = (await team.me()).member.role; } catch (e) { r = ''; } if (r !== 'head' && r !== 'lead') { S = was; throw fail('เฉพาะหัวหน้าและหัวหน้ากะเพิ่มสินค้าได้', '42501'); } try { putItems(p.add, m.who, false); } catch (e) { S = was; throw e; } }
        let sum = nl ? loadDo(p, m.who, m.own, false) : {}; S.O = S.O || {};
        p.labels.forEach((l) => { const car = String(l.car || '').trim(), so = C().up(l.so) || C().up(l.code), o = S.O[car + '|' + so]; if (o && o.hold && Object.keys(S.L).some((k) => S.L[k].car === car && (S.L[k].so === so || S.L[k].code === so))) { o.hold = null; o.rev = S.rev; } });
        p.ords.forEach((x) => {
          const car = String(x.car || '').trim(), so = C().up(x.so), k = car + '|' + so; if (!car || car.length > 40 || !so || so.length > 60 || !obj(x.d) || !obj(x.hold) || JSON.stringify(x.d || {}).length > 12000 || JSON.stringify(x.hold || {}).length > 30000) { S = was; throw bad(); }
          const o = S.O[k] || (S.O[k] = { k, car, so, d: null, hold: null, at: iso(now) }); o.day = DAY.test(x.day || '') ? x.day : C().dayOf(now); if (x.d !== undefined) o.d = clone(x.d); if (x.hold !== undefined) o.hold = clone(x.hold); if (x.ed !== undefined) { const e = edOf(x.ed, o.ed, m); if (!e) { S = was; throw bad(); } o.ed = e; } if (!p.edit) o.at = iso(now); o.by = m.who; o.rev = S.rev;
        });
        if (!p.edit) {
          const b = (S.X || []).find((x) => x.id === p.id); sum = Object.assign(sum, { hold: p.ords.filter((x) => isObj(x.hold)).length, in: b ? b.at : iso(now) }, clone(p.n));
          S.F.push({ id: p.id, at: iso(now), by: m.who, name: String(p.name || '').slice(0, 120), n: sum, rev: S.rev }); pruneDay(); ordPrune();
        }
        keep(); fire(); return Object.assign(await odelta(rev), { sum: clone(sum) });
      },
      omark: async function (list, rev) {
        const m = await ordMe(['tag', 'truck']); if (!Array.isArray(list) || !list.length || list.length > 1000 || list.some((x) => !x || !/^(lab|slip|job|sign|line|diff):.{1,110}$/.test(x.k || '') || String(x.s || '').length > 40)) throw fail('ข้อมูลไม่ครบ');
        read(); S.rev++; S.PR = S.PR || {}; list.forEach((x) => { S.PR[x.k] = { k: x.k, s: String(x.s || ''), at: iso(clock()), by: m.who, rev: S.rev }; }); keep(); fire(); return odelta(rev);
      },
      inv: async function (p) {
        p = p || {}; const m = await me(p.op === 'skip'), day = work(clock()), file = (f) => clone(f); if (!['see', 'make', 'get', 'skip'].includes(p.op) || ((p.op === 'make' || p.op === 'get') && !UUID.test(p.id || ''))) throw fail('ข้อมูลไม่ครบ'); read(); S.IV = S.IV || [];
        const told = (l) => l.forEach((x) => { S.IL[x.id] = { day: x.d, items: x.it, at: iso(clock()) }; }); if (p.op === 'skip') { told(invList().filter((x) => x.k === 'new' && x.d < day)); keep(); }
        const had = S.IV.find((f) => f.id === p.id); if (p.op === 'get' && !had) throw fail('ไฟล์นี้ถูกลบไปแล้ว'); if (had && (p.op === 'get' || p.op === 'make')) return file(had);
        const L = invList(), of = (k) => L.filter((x) => k.includes(x.k)), many = (l) => new Set(l.map((x) => (x.car || x.c) + '|' + (x.so || x.o))).size, list = invSum(of(['new'])), fix = invSum(of(['fix', 'same']), true), no = S.IV.reduce((n, f) => (f.day === day && f.no > n ? f.no : n), 0) + 1;
        if (p.op !== 'make') { const n = {}; ['new', 'next', 'chg', 'test', 'part'].forEach((k) => { n[k] = many(of([k])); }); return { day, no, list, fix, n, files: S.IV.slice().sort((a, b) => rank(b.day, a.day) || b.no - a.no).slice(0, 20).map((f) => ({ id: f.id, day: f.day, no: f.no, at: f.at, by: f.by, n: f.n, q: f.q, f: f.fix.length })) }; }
        if (!list.length && !fix.length) throw fail('ยังไม่มีของใหม่ให้ส่ง'); const f = { id: p.id, day, no, at: iso(clock()), by: m.name, n: many(list), q: list.reduce((n, r) => n + r.q, 0), list, fix }; told(of(['new', 'fix'])); S.IV.push(f); keep(); fire(); return file(f);
      },
      clipAsk: async function (p, rev) {
        p = p || {}; const k = String(p.k || ''), now = clock(); if (!['ask', 'drop'].includes(p.op) || !/^[^|]{1,40}\|.{1,60}$/.test(k)) throw fail('ข้อมูลไม่ครบ');
        const m = p.op === 'drop' ? await me() : await ordMe(['clip']); read(); asks(); const a = S.AS[k], live = alive(a);
        if (p.op === 'drop') { if (live) { S.rev++; Object.assign(a, { off: true, clips: [], rev: S.rev }); keep(); fire(); } return odelta(rev); }
        const car = k.split('|')[0], so = k.slice(car.length + 1);
        const all = S.ev.filter((e) => { const l = e.k === 'clip' && S.L[e.l], x = e.x || {}; return !!l && l.car === car && (l.so === so || (!l.so && l.code === so)) && DAY.test(x.d || '') && CLIPF.test(x.f || '') && typeof x.s === 'number' && typeof x.b === 'number'; })
          .map((e, i) => ({ e, i })).sort((x, y) => rank(x.e.t, y.e.t) || x.i - y.i).slice(-12).map((o) => ({ l: o.e.l, lab: S.L[o.e.l].lab || '', st: o.e.st, sn: o.e.sn, d: o.e.x.d, f: o.e.x.f, s: Math.max(0, Math.min(o.e.x.s, 7200)), t: o.e.x.b }));
        if (!all.length) throw fail('ออเดอร์นี้ไม่มีคลิป ไม่ได้แพ็กที่โต๊ะที่มีกล้อง');
        const n = live ? a.clips.reduce((x, c) => Math.max(x, c.i), 0) : 0, l = all.map((x, i) => (live && a.clips.find((c) => c.f === x.f && c.u !== 'miss')) || Object.assign(x, { i: n + i + 1, u: 'ask' }));
        if (live && l.length === a.clips.length && l.every((c, i) => c === a.clips[i])) return odelta(rev);
        if (clipSize(l) > 4e8) throw fail('คลิปของออเดอร์นี้ยาวเกินไป ให้ก๊อปจากคอมโต๊ะแทน');
        const rest = asks().filter((x) => alive(x) && x.k !== k); if (rest.length >= 200 || rest.reduce((x, y) => x + clipSize(y.clips), 0) + clipSize(l) > 7e8) throw fail('ที่เก็บคลิปบนเว็บเต็ม เอาคลิปที่ไม่ใช้แล้วออกก่อน');
        S.rev++; if (live) Object.assign(a, { clips: l, rev: S.rev }); else S.AS[k] = { k, id: C().uid(), tok: (C().uid() + C().uid()).replace(/-/g, ''), clips: l, at: iso(now), by: m.who, exp: iso(now + 14 * 864e5), off: false, used_n: 0, used_at: null, rev: S.rev };
        keep(); fire(); return odelta(rev);
      },
      clipUp: async function (p, rev) {
        await me(); p = p || {}; if (!['up', 'miss'].includes(p.op) || !UUID.test(p.id || '') || !/^\d{1,4}$/.test(String(p.i))) throw fail('ข้อมูลไม่ครบ');
        read(); const a = asks().find((x) => x.id === p.id), c = alive(a) && a.clips.find((x) => x.i === +p.i); if (!c) throw fail('ไม่ต้องส่งคลิปนี้แล้ว'); if (c.u !== 'ask') return delta(rev);
        const first = p.op === 'up' && !a.clips.some((x) => x.u === 'up');
        if (p.op === 'up') {
          if (!/^[1-9]\d{0,8}$/.test(String(p.z)) || !Array.isArray(p.url) || !p.url.length || p.url.length > 5) throw fail('ข้อมูลไม่ครบ'); const ext = CLIPF.exec(c.f)[1];
          if (p.url.some((u, j) => { const n = a.id + '/' + c.i + (j ? '-' + (j + 1) : '') + '.' + ext; return u !== 'demo:' + n && !new RegExp('^https://[a-z0-9]{20}\\.supabase\\.co/storage/v1/object/sign/clip/' + n.replace('.', '\\.') + '\\?token=[A-Za-z0-9._-]{20,}$').test(String(u)); })) throw fail('ลิงก์คลิปไม่ถูกต้อง');
          Object.assign(c, { u: 'up', z: +p.z, url: clone(p.url) });
        } else Object.assign(c, { u: 'miss', why: p.why === 'big' ? 'big' : 'gone' });
        S.rev++; a.rev = S.rev; if (first) a.exp = iso(clock() + 7 * 864e5); keep(); fire(); return delta(rev);
      },
      clipDue: async function () { await me(); read(); return (S.CF || []).filter((n) => !clipAt(n)).sort(rank).slice(0, 100); },
      clipOpen: async function (token, p) {
        if (!/^[0-9a-f]{64}$/.test(token || '')) throw fail('ลิงก์ไม่ถูกต้อง'); read(); const a = asks().find((x) => x.tok === token);
        if (!a || a.off) throw fail('ลิงก์นี้ใช้ไม่ได้แล้ว'); if (!alive(a)) throw fail('ลิงก์นี้หมดอายุแล้ว');
        if (a.clips.filter((c) => c.u === 'up').length > (/^\d{1,2}$/.test(String((p && p.seen) || '')) ? +p.seen : 0)) { a.used_n++; if (a.used_n === 1) { a.used_at = iso(clock()); S.rev++; a.rev = S.rev; } keep(); if (a.used_n === 1) fire(); }
        const car = a.k.split('|')[0]; return { car, so: a.k.slice(car.length + 1), exp: a.exp, c: a.clips.map((c) => { const x = { i: c.i, s: c.s, t: c.t, u: c.u }; if (c.lab) x.lab = c.lab; if (c.url) x.url = clone(c.url); return x; }) };
      },
      files: {
        put: async (name, blob) => { await me(); read(); if (clipAt(name) !== 'ask') throw fail('ไม่ต้องส่งคลิปนี้แล้ว', '403'); await (await blobs()).set(name, blob); read(); S.CF = (S.CF || []).filter((n) => n !== name).concat(name); keep(); },
        sign: async (name) => 'demo:' + name, get: async (name) => (await blobs()).get(name),
        drop: async (names) => { read(); for (const n of names) if (!clipAt(n)) { await (await blobs()).set(n, null); S.CF = (S.CF || []).filter((x) => x !== n); } keep(); },
      },
      opdf: async function (p, rev) {
        const m = await ordMe(CUST); if (!['put', 'get', 'drop'].includes(p.op) || !UUID.test(p.id || '')) throw fail('ข้อมูลไม่ครบ'); read(); S.PD = S.PD || []; const f = S.PD.find((x) => x.id === p.id);
        if (p.op === 'get') { const b = f && !f.gone ? pdfLoad(p.id) : ''; if (!b) throw fail('ไฟล์ใบปะหน้านี้ถูกลบไปแล้ว วางใหม่อีกครั้ง'); return { id: p.id, name: f.name, b }; }
        if (p.op === 'put' && (!Array.isArray(p.pages) || !p.pages.length || p.pages.length > 1000 || JSON.stringify(p.pages).length > 100000 || !/^JVBERi/.test(p.b || ''))) throw fail('ไฟล์นี้ไม่ใช่ PDF ใบปะหน้า');
        if (String(p.b || '').length > 10600000) throw fail('ไฟล์ PDF ใหญ่เกิน 8 MB แบ่งเป็นสองไฟล์'); S.rev++;
        if (p.op === 'drop') { if (f && !f.gone) { Object.assign(f, { gone: true, pages: [], name: '', rev: S.rev }); pdfDel(p.id); } }
        else if (!f) { S.PD.push({ id: p.id, at: iso(clock()), by: m.who, name: String(p.name || '').slice(0, 120), pages: clone(p.pages), gone: false, rev: S.rev }); pdfSave(p.id, p.b); ordPrune(); }
        keep(); fire(); return odelta(rev);
      },
      /** เช็กแล้ว ไม่ต้องเตือนอีก */
      ok: async function (k, v, rev) {
        const m = await me(true); k = String(k || ''); v = String(v || ''); const con = k.indexOf('con:') === 0;
        if (!/^(con:.{1,56}|cut:.{1,40}:\d{4}-\d\d-\d\d)$/.test(k) || (con && !/^\d{4}$/.test(v))) throw fail('ข้อมูลไม่ครบ');
        read(); S.rev++; S.A = S.A || {}; const old = S.A[k], now = clock(); v = con ? v : '';
        S.A[k] = { v: old && old.v > v ? old.v : v, by: m.name, at: iso(now), rev: S.rev }; Object.keys(S.A).forEach((x) => { if (Date.parse(S.A[x].at) < now - 30 * 864e5) delete S.A[x]; });
        keep(); fire(); return delta(rev);
      },
      pick: async function (p, rev) {
        const now = clock(), d = C().dayOf(now), sorry = () => fail('ข้อมูลไม่ครบ'); if (!['new', 'off', 'kind', 'strat'].includes(p.op)) throw sorry(); let m = { own: true }; if (p.op === 'kind' || p.op === 'strat') await me(true); else m = await ordMe(['pick']); read();
        if (p.op === 'kind') {
          const s = C().up(p.s); if (!['', 'big', 'small'].includes(p.k)) throw sorry(); if (!S.I[s]) throw fail('ไม่พบสินค้านี้');
          S.rev++; S.I[s].kind = p.k; S.I[s].rev = S.rev;
        } else if (p.op === 'strat') {
          const list = (v, n, re) => Array.isArray(v) && v.length <= n && v.every((x) => x !== null && re.test(String(x))), l = p.l, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), pure = (s) => ({ id: s.id, n: String(s.n).trim(), src: s.src, cats: s.cats, z: s.z, add: s.add, cut: s.cut, cars: s.cars, one: s.one, mix: s.mix, max: s.max });
          if (!Array.isArray(l) || l.length > 60 || JSON.stringify(l).length > 120000 || new Set(l.map((s) => s && s.id)).size < l.length || l.some((s) => !isObj(s) || !/^[0-9A-Za-z-]{1,40}$/.test(s.id || '') || !String(s.n || '').trim() || String(s.n).trim().length > 40 || !['', '1', '2'].includes(s.one) || typeof s.mix !== 'boolean' || !/^\d{1,3}$/.test(String(s.max))
            || !list(s.src, 2, /^(QA|RT)$/) || !list(s.cats, 20, /^[a-z]{2,8}$/) || !list(s.z, 20, /^\d{1,2}(\.\d)?$/) || !list(s.add, 500, /^.{1,60}$/) || !list(s.cut, 500, /^.{1,60}$/) || !list(s.cars, 20, /^.{1,40}$/))) throw sorry();
          const old = S.conf.strat ? S.conf.strat.l : null, was = p.was === undefined ? null : p.was; if (!(old && was ? Array.isArray(was) && same(old.map(pure), was.map(pure)) : old === was)) throw Object.assign(fail('มีคนเพิ่งแก้กลยุทธ์ ดูของใหม่แล้วแก้อีกครั้ง'), { code: 'P0409' });
          S.rev++; S.conf.strat = { rev: S.rev, at: iso(now), l: clone(l.map(pure)) };
        } else if (p.op === 'off') {
          const k = picks().find((x) => x.id === p.id && Date.parse(x.at) > now - 3 * 864e5); if (!k) throw fail('ไม่พบใบหยิบนี้'); if (!m.own && !lgs(k.by)) throw fail('ใบนี้คลังเป็นคนออก ให้คลังยกเลิก');
          S.rev++; if (!k.off) { pkAdd(k.labs, k.kind === 'back' ? 1 : -1, S.rev); k.off = true; k.rev = S.rev; }
        } else {
          if (!Array.isArray(p.sheets) || !p.sheets.length || p.sheets.length > 100) throw sorry();
          const was = clone(S), rv = S.rev + 1;                                 // ใบไหนไม่ผ่าน = ไม่ออกเลยสักใบ
          try {
            S.rev = rv;
            p.sheets.forEach((s) => {
              const x = s.x === undefined ? {} : s.x, back = s.kind === 'back', L = isObj(s.labs) ? Object.keys(s.labs) : [];
              if (!UUID.test(s.id || '') || !['mix', 'big', 'small', 'back'].includes(s.kind) || (back && !m.own) || !L.length || !isObj(x) || JSON.stringify(x).length > 3000) throw sorry();
              if (picks().some((k) => k.id === s.id)) return;                     // กดซ้ำเพราะเน็ตหลุด
              if (L.some((id) => !isObj(s.labs[id]) || !Object.keys(s.labs[id]).length || Object.keys(s.labs[id]).some((i) => !/^[1-9]\d{0,2}$/.test(String(s.labs[id][i]))))) throw sorry();
              const bad = L.some((id) => { const l = S.L[id], pk = (l && l.pk) || {}; return !l || (!back && (l.st === 'done' || C().dead(l))) || Object.keys(s.labs[id]).some((i) => { const n = +s.labs[id][i], w = l.items.find((y) => y.s === i); return back ? (pk[i] || 0) < n : (pk[i] || 0) + n > (w ? w.q : 0); }); });
              if (bad) throw fail('ยอดเพิ่งเปลี่ยน หรือมีเครื่องอื่นออกใบไปแล้ว ดูยอดใหม่แล้วกดอีกครั้ง');
              picks().push({ id: s.id, day: d, no: back ? 0 : Math.max(0, ...picks().filter((k) => k.day === d).map((k) => k.no)) + 1, kind: s.kind, x: clone(x), labs: clone(s.labs), off: false, at: iso(now), by: m.who, sn: String(p.sn || '').slice(0, 30), rev: rv });
              pkAdd(s.labs, back ? -1 : 1, rv);
            });
          } catch (e) { S = was; throw e; }
          S.PK = picks().filter((k) => Date.parse(k.at) > now - 30 * 864e5);
        }
        keep(); fire(); return m.own ? delta(rev) : odelta(rev);
      },
      match: async function (code, sku, rev) {
        const m = await me(true), c = C().up(code), k = C().up(sku) || null; read();
        if (!c || c.length > 60) throw fail('ไม่มีบาร์โค้ด');
        if (k && !S.I[k]) throw fail('ไม่พบสินค้านี้');
        if (S.I[c]) throw fail('เลขนี้เป็นรหัสสินค้าอยู่แล้ว');
        if (Object.keys(S.L).some((x) => S.L[x].code === c)) throw fail('เลขนี้เป็นเลขใบปะหน้า');
        S.rev++;
        S.B[c] = Object.assign({ code: c, kind: 'item', n: 0, label: '', sn: '' }, S.B[c], { sku: k, skip: !k, by: m.name, at: iso(clock()), rev: S.rev });
        keep(); fire(); return delta(rev);
      },
      item: async function (p, rev) {
        const m = await me(true); p = p || {}; if (!['put', 'off', 'pic', 'guard'].includes(p.op) || (p.op === 'guard' && typeof p.on !== 'boolean')) throw fail('ข้อมูลไม่ครบ');
        const ids = p.op === 'pic' && Array.isArray(p.l) ? await Promise.all(p.l.map((x) => (x && typeof x.d === 'string' ? mark(x.d) : ''))) : []; read();      // คิดเลขรูปให้เสร็จก่อนเปิดข้อมูล
        if (p.op === 'guard' && p.on && !Object.keys(S.I).some((s) => S.I[s].st === 'ok')) throw fail('ยังไม่มีสินค้าในรายการ');
        const was = clone(S); let sum = {}; S.rev++;
        try {
          if (p.op === 'put') sum = putItems(p.l, m.name, p.hand === true);
          else if (p.op === 'off') { const i = S.I[C().up(p.s)]; if (!i) throw fail('ไม่พบสินค้านี้'); Object.assign(i, { st: 'off', by: m.name, at: iso(clock()), rev: S.rev }); }
          else if (p.op === 'pic') sum = putPics(p.l, ids, m.name);
          else S.conf.guard = p.on;
        } catch (e) { S = was; throw e; }
        keep(); fire(); return Object.assign(delta(rev), { sum });
      },
      peek: async function () { await member(); read(); return { conf: clone(S.conf), rev: S.rev }; },
      conf: async function (p, rev) {
        const m = await member(); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า', '42501');
        if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
        const c = {};
        if (p.trucks !== undefined) { if (Object.keys(p.trucks).length > 20 || Object.keys(p.trucks).some((k) => k.length > 40 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.trucks[k]))) throw fail('เวลารถต้องเป็นแบบ 13:00'); c.trucks = clone(p.trucks); }
        if (p.cuts !== undefined) { if (!p.cuts || typeof p.cuts !== 'object' || Array.isArray(p.cuts) || Object.keys(p.cuts).length > 20 || Object.keys(p.cuts).some((k) => k.length > 40 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.cuts[k]))) throw fail('เวลาตัดรอบต้องเป็นแบบ 13:00'); c.cuts = clone(p.cuts); }
        if (p.cartons !== undefined) { if (!Array.isArray(p.cartons) || p.cartons.length > 12 || p.cartons.some((x) => !/^[A-Z0-9]{1,6}$/.test(x))) throw fail('ขนาดกล่องใช้ตัวอังกฤษหรือเลข ไม่เกิน 12 ขนาด'); c.cartons = clone(p.cartons); }
        if (p.keep !== undefined) { if (!/^\d{2,3}$/.test(String(p.keep)) || +p.keep < 30 || +p.keep > 180) throw fail('เก็บได้ 30–180 วัน'); c.keep = +p.keep; }
        read(); S.rev++; Object.assign(S.conf, c); keep(); fire(); return delta(rev);
      },
      pics: async function (ids) { await member(); read(); const o = {}, X = S.PX || {}; if (Array.isArray(ids)) ids.slice(0, 40).forEach((i) => { if (X[i]) o[i] = X[i].d; }); return o; },
      story: async function (id) {
        await member(); read();
        const strip = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (o[k] !== null && o[k] !== undefined) r[k] = clone(o[k]); }); return r; };
        const l = S.L[id] ? strip(S.L[id]) : null; if (l) delete l.chg_no;
        return { label: l, ev: S.ev.filter((e) => e.l === id).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e.t, b.e.t) || a.i - b.i).map((o) => { const r = strip(o.e); delete r.l; delete r.at; return r; }) };
      },
      find: async function (q) {
        await member(); read(); const s = C().up(q); if (s.length < 4) return [];
        return Object.keys(S.L).map((k) => S.L[k]).filter((l) => l.code.includes(s) || l.so.includes(s)).sort((a, b) => rank(b.up_at, a.up_at) || rank(a.id, b.id)).slice(0, 20).map((l) => Object.assign(row(l), { who: l.who }));
      },
      day: async function (a, b) {
        await member(); read(); const at = (d, h) => Date.parse(d + 'T00:00:00Z') + h * 36e5, span = (at(b, 0) - at(a, 0)) / 864e5;
        if (!DAY.test(a) || !DAY.test(b) || !(span >= 0 && span <= 62)) throw fail('ช่วงวันไม่ถูก');
        const so = {}, days = {}, bad = {}, names = {}, lo = C().dayOf(at(a, 0) - 31 * 864e5), hi = C().dayOf(at(b, 0) + 864e5), max = (x, y) => (x > y ? x : y);
        Object.keys(S.L).map((k) => S.L[k]).filter((l) => l.day >= lo && l.day <= hi && l.st !== 'cancel' && l.st !== 'post').forEach((l) => {
          const k = l.day + '|' + (l.so || l.code), x = so[k] = so[k] || { d: l.day, ok: true, qty: 0 };
          if (l.st === 'done') x.d = max(x.d, C().dayOf(Date.parse(l.at) - 5 * 36e5)); else x.ok = false;
          l.items.forEach((i) => { x.qty += i.q; });
        });
        Object.keys(so).map((k) => so[k]).filter((x) => x.d >= a && x.d <= b).forEach((x) => { const y = days[x.d] = days[x.d] || { d: x.d, so: 0, done: 0, qty: 0 }; y.so++; if (x.ok) y.done++; y.qty += x.qty; });
        S.ev.forEach((e) => {
          const t = Date.parse(e.t); if (!C().BAD.includes(e.k) || e.no || t < at(a, -7) || t >= at(b, 22)) return;
          const o = { t: e.t, k: e.k, l: e.l || undefined, so: (e.l && S.L[e.l] && S.L[e.l].so) || undefined, s: e.s || undefined, w: (e.x && e.x.want) || undefined, n: 1 }, k = [o.k, o.l, o.s, o.w].join('|');
          if (bad[k]) { bad[k].n++; if (o.t < bad[k].t) bad[k].t = o.t; } else bad[k] = o;
        });
        const B = Object.keys(bad).map((k) => bad[k]).sort((x, y) => rank(x.t, y.t) || rank(x.l || '~', y.l || '~') || rank(x.k, y.k) || rank(x.s || '~', y.s || '~')).slice(0, 3000);
        B.forEach((o) => [o.s, o.w].forEach((x) => { const s = x && C().plain(x); if (s && S.I[s]) names[s] = S.I[s].name; }));
        return clone({ days: Object.keys(days).sort().map((d) => days[d]), bad: B, names });
      },
      proof: async function (a, b) {
        const m = await member(); if (!['head', 'lead', 'viewer'].includes(m.role)) throw fail('เฉพาะหัวหน้า', '42501'); read();
        if (!DAY.test(a) || !DAY.test(b) || b < a || Date.parse(b) - Date.parse(a) > 100 * 864e5) throw fail('ช่วงวันไม่ถูก');
        const D = sumOf(a, b), K = S.SM || {}, names = {}; Object.keys(K).forEach((d) => { if (d >= a && d <= b) D[d] = clone(K[d].v); });
        const days = Object.keys(D).sort().map((d) => Object.assign({ d }, D[d])); days.forEach((y) => y.bad.forEach((o) => [o.s, o.w].forEach((x) => { const s = x && C().plain(x); if (s && S.I[s]) names[s] = S.I[s].name; })));
        return { days, trucks: clone(S.conf.trucks || {}), names };
      },
      link: async function (k) {
        const m = await me(true); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า', '42501'); read();
        if (k !== undefined && k !== null) { k = String(k).trim(); if (k && (k.length < 24 || k.length > 200)) throw fail('รหัสลิงก์สั้นไป'); S.K = k ? { k, at: iso(clock()), by: m.name, used: null } : null; keep(); }
        return S.K ? { at: S.K.at, by: S.K.by, used: S.K.used } : {};
      },
      inbox: async function (id, drop) {
        await me(!!drop); read(); const b = (S.X || []).find((x) => x.id === id);
        if (drop) { S.X = (S.X || []).filter((x) => x.id !== id); S.rev++; keep(); fire(); return {}; }
        if (!b) throw fail('ไฟล์นี้ถูกลบไปแล้ว'); return Object.assign(clone(b.p), { id: b.id, at: b.at, who: b.who, name: b.name });
      },
      tellLink: async function (k) {
        const m = await me(true); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า', '42501'); read();
        if (k !== undefined && k !== null) { k = String(k).trim(); if (k && (k.length < 24 || k.length > 200)) throw fail('รหัสลิงก์สั้นไป'); S.KT = k ? { k, at: iso(clock()), by: m.name, used: null } : null; keep(); }
        return S.KT ? { at: S.KT.at, by: S.KT.by, used: S.KT.used } : {};
      },
      /* ── ลิงก์เช็กสถานะให้เซล / แอดมิน (กติกาเดียวกับ scan_see) ── */
      seeLink: async function (k) {
        const w = await ordMe(['stat']); read(); const now = clock(), d = C().dayOf(now);
        if (k !== undefined && k !== null) {
          const m = w.own ? await me() : null; if (!m || m.role !== 'head') throw fail('เฉพาะหัวหน้า', '42501'); k = String(k).trim();
          if (k && (k.length < 24 || k.length > 200)) throw fail('รหัสลิงก์สั้นไป'); S.SE = k ? { tok: k, at: iso(now), by: m.name, used: null, day: '', n: 0, mn: 0, hit: 0 } : null; keep();
        }
        const s = S.SE; return s ? clone({ tok: s.tok, at: s.at, used: s.used || undefined, n: s.day === d ? s.n : 0 }) : {};
      },
      see: async function (k, p) {
        read(); const s = S.SE, now = clock(), d = C().dayOf(now), mn = Math.floor(now / 60000); if (!s) throw fail('ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound'); if (s.tok !== String(k || '').trim()) throw fail('ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound');
        if (!p) return { now: iso(now), res: [] }; const L = codesOf(p.codes); if (!L || L.length > 50) throw fail('วางเลขได้ครั้งละ 1–50 เลข');
        if (s.mn === mn && s.hit + L.length > 1000) throw fail('ตอนนี้มีคนเช็กพร้อมกันเยอะ รอ 1 นาทีแล้วกดใหม่');
        s.hit = (s.mn === mn ? s.hit : 0) + L.length; s.mn = mn; s.n = (s.day === d ? s.n : 0) + (p.auto === true ? 0 : 1); s.day = d; if (p.auto !== true) s.used = iso(now); keep();
        return { now: iso(now), trucks: clone(S.conf.trucks || {}), res: L.map((c) => ({ c, o: seeOf(c, d) })) };
      },
      note: async function (p, rev) {
        const m = await me(true); if (!['take', 'drop', 'undo', 'add'].includes(p.op)) throw fail('ข้อมูลไม่ครบ'); read();
        if (p.op === 'add') {
          const v = tellIn(p, false); if (p.act === 'back') throw fail('ข้อมูลไม่ครบ');
          S.rev++; if (!notes().some((n) => n.b === p.id)) tellDo(p.id, m.name.slice(0, 40), true, p.act, v.to, v.codes, S.rev);
          keep(); fire(); return Object.assign(delta(rev), { res: tellGot(p.id, v.codes) });
        }
        const t = notes().find((n) => n.b === p.b && n.c === p.c); if (!t) throw fail('ไม่พบเรื่องที่แจ้ง');
        if ((p.op === 'undo') !== (t.act !== 'back')) throw fail('ข้อมูลไม่ครบ');
        S.rev++;
        if (t.st !== 'off') {
          const at = S.rev, ids = p.op === 'drop' ? [] : Object.keys(S.L).sort(rank).filter((i) => { const l = S.L[i]; return C().dead(l) && (p.op === 'take' ? l.code === t.c || l.so === t.c || l.id === t.c : t.ids.includes(i)); });
          if (ids.length) { S.rev++; ids.forEach((l) => accept({ id: C().uid(), k: 'restore', l, st: p.st || 'web', sn: p.sn || '' }, m, S.rev)); }
          notes().forEach((n) => { const own = n === t; if (n.st !== 'off' && (own || (p.op === 'take' && n.act !== 'back' && (n.c === t.c || inside(n.ids, ids))))) off(n, own ? { take: 'took', drop: 'no', undo: 'undo' }[p.op] : 'undo', at, m.name); });
        }
        keep(); fire(); return delta(rev);
      },
      /** โลจิสที่มีลิงก์ (ไม่เช็กสมาชิก เช็กรหัส) */
      tell: async function (k, p, acc) {
        const mine = acc ? await door('tell') : null; read(); const now = clock(), o = {};
        if (!acc) { if (!S.KT) throw fail('ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound'); if (S.KT.k !== String(k || '').trim()) throw fail('ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound'); }
        if (p) {
          const v = tellIn(p, !!p.dry); if (p.dry) return { res: tellDo(null, '', false, p.act, v.to, v.codes, 0) };
          const who = String(mine || p.who || '').trim().slice(0, 40); if (!who) throw fail('ใส่ชื่อคนแจ้งก่อน');
          if (!notes().some((n) => n.b === p.id)) {
            if (notes().filter((n) => !n.own && Date.parse(n.at) > now - 864e5).length + v.codes.length > 300) throw fail('วันนี้แจ้งครบ 300 เลขแล้ว โทรหาทีม Outbound');
            S.rev++; tellDo(p.id, who, false, p.act, v.to, v.codes, S.rev); S.T = notes().filter((n) => Date.parse(n.at) > now - 30 * 864e5);
          } else S.rev++;
          o.res = tellGot(p.id, v.codes); if (!acc) S.KT.used = iso(now); keep(); fire();
        }
        o.list = newest(notes().filter((n) => n.fin !== 'new' && Date.parse(n.at) > now - 3 * 864e5)).slice(0, 40).map((n) => { const x = { c: n.c, at: n.at, who: n.own ? 'คลัง' : n.who, act: n.act, s: C().noteNow(n, (i) => S.L[i]) }; if (n.to) x.to = n.to; return x; });
        return clone(o);
      },
      /** คนนอกที่มีลิงก์ (ไม่เช็กสมาชิก เช็กรหัส) */
      send: async function (k, p, acc) {
        const mine = acc ? await door('send') : null; read(); const now = clock(), cut = (v, n) => (v === undefined || v === null ? undefined : String(v).slice(0, n)), date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : undefined); S.X = S.X || [];
        if (!acc) { if (!S.K) throw fail('ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound'); if (S.K.k !== String(k || '').trim()) throw fail('ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound'); }
        if (p && Array.isArray(p.look)) {                                       // เลขงานชุดนี้เคยส่งเลขไหนมาแล้ว
          const runs = {}, seen = {}, add = (c) => { const k = String(c || '').slice(0, -4); if (/\d{4}$/.test(c || '') && look.includes(k)) (runs[k] = runs[k] || new Set()).add(+c.slice(-4)); }, look = p.look.filter(Boolean).slice(0, 20).map((k) => String(k).slice(0, 56));
          Object.keys(S.L).forEach((k) => add(S.L[k].con)); S.X.filter((b) => Date.parse(b.at) > now - 3 * 864e5).forEach((b) => b.p.labels.forEach((x) => add(x.con)));
          look.forEach((k) => { if (S.A && S.A['con:' + k]) seen[k] = S.A['con:' + k].v; }); Object.keys(runs).forEach((k) => { runs[k] = Array.from(runs[k]).sort((a, b) => a - b); }); return { runs, seen };
        }
        if (p) {
          if (!UUID.test(p.id || '')) throw fail('ข้อมูลไม่ครบ'); if (!Array.isArray(p.labels) || !p.labels.length || p.labels.length > 3000) throw fail('ไฟล์ต้องมี 1–3000 ใบ');
          if (!S.X.some((b) => b.id === p.id)) {
            if (S.X.filter((b) => Date.parse(b.at) > now - 864e5).length >= 40) throw fail('วันนี้ส่งครบ 40 ไฟล์แล้ว โทรหาทีม Outbound');
            const L = p.labels.map((x) => { const id = C().up(x.id), car = String(x.car || '').trim(), items = tidy(x.items); if (!id || id.length > 60 || !car || car.length > 40 || !items) throw fail('ยังมีใบที่ข้อมูลไม่ครบ'); return clone({ id, code: C().up(x.code || x.id).slice(0, 60), so: cut(x.so, 60), car, lab: cut(x.lab, 40), truck: cut(x.truck, 60), day: date(x.day), items, st: cut(x.st, 10), to: date(x.to), note: cut(x.note, 200), con: conOf(x.con) || undefined }); });
            const names = {}; Object.keys(p.names || {}).forEach((s) => { if (s.trim()) names[C().up(s).slice(0, 60)] = String(p.names[s] || '').trim().slice(0, 160); });
            S.rev++; S.X.push({ id: p.id, at: iso(now), who: String(mine || p.who || '').trim().slice(0, 40), name: String(p.name || '').slice(0, 120), n: L.length, p: { labels: L, names, warn: (p.warn || []).slice(0, 20).map((w) => String(w).slice(0, 200)) } });
            S.X = S.X.filter((b) => Date.parse(b.at) > now - 14 * 864e5).slice(-100);
          }
          if (!acc) S.K.used = iso(now); keep(); fire();
        }
        const names = {}; Object.keys(S.I).forEach((s) => { if (S.I[s].name) names[s] = S.I[s].name; });
        return { names, sent: S.X.slice(-8).reverse().map((b) => { const f = S.F.find((x) => x.id === b.id); return { id: b.id, at: b.at, who: b.who, name: b.name, n: b.n, took: f ? f.at : null }; }), cuts: clone(S.conf.cuts || {}), now: iso(now) };
      },
      account: () => ({ mode: 'demo', send: (p) => api.send('', p, true), tell: (p) => api.tell('', p, true) }),
      /** หน้างานโลจิส (logis_data) */
      logis: async function (rev, has) {
        const w = await team.me().catch(() => ({})), g = w.logis, on = (m) => !!g && g.active && g.menus.includes(m), own = !!w.member && w.member.active, tag = own || on('tag'), stat = own || on('stat');
        if (!tag && !stat) throw fail('หัวหน้ายังไม่ได้เปิดเมนูนี้ให้', '42501');
        read(); const v = rev > S.rev || !(rev > 0) ? 0 : rev, now = clock(), back = C().dayOf(now - 14 * 864e5), of = (o) => Object.keys(o).sort(rank).map((k) => o[k]).filter((x) => x.rev > v), mine = (car) => stat || car === 'Best';
        const slim = (l, st, to, x) => clone(Object.assign({ id: l.id, code: l.code && l.code !== l.id ? l.code : undefined, so: l.so === null ? undefined : l.so, car: l.car, lab: l.lab || undefined, day: l.day || undefined, st: st || undefined, to_day: st === 'post' && to ? to : undefined, items: tag && l.car === 'Best' ? l.items : undefined }, x));
        return { rev: S.rev, full: v === 0, now: iso(now),
          labels: of(S.L).filter((l) => mine(l.car) && (v || l.pull || Date.parse(l.up_at) > now - 4 * 864e5 || (l.st !== 'done' && l.day >= back)))
            .map((l) => slim(l, l.st === 'wait' ? '' : l.st, l.to_day, { at: l.st === 'done' && l.at ? l.at : undefined, why: l.st === 'hold' && ['ของหมด', 'หาของไม่เจอ', 'ของชำรุด'].includes(l.why) ? l.why : undefined, pull: l.pull || undefined, re: (l.re && l.st === 'cancel') || undefined })),
          items: tag ? of(S.I).map((x) => ({ s: x.sku, n: x.name })) : [],
          inbox: waiting(now).map((b) => { const o = { id: b.id, at: b.at, who: b.who, name: b.name, n: b.n }, p = S.X.find((x) => x.id === b.id).p; if (!(has || []).includes(b.id)) { o.names = tag ? clone(p.names) : {}; o.labels = p.labels.filter((x) => mine(x.car)).map((x) => slim(x, C().dead(x) ? x.st : '', x.to)); } return o; }) };
      },
      onChange: function (fn) {
        subs.push(fn);
        const h = (e) => { if (e.key === KEY) fn('scan_state'); };
        if (G.addEventListener) G.addEventListener('storage', h);
        return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); if (G.removeEventListener) G.removeEventListener('storage', h); };
      },
      reset: function (s) { S = s || empty(); keep(); fire(); },
    };
    return api;
  }

  /* ══ คนนอกที่มีลิงก์ (send.html · tell.html) — ไม่มีบัญชี เรียกฟังก์ชันเดียวตรง ๆ ด้วยรหัสในลิงก์ ══ */
  function outside(token, cfg, demo) {
    if (demo) { const m = mem(null, G.localStorage, { seed: demo }); return { mode: 'demo', send: (p) => m.send(token, p), tell: (p) => m.tell(token, p) }; }
    const call = (fn) => async function (p) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ctrl ? setTimeout(() => ctrl.abort(), 45000) : 0; let r, b = null;
      try {
        r = await G.fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(p ? { p_token: token, p } : { p_token: token }), signal: ctrl ? ctrl.signal : undefined });
        try { b = await r.json(); } catch (e) { b = null; }
      } catch (e) { throw fail(e && e.name === 'AbortError' ? 'เน็ตช้าเกินไป กดส่งอีกครั้งได้ ไม่ซ้ำ' : 'ต่อเน็ตไม่ได้ กดส่งอีกครั้งได้ ไม่ซ้ำ', ''); } finally { clearTimeout(tm); }
      if (!r.ok) throw fail(b && b.code === 'P0001' && b.message ? b.message : /^PGRST20/.test((b && b.code) || '') ? 'หน้านี้ยังไม่เปิดใช้ ติดต่อทีม Outbound' : 'ระบบไม่ตอบ ลองใหม่อีกครั้ง', (b && b.code) || 'P0001');
      return b;
    };
    return { mode: 'live', send: call('scan_send'), tell: call('scan_tell') };
  }

  function open(team, store, opts) {
    return team.mode === 'live' ? supa(team) : mem(team, store !== undefined ? store : G.localStorage, opts);
  }
  G.ScanDB = { open, supa, mem, outside, KEY };
})(typeof window !== 'undefined' ? window : globalThis);
