/**
 * @file dash-yard.js — ลานแพ็ก: หนึ่งช่องต่อขนส่ง แกนนอนคือเวลา กล่องหนึ่งใบคือออเดอร์ (เยอะเมื่อไรรวมเป็นใบละ 2 5 10 20)
 *
 * กล่องทึบ = แพ็กแล้ว ตามเวลาที่ยิงครบ · กล่องโปร่ง = คาดว่าจะแพ็ก · กล่องประ = ติดอยู่ · กองหลังรถ = ไม่ทัน หรือแพ็กหลังเวลารถ
 * new DashYard(ที่วาง, [ขนส่ง]) → draw(m ของ DashCore.look, {still: ไม่ต้องเล่นภาพ}) · reset() เล่นใหม่ตั้งแต่ต้น · k = กี่ออเดอร์ต่อกล่อง
 * วาดเฉพาะที่เปลี่ยน: กล่องเดิมเลื่อนไปที่ใหม่ ไม่ได้สร้างใหม่ทั้งลาน
 */
(function (G) {
  'use strict';

  const D = G.document, K = G.DashCore, nf = K.nf, hm = K.hm, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TRUCK = '<svg viewBox="0 0 84 42" aria-hidden="true"><rect class="y-bd" x="1" y="2" width="55" height="31" rx="3"/><path class="y-bd" d="M58 11h12.5a3 3 0 0 1 2.4 1.2l8.2 10.6a3 3 0 0 1 .6 1.8V33H58z"/><path class="y-wn" d="M62 15h7.6l6.2 8H62z"/><circle class="y-wh" cx="14" cy="34" r="6"/><circle class="y-wh" cx="29" cy="34" r="6"/><circle class="y-wh" cx="69" cy="34" r="6"/><text x="28.5" y="23"></text></svg>';
  const PATH = { clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alert: '<path d="M12 3.6 2.6 20h18.8z"/><path d="M12 10v4.5"/><path d="M12 17.3v.01"/>', tick: '<circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.7 2.6L16 9.5"/>', up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    full: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>', off: '<path d="M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8a15 15 0 0 0-11.3-3.7M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2-1.5M8.5 16.4a5 5 0 0 1 7 0M12 20v.01M2 2l20 20"/>' };
  const ic = (k) => '<svg class="y-ic" viewBox="0 0 24 24" aria-hidden="true">' + (PATH[k] || '') + '</svg>';

  class Yard {
    constructor(root, cars) {
      this.root = root; this.box = new Map(); this.fresh = true; this.keys = {}; this.k = 1;
      root.innerHTML = '<div class="y-ax"><div class="y-axp"></div></div>' + cars.map((c) => '<div class="y-ln" data-car="' + esc(c) + '"><div class="y-lnl"></div><div class="y-pl"><div class="y-bg"></div><div class="y-fl"></div><div class="y-bxs"></div><div class="y-tk">' + TRUCK + '</div><div class="y-fg"></div></div><div class="y-vd"></div></div>').join('') + '<div class="y-tip" aria-hidden="true"></div>';
      const q = (el, s) => el.querySelector(s); this.ax = q(root, '.y-axp'); this.tip = q(root, '.y-tip');
      this.ln = Array.from(root.querySelectorAll('.y-ln')).map((el) => ({ el, pl: q(el, '.y-pl'), l: q(el, '.y-lnl'), v: q(el, '.y-vd'), bg: q(el, '.y-bg'), bxs: q(el, '.y-bxs'), tk: q(el, '.y-tk'), fg: q(el, '.y-fg') }));
      root.addEventListener('pointermove', (e) => this.hover(e)); root.addEventListener('pointerleave', () => this.tip.classList.remove('y-on'));
    }
    /** วาดเฉพาะที่เปลี่ยน ปุ่มที่โฟกัสอยู่ไม่หลุด */
    put(el, k, h) {
      if (this.keys[k] === h) return; this.keys[k] = h; const f = D.activeElement, on = !!f && f !== el && el.contains(f); el.innerHTML = h; if (on) { const b = el.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
    }
    x(t) { return Math.max(0, Math.min(1, (t - this.t0) / (this.t1 - this.t0))) * this.SW; }
    reset() { this.box.forEach((e) => e.remove()); this.box.clear(); this.fresh = true; }

    draw(m, o) {
      o = o || {}; m.lanes.forEach((l, i) => this.ln[i].el.classList.toggle('y-slim', l.st === 'done' && m.left > 0));
      const W = Math.max(...this.ln.map((r) => r.pl.clientWidth)); if (!W) return; this.m = m; this.t0 = m.t0; this.t1 = m.t1;
      const T0 = m.t0, T1 = m.t1, span = T1 - T0, wide = W > 520, wall = !!this.root.closest('.y-wall'), tw = Math.round(Math.max(wide ? 70 : 56, Math.min(W * (wall ? .118 : .108), 190)));
      this.SW = W - tw - Math.max(34, tw * .6) - 6;
      const per = this.SW / span, cm = this.cm = (wall ? [30, 60] : [15, 20, 30, 60]).find((c) => per * c >= (c < 30 ? 20 : 13)) || 60, cw = per * cm, gap = cw > 28 ? 2 : 1;
      const bh = Math.max(4, Math.min(24, Math.floor((cw - (wide ? 4 : 2)) / 2) - gap)), col = (t) => Math.floor((Math.max(T0, Math.min(t, T1 - .1)) - T0) / cm);
      this.root.classList.toggle('y-off', m.off);

      /* แกนเวลา */
      const room = wall ? W * .112 : wide ? 76 : 46, step = [60, 120, 180, 240].find((s) => per * s >= (wall ? W * .085 : 46)) || 360; let ax = '';
      for (let h = Math.ceil(T0 / step) * step; h <= T1; h += step) { const x = this.x(h); if ((wide || x > 14) && (m.y || Math.abs(x - this.x(m.now)) > room)) ax += '<s style="left:' + x.toFixed(1) + 'px">' + hm(h) + '</s>'; }
      if (!m.y) ax += '<span class="y-pill" style="left:' + Math.max(wide ? 0 : 20, this.x(m.now)).toFixed(1) + 'px">' + (wide ? 'ตอนนี้ ' : '') + hm(m.now) + '</span>';
      this.put(this.ax, 'ax', ax);

      /* จัดกล่องลงช่องเวลา */
      const plan = m.lanes.map((l) => {
        const cols = {}, late = [], into = (c, id, cls) => (cols[c] = cols[c] || []).push([id, cls]), wait = l.box.filter((b) => b.p === null), okn = m.y && l.cut !== null ? 0 : wait.length - l.late, free = Math.max(1, okn - l.held), end = l.cut === null || l.cut <= m.at ? T1 : l.cut, sum = wait.reduce((a, b) => a + b.r, 0); let n = 0;
        l.box.forEach((b) => { if (b.p !== null) { if (l.cut !== null && b.p > l.cut) late.push([b.id, 'x']); else into(col(b.p), b.id, b.p < 0 ? 'p b' : 'p'); } });
        wait.forEach((b, i) => {
          n += b.r; if (i >= okn) return void late.push([b.id, 'l']); const t = l.fin ? l.from + n / sum * (l.fin - l.from) : m.at + (i + .5) / free * Math.max(10, end - m.at);
          into(Math.max(col(m.at), Math.min(col(end - .1), b.h && !l.fin ? col(m.at) + 1 : col(t))), b.id, m.y ? 'l' : b.h ? 'k' : 'h');   // ติดอยู่ = ยังไม่รู้ว่าจะแพ็กเมื่อไร กองไว้ข้างเส้นตอนนี้
        });
        return { l, cols, late };
      });
      const H = this.ln.map((r) => r.pl.clientHeight), rowsOf = (h) => Math.max(1, Math.floor((h - (h < 60 ? 8 : 14)) / (bh + gap)));
      /* กองหลังรถ: กว้างเท่าที่เหลือถึงขอบ สูงไม่ทับตัวหนังสือข้างบน */
      const fitOf = (l) => Math.max(1, Math.floor((W - (l.cut === null ? this.SW : this.x(l.cut)) - tw - 8) / (bh + gap))), pileOf = (h) => Math.max(1, Math.floor((h - (wall ? 48 : 30)) / (bh + gap)));
      const most = Math.max(1, ...plan.map((p, i) => (H[i] < 20 ? 0 : Math.max(0, ...Object.values(p.cols).map((c) => c.length)) / (2 * rowsOf(H[i])))), ...plan.map((p, i) => (H[i] < 20 ? 0 : p.late.length / (fitOf(p.l) * pileOf(H[i]))))), k = this.k = [1, 2, 5, 10, 20].find((x) => most <= x) || 50, keep = new Set();
      plan.forEach((p, i) => {
        const r = this.ln[i], l = p.l, xc = l.cut === null ? this.SW : this.x(l.cut); r.cols = p.cols; r.late = p.late; r.lane = l;
        const set = (id, x, y, cls, c) => {
          keep.add(id); let e = this.box.get(id); const to = 'y-bx ' + cls.split(' ').map((s) => 'y-' + s).join(' ');
          if (!e) { e = D.createElement('i'); this.box.set(id, e); r.bxs.appendChild(e); e.style.setProperty('--b', bh + 'px'); if (!o.still) { e.className = to; e.style.transform = 'translate(' + x + 'px,' + (-H[i] - 12) + 'px)'; e.style.opacity = 0; e.style.setProperty('--d', (this.fresh ? Math.min(1400, c * 26 + -y * 1.2) : 0) + 'ms'); } }
          e._to = [to, 'translate(' + x.toFixed(1) + 'px,' + y + 'px)'];
        };
        Object.keys(p.cols).forEach((c) => p.cols[c].forEach((b, j) => { if (j % k) return; const q = j / k; set(b[0], c * cw + 1 + (q % 2) * (bh + gap), -Math.floor(q / 2) * (bh + gap), b[1], +c); }));
        const ln = Math.ceil(p.late.length / k), lr = Math.max(1, Math.min(pileOf(H[i]), Math.max(4, Math.ceil(ln / fitOf(l)))));
        p.late.forEach((b, j) => { if (j % k) return; const q = j / k; set(b[0], xc + tw + 7 + Math.floor(q / lr) * (bh + gap), -(q % lr) * (bh + gap), b[1], 30); });
        /* พื้นหลัง */
        let bg = ''; for (let h = (Math.floor(T0 / step) + 1) * step; h < T1; h += step) bg += '<div class="y-gr" style="left:' + this.x(h).toFixed(1) + 'px"></div>'; if (l.cut !== null && l.n) bg += '<div class="y-af" style="left:' + xc.toFixed(1) + 'px"></div>'; this.put(r.bg, 'bg' + i, bg);
        /* รถ */
        r.tk.style.setProperty('--tw', Math.round(tw * (wall && l.st === 'done' && m.left ? .74 : 1)) + 'px'); r.tk.className = 'y-tk' + (l.cut === null || !l.n ? ' y-wait' : l.late || (m.y && l.left) ? ' y-risk' : '') + (l.cut !== null && m.now > l.cut + 5 && l.st === 'done' && !m.y ? ' y-gone' : '');
        r.tk.querySelector('text').textContent = l.cut === null ? '?' : hm(l.cut); const tx = 'translateX(' + (xc + 2).toFixed(1) + 'px)';
        if (this.fresh && !o.still) { r.tk.style.transition = 'none'; r.tk.style.transform = 'translateX(' + (W + 40) + 'px)'; r.tk.getBoundingClientRect(); r.tk.style.transition = ''; } r.tk._to = tx;
        /* ของที่ทับข้างหน้า */
        let fg = ''; if (m.off && m.now > m.at) fg += '<div class="y-gp" style="left:' + this.x(m.at).toFixed(1) + 'px;width:' + Math.max(3, this.x(m.now) - this.x(m.at)).toFixed(1) + 'px"></div>'; if (!m.y) fg += '<div class="y-nw" style="left:' + this.x(m.now).toFixed(1) + 'px"></div>';
        if (l.st === 'nofile' && (l.cut === null || xc - this.x(m.now) > (wall ? W * .16 : wide ? 124 : 66) || xc < this.x(m.now) - 4)) fg += '<div class="y-em" style="left:' + Math.min(this.x(m.now) + 2, W * .6).toFixed(1) + 'px">' + (wide ? 'รอไฟล์ของวันนี้' : 'รอไฟล์') + '</div>';
        if (p.late.length) { const b = p.late.filter((z) => z[1] === 'l').length; fg += '<div class="y-ltx" style="transform:translateX(' + Math.min(xc + tw + 7, W - (wall ? 6.4 * W / 65 : 62)).toFixed(1) + 'px)">' + (!b ? 'หลังรถ ' + nf(p.late.length) : (m.y || l.st === 'over' ? 'ค้าง ' : 'ไม่ทัน ') + nf(b)) + '</div>'; }
        if (l.st === 'ok' && l.fin) { const a = this.x(l.fin) + 6, w = xc - a - 4; if (w > (wide ? 84 : 70)) fg += '<div class="y-sl" style="left:' + a.toFixed(1) + 'px;width:' + w.toFixed(1) + 'px">เผื่อ ' + K.dur(l.cut - l.fin) + '</div>'; }
        this.put(r.fg, 'fg' + i, fg);
        this.put(r.l, 'l' + i, '<button type="button" class="y-lnn" data-a="lane" data-k="' + esc(l.car) + '">' + esc(l.car) + '</button><b>' + (!l.n ? '–' : l.left ? '<small>เหลือ</small> ' + nf(l.left) : 'ครบ ' + nf(l.n)) + '</b><em>' + (!l.n ? (l.st === 'none' ? 'ไม่มีออเดอร์' : 'ยังไม่มีออเดอร์') : l.left ? 'แพ็กแล้ว ' + nf(l.ok) + ' จาก ' + nf(l.n) : 'แพ็กครบทุกออเดอร์') + '</em>');
        const v = K.verdict(l, m); r.v.className = 'y-vd' + (v.c ? ' y-' + v.c : ''); this.put(r.v, 'v' + i, '<b>' + ic(v.i) + v.t + '</b>' + (v.s ? '<em>' + v.s + '</em>' : ''));
      });
      this.box.forEach((e, id) => { if (!keep.has(id)) { e.remove(); this.box.delete(id); } });
      this.root.getBoundingClientRect();                                                        // ให้เบราว์เซอร์รู้จุดเริ่มก่อน แล้วค่อยบอกจุดหมาย
      this.ln.forEach((r) => { r.tk.style.transform = r.tk._to; });
      this.box.forEach((e) => { e.style.setProperty('--b', bh + 'px'); if (e.className !== e._to[0]) e.className = e._to[0]; e.style.transform = e._to[1]; e.style.opacity = ''; });
      if (this.fresh) { this.fresh = false; G.setTimeout(() => this.box.forEach((e) => e.style.removeProperty('--d')), 2100); }
    }

    /** ชี้ที่ช่องเวลา = แพ็กไปกี่ออเดอร์ในช่วงนั้น */
    hover(e) {
      const hide = () => this.tip.classList.remove('y-on'), row = this.ln.find((r) => r.el.contains(e.target)); if (!row || !this.m || !row.lane) return hide();
      const R = row.pl.getBoundingClientRect(), x = e.clientX - R.left, y = e.clientY - R.top, cut = row.lane.cut; if (x < 0 || x > R.width || y < 0 || y > R.height) return hide(); let h = '';
      if (cut !== null && x > this.x(cut)) {
        const a = row.late.filter((b) => b[1] === 'x').length, b = row.late.length - a; h = '<b>รถ ' + hm(cut) + '</b>' + ([b ? (row.lane.st === 'risk' ? 'คาดว่าไม่ทัน ' : 'ยังไม่แพ็ก ') + nf(b) + ' ออเดอร์' : '', a ? 'แพ็กหลังเวลารถ ' + nf(a) + ' ออเดอร์' : ''].filter(Boolean).join('<br>') || 'เวลาที่ตั้งไว้ ไม่ใช่เวลารถออกจริง');
      } else {
        const c = Math.floor(x / this.SW * (this.t1 - this.t0) / this.cm), t = this.t0 + c * this.cm, l = row.cols[c] || [], n = (z) => l.filter((b) => b[1] === z).length; if (!l.length) return hide();
        h = '<b>' + hm(t) + '–' + hm(t + this.cm) + '</b>' + [[n('p b'), 'แพ็กไว้ก่อนวันนี้ '], [n('p'), 'แพ็กแล้ว '], [n('h'), 'คาดว่าจะแพ็ก '], [n('k'), 'ติดอยู่ '], [n('l'), 'ยังค้าง ']].filter((z) => z[0]).map((z) => z[1] + nf(z[0]) + ' ออเดอร์').join('<br>');
      }
      this.tip.innerHTML = h; this.tip.classList.add('y-on'); const B = this.root.getBoundingClientRect();
      this.tip.style.transform = 'translate(' + Math.max(4, Math.min(e.clientX - B.left + 14, B.width - this.tip.offsetWidth - 6)).toFixed(0) + 'px,' + (R.top - B.top - this.tip.offsetHeight + 16).toFixed(0) + 'px)';
    }
  }
  Yard.ic = ic; G.DashYard = Yard;
})(window);
