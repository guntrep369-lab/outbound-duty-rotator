/**
 * @file scan-cam.js — กล้องโต๊ะแพ็ก: อัดวิดีโอเองทีละใบ เก็บลงเครื่องคอมของโต๊ะนั้น
 *
 * เริ่มอัดเมื่อยิงครั้งแรกของใบ · ครบแล้วอัดต่ออีก 8 วิ หรือจนกว่าจะยิงใบถัดไป · พักไว้แล้วทำต่อ = คลิปใหม่ · ไม่มีการยิง 3 นาที = หยุดเอง
 * ฝังเลขใบ ชื่อโต๊ะ เวลา และผลการยิงลงในภาพ · ไม่อัดเสียง
 * เขียนลงโฟลเดอร์ที่เลือกไว้ไปพร้อมกับที่อัด  <โฟลเดอร์>/2026-12-25/SC_<เลขใบ>_<เวลา>_<คลิปที่>.webm|mp4
 *   เก็บครบกำหนด (ค่าเริ่มต้น 60 วัน ตั้งแยกโต๊ะ) ลบเอง — ลบเฉพาะไฟล์ชื่อแบบนี้ในโฟลเดอร์ชื่อวันที่ ไฟล์อื่นไม่แตะ
 * กล้อง / โฟลเดอร์พัง = ขึ้นเตือนอย่างเดียว ไม่มีทางหยุดการยิง (ทุกทางเข้ามีตัวดักข้อผิดพลาด)
 *
 * ScanCam.create({box, now, name, label, item, change, clip(ใบ, {f, d, s, b}), beep, scene}) → cam
 *   start('real'|'demo') · stop() · auto() เปิดเองถ้าเคยอนุญาต · feed(เหตุการณ์ของเครื่องนี้, เครื่อง) · canvas()
 *   pick() เลือกโฟลเดอร์ · ask() ขออนุญาตโฟลเดอร์เดิมอีกครั้ง · set({on, dev, h, keep}) · sweep()
 *   st() = {on, src, rec, secs, err, disk: 'ok'|'none'|'ask'|'err', dir, warn} · mem(ใบ) คลิปที่ยังไม่ลงโฟลเดอร์ · file({d, f}) → url | null · raw({d, f}) → {file} | {no: 'dir' โฟลเดอร์ยังใช้ไม่ได้ | 'gone' ไม่มีไฟล์นี้ในเครื่องนี้}
 */
(function (G) {
  'use strict';

  const NAME = /^SC_[A-Za-z0-9-]{1,60}_\d{6}_\d{1,3}\.(webm|mp4)(\.crswap)?$/, DAY = /^\d{4}-\d\d-\d\d$/;
  const RATE = { 720: 1.5e6, 1080: 3e6 }, FPS = 15, TAIL = 8000, WALL = 30000, IDLE = 18e4, KEY = 'wms:team:scan:cam';
  const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const OPENERR = { NotAllowedError: 'ยังไม่ได้อนุญาตให้ใช้กล้อง', NotFoundError: 'ไม่พบกล้อง', NotReadableError: 'โปรแกรมอื่นใช้กล้องอยู่', OverconstrainedError: 'กล้องที่เลือกไว้หายไป' };
  const DISKERR = { QuotaExceededError: 'ที่เก็บวิดีโอเต็ม', NotFoundError: 'โฟลเดอร์วิดีโอหายไป เลือกใหม่', NotAllowedError: 'ต้องอนุญาตโฟลเดอร์วิดีโออีกครั้ง' };
  const two = (n) => String(n).padStart(2, '0');
  const hms = (t) => { const d = new Date(t); return two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()); };
  /** ชื่อไฟล์ของคลิป — ตัวที่ใช้ในชื่อไฟล์ไม่ได้เปลี่ยนเป็น - */
  const fileName = (code, t, n, ext) => 'SC_' + (String(code).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x') + '_' + hms(t) + '_' + n + '.' + ext;

  /** ลบของเก่าเกินกำหนด: เฉพาะโฟลเดอร์ชื่อวันที่ และเฉพาะไฟล์ชื่อแบบของเรา · คืนจำนวนที่ลบ */
  async function sweep(dir, before) {
    let n = 0; const days = [];
    for await (const [name, h] of dir.entries()) if (h.kind === 'directory' && DAY.test(name) && name < before) days.push([name, h]);
    for (const [name, h] of days) {
      const mine = []; let rest = 0;
      for await (const [f, x] of h.entries()) { if (x.kind === 'file' && NAME.test(f)) mine.push(f); else rest++; }
      for (const f of mine) { await h.removeEntry(f); n++; }
      if (!rest) await dir.removeEntry(name).catch(() => {});       // โฟลเดอร์ว่างแล้วเท่านั้น (ไม่สั่งลบทั้งกอง)
    }
    return n;
  }

  function create(o) {
    const C = G.ScanCore, conf = { on: false, dev: '', h: 720, keep: 60 }, mem = [], count = {};
    try { Object.assign(conf, JSON.parse(G.localStorage.getItem(o.key || KEY) || '{}')); } catch (e) { /* ค่าเริ่มต้น */ }
    let src = '', err = '', stream = null, vid = null, cv = null, g = null, rec = null, tail = [], dir = null, disk = 'none', derr = '', mi = 0, last = null, devs = [], swept = '', trying = false;
    const say = () => { try { o.change(); } catch (e) { /* หน้าจอพังไม่เกี่ยวกับการอัด */ } };
    const types = () => TYPES.filter((m) => G.MediaRecorder && G.MediaRecorder.isTypeSupported(m));

    /* ── ที่เก็บ ── */
    async function useDir(h, ask) {
      dir = h; derr = ''; if (!h) { disk = 'none'; return false; }
      try {
        let p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
        if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' });
        disk = p === 'granted' ? 'ok' : 'ask';
      } catch (e) { disk = 'err'; derr = DISKERR[e.name] || 'เปิดโฟลเดอร์วิดีโอไม่ได้'; }
      if (disk === 'ok') { clean(); for (const c of mem.slice()) if (!await store(c)) break; }
      say(); return disk === 'ok';
    }
    async function pick() {
      if (o.demoDir) { const d = await o.demoDir(); await o.box.set('dir', d).catch(() => {}); return useDir(d, true); }
      if (!G.showDirectoryPicker) { derr = 'เบราว์เซอร์นี้เลือกโฟลเดอร์ไม่ได้ ใช้ Chrome หรือ Edge บนคอม'; say(); return false; }
      let h; try { h = await G.showDirectoryPicker({ id: 'packvideo', mode: 'readwrite', startIn: 'videos' }); } catch (e) { if (e.name !== 'AbortError') { derr = 'ใช้โฟลเดอร์นี้ไม่ได้ ลองโฟลเดอร์อื่น'; say(); } return false; }
      await o.box.set('dir', h).catch(() => {}); return useDir(h, true);
    }
    const ask = () => (dir ? useDir(dir, true) : pick());
    function clean() {
      const d = C.dayOf(o.now()); if (swept === d || !dir) return; swept = d;
      sweep(dir, C.dayOf(o.now() - conf.keep * 864e5)).catch(() => { swept = ''; });
    }
    function lost(e) { disk = e && e.name === 'NotAllowedError' ? 'ask' : 'err'; derr = DISKERR[e && e.name] || 'เขียนวิดีโอลงโฟลเดอร์ไม่ได้'; o.beep('warn'); say(); }
    const openFile = async (day, f) => (await (await dir.getDirectoryHandle(day, { create: true })).getFileHandle(f, { create: true })).createWritable();
    /** คลิปที่ยังไม่ลงโฟลเดอร์ → เขียนย้อนให้ */
    async function store(c) {
      try { const w = await openFile(c.d, c.f); await w.write(c.blob); await w.close(); } catch (e) { lost(e); return false; }
      const i = mem.indexOf(c); if (i >= 0) mem.splice(i, 1); told(c); return true;
    }
    function told(c) { try { o.clip(c.label, { f: c.f, d: c.d, s: Math.round(c.s * 10) / 10, b: c.b }); } catch (e) { /* ไฟล์อยู่แล้ว แค่จดไม่ได้ */ } }

    /* ── กล้อง ── */
    function board() {
      if (cv) return;
      const D = G.document; cv = D.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'ภาพจากกล้องโต๊ะแพ็ก'); g = cv.getContext('2d', { alpha: false });
      vid = D.createElement('video'); vid.muted = true; vid.playsInline = true;
      /* จับเวลาในงานเบื้องหลัง ย่อหน้าต่างแล้วภาพไม่กระตุก */
      const beat = () => { try { draw(); } catch (e) { /* ภาพเสียเฟรมเดียว */ } }, slow = () => setInterval(beat, 1000 / FPS);
      try { const w = new G.Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),' + Math.round(1000 / FPS) + ')'], { type: 'text/javascript' }))); w.onmessage = beat; w.onerror = () => { w.terminate(); slow(); }; } catch (e) { slow(); }
      try { G.navigator.mediaDevices.addEventListener('devicechange', () => { if (conf.on && !src && !trying) start('real', true); }); } catch (e) { /* เบราว์เซอร์เก่า */ }
    }
    async function start(kind, quiet) {
      if (trying) return false; trying = true;
      try {
        board(); halt(); err = '';
        if (!types().length) { err = 'เบราว์เซอร์นี้อัดวิดีโอไม่ได้ ใช้ Chrome หรือ Edge'; return false; }
        cv.height = conf.h; cv.width = conf.h * 16 / 9;
        if (kind === 'demo') { src = 'demo'; return true; }
        const md = G.navigator.mediaDevices; if (!md) { err = 'หน้านี้เปิดกล้องไม่ได้'; return false; }
        stream = await md.getUserMedia({ audio: false, video: Object.assign({ width: { ideal: cv.width }, height: { ideal: conf.h }, frameRate: { ideal: FPS } }, conf.dev ? { deviceId: { exact: conf.dev } } : {}) });
        stream.getVideoTracks()[0].onended = () => { finish(); src = ''; stream = null; err = 'กล้องหลุด เสียบสายใหม่'; o.beep('warn'); say(); };
        vid.srcObject = stream; await vid.play(); src = 'real';
        devs = (await md.enumerateDevices()).filter((d) => d.kind === 'videoinput'); return true;
      } catch (e) { src = ''; err = OPENERR[e.name] || 'เปิดกล้องไม่ได้'; if (!quiet) o.beep('warn'); return false; } finally { trying = false; say(); }
    }
    function finish() { if (rec) cut(rec, 0); tail.slice().forEach((r) => cut(r, 0)); }
    function halt() { finish(); if (stream) stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null; src = ''; }
    async function auto() {
      const h = await o.box.get('dir').catch(() => null); if (h) await useDir(h, false);
      if (!conf.on || src) return;
      if (o.scene) { await start('demo'); return; }
      let p = 'prompt'; try { p = (await G.navigator.permissions.query({ name: 'camera' })).state; } catch (e) { /* ถามสิทธิ์ไม่ได้ รอคนกดเปิด */ }
      if (p === 'granted') await start('real', true); else { err = 'กดเปิดกล้อง'; say(); }
    }

    /* ── อัด ── */
    function fresh(label) {
      if (!src) return null; finish();
      const T = types(), r = { label: '', t0: performance.now(), b: o.now(), buf: [], sent: 0, ws: null, busy: null, bad: null, timer: 0, idle: 0, mime: T[Math.min(mi, T.length - 1)] };
      try {
        r.mr = new G.MediaRecorder(cv.captureStream(FPS), { mimeType: r.mime, videoBitsPerSecond: RATE[conf.h] || RATE[720] });
        r.mr.ondataavailable = (e) => { if (e.data && e.data.size) { r.buf.push(e.data); pump(r); } };
        r.mr.onstop = () => { save(r).catch(() => {}); };
        r.mr.onerror = () => { mi++; err = 'อัดวิดีโอสะดุด ใบถัดไปลองใหม่เอง'; cut(r, 0); say(); };      // ตัวบีบอัดนี้ใช้ไม่ได้ ใบหน้าใช้ตัวถัดไป
        r.mr.start(1000);
      } catch (e) { mi++; err = 'อัดวิดีโอไม่ได้'; say(); return null; }
      rec = r; if (label) own(r, label); doze(r); return r;
    }
    /** รู้เลขใบแล้ว = ตั้งชื่อไฟล์ได้ เริ่มเขียนลงโฟลเดอร์ */
    function own(r, label) {
      if (r.label) return; const u = o.label(label); r.label = label; r.code = u ? u.code : label; count[label] = (count[label] || 0) + 1;
      r.d = C.dayOf(r.b); r.f = fileName(r.code, r.b, count[label], /mp4/.test(r.mime) ? 'mp4' : 'webm'); pump(r);
    }
    /** ส่งก้อนที่อัดได้ลงไฟล์ตามลำดับ · พังเมื่อไรก้อนยังอยู่ในแรม เก็บเป็นคลิปชั่วคราวแทน */
    function pump(r) {
      if (r.busy || r.bad || !r.f || disk !== 'ok') return r.busy;
      r.busy = (async () => {
        try { if (!r.ws) r.ws = await openFile(r.d, r.f); while (r.sent < r.buf.length) { await r.ws.write(r.buf[r.sent]); r.sent++; } } catch (e) { r.bad = e; const w = r.ws; r.ws = null; if (w) w.abort().catch(() => {}); lost(e); }
        r.busy = null;
      })();
      return r.busy;
    }
    async function save(r) {
      if (!r.buf.length || !r.label) return;
      while (r.busy) await r.busy;
      if (!r.bad && r.sent < r.buf.length) await pump(r);
      if (r.ws && !r.bad) try { await r.ws.close(); r.ok = true; } catch (e) { r.bad = e; lost(e); }
      const c = { label: r.label, d: r.d, f: r.f, s: r.secs, b: r.b };
      if (r.ok) { told(c); clean(); } else { c.blob = new Blob(r.buf, { type: r.mime.split(';')[0] }); c.url = URL.createObjectURL(c.blob); mem.push(c); while (mem.length > 30) URL.revokeObjectURL(mem.shift().url); }
      r.buf = []; say();
    }
    /* ลืมใบเปิดค้าง 3 นาทีไม่มีการยิง หยุดอัดเอง ยิงต่อเมื่อไรอัดต่อเป็นคลิปใหม่ */
    function doze(r) { clearTimeout(r.idle); r.idle = setTimeout(() => cut(r, 0), IDLE); }
    function cut(r, ms) {
      clearTimeout(r.timer); if (rec === r) { rec = null; if (ms) tail.push(r); }
      const end = () => { clearTimeout(r.idle); clearTimeout(r.timer); tail = tail.filter((x) => x !== r); if (!r.secs) r.secs = (performance.now() - r.t0) / 1000; try { if (r.mr.state !== 'inactive') r.mr.stop(); } catch (e) { /* หยุดไปแล้ว */ } say(); };
      if (ms) r.timer = setTimeout(end, ms); else end();
    }
    function mark(k, txt) { last = { k, txt, t: performance.now() }; if (rec) doze(rec); }

    /** ฟังจากการยิงของเครื่องนี้ */
    function feed(ev, st) {
      if (!src) return; const nm = (s) => (s ? o.item(s) : ''), S = o.scene, EV = G.ScanView ? G.ScanView.EV : {};
      /* แยกช่อง: ของหลายใบอยู่บนโต๊ะพร้อมกัน อัดเฉพาะตอนปิดกล่องใบที่ครบ */
      if (st.mode === 'wall') {
        ev.forEach((e) => { if (e.k === 'done') { const u = o.label(e.l); fresh(e.l); mark('done', 'ครบ' + (u ? ' ' + C.need(u) + ' ชิ้น' : '')); if (rec) cut(rec, WALL); } else if ((e.k === 'hold' || e.k === 'close') && rec) cut(rec, 0); });
        if (S) S.feed(ev, st, o); return;
      }
      if (st.hand.length && !ev.length) { if (!rec) fresh(''); mark('ok', 'ในมือ ' + nm(st.hand[st.hand.length - 1])); }
      ev.forEach((e) => {
        const u = e.l && o.label(e.l);
        if (e.k === 'open' || e.k === 'resume' || e.k === 'take') { if (rec && !rec.label) own(rec, e.l); else fresh(e.l); mark('open', EV[e.k] + ' ' + (u ? u.code : e.l)); }
        else if (e.k === 'ok' || e.k === 'hand') { if (!rec) fresh(e.l); const i = u && u.items.find((x) => x.s === e.s); mark('ok', EV[e.k] + ' ' + nm(e.s) + (i ? ' ' + (u.got[e.s] || 0) + '/' + i.q : '')); }
        else if (C.BAD.includes(e.k) || e.k === 'changed') { if (e.l && st.cur && !rec) fresh(e.l); mark('bad', EV[e.k] + (e.s ? ' ' + nm(e.s) : '') + (e.k === 'size' && e.x && e.x.want ? ' ต้อง ' + nm(e.x.want) : '')); }
        else if (e.k === 'unknown') mark('warn', 'ไม่รู้จัก ' + e.s);
        else if (e.k === 'unlock' || e.k === 'redo') mark('open', EV[e.k]);
        else if (e.k === 'done') { mark('done', 'ครบ' + (u ? ' ' + C.need(u) + ' ชิ้น' : '')); if (rec) cut(rec, TAIL); }
        else if (e.k === 'hold') { mark('warn', 'พักไว้ ' + ((e.x && e.x.why) || '')); if (rec) cut(rec, 1500); }
        else if (e.k === 'close' && rec) { if (rec.label === e.l) cut(rec, 0); }
      });
      if (S) S.feed(ev, st, o);
    }

    /* ── วาดภาพ + ฝังเลขใบ โต๊ะ เวลา และผลการยิง ── */
    function draw() {
      if (!src) return; const W = cv.width, H = cv.height, k = H / 720, r = rec || tail[tail.length - 1], F = '"Leelawadee UI","Noto Sans Thai",Tahoma,sans-serif';
      if (src === 'real') { const w = vid.videoWidth || 16, h = vid.videoHeight || 9, z = Math.max(W / w, H / h); g.drawImage(vid, (W - w * z) / 2, (H - h * z) / 2, w * z, h * z); } else if (o.scene) o.scene.draw(g, W, H, k);
      const d = new Date(o.now());
      g.fillStyle = 'rgba(15,23,42,.82)'; g.fillRect(0, 0, W, 58 * k); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = '700 ' + 30 * k + 'px Consolas,monospace'; g.fillText(r && r.code ? r.code : '', 24 * k, 30 * k);
      g.textAlign = 'right'; g.font = '600 ' + 25 * k + 'px ' + F; g.fillText(o.name() + '  ' + two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + (d.getFullYear() + 543) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()), W - 24 * k, 30 * k);
      if (last && r && performance.now() - last.t < 5000) { g.fillStyle = { ok: '#047857', done: '#047857', bad: '#BE123C', warn: '#B45309', open: '#334155' }[last.k]; g.fillRect(0, H - 78 * k, W, 78 * k); g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '700 ' + 38 * k + 'px ' + F; g.fillText(last.txt, 24 * k, H - 38 * k); }
    }

    function st() {
      const r = rec || tail[tail.length - 1];
      const warn = !conf.on ? '' : !src ? err || 'กล้องยังไม่เปิด' : disk === 'ok' ? err : derr || (disk === 'ask' ? 'ต้องอนุญาตโฟลเดอร์วิดีโออีกครั้ง' : 'ยังไม่ได้เลือกโฟลเดอร์เก็บวิดีโอ');
      return { on: conf.on, src, rec: !!r, secs: r ? (performance.now() - r.t0) / 1000 : 0, err, disk, dir: dir ? dir.name : '', warn, conf, devs, mem: mem.length };
    }
    function set(p) {
      const re = (p.dev !== undefined && p.dev !== conf.dev) || (p.h !== undefined && p.h !== conf.h); Object.assign(conf, p);
      try { G.localStorage.setItem(o.key || KEY, JSON.stringify(conf)); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ }
      if (p.keep !== undefined) { swept = ''; clean(); }
      if (p.on === false) halt(); else if (re && src) return start(src);
      say(); return Promise.resolve(true);
    }
    async function raw(x) {
      if (!dir || disk !== 'ok') return { no: 'dir' }; if (!DAY.test(x.d || '') || !NAME.test(x.f || '')) return { no: 'gone' };
      try { return { file: await (await (await dir.getDirectoryHandle(x.d)).getFileHandle(x.f)).getFile() }; } catch (e) {
        if (e && e.name !== 'NotFoundError' && e.name !== 'TypeMismatchError') return { no: 'dir' };
        try { for await (const h of dir.keys()) { if (h) break; } return { no: 'gone' }; } catch (x2) { return { no: 'dir' }; }      // โฟลเดอร์ทั้งก้อนหาย (ไดรฟ์ถอด) ไม่ใช่ไฟล์ถูกลบ
      }
    }
    async function file(x) { const r = await raw(x); return r.file ? URL.createObjectURL(r.file) : null; }
    const safe = (f) => function () { try { return f.apply(null, arguments); } catch (e) { err = 'กล้องสะดุด'; return undefined; } };

    return { start, stop: safe(halt), auto, feed: safe(feed), canvas: () => cv, pick, ask, set, st, mem: (id) => mem.filter((c) => c.label === id), file, raw, sweep: () => { swept = ''; clean(); }, finish: safe(finish) };
  }

  /** ที่ว่างที่ต้องมี (GB) : ใบละ 40 วิ */
  const room = (h, perDay, days) => { const mb = 40 * (RATE[h] || RATE[720]) / 8 / 1e6; return { day: mb * perDay / 1000, all: mb * perDay * days / 1000 }; };

  G.ScanCam = { create, sweep, fileName, room, NAME };
})(typeof window !== 'undefined' ? window : globalThis);
