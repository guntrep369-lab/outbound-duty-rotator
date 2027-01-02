/**
 * @file ord-race.js — แข่งกับรถ + กล่องปิดเอง: สองอย่างที่ทำให้เห็นว่างานเดินไปถึงไหนโดยไม่ต้องอ่านตัวเลข
 *
 * OrdRace.run(ออเดอร์ของเจ้านี้, {now, day, today, t: เวลารถ 'HH:MM', ok: ความเร็วตอนนี้ทันรถ}) → {g: แพ็กไปแล้วกี่ส่วน 0–1, f: เวลาผ่านไปกี่ส่วน 0–1 | null = ไม่มีรถให้แข่ง, lag: ช้ากว่ารถกี่ใบ (ติดลบ = เร็วกว่า), say, k: wr | no | ok}
 *   เริ่มนับตอนไฟล์เข้า (รถที่ออกเย็น เริ่มไม่ก่อน 08:00 ไม่รู้เวลาไฟล์ก็นับจาก 08:00) จบตอนรถออก · เป็นเส้นตรงให้ดูคร่าว ๆ · คำเตือนจริงยังเป็น อาจไม่ทัน ที่คิดจากความเร็วของทั้งทีม (ScanCore.pace) ตัวเดียวกับหน้าภาพรวม
 *   ความเร็วตอนนี้ทันอยู่แล้ว = ไม่ขึ้นว่าช้า เพราะทีมทำเจ้าที่รถมาก่อนให้หมดก่อน
 * OrdRace.html(ผลของ run, แพ็กครบ, สีเตือน) → เส้นแข่ง · OrdRace.put(กล่อง, วาดใหม่, กลุ่ม) → วาดแล้วเลื่อนจากที่เดิมไปที่ใหม่ · มือถือเลื่อนการ์ดค้างไว้ตรงไหนอยู่ตรงนั้น
 * OrdRace.sealer() → {see(ออเดอร์, กลุ่ม, เวลา, เงียบ), has(k), age(k, เวลา), keep(รายการ, ลำดับเดิมบนจอ, หาออเดอร์, เฉพาะที่อยู่ในรายการแล้ว), next(เวลา)}
 *   ออเดอร์ที่เพิ่งแพ็กครบ: แถวอยู่ที่เดิมครู่หนึ่ง ให้เห็นกล่องปิด แล้วค่อยย้ายไปรวมกับที่เสร็จแล้ว · เปิดหน้าครั้งแรก หรือกลับมาแล้วเสร็จไปหลายใบ = ไม่เล่น
 */
(function (G) {
  'use strict';

  const H = 36e5, HOLD = 1700, MANY = 6, ms = (t) => Date.parse(t) || 0, part = (x) => Math.max(0, Math.min(1, x));

  function run(list, x) {
    const l = list.filter((o) => o.live), all = l.length, done = l.filter((o) => o.st === 'done').length, r = { g: all ? done / all : 0, f: null, lag: 0, say: '', k: 'no' };
    const end = x.t ? ms(x.day + 'T' + x.t + ':00+07:00') : 0, ins = l.map((o) => ms(o.in_at)).filter(Boolean); if (!all || !end || x.day < x.today) return r;
    const open = ms(x.day + 'T08:00:00+07:00'), from = Math.max(ins.length ? Math.min.apply(null, ins) : open, end - open > 3 * H ? open : end - 24 * H); if (from >= end) return r;
    r.f = part((x.now - from) / (end - from)); r.lag = Math.round(all * r.f - done); if (done === all || r.f >= 1) return r;
    if (r.lag >= Math.max(3, all * 0.1)) { if (!x.ok) { r.say = 'ช้ากว่ารถ ' + r.lag + ' ใบ'; r.k = r.f >= 0.5 ? 'wr' : 'no'; } } else if (r.lag <= -2) { r.say = 'เร็วกว่ารถ ' + -r.lag + ' ใบ'; r.k = 'ok'; }
    return r;
  }

  const VAN = '<svg viewBox="0 0 48 28" aria-hidden="true"><path d="M1 2h30v20H1zM33 8h8l6 7v7H33z"/><circle cx="10" cy="23" r="5"/><circle cx="38" cy="23" r="5"/></svg>', n3 = (v) => String(Math.round(v * 1000) / 1000);
  const html = (r, full, warn) => '<span class="rc' + (warn ? ' wr' : '') + (r.f === null ? ' no' : '') + '" aria-hidden="true" style="--g:' + n3(r.g) + (r.f === null ? '' : ';--f:' + n3(r.f)) + '"><i><u></u></i><img src="' + (full ? '../art/mascot-ok.webp' : '../../icons/mascot-walk.png') + '" alt="" draggable="false">' + (r.f === null ? '' : VAN) + '</span>';

  function put(box, draw, key) {
    const c = box.querySelector('.cars'), x = c ? c.scrollLeft : 0, was = {}; if (c && box.dataset.rk === key) c.querySelectorAll('.car').forEach((b) => { const s = b.querySelector('.rc'); if (s) was[b.dataset.k] = [s.style.getPropertyValue('--g'), s.style.getPropertyValue('--f')]; });
    draw(); box.dataset.rk = key; const n = box.querySelector('.cars'); if (!n || n === c) return; if (x) n.scrollLeft = x;
    const go = []; n.querySelectorAll('.car').forEach((b) => { const s = b.querySelector('.rc'), w = was[b.dataset.k]; if (!s || !w) return; const to = ['--g', '--f'].map((v) => s.style.getPropertyValue(v)); if (to[0] === w[0] && to[1] === w[1]) return; ['--g', '--f'].forEach((v, i) => { if (w[i] && to[i]) s.style.setProperty(v, w[i]); }); go.push([s, to, +to[0] > +w[0]]); });
    if (!go.length) return; n.getBoundingClientRect(); go.forEach((a) => { ['--g', '--f'].forEach((v, i) => { if (a[1][i]) a[0].style.setProperty(v, a[1][i]); }); if (a[2]) a[0].classList.add('hop'); });
  }

  function sealer() {
    const M = new Map(); let was = null, at = '';
    return {
      see(list, key, now, quiet) {
        const cur = new Map(list.map((o) => [o.k, o.st === 'done' && !o.need.length])), old = was && at === key ? was : null; was = cur; at = key;
        if (old && !quiet) { const l = list.filter((o) => !o.pass && cur.get(o.k) && old.get(o.k) === false); if (l.length <= MANY) l.forEach((o) => M.set(o.k, now)); }
        M.forEach((t, k) => { if (now - t >= HOLD || !cur.get(k)) M.delete(k); });
      },
      has: (k) => M.has(k), age: (k, now) => now - (M.get(k) || now), next: (now) => { let n = 0; M.forEach((t) => { const x = Math.max(1, HOLD - (now - t)); if (!n || x < n) n = x; }); return n; },
      keep(l, seq, get, own) {
        const h = seq.filter((k) => M.has(k) && get(k) && (!own || l.some((o) => o.k === k))); if (!h.length) return l; const r = l.filter((o) => !h.includes(o.k)), wait = new Set(r.filter((o) => o.st !== 'done').map((o) => o.k));
        h.forEach((k) => { let a = ''; for (let i = seq.indexOf(k) + 1; i < seq.length && !a; i++) if (wait.has(seq[i])) a = seq[i]; let p = r.findIndex((o) => (a ? o.k === a : o.st === 'done' && !h.includes(o.k))); if (p < 0) p = r.length; r.splice(p, 0, get(k)); }); return r;
      },
    };
  }

  G.OrdRace = { run, html, put, sealer, HOLD, MANY, VAN };
})(typeof window !== 'undefined' ? window : globalThis);
