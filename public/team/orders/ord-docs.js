/**
 * @file ord-docs.js — พิมพ์ทุกอย่างของทุกขนส่งจากหน้าออเดอร์: สติกเกอร์ 100×150 (Best กับ KEX มีรายการของในใบ · Business Idea กล่องละใบ · รถบริษัท) และ A4 (ใบส่งมอบ · ใบคุมรถ · ใบเซ็นรับ)
 *
 * OrdDocs.create(A, {day(): วันที่ดูอยู่, list(): ออเดอร์ของวันนั้น, done()}) → {ask(ออเดอร์ที่เลือก, หัว), act: {ปุ่ม: f}, look(ออเดอร์) ดูใบก่อนพิมพ์, vans(): {คัน → t}, van(t) → {job, sign, line: '' | [เวลา, ยังเหมือนเดิมไหม]}, line(t) ข้อความ LINE, told(t), last() แถบหลังสั่งพิมพ์,
 *   labels([{o: ออเดอร์, u: ใบ}], บอกว่าทำถึงไหน) พิมพ์เฉพาะใบที่บอก (จุดพิมพ์ใน ../pick/) → {n: กี่แผ่น, ids: Set ใบที่ออกจริง} คนเรียกจดเองว่าพิมพ์แล้ว · warm([ใบ]) เปิด PDF รอไว้ก่อน ยิงแล้วออกทันที}
 * พิมพ์แล้วจดในฐาน (scan_print) เครื่องอื่นเห็นว่าใบไหนพิมพ์แล้ว ลายนิ้วมือของในใบเปลี่ยน = บอกให้พิมพ์ใหม่ · KEX ที่ยังไม่ได้วาง PDF พิมพ์จากเว็บ KEX · JST มีป้ายของระบบบริษัทแล้ว ไม่พิมพ์
 * ใบ Best / KEX: ดึง PDF จริงจากฐาน ทับรายการของในเครื่องนี้ (scan-tag.js) เลข Tracking อ่านจากหน้านั้นเอง ใบกับของไม่มีทางสลับกัน
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, D = G.document, $ = (id) => D.getElementById(id), root = D.documentElement, { esc, btn, ic } = G.OrdBase;
  const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js', TEAMS = ['Checker', 'Outbound', 'Transport'], SET = 'wms:team:truck:set', PAPER = { tall: ['100mm 150mm', 0], wide: ['150mm 100mm', 0], a4: ['A4', 9] };

  function create(A, o) {
    const R = G.TruckRead, P = G.TruckDocs, B = G.BiDocs, T = G.ScanTag, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const set = Object.assign({ paper: 'wide', bed: true, gift: true, teams: TEAMS.slice(), sign: true }, (() => { try { const v = JSON.parse(G.localStorage.getItem(SET)); if (v && v.v !== 2) delete v.paper; return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } })(), { v: 2 }), keep = () => { try { G.localStorage.setItem(SET, JSON.stringify(set)); } catch (e) { /* จำไม่ได้ก็ใช้ค่าเริ่มต้น */ } };
    let p = null, busy = '', last = null, lib = null, memo = null; const pdf = new Map(), frames = [];

    /* ══ ข้อมูลที่ใบใช้ ══ */
    /** ของบนป้ายกับใบคุมเอาจากใบที่น้องยิงจริงเสมอ (ไฟล์แก้ของทีหลัง ป้ายต้องไม่ค้างของเก่า) · ผู้รับ เวลานัด คัน เอาจากไฟล์รถ · ไม่มีไฟล์รถ = เว้นช่องลูกค้าไว้ */
    function van(x) {
      const l = x.L.filter((u) => !C.dead(u)), it = (i) => paperOf(i, name(i.s)), beds = l.filter((u) => /#T\d+$/.test(u.id)).sort((a, b) => +/\d+$/.exec(a.id)[0] - +/\d+$/.exec(b.id)[0]).map((u) => Object.assign(it(u.items[0]), { q: 1 })).reduce((a, x) => { const y = a[a.length - 1]; if (y && y.s === x.s && y.n === x.n && (y.qa || '') === (x.qa || '')) y.q++; else a.push(x); return a; }, []), gifts = l.filter((u) => /#TG$/.test(u.id)).reduce((a, u) => a.concat(u.items.map(it)), []), own = beds.length + gifts.length > 0;
      if (!x.d || !x.d.p) return { p: [{ n: R.carsOf(x.truck), i: 0, s: { cust: '', addr: '', phones: [], times: [], pays: [], cards: [], notes: [] }, u: { so: x.so, sup: '', jst: false, plat: '', beds, gifts } }] };
      if (!own || x.d.p.length > 1) return x.d; const p1 = x.d.p[0]; return { p: [Object.assign({}, p1, { u: Object.assign({}, p1.u, { beds, gifts }) })] };
    }
    const name = (s) => { s = C.plain(s); return A.db.P[s] ? A.db.P[s].n : s; };
    /** ของในใบ → ที่พิมพ์บนกระดาษ: รหัสจริง + ธง qa (ในฐานคือรหัส#QA / #RT) */
    const paperOf = (i, n) => { const s = C.plain(i.s); return Object.assign({ s: C.bare(s) ? '' : s, n, q: i.q }, C.src(i.s) ? { qa: G.ScanRead.flagOf(i.s) } : {}); };
    /** ทุกคันของวันที่ดูอยู่ รวม JST (ของขึ้นรถคันเดียวกัน) */
    function trucks() { const l = o.list().filter((x) => x.car === O.VAN && (x.live || x.st === 'erp') && (x.L.length || x.d)); if (memo && memo.v === A.view() && memo.d === o.day()) return memo.r; const r = R.build(R.join(l.map(van)), { day: o.day() }); memo = { v: A.view(), d: o.day(), r }; return r; }
    const vans = () => { const m = {}; trucks().trucks.forEach((t) => { m[t.key] = t; }); return m; }, vk = (w, t) => w + ':' + o.day() + ':' + String(t.key).slice(0, 90), vsig = (w, t) => R.sig(w === 'line' ? R.line(t, o.day()) : t.stops);
    function was(w, t) { const x = A.prints.get(vk(w, t)); return x && x.s ? [C.hm(x.at), x.s === vsig(w, t)] : ''; }
    /** ออเดอร์ → หน้าตาที่ BiDocs ใช้ */
    const bi = (x) => { const d = x.d || {}; return { o: x, u: { so: x.so, con: x.con || '', cust: d.cust || '', phones: d.phones || [], addr: d.addr || '', cod: d.cod || 0, notes: d.notes || [] }, p: { n: x.bx.length, box: x.bx.map((b) => b.items.map((i) => Object.assign(paperOf(i, i.n), { bed: G.ScanRead.bed(i.n) }))), z: x.bx.map((b) => b.z || ''), no: x.bx.map((b) => G.OrdEdit.num(b.u.id)) } }; };      // no = เลขกล่องใน QR: แก้ออเดอร์แล้วกล่องกลางหาย เลขบนใบยังต้องตรงกับใบในระบบ
    /** ป้ายรถบริษัทของออเดอร์ที่เลือก → [{x: ป้าย, id: เลขใบ, o}] */
    function vlabels(l, kinds) { const by = new Map(l.map((x) => [x.so, x])), nth = (x) => { const o1 = by.get(C.up(x.so)), b = o1.bx.filter((v) => /#T\d+$/.test(v.u.id))[x.i - 1]; return b ? b.u.id : C.up(x.so) + '#T' + x.i; }; return R.labels(trucks().groups).filter((x) => by.has(C.up(x.so)) && kinds[x.kind]).map((x) => ({ x, o: by.get(C.up(x.so)), id: x.kind === 'bed' ? nth(x) : C.up(x.so) + '#TG' })); }
    const marks = (l, ids) => l.reduce((a, x) => a.concat(x.bx.map((b, i) => ({ k: 'lab:' + b.u.id, s: O.sig(x, b, i) })).filter((m, i) => !ids || ids.has(x.bx[i].u.id))), []);

    /* ══ ถามก่อนพิมพ์ ══ */
    function sort1(l) {
      const g = { best: [], kx: [], bi: [], van: [], kex: [], pdf: [], poor: [], again: [], off: [], jst: [] };
      l.forEach((x) => {
        if (x.st === 'erp') { g.jst.push(x); return; } if (!x.live || !x.lab.k) { g.off.push(x); return; } if (x.lab.k === 'web') { g.kex.push(x); return; } if (x.lab.k === 'pdf') { g.pdf.push(x); return; }
        if (x.car === 'Best' || x.car === 'KEX' ? !A.can.best : x.car === O.BI ? !A.can.bi : !A.can.van) { g.off.push(x); return; }
        if (x.lab.k === 'size' || x.lab.k === 'addr') { g.poor.push(x); if (!p || !p.poor) return; } if (x.lab.k === 'ok') g.again.push(x); g[x.car === 'Best' ? 'best' : x.car === 'KEX' ? 'kx' : x.car === O.BI ? 'bi' : 'van'].push(x);
      }); return g;
    }
    function ask(l, whole) { p = { l: l.map((x) => x.k), poor: false, whole: !!whole, no: {} }; draw(true); }
    const mine = () => { const M = A.view().by; return p.l.map((k) => M.get(k)).filter(Boolean); };
    function count() {
      const g = sort1(mine()), beds = vlabels(g.van, { bed: true }), gifts = vlabels(g.van, { gift: true }), vs = trucks().trucks, sos = new Set(mine().filter((x) => x.car === O.VAN && (x.live || x.st === 'erp')).map((x) => x.so)), ts = vs.filter((t) => t.stops.some((s) => s.orders.some((u) => sos.has(C.up(u.so)))));
      return { g, beds, gifts, ts: A.can.van ? ts : [], best: g.best.reduce((a, x) => a + x.bx.length, 0), kx: g.kx.reduce((a, x) => x.bx.reduce((n, b) => n + b.pn, a), 0), bi: g.bi.reduce((a, x) => a + x.bx.length, 0), slip: A.can.bi ? mine().filter((x) => x.car === O.BI && x.live && x.bx.length && x.st !== 'stop') : [] };
    }
    const ck = (k, t, n, on) => (n ? '<label><input type="checkbox" data-a="pck" data-k="' + k + '"' + (on ? ' checked' : '') + '><span>' + t + '</span><b class="num">' + n + '</b></label>' : ''), chip = (a, k, on, t) => '<button type="button" class="btn sm" data-a="' + a + '" data-k="' + k + '" aria-pressed="' + on + '">' + t + '</button>';
    const pick = (c) => ({ best: p.no.best ? 0 : c.best, kx: p.no.kx ? 0 : c.kx, bi: p.no.bi ? 0 : c.bi, bed: set.bed ? c.beds.length : 0, gift: set.gift ? c.gifts.length : 0 });
    function draw(open) {
      if (!p || (!open && !$('dlg').open)) return; const c = count(), g = c.g, v = pick(c), n = v.best + v.kx + v.bi + v.bed + v.gift, slip = c.slip.length && !p.no.slip, a4 = (slip ? 1 : 0) + (c.ts.length && !p.no.job ? c.ts.length * (set.teams.length || 1) : 0) + (c.ts.length && set.sign ? c.ts.length : 0), some = c.best + c.kx + c.bi + c.beds.length + c.gifts.length;
      const h = '<div class="pr"><div><h3>สติกเกอร์ 100×150</h3>' + ck('kx', 'KEX มีรายการของในใบ', c.kx, !p.no.kx) + ck('best', 'Best มีรายการของในใบ', c.best, !p.no.best) + ck('bi', 'Business Idea กล่องละใบ', c.bi, !p.no.bi) + ck('bed', 'รถบริษัท สินค้า ชิ้นละใบ', c.beds.length, set.bed) + ck('gift', 'รถบริษัท ของแถม', c.gifts.length, set.gift) +
        (c.beds.length + c.gifts.length ? '<div class="row mu" style="font-size:13px">กระดาษรถบริษัท ' + chip('ppap', 'wide', set.paper === 'wide', '150×100 แบบเดิม') + chip('ppap', 'tall', set.paper === 'tall', '100×150') + '</div>' : '') + (some ? '<button type="button" class="btn pri" data-a="pgo"' + (n && !busy ? '' : ' disabled') + ' autofocus>' + (busy || 'พิมพ์ ' + n + ' ใบ') + '</button>' : '<p class="mu">ชุดนี้ไม่มีสติกเกอร์ที่พิมพ์ได้</p>') + '</div>' +
        '<div><h3>กระดาษ A4</h3>' + ck('slip', 'ใบส่งมอบ Business Idea', c.slip.length ? c.slip.length + ' ออเดอร์' : 0, !p.no.slip) + ck('job', 'ใบคุมรถ (ใบนำส่งสินค้า)', c.ts.length ? c.ts.length + ' คัน' : 0, !p.no.job) + (c.ts.length && !p.no.job ? '<div class="row" style="padding-left:26px">' + TEAMS.map((x) => chip('pteam', x, set.teams.includes(x), x)).join('') + '</div>' : '') + ck('sign', 'ใบเซ็นรับ', c.ts.length ? c.ts.length + ' คัน' : 0, set.sign) +
        (c.slip.length || c.ts.length ? '<button type="button" class="btn" data-a="pa4"' + (a4 && !busy ? '' : ' disabled') + '>พิมพ์ A4</button>' : '<p class="mu">ชุดนี้ไม่มีใบ A4</p>') + '</div></div>' +
        (g.poor.length ? '<div class="strip wr" style="margin-top:12px"><span><b>ข้อมูลไม่ครบ ' + g.poor.length + ' ออเดอร์</b> ' + esc(g.poor.slice(0, 4).map((x) => x.so).join(', ')) + (g.poor.length > 4 ? ' …' : '') + '</span>' + btn('ppoor', p.poor ? 'ไม่พิมพ์ชุดนี้' : 'พิมพ์ด้วย เว้นช่องให้เขียน') + '</div>' : '') + (g.pdf.length ? '<div class="strip wr" style="margin-top:12px"><span><b>รอ PDF จาก ' + O.pdfCars(g.pdf) + ' ' + g.pdf.length + ' ออเดอร์</b> วางที่หน้าวางไฟล์</span>' + btn('pcopy', 'คัดลอกเลขไปทวง') + '</div>' : '') +
        '<p class="mu" style="margin:12px 0 0;font-size:13px">' + [g.again.length ? 'พิมพ์ไปแล้ว ' + g.again.length + ' ออเดอร์ จะพิมพ์ซ้ำ' : '', g.kex.length ? 'KEX ' + g.kex.length + ' ออเดอร์ ยังไม่มี PDF · วาง PDF ที่หน้าวางไฟล์ จะได้ใบที่มีรายการของ หรือพิมพ์จากเว็บ KEX แบบเดิม' : '', g.jst.length ? 'JST ' + g.jst.length + ' ออเดอร์ มีป้ายของระบบบริษัทแล้ว' : '', g.off.length ? 'ยกเลิก เลื่อน หรือหยุดไว้ ' + g.off.length + ' ออเดอร์ ไม่พิมพ์' : ''].filter(Boolean).join('<br>') + '</p>';
      A.dlg('พิมพ์ ' + mine().length + ' ออเดอร์', h);
    }

    /* ══ ส่งเข้าเครื่องพิมพ์ ══ */
    const qrs = () => lib || (lib = new Promise((ok, no) => { if (G.QRCode) { ok(); return; } const s = D.createElement('script'); s.src = QR_LIB; s.crossOrigin = 'anonymous'; s.onload = () => ok(); s.onerror = () => { lib = null; no(new Error('โหลดตัวทำ QR ไม่ได้ เช็กเน็ตแล้วลองใหม่')); }; D.head.append(s); }));
    const qr = (() => { const m = {}; return (t) => m[t] || (m[t] = P.qr(t)); })(), fit = (e) => { P.fit(e); return e.querySelector('.tk-lb.bi') ? B.fit(e) : e.querySelectorAll('.tk-lb').length; };
    /** หน้าพิมพ์ 1 ชุด (กระดาษเดียวกัน) จบเมื่อปิดหน้าพิมพ์ */
    function sheet(html, paper) {
      return new Promise((ok) => {
        const e = $('o-print'), z = PAPER[paper]; $('o-page').textContent = '@media print{@page{size:' + z[0] + ';margin:' + z[1] + 'mm}}'; e.className = 'tk-print tk-fit ' + paper; e.innerHTML = html; const n = paper === 'a4' ? 0 : fit(e); e.className = 'tk-print ' + paper; root.dataset.sheet = 'tk';
        let on = true; const end = () => { if (!on) return; on = false; G.removeEventListener('afterprint', end); delete root.dataset.sheet; $('o-page').textContent = ''; e.innerHTML = ''; ok(n); }; G.addEventListener('afterprint', end); setTimeout(end, 12e4); G.print();
      });
    }
    const has = (c, car) => (A.db.code.get(c) || []).some((u) => u.code === c && u.car === (car || 'Best'));
    async function load(ids, tell) { for (const id of ids) if (!pdf.has(id)) { if (tell) tell('กำลังเปิด PDF ใบปะหน้า'); const r = await A.api.opdf({ op: 'get', id }, 0), s = G.atob(r.b), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); pdf.set(id, { b, pages: await T.open(b.slice(), has) }); } }
    const warm = (l) => { const pg = A.view().page; return load(Array.from(new Set(l.reduce((a, u) => a.concat((O.sheets(pg.get(C.up(u.code))) || []).map((w) => w.id)), [])))); };
    /** ใบของ Best / KEX ที่มีรายการของ · KEX หลายกล่อง: แบ่งของให้ทีละใบ แบ่งไม่ได้ชัด ๆ พิมพ์รายการทั้งหมดทุกใบ */
    async function tags(l, tell, only) {
      const pg = A.view().page, of = (u) => O.sheets(pg.get(C.up(u.code))) || [], use = (x) => x.use.filter((u) => !only || only.has(u.id)), got = new Set(), ids = Array.from(new Set(l.reduce((a, x) => a.concat(use(x).reduce((b, u) => b.concat(of(u).map((w) => w.id)), [])), [])));
      await load(ids, tell);
      const jobs = l.reduce((a, x) => a.concat(use(x).reduce((b, u) => {
        const ws = of(u), items = u.items.map((i) => Object.assign(paperOf(i, name(i.s)), { s: G.ScanView.cd(i.s) })), each = T.split(items, ws.length, (i) => G.ScanRead.bed(i.n));
        ws.forEach((w, i) => { const f = pdf.get(w.id), page = f && f.pages.find((y) => C.up(y.code || '') === C.up(u.code) && (w.p.k !== 'KEX' || y.n === w.p.n)); if (page) got.add(u.id); if (page) b.push({ bytes: f.b, page, items: each ? each[i] : items, part: !!each, so: u.so !== u.code ? u.so : '', sum: C.need(u) }); }); return b;
      }, [])), []);
      if (!jobs.length) throw new Error('หาใบปะหน้าในไฟล์ PDF ไม่เจอ วางไฟล์ใหม่ที่หน้าวางไฟล์'); return Object.assign(await T.make(jobs, tell ? (n, all) => tell('กำลังทำใบ ' + n + '/' + all) : null), { ids: got });
    }
    /** ส่ง PDF เข้าหน้าพิมพ์ จบเมื่อสั่งไปแล้ว · เก็บสองใบก่อนหน้าไว้ก่อน เครื่องพิมพ์อาจยังดึงของอยู่ตอนใบถัดไปมา */
    const send = (url) => new Promise((ok) => {
      const f = D.createElement('iframe'); frames.push(f); while (frames.length > 3) frames.shift().remove(); f.title = 'ใบที่จะพิมพ์'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
      f.onload = () => setTimeout(() => { if (!f.isConnected) { ok(); return; } try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { A.toast('เปิดหน้าพิมพ์ไม่ได้ กด เปิด PDF แล้วพิมพ์จากหน้านั้น', null, true); } ok(); }, 400); f.src = url; D.body.append(f);
    });
    /** จดว่าพิมพ์แล้ว ได้ของเดิมไว้ย้อน */
    async function mark(l, t, url, n) {
      const old = l.map((m) => ({ k: m.k, s: (A.prints.get(m.k) || {}).s || '' })); if (last && last.url && last.url !== url) G.URL.revokeObjectURL(last.url); last = { t, url: url || '', old, n }; o.done();
      for (let i = 0; i < l.length; i += 900) if (!await A.run((api, rev) => api.omark(l.slice(i, i + 900), rev))) return; A.stale(); o.done();
    }
    /** ทำใบให้ครบก่อน แล้วค่อยส่งเข้าหน้าพิมพ์ทีละกระดาษ · j = {tg: ออเดอร์ KEX / Best, bi: ออเดอร์ Business Idea, vl: ป้ายรถบริษัท, ids: เฉพาะใบเหล่านี้} · ready() = ทำเสร็จ กำลังจะพิมพ์ → {n: กี่แผ่น, url, ids} */
    async function out(j, say, ready) {
      const on = (id) => !j.ids || j.ids.has(id), got = new Set(), cars = vans(); if (j.bi.length || j.vl.length) await qrs(); const made = j.tg.length ? await tags(j.tg, say, j.ids) : null; let url = '', n = 0;
      const bh = j.bi.map((x) => { const { u, p: q } = bi(x); return q.box.map((_, i) => { if (!on(x.bx[i].u.id)) return ''; got.add(x.bx[i].u.id); n++; return B.label(u, q, i + 1, { day: o.day(), qr }); }).join(''); }).join(''), vh = j.vl.map((x, i) => { got.add(x.id); n++; return P.label(x.x, { day: o.day(), cars, qr, no: i + 1 }); }).join(''); if (ready) ready();
      if (vh && set.paper === 'wide') { if (bh) await sheet(bh, 'tall'); await sheet(vh, 'wide'); } else if (bh || vh) await sheet(bh + vh, 'tall');
      if (made) { url = G.URL.createObjectURL(new G.Blob([made.bytes], { type: 'application/pdf' })); if (bh || vh) await wait(300); await send(url); n += made.sheets; made.ids.forEach((i) => got.add(i)); }
      return { n, url, ids: got };
    }
    async function labels(l, say) { const seq = l.map((x) => x.u.id), ids = new Set(seq), os = Array.from(new Set(l.map((x) => x.o))), of = (c) => os.filter((x) => x.car === c), r = await out({ tg: of('KEX').concat(of('Best')), bi: of(O.BI), vl: vlabels(of(O.VAN), { bed: true, gift: true }).filter((x) => ids.has(x.id)).sort((a, b) => seq.indexOf(a.id) - seq.indexOf(b.id)), ids }, say); if (r.url) setTimeout(() => G.URL.revokeObjectURL(r.url), 6e5); return r; }
    async function go() {
      if (busy || !p) return; const c = count(), g = c.g, v = pick(c), say = (t) => { busy = t; draw(); }, M = [], t = [];
      try {
        say('กำลังทำใบ'); const vl = c.beds.filter(() => set.bed).concat(c.gifts.filter(() => set.gift)), order = R.labels(trucks().groups).map((x) => C.up(x.so) + (x.kind === 'bed' ? '#T' + x.i : '#TG')); vl.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        const tg = (v.kx ? g.kx : []).concat(v.best ? g.best : []), bl = v.bi ? g.bi : [], r = await out({ tg, bi: bl, vl }, say, () => { busy = ''; A.shut(); });
        M.push.apply(M, marks(tg)); if (v.kx) t.push('KEX ' + v.kx); if (v.best) t.push('Best ' + v.best);
        if (bl.length) { M.push.apply(M, marks(bl)); t.push('Business Idea ' + v.bi); } if (vl.length) { M.push.apply(M, marks(g.van, new Set(vl.map((x) => x.id)))); t.push('รถบริษัท ' + vl.length); }
        await mark(M, 'ส่งไปหน้าพิมพ์แล้ว ' + r.n + ' ใบ (' + t.join(' · ') + ')', r.url, r.n);
      } catch (e) { busy = ''; if ($('dlg').open) draw(); A.toast(A.fail(e), null, true); }
    }
    async function a4() {
      if (busy || !p) return; const c = count(), M = [], t = []; let h = '';
      if (c.slip.length && !p.no.slip) { const l = c.slip.map(bi); h += B.slip(l, { day: o.day() }); M.push({ k: 'slip:' + o.day(), s: R.sig(l.map((x) => [x.u.so, x.p.n])) }); t.push('ใบส่งมอบ Business Idea'); }
      if (c.ts.length && !p.no.job) { h += (set.teams.length ? set.teams : ['']).map((team) => c.ts.map((x) => P.job(x, { day: o.day(), team })).join('')).join(''); c.ts.forEach((x) => M.push({ k: vk('job', x), s: vsig('job', x) })); t.push('ใบคุม ' + c.ts.length + ' คัน'); }
      if (c.ts.length && set.sign) { h += c.ts.map((x) => P.sign(x, { day: o.day() })).join(''); c.ts.forEach((x) => M.push({ k: vk('sign', x), s: vsig('sign', x) })); t.push('ใบเซ็นรับ ' + c.ts.length + ' คัน'); }
      if (!h) return; A.shut(); await sheet(h, 'a4'); await mark(M, 'ส่งไปหน้าพิมพ์แล้ว A4 ' + t.join(' · '), '', 0);
    }

    /* ══ ดูใบก่อนพิมพ์ (อยู่นอกกรอบ .od สไตล์ของหน้าไม่ปนกับกระดาษ) ══ */
    const see = $('o-see'), show = (t, h) => { see.innerHTML = '<div class="h"><h2>' + t + '</h2><button type="button" class="btn sm" data-a="seex">ปิด</button></div><div class="tk-see ' + (h.wide ? 'wide' : 'tall') + '">' + h.html + '</div>'; if (!see.open) see.showModal(); return see.querySelector('.tk-see'); };
    async function look(x) {
      try {
        if (x.car === 'Best' || x.car === 'KEX') { const e = show('ใบ ' + esc(x.so), { html: 'กำลังวาดใบ' }), l = await T.show((await tags([x])).bytes, 760); if (!see.open) return; e.textContent = ''; l.forEach((y, i) => { y.setAttribute('role', 'img'); y.setAttribute('aria-label', 'แผ่น ' + (i + 1)); e.append(y); }); return; }
        await qrs(); if (x.car === O.BI) { const { u, p: q } = bi(x); fit(show('ป้าย ' + esc(x.so), { html: q.box.map((_, i) => B.label(u, q, i + 1, { day: o.day(), qr })).join('') })); return; }
        const cars = vans(), l = vlabels([x], { bed: true, gift: true }); if (!l.length) { A.toast('ออเดอร์นี้ไม่มีป้ายที่ต้องพิมพ์'); return; } fit(show('ป้าย ' + esc(x.so), { wide: set.paper === 'wide', html: l.map((y) => P.label(y.x, { day: o.day(), cars, qr })).join('') }));
      } catch (e) { if (see.open) see.close(); A.toast(A.fail(e), null, true); }
    }
    const paper = (t) => show(esc(t.say + ' ' + t.who), { html: '<div class="pg">' + P.job(t, { day: o.day(), team: '' }) + '</div><div class="pg">' + P.sign(t, { day: o.day() }) + '</div>' });
    see.addEventListener('click', (e) => { if (e.target === see || (e.target.closest && e.target.closest('[data-a=seex]'))) see.close(); });

    /* ══ แจ้งงานคนรถ ══ */
    async function told(t) { if (!await A.copy(R.line(t, o.day()), 'คัดลอก ' + t.say + ' แล้ว วางใน LINE ได้เลย')) return false; await A.run((api, rev) => api.omark([{ k: vk('line', t), s: vsig('line', t) }], rev)); o.done(); return true; }

    const act = {
      pck: (d) => { if (d.k === 'bed' || d.k === 'gift' || d.k === 'sign') { set[d.k] = !set[d.k]; keep(); } else p.no[d.k] = !p.no[d.k]; draw(); }, ppap: (d) => { set.paper = d.k; keep(); draw(); }, pteam: (d) => { set.teams = TEAMS.filter((x) => (x === d.k) !== set.teams.includes(x)); keep(); draw(); }, ppoor: () => { p.poor = !p.poor; draw(); },
      pcopy: () => A.copy(O.ask(sort1(mine()).pdf)), pgo: go, pa4: a4,
      lasto: () => { if (last && last.url) G.open(last.url, '_blank', 'noopener'); }, lastx: () => { last = null; o.done(); }, lastu: async () => { const l = last; if (!l || !l.old.length) return; if (await A.run((api, rev) => api.omark(l.old, rev), 'คืนแล้ว ยังไม่นับว่าพิมพ์')) { last = null; A.stale(); o.done(); } },
    };
    const strip = () => (last ? '<div class="strip ok"><span>' + esc(last.t) + '</span>' + (last.url ? btn('lasto', 'เปิด PDF') : '') + btn('lastu', 'ยังไม่ได้พิมพ์') + '<button type="button" class="x" data-a="lastx" aria-label="ปิดแถบนี้">' + ic('x') + '</button></div>' : '');
    return { ask, act, look, labels, warm, paper, vans, van: (t) => ({ job: was('job', t), sign: was('sign', t), line: was('line', t) }), dOf: van, slip: () => { const x = A.prints.get('slip:' + o.day()); return x && x.s ? C.hm(x.at) : ''; }, line: (t) => R.line(t, o.day()), told, last: strip, issues: () => trucks().issues, draw };
  }

  G.OrdDocs = { create };
})(window);
