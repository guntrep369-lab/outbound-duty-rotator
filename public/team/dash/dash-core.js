/**
 * @file dash-core.js — คิดเลขของหน้าภาพรวมงานส่งของ (ไม่ยุ่งกับหน้าจอ ไม่ยุ่งกับเน็ต)
 *
 * ทุกช่องนับเป็นออเดอร์ (ชุดเดียวกับหน้าออเดอร์: OrdCore.on / tile / OrdTrack.stage) ยกเว้นความเร็ว นับเป็นใบปะหน้า เพราะบางออเดอร์มีหลายกล่อง
 * จะทันรถไหม = ScanCore.pace กับ ScanCore.queue ตัวเดียวกับหน้าออเดอร์ สองหน้าจะได้ไม่บอกคนละอย่าง · short ของที่นั่นเป็นใบ ที่นี่แปลงเป็นออเดอร์ (late)
 *
 * look({list: A.view().list, db: A.db, cars: A.cars(), acks, now, at: เวลาข้อมูลล่าสุด, off: เน็ตหลุด, today, day}) → m
 *   m = {y: ดูวันก่อน, day, now, at (นาทีของวัน), t0, t1 ขอบแกนเวลา, lanes, pace, need, low, n, ok, left, held, old, last, late, stuck: [{t, w, n, cars}], nStuck, k: {คลัง, โลจิส}}
 *   lane = {car, cut (null = ยังไม่ตั้ง), t, n, ok, left, held, old, last, after: แพ็กหลังเวลารถ, short: ใบที่ไม่ทัน, late: ออเดอร์ที่ไม่ทัน, from, fin, nd: ต้องได้กี่ใบต่อชั่วโมงถึงจะทันคันนี้, vans: [{t, n, ok}], st, box: [{id, p: นาทีที่แพ็ก (ติดลบ = แพ็กก่อนวันนี้) | null, h: ติดอยู่}]}
 *   st = none วันนี้ไม่มี · nofile ยังไม่มีไฟล์ · done · over เลยเวลารถ · risk อาจไม่ทัน · stuck ที่เหลือติดอยู่ทั้งหมด · nocut ไม่ได้ตั้งเวลารถ · old เหลือแต่ของค้างวันก่อน · unk ยังไม่มีความเร็ว · ok · rest (วันก่อน ยังค้าง)
 * talk(m) → {h: ประโยคใหญ่, p, b: [คำบนปุ่ม, ไปไหน]} · verdict(lane, m) → {c, i, t, s} · side({…}) → ส่วนล่างของหน้า (JST 14 วัน คนตามตาราง ส่งมอบด่วน ส่งถูก เลิกงาน)
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, O = G.OrdCore, N = G.OrdTrack, DAY = 1440;
  const nf = (n) => Number(n).toLocaleString('en-US'), two = (n) => String(n).padStart(2, '0'), hm = (t) => { t = Math.round(t); return two(Math.floor(t / 60) % 24) + ':' + two(((t % 60) + 60) % 60); };
  const dur = (m) => { m = Math.max(0, Math.round(m)); return m < 60 ? m + ' นาที' : Math.floor(m / 60) + ' ชม.' + (m % 60 ? ' ' + (m % 60) + ' นาที' : ''); }, plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  /** เวลา → นาทีของวันนั้น · ก่อนวันนั้น = -1 · ข้ามเที่ยงคืนไปแล้ว = 1440 ขึ้นไป */
  function minOf(t, day) { const d = C.dayOf(t), m = C.mins(C.hm(t)); return d === day ? m : d < day ? -1 : DAY + m; }

  /** เรื่องที่ติดอยู่ จัดเป็นกลุ่ม: ข้อความของแต่ละใบมีวันที่ รหัส หรือชื่อของปนอยู่ รวมกันตรง ๆ ไม่ได้ */
  const WHY = { stale: 'ไฟล์ใหม่ข้อมูลไม่ครบ', dup: 'เคยส่งไปแล้ว หยุดไว้ก่อน', two: 'ออเดอร์นี้มีสองใบ', ask: 'โลจิสขอกลับมาส่ง', pull: 'ยกเลิกหรือเลื่อนหลังแพ็ก', chg: 'ของเปลี่ยนหลังแพ็กแล้ว', again: 'แพ็กไปแล้ว แต่อยู่ในไฟล์วันนี้อีก', size: 'ของแถมไม่มีขนาดกล่อง', addr: 'ไม่มีที่อยู่ลูกค้า', tel: 'ไม่มีเบอร์โทรลูกค้า', diff: 'ใบ Best ไม่ตรงกับไฟล์' };
  function why(o) {
    const n = o.need[0]; if (!n) return { t: N.say(o).t, w: 'คลัง' };
    if (n.k === 'data') return { t: n.nw ? 'ไม่อยู่ในรายการสินค้า' : n.full ? 'ข้อมูลครบแล้ว รอกดเริ่มงาน' : 'ข้อมูลไม่ครบ', w: n.w };
    return { t: n.k === 'hold' ? (n.t === 'พักไว้' ? n.t : 'พักไว้ ' + n.t) : WHY[n.k] || n.t, w: n.w };
  }
  function stuckOf(list) {
    const M = new Map(); list.forEach((o) => { const x = why(o), k = x.w + '|' + x.t, g = M.get(k) || { t: x.t, w: x.w, n: 0, cars: [] }; g.n++; if (o.car && !g.cars.includes(o.car)) g.cars.push(o.car); M.set(k, g); });
    return Array.from(M.values()).sort((a, b) => b.n - a.n || (a.t < b.t ? -1 : 1));
  }

  /** แยกตามรถ (มีเฉพาะรถบริษัท) */
  function vans(l) { const M = new Map(); l.forEach((o) => { if (!o.truck) return; const v = M.get(o.truck) || { t: o.truck, n: 0, ok: 0 }; v.n++; if (o.st === 'done') v.ok++; M.set(o.truck, v); }); return Array.from(M.values()).sort((a, b) => a.t.localeCompare(b.t, 'th', { numeric: true })); }

  function lane(c, L, day, today) {
    const mine = L.filter((o) => o.car === c.car), live = mine.filter((o) => o.live), cut = C.mins(c.t);
    const box = live.map((o) => ({ id: o.k, p: o.st === 'done' && o.at ? minOf(o.at, day) : o.st === 'done' ? -1 : null, h: o.left && N.stage(o) === 'need', r: Math.max(1, o.use.filter((u) => u.st !== 'done').length), in: o.in_at || '' }));
    /* คิวที่รอ: ที่แพ็กได้เลยก่อน ที่ติดอยู่ไว้ท้าย ตามลำดับที่ไฟล์เข้า */
    box.sort((a, b) => (a.p === null) - (b.p === null) || (a.p === null ? a.h - b.h || (a.in < b.in ? -1 : a.in > b.in ? 1 : 0) : a.p - b.p) || (a.id < b.id ? -1 : 1));
    const ok = box.filter((b) => b.p !== null), left = box.length - ok.length;
    return { car: c.car, t: c.t, eve: !!c.eve, cut, n: box.length, ok: ok.length, left, held: box.filter((b) => b.h).length, old: live.filter((o) => o.over && o.day < day).length, last: ok.length ? ok[ok.length - 1].p : null, after: cut === null ? 0 : ok.filter((b) => b.p > cut).length,
      short: 0, late: 0, from: null, fin: null, nd: 0, st: '', box, vans: vans(live), off: mine.length > live.length };
  }

  function look(x) {
    const y = x.day !== x.today, L = x.list.filter((o) => O.on(o, x.day, x.today)), T = x.off ? x.at : x.now, at = minOf(T, x.day), lanes = x.cars.map((c) => lane(c, L, x.day, x.today)), m = { y, day: x.day, off: !!x.off && !y, now: y ? DAY : minOf(x.now, x.day), at: y ? DAY : at, lanes, pace: 0, need: 0, low: false };
    if (!y) {
      const p = C.pace(x.db.L, T), left = {}, cut = {}; C.lanes(x.db, x.cars.map((c) => c.car), x.today).forEach((l) => { left[l.car] = l.left; }); lanes.forEach((l) => { cut[l.car] = l.cut; });
      const go = lanes.filter((l) => l.cut !== null && l.cut > at && left[l.car]).map((l) => ({ car: l.car, left: left[l.car] })).sort((a, b) => cut[a.car] - cut[b.car]), q = C.queue(go, p.each, p.st, at, cut), R = {}; let sum = 0, need = 0, from = at;
      q.rows.forEach((r) => { sum += r.left; const nd = sum / ((cut[r.car] - at) / 60); need = Math.max(need, nd); R[r.car] = Object.assign({ from, nd: Math.ceil(nd - 1e-9) }, r); if (r.at !== null) from = r.at; });
      m.low = p.hour > 0 && q.rows.some((r) => !r.ok); m.pace = m.low ? Math.floor(p.hour) : Math.round(p.hour); m.need = Math.ceil(need - 1e-9); if (p.hour && !m.low) m.need = Math.min(m.need, m.pace);
      lanes.forEach((l) => {
        const r = R[l.car], wait = l.box.filter((b) => b.p === null); if (r && p.hour) { l.from = r.from; l.fin = r.at; l.nd = r.nd; l.short = r.ok ? 0 : r.short; }
        for (let i = wait.length - 1, k = l.short; i >= 0 && k > 0; i--) { k -= wait[i].r; l.late++; }
        l.st = !l.n ? (l.off || l.eve || (x.acks && ('cut:' + l.car + ':' + x.day) in x.acks) ? 'none' : 'nofile') : !l.left ? 'done' : l.cut !== null && at >= l.cut ? 'over' : l.short ? 'risk' : l.held === l.left ? 'stuck' : l.cut === null ? 'nocut' : !r ? 'old' : !p.hour ? 'unk' : 'ok';
        if (l.st === 'over') l.late = l.left;
      });
    } else lanes.forEach((l) => { l.st = !l.n ? 'none' : l.left ? 'rest' : 'done'; });
    const sum = (k) => lanes.reduce((a, l) => a + l[k], 0), stuck = L.filter((o) => N.stage(o) === 'need'), ps = lanes.reduce((a, l) => a.concat(l.box.map((b) => b.p).filter((p) => p !== null && p >= 0)), []), cuts = lanes.map((l) => l.cut).filter((c) => c !== null);
    m.stuck = stuckOf(stuck); m.nStuck = stuck.length; m.k = { คลัง: 0, โลจิส: 0 }; m.stuck.forEach((g) => { m.k[g.w] = (m.k[g.w] || 0) + g.n; });
    ['n', 'ok', 'left', 'held', 'old', 'after'].forEach((k) => { m[k] = sum(k); }); m.last = lanes.reduce((a, l) => (l.last !== null && l.last > a ? l.last : a), -1);
    /* แกนเวลา: 8 โมงถึง 6 โมงเย็นเป็นอย่างน้อย ยืดตามเวลารถ ตามที่แพ็กจริง และตามเวลาตอนนี้ */
    const lo = Math.min(480, ...ps, ...cuts.map((c) => c - 60), ...(y ? [] : [m.at])), hi = Math.max(1080, ...ps, ...cuts, ...(y ? [] : [m.now])); m.t0 = Math.max(0, Math.floor(lo / 60) * 60); m.t1 = Math.min(DAY, Math.ceil(hi / 60) * 60); return m;
  }

  /** ประโยคเดียวที่ตอบว่าวันนี้เป็นยังไง เรื่องที่ต้องรีบที่สุดมาก่อน */
  function talk(m) {
    const by = (s) => m.lanes.filter((l) => l.st === s).sort((a, b) => (a.cut === null) - (b.cut === null) || a.cut - b.cut), sp = m.pace ? 'ทั้งทีมแพ็กได้ ' + nf(m.pace) + ' ใบต่อชั่วโมง ' : '', names = (l) => l.map((x) => x.car).join(', ').replace(/, ([^,]*)$/, ' และ $1');
    if (m.y) return !m.n ? { h: 'เมื่อวานไม่มีออเดอร์ในระบบ', p: '' } : { h: m.left ? 'เมื่อวานแพ็กได้ ' + nf(m.ok) + ' จาก ' + nf(m.n) + ' ออเดอร์' : 'เมื่อวานแพ็กครบ ' + nf(m.n) + ' ออเดอร์', p: [m.left ? 'ยังค้าง ' + nf(m.left) + ' ออเดอร์' : '', m.after ? nf(m.after) + ' ออเดอร์เสร็จหลังเวลารถ' : m.left ? '' : 'เสร็จก่อนเวลารถทุกคัน', m.last >= 0 && m.last < DAY ? 'ออเดอร์สุดท้าย ' + hm(m.last) : ''].filter(Boolean).join(' '), b: ['ดูออเดอร์เมื่อวาน', 'day'] };
    const first = m.lanes.filter((l) => l.cut !== null && l.cut > m.at).sort((a, b) => a.cut - b.cut)[0];
    if (!m.n) return { h: 'ยังไม่มีไฟล์งานของวันนี้', p: 'วางไฟล์แล้วทุกช่องจะขึ้นเอง' + (first ? ' รถคันแรก ' + hm(first.cut) : ''), b: ['วางไฟล์', 'files'] };
    const over = by('over'), risk = by('risk'), wait = by('nofile'), nocut = by('nocut');
    if (over.length) return { h: over[0].car + ' เลยเวลารถ ' + hm(over[0].cut) + ' ยังเหลือ ' + nf(over[0].left) + ' ออเดอร์', p: (over[1] ? names(over.slice(1)) + ' เลยเวลาแล้วเหมือนกัน ' : '') + 'เลื่อนวันส่ง หรือบอกโลจิสว่าจะไปรอบไหน', b: ['ดูออเดอร์ที่เหลือ', 'left:' + over[0].car] };
    if (risk.length) return { h: risk[0].car + ' อาจไม่ทันรถ ' + hm(risk[0].cut) + ' ราว ' + nf(risk[0].late) + ' ออเดอร์', p: sp + 'ต้องได้ ' + nf(m.need) + ' ถึงจะทันทุกคัน' + (risk[1] ? ' และ ' + risk[1].car + ' อาจไม่ทันอีก ' + nf(risk[1].late) : ''), b: ['ดูออเดอร์ที่เหลือ', 'left:' + risk[0].car] };
    if (!m.left) return wait.length ? { h: 'แพ็กครบทุกออเดอร์ที่มีตอนนี้', p: 'ยังไม่มีไฟล์ ' + names(wait) } : { h: 'แพ็กครบทั้ง ' + nf(m.ok) + ' ออเดอร์แล้ว', p: m.last >= 0 ? 'ออเดอร์สุดท้ายเสร็จ ' + hm(m.last) : '' };
    if (m.left === m.old) return { h: 'ค้างจากวันก่อน ' + nf(m.old) + ' ออเดอร์', p: 'แพ็กต่อ หรือเลื่อนวันส่งในหน้าออเดอร์', b: ['ดูออเดอร์ที่เหลือ', 'left'] };
    if (m.left === m.held) return { h: 'เหลือแต่ออเดอร์ที่ติดอยู่ ' + nf(m.left) + ' ออเดอร์', p: 'แก้เรื่องที่ติดก่อนถึงจะแพ็กต่อได้', b: ['ดูที่ติดอยู่', 'need'] };
    const ok = by('ok').sort((a, b) => (a.cut - a.fin) - (b.cut - b.fin))[0], rest = { h: 'เหลืออีก ' + nf(m.left) + ' ออเดอร์', p: (sp + (m.old ? 'ในนี้ค้างจากวันก่อน ' + nf(m.old) + ' ออเดอร์' : '')).trim(), b: ['ดูออเดอร์ที่เหลือ', 'left'] };
    if (!m.pace) return by('unk').length ? { h: 'เพิ่งเริ่มแพ็ก ยังบอกไม่ได้ว่าทันไหม', p: 'แพ็กได้ 5 ใบในหนึ่งชั่วโมงแล้วจะเริ่มคาดให้' } : rest;
    const held = by('stuck'), tail = m.old ? ' มีค้างจากวันก่อนอีก ' + nf(m.old) + ' ออเดอร์' : ''; if (!ok) return rest;
    if (held.length) return { h: 'ที่แพ็กได้ตอนนี้ทันรถทุกคัน', p: 'แต่ ' + held.map((l) => l.car + ' ติดอยู่ ' + nf(l.left) + ' ออเดอร์').join(' และ ') + ' ต้องมีคนแก้ก่อน' + tail, b: ['ดูที่ติดอยู่', 'need'] };
    return { h: wait.length || nocut.length || by('old').length ? 'งานที่มีตอนนี้ทันรถทุกคัน' : 'ทันรถทุกคัน ถ้าเร็วเท่านี้ต่อไป', p: 'คันที่เหลือเวลาน้อยสุดคือ ' + ok.car + ' ' + hm(ok.cut) + ' เผื่อไว้ ' + dur(ok.cut - ok.fin) + tail };
  }

  /** ผลของขนส่งนั้น · c = hot ต้องรีบ | dim ยังไม่รู้ | '' ปกติ · i = ไอคอน */
  function verdict(l, m) {
    const v = (c, i, t, s) => ({ c, i, t, s: s || '' });
    switch (l.st) {
      case 'none': return v('dim', 'tick', 'ไม่มีงาน');
      case 'nofile': return v('dim', 'up', 'ยังไม่มีไฟล์');
      case 'nocut': return v('hot', 'clock', 'ไม่มีเวลารถ', 'เลยบอกไม่ได้ว่าทันไหม');
      case 'done': return l.after ? v('hot', 'alert', 'ครบ ' + hm(l.last), 'หลังเวลารถ ' + nf(l.after)) : v('', 'tick', 'ครบแล้ว', l.last < 0 ? 'แพ็กไว้ก่อนวันนี้' : 'เสร็จ ' + hm(l.last));
      case 'over': return v('hot', 'alert', 'เลยเวลารถ', 'ยังเหลือ ' + nf(l.left));
      case 'stuck': return v('hot', 'alert', 'ติดอยู่ ' + nf(l.left), 'ต้องมีคนแก้ก่อน');
      case 'old': return v('hot', 'alert', 'ค้างจากวันก่อน', nf(l.left) + ' ออเดอร์');
      case 'rest': return v('hot', 'alert', 'ยังค้าง ' + nf(l.left), l.after ? 'หลังเวลารถ ' + nf(l.after) : '');
      case 'unk': return v('dim', 'clock', 'ยังบอกไม่ได้', 'เพิ่งเริ่มแพ็ก');
      case 'risk': return v('hot', 'alert', 'อาจไม่ทัน ' + nf(l.late), 'เสร็จราว ' + hm(l.fin));
      default: return v('', 'tick', 'ทัน', 'เผื่อ ' + dur(l.cut - l.fin));
    }
  }

  /**
   * ส่วนล่างของหน้า จากสมุดกะ ตารางกะ และส่งมอบด่วน · ไม่มีข้อมูล = null ไม่เดา ไม่ใส่ศูนย์แทน
   * x = {day, today, now, log, roster, list, picks: แถวจาก PickupDB | null} → {
   *   jst: {t: เวลาไฟล์ ms, rows: [[ชื่อ, รับแล้ว, รอรถ, ยังไม่แพ็ก, ยกเลิก]]} | null, own: [4 ช่องเดียวกัน], total: ยอดเดียวกับหน้าสรุปรายวัน,
   *   hist: [{d, n | null, miss | null = ยังไม่มีใครตอบ}] 14 วันก่อนวันนี้, ppl: {s: [[ชื่อกะ, คน]], n, os} | null, pick: {n, wait} | null, acc: {ym, pct, bad, orders, part} | null, fin: {t, open: [กะที่ยังไม่ปิด]} | null }
   */
  function side(x) {
    const K = G.DailyCore, S = G.ShiftLog, W = G.WmsShifts, log = x.log || {}, defs = (x.roster || {}).shiftDefs, e = K.of(log, x.day), erp = e && e.erp, of = (r) => C.dayOf(Date.parse(r.at)) === x.day, picks = (x.picks || []).filter((r) => r && !r.gone_at && of(r)), out = {};
    const own = K.own(x.list, picks, x.day, erp && erp.both), L = K.lines(e, own); out.own = [0, 1, 2, 3].map((i) => L.reduce((a, l) => a + l.v[i], 0)); out.total = K.total(e, own);
    const rows = erp ? Object.keys(erp.car).map((n) => [n || 'ไม่ระบุขนส่ง'].concat(erp.car[n].slice(0, 4))).sort((a, b) => b[1] + b[2] + b[3] - a[1] - a[2] - a[3]) : [], more = rows.splice(rows.length > 8 ? 7 : 8);
    if (more.length) rows.push(['อื่น ๆ ' + more.length + ' เจ้า'].concat([1, 2, 3, 4].map((i) => more.reduce((a, r) => a + r[i], 0)))); out.jst = erp ? { t: erp.t, n: erp.n, rows } : null;
    out.hist = []; for (let i = 14; i; i--) { const d = plus(x.today, -i), o = K.typed(log, d), q = S.missOf(log, d); out.hist.push({ d, n: o && o.orders > 0 ? o.orders : null, miss: q ? q.n : null }); }
    const b = x.roster && (x.roster.employees || []).length ? G.RosterCalc.dayBoard(x.roster, x.day) : null, ss = b ? W.order(defs, x.day).map((id) => b.shifts.find((s) => s.id === id)) : [];
    out.ppl = b ? { s: ss.map((s) => [s.def.name, s.n]), n: ss.reduce((a, s) => a + s.n, 0), os: ss.reduce((a, s) => a + s.osr + s.extra, 0), hol: b.hol } : null;
    out.pick = x.picks ? { n: picks.length, wait: G.PickupDB.waitOf(picks, x.now).length } : null;
    const acc = (ym) => { const r = S.errMonth(log, ym, defs, { today: x.today }); return r.accuracy === null ? null : { ym, pct: r.accuracy, bad: r.escaped - r.uncounted, orders: r.orders, part: r.partial }; }, ym = x.day.slice(0, 7); out.acc = acc(ym) || acc(plus(ym + '-01', -1).slice(0, 7));
    const d = x.day === x.today ? plus(x.today, -1) : x.day, ids = W.order(defs, d), done = ids.map((id) => [id, S.doneOf(log, d, id)]), l = done.filter((q) => q[1]).pop(); out.fin = l ? { t: l[1].time, open: done.filter((q) => !q[1]).map((q) => W.name(defs, d, q[0])) } : null; return out;
  }

  G.DashCore = { look, talk, verdict, side, stuckOf, minOf, nf, hm, dur, plus };
})(typeof window !== 'undefined' ? window : globalThis);
