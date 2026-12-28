/**
 * @file bi-docs.js — หน้าตาใบของ Business Idea: ป้ายติดกล่อง 100×150 · ใบส่งมอบให้คนขับ A4
 *
 * BiDocs.label(ออเดอร์, p (BiRead.pack), กล่องที่, {day, qr}) · slip([{u, p}], {day}) → HTML
 * BiDocs.logo(สี) → โลโก้ Business Idea เป็นเส้น (วาดตามไฟล์ที่หัวหน้าให้มา) · ป้ายใช้สีดำล้วน เครื่องสติกเกอร์พิมพ์สีเขียวอ่อนออกมาเป็นจุดจาง ๆ
 * BiDocs.fit(กล่อง) → ย่อตัวหนังสือให้พอดีใบ เล็กสุด 8.5pt ยังไม่พอ = ยกรายการท้ายไปแผ่นต่อไปเอง ไม่มีรายการไหนถูกตัดหาย
 * ขนาดกระดาษกับเส้นใช้ของใบงานรถบริษัท (truck.css) ที่ต่างอยู่ใน bi.css
 *
 * ของที่ต้องเบิกจาก QA / Return (qa: true / 'RT') อยู่บนสุดในกรอบหนา หัวดำ เบิกจาก QA อย่าหยิบของใหม่ · รหัสเหมือนของใหม่ ป้ายต้องบอกเอง · ขึ้นแผ่นต่อไป หัวของช่องตามไปด้วย
 * ป้าย: กล่องที่เท่าไรกับขนาดกล่องที่บังคับตัวใหญ่สุด · ของแถมที่ไฟล์ไม่บอกขนาด = เว้นช่องให้เขียน · รายการเรียง รหัส ชื่อ จำนวน มีเส้นตาราง
 *   แผ่นต่อใช้เลขกล่องและ QR เดิม ไม่พิมพ์ที่อยู่กับยอดเงินซ้ำ · เก็บเงินปลายทางพิมพ์ยอดที่กล่อง 1 กล่องเดียว คนขับจะได้ไม่เก็บซ้ำ
 */
(function (G) {
  'use strict';

  const B = () => G.BiRead, T = () => G.TruckDocs;
  const esc = (v) => G.TruckDocs.esc(v), day = (d) => esc(G.TruckRead.say(d)), baht = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

  function logo(color) {
    const g = color ? '#8BC53F' : '#000', r = color ? '#F05A28' : '#000', k = color ? '#58595B' : '#000', S = (x) => 'M' + (x + 8.9) + ' 163v-1.5a3.5 3.6 0 0 0-7 0v.8c0 5.4 7 5.6 7 10.4v.8a3.5 3.6 0 0 1-7 0v-1.7', E = (x) => 'M' + (x + 10) + ' 157.9h-8.1v19.2h8.1M' + (x + 1.9) + ' 167.5h7';
    return '<svg class="lg" viewBox="0 0 214 238" role="img" aria-label="Business Idea"><path fill="' + r + '" d="M1 1h9a18 18 0 0 1 18 18v33h-9a18 18 0 0 1-18-18z"/><path fill="' + g + '" fill-rule="evenodd" d="M1 56h9a18 18 0 0 1 18 18v42.5A67 67 0 1 1 1 170zM67.8 137a33 33 0 1 0 .1 0z"/><path fill="#fff" d="M70 153h144v29H70z"/>' +
      '<path fill="none" stroke="' + k + '" stroke-width="3.8" d="M48.9 157.9h4a3.4 3.4 0 0 1 3.4 3.4v1.2a3.4 3.4 0 0 1-3.4 3.4h-4h4.4a3.4 3.4 0 0 1 3.4 3.4v4.4a3.4 3.4 0 0 1-3.4 3.4h-4.4zM63.9 156v17.5a3.6 3.6 0 0 0 7.2 0V156' + S(77) + 'M92.9 156v23' + E(115) + S(129) + S(143) + 'M165.9 156v23M173.9 157.9h3a3.9 3.9 0 0 1 3.9 3.9v11.4a3.9 3.9 0 0 1-3.9 3.9h-3z' + E(187) + '"/>' +
      '<path fill="' + k + '" fill-rule="evenodd" d="M99 156h5l3.1 12v-12h3.7v23h-4.6l-3.6-14v14H99zM204 156h5.3l3.9 23h-3.9l-.8-4.6h-4l-.8 4.6H200zM205 171h2.9l-1.4-9z"/></svg>';
  }

  /** แถวในตาราง: ของ QA ก่อน ต่อด้วยของ Return แล้วค่อยของปกติ */
  const head = (qa) => '<tr class="' + (qa ? 'qh' : 'nh') + '"><td colspan="3">' + (qa ? '<b>เบิกจาก ' + G.ScanRead.sayOf(qa) + '</b><span>อย่าหยิบของใหม่</span>' : 'ของปกติ') + '</td></tr>', row = (x) => '<tr' + (x.qa ? ' class="q1"' : '') + '><td><code>' + esc(x.s || '–') + '</code></td><td><p>' + esc(x.n) + '</p></td><td>' + (x.q || '?') + '</td></tr>';
  function rows(l) { const a = [true, 'RT'].map((k) => [k, l.filter((x) => x.qa === k)]).filter((g) => g[1].length), b = l.filter((x) => !x.qa); return a.map((g) => head(g[0]) + g[1].map(row).join('')).join('') + (a.length && b.length ? head(false) : '') + b.map(row).join(''); }

  function label(u, p, n, o) {
    const all = p.box[n - 1], z = p.z[n - 1], soft = B().soft(all), notes = u.notes.join(' / ');
    const side = z ? '<div class="sz"><small>ใส่กล่อง</small><b' + (z.length > 3 ? ' class="s"' : '') + '>' + esc(z) + '</b></div>' : soft ? '<div class="sz no"><small>ใส่กล่อง</small><b></b></div>' : '<div class="sz"><small>กล่องนี้คือ</small><b class="s">ที่นอน</b></div>';
    const cod = !u.cod ? '' : n === 1 ? '<div class="cod">เก็บเงินปลายทาง <b>' + baht(u.cod) + '</b> บาท</div>' : '<div class="cod no">เก็บเงินที่กล่อง 1</div>';
    return '<section class="tk-lb bi"><div class="hd">' + logo() + '<div><small>ส่ง' + day(o.day) + '</small><b' + (u.so.length > 12 ? ' class="s"' : '') + '>' + esc(u.so) + '</b><span>' + esc(u.con) + '</span></div><div class="qr">' + (o.qr ? o.qr(p.no && p.no[n - 1] > 1 ? B().qr(u.so, p.no[n - 1], 2) : B().qr(u.so, n, p.n)) : '') + '</div></div>' +
      '<div class="bx"><div class="no"><small>กล่องที่</small><b>' + n + '<i>/' + p.n + '</i></b></div>' + side + '</div>' +
      '<div class="to"><p><b>' + (esc(u.cust) || 'ไม่มีชื่อผู้รับ') + '</b></p>' + (u.phones.length ? '<p class="tl">โทร <b>' + esc(u.phones.join('  /  ')) + '</b></p>' : '') + '<p class="ad">' + (esc(u.addr) || 'ไม่มีที่อยู่ในไฟล์') + '</p></div>' +
      '<div class="it"><table><tr><th>SKU</th><th>รายการ</th><th>จำนวน</th></tr>' + rows(all) + '</table></div>' +
      cod + (notes ? '<p class="nt"><b>หมายเหตุ</b> ' + esc(notes) + '</p>' : '') + '<div class="ft">' + (p.n > 1 ? 'ออเดอร์นี้มี ' + p.n + ' กล่อง ต้องไปด้วยกัน' : 'ออเดอร์นี้มีกล่องเดียว') + '</div></section>';
  }

  function fit(root) {
    const over = (e) => e.scrollHeight > e.clientHeight + 1, size = (e) => { let z = 13; e.style.fontSize = z + 'pt'; while (over(e) && z > 8.5) { z -= 0.5; e.style.fontSize = z + 'pt'; } };
    root.querySelectorAll('.tk-lb.bi').forEach((s) => {
      const set = [s]; let e = s.querySelector('.it'); size(e);
      while (over(e)) {
        const body = e.querySelector('tbody'), mark = (r) => /^[qn]h$/.test(r.className), n = () => Array.from(body.rows).filter((r) => !mark(r)).length - 1; if (n() < 2) { e.classList.add('cut'); break; }
        const x = s.cloneNode(true), to = x.querySelector('tbody'), cod = x.querySelector('.cod'); while (to.rows.length > 1) to.rows[1].remove(); x.querySelectorAll('.tl, .ad, .nt').forEach((v) => v.remove()); if (cod && !cod.classList.contains('no')) { cod.classList.add('no'); cod.textContent = 'เก็บเงินที่แผ่น 1'; }
        while (over(e) && n() > 1) { to.rows[0].after(body.rows[body.rows.length - 1]); while (mark(body.rows[body.rows.length - 1])) body.rows[body.rows.length - 1].remove(); }
        const f = to.rows[1]; if (f && !mark(f) && s.querySelector('.qh')) f.insertAdjacentHTML('beforebegin', head(f.className === 'q1'));
        set[set.length - 1].after(x); set.push(x); e = x.querySelector('.it'); size(e);
      }
      if (set.length > 1) set.forEach((x, i) => { x.querySelector('.ft').prepend('แผ่น ' + (i + 1) + '/' + set.length + ' · '); });
    });
    return root.querySelectorAll('.tk-lb.bi').length;
  }

  /** กล่องของออเดอร์นี้เป็นอะไรบ้าง: 'ที่นอน × 2 · กล่อง M × 1' */
  function kinds(p) { const m = new Map(); p.box.forEach((l, i) => { const k = p.z[i] ? 'กล่อง ' + p.z[i] : B().soft(l) ? 'ของแถม' : 'ที่นอน'; m.set(k, (m.get(k) || 0) + 1); }); return Array.from(m, (x) => x[0] + ' × ' + x[1]).join(' · '); }

  function slip(list, o) {
    const n = list.reduce((a, x) => a + x.p.n, 0), cod = list.some((x) => x.u.cod), line = (t) => '<p>' + t + '<i></i></p>';
    return '<table class="tk-a4 bi-sl"><thead><tr><td><div class="hd">' + G.TeamLogo.svg() + '<div><b>ใบส่งมอบ ' + B().NAME + '</b><span>ส่ง' + day(o.day) + '</span></div><strong>' + n + ' กล่อง</strong><em>' + list.length + ' ออเดอร์</em>' + logo(true) + '</div></td></tr></thead><tbody><tr><td>' +
      '<table class="gd"><thead><tr><th></th><th>ออเดอร์</th><th>เลขงาน</th><th>ผู้รับ</th><th>เป็นอะไรบ้าง</th>' + (cod ? '<th>เก็บเงิน</th>' : '') + '<th>กล่อง</th><th>รับ</th></tr></thead><tbody>' +
      list.map(({ u, p }, i) => '<tr><td class="r">' + (i + 1) + '</td><td class="c">' + esc(u.so) + '</td><td class="c">' + esc(u.con) + '</td><td>' + esc(u.cust) + '</td><td>' + esc(kinds(p)) + '</td>' + (cod ? '<td class="m">' + (u.cod ? baht(u.cod) : '') + '</td>' : '') + '<td class="q">' + p.n + '</td><td class="k"><i></i></td></tr>').join('') +
      '<tr class="tt"><td colspan="' + (cod ? 6 : 5) + '">รวม</td><td class="q">' + n + '</td><td class="k"></td></tr></tbody></table></td></tr>' +
      '<tr class="sn"><td><div><b>ผู้ส่ง ' + esc(T().CO) + '</b>' + line('ลงชื่อ') + line('ชื่อตัวบรรจง') + line('วันที่ / เวลา') + '</div><div><b>ผู้รับ คนขับ ' + B().NAME + '</b>' + line('ลงชื่อ') + line('ชื่อตัวบรรจง') + line('ทะเบียนรถ') + line('วันที่ / เวลา') + line('รับจริงกี่กล่อง') + '</div></td></tr></tbody></table>';
  }

  G.BiDocs = { label, slip, fit, kinds, logo };
})(typeof window !== 'undefined' ? window : globalThis);
