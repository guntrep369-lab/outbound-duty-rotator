/**
 * @file kpi-proof.js — ตัวคิดเลขของแท็บ "ผลของแอป" ในหน้า KPI ทีม (ไม่แตะหน้าจอ ไม่แตะฐาน) — tests: src/data/team-proof.test.js
 *
 * คำถามที่ตอบ: ระบบยิงตรวจช่วยอะไรบ้าง พูดกับเจ้านายได้แค่ไหน — เทียบใบที่ยิงกับใบที่ไม่ได้ยิงของเดือนเดียวกัน
 *   ไม่เทียบกับเดือนก่อนมีแอป ตอนนั้นไม่มีเครื่องจับ ตัวเลขน้อยเพราะมองไม่เห็น ไม่ใช่เพราะผิดน้อย
 * ไม่มีใครต้องกรอกอะไรเพิ่ม: ยอดรายวันจาก scan_proof (supabase/team.sql team_v46_proof) · ที่หลุดถึงลูกค้าจากแท็บส่งผิดในสมุดกะ
 *
 * kpi/proof = {cost ส่งผิด 1 ออเดอร์เสียกี่บาท, self น้องน่าจะเห็นเองกี่ %, from เริ่มนับวันไหน, fix {'รหัส|รหัส': {w แก้ยังไง, d วันไหน, n [ชื่อ, ชื่อ]}}}
 *   แยกก้อนจาก kpi/cfg — หน้าที่เปิดค้างรุ่นเก่าบันทึกเป้าแล้วค่าพวกนี้ไม่หาย
 *
 * make({r ผลของ scan_proof, cfg, m เดือน, today, errs, was}) → R (null = ยังไม่ถึงวันเริ่ม)
 *   R = {m, a, z, D วัน [{d, n, scan, pass, left, miss, c}], C ออเดอร์ที่หยุดไว้ [{o, t, d, h, hm, k, x, got, want, p, ps คู่ทั้งหมดของออเดอร์นี้}], T {ชนิด: ออเดอร์}, N, scan, no ไม่ได้ยิงครบ, pass, left, hand, cov, over, loose,
 *        H {ชั่วโมง: [ยิงครบ, ให้ผ่าน]}, cars [{car, t, n, bad}], ln, lb, esc {n, all ยิงครบแล้วยังหลุด, not ไม่ได้ยิงครบ, un ไม่รู้}, P คู่ที่สลับ [{k, a, b, n, fix, was, wd, now, nd}], was ก่อนมีแอปจดไว้กี่ครั้ง}
 *   ออเดอร์หนึ่งผิดกี่ครั้งกี่แบบก็นับครั้งเดียว (ผิดไซซ์ > ผิดชิ้น > ผิดช่อง > ยกเลิก / เลื่อน) — คู่ที่สลับนับแยกทุกคู่
 * verdict(R) · shift(R) · peak(R) · todo(R) · money(R, cfg) · line(R) ดูที่ตัวฟังก์ชัน · ข้อความเป็น [[คำ, '' | 'b' หนา | 'h' ส้ม]]
 *
 * โหลดเป็น classic script หลัง kpi.js เปิดเป็น window.TeamKpiProof
 */
(function (G) {
  'use strict';

  var KEY = 'kpi/proof', FROM = '2027-01-04', DEF = { cost: 500, self: 50 };
  var SAFE = 80, GOAL = 90, MANY = 500;                        // ยิงจริงต่ำกว่า 80% ยังเอาไปพูดไม่ได้ · ไม่ถึง 500 ออเดอร์ ยังไม่บอกว่าผิดบ่อยแค่ไหน
  var TY = [['size', 'ผิดไซซ์'], ['item', 'ผิดชิ้น'], ['slot', 'ผิดช่อง'], ['dead', 'ยกเลิก / เลื่อน']], OF = { size: 'size', item: 'item', slotbad: 'slot', cancel: 'dead', post: 'dead' };
  var HOW = ['ติดป้ายเตือน', 'ย้ายที่เก็บให้ห่างกัน', 'บอกน้องแล้ว'], TN = {}, RANK = {};
  TY.forEach(function (t, i) { TN[t[0]] = t[1]; RANK[t[0]] = i; });

  function K() { return G.TeamKpi; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function nf(v, d) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function num(v, lo, hi) { return typeof v === 'number' && v >= lo && v <= hi ? v : null; }
  function th(t) { return new Date(Date.parse(t) + 7 * 36e5); }

  /** ค่าที่ตั้งไว้แบบสะอาด · set = หัวหน้าตั้งค่าเสียหายเองแล้ว (ยังไม่ตั้ง = ตัวเลขตัวอย่าง ไม่ขึ้นในใบส่งเจ้านาย) */
  function cfgOf(v) {
    v = isObj(v) ? v : {}; var c = num(v.cost, 0, 100000), s = num(v.self, 0, 100), f = {};
    if (isObj(v.fix)) Object.keys(v.fix).forEach(function (k) { var x = v.fix[k]; if (isObj(x) && K().isDate(x.d) && typeof x.w === 'string' && k.indexOf('|') > 0) f[k] = { w: x.w.slice(0, 40), d: x.d, n: Array.isArray(x.n) ? [String(x.n[0] || ''), String(x.n[1] || '')] : k.split('|') }; });
    return { cost: c === null ? DEF.cost : c, self: s === null ? DEF.self : s, set: c !== null, from: K().isDate(v.from) ? v.from : FROM, fix: f };
  }
  /** ก้อนที่จะบันทึก — ใส่เฉพาะที่ตั้งเอง ค่าตั้งต้นเปลี่ยนทีหลังได้ */
  function packOf(v, patch) { var o = isObj(v) ? JSON.parse(JSON.stringify(v)) : {}; Object.keys(patch).forEach(function (k) { if (patch[k] === null) delete o[k]; else o[k] = patch[k]; }); return o; }
  /** เดือนที่ดูได้ ตั้งแต่เดือนที่เริ่มนับถึงเดือนนี้ */
  function months(cfg, today) { var out = [], m = cfg.from.slice(0, 7), z = today.slice(0, 7); for (; m < z && out.length < 120; m = K().nextMonth(m)) out.push(m); out.push(m); return out; }
  /** ช่วงที่ต้องโหลดเพื่อดูเดือน m — เอาเดือนก่อนมาด้วย ไว้นับก่อนกับหลังแก้ และนับช่วงทดลอง */
  function span(m) { var A = K().addDays; return [A(m + '-01', -1).slice(0, 7) + '-01', m + '-' + K().lastDay(m)]; }

  function bare(s) { return String(s || '').replace(/#(QA|RT)$/, ''); }
  /** ของจากทีม QA / กอง Return ชื่อเดียวกับของใหม่ ต้องบอกว่าคนละที่ (กติกาเดียวกับ TeamScan.pairs) */
  function name(nm, s, o) { var b = bare(s); return (nm[b] || b) + (!o || b !== bare(o) ? '' : b === s ? ' ของใหม่' : s.slice(-2) === 'QA' ? ' ของ QA' : ' ของ Return'); }
  function pairKey(b) { return (b.k === 'size' || b.k === 'item') && b.s && b.w && b.s !== b.w ? [b.s, b.w].sort().join('|') : ''; }

  function make(q) {
    var A = K().addDays, cfg = q.cfg, m = q.m, a = cfg.from > m + '-01' ? cfg.from : m + '-01', e = m + '-' + K().lastDay(m), z = q.today < e ? q.today : e, r = q.r || {}, nm = isObj(r.names) ? r.names : {}, trucks = isObj(r.trucks) ? r.trucks : {};
    if (a > z) return null;
    var by = {}, D = [], O = {}, P = {}, H = {}, cars = {}, R = { m: m, a: a, z: z, live: q.today <= e, first: a === cfg.from, N: 0, scan: 0, pass: 0, left: 0, hand: 0, over: 0, loose: 0, H: H };
    (Array.isArray(r.days) ? r.days : []).forEach(function (x) { if (x && K().isDate(x.d)) by[x.d] = x; });
    var add = function (x, d, seen) {
      (x.bad || []).forEach(function (b) {
        var k = OF[b.k], p = pairKey(b); if (!k || !b.o) return;
        if (p) { var y = P[p] = P[p] || { k: p, a: name(nm, p.split('|')[0], p.split('|')[1]), b: name(nm, p.split('|')[1], p.split('|')[0]), o: {}, at: {} }; (y.at[d] = y.at[d] || {})[b.o] = 1; if (seen) y.o[b.o] = 1; }
        if (!seen || (O[b.o] && (RANK[O[b.o].k] < RANK[k] || (O[b.o].k === k && O[b.o].t <= b.t)))) return;
        var t = th(b.t), h = t.getUTCHours(); O[b.o] = { o: b.o, t: b.t, d: d, h: h, hm: h + ':' + ('0' + t.getUTCMinutes()).slice(-2), k: k, x: b.k, p: p,
          got: k === 'dead' ? (b.k === 'post' ? 'ออเดอร์เลื่อนส่ง' : 'ออเดอร์ยกเลิก') : name(nm, b.s, b.w), want: k === 'dead' ? (b.k === 'post' ? 'ยังไม่ต้องแพ็ก' : 'ไม่ต้องส่ง') : k === 'slot' ? 'ต้องลงอีกช่อง' : b.w ? name(nm, b.w, b.s) : 'ไม่ใช่ของออเดอร์นี้' };
      });
    };
    for (var d = a; d <= z; d = A(d, 1)) {
      var x = by[d] || {}, w = { d: d, scan: +x.scan || 0, pass: +x.pass || 0, left: +x.left || 0, miss: 0, c: 0 }; w.n = w.scan + w.pass + w.left; D.push(w);
      ['scan', 'pass', 'left'].forEach(function (k) { R[k] += w[k]; }); ['hand', 'over', 'loose'].forEach(function (k) { R[k] += +x[k] || 0; }); R.N += w.n; add(x, d, true);
      Object.keys(x.h || {}).forEach(function (h) { var v = H[h] = H[h] || [0, 0]; v[0] += +x.h[h][0] || 0; v[1] += +x.h[h][1] || 0; });
      Object.keys(x.car || {}).forEach(function (c) { var v = x.car[c], y = cars[c] = cars[c] || { car: c, t: trucks[c] || '', n: 0, all: 0, bad: null }; y.all += +v[0] || 0; if (v[1] === null) return; y.n += +v[0] || 0; y.bad = (y.bad || 0) + (+v[1] || 0); w.miss += +v[1] || 0; });
    }
    R.D = D; R.C = Object.keys(O).map(function (k) { return O[k]; }).sort(function (p, n) { return p.t < n.t ? 1 : p.t > n.t ? -1 : p.o < n.o ? -1 : 1; });
    R.T = {}; TY.forEach(function (t) { R.T[t[0]] = 0; }); R.C.forEach(function (c) { R.T[c.k]++; D.forEach(function (y) { if (y.d === c.d) y.c++; }); });
    R.C.forEach(function (c) { c.ps = Object.keys(P).filter(function (k) { return P[k].o[c.o]; }); });
    R.no = R.pass + R.left; R.cov = R.N ? Math.round(R.scan / R.N * 100) : 0;
    R.cars = Object.keys(cars).map(function (k) { return cars[k]; }).sort(function (p, n) { return n.all - p.all || (p.car < n.car ? -1 : 1); });
    R.ln = R.cars.reduce(function (s, c) { return s + c.n; }, 0); R.lb = R.cars.reduce(function (s, c) { return s + (c.bad || 0); }, 0);
    R.esc = { n: 0, all: 0, not: 0, un: 0 }; (q.errs || []).forEach(function (y) { if (y.d < a || y.d > z) return; R.esc.n += y.n; R.esc[y.s === 'all' ? 'all' : y.s === 'pass' || y.s === 'part' || y.s === 'no' ? 'not' : 'un'] += y.n; });
    R.was = q.was || null; R.st = !R.N && !R.C.length ? 'zero' : R.cov < SAFE ? 'low' : R.scan < MANY ? 'few' : 'ok';

    /* คู่ที่หยิบสลับ: เดือนนี้กี่ออเดอร์ · แก้แล้ว = นับก่อนกับหลังในช่วงที่โหลดมา (เดือนก่อน + เดือนนี้) เฉพาะวันที่มีคนยิง */
    var s0 = span(m)[0], lo = cfg.from > s0 ? cfg.from : s0; for (d = lo; d < a; d = A(d, 1)) if (by[d]) add(by[d], d, false);
    Object.keys(cfg.fix).forEach(function (k) { if (!P[k] && cfg.fix[k].d <= z) P[k] = { k: k, a: cfg.fix[k].n[0], b: cfg.fix[k].n[1], o: {}, at: {} }; });
    R.P = Object.keys(P).map(function (k) {
      var y = P[k], f = cfg.fix[k] && cfg.fix[k].d <= z ? cfg.fix[k] : null, o = { k: k, a: y.a, b: y.b, n: Object.keys(y.o).length, fix: f, was: 0, wd: 0, now: 0, nd: 0 }; if (!f) return o;
      for (var d = lo; d <= z; d = A(d, 1)) { var n = Object.keys(y.at[d] || {}).length, on = by[d] && by[d].scan > 0 ? 1 : 0; if (d < f.d) { o.was += n; o.wd += on; } else { o.now += n; o.nd += on; } } return o;
    }).filter(function (y) { return y.n || (y.fix && (y.was || y.wd)); }).sort(function (p, n) { return n.n - p.n || (p.a < n.a ? -1 : 1); });
    return R;
  }
  /** ช่วงทดลอง — ก่อนวันเริ่มนับ ในช่วงที่โหลดมา → {n ออเดอร์ที่ปิด, scan ยิงครบ} หรือ null */
  function trial(r, from) { var n = 0, s = 0; ((r && r.days) || []).forEach(function (x) { if (x.d < from) { n += (+x.scan || 0) + (+x.pass || 0); s += +x.scan || 0; } }); return n ? { n: n, scan: s } : null; }

  /* ══ คำตอบของเดือน ══ h หัวข้อ · p ประโยคต่อท้าย */
  function verdict(R, cfg) {
    var D = K().dn; if (!R) return { h: [['เริ่มนับ' + dow(cfg.from) + 'ที่ ' + D(cfg.from), '']], p: [['ช่วงทดลองไม่นับรวม วันแรกที่ยิงจริงตัวเลขจะขึ้นเอง น้องไม่ต้องกรอกอะไรเพิ่ม', '']] };
    var c = R.C.length, e = R.esc, L = function (n, t) { return [nf(n) + ' ' + t, 'b']; };
    if (R.st === 'zero') return { h: [['รอใบแรก', '']], p: [['ยังไม่มีออเดอร์ที่ตรวจเสร็จตั้งแต่ ' + D(R.a) + ' ยิงตรวจครบใบแรกเมื่อไหร่ ตัวเลขขึ้นเอง', '']] };
    if (R.st === 'low') return { h: [['ยิงจริงแค่ ' + R.cov + '%', 'h'], [' ยังเอาไปบอกเจ้านายไม่ได้', '']], p: [['ไม่ได้ยิงครบ ', ''], L(R.no, 'ออเดอร์'), [(e.not ? ' ในนั้นหลุดผิดถึงลูกค้า ' + e.not + ' ใบ' : '') + (c ? ' ใบที่ยิงจริงเครื่องหยุดของผิดไว้ได้ ' + nf(c) + ' ออเดอร์' : ''), '']] };
    var day = R.first ? R.D.length + ' วันแรก' : 'เดือนนี้';
    if (R.st === 'few') return { h: c ? [[day + ' หยุดของผิดไว้แล้ว ', ''], [nf(c) + ' ออเดอร์', 'h']] : [[day + ' ยังไม่เจอของผิด', '']], p: [['ยิงจริงไป ' + nf(R.scan) + ' ออเดอร์ ยังเร็วไปที่จะสรุปว่าผิดบ่อยแค่ไหน ครบ ' + MANY + ' ออเดอร์แล้วจะบอกให้', '']] };
    return { h: c ? [['หยุดของผิดไว้ ', ''], [nf(c) + ' ออเดอร์', 'h'], [' ก่อนออกจากคลัง', '']] : [['ยิงจริง ' + nf(R.scan) + ' ออเดอร์ ไม่เจอของผิดเลย', '']], p: escSay(e) };
  }
  /** ที่หลุดถึงลูกค้าเป็นใบที่ยิงหรือเปล่า — พูดเท่าที่รู้ */
  function escSay(e) {
    if (!e.n) return [['ยังไม่มีใครแจ้งว่าส่งผิดถึงลูกค้า', '']];
    if (e.all) return [['ใบที่ยิงครบแล้วยังหลุดผิดถึงลูกค้า ' + e.all + ' ใบ', 'b'], [' กดดูที่ หลุดถึงลูกค้า', '']];
    if (e.un) return [['หลุดผิดถึงลูกค้า ' + e.n + ' ใบ ', ''], [e.un === e.n ? 'ยังไม่รู้ว่าได้ยิงไหม' : 'ในนั้น ' + e.un + ' ใบยังไม่รู้ว่าได้ยิงไหม', ''], [' ใส่เลขออเดอร์ในแท็บส่งผิดแล้วจะรู้', '']];
    return [['ใบที่ยิงครบ ไม่มีใบไหนหลุดผิดถึงลูกค้า', 'b'], [' ที่หลุด ' + e.n + ' ใบเป็นใบที่ไม่ได้ยิงครบ', '']];
  }
  var DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'], DW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  function wd(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function dow(d) { return 'วัน' + DOW[wd(d)]; }
  function dd(d) { return DW[wd(d)] + ' ' + K().dn(d); }

  /** ช่วงของวันที่ผิดเยอะกว่างานจริง → {t ช่วง, p % ของที่ผิด, q % ของออเดอร์} · ต้องมีที่ผิดตั้งแต่ 10 และต่างกัน 15 จุดขึ้นไป ไม่งั้นเป็นเรื่องบังเอิญได้ */
  var WIN = [['ก่อนเที่ยง', 5, 12], ['ช่วงบ่าย 12:00–17:00', 12, 17], ['หลัง 17:00', 17, 29]];
  function shift(R) {
    if (R.C.length < 10 || R.scan < MANY || R.cov < SAFE) return null; var best = null, hr = function (h) { h = +h; return h < 5 ? h + 24 : h; };
    WIN.forEach(function (w) {
      var on = function (h) { h = hr(h); return h >= w[1] && h < w[2]; }, p = R.C.filter(function (c) { return on(c.h); }).length / R.C.length, q = Object.keys(R.H).reduce(function (s, h) { return s + (on(h) ? R.H[h][0] : 0); }, 0) / R.scan;
      if (p - q >= 0.15 && (!best || p - q > best.g)) best = { t: w[0], p: Math.round(p * 100), q: Math.round(q * 100), g: p - q };
    });
    return best && { t: best.t, p: best.p, q: best.q };
  }
  /** ชั่วโมงที่กดผ่านโดยไม่ยิงมากสุด → ชั่วโมง หรือ null */
  function peak(R) { var h = null; Object.keys(R.H).forEach(function (k) { if (R.H[k][1] > (h === null ? 0 : R.H[h][1])) h = k; }); return h === null ? null : +h; }
  function money(R, cfg) { return Math.round(R.C.length * cfg.cost * (1 - cfg.self / 100)); }
  /** เรื่องที่จะทำต่อ (ในใบส่งเจ้านาย) */
  function todo(R) {
    var x = R.P.filter(function (p) { return !p.fix && p.n >= 2; })[0]; if (x) return x.a + ' กับ ' + x.b + ' ยังสลับกัน ' + x.n + ' ออเดอร์ จะแยกที่เก็บให้ห่างกัน';
    if (R.cov < GOAL) return 'ยิงให้ครบเกิน ' + GOAL + '% ตอนนี้ ' + R.cov + '%'; return R.P.some(function (p) { return p.fix; }) ? 'ดูผลของที่แก้ไปแล้วต่ออีกหนึ่งเดือน' : 'ยิงให้ครบทุกใบต่อไป';
  }
  function text(a) { return a.map(function (x) { return x[0]; }).join(''); }
  function range(R) { return +R.a.slice(8) === +R.z.slice(8) ? K().dn(R.z) : +R.a.slice(8) + '–' + K().dn(R.z); }
  function pct(R) { return R.ln ? (1 - R.lb / R.ln) * 100 : null; }
  /** ข้อความส่ง LINE */
  function line(R, cfg, baht) {
    var v = verdict(R, cfg), p = pct(R);
    return ['ผลของระบบยิงตรวจ ทีม Outbound ' + range(R), text(v.h), text(v.p).replace(' กดดูที่ หลุดถึงลูกค้า', ''), 'ยิงจริง ' + R.cov + '% จาก ' + nf(R.N) + ' ออเดอร์' + (p === null ? '' : ' แพ็กทันรถ ' + nf(p, 1) + '%')].concat(baht && cfg.set ? ['กันเงินไว้ได้ประมาณ ' + nf(money(R, cfg)) + ' บาท คิดที่ ' + nf(cfg.cost) + ' บาทต่อออเดอร์ หักที่น้องเห็นเอง ' + cfg.self + '%'] : []).join('\n');
  }

  G.TeamKpiProof = { KEY: KEY, FROM: FROM, DEF: DEF, SAFE: SAFE, GOAL: GOAL, MANY: MANY, TY: TY, TN: TN, HOW: HOW, cfgOf: cfgOf, packOf: packOf, months: months, span: span, make: make, trial: trial, verdict: verdict, shift: shift, peak: peak, money: money, todo: todo, text: text, range: range, pct: pct, line: line, nf: nf, wd: wd, DW: DW, dd: dd };
})(typeof window !== 'undefined' ? window : globalThis);
