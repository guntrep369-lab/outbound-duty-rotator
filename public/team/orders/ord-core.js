/**
 * @file ord-core.js — รวมทุกอย่างของออเดอร์เป็น 1 ออเดอร์ 1 แถว (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต) ใช้ทั้งหน้าออเดอร์และหน้าวางไฟล์
 *
 * OrdCore.build({db, ords, prints, pdfs, notes, today, own, cust, list: รายชื่อสินค้า (ord-item.js) | null}) → {list: [ออเดอร์], by: Map(ขนส่ง|เลข → ออเดอร์), page: Map(Tracking → {id, p, l})}   l = ใบ KEX ทุกกล่องของเลขนั้น {กล่องที่: {id, p}}
 *   db = ของ ScanCore (ใบ + ชื่อสินค้า) · ords / prints = Map จาก scan_ord / scan_print · cust = เห็นข้อมูลลูกค้าไหม (โลจิสที่มีแต่เมนูดูสถานะไม่เห็น = ไม่ฟ้องว่าขาดที่อยู่)
 * ออเดอร์ = {k, car, so, trk: [Tracking], day, days, L: [ใบทั้งหมด], use: [ใบที่ต้องแพ็กรอบนี้], bx: [{u, t: กล่อง 1/2, z: ขนาดกล่อง, soft, items, off}], items: [{s (เบิกจาก QA = รหัส#QA), n, q}], st, at, n, ok: แพ็กแล้วกี่กล่อง, to, who, when,
 *   d, hold, ed: {f, x, log} แก้มือ (ord-edit.js), pass: หัวหน้าให้ผ่านโดยไม่ยิง (เห็นเฉพาะคลัง), pwhy: เพราะ, mod: ตอนนี้ต่างจากไฟล์เพราะมีคนแก้, lab: {k, at}, need: [{k, w: คลัง | โลจิส, t, d, u, n}], truck, jst, ghost}
 *   st  = wait ยังไม่แพ็ก · hold พักไว้ · data ข้อมูลไม่ครบ · stop หยุดรอเลือก · done แพ็กแล้ว · post เลื่อน · cancel ยกเลิก · erp (JST มีป้ายของระบบบริษัทแล้ว ไม่นับ)
 *   lab = web (KEX วันที่ยังไม่มี PDF เลย พิมพ์จากเว็บ KEX เอง) · no ยังไม่พิมพ์ · old ของเปลี่ยนหลังพิมพ์ · ok · size ขาดขนาดกล่อง · addr ขาดที่อยู่ · pdf รอไฟล์จาก Best / KEX · '' ไม่ต้องพิมพ์
 *   need.k = data size addr tel dup two ask pull chg again hold diff stale — ปุ่มของแต่ละเรื่องอยู่ใน ord-app.js
 * ออเดอร์ที่แจ้งยกเลิก / เลื่อนไว้ก่อนไฟล์เข้า (ghost) เป็นแถวด้วย จะได้เห็นว่าจำไว้อยู่
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = () => G.ScanRead, CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'], BI = CARS[2], VAN = CARS[3];
  const up = C.up, key = (car, so) => car + '|' + up(so), num = (id) => (/#TG$/.test(id) ? 999 : +((/#T?(\d+)$/.exec(id) || [])[1] || 1));
  function hash(v) { const t = JSON.stringify(v); let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
  const name = (db, s) => { s = C.plain(s); return db.P[s] ? db.P[s].n : s; }, say1 = (db, s) => name(db, s) + (C.src(s) ? ' (เบิก ' + C.srcn(s) + ')' : '');

  /* ══ ลายนิ้วมือของใบที่พิมพ์ = ของในกล่อง . ข้อมูลลูกค้า . ใบ KEX กี่กล่อง (มากกว่า 1) · คนที่ไม่เห็นข้อมูลลูกค้าเทียบแค่ครึ่งแรก ══ */
  function sig(o, b, i) {
    const d = o.d, c = !d ? '' : o.car === BI ? [d.cust, d.phones, d.addr, d.cod, d.notes] : (d.p || []).map((p) => [p.n.map((x) => x.key), p.s.cust, p.s.addr, p.s.phones, p.s.times, p.s.notes]);
    return hash([b.u.items.map((x) => [x.s, x.q]), i, o.bx.length, b.z]) + '.' + (c ? hash(c) : '') + (b.pn > 1 ? '.' + b.pn : '');
  }
  /** ใบเดียว: no ยังไม่พิมพ์ · old ของเปลี่ยนหลังพิมพ์ · ok */
  function one(o, b, i, prints, cust) { const p = prints.get('lab:' + b.u.id); if (!p || !p.s) return 'no'; const was = p.s.split('.'), is = sig(o, b, i).split('.'); return was[0] !== is[0] || (cust && was[1] !== is[1]) || (b.pn && (was[2] || '1') !== String(b.pn)) ? 'old' : 'ok'; }
  function printed(o, prints, cust) {
    let at = '', by = '', n = 0, old = false;
    o.bx.forEach((b, i) => { const k = one(o, b, i, prints, cust), p = prints.get('lab:' + b.u.id); if (k === 'old') old = true; if (k !== 'ok') return; n++; if (p.at > at) { at = p.at; by = p.by || ''; } });
    return n === o.bx.length ? { k: 'ok', at, by } : old ? { k: 'old' } : { k: 'no' };
  }

  /* ══ ข้อมูลที่ขาดของออเดอร์ที่ยังไม่มีใบ ══ */
  const memo = new WeakMap();
  /** จุดที่ยังต้องแก้ ('ไม่มีรหัสสินค้า' …) + รายการเท่าที่รู้ */
  function lack(hold, today, list) {
    const had = memo.get(hold); if (had && had.list === list) return had;
    const r = R().again(hold, { today, list }), v = { why: [], items: [], nw: [], full: false, list };
    if (!r.err) {
      const l = r.issues.filter((u) => !u.ok); l.forEach((u) => { if (!v.why.includes(u.why)) v.why.push(u.why); }); v.full = !l.length;
      if (l.length && l.every((u) => u.nw && Object.keys(u.need).filter((k) => u.need[k]).join() === 's')) l.forEach((u) => { if (!v.nw.some((x) => x.s === u.nw)) v.nw.push({ s: u.nw, n: u.name }); });      // ติดแค่รหัสนอกรายการ หัวหน้ากดเพิ่มทีเดียวจบ
      const H = hold.mx[0], at = (h) => H.indexOf(h), q = at('จำนวน'), s = at('รหัสสินค้า'), n = at('ชื่อสินค้า'), fr = at('เบิกจาก'); hold.mx.slice(1).forEach((x) => { v.items.push({ s: String(x[s] || '') + (fr >= 0 ? R().tail(R().fromOf(x[fr])) : ''), n: String(x[n] || x[s] || ''), q: +x[q] || 0 }); });
    }
    memo.set(hold, v); return v;
  }

  function build(S) {
    const db = S.db, today = S.today, M = new Map(), me = S.own ? 'คลัง' : 'โลจิส', notes = (S.notes || []).filter((n) => n.fin !== 'new');
    const get = (car, so) => { const k = key(car, so); let o = M.get(k); if (!o) M.set(k, o = { k, car, so: up(so), L: [], d: null, hold: null, at0: '' }); return o; };
    db.L.forEach((u) => get(u.car, u.so || u.code).L.push(u));
    S.ords.forEach((x) => { const o = get(x.car, x.so); o.d = x.d || null; o.hold = x.hold || null; o.oday = x.day; o.at0 = x.at; o.ed = x.ed || null; o.mod = !!x.ed && Object.keys(x.ed.f).length > 0; });
    /* Pick List BI ไม่มีช่องเบอร์โทรเลย: เตือนว่าขาดเบอร์เฉพาะวันที่ออเดอร์ส่วนใหญ่มีเบอร์ ไม่งั้นขึ้นเตือนทุกออเดอร์ทุกวัน */
    const tels = {}; S.ords.forEach((x) => { if (x.car === BI && x.d) { const t = tels[x.day] || (tels[x.day] = [0, 0]); t[(x.d.phones || []).length ? 0 : 1]++; } }); const telBI = (o) => { const t = tels[o.oday]; return !t || t[0] >= t[1] || t[1] === 1; };
    /* PDF ใบปะหน้า: เลขเดียวกันอยู่หลายไฟล์ ใช้ไฟล์ล่าสุด · KEX เลขเดียวมีหลายใบ เก็บแยกทีละกล่อง จำนวนกล่องเปลี่ยน = ทิ้งชุดเก่า */
    const page = new Map(); (S.pdfs || []).slice().sort((a, b) => (a.at < b.at ? -1 : 1)).forEach((f) => (f.pages || []).forEach((p) => { if (!p.c) return; const k = up(p.c), w = page.get(k), r = { id: f.id, p }; if (p.k === 'KEX') r.l = Object.assign({}, w && w.l && w.p.o === p.o ? w.l : {}, { [p.i]: { id: f.id, p } }); page.set(k, r); }));
    /* วันไหนมี PDF ของ KEX แล้ว ใบที่ไม่อยู่ใน PDF = ขาด · วันที่ยังไม่มีเลย = พิมพ์จากเว็บ KEX แบบเดิมได้ ไม่ถือว่าค้าง */
    const kdays = new Set(); if (page.size) db.L.forEach((u) => { if (u.car === 'KEX' && page.has(up(u.code))) kdays.add(u.day); });
    const byId = new Map(), byCode = new Map(); notes.forEach((n) => { const put = (m, k) => { if (!m.has(k)) m.set(k, []); m.get(k).push(n); }; n.ids.forEach((i) => put(byId, i)); put(byCode, n.c); });
    const told = (o) => { const s = new Set(byCode.get(o.so) || []); o.L.forEach((u) => { (byId.get(u.id) || []).concat(byCode.get(up(u.code)) || []).forEach((n) => s.add(n)); }); return Array.from(s).sort((a, b) => (a.at < b.at ? 1 : -1)); };
    const who = (n) => (n.own ? (S.own && n.who !== 'คลัง' ? n.who : 'คลัง') : /^โลจิส/.test(n.who) ? n.who : 'โลจิส ' + n.who), used = new Set(), out = [];

    M.forEach((o) => {
      const T = told(o); T.forEach((n) => used.add(n)); o.notes = T;
      if (o.L.length || o.hold || (o.d && (o.d.p || []).some((p) => p.u.jst))) { fill(o, T); out.push(o); } else M.delete(o.k);      // มีแต่ที่อยู่ ออเดอร์ยังไม่เข้า = ยังไม่ขึ้น
    });
    notes.forEach((n) => { if (used.has(n) || n.act === 'back' || C.noteNow(n, () => null) !== 'wait') return; const o = { k: 'รอเข้า|' + n.c, car: '', so: n.c, L: [], use: [], bx: [], items: [], trk: [], days: [], day: today, need: [], lab: { k: '' }, st: n.act, to: n.to || '', who: who(n), when: C.hm(n.at), n: 0, ok: 0, d: null, hold: null, ghost: n, notes: [n], truck: '', truck0: '' }; M.set(o.k, o); out.push(o); });

    function fill(o, T) {
      const live = (u) => u.st !== 'cancel' && !(u.st === 'post' && !(u.to_day && u.to_day <= today)), twin = (u) => { const w = C.byId(db, u.re.l); return (u.re.st === 'wait' || u.re.st === 'hold') && !!w && w.st !== 'done' && C.dead(w) && !w.re; }, held = o.L.filter((u) => u.re && u.st === 'cancel'), re = held.filter((u) => !twin(u)), base = o.L.filter((u) => !held.includes(u));      // ใบคู่ที่รอเลือก: ใบเดิมถูกยกเลิก / เลื่อนไปแล้ว = ทั้งออเดอร์หยุดตาม ไม่ถามซ้ำ กลับมาส่งเมื่อไรค่อยถามใหม่
      let use = base.filter(live); const open = use.some((u) => u.st !== 'done');
      if (open) { const last = use.reduce((a, u) => (u.st !== 'done' && u.day > a ? u.day : a), ''); use = use.filter((u) => u.st !== 'done' || u.day >= last || C.dayOf(u.at) >= last); }      // ส่งรอบก่อนไปแล้ว ไม่ปนกับรอบนี้
      const stop = re.length > 0 && !open, dead = !use.length && !stop && base.length > 0; if (stop) use = re; else if (dead) use = base;
      use = use.slice().sort((a, b) => num(a.id) - num(b.id) || (a.id < b.id ? -1 : 1)); o.use = use; o.need = []; o.jst = !o.L.length && !!o.d && !o.hold;
      o.trk = Array.from(new Set(use.map((u) => u.code).filter((c) => up(c) !== o.so))); o.con = (use.find((u) => u.con) || {}).con || '';
      o.days = Array.from(new Set(use.map((u) => u.day).concat(use.map((u) => u.to_day)).concat(o.L.length ? [] : [o.oday]).filter(Boolean))); o.day = use.reduce((a, u) => (u.day > a ? u.day : a), '') || o.oday || today;
      o.bx = use.map((u, i) => ({ u, z: C.wants(u), soft: u.items.some((x) => !R().bed(name(db, x.s))), t: use.length < 2 ? '' : u.lab || 'กล่อง ' + (i + 1) + '/' + use.length, items: u.items.map((x) => ({ s: x.s, n: name(db, x.s), q: x.q })) }));
      const I = new Map(), add = (x) => { const k = C.plain(x.s) ? x.s : x.n + x.s, y = I.get(k); if (y) y.q += x.q; else I.set(k, { s: x.s, n: x.n, q: x.q }); }; o.bx.forEach((b) => b.items.forEach(add));
      const p0 = o.car === VAN && o.d && o.d.p && o.d.p[0]; if (o.jst) o.d.p.forEach((p) => p.u.beds.concat(p.u.gifts).forEach((x) => add({ s: x.s + R().tail(x.qa), n: x.n, q: x.q || 1 })));
      const lk = o.hold ? lack(o.hold, today, S.list || null) : null; if (lk && !use.length) lk.items.forEach(add); o.items = Array.from(I.values());
      o.n = use.length; o.ok = use.filter((u) => u.st === 'done').length; o.at = use.reduce((a, u) => (u.st === 'done' && u.at > a ? u.at : a), ''); o.in_at = use.reduce((a, u) => (u.in_at && u.in_at > a ? u.in_at : a), '') || (use.length ? '' : o.at0);
      o.truck = (use.find((u) => u.truck) || {}).truck || (p0 ? p0.n.map((x) => x.say + (x.who ? ' ' + x.who : '')).join(' / ') : ''); o.appt = p0 ? (p0.s.times || [])[0] || '' : '';
      const ps = S.own ? use.filter(C.passed) : []; o.pass = ps.length > 0; o.pwhy = (ps.find((u) => u.why) || {}).why || ''; o.busy = use.some((u) => u.open); o.to = '';
      /* สถานะ */
      const say = T.find((n) => n.act !== 'back' && n.st === 'on'); o.who = ''; o.when = '';
      if (!use.length) { o.st = o.jst ? 'erp' : say ? say.act : 'data'; if (say && !o.jst) o.to = say.to || ''; }
      else o.st = stop ? 'stop' : dead ? (use.some((u) => u.st === 'post') ? 'post' : 'cancel') : o.ok === o.n ? 'done' : use.some((u) => u.st === 'hold') ? 'hold' : 'wait';
      if (o.st === 'post' && use.length) o.to = use.reduce((a, u) => (u.st === 'post' && u.to_day > a ? u.to_day : a), '') || '';
      if (o.st === 'post' || o.st === 'cancel') { const n = T.find((x) => x.act === o.st && x.st === 'on'); if (n) { o.who = who(n); o.when = C.hm(n.at); } else if (use.some((u) => u.src === 'file')) o.who = 'ในไฟล์'; }
      o.due = o.st === 'wait' && use.some((u) => u.st === 'post'); o.live = !['cancel', 'post', 'erp'].includes(o.st); o.left = o.live && o.st !== 'done'; o.part = o.left && o.ok > 0; o.over = o.left && o.day < today && !o.due;
      needs(o, T, lk, re, open, dead);
    }

    function needs(o, T, lk, re, open, dead) {
      const say = (k, w, t, d, x) => o.need.push(Object.assign({ k, w, t, d }, x)), L = o.L, live = o.live, doc = o.car === BI || o.car === VAN;
      const pull = L.filter((u) => u.pull); if (pull.length) say('pull', 'คลัง', (pull[0].st === 'post' ? 'เลื่อน' : 'ยกเลิก') + 'หลังแพ็กแล้ว', 'ดึงกล่องออกจากกอง ' + o.car, { u: pull });
      const ask = T.find((n) => n.act === 'back' && n.st === 'ask'); if (ask) say('ask', 'คลัง', 'ขอกลับมาส่ง', who(ask) + ' แจ้ง ' + C.hm(ask.at), { n: ask });
      if (re.length) {
        const u = re[0], old = C.byId(db, u.re.l), st = old ? old.st : u.re.st, at = (old && old.at) || u.re.at, two = st === 'wait' || st === 'hold';
        if (two) say('two', 'โลจิส', 'ออเดอร์นี้มีสองใบ', 'ใบเดิม ' + u.re.c + ' ยังไม่แพ็ก ' + (u.re.same ? 'ของเหมือนกัน' : 'ของไม่เหมือนกัน'), { u: re }); else say('dup', 'โลจิส', st === 'done' ? 'ออเดอร์นี้เคยส่งไปแล้ว' + (at ? ' ' + C.dm(C.dayOf(at)) : '') : 'ออเดอร์นี้เคยมีใบเดิม', (u.re.same ? 'ของเหมือนเดิม' : 'มีของซ้ำ') + ' หยุดไว้ก่อน', { u: re });
      }
      const nw = lk && lk.nw.length ? { nw: lk.nw } : null, code = nw && lk.nw.map((x) => x.s).join(', ');
      if (o.hold && o.st === 'data' && nw) say('data', 'คลัง', 'ไม่อยู่ในรายการสินค้า', 'รหัส ' + code, nw);
      else if (o.hold && o.st === 'data' && lk.full) say('data', 'คลัง', 'ข้อมูลครบแล้ว', 'กดเริ่มงานได้เลย', { full: true });
      else if (o.hold && o.st === 'data') say('data', 'โลจิส', lk.why.length ? lk.why.join(' · ') : 'ข้อมูลไม่ครบ', 'ยังพิมพ์และยิงไม่ได้');
      if (o.hold && L.length && live) say('stale', nw ? 'คลัง' : 'โลจิส', 'ไฟล์ล่าสุด' + (nw ? 'มีรหัสที่ไม่อยู่ในรายการสินค้า' : lk.why.join(' · ') || (lk.full ? 'ข้อมูลครบแล้ว' : 'ข้อมูลไม่ครบ')), nw ? 'รหัส ' + code + ' ตอนนี้ใช้ของเดิมอยู่' : 'ตอนนี้ใช้ของเดิมอยู่', Object.assign({ full: lk.full }, nw));
      const chg = L.filter((u) => u.chg && !C.dead(u)); if (chg.length) say('chg', 'คลัง', 'ของเปลี่ยนหลังแพ็กแล้ว', (o.mod && o.ed.f.i ? 'แก้เป็น ' : 'ไฟล์ใหม่เป็น ') + chg[0].chg.map((x) => say1(db, x.s) + ' ×' + x.q).join(' · '), { u: chg });
      const again = o.use.filter((u) => u.st === 'done' && !u.chg && u.code === u.so && u.day >= today && Date.parse(u.day) - Date.parse(C.dayOf(u.at)) >= 2 * 864e5); if (again.length) say('again', 'คลัง', 'แพ็กไปแล้วเมื่อ ' + C.dm(C.dayOf(again[0].at)) + ' แต่อยู่ในไฟล์วันนี้อีก', 'ถ้าต้องส่งใหม่ ให้ตรวจใหม่', { u: again });
      const hold = o.use.filter((u) => u.st === 'hold'); if (hold.length && live) say('hold', 'คลัง', hold[0].why || 'พักไว้', S.own ? 'ขาด ' + hold.reduce((a, u) => a.concat(u.items.filter((i) => C.rem(u, i.s) > 0).map((i) => say1(db, i.s) + ' ' + C.rem(u, i.s))), []).join(', ') : 'คลังพักไว้ก่อน', { u: hold });
      /* ใบปะหน้า */
      const d = o.d, addr = !d ? '' : o.car === BI ? d.addr : ((d.p || [])[0] || { s: {} }).s.addr, tel = !d ? [] : (o.car === BI ? d.phones : ((d.p || [])[0] || { s: {} }).s.phones) || [];
      if (!live || o.st === 'stop' || !o.bx.length) { o.lab = { k: '' }; return; }
      if (o.car === 'KEX') {
        const l = o.use.map((u) => sheets(page.get(up(u.code)))); o.bx.forEach((b, i) => { b.pn = (l[i] || []).length; }); const p = printed(o, S.prints, S.cust); if (p.k === 'ok' || l.every(Boolean)) { o.lab = p; return; }      // พิมพ์ไปแล้วแม้ PDF ถูกลบตามอายุก็ยังถือว่าพิมพ์แล้ว
        o.lab = { k: o.left && (o.use.some((u) => kdays.has(u.day)) || o.use.some((u) => page.has(up(u.code)))) ? 'pdf' : 'web' }; return;
      }
      const p = printed(o, S.prints, S.cust), todo = o.left, bare = o.car === BI && o.bx.some((b) => b.soft && !b.z), pg = o.car === 'Best' ? o.use.map((u) => page.get(up(u.code))) : [];
      if (bare && todo && p.k !== 'ok') say('size', 'โลจิส', 'ของแถมไม่มีขนาดกล่อง', 'ยังพิมพ์ป้ายไม่ได้');
      if (doc && S.cust && todo && p.k !== 'ok') { if (!addr) say('addr', 'โลจิส', 'ไม่มีที่อยู่ลูกค้า', 'ยังพิมพ์ป้ายไม่ได้'); else if (!tel.length && (o.car !== BI || telBI(o))) say('tel', 'โลจิส', 'ไม่มีเบอร์โทร', 'พิมพ์ได้ แต่คนส่งโทรหาลูกค้าไม่ได้'); }
      if (o.car === 'Best' && todo && !(o.mod && o.ed.f.i)) { const odd = o.use.filter((u, i) => pg[i] && (pg[i].p.s || []).some((s) => !u.items.some((x) => C.plain(x.s) === up(s))) && !(S.prints.get('diff:' + u.id) || {}).s); if (odd.length) say('diff', 'คลัง', 'ของในใบ Best ไม่ตรงกับไฟล์', 'ใบ Best เขียน ' + pg[o.use.indexOf(odd[0])].p.s.join(', '), { u: odd }); }
      o.lab = p.k === 'ok' ? p : bare ? { k: 'size' } : doc && S.cust && !addr ? { k: 'addr' } : o.car === 'Best' && pg.some((x) => !x) ? { k: 'pdf' } : p;
    }
    out.forEach((o) => { o.need.sort((a, b) => (a.w === me ? 0 : 1) - (b.w === me ? 0 : 1)); });
    return { list: out, by: M, page };
  }

  /** ใบใน PDF ของ Tracking นั้น เรียงตามกล่อง → [{id, p}] · ไม่มี หรือ KEX มาไม่ครบทุกกล่อง = null */
  function sheets(r) { if (!r) return null; if (!r.l) return [r]; const k = Object.keys(r.l).sort((a, b) => a - b); return k.length === r.p.o ? k.map((i) => r.l[i]) : null; }
  /** ข้อความทวง PDF ใบปะหน้า แยกขนส่ง */
  const ask = (l) => ['Best', 'KEX'].map((car) => { const t = l.filter((o) => o.car === car && o.lab.k === 'pdf').reduce((a, o) => a.concat(o.trk), []); return t.length ? 'ขาดไฟล์ PDF ใบปะหน้า ' + car + ' ' + t.length + ' ใบ\n' + t.join('\n') : ''; }).filter(Boolean).concat('รบกวนส่ง PDF ให้ด้วย').join('\n');
  const pdfCars = (l) => ['Best', 'KEX'].filter((car) => l.some((o) => o.car === car && o.lab.k === 'pdf')).join(' กับ ');

  /* ══ เลือกดู ══ */
  /** อยู่ในงานของวันนั้นไหม · วันนี้ = รวมค้างวันก่อน เลื่อนมาถึงแล้ว แพ็กวันนี้ และเรื่องที่ยังไม่จบ */
  function on(o, day, today) {
    if (o.days.includes(day) || (o.at && C.dayOf(o.at) === day)) return true;
    return day === today && (!!o.ghost || (o.left && o.day < today) || (o.need.length > 0 && o.day <= today));
  }
  const print = (o) => ['no', 'old'].includes(o.lab.k);                                       // พิมพ์ได้เลย ยังไม่ได้พิมพ์
  /** มีเรื่องรอคนกดขึ้นก่อน · ยังไม่แพ็ก · แพ็กแล้ว · ท้ายสุดเลื่อน ยกเลิก · แล้วเรียงตามรถที่มาก่อน */
  function sort(list, o) {
    const ord = o.cars || CARS, r = (x) => (x.need.length ? 0 : { stop: 0, data: 0, hold: 0, wait: 1, done: 3, erp: 4, post: 5, cancel: 5 }[x.st]), w = (x) => (o.view === 'need' && x.need.length ? (x.need[0].w === o.me ? 0 : 1) : 0), c = (x) => { const i = ord.indexOf(x.car); return i < 0 ? 9 : i; };
    return list.slice().sort((a, b) => w(a) - w(b) || r(a) - r(b) || c(a) - c(b) || (a.st === 'done' && b.st === 'done' ? (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) : 0) || (a.so < b.so ? -1 : a.so > b.so ? 1 : 0));
  }
  /** วันที่ เวลา เบอร์โทร ในข้อความแชท ไม่ใช่เลขออเดอร์ */
  const junk = (c) => /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$|^\d{4}-\d\d-\d\d$|^0[1-9]\d?-?\d{3}-?\d{4}$|^\d{1,2}[:.]\d{2}$/.test(c);
  /** ช่องค้นหา: ข้อความเดียวหาในเลข ชื่อของ ลูกค้า รถ · วางหลายเลข / ทั้งข้อความแชท = จับเลขทีละตัว ต้องตรงทั้งเลข → {many, hit, miss} */
  function find(list, text) {
    const q = up(text); if (!q) return null;
    const codes = Array.from(new Set(C.codesIn(q))).filter((c) => /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(c)), has = new Map(), put = (k, o) => { k = up(k); if (!has.has(k)) has.set(k, []); if (!has.get(k).includes(o)) has.get(k).push(o); };
    if (codes.length > 1 || (codes.length && /\s/.test(q))) {
      list.forEach((o) => { put(o.so, o); o.L.forEach((u) => { put(u.code, o); put(u.id, o); }); }); const hit = [], miss = [], own = [];
      codes.forEach((c) => { const m = has.get(c) || has.get(c.replace(/-B\d{1,2}$/, '')); if (m) { own.push(c); m.forEach((o) => { if (!hit.includes(o)) hit.push(o); }); } else if (!junk(c)) miss.push(c); });
      if (hit.length || codes.length > 1) return { many: true, n: own.length + miss.length, hit, miss };
    }
    const w = q.split(/\s+/); return { many: false, hit: list.filter((o) => { const t = up([o.so, o.trk.join(' '), o.con, o.truck, o.items.map((x) => x.s + ' ' + x.n).join(' '), cust(o).map((c) => c.cust + ' ' + c.phones.join(' ').replace(/\D/g, '') + ' ' + c.phones.join(' ')).join(' ')].join(' ')); return w.every((x) => t.includes(x)); }), miss: [] };
  }
  /** ผู้รับของออเดอร์ (รถบริษัทอาจแบ่งส่งสองจุด) → [{cust, phones, addr, cod, notes, at, pays}] */
  function cust(o) {
    const d = o.d; if (!d) return []; if (d.p) return d.p.map((p) => ({ cust: p.s.cust || '', phones: p.s.phones || [], addr: p.s.addr || '', cod: 0, pays: p.s.pays || [], notes: p.s.notes || [], at: (p.s.times || [])[0] || '' }));
    return [{ cust: d.cust || '', phones: d.phones || [], addr: d.addr || '', cod: d.cod || 0, pays: [], notes: d.notes || [], at: '' }];
  }
  /** ยอดของขนส่งนั้น (JST ไม่นับ) · '' = ทุกขนส่ง */
  function tile(list, car) { const l = list.filter((o) => o.live && (!car || o.car === car)), done = l.filter((o) => o.st === 'done').length; return { car, all: l.length, done, left: l.length - done, old: l.filter((o) => o.over).length, stop: l.filter((o) => o.need.length).length }; }
  /** รถบริษัทแยกคัน เรียงเลขคัน ในคันเรียงเวลานัด → [{key, say, list, first: นัดแรก, n: จุด}] · งานที่ไปหลายคันอยู่ใต้คันแรก */
  function vans(list) {
    const M = new Map(), T = G.TruckRead;
    list.forEach((o) => { const n = o.d && o.d.p && o.d.p.length ? o.d.p[0].n : T ? T.carsOf(o.truck) : [{ key: o.truck, say: o.truck, no: null, who: '' }], k = n[0].key; if (!M.has(k)) M.set(k, { key: k, no: n[0].no, say: (n[0].say || 'ยังไม่ระบุรถ') + (n[0].who ? ' ' + n[0].who : ''), list: [], keys: new Set() }); M.get(k).list.push(o); });
    const out = Array.from(M.values()).sort((a, b) => (a.no === null) - (b.no === null) || a.no - b.no || a.say.localeCompare(b.say, 'th', { numeric: true }));
    out.forEach((g) => { g.list = g.list.map((o, i) => [o.appt || '99', i, o]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((x) => x[2]); g.first = (g.list.find((o) => o.appt) || {}).appt || ''; g.n = new Set(g.list.map((o) => { const c = cust(o)[0]; return c && (c.cust || c.addr) ? c.cust + '|' + c.addr : o.so; })).size; });
    return out;
  }

  /* ══ จัดกล่องใหม่ (Business Idea ที่ยังไม่แพ็ก) ══ */
  /** boxes = [{items: [{s, q}], z: ขนาดกล่อง}] → ใบชุดใหม่ + ใบที่เกินมา = ยกเลิก */
  function rebox(o, boxes) {
    const l = boxes.filter((b) => b.items.length), n = l.length, u0 = o.use[0], rest = o.use.slice(), old = (/^(?:ใส่กล่อง [^/]+(?: \/ )?)?(.*)$/.exec(u0.note || '') || [])[1] || '';
    const row = (id, b, i) => ({ id, code: o.so, so: o.so, car: o.car, lab: n > 1 ? 'กล่อง ' + (i + 1) + '/' + n : '', truck: '', day: u0.day, items: b.items.map((x) => ({ s: x.s, q: x.q })).sort((a, c) => (a.s < c.s ? -1 : 1)), multi: false, st: 'wait', to: '', note: [b.z && 'ใส่กล่อง ' + b.z, old].filter(Boolean).join(' / '), con: o.con });
    const out = l.map((b, i) => row(o.so + (i ? '#' + (i + 1) : ''), b, i)), ids = new Set(out.map((x) => x.id));
    rest.filter((u) => !ids.has(u.id)).forEach((u) => out.push({ id: u.id, code: u.code, so: u.so, car: u.car, lab: u.lab, truck: '', day: u.day, items: u.items.map((x) => ({ s: x.s, q: x.q })), multi: false, st: 'cancel', to: '', note: u.note, con: u.con }));
    return out;
  }

  G.OrdCore = { CARS, BI, VAN, build, on, print, sort, find, junk, cust, tile, vans, rebox, sig, one, hash, lack, key, sheets, ask, pdfCars };
})(typeof window !== 'undefined' ? window : globalThis);
