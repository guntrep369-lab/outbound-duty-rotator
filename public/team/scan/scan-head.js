/**
 * @file scan-head.js — ตั้งค่า · ประวัติใบ + วิดีโอ · จับคู่บาร์โค้ด (ของหน้ายิงตรวจ)
 *
 * ดูงานทั้งวัน หาออเดอร์ เลื่อน ยกเลิก วางไฟล์ อยู่หน้าออเดอร์ (../orders/) กับหน้าวางไฟล์ (../files/)
 * ทุกคนดูประวัติใบได้ · ยกเลิก เลื่อน กลับมาส่ง ตรวจใหม่ จับคู่บาร์โค้ด = หัวหน้า / หัวหน้ากะ · เวลารถ ขนาดกล่อง วันเก็บข้อมูล ลิงก์ให้คนนอก = หน้าตั้งค่า (../setup/)
 * ไม่มีตัวเลขแยกรายคน — ประวัติใบบอกชื่อเครื่อง ไม่จัดอันดับใคร
 * ScanHead.create(A) → {paint(หน้า), act(ชื่อ, ปุ่ม), submit(ฟอร์ม), story(ใบ), match(บาร์โค้ด), told(สถานะ) → [เรื่องที่โลจิสแจ้ง]}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, V = G.ScanView, esc = V.esc;
  const tag = (c, t) => '<span class="sc-tag ' + c + '">' + t + '</span>', code = (s) => '<span class="sc-code">' + esc(s) + '</span>';

  function create(A) {
    const D = G.document, $ = A.$, btn = (act, t, x, c) => '<button type="button" class="btn sm' + (c ? ' ' + c : '') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>';
    let urls = [], sid = '';
    const db = () => A.db, names = (list) => list.map((i) => V.sku(i.s, ' ') + esc(V.nm(db(), i.s)) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '')).join(' · ');
    /** วาดเมื่อเปลี่ยนจริง — ช่องที่กำลังกด / เลื่อนอยู่ไม่กระโดด */
    const put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };

    /** เรื่องที่โลจิสแจ้ง ตอนนี้เป็นอย่างไร (ต้องดึงกล่อง · รอเรารับ …) */
    const told = (s) => (A.y.st().notes || []).filter((n) => n.fin !== 'new' && C.noteNow(n, (id) => C.byId(db(), id)) === s);

    /* ══ ตั้งค่า ══ */
    function setup() {
      const bad = A.y.st().bad, snd = G.ScanSnd.get(), c = A.cam.st(), opt = (l, v, f) => l.map((x) => '<option value="' + esc(x) + '"' + (String(x) === String(v) ? ' selected' : '') + '>' + f(x) + '</option>').join(''), z = G.ScanCam.room(c.conf.h, 100, c.conf.keep), chk = (id, on, t, s) => '<label class="sc-ck"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span></label>';
      put('s-me', '<h3>เครื่องนี้</h3><div class="pad"><div class="sc-row"><span>ชื่อเครื่อง <b>' + esc(A.st.name) + '</b></span>' + btn('stn', 'เปลี่ยน') + '</div>' + chk('s-snd', snd.snd, 'เสียงตอนยิงถูก', 'เสียงเตือนตอนผิดดังเสมอ') + chk('s-vox', snd.vox, 'เสียงพูด', G.ScanSnd.talks() ? '' : 'เครื่องนี้ยังไม่มีเสียงพูด ต่อเน็ตแล้วเปิดหน้านี้ใหม่') + (G.ScanDev.small() || G.ScanDev.gun() ? chk('s-gun', G.ScanDev.gun(), 'ใช้ยิงอย่างเดียว', 'เปิดแอปแล้วเข้าหน้ายิงเลย ไม่มีเมนูอื่น') : '') + '<div class="sc-row">' + btn('try', 'ลองเสียงเตือน') + btn('check', 'เช็กเครื่องนี้') + '</div>' + (G.ScanDev.gun() ? '<div class="sc-row"><span>บัญชี <b>' + esc(A.name) + '</b></span>' + btn('bye', 'ออกจากระบบ') + '</div>' : '') + (bad ? '<p class="warn">ส่งไม่ขึ้น ' + bad + ' รายการ เก็บไว้ในเครื่อง ' + btn('bads', 'คัดลอกส่งคนดูแลระบบ') + '</p>' : '') + '</div>');
      put('s-cam', '<h3>วิดีโอโต๊ะแพ็ก</h3><div class="pad">' + chk('s-con', c.conf.on, 'อัดวิดีโอที่เครื่องนี้', 'อัดเองทีละใบ ไม่อัดเสียง เก็บในคอมเครื่องนี้เท่านั้น') + (!c.conf.on ? '' :
        (c.src === 'real' && c.devs.length > 1 ? '<label class="sc-f">กล้อง<select class="inp" id="s-dev">' + c.devs.map((d, i) => '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === c.conf.dev ? ' selected' : '') + '>' + esc(d.label || 'กล้อง ' + (i + 1)) + '</option>').join('') + '</select></label>' : '') +
        '<label class="sc-f">ความชัด<select class="inp" id="s-h">' + opt([720, 1080], c.conf.h, (x) => (x === 720 ? '720p ประหยัดที่' : '1080p ตัวหนังสือเล็กชัดกว่า')) + '</select></label><label class="sc-f">เก็บกี่วัน<select class="inp" id="s-keep">' + opt([30, 45, 60, 90, 120], c.conf.keep, (x) => x + ' วัน แล้วลบเอง') + '</select></label>' +
        '<div class="sc-row"><span>เก็บที่ <b>' + (c.dir ? esc(c.dir) : 'ยังไม่ได้เลือก') + '</b></span>' + btn('dir', c.dir ? 'เปลี่ยน' : 'เลือกโฟลเดอร์', '', c.dir ? '' : 'pri') + '</div>' + (c.warn ? '<p class="bad">' + esc(c.warn) + '</p>' : '<p class="ok">พร้อมอัด</p>') +
        '<p class="muted">วันละ 100 ใบ ใช้ที่ราว ' + z.day.toFixed(1) + ' GB ครบ ' + c.conf.keep + ' วันต้องมีที่ว่าง ' + Math.ceil(z.all) + ' GB · ลบเฉพาะไฟล์วิดีโอที่หน้านี้สร้าง · ตั้งกล้องเหนือโต๊ะ ส่องลงกล่อง ไม่ต้องเห็นหน้าคน</p>') + '</div>');
      const maps = A.y.st().bars.filter((b) => b.sku); $('s-head').hidden = !A.head; $('s-maps').hidden = !A.lead;
      if (A.head) put('s-head', '<h3>ของทั้งทีม</h3><div class="pad"><p class="muted">เวลาตัดรอบ เวลารถ ขนาดกล่อง และลิงก์ให้ 3PL กับโลจิส ตั้งที่หน้าตั้งค่า</p><div class="sc-row"><a class="btn sm" href="../setup/' + (A.demo ? '?team=demo' : '') + '#ship">ตั้งค่างานส่งของ</a><a class="btn sm" href="../setup/' + (A.demo ? '?team=demo' : '') + '#link">ลิงก์ให้คนนอก</a></div></div>');
      put('s-maps', '<h3>บาร์โค้ดที่จับคู่แล้ว <b>' + maps.length + '</b></h3>' + (maps.map((b) => '<div class="sc-rw">' + code(b.code) + '<span class="tx">' + V.sku(b.sku, ' ') + esc(V.nm(db(), b.sku)) + '</span><span class="r">' + btn('unmatch', 'เลิกจับคู่', ' data-code="' + esc(b.code) + '"') + '</span></div>').join('') || '<p class="muted pad">ยังไม่มี ปกติบาร์โค้ดบนสินค้า = รหัสสินค้า ไม่ต้องจับคู่</p>'));
    }

    /* ══ จับคู่บาร์โค้ด ══ */
    function match(c) {
      const b = A.y.st().bars.find((x) => x.code === c), u = (b && b.label && C.byId(db(), b.label)) || C.cur(db(), A.st), first = u ? u.items.map((i) => i.s) : [];
      const list = (s) => { s = C.up(s); const a = Object.keys(db().P).filter((k) => !s || k.includes(s) || C.up(db().P[k].n).includes(s)).sort((x, y) => first.includes(y) - first.includes(x) || (db().P[x].n < db().P[y].n ? -1 : 1)); return a.slice(0, 40).map((k) => '<button type="button" class="sc-it" data-act="domatch" data-code="' + esc(c) + '" data-k="' + esc(k) + '"><span class="sc-gl">' + V.glyph(db(), k) + '</span><span>' + esc(V.nm(db(), k)) + '<small class="sc-code">' + esc(V.cd(k)) + '</small></span>' + (first.includes(k) ? tag('cu', 'อยู่ในใบที่ยิงเจอ') : '') + '</button>').join('') || '<p class="muted">ไม่พบสินค้านี้ในไฟล์ที่เคยโหลด</p>'; };
      A.dlg('บาร์โค้ด ' + code(c) + ' คือสินค้าตัวไหน', '<input class="inp" id="m-q" type="search" data-typed autocomplete="off" placeholder="ชื่อหรือรหัสสินค้า" aria-label="ค้นหาสินค้า"><div class="sc-list" id="m-list">' + list('') + '</div>', true);
      $('m-q').oninput = () => { $('m-list').innerHTML = list($('m-q').value); };
    }

    /* ══ ประวัติใบ + วิดีโอ ══ */
    function closed() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; sid = ''; }
    async function story(id) {
      closed(); sid = id; const loc = C.byId(db(), id); A.dlg(code(loc ? loc.code : id), '<p class="muted">กำลังเปิด…</p>', true);
      let r, off = false; try { r = await A.api.story(id); } catch (e) { off = true; r = { label: loc, ev: db().ev.filter((e) => e.l === id) }; }
      if (sid !== id) return; const u = (r.label && !off && !A.y.st().wait && C.mk(r.label)) || loc || (r.label && C.mk(r.label));      /* เพิ่งเปิดหน้า: ที่จำไว้ในเครื่องอาจเก่ากว่าฐาน */ if (!u) { A.dlg('ไม่พบใบนี้', '<p>เช็กเลขอีกครั้ง หรือใบนี้ยังไม่อยู่ในไฟล์ที่โหลด</p>'); return; }
      const have = new Set(r.ev.map((e) => e.id)), ev = r.ev.concat(db().ev.filter((e) => e.l === id && !have.has(e.id))).sort((a, b) => C.ms(a.t) - C.ms(b.t)), clips = ev.filter((e) => e.k === 'clip' && e.x && e.x.f), seen = [];
      const show = []; for (const e of clips) { if (seen.includes(e.x.f)) continue; seen.push(e.x.f); const url = await A.cam.file(e.x); if (url) urls.push(url); show.push({ x: e.x, sn: e.sn, st: e.st, url }); } A.cam.mem(id).forEach((c) => show.push({ x: c, sn: A.st.name, st: A.st.id, url: c.url, mem: true }));
      if (sid !== id) { return; }
      const at = (c, e) => (C.ms(e.t) - c.x.b) / 1000, mm = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'), what = (e) => V.what(e) + (e.s && e.k !== 'nolabel' ? ' ' + esc(e.k === 'unknown' ? e.s : V.nm(db(), e.s)) : '');
      const vid = show.map((c) => c.url ? '<div class="sc-clip"><video controls playsinline preload="metadata" src="' + c.url + '"></video><div class="mk">' + ev.filter((e) => e.st === c.st && !['clip', 'close'].includes(e.k) && at(c, e) >= -3 && at(c, e) <= c.x.s + 1).map((e) => '<button type="button" class="' + (C.BAD.includes(e.k) ? 'bad' : e.k === 'done' ? 'ok' : '') + '" data-act="seek" data-t="' + Math.max(0, at(c, e) - 1).toFixed(1) + '"><time>' + mm(Math.max(0, at(c, e))) + '</time>' + what(e) + '</button>').join('') + '</div><p class="muted">' + code(c.x.f) + ' ' + mm(c.x.s) + ' นาที ' + (c.mem ? '<b class="bad">ยังไม่ได้ลงโฟลเดอร์</b>' : '') + ' <a class="sc-lk" href="' + c.url + '" download="' + esc(c.x.f) + '">บันทึกไฟล์</a></p></div>' :
        '<div class="sc-strip"><span>วิดีโอ ' + mm(c.x.s) + ' นาที อยู่ที่คอม <b>' + esc(c.sn) + '</b><small class="sc-code">' + esc(c.x.d + ' / ' + c.x.f) + '</small></span>' + (A.can ? '<a class="btn sm" href="../orders/' + (A.demo ? '?team=demo' : '') + '#find=' + encodeURIComponent(u.so || u.code) + '">ขอคลิป</a>' : '') + '</div>').join('');
      const line = []; ev.forEach((e) => { const l = line[line.length - 1]; if (e.k === 'clip' || e.k === 'close') return; if (e.k === 'ok' && !e.no && l && l.k === 'ok' && !l.no && l.s === e.s && l.st === e.st) { l.n = (l.n || 1) + (e.n || 1); return; } line.push(Object.assign({}, e)); });
      const s = V.status(u), did = ' data-id="' + esc(id) + '"', known = !!loc;
      A.dlg(code(u.code) + ' ' + tag(s[0], s[1]), vid + '<p>' + esc([u.car, u.truck, u.so, u.lab].filter(Boolean).join(' ')) + ' · ' + names(u.items) + (u.carton ? ' · กล่อง ' + esc(u.carton) : '') + (u.note ? '<br>' + esc(u.note) : '') + (u.late_min ? '<br><b class="warn">เข้าระบบ ' + C.hm(u.in_at) + ' หลังตัดรอบ ' + u.late_min + ' นาที</b>' : '') + '</p>' + (off ? '<p class="sc-warn">เน็ตหลุด เห็นเฉพาะที่เครื่องนี้ทำ</p>' : '') +
        (line.length ? '<ul class="sc-tl">' + line.map((e) => { const x = e.x || {}; return '<li class="' + (e.no ? 'no' : '') + '"><time>' + (C.dayOf(e.t) === A.today() ? '' : C.dm(C.dayOf(e.t)) + ' ') + C.hm(e.t) + '</time><span class="sn">' + esc(e.sn || (x.src === 'file' ? 'จากไฟล์' : x.src === 'edit' ? 'แก้ที่หน้าออเดอร์' : '')) + '</span><span class="' + (C.BAD.includes(e.k) ? 'bad' : e.k === 'done' && !e.no ? 'ok' : '') + '">' + what(e) + (e.n > 1 && e.k !== 'newbox' ? ' ' + e.n + ' ชิ้น' : '') + (x.want ? ' ต้อง ' + esc(V.nm(db(), x.want)) : '') + (x.c ? ' ' + esc(x.c) : '') + (x.why ? ' ' + esc(x.why) : '') + (x.to ? ' ไป ' + C.dm(x.to) : '') + (x.typed ? ' (พิมพ์เลข)' : '') + (e.no ? ' ไม่นับ: ' + (V.NO[e.no] || e.no) : '') + '</span></li>'; }).join('') + '</ul>' : off ? '' : '<p class="muted">ยังไม่มีการยิง</p>') +
        (A.lead && known ? '<div class="sc-row">' + (C.dead(u) ? btn('restore', u.re ? 'ส่งใบนี้' : 'กลับมาส่ง', did) + (u.re ? btn('cancel', 'ไม่ส่ง', did) : '') : btn('cancel', 'ยกเลิก', did) + btn('post', 'เลื่อนส่ง', did)) + (C.dead(u) || (!u.at && !C.have(u)) ? '' : btn('reset', 'ให้ตรวจใหม่', did)) + '</div>' : '') +
        (A.lead && (u.so || u.code) ? '<div class="sc-row"><a class="btn sm" href="../shiftlog/' + (A.demo ? '?team=demo' : '') + '#err=' + encodeURIComponent(u.so || u.code) + '">ลูกค้าได้ของผิด จดลงสมุดกะ</a></div>' : ''), true);
      $('sc-dlg').querySelectorAll('video').forEach(G.ScanClip.fix);
    }

    const lead = (k) => (b) => A.sure(b, () => { A.emit(k, b.dataset.id); if ($('sc-dlg').open) story(b.dataset.id); });
    const ACT = {
      pulled: (b) => { A.emit('pulled', b.dataset.id); A.toast('จดแล้ว'); }, reset: lead('reset'), keep: lead('keep'), cancel: lead('set-cancel'), restore: lead('restore'),
      post: (b) => { const id = b.dataset.id, u = C.byId(db(), id); A.dlg('เลื่อนส่ง ' + code(u ? u.code : id), '<form id="p-form" data-id="' + esc(id) + '"><label class="sc-f">ส่งวันไหน<input class="inp" type="date" id="p-to" data-typed min="' + A.today() + '"></label><p class="muted">ยังไม่รู้วัน เว้นว่างได้ · ถึงวันแล้วใบกลับมาตรวจได้เอง</p><div class="sc-row"><button class="btn pri">เลื่อนส่ง</button></div></form>'); },
      match: (b) => match(b.dataset.code), skip: (b) => A.run((api, rev) => api.match(b.dataset.code, '', rev), 'เก็บแล้ว'), unmatch: (b) => A.sure(b, () => A.run((api, rev) => api.match(b.dataset.code, '', rev), 'เลิกจับคู่แล้ว')),
      domatch: async (b) => { b.disabled = true; if (await A.run((api, rev) => api.match(b.dataset.code, b.dataset.k, rev), 'จับคู่แล้ว ยิงใหม่ได้เลย')) A.close(); else b.disabled = false; },
      seek: (b) => { const v = b.closest('.sc-clip').querySelector('video'); v.currentTime = +b.dataset.t; v.play().catch(() => {}); },
      try: () => { G.ScanSnd.play('bad'); G.ScanSnd.say('ผิดไซซ์'); }, dir: () => A.cam.pick(), bads: async () => A.copy(JSON.stringify(await A.box.bads())),
    };
    function submit(f) {
      if (f.id === 'p-form') { const id = f.dataset.id, to = $('p-to').value; A.emit('set-post', id, to ? { x: { to } } : {}); story(id); }
    }
    D.addEventListener('change', (e) => { const i = e.target.id, v = e.target.value, on = e.target.checked; if (i === 's-snd') G.ScanSnd.set({ snd: on }); else if (i === 's-vox') G.ScanSnd.set({ vox: on }); else if (i === 's-gun') { G.ScanDev.setGun(on); A.paint(); A.toast(on ? 'ครั้งหน้าเปิดแอปแล้วเข้าหน้ายิงเลย' : 'กลับมามีเมนูตามปกติ'); } else if (i === 's-h') A.cam.set({ h: +v }); else if (i === 's-dev') A.cam.set({ dev: v }); else if (i === 's-keep') A.cam.set({ keep: +v }); else if (i === 's-con') { A.cam.set({ on }); if (on) A.cam.start(A.demo ? 'demo' : 'real'); } });

    return { match, story, closed, submit, told,
      act: (k, b) => { if (ACT[k]) ACT[k](b); },
      paint: (v) => { if (v === 'set') setup(); } };
  }
  G.ScanHead = { create };
})(window);
