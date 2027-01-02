/**
 * @file ord-day.js — ปิดวัน: แพ็กครบทุกเจ้าและตัดรอบหมดแล้ว ขึ้นการ์ดสรุปให้ครั้งเดียว ก๊อปเป็นรูปส่ง LINE ได้เลย
 *
 * OrdDay.sum(ออเดอร์ของวันนี้, ออเดอร์ของรถที่ออกพรุ่งนี้เช้า, {today, cars: A.cars()}) → {n: ออเดอร์, q: ชิ้น, ok: ไม่เหลือเลยสักเจ้า, post, off, rows: [{c, n, s: คำ, late}]}
 *   นับเฉพาะงานของทีม ไม่มีชื่อคน ไม่มีความเร็ว · แพ็กเสร็จหลังเวลารถก็บอกตามจริง
 * OrdDay.create(A, {lists() → [วันนี้, พรุ่งนี้], busy() กำลังทำอย่างอื่นอยู่}) → {act, open(), check(ครบแล้วไหม)}
 *   check: เปิดเองเฉพาะตอนที่หน้านี้เปิดอยู่แล้วเพิ่งครบ (เปิดหน้ามาครบอยู่ก่อน = ไม่เด้ง กดดูจากแถบน้องกล่องได้) วันละครั้ง · กำลังทำอย่างอื่นอยู่ = รอให้ว่างก่อน
 * รูปที่เห็นในหน้าต่างคือรูปเดียวกับที่ก๊อป วาดพื้นขาวเสมอ ไม่ส่งไปไหนเอง
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, D = G.document, W = 540, S = 2, F = "'Inter','Noto Sans Thai',sans-serif", num = (n) => Number(n).toLocaleString('en-US');
  const span = (m) => (m >= 60 ? Math.floor(m / 60) + ' ชม.' + (m % 60 ? ' ' : '') : '') + (m % 60 || m < 60 ? (m % 60) + ' นาที' : '');

  function sum(list, next, x) {
    const live = list.filter((o) => o.live), rows = []; let ok = true;
    x.cars.forEach((c) => {
      const l = live.filter((o) => o.car === c.car), left = l.filter((o) => o.left).length; if (left) ok = false; if (l.length) {
        const at = l.reduce((a, o) => (o.at > a ? o.at : a), ''), same = at && C.dayOf(at) === x.today, t = C.mins(c.t), d = same && t !== null && !c.eve ? t - C.mins(C.hm(at)) : null;
        rows.push({ c: c.car, n: l.length, late: left > 0 || (d !== null && d < 0), s: left ? 'เหลือแพ็ก ' + left : 'ครบ ' + (same || !at ? '' : C.dm(C.dayOf(at)) + ' ') + C.hm(at) + (d === null ? '' : d > 0 ? ' ก่อนรถ ' + span(d) : d < 0 ? ' หลังเวลารถ ' + span(-d) : ' ตรงเวลารถ') });
      }
      if (c.eve) { const m = next.filter((o) => o.live && o.car === c.car), k = m.filter((o) => o.left).length; if (k) ok = false; if (m.length) rows.push({ c: c.car + 'พรุ่งนี้', n: m.length, late: false, s: k ? 'เหลือแพ็ก ' + k : 'พร้อมขึ้นรถ ' + c.t }); }
    });
    return { ok, n: live.filter((o) => !o.left).length, q: live.filter((o) => !o.left).reduce((a, o) => a + o.items.reduce((b, i) => b + (i.q || 0), 0), 0), post: list.filter((o) => o.st === 'post' && !o.ghost).length, off: list.filter((o) => o.st === 'cancel' && !o.ghost).length, rows };
  }
  const say = (r, day) => 'สรุปวันที่ ' + C.dm(day) + ' แพ็กแล้ว ' + r.n + ' ออเดอร์ ' + r.q + ' ชิ้น · ' + r.rows.map((x) => x.c + ' ' + x.n + ' ออเดอร์ ' + x.s).join(' · ');

  const load = (u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = u; });
  async function draw(r, day) {
    try { await Promise.all([500, 600, 700].map((w) => D.fonts.load(w + ' 20px ' + F, 'กขค 123'))); } catch (e) { /* ใช้ตัวอักษรของเครื่อง */ }
    const pic = await load('../art/mood-party.webp'), cv = D.createElement('canvas'), x = cv.getContext('2d'), T = 190, R = 54, y = T + 16, foot = [r.post && 'เลื่อนส่ง ' + r.post, r.off && 'ยกเลิก ' + r.off].filter(Boolean).join(' · '), H = y + r.rows.length * R + 46;
    cv.width = W * S; cv.height = H * S; x.scale(S, S); x.textBaseline = 'middle'; const put = (s, a, b, px, w, c, al) => { x.font = w + ' ' + px + 'px ' + F; x.fillStyle = c; x.textAlign = al || 'left'; x.fillText(s, a, b); };
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H); x.fillStyle = '#4338CA'; x.fillRect(0, 0, W, T); if (pic) x.drawImage(pic, 20, 14, 164, 164);
    put(r.ok ? 'แพ็กครบทุกเจ้าแล้ว' : 'แพ็กแล้ว', W - 28, 38, 19, 600, '#E0E7FF', 'right'); put(num(r.n), W - 28, 92, 68, 700, '#FFFFFF', 'right'); put('ออเดอร์ · ' + num(r.q) + ' ชิ้น', W - 28, 150, 19, 600, '#E0E7FF', 'right');
    r.rows.forEach((v, i) => { const b = y + i * R + R / 2; if (i) { x.fillStyle = '#E2E8F0'; x.fillRect(28, b - R / 2, W - 56, 1); } put(v.c, 28, b, 18, 700, '#1E293B'); put(num(v.n), 232, b, 20, 700, '#1E293B', 'right'); put(v.s, W - 28, b, 17, 500, v.late ? '#92400E' : '#047857', 'right'); });
    put('Outbound ' + C.dm(day) + '/' + day.slice(0, 4), 28, H - 24, 15, 500, '#56657C'); if (foot) put(foot, W - 28, H - 24, 15, 500, '#56657C', 'right'); return cv;
  }

  function create(A, o) {
    let was = '', due = '', shown = '', file = null, url = '', turn = 0; const touch = () => { try { return G.matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } }, share = () => { try { return touch() && !!(G.navigator.canShare && file && G.navigator.canShare({ files: [file] })); } catch (e) { return false; } };
    async function open() {
      const day = A.today(), n = ++turn; shown = day; const l = o.lists(), r = sum(l[0], l[1], { today: day, cars: A.cars() }); A.dlg('สรุปวันที่ ' + C.dm(day), '<div class="dyb"><p class="mu">กำลังทำรูป…</p></div>'); const cv = await draw(r, day), b = await new Promise((ok) => cv.toBlob(ok, 'image/png')); const box = D.querySelector('#dlg .dyb'); if (n !== turn || !box || !b) return;
      file = new File([b], 'สรุปวัน ' + day + '.png', { type: 'image/png' }); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file);
      box.innerHTML = '<div class="dyp"><img src="' + url + '" width="' + W + '" height="' + Math.round(cv.height / S) + '" alt="' + A.esc(say(r, day)) + '"><i class="dyr" aria-hidden="true">' + G.OrdRace.VAN + '</i></div><div class="row">' + A.btn('dayimg', share() ? 'ส่งรูปเข้า LINE' : 'ก๊อปรูปส่ง LINE', '', 'big pri') + (A.can.act ? A.btn('inv', 'ส่ง Inventory', '', 'big') : '') + '</div>'; const k = box.querySelector('.btn'); if (k) k.focus();
    }
    /** ข้อความเด้งล่างจออยู่หลังหน้าต่าง บอกผลในปุ่มเลย */
    async function give(d, b) {
      if (!file) return; if (share()) { try { await G.navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      try { await G.navigator.clipboard.write([new G.ClipboardItem({ 'image/png': file })]); b.textContent = touch() ? 'ก๊อปแล้ว วางใน LINE ได้เลย' : 'ก๊อปแล้ว กด Ctrl + V ใน LINE'; return; } catch (e) { /* ไม่ให้สิทธิ์คลิปบอร์ด: โหลดเป็นไฟล์แทน */ }
      const a = D.createElement('a'); a.href = url; a.download = file.name; D.body.append(a); a.click(); a.remove(); b.textContent = 'โหลดรูปแล้ว อยู่ในดาวน์โหลด';
    }
    return { open, act: { dayimg: give }, check(full) { const day = A.today(); if (!full) due = ''; else if (was === day + '|') due = day; was = day + '|' + (full ? 'ok' : ''); if (due === day && shown !== day && A.own && !D.hidden && !o.busy()) { due = ''; open(); } } };
  }

  G.OrdDay = { sum, say, span, draw, create };
})(typeof window !== 'undefined' ? window : globalThis);
