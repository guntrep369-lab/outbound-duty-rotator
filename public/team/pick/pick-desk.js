/**
 * @file pick-desk.js — แท็บจุดพิมพ์ (คอมที่ต่อเครื่องพิมพ์ใบปะหน้า): ยิงเลขบนใบหยิบ ใบปะหน้าของใบนั้นออกมาเอง
 *
 * ทั้งใบหยิบทีเดียว (ค่าเริ่มต้น): ออกทุกใบที่พิมพ์ได้ ใบที่ยกเลิกไม่ออกและบอกว่าต้องคืนของอะไร ใบที่รอ PDF ยิงเลขเดิมอีกครั้งจะออกเฉพาะที่ขาด
 * ยิงของ 1 ชิ้น ออก 1 ใบ: เฉพาะกล่องที่มีของชิ้นเดียว ยิงของ = พิมพ์ใบ + จดว่าตรวจแล้ว (เหตุการณ์ open ok done แบบเดียวกับโต๊ะตรวจ ชื่อเครื่อง จุดพิมพ์ ไม่มีวิดีโอ) · ใบอื่นกดพิมพ์ แล้วไปยิงตรวจตามปกติ
 * พิมพ์ทีละงานตามคิว ยิงใบถัดไปได้เลยไม่ต้องรอ · พิมพ์แล้วแต่เน็ตหลุด = จำไว้ในหน้านี้ ส่งให้ฐานทีหลัง ไม่พิมพ์ซ้ำ
 * ในเครื่อง: wms:team:pick:desk {mode: all | one}
 * PickDesk.create(A, {core(), docs: OrdDocs, print: {day}, focus()}) → {paint(), act, scan(เลข), warm(), flush()}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, K = G.PickCore, O = G.OrdCore, Snd = G.ScanSnd, D = G.document, $ = (id) => D.getElementById(id), { esc, btn } = G.OrdBase;
  const KEY = 'wms:team:pick:desk', wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), BIT = { go: '', same: 'ok', done: 'ok', pdf: 'wr', poor: 'wr', off: 'bad', with: '' };

  function create(A, o) {
    const st = C.station('p-' + C.uid().slice(0, 12), 'จุดพิมพ์'), held = new Set(), lag = new Map(), poor = new Set();
    let cur = '', mode = 'all', note = ['q', 'รอยิงเลขใบหยิบ', 'หยิบครบแล้วเอาใบหยิบมายิงที่นี่ ใบปะหน้าของใบนั้นจะออกมาเอง'], Q = Promise.resolve(), fresh1 = 0, wanted = new Set();
    try { const s = JSON.parse(G.localStorage.getItem(KEY) || 'null'); if (s && s.mode === 'one') mode = 'one'; } catch (e) { /* ใช้ค่าเริ่มต้น */ }

    const picks = () => A.y.st().picks || [], sheet = (id) => picks().find((p) => p.id === id) || null, core = () => Object.assign(o.core(), { me: st.id }), read = (p) => K.read(core(), p, { poor: poor.has(p.id) });
    const name = (s) => C.prod(A.db, s).n + (C.src(s) ? ' (ของ ' + C.srcn(s) + ')' : ''), list = (l, n) => l.slice(0, n).join(', ') + (l.length > n ? ' และอีก ' + (l.length - n) : ''), so = (r) => (r.u ? r.u.so || r.u.code : r.id);
    const say = (c, t, s) => { note = [c, t, s || '']; talk(); }, talk = () => A.put('pk-say', '<div class="pk-say ' + note[0] + '"><b>' + esc(note[1]) + '</b><span>' + esc(note[2]) + '</span></div>');
    const beep = (k, v) => { Snd.play(k); if (v) Snd.say(v); };

    /* ══ พิมพ์ ══ */
    /** วันที่ของออเดอร์บนป้าย: วันนี้ก่อน ไม่ใช่งานวันนี้ค่อยใช้วันของใบหยิบ */
    const dayOf = (x, p) => { const t = A.today(); return [t, p.x.day, x.day].find((d) => d && O.on(x, d, t)) || x.day; };
    /** PDF ที่สั่งพิมพ์อยู่ในกรอบของมันเอง แย่งเครื่องยิงไป → เอากลับมาทันที แล้วรอจนหน้าพิมพ์ปิด (เครื่องที่ตั้งให้พิมพ์เองไม่มีหน้าพิมพ์ ผ่านเลย) */
    async function settle(pdf) { for (let i = 0; i < (pdf ? 12 : 1); i++) { take(); await wait(90); } for (let i = 0; i < 1200 && !D.hasFocus(); i++) await wait(100); take(); }
    function take() { const a = D.activeElement; if (a && a.tagName === 'IFRAME') { a.blur(); G.focus(); } if (!a || a === D.body || a.tagName === 'IFRAME') o.focus(); }
    /** จดว่าพิมพ์แล้ว · ในหน้านี้เห็นทันที ฐานรับทีหลังได้ */
    function mark(rows) { const at = new Date(A.now()).toISOString(); rows.forEach((r) => { const k = 'lab:' + r.id, s = O.sig(r.o, r.b, r.i); lag.set(k, s); A.prints.set(k, { k, s, at, by: A.name }); }); A.stale(); flush(); }
    let sending = false;
    async function flush() {
      if (sending || !lag.size) return; sending = true; const l = Array.from(lag).slice(0, 900).map((x) => ({ k: x[0], s: x[1] }));
      try { await A.y.run((api, rev) => api.omark(l, rev)); l.forEach((m) => { if (lag.get(m.k) === m.s) lag.delete(m.k); }); } catch (e) { /* ยังไม่ถึงฐาน ลองใหม่รอบหน้า */ }
      sending = false; A.stale(); paint();
    }
    /** พิมพ์ใบเหล่านี้ → Set ใบที่ออกจริง · งานที่ทำไม่สำเร็จบอกเหตุ แล้วทำงานที่เหลือต่อ */
    async function run(p, rows) {
      const M = new Map(), done = new Set(); let bad = ''; rows.forEach((r) => { const k = (K.SEQ.indexOf(r.u.car) < 2 ? 0 : 1) + '|' + dayOf(r.o, p); if (!M.has(k)) M.set(k, []); M.get(k).push(r); });
      for (const k of Array.from(M.keys()).sort()) {
        o.print.day = k.slice(2);
        try { const l = M.get(k), r = await o.docs.labels(l, (t) => say('q', t, p.id === cur ? '' : P.num(p))); const ok = l.filter((x) => r.ids.has(x.id)); ok.forEach((x) => done.add(x.id)); mark(ok); await settle(k[0] === '1'); } catch (e) { bad = A.fail(e); }
      }
      return { done, bad };
    }
    const sumCar = (rows) => K.SEQ.map((c) => [c, rows.filter((r) => r.u.car === c).length]).filter((x) => x[1]).map((x) => x[0] + ' ' + x[1]).join(' · ');
    function queue(p, rows, then) { rows = rows.filter((r) => !held.has(r.id)); if (!rows.length) return Q; rows.forEach((r) => held.add(r.id)); paint(); Q = Q.then(async () => { const r = await run(p, rows); rows.forEach((x) => held.delete(x.id)); then(r, rows); paint(); }).catch((e) => { rows.forEach((x) => held.delete(x.id)); say('bad', 'พิมพ์ไม่สำเร็จ', A.fail(e)); beep('bad'); paint(); }); return Q; }
    function told(p) {
      return (r, rows) => {
        const ok = rows.filter((x) => r.done.has(x.id)), miss = rows.length - ok.length, z = read(p), tail = [z.n.pdf ? 'รอ PDF ' + z.n.pdf + ' ใบ' : '', z.n.poor ? 'ข้อมูลไม่ครบ ' + z.n.poor + ' ใบ' : '', z.n.off ? 'ไม่ต้องส่ง ' + z.n.off + ' ใบ' : ''].filter(Boolean).join(' · ');
        if (!ok.length) { say('bad', 'พิมพ์ไม่สำเร็จ', r.bad || 'ลองใหม่อีกครั้ง'); beep('bad'); return; }
        say(miss || tail ? 'wr' : 'ok', 'พิมพ์ ' + ok.length + ' ใบ', [P.num(p) + ' ' + sumCar(ok), miss ? 'ไม่ออก ' + miss + ' ใบ ' + (r.bad || '') : '', tail].filter(Boolean).join(' · ')); beep(miss || tail ? 'warn' : 'done', ok.length + ' ใบ');
      };
    }

    /* ══ ยิง ══ */
    /** ดึงของล่าสุดก่อนพิมพ์ ใบที่เพิ่งยกเลิกจะได้ไม่ออก · เน็ตช้าไม่รอเกินเวลานี้ */
    const pull = async (ms) => { const t = Date.now(); if (t - fresh1 < 1500) return; await Promise.race([Promise.resolve(A.y.pull()).catch(() => {}), wait(ms || 2000)]); fresh1 = Date.now(); A.stale(); };
    async function begin(p, go) {
      if (p.off) { say('bad', 'ใบหยิบนี้ยกเลิกแล้ว', P.num(p)); beep('bad'); return; }
      cur = p.id; say('q', P.num(p) + ' ' + P.title(p), go ? 'กำลังเช็กออเดอร์ล่าสุด' : ''); paint(); if (!go) { rest(p); return; }
      if (wanted.has(p.id)) return; wanted.add(p.id); try { await pull(); } finally { wanted.delete(p.id); } p = sheet(p.id) || p; if (p.off) { begin(p, true); return; }
      const r = read(p); if (mode === 'one' && r.rows.some((x) => x.k === 'go' && K.one(core(), x))) { rest(p); beep('open'); paint(); return; } shoot(p, r);
    }
    function shoot(p, r) {
      const l = r.rows.filter((x) => x.k === 'go' && !held.has(x.id)); if (l.length) { say('q', 'กำลังพิมพ์ ' + l.length + ' ใบ', P.num(p) + ' ' + P.title(p)); queue(p, l, told(p)); return; }
      if (r.rows.some((x) => held.has(x.id))) { say('q', 'กำลังพิมพ์อยู่', P.num(p) + ' รอใบออกก่อน'); return; } rest(p, true); paint();
    }
    /** ไม่มีใบใหม่ให้พิมพ์ → บอกว่าเพราะอะไร */
    function rest(p, loud) {
      const r = read(p), n = r.n, one = mode === 'one' ? r.rows.filter((x) => x.k === 'go' && K.one(core(), x)).length : 0, b = P.num(p) + ' ' + P.title(p);
      if (one) say('q', 'ยิงของทีละชิ้น', b + ' เหลือ ' + one + ' ชิ้น'); else if (n.go) say('q', b, 'มีใบปะหน้ารอพิมพ์ ' + n.go + ' ใบ');
      else if (n.pdf || n.poor) { say('wr', n.pdf ? 'รอ PDF อีก ' + n.pdf + ' ใบ' : 'ข้อมูลไม่ครบ ' + n.poor + ' ใบ', b + (r.out ? ' · พิมพ์ไปแล้ว ' + r.out + ' ใบ ไม่พิมพ์ซ้ำ' : '')); if (loud) beep('warn'); }
      else if (r.out) { say('wr', 'ใบนี้พิมพ์ไปแล้ว', b + ' · ใบไหนเสีย แตะใบนั้นเพื่อพิมพ์ซ้ำ'); if (loud) beep('warn'); } else { say('wr', 'ไม่มีใบปะหน้าให้พิมพ์', n.with ? 'ของในใบนี้ไปรวมกับที่นอน ใบปะหน้าออกที่ใบหยิบที่นอน' : 'ออเดอร์ในใบนี้ไม่ต้องส่งแล้ว คืนของเข้าที่'); if (loud) beep('warn'); }
    }
    function piece(p, sku) {
      const S = core(), r = read(p), x = K.next(S, r.rows, sku, held), has = (k) => r.rows.find((y) => k.includes(y.k) && y.u && y.u.items.some((i) => i.s === sku));
      if (!x) {
        const b = r.back.find((y) => y.s === sku), g = has(['go']), far = r.rows.some((y) => y.k === 'go' && K.one(S, y) && y.u.items[0].s === sku), t = far ? ['ใบของชิ้นนี้เปิดค้างอยู่ที่โต๊ะตรวจ', 'ปิดใบที่โต๊ะนั้นให้จบ หรือแตะใบด้านล่างเพื่อพิมพ์เอง'] : b ? ['ชิ้นนี้คืนที่เก็บ', name(sku) + ' ออเดอร์ ' + list(b.why, 3) + ' ไม่ส่งแล้ว'] : g ? ['ชิ้นนี้อยู่ในกล่องที่มีหลายชิ้น', 'กดพิมพ์ใบที่เหลือ แล้วยิงตรวจที่โต๊ะตามปกติ'] : has(['pdf']) ? ['ใบปะหน้ายังไม่มา', name(sku) + ' รอ PDF จากขนส่ง'] : has(['same']) ? ['ใบของชิ้นนี้พิมพ์ไปแล้ว', 'ยิงตรวจที่โต๊ะตามปกติ หรือแตะใบเพื่อพิมพ์ซ้ำ'] : has(['done']) ? ['ไม่มีใบปะหน้าของสินค้านี้แล้ว', name(sku) + ' อาจหยิบเกินมา'] : ['ไม่อยู่ในใบหยิบนี้', name(sku)];
        say('bad', t[0], t[1]); beep('bad', t[0]); return;
      }
      say('q', 'กำลังพิมพ์ ' + so(x), name(sku)); queue(p, [x], (z) => {
        if (!z.done.has(x.id)) { say('bad', 'พิมพ์ไม่สำเร็จ', z.bad || 'ยิงชิ้นเดิมอีกครั้ง'); beep('bad'); return; }
        const e = ['open', 'ok', 'done'].map((k) => C.emit(A.db, st, A.now(), k, x.id, k === 'ok' ? { s: sku, n: 1 } : {})).find((y) => y.no); A.stale(); const left = read(p).rows.filter((y) => y.k === 'go' && K.one(core(), y)).length;
        if (e) { say('wr', 'พิมพ์แล้ว แต่ยังไม่นับว่าตรวจ', so(x) + ' ยิงตรวจที่โต๊ะอีกครั้ง'); beep('warn'); return; }
        say('ok', 'ติดใบ ' + so(x), name(sku) + ' · ' + x.u.car + (left ? ' · เหลืออีก ' + left + ' ชิ้น' : ' · ครบของชิ้นเดียวแล้ว')); beep(left ? 'ok' : 'done');
      });
    }
    async function scan(raw) {
      let p = P.seek(picks(), raw); if (p === null) { say('q', 'กำลังหาใบหยิบ', C.up(raw)); await pull(4000); p = P.seek(picks(), raw); }      // เพิ่งออกใบจากเครื่องอื่น
      if (p) return begin(p, true); if (p === null) { say('bad', 'ไม่พบใบหยิบนี้', C.up(raw) + ' ใบหยิบใช้ได้ 3 วันหลังออก'); beep('bad'); return null; }
      const r = C.resolve(A.db, raw), s = sheet(cur);
      if (r.type === 'item' && mode === 'one' && s && !s.off) return piece(s, r.key);
      if (r.type === 'label') { const q = picks().find((x) => !x.off && x.kind !== 'back' && x.labs && r.list.some((u) => x.labs[u.id] && !K.mate(picks(), x, u.id))); if (q) { await begin(q, false); say('q', 'ใบปะหน้านี้อยู่ใน ' + P.num(q), P.title(q) + ' แตะใบด้านล่างเพื่อพิมพ์ซ้ำ'); beep('open'); return null; } }
      say('wr', 'ไม่ใช่เลขใบหยิบ', r.type === 'item' ? (mode === 'one' ? 'ยิงเลขบนใบหยิบก่อน แล้วค่อยยิงของ' : 'นี่คือบาร์โค้ดสินค้า ยิงเลข PK ที่มุมใบหยิบ') : 'ยิงเลข PK ที่มุมใบหยิบ · อ่านได้ ' + String(raw).slice(0, 40)); beep('warn'); return null;
    }

    /* ══ จอ ══ */
    function sheetView() {
      const p = sheet(cur); if (!p || p.off) { A.put('pk-cur', ''); return; } const r = read(p), n = r.n, S = core(), link = (t) => (A.can.send ? '<a class="btn sm" href="../files/' + G.TeamGate.q() + '">' + t + '</a>' : ''), off = r.rows.filter((x) => x.k === 'off'), id = ' data-id="' + p.id + '"', solo = mode === 'one' ? r.rows.filter((x) => x.k === 'go' && K.one(S, x)).length : 0, go = r.rows.filter((x) => x.k === 'go' && !held.has(x.id) && !(solo && K.one(S, x))).length, busy = r.rows.some((x) => held.has(x.id)), it = (l) => list(l.map((x) => name(x.s) + ' ×' + x.q), 4);
      const strip = (c, t, d, b) => '<div class="strip ' + c + '"><span><b>' + t + '</b> ' + esc(d) + '</span>' + (b || '') + '</div>', w = Array.from(new Set(r.rows.filter((x) => x.k === 'with').map((x) => P.num(x.m))));
      A.put('pk-cur', '<section class="pan"><div class="pk-h"><div><span class="c">' + P.num(p) + '</span><h3>' + esc(P.title(p)) + '</h3><small class="mu">' + (p.x.cars || []).map(esc).join(' + ') + ' · พิมพ์แล้ว ' + r.out + '/' + r.all + ' ใบ</small></div><span class="sp"></span>' + (go ? btn('dgo', (solo ? 'พิมพ์ใบที่เหลือ ' : 'พิมพ์ ') + go + ' ใบ', id + (busy ? ' disabled' : ''), solo ? '' : 'pri') : '') + (n.same ? btn('dall', 'พิมพ์ซ้ำทั้งใบ', id, '') : '') + '</div>' +
        (off.length ? strip('no', 'ไม่ต้องส่ง ' + off.length + ' ใบ', list(off.map((x) => so(x) + ' ' + x.t), 4)) : '') + (r.back.length ? strip('no', 'คืนที่เก็บ', it(r.back)) : '') + (r.more.length ? strip('wr', 'ต้องหยิบเพิ่ม', it(r.more)) : '') +
        (n.pdf ? strip('wr', 'รอ PDF ' + n.pdf + ' ใบ', 'ไฟล์มาแล้วยิงเลขเดิมอีกครั้ง จะออกเฉพาะใบที่ขาด', link('วางไฟล์')) : '') + (n.poor ? strip('wr', 'ข้อมูลไม่ครบ ' + n.poor + ' ใบ', list(r.rows.filter((x) => x.k === 'poor').map((x) => so(x) + ' ' + x.t), 3), btn('dpoor', 'พิมพ์ด้วย เว้นช่องให้เขียน', id)) : '') + (w.length ? strip('', 'ออกกับใบหยิบที่นอน ' + n.with + ' ใบ', w.join(', ')) : '') +
        '<div class="pk-ls">' + r.rows.map((x) => { const h = held.has(x.id), can = !h && ['go', 'same', 'done'].includes(x.k) && !!x.o; return '<button type="button" class="pk-lb ' + (h ? 'go' : x.k) + '" data-a="done1"' + id + ' data-l="' + esc(x.id) + '"' + (can ? '' : ' disabled') + '><span class="c">' + esc(so(x)) + (x.b && x.b.t ? ' <small>' + esc(x.b.t) + '</small>' : '') + '</span><span>' + x.items.map((i) => esc(name(i.s)) + ' ×' + i.q).join('<br>') + '</span><span class="f"><small>' + esc(x.u ? x.u.car + (x.u.truck ? ' ' + x.u.truck : '') : '') + '</small><em class="t ' + (h ? 'cu' : x.old ? 'wr' : BIT[x.k]) + '">' + esc(h ? 'กำลังพิมพ์' : x.t || 'รอพิมพ์') + '</em></span></button>'; }).join('') + '</div></section>');
    }
    function rail() {
      const t = A.today(), l = picks().filter((p) => !p.off && p.kind !== 'back').map((p) => ({ p, r: read(p) })).filter((x) => C.dayOf(x.p.at) === t || x.r.out < x.r.all).sort((a, b) => (a.p.day < b.p.day ? -1 : a.p.day > b.p.day ? 1 : a.p.no - b.p.no)), left = l.filter((x) => x.r.out < x.r.all), fin = l.filter((x) => x.r.out >= x.r.all);
      const row = (x) => '<button type="button" class="pk-rr" data-a="dopen" data-id="' + x.p.id + '" aria-pressed="' + (x.p.id === cur) + '"><span><b class="c">' + P.num(x.p) + '</b><small>' + esc(P.title(x.p)) + (x.r.n.pdf ? ' <i>รอ PDF ' + x.r.n.pdf + '</i>' : '') + '</small></span><em>' + x.r.out + '/' + x.r.all + '</em></button>';
      A.put('pk-rail', '<h3>ใบหยิบที่รอพิมพ์ใบปะหน้า</h3>' + (left.length ? left.map(row).join('') : '<p class="emp">' + (l.length ? 'พิมพ์ครบทุกใบแล้ว' : 'ยังไม่มีใบหยิบวันนี้ ' + btn('tab', 'ไปออกใบหยิบ', ' data-k="sheet"')) + '</p>') + (fin.length ? '<h3 class="mu">ครบแล้ว</h3><div class="dim">' + fin.map(row).join('') + '</div>' : ''));
    }
    function head() { A.put('pk-mode', '<div class="pk-rl" role="group" aria-label="วิธีพิมพ์"><span>พิมพ์</span><div>' + [['all', 'ทั้งใบหยิบทีเดียว'], ['one', 'ยิงของ 1 ชิ้น ออก 1 ใบ']].map((m) => '<button type="button" class="btn sm" data-a="dmode" data-k="' + m[0] + '" aria-pressed="' + (mode === m[0]) + '">' + m[1] + '</button>').join('') + '</div></div><span class="sp"></span>' + btn('dhelp', 'ตั้งให้พิมพ์เอง ไม่ต้องกดยืนยัน')); A.put('pk-tip', mode === 'one' ? 'ใช้กับกล่องที่มีของชิ้นเดียว ยิงแล้วนับว่าตรวจเลย ไม่ต้องยิงที่โต๊ะอีก และไม่มีวิดีโอของใบนั้น · กล่องที่มีหลายชิ้นยังยิงตรวจที่โต๊ะ' : ''); }
    function paint() { head(); talk(); sheetView(); rail(); }

    /** คำสั่งเปิด Chrome แบบส่งเข้าเครื่องพิมพ์เลย · โปรไฟล์แยก ไม่ปนกับ Chrome ที่ใช้อยู่ */
    const cmd = () => '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --user-data-dir=C:\\wms-print --app=' + G.location.origin + G.location.pathname + '#print';
    function help() {
      A.dlg('ตั้งให้พิมพ์เอง', '<ol class="pk-ol"><li>ตั้งเครื่องพิมพ์ใบปะหน้าเป็นเครื่องพิมพ์หลักของคอมนี้ กระดาษ 100×150</li><li>คลิกขวาที่หน้าจอคอม เลือก New แล้ว Shortcut วางคำสั่งนี้ลงไป<pre id="pk-cmd">' + esc(cmd()) + '</pre>' + btn('dcmd', 'คัดลอกคำสั่ง', '', 'pri') + '</li><li>ตั้งชื่อว่า จุดพิมพ์ แล้วเปิดจากทางลัดนี้ ล็อกอินครั้งแรกครั้งเดียว</li><li>ยิงใบหยิบ 1 ใบ ใบปะหน้าต้องออกโดยไม่มีหน้าถาม</li></ol><p class="mu">เปิดหน้านี้จาก Chrome ปกติก็ใช้ได้ แค่ต้องกดพิมพ์ในหน้าถามทุกครั้ง</p>');
    }
    const act = {
      dmode: (x) => { mode = x.k; try { G.localStorage.setItem(KEY, JSON.stringify({ mode })); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } const p = sheet(cur); if (p && !p.off) rest(p); paint(); }, dhelp: help, dcmd: () => A.copy(cmd(), 'คัดลอกแล้ว วางในช่องของ Shortcut'),
      dopen: (x) => { const p = sheet(x.id); if (p) begin(p, false); }, dgo: (x) => { const p = sheet(x.id), r = p && read(p), S = core(); if (!p) return; const l = r.rows.filter((y) => y.k === 'go' && !(mode === 'one' && K.one(S, y))); if (l.length) { say('q', 'กำลังพิมพ์ ' + l.length + ' ใบ', P.num(p)); queue(p, l, told(p)); } },
      dall: (x, b) => A.sure(b, () => { const p = sheet(x.id); if (p) queue(p, read(p).rows.filter((y) => y.o && ['go', 'same'].includes(y.k)), told(p)); }), dpoor: (x) => { const p = sheet(x.id); if (!p) return; poor.add(p.id); shoot(p, read(p)); },
      done1: (x, b) => { const p = sheet(x.id), r = p && read(p).rows.find((y) => y.id === x.l); if (!r || !r.o) return; if (r.k === 'go') { queue(p, [r], told(p)); return; } if (b.dataset.on) { delete b.dataset.on; queue(p, [r], told(p)); return; } b.dataset.on = 1; b.querySelector('em').textContent = 'กดอีกครั้ง พิมพ์ซ้ำ'; setTimeout(() => { if (b.isConnected && b.dataset.on) { delete b.dataset.on; A.redo('pk-cur'); sheetView(); } }, 4000); },
    };
    /** เปิด PDF ของใบหยิบวันนี้รอไว้ ยิงแล้วไม่ต้องรอโหลด */
    const warm = () => { const l = picks().filter((p) => !p.off && p.kind !== 'back').reduce((a, p) => a.concat(read(p).rows.filter((r) => r.k === 'go' && K.SEQ.indexOf(r.u.car) > 1).map((r) => r.u)), []); return l.length ? o.docs.warm(l).catch(() => {}) : Promise.resolve(); };
    return { paint, act, scan, warm, flush };
  }

  G.PickDesk = { create };
})(window);
