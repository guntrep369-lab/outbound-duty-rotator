/**
 * @file ord-base.js — ของที่หน้าออเดอร์กับหน้าวางไฟล์ใช้ร่วมกัน: ต่อฐาน รับของใหม่เอง สิทธิ์ของแต่ละคน หน้าต่าง ข้อความแจ้ง
 *
 * OrdBase.open(x จาก TeamGate.ready, {change(ทำไม)}) → A
 *   ข้อมูล: A.db (ScanCore) · A.y (ScanSync) · A.ords / A.prints Map · A.pdfs · A.hist · A.view() ออเดอร์ทั้งหมด (OrdCore.build จำไว้จนกว่าข้อมูลเปลี่ยน)
 *   สิทธิ์: A.own คนในทีม · A.lead หัวหน้า / หัวหน้ากะ · A.can = {send วางไฟล์, best พิมพ์ใบ Best, bi, van, tell เลื่อน/ยกเลิก, pick ออกใบหยิบ, see เห็นข้อมูลลูกค้า, fix แก้ข้อมูลออเดอร์, act งานของคลัง, link คัดลอกลิงก์ให้เซลเช็กเอง}
 *   ทำงาน: A.run((api, rev) => …, ข้อความสำเร็จ) → ผล | null · A.emit(k, id, o) · A.toast(t, ย้อน, แดง) · A.copy(t, ข้อความ) · A.dlg(หัว, html, กว้าง) · A.shut() · A.sure(ปุ่ม, f)
 * ชื่อ ที่อยู่ลูกค้าอยู่ในแรมเท่านั้น ไม่จดลงเครื่อง (ScanBox.mem) · โลจิสอ่านตารางตรงไม่ได้ เลยถามฐานทุก 30 วินาที
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, D = G.document, $ = (id) => D.getElementById(id);
  const IC = {
    up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', find: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', print: '<path d="M7 9V3h10v6M7 18H4v-7h16v7h-3M7 15h10v6H7z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>',
    pin: '<path d="M9 3h6l-1 6 4 4H6l4-4-1-6ZM12 13v8"/>', chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  };
  const ic = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>', esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const btn = (a, t, x, c) => '<button type="button" class="btn ' + (c || 'sm') + '" data-a="' + a + '"' + (x || '') + '>' + t + '</button>';
  /** ฐานยังไม่มีส่วนนี้ (ยังไม่ได้เปิดใช้) */
  const none = (e) => /^(PGRST20|42883|42P01)/.test(String((e && e.code) || ''));

  async function open(x, o) {
    const own = x.role !== 'logis', M = own ? [] : G.TeamGate.menus(), has = (m) => own || M.includes(m), staff = ['head', 'lead', 'staff'].includes(x.role), demo = x.db.mode !== 'live';
    const A = { own, demo, role: x.role, head: x.role === 'head', lead: x.role === 'head' || x.role === 'lead', name: G.TeamGate.name(), ords: new Map(), prints: new Map(), pdfs: [], hist: [], clips: null, at: 0, ic, esc, btn, $, none };
    A.can = { send: own ? staff : has('send'), best: own ? staff : has('tag'), bi: own ? staff : has('tag'), van: own ? staff : has('truck'), tell: own ? A.lead : has('tell'), clip: own ? staff : has('clip'), act: own && staff, pick: own ? staff : has('pick'), link: own ? staff : has('stat') }; A.can.see = own || A.can.send || A.can.best || A.can.van; A.can.fix = A.can.see && (own ? staff : true); A.can.print = A.can.best || A.can.van;
    A.st = C.station('o-' + C.uid().slice(0, 12), 'หน้าออเดอร์'); A.api = G.ScanDB.open(x.db, undefined, demo ? { seed: () => G.ScanDemo.seed() } : {}); A.box = own ? null : A.api.account();

    let memo = null, first = true, miss = '';
    const extra = (d) => {
      if (d.full) { A.ords.clear(); A.prints.clear(); A.pdfs = []; A.hist = []; A.clips = null; }
      if (d.clips) { if (!A.clips) A.clips = new Map(); d.clips.forEach((r) => { if (r.off) A.clips.delete(r.k); else A.clips.set(r.k, r); }); }
      (d.ords || []).forEach((r) => A.ords.set(r.k, r)); (d.prints || []).forEach((r) => A.prints.set(r.k, r));
      (d.pdfs || []).forEach((f) => { A.pdfs = A.pdfs.filter((y) => y.id !== f.id); if (!f.gone) A.pdfs.push(f); }); (d.hist || []).slice().reverse().forEach((h) => { A.hist = [h].concat(A.hist.filter((y) => y.id !== h.id)); }); A.at = Date.now(); memo = null;
    };
    const more = (r) => ['ords', 'prints', 'pdfs', 'hist', 'clips'].some((k) => (r[k] || []).length > 0);
    A.y = await G.ScanSync.open({ api: Object.assign({}, A.api, { sync: async (rev, ev) => { try { const r = await A.api.osync(rev, ev); miss = ''; return r; } catch (e) { miss = none(e) ? 'none' : ''; throw e; } } }), box: G.ScanBox.mem(), poll: own ? 45000 : 30000, extra, more,
      change: (why) => { memo = null; if (first && A.y) first = A.y.st().rev === 0; if (A.y) o.change(why); }, refuse: (l) => A.toast(l[0].t + (l[0].s ? ' ' + l[0].s : ''), null, true) });
    A.db = A.y.db; A.now = A.y.now; A.today = () => C.dayOf(A.now()); A.conf = () => A.y.st().conf || {}; A.cartons = () => { const l = A.conf().cartons; return l && l.length ? l : C.CARTONS; }; A.notes = () => A.y.st().notes || [];
    A.view = () => memo || (memo = G.OrdCore.build({ db: A.db, ords: A.ords, prints: A.prints, pdfs: A.pdfs, notes: A.notes(), today: A.today(), own, cust: A.can.see, list: G.OrdItem.of(A).list })); A.stale = () => { memo = null; };
    A.ready = () => A.y.st().rev > 0 || A.at > 0; A.missing = () => miss === 'none';
    /** รถออกกี่โมง (ไม่ได้ตั้ง = ใช้เวลาตัดรอบ) → [{car, t, m: เหลือกี่นาที}] รถที่ออกก่อนขึ้นก่อน */
    A.cars = () => { const c = A.conf(), at = C.mins(C.hm(A.now())); return G.OrdCore.CARS.map((car) => { const t = (c.trucks || {})[car] || '', m = C.mins(t); return { car, t, cut: (c.cuts || {})[car] || '', eve: C.eve((c.cuts || {})[car], t), m: m === null ? null : m - at }; }); };
    A.order = () => A.cars().map((c, i) => [c.m === null ? 1e4 + i : c.m < 0 ? 5e3 + i : c.m, c.car]).sort((a, b) => a[0] - b[0]).map((c) => c[1]);

    /* ══ ทำงาน ══ */
    A.fail = (e) => (none(e) ? 'ฐานข้อมูลยังไม่ได้เปิดใช้หน้านี้ แจ้งหัวหน้า' : (e && e.message) || 'ทำไม่สำเร็จ ลองใหม่อีกครั้ง');
    A.run = async (f, ok) => { try { const r = await A.y.run(f); if (ok) A.toast(ok); return r || true; } catch (e) { A.toast(A.fail(e), null, true); return null; } };
    A.emit = (k, id, v) => C.emit(A.db, A.st, A.now(), k, id, v || {});
    /** ส่งคำสั่งให้ถึงฐานก่อนบอกว่าสำเร็จ */
    A.sent = async () => { await A.y.flush(); const s = A.y.st(); if (s.wait) { A.toast(s.net === 'auth' ? s.msg || 'ไม่มีสิทธิ์ทำรายการนี้' : 'ยังไม่ถึงระบบ เน็ตกลับมาแล้วส่งให้เอง อย่าเพิ่งปิดหน้านี้', null, true); return false; } return true; };

    /* ══ หน้าต่าง ข้อความ ══ */
    let tm = 0, undo = null;
    A.toast = (t, back, bad) => { const e = $('toast'); undo = back || null; clearTimeout(tm); e.hidden = false; e.className = 'toast' + (bad ? ' bad' : ''); e.setAttribute('role', bad ? 'alert' : 'status'); e.innerHTML = '<span>' + esc(t) + '</span>' + (back ? '<button type="button" data-a="undo">ย้อน</button>' : ''); tm = setTimeout(() => { e.hidden = true; undo = null; }, back || bad ? 8000 : 4500); };
    A.undo = () => { const f = undo; undo = null; $('toast').hidden = true; if (f) f(); };
    A.copy = async (t, ok) => {
      try { await G.navigator.clipboard.writeText(t); } catch (e) { const a = D.createElement('textarea'), h = $('dlg').open ? $('dlg') : D.body; a.value = t; a.style.cssText = 'position:fixed;opacity:0'; h.append(a); a.select(); try { D.execCommand('copy'); } catch (x2) { A.toast('คัดลอกไม่ได้ ลองกดค้างที่ข้อความแทน', null, true); a.remove(); return false; } a.remove(); }
      A.toast(ok || 'คัดลอกแล้ว วางในแชทได้เลย'); return true;
    };
    A.dlg = (t, h, wide) => { const e = $('dlg'); e.className = wide ? 'wide' : ''; e.innerHTML = '<div class="h"><h2>' + t + '</h2><button type="button" class="x" data-a="dx" aria-label="ปิด">' + ic('x') + '</button></div><div class="b">' + h + '</div>'; if (!e.open) e.showModal(); };
    A.shut = () => { if ($('dlg').open) $('dlg').close(); };
    /** กดครั้งแรกถามในปุ่มเดิม กดอีกครั้งถึงทำ */
    A.sure = (b, f) => { if (b.dataset.on) { clearTimeout(+b.dataset.tm); delete b.dataset.on; f(); return; } const t = b.innerHTML; b.dataset.on = 1; b.textContent = 'กดอีกครั้งเพื่อยืนยัน'; b.dataset.tm = setTimeout(() => { if (b.isConnected && b.dataset.on) { delete b.dataset.on; b.innerHTML = t; } }, 4000); };
    /* วาดเฉพาะส่วนที่เปลี่ยน: ของใหม่เข้ามาตอนคนกำลังพิมพ์ ช่องไม่หลุด */
    const drawn = {}; A.put = (id, h) => { if (drawn[id] === h) return false; drawn[id] = h; $(id).innerHTML = h; return true; }; A.redo = (id) => { delete drawn[id]; };
    A.state = () => {
      const s = A.y.st(), e = $('o-state'); if (!e) return; const n = s.wait ? ' · รอส่ง ' + s.wait : ''; const v = s.net === 'on' ? ['ok', 'ข้อมูลเมื่อ ' + C.hm(A.at || A.now()) + n] : s.net === 'auth' ? ['bad', 'เข้าไม่ได้ ล็อกอินใหม่'] : ['warn', (s.msg || 'เน็ตหลุด') + n];
      e.className = 'od-state ' + v[0]; e.textContent = v[1];
    };
    G.addEventListener('beforeunload', (e) => { if (A.y.st().wait) { e.preventDefault(); e.returnValue = ''; } }); G.addEventListener('online', () => A.y.flush()); D.addEventListener('visibilitychange', () => { if (!D.hidden) A.y.flush(); });
    $('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) A.shut(); });
    return A;
  }

  G.OrdBase = { open, ic, esc, btn };
})(window);
