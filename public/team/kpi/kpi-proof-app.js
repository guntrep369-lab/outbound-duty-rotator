/**
 * @file kpi-proof-app.js — แท็บ "ผลของแอป" ในหน้า KPI ทีม: โหลดยอด ปุ่ม และใบส่งเจ้านาย (ตัวเลข kpi-proof.js · วาด kpi-proof-draw.js)
 *
 * create(x) → {draw(), load(), on(e) กดแล้ว true = เป็นปุ่มของแท็บนี้, change(t), boss(), act {ปุ่ม data-a}}
 *   x = ของที่หน้า KPI มีอยู่แล้ว {$, db(), kv() ก้อน kpi/proof, save(เปลี่ยน), roster(), head(), phone(), today(), demo(), q() ส่วนท้ายลิงก์, redraw วาดทั้งหน้า, open, shut, toast, busy}
 * ยอดอ่านจากฐานทีละสองเดือน (เดือนที่ดู + เดือนก่อน) จำไว้ 1 นาทีใน TeamScan · ฐานยังไม่มีคำสั่งนี้ = บอกว่ายังไม่พร้อม แท็บอื่นใช้ได้ตามปกติ
 * โหมดซ้อม: ตัวเลขสมมติจาก kpi-demo.js ค่าที่กดอยู่ในหน้าจอเท่านั้น
 * โหลดเป็น classic script หลัง kpi-proof-draw.js kpi-demo.js ก่อน kpi-app.js เปิดเป็น window.TeamKpiProofApp
 */
(function (G) {
  'use strict';

  var P = G.TeamKpiProof, W = G.TeamKpiProofDraw, C = G.TeamKpi, L = G.ShiftLog;

  /** ที่หลุดถึงลูกค้า จากแท็บส่งผิด · วัน = วันที่ยิงใบนั้นเสร็จ (รู้จากหลักฐานที่เก็บไว้) ไม่รู้ = วันที่จด */
  function escaped(log, defs) {
    return L.errList(log || {}, '', defs || []).filter(function (e) { return L.errFound(e) === 'after'; }).map(function (e) { var s = e.scan || {}; return { d: s.at > 0 ? new Date(s.at + 2 * 36e5).toISOString().slice(0, 10) : e.date, n: L.errN(e), s: s.s }; });
  }
  /** เดือนก่อนเริ่มใช้ จดว่าผิดไว้กี่ครั้ง · null = ไม่ได้จด */
  function before(log, defs, from) { var m = C.addDays(from.slice(0, 7) + '-01', -1).slice(0, 7), a = L.errList(log || {}, m, defs || []); return { m: m, n: a.length ? a.reduce(function (s, e) { return s + L.errN(e); }, 0) : null }; }

  function create(x) {
    var $ = x.$, u = { ev: '', f: null, all: false, more: false, go: true, baht: false }, m = '', got = {}, err = null, api = null, fake = null, kind = 'month', mine = null, R = null, cfg = null, tm = null;

    function demo() { if (!x.demo()) return null; if (!fake || fake.kind !== kind) fake = Object.assign({ kind: kind }, G.TeamKpiDemo.proof(x.today(), kind)); return fake; }
    function raw() { var f = demo(); return f ? Object.assign({}, x.kv(), { from: f.from, fix: f.fix }, mine) : Object.assign({}, x.kv(), mine); }
    function today() { var f = demo(); return f ? f.today : x.today(); }
    function key() { return P.span(m).join('|'); }
    function build() {
      cfg = P.cfgOf(raw()); var MS = P.months(cfg, today()), f = demo(), ro = x.roster() || {}, c = got[key()]; if (MS.indexOf(m) < 0) { m = MS[MS.length - 1]; c = got[key()]; }
      var r = f ? f.r : c && c.r; R = r ? P.make({ r: r, cfg: cfg, m: m, today: today(), errs: f ? f.errs : escaped(ro.shiftLog, ro.shiftDefs), was: f ? f.was : before(ro.shiftLog, ro.shiftDefs, cfg.from) }) : null;
      if (!u.ev && R) u.ev = R.st === 'low' ? 'scan' : 'hit'; return { MS: MS, r: r };
    }
    function load() {
      if (demo()) return draw(); if (!m) build(); var k = key(), s = k.split('|'); api = api || (G.TeamScan && G.TeamScan.open(x.db())); if (!api) { err = new Error('ต่อฐานข้อมูลไม่ได้'); return draw(); }
      if (!got[k]) draw();
      return api.sum(s[0], s[1]).then(function (r) { got[k] = { r: r }; err = null; if (k === key()) draw(); }, function (e) { if (k === key() && !got[k]) { err = e; draw(); } });
    }
    /** ฐานยังไม่มีคำสั่งนี้ (ยังไม่ลง team_v46_proof) */
    function noDb(e) { return /PGRST202|42883/.test(String(e.code)); }

    function draw() {
      var el = $('k-v2'); if (!el || el.hidden) return; var b = build(), i = b.MS.indexOf(m), mo = $('k-mo');
      mo.querySelector('span').textContent = C.name(m) + ' ' + (+m.slice(0, 4) + 543); mo.querySelector('[data-pfmo="-1"]').disabled = i < 1; mo.querySelector('[data-pfmo="1"]').disabled = i >= b.MS.length - 1;
      $('k-out').disabled = !R || R.st === 'zero';
      if (!b.r) { el.innerHTML = err ? '<div class="empty"><b>' + (noDb(err) ? 'แท็บนี้ยังไม่พร้อมใช้' : 'โหลดไม่ได้') + '</b>' + (noDb(err) ? 'ฐานข้อมูลยังไม่ได้อัปเดต แท็บอื่นใช้ได้ตามปกติ' : G.TeamKpiDraw.esc(err.message || 'ต่อเน็ตไม่ได้')) + '<div class="act"><button type="button" class="btn" data-pfr>ลองใหม่</button></div></div>' : '<p class="mut">กำลังโหลด…</p>'; return; }
      var w = Math.max(280, el.clientWidth - (x.phone() ? 20 : 40) - 2), y = G.scrollY; el.innerHTML = W.page(R, cfg, u, { W: w, phone: x.phone(), head: x.head(), trial: P.trial(b.r, cfg.from) }); u.go = false; if (G.scrollY !== y) G.scrollTo(0, y);
    }
    function pick(k, v) { u.f = u.f && u.f.k === k && u.f.v === v ? null : { k: k, v: v }; u.all = false; draw(); }
    function focus(s) { var b = $('k-v2').querySelector(s); if (b) b.focus({ preventScroll: true }); }
    function save(patch) { if (demo()) { mine = P.packOf(mine, patch); return Promise.resolve(); } return x.save(function (v) { return P.packOf(v, patch); }); }
    /** กดเพิ่ม / ลด รัว ๆ บันทึกครั้งเดียวตอนหยุดกด */
    function step(k, n) {
      mine = mine || {}; mine[k] = k === 'cost' ? Math.max(0, Math.min(100000, cfg.cost + n * 100)) : Math.max(0, Math.min(90, cfg.self + n * 10)); draw(); focus('[data-pfs="' + k + '"][data-n="' + n + '"]'); clearTimeout(tm);
      if (!demo()) tm = setTimeout(function () { var p = {}; ['cost', 'self'].forEach(function (q) { if (mine && q in mine) p[q] = mine[q]; }); save(p).then(function () { Object.keys(p).forEach(function (q) { if (mine && mine[q] === p[q]) delete mine[q]; }); }, function (e) { mine = null; draw(); x.toast(e.message); }); }, 900);
    }

    /** ให้จบในแผ่นเดียว: ชื่อของยาวจนล้น = ตัดตัวอย่างทีละแถว แล้วค่อยตัดเรื่องที่แก้ */
    function fit(a) { a.style.minHeight = '0'; for (var i = 0; i < 9 && a.offsetHeight > 1116; i++) { var t = a.querySelectorAll('.ls tbody tr'), q = a.querySelectorAll('.fxp'); if (t.length > 1) t[t.length - 1].remove(); else if (t.length) t[0].closest('div').remove(); else if (q.length > 1) q[q.length - 1].remove(); else break; } a.style.minHeight = ''; }
    function boss() {
      if (!R || R.st === 'zero') return; if (!cfg.set) u.baht = false;
      x.open('ใบส่งเจ้านาย', W.warn(R) + '<div class="act" style="margin-bottom:12px"><label class="pf-ck"><input type="checkbox" id="pf-baht"' + (u.baht ? ' checked' : '') + (cfg.set ? '' : ' disabled') + '> ใส่เรื่องเงินด้วย</label>' + (cfg.set ? '' : '<span class="nt" style="margin:0">' + (x.head() ? '<a href="../setup/' + x.q() + '#goal">ตั้งค่าเสียหายต่อใบ</a>ก่อน ถึงจะใส่ได้' : 'หัวหน้ายังไม่ได้ตั้งค่าเสียหายต่อใบ') + '</span>') + '</div><div class="desk"></div>', '<button type="button" class="btn" data-a="pfLine">คัดลอกข้อความ LINE</button><button type="button" class="btn pri" data-a="pfPrint">พิมพ์ A4</button>', 'big-d');
      var d = $('dlg').querySelector('.desk'), pad = x.phone() ? 20 : 36; d.innerHTML = '<div class="fit">' + W.paper(R, cfg, u, x.demo()) + '</div>';
      var f = d.firstChild; fit(f.firstChild); var w = d.clientWidth - pad, z = Math.min(1, w / 794); f.style.width = '794px'; f.style.transform = 'scale(' + z + ')'; f.style.marginLeft = Math.max(0, (w - 794 * z) / 2) + 'px'; d.style.height = f.firstChild.offsetHeight * z + pad + 'px';
    }
    var act = {
      pfPrint: function () { var f = $('dlg').querySelector('.fit'); $('kpi-print').innerHTML = f ? f.innerHTML : W.paper(R, cfg, u, x.demo()); G.print(); },
      pfLine: function () { var c = G.navigator.clipboard; (c ? c.writeText(P.line(R, cfg, u.baht)) : Promise.reject()).then(function () { x.toast('คัดลอกแล้ว ไปวางใน LINE ได้เลย'); }, function () { x.toast('เครื่องนี้คัดลอกเองไม่ได้'); }); },
      pfFix: function (b) {
        var k = b.dataset.k, w = b.dataset.w, p = R.P.filter(function (y) { return y.k === k; })[0]; if (!p) return x.shut();
        return x.busy(b, async function () {
          var d = today(), put = function (v) { var f = Object.assign({}, v && v.fix); if (!w) delete f[k]; else if (!f[k] || f[k].w !== w) f[k] = { w: w, d: d, n: [p.a, p.b] }; return f; };
          if (demo()) mine = P.packOf(mine, { fix: put(raw()) }); else await x.save(function (v) { return P.packOf(v, { fix: put(v) }); });
          x.shut(); draw(); x.toast(w ? 'จดแล้ว จะเริ่มนับก่อนกับหลังตั้งแต่วันนี้' : 'เอาออกแล้ว');
        });
      },
    };
    function on(e) {
      var t = e.target.closest ? e.target.closest('[data-pf],[data-pfe],[data-pfs],[data-pfx],[data-pfc],[data-pfa],[data-pfm],[data-pfr],[data-pfmo],[data-pfk]') : null, d = t && t.dataset; if (!t) return false;
      if (d.pfk) { kind = d.pfk; mine = null; m = ''; u = { ev: '', f: null, all: false, more: false, go: true, baht: false }; x.redraw(); var q = G.document.querySelector('[data-pfk="' + kind + '"]'); if (q) q.focus({ preventScroll: true }); }
      else if (d.pfmo) { var MS = P.months(cfg, today()), n = MS[MS.indexOf(m) + +d.pfmo]; if (n) { m = n; u = { ev: '', f: null, all: false, more: false, go: false, baht: u.baht }; err = null; load(); } }
      else if ('pfr' in d) { err = null; load(); }
      else if (d.pf) { pick(d.pf, d.pf === 'h' ? +d.pv : d.pv); if (t.tagName === 'BUTTON') focus('[data-pf="' + d.pf + '"][data-pv="' + G.CSS.escape(d.pv) + '"]'); if (x.phone() && u.f) $('pf-list').scrollIntoView({ block: 'start', behavior: G.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
      else if (d.pfe) { u.ev = d.pfe; draw(); focus('[data-pfe="' + d.pfe + '"]'); }
      else if (d.pfs) { if (x.head()) step(d.pfs, +d.n); }
      else if (d.pfx) { var p = R && R.P.filter(function (y) { return y.k === d.pfx; })[0]; if (p && x.head()) x.open('แก้ยังไงไปแล้ว', W.fixBox(p) + '<p class="err" id="k-bad" role="alert"></p>'); }
      else if ('pfc' in d) { u.f = null; draw(); } else if ('pfa' in d) { u.all = true; draw(); } else if ('pfm' in d) { u.more = true; draw(); }
      return true;
    }
    function change(t) { if (t.id !== 'pf-baht') return false; u.baht = t.checked; boss(); return true; }
    /** แถบโหมดซ้อม: เลือกดูแต่ละสถานการณ์ */
    function strip() { return '<span>โหมดซ้อม ตัวเลขสมมติทั้งหมด ดูตอน</span>' + [['month', 'ครบเดือน'], ['week', 'สัปดาห์แรก'], ['low', 'กดผ่านเยอะ'], ['none', 'ก่อนเริ่มใช้']].map(function (q) { return '<button type="button" class="btn sm" data-pfk="' + q[0] + '" aria-pressed="' + (q[0] === kind) + '">' + q[1] + '</button>'; }).join(''); }

    /* คำบอกตอนชี้กราฟ */
    var tip = null; G.document.addEventListener('pointermove', function (e) {
      var h = e.target.closest && e.target.closest('.pf .hit'), c = h && h.closest('.ch'); if (!h || !c) { if (tip) { tip.remove(); tip = null; } return; }
      if (!tip || tip.parentNode !== c) { if (tip) tip.remove(); tip = G.document.createElement('div'); tip.className = 'tip'; c.appendChild(tip); }
      var s = h.dataset.tip.split('|'), b = G.document.createElement('b'), r = c.getBoundingClientRect(); b.textContent = s[0]; tip.textContent = ''; tip.appendChild(b); tip.appendChild(G.document.createTextNode(s[1]));
      tip.style.left = Math.max(0, Math.min(e.clientX - r.left + 12, r.width - tip.offsetWidth)) + 'px'; tip.style.top = Math.max(-8, e.clientY - r.top - tip.offsetHeight - 10) + 'px';
    });
    return { draw: draw, load: load, on: on, change: change, boss: boss, act: act, strip: strip, ctx: function () { return { R: R, cfg: cfg, m: m, u: u }; } };
  }

  G.TeamKpiProofApp = { create: create, escaped: escaped, before: before };
})(typeof window !== 'undefined' ? window : globalThis);
