/**
 * @file ord-read.js — วางไฟล์ไหนก็ได้ รู้เองว่าเป็นไฟล์อะไร แล้วรวมเป็นออเดอร์ที่พร้อมเข้าระบบ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * รู้จัก 5 แบบ: tem 3PL / แบบฟอร์มของเรา · เทมเพลต Business Idea (รวม Pick List BI ที่ที่นอนกับของแถมอยู่คนละชีต อ่านรวมเป็นชุดเดียว) · เทมเพลตรถบริษัท · ไฟล์ที่มีแต่ที่อยู่ · PDF ใบปะหน้า Best (หน้าจออ่านด้วย ScanTag แล้วส่งมา)
 * วางหลายไฟล์พร้อมกันได้ ทุกชีตที่อ่านออกเอาเข้าให้หมด · ออเดอร์เดียวกันอยู่สองไฟล์ ใช้ไฟล์ที่วางทีหลัง · ข้อมูลไม่ครบไม่ทิ้ง พักไว้แก้ทีหลังได้ (ScanRead hold)
 *
 * OrdRead.create({today(), ship(ขนส่ง): ไฟล์ที่ไม่ลงวันที่ รับตอนนี้ได้ไปวันไหน (ไม่ส่งมา = วันนี้), known(): {รหัส: ชื่อ}, list(): {รหัส: 1} | null รายชื่อสินค้า (null = ยังไม่เปิดกันรหัส), lock(รหัส): ชื่อมาจากรายชื่อสินค้า, labels(): ใบในระบบ, ords(): Map, runs(): {known, seen} เลขงานที่เคยเข้า, boss, code(ข้อความ)}) →
 *   add(ชื่อไฟล์, [ตารางทุกชีต]) · pdf(ชื่อไฟล์, หน้า, ไบต์) · box(ก้อนจากลิงก์ 3PL) · drop(id) · clear() · files()
 *   out() → {labels, names, ords, kept / fresh: [เลขออเดอร์ที่เคยแก้มือ: คงที่แก้ไว้ / ไฟล์มีข้อมูลใหม่กว่า] (ord-edit.js), sum: {ขนส่ง: {o, q, w}}, issues, days, old, warn, gaps, same, free, pdfs, addr: {n, hit}, n: ออเดอร์ที่พร้อม, wait: ออเดอร์ที่พักไว้, add: [{s, n}] สินค้าใหม่ที่กดเพิ่มไว้}
 *     issues = [{ids: [จุดเดียวกันหลายออเดอร์], k: fix | size | box, why, name, so: [เลข], car, need, ok, off, hints: [{s, n, yes}], …}] · ชื่อเดียวกันไม่มีรหัสหลายออเดอร์ = แถวเดียว แก้ครั้งเดียว
 *   fix(ids, {s, y, q, t, c, b, sp, off}) · size(so, กล่อง, ขนาด) · move(so, ลำดับ, กล่อง) · name(รหัส, ชื่อเดิม, คำต่อท้าย) · ask(ชื่อ) ของพิเศษที่จริง ๆ มีรหัส · item(รหัส, เอา) เพิ่มเป็นสินค้า ผ่านทุกออเดอร์ที่มีรหัสนี้ · old(id, เอาของวันก่อนด้วย) · off(id ชีต, ไม่เอา)
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, R = G.ScanRead, B = G.BiRead, T = G.TruckRead, BI = B.NAME, VAN = R.TRUCK;
  const KIND = { tem: 'ออเดอร์', bi: BI, truck: VAN, addr: 'ที่อยู่ลูกค้า', pdf: 'ใบปะหน้า Best' }, up = C.up, key = (car, so) => car + '|' + up(so);

  /** ตารางนี้เป็นไฟล์อะไร → {kind, err} · mix = ในไฟล์เดียวมี Business Idea ปนกับขนส่งอื่น */
  function kind(mx, today) {
    const t = T.read(mx, { today }); if (!t.err) return { kind: 'truck' };
    const b = B.read(mx, { today }), h = R.head(mx); if (b.only) return { kind: 'addr' };
    if (!b.err && b.orders.length) return { kind: h && h.col.car !== undefined && Object.keys(b.other).length ? 'mix' : 'bi' };
    const r = R.read(mx, { today, cars: R.CARS }); if (!r.err) return { kind: 'tem' };
    return { kind: '', err: h && h.col.truck !== undefined && h.col.gift !== undefined ? t.err : r.err };
  }
  /** ตัดแถวของ Business Idea ออก เลขแถวที่เหลือไม่เลื่อน */
  function rest(mx) { const h = R.head(mx), c = h.col.car, out = mx.map((r, i) => (i > h.at && r && R.carOf(r[c]) === BI ? [] : r)); out.hide = (mx.hide || []).filter((i) => out[i].length); return out; }

  function create(o) {
    let F = [], own = {}, back = {}, ed = {}, news = {}, seq = 0, now1 = false, was1 = new Map(), moved = new Map();
    /** ไฟล์ไม่ลงวันที่: ออเดอร์ที่มีอยู่แล้วอยู่วันเดิม (ค้างมา = วันนี้) · ใหม่ = วันที่รับทัน */
    const def = (car, so) => { const t = o.today(), g = key(car, so), w = was1.get(g); if (w !== undefined) return w > t ? w : t; const d = o.ship ? o.ship(car) : t; if (d > t) moved.set(g, d); return now1 ? t : d; };
    const clear = () => { F = []; own = {}; back = {}; ed = {}; news = {}; now1 = false; }, lock = (s) => !!o.lock && o.lock(s);
    /** รายชื่อสินค้า + ที่เพิ่งกดเพิ่ม (ยังไม่ลงฐานจนกว่าจะเอาไฟล์เข้า) */
    const list = () => { const l = o.list ? o.list() : null; return l && Object.keys(news).length ? Object.assign({}, l, news) : l; };

    function add(name, grids) {
      const f = { id: 'f' + (++seq), name, units: [], err: '' }, bad = [];
      grids.forEach((mx, i) => { const k = kind(mx, o.today()); if (k.kind) f.units.push({ id: f.id + 's' + i, sheet: mx.sheet || '', kind: k.kind, mx, fix: {}, fixB: {}, off: false, old: false }); else if (mx.some((r) => r && r.some((x) => String(x === null || x === undefined ? '' : x).trim()))) bad.push(k.err); });
      const duo = f.units.filter((u) => (u.kind === 'bi' || u.kind === 'mix') && B.pick(u.mx)); if (duo.length > 1) { const a = duo.find((u) => B.pick(u.mx) === 2) || duo[0], l = duo.filter((u) => u !== a); a.mx.more = l.map((u) => u.mx); a.sheet = [a].concat(l).map((u) => String(u.sheet).trim()).filter(Boolean).join(' + '); l.forEach((u) => { if (u.kind === 'mix') { u.kind = 'tem'; u.mx = rest(u.mx); } }); f.units = f.units.filter((u) => u.kind === 'tem' || !l.includes(u)); }
      if (!f.units.length) f.err = bad[0] || 'ไฟล์นี้ยังไม่มีข้อมูล'; F.push(f); return f;
    }
    function pdf(name, pages, bytes) { const f = { id: 'f' + (++seq), name, units: [], err: '', pdf: { pages, bytes } }; if (!pages.some((p) => p.code)) f.err = (pages[0] && pages[0].bad) || 'ไม่ใช่ใบปะหน้าของ Best'; F.push(f); return f; }
    /** ไฟล์จากลิงก์ 3PL: ผ่านด่านมาแล้ว · ใช้ id เดิม ฐานถึงรู้ว่ารับแล้ว */
    function box(b) { clear(); const f = { id: 'f' + (++seq), name: b.name, units: [{ id: 'f' + seq + 's0', sheet: '', kind: 'tem', ready: b, off: false, old: true, fix: {}, fixB: {}, fixH: {} }], err: '', box: b.id, who: b.who || '3PL' }; F.push(f); return f; }

    /** ออเดอร์ที่พักไว้เพราะข้อมูลไม่ครบ (scan_ord.hold) เอามาเติมต่อที่หน้าออเดอร์ */
    function hold(h) { clear(); const f = { id: 'f' + (++seq), name: '', units: [{ id: 'f' + seq + 's0', sheet: '', kind: 'tem', held: h, off: false, old: true, fix: {}, fixB: {} }], err: '' }; F.push(f); return f; }

    /* ══ อ่านทุกชีต ══ */
    const opt = (x) => Object.assign({ today: o.today(), def, cars: R.CARS, known: o.known(), list: list(), boss: o.boss, ask: back, hold: true }, x);
    function scan(u) {
      const today = o.today(), out = { parts: [], ords: [], people: null, warn: [], err: '' };
      if (u.ready) {
        const cons = u.ready.labels.filter((l) => l.con).map((l) => ({ c: l.con, car: l.car })), ll = list(), nm = u.ready.names || {}, odd = new Map(), g = (l) => key(l.car, l.so || l.code);
        if (ll) { u.ready.labels.forEach((l) => { if (l.st !== 'cancel' && l.items.some((i) => !R.bare(i.s) && !ll[R.base(i.s)])) odd.set(g(l), []); }); if (odd.size) u.ready.labels.forEach((l) => { if (odd.has(g(l))) odd.get(g(l)).push(l); }); }
        out.parts.push({ k: 's', r: { labels: u.ready.labels.filter((l) => !odd.has(g(l))), names: nm, issues: [], held: [], warn: u.ready.warn || [], cons, days: {} } });
        Array.from(odd.values()).forEach((L, i) => { const r = R.again(R.back(L, nm).hold, opt({ fix: u.fixH[i] || (u.fixH[i] = {}) })); if (!r.err) out.parts.push({ k: 'h' + i + '.', r }); }); return out;
      }
      if (u.held) { const r = R.again(u.held, opt({ fix: u.fix })); if (r.err) out.err = r.err; else out.parts.push({ k: 's', r }); return out; }
      const go = (k, mx, fix) => { const r = R.read(mx, opt({ fix, hide: mx.hide })); if (r.err) { if (k === 's' && u.kind === 'tem') out.err = r.err; return; } out.parts.push({ k, r }); if (r.hid) out.warn.push('มีแถวที่ซ่อนอยู่ใน Excel ' + r.hid + ' แถว อ่านเข้ามาด้วย'); };
      if (u.kind === 'tem') go('s', u.mx, u.fix); if (u.kind === 'mix') go('s', rest(u.mx), u.fix);
      if (u.kind === 'addr') out.people = B.read(u.mx, { today }).people;
      if (u.kind === 'bi' || u.kind === 'mix') {
        const b = B.read(u.mx, { today, def }); out.bi = b.orders.map((x) => ({ u: x, p: B.pack(x, ed[x.so]) })); go('b', B.grid(out.bi), u.fixB); if (b.lost.length) out.warn.push('แถวที่ไม่มีเลขออเดอร์ ' + b.lost.length + ' แถว (' + b.lost.slice(0, 6).join(', ') + ')');
        const two = b.orders.filter((x) => x.two).map((x) => x.so); if (two.length) out.warn.push('เลขออเดอร์เดียวกัน แต่ชื่อผู้รับหรือที่อยู่ไม่เหมือนกัน ' + two.slice(0, 6).join(', '));
        const some = (l) => l.slice(0, 6).join(', ') + (l.length > 6 ? ' …' : ''); if (b.none.length) out.warn.push('ออเดอร์ที่ไม่มีของ ยังไม่เอาเข้า ' + b.none.length + ' ออเดอร์: ' + some(b.none));
        if (b.dup.length) out.warn.push('ของเดียวกันอยู่ทั้งสองชีต นับครั้งเดียว: ' + some(b.dup)); b.unsure.forEach((x) => out.warn.push(x.t + ' ถ้าไม่ตรง แก้ได้ที่หน้าออเดอร์: ' + some(x.l))); if (b.extra.length) out.warn.push('อยู่ในชีตขนาดกล่อง แต่ไม่มีในชีตออเดอร์ ไม่ได้เอาเข้า ' + b.extra.length + ' ออเดอร์: ' + some(b.extra));
        if (b.orders.length > 1 && b.orders.every((x) => !x.phones.length) && b.orders.some((x) => x.addr)) out.warn.push('ไฟล์ Business Idea นี้ไม่มีเบอร์โทร ป้ายจะมีแค่ชื่อกับที่อยู่');
        if (b.hid) out.warn.push('มีแถวที่ซ่อนอยู่ใน Excel ' + b.hid + ' แถว อ่านเข้ามาด้วย');
        b.orders.forEach((x) => { if (x.st !== 'cancel') out.ords.push({ car: BI, so: x.so, day: x.st === 'post' && x.to ? x.to : x.day, d: { cust: x.cust, phones: x.phones, addr: x.addr, cod: x.cod, notes: x.notes, two: x.two } }); });
      }
      if (u.kind === 'truck') {
        go('s', T.bare(u.mx), u.fix); const one = T.read(u.mx, { today }), by = new Map();
        one.days.concat(one.days.length ? [] : [one.day]).forEach((d) => { const r = T.read(u.mx, { today, day: d }); T.flat(r.groups).forEach((x) => { if (x.so !== 'ไม่มีเลข') by.set(up(x.so), { car: VAN, so: up(x.so), day: one.days.length ? d : def(VAN, up(x.so)), d: x.d }); }); r.issues.filter((i) => ['car', 'qty', 'two', 'sort'].includes(i.k)).forEach((i) => out.warn.push((one.days.length > 1 ? C.dm(d) + ' ' : '') + i.t + (i.l.length ? ' ' + i.l.slice(0, 6).join(', ') + (i.l.length > 6 ? ' …' : '') : ''))); });
        out.ords = Array.from(by.values());
      }
      return out;
    }

    function out() {
      const today = o.today(), db = o.labels(), have = new Set(db.map((l) => key(l.car, l.so || l.code))), ords = o.ords(), known = o.known();
      was1 = new Map(); moved = new Map(); ords.forEach((x, g) => was1.set(g, x.day)); db.forEach((l) => { const g = key(l.car, l.so || l.code); if (l.st !== 'cancel' && !(was1.get(g) > l.day)) was1.set(g, l.day); });
      const L = new Map(), H = new Map(), D = new Map(), names = {}, I = [], warn = [], cons = [], people = {}, old = {}, stop = new Set(); let bis = [];
      F.forEach((f) => f.units.forEach((u) => {
        u.sum = {}; u.oldN = 0; u.jst = 0; u.err = ''; u.has = new Map(); if (u.off) return; const s = scan(u); u.err = s.err; const mine = u.has, skip = new Set(), late = new Set();
        const add1 = (car, so) => { const k = key(car, so); mine.set(k, car); return k; };
        s.parts.forEach(({ k, r }) => {
          const past = (car, so, day) => !u.old && day < today && !have.has(key(car, so)) && !ords.has(key(car, so));      // ชีตสะสมทั้งเดือน ไม่เอาออเดอร์เก่ากลับมาเป็นงานค้าง
          Object.keys(r.names).forEach((x) => { if (r.names[x] || !names[x]) names[x] = r.names[x]; }); r.warn.forEach((w) => { if (!(u.kind === 'truck' && /ไม่โหลด: JST \d+ แถว$/.test(w))) warn.push({ f: f.name, t: w }); }); r.cons.forEach((c) => cons.push(c));
          r.labels.forEach((l) => { const so = l.so || l.code; if (past(l.car, so, l.st === 'post' && l.to ? l.to : l.day)) { late.add(key(l.car, so)); return; } const g = add1(l.car, so); if (!skip.has(g)) { skip.add(g); if (l.car === BI || l.car === VAN) { L.forEach((x, id) => { if (key(x.car, x.so || x.code) === g) L.delete(id); }); } H.delete(g); } L.set(l.id, l); });
          r.held.forEach((h) => {
            const g = key(h.car, h.so); if (past(h.car, h.so, h.day)) { late.add(g); return; } if (Array.from(L.values()).some((x) => key(x.car, x.so || x.code) === g && !skip.has(g))) return;
            /* ยกเลิก / เลื่อนทั้งที่ข้อมูลไม่ครบ: ใบที่มีอยู่ต้องหยุดตาม · ยังไม่เคยเข้า ยกเลิกแล้วก็ไม่ต้องพัก */
            const mineDb = db.filter((l) => key(l.car, l.so || l.code) === g && l.st !== 'cancel'); if ((h.st === 'cancel' || h.st === 'post') && mineDb.length) { add1(h.car, h.so); stop.add(g); mineDb.forEach((l) => L.set(l.id, { id: l.id, code: l.code, so: l.so, car: l.car, lab: l.lab, truck: l.truck, day: l.day, items: l.items.map((x) => ({ s: x.s, q: x.q })), multi: l.multi, st: h.st, to: h.to || '', note: l.note, con: l.con })); return; }
            if (h.st === 'cancel') return; add1(h.car, h.so); H.set(g, h);
          });
          r.issues.forEach((i) => { if (!late.has(key(i.car, i.so || i.t))) I.push(Object.assign({}, i, { id: u.id + k + ':' + i.key, u, part: k, file: f.name })); });
        });
        s.ords.forEach((x) => { const g = key(x.car, x.so); if (late.has(g)) return; if (!u.old && x.day < today && !have.has(g) && !ords.has(g) && !mine.has(g)) { late.add(g); return; } D.set(g, x); if (x.car === VAN && x.d.p.every((p) => p.u.jst)) u.jst = (u.jst || 0) + 1; });
        if (s.people) { Object.assign(people, s.people); u.addr = Object.keys(s.people).length; } if (s.bi) bis = bis.filter((x) => !s.bi.some((y) => y.u.so === x.u.so)).concat(s.bi.filter((x) => mine.has(key(BI, x.u.so))));
        s.warn.forEach((w) => warn.push({ f: f.name, t: w })); mine.forEach((car) => { u.sum[car] = (u.sum[car] || 0) + 1; }); u.oldN = late.size; late.forEach((g) => { old[g] = 1; });
      }));

      const K = G.OrdEdit.keep({ L, H, D, people, stop, labels: db, ords });                      // ออเดอร์ที่เคยแก้มือ: ไฟล์เดิมวางซ้ำต้องไม่ทับ

      /* ที่อยู่: ไฟล์ที่มีแต่ที่อยู่เติมให้ออเดอร์ที่ขาด · ไฟล์ใหม่ไม่มีที่อยู่ ห้ามลบของเดิม */
      const blank = (d) => !d || !(d.cust || d.addr || (d.phones || []).length || d.cod || (d.notes || []).length), fill = (d, p) => (p ? { cust: d.cust || p.cust || '', phones: (d.phones || []).length ? d.phones : p.phones || [], addr: d.addr || p.addr || '', cod: d.cod || p.cod || 0, notes: (d.notes || []).length ? d.notes : p.notes || [], two: !!d.two } : d);
      D.forEach((x, g) => { if (x.car !== BI) return; const was = ords.get(g); x.d = fill(fill(x.d, people[x.so]), was && was.d); if (blank(x.d)) { if (H.has(g)) delete x.d; else D.delete(g); } });
      const batch = new Set(Array.from(L.values()).filter((l) => l.car === BI).map((l) => key(BI, l.so || l.code))); let hit = 0;
      Object.keys(people).forEach((so) => { const g = key(BI, so), was = ords.get(g); if (D.has(g)) { hit++; return; } const on = db.find((l) => key(l.car, l.so || l.code) === g); if (batch.has(g) || H.has(g) || on || (was && (was.hold || was.d))) hit++; const d = fill(Object.assign({ cust: '', phones: [], addr: '', cod: 0, notes: [] }, was && was.d), null), p = people[so]; D.set(g, { car: BI, so: up(so), day: (on && on.day) || (was && was.day) || today, d: { cust: p.cust || d.cust, phones: p.phones.length ? p.phones : d.phones, addr: p.addr || d.addr, cod: p.cod || d.cod, notes: d.notes, two: false } }); });
      H.forEach((h, g) => { const x = D.get(g) || { car: h.car, so: up(h.so), day: h.st === 'post' && h.to ? h.to : h.day }; x.hold = h.hold; D.set(g, x); });
      K.done();

      const full = new Set(Array.from(L.values()).map((l) => key(l.car, l.so || l.code))), ask1 = I.filter((i) => !K.quiet.has(key(i.car, i.so || i.t))).filter((i) => i.ok || !full.has(key(i.car, i.so || i.t)) || H.has(key(i.car, i.so || i.t)));      // อีกไฟล์ข้อมูลครบแล้ว ไม่ต้องถาม
      const loose = Array.from(L.values()), all = loose.concat(K.rows), labels = R.fit(loose, db).concat(K.rows), sum = {}, days = {}, seen = new Set(), t = (c) => sum[c] || (sum[c] = { o: 0, q: 0, w: 0 });
      all.forEach((l) => { if (l.st === 'cancel') return; const g = key(l.car, l.so || l.code); t(l.car).q += l.items.reduce((a, x) => a + x.q, 0); if (seen.has(g)) return; seen.add(g); t(l.car).o++; days[l.day] = (days[l.day] || 0) + 1; }); H.forEach((h) => { t(h.car).w++; });
      const nm = {}; Object.keys(names).forEach((s) => { nm[s] = lock(s) && known[s] ? known[s] : G.ScanFile.better(names[s], known[s], own[s]); });
      const pages = []; F.forEach((f) => { if (f.pdf && !f.err) f.pdf.pages.forEach((p) => pages.push(p)); }); const own1 = (p) => p.car || 'Best', tags = new Set(db.concat(all).filter((l) => (l.car === 'Best' || l.car === 'KEX') && l.st !== 'cancel').map((l) => l.car + '|' + up(l.code)));
      const run = o.runs ? o.runs() : null, gaps = run ? R.gaps(cons.map((c) => c.c), run.known, run.seen).filter((g) => g.miss.length) : [];
      const mv = Array.from(moved.keys()).filter((g) => seen.has(g) || H.has(g));
      return { labels, moved: { n: mv.length, day: mv.length ? moved.get(mv[0]) : '', now: now1 }, kept: K.kept, fresh: K.fresh, names: nm, ords: Array.from(D.values()), sum, days, old: Object.keys(old).length, warn, gaps, cons, issues: group(ask1, nm, known).concat(boxes(bis.filter((x) => !K.quiet.has(key(BI, x.u.so))), H)), same: same(names, known, nm), free: free(all, nm), add: Object.keys(news).filter((s) => names[s] !== undefined).map((s) => ({ s, n: nm[s] || '' })), pdfs: F.filter((f) => f.pdf && !f.err).map((f) => ({ id: f.id, name: f.name, pages: f.pdf.pages.filter((p) => p.code).map((p) => Object.assign({ n: p.n, c: up(p.code), s: p.sku || [] }, p.car === 'KEX' ? { k: 'KEX', i: p.i, o: p.of } : {})), bytes: f.pdf.bytes, bad: f.pdf.pages.filter((p) => !p.code).map((p) => p.n), none: Array.from(new Set(f.pdf.pages.filter((p) => p.code && !tags.has(own1(p) + '|' + up(p.code))).map((p) => up(p.code)))) })), addr: { n: Object.keys(people).length, hit }, n: seen.size, wait: H.size, jst: Array.from(D.values()).filter((x) => x.car === VAN && x.d && x.d.p.every((p) => p.u.jst)).length, box: (F.find((f) => f.box) || {}).box || '' };
    }

    /* ══ จุดที่ต้องแก้ ══ */
    /** ของชื่อเดียวกันไม่มีรหัสเหมือนกันหลายออเดอร์ = ถามครั้งเดียว */
    function group(todo, names, known) {
      const M = new Map(), ll = list(), dict = Object.assign({}, names, known); if (ll) Object.keys(dict).forEach((s) => { if (!ll[s]) delete dict[s]; });
      todo.forEach((i) => { const same1 = i.need.s && !i.need.q && !i.need.t && i.name && !i.off, k = same1 ? [R.bareCode(i.name), i.why, i.raw, i.ok, i.s, i.sp].join('|') : i.id; if (M.has(k)) { const g = M.get(k); g.ids.push(i.id); if (!g.so.includes(i.so || i.t)) g.so.push(i.so || i.t); if (!g.cars.includes(i.car)) g.cars.push(i.car); return; } M.set(k, Object.assign({}, i, { k: 'fix', ids: [i.id], so: [i.so || i.t], cars: [i.car] })); });
      return Array.from(M.values()).map((g) => {
        delete g.u; if (!g.need.s || g.off || g.sp) { g.hints = []; return g; }
        const l = (g.two || []).concat(G.ScanFile.near(g.name, dict)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 4), yes = g.y ? g.s : g.f && !g.no && !g.nw && !g.two && !/ไม่ใช่รหัส/.test(g.why) ? g.f : ''; if (yes) { if (l.includes(yes)) l.splice(l.indexOf(yes), 1); l.unshift(yes); }
        g.hints = l.map((s) => ({ s, n: dict[s] || '', yes: s === yes })); return g;
      }).sort((a, b) => a.ok - b.ok || b.ids.length - a.ids.length || a.line - b.line);
    }
    /** Business Idea: ของแถมไม่บอกขนาดกล่อง · บางแถวไม่บอกว่ากล่องไหน — ไม่ใส่ก็เข้าระบบได้ แต่ยังพิมพ์ป้ายไม่ได้ */
    function boxes(list, H) {
      const out1 = [];
      list.forEach(({ u, p }) => { if (u.st) return; if (p.odd) u.L.forEach((x, i) => { if (x.b) return; const at = p.L.findIndex((y) => y.at === i); out1.push({ k: 'box', ids: [], so: [u.so], cars: [BI], name: x.n, why: 'ไม่บอกว่าอยู่กล่องไหน', i: at, n: p.n, b: p.L[at].b, q: x.q, ok: false, need: {} }); }); else p.box.forEach((l, i) => { if (B.soft(l) && !p.z[i]) out1.push({ k: 'size', ids: [], so: [u.so], cars: [BI], name: l.map((x) => x.n + ' ×' + x.q).join(' · '), why: 'ไม่บอกขนาดกล่อง', box: i + 1, of: p.n, ok: false, need: {} }); }); });
      return out1;
    }
    /** ชื่อเดียวกันหลายรหัส ไฟล์ไม่บอกไซซ์ → [{n: ชื่อ, l: [{s, v: คำต่อท้ายที่ใส่ไว้}]}] */
    function same(names, known, nm) {
      const by = {}, all = Object.assign({}, known, nm); Object.keys(all).forEach((s) => { if (R.bare(s) || lock(s)) return; const n = own[s] ? names[s] || known[s] : all[s]; if (n) (by[n] = by[n] || []).push(s); });
      return Object.keys(by).filter((n) => !R.hasSize(n) && by[n].length > 1 && by[n].some((s) => names[s] !== undefined)).map((n) => ({ n, l: by[n].sort().map((s) => ({ s, v: (own[s] || '').slice(n.length).trim() })) }));
    }
    function free(all, names) { const m = {}; all.forEach((l) => { if (l.st !== 'cancel') l.items.forEach((i) => { const s = R.base(i.s); if (R.bare(s)) m[s] = (m[s] || 0) + i.q; }); }); return Object.keys(m).map((s) => ({ s, n: names[s] || s, q: m[s] })); }

    /* ══ แก้ ══ */
    const unit = (id) => { let u = null; F.forEach((f) => f.units.forEach((x) => { if (x.id === id) u = x; })); return u; };
    function fix(ids, v) { ids.forEach((id) => { const m = /^(f\d+s\d+)(s|b|h(\d+)\.):(.+)$/.exec(id), u = m && unit(m[1]); if (!u) return; const M = m[2] === 'b' ? u.fixB : m[3] ? u.fixH[m[3]] : u.fix, x = M[m[4]] = M[m[4]] || {}; if ('s' in v && v.s !== x.s && !('y' in v)) x.y = ''; Object.assign(x, v); }); }
    const biOf = (so) => { let r = null; F.forEach((f) => f.units.forEach((u) => { if (!u.off && (u.kind === 'bi' || u.kind === 'mix')) { const x = B.read(u.mx, { today: o.today() }).orders.find((y) => y.so === so); if (x) r = x; } })); return r; };
    function size(so, n, v) { const u = biOf(so); if (u) ed[so] = B.size(u, B.pack(u, ed[so]), n, v); }
    function move(so, i, n) { const u = biOf(so); if (u) ed[so] = B.move(u, B.pack(u, ed[so]), i, n); }
    function name(s, n, v) { v = String(v || '').replace(/\s+/g, ' ').trim(); if (v) own[s] = (n + ' ' + v).slice(0, 160); else delete own[s]; }
    function item(s, on) { s = up(s); if (on) news[s] = 1; else delete news[s]; }
    function ask(code) { back[code] = 1; F.forEach((f) => f.units.forEach((u) => [u.fix, u.fixB].concat(Object.keys(u.fixH || {}).map((k) => u.fixH[k])).forEach((M) => Object.keys(M).forEach((k) => { if (M[k].sp) M[k].sp = false; })))); }

    return { add, pdf, box, hold, out, fix, size, move, name, ask, item, clear, now: (v) => { now1 = !!v; }, files: () => F, drop: (id) => { F = F.filter((f) => f.id !== id); }, off: (id, v) => { const u = unit(id); if (u) u.off = v; }, old: (id, v) => { const u = unit(id); if (u) u.old = v; } };
  }

  G.OrdRead = { create, kind, KIND };
})(typeof window !== 'undefined' ? window : globalThis);
