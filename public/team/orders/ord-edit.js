/**
 * @file ord-edit.js — กติกาของการแก้ออเดอร์ด้วยมือ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต) หน้าจออยู่ที่ ord-form.js · ฐาน: scan_ord.ed (team_v37_order_edit)
 *
 * ใบปะหน้าของแต่ละขนส่งแบ่งไม่เหมือนกัน แก้ของแล้วจึงแตกใบใหม่ตามแบบของขนส่งนั้น ใบเดิมคงเลขเดิม (ใบที่แพ็กไปแล้วจะได้ไม่ต้องทำใหม่)
 *   KEX / Best      1 ใบ = 1 Tracking เพิ่มใบเองไม่ได้ · ที่อยู่อยู่บนใบของขนส่ง แก้ที่นี่ไม่ได้
 *   Business Idea   1 ใบ = 1 กล่อง เพิ่มกล่อง ย้ายกล่อง เลือกขนาดได้
 *   รถบริษัท         ที่นอนใบละชิ้น (#T1 #T2 …) ของแถมรวมใบเดียว (#TG)
 *
 * form(o, H) → {L: [{s, n, q, b: กล่อง, pc: ใบละชิ้น}], z: [ขนาดกล่อง], S: [{cust, phones, addr, times, cod, notes}] ข้อความในช่อง ทีละจุดส่ง, T: [[รถ]] ทีละจุดส่ง}
 *   H = {name(รหัส), dOf(ออเดอร์) ที่อยู่ของรถบริษัทที่ไฟล์ไม่ได้ให้มา}
 * ของที่ต้องเบิกจากทีม QA / กอง Return = รหัส#QA / รหัส#RT (ScanCore.src) เป็นคนละแถวกับของใหม่รหัสเดียวกัน · from(F, ลำดับแถว, H, 'QA' | 'RT' | '') เลือกว่าแถวนั้นเบิกจากไหน · only(F, ลำดับแถว, H) เหลือแค่ 1 ชิ้น ที่เหลือเป็นของใหม่
 * slots(o) → ใบที่เลือกใส่ของได้ (KEX / Best รวมใบที่เคยถูกเอาออกตอนแก้ เอากลับมาใช้ได้) · tagged(o) ของหรือข้อมูลต่างจากไฟล์เพราะมีคนแก้ (แค่เติมที่ขาดไม่นับ)
 * van(o) → รถทีละจุดส่ง · aim(o, รถใหม่, คันเดิม) → รถทีละจุดหลังย้าย | null ย้ายรวดเดียวไม่ได้ · move(o, รถทีละจุด, H) → plan | null ไม่มีอะไรเปลี่ยน
 * can(o) → {items, who, truck: แก้ได้ไหม, why: แก้ของไม่ได้เพราะ}
 * plan(o, F, H) → {say: [เปลี่ยนอะไรบ้าง ไม่มีข้อมูลลูกค้า], bad: แก้แบบนี้ไม่ได้เพราะ, at: ช่องที่ผิด, labels, ord: {car, so, day, d, hold, ed: {f, x, t}}}
 * merge(F0, F1, F) มีคนอื่นแก้ออเดอร์นี้ระหว่างที่เปิดหน้าแก้อยู่ → {F, hit} ช่องที่เรายังไม่ได้แตะใช้ของใหม่
 * keep({L, H, D, people, labels, ords}) วางไฟล์ทับออเดอร์ที่เคยแก้มือ: ไฟล์เดิม = คงที่แก้ไว้ · ไฟล์มีข้อมูลใหม่จริง = ใช้ตามไฟล์
 * ed.f = ลายนิ้วมือของไฟล์ก่อนถูกแก้ {i: ของ, t: รถ, h: แถวที่ข้อมูลไม่ครบ, cust, phones, addr, cod, notes, times} · ed.x = ใบของออเดอร์หลังแก้
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = () => G.OrdCore, T = () => G.TruckRead, up = C.up, BI = 'Business Idea', VAN = 'รถบริษัท', fixed = (car) => car !== BI && car !== VAN, copy = (v) => JSON.parse(JSON.stringify(v));
  const WHO = { cust: 'ชื่อ', phones: 'เบอร์โทร', addr: 'ที่อยู่', times: 'เวลานัด', cod: 'ยอดเก็บเงิน', notes: 'หมายเหตุ' }, KEYS = Object.keys(WHO), LIST = ['phones', 'times', 'notes'];
  const key = (car, so) => car + '|' + up(so), num = (id) => (/#TG$/.test(id) ? 999 : +((/#T?(\d+)$/.exec(id) || [])[1] || 1)), bed = (n) => G.ScanRead.bed(n);
  /** ของที่ใบนี้ต้องมีตอนนี้ (แพ็กแล้วของเปลี่ยน รอหัวหน้าเลือก = ของใหม่) */
  const now = (u) => u.chg || u.items, dead = (u) => u.st === 'cancel';
  const norm = (l) => { const m = {}; l.forEach((x) => { const s = up(x.s); m[s] = (m[s] || 0) + x.q; }); return Object.keys(m).filter((s) => m[s] > 0).sort().map((s) => s + '×' + m[s]).join('|'); };
  const tidy = (l) => { const m = new Map(); l.forEach((x) => m.set(x.s, (m.get(x.s) || 0) + x.q)); return Array.from(m, (x) => ({ s: x[0], q: x[1] })).sort((a, b) => (a.s < b.s ? -1 : 1)); };

  /* ══ ลายนิ้วมือ ══ */
  /** ครึ่งแรก = ของ (ไว้เทียบกับไฟล์) · ครึ่งหลัง = แบ่งกล่องยังไง กล่องอะไร (ไว้ดูว่าแก้กลับเป็นเหมือนเดิมแล้วหรือยัง) · L = [{items, z}] */
  function isig(car, L) { const h = O().hash; return h(fixed(car) ? L.map((x) => norm(x.items)).sort() : norm(L.reduce((a, x) => a.concat(x.items), []))) + '.' + h(L.map((x) => norm(x.items)).sort()).slice(0, 8) + '.' + h(L.map((x) => norm(x.items) + '/' + (x.z || '')).sort()); }
  const half = (s) => String(s || '').split('.')[0], split = (s) => String(s || '').split('.').slice(0, 2).join('.'), boxes = (l) => l.map((u) => ({ items: now(u), z: C.wants(u) }));
  const names = (n) => n.map((x) => x.key).slice().sort().join('/'), tsig = (d, truck) => O().hash(d && d.p && d.p.length ? d.p.map((p) => names(p.n)) : [names(T().carsOf(truck || ''))]);
  const blank = (v) => !v || (Array.isArray(v) && !v.some((x) => x && (!Array.isArray(x) || x.length)));
  const at = (d, k) => (!d ? '' : d.p ? d.p.map((p) => p.s[k] || (LIST.includes(k) ? [] : '')) : d[k] || (LIST.includes(k) ? [] : '')), fsig = (v) => O().hash(blank(v) ? '' : v);

  /* ══ รถ ══ */
  const text = (n) => n.map((x) => (x.no === null || x.no === undefined ? (x.say === T().NOCAR ? '' : x.say) : 'คัน' + x.no + (x.who ? ' .' + x.who : ''))).filter(Boolean).join(' / '), show = (n) => n.map((x) => x.say + (x.who ? ' ' + x.who : '')).join(' / ');
  const van = (o) => (o.d && o.d.p && o.d.p.length ? o.d.p.map((p) => p.n) : [T().carsOf(o.truck)]);
  /** รถทุกคันของวันนั้น → [{no, say, who, key, n: กี่ออเดอร์}] */
  function cars(list, day) { const M = new Map(); list.forEach((o) => { if (o.car !== VAN || o.day !== day || !(o.live || o.st === 'erp')) return; van(o).forEach((n) => n.forEach((x) => { if (x.say === T().NOCAR) return; const y = M.get(x.key); if (y) y.n++; else M.set(x.key, Object.assign({ n: 1 }, x)); })); }); return Array.from(M.values()).sort((a, b) => (a.no === null) - (b.no === null) || a.no - b.no || a.say.localeCompare(b.say, 'th', { numeric: true })); }
  /** พิมพ์มาแค่เลขคัน และวันนั้นมีคันนี้อยู่แล้ว = คันเดียวกัน · อ่านไม่ออก = null */
  function typed(v, list) { let t = String(v || '').replace(/\s+/g, ' ').trim(); if (!t) return null; if (/^\d{1,3}(\s|\.|$)/.test(t)) t = 'คัน ' + t; const n = T().carsOf(t.slice(0, 50)); return n.map((x) => { const same = x.no !== null && !x.who ? (list || []).filter((y) => y.no === x.no) : []; return same.length === 1 ? { no: same[0].no, say: same[0].say, who: same[0].who, key: same[0].key } : x; }); }

  /* ══ ของที่อยู่ในหน้าแก้ ══ */
  const slots = (o) => (fixed(o.car) && o.ed && o.ed.f.i ? o.use.concat(o.L.filter((u) => dead(u) && !u.re && u.src !== 'hand' && !o.use.includes(u) && !o.ed.x.includes(u.id)).sort((a, b) => num(a.id) - num(b.id) || (a.id < b.id ? -1 : 1))) : o.use);
  const tagged = (o) => !!o.ed && Object.keys(o.ed.f).some((k) => (k === 'h' ? false : k === 'i' ? split(o.ed.f.i) !== split(isig(o.car, boxes(o.use))) : k === 't' || o.ed.f[k] !== fsig('')));
  function can(o) {
    const r = { items: false, who: false, truck: false, why: '' }, doc = o.car === BI || o.car === VAN; if (o.ghost || (o.st !== 'erp' && (!o.live || o.st === 'stop' || o.st === 'data'))) return r;
    r.who = doc; r.truck = o.car === VAN; if (o.st === 'erp') { r.why = 'ของในออเดอร์ JST แก้ที่ระบบบริษัท'; return r; }
    if (o.car === VAN && van(o).length > 1) r.why = 'ออเดอร์นี้แบ่งส่ง ' + van(o).length + ' จุด แก้ของในไฟล์แล้ววางใหม่'; else if (o.use.some((u) => u.st === 'post' && u.at)) r.why = 'ออเดอร์นี้แพ็กไว้ก่อนเลื่อน ให้คลังเปิดใบก่อน'; else r.items = o.use.length > 0;
    return r;
  }
  const lines = (s) => ({ cust: s.cust || '', phones: (s.phones || []).join(' / '), addr: s.addr || '', times: (s.times || [])[0] || '', cod: s.cod ? String(s.cod) : '', notes: (s.notes || []).join(' / ') });
  const base = (o, H) => (o.d ? copy(o.d) : o.car === BI ? { cust: '', phones: [], addr: '', cod: 0, notes: [], two: false } : H.dOf(o));
  function form(o, H) {
    const L = [], put = (x) => { const y = L.find((v) => v.s === x.s && v.b === x.b && v.pc === x.pc); if (y) y.q += x.q; else L.push(x); }, F = { L, z: [], S: [], T: [] };
    if (o.st !== 'erp') o.use.forEach((u, i) => { now(u).forEach((x) => put({ s: x.s, n: H.name(x.s), q: x.q, b: o.car === VAN ? 1 : i + 1, pc: o.car === VAN && !/#TG$/.test(u.id) })); F.z.push(o.car === BI ? C.wants(u) : ''); });
    if (!fixed(o.car)) { const d = base(o, H); F.S = (d.p ? d.p.map((p) => p.s) : [d]).map(lines); if (d.p) F.T = van(o).map(copy); }
    return F;
  }
  /** เพิ่มของ: อยู่ในรายการแล้ว = จำนวนเพิ่ม · Business Idea ที่แพ็กไปแล้วขึ้นกล่องใหม่ จะได้ไม่ต้องเปิดกล่องเดิม */
  function add(o, F, x) {
    const b = bed(x.n), had = F.L.find((v) => v.s === x.s); if (had) { had.q++; return had; }
    let n = 1; if (o.car === BI) { const l = o.use.map((u, i) => i + 1).filter((i) => o.use[i - 1].st !== 'done' && F.L.some((v) => v.b === i && v.q)), soft = (i) => F.L.some((v) => v.b === i && v.q && !bed(v.n)), top = Math.max.apply(null, F.L.map((v) => v.b).concat(o.use.length)); n = (!b && (l.find(soft) || F.L.filter((v) => v.b > o.use.length && v.q && soft(v.b)).map((v) => v.b)[0])) || top + 1; }
    const y = { s: x.s, n: x.n, q: 1, b: n, pc: o.car === VAN && b }; F.L.push(y); if (F.z.length < n) while (F.z.length < n) F.z.push(''); return y;
  }

  /** แถวนี้เบิกจากไหน · มีแถวแบบเดียวกันอยู่แล้วในกล่องเดียวกัน = รวมกัน */
  function from(F, i, H, k) {
    const x = F.L[i]; if (!x || C.src(x.s) === k) return; const s = C.tag(x.s, k), y = F.L.find((v) => v !== x && v.s === s && v.b === x.b && v.pc === x.pc);
    if (y) { y.q += x.q; y.w = (y.w || 0) + (x.w || 0); F.L.splice(i, 1); } else { x.s = s; x.n = H.name(s); }
  }
  function only(F, i, H) { const x = F.L[i]; if (!x || !C.src(x.s) || x.q < 2) return; F.L.splice(i + 1, 0, Object.assign({}, x, { q: x.q - 1, w: x.w ? x.w - 1 : 0 })); x.q = 1; x.w = x.w ? 1 : 0; from(F, i + 1, H, ''); }

  /* ══ แตกใบใหม่ ══ */
  const row = (o, u, x) => Object.assign({ id: u ? u.id : '', code: u ? u.code : o.so, so: u ? u.so : o.so, car: o.car, lab: u ? u.lab || '' : '', truck: u ? u.truck || '' : (o.use.find((v) => v.truck) || {}).truck || '', day: u ? u.day : o.day, items: [], multi: !!(u && u.multi), st: u && u.st === 'post' ? 'post' : 'wait', to: u && u.st === 'post' ? u.to_day || '' : '', note: u ? null : '', con: (u && u.con) || o.con || '' }, x), off = (o, u) => row(o, u, { st: 'cancel', to: '', items: tidy(now(u)) });
  const take = (F, f) => tidy(F.L.filter((x) => x.q > 0 && f(x)));
  function labels(o, F) {
    const out = [], cut = [];
    if (fixed(o.car)) { slots(o).forEach((u, i) => { const l = take(F, (x) => x.b === i + 1); if (l.length) out.push(row(o, u, dead(u) ? { items: l, st: 'wait', to: '', day: o.day } : { items: l })); else if (!dead(u)) cut.push(off(o, u)); }); return { out, cut }; }
    if (o.car === BI) {
      const top = Math.max.apply(null, [1].concat(F.L.map((x) => x.b))); let id = Math.max.apply(null, o.L.map((u) => num(u.id)));
      for (let b = 1; b <= top; b++) { const u = o.use[b - 1], l = take(F, (x) => x.b === b), z = F.L.some((x) => x.b === b && x.q && !bed(x.n)) ? F.z[b - 1] || '' : ''; if (l.length) out.push(row(o, u, { id: u ? u.id : o.so + '#' + (++id), code: o.so, so: o.so, items: l, z, truck: '' })); else if (u) cut.push(off(o, u)); }
      out.forEach((r, i) => { r.lab = out.length > 1 ? 'กล่อง ' + (i + 1) + '/' + out.length : ''; }); return { out, cut };
    }
    /* รถบริษัท: ชิ้นเดิมใช้ใบเดิม (ที่แพ็กแล้วก่อน) · เปลี่ยนรุ่น = ใบเดิมเปลี่ยนของ · เกินมา = เอาใบออก */
    const code = o.use[0].code, one = o.use.filter((u) => !/#TG$/.test(u.id)).sort((a, b) => (b.st === 'done') - (a.st === 'done') || num(a.id) - num(b.id)), used = new Set(), want = []; let id = Math.max.apply(null, [0].concat(o.L.filter((u) => /#T\d+$/.test(u.id)).map((u) => num(u.id))));
    F.L.filter((x) => x.pc && x.q > 0).forEach((x) => { for (let i = 0; i < x.q; i++) want.push({ x, u: null }); });
    want.forEach((w) => { w.u = one.find((u) => !used.has(u) && now(u).length === 1 && now(u)[0].s === w.x.s) || null; if (w.u) used.add(w.u); }); want.forEach((w) => { if (w.u) return; w.u = one.find((u) => !used.has(u)) || null; if (w.u) used.add(w.u); });
    want.forEach((w) => out.push(row(o, w.u, { id: w.u ? w.u.id : code + '#T' + (++id), code, lab: bed(w.x.n) ? 'ที่นอน' : 'สินค้า', items: [{ s: w.x.s, q: 1 }], multi: false }))); one.filter((u) => !used.has(u)).forEach((u) => cut.push(off(o, u)));
    const g = take(F, (x) => !x.pc), tg = o.use.find((u) => /#TG$/.test(u.id)); if (g.length) out.push(row(o, tg, { id: code + '#TG', code, lab: 'ของแถม', items: g, multi: true })); else if (tg) cut.push(off(o, tg));
    return { out: out.sort((a, b) => num(a.id) - num(b.id)), cut };
  }

  /* ══ เปลี่ยนอะไรบ้าง ══ */
  const total = (l) => { const m = new Map(); l.forEach((x) => { const y = m.get(x.s); if (y) y.q += x.q; else m.set(x.s, { n: x.n, q: x.q }); }); return m; }, cutList = (v) => v.split(/\s*\/\s*|\n/).map((x) => x.trim()).filter(Boolean);
  const value = (k, v) => { v = String(v || '').trim(); return k === 'phones' || k === 'notes' ? cutList(v) : k === 'times' ? (v ? [v] : []) : k === 'cod' ? +v.replace(/[^\d.]/g, '') || 0 : v; };
  function plan(o, F, H) {
    const F0 = form(o, H), r = { say: [], bad: '', at: '', labels: [], ord: null }, ok = can(o), ed = o.ed || { f: {}, x: [] }, f = Object.assign({}, ed.f); let x = ed.x || [], items = false, L = null;
    /* ของ */
    if (ok.items) {
      const a = total(F0.L), b = total(F.L), flips = new Set(), at1 = (m, s) => (m.get(s) || { q: 0 }).q;
      Array.from(new Set(Array.from(a.keys()).concat(Array.from(b.keys())).map(C.plain))).forEach((s) => {      // จำนวนเท่าเดิม แค่เปลี่ยนที่เบิก
        const K = Object.keys(C.SRC), was = K.map((k) => at1(a, C.tag(s, k))), is = K.map((k) => at1(b, C.tag(s, k))), b0 = at1(b, s), sum = (l) => l.reduce((m, q) => m + q, 0); if (was.join() === is.join() || at1(a, s) + sum(was) !== b0 + sum(is)) return; flips.add(s); items = true;
        const L1 = K.filter((k, i) => is[i]), all = L1.length === 1 && !b0; r.say.push(H.name(s) + (L1.length ? ' เบิกจาก ' + L1.map((k) => C.SRC[k] + (all ? '' : ' ' + is[K.indexOf(k)] + ' ชิ้น')).join(' และ ') : ' ใช้ของใหม่ ไม่ต้องเบิกจาก ' + K.filter((k, i) => was[i]).map((k) => C.SRC[k]).join(' / ')));
      });
      a.forEach((v, s) => { if (flips.has(C.plain(s))) return; const w = b.get(s), q = w ? w.q : 0; if (q === v.q) return; r.say.push(q ? v.n + ' ×' + v.q + ' เป็น ×' + q : 'เอา ' + v.n + (v.q > 1 ? ' ×' + v.q : '') + ' ออก'); items = true; }); b.forEach((v, s) => { if (!a.has(s) && v.q && !flips.has(C.plain(s))) { r.say.push('เพิ่ม ' + v.n + ' ×' + v.q); items = true; } });
      if (!Array.from(b.values()).some((v) => v.q)) { r.bad = 'ต้องเหลือของอย่างน้อย 1 อย่าง ถ้าไม่ส่งแล้วให้กด ยกเลิก ทั้งออเดอร์'; r.at = 'items'; }
      if (!r.bad) {
        L = labels(o, F); const was = boxes(o.use), is = L.out.map((u) => ({ items: u.items, z: u.z || '' })), pack = (l, z) => l.map((v) => norm(v.items) + (z ? '/' + (v.z || '') : '')).sort().join('#');
        if (!items && pack(was) !== pack(is)) { r.say.push(fixed(o.car) ? 'ย้ายของข้ามกล่อง' : 'จัดกล่องใหม่ ' + L.out.length + ' กล่อง'); items = true; }
        if (o.car === BI && pack(was, 1) !== pack(is, 1)) { const z = L.out.filter((u) => { const w = o.use.find((v) => v.id === u.id); return u.z && u.z !== (w ? C.wants(w) : ''); }); if (z.length) r.say.push(z.map((u) => (u.lab ? u.lab.split('/')[0] + ' ' : '') + 'ใช้กล่อง ' + u.z).join(' ')); else if (!items) r.say.push('ไม่ระบุขนาดกล่อง'); items = true; }
        if (items) { const s0 = f.i || isig(o.car, was); x = L.out.map((u) => u.id); if (isig(o.car, is) === s0) { delete f.i; x = []; } else f.i = s0; }
      }
    }
    /* รถ + ผู้รับ */
    let d = null, truck = null; const get = () => d || (d = base(o, H));
    if (ok.truck) F0.T.forEach((n, i) => { const m = F.T[i]; if (!m || names(m) === names(n)) return; if (!m.length) { r.bad = r.bad || 'เลือกรถก่อน'; r.at = r.at || 'truck'; return; } r.say.push('รถ ' + show(n) + ' เป็น ' + show(m)); if (!truck) truck = F0.T.slice(); truck[i] = m; });
    if (truck) { const s0 = f.t || tsig(o.d, o.truck); if (o.d) { get(); d.p.forEach((p, i) => { p.n = copy(truck[i]); }); } const t = text(truck.reduce((a, n) => a.concat(n.filter((y) => !a.some((v) => v.key === y.key))), [])); if (tsig(o.d ? d : null, t) === s0) delete f.t; else f.t = s0; if (o.L.length) { L = L || labels(o, F0); L.out.forEach((u) => { u.truck = t; }); } }
    if (ok.who) KEYS.forEach((k) => {
      let hit = false; F0.S.forEach((s, i) => { if (!F.S[i] || String(F.S[i][k]).trim() === s[k].trim()) return; hit = true; const e = get(), q = e.p ? e.p[i].s : e; q[k] = value(k, F.S[i][k]); }); if (!hit) return; r.say.push('แก้' + WHO[k]);
      const s0 = f[k] || fsig(at(o.d, k)); if (fsig(at(d, k)) === s0) delete f[k]; else f[k] = s0;
    });
    if (ok.who && !r.bad && F.S.some((s, i) => !s.addr.trim() && F0.S[i] && KEYS.some((k) => String(s[k]).trim() !== F0.S[i][k].trim()))) { r.bad = 'ใส่ที่อยู่ก่อน'; r.at = 'addr'; }
    r.items = items; if (!r.say.length || r.bad) return r;
    r.labels = (items || (truck && o.L.length)) && L ? L.out.concat(items ? L.cut : []) : [];
    r.ord = { car: o.car, so: o.so, day: o.st === 'erp' || !o.use.length ? o.oday || o.day : o.day, ed: { f, x: f.i ? x : [], t: r.say.join(' · ').slice(0, 240) } }; if (d) r.ord.d = d; if (o.hold && !items && r.labels.length) r.ord.hold = o.hold;
    return r;
  }
  /** รู้คันเดิม = เปลี่ยนเฉพาะจุดที่อยู่คันนั้น · ไม่รู้ = ย้ายได้เฉพาะออเดอร์ที่ไปคันเดียวจุดเดียว */
  function aim(o, n, from) { const T0 = van(o); if (from) return T0.map((l) => l.map((x) => (x.key === from ? n[0] : x)).filter((x, i, a) => a.findIndex((y) => y.key === x.key) === i)); return T0.length === 1 && T0[0].length === 1 ? [copy(n)] : null; }
  function move(o, t, H) { const F = form(o, H); F.T = copy(t); const r = plan(o, F, H); return r.say.length && !r.bad ? r : null; }

  const flat = (F) => F.L.filter((x) => x.q).map((x) => [x.s, x.b, x.pc, x.q].join('|')).sort().join('#') + '/' + F.z.join('|');
  function merge(F0, F1, F) {
    const R = copy(F); let hit = false; if (flat(F0) !== flat(F1)) { hit = true; if (flat(F) === flat(F0) || F0.z.length !== F1.z.length) { R.L = copy(F1.L); R.z = F1.z.slice(); } }      // จำนวนกล่องไม่เท่าเดิม เลขกล่องที่เลือกไว้ใช้ไม่ได้แล้ว
    const n = F1.S.length; if (n !== F0.S.length) { R.S = copy(F1.S); hit = true; } else F1.S.forEach((s, i) => KEYS.forEach((k) => { if (s[k] === F0.S[i][k]) return; hit = true; if (F.S[i][k] === F0.S[i][k]) R.S[i][k] = s[k]; }));
    if (F1.T.length !== F0.T.length) { R.T = copy(F1.T); hit = true; } else F1.T.forEach((t, i) => { if (names(t) === names(F0.T[i])) return; hit = true; if (names(F.T[i]) === names(F0.T[i])) R.T[i] = copy(t); });
    return { F: R, hit };
  }

  /* ══ วางไฟล์ทับออเดอร์ที่เคยแก้มือ ══ */
  /** L = Map(id → ใบในไฟล์) · H = Map ออเดอร์ที่ข้อมูลไม่ครบ · D = Map ออเดอร์ที่มีที่อยู่ · people = {เลข: ผู้รับ} จากไฟล์ที่มีแต่ที่อยู่ · stop = Set ออเดอร์ที่ไฟล์สั่งหยุดทั้งที่ข้อมูลไม่ครบ
   * ตัดใบของออเดอร์ที่คงไว้ออกจาก L, H ให้เลย → {rows: ใบที่คงไว้, kept, fresh: [เลขออเดอร์], quiet: Set ออเดอร์ที่ไม่ต้องถามอะไรอีก, done() เรียกหลังรวมที่อยู่เสร็จ} */
  function keep(q) {
    const row = (u, x) => ({ id: u.id, code: u.code, so: u.so, car: u.car, lab: u.lab || '', truck: u.truck || '', day: x.day || u.day, items: tidy(now(u)), multi: !!u.multi, st: x.st || (u.st === 'post' ? 'post' : 'wait'), to: x.st ? x.to || '' : (u.st === 'post' && u.to_day) || '', note: null, con: x.con || u.con || '' });
    const out = { rows: [], kept: [], fresh: [], quiet: new Set(), done: () => {} }, after = [], by = new Map(), mine = new Map(), g0 = (u) => key(u.car, u.so || u.code);
    q.ords.forEach((o, g) => { if (o.ed && Object.keys(o.ed.f).length) { by.set(g, []); mine.set(g, []); } }); if (!by.size) return out;
    q.L.forEach((l) => { const a = by.get(g0(l)); if (a) a.push(l); }); q.labels.forEach((u) => { const a = mine.get(g0(u)); if (a) a.push(u); });
    by.forEach((inc, g) => {
      const o = q.ords.get(g), f = Object.assign({}, o.ed.f), n0 = Object.keys(f).length, my = mine.get(g), live = inc.filter((l) => !dead(l)), cur = my.filter((u) => !dead(u) && !u.re), D = q.D.get(g), hold = q.H.get(g), news = []; let hit = false;
      if (!inc.length && !D && !hold && !q.people[o.so]) return;
      if (f.h && hold) { if (O().hash(hold.hold.mx) === f.h) { q.H.delete(g); out.quiet.add(g); hit = true; if (!inc.length) cur.forEach((u) => out.rows.push(row(u, { day: hold.day }))); } else delete f.h; } else if (f.h && inc.length) delete f.h;
      /* รถ */
      let tk = null; const dt = D && D.d && D.d.p && D.d.p.length ? D.d : null;
      if (f.t && (dt || live.length)) { const s = tsig(dt, (live[0] || {}).truck); if (s === f.t) { hit = true; tk = (cur.find((u) => u.truck) || {}).truck || ''; if (dt && o.d && o.d.p) after.push(() => { const x = q.D.get(g); x.d.p.forEach((p, i) => { p.n = copy((o.d.p[i] || o.d.p[0]).n); }); }); } else { if (s !== tsig(o.d, (cur[0] || {}).truck)) news.push('รถ'); delete f.t; } }
      /* ผู้รับ */
      const man = o.car === BI ? q.people[o.so] : null; if (D || man) KEYS.forEach((k) => { if (!f[k]) return; let v = at(D && D.d, k); if (blank(v) && man) v = man[k]; const was = at(o.d, k); if (!o.d) return; if (blank(v) || fsig(v) === f[k]) { hit = true; after.push(() => { const x = q.D.get(g); if (!x || !x.d) return; if (x.d.p) x.d.p.forEach((p, i) => { if (o.d.p && o.d.p[i]) p.s[k] = copy(o.d.p[i].s[k] || was[i]); }); else x.d[k] = copy(was); }); } else { if (fsig(v) !== fsig(was)) news.push(WHO[k]); delete f[k]; } });
      /* ของ */
      let l = null;
      if (f.i && inc.length && !q.stop.has(g)) {
        if (!live.length) { if (cur.length) l = cur.map((u) => row(u, inc[0])); }
        else if (half(isig(o.car, live)) === half(f.i)) {
          const got = fixed(o.car) ? live.map((x) => my.find((u) => u.id === x.id)) : my.filter((u) => o.ed.x.includes(u.id));
          if (got.length && got.every(Boolean)) l = got.map((u, i) => [u, fixed(o.car) ? live[i] : live[0]]).filter((v) => o.ed.x.includes(v[0].id)).map((v) => row(v[0], v[1]));
          else if (fixed(o.car) && live.length === 1 && cur.length === 1) l = [Object.assign({}, live[0], { items: tidy(now(cur[0])) })];      // เลข Tracking ใหม่ ของตามที่แก้ไว้ ฐานจะหยุดให้เลือกว่าใช้ใบไหน
          if (l && l.length) hit = true; else { l = null; delete f.i; }
        } else { if (half(isig(o.car, live)) !== half(isig(o.car, boxes(cur)))) news.unshift('ของ'); delete f.i; }
      }
      if (l) { inc.forEach((x) => q.L.delete(x.id)); l.forEach((x) => { if (f.t && tk !== null) x.truck = tk; else if (!f.t && live[0]) x.truck = live[0].truck || ''; out.rows.push(x); }); out.quiet.add(g); }
      else if (tk !== null) inc.forEach((x) => q.L.set(x.id, Object.assign({}, x, { truck: tk })));
      if (hit) out.kept.push(o.so); if (news.length) out.fresh.push(o.so);
      if (Object.keys(f).length < n0) after.push(() => { const x = q.D.get(g) || { car: o.car, so: o.so, day: (live[0] || {}).day || o.day }; x.ed = { f, x: f.i ? o.ed.x : [], t: news.length ? 'ไฟล์มีข้อมูลใหม่ ใช้ ' + news.join(' ') + ' ตามไฟล์' : '' }; q.D.set(g, x); });
    });
    out.done = () => after.forEach((h) => h()); return out;
  }
  /** จำว่าเติมข้อมูลที่ขาดของไฟล์นี้ไปแล้ว วางไฟล์เดิมซ้ำจะไม่ถามอีก */
  const filled = (o, x) => { const was = (x && x.ed) || o.ed || { f: {}, x: [] }; return { f: Object.assign({}, was.f, { h: was.f.h || O().hash(o.hold.mx) }), x: was.x || [], t: 'ใส่ข้อมูลที่ขาด' }; };

  G.OrdEdit = { WHO, KEYS, can, form, add, from, only, plan, slots, tagged, van, aim, move, merge, keep, filled, cars, typed, show, text, isig, num, flat };
})(typeof window !== 'undefined' ? window : globalThis);
