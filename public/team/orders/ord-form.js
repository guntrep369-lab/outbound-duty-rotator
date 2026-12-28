/**
 * @file ord-form.js — หน้าแก้ออเดอร์ในแผ่นรายละเอียด: ของ กล่อง รถ ผู้รับ แก้ที่เดียว บันทึกครั้งเดียว · ย้ายรถทีละหลายออเดอร์ · กติกาอยู่ที่ ord-edit.js
 *
 * OrdForm.create(A, {by(k): ออเดอร์, dOf, paint(), list(): ออเดอร์ทั้งหมด}) → {on(k), html(), mount(), open(k, ช่องที่ให้เริ่ม: z | addr | phones), leave(): ปิดได้ไหม (แก้ค้างอยู่ = ไม่ปิด), size(o, ขนาด), askMove(ออเดอร์, คันเดิม), act, input(e), change(ช่อง), submit(ฟอร์ม)}
 * ใครแก้อะไรระหว่างที่เปิดค้างไว้ ค่าในช่องที่เราไม่ได้แตะตามของใหม่ให้เอง (E.merge) · ฐานตอบ P0409 = มีคนแก้ก่อน ดึงของใหม่มาแล้วลองให้เอง ถ้าเรื่องเดียวกันชนกันค่อยถามคน
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, E = G.OrdEdit, V = G.ScanView, D = G.document, $ = (id) => D.getElementById(id), { esc, btn, ic } = G.OrdBase;
  const CLASH = 'มีคนเพิ่งเปลี่ยนออเดอร์นี้ ดูบรรทัด จะเปลี่ยน อีกครั้งแล้วกดบันทึก', LEFT = 'ยังไม่ได้บันทึก กด บันทึก หรือ ไม่แก้แล้ว';

  function create(A, o) {
    const H = { name: (s) => V.nm(A.db, s), dOf: o.dOf }; let W = null, job = null;                 // W = {k, F0 ตอนเริ่ม, F ในช่อง, ok, v: วาดช่องผู้รับใหม่, own: จุดที่พิมพ์ชื่อรถเอง, busy, focus}
    const me = () => o.by(W.k), copy = (x) => JSON.parse(JSON.stringify(x)), fleet = (x) => E.cars(o.list(), x.day), same = (a, b) => a.map((x) => x.key).slice().sort().join() === b.map((x) => x.key).slice().sort().join();
    const fresh = (x) => { const F = E.form(x, H); F.L.forEach((r) => { r.w = r.q; }); return F; }, dirty = () => { const x = W && me(); return !!x && (E.plan(x, W.F, H).say.length > 0 || E.plan(x, W.F, H).bad !== ''); };

    /* ══ วาด ══ */
    const set = (id, h) => { const e = $(id); if (!e || e.odH === h) return false; const f = D.activeElement, d = f && e.contains(f) ? f.dataset : null; e.odH = h; e.innerHTML = h; if (d) { const n = Array.from(e.querySelectorAll('button,select,input')).find((b) => Object.keys(d).length && Object.keys(d).every((k) => b.dataset[k] === d[k])); if (n) n.focus(); } return true; };
    function html() {
      const x = me(), k = W.ok, van = x.car === O.VAN, bi = x.car === O.BI;
      return '<div class="dr" role="dialog" aria-label="แก้ออเดอร์ ' + esc(x.so) + '"><header><div><span class="c">' + esc(x.so) + '</span><br><span class="mu">แก้ออเดอร์ ' + esc(x.car) + '</span></div><button type="button" class="x" data-a="shut" aria-label="ปิด">' + ic('x') + '</button></header><p class="en wr" id="o-en" hidden></p>' +
        '<section><h3>ของ</h3><div class="ei" id="o-ei"></div>' + (k.items ? '<label class="f"><span>เพิ่มของ</span><input class="inp" id="o-eq" type="search" autocomplete="off" placeholder="พิมพ์ชื่อหรือรหัส"></label><div class="pl" id="o-eh"></div>' : '<p class="mu">' + esc(k.why) + '</p>') + '</section>' + (bi && k.items ? '<section><h3>ขนาดกล่อง</h3><div id="o-ez"></div></section>' : '') +
        '<section><h3>' + (van ? 'รถและผู้รับ' : 'ผู้รับ') + '</h3>' + (k.who ? '<div id="o-er"></div>' : '<p class="mu">ที่อยู่อยู่บนใบของ ' + esc(x.car) + ' แก้ที่เว็บ ' + esc(x.car) + ' แล้วพิมพ์ใบใหม่</p>') + '</section>' +
        '<div class="fd"><p id="o-ed" role="status"></p><p class="bad" id="o-ee" role="alert"></p><div class="row"><button type="button" class="btn big pri" id="o-es" data-a="esave">บันทึก</button>' + btn('eno', 'ไม่แก้แล้ว', '', 'big') + '</div></div></div>';
    }
    /** กล่องที่เลือกได้ของออเดอร์นี้ → [ข้อความ] · รถบริษัท / มีใบเดียวเพิ่มไม่ได้ = ไม่ต้องเลือก */
    function slots(x) {
      if (x.car === O.VAN) return []; const u = E.slots(x), say = (v, i) => 'กล่อง ' + (i + 1) + (v && v.st === 'done' ? ' แพ็กแล้ว' : ''); if (x.car !== O.BI) return u.length > 1 ? u.map(say) : [];
      const top = Math.max.apply(null, [u.length].concat(W.F.L.filter((r) => r.q).map((r) => r.b))); return Array.from({ length: Math.min(top + 1, 12) }, (_, i) => say(u[i], i));
    }
    function items(x) {
      const B = slots(x); return W.F.L.map((r, i) => {
        const d = ' data-i="' + i + '"', on = C.src(r.s), n = esc(on ? H.name(C.plain(r.s)) : r.n), cd = C.bare(r.s) ? '' : V.cd(r.s); if (!W.ok.items) return '<div class="r"><span class="nm">' + n + (on ? ' <em class="qa">เบิก ' + C.srcn(r.s) + '</em>' : '') + (cd ? '<small class="c">' + esc(cd) + '</small>' : '') + '</span><b>×' + r.q + '</b></div>';
        return '<div class="r' + (r.q ? '' : ' x0') + '"><span class="nm">' + n + '<small><span class="c">' + esc(cd) + '</span>' + (r.w ? '' : ' <b class="ok">เพิ่มใหม่</b>') + '</small></span>' + (!r.q ? btn('eq', 'เอากลับ', d + ' data-d="9"') : btn('eq', '−', d + ' data-d="-1" aria-label="ลด ' + n + '"', 'sm sq') + '<b class="num">' + r.q + '</b>' + btn('eq', '+', d + ' data-d="1" aria-label="เพิ่ม ' + n + '"', 'sm sq') + '<button type="button" class="x" data-a="eq"' + d + ' data-d="0" aria-label="เอา ' + n + ' ออก">' + ic('x') + '</button>') +
          (r.q ? '<span class="bb">' + (B.length ? '<select class="inp" data-eb="' + i + '" aria-label="กล่องของ ' + n + '">' + B.map((t, j) => '<option value="' + (j + 1) + '"' + (r.b === j + 1 ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' + (r.q > 1 ? btn('ecut', 'แยก 1 ชิ้น', d) : '') : '') +
            '<span class="sr"><small class="mu">เบิกจาก</small><span class="seg two" role="group" aria-label="' + n + ' เบิกจากไหน">' + [''].concat(Object.keys(C.SRC)).map((k) => '<button type="button" data-a="efrom"' + d + ' data-v="' + k + '" aria-pressed="' + (on === k) + '">' + (C.SRC[k] || 'ของใหม่') + '</button>').join('') + '</span></span>' + (r.q > 1 && on ? btn('eone', C.SRC[on] + ' แค่ 1 ชิ้น', d + ' aria-label="' + n + ' เบิกจาก ' + C.SRC[on] + ' แค่ 1 ชิ้น"') : '') + '</span>' : '') + '</div>';
      }).join('');
    }
    function sizes() {
      const L = W.F.L.filter((r) => r.q), n = Math.max.apply(null, [0].concat(L.map((r) => r.b)));
      return Array.from({ length: n }, (_, j) => { const l = L.filter((r) => r.b === j + 1); return !l.length ? '' : '<div class="row"><b class="gn">กล่อง ' + (j + 1) + '</b>' + (l.some((r) => !G.ScanRead.bed(r.n)) ? '<span class="seg zz" role="group" aria-label="ขนาดกล่อง ' + (j + 1) + '">' + A.cartons().map((z) => '<button type="button" data-a="ez" data-i="' + j + '" data-z="' + esc(z) + '" aria-pressed="' + (W.F.z[j] === z) + '">' + esc(z) + '</button>').join('') + '</span>' : '<span class="mu">ที่นอน ไม่ต้องใส่กล่อง</span>') + '</div>'; }).join('');
    }
    function who(x) {
      const cars = W.F.T.length ? fleet(x) : [], n = W.F.S.length, f = (i, k, t, more) => '<label class="f"><span>' + t + '</span>' + (more === 'area' ? '<textarea class="inp" rows="3" data-ef="' + k + '" data-i="' + i + '">' + esc(W.F.S[i][k]) + '</textarea>' : '<input class="inp" autocomplete="off" data-ef="' + k + '" data-i="' + i + '" value="' + esc(W.F.S[i][k]) + '"' + (more || '') + '>') + '</label>';
      const car = (i) => { const now = W.F.T[i], own = W.own[i] !== undefined, L = cars.slice(); if (now.length && !own && !L.some((c) => same([c], now))) L.unshift({ key: '=', cur: true, say: E.show(now), who: '', n: 0 }); return '<label class="f"><span>รถ</span><select class="inp" data-et="' + i + '">' + L.map((c) => '<option value="' + esc(c.key) + '"' + (!own && (c.cur || same([c], now)) ? ' selected' : '') + '>' + esc(c.say + (c.who ? ' ' + c.who : '')) + '</option>').join('') + '<option value="+"' + (own ? ' selected' : '') + '>คันอื่น พิมพ์เอง</option></select></label>' + (own ? '<label class="f"><span>เลขคันและชื่อคนขับ</span><input class="inp" autocomplete="off" data-en="' + i + '" value="' + esc(W.own[i]) + '" placeholder="เช่น 24 ชื่อคนขับ"></label>' : ''); };
      return W.F.S.map((s, i) => (n > 1 ? '<h3 class="gap">จุดที่ ' + (i + 1) + '</h3>' : '') + (W.F.T.length ? '<div class="two">' + car(i) + f(i, 'times', 'เวลานัด') + '</div>' : '') + f(i, 'cust', 'ชื่อลูกค้า') + f(i, 'phones', 'เบอร์โทร หลายเบอร์คั่นด้วย /', ' inputmode="tel"') + f(i, 'addr', 'ที่อยู่', 'area') + (W.F.T.length ? '' : f(i, 'cod', 'เก็บเงินปลายทาง บาท', ' inputmode="numeric"')) + f(i, 'notes', 'หมายเหตุ')).join('');
    }
    function hits() {
      const e = $('o-eq'), q = e ? C.up(e.value).split(/\s+/).filter(Boolean) : [], K = G.OrdItem.of(A).known; if (!q.length) { set('o-eh', ''); return; }
      const l = Object.keys(K).filter((s) => !C.bare(s) && (!G.OrdItem.of(A).list || G.OrdItem.of(A).list[s])).map((s) => [s, K[s], C.up(s + ' ' + K[s])]).filter((r) => q.every((w) => r[2].includes(w))).sort((a, b) => b[0].startsWith(q[0]) - a[0].startsWith(q[0]) || a[1].localeCompare(b[1], 'th', { numeric: true }));
      set('o-eh', l.slice(0, 12).map((r) => '<button type="button" class="btn" data-a="eadd" data-s="' + esc(r[0]) + '"><span>+ ' + esc(r[1]) + '</span><small class="c mu">' + esc(r[0]) + '</small></button>').join('') + (l.length > 12 ? '<p class="mu">อีก ' + (l.length - 12) + ' รายการ พิมพ์ให้ละเอียดขึ้น</p>' : '') || '<p class="mu">ไม่มีในรายการสินค้า</p>');
    }
    function sum() {
      const x = me(), r = E.plan(x, W.F, H), e = $('o-ed'); if (!e) return r; const t = r.say.length ? 'จะเปลี่ยน: ' + r.say.join(' · ') : 'ยังไม่ได้เปลี่ยนอะไร'; if (e.textContent !== t) e.textContent = t; if (!W.stay) err(''); return r;
    }
    const err = (t) => { const e = $('o-ee'); if (e && e.textContent !== t) e.textContent = t; };
    function draw() { const x = me(); set('o-ei', items(x)); if (x.car === O.BI) set('o-ez', sizes()); sum(); }
    /** หลังวาดแผ่นทุกครั้ง: ของในออเดอร์เปลี่ยนระหว่างเปิดค้างไว้ → ช่องที่ยังไม่แตะตามของใหม่ */
    function mount() {
      if (!W || !$('o-ed')) return; const x = me(); if (!W.busy) { const F1 = fresh(x), m = E.merge(W.F0, F1, W.F); if (m.hit) { const was = dirty(); W.F0 = F1; W.F = m.F; W.v++; W.own = {}; if (was) W.stay = CLASH; } }
      W.ok = E.can(x); if (W.ok.who && W.drawn !== $('o-er')) { W.drawn = $('o-er'); W.shown = -1; } if (W.ok.who && W.shown !== W.v) { W.shown = W.v; const e = $('o-er'); e.odH = undefined; set('o-er', who(x)); }
      draw(); if (W.stay) err(W.stay); const n = $('o-en'), t = !W.ok.items ? '' : x.ok > 0 ? 'ออเดอร์นี้แพ็กแล้ว ถ้าแก้ของ หัวหน้าคลังจะเลือกว่าจะเปิดกล่องแก้หรือใช้กล่องเดิม' : x.busy ? 'คลังกำลังแพ็กออเดอร์นี้ ถ้าแก้ของ น้องต้องยิงใหม่ทั้งใบ' : ''; n.hidden = !t; if (n.textContent !== t) n.textContent = t;
      if (W.focus) { const f = W.focus; W.focus = ''; const e = f === 'z' ? D.querySelector('#o-ez button') : D.querySelector('#o-er [data-ef="' + f + '"]'); if (e) { e.scrollIntoView({ block: 'center' }); e.focus(); } }
    }

    /* ══ บันทึก ══ */
    /** make() คำนวณใหม่ทุกครั้งที่ดึงของล่าสุดมา → payload | null ไม่มีอะไรต้องส่งแล้ว | 'stop' ต้องให้คนดูก่อน → ok | same | stop | bad */
    async function send(make) {
      for (let i = 0; i < 4; i++) {
        const p = make(i); if (!p) return 'same'; if (p === 'stop') return 'stop';
        try { await A.y.run((api, rev) => api.oload(Object.assign({ edit: true, id: C.uid(), name: 'แก้ที่หน้าออเดอร์', labels: [], names: {}, ords: [] }, p), rev)); A.stale(); return 'ok'; } catch (e) { if (!e || e.code !== 'P0409' || i === 3) { A.toast(A.fail(e), null, true); return 'bad'; } await A.y.pull(); A.stale(); }
      }
      return 'bad';
    }
    const pack = (r) => ({ labels: r.labels, ords: [r.ord] });
    function told(k, r) { const x = o.by(k), items = r.items; if (x && x.need.some((n) => n.k === 'chg' || n.k === 'pull')) return A.lead ? 'บันทึกแล้ว ออเดอร์นี้แพ็กไปแล้ว ดูต่อที่ ติดอยู่' : 'บันทึกแล้ว เรื่องไปรอที่ ติดอยู่ ของหัวหน้าคลัง'; if (x && x.lab.k === 'old') return 'บันทึกแล้ว ใบเก่าใช้ไม่ได้ ต้องพิมพ์ใหม่'; return items ? 'บันทึกแล้ว น้องคลังเห็นของใหม่ทันที' : 'บันทึกแล้ว'; }
    async function save() {
      if (!W || W.busy) return; W.stay = ''; const k = W.k; let r = sum(); if (r.bad) { W.stay = r.bad; err(r.bad); const e = D.querySelector(r.at === 'addr' ? '#o-er [data-ef=addr]' : r.at === 'truck' ? '#o-er [data-en],#o-er [data-et]' : '#o-eq'); if (e) e.focus(); return; } if (!r.say.length) { W.stay = 'ยังไม่ได้เปลี่ยนอะไร'; err(W.stay); return; }
      W.busy = true; $('o-es').disabled = true; $('o-es').textContent = 'กำลังบันทึก';
      const got = await send((i) => { const x = o.by(k); if (!x) return 'stop'; if (i) { const F1 = fresh(x), m = E.merge(W.F0, F1, W.F); if (m.hit) { W.F0 = F1; W.F = m.F; W.v++; W.own = {}; if (E.plan(x, W.F, H).say.length) return 'stop'; } } r = E.plan(x, W.F, H); return r.say.length && !r.bad ? pack(r) : null; });
      W.busy = false; if ($('o-es')) { $('o-es').disabled = false; $('o-es').textContent = 'บันทึก'; } if (got === 'stop') W.stay = CLASH; if (got === 'ok' || got === 'same') { W = null; A.toast(got === 'ok' ? told(k, r) : 'บันทึกแล้ว'); } o.paint();
    }
    /** ปุ่มขนาดกล่องในแถวติดอยู่ */
    async function size(x, z) { const k = x.k; let r = null; const got = await send(() => { const y = o.by(k), F = E.form(y, H); y.bx.forEach((b, i) => { if (b.soft && !F.z[i]) F.z[i] = z; }); r = E.plan(y, F, H); return r.say.length && !r.bad ? pack(r) : null; }); if (got === 'ok') A.toast(x.so + ' ใส่กล่อง ' + z); o.paint(); }

    /* ══ ย้ายรถหลายออเดอร์ ══ */
    function askMove(l, from) {
      l = l.filter((x) => E.can(x).truck); if (!l.length) return; const C1 = E.cars(o.list(), l[0].day).filter((c) => c.key !== from); job = { l: l.map((x) => x.k), from: from || '', cars: C1 };
      A.dlg('เปลี่ยนรถ ' + l.length + ' ออเดอร์', '<p class="c" style="margin:4px 0 12px;white-space:normal;line-height:1.9">' + l.slice(0, 14).map((x) => esc(x.so)).join(' &nbsp; ') + (l.length > 14 ? ' และอีก ' + (l.length - 14) : '') + '</p><div class="pl">' + C1.map((c, i) => btn('emove', '<span>' + esc(c.say + (c.who ? ' ' + c.who : '')) + '</span><small class="mu">' + c.n + ' ออเดอร์</small>', ' data-i="' + i + '"', '')).join('') + '</div><form id="o-mv" autocomplete="off"><label class="f"><span>คันอื่น พิมพ์เลขคันและชื่อคนขับ</span><span class="row"><input class="inp" id="o-mn" placeholder="เช่น 24 ชื่อคนขับ" style="flex:1"><button type="submit" class="btn pri">ย้าย</button></span></label></form>');
    }
    async function move(n) {
      const j = job, say = E.show(n), old = [], miss = new Set(); let done = 0, reprint = false; j.l.forEach((k) => { const x = o.by(k); if (x) old.push([k, copy(E.van(x))]); });
      const all = (to) => { const P1 = { labels: [], ords: [] }; done = 0; to.forEach(([k, T]) => { const x = o.by(k); if (!x || !E.can(x).truck) return; const T1 = T || E.aim(x, n, j.from); if (!T1) { miss.add(x.so); return; } const r = E.move(x, T1, H); if (!r) return; done++; if (x.lab.k === 'ok') reprint = true; P1.labels = P1.labels.concat(r.labels); P1.ords.push(r.ord); }); return done ? P1 : null; };
      A.shut(); const got = await send(() => all(j.l.map((k) => [k, null]))); o.paint(true); if (got === 'bad') return; const tail = miss.size ? ' · แบ่งส่งหลายคัน ' + miss.size + ' ออเดอร์ แก้ทีละออเดอร์' : '';
      if (got === 'same') { A.toast('ไม่มีออเดอร์ที่ต้องย้าย' + tail, null, miss.size > 0); return; }
      A.toast('ย้าย ' + done + ' ออเดอร์ไป ' + say + ' แล้ว' + (reprint ? ' พิมพ์ใบปะหน้าใหม่ด้วย' : '') + tail, async () => { if (await send(() => all(old)) === 'ok') A.toast('คืนแล้ว'); o.paint(); });
    }

    const act = {
      eq: (d) => { const r = W.F.L[+d.i], v = +d.d; if (!r) return; if (v === 9) r.q = r.w; else if (v === 0) r.q = 0; else r.q = Math.min(999, Math.max(0, r.q + v)); if (!r.q && !r.w) W.F.L.splice(+d.i, 1); W.stay = ''; draw(); },
      efrom: (d) => { E.from(W.F, +d.i, H, d.v); W.stay = ''; draw(); }, eone: (d) => { E.only(W.F, +d.i, H); W.stay = ''; draw(); },
      ecut: (d) => { const r = W.F.L[+d.i], x = me(), n = slots(x).length, to = x.car === O.BI ? Math.max(n, 1) : (r.b % Math.max(n, 1)) + 1; r.q--; W.F.L.splice(+d.i + 1, 0, Object.assign({}, r, { q: 1, w: r.w ? 1 : 0, b: to })); if (r.w) r.w--; W.stay = ''; draw(); },
      ez: (d) => { const z = W.F.z; while (z.length <= +d.i) z.push(''); z[+d.i] = z[+d.i] === d.z ? '' : d.z; W.stay = ''; draw(); },
      eadd: (d) => { const K = G.OrdItem.of(A).known, e = $('o-eq'); E.add(me(), W.F, { s: d.s, n: K[d.s] || H.name(d.s) }); e.value = ''; hits(); W.stay = ''; draw(); e.focus(); },
      esave: save, eno: () => { W = null; o.paint(); }, edit: (d) => open(d.k, d.f || ''), emove: (d) => move([job.cars[+d.i]].map((c) => ({ no: c.no, say: c.say, who: c.who, key: c.key }))),
    };
    function open(k, f) { const x = o.by(k); if (!x || !A.can.fix) return; const F0 = fresh(x); W = { k, F0, F: copy(F0), ok: E.can(x), v: 0, shown: -1, own: {}, busy: false, focus: f, stay: '' }; o.show(k); }
    const input = (e) => { const t = e.target, d = t.dataset; if (!W) return; if (t.id === 'o-eq') { hits(); return; } if (d.ef) W.F.S[+d.i][d.ef] = t.value; else if (d.en) { W.own[+d.en] = t.value; W.F.T[+d.en] = E.typed(t.value, fleet(me())) || []; } else return; W.stay = ''; sum(); };
    function change(t) {
      if (!W) return false; const d = t.dataset; if (d.eb) { W.F.L[+d.eb].b = +t.value; W.stay = ''; draw(); return true; } if (!d.et) return false; const i = +d.et, x = me(); W.stay = '';
      if (t.value === '+') { W.own[i] = ''; W.F.T[i] = []; } else { delete W.own[i]; const c = fleet(x).find((y) => y.key === t.value); W.F.T[i] = c ? [{ no: c.no, say: c.say, who: c.who, key: c.key }] : copy(W.F0.T[i]); } set('o-er', who(x)); const n = D.querySelector('#o-er [data-en="' + i + '"]'); if (n) n.focus(); sum(); return true;
    }
    const submit = (f) => { if (f.id !== 'o-mv') return false; const n = E.typed($('o-mn').value, job.cars); if (n && n.length === 1) move(n); else $('o-mn').focus(); return true; };
    const leave = () => { if (!W) return true; if (W.busy) return false; if (!me() || !dirty()) { W = null; return true; } W.stay = LEFT; err(LEFT); return false; };
    /** Enter ในช่องค้นหา = เพิ่มตัวแรก */
    const enter = (e) => { if (e.target.id !== 'o-eq') return; e.preventDefault(); const b = D.querySelector('#o-eh [data-a=eadd]'); if (b) act.eadd(b.dataset); };
    G.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
    return { on: (k) => { if (!W || W.k !== k) return false; const x = o.by(k), c = x && E.can(x); if (c && (c.items || c.who || c.truck)) return true; if (!W.busy) { W = null; A.toast('ออเดอร์นี้เพิ่งเปลี่ยนสถานะ แก้ไม่ได้แล้ว', null, true); } return false; }, html, mount, open, leave, size, askMove, act, input, change, submit, enter };
  }

  G.OrdForm = { create };
})(window);
