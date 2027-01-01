/**
 * @file stats-app.js — หน้าสถิติยอดส่ง: โหลด วาด แก้เลข วางไฟล์เดิม ส่งเจ้านาย (ตัวเลข stats-core.js · ฉากกล่อง stats-stage.js)
 *
 * ข้อมูลเข้า: kpi/promo {v, file, at, by, sets: {ชุด: {ปี: [12 ช่อง]}}, ok: {ช่องที่ดูแล้วว่าถูก: 1}}   เลขจากไฟล์ของหัวหน้าเดิม + ที่หัวหน้าแก้
 *            kpi/old   ยอดรายวันจากไฟล์ KPI เดิม (หน้า KPI ทีม) · สมุดกะในเครื่อง (wms:team:roster ซิงก์ด้วย team-sync.js) ยอดรายวันที่ทีมกรอก
 * ช่องที่ไฟล์ไม่มี แอปรวมจากยอดรายวันให้ทุกครั้งที่เปิด ไม่บันทึกซ้ำ แก้ยอดของวันในสมุดกะแล้วเลขตามเอง
 * บันทึกได้เฉพาะหัวหน้า (ฐานกันอีกชั้น: kv_save) · หัวหน้ากะ / ดูอย่างเดียว เปิดดูได้ · พนักงานไม่เห็น (team_staff_hidden)
 */
(function (G) {
  'use strict';

  var H = G.StatsCore, T3 = G.StatsStage, D = G.document, gate = G.TeamGate, RK = 'wms:team:roster', $ = function (i) { return D.getElementById(i); };
  var still = G.matchMedia('(prefers-reduced-motion:reduce)').matches, Y0 = .46, TILT = .44;
  var PATH = { left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>', up: '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' };
  function nf(x) { return Math.round(x).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ic(k) { return '<svg class="h-ic" viewBox="0 0 24 24" aria-hidden="true">' + PATH[k] + '</svg>'; }
  function pc(p) { var a = Math.abs(p); return (a < 1 ? a.toFixed(1) : Math.round(a)) + '%'; }
  function sign(p) { return (p >= 0 ? '+' : '−') + pc(p); }
  function more(p, w) { return Math.abs(p) < .5 ? 'เท่ากับ' + w : (p > 0 ? 'มากกว่า' : 'น้อยกว่า') + w + ' ' + pc(p); }
  /** ช่องที่ยังเอาไปเทียบไม่ได้ บอกว่าเพราะอะไร */
  function mark(c) { return !c ? '' : c.upto ? 'ถึงวันที่ ' + c.upto : c.miss ? 'ขาดยอด ' + c.miss.length + ' วัน' : ''; }
  function errText(e) { return (e && e.message) || 'ต่อเน็ตไม่ได้ ลองใหม่'; }

  var S = { set: 'm', hl: null, pick: null, tab: 0, yaw: Y0 }, V = {}, TODAY = '', DAILY = {}, NORM = null, OK = {}, hov = null, hit = [], anim = null, rolled = false;
  var db = null, role = null, sync = null, kv = {}, roster = null, demo = null, seen = '', shown = false;

  /* ── ข้อมูล ─────────────────────────────── */
  function head() { return role === 'head'; }
  function read() { try { var v = JSON.parse(G.localStorage.getItem(RK) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function today() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  function saved() { var v = kv[H.K.promo] && kv[H.K.promo].v; return v && v.sets && Object.keys(v.sets).length ? v : demo ? { sets: demo.sets, ok: {} } : null; }
  /** วันหยุด = อยู่ในรายการวันหยุด หรือตารางกะไม่มีใครเข้าเลยทุกกะ · ไม่รู้ = ถือว่าขาดยอด จะได้มีคนไปกรอก */
  function offDay(data, d) {
    if (!data) return false; if ((data.holidays || []).some(function (h) { return h && h.date === d; })) return true;
    if (!Array.isArray(data.employees)) return false;
    var know = false, n = 0; G.WmsShifts.order(data.shiftDefs, d).forEach(function (id) { var h = G.RosterCalc.headcount(data, d, id); if (h) { know = true; n += h.total; } }); return know && !n;
  }
  /** คิดเลขใหม่ทั้งหน้า · คืน false เมื่อไม่มีอะไรเปลี่ยน (ซิงก์เข้ามาเรื่อย ๆ จะได้ไม่วาดซ้ำ) */
  function build() {
    var v = saved(), data = demo ? null : roster, old = demo ? demo.old : kv[H.K.old] && kv[H.K.old].v, m = H.dayMap(data && data.shiftLog, old), t = today(), k = JSON.stringify([t, v && v.sets, v && v.ok, m.n, data && [data.holidays, (data.periods || []).length, (data.employees || []).length]]);
    if (k === seen) return false; seen = k; TODAY = t; OK = (v && v.ok) || {}; V = {}; DAILY = {}; NORM = null; if (!v) return true;
    var r = H.fill(H.unpack(v.sets), { n: m.n, today: t, off: function (d) { return !!m.off[d] || offDay(data, d); } }); V = r.V; DAILY = r.daily; NORM = r.norm; return true;
  }
  function empty() { return !saved(); }
  function odds() { return H.odd(V, DAILY, OK); }
  function sets() { return H.SETS.filter(function (s) { return H.years(V, s.k).length; }); }
  function set() { return H.S(S.set); }
  function ys() { return H.years(V, S.set); }
  /** ชุดกับปีที่เลือกต้องมีเลขจริง · ค่าเริ่ม = ปีล่าสุดที่มีช่องครบแล้วอย่างน้อยหนึ่งช่อง */
  function fix() {
    if (!ys().length) S.set = sets()[0].k; var y = ys(); if (y.indexOf(S.hl) >= 0) return;
    var full = y.filter(function (q) { return H.got(H.row(V, S.set, q)).length; }); S.hl = (full.length ? full : y)[(full.length || y.length) - 1];
  }
  /** สีของปีบนพื้นสว่าง/มืด — ปีที่เลือกเป็นสีกล่อง */
  function yc(y) { var a = ys(), i = a.indexOf(y); return y === S.hl ? 'var(--kr)' : 'var(--r' + (a.length < 2 ? 3 : Math.round(i / (a.length - 1) * 4)) + ')'; }

  /* ── บันทึก — ชนกับอีกเครื่อง = เอาของล่าสุดมาแก้ใหม่ ─── */
  function take(r) { if (!r || (kv[r.k] && kv[r.k].rev > r.rev && r.rev > 0)) return; kv[r.k] = r.rev > 0 ? { v: r.v, rev: r.rev } : null; }
  async function save(change) {
    if (!head()) throw new Error('เฉพาะหัวหน้าแก้เลขหน้านี้ได้'); var K = H.K.promo;
    for (var i = 0; i < 4; i++) {
      var cur = kv[K] || { rev: 0 }, v = JSON.parse(JSON.stringify(cur.v && cur.v.sets ? cur.v : saved() || { sets: {} })); v.v = 1; v.ok = v.ok || {}; change(v);
      var r = await db.kvSave([{ k: K, v: v, base: cur.rev }], gate.name()); if (!r.conflict) { take({ k: K, v: v, rev: r.revs[K] }); return build(); } take(r.conflict[0]);
    }
    throw new Error('มีเครื่องอื่นบันทึกพร้อมกัน ลองใหม่อีกครั้ง');
  }

  /* ── ภูเขากล่อง ─────────────────────────────── */
  function model() {
    var s = set(), a = ys(), v = {}, mx = H.max(V, S.set), top = mx ? mx.v : 1;
    a.forEach(function (y) { v[y] = Array.from({ length: 12 }, function (q, i) { var c = H.at(V, S.set, y, i); if (!c) return y === a[a.length - 1] && a.length > 1 && H.row(V, S.set, y).slice(i).every(function (z) { return z === null; }) ? { v: 0, ghost: 0 } : null; if (!mx) top = Math.max(top, c.v); if (c.upto) { var g = H.guess(V, S.set, y, i); return { v: c.v, part: mark(c), ghost: Math.max(c.v * 1.05, g ? g.v : 0) }; } return { v: c.v, part: mark(c) }; }); });
    return { ys: a, v: v, hl: S.hl, pick: S.pick, box: s.box, max: top, lab: s.lab, flag: mx ? { y: mx.y, i: mx.i, t: 'สูงสุด ' + nf(mx.v) } : null };
  }
  function wire() { var a = [1, 2, 3, 4, 5], v = {}; a.forEach(function (y) { v[y] = Array.from({ length: 12 }, function (q, i) { return { v: 0, ghost: (y * 11 + Math.sin(i * .9) * 5 + i * 1.3) * 1000 }; }); }); return { ys: a, v: v, hl: 0, pick: null, box: 1e9, max: 78000, lab: function (i) { return H.MON[i]; }, flag: null }; }
  var M = null;
  function view(W, H2, ph) { return { yaw: S.yaw + (ph ? .16 : 0), tilt: TILT, px: ph ? 10.5 : 13, yy: ph, cap: ph ? 8.4 : 6.2, pad: ph ? [30, 8, 24, 20] : [86, 20, 88, 62], hk: ph ? .5 : .49, umax: 86, nobg: 1, hov: hov }; }
  function paint(now) {
    var c = $('h-cv'); if (!c || !M) return; var W = c.clientWidth, h = c.clientHeight, r = Math.min(3, G.devicePixelRatio || 1); if (!W) return;
    if (c.width !== Math.round(W * r) || c.height !== Math.round(h * r)) { c.width = Math.round(W * r); c.height = Math.round(h * r); }
    var g = c.getContext('2d'), v = view(W, h, W < 620); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, h);
    if (anim) { var t = (now - anim.t) / anim.d; if (t >= 1) { anim = null; } else { var n = M.ys.length, a = anim; v.fall = a.fall; v.grow = function (z, x) { var d = (z / n * .42 + x / 12 * .26) * (a.fall ? 1 : .7), p = Math.max(0, Math.min(1, (t - d) / (1 - .68 * (a.fall ? 1 : .7)))); return a.fall ? p : 1 - Math.pow(1 - p, 3); }; roll(Math.min(1, t * 1.05)); } }
    hit = T3.draw(g, W, h, M, v); if (anim) requestAnimationFrame(paint); else roll(1);
  }
  function rise(fall) { M = empty() ? wire() : model(); if (still || empty()) { anim = null; rolled = true; return paint(0); } anim = { t: performance.now(), d: fall ? 1900 : 620, fall: fall }; requestAnimationFrame(paint); }
  function roll(t) { var e = $('h-big'); if (!e || (rolled && t < 1)) return; var n = +e.dataset.n; e.textContent = nf(n * (1 - Math.pow(1 - t, 4))); if (t >= 1) rolled = true; }
  function redraw() { if (!anim) requestAnimationFrame(paint); }

  /* ── คำบนฉาก ─────────────────────────────── */
  function range(k, y) { var a = H.row(V, k, y), b = H.row(V, k, y - 1), L = []; a.forEach(function (x, i) { if (x !== null && b[i] !== null) L.push(i); }); var s = H.S(k); return L.length === 12 ? 'ทั้งปี ' : L.length && L[L.length - 1] === L.length - 1 && L.length > 1 ? s.lab(0) + ' ถึง ' + s.lab(L.length - 1) + ' ' : L.length === 1 ? s.lab(L[0]) + ' ' : 'นับเฉพาะ ' + L.length + ' ครั้งที่มีเลขทั้งสองปี '; }
  function say() {
    var s = set(), y = S.hl, c, p, h, n, q;
    if (S.pick === null) { c = H.cmp(V, S.set, y); n = c.a; var full = c.n === 12; h = (s.k === 'm' ? 'ปี ' + y + (full ? ' ส่ง' : ' ส่งแล้ว') : s.say + ' ปี ' + y + ' รวม'); p = c.cn ? range(S.set, y) + more(c.pct, 'ปีก่อน') : c.n ? 'ปีแรกที่เก็บเลข ยังไม่มีปีก่อนให้เทียบ' : 'เริ่มเทียบเมื่อครบ' + s.u + 'แรก'; if (!c.n) { q = V[S.set][y].filter(Boolean); n = q.reduce(function (t, x) { return t + x.v; }, 0); h += q.length === 1 ? ' นับ' + mark(q[0]) : ''; } }
    else { var a = H.at(V, S.set, y, S.pick); h = s.full(S.pick) + ' ' + y; if (!a) { q = H.guess(V, S.set, y, S.pick); n = q ? q.v : 0; h += q ? ' คาดว่า' : ' ไม่มีเลข'; p = q ? 'ดูจาก 3 ครั้งล่าสุด' + (q.sea ? ' ปรับตามช่วงนี้ของทุกปี' : '') + (q.off ? ' ปกติคลาดราว ' + q.off + '%' : '') : 'ยังไม่มีเลขพอให้คาด'; if (!q) n = null; } else { n = a.v; var b = H.val(V, S.set, y - 1, S.pick); p = a.upto ? 'นับถึงวันที่ ' + a.upto + ' ยังไม่จบ จึงยังไม่เทียบ' : a.miss ? mark(a) + ' จึงยังไม่เทียบ' : b === null ? 'ไม่มีเลขปีก่อนให้เทียบ' : more(H.pct(a.v, b), 'ปีก่อน') + ' ซึ่งได้ ' + nf(b); } }
    $('h-say').innerHTML = '<h2><span>' + esc(h) + '</span>' + (n === null ? '' : '<b><i id="h-big" data-n="' + Math.round(n) + '">' + (rolled || still ? nf(n) : '0') + '</i> <small>ออเดอร์</small></b>') + '</h2><p>' + esc(p) + '</p>';
  }
  function chips() {
    $('h-sets').innerHTML = sets().map(function (s) { return '<button type="button" data-set="' + s.k + '" aria-pressed="' + (s.k === S.set) + '"><span class="h-w">' + s.n + '</span><span class="h-p">' + s.s + '</span></button>'; }).join('');
    var a = ys(), n = a.length; $('h-yrs').innerHTML = a.map(function (y, i) { return '<button type="button" data-y="' + y + '" aria-pressed="' + (y === S.hl) + '"><i style="background:' + T3.rgb(y === S.hl ? T3.KRAFT : T3.ramp(i, n)) + '"></i>' + y + '</button>'; }).join('');
    $('h-unit').innerHTML = '<svg viewBox="0 0 22 20" aria-hidden="true"><path d="M1 6 8 3l13 3-7 4z" fill="#F0C894"/><path d="M1 6v9l13 4v-9z" fill="#DBA868"/><path d="M14 10l7-4v9l-7 4z" fill="#A87C45"/></svg>กล่องละ ' + nf(set().box) + ' ออเดอร์';
  }

  /* ── แผงข้าง: ทั้งปี หรือเดือนที่เลือก ─────────── */
  function side() {
    var s = set(), a = ys(), i = S.pick, R = [], mx, la = a[a.length - 1];
    if (i === null) a.forEach(function (y) { var c = H.cmp(V, S.set, y); R.push({ y: y, v: c.a, d: c.pct, s: c.n < 12 ? c.n + ' ' + s.u : '' }); });
    else { a.forEach(function (y) { var c = H.at(V, S.set, y, i), b = H.val(V, S.set, y - 1, i), g = !c && y === la ? H.guess(V, S.set, y, i) : null; R.push({ y: y, v: c ? c.v : g ? g.v : null, g: !!g, d: H.val(V, S.set, y, i) !== null && b !== null ? H.pct(c.v, b) : null, s: mark(c) ? mark(c) : g ? 'คาด' : c ? '' : 'ไม่มีเลข' }); }); if (H.val(V, S.set, la, i) !== null) { var g2 = H.guess(V, S.set, la + 1, i); if (g2 && nextY(i) === la + 1) R.push({ y: la + 1, v: g2.v, g: true, d: null, s: 'คาด' }); } }
    mx = Math.max.apply(0, R.map(function (r) { return r.v || 0; })) || 1;
    var F = facts(i);
    $('h-side').innerHTML = '<div class="h-sh"><button type="button" data-st="-1" aria-label="ก่อนหน้า">' + ic('left') + '</button><h3>' + (i === null ? (s.k === 'm' ? 'ทั้งปี' : 'รวมทั้งปี') : s.full(i)) + '</h3><button type="button" data-st="1" aria-label="ถัดไป">' + ic('right') + '</button></div><div class="h-yb">' + R.map(function (r) {
      return '<button type="button" class="h-yr' + (r.y === S.hl ? ' h-on' : '') + (r.g ? ' h-gs' : '') + '"' + (a.indexOf(r.y) < 0 ? ' disabled' : ' data-y="' + r.y + '"') + '><span class="h-l">' + r.y + '</span><span class="h-v">' + (r.v === null ? '<em>ไม่มีเลข</em>' : (r.g ? '≈ ' : '') + nf(r.v)) + (r.s && r.v !== null ? '<small>' + r.s + '</small>' : '') + '</span><span class="h-d">' + (r.d === null ? '' : (r.d >= 0 ? '+' : '−') + pc(r.d)) + '</span><span class="h-b"><i style="width:' + (r.v ? Math.max(1.5, r.v / mx * 100) : 0) + '%;' + (r.g ? '' : 'background:' + yc(r.y)) + '"></i></span></button>';
    }).join('') + '</div>' + (F.length ? '<ul class="h-fx">' + F.map(function (f) { return '<li>' + f + '</li>'; }).join('') + '</ul>' : '');
  }
  /** ช่องเดือน i ครั้งถัดไปอยู่ปีไหน */
  function nextY(i) { return +TODAY.slice(0, 4) + 543 + (i < +TODAY.slice(5, 7) - 1 ? 1 : 0); }
  function facts(i) {
    var s = set(), y = S.hl, a = H.row(V, S.set, y), f = [], got = H.got(a); if (!got.length) return f;
    if (i === null) { var j = a.indexOf(Math.max.apply(0, got)); f.push('มากสุดของปี ' + y + ' คือ <b>' + s.full(j) + ' ' + nf(a[j]) + '</b>'); var p = H.passed(V, S.set, y); if (p !== null && s.k === 'm') f.push('แซงยอดทั้งปี ' + (y - 1) + ' ตั้งแต่<b>' + H.MONF[p] + '</b>'); if (s.k === 'm') f.push('เฉลี่ยเดือนละ <b>' + nf(H.total(a) / got.length) + '</b>'); else { var b = H.row(V, 'm', y), t = 0, u = 0; a.forEach(function (x, q) { if (x !== null && b[q] !== null) { t += x; u += b[q]; } }); if (u) f.push('เท่ากับ <b>' + Math.round(t / u * 100) + '%</b> ของยอดทั้งเดือน'); } return f; }
    if (a[i] === null) return f;
    f.push('อันดับ <b>' + (got.filter(function (x) { return x > a[i]; }).length + 1) + '</b> จาก ' + got.length + ' ' + s.u + 'ของปี ' + y);
    var m = H.val(V, 'm', y, i); if (s.k !== 'm' && m) f.push(H.span(s.k, y - 543, i) + ' วันนี้เท่ากับ <b>' + Math.round(a[i] / m * 100) + '%</b> ของทั้งเดือน');
    return f;
  }

  /* ── โปรที่กำลังมา ─────────────────────────── */
  function promo() {
    var L = H.coming(V, TODAY, 5).map(function (x) { x.s = H.S(x.k); x.g = H.guess(V, x.k, x.y, x.i); x.d = x.g ? x.g.v / x.days : 0; x.p = H.val(V, x.k, x.y - 1, x.i); return x; }), mx = Math.max.apply(0, L.map(function (x) { return x.d; }).concat((NORM || 0) * 1.5, 1));
    $('h-promo').innerHTML = '<div class="h-ph"><h3>โปรที่กำลังมา</h3><span class="h-nt">' + (NORM ? 'คาดต่อวัน เทียบวันปกติ ' + nf(NORM) + ' ออเดอร์' : 'คาดต่อวัน') + '</span></div><div class="h-pl' + (NORM ? '' : ' h-no') + '" style="--n:' + (NORM || 0) / mx * 100 + '%">' + L.map(function (x) {
      return '<button type="button" class="h-pr" data-go="' + x.k + ':' + x.i + '"><span class="h-pd"><b>' + (x.k === 'd' ? 'โปร ' + x.s.lab(x.i) : x.s.s + ' ' + H.MON[x.i]) + '</b><small>' + (x.run ? 'กำลังนับ' : x.left === 0 ? 'วันนี้' : x.left === 1 ? 'พรุ่งนี้' : 'อีก ' + x.left + ' วัน') + '</small></span><span class="h-pb"><u></u><i style="width:' + x.d / mx * 100 + '%"></i><small>' + (x.g ? 'รวมราว ' + nf(Math.round(x.g.v / 50) * 50) : 'ยังไม่มีเลขพอให้คาด') + (x.c ? '<em>นับแล้ว ' + nf(x.c.v) + '</em>' : x.p ? '<em>ปีก่อน ' + nf(x.p) + '</em>' : '') + '</small></span><b class="h-pv">' + (!x.g ? '' : NORM ? (x.d / NORM).toFixed(1) + ' เท่า' : nf(x.d)) + '</b></button>';
    }).join('') + '<span class="h-pn"></span></div>';
  }

  /* ── เทียบปีก่อนทีละเดือน ──────────────────── */
  function yoySay() {
    var y = S.hl, s = set(), L = []; ys().forEach(function (Y) { if (Y <= y) H.row(V, S.set, Y).forEach(function (v, i) { var b = H.val(V, S.set, Y - 1, i); if (v !== null && b !== null) L.push({ p: H.pct(v, b), i: i, y: Y }); }); });
    var me = L.filter(function (x) { return x.y === y; }); if (!me.length) return null; var la = L[L.length - 1], n = 0; for (var j = L.length - 2; j >= 0 && (L[j].p > 0) !== (la.p > 0); j--) n++;
    if (la.p < 0 && n >= 4) return s.lab(la.i) + ' น้อยกว่าปีก่อน ครั้งแรกหลังโตติดกัน ' + n + ' ' + s.u;
    if (la.p > 0 && n >= 3) return s.lab(la.i) + ' กลับมาโต หลังลดติดกัน ' + n + ' ' + s.u;
    var u = me.filter(function (x) { return x.p > 0; }).length; return u === me.length ? 'มากกว่าปีก่อนทุก' + s.u : u === 0 ? 'น้อยกว่าปีก่อนทุก' + s.u : 'มากกว่าปีก่อน ' + u + ' จาก ' + me.length + ' ' + s.u;
  }
  function yoy() {
    var e = $('h-yoy'), t = yoySay(), W = Math.max(260, e.clientWidth - 32), h = $('h-main').clientWidth < 620 ? 190 : 238, s = set(), y = S.hl;
    if (!t) { e.innerHTML = '<div class="h-ph"><h3>เทียบปีก่อน</h3></div><p class="h-mt">' + (H.got(H.row(V, S.set, y)).length ? y + ' เป็นปีแรกที่เก็บเลขชุดนี้ เริ่มเทียบได้ปีหน้า' : 'ปี ' + y + ' ยังไม่จบ' + s.u + 'แรก จบแล้วจะเทียบให้') + '</p>'; return; }
    var P = H.row(V, S.set, y).map(function (v, i) { var b = H.val(V, S.set, y - 1, i); return v !== null && b !== null ? H.pct(v, b) : null; }), ok = P.filter(function (x) { return x !== null; }), hi = Math.max.apply(0, ok.concat(10)), lo = Math.min.apply(0, ok.concat(0)), cap = Math.min(hi, H.med(ok.map(Math.abs)) * 3.2 + 40); hi = Math.min(hi, cap);
    var tp = 20, bt = 24 + (lo < 0 ? 16 : 0), k = (h - tp - bt) / (hi - lo), z = tp + hi * k, cw = W / 12, bw = Math.min(30, cw * .62), o = '';
    P.forEach(function (p, i) { var x = cw * (i + .5); if (p !== null) { var q = Math.min(p, hi), hh = Math.max(2, Math.abs(q) * k), up = p >= 0, yy = up ? z - hh : z, r = Math.min(4, hh); o += '<path class="' + (up ? 'h-u' : 'h-n') + '" d="' + (up ? 'M' + (x - bw / 2) + ' ' + z + 'V' + (yy + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'H' + (x + bw / 2 - r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + z + 'z' : 'M' + (x - bw / 2) + ' ' + z + 'V' + (z + hh - r) + 'q0 ' + r + ' ' + r + ' ' + r + 'H' + (x + bw / 2 - r) + 'q' + r + ' 0 ' + r + ' ' + -r + 'V' + z + 'z') + '"/>' + '<text class="h-t" x="' + x + '" y="' + (up ? yy - 6 : z + hh + 13) + '">' + (up ? '+' : '−') + Math.round(Math.abs(p)) + '</text>'; } o += '<text class="h-a' + (S.pick === i ? ' h-on' : '') + '" x="' + x + '" y="' + (h - 5) + '">' + s.lab(i) + '</text><rect class="h-h" data-pk="' + i + '" data-tip="' + esc(tip(y, i)) + '" x="' + cw * i + '" y="0" width="' + cw + '" height="' + h + '"/>'; });
    e.innerHTML = '<div class="h-ph"><h3>' + esc(t) + '</h3><span class="h-nt">ปี ' + y + ' เทียบปีก่อน เป็น %</span></div><svg class="h-ch" width="' + W + '" height="' + h + '" role="img" aria-label="' + esc(t) + '">' + '<line class="h-z" x1="0" x2="' + W + '" y1="' + z + '" y2="' + z + '"/>' + o + '</svg>';
  }
  function tip(y, i) { var c = H.at(V, S.set, y, i), b = H.val(V, S.set, y - 1, i), s = set(); if (!c) return s.full(i) + ' ' + y + '|ยังไม่มีเลข'; return s.full(i) + ' ' + y + '|' + nf(c.v) + ' ออเดอร์' + (mark(c) ? '|' + mark(c) : b !== null ? '|' + more(H.pct(c.v, b), 'ปีก่อน') : ''); }

  /* ── สะสมทั้งปี ──────────────────────────── */
  function cumu() {
    var e = $('h-cum'), W = Math.max(260, e.clientWidth - 32), h = $('h-main').clientWidth < 620 ? 214 : 256, s = set(), a = ys(), C = {}, mx = 0, R = 44, L = 4, tp = 12, bt = 24, y = S.hl, p = H.passed(V, S.set, y); a.forEach(function (Y) { C[Y] = H.cum(H.row(V, S.set, Y)); mx = Math.max(mx, C[Y][C[Y].length - 1] || 0); });
    mx = mx || 1; var X = function (i) { return L + 6 + i * (W - R - L - 12) / 11; }, Yy = function (v) { return tp + (h - tp - bt) * (1 - v / mx); }, o = '', st = [1e5, 2e5, 5e4, 2e4, 1e4, 5e3].filter(function (q) { return mx / q >= 2.4; }).sort(function (q, w) { return w - q; })[0] || 5000;
    for (var g = st; g < mx; g += st) o += '<line class="h-g" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yy(g) + '" y2="' + Yy(g) + '"/><text class="h-gl" x="' + L + '" y="' + (Yy(g) - 4) + '">' + (g >= 1e3 ? nf(g) : g) + '</text>';
    o += '<line class="h-z" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yy(0) + '" y2="' + Yy(0) + '"/>';
    var ends = []; a.slice().sort(function (q, w) { return (q === y) - (w === y); }).forEach(function (Y) { var c = C[Y]; if (!c.length) return; o += '<polyline class="h-ln' + (Y === y ? ' h-on' : '') + '" style="stroke:' + yc(Y) + '" points="' + c.map(function (v, i) { return X(i).toFixed(1) + ',' + Yy(v).toFixed(1); }).join(' ') + '"/>'; var i = c.length - 1; o += '<circle class="h-en" cx="' + X(i) + '" cy="' + Yy(c[i]) + '" r="' + (Y === y ? 4.5 : 3.5) + '" style="fill:' + yc(Y) + '"/>'; ends.push({ Y: Y, x: X(i) + 9, y: Yy(c[i]) + 4 }); });
    ends.sort(function (q, w) { return q.y - w.y; }); for (g = 1; g < ends.length; g++) if (ends[g].y - ends[g - 1].y < 14) ends[g].y = ends[g - 1].y + 14;
    o += ends.map(function (q) { return '<text class="h-e' + (q.Y === y ? ' h-on' : '') + '" x="' + q.x + '" y="' + q.y + '">' + q.Y + '</text>'; }).join('');
    for (g = 0; g < 12; g++) o += '<text class="h-a' + (S.pick === g ? ' h-on' : '') + '" x="' + X(g) + '" y="' + (h - 5) + '">' + (W < 420 && g % 2 ? '' : s.lab(g)) + '</text><rect class="h-h" data-pk="' + g + '" data-tip="' + esc((g ? s.lab(0) + ' ถึง ' : '') + s.lab(g) + '|' + a.slice().reverse().filter(function (Y) { return C[Y][g] !== undefined; }).map(function (Y) { return Y + '  ' + nf(C[Y][g]); }).join('|')) + '" x="' + (X(g) - (W - R) / 24) + '" y="0" width="' + (W - R) / 12 + '" height="' + h + '"/>';
    var t = a.length < 2 ? 'ยอดสะสมของปี ' + y : p !== null ? 'แซงยอดทั้งปี ' + (y - 1) + ' ตั้งแต่ ' + s.lab(p) : (function () { var c = H.cmp(V, S.set, y); return c.pct === null ? 'ยอดสะสมแต่ละปี' : c.pct >= 0 ? 'ยอดสะสมนำปีก่อนอยู่ ' + nf(c.ca - c.cb) : 'ยอดสะสมตามปีก่อนอยู่ ' + nf(c.cb - c.ca); })();
    e.innerHTML = '<div class="h-ph"><h3>' + t + '</h3><span class="h-nt">บวกสะสมจากต้นปี</span></div><svg class="h-ch" width="' + W + '" height="' + h + '" role="img" aria-label="' + esc(t) + '">' + o + '</svg>';
  }

  /* ── ตาราง + เลขที่ควรเช็ก ─────────────────── */
  function table() {
    var s = set(), a = ys(), O = {}, top = H.max(V, S.set), mx = top ? top.v : 1, L = head() ? odds() : []; L.forEach(function (o) { if (o.k === S.set) O[o.y + '-' + o.i] = o; });
    var cell = function (y, i) {
      var c = H.at(V, S.set, y, i), b = H.val(V, S.set, y - 1, i), p = H.val(V, S.set, y, i) !== null && b !== null ? H.pct(c.v, b) : null, t = (c ? nf(c.v) : '<em>–</em>') + '<small>' + (mark(c) || (p === null ? '' : sign(p))) + '</small>';
      var can = head() && (c || H.start(S.set, y - 543, i) < TODAY);
      return '<td' + (c ? ' style="--t:' + Math.min(62, c.v / mx * 62).toFixed(0) + '%"' : '') + (O[y + '-' + i] ? ' class="h-od"' : '') + '>' + (can ? '<button type="button" data-ed="' + S.set + ':' + y + ':' + i + '">' + t + '</button>' : '<span class="h-c">' + t + '</span>') + '</td>';
    }, b = '';
    for (var i = 0; i < 12; i++) {
      b += '<tr><th scope="row"><span class="h-w">' + s.full(i) + '</span><span class="h-p">' + s.lab(i) + '</span></th>' + a.map(function (y) { return cell(y, i); }).join('') + '</tr>';
      if (i % 3 === 2) b += '<tr class="h-q"><th scope="row"><span class="h-w">ไตรมาส </span><span class="h-p">ไตร </span>' + (i + 1) / 3 + '</th>' + a.map(function (y) { var r = H.got(H.row(V, S.set, y).slice(i - 2, i + 1)); return '<td><span>' + (r.length ? nf(H.total(r)) : '–') + '</span></td>'; }).join('') + '</tr>';
    }
    b += '<tr class="h-q h-tt"><th scope="row">รวม</th>' + a.map(function (y) { var c = H.cmp(V, S.set, y); return '<td><span>' + nf(c.a) + '<small>' + (c.pct === null ? '' : sign(c.pct)) + '</small></span></td>'; }).join('') + '</tr>';
    $('h-tb').innerHTML = '<div class="h-ph"><h3>' + s.n + '</h3><span class="h-nt">% เทียบปีก่อน</span><span class="h-bs"><button type="button" class="h-btn h-sm" data-a="copy">' + ic('copy') + 'คัดลอกไป Excel</button>' + (head() ? '<button type="button" class="h-btn h-sm" data-a="imp">วางไฟล์เดิม</button>' : '') + '</span></div><div class="h-tw"><table><thead><tr><th></th>' + a.map(function (y) { return '<th scope="col">' + y + '</th>'; }).join('') + '</tr></thead><tbody>' + b + '</tbody></table></div>';
    var tw = D.querySelector('.h-tw'); tw.scrollLeft = tw.scrollWidth;
    $('h-odds').hidden = !head(); $('h-tabv').classList.toggle('h-one', !head()); if (!head()) return;
    $('h-odds').innerHTML = '<div class="h-ph"><h3>' + (L.length ? 'เลขที่ควรเช็ก ' + L.length + ' ช่อง' : 'เช็กครบแล้ว') + '</h3></div>' + (L.length ? '<ul>' + L.map(function (o) { var c = H.at(V, o.k, o.y, o.i), q = H.S(o.k); return '<li><button type="button" class="h-ot" data-odd="' + o.k + ':' + o.y + ':' + o.i + '"><b>' + q.full(o.i) + ' ' + o.y + '</b><span>' + (c ? nf(c.v) : 'ว่าง') + '</span><small>' + esc(o.w) + '</small></button></li>'; }).join('') + '</ul>' : '<p class="h-mt">เลขในไฟล์เดิมไม่มีช่องที่น่าสงสัยแล้ว</p>');
  }

  /* ── รูปส่งเจ้านาย (A4 แนวนอน) ────────────────── */
  function picture() {
    var W = 1754, h = 1240, c = D.createElement('canvas'); c.width = W; c.height = h; var g = c.getContext('2d'), F = "Inter,'Noto Sans Thai',sans-serif", s = set(), y = S.hl, a = ys().slice(-6), q = H.cmp(V, S.set, y), tx = function (t, x, yy, px, col, al, w) { g.font = (w || 500) + ' ' + px + 'px ' + F; g.textAlign = al || 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.fillText(t, x, yy); return g.measureText(t).width; };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, h); var sh = 760, c2 = D.createElement('canvas'); c2.width = W; c2.height = sh; var keep = S.pick; S.pick = null; var m = model(); S.pick = keep; T3.draw(c2.getContext('2d'), W, sh, m, { yaw: Y0, tilt: TILT, px: 19, pad: [44, 40, 46, 300], hk: .5 }); g.drawImage(c2, 0, 0);
    tx(s.k === 'm' ? 'ยอดส่งออกคลังสินค้า ปี ' + y : s.say + ' ปี ' + y, 56, 74, 27, '#C9D2FF', 'left', 600); var w = tx(nf(q.a), 54, 158, 84, '#fff', 'left', 700); tx('ออเดอร์', 54 + w + 16, 158, 30, '#C9D2FF', 'left', 500);
    if (q.cn) tx(range(S.set, y) + more(q.pct, 'ปีก่อน'), 56, 204, 27, '#FFE0AE', 'left', 600); tx('กล่องละ ' + nf(s.box) + ' ออเดอร์', W - 48, sh - 28, 20, '#AEB9EE', 'right', 500);
    var X0 = 56, TW = 128, cw = (W - X0 * 2 - TW - 142) / 12, yy = sh + 52; for (var i = 0; i < 12; i++) tx(s.lab(i), X0 + TW + cw * (i + 1) - 8, yy, 20, '#566379', 'right', 600); tx('รวม', W - X0, yy, 20, '#566379', 'right', 600);
    a.forEach(function (Y, j) { var t = yy + 54 + j * (a.length > 5 ? 54 : 64), on = Y === y; if (on) { g.fillStyle = '#FBF1E2'; g.beginPath(); g.roundRect(X0 - 16, t - 36, W - X0 * 2 + 32, 52, 10); g.fill(); } g.fillStyle = on ? T3.rgb(T3.KRAFT) : T3.rgb(T3.ramp(j, a.length)); g.beginPath(); g.roundRect(X0, t - 17, 18, 18, 4); g.fill(); tx(String(Y), X0 + 30, t, 23, '#1E293B', 'left', on ? 700 : 600); for (i = 0; i < 12; i++) { var d = H.at(V, S.set, Y, i); tx(d ? nf(d.v) + (mark(d) ? '*' : '') : '–', X0 + TW + cw * (i + 1) - 8, t, 21, d ? '#1E293B' : '#94A3B8', 'right', on ? 700 : 500); } tx(nf(H.cmp(V, S.set, Y).a), W - X0, t, 23, '#1E293B', 'right', 700); });
    var pt = a.some(function (Y) { return V[S.set][Y].some(function (d) { return mark(d); }); }); tx((pt ? '* ยังนับไม่ครบ ไม่รวมในยอดทั้งปี   ' : '') + 'นับออเดอร์ที่ส่งออกจริง' + (s.days ? ' ' + s.days + ' วันส่งของ ข้ามวันหยุด' : ''), X0, h - 30, 19, '#64748B'); return c;
  }
  /* ── หน้าต่าง ─────────────────────────────── */
  var X = '<button type="button" class="h-btn" data-x>ยกเลิก</button>', BAD = '<p class="h-wn" id="h-bad" role="alert" hidden></p>', file = null, shot = null;
  function open(t, b, k) { var g = $('h-dlg'); $('h-main').appendChild($('h-toast')); g.className = k ? 'h-' + k : ''; g.innerHTML = '<div class="h-dh"><h2>' + esc(t) + '</h2><button type="button" data-x aria-label="ปิด">' + ic('x') + '</button></div>' + b; if (!g.open) g.showModal(); }
  function shut() { if ($('h-dlg').open) $('h-dlg').close(); }
  function toast(t) { var e = $('h-toast'), g = $('h-dlg'); (g.open ? g : $('h-main')).appendChild(e); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; $('h-main').appendChild(e); }, 2800); }
  function bad(t) { var e = $('h-bad'); if (!e) return toast(t); e.textContent = t; e.hidden = !t; }
  /** ปุ่มที่กำลังบันทึก กดซ้ำไม่ได้ · พลาด = บอกในแผ่น เลขที่พิมพ์ไว้ไม่หาย */
  async function busy(b, f) { b.disabled = true; try { await f(); } catch (e) { bad(errText(e)); } finally { b.disabled = false; } }
  function dates(a) { return a.slice(0, 6).map(function (d) { return +d.slice(8) + ' ' + H.MON[+d.slice(5, 7) - 1]; }).join(', ') + (a.length > 6 ? ' และอีก ' + (a.length - 6) + ' วัน' : ''); }
  /** แก้ช่องเดียว · ช่องที่แอปรวมให้แก้ที่ยอดของวัน เว้นแต่ขาดยอด (ใส่เองได้) */
  function edit(k, y, i) {
    var s = H.S(k), c = H.at(V, k, y, i), o = odds().filter(function (x) { return x.k === k && x.y === y && x.i === i; })[0], app = c && c.src === 'app', id = k + ':' + y + ':' + i, go = '<a class="h-btn" href="../shiftlog/' + gate.q() + '">เปิดสมุดกะ</a>';
    var box = '<label class="h-fl">ออเดอร์<input id="h-ev" inputmode="numeric" autocomplete="off" value="' + (c && !app ? nf(c.v) : '') + '" placeholder="' + (app ? 'ตอนนี้รวมได้ ' + nf(c.v) : 'ยังไม่มีเลข') + '"></label>' + BAD, ok = '<button type="button" class="h-btn h-pri" data-sv="' + id + '">บันทึก</button>';
    if (app) return open(s.full(i) + ' ' + y, '<p class="h-mt">' + (c.miss ? 'ยังไม่มียอดของวันที่ ' + dates(c.miss) + ' กรอกในสมุดกะแล้วเลขจะครบเอง' + (c.upto ? '' : ' หรือใส่ยอดรวมของช่องนี้เอง') : 'แอปรวมจากยอดรายวันในสมุดกะให้เอง' + (c.upto ? ' นับถึงวันที่ ' + c.upto : '') + ' ถ้าผิดให้แก้ที่ยอดของวันนั้น') + '</p>' + (c.miss && !c.upto ? box + '<div class="h-da">' + go + ok + '</div>' : '<div class="h-da">' + go + '<button type="button" class="h-btn h-pri" data-x>ปิด</button></div>'), 'sm');
    open(s.full(i) + ' ' + y, (o ? '<p class="h-wn">' + esc(o.w) + '</p>' : '') + box + '<div class="h-da">' + (o ? '<button type="button" class="h-btn" data-ok="' + id + '">' + (c ? 'เลขนี้ถูกแล้ว' : 'ไม่มีเลขจริง') + '</button>' : X) + ok + '</div>', 'sm');
  }
  function parts(id) { var q = id.split(':'); return [q[0], +q[1], +q[2]]; }
  function done(t) { shut(); if (S.pick !== null && empty()) S.pick = null; all(false); toast(t); }
  function setCell(b) {
    var q = parts(b.dataset.sv), e = $('h-ev'), t = e.value.replace(/[,\s]/g, ''); if (t && !/^\d{1,7}$/.test(t)) { e.setAttribute('aria-invalid', 'true'); e.focus(); return bad('ใส่เป็นตัวเลขอย่างเดียว'); }
    return busy(b, async function () { await save(function (v) { var a = v.sets[q[0]] = v.sets[q[0]] || {}; a = a[q[1]] = a[q[1]] || Array(12).fill(null); a[q[2]] = t ? +t : null; v.ok[H.key(q[0], q[1], q[2])] = 1; }); done('บันทึกแล้ว'); });
  }
  function okCell(b) { var q = parts(b.dataset.ok); return busy(b, async function () { await save(function (v) { v.ok[H.key(q[0], q[1], q[2])] = 1; }); done('จดไว้แล้ว ช่องนี้ไม่ถามอีก'); }); }

  /* ── วางไฟล์เดิม ─────────────────────────── */
  function imp() { open('วางไฟล์เดิม', '<label class="h-dz"><input type="file" id="h-fi" accept=".csv,text/csv">' + ic('up') + '<b>ลากไฟล์ Promotion มาวางตรงนี้</b><span>หรือกดเพื่อเลือกไฟล์ .csv</span></label><p class="h-mt">วางครั้งเดียวพอ เดือนที่ไฟล์ไม่มี แอปรวมจากยอดรายวันในสมุดกะให้เอง</p>' + BAD, 'sm'); }
  async function takeFile(f) {
    if (!f || !head()) return; if (!$('h-dlg').open || !$('h-bad')) imp(); bad(''); var t = ''; try { t = await f.text(); } catch (e) { return bad('เปิดไฟล์ไม่ได้ ลองเลือกใหม่'); }
    if (!/\.csv$/i.test(f.name || '') && /^PK/.test(t)) return bad('ไฟล์นี้เป็น Excel ให้บันทึกเป็น .csv ก่อน (ใน Google Sheets กด ไฟล์ → ดาวน์โหลด → .csv)');
    var r = H.parse(t); if (!r.n) return bad('ไฟล์นี้ไม่มีตารางยอดส่งออกหรือยอดโปร ลองเลือกไฟล์ report Promotion อีกครั้ง');
    var now = kv[H.K.promo] && kv[H.K.promo].v && kv[H.K.promo].v.sets ? H.unpack(kv[H.K.promo].v.sets) : {}, over = 0, L = H.odd(r.V, DAILY, OK); H.SETS.forEach(function (s) { H.years(r.V, s.k).forEach(function (y) { r.V[s.k][y].forEach(function (c, i) { var b = H.at(now, s.k, y, i); if (c && b && b.v !== c.v) over++; }); }); });
    file = { name: String(f.name || '').slice(0, 80), V: r.V };
    open('อ่านไฟล์แล้ว', '<p class="h-mt">' + esc(file.name) + '</p><dl class="h-rd">' + H.SETS.filter(function (s) { return r.V[s.k]; }).map(function (s) { var y = H.years(r.V, s.k); return '<div><dt>' + s.n + '</dt><dd>' + (y.length > 1 ? y[0] + ' ถึง ' + y[y.length - 1] : 'ปี ' + y[0]) + '</dd></div>'; }).join('') + '</dl><p class="h-mt">มีเลข ' + r.n + ' ช่อง' + (L.length ? ' และมี ' + L.length + ' ช่องที่ควรเช็ก เก็บก่อนแล้วค่อยเช็กทีหลังได้' : '') + '</p>' + (over ? '<p class="h-wn">จะทับเลขที่เก็บไว้เดิม ' + over + ' ช่อง</p>' : '') + BAD + '<div class="h-da">' + X + '<button type="button" class="h-btn h-pri" data-a="keep">เก็บเข้าแอป</button></div>', 'sm');
  }
  function keep(b) {
    return busy(b, async function () {
      var f = file; if (!f) return; var P = H.pack(f.V);
      await save(function (v) { v.file = f.name; v.at = Date.now(); v.by = gate.name(); Object.keys(P).forEach(function (k) { var o = v.sets[k] = v.sets[k] || {}; Object.keys(P[k]).forEach(function (y) { var a = o[y] || Array(12).fill(null); o[y] = a.map(function (x, i) { return P[k][y][i] === null ? x : P[k][y][i]; }); }); }); });
      file = null; S.set = 'm'; S.hl = null; S.pick = null; S.tab = 0; S.yaw = Y0; rolled = false; shut(); all(true); toast('เก็บเข้าแอปแล้ว');
    });
  }

  /* ── ส่งออก ─────────────────────────────── */
  function canShare() { try { return G.matchMedia('(pointer:coarse)').matches && !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } }
  function blob() { return new Promise(function (r) { shot.toBlob(r, 'image/png'); }); }
  function send() { shot = picture(); open('ส่งเจ้านาย', '<div class="h-pv0"><img alt="รูปสรุปที่จะส่ง" src="' + shot.toDataURL('image/png') + '"></div>' + BAD + '<div class="h-da"><button type="button" class="h-btn" data-a="print">พิมพ์ A4</button><button type="button" class="h-btn" data-a="cpic">คัดลอกรูป</button>' + (canShare() ? '<button type="button" class="h-btn h-pri" data-a="share">ส่งรูป</button>' : '<button type="button" class="h-btn h-pri" data-a="dl">บันทึกรูป</button>') + '</div>', 'lg'); }
  function name() { return 'สถิติยอดส่ง-' + S.hl + '.png'; }
  async function copyTable() {
    var s = set(), a = ys(), t = [[s.n].concat(a).join('\t')]; for (var i = 0; i < 12; i++) t.push([s.full(i)].concat(a.map(function (y) { var c = H.at(V, S.set, y, i); return c ? c.v : ''; })).join('\t'));
    try { await navigator.clipboard.writeText(t.join('\n')); toast('คัดลอกแล้ว ไปวางใน Excel ได้เลย'); } catch (e) { toast('เครื่องนี้ไม่ให้คัดลอก'); }
  }

  /* ── รวม ─────────────────────────────────── */
  function rest() {
    if (empty()) return; say(); chips(); side(); if (S.tab) table(); else { promo(); yoy(); cumu(); }
    var n = head() ? odds().length : 0; $('h-ob').hidden = !n || !!S.tab; $('h-ob').querySelector('span').textContent = 'ไฟล์เดิมมีเลขที่ควรเช็ก ' + n + ' ช่อง'; D.querySelectorAll('#h-vw button').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.v === S.tab); });
  }
  function all(fall) {
    var e = empty(), a = $('h-app').classList; $('h-app').hidden = false; $('h-load').hidden = true; a.toggle('h-none', e); a.toggle('h-tab', !!S.tab && !e); D.querySelectorAll('[data-has]').forEach(function (x) { x.hidden = e; }); $('h-zero').hidden = !e; if (e) { $('h-ob').hidden = true; S.tab = 0; } else { fix(); rest(); } shown = true; rise(fall);
  }
  /** ข้อมูลเข้ามาใหม่ระหว่างเปิดหน้าอยู่ — วาดเฉพาะเมื่อเลขเปลี่ยน ไม่เล่นภาพตกซ้ำ */
  function refresh() { var was = empty(); if (!build() || !shown) return; if (was !== empty()) return all(true); if (empty()) return; fix(); M = model(); rest(); redraw(); }
  function pick(i) { rolled = true; S.pick = i; M = model(); rest(); redraw(); }
  function step(d) { var a = S.pick === null ? 0 : S.pick + 1; a = (a + d + 13) % 13; pick(a ? a - 1 : null); }
  function hl(y) { rolled = true; S.hl = y; M = model(); rest(); redraw(); }
  function go(k, i) { S.set = k; S.pick = i; rolled = true; fix(); rest(); rise(false); }
  function spin(to) { var a = S.yaw, t0 = performance.now(); if (still) { S.yaw = to; return redraw(); } (function f(n) { var t = Math.max(0, Math.min(1, (n - t0) / 420)); S.yaw = a + (to - a) * (1 - Math.pow(1 - t, 3)); if (!anim) paint(n); if (t < 1) G.requestAnimationFrame(f); })(t0); }

  var ACT = {
    imp: imp, keep: keep, send: send, copy: copyTable, rot: function () { spin(Y0); }, odd: function () { S.tab = 1; all(false); },
    dl: function () { var l = D.createElement('a'); l.href = shot.toDataURL('image/png'); l.download = name(); l.click(); },
    cpic: function (b) { return busy(b, async function () { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); } catch (e) { throw new Error('เครื่องนี้ไม่ให้คัดลอกรูป ใช้ปุ่มข้าง ๆ แทน'); } toast('คัดลอกรูปแล้ว ไปวางใน LINE ได้เลย'); }); },
    share: function (b) { return busy(b, async function () { try { await navigator.share({ files: [new File([await blob()], name(), { type: 'image/png' })] }); } catch (e) { if (e && e.name !== 'AbortError') throw new Error('ส่งรูปไม่ได้ ลองคัดลอกรูปแทน'); } }); },
    print: function () { var p = $('h-print'); p.innerHTML = '<img alt="" src="' + shot.toDataURL('image/png') + '">'; p.firstChild.onload = function () { G.print(); }; },
    retry: function () { boot(); },
  };
  D.addEventListener('click', function (e) {
    if (e.target === $('h-dlg')) return shut(); var t = e.target.closest ? e.target.closest('#h-main button,#h-main [data-pk]') : null, d = t && t.dataset, q; if (!t) return;
    if (d.a) return ACT[d.a] && ACT[d.a](t);
    if ('x' in d) return shut();
    if (d.set) go(d.set, S.pick); else if (d.y) hl(+d.y); else if (d.st) step(+d.st); else if (d.pk) pick(S.pick === +d.pk ? null : +d.pk);
    else if (d.go) { q = d.go.split(':'); go(q[0], +q[1]); $('h-app').scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); } else if (d.v !== undefined) { S.tab = +d.v; rolled = true; all(false); }
    else if (d.ed) { q = parts(d.ed); edit(q[0], q[1], q[2]); } else if (d.odd) { q = parts(d.odd); S.set = q[0]; fix(); rolled = true; all(false); edit(q[0], q[1], q[2]); } else if (d.ok) okCell(t); else if (d.sv) setCell(t);
  });
  D.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'h-ev') { var b = $('h-dlg').querySelector('[data-sv]'); if (b && !b.disabled) setCell(b); } });
  D.addEventListener('change', function (e) { if (e.target.id === 'h-fi') { takeFile(e.target.files[0]); e.target.value = ''; } });
  ['dragover', 'drop'].forEach(function (k) { D.addEventListener(k, function (e) { if (!head() || !e.dataTransfer) return; e.preventDefault(); if (k === 'drop') takeFile(e.dataTransfer.files[0]); }); });

  /* ── ฉาก: ลากหมุน แตะเลือกเดือน ชี้ดูเลข ─────── */
  var dr = null;
  function pos(e) { var r = $('h-cv').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function near(p) { var b = null; ((M && M.axis) || []).forEach(function (a, i) { var d = Math.hypot(a[0] - p[0], a[1] - p[1]); if (d < 22 && (!b || d < b.d)) b = { d: d, i: i }; }); return b ? b.i : null; }
  function tipOn(t, e) { var x = $('h-tip'), a = t.split('|'); x.innerHTML = '<b>' + esc(a[0]) + '</b>' + a.slice(1).map(function (q) { return '<span>' + esc(q) + '</span>'; }).join(''); x.hidden = false; var w = x.offsetWidth, h = x.offsetHeight; x.style.left = Math.max(6, Math.min(G.innerWidth - w - 6, e.clientX + 14)) + 'px'; x.style.top = (e.clientY - h - 14 < 6 ? e.clientY + 18 : e.clientY - h - 14) + 'px'; }
  function tipOff() { $('h-tip').hidden = true; }
  (function () {
    var c = $('h-cv');
    c.addEventListener('pointerdown', function (e) { dr = { x: e.clientX, y: S.yaw, m: 0 }; c.setPointerCapture(e.pointerId); tipOff(); });
    c.addEventListener('pointermove', function (e) {
      if (dr) { var d = e.clientX - dr.x; if (Math.abs(d) > 5) dr.m = 1; if (dr.m) { S.yaw = Math.max(-.95, Math.min(.95, dr.y - d * .0055)); redraw(); } return; }
      if (e.pointerType !== 'mouse' || empty()) return; var p = pos(e), h = T3.find(hit, p[0], p[1]); if ((hov ? hov.join('-') : '') !== (h ? h.y + '-' + h.i : '')) { hov = h ? [h.y, h.i] : null; redraw(); } c.style.cursor = h ? 'pointer' : 'grab'; if (h) tipOn(tip(h.y, h.i), e); else tipOff();
    });
    c.addEventListener('pointerup', function (e) { var was = dr; dr = null; if (!was || was.m || empty()) return; var p = pos(e), h = T3.find(hit, p[0], p[1]), i = h ? h.i : near(p); pick(i === S.pick ? null : i); });
    c.addEventListener('pointercancel', function () { dr = null; }); c.addEventListener('pointerleave', function () { hov = null; tipOff(); redraw(); });
    c.addEventListener('keydown', function (e) { if (empty()) return; var a = ys(), j = a.indexOf(S.hl); if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowUp' && j < a.length - 1) hl(a[j + 1]); else if (e.key === 'ArrowDown' && j > 0) hl(a[j - 1]); else if (e.key === 'Escape') pick(null); else return; e.preventDefault(); });
    D.addEventListener('pointermove', function (e) { if (e.target.id === 'h-cv' || e.pointerType !== 'mouse') return; var t = e.target.closest && e.target.closest('[data-tip]'); if (t) tipOn(t.dataset.tip, e); else tipOff(); });
    var w = 0; new ResizeObserver(function () { var n = $('h-app').clientWidth; if (n === w || !shown) return; w = n; if (!empty() && !S.tab) { yoy(); cumu(); } redraw(); }).observe($('h-app'));
  })();

  /* ── เริ่ม ──────────────────────────────── */
  function stop(t, b) { $('h-load').hidden = false; $('h-load').innerHTML = '<div class="h-stop"><b>' + t + '</b>' + b + '</div>'; }
  async function boot() {
    $('h-load').hidden = false; $('h-load').textContent = 'กำลังโหลด…';
    var r = await gate.ready; db = r.db; role = r.role;
    if (role !== 'head' && role !== 'lead' && role !== 'viewer') return stop('หน้านี้สำหรับหัวหน้า', '<a class="h-btn" href="../' + gate.q() + '">กลับหน้าแรก</a>');
    try { (await db.kvGet([H.K.promo, H.K.old])).forEach(take); } catch (e) { return stop('โหลดไม่ได้', '<p>' + esc(errText(e)) + '</p><button type="button" class="h-btn" data-a="retry">ลองใหม่</button>'); }
    roster = read(); if (gate.demo() && G.StatsDemo) demo = G.StatsDemo.make(today());
    $('h-imp0').hidden = !head(); $('h-wait').hidden = head();
    if (!sync) {
      db.onChange(function (row) { if (row && (row.k === H.K.promo || row.k === H.K.old)) { take(row); refresh(); } });
      sync = G.TeamSync.create({ ready: gate.ready, project: function () { return gate.demo() ? 'demo' : ((G.TEAM_CONFIG && G.TEAM_CONFIG.url) || ''); }, key: G.TeamSync.STATE,
        store: { getItem: function (k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }, setItem: function (k, v) { try { G.localStorage.setItem(k, v); } catch (e) {} } },
        me: function () { return gate.name(); }, get: function () { return read() || {}; }, put: function (d) { var o = JSON.parse(JSON.stringify(d || {})); o.savedAt = Date.now(); try { G.localStorage.setItem(RK, JSON.stringify(o)); } catch (e) {} roster = o; refresh(); return {}; },
        ask: function (m) { return G.confirm(m); }, canApply: function () { return true; },
        status: function (st, i) { $('h-state').textContent = st === 'offline' || st === 'error' || st === 'login' ? '⚠ ' + ((i && i.error) || 'ซิงก์ไม่ได้') : ''; } });
      sync.start(); D.addEventListener('visibilitychange', function () { if (!D.hidden) { sync.poll(); refresh(); } });
      G.addEventListener('storage', function (e) { if (e.key === RK) { roster = read(); refresh(); } });
    }
    build(); if (D.fonts && D.fonts.ready) await D.fonts.ready; all(true);
  }
  G.StatsApp = { state: S, V: function () { return V; }, draw: redraw, takeFile: takeFile, refresh: refresh };
  boot();
})(window);
