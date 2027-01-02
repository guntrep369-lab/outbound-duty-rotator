/**
 * @file scan-sync.js — ยิงได้แม้เน็ตหลุด: เก็บคิวในเครื่อง ส่งขึ้นฐานเอง แล้วรวมกับของเครื่องอื่น
 *
 *   ใบที่จอเห็น = แถวล่าสุดจากฐาน + เหตุการณ์ของเครื่องนี้ที่ยังส่งไม่ถึง (เล่นซ้ำด้วย ScanCore.apply)
 *   ส่งซ้ำได้ไม่นับเบิ้ล (รหัสเหตุการณ์สร้างจากเครื่อง) · ฐานตอบทีละตัว ตัวที่ใช้ไม่ได้ไม่ขวางตัวถัดไป
 *   ทั้งก้อนโดนปฏิเสธ = ส่งทีละตัว แล้วแยกเฉพาะตัวที่เสียเก็บไว้ต่างหาก
 *
 * ScanBox.open(ชื่อ) → ที่เก็บในเครื่อง (IndexedDB · ใช้ไม่ได้ = จำในแรม)
 *   get(k) · set(k, v) · drop(k) · add(e) · all() · del([id]) · bad(e) · bads()
 * ScanSync.open({api, box, now, change(ทำไม), refuse([{id, t, s, bad}]), extra(ก้อนจากฐาน) หน้าออเดอร์รับส่วนของตัวเอง, more(ก้อน) มีของใหม่ในส่วนนั้นไหม}) → {db, st(), flush(), pull(), run(f), now(), stop()}
 *   st() = {net: 'on'|'off'|'auth', wait: ค้างส่ง, conf, files, inbox (ไฟล์จาก 3PL ที่ยังไม่รับ), notes (ที่โลจิสแจ้ง ใหม่ก่อน · null = ฐานยังไม่มีส่วนนี้), picks (ใบหยิบของ 3 วันล่าสุด ใหม่ก่อน · null เหมือนกัน), strat ({rev, l} กลยุทธ์หยิบของ · null = ยังไม่เคยตั้ง), acks (เรื่องที่เช็กแล้ว · null เหมือนกัน), bars, rev, bad, msg}
 */
(function (G) {
  'use strict';

  const C = () => G.ScanCore;

  /* ══ ที่เก็บในเครื่อง ══ */
  function memBox() {
    const kv = new Map(), q = new Map(), bad = [];
    return { mode: 'mem', get: async (k) => kv.get(k), set: async (k, v) => { kv.set(k, v); }, drop: async (k) => { kv.delete(k); }, add: async (e) => { q.set(e.id, e); }, all: async () => Array.from(q.values()),
      del: async (ids) => { ids.forEach((i) => q.delete(i)); }, bad: async (e) => { bad.push(e); }, bads: async () => bad.slice() };
  }
  function openBox(name) {
    return new Promise((ok) => {
      let r; try { r = G.indexedDB.open(name, 1); } catch (e) { ok(memBox()); return; }
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('q', { autoIncrement: true }).createIndex('id', 'id'); d.createObjectStore('bad', { autoIncrement: true }); };
      r.onerror = () => ok(memBox()); r.onblocked = () => ok(memBox());
      r.onsuccess = () => {
        const d = r.result, tx = (s, mode, f) => new Promise((yes, no) => { const t = d.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => yes(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('ที่เก็บในเครื่องเต็ม')); });
        d.onversionchange = () => d.close();
        ok({ mode: 'idb', get: (k) => tx('kv', 'readonly', (s) => s.get(k)), set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)), drop: (k) => tx('kv', 'readwrite', (s) => s.delete(k)),
          add: (e) => tx('q', 'readwrite', (s) => s.add(e)), all: () => tx('q', 'readonly', (s) => s.getAll()),
          del: (ids) => tx('q', 'readwrite', (s) => { const i = s.index('id'); ids.forEach((id) => { i.getKey(id).onsuccess = (ev) => { if (ev.target.result !== undefined) s.delete(ev.target.result); }; }); }),
          bad: (e) => tx('bad', 'readwrite', (s) => s.add(e)), bads: () => tx('bad', 'readonly', (s) => s.getAll()) });
      };
    });
  }

  /* ══ ฐานไม่นับ → บอกคนหน้างานเป็นคำสั่งสั้น ๆ ทีละใบ ══ */
  const RANK = { cancel: 5, post: 5, short: 4, done: 3, held: 1, over: 2, role: 2 };
  function why(list) {
    const m = {};
    list.forEach((x) => { const k = x.e.l || ''; if (!m[k] || (RANK[x.no] || 0) > (RANK[m[k].no] || 0) || (x.e.k === 'done' && m[k].no === x.no)) m[k] = x; });
    return Object.keys(m).map((k) => {
      const x = m[k], fin = list.some((y) => (y.e.l || '') === k && (y.e.k === 'done' || y.e.k === 'hold'));
      const by = { cancel: ['ยกเลิกไปแล้ว', fin ? 'ดึงกล่องออกมา' : 'แยกของออก', true], post: ['เลื่อนส่งไปแล้ว', fin ? 'ดึงกล่องออกมา' : 'แยกของออก', true], short: ['ของในใบเปลี่ยน', 'ตรวจใบนี้ใหม่', true],
        done: ['ตรวจจบไปก่อนแล้ว', 'เช็กว่าไม่มีกล่องซ้ำ', true], held: ['เครื่องอื่นเอาไปทำต่อแล้ว', '', false], role: ['ทำได้เฉพาะหัวหน้า', '', false], nolabel: ['ไม่อยู่ในระบบแล้ว', 'แจ้งหัวหน้า', false] }[x.no];
      return by ? { id: k, t: by[0], s: by[1], bad: by[2] } : null;
    }).filter(Boolean);
  }

  const RETRY = [1500, 3000, 6000, 12000, 25000], QUIET = 25000;
  /** รหัสที่ลองใหม่แล้วมีโอกาสผ่าน: เน็ตหลุด · ฐานช้า / เต็ม / กำลังรีสตาร์ท */
  const retry = (c) => !c || none(c) || /^(57|53|40|08|55|58|XX|PGRST00|5\d\d$)/.test(c);
  /** ฐานยังไม่ได้เปิดใช้โมดูลนี้ (ยังไม่มีตาราง / ฟังก์ชัน) — เก็บคิวไว้ ไม่ทิ้ง */
  const none = (c) => /^(PGRST20|42883|42P01)/.test(c);
  const auth = (c, m) => c === '42501' || /^PGRST3/.test(c) || /JWT|token/i.test(m || '');

  async function open(o) {
    const api = o.api, box = o.box, clock = o.now || Date.now, wait = o.timer || ((f, ms) => setTimeout(f, ms));
    const base = new Map(), bars = new Map(), told = new Map();
    let q = [], rev = 0, conf = {}, files = [], inbox = [], tells = false, acks = null, picks = null, strat = null, asks = new Map(), net = 'on', msg = '', busy = null, again = false, fails = 0, solo = false, tm = 0, ptm = 0, stm = 0, skew = 0, badN = 0, dead = false, mapped = [];
    const db = C().create({ on: add });

    /* ── รวมของ ── */
    function draw(ids) {
      let fresh = false;
      ids.forEach((id) => {
        const row = base.get(id); let u = db.id.get(id);
        if (!row) return;
        const v = C().copy(C().mk(row));
        q.forEach((e) => { if (e.l === id) C().apply(v, e); });
        if (!u) { db.L.push(v); fresh = true; } else { if (u.code !== v.code || u.so !== v.so) fresh = true; Object.assign(u, v); }
      });
      if (fresh) C().index(db);
    }
    function merge(d) {
      const ids = new Set();
      if (d.full) {
        const keep = new Set(q.map((e) => e.l)), now = new Set((d.labels || []).map((l) => l.id));
        Array.from(base.keys()).forEach((id) => { if (!now.has(id) && !keep.has(id)) base.delete(id); });
        bars.clear();
        db.L = db.L.filter((u) => base.has(u.id) || now.has(u.id)); C().index(db);
      }
      (d.labels || []).forEach((l) => { base.set(l.id, l); ids.add(l.id); });
      (d.items || []).forEach((i) => C().addProduct(db, i.s, { n: i.n || i.s, k: i.k || '', t: i.t || '', h: !!i.h, pic: i.p || '' }));
      (d.bars || []).forEach((b) => bars.set(b.code, b));
      if (o.extra) o.extra(d);
      if (d.full || (d.bars || []).length) {
        mapped.forEach((c) => { if (!db.P[c]) db.bar.delete(c); }); mapped = [];
        bars.forEach((b) => { if (b.sku) { C().prod(db, b.sku); db.bar.set(b.code, b.sku); mapped.push(b.code); } });
      }
      if (d.conf) { conf = d.conf; db.cartons = {}; (conf.cartons || C().CARTONS).forEach((c) => { db.cartons['BOX-' + c] = c; }); }
      if (d.inbox) inbox = d.inbox;
      if (d.notes) { tells = true; if (d.full) told.clear(); d.notes.forEach((n) => told.set(n.b + n.c, n)); }
      if (d.picks) { if (d.full || !picks) picks = new Map(); d.picks.forEach((k) => picks.set(k.id, k)); }
      if (d.full || d.strat) strat = d.strat || null;
      if (d.full) asks.clear(); (d.asks || []).forEach((a) => { if (a.c.length) asks.set(a.id, a); else asks.delete(a.id); });
      if (d.acks) acks = Object.assign(d.full || !acks ? {} : acks, d.acks);
      if (d.full) files = d.files || []; else if (d.files && d.files.length) files = d.files.concat(files).slice(0, 5);
      if (d.now) { const k = Date.parse(d.now) - clock(); skew = Math.abs(k) > 3000 ? k : 0; }
      rev = d.rev;
      return ids;
    }
    function keepSnap() {
      if (stm) return;
      stm = wait(() => {
        stm = 0; const old = clock() - 5 * 864e5, oldDay = C().dayOf(old);
        base.forEach((l, id) => { if (l.st === 'done' && !l.pull && !l.chg && Date.parse(l.at) < old && !(l.day > oldDay)) base.delete(id); });
        box.set('snap', { rev, full: true, conf, strat, files, notes: tells ? talk() : undefined, acks: acks || undefined, picks: picks ? sheets() : undefined, asks: Array.from(asks.values()), labels: Array.from(base.values()), bars: Array.from(bars.values()), items: Object.keys(db.P).map((s) => ({ s, n: db.P[s].n, k: db.P[s].k || '', t: db.P[s].t || '', h: !!db.P[s].h, p: db.P[s].pic || '' })) }).catch(() => {});
      }, 1200);
    }

    /** ที่โลจิสแจ้ง ใหม่ก่อน · จบแล้วเกิน 3 วันไม่ต้องจำ */
    const talk = () => Array.from(told.values()).filter((n) => n.st === 'ask' || (n.st === 'on' && !n.ids.length) || Date.parse(n.at) > clock() - 3 * 864e5).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.c < b.c ? -1 : 1));

    /** ใบหยิบ 3 วันล่าสุด ใหม่ก่อน */
    const sheets = () => Array.from(picks.values()).filter((k) => Date.parse(k.at) > clock() - 3 * 864e5).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.no - a.no);

    /* ── คิว ── */
    function add(e) { q.push(e); box.add(e).catch(() => { msg = 'ที่เก็บในเครื่องเต็ม อย่าเพิ่งปิดหน้านี้'; }); plan(40); }
    function plan(ms) { if (dead) return; clearTimeout(tm); tm = wait(() => { flush(); }, ms); }
    function setNet(v, m) { const was = net + msg; net = v; msg = m || ''; if (was !== net + msg) o.change('net'); }

    /** ต่อติดแต่เงียบ (ไวไฟไม่มีเน็ต / สัญญาณหายกลางทาง) = ถือว่าเน็ตหลุด แล้วลองใหม่ · ส่งซ้ำได้ ฐานนับเลขเหตุการณ์เดิมครั้งเดียว */
    function slow(p) { let t = 0; return Promise.race([p, new Promise((ok, no) => { t = wait(() => no(new Error('ต่อเน็ตไม่ได้')), QUIET); })]).finally(() => clearTimeout(t)); }

    async function once() {
      const batch = q.slice(0, solo ? 1 : 200); let r;
      try { r = await slow(api.sync(rev, batch.map((e) => { const c = Object.assign({}, e); delete c.no; return c; }))); } catch (e) {
        const code = String(e.code || '');
        if (auth(code, e.message)) { fails = Math.max(fails, 4); setNet('auth', e.message); return false; }
        if (retry(code) || !batch.length) { fails++; setNet('off', none(code) ? 'ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า' : ''); return false; }
        if (batch.length > 1) { solo = true; return true; }                       // มีตัวเสียในก้อน → ส่งทีละตัว
        const x = batch[0]; q.shift(); badN++; await box.bad(Object.assign({ err: e.message }, x)).catch(() => {}); await box.del([x.id]).catch(() => {});
        draw([x.l]); o.change('data'); return true;
      }
      fails = 0;
      const by = new Map(batch.map((e) => [e.id, e])), no = [];
      (r.res || []).forEach((x) => { const e = by.get(x.id); if (!e) return; if (x.no) no.push({ e, no: x.no, err: x.err }); });
      const sent = new Set(batch.map((e) => e.id)); q = q.filter((e) => !sent.has(e.id));
      if (sent.size) await box.del(Array.from(sent)).catch(() => {});
      no.filter((x) => x.no === 'bad').forEach((x) => { badN++; box.bad(Object.assign({ err: x.err || 'bad' }, x.e)).catch(() => {}); });
      const ids = merge(r); batch.forEach((e) => { if (e.l) ids.add(e.l); });
      draw(ids); keepSnap(); if (!q.length) solo = false;
      setNet('on');
      if (ids.size || (r.bars || []).length || (r.items || []).length || (r.notes || []).length || Object.keys(r.acks || {}).length || (r.picks || []).length || r.strat || (r.asks || []).length || (o.more && o.more(r)) || batch.length) o.change('data');
      const say = why(no.filter((x) => !C().BAD.includes(x.e.k))); if (say.length && o.refuse) o.refuse(say);
      return true;
    }
    /** ส่งที่ค้าง (ถ้ามี) + รับของใหม่ · เรียกซ้อนได้ ทำทีละรอบ */
    function flush() {
      if (dead) return Promise.resolve();
      if (busy) { again = true; return busy; }
      clearTimeout(tm);
      busy = (async () => {
        try { do { again = false; if (!await once()) break; } while (q.length || again); }
        finally { busy = null; }
        if (net !== 'on') plan(RETRY[Math.min(fails, RETRY.length) - 1] || 1500); else if (q.length || again) plan(40);
      })();
      return busy;
    }
    /** คำสั่งที่ต้องมีเน็ต (โหลดไฟล์ จับคู่ ตั้งค่า) — ส่งของค้างก่อน แล้วรวมผลเหมือนกัน */
    async function run(f) {
      if (q.length) await flush();
      const r = await f(api, rev);
      if (r && r.rev !== undefined) { draw(merge(r)); keepSnap(); o.change('data'); }
      return r;
    }

    const snap = await box.get('snap').catch(() => null);
    q = (await box.all().catch(() => [])) || [];
    if (snap && snap.labels) { draw(merge(snap)); if (snap.strat === undefined) rev = 0; }      // จำไว้ตั้งแต่ก่อนมีกลยุทธ์ = ไม่รู้ว่าตกอะไรไป รับใหม่ทั้งชุดครั้งเดียว
    badN = ((await box.bads().catch(() => [])) || []).length;
    const off = api.onChange ? api.onChange(() => { clearTimeout(ptm); ptm = wait(flush, 180); }) : null;
    const poll = o.poll === 0 ? 0 : setInterval(flush, o.poll || 45000);

    return { db, flush, pull: flush, run, api, now: () => clock() + skew, st: () => ({ net, msg, wait: q.length, conf, files, inbox, notes: tells ? talk() : null, picks: picks ? sheets() : null, strat, asks: Array.from(asks.values()).reduce((l, a) => l.concat(a.c.map((c) => Object.assign({ id: a.id }, c))), []), acks, rev, bad: badN, bars: Array.from(bars.values()) }),
      stop: () => { dead = true; clearInterval(poll); clearTimeout(tm); clearTimeout(ptm); if (off) off(); } };
  }

  G.ScanBox = { open: openBox, mem: memBox };
  G.ScanSync = { open, why };
})(typeof window !== 'undefined' ? window : globalThis);
