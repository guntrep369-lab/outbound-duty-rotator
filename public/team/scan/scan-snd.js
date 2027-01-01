/**
 * @file scan-snd.js — เสียง เสียงพูด สั่น ของหน้ายิงตรวจ (เสียงเตือนสร้างเอง · เสียงพูดอัดไว้ใน scan-voice.js)
 *
 *   ถูก = ตัวโน้ตไล่ขึ้นทีละขั้น ฟังแล้วรู้ว่าใกล้ครบ · ครบ = คอร์ดจบ · ผิด = ไซเรนวนจนกว่าจะเอาออก
 *   เบราว์เซอร์ไม่ยอมให้มีเสียงก่อนแตะจอ / กดปุ่มครั้งแรก → ready() เป็น false จนกว่าจะได้แตะ หน้าเว็บขึ้นแถบเตือนเอง
 *   ปิดเสียงได้เฉพาะเสียงยิงถูกกับเสียงพูด — ไซเรนตอนผิดดังเสมอ
 *   เสียงพูดรอให้เสียงเตือนจบก่อนเสมอ และไซเรนรอบถัดไปรอให้พูดจบ — สองเสียงทับกันแล้วฟังไม่ออก
 *   เสียงพูด = เสียงที่อัดไว้ ทุกเครื่องเสียงเดียวกัน · คำที่ไม่ได้อัดหรือยังโหลดไม่เสร็จ ใช้เสียงไทยของเครื่องแทน
 * ScanSnd.play(ชนิด, ขั้น) · say(ข้อความ) · siren(ยังล็อกอยู่ไหม()) · hush() · wake() · ready() · set({snd, vox}) · get() · talks() พูดได้ไหม
 */
(function (G) {
  'use strict';

  let ac = null, out = null, loop = 0, snd = true, vox = true, free = 0, wait = 0, until = 0, last = null, src = null, turn = 0;   // last ถือไว้ ไม่งั้นเบราว์เซอร์เก็บทิ้งก่อนบอกว่าพูดจบ
  const RATE = 0.9;                                                // ช้ากว่าปกตินิดเดียว ในคลังเสียงดัง พูดเร็วแล้วฟังไม่ทัน
  const KEY = 'wms:team:scan:snd';
  try { const o = JSON.parse(G.localStorage.getItem(KEY) || 'null'); if (o) { snd = o.snd !== false; vox = o.vox !== false; } } catch (e) { /* ค่าเริ่มต้น */ }

  function wake() {
    try {
      const A = G.AudioContext || G.webkitAudioContext; if (!A) return Promise.resolve(false);
      if (!ac) {
        ac = new A(); out = ac.createDynamicsCompressor();          // ดังสุดเท่าที่ลำโพงให้ได้ โดยเสียงไม่แตก
        out.threshold.value = -14; out.ratio.value = 8; out.attack.value = 0.002; out.release.value = 0.08;
        const g = ac.createGain(); g.gain.value = 1.5; out.connect(g).connect(ac.destination);
      }
      return ac.state === 'running' ? Promise.resolve(true) : ac.resume().then(() => ac.state === 'running', () => false);
    } catch (e) { return Promise.resolve(false); }
  }
  const ready = () => !!ac && ac.state === 'running';

  function tone(f, at, len, type, vol) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.setValueAtTime(vol, t + len - 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
  }
  const DO = [523, 587, 659, 698, 784, 880, 988, 1047];
  const LONG = { ok: 150, open: 100, slot: 240, done: 600, bad: 760, warn: 380 };   // เสียงเตือนยาวกี่ ms พูดต่อจากนี้
  const BUZZ = { ok: 35, open: 20, slot: 50, done: [60, 50, 60, 50, 140], bad: [260, 90, 260, 90, 260], warn: [120, 70, 120] };
  function play(k, step) {
    if (!k) return; if (k !== 'bad') mute();                       // เสียงใหม่มา เลิกพูดของเก่า (ไซเรนย้ำตอนยังล็อก ให้พูดจนจบ)
    if (snd || k === 'bad') try {                                  // ไซเรนตอนผิดปิดไม่ได้
      wake(); free = Date.now() + (LONG[k] || 0);
      if (k === 'ok') tone(DO[Math.min(step || 0, 7)] * 1.5, 0, 0.13, 'triangle', 0.85);
      if (k === 'open') tone(784, 0, 0.08, 'sine', 0.6);
      if (k === 'done') [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.09, i === 3 ? 0.42 : 0.1, 'triangle', 0.9));
      if (k === 'slot') [659, 880].forEach((f, i) => tone(f, i * 0.1, 0.12, 'triangle', 0.85));
      if (k === 'bad') [0, 1, 2, 3, 4, 5].forEach((i) => { const f = i % 2 ? 980 : 1560; tone(f, i * 0.12, 0.115, 'square', 0.9); tone(f * 1.01, i * 0.12, 0.115, 'sawtooth', 0.7); });
      if (k === 'warn') [0, 0.2].forEach((a) => tone(440, a, 0.15, 'triangle', 0.9));
    } catch (e) { /* ไม่มีเสียงก็ยังยิงได้ */ }
    const n = G.navigator;
    if (n && n.vibrate && n.userActivation && n.userActivation.hasBeenActive) try { n.vibrate(BUZZ[k] || 0); } catch (e) { /* เครื่องไม่มีสั่น */ }
  }
  function voice() { try { return G.speechSynthesis.getVoices().find((x) => /^th/i.test(x.lang)) || null; } catch (e) { return null; } }
  const Rec = () => G.ScanVoice, bufs = new Map();
  /** คลิปที่อัดไว้ 1 คำ แกะแล้วจำไว้ใช้ซ้ำ */
  function clip(k) {
    if (!bufs.has(k)) bufs.set(k, Rec().bytes(k).then((b) => new Promise((ok, no) => { const p = ac.decodeAudioData(b, ok, no); if (p && p.then) p.then(ok, no); })).catch((e) => { bufs.delete(k); throw e; }));
    return bufs.get(k);
  }
  /** ต่อคลิปเป็นประโยคเดียว เริ่มหลังเสียงเตือนจบ · me = ยังเป็นเรื่องล่าสุดอยู่ไหม */
  async function speak(ks, me) {
    const l = await Promise.all(ks.map(clip)); if (!ready()) await wake(); if (me !== turn || !ready()) return;      // ยิงครั้งแรก ตัวเล่นเสียงเพิ่งตื่น
    const b = ac.createBuffer(1, l.reduce((n, x) => n + x.length, 0), ac.sampleRate), n = ac.createBufferSource(); let at = 0;
    l.forEach((x) => { b.getChannelData(0).set(x.getChannelData(0), at); at += x.length; });
    const ms = Math.max(0, free - Date.now()); n.buffer = b; n.connect(out); n.onended = () => { if (src === n) { src = null; until = 0; } };
    src = n; until = Date.now() + ms + b.duration * 1000 + 300; n.start(ac.currentTime + ms / 1000);
  }
  function say(t) {
    if (!t || !vox || !snd) return;
    const V = Rec(), ks = V && ac ? V.parts(t) : null; if (!ks) return tts(t);
    if (!V.on()) { V.load().catch(() => {}); return tts(t); }
    mute(); const me = turn; until = Date.now() + 4000; speak(ks, me).catch(() => { if (me === turn) tts(t); });
  }
  /** เสียงไทยของเครื่อง */
  function tts(t) {
    const v = voice(); if (!v) return;
    mute(); const ms = Math.max(0, free - Date.now()); until = Date.now() + ms + 4000;      // เครื่องไม่บอกว่าพูดจบ → ไซเรนกลับมาเองใน 4 วิ
    wait = setTimeout(() => {
      wait = 0;
      try { const u = new G.SpeechSynthesisUtterance(t); u.voice = v; u.lang = 'th-TH'; u.rate = RATE; u.onend = u.onerror = () => { if (last === u) until = 0; }; last = u; G.speechSynthesis.speak(u); } catch (e) { until = 0; }
    }, ms);
  }
  function mute() {
    turn += 1; clearTimeout(wait); wait = 0; until = 0; last = null;
    if (src) { const n = src; src = null; try { n.stop(); } catch (e) { /* จบไปแล้ว */ } }
    try { G.speechSynthesis.cancel(); } catch (e) { /* ไม่มีเสียงพูด */ }
  }
  function hush() { clearInterval(loop); loop = 0; mute(); }
  /** วนไซเรนจนกว่า still() จะเป็น false · กำลังพูดอยู่ = รอให้พูดจบก่อน */
  function siren(still) { if (!loop) loop = setInterval(() => { if (!still()) hush(); else if (Date.now() >= until && Date.now() >= free + 700) play('bad'); }, 150); }
  function set(o) { if (o.snd !== undefined) snd = !!o.snd; if (o.vox !== undefined) vox = !!o.vox; try { G.localStorage.setItem(KEY, JSON.stringify({ snd, vox })); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } }

  G.ScanSnd = { play, say, siren, hush, wake, ready, set, get: () => ({ snd, vox }), talks: () => !!(Rec() && Rec().on()) || !!voice() };
})(typeof window !== 'undefined' ? window : globalThis);
