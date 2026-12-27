/**
 * @file kpi-app.js — หน้า KPI ทีม: ดึงข้อมูล จำค่าที่ตั้ง ปุ่ม และแผ่นซ้อน (ตัวเลข kpi.js · วาด kpi-draw.js · อ่านไฟล์เดิม kpi-file.js · รูป LINE kpi-pic.js)
 *
 * ข้อมูลเข้า: ตารางกะ + สมุดกะในเครื่อง (wms:team:roster ซิงก์ด้วย team-sync.js) · ก้อน kpi/* ของแอปทีม · คลังของใช้ (ค่าของใช้ต่อออเดอร์)
 *   kpi/cfg   {t เป้า, cut วันเริ่มลดคน, base คนยืนพื้น, added {เรื่อง: กำหนด|id งานหัวหน้า}}
 *   kpi/old   {v, file, at, by, days: {วัน: [ส่งออก, คน, ยอดเข้า]}}   จากไฟล์ KPI เดิม
 *   kpi/safe  {items: [{d, t เกิดอะไร, fix แก้ยังไง, by, at}]}       ห้ามใส่ชื่อคน
 * บันทึกได้เฉพาะหัวหน้า (ฐานกันอีกชั้น: kv_save) · หัวหน้ากะ / ดูอย่างเดียว เปิดดูได้ ลองเลื่อนคนได้ แต่ไม่จำ · พนักงานไม่เห็น
 */
(function (G) {
  'use strict';

  var D = document, C = G.TeamKpi, V = G.TeamKpiDraw, K = C.KEYS, nf = V.nf, esc = V.esc, gate = G.TeamGate, TK = G.TeamTasks;
  var $ = function (i) { return D.getElementById(i); }, RK = 'wms:team:roster', LOADK = 'wms:team:load';
  var db = null, role = null, sync = null, kv = {}, cfg = C.cfgOf(null), roster = null, demo = null, store = null, dirty = false, booted = false;
  var S = { m: '', k: 'fit', v: 0, sim: 0, ask: true, pk: '', cut: null, base: null }, c = null;

  function phone() { return G.innerWidth <= 700; }
  function read(k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function errText(e) { return (e && e.message) || 'ต่อเน็ตไม่ได้ ลองใหม่'; }
  function today() { try { return G.ShiftLog.shiftAt(new Date(), (roster && roster.shiftDefs) || []).date; } catch (e) { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); } }
  function head() { return role === 'head'; }

  /* ══ รวมข้อมูลเป็นสถานะเดียว ══ */
  function build() {
    var t = today(), data = demo ? demo.data : roster, mineOld = kv[K.old] && kv[K.old].v, old = mineOld && mineOld.days && Object.keys(mineOld.days).length ? mineOld : demo ? demo.old : null;
    var Dd = C.merge(C.appDays(data, t), C.oldDays(old)), MS = C.months(Dd), R = {}, E = {}, gap = null;
    MS.forEach(function (m) { R[m] = C.month(Dd, m, C.tg(cfg.t, 'load', m), C.tg(cfg.t, 'fit', m).v); E[m] = data ? C.errs(data, m, t) : null; });
    if (old && old.days) { gap = {}; Object.keys(old.days).forEach(function (d) { var r = old.days[d]; if (Array.isArray(r) && r[2] > 0) (gap[d.slice(0, 7)] = gap[d.slice(0, 7)] || []).push(r[2] - r[0]); }); }
    if (MS.indexOf(S.m) < 0) { S.m = MS[MS.length - 1] || ''; if (MS.length > 1 && R[S.m].n < C.FEW) S.m = MS[MS.length - 2]; }
    var mine = read(LOADK), cut = S.cut || cfg.cut || (!demo && mine && C.isDate(mine.cut) ? mine.cut : ''), auto = !cut;
    if (auto) cut = C.guess(Dd);
    c = { D: Dd, MS: MS, R: R, E: E, t: cfg.t, m: S.m, k: S.k, cut: cut, auto: auto, base: S.base || cfg.base || C.base0(Dd, C.tg(cfg.t, 'load', S.m || '9999-12')), sim: S.sim, phone: phone(), head: head(), old: gap, today: t,
      cost: costs(Dd, MS, t, data), safe: (kv[K.safe] && kv[K.safe].v && Array.isArray(kv[K.safe].v.items) ? kv[K.safe].v.items : []).filter(function (x) { return x && C.isDate(x.d); }), q: gate.q(), demo: !!demo };
    if (MS.length && V.rows(c).every(function (q) { return q.k !== S.k; })) c.k = S.k = 'fit';
    return c;
  }
  /** ค่าของใช้ต่อออเดอร์รายเดือน — คิดเฉพาะเดือนที่จบแล้วและเบิกผ่านแอปตั้งแต่ต้นเดือน */
  function costs(Dd, MS, t, data) {
    var o = {}, out = {};
    if (!store) { MS.forEach(function (m) { out[m] = { v: null, t: 'กำลังโหลด…' }; }); return out; }
    if (store.err) { MS.forEach(function (m) { out[m] = { v: null, t: 'โหลดจากคลังของใช้ไม่ได้' }; }); return out; }
    Dd.forEach(function (x) { if (x.s > 0) o[x.d] = x.s; });
    var f = store.first, full = !f ? '' : f.slice(8) === '01' ? f.slice(0, 7) : C.nextMonth(f.slice(0, 7));
    MS.forEach(function (m) {
      if (!f) { out[m] = { v: null, t: 'ยังไม่มีการเบิกผ่านแอป' }; return; }
      if (m < full) { out[m] = { v: null, t: 'เริ่มเบิกผ่านแอป ' + C.dn(f) + ' ครบเดือนแรก ' + C.name(full) }; return; }
      if (m >= t.slice(0, 7)) { out[m] = { v: null, t: 'คิดให้เมื่อจบเดือน' }; return; }
      var r = G.TeamStore.costPerOrder(store.items, store.moves, o, { start: m + '-01', end: m + '-' + C.lastDay(m), today: t, hol: (data && data.holidays) || [] }), g = C.tg(cfg.t, 'cost', m).v;
      out[m] = r.per === null ? { v: null, t: 'ยังไม่มียอดเบิกในเดือนนี้' } : { v: r.per, t: nf(r.per, 2) + ' บาท' + (g === null ? '' : r.per <= g ? ' ถึงเป้า' : ' เกินเป้า ' + nf(g, 2)) + (r.miss ? ' (ขาดยอด ' + r.miss + ' วัน)' : '') };
    });
    return out;
  }
  async function loadStore() {
    try {
      var api = G.StoreDB.open(db), t = today(), r = await api.load(C.addDays(t, -390), t), f = '';
      (r.moves || []).forEach(function (x) { if (x.kind === 'out' && (!f || x.day < f)) f = x.day; });
      store = { items: r.items || [], moves: r.moves || [], first: f };
    } catch (e) { store = { err: true }; }
    draw();
  }

  /* ══ ต้องทำต่อ — คิดจากเดือนล่าสุด ══ */
  function todos() {
    var MS = c.MS, m = MS[MS.length - 1], x = c.R[m], t = C.tg(c.t, 'load', m), out = [], end = C.addDays(c.today, 7);
    if (x.n < C.FEW && MS.length > 1) { m = MS[MS.length - 2]; x = c.R[m]; }
    var bl = x.blank.concat(x.odd).filter(function (z) { return z.d < c.today; }).map(function (z) { return z.d; }).sort();
    if (bl.length) out.push({ id: 'blank:' + m, t: 'ใส่ยอดออเดอร์ที่ขาด ' + bl.length + ' วันของ ' + C.name(m), p: 'วันที่ ' + bl.map(function (d) { return +d.slice(8); }).join(', ') + ' มีคนทำงานแต่ไม่มียอดที่ใช้ได้ เลยยังไม่นับ', due: C.addDays(c.today, 2), href: '../shiftlog/' + c.q + '#load', gt: 'ไปใส่ยอด' });
    var off = C.nextOff(demo ? demo.data : roster, c.today, 60), af = C.after(c.D).map(function (a) { return a.x; }).filter(function (a) { return a > 0; }).sort(function (a, b) { return a - b; });
    if (off && af.length >= 3 && x.n) {
      var md = C.med(x.days.map(function (z) { return z.s; })), a = Math.ceil(md * af[0] / t.hi), b = Math.ceil(md * af[af.length - 1] / t.hi), due = C.addDays(off.from, -1);
      out.push({ id: 'off:' + off.back, t: C.dn(off.back) + ' วันแรกหลังหยุด เตรียม ' + (a === b ? a : a + '–' + b) + ' คน', p: 'หลังวันหยุด ' + af.length + ' ครั้งที่ผ่านมา ออเดอร์มา ' + nf(af[0], 1) + '–' + nf(af[af.length - 1], 1) + ' เท่าของวันปกติ', due: due > c.today ? due : c.today, go: 'fit', gt: 'ดูวันพีค' });
    }
    if (x.hot >= 3) out.push({ id: 'os:' + m, t: 'วันที่ออเดอร์เกิน ' + nf(c.base * t.hi) + ' เติม OS', p: x.hot + ' วันที่งานเกินคนใน ' + C.name(m) + ' ขาดรวม ' + x.lack + ' คน-วัน', due: end, go: 'sim', gt: 'ลองจัดคน' });
    var wk = x.all.filter(function (z) { return z.p > 0 && !z.old; }).slice(-3);
    if (x.ont === null && wk.length === 3 && wk.every(function (z) { return z.miss === null; })) out.push({ id: 'ont:' + m, t: 'ให้กะสุดท้ายตอบ “ส่งไม่ทันกี่ออเดอร์” ตอนปิดกะ', p: '3 วันล่าสุดยังไม่มีใครตอบ เลยบอกไม่ได้ว่าส่งทันวันไหม', due: C.addDays(c.today, 1) });
    return out.slice(0, 3);
  }
  function drawTodo() {
    var L = todos(), tasks = roster && TK ? TK.list(roster) : [];
    $('k-todo').innerHTML = '<h2>ต้องทำต่อ</h2>' + (L.length ? '<ol>' + L.map(function (x) {
      var key = cfg.added[x.id], p = key ? key.split('|') : null, t = p ? tasks.filter(function (z) { return z.id === p[1]; })[0] : null, done = t && roster.headDone && roster.headDone[key];
      return '<li><b>' + esc(x.t) + '</b><p>' + esc(x.p) + '</p><div class="act">' + (t ? '<span class="dn">✓ ' + (done ? 'ทำแล้ว' : 'อยู่ในงานหัวหน้า ครบ ' + C.dn(t.date)) + '</span>' : head() ? '<button type="button" class="btn sm" data-add="' + esc(x.id) + '">เพิ่มเป็นงาน</button>' : '') +
        (x.go ? '<button type="button" class="btn sm" data-go="' + x.go + '">' + x.gt + '</button>' : x.href && head() ? '<a class="btn sm" href="' + x.href + '">' + x.gt + '</a>' : '') + '</div></li>';
    }).join('') + '</ol>' : '<p class="nt">ไม่มีเรื่องค้าง</p>');
  }

  /* ══ วาดหน้า ══ */
  function draw() {
    if (!booted) return;
    if ($('dlg').open) { dirty = true; return; }
    dirty = false; build();
    var has = c.MS.length > 0;
    $('k-load').hidden = true; $('k-acts').hidden = !has; $('k-none').hidden = has; $('k-v0').hidden = !has || !!S.v; $('k-v1').hidden = !has || !S.v;
    $('k-strip').hidden = !gate.demo();
    if (gate.demo()) $('k-strip').innerHTML = '<span>' + (demo ? 'โหมดซ้อม ตัวเลขสมมติทั้งหมด' : 'โหมดซ้อม ดูตอนยังไม่มีข้อมูล') + '</span><button type="button" class="btn sm" data-a="demo">' + (demo ? 'ดูตอนยังไม่มีข้อมูล' : 'ใส่ตัวเลขตัวอย่าง') + '</button>';
    D.querySelectorAll('.kp [data-head]').forEach(function (e) { e.hidden = !head(); });
    D.querySelectorAll('#k-vw button').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.v === S.v); });
    if (!has) { $('k-none').innerHTML = '<div class="empty"><b>ยังไม่มีวันที่มีทั้งยอดออเดอร์และจำนวนคน</b>ยอดมาจากสมุดกะ จำนวนคนมาจากตารางกะ' + (head() ? '<div class="act"><button type="button" class="btn pri" data-imp>วางไฟล์ KPI เดิม</button></div>' : '') + '</div>'; return; }
    if (S.v) { $('k-v1').innerHTML = V.table(c); var g = $('k-v1').querySelector('.grid'); if (g) g.scrollLeft = g.scrollWidth; return; }
    $('k-hero').innerHTML = V.hero(c, $('k-hero').clientWidth - (c.phone ? 28 : 36)); drawTodo(); drawScore(); if (!c.phone) V.evidence(c, $('ev'));
  }
  function drawScore() { $('k-score').innerHTML = V.score(c, c.phone ? Math.max(200, $('k-score').clientWidth - 28) : 190); }
  /** วาดหลักฐานใหม่โดยให้จุดเดิมเลื่อนไปที่ใหม่ — คลาส mv เปิดการเลื่อนเฉพาะตอนนี้ เปิดหน้าหรือวาดใหม่ตามปกติจุดอยู่ที่ของมันทันที */
  function reEv() {
    var el = phone() ? $('k-es') : $('ev'), was = {}; if (!el) return;
    el.querySelectorAll('.pt').forEach(function (p) { was[p.dataset.d] = p.style.transform; });
    el.classList.remove('mv'); V.evidence(c, el);
    var pts = el.querySelectorAll('.pt'), to = []; if (!pts.length) return;
    pts.forEach(function (p) { to.push(p.style.transform); if (was[p.dataset.d]) p.style.transform = was[p.dataset.d]; });
    el.getBoundingClientRect(); el.classList.add('mv'); pts.forEach(function (p, i) { p.style.transform = to[i]; });
    clearTimeout(reEv.t); reEv.t = setTimeout(function () { el.classList.remove('mv'); }, 700);
  }

  /* ══ บันทึกก้อน kpi/* — ชนกับอีกเครื่อง = เอาของล่าสุดมาแก้ใหม่ ══ */
  async function save(key, change) {
    if (!head()) throw new Error('เฉพาะหัวหน้าบันทึกหน้านี้ได้');
    for (var i = 0; i < 4; i++) {
      var cur = kv[key] || { v: null, rev: 0 }, v = change(cur.v ? JSON.parse(JSON.stringify(cur.v)) : null), r = await db.kvSave([{ k: key, v: v, base: cur.rev }], gate.name());
      if (!r.conflict) { take({ k: key, v: v, rev: r.revs[key] }); return; }
      take(r.conflict[0]);
    }
    throw new Error('มีเครื่องอื่นบันทึกพร้อมกัน ลองใหม่อีกครั้ง');
  }
  function take(row) { if (!row || (kv[row.k] && kv[row.k].rev > row.rev && row.rev > 0)) return; kv[row.k] = row.rev > 0 ? { v: row.v, rev: row.rev } : null; if (row.k === K.cfg) cfg = C.cfgOf(row.v); }
  function saveCfg(patch) { return save(K.cfg, function (v) { var x = C.cfgOf(v); patch(x); var o = { t: x.t, cut: x.cut, added: x.added }; if (x.base) o.base = x.base; return o; }); }
  var baseT = null;
  function setBase(n) {
    S.base = c.base = Math.max(1, Math.min(200, n)); clearTimeout(baseT);
    if (head()) baseT = setTimeout(function () { saveCfg(function (x) { x.base = S.base; }).catch(function (e) { toast(errText(e)); }); }, 900);
  }

  /* ══ แผ่นซ้อน ══ */
  function open(t, b, f, k) { var g = $('dlg'); $('k-main').appendChild($('toast')); g.className = k || ''; g.innerHTML = '<div class="dh"><h2>' + esc(t) + '</h2><button type="button" class="x" data-x aria-label="ปิด">✕</button></div><div class="db">' + b + '</div>' + (f ? '<div class="df">' + f + '</div>' : ''); if (!g.open) g.showModal(); g.scrollTop = 0; }
  function shut() { $('dlg').close(); closed(); }
  /** เก็บกวาดหลังปิดแผ่น — เบราว์เซอร์ส่ง close ช้าได้ ถ้าเปิดแผ่นใหม่แล้วไม่ต้องทำอะไร */
  function closed() { if ($('dlg').open) return; $('k-main').appendChild($('toast')); $('dlg').innerHTML = ''; if (dirty) draw(); }
  function toast(t) { var e = $('toast'), g = $('dlg'); if (g.open) g.appendChild(e); else $('k-main').appendChild(e); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; $('k-main').appendChild(e); }, 3200); }
  function bad(t) { var e = $('k-bad'); if (e) e.textContent = t; else toast(t); }
  var X = '<button type="button" class="btn" data-x>ยกเลิก</button>', BAD = '<p class="err" id="k-bad" role="alert"></p>';
  function pri(a, t, more) { return '<button type="button" class="btn pri" data-a="' + a + '"' + (more || '') + '>' + t + '</button>'; }
  /** ปุ่มที่กำลังบันทึก กดซ้ำไม่ได้ · พลาด = บอกในแผ่น */
  async function busy(b, f) { b.disabled = true; try { await f(); } catch (e) { bad(errText(e)); } finally { b.disabled = false; } }
  function li(k, s, a, b, x) { return '<li><span class="' + k + '">' + s + '</span><span>' + esc(a) + '</span><em>' + (x || '') + '</em><small>' + esc(b) + '</small></li>'; }

  function sheet() { open(V.rows(c).filter(function (x) { return x.k === S.k; })[0].n + ' ' + C.name(c.m), '<div id="k-es" class="ev"></div>', '', 'sheet'); V.evidence(c, $('k-es')); }

  /* วางไฟล์เดิม */
  var file = null;
  function impA() {
    var o = kv[K.old] && kv[K.old].v, ds = o && o.days ? Object.keys(o.days).sort() : [];
    open('วางไฟล์ KPI เดิม', (ds.length ? '<div class="rule" style="margin:0 0 12px">เอาเข้าแล้ว ' + C.dn(ds[0]) + ' – ' + C.dn(ds[ds.length - 1]) + ' รวม ' + ds.length + ' วัน</div>' : '') + '<button type="button" class="drop" data-a="pick"><b>ลากไฟล์ KPI_Tracker มาวางตรงนี้</b>หรือกดเพื่อเลือกไฟล์</button><p class="nt">เอาเฉพาะ Outbound ส่วนของ 3PL ข้ามให้เอง ทำครั้งเดียวพอ</p>' + BAD,
      ds.length ? '<button type="button" class="btn" data-a="unimp">เอาข้อมูลไฟล์เดิมออก</button>' : '');
  }
  async function takeFile(f) {
    if (!f || !head()) return;
    if (!$('dlg').open || !$('k-bad')) impA();
    bad('กำลังอ่านไฟล์…');
    try {
      var own = {}; C.appDays(roster, today()).forEach(function (x) { if (C.ok(x)) own[x.d] = 1; });
      var r = G.TeamKpiFile.read(await G.TeamKpiFile.load(f), today(), function (d) { return !!own[d]; }), ov = Object.keys(r.days).filter(function (d) { return own[d]; }).sort();
      file = { name: String(f.name || '').slice(0, 80), r: r };
      open('เจอข้อมูล Outbound ' + C.dn(r.from) + ' – ' + C.dn(r.to), '<h3>เอาเข้าแอป</h3><ul class="lst">' + li('y', '✓', 'ยอดส่งออกต่อวัน', 'ช่อง “ออเดอร์ถูกต้อง”', r.n.s + ' วัน') + li('y', '✓', 'จำนวนคนต่อวัน รวมทุกกะ', 'จากแผ่น Worker' + (r.off ? ' วันหยุด ' + r.off + ' วันไม่มีคน' : ''), r.n.p + ' วัน') +
        (r.n.all ? li('n', '?', 'ยอดเข้าต่อวัน', r.gap ? 'ต่างจากยอดส่งออกรวม ' + nf(r.gap) + ' ออเดอร์ เก็บไว้ก่อน ยังไม่เอามาตัดสิน' : 'เท่ากับยอดส่งออก', r.n.all + ' วัน') : '') + '</ul>' + (r.skip.length || r.solo.length ? '<h3>ไม่เอาเข้า</h3><ul class="lst">' + r.skip.map(function (x) { return li('n', '✕', x.t, x.why); }).join('') + (r.solo.length ? li('n', '✕', 'แถว ' + r.solo.map(C.dn).join(', '), 'อยู่ห่างจากข้อมูลจริง น่าจะเป็นแถวตัวอย่าง') : '') + '</ul>' : '') +
        (ov.length ? '<h3>วันที่ซ้ำกับแอป</h3><ul class="lst">' + li('y', '✓', C.dn(ov[0]) + ' – ' + C.dn(ov[ov.length - 1]) + ' ใช้ของแอป', 'ไฟล์เดิมไม่ทับของที่ทีมกรอกแล้ว', ov.length + ' วัน') + '</ul>' : '') + BAD, X + pri('import', 'เอาเข้าแอป'));
    } catch (e) { bad(errText(e)); }
  }

  /* ตั้งเป้า */
  function why() {
    var best = null, l = C.late(c.D, '', C.tg(c.t, 'load', c.m)), r = c.R[c.m];
    c.MS.forEach(function (m) { if (c.R[m].n >= C.FEW && (!best || c.R[m].fit > c.R[best].fit)) best = m; });
    return { fit: best ? C.name(best) + ' ทำได้ดีสุด ' + nf(c.R[best].fit) : '', load: l.of ? 'เกินนี้เลิกช้า ' + l.late + ' จาก ' + l.of + ' คืน' : '', fin: r.fin === null ? '' : C.name(c.m) + ' ทำได้ ' + nf(r.fin), ot: '8 ชม. เท่ากับ 1 คนทำงาน 1 วัน', ont: 'คลังกลุ่มบนสุด 20% ทำได้ 99.5', acc: 'คลังกลุ่มบนสุด 20% ทำได้ 99.7', cost: 'ตั้งหลังเก็บครบ 1 เดือน' };
  }
  var GOALS = [['fit', 'วันที่คนพอดีกับงาน', '% ของวัน ขึ้นไป'], ['load', 'ออเดอร์ต่อคนต่อวัน', ''], ['fin', 'กะสุดท้ายเลิกตรงเวลา', '% ของคืน ขึ้นไป'], ['ot', 'OT ต่อวัน', 'ชม. ไม่เกิน'], ['ont', 'ส่งออกทันวัน', '% ขึ้นไป'], ['acc', 'ส่งถูก', '% ขึ้นไป'], ['cost', 'ค่าของใช้ต่อออเดอร์', 'บาท ไม่เกิน']];
  function goalD() {
    var w = why(), cur = c.today.slice(0, 7), ms = c.MS.concat(c.MS.indexOf(cur) < 0 ? [cur] : [], [C.nextMonth(cur)]);
    open('ตั้งเป้า', '<table class="tgt"><thead><tr><th>ตัวชี้วัด</th><th>เป้า</th><th></th><th class="why">ทำไมเลขนี้</th></tr></thead><tbody>' + GOALS.map(function (x) {
      var t = C.tg(c.t, x[0], c.m), i = function (n, l) { return '<input inputmode="decimal" autocomplete="off" data-i="' + x[0] + '.' + n + '" value="' + (t[n] === null ? '' : t[n]) + '" aria-label="' + x[1] + l + '">'; };
      return '<tr><td>' + x[1] + '</td><td class="nw">' + (x[0] === 'load' ? i('lo', ' ต่ำสุด') + ' ถึง ' + i('hi', ' สูงสุด') : i('v', '')) + '</td><td class="u">' + x[2] + '</td><td class="u why">' + w[x[0]] + '</td></tr>';
    }).join('') + '</tbody></table><div class="rule" id="k-tp" style="margin-top:12px"></div><div class="act" style="margin-top:12px"><label for="k-tf">เริ่มใช้เดือน</label><select class="fld" id="k-tf">' + ms.map(function (m) { return '<option value="' + m + '"' + (m === c.m ? ' selected' : '') + '>' + C.name(m) + ' ' + (+m.slice(0, 4) + 543) + '</option>'; }).join('') + '</select><span class="nt" style="margin:0">เดือนก่อนหน้าใช้เป้าเดิม ผลเก่าไม่เปลี่ยน</span></div>' + BAD, X + pri('goal', 'ใช้เป้านี้'));
    goalTry();
  }
  function goalRead() {
    var N = {}, wrong = null;
    $('dlg').querySelectorAll('[data-i]').forEach(function (e) { var a = e.dataset.i.split('.'), s = e.value.trim().replace(',', '.'); N[a[0]] = N[a[0]] || {}; N[a[0]][a[1]] = s === '' ? (a[0] === 'cost' ? null : NaN) : +s; });
    $('dlg').querySelectorAll('[data-i]').forEach(function (e) { var no = !C.goalOk(e.dataset.i.split('.')[0], N[e.dataset.i.split('.')[0]]); e.classList.toggle('bad', no); if (no && !wrong) wrong = e; });
    return { N: N, wrong: wrong };
  }
  function goalTry() {
    var e = $('k-tp'), g = goalRead(), l = g.N.load; if (!e) return;
    e.innerHTML = !C.goalOk('load', l) || !C.goalOk('fit', g.N.fit) ? 'ออเดอร์ต่อคนยังใส่ไม่ถูก' : 'ถ้าใช้ ' + l.lo + '–' + l.hi + ' กับทุกเดือน <b>' + c.MS.slice(-6).map(function (m) { return C.name(m) + ' ' + V.badge(C.month(c.D, m, l, g.N.fit.v))[1]; }).join(' · ') + '</b>';
  }

  /* เพิ่มเป็นงานหัวหน้า */
  function addD(id) {
    var x = todos().filter(function (z) { return z.id === id; })[0]; if (!x) return;
    open('เพิ่มเป็นงานหัวหน้า', '<p style="font-weight:600">' + esc(x.t) + '</p><p class="nt t0">' + esc(x.p) + '</p><div class="act"><label for="k-du">ครบกำหนด</label><input class="fld" type="date" id="k-du" value="' + x.due + '"></div>' + BAD, X + pri('task', 'เพิ่มเป็นงาน', ' data-id="' + esc(id) + '"'));
  }
  async function addTask(id) {
    var x = todos().filter(function (z) { return z.id === id; })[0], du = $('k-du').value, d = read(RK) || {};
    if (!C.isDate(du)) { bad('เลือกวันครบกำหนดก่อน'); return; }
    if (!gate.demo() && (!sync || !sync.state().synced)) { bad('ยังซิงก์ตารางกะไม่เสร็จ รอสักครู่แล้วกดใหม่'); return; }
    var key = TK.addOnce(d, x.t, du, new Date()); if (!key) { bad('เพิ่มไม่ได้ ลองเปลี่ยนวันที่'); return; }
    d.savedAt = Date.now(); localStorage.setItem(RK, JSON.stringify(d)); roster = d; sync.changed();
    await saveCfg(function (z) { z.added[id] = key; });
    shut(); draw(); toast('เพิ่มในงานหัวหน้าแล้ว');
  }

  /* ช่อง "กำลังเก็บ" */
  var WI = { ont: ['ส่งออกทันวัน', 'กะสุดท้ายตอบ “ส่งไม่ทันกี่ออเดอร์” ตอนปิดกะ ตอบครบ 8 ใน 10 วันของเดือน แล้วขึ้นเป็นตัวชี้วัดให้เอง', 'คลังกลุ่มบนสุด 20% ส่งทัน 99.5% ขึ้นไป (ผลสำรวจ WERC 2026 สหรัฐฯ)'],
    acc: ['ส่งถูก', 'จดทุกครั้งที่เจอของผิดในสมุดกะ แท็บส่งผิด และกดไม่มีเมื่อกะนั้นไม่เจอ ตอบครบ 8 ใน 10 กะ แล้วขึ้นเป็นตัวชี้วัดให้เอง', 'คลังกลุ่มบนสุด 20% หยิบถูก 99.7% ขึ้นไป (ผลสำรวจ WERC 2026 สหรัฐฯ)'],
    cost: ['ค่าของใช้ต่อออเดอร์', 'เบิกของผ่านแอปครบทั้งเดือน แล้วคิดให้เองเมื่อจบเดือน', 'รายละเอียดอยู่ที่คลังของใช้ แท็บสรุปเดือน'] };
  function waitD(k) { if (k === 'safe') return safeD(); var w = WI[k]; open(w[0] + ' ' + C.name(c.m), '<p style="font-weight:600">' + esc((V.waits(c).filter(function (x) { return x[0] === k; })[0] || [])[2] || '') + '</p><p style="margin-top:6px">' + w[1] + '</p><p class="nt">' + w[2] + '</p>'); }
  function safeD() {
    var L = c.safe.slice().sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    open('อุบัติเหตุ', (L.length ? '<ul class="lst">' + L.map(function (x) { return '<li><span class="n">◆</span><span>' + C.dn(x.d) + ' ' + esc(x.t) + '</span><em>' + (head() ? '<button type="button" class="btn sm" data-a="unsafe" data-at="' + (+x.at || 0) + '">ลบ</button>' : '') + '</em><small>' + (x.fix ? 'แก้: ' + esc(x.fix) : 'ยังไม่ได้ใส่วิธีแก้') + '</small></li>'; }).join('') + '</ul>' : '<p class="nt t0">ไม่มีจดไว้ ถ้าเกิดเหตุให้จดวันนั้นเลย</p>') +
      (head() ? '<h3>จดเหตุใหม่</h3><div class="fr"><label for="k-sd">วันที่</label><input class="fld" type="date" id="k-sd" value="' + c.today + '" max="' + c.today + '"></div><div class="fr"><label for="k-st">เกิดอะไรขึ้น (ไม่ต้องใส่ชื่อคน)</label><input class="fld w" id="k-st" maxlength="160" autocomplete="off"></div><div class="fr"><label for="k-sf">แก้ยังไง</label><input class="fld w" id="k-sf" maxlength="160" autocomplete="off"></div>' + BAD : ''), head() ? pri('safe', 'จดไว้') : '');
  }

  /* ส่งเจ้านาย */
  var pic = null;
  async function boss() {
    if (!S.pk) S.pk = c.phone ? 'line' : 'a4';
    var a4 = S.pk === 'a4', share = c.phone && G.TeamKpiPic.canShare(); pic = null;
    open('ส่งเจ้านาย', '<div class="act" style="margin-bottom:12px"><div class="seg"><button type="button" data-pk="a4" aria-pressed="' + a4 + '">A4</button><button type="button" data-pk="line" aria-pressed="' + !a4 + '">รูป LINE</button></div><label style="display:inline-flex;gap:7px;align-items:center"><input type="checkbox" id="k-ask"' + (S.ask ? ' checked' : '') + '> ใส่ข้อเสนอจัดคนด้วย</label></div><div class="desk"></div>' + BAD, a4 ? pri('print', 'พิมพ์ A4') : pri('line', share ? 'ส่งรูป' : 'คัดลอกรูป', ' disabled'), 'big-d');
    var d = $('dlg').querySelector('.desk'), pad = c.phone ? 20 : 36;
    if (a4) {
      d.innerHTML = '<div class="fit">' + V.paper(c, S.ask) + '</div>';
      var f = d.firstChild, p = f.firstChild, w = d.clientWidth - pad, z = Math.min(1, w / 794);
      f.style.width = '794px'; f.style.transform = 'scale(' + z + ')'; f.style.marginLeft = Math.max(0, (w - 794 * z) / 2) + 'px'; d.style.height = p.offsetHeight * z + pad + 'px';
      return;
    }
    try { var cv = await G.TeamKpiPic.draw(c, S.ask); if (S.pk !== 'line' || !d.isConnected) return; cv.style.width = '540px'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'รูปสรุป KPI ' + C.name(c.m)); d.appendChild(cv); pic = await G.TeamKpiPic.file(cv, 'KPI-' + c.m + '.png'); var bt = $('dlg').querySelector('[data-a=line]'); if (bt) bt.disabled = false; } catch (e) { bad('ทำรูปไม่ได้ ลองใหม่อีกครั้ง'); }
  }
  async function excel(b) {
    await busy(b, async function () {
      var E = await G.TeamKpiFile.xlsx(), w = E.utils.book_new();
      V.sheets(c).forEach(function (s) { var ws = E.utils.aoa_to_sheet(s[1]); ws['!cols'] = s[1][0].map(function (h, i) { return { wch: Math.max(10, Math.min(28, String(h).length + 2, 28), i ? 0 : 12) }; }); E.utils.book_append_sheet(w, ws, s[0]); });
      E.writeFile(w, 'KPI-ทีม-' + c.m + '.xlsx');
    });
  }

  /* ══ ปุ่ม ══ */
  var ACT = {
    demo: function () { demo = demo ? null : G.TeamKpiDemo.make(today()); S.m = ''; S.k = 'fit'; S.sim = 0; draw(); },
    imp: impA, goals: goalD, out: boss, pick: function () { $('k-in').click(); }, xl: excel,
    'import': function (b) { return busy(b, async function () { var f = file; if (!f) return; await save(K.old, function (v) { return { v: 1, file: f.name, at: Date.now(), by: gate.name(), days: Object.assign({}, v && v.days, f.r.days) }; }); file = null; S.m = ''; shut(); draw(); toast('เอาเข้าแล้ว ' + C.dn(f.r.from) + ' – ' + C.dn(f.r.to)); }); },
    unimp: function (b) { if (b.dataset.sure) return busy(b, async function () { await save(K.old, function () { return { v: 1, days: {} }; }); S.m = ''; shut(); draw(); toast('เอาข้อมูลไฟล์เดิมออกแล้ว'); }); b.dataset.sure = '1'; b.textContent = 'กดอีกครั้งเพื่อเอาออก'; },
    goal: function (b) { var g = goalRead(), f = $('k-tf').value; if (g.wrong) { g.wrong.focus(); bad('ช่องที่ขึ้นขอบส้มใส่เลขไม่ถูก'); return; } return busy(b, async function () { await saveCfg(function (x) { x.t = C.setGoals(x.t, f, g.N); }); shut(); draw(); toast('ใช้เป้าใหม่ตั้งแต่ ' + C.name(f)); }); },
    task: function (b) { return busy(b, function () { return addTask(b.dataset.id); }); },
    safe: function (b) { var d = $('k-sd').value, t = $('k-st').value.trim(), f = $('k-sf').value.trim(); if (!C.isDate(d) || d > c.today || !t) { bad('ใส่วันที่และเกิดอะไรขึ้นก่อน'); return; } return busy(b, async function () { await save(K.safe, function (v) { return { items: ((v && v.items) || []).concat([{ d: d, t: t, fix: f, by: gate.name(), at: Date.now() }]) }; }); build(); safeD(); dirty = true; toast('จดแล้ว'); }); },
    unsafe: function (b) { if (b.dataset.sure) return busy(b, async function () { await save(K.safe, function (v) { return { items: ((v && v.items) || []).filter(function (x) { return String(+x.at || 0) !== b.dataset.at; }) }; }); build(); safeD(); dirty = true; }); b.dataset.sure = '1'; b.textContent = 'ลบแน่นะ'; },
    // วันที่ระบบเดาถูกอยู่แล้ว: เลือกวันเดิมในช่องวันที่ เบราว์เซอร์ไม่แจ้งว่าเปลี่ยน เลยต้องมีปุ่มยืนยันให้บันทึก
    cut: function (b) { return busy(b, async function () { var d = c.cut; await saveCfg(function (x) { x.cut = d; }); S.cut = c.cut = d; c.auto = false; reEv(); var i = $('k-cut'); if (i) i.focus({ preventScroll: true }); toast('ใช้ ' + C.dn(d) + ' เป็นวันเริ่มลดคนแล้ว'); }); },
    print: function () { $('kpi-print').innerHTML = V.paper(c, S.ask); G.print(); },
    line: function (b) { return busy(b, async function () { if (!pic) return; var r = await G.TeamKpiPic.send(pic, c.phone && G.TeamKpiPic.canShare()); if (r === 'copy' || r === 'file') toast(r === 'copy' ? 'คัดลอกรูปแล้ว ไปวางใน LINE ได้เลย' : 'โหลดรูปแล้ว เครื่องนี้คัดลอกรูปไม่ได้'); }); },
    retry: function () { boot(); },
  };
  D.addEventListener('click', function (e) {
    var on = function (s) { return e.target.closest ? e.target.closest(s) : null; }, b;
    if (e.target === $('dlg') || on('[data-x]')) return shut();
    if ((b = on('[data-a]')) && ACT[b.dataset.a]) return ACT[b.dataset.a](b);
    if (on('[data-imp]')) return impA();
    if (!c) return;
    if ((b = on('[data-mo]'))) { S.m = b.dataset.mo; draw(); var f = D.querySelector('[data-mo="' + S.m + '"]'); if (f) f.focus({ preventScroll: true }); return; }
    if ((b = on('[data-row]'))) { S.k = c.k = b.dataset.row; if (phone()) return sheet(); drawScore(); V.evidence(c, $('ev')); var q = D.querySelector('[data-row="' + S.k + '"] button'); if (q) q.focus({ preventScroll: true }); return; }
    if ((b = on('[data-go]'))) { S.k = c.k = 'fit'; S.sim = c.sim = b.dataset.go === 'sim' ? 1 : 0; if (phone()) return sheet(); drawScore(); V.evidence(c, $('ev')); $('ev').scrollIntoView({ block: 'start', behavior: G.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return; }
    if ((b = on('[data-sim]'))) { S.sim = c.sim = +b.dataset.sim; return reEv(); }
    if ((b = on('[data-b]'))) { setBase(c.base + +b.dataset.b); if (!phone()) drawTodo(); else dirty = true; reEv(); var z = D.querySelector((phone() ? '#k-es' : '#ev') + ' [data-b="' + b.dataset.b + '"]'); if (z) z.focus({ preventScroll: true }); return; }
    if ((b = on('#k-vw button'))) { S.v = +b.dataset.v; return draw(); }
    if ((b = on('[data-add]'))) return addD(b.dataset.add);
    if ((b = on('[data-wait]'))) return waitD(b.dataset.wait);
    if ((b = on('[data-pk]'))) { S.pk = b.dataset.pk; return boss(); }
  });
  D.addEventListener('input', function (e) { if (e.target.dataset && /^(load|fit)\./.test(e.target.dataset.i || '')) goalTry(); });
  D.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'k-in') { var f = t.files[0]; takeFile(f); t.value = ''; }
    if (t.id === 'k-cut' && C.isDate(t.value)) { S.cut = c.cut = t.value; c.auto = false; reEv(); if (head()) saveCfg(function (x) { x.cut = S.cut; }).catch(function (er) { toast(errText(er)); }); }
    if (t.id === 'k-ask') { S.ask = t.checked; boss(); }
    if (t.id === 'k-ts') { S.m = t.value; draw(); var s = $('k-ts'); if (s) s.focus({ preventScroll: true }); }
  });
  $('dlg').addEventListener('close', closed);
  ['dragover', 'drop', 'dragleave'].forEach(function (n) { D.addEventListener(n, function (e) { if (!head() || !e.dataTransfer) return; var z = $('dlg').querySelector('.drop'); if (n !== 'dragleave') e.preventDefault(); if (z) z.classList.toggle('over', n === 'dragover'); if (n === 'drop') takeFile(e.dataTransfer.files[0]); }); });
  var rz = null, lw = G.innerWidth;
  G.addEventListener('resize', function () { if (G.innerWidth === lw) return; lw = G.innerWidth; clearTimeout(rz); rz = setTimeout(function () { if (!$('dlg').open) draw(); else dirty = true; }, 140); });
  G.addEventListener('storage', function (e) { if (e.key === RK) { roster = read(RK); draw(); } });

  /* ══ เริ่ม ══ */
  async function boot() {
    $('k-load').hidden = false; $('k-load').textContent = 'กำลังโหลด…';
    var r = await gate.ready; db = r.db; role = r.role;
    if (role !== 'head' && role !== 'lead' && role !== 'viewer') { $('k-load').innerHTML = '<div class="empty"><b>หน้านี้สำหรับหัวหน้า</b><div class="act"><a class="btn" href="../' + gate.q() + '">กลับหน้าแรก</a></div></div>'; return; }
    try { (await db.kvGet([K.cfg, K.old, K.safe])).forEach(take); }
    catch (e) { $('k-load').innerHTML = '<div class="empty"><b>โหลดไม่ได้</b>' + esc(errText(e)) + '<div class="act"><button type="button" class="btn" data-a="retry">ลองใหม่</button></div></div>'; return; }
    roster = read(RK);
    if (gate.demo() && G.TeamKpiDemo) demo = G.TeamKpiDemo.make(today());
    if (!sync) {
      db.onChange(function (row) { if (row && String(row.k).indexOf('kpi/') === 0) { take(row); draw(); } });
      sync = G.TeamSync.create({ ready: gate.ready, project: function () { return gate.demo() ? 'demo' : ((G.TEAM_CONFIG && G.TEAM_CONFIG.url) || ''); }, key: G.TeamSync.STATE,
        store: { getItem: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, setItem: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } },
        me: function () { return gate.name(); }, get: function () { return read(RK) || {}; }, put: function (d) { var o = JSON.parse(JSON.stringify(d || {})); o.savedAt = Date.now(); try { localStorage.setItem(RK, JSON.stringify(o)); } catch (e) {} roster = o; draw(); return {}; },
        ask: function (m) { return G.confirm(m); }, canApply: function () { return true; },
        status: function (st, i) { $('k-state').textContent = st === 'offline' || st === 'error' || st === 'login' ? '⚠ ' + ((i && i.error) || 'ซิงก์ไม่ได้') : st === 'saving' || st === 'pending' ? 'กำลังบันทึก…' : ''; if (!booted && st !== 'pending' && st !== 'saving') { booted = true; draw(); } } });
      sync.start(); D.addEventListener('visibilitychange', function () { if (!D.hidden) sync.poll(); });
    }
    if (demo || (roster && Array.isArray(roster.employees)) || (kv[K.old] && kv[K.old].v)) booted = true;
    draw(); loadStore();
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(draw);
  }
  G.TeamKpiApp = { state: S, ctx: function () { return c; }, draw: draw, takeFile: takeFile };
  boot();
})(window);
