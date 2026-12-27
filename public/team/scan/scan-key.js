/**
 * @file scan-key.js — รับเลขจากเครื่องยิง (คอม = ทำตัวเหมือนคีย์บอร์ด · PDA = พิมพ์ลงช่องที่มองไม่เห็น) + วาดบาร์โค้ด
 *
 * รับได้ทุกแบบที่เจอหน้างาน:
 *   มี Enter / Tab ปิดท้าย · ไม่มีตัวปิดท้าย (หยุดนิ่ง 160 ms + มาเร็วแบบเครื่อง = จบการยิง)
 *   แป้นพิมพ์เครื่องเป็นภาษาไทยอยู่ (ดูจากปุ่มจริงที่กด · ข้อความที่มาเป็นไทยแล้ว = แปลงกลับ)
 *   Android ส่งทั้งก้อนเข้าช่อง หรือส่งทีละตัวแบบยังพิมพ์ไม่จบ (composition)
 * เลขที่ได้ส่งต่อทั้งตัวตามที่อ่าน ไม่ตัด ไม่เดา — ถูกหรือไม่ถูก ScanCore.resolve เป็นคนตัดสิน
 *
 * ScanKey.machine({done(เลข, info), timer, now})   ตัวรวมตัวอักษร ไม่ยุ่งกับหน้าเว็บ (มีเทสต์)
 * ScanKey.listen({trap, on(เลข, info), live(), grab(), space()}) → {focus(), stop()}
 *   live() = หน้านี้รับการยิงอยู่ไหม · grab() = หน้านี้ให้ช่องรับแย่งโฟกัสได้ไหม (PDA ต้องมี) · space() = กดเว้นวรรคตอนจอแดง คืน true ถ้าใช้ไปแล้ว
 * ช่องที่คนพิมพ์เอง ใส่ data-typed — ตัวรับไม่ยุ่ง
 * info = {raw, ms, end: 'Enter'|'Tab'|'ไม่มี', via: 'ปุ่ม'|'ข้อความ', th: แปลงจากไทย}
 */
(function (G) {
  'use strict';

  const TH = { 'ๅ': '1', '/': '2', '-': '3', 'ภ': '4', 'ถ': '5', 'ุ': '6', 'ึ': '7', 'ค': '8', 'ต': '9', 'จ': '0', 'ๆ': 'q', 'ไ': 'w', 'ำ': 'e', 'พ': 'r', 'ะ': 't', 'ั': 'y', 'ี': 'u', 'ร': 'i', 'น': 'o', 'ย': 'p',
    'ฟ': 'a', 'ห': 's', 'ก': 'd', 'ด': 'f', 'เ': 'g', '้': 'h', '่': 'j', 'า': 'k', 'ส': 'l', 'ผ': 'z', 'ป': 'x', 'แ': 'c', 'อ': 'v', 'ิ': 'b', 'ื': 'n', 'ท': 'm', '๐': 'q', '"': 'w', 'ฎ': 'e', 'ฑ': 'r', 'ธ': 't', 'ํ': 'y', '๊': 'u', 'ณ': 'i', 'ฯ': 'o', 'ญ': 'p',
    'ฤ': 'a', 'ฆ': 's', 'ฏ': 'd', 'โ': 'f', 'ฌ': 'g', '็': 'h', '๋': 'j', 'ษ': 'k', 'ศ': 'l', '(': 'z', ')': 'x', 'ฉ': 'c', 'ฮ': 'v', 'ฺ': 'b', '์': 'n', 'ข': '-', 'ช': '=', '๑': '!', '๒': '@', '๓': '#', '๔': '$' };
  const isTh = (s) => /[\u0E00-\u0E7F]/.test(s);
  /** ข้อความที่พิมพ์ออกมาเป็นไทยเพราะแป้นอยู่ภาษาไทย → อังกฤษ · ไม่มีตัวไทยเลย = ไม่แตะ */
  const fixTh = (s) => (isTh(s) ? Array.from(s).map((c) => TH[c] || c).join('').toUpperCase() : s);
  const CODE = { Minus: '-', Equal: '=', Slash: '/', Period: '.', Comma: ',', Space: ' ', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', NumpadSubtract: '-', NumpadDecimal: '.', NumpadDivide: '/' };
  /** ปุ่มจริงที่กด → ตัวอักษร (ไม่สนว่าแป้นภาษาอะไร) · ไม่รู้จัก = null */
  function fromKey(e) {
    const m = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(e.code || '');
    if (m) {
      if (m[1]) return e.shiftKey || (e.getModifierState && e.getModifierState('CapsLock')) ? m[1] : m[1].toLowerCase();
      if (m[2] && e.shiftKey) return !isTh(e.key) && e.key.length === 1 ? e.key : m[2];
      return m[2] || m[3];
    }
    if (CODE[e.code]) return e.key.length === 1 && !isTh(e.key) && e.shiftKey ? e.key : CODE[e.code];
    return null;
  }

  const GAP = 400, REST = 160, FAST = 45;
  function machine(o) {
    const now = o.now || (() => performance.now()), later = o.timer || ((f, ms) => setTimeout(f, ms)), drop = o.clear || ((t) => clearTimeout(t));
    let buf = '', raw = '', t0 = 0, t1 = 0, idle = 0, via = '', lump = false;
    function reset() { drop(idle); buf = raw = ''; lump = false; }
    function end(how) {
      const got = buf, r = raw, ms = Math.round(t1 - t0), v = via; reset();
      if (got.trim()) o.done(fixTh(got).trim(), { raw: r, ms, end: how, via: v, th: isTh(r) });
    }
    /* ไม่มีตัวปิดท้าย: ต้องยาวพอและมาเร็วแบบเครื่อง — คนพิมพ์มือไม่มีทางเร็วขนาดนี้ */
    function rest() { drop(idle); idle = later(() => { if ((buf.length >= 6 && (t1 - t0) / buf.length < FAST) || (lump && buf.length >= 4)) end('ไม่มี'); }, REST); }
    return {
      push: function (ch, rw, how) {
        const t = now(); if (buf && t - t1 > GAP) reset();
        if (!buf) t0 = t;
        t1 = t; buf += ch; raw += rw; via = how; if (ch.length >= 4) lump = true; rest();
      },
      /** ข้อความที่ยังพิมพ์ไม่จบ (composition) มาทั้งก้อนทุกครั้ง = แทนที่ ไม่ต่อท้าย */
      set: function (s, how) { const t = now(); if (!buf) t0 = t; t1 = t; buf = raw = s; via = how; if (s.length >= 4) lump = true; rest(); },
      end, reset, size: () => buf.length,
    };
  }

  function listen(o) {
    const doc = G.document, trap = o.trap, m = machine({ done: o.on });
    const TYPED = '[data-typed],select,textarea,input:not([type=checkbox]):not([type=file])', typed = (t) => !!(t && t !== trap && t.matches && t.matches(TYPED));
    const hot = () => { const a = doc.activeElement; return a && a !== trap && a.matches && a.matches('button,a,summary,input,video,[tabindex]') ? a : null; };
    const home = trap.parentNode, touch = () => { try { return G.matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } };
    const grab = () => touch() || !o.grab || o.grab();                                       // หน้าอื่นไม่แย่งโฟกัส (ลากเลือกข้อความได้) แต่ยังได้ยินเครื่องยิง
    const dialog = () => doc.querySelector('dialog[open]');
    function key(e) {
      if (!o.live() || e.ctrlKey || e.altKey || e.metaKey || typed(e.target)) return;
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (!m.size() && trap.value) m.push(trap.value, trap.value, 'ข้อความ');
        if (m.size()) { e.preventDefault(); trap.value = ''; m.end(e.key); } else if (e.key === 'Enter' && !hot() && !dialog()) e.preventDefault();
        return;
      }
      if (e.code === 'Space' && !m.size() && !hot() && o.space && o.space()) { e.preventDefault(); return; }
      if (e.code === 'Space' && !m.size() && (hot() || !grab())) return;
      if (e.isComposing || e.keyCode === 229) return;
      const c = fromKey(e);
      if (c !== null) { e.preventDefault(); m.push(c, e.key, 'ปุ่ม'); } else if (e.key.length === 1) { e.preventDefault(); m.push(e.key, e.key, 'ปุ่ม'); }
    }
    function input(e) {
      const v = trap.value;
      if (!o.live()) { trap.value = ''; return; }
      if (e && e.isComposing) { m.set(v, 'ข้อความ'); return; }
      trap.value = '';
      v.split(/([\r\n])/).forEach((s) => { if (s === '\n' || s === '\r') m.end('Enter'); else if (s) { if (s.length >= 6 && m.size()) m.end('ไม่มี'); m.push(s, s, 'ข้อความ'); } });
    }
    function composed(e) { const v = trap.value || e.data || ''; trap.value = ''; if (v && o.live()) m.set(v, 'ข้อความ'); }
    /* กล่องถามเปิดอยู่ ของนอกกล่องรับอะไรไม่ได้ → บนจอสัมผัสย้ายช่องรับเข้าไปอยู่ในกล่อง ยิงตอนกล่องเปิดจะได้ไม่หายเงียบ */
    function focus() {
      const a = doc.activeElement, d = dialog(); if (!o.live() || typed(a)) return;
      if (d) { if (!touch() || d.querySelector(TYPED.replace('input:', 'input:not(#' + trap.id + '):'))) return; if (trap.parentNode !== d) d.append(trap); } else { if (home && trap.parentNode !== home) home.append(trap); if (!grab()) return; }
      trap.focus({ preventScroll: true });
    }
    const click = (e) => { if (!(e.target.closest && e.target.closest(TYPED))) setTimeout(focus, 0); };
    G.addEventListener('keydown', key, true); trap.addEventListener('input', input); trap.addEventListener('compositionend', composed);
    G.addEventListener('click', click); G.addEventListener('focus', focus);
    return { focus, stop: () => { G.removeEventListener('keydown', key, true); G.removeEventListener('click', click); G.removeEventListener('focus', focus); m.reset(); } };
  }

  /* ══ หน้าลองเครื่องยิง ══ */
  const ean = (s) => { if (!/^\d{13}$/.test(s)) return false; let a = 0; for (let i = 0; i < 12; i++) a += +s[i] * (i % 2 ? 3 : 1); return (10 - a % 10) % 10 === +s[12]; };
  function kindOf(s) {
    return ean(s) ? 'บาร์โค้ดสากล 13 หลัก' : /^https?:/i.test(s) ? 'QR เป็นลิงก์' : /^\d+$/.test(s) ? 'ตัวเลข ' + s.length + ' หลัก' : /^[\x20-\x7e]+$/.test(s) ? 'ตัวอักษรผสม ' + s.length + ' ตัว' : 'อ่านเพี้ยน';
  }

  /* ══ บาร์โค้ด Code 128 ชุด B — แผ่นทดลอง / แผ่นคำสั่ง พิมพ์เองได้ ══ */
  const C128 = ('212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,' +
    '111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,' +
    '141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,' +
    '211412,211214,211232,2331112').split(',');
  /** ตัวเลขช่องของ Code 128 รวมตัวเริ่ม ตัวตรวจ ตัวจบ · ตัวที่วาดไม่ได้ (ไทย) = null */
  function code128(s) {
    if (!/^[\x20-\x7e]+$/.test(s)) return null;
    const v = [104].concat(Array.from(s).map((c) => c.charCodeAt(0) - 32));
    v.push(v.reduce((a, x, i) => a + x * (i || 1), 0) % 103, 106);
    return v;
  }
  function bar(s) {
    const v = code128(s); if (!v) return '';
    let x = 10, r = '';
    v.forEach((k) => Array.from(C128[k]).forEach((w, i) => { if (i % 2 === 0) r += '<rect x="' + x + '" width="' + w + '" height="50"/>'; x += +w; }));
    return '<svg viewBox="0 0 ' + (x + 10) + ' 50" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="บาร์โค้ด ' + s.replace(/[&<>"]/g, '') + '">' + r + '</svg>';
  }

  G.ScanKey = { machine, listen, fixTh, fromKey, isTh, kindOf, ean, code128, bar };
})(typeof window !== 'undefined' ? window : globalThis);
