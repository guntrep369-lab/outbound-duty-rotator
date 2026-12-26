/**
 * @file scan-file.js — ด่านไฟล์ออเดอร์: อ่านไฟล์ บอกจุดที่ข้อมูลไม่ครบ แก้ตรงนั้นได้เลย
 *
 * ใช้ร่วมกันสองหน้า: แท็บโหลดไฟล์ (scan-head.js) และลิงก์ที่ 3PL อัปไฟล์เอง (send.html)
 * ใบที่ยังมีจุดติดไม่ผ่านด่าน — น้องคลังไม่มีวันเจอใบที่ยิงไม่ได้เพราะไม่มีรหัส
 *
 * ของไม่มีรหัส: กด ของพิเศษ ไม่มีรหัส ได้เลย ไม่ต้องใส่เลขแทน (จอยิงให้น้องกดว่าใส่แล้ว) · ใส่เลขมั่วไม่ผ่าน · กติกาอยู่ใน scan-read.js
 *
 * ScanFile.create({el, cars, today(), known(), code(ข้อความ), change(r), esc, boss: หน้าหัวหน้า}) →
 *   take(อ่าน, ชื่อไฟล์) อ่านไฟล์แล้ววาด · show(ก้อนที่ 3PL ส่งมา) · clear() · r() ผลล่าสุด · names() ชื่อที่จะเก็บ
 *   doubts() เลขงานที่ขาด = อาจมีออเดอร์ตกหล่น [ข้อความ] — นับให้เอง ไม่ให้ใครพิมพ์จำนวน (พิมพ์ผิดได้)
 *   rest() ชีตอื่นที่มีออเดอร์ของวันนี้และยังไม่ได้ทำ [ข้อความ] · next() ชีตนี้เสร็จแล้ว ไปชีตถัดไป → ชื่อชีต ('' = หมดแล้ว) · heads() คำนำหน้าเลขงานทุกชีต
 *     o.queue(ก้อนที่เปิดอยู่) → ยังมีไฟล์จากลิงก์รอรับอีกกี่ไฟล์ (เลขที่ขาดอาจอยู่ในนั้น)
 *     o.runs() → {known, seen} เลขงานที่เคยส่งมาแล้ว (null = ยังไม่รู้) ดู ScanRead.gaps
 *   left() จุดที่ยังติด (เฉพาะขนส่งที่เปิดใช้) · wait() จำนวนใบที่ยังไม่ผ่าน · message() ข้อความส่งกลับให้ 3PL แก้
 * ScanFile.hand(ตาราง, ชื่อไฟล์) ฝากไฟล์จากหน้าใบงานรถบริษัท (ตัดข้อมูลลูกค้าแล้ว) ข้ามหน้าในแท็บเดียวกัน · hand() หยิบแล้วลบ → {name, mx} | null
 * ScanFile.grids(File) → [ตารางทุกชีต] · near(ชื่อ, {รหัส: ชื่อ}) → [รหัสที่ชื่อคล้าย]
 */
(function (G) {
  'use strict';

  const D = G.document, XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  const R = () => G.ScanRead;
  let lib = null;

  /* ══ ไฟล์ → ตาราง ══ */
  function xlsx() {
    return lib || (lib = new Promise((ok, no) => {
      if (G.XLSX) { ok(G.XLSX); return; }
      const s = D.createElement('script'); s.src = XLSX_URL; s.crossOrigin = 'anonymous'; s.onload = () => ok(G.XLSX);
      s.onerror = () => { lib = null; no(new Error('โหลดตัวอ่าน Excel ไม่ได้ เช็กเน็ตแล้วลองใหม่')); }; D.head.append(s);
    }));
  }
  async function grids(f) {
    if (/\.(csv|tsv|txt)$/i.test(f.name)) {
      const b = await f.arrayBuffer(); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-874').decode(b); }
      if (t.split('\n')[0].includes('\t')) return [R().paste(t)];
      const X = await xlsx(), w = X.read(t, { type: 'string', raw: true }); return [X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: true, defval: '' })];
    }
    const X = await xlsx(), w = X.read(await f.arrayBuffer(), { type: 'array', cellStyles: true }), n = w.SheetNames.slice().sort((a, b) => (b.trim() === 'ออเดอร์') - (a.trim() === 'ออเดอร์'));
    return n.map((s) => {
      const ws = w.Sheets[s], t = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true }), top = ws['!ref'] ? X.utils.decode_range(ws['!ref']).s.r : 0;
      t.sheet = s; t.hide = []; (ws['!rows'] || []).forEach((x, i) => { if (x && x.hidden) t.hide.push(i - top); }); return t;      // แถวที่ถูกกรอง / ซ่อนไว้
    });
  }

  /* ══ ชื่อคล้าย — แนะนำเฉย ๆ คนต้องกดเลือกเอง ══ */
  const sizeOf = (n) => { const m = /(\d+(?:\.\d+)?)\s*(?:ฟุต|ft)/i.exec(n || ''); return m ? +m[1] : 0; };
  function near(name, dict) {
    const z = sizeOf(name);
    return Object.keys(dict).filter((s) => !R().bare(s) && (!z || !sizeOf(dict[s]) || sizeOf(dict[s]) === z)).map((s) => ({ s, v: R().like(name, dict[s]) }))
      .filter((x) => x.v >= 0.7).sort((x, y) => y.v - x.v || (x.s < y.s ? -1 : 1)).slice(0, 4).map((x) => x.s);
  }

  /** ชื่อที่จะเก็บ: ไซซ์ที่เคยใส่ไว้ชนะชื่อในไฟล์ (ไฟล์ส่งชื่อไม่มีไซซ์มาทุกวัน จะได้ไม่ทับของที่แก้แล้ว) · รหัสเดียวทั้งขายทั้งแถม ใช้ชื่อที่ไม่มีคำว่าแถม */
  function better(file, old, mine) { const f = String(file || ''); return mine || (old && f && old !== f && (old.indexOf(f) === 0 || (!/^แถม/.test(old) && old.indexOf(f.replace(/^แถม\s*-?\s*/, '')) === 0)) ? old : f || old || ''); }

  function create(o) {
    const el = o.el, esc = o.esc, code = o.code || ((v) => v);
    let mx = null, r = null, name = '', fix = {}, own = {}, box = null, sheets = [], back = {};      // back = ของพิเศษที่สั่งให้กลับมาถามรหัส
    const known = () => o.known() || {};
    const names = () => { const k = known(), out = {}; Object.keys((r && r.names) || {}).forEach((s) => { out[s] = better(r.names[s], k[s], own[s]); }); return out; };
    const left = () => (r ? r.issues.filter((u) => u.on && !u.ok) : []);
    const wait = () => (r ? o.cars.reduce((a, c) => a + ((r.sum[c] || {}).w || 0), 0) : 0);

    function read() {
      const x = R().read(mx, { today: o.today(), cars: o.cars, fix, known: known(), hide: mx.hide, boss: o.boss, ask: back }); if (x.err) throw new Error(x.err); r = x;
    }
    /** ทุกชีตในไฟล์: อ่านชีตแรกที่เป็นตารางออเดอร์ · ชีตอื่นที่มีออเดอร์ของวันนี้ต้องบอก ไม่งั้นตกไปทั้งชีต */
    function open(all) {
      const S = (all || []).map((t) => ({ t, x: R().read(t, { today: o.today(), cars: o.cars, known: known(), boss: o.boss }) })), hit = S.find((s) => !s.x.err);
      if (!hit) throw new Error((S[0] && S[0].x.err) || 'อ่านไฟล์ไม่ได้');
      sheets = S.filter((s) => !s.x.err).map((s, i) => ({ t: s.t, name: s.t.sheet || 'ชีต ' + (i + 1), rows: s.x.rows, fresh: s.x.fresh, cons: s.x.cons.map((c) => c.c), done: false })); mx = hit.t; read();
    }
    /** ชีตอื่นที่ยังไม่ได้ทำ : เลขงานทุกเลขเข้าไปแล้วรอบก่อน = ทำแล้ว */
    const others = () => { const k = ((o.runs && o.runs()) || {}).known || {}, in1 = (c) => (k[c.slice(0, -4)] || []).includes(+c.slice(-4)); return sheets.filter((s) => s.t !== mx && s.fresh && !s.done && !(s.cons.length && s.cons.every(in1))); };
    /** เลขที่อยู่ในชีตถัดไปไม่ใช่เลขที่หาย */
    const gaps = () => { const k = (o.runs && o.runs()) || {}; return r && r.cons ? R().gaps(others().reduce((a, s) => a.concat(s.cons), r.cons.map((x) => x.c)), k.known, k.seen) : []; };
    const lack = () => gaps().filter((g) => g.miss.length).map((g) => 'เลขงานขาด ' + g.miss.length + ' งาน ' + R().spell(g.k, g.miss));
    const doubts = lack, rest = () => others().map((s) => 'ชีต ' + s.name + ' มีออเดอร์อีก ' + s.fresh + ' แถว');
    const heads = () => Array.from(new Set((sheets.length ? sheets.reduce((a, s) => a.concat(s.cons), []) : r ? r.cons.map((x) => x.c) : []).map((c) => c.slice(0, -4)).filter(Boolean)));
    const now = () => sheets.find((s) => s.t === mx);
    function next1() { const s = now(), n = others()[0]; if (s) s.done = true; if (!n) return ''; mx = n.t; fix = {}; back = {}; read(); draw(); return n.name; }
    async function take(get, n) { clear(); el.innerHTML = '<p class="muted pad">กำลังอ่าน…</p>'; try { open(await get()); } catch (e) { clear(); throw e; } name = n; draw(); return r; }
    /** ก้อนที่ผ่านด่านของ 3PL มาแล้ว */
    function show(b) {
      clear(); box = b; name = b.name; const sum = {}, other = {}, days = {};
      const L = b.labels.filter((u) => { const s = sum[u.car] || (sum[u.car] = { l: 0, q: 0, w: 0 }); s.l++; s.q += u.items.reduce((a, i) => a + i.q, 0); if (o.cars.includes(u.car)) { const d = u.day || o.today(); days[d] = (days[d] || 0) + 1; return true; } other[u.car] = (other[u.car] || 0) + 1; return false; });
      r = { labels: L, names: b.names || {}, issues: [], bad: [], warn: b.warn || [], other, sum, rows: b.labels.length, drop: [], days, cons: b.labels.filter((u) => u.con).map((u) => ({ c: u.con, car: u.car })) }; draw(); return r;
    }
    function clear() { mx = null; r = null; name = ''; fix = {}; own = {}; back = {}; box = null; sheets = []; el.innerHTML = ''; }

    /* ══ วาด ══ */
    const num = (f) => f === 'q' || f === 'b';
    const inp = (u, f, v, t, w) => '<input class="inp' + (num(f) ? ' num' : ' sc-code') + '" data-fx="' + esc(u.key) + '" data-f="' + f + '" value="' + esc(v || '') + '" autocomplete="off" spellcheck="false"' + (num(f) ? ' inputmode="numeric"' : ' autocapitalize="characters"') + ' aria-label="' + t + ' แถว ' + u.line + '" placeholder="' + w + '">';
    function hints(u) {
      if (!u.need.s || u.off || u.sp || (u.ok && fix[u.key] && fix[u.key].s)) return '';
      const d = Object.assign({}, r.names, names(), known()), l = (u.two || []).concat(near(u.name, d)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 4);
      /* รหัสหน้าตาแปลก / ชื่อไม่ตรงของในแถว: กดยืนยันได้ · เลขมั่วไม่มีปุ่มนี้ */
      const yes = u.y ? u.s : u.f && !u.no && !u.two && !/ไม่ใช่รหัส/.test(u.why) ? u.f : ''; if (yes) { if (l.includes(yes)) l.splice(l.indexOf(yes), 1); l.unshift(yes); }
      return l.length ? '<div class="sc-hint">' + l.map((s) => '<button type="button" data-fs="' + esc(s) + '" data-k="' + esc(u.key) + '"><b class="sc-code">' + esc(s) + '</b>' + (d[s] && d[s] !== u.name ? '<small>' + esc(d[s]) + (s === yes ? ' ยืนยันว่าใช่ตัวนี้' : '') + '</small>' : '<small>' + (s === yes ? 'ยืนยัน ใช้ตามนี้' : d[s] ? 'ชื่อตรงกัน' : '') + '</small>') + '</button>').join('') + '</div>' : '';
    }
    /** ของพิเศษ: ทางออกที่ถูกของของไม่มีรหัส แทนการใส่เลขมั่ว */
    const plain = (u) => (!u.need.s || u.off ? '' : u.sp ? '<button type="button" class="btn sm" data-sp="' + esc(u.key) + '">มีรหัส ใส่เอง</button>' : u.can && !(u.ok && fix[u.key]) ? '<button type="button" class="btn sm sc-nk" data-sp="' + esc(u.key) + '">ของพิเศษ ไม่มีรหัส</button>' : u.name && !u.two && !u.ok ? '<small>' + (u.had ? 'ตัวนี้มีรหัสแล้ว กดเลือกได้เลย' : 'ที่นอน / ท็อปเปอร์ต้องมีรหัส') + '</small>' : '');
    function rowOf(u) {
      const f = fix[u.key] || {}, can = u.on && !u.off, x = Object.keys(u.need).length;
      return '<div class="sc-gr' + (u.ok ? ' dn' : '') + (u.off ? ' off' : '') + '"><span class="ln">แถว ' + u.line + '</span>' +
        '<span class="lb">' + (u.need.t && can ? R().BYSO.includes(u.car) ? inp(u, 't', f.t, 'เลขออเดอร์', 'พิมพ์เลขออเดอร์') : inp(u, 't', f.t, 'Tracking', 'ยิงหรือพิมพ์ Tracking') : '<b class="sc-code">' + esc(u.t || '') + '</b>') + '<small>' + esc([u.so, u.car].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="nm">' + esc(u.name || '(ไม่มีชื่อ)') + '<small class="why">' + (u.off ? 'ตัดบรรทัดนี้ออก' : u.sp && u.ok ? 'ของพิเศษ น้องกด ใส่แล้ว แทนการยิง' : u.ok ? 'แก้แล้ว' : esc(u.no || u.why) + (u.raw ? ' (ในไฟล์: ' + esc(u.raw) + ')' : '')) + '</small></span>' +
        '<span class="sk">' + (u.need.c && can ? '<select class="inp" data-fx="' + esc(u.key) + '" data-f="c" aria-label="ขนส่ง แถว ' + u.line + '"><option value="">เลือกขนส่ง</option>' + R().CARS.map((c) => '<option' + (f.c === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' : u.need.s && can ? (u.sp ? '' : inp(u, 's', f.s, 'รหัสสินค้า', 'ยิงหรือพิมพ์รหัส') + hints(u)) + plain(u) : '<span class="sc-code">' + esc(u.s || '') + '</span>') + '</span>' +
        '<span class="qt">' + (u.need.q && can ? inp(u, 'q', f.q, 'จำนวน', 'จำนวน') : u.need.b && can ? inp(u, 'b', f.b, 'กล่องที่', 'กล่องที่') : u.q || '') + '</span>' +
        '<span class="ac">' + (!u.on ? '<span class="sc-tag">ยังไม่เปิดใช้</span>' : x ? '<button type="button" class="btn sm" data-off="' + esc(u.key) + '">' + (u.off ? 'เอากลับ' : 'ตัดออก') + '</button>' : '') + '</span></div>';
    }
    /** ชื่อเดียวกันหลายรหัส: ใส่ไซซ์ครั้งเดียว จำตลอด */
    function same() {
      if (!o.sizes) return '';
      const n = names(), k = known(), by = {}, all = Object.assign({}, k, n), chosen = Object.keys(own); Object.keys(all).forEach((s) => { if (R().bare(s)) return; const base = own[s] ? r.names[s] || k[s] : all[s]; if (base) (by[base] = by[base] || []).push(s); });
      const list = Object.keys(by).filter((x) => !R().hasSize(x) && by[x].length > 1 && by[x].some((s) => n[s])); if (!list.length) return '';
      return '<details class="sc-same"' + (chosen.length ? ' open' : '') + '><summary><b>' + list.length + ' ชื่อ</b> ใช้ซ้ำหลายรหัส ไฟล์ไม่บอกไซซ์<small>ใส่ไซซ์ครั้งเดียวจำตลอด ไม่ใส่ก็ได้ จอยิงจะโชว์เลขท้ายรหัสแทน</small></summary>' +
        list.map((x) => '<div class="sc-sn"><b>' + esc(x) + '</b>' + by[x].sort().map((s) => { const mine = (own[s] || '').slice(x.length).trim(); return '<div><span class="sc-code">' + esc(s) + '</span>' + ['3.5 ฟุต', '5 ฟุต', '6 ฟุต'].map((z) => '<button type="button" class="chip' + (mine === z ? ' on' : '') + '" data-sz="' + z + '" data-s="' + esc(s) + '" data-n="' + esc(x) + '" aria-pressed="' + (mine === z) + '">' + z.replace(' ฟุต', '') + '</button>').join('') + '<input class="inp" data-szx data-s="' + esc(s) + '" data-n="' + esc(x) + '" maxlength="30" autocomplete="off" placeholder="อื่น ๆ เช่น สี" aria-label="คำต่อท้ายของ ' + esc(s) + '" value="' + esc(/^(3\.5|5|6) ฟุต$/.test(mine) ? '' : mine) + '"></div>'; }).join('') + '</div>').join('') + '</details>';
    }
    /** ของไม่มีรหัสในไฟล์นี้: ให้คลังเห็นก่อนรับ · กดเพื่อกลับไปใส่รหัส */
    function free() {
      const m = {}; r.labels.forEach((u) => { if (u.st !== 'cancel') u.items.forEach((i) => { if (R().bare(i.s)) m[i.s] = (m[i.s] || 0) + i.q; }); }); const l = Object.keys(m), n = names(); if (!l.length) return '';
      return '<div class="sc-gh free"><b>ของพิเศษ ไม่มีรหัส ' + l.length + ' อย่าง</b><span>น้องกด ใส่แล้ว แทนการยิง' + (box ? '' : ' ถ้าจริง ๆ มีรหัส กดที่ชื่อ') + '</span><span class="chips">' + l.map((s) => (box ? '<span class="sc-tag">' : '<button type="button" class="chip" data-back="' + esc(s) + '">') + esc(n[s] || s) + ' ×' + m[s] + (box ? '</span>' : '</button>')).join('') + '</span></div>';
    }
    /** เลขงานของขนส่งนี้วิ่งครบไหม */
    function runOf(c, G2) {
      const L = G2.filter((g) => (r.cons.find((x) => R().conOf(x.c).slice(0, -4) === g.k) || {}).car === c); if (!L.length) return '';
      const miss = L.reduce((a, g) => a + g.miss.length, 0); return miss ? '<span class="bad">เลขงานขาด ' + miss + '</span>' : '<small>เลขงาน ' + L.map((g) => g.lo + '–' + g.hi).join(', ') + (L.some((g) => g.gone) ? ' เช็กแล้ว' : ' ครบ') + '</small>';
    }
    function doubt(G2) {
      const a = G2.filter((g) => g.miss.length), n = a.reduce((x, g) => x + g.miss.length, 0), z = others(), q = o.queue ? o.queue(box) : 0;
      return (a.length ? '<div class="sc-gh bad"><b>เลขงานขาด ' + n + ' งาน</b><span class="sc-code">' + a.map((g) => esc(R().spell(g.k, g.miss))).join('<br>') + '</span>' + (q ? '<span>อาจอยู่ในไฟล์ที่รอรับอีก ' + q + ' ไฟล์ รับให้หมดก่อนค่อยทวง</span>' : o.copy ? '<button type="button" class="btn sm" data-gap>คัดลอกไปทวง</button>' : '') + '</div>' : '') +
        (z.length || (sheets.length > 1 && !box) ? '<div class="sc-gh' + (z.length ? ' bad' : '') + '">' + (z.length ? '<b>ยังมีอีกชีต</b><span>ทำทีละชีต เสร็จชีตนี้แล้วไปชีตถัดไปให้เอง</span>' : '<span>อ่านจากชีต</span>') +
          '<span class="chips">' + sheets.map((s, i) => '<button type="button" class="chip' + (s.t === mx ? ' on' : '') + '" data-sheet="' + i + '" aria-pressed="' + (s.t === mx) + '">' + esc(s.name) + ' <b>' + s.rows + '</b></button>').join('') + '</span></div>' : '');
    }
    function draw() {
      if (!r) { el.innerHTML = ''; return; }
      const G2 = gaps();
      const I = r.issues.slice().sort((a, b) => (b.on - a.on) || a.line - b.line), n = left().length, off = I.filter((u) => !u.on).length, cars = R().CARS.filter((c) => r.sum[c]);
      el.innerHTML = '<div class="pan"><h3>' + esc(name) + ' <span>' + r.rows + (box ? ' ใบ จาก ' + esc(box.who || '3PL') : ' แถว') + '</span></h3>' +
        '<div class="sc-sum">' + cars.map((c) => '<div' + (o.cars.includes(c) ? '' : ' class="dim"') + '><b>' + c + '</b><span><em>' + r.sum[c].l + '</em> ใบ <em>' + r.sum[c].q + '</em> ชิ้น</span>' + (r.sum[c].w ? '<span class="bad">ยังไม่ผ่าน ' + r.sum[c].w + ' ใบ</span>' : '') + runOf(c, G2) + (o.cars.includes(c) ? '' : '<small>ยังไม่เปิดใช้</small>') + '</div>').join('') + '</div>' + doubt(G2) + free() +
        r.warn.slice(0, 8).map((w) => '<p class="sc-warn">' + esc(w) + '</p>').join('') + (r.warn.length > 8 ? '<p class="muted pad">และอีก ' + (r.warn.length - 8) + ' เรื่อง</p>' : '') +
        (I.length ? '<div class="sc-gh ' + (n ? 'bad' : 'ok') + '"><b>' + (n ? 'ต้องแก้ ' + n + ' จุด' : off && off === I.length ? 'ขนส่งที่เปิดใช้ครบทุกใบ' : 'แก้ครบแล้ว') + '</b><span>' + (n ? 'ใบที่ยังไม่แก้จะไม่เข้าระบบ' : off ? 'ขนส่งอื่นติดอยู่ ' + off + ' จุด' : '') + '</span>' + (o.copy && left().length + off ? '<button type="button" class="btn sm" data-msg>คัดลอกส่งให้คนทำไฟล์แก้</button>' : '') + '</div><div>' + I.slice(0, 120).map(rowOf).join('') + '</div>' : '') +
        same() + '</div>';
    }

    /* ══ แก้ ══ */
    function again(focus) {
      const a = D.activeElement, d = (a && el.contains(a) && a.dataset) || {}, at = focus || (d.fx ? { k: d.fx, f: d.f } : d.off ? { b: d.off } : null), y = G.scrollY; read(); draw();
      if (at && at.next && at.f === 's' && r.issues.some((u) => u.key === at.k && u.no)) at.next = false;      // ยังไม่รับเลขนี้ อยู่ช่องเดิมให้แก้
      if (at) { const e = at.b ? Array.from(el.querySelectorAll('[data-off]')).find((x) => x.dataset.off === at.b) : at.next ? next(at.k, at.f) : pickEl(at.k, at.f); if (e) { e.focus({ preventScroll: !at.next }); if (e.select) e.select(); } }
      if (G.scrollTo && !(at && at.next)) G.scrollTo(0, y);
      o.change(r);
    }
    const pickEl = (k, f) => Array.from(el.querySelectorAll('[data-fx]')).find((e) => e.dataset.fx === k && e.dataset.f === f) || null;
    /** ช่องว่างถัดไปที่ยังต้องใส่ */
    function next(k, f) { const a = Array.from(el.querySelectorAll('[data-fx]')), i = a.findIndex((e) => e.dataset.fx === k && e.dataset.f === f); return a.slice(i + 1).concat(a.slice(0, i + 1)).find((e) => !e.value) || null; }
    function put(e) {
      const k = e.dataset.fx, f = e.dataset.f, F = fix[k] = fix[k] || {}; let v = String(e.value).trim();
      if (f === 's') { v = code(v); if ((F.s || '') !== v) F.y = ''; } if ((F[f] || '') === v) return false; F[f] = v; return true;
    }
    const size = (s, n, v) => { v = String(v || '').replace(/\s+/g, ' ').trim(); if (v) own[s] = (n + ' ' + v).slice(0, 160); else delete own[s]; draw(); o.change(r); };
    el.addEventListener('change', (ev) => {
      const e = ev.target, d = e.dataset; if (!r) return;
      if (d.fx && mx) { if (put(e)) setTimeout(() => { if (r) again(); }, 0); } else if ('szx' in d) size(d.s, d.n, e.value);
    });
    el.addEventListener('keydown', (ev) => { const e = ev.target; if (ev.key !== 'Enter' || !e.dataset.fx || !mx) return; ev.preventDefault(); put(e); again({ k: e.dataset.fx, f: e.dataset.f, next: true }); });
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest && ev.target.closest('button'); if (!b || !r) return; const d = b.dataset;
      if (d.fs) { Object.assign(fix[d.k] = fix[d.k] || {}, { s: d.fs, y: d.fs }); again({ k: d.k, f: 's', next: true }); }
      else if (d.sp) { const F = fix[d.sp] = fix[d.sp] || {}, on = !F.sp; Object.assign(F, { sp: on, s: '', y: '' }); if (on) { const u = r.issues.find((x) => x.key === d.sp); delete back[R().bareCode(u.name)]; } again({ k: d.sp, f: 's', next: on }); }
      else if (d.back) { back[d.back] = 1; r.issues.forEach((u) => { if (u.sp && u.s === d.back) fix[u.key].sp = false; }); again(); const e = Array.from(el.querySelectorAll('[data-fx][data-f=s]')).find((x) => !x.value); if (e) e.focus(); }
      else if (d.off) { const F = fix[d.off] = fix[d.off] || {}; F.off = !F.off; again(); }
      else if (d.sz) size(d.s, d.n, own[d.s] === d.n + ' ' + d.sz ? '' : d.sz);
      else if ('msg' in d) o.copy(message());
      else if ('gap' in d) o.copy(G.ScanFile.claim(gaps()));
      else if (d.sheet) { mx = sheets[+d.sheet].t; fix = {}; back = {}; again(); }
    });

    function message() {
      const l = r.issues.filter((u) => !u.ok), jobs = lack();
      return ['ไฟล์ ' + name + (l.length ? ' มี ' + l.length + ' จุดที่ข้อมูลไม่ครบ ยังยิงตรวจไม่ได้' : '')].concat(
        l.map((u, i) => (i + 1) + ') แถว ' + u.line + ' ' + [u.so, u.t && u.t !== u.so ? 'ใบ ' + u.t : ''].filter(Boolean).join(' ') + '\n    ' + (u.name || '(ไม่มีชื่อ)') + '\n    ' + u.why + (u.raw ? ' (ในไฟล์: ' + u.raw + ')' : '')), jobs,
        l.length ? ['ช่วยส่งรหัสสินค้าและจำนวนที่ถูกกลับมา หรือแก้ในไฟล์แล้วส่งใหม่', 'ของพิเศษที่ไม่มีรหัสจริง ๆ บอกว่าไม่มีรหัสได้เลย อย่าใส่เลขแทน'] : []).join('\n');
    }
    return { take, show, clear, draw, r: () => r, names, left, wait, doubts, rest, heads, next: next1, message, name: () => name + (sheets.length > 1 && now() ? ' ชีต ' + now().name : ''), box: () => box };
  }

  /** ข้อความทวงเลขงานที่หาย */
  const claim = (list) => list.filter((g) => g.miss.length).map((g) => 'เลขงาน ' + R().spell(g.k, g.miss) + ' รวม ' + g.miss.length + ' งาน').join('\n') + '\nคลังยังไม่ได้รับ ช่วยเช็กว่ามีออเดอร์ตกไหม ถ้ามีส่งไฟล์เพิ่มมาได้เลย';

  const HAND = 'wms:team:scan:hand';
  function hand(mx, name) {
    try {
      if (mx) { G.sessionStorage.setItem(HAND, JSON.stringify({ name, mx, hide: mx.hide || [] })); return true; }
      const f = JSON.parse(G.sessionStorage.getItem(HAND) || 'null'); G.sessionStorage.removeItem(HAND); if (!f || !Array.isArray(f.mx)) return null; f.mx.hide = f.hide; return f;
    } catch (e) { return mx ? false : null; }
  }

  G.ScanFile = { create, grids, near, better, claim, hand };
})(typeof window !== 'undefined' ? window : globalThis);
