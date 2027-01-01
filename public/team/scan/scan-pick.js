/**
 * @file scan-pick.js — กติกาใบหยิบของ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต) · หน้าจออยู่ใน ../pick/
 *
 * แยกสองชุดเสมอ: big = ที่นอน / ของใหญ่ · small = ของชิ้นเล็ก — แต่ละชุดเลือกขนส่งเอง แล้วแบ่งเป็นใบย่อย (plan): ตามไซซ์ / กล่องละชิ้นกับหลายชิ้น · รวมหรือแยกขนส่ง · ใบละไม่เกินเท่าไร
 * ใบปะหน้าหนึ่งใบไม่ถูกแบ่งไปสองใบหยิบของชุดเดียวกัน ยิงเลขใบหยิบแล้วถึงรู้ว่าต้องพิมพ์ใบปะหน้าใบไหน
 * เลขใบหยิบ (num) = PK + วันเดือน + ลำดับของวัน เช่น PK0401-02 คิดจากวันกับลำดับที่ฐานให้มา ไม่ได้เก็บแยก
 * หมวดและลำดับบนใบใช้กฎเดียวกับหน้า "สรุปหยิบของ" เดิม (../../wms-pick.js · แก้ที่นั่นที่เดียว)
 *
 * ออกใบแล้วจำไว้ที่ใบปะหน้า (u.pk = {รหัส: ชิ้น}) → ไฟล์มาเพิ่ม ของเปลี่ยน หรือยกเลิก ก็รู้เองว่าต้องหยิบเพิ่มหรือคืนอะไร
 *   ต้องหยิบ = ในใบ − (ออกใบแล้ว หรือยิงลงกล่องแล้ว แล้วแต่อันไหนมากกว่า) · ใบที่ตรวจจบแล้วไม่ต้องหยิบ
 *   ของเกิน  = ออกใบแล้ว − ในใบ (ใบที่ยกเลิก / เลื่อน = เกินทั้งหมด)
 *
 * ของที่ต้องเบิกจากทีม QA / กอง Return (รหัส#QA / รหัส#RT) อยู่ช่องแยกบนสุดของใบ กองละช่อง บอกเลขออเดอร์ ไม่รวมยอดกับของใหม่รหัสเดียวกัน
 */
(function (G) {
  'use strict';

  const C = () => G.ScanCore, W = () => G.WmsPick;
  const BED = /^(แถม\s*-\s*)?(ที่นอน|ท[๊็]อปเปอร์)/, GIFT = /^แถม/, SOFA = /โซฟา|sofa/i;
  /** ของที่ชื่อมีคำว่า ที่นอน / โต๊ะ ปนอยู่ แต่ไม่ใช่ตัวมันเอง */
  const BITS = /เบาะ|cushion|ล้อ|caster|riser|ปลอก|ผ้าปู|ผ้าคลุม|ถุงคลุม|bed\s*sheet/i;
  const plain = (s) => String(s).replace(/^[^\u0E00-\u0E7FA-Za-z]+/, '');
  const small = (n) => BITS.test(n) || W().GIFT_CATS.some((c) => !c.last && c.re.test(n));

  /** สินค้านี้อยู่ใบไหน → {k: big | small, sure} · sure = false คือชื่อไม่บอก ใส่ใบที่นอนไว้ก่อนแล้วถามหัวหน้า */
  function kindOf(sku, name, set) {
    if (set === 'big' || set === 'small') return { k: set, sure: true };
    const n = String(name || '').trim();
    if (C().bare(sku) || W().inFreZone({ sku }) || GIFT.test(n)) return { k: 'small', sure: true };
    if (BED.test(n)) return { k: 'big', sure: true };
    if (small(n)) return { k: 'small', sure: true };
    if (SOFA.test(n) || W().PICK_CATS.some((c) => c.re.test(n))) return { k: 'big', sure: true };
    return { k: 'big', sure: false };
  }
  const kind = (db, x) => { const s = C().plain(x), p = C().prod(db, s); return kindOf(s, p.n === s ? '' : p.n, p.k); };

  /** หมวดบนใบ → {t: ชื่อหมวด, r: ลำดับ, size: ซอยตามไซซ์} */
  function groupOf(k, sku, name) {
    const gift = k === 'small', list = gift ? W().GIFT_CATS : W().PICK_CATS, c = W().categoryOf({ sku, name, type: gift ? 'gift' : 'bed' }, {});
    if (!gift && SOFA.test(name)) return { t: 'โซฟา', r: 50, size: false };
    if (!gift && !c.re && k === 'big') return { t: 'ที่นอน', r: 1, size: true };
    return { t: plain(c.label), r: W().rankOf(c, list), size: !!c.bySize };
  }

  /* ══ ใบไหนยังต้องหยิบอะไร ══ */
  /** ของที่ยังต้องหยิบของใบนี้ → [{s, q}] */
  function open(u) {
    if (!C().todo(u)) return [];
    const pk = u.pk || {}, got = u.got || {};
    return u.items.map((i) => ({ s: i.s, q: i.q - Math.max(pk[i.s] || 0, got[i.s] || 0) })).filter((i) => i.q > 0);
  }
  /** หยิบมาแล้วแต่ใบไม่ใช้แล้ว → [{s, q}] */
  function spare(u) {
    if (!u.pk || u.st === 'done') return [];
    return Object.keys(u.pk).map((s) => { const i = C().dead(u) ? null : u.items.find((x) => x.s === s); return { s, q: u.pk[s] - (i ? i.q : 0) }; }).filter((x) => x.q > 0);
  }
  /** งานวันที่เลือก: วันนี้ = รวมที่ค้างจากวันก่อน */
  const onDay = (u, day, today) => (day === today ? u.day <= today : u.day === day);
  /** วันที่มีงานให้หยิบ เรียงตามวัน (มีวันนี้เสมอ) */
  const days = (db, today) => Array.from(new Set([today].concat(db.L.filter((u) => u.day > today && open(u).length).map((u) => u.day)))).sort();
  const ordOf = (u) => u.so || u.code;

  /**
   * ใบที่เข้าเงื่อนไข → [{u, items}] · o = {day, today, all: ทั้งวัน (รวมที่ออกใบ / ตรวจแล้ว), cars: [], trucks: [], skip: Set เลขออเดอร์}
   * cars / trucks ว่าง = ทั้งหมด · trucks มีผลกับใบที่มีชื่อรถเท่านั้น
   */
  function scope(db, o) {
    const cars = o.cars || [], vans = o.trucks || [], skip = o.skip;
    return db.L.filter((u) => (o.all ? !C().dead(u) && (u.day === o.day || (C().todo(u) && onDay(u, o.day, o.today)) || (u.st === 'done' && C().dayOf(u.at) === o.day && u.day < o.day)) : onDay(u, o.day, o.today)) &&
      (!cars.length || cars.includes(u.car)) && (!vans.length || !u.truck || vans.includes(u.truck)) && !(skip && skip.has(ordOf(u))))
      .map((u) => ({ u, items: o.all ? u.items : open(u) })).filter((x) => x.items.length);
  }

  /** ยอดรวมของชุดหนึ่ง → {rows: [{s, q, by: {ขนส่ง: ชิ้น}}], q, n: กี่ใบ, by: {ขนส่ง: ชิ้น}, labs: {ใบ: {รหัส: ชิ้น}}} */
  function tally(db, list, k) {
    const R = new Map(), labs = {}, by = {}; let q = 0;
    list.forEach((x) => x.items.forEach((i) => {
      if (kind(db, i.s).k !== k) return;
      if (!R.has(i.s)) R.set(i.s, { s: i.s, q: 0, by: {} });
      const r = R.get(i.s), c = x.u.car; r.q += i.q; r.by[c] = (r.by[c] || 0) + i.q; by[c] = (by[c] || 0) + i.q; q += i.q;
      const l = labs[x.u.id] = labs[x.u.id] || {}; l[i.s] = (l[i.s] || 0) + i.q;
    }));
    return { rows: Array.from(R.values()), q, n: Object.keys(labs).length, by, labs };
  }

  /** ชื่อรถเรียงแบบคนอ่าน: คัน 2 มาก่อน คัน 10 */
  const vanSort = (a, b) => String(a).localeCompare(String(b), 'th', { numeric: true });
  const TITLE = { big: 'ที่นอน', small: 'ของชิ้นเล็ก' }, NOSIZE = 'ไม่ระบุไซซ์', BULK = 'โต๊ะ เก้าอี้ ของใหญ่';
  /** ไซซ์ของสินค้าชุดที่นอน → 6 | 5 | 3.5 … · ไม่มีไซซ์ในชื่อ = NOSIZE · ไม่ใช่ที่นอน = BULK */
  function sizeOf(db, s) { const id = C().plain(s), n = C().prod(db, id).n, name = n === id ? '' : n; if (!groupOf('big', id, name).size) return BULK; const z = W().pickSize(name); return z === null ? NOSIZE : z; }
  /** ใบปะหน้าใบนี้อยู่ใบหยิบกลุ่มไหน → {t: ชื่อใบหยิบ, r: ลำดับ} */
  function bunch(db, u, items, k, part) {
    if (!part) return { t: TITLE[k], r: 0 };
    if (k === 'small') return C().need(u) === 1 ? { t: TITLE.small + ' กล่องละชิ้น', r: 1 } : { t: TITLE.small + ' หลายชิ้นต่อกล่อง', r: 2 };
    const z = Array.from(new Set(items.map((i) => sizeOf(db, i.s))));
    return z.length > 1 ? { t: TITLE.big + ' หลายไซซ์ในใบเดียว', r: 90 } : typeof z[0] === 'number' ? { t: TITLE.big + ' ' + z[0] + ' ฟุต', r: 50 - z[0] } : z[0] === NOSIZE ? { t: TITLE.big + ' ' + NOSIZE, r: 60 } : { t: BULK, r: 70 };
  }
  /**
   * แบ่งเป็นใบหยิบ → [{kind, x: {cars, trucks, day, g: ชื่อใบ}, labs}]
   * o = {part: แยกไซซ์ (ที่นอน) / แยกกล่องละชิ้นกับหลายชิ้น (ของเล็ก), by: one รวมทุกขนส่ง · car แยกขนส่ง · van แยกขนส่งและแยกทีละคัน,
   *      max: ใบละไม่เกินกี่ชิ้น (ที่นอน) / กี่กล่อง (ของเล็ก) 0 = ไม่จำกัด, cars: ลำดับขนส่ง (รถมาก่อนอยู่ก่อน), day}
   * ในกลุ่มเรียงตามสินค้าก่อน รุ่นเดียวกันจึงอยู่ใบเดียวกัน เดินหยิบทีเดียว · ใบปะหน้าที่ของเกิน max ตัวเดียวได้ใบของตัวเอง ไม่ผ่าครึ่ง
   */
  function plan(db, list, k, o) {
    const cars = o.cars || [], M = new Map(), out = [], at = (c) => { const i = cars.indexOf(c); return i < 0 ? 99 : i; }, uniq = (a) => Array.from(new Set(a));
    list.forEach((x) => {
      const items = x.items.filter((i) => kind(db, i.s).k === k); if (!items.length) return;
      const g = bunch(db, x.u, items, k, o.part), c = o.by === 'one' ? '' : x.u.car, v = o.by === 'van' ? x.u.truck || '' : '', key = [g.t, c, v].join('\n'); if (!M.has(key)) M.set(key, { g, c, v, l: [] }); M.get(key).l.push({ u: x.u, items, w: k === 'small' ? 1 : sumOf(items) });
    });
    const sheet = (l, g) => out.push({ kind: k, x: { cars: uniq(l.map((x) => x.u.car)).sort((a, b) => at(a) - at(b)), trucks: uniq(l.map((x) => x.u.truck).filter(Boolean)).sort(vanSort), day: o.day, g: g.t }, labs: tally(db, l, k).labs });
    Array.from(M.values()).sort((a, b) => a.g.r - b.g.r || at(a.c) - at(b.c) || vanSort(a.v, b.v)).forEach((b) => {
      const seat = {}; let n = 0; layout(db, tally(db, b.l, k).rows, k).forEach((z) => z.cats.forEach((c) => c.sizes.forEach((s) => s.rows.forEach((r) => { seat[r.s] = n++; }))));
      const pos = (x) => Math.min.apply(null, x.items.map((i) => seat[i.s])); b.l.sort((p, q) => pos(p) - pos(q) || at(p.u.car) - at(q.u.car) || vanSort(p.u.truck || '', q.u.truck || '') || vanSort(p.u.id, q.u.id));
      let l = [], w = 0; b.l.forEach((x) => { if (o.max && l.length && w + x.w > o.max) { sheet(l, b.g); l = []; w = 0; } l.push(x); w += x.w; }); if (l.length) sheet(l, b.g);
    });
    return out;
  }

  /* ══ เลขใบหยิบ (บาร์โค้ดมุมใบ) ══ */
  const num = (p) => (p && p.no ? 'PK' + p.day.slice(8, 10) + p.day.slice(5, 7) + '-' + String(p.no).padStart(2, '0') : ''), title = (p) => (p.x && p.x.g) || TITLE[p.kind] || 'คืนของ';
  /** ยิงเลขใบหยิบ → ใบหยิบ · null = เลขถูกแบบแต่ไม่มีในระบบ · undefined = ไม่ใช่เลขใบหยิบ */
  function seek(picks, code) { const m = C().SHEET.exec(C().up(code)); return m ? (picks || []).find((p) => p.no === +m[3] && p.day.slice(8, 10) === m[1] && p.day.slice(5, 7) === m[2]) || null : undefined; }

  /** ใบหยิบที่ออกไปแล้ว → แถวบนใบ (ของตอนออกใบ ไม่ใช่ตอนนี้) */
  function rowsOf(db, p) {
    const R = new Map(), one = (p.x.cars || []).length === 1 ? p.x.cars[0] : '';
    Object.keys(p.labs || {}).forEach((id) => { const u = C().byId(db, id), c = one || (u ? u.car : '–'); Object.keys(p.labs[id]).forEach((s) => { if (!R.has(s)) R.set(s, { s, q: 0, by: {} }); const r = R.get(s), n = p.labs[id][s]; r.q += n; r.by[c] = (r.by[c] || 0) + n; }); });
    return Array.from(R.values());
  }
  const sumOf = (rows) => rows.reduce((a, r) => a + r.q, 0);

  /**
   * จัดแถวลงหมวดตามลำดับเดินหยิบ → [{zone: '' | ชื่อโซน, q, cats: [{t, q, sizes: [{t: '' | ไซซ์, q, rows}]}]}]
   * ของชิ้นเล็กแบ่งโซน FRE ก่อน (เก็บอยู่ที่เดียวกัน) · ที่นอนซอยตามไซซ์ ใหญ่ไปเล็ก · จำนวนมากอยู่บน
   */
  function layout(db, rows, k) {
    const id = (r) => C().plain(r.s), name = (r) => { const n = C().prod(db, r.s).n; return n === id(r) ? '' : n; }, by = (a, b) => b.q - a.q || (name(a) + a.s).localeCompare(name(b) + b.s, 'th', { numeric: true });
    const cats = (L) => {
      const M = new Map(); L.forEach((r) => { const g = groupOf(k, id(r), name(r)); if (!M.has(g.t)) M.set(g.t, { t: g.t, r: g.r, size: g.size, rows: [] }); M.get(g.t).rows.push(r); });
      return Array.from(M.values()).sort((a, b) => a.r - b.r).map((g) => {
        const Z = new Map(); g.rows.forEach((r) => { const z = g.size ? W().pickSize(name(r)) : ''; if (!Z.has(z)) Z.set(z, []); Z.get(z).push(r); });
        return { t: g.t, q: sumOf(g.rows), sizes: Array.from(Z.keys()).sort((a, b) => (a === null) - (b === null) || b - a).map((z) => ({ t: z === '' ? '' : z === null ? (Z.size > 1 ? 'ไม่ระบุไซซ์' : '') : z + ' ฟุต', q: sumOf(Z.get(z)), rows: Z.get(z).sort(by) })) };
      });
    };
    const S = C().SRC, from = Object.keys(S).map((k) => ['เบิกจาก ' + S[k], rows.filter((r) => C().src(r.s) === k), S[k]]), own = rows.filter((r) => !C().src(r.s)), fre = k === 'small' ? own.filter((r) => W().inFreZone({ sku: r.s })) : [], rest = own.filter((r) => !fre.includes(r));
    return from.concat(fre.length && rest.length ? [['โซน FRE', fre], ['นอกโซน FRE', rest]] : [[own.length < rows.length ? 'ของปกติ' : '', own]]).filter((z) => z[1].length).map((z) => Object.assign({ zone: z[0], q: sumOf(z[1]), cats: cats(z[1]) }, z[2] ? { from: z[2] } : {}));
  }

  /** ของรหัสนี้ใช้ในออเดอร์ไหนบ้าง · labs = {ใบ: {รหัส: ชิ้น}} → [เลขออเดอร์] */
  const orders = (db, labs, s) => Array.from(new Set(Object.keys(labs || {}).filter((id) => labs[id][s]).map((id) => { const u = C().byId(db, id); return u ? ordOf(u) : C().say(id); }))).sort(vanSort);

  /** ของที่หยิบมาแล้วไม่ใช้ รวมตามสินค้า → [{s, q, why: [{id, st, q}], labs}] */
  function spares(db) {
    const R = new Map();
    db.L.forEach((u) => spare(u).forEach((x) => { if (!R.has(x.s)) R.set(x.s, { s: x.s, q: 0, why: [], labs: {} }); const r = R.get(x.s); r.q += x.q; r.why.push({ id: u.id, st: C().dead(u) ? u.st : 'chg', q: x.q }); r.labs[u.id] = { [x.s]: x.q }; }));
    return Array.from(R.values()).sort((a, b) => b.q - a.q || (a.s < b.s ? -1 : 1));
  }

  /** รหัสที่ชื่อไม่บอกว่าเป็นที่นอนหรือของชิ้นเล็ก */
  const unsure = (db, list) => Array.from(new Set([].concat.apply([], list.map((x) => x.items.map((i) => C().plain(i.s)))))).filter((s) => !kind(db, s).sure);

  G.ScanPick = { kindOf, kind, groupOf, open, spare, spares, days, scope, tally, sizeOf, plan, num, title, seek, rowsOf, sumOf, layout, orders, unsure, ordOf, vanSort };
})(typeof window !== 'undefined' ? window : globalThis);
