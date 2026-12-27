/**
 * @file scan-clip.js — ขอคลิปแพ็กของ: คอมโต๊ะส่งคลิปที่มีคนขอขึ้นเว็บเอง + เปิดดูคลิปที่ขึ้นแล้ว
 *
 *   คลิปทุกใบอยู่ในโฟลเดอร์ของคอมโต๊ะ (scan-cam.js) ขึ้นเว็บเฉพาะใบที่มีคนกดขอในหน้าออเดอร์ · เปิดได้ 7 วันแล้วลบ
 *   ทำงานอยู่ข้างหลังตอนหน้ายิงตรวจเปิดอยู่ ส่งไม่สำเร็จ = ลองใหม่เอง ไม่มีทางหยุดการยิง
 *   ไฟล์ใหญ่กว่า 45 MB แบ่งเป็นส่วน (ที่เก็บรับไฟล์ละไม่เกิน 50 MB) ตอนเปิดดูต่อกลับเป็นไฟล์เดียว
 *
 * ScanClip.sender({api, asks() → [{id, i, st, d, f}], cam, me() รหัสเครื่องนี้, run(f), ready() ส่งได้ไหม, change()}) → {check(), need() มีคนขอแต่โฟลเดอร์ยังใช้ไม่ได้, busy()}
 * ScanClip.sweep(api) ลบไฟล์บนเว็บที่หมดอายุ / เอาออกแล้ว → จำนวน
 * ScanClip.mount(ช่อง, {url: [ลิงก์ทีละส่วน], name: ชื่อไฟล์ตอนบันทึก ไม่มีนามสกุล, api}) ใส่ตัวเล่น + ปุ่มบันทึกไฟล์ · fix(video)
 * ScanClip.load([ลิงก์ทีละส่วน], ชนิด, ความคืบหน้า(0–1), api) → ลิงก์เดียวที่เปิดเล่นได้ · one(ลิงก์) เล่นตรงได้เลยไหม
 */
(function (G) {
  'use strict';

  const PART = 45e6, MAX = 5, LIFE = 7 * 86400 + 3600, WAIT = [15e3, 60e3, 18e4, 6e5], TRIES = 5;
  const ext = (f) => (/\.mp4$/.test(f) ? 'mp4' : 'webm'), type = (f) => 'video/' + ext(f);
  const name = (j, n) => j.id + '/' + j.i + (n ? '-' + (n + 1) : '') + '.' + ext(j.f);

  function sender(o) {
    const later = o.timer || ((f, ms) => setTimeout(f, ms)), skip = new Set(), bad = {}, key = (j) => j.id + '/' + j.i;
    let busy = false, hold = 0, fails = 0, stuck = false;
    const say = () => { try { o.change(); } catch (e) { /* หน้าจอพังไม่เกี่ยวกับการส่ง */ } };

    async function one(j) {
      const r = await o.cam.raw(j), mine = j.st === o.me();
      if (r.no === 'dir') return false;
      const tell = (p) => o.run((api, rev) => api.clipUp(Object.assign({ id: j.id, i: j.i }, p), rev));
      if (r.no) { if (mine) await tell({ op: 'miss', why: 'gone' }); else skip.add(key(j)); return true; }      // เครื่องอื่นอัด และไฟล์ไม่ได้อยู่ในโฟลเดอร์นี้ = ไม่ใช่เรื่องของเรา
      const f = r.file, n = Math.max(1, Math.ceil(f.size / PART)), url = [];
      if (!f.size || n > MAX) { await tell({ op: 'miss', why: f.size ? 'big' : 'gone' }); return true; }
      for (let k = 0; k < n; k++) { await o.api.files.put(name(j, k), n > 1 ? f.slice(k * PART, (k + 1) * PART, type(j.f)) : f, type(j.f)); url.push(await o.api.files.sign(name(j, k), LIFE)); }
      await tell({ op: 'up', z: f.size, url }); return true;
    }
    async function check() {
      const todo = () => o.asks().filter((j) => !skip.has(key(j)));
      if (busy || hold || !o.ready()) return; let l = todo(); if (!l.length) { if (stuck) { stuck = false; say(); } return; }
      busy = true; const done = new Set();
      try {
        while ((l = todo().filter((j) => !done.has(key(j)))).length) {
          const j = l[0];
          try { if (!await one(j)) { const was = stuck; stuck = l.some((x) => x.st === o.me()); if (was !== stuck) say(); return; } done.add(key(j)); fails = 0; stuck = false; } catch (e) {
            /* ใบนี้ถูกยกเลิกคำขอไปแล้ว หรือลองหลายรอบแล้วไม่ได้ = ข้าม ไม่ขวางใบถัดไป */
            if (e && e.team && e.code === 'P0001') { skip.add(key(j)); continue; }
            bad[key(j)] = (bad[key(j)] || 0) + 1; if (bad[key(j)] >= TRIES) skip.add(key(j)); throw e;
          }
        }
      } catch (e) { fails++; hold = later(() => { hold = 0; check(); }, WAIT[Math.min(fails, WAIT.length) - 1]); } finally { busy = false; }
    }
    return { check: () => check().catch(() => {}), need: () => stuck, busy: () => busy };
  }

  async function sweep(api) {
    try { const l = await api.clipDue(); if (l && l.length) await api.files.drop(l); return (l || []).length; } catch (e) { return 0; }      // รอบหน้าลองใหม่
  }

  const one = (l) => l.length === 1 && !/^demo:/.test(l[0]);
  /** ลิงก์เดียวเล่นตรง · หลายส่วน = โหลดครบแล้วต่อเป็นไฟล์เดียว */
  async function load(l, kind, tick, api) {
    if (one(l)) return l[0]; const got = [];
    for (let i = 0; i < l.length; i++) {
      if (/^demo:/.test(l[i])) { const b = api && await api.files.get(l[i].slice(5)); if (!b) throw new Error('ไม่พบคลิปในเครื่องนี้'); got.push(b); } else { const r = await G.fetch(l[i], { referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('โหลดคลิปไม่ได้'); got.push(await r.blob()); }
      if (tick) tick((i + 1) / l.length);
    }
    return URL.createObjectURL(new Blob(got, { type: kind }));
  }

  /** คลิปสดบางเบราว์เซอร์ไม่มีความยาวในไฟล์ ต้องวิ่งไปท้ายก่อน 1 ครั้งถึงเลื่อนได้ */
  function fix(v) { v.addEventListener('loadedmetadata', () => { if (isFinite(v.duration)) return; const f = () => { if (isFinite(v.duration)) { v.removeEventListener('durationchange', f); v.currentTime = 0; } }; v.addEventListener('durationchange', f); v.currentTime = 1e7; }, { once: true }); }

  function mount(box, o) {
    const D = G.document, v = D.createElement('video'), a = D.createElement('a'), note = D.createElement('p'), kind = /\.mp4(\?|$)/.test(o.url[0]) ? 'mp4' : 'webm', file = o.name.replace(/[^A-Za-z0-9_-]+/g, '-') + '.' + kind;
    v.controls = true; v.playsInline = true; v.preload = 'metadata'; a.textContent = 'บันทึกไฟล์'; a.download = file; note.setAttribute('role', 'status'); note.hidden = true;
    const say = (t) => { note.textContent = t; note.hidden = !t; };
    const play = (u, web) => { say(''); a.href = web ? u + '&download=' + encodeURIComponent(file) : u; fix(v); v.src = u; box.textContent = ''; box.append(v, a, note); };
    v.addEventListener('error', () => { if (v.src) say('เครื่องนี้เล่นคลิปนี้ไม่ได้ กดบันทึกไฟล์ หรือเปิดลิงก์ในคอม'); });
    if (one(o.url)) { play(o.url[0], true); return; }
    const go = () => load(o.url, 'video/' + kind, (n) => say('กำลังโหลด ' + Math.round(n * 100) + '%'), o.api).then((u) => play(u), () => say('โหลดคลิปไม่ได้ ลองใหม่อีกครั้ง'));
    if (o.url.length === 1) { box.append(note); go(); return; }
    const b = D.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.textContent = 'โหลดคลิป ไฟล์ใหญ่ ใช้เน็ตเยอะ'; b.onclick = () => { b.disabled = true; say('กำลังโหลด'); go().then(() => { b.disabled = false; }); }; box.append(b, note);
  }

  G.ScanClip = { sender, sweep, load, one, fix, mount, name, type, PART };
})(typeof window !== 'undefined' ? window : globalThis);
