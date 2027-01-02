/**
 * @file ord-guide.js — น้องกล่องบอกจังหวะ: ตอนนี้ควรทำอะไรก่อน บอกทีละเรื่อง มีปุ่มพาไปช่องนั้นเลย
 *
 * OrdGuide.next({own, list: ออเดอร์ของวันนี้, eve: ออเดอร์ของรถที่ออกพรุ่งนี้เช้า, extra: [เรื่องที่ไม่ใช่ออเดอร์], fate: ผลของ fate(), lag(ขนส่ง) → ผลของ OrdRace.run, cars: A.cars(), lab(ออเดอร์): คนนี้พิมพ์ใบนี้ได้ไหม, now}) → {k: เรื่อง, m: รูป, t: ตัวหนา, s: ต่อท้าย, c: สี, b: ปุ่ม, v: ช่อง, car} | null
 *   ลำดับ: กล่องที่ห้ามออก → เจ้าที่ยังแก้ทันรถ → เรื่องที่รอฝั่งเรากด → เจ้าที่เลยเวลารถ → ใบที่ยังไม่พิมพ์ → เรื่องที่รออีกฝั่ง → ครบแล้ว / ไปต่อได้
 *   ไม่เดา: บอกว่า ทุกเจ้าทันรถ ต่อเมื่อคิดความเร็วได้ครบทุกเจ้าที่ยังเหลือ · เห็นเฉพาะตอนดูงานวันนี้ทั้งหมด กดเข้าช่องไหนแล้วก็หลบ
 * OrdGuide.shut(cars, now, eve) → ตัดรอบครบทุกเจ้าแล้วไหม {ok, cut: เวลาตัดรอบถัดไป, day: เหลือแค่รอรถที่ออกพรุ่งนี้เช้า} · รถพรุ่งนี้เช้าที่ไฟล์เข้าแล้วไม่ต้องรอตัดรอบ · html(ผลของ next, {inv: มีไฟล์ Inventory ให้ทำ, pri: ปุ่มนั้นเป็นปุ่มทึบ}) → แถบ
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, N = G.OrdTrack, S1 = G.OrdLine, ART = { stop: '../../icons/mascot-oops.png', race: '../art/mascot-wait.webp', see: '../art/mood-search.webp', ok: '../art/mascot-ok.webp', done: '../art/mood-party.webp', zz: '../art/mood-sleep.webp' };
  const often = (l) => { const M = {}; let b = ''; l.forEach((n) => { M[n.t] = (M[n.t] || 0) + 1; if (!b || M[n.t] > M[b]) b = n.t; }); return (Object.keys(M).length > 1 ? 'เช่น ' : '') + b; };
  function shut(cars, now, eve) { const at = C.mins(C.hm(now)), l = cars.filter((c) => C.mins(c.cut) > at && !(c.eve && (eve || []).some((o) => o.car === c.car))), t = l.map((c) => c.cut).sort(); return { ok: !l.length, cut: t[0] || '', day: l.every((c) => c.eve) }; }

  function next(x) {
    const me = x.own ? 'คลัง' : 'โลจิส', live = x.list.filter((o) => o.live), left = live.filter((o) => o.left), of = (car, v) => left.filter((o) => o.car === car && (!v || N.stage(o) === v)).length, go = (k, m, t, s, c, b, v, car) => ({ k, m, t, s: s || '', c: c || '', b: b || '', v: v || '', car: car || '' });
    const asks = (w) => x.list.filter((o) => o.need.length && o.need[0].w === w), red = asks(me).filter((o) => S1.red(o.need[0])); if (red.length) return go('stop', 'stop', 'หยุดก่อน ' + red.length + ' ออเดอร์', often(red.map((o) => o.need[0])), 'bad', 'ดูที่ติดอยู่', 'need');
    const F = x.fate, cars = x.cars.filter((c) => of(c.car)).sort((a, b) => (a.m === null ? 1e4 : a.m) - (b.m === null ? 1e4 : b.m));
    if (x.own) {
      const from = (c) => { const u = of(c.car, 'lab'); return u ? ['เริ่มจาก ' + u + ' ออเดอร์ที่ยังไม่ได้พิมพ์ใบ', 'ดู ' + u + ' ออเดอร์นี้', 'lab'] : ['เหลือแพ็กอีก ' + of(c.car) + ' ออเดอร์', 'ดู ' + c.car, 'left']; };
      for (const c of cars) { const f = F[c.car] || {}, r = f.late ? null : x.lag(c.car), t = f.short ? 'อาจไม่ทัน ' + f.short + ' ใบ' : r && r.k === 'wr' ? r.say : ''; if (t) { const w = from(c); return go('race', 'race', c.car + ' ' + t, w[0], 'wr', w[1], w[2], c.car); } }
    }
    const mine = asks(me), xn = x.own ? x.extra.length : 0; if (mine.length) return go('mine', 'see', 'รอ' + me + 'กด ' + mine.length + ' ออเดอร์', often(mine.map((o) => o.need[0])) + (xn ? ' และเรื่องอื่นอีก ' + xn : ''), '', 'ดูที่ติดอยู่', 'need');
    if (x.own) { const c = cars.find((v) => (F[v.car] || {}).late); if (c) return go('late', 'race', c.car + ' เลยเวลารถแล้ว', 'ยังเหลือ ' + of(c.car) + ' ออเดอร์', 'wr', 'ดู ' + c.car, 'left', c.car); }
    if (xn) { const e = x.extra[0]; return go('mine', 'see', 'มี ' + xn + ' เรื่องรอดู', (x.cars.some((c) => c.car === e.a) ? e.a + ' ' : '') + e.t, '', 'เปิดดู', 'need'); }
    const lab = left.filter((o) => N.stage(o) === 'lab' && x.lab(o)); if (lab.length) return go('lab', 'see', 'ยังไม่ได้พิมพ์ใบ ' + lab.length + ' ออเดอร์', lab.every((o) => o.lab.k === 'pdf') ? 'วาง PDF ก่อน แล้วพิมพ์ได้เลย' : 'พิมพ์แล้วแพ็กได้เลย', '', 'ดู ' + lab.length + ' ออเดอร์นี้', 'lab');
    const wait = asks(x.own ? 'โลจิส' : 'คลัง'); if (wait.length && left.length) return go('wait', 'see', 'รอ' + (x.own ? 'โลจิส' : 'คลัง') + ' ' + wait.length + ' ออเดอร์', 'ที่เหลือแพ็กต่อได้เลย', '', 'ดูที่ติดอยู่', 'need');
    const tm = x.eve.filter((o) => o.left); if (!left.length && tm.length) return go('eve', 'race', live.length ? 'งานวันนี้แพ็กครบแล้ว' : 'วันนี้ไม่มีงานค้าง', 'เหลือ' + tm[0].car + 'พรุ่งนี้เช้าอีก ' + tm.length + ' ออเดอร์', '', 'เปิดดู', 'eve', tm[0].car);
    if (!live.length) return x.list.length || x.eve.length ? null : go('none', 'zz', 'ยังไม่มีไฟล์เข้า', 'มีเมื่อไหร่จะปลุก');
    if (!left.length) { const s = shut(x.cars, x.now, x.eve), b = s.day ? 'ดูสรุปวัน' : ''; return s.ok ? go('done', 'done', 'แพ็กครบทุกเจ้าแล้ว ' + live.length + ' ออเดอร์', '', 'ok', b, 'day') : go('full', 'ok', 'แพ็กครบที่มีแล้ว ' + live.length + ' ออเดอร์', 'อาจมีไฟล์เพิ่มก่อนตัดรอบ ' + s.cut, 'ok', b, 'day'); }
    const sure = cars.length > 0 && cars.every((c) => { const v = (F[c.car] || {}).v; return v && v.ok; }); return go('go', 'ok', sure ? 'ทุกเจ้าทันรถ' : 'ไม่มีเรื่องค้าง', 'แพ็กต่อได้เลย เหลือ ' + left.length + ' ออเดอร์');
  }

  /** จำนวนกับหน่วยไม่แยกบรรทัดกัน */
  function html(r, x) {
    if (!r) return ''; const { esc, btn } = G.OrdBase, txt = (s) => esc(s).replace(/\d+ (ออเดอร์|ใบ|เรื่อง)/g, '<i>$&</i>'), inv = ['done', 'full'].includes(r.k) && x && x.inv;
    return '<div class="gd ' + r.k + '"><img src="' + ART[r.m] + '" alt="" width="48" height="48"><p><b' + (r.c ? ' class="' + r.c + '"' : '') + '>' + txt(r.t) + '</b>' + (r.s ? ' <span>' + txt(r.s) + '</span>' : '') + '</p>' + (r.b || inv ? '<div class="row' + (r.b && inv ? ' two' : '') + '">' : '') + (r.b ? btn('nudge', esc(r.b), ' data-k="' + esc(r.car) + '" data-v="' + r.v + '"') : '') + (inv ? btn('inv', 'ส่ง Inventory', '', x.pri ? 'sm pri' : 'sm') : '') + (r.b || inv ? '</div>' : '') + '</div>';
  }

  G.OrdGuide = { next, shut, html };
})(typeof window !== 'undefined' ? window : globalThis);
