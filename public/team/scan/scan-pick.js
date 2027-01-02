/**
 * @file scan-pick.js — กติกาใบหยิบของ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต) · หน้าจออยู่ใน ../pick/
 *
 * ใบหยิบ (mix): กล่องหนึ่งอยู่ใบหยิบใบเดียวทั้งกล่อง ยิงเลขใบหยิบแล้วถึงรู้ว่าต้องพิมพ์ใบปะหน้าใบไหน · เลือกงานและแบ่งใบอยู่ใน ../pick/pick-strat.js
 * ใบที่ออกก่อน team_v47_strat แยกสองชุด: big = ที่นอน / ของใหญ่ · small = ของชิ้นเล็ก ยังเปิด พิมพ์ และยิงได้เหมือนเดิม
 * หมวดสินค้า (cat) ดูจากชื่อ: คำแรกของชื่อก่อน แล้วค่อยหาทั้งชื่อ · ชื่อไม่บอก = อื่น ๆ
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

  /* ══ หมวดสินค้า ══ ลำดับนี้คือลำดับบนใบหยิบด้วย · รหัสหมวด (ตัวแรก) ถูกเก็บในกลยุทธ์ เปลี่ยนชื่อที่โชว์ได้ เปลี่ยนรหัสไม่ได้ */
  const CATS = [['mat', 'ที่นอน'], ['top', 'ท็อปเปอร์'], ['pet', 'ที่นอนสัตว์'], ['bed', 'เตียง'], ['desk', 'โต๊ะ'], ['chair', 'เก้าอี้ โซฟา'], ['care', 'หมอนสุขภาพ'], ['seat', 'เบาะ หมอนรองหลัง'], ['pil', 'หมอนหนุน หมอนข้าง'], ['set', 'ชุดเครื่องนอน'], ['case', 'ปลอกหมอน'],
    ['duv', 'ผ้านวม ผ้าห่ม'], ['pro', 'ผ้ารองกันเปื้อน'], ['cov', 'ผ้าปู ผ้าหุ้ม'], ['mas', 'เครื่องนวด'], ['arm', 'แขนจับจอ ที่วางโน้ตบุ๊ก'], ['etc', 'อื่น ๆ']], SIZED = ['mat', 'top'], CN = new Map(CATS.map((c, i) => [c[0], { t: c[1], r: i }]));
  /** คำนำหน้าที่ไม่ใช่ตัวสินค้า */
  const LEAD = /^\s*(?:(?:แถม|reward|set\s*พร้อมหมอน|co-?promotion[^-]*)\s*-\s*)+/i, TOPPER = 'ท[๊็]?อป\\s*เปอร์';
  /** คำแรกของชื่อ (ชื่อเกือบทั้งหมดขึ้นต้นด้วยชนิดของ) */
  const HEAD = [['pet', /^(ที่นอน|เบาะ|เตียง)\s*(สัตว์|น้องหมา|น้องแมว|หมา|แมว|สุนัข)/], ['mas', /^(หมอน|เบาะ|รองเท้า(บู[ทต])?|เครื่อง|ปืน|แผ่น|ที่)?\s*นวด/], ['top', new RegExp('^' + TOPPER)], ['mat', /^ที่นอน/], ['case', /^ปลอกหมอน/], ['duv', /^(ปลอก|ไส้)?ผ้า(นวม|ห่ม)/], ['pro', /^(ผ้า|แผ่น)(รอง|กันเปื้อน)/], ['set', /^ชุด(เครื่องนอน|ผ้าปู)/],
    ['cov', /^(ผ้า(หุ้ม|ปู|คลุม)|ถุง|ปลอก)/], ['bed', /^((หัว|โครง|กรอบ|ฐาน|ขา)?เตียง|ฐานรองที่นอน)/], ['chair', /^(เก้าอี้|โซฟา)/], ['etc', /^(ล้อ|แผ่นกันรอย|แผง|อุปกรณ์|ชุดล้อ)/], ['arm', /^(แขนจับ|ขาตั้งจอ|(ที่|แท่น)วาง)/], ['desk', /^(โต๊ะ|ท[๊็]?อปโต๊ะ|ขาโต๊ะ)/], ['care', /^หมอน(เทคโนโลยี|.{0,24}สุขภาพ)/], ['seat', /^(เบาะ|หมอน(รอง|พิง))/], ['pil', /^หมอน/]];
  /** ไม่เจอจากคำแรก: หาทั้งชื่อ ไทยหรืออังกฤษ · ของที่มีคำว่า ที่นอน / หมอน / โต๊ะ ปนอยู่ต้องมาก่อนตัวมันเอง */
  const ANY = [['pet', /ที่นอนสัตว์|pet\s*bed|dog\s*bed/i], ['case', /ปลอกหมอน|(pillow|bolster)\s*case/i], ['pro', /ผ้ารอง|กันเปื้อน|protector/i], ['set', /ชุดเครื่องนอน|bedding\s*set/i], ['cov', /ผ้าหุ้ม|ผ้าปู|ผ้าคลุม|ถุง.{0,12}คลุม|bed\s*sheet|mattress\s*cover/i], ['duv', /ผ้านวม|ผ้าห่ม|duvet|comforter|blanket/i], ['chair', /massage\s*chair/i], ['mas', /นวด|massag/i],
    ['arm', /แขนจับ|ขาตั้งจอ|(ที่|แท่น)วาง(โน|แล็ป|จอ)|monitor\s*(arm|stand|mount|riser)|(laptop|notebook)\s*stand/i], ['etc', /caster|desk\s*(mat|pad|tray)/i], ['top', new RegExp(TOPPER + '|topper', 'i')], ['mat', /ที่นอน|mattress/i], ['bed', /เตียง|bed\s*frame|adjustable\s*bed|headboard/i], ['care', /หมอนสุขภาพ/], ['seat', /เบาะ|cushion|หมอน(รอง|พิง)/i], ['pil', /หมอน|pillow|bolster/i], ['chair', /เก้าอี้|โซฟา|chair|sofa/i], ['desk', /โต๊ะ|desk|table/i]];
  const known = new Map();
  /** ชื่อสินค้า → {k: รหัสหมวด, t: ชื่อหมวด, r: ลำดับ, size: แยกไซซ์ไหม, z: ไซซ์เป็นฟุต | null} */
  function catOf(name) {
    const n = String(name || '').replace(LEAD, '').trim(); let c = known.get(n);
    if (!c) { const f = (l) => (l.find((x) => x[1].test(n)) || [''])[0], k = (n && (f(HEAD) || f(ANY))) || 'etc', size = SIZED.includes(k); c = { k, t: CN.get(k).t, r: CN.get(k).r, size, z: size ? W().pickSize(n) : null }; if (known.size > 6000) known.clear(); known.set(n, c); }
    return c;
  }
  const cat = (db, x) => { const s = C().plain(x), n = C().prod(db, s).n; return catOf(n === s ? '' : n); };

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
   * ใบที่เข้าเงื่อนไข → [{u, items}] · o = {day, today, all: ทั้งวัน (รวมที่ออกใบ / ตรวจแล้ว), cars: [], trucks: []}
   * cars / trucks ว่าง = ทั้งหมด · trucks มีผลกับใบที่มีชื่อรถเท่านั้น
   */
  function scope(db, o) {
    const cars = o.cars || [], vans = o.trucks || [];
    return db.L.filter((u) => (o.all ? !C().dead(u) && (u.day === o.day || (C().todo(u) && onDay(u, o.day, o.today)) || (u.st === 'done' && C().dayOf(u.at) === o.day && u.day < o.day)) : onDay(u, o.day, o.today)) &&
      (!cars.length || cars.includes(u.car)) && (!vans.length || !u.truck || vans.includes(u.truck)))
      .map((u) => ({ u, items: o.all ? u.items : open(u) })).filter((x) => x.items.length);
  }

  /** ยอดรวมของชุดหนึ่ง (k = mix ทุกอย่าง) → {rows: [{s, q, by: {ขนส่ง: ชิ้น}}], q, n: กี่ใบ, by: {ขนส่ง: ชิ้น}, labs: {ใบ: {รหัส: ชิ้น}}} */
  function tally(db, list, k) {
    const R = new Map(), labs = {}, by = {}; let q = 0;
    list.forEach((x) => x.items.forEach((i) => {
      if (k !== 'mix' && kind(db, i.s).k !== k) return;
      if (!R.has(i.s)) R.set(i.s, { s: i.s, q: 0, by: {} });
      const r = R.get(i.s), c = x.u.car; r.q += i.q; r.by[c] = (r.by[c] || 0) + i.q; by[c] = (by[c] || 0) + i.q; q += i.q;
      const l = labs[x.u.id] = labs[x.u.id] || {}; l[i.s] = (l[i.s] || 0) + i.q;
    }));
    return { rows: Array.from(R.values()), q, n: Object.keys(labs).length, by, labs };
  }

  /** ชื่อรถเรียงแบบคนอ่าน: คัน 2 มาก่อน คัน 10 */
  const vanSort = (a, b) => String(a).localeCompare(String(b), 'th', { numeric: true });
  const TITLE = { big: 'ที่นอน', small: 'ของชิ้นเล็ก', mix: 'ใบหยิบ' };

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
   * ของรหัส FRE เก็บอยู่ที่เดียวกัน เลยแยกเป็นโซน (ใบของชิ้นเล็กแบบเดิมอยู่บน · ใบ mix อยู่ท้าย ของหนักขึ้นรถเข็นก่อน) · ที่นอนซอยตามไซซ์ ใหญ่ไปเล็ก · จำนวนมากอยู่บน
   */
  function layout(db, rows, k) {
    const id = (r) => C().plain(r.s), name = (r) => { const n = C().prod(db, r.s).n; return n === id(r) ? '' : n; }, by = (a, b) => b.q - a.q || (name(a) + a.s).localeCompare(name(b) + b.s, 'th', { numeric: true });
    const cats = (L) => {
      const M = new Map(); L.forEach((r) => { const g = k === 'mix' ? catOf(name(r)) : groupOf(k, id(r), name(r)); if (!M.has(g.t)) M.set(g.t, { t: g.t, r: g.r, size: g.size, rows: [] }); M.get(g.t).rows.push(r); });
      return Array.from(M.values()).sort((a, b) => a.r - b.r).map((g) => {
        const Z = new Map(); g.rows.forEach((r) => { const z = g.size ? W().pickSize(name(r)) : ''; if (!Z.has(z)) Z.set(z, []); Z.get(z).push(r); });
        return { t: g.t, q: sumOf(g.rows), sizes: Array.from(Z.keys()).sort((a, b) => (a === null) - (b === null) || b - a).map((z) => ({ t: z === '' ? '' : z === null ? (Z.size > 1 ? 'ไม่ระบุไซซ์' : '') : z + ' ฟุต', q: sumOf(Z.get(z)), rows: Z.get(z).sort(by) })) };
      });
    };
    const S = C().SRC, from = Object.keys(S).map((k) => ['เบิกจาก ' + S[k], rows.filter((r) => C().src(r.s) === k), S[k]]), own = rows.filter((r) => !C().src(r.s)), fre = k !== 'big' ? own.filter((r) => W().inFreZone({ sku: r.s })) : [], rest = own.filter((r) => !fre.includes(r)), two = k === 'mix' ? [['ของปกติ', rest], ['โซน FRE', fre]] : [['โซน FRE', fre], ['นอกโซน FRE', rest]];
    return from.concat(fre.length && rest.length ? two : [[own.length < rows.length ? 'ของปกติ' : '', own]]).filter((z) => z[1].length).map((z) => Object.assign({ zone: z[0], q: sumOf(z[1]), cats: cats(z[1]) }, z[2] ? { from: z[2] } : {}));
  }

  /** ของรหัสนี้ใช้ในออเดอร์ไหนบ้าง · labs = {ใบ: {รหัส: ชิ้น}} → [เลขออเดอร์] */
  const orders = (db, labs, s) => Array.from(new Set(Object.keys(labs || {}).filter((id) => labs[id][s]).map((id) => { const u = C().byId(db, id); return u ? ordOf(u) : C().say(id); }))).sort(vanSort);

  /** ของที่หยิบมาแล้วไม่ใช้ รวมตามสินค้า → [{s, q, why: [{id, st, q}], labs}] */
  function spares(db) {
    const R = new Map();
    db.L.forEach((u) => spare(u).forEach((x) => { if (!R.has(x.s)) R.set(x.s, { s: x.s, q: 0, why: [], labs: {} }); const r = R.get(x.s); r.q += x.q; r.why.push({ id: u.id, st: C().dead(u) ? u.st : 'chg', q: x.q }); r.labs[u.id] = { [x.s]: x.q }; }));
    return Array.from(R.values()).sort((a, b) => b.q - a.q || (a.s < b.s ? -1 : 1));
  }

  G.ScanPick = { CATS, SIZED, catOf, cat, kindOf, kind, groupOf, open, spare, spares, days, scope, tally, num, title, seek, rowsOf, sumOf, layout, orders, ordOf, vanSort };
})(typeof window !== 'undefined' ? window : globalThis);
