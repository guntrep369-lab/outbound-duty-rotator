/**
 * @file pick-edit.js — ตั้งกลยุทธ์หยิบของ: สร้าง แก้ คัดลอก ลบ จัดลำดับ และใส่สินค้าที่ยังไม่มีกลยุทธ์ (กติกาอยู่ใน pick-strat.js)
 *
 * แก้ได้เฉพาะหัวหน้ากับหัวหน้ากะ · เก็บในฐานชุดเดียวทั้งทีม (scan_pick_do op strat) ทุกเครื่องได้ตามทันที
 * บันทึกทีละอัน: เอาการแก้ไปวางบนรายการล่าสุด ถ้าเพิ่งมีคนอื่นแก้อันอื่น ของเขาไม่หาย · อันเดียวกันถูกแก้ระหว่างเปิดค้าง = บอกก่อน กดซ้ำถึงทับ
 * PickEdit.create(A, {list(): กลยุทธ์ตามลำดับ, jobs(): งานที่รอออกใบทั้งหมด, none(): งานที่ไม่เข้ากลยุทธ์ไหน, paint()}) → {act, input(ช่อง), closed(), ranked(): ลำดับที่กำลังจัด | null}
 * PickEdit.hold(กล่อง, f) วาดใหม่โดยไม่เสียตำแหน่งเลื่อนกับช่องที่กำลังกด
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, S = G.PickStrat, V = G.ScanView, O = G.OrdCore, D = G.document, $ = (id) => D.getElementById(id), { esc, btn } = G.OrdBase;
  const mark = (e) => e.id || [e.tagName, e.dataset.a, e.dataset.k, e.dataset.v, e.dataset.ck].join('|');
  function hold(root, f) {
    const a = D.activeElement, m = a && root.contains(a) ? mark(a) : '', y = root.scrollTop; f(); root.scrollTop = y;
    if (m && !root.contains(D.activeElement)) { const e = Array.from(root.querySelectorAll('button,input,select,textarea')).find((x) => mark(x) === m); if (e) e.focus({ preventScroll: true }); }
  }

  function create(A, o) {
    const db = () => A.db, d = (k, v) => ' data-' + k + '="' + esc(v) + '"', chip = (a, on, t, x) => '<button type="button" class="btn sm" data-a="' + a + '" aria-pressed="' + !!on + '"' + (x || '') + '>' + t + '</button>', name = (c) => C.prod(db(), c).n, uniq = (l) => Array.from(new Set(l)), copy = (v) => JSON.parse(JSON.stringify(v));
    const field = (t, h, tip) => '<div class="pk-f" role="group" aria-label="' + t + '"><b>' + t + '</b><div class="pk-c">' + h + '</div>' + (tip ? '<small>' + tip + '</small>' : '') + '</div>';
    let ed = null, rank = null, put = null, busy = false;

    /* ══ บันทึก ══ */
    /** f(รายการล่าสุด) → รายการใหม่ | null = เลิก · มีคนแก้ตัดหน้าพอดี = ดึงของใหม่แล้ววางซ้ำ */
    async function save(f, ok) {
      if (busy) return false; busy = true;
      try {
        for (let i = 0; ; i++) {
          const s = A.y.st().strat, l = f(copy(S.read(s ? s.l : null))); if (!l) return false;
          try { await A.y.run((api, rev) => api.pick({ op: 'strat', l, was: s ? s.l : null }, rev)); if (ok) A.toast(ok); return true; } catch (e) { if (!e || e.code !== 'P0409' || i > 1) { A.toast(A.fail(e), null, true); return false; } await A.y.pull(); }
        }
      } finally { busy = false; }
    }

    /* ══ แก้หนึ่งกลยุทธ์ ══ */
    const sized = () => ed.s.cats.some((k) => P.SIZED.includes(k)), codes = (k, t) => (!ed.s[k].length ? '' : '<small>' + t + '</small>' + ed.s[k].map((c) => '<span class="pk-cd">' + esc(name(c)) + '<button type="button" data-a="ecut"' + d('k', k) + d('v', c) + ' aria-label="เอา ' + esc(name(c)) + ' ออก">×</button></span>').join(''));
    function editor() {
      const s = ed.s, many = (k, l, t) => l.map((v) => chip('e', s[k].includes(v), t ? t(v) : esc(v), d('k', k) + d('v', v))).join(''), cars = uniq(O.CARS.concat(s.cars));
      const html = '<div class="pk-ed"><div><div class="pk-f"><label for="k-en"><b>ชื่อ</b></label><input class="pk-tx" id="k-en" data-typed maxlength="40" autocomplete="off" value="' + esc(s.n) + '" placeholder="เช่น ที่นอน 6 ฟุต"></div>' +
        field('หมวดสินค้า', many('cats', P.CATS.filter((c) => c[0] !== 'etc').map((c) => c[0]), (k) => P.CATS.find((c) => c[0] === k)[1]), 'สินค้าใหม่ในหมวดนี้เข้ากลยุทธ์ให้เอง ไม่ต้องมาเพิ่มรหัส') + (sized() ? field('ไซซ์', chip('ez', !s.z.length, 'ทุกไซซ์') + many('z', S.sizes(db()), (v) => v + ' ฟุต')) : '') +
        '<div class="pk-f"><label for="k-ef"><b>เพิ่มหรือยกเว้นทีละรหัส</b></label><input class="pk-tx" id="k-ef" data-typed type="search" autocomplete="off" placeholder="พิมพ์ชื่อ ยิงบาร์โค้ด หรือวางรหัสหลายตัว"><div class="pk-res" id="k-er"></div><div>' + codes('add', 'เพิ่มเอง') + codes('cut', 'ยกเว้น') + '</div></div>' +
        field('ที่มาของ', many('src', ['RT', 'QA'], (v) => 'ต้องเบิกจาก ' + C.SRC[v])) + field('ขนส่ง', chip('ec', !s.cars.length, 'ทุกขนส่ง') + many('cars', cars)) + field('จำนวนในกล่อง', [['', 'ทั้งหมด'], ['1', 'ชิ้นเดียว'], ['2', 'หลายชิ้น']].map((v) => chip('e1', s.one === v[0], v[1], d('v', v[0]))).join('')) +
        field('กล่องที่มีของกลุ่มอื่นปน', chip('em', s.mix, 'รับด้วย หยิบทั้งกล่อง', d('v', 1)) + chip('em', !s.mix, 'ไม่รับ', d('v', ''))) + field('ใบละไม่เกิน (กล่อง)', S.MAXS.map((v) => chip('ex', s.max === v, v ? String(v) : 'ไม่จำกัด', d('v', v))).join('')) + '</div><div id="k-now" class="pk-nw"></div></div>' +
        '<div class="pk-fo">' + (ed.old ? '<button type="button" class="lk bad" data-a="edel">ลบกลยุทธ์</button>' : '') + '<span class="sp"></span>' + btn('dx', 'ยกเลิก') + btn('esave', 'บันทึก', '', 'pri') + '</div>';
      hold($('dlg'), () => { A.dlg(ed.old ? 'แก้กลยุทธ์' : 'สร้างกลยุทธ์', html, true); now(); });
    }
    /** งานตอนนี้ที่จะเข้ากลยุทธ์ที่กำลังแก้ */
    function now() {
      const s = ed.s, L = o.list(), at = ed.old ? Math.max(0, L.findIndex((x) => x.id === s.id)) : ed.at, r = S.now(db(), L, s, at, o.jobs()), n = r.l.length, g = S.any(s) ? S.goods(db(), s) : [];
      $('k-now').innerHTML = '<div><b>งานตอนนี้ที่เข้ากลยุทธ์นี้</b><div class="pk-no"><span><b>' + n + '</b>กล่อง</span><span><b>' + S.qty(r.l) + '</b>ชิ้น</span><span><b>' + (n ? (s.max ? Math.ceil(n / s.max) : 1) : 0) + '</b>ใบ</span></div>' + r.lost.map((x) => '<small>อีก ' + x[1] + ' กล่องอยู่กับ "' + esc(x[0]) + '" เพราะอยู่ลำดับบนกว่า</small>').join('') + r.took.map((x) => '<small>ดึงมาจาก "' + esc(x[0]) + '" ' + x[1] + ' กล่อง</small>').join('') + '</div>' +
        '<div><b>สินค้าในกลยุทธ์ ' + g.length + ' รหัส</b>' + (g.length ? '<ul>' + g.slice(0, 12).map((c) => '<li><span>' + esc(name(c)) + '</span><button type="button" class="lk" data-a="eno"' + d('v', c) + ' aria-label="ยกเว้น ' + esc(name(c)) + '">ยกเว้น</button></li>').join('') + '</ul>' + (g.length > 12 ? '<small>และอีก ' + (g.length - 12) + ' รหัส</small>' : '') : '<small>' + (S.any(s) ? (s.src.length ? 'ทุกสินค้าที่ต้องเบิก' : 'ยังไม่มีสินค้าที่ตรง') : 'เลือกหมวด หรือเพิ่มรหัสก่อน') + '</small>') + '</div>';
    }
    const draft = () => { if ($('k-en')) ed.s.n = $('k-en').value; }, flip = (l, v) => (l.includes(v) ? l.filter((x) => x !== v) : l.concat(v)), edit = (f) => (x) => { if (!ed) return; draft(); f(ed.s, x); editor(); };
    const start = (s, at, old) => { ed = { s, at, old: old ? JSON.stringify(old) : '', sure: false }; editor(); }, add = (s, l) => { s.cut = s.cut.filter((c) => !l.includes(c)); s.add = uniq(s.add.concat(l)); };
    async function keep() {
      if (!ed) return; draft(); const s = ed.s, me = ed, why = S.check(s); s.n = s.n.trim(); if (why) { A.toast(why, null, true); if (!s.n) $('k-en').focus(); return; }
      const ok = await save((l) => {
        const i = l.findIndex((x) => x.id === s.id), was = l[i]; if (me.old && was && JSON.stringify(was) !== me.old && !me.sure) { me.sure = true; A.toast('มีคนเพิ่งแก้กลยุทธ์นี้ กดบันทึกอีกครั้งถ้าจะใช้ของคุณ', null, true); return null; }
        if (i >= 0) l[i] = s; else { const at = me.near ? l.findIndex((x) => x.id === me.near) : 0; l.splice(Math.max(0, at), 0, s); } return l;
      }, 'บันทึกแล้ว'); if (ok && ed === me) { ed = null; A.shut(); } if (ok) o.paint();
    }
    /** พิมพ์ชื่อ = ขึ้นให้เลือก · วางหลายรหัส = เพิ่มให้เลย */
    function seek(t) {
      const v = t.value.trim(), all = uniq(C.up(v).split(/[\s,;]+/).filter((c) => db().P[c])), hit = C.resolve(db(), v), low = v.toLowerCase(); if (all.length > 1) { draft(); add(ed.s, all); editor(); A.toast('เพิ่ม ' + all.length + ' รหัส'); return; }
      const l = v.length < 2 ? [] : uniq((hit.type === 'item' ? [C.plain(hit.key)] : []).concat(Object.keys(db().P).filter((c) => db().P[c].t !== 'off' && !C.bare(c) && (c + ' ' + db().P[c].n).toLowerCase().includes(low)))).slice(0, 8);
      $('k-er').innerHTML = l.map((c) => '<button type="button" data-a="eadd"' + d('v', c) + '>' + esc(name(c)) + ' <span class="tk">' + esc(V.cd(c)) + '</span></button>').join('') || (v.length < 2 ? '' : '<p>ไม่พบสินค้านี้</p>');
    }

    /* ══ ของที่ไม่เข้ากลยุทธ์ไหน ══ */
    function askPut() {
      const l = S.loose(db(), o.list(), o.none()); if (!put) put = new Set(l.length ? l : S.sum(o.none()).map((r) => C.plain(r.s)));
      A.dlg('ใส่สินค้านี้ในกลยุทธ์ไหน', !l.length ? '<p>สินค้าในกล่องเหล่านี้มีกลยุทธ์แล้ว แต่กล่องไม่ตรงเงื่อนไข เช่น ขนส่ง จำนวนในกล่อง หรือไม่รับของปน กด แก้ไข ที่กลยุทธ์นั้น หรือตั้งกลยุทธ์ใหม่ให้กล่องแบบนี้</p><div class="row pk-go">' + btn('enew', '+ สร้างกลยุทธ์', d('k', 'put')) + '</div>' :
        '<div class="pk-sc">' + l.map((c) => '<label class="pk-r"><input type="checkbox" class="ck" data-eput="' + esc(c) + '"' + (put.has(c) ? ' checked' : '') + '><span>' + esc(name(c)) + ' <span class="tk">' + esc(V.cd(c)) + '</span></span></label>').join('') + '</div><div class="pk-f pk-pi"><b>เลือกกลยุทธ์ที่จะใส่</b><div class="pk-c">' + o.list().filter((s) => !s.src.length).map((s) => btn('eputin', esc(s.n), d('v', s.id))).join('') + btn('enew', '+ สร้างกลยุทธ์', d('k', 'put')) + '</div><small>เลือกครั้งเดียว จำไว้ให้ครั้งต่อไป</small></div>');
    }
    const act = {
      enew: (x) => { const s = S.blank({ id: C.uid() }); if (x.k === 'put' && put) s.add = Array.from(put); put = null; start(s, 0, null); },
      eedit: (x) => { const s = o.list().find((y) => y.id === x.v); if (s) start(copy(s), 0, s); },
      edup: (x) => { const l = o.list(), i = l.findIndex((y) => y.id === x.v); if (i < 0) return; const s = copy(l[i]); s.id = C.uid(); s.n = s.n.slice(0, 36) + ' (2)'; start(s, i, null); ed.near = x.v; },
      e: edit((s, x) => { const v = x.k === 'z' ? +x.v : x.v; s[x.k] = flip(s[x.k], v); if (!sized()) s.z = []; }), ez: edit((s) => { s.z = []; }), ec: edit((s) => { s.cars = []; }), e1: edit((s, x) => { s.one = x.v; }), em: edit((s, x) => { s.mix = !!x.v; }), ex: edit((s, x) => { s.max = +x.v; }),
      eadd: edit((s, x) => add(s, [x.v])), eno: edit((s, x) => { if (s.add.includes(x.v)) s.add = s.add.filter((c) => c !== x.v); if (S.has(db(), s, x.v)) s.cut = uniq(s.cut.concat(x.v)); }), ecut: edit((s, x) => { s[x.k] = s[x.k].filter((c) => c !== x.v); }),
      esave: keep, edel: (x, b) => A.sure(b, async () => { const id = ed && ed.s.id; if (!id || !await save((l) => l.filter((y) => y.id !== id), 'ลบแล้ว งานไม่หาย ย้ายไปกลยุทธ์อื่นหรือแถวล่างสุด')) return; ed = null; A.shut(); o.paint(); }),
      eput: () => { put = null; askPut(); }, eputin: async (x) => {
        const l = put ? Array.from(put) : [], s = o.list().find((y) => y.id === x.v); if (!l.length || !s) { A.toast('ติ๊กสินค้าก่อน', null, true); return; }
        if (!await save((a) => { const t = a.find((y) => y.id === x.v); if (!t) return null; add(t, l); return a; }, 'อยู่ใน "' + s.n + '" แล้ว')) return; put = null; o.paint(); if (S.loose(db(), o.list(), o.none()).length) askPut(); else A.shut();
      },
      krank: () => { rank = o.list().slice(); o.paint(); }, krno: () => { rank = null; o.paint(); }, kup: (x) => move(+x.v, -1), kdown: (x) => move(+x.v, 1),
      krsave: async () => { const ids = (rank || []).map((s) => s.id), at = (s) => { const i = ids.indexOf(s.id); return i < 0 ? -1 : i; }; if (await save((l) => l.sort((a, b) => at(a) - at(b)), 'บันทึกลำดับแล้ว')) rank = null; o.paint(); },
    };
    function move(i, n) { if (!rank || !rank[i + n]) return; const l = rank.slice(); l.splice(i + n, 0, l.splice(i, 1)[0]); rank = l; o.paint(); }
    return { act, ranked: () => rank, closed: () => { ed = null; put = null; }, input: (t) => { if (t.id === 'k-ef' && ed) seek(t); }, change: (t) => { const c = t.dataset && t.dataset.eput; if (c === undefined || !put) return false; if (t.checked) put.add(c); else put.delete(c); return true; } };
  }

  G.PickEdit = { create, hold };
})(window);
