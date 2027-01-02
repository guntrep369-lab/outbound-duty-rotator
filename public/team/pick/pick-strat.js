/**
 * @file pick-strat.js — กติกาเลือกงานและแบ่งใบหยิบ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * กลยุทธ์ = ตัวกรองที่หัวหน้าตั้งไว้: หมวดสินค้า ไซซ์ รหัสที่เพิ่มหรือยกเว้นเอง ที่มาของ ขนส่ง จำนวนในกล่อง
 *   {id, n: ชื่อ, src: [QA | RT], cats: [รหัสหมวดใน ScanPick.CATS], z: [ไซซ์], add: [รหัส], cut: [รหัส], cars: [ขนส่ง], one: '' | '1' ชิ้นเดียว | '2' หลายชิ้น, mix: รับกล่องที่มีของกลุ่มอื่นปน, max: ใบละกี่กล่อง 0 = ไม่จำกัด}
 * กล่องหนึ่งอยู่กลยุทธ์เดียว = อันบนสุดที่เข้าเงื่อนไข กล่องที่ไม่เข้าอันไหนเลยไม่หาย ขึ้นเป็นแถวของตัวเอง
 * งาน (x) = {u: ใบปะหน้า, items: ของที่ยังต้องหยิบ} จาก ScanPick.scope · กล่องหนึ่งไม่ถูกผ่าไปสองใบหยิบ
 * ยังไม่เคยตั้ง (ฐานไม่มีให้) = ใช้ชุดเริ่มต้น START
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, P = G.ScanPick, NONE = 'ไม่เข้ากลยุทธ์ไหน', DEF = 12, TOP = 100, MAXS = [4, 6, 8, 12, 20, 30, 0], SIZES = [3, 3.5, 4, 5, 6], WAYS = ['st', 'set', 'ord'];
  const blank = (o) => Object.assign({ id: '', n: '', src: [], cats: [], z: [], add: [], cut: [], cars: [], one: '', mix: true, max: DEF }, o);
  const START = [
    { n: 'เบิกของจาก Return', src: ['RT'] }, { n: 'เบิกของจาก QA', src: ['QA'] }, { n: 'ที่นอน 3 / 3.5 ฟุต', cats: ['mat'], z: [3, 3.5], max: 8 }, { n: 'ที่นอน 4 / 5 ฟุต', cats: ['mat'], z: [4, 5], max: 8 }, { n: 'ที่นอน 6 ฟุต', cats: ['mat'], z: [6], max: 8 },
    { n: 'เตียงนอน', cats: ['bed'], max: 4 }, { n: 'โต๊ะปรับระดับ', cats: ['desk'], max: 4 }, { n: 'เก้าอี้', cats: ['chair'], max: 6 }, { n: 'ท็อปเปอร์ ที่นอนสัตว์', cats: ['top', 'pet'], max: 8 }, { n: 'หมอนสุขภาพ เบาะรองนั่ง', cats: ['care', 'seat'], max: 20 }, { n: 'หมอนหนุน', cats: ['pil'], max: 20 },
    { n: 'ชุดเครื่องนอน ผ้านวม ผ้ารอง', cats: ['set', 'case', 'duv', 'pro', 'cov'] }, { n: 'แก็ดเจ็ต', cats: ['mas', 'arm'] }];
  const first = () => START.map((s, i) => blank(Object.assign({ id: 'start-' + (i + 1) }, JSON.parse(JSON.stringify(s)))));
  /** รายการจากฐาน → ใช้ได้แน่ (ช่องที่ขาดเติมค่าเริ่มต้น หมวดที่ไม่รู้จักตัดทิ้ง) · ไม่มี = ชุดเริ่มต้น */
  function read(l) {
    if (!Array.isArray(l)) return first(); const a = (v) => (Array.isArray(v) ? v : []), cats = P.CATS.map((c) => c[0]);
    return l.filter((s) => s && s.id && s.n).map((s) => blank({ id: String(s.id), n: String(s.n), src: a(s.src).filter((x) => C.SRC[x]), cats: a(s.cats).filter((x) => cats.includes(x)), z: a(s.z).map(Number).filter((x) => x > 0), add: a(s.add).map(String), cut: a(s.cut).map(String), cars: a(s.cars).map(String), one: s.one === '1' || s.one === '2' ? s.one : '', mix: s.mix !== false, max: +s.max >= 0 ? +s.max : DEF }));
  }

  /* ══ กล่องนี้เข้ากลยุทธ์ไหน ══ */
  const any = (s) => s.cats.length + s.add.length + s.src.length > 0;
  /** สินค้านี้อยู่ในกลยุทธ์ไหม · ที่นอนที่ชื่อไม่บอกไซซ์ ไม่เข้ากลยุทธ์ที่เลือกไซซ์ไว้ (ให้คนชี้เอง ดีกว่าไปผิดกอง) */
  function has(db, s, x) { const c = C.plain(x); if (s.cut.includes(c)) return false; if (s.add.includes(c)) return true; const g = P.cat(db, x); return s.cats.includes(g.k) && (!g.size || !s.z.length || s.z.includes(g.z)); }
  function fits(db, s, x) {
    const u = x.u; if (s.cars.length && !s.cars.includes(u.car)) return false; if (s.one && (C.need(u) === 1) !== (s.one === '1')) return false;
    if (s.src.length) return x.items.some((i) => s.src.includes(C.src(i.s))) && (!(s.cats.length || s.add.length) || x.items.some((i) => has(db, s, i.s)));
    const n = x.items.filter((i) => has(db, s, i.s)).length; return s.mix ? n > 0 : n === x.items.length;
  }
  const home = (db, L, x) => L.find((s) => fits(db, s, x)) || null;
  const group = (l, f) => { const m = new Map(); l.forEach((x) => { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  /** งานทั้งหมด → Map กลยุทธ์ (id) → [งาน] · ไม่เข้าอันไหน = '' */
  const sort = (db, L, l) => group(l, (x) => (home(db, L, x) || { id: '' }).id);

  /* ══ ของในกล่อง ══ */
  const qty = (l) => l.reduce((a, x) => a + P.sumOf(x.items), 0), setKey = (x) => x.items.map((i) => i.s + '*' + i.q).sort().join('+');
  /** ของรวมของหลายกล่อง → [{s, q}] มากไปน้อย */
  const sum = (l) => { const m = new Map(); l.forEach((x) => x.items.forEach((i) => m.set(i.s, (m.get(i.s) || 0) + i.q))); return Array.from(m.keys()).map((s) => ({ s, q: m.get(s) })).sort((a, b) => b.q - a.q || (a.s < b.s ? -1 : 1)); };
  /** ชุดที่เหมือนกันทุกชิ้น → [{k, l: [งาน], it: [{s, q}] ของในกล่องเดียว}] */
  const sets = (l) => Array.from(group(l, setKey)).map((y) => ({ k: y[0], l: y[1], it: y[1][0].items }));
  /** ทุกกล่องที่มีสินค้านี้ → เหมือน sets แต่แถวละสินค้า it.q = ยอดรวม */
  function skus(l) { const m = new Map(); l.forEach((x) => Array.from(new Set(x.items.map((i) => i.s))).forEach((s) => { if (!m.has(s)) m.set(s, []); m.get(s).push(x); })); return Array.from(m.keys()).map((s) => ({ k: s, l: m.get(s), it: [{ s, q: m.get(s).reduce((a, x) => a + P.sumOf(x.items.filter((i) => i.s === s)), 0) }] })); }
  /** ออเดอร์ → [{k: เลขออเดอร์, l: [งาน], it: ของทั้งออเดอร์}] */
  const ords = (l) => Array.from(group(l, (x) => P.ordOf(x.u))).map((y) => ({ k: y[0], l: y[1], it: sum(y[1]) })).sort((a, b) => P.vanSort(a.k, b.k));

  /* ══ แบ่งเป็นใบหยิบ ══ */
  /**
   * งานที่ติ๊ก → [{kind: mix, x: {cars, trucks, day, g: ชื่อใบ, by}, labs}]
   * o = {by: st ตามกลยุทธ์ · set ตามชุดสินค้า · ord รวมใบเดียว เรียงตามออเดอร์, max: ใบละกี่กล่อง -1 = ตามที่ตั้ง 0 = ไม่จำกัด, split: one รวมขนส่งได้ · car แยกใบ · van แยกทีละคัน, cars: ลำดับขนส่ง, day}
   * ตามชุดสินค้า: ชุดที่ซ้ำตั้งแต่ 5 กล่องได้ใบของตัวเอง ที่เหลือรวมกัน
   */
  function plan(db, L, l, o) {
    const M = new Map(), out = [], at = (c) => { const i = (o.cars || []).indexOf(c); return i < 0 ? 99 : i; }, uniq = (a) => Array.from(new Set(a)), S = o.by === 'set' ? group(l, setKey) : null, lim = (n) => (o.max < 0 ? n : o.max);
    const pos = (x) => Math.min.apply(null, x.items.map((i) => { const g = P.cat(db, i.s); return (C.src(i.s) ? -5000 : 0) + g.r * 100 - (g.z || 0); }));
    l.forEach((x) => {
      let r = 0, t = 'หยิบตามออเดอร์', m = lim(0), k = '';
      if (o.by === 'st') { const s = home(db, L, x); r = s ? L.indexOf(s) : 999; t = s ? s.n : NONE; m = lim(s ? s.max : DEF); k = s ? s.id : ''; }
      if (S) { const n = S.get(setKey(x)).length, own = n >= 5 || S.size === 1; r = own ? -n : 1; t = own ? 'ชุดเดียวกันทั้งใบ' : 'รวมชุดที่มีน้อย'; m = lim(30); k = own ? setKey(x) : ''; }
      const c = o.split === 'one' ? '' : x.u.car, v = o.split === 'van' ? x.u.truck || '' : '', key = [k, c, v].join('\n'); if (!M.has(key)) M.set(key, { r, t, m, k, c, v, l: [] }); M.get(key).l.push(x);
    });
    Array.from(M.values()).sort((a, b) => a.r - b.r || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || at(a.c) - at(b.c) || P.vanSort(a.v, b.v)).forEach((g) => {
      const so = (x) => P.ordOf(x.u), key = new Map(g.l.map((x) => [x, [pos(x), setKey(x)]]));
      g.l.sort((a, b) => (o.by === 'ord' ? P.vanSort(so(a), so(b)) : key.get(a)[0] - key.get(b)[0] || (key.get(a)[1] < key.get(b)[1] ? -1 : key.get(a)[1] > key.get(b)[1] ? 1 : 0)) || at(a.u.car) - at(b.u.car) || P.vanSort(a.u.truck || '', b.u.truck || '') || P.vanSort(a.u.id, b.u.id));
      for (let i = 0; i < g.l.length; i += g.m || g.l.length) { const y = g.l.slice(i, i + (g.m || g.l.length)), labs = {}; y.forEach((x) => { const q = labs[x.u.id] = {}; x.items.forEach((n) => { q[n.s] = (q[n.s] || 0) + n.q; }); });
        out.push({ kind: 'mix', x: { cars: uniq(y.map((x) => x.u.car)).sort((a, b) => at(a) - at(b)), trucks: uniq(y.map((x) => x.u.truck).filter(Boolean)).sort(P.vanSort), day: o.day, g: g.t, by: o.by }, labs }); }
    });
    return out;
  }
  /** ใบหยิบที่ทุกกล่องใส่ของเหมือนกันหมด → {n: กี่กล่อง, it: ของในกล่องเดียว} | null */
  function same(p) { const l = Object.keys(p.labs || {}), key = (id) => Object.keys(p.labs[id]).sort().map((s) => s + '*' + p.labs[id][s]).join('+'); return p.kind === 'mix' && l.length > 1 && l.every((id) => key(id) === key(l[0])) ? { n: l.length, it: Object.keys(p.labs[l[0]]).sort().map((s) => ({ s, q: p.labs[l[0]][s] })) } : null; }
  /** ใบที่หยิบตามออเดอร์ → [{so, car, truck, n: กี่กล่อง, rows: [{s, q, by}]}] · ใบแบบอื่น = null */
  function byOrd(db, p) {
    if (p.kind !== 'mix' || !p.x || p.x.by !== 'ord') return null; const m = new Map();
    Object.keys(p.labs || {}).forEach((id) => { const u = C.byId(db, id), so = u ? P.ordOf(u) : id; if (!m.has(so)) m.set(so, { so, car: u ? u.car : '', truck: (u && u.truck) || '', n: 0, labs: {} }); const o = m.get(so); o.n++; o.labs[id] = p.labs[id]; });
    return Array.from(m.values()).sort((a, b) => P.vanSort(a.so, b.so)).map((o) => { const rows = []; P.layout(db, P.rowsOf(db, { x: { cars: [] }, labs: o.labs }), 'mix').forEach((z) => z.cats.forEach((c) => c.sizes.forEach((s) => s.rows.forEach((r) => rows.push(r))))); return { so: o.so, car: o.car, truck: o.truck, n: o.n, rows }; });
  }

  /* ══ ตั้งกลยุทธ์ ══ */
  /** ของที่ยังไม่มีกลยุทธ์ไหนรับ จากงานที่ไม่เข้ากลยุทธ์ → [รหัส] · ว่างทั้งที่มีงาน = ของมีกลยุทธ์แล้ว แต่ติดเงื่อนไขขนส่ง / จำนวนในกล่อง */
  const loose = (db, L, l) => sum(l).map((i) => C.plain(i.s)).filter((s, i, a) => a.indexOf(s) === i && !L.some((y) => has(db, y, s)));
  /** ถ้าบันทึกกลยุทธ์นี้ไว้ลำดับ at ตอนนี้จะได้งานอะไร → {l: [งาน], lost: [[ชื่ออันที่อยู่บนกว่า, กี่กล่อง]], took: [[ชื่ออันที่เสียงานให้, กี่กล่อง]]} */
  function now(db, L, s, at, l) {
    const up = L.slice(0, at).filter((x) => x.id !== s.id), all = any(s) ? l.filter((x) => fits(db, s, x)) : [], who = (x) => up.find((y) => fits(db, y, x)), mine = all.filter((x) => !who(x)), cnt = (a, f) => Array.from(group(a, f)).map((y) => [y[0], y[1].length]);
    return { l: mine, lost: cnt(all.filter(who), (x) => who(x).n), took: cnt(mine.filter((x) => { const h = home(db, L, x); return h && h.id !== s.id; }), (x) => home(db, L, x).n) };
  }
  /** สินค้าที่อยู่ในกลยุทธ์ → [รหัส] */
  const goods = (db, s) => Object.keys(db.P).filter((c) => db.P[c].t !== 'off' && !C.bare(c) && has(db, s, c)).sort((a, b) => String(db.P[a].n).localeCompare(String(db.P[b].n), 'th', { numeric: true }));
  /** ไซซ์ที่มีให้เลือก = ที่ขายทั่วไป + ที่มีในรายชื่อสินค้า */
  const sizes = (db) => Array.from(new Set(SIZES.concat(Object.keys(db.P).map((c) => P.cat(db, c).z).filter(Boolean)))).sort((a, b) => a - b);
  /** กติกาเป็นคำพูดบรรทัดเดียว */
  const say = (s) => [s.src.length ? 'ของที่ต้องเบิกจาก ' + s.src.map((x) => C.SRC[x]).join(' / ') : '', s.cats.length ? s.cats.map((k) => P.CATS.find((c) => c[0] === k)[1]).join(', ') + (s.z.length ? ' ' + s.z.slice().sort((a, b) => a - b).join(' / ') + ' ฟุต' : '') : '', s.add.length ? 'เพิ่มเอง ' + s.add.length + ' รหัส' : '', s.cut.length ? 'ยกเว้น ' + s.cut.length + ' รหัส' : '', s.cars.join(', '), s.one === '1' ? 'กล่องละชิ้นเดียว' : s.one === '2' ? 'กล่องละหลายชิ้น' : '', s.mix ? '' : 'ไม่รับกล่องที่มีของอื่นปน', s.max ? 'ใบละไม่เกิน ' + s.max + ' กล่อง' : ''].filter(Boolean).join(' · ');
  /** ตรวจก่อนบันทึก → ข้อความที่ต้องแก้ | '' */
  const check = (s) => (!s.n.trim() ? 'ใส่ชื่อกลยุทธ์ก่อน' : !any(s) ? 'เลือกหมวดสินค้า หรือเพิ่มรหัสก่อน' : s.add.length > 500 || s.cut.length > 500 ? 'เพิ่มหรือยกเว้นได้ไม่เกิน 500 รหัส ใช้หมวดสินค้าแทน' : '');

  G.PickStrat = { NONE, DEF, TOP, MAXS, WAYS, blank, first, read, any, has, fits, home, sort, qty, setKey, sum, sets, skus, ords, plan, same, byOrd, loose, now, goods, sizes, say, check };
})(typeof window !== 'undefined' ? window : globalThis);
