/**
 * @file scan-app.js — หน้ายิงตรวจสินค้า: ต่อทุกอย่างเข้าด้วยกัน (จอยิง กล่องถาม แถบเตือน กล้อง)
 *
 * ลำดับตอนยิง: ScanKey → ScanCore.scan → ScanSnd เสียง → ScanCam ฟังเหตุการณ์ → ScanView วาดจอ → ScanSync ส่งขึ้นฐานเอง
 * ตั้งค่า / ประวัติใบ อยู่ใน scan-head.js · แป้นพิมพ์แทนการยิงอยู่ใน scan-pad.js · ดูงานทั้งวันกับวางไฟล์อยู่หน้า ../orders/ กับ ../files/ · ใบหยิบอยู่หน้า ../pick/
 * แท็บ ตรวจ กับ แยกช่อง คือจอยิงเดียวกัน (A.view = scan) ต่างกันที่ A.st.mode
 * เครื่องที่ใช้ยิงอย่างเดียว (PDA) มีแค่จอตรวจ: ไม่มีหัวหน้าเพจกับแท็บ หน้าที่นาน ๆ ใช้ทีอยู่หลังปุ่ม ตั้งค่า ปุ่มเดียว (askTools)
 * ในเครื่อง: wms:team:scan:stn {id, name} ชื่อเครื่อง · IndexedDB wms-team-scan:<เครื่อง> คิวค้างส่ง + ใบล่าสุด + ใบไหนอยู่ช่องไหน + โฟลเดอร์วิดีโอ
 */
(function (G) {
  'use strict';

  const D = G.document, C = G.ScanCore, V = G.ScanView, Snd = G.ScanSnd, esc = V.esc;
  const $ = (id) => D.getElementById(id), root = D.documentElement;
  const STN = 'wms:team:scan:stn', PDA = /^PDA(?![a-z])/i, NAMES = ['โต๊ะ 1', 'โต๊ะ 2', 'โต๊ะ 3', 'PDA 1', 'PDA 2', 'PDA 3'], WHY = ['ของหมด', 'หาของไม่เจอ', 'ของชำรุด', 'ป้ายอ่านไม่ออก', 'รอหัวหน้า', 'ไปพัก'];
  const VIEWS = ['scan', 'test', 'set'], CARS = ['KEX', 'Best', 'Business Idea', 'รถบริษัท'];
  const A = { view: '', tab: '', role: '', name: '', db: null, st: null, y: null, cam: null, demo: false, can: false, lead: false, head: false, api: null, send: null, CARS, $, esc };
  const Dev = G.ScanDev; let chk = null, checking = false, safe = false, met = false;      // met = รู้แล้วว่าต่อเน็ตได้หรือไม่ได้
  let pop = '', fade = 0, peek = false, mine = true, notes = [], bag = [], reader = null, head = null, pad = null, lastSay = '', tests = [], shelved = '';

  /* ══ เล็ก ๆ ══ */
  A.now = () => (A.y ? A.y.now() : Date.now());
  A.today = () => C.dayOf(A.now());
  /** วาดเฉพาะตอนเปลี่ยนจริง */
  const put = (id, h) => { const e = $(id); if (e.shown === h) return false; e.shown = h; e.innerHTML = h; return true; };
  /* นิ้วกดปุ่มค้างอยู่ห้ามวาดทับ ไม่งั้นปุ่มถูกเปลี่ยนตัวก่อนปล่อยนิ้ว การกดหาย · ผลยิงวาดทันทีเสมอ */
  let held = 0, late = false;
  const letGo = () => { if (!held) return; clearTimeout(held); held = setTimeout(() => { held = 0; if (late) A.paint(); }, 0); };
  A.toast = function (t, bad) { const e = $('sc-toast'); e.textContent = t; e.className = 'sc-toast on' + (bad ? ' bad' : ''); clearTimeout(e.tm); e.tm = setTimeout(() => { e.className = 'sc-toast'; }, bad ? 6000 : 3000); };
  A.dlg = function (title, html, wide) { const d = $('sc-dlg'); d.className = 'sc-dlg' + (wide ? ' wide' : ''); d.innerHTML = '<div class="sc-dh"><h2 id="sc-dt">' + title + '</h2><button type="button" class="sc-x" data-close aria-label="ปิด">✕</button></div><div class="sc-din">' + html + '</div>'; if (!d.open) d.showModal(); return d; };
  A.close = function () { const d = $('sc-dlg'); if (d.open) d.close(); };
  /** ปุ่มที่ย้อนไม่ได้: กดครั้งแรกเปลี่ยนเป็นคำถาม กดซ้ำใน 4 วิ ถึงทำ */
  A.sure = function (b, f) {
    if (b.dataset.sure) { clearTimeout(b.tm); delete b.dataset.sure; f(); return; }
    const was = b.innerHTML; b.dataset.sure = '1'; b.textContent = 'กดอีกครั้งเพื่อยืนยัน'; b.tm = setTimeout(() => { delete b.dataset.sure; b.innerHTML = was; }, 4000);
  };
  /** รถขนส่งมารับ · รถบริษัทออกจากคลัง */
  A.when = (car) => (car === 'รถบริษัท' ? 'รถออก' : 'รถมา');
  A.emit = function (k, id, o) { const e = C.emit(A.db, A.st, A.now(), k, id, o); A.paint(); return e; };
  A.run = async function (f, ok) { try { const r = await A.y.run(f); if (ok) A.toast(ok); return r || true; } catch (e) { A.toast(e.message || 'ทำไม่สำเร็จ', true); return null; } };
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(G.localStorage.getItem(k) || 'null'); G.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } return null; };

  /* ══ ยิง ══ */
  const here = () => (A.st.mode === 'wall' ? 'wall' : 'scan'), ORD = () => '../orders/' + G.TeamGate.q();
  let via = false;      // เปิดมาดูประวัติใบจากหน้าออเดอร์: ปิดแล้วกลับไปที่เดิม
  /** ใบไหนอยู่ช่องไหน จำไว้ในเครื่อง — รีเฟรชหรือไฟดับแล้วผนังยังเหมือนเดิม */
  function shelve() { const w = { mode: A.st.mode, slots: C.shelf(A.st) }, s = JSON.stringify(w); if (s === shelved) return; shelved = s; A.box.set('wall', w).catch(() => {}); }
  function busy() { const v = A.st.view || {}; return !!(A.st.wall.some(Boolean) && A.st.mode === 'wall' || A.st.cur || A.st.lock || A.st.ask || A.st.hand.length || v.k === 'done' || v.k === 'warn'); }
  function react(r) {
    shelve(); lamp.hit();
    if (A.cam) A.cam.feed(bag.splice(0), A.st); else bag = [];
    if (r.stop || !A.st.lock) Snd.hush();
    Snd.play(r.sound, r.step); Snd.say(r.say);
    if (r.loop) Snd.siren(() => !!A.st.lock && mine);
    clearTimeout(fade); const v = r.view;
    if (v && v.k === 'warn') fade = setTimeout(() => { if (A.st.view === v) { A.st.view = C.base(A.db, A.st); A.paint(); } }, v.take || v.code ? 20000 : 7000);
    pop = r.sound; peek = false; A.paint(true); pop = '';
    const t = v ? v.t + (v.s ? ' ' + v.s : '') : ''; if (t && t !== lastSay) { lastSay = t; $('sc-live').textContent = t; }
    return r;
  }
  A.scan = function (code) { if (!mine || !A.can) return null; return react(C.scan(A.db, A.st, code, A.now())); };
  /** พิมพ์เลขเอง (บาร์โค้ดขาด / เลอะ) — จดไว้ในประวัติว่าไม่ได้ยิง */
  function byHand(f) { A.st.typed = true; try { return f(); } finally { A.st.typed = false; } }
  A.typed = (code) => byHand(() => A.scan(code));
  function onCode(code, info) {
    if (A.view === 'test') { tests.unshift(Object.assign({ code }, info)); tests = tests.slice(0, 30); Snd.play('ok', 0); drawTest(); return; }
    const d = $('sc-dlg');
    if (d.open) { if (pad.eat(code)) return; if (!pad.on() && d.querySelector('[data-typed],[data-why],[data-stn],[data-many]')) { Snd.play('warn'); return; } A.close(); }
    if (A.view !== 'scan') A.go(here());                                          // เปิดหน้าอื่นค้างไว้แล้วมีคนยิง → กลับมาจอยิงให้เอง
    A.scan(code);
  }

  /** เรื่องที่ฐานไม่นับ ค้างไว้จนกดรับทราบ แม้ปิดหน้าไปแล้ว */
  const keep = () => A.box.set('notes', notes).catch(() => {});

  /* ══ จอ ══ */
  function strips() {
    const s = A.y.st(), c = A.cam.st(), out = [];
    if (!mine) out.push(['bad', 'หน้ายิงของเครื่องนี้เปิดอยู่ในแท็บอื่น', '<button type="button" class="btn sm" data-act="here">ใช้แท็บนี้</button>']);
    if (s.net === 'auth') out.push(['bad', 'หลุดจากระบบ ' + (s.wait ? 'ค้างส่ง ' + s.wait + ' ของยังอยู่ในเครื่อง' : ''), '<a class="btn sm" href="../' + (G.TeamGate.q() || '?') + (G.TeamGate.q() ? '&' : '') + 'next=scan">ล็อกอินใหม่</a>']);
    else if (s.msg) out.push(['warn', esc(s.msg), '']);
    if (s.net === 'off' && !s.rev) out.push(['warn', 'ต่อเน็ตไม่ได้ เครื่องนี้ยังไม่มีรายการใบ', '']);
    if (A.view === 'scan' && A.can) {
      if (!Snd.ready()) out.push(['warn', 'เสียงยังไม่เปิด', '<button type="button" class="btn sm" data-act="wake">แตะเพื่อเปิดเสียง</button>']);
      if (A.send && A.send.need()) out.push(['warn', 'มีคนขอคลิปจากคอมนี้', '<button type="button" class="btn sm" data-act="clipdir">' + (c.disk === 'none' ? 'เลือกโฟลเดอร์วิดีโอ' : 'อนุญาตโฟลเดอร์') + '</button>']);
      else if (c.warn) out.push(['warn', 'ไม่ได้อัดวิดีโอ: ' + esc(c.warn), '<button type="button" class="btn sm" data-act="camfix">' + (!c.src ? 'เปิดกล้อง' : c.disk === 'ask' ? 'อนุญาต' : 'เลือกโฟลเดอร์') + '</button>']);
    }
    /* แถบแดงชั่วโมงแรก หลังจากนั้นอยู่ในแท็บติดอยู่ของหน้าออเดอร์ */
    const pl = A.can ? pulls().filter((n) => A.now() - C.ms(n.at) < 36e5) : []; if (pl.length) out.push(['bad', 'โลจิสเพิ่งแจ้งหยุด <b class="sc-code">' + pl.slice(0, 3).map((n) => esc(n.c)).join(', ') + '</b>' + (pl.length > 3 ? ' และอีก ' + (pl.length - 3) : '') + ' <b>ดึงกล่องออก</b>', Dev.gun() ? '' : '<a class="btn sm" href="' + ORD() + '#need">ดู</a>']);
    notes.slice(0, 3).forEach((n, i) => out.push([n.bad ? 'bad' : 'warn', '<b class="sc-code">' + esc(C.say(n.id)) + '</b> ไม่ถูกนับ ' + esc(n.t) + (n.s ? ' <b>' + esc(n.s) + '</b>' : ''), '<button type="button" class="btn sm" data-act="ack" data-i="' + i + '">รับทราบ</button>']));
    put('sc-strips', out.map((x) => '<div class="sc-strip ' + x[0] + '"><span>' + x[1] + '</span>' + x[2] + '</div>').join(''));
  }
  /** โลจิสแจ้งหยุดใบที่แพ็กไปแล้ว ยังไม่มีใครดึงกล่อง */
  const pulls = () => head.told('pull');
  function netText() { const s = A.y.st(); return !met && s.net === 'on' ? ['warn', 'กำลังต่อเน็ต'] : s.net === 'auth' ? ['bad', 'ต้องล็อกอินใหม่'] : s.net === 'off' ? ['warn', s.wait ? 'เน็ตหลุด ค้างส่ง ' + s.wait : 'เน็ตหลุด'] : s.wait > 3 ? ['warn', 'กำลังส่ง ' + s.wait] : ['ok', 'ออนไลน์']; }
  function side() {
    const conf = A.y.st().conf, all = C.byTruck(C.lanes(A.db, CARS, A.today()), conf.trucks), some = all.filter((x) => x.total || x.old), l = some.length ? some : all, name = A.st.name, ev = [], got = {};
    A.db.ev.slice(-200).reverse().forEach((e) => { if ((e.k === 'done' && !e.no) || e.k === 'hold' || C.BAD.includes(e.k)) { ev.push({ t: C.ms(e.t), k: e.k, l: e.l }); if (e.k === 'done') got[e.l] = 1; } });
    A.db.L.filter((u) => u.st === 'done' && u.sn === name && !got[u.id]).forEach((u) => ev.push({ t: C.ms(u.at), k: 'done', l: u.id }));
    const T1 = C.nextDay(A.today()), ev1 = C.lanes(A.db, CARS.filter((c) => C.eve((conf.cuts || {})[c], (conf.trucks || {})[c])), T1).filter((x) => x.total).map((x) => Object.assign(x, { old: 0, d1: 'พรุ่งนี้ ' }));      // รถออกเช้า ของพรุ่งนี้แพ็กเย็นนี้
    put('sc-side', l.concat(ev1).map((x) => '<div class="sc-ln"><b>' + x.car + (conf.trucks && conf.trucks[x.car] ? ' <small>' + (x.d1 || '') + A.when(x.car) + ' ' + esc(conf.trucks[x.car]) + '</small>' : '') + '</b><span class="n">เหลือ ' + x.left + '</span><div class="bar" role="img" aria-label="ตรวจแล้ว ' + x.done + ' จาก ' + x.total + '"><i style="width:' + (x.total ? x.done / x.total * 100 : 0) + '%"></i></div><small>ตรวจแล้ว ' + x.done + ' จาก ' + x.total + (x.old ? ' · ค้างวันก่อน ' + x.old : '') + '</small></div>').join('') +
      '<div class="sc-lg"><h3>ล่าสุดที่เครื่องนี้</h3>' + (ev.sort((a, b) => b.t - a.t).slice(0, 7).map((e) => { const u = e.l && C.byId(A.db, e.l); return '<button type="button"' + (u ? ' data-story="' + esc(u.id) + '"' : ' disabled') + '><time>' + C.hm(e.t) + '</time><span class="sc-code">' + esc(u ? u.code.slice(-11) : '') + '</span>' + (u && u.lab ? '<small>' + esc(u.lab) + '</small>' : '') + '<span class="' + (e.k === 'done' ? 'ok' : C.BAD.includes(e.k) ? 'bad' : '') + '">' + V.what(e) + '</span></button>'; }).join('') || '<p class="muted">ยังไม่มี</p>') + '</div>');
  }
  function camBox() {
    const b = $('sc-cam'), c = A.cam.st(), has = A.demo || !!(G.navigator.mediaDevices && G.showDirectoryPicker && !/Android|iPhone|iPad/i.test(G.navigator.userAgent));
    b.hidden = !has && !c.on; if (b.hidden) return;
    const h = !c.on ? '<div class="sc-camoff"><b>วิดีโอโต๊ะแพ็ก</b><span>อัดเองทีละใบ เก็บในคอมเครื่องนี้</span><button type="button" class="btn sm" data-act="camon">ตั้งกล้อง</button></div>' :
      (c.src ? '<div id="sc-canvas"></div>' : '') + '<div class="sc-camr"><i class="' + (c.rec ? 'on' : '') + '"></i><span id="sc-rec"></span><button type="button" class="btn sm" data-go="set">ตั้งกล้อง</button></div>';
    if (b.shown !== h) { put('sc-cam', h); const p = $('sc-canvas'); if (p && A.cam.canvas()) p.append(A.cam.canvas()); }
    tick();
  }
  function tick() { const e = $('sc-rec'); if (!e || !A.cam) return; const c = A.cam.st(); e.textContent = !c.src ? 'กล้องปิดอยู่' : c.rec ? 'กำลังอัด ' + Math.floor(c.secs / 60) + ':' + String(Math.floor(c.secs % 60)).padStart(2, '0') : 'พร้อม ยิงแล้วอัดเอง'; e.className = c.rec ? 'on' : ''; }
  function sims() {
    if (!A.demo) return; const b = $('sc-sim'); b.hidden = false;
    put('sc-sim', '<b>กดแทนการยิง</b>' + G.ScanDemo.sims(A.db, A.st).map((x) => '<button type="button" class="btn sm" data-scan="' + esc(x[1]) + '">' + esc(x[0]) + '</button>').join('') + '<span class="sp"></span><button type="button" class="btn sm" data-act="wire">' + (A.api.off ? 'เน็ตกลับมา' : 'ลองเน็ตหลุด') + '</button><a class="btn sm" target="_blank" rel="noopener" href="?team=demo&amp;stn=' + (A.st.id === 'demo-2' ? 1 : 2) + '">เปิดอีกเครื่อง</a><button type="button" class="btn sm" data-act="fresh">เริ่มข้อมูลใหม่</button>');
  }
  /** ของยาวเกินจอเล็ก: เพิ่งยิง = ให้เห็นแถว / ช่องที่ยิง · วาดใหม่เพราะเรื่องอื่น = อยู่ที่เดิมที่เลื่อนไว้ */
  function seat(y) {
    const b = D.querySelector('#sc-stage .sc-body'), n = b && pop && b.querySelector('.now,.sc-sl.t'); if (!b) return; if (!pop) b.scrollTop = y; if (!n) return;
    const r = n.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.bottom > q.bottom) b.scrollTop += r.bottom - q.bottom + 8;
  }
  /** วาดเฉพาะหน้าที่เปิดอยู่ · งานเดียวที่เรียกหลังทุกอย่างเปลี่ยน */
  A.paint = function (now) {
    if (!A.y || !A.cam) return;
    if (held && now !== true) { late = true; return; }
    late = false;
    const n = netText(), s = $('sc-state'), b = busy() && !peek && A.view === 'scan'; s.textContent = n[1]; s.className = 'sc-state ' + n[0];
    $('sc-stn').textContent = A.st.name || 'ตั้งชื่อเครื่อง'; root.classList.toggle('sc-busy', b);
    put('sc-mini', '<b>' + esc(A.st.name) + (A.st.mode === 'wall' ? ' แยกช่อง' : '') + '</b><span class="' + n[0] + '">' + n[1] + '</span>' + (!Dev.gun() ? '<button type="button" class="btn sm" data-act="menu">เมนู</button>' : A.view === 'scan' ? '<button type="button" class="btn sm" data-act="tools">ตั้งค่า</button>' : '<button type="button" class="btn sm pri" data-go="scan">กลับไปยิง</button>'));
    strips();
    if (A.view === 'scan') { const o = D.querySelector('#sc-stage .sc-body'), y = o ? o.scrollTop : 0; if (pop) $('sc-stage').shown = ''; if (put('sc-stage', V.stage(A.db, A.st, { pop, role: A.role, holds: A.db.L.filter((u) => u.st === 'hold').length }))) seat(y); side(); camBox(); sims(); } else head.paint(A.view);
  };

  A.go = function (v, keep) {
    if (!(v === 'wall' || VIEWS.includes(v)) || !A.can) v = 'scan';
    if (v === 'wall' || v === 'scan') { const m = v === 'wall' ? 'wall' : 'check'; if (mine && A.st.mode !== m) react(C.mode(A.db, A.st, m, A.now())); v = here(); }      // จอแดงค้างอยู่ = ยังสลับไม่ได้
    if (A.tab === v) { if (!keep) A.paint(); return; }
    const tab = A.tab = v; if (v === 'wall') v = 'scan';
    A.view = v; root.dataset.scView = v; A.close();
    VIEWS.forEach((x) => { $('v-' + x).hidden = x !== v; });
    D.querySelectorAll('#tabs .mod-tab').forEach((b) => { const on = b.dataset.page === tab; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const h = tab === 'scan' ? '' : '#' + tab; if (G.location.hash !== h) G.history.replaceState(null, '', G.location.pathname + G.location.search + h);
    if (v === 'test') drawTest();
    A.paint(); if (reader) reader.focus();
  };

  /* ══ กล่องถาม ══ */
  function askStation(first) {
    const used = new Set(A.db.L.filter((u) => u.open && u.open !== A.st.id).map((u) => u.open_by));
    A.dlg('เครื่องนี้คือเครื่องไหน', '<div class="sc-pick">' + NAMES.map((n) => '<button type="button" class="btn big" data-stn="' + n + '"' + (n === A.st.name ? ' aria-pressed="true"' : '') + '>' + n + (used.has(n) ? '<small>มีเครื่องอื่นใช้อยู่</small>' : '') + '</button>').join('') + '</div><label class="sc-f">ชื่ออื่น<input class="inp" id="sc-stnx" data-typed maxlength="20" autocomplete="off" value="' + esc(NAMES.includes(A.st.name) ? '' : A.st.name) + '"></label><div class="sc-row"><button type="button" class="btn pri" data-act="stnx">ใช้ชื่อนี้</button></div>' + (first ? '<p class="muted">ชื่อนี้ขึ้นในประวัติใบ ว่าตรวจที่เครื่องไหน เปลี่ยนทีหลังได้</p>' : ''));
  }
  function setStation(n, picked) { n = String(n || '').trim().slice(0, 20); if (!n) { G.fieldErr('#sc-stnx', 'ใส่ชื่อเครื่อง'); return; } A.st.name = n; if (!A.fixed) store(STN, { id: A.st.id, name: n }); A.close(); const pda = picked && Dev.small() && PDA.test(n) && !Dev.gun(); if (pda) { Dev.setGun(true); A.toast('ครั้งหน้าเปิดแอปแล้วเข้าหน้ายิงเลย'); } A.paint(); if (picked && Dev.small() && !Dev.asked()) askGun(); else if (reader) reader.focus(); }
  function askTools() {
    const w = A.st.mode === 'wall', b = (v, t, s) => '<button type="button" class="btn big" data-go="' + v + '">' + t + '<small>' + s + '</small></button>';
    A.dlg(esc(A.st.name), '<div class="sc-gun1">' + (w ? b('scan', 'ตรวจทีละใบ', 'กลับไปแบบปกติ') : b('wall', 'แยกช่อง', 'หยิบรวมมาหลายใบ ยิงแยกลงช่อง')) + b('set', 'ตั้งค่าเครื่องนี้', 'ชื่อ เสียง เมนูแบบมือถือ ออกจากระบบ') + b('test', 'ลองเครื่องยิง', 'เช็กเสียง เน็ต และดูเลขที่อ่านได้') + '</div>');
  }
  /** ชื่อ PDA = ยิงอย่างเดียวเลย ชื่ออื่นถามครั้งเดียวต่อเครื่อง เฉพาะจอเล็ก · เปลี่ยนทีหลังได้ที่ตั้งค่า */
  function askGun() { A.dlg('เครื่องนี้ใช้ทำอะไร', '<div class="sc-gun1"><button type="button" class="btn big" data-act="gun" data-on="1">ยิงอย่างเดียว<small>เปิดแอปแล้วเข้าหน้ายิงเลย ไม่มีเมนูอื่น</small></button><button type="button" class="btn big" data-act="gun" data-on="">ใช้หน้าอื่นด้วย<small>เช่นมือถือของตัวเอง</small></button></div>'); }
  function askType() { A.dlg('พิมพ์ทั้งเลข', '<p class="muted">พิมพ์ให้ครบทุกตัว ทั้งตัวอักษรและตัวเลข</p><form id="sc-tf"><input class="inp sc-code" id="sc-tv" data-typed autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="เลขบนบาร์โค้ด"><div class="sc-row"><button class="btn pri big">ตกลง</button></div></form>'); $('sc-tv').focus(); }
  function askMany(k) {
    const u = C.cur(A.db, A.st); if (!u) return; const r = C.rem(u, k);
    A.dlg(C.bare(k) ? 'ใส่กล่องนี้กี่ชิ้น' : 'นับเอง', '<div class="sc-many"><div class="sc-gl">' + V.pic(A.db, k) + '</div><div>' + V.sku(k) + '<b>' + esc(V.nm(A.db, k)) + '</b><span>ยังขาด ' + r + ' ชิ้น วางลงกล่องกี่ชิ้น</span></div></div><div class="sc-kp">' + Array.from({ length: Math.min(r, 12) }, (_, i) => r > 12 && i === 11 ? r : i + 1).map((n) => '<button type="button" class="btn big" data-many="' + n + '" data-k="' + esc(k) + '">' + n + '</button>').join('') + '</div>' + (r > 12 ? '<form id="sc-mf" data-k="' + esc(k) + '" class="sc-row"><input class="inp" id="sc-mv" data-typed type="number" inputmode="numeric" min="1" max="' + r + '" aria-label="จำนวนชิ้น"><button class="btn pri">ตกลง</button></form>' : ''));
  }
  function askHold() { A.dlg('พักใบนี้ไว้เพราะ', '<div class="sc-why">' + WHY.map((w) => '<button type="button" class="btn big" data-why="' + w + '">' + w + '</button>').join('') + '</div>'); }
  function askHolds() {
    A.dlg('ใบที่พักไว้', '<div class="sc-list">' + A.db.L.filter((u) => u.st === 'hold').slice(0, 60).map((u) => '<div class="sc-rw"><span class="sc-code">' + esc(u.code) + (u.lab ? ' ' + esc(u.lab) : '') + '</span><span>' + esc(u.why) + ' · ขาด' + ((l) => l.slice(0, 3).map((i) => '<br>' + V.sku(i.s, ' ') + esc(V.nm(A.db, i.s)) + ' ×' + C.rem(u, i.s)).join('') + (l.length > 3 ? '<br>และอีก ' + (l.length - 3) + ' อย่าง' : ''))(u.items.filter((i) => C.rem(u, i.s))) + '</span><span class="r"><button type="button" class="btn sm" data-act="resume" data-id="' + esc(u.id) + '">ทำต่อ</button></span></div>').join('') + '</div>', true);
  }

  /** แตะช่อง: ในช่องมีอะไร ขาดอะไร + เอาใบออก (มีของแล้ว = พักไว้ ต้องบอกเหตุผล) */
  function askSlot(b) {
    const n = +b.dataset.n, u = C.byId(A.db, A.st.wall[n - 1]); if (!u || A.st.lock || A.st.ask) return; const lift = (w, t) => '<button type="button" class="btn big" data-act="lift" data-n="' + n + '" data-w="' + w + '">' + t + '</button>';
    A.dlg('ช่อง ' + n + ' <span class="sc-code">' + esc(u.code) + '</span> ' + esc(u.lab), '<div class="sc-list">' + u.items.map((i) => '<div class="sc-many"><div class="sc-gl">' + V.pic(A.db, i.s) + '</div><div>' + V.sku(i.s) + '<b>' + esc(V.nm(A.db, i.s)) + '</b><span>' + (C.rem(u, i.s) ? 'ขาด ' + C.rem(u, i.s) + ' จาก ' + i.q : 'ครบ ' + i.q + ' ชิ้น') + '</span></div>' + (C.bare(i.s) && C.rem(u, i.s) ? V.put(u, i.s, C.rem(u, i.s)) : '') + '</div>').join('') + '</div>' +
      (C.have(u) ? '<p><b>เอาใบนี้ออกจากช่อง เพราะ</b></p><div class="sc-why">' + WHY.map((w) => lift(w, w)).join('') + '</div>' : '<div class="sc-row">' + lift('', 'เอาใบออกจากช่อง') + '</div>'));
  }

  /* ══ ลองเครื่องยิง ══ */
  function drawTest() {
    drawDev();
    const t = tests[0], bad = t && G.ScanKey.kindOf(t.code) === 'อ่านเพี้ยน', K = G.ScanKey, v = $('t-verd'), r = t && C.resolve(A.db, t.code);
    const is = { label: 'ใบปะหน้าในระบบ', item: 'สินค้าในระบบ', cmd: 'บาร์โค้ดคำสั่ง', carton: 'ขนาดกล่อง', half: 'อ่านไม่ครบ', double: 'อ่านติดกันสองตัว', nolabel: 'หน้าตาเหมือนใบ แต่ไม่อยู่ในไฟล์', unknown: 'ยังไม่รู้จักในระบบ', slot: 'ป้ายช่อง', sheet: 'เลขใบหยิบ' };
    v.className = 'sc-verd' + (t ? bad ? ' bad' : ' ok' : '');
    v.innerHTML = !t ? 'ยิงอะไรก็ได้ 1 ครั้ง<small>จะบอกว่าเครื่องยิงใช้ได้ไหม และเลขบนสินค้าคือเลขอะไร หน้านี้ไม่นับยอด</small>' : bad ? 'อ่านเพี้ยน<small>ถ่ายรูปหน้านี้ส่งหัวหน้า</small>' :
      'ใช้ได้ <span class="sc-code">' + esc(t.code) + '</span><small>' + is[r.type] + (r.type === 'item' ? ': ' + (C.up(t.code) === r.key ? '' : V.sku(r.key, ' ')) + esc(V.nm(A.db, r.key)) : '') + ' · ' + (t.th ? 'แป้นพิมพ์เครื่องนี้เป็นภาษาไทย ระบบแปลงกลับให้แล้ว' : t.end === 'ไม่มี' ? 'เครื่องยังไม่ส่ง Enter ปิดท้าย ใช้ได้ แต่ตั้งให้ส่ง Enter จะไวกว่า' : 'พร้อมใช้งาน') + '</small>';
    $('t-rows').innerHTML = tests.map((x) => '<tr><td class="sc-code">' + esc(x.code) + '</td><td>' + K.kindOf(x.code) + '</td><td class="num">' + x.ms + ' ms</td><td>' + x.end + '</td><td>' + x.via + '</td><td>' + (x.th ? 'แปลงให้แล้ว' : '–') + '</td></tr>').join('') || '<tr><td colspan="6" class="muted">ยังไม่มีการยิง</td></tr>';
    const tn = Object.keys(A.db.P).length + Object.keys(A.db.cartons).join(' ');
    if (!$('t-sheet').innerHTML || $('t-sheet').dataset.n !== tn) {
      const cmd = [['CMD-GO', 'เอาออกแล้ว'], ['CMD-HOLD', 'พักใบนี้'], ['CMD-REDO', 'เริ่มใบนี้ใหม่'], ['CMD-BOX', 'ขึ้นกล่องใหม่'], ['CMD-TICK', 'ใส่ของพิเศษแล้ว'], ['CMD-QA', 'ใช่ ของ QA'], ['CMD-RT', 'ใช่ ของ Return']].concat(Object.keys(A.db.cartons).map((k) => [k, 'กล่อง ' + A.db.cartons[k]])), it = Object.keys(A.db.P).filter((k) => !C.bare(k)).slice(0, 9).map((k) => [k, A.db.P[k].n]);
      $('t-sheet').dataset.n = tn; $('t-sheet').innerHTML = cmd.concat(it).map((x) => '<div class="sc-bc"><b>' + esc(x[1]) + '</b>' + K.bar(x[0]) + '<small class="sc-code">' + esc(x[0]) + '</small></div>').join('');
      $('t-slots').innerHTML = Array.from({ length: C.SLOTS }, (_, i) => String(i + 1).padStart(2, '0')).map((n) => '<div class="sc-bc slot"><b>' + +n + '</b>' + K.bar('SLOT-' + n) + '<small class="sc-code">SLOT-' + n + '</small></div>').join('');
    }
  }
  /** เช็กเครื่องนี้: กดครั้งเดียว บอกทุกเรื่องที่ทำให้ยิงไม่ได้ พร้อมวิธีแก้ (กติกาใน scan-dev.js) */
  async function checkup() {
    if (checking) return; checking = true; drawDev();
    try { chk = await Dev.look({ snd: async () => { const ok = await Snd.wake(); if (ok) Snd.play('bad'); return ok; }, net: () => A.y.flush().then(() => A.y.st().net), idb: A.box.mode === 'idb' }); } finally { checking = false; drawDev(); A.paint(); if (reader) reader.focus(); }
  }
  function drawDev() {
    const l = chk && Dev.check(chk), v = l && Dev.tell(l), I = { ok: '✓', warn: '!', bad: '✕' };
    put('t-dev', '<h3>เช็กเครื่องนี้ <button type="button" class="btn sm pri" data-act="check"' + (checking ? ' disabled' : '') + '>' + (checking ? 'กำลังเช็ก' : l ? 'เช็กอีกครั้ง' : 'เช็กเลย') + '</button></h3>' + (!l ? '<p class="muted pad">กดครั้งเดียว บอกว่าเสียง เน็ต และเบราว์เซอร์ของเครื่องนี้พร้อมไหม จะมีเสียงเตือนดัง 1 ครั้ง</p>' :
      '<div class="sc-dev"><div class="sc-verd ' + v[0] + '" role="status">' + v[1] + '</div>' + l.slice().sort((a, b) => 'bad warn ok'.indexOf(a[0]) - 'bad warn ok'.indexOf(b[0])).map((x) => '<div class="sc-rw"><i class="' + x[0] + '" aria-hidden="true">' + I[x[0]] + '</i><b>' + x[1] + '</b><span class="tx' + (x[0] === 'ok' ? '' : ' ' + x[0]) + '">' + esc(x[2]) + '</span></div>').join('') + '<p class="muted pad">จอ ' + chk.size + (chk.ver ? ' · Chrome ' + chk.ver : '') + ' · เสียงดังพอไหมกับสั่นไหม ต้องฟังและจับเอง</p></div>'));
  }
  async function copy(t, ok) { try { await G.navigator.clipboard.writeText(t); A.toast(ok || 'คัดลอกแล้ว'); } catch (e) { A.toast('คัดลอกไม่ได้', true); } }
  A.copy = copy;

  /* ══ ปุ่ม ══ */
  const ACT = {
    wake: () => { Snd.wake().then((ok) => { if (ok) Snd.play('open'); A.paint(); }); },
    menu: () => { peek = true; A.paint(); }, tools: askTools, stn: () => askStation(false), stnx: () => setStation($('sc-stnx').value, true), gun: (b) => { Dev.setGun(!!b.dataset.on); A.close(); A.paint(); if (reader) reader.focus(); }, check: () => { if (A.view !== 'test') A.go('test'); $('t-dev').scrollIntoView({ block: 'start' }); checkup(); }, bye: (b) => A.sure(b, () => G.TeamGate.signOut()), type: askType, miss: () => pad.open(), hold: askHold, holds: askHolds, ack: (b) => { notes.splice(+b.dataset.i, 1); keep(); A.paint(); },
    redo: (b) => { const u = C.cur(A.db, A.st); if (u && C.have(u)) A.sure(b, () => A.scan('CMD-REDO')); else A.scan('CMD-REDO'); },
    many: (b) => askMany(b.dataset.k), tick: (b) => { A.close(); react(C.tick(A.db, A.st, b.dataset.id, b.dataset.k || '', A.now())); }, take: (b) => react(C.take(A.db, A.st, b.dataset.id, A.now())), resume: (b) => { A.close(); byHand(() => react(C.take(A.db, A.st, b.dataset.id, A.now()))); }, pick: (b) => react(C.pick(A.db, A.st, b.dataset.id, A.now())), qa: (b) => react(C.answer(A.db, A.st, b.dataset.v || false, A.now())),
    slot: askSlot, lift: (b) => { A.close(); react(C.lift(A.db, A.st, +b.dataset.n, b.dataset.w, A.now())); }, one: (b) => { const u = C.byId(A.db, b.dataset.id); A.go('scan'); if (u && A.st.mode === 'check') A.scan(u.code); }, drop: () => A.scan('CMD-REDO'), match: (b) => head.match(b.dataset.code),
    here: () => { try { G.sessionStorage.setItem('wms:scan:steal', '1'); } catch (e) { /* ไม่มีก็แค่ต้องกดอีกครั้ง */ } G.location.reload(); },
    clipdir: async () => { await A.cam.ask(); A.send.check(); A.paint(); },
    camon: () => { A.cam.set({ on: true }); ACT.camfix(); },
    camfix: async () => { const c = A.cam.st(); if (!c.src && !await A.cam.start(A.demo ? 'demo' : 'real')) return; const n = A.cam.st(); if (n.disk !== 'ok') await (n.disk === 'ask' ? A.cam.ask() : A.cam.pick()); A.paint(); },
    wide: () => { const on = !root.classList.contains('sc-wide'); root.classList.toggle('sc-wide', on); try { if (on) root.requestFullscreen(); else if (D.fullscreenElement) D.exitFullscreen(); } catch (e) { /* เต็มจอไม่ได้ก็แค่ซ่อนเมนู */ } },
    print: (b) => { root.dataset.sheet = b.dataset.k; G.print(); }, tclear: () => { tests = []; drawTest(); },
    tcopy: () => copy(tests.map((x) => [x.code, G.ScanKey.kindOf(x.code), x.ms + ' ms', 'ปิดท้าย ' + x.end, x.via, x.th ? 'แป้นไทย' : ''].join('\t')).join('\n') || 'ยังไม่มีการยิง'),
    wire: () => { A.api.off = !A.api.off; if (A.api.off) A.toast('จำลองเน็ตหลุด ยิงต่อได้'); A.y.flush(); A.paint(); },
    fresh: () => { A.api.reset(G.ScanDemo.seed()); G.indexedDB.deleteDatabase(A.boxName); G.location.reload(); },
  };
  D.addEventListener('click', (e) => {
    const t = e.target, b = t.closest && t.closest('button,a,[data-story],[data-close]'); if (t.id === 'sc-dlg') { A.close(); return; } if (!b || !A.y) return; const d = b.dataset;
    if ('close' in d) A.close(); else if (d.page && b.closest('#tabs')) A.go(d.page); else if (d.go) { A.close(); A.go(d.go); } else if (d.scan) { A.scan(d.scan); } else if (d.stn) setStation(d.stn, true);
    else if (d.why) { A.close(); react(C.hold(A.db, A.st, d.why, A.now())); }
    else if (d.many) { A.close(); const u = C.cur(A.db, A.st); if (u) react(C.add(A.db, A.st, u, d.k, +d.many, A.now(), 'hand')); }
    else if (d.story) head.story(d.story); else if (d.act && ACT[d.act]) ACT[d.act](b); else if (d.act) head.act(d.act, b);
  });
  D.addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    if (f.id === 'sc-tf') { const v = $('sc-tv').value.trim(); if (!v) { G.fieldErr('#sc-tv', 'ใส่เลขก่อน'); return; } A.close(); A.typed(G.ScanKey.fixTh(v)); }
    else if (f.id === 'sc-mf') { const n = +$('sc-mv').value, u = C.cur(A.db, A.st); if (!(n > 0) || n % 1) { G.fieldErr('#sc-mv', 'ใส่จำนวนเต็ม'); return; } A.close(); if (u) react(C.add(A.db, A.st, u, f.dataset.k, n, A.now(), 'hand')); }
    else head.submit(f);
  });

  /* ══ เปิดหน้า ══ */
  function claim() {
    const L = G.navigator.locks; if (!L) return; let steal = false; try { steal = !!G.sessionStorage.getItem('wms:scan:steal'); G.sessionStorage.removeItem('wms:scan:steal'); } catch (e) { /* ไม่มีที่จำ */ }
    const lose = () => { mine = false; Snd.hush(); if (A.cam) A.cam.stop(); if (A.y) A.y.stop(); A.paint(); };
    L.request('wms-scan:' + A.st.id, steal ? { steal: true } : { ifAvailable: true }, (l) => (l ? new Promise(() => {}) : (lose(), undefined))).catch(lose);
  }
  /* กันจอดับเฉพาะตอนใช้งาน พักนานปล่อยให้เครื่องดับจอเอง */
  const lamp = Dev.awake({ can: () => A.can, now: () => ({ lock: !!A.st.lock, rec: !!(A.cam && A.cam.st().rec), open: !!A.st.cur }) });
  function gesture() { Snd.wake().then((ok) => { if (ok && $('sc-strips').textContent.includes('เสียงยังไม่เปิด')) A.paint(); }); lamp.hit(); }

  async function boot(x) {
    if (G.location.hash === '#pick') { G.location.replace('../pick/' + G.TeamGate.q()); return; } $('t-pick').href = '../pick/' + G.TeamGate.q();
    const old = /^#(all|file|tag|find=.*)$/.exec(G.location.hash);      // ภาพรวม โหลดไฟล์ หาใบ ย้ายไปหน้าออเดอร์ / วางไฟล์ ลิงก์เดิมยังใช้ได้
    if (old || (!['head', 'lead', 'staff'].includes(x.role) && !/^#story=/.test(G.location.hash))) { G.location.replace((old && old[1] === 'file' ? '../files/' + G.TeamGate.q() : ORD()) + (old && old[1].indexOf('find=') === 0 ? '#' + old[1] : '')); return; }
    A.role = x.role; A.name = G.TeamGate.name(); A.demo = x.db.mode !== 'live'; A.can = ['head', 'lead', 'staff'].includes(x.role); A.lead = x.role === 'head' || x.role === 'lead'; A.head = x.role === 'head';
    const q = /[?&]stn=(\d)\b/.exec(G.location.search), s = store(STN) || {};
    if (A.demo && q) { A.fixed = true; A.st = C.station('demo-' + q[1], q[1] === '1' ? 'โต๊ะ 1' : 'PDA ' + q[1]); } else { if (!s.id) { s.id = 's-' + C.uid().slice(0, 13); store(STN, s); } A.st = C.station(s.id, s.name || ''); }
    A.api = G.ScanDB.open(x.db, undefined, A.demo ? { seed: () => G.ScanDemo.seed() } : {}); if (A.demo) A.api = G.ScanDemo.wire(A.api);
    A.boxName = 'wms-team-scan' + (A.demo ? '-demo' : '') + ':' + A.st.id;
    const box = A.box = await G.ScanBox.open(A.boxName), size = (k) => C.prod(A.db, k).size || 0;
    A.y = await G.ScanSync.open({ api: A.api, box,
      change: (why) => { if (!A.y || !A.cam) return; const r = why === 'data' && mine ? C.settle(A.db, A.st, A.now()) : null; if (r) react(r); else A.paint(); if (why === 'data' && A.send) A.send.check(); if (A.pics && A.y.st().net === 'on') A.pics.load(); },
      refuse: (l) => { notes = l.concat(notes.filter((n) => !l.some((m) => m.id === n.id))).slice(0, 20); keep(); Snd.play('warn'); A.paint(); } });
    notes = (await box.get('notes').catch(() => null)) || [];
    A.db = A.y.db; A.pics = G.ScanPic.open({ api: A.api, box: await G.ScanBox.open('wms-team-pic' + (A.demo ? '-demo' : '')), db: A.db, change: () => A.paint() }); A.pics.load();      // รูปที่เคยโหลดแล้วขึ้นได้เลยแม้ไม่มีเน็ต
    const on = A.db.on; A.db.on = (e) => { on(e); bag.push(e); };
    A.cam = G.ScanCam.create({ box, now: A.now, name: () => A.st.name, label: (id) => C.byId(A.db, id), item: (k) => C.prod(A.db, k).n + (C.src(k) ? ' ของ ' + C.srcn(k) : ''), size, beep: (k) => Snd.play(k), change: () => { A.paint(); if (A.send) A.send.check(); },
      clip: (id, c) => { C.emit(A.db, A.st, A.now(), 'clip', id, { x: c }); }, scene: A.demo ? G.ScanDemo.scene() : null, demoDir: A.demo ? G.ScanDemo.dir : null, key: A.demo ? 'wms:team:demo:scan:cam:' + A.st.id : '' });
    /* มีคนขอคลิปในหน้าออเดอร์: เครื่องที่มีไฟล์ส่งขึ้นเองอยู่ข้างหลัง คนที่แพ็กไม่ต้องทำอะไร */
    const ok = () => mine && A.can && A.y.st().net === 'on'; A.send = G.ScanClip.sender({ api: A.api, asks: () => A.y.st().asks || [], cam: A.cam, me: () => A.st.id, run: (f) => A.y.run(f), ready: ok, change: () => A.paint() });
    setInterval(() => A.send.check(), 2e4); setInterval(() => { if (ok()) G.ScanClip.sweep(A.api); }, 108e5);
    head = G.ScanHead.create(A); pad = G.ScanPad.create(A);
    const at = G.location.hash.slice(1), wall = (A.can && await box.get('wall').catch(() => null)) || {}, shelf = wall.slots || [];
    if (A.can && (at === 'wall' || (wall.mode === 'wall' && shelf.some(Boolean)))) A.st.mode = 'wall';
    C.adopt(A.db, A.st, shelf);
    if (!A.can) $('tabs').hidden = true;
    $('sc-stn').hidden = !A.can; $('sc-load').hidden = true;
    reader = A.can ? G.ScanKey.listen({ trap: $('sc-trap'), on: onCode, live: () => true, grab: () => A.view === 'scan' || A.view === 'test', space: () => { if (A.view !== 'scan' || !A.st.lock) return false; A.scan('CMD-GO'); return true; } }) : null;
    if (A.can) claim();
    /** #story=ใบ มาจากหน้าออเดอร์: เปิดประวัติกับวิดีโอของใบนั้นเลย */
    const route = (h, keep) => { const m = /^story=(.+)$/.exec(h); if (!m) return /^(all|file|tag|find=)/.test(h) ? G.location.reload() : A.go(h || here(), keep); A.go(here(), keep); try { via = !!keep; head.story(decodeURIComponent(m[1])); } catch (e) { /* ลิงก์เพี้ยน */ } };
    route(at, true);
    G.addEventListener('hashchange', () => route(G.location.hash.slice(1) || 'scan'));
    D.addEventListener('pointerdown', () => { clearTimeout(held); held = setTimeout(() => { held = 0; if (late) A.paint(); }, 1500); gesture(); }, true); D.addEventListener('pointerup', letGo, true); D.addEventListener('pointercancel', letGo, true); D.addEventListener('keydown', gesture, true);
    D.addEventListener('visibilitychange', () => { if (!D.hidden && mine) { A.y.flush(); if (Snd.ready()) lamp.hit(); } });
    G.addEventListener('online', () => A.y.flush()); $('sc-dlg').addEventListener('close', () => { if (via && !$('sc-dlg').open) { if (G.history.length > 1) G.history.back(); else G.location.replace(ORD()); return; } if (A.can && !A.st.name) setStation('เครื่อง ' + A.st.id.slice(-3).toUpperCase()); if ($('sc-dlg').open) return; head.closed(); if (reader) setTimeout(reader.focus, 0); });
    D.addEventListener('fullscreenchange', () => { if (!D.fullscreenElement) root.classList.remove('sc-wide'); });
    G.addEventListener('beforeunload', (e) => { const n = A.y.st(); if (mine && n.wait && n.net !== 'on' && !safe) { e.preventDefault(); e.returnValue = ''; } });
    G.addEventListener('pagehide', () => { if (A.cam) A.cam.finish(); });
    Dev.ready().then((ok) => { safe = ok && box.mode === 'idb'; });      // เปิดใหม่ได้แม้ไม่มีเน็ต งานค้างก็อยู่ในเครื่อง = ปิดหน้าได้ไม่ต้องถาม
    setInterval(() => { tick(); lamp.tick(); }, 500);
    if (A.can && !A.fixed && Dev.small() && PDA.test(A.st.name) && !Dev.asked()) { Dev.setGun(true); A.paint(); }      // PDA ที่ตั้งชื่อไว้ก่อนมีกติกานี้
    if (A.can && !A.st.name && !$('sc-dlg').open) askStation(true);
    if (mine) A.y.flush().then(() => { met = true; A.paint(); if (A.can && A.y.st().net === 'on') setTimeout(() => { Dev.save().then((ok) => { safe = ok && box.mode === 'idb'; }); G.ScanClip.sweep(A.api); }, 3000); A.send.check(); if (!A.st.cur && !A.st.lock) { C.adopt(A.db, A.st, shelf); shelve(); A.paint(); } });
    A.cam.auto();
  }
  G.ScanApp = A;
  G.TeamGate.ready.then((x) => boot(x).catch((e) => { $('sc-load').hidden = false; $('sc-load').textContent = 'เปิดหน้าไม่สำเร็จ รีเฟรชอีกครั้ง'; if (G.console) G.console.error(e); }));
})(window);
