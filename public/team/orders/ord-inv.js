/**
 * @file ord-inv.js — ไฟล์ Excel ส่ง Inventory ไปตัดสต๊อก (หน้าออเดอร์ · ปุ่ม ส่ง Inventory · ลิงก์ #inv) น้องทำเองได้หลังจบงาน
 *
 * ฐานเป็นคนเลือกของ (ord_inv ใน supabase/team.sql): ออเดอร์ที่แพ็กครบทุกกล่องแล้วเข้าไฟล์ครั้งเดียว กดกี่รอบของก็ไม่ซ้ำ · JST ไม่อยู่ในไฟล์ · ไม่มีข้อมูลลูกค้า
 *   ชีต ตัดสต๊อก = วันที่ ขนส่ง ออเดอร์ SKU ชื่อสินค้า จำนวน เบิกจาก (1 แถว = 1 ออเดอร์ 1 สินค้า · เบิกจาก = QA / Return แปลว่าไม่ต้องตัดสต๊อกปกติ) · ชีต แก้ไฟล์ก่อนหน้า มีเมื่อของที่เคยแจ้งแล้วเปลี่ยน
 * OrdInv.sum(แถว) → {n: ออเดอร์, q: ชิ้น, bare: แถวที่ไม่มีรหัส, from: [['QA' | 'Return', ชิ้น]], cars: [{c, n, q}]} · sheets(ไฟล์) → [{name, rows, wide}] · name(ไฟล์) → ชื่อไฟล์
 * OrdInv.create(A, {left(): ออเดอร์วันนี้ที่ยังไม่แพ็ก, done(): แพ็กแล้วกี่ออเดอร์, paint}) → {open, act, strip()}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, CARS = () => G.OrdCore.CARS, HEAD = ['วันที่', 'ขนส่ง', 'ออเดอร์', 'SKU', 'ชื่อสินค้า', 'จำนวน', 'เบิกจาก'], num = (n) => Number(n).toLocaleString('en-US');
  const rank = (c) => { const i = CARS().indexOf(c); return i < 0 ? 9 : i; }, cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0), many = (l) => new Set(l.map((r) => r.c + '|' + r.o)).size, pcs = (l) => l.reduce((n, r) => n + r.q, 0);
  function sum(l) { return { n: many(l), q: pcs(l), bare: l.filter((r) => C.bare(r.s)).length, from: Object.keys(C.SRC).map((k) => [C.SRC[k], pcs(l.filter((r) => r.a === C.SRC[k]))]).filter((x) => x[1]), cars: Array.from(new Set(l.map((r) => r.c))).sort((a, b) => rank(a) - rank(b) || cmp(a, b)).map((c) => { const x = l.filter((r) => r.c === c); return { c, n: many(x), q: pcs(x) }; }) }; }
  const name = (f) => 'Outbound ตัดสต๊อก ' + f.day + (f.no > 1 ? ' ครั้งที่ ' + f.no : '') + '.xlsx';
  /** วันที่เป็นวันที่จริงของ Excel · เลขออเดอร์กับ SKU เป็นข้อความ เลขศูนย์ข้างหน้าไม่หาย */
  const date = (d) => ({ t: 'n', v: Date.parse(d + 'T00:00:00Z') / 864e5 + 25569, z: 'dd/mm/yyyy' }), text = (v) => ({ t: 's', v: String(v) });
  function sheets(f) {
    const by = (l) => l.slice().sort((a, b) => cmp(a.d, b.d) || rank(a.c) - rank(b.c) || cmp(a.o, b.o) || cmp(a.s, b.s) || cmp(a.a || '', b.a || '')), row = (r) => [date(r.d), text(r.c), text(r.o), text(C.bare(r.s) ? '' : r.s), text(r.n || r.s)], out = [];
    if (f.list.length) out.push({ name: 'ตัดสต๊อก', rows: [HEAD].concat(by(f.list).map((r) => row(r).concat(r.q, text(r.a || '')))), wide: [12, 16, 20, 20, 60, 10, 10] });
    if (f.fix.length) out.push({ name: 'แก้ไฟล์ก่อนหน้า', rows: [HEAD.slice(0, 5).concat('เคยแจ้ง', 'ที่ถูก', 'ต่าง', 'เบิกจาก')].concat(by(f.fix).map((r) => row(r).concat(r.w, r.q, r.q - r.w, text(r.a || '')))), wide: [12, 16, 20, 20, 60, 10, 10, 10, 10] });
    return out;
  }
  async function save(f) {
    const X = await G.ScanFile.xlsx(), w = X.utils.book_new();
    sheets(f).forEach((s) => { const ws = X.utils.aoa_to_sheet(s.rows); ws['!cols'] = s.wide.map((n) => ({ wch: n })); ws['!autofilter'] = { ref: ws['!ref'] }; X.utils.book_append_sheet(w, ws, s.name); }); X.writeFile(w, name(f));
  }

  function create(A, o) {
    const esc = A.esc, btn = A.btn; let v = null, id = '', fresh = '', busy = false, ready = '', seen = '';
    const days = (l) => { const d = Array.from(new Set(l.map((r) => r.d))).sort(); return C.dm(d[0]) + (d.length > 1 ? ' – ' + C.dm(d[d.length - 1]) : ''); };
    const see = async () => { v = await A.api.inv({ op: 'see' }); return v; };
    function html() {
      const s = sum(v.list), old = v.list.filter((r) => r.d < v.day), left = o.left(), F = v.fix, n = v.n, more = [left && 'ยังไม่แพ็ก ' + left + ' ออเดอร์ แพ็กเสร็จแล้วค่อยทำอีกไฟล์ได้ ของไม่ซ้ำ', !left && n.part && 'แพ็กยังไม่ครบทุกกล่อง ' + n.part + ' ออเดอร์', n.chg && 'แพ็กแล้วแต่ของเปลี่ยน รอหัวหน้าเลือก ' + n.chg + ' ออเดอร์', n.next && 'แพ็กล่วงหน้า ' + n.next + ' ออเดอร์ จะเข้าไฟล์ในวันส่ง', n.test && 'หัวหน้าให้ผ่านเพราะทดลองระบบ ' + n.test + ' ออเดอร์'].filter(Boolean);
      return (fresh ? '<div class="strip ok" role="status"><span>โหลดแล้ว <b>' + esc(fresh) + '</b> อยู่ในโฟลเดอร์ดาวน์โหลด ส่งให้ Inventory ได้เลย</span></div>' : '') +
        (s.n ? '<table class="iv"><thead><tr><th>ขนส่ง</th><th class="n">ออเดอร์</th><th class="n">ชิ้น</th></tr></thead><tbody>' + s.cars.map((x) => '<tr><td>' + esc(x.c) + '</td><td class="n">' + num(x.n) + '</td><td class="n">' + num(x.q) + '</td></tr>').join('') + '<tr class="all"><td>รวม</td><td class="n">' + num(s.n) + '</td><td class="n">' + num(s.q) + '</td></tr></tbody></table>' : fresh ? '' : '<p>' + (v.files.length && v.files[0].day === v.day ? 'ส่งครบแล้ว ยังไม่มีออเดอร์ที่แพ็กเพิ่ม' : 'ยังไม่มีออเดอร์ที่แพ็กเสร็จ') + '</p>') +
        (s.bare ? '<p class="mu">มีของพิเศษที่ไม่มีรหัส ' + s.bare + ' แถว ช่อง SKU ว่างไว้</p>' : '') + (s.from.length ? '<p class="mu">มีของเบิกจาก ' + s.from.map((x) => x[0] + ' ' + x[1] + ' ชิ้น').join(' และ ') + ' ดูที่ช่อง เบิกจาก</p>' : '') +
        (old.length ? '<div class="strip wr"><span>รวมของวันก่อนที่ยังไม่เคยส่ง ' + many(old) + ' ออเดอร์ (' + days(old) + ')</span>' + (A.lead ? btn('invskip', 'แจ้งทางอื่นแล้ว ไม่ต้องรวม') : '') + '</div>' : '') +
        (F.length ? '<section class="ivf"><b>ของที่เคยแจ้งแล้วเปลี่ยน ' + F.length + ' รายการ</b> <span class="mu">อยู่ในชีต แก้ไฟล์ก่อนหน้า</span>' + F.slice(0, 8).map((r) => '<p><span class="c">' + esc(r.o) + '</span> ' + esc(r.n || r.s) + (r.a ? ' (เบิก ' + esc(r.a) + ')' : '') + ' <b>' + r.w + ' → ' + r.q + '</b></p>').join('') + (F.length > 8 ? '<p class="mu">และอีก ' + (F.length - 8) + ' รายการ</p>' : '') + '</section>' : '') +
        (more.length ? '<ul class="ivn"><li class="mu">ไม่อยู่ในไฟล์นี้</li>' + more.map((t) => '<li>' + t + '</li>').join('') + '</ul>' : '') + (s.n || F.length ? '<div class="row" style="margin-top:14px">' + btn('invgo', A.ic('down') + 'โหลดไฟล์ Excel' + (s.n ? ' ' + num(s.n) + ' ออเดอร์' : ''), '', 'big pri') + '</div>' : '') +
        (v.files.length ? '<h3 class="ivh">ไฟล์ที่ทำแล้ว</h3><div class="list ivl">' + v.files.slice(0, 8).map((f) => '<div><span class="sp">' + (f.day === v.day ? 'วันนี้' : C.dm(f.day)) + (f.no > 1 ? ' ครั้งที่ ' + f.no : '') + ' <small class="mu">' + C.hm(f.at) + ' ' + esc(f.by) + '</small></span><span>' + num(f.n) + ' ออเดอร์' + (f.f ? ' แก้ ' + f.f : '') + '</span>' + btn('invget', 'โหลดอีกครั้ง', ' data-k="' + esc(f.id) + '"') + '</div>').join('') + '</div>' : '');
    }
    const draw = () => A.dlg('ไฟล์ส่ง Inventory', html());
    async function open() { fresh = ''; id = C.uid(); A.dlg('ไฟล์ส่ง Inventory', '<p class="mu">กำลังรวมออเดอร์…</p>'); try { await A.y.flush(); await see(); if (!v.list.length && !v.fix.length) ready = ''; draw(); } catch (e) { A.shut(); A.toast(A.fail(e), null, true); } }
    /** ตัวเขียน Excel ต้องพร้อมก่อน ค่อยให้ฐานจดว่าส่งแล้ว · เน็ตหลุดกลางทาง กดซ้ำได้ไฟล์เดิม */
    async function go(f, b) { if (busy) return; busy = true; b.disabled = true; try { await G.ScanFile.xlsx(); await f(); } catch (e) { A.toast(A.fail(e), null, true); } finally { busy = false; if (b.isConnected) b.disabled = false; } }
    const act = {
      inv: open,
      invgo: (d, b) => go(async () => { const f = await A.api.inv({ op: 'make', id }); await save(f); fresh = name(f); id = C.uid(); ready = ''; await see(); draw(); o.paint(); }, b),
      invget: (d, b) => go(async () => { const f = await A.api.inv({ op: 'get', id: d.k }); await save(f); A.toast('โหลดแล้ว ' + name(f)); }, b),
      invskip: (d, b) => A.sure(b, () => go(async () => { v = await A.api.inv({ op: 'skip' }); draw(); A.toast('ไม่รวมของวันก่อนแล้ว'); }, b)),
    };
    /** งานวันนี้แพ็กครบแล้วแต่ยังไม่ได้ทำไฟล์ = เตือนให้ทำ (ถามฐานครั้งเดียวต่อยอดที่เปลี่ยน) */
    function strip() {
      const done = o.done(); if (!A.can.act || o.left() || !done) return ''; const sg = A.today() + '|' + done; if (seen !== sg) { seen = sg; ready = ''; see().then((x) => { ready = x.n.new || x.fix.length ? sg : ''; if (ready) o.paint(); }, () => {}); }
      return ready === sg ? '<div class="strip ok"><span>แพ็กครบแล้ว ส่งไฟล์ให้ Inventory ได้เลย</span>' + btn('inv', 'ทำไฟล์', '', 'sm pri') + '</div>' : '';
    }
    return { open, act, strip };
  }

  G.OrdInv = { create, sum, sheets, name, HEAD };
})(typeof window !== 'undefined' ? window : globalThis);
