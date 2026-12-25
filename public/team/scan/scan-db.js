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
 *   story(id) → {label, ev} · find(ข้อความ) → [ใบ] · onChange(fn) → หยุดฟัง
 *   day(จากวัน, ถึงวัน) → {days: [{d, so, done, qty}], bad: [{t, k, l, so, s, w, n}], names} ให้สมุดกะ / ส่งผิด (../team-scan.js)
 *   link(รหัส | '' | ไม่ส่ง) → {at, by, used} ลิงก์ให้ 3PL อัปไฟล์ · inbox(id, ทิ้ง) → ไฟล์ที่ 3PL ส่งมา
 * ScanDB.outside(รหัสในลิงก์) → {send(ก้อน | ไม่ส่ง) → {names, sent}} สำหรับหน้า send.html ที่ไม่ล็อกอิน
 * delta = {rev, full, now, conf, labels, items: [{s, n}], bars: [{code, kind, sku, skip, n, label, sn, at}], files: [{at, by, name}], inbox: [{id, at, who, name, n, old}]}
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

  /* ══ ของจริง — Supabase ══ */
  function supa(team) {
    const rpc = (n, a) => team.rpc(n, a);
    return {
      mode: 'live',
      sync: (rev, ev) => rpc('scan_sync', { p_rev: rev || 0, p_ev: ev || [] }),
      load: (p, rev) => rpc('scan_load', { p, p_rev: rev || 0 }),
      match: (code, sku, rev) => rpc('scan_match', { p_code: code, p_sku: sku || null, p_rev: rev || 0 }),
      conf: (p, rev) => rpc('scan_conf', { p, p_rev: rev || 0 }),
      story: (id) => rpc('scan_story', { p_id: id }),
      find: (q) => rpc('scan_find', { p_q: q }),
      day: (a, b) => rpc('scan_day', { p_from: a, p_to: b }),
      link: (k) => rpc('scan_link_set', k === undefined ? {} : { p_token: k }),
      inbox: (id, drop) => rpc('scan_inbox_get', { p_id: id, p_drop: !!drop }),
      onChange: (fn) => (team.onTables ? team.onTables(['scan_state'], fn) : function () {}),
    };
  }

  /* ══ โหมดซ้อม — กฎชุดเดียวกับ scan_* ใน supabase/team.sql ══ opts.now() = นาฬิกา ms · opts.seed() = ข้อมูลตั้งต้น */
  function mem(team, store, opts) {
    opts = opts || {};
    const clock = opts.now || Date.now, subs = [], empty = () => ({ rev: 0, conf: {}, L: {}, I: {}, B: {}, ev: [], F: [], X: [], K: null, prune: '' });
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
    const iso = (t) => new Date(t).toISOString();
    const rank = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const push = (o) => { S.ev.push(Object.assign({ at: iso(clock()) }, o)); };

    /** แถวที่ส่งให้หน้าเว็บ: ตัดช่องว่างออกแบบเดียวกับ jsonb_strip_nulls */
    function row(u) { const o = {}; Object.keys(u).forEach((k) => { if (u[k] !== null && u[k] !== undefined && !['up_at', 'chg_no', 'who'].includes(k)) o[k] = u[k]; }); return clone(o); }
    /** ไฟล์จาก 3PL ที่ยังไม่รับทุกไฟล์ เรียงตามที่ส่ง · old = ส่งก่อนอันที่รับล่าสุด (ไม่ซ่อน เพราะอาจมีใบที่ยังไม่เข้า) */
    function waiting(now) {
      const X = S.X || [], took = (b) => S.F.some((f) => f.id === b.id), last = X.filter(took).map((b) => b.at).sort().pop() || '';
      return X.filter((b) => Date.parse(b.at) > now - 3 * 864e5 && !took(b)).slice(0, 20).map((b) => ({ id: b.id, at: b.at, who: b.who, name: b.name, n: b.n, old: b.at < last }));
    }
    function delta(rev) {
      const v = rev > S.rev || !(rev > 0) ? 0 : rev, now = clock(), d = C().dayOf(now), back = C().dayOf(now - 14 * 864e5), pick = (o) => Object.keys(o).sort(rank).map((k) => o[k]).filter((x) => x.rev > v);
      return { rev: S.rev, full: v === 0, conf: clone(S.conf), now: iso(now),
        labels: pick(S.L).filter((l) => v || l.pull || l.chg || Date.parse(l.up_at) > now - 4 * 864e5 || (l.st !== 'done' && l.day >= back && d)).map(row),
        items: pick(S.I).map((x) => ({ s: x.sku, n: x.name })),
        bars: pick(S.B).filter((b) => v || b.sku || !b.skip).map((b) => { const o = row(b); delete o.rev; return o; }),
        files: S.F.filter((f) => !v || f.rev > v).slice(-5).reverse().map((f) => ({ at: f.at, by: f.by, name: f.name })), inbox: waiting(now) };
    }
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
        if (C().LEAD.includes(e.k) && m.role === 'staff') no = 'role';
        else {
          const was = JSON.stringify(u), old = u.chg;
          no = C().apply(u, E) || null;
          if (e.k === 'done' && !no) u.who = m.name;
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
      load: async function (p, rev) {
        const m = await me(), now = clock(), d = C().dayOf(now), dry = !!p.dry;
        if (!Array.isArray(p.labels) || !p.labels.length || p.labels.length > 3000) throw fail('ไฟล์ต้องมี 1–3000 ใบ');
        read(); const Z = dry ? clone(S) : S;                                  // ดูก่อน = ลองกับสำเนา
        if (!dry) {
          if (!UUID.test(p.id || '')) throw fail('ข้อมูลไม่ครบ');
          S.rev++;
          const had = S.F.find((f) => f.id === p.id); if (had) { keep(); return Object.assign(delta(rev), { sum: clone(had.n) }); }
          Object.keys(p.names || {}).forEach((k) => {
            const s = C().up(k), n = String(p.names[k]).trim().slice(0, 160); if (!s || s.length > 60) return;
            if (!S.I[s]) S.I[s] = { sku: s, name: n, rev: S.rev }; else if (n && n !== S.I[s].name) { S.I[s].name = n; S.I[s].rev = S.rev; }
          });
        }
        const sum = { add: [], can: [], post: [], back: [], chg: [], late: [], pull: [], hand: [], bad: [], same: 0, gone: [] }, all = new Set(), cars = new Set();
        p.labels.forEach((x) => {
          const id = C().up(x.id), items = tidy(x.items), st = x.st || 'wait', car = String(x.car || '').trim(), code = C().up(x.code), cut = (k, n) => String(x[k] || '').slice(0, n);
          if (!id || id.length > 60 || !code || code.length > 60 || !items || !['wait', 'cancel', 'post'].includes(st) || !car || car.length > 40 || all.has(id)) { sum.bad.push(id); return; }
          const day = DAY.test(x.day || '') ? x.day : d, to = st === 'post' && DAY.test(x.to || '') ? x.to : null;
          all.add(id); cars.add(car);
          if (!dry) items.forEach((i) => { if (!S.I[i.s]) S.I[i.s] = { sku: i.s, name: '', rev: S.rev }; });
          const o = Z.L[id];
          if (!o) {
            sum[st === 'cancel' ? 'can' : st === 'post' ? 'post' : 'add'].push(id);
            Z.L[id] = Object.assign(C().mk({ id, code, so: C().up(x.so).slice(0, 60), car, lab: cut('lab', 40), truck: cut('truck', 60), day, items, multi: !!x.multi, st, to_day: to, src: st === 'wait' ? '' : 'file', note: cut('note', 200) }), { who: '', chg_no: null, rev: Z.rev, up_at: iso(now) });
            return;
          }
          const was = JSON.stringify([o.items, o.got, o.st, o.to_day, o.src, o.pull, o.chg, o.chg_no, o.day, o.note, o.lab, o.truck]), sig = C().sig, clear = () => { o.got = {}; o.boxes = o.multi ? [{}] : null; };
          let k = null, late = false;
          if (st !== 'wait') {
            if (o.st !== st) {
              k = 'set-' + st; sum[st === 'cancel' ? 'can' : 'post'].push(id);
              if (o.st === 'done' || C().have(o) > 0) { sum.pull.push(id); o.pull = true; }
              o.st = st; o.why = ''; o.open = null; o.open_by = '';
            }
            o.src = 'file'; o.to_day = to;
          } else if (C().dead(o)) {
            if (o.src === 'hand') sum.hand.push(id);
            else {
              sum.back.push(id); k = 'restore'; o.src = ''; o.to_day = null;
              if (o.pull && o.at) o.st = 'done'; else { o.st = 'wait'; clear(); o.at = null; o.sn = ''; o.who = ''; o.carton = ''; }
              o.pull = false;
            }
          }
          if (C().dead(o)) { if (!o.at && sig(items) !== sig(o.items)) { o.items = items; clear(); } }
          else if (sig(items) === sig(o.items)) { o.chg = null; o.chg_no = null; }
          else if (o.st === 'done') { if (sig(items) !== sig(o.chg_no) && sig(items) !== sig(o.chg)) { late = true; sum.late.push(id); o.chg = items; } }
          else { sum.chg.push(id); o.items = items; clear(); o.chg = null; o.chg_no = null; k = k || 'items'; }
          o.day = day; o.note = cut('note', 200); o.lab = cut('lab', 40); o.truck = cut('truck', 60);
          if (!k && !late && !sum.hand.includes(id)) sum.same++;
          if (dry) return;
          if (was !== JSON.stringify([o.items, o.got, o.st, o.to_day, o.src, o.pull, o.chg, o.chg_no, o.day, o.note, o.lab, o.truck])) { o.rev = S.rev; o.up_at = iso(now); }
          if (k || late) push({ id: C().uid(), l: id, k: k || 'late', s: null, n: null, x: { src: 'file' }, st: '', sn: '', by: m.name, t: iso(now), no: null });
        });
        const from = C().dayOf(now - 7 * 864e5);
        sum.gone = Object.keys(Z.L).sort(rank).filter((id) => { const l = Z.L[id]; return C().todo(l) && l.day >= from && l.day <= d && cars.has(l.car) && !all.has(id); });
        if (dry) return { sum };
        const codes = new Set(Object.keys(S.L).map((k) => S.L[k].code));
        Object.keys(S.B).forEach((c) => { const b = S.B[c]; if (b.kind === 'label' && !b.skip && codes.has(c)) { b.skip = true; b.rev = S.rev; } });
        S.F.push({ id: p.id, at: iso(now), by: m.name, name: String(p.name || '').slice(0, 120), n: sum, rev: S.rev });
        if (S.prune !== d) {
          const cut = now - (S.conf.keep || 90) * 864e5;
          Object.keys(S.L).forEach((k) => { if (Date.parse(S.L[k].up_at) < cut && !S.L[k].pull) { delete S.L[k]; S.ev = S.ev.filter((e) => e.l !== k); } });
          S.ev = S.ev.filter((e) => e.l || Date.parse(e.at) >= cut); S.F = S.F.filter((f) => Date.parse(f.at) >= cut);
          Object.keys(S.B).forEach((k) => { if (!S.B[k].sku && Date.parse(S.B[k].at) < now - 30 * 864e5) delete S.B[k]; });
          S.prune = d;
        }
        keep(); fire();
        return Object.assign(delta(rev), { sum: clone(sum) });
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
      conf: async function (p, rev) {
        const m = await member(); if (m.role !== 'head') throw fail('เฉพาะหัวหน้า', '42501');
        if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
        const c = {};
        if (p.trucks !== undefined) { if (Object.keys(p.trucks).length > 20 || Object.keys(p.trucks).some((k) => k.length > 40 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.trucks[k]))) throw fail('เวลารถต้องเป็นแบบ 13:00'); c.trucks = clone(p.trucks); }
        if (p.cartons !== undefined) { if (!Array.isArray(p.cartons) || p.cartons.length > 8 || p.cartons.some((x) => !/^[A-Z0-9]{1,6}$/.test(x))) throw fail('ขนาดกล่องใช้ตัวอังกฤษหรือเลข ไม่เกิน 8 ขนาด'); c.cartons = clone(p.cartons); }
        if (p.keep !== undefined) { if (!/^\d{2,3}$/.test(String(p.keep)) || +p.keep < 30 || +p.keep > 180) throw fail('เก็บได้ 30–180 วัน'); c.keep = +p.keep; }
        read(); S.rev++; Object.assign(S.conf, c); keep(); fire(); return delta(rev);
      },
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
        B.forEach((o) => [o.s, o.w].forEach((s) => { if (s && S.I[s]) names[s] = S.I[s].name; }));
        return clone({ days: Object.keys(days).sort().map((d) => days[d]), bad: B, names });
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
      /** คนนอกที่มีลิงก์ (ไม่เช็กสมาชิก เช็กรหัส) */
      send: async function (k, p) {
        read(); const now = clock(), cut = (v, n) => (v === undefined || v === null ? undefined : String(v).slice(0, n)), date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : undefined); S.X = S.X || [];
        if (!S.K) throw fail('ลิงก์นี้ปิดแล้ว ขอลิงก์ใหม่จากทีม Outbound'); if (S.K.k !== String(k || '').trim()) throw fail('ลิงก์ไม่ถูกต้อง ขอลิงก์ใหม่จากทีม Outbound');
        if (p) {
          if (!UUID.test(p.id || '')) throw fail('ข้อมูลไม่ครบ'); if (!Array.isArray(p.labels) || !p.labels.length || p.labels.length > 3000) throw fail('ไฟล์ต้องมี 1–3000 ใบ');
          if (!S.X.some((b) => b.id === p.id)) {
            if (S.X.filter((b) => Date.parse(b.at) > now - 864e5).length >= 40) throw fail('วันนี้ส่งครบ 40 ไฟล์แล้ว โทรหาทีม Outbound');
            const L = p.labels.map((x) => { const id = C().up(x.id), car = String(x.car || '').trim(), items = tidy(x.items); if (!id || id.length > 60 || !car || car.length > 40 || !items) throw fail('ยังมีใบที่ข้อมูลไม่ครบ'); return clone({ id, code: C().up(x.code || x.id).slice(0, 60), so: cut(x.so, 60), car, lab: cut(x.lab, 40), truck: cut(x.truck, 60), day: date(x.day), items, st: cut(x.st, 10), to: date(x.to), note: cut(x.note, 200) }); });
            const names = {}; Object.keys(p.names || {}).forEach((s) => { if (s.trim()) names[C().up(s).slice(0, 60)] = String(p.names[s] || '').trim().slice(0, 160); });
            S.rev++; S.X.push({ id: p.id, at: iso(now), who: String(p.who || '').trim().slice(0, 40), name: String(p.name || '').slice(0, 120), n: L.length, p: { labels: L, names, warn: (p.warn || []).slice(0, 20).map((w) => String(w).slice(0, 200)) } });
            S.X = S.X.filter((b) => Date.parse(b.at) > now - 14 * 864e5).slice(-100);
          }
          S.K.used = iso(now); keep(); fire();
        }
        const names = {}; Object.keys(S.I).forEach((s) => { if (S.I[s].name) names[s] = S.I[s].name; });
        return { names, sent: S.X.slice(-8).reverse().map((b) => { const f = S.F.find((x) => x.id === b.id); return { id: b.id, at: b.at, who: b.who, name: b.name, n: b.n, took: f ? f.at : null }; }) };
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

  /* ══ คนนอกที่มีลิงก์ (send.html) — ไม่มีบัญชี เรียกฟังก์ชันเดียวตรง ๆ ด้วยรหัสในลิงก์ ══ */
  function outside(token, cfg, demo) {
    if (demo) { const m = mem(null, G.localStorage, { seed: demo }); return { mode: 'demo', send: (p) => m.send(token, p) }; }
    return { mode: 'live', send: async function (p) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ctrl ? setTimeout(() => ctrl.abort(), 45000) : 0; let r, b = null;
      try {
        r = await G.fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/rpc/scan_send', { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(p ? { p_token: token, p } : { p_token: token }), signal: ctrl ? ctrl.signal : undefined });
        try { b = await r.json(); } catch (e) { b = null; }
      } catch (e) { throw fail(e && e.name === 'AbortError' ? 'เน็ตช้าเกินไป กดส่งอีกครั้งได้ ไม่ซ้ำ' : 'ต่อเน็ตไม่ได้ กดส่งอีกครั้งได้ ไม่ซ้ำ', ''); } finally { clearTimeout(tm); }
      if (!r.ok) throw fail(b && b.code === 'P0001' && b.message ? b.message : /^PGRST20/.test((b && b.code) || '') ? 'หน้านี้ยังไม่เปิดใช้ ติดต่อทีม Outbound' : 'ระบบไม่ตอบ ลองใหม่อีกครั้ง', (b && b.code) || 'P0001');
      return b;
    } };
  }

  function open(team, store, opts) {
    return team.mode === 'live' ? supa(team) : mem(team, store !== undefined ? store : G.localStorage, opts);
  }
  G.ScanDB = { open, supa, mem, outside, KEY };
})(typeof window !== 'undefined' ? window : globalThis);
